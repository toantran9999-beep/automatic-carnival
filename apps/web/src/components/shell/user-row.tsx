"use client";

import { LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";

/** Tài khoản đang đăng nhập + nút đăng xuất, ở đáy thanh bên / menu trượt. */
export function UserRow({
  name,
  role,
  collapsed = false,
  onLogout,
}: {
  name: string;
  role: string;
  collapsed?: boolean;
  onLogout: () => void;
}) {
  const { t } = useTranslation();
  const avatar = (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold uppercase text-accent-text">
      {name?.charAt(0) || "?"}
    </div>
  );
  const logout = (
    <button
      type="button"
      onClick={onLogout}
      title={t("nav.logout")}
      aria-label={t("nav.logout")}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
    >
      <LogOut className="h-4.5 w-4.5" />
    </button>
  );

  return (
    <div className={cn("border-t border-sidebar-border p-2", collapsed && "flex flex-col items-center gap-1")}>
      {/* Thu gọn: chỉ giữ nút đăng xuất (tên hiện khi rê chuột) — thanh bên thấp,
          màn 768px cao vẫn còn chỗ cho đủ menu. */}
      {collapsed ? (
        <span title={`${name} · ${role}`}>{logout}</span>
      ) : (
        <div className="flex items-center gap-3 px-1">
          {avatar}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium leading-tight text-sidebar-foreground">{name}</p>
            <p className="truncate text-xs leading-tight text-muted-foreground">{role}</p>
          </div>
          {logout}
        </div>
      )}
    </div>
  );
}
