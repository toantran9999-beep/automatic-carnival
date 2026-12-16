"use client";

import { useUiFallback } from "@/lib/ui-fallback";
import { LegacyTablesPage } from "./_legacy/tables-page";
import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@restai/ui/components/button";
import { Tabs, TabsList, TabsTrigger } from "@restai/ui/components/tabs";
import {
  Plus,
  RefreshCw,
  LayoutGrid,
  Map as MapIcon,
  Printer,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useWebSocket } from "@/hooks/use-websocket";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";
import type { WsMessage } from "@restai/types";
import { toast } from "sonner";
import { apiFetch } from "@/lib/fetcher";
import {
  useTables,
  useUpdateTableStatus,
  useDeleteTable,
  useSpaces,
  useVoidTableSession,
  useTakeawayOrders,
  useVoidTakeaway,
  type TakeawayOrder,
} from "@/hooks/use-tables";
import { useQueryClient } from "@tanstack/react-query";
import { ShoppingBag } from "lucide-react";
import { formatCurrency, formatElapsed } from "@/lib/utils";
import { useNow } from "@/hooks/use-now";
import { PosPaymentDialog } from "../pos/_components/pos-payment-dialog";
import type { PosCartItem } from "../pos/page";
import { useBranchSettings } from "@/hooks/use-settings";
import { usePrefetchPosMenu } from "@/hooks/use-menu";
import { PageHeader } from "@/components/page-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FloorLiveMap } from "./_components/floor-planner-view";
import { GridView, CARD_GRID, type TableSection } from "./_components/grid-view";
import { CARD_TONE, StatusPill, clockTime } from "./_components/table-card";
import { ActionsMenu } from "@/components/actions-menu";
import { HistoryDialog } from "./_components/history-dialog";
import { TableOperationsDialog } from "./_components/table-operations-dialog";
import { canTouchLiveOps } from "@/lib/roles";
import { buildTablePayment, type TablePayment } from "@/lib/table-payment";
import { perfStart } from "@/lib/perf";

/** Id giả cho tab "Mang về" — không phải khu vực thật trong DB. */
const TAKEAWAY_TAB = "__takeaway__";

type StatusFilter = "all" | "busy" | "free" | "unprinted";
const isBusy = (t: any) => !!t.activeSession;
const isFree = (t: any) => !t.activeSession && t.status === "available";
const isUnprinted = (t: any) => (t.activeSession?.printIssue ?? "none") !== "none";
const FILTER_TEST: Record<StatusFilter, (t: any) => boolean> = {
  all: () => true,
  busy: isBusy,
  free: isFree,
  unprinted: isUnprinted,
};

/** Đơn mở từ trước 0h hôm nay (giờ máy) — treo qua đêm là có chuyện, phải nổi lên. */
function isFromEarlierDay(iso: string, now: number): boolean {
  return new Date(iso).toDateString() !== new Date(now).toDateString();
}

