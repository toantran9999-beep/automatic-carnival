"use client";

import type { ReactNode } from "react";
import { AlertTriangle, Building2, MapPin, RefreshCw, Smartphone } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { Skeleton } from "@restai/ui/components/skeleton";
import { useBranchSettings } from "@/hooks/use-settings";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";

/**
 * Khuôn chung cho MỌI trang cài đặt — khai báo, không vẽ lại từng khối:
 *
 *   <SettingSection title="In ấn" scope="branch">
 *     <SettingRow label="Kiểu in" help="…"><Select … /></SettingRow>
 *   </SettingSection>
 *   <SettingsSaveBar dirty={dirty} … />
 */

export type SettingScope = "shop" | "branch" | "device";

const SCOPE_ICON = { shop: Building2, branch: MapPin, device: Smartphone };

/** Nhãn "áp dụng cho đâu" — theo nơi LƯU THẬT của thiết lập, không theo tên trang. */
export function ScopeTag({ scope }: { scope: SettingScope }) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const { data: branch } = useBranchSettings();
  const Icon = SCOPE_ICON[scope];
  const text =
    scope === "shop"
      ? vi ? "Cả quán" : "Whole shop"
      : scope === "device"
        ? vi ? "Chỉ máy này" : "This device only"
        : (branch as any)?.name || (vi ? "Chi nhánh đang chọn" : "Selected branch");
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
      <Icon className="h-3 w-3 shrink-0" aria-hidden />
      <span className="truncate">{text}</span>
    </span>
  );
}

export function SettingSection({
  title,
  description,
  scope,
  children,
  className,
}: {
  title: string;
  description?: string;
  scope?: SettingScope;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card shadow-sm", className)}>
      <header className="border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="font-semibold text-foreground">{title}</h2>
          {scope && <ScopeTag scope={scope} />}
        </div>
        {description && (
          <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{description}</p>
        )}
      </header>
      {/* divide-y: mỗi hàng tự có đường kẻ ngăn, không phải tự thêm border từng chỗ. */}
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

export function SettingRow({
  label,
  help,
  error,
  htmlFor,
  children,
  /** Điều khiển rộng (ô nhập, danh sách chọn) thì xuống dòng riêng cho dễ bấm. */
  stacked = false,
  className,
}: {
  label: string;
  help?: string;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
  stacked?: boolean;
  className?: string;
}) {
  const text = (
    <>
      <SettingLabel htmlFor={htmlFor}>{label}</SettingLabel>
      {/* leading-snug + KHÔNG truncate: thà xuống dòng còn hơn cắt mất chữ giải thích. */}
      {help && <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{help}</p>}
    </>
  );
  const err = error && (
    <p role="alert" className="text-sm font-medium text-destructive">
      {error}
    </p>
  );

  if (stacked) {
    return (
      <div className={cn("space-y-2 px-4 py-3.5", className)}>
        <div>{text}</div>
        {children}
        {err}
      </div>
    );
  }

  return (
    // ⚠️ min-w-0 cho phần chữ + shrink-0 cho điều khiển: chữ co lại trước, điều
    // khiển KHÔNG BAO GIỜ bị đẩy ra ngoài khung (bài học ở màn thanh toán POS).
    <div className={cn("flex items-center justify-between gap-4 px-4 py-3.5", className)}>
      <div className="min-w-0">
        {text}
        {err}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function SettingLabel({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  const cls = "block text-sm font-medium text-foreground";
  return htmlFor ? (
    <label htmlFor={htmlFor} className={cls}>
      {children}
    </label>
  ) : (
    <p className={cls}>{children}</p>
  );
}

/** Đang tải / tải lỗi. ⚠️ Lỗi thì KHÔNG hiện biểu mẫu — xem ghi chú ở `use-draft`. */
export function SettingsLoadState({ error, onRetry }: { error?: unknown; onRetry: () => void }) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  if (!error) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
      <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-destructive">
        {vi ? "Không tải được cài đặt" : "Could not load settings"}: {(error as Error).message}
      </p>
      <Button variant="outline" onClick={onRetry}>
        <RefreshCw className="h-4 w-4" />
        {vi ? "Thử lại" : "Retry"}
      </Button>
    </div>
  );
}

/**
 * Thanh Lưu: chỉ hiện khi có thay đổi, dính ở đáy khung nhìn để khỏi cuộn đi tìm.
 * Lưu lỗi thì thanh vẫn còn đó và thứ đã gõ vẫn giữ nguyên.
 */
export function SettingsSaveBar({
  dirty,
  saving,
  invalid = false,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  invalid?: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  if (!dirty) return null;
  return (
    <div
      role="region"
      aria-label={vi ? "Thay đổi chưa lưu" : "Unsaved changes"}
      className="sticky -bottom-6 z-30 flex items-center justify-end gap-2 rounded-2xl border border-primary/40 bg-card p-3 shadow-lg md:bottom-0"
    >
      <p className="min-w-0 flex-1 text-sm font-medium leading-snug">
        {invalid
          ? vi ? "Có ô chưa hợp lệ, sửa rồi mới lưu được" : "Fix the invalid fields first"
          : vi ? "Có thay đổi chưa lưu" : "Unsaved changes"}
      </p>
      <Button variant="ghost" className="h-11 shrink-0 px-3" onClick={onDiscard} disabled={saving}>
        {vi ? "Bỏ thay đổi" : "Discard"}
      </Button>
      <Button className="h-11 shrink-0 px-6" onClick={onSave} disabled={saving || invalid}>
        {saving ? (vi ? "Đang lưu…" : "Saving…") : vi ? "Lưu" : "Save"}
      </Button>
    </div>
  );
}
