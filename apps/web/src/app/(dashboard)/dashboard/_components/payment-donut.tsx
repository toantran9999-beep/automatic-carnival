"use client";

import { formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import type { OverviewPaymentMethod } from "@/hooks/use-dashboard";
import { CheckLine } from "@/components/chart-card";
import { PaymentBreakdown } from "@/components/payment-breakdown";

/**
 * Phương thức thanh toán hôm nay. Phần vẽ dùng chung với trang Báo cáo
 * (`components/payment-breakdown`).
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
  const total = paymentMethods.reduce((s, p) => s + p.amount, 0);
  const rows = paymentMethods.map((p) => ({
    method: p.method,
    label: t(`dashboard.method_${p.method}`, p.method),
    amount: p.amount,
    count: p.count,
  }));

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
        <PaymentBreakdown rows={rows} />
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
