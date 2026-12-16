"use client";

import { LogOut, Menu } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/brand-logo";
import { NotificationBell } from "@/components/notification-bell";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { ClockNow } from "@/components/clock-now";
import { StationToggle } from "@/components/station-toggle";
import { PosShiftControl } from "@/app/(dashboard)/pos/_components/shift-controls";
import { useTranslation } from "@/stores/lang-store";
import { BranchPicker, type BranchOption } from "./branch-picker";

/**
 * Đầu trang, cao 60px (+ vùng tai thỏ).
 *
 * ⚠️ Nền ĐẶC, không `backdrop-blur`: làm mờ nền bắt GPU vẽ lại mỗi khung hình khi
 * cuộn — máy POS Android giá rẻ khựng thấy rõ.
 */
export function Topbar({
  pathname,
  staffNav,
  orgName,
  branches,
  branchId,
  onBranchChange,
  userName,
  onOpenMenu,
  onLogout,
}: {
  pathname: string;
  /** Nhân viên: không có thanh bên → tên quán + nút đăng xuất nằm ở đây. */
  staffNav: boolean;
  orgName: string;
  branches: BranchOption[];
  branchId: string | null;
  onBranchChange: (id: string) => void;
  userName: string;
  onOpenMenu: () => void;
  onLogout: () => void;
}) {
  const { t, lang } = useTranslation();
  // Ca làm việc — hiện trên Bán hàng VÀ Bàn ăn để đầu/cuối ca (chưa có khách,
  // không cần chọn bàn) vẫn mở/đóng ca ngay từ đây.
  const showShift = pathname.startsWith("/pos") || pathname.startsWith("/tables");

  return (
    <header
      className="sticky top-0 z-40 shrink-0 border-b bg-background"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className="flex h-15 items-center gap-2 px-3 md:px-4">
        {!staffNav && (
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={onOpenMenu}
            aria-label={lang === "vi" ? "Mở menu" : "Open menu"}
          >
            <Menu className="h-5 w-5" />
          </Button>
        )}

        {/* Thương hiệu: nhân viên luôn thấy; quản lý chỉ thấy khi không có thanh bên (điện thoại). */}
        {/* ⚠️ shrink-0, KHÔNG min-w-0: điện thoại 390px thiếu chỗ, khung này từng bị bóp
            về gần 0 trong khi logo bên trong không co → logo tràn đè lên mép khung chi
            nhánh (anh Toàn chụp 17/12/2026). Chỗ thiếu phải do khung chi nhánh co. */}
        <div className={cn("flex shrink-0 items-center gap-2", !staffNav && "md:hidden")}>
          <BrandLogo size={26} className="shrink-0 text-accent-text" />
          <span className="hidden max-w-[10rem] truncate font-bold sm:inline">{orgName}</span>
        </div>

        {/* min-w-0: chữ trong khung không xuống dòng nên mặc định khung KHÔNG co được —
            phải cho phép co, tên chi nhánh tự cắt "…". */}
        <BranchPicker
          branches={branches}
          value={branchId}
          onChange={onBranchChange}
          className="h-10 min-w-0 max-w-[11rem] md:max-w-[16rem]"
        />

        {/* gap-2: nút 40px nới vùng bấm ra 44px — khoảng cách < 4px thì hai vùng chồng nhau. */}
        <div className="ml-auto flex items-center gap-2">
          {showShift && <PosShiftControl />}
          {/* Trạm in tại quầy (theo thiết bị) */}
          <StationToggle />
          <ClockNow />
          {/* Sáng/tối + màu nhấn + ngôn ngữ */}
          <ThemeSwitcher />
          <NotificationBell />
          {staffNav && (
            <>
              <span className="hidden max-w-[10rem] truncate text-sm text-muted-foreground md:inline">
                {userName}
              </span>
              <Button
                variant="ghost"
                size="icon"
                title={t("nav.logout")}
                aria-label={t("nav.logout")}
                onClick={onLogout}
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
