import { Hono } from "hono";
import { sql } from "drizzle-orm";
import { db } from "@restai/db";
import { getRedisStatus } from "../lib/redis.js";

/** Docker và script deploy hỏi đường này: 200 là sống đủ, 503 là đang thiếu DB hoặc Redis. */
export const health = new Hono().get("/", async (c) => {
  const database = await db.execute(sql`SELECT 1`).then(() => "ok", () => "error");
  const checks = { database, redis: await getRedisStatus() };
  const ok = checks.database === "ok" && checks.redis === "ok";
  return c.json({ status: ok ? "ok" : "degraded", timestamp: new Date().toISOString(), checks }, ok ? 200 : 503);
});
