/** Nhật ký máy chủ: mỗi dòng một JSON, xem bằng `docker logs`. Mức thấp nhất được ghi đặt ở LOG_LEVEL. */
const LEVELS = ["debug", "info", "warn", "error"] as const;
type Level = (typeof LEVELS)[number];
type Details = Record<string, unknown>;

const lowest = LEVELS.indexOf((process.env.LOG_LEVEL || "info") as Level);

const writer = (level: Level) => (message: string, details?: Details) => {
  if (LEVELS.indexOf(level) < lowest) return;
  const line = JSON.stringify({ timestamp: new Date().toISOString(), level, message, ...details });
  (level === "error" ? console.error : console.log)(line);
};

export const logger = {
  debug: writer("debug"),
  info: writer("info"),
  warn: writer("warn"),
  error: writer("error"),
};
