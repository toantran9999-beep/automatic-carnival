"use client";

import { Clock } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import { useCurrentShift } from "@/hooks/use-shifts";

/** Ca làm việc của chi nhánh: đang mở từ mấy giờ, đã bán bao nhiêu. Đóng ca làm ở máy quầy. */
export function ShiftStatusCard() {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const { data: shift, isLoading } = useCurrentShift();
  const opened = shift?.opened_at
    ? new Date(shift.opened_at).toLocaleTimeString(vi ? "vi-VN" : "en-US", { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <h2 className="mb-3 text-base font-bold">{t("dashboard.shiftStatus")}</h2>
      {isLoading ? (
        <div className="h-11 animate-pulse rounded-xl bg-muted" />
      ) : (
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
              shift ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground",
            )}
          >
            <Clock className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">{shift ? t("dashboard.shiftOpen") : t("dashboard.shiftClosed")}</p>
            {shift && (
              <p className="text-xs text-muted-foreground">
                {t("dashboard.openedAt")} {opened}
                {shift.summary && (
                  <>
                    {" · "}
                    <span className="font-semibold tabular-nums text-foreground">{formatCurrency(shift.summary.totalSales)}</span>
                  </>
                )}
              </p>
            )}
          </div>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        {vi ? "Mở / đóng ca làm ở máy quầy." : "Open and close shifts at the counter."}
      </p>
    </section>
  );
}
