"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import type { SalesReportWeekday } from "@/hooks/use-reports";
import { ChartCard, ChartTooltipBox, compactMoney } from "@/components/chart-card";

/** Nhãn theo quy ước `extract(dow …)` của Postgres — 0 là Chủ nhật. */
const DOW_VI = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const DOW_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Thứ tự vẽ: tuần bắt đầu từ Thứ Hai như lịch Việt Nam. */
const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** Dưới ngần này ngày có bán thì trung bình theo thứ chưa nói được gì. */
export const WEEKDAY_MIN_DAYS = 14;

/**
 * Doanh thu trung bình mỗi ngày theo thứ trong tuần.
 *
 * ⚠️ Vẽ TRUNG BÌNH MỖI NGÀY, không vẽ tổng: một khoảng bất kỳ hầu như không bao giờ
 * chia hết cho 7, nên so tổng thì thứ nào lặp nhiều hơn sẽ luôn thắng — biểu đồ đọc ra
 * kết luận sai. Số ngày của từng thứ hiện trong tooltip để kiểm lại được.
 *
 * Trang cha tự ẩn thẻ này khi khoảng ngắn (xem `WEEKDAY_MIN_DAYS`).
 */
export function WeekdayChart({ weekday, isLoading }: { weekday: SalesReportWeekday[]; isLoading: boolean }) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const names = vi ? DOW_VI : DOW_EN;

  const byDow = new Map(weekday.map((w) => [w.dow, w]));
  const data = ORDER.map((dow) => {
    const w = byDow.get(dow);
    return { dow, label: names[dow], days: w?.days ?? 0, orders: w?.orders ?? 0, avgRevenue: w?.avgRevenue ?? 0 };
  });
  const best = data.reduce((b, d) => (d.avgRevenue > b.avgRevenue ? d : b), data[0]);
  const color = "var(--accent-graphic)";

  return (
    <ChartCard
      title={t("reports.byWeekday")}
      note={
        best.avgRevenue > 0
          ? `${vi ? "đông nhất" : "busiest"} ${best.label}: ${compactMoney(best.avgRevenue, vi)}/${vi ? "ngày" : "day"}`
          : t("reports.byWeekdayHint")
      }
      isLoading={isLoading}
      empty={!data.some((d) => d.avgRevenue > 0)}
      footer={<p className="text-xs text-muted-foreground">{t("reports.byWeekdayHint")}</p>}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis
            dataKey="label"
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
          />
          <YAxis
            width={48}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => compactMoney(v, vi)}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={({ active, payload }) => {
              const row = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined;
              if (!row) return null;
              return (
                <ChartTooltipBox
                  title={`${row.label} · ${row.days} ${vi ? "ngày" : "days"}`}
                  lines={[
                    `${formatCurrency(row.avgRevenue)} / ${vi ? "ngày" : "day"}`,
                    `${row.days > 0 ? Math.round(row.orders / row.days) : 0} ${vi ? "đơn / ngày" : "orders / day"}`,
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="avgRevenue" radius={[6, 6, 0, 0]} maxBarSize={44} isAnimationActive={false}>
            {data.map((d) => (
              // Thứ đông nhất tô đậm, còn lại nhạt — nhìn một lần là thấy.
              <Cell key={d.dow} fill={color} fillOpacity={d.dow === best.dow ? 1 : 0.4} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
