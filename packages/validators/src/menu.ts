import { z } from "zod";
import { displayNameSchema, publicImageUrlSchema, sortOrderSchema } from "./common";

/*
 * Thực đơn. Quy ước chung của các cặp create/update:
 *  - Trường có giá trị mặc định chỉ được điền lúc TẠO. Lúc sửa, trường nào không gửi
 *    thì giữ nguyên trong DB, không bị mặc định đè lên.
 *  - Tiền tính bằng XU (×100).
 */

// ── Danh mục ──

export const createCategorySchema = z.object({
  name: displayNameSchema,
  description: z.string().max(500).optional(),
  imageUrl: publicImageUrlSchema.optional(),
  sortOrder: sortOrderSchema.default(0),
  isActive: z.boolean().default(true),
});
export const updateCategorySchema = createCategorySchema.partial();

// ── Món ──

export const createMenuItemSchema = z.object({
  categoryId: z.string().uuid(),
  name: displayNameSchema,
  description: z.string().max(1000).optional(),
  price: z.number().int().min(0, "El precio no puede ser negativo"),
  imageUrl: publicImageUrlSchema.optional(),
  isAvailable: z.boolean().default(true),
  sortOrder: sortOrderSchema.default(0),
  preparationTimeMin: z.number().int().min(1).max(120).optional(),
  /** Đơn vị tính in trên phiếu: Ly, Phần, Gói… */
  unit: z.string().max(20).optional(),
});
export const updateMenuItemSchema = createMenuItemSchema.partial();

// ── Nhóm tùy chọn ──

export const createModifierGroupSchema = z.object({
  name: displayNameSchema,
  minSelections: z.number().int().min(0).default(0),
  maxSelections: z.number().int().min(1).default(1),
  isRequired: z.boolean().default(false),
  /** Bỏ trống thì máy chủ xếp xuống cuối. */
  sortOrder: sortOrderSchema.optional(),
});
export const updateModifierGroupSchema = createModifierGroupSchema.partial();

// ── Tùy chọn ──

/** Cho giá ÂM: loại hạt rẻ hơn thì trừ tiền. Chặn ở 1 triệu đồng mỗi chiều. */
const modifierPriceSchema = z.number().int().min(-100_000_000).max(100_000_000);
/** `number` = nhân viên GÕ SỐ lúc bán (vd "Đường 13g"); `choice` = bấm chọn. */
const inputTypeSchema = z.enum(["choice", "number"]);
/** Đơn vị và khoảng số chỉ có nghĩa với kiểu `number`. */
const inputUnitSchema = z.string().trim().max(16);
const inputNumberSchema = z.number().finite();

export const createModifierSchema = z.object({
  groupId: z.string().uuid(),
  name: displayNameSchema,
  price: modifierPriceSchema.default(0),
  isAvailable: z.boolean().default(true),
  sortOrder: sortOrderSchema.optional(),
  inputType: inputTypeSchema.default("choice"),
  unit: inputUnitSchema.optional(),
  minValue: inputNumberSchema.optional(),
  maxValue: inputNumberSchema.optional(),
  defaultValue: inputNumberSchema.optional(),
});

/** Không đổi được nhóm (`groupId`). Gửi `null` để xoá đơn vị / khoảng số. */
export const updateModifierSchema = z.object({
  name: displayNameSchema.optional(),
  price: modifierPriceSchema.optional(),
  isAvailable: z.boolean().optional(),
  sortOrder: sortOrderSchema.optional(),
  inputType: inputTypeSchema.optional(),
  unit: inputUnitSchema.nullable().optional(),
  minValue: inputNumberSchema.nullable().optional(),
  maxValue: inputNumberSchema.nullable().optional(),
  defaultValue: inputNumberSchema.nullable().optional(),
});

/** Gắn một nhóm tùy chọn vào món. */
export const linkModifierGroupSchema = z.object({ groupId: z.string().uuid() });
