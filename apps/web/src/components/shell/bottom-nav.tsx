"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { isActive, type NavItem } from "@/lib/nav";
import { useTranslation } from "@/stores/lang-store";

/**
 * Thanh menu dưới, cao 64px + vạch gạt. Nhân viên: cố định MỌI cỡ màn hình.
 * Quản lý: chỉ dưới 768px. Tối đa 5 mục.
 *
 * ⚠️ Đổi chiều cao thì đổi luôn đệm đáy `<main>` trong `(dashboard)/layout.tsx`.
 */
export function BottomNav({
  items,
  pathname,
  staffNav,
}: {
  items: NavItem[];
  pathname: string;
  staffNav: boolean;
}) {
  const { lang } = useTranslation();
  const shown = items.slice(0, 5);
  // Nhãn ngắn — "Bảng điều khiển" xuống 2 dòng làm lệch icon.
  const label = (item: NavItem) =>
    item.href === "/dashboard" ? (lang === "vi" ? "Tổng quan" : "Home") : item.label;

  return (
    <nav
      className={cn(
        "fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-background shadow-[0_-1px_8px_rgba(0,0,0,0.06)] dark:shadow-[0_-1px_8px_rgba(0,0,0,0.4)]",
        !staffNav && "md:hidden",
      )}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div
        className="grid h-16"
        style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}
      >
        {shown.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-w-0 flex-col items-center justify-center gap-1 px-1 transition-colors",
                active ? "text-accent-text" : "text-muted-foreground hover:text-foreground active:text-foreground",
              )}
            >
              {active && <span className="absolute inset-x-3 top-0 h-0.5 rounded-b-full bg-primary" />}
              <span
                className={cn(
                  "flex h-8 w-full items-center justify-center rounded-lg transition-colors",
                  active && "bg-primary/10",
                )}
              >
                <item.icon className="h-5.5 w-5.5" strokeWidth={active ? 2.4 : 2} />
              </span>
              <span className={cn("max-w-full truncate text-[11px] leading-none", active ? "font-semibold" : "font-medium")}>
                {label(item)}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
