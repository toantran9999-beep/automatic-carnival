"use client";

import { AlertTriangle, RefreshCw, X } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { NativeSelect } from "@restai/ui/components/select";
import { useInventoryMovements } from "@/hooks/use-inventory";
import { cn } from "@/lib/utils";
import { MOVEMENT_LIMIT } from "./item-panel";
import { SignedQty, exactQty, movementNote, movementText, movementTime, stockState } from "./stock-shared";

/**
 * Tab Biến động. Lọc theo nguyên liệu do MÁY CHỦ làm (`?itemId=`): cả kho chỉ trả 50
 * dòng mới nhất, mà quán bán ~170 đơn/ngày thì 50 dòng đó chỉ là vài phút vừa rồi.
 */
export function MovementsTab({
  items,
  itemId,
  onItem,
  vi,
}: {
  items: any[];
  itemId: string;
  onItem: (id: string) => void;
  vi: boolean;
}) {
  const { data, isLoading, error, refetch, isFetching } = useInventoryMovements(itemId || undefined);
  const rows: any[] = (data as any[]) ?? [];
  const byId = new Map(items.map((it) => [it.id, it]));
  const item = itemId ? byId.get(itemId) : undefined;
  const cols = "@[44rem]:grid-cols-[6.5rem_minmax(0,1fr)_7.5rem_minmax(0,1.5fr)_8rem]";

  return (
    <div className="space-y-3">
      <section className="@container rounded-2xl border border-border bg-card p-3 shadow-sm">
        <div className="flex items-center gap-2">
          <NativeSelect
            aria-label={vi ? "Nguyên liệu" : "Ingredient"}
            className="h-11 min-w-0 flex-1 @[36rem]:max-w-md"
            value={itemId}
            onChange={(e) => onItem(e.target.value)}
          >
            <option value="">{vi ? "Mọi nguyên liệu" : "All ingredients"}</option>
            {items.map((it) => (
              <option key={it.id} value={it.id}>{it.name}</option>
            ))}
          </NativeSelect>
          {itemId && (
            <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" onClick={() => onItem("")} aria-label={vi ? "Xem mọi nguyên liệu" : "Show all"}>
              <X className="h-4 w-4" />
            </Button>
          )}
          <Button variant="outline" size="icon" className="ml-auto h-11 w-11 shrink-0" onClick={() => refetch()} disabled={isFetching} aria-label={vi ? "Làm mới" : "Refresh"}>
            <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
          </Button>
        </div>
      </section>

      {!isLoading && !error && (
        <p className="text-sm text-muted-foreground">
          <b className="tabular-nums text-foreground">{rows.length}</b> {vi ? "dòng" : "rows"}
          {rows.length >= MOVEMENT_LIMIT && (vi ? " gần nhất (chỉ hiện tới đây)" : " (most recent only)")}
          {item && stockState(item) !== "none" && (
            <>
              {" · "}
              {vi ? "tồn hiện tại" : "on hand"}{" "}
              <b className="tabular-nums text-foreground">
                {exactQty(item.current_stock, vi)} {item.unit}
              </b>
            </>
          )}
          {!itemId && rows.length >= MOVEMENT_LIMIT && (vi ? " — chọn một nguyên liệu để xem xa hơn." : " — pick an ingredient to see further back.")}
        </p>
      )}

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-destructive">
            {vi ? "Không tải được biến động" : "Could not load movements"}: {(error as Error).message}
          </p>
          <Button variant="outline" onClick={() => refetch()}>{vi ? "Thử lại" : "Retry"}</Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {vi ? "Chưa có biến động kho nào." : "No stock movements."}
        </div>
      ) : (
        <div className="@container overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className={cn("hidden gap-3 border-b border-border bg-muted/40 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground @[44rem]:grid", cols)}>
            <span>{vi ? "Thời gian" : "Time"}</span>
            <span>{vi ? "Nguyên liệu" : "Ingredient"}</span>
            <span>{vi ? "Loại" : "Kind"}</span>
            <span>{vi ? "Món / lý do" : "Item / reason"}</span>
            <span className="text-right">{vi ? "Số lượng" : "Qty"}</span>
          </div>
          {rows.map((m) => (
            <div
              key={m.id}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-0.5 border-b border-border px-3 py-2 text-sm last:border-0 @[44rem]:items-center",
                cols,
              )}
            >
              <span className="order-3 text-xs tabular-nums text-muted-foreground @[44rem]:order-none @[44rem]:text-sm">
                {movementTime(m.created_at, vi)}
              </span>
              <span className="order-1 min-w-0 break-words font-semibold @[44rem]:order-none">{m.item_name || "—"}</span>
              <span className="order-4 text-right text-xs text-muted-foreground @[44rem]:order-none @[44rem]:text-left @[44rem]:text-sm @[44rem]:text-foreground">
                {movementText(m.type, vi)}
              </span>
              <span className="order-5 col-span-2 min-w-0 break-words text-xs text-muted-foreground @[44rem]:order-none @[44rem]:col-span-1 @[44rem]:text-sm">
                {movementNote(m, vi)}
              </span>
              <span className="order-2 text-right @[44rem]:order-none">
                <SignedQty mov={m} unit={byId.get(m.item_id)?.unit} vi={vi} />
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
