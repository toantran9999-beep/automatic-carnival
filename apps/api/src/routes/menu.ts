import { Hono } from "hono";
import type { AppEnv } from "../types.js";
import { zValidator } from "@hono/zod-validator";
import { eq, and, inArray, asc, desc, gte, sum, isNotNull } from "drizzle-orm";
import { db, schema } from "@restai/db";
import type { TenantContext } from "@restai/types";
import { peruStartOfDay } from "../lib/timezone.js";
import {
  createCategorySchema,
  createMenuItemSchema,
  createModifierGroupSchema,
  createModifierSchema,
  idParamSchema,
  linkModifierGroupSchema,
  updateCategorySchema,
  updateMenuItemSchema,
  updateModifierGroupSchema,
  updateModifierSchema,
} from "@restai/validators";
import { authMiddleware } from "../middleware/auth.js";
import { tenantMiddleware, requireBranch } from "../middleware/tenant.js";
import { requirePermission } from "../middleware/rbac.js";
import {
  allInBranch,
  inBranch,
  notFound,
  orNotFound,
  ownRow,
  requireInBranch,
  scopeOf,
  toColumns,
  toNumeric,
} from "../lib/branch-scope.js";
import { t } from "../lib/i18n.js";
import { wsManager } from "../ws/manager.js";

const {
  menuCategories: categories,
  menuItems: items,
  modifierGroups: groups,
  modifiers,
  menuItemModifierGroups: links,
} = schema;

const menu = new Hono<AppEnv>();
menu.use("*", authMiddleware, tenantMiddleware, requireBranch);

const canRead = requirePermission("menu:read");
const canCreate = requirePermission("menu:create");
const canUpdate = requirePermission("menu:update");
const canDelete = requirePermission("menu:delete");
const idParam = zValidator("param", idParamSchema);

/**
 * Sửa thực đơn xong thì báo cho mọi máy trong chi nhánh bỏ cache thực đơn ngay.
 *
 * Đặt ở MIDDLEWARE chứ không rải vào từng endpoint: route này có gần 20 lệnh
 * thêm/sửa/xoá (món, danh mục, nhóm tuỳ chọn, sắp thứ tự…) — rải tay thì sớm muộn
 * cũng sót một chỗ, và chỗ sót đó chính là chỗ máy POS bán nhầm giá cũ.
 */
menu.use("*", async (c, next) => {
  await next();
  if (c.req.method === "GET" || c.res.status >= 400) return;
  const branchId = scopeOf(c)?.branchId;
  if (!branchId) return;
  await wsManager.publish(`branch:${branchId}`, {
    type: "menu:updated",
    payload: { source: "menu" },
    timestamp: Date.now(),
  });
});

const branchColumns = ({ branchId, organizationId }: TenantContext) => ({
  branch_id: branchId,
  organization_id: organizationId,
});

/*
 * Bảng "trường gửi lên → cột", dùng chung cho cả tạo lẫn sửa.
 * ⚠️ Trường mới mà quên khai ở đây là bấm lưu vẫn báo thành công nhưng không đổi gì.
 */
const CATEGORY_COLUMNS = {
  name: "name",
  description: "description",
  imageUrl: "image_url",
  sortOrder: "sort_order",
  isActive: "is_active",
};
const ITEM_COLUMNS = {
  categoryId: "category_id",
  name: "name",
  description: "description",
  price: "price",
  imageUrl: "image_url",
  isAvailable: "is_available",
  sortOrder: "sort_order",
  preparationTimeMin: "preparation_time_min",
  unit: "unit",
};
const GROUP_COLUMNS = {
  name: "name",
  minSelections: "min_selections",
  maxSelections: "max_selections",
  isRequired: "is_required",
  sortOrder: "sort_order",
};
const MODIFIER_COLUMNS = {
  name: "name",
  price: "price",
  isAvailable: "is_available",
  sortOrder: "sort_order",
  inputType: "input_type",
  unit: "unit",
  minValue: ["min_value", toNumeric] as [string, typeof toNumeric],
  maxValue: ["max_value", toNumeric] as [string, typeof toNumeric],
  defaultValue: ["default_value", toNumeric] as [string, typeof toNumeric],
};

