"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";

/*
 * Mảnh giao diện dùng chung cho các trang XEM SỐ (Bảng điều khiển, Báo cáo).
 * Sửa ở đây là hai trang đổi cùng lúc — đừng chép riêng một bản vào từng trang.
 */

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

/** Tiền gọn cho trục biểu đồ: 1.250.000đ → "1,25tr", 85.000đ → "85k". Nhận XU. */
export function compactMoney(cents: number, vi: boolean): string {
  const dong = Math.round((cents || 0) / 100);
  const f = (n: number, d: number) => n.toLocaleString(vi ? "vi-VN" : "en-US", { maximumFractionDigits: d });
  if (Math.abs(dong) >= 1_000_000) return `${f(dong / 1_000_000, 2)}${vi ? "tr" : "M"}`;
  if (Math.abs(dong) >= 1_000) return `${f(dong / 1_000, 0)}k`;
  return f(dong, 0);
}

/** Khung chung cho thẻ biểu đồ: tiêu đề + ghi chú nhỏ bên phải + vùng vẽ cao cố định. */
export function ChartCard({
  title,
  note,
  isLoading,
  empty,
  emptyText,
  footer,
  children,
}: {
  title: string;
  note?: ReactNode;
  isLoading: boolean;
  empty: boolean;
  /** Chữ khi không có số. Mặc định "Chưa có dữ liệu". */
  emptyText?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section className="flex h-full min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-sm">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-bold">{title}</h2>
        {note && <span className="ml-auto text-xs text-muted-foreground">{note}</span>}
      </header>
      {/* flex-1 + min-h: đứng cạnh thẻ cao hơn (thanh toán) thì biểu đồ giãn theo, không để trống đáy. */}
      <div className="min-h-[240px] min-w-0 flex-1">
        {isLoading ? (
          <div className="h-full w-full animate-pulse rounded-xl bg-muted" />
        ) : empty ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
            {emptyText ?? t("dashboard.noData")}
          </div>
        ) : (
          children
        )}
      </div>
      {footer && !isLoading && !empty && <div className="mt-3">{footer}</div>}
    </section>
  );
}

export function ChartTooltipBox({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="rounded-xl border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      <p className="text-xs font-semibold text-muted-foreground">{title}</p>
      {lines.map((l, i) => (
        <p key={i} className={i === 0 ? "font-bold tabular-nums" : "text-xs tabular-nums text-muted-foreground"}>
          {l}
        </p>
      ))}
    </div>
  );
}

/** Dòng tự đối chiếu dưới biểu đồ: ✓ khớp (xanh) / ≠ lệch (đỏ). */
export function CheckLine({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <p
      className={
        ok
          ? "flex items-start gap-1.5 text-xs text-emerald-700 dark:text-emerald-400"
          : "flex items-start gap-1.5 text-xs font-semibold text-destructive"
      }
    >
      <span aria-hidden className="font-bold">{ok ? "✓" : "≠"}</span>
      <span>{children}</span>
    </p>
  );
}
