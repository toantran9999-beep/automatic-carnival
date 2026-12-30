import { Hono } from "hono";
import type { AppEnv } from "../types.js";
import { zValidator } from "@hono/zod-validator";
import { eq, and, desc, sql, inArray, or } from "drizzle-orm";
import { db, schema } from "@restai/db";
import type { TenantContext } from "@restai/types";
import {
  createInventoryCategorySchema,
  createInventoryItemSchema,
  createInventoryMovementSchema,
  createStockIssueSchema,
  createStockReceiptSchema,
  createStocktakeSchema,
  idParamSchema,
  inventoryLookupQuerySchema,
  inventoryReportQuerySchema,
  movementQuerySchema,
  recipeParamSchema,
  saveRecipeSchema,
  swapBeanLotSchema,
  updateInventoryItemSchema,
} from "@restai/validators";
import { authMiddleware } from "../middleware/auth.js";
import { tenantMiddleware, requireBranch } from "../middleware/tenant.js";
import { requirePermission } from "../middleware/rbac.js";
import {
  allInBranch,
  badRequest,
  emptyToNull,
  inBranch,
  notFound,
  orNotFound,
  ownRow,
  requireInBranch,
  scopeOf,
  staffIdOf,
  toColumns,
  toNumeric,
} from "../lib/branch-scope.js";
import { postMovement, postMovements } from "../services/inventory.service.js";
import { t } from "../lib/i18n.js";

const { inventoryItems: items, inventoryCategories: categories, inventoryMovements: movements } = schema;

const inventory = new Hono<AppEnv>();
inventory.use("*", authMiddleware, tenantMiddleware, requireBranch);

const canRead = requirePermission("inventory:read");
const canCreate = requirePermission("inventory:create");
const canUpdate = requirePermission("inventory:update");
const canDelete = requirePermission("inventory:delete");

/**
 * GET /alerts - Hàng sắp hết: tồn dưới mức tối thiểu.
 *
 * Chỉ mặt hàng đang dùng + có theo dõi tồn + có đặt mức tối thiểu. Trước 06/12/2026
 * không lọc is_active/track_stock nên hàng đã ẩn và nước đá (không ai ghi nhập) cứ
 * nằm mãi trong cảnh báo — báo sai nhiều thì người ta thôi đọc.
 */
inventory.get("/alerts", canRead, async (c) => {
  const low = await db
    .select({
      id: items.id,
      name: items.name,
      unit: items.unit,
      current_stock: items.current_stock,
      min_stock: items.min_stock,
      cost_per_unit: items.cost_per_unit,
      pack_size: items.pack_size,
      pack_label: items.pack_label,
    })
    .from(items)
    .where(
      and(
        inBranch(items, scopeOf(c)),
        eq(items.is_active, true),
        eq(items.track_stock, true),
        sql`${items.min_stock} > 0 and ${items.current_stock} < ${items.min_stock}`,
      ),
    )
    .orderBy(items.name);
  return c.json({ success: true, data: low });
});

// --- Công thức ---

/**
 * GET /recipes - Mọi món trên thực đơn kèm số nguyên liệu đã cấu hình.
 *
 * Có endpoint này thì trang Định lượng mới bỏ được ô "dán UUID món ăn" — nhân viên
 * chọn món từ danh sách, và nhìn là biết còn bao nhiêu món chưa có công thức.
 */
inventory.get("/recipes", requirePermission("inventory:read"), async (c) => {
  const scope = scopeOf(c);

  const rows = await db
    .select({
      menu_item_id: schema.menuItems.id,
      name: schema.menuItems.name,
      category_id: schema.menuItems.category_id,
      category_name: schema.menuCategories.name,
      sort_order: schema.menuItems.sort_order,
      is_available: schema.menuItems.is_available,
      ingredient_count: sql<number>`count(${schema.recipeIngredients.inventory_item_id})::int`,
    })
    .from(schema.menuItems)
    .innerJoin(
      schema.menuCategories,
      eq(schema.menuItems.category_id, schema.menuCategories.id),
    )
    .leftJoin(
      schema.recipeIngredients,
      eq(schema.recipeIngredients.menu_item_id, schema.menuItems.id),
    )
    .where(
      and(
        eq(schema.menuItems.branch_id, scope.branchId),
        eq(schema.menuItems.organization_id, scope.organizationId),
      ),
    )
    .groupBy(
      schema.menuItems.id,
      schema.menuCategories.name,
      schema.menuCategories.sort_order,
    )
    .orderBy(schema.menuCategories.sort_order, schema.menuItems.sort_order);

  return c.json({
    success: true,
    data: {
      items: rows,
      configured: rows.filter((r) => r.ingredient_count > 0).length,
      total: rows.length,
    },
  });
});

