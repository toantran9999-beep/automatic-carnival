"use client";

import { useUiFallback } from "@/lib/ui-fallback";
import { ProductGrid as ProductGridLegacy } from "./_legacy/product-grid";
import { useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { Search, Loader2, X, PencilLine, Flame } from "lucide-react";
import { toThumbUrl } from "@/lib/image-thumb";
import { cn, sortByOrder } from "@/lib/utils";
import { buildSearchIndex, pickEnterTarget, searchMenu } from "@/lib/menu-search";
import { BrandLogo } from "@/components/brand-logo";
import { useTranslation } from "@/stores/lang-store";
import { perfEnd } from "@/lib/perf";
import type { PosCartItem } from "../page";

/** Id giả cho nhóm ảo "Bán chạy" — không phải danh mục thật trong DB. */
export const BEST_SELLERS_ID = "__best_sellers__";

/** Số món bán chạy nhất được gắn nhãn "Top" trên thẻ. */
const TOP_BADGE_COUNT = 5;

/** Giá trên thẻ: xu → đồng, chấm ngăn nghìn, không kèm "đ" cho gọn (cột giá đã rõ là tiền). */
function priceLabel(cents: number): string {
  return Math.round(cents / 100).toLocaleString("vi-VN");
}

type MenuItem = {
  id: string;
  name: string;
  price: number;
  image_url?: string | null;
  category_id?: string | null;
  is_available?: boolean;
  [key: string]: unknown;
};

/** Món chưa có ảnh: nền nhạt theo màu nhấn + biểu tượng quán + tên danh mục. */
function NoPhoto({ categoryName }: { categoryName?: string }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-primary/8">
      <BrandLogo size={34} className="text-accent-graphic opacity-40" />
      {categoryName && (
        <span className="absolute bottom-1.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded-md bg-card/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {categoryName}
        </span>
      )}
    </div>
  );
}

