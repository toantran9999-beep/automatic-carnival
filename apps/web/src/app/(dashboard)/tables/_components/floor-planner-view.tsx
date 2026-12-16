"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import { cn, formatElapsed } from "@/lib/utils";
import { useNow } from "@/hooks/use-now";
import { useUpdateTablePosition } from "@/hooks/use-tables";
import { useTranslation } from "@/stores/lang-store";
import { PlanCanvas, layoutTables } from "./plan-canvas";
import { CARD_TONE, tableTone, tableToneLabel } from "./table-card";

/** Tiền gọn cho ô bàn nhỏ: 128.500đ → "128,5k", 1.860.000đ → "1,86tr". Số đủ ở dạng lưới. */
function shortMoney(cents: number, vi: boolean): string {
  const dong = Math.round((cents || 0) / 100);
  const fmt = (n: number, digits: number) =>
    n.toLocaleString(vi ? "vi-VN" : "en-US", { maximumFractionDigits: digits });
  if (dong >= 1_000_000) return `${fmt(dong / 1_000_000, 2)}${vi ? "tr" : "M"}`;
  if (dong >= 1_000) return `${fmt(dong / 1_000, 1)}k`;
  return fmt(dong, 0);
}

/**
 * Bàn ăn › Sơ đồ — bản đồ SỐNG cho thu ngân/phục vụ.
 *
 * Cùng ngôn ngữ với thẻ bàn (viền đứt = trống, viền liền + vạch màu = có khách,
 * đỏ = CHƯA IN) để nhìn sơ đồ hay nhìn lưới đều đọc như nhau.
 * Chạm bàn = mở màn Bán hàng (y như chạm thẻ). Thao tác khác (⋮) nằm ở dạng lưới.
 *
 * ⚠️ Màn này KHÔNG kéo được bàn — trước đây kéo được, vuốt xem sơ đồ giữa ca là dễ
 * lỡ tay dời bàn. Sắp chỗ là việc của quản lý ở Cài đặt › Sơ đồ bàn.
 */
export function FloorLiveMap({
  tables,
  isDimmed,
  canOperate = true,
  onTableClick,
}: {
  tables: any[];
  /** Bàn không khớp nút lọc đang chọn — vẫn vẽ (giữ hình sơ đồ) nhưng mờ đi. */
  isDimmed?: (table: any) => boolean;
  canOperate?: boolean;
  onTableClick: (table: any) => void;
}) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const now = useNow();
  const { items, tray } = useMemo(() => layoutTables(tables), [tables]);

  return (
    <PlanCanvas
      items={items}
      tray={tray}
      trayLabel={vi ? "Chưa xếp chỗ" : "Not placed yet"}
      onTap={canOperate ? (item) => onTableClick(item.table) : undefined}
      emptyText={t("dashboard.noTables")}
      hint={
        vi
          ? "Chạm bàn để mở · kéo nền để xem chỗ khác · 2 ngón hoặc lăn chuột để phóng to"
          : "Tap a table to open · drag to pan · pinch or scroll to zoom"
      }
      renderItem={(item) => {
        const table = item.table;
        const session = table.activeSession;
        const tone = tableTone(table);
        const bar = CARD_TONE[tone].bar;
        const dim = isDimmed?.(table) ?? false;
        return (
          <div
            className={cn(
              "relative flex h-full w-full flex-col items-center justify-center gap-0.5 overflow-hidden rounded-xl border-[1.5px] px-1 pl-2 shadow-sm transition-opacity",
              CARD_TONE[tone].card,
              // Ô trống nằm trên nền chấm: cần nền đặc để không chìm.
              tone === "free" && "bg-background",
              canOperate ? "cursor-pointer" : "cursor-default",
              dim && "opacity-30",
            )}
          >
            {bar && <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5", bar)} />}
            <span className="text-[1.375rem] font-black leading-none tracking-tight">{table.number}</span>
            {tone === "alert" ? (
              <span className="rounded-full bg-destructive px-1.5 text-[10px] font-bold leading-4 text-destructive-foreground">
                {tableToneLabel(table, vi, t)}
              </span>
            ) : session?.startedAt ? (
              <span className="text-[11px] font-semibold leading-none tabular-nums text-accent-text">
                {formatElapsed(session.startedAt, now)}
              </span>
            ) : tone === "free" ? (
              <span className="text-[11px] leading-none text-muted-foreground">
                {table.capacity} {vi ? "chỗ" : "seats"}
              </span>
            ) : (
              <span className="max-w-full truncate text-[10px] font-bold uppercase leading-none text-muted-foreground">
                {tableToneLabel(table, vi, t)}
              </span>
            )}
            {session && (
              <span className="text-xs font-extrabold leading-none tabular-nums">
                {shortMoney(session.total, vi)}
              </span>
            )}
          </div>
        );
      }}
    />
  );
}

