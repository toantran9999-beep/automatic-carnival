"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, Coffee } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import { NativeSelect } from "@restai/ui/components/select";
import { SearchInput } from "@/components/search-input";
import { useBeanLots, useRecipeCoverage, useSetBeanLot } from "@/hooks/use-inventory";
import { buildSearchIndex, searchMenu } from "@/lib/menu-search";
import { cn } from "@/lib/utils";

type RecipeFilter = "all" | "missing" | "done" | "hidden";

/**
 * Tab Công thức: món nào đã khai nguyên liệu, món nào chưa (bán món chưa khai thì kho
 * KHÔNG bị trừ). Món đã ẩn khỏi màn Bán hàng để riêng, không tính vào "chưa có".
 */
export function RecipesTab({
  items,
  onOpenRecipe,
  vi,
}: {
  items: any[];
  onOpenRecipe: (menuItem: { id: string; name: string }) => void;
  vi: boolean;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<RecipeFilter>("all");
  const { data, isLoading, error, refetch } = useRecipeCoverage();

  const rows: any[] = useMemo(
    () => ((data as any)?.items ?? []).map((r: any) => ({ ...r, id: r.menu_item_id })),
    [data],
  );
  const pass = (r: any, f: RecipeFilter) => {
    if (f === "hidden") return r.is_available === false;
    if (r.is_available === false) return false;
    return f === "all" || (f === "done") === r.ingredient_count > 0;
  };
  const count = (f: RecipeFilter) => rows.filter((r) => pass(r, f)).length;

  const index = useMemo(() => buildSearchIndex(rows), [rows]);
  const hits = searchMenu(index, search);
  const matched = hits ? new Set(hits.map((h) => h.entry.item.id)) : null;

  /** Gom theo danh mục, giữ đúng thứ tự máy chủ đã sắp (= thứ tự thực đơn). */
  const grouped: { category: string; rows: any[] }[] = [];
  for (const r of rows) {
    if (!pass(r, filter) || (matched && !matched.has(r.id))) continue;
    const last = grouped[grouped.length - 1];
    if (last && last.category === r.category_name) last.rows.push(r);
    else grouped.push({ category: r.category_name, rows: [r] });
  }

  const chips: { key: RecipeFilter; label: string }[] = [
    { key: "all", label: vi ? "Đang bán" : "On sale" },
    { key: "missing", label: vi ? "Chưa có công thức" : "Missing" },
    { key: "done", label: vi ? "Đã có" : "Done" },
    { key: "hidden", label: vi ? "Món đã ẩn" : "Hidden items" },
  ];

  return (
    <div className="space-y-3">
      <BeanLotsCard items={items} vi={vi} />

      <section className="@container space-y-2 rounded-2xl border border-border bg-card p-3 shadow-sm">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={vi ? "Tìm món: gõ không dấu hoặc chữ đầu (cpd, bx)…" : "Search items…"}
        />
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] @[36rem]:flex-wrap @[36rem]:overflow-visible">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={filter === c.key}
              onClick={() => setFilter(c.key)}
              className={cn(
                "tap-44 inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-medium transition-colors",
                filter === c.key
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              {c.label}
              <span className="text-xs tabular-nums opacity-75">{count(c.key)}</span>
            </button>
          ))}
        </div>
      </section>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-11 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-destructive">
            {vi ? "Không tải được công thức" : "Could not load recipes"}: {(error as Error).message}
          </p>
          <Button variant="outline" onClick={() => refetch()}>{vi ? "Thử lại" : "Retry"}</Button>
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {filter === "missing" && !hits
            ? vi ? "Mọi món đang bán đều đã có công thức." : "Every item on sale has a recipe."
            : vi ? "Không có món nào khớp." : "No items match."}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          {grouped.map((group, gi) => (
            <div key={`${group.category}-${gi}`}>
              <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-sm font-semibold">
                <span className="truncate">{group.category}</span>
                <span className="text-xs font-normal tabular-nums text-muted-foreground">{group.rows.length}</span>
              </div>
              <ul>
                {group.rows.map((row) => {
                  const has = row.ingredient_count > 0;
                  return (
                    <li key={row.id} className="border-b border-border">
                      <button
                        type="button"
                        onClick={() => onOpenRecipe({ id: row.id, name: row.name })}
                        className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted/50"
                      >
                        <span className="min-w-0 flex-1 text-sm font-medium">{row.name}</span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold",
                            has ? "bg-primary/10 text-accent-text" : "bg-amber-500/15 text-amber-800 dark:text-amber-300",
                          )}
                        >
                          {has
                            ? `${row.ingredient_count} ${vi ? "nguyên liệu" : "ingredients"}`
                            : vi ? "Chưa có" : "Missing"}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * "Lô hạt đang dùng" — mỗi tùy chọn của nhóm "Loại hạt" trỏ tới một bao hạt cụ thể.
 *
 * Vì sao cần riêng một khối: nhóm tùy chọn trên POS chỉ có Robusta/Arabica/Culi/Mộc,
 * không có vùng trồng. Kho lại đếm theo từng lô ("Hạt Arabica — Brazil Cerrado").
 * Nhập lô Ethiopia thay Brazil mà không đổi ở đây là trừ vào bao đã hết.
 */
function BeanLotsCard({ items, vi }: { items: any[]; vi: boolean }) {
  const { data, isLoading } = useBeanLots();
  const setLot = useSetBeanLot();

  const rows: any[] = (data as any[]) ?? [];

  /** Chỉ hạt cà phê mới là lựa chọn hợp lệ — không ai thay bột cà phê bằng chanh. */
  const beans = useMemo(
    () => items.filter((i: any) => /^h[aạ]t /i.test(i.name)),
    [items],
  );

  // Hạt nền = bao đang bị thay ra ở dòng nào đó. Chưa cấu hình gì thì đoán bằng bao
  // đầu danh sách — người dùng vẫn đổi lại được, và đoán sai cũng chỉ là giá trị
  // gợi ý trên màn hình chứ không ghi vào đâu.
  const baseBeanId = rows.find((r) => r.replaces_item_id)?.replaces_item_id ?? beans[0]?.id;

  if (isLoading || rows.length === 0 || beans.length === 0 || !baseBeanId) return null;

  async function choose(modifierId: string, inventoryItemId: string) {
    try {
      await setLot.mutateAsync({ modifierId, inventoryItemId, replacesItemId: baseBeanId });
      toast.success(vi ? "Đã đổi lô hạt" : "Bean lot changed");
    } catch (err) {
      toast.error(`${vi ? "Lưu không được" : "Save failed"}: ${(err as Error).message}`);
    }
  }

  return (
    <section className="@container space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <Coffee className="h-4 w-4 text-accent-graphic" aria-hidden />
          {vi ? "Lô hạt đang dùng" : "Bean lot in use"}
        </h2>
        <p className="text-xs text-muted-foreground">
          {vi
            ? "Đổi lô ở đây là mọi công thức trỏ theo ngay — không phải mở lại từng món."
            : "Switch the lot here and every recipe follows."}
        </p>
      </div>
      <div className="grid gap-2 @[44rem]:grid-cols-2 @[44rem]:gap-x-6">
        {rows.map((row: any) => (
          <label key={row.modifier_id} className="flex flex-col gap-1 text-sm @[28rem]:flex-row @[28rem]:items-center @[28rem]:gap-3">
            <span className="min-w-0 flex-1 font-medium">{row.modifier_name}</span>
            <NativeSelect
              className="@[28rem]:w-60 @[60rem]:w-80 @[28rem]:shrink-0"
              value={row.inventory_item_id ?? baseBeanId}
              disabled={setLot.isPending}
              onChange={(e) => choose(row.modifier_id, e.target.value)}
            >
              {beans.map((b: any) => (
                <option key={b.id} value={b.id}>
                  {b.id === baseBeanId ? `${b.name} — ${vi ? "hạt nền (không thay)" : "base bean"}` : b.name}
                </option>
              ))}
            </NativeSelect>
          </label>
        ))}
      </div>
    </section>
  );
}
