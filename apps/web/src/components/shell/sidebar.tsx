"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/brand-logo";
import { useTranslation } from "@/stores/lang-store";
import type { NavGroup } from "@/lib/nav";
import { NavList } from "./nav-list";
import { UserRow } from "./user-row";

/**
 * Thanh bên cho quản lý/admin, từ 768px trở lên. Rộng 224px, thu gọn 68px
 * (tự thu khi vào màn Bán hàng — xem layout). Nhân viên không có thanh này.
 * Chi nhánh nằm ở đầu trang (một chỗ duy nhất, thấy cả khi thanh bên thu gọn).
 */
export function Sidebar({
  groups,
  pathname,
  collapsed,
  onToggle,
  orgName,
  userName,
  userRole,
  onLogout,
}: {
  groups: NavGroup[];
  pathname: string;
  collapsed: boolean;
  onToggle: () => void;
  orgName: string;
  userName: string;
  userRole: string;
  onLogout: () => void;
}) {
  const { t, lang } = useTranslation();
  const toggleLabel = collapsed
    ? lang === "vi" ? "Mở rộng menu" : "Expand menu"
    : lang === "vi" ? "Thu gọn menu" : "Collapse menu";

  return (
    <aside
      className={cn(
        "hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:flex",
        collapsed ? "w-[68px]" : "w-56",
      )}
    >
      <div
        className={cn(
          "flex h-15 shrink-0 items-center gap-2.5 border-b border-sidebar-border",
          collapsed ? "justify-center" : "px-4",
        )}
      >
        <BrandLogo size={30} className="shrink-0 text-accent-text" />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold leading-tight text-sidebar-foreground">{orgName}</p>
            <p className="truncate text-xs leading-tight text-muted-foreground">{t("nav.restaurantMgmt")}</p>
          </div>
        )}
      </div>

      <NavList groups={groups} pathname={pathname} collapsed={collapsed} />

      <div className={cn("px-3 pb-1", collapsed && "flex justify-center")}>
        <button
          type="button"
          onClick={onToggle}
          title={toggleLabel}
          aria-label={toggleLabel}
          className={cn(
            "flex h-11 items-center gap-3 rounded-xl text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
            collapsed ? "w-11 justify-center" : "w-full px-3",
          )}
        >
          {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          {!collapsed && <span>{toggleLabel}</span>}
        </button>
      </div>

      <UserRow name={userName} role={userRole} collapsed={collapsed} onLogout={onLogout} />
    </aside>
  );
}
