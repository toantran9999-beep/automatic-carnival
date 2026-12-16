"use client";

import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { Button, buttonVariants } from "@restai/ui/components/button";
import { cn, formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import { Pill } from "@/components/chart-card";

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * 6 đơn mới nhất. Mỗi dòng: số phiếu, giờ, bàn/loại, trạng thái đơn, tiền đã thu.
 * Rộng (đo theo thẻ, @container) thì thành bảng cột; hẹp thì mỗi đơn một khối 2 dòng.
 */
export function RecentOrdersCard({
  orders,
  isLoading,
  error,
  onRetry,
}: {
  orders: any[];
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";

  const where = (o: any) =>
    o.table_number
      ? `${vi ? "Bàn" : "Table"} ${o.table_number}`
      : o.type === "takeout"
        ? vi ? "Mang về" : "Takeaway"
        : o.type === "delivery"
          ? vi ? "Giao hàng" : "Delivery"
          : vi ? "Tại quán" : "Dine in";

  const statusPill = (o: any) => {
    if (o.status === "cancelled") return <Pill tone="bad">{t("dashboard.status_cancelled", "Đã huỷ")}</Pill>;
    if (o.status === "completed") return <Pill tone="mute">{t("dashboard.status_completed", "Hoàn tất")}</Pill>;
    return <Pill tone="warn">{vi ? "Đang mở" : "Open"}</Pill>;
  };
  const payPill = (o: any) =>
    o.status === "cancelled" ? null : o.payment_status === "paid" ? (
      <Pill tone="ok">{vi ? "Đã tính tiền" : "Paid"}</Pill>
    ) : o.payment_status === "partial" ? (
      <Pill tone="warn">{vi ? "Còn thiếu" : "Partial"}</Pill>
    ) : (
      <Pill tone="mute">{vi ? "Chưa tính tiền" : "Unpaid"}</Pill>
    );

  return (
    <section className="@container flex h-full min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-sm">
      <header className="mb-2 flex items-center gap-2">
        <h2 className="text-base font-bold">{t("dashboard.recentOrders")}</h2>
        <Link href="/orders" className={cn(buttonVariants({ variant: "ghost" }), "ml-auto")}>
          {vi ? "Xem tất cả" : "View all"}
          <ArrowRight className="ml-1.5 h-4 w-4" />
        </Link>
      </header>

      {error ? (
        <div className="py-6 text-center">
          <p className="mb-3 text-sm text-destructive">{t("dashboard.errorOrders")}</p>
          <Button variant="outline" onClick={onRetry}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {t("dashboard.retry")}
          </Button>
        </div>
      ) : isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-11 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
          {t("dashboard.noRecentOrders")}
        </p>
      ) : (
        <div role="table" aria-label={t("dashboard.recentOrders")} className="text-sm">
          {/* Hàng tiêu đề chỉ hiện khi thẻ đủ rộng để thành bảng. */}
          <div
            role="row"
            className="hidden grid-cols-[5rem_3.5rem_minmax(0,1fr)_6rem_7.5rem_7rem] gap-3 border-b border-border px-1 pb-2 text-xs font-semibold text-muted-foreground @[36rem]:grid"
          >
            <span role="columnheader">{vi ? "Số phiếu" : "Ticket"}</span>
            <span role="columnheader">{vi ? "Giờ" : "Time"}</span>
            <span role="columnheader">{vi ? "Bàn / loại" : "Table / type"}</span>
            <span role="columnheader">{vi ? "Trạng thái" : "Status"}</span>
            <span role="columnheader">{vi ? "Thanh toán" : "Payment"}</span>
            <span role="columnheader" className="text-right">{vi ? "Tổng" : "Total"}</span>
          </div>
          {orders.map((o) => (
            <div
              key={o.id}
              role="row"
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-border/60 px-1 py-2.5 last:border-0 @[36rem]:grid-cols-[5rem_3.5rem_minmax(0,1fr)_6rem_7.5rem_7rem]"
            >
              <span role="cell" className="font-bold tabular-nums">
                #{o.order_number}
                {/* Hẹp: gộp giờ + bàn vào dòng phụ dưới số phiếu. */}
                <span className="ml-2 font-normal text-muted-foreground @[36rem]:hidden">
                  {o.created_at ? hhmm(o.created_at) : ""} · {where(o)}
                </span>
              </span>
              <span role="cell" className="hidden tabular-nums text-muted-foreground @[36rem]:block">
                {o.created_at ? hhmm(o.created_at) : ""}
              </span>
              <span role="cell" className="hidden truncate @[36rem]:block">{where(o)}</span>
              <span role="cell" className="col-start-1 row-start-2 flex gap-1.5 @[36rem]:col-auto @[36rem]:row-auto">
                {statusPill(o)}
                <span className="@[36rem]:hidden">{payPill(o)}</span>
              </span>
              <span role="cell" className="hidden @[36rem]:block">{payPill(o)}</span>
              <span
                role="cell"
                className={cn(
                  "col-start-2 row-span-2 row-start-1 text-right font-bold tabular-nums @[36rem]:col-auto @[36rem]:row-auto @[36rem]:row-span-1",
                  o.status === "cancelled" && "text-muted-foreground line-through",
                )}
              >
                {formatCurrency(o.total ?? 0)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
