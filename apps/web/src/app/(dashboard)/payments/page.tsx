"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw, RotateCcw, X } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { NativeSelect } from "@restai/ui/components/select";
import { DatePicker } from "@restai/ui/components/date-picker";
import { Dialog, DialogContent, DialogTitle } from "@restai/ui/components/dialog";
import { usePaymentLedger, type PaymentLedgerRow } from "@/hooks/use-payments";
import { PageHeader } from "@/components/page-header";
import { SearchInput } from "@/components/search-input";
import { cn } from "@/lib/utils";
import { addDays, formatVnDate, vnMonthStart, vnToday } from "@/lib/vn-date";
import { useTranslation } from "@/stores/lang-store";
import { OrderDetailBody, type OrderDetailActions } from "../orders/_components/order-detail";
import { usePrintOrderReceipt } from "../orders/_components/use-print-order-receipt";
import { LedgerSummary, type MethodKey } from "./_components/ledger-summary";
import { LedgerTable } from "./_components/ledger-table";

const PAGE_SIZE = 30;

type DayKey = "today" | "yesterday" | "7d" | "month" | "custom";
type StatusKey = "all" | "completed" | "pending" | "refunded";

interface Filters {
  day: DayKey;
  from: string;
  to: string;
  method: MethodKey;
  status: StatusKey;
}

const DEFAULT_FILTERS: Filters = { day: "today", from: "", to: "", method: "all", status: "all" };

/**
 * Khoảng ngày VN. ⚠️ KHÔNG có "Mọi ngày" như trang Đơn hàng: ô tổng đầu trang cộng
 * trên cả khoảng, "mọi ngày" là cộng từ 2020 — con số vô nghĩa mà truy vấn nặng.
 * Tuỳ chọn mà chưa chọn ngày thì coi như hôm nay.
 */
function dayRange(f: Filters): { start: string; end: string } {
  const today = vnToday();
  switch (f.day) {
    case "yesterday": {
      const y = addDays(today, -1);
      return { start: y, end: y };
    }
    case "7d":
      return { start: addDays(today, -6), end: today };
    case "month":
      return { start: vnMonthStart(), end: today };
    case "custom":
      return f.from || f.to ? { start: f.from || f.to, end: f.to || f.from } : { start: today, end: today };
    default:
      return { start: today, end: today };
  }
}

function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

/**
 * Trang Thanh toán = SỔ TÍNH TIỀN (Đợt 3, 19/12/2026). Chỉ quản lý vào được
 * (thu ngân không có mục này trong menu, máy chủ đòi `reports:read`).
 *
 * Việc của trang: đối chiếu tiền — cuối ngày tiền mặt bao nhiêu, chuyển khoản bao
 * nhiêu, khoản nào ứng với đơn nào, nội dung chuyển khoản ghi gì. Bấm một dòng để
 * mở đơn (khung bên cạnh / hộp thoại, cùng bản với trang Đơn hàng).
 *
 * Bỏ so với bản gốc: nút "Tạo thanh toán" (quản lý bấm là ăn 403 `blockLiveOps` —
 * tính tiền làm ở quầy), hộp "In hóa đơn" kiểu Peru (boleta/factura, RUC 11 số), ô
 * "QR / Ví" cộng Yape+Plin mà bỏ sót Chuyển khoản, và ô tổng chỉ tính hôm nay trong
 * khi danh sách là 100 dòng mọi ngày.
 */
