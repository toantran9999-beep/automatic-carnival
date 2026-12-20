"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Plus, RefreshCw } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import {
  useAllItemModifierGroups,
  useCategories,
  useMenuItems,
  useModifierGroups,
} from "@/hooks/use-menu";
import { PageHeader } from "@/components/page-header";
import { cn, sortByOrder } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import { ItemsTab } from "./_components/items-tab";
import { CategoriesTab } from "./_components/categories-tab";
import { ModifierGroupsPanel } from "./_components/modifier-groups-panel";
import { ProductDialog } from "./_components/product-dialog";
import { CategoryDialog } from "./_components/category-dialog";
import { itemAvailable } from "./_components/menu-shared";

type TabKey = "items" | "categories" | "options";

/**
 * Trang Thực đơn (Đợt 4). Ba tab theo kế hoạch quản trị: Món · Danh mục · Tùy chọn.
 *
 * Mọi số liệu dùng lại đúng các truy vấn của màn Bán hàng (cùng khoá bộ nhớ đệm),
 * nên mở trang này không tốn thêm lượt gọi máy chủ nào so với trước — kể cả bảng
 * "món nào gắn nhóm nào" (đã tải sẵn cho POS).
 */
export default function MenuPage() {
  const { lang } = useTranslation();
  const vi = lang === "vi";

  const categoriesQ = useCategories();
  const itemsQ = useMenuItems();
  const groupsQ = useModifierGroups();
  const groupsByItemQ = useAllItemModifierGroups();

  const [tab, setTab] = useState<TabKey>("items");
  const [focus, setFocus] = useState<{ categoryId: string; n: number } | undefined>();

  // Khung sửa món / danh mục dùng chung cho mọi tab.
  const [product, setProduct] = useState<{ item: any | null; categoryId?: string } | null>(null);
  const [category, setCategory] = useState<{ cat: any | null } | null>(null);

  const categories: any[] = useMemo(() => sortByOrder((categoriesQ.data as any[]) ?? []), [categoriesQ.data]);
  const items: any[] = (itemsQ.data as any[]) ?? [];
  const groups: any[] = (groupsQ.data as any[]) ?? [];
  const onSale = items.filter(itemAvailable).length;

  const isLoading = categoriesQ.isLoading || itemsQ.isLoading;
  const error = categoriesQ.error || itemsQ.error;
  const refreshing = categoriesQ.isFetching || itemsQ.isFetching || groupsQ.isFetching;
  const refetchAll = () => {
    void categoriesQ.refetch();
    void itemsQ.refetch();
    void groupsQ.refetch();
    void groupsByItemQ.refetch();
  };

  const tabs: { key: TabKey; label: string; n?: number }[] = [
    { key: "items", label: vi ? "Món" : "Items", n: isLoading ? undefined : items.length },
    { key: "categories", label: vi ? "Danh mục" : "Categories", n: isLoading ? undefined : categories.length },
    { key: "options", label: vi ? "Tùy chọn" : "Options", n: groupsQ.isLoading ? undefined : groups.length },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={vi ? "Thực đơn" : "Menu"}
        description={
          isLoading
            ? vi ? "Đang tải…" : "Loading…"
            : vi
              ? `${onSale} món đang bán · ${items.length - onSale} đã ẩn · ${categories.length} danh mục`
              : `${onSale} on sale · ${items.length - onSale} hidden · ${categories.length} categories`
        }
        actions={
          <>
            <Button variant="outline" onClick={refetchAll} disabled={refreshing} aria-label={vi ? "Làm mới" : "Refresh"}>
              <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
              <span className="hidden sm:inline">{vi ? "Làm mới" : "Refresh"}</span>
            </Button>
            <Button onClick={() => setProduct({ item: null })} disabled={isLoading || categories.length === 0}>
              <Plus className="h-4 w-4" />
              {vi ? "Thêm món" : "Add item"}
            </Button>
          </>
        }
      />

      {error ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-destructive">
            {vi ? "Không tải được thực đơn" : "Could not load the menu"}: {(error as Error).message}
          </p>
          <Button variant="outline" onClick={refetchAll}>
            <RefreshCw className="h-4 w-4" />
            {vi ? "Thử lại" : "Retry"}
          </Button>
        </div>
      ) : (
        <>
          <div role="tablist" aria-label={vi ? "Thực đơn" : "Menu"} className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 sm:inline-grid sm:w-auto">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={cn(
                  "h-11 whitespace-nowrap rounded-lg px-2 text-sm font-semibold transition-colors sm:px-4",
                  tab === t.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
                {t.n !== undefined && <span className="ml-1.5 text-xs font-medium tabular-nums opacity-70">{t.n}</span>}
              </button>
            ))}
          </div>

          <div role="tabpanel" className="@container">
            {tab === "items" && (
              <ItemsTab
                categories={categories}
                items={items}
                groupsByItem={groupsByItemQ.data}
                isLoading={isLoading}
                vi={vi}
                focus={focus}
                onEdit={(item, categoryId) => setProduct({ item, categoryId })}
                onAddCategory={() => setCategory({ cat: null })}
              />
            )}
            {tab === "categories" && (
              <CategoriesTab
                categories={categories}
                items={items}
                isLoading={isLoading}
                vi={vi}
                onAdd={() => setCategory({ cat: null })}
                onEdit={(cat) => setCategory({ cat })}
                onShowItems={(categoryId) => {
                  setFocus((f) => ({ categoryId, n: (f?.n ?? 0) + 1 }));
                  setTab("items");
                }}
              />
            )}
            {tab === "options" && <ModifierGroupsPanel vi={vi} groupsByItem={groupsByItemQ.data} />}
          </div>
        </>
      )}

      {product && (
        <ProductDialog
          open
          onOpenChange={(v) => !v && setProduct(null)}
          categories={categories}
          allModifierGroups={groups}
          initial={product.item ?? undefined}
          defaultCategoryId={product.categoryId}
          vi={vi}
        />
      )}
      {category && (
        <CategoryDialog
          open
          onOpenChange={(v) => !v && setCategory(null)}
          initial={category.cat ?? undefined}
        />
      )}
    </div>
  );
}
