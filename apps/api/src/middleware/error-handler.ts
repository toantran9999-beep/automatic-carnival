import type { Context, ErrorHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { logger } from "../lib/logger.js";
import { t, translations, type MessageKey } from "../lib/i18n.js";

/**
 * Lỗi báo có chủ đích cho người dùng. Ném từ đâu cũng được (route, service, middleware),
 * câu trả lời do `errorHandler` dựng. `message` là khoá trong i18n (tự dịch theo ngôn ngữ
 * máy khách) hoặc câu viết thẳng.
 */
export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: ContentfulStatusCode = 400,
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** Mã mà session.service ném trần bằng `new Error("MÃ")`. Mã khác rơi xuống lỗi 500. */
const BARE_CODES = new Map<string, ContentfulStatusCode>([
  ["ACTIVE_SESSION_NOT_FOUND", 404],
  ["TABLE_NOT_FOUND", 404],
]);

const say = (c: Context, message: string) =>
  Object.hasOwn(translations.vi, message) ? t(c, message as MessageKey) : message;

export const errorHandler: ErrorHandler = (err, c) => {
  const reply = (status: ContentfulStatusCode, code: string, message: string) =>
    c.json({ success: false, error: { code, message } }, status);

  if (err instanceof AppError) return reply(err.status, err.code, say(c, err.message));
  if (err.name === "OrderValidationError") return reply(400, "VALIDATION_ERROR", say(c, err.message));
  const bare = BARE_CODES.get(err.message);
  if (bare) return reply(bare, err.message, say(c, err.message));

  // Còn lại là lỗi không lường trước. Lỗi hono tự ném (JSON hỏng…) có mã sẵn và câu báo nói
  // được cho người gọi; lỗi 500 thì giấu chi tiết, chỉ ghi nhật ký.
  logger.error("Unhandled error", { error: err.message, stack: err.stack });
  const status = ((err as { status?: ContentfulStatusCode }).status || 500) as ContentfulStatusCode;
  return reply(status, "INTERNAL_ERROR", status === 500 ? t(c, "internal_server_error") : err.message);
};
