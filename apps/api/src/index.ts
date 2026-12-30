import { app } from "./app.js";
import { logger } from "./lib/logger.js";
import { redis } from "./lib/redis.js";
import { startMomoReconciler } from "./routes/payments.js";
import { handleWsMessage } from "./ws/handlers.js";
import { wsManager } from "./ws/manager.js";

const port = Number.parseInt(process.env.API_PORT || "3001", 10);
const clientId = (ws: { data: unknown }) => (ws.data as { id: string }).id;

const server = Bun.serve({
  port,
  maxRequestBodySize: 16 * 1024 * 1024, // ảnh món tối đa 5MB, chừa rộng cho phần bọc ngoài
  fetch(req, server) {
    // Máy quầy nối vào /ws để nghe tin; mọi thứ khác là API thường.
    if (new URL(req.url).pathname !== "/ws") return app.fetch(req, server);
    if (server.upgrade(req, { data: { id: crypto.randomUUID() } as any })) return undefined;
    return new Response("WebSocket upgrade failed", { status: 400 });
  },
  websocket: {
    open: (ws) => wsManager.addClient(clientId(ws), ws),
    message: (ws, message) => void handleWsMessage(clientId(ws), ws, String(message), wsManager),
    close: (ws) => wsManager.removeClient(clientId(ws)),
  },
});

logger.info("TODA POS API running", { port, url: `http://localhost:${port}` });

// Lưới an toàn cho MoMo: hỏi lại các đơn còn treo phòng khi IPN không tới.
startMomoReconciler();

// Docker tắt máy chủ bằng SIGTERM mỗi lần deploy: thôi nhận khách mới rồi đóng Redis cho gọn.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, async () => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    server.stop();
    await redis.quit().catch(() => {}); // Redis có thể đã mất trước
    logger.info("Server stopped");
    process.exit(0);
  });
}

// Lời hứa bị bỏ quên thì ghi lại rồi chạy tiếp; lỗi thật ngoài luồng thì thoát cho Docker dựng lại.
process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled rejection", { error: reason instanceof Error ? reason.message : String(reason) });
});
process.on("uncaughtException", (err) => {
  logger.error("Uncaught exception", { error: err.message, stack: err.stack });
  process.exit(1);
});
