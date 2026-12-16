"use client";

import { useMemo, useState } from "react";
import { Button } from "@restai/ui/components/button";
import { DatePicker } from "@restai/ui/components/date-picker";
import { Label } from "@restai/ui/components/label";
import { AlertTriangle, Check, RefreshCw, Store, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/fetcher";
import { downloadReportExcel, type ReportExportData } from "@/lib/report-export";
import { useSalesReport, useTopItems, type TopItemReport } from "@/hooks/use-reports";
import { useBranches } from "@/hooks/use-settings";
import { useAuthStore } from "@/stores/auth-store";
import { cn, formatCurrency } from "@/lib/utils";
import { ReportStats } from "./_components/report-stats";
import { SalesChart } from "./_components/sales-chart";
import { PaymentMethodsChart } from "./_components/payment-methods-chart";
import { TopItemsList } from "./_components/top-items-list";
import { WeekdayChart, WEEKDAY_MIN_DAYS } from "./_components/weekday-chart";
import { ShiftHistoryList } from "./_components/shift-history-list";
import { useTranslation } from "@/stores/lang-store";
import { PageHeader } from "@/components/page-header";
import { addDays, addMonths, daysInRange, vnMonthStart, vnToday } from "@/lib/vn-date";

/** Phải khớp MAX_EXPORT_DAYS ở `routes/reports.ts`. */
const MAX_EXPORT_DAYS = 93;

/**
 * "Tất cả" — lùi xa hơn mọi dữ liệu có thể có. Máy chủ tự cắt theo dữ liệu thật nên
 * không cần biết trước ngày đầu tiên.
 */
const ALL_TIME_START = "2020-01-01";

type Range = { start: string; end: string };

/*
 * Mọi mốc ngày tính theo GIỜ VN (`lib/vn-date`). Trước đây dùng ngày UTC nên từ 0h
 * đến 7h sáng, bấm "Hôm nay" lại ra số của hôm qua.
 */
const PRESETS: { id: string; labelKey: string; range: () => Range }[] = [
  { id: "today", labelKey: "reports.today", range: () => ({ start: vnToday(), end: vnToday() }) },
  { id: "7d", labelKey: "reports.last7days", range: () => ({ start: addDays(vnToday(), -6), end: vnToday() }) },
  { id: "30d", labelKey: "reports.last30days", range: () => ({ start: addDays(vnToday(), -29), end: vnToday() }) },
  { id: "month", labelKey: "reports.thisMonth", range: () => ({ start: vnMonthStart(), end: vnToday() }) },
  // Khoảng dài: cần để với tới phần lịch sử nhập từ POS cũ.
  { id: "3m", labelKey: "reports.last3months", range: () => ({ start: addMonths(vnToday(), -3), end: vnToday() }) },
  { id: "12m", labelKey: "reports.last12months", range: () => ({ start: addMonths(vnToday(), -12), end: vnToday() }) },
  { id: "all", labelKey: "reports.allTime", range: () => ({ start: ALL_TIME_START, end: vnToday() }) },
];

/** '2026-12-09'..'2026-12-16' → "9/12 – 16/12/2026" (cùng năm thì chỉ ghi năm một lần). */
function rangeLabel(r: Range, vi: boolean): string {
  if (r.start === ALL_TIME_START) return vi ? "Toàn bộ dữ liệu" : "All data";
  const p = (iso: string) => iso.split("-").map(Number) as [number, number, number];
  const [ys, ms, ds] = p(r.start);
  const [ye, me, de] = p(r.end);
  if (r.start === r.end) return `${de}/${me}/${ye}`;
  return ys === ye ? `${ds}/${ms} – ${de}/${me}/${ye}` : `${ds}/${ms}/${ys} – ${de}/${me}/${ye}`;
}

export default function ReportsPage() {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  // Mặc định = đúng nút "7 ngày qua" (trước đây lùi 7 ngày + hôm nay = 8 ngày, không
  // khớp nút nào nên không có nút nào sáng).
  const defaults = useMemo(() => PRESETS[1].range(), []);
  const [startDate, setStartDate] = useState<string>(defaults.start);
  const [endDate, setEndDate] = useState<string>(defaults.end);
  const [draftStartDate, setDraftStartDate] = useState<string>(defaults.start);
  const [draftEndDate, setDraftEndDate] = useState<string>(defaults.end);
  const [allBranches, setAllBranches] = useState(false);
  const [exporting, setExporting] = useState(false);

  const user = useAuthStore((s) => s.user);
  const { data: branchList } = useBranches();
  const canViewAll =
    (user?.role === "org_admin" || user?.role === "super_admin") && (branchList?.length ?? 0) > 1;
  const effectiveAll = canViewAll && allBranches;

  const sales = useSalesReport(startDate, endDate, effectiveAll);
  const top = useTopItems(startDate, endDate, 10, effectiveAll);
  const salesData = sales.data;
  const topItems: TopItemReport[] = top.data ?? [];

  /** Khoảng đang chọn có lấn sang phần nhập từ POS cũ hay không. */
  const hasLegacyInRange = (salesData?.legacyDaysInRange ?? 0) > 0;

  const totalRevenue = salesData?.totalRevenue || 0;
  const totalOrders = salesData?.totalOrders || 0;
  const avgOrder = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;
  /** Số ngày thật sự có bán — máy chủ đếm sẵn theo từng thứ. */
  const sellingDays = (salesData?.weekday ?? []).reduce((s, w) => s + w.days, 0);
  const showWeekday = sales.isLoading || sellingDays >= WEEKDAY_MIN_DAYS;

  const error = sales.error || top.error;
  const isLoading = sales.isLoading || top.isLoading;
  const isRefreshing = sales.isFetching || top.isFetching;
  const hasPendingDateChanges = draftStartDate !== startDate || draftEndDate !== endDate;
  const invalidDateRange = !!draftStartDate && !!draftEndDate && draftStartDate > draftEndDate;

  const activePreset = PRESETS.find((p) => {
    const r = p.range();
    return r.start === startDate && r.end === endDate;
  })?.id;

  const updatedAt = sales.dataUpdatedAt
    ? new Date(sales.dataUpdatedAt).toLocaleTimeString(vi ? "vi-VN" : "en-US", { hour: "2-digit", minute: "2-digit" })
    : null;

  const refetchAll = () => {
    sales.refetch();
    top.refetch();
  };

  const applyRange = (range: Range) => {
    setDraftStartDate(range.start);
    setDraftEndDate(range.end);
    setStartDate(range.start);
    setEndDate(range.end);
  };

  const applyFilters = () => {
    if (invalidDateRange || !hasPendingDateChanges) return;
    setStartDate(draftStartDate);
    setEndDate(draftEndDate);
  };

  /**
   * Xuất Excel đúng khoảng ĐANG HIỂN THỊ (đã bấm Áp dụng), không phải khoảng đang
   * chọn dở trong ô ngày — tệp tải về phải khớp con số đang nhìn trên màn hình.
   */
  const handleExport = async () => {
    if (exporting) return;
    if (daysInRange(startDate, endDate) > MAX_EXPORT_DAYS) {
      toast.error(`Xuất chi tiết tối đa ${MAX_EXPORT_DAYS} ngày (khoảng 3 tháng) mỗi lần. Hãy chọn khoảng ngắn hơn.`);
      return;
    }
    setExporting(true);
    try {
      const params = new URLSearchParams({ startDate, endDate });
      if (effectiveAll) params.set("allBranches", "true");
      const data = await apiFetch<ReportExportData>(`/api/reports/export?${params}`);
      const fileName = await downloadReportExcel(data);
      toast.success(`Đã tải ${fileName}`);
    } catch (e: any) {
      toast.error(e?.message || "Không xuất được tệp Excel");
    } finally {
      setExporting(false);
    }
  };

  const shownRange = rangeLabel({ start: startDate, end: endDate }, vi);
  // Lỗi mà CHƯA có số nào → không có gì để xem, hiện khối lỗi to. Lỗi khi đã có số
  // (bấm Làm mới hỏng) → giữ số cũ, làm mờ, báo bằng một thanh — đừng xoá trắng trang.
  const hardError = !!error && !salesData;
  const staleError = !!error && !!salesData;

  return (
    <div className="space-y-4">
      <PageHeader
        title={vi ? "Báo cáo" : "Reports"}
        description={
          <>
            {shownRange}
            {effectiveAll && ` · ${t("reports.allBranches").toLowerCase()}`}
            {updatedAt && ` · ${vi ? "cập nhật lúc" : "updated"} ${updatedAt}`}
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={isRefreshing} onClick={refetchAll}>
              <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
              {isRefreshing ? (vi ? "Đang tải…" : "Loading…") : vi ? "Làm mới" : "Refresh"}
            </Button>
            <Button variant="outline" disabled={exporting || isLoading} onClick={handleExport}>
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
              {exporting ? "Đang xuất…" : "Xuất Excel"}
            </Button>
          </div>
        }
      />

      {/* Bộ lọc: nút khoảng nhanh (nút đang dùng được tô) + chọn ngày tuỳ ý. */}
      <section className="space-y-3 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={vi ? "Khoảng thời gian" : "Date range"}>
          {PRESETS.map((p) => (
            <Button
              key={p.id}
              type="button"
              size="sm"
              variant={activePreset === p.id ? "default" : "outline"}
              aria-pressed={activePreset === p.id}
              onClick={() => applyRange(p.range())}
            >
              {t(p.labelKey)}
            </Button>
          ))}
          {canViewAll && (
            <Button
              type="button"
              size="sm"
              variant={allBranches ? "default" : "outline"}
              aria-pressed={allBranches}
              className="ml-auto"
              onClick={() => setAllBranches((v) => !v)}
            >
              <Store className="h-4 w-4" />
              {t("reports.allBranches")}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3 border-t border-border pt-3">
          <div className="min-w-[10rem] flex-1 space-y-1.5 sm:max-w-[220px]">
            <Label className="block pl-0.5 text-xs text-muted-foreground">{t("reports.from")}</Label>
            <DatePicker value={draftStartDate} onChange={(d) => setDraftStartDate(d ?? "")} className="w-full" />
          </div>
          <div className="min-w-[10rem] flex-1 space-y-1.5 sm:max-w-[220px]">
            <Label className="block pl-0.5 text-xs text-muted-foreground">{t("reports.to")}</Label>
            <DatePicker value={draftEndDate} onChange={(d) => setDraftEndDate(d ?? "")} className="w-full" />
          </div>
          <Button disabled={!hasPendingDateChanges || invalidDateRange || isRefreshing} onClick={applyFilters}>
            <Check className="h-4 w-4" />
            {t("reports.apply")}
          </Button>
          {invalidDateRange && (
            <p className="w-full text-sm text-destructive" role="alert">
              {vi ? "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc." : t("reports.invalidRange")}
            </p>
          )}
        </div>
      </section>

      {hardError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-destructive">
            {t("reports.errorLoad")}: {(error as Error).message}
          </p>
          <Button variant="outline" disabled={isRefreshing} onClick={refetchAll}>
            <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
            {t("common.retry")}
          </Button>
        </div>
      ) : (
        <>
          {staleError && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
              <p className="min-w-0 flex-1 text-sm">
                {vi ? "Chưa tải được số liệu mới. Đang xem số liệu lúc" : "Couldn't load fresh numbers. Showing data from"} {updatedAt}.
              </p>
              <Button variant="outline" disabled={isRefreshing} onClick={refetchAll}>
                <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
                {t("common.retry")}
              </Button>
            </div>
          )}

          <div className={cn("space-y-4 transition-opacity", staleError && "opacity-70")}>
            <ReportStats
              totalOrders={totalOrders}
              totalRevenue={totalRevenue}
              avgOrder={avgOrder}
              totalTax={salesData?.totalTax || 0}
              sellingDays={sellingDays}
              isLoading={sales.isLoading}
              legacyRevenue={salesData?.legacyRevenue ?? 0}
              legacyOrders={salesData?.legacyOrders ?? 0}
            />

            {effectiveAll && (salesData?.branches?.length ?? 0) > 0 && (
              <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                <h2 className="mb-3 text-base font-bold">{t("reports.revenueByBranch")}</h2>
                <ul className="space-y-3">
                  {salesData!.branches!.map((b) => {
                    const pct = totalRevenue > 0 ? Math.round((b.revenue / totalRevenue) * 100) : 0;
                    return (
                      <li key={b.branchId} className="space-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
                          <span className="min-w-0 flex-1 font-medium">{b.name}</span>
                          <span className="font-semibold tabular-nums">{formatCurrency(b.revenue)}</span>
                          <span className="w-24 text-right text-xs tabular-nums text-muted-foreground">
                            {b.orders} {t("reports.ordersShort")} · {pct}%
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-accent-graphic" style={{ width: `${pct}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="min-w-0 lg:col-span-2">
                <SalesChart days={salesData?.days ?? []} isLoading={sales.isLoading} granularity={salesData?.granularity} />
              </div>
              <PaymentMethodsChart
                paymentMethods={salesData?.paymentMethods ?? []}
                isLoading={sales.isLoading}
                // Chỉ ghi chú khi khoảng chọn lấn sang phần nhập từ POS cũ.
                noteFrom={hasLegacyInRange ? salesData?.liveDataFrom : null}
                // ⚠️ liveRevenue chứ KHÔNG phải totalRevenue: tổng đó có cả số POS cũ.
                liveRevenue={salesData?.liveRevenue}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-5">
              {showWeekday && (
                <div className="min-w-0 lg:col-span-3">
                  <WeekdayChart weekday={salesData?.weekday ?? []} isLoading={sales.isLoading} />
                </div>
              )}
              <div className={cn("min-w-0", showWeekday ? "lg:col-span-2" : "lg:col-span-5")}>
                <TopItemsList topItems={topItems} isLoading={top.isLoading} />
              </div>
            </div>

            <ShiftHistoryList />
          </div>
        </>
      )}
    </div>
  );
}
