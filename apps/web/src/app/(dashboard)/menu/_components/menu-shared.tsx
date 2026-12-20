"use client";

import { BrandLogo } from "@/components/brand-logo";
import { toThumbUrl } from "@/lib/image-thumb";
import { cn } from "@/lib/utils";

/**
 * Mảnh dùng chung cho trang Thực đơn.
 *
 * API trả cột kiểu snake_case (`category_id`, `is_available`…) nhưng vài chỗ cũ
 * đọc kiểu camelCase — gom cách đọc vào đây để các tab không mỗi nơi một kiểu.
 */
export const itemCategoryId = (item: any): string => item.categoryId ?? item.category_id ?? "";
export const itemImage = (item: any): string | null => item.imageUrl ?? item.image_url ?? null;
export const itemAvailable = (item: any): boolean => item.isAvailable ?? item.is_available ?? true;

/** Giá xu → "29.000đ". Gọn hơn formatCurrency ("29.000 ₫") cho cột hẹp. */
export function dong(cents: number): string {
  return `${Math.round((cents ?? 0) / 100).toLocaleString("vi-VN")}đ`;
}

/** Cộng/trừ của một tùy chọn: "+4.000đ", "−2.000đ"; 0 thì không ghi gì. */
export function deltaText(cents: number): string {
  if (!cents) return "";
  return `${cents > 0 ? "+" : "−"}${dong(Math.abs(cents))}`;
}

/** Mục tùy chọn kiểu gõ số: "0–30 g" thay cho giá (giá của nó gần như luôn 0). */
export function numericRange(mod: any): string {
  const parts = [
    mod.min_value != null && mod.max_value != null
      ? `${parseFloat(mod.min_value)}–${parseFloat(mod.max_value)}`
      : null,
    mod.unit || null,
  ].filter(Boolean);
  return parts.join(" ");
}

/** Ảnh món thu nhỏ; chưa có ảnh thì hiện biểu tượng quán mờ (giống thẻ ở màn Bán hàng). */
export function ItemThumb({
  url,
  className,
  logoSize = 18,
}: {
  url: string | null;
  className?: string;
  logoSize?: number;
}) {
  return (
    <span className={cn("relative block shrink-0 overflow-hidden rounded-lg bg-primary/8", className)}>
      {url ? (
        <img
          src={toThumbUrl(url)}
          alt=""
          loading="lazy"
          decoding="async"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = url;
          }}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center">
          <BrandLogo size={logoSize} className="text-accent-graphic opacity-40" />
        </span>
      )}
    </span>
  );
}

/** Nhãn trạng thái có CHỮ (không dựa vào màu). */
export function StatusPill({ on, vi }: { on: boolean; vi: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold",
        on
          ? "bg-primary/10 text-accent-text"
          : "bg-muted text-muted-foreground",
      )}
    >
      {on ? (vi ? "Đang bán" : "On sale") : vi ? "Đã ẩn" : "Hidden"}
    </span>
  );
}

/** Nút vuông 44px cho ↑ ↓ (đổi thứ tự) — dùng ở cả 3 tab. */
export function SquareButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}
