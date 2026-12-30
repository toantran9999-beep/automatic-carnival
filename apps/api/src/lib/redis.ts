import Redis, { type RedisOptions } from "ioredis";
import { logger } from "./logger.js";

/*
 * Redis chỉ làm một việc: chuyển tin giữa các máy quầy (xem ws/manager.ts). Không giữ dữ
 * liệu gì, nên mất Redis thì quán vẫn bán được, chỉ chậm thấy thay đổi của máy khác.
 */
const URL = process.env.REDIS_URL || "redis://localhost:6379";
const MAX_RETRIES = 20;

function connect(name: string, options: RedisOptions): Redis {
  const client = new Redis(URL, {
    ...options,
    // Chờ lâu dần giữa các lần nối lại, tối đa 5 giây, quá 20 lần thì thôi.
    retryStrategy(attempt) {
      if (attempt <= MAX_RETRIES) return Math.min(attempt * 200, 5000);
      logger.error("Redis max retry attempts reached", { client: name });
      return null;
    },
  });
  // ⚠️ Không gắn "error" thì ioredis ném ra ngoài và sập cả máy chủ.
  client.on("error", (err) => logger.error(`Redis ${name} error`, { error: err.message }));
  return client;
}

/** Đường gửi tin. Hỏng thì báo lỗi sau 3 lần thử, đừng để người bấm phải chờ. */
export const redis = connect("connection", { maxRetriesPerRequest: 3 });
redis.on("connect", () => logger.info("Redis connected"));

/** Đường nghe tin: nối riêng (đang nghe thì không gửi lệnh khác được) và chờ tới khi có lại. */
export const createSubscriber = () => connect("subscriber", { maxRetriesPerRequest: null });

export async function getRedisStatus(): Promise<"ok" | "error"> {
  const pong = await redis.ping().catch(() => null);
  return pong === "PONG" ? "ok" : "error";
}
