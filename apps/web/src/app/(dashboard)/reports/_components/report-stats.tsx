"use client";

import type { ElementType, ReactNode } from "react";
import { CalendarDays, ChartNoAxesColumn, ReceiptText, Wallet } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";

function Tile({
  icon: Icon,
  iconClass,
  label,
  value,
  sub,
  isLoading,
}: {
  icon: ElementType;
  iconClass: string;
  label: string;
  value: string;
  sub?: ReactNode;
  isLoading: boolean;
}) {
  // Cùng khuôn với ô số ở Bảng điều khiển, nhưng KHÔNG bấm được (ở đây không có chỗ
  // nào sâu hơn để dẫn tới) — nên là <div>, không giả làm nút.
  // @container: icon và cỡ số đo theo bề ngang thẻ — màn 1024 có thanh bên, 4 thẻ
  // chỉ còn ~185px, theo `sm:` là số tiền bị cắt.
  return (
    <div className="@container flex min-w-0 items-start gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
      <span className={cn("hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl @[15rem]:flex", iconClass)}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-xs font-semibold text-muted-foreground sm:text-sm">{label}</span>
        {isLoading ? (
          <span className="h-7 w-24 animate-pulse rounded bg-muted" />
        ) : (
          <span className="whitespace-nowrap text-lg font-extrabold leading-tight tabular-nums @[9rem]:text-xl @[15rem]:text-2xl">
            {value}
          </span>
        )}
        {/* Cho xuống dòng, KHÔNG truncate: số nằm cuối câu, cắt cụt là nuốt mất số. */}
        {sub && !isLoading && <span className="text-xs leading-snug text-muted-foreground">{sub}</span>}
      </span>
    </div>
  );
}

interface ReportStatsProps {
  totalOrders: number;
  totalRevenue: number;
  avgOrder: number;
  totalTax: number;
  /** Số ngày THỰC SỰ có bán trong khoảng (cộng số ngày của từng thứ từ máy chủ). */
  sellingDays: number;
  isLoading: boolean;
  /**
   * Phần đến từ POS cũ trong khoảng đang chọn. >0 thì thẻ ghi rõ ngay dưới con số.
   *
   * ⚠️ Không có dòng này thì "Tổng doanh thu 937tr" đứng cạnh bảng thanh toán cộng
   * ra 20tr, đọc như hệ thống sai — chủ quán đã báo đúng như vậy.
   */
  legacyRevenue?: number;
  legacyOrders?: number;
}

export function ReportStats({
  totalOrders,
  totalRevenue,
  avgOrder,
  totalTax,
  sellingDays,
  isLoading,
  legacyRevenue = 0,
  legacyOrders = 0,
}: ReportStatsProps) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const num = (n: number) => n.toLocaleString(vi ? "vi-VN" : "en-US");
  const fromOldPos = (v: string) => (vi ? `gồm ${v} từ POS cũ` : `incl. ${v} from the old POS`);

  // ⚠️ Chia cho số ngày CÓ BÁN, không chia cho độ dài khoảng: "Tất cả" lùi tận
  // 2020 (máy chủ tự cắt theo dữ liệu thật), chia theo khoảng là ra số bé vô nghĩa;
  // ngày đóng cửa cũng không nên kéo trung bình xuống.
  const perDay = sellingDays > 0 ? Math.round(totalRevenue / sellingDays) : 0;

  const revenueSub = [
    legacyRevenue > 0 ? fromOldPos(formatCurrency(legacyRevenue)) : null,
    // Thuế thực tế luôn 0 ở quán — chỉ hiện khi có, khỏi chiếm một ô riêng.
    totalTax > 0 ? `${vi ? "thuế" : "tax"} ${formatCurrency(totalTax)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile
        icon={ChartNoAxesColumn}
        iconClass="bg-accent-graphic/15 text-accent-text"
        label={vi ? "Doanh thu" : "Revenue"}
        value={formatCurrency(totalRevenue)}
        sub={revenueSub || (vi ? "đơn đã hoàn tất" : "completed orders")}
        isLoading={isLoading}
      />
      <Tile
        icon={ReceiptText}
        iconClass="bg-sky-500/15 text-sky-700 dark:text-sky-300"
        label={vi ? "Đơn hoàn tất" : "Completed orders"}
        value={num(totalOrders)}
        sub={legacyOrders > 0 ? fromOldPos(`${num(legacyOrders)} ${vi ? "đơn" : "orders"}`) : undefined}
        isLoading={isLoading}
      />
      <Tile
        icon={Wallet}
        iconClass="bg-amber-500/15 text-amber-700 dark:text-amber-300"
        label={vi ? "TB mỗi đơn" : "Avg per order"}
        value={formatCurrency(avgOrder)}
        isLoading={isLoading}
      />
      <Tile
        icon={CalendarDays}
        iconClass="bg-violet-500/15 text-violet-700 dark:text-violet-300"
        label={vi ? "TB mỗi ngày bán" : "Avg per selling day"}
        value={formatCurrency(perDay)}
        sub={`${num(sellingDays)} ${vi ? "ngày có bán" : "selling days"}`}
        isLoading={isLoading}
      />
    </div>
  );
}
