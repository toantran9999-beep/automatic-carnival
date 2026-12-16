"use client";

import { formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import type { OverviewPaymentMethod } from "@/hooks/use-dashboard";
import { CheckLine } from "./chart-card";

/** Màu cố định THEO PHƯƠNG THỨC (không theo thứ tự) — hôm nào cũng là một màu. */
const METHOD_COLOR: Record<string, string> = {
  cash: "var(--accent-graphic)",
  transfer: "#2563eb",
  card: "#d97706",
  momo: "#db2777",
};
const OTHER_COLOR = "#64748b";

/**
 * Phương thức thanh toán hôm nay.
 *
 * ⚠️ Lỗi cũ "cắt % bên phải": bánh rộng cố định 160px đặt cạnh danh sách w-full,
 * xếp ngang theo `sm:` — mà `sm:` đo MÀN HÌNH, không đo thẻ. Thẻ này chỉ chiếm 1/3
 * hàng ở màn rộng nên luôn chật, cột % bị đẩy ra ngoài. Giờ dùng container query
 * (`@container` + `@[26rem]:`): đo chính bề ngang thẻ, hẹp thì xếp dọc. Cột tên co
 * lại và XUỐNG DÒNG, số tiền và % không bao giờ bị cắt.
 *
 * ⚠️ Tự đối chiếu "Tổng đã thu" với doanh thu hôm nay (cùng một tập đơn → phải bằng
 * nhau). Vụ 24/08/2026: lệch 133.000đ vì 6 đơn chuyển khoản bị ghi thu hai lần.
 */
export function PaymentDonut({
  paymentMethods,
  isLoading,
  todayRevenue,
}: {
  paymentMethods: OverviewPaymentMethod[];
  isLoading: boolean;
  todayRevenue?: number;
}) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const methodLabel = (m: string) => t(`dashboard.method_${m}`, m);
  const rows = [...paymentMethods].sort((a, b) => b.amount - a.amount);
  const total = rows.reduce((s, p) => s + p.amount, 0);
  const share = (amount: number) => (total > 0 ? Math.round((amount / total) * 100) : 0);

  // Vòng tròn bằng conic-gradient: nhẹ, không cần thư viện, không lệch góc.
  let acc = 0;
  const stops = rows
    .map((p) => {
      const from = (acc / total) * 360;
      acc += p.amount;
      const to = (acc / total) * 360;
      return `${METHOD_COLOR[p.method] ?? OTHER_COLOR} ${from}deg ${to}deg`;
    })
    .join(", ");

  return (
    <section className="@container flex h-full min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-sm">
      <h2 className="mb-3 text-base font-bold">{t("dashboard.paymentMethods")}</h2>
      {isLoading ? (
        <div className="h-[200px] w-full animate-pulse rounded-xl bg-muted" />
      ) : total === 0 ? (
        <div className="flex h-[200px] items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
          {vi ? "Chưa có thanh toán hôm nay" : "No payments yet today"}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 @[26rem]:flex-row @[26rem]:items-center">
          <div
            className="relative h-36 w-36 shrink-0 rounded-full"
            style={{ background: `conic-gradient(${stops})` }}
            role="img"
            aria-label={rows.map((p) => `${methodLabel(p.method)} ${share(p.amount)}%`).join(", ")}
          >
            <div className="absolute inset-[18px] flex flex-col items-center justify-center rounded-full bg-card text-center">
              <span className="text-xl font-extrabold tabular-nums">{share(rows[0].amount)}%</span>
              <span className="px-2 text-[11px] leading-tight text-muted-foreground">{methodLabel(rows[0].method)}</span>
            </div>
          </div>

          <ul className="w-full min-w-0 space-y-2 @[26rem]:flex-1">
            {rows.map((p) => (
              <li key={p.method} className="flex items-start gap-2 text-sm">
                <span
                  className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: METHOD_COLOR[p.method] ?? OTHER_COLOR }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 leading-snug text-muted-foreground">
                  {methodLabel(p.method)}
                  <span className="block text-xs">
                    {p.count} {vi ? "lần" : "payments"}
                  </span>
                </span>
                {/* Tiền + % xếp chồng một cột: thẻ hẹp (1/3 hàng ở 1024) vẫn còn chỗ cho
                    tên — để ngang hàng thì "Chuyển khoản" bị bẻ giữa chữ. */}
                <span className="shrink-0 text-right leading-snug">
                  <span className="block font-semibold tabular-nums">{formatCurrency(p.amount)}</span>
                  <span className="block text-xs font-semibold tabular-nums text-muted-foreground">{share(p.amount)}%</span>
                </span>
              </li>
            ))}
            <li className="flex items-center gap-2 border-t border-border pt-2 text-sm">
              <span className="min-w-0 flex-1 font-bold">{vi ? "Tổng đã thu" : "Total collected"}</span>
              <span className="shrink-0 font-extrabold tabular-nums">{formatCurrency(total)}</span>
            </li>
          </ul>
        </div>
      )}
      {!isLoading && total > 0 && typeof todayRevenue === "number" && (
        <div className="mt-3">
          <CheckLine ok={total === todayRevenue}>
            {total === todayRevenue
              ? vi ? "Khớp doanh thu hôm nay" : "Matches today's revenue"
              : `${vi ? "Lệch doanh thu hôm nay" : "Off from today's revenue by"} ${formatCurrency(total - todayRevenue)} — ${
                  vi ? "kiểm lại ở trang Đơn hàng" : "check the Orders page"
                }`}
          </CheckLine>
        </div>
      )}
    </section>
  );
}
