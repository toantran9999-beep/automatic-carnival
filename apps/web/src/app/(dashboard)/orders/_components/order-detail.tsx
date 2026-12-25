"use client";

import Link from "next/link";
import { Banknote, ClipboardList, Eye, Plus, Printer, X } from "lucide-react";
import { Button, buttonVariants } from "@restai/ui/components/button";
import { Skeleton } from "@restai/ui/components/skeleton";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { useOrder, type OrderDetail as OrderDetailData, type OrderListRow } from "@/hooks/use-orders";
import { OrderItemLines } from "@/components/order-item-lines";
import { Pill } from "@/components/chart-card";
import { useTranslation } from "@/stores/lang-store";
import { VoidOrderSection } from "./void-order-section";
import { OrderStatePill, PayPill, PrintPill, isOpenOrder, methodLabel, whereLabel } from "./order-badges";

/** "14:35" theo giờ VN. */
function vnTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

export interface OrderDetailActions {
  /** false = quản lý (chỉ xem — máy chủ chặn bằng `blockLiveOps`). */
  canOperate: boolean;
  onCharge: (orderId: string) => void;
  onPrintReceipt: (order: OrderDetailData) => void;
  onReprintTicket: (order: OrderDetailData) => void;
  /** Bước trạng thái kế tiếp (luồng cũ chờ→xác nhận→…); null = không có. */
  nextStatus: (status: string) => string | null;
  onAdvanceStatus: (orderId: string, status: string) => void;
  advancing: boolean;
}

/**
 * Nội dung chi tiết một đơn — dùng cho KHUNG BÊN CẠNH (màn rộng) và HỘP THOẠI
 * (màn hẹp), cùng một bản.
 *
 * Gồm: ai bấm & lúc nào, món kèm tùy chọn (món gọi thêm ghi "giờ · người"), tổng,
 * các lần thu, ghi chú, SỔ IN (phiếu đã ra giấy chưa), rồi các nút thao tác.
 *
 * ⚠️ Nút thao tác chỉ hiện cho tài khoản chi nhánh ở quầy; quản lý thấy dòng "chỉ
 * xem" (máy chủ chặn bằng `blockLiveOps`, bày nút ra là bấm ăn 403).
 *
 * ⚠️ "In lại phiếu" chỉ có khi LY CHƯA PHA XONG (đơn chưa đóng, chưa thu đủ) — xem
 * vụ 20/09/2026 ở `orders-table.tsx`. Máy chủ chặn thêm lần nữa (`ORDER_CLOSED`).
 *
 * ⚠️ Đơn tạo trước 30/07/2026 không có người bấm → "—" kèm ghi chú, không đoán.
 */