function TablesPageNew() {
  const { t, lang } = useTranslation();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("all");
  const [viewMode, setViewMode] = useState<"grid" | "planner">("grid");
  /** Lọc theo trạng thái — áp trong khu đang chọn. Không áp cho tab Mang về. */
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: "table" | "space"; id: string; name: string } | null>(null);
  const [historyDialog, setHistoryDialog] = useState<any>(null);
  const [operationsDialog, setOperationsDialog] = useState<any>(null);
  const { accessToken, selectedBranchId, user } = useAuthStore();
  // Chỉ admin/quản lý mới quản lý cấu trúc bàn (thêm/sửa/xóa bàn & khu vực). Thu ngân/phục vụ chỉ vận hành.
  const canManageTables = !!user && ["super_admin", "org_admin", "branch_manager"].includes(user.role);
  // ⚠️ NGƯỢC DẤU với canManageTables: quản lý/admin CHỈ XEM dữ liệu đang bán hàng
  // (mở bàn, thanh toán, huỷ, gộp/tách). Thao tác phải làm từ tài khoản chi nhánh.
  const canOperate = canTouchLiveOps(user?.role);

  const [voidConfirm, setVoidConfirm] = useState<any>(null);
  const voidSession = useVoidTableSession();

  // Mang về (thẻ động)
  const qc = useQueryClient();
  const { data: takeawayOrders } = useTakeawayOrders();
  const voidTakeaway = useVoidTakeaway();
  const [takeawayPay, setTakeawayPay] = useState<TakeawayOrder | null>(null);
  const [takeawayVoid, setTakeawayVoid] = useState<TakeawayOrder | null>(null);
  const takeawayList: TakeawayOrder[] = takeawayOrders ?? [];

  const takeawayCart: PosCartItem[] = (takeawayPay?.items ?? []).map((i) => ({
    lineId: i.id,
    menuItemId: i.menuItemId,
    name: i.name,
    imageUrl: null,
    unitPrice: i.unitPrice,
    quantity: i.quantity,
    notes: i.notes,
    unit: (i as any).unit,
    modifiers: i.modifiers,
  }));

  const handleTakeawayVoid = () => {
    if (!takeawayVoid) return;
    voidTakeaway.mutate(takeawayVoid.id, {
      onSuccess: () => {
        toast.success(lang === "vi" ? "Đã hủy đơn mang về (đã ghi log)" : "Takeaway voided (logged)");
        setTakeawayVoid(null);
      },
      onError: (e: any) => toast.error(e?.message || "Error"),
    });
  };

  const handleCardClick = useCallback((table: any) => {
    perfStart("mo-ban");
    router.push(`/pos?tableId=${table.id}&tableNumber=${table.number}`);
  }, [router]);

  /**
   * In lại phiếu đặt món của cả bàn — lệnh đi ra TRẠM QUẦY, không in trên máy này.
   *
   * Trước đây không có đường nào lấy lại phiếu đặt món đã mất: máy quầy rớt mạng
   * hay máy in nuốt tờ giấy là coi như xong, chỉ còn cách vào màn Bếp bấm in trên
   * đúng máy có máy in.
   */
  const handleReprint = useCallback(async (table: any) => {
    const sessionId = table?.activeSession?.id;
    if (!sessionId) return;
    try {
      const res = await apiFetch<{ orders: number }>(`/api/orders/session/${sessionId}/reprint`, {
        method: "POST",
      });
      toast.success(
        lang === "vi"
          ? `Đã gửi ${res?.orders ?? 0} phiếu ra Trạm quầy`
          : `Sent ${res?.orders ?? 0} ticket(s) to the counter station`,
      );
    } catch (e: any) {
      toast.error(e?.message || "Error");
    }
  }, [lang]);

  const handleVoidConfirm = () => {
    const sessionId = voidConfirm?.activeSession?.id;
    if (!sessionId) return;
    voidSession.mutate(sessionId, {
      onSuccess: () => {
        toast.success(lang === "vi" ? "Đã hủy & giải phóng bàn (đã ghi log)" : "Table voided & freed (logged)");
        setVoidConfirm(null);
      },
      onError: (e: any) => toast.error(e?.message || "Error"),
    });
  };

  // Data hooks
  const { data: spacesData, isLoading: spacesLoading } = useSpaces();
  const { data: tablesData, isLoading: tablesLoading, error, refetch } = useTables();
  const updateTableStatus = useUpdateTableStatus();
  const deleteTable = useDeleteTable();
  const { data: branchSettingsData } = useBranchSettings();

  /**
   * Thanh toán bàn NGAY TẠI ĐÂY, giống đơn mang về.
   *
   * ⚠️ Trước đây nút này nhảy sang `/pos?...&pay=1`: máy quầy phải dựng nguyên màn
   * bán hàng (lưới thực đơn có ảnh, giỏ, 7 truy vấn) chỉ để mở một hộp thoại, rồi
   * thu xong lại dựng lại cả sơ đồ bàn — anh Toàn báo "cực kỳ chậm" (26/11/2026).
   * Máy chủ trả phiên bàn ~10ms, nên giờ chỉ hỏi đúng phiên bàn đó rồi mở hộp thoại.
   *
   * Phần tính tiền là `buildTablePayment` — CÙNG hàm màn bán hàng dùng.
   */
  const [tablePay, setTablePay] = useState<TablePayment | null>(null);
  const [payingTableId, setPayingTableId] = useState<string | null>(null);
  const handlePay = useCallback(async (table: any) => {
    if (payingTableId) return;
    perfStart("mo-thanh-toan");
    setPayingTableId(table.id);
    try {
      const session = await qc.fetchQuery({
        // Đúng khoá cache của useTableActiveSession — màn bán hàng dùng lại được.
        queryKey: ["tables", table.id, "active-session"],
        queryFn: () => apiFetch<{ session: any; orders: any[] }>(`/api/tables/${table.id}/active-session`),
        staleTime: 0,
      });
      const taxRate = (branchSettingsData as any)?.tax_rate ?? 1000;
      const pay = buildTablePayment(session, taxRate);
      if (!pay) {
        toast.info(lang === "vi" ? "Bàn này không còn món nào chưa thanh toán" : "Nothing left to pay on this table");
        void refetch();
        return;
      }
      setTablePay(pay);
    } catch (e: any) {
      toast.error(e?.message || "Error");
    } finally {
      setPayingTableId(null);
    }
  }, [payingTableId, qc, branchSettingsData, lang, refetch]);

  // Hâm nóng màn Bán hàng ngay khi trang Bàn ăn hiện ra — nhân viên đứng ở đây giữa
  // hai lượt khách, tận dụng lúc rảnh để tải sẵn cả MÃ TRANG lẫn THỰC ĐƠN. Bấm vô bàn
  // lúc đó chỉ còn phải chờ đúng phiên của bàn đó thay vì 6 lượt gọi + tải mã trang.
  const prefetchPosMenu = usePrefetchPosMenu();
  useEffect(() => {
    router.prefetch("/pos");
    prefetchPosMenu();
  }, [router, prefetchPosMenu]);

  const spaces: any[] = spacesData ?? [];
  const allTables: any[] = tablesData?.tables ?? [];
  const isLoading = spacesLoading || tablesLoading;

  const isTakeawayTab = activeTab === TAKEAWAY_TAB;
  // Đồng hồ cho thẻ mang về — chỉ chạy khi đang đứng ở tab đó, kẻo cứ 30 giây lại
  // dựng lại cả trang Bàn ăn trong khi không ai nhìn danh sách mang về.
  const takeawayNow = useNow(isTakeawayTab);

  const zoneTables = useMemo(() => {
    // Chặn sớm: id giả sẽ rơi vào nhánh so space_id ở cuối và lọc ra mảng rỗng vô nghĩa
    if (activeTab === TAKEAWAY_TAB) return [];
    if (activeTab === "all") return allTables;
    if (activeTab === "unassigned") return allTables.filter((t: any) => !t.space_id);
    return allTables.filter((t: any) => t.space_id === activeTab);
  }, [allTables, activeTab]);

  const filteredTables = useMemo(
    () => zoneTables.filter(FILTER_TEST[statusFilter]),
    [zoneTables, statusFilter]
  );

  // Số trên từng nút lọc — đếm trong khu đang đứng, khớp với thứ sẽ hiện ra khi bấm.
  const filterCounts = {
    all: zoneTables.length,
    busy: zoneTables.filter(isBusy).length,
    free: zoneTables.filter(isFree).length,
    unprinted: zoneTables.filter(isUnprinted).length,
  };

  const busyTables = allTables.filter(isBusy);
  const counts = {
    total: allTables.length,
    busy: busyTables.length,
    reserved: allTables.filter((t: any) => t.status === "reserved").length,
    // Tiền đang nằm trên các bàn chưa thu — cùng con số in to trên từng thẻ.
    waiting: busyTables.reduce((s: number, t: any) => s + (Number(t.activeSession?.total) || 0), 0),
  };

  /**
   * Danh sách cho nút chọn khu vực: mỗi khu kèm "trống/tổng" để phục vụ nhìn một cái
   * là biết nên xếp khách vào đâu — thứ dãy tab không làm được.
   *
   * ⚠️ "Chưa phân khu vực" LUÔN có mặt, kể cả khi đang không có bàn nào: chủ quán coi
   * đây là một khu thật (khu hỗn hợp — khách muốn ngồi gần quán vẫn xếp vào đây),
   * không phải chỗ chứa tạm. Đừng ẩn nó đi cho "gọn".
   */
  const zoneOptions = useMemo(() => {
    const stat = (list: any[]) => ({
      free: list.filter((t: any) => t.status === "available").length,
      total: list.length,
    });
    return [
      ...spaces.map((space: any) => ({
        id: space.id,
        name: space.name,
        ...stat(allTables.filter((t: any) => t.space_id === space.id)),
      })),
      {
        id: "unassigned",
        name: t("tables.unassigned"),
        ...stat(allTables.filter((t: any) => !t.space_id)),
      },
    ];
  }, [spaces, allTables, t]);

  const activeZone = zoneOptions.find((z) => z.id === activeTab);

  /**
   * "Tất cả" chia theo khu, mỗi khu một tiêu đề — nhìn là biết bàn nào nằm đâu,
   * đúng thứ tự khu trong Cài đặt. Đứng trong một khu thì chỉ một lưới trơn
   * (tên khu đã sáng trên tab), kèm mô tả/tầng của khu nếu có.
   */
  const sections: TableSection[] = useMemo(() => {
    if (activeTab === "all") {
      const list: TableSection[] = spaces.map((space: any) => ({
        key: space.id,
        title: space.name,
        tables: filteredTables.filter((t: any) => t.space_id === space.id),
      }));
      const rest = filteredTables.filter((t: any) => !spaces.some((sp: any) => sp.id === t.space_id));
      list.push({ key: "unassigned", title: spaces.length ? t("tables.unassigned") : undefined, tables: rest });
      return list;
    }
    const space = spaces.find((sp: any) => sp.id === activeTab);
    const note = space
      ? [space.floor_number ? `${t("tables.floor")} ${space.floor_number}` : "", space.description || ""]
          .filter(Boolean)
          .join(" · ")
      : "";
    return [{ key: activeTab, title: note ? activeZone?.name : undefined, note: note || undefined, tables: filteredTables }];
  }, [activeTab, spaces, filteredTables, activeZone?.name, t]);

  /**
   * Kéo tab khu đang chọn vào giữa tầm nhìn. Không có nó thì mở lại trang lúc đang
   * đứng ở một khu nằm cuối dãy, nhân viên chỉ thấy hàng tab bắt đầu từ đầu và tưởng
   * mình đang xem "Tất cả Bàn" — nhìn thiếu bàn mà không hiểu vì sao.
   *
   * ⚠️ TUYỆT ĐỐI không dùng `scrollIntoView` ở đây: nó cuộn MỌI khung cha, không
   * riêng khung này. Khung <main> của app có `overflow-y-auto`, mà luật CSS là khoá
   * một chiều thì chiều kia tự thành cuộn được — nên nó kéo lệch NGANG CẢ TRANG
   * (tiêu đề bị cắt cụt bên trái). Đã mắc đúng lỗi này rồi. Đặt thẳng `scrollLeft`
   * thì chỉ động vào đúng khung này, không có đường nào lan ra ngoài.
   */
  const zoneScrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!activeZone) return;
    const box = zoneScrollRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-zone-tab="${activeZone.id}"]`);
    if (!box || !el) return;
    box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
  }, [activeZone?.id]);

  // Bàn đổi trạng thái / mở / đóng phiên ở máy khác → tải lại sơ đồ bàn.
  const handleWsMessage = useCallback((msg: WsMessage) => {
    if (
      msg.type === "table:status" ||
      msg.type === "session:started" ||
      msg.type === "session:ended" ||
      msg.type === "table:layout_changed"
    ) {
      void refetch();
    }
  }, [refetch]);

  useWebSocket(
    selectedBranchId ? [`branch:${selectedBranchId}`] : [],
    handleWsMessage,
    accessToken || undefined
  );

  const handleStatusChange = (tableId: string, newStatus: string) => {
    updateTableStatus.mutate({ id: tableId, status: newStatus });
  };

  // Chỉ còn xoá BÀN ở màn này. Xoá KHU đã chuyển sang Cài đặt → Sơ đồ bàn.
  const handleDelete = () => {
    if (!deleteConfirm) return;
    deleteTable.mutate(deleteConfirm.id, {
      onSuccess: () => setDeleteConfirm(null),
    });
  };

  if (error) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">{t("tables.title")}</h1>
        </div>
        <div className="p-4 rounded-lg border border-destructive/50 bg-destructive/5 flex items-center justify-between">
          <p className="text-sm text-destructive">
            {t("tables.errorLoad")}: {(error as Error).message}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4 mr-2" />
            {t("common.retry")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title={t("tables.title")}
        description={
          isLoading
            ? t("common.loading")
            : lang === "vi"
            ? `${counts.busy}/${counts.total} bàn đang dùng · ${formatCurrency(counts.waiting)} chờ tính tiền${counts.reserved ? ` · ${counts.reserved} đã đặt` : ""}`
            : `${counts.busy}/${counts.total} tables in use · ${formatCurrency(counts.waiting)} to collect${counts.reserved ? ` · ${counts.reserved} reserved` : ""}`
        }
        actions={
          <>
            <div className="flex rounded-xl border p-0.5" role="group" aria-label={lang === "vi" ? "Kiểu xem" : "View"}>
              <Button
                variant={viewMode === "grid" ? "default" : "ghost"}
                size="icon"
                className="rounded-[10px]"
                aria-label={lang === "vi" ? "Lưới thẻ" : "Grid"}
                aria-pressed={viewMode === "grid"}
                onClick={() => setViewMode("grid")}
              >
                <LayoutGrid className="h-4 w-4" />
              </Button>
              <Button
                variant={viewMode === "planner" ? "default" : "ghost"}
                size="icon"
                className="rounded-[10px]"
                aria-label={lang === "vi" ? "Sơ đồ" : "Floor plan"}
                aria-pressed={viewMode === "planner"}
                onClick={() => setViewMode("planner")}
              >
                <MapIcon className="h-4 w-4" />
              </Button>
            </div>
            {/* Việc SẮP XẾP chỗ (thêm khu, thêm bàn, kéo vị trí) đã dọn hết sang
                Cài đặt → Sơ đồ bàn, để chỉ còn MỘT nơi làm việc đó. Màn này giữ
                đúng vai trò bán hàng. */}
            {canManageTables && (
              <Button variant="outline" onClick={() => router.push("/settings/floor")}>
                <LayoutGrid className="h-4 w-4 mr-2" />
                {t("settings.tabFloor", "Sơ đồ bàn")}
              </Button>
            )}
            {canOperate && (
              <Button onClick={() => router.push("/pos?takeout=1")}>
                <ShoppingBag className="h-4 w-4 mr-2" />
                {lang === "vi" ? "Đơn mang về" : "Takeaway"}
              </Button>
            )}
          </>
        }
      />

      {/* Nói thẳng vì sao thiếu nút, thay vì để quản lý đi tìm nút đã bị ẩn. */}
      {!canOperate && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200">
          {lang === "vi"
            ? "Chế độ chỉ xem — thao tác bán hàng (mở bàn, thanh toán, hủy, gộp/tách) phải dùng tài khoản chi nhánh đăng nhập tại quầy."
            : "View only — sales actions must be done from the branch account at the counter."}
        </p>
      )}

      {/* Hàng điều khiển: Mang về · Tất cả Bàn · Khu A 4/8 · Khu B 2/6 · …
          MỘT dải liền mạch, trượt ngang, dùng TRỌN bề ngang.

          ⚠️ Đừng ghim (sticky) mấy mục đầu cho "luôn bấm được": phần ghim chiếm chỗ
          VĨNH VIỄN của vùng trượt. Điện thoại rộng ~340px thì riêng "Mang về" +
          "Tất cả Bàn" đã ăn ~240px, không còn chỗ nào cho khu vực — đã mắc lỗi này
          một lần, màn rộng không lộ ra. Cũng đừng nhét nút bấm nào vào hàng này. */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="relative">
          <div
            ref={zoneScrollRef}
            className="flex items-center overflow-x-auto pr-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <TabsList className="h-12 shrink-0">
              <TabsTrigger value={TAKEAWAY_TAB} className="h-10 gap-1.5 px-4 text-sm font-semibold">
                <ShoppingBag className="h-4 w-4" />
                {lang === "vi" ? "Mang về" : "Takeaway"}
                {/* Số đơn hiện ngay trên nhãn để đứng ở khu nào cũng biết còn đơn chưa thu tiền */}
                {takeawayList.length > 0 && (
                  <span className="rounded-full bg-primary/15 px-1.5 text-xs font-bold tabular-nums text-accent-text">
                    {takeawayList.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="all" className="h-10 px-4 text-sm font-semibold">
                {t("tables.all")}
              </TabsTrigger>
              {zoneOptions.map((zone) => (
                <TabsTrigger
                  key={zone.id}
                  value={zone.id}
                  data-zone-tab={zone.id}
                  className="h-10 gap-1.5 px-4 text-sm font-semibold"
                >
                  {zone.name}
                  {/* Số bàn TRỐNG/tổng của khu — nhìn là biết nên xếp khách vào đâu */}
                  <span className="text-xs font-medium tabular-nums opacity-70">
                    {zone.free}/{zone.total}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {/* Vệt mờ mép phải: báo còn khu phía sau mà không tốn thêm chỗ */}
          <div className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-background to-transparent" />
        </div>

        {/* Lọc theo trạng thái trong khu đang đứng (không áp cho Mang về).
            Thay công tắc "Có hóa đơn" cũ (= "Đang dùng") và thêm "CHƯA IN" để
            gom ngay những bàn mất phiếu đặt món. */}
        {!isTakeawayTab && !isLoading && (
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={lang === "vi" ? "Lọc bàn" : "Filter tables"}>
            {([
              ["all", lang === "vi" ? "Tất cả" : "All"],
              ["busy", lang === "vi" ? "Đang dùng" : "In use"],
              ["free", lang === "vi" ? "Trống" : "Free"],
              ["unprinted", lang === "vi" ? "CHƯA IN" : "NOT PRINTED"],
            ] as const).map(([key, label]) => {
              const on = statusFilter === key;
              const alarm = key === "unprinted" && filterCounts.unprinted > 0;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setStatusFilter(key)}
                  className={cn(
                    "inline-flex h-11 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-sm font-semibold transition-colors",
                    on
                      ? alarm
                        ? "border-destructive bg-destructive text-destructive-foreground"
                        : "border-primary bg-primary/10 text-accent-text"
                      : alarm
                      ? "border-destructive/60 text-destructive hover:bg-destructive/10"
                      : "border-border text-muted-foreground hover:bg-muted"
                  )}
                >
                  {key === "unprinted" && <Printer className="h-4 w-4" />}
                  {label}
                  <span className="tabular-nums opacity-80">{filterCounts[key]}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Mang về — khu riêng, thay chỗ lưới bàn khi đang đứng ở tab này */}
        {isTakeawayTab ? (
          <div className="mt-4">
            {takeawayList.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border-[1.5px] border-dashed px-4 py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  {lang === "vi" ? "Chưa có đơn mang về đang mở." : "No open takeaway orders."}
                </p>
                {canOperate && (
                  <Button variant="outline" onClick={() => router.push("/pos?takeout=1")}>
                    <Plus className="h-4 w-4 mr-1" />
                    {lang === "vi" ? "Đơn mang về" : "New takeaway"}
                  </Button>
                )}
              </div>
            ) : (
              <div className={CARD_GRID}>
                {takeawayList.map((o) => {
                  const overnight = !!o.created_at && isFromEarlierDay(o.created_at, takeawayNow);
                  const tone = overnight ? "alert" : "busy";
                  return (
                    <div
                      key={o.id}
                      className={cn(
                        "relative flex select-none flex-col gap-2 overflow-hidden rounded-2xl border-[1.5px] p-3 pl-3.5",
                        CARD_TONE[tone].card
                      )}
                    >
                      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5", CARD_TONE[tone].bar)} />
                      <div className="-mr-1.5 -mt-1.5 flex items-start justify-between gap-1">
                        <p className="min-w-0 pt-1.5 leading-none">
                          <span className="text-[1.5rem] font-black tracking-tight tabular-nums">#{o.order_number}</span>
                        </p>
                        {canOperate && (
                          <ActionsMenu
                            label={t("common.actions")}
                            items={[{
                              key: "void",
                              label: lang === "vi" ? "Hủy đơn mang về" : "Void takeaway",
                              icon: XCircle,
                              destructive: true,
                              onSelect: () => setTakeawayVoid(o),
                            }]}
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <StatusPill tone={tone}>
                          {overnight
                            ? lang === "vi" ? "Từ hôm trước" : "Overnight"
                            : lang === "vi" ? "Chưa tính tiền" : "Unpaid"}
                        </StatusPill>
                        {/* Đơn mang về nằm đó tới khi thu tiền, treo lâu là dấu hiệu có chuyện */}
                        {o.created_at && (
                          <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                            {lang === "vi" ? "Từ" : "Since"} {clockTime(o.created_at)} · {formatElapsed(o.created_at, takeawayNow)}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs font-semibold text-foreground/80">
                        {o.customer_name || (lang === "vi" ? "Khách lẻ" : "Walk-in")}
                      </p>
                      {o.itemSummary && (
                        <p className="text-xs leading-relaxed text-foreground/70 line-clamp-2">{o.itemSummary}</p>
                      )}
                      <div className="mt-auto space-y-2">
                        <p className="text-lg font-extrabold leading-tight tabular-nums sm:text-xl">{formatCurrency(o.total)}</p>
                        {canOperate ? (
                          // flex-wrap: khung rộng thì 2 nút nằm ngang, thẻ hẹp (điện thoại)
                          // thì tự xuống 2 hàng — không nút nào bị bóp dưới 44px.
                          <div className="flex flex-wrap gap-2">
                            {/* Khách quay lại mua thêm: cộng vào ĐÚNG đơn này, giữ nguyên
                                số phiếu, thay vì phải mở một đơn mang về thứ hai. */}
                            <button
                              type="button"
                              onClick={() => router.push(`/pos?takeout=1&addToOrderId=${o.id}`)}
                              className="inline-flex h-11 flex-1 basis-[6.5rem] items-center justify-center gap-1 rounded-xl border-[1.5px] border-primary/50 px-3 text-sm font-bold text-accent-text transition-colors hover:bg-primary/10"
                            >
                              <Plus className="h-4 w-4" />
                              {lang === "vi" ? "Thêm món" : "Add items"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                perfStart("mo-thanh-toan");
                                setTakeawayPay(o);
                              }}
                              className="h-11 flex-1 basis-[6.5rem] rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
                            >
                              {lang === "vi" ? "Tính tiền" : "Take payment"}
                            </button>
                          </div>
                        ) : (
                          <p className="text-xs italic text-muted-foreground">
                            {lang === "vi" ? "Chế độ chỉ xem" : "View only"}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : viewMode === "planner" ? (
          <div className="mt-4">
            <FloorLiveMap
              tables={zoneTables}
              isDimmed={(tb) => !FILTER_TEST[statusFilter](tb)}
              canOperate={canOperate}
              onTableClick={handleCardClick}
            />
          </div>
        ) : (
          <GridView
            sections={sections}
            isLoading={isLoading}
            emptyText={
              statusFilter === "unprinted"
                ? lang === "vi" ? "Không có bàn nào mất phiếu." : "No table is missing a ticket."
                : lang === "vi" ? "Không có bàn nào ở mục này." : "No tables here."
            }
            canManage={canManageTables}
            canOperate={canOperate}
            statusChangePending={updateTableStatus.isPending}
            onHistory={setHistoryDialog}
            onOperations={setOperationsDialog}
            onDelete={(table) =>
              setDeleteConfirm({ type: "table", id: table.id, name: `${t("tables.title")} ${table.number}` })
            }
            onStatusChange={handleStatusChange}
            onCardClick={handleCardClick}
            onPay={handlePay}
            payingTableId={payingTableId}
            onVoid={setVoidConfirm}
            onReprint={handleReprint}
          />
        )}
      </Tabs>

      <ConfirmDialog
        open={!!deleteConfirm}
        onOpenChange={(open) => !open && setDeleteConfirm(null)}
        title={t("tables.confirmDelete")}
        description={t("tables.deleteTableConfirm")}
        onConfirm={handleDelete}
        loading={deleteTable.isPending}
      />
      <ConfirmDialog
        open={!!voidConfirm}
        onOpenChange={(open) => !open && setVoidConfirm(null)}
        title={lang === "vi" ? "Hủy bàn & hủy đơn chưa thanh toán?" : "Void table & cancel unpaid orders?"}
        description={
          lang === "vi"
            ? `Sẽ hủy các đơn CHƯA thanh toán của ${voidConfirm?.activeSession?.customerName || "bàn này"} và giải phóng bàn. Hành động được ghi log. Không hoàn tác được.`
            : "Cancels all UNPAID orders for this table and frees it. This action is logged and cannot be undone."
        }
        confirmLabel={lang === "vi" ? "Hủy bàn" : "Void"}
        onConfirm={handleVoidConfirm}
        loading={voidSession.isPending}
      />
      <ConfirmDialog
        open={!!takeawayVoid}
        onOpenChange={(open) => !open && setTakeawayVoid(null)}
        title={lang === "vi" ? "Hủy đơn mang về?" : "Void takeaway order?"}
        description={
          lang === "vi"
            ? `Hủy đơn #${takeawayVoid?.order_number || ""} (${formatCurrency(takeawayVoid?.total || 0)}). Hành động được ghi log, không hoàn tác.`
            : "Cancels this takeaway order. Logged, cannot be undone."
        }
        confirmLabel={lang === "vi" ? "Hủy đơn" : "Void"}
        onConfirm={handleTakeawayVoid}
        loading={voidTakeaway.isPending}
      />
      {takeawayPay && (
        <PosPaymentDialog
          open={!!takeawayPay}
          onOpenChange={(open) => !open && setTakeawayPay(null)}
          orderId={takeawayPay.id}
          orderNumber={takeawayPay.order_number}
          totalAmount={takeawayPay.total}
          taxAmount={takeawayPay.tax}
          cart={takeawayCart}
          customerName={takeawayPay.customer_name || undefined}
          onSuccess={() => {
            setTakeawayPay(null);
            qc.invalidateQueries({ queryKey: ["tables", "takeaway"] });
          }}
        />
      )}
      {tablePay && (
        <PosPaymentDialog
          open={!!tablePay}
          onOpenChange={(open) => !open && setTablePay(null)}
          orderId={tablePay.orderId}
          orderNumber={tablePay.orderNumber}
          totalAmount={tablePay.total}
          taxAmount={tablePay.tax}
          cart={tablePay.cart}
          onSuccess={() => {
            setTablePay(null);
            qc.invalidateQueries({ queryKey: ["tables"] });
            qc.invalidateQueries({ queryKey: ["sessions"] });
          }}
        />
      )}
      <HistoryDialog table={historyDialog} onClose={() => setHistoryDialog(null)} />
      <TableOperationsDialog
        table={operationsDialog}
        tables={allTables}
        open={!!operationsDialog}
        onOpenChange={(open) => !open && setOperationsDialog(null)}
      />
    </div>
  );
}

/**
 * Công tắc dự phòng (lib/ui-fallback.ts): máy bật "Bàn ăn kiểu cũ" thì dùng bản
 * trước Đợt 2. Xoá khi Đợt 2 chạy ổn.
 */
export default function TablesPage() {
  return useUiFallback("tables") ? <LegacyTablesPage /> : <TablesPageNew />;
}
