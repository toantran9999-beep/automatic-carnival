"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw, RotateCcw, X } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { NativeSelect } from "@restai/ui/components/select";
import { DatePicker } from "@restai/ui/components/date-picker";
import { Dialog, DialogContent, DialogTitle } from "@restai/ui/components/dialog";
import { useOrders, useUpdateOrderStatus, type OrderDetail as OrderDetailData, type OrderListRow } from "@/hooks/use-orders";
import { useOrgSettings, useBranchSettings } from "@/hooks/use-settings";
import { usePrintReceipt } from "@/components/print-ticket";
import { apiFetch } from "@/lib/fetcher";
import { PageHeader } from "@/components/page-header";
import { SearchInput } from "@/components/search-input";
import { OrdersGate } from "@/components/orders-gate";
import { isManagerRole } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { addDays, formatVnDate, vnMonthStart, vnToday } from "@/lib/vn-date";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";
import { OrdersTable } from "./_components/orders-table";
import { OrderDetailBody, type OrderDetailActions } from "./_components/order-detail";
import { PaymentDialog } from "../payments/_components/payment-dialog";
import { toast } from "sonner";

const PAGE_SIZE = 20;

/** Luồng trạng thái cũ (chờ → xác nhận → … → hoàn tất) — giữ nguyên như bảng cũ. */
const STATUS_FLOW = ["pending", "confirmed", "preparing", "ready", "served", "completed"];
function getNextStatus(status: string): string | null {
  const i = STATUS_FLOW.indexOf(status);
  return i >= 0 && i < STATUS_FLOW.length - 1 ? STATUS_FLOW[i + 1] : null;
}

type DayKey = "today" | "yesterday" | "7d" | "month" | "all" | "custom";
type StateKey = "all" | "open" | "completed" | "cancelled";
type TypeKey = "all" | "dine_in" | "takeout";
type PrintKey = "all" | "unprinted" | "ok";
type PayKey = "all" | "unpaid" | "cash" | "transfer" | "card";

interface Filters {
  day: DayKey;
  /** Chỉ dùng khi day = "custom". */
  from: string;
  to: string;
  state: StateKey;
  type: TypeKey;
  print: PrintKey;
  pay: PayKey;
}

const DEFAULT_FILTERS: Filters = {
  day: "today",
  from: "",
  to: "",
  state: "all",
  type: "all",
  print: "all",
  pay: "all",
};

/** Khoảng ngày VN theo lựa chọn — tính lại mỗi lần vẽ để qua nửa đêm vẫn đúng "hôm nay". */
function dayRange(f: Filters): { start?: string; end?: string } {
  const today = vnToday();
  switch (f.day) {
    case "today":
      return { start: today, end: today };
    case "yesterday": {
      const y = addDays(today, -1);
      return { start: y, end: y };
    }
    case "7d":
      return { start: addDays(today, -6), end: today };
    case "month":
      return { start: vnMonthStart(), end: today };
    case "custom":
      return f.from || f.to ? { start: f.from || f.to, end: f.to || f.from } : {};
    default:
      return {};
  }
}

/** Màn ≥1280px: chi tiết nằm KHUNG BÊN CẠNH; hẹp hơn: hộp thoại. */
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
 * ⚠️ Cửa khoá phải bọc TOÀN BỘ trang, kể cả khối báo lỗi: khi vé hết hạn thì
 * `useOrders` ném lỗi, bọc thiếu là người dùng thấy một khối đỏ khó hiểu thay
 * vì ô nhập mã.
 */
export default function OrdersPage() {
  return (
    <OrdersGate>
      <OrdersPageInner />
    </OrdersGate>
  );
}

