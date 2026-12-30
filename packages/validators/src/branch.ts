import { z } from "zod";
import { publicImageUrlSchema } from "./common";

/*
 * Quán (organization) và chi nhánh (branch). Lúc sửa, ô nào không gửi thì giữ nguyên.
 */

/** Tên quán, tên chi nhánh. */
const nameSchema = z.string().min(2).max(255);
/** Thuế phần vạn: 1000 = 10%. */
const taxRateSchema = z.number().int().min(0).max(10_000);
/** Cài đặt lặt vặt, lưu nguyên cục vào cột jsonb. */
const settingsSchema = z.record(z.unknown());

const contact = {
  address: z.string().max(500).optional(),
  phone: z.string().max(20).optional(),
};

export const createBranchSchema = z.object({
  name: nameSchema,
  /** Tên viết trên đường dẫn: chữ thường không dấu, số, gạch nối. Không trùng trong cùng quán. */
  slug: z.string().min(2).max(100).regex(/^[a-z0-9-]+$/),
  ...contact,
  timezone: z.string().default("Asia/Ho_Chi_Minh"),
  currency: z.string().length(3).default("VND"),
  taxRate: taxRateSchema.default(1000),
  settings: settingsSchema.optional(),
});
export const updateBranchSchema = createBranchSchema.partial();

export const updateOrgSettingsSchema = z.object({
  name: nameSchema.optional(),
  logoUrl: publicImageUrlSchema.nullable().optional(),
  settings: settingsSchema.optional(),
});

/** Trang Cài đặt. Các ô từ `inventoryEnabled` trở xuống mỗi ô là một khoá trong cột `settings`. */
export const updateBranchSettingsSchema = z.object({
  name: nameSchema.optional(),
  ...contact,
  taxRate: taxRateSchema.optional(),
  timezone: z.string().optional(),
  currency: z.string().length(3).optional(),
  settings: settingsSchema.optional(),

  inventoryEnabled: z.boolean().optional(),
  printMode: z.enum(["combined", "per_item"]).optional(),
  printDriver: z.enum(["browser_print", "rawbt_intent", "android_bridge"]).optional(),
  // Ẩn mục "POS (Bán hàng)" trên menu — nhân viên vào POS qua màn Bàn ăn (chọn bàn/mang về)
  hidePosNav: z.boolean().optional(),
  // Cấu hình mẫu hóa đơn — merge vào settings.receipt (không ghi đè settings khác như sepay)
  receipt: settingsSchema.optional(),
  // Nhóm "Bán chạy" trên màn Bán hàng (mặc định BẬT khi chưa có khóa trong settings)
  showBestSellers: z.boolean().optional(),
  bestSellersLimit: z.number().int().min(3).max(30).optional(),
  bestSellersDays: z.number().int().min(1).max(365).optional(),
  // Trạm quầy tự in hóa đơn khi cổng thanh toán báo tiền đã về (mặc định BẬT).
  autoPrintReceiptOnPaid: z.boolean().optional(),
});
