"use client";

import {
  Trash2,
  History,
  ArrowRightLeft,
  Printer,
  XCircle,
  CircleCheck,
  CalendarClock,
  Wrench,
  Users,
  Loader2,
  Plus,
} from "lucide-react";
import type { ElementType, ReactNode } from "react";
import { ActionsMenu, type ActionItem } from "@/components/actions-menu";
import { cn, formatCurrency, formatElapsed } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";

interface TableCardProps {
  table: any;
  /** Mốc thời gian hiện tại từ GridView (1 interval chung) để tính thời gian ngồi */
  now?: number;
  canManage?: boolean;
  /**
   * Được đụng dữ liệu đang bán hàng không (mở bàn, thanh toán, huỷ, gộp/tách,
   * đổi trạng thái). Quản lý/admin = false → thẻ thành CHỈ XEM.
   * ⚠️ Ngược dấu với `canManage` (quản lý MỚI được xoá bàn) — đừng trộn hai cái.
   */
  canOperate?: boolean;
  statusChangePending: boolean;
  onHistory: (table: any) => void;
  onDelete: (table: any) => void;
  onOperations?: (table: any) => void;
  onStatusChange: (tableId: string, status: string) => void;
  onCardClick?: (table: any) => void;
  onPay?: (table: any) => void;
  /** Đang tải phiên bàn để mở hộp thoại thanh toán. */
  paying?: boolean;
  onVoid?: (table: any) => void;
  /** In lại phiếu đặt món của cả bàn qua Trạm quầy. */
  onReprint?: (table: any) => void;
}

/**
 * Tên khách do hệ thống tự điền khi mở bàn từ máy POS — không phải tên khách thật,
 * nên không đáng chiếm một dòng trên thẻ bàn.
 */
const DEFAULT_CUSTOMER_NAMES = ["khách pos", "pos staff", "khách lẻ", "walk-in"];

function isDefaultCustomerName(name?: string | null): boolean {
  if (!name) return true;
  return DEFAULT_CUSTOMER_NAMES.includes(name.trim().toLowerCase());
}

/** Giờ:phút theo giờ máy (máy quầy đặt giờ VN). */
export function clockTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export type Tone = "free" | "busy" | "alert" | "reserved" | "off";

/**
 * Một tông duy nhất cho mỗi bàn — dùng chung cho thẻ bàn và ô trên sơ đồ.
 * Mất phiếu đứng trên mọi thứ: khách đang ngồi chờ ly nước không ai pha.
 * 'missing' = chưa có tờ phiếu nào ra giấy · 'partial' = ra thiếu tờ (máy chủ chỉ
 * báo sau khi đơn đã quá 45 giây).
 */
export function tableTone(table: any): Tone {
  const printIssue = table.activeSession?.printIssue ?? "none";
  if (printIssue !== "none") return "alert";
  if (table.activeSession || table.status === "occupied") return "busy";
  if (table.status === "reserved") return "reserved";
  if (table.status === "maintenance") return "off";
  return "free";
}

export function tableToneLabel(
  table: any,
  vi: boolean,
  t: (key: string, fallback?: string) => string,
): string {
  const printIssue = table.activeSession?.printIssue ?? "none";
  if (printIssue === "missing") return vi ? "CHƯA IN" : "NOT PRINTED";
  if (printIssue === "partial") return vi ? "IN THIẾU" : "PARTIAL";
  return t(`tables.${table.status === "available" ? "free" : table.status}`);
}

/**
 * Khung thẻ dùng chung cho thẻ bàn và thẻ đơn mang về.
 *
 * Trạng thái đọc được bằng 3 đường cùng lúc — kiểu viền, vạch màu bên trái và
 * NHÃN CHỮ — để người mù màu hay màn quầy bị chói vẫn phân biệt được:
 *   trống = viền đứt, không nền · có khách = viền liền + vạch màu nhấn ·
 *   CHƯA IN = viền + vạch đỏ · đặt trước = tím (vàng cam lẫn với nút Tính tiền).
 */