export function OrderDetailBody({
  orderId,
  row,
  onClose,
  actions,
  showHeader = true,
  actionsOnTop = false,
}: {
  orderId: string;
  /** Dòng của bảng (nếu có) — mang cờ `print_tracked` mà API chi tiết không trả. */
  row?: OrderListRow | null;
  onClose: () => void;
  actions: OrderDetailActions;
  /** Hộp thoại đã có tiêu đề riêng thì tắt phần đầu này. */
  showHeader?: boolean;
  /**
   * Khung bên cạnh (màn rộng): đặt nút thao tác NGAY DƯỚI TIÊU ĐỀ. Để ở đáy thì khi
   * trang chưa cuộn, đáy khung nằm khuất sau thanh điều hướng dưới — Tính tiền bị che.
   */
  actionsOnTop?: boolean;
}) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const { data: order, isLoading } = useOrder(orderId);

  if (isLoading || !order) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  const staff = order.created_by_name ?? null;
  const paid = order.payments.filter((p) => p.status === "completed").reduce((s, p) => s + p.amount, 0);
  const paymentStatus = paid >= order.total && order.total > 0 ? "paid" : paid > 0 ? "partial" : "unpaid";
  const methods = [...new Set(order.payments.filter((p) => p.status === "completed").map((p) => p.method))].join(",");
  const open = isOpenOrder(order.status);
  const isTakeout = order.type === "takeout";
  const canReprint = open && paymentStatus !== "paid";
  const next = actions.nextStatus(order.status);

  const kitchen = (order.prints ?? []).find((p) => p.kind === "kitchen" && p.add_on_id === "");
  const pillRow = {
    status: order.status,
    created_at: order.created_at,
    payment_status: paymentStatus as "paid" | "partial" | "unpaid",
    pay_methods: methods,
    kitchen_print: order.prints === undefined ? undefined : kitchen?.status ?? null,
    // API chi tiết không biết đơn có trước sổ in hay không → lấy cờ của dòng bảng;
    // không có thì chỉ coi là "đang theo dõi" khi đơn đã có ít nhất một dòng sổ.
    print_tracked: row?.print_tracked ?? (order.prints?.length ?? 0) > 0,
  };

  const printKind = (k: string, addOn: string) =>
    k === "kitchen"
      ? addOn
        ? vi ? "Phiếu món gọi thêm" : "Add-on ticket"
        : vi ? "Phiếu đặt món" : "Order ticket"
      : k === "receipt"
        ? vi ? "Hoá đơn" : "Receipt"
        : k === "transfer"
          ? vi ? "Mã QR chuyển khoản" : "Transfer QR"
          : k;

  const actionBlock = (
    <>
        {actions.canOperate ? (
          <>
            {open && paymentStatus !== "paid" && (
              <div className={cn("grid gap-2", isTakeout && "grid-cols-2")}>
                {/* Thêm món chỉ cho đơn MANG VỀ — đơn tại bàn thêm món từ màn Bàn ăn. */}
                {isTakeout && (
                  <Link
                    href={`/pos?takeout=1&addToOrderId=${order.id}`}
                    className={buttonVariants({ variant: "outline", className: "w-full" })}
                  >
                    <Plus className="h-4 w-4" />
                    {vi ? "Thêm món" : "Add items"}
                  </Link>
                )}
                <Button variant="cta" className="w-full" onClick={() => actions.onCharge(order.id)}>
                  <Banknote className="h-4 w-4" />
                  {vi ? "Tính tiền" : "Take payment"}
                </Button>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="flex-1" onClick={() => actions.onPrintReceipt(order)}>
                <Printer className="h-4 w-4" />
                {vi ? "In hoá đơn" : "Print receipt"}
              </Button>
              {canReprint && (
                <Button variant="outline" className="flex-1" onClick={() => actions.onReprintTicket(order)}>
                  <ClipboardList className="h-4 w-4" />
                  {vi ? "In lại phiếu (Trạm quầy)" : "Reprint ticket"}
                </Button>
              )}
            </div>
            {next && (
              <Button
                variant="ghost"
                className="w-full text-muted-foreground"
                disabled={actions.advancing}
                onClick={() => actions.onAdvanceStatus(order.id, next)}
              >
                {vi ? "Chuyển trạng thái:" : "Mark as:"} {t("orders.status_" + next, next)}
              </Button>
            )}
          </>
        ) : (
          <>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Eye className="h-4 w-4 shrink-0" aria-hidden />
              {vi ? "Quản lý chỉ xem. Thao tác bán hàng làm ở máy quầy." : "Managers view only. Sales actions happen at the counter."}
            </p>
            {/* In hoá đơn là in TẠI MÁY NÀY (không qua máy chủ) — trước giờ ai cũng in được, giữ nguyên. */}
            <Button variant="outline" className="w-full" onClick={() => actions.onPrintReceipt(order)}>
              <Printer className="h-4 w-4" />
              {vi ? "In hoá đơn" : "Print receipt"}
            </Button>
          </>
        )}
    </>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {showHeader && (
        <header className="flex items-start gap-2 border-b border-border p-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold leading-tight">
              #{order.order_number} · {whereLabel(order, vi)}
            </h2>
            <p className="text-sm text-muted-foreground">
              {formatDate(order.created_at)}
              {order.customer_name ? ` · ${order.customer_name}` : ""}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={vi ? "Đóng chi tiết" : "Close details"}>
            <X className="h-5 w-5" />
          </Button>
        </header>
      )}

      {actionsOnTop && <div className="space-y-2 border-b border-border p-4">{actionBlock}</div>}

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <OrderStatePill status={order.status} vi={vi} />
          <PrintPill order={pillRow} vi={vi} />
          <PayPill order={pillRow} vi={vi} />
        </div>

        {/* Ai mở đơn, lúc nào — thứ anh Toàn cần nhất ở màn này. */}
        <dl className="space-y-1 rounded-xl bg-muted/50 p-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <dt className="text-muted-foreground">{vi ? "Mở đơn" : "Opened"}</dt>
            <dd className="shrink-0 text-right tabular-nums">{formatDate(order.created_at)}</dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-muted-foreground">{vi ? "Nhân viên" : "Staff"}</dt>
            <dd className="min-w-0 break-words text-right font-medium">{staff || "—"}</dd>
          </div>
          {!staff && (
            <p className="pt-1 text-xs leading-snug text-muted-foreground">
              {vi
                ? "Đơn cũ không lưu nhân viên order — hệ thống chỉ bắt đầu ghi từ 30/07/2026."
                : "Older orders have no staff recorded — tracking started 30 Jul 2026."}
            </p>
          )}
        </dl>

        <section>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {vi ? "Món đã gọi" : "Items"}
          </h3>
          <OrderItemLines
            items={order.items.map((i) => {
              // Chỉ ghi giờ+người khi KHÁC lúc mở đơn — món gọi thêm mới là thông tin.
              const sameStaff = (i.created_by_name ?? null) === staff;
              const sameMinute = !!i.created_at && vnTime(i.created_at) === vnTime(order.created_at);
              const meta =
                sameStaff && sameMinute
                  ? undefined
                  : [vnTime(i.created_at), i.created_by_name || "—"].filter(Boolean).join(" · ");
              return {
                id: i.id,
                name: i.name,
                quantity: i.quantity,
                unit_price: i.unit_price,
                total: i.total,
                notes: i.notes ?? undefined,
                modifiers: i.modifiers,
                meta,
              };
            })}
          />
        </section>

        <section className="space-y-1 border-t border-border pt-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">{t("common.subtotal", "Tạm tính")}</span>
            <span className="shrink-0 tabular-nums">{formatCurrency(order.subtotal)}</span>
          </div>
          {order.discount > 0 && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">{t("common.discount", "Giảm giá")}</span>
              <span className="shrink-0 tabular-nums">-{formatCurrency(order.discount)}</span>
            </div>
          )}
          {order.tax > 0 && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">{t("common.tax", "Thuế VAT")}</span>
              <span className="shrink-0 tabular-nums">{formatCurrency(order.tax)}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="font-semibold">{vi ? "Tổng" : "Total"}</span>
            <span className={cn("shrink-0 text-lg font-extrabold tabular-nums", order.status === "cancelled" && "text-muted-foreground line-through")}>
              {formatCurrency(order.total)}
            </span>
          </div>
        </section>

        <section className="border-t border-border pt-3">
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {vi ? "Các lần tính tiền" : "Payments"}
          </h3>
          {order.payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{vi ? "Chưa tính tiền" : "Not paid yet"}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {order.payments.map((p) => {
                // Đơn đã hủy: khoản thu đổi sang "đã hoàn" — gạch đi chứ không giấu.
                const refunded = p.status === "refunded";
                return (
                  <li key={p.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 flex-1 text-muted-foreground">
                      {methodLabel(p.method, vi)} · {vnTime(p.created_at)}
                      {refunded ? (vi ? " · đã trả lại khách" : " · refunded") : ""}
                    </span>
                    <span className={cn("shrink-0 tabular-nums", refunded && "text-muted-foreground line-through")}>
                      {formatCurrency(p.amount)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {order.notes && (
          <section className="border-t border-border pt-3 text-sm">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {vi ? "Ghi chú" : "Notes"}
            </h3>
            <p className="whitespace-pre-line leading-snug">{order.notes}</p>
          </section>
        )}

        {order.prints !== undefined && (
          <section className="border-t border-border pt-3">
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {vi ? "Sổ in" : "Print log"}
            </h3>
            {order.prints.length === 0 ? (
              <p className="text-sm leading-snug text-muted-foreground">
                {vi
                  ? "Chưa có dòng sổ in nào cho đơn này. Đơn mới thì nghĩa là phiếu CHƯA ra giấy; đơn có từ trước khi có sổ in thì không kết luận được."
                  : "No print records. For new orders this means the ticket was NOT printed."}
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {order.prints.map((p, i) => (
                  <li key={i} className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="tabular-nums text-muted-foreground">{vnTime(p.printed_at)}</span>
                      <span className="min-w-0 flex-1">{printKind(p.kind, p.add_on_id)}</span>
                      {p.status === "ok" ? (
                        <Pill tone="ok">
                          {vi ? "Đã in" : "Printed"}
                          {p.tickets_total > 1 ? ` ${p.tickets_ok}/${p.tickets_total}` : ""}
                        </Pill>
                      ) : p.status === "partial" ? (
                        <Pill tone="warn">
                          {vi ? "Thiếu tờ" : "Partial"} {p.tickets_ok}/{p.tickets_total}
                        </Pill>
                      ) : (
                        <Pill tone="bad">{vi ? "In lỗi" : "Failed"}</Pill>
                      )}
                    </div>
                    {(p.device_label || p.error) && (
                      <p className="text-xs leading-snug text-muted-foreground">
                        {p.device_label}
                        {p.device_label && p.error ? " · " : ""}
                        {p.error && <span className="text-destructive">{p.error}</span>}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {order.status !== "cancelled" && (
          <VoidOrderSection orderId={order.id} orderNumber={order.order_number} paidTotal={paid} onDone={onClose} />
        )}
      </div>

      {!actionsOnTop && <footer className="space-y-2 border-t border-border p-4">{actionBlock}</footer>}
    </div>
  );
}
