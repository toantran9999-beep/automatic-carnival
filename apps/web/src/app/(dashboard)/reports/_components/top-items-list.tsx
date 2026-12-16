"use client";

import { formatCurrency } from "@/lib/utils";
import type { TopItemReport } from "@/hooks/use-reports";
import { useTranslation } from "@/stores/lang-store";

interface TopItemsListProps {
  topItems: TopItemReport[];
  isLoading: boolean;
}

/**
 * Món bán chạy của kỳ, xếp theo doanh thu (thứ tự máy chủ trả).
 *
 * Thanh ngang chỉ để SO VỚI MÓN ĐẦU BẢNG — không phải % doanh thu kỳ: tiền món tính
 * trên dòng món (chưa trừ giảm giá cả đơn) nên chia cho tổng doanh thu đơn sẽ ra số
 * gần đúng mà trông như chính xác.
 */
export function TopItemsList({ topItems, isLoading }: TopItemsListProps) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const max = topItems.reduce((m, i) => Math.max(m, i.totalRevenue), 0);

  return (
    <section className="@container flex h-full min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-sm">
      <header className="mb-3 flex items-baseline gap-3">
        <h2 className="text-base font-bold">{vi ? "Món bán chạy" : t("reports.topItems")}</h2>
        <span className="ml-auto text-xs text-muted-foreground">{vi ? "theo doanh thu" : "by revenue"}</span>
      </header>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : topItems.length === 0 ? (
        <div className="flex min-h-[160px] flex-1 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
          {vi ? "Không có món nào trong khoảng này" : "No items in this range"}
        </div>
      ) : (
        // Khung rộng (khi thẻ chiếm cả hàng) chia 2 cột theo cột dọc — thanh khỏi dài lê thê.
        <ol className="space-y-2.5 @[48rem]:grid @[48rem]:grid-flow-col @[48rem]:grid-rows-5 @[48rem]:gap-x-8 @[48rem]:gap-y-2.5 @[48rem]:space-y-0">
          {topItems.map((item, index) => (
            <li key={item.name || index} className="flex items-center gap-3">
              <span
                className={
                  index < 3
                    ? "flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-graphic/15 text-xs font-bold text-accent-text"
                    : "flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground"
                }
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 text-sm">
                  {/* Tên được xuống dòng, không truncate — tên món dài vẫn đọc đủ. */}
                  <span className="min-w-0 flex-1 font-medium leading-snug">{item.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(item.totalRevenue)}</span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-accent-graphic"
                      style={{ width: `${max > 0 ? Math.max(2, Math.round((item.totalRevenue / max) * 100)) : 0}%` }}
                    />
                  </div>
                  <span className="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                    {vi ? "bán" : "sold"} {item.totalQuantity.toLocaleString(vi ? "vi-VN" : "en-US")}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
