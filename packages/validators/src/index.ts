import { z } from "zod";

export { idParamSchema } from "./common";
export * from "./branch";
export * from "./inventory";
export * from "./menu";
export * from "./report";

// Auth validators
export const loginSchema = z.object({
  email: z.string().email("Email inválido"),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres"),
});

export const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2).max(255),
  role: z.enum(["org_admin", "branch_manager", "cashier", "waiter", "kitchen"]),
  branchIds: z.array(z.string().uuid()).min(1, "Vui lòng phân công ít nhất một chi nhánh"),
});

// Space validators
export const createSpaceSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(500).optional(),
  floorNumber: z.number().int().min(0).default(1),
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const updateSpaceSchema = createSpaceSchema.partial();

// Table validators
export const createTableSchema = z.object({
  number: z.number().int().min(1),
  capacity: z.number().int().min(1).max(50).default(4),
  spaceId: z.string().uuid().optional(),
});

export const updateTableStatusSchema = z.object({
  status: z.enum(["available", "occupied", "reserved", "maintenance"]),
});

// Customer session (legacy QR flow; phase 1 prioritizes staff-created orders)
export const startSessionSchema = z.object({
  customerName: z.string().min(1, "Vui lòng nhập tên").max(255),
  customerPhone: z.string().max(20).optional(),
});

// Order validators
// Món thường: có menuItemId. Món nhập tay (ngoài menu): bỏ menuItemId, truyền
// customName + customPrice (cents, tối đa 10 triệu đồng/món để chặn gõ nhầm).
export const createOrderItemSchema = z
  .object({
    menuItemId: z.string().uuid().optional(),
    customName: z.string().trim().min(1).max(255).optional(),
    customPrice: z.number().int().min(0).max(1_000_000_000).optional(),
    quantity: z.number().int().min(1).max(99),
    notes: z.string().max(500).optional(),
    modifiers: z.array(z.object({
      modifierId: z.string().uuid(),
      /**
       * Con số nhân viên gõ — CHỈ cho tùy chọn `input_type = "number"`.
       * Máy chủ kiểm lại theo min/max khai trong thực đơn và từ chối đơn nếu
       * thiếu hoặc ngoài khoảng (xem `resolveOrderItems`), nên đừng tin số này.
       */
      value: z.number().finite().optional(),
    })).default([]),
  })
  .refine(
    (i) => i.menuItemId || (i.customName && i.customPrice !== undefined),
    { message: "Món phải có menuItemId hoặc customName + customPrice" },
  );

export const createOrderSchema = z.object({
  type: z.enum(["dine_in", "takeout", "delivery"]).default("dine_in"),
  customerName: z.string().max(255).optional(),
  notes: z.string().max(500).optional(),
  items: z.array(createOrderItemSchema).min(1, "Đơn hàng phải có ít nhất một món"),
  tableId: z.string().uuid().optional(),
  tableSessionId: z.string().uuid().optional(),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(["pending", "confirmed", "preparing", "ready", "served", "completed", "cancelled"]),
});

export const updateOrderItemStatusSchema = z.object({
  status: z.enum(["pending", "preparing", "ready", "served"]),
});

// Payment validators
export const createPaymentSchema = z.object({
  orderId: z.string().uuid(),
  method: z.enum(["cash", "card", "yape", "plin", "transfer", "other"]),
  amount: z.number().int().min(1),
  reference: z.string().max(255).optional(),
  tip: z.number().int().min(0).default(0),
});

export const createPaymentRequestSchema = z.object({
  orderId: z.string().uuid(),
  amount: z.number().int().min(1).optional(),
  /**
   * Nguồn tiền: "sepay" = QR chuyển khoản VietQR (khách quét bằng app ngân hàng),
   * "momo" = QR động MoMo (khách quét bằng app MoMo). Mặc định sepay để mọi
   * máy khách cũ chưa gửi trường này vẫn chạy y như trước.
   */
  provider: z.enum(["sepay", "momo"]).optional(),
});

// Cash register shift validators (tiền lưu dạng cents)
export const openShiftSchema = z.object({
  openingCash: z.number().int().min(0).default(0),
  note: z.string().max(500).optional(),
});

export const closeShiftSchema = z.object({
  closingCash: z.number().int().min(0),
  note: z.string().max(500).optional(),
});

// Query validators for GET endpoints
export const orderQuerySchema = z.object({
  status: z.enum(["pending", "confirmed", "preparing", "ready", "served", "completed", "cancelled"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  /** Ngày theo giờ VN, 'YYYY-MM-DD'. Bỏ trống = mọi ngày (như trước). */
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /*
   * Bộ lọc thêm cho trang Đơn hàng (Đợt 3, 17/12/2026). Đều TÙY CHỌN — bản web cũ
   * không gửi thì máy chủ trả y như trước.
   */
  /** 'open' = chưa đóng (mọi trạng thái trừ completed/cancelled). */
  state: z.enum(["open"]).optional(),
  type: z.enum(["dine_in", "takeout", "delivery"]).optional(),
  /** Tìm trên CẢ SỔ (trước đây web chỉ lọc trong 20 đơn của trang đang xem): số phiếu, số bàn, tên khách. */
  q: z.string().trim().max(60).optional(),
  /** Phiếu đặt món (phiếu gốc): 'unprinted' = có sổ in mà chưa ra giấy đủ; 'ok' = đã in đủ. */
  print: z.enum(["unprinted", "ok"]).optional(),
  /** 'unpaid' = chưa thu đủ (trừ đơn huỷ); còn lại = có khoản thu bằng phương thức đó. */
  pay: z.enum(["unpaid", "cash", "card", "transfer", "yape", "plin", "other"]).optional(),
});

/**
 * Sổ tính tiền (trang Thanh toán, Đợt 3 — 19/12/2026). Mỗi dòng là MỘT LẦN tính
 * tiền (một khoản `payments`), không phải một đơn: đơn trả nửa tiền mặt nửa chuyển
 * khoản ra 2 dòng. Ngày theo giờ VN như `orderQuerySchema`.
 */
export const paymentLedgerQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** 'other' gom cả yape/plin/other (phương thức cũ của bản gốc). */
  method: z.enum(["cash", "card", "transfer", "other"]).optional(),
  status: z.enum(["completed", "pending", "refunded"]).optional(),
  /** Số phiếu hoặc mã tham chiếu (nội dung chuyển khoản). */
  q: z.string().trim().max(60).optional(),
});
