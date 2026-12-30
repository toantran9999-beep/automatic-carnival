import { createMiddleware } from "hono/factory";
import type { CustomerJwtPayload, JwtPayload } from "@restai/types";
import type { AppEnv } from "../types.js";
import { AppError } from "./error-handler.js";

/** Chủ quán và chủ hệ thống vào được mọi chi nhánh; người khác chỉ chi nhánh ghi trong vé. */
export const hasGlobalAccess = (user: { role: string } | undefined) =>
  user?.role === "super_admin" || user?.role === "org_admin";

/**
 * Xác định yêu cầu này đang thao tác ở quán nào, chi nhánh nào. Chạy sau `authMiddleware`.
 *
 * Quán lấy từ VÉ, không bao giờ từ thứ máy khách gửi. Chi nhánh thì máy khách chọn (header
 * `x-branch-id`, không có thì `?branchId=`) nên phải kiểm người này có được vào đó không.
 */
export const tenantMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user") as JwtPayload | CustomerJwtPayload | undefined;
  if (!user) throw new AppError("UNAUTHORIZED", "token_required", 401);

  // Vé của khách quét QR gắn cứng một chi nhánh, khỏi chọn.
  if (user.role === "customer") {
    c.set("tenant", { organizationId: user.org, branchId: (user as CustomerJwtPayload).branch });
    return next();
  }

  const branchId = c.req.header("x-branch-id") || c.req.query("branchId") || null;
  const allowed = (user as JwtPayload).branches;
  if (branchId && !hasGlobalAccess(user) && allowed && !allowed.includes(branchId)) {
    throw new AppError("FORBIDDEN", "no_branch_access", 403);
  }

  // ⚠️ Chưa chọn chi nhánh thì `branchId` là null dù kiểu ghi là string. Đường nào bắt buộc
  // phải có thì đặt `requireBranch` ngay sau.
  c.set("tenant", { organizationId: user.org, branchId: branchId! });
  return next();
});

export const requireBranch = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get("tenant")?.branchId) throw new AppError("BAD_REQUEST", "branch_header_required", 400);
  return next();
});
