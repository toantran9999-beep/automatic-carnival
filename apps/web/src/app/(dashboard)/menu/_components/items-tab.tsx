"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDownToLine,
  ArrowUpDown,
  ArrowUpToLine,
  Check,
  ChevronDown,
  ChevronUp,
  Edit,
  GripVertical,
  ImagePlus,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { Switch } from "@restai/ui/components/switch";
import { ActionsMenu, type ActionItem } from "@/components/actions-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SearchInput } from "@/components/search-input";
import { useDeleteMenuItem, useUpdateMenuItem } from "@/hooks/use-menu";
import { buildSearchIndex, searchMenu } from "@/lib/menu-search";
import { cn, sortByOrder } from "@/lib/utils";
import { ImageUploadButton } from "./image-upload-button";
import {
  ItemThumb,
  SquareButton,
  StatusPill,
  dong,
  itemAvailable,
  itemCategoryId,
  itemImage,
} from "./menu-shared";

type StatusKey = "on" | "hidden" | "all";

/**
 * Tab "Món" — danh sách món dạng bảng (thay cho lưới thẻ ảnh to cũ).
 *
 * - Bấm cả dòng = mở khung sửa món. Công tắc "Đang bán" bật/tắt ngay tại dòng
 *   (việc hằng ngày khi hết món), không phải mở hộp sửa.
 * - Mặc định chỉ hiện món ĐANG BÁN, chia theo danh mục đúng thứ tự trên màn Bán hàng.
 *   Món đã ẩn gồm cả món "xoá" mà từng bán (máy chủ ẩn thay vì xoá để giữ lịch sử
 *   đơn) nên có thể rất nhiều — để riêng ở bộ lọc "Đã ẩn".
 * - Sắp thứ tự vẫn lưu theo TỪNG danh mục như trước (giữ nguyên cách lưu cũ).
 */
