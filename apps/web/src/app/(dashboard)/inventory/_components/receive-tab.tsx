"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import { Input } from "@restai/ui/components/input";
import { Label } from "@restai/ui/components/label";
import { useCreateReceipt } from "@/hooks/use-inventory";
import { formatCurrency } from "@/lib/utils";
import { StockCart, costToXu } from "./stock-cart";
import { EMPTY_RECEIPT, num, type CartLine, type ReceiptDraft } from "./stock-shared";

/** Nhập kho: quét liên tiếp nhiều loại rồi lưu MỘT phiếu. */
export function ReceiveTab({
  items,
  draft,
  setDraft,
  vi,
}: {
  items: any[];
  draft: ReceiptDraft;
  setDraft: React.Dispatch<React.SetStateAction<ReceiptDraft>>;
  vi: boolean;
}) {
  const createReceipt = useCreateReceipt();
  const { lines, reference } = draft;
  const setLines = useCallback(
    (fn: (prev: CartLine[]) => CartLine[]) => setDraft((d) => ({ ...d, lines: fn(d.lines) })),
    [setDraft],
  );

  const lineError = (l: CartLine) => {
    if (num(l.quantity) <= 0) return vi ? "Số lượng phải lớn hơn 0, hoặc bỏ dòng này." : "Quantity must be above 0.";
    if (num(l.unitCost) < 0) return vi ? "Giá nhập không được âm." : "Cost cannot be negative.";
    return null;
  };
  const invalid = lines.some((l) => lineError(l));
  const total = lines.reduce((s, l) => s + Math.round((costToXu(l.unitCost) ?? 0) * num(l.quantity)), 0);
  const noCost = lines.filter((l) => !l.unitCost).length;

  async function save() {
    if (lines.length === 0 || invalid) return;
    try {
      await createReceipt.mutateAsync({
        lines: lines.map((l) => ({
          itemId: l.itemId,
          quantity: parseFloat(l.quantity),
          // ⚠️ Giá vốn lưu theo XU trong DB — người dùng gõ đồng, nhân 100 ở costToXu.
          unitCost: costToXu(l.unitCost),
        })),
        reference: reference.trim() || undefined,
      });
      setDraft(EMPTY_RECEIPT);
      toast.success(vi ? `Đã lưu phiếu nhập ${lines.length} loại` : "Receipt saved");
    } catch (err) {
      toast.error(`${vi ? "Lưu không được" : "Save failed"}: ${(err as Error).message}`);
    }
  }

  return (
    <StockCart items={items} lines={lines} setLines={setLines} showCost direction={1} lineError={lineError} vi={vi}>
      <h2 className="font-bold">{vi ? "Phiếu nhập" : "Receipt"}</h2>
      <div className="space-y-2">
        <Label htmlFor="receiptRef">{vi ? "Ghi chú" : "Note"}</Label>
        <Input
          id="receiptRef"
          placeholder={vi ? "Tên chỗ bán, số hóa đơn…" : "Supplier, invoice no.…"}
          maxLength={255}
          value={reference}
          onChange={(e) => setDraft((d) => ({ ...d, reference: e.target.value }))}
        />
      </div>
      <div className="space-y-1 text-sm">
        <div className="flex justify-between gap-3">
          <span className="text-muted-foreground">{vi ? "Số loại" : "Lines"}</span>
          <b className="tabular-nums">{lines.length}</b>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-muted-foreground">{vi ? "Tổng tiền nhập" : "Total cost"}</span>
          <b className="tabular-nums">{formatCurrency(total)}</b>
        </div>
        {noCost > 0 && (
          <p className="text-xs text-muted-foreground">
            {vi ? `${noCost} loại chưa ghi giá — giá vốn giữ như cũ.` : `${noCost} without cost — cost stays unchanged.`}
          </p>
        )}
      </div>
      <Button className="h-12 w-full text-base" onClick={save} disabled={lines.length === 0 || invalid || createReceipt.isPending}>
        {createReceipt.isPending ? (vi ? "Đang lưu…" : "Saving…") : vi ? "Lưu phiếu nhập" : "Save receipt"}
      </Button>
    </StockCart>
  );
}