// --- Danh mục ---

/**
 * Thứ tự hiển thị do chủ quán tự sắp (sort_order); cùng sort_order thì theo tên
 * để danh sách ổn định, không nhảy lung tung theo thứ tự vật lý của Postgres.
 */
menu.get("/categories", canRead, async (c) => {
  const rows = await db
    .select()
    .from(categories)
    .where(inBranch(categories, scopeOf(c)))
    .orderBy(asc(categories.sort_order), asc(categories.name));
  return c.json({ success: true, data: rows });
});

menu.post("/categories", canCreate, zValidator("json", createCategorySchema), async (c) => {
  const body = c.req.valid("json");
  const [created] = await db
    .insert(categories)
    .values({ ...toColumns(body, CATEGORY_COLUMNS), name: body.name, ...branchColumns(scopeOf(c)) })
    .returning();
  return c.json({ success: true, data: created }, 201);
});

menu.patch("/categories/:id", canUpdate, idParam, zValidator("json", updateCategorySchema), async (c) => {
  const [updated] = await db
    .update(categories)
    .set(toColumns(c.req.valid("json"), CATEGORY_COLUMNS))
    .where(ownRow(categories, c.req.valid("param").id, scopeOf(c)))
    .returning();
  return c.json({ success: true, data: orNotFound(updated, "menu_category_not_found") });
});

menu.delete("/categories/:id", canDelete, idParam, async (c) => {
  const [deleted] = await db
    .delete(categories)
    .where(ownRow(categories, c.req.valid("param").id, scopeOf(c)))
    .returning({ id: categories.id });
  orNotFound(deleted, "menu_category_not_found");
  return c.json({ success: true, data: { message: t(c, "menu_category_deleted") } });
});

// --- Món ---

/** GET /items?categoryId - Mọi món của chi nhánh, kể cả món đang ẩn (trang Thực đơn cần thấy). */
menu.get("/items", canRead, async (c) => {
  const categoryId = c.req.query("categoryId");
  const rows = await db
    .select()
    .from(items)
    .where(and(inBranch(items, scopeOf(c)), categoryId ? eq(items.category_id, categoryId) : undefined))
    .orderBy(asc(items.sort_order), asc(items.name));
  return c.json({ success: true, data: rows });
});

/**
 * GET /best-sellers - Top món bán chạy của chi nhánh, dùng cho nhóm "Bán chạy" trên POS.
 *
 * Gác `menu:read` (thu ngân/phục vụ CÓ quyền này, KHÔNG có `reports:read`) nên không
 * dùng lại được /api/reports/top-items. Gom theo `menu_item_id` (không phải theo tên
 * như báo cáo) vì POS cần đúng id để bấm là thêm vào giỏ; bỏ món nhập tay (id null).
 * Số món & số ngày lấy từ cài đặt chi nhánh; tắt cài đặt thì trả rỗng ngay tại server.
 */
menu.get("/best-sellers", canRead, async (c) => {
  const scope = scopeOf(c);

  const [branch] = await db
    .select({ settings: schema.branches.settings })
    .from(schema.branches)
    .where(eq(schema.branches.id, scope.branchId))
    .limit(1);
  const s = (branch?.settings as Record<string, any>) || {};

  // Chưa có khóa = BẬT (tính năng mặc định bật sẵn)
  if (s.show_best_sellers === false) {
    return c.json({ success: true, data: [] });
  }

  const days = Math.min(Math.max(Number(s.best_sellers_days ?? 30) || 30, 1), 365);
  const limit = Math.min(Math.max(Number(s.best_sellers_limit ?? 10) || 10, 3), 30);
  const since = new Date(peruStartOfDay().getTime() - (days - 1) * 24 * 60 * 60 * 1000);

  const rows = await db
    .select({
      menuItemId: schema.orderItems.menu_item_id,
      quantity: sum(schema.orderItems.quantity),
    })
    .from(schema.orderItems)
    .innerJoin(schema.orders, eq(schema.orderItems.order_id, schema.orders.id))
    .where(
      and(
        eq(schema.orders.branch_id, scope.branchId),
        eq(schema.orders.status, "completed"),
        gte(schema.orders.created_at, since),
        isNotNull(schema.orderItems.menu_item_id),
      ),
    )
    .groupBy(schema.orderItems.menu_item_id)
    .orderBy(desc(sum(schema.orderItems.quantity)))
    .limit(limit);

  return c.json({
    success: true,
    data: rows.map((r) => ({ menuItemId: r.menuItemId, quantity: Number(r.quantity || 0) })),
  });
});