/**
 * POST /recipes - Lưu công thức của một món: nguyên liệu nền + phần chênh theo tùy chọn.
 * Gửi lên bao nhiêu thì công thức còn đúng bấy nhiêu (ghi đè, không cộng dồn).
 */
inventory.post("/recipes", canCreate, zValidator("json", saveRecipeSchema), async (c) => {
  const { menuItemId, ingredients, modifierIngredients: modLines = [] } = c.req.valid("json");
  const scope = scopeOf(c);

  await requireInBranch(schema.menuItems, [menuItemId], scope, "item_not_found");

  // Mọi nguyên liệu được nhắc tới, kể cả vế "bị thay" của phép đổi hạt.
  const mentioned = [
    ...ingredients.map((i) => i.inventoryItemId),
    ...modLines.flatMap((m) => [m.inventoryItemId, ...(m.replacesItemId ? [m.replacesItemId] : [])]),
  ];
  if (!(await allInBranch(items, mentioned, scope))) throw badRequest("ingredients_branch_mismatch");

  const modifierIds = [...new Set(modLines.map((m) => m.modifierId))];
  await requireModifiersInBranch(modifierIds, scope);

  // Một transaction cho cả công thức nền lẫn phần chênh: xoá xong mà ghi lại hỏng
  // giữa chừng là món đó mất trắng công thức, kho ngừng trừ mà không ai biết.
  const saved = await db.transaction(async (tx) => {
    await tx.delete(schema.recipeIngredients).where(eq(schema.recipeIngredients.menu_item_id, menuItemId));
    const base = await tx
      .insert(schema.recipeIngredients)
      .values(
        ingredients.map((i) => ({
          menu_item_id: menuItemId,
          inventory_item_id: i.inventoryItemId,
          quantity_used: String(i.quantityUsed),
        })),
      )
      .returning();

    if (modLines.length > 0) {
      await tx.delete(schema.modifierIngredients).where(inArray(schema.modifierIngredients.modifier_id, modifierIds));
      await tx.insert(schema.modifierIngredients).values(
        modLines.map((m) => ({
          modifier_id: m.modifierId,
          inventory_item_id: m.inventoryItemId,
          quantity_delta: String(m.quantityDelta),
          replaces_item_id: m.replacesItemId ?? null,
          value_mode: m.valueMode ?? "delta",
        })),
      );
    }
    return base;
  });

  return c.json({ success: true, data: saved }, 201);
});

/** Bảng tùy chọn không có cột chi nhánh, phải đi vòng qua nhóm của nó. */
async function requireModifiersInBranch(modifierIds: string[], scope: TenantContext) {
  if (modifierIds.length === 0) return;
  const found = await db
    .select({ id: schema.modifiers.id })
    .from(schema.modifiers)
    .innerJoin(schema.modifierGroups, eq(schema.modifiers.group_id, schema.modifierGroups.id))
    .where(and(inArray(schema.modifiers.id, modifierIds), inBranch(schema.modifierGroups, scope)));
  if (found.length !== modifierIds.length) throw notFound("modifier_not_found");
}

