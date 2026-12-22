"use client";

import { useAuthStore } from "@/stores/auth-store";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { useOrgSettings, useBranches, useBranchSettings } from "@/hooks/use-settings";
import { useTranslation } from "@/stores/lang-store";
import { StationProvider } from "@/components/station-provider";
import { CacheSyncProvider } from "@/components/cache-sync-provider";
import { SessionExpiryProvider } from "@/components/session-expiry-provider";
import { landingPathForRole } from "@/lib/roles";
import { CACHE_STORAGE_KEY } from "@/lib/query-config";
import { allowedPaths, isPathAllowed, isStaffRole, navGroupsFor, roleLabel } from "@/lib/nav";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { BottomNav } from "@/components/shell/bottom-nav";
import { MobileDrawer } from "@/components/shell/mobile-drawer";
import { leaveGuard } from "@/stores/unsaved-store";
import type { BranchOption } from "@/components/shell/branch-picker";

/**
 * Khung mọi trang nội bộ. File này CHỈ ghép mảnh và giữ các luật chung:
 * đăng nhập, chặn đường dẫn theo vai trò, đổi chi nhánh, đăng xuất, các provider.
 * Phần nhìn nằm ở `components/shell/*`, menu + quyền ở `lib/nav.ts`.
 *
 * Chặn thao tác bán hàng của quản lý/admin (`blockLiveOps`, chỉ xem) nằm ở TỪNG
 * trang và ở máy chủ — khung không đụng tới.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, accessToken, logout, selectedBranchId, setSelectedBranch } =
    useAuthStore();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const hasSession = !!user && !!accessToken;
  const { data: org } = useOrgSettings({ enabled: hasSession });
  const { data: branches } = useBranches({ enabled: hasSession });
  const { data: branchSettings } = useBranchSettings();
  // Ẩn "POS (Bán hàng)" khỏi menu khi bật trong Cài đặt — vào POS qua màn Bàn ăn
  const hidePosNav = !!branchSettings?.settings?.hide_pos_nav;
  const availableBranches: BranchOption[] = branches ?? [];

  const handleBranchChange = useCallback(
    (branchId: string) => {
      if (branchId === selectedBranchId) return;
      setSelectedBranch(branchId);
      // XOÁ hẳn chứ không chỉ invalidate: invalidate vẫn hiện dữ liệu chi nhánh cũ ra
      // màn hình trong lúc tải lại — với cache giữ 24 giờ thì đó là hiện nhầm số liệu.
      queryClient.clear();
    },
    [selectedBranchId, setSelectedBranch, queryClient],
  );

  /**
   * Hết phiên thì về trang Đăng nhập, kể cả khi đang mở dở (máy chủ thu hồi phiên,
   * tài khoản bị khoá): theo dõi `accessToken` chứ không chỉ kiểm lúc mở trang, kẻo
   * kẹt mãi ở "Đang tải…". Mã QR kết nối đang quét dở được mang theo.
   *
   * ⚠️ Đọc bằng getState(): lần vẽ đầu của Next chưa có dữ liệu trong máy.
   */
  useEffect(() => {
    const s = useAuthStore.getState();
    if (s.user && s.accessToken) return;
    const connect =
      pathname === "/connections" && new URLSearchParams(window.location.search).get("connect");
    router.replace(connect ? `/login?connect=${encodeURIComponent(connect)}` : "/login");
  }, [user, accessToken, pathname, router]);

  /**
   * Chặn THẬT đường dẫn theo vai trò. `allowedPaths` trước đây chỉ dùng để lọc menu,
   * nên ẩn mục đi rồi gõ thẳng `/payments` hay `/reports` vẫn vào được — ra một trang
   * trống báo lỗi, vừa khó hiểu vừa lộ là có trang đó.
   */
  useEffect(() => {
    if (!user?.role) return;
    const ok = isPathAllowed(user.role, pathname);
    if (ok !== false) return; // null = vai trò không có trong bảng → không chặn
    const home = landingPathForRole(user.role);
    // Chống lặp vô hạn: đích đến mà cũng không được phép thì thôi, đứng yên.
    if (home === pathname || !allowedPaths[user.role]?.has(home)) return;
    router.replace(home);
  }, [pathname, user?.role, router]);

  const staffNav = isStaffRole(user?.role);

  // Vào màn POS thì tự thu gọn thanh bên để dành chỗ cho lưới món (mở lại được bằng nút)
  useEffect(() => {
    if (!staffNav && pathname.startsWith("/pos")) setCollapsed(true);
  }, [pathname, staffNav]);

  // Chi nhánh đang chọn không còn trong danh sách được phép → tự chọn chi nhánh đầu.
  useEffect(() => {
    if (availableBranches.length === 0) return;
    const stillAllowed = selectedBranchId
      ? availableBranches.some((b) => b.id === selectedBranchId)
      : false;
    if (!stillAllowed) {
      setSelectedBranch(availableBranches[0].id);
      queryClient.invalidateQueries();
    }
  }, [availableBranches, selectedBranchId, setSelectedBranch, queryClient]);

  const closeMenu = useCallback(() => setMobileOpen(false), []);
  // Hộp "chưa lưu" ở Cài đặt chuyển trang thay cho cú bấm menu → tự đóng menu trượt.
  useEffect(() => setMobileOpen(false), [pathname]);

  if (!user) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div className="animate-pulse text-muted-foreground">{t("common.loading")}</div>
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    // Cache thực đơn được ghi xuống localStorage và giữ 24 giờ → phải xoá khi đăng
    // xuất, kẻo người đăng nhập sau (chi nhánh/tổ chức khác) thấy dữ liệu của người trước.
    queryClient.clear();
    try {
      window.localStorage.removeItem(CACHE_STORAGE_KEY);
    } catch {
      // Trình duyệt chặn localStorage — bỏ qua, clear() ở trên đã dọn phần trong bộ nhớ.
    }
    router.push("/login");
  };

  const orgName = org?.name || "TODA POS";
  const groups = navGroupsFor(user.role, t, hidePosNav);
  const role = roleLabel(user.role, t);

  return (
    // ⚠️ h-dvh chứ KHÔNG phải h-screen (100vh): trên Android/WebView, 100vh cao hơn
    // vùng thật sự nhìn thấy vì tính cả phần bị thanh hệ thống che → khung cuộn cao
    // hơn màn hình, vuốt tới đáy rồi mà hàng cuối vẫn khuất bên dưới (mất luôn nút
    // Mở bàn / Thanh toán ở trang Bàn ăn). dvh tự co theo thanh hệ thống.
    <div className="flex h-dvh overflow-hidden">
      {/* Trạm in tại quầy: nghe order:new & tự in (chỉ khi máy này bật trạm) */}
      <StationProvider />
      {/* Nghe máy chủ báo thực đơn/cài đặt đổi → bỏ cache ngay (xem cache-sync-provider) */}
      <CacheSyncProvider />
      {/* Điện thoại nhân viên hết 8 tiếng là tự văng ra (trạm quầy & quản lý miễn trừ) */}
      <SessionExpiryProvider />

      {/* Nhân viên không có thanh bên — nhẹ DOM, hết đổi bố cục theo breakpoint. */}
      {!staffNav && (
        <Sidebar
          groups={groups}
          pathname={pathname}
          collapsed={collapsed}
          onToggle={() => setCollapsed((c) => !c)}
          orgName={orgName}
          userName={user.name}
          userRole={role}
          onLogout={() => leaveGuard(handleLogout)}
        />
      )}

      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar
          pathname={pathname}
          staffNav={staffNav}
          orgName={orgName}
          branches={availableBranches}
          branchId={selectedBranchId}
          onBranchChange={(id) => leaveGuard(() => handleBranchChange(id))}
          userName={user.name}
          onOpenMenu={() => setMobileOpen(true)}
          onLogout={() => leaveGuard(handleLogout)}
        />

        {!staffNav && (
          <MobileDrawer
            open={mobileOpen}
            onClose={closeMenu}
            groups={groups}
            pathname={pathname}
            orgName={orgName}
            userName={user.name}
            userRole={role}
            onLogout={() => leaveGuard(handleLogout)}
          />
        )}

        {/* Đệm đáy phải TÍNH ĐỘNG: thanh menu dưới là h-16 (64px) CỘNG thêm
            env(safe-area-inset-bottom). Đệm cứng pb-24 (96px) là thiếu chỗ trên máy
            có vạch gạt dưới (~34px) → hàng cuối bị che. Máy tính (md) của admin thì
            thanh menu ẩn nên không cần đệm.

            ⚠️ TUYỆT ĐỐI KHÔNG dùng `md:py-*` (hay `md:p-*`) ở đây — `py` là
            padding-block, đặt CẢ TRÊN LẪN DƯỚI, mà class có tiền tố `md:` luôn được
            ghi SAU class không tiền tố nên nó ĂN MẤT `pb-[calc(...)]` bên dưới, im
            lặng không báo lỗi gì. Đã trả giá: máy POS nằm ngang (≥768px, tài khoản
            nhân viên nên thanh menu KHÔNG ẩn) chỉ còn đệm 12px < nav 64px → vuốt hết
            cỡ vẫn mất ~52px cuối, đúng chỗ nút Hủy bàn / Thanh toán của thẻ bàn.
            Chỉ được đụng chiều trên bằng `md:pt-*`. */}
        <main
          className={cn(
            "flex-1 overflow-y-auto p-4 md:px-4 md:pt-3",
            staffNav
              ? "pb-[calc(5rem+env(safe-area-inset-bottom))]"
              : "pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-3",
          )}
        >
          {children}
        </main>

        <BottomNav items={groups.flatMap((g) => g.items)} pathname={pathname} staffNav={staffNav} />
      </div>
    </div>
  );
}
