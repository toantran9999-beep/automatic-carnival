"use client";

import { formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import { useShiftHistory } from "@/hooks/use-shifts";
import { Pill } from "@/components/chart-card";

/**
 * Lịch sử 30 ca đã đóng — doanh thu ca, doanh thu cả ngày, đối soát tiền mặt.
 *
 * Không theo khoảng ngày đang chọn ở trên (máy chủ chỉ trả N ca gần nhất) — tiêu đề
 * ghi rõ "30 ca gần nhất" để khỏi ai tưởng nó lọc theo bộ lọc ngày.
 *
 * Bảng đo theo bề ngang KHUNG (`@container`): rộng thì xếp cột, hẹp (điện thoại) thì
 * mỗi ca thành một khối hai dòng — không cuộn ngang.
 */
export function ShiftHistoryList() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const { data: shifts, isLoading } = useShiftHistory(30);

  // Tự ghép "15/12 06:00 → 22:00" thay vì toLocaleString: bản vi-VN in "06:00 15-12",
  // giờ đứng trước ngày và gạch ngang, đọc rất khó. Đóng cùng ngày thì chỉ ghi giờ.
  const two = (n: number) => String(n).padStart(2, "0");
  const dm = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}`;
  const hm = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
  const span = (openIso: string, closeIso: string | null) => {
    const o = new Date(openIso);
    if (!closeIso) return `${dm(o)} ${hm(o)} → —`;
    const c = new Date(closeIso);
    return dm(o) === dm(c) ? `${dm(o)} ${hm(o)} → ${hm(c)}` : `${dm(o)} ${hm(o)} → ${dm(c)} ${hm(c)}`;
  };

  const diffPill = (diff: number) =>
    diff === 0 ? (
      <Pill tone="ok">{vi ? "Khớp" : "OK"}</Pill>
    ) : diff > 0 ? (
      <Pill tone="warn">
        {vi ? "Thừa" : "Over"} {formatCurrency(diff)}
      </Pill>
    ) : (
      <Pill tone="bad">
        {vi ? "Thiếu" : "Short"} {formatCurrency(-diff)}
      </Pill>
    );

  return (
    <section className="@container min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <header className="mb-3 flex items-baseline gap-3">
        <h2 className="text-base font-bold">{vi ? "Lịch sử ca" : "Shift history"}</h2>
        <span className="ml-auto text-xs text-muted-foreground">{vi ? "30 ca gần nhất" : "last 30 shifts"}</span>
      </header>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : !shifts || shifts.length === 0 ? (
        <div className="flex min-h-[120px] items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
          {vi ? "Chưa có ca nào được đóng." : "No closed shifts yet."}
        </div>
      ) : (
        <div role="table" className="text-sm">
          <div
            role="row"
            className="hidden border-b border-border pb-2 text-xs font-semibold text-muted-foreground @[40rem]:grid @[40rem]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_auto] @[40rem]:gap-3"
          >
            <span role="columnheader">{vi ? "Ca" : "Shift"}</span>
            <span role="columnheader">{vi ? "Người đóng" : "Closed by"}</span>
            <span role="columnheader">{vi ? "Cả ngày" : "Full day"}</span>
            <span role="columnheader" className="text-right">{vi ? "Doanh thu ca" : "Shift sales"}</span>
            <span role="columnheader" className="w-32 text-right">{vi ? "Quỹ tiền mặt" : "Cash drawer"}</span>
          </div>
          <ul className="divide-y divide-border">
            {shifts.map((s) => {
              const diff = s.cash_difference ?? 0;
              return (
                <li
                  key={s.id}
                  role="row"
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-2.5 @[40rem]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_auto] @[40rem]:items-center"
                >
                  <span role="cell" className="font-medium tabular-nums">
                    {span(s.opened_at, s.closed_at)}
                  </span>
                  {/* Hẹp: doanh thu ca nằm bên phải dòng đầu. Rộng: nằm ở cột riêng. */}
                  <span role="cell" className="text-right font-semibold tabular-nums @[40rem]:order-4">
                    {formatCurrency(s.total_sales || 0)}
                  </span>
                  <span role="cell" className="text-xs text-muted-foreground @[40rem]:order-2 @[40rem]:text-sm">
                    {s.closed_by_name || "—"}
                    <span className="@[40rem]:hidden">
                      {" · "}
                      {s.order_count ?? 0} {vi ? "đơn" : "orders"}
                    </span>
                  </span>
                  <span role="cell" className="row-span-1 text-right @[40rem]:order-5 @[40rem]:w-32">
                    {diffPill(diff)}
                  </span>
                  <span role="cell" className="col-span-2 text-xs text-muted-foreground @[40rem]:order-3 @[40rem]:col-span-1 @[40rem]:text-sm">
                    {s.day_summary ? (
                      <>
                        {/* Khung rộng đã có tên cột "Cả ngày" — chỉ ghi nhãn khi xếp chồng. */}
                        <span className="@[40rem]:hidden">{vi ? "Cả ngày" : "Full day"}: </span>
                        {formatCurrency(s.day_summary.totalRevenue)} · {s.day_summary.totalOrders} {vi ? "đơn" : "orders"}
                      </>
                    ) : (
                      "—"
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
