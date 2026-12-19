"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/fetcher";

export interface PaymentLedgerFilters {
  page: number;
  limit: number;
  /** Ngày giờ VN 'YYYY-MM-DD'. */
  startDate?: string;
  endDate?: string;
  method?: "cash" | "card" | "transfer" | "other";
  status?: "completed" | "pending" | "refunded";
  q?: string;
}

export interface PaymentLedgerRow {
  id: string;
  order_id: string;
  method: string;
  /** XU. */
  amount: number;
  tip: number;
  reference: string | null;
  status: "completed" | "pending" | "refunded";
  created_at: string;
  order_number: string | null;
  order_type: string | null;
  order_status: string | null;
  order_total: number | null;
  table_number: number | null;
}

export interface PaymentLedger {
  payments: PaymentLedgerRow[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  summary: {
    byMethod: { method: string; total: number; count: number }[];
    grandTotal: number;
    totalCount: number;
    tipTotal: number;
    refundedTotal: number;
    refundedCount: number;
    pendingCount: number;
  };
}

/**
 * Sổ tính tiền (trang Thanh toán). Giữ dữ liệu cũ khi đổi bộ lọc để bảng không
 * nháy trắng; tự làm mới 15 giây một lần (trang xem, không phải màn quầy).
 */
export function usePaymentLedger(f: PaymentLedgerFilters) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== "") params.set(k, String(v));
  return useQuery({
    queryKey: ["payments", "ledger", f],
    queryFn: () => apiFetch(`/api/payments?${params.toString()}`) as Promise<PaymentLedger>,
    placeholderData: (prev) => prev,
    refetchInterval: 15000,
  });
}

export function useCreatePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) =>
      apiFetch("/api/payments", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

export function useCreatePaymentRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { orderId: string; amount?: number; provider?: "sepay" | "momo" }) =>
      apiFetch("/api/payments/requests", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

export function usePaymentRequest(id?: string) {
  return useQuery({
    queryKey: ["payments", "requests", id],
    queryFn: () => apiFetch(`/api/payments/requests/${id}`),
    enabled: Boolean(id),
    refetchInterval: 5000,
  });
}

/**
 * Phiếu QR còn hiệu lực của một đơn — để hộp thoại thanh toán mở lên là nhận
 * lại đúng phiếu đã in, thay vì bắt thu ngân in thêm phiếu mới.
 *
 * Cố ý KHÔNG có `refetchInterval`: đây là truy vấn một lần lúc mở hộp thoại.
 * Việc theo dõi trạng thái "đã nhận tiền chưa" là của `usePaymentRequest`.
 */
export function useActivePaymentRequestByOrder(orderId?: string, enabled = true) {
  return useQuery({
    queryKey: ["payments", "requests", "by-order", orderId],
    queryFn: () => apiFetch(`/api/payments/requests/by-order/${orderId}`),
    enabled: Boolean(orderId) && enabled,
    staleTime: 0,
  });
}

/**
 * Cầu nối thông báo ngân hàng còn sống không.
 *
 * Chỉ hỏi khi hộp thoại thanh toán đang MỞ và đang chờ chuyển khoản — đó là lúc
 * duy nhất câu trả lời đổi được việc thu ngân làm. Hỏi mỗi phút là đủ: ngưỡng
 * báo đỏ tận 15 phút nên không cần nhanh hơn.
 */
export function useBridgeStatus(enabled = false) {
  return useQuery({
    queryKey: ["payments", "bridge-status"],
    queryFn: () => apiFetch("/api/payments/bridge-status"),
    enabled,
    refetchInterval: enabled ? 60000 : false,
    // Cầu nối chết là chuyện của cả quán, không phải của riêng hộp thoại này —
    // mở hộp thoại khác trong vòng 1 phút thì dùng lại kết quả cũ.
    staleTime: 30000,
  });
}

export function useUnpaidOrders() {
  return useQuery({
    queryKey: ["payments", "unpaid-orders"],
    queryFn: () => apiFetch("/api/payments/unpaid-orders"),
  });
}
