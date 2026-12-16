"use client";

import { useUiFallback } from "@/lib/ui-fallback";
import { PosPaymentDialog as PosPaymentDialogLegacy } from "./_legacy/pos-payment-dialog";
import { useState, useEffect, useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { WsMessage } from "@restai/types";
import { toast } from "sonner";
import { Printer, Loader2, Banknote, CreditCard, Landmark, Clock3, Wallet } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@restai/ui/components/dialog";
import {
  useCreatePayment,
  useCreatePaymentRequest,
  usePaymentRequest,
  useActivePaymentRequestByOrder,
  useBridgeStatus,
} from "@/hooks/use-payments";
import { useOrgSettings, useBranchSettings } from "@/hooks/use-settings";
import { usePrintReceipt } from "@/components/print-ticket";
import { formatCurrency } from "@/lib/utils";
import { modifierLabel } from "@restai/config";
import { useTranslation } from "@/stores/lang-store";
import { useWebSocket } from "@/hooks/use-websocket";
import { useAuthStore } from "@/stores/auth-store";
import { perfStart, perfEnd } from "@/lib/perf";
import type { PosCartItem } from "../page";

interface PosPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  orderNumber: string;
  totalAmount: number; // in cents
  taxAmount: number; // in cents
  cart: PosCartItem[];
  customerName?: string;
  notes?: string;
  tableNumber?: string | null;
  onSuccess: () => void;
}

