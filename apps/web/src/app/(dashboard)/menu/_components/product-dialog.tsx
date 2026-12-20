"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { Input } from "@restai/ui/components/input";
import { Label } from "@restai/ui/components/label";
import { NativeSelect } from "@restai/ui/components/select";
import { Switch } from "@restai/ui/components/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@restai/ui/components/dialog";
import {
  useCreateMenuItem,
  useItemModifierGroups,
  useLinkModifierGroup,
  useUnlinkModifierGroup,
  useUpdateMenuItem,
} from "@/hooks/use-menu";
import { cn } from "@/lib/utils";
import { ImageUploadButton } from "./image-upload-button";
import { ItemThumb, deltaText, dong, itemAvailable, itemCategoryId, itemImage, numericRange } from "./menu-shared";

/**
 * Khung sửa / thêm món.
 *
 * Bên trái là ô nhập, bên phải là bản XEM TRƯỚC đúng kiểu thẻ ở màn Bán hàng +
 * danh sách nhóm sẽ hỏi khi bấm món — để chủ quán thấy ngay món hiện ra sao.
 *
 * Khác bản cũ:
 * - Gắn nhóm tùy chọn được ngay lúc TẠO món (trước đây phải tạo xong, mở lại mới gắn).
 * - Gắn/gỡ nhóm chỉ ghi khi bấm Lưu (trước đây bấm là ghi ngay, lẫn với nút Hủy).
 * - Bật/tắt "Đang bán" ngay trong khung.
 * - Bỏ ô "Thời gian chuẩn bị" (quán không có bếp, không chỗ nào đọc số này).
 *
 * ⚠️ KHÔNG đụng logic giá: giá vẫn đổi đồng → xu như cũ (×100). Giá hạt/shot do
 * nhóm tùy chọn quyết định lúc bán, khung này chỉ hiện giá GỐC.
 */
