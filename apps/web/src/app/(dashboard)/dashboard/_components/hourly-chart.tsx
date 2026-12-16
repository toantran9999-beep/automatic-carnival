"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import type { OverviewHour } from "@/hooks/use-dashboard";
import { ChartCard, ChartTooltipBox, CheckLine, compactMoney } from "@/components/chart-card";

/**
 * Doanh thu theo giờ hôm nay (giờ VN, máy chủ gom sẵn).
 *
 * ⚠️ Khoảng giờ lấy THEO DỮ LIỆU, không cắt cứng 6h–22h như bản cũ: ca mở 05:30
 * thì doanh thu 5h bị vứt khỏi biểu đồ mà không ai biết (rà soát A6). Dưới biểu
 * đồ tự cộng các cột rồi so với doanh thu ngày — lệch là thấy ngay.
 */
export function HourlyChart({
  hourly,
  todayRevenue,
  isLoading,
}: {
  hourly: OverviewHour[];
  todayRevenue?: number;
  isLoading: boolean;
}) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const curHour = new Date().getHours();

  const withData = hourly.filter((h) => h.orders > 0 || h.revenue > 0).map((h) => h.hour);
  const first = Math.min(6, ...withData);
  const last = Math.min(23, Math.max(first, curHour, ...withData));
  const byHour = new Map(hourly.map((h) => [h.hour, h]));
  const rows: { hour: number; revenue: number; orders: number }[] = [];
  for (let h = first; h <= last; h++) {
    const r = byHour.get(h);
    rows.push({ hour: h, revenue: r?.revenue ?? 0, orders: r?.orders ?? 0 });
  }

  const sum = hourly.reduce((s, h) => s + h.revenue, 0);
  const color = "var(--accent-graphic)";

  return (
    <ChartCard
      title={vi ? "Doanh thu theo giờ" : "Revenue by hour"}
      note={`${first}h–${last}h · ${vi ? "giờ đang chạy tô sọc" : "current hour striped"}`}
      isLoading={isLoading}
      empty={withData.length === 0}
      footer={
        typeof todayRevenue === "number" && (
          <CheckLine ok={sum === todayRevenue}>
            {vi ? "Cộng các giờ" : "Sum of hours"} {formatCurrency(sum)}{" "}
            {sum === todayRevenue
              ? vi ? "= doanh thu hôm nay (tính cả trước 6h)" : "= today's revenue (incl. before 6am)"
              : `≠ ${vi ? "doanh thu hôm nay" : "today's revenue"} ${formatCurrency(todayRevenue)}`}
          </CheckLine>
        )
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <pattern id="hourNow" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill={color} opacity={0.35} />
              <rect width="3" height="6" fill={color} />
            </pattern>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis
            dataKey="hour"
            tickFormatter={(h) => `${h}h`}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={6}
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
              const r = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined;
              if (!r) return null;
              return (
                <ChartTooltipBox
                  title={`${r.hour}h–${r.hour + 1}h${r.hour === curHour ? (vi ? " · đang chạy" : " · in progress") : ""}`}
                  lines={[formatCurrency(r.revenue), `${r.orders} ${vi ? "đơn" : "orders"}`]}
                />
              );
            }}
          />
          <Bar dataKey="revenue" radius={[5, 5, 0, 0]} maxBarSize={36} isAnimationActive={false}>
            {rows.map((r) => (
              <Cell key={r.hour} fill={r.hour === curHour ? "url(#hourNow)" : color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
