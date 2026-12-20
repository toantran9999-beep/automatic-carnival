"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Edit, ListFilter, Plus, Trash2 } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { ActionsMenu, type ActionItem } from "@/components/actions-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useDeleteCategory, useUpdateCategory } from "@/hooks/use-menu";
import { ItemThumb, SquareButton, itemAvailable, itemCategoryId } from "./menu-shared";

/**
 * Tab "Danh mục" — thứ tự ở đây là thứ tự các nhóm trên màn Bán hàng.
 *
 * ⚠️ Máy chủ xoá danh mục là XOÁ LUÔN MỌI MÓN trong đó (khoá ngoại `onDelete: cascade`).
 * Bản cũ chỉ hỏi "Bạn có chắc không?". Nay chặn ngay ở giao diện: danh mục còn món
 * (kể cả món đã ẩn) thì không cho xoá, bảo dời/xoá món trước.
 */
export function CategoriesTab({
  categories,
  items,
  isLoading,
  vi,
  onAdd,
  onEdit,
  onShowItems,
}: {
  categories: any[];
  items: any[];
  isLoading: boolean;
  vi: boolean;
  onAdd: () => void;
  onEdit: (cat: any) => void;
  onShowItems: (catId: string) => void;
}) {
  const updateCat = useUpdateCategory();
  const deleteCat = useDeleteCategory();
  const [movingId, setMovingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<any | null>(null);

  const countOf = (catId: string) => {
    let on = 0;
    let hidden = 0;
    for (const it of items) {
      if (itemCategoryId(it) !== catId) continue;
      if (itemAvailable(it)) on++;
      else hidden++;
    }
    return { on, hidden };
  };

  const move = async (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= categories.length) return;
    const next = [...categories];
    [next[idx], next[j]] = [next[j], next[idx]];
    setMovingId(categories[idx].id);
    try {
      await Promise.all(
        next.map((cat, order) =>
          Number(cat.sortOrder ?? cat.sort_order ?? 0) === order
            ? Promise.resolve()
            : updateCat.mutateAsync({ id: cat.id, sortOrder: order }),
        ),
      );
    } catch (err: any) {
      toast.error(err?.message || (vi ? "Lưu thứ tự không được" : "Could not save order"));
    } finally {
      setMovingId(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteCat.mutateAsync(confirmDelete.id);
      toast.success(vi ? "Đã xóa danh mục" : "Category deleted");
      setConfirmDelete(null);
    } catch (err: any) {
      toast.error(err?.message || (vi ? "Xóa không được" : "Delete failed"));
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          {vi
            ? "Thứ tự ở đây là thứ tự các nhóm trên màn Bán hàng. Bấm ↑ ↓ để đổi."
            : "This order is the order of groups on the POS."}
        </p>
        <Button onClick={onAdd}>
          <Plus className="h-4 w-4" />
          {vi ? "Thêm danh mục" : "Add category"}
        </Button>
      </div>

      {categories.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {vi ? "Chưa có danh mục nào." : "No categories yet."}
        </div>
      ) : (
        <ol className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          {categories.map((cat, idx) => {
            const { on, hidden } = countOf(cat.id);
            const total = on + hidden;
            const actions: ActionItem[] = [
              { key: "edit", label: vi ? "Sửa danh mục" : "Edit", icon: Edit, onSelect: () => onEdit(cat) },
              { key: "items", label: vi ? "Xem món trong danh mục" : "Show items", icon: ListFilter, onSelect: () => onShowItems(cat.id) },
              {
                key: "delete",
                label: total > 0 ? (vi ? `Xóa (còn ${total} món)` : `Delete (${total} items)`) : vi ? "Xóa danh mục" : "Delete",
                icon: Trash2,
                destructive: true,
                disabled: total > 0,
                onSelect: () => setConfirmDelete(cat),
              },
            ];
            return (
              <li
                key={cat.id}
                className="flex items-center gap-3 border-b border-border px-3 py-2 last:border-b-0"
              >
                <span className="w-6 shrink-0 text-center text-sm font-semibold tabular-nums text-muted-foreground">{idx + 1}</span>
                <ItemThumb url={cat.image_url ?? cat.imageUrl ?? null} className="hidden h-11 w-11 min-[420px]:block" />
                <button
                  type="button"
                  onClick={() => onEdit(cat)}
                  className="min-w-0 flex-1 rounded-md py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <p className="truncate font-semibold">{cat.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {on} {vi ? "món đang bán" : "on sale"}
                    {hidden > 0 && ` · ${hidden} ${vi ? "đã ẩn" : "hidden"}`}
                    {cat.description ? ` · ${cat.description}` : ""}
                  </p>
                </button>
                <div className="flex shrink-0 items-center">
                  <SquareButton
                    label={vi ? `Đưa ${cat.name} lên` : `Move ${cat.name} up`}
                    disabled={idx === 0 || movingId !== null}
                    onClick={() => move(idx, -1)}
                  >
                    <ChevronUp className="h-5 w-5" />
                  </SquareButton>
                  <SquareButton
                    label={vi ? `Đưa ${cat.name} xuống` : `Move ${cat.name} down`}
                    disabled={idx === categories.length - 1 || movingId !== null}
                    onClick={() => move(idx, 1)}
                  >
                    <ChevronDown className="h-5 w-5" />
                  </SquareButton>
                  <ActionsMenu label={`${vi ? "Thao tác" : "Actions"} — ${cat.name}`} items={actions} />
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <p className="text-xs text-muted-foreground">
        {vi
          ? "Danh mục còn món thì không xóa được — xóa danh mục là xóa luôn mọi món trong đó. Dời món sang danh mục khác (trong khung sửa món) hoặc xóa món trước."
          : "Categories that still have items cannot be deleted."}
      </p>

      {confirmDelete && (
        <ConfirmDialog
          open
          onOpenChange={(v) => !v && setConfirmDelete(null)}
          title={vi ? `Xóa danh mục “${confirmDelete.name}”?` : `Delete “${confirmDelete.name}”?`}
          description={vi ? "Danh mục đang trống. Xóa xong không lấy lại được." : "The category is empty. This cannot be undone."}
          confirmLabel={vi ? "Xóa danh mục" : "Delete"}
          onConfirm={handleDelete}
          loading={deleteCat.isPending}
        />
      )}
    </div>
  );
}
