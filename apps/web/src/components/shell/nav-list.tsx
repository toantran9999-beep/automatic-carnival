"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { isActive, type NavGroup } from "@/lib/nav";

/** Danh sách menu theo nhóm — dùng cho thanh bên (mở/thu gọn) và menu trượt điện thoại. */
export function NavList({
  groups,
  pathname,
  collapsed = false,
  onNavigate,
}: {
  groups: NavGroup[];
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav className={cn("flex-1 overflow-y-auto overflow-x-hidden", collapsed ? "px-1 py-0.5 [scrollbar-width:thin]" : "px-3 py-2")}>
      {groups.map((group, gi) => (
        <div key={group.label} className={collapsed ? undefined : "mb-1"}>
          {collapsed ? (
            gi > 0 && <div className={cn("mx-2 border-t border-sidebar-border", collapsed ? "my-0.5" : "my-1")} />
          ) : (
            <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group.label}
            </p>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-3 rounded-xl text-sm transition-colors",
                    collapsed ? "mx-auto w-11 justify-center" : "px-3",
                    active
                      ? "bg-primary/10 font-semibold text-accent-text"
                      : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground",
                  )}
                >
                  <item.icon className="h-5 w-5 shrink-0" strokeWidth={active ? 2.3 : 2} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
