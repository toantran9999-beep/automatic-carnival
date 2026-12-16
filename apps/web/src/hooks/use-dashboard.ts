"use client";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/fetcher";

export function useDashboardStats(allBranches?: boolean) {
  return useQuery({
    queryKey: ["dashboard", "stats", allBranches],
    queryFn: () =>
      apiFetch(`/api/reports/dashboard${allBranches ? "?allBranches=true" : ""}`),
    refetchInterval: 30000,
  });
}

/**
 * 6 đơn mới nhất của chi nhánh (GET /api/orders đã sắp mới → cũ).
 *
 * ⚠️ Máy chủ trả `{ orders, pagination }` chứ không phải mảng. Bản cũ coi nó là
 * mảng nên thẻ "Đơn gần đây" ở Tổng quan LUÔN trống (sửa 16/12/2026).
 */
export function useRecentOrders() {
  return useQuery<any[]>({
    queryKey: ["orders", "recent"],
    queryFn: async () => {
      const data = await apiFetch<{ orders?: any[] }>("/api/orders?limit=6");
      return Array.isArray(data?.orders) ? data.orders : [];
    },
    refetchInterval: 15000,
    // Đang tải lại thì giữ danh sách cũ, không nháy về khung xương.
    placeholderData: (prev) => prev,
  });
}

export interface OverviewHour {
  hour: number;
  orders: number;
  revenue: number;
}

export interface OverviewDay {
  date: string;
  orders: number;
  revenue: number;
}

export interface OverviewPaymentMethod {
  method: string;
  amount: number;
  count: number;
}

export interface OverviewTopItem {
  name: string;
  quantity: number;
  revenue: number;
}

export interface OverviewOrderType {
  type: string;
  orders: number;
  revenue: number;
}

export interface Overview {
  today: {
    orders: number;
    revenue: number;
    averageOrderValue: number;
    activeOrders: number;
    cancelledOrders: number;
    occupiedTables: number;
    totalTables: number;
    /** Tiền đang treo ở các bàn còn khách (chưa thu) — không phải doanh thu. */
    openTablesRevenue: number;
    /** Đơn mang về chưa thu tiền (mọi ngày, không riêng hôm nay). */
    openTakeawayOrders: number;
    /** Tiền đang treo ở đơn mang về (chưa thu) — không chồng lấn openTablesRevenue. */
    openTakeawayRevenue: number;
    /** Số bàn có phiếu đặt món chưa ra giấy (khớp nút lọc CHƯA IN ở Bàn ăn). */
    unprintedTables?: number;
  };
  /** Cả ngày hôm qua. */
  yesterday: { orders: number; revenue: number };
  /** Hôm qua tính tới đúng giờ này — mốc của `deltas`. Máy chủ cũ không có. */
  yesterdaySameTime?: { orders: number; revenue: number };
  deltas: { revenuePct: number | null; ordersPct: number | null };
  hourly: OverviewHour[];
  days: OverviewDay[];
  paymentMethods: OverviewPaymentMethod[];
  topItems: OverviewTopItem[];
  orderTypes: OverviewOrderType[];
}

/** Toàn bộ dữ liệu trang Tổng quan (quản lý) — 1 lần gọi, tự làm mới mỗi 60s. */
export function useOverview(allBranches?: boolean) {
  return useQuery<Overview>({
    queryKey: ["dashboard", "overview", allBranches],
    queryFn: () =>
      apiFetch<Overview>(`/api/reports/overview${allBranches ? "?allBranches=true" : ""}`),
    refetchInterval: 60000,
    // Làm mới hỏng thì vẫn giữ số cũ trên màn (kèm dải báo lỗi), không trắng trang.
    placeholderData: (prev) => prev,
  });
}
