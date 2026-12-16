"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/fetcher";

interface OrderFilters {
  status?: string;
  page?: number;
  limit?: number;
  /** Ngày giờ VN 'YYYY-MM-DD'. Bỏ trống = mọi ngày. */
  startDate?: string;
  endDate?: string;
  /** 'open' = chưa đóng (trừ hoàn tất / đã huỷ). */
  state?: "open";
  type?: string;
  /** Tìm trên cả sổ (máy chủ): số phiếu, số bàn, tên khách. */
  q?: string;
  print?: "unprinted" | "ok";
  pay?: string;
}

/** Một dòng của `GET /api/orders` (các trường trang Đơn hàng dùng). */
export interface OrderListRow {
  id: string;
  order_number: string;
  type: string;
  status: string;
  customer_name: string | null;
  table_number: number | null;
  created_at: string;
  created_by_name: string | null;
  subtotal: number;
  tax: number;
  total: number;
  item_count: number;
  total_paid: number;
  payment_status: "paid" | "partial" | "unpaid";
  /** Phiếu đặt món gốc: 'ok' | 'partial' | 'failed' | null. Máy chủ cũ không trả → undefined. */
  kitchen_print?: string | null;
  /** false = đơn có trước sổ in, không kết luận được. */
  print_tracked?: boolean;
  /** "cash" / "cash,transfer"… */
  pay_methods?: string | null;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface OrdersResponse {
  orders: OrderListRow[];
  pagination: Pagination;
}

/**
 * ⚠️ Trước đây hàm này tự gọi `fetch` vì máy chủ trả `pagination` NGOÀI `data`,
 * mà `apiFetch` chỉ trả về `json.data`. Bản tự viết đó **thiếu phần tự làm mới
 * phiên**, nên hết hạn token là riêng trang Đơn hàng chết trong khi các trang
 * khác vẫn chạy — rất khó đoán ra nguyên nhân.
 *
 * Máy chủ đã chuyển `pagination` vào trong `data`, nên giờ dùng `apiFetch` như
 * mọi chỗ khác: có tự làm mới phiên, tự gắn `x-branch-id`.
 */
export function useOrders(filters?: OrderFilters) {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== "all") params.set("status", filters.status);
  if (filters?.page) params.set("page", String(filters.page));
  if (filters?.limit) params.set("limit", String(filters.limit));
  if (filters?.startDate) params.set("startDate", filters.startDate);
  if (filters?.endDate) params.set("endDate", filters.endDate);
  if (filters?.state) params.set("state", filters.state);
  if (filters?.type) params.set("type", filters.type);
  if (filters?.q) params.set("q", filters.q);
  if (filters?.print) params.set("print", filters.print);
  if (filters?.pay) params.set("pay", filters.pay);
  const qs = params.toString();

  return useQuery<OrdersResponse>({
    queryKey: ["orders", filters],
    queryFn: () => apiFetch<OrdersResponse>(`/api/orders${qs ? `?${qs}` : ""}`),
    refetchInterval: 5000,
    // Đổi bộ lọc / gõ tìm: giữ danh sách cũ (trang tự làm mờ) thay vì nháy trắng
    // mỗi lần — gõ "12" là hai lần đổi khoá.
    placeholderData: (prev) => prev,
  });
}

export interface OrderDetailItem {
  id: string;
  name: string;
  quantity: number;
  /** Giá GỐC 1 đơn vị — CHƯA gồm tùy chọn. Tiền cả dòng ở `total`. */
  unit_price: number;
  total: number;
  unit?: string | null;
  notes?: string | null;
  created_at: string | null;
  /** null = món của đơn cũ (trước khi lưu người bấm) hoặc khách tự gọi. */
  created_by_name: string | null;
  modifiers: { modifierId: string | null; name: string; price: number }[];
}

export interface OrderDetail {
  id: string;
  order_number: string;
  type: string;
  status: string;
  customer_name: string | null;
  table_number: number | null;
  created_at: string;
  /** null = đơn cũ (chưa lưu người bấm) hoặc khách tự gọi qua QR. */
  created_by_name: string | null;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  notes: string | null;
  items: OrderDetailItem[];
  payments: {
    id: string;
    method: string;
    amount: number;
    status: string;
    created_at: string;
  }[];
  /**
   * Sổ in: mỗi việc in một dòng (in lại GHI ĐÈ → kết quả lần sau cùng). Máy chủ cũ
   * không trả → undefined.
   */
  prints?: {
    /** 'kitchen' | 'receipt' | 'transfer' */
    kind: string;
    /** '' = phiếu gốc; khác rỗng = phiếu món gọi thêm. */
    add_on_id: string;
    /** 'ok' | 'partial' | 'failed' */
    status: string;
    tickets_total: number;
    tickets_ok: number;
    device_label: string | null;
    error: string | null;
    printed_at: string;
  }[];
}

/**
 * Chi tiết một đơn: món + tùy chọn, ai bấm & lúc nào (cả đơn lẫn từng món), các lần
 * thu tiền.
 *
 * ⚠️ `enabled` để hộp thoại chi tiết chỉ gọi KHI MỞ. Không đặt `refetchInterval` như
 * `useOrders`: đây là dữ liệu đứng yên của một đơn, hỏi lại mỗi 5 giây là vô ích.
 */
export function useOrder(id: string, options?: { enabled?: boolean }) {
  return useQuery<OrderDetail>({
    queryKey: ["orders", id],
    queryFn: () => apiFetch<OrderDetail>(`/api/orders/${id}`),
    enabled: !!id && (options?.enabled ?? true),
  });
}

export function useCreateOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) =>
      apiFetch("/api/orders", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["tables"] });
    },
  });
}

/**
 * Thêm món vào đơn ĐANG MỞ (khách mang về quay lại mua thêm). Đơn giữ nguyên số,
 * tiền cộng dồn; quầy in một phiếu riêng chỉ gồm món vừa thêm.
 */
export function useAddOrderItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, items }: { orderId: string; items: any[] }) =>
      apiFetch(`/api/orders/${orderId}/items`, {
        method: "POST",
        body: JSON.stringify({ items }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["tables"] });
    },
  });
}

export function useUpdateOrderStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/api/orders/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["kitchen"] });
    },
  });
}

export function useUpdateOrderItemStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      orderId,
      itemId,
      status,
    }: {
      orderId: string;
      itemId: string;
      status: string;
    }) =>
      apiFetch(`/api/orders/${orderId}/items/${itemId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["orders"] }),
  });
}

/**
 * Hủy đơn đã bán để nhập lại. Máy chủ đòi mã của chủ quán MỖI LẦN (không dùng
 * vé mở khoá tab), đổi tiền sang "đã hoàn" và cộng lại kho.
 */
export function useVoidOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, code, reason }: { id: string; code: string; reason: string }) =>
      apiFetch<{ orderNumber: string; refunded: number; restocked: number }>(
        `/api/orders/${id}/void`,
        { method: "POST", body: JSON.stringify({ code, reason }) },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["tables"] });
      // Tiền ca đang mở tụt xuống ngay — màn chốt ca phải thấy số mới.
      qc.invalidateQueries({ queryKey: ["shifts"] });
    },
  });
}
