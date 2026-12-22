"use client";

import { Fragment, useMemo } from "react";
import { ChevronRight, History, Pencil, Plus, Printer, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { NativeSelect } from "@restai/ui/components/select";
import { ActionsMenu } from "@/components/actions-menu";
import { SearchInput } from "@/components/search-input";
import { usePrintInventoryLabels } from "@/components/print-ticket";
import { buildSearchIndex, normalizeVi, searchMenu } from "@/lib/menu-search";
import { cn, formatQty } from "@/lib/utils";
import { StockPill, num, stockState } from "./stock-shared";

export type StockFilter = "all" | "neg" | "low" | "none";
export type StockFilters = { search: string; category: string; state: StockFilter };
export const DEFAULT_FILTERS: StockFilters = { search: "", category: "", state: "all" };

const NO_CATEGORY = "__none__";

export function passState(item: any, f: StockFilter): boolean {
  const s = stockState(item);
  if (f === "all") return true;
  if (f === "low") return s === "low" || s === "out";
  return s === f;
}

/**
 * Tab Tồn kho: bảng nguyên liệu gom theo nhóm + lọc Âm kho / Hết–dưới tối thiểu.
 * Bấm một dòng mở khung chi tiết (tồn, mức tối thiểu, biến động gần đây).
 */
export function ItemsTab({
  items,
  isLoading,
  vi,
  filters,
  setFilters,
  selectedId,
  onSelect,
  onNewItem,
  onEditItem,
  onHistory,
  onDelete,
}: {
  items: any[];
  isLoading: boolean;
  vi: boolean;
  filters: StockFilters;
  setFilters: (f: StockFilters) => void;
  selectedId: string | null;
  onSelect: (item: any) => void;
  onNewItem: () => void;
  onEditItem: (item: any) => void;
  onHistory: (item: any) => void;
  onDelete: (item: any) => void;
}) {
  const printLabels = usePrintInventoryLabels();
  const { search, category, state } = filters;

  const categories = useMemo(() => {
    const names = new Set<string>();
    for (const it of items) if (it.category_name) names.add(it.category_name);
    return [...names].sort((a, b) => a.localeCompare(b, "vi"));
  }, [items]);
  const hasUncategorised = items.some((it) => !it.category_name);

  const index = useMemo(() => buildSearchIndex(items), [items]);

  /** Khớp tên (không dấu / chữ đầu), hoặc một đoạn mã vạch / mã nội bộ trên nhãn. */
  const matched: any[] = useMemo(() => {
    const hits = searchMenu(index, search);
    if (!hits) return items;
    const byName = hits.map((h) => h.entry.item);
    const seen = new Set(byName.map((it) => it.id));
    const q = normalizeVi(search);
    const byCode = items.filter(
      (it) => !seen.has(it.id) && normalizeVi(`${it.internal_code ?? ""} ${it.barcode ?? ""}`).includes(q),
    );
    return [...byName, ...byCode];
  }, [index, items, search]);
  const searching = normalizeVi(search) !== "";

  const inCategory = matched.filter(
    (it) => !category || (category === NO_CATEGORY ? !it.category_name : it.category_name === category),
  );
  const visible = inCategory.filter((it) => passState(it, state));

  /** Đang tìm thì xếp theo độ khớp; còn lại gom nhóm, thứ chưa có nhóm nằm cuối. */
  const sections: { name: string | null; rows: any[] }[] = useMemo(() => {
    if (searching) return [{ name: null, rows: visible }];
    const by = new Map<string, any[]>();
    for (const it of visible) {
      const k = it.category_name ?? "";
      if (!by.has(k)) by.set(k, []);
      by.get(k)!.push(it);
    }
    return [...by.entries()]
      .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, "vi")))
      .map(([name, rows]) => ({ name: name || (vi ? "Chưa phân nhóm" : "Uncategorised"), rows }));
  }, [visible, searching, vi]);

  const chips: { key: StockFilter; label: string }[] = [
    { key: "all", label: vi ? "Tất cả" : "All" },
    { key: "neg", label: vi ? "Âm kho" : "Negative" },
    { key: "low", label: vi ? "Hết / dưới tối thiểu" : "Out / below min" },
    { key: "none", label: vi ? "Không theo dõi" : "Not tracked" },
  ];
  const filtered = searching || !!category || state !== "all";

  /** In nhãn cho đúng những gì đang lọc — quán chỉ dán lại vài hũ chứ hiếm khi cả kho. */
  const labelable = visible.filter((it) => it.internal_code);
  const print = (list: any[]) =>
    printLabels(
      list.map((it) => ({ code: it.internal_code, name: it.name, unit: it.unit, packLabel: it.pack_label })),
    );

  if (isLoading) {
    return (
      <div className="space-y-2">
        <div className="h-24 animate-pulse rounded-2xl bg-muted" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border px-4 py-12 text-center">
        <p className="mb-1 font-semibold">{vi ? "Kho chưa có nguyên liệu nào" : "No ingredients yet"}</p>
        <p className="mb-4 text-sm text-muted-foreground">
          {vi ? "Thêm nguyên liệu trước, rồi ghi phiếu nhập và khai công thức." : "Add ingredients first, then receive stock."}
        </p>
        <Button onClick={onNewItem}>
          <Plus className="h-4 w-4" />
          {vi ? "Thêm nguyên liệu" : "Add ingredient"}
        </Button>
      </div>
    );
  }

  const cols = "@[44rem]:grid-cols-[minmax(0,1fr)_4.5rem_7rem_6rem_8.5rem]";

  return (
    <div className="space-y-3">
      <section className="@container space-y-2 rounded-2xl border border-border bg-card p-3 shadow-sm">
        <div className="flex flex-col gap-2 @[36rem]:flex-row">
          <SearchInput
            value={search}
            onChange={(v) => setFilters({ ...filters, search: v })}
            placeholder={vi ? "Tìm tên không dấu, mã vạch, mã nội bộ…" : "Search name or code…"}
            className="min-w-0 flex-1"
          />
          <NativeSelect
            aria-label={vi ? "Nhóm nguyên liệu" : "Category"}
            className="h-11 @[36rem]:w-52"
            value={category}
            onChange={(e) => setFilters({ ...filters, category: e.target.value })}
          >
            <option value="">{vi ? "Mọi nhóm" : "All categories"}</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
            {hasUncategorised && <option value={NO_CATEGORY}>{vi ? "Chưa phân nhóm" : "Uncategorised"}</option>}
          </NativeSelect>
        </div>
        <div
          role="group"
          aria-label={vi ? "Lọc tồn kho" : "Filter stock"}
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] @[36rem]:flex-wrap @[36rem]:overflow-visible"
        >
          {chips.map((c) => {
            const active = state === c.key;
            const n = inCategory.filter((it) => passState(it, c.key)).length;
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilters({ ...filters, state: c.key })}
                className={cn(
                  "tap-44 inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                {c.label}
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    active ? "opacity-80" : c.key === "neg" && n > 0 ? "font-bold text-destructive" : "text-muted-foreground",
                  )}
                >
                  {n}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          <b className="tabular-nums text-foreground">{visible.length}</b> {vi ? "nguyên liệu" : "ingredients"}
          {filtered && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="tap-44 ml-2 inline-flex items-center gap-1 font-medium text-accent-text hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {vi ? "Bỏ lọc" : "Reset"}
            </button>
          )}
        </p>
        <Button variant="outline" onClick={() => print(labelable)} disabled={labelable.length === 0}>
          <Printer className="h-4 w-4" />
          {vi ? `In ${labelable.length} nhãn` : `Print ${labelable.length} labels`}
        </Button>
        <Button variant="outline" onClick={onNewItem}>
          <Plus className="h-4 w-4" />
          {vi ? "Thêm" : "Add"}
        </Button>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {state === "neg" && !searching && !category
            ? vi ? "Không có nguyên liệu nào âm kho." : "Nothing is negative."
            : vi ? "Không có nguyên liệu nào khớp bộ lọc." : "No ingredients match."}
        </div>
      ) : (
        <div className="@container overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div
            className={cn(
              "hidden gap-3 border-b border-border bg-muted/40 py-2 pl-3 pr-[4.25rem] text-xs font-semibold uppercase tracking-wide text-muted-foreground @[44rem]:grid",
              cols,
            )}
          >
            <span>{vi ? "Nguyên liệu" : "Ingredient"}</span>
            <span>{vi ? "Đơn vị" : "Unit"}</span>
            <span className="text-right">{vi ? "Tồn hiện tại" : "On hand"}</span>
            <span className="text-right">{vi ? "Tối thiểu" : "Min"}</span>
            <span>{vi ? "Trạng thái" : "Status"}</span>
          </div>
          {sections.map((sec) => (
            <Fragment key={sec.name ?? "flat"}>
              {sec.name && (
                <div className="flex items-center gap-2 border-b border-border bg-muted/25 px-3 py-1.5 text-sm font-semibold">
                  <span className="truncate">{sec.name}</span>
                  <span className="text-xs font-normal tabular-nums text-muted-foreground">{sec.rows.length}</span>
                </div>
              )}
              {sec.rows.map((it) => {
                const s = stockState(it);
                const tracked = s !== "none";
                return (
                  <div
                    key={it.id}
                    className={cn(
                      "flex items-center gap-3 border-b border-border px-3 py-1.5 transition-colors last:border-0 hover:bg-muted/40",
                      selectedId === it.id && "bg-primary/8 hover:bg-primary/8",
                    )}
                  >
                    <button
                      type="button"
                      aria-expanded={selectedId === it.id}
                      onClick={() => onSelect(it)}
                      className={cn(
                        "grid min-h-11 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        cols,
                      )}
                    >
                      <span className="min-w-0">
                        <span className="line-clamp-2 text-sm font-semibold">{it.name}</span>
                        {(it.barcode || it.internal_code) && (
                          <span className="block truncate font-mono text-xs text-muted-foreground">
                            {it.barcode || it.internal_code}
                          </span>
                        )}
                      </span>
                      <span className="hidden truncate text-sm text-muted-foreground @[44rem]:block">{it.unit}</span>
                      <span className="flex flex-col items-end gap-0.5 @[44rem]:block @[44rem]:text-right">
                        <span
                          className={cn(
                            "whitespace-nowrap text-sm font-bold tabular-nums",
                            num(it.current_stock) < 0 && tracked && "text-destructive",
                          )}
                        >
                          {tracked ? formatQty(it.current_stock) : "—"}
                          {tracked && <span className="text-xs font-normal text-muted-foreground @[44rem]:hidden"> {it.unit}</span>}
                        </span>
                        <span className="@[44rem]:hidden">
                          <StockPill state={s} vi={vi} />
                        </span>
                      </span>
                      <span className="hidden text-right text-sm tabular-nums text-muted-foreground @[44rem]:block">
                        {tracked ? formatQty(it.min_stock) : "—"}
                      </span>
                      <span className="hidden items-center justify-between gap-1 @[44rem]:flex">
                        <StockPill state={s} vi={vi} />
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      </span>
                    </button>
                    <ActionsMenu
                      label={(vi ? "Thao tác: " : "Actions: ") + it.name}
                      items={[
                        { key: "edit", label: vi ? "Sửa nguyên liệu" : "Edit", icon: Pencil, onSelect: () => onEditItem(it) },
                        { key: "history", label: vi ? "Xem biến động" : "Movements", icon: History, onSelect: () => onHistory(it) },
                        {
                          key: "label",
                          label: vi ? "In nhãn" : "Print label",
                          icon: Printer,
                          disabled: !it.internal_code,
                          onSelect: () => print([it]),
                        },
                        {
                          key: "delete",
                          label: vi ? "Xóa nguyên liệu" : "Delete",
                          icon: Trash2,
                          destructive: true,
                          onSelect: () => onDelete(it),
                        },
                      ]}
                    />
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
