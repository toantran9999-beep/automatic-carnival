"use client";

import { useUiFallback } from "@/lib/ui-fallback";
import { ModifierDialog as ModifierDialogLegacy } from "./_legacy/modifier-dialog";
import { Fragment, useState, useEffect } from "react";
import { Button } from "@restai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@restai/ui/components/dialog";
import { Check, Plus, Minus, Loader2, UtensilsCrossed } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { toThumbUrl } from "@/lib/image-thumb";
import { useItemModifierGroups } from "@/hooks/use-menu";
import { useTranslation } from "@/stores/lang-store";
import { modifierLabel, applyBeanShotPricing } from "@restai/config";

/**
 * Ghi chú cách pha nhân viên GÕ TAY nhiều nhất (30 ngày tới 14/10/2026) — bấm
 * một cái là chèn, khỏi gõ trên bàn phím điện thoại lúc đông khách.
 *
 * Chỉ để CÁCH PHA. Tên khách / nơi giao ("chị Trinh", "Sở xây dựng") thuộc ô
 * của cả đơn ở giỏ hàng — gõ vào đây là đơn hai món in lặp hai lần.
 * Mấy thứ đã có sẵn tùy chọn (Ly nhựa, Bột, Ống hút, Đá riêng) cố ý KHÔNG đưa
 * vào: bấm tùy chọn mới đúng, còn trừ được kho.
 */
const QUICK_NOTES = ["Nửa gói", "Thêm nước nóng", "Xíu để đá", "Chanh tươi", "Đá đập", "Đá viên"];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CartModifier {
  /**
   * null khi tùy chọn đã bị xóa khỏi thực đơn — đơn cũ vẫn giữ tên & giá (snapshot)
   * để in hóa đơn, nhưng không gọi lại được nữa (xem `toOrderItems` ở pos/page).
   */
  modifierId: string | null;
  name: string;
  /** Phụ trội mỗi đơn vị, tính bằng xu. Âm = giảm giá. */
  price: number;
  /**
   * Con số nhân viên gõ với tùy chọn kiểu số ("Đường 13g"). null/undefined với
   * tùy chọn bấm chọn bình thường.
   */
  value?: number | null;
  /** Đơn vị của con số trên ("g", "ml", "shot") — để ghép tên hiển thị. */
  unit?: string | null;
}

// ---------------------------------------------------------------------------
// ModifierDialog
// ---------------------------------------------------------------------------