menu.post("/items", canCreate, zValidator("json", createMenuItemSchema), async (c) => {
  const body = c.req.valid("json");
  const scope = scopeOf(c);
  await requireInBranch(categories, [body.categoryId], scope, "menu_category_not_found");

  const [created] = await db
    .insert(items)
    .values({
      ...toColumns(body, ITEM_COLUMNS),
      category_id: body.categoryId,
      name: body.name,
      price: body.price,
      ...branchColumns(scope),
    })
    .returning();
  return c.json({ success: true, data: created }, 201);
});

menu.patch("/items/:id", canUpdate, idParam, zValidator("json", updateMenuItemSchema), async (c) => {
  const [updated] = await db
    .update(items)
    .set(toColumns(c.req.valid("json"), ITEM_COLUMNS))
    .where(ownRow(items, c.req.valid("param").id, scopeOf(c)))
    .returning();
  return c.json({ success: true, data: orNotFound(updated, "item_not_found") });
});

/**
 * Lỗi Postgres "còn dòng khác đang trỏ tới". drizzle-orm bọc lỗi gốc lại, nên mã có thể nằm
 * ở `cause`.
 */
const isStillReferenced = (err: any) => (err?.code ?? err?.cause?.code) === "23503";

/**
 * DELETE /items/:id - Xoá món. Món đã có trong đơn hàng thì DB không cho xoá (mất tên món
 * trên đơn cũ), khi đó ẩn khỏi thực đơn thay thế.
 */
menu.delete("/items/:id", canDelete, idParam, async (c) => {
  const own = ownRow(items, c.req.valid("param").id, scopeOf(c));
  try {
    const [deleted] = await db.delete(items).where(own).returning({ id: items.id });
    orNotFound(deleted, "item_not_found");
    return c.json({ success: true, data: { message: t(c, "menu_item_deleted") } });
  } catch (err) {
    if (!isStillReferenced(err)) throw err;
    const [hidden] = await db.update(items).set({ is_available: false }).where(own).returning({ id: items.id });
    orNotFound(hidden, "item_not_found");
    return c.json({ success: true, data: { message: t(c, "menu_item_hidden_has_orders"), hidden: true } });
  }
});

// --- Nhóm tùy chọn ---

type Group = typeof groups.$inferSelect;
type GroupWithModifiers = Group & { modifiers: (typeof modifiers.$inferSelect)[] };

/** Gắn vào mỗi nhóm danh sách tùy chọn của nó, theo thứ tự chủ quán sắp. */
async function withModifiers(rows: Group[]): Promise<GroupWithModifiers[]> {
  if (rows.length === 0) return [];
  const all = await db
    .select()
    .from(modifiers)
    .where(inArray(modifiers.group_id, rows.map((g) => g.id)))
    .orderBy(asc(modifiers.sort_order), asc(modifiers.name));
  return rows.map((g) => ({ ...g, modifiers: all.filter((m) => m.group_id === g.id) }));
}

menu.get("/modifier-groups", canRead, async (c) => {
  const rows = await db
    .select()
    .from(groups)
    .where(inBranch(groups, scopeOf(c)))
    .orderBy(asc(groups.sort_order), asc(groups.name));
  return c.json({ success: true, data: await withModifiers(rows) });
});

