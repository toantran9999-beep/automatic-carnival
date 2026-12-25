"use client";

import { formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";

/** Màu cố định THEO PHƯƠNG THỨC (không theo thứ tự) — trang nào, hôm nào cũng một màu. */
const METHOD_COLOR: Record<string, string> = {
  cash: "var(--accent-graphic)",
  transfer: "var(--pay-transfer)",
  card: "var(--pay-card)",
  momo: "var(--pay-momo)",
};
const OTHER_COLOR = "var(--pay-other)";

export function methodColor(method: string): string {
  return METHOD_COLOR[method] ?? OTHER_COLOR;
}

export interface PaymentBreakdownRow {
  /** Mã phương thức trong DB (`cash`, `transfer`…) — quyết định màu. */
  method: string;
  label: string;
  /** Tiền đã thu, đơn vị XU. */
  amount: number;
  count: number;
}

/**
 * Vòng tròn + danh sách phương thức thanh toán. Dùng chung cho Bảng điều khiển và
 * Báo cáo — chỉ phần vẽ, thẻ bao ngoài và dòng đối chiếu do từng trang tự lo.
 *
 * ⚠️ Lỗi cũ "cắt % bên phải": bánh rộng cố định đặt cạnh danh sách, xếp ngang theo
 * `sm:` — mà `sm:` đo MÀN HÌNH, không đo thẻ. Thẻ chỉ chiếm 1/3 hàng nên luôn chật.
 * Nay dùng container query (thẻ cha phải có `@container`): hẹp thì xếp dọc; tiền và
 * % xếp chồng một cột để tên ("Chuyển khoản") không bị bẻ giữa chữ.
 *
 * ⚠️ Lát bánh và % tính từ `amount` (cùng một mẫu số) — không dùng % làm tròn sẵn
 * của máy chủ, cộng lại chưa chắc đủ 100.
 */
export function PaymentBreakdown({ rows: input }: { rows: PaymentBreakdownRow[] }) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const rows = [...input].sort((a, b) => b.amount - a.amount);
  const total = rows.reduce((s, p) => s + p.amount, 0);
  const share = (amount: number) => (total > 0 ? Math.round((amount / total) * 100) : 0);

  // Vòng tròn bằng conic-gradient: nhẹ, không cần thư viện, không lệch góc.
  let acc = 0;
  const stops = rows
    .map((p) => {
      const from = (acc / total) * 360;
      acc += p.amount;
      const to = (acc / total) * 360;
      return `${methodColor(p.method)} ${from}deg ${to}deg`;
    })
    .join(", ");

  if (total <= 0) return null;

  return (
    <div className="flex flex-col items-center gap-4 @[26rem]:flex-row @[26rem]:items-center">
      <div
        className="relative h-36 w-36 shrink-0 rounded-full"
        style={{ background: `conic-gradient(${stops})` }}
        role="img"
        aria-label={rows.map((p) => `${p.label} ${share(p.amount)}%`).join(", ")}
      >
        <div className="absolute inset-[18px] flex flex-col items-center justify-center rounded-full bg-card text-center">
          <span className="text-xl font-extrabold tabular-nums">{share(rows[0].amount)}%</span>
          <span className="px-2 text-[11px] leading-tight text-muted-foreground">{rows[0].label}</span>
        </div>
      </div>

      <ul className="w-full min-w-0 space-y-2 @[26rem]:flex-1">
        {rows.map((p) => (
          <li key={p.method} className="flex items-start gap-2 text-sm">
            <span
              className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: methodColor(p.method) }}
              aria-hidden
            />
            <span className="min-w-0 flex-1 leading-snug text-muted-foreground">
              {p.label}
              <span className="block text-xs">
                {p.count.toLocaleString(vi ? "vi-VN" : "en-US")} {vi ? "lần" : "payments"}
              </span>
            </span>
            <span className="shrink-0 text-right leading-snug">
              <span className="block font-semibold tabular-nums">{formatCurrency(p.amount)}</span>
              <span className="block text-xs font-semibold tabular-nums text-muted-foreground">{share(p.amount)}%</span>
            </span>
          </li>
        ))}
        <li className="flex items-center gap-2 border-t border-border pt-2 text-sm">
          <span className="min-w-0 flex-1 font-bold">{vi ? "Tổng đã tính tiền" : "Total collected"}</span>
          <span className="shrink-0 font-extrabold tabular-nums">{formatCurrency(total)}</span>
        </li>
      </ul>
    </div>
  );
}