function ModifierDialogNew({
  item,
  open,
  onClose,
  onAdd,
}: {
  item: any;
  open: boolean;
  onClose: () => void;
  onAdd: (item: any, qty: number, mods: CartModifier[], notes: string) => void;
}) {
  const { data: groups, isLoading } = useItemModifierGroups(item?.id ?? "");
  const modifierGroups: any[] = groups ?? [];
  const { t, lang } = useTranslation();
  const vi = lang === "vi";

  const [selected, setSelected] = useState<Record<string, string[]>>({});
  /** modifierId -> con số nhân viên đang gõ (giữ dạng chuỗi để gõ dở "1." không bị nhảy). */
  const [values, setValues] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");

  // Reset on open
  useEffect(() => {
    if (open) {
      setSelected({});
      setValues({});
      setQuantity(1);
      setNotes("");
    }
  }, [open]);

  // Auto-add if no modifier groups
  useEffect(() => {
    if (!isLoading && modifierGroups.length === 0 && open && item) {
      onAdd(item, 1, [], "");
      onClose();
    }
  }, [isLoading, modifierGroups.length, open, item]);

  // Tự chọn mặc định: nhóm BẮT BUỘC + chọn-1 → chọn sẵn tùy chọn đầu tiên (option chuẩn).
  useEffect(() => {
    if (!open || isLoading || modifierGroups.length === 0) return;
    setSelected((prev) => {
      if (Object.keys(prev).length > 0) return prev; // đã có lựa chọn, không đụng
      const init: Record<string, string[]> = {};
      for (const g of modifierGroups) {
        if (g.is_required && g.max_selections === 1) {
          const first = (g.modifiers || []).find((m: any) => m.is_available !== false);
          if (first) init[g.id] = [first.id];
        }
      }
      return init;
    });
  }, [open, isLoading, modifierGroups.length]);

  if (!item) return null;

  // If no modifier groups, the useEffect above handles auto-add
  if (!isLoading && modifierGroups.length === 0) return null;

  /** Tra một tùy chọn theo id (dùng cho phần kiểm và phần dựng giỏ). */
  const findModifier = (modId: string): any => {
    for (const g of modifierGroups) {
      const found = (g.modifiers || []).find((m: any) => m.id === modId);
      if (found) return found;
    }
    return null;
  };

  /** Con số đã gõ, đã chuẩn hoá. NaN = chưa gõ gì hợp lệ. */
  const numericValue = (modId: string): number => {
    const raw = (values[modId] ?? "").replace(",", ".").trim();
    return raw === "" ? NaN : Number(raw);
  };

  const toggleModifier = (groupId: string, modId: string, maxSelections: number, isSingle: boolean) => {
    // Chọn tùy chọn kiểu số thì điền sẵn liều mặc định — nhân viên chỉ sửa khi khách đòi khác.
    const mod = findModifier(modId);
    if (mod?.input_type === "number" && values[modId] === undefined) {
      const preset = mod.default_value;
      setValues((prev) => ({
        ...prev,
        [modId]: preset === null || preset === undefined ? "" : String(parseFloat(preset)),
      }));
    }
    setSelected((prev) => {
      const curr = prev[groupId] || [];
      if (isSingle) {
        return { ...prev, [groupId]: curr.includes(modId) ? [] : [modId] };
      }
      if (curr.includes(modId)) {
        return { ...prev, [groupId]: curr.filter((id) => id !== modId) };
      }
      if (maxSelections && curr.length >= maxSelections) return prev;
      return { ...prev, [groupId]: [...curr, modId] };
    });
  };

  /*
   * Giá THẬT của từng tùy chọn đang chọn — cùng hàm với máy chủ (`resolveOrderItems`).
   * Thường bằng giá niêm yết; riêng shot hạt đắt (Brazil/Cầu Đất) trên ly hạt rẻ thì
   * lên giá theo cách tính cao hơn (vd "+18.000"). Lệch máy chủ là giỏ hiện một số,
   * phiếu in ra số khác — nên KHÔNG tự cộng `mod.price` ở đây nữa.
   */
  const attachedMods = modifierGroups.flatMap((g: any) => g.modifiers || []);
  const selectedIds = Object.entries(selected).flatMap(([groupId, modIds]) =>
    modifierGroups.some((g: any) => g.id === groupId) ? modIds : [],
  );
  const effectivePrices = applyBeanShotPricing(attachedMods, selectedIds);
  const priceOf = new Map(selectedIds.map((id, i) => [id, effectivePrices[i]]));
  const modifiersTotal = effectivePrices.reduce((sum, p) => sum + p, 0);

  const lineTotal = (item.price + modifiersTotal) * quantity;

  const hasRequiredErrors = modifierGroups.some((g: any) => {
    if (!g.is_required) return false;
    const sel = selected[g.id] || [];
    return sel.length < (g.min_selections || 1);
  });

  /**
   * Đã chọn mục gõ số mà ô trống hoặc ngoài khoảng → khoá nút xác nhận.
   * Máy chủ cũng chặn lần nữa; ở đây chặn sớm để nhân viên khỏi bấm rồi mới báo lỗi.
   */
  const invalidNumericIds = Object.values(selected)
    .flat()
    .filter((modId) => {
      const mod = findModifier(modId);
      if (mod?.input_type !== "number") return false;
      const v = numericValue(modId);
      if (!Number.isFinite(v)) return true;
      const min = mod.min_value === null || mod.min_value === undefined ? null : Number(mod.min_value);
      const max = mod.max_value === null || mod.max_value === undefined ? null : Number(mod.max_value);
      return (min !== null && v < min) || (max !== null && v > max);
    });
  const hasNumericErrors = invalidNumericIds.length > 0;

  const handleConfirm = () => {
    const cartMods: CartModifier[] = [];
    for (const [groupId, modIds] of Object.entries(selected)) {
      const group = modifierGroups.find((g: any) => g.id === groupId);
      if (!group) continue;
      for (const modId of modIds) {
        const mod = group.modifiers.find((m: any) => m.id === modId);
        if (!mod) continue;
        const isNumeric = mod.input_type === "number";
        const value = isNumeric ? numericValue(mod.id) : null;
        cartMods.push({
          modifierId: mod.id,
          name: mod.name,
          price: priceOf.get(mod.id) ?? (mod.price || 0),
          value: isNumeric && Number.isFinite(value as number) ? (value as number) : null,
          unit: mod.unit ?? null,
        });
      }
    }
    onAdd(item, quantity, cartMods, notes);
    onClose();
  };

  /*
   * Lý do khoá nút — CÙNG điều kiện với `hasRequiredErrors` / `invalidNumericIds`
   * ở trên, chỉ để ghi thẳng lên nút cho nhân viên biết còn thiếu gì.
   */
  const fmtN = (cents: number) => Math.round(cents / 100).toLocaleString("vi-VN");
  const rangeText = (mod: any) =>
    mod.min_value != null && mod.max_value != null
      ? `${parseFloat(mod.min_value)}–${parseFloat(mod.max_value)}${mod.unit ?? ""}`
      : "";
  const missingGroup = modifierGroups.find(
    (g: any) => g.is_required && (selected[g.id] || []).length < (g.min_selections || 1),
  );
  const badNumericMod = invalidNumericIds.length > 0 ? findModifier(invalidNumericIds[0]) : null;
  const blockReason = missingGroup
    ? `${vi ? "Chọn" : "Choose"} ${missingGroup.name}`
    : badNumericMod
      ? `${vi ? "Nhập số" : "Enter"} ${badNumericMod.name}${rangeText(badNumericMod) ? ` (${rangeText(badNumericMod)})` : ""}`
      : null;

  return (
    <Dialog open={open && (isLoading || modifierGroups.length > 0)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="flex max-h-[min(860px,calc(100dvh-2rem))] w-[calc(100%-1rem)] max-w-[600px] flex-col gap-0 overflow-hidden rounded-2xl p-0">
        <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b border-border px-5 py-4 pr-14 text-left">
          {item.image_url ? (
            <img
              src={toThumbUrl(item.image_url)}
              alt=""
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = item.image_url!;
              }}
              className="h-14 w-14 shrink-0 rounded-xl object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary/8">
              <UtensilsCrossed className="h-5 w-5 text-accent-graphic opacity-50" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-lg leading-snug">{item.name}</DialogTitle>
            <p className="text-sm font-semibold tabular-nums text-accent-text">{formatCurrency(item.price)}</p>
          </div>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {modifierGroups.map((group: any) => {
              const isSingle = group.max_selections === 1;
              const sel = selected[group.id] || [];
              const max = group.max_selections || 0;
              const hint = isSingle
                ? vi ? "chọn 1" : "pick 1"
                : max > 1
                  ? vi ? `chọn tối đa ${max}` : `up to ${max}`
                  : vi ? "chọn tùy ý" : "any";
              const unmet = group.is_required && sel.length < (group.min_selections || 1);
              // Tùy chọn đang chọn mà giá thật khác giá niêm yết (shot hạt đắt) → giải thích ngay dưới nhóm.
              const bumped = (group.modifiers || []).find(
                (m: any) => sel.includes(m.id) && priceOf.has(m.id) && priceOf.get(m.id) !== (m.price || 0),
              );

              return (
                <fieldset key={group.id} className="min-w-0 border-0 p-0">
                  <legend className="mb-2 flex w-full items-baseline gap-2 p-0">
                    <span className="text-base font-semibold">{group.name}</span>
                    <span className={cn("text-xs", unmet ? "font-medium text-destructive" : "text-muted-foreground")}>
                      {hint}
                      {group.is_required && (vi ? " · bắt buộc" : " · required")}
                    </span>
                  </legend>
                  <div className="flex flex-wrap items-center gap-2">
                    {(group.modifiers || []).filter((m: any) => m.is_available !== false).map((mod: any) => {
                      const isSelected = sel.includes(mod.id);
                      // Đang chọn thì hiện giá thật (shot hạt đắt có thể khác giá niêm yết).
                      const shownPrice = isSelected ? (priceOf.get(mod.id) ?? mod.price) : mod.price;
                      const isBumped = isSelected && shownPrice !== mod.price;
                      const isNumeric = mod.input_type === "number";
                      const badValue = isSelected && invalidNumericIds.includes(mod.id);
                      return (
                        <Fragment key={mod.id}>
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => toggleModifier(group.id, mod.id, group.max_selections, isSingle)}
                            className={cn(
                              "inline-flex min-h-11 items-center gap-2 rounded-xl border-[1.5px] px-3.5 text-left text-[15px] transition-colors",
                              isSelected
                                ? "border-primary bg-primary/10 font-semibold text-accent-text"
                                : "border-border bg-card font-medium hover:border-primary/40",
                            )}
                          >
                            {isSelected && <Check className="h-4 w-4 shrink-0" />}
                            <span>{mod.name}</span>
                            {shownPrice !== 0 && (
                              <span
                                className={cn(
                                  "text-[13px] font-semibold tabular-nums",
                                  isBumped
                                    ? "text-destructive"
                                    : shownPrice < 0
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : isSelected
                                        ? "text-accent-text"
                                        : "text-muted-foreground",
                                )}
                              >
                                {shownPrice > 0 ? "+" : "−"}
                                {fmtN(Math.abs(shownPrice))}
                              </span>
                            )}
                          </button>

                          {/* Ô gõ số — chỉ hiện khi đã chọn mục kiểu số. Nằm NGOÀI
                              <button> ở trên: lồng input vào button thì bấm vào ô
                              sẽ kích hoạt nút và tự bỏ chọn ngay. */}
                          {isNumeric && isSelected && (
                            <span className="inline-flex items-center gap-1.5">
                              <input
                                autoFocus
                                type="text"
                                inputMode="decimal"
                                aria-label={`${mod.name}${mod.unit ? ` (${mod.unit})` : ""}`}
                                value={values[mod.id] ?? ""}
                                onChange={(e) =>
                                  setValues((prev) => ({ ...prev, [mod.id]: e.target.value }))
                                }
                                placeholder={
                                  mod.default_value != null ? String(parseFloat(mod.default_value)) : "0"
                                }
                                className={cn(
                                  "h-11 w-20 rounded-xl border-[1.5px] bg-background px-2 text-center text-base font-semibold tabular-nums outline-none focus:border-primary",
                                  badValue ? "border-destructive" : "border-primary/50",
                                )}
                              />
                              <span className="text-sm text-muted-foreground">
                                {mod.unit}
                                {rangeText(mod) && ` · ${rangeText(mod)}`}
                              </span>
                            </span>
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                  {bumped && (
                    <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                      {vi
                        ? `Shot hạt đắt hơn hạt của ly: máy tự lấy giá cao hơn (+${fmtN(priceOf.get(bumped.id)!)} thay vì +${fmtN(bumped.price || 0)}).`
                        : `Bean shot costs more than the cup's bean: higher price used (+${fmtN(priceOf.get(bumped.id)!)} instead of +${fmtN(bumped.price || 0)}).`}
                    </p>
                  )}
                </fieldset>
              );
            })}

            {/* Ghi chú cách pha */}
            <div>
              <label htmlFor="mod-note" className="mb-2 block text-base font-semibold">
                {t("pos.notes")}
              </label>
              <input
                id="mod-note"
                autoComplete="off"
                placeholder={t("pos.notesPlaceholder")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="h-11 w-full rounded-xl border-[1.5px] border-border bg-background px-3 text-base outline-none focus:border-primary"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {QUICK_NOTES.map((q) => {
                  const on = notes
                    .split(",")
                    .map((x) => x.trim().toLowerCase())
                    .includes(q.toLowerCase());
                  return (
                    <button
                      key={q}
                      type="button"
                      aria-pressed={on}
                      className={cn(
                        "min-h-11 rounded-full border-[1.5px] px-3.5 text-sm font-medium transition-colors",
                        on
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:border-primary/40",
                      )}
                      onClick={() => {
                        // Bấm lần nữa là gỡ ra — chạm nhầm không phải xoá tay.
                        const parts = notes.split(",").map((x) => x.trim()).filter(Boolean);
                        const next = on
                          ? parts.filter((x) => x.toLowerCase() !== q.toLowerCase())
                          : [...parts, q];
                        setNotes(next.join(", "));
                      }}
                    >
                      {q}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Số lượng */}
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold">{t("pos.quantity")}</span>
              <div className="flex items-center rounded-xl border border-border">
                <button
                  type="button"
                  aria-label={vi ? "Bớt 1" : "One less"}
                  className="flex h-11 w-11 items-center justify-center rounded-l-xl hover:bg-muted disabled:opacity-40"
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  disabled={quantity <= 1}
                >
                  <Minus className="h-4.5 w-4.5" />
                </button>
                <span className="w-10 text-center text-lg font-bold tabular-nums">{quantity}</span>
                <button
                  type="button"
                  aria-label={vi ? "Thêm 1" : "One more"}
                  className="flex h-11 w-11 items-center justify-center rounded-r-xl hover:bg-muted"
                  onClick={() => setQuantity(quantity + 1)}
                >
                  <Plus className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {!isLoading && modifierGroups.length > 0 && (
          <div className="border-t border-border px-5 py-4">
            <Button
              className="h-14 w-full rounded-xl text-base font-semibold"
              disabled={hasRequiredErrors || hasNumericErrors}
              onClick={handleConfirm}
            >
              {blockReason ? (
                blockReason
              ) : (
                <>
                  <Plus className="mr-2 h-5 w-5" />
                  {t("pos.addToCart")} · <span className="ml-1 tabular-nums">{formatCurrency(lineTotal)}</span>
                </>
              )}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Công tắc dự phòng (lib/ui-fallback.ts): máy bật "Bán hàng kiểu cũ" thì dùng
 * bản trước Đợt 2 — cùng props. Xoá khi Đợt 2 chạy ổn.
 */
export function ModifierDialog(props: Parameters<typeof ModifierDialogNew>[0]) {
  return useUiFallback("pos") ? <ModifierDialogLegacy {...props} /> : <ModifierDialogNew {...props} />;
}