menu.post("/modifier-groups", canCreate, zValidator("json", createModifierGroupSchema), async (c) => {
  const body = c.req.valid("json");
  const scope = scopeOf(c);

  // Không nói xếp ở đâu thì xuống cuối danh sách.
  let sortOrder = body.sortOrder;
  if (sortOrder === undefined) {
    const [last] = await db
      .select({ sort_order: groups.sort_order })
      .from(groups)
      .where(inBranch(groups, scope))
      .orderBy(desc(groups.sort_order))
      .limit(1);
    sortOrder = last ? last.sort_order + 1 : 0;
  }

  const [created] = await db
    .insert(groups)
    .values({ ...toColumns(body, GROUP_COLUMNS), name: body.name, sort_order: sortOrder, ...branchColumns(scope) })
    .returning();
  return c.json({ success: true, data: created }, 201);
});

menu.patch("/modifier-groups/:id", canUpdate, idParam, zValidator("json", updateModifierGroupSchema), async (c) => {
  const [updated] = await db
    .update(groups)
    .set(toColumns(c.req.valid("json"), GROUP_COLUMNS))
    .where(ownRow(groups, c.req.valid("param").id, scopeOf(c)))
    .returning();
  return c.json({ success: true, data: orNotFound(updated, "modifier_group_not_found") });
});

menu.delete("/modifier-groups/:id", canDelete, idParam, async (c) => {
  const [deleted] = await db
    .delete(groups)
    .where(ownRow(groups, c.req.valid("param").id, scopeOf(c)))
    .returning({ id: groups.id });
  orNotFound(deleted, "modifier_group_not_found");
  return c.json({ success: true, data: { message: t(c, "modifier_group_deleted") } });
});

// --- Tùy chọn ---

/** Tùy chọn không có cột chi nhánh, nó thuộc chi nhánh của nhóm chứa nó. */
async function requireModifier(id: string, scope: TenantContext) {
  const [found] = await db
    .select({ id: modifiers.id })
    .from(modifiers)
    .innerJoin(groups, eq(groups.id, modifiers.group_id))
    .where(and(eq(modifiers.id, id), inBranch(groups, scope)));
  orNotFound(found, "modifier_not_found");
}

menu.post("/modifiers", canCreate, zValidator("json", createModifierSchema), async (c) => {
  const body = c.req.valid("json");
  await requireInBranch(groups, [body.groupId], scopeOf(c), "modifier_group_not_found");
  const [created] = await db
    .insert(modifiers)
    .values({ ...toColumns(body, MODIFIER_COLUMNS), group_id: body.groupId, name: body.name })
    .returning();
  return c.json({ success: true, data: created }, 201);
});

menu.patch("/modifiers/:id", canUpdate, idParam, zValidator("json", updateModifierSchema), async (c) => {
  const { id } = c.req.valid("param");
  await requireModifier(id, scopeOf(c));
  const [updated] = await db
    .update(modifiers)
    .set(toColumns(c.req.valid("json"), MODIFIER_COLUMNS))
    .where(eq(modifiers.id, id))
    .returning();
  return c.json({ success: true, data: orNotFound(updated, "modifier_not_found") });
});

menu.delete("/modifiers/:id", canDelete, idParam, async (c) => {
  const { id } = c.req.valid("param");
  await requireModifier(id, scopeOf(c));
  await db.delete(modifiers).where(eq(modifiers.id, id));
  return c.json({ success: true, data: { message: t(c, "modifier_deleted") } });
});

// --- Món nào dùng nhóm nào ---

/**
 * Nhóm tùy chọn (kèm từng tùy chọn) của NHIỀU món một lúc: `itemId → group[]`.
 * Món không gắn nhóm nào thì không có trong Map (người gọi tự coi là `[]`).
 *
 * Dùng chung cho `GET /items/:id/modifier-groups` (một món) và
 * `GET /item-modifier-groups` (cả chi nhánh) — HAI ĐƯỜNG PHẢI TRẢ Y HỆT NHAU, vì
 * hộp thoại chọn tùy chọn trên POS đọc cùng một khoá bộ đệm cho cả hai.
 * Thứ tự: nhóm theo `sort_order` rồi tên; tùy chọn trong nhóm cũng vậy.
 */