/** GET /recipes/:menuItemId - Công thức một món: nguyên liệu nền + phần chênh theo tùy chọn. */
inventory.get("/recipes/:menuItemId", canRead, zValidator("param", recipeParamSchema), async (c) => {
  const { menuItemId } = c.req.valid("param");
  const scope = scopeOf(c);
  await requireInBranch(schema.menuItems, [menuItemId], scope, "item_not_found");

  const ingredients = await db
    .select({
      menu_item_id: schema.recipeIngredients.menu_item_id,
      inventory_item_id: schema.recipeIngredients.inventory_item_id,
      quantity_used: schema.recipeIngredients.quantity_used,
      item_name: items.name,
      item_unit: items.unit,
      current_stock: items.current_stock,
    })
    .from(schema.recipeIngredients)
    .innerJoin(items, eq(items.id, schema.recipeIngredients.inventory_item_id))
    .where(and(eq(schema.recipeIngredients.menu_item_id, menuItemId), inBranch(items, scope)));

  // Các tùy chọn của món này + phần chênh đã cấu hình. Trả cùng một lần gọi để hộp
  // thoại Công thức không phải ghép từ ba nơi.
  const modifiers = await db
    .select({
      modifier_id: schema.modifiers.id,
      modifier_name: schema.modifiers.name,
      group_id: schema.modifierGroups.id,
      group_name: schema.modifierGroups.name,
      group_sort: schema.modifierGroups.sort_order,
      sort_order: schema.modifiers.sort_order,
      inventory_item_id: schema.modifierIngredients.inventory_item_id,
      quantity_delta: schema.modifierIngredients.quantity_delta,
      replaces_item_id: schema.modifierIngredients.replaces_item_id,
      value_mode: schema.modifierIngredients.value_mode,
      // Hộp thoại Công thức cần biết tùy chọn nào là kiểu gõ số để đổi ô nhập ±
      // thành dòng "trừ đúng số nhân viên gõ".
      input_type: schema.modifiers.input_type,
      modifier_unit: schema.modifiers.unit,
    })
    .from(schema.menuItemModifierGroups)
    .innerJoin(
      schema.modifierGroups,
      eq(schema.menuItemModifierGroups.group_id, schema.modifierGroups.id),
    )
    .innerJoin(schema.modifiers, eq(schema.modifiers.group_id, schema.modifierGroups.id))
    .leftJoin(
      schema.modifierIngredients,
      eq(schema.modifierIngredients.modifier_id, schema.modifiers.id),
    )
    .where(
      and(
        eq(schema.menuItemModifierGroups.item_id, menuItemId),
        eq(schema.modifierGroups.branch_id, scope.branchId),
      ),
    )
    .orderBy(schema.modifierGroups.sort_order, schema.modifiers.sort_order);

  return c.json({ success: true, data: { ingredients, modifiers } });
});

// --- Mặt hàng ---

/** GET /items - Hàng đang dùng, kèm tên nhóm để trang Kho gom nhóm mà không phải gọi thêm. */
inventory.get("/items", canRead, async (c) => {
  const rows = await db
    .select({
      id: items.id,
      name: items.name,
      unit: items.unit,
      current_stock: items.current_stock,
      min_stock: items.min_stock,
      cost_per_unit: items.cost_per_unit,
      barcode: items.barcode,
      internal_code: items.internal_code,
      pack_size: items.pack_size,
      pack_label: items.pack_label,
      is_active: items.is_active,
      track_stock: items.track_stock,
      category_id: items.category_id,
      category_name: categories.name,
    })
    .from(items)
    // leftJoin chứ KHÔNG innerJoin: nguyên liệu chưa gán nhóm vẫn phải hiện ra.
    // innerJoin là chúng biến mất khỏi màn hình mà không ai biết là đang thiếu hàng.
    .leftJoin(categories, eq(items.category_id, categories.id))
    .where(and(inBranch(items, scopeOf(c)), eq(items.is_active, true)))
    .orderBy(items.name);
  return c.json({ success: true, data: rows });
});

/**
 * Mặt hàng đang giữ một mã. Khớp cả mã vạch nhà sản xuất lẫn mã nội bộ TODA-xxxx: người quét
 * không cần biết cái nhãn trước mặt là loại nào.
 */
const holdsCode = (code: string) =>
  or(eq(items.barcode, code.trim()), eq(items.internal_code, code.trim().toUpperCase()));

