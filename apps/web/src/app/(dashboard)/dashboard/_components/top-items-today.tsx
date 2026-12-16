"use client";

import { formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import type { OverviewTopItem } from "@/hooks/use-dashboard";

/**
 * Món bán chạy HÔM NAY (máy chủ chỉ có số hôm nay — đừng vẽ thêm bộ lọc 7 ngày hay
 * nhãn "↑60%" như ảnh mẫu, xem README bàn giao). Xếp theo doanh thu.
 */
export function TopItemsToday({ topItems, isLoading }: { topItems: OverviewTopItem[]; isLoading: boolean }) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const max = topItems.reduce((m, it) => Math.max(m, it.revenue), 0);

  return (
    <section className="flex h-full min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-sm">
      <h2 className="mb-3 text-base font-bold">{t("dashboard.topItemsToday")}</h2>
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-9 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : topItems.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
          {vi ? "Chưa bán món nào hôm nay" : "Nothing sold yet today"}
        </p>
      ) : (
        <ol className="space-y-3">
          {topItems.map((item, i) => (
            <li key={item.name || i} className="flex items-center gap-3">
              <span
                className={
                  i === 0
                    ? "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground"
                    : "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold text-muted-foreground"
                }
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="min-w-0 flex-1 break-words font-semibold leading-snug">{item.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">×{item.quantity}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(item.revenue)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-accent-graphic"
                    style={{ width: `${max > 0 ? Math.round((item.revenue / max) * 100) : 0}%` }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