export default function PaymentsPage() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const wide = useWide();

  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PaymentLedgerRow | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const range = dayRange(filters);
  const { data, isLoading, isPlaceholderData, error, refetch, isFetching, dataUpdatedAt } = usePaymentLedger({
    page,
    limit: PAGE_SIZE,
    startDate: range.start,
    endDate: range.end,
    method: filters.method === "all" ? undefined : filters.method,
    status: filters.status === "all" ? undefined : filters.status,
    q: q || undefined,
  });

  const printReceipt = usePrintOrderReceipt();
  // Trang của quản lý: chỉ xem + In hoá đơn. Mọi thao tác bán hàng làm ở quầy.
  const actions: OrderDetailActions = {
    canOperate: false,
    onCharge: () => {},
    onPrintReceipt: printReceipt,
    onReprintTicket: () => {},
    nextStatus: () => null,
    onAdvanceStatus: () => {},
    advancing: false,
  };

  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };
  const resetAll = () => {
    setFilters(DEFAULT_FILTERS);
    setSearch("");
    setQ("");
    setPage(1);
  };

  const rows = data?.payments ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 };

  const dayLabel: Record<DayKey, string> = {
    today: vi ? "Hôm nay" : "Today",
    yesterday: vi ? "Hôm qua" : "Yesterday",
    "7d": vi ? "7 ngày" : "Last 7 days",
    month: vi ? "Tháng này" : "This month",
    custom: vi ? "Tuỳ chọn…" : "Custom…",
  };
  const methodText: Record<MethodKey, string> = {
    all: vi ? "Mọi phương thức" : "Any method",
    cash: vi ? "Tiền mặt" : "Cash",
    card: vi ? "Thẻ" : "Card",
    transfer: vi ? "Chuyển khoản" : "Transfer",
    other: vi ? "Khác" : "Other",
  };
  const statusText: Record<StatusKey, string> = {
    all: vi ? "Mọi trạng thái" : "Any status",
    completed: vi ? "Đã tính tiền" : "Completed",
    pending: vi ? "Đang chờ" : "Pending",
    refunded: vi ? "Đã trả lại khách" : "Refunded",
  };

  const rangeText =
    range.start === range.end
      ? filters.day === "today" || filters.day === "yesterday"
        ? `${dayLabel[filters.day]} · ${formatVnDate(range.start)}`
        : formatVnDate(range.start)
      : `${formatVnDate(range.start)} – ${formatVnDate(range.end)}`;

  const chips = useMemo(() => {
    const c: { key: string; label: string; clear: () => void }[] = [];
    if (q) c.push({ key: "q", label: `“${q}”`, clear: () => { setSearch(""); setQ(""); setPage(1); } });
    if (filters.day !== "today") c.push({ key: "day", label: rangeText, clear: () => setFilters((f) => ({ ...f, day: "today", from: "", to: "" })) });
    if (filters.method !== "all") c.push({ key: "method", label: methodText[filters.method], clear: () => set("method", "all") });
    if (filters.status !== "all") c.push({ key: "status", label: statusText[filters.status], clear: () => set("status", "all") });
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, filters, rangeText, lang]);

  const filtered = chips.length > 0;
  const hardError = !!error && !data;
  const staleError = !!error && !!data;
  const selectCls = "h-11 w-full min-w-0";

  const emptyText = filtered
    ? vi ? "Không có lần tính tiền nào khớp bộ lọc." : "No payments match these filters."
    : vi ? "Hôm nay chưa tính tiền đơn nào." : "No payments today yet.";

  const detail = selected ? (
    <OrderDetailBody
      key={selected.order_id}
      orderId={selected.order_id}
      onClose={() => setSelected(null)}
      actions={actions}
      actionsOnTop={wide}
    />
  ) : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title={vi ? "Thanh toán" : "Payments"}
        description={
          <>
            {vi ? "Sổ tính tiền" : "Payment ledger"} · {rangeText}
            {dataUpdatedAt > 0 && (
              <span className="text-muted-foreground">
                {" · "}
                {vi ? "cập nhật lúc" : "updated"}{" "}
                {new Date(dataUpdatedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })}
              </span>
            )}
          </>
        }
        actions={
          <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
            {vi ? "Làm mới" : "Refresh"}
          </Button>
        }
      />

      {!hardError && (
        <div className="@container">
          <LedgerSummary
            summary={data?.summary}
            isLoading={isLoading}
            method={filters.method}
            onMethod={(m) => set("method", m)}
            vi={vi}
          />
        </div>
      )}

      <section className="@container rounded-2xl border border-border bg-card p-3 shadow-sm">
        <div className="grid grid-cols-2 gap-2 @[40rem]:grid-cols-4 @[60rem]:grid-cols-[minmax(14rem,1.6fr)_repeat(3,minmax(0,1fr))_auto]">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={vi ? "Số phiếu / nội dung chuyển khoản…" : "Order no. / reference…"}
            className="col-span-2 @[40rem]:col-span-4 @[60rem]:col-span-1"
          />
          <NativeSelect aria-label={vi ? "Ngày" : "Day"} className={selectCls} value={filters.day} onChange={(e) => set("day", e.target.value as DayKey)}>
            {(Object.keys(dayLabel) as DayKey[]).map((k) => (
              <option key={k} value={k}>{dayLabel[k]}</option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={vi ? "Phương thức" : "Method"} className={selectCls} value={filters.method} onChange={(e) => set("method", e.target.value as MethodKey)}>
            {(Object.keys(methodText) as MethodKey[]).map((k) => (
              <option key={k} value={k}>{methodText[k]}</option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={vi ? "Trạng thái" : "Status"} className={selectCls} value={filters.status} onChange={(e) => set("status", e.target.value as StatusKey)}>
            {(Object.keys(statusText) as StatusKey[]).map((k) => (
              <option key={k} value={k}>{statusText[k]}</option>
            ))}
          </NativeSelect>
          <Button variant="ghost" onClick={resetAll} disabled={!filtered}>
            <RotateCcw className="h-4 w-4" />
            {vi ? "Đặt lại" : "Reset"}
          </Button>
        </div>

        {filters.day === "custom" && (
          <div className="mt-2 grid grid-cols-2 gap-2 @[40rem]:max-w-md">
            <DatePicker
              value={filters.from}
              onChange={(d) => {
                setFilters((f) => ({ ...f, from: d ?? "", to: d && f.to && f.to >= d ? f.to : d ?? f.to }));
                setPage(1);
              }}
              placeholder={vi ? "Từ ngày" : "From"}
              className="w-full"
            />
            <DatePicker
              value={filters.to}
              onChange={(d) => {
                setFilters((f) => ({ ...f, to: d ?? "", from: d && f.from && f.from <= d ? f.from : d ?? f.from }));
                setPage(1);
              }}
              placeholder={vi ? "Đến ngày" : "To"}
              className="w-full"
            />
          </div>
        )}

        {(filtered || data) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
            {filtered && <span className="text-muted-foreground">{vi ? "Đang lọc:" : "Filtering:"}</span>}
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={c.clear}
                className="tap-44 inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-xs font-medium hover:bg-muted"
                aria-label={(vi ? "Bỏ lọc " : "Remove filter ") + c.label}
              >
                {c.label}
                <X className="h-3 w-3" aria-hidden />
              </button>
            ))}
            {data && (
              <span className="ml-auto tabular-nums text-muted-foreground">
                {pagination.total} {vi ? "lần tính tiền" : "payments"}
              </span>
            )}
          </div>
        )}
      </section>

      {staleError && (
        <div className="flex items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-destructive">
            {vi ? "Không làm mới được — đang hiện số liệu cũ." : "Couldn't refresh — showing older data."}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            {vi ? "Thử lại" : "Retry"}
          </Button>
        </div>
      )}

      {hardError ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-destructive">
            {vi ? "Không tải được sổ tính tiền" : "Couldn't load payments"}: {(error as Error).message}
          </p>
          <Button variant="outline" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" />
            {vi ? "Thử lại" : "Retry"}
          </Button>
        </div>
      ) : (
        <div className={cn("grid gap-4", wide && selected && "grid-cols-[minmax(0,1fr)_24rem] items-start")}>
          <LedgerTable
            rows={rows}
            isLoading={isLoading}
            isStale={isPlaceholderData || staleError}
            pagination={pagination}
            page={page}
            onPageChange={setPage}
            selectedOrderId={selected?.order_id ?? null}
            onSelect={(p) => setSelected((cur) => (cur?.id === p.id && wide ? null : p))}
            emptyText={emptyText}
            onReset={filtered ? resetAll : undefined}
            vi={vi}
          />
          {wide && detail && (
            <aside className="sticky top-4 flex max-h-[calc(100dvh-10rem)] min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              {detail}
            </aside>
          )}
        </div>
      )}

      <Dialog open={!wide && !!selected} onOpenChange={(v) => { if (!v) setSelected(null); }}>
        <DialogContent className="flex max-h-[90dvh] max-w-lg flex-col gap-0 overflow-hidden p-0 [&>button:last-child]:hidden">
          <DialogTitle className="sr-only">
            {vi ? "Chi tiết đơn" : "Order details"} #{selected?.order_number}
          </DialogTitle>
          {!wide && detail}
        </DialogContent>
      </Dialog>
    </div>
  );
}
