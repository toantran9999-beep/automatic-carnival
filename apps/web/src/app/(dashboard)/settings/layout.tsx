"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Map as MapIcon, MonitorCog, Printer, Smartphone, Store } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { UnsavedChangesGuard } from "@/components/settings/unsaved-guard";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";

/**
 * Khung chung cho Cài đặt: danh sách mục bên trái (màn hẹp thì thành dải trượt
 * ngang), biểu mẫu bên phải. Mỗi mục là một ĐƯỜNG DẪN THẬT, chia theo VIỆC chứ
 * không theo bảng dữ liệu — "In ấn" gom hết cấu hình in.
 *
 * Dòng nhỏ dưới tên mục ghi thiết lập đó áp dụng cho đâu, theo nơi lưu thật.
 */
const SECTIONS = [
  { href: "/settings/shop", icon: Building2, vi: "Quán", en: "Shop", scopeVi: "Cả quán + chi nhánh", scopeEn: "Shop + branch" },
  { href: "/settings/branches", icon: Store, vi: "Chi nhánh", en: "Branches", scopeVi: "Cả quán", scopeEn: "Whole shop" },
  { href: "/settings/printing", icon: Printer, vi: "In ấn", en: "Printing", scopeVi: "Theo chi nhánh", scopeEn: "Per branch" },
  { href: "/settings/pos", icon: MonitorCog, vi: "Màn bán hàng", en: "Sales screen", scopeVi: "Theo chi nhánh", scopeEn: "Per branch" },
  { href: "/settings/floor", icon: MapIcon, vi: "Sơ đồ bàn", en: "Floor plan", scopeVi: "Theo chi nhánh", scopeEn: "Per branch" },
  { href: "/settings/device", icon: Smartphone, vi: "Thiết bị này", en: "This device", scopeVi: "Chỉ máy này", scopeEn: "This device" },
] as const;

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const pathname = usePathname();
  const branchId = useAuthStore((s) => s.selectedBranchId);
  const navRef = useRef<HTMLElement | null>(null);

  // Màn hẹp: kéo mục đang chọn vào giữa tầm nhìn.
  // ⚠️ TUYỆT ĐỐI không dùng `scrollIntoView`: nó cuộn MỌI khung cha, đẩy lệch ngang
  // cả trang. Đặt thẳng `scrollLeft` thì không lan ra cha.
  useEffect(() => {
    const box = navRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-section="${pathname}"]`);
    if (!box || !el) return;
    box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
  }, [pathname]);

  return (
    <div className="@container space-y-4">
      <PageHeader
        title={vi ? "Cài đặt" : "Settings"}
        description={
          vi
            ? "Mỗi mục ghi rõ áp dụng cho cả quán, một chi nhánh hay chỉ máy này."
            : "Each section says whether it applies to the shop, one branch or this device."
        }
      />

      <div className="grid grid-cols-1 items-start gap-4 @[56rem]:grid-cols-[14rem_minmax(0,1fr)]">
        <nav
          ref={navRef}
          aria-label={vi ? "Các mục cài đặt" : "Settings sections"}
          className="relative -mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] @[56rem]:sticky @[56rem]:top-0 @[56rem]:mx-0 @[56rem]:flex-col @[56rem]:gap-0.5 @[56rem]:rounded-2xl @[56rem]:border @[56rem]:border-border @[56rem]:bg-card @[56rem]:p-2 @[56rem]:shadow-sm"
        >
          {SECTIONS.map(({ href, icon: Icon, ...s }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                data-section={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl border px-3 text-sm font-medium transition-colors @[56rem]:border-transparent @[56rem]:py-2",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-primary/40 bg-primary/10 font-semibold text-accent-text"
                    : "border-border bg-card text-foreground/75 hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                <span>
                  {vi ? s.vi : s.en}
                  <span className="hidden text-xs font-normal text-muted-foreground @[56rem]:block">
                    {vi ? s.scopeVi : s.scopeEn}
                  </span>
                </span>
              </Link>
            );
          })}
        </nav>

        {/* key theo chi nhánh: đổi chi nhánh là bỏ bản nháp của chi nhánh cũ, không lưu
            nhầm sang chi nhánh mới. */}
        <div key={branchId ?? "none"} className="min-w-0">
          {children}
        </div>
      </div>

      <UnsavedChangesGuard />
    </div>
  );
}