function ProductGridNew({
  categories,
  items,
  isLoading,
  search,
  onSearchChange,
  selectedCategory,
  onCategoryChange,
  cart,
  onItemClick,
  onAddCustom,
  bestSellerIds = [],
  showBestSellers = true,
}: {
  categories: any[];
  items: any[];
  isLoading: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  selectedCategory: string | null;
  onCategoryChange: (id: string | null) => void;
  cart: PosCartItem[];
  onItemClick: (item: any) => void;
  onAddCustom?: () => void;
  /** Danh sách id món bán chạy, đã xếp sẵn theo thứ hạng */
  bestSellerIds?: string[];
  showBestSellers?: boolean;
}) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const inputRef = useRef<HTMLInputElement>(null);

  // Món đang bán, theo thứ tự chủ quán tự sắp ở trang Thực đơn (sort_order).
  const sellable = useMemo<MenuItem[]>(
    () => sortByOrder(items.filter((i: MenuItem) => i.is_available)),
    [items],
  );
  const sortedCategories = useMemo(() => sortByOrder(categories ?? []), [categories]);
  const categoryName = useMemo(
    () => new Map<string, string>(categories.map((c: any) => [c.id, c.name])),
    [categories],
  );

  const perCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of sellable) {
      if (item.category_id) counts.set(item.category_id, (counts.get(item.category_id) ?? 0) + 1);
    }
    return counts;
  }, [sellable]);

  // Bán chạy giữ ĐÚNG thứ hạng từ API, bỏ món đã ẩn/hết.
  const hotItems = useMemo(() => {
    if (!showBestSellers || bestSellerIds.length === 0) return [];
    const byId = new Map(sellable.map((i) => [i.id, i]));
    return bestSellerIds.map((id) => byId.get(id)).filter(Boolean) as MenuItem[];
  }, [sellable, bestSellerIds, showBestSellers]);
  const topIds = useMemo(
    () => new Set(hotItems.slice(0, TOP_BADGE_COUNT).map((i) => i.id)),
    [hotItems],
  );

  const tabs = useMemo(
    () =>
      hotItems.length > 0
        ? [{ id: BEST_SELLERS_ID, name: t("pos.bestSellers") }, ...sortedCategories]
        : sortedCategories,
    [hotItems.length, sortedCategories, t],
  );

  // Đang đứng ở "Bán chạy" mà nhóm này biến mất (tắt trong Cài đặt / hết dữ liệu) → về danh mục đầu.
  useEffect(() => {
    if (selectedCategory === BEST_SELLERS_ID && hotItems.length === 0 && sortedCategories.length > 0) {
      onCategoryChange(sortedCategories[0].id);
    }
  }, [selectedCategory, hotItems.length, sortedCategories, onCategoryChange]);

  // Mốc đo "chạm bàn → thực đơn hiện" (lib/perf.ts), đo sau khung vẽ kế tiếp.
  const gridReady = !isLoading && items.length > 0;
  useEffect(() => {
    if (!gridReady) return;
    const raf = requestAnimationFrame(() => perfEnd("mo-ban"));
    return () => cancelAnimationFrame(raf);
  }, [gridReady]);

  // Chỉ mục tìm dựng lại khi thực đơn / bán chạy đổi, không dựng theo từng phím gõ.
  const searchIndex = useMemo(
    () => buildSearchIndex(sellable, showBestSellers ? bestSellerIds : []),
    [sellable, bestSellerIds, showBestSellers],
  );
  const hits = useMemo(() => searchMenu(searchIndex, search), [searchIndex, search]);
  const enterTarget = useMemo(() => pickEnterTarget(hits), [hits]);
  const enterItemId = enterTarget.kind === "add" ? (enterTarget.item as MenuItem).id : null;

  // Đang tìm → quét TOÀN BỘ thực đơn, bỏ lọc danh mục.
  const visible = useMemo<MenuItem[]>(() => {
    if (hits) return hits.map((h) => h.entry.item);
    if (selectedCategory === BEST_SELLERS_ID) return hotItems;
    return sellable.filter((i) => !selectedCategory || i.category_id === selectedCategory);
  }, [hits, selectedCategory, hotItems, sellable]);

  const qtyInCart = useMemo(() => {
    const m = new Map<string, number>();
    for (const line of cart) {
      if (line.menuItemId) m.set(line.menuItemId, (m.get(line.menuItemId) ?? 0) + line.quantity);
    }
    return m;
  }, [cart]);

  // Phím "/" ở bất kỳ đâu trên màn → nhảy vào ô tìm (trừ khi đang gõ ô khác hoặc đang mở hộp thoại).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && search) {
      e.preventDefault();
      onSearchChange("");
      return;
    }
    if (e.key !== "Enter") return;
    // Bộ gõ tiếng Việt đang ghép dấu: Enter đó là để chốt chữ, không phải để thêm món.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (enterTarget.kind === "add") {
      onSearchChange("");
      onItemClick(enterTarget.item);
    } else if (enterTarget.kind === "ambiguous") {
      toast(vi ? "Nhiều món gần giống: gõ thêm hoặc chạm để chọn" : "Several close matches: type more or tap one");
    }
  };

  return (
    <div className="flex min-w-0 flex-1">
      {/* Cột danh mục (từ 768px) */}
      <nav
        aria-label={vi ? "Danh mục" : "Categories"}
        className="hidden w-40 shrink-0 flex-col gap-1 overflow-y-auto border-r pr-2 md:flex xl:w-44"
      >
        {tabs.map((cat: any) => {
          const hot = cat.id === BEST_SELLERS_ID;
          const active = !hits && selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                if (search) onSearchChange("");
                onCategoryChange(cat.id);
              }}
              className={cn(
                "flex h-12 w-full shrink-0 items-center justify-between gap-1.5 rounded-xl px-3 text-left text-sm font-semibold transition-colors",
                active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted",
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                {hot && <Flame className={cn("h-4 w-4 shrink-0", active ? "" : "text-amber-500")} />}
                <span className="truncate">{cat.name}</span>
              </span>
              <span
                className={cn(
                  "rounded-full px-1.5 text-[11px] font-bold tabular-nums",
                  active ? "bg-black/15" : "bg-muted text-muted-foreground",
                )}
              >
                {hot ? hotItems.length : perCategory.get(cat.id) ?? 0}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col md:pl-3">
        {/* ⚠️ Nền đặc, không `backdrop-blur` (máy POS Android vẽ chậm). */}
        <div className="sticky top-0 z-10 bg-background pb-2">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={inputRef}
                type="search"
                inputMode="search"
                enterKeyHint="go"
                autoComplete="off"
                spellCheck={false}
                aria-label={vi ? "Tìm món" : "Search items"}
                placeholder={vi ? "Tìm món (vd: cpd)" : "Search (e.g. cpd)"}
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={handleSearchKey}
                className="h-11 w-full rounded-xl border bg-card pl-10 pr-20 text-base shadow-sm outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 [&::-webkit-search-cancel-button]:hidden"
              />
              {search ? (
                <button
                  type="button"
                  aria-label={vi ? "Xoá tìm kiếm" : "Clear search"}
                  onClick={() => {
                    onSearchChange("");
                    inputRef.current?.focus();
                  }}
                  className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border bg-muted px-1.5 text-xs font-semibold text-muted-foreground lg:block">
                  /
                </kbd>
              )}
            </div>
            {onAddCustom && (
              <button
                type="button"
                onClick={onAddCustom}
                title={vi ? "Món ngoài menu" : "Off-menu item"}
                className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border bg-card px-3 text-sm font-semibold shadow-sm hover:bg-muted"
              >
                <PencilLine className="h-4 w-4" />
                <span className="hidden sm:inline">{vi ? "Món khác" : "Custom"}</span>
              </button>
            )}
          </div>

          {/* Dòng gợi ý khi đang tìm: số món khớp + Enter sẽ làm gì */}
          {hits && (
            <p className="mt-1.5 truncate px-1 text-xs text-muted-foreground" aria-live="polite">
              <b className="tabular-nums text-foreground">{hits.length}</b> {vi ? "món khớp" : "matches"}
              {enterTarget.kind === "add" && (
                <>
                  {" · Enter "}
                  {vi ? "để thêm" : "adds"} <b className="text-foreground">{(enterTarget.item as MenuItem).name}</b>
                </>
              )}
              {enterTarget.kind === "ambiguous" && (vi ? " · gõ thêm hoặc chạm để chọn" : " · type more or tap one")}
            </p>
          )}

          {/* Danh mục dạng thẻ ngang cho điện thoại */}
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] md:hidden">
            {tabs.map((cat: any) => {
              const hot = cat.id === BEST_SELLERS_ID;
              const active = !hits && selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (search) onSearchChange("");
                    onCategoryChange(cat.id);
                  }}
                  className={cn(
                    "flex h-11 shrink-0 items-center gap-1.5 rounded-xl border px-4 text-sm font-semibold",
                    active ? "border-primary bg-primary text-primary-foreground" : "bg-card",
                  )}
                >
                  {hot && <Flame className={cn("h-4 w-4 shrink-0", active ? "" : "text-amber-500")} />}
                  <span className="max-w-36 truncate">{cat.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto pb-24 pt-0.5 md:pb-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : visible.length === 0 ? (
            <div className="mx-auto max-w-sm py-12 text-center text-sm text-muted-foreground">
              {hits ? (
                <>
                  {vi ? "Không có món khớp" : "No match for"} “{search.trim()}”.{" "}
                  {vi ? "Thử gõ chữ đầu, hoặc bấm" : "Try initials, or use"}{" "}
                  <b className="text-foreground">{vi ? "Món khác" : "Custom"}</b>.
                </>
              ) : (
                t("pos.noProducts")
              )}
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] gap-2">
              {visible.map((item) => {
                const qty = qtyInCart.get(item.id) ?? 0;
                const isEnterTarget = item.id === enterItemId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onItemClick(item)}
                    // ⚠️ Không hiệu ứng hover nhấc thẻ/phóng ảnh: màn cảm ứng chạm xong là KẸT
                    // ở trạng thái hover. Chỉ giữ `active:` cho cảm giác bấm.
                    className={cn(
                      "relative flex flex-col overflow-hidden rounded-xl border-[1.5px] bg-card text-left transition-transform duration-100 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
                      isEnterTarget && "border-primary ring-[3px] ring-primary/25",
                    )}
                  >
                    <span className="relative block aspect-[4/3] overflow-hidden bg-muted">
                      {item.image_url ? (
                        <img
                          src={toThumbUrl(item.image_url)}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          width={320}
                          height={240}
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = item.image_url!;
                          }}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <NoPhoto categoryName={item.category_id ? categoryName.get(item.category_id) : undefined} />
                      )}
                      {topIds.has(item.id) && (
                        <span className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded-md bg-card/95 px-1.5 py-0.5 text-[11px] font-bold text-amber-600 shadow-sm dark:text-amber-400">
                          <Flame className="h-3 w-3" />
                          Top
                        </span>
                      )}
                      {qty > 0 && (
                        <span
                          aria-label={vi ? `${qty} trong giỏ` : `${qty} in cart`}
                          className="absolute right-1.5 top-1.5 flex h-7 min-w-7 items-center justify-center rounded-full bg-primary px-1.5 text-sm font-bold tabular-nums text-primary-foreground shadow"
                        >
                          {qty}
                        </span>
                      )}
                    </span>
                    <span className="flex flex-1 flex-col gap-0.5 px-2.5 pb-2 pt-1.5">
                      <span className="line-clamp-2 text-sm font-semibold leading-snug">{item.name}</span>
                      <span className="mt-auto text-sm font-bold tabular-nums text-accent-text">
                        {priceLabel(item.price)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Công tắc dự phòng (lib/ui-fallback.ts): máy bật "Bán hàng kiểu cũ" thì dùng
 * bản trước Đợt 2 — cùng props. Xoá khi Đợt 2 chạy ổn.
 */
export function ProductGrid(props: Parameters<typeof ProductGridNew>[0]) {
  return useUiFallback("pos") ? <ProductGridLegacy {...props} /> : <ProductGridNew {...props} />;
}
