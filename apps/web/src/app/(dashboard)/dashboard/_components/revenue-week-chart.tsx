"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import type { OverviewDay } from "@/hooks/use-dashboard";
import { ChartCard, ChartTooltipBox, compactMoney } from "@/components/chart-card";

/**
 * Doanh thu 7 ngày (ngày VN, máy chủ đã điền 0 cho ngày trống).
 *
 * ⚠️ Hôm nay mới tính TỚI GIỜ NÀY: nối điểm hôm nay bằng NÉT ĐỨT và ghi "hôm nay
 * tính đến HH:MM" — vẽ liền thì sáng nào đồ thị cũng như đang lao dốc (anh Toàn
 * duyệt ở mẫu bản 2, 14/12/2026).
 */
export function RevenueWeekChart({ days, isLoading }: { days: OverviewDay[]; isLoading: boolean }) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const n = days.length;
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  const rows = days.map((d, i) => ({
    ...d,
    // Hai đoạn chồng nhau ở điểm hôm qua để đường không bị đứt quãng.
    past: i < n - 1 ? d.revenue : null,
    today: i >= n - 2 ? d.revenue : null,
  }));

  const dayLabel = (iso: string, i: number) => {
    if (i === n - 1) return vi ? "Hôm nay" : "Today";
    const d = new Date(iso + "T00:00:00");
    const wd = vi ? ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][d.getDay()] : d.toLocaleDateString("en-US", { weekday: "short" });
    return `${wd} ${d.getDate()}/${d.getMonth() + 1}`;
  };

  const hasData = days.some((d) => d.revenue > 0);
  const color = "var(--accent-graphic)";

  return (
    <ChartCard
      title={vi ? "Doanh thu 7 ngày" : "Revenue, 7 days"}
      note={`${vi ? "hôm nay tính đến" : "today up to"} ${hm}`}
      isLoading={isLoading}
      empty={!hasData}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="wkFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis
            dataKey="date"
            tickFormatter={(v, i) => dayLabel(v, i)}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            interval={0}
            tickMargin={8}
            // Chừa hai mép để nhãn đầu/cuối ("Hôm nay") không bị cắt.
            padding={{ left: 20, right: 28 }}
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
              const i = rows.indexOf(row);
              return (
                <ChartTooltipBox
                  title={dayLabel(row.date, i) + (i === n - 1 ? ` · ${vi ? "đến" : "to"} ${hm}` : "")}
                  lines={[formatCurrency(row.revenue), `${row.orders} ${vi ? "đơn" : "orders"}`]}
                />
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="past"
            stroke={color}
            strokeWidth={2.5}
            fill="url(#wkFill)"
            dot={{ r: 3, fill: color, strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            connectNulls={false}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="today"
            stroke={color}
            strokeWidth={2.5}
            strokeDasharray="6 5"
            fill="url(#wkFill)"
            fillOpacity={0.5}
            // Điểm cuối nổi bật: chấm to có viền nền.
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
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
