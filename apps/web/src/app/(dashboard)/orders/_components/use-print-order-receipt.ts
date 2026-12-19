"use client";

import type { OrderDetail as OrderDetailData } from "@/hooks/use-orders";
import { useOrgSettings, useBranchSettings } from "@/hooks/use-settings";
import { usePrintReceipt } from "@/components/print-ticket";

/**
 * In HOÁ ĐƠN của một đơn từ khung chi tiết — dùng chung cho trang Đơn hàng và
 * trang Thanh toán, để hai nơi in ra cùng một tờ.
 */
export function usePrintOrderReceipt(): (order: OrderDetailData) => void {
  const { data: orgSettings } = useOrgSettings();
  const { data: branchSettings } = useBranchSettings();
  const printReceipt = usePrintReceipt();

  return (order) => {
    const org = orgSettings as any;
    const branch = branchSettings as any;
    printReceipt({
      businessName: org?.name || "TODA",
      ruc: org?.settings?.ruc || undefined,
      address: branch?.address || undefined,
      orderNumber: order.order_number || order.id,
      createdAt: order.created_at || new Date().toISOString(),
      items: order.items.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        unit_price: i.unit_price,
        total: i.total,
        // Không có dòng này thì hóa đơn in ra `unit_price` (giá gốc) mà tổng lại
        // là giá đã trừ tùy chọn — hai con số vênh nhau trên cùng tờ giấy.
        modifiers: (i.modifiers ?? []) as any,
      })),
      subtotal: order.subtotal ?? 0,
      tax: order.tax ?? 0,
      total: order.total ?? 0,
      customerName: order.customer_name || undefined,
    });
  };
}
