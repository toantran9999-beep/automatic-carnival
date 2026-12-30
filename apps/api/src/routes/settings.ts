import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@restai/db";
import type { TenantContext } from "@restai/types";
import { updateBranchSettingsSchema, updateOrgSettingsSchema } from "@restai/validators";
import type { AppEnv } from "../types.js";
import { authMiddleware } from "../middleware/auth.js";
import { rateLimiter } from "../middleware/rate-limit.js";
import { requirePermission } from "../middleware/rbac.js";
import { requireBranch, tenantMiddleware } from "../middleware/tenant.js";
import { orNotFound, scopeOf, toColumns } from "../lib/branch-scope.js";
import { maskBranchSecrets, mergeBranchSecrets } from "../lib/branch-secrets.js";
import { hashPassword, verifyPassword } from "../lib/hash.js";
import { t } from "../lib/i18n.js";
import { signOrdersGateToken } from "../lib/jwt.js";
import { logger } from "../lib/logger.js";
import { wsManager } from "../ws/manager.js";

const { organizations, branches } = schema;

const settings = new Hono<AppEnv>();
settings.use("*", authMiddleware, tenantMiddleware);

/** Chi nhánh đang chọn. Kèm mã quán để chủ quán này không đụng được chi nhánh của quán khác. */
const thisBranch = (scope: TenantContext) =>
  and(eq(branches.id, scope.branchId), eq(branches.organization_id, scope.organizationId));

// ── Thông tin quán (dùng chung mọi chi nhánh) ──

settings.get("/org", async (c) => {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, scopeOf(c).organizationId));
  return c.json({ success: true, data: orNotFound(org, "org_not_found") });
});

settings.patch("/org", requirePermission("org:update"), zValidator("json", updateOrgSettingsSchema), async (c) => {
  const changes = toColumns(c.req.valid("json"), { name: "name", logoUrl: "logo_url", settings: "settings" });
  const [updated] = await db
    .update(organizations)
    .set({ ...changes, updated_at: new Date() })
    .where(eq(organizations.id, scopeOf(c).organizationId))
    .returning();
  return c.json({ success: true, data: updated });
});

// ── Chi nhánh đang chọn ──

settings.get("/branch", requireBranch, async (c) => {
  const [branch] = await db.select().from(branches).where(thisBranch(scopeOf(c)));
  return c.json({ success: true, data: maskBranchSecrets(orNotFound(branch, "branch_not_found")) });
});

// settings:update để branch_manager (Quản lý) cũng chỉnh được cài đặt chi nhánh
settings.patch(
  "/branch",
  requirePermission("settings:update"),
  zValidator("json", updateBranchSettingsSchema),
  requireBranch,
  async (c) => {
    const body = c.req.valid("json");
    const scope = scopeOf(c);

    const changes = toColumns(body, {
      name: "name",
      address: "address",
      phone: "phone",
      taxRate: "tax_rate",
      timezone: "timezone",
      currency: "currency",
    });
    // Mỗi ô ở trang Cài đặt là MỘT khoá trong cột jsonb `settings`.
    const options = toColumns(body, {
      inventoryEnabled: "inventory_enabled",
      printMode: "print_mode",
      printDriver: "print_driver",
      hidePosNav: "hide_pos_nav",
      receipt: "receipt",
      showBestSellers: "show_best_sellers",
      bestSellersLimit: "best_sellers_limit",
      bestSellersDays: "best_sellers_days",
      autoPrintReceiptOnPaid: "auto_print_receipt_on_paid",
    });
    if (body.settings !== undefined || Object.keys(options).length > 0) {
      const [current] = await db.select({ settings: branches.settings }).from(branches).where(thisBranch(scope));
      // Gửi cả cục `settings` thì cục đó thay bản đang lưu (ô khóa để trống = giữ nguyên khóa,
      // xem branch-secrets.ts); không gửi thì lấy bản đang lưu. Rồi mới đè từng ô lên trên.
      const base = body.settings === undefined ? current?.settings : mergeBranchSecrets(body.settings, current?.settings);
      changes.settings = { ...(base as object | null | undefined), ...options };
    }

    const [updated] = await db
      .update(branches)
      .set({ ...changes, updated_at: new Date() })
      .where(thisBranch(scope))
      .returning();

    // Báo mọi máy trong chi nhánh bỏ cache cài đặt ngay (VD: bật/tắt nhóm "Bán chạy",
    // đổi mẫu hóa đơn) thay vì đợi hết hạn cache.
    await wsManager.publish(`branch:${scope.branchId}`, {
      type: "menu:updated",
      payload: { source: "settings" },
      timestamp: Date.now(),
    });

    return c.json({ success: true, data: maskBranchSecrets(updated) });
  },
);