export const CARD_TONE: Record<Tone, { card: string; bar?: string }> = {
  free: { card: "border-dashed border-border bg-transparent" },
  busy: { card: "border-primary/45 bg-primary/[0.07]", bar: "bg-primary" },
  alert: { card: "border-destructive/60 bg-destructive/[0.07]", bar: "bg-destructive" },
  reserved: { card: "border-violet-500/50 bg-violet-500/[0.08]", bar: "bg-violet-500" },
  off: { card: "border-border bg-muted/50" },
};

export const PILL_TONE: Record<Tone, string> = {
  free: "bg-muted text-muted-foreground",
  busy: "bg-primary/15 text-accent-text",
  alert: "bg-destructive text-destructive-foreground",
  reserved: "bg-violet-500/20 text-violet-900 dark:text-violet-200",
  off: "bg-muted text-muted-foreground",
};

export function StatusPill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold leading-5",
        PILL_TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

export function TableCard({
  table,
  now,
  canManage,
  canOperate = true,
  statusChangePending,
  onHistory,
  onDelete,
  onOperations,
  onStatusChange,
  onCardClick,
  onPay,
  paying = false,
  onVoid,
  onReprint,
}: TableCardProps) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const session = table.activeSession;

  // 'missing' = chưa có tờ phiếu nào ra giấy · 'partial' = ra thiếu tờ.
  // Máy chủ chỉ báo sau khi đơn đã quá 45 giây, nên đây không phải cảnh báo hớt hải.
  const tone = tableTone(table);
  const label = tableToneLabel(table, vi, t);

  const statusIcon: Record<string, ElementType> = {
    available: CircleCheck,
    occupied: Users,
    reserved: CalendarClock,
    maintenance: Wrench,
  };

  // Thứ tự theo tần suất dùng trong ca; mục nguy hiểm dồn xuống cuối (menu tự kẻ vạch).
  const actions: ActionItem[] = [
    { key: "history", label: t("tables.history"), icon: History, onSelect: () => onHistory(table) },
    ...(session && onOperations && canOperate
      ? [{
          key: "ops",
          label: vi ? "Chuyển · gộp · tách" : "Move · merge · split",
          icon: ArrowRightLeft,
          onSelect: () => onOperations(table),
        }]
      : []),
    ...(session && onReprint && canOperate
      ? [{
          key: "reprint",
          label: vi ? "In lại phiếu đặt món" : "Reprint order ticket",
          icon: Printer,
          onSelect: () => onReprint(table),
        }]
      : []),
    // Bàn KHÔNG có đơn mới được đổi trạng thái thô. Bàn có đơn chỉ đóng bằng thu
    // tiền hoặc Hủy bàn (có log) — để khỏi bỏ rơi đơn chưa thu.
    ...(!session && canOperate
      ? (["available", "reserved", "maintenance", "occupied"] as const)
          .filter((s) => s !== table.status)
          .map((s) => ({
            key: `status-${s}`,
            label: `${vi ? "Đánh dấu" : "Mark"}: ${t(`tables.${s === "available" ? "free" : s}`)}`,
            icon: statusIcon[s],
            disabled: statusChangePending,
            onSelect: () => onStatusChange(table.id, s),
          }))
      : []),
    ...(session && onVoid && canOperate
      ? [{
          key: "void",
          label: vi ? "Hủy bàn" : "Void table",
          icon: XCircle,
          destructive: true,
          onSelect: () => onVoid(table),
        }]
      : []),
    ...(canManage
      ? [{ key: "delete", label: t("common.delete"), icon: Trash2, onSelect: () => onDelete(table), destructive: true }]
      : []),
  ];

  const bar = CARD_TONE[tone].bar;

  return (
    <div
      onClick={() => canOperate && onCardClick?.(table)}
      className={cn(
        // min-h: xấp xỉ chiều cao thẻ lúc CÓ khách, để khu chưa mở bàn nào vẫn cao gần
        // bằng lúc có khách — không có nó thì mở bàn đầu tiên là cả lưới nhảy một nhịp.
        // Điện thoại thấp hơn vì dòng tên món bị ẩn (hidden sm:block).
        "relative flex min-h-[11.5rem] select-none flex-col gap-2 overflow-hidden rounded-2xl border-[1.5px] p-3 pl-3.5 transition-colors sm:min-h-[13.5rem]",
        canOperate ? "cursor-pointer hover:border-accent-text/60" : "cursor-default",
        CARD_TONE[tone].card,
      )}
    >
      {bar && <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5", bar)} />}

      {/* Tên bàn + ⋮ */}
      <div className="-mr-1.5 -mt-1.5 flex items-start justify-between gap-1">
        <p className="min-w-0 pt-1.5 leading-none">
          <span className="text-sm font-semibold text-muted-foreground">{vi ? "Bàn" : "Table"} </span>
          <span className="text-[1.75rem] font-black tracking-tight tabular-nums text-foreground">
            {table.number}
          </span>
        </p>
        <div onClick={(e) => e.stopPropagation()}>
          <ActionsMenu label={t("common.actions")} items={actions} />
        </div>
      </div>

      {/* Trạng thái + thời gian ngồi (kiểu "Từ 14:05 · 54p") */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <StatusPill tone={tone}>
          {tone === "alert" && <Printer className="h-3 w-3" />}
          {label}
        </StatusPill>
        {session?.startedAt && (
          <span className="text-xs font-semibold tabular-nums text-muted-foreground">
            {vi ? "Từ" : "Since"} {clockTime(session.startedAt)} · {formatElapsed(session.startedAt, now ?? Date.now())}
          </span>
        )}
      </div>

      {session && (
        <div className="min-w-0 space-y-0.5 animate-in fade-in duration-200">
          {/* Chỉ hiện khi nhân viên GÕ TÊN THẬT. Tên mặc định ("Khách POS") là rác
              màn hình — nhưng xoá thẳng cả dòng thì mất luôn ghi chú thật kiểu
              "Anh Hùng hẹn 3h", mà đó đúng là chỗ để nhận ra khách. */}
          {!isDefaultCustomerName(session.customerName) && (
            <p className="truncate text-xs font-semibold text-foreground/80">{session.customerName}</p>
          )}
          {session.itemSummary && (
            // ⚠️ Bọc 2 lớp: `hidden` và `line-clamp-2` cùng đặt `display`, để chung
            // một thẻ thì lớp nào thắng là tuỳ thứ tự CSS sinh ra.
            <div className="hidden sm:block">
              <p className="text-xs leading-relaxed text-foreground/85 line-clamp-2">{session.itemSummary}</p>
            </div>
          )}
        </div>
      )}

      {/* Chân thẻ. Số tiền nằm NGOÀI vùng chặn bấm: chạm vào tiền vẫn mở bàn như bản cũ;
          chỉ hàng nút mới chặn lan (kẻo bấm Thu tiền lại nhảy sang màn Bán hàng). */}
      <div className="mt-auto space-y-2">
        {session && (
          <p className="text-lg font-extrabold leading-tight tabular-nums text-foreground sm:text-xl">
            {formatCurrency(session.total)}
          </p>
        )}
        {!canOperate ? (
          <p className="text-xs italic text-muted-foreground">{vi ? "Chế độ chỉ xem" : "View only"}</p>
        ) : session ? (
          <div onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => onPay?.(table)}
              disabled={paying}
              className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-cta px-3 text-sm font-bold text-cta-foreground transition-colors hover:bg-cta-hover disabled:opacity-70"
            >
              {paying && <Loader2 className="h-4 w-4 animate-spin" />}
              {vi ? "Tính tiền" : "Take payment"}
            </button>
          </div>
        ) : table.status === "available" ? (
          <div onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => onCardClick?.(table)}
              className="inline-flex h-11 w-full items-center justify-center gap-1 rounded-xl border-[1.5px] border-primary/50 px-3 text-sm font-bold text-accent-text transition-colors hover:bg-primary/10"
            >
              <Plus className="h-4 w-4" />
              {vi ? "Mở bàn" : "Open table"}
            </button>
          </div>
        ) : (
          // Đặt trước / bảo trì / "đang dùng" mà không có đơn: KHÔNG có nút một chạm
          // trả về trống — bấm nhầm là mất chỗ khách đã đặt. Đổi qua ⋮ (2 lần bấm, như
          // ô chọn trạng thái của bản cũ).
          <p className="text-xs text-muted-foreground">
            {vi ? "Đổi trạng thái: nút ⋮" : "Change status: ⋮ menu"}
          </p>
        )}
      </div>
    </div>
  );
}
