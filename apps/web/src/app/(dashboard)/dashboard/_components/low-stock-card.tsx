"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronRight } from "lucide-react";
import { buttonVariants } from "@restai/ui/components/button";
import { cn, formatQty } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import { useInventoryAlerts } from "@/hooks/use-inventory";

interface AlertItem {
  id: string;
  name: string;
  unit: string;
  current_stock: number | string;
  min_stock: number | string;
}

/** Mặt hàng dưới mức tối thiểu (máy chủ lọc sẵn ở /inventory/alerts). Âm kho ghi rõ "Âm". */
export function LowStockCard() {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const { data, isLoading } = useInventoryAlerts();
  const items: AlertItem[] = Array.isArray(data) ? data : [];

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <header className="mb-2 flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden />
        <h2 className="text-base font-bold">{t("dashboard.lowStock")}</h2>
        <Link href="/inventory?loc=can-xem" className={cn(buttonVariants({ variant: "ghost" }), "ml-auto")}>
          {items.length > 0 ? `${items.length} ${vi ? "mục" : "items"}` : t("dashboard.viewInventory")}
          <ChevronRight className="ml-1 h-4 w-4" aria-hidden />
        </Link>
      </header>
      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-5 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4" aria-hidden />
          {t("dashboard.stockOk")}
        </p>
      ) : (
        <ul className="space-y-2">
          {items.slice(0, 6).map((it) => {
            const cur = Number(it.current_stock);
            const negative = cur < 0;
            return (
              <li key={it.id} className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 flex-1 break-words">{it.name}</span>
                <span
                  className={cn(
                    "shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                    negative
                      ? "bg-destructive/15 text-destructive"
                      : "bg-amber-500/15 text-amber-800 dark:text-amber-300",
                  )}
                >
                  {negative && (vi ? "Âm " : "Neg ")}
                  {formatQty(Math.abs(cur))}/{formatQty(Number(it.min_stock))} {it.unit}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