/** GET /items/lookup?code=... - Tra mã vừa quét. 404 để giao diện mời gắn mã cho nguyên liệu. */
inventory.get("/items/lookup", canRead, zValidator("query", inventoryLookupQuerySchema), async (c) => {
  const [found] = await db
    .select()
    .from(items)
    .where(and(inBranch(items, scopeOf(c)), eq(items.is_active, true), holdsCode(c.req.valid("query").code)))
    .limit(1);
  return c.json({ success: true, data: orNotFound(found, "inventory_code_not_found") });
});

/**
 * Chặn gắn một mã đã thuộc về nguyên liệu khác. Để nguyên thì lỗi unique index chui ra thành
 * 500 "Lỗi máy chủ" và không ai hiểu chuyện gì xảy ra. Hàng đã ẩn vẫn tính là đang giữ mã.
 */
async function requireCodeFree(code: string | null | undefined, scope: TenantContext, exceptItemId?: string) {
  if (!code) return;
  const [holder] = await db.select({ id: items.id }).from(items).where(and(inBranch(items, scope), holdsCode(code))).limit(1);
  if (holder && holder.id !== exceptItemId) throw badRequest("inventory_code_taken");
}

/**
 * Cấp mã nội bộ "TODA-0001" tăng dần trong phạm vi chi nhánh.
 *
 * Đọc-rồi-ghi nên về lý thuyết hai người tạo cùng lúc có thể đụng nhau — chốt chặn
 * thật là unique index trong DB, ở đây chỉ cần đủ tốt cho một quầy vài người dùng.
 */
async function nextInternalCode(branchId: string): Promise<string> {
  const rows = await db
    .select({ code: items.internal_code })
    .from(items)
    .where(eq(items.branch_id, branchId));

  let max = 0;
  for (const r of rows) {
    const m = /^TODA-(\d+)$/.exec(r.code ?? "");
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `TODA-${String(max + 1).padStart(4, "0")}`;
}

inventory.post("/items", canCreate, zValidator("json", createInventoryItemSchema), async (c) => {
  const body = c.req.valid("json");
  const scope = scopeOf(c);
  if (body.categoryId) await requireInBranch(categories, [body.categoryId], scope, "inventory_category_not_found");
  await requireCodeFree(body.barcode, scope);

  const [created] = await db
    .insert(items)
    .values({
      branch_id: scope.branchId,
      organization_id: scope.organizationId,
      category_id: body.categoryId,
      name: body.name,
      unit: body.unit,
      current_stock: String(body.currentStock),
      min_stock: String(body.minStock),
      cost_per_unit: body.costPerUnit,
      barcode: body.barcode || null,
      pack_size: String(body.packSize),
      pack_label: body.packLabel || null,
      // Mã nội bộ cấp cho MỌI nguyên liệu, kể cả loại đã có mã vạch — để nhãn dán
      // in ra lúc nào cũng dùng được, không phụ thuộc nhà sản xuất.
      internal_code: await nextInternalCode(scope.branchId),
    })
    .returning();
  return c.json({ success: true, data: created }, 201);
});

inventory.patch(
  "/items/:id",
  canUpdate,
  zValidator("param", idParamSchema),
  zValidator("json", updateInventoryItemSchema),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const scope = scopeOf(c);
    await requireCodeFree(body.barcode, scope, id);
    if (body.categoryId) await requireInBranch(categories, [body.categoryId], scope, "inventory_category_not_found");

    const [updated] = await db
      .update(items)
      .set(
        toColumns(body, {
          name: "name",
          unit: "unit",
          minStock: ["min_stock", toNumeric],
          costPerUnit: "cost_per_unit",
          categoryId: "category_id",
          barcode: ["barcode", emptyToNull],
          packSize: ["pack_size", toNumeric],
          packLabel: ["pack_label", emptyToNull],
          isActive: "is_active",
          trackStock: "track_stock",
        }),
      )
      .where(ownRow(items, id, scope))
      .returning();
    return c.json({ success: true, data: orNotFound(updated, "inventory_item_not_found") });
  },
);

