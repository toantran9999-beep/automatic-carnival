import { z } from "zod";
import { displayNameSchema } from "./common";

/*
 * Kho. Số lượng luôn theo ĐƠN VỊ NỀN (g/ml/cái), giá theo XU trên một đơn vị nền.
 */

const itemUnitSchema = z.string().min(1).max(50);
const costSchema = z.number().int().min(0);
/** Mã vạch nhà sản xuất. Bỏ trống thì vẫn còn mã nội bộ "TODA-0001" máy chủ tự cấp. */
const barcodeSchema = z.string().max(64).optional().nullable();
/** Chữ cho người đọc: "lon 380g", "thùng 12 lon". */
const packLabelSchema = z.string().max(50).optional().nullable();
/** Bắt buộc có lý do: xuất kho không ghi thì tháng sau không ai giải thích được. */
const reasonSchema = z.string().min(1).max(500);
const vnDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");

/** Mỗi phiếu một mớ dòng, chặn trên để một lần gửi không giữ khoá kho quá lâu. */
const linesOf = <T extends z.ZodTypeAny>(line: T) => z.array(line).min(1).max(200);

// ── Mặt hàng ──

export const createInventoryItemSchema = z.object({
  categoryId: z.string().uuid().optional(),
  name: displayNameSchema,
  unit: itemUnitSchema,
  currentStock: z.number().min(0).default(0),
  minStock: z.number().min(0).default(0),
  costPerUnit: costSchema.default(0),
  barcode: barcodeSchema,
  /** 1 lần quét = bao nhiêu đơn vị nền (1 lon sữa đặc = 380 g). */
  packSize: z.number().positive().default(1),
  packLabel: packLabelSchema,
});

/** Cố ý KHÔNG có `currentStock`: tồn kho chỉ đổi qua phiếu, để còn dấu vết đối soát. */
export const updateInventoryItemSchema = z.object({
  name: displayNameSchema.optional(),
  unit: itemUnitSchema.optional(),
  minStock: z.number().min(0).optional(),
  costPerUnit: costSchema.optional(),
  categoryId: z.string().uuid().optional().nullable(),
  barcode: barcodeSchema,
  packSize: z.number().positive().optional(),
  packLabel: packLabelSchema,
  isActive: z.boolean().optional(),
  trackStock: z.boolean().optional(),
});

export const createInventoryCategorySchema = z.object({ name: displayNameSchema });

/** Mã vừa quét: mã vạch nhà sản xuất hoặc mã nội bộ. */
export const inventoryLookupQuerySchema = z.object({ code: z.string().min(1).max(64) });

// ── Phiếu kho ──

/** Xuất kho có nhiều lý do khác nhau, gộp chung là báo cáo hao hụt sai. */
export const inventoryMovementTypes = ["purchase", "consumption", "waste", "adjustment", "issue"] as const;

export const createInventoryMovementSchema = z.object({
  itemId: z.string().uuid(),
  type: z.enum(inventoryMovementTypes),
  /** ⚠️ CÓ DẤU với `adjustment` (kiểm kê thiếu thì ghi âm); loại khác do `type` quyết định hướng. */
  quantity: z.number(),
  reference: z.string().max(255).optional(),
  notes: z.string().max(500).optional(),
  unitCost: costSchema.optional().nullable(),
});

export const movementQuerySchema = z.object({ itemId: z.string().uuid().optional() });

export const createStockReceiptSchema = z.object({
  lines: linesOf(
    z.object({
      itemId: z.string().uuid(),
      quantity: z.number().positive(),
      unitCost: costSchema.optional().nullable(),
    }),
  ),
  reference: z.string().max(255).optional(),
  notes: z.string().max(500).optional(),
});

/** Số âm chỉ hợp lệ với `adjustment`, máy chủ kiểm lại. */
export const createStockIssueSchema = z.object({
  lines: linesOf(z.object({ itemId: z.string().uuid(), quantity: z.number() })),
  type: z.enum(["issue", "waste", "adjustment"]),
  reason: reasonSchema,
});

/**
 * Kiểm kê theo SỐ ĐẾM THẬT, không phải chênh lệch: máy chủ tự tính lệch lúc đang giữ khoá
 * dòng, nên đơn bán chen vào giữa lúc đếm không làm sai số. Bên gọi đừng tự trừ.
 */
export const createStocktakeSchema = z.object({
  lines: linesOf(
    z.object({
      itemId: z.string().uuid(),
      /** Theo đơn vị nền, bên gọi đã nhân `pack_size`. */
      counted: z.number().min(0).max(10_000_000),
    }),
  ),
  reason: reasonSchema,
});

/** Báo cáo theo kỳ, ngày giờ VN. */
export const inventoryReportQuerySchema = z.object({ startDate: vnDateSchema, endDate: vnDateSchema });

// ── Công thức ──

export const recipeParamSchema = z.object({ menuItemId: z.string().uuid() });

export const saveRecipeSchema = z.object({
  menuItemId: z.string().uuid(),
  ingredients: z
    .array(z.object({ inventoryItemId: z.string().uuid(), quantityUsed: z.number().positive() }))
    .min(1),
  /**
   * Phần chênh khi khách chọn tùy chọn. `replacesItemId` = phép THAY nguyên liệu (đổi loại
   * hạt), giữ nguyên lượng, khác hẳn cộng/trừ.
   */
  modifierIngredients: z
    .array(
      z.object({
        modifierId: z.string().uuid(),
        inventoryItemId: z.string().uuid(),
        quantityDelta: z.number(),
        replacesItemId: z.string().uuid().optional().nullable(),
        /**
         * 'absolute' = trừ ĐÚNG con số nhân viên gõ lúc bán (tùy chọn kiểu số), bỏ qua
         * `quantityDelta`. Mặc định 'delta'.
         */
        valueMode: z.enum(["delta", "absolute"]).optional(),
      }),
    )
    .optional(),
});

/** Đổi lô hạt cho một tùy chọn "Loại hạt". */
export const swapBeanLotSchema = z.object({
  modifierId: z.string().uuid(),
  /** Lô hạt thay VÀO. */
  inventoryItemId: z.string().uuid(),
  /** Lô hạt bị thay RA, chính là hạt nền trong công thức. */
  replacesItemId: z.string().uuid(),
});
