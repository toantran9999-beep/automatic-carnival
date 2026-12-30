/*
 * Ngày làm ăn của quán. Máy chủ và DB chạy giờ UTC, quán ở giờ Việt Nam (UTC+7, không đổi
 * giờ mùa hè), nên "hôm nay" phải tính lại ở đây chứ không lấy ngày của máy chủ.
 */
const DAY_MS = 86_400_000;
const VN_OFFSET_MS = 7 * 3_600_000;

/** 0h sáng (giờ VN) của ngày chứa thời điểm `at`. */
export function vnDayStart(at: Date = new Date()): Date {
  const vnDays = Math.floor((at.getTime() + VN_OFFSET_MS) / DAY_MS);
  return new Date(vnDays * DAY_MS - VN_OFFSET_MS);
}

/** 0h sáng hôm sau (giờ VN), tức mốc KHÔNG gồm trong ngày chứa `at`. */
export const vnDayEnd = (at?: Date): Date => new Date(vnDayStart(at).getTime() + DAY_MS);
