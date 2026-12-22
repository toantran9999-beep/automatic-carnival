"use client";

import { useCallback, useState } from "react";
import { ArrowRight, Plus, ScanLine, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import { Input } from "@restai/ui/components/input";
import { Label } from "@restai/ui/components/label";
import { NativeSelect } from "@restai/ui/components/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@restai/ui/components/dialog";
import { BarcodeScannerDialog } from "@/components/barcode-scanner";
import { useLookupByCode, useUpdateInventoryItem } from "@/hooks/use-inventory";
import { cn, formatCurrency } from "@/lib/utils";
import { ItemPicker } from "./item-picker";
import { addToCart, exactQty, num, stockState, type CartLine } from "./stock-shared";

/** Xu của một đơn vị — đúng phép đổi lúc gửi phiếu, để số xem trước khớp số ghi sổ. */
export const costToXu = (dongText: string | undefined): number | null =>
  dongText ? Math.round(parseFloat(dongText) * 100) : null;

/**
 * Khung giỏ dùng chung cho Nhập và Xuất: quét / gõ tên → thêm dòng → sửa số → lưu.
 *
 * Quét mã chưa gắn cho nguyên liệu nào thì mở luôn hộp "Gắn mã" — bắt người đứng quầy
 * thoát ra trang khác để gắn rồi quay lại quét tiếp là chỗ quy trình bị bỏ giữa chừng.
 *
 * `direction` chỉ để hiện "tồn sau phiếu"; con số thật do máy chủ cộng/trừ.
 */
export function StockCart({
  items,
  lines,
  setLines,
  showCost,
  direction,
  lineError,
  vi,
  children,
}: {
  items: any[];
  lines: CartLine[];
  setLines: (updater: (prev: CartLine[]) => CartLine[]) => void;
  showCost?: boolean;
  direction: 1 | -1;
  /** Lý do dòng này chưa lưu được, hoặc null. */
  lineError: (line: CartLine) => string | null;
  vi: boolean;
  /** Phần riêng của từng tab (lý do, nút lưu…). */
  children?: React.ReactNode;
}) {
  const lookup = useLookupByCode();
  const updateItem = useUpdateInventoryItem();

  const [scanOpen, setScanOpen] = useState(false);
  /** Mã vừa quét nhưng chưa gắn cho nguyên liệu nào. */
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [assignTo, setAssignTo] = useState("");

  const addLine = useCallback((item: any) => setLines((prev) => addToCart(prev, item)), [setLines]);

  const handleScan = useCallback(
    async (code: string) => {
      try {
        const item: any = await lookup.mutateAsync(code);
        addLine(item);
        toast.success(item.name);
      } catch {
        setPendingCode(code);
        setScanOpen(false);
      }
    },
    [lookup, addLine],
  );

  const closeAssign = () => {
    setPendingCode(null);
    setAssignTo("");
  };

  async function assignCode() {
    if (!pendingCode || !assignTo) return;
    try {
      const updated = await updateItem.mutateAsync({ id: assignTo, barcode: pendingCode });
      addLine(updated);
      toast.success(vi ? "Đã gắn mã" : "Code assigned");
      closeAssign();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const patch = (itemId: string, next: Partial<CartLine>) =>
    setLines((prev) => prev.map((l) => (l.itemId === itemId ? { ...l, ...next } : l)));

  return (
    <div className="grid grid-cols-1 items-start gap-4 @[60rem]:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-3">
        <section className="space-y-2 rounded-2xl border border-border bg-card p-3 shadow-sm">
          <Button className="w-full" onClick={() => setScanOpen(true)}>
            <ScanLine className="h-4 w-4" />
            {vi ? "Quét mã" : "Scan"}
          </Button>
          <ItemPicker items={items} onPick={addLine} vi={vi} />
        </section>

        {lines.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
            {vi ? "Chưa có dòng nào — quét mã hoặc gõ tên nguyên liệu ở trên." : "Nothing yet — scan or type a name above."}
          </div>
        ) : (
          <ul className="@container divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            {lines.map((line) => {
              const item = items.find((i) => i.id === line.itemId);
              const tracked = !!item && stockState(item) !== "none";
              const after = num(item?.current_stock) + direction * num(line.quantity);
              const pack = num(item?.pack_size ?? 1);
              const xu = showCost ? costToXu(line.unitCost) : null;
              const err = lineError(line);
              return (
                <li key={line.itemId} className="space-y-2 p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{line.name}</p>
                      <p className="flex flex-wrap items-center gap-x-1 text-xs tabular-nums text-muted-foreground">
                        {tracked ? (
                          <>
                            {vi ? "Tồn" : "Stock"} {exactQty(item.current_stock, vi)}
                            <ArrowRight className="h-3 w-3" aria-hidden />
                            <b className={after < 0 ? "text-destructive" : "text-foreground"}>
                              {exactQty(after, vi)} {line.unit}
                            </b>
                            {after < 0 && <span className="text-destructive">({vi ? "âm kho" : "negative"})</span>}
                          </>
                        ) : (
                          vi ? "Không theo dõi tồn" : "Not tracked"
                        )}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="-mr-1 -mt-1 h-11 w-11 shrink-0"
                      aria-label={(vi ? "Bỏ dòng " : "Remove ") + line.name}
                      onClick={() => setLines((prev) => prev.filter((l) => l.itemId !== line.itemId))}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="w-32 text-xs text-muted-foreground">
                      {vi ? "Số lượng" : "Qty"} ({line.unit})
                      <Input
                        className="mt-1 text-foreground"
                        type="number"
                        // Nhập hàng và kiểm kê luôn là số nguyên (12 hũ, 1000 g). step chỉ
                        // điều khiển nút tăng/giảm — gõ tay số lẻ vẫn được nếu thật sự cần.
                        step="1"
                        // "text" chứ không "numeric": bàn phím số của nhiều máy Android
                        // không có dấu trừ, mà kiểm kê thiếu thì phải gõ được số âm.
                        inputMode={direction === 1 && !showCost ? "text" : "decimal"}
                        aria-invalid={!!err}
                        value={line.quantity}
                        onChange={(e) => patch(line.itemId, { quantity: e.target.value })}
                      />
                    </label>
                    {showCost && (
                      <label className="w-36 text-xs text-muted-foreground">
                        {vi ? "Giá nhập" : "Cost"} (đ / {line.unit})
                        <Input
                          className="mt-1 text-foreground"
                          type="number"
                          step="1"
                          min="0"
                          inputMode="decimal"
                          placeholder={vi ? "để trống" : "optional"}
                          value={line.unitCost ?? ""}
                          onChange={(e) => patch(line.itemId, { unitCost: e.target.value })}
                        />
                      </label>
                    )}
                    {item && pack !== 1 && direction === (showCost ? 1 : -1) && (
                      <Button variant="outline" onClick={() => addLine(item)}>
                        <Plus className="h-4 w-4" />
                        {item.pack_label || `${exactQty(pack, vi)} ${line.unit}`}
                      </Button>
                    )}
                    {xu !== null && Number.isFinite(xu) && num(line.quantity) > 0 && (
                      <p className="ml-auto pb-3 text-sm font-semibold tabular-nums">
                        = {formatCurrency(Math.round(xu * num(line.quantity)))}
                      </p>
                    )}
                  </div>
                  {err && <p className="text-xs font-medium text-destructive">{err}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <section className={cn("space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm @[60rem]:sticky @[60rem]:top-4")}>
        {children}
      </section>

      <BarcodeScannerDialog open={scanOpen} onOpenChange={setScanOpen} onScan={handleScan} />

      <Dialog open={!!pendingCode} onOpenChange={(open) => !open && closeAssign()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto overflow-x-hidden">
          <DialogHeader>
            <DialogTitle>{vi ? "Gắn mã cho nguyên liệu" : "Assign code"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground">
                {vi ? "Chưa có nguyên liệu nào mang mã này" : "No ingredient carries this code yet"}
              </p>
              <p className="mt-1 break-all font-mono text-sm">{pendingCode}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="assignTo">
                {vi ? "Chọn nguyên liệu để gắn mã. Lần sau quét là ra ngay." : "Pick the ingredient this code belongs to."}
              </Label>
              <NativeSelect id="assignTo" value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
                <option value="">{vi ? "— Chọn nguyên liệu —" : "— Pick —"}</option>
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name} ({it.unit}){it.barcode ? (vi ? " — đang có mã khác" : " — has another code") : ""}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-2">
              <Button onClick={assignCode} disabled={!assignTo || updateItem.isPending}>
                {updateItem.isPending ? (vi ? "Đang lưu…" : "Saving…") : vi ? "Gắn mã và thêm vào phiếu" : "Assign and add"}
              </Button>
              <Button variant="outline" onClick={closeAssign}>{vi ? "Hủy" : "Cancel"}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
