"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Package, PackageMinus, PackagePlus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@restai/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@restai/ui/components/dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PageHeader } from "@/components/page-header";
import { useDeleteInventoryItem, useInventoryItems } from "@/hooks/use-inventory";
import { useBranchSettings } from "@/hooks/use-settings";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";
import { DEFAULT_FILTERS, ItemsTab, passState, type StockFilters } from "./_components/items-tab";
import { ItemDialog } from "./_components/item-dialog";
import { ItemPanel } from "./_components/item-panel";
import { MovementsTab } from "./_components/movements-tab";
import { RecipesTab } from "./_components/recipes-tab";
import { RecipeDialog } from "./_components/recipe-dialog";
import { ReceiveTab } from "./_components/receive-tab";
import { IssueTab } from "./_components/issue-tab";
import { EMPTY_ISSUE, EMPTY_RECEIPT, addToCart } from "./_components/stock-shared";

type TabKey = "stock" | "receive" | "issue" | "movements" | "recipes";

function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

/** `key` theo chi nhánh: đổi chi nhánh là bỏ hết phiếu đang soạn / dòng đang chọn của chi nhánh cũ. */
export default function InventoryPage() {
  const branchId = useAuthStore((s) => s.selectedBranchId);
  return <Inventory key={branchId ?? "none"} />;
}

/**
 * Trang Kho hàng (Đợt 4, mẫu 03). Năm tab: Tồn kho · Nhập · Xuất · Biến động · Công thức.
 *
 * ⚠️ Trang KHÔNG tự cân bằng, KHÔNG quy đổi đơn vị, KHÔNG sửa thẳng số tồn. Âm kho thì
 * hiện nguyên số âm và dắt tới biến động của đúng thứ đó để lần ra món nào trừ.
 */
