import type { ReceiptConfig } from "@/components/print-ticket";

/**
 * Mẫu phiếu dạng biểu mẫu phẳng (mỗi ô một khoá) ↔ `settings.receipt` trong DB ↔
 * cấu hình hàm in nhận. Ba chiều đổi nằm chung ở đây để thêm một mục phiếu là thấy
 * ngay phải sửa đủ ba chỗ.
 */

export type SeparatorStyle = "dashed" | "solid" | "double" | "stars" | "none";
export type FontSize = "small" | "medium" | "large";

export const DEFAULT_RECEIPT_FORM = {
  // Chung
  topFeedLines: 4,
  bottomFeedLines: 1,
  paper: "80" as "58" | "80",
  fontSize: "medium" as FontSize,
  utf8Bitmap: false,
  separator: "dashed" as SeparatorStyle,
  // Hóa đơn
  headerText: "",
  footerText: "Cảm ơn quý khách và Hẹn gặp lại!",
  showAddress: true,
  showPhone: false,
  showCustomer: true,
  showPaymentMethod: true,
  showVat: true,
  // Phiếu đặt món
  kitchenTitle: "PHIẾU ĐẶT ĐỒ",
  kitchenFooterText: "Toda Cafe",
  kitchenShowTitle: true,
  kitchenShowStaff: true,
  kitchenShowTime: true,
  kitchenShowOrderNumber: true,
  // Phiếu tạm tính
  transferTitle: "PHIẾU TẠM TÍNH",
  transferNote: "Mã quá hạn vui lòng xin phiếu mới.",
  transferShowAddress: true,
  transferShowCustomer: true,
  transferShowBank: true,
  transferShowExpiry: true,
};

export type ReceiptForm = typeof DEFAULT_RECEIPT_FORM;

/** `settings.receipt` → biểu mẫu. Quán chưa lưu mẫu lần nào thì dùng mẫu mặc định. */
export function receiptFormFrom(raw: any): ReceiptForm {
  if (!raw) return DEFAULT_RECEIPT_FORM;
  const show = raw.show || {};
  const kc = raw.kitchen || {};
  const kShow = kc.show || {};
  const tc = raw.transfer || {};
  const tShow = tc.show || {};
  return {
    topFeedLines: Math.min(10, Math.max(0, Number(raw.top_feed_lines ?? 4))),
    bottomFeedLines: Math.min(5, Math.max(0, Number(raw.bottom_feed_lines ?? 1))),
    paper: raw.paper === "58" ? "58" : "80",
    fontSize: raw.font_size === "small" || raw.font_size === "large" ? raw.font_size : "medium",
    utf8Bitmap: !!raw.utf8_bitmap,
    separator: (["dashed", "solid", "double", "stars", "none"].includes(raw.separator)
      ? raw.separator
      : "dashed") as SeparatorStyle,
    headerText: Array.isArray(raw.header_lines) ? raw.header_lines.join("\n") : "",
    footerText: Array.isArray(raw.footer_lines)
      ? raw.footer_lines.join("\n")
      : DEFAULT_RECEIPT_FORM.footerText,
    showAddress: show.address ?? true,
    showPhone: show.phone ?? false,
    showCustomer: show.customer ?? true,
    showPaymentMethod: show.payment_method ?? true,
    showVat: show.vat ?? true,
    kitchenTitle: typeof kc.title === "string" && kc.title.trim() ? kc.title : DEFAULT_RECEIPT_FORM.kitchenTitle,
    kitchenFooterText: Array.isArray(kc.footer_lines)
      ? kc.footer_lines.join("\n")
      : DEFAULT_RECEIPT_FORM.kitchenFooterText,
    kitchenShowTitle: kShow.title ?? true,
    kitchenShowStaff: kShow.staff ?? true,
    kitchenShowTime: kShow.time ?? true,
    kitchenShowOrderNumber: kShow.order_number ?? true,
    transferTitle: typeof tc.title === "string" && tc.title.trim() ? tc.title : DEFAULT_RECEIPT_FORM.transferTitle,
    transferNote: typeof tc.note === "string" ? tc.note : DEFAULT_RECEIPT_FORM.transferNote,
    transferShowAddress: tShow.address ?? true,
    transferShowCustomer: tShow.customer ?? true,
    transferShowBank: tShow.bank_info ?? true,
    transferShowExpiry: tShow.expiry ?? true,
  };
}

/** Biểu mẫu → cấu hình cho hàm in (in thử cả khi chưa lưu). */
export function receiptConfigFrom(form: ReceiptForm): ReceiptConfig {
  return {
    topFeedLines: form.topFeedLines,
    bottomFeedLines: form.bottomFeedLines,
    fontSize: form.fontSize,
    paper: form.paper,
    utf8Bitmap: form.utf8Bitmap,
    separator: form.separator,
    headerLines: form.headerText.split("\n").map((l) => l.trim()).filter(Boolean),
    footerLines: form.footerText.split("\n").map((l) => l.trim()).filter(Boolean),
    show: {
      address: form.showAddress,
      phone: form.showPhone,
      customer: form.showCustomer,
      paymentMethod: form.showPaymentMethod,
      vat: form.showVat,
    },
    kitchen: {
      title: form.kitchenTitle.trim() || "PHIẾU ĐẶT ĐỒ",
      footerLines: form.kitchenFooterText.split("\n").map((l) => l.trim()).filter(Boolean),
      show: {
        title: form.kitchenShowTitle,
        staff: form.kitchenShowStaff,
        time: form.kitchenShowTime,
        orderNumber: form.kitchenShowOrderNumber,
      },
    },
    transfer: {
      title: form.transferTitle.trim() || "PHIẾU TẠM TÍNH",
      note: form.transferNote.trim(),
      show: {
        address: form.transferShowAddress,
        customer: form.transferShowCustomer,
        bankInfo: form.transferShowBank,
        expiry: form.transferShowExpiry,
      },
    },
  };
}

/** Biểu mẫu → `settings.receipt` gửi lên máy chủ. */
export function receiptPayloadFrom(form: ReceiptForm) {
  return {
    top_feed_lines: form.topFeedLines,
    bottom_feed_lines: form.bottomFeedLines,
    paper: form.paper,
    font_size: form.fontSize,
    utf8_bitmap: form.utf8Bitmap,
    separator: form.separator,
    header_lines: form.headerText.split("\n").map((l) => l.trim()).filter(Boolean),
    footer_lines: form.footerText.split("\n").map((l) => l.trim()).filter(Boolean),
    show: {
      address: form.showAddress,
      phone: form.showPhone,
      customer: form.showCustomer,
      payment_method: form.showPaymentMethod,
      vat: form.showVat,
    },
    kitchen: {
      title: form.kitchenTitle.trim() || "PHIẾU ĐẶT ĐỒ",
      footer_lines: form.kitchenFooterText.split("\n").map((l) => l.trim()).filter(Boolean),
      show: {
        title: form.kitchenShowTitle,
        staff: form.kitchenShowStaff,
        time: form.kitchenShowTime,
        order_number: form.kitchenShowOrderNumber,
      },
    },
    transfer: {
      title: form.transferTitle.trim() || "PHIẾU TẠM TÍNH",
      note: form.transferNote.trim(),
      show: {
        address: form.transferShowAddress,
        customer: form.transferShowCustomer,
        bank_info: form.transferShowBank,
        expiry: form.transferShowExpiry,
      },
    },
  };
}