export function ItemsTab({
  categories,
  items,
  groupsByItem,
  isLoading,
  vi,
  onEdit,
  onAddCategory,
  focus,
}: {
  categories: any[];
  items: any[];
  groupsByItem: Record<string, any[]> | undefined;
  isLoading: boolean;
  vi: boolean;
  onEdit: (item: any | null, categoryId?: string) => void;
  onAddCategory: () => void;
  /** Tab Danh mục bấm "Xem món" → nhảy sang đây, lọc sẵn danh mục đó. `n` đổi mỗi lần bấm. */
  focus?: { categoryId: string; n: number };
}) {
  const updateItem = useUpdateMenuItem();
  const deleteItem = useDeleteMenuItem();

  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<string>("all");
  const [status, setStatus] = useState<StatusKey>("on");
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<any | null>(null);

  // Sắp thứ tự — giữ nguyên cách làm của bản cũ (thứ tự tạm để danh sách đổi NGAY).
  const [reorderMode, setReorderMode] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<string[] | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);

  useEffect(() => {
    if (!focus) return;
    setSearch("");
    setStatus("all");
    setPendingOrder(null);
    setReorderMode(false);
    setCategoryId(focus.categoryId);
  }, [focus]);

  const categoryName = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of categories) m.set(c.id, c.name);
    return m;
  }, [categories]);

  const counts = useMemo(() => {
    let on = 0;
    let hidden = 0;
    const byCat: Record<string, number> = {};
    for (const it of items) {
      if (itemAvailable(it)) on++;
      else hidden++;
      const passStatus = status === "all" || (status === "on") === itemAvailable(it);
      if (passStatus) byCat[itemCategoryId(it)] = (byCat[itemCategoryId(it)] ?? 0) + 1;
    }
    return { on, hidden, all: items.length, byCat };
  }, [items, status]);

  const index = useMemo(() => buildSearchIndex(sortByOrder(items)), [items]);
  const hits = useMemo(() => searchMenu(index, search), [index, search]);
  const searching = hits !== null;

  const passStatus = (it: any) => status === "all" || (status === "on") === itemAvailable(it);
  const passCategory = (it: any) => categoryId === "all" || itemCategoryId(it) === categoryId;

  /** Danh sách đã lọc. Đang tìm thì xếp theo độ khớp; không tìm thì theo thứ tự thực đơn. */
  const filtered: any[] = useMemo(() => {
    if (hits) return hits.map((h) => h.entry.item).filter((it) => passStatus(it) && passCategory(it));
    return sortByOrder(items.filter((it) => passStatus(it) && passCategory(it)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hits, items, status, categoryId]);

  /** Món khớp từ khoá nhưng bị bộ lọc trạng thái che — để gợi ý "xem cả món đã ẩn". */
  const hiddenByStatus = hits
    ? hits.filter((h) => passCategory(h.entry.item) && !passStatus(h.entry.item)).length
    : 0;

  const canReorder = categoryId !== "all" && status === "on" && !searching;
  const isReordering = reorderMode && canReorder;

  const visible: any[] = isReordering && pendingOrder
    ? [...filtered].sort((a, b) => pendingOrder.indexOf(a.id) - pendingOrder.indexOf(b.id))
    : filtered;

  /** Xem "Tất cả" mà không tìm → chia khúc theo danh mục cho dễ dò. */
  const sections: { cat: any | null; rows: any[] }[] = useMemo(() => {
    if (categoryId !== "all" || searching) return [{ cat: null, rows: visible }];
    const byCat = new Map<string, any[]>();
    for (const it of visible) {
      const k = itemCategoryId(it);
      if (!byCat.has(k)) byCat.set(k, []);
      byCat.get(k)!.push(it);
    }
    const out: { cat: any | null; rows: any[] }[] = [];
    for (const c of categories) if (byCat.has(c.id)) out.push({ cat: c, rows: byCat.get(c.id)! });
    // Món mồ côi (danh mục không còn) — hiếm, nhưng đừng để biến mất khỏi danh sách.
    const orphan = visible.filter((it) => !categoryName.has(itemCategoryId(it)));
    if (orphan.length) out.push({ cat: { id: "__none__", name: vi ? "Chưa có danh mục" : "No category" }, rows: orphan });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, categoryId, searching, categories, categoryName, vi]);

  const filteredActive = categoryId !== "all" || status !== "on" || searching;
  const resetFilters = () => {
    setSearch("");
    setCategoryId("all");
    setStatus("on");
  };

  // ---------- Sắp thứ tự ----------

  const enterReorder = (catId?: string) => {
    const target = catId || (categoryId !== "all" ? categoryId : categories[0]?.id);
    if (!target) return;
    setSearch("");
    setStatus("on");
    setCategoryId(target);
    setPendingOrder(null);
    setReorderMode(true);
  };
  const exitReorder = () => {
    setReorderMode(false);
    setPendingOrder(null);
  };
  const selectCategory = (id: string) => {
    if (id === categoryId) return;
    setPendingOrder(null);
    setCategoryId(id);
  };

  /** Gán lại số thứ tự cho cả danh sách, chỉ gọi API cho món bị lệch. */
  const saveOrder = (list: any[]) =>
    Promise.all(
      list.map((it, order) =>
        Number(it.sortOrder ?? it.sort_order ?? 0) === order
          ? Promise.resolve()
          : updateItem.mutateAsync({ id: it.id, sortOrder: order }),
      ),
    );

  const persistOrder = async (next: any[]) => {
    const prev = pendingOrder;
    setPendingOrder(next.map((it) => it.id));
    setSavingOrder(true);
    try {
      await saveOrder(next);
    } catch (err: any) {
      setPendingOrder(prev);
      toast.error(err?.message || (vi ? "Lưu thứ tự không được" : "Could not save order"));
    } finally {
      setSavingOrder(false);
    }
  };

  /** Đưa món lên đầu / xuống cuối danh mục CỦA NÓ (tính trên món đang bán, như bản cũ). */
  const moveToEdge = async (item: any, edge: "top" | "bottom") => {
    const cat = itemCategoryId(item);
    const list = sortByOrder(items.filter((i) => itemCategoryId(i) === cat && itemAvailable(i)));
    const idx = list.findIndex((i) => i.id === item.id);
    if (idx < 0) return;
    const next = [...list];
    const [moved] = next.splice(idx, 1);
    if (edge === "top") next.unshift(moved);
    else next.push(moved);
    if (isReordering && categoryId === cat) {
      await persistOrder(next);
    } else {
      setSavingOrder(true);
      try {
        await saveOrder(next);
      } catch (err: any) {
        toast.error(err?.message || (vi ? "Lưu thứ tự không được" : "Could not save order"));
        return;
      } finally {
        setSavingOrder(false);
      }
    }
    toast.success(vi ? "Đã lưu thứ tự" : "Order saved");
  };

  const moveBy = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= visible.length) return;
    const next = [...visible];
    [next[idx], next[j]] = [next[j], next[idx]];
    void persistOrder(next);
  };

  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const from = visible.findIndex((i) => i.id === dragId);
    const to = visible.findIndex((i) => i.id === targetId);
    setDragId(null);
    if (from < 0 || to < 0) return;
    const next = [...visible];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    void persistOrder(next);
  };

  // ---------- Thao tác từng món ----------

  const toggleAvailable = (item: any) => {
    const nextOn = !itemAvailable(item);
    setTogglingId(item.id);
    updateItem.mutate(
      { id: item.id, isAvailable: nextOn },
      {
        onSuccess: () =>
          toast.success(
            nextOn
              ? vi ? `Đã bán lại: ${item.name}` : `Back on sale: ${item.name}`
              : vi ? `Đã ẩn khỏi màn Bán hàng: ${item.name}` : `Hidden from POS: ${item.name}`,
          ),
        onError: (err: any) => toast.error(err?.message || (vi ? "Lưu không được" : "Save failed")),
        onSettled: () => setTogglingId(null),
      },
    );
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      const result: any = await deleteItem.mutateAsync(confirmDelete.id);
      toast.success(result?.hidden ? result.message : vi ? "Đã xóa món" : "Item deleted");
      setConfirmDelete(null);
    } catch (err: any) {
      toast.error(err?.message || (vi ? "Xóa không được" : "Delete failed"));
    }
  };

  const itemActions = (item: any): ActionItem[] => [
    {
      key: "edit",
      label: vi ? "Sửa món" : "Edit item",
      icon: Edit,
      onSelect: () => onEdit(item),
    },
    {
      key: "image",
      label: vi ? "Đổi ảnh" : "Change image",
      icon: ImagePlus,
      onSelect: () => {},
      render: (close) => (
        <div className="flex min-h-11 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-muted">
          <ImagePlus className="h-4 w-4 shrink-0 text-muted-foreground" />
          <ImageUploadButton
            onUploaded={(url) => {
              updateItem.mutate({ id: item.id, imageUrl: url });
              close();
            }}
            productName={item.name}
            description={item.description}
            categoryName={categoryName.get(itemCategoryId(item))}
            compact
          />
        </div>
      ),
    },
    {
      key: "top",
      label: vi ? "Đưa lên đầu danh mục" : "Move to top",
      icon: ArrowUpToLine,
      disabled: savingOrder || !itemAvailable(item),
      onSelect: () => moveToEdge(item, "top"),
    },
    {
      key: "bottom",
      label: vi ? "Đưa xuống cuối danh mục" : "Move to bottom",
      icon: ArrowDownToLine,
      disabled: savingOrder || !itemAvailable(item),
      onSelect: () => moveToEdge(item, "bottom"),
    },
    {
      key: "reorder",
      label: vi ? "Sắp thứ tự danh mục này" : "Reorder this category",
      icon: ArrowUpDown,
      disabled: !itemAvailable(item),
      onSelect: () => enterReorder(itemCategoryId(item)),
    },
    {
      key: "delete",
      label: vi ? "Xóa món" : "Delete",
      icon: Trash2,
      destructive: true,
      onSelect: () => setConfirmDelete(item),
    },
  ];

  // ---------- Hiển thị ----------

  if (isLoading) {
    return (
      <div className="space-y-2">
        <div className="h-11 animate-pulse rounded-xl bg-muted" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    );
  }

  if (categories.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border px-4 py-12 text-center">
        <p className="mb-1 font-semibold">{vi ? "Thực đơn đang trống" : "The menu is empty"}</p>
        <p className="mb-4 text-sm text-muted-foreground">
          {vi ? "Tạo danh mục trước (vd: Cà phê, Trà), rồi thêm món vào." : "Create a category first, then add items."}
        </p>
        <Button onClick={onAddCategory}>
          <Plus className="h-4 w-4" />
          {vi ? "Thêm danh mục" : "Add category"}
        </Button>
      </div>
    );
  }

  const statusOptions: { key: StatusKey; label: string; n: number }[] = [
    { key: "on", label: vi ? "Đang bán" : "On sale", n: counts.on },
    { key: "hidden", label: vi ? "Đã ẩn" : "Hidden", n: counts.hidden },
    { key: "all", label: vi ? "Tất cả" : "All", n: counts.all },
  ];

  return (
    <div className="space-y-3">
      {/* Bộ lọc: tìm · trạng thái · danh mục */}
      <section className="@container space-y-2 rounded-2xl border border-border bg-card p-3 shadow-sm">
        <div className="flex flex-col gap-2 @[40rem]:flex-row @[40rem]:items-center">
          <SearchInput
            value={search}
            onChange={(v) => {
              setSearch(v);
              if (reorderMode) exitReorder();
            }}
            placeholder={vi ? "Tìm món: gõ không dấu hoặc chữ đầu (cpd, bx)…" : "Search items…"}
            className="min-w-0 flex-1"
          />
          <div
            role="radiogroup"
            aria-label={vi ? "Trạng thái" : "Status"}
            className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
          >
            {statusOptions.map((o) => (
              <button
                key={o.key}
                type="button"
                role="radio"
                aria-checked={status === o.key}
                onClick={() => {
                  setStatus(o.key);
                  if (o.key !== "on" && reorderMode) exitReorder();
                }}
                className={cn(
                  "h-9 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors tap-44",
                  status === o.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {o.label} <span className="tabular-nums opacity-70">{o.n}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Danh mục: chip cuộn ngang trên điện thoại, xuống dòng khi khung rộng */}
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] @[36rem]:flex-wrap @[36rem]:overflow-visible">
          {[{ id: "all", name: vi ? "Mọi danh mục" : "All categories" }, ...categories].map((c) => {
            const active = categoryId === c.id;
            const n = c.id === "all" ? undefined : counts.byCat[c.id] ?? 0;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={active}
                onClick={() => selectCategory(c.id)}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors tap-44",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                {c.name}
                {n !== undefined && (
                  <span className={cn("tabular-nums text-xs", active ? "opacity-80" : "text-muted-foreground")}>{n}</span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Dòng tình trạng + nút sắp xếp */}
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          {isReordering ? (
            <>
              {vi ? "Đang sắp thứ tự món trong" : "Reordering"} <b className="text-foreground">{categoryName.get(categoryId)}</b>
              {" — "}
              {vi ? "kéo dòng hoặc bấm ↑ ↓. Thứ tự này là thứ tự trên màn Bán hàng." : "drag rows or use ↑ ↓."}
            </>
          ) : (
            <>
              <b className="tabular-nums text-foreground">{visible.length}</b> {vi ? "món" : "items"}
              {filteredActive && (
                <button type="button" onClick={resetFilters} className="tap-44 ml-2 inline-flex items-center gap-1 font-medium text-accent-text hover:underline">
                  <RotateCcw className="h-3.5 w-3.5" />
                  {vi ? "Bỏ lọc" : "Reset"}
                </button>
              )}
            </>
          )}
        </p>
        <Button
          variant={isReordering ? "default" : "outline"}
          disabled={savingOrder}
          onClick={() => (isReordering ? exitReorder() : enterReorder())}
        >
          {isReordering ? <Check className="h-4 w-4" /> : <ArrowUpDown className="h-4 w-4" />}
          {isReordering ? (vi ? "Xong" : "Done") : vi ? "Sắp thứ tự" : "Reorder"}
        </Button>
      </div>

      {hiddenByStatus > 0 && (
        <p className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">
          {vi ? `Còn ${hiddenByStatus} món ${status === "on" ? "đã ẩn" : "đang bán"} khớp “${search.trim()}”.` : `${hiddenByStatus} more match in other statuses.`}{" "}
          <button type="button" onClick={() => setStatus("all")} className="tap-44 font-semibold text-accent-text hover:underline">
            {vi ? "Xem cả" : "Show all"}
          </button>
        </p>
      )}

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {searching
            ? vi ? `Không có món khớp “${search.trim()}”.` : `No item matches “${search.trim()}”.`
            : status === "hidden"
              ? vi ? "Không có món nào đang ẩn." : "No hidden items."
              : vi ? "Danh mục này chưa có món." : "No items here yet."}
          {!searching && status !== "hidden" && (
            <div className="mt-3">
              <Button variant="outline" onClick={() => onEdit(null, categoryId !== "all" ? categoryId : undefined)}>
                <Plus className="h-4 w-4" />
                {vi ? "Thêm món" : "Add item"}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="@container overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          {/* Đầu cột — chỉ khi khung đủ rộng để xếp thành bảng */}
          <div className="hidden border-b border-border bg-muted/40 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground @[46rem]:grid @[46rem]:grid-cols-[3rem_minmax(0,1.5fr)_minmax(0,1.4fr)_6.5rem_6.5rem_2.75rem] @[46rem]:gap-3">
            <span className="col-span-2">{vi ? "Món" : "Item"}</span>
            <span>{vi ? "Hỏi khi bán" : "Options"}</span>
            <span className="text-right">{vi ? "Giá gốc" : "Base price"}</span>
            <span className="text-center">{vi ? "Đang bán" : "On sale"}</span>
            <span />
          </div>

          {sections.map(({ cat, rows }) => (
            <Fragment key={cat?.id ?? "flat"}>
              {cat && (
                <div className="flex items-center gap-2 border-b border-border bg-muted/25 px-3 py-1.5 text-sm font-semibold">
                  <span className="truncate">{cat.name}</span>
                  <span className="text-xs font-normal tabular-nums text-muted-foreground">{rows.length}</span>
                </div>
              )}
              {rows.map((item) => {
                const idx = visible.indexOf(item);
                return (
                  <ItemRow
                    key={item.id}
                    item={item}
                    vi={vi}
                    groups={groupsByItem?.[item.id]}
                    categoryLabel={cat || categoryId !== "all" ? undefined : categoryName.get(itemCategoryId(item))}
                    toggling={togglingId === item.id}
                    onToggle={() => toggleAvailable(item)}
                    onOpen={() => onEdit(item)}
                    actions={itemActions(item)}
                    reorder={
                      isReordering
                        ? {
                            index: idx,
                            total: visible.length,
                            saving: savingOrder,
                            dragging: dragId === item.id,
                            onUp: () => moveBy(idx, -1),
                            onDown: () => moveBy(idx, 1),
                            onDragStart: () => setDragId(item.id),
                            onDrop: () => dropOn(item.id),
                            onDragEnd: () => setDragId(null),
                          }
                        : undefined
                    }
                  />
                );
              })}
            </Fragment>
          ))}
        </div>
      )}

      {confirmDelete && (
        <ConfirmDialog
          open
          onOpenChange={(v) => !v && setConfirmDelete(null)}
          title={vi ? `Xóa “${confirmDelete.name}”?` : `Delete “${confirmDelete.name}”?`}
          description={
            vi
              ? "Món đã từng bán sẽ được ẨN thay vì xóa hẳn, để giữ lịch sử đơn. Món chưa bán lần nào thì xóa hẳn."
              : "Items that were sold before are hidden instead of deleted, to keep order history."
          }
          confirmLabel={vi ? "Xóa món" : "Delete"}
          onConfirm={handleDelete}
          loading={deleteItem.isPending}
        />
      )}
    </div>
  );
}

interface ReorderProps {
  index: number;
  total: number;
  saving: boolean;
  dragging: boolean;
  onUp: () => void;
  onDown: () => void;
  onDragStart: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
}

function ItemRow({
  item,
  vi,
  groups,
  categoryLabel,
  toggling,
  onToggle,
  onOpen,
  actions,
  reorder,
}: {
  item: any;
  vi: boolean;
  groups: any[] | undefined;
  /** Chỉ ghi tên danh mục khi danh sách KHÔNG chia khúc theo danh mục (đang tìm / lọc trạng thái). */
  categoryLabel?: string;
  toggling: boolean;
  onToggle: () => void;
  onOpen: () => void;
  actions: ActionItem[];
  reorder?: ReorderProps;
}) {
  const on = itemAvailable(item);
  const groupNames = (groups ?? []).map((g) => g.name as string);
  const shownGroups = groupNames.slice(0, 3);
  const moreGroups = groupNames.length - shownGroups.length;

  return (
    <div
      role={reorder ? undefined : "button"}
      tabIndex={reorder ? undefined : 0}
      onClick={reorder ? undefined : onOpen}
      onKeyDown={
        reorder
          ? undefined
          : (e) => {
              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                onOpen();
              }
            }
      }
      draggable={!!reorder}
      onDragStart={reorder?.onDragStart}
      onDragOver={reorder ? (e) => e.preventDefault() : undefined}
      onDrop={reorder?.onDrop}
      onDragEnd={reorder?.onDragEnd}
      className={cn(
        "flex items-center gap-3 border-b border-border px-3 py-2 last:border-b-0 @[46rem]:grid @[46rem]:grid-cols-[3rem_minmax(0,1.5fr)_minmax(0,1.4fr)_6.5rem_6.5rem_2.75rem]",
        !reorder && "cursor-pointer transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none",
        reorder && "cursor-move",
        reorder?.dragging && "opacity-40",
        reorder?.saving && "pointer-events-none",
      )}
    >
      <ItemThumb url={itemImage(item)} className={cn("h-14 w-14 @[46rem]:h-12 @[46rem]:w-12", !on && "opacity-50")} />

      {/* Tên + (điện thoại) giá, tùy chọn */}
      <div className="min-w-0 flex-1">
        <p className={cn("font-semibold leading-snug", !on && "text-muted-foreground")}>
          {item.name}
          {item.unit ? <span className="ml-1 text-xs font-normal text-muted-foreground">/ {item.unit}</span> : null}
        </p>
        {item.description && (
          <p className="line-clamp-1 text-xs text-muted-foreground">{item.description}</p>
        )}
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm @[46rem]:hidden">
          <b className="tabular-nums">{dong(item.price)}</b>
          {!on && <StatusPill on={false} vi={vi} />}
          {categoryLabel && <span className="truncate text-xs text-muted-foreground">· {categoryLabel}</span>}
        </p>
        {groupNames.length > 0 && (
          <p className="truncate text-xs text-muted-foreground @[46rem]:hidden">{groupNames.join(" · ")}</p>
        )}
        {categoryLabel && (
          <p className="hidden truncate text-xs text-muted-foreground @[46rem]:block">{categoryLabel}</p>
        )}
      </div>

      {/* Cột tùy chọn (bảng rộng) */}
      <div className="hidden min-w-0 flex-wrap gap-1 @[46rem]:flex">
        {shownGroups.length === 0 ? (
          <span className="text-xs text-muted-foreground">{vi ? "Không hỏi gì — thêm thẳng" : "None"}</span>
        ) : (
          <>
            {shownGroups.map((n) => (
              <span key={n} className="max-w-full truncate rounded-md bg-muted px-1.5 py-0.5 text-xs">
                {n}
              </span>
            ))}
            {moreGroups > 0 && <span className="rounded-md px-1 py-0.5 text-xs text-muted-foreground">+{moreGroups}</span>}
          </>
        )}
      </div>

      <span className="hidden text-right font-semibold tabular-nums @[46rem]:block">{dong(item.price)}</span>

      {reorder ? (
        <div className="flex shrink-0 items-center gap-0.5 @[46rem]:col-span-2 @[46rem]:justify-end">
          <span className="hidden w-6 text-center text-xs font-semibold tabular-nums text-muted-foreground @[30rem]:inline">
            {reorder.index + 1}
          </span>
          <GripVertical className="hidden h-4 w-4 text-muted-foreground @[46rem]:block" aria-hidden />
          <SquareButton label={vi ? "Đưa lên" : "Move up"} disabled={reorder.index === 0 || reorder.saving} onClick={reorder.onUp}>
            <ChevronUp className="h-5 w-5" />
          </SquareButton>
          <SquareButton
            label={vi ? "Đưa xuống" : "Move down"}
            disabled={reorder.index === reorder.total - 1 || reorder.saving}
            onClick={reorder.onDown}
          >
            <ChevronDown className="h-5 w-5" />
          </SquareButton>
        </div>
      ) : (
        <>
          <span className="flex shrink-0 justify-center" onClick={(e) => e.stopPropagation()}>
            <Switch
              checked={on}
              disabled={toggling}
              onCheckedChange={onToggle}
              aria-label={on ? (vi ? `Ẩn ${item.name} khỏi màn Bán hàng` : `Hide ${item.name}`) : vi ? `Bán lại ${item.name}` : `Put ${item.name} on sale`}
            />
          </span>
          <ActionsMenu label={`${vi ? "Thao tác" : "Actions"} — ${item.name}`} items={actions} triggerClassName="shrink-0" />
        </>
      )}
    </div>
  );
}
