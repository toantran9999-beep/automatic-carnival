"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import { Input } from "@restai/ui/components/input";
import { Label } from "@restai/ui/components/label";
import { useCreateIssue } from "@/hooks/use-inventory";
import { cn } from "@/lib/utils";
import { StockCart } from "./stock-cart";
import { EMPTY_ISSUE, num, type CartLine, type IssueDraft, type IssueType } from "./stock-shared";

/**
 * Xuất kho: xuất dùng / đổ bỏ / kiểm kê điều chỉnh.
 *
 * Ba lý do là ba loại phiếu khác nhau chứ không phải một ô ghi chú: gộp chung thì
 * báo cáo hao hụt phồng lên vì mấy lần xuất dùng bình thường, và không ai biết
 * quán thật sự hư hỏng bao nhiêu.
 */
export function IssueTab({
  items,
  draft,
  setDraft,
  vi,
}: {
  items: any[];
  draft: IssueDraft;
  setDraft: React.Dispatch<React.SetStateAction<IssueDraft>>;
  vi: boolean;
}) {
  const createIssue = useCreateIssue();
  const { lines, type, reason } = draft;
  const adjusting = type === "adjustment";
  const setLines = useCallback(
    (fn: (prev: CartLine[]) => CartLine[]) => setDraft((d) => ({ ...d, lines: fn(d.lines) })),
    [setDraft],
  );

  const lineError = (l: CartLine) => {
    const q = num(l.quantity);
    if (adjusting) return q === 0 ? (vi ? "Ghi số chênh lệch khác 0, hoặc bỏ dòng này." : "Enter a non-zero difference.") : null;
    if (q < 0) return vi ? "Chỉ kiểm kê điều chỉnh mới ghi số âm." : "Only stock counts may be negative.";
    return q === 0 ? (vi ? "Số lượng phải lớn hơn 0, hoặc bỏ dòng này." : "Quantity must be above 0.") : null;
  };
  const invalid = lines.some((l) => lineError(l));

  const kinds: { key: IssueType; label: string; hint: string }[] = [
    { key: "issue", label: vi ? "Xuất dùng" : "Used", hint: vi ? "Lấy ra dùng, chuyển đi" : "Taken for use" },
    { key: "waste", label: vi ? "Đổ bỏ / hư" : "Waste", hint: vi ? "Tính vào hao hụt" : "Counted as waste" },
    { key: "adjustment", label: vi ? "Kiểm kê điều chỉnh" : "Stock-count adjustment", hint: vi ? "Thiếu ghi số âm, dư ghi số dương" : "Negative = short" },
  ];

  async function save() {
    if (lines.length === 0 || invalid || !reason.trim()) return;
    try {
      await createIssue.mutateAsync({
        lines: lines.map((l) => ({ itemId: l.itemId, quantity: parseFloat(l.quantity) })),
        type,
        reason: reason.trim(),
      });
      setDraft(EMPTY_ISSUE);
      toast.success(vi ? `Đã lưu phiếu ${lines.length} loại` : "Issue saved");
    } catch (err) {
      toast.error(`${vi ? "Lưu không được" : "Save failed"}: ${(err as Error).message}`);
    }
  }

  return (
    <StockCart items={items} lines={lines} setLines={setLines} direction={adjusting ? 1 : -1} lineError={lineError} vi={vi}>
      <h2 className="font-bold">{vi ? "Phiếu xuất" : "Issue"}</h2>
      <div role="radiogroup" aria-label={vi ? "Loại phiếu" : "Kind"} className="space-y-1.5">
        {kinds.map((k) => (
          <button
            key={k.key}
            type="button"
            role="radio"
            aria-checked={type === k.key}
            onClick={() => setDraft((d) => ({ ...d, type: k.key }))}
            className={cn(
              "flex min-h-12 w-full flex-col justify-center rounded-xl border px-3 py-1.5 text-left transition-colors",
              type === k.key ? "border-primary bg-primary/8 ring-1 ring-primary" : "border-border hover:bg-muted",
            )}
          >
            <span className="text-sm font-semibold">{k.label}</span>
            <span className="text-xs text-muted-foreground">{k.hint}</span>
          </button>
        ))}
      </div>
      <div className="space-y-2">
        <Label htmlFor="issueReason">{vi ? "Lý do" : "Reason"} *</Label>
        <Input
          id="issueReason"
          placeholder={vi ? "vd: hết hạn, đếm cuối tuần…" : "e.g. expired, weekly count…"}
          value={reason}
          onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))}
          required
        />
      </div>
      <Button
        className="h-12 w-full text-base"
        onClick={save}
        disabled={lines.length === 0 || invalid || !reason.trim() || createIssue.isPending}
      >
        {createIssue.isPending
          ? vi ? "Đang lưu…" : "Saving…"
          : adjusting
            ? vi ? "Lưu phiếu kiểm kê" : "Save adjustment"
            : vi ? "Lưu phiếu xuất" : "Save issue"}
      </Button>
      {lines.length > 0 && !reason.trim() && (
        <p className="text-xs text-muted-foreground">{vi ? "Ghi lý do rồi mới lưu được." : "A reason is required."}</p>
      )}
    </StockCart>
  );
}
