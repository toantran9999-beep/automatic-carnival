import { randomInt } from "node:crypto";

const LETTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Số phiếu dự phòng khi không có ca đang mở: `YYMMDD-XXXX` (ngày UTC). Bình thường số đếm theo ca. */
export function generateOrderNumber(): string {
  const day = new Date().toISOString().slice(2, 10).replaceAll("-", "");
  const suffix = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  return `${day}-${suffix}`;
}

/** Mã QR dán ở bàn, có giờ tạo ở đuôi để tạo lại bàn cùng số vẫn ra mã khác. */
export const generateQrCode = (branchSlug: string, tableNumber: number): string =>
  `${branchSlug}-T${tableNumber}-${Date.now().toString(36)}`;
