"use client";

import { ChevronLeft, ChevronRight, ChevronRight as Chev } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { Pill } from "@/components/chart-card";
import { methodColor } from "@/components/payment-breakdown";
import { cn, formatCurrency } from "@/lib/utils";
import { vnToday } from "@/lib/vn-date";
import type { PaymentLedgerRow } from "@/hooks/use-payments";
import { methodLabel, whereLabel } from "../../orders/_components/order-badges";

/** Giờ VN: hôm nay → "08:12"; ngày khác → "15/12 08:12". */
function whenText(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  const day = d.toISOString().slice(0, 10);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  return day === vnToday() ? hm : `${d.getUTCDate()}/${d.getUTCMonth() + 1} ${hm}`;
}

function StatusPill({ status, vi }: { status: PaymentLedgerRow["status"]; vi: boolean }) {
  if (status === "refunded") return <Pill tone="bad">{vi ? "Đã trả lại khách" : "Refunded"}</Pill>;
  if (status === "pending") return <Pill tone="warn">{vi ? "Đang chờ" : "Pending"}</Pill>;
  return null;
}

/**
 * Sổ tính tiền: mỗi dòng là MỘT LẦN tính tiền, mới nhất lên đầu. Bấm cả dòng để
 * mở đơn của lần đó (không có nút In rải trên từng dòng — cùng lý do với bảng Đơn
 * hàng, vụ chạm nhầm 20/09/2026).
 *
 * Đơn trả làm nhiều lần (nửa tiền mặt nửa chuyển khoản) ra nhiều dòng; dòng nào
 * không bằng tổng đơn thì ghi thêm "trên X" để khỏi tưởng tính thiếu.
 */
export function LedgerTable({
  rows,
  isLoading,
  isStale,
  pagination,
  page,
  onPageChange,
  selectedOrderId,
  onSelect,
  emptyText,
  onReset,
  vi,
}: {
  rows: PaymentLedgerRow[];
  isLoading: boolean;
  isStale: boolean;
  pagination: { page: number; limit: number; total: number; totalPages: number };
  page: number;
  onPageChange: (p: number) => void;
  selectedOrderId: string | null;
  onSelect: (row: PaymentLedgerRow) => void;
  emptyText: string;
  onReset?: () => void;
  vi: boolean;
}) {
  const cols =
    "@[52rem]:grid @[52rem]:grid-cols-[5.5rem_4.5rem_minmax(6rem,1fr)_minmax(0,11rem)_minmax(0,1fr)_8rem_1.25rem] @[52rem]:items-center @[52rem]:gap-3";
  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const to = Math.min(pagination.total, pagination.page * pagination.limit);

  return (
    <section className="@container min-w-0 rounded-2xl border border-border bg-card shadow-sm">
      <div role="table" aria-label={vi ? "Sổ tính tiền" : "Payments"} className={cn("text-sm transition-opacity", isStale && "opacity-60")}>
        <div role="row" className={cn("hidden border-b border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground", cols)}>
          <span role="columnheader">{vi ? "Giờ" : "Time"}</span>
          <span role="columnheader">{vi ? "Số phiếu" : "Order"}</span>
          <span role="columnheader">{vi ? "Bàn / loại" : "Table / type"}</span>
          <span role="columnheader">{vi ? "Phương thức" : "Method"}</span>
          <span role="columnheader">{vi ? "Nội dung / mã" : "Reference"}</span>
          <span role="columnheader" className="text-right">{vi ? "Số tiền" : "Amount"}</span>
          <span aria-hidden />
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-11 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : rows.length === 0 ? (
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
            {rows.map((p) => {
              const selected = p.order_id === selectedOrderId;
              const struck = p.status === "refunded";
              const partOf = p.order_total != null && p.order_total > 0 && p.amount !== p.order_total;
              return (
                <li key={p.id} role="row">
                  <button
                    type="button"
                    onClick={() => onSelect(p)}
                    aria-current={selected ? "true" : undefined}
                    className={cn(
                      "grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none",
                      selected && "bg-accent-graphic/10 shadow-[inset_3px_0_0_var(--accent-graphic)] hover:bg-accent-graphic/10",
                      cols,
                    )}
                  >
                    {/* Hẹp: dòng 1 = giờ · số phiếu · bàn | số tiền; dòng 2 = phương thức + mã. */}
                    <span role="cell" className="tabular-nums text-muted-foreground @[52rem]:block">
                      {whenText(p.created_at)}
                      <span className="text-foreground @[52rem]:hidden">
                        {" · "}
                        <b className="tabular-nums">#{p.order_number ?? "—"}</b> · {whereLabel({ type: p.order_type ?? "", table_number: p.table_number }, vi)}
                      </span>
                    </span>
                    <span role="cell" className="hidden font-bold tabular-nums @[52rem]:block">#{p.order_number ?? "—"}</span>
                    <span role="cell" className="hidden min-w-0 truncate @[52rem]:block">
                      {whereLabel({ type: p.order_type ?? "", table_number: p.table_number }, vi)}
                    </span>
                    <span role="cell" className="order-3 col-span-2 flex min-w-0 flex-wrap items-center gap-1.5 @[52rem]:order-none @[52rem]:col-span-1">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: methodColor(p.method) }} aria-hidden />
                        {methodLabel(p.method, vi)}
                      </span>
                      <StatusPill status={p.status} vi={vi} />
                      {/* Hẹp: mã nằm cùng dòng với phương thức. */}
                      {p.reference && <span className="min-w-0 truncate text-muted-foreground @[52rem]:hidden">· {p.reference}</span>}
                    </span>
                    <span role="cell" className="hidden min-w-0 truncate text-muted-foreground @[52rem]:block" title={p.reference ?? undefined}>
                      {p.reference || "—"}
                    </span>
                    <span role="cell" className="order-2 text-right tabular-nums @[52rem]:order-none">
                      <b className={cn(struck && "text-muted-foreground line-through")}>{formatCurrency(p.amount)}</b>
                      {partOf && (
                        <span className="block text-xs text-muted-foreground">
                          {vi ? "trên" : "of"} {formatCurrency(p.order_total!)}
                        </span>
                      )}
                      {p.tip > 0 && (
                        <span className="block text-xs text-muted-foreground">+ tip {formatCurrency(p.tip)}</span>
                      )}
                    </span>
                    <Chev className="hidden h-4 w-4 text-muted-foreground @[52rem]:block" aria-hidden />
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
