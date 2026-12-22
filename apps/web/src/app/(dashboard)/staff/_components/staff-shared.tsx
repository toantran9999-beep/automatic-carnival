import { ROLES } from "@restai/config";

/** Vai trò gán được trong app, quyền cao trước. */
export const STAFF_ROLES = ["org_admin", "branch_manager", "cashier", "waiter", "kitchen"] as const;

/** Số nhỏ = quyền cao. Phải khớp `roleLevel` ở `apps/api/src/routes/staff.ts`. */
export function roleLevel(role: string | undefined): number {
  return (ROLES as Record<string, { level: number }>)[role ?? ""]?.level ?? 99;
}

/** Không ai tạo/sửa được tài khoản quyền CAO hơn mình — máy chủ cũng chặn. */
export function canManageRole(actor: string | undefined, target: string): boolean {
  return roleLevel(target) >= roleLevel(actor);
}

export function staffRoleName(role: string, vi: boolean): string {
  const names: Record<string, [string, string]> = {
    super_admin: ["Admin hệ thống", "Super admin"],
    org_admin: ["Admin", "Admin"],
    branch_manager: ["Quản lý", "Manager"],
    cashier: ["Thu ngân", "Cashier"],
    waiter: ["Phục vụ", "Waiter"],
    kitchen: ["Bếp (cũ)", "Kitchen (legacy)"],
  };
  const n = names[role];
  return n ? n[vi ? 0 : 1] : role;
}

/** Vai trò đó làm được gì — tóm tắt từ `PERMISSIONS` và `allowedPaths`. */
export function staffRoleHint(role: string, vi: boolean): string {
  const hints: Record<string, [string, string]> = {
    org_admin: [
      "Toàn quyền cài đặt, thực đơn, kho, báo cáo. Bán hàng chỉ xem.",
      "Full settings, menu, stock and reports. Sales are view-only.",
    ],
    branch_manager: [
      "Như Admin, trừ tên quán, thêm chi nhánh và mã khoá đơn cũ. Bán hàng chỉ xem.",
      "Like Admin, except shop name, new branches and the past-orders lock. Sales are view-only.",
    ],
    cashier: [
      "Bán hàng, tính tiền, mở và đóng ca. Không xem doanh thu, báo cáo.",
      "Sells, takes payment, opens and closes shifts. No revenue or reports.",
    ],
    waiter: [
      "Gọi món và tính tiền tại bàn. Không mở hay đóng ca, không xem doanh thu.",
      "Takes orders and payments at the table. No shifts or revenue.",
    ],
    kitchen: ["Vai trò cũ, chỉ xem đơn. Quán không có bếp nên thường không dùng.", "Legacy role, orders only."],
  };
  return hints[role]?.[vi ? 0 : 1] ?? "";
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  // Tên Việt: chữ gọi nằm cuối — "Nguyễn Văn Toàn" → "VT".
  return words.slice(-2).map((w) => w[0]).join("").toUpperCase() || "?";
}
