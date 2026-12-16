"use client";

import { formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import type { OverviewOrderType } from "@/hooks/use-dashboard";

const TYPE_BAR: Record<string, string> = {
  dine_in: "bg-accent-graphic",
  takeout: "bg-amber-500",
  delivery: "bg-sky-500",
};

/** Cơ cấu đơn hoàn tất hôm nay theo loại: số đơn + tiền + thanh tỷ lệ. */
export function OrderMixCard({
  orderTypes,
  cancelledOrders,
}: {
  orderTypes: OverviewOrderType[];
  cancelledOrders: number;
}) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const label = (type: string) =>
    type === "dine_in"
      ? vi ? "Tại bàn" : "Dine in"
      : type === "takeout"
        ? vi ? "Mang về" : "Takeaway"
        : type === "delivery"
          ? vi ? "Giao hàng" : "Delivery"
          : type;
  const total = orderTypes.reduce((s, o) => s + o.orders, 0);

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <h2 className="mb-3 text-base font-bold">{t("dashboard.orderMix")}</h2>
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">{t("dashboard.noData")}</p>
      ) : (
        <ul className="space-y-3">
          {orderTypes.map((o) => (
            <li key={o.type}>
              <div className="flex items-baseline gap-2 text-sm">
                <span className="min-w-0 flex-1">
                  {label(o.type)} · <b className="tabular-nums">{o.orders}</b> {vi ? "đơn" : "orders"}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(o.revenue)}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${TYPE_BAR[o.type] ?? "bg-muted-foreground"}`}
                  style={{ width: `${((o.orders / total) * 100).toFixed(1)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 border-t border-border pt-2 text-xs text-muted-foreground">
        {t("dashboard.cancelledToday")}: <span className="font-semibold tabular-nums text-foreground">{cancelledOrders}</span>
      </p>
    </section>
  );
}
