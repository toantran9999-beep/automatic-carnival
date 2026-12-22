"use client";

import { AlertTriangle, History, PackageMinus, PackagePlus, Pencil, X } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { useInventoryMovements } from "@/hooks/use-inventory";
import { cn, formatCurrency } from "@/lib/utils";
import {
  SignedQty,
  StockPill,
  exactQty,
  movementNote,
  movementText,
  movementTime,
  num,
  stockState,
} from "./stock-shared";

/** Máy chủ trả tối đa ngần này dòng biến động mỗi lần hỏi. */
export const MOVEMENT_LIMIT = 50;

/**
 * Chi tiết một nguyên liệu: tồn, mức tối thiểu, giá vốn, biến động gần đây.
 * Chỉ để XEM — tồn chỉ đổi qua phiếu nhập / xuất / kiểm kê, không sửa thẳng ở đây.
 */
export function ItemPanel({
  item,
  vi,
  onClose,
  onEdit,
  onReceive,
  onIssue,
  onHistory,
}: {
  item: any;
  vi: boolean;
  onClose: () => void;
  onEdit: () => void;
  onReceive: () => void;
  onIssue: () => void;
  onHistory: () => void;
}) {
  const { data, isLoading, error, refetch } = useInventoryMovements(item.id);
  const movements: any[] = (data as any[]) ?? [];
  const s = stockState(item);
  const tracked = s !== "none";
  const lastPurchase = movements.find((m) => m.type === "purchase");
  // Đủ 50 dòng nghĩa là còn dòng cũ hơn chưa thấy — đừng kết luận "chưa từng nhập".
  const truncated = movements.length >= MOVEMENT_LIMIT;

  const row = (label: string, value: React.ReactNode) => (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-semibold tabular-nums">{value}</span>
    </div>
  );

  return (
    <>
      <div className="flex items-start gap-1 border-b border-border p-3 pl-4">
        <div className="min-w-0 flex-1 py-1">
          <h2 className="font-bold leading-snug">{item.name}</h2>
          <p className="text-xs text-muted-foreground">
            {item.category_name || (vi ? "Chưa phân nhóm" : "Uncategorised")}
            {(item.barcode || item.internal_code) && (
              <span className="font-mono"> · {item.barcode || item.internal_code}</span>
            )}
          </p>
        </div>
        <Button variant="ghost" size="icon" className="h-11 w-11" onClick={onEdit} aria-label={vi ? "Sửa nguyên liệu" : "Edit"}>
          <Pencil className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-11 w-11" onClick={onClose} aria-label={vi ? "Đóng chi tiết" : "Close"}>
          <X className="h-5 w-5" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={cn("text-2xl font-bold tabular-nums", tracked && num(item.current_stock) < 0 && "text-destructive")}
            >
              {tracked ? exactQty(item.current_stock, vi) : "—"}{" "}
              {tracked && <span className="text-base font-medium text-muted-foreground">{item.unit}</span>}
            </span>
            <StockPill state={s} vi={vi} />
          </div>
          {tracked && row(vi ? "Mức tối thiểu" : "Minimum", `${exactQty(item.min_stock, vi)} ${item.unit}`)}
          {row(vi ? "Giá vốn" : "Cost", `${formatCurrency(item.cost_per_unit ?? 0)} / ${item.unit}`)}
          {num(item.pack_size ?? 1) !== 1 &&
            row(vi ? "Một lần quét" : "Per scan", `${item.pack_label ? `${item.pack_label} = ` : ""}${exactQty(item.pack_size, vi)} ${item.unit}`)}
        </div>

        {!tracked && (
          <p className="rounded-xl bg-muted/60 p-3 text-sm text-muted-foreground">
            {vi
              ? "Mục này không theo dõi tồn: bán vẫn tính giá vốn, nhưng số tồn đứng yên."
              : "Not tracked: cost is still counted, stock is not deducted."}
          </p>
        )}

        {s === "neg" && (
          <div className="flex gap-2.5 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
            <div className="space-y-1">
              <p className="font-semibold text-destructive">
                {vi ? "Đã trừ nhiều hơn số đã nhập" : "More deducted than received"}
              </p>
              <p>
                {vi
                  ? "Thường do quên ghi phiếu nhập, hoặc công thức ghi khác đơn vị với kho. Xem biến động bên dưới coi món nào trừ, rồi đếm lại hàng thật."
                  : "Usually a missing receipt, or a recipe using a different unit. Check the movements below, then count the stock."}
              </p>
              {!isLoading && !error && !lastPurchase && (
                <p className="font-medium">
                  {truncated
                    ? vi
                      ? `${MOVEMENT_LIMIT} lần gần nhất không có lần nhập nào — không đủ dữ liệu để lần ra chỗ sai, cần kiểm kê.`
                      : `No receipt in the last ${MOVEMENT_LIMIT} movements — a stock count is needed.`
                    : vi
                      ? "Chưa có phiếu nhập nào được ghi — cần nhập bù hoặc kiểm kê."
                      : "No receipt has ever been recorded."}
                </p>
              )}
            </div>
          </div>
        )}

        <div>
          <h3 className="mb-1 text-sm font-semibold">{vi ? "Biến động gần đây" : "Recent movements"}</h3>
          {isLoading ? (
            <div className="space-y-2 py-1">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 text-sm text-destructive">
              <span className="min-w-0 flex-1">{vi ? "Không tải được biến động." : "Could not load movements."}</span>
              <Button variant="outline" onClick={() => refetch()}>{vi ? "Thử lại" : "Retry"}</Button>
            </div>
          ) : movements.length === 0 ? (
            <p className="text-sm text-muted-foreground">{vi ? "Chưa có biến động nào." : "No movements yet."}</p>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {movements.slice(0, 8).map((m) => (
                  <li key={m.id} className="flex items-start gap-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{movementText(m.type, vi)}</p>
                      <p className="break-words text-xs text-muted-foreground">
                        <span className="tabular-nums">{movementTime(m.created_at, vi)}</span>
                        {movementNote(m, vi) && ` · ${movementNote(m, vi)}`}
                      </p>
                    </div>
                    <SignedQty mov={m} unit={item.unit} vi={vi} />
                  </li>
                ))}
              </ul>
              <Button variant="outline" className="mt-2 w-full" onClick={onHistory}>
                <History className="h-4 w-4" />
                {vi ? "Xem trong tab Biến động" : "Open in Movements"}
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-border p-3">
        <Button variant="outline" onClick={onReceive}>
          <PackagePlus className="h-4 w-4" />
          {vi ? "Nhập" : "Receive"}
        </Button>
        <Button variant="outline" onClick={onIssue}>
          <PackageMinus className="h-4 w-4" />
          {vi ? "Xuất" : "Issue"}
        </Button>
      </div>
    </>
  );
}