async function loadModifierGroupsForItems(itemIds: string[], scope: TenantContext) {
  const byItem = new Map<string, GroupWithModifiers[]>();
  if (itemIds.length === 0) return byItem;

  const used = await db.select().from(links).where(inArray(links.item_id, itemIds));
  if (used.length === 0) return byItem;

  const rows = await db
    .select()
    .from(groups)
    .where(and(inArray(groups.id, [...new Set(used.map((l) => l.group_id))]), inBranch(groups, scope)))
    .orderBy(asc(groups.sort_order), asc(groups.name));

  // Đi theo thứ tự NHÓM nên danh sách của món nào cũng đã xếp sẵn.
  for (const group of await withModifiers(rows)) {
    for (const link of used) {
      if (link.group_id !== group.id) continue;
      const mine = byItem.get(link.item_id);
      if (mine) mine.push(group);
      else byItem.set(link.item_id, [group]);
    }
  }
  return byItem;
}

// GET /item-modifier-groups — nhóm tùy chọn của MỌI món trong chi nhánh, một lần.
//
// Vì sao có (25/10/2026): trước đây POS hỏi riêng từng món lúc chạm vào, nên lần
// đầu chạm một món là phải chờ một lượt mạng mới mở được hộp thoại — kể cả món
// KHÔNG có tùy chọn nào (thuốc lá, túi hạt). Nay POS tải sẵn cả bảng khi vào trang.
//
// ⚠️ Đặt TRƯỚC các route `/items/:id…` cho dễ đọc; đường này không trùng mẫu đó.
menu.get("/item-modifier-groups", canRead, async (c) => {
  const scope = scopeOf(c);
  const rows = await db.select({ id: items.id }).from(items).where(inBranch(items, scope));
  const ids = rows.map((r) => r.id);
  const byItem = await loadModifierGroupsForItems(ids, scope);
  // Món nào cũng có mặt (kể cả `[]`) để POS biết chắc "món này không có tùy chọn".
  const data: Record<string, any[]> = {};
  for (const id of ids) data[id] = byItem.get(id) ?? [];
  return c.json({ success: true, data });
});

menu.get("/items/:id/modifier-groups", canRead, idParam, async (c) => {
  const { id } = c.req.valid("param");
  const scope = scopeOf(c);
  await requireInBranch(items, [id], scope, "item_not_found");
  return c.json({ success: true, data: (await loadModifierGroupsForItems([id], scope)).get(id) ?? [] });
});

/** Cả món lẫn nhóm đều phải thuộc chi nhánh này. */
async function requireItemAndGroup(itemId: string, groupId: string, scope: TenantContext) {
  const [hasItem, hasGroup] = [await allInBranch(items, [itemId], scope), await allInBranch(groups, [groupId], scope)];
  if (!hasItem || !hasGroup) throw notFound("item_or_group_not_found");
}

/** Gắn nhóm vào món. Gắn lại lần nữa cũng không sao. */
menu.post("/items/:id/modifier-groups", canUpdate, idParam, zValidator("json", linkModifierGroupSchema), async (c) => {
  const { id } = c.req.valid("param");
  const { groupId } = c.req.valid("json");
  await requireItemAndGroup(id, groupId, scopeOf(c));
  await db.insert(links).values({ item_id: id, group_id: groupId }).onConflictDoNothing();
  return c.json({ success: true, data: { message: t(c, "modifier_group_linked") } }, 201);
});

menu.delete("/items/:id/modifier-groups/:groupId", canUpdate, async (c) => {
  const { id, groupId } = c.req.param();
  await requireItemAndGroup(id, groupId, scopeOf(c));
  const [deleted] = await db
    .delete(links)
    .where(and(eq(links.item_id, id), eq(links.group_id, groupId)))
    .returning({ itemId: links.item_id });
  orNotFound(deleted, "link_not_found");
  return c.json({ success: true, data: { message: t(c, "modifier_group_unlinked") } });
});

export { menu };