/**
 * Trang Đơn hàng (mẫu 02): thanh lọc (tìm + Ngày / Trạng thái / Loại / Phiếu in /
 * Thanh toán) → chip "Đang lọc" → bảng + khung chi tiết.
 *
 * ⚠️ Mặc định HÔM NAY (trước đây là mọi ngày): việc hằng ngày là soát đơn trong ca;
 * cần đơn cũ thì chọn ngày. Tìm theo số phiếu / số bàn / tên khách chạy TRÊN MÁY
 * CHỦ (`q`), không lọc trên 20 dòng đang hiện như bản cũ.
 */
function OrdersPageInner() {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const { user } = useAuthStore();
  const canOperate = !!user && !isManagerRole(user.role);
  const wide = useWide();

  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<OrderListRow | null>(null);
  const [chargeOrderId, setChargeOrderId] = useState<string | null>(null);

  // Gõ tìm: chờ 300ms mới hỏi máy chủ.
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const range = dayRange(filters);
  const { data, isLoading, isPlaceholderData, error, refetch, isFetching, dataUpdatedAt } = useOrders({
    status: filters.state === "completed" || filters.state === "cancelled" ? filters.state : undefined,
    state: filters.state === "open" ? "open" : undefined,
    type: filters.type === "all" ? undefined : filters.type,
    print: filters.print === "all" ? undefined : filters.print,
    pay: filters.pay === "all" ? undefined : filters.pay,
    q: q || undefined,
    page,
    limit: PAGE_SIZE,
    startDate: range.start,
    endDate: range.end,
  });

  const updateStatus = useUpdateOrderStatus();
  const { data: orgSettings } = useOrgSettings();
  const { data: branchSettings } = useBranchSettings();
  const printReceipt = usePrintReceipt();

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

  const handlePrintReceipt = async (order: OrderDetailData) => {
    const org = orgSettings as any;
    const branch = branchSettings as any;
    printReceipt({
      businessName: org?.name || "TODA",
      ruc: org?.settings?.ruc || undefined,
      address: branch?.address || undefined,
      orderNumber: order.order_number || order.id,
      createdAt: order.created_at || new Date().toISOString(),
      items: order.items.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        unit_price: i.unit_price,
        total: i.total,
        // Không có dòng này thì hóa đơn in ra `unit_price` (giá gốc) mà tổng lại
        // là giá đã trừ tùy chọn — hai con số vênh nhau trên cùng tờ giấy.
        modifiers: (i.modifiers ?? []) as any,
      })),
      subtotal: order.subtotal ?? 0,
      tax: order.tax ?? 0,
      total: order.total ?? 0,
      customerName: order.customer_name || undefined,
    });
  };

  /**
   * In lại PHIẾU ĐẶT MÓN — lệnh đi ra TRẠM QUẦY, không in trên máy đang bấm.
   * Đây là đường duy nhất lấy lại phiếu cho đơn MANG VỀ (không có thẻ bàn).
   */
  const handleReprintTicket = async (order: OrderDetailData) => {
    try {
      await apiFetch(`/api/orders/${order.id}/reprint`, { method: "POST" });
      toast.success(`Đã gửi phiếu #${order.order_number ?? ""} ra Trạm quầy`);
    } catch (e: any) {
      toast.error(e?.message || "Error");
    }
  };

  const actions: OrderDetailActions = {
    canOperate,
    onCharge: (id) => setChargeOrderId(id),
    onPrintReceipt: handlePrintReceipt,
    onReprintTicket: handleReprintTicket,
    nextStatus: getNextStatus,
    onAdvanceStatus: (id, status) => updateStatus.mutate({ id, status }),
    advancing: updateStatus.isPending,
  };

  const orders = data?.orders ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 };

  // Dòng đang chọn lấy bản MỚI NHẤT trong danh sách (5 giây làm mới một lần).
  const selectedRow = selected ? orders.find((o) => o.id === selected.id) ?? selected : null;

  // ---- nhãn ----
  const dayLabel: Record<DayKey, string> = {
    today: vi ? "Hôm nay" : "Today",
    yesterday: vi ? "Hôm qua" : "Yesterday",
    "7d": vi ? "7 ngày" : "Last 7 days",
    month: vi ? "Tháng này" : "This month",
    all: vi ? "Mọi ngày" : "All days",
    custom: vi ? "Tuỳ chọn…" : "Custom…",
  };
  const stateLabel: Record<StateKey, string> = {
    all: vi ? "Mọi trạng thái" : "Any status",
    open: vi ? "Đang mở" : "Open",
    completed: vi ? "Hoàn tất" : "Completed",
    cancelled: vi ? "Đã huỷ" : "Cancelled",
  };
  const typeLabel: Record<TypeKey, string> = {
    all: vi ? "Mọi loại" : "Any type",
    dine_in: vi ? "Tại bàn" : "Dine-in",
    takeout: vi ? "Mang về" : "Takeaway",
  };
  const printLabel: Record<PrintKey, string> = {
    all: vi ? "Phiếu in: mọi" : "Ticket: any",
    unprinted: vi ? "CHƯA IN" : "NOT PRINTED",
    ok: vi ? "Đã in" : "Printed",
  };
  const payLabel: Record<PayKey, string> = {
    all: vi ? "Thanh toán: mọi" : "Payment: any",
    unpaid: vi ? "Chưa tính tiền" : "Not fully paid",
    cash: vi ? "Tiền mặt" : "Cash",
    transfer: vi ? "Chuyển khoản" : "Transfer",
    card: vi ? "Thẻ" : "Card",
  };

  const rangeText =
    filters.day === "custom"
      ? range.start
        ? range.start === range.end
          ? formatVnDate(range.start)
          : `${formatVnDate(range.start)} – ${formatVnDate(range.end!)}`
        : dayLabel.all
      : dayLabel[filters.day];

  /** Chip "Đang lọc" — bấm ✕ để gỡ từng điều kiện. Ngày mặc định (hôm nay) không tính. */
  const chips = useMemo(() => {
    const c: { key: string; label: string; clear: () => void }[] = [];
    if (q) c.push({ key: "q", label: `“${q}”`, clear: () => { setSearch(""); setQ(""); setPage(1); } });
    if (filters.day !== "today") c.push({ key: "day", label: rangeText, clear: () => setFilters((f) => ({ ...f, day: "today", from: "", to: "" })) });
    if (filters.state !== "all") c.push({ key: "state", label: stateLabel[filters.state], clear: () => set("state", "all") });
    if (filters.type !== "all") c.push({ key: "type", label: typeLabel[filters.type], clear: () => set("type", "all") });
    if (filters.print !== "all") c.push({ key: "print", label: printLabel[filters.print], clear: () => set("print", "all") });
    if (filters.pay !== "all") c.push({ key: "pay", label: payLabel[filters.pay], clear: () => set("pay", "all") });
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, filters, rangeText, lang]);

  const filtered = chips.length > 0;
  const hardError = !!error && !data;
  const staleError = !!error && !!data;

  const emptyText = filtered
    ? vi
      ? "Không có đơn nào khớp bộ lọc."
      : "No orders match these filters."
    : vi
      ? "Hôm nay chưa có đơn nào."
      : "No orders today yet.";

  const selectCls = "h-11 w-full min-w-0";

  const detail = selectedRow ? (
    <OrderDetailBody
      key={selectedRow.id}
      orderId={selectedRow.id}
      row={selectedRow}
      onClose={() => setSelected(null)}
      actions={actions}
      actionsOnTop={wide}
    />
  ) : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("orders.title")}
        description={
          <>
            {rangeText}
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

      {/* Thanh lọc — đo theo bề ngang khung, không theo màn hình. */}
      <section className="@container rounded-2xl border border-border bg-card p-3 shadow-sm">
        <div className="grid grid-cols-2 gap-2 @[40rem]:grid-cols-3 @[64rem]:grid-cols-[minmax(14rem,1.6fr)_repeat(5,minmax(0,1fr))_auto]">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={vi ? "Số phiếu / bàn / tên khách…" : "Order no. / table / customer…"}
            className="col-span-2 @[40rem]:col-span-3 @[64rem]:col-span-1"
          />
          <NativeSelect aria-label={vi ? "Ngày" : "Day"} className={selectCls} value={filters.day} onChange={(e) => set("day", e.target.value as DayKey)}>
            {(Object.keys(dayLabel) as DayKey[]).map((k) => (
              <option key={k} value={k}>{dayLabel[k]}</option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={vi ? "Trạng thái" : "Status"} className={selectCls} value={filters.state} onChange={(e) => set("state", e.target.value as StateKey)}>
            {(Object.keys(stateLabel) as StateKey[]).map((k) => (
              <option key={k} value={k}>{stateLabel[k]}</option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={vi ? "Loại đơn" : "Order type"} className={selectCls} value={filters.type} onChange={(e) => set("type", e.target.value as TypeKey)}>
            {(Object.keys(typeLabel) as TypeKey[]).map((k) => (
              <option key={k} value={k}>{typeLabel[k]}</option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={vi ? "Phiếu in" : "Ticket"} className={selectCls} value={filters.print} onChange={(e) => set("print", e.target.value as PrintKey)}>
            {(Object.keys(printLabel) as PrintKey[]).map((k) => (
              <option key={k} value={k}>{printLabel[k]}</option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label={vi ? "Thanh toán" : "Payment"} className={selectCls} value={filters.pay} onChange={(e) => set("pay", e.target.value as PayKey)}>
            {(Object.keys(payLabel) as PayKey[]).map((k) => (
              <option key={k} value={k}>{payLabel[k]}</option>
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
                // Chọn một đầu thì đầu kia tự theo; hai đầu ngược nhau thì kéo về cùng ngày.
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
                {pagination.total} {vi ? "kết quả" : "results"}
              </span>
            )}
          </div>
        )}
      </section>

      {staleError && (
        <div className="flex items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-destructive">
            {vi ? "Không làm mới được danh sách — đang hiện số liệu cũ." : "Couldn't refresh — showing older data."}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            {t("orders.retry")}
          </Button>
        </div>
      )}

      {hardError ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-destructive">
            {t("orders.errorLoad")}: {(error as Error).message}
          </p>
          <Button variant="outline" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" />
            {t("orders.retry")}
          </Button>
        </div>
      ) : (
        <div className={cn("grid gap-4", wide && selectedRow && "grid-cols-[minmax(0,1fr)_24rem] items-start")}>
          <OrdersTable
            orders={orders}
            isLoading={isLoading}
            isStale={isPlaceholderData || staleError}
            pagination={pagination}
            page={page}
            onPageChange={setPage}
            selectedId={selectedRow?.id ?? null}
            onSelect={(o) => setSelected((cur) => (cur?.id === o.id && wide ? null : o))}
            emptyText={emptyText}
            onReset={filtered ? resetAll : undefined}
          />
          {wide && detail && (
            <aside className="sticky top-4 flex max-h-[calc(100dvh-10rem)] min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              {detail}
            </aside>
          )}
        </div>
      )}

      {/* Màn hẹp: chi tiết là hộp thoại. Ẩn nút ✕ sẵn của hộp thoại — phần đầu chi tiết đã có nút đóng. */}
      <Dialog open={!wide && !!selectedRow} onOpenChange={(v) => { if (!v) setSelected(null); }}>
        <DialogContent className="flex max-h-[90dvh] max-w-lg flex-col gap-0 overflow-hidden p-0 [&>button:last-child]:hidden">
          <DialogTitle className="sr-only">
            {vi ? "Chi tiết đơn" : "Order details"} #{selectedRow?.order_number}
          </DialogTitle>
          {!wide && detail}
        </DialogContent>
      </Dialog>

      <PaymentDialog
        open={!!chargeOrderId}
        onOpenChange={(v) => { if (!v) setChargeOrderId(null); }}
        preselectedOrderId={chargeOrderId ?? undefined}
      />
    </div>
  );
}
