"use client";

import { Pill } from "@/components/chart-card";
import type { OrderListRow } from "@/hooks/use-orders";

/*
 * Nhãn trạng thái của một đơn — dùng chung cho bảng và khung chi tiết, để hai chỗ
 * không bao giờ nói hai kiểu. Mọi nhãn đều có CHỮ, không chỉ màu.
 */

type Row = Pick<OrderListRow, "status" | "created_at"> &
  Partial<Pick<OrderListRow, "payment_status" | "kitchen_print" | "print_tracked" | "pay_methods">>;

const METHOD_VI: Record<string, string> = {
  cash: "Tiền mặt",
  transfer: "Chuyển khoản",
  card: "Thẻ",
  yape: "Yape",
  plin: "Plin",
  other: "Khác",
};
const METHOD_EN: Record<string, string> = {
  cash: "Cash",
  transfer: "Transfer",
  card: "Card",
  yape: "Yape",
  plin: "Plin",
  other: "Other",
};

export function methodLabel(m: string, vi: boolean): string {
  return (vi ? METHOD_VI : METHOD_EN)[m] ?? m;
}

export function isOpenOrder(status: string): boolean {
  return status !== "completed" && status !== "cancelled";
}

/** Trạng thái đơn gọn còn 3 nghĩa quán dùng thật: Đang mở / Hoàn tất / Đã huỷ. */
export function OrderStatePill({ status, vi }: { status: string; vi: boolean }) {
  if (status === "cancelled") return <Pill tone="bad">{vi ? "Đã huỷ" : "Voided"}</Pill>;
  if (status === "completed") return <Pill tone="mute">{vi ? "Hoàn tất" : "Completed"}</Pill>;
  return <Pill tone="warn">{vi ? "Đang mở" : "Open"}</Pill>;
}

/**
 * Phiếu đặt món GỐC đã ra giấy chưa.
 *
 * ⚠️ Sổ trống CHỈ có nghĩa "chưa in" với đơn sinh ra SAU khi có sổ `order_prints`
 * (`print_tracked`). Đơn cũ hơn → "—", không kêu oan. Dưới 45 giây → "Đang in"
 * (phiếu còn đang chạy ra, cùng ngưỡng với màn Bàn ăn).
 */
export function PrintPill({ order, vi }: { order: Row; vi: boolean }) {
  if (order.kitchen_print === undefined) return <span className="text-muted-foreground">—</span>; // máy chủ cũ
  if (order.status === "cancelled") return <span className="text-muted-foreground">—</span>;
  if (order.kitchen_print === "ok") return <Pill tone="ok">{vi ? "Đã in" : "Printed"}</Pill>;
  if (order.kitchen_print === "partial") return <Pill tone="warn">{vi ? "In thiếu tờ" : "Partly printed"}</Pill>;
  if (order.kitchen_print === "failed") return <Pill tone="bad">{vi ? "In lỗi" : "Print failed"}</Pill>;
  if (!order.print_tracked) return <span className="text-muted-foreground">—</span>;
  if (Date.now() - new Date(order.created_at).getTime() < 45_000) {
    return <Pill tone="mute">{vi ? "Đang in…" : "Printing…"}</Pill>;
  }
  return <Pill tone="bad">{vi ? "CHƯA IN" : "NOT PRINTED"}</Pill>;
}

/**
 * Thu tiền. Đơn đang mở mà chưa thu là chuyện thường (xám); đơn ĐÃ ĐÓNG mà chưa thu
 * đủ mới là bất thường (đỏ) — đúng loại lệch dòng đối chiếu ở Bảng điều khiển bắt.
 */
export function PayPill({ order, vi }: { order: Row; vi: boolean }) {
  if (order.status === "cancelled") return <span className="text-muted-foreground">—</span>;
  const ps = order.payment_status ?? "unpaid";
  if (ps === "paid") {
    const methods = (order.pay_methods ?? "").split(",").filter(Boolean);
    return (
      <Pill tone="ok">
        {methods.length ? methods.map((m) => methodLabel(m, vi)).join(" + ") : vi ? "Đã tính tiền" : "Paid"}
      </Pill>
    );
  }
  const closed = order.status === "completed";
  if (ps === "partial") return <Pill tone={closed ? "bad" : "warn"}>{vi ? "Còn thiếu" : "Partly paid"}</Pill>;
  return <Pill tone={closed ? "bad" : "mute"}>{vi ? "Chưa tính tiền" : "Unpaid"}</Pill>;
}

/** "Bàn 5" / "Mang về" / "Giao hàng". */
export function whereLabel(o: { type: string; table_number: number | null }, vi: boolean): string {
  if (o.table_number != null) return `${vi ? "Bàn" : "Table"} ${o.table_number}`;
  if (o.type === "delivery") return vi ? "Giao hàng" : "Delivery";
  if (o.type === "dine_in") return vi ? "Tại bàn" : "Dine-in";
  return vi ? "Mang về" : "Takeaway";
}