/**
 * DELETE /items/:id — xoá nguyên liệu.
 *
 * ⚠️ KHÔNG xoá cứng khi nguyên liệu đã có lịch sử. `inventory_movements` và
 * `recipe_ingredients` đều khai ON DELETE CASCADE, nên `DELETE` sẽ chạy trót lọt
 * mà cuốn theo toàn bộ phiếu nhập/xuất — mất dấu đối soát mà không báo lỗi gì.
 * Vì vậy phải ĐẾM TRƯỚC: có dấu vết thì ẩn (`is_active=false`), sạch thì mới xoá hẳn.
 *
 * (Khác chỗ xoá món ăn ở routes/menu.ts: bên đó FK là RESTRICT nên bắt lỗi 23503 là
 * đủ. Ở đây CASCADE sẽ không bao giờ ném lỗi, nên bắt lỗi là bẫy chết người.)
 */
inventory.delete("/items/:id", canDelete, zValidator("param", idParamSchema), async (c) => {
  const { id } = c.req.valid("param");
  await requireInBranch(items, [id], scopeOf(c), "inventory_item_not_found");

  const [{ used }] = (await db.execute(sql`
    select exists (select 1 from ${movements} where ${movements.item_id} = ${id})
        or exists (select 1 from ${schema.recipeIngredients} where ${schema.recipeIngredients.inventory_item_id} = ${id})
        or exists (select 1 from ${schema.modifierIngredients}
                    where ${schema.modifierIngredients.inventory_item_id} = ${id}
                       or ${schema.modifierIngredients.replaces_item_id} = ${id}) as used`)) as unknown as [{ used: boolean }];

  if (used) {
    await db.update(items).set({ is_active: false }).where(eq(items.id, id));
    return c.json({ success: true, data: { message: t(c, "inventory_item_hidden_in_use"), hidden: true } });
  }
  await db.delete(items).where(eq(items.id, id));
  return c.json({ success: true, data: { message: t(c, "inventory_item_deleted"), hidden: false } });
});

// --- Phiếu kho ---

/** POST /movements - Ghi lẻ một dòng phiếu. */
inventory.post("/movements", canCreate, zValidator("json", createInventoryMovementSchema), async (c) => {
  const { itemId, type, quantity, reference, notes } = c.req.valid("json");
  await requireInBranch(items, [itemId], scopeOf(c), "item_not_found");
  // `unitCost` gửi lên ở đường này xưa nay không được ghi (chỉ phiếu nhập /receipts mới tính giá vốn).
  const [movement] = await postMovements([{ itemId, type, quantity, reference, notes, createdBy: staffIdOf(c) }]);
  return c.json({ success: true, data: movement }, 201);
});

/** POST /receipts - Một phiếu nhập nhiều dòng (quét liên tiếp rồi lưu một lần). */
inventory.post("/receipts", canCreate, zValidator("json", createStockReceiptSchema), async (c) => {
  const { lines, reference, notes } = c.req.valid("json");
  await requireInBranch(items, lines.map((l) => l.itemId), scopeOf(c), "inventory_item_not_found");
  const createdBy = staffIdOf(c);
  const saved = await postMovements(lines.map((l) => ({ ...l, type: "purchase", reference, notes, createdBy })));
  return c.json({ success: true, data: saved }, 201);
});

/**
 * POST /issues - Phiếu xuất kho nhiều dòng: xuất dùng / đổ bỏ / kiểm kê điều chỉnh.
 * `adjustment` nhận số ÂM (kiểm kê phát hiện thiếu), hai loại kia luôn dương.
 */
inventory.post("/issues", canCreate, zValidator("json", createStockIssueSchema), async (c) => {
  const { lines, type, reason } = c.req.valid("json");
  if (type !== "adjustment" && lines.some((l) => l.quantity <= 0)) throw badRequest("quantity_must_be_positive");
  await requireInBranch(items, lines.map((l) => l.itemId), scopeOf(c), "inventory_item_not_found");
  const createdBy = staffIdOf(c);
  const saved = await postMovements(
    lines.filter((l) => l.quantity !== 0).map((l) => ({ ...l, type, notes: reason, createdBy })),
  );
  return c.json({ success: true, data: saved }, 201);
});