/**
 * Màu theo KHU VỰC cho màn sắp chỗ. Cố ý KHÔNG dùng màu trạng thái: ở đây màu nói
 * "bàn này thuộc khu nào", không nói bàn có khách hay không (màn này không có dữ
 * liệu khách — xem settings/floor/page.tsx).
 */
const ZONE_TINTS = [
  "border-sky-500/60 bg-sky-500/15",
  "border-amber-500/60 bg-amber-500/15",
  "border-violet-500/60 bg-violet-500/15",
  "border-emerald-500/60 bg-emerald-500/15",
  "border-rose-500/60 bg-rose-500/15",
  "border-teal-500/60 bg-teal-500/15",
];
const ZONE_DOTS = ["bg-sky-500", "bg-amber-500", "bg-violet-500", "bg-emerald-500", "bg-rose-500", "bg-teal-500"];

/**
 * Cài đặt › Sơ đồ bàn — màn SẮP CHỖ của quản lý: kéo bàn, thả là tự lưu, bám lưới.
 * Chỉ nhận dữ liệu bố cục (id, số bàn, sức chứa, khu, vị trí).
 */
export function FloorPlannerView({
  tables,
  zoneOrder,
  onEdit,
}: {
  tables: any[];
  /** Thứ tự khu vực, để mỗi khu ăn một màu ổn định. */
  zoneOrder?: string[];
  /** Chạm (không kéo) một bàn → mở hộp sửa bàn. */
  onEdit?: (table: any) => void;
}) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const updatePosition = useUpdateTablePosition();
  const { items, tray } = useMemo(() => layoutTables(tables), [tables]);
  const zoneIndex = (name?: string) => {
    const i = zoneOrder?.indexOf(name ?? "") ?? -1;
    return i >= 0 ? i % ZONE_TINTS.length : -1;
  };

  return (
    <div className="flex flex-col gap-2">
      {zoneOrder && zoneOrder.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground">
          {zoneOrder.map((name, i) => (
            <span key={name} className="inline-flex items-center gap-1.5">
              <span className={cn("h-2.5 w-2.5 rounded-full", ZONE_DOTS[i % ZONE_DOTS.length])} />
              {name}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-border bg-background" />
            {t("tables.unassigned")}
          </span>
        </div>
      )}
      <PlanCanvas
        items={items}
        tray={tray}
        trayLabel={vi ? "Chưa xếp chỗ — kéo lên sơ đồ" : "Not placed — drag onto the plan"}
        showGridToggle
        onTap={onEdit ? (item) => onEdit(item.table) : undefined}
        onMove={(item, x, y) =>
          updatePosition.mutate(
            { id: item.id, x, y },
            {
              onError: (err: any) =>
                toast.error(err?.message || (vi ? "Chưa lưu được vị trí bàn" : "Could not save position")),
            },
          )
        }
        emptyText={t("dashboard.noTables")}
        hint={
          vi
            ? "Kéo bàn để đổi chỗ — thả ra là tự lưu · chạm bàn để sửa · 2 ngón hoặc lăn chuột để phóng to"
            : "Drag a table to move it — saved on drop · tap to edit · pinch or scroll to zoom"
        }
        renderItem={(item, { dragging }) => {
          const table = item.table;
          const zi = zoneIndex(table.space_name);
          return (
            <div
              className={cn(
                "flex h-full w-full cursor-grab flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] shadow-sm transition-shadow",
                zi >= 0 ? ZONE_TINTS[zi] : "border-border bg-background",
                dragging && "cursor-grabbing shadow-xl ring-2 ring-ring",
              )}
            >
              <span className="text-[1.375rem] font-black leading-none tracking-tight">{table.number}</span>
              <span className="text-[11px] leading-none text-muted-foreground">
                {table.capacity} {vi ? "chỗ" : "seats"}
              </span>
            </div>
          );
        }}
      />
    </div>
  );
}
