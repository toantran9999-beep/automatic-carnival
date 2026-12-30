import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger as requestLog } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import type { AppEnv } from "./types.js";
import { errorHandler } from "./middleware/error-handler.js";
import { rateLimiter } from "./middleware/rate-limit.js";
import { aiImages } from "./routes/ai-images.js";
import { auth } from "./routes/auth.js";
import { branches } from "./routes/branches.js";
import { health } from "./routes/health.js";
import { inventory } from "./routes/inventory.js";
import { menu } from "./routes/menu.js";
import { orders } from "./routes/orders.js";
import { payments } from "./routes/payments.js";
import { perf } from "./routes/perf.js";
import { reports } from "./routes/reports.js";
import { settings } from "./routes/settings.js";
import { shifts } from "./routes/shifts.js";
import { spaces } from "./routes/spaces.js";
import { staff } from "./routes/staff.js";
import { tables } from "./routes/tables.js";
import { tts } from "./routes/tts.js";
import { uploads } from "./routes/uploads.js";

/** Địa chỉ web được phép gọi API từ trình duyệt, ngăn bằng dấu phẩy. Web lạ nhận địa chỉ đầu tiên, tức bị chặn. */
const WEB_ORIGINS = (process.env.CORS_ORIGINS || "http://localhost:3000").split(",");

export const app = new Hono<AppEnv>();
app.onError(errorHandler);

app.use(
  "*",
  cors({
    origin: (origin) => (WEB_ORIGINS.includes(origin) ? origin : WEB_ORIGINS[0]),
    credentials: true,
    // ⚠️ THÊM HEADER MỚI Ở `apiFetch` THÌ PHẢI KHAI VÀO ĐÂY.
    // Trình duyệt hỏi trước (preflight) rồi mới gửi; header lạ là nó CHẶN NGAY
    // TẠI MÁY, không có gói tin nào tới máy chủ — giao diện chỉ thấy
    // "Failed to fetch" chứ không thấy mã lỗi nào để lần ra.
    // Thử bằng curl/script chạy trên máy chủ sẽ KHÔNG bắt được lỗi này: đường đó
    // không đi qua CORS. Đã trả giá 20/09/2026 với `x-orders-gate`.
    allowHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-Branch-Id", "X-Orders-Gate"],
    allowMethods: ["GET", "HEAD", "PUT", "POST", "DELETE", "PATCH", "OPTIONS"],
    maxAge: 24 * 60 * 60,
  }),
  secureHeaders(),
  requestLog(),
  // Cả quán chung một địa chỉ mạng nên đây là phần của MỌI máy cộng lại. Mức 100 cũ từng chặn
  // lượt tải sơ đồ bàn lúc 7h38 sáng 30/12/2026.
  rateLimiter(600, 60_000, "global"),
);
app.use("/api/auth/*", rateLimiter(20, 60_000, "auth"));
// Mỗi phiếu đọc tốn vài giây CPU trên máy 2 nhân đang bán hàng — chặn trước khi
// một máy quầy kẹt vòng lặp kéo sập cả POS.
// Cả quán ra internet bằng một IP, nên giới hạn này là của CẢ QUÁN chứ không
// phải một máy. 60 từng làm rơi 4 câu lúc đông (log 14/10/2026). Nới ra được vì
// câu đã có sẵn trả từ đĩa, câu mới thì tts.service xếp hàng một-một — không bắn
// dồn CPU dù có bao nhiêu yêu cầu.
app.use("/api/tts/*", rateLimiter(120, 60_000, "tts"));

// Mỗi nhóm tự kiểm vé và quyền trong tệp của nó; chỉ /health và /api/auth là mở.
app.route("/health", health);
app.route("/api/auth", auth);
app.route("/api/branches", branches);
app.route("/api/menu", menu);
app.route("/api/tables", tables);
app.route("/api/spaces", spaces);
app.route("/api/orders", orders);
app.route("/api/payments", payments);
app.route("/api/inventory", inventory);
app.route("/api/staff", staff);
app.route("/api/reports", reports);
app.route("/api/settings", settings);
app.route("/api/uploads", uploads);
app.route("/api/ai-images", aiImages);
app.route("/api/shifts", shifts);
app.route("/api/tts", tts);
app.route("/api/perf", perf);