/** Nhãn của phiếu kiểm kê. Báo cáo lọc theo đúng chữ này, đổi là mất lịch sử kiểm kê cũ. */
const STOCKTAKE_REFERENCE = "Kiểm kê";

/**
 * POST /stocktake - Kiểm kê theo SỐ ĐẾM THẬT (bot Quản Gia + trang Kho).
 *
 * Khác /issues (nhận chênh lệch): ở đây nhận số đếm, máy chủ tự tính
 * lệch = đếm − tồn máy NGAY TRONG transaction, có khoá dòng (FOR UPDATE). Bên gọi
 * mà tự đọc tồn rồi tự trừ thì đơn bán chen vào giữa lúc đếm sẽ làm lệch số.
 *
 * Lệch 0 vẫn ghi — đó là bằng chứng "đã đếm, khớp", báo cáo cần ngày kiểm kê gần nhất.
 */
inventory.post("/stocktake", canCreate, zValidator("json", createStocktakeSchema), async (c) => {
  const { lines, reason } = c.req.valid("json");
  const itemIds = lines.map((l) => l.itemId);
  if (new Set(itemIds).size !== itemIds.length) {
    throw badRequest("Một mặt hàng xuất hiện hai lần trong phiếu kiểm kê");
  }
  await requireInBranch(items, itemIds, scopeOf(c), "inventory_item_not_found");
  const createdBy = staffIdOf(c);

  const result = await db.transaction(async (tx) => {
    const out: { itemId: string; before: number; counted: number; delta: number }[] = [];
    for (const { itemId, counted } of lines) {
      const [item] = await tx
        .select({ current_stock: items.current_stock })
        .from(items)
        .where(eq(items.id, itemId))
        .for("update");
      const before = Number(item!.current_stock);
      // numeric(10,3): làm tròn 3 số lẻ để lệch 0 không thành 0.0000001
      const delta = Math.round((counted - before) * 1000) / 1000;
      await postMovement(tx, { itemId, type: "adjustment", quantity: delta, reference: STOCKTAKE_REFERENCE, notes: reason, createdBy });
      out.push({ itemId, before, counted, delta });
    }
    return out;
  });
  return c.json({ success: true, data: result }, 201);
});

/**
 * GET /report?startDate&endDate - Nhập / tiêu hao / hủy / kiểm kê theo kỳ (ngày VN).
 *
 * - `nhap_tien`: Σ quantity × unit_cost của phiếu nhập (XU) — giá thật lúc nhập.
 * - `tieu_hao_tien`: Σ consumption × cost_per_unit HIỆN TẠI (XU) — là ƯỚC TÍNH, vì
 *   dòng tự trừ theo đơn không lưu giá; chỉ tính món đã có định lượng.
 * - `kiem_ke_lech`: dòng adjustment có reference 'Kiểm kê'; `hoan_huy_don`: adjustment
 *   do hủy đơn trả lại. Tách riêng vì gộp chung là đọc nhầm hủy đơn thành hao hụt.
 *
 * Khoảng ngày so trên created_at bằng mốc giờ VN (AT TIME ZONE) chứ không to_char từng
 * dòng — bảng movements có hơn trăm nghìn dòng tự trừ.
 */
