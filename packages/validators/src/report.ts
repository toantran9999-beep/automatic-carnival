import { z } from "zod";

/**
 * Khoảng ngày của mọi báo cáo: 'YYYY-MM-DD' giờ VN, tính cả hai đầu. `branchId` là cách thứ
 * hai để chọn chi nhánh (cách chính là header `x-branch-id`, xem middleware/tenant.ts).
 */
export const reportQuerySchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  branchId: z.string().uuid().optional(),
});
