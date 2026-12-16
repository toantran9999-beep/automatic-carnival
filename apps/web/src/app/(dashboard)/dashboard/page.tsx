"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@restai/ui/components/button";
import { AlertTriangle, ArrowRight, RefreshCw } from "lucide-react";
import { useAuthStore } from "@/stores/auth-store";
import { useOverview, useRecentOrders } from "@/hooks/use-dashboard";
import { useTranslation } from "@/stores/lang-store";
import { PageHeader } from "@/components/page-header";
import { isManagerRole, landingPathForRole } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { KpiCards } from "./_components/kpi-cards";
import { AttentionStrip } from "./_components/attention-strip";
import { RevenueWeekChart } from "./_components/revenue-week-chart";
import { HourlyChart } from "./_components/hourly-chart";
import { PaymentDonut } from "./_components/payment-donut";
import { TopItemsToday } from "./_components/top-items-today";
import { LowStockCard } from "./_components/low-stock-card";
import { ShiftStatusCard } from "./_components/shift-status-card";
import { RecentOrdersCard } from "./_components/recent-orders-card";
import { OrderMixCard } from "./_components/order-mix-card";

const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export default function DashboardPage() {
  const { user } = useAuthStore();
  const router = useRouter();
  const { t, lang } = useTranslation();
  const vi = lang === "vi";

  // Chỉ quản lý trở lên mới xem Tổng quan — thu ngân/phục vụ bị đưa về màn của họ.
  useEffect(() => {
    if (user && !isManagerRole(user.role)) {
      router.replace(landingPathForRole(user.role));
    }
  }, [user, router]);

  const overview = useOverview();
  const recent = useRecentOrders();

  if (user && !isManagerRole(user.role)) return null;

  const data = overview.data;
  const loading = overview.isLoading && !data;
  const refreshing = overview.isFetching || recent.isFetching;
  // Có số cũ mà lần tải mới hỏng → vẫn hiện số cũ, kèm dải báo lỗi + giờ của số.
  const failed = !!overview.error;

  const now = new Date();
  const weekday = vi
    ? ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"][now.getDay()]
    : now.toLocaleDateString("en-US", { weekday: "long" });
  const updatedAt = overview.dataUpdatedAt ? hhmm(overview.dataUpdatedAt) : null;

  // Làm mới = cả số tổng lẫn đơn gần đây (trước chỉ làm mới số tổng).
  const refreshAll = () => {
    overview.refetch();
    recent.refetch();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("dashboard.title")}
        description={
          <>
            {weekday}, {now.getDate()}/{now.getMonth() + 1}/{now.getFullYear()}
            {updatedAt && (
              <span className="whitespace-nowrap">
                {" · "}
                {vi ? "cập nhật lúc" : "updated"} {updatedAt}
              </span>
            )}
          </>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={refreshAll} disabled={refreshing} aria-label={t("dashboard.refresh")}>
              <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
              <span className="ml-2 hidden sm:inline">
                {refreshing ? (vi ? "Đang tải…" : "Loading…") : t("dashboard.refresh")}
              </span>
            </Button>
            <Link href="/reports" className={buttonVariants({ variant: "outline" })}>
              {vi ? "Xem báo cáo" : "Reports"}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </div>
        }
      />

      {failed && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/[0.06] p-3 pl-4"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">
            {data && updatedAt
              ? vi
                ? `Chưa tải được số liệu mới. Đang xem số liệu lúc ${updatedAt}.`
                : `Could not load new data. Showing data from ${updatedAt}.`
              : `${t("dashboard.errorStats")}: ${(overview.error as Error).message}`}
          </p>
          <Button variant="outline" onClick={refreshAll}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {t("dashboard.retry")}
          </Button>
        </div>
      )}

      {(data || loading) && (
        // Số đang cũ (lỗi) hoặc đang tải lại → làm nhạt nhẹ, đừng giấu.
        <div className={cn("space-y-4 transition-opacity", failed && "opacity-70")}>
          <KpiCards data={data} isLoading={loading} />
          <AttentionStrip
            unprinted={data?.today.unprintedTables}
            openOrders={data?.today.activeOrders}
            isLoading={loading}
          />

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">
              <RevenueWeekChart days={data?.days ?? []} isLoading={loading} />
            </div>
            <PaymentDonut
              paymentMethods={data?.paymentMethods ?? []}
              isLoading={loading}
              // Cùng một tập đơn với vòng tròn → hai số phải bằng nhau.
              todayRevenue={data?.today.revenue}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">
              <HourlyChart hourly={data?.hourly ?? []} todayRevenue={data?.today.revenue} isLoading={loading} />
            </div>
            <TopItemsToday topItems={data?.topItems ?? []} isLoading={loading} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">
              <RecentOrdersCard
                orders={recent.data ?? []}
                isLoading={recent.isLoading}
                error={recent.error && !recent.data ? recent.error : null}
                onRetry={() => recent.refetch()}
              />
            </div>
            <div className="grid content-start gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <ShiftStatusCard />
              <OrderMixCard
                orderTypes={data?.orderTypes ?? []}
                cancelledOrders={data?.today.cancelledOrders ?? 0}
              />
              <div className="sm:col-span-2 lg:col-span-1">
                <LowStockCard />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