inventory.get(
  "/report",
  requirePermission("inventory:read"),
  zValidator("query", inventoryReportQuerySchema),
  async (c) => {
    const scope = scopeOf(c);
    const { startDate, endDate } = c.req.valid("query");
    if (startDate > endDate) {
      throw badRequest("startDate > endDate");
    }

    const m = schema.inventoryMovements;
    const i = schema.inventoryItems;
    const from = sql`(${startDate}::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
    const to = sql`((${endDate}::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`;

    const rows = await db
      .select({
        item_id: i.id,
        name: i.name,
        unit: i.unit,
        pack_size: i.pack_size,
        pack_label: i.pack_label,
        track_stock: i.track_stock,
        is_active: i.is_active,
        category_name: schema.inventoryCategories.name,
        current_stock: i.current_stock,
        min_stock: i.min_stock,
        cost_per_unit: i.cost_per_unit,
        nhap_sl: sql<string>`coalesce(sum(${m.quantity}) filter (where ${m.type} = 'purchase'), 0)`,
        nhap_tien: sql<string>`coalesce(sum(${m.quantity} * coalesce(${m.unit_cost}, 0)) filter (where ${m.type} = 'purchase'), 0)`,
        so_phieu_nhap: sql<number>`(count(*) filter (where ${m.type} = 'purchase'))::int`,
        tieu_hao_sl: sql<string>`coalesce(sum(${m.quantity}) filter (where ${m.type} = 'consumption'), 0)`,
        huy_sl: sql<string>`coalesce(sum(${m.quantity}) filter (where ${m.type} in ('waste', 'issue')), 0)`,
        kiem_ke_lech: sql<string>`coalesce(sum(${m.quantity}) filter (where ${m.type} = 'adjustment' and ${m.reference} = 'Kiểm kê'), 0)`,
        hoan_huy_don: sql<string>`coalesce(sum(${m.quantity}) filter (where ${m.type} = 'adjustment' and ${m.notes} like 'Hoàn kho:%'), 0)`,
      })
      .from(m)
      .innerJoin(i, eq(i.id, m.item_id))
      .leftJoin(schema.inventoryCategories, eq(schema.inventoryCategories.id, i.category_id))
      .where(
        and(
          eq(i.branch_id, scope.branchId),
          eq(i.organization_id, scope.organizationId),
          sql`${m.created_at} >= ${from}`,
          sql`${m.created_at} < ${to}`,
        ),
      )
      .groupBy(i.id, schema.inventoryCategories.name)
      .orderBy(i.name);

    // Lần kiểm kê gần nhất của từng mặt hàng (mọi thời gian, không theo kỳ)
    const lastCount = await db
      .select({
        item_id: m.item_id,
        luc: sql<string>`max(${m.created_at})`,
      })
      .from(m)
      .innerJoin(i, eq(i.id, m.item_id))
      .where(and(eq(i.branch_id, scope.branchId), eq(m.type, "adjustment"), eq(m.reference, "Kiểm kê")))
      .groupBy(m.item_id);
    const kk = new Map(lastCount.map((r) => [r.item_id, r.luc]));

    const items = rows.map((r) => {
      const tieuHao = Number(r.tieu_hao_sl) - Number(r.hoan_huy_don);
      return {
        ...r,
        nhap_sl: Number(r.nhap_sl),
        nhap_tien: Math.round(Number(r.nhap_tien)),
        tieu_hao_sl: tieuHao,
        tieu_hao_tien: Math.round(tieuHao * r.cost_per_unit),
        huy_sl: Number(r.huy_sl),
        kiem_ke_lech: Number(r.kiem_ke_lech),
        hoan_huy_don: Number(r.hoan_huy_don),
        current_stock: Number(r.current_stock),
        min_stock: Number(r.min_stock),
        pack_size: Number(r.pack_size),
        kiem_ke_gan_nhat: kk.get(r.item_id) ?? null,
      };
    });

    return c.json({
      success: true,
      data: {
        startDate,
        endDate,
        tong_nhap: items.reduce((s, x) => s + x.nhap_tien, 0),
        tong_tieu_hao: items.reduce((s, x) => s + x.tieu_hao_tien, 0),
        items,
      },
    });
  },
);

/** GET /movements?itemId - 50 dòng phiếu mới nhất của chi nhánh, hoặc của riêng một mặt hàng. */
inventory.get("/movements", canRead, zValidator("query", movementQuerySchema), async (c) => {
  const { itemId } = c.req.valid("query");
  const scope = scopeOf(c);
  if (itemId) await requireInBranch(items, [itemId], scope, "item_not_found");

  const rows = await db
    .select({
      id: movements.id,
      item_id: movements.item_id,
      type: movements.type,
      quantity: movements.quantity,
      reference: movements.reference,
      notes: movements.notes,
      created_at: movements.created_at,
      item_name: items.name,
    })
    .from(movements)
    .innerJoin(items, eq(items.id, movements.item_id))
    .where(itemId ? eq(movements.item_id, itemId) : inBranch(items, scope))
    .orderBy(desc(movements.created_at))
    .limit(50);
  return c.json({ success: true, data: rows });
});

// --- Lô hạt đang dùng ---

/**
 * Nhóm tùy chọn "Loại hạt" trên POS chỉ có Robusta/Arabica/Culi/Mộc — không có vùng
 * trồng. Nhưng kho lại đếm theo từng lô ("Hạt Arabica — Brazil Cerrado"), vì lô mới
 * khác giá lẫn khác vị. Nhập lô Ethiopia thay Brazil mà công thức vẫn trỏ lô cũ là
 * trừ vào bao đã hết.
 *
 * Hai endpoint dưới cho phép đổi lô bằng MỘT cú bấm thay vì mở lại từng món.
 */
const BEAN_GROUP_NAME = "Loại hạt";

inventory.get("/bean-lots", requirePermission("inventory:read"), async (c) => {
  const scope = scopeOf(c);

  const rows = await db
    .select({
      modifier_id: schema.modifiers.id,
      modifier_name: schema.modifiers.name,
      sort_order: schema.modifiers.sort_order,
      inventory_item_id: schema.modifierIngredients.inventory_item_id,
      replaces_item_id: schema.modifierIngredients.replaces_item_id,
      item_name: schema.inventoryItems.name,
      current_stock: schema.inventoryItems.current_stock,
    })
    .from(schema.modifiers)
    .innerJoin(schema.modifierGroups, eq(schema.modifiers.group_id, schema.modifierGroups.id))
    .leftJoin(
      schema.modifierIngredients,
      eq(schema.modifierIngredients.modifier_id, schema.modifiers.id),
    )
    .leftJoin(
      schema.inventoryItems,
      eq(schema.modifierIngredients.inventory_item_id, schema.inventoryItems.id),
    )
    .where(
      and(
        eq(schema.modifierGroups.branch_id, scope.branchId),
        eq(schema.modifierGroups.name, BEAN_GROUP_NAME),
      ),
    )
    .orderBy(schema.modifiers.sort_order);

  return c.json({ success: true, data: rows });
});

/** POST /bean-lots - Đổi lô hạt cho một tùy chọn. Chọn đúng hạt nền nghĩa là không thay gì. */
inventory.post("/bean-lots", canUpdate, zValidator("json", swapBeanLotSchema), async (c) => {
  const { modifierId, inventoryItemId, replacesItemId } = c.req.valid("json");
  const scope = scopeOf(c);
  await requireModifiersInBranch([modifierId], scope);
  await requireInBranch(items, [inventoryItemId, replacesItemId], scope, "inventory_item_not_found");

  await db.transaction(async (tx) => {
    await tx.delete(schema.modifierIngredients).where(eq(schema.modifierIngredients.modifier_id, modifierId));
    if (inventoryItemId === replacesItemId) return;
    await tx.insert(schema.modifierIngredients).values({
      modifier_id: modifierId,
      inventory_item_id: inventoryItemId,
      // Phép THAY giữ nguyên lượng của công thức nền, nên không cộng thêm gì.
      quantity_delta: "0",
      replaces_item_id: replacesItemId,
    });
  });
  return c.json({ success: true, data: { modifierId } });
});

// --- Nhóm hàng ---

inventory.get("/categories", canRead, async (c) => {
  const rows = await db.select().from(categories).where(inBranch(categories, scopeOf(c)));
  return c.json({ success: true, data: rows });
});

inventory.post("/categories", canCreate, zValidator("json", createInventoryCategorySchema), async (c) => {
  const { branchId, organizationId } = scopeOf(c);
  const [created] = await db
    .insert(categories)
    .values({ branch_id: branchId, organization_id: organizationId, name: c.req.valid("json").name })
    .returning();
  return c.json({ success: true, data: created }, 201);
});

export { inventory };
