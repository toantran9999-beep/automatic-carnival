import { z } from "zod";

/**
 * Đường dẫn ảnh: tệp của quán ("/uploads/…") hoặc link http(s). Mọi kiểu khác
 * (vd "javascript:…") bị từ chối vì link này được gắn thẳng vào trang.
 */
export const publicImageUrlSchema = z
  .string()
  .trim()
  .refine(
    (value) => {
      if (value.startsWith("/")) return true;
      try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch {
        return false;
      }
    },
    "Duong dan anh khong hop le",
  );

/** Tên hiển thị của mọi thứ do quán tự đặt (món, danh mục, nguyên liệu…). */
export const displayNameSchema = z.string().min(1).max(255);

/** Vị trí trong danh sách, nhỏ đứng trước. */
export const sortOrderSchema = z.number().int().min(0);

/** `/:id` trên đường dẫn. */
export const idParamSchema = z.object({ id: z.string().uuid() });