function PosPaymentDialogNew({
  open,
  onOpenChange,
  orderId,
  orderNumber,
  totalAmount,
  taxAmount,
  cart,
  customerName,
  notes,
  tableNumber,
  onSuccess,
}: PosPaymentDialogProps) {
  const { t, lang } = useTranslation();
  const qc = useQueryClient();
  const { accessToken, selectedBranchId } = useAuthStore();
  const [method, setMethod] = useState("cash");
  const [amountTendered, setAmountTendered] = useState("");
  const [processing, setProcessing] = useState(false);
  /**
   * Đã chốt tiền cho lần mở này chưa. Ref chứ không phải state: chốt xong là đóng
   * hộp thoại NGAY, không còn màn "đã thanh toán" nào để vẽ — chỉ cần chặn chốt
   * hai lần (vd. vừa bấm tay vừa có tin cầu nối báo tiền về).
   */
  const finishedRef = useRef(false);
  const [paymentRequestId, setPaymentRequestId] = useState<string | undefined>();
  /** Tiền đã vào tài khoản nhưng không khớp phiếu — xem handlePaymentWs. */
  const [mismatch, setMismatch] = useState<{ received: number; due: number } | null>(null);
  /** Đã tự nhận phiếu QR cũ cho lần mở này chưa — xem effect bên dưới. */
  const adoptedRef = useRef(false);

  const { data: orgSettings } = useOrgSettings();
  const { data: branchSettings } = useBranchSettings();
  const createPayment = useCreatePayment();
  const createPaymentRequest = useCreatePaymentRequest();
  const { data: paymentRequest } = usePaymentRequest(paymentRequestId);
  const printReceipt = usePrintReceipt();

  // Khóa bí mật đã bị máy chủ che (chỉ còn cờ *_set), nên chỉ kiểm phần công khai.
  const momoCfg = (branchSettings as any)?.settings?.payment?.momo;
  const momoEnabled = Boolean(
    momoCfg?.enabled && momoCfg?.partner_code && momoCfg?.access_key && momoCfg?.secret_key_set,
  );

  /** cash/card đi đường thu tay; transfer/momo đều là "in phiếu QR rồi chờ tiền về". */
  const isQrMethod = method === "transfer" || method === "momo";

  // Chỉ hỏi khi đang thực sự chờ tiền chuyển khoản về. Tiền mặt thì cầu nối
  // sống hay chết cũng không đổi việc gì.
  const { data: bridgeResp } = useBridgeStatus(open && isQrMethod);
  const bridge = (bridgeResp as any)?.data;
  /** Cầu nối đã bật nhưng đang mất tín hiệu → đơn sẽ KHÔNG tự chốt. */
  const bridgeDown = Boolean(bridge?.enabled && !bridge?.healthy);

  // Pre-fill amount tendered with exact total
  useEffect(() => {
    if (open) {
      setAmountTendered(String(Math.ceil(totalAmount / 100)));
      finishedRef.current = false;
      setMethod("cash");
      setPaymentRequestId(undefined);
      setMismatch(null);
      adoptedRef.current = false;
    }
  }, [open, totalAmount]);

  // Mốc đo "bấm Thanh toán → hộp thoại hiện" (lib/perf.ts). Đo sau khung vẽ kế
  // tiếp chứ không phải lúc state đổi, để tính cả thời gian máy vẽ hộp thoại.
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => perfEnd("mo-thanh-toan"));
    return () => cancelAnimationFrame(raf);
  }, [open]);

  /**
   * Đơn này đã in phiếu QR chưa? Hỏi mỗi lần mở hộp thoại.
   *
   * `paymentRequestId` chỉ sống trong state, đóng hộp thoại là mất. Không có
   * truy vấn này thì mở lại đơn đã in phiếu QR sẽ thấy màn hình trắng trơn ở
   * mục Chuyển khoản, và thu ngân phải in thêm một phiếu nữa mới quay lại được
   * luồng đó — nên họ bấm Tiền mặt/Thẻ cho nhanh.
   */
  const { data: existingRequest } = useActivePaymentRequestByOrder(orderId, open);

  /**
   * Phiếu cũ chỉ dùng lại được khi số tiền CÒN KHỚP.
   *
   * ⚠️ Khách gọi thêm món sau lúc in phiếu là mã QR cũ mang số tiền cũ. Nếu cứ
   * dùng lại thì khách quét ra số nhỏ, chuyển đúng số nhỏ đó, mà nút xác nhận
   * lại ghi nhận đủ tổng mới — thất thu và sổ sách sai. Lệch tiền thì coi như
   * chưa có phiếu, thu ngân in phiếu mới (máy chủ tự huỷ phiếu cũ khi tạo).
   */
  const reusableQrRequest =
    (existingRequest as any)?.id && (existingRequest as any).amount === totalAmount
      ? (existingRequest as any)
      : null;

  /**
   * Tự nhảy vào đúng phương thức của phiếu đã in.
   *
   * `adoptedRef` để chỉ làm ĐÚNG MỘT LẦN mỗi lần mở: thu ngân chủ động đổi sang
   * Tiền mặt (khách đổi ý) thì không bị effect kéo ngược về Chuyển khoản.
   */
  useEffect(() => {
    if (!open || adoptedRef.current || !reusableQrRequest) return;
    adoptedRef.current = true;
    setPaymentRequestId(reusableQrRequest.id);
    setMethod(reusableQrRequest.provider === "momo" ? "momo" : "transfer");
  }, [open, reusableQrRequest]);

  // Cầu nối ngân hàng báo tiền về → máy chủ đã tự chốt đơn, chỉ việc đóng.
  useEffect(() => {
    const request = paymentRequest as any;
    if (!open || !request || request.status !== "paid" || finishedRef.current) return;
    finishWithoutPrint("Đã nhận tiền chuyển khoản");
  }, [paymentRequest, open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nghe máy chủ báo tiền về để hiện NGAY, thay vì đợi tới 5 giây của vòng poll.
  // Vẫn GIỮ poll làm lưới an toàn: WS rớt thì poll cứu, mất tối đa 5 giây còn hơn treo.
  const handlePaymentWs = useCallback(
    (msg: WsMessage) => {
      if (
        msg.type !== "payment:confirmed" &&
        msg.type !== "payment:underpaid" &&
        msg.type !== "payment:mismatch"
      ) {
        return;
      }
      const p = msg.payload as {
        paymentRequestId?: string;
        receivedAmount?: number;
        currentDue?: number;
      };
      if (!paymentRequestId || p?.paymentRequestId !== paymentRequestId) return;

      /*
       * Tiền ĐÃ vào tài khoản nhưng không khớp phiếu — thường là bàn đổi món sau
       * khi in phiếu QR. Máy chủ không chốt, nhưng tiền thì đã nằm trong tài khoản
       * rồi, nên tuyệt đối không được im: thu ngân phải biết ngay để đối chiếu
       * chứ không phải ngồi chờ tới lúc khách hỏi.
       */
      if (msg.type === "payment:mismatch") {
        setMismatch({
          received: Number(p?.receivedAmount || 0),
          due: Number(p?.currentDue || 0),
        });
      }

      qc.invalidateQueries({ queryKey: ["payments", "requests", paymentRequestId] });
    },
    [paymentRequestId, qc],
  );

  useWebSocket(
    paymentRequestId && selectedBranchId ? [`branch:${selectedBranchId}`] : [],
    handlePaymentWs,
    accessToken || undefined,
  );

  /**
   * ⚠️ `unit_price` = giá GỐC chưa gồm tùy chọn, `total` = tiền cả dòng đã gồm —
   * đúng quy ước của print-ticket, để phiếu in được dòng phụ "- Nhẹ  -2.000đ" mà
   * cộng dọc vẫn ra đúng Tạm tính. Đừng cộng phụ trội vào `unit_price` hay ghép
   * tên tùy chọn vào tên món: sẽ tính phụ trội hai lần.
   */
  const mappedItems = cart.map((i) => {
    const modTotal = i.modifiers.reduce((sum, m) => sum + m.price, 0);
    return {
      name: i.name,
      quantity: i.quantity,
      unit_price: i.unitPrice,
      total: (i.unitPrice + modTotal) * i.quantity,
      notes: i.notes,
      unit: i.unit,
      // Ghép con số vào tên ("Đường 13g") — đơn này in TỪ GIỎ, chưa qua máy chủ
      // nên chưa có bản chụp tên đã ghép sẵn.
      modifiers: i.modifiers.map((m) => ({
        name: modifierLabel(m.name, m.value, m.unit),
        price: m.price,
      })),
    };
  });

  /**
   * Chốt xong một lần thu tiền: ĐÓNG NGAY, báo bằng toast, rồi mới in.
   *
   * ⚠️ Trước đây hộp thoại đứng ở màn "Đã thanh toán" CỐ ĐỊNH 1,5 giây rồi mới
   * đóng — máy chủ ghi tiền chỉ mất ~40ms, nên gần như toàn bộ cảm giác "thanh
   * toán chậm" ở quầy là do chính cái chờ đó (anh Toàn báo 26/11/2026). Toast vẫn
   * nói ĐÚNG có in hay không: nói "đã in" mà không in là nhân viên đi tìm tờ hóa
   * đơn không tồn tại.
   *
   * In dời sang SAU khi đóng: dựng ảnh hóa đơn tiếng Việt bằng canvas chiếm luồng
   * giao diện cả trăm ms trên máy quầy yếu. Cho hộp thoại đóng và khung kế tiếp vẽ
   * xong trước, rồi mới dựng ảnh. Dữ liệu in chụp lại TRƯỚC khi đóng vì hộp thoại
   * có thể bị gỡ khỏi cây ngay sau đó.
   */
  const finish = (paidMethod: string, shouldPrint: boolean) => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    // KHÔNG in phiếu đặt món ở đây: trạm quầy đã in ngay lúc đơn được tạo (nghe
    // sự kiện order:new). Chỉ in HÓA ĐƠN cho khách, và chỉ khi bấm nút "& In".
    const receipt = shouldPrint
      ? {
          businessName: (orgSettings as any)?.name || "Restaurante",
          ruc: (orgSettings as any)?.settings?.ruc || undefined,
          address: (branchSettings as any)?.address || undefined,
          orderNumber,
          createdAt: new Date().toISOString(),
          items: mappedItems,
          subtotal: totalAmount - taxAmount,
          tax: taxAmount,
          total: totalAmount,
          paymentMethod: paidMethod,
          customerName: customerName || undefined,
          docType: "boleta_simple" as const,
        }
      : null;

    toast.success(
      `Đã tính tiền ${formatCurrency(totalAmount)} · #${orderNumber} · ${shouldPrint ? "đang in hóa đơn" : "không in"}`,
    );
    onOpenChange(false);
    onSuccess();

    requestAnimationFrame(() => {
      setTimeout(() => {
        perfEnd("thu-tien");
        if (receipt) printReceipt(receipt);
      }, 0);
    });
  };

  /** Máy chủ đã tự chốt (cầu nối ngân hàng) — chỉ đóng và báo, không in. */
  const finishWithoutPrint = (message: string) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    toast.success(`${message} · #${orderNumber}`);
    onOpenChange(false);
    onSuccess();
  };

  /**
   * Dựng yêu cầu thanh toán QR — rồi TRẠM QUẦY in phiếu, không phải máy này.
   *
   * ⚠️ Trước đây chính máy bấm đơn vừa dựng mã QR vừa gọi lệnh in. Trên điện thoại
   * nhân viên thì "lệnh in" là hộp thoại in của trình duyệt, nên thực tế mã QR chỉ
   * nằm trên màn hình điện thoại. Chủ quán chốt: mọi mã phải in ở quầy rồi bưng ra.
   * Nay máy chủ phát WS `print:transfer` và StationProvider ở quầy in — gọi lại hàm
   * này chính là nút "In lại phiếu" (dùng lại yêu cầu cũ, KHÔNG sinh mã mới).
   *
   * Dùng chung cho cả chuyển khoản ngân hàng lẫn MoMo — chỉ khác `provider`, còn
   * việc chờ tiền về và tự đóng đơn thì máy chủ lo giống hệt nhau.
   */
  const handleQrBill = async (provider: "sepay" | "momo") => {
    if (!orderId || processing) return;
    setProcessing(true);
    try {
      const request = await createPaymentRequest.mutateAsync({
        orderId,
        amount: totalAmount,
        provider,
      }) as any;
      setPaymentRequestId(request.id);
      toast.success("Đã gửi phiếu QR ra trạm quầy");
    } catch {
      // Lỗi đã có toast từ mutateAsync (VD: chưa cấu hình MoMo, MoMo không phản hồi).
    } finally {
      setProcessing(false);
    }
  };

  /**
   * Ghi tiền rồi chốt. `paidMethod` = "transfer" khi thu ngân tự xác nhận khách đã
   * chuyển sau khi in phiếu QR.
   *
   * ⚠️ Không có nút xác nhận chuyển khoản thì luồng QR KHÔNG có đường đóng đơn:
   * thu ngân buộc phải quay ra bấm Tiền mặt/Thẻ. Dữ liệu thật 26-28/07: 32 phiếu QR
   * in ra thì 24 đơn bị ghi "Thẻ", 7 đơn "Tiền mặt" — doanh thu chuyển khoản trong
   * báo cáo bằng 0. Ghi `method: "transfer"` cho cả MoMo lẫn ngân hàng — enum
   * payment_method không có "momo", phân biệt bằng payment_requests.provider.
   */
  const recordPayment = async (paidMethod: string, shouldPrint: boolean) => {
    if (!orderId || processing || finishedRef.current) return;
    perfStart("thu-tien");
    setProcessing(true);
    try {
      await createPayment.mutateAsync({
        orderId,
        method: paidMethod,
        amount: totalAmount,
        tip: 0,
      });
      finish(paidMethod, shouldPrint);
    } catch {
      // Lỗi đã có toast từ mutateAsync.
    } finally {
      setProcessing(false);
    }
  };

  const handleConfirmQrPaid = (shouldPrint: boolean) => recordPayment("transfer", shouldPrint);

  const handlePaymentSubmit = async (shouldPrint: boolean) => {
    // Chặn cả ở hàm (không chỉ ở nút): tiền mặt thiếu / trống / vượt trần thì không ghi thu.
    if (!isQrMethod && !cashCheck.ok) return;
    if (isQrMethod) {
      await handleQrBill(method === "momo" ? "momo" : "sepay");
      return;
    }
    await recordPayment(method, shouldPrint);
  };

  /**
   * Tiền khách đưa (anh Toàn duyệt 14/12): CHỈ số nguyên đồng, trần 20.000.000đ.
   * Trống / thiếu / vượt trần → khoá CẢ HAI nút thu và ghi lý do ngay dưới ô.
   * Trước đây ô kiểu number nhận cả "1e5", số âm, số lẻ, và thiếu tiền vẫn thu được.
   * Chỉ áp cho Tiền mặt — Thẻ/Chuyển khoản không có ô này.
   */
  const MAX_CASH_VND = 20_000_000;
  const totalVnd = Math.ceil(totalAmount / 100);
  // Đơn lớn hơn trần (đơn sỉ) thì trần nâng bằng tổng đơn, kẻo không bao giờ thu tiền mặt được.
  const cashCap = Math.max(MAX_CASH_VND, totalVnd);
  const tenderedVnd = amountTendered === "" ? null : Number(amountTendered);
  const cashCheck: { ok: boolean; short?: boolean; msg?: string; change?: number } =
    method !== "cash"
      ? { ok: true }
      : tenderedVnd === null
        ? { ok: false, msg: lang === "vi" ? "Nhập số tiền khách đưa" : "Enter cash received" }
        : tenderedVnd > cashCap
          ? { ok: false, msg: `${lang === "vi" ? "Tối đa" : "Max"} ${formatCurrency(cashCap * 100)}` }
          : tenderedVnd < totalVnd
            ? { ok: false, short: true, msg: `${lang === "vi" ? "Thiếu" : "Short"} ${formatCurrency((totalVnd - tenderedVnd) * 100)}` }
            : { ok: true, change: (tenderedVnd - totalVnd) * 100 };
  /** Mấy mệnh giá khách hay đưa: đủ tiền + các mốc tròn gần nhất (tối đa 5 nút). */
  const quickAmounts = (() => {
    const set = new Set<number>([totalVnd]);
    for (const b of [10_000, 20_000, 50_000, 100_000, 200_000, 500_000]) if (b > totalVnd) set.add(b);
    for (const r of [10_000, 50_000, 100_000, 500_000, 1_000_000]) set.add(Math.ceil(totalVnd / r) * r);
    return [...set].filter((v) => v >= totalVnd && v <= cashCap).sort((a, b) => a - b).slice(0, 5);
  })();
  const payBlocked = processing || !cashCheck.ok;
  const transferRequest = paymentRequest as any;
  const expiresAt = transferRequest?.expires_at ? new Date(transferRequest.expires_at) : null;
  const isExpired = Boolean(expiresAt && Date.now() > expiresAt.getTime());
  /**
   * ⚠️ `cancelled` PHẢI có nhánh riêng. Trước đây nó rơi vào nhánh cuối và hiện
   * "Đang chờ chuyển khoản" — thu ngân ngồi chờ một tờ phiếu đã chết, khách quét
   * vào cũng không bao giờ chốt được.
   */
  const isCancelled = transferRequest?.status === "cancelled";
  const transferStatus = transferRequest?.status === "paid"
    ? "Đã nhận tiền"
    : transferRequest?.paid_amount > 0 && transferRequest.paid_amount < transferRequest.amount
      ? "Thiếu tiền"
      : isCancelled
        ? "Phiếu đã huỷ — món trên bàn đã đổi"
        : isExpired || transferRequest?.status === "expired"
          ? "Quá hạn"
          : transferRequest
            ? "Đang chờ chuyển khoản"
            : "";

  // ⚠️ Thứ tự GIỮ NHƯ BẢN CŨ (Tiền mặt / Thẻ / Chuyển khoản): thu ngân bấm theo vị
  // trí. Đảo Thẻ ↔ Chuyển khoản là ô thứ 2 thành luồng QR → trạm in thừa phiếu QR.
  const methods = [
    { id: "cash", label: t("payments.cash"), icon: Banknote },
    { id: "card", label: t("payments.card"), icon: CreditCard },
    { id: "transfer", label: t("payments.transfer"), icon: Landmark },
    ...(momoEnabled ? [{ id: "momo", label: "MoMo", icon: Wallet }] : []),
  ];

  return (
    <Dialog open={open} onOpenChange={(val) => !processing && onOpenChange(val)}>
      {/* overflow-x-hidden ở thân cuộn: khoá hẳn chiều ngang. Theo luật CSS khoá
          một chiều là chiều kia tự thành cuộn được — nội dung lỡ rộng hơn khung thì
          nó âm thầm trượt ngang và cắt cụt, nhân viên không hề biết là mình đang
          thiếu chữ. */}
      <DialogContent className="flex max-h-[min(860px,calc(100dvh-2rem))] w-[calc(100%-1rem)] max-w-[460px] flex-col gap-0 overflow-hidden rounded-2xl p-0">
        <DialogHeader className="space-y-0.5 border-b border-border px-5 py-4 pr-14 text-left">
          <DialogTitle className="text-lg font-bold">
            {lang === "vi" ? "Tính tiền" : "Take payment"}
            {tableNumber ? ` · ${lang === "vi" ? "Bàn" : "Table"} ${tableNumber}` : ""}
          </DialogTitle>
          <p className="text-sm text-muted-foreground">
            {lang === "vi" ? "Đơn" : "Order"} #{orderNumber}
            {customerName ? ` · ${customerName}` : ""}
          </p>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-5 py-4 text-sm">
          {/* Tổng tiền — thứ quan trọng nhất của màn này, to và ở giữa. */}
          <div className="text-center">
            <div className="text-[34px] font-extrabold leading-tight tabular-nums text-accent-text">
              {formatCurrency(totalAmount)}
            </div>
            {taxAmount > 0 && (
              <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {t("pos.subtotal")} {formatCurrency(totalAmount - taxAmount)} · {t("pos.tax")}{" "}
                {formatCurrency(taxAmount)}
              </div>
            )}
          </div>

          {/* Phương thức. MoMo chỉ hiện khi chi nhánh đã bật + nhập khóa, kẻo thu
              ngân bấm vào rồi nhận lỗi cấu hình ngay trước mặt khách. */}
          <div
            role="group"
            aria-label={t("payments.method")}
            className={`grid gap-2 ${momoEnabled ? "grid-cols-4" : "grid-cols-3"}`}
          >
            {methods.map((item) => {
              const Icon = item.icon;
              const active = method === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  disabled={processing}
                  onClick={() => setMethod(item.id)}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] p-2 text-sm font-semibold transition-colors ${
                    active
                      ? "border-primary bg-primary/10 text-accent-text"
                      : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  <Icon className="h-5.5 w-5.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Cảnh báo, KHÔNG chặn: khách in phiếu QR rồi đổi ý trả tiền mặt là
              chuyện có thật (dữ liệu 26-29/07 có 8 đơn kiểu đó). Chặn cứng chỉ
              đẻ ra cách lách tệ hơn. Nếu số liệu vẫn sai thì mới siết. */}
          {!isQrMethod && reusableQrRequest && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
              ⚠️ Đơn này đã in phiếu chuyển khoản QR. Chỉ chọn Tiền mặt/Thẻ nếu khách
              đổi ý trả kiểu khác.
            </p>
          )}

          {method === "cash" && (
            <div className="space-y-2">
              <label htmlFor="tendered" className="block text-base font-semibold">
                {lang === "vi" ? "Khách đưa" : "Cash received"}
              </label>
              <div className="flex flex-wrap gap-2">
                {quickAmounts.map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={amountTendered === String(v)}
                    disabled={processing}
                    onClick={() => setAmountTendered(String(v))}
                    className={`min-h-11 rounded-xl border-[1.5px] px-3.5 text-sm font-semibold tabular-nums transition-colors ${
                      amountTendered === String(v)
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:border-primary/40"
                    }`}
                  >
                    {v === totalVnd
                      ? lang === "vi" ? "Đủ tiền" : "Exact"
                      : `${(v / 1000).toLocaleString("vi-VN")}k`}
                  </button>
                ))}
              </div>
              {/* Chỉ nhận chữ số: bỏ hết dấu chấm, chữ, dấu trừ ngay khi gõ. */}
              <input
                id="tendered"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={9}
                placeholder="0"
                value={amountTendered}
                disabled={processing}
                aria-describedby="tendered-check"
                aria-invalid={!cashCheck.ok}
                onChange={(e) => setAmountTendered(e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, ""))}
                className={`h-12 w-full rounded-xl border-[1.5px] bg-background px-3 text-right text-lg font-semibold tabular-nums outline-none focus:border-primary ${
                  cashCheck.ok ? "border-border" : "border-destructive"
                }`}
              />
              <div
                id="tendered-check"
                aria-live="polite"
                className="flex items-baseline justify-between gap-3 px-0.5 font-semibold"
              >
                {cashCheck.ok ? (
                  <>
                    <span className="text-muted-foreground">{lang === "vi" ? "Tiền thừa" : "Change"}</span>
                    <b className="shrink-0 whitespace-nowrap text-[22px] tabular-nums text-accent-text">
                      {formatCurrency(cashCheck.change ?? 0)}
                    </b>
                  </>
                ) : (
                  <>
                    <span className="min-w-0 text-sm text-destructive">
                      {cashCheck.short ? (lang === "vi" ? "Khách đưa thiếu, chưa tính tiền được" : "Not enough cash yet") : ""}
                    </span>
                    <b className="shrink-0 whitespace-nowrap text-base tabular-nums text-destructive">{cashCheck.msg}</b>
                  </>
                )}
              </div>
            </div>
          )}

          {method === "card" && (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
              {lang === "vi"
                ? "Quẹt thẻ trên máy POS ngân hàng xong rồi mới bấm Tính tiền."
                : "Swipe on the bank terminal first, then confirm."}
            </p>
          )}

          {isQrMethod && transferRequest && (
            <div className="space-y-3 rounded-xl border bg-muted/20 p-4 animate-in fade-in duration-200">
              <div className="flex items-center justify-between gap-3">
                <div className="font-semibold flex items-center gap-2">
                  <Clock3 className="h-4 w-4 text-accent-text" />
                  {transferStatus}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleQrBill(method === "momo" ? "momo" : "sepay")}
                  disabled={processing}
                >
                  {transferRequest.status === "expired" || isExpired || isCancelled
                    ? "In phiếu mới"
                    : "In lại phiếu"}
                </Button>
              </div>
              {/* Cầu nối ngân hàng chết thì đơn KHÔNG tự chốt, mà nó chết rất
                  âm thầm — 04/08/2026 im 9 tiếng liền, hai lượt chuyển khoản
                  phải bấm tay mà không ai biết là hỏng. Dòng này để thu ngân
                  thấy ngay lúc đang chờ tiền, chứ không phải phát hiện ra vào
                  cuối ngày khi đối sổ. */}
              {/* Tiền đã về tài khoản nhưng không khớp phiếu. Đây là tin quan
                  trọng nhất có thể hiện ở màn này — tiền của khách đang nằm
                  trong tài khoản mà đơn chưa chốt. Để trên cả cảnh báo cầu nối. */}
              {mismatch && (
                <div className="rounded-md border border-destructive bg-destructive/10 px-2 py-2 text-xs text-destructive">
                  <div className="font-bold">⚠️ Đã nhận {formatCurrency(mismatch.received)} nhưng chưa chốt được</div>
                  <div className="mt-0.5">
                    Bàn đang cần trả <b>{formatCurrency(mismatch.due)}</b> — món đã đổi sau khi in phiếu.
                  </div>
                  <div className="mt-1">
                    Kiểm lại món trên bàn, rồi bấm <b>In phiếu mới</b>. Nếu số tiền khách chuyển
                    đã đủ, thu phần còn thiếu hoặc bấm nút xanh bên dưới để chốt tay.
                  </div>
                </div>
              )}
              {/* Số tiền THẬT trên tờ phiếu khách đang cầm, do máy chủ tính.
                  Màn hình này có thể đang hiện con số cũ trong bộ nhớ đệm —
                  chỉ hiện thêm dòng này khi hai số khác nhau, để thu ngân đọc
                  đúng cái khách phải trả chứ không đọc cái trên đầu màn hình. */}
              {!isCancelled && transferRequest.amount !== totalAmount && (
                <p className="rounded-md bg-amber-500/10 px-2 py-1.5 text-xs font-semibold text-amber-700">
                  Phiếu đã in ghi <b>{formatCurrency(transferRequest.amount)}</b> — đây mới là số
                  khách phải chuyển.
                </p>
              )}
              {isCancelled && !mismatch && (
                <p className="rounded-md bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
                  ⚠️ Món trên bàn đã đổi sau khi in phiếu, nên phiếu QR cũ không dùng được nữa.
                  Bấm <b>In phiếu mới</b> rồi đưa khách tờ mới.
                </p>
              )}
              {bridgeDown && (
                <p className="rounded-md bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
                  ⚠️ Cầu nối ngân hàng mất tín hiệu
                  {typeof bridge?.minutesSince === "number" ? ` ${bridge.minutesSince} phút` : ""} — đơn
                  này sẽ <strong>KHÔNG tự chốt</strong>. Khách chuyển xong thì bấm nút xanh bên dưới.
                  {bridge?.listenerOk === false && " (Điện thoại đã tắt quyền đọc thông báo.)"}
                </p>
              )}
              {/* ⚠️ KHÔNG vẽ mã QR ở đây, ở bất kỳ máy nào.
                  Trước đây máy bấm đơn tự dựng QR rồi hiện lên màn hình, nên
                  điện thoại nhân viên thành ra một cái QR chuyển khoản di động.
                  Chủ quán chốt: mọi mã phải do TRẠM QUẦY in ra giấy rồi bưng cho
                  khách. Máy chủ gửi thẳng lệnh in qua WS `print:transfer`; màn
                  hình này chỉ còn là chỗ theo dõi và xác nhận đã nhận tiền. */}
              <div className="rounded-lg border border-dashed bg-background/60 p-3 text-xs leading-snug">
                <div className="font-semibold text-foreground">
                  Đã gửi phiếu QR ra trạm quầy — lấy phiếu đem cho khách
                </div>
                <div className="mt-0.5 text-muted-foreground">
                  {method === "momo"
                    ? "Trên phiếu ghi rõ khách quét bằng app MoMo."
                    : "Trên phiếu ghi rõ khách quét bằng app ngân hàng."}{" "}
                  Không thấy phiếu ra thì bấm “In lại phiếu”.
                </div>
              </div>
              <div className="space-y-1 text-xs">
                {method !== "momo" && (
                  <div>Mã: <span className="font-mono font-bold">{transferRequest.payment_code}</span></div>
                )}
                <div>
                  Hết hạn: {expiresAt ? expiresAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "-"}
                </div>
                <div>Số tiền: {formatCurrency(transferRequest.amount)}</div>
                {transferRequest.paid_amount > 0 && transferRequest.paid_amount < transferRequest.amount && (
                  <div className="text-destructive">Đã nhận: {formatCurrency(transferRequest.paid_amount)}</div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Hàng nút chốt — KHÔNG dùng DialogFooter dùng chung.
            DialogFooter đổi bố cục theo `sm:`, mà `sm:` đo theo MÀN HÌNH chứ không
            đo theo khung: máy POS màn rộng nên nó bật ngang 3 nút trong khung hẹp
            → đội ra ngoài, cắt cụt số tiền. Ở đây lưới 2 cột CỐ ĐỊNH.

            "Không in" và "& In" là HAI NÚT TO NGANG NHAU (anh Toàn chốt 26/11/2026):
            quán dùng "không in" rất nhiều (khách hay không lấy hóa đơn). Khác MÀU
            để không bấm nhầm. */}
        <div className="flex flex-col gap-2 border-t border-border px-5 pb-4 pt-3">
          {isQrMethod && transferRequest ? (
            // ĐÃ in phiếu QR → việc chính là xác nhận khách đã chuyển. Trước đây không
            // có nút này nên thu ngân bấm Tiền mặt/Thẻ, doanh thu chuyển khoản = 0.
            <div className="grid grid-cols-2 gap-2">
              <Button
                onClick={() => handleConfirmQrPaid(false)}
                disabled={processing}
                className="h-16 w-full whitespace-normal rounded-xl px-2 text-base font-bold leading-tight bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {processing ? <Loader2 className="h-5 w-5 animate-spin" /> : "Đã chuyển – KHÔNG IN"}
              </Button>
              <Button
                variant="outline"
                onClick={() => handleConfirmQrPaid(true)}
                disabled={processing}
                className="h-16 w-full whitespace-normal rounded-xl px-2 text-base font-bold leading-tight border-2 border-emerald-600 text-emerald-700 dark:text-emerald-400"
              >
                <Printer className="h-5 w-5 shrink-0" />
                Đã chuyển &amp; IN
              </Button>
            </div>
          ) : isQrMethod ? (
            // Chuyển khoản chưa in phiếu: chỉ MỘT nút — phiếu đó mang mã QR cho khách
            // quét, không in thì khách không có gì để quét.
            <Button
              onClick={() => handlePaymentSubmit(true)}
              disabled={processing}
              className="h-16 w-full rounded-xl text-base font-bold"
            >
              {processing ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <>
                  <Printer className="h-5 w-5 mr-2" />
                  In phiếu tạm tính QR
                </>
              )}
            </Button>
          ) : (
            // Tiền mặt thiếu / trống / vượt trần → khoá CẢ HAI nút (lý do ghi dưới ô).
            <div className="grid grid-cols-2 gap-2">
              <Button
                onClick={() => handlePaymentSubmit(false)}
                disabled={payBlocked}
                className="h-16 w-full whitespace-normal rounded-xl px-2 text-base font-bold leading-tight"
              >
                {processing ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : lang === "vi" ? (
                  "Tính tiền – KHÔNG IN"
                ) : (
                  "Pay – no receipt"
                )}
              </Button>
              <Button
                variant="outline"
                onClick={() => handlePaymentSubmit(true)}
                disabled={payBlocked}
                className="h-16 w-full whitespace-normal rounded-xl px-2 text-base font-bold leading-tight border-2 border-primary text-accent-text"
              >
                <Printer className="h-5 w-5 shrink-0" />
                {lang === "vi" ? "Tính tiền & IN" : "Pay & print"}
              </Button>
            </div>
          )}

          <Button
            variant="ghost"
            className="h-11 w-full"
            onClick={() => onOpenChange(false)}
            disabled={processing}
          >
            {t("common.cancel")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Công tắc dự phòng (lib/ui-fallback.ts): máy bật "Bán hàng kiểu cũ" thì dùng
 * bản trước Đợt 2 — cùng props. Xoá khi Đợt 2 chạy ổn.
 */
export function PosPaymentDialog(props: Parameters<typeof PosPaymentDialogNew>[0]) {
  return useUiFallback("pos") ? <PosPaymentDialogLegacy {...props} /> : <PosPaymentDialogNew {...props} />;
}