/* ------------------------------------------------------------------------- *
 * MÃ MỞ KHOÁ TAB ĐƠN HÀNG
 *
 * Nhân viên tọc mạch đơn cũ (tên khách, tiền từng đơn, ai bấm đơn, từng lần thu
 * tiền). Từ nay muốn xem phải nhập mã của chủ quán.
 *
 * ⚠️ Mã lưu dạng BĂM argon2, không bao giờ lưu mã thật, và `maskBranchSecrets`
 * xoá nó khỏi mọi đường trả chi nhánh về trình duyệt — giao diện chỉ thấy cờ
 * `orders_gate.code_set`.
 * ------------------------------------------------------------------------- */

const ordersGateCodeSchema = z.object({
  /** Để trống = XOÁ mã, tức mở khoá tab cho mọi người như trước. */
  code: z.string().max(64),
});

/**
 * PUT /orders-gate — đặt/đổi/xoá mã.
 *
 * ⚠️ Quyền `org:update` chứ KHÔNG phải `settings:update`: `settings:update` thì
 * `branch_manager` cũng có (cố ý, xem PATCH /branch), mà để quản lý chi nhánh
 * tự đổi được mã đang khoá chính họ thì cái khoá vô nghĩa.
 */
settings.put(
  "/orders-gate",
  requirePermission("org:update"),
  zValidator("json", ordersGateCodeSchema),
  async (c) => {
    const tenant = c.get("tenant") as any;
    if (!tenant.branchId) {
      return c.json(
        { success: false, error: { code: "BAD_REQUEST", message: t(c, "branch_header_required") } },
        400,
      );
    }

    const code = c.req.valid("json").code.trim();
    if (code && code.length < 4) {
      return c.json(
        { success: false, error: { code: "BAD_REQUEST", message: "Mã phải từ 4 ký tự trở lên." } },
        400,
      );
    }

    const [branch] = await db
      .select({ settings: branches.settings })
      .from(branches)
      .where(thisBranch(tenant));
    if (!branch) {
      return c.json(
        { success: false, error: { code: "NOT_FOUND", message: t(c, "branch_not_found") } },
        404,
      );
    }

    const next: any = branch.settings && typeof branch.settings === "object"
      ? structuredClone(branch.settings)
      : {};
    if (code) {
      next.orders_gate = { code_hash: await hashPassword(code) };
    } else {
      delete next.orders_gate;
    }

    const [updated] = await db
      .update(branches)
      .set({ settings: next, updated_at: new Date() })
      .where(thisBranch(tenant))
      .returning();

    const user = c.get("user") as any;
    logger.info("orders-gate: doi ma mo khoa", {
      branchId: tenant.branchId,
      userId: user?.sub,
      enabled: Boolean(code),
    });

    return c.json({ success: true, data: maskBranchSecrets(updated) });
  },
);

/**
 * POST /orders-gate/verify — đổi mã lấy VÉ 5 phút.
 *
 * ⚠️ Đếm số lần thử theo TỪNG NGƯỜI, không theo IP: cả quán chung một địa chỉ
 * mạng, đếm theo IP là một người gõ sai vài lần thì khoá cả quán.
 */
settings.post(
  "/orders-gate/verify",
  rateLimiter(10, 5 * 60_000, "orders-gate", (c) => (c.get("user") as any)?.sub),
  zValidator("json", z.object({ code: z.string().min(1).max(64) })),
  async (c) => {
    const tenant = c.get("tenant") as any;
    const user = c.get("user") as any;
    if (!tenant.branchId) {
      return c.json(
        { success: false, error: { code: "BAD_REQUEST", message: t(c, "branch_header_required") } },
        400,
      );
    }

    const [branch] = await db
      .select({ settings: branches.settings })
      .from(branches)
      .where(thisBranch(tenant));

    const codeHash = (branch?.settings as any)?.orders_gate?.code_hash;
    // Chưa đặt mã = chưa khoá: cấp vé luôn cho khỏi chặn oan.
    if (!codeHash) {
      return c.json({
        success: true,
        data: { ticket: await signOrdersGateToken({ sub: user.sub, branch: tenant.branchId }) },
      });
    }

    // ⚠️ Thứ tự tham số là (hash, mã thật) — dễ viết ngược.
    const ok = await verifyPassword(codeHash, c.req.valid("json").code);
    if (!ok) {
      logger.warn("orders-gate: nhap SAI ma mo khoa", {
        branchId: tenant.branchId,
        userId: user?.sub,
        role: user?.role,
      });
      return c.json(
        { success: false, error: { code: "BAD_CODE", message: "Mã không đúng." } },
        403,
      );
    }

    logger.info("orders-gate: da mo khoa tab Don hang", {
      branchId: tenant.branchId,
      userId: user?.sub,
      role: user?.role,
    });
    return c.json({
      success: true,
      data: { ticket: await signOrdersGateToken({ sub: user.sub, branch: tenant.branchId }) },
    });
  },
);

export { settings };
