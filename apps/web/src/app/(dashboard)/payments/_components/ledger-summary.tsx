"use client";

import { cn, formatCurrency } from "@/lib/utils";
import { methodColor } from "@/components/payment-breakdown";
import type { PaymentLedger } from "@/hooks/use-payments";

export type MethodKey = "all" | "cash" | "transfer" | "card" | "other";

/** Thứ tự cố định Tiền mặt / Thẻ / Chuyển khoản — cùng thứ tự với hộp tính tiền ở quầy. */
const ORDER: Exclude<MethodKey, "all">[] = ["cash", "card", "transfer"];

/**
 * Ô tổng đầu trang Thanh toán: tổng đã tính tiền + từng phương thức trong khoảng
 * ngày đang xem. Bấm một ô = lọc sổ theo phương thức đó (bấm lại để bỏ).
 *
 * ⚠️ Số ở đây KHÔNG đổi theo bộ lọc phương thức / trạng thái / ô tìm — máy chủ tính
 * trên cả khoảng ngày. Lọc mà tổng cũng nhảy theo thì không còn gì để đối chiếu.
 * Chỉ cộng khoản `completed`; khoản trả lại khách (đơn huỷ) ghi riêng một dòng.
 */
export function LedgerSummary({
  summary,
  isLoading,
  method,
  onMethod,
  vi,
}: {
  summary?: PaymentLedger["summary"];
  isLoading: boolean;
  method: MethodKey;
  onMethod: (m: MethodKey) => void;
  vi: boolean;
}) {
  const label: Record<Exclude<MethodKey, "all">, string> = {
    cash: vi ? "Tiền mặt" : "Cash",
    card: vi ? "Thẻ" : "Card",
    transfer: vi ? "Chuyển khoản" : "Transfer",
    other: vi ? "Khác" : "Other",
  };

  const by = (m: Exclude<MethodKey, "all">) => {
    const rows = (summary?.byMethod ?? []).filter((r) =>
      m === "other" ? !["cash", "card", "transfer"].includes(r.method) : r.method === m,
    );
    return { total: rows.reduce((s, r) => s + r.total, 0), count: rows.reduce((s, r) => s + r.count, 0) };
  };
  const other = by("other");
  const keys: Exclude<MethodKey, "all">[] = other.count > 0 ? [...ORDER, "other"] : ORDER;
  const grand = summary?.grandTotal ?? 0;

  if (isLoading && !summary) {
    return (
      <div className="grid gap-3 @[56rem]:grid-cols-[minmax(14rem,1fr)_3fr]">
        <div className="h-[5.5rem] animate-pulse rounded-2xl bg-muted" />
        <div className="h-[5.5rem] animate-pulse rounded-2xl bg-muted" />
      </div>
    );
  }

  const tile = "rounded-2xl border bg-card text-left shadow-sm transition-colors";
  const onCls = "border-accent-graphic ring-1 ring-accent-graphic";
  const offCls = "border-border hover:bg-muted/50";

  /*
   * Xếp theo bề ngang KHUNG: hẹp (điện thoại) = ô tổng + các phương thức thành
   * hàng ngang gọn (tên trái, tiền phải); vừa = phương thức thành ô nằm một hàng;
   * rộng = ô tổng nằm cạnh hàng ô phương thức. Không bao giờ để một ô lẻ xuống
   * hàng một mình (lỗi bản đầu ở 1024px).
   */
  return (
    <div className="space-y-2">
      <div className="grid gap-3 @[56rem]:grid-cols-[minmax(14rem,1fr)_3fr]">
        <button
          type="button"
          onClick={() => onMethod("all")}
          aria-pressed={method === "all"}
          className={cn(tile, "flex min-w-0 flex-col gap-1 p-4", method === "all" ? onCls : offCls)}
        >
          <span className="text-xs font-semibold text-muted-foreground">{vi ? "Tổng đã tính tiền" : "Total taken"}</span>
          <span className="text-2xl font-bold tabular-nums">{formatCurrency(grand)}</span>
          <span className="text-xs tabular-nums text-muted-foreground">
            {summary?.totalCount ?? 0} {vi ? "lần tính tiền" : "payments"}
          </span>
        </button>

        <div className={cn("grid gap-2 @[36rem]:gap-3", keys.length === 4 ? "@[36rem]:grid-cols-4" : "@[36rem]:grid-cols-3")}>
          {keys.map((k) => {
            const v = k === "other" ? other : by(k);
            const pct = grand > 0 ? Math.round((v.total / grand) * 100) : 0;
            const on = method === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => onMethod(on ? "all" : k)}
                aria-pressed={on}
                className={cn(
                  tile,
                  "flex min-h-11 min-w-0 items-center gap-3 px-4 py-2.5 @[36rem]:flex-col @[36rem]:items-start @[36rem]:gap-1 @[36rem]:py-4",
                  on ? onCls : offCls,
                )}
              >
                <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold text-muted-foreground @[36rem]:flex-none @[36rem]:text-xs">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: methodColor(k) }} aria-hidden />
                  {label[k]}
                </span>
                <span className="text-right @[36rem]:text-left">
                  <span className="block text-base font-bold tabular-nums @[36rem]:text-lg">{formatCurrency(v.total)}</span>
                  <span className="block text-xs tabular-nums text-muted-foreground">
                    {v.count} {vi ? "lần" : "times"} · {pct}%
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mấy thứ không cộng vào tổng nhưng quản lý cần biết. Chỉ hiện khi có. */}
      {summary && (summary.refundedCount > 0 || summary.pendingCount > 0 || summary.tipTotal > 0) && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-sm text-muted-foreground">
          {summary.refundedCount > 0 && (
            <span>
              {vi ? "Đã trả lại khách" : "Refunded"}:{" "}
              <b className="tabular-nums text-foreground">{formatCurrency(summary.refundedTotal)}</b> ({summary.refundedCount}{" "}
              {vi ? "lần, đơn đã huỷ — không cộng vào tổng" : "times, voided orders — not in total"})
            </span>
          )}
          {summary.pendingCount > 0 && (
            <span>
              {summary.pendingCount} {vi ? "lần đang chờ xác nhận" : "pending"}
            </span>
          )}
          {summary.tipTotal > 0 && (
            <span>
              {vi ? "Tiền tip" : "Tips"}: <b className="tabular-nums text-foreground">{formatCurrency(summary.tipTotal)}</b>
            </span>
          )}
        </p>
      )}
    </div>
  );
}
