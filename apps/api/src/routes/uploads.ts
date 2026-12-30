import { Hono } from "hono";
import type { AppEnv } from "../types.js";
import { authMiddleware } from "../middleware/auth.js";
import { requirePermission } from "../middleware/rbac.js";
import { tenantMiddleware } from "../middleware/tenant.js";
import { badRequest, scopeOf } from "../lib/branch-scope.js";
import { normalizeImage, storeUpload } from "../lib/r2.js";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_BYTES = 5 * 1024 * 1024;
/** Ảnh dùng vào việc gì, cũng là tên thư mục chứa nó. */
const FOLDERS = ["menu", "logo", "category"];

const uploads = new Hono<AppEnv>();
uploads.use("*", authMiddleware, tenantMiddleware);
// Chỉ vai trò được quản lý menu/thương hiệu mới upload/xóa ảnh (thu ngân/phục vụ không).
uploads.use("*", requirePermission("menu:update"));

/** Nhận một ảnh (form: `file`, `type`), trả về đường dẫn để gắn vào món, danh mục hoặc logo. */
uploads.post("/", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  const folder = form.get("type") || "menu";

  if (!(file instanceof File)) throw badRequest("file_required");
  if (!IMAGE_TYPES.includes(file.type)) throw badRequest("file_type_not_allowed");
  if (file.size > MAX_BYTES) throw badRequest("file_size_exceeded");
  if (typeof folder !== "string" || !FOLDERS.includes(folder)) throw badRequest("invalid_upload_type");

  // Chuẩn hoá TRƯỚC khi đặt tên: ảnh ra WebP thì đuôi file phải là .webp, kẻo
  // máy chủ tệp gửi sai Content-Type. Xem `normalizeImage`.
  const image = await normalizeImage(new Uint8Array(await file.arrayBuffer()), file.type);
  const key = `${scopeOf(c).organizationId}/${folder}/${crypto.randomUUID()}.${image.ext}`;
  const url = await storeUpload(key, image.bytes, image.contentType);
  return c.json({ success: true, data: { url, key } });
});

export { uploads };
