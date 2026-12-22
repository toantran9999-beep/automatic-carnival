"use client";

import { AlertTriangle, LogIn, LogOut, RefreshCw } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { useNow } from "@/hooks/use-now";
import { formatDate, formatElapsed } from "@/lib/utils";

/**
 * Chấm công trên máy (`shifts` trong DB) — KHÁC ca bán hàng (`register_shifts`, mở/đóng
 * két ở màn Bàn ăn). Máy chủ trả 50 lượt gần nhất của chi nhánh đang xem.
 */
export function ClockList({
  shifts,
  isLoading,
  error,
  onRetry,
  currentUserId,
  onStart,
  onEnd,
  busy,
  vi,
}: {
  shifts: any[];
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  currentUserId?: string;
  onStart: () => void;
  onEnd: (id: string) => void;
  busy: boolean;
  vi: boolean;
}) {
  const now = useNow();
  if (isLoading) return <div className="h-48 animate-pulse rounded-2xl bg-muted" />;
  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
        <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
        <p className="min-w-0 flex-1 text-sm text-destructive">
          {vi ? "Không tải được chấm công" : "Could not load the time log"}: {(error as Error).message}
        </p>
        <Button variant="outline" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" />
          {vi ? "Thử lại" : "Retry"}
        </Button>
      </div>
    );
  }

  const active = shifts.filter((s) => !s.end_time);
  const done = shifts.filter((s) => s.end_time);
  const mine = active.find((s) => s.user_id === currentUserId);

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">
              {vi ? "Đang làm" : "Clocked in"} <span className="tabular-nums text-muted-foreground">{active.length}</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              {vi
                ? "Chấm công của người đang đăng nhập. Khác với ca bán hàng mở ở màn Bàn ăn."
                : "Personal time log. Not the cash register shift."}
            </p>
          </div>
          {mine ? (
            <Button variant="outline" className="h-11" onClick={() => onEnd(mine.id)} disabled={busy}>
              <LogOut className="h-4 w-4" />
              {vi ? "Chấm ra" : "Clock out"}
            </Button>
          ) : (
            <Button variant="outline" className="h-11" onClick={onStart} disabled={busy}>
              <LogIn className="h-4 w-4" />
              {vi ? "Chấm vào" : "Clock in"}
            </Button>
          )}
        </header>
        {active.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {vi ? "Chưa ai chấm vào." : "Nobody is clocked in."}
          </p>
        ) : (
          active.map((s) => (
            <Row key={s.id} name={s.user_name} from={s.start_time} right={formatElapsed(s.start_time, now)} vi={vi} />
          ))
        )}
      </section>

      {done.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <header className="border-b border-border px-4 py-3">
            <h2 className="font-semibold">{vi ? "Đã chấm ra gần đây" : "Recent"}</h2>
          </header>
          {done.map((s) => (
            <Row
              key={s.id}
              name={s.user_name}
              from={s.start_time}
              to={s.end_time}
              right={formatElapsed(s.start_time, Date.parse(s.end_time))}
              vi={vi}
            />
          ))}
        </section>
      )}
    </div>
  );
}

function Row({ name, from, to, right, vi }: { name: string; from: string; to?: string; right: string; vi: boolean }) {
  return (
    <div className="flex items-center gap-3 border-b border-border px-4 py-2.5 text-sm last:border-0">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{name}</p>
        <p className="text-muted-foreground">
          {vi ? "Vào" : "In"} {formatDate(from)}
          {to && ` · ${vi ? "Ra" : "Out"} ${formatDate(to)}`}
        </p>
      </div>
      <span className="shrink-0 font-semibold tabular-nums">{right}</span>
    </div>
  );
}
