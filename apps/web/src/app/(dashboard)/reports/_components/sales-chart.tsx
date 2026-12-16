"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "@/lib/utils";
import { vnToday } from "@/lib/vn-date";
import type { SalesReportDay } from "@/hooks/use-reports";
import { useTranslation } from "@/stores/lang-store";
import { ChartCard, ChartTooltipBox, compactMoney } from "@/components/chart-card";

interface SalesChartProps {
  days: SalesReportDay[];
  isLoading: boolean;
  /**
   * 'month' khi khoảng chọn dài hơn 92 ngày — lúc đó `date` là 'YYYY-MM' chứ không
   * phải 'YYYY-MM-DD', nên nhãn và tooltip phải đổi theo.
   */
  granularity?: "day" | "month";
}

const DOW_VI = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/**
 * Doanh thu theo ngày (hoặc theo tháng khi khoảng dài).
 *
 * ⚠️ Máy chủ KHÔNG điền 0 cho ngày trống ở đây (khác Bảng điều khiển) — ngày nghỉ
 * không có điểm. Đừng đếm `days.length` làm "số ngày của khoảng".
 *
 * ⚠️ Điểm cuối là HÔM NAY (hoặc tháng này) thì mới tính tới giờ này: nối bằng nét
 * đứt như Bảng điều khiển, kẻo sáng nào đồ thị cũng như lao dốc.
 */
export function SalesChart({ days, isLoading, granularity = "day" }: SalesChartProps) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const byMonth = granularity === "month";
  const n = days.length;

  const today = vnToday();
  const currentKey = byMonth ? today.slice(0, 7) : today;
  const lastIsCurrent = n > 0 && days[n - 1].date === currentKey;
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  const rows = days.map((d, i) => ({
    ...d,
    // Hai đoạn chồng nhau ở điểm áp chót để đường không đứt quãng.
    past: !lastIsCurrent || i < n - 1 ? d.revenue : null,
    live: lastIsCurrent && i >= n - 2 ? d.revenue : null,
  }));

  const axisLabel = (raw: string) => {
    const [y, m, d] = raw.split("-");
    return byMonth ? `${Number(m)}/${y.slice(2)}` : `${Number(d)}/${Number(m)}`;
  };
  const longLabel = (raw: string) => {
    const [y, m, d] = raw.split("-");
    if (byMonth) return vi ? `Tháng ${Number(m)}/${y}` : `${m}/${y}`;
    // "T00:00:00Z" + getUTCDay: đọc bằng giờ máy thì múi âm lùi mất một ngày.
    const dow = new Date(`${raw}T00:00:00Z`).getUTCDay();
    const wd = vi ? DOW_VI[dow] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dow];
    return `${wd} ${Number(d)}/${Number(m)}/${y}`;
  };

  // Đỉnh của kỳ — chỉ xét các điểm đã trọn (bỏ hôm nay/tháng này đang chạy).
  const complete = lastIsCurrent ? days.slice(0, -1) : days;
  const best = complete.reduce<SalesReportDay | null>((b, d) => (!b || d.revenue > b.revenue ? d : b), null);

  const hasData = days.some((d) => d.revenue > 0);
  const color = "var(--accent-graphic)";
  const showDots = n <= 31;

  const note = [
    best && best.revenue > 0
      ? `${vi ? "cao nhất" : "best"} ${axisLabel(best.date)}: ${compactMoney(best.revenue, vi)}`
      : null,
    lastIsCurrent ? `${byMonth ? (vi ? "tháng này" : "this month") : vi ? "hôm nay" : "today"} ${vi ? "tính đến" : "up to"} ${hm}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <ChartCard
      title={byMonth ? (vi ? "Doanh thu theo tháng" : "Revenue by month") : vi ? "Doanh thu theo ngày" : "Revenue by day"}
      note={note || undefined}
      isLoading={isLoading}
      empty={!hasData}
      emptyText={vi ? "Không có doanh thu trong khoảng này" : "No sales in this range"}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="rpFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis
            dataKey="date"
            tickFormatter={axisLabel}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
            tickMargin={8}
            padding={{ left: 12, right: 16 }}
          />
          <YAxis
            width={48}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => compactMoney(v, vi)}
          />
          <Tooltip
            cursor={{ stroke: "var(--border)" }}
            content={({ active, payload }) => {
              const row = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined;
              if (!row) return null;
              const isLive = lastIsCurrent && row.date === currentKey;
              return (
                <ChartTooltipBox
                  title={longLabel(row.date) + (isLive ? ` · ${vi ? "đến" : "to"} ${hm}` : "")}
                  lines={[formatCurrency(row.revenue), `${row.orders.toLocaleString(vi ? "vi-VN" : "en-US")} ${vi ? "đơn" : "orders"}`]}
                />
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="past"
            stroke={color}
            strokeWidth={2.5}
            fill="url(#rpFill)"
            dot={showDots ? { r: 3, fill: color, strokeWidth: 0 } : false}
            activeDot={{ r: 5 }}
            connectNulls={false}
            isAnimationActive={false}
          />
          {lastIsCurrent && (
            <Area
              type="monotone"
              dataKey="live"
              stroke={color}
              strokeWidth={2.5}
              strokeDasharray="6 5"
              fill="url(#rpFill)"
              fillOpacity={0.5}
              dot={(p: any) =>
                p.index === n - 1 ? (
                  <circle key="end" cx={p.cx} cy={p.cy} r={6} fill={color} stroke="var(--card)" strokeWidth={3} />
                ) : (
                  <g key={p.index} />
                )
              }
              activeDot={{ r: 6 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
