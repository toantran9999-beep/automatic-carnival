"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import { useInventoryAlerts } from "@/hooks/use-inventory";

/**
 * Dải "Cần kiểm tra" — 3 việc chưa xong mà quản lý nên ngó, mỗi việc bấm đi thẳng
 * tới chỗ xử lý. Số 0 thì xám, có việc thì đỏ/vàng (kèm chữ, không chỉ màu).
 *
 * ⚠️ "Phiếu CHƯA IN" đếm theo BÀN, cùng định nghĩa với nút lọc CHƯA IN ở Bàn ăn
 * (máy chủ tính trong /reports/overview) — hai chỗ phải ra cùng một số.
 */
export function AttentionStrip({
  unprinted,
  openOrders,
  isLoading,
}: {
  /** undefined = máy chủ cũ chưa có phép đếm này → ẩn mục, không hiện số 0 giả. */
  unprinted?: number;
  openOrders?: number;
  isLoading: boolean;
}) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const alerts = useInventoryAlerts();
  const low = Array.isArray(alerts.data) ? alerts.data.length : undefined;

  const items: { key: string; n?: number; tone: "bad" | "warn"; label: string; href: string }[] = [
    ...(unprinted !== undefined
      ? [{ key: "unprinted", n: unprinted, tone: "bad" as const, label: vi ? "Bàn có phiếu CHƯA IN" : "Tables with unprinted tickets", href: "/tables" }]
      : []),
    { key: "open", n: openOrders, tone: "warn", label: vi ? "Đơn đang mở" : "Open orders", href: "/orders" },
    { key: "low", n: low, tone: "bad", label: vi ? "Tồn thấp / âm kho" : "Low / negative stock", href: "/inventory?loc=can-xem" },
  ];

  return (
    <div
      role="group"
      aria-label={vi ? "Cần kiểm tra" : "Needs attention"}
      className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-2 pl-4 shadow-sm"
    >
      <span className="mr-1 text-sm font-bold">{vi ? "Cần kiểm tra" : "Needs attention"}</span>
      {items.map((it) => {
        const active = (it.n ?? 0) > 0;
        return (
          <Link
            key={it.key}
            href={it.href}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className={cn(
                "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums",
                !active && "bg-muted text-muted-foreground",
                active && it.tone === "bad" && "bg-destructive text-destructive-foreground",
                active && it.tone === "warn" && "bg-amber-500/25 text-amber-900 dark:text-amber-200",
              )}
            >
              {isLoading || it.n === undefined ? "…" : it.n}
            </span>
            {it.label}
            <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
          </Link>
        );
      })}
    </div>
  );
}
