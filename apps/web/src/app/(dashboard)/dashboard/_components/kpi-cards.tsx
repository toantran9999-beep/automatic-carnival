"use client";

import { useState, type ElementType, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChartNoAxesColumn, ReceiptText, ShoppingBag, Grid3X3, TrendingUp, TrendingDown } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import type { Overview } from "@/hooks/use-dashboard";
import { OpenTablesDialog } from "./open-tables-dialog";
import { OpenTakeawayDialog } from "./open-takeaway-dialog";

/** Viên nhãn nhỏ dưới con số. Có chữ đi kèm, không dựa vào màu một mình. */
export function Pill({ tone, children }: { tone: "ok" | "bad" | "warn" | "mute"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums",
        tone === "ok" && "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
        tone === "bad" && "bg-destructive/15 text-destructive",
        tone === "warn" && "bg-amber-500/20 text-amber-900 dark:text-amber-200",
        tone === "mute" && "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

function Tile({
  icon: Icon,
  iconClass,
  label,
  value,
  sub,
  onClick,
}: {
  icon: ElementType;
  iconClass: string;
  label: string;
  value: string;
  sub: ReactNode;
  onClick: () => void;
}) {
  // Cả thẻ là <button> thật: bấm được bằng bàn phím, trình đọc màn hình đọc ra là nút.
  return (
    <button
      type="button"
      onClick={onClick}
      // @container: icon và cỡ số đo theo BỀ NGANG THẺ, không theo màn hình. Màn 1024
      // có thanh bên → 4 thẻ chỉ còn ~185px; theo `sm:` thì icon vẫn hiện và số
      // doanh thu bị cắt thành "9.055.00" (đã dính khi thử).
      className="@container flex min-w-0 items-start gap-3 rounded-2xl border border-border bg-card p-3.5 text-left shadow-sm transition-colors hover:border-accent-text/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
    >
      <span className={cn("hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl @[15rem]:flex", iconClass)}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-xs font-semibold text-muted-foreground sm:text-sm">{label}</span>
        <span className="whitespace-nowrap text-lg font-extrabold leading-tight tabular-nums @[9rem]:text-xl @[15rem]:text-2xl">{value}</span>
        {/* Cho xuống dòng, KHÔNG truncate: điện thoại 2 cột thẻ chỉ ~150px, cắt cụt là
            nuốt luôn con số ở cuối câu. */}
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-snug text-muted-foreground">
          {sub}
        </span>
      </span>
    </button>
  );
}

function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-muted", className)} />;
}

export function KpiCards({ data, isLoading }: { data?: Overview; isLoading: boolean }) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const router = useRouter();
  const [tablesOpen, setTablesOpen] = useState(false);
  const [takeawayOpen, setTakeawayOpen] = useState(false);

  if (isLoading || !data) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-2 rounded-2xl border border-border bg-card p-4">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-7 w-28" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>
    );
  }

  const { today, deltas } = data;
  // Máy chủ cũ (trước 16/12/2026) chưa có số cùng giờ → deltas là so với cả ngày,
  // nhãn phải nói đúng cái đang so.
  const sameTime = data.yesterdaySameTime;

  const delta = (pct: number | null, base?: number, money = false) =>
    pct === null || pct === undefined ? (
      <span>{vi ? "Hôm qua chưa có số cùng giờ" : "No data for yesterday yet"}</span>
    ) : (
      <>
        <Pill tone={pct < 0 ? "bad" : "ok"}>
          {pct < 0 ? <TrendingDown className="h-3.5 w-3.5" aria-hidden /> : <TrendingUp className="h-3.5 w-3.5" aria-hidden />}
          {pct > 0 ? "+" : ""}
          {pct.toLocaleString(vi ? "vi-VN" : "en-US", { maximumFractionDigits: 1 })}%
        </Pill>
        <span>
          {sameTime
            ? vi ? "so với hôm qua cùng giờ" : "vs yesterday same time"
            : vi ? "so với hôm qua" : "vs yesterday"}
          {base !== undefined && ` (${money ? formatCurrency(base) : base})`}
        </span>
      </>
    );

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          icon={ChartNoAxesColumn}
          iconClass="bg-primary/12 text-accent-text"
          label={vi ? "Doanh thu hôm nay" : "Revenue today"}
          value={formatCurrency(today.revenue)}
          sub={delta(deltas.revenuePct, sameTime?.revenue, true)}
          onClick={() => router.push("/reports")}
        />
        <Tile
          icon={ReceiptText}
          iconClass="bg-sky-500/15 text-sky-700 dark:text-sky-300"
          label={vi ? "Đơn hoàn tất" : "Completed orders"}
          value={today.orders.toLocaleString(vi ? "vi-VN" : "en-US")}
          sub={
            <>
              {delta(deltas.ordersPct, sameTime?.orders)}
              <span className="basis-full">
                {vi ? "TB/đơn" : "Avg"} {formatCurrency(today.averageOrderValue)}
              </span>
            </>
          }
          onClick={() => router.push("/orders")}
        />
        <Tile
          icon={ShoppingBag}
          iconClass="bg-amber-500/15 text-amber-800 dark:text-amber-300"
          label={vi ? "Mang về đang mở" : "Open takeaway"}
          value={String(today.openTakeawayOrders)}
          // Gồm cả đơn từ hôm trước chưa thu. KHÔNG chồng với tiền ở thẻ bàn bên cạnh.
          sub={
            today.openTakeawayOrders > 0 ? (
              <Pill tone="warn">
                {vi ? "Chờ thu" : "To collect"} {formatCurrency(today.openTakeawayRevenue)}
              </Pill>
            ) : (
              <span>{vi ? "Không có đơn chờ" : "None waiting"}</span>
            )
          }
          onClick={() => setTakeawayOpen(true)}
        />
        <Tile
          icon={Grid3X3}
          iconClass="bg-rose-500/15 text-rose-700 dark:text-rose-300"
          label={vi ? "Bàn đang dùng" : "Tables in use"}
          value={`${today.occupiedTables}/${today.totalTables}`}
          // Tiền đang treo ở bàn còn khách — CHƯA thu, không phải doanh thu.
          sub={
            today.openTablesRevenue > 0 ? (
              <Pill tone="warn">
                {vi ? "Chờ thu" : "To collect"} {formatCurrency(today.openTablesRevenue)}
              </Pill>
            ) : (
              <span>{vi ? "Không bàn nào chờ thu" : "Nothing to collect"}</span>
            )
          }
          onClick={() => setTablesOpen(true)}
        />
      </div>

      <OpenTablesDialog open={tablesOpen} onOpenChange={setTablesOpen} />
      <OpenTakeawayDialog open={takeawayOpen} onOpenChange={setTakeawayOpen} />
    </>
  );
}
