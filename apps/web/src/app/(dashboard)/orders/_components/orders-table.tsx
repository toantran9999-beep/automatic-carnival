"use client";

import { ChevronLeft, ChevronRight, ChevronRight as Chev } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { cn, formatCurrency } from "@/lib/utils";
import { vnToday } from "@/lib/vn-date";
import type { OrderListRow } from "@/hooks/use-orders";
import { useTranslation } from "@/stores/lang-store";
import { OrderStatePill, PayPill, PrintPill, whereLabel } from "./order-badges";

interface OrdersTableProps {
  orders: OrderListRow[];
  isLoading: boolean;
  /** Đang hiện danh sách CŨ trong lúc chờ kết quả bộ lọc mới → làm mờ. */
  isStale: boolean;
  pagination: { page: number; limit: number; total: number; totalPages: number };
  page: number;
  onPageChange: (page: number) => void;
  selectedId: string | null;
  onSelect: (order: OrderListRow) => void;
  /** Lời nhắn khi rỗng (có lọc hay không). */
  emptyText: string;
  onReset?: () => void;
}

/** Giờ VN: hôm nay → "08:12"; ngày khác → "15/12 08:12". */
function whenText(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000); // dời sang giờ VN rồi đọc bằng getUTC*
  const day = d.toISOString().slice(0, 10);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  return day === vnToday() ? hm : `${d.getUTCDate()}/${d.getUTCMonth() + 1} ${hm}`;
}

/**
 * Bảng đơn theo mẫu 02: bấm cả dòng để mở chi tiết (mọi nút thao tác nằm trong
 * khung chi tiết — không còn nút In / Tính tiền rải trên từng dòng).
 *
 * ⚠️ Vì sao dời nút khỏi dòng: 20/09/2026 có người lướt ngược trang rồi chạm nhầm
 * nút in lại phiếu trên đơn hôm trước — quầy nhả 2 tờ, loa đọc to. Nút làm ra GIẤY
 * nay phải mở đơn ra trước mới bấm được.
 *
 * Bảng đo theo bề ngang KHUNG (`@container`): rộng thì đủ cột, hẹp thì mỗi đơn là
 * một khối hai dòng — không cuộn ngang.
 */
export function OrdersTable({
  orders,
  isLoading,
  isStale,
  pagination,
  page,
  onPageChange,
  selectedId,
  onSelect,
  emptyText,
  onReset,
}: OrdersTableProps) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const cols =
    "@[56rem]:grid @[56rem]:grid-cols-[4.5rem_5.5rem_minmax(6rem,1fr)_6.5rem_7rem_minmax(0,10rem)_7.5rem_1.25rem] @[56rem]:items-center @[56rem]:gap-3";

  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const to = Math.min(pagination.total, pagination.page * pagination.limit);

  return (
    <section className="@container min-w-0 rounded-2xl border border-border bg-card shadow-sm">
      <div role="table" aria-label={vi ? "Danh sách đơn" : "Orders"} className={cn("text-sm transition-opacity", isStale && "opacity-60")}>
        <div
          role="row"
          className={cn("hidden border-b border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground", cols)}
        >
          <span role="columnheader">{vi ? "Số phiếu" : "Order"}</span>
          <span role="columnheader">{vi ? "Giờ" : "Time"}</span>
          <span role="columnheader">{vi ? "Bàn / loại" : "Table / type"}</span>
          <span role="columnheader">{vi ? "Đơn" : "Status"}</span>
          <span role="columnheader">{vi ? "Phiếu in" : "Ticket"}</span>
          <span role="columnheader">{vi ? "Thanh toán" : "Payment"}</span>
          <span role="columnheader" className="text-right">{vi ? "Tổng" : "Total"}</span>
          <span aria-hidden />
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-11 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center text-sm text-muted-foreground">
            <p>{emptyText}</p>
            {onReset && (
              <Button variant="outline" onClick={onReset}>
                {vi ? "Bỏ hết bộ lọc" : "Clear filters"}
              </Button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {orders.map((o) => {
              const selected = o.id === selectedId;
              const cancelled = o.status === "cancelled";
              return (
                <li key={o.id} role="row">
                  <button
                    type="button"
                    onClick={() => onSelect(o)}
                    aria-current={selected ? "true" : undefined}
                    className={cn(
                      "grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none",
                      selected && "bg-accent-graphic/10 shadow-[inset_3px_0_0_var(--accent-graphic)] hover:bg-accent-graphic/10",
                      cols,
                    )}
                  >
                    {/* Hẹp: dòng 1 = số phiếu · bàn · khách | tổng; dòng 2 = giờ + các nhãn. */}
                    <span role="cell" className="flex min-w-0 flex-wrap items-baseline gap-x-2 @[56rem]:contents">
                      <b className="tabular-nums">#{o.order_number}</b>
                      <span className="text-muted-foreground tabular-nums @[56rem]:hidden">· {whenText(o.created_at)}</span>
                    </span>
                    <span role="cell" className="hidden tabular-nums text-muted-foreground @[56rem]:block">
                      {whenText(o.created_at)}
                    </span>
                    <span role="cell" className="order-3 col-span-2 min-w-0 leading-snug @[56rem]:order-none @[56rem]:col-span-1">
                      {whereLabel(o, vi)}
                      {o.customer_name && <span className="text-muted-foreground"> · {o.customer_name}</span>}
                    </span>
                    <span role="cell" className="order-4 col-span-2 flex flex-wrap items-center gap-1.5 @[56rem]:contents">
                      <span className="@[56rem]:block"><OrderStatePill status={o.status} vi={vi} /></span>
                      <span className="@[56rem]:block"><PrintPill order={o} vi={vi} /></span>
                      <span className="min-w-0 @[56rem]:block"><PayPill order={o} vi={vi} /></span>
                    </span>
                    <span
                      role="cell"
                      className={cn(
                        "order-2 text-right font-bold tabular-nums @[56rem]:order-none",
                        cancelled && "text-muted-foreground line-through",
                      )}
                    >
                      {formatCurrency(o.total ?? 0)}
                    </span>
                    <Chev className="hidden h-4 w-4 text-muted-foreground @[56rem]:block" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {!isLoading && pagination.total > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground">
          <span className="tabular-nums">
            {vi ? "Hiển thị" : "Showing"} {from}–{to} {vi ? "trên" : "of"} {pagination.total.toLocaleString(vi ? "vi-VN" : "en-US")}
          </span>
          {pagination.totalPages > 1 && (
            <div className="ml-auto flex items-center gap-2">
              <Button variant="outline" disabled={page <= 1} onClick={() => onPageChange(Math.max(1, page - 1))}>
                <ChevronLeft className="h-4 w-4" />
                {vi ? "Trước" : "Prev"}
              </Button>
              <span className="tabular-nums">
                {pagination.page}/{pagination.totalPages}
              </span>
              <Button variant="outline" disabled={page >= pagination.totalPages} onClick={() => onPageChange(page + 1)}>
                {vi ? "Sau" : "Next"}
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
