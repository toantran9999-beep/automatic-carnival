"use client";

import { useUiFallback } from "@/lib/ui-fallback";
import { CartSidebar as CartSidebarLegacy } from "./_legacy/cart-sidebar";
import { toThumbUrl } from "@/lib/image-thumb";
import {
  ShoppingCart,
  User,
  Plus,
  Minus,
  Trash2,
  Check,
  Loader2,
  Coffee,
  Printer,
  Banknote,
  Receipt,
  StickyNote,
} from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { modifierLabel } from "@restai/config";
import { useTranslation } from "@/stores/lang-store";
import { useBranchSettings } from "@/hooks/use-settings";
import type { PosCartItem } from "../page";

/**
 * Giỏ của màn Bán hàng (cột phải từ 768px, tấm kéo lên ở điện thoại).
 *
 * ⚠️ Đợt 2 chỉ vẽ lại phần hiển thị. Mấy dòng tính tiền dưới đây (tạm tính, thuế,
 * tiền đơn chưa trả) giữ NGUYÊN như bản trước — lõi tiền làm lại ở đợt riêng,
 * kèm đối chiếu từng xu.
 */
function CartSidebarNew({
  cart,
  orderType,
  customerName,
  orderNotes,
  pendingAction,
  tableNumber,
  onCustomerNameChange,
  onOrderNotesChange,
  onUpdateQty,
  onRemove,
  onClearCart,
  onCreateOrder,
  onPrintTemporaryBill,
  activeSession,
  onPayUnpaidOrders,
  needsTable = false,
  className,
}: {
  cart: PosCartItem[];
  orderType: "dine_in" | "takeout";
  customerName: string;
  orderNotes: string;
  /** Nút nào đang chạy — chỉ nút đó quay vòng, các nút khác chỉ mờ đi. */
  pendingAction: "send" | "pay" | "prebill" | null;
  tableNumber: string | null;
  onCustomerNameChange: (name: string) => void;
  onOrderNotesChange: (notes: string) => void;
  onUpdateQty: (lineId: string, qty: number) => void;
  onRemove: (lineId: string) => void;
  onClearCart: () => void;
  onCreateOrder: (payImmediately: boolean) => void;
  onPrintTemporaryBill: () => void;
  activeSession?: any;
  onPayUnpaidOrders?: () => void;
  needsTable?: boolean;
  className?: string;
}) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const { data: branchSettings } = useBranchSettings();

  // ── Tiền: giữ nguyên công thức bản trước ──────────────────────────────
  const taxRate = branchSettings?.tax_rate ?? 1000;
  const subtotal = cart.reduce((sum, item) => {
    const modTotal = item.modifiers.reduce((ms, m) => ms + m.price, 0);
    return sum + (item.unitPrice + modTotal) * item.quantity;
  }, 0);
  const total = subtotal;
  const tax = Math.round(total - total / (1 + taxRate / 10000));
  const totalQty = cart.reduce((sum, item) => sum + item.quantity, 0);

  const unpaidOrders =
    activeSession?.orders?.filter(
      (o: any) => o.status !== "completed" && o.status !== "cancelled",
    ) || [];
  const hasUnpaid = unpaidOrders.length > 0;
  const unpaidTotal = unpaidOrders.reduce((sum: number, o: any) => sum + o.total, 0);

  const sentItems = unpaidOrders.flatMap(
    (order: any) =>
      order.items?.map((item: any) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unit_price,
        notes: item.notes,
        modifiers: item.modifiers || [],
      })) || [],
  );
  // ─────────────────────────────────────────────────────────────────────

  const hasCart = cart.length > 0;
  const isDineIn = orderType === "dine_in";
  const contextTitle = isDineIn
    ? tableNumber
      ? t("orders.tableNum").replace("{num}", tableNumber)
      : t("pos.dineIn")
    : t("pos.takeaway");
  const contextSub = hasUnpaid
    ? vi
      ? "Đang phục vụ · gọi thêm món"
      : "Open · adding items"
    : vi
      ? "Đơn mới"
      : "New order";

  return (
    <div className={className ?? "flex w-[340px] flex-col border-l pl-3"}>
      {/* Đầu giỏ: đang bán cho ai. CHỈ ĐỂ ĐỌC — loại đơn do LỐI VÀO quyết định
          (sơ đồ bàn / nút Mang về); từng có nút gạt ở đây và bị dùng để lách sơ đồ bàn. */}
      <div className="mb-2 flex items-center gap-2.5">
        <span
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
            isDineIn ? "bg-primary/12 text-accent-text" : "bg-amber-500/15 text-amber-700 dark:text-amber-400",
          )}
          aria-hidden
        >
          {isDineIn ? <Coffee className="h-5 w-5" /> : <ShoppingCart className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold leading-tight">{contextTitle}</p>
          <p className="truncate text-xs text-muted-foreground">
            {contextSub}
            {totalQty > 0 && (
              <>
                {" · "}
                <b className="tabular-nums text-foreground">{totalQty}</b> {vi ? "món trong giỏ" : "in cart"}
              </>
            )}
          </p>
        </div>
        {hasCart && (
          <button
            type="button"
            onClick={onClearCart}
            className="h-11 shrink-0 rounded-lg px-3 text-sm font-semibold text-destructive hover:bg-destructive/10"
          >
            {t("pos.clear")}
          </button>
        )}
      </div>

      <label className="relative mb-2 block">
        <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          placeholder={t("pos.enterCustomerName")}
          value={customerName}
          onChange={(e) => onCustomerNameChange(e.target.value)}
          className="h-11 w-full rounded-xl border bg-card pl-9 pr-3 text-base outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
        />
      </label>

      <div className="mb-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        {!hasCart && !hasUnpaid ? (
          <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-muted-foreground">
            <ShoppingCart className="h-8 w-8 opacity-25" />
            <p className="text-sm">{t("pos.noItems")}</p>
          </div>
        ) : (
          <>
            {cart.map((item) => {
              const modTotal = item.modifiers.reduce((s, m) => s + m.price, 0);
              const lineTotal = (item.unitPrice + modTotal) * item.quantity;
              return (
                <div key={item.lineId} className="rounded-xl border bg-card p-2">
                  <div className="flex items-start gap-2">
                    <Thumb url={item.imageUrl} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="min-w-0 truncate text-[15px] font-semibold leading-snug">{item.name}</p>
                        <p className="shrink-0 text-sm font-bold tabular-nums">{formatCurrency(lineTotal)}</p>
                      </div>
                      {item.modifiers.length > 0 && (
                        <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                          {item.modifiers.map((mod, mi) => (
                            <span
                              // Khoá kèm giá trị + vị trí: hai ly cùng tùy chọn khác số (9g / 15g)
                              // dùng chung `modifierId` nên khoá trần bị trùng.
                              key={`${mod.modifierId ?? "x"}-${mod.value ?? ""}-${mi}`}
                            >
                              {mi > 0 && " · "}
                              {modifierLabel(mod.name, mod.value, mod.unit)}
                              {mod.price > 0 && (
                                <span className="tabular-nums"> +{formatCurrency(mod.price)}</span>
                              )}
                            </span>
                          ))}
                        </p>
                      )}
                      {item.notes && (
                        <p className="mt-0.5 flex items-center gap-1 truncate text-xs italic text-muted-foreground">
                          <StickyNote className="h-3 w-3 shrink-0" />
                          {item.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between pl-11">
                    <div className="flex items-center rounded-xl border">
                      <button
                        type="button"
                        aria-label={vi ? "Bớt 1" : "Decrease"}
                        onClick={() => onUpdateQty(item.lineId, item.quantity - 1)}
                        className="flex h-11 w-11 items-center justify-center rounded-l-xl active:bg-muted"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-9 text-center text-lg font-bold tabular-nums">{item.quantity}</span>
                      <button
                        type="button"
                        aria-label={vi ? "Thêm 1" : "Increase"}
                        onClick={() => onUpdateQty(item.lineId, item.quantity + 1)}
                        className="flex h-11 w-11 items-center justify-center rounded-r-xl active:bg-muted"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {formatCurrency(item.unitPrice + modTotal)}
                      {vi ? "" : " ea"}
                    </span>
                    <button
                      type="button"
                      aria-label={vi ? `Xoá ${item.name}` : `Remove ${item.name}`}
                      onClick={() => onRemove(item.lineId)}
                      className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4.5 w-4.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {hasUnpaid && (
              <section className={cn("space-y-1", hasCart && "mt-2 border-t pt-2")}>
                <h3 className="flex items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                  <Check className="h-3.5 w-3.5 text-accent-text" />
                  {vi ? "Món đã gửi" : "Sent"}
                </h3>
                {sentItems.map((item: any) => {
                  const modTotal = item.modifiers.reduce((s: number, m: any) => s + m.price, 0);
                  const lineTotal = (item.unitPrice + modTotal) * item.quantity;
                  return (
                    <div key={item.id} className="flex items-start gap-2 rounded-xl bg-muted/60 px-2.5 py-2">
                      <span className="w-6 shrink-0 text-sm font-bold tabular-nums text-muted-foreground">
                        {item.quantity}×
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{item.name}</p>
                        {item.modifiers.length > 0 && (
                          <p className="text-xs text-muted-foreground">
                            {/* Món đã gửi: tên do máy chủ ghép sẵn ("Đường 13g"). */}
                            {item.modifiers
                              .map((mod: any) =>
                                mod.price > 0 ? `${mod.name} +${formatCurrency(mod.price)}` : mod.name,
                              )
                              .join(" · ")}
                          </p>
                        )}
                        {item.notes && (
                          <p className="truncate text-xs italic text-muted-foreground">{item.notes}</p>
                        )}
                      </div>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                        {formatCurrency(lineTotal)}
                      </span>
                    </div>
                  );
                })}
              </section>
            )}
          </>
        )}
      </div>

      {hasCart && (
        <input
          // Ô của CẢ ĐƠN — in một lần ngay dưới BÀN / MANG VỀ và loa đọc một lần.
          // Ghi "giao đâu" ở đây chứ đừng gõ vào ghi chú từng món (in lặp mỗi món).
          placeholder={t("pos.orderNotesPlaceholder")}
          value={orderNotes}
          onChange={(e) => onOrderNotesChange(e.target.value)}
          className="mb-2 h-11 w-full rounded-xl border bg-card px-3 text-base outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
        />
      )}

      {/* Con số tổng phải đọc được từ xa một bước chân — thu ngân đọc to cho khách. */}
      {(hasCart || hasUnpaid) && (
        <div className="mb-2 border-t pt-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-muted-foreground">
              {hasCart ? t("pos.total") : vi ? "Cần thanh toán" : "Total due"}
            </span>
            <span className="text-[28px] font-extrabold leading-none tabular-nums text-accent-text">
              {formatCurrency(hasCart ? total : unpaidTotal)}
            </span>
          </div>
          {/* Thuế đã nằm trong giá; quán không tính thuế (0%) thì không hiện dòng 0đ cho rối. */}
          {hasCart && tax > 0 && (
            <p className="mt-0.5 text-right text-xs tabular-nums text-muted-foreground">
              {t("pos.tax")} {(taxRate / 100).toFixed(2).replace(/\.00$/, "")}%: {formatCurrency(tax)}
            </p>
          )}
        </div>
      )}

      {/*
        ⚠️ THỨ BẬC NÚT THEO TẦN SUẤT THẬT (đo 14 ngày, 2.316 đơn, 25/10/2026):
        tại bàn 94% / mang về 61% là "gửi phiếu trước, thu tiền sau" → ~82% lượt
        bấm là GỬI & IN PHIẾU. Nên nút đó to nhất, đặc, chiếm cả hàng. "Thu tiền
        ngay" đứng hàng hai; "Tạm tính" (vài lần một ngày) nhỏ nhất.
        Thứ tự KHÔNG đổi theo loại đơn — tay thu ngân quen vị trí, đảo là bấm nhầm.
      */}
      {!hasCart ? (
        hasUnpaid ? (
          <div className="space-y-2">
            <BigButton
              tone="pay"
              icon={<Check className="h-6 w-6" />}
              label={vi ? "Thanh toán" : "Pay"}
              sub={formatCurrency(unpaidTotal)}
              loading={false}
              disabled={!!pendingAction}
              onClick={() => onPayUnpaidOrders?.()}
            />
            <SmallButton
              icon={<Receipt className="h-4.5 w-4.5" />}
              label="Tạm tính"
              loading={pendingAction === "prebill"}
              disabled={!!pendingAction}
              onClick={onPrintTemporaryBill}
            />
          </div>
        ) : (
          <div className="flex h-16 items-center justify-center rounded-xl border-2 border-dashed text-base font-semibold text-muted-foreground">
            {vi ? "Chọn món để gửi" : "Select items to send"}
          </div>
        )
      ) : (
        <div className="space-y-2">
          {needsTable && (
            <p className="rounded-lg bg-amber-500/12 px-2 py-1.5 text-center text-xs font-semibold text-amber-700 dark:text-amber-400">
              {vi ? "Chọn bàn để gửi đơn (ăn tại bàn)" : "Select a table to send the order (dine-in)"}
            </p>
          )}
          <BigButton
            tone="send"
            icon={<Printer className="h-6 w-6" />}
            label={vi ? "Gửi & in phiếu" : "Send & print"}
            sub={vi ? `${totalQty} món` : `${totalQty} items`}
            loading={pendingAction === "send"}
            loadingLabel={vi ? "Đang gửi…" : "Sending…"}
            disabled={!!pendingAction || needsTable}
            onClick={() => onCreateOrder(false)}
          />
          <div className="grid grid-cols-3 gap-2">
            <SmallButton
              className="col-span-2 border-2 border-emerald-600 font-bold text-emerald-700 dark:border-emerald-500 dark:text-emerald-400"
              icon={<Banknote className="h-5 w-5" />}
              label={vi ? "Tính tiền ngay" : "Pay now"}
              loading={pendingAction === "pay"}
              disabled={!!pendingAction || needsTable}
              onClick={() => onCreateOrder(true)}
            />
            <SmallButton
              icon={<Receipt className="h-4.5 w-4.5" />}
              label="Tạm tính"
              loading={pendingAction === "prebill"}
              disabled={!!pendingAction || needsTable}
              onClick={onPrintTemporaryBill}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** Ảnh nhỏ của dòng món; món nhập tay / chưa có ảnh thì ô trơn có biểu tượng ly. */
function Thumb({ url }: { url: string | null | undefined }) {
  if (!url) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted" aria-hidden>
        <Coffee className="h-4 w-4 text-muted-foreground/50" />
      </span>
    );
  }
  return (
    <img
      src={toThumbUrl(url)}
      alt=""
      width={36}
      height={36}
      onError={(e) => {
        e.currentTarget.onerror = null;
        e.currentTarget.src = url;
      }}
      className="h-9 w-9 shrink-0 rounded-lg object-cover"
    />
  );
}

/**
 * Nút chính chân giỏ: cao 64px, chữ to, cả hàng. Bấm là lún nhẹ ngay
 * (không chờ máy chủ) để thu ngân biết máy đã nhận cú chạm.
 */
function BigButton({
  tone,
  icon,
  label,
  sub,
  loading,
  loadingLabel,
  disabled,
  onClick,
}: {
  tone: "send" | "pay";
  icon: React.ReactNode;
  label: string;
  sub?: string;
  loading: boolean;
  loadingLabel?: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-16 w-full items-center justify-center gap-3 rounded-xl px-4 shadow-md transition-transform duration-75 active:scale-[0.98] disabled:opacity-50 disabled:shadow-none",
        tone === "send"
          ? "bg-primary text-primary-foreground active:bg-primary/85"
          : "bg-emerald-600 text-white active:bg-emerald-700",
      )}
    >
      {loading ? (
        <>
          <Loader2 className="h-6 w-6 animate-spin" />
          <span className="text-lg font-bold">{loadingLabel ?? label}</span>
        </>
      ) : (
        <>
          {icon}
          <span className="text-lg font-extrabold uppercase tracking-wide">{label}</span>
          {sub && (
            <span className="rounded-full bg-black/15 px-2.5 py-0.5 text-sm font-bold tabular-nums">{sub}</span>
          )}
        </>
      )}
    </button>
  );
}

/** Nút hàng hai: cao 48px, vẫn đủ vùng chạm, nhẹ hơn hẳn nút chính. */
function SmallButton({
  icon,
  label,
  loading,
  disabled,
  onClick,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  loading: boolean;
  disabled: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-12 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border bg-card px-2 text-sm font-semibold transition-transform duration-75 active:scale-[0.97] active:bg-muted disabled:opacity-50",
        className,
      )}
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : icon}
      <span className="truncate">{label}</span>
    </button>
  );
}

/**
 * Công tắc dự phòng (lib/ui-fallback.ts): máy bật "Bán hàng kiểu cũ" thì dùng
 * bản trước Đợt 2 — cùng props. Xoá khi Đợt 2 chạy ổn.
 */
export function CartSidebar(props: Parameters<typeof CartSidebarNew>[0]) {
  return useUiFallback("pos") ? <CartSidebarLegacy {...props} /> : <CartSidebarNew {...props} />;
}
