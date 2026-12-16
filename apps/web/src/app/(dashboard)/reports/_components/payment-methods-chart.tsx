"use client";

import type { PaymentMethodShare } from "@/hooks/use-reports";
import { formatCurrency, formatDayMonthYear } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import { CheckLine } from "@/components/chart-card";
import { PaymentBreakdown } from "@/components/payment-breakdown";

interface PaymentMethodsChartProps {
  /** `name` là MÃ phương thức (`cash`, `transfer`…) — nhãn và màu dựng tại đây. */
  paymentMethods: PaymentMethodShare[];
  isLoading: boolean;
  /**
   * Ngày bắt đầu có dữ liệu hình thức thanh toán. Truyền vào khi khoảng ngày đang chọn
   * lấn sang phần nhập từ POS cũ (bản xuất cũ không ghi hình thức trả), để hiện ghi chú
   * — nếu không người xem sẽ tưởng tỉ lệ tiền mặt/chuyển khoản là của cả kỳ.
   */
  noteFrom?: string | null;
  /**
   * Doanh thu của phần đơn thật — mốc để bảng này TỰ đối chiếu.
   *
   * ⚠️ KHÔNG truyền `totalRevenue` vào đây: tổng đó có cả 359 ngày nhập từ POS cũ,
   * so với bảng thanh toán (chỉ có đơn thật) là so nhầm khoảng, đúng cái đã làm chủ
   * quán tưởng hệ thống sai.
   */
  liveRevenue?: number;
}

/**
 * Cơ cấu phương thức thanh toán của kỳ. Phần vẽ dùng chung với Bảng điều khiển
 * (`components/payment-breakdown`) — tiền và % nằm thẳng trong danh sách vì máy POS
 * là màn cảm ứng, không có chuột để rê xem tooltip.
 *
 * ⚠️ Dòng đối chiếu: tổng đã thu PHẢI bằng doanh thu đơn thật của cùng kỳ. Vụ
 * 24/08/2026: hai con số đá nhau nằm cạnh nhau nhiều ngày (6 đơn chuyển khoản bị ghi
 * thu hai lần) mà không có gì báo động.
 */
export function PaymentMethodsChart({ paymentMethods, isLoading, noteFrom, liveRevenue }: PaymentMethodsChartProps) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const rows = paymentMethods.map((p) => ({
    method: p.name,
    label: t(`dashboard.method_${p.name}`, p.name),
    amount: p.amount ?? 0,
    count: p.count ?? 0,
  }));
  const total = rows.reduce((s, p) => s + p.amount, 0);
  const fromLabel = noteFrom ? formatDayMonthYear(noteFrom, lang) : "";

  // So BẰNG TUYỆT ĐỐI: tiền lưu theo xu (số nguyên), lệch 1 đồng cũng là chuyện thật.
  const gap = typeof liveRevenue === "number" ? liveRevenue - total : 0;
  const scope = noteFrom ? `${vi ? "doanh thu từ" : "revenue since"} ${fromLabel}` : vi ? "doanh thu kỳ này" : "revenue for this range";

  return (
    <section className="@container flex h-full min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-sm">
      <header className="mb-3 space-y-1">
        <h2 className="text-base font-bold">{vi ? "Phương thức thanh toán" : "Payment methods"}</h2>
        {noteFrom && (
          // Nói đủ LÝ DO: phần trước đó không phải bị bỏ sót mà là số cũ vốn không ghi
          // hình thức trả.
          <p className="text-xs leading-snug text-muted-foreground">
            {t("reports.onlyFrom")} {fromLabel}
            {vi
              ? " — trước đó là số nhập từ POS cũ, bản xuất không ghi hình thức trả."
              : " — earlier data was imported from the old POS, which did not record payment methods."}
          </p>
        )}
      </header>

      {isLoading ? (
        <div className="h-[200px] w-full animate-pulse rounded-xl bg-muted" />
      ) : total === 0 ? (
        // Khoảng nằm trọn trong dữ liệu POS cũ thì rỗng là ĐÚNG, không phải hỏng —
        // phải nói ra, kẻo lại tưởng mất dữ liệu.
        <div className="flex h-[200px] items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-sm leading-snug text-muted-foreground">
          {vi
            ? noteFrom
              ? `Khoảng ngày đang chọn nằm trước ${fromLabel} — số nhập từ POS cũ không ghi hình thức thanh toán.`
              : "Không có thanh toán trong khoảng này"
            : noteFrom
              ? `The selected range ends before ${fromLabel} — data imported from the old POS has no payment method.`
              : "No payments in this range"}
        </div>
      ) : (
        <PaymentBreakdown rows={rows} />
      )}

      {!isLoading && total > 0 && typeof liveRevenue === "number" && (
        <div className="mt-3">
          <CheckLine ok={gap === 0}>
            {gap === 0
              ? `${vi ? "Khớp" : "Matches"} ${scope} (${formatCurrency(liveRevenue)})`
              : gap > 0
                ? vi
                  ? `Thu thiếu ${formatCurrency(gap)} so với ${scope} — có đơn đã đóng mà chưa ghi lần tính tiền nào, kiểm lại ở trang Đơn hàng.`
                  : `${formatCurrency(gap)} short of ${scope} — some closed orders have no payment recorded. Check the Orders page.`
                : vi
                  ? `Thu dư ${formatCurrency(-gap)} so với ${scope} — có đơn bị ghi thu hai lần, kiểm lại ở trang Đơn hàng.`
                  : `${formatCurrency(-gap)} over ${scope} — an order was likely recorded as paid twice. Check the Orders page.`}
          </CheckLine>
        </div>
      )}
    </section>
  );
}