function Inventory() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const wide = useWide();

  const [tab, setTab] = useState<TabKey>("stock");
  const [filters, setFilters] = useState<StockFilters>(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState("");
  // Phiếu đang soạn nằm ở trang chứ không ở tab: qua tab khác coi tồn rồi quay lại
  // mà mất hết dòng đã quét là phải quét lại từ đầu.
  const [receipt, setReceipt] = useState(EMPTY_RECEIPT);
  const [issue, setIssue] = useState(EMPTY_ISSUE);
  const [itemForm, setItemForm] = useState<{ item: any | null } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<any | null>(null);
  const [recipeFor, setRecipeFor] = useState<{ id: string; name: string } | null>(null);

  const { data: branchData } = useBranchSettings();
  const itemsQ = useInventoryItems();
  const deleteItem = useDeleteInventoryItem();
  const items: any[] = (itemsQ.data as any[]) ?? [];
  const selected = items.find((it) => it.id === selectedId) ?? null;
  const nNeg = items.filter((it) => passState(it, "neg")).length;
  const nLow = items.filter((it) => passState(it, "low")).length;

  // Tổng quan bấm "Tồn thấp / âm kho" → vào thẳng danh sách cần xem (âm kho trước).
  const loaded = !!itemsQ.data;
  useEffect(() => {
    if (!loaded || new URLSearchParams(window.location.search).get("loc") !== "can-xem") return;
    setFilters({ ...DEFAULT_FILTERS, state: nNeg > 0 ? "neg" : "low" });
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  if (branchData && !(branchData as any).settings?.inventory_enabled) {
    return (
      <div className="space-y-4">
        <PageHeader title={vi ? "Kho hàng" : "Inventory"} />
        <div className="rounded-2xl border border-dashed border-border px-4 py-14 text-center">
          <Package className="mx-auto mb-3 h-10 w-10 text-muted-foreground" aria-hidden />
          <p className="mb-1 font-semibold">
            {vi ? "Chi nhánh này đang tắt quản lý kho" : "Inventory is off for this branch"}
          </p>
          <p className="mb-4 text-sm text-muted-foreground">
            {vi ? "Bật trong Cài đặt thì bán hàng mới tự trừ kho theo công thức." : "Turn it on in Settings to deduct stock on each sale."}
          </p>
          <Link href="/settings" className={buttonVariants({ variant: "outline" })}>
            {vi ? "Đi tới Cài đặt" : "Go to Settings"}
          </Link>
        </div>
      </div>
    );
  }

  const openHistory = (id: string) => {
    setHistoryId(id);
    setSelectedId(null);
    setTab("movements");
  };
  const startReceive = (item: any) => {
    setReceipt((d) => (d.lines.some((l) => l.itemId === item.id) ? d : { ...d, lines: addToCart(d.lines, item) }));
    setSelectedId(null);
    setTab("receive");
  };
  const startIssue = (item: any) => {
    setIssue((d) => (d.lines.some((l) => l.itemId === item.id) ? d : { ...d, lines: addToCart(d.lines, item) }));
    setSelectedId(null);
    setTab("issue");
  };

  const remove = async () => {
    if (!confirmDelete) return;
    try {
      const res: any = await deleteItem.mutateAsync(confirmDelete.id);
      // Máy chủ ẩn thay vì xoá khi nguyên liệu đã có lịch sử — nói đúng chuyện đã
      // xảy ra, đừng báo "đã xóa" cho một thứ vẫn còn trong DB.
      toast.success(res?.message ?? (vi ? "Đã xóa" : "Deleted"));
      const gone = confirmDelete.id;
      setReceipt((d) => ({ ...d, lines: d.lines.filter((l) => l.itemId !== gone) }));
      setIssue((d) => ({ ...d, lines: d.lines.filter((l) => l.itemId !== gone) }));
      if (historyId === gone) setHistoryId("");
      setSelectedId(null);
      setConfirmDelete(null);
    } catch (err) {
      toast.error(`${vi ? "Xóa không được" : "Delete failed"}: ${(err as Error).message}`);
    }
  };

  const tabs: { key: TabKey; label: string; n?: number }[] = [
    { key: "stock", label: vi ? "Tồn kho" : "Stock" },
    { key: "receive", label: vi ? "Nhập" : "Receive", n: receipt.lines.length },
    { key: "issue", label: vi ? "Xuất" : "Issue", n: issue.lines.length },
    { key: "movements", label: vi ? "Biến động" : "Movements" },
    { key: "recipes", label: vi ? "Công thức" : "Recipes" },
  ];

  const hardError = !!itemsQ.error && !itemsQ.data;

  const panel = selected && (
    <ItemPanel
      key={selected.id}
      item={selected}
      vi={vi}
      onClose={() => setSelectedId(null)}
      onEdit={() => setItemForm({ item: selected })}
      onReceive={() => startReceive(selected)}
      onIssue={() => startIssue(selected)}
      onHistory={() => openHistory(selected.id)}
    />
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title={vi ? "Kho hàng" : "Inventory"}
        description={
          itemsQ.isLoading
            ? vi ? "Đang tải…" : "Loading…"
            : vi
              ? `${items.length} nguyên liệu · ${nNeg} âm kho · ${nLow} hết hoặc dưới tối thiểu`
              : `${items.length} ingredients · ${nNeg} negative · ${nLow} out or below min`
        }
        actions={
          <>
            <Button variant="outline" onClick={() => itemsQ.refetch()} disabled={itemsQ.isFetching} aria-label={vi ? "Làm mới" : "Refresh"}>
              <RefreshCw className={cn("h-4 w-4", itemsQ.isFetching && "animate-spin")} />
            </Button>
            <Button variant="outline" onClick={() => setTab("receive")} disabled={!itemsQ.data}>
              <PackagePlus className="h-4 w-4" />
              {vi ? "Nhập kho" : "Receive"}
            </Button>
            <Button variant="outline" onClick={() => setTab("issue")} disabled={!itemsQ.data}>
              <PackageMinus className="h-4 w-4" />
              {vi ? "Xuất kho" : "Issue"}
            </Button>
          </>
        }
      />

      {itemsQ.error && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-destructive">
            {hardError
              ? `${vi ? "Không tải được kho" : "Could not load inventory"}: ${(itemsQ.error as Error).message}`
              : vi ? "Không làm mới được — đang hiện số tồn cũ." : "Couldn't refresh — showing older stock."}
          </p>
          <Button variant="outline" onClick={() => itemsQ.refetch()}>
            <RefreshCw className="h-4 w-4" />
            {vi ? "Thử lại" : "Retry"}
          </Button>
        </div>
      )}

      {!hardError && (
        <>
          <div className="-mx-1 overflow-x-auto overflow-y-hidden px-1 [scrollbar-width:none]">
            <div role="tablist" aria-label={vi ? "Kho hàng" : "Inventory"} className="flex w-max min-w-full gap-0.5 rounded-xl bg-muted p-1 sm:min-w-0">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "h-11 flex-1 whitespace-nowrap rounded-lg px-1.5 text-sm font-semibold transition-colors sm:px-4",
                    tab === t.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.label}
                  {!!t.n && (
                    <span className="ml-1 inline-block min-w-5 rounded-full bg-primary px-1 text-center text-xs font-bold tabular-nums text-primary-foreground">
                      {t.n}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div role="tabpanel" className="@container">
            {tab === "stock" && (
              <div className={cn("grid grid-cols-1 gap-4", wide && selected && "grid-cols-[minmax(0,1fr)_24rem] items-start")}>
                <ItemsTab
                  items={items}
                  isLoading={itemsQ.isLoading}
                  vi={vi}
                  filters={filters}
                  setFilters={setFilters}
                  selectedId={selectedId}
                  onSelect={(it) => setSelectedId((cur) => (cur === it.id ? null : it.id))}
                  onNewItem={() => setItemForm({ item: null })}
                  onEditItem={(item) => setItemForm({ item })}
                  onHistory={(it) => openHistory(it.id)}
                  onDelete={setConfirmDelete}
                />
                {wide && panel && (
                  <aside className="sticky top-4 flex max-h-[calc(100dvh-14rem)] min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                    {panel}
                  </aside>
                )}
              </div>
            )}
            {tab === "receive" && <ReceiveTab items={items} draft={receipt} setDraft={setReceipt} vi={vi} />}
            {tab === "issue" && <IssueTab items={items} draft={issue} setDraft={setIssue} vi={vi} />}
            {tab === "movements" && <MovementsTab items={items} itemId={historyId} onItem={setHistoryId} vi={vi} />}
            {tab === "recipes" && <RecipesTab items={items} onOpenRecipe={setRecipeFor} vi={vi} />}
          </div>
        </>
      )}

      <Dialog open={!wide && tab === "stock" && !!selected && !itemForm} onOpenChange={(v) => !v && setSelectedId(null)}>
        <DialogContent className="flex max-h-[90dvh] max-w-lg flex-col gap-0 overflow-hidden p-0 [&>button:last-child]:hidden">
          <DialogTitle className="sr-only">{selected?.name}</DialogTitle>
          {!wide && panel}
        </DialogContent>
      </Dialog>

      <ItemDialog open={!!itemForm} onOpenChange={(open) => !open && setItemForm(null)} item={itemForm?.item} />
      <RecipeDialog open={!!recipeFor} onOpenChange={(open) => !open && setRecipeFor(null)} menuItem={recipeFor} items={items} />
      {confirmDelete && (
        <ConfirmDialog
          open
          onOpenChange={(v) => !v && setConfirmDelete(null)}
          title={vi ? `Xóa “${confirmDelete.name}”?` : `Delete “${confirmDelete.name}”?`}
          description={
            vi
              ? "Nguyên liệu đã có phiếu kho hoặc nằm trong công thức thì chỉ được ẩn đi, lịch sử vẫn giữ. Chưa dùng lần nào thì xóa hẳn."
              : "Ingredients with history or recipes are hidden, not erased. Unused ones are deleted for good."
          }
          onConfirm={remove}
          loading={deleteItem.isPending}
        />
      )}
    </div>
  );
}
