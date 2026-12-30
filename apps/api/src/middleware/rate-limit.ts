import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { t } from "../lib/i18n.js";

/** Đếm trong bộ nhớ của tiến trình: máy chủ chỉ chạy một bản, khởi động lại thì đếm lại từ đầu. */
const windows = new Map<string, { used: number; endsAt: number }>();

// Mỗi 5 phút dọn những khoá đã hết giờ, không thì mỗi địa chỉ từng ghé qua nằm lại mãi.
setInterval(() => {
  const now = Date.now();
  for (const [key, w] of windows) if (w.endsAt <= now) windows.delete(key);
}, 5 * 60_000);

/**
 * Địa chỉ mạng của máy gọi. Lấy phần tử CUỐI của X-Forwarded-For: phần đó do Caddy của mình
 * ghi thêm nên tin được, còn phần đầu là máy khách tự khai, giả được.
 */
function clientIp(c: Context): string {
  const hops = (c.req.header("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return hops.at(-1) || c.req.header("x-real-ip") || "unknown";
}

/**
 * Chặn bấm dồn: quá `maxRequests` lượt trong `windowMs` thì trả 429 tới hết khoảng đó.
 *
 * `keyFn` — đổi thứ dùng làm khoá đếm, mặc định là IP.
 *
 * ⚠️ Cả quán dùng chung MỘT địa chỉ mạng. Với những đường dễ bị dò (ví dụ nhập
 * mã mở khoá tab Đơn hàng), đếm theo IP nghĩa là một người gõ sai vài lần là
 * KHOÁ CẢ QUÁN. Chỗ đó phải đếm theo từng người: `(c) => c.get("user")?.sub`.
 */
export function rateLimiter(
  maxRequests: number,
  windowMs: number,
  prefix: string,
  keyFn?: (c: any) => string | undefined,
) {
  return createMiddleware(async (c, next) => {
    const key = `${prefix}:${keyFn?.(c) || clientIp(c)}`;
    const now = Date.now();

    let w = windows.get(key);
    if (!w || w.endsAt <= now) windows.set(key, (w = { used: 0, endsAt: now + windowMs }));
    w.used += 1;

    c.header("X-RateLimit-Limit", String(maxRequests));
    c.header("X-RateLimit-Remaining", String(Math.max(0, maxRequests - w.used)));
    c.header("X-RateLimit-Reset", String(Math.ceil(w.endsAt / 1000)));

    if (w.used <= maxRequests) return next();
    return c.json(
      { success: false, error: { code: "RATE_LIMITED", message: t(c, "too_many_requests") } },
      429,
    );
  });
}
