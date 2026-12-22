"use client";

import { cn } from "@/lib/utils";

/** Trạng thái tồn của một nguyên liệu. `ok` = đủ, `none` = không theo dõi tồn. */
export type StockState = "neg" | "out" | "low" | "ok" | "none";

export const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "0"));
  return Number.isFinite(n) ? n : 0;
};

/**
 * Âm kho / Hết / Dưới tối thiểu / Đủ / Không theo dõi — năm chuyện KHÁC nhau.
 * Âm kho là sổ sai (bán trừ nhiều hơn đã nhập), không phải "sắp hết hàng".
 */
export function stockState(item: any): StockState {
  if (item.track_stock === false) return "none";
  const cur = num(item.current_stock);
  if (cur < 0) return "neg";
  if (cur === 0) return "out";
  if (cur < num(item.min_stock)) return "low";
  return "ok";
}

export function stateText(s: StockState, vi: boolean): string {
  return {
    neg: vi ? "Âm kho" : "Negative",
    out: vi ? "Hết" : "Out",
    low: vi ? "Dưới tối thiểu" : "Below min",
    ok: vi ? "Đủ" : "OK",
    none: vi ? "Không theo dõi" : "Not tracked",
  }[s];
}

/** Nhãn trạng thái luôn có CHỮ, màu chỉ phụ hoạ. */
export function StockPill({ state, vi }: { state: StockState; vi: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold",
        (state === "neg" || state === "out") && "bg-destructive/10 text-destructive",
        state === "low" && "bg-amber-500/15 text-amber-800 dark:text-amber-300",
        state === "ok" && "bg-primary/10 text-accent-text",
        state === "none" && "bg-muted text-muted-foreground",
      )}
    >
      {stateText(state, vi)}
    </span>
  );
}

/**
 * Số đủ 3 chữ số lẻ, KHÔNG làm tròn như `formatQty` — dùng ở chỗ đi lần sai lệch
 * (khung chi tiết, biến động), nơi 12,5g mà hiện 13 là cộng tay không ra.
 */
export function exactQty(value: unknown, vi: boolean): string {
  const n = Math.round(num(value) * 1000) / 1000;
  return (n === 0 ? 0 : n).toLocaleString(vi ? "vi-VN" : "en-US", { maximumFractionDigits: 3 });
}

/**
 * Số lượng CÓ DẤU của một dòng biến động. Máy chủ lưu số dương cho mọi loại trừ
 * `adjustment`; chiều cộng/trừ nằm ở loại phiếu — phải khớp `movementSign()` bên API.
 */
export function signedQty(mov: any): number {
  const q = num(mov.quantity);
  return mov.type === "purchase" || mov.type === "adjustment" ? q : -q;
}

export function movementText(type: string, vi: boolean): string {
  switch (type) {
    case "purchase":
      return vi ? "Nhập kho" : "Received";
    case "consumption":
      return vi ? "Bán (tự trừ)" : "Sale (recipe)";
    case "issue":
      return vi ? "Xuất dùng" : "Used";
    case "waste":
      return vi ? "Đổ bỏ / hư" : "Waste";
    default:
      return vi ? "Điều chỉnh" : "Adjustment";
  }
}

/** Diễn giải một dòng: món nào trừ, phiếu số mấy, lý do gì. */
export function movementNote(mov: any, vi: boolean): string {
  const notes = String(mov.notes ?? "").replace(/^Tự trừ:\s*/, "");
  const ref = mov.reference && !notes.includes(`#${mov.reference}`)
    ? mov.type === "consumption"
      ? `${vi ? "phiếu" : "order"} ${mov.reference}`
      : String(mov.reference)
    : "";
  return [notes, ref].filter(Boolean).join(" · ");
}

export function movementTime(iso: string | null | undefined, vi: boolean): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString(vi ? "vi-VN" : "en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    hour12: false,
  }).replace("-", "/");
}

export function SignedQty({ mov, unit, vi }: { mov: any; unit?: string; vi: boolean }) {
  const value = signedQty(mov);
  return (
    <span className={cn("whitespace-nowrap font-semibold tabular-nums", value < 0 ? "text-destructive" : "text-foreground")}>
      {value > 0 ? "+" : ""}
      {exactQty(value, vi)}
      {unit && <span className="text-xs font-normal text-muted-foreground"> {unit}</span>}
    </span>
  );
}

// ---------- Giỏ nhập / xuất ----------

export type CartLine = {
  itemId: string;
  name: string;
  unit: string;
  quantity: string;
  /** Chỉ phiếu nhập mới dùng — đơn giá theo ĐỒNG, đổi sang xu lúc gửi. */
  unitCost?: string;
};

export type IssueType = "issue" | "waste" | "adjustment";
export type ReceiptDraft = { lines: CartLine[]; reference: string };
export type IssueDraft = { lines: CartLine[]; type: IssueType; reason: string };

export const EMPTY_RECEIPT: ReceiptDraft = { lines: [], reference: "" };
export const EMPTY_ISSUE: IssueDraft = { lines: [], type: "issue", reason: "" };

/** Thêm một lần quét. Đã có dòng rồi thì cộng thêm một quy cách, không đẻ dòng trùng. */
export function addToCart(lines: CartLine[], item: any): CartLine[] {
  const pack = num(item.pack_size ?? 1) || 1;
  const at = lines.findIndex((l) => l.itemId === item.id);
  if (at < 0) {
    return [...lines, { itemId: item.id, name: item.name, unit: item.unit, quantity: String(pack), unitCost: "" }];
  }
  return lines.map((l, i) =>
    i === at ? { ...l, quantity: String(Math.round((num(l.quantity) + pack) * 1000) / 1000) } : l,
  );
}
