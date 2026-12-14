import {
  LayoutDashboard,
  UtensilsCrossed,
  ClipboardList,
  Grid3X3,
  Package,
  Wifi,
  Users,
  CreditCard,
  BarChart3,
  Settings,
  Smartphone,
} from "lucide-react";

/**
 * Menu và quyền vào trang theo vai trò — dùng chung cho khung (`components/shell/*`)
 * và bộ chặn đường dẫn trong `(dashboard)/layout.tsx`.
 */

type T = (key: string, fallback?: string) => string;

export interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

const MANAGER_PATHS = [
  "/dashboard",
  "/pos",
  "/orders",
  "/tables",
  "/connections",
  "/menu",
  "/inventory",
  "/staff",
  "/payments",
  "/reports",
  "/settings",
];

export const allowedPaths: Record<string, Set<string>> = {
  org_admin: new Set(MANAGER_PATHS),
  branch_manager: new Set(MANAGER_PATHS),
  // Tổng quan (/dashboard) chỉ dành cho quản lý trở lên — nhân viên vận hành không thấy.
  // ⚠️ Thu ngân KHÔNG có "/payments": trang đó hiện doanh thu cả ngày của quán
  // (tổng thu, tiền mặt, thẻ, QR, tip). Thu tiền vẫn làm bình thường ở màn POS và
  // trang Bàn ăn. Đổi lại, nhân viên không tự in lại hóa đơn cũ được — chủ quán đã chọn vậy.
  cashier: new Set(["/pos", "/orders", "/tables", "/connections"]),
  waiter: new Set(["/pos", "/orders", "/tables", "/connections"]),
  // Màn Bếp/KDS đã gỡ (quán không có bếp) — vai trò cũ này chỉ còn xem đơn.
  kitchen: new Set(["/orders"]),
};

/** Thu ngân / phục vụ / bếp: không có thanh bên, dùng thanh menu dưới ở MỌI cỡ màn. */
export function isStaffRole(role: string | undefined): boolean {
  return !!role && ["cashier", "waiter", "kitchen"].includes(role);
}

/** So theo TIỀN TỐ: "/settings/pos" thuộc "/settings". */
export function isPathAllowed(role: string, pathname: string): boolean | null {
  const allowed = allowedPaths[role];
  if (!allowed) return null; // vai trò lạ (vd super_admin): khung không chặn
  return [...allowed].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== "/" && pathname.startsWith(href));
}

function allGroups(t: T): NavGroup[] {
  return [
    {
      label: t("nav.general"),
      items: [{ href: "/dashboard", label: t("nav.dashboard"), icon: LayoutDashboard }],
    },
    {
      label: t("nav.operations"),
      items: [
        { href: "/pos", label: t("nav.pos"), icon: Smartphone },
        { href: "/orders", label: t("nav.orders"), icon: ClipboardList },
        { href: "/tables", label: t("nav.tables"), icon: Grid3X3 },
        { href: "/connections", label: t("nav.connections"), icon: Wifi },
        { href: "/menu", label: t("nav.menu"), icon: UtensilsCrossed },
      ],
    },
    {
      label: t("nav.management"),
      items: [
        { href: "/inventory", label: t("nav.inventory"), icon: Package },
        { href: "/staff", label: t("nav.staff"), icon: Users },
        { href: "/payments", label: t("nav.payments"), icon: CreditCard },
      ],
    },
    {
      label: t("nav.business"),
      items: [
        { href: "/reports", label: t("nav.reports"), icon: BarChart3 },
        { href: "/settings", label: t("nav.settings"), icon: Settings },
      ],
    },
  ];
}

/**
 * Nhóm menu đúng vai trò. `hidePosNav` (Cài đặt → Màn bán hàng) ẩn mục Bán hàng:
 * nhân viên vào POS qua màn Bàn ăn.
 */
export function navGroupsFor(role: string | undefined, t: T, hidePosNav: boolean): NavGroup[] {
  const allowed = allowedPaths[role ?? ""] || allowedPaths.org_admin;
  return allGroups(t)
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => allowed.has(item.href) && !(hidePosNav && item.href === "/pos"),
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export function roleLabel(role: string, t: T): string {
  switch (role) {
    case "owner":
      return t("nav.role_owner");
    case "org_admin":
      return t("nav.role_admin");
    case "branch_manager":
      return t("nav.role_manager");
    case "cashier":
      return t("nav.role_cashier");
    case "waiter":
      return t("nav.role_waiter");
    case "kitchen":
      return t("nav.role_kitchen");
    default:
      return t("nav.role_staff");
  }
}
