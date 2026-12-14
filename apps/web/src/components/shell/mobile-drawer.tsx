"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { useTranslation } from "@/stores/lang-store";
import type { NavGroup } from "@/lib/nav";
import { NavList } from "./nav-list";
import { UserRow } from "./user-row";

/**
 * Menu trượt cho quản lý trên điện thoại (dưới 768px).
 * Nền che tối ĐẶC, không `backdrop-blur` (máy yếu khựng khi làm mờ).
 */
export function MobileDrawer({
  open,
  onClose,
  groups,
  pathname,
  orgName,
  userName,
  userRole,
  onLogout,
}: {
  open: boolean;
  onClose: () => void;
  groups: NavGroup[];
  pathname: string;
  orgName: string;
  userName: string;
  userRole: string;
  onLogout: () => void;
}) {
  const { lang } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-sidebar-border bg-sidebar shadow-xl"
        style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex h-15 shrink-0 items-center justify-between gap-2 border-b border-sidebar-border pl-4 pr-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandLogo size={28} className="shrink-0 text-accent-text" />
            <span className="truncate font-bold text-sidebar-foreground">{orgName}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === "vi" ? "Đóng menu" : "Close menu"}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <NavList groups={groups} pathname={pathname} onNavigate={onClose} />
        <UserRow name={userName} role={userRole} onLogout={onLogout} />
      </div>
    </div>
  );
}
