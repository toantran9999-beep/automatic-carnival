"use client";

import { useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useNow } from "@/hooks/use-now";
import { useEndSession, useSessions, useTables } from "@/hooks/use-tables";
import { canTouchLiveOps } from "@/lib/roles";
import { cn, formatCurrency, formatDate, formatElapsed } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";

type Filter = "active" | "completed" | "all";

/**
 * Phiên bàn: mỗi lần mở bàn là một phiên. Máy chủ trả 50 phiên gần nhất của chi nhánh.
 *
 * ⚠️ "Kết thúc" KHÁC Tính tiền và Hủy bàn: bàn về trống ngay còn đơn thì để lửng, không
 * tính tiền cũng không huỷ. Chỉ dùng khi bàn bị kẹt, nên phải hỏi lại và nói rõ số tiền.
 */
export function TableSessions() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const role = useAuthStore((s) => s.user?.role);
  const canEnd = canTouchLiveOps(role);
  const [filter, setFilter] = useState<Filter>("active");
  const [ending, setEnding] = useState<any | null>(null);
  const sessionsQ = useSessions(filter === "all" ? undefined : filter);
  const endSession = useEndSession();
  // Chỉ hỏi danh sách bàn khi đang mở hộp xác nhận: đây là truy vấn nặng.
  const tablesQ = useTables(undefined, { enabled: !!ending });
  const now = useNow();

  const sessions: any[] = (sessionsQ.data as any[]) ?? [];
  const hardError = !!sessionsQ.error && !sessionsQ.data;
  const openTotal: number =
    ((tablesQ.data as any)?.tables ?? []).find((tb: any) => tb.activeSession?.id === ending?.id)?.activeSession
      ?.total ?? 0;

  const filters: Array<{ key: Filter; label: string }> = [
    { key: "active", label: vi ? "Đang mở" : "Open" },
    { key: "completed", label: vi ? "Đã đóng" : "Closed" },
    { key: "all", label: vi ? "Tất cả" : "All" },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label={vi ? "Lọc phiên" : "Filter"}>
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "h-11 rounded-full border px-4 text-sm font-semibold transition-colors",
              filter === f.key
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-muted",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {sessionsQ.error && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-destructive">
            {hardError
              ? `${vi ? "Không tải được phiên bàn" : "Could not load sessions"}: ${(sessionsQ.error as Error).message}`
              : vi ? "Không làm mới được, đang hiện danh sách cũ." : "Couldn't refresh, showing the older list."}
          </p>
          <Button variant="outline" onClick={() => sessionsQ.refetch()}>
            <RefreshCw className="h-4 w-4" />
            {vi ? "Thử lại" : "Retry"}
          </Button>
        </div>
      )}

      {sessionsQ.isLoading ? (
        <div className="h-48 animate-pulse rounded-2xl bg-muted" />
      ) : (
        !hardError && (
          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            {sessions.length === 0 ? (
              <p className="px-4 py-12 text-center text-sm text-muted-foreground">
                {filter === "active"
                  ? vi ? "Không có bàn nào đang mở." : "No open tables."
                  : vi ? "Chưa có phiên nào." : "No sessions yet."}
              </p>
            ) : (
              sessions.map((s) => (
                <SessionLine
                  key={s.id}
                  s={s}
                  now={now}
                  vi={vi}
                  onEnd={canEnd && s.status === "active" ? () => setEnding(s) : undefined}
                />
              ))
            )}
          </section>
        )
      )}
      {sessions.length >= 50 && (
        <p className="text-center text-sm text-muted-foreground">
          {vi ? "Chỉ hiện 50 phiên gần nhất." : "Showing the latest 50 sessions."}
        </p>
      )}

      {ending && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setEnding(null)}
          title={vi ? `Đóng phiên bàn ${ending.table_number}?` : `End session for table ${ending.table_number}?`}
          description={
            (openTotal > 0
              ? vi
                ? `Bàn đang có đơn ${formatCurrency(openTotal)}. `
                : `This table has ${formatCurrency(openTotal)} in orders. `
              : "") +
            (vi
              ? "Bàn sẽ về trống mà đơn trên bàn KHÔNG được tính tiền. Khách trả tiền hay hủy bàn thì làm ở màn Bàn ăn, chỗ này chỉ để gỡ bàn bị kẹt."
              : "The table is freed but its orders are NOT paid. Use the Tables screen to take payment or void; this only unsticks a table.")
          }
          confirmLabel={vi ? "Đóng phiên" : "End session"}
          cancelLabel={vi ? "Thôi, giữ bàn" : "Keep table"}
          loading={endSession.isPending}
          onConfirm={async () => {
            try {
              await endSession.mutateAsync(ending.id);
              toast.success(vi ? `Đã đóng phiên bàn ${ending.table_number}` : `Table ${ending.table_number} freed`);
              setEnding(null);
            } catch (err: any) {
              toast.error(`${vi ? "Không đóng được" : "Failed"}: ${err.message}`);
            }
          }}
        />
      )}
    </div>
  );
}

function SessionLine({ s, now, vi, onEnd }: { s: any; now: number; vi: boolean; onEnd?: () => void }) {
  const open = s.status === "active";
  // "POS Staff" là tên máy chủ tự điền khi quầy mở bàn mà không ghi tên khách.
  const name = s.customer_name && s.customer_name !== "POS Staff" ? s.customer_name : null;
  return (
    <div className="flex items-center gap-3 border-b border-border px-4 py-3 text-sm last:border-0">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {vi ? "Bàn" : "Table"} {s.table_number}
          {name && <span className="font-normal text-muted-foreground"> · {name}</span>}
        </p>
        <p className="text-muted-foreground">
          <span className={cn("font-semibold", open && "text-accent-text")}>
            {open ? (vi ? "Đang mở" : "Open") : vi ? "Đã đóng" : "Closed"}
          </span>{" "}
          <span className="tabular-nums">
            {(open || s.ended_at) && formatElapsed(s.started_at, open ? now : Date.parse(s.ended_at))}
          </span>
          {" · "}
          {vi ? "từ" : "since"} {formatDate(s.started_at)}
          {s.customer_phone && ` · ${s.customer_phone}`}
        </p>
      </div>
      {onEnd && (
        <Button variant="outline" className="h-11 shrink-0" onClick={onEnd}>
          {vi ? "Đóng phiên" : "End"}
        </Button>
      )}
    </div>
  );
}