export function ProductDialog({
  open,
  onOpenChange,
  categories,
  allModifierGroups,
  initial,
  defaultCategoryId,
  vi = true,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  categories: any[];
  allModifierGroups: any[];
  initial?: any;
  defaultCategoryId?: string;
  vi?: boolean;
}) {
  const isEdit = !!initial;
  const createItem = useCreateMenuItem();
  const updateItem = useUpdateMenuItem();
  const linkGroup = useLinkModifierGroup();
  const unlinkGroup = useUnlinkModifierGroup();

  const { data: linkedGroups, isLoading: linkedLoading } = useItemModifierGroups(initial?.id ?? "");

  const [name, setName] = useState<string>(initial?.name ?? "");
  const [description, setDescription] = useState<string>(initial?.description ?? "");
  // Giá gõ bằng ĐỒNG, chỉ nhận chữ số (hiện có chấm ngăn nghìn). Gõ "29.000" mà
  // đọc kiểu số thập phân sẽ ra 29đ — nên bỏ hẳn dấu chấm/phẩy, không đoán.
  const [priceDigits, setPriceDigits] = useState<string>(initial ? String(Math.floor(initial.price / 100)) : "");
  // Chưa chạm ô giá thì giữ nguyên số xu cũ (phòng giá lẻ xu từ dữ liệu cũ).
  const [priceTouched, setPriceTouched] = useState(false);
  const [categoryId, setCategoryId] = useState<string>(
    initial ? itemCategoryId(initial) : defaultCategoryId ?? categories[0]?.id ?? "",
  );
  const [unit, setUnit] = useState<string>(initial?.unit ?? "");
  const [imageUrl, setImageUrl] = useState<string>(initial ? itemImage(initial) ?? "" : "");
  const [available, setAvailable] = useState<boolean>(initial ? itemAvailable(initial) : true);
  const [aiPrompt, setAiPrompt] = useState("");
  const [saving, setSaving] = useState(false);
  const [askDiscard, setAskDiscard] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  /** Nhóm đang gắn với món (lúc mở khung) — null khi chưa tải xong. */
  const originalGroupIds: string[] | null = isEdit
    ? linkedLoading
      ? null
      : (linkedGroups ?? []).map((g: any) => g.id)
    : [];
  const [groupIds, setGroupIds] = useState<string[] | null>(isEdit ? null : []);
  useEffect(() => {
    if (groupIds === null && originalGroupIds !== null) setGroupIds(originalGroupIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalGroupIds === null]);

  const sortedGroups = useMemo(
    () =>
      [...allModifierGroups].sort(
        (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name).localeCompare(String(b.name), "vi"),
      ),
    [allModifierGroups],
  );
  const chosenGroups = sortedGroups.filter((g) => groupIds?.includes(g.id));

  const priceCents = isEdit && !priceTouched ? initial.price : parseInt(priceDigits || "", 10) * 100;
  /** Trần int32 của cột giá (xu): 21.474.836đ. */
  const priceTooBig = Number.isFinite(priceCents) && priceCents > 2_147_483_647;
  const priceOk = priceDigits !== "" && Number.isFinite(priceCents) && priceCents >= 0 && !priceTooBig;
  const nameOk = name.trim().length > 0;
  const categoryName = categories.find((c) => c.id === categoryId)?.name ?? "";

  const dirty =
    !isEdit
      ? !!(name.trim() || priceDigits || description.trim() || unit.trim() || imageUrl || (groupIds?.length ?? 0) > 0)
      : name !== (initial.name ?? "") ||
        description !== (initial.description ?? "") ||
        priceCents !== initial.price ||
        categoryId !== itemCategoryId(initial) ||
        unit !== (initial.unit ?? "") ||
        imageUrl !== (itemImage(initial) ?? "") ||
        available !== itemAvailable(initial) ||
        (groupIds !== null && originalGroupIds !== null && sameSet(groupIds, originalGroupIds) === false);

  const requestClose = () => {
    if (saving) return;
    if (dirty && !askDiscard) {
      setAskDiscard(true);
      return;
    }
    onOpenChange(false);
  };

  const toggleGroup = (id: string) => {
    setAskDiscard(false);
    setGroupIds((prev) => (prev ?? []).includes(id) ? (prev ?? []).filter((x) => x !== id) : [...(prev ?? []), id]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setAskDiscard(false);
    if (!nameOk || !priceOk) return;
    if (!categoryId) {
      toast.error(vi ? "Chọn danh mục cho món" : "Pick a category");
      return;
    }

    const payload: any = {
      name: name.trim(),
      description: description.trim() || undefined,
      price: priceCents,
      categoryId,
      imageUrl: imageUrl || undefined,
      unit: unit.trim() || undefined,
      isAvailable: available,
    };

    setSaving(true);
    let itemId: string | undefined = initial?.id;
    try {
      if (isEdit) {
        await updateItem.mutateAsync({ id: initial.id, ...payload });
      } else {
        const created: any = await createItem.mutateAsync(payload);
        itemId = created?.id;
      }
    } catch (err: any) {
      setSaving(false);
      toast.error(err?.message || (vi ? "Lưu không được" : "Save failed"));
      return; // Giữ khung mở để sửa tiếp
    }

    // Gắn / gỡ nhóm tùy chọn theo chênh lệch.
    const want = groupIds ?? [];
    const had = originalGroupIds ?? [];
    const toLink = want.filter((id) => !had.includes(id));
    const toUnlink = isEdit && groupIds !== null ? had.filter((id) => !want.includes(id)) : [];
    const failed: string[] = [];
    if (itemId) {
      for (const groupId of toLink) {
        try {
          await linkGroup.mutateAsync({ itemId, groupId });
        } catch {
          failed.push(sortedGroups.find((g) => g.id === groupId)?.name ?? groupId);
        }
      }
      for (const groupId of toUnlink) {
        try {
          await unlinkGroup.mutateAsync({ itemId, groupId });
        } catch {
          failed.push(sortedGroups.find((g) => g.id === groupId)?.name ?? groupId);
        }
      }
    }
    setSaving(false);

    if (failed.length) {
      toast.error(
        vi
          ? `Đã lưu món, nhưng chưa gắn/gỡ được nhóm: ${failed.join(", ")}. Mở lại món để thử lại.`
          : `Item saved, but these groups failed: ${failed.join(", ")}.`,
      );
    } else {
      toast.success(isEdit ? (vi ? "Đã lưu món" : "Saved") : vi ? `Đã thêm “${payload.name}”` : "Item added");
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(true) : requestClose())}>
      <DialogContent className="flex max-h-[92dvh] max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-5 py-4 text-left">
          <DialogTitle>{isEdit ? (vi ? "Sửa món" : "Edit item") : vi ? "Thêm món" : "Add item"}</DialogTitle>
          <DialogDescription>
            {vi ? "Bên phải là thẻ món sẽ hiện trên màn Bán hàng." : "The preview shows how the item appears on the POS."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="@container min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div className="grid gap-5 @[40rem]:grid-cols-[minmax(0,1fr)_15rem]">
              {/* ---------- Ô nhập ---------- */}
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="prod-name">{vi ? "Tên món" : "Name"}</Label>
                  <Input
                    id="prod-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={vi ? "vd: Cà phê sữa đá" : "e.g. Iced latte"}
                    aria-invalid={submitted && !nameOk}
                    autoFocus={!isEdit}
                  />
                  {submitted && !nameOk && <p className="text-xs text-destructive">{vi ? "Nhập tên món." : "Enter a name."}</p>}
                </div>

                <div className="grid gap-4 @[24rem]:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-price">{vi ? "Giá gốc (đồng)" : "Base price"}</Label>
                    <Input
                      id="prod-price"
                      inputMode="numeric"
                      value={priceDigits ? Number(priceDigits).toLocaleString("vi-VN") : ""}
                      onChange={(e) => {
                        setPriceDigits(e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 9));
                        setPriceTouched(true);
                        setAskDiscard(false);
                      }}
                      placeholder="29.000"
                      aria-invalid={submitted && !priceOk}
                    />
                    <p className={cn("text-xs", submitted && !priceOk ? "text-destructive" : "text-muted-foreground")}>
                      {priceOk
                        ? `= ${dong(priceCents)} · ${vi ? "chưa gồm tùy chọn" : "before options"}`
                        : priceTooBig
                          ? vi ? "Giá quá lớn (tối đa 21.474.836đ)." : "Price too large."
                          : vi ? "Gõ số đồng, vd 29000." : "Enter the price, e.g. 29000."}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-cat">{vi ? "Danh mục" : "Category"}</Label>
                    <NativeSelect id="prod-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                      {categories.length === 0 && <option value="">{vi ? "Tạo danh mục trước" : "Create a category first"}</option>}
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>

                <div className="grid gap-4 @[24rem]:grid-cols-[minmax(0,1fr)_8rem]">
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-desc">{vi ? "Mô tả (không bắt buộc)" : "Description"}</Label>
                    <Input id="prod-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-unit">{vi ? "Đơn vị" : "Unit"}</Label>
                    <Input
                      id="prod-unit"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      placeholder={vi ? "Ly, Gói…" : "Cup…"}
                      maxLength={20}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>{vi ? "Ảnh" : "Image"}</Label>
                  <div className="flex flex-wrap items-center gap-3">
                    <ItemThumb url={imageUrl || null} className="h-14 w-14" />
                    <ImageUploadButton
                      currentUrl={imageUrl || null}
                      onUploaded={(url) => setImageUrl(url)}
                      productName={name}
                      description={description}
                      categoryName={categoryName}
                      onGeneratedPrompt={setAiPrompt}
                    />
                  </div>
                  {aiPrompt && (
                    <p className="rounded-md bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground">Prompt AI: {aiPrompt}</p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{vi ? "Đang bán" : "On sale"}</p>
                    <p className="text-xs text-muted-foreground">
                      {available
                        ? vi ? "Hiện trên màn Bán hàng." : "Shown on the POS."
                        : vi ? "Ẩn khỏi màn Bán hàng (hết món, ngưng bán)." : "Hidden from the POS."}
                    </p>
                  </div>
                  <Switch checked={available} onCheckedChange={setAvailable} aria-label={vi ? "Đang bán" : "On sale"} />
                </div>

                {/* Nhóm tùy chọn */}
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">{vi ? "Hỏi gì khi bấm món" : "Option groups"}</legend>
                  <p className="text-xs text-muted-foreground">
                    {vi
                      ? "Chạm để gắn / gỡ. Thứ tự hỏi theo thứ tự ở tab Tùy chọn. Không gắn nhóm nào thì bấm món là vào giỏ luôn."
                      : "Tap to link / unlink. Order follows the Options tab."}
                  </p>
                  {groupIds === null ? (
                    <div className="h-11 animate-pulse rounded-lg bg-muted" />
                  ) : sortedGroups.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{vi ? "Chưa có nhóm tùy chọn nào." : "No option groups yet."}</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {sortedGroups.map((g) => {
                        const on = groupIds.includes(g.id);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => toggleGroup(g.id)}
                            className={cn(
                              "inline-flex h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors",
                              on
                                ? "border-primary bg-primary/10 text-accent-text"
                                : "border-border bg-background text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {on && <Check className="h-4 w-4" />}
                            {g.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </fieldset>
              </div>

              {/* ---------- Xem trước ---------- */}
              <aside className="space-y-3 @[40rem]:sticky @[40rem]:top-0 @[40rem]:self-start">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{vi ? "Xem trước" : "Preview"}</p>
                <div className="flex gap-3 @[40rem]:block">
                  <div
                    className={cn(
                      "w-36 shrink-0 overflow-hidden rounded-xl border-[1.5px] bg-card @[40rem]:w-40",
                      !available && "opacity-50",
                    )}
                  >
                    <ItemThumb url={imageUrl || null} className="aspect-[4/3] w-full rounded-none" logoSize={30} />
                    <div className="px-2.5 pb-2 pt-1.5">
                      <p className="line-clamp-2 text-sm font-semibold leading-snug">{name.trim() || (vi ? "Tên món" : "Item name")}</p>
                      <p className="text-sm font-bold tabular-nums text-accent-text">
                        {priceOk ? Math.round(priceCents / 100).toLocaleString("vi-VN") : "—"}
                      </p>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5 @[40rem]:mt-3">
                    {!available && (
                      <p className="text-xs font-semibold text-muted-foreground">{vi ? "Đang ẩn — màn Bán hàng không hiện món này." : "Hidden from the POS."}</p>
                    )}
                    {chosenGroups.length === 0 ? (
                      <p className="text-xs text-muted-foreground">{vi ? "Bấm là vào giỏ luôn, không hỏi gì." : "Adds straight to cart."}</p>
                    ) : (
                      chosenGroups.map((g) => <GroupPreview key={g.id} group={g} vi={vi} />)
                    )}
                  </div>
                </div>
              </aside>
            </div>
          </div>

          {/* Chân khung: tối đa 2 nút */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-card px-5 py-3">
            {askDiscard ? (
              <>
                <p className="mr-auto text-sm font-medium">{vi ? "Chưa lưu thay đổi." : "Unsaved changes."}</p>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  <X className="h-4 w-4" />
                  {vi ? "Bỏ thay đổi" : "Discard"}
                </Button>
                <Button type="button" onClick={() => setAskDiscard(false)}>
                  {vi ? "Ở lại sửa tiếp" : "Keep editing"}
                </Button>
              </>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={requestClose} disabled={saving}>
                  {vi ? "Hủy" : "Cancel"}
                </Button>
                <Button type="submit" disabled={saving || groupIds === null}>
                  {saving ? (vi ? "Đang lưu…" : "Saving…") : isEdit ? (vi ? "Lưu" : "Save") : vi ? "Thêm món" : "Add item"}
                </Button>
              </>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

/** Một nhóm tùy chọn trong bản xem trước: tên + các lựa chọn (mục đầu = mặc định). */
function GroupPreview({ group, vi }: { group: any; vi: boolean }) {
  const mods: any[] = [...(group.modifiers ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  return (
    <div className="rounded-lg bg-muted/50 px-2.5 py-1.5">
      <p className="text-xs font-semibold">
        {group.name}
        {group.is_required && <span className="ml-1 font-normal text-muted-foreground">· {vi ? "bắt buộc" : "required"}</span>}
      </p>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {mods.length === 0
          ? vi ? "Chưa có lựa chọn" : "No options"
          : mods
              .map((m) =>
                m.input_type === "number"
                  ? `${m.name} (${vi ? "gõ số" : "number"}${numericRange(m) ? ` ${numericRange(m)}` : ""})`
                  : `${m.name}${deltaText(m.price) ? ` ${deltaText(m.price)}` : ""}`,
              )
              .join(" · ")}
      </p>
    </div>
  );
}
