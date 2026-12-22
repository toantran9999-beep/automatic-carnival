"use client";

import { Check, RefreshCw } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { SettingRow, SettingSection } from "@/components/settings/setting-row";
import { SESSION_MAX_MS, UNLIMITED_ROLES } from "@/components/session-expiry-provider";
import { useNow } from "@/hooks/use-now";
import { roleLabel } from "@/lib/nav";
import { cn, formatElapsed } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";

export interface Branch {
  id: string;
  name: string;
}

/** "Máy này": đang gửi đơn về chi nhánh nào, ai đăng nhập, còn bao lâu thì phải vào lại. */
export function ThisDevice({
  branches,
  loading,
  error,
  onRetry,
  onConnect,
  station,
}: {
  branches: Branch[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  onConnect: (branch: Branch) => void;
  station: boolean;
}) {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const user = useAuthStore((s) => s.user);
  const selectedId = useAuthStore((s) => s.selectedBranchId);
  const branchLabel = vi ? "Đơn từ máy này gửi về" : "Orders from this device go to";

  return (
    <SettingSection title={vi ? "Máy này" : "This device"} scope="device">
      <SettingRow
        label={branchLabel}
        help={
          vi
            ? "Làm ở chi nhánh nào thì chọn đúng chi nhánh đó, phiếu sẽ ra ở Trạm quầy nơi đó."
            : "Pick the branch you are working at. Tickets print at its counter."
        }
        stacked
      >
        {branches.length > 0 ? (
          <div role="radiogroup" aria-label={branchLabel} className="space-y-2">
            {branches.map((b) => {
              const on = b.id === selectedId;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onConnect(b)}
                  className={cn(
                    "flex min-h-12 w-full items-center gap-3 rounded-xl border px-4 py-2 text-left text-sm font-semibold transition-colors",
                    on ? "border-primary bg-primary/10" : "border-border hover:bg-muted",
                  )}
                >
                  <span className="min-w-0 flex-1">{b.name}</span>
                  {on && (
                    <span className="flex shrink-0 items-center gap-1 text-accent-text">
                      <Check className="h-4 w-4" aria-hidden />
                      {vi ? "Đang nối" : "Connected"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : loading ? (
          <div className="h-12 animate-pulse rounded-xl bg-muted" />
        ) : error ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-sm text-destructive">
              {vi ? "Không tải được chi nhánh" : "Could not load branches"}: {(error as Error).message}
            </p>
            <Button variant="outline" onClick={onRetry}>
              <RefreshCw className="h-4 w-4" />
              {vi ? "Thử lại" : "Retry"}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {vi
              ? "Tài khoản này chưa được gán chi nhánh. Nhờ quản lý thêm ở trang Nhân viên."
              : "This account has no branch yet. Ask a manager to add one on the Staff page."}
          </p>
        )}
      </SettingRow>

      {user && (
        <SettingRow label={vi ? "Đang đăng nhập" : "Signed in as"}>
          <p className="text-right text-sm">
            <span className="block font-semibold">{user.name}</span>
            <span className="block text-muted-foreground">{roleLabel(user.role, t)}</span>
          </p>
        </SettingRow>
      )}
      {user && <SessionRow role={user.role} station={station} vi={vi} />}
    </SettingSection>
  );
}

function SessionRow({ role, station, vi }: { role: string; station: boolean; vi: boolean }) {
  const startedAt = useAuthStore((s) => s.sessionStartedAt);
  const now = useNow();
  const label = vi ? "Tự đăng xuất" : "Auto sign-out";

  // Cùng luật miễn trừ với SessionExpiryProvider.
  if (station || UNLIMITED_ROLES.includes(role)) {
    return (
      <SettingRow
        label={label}
        help={
          station
            ? vi ? "Trạm quầy luôn mở để không lỡ phiếu." : "The counter station stays signed in so no ticket is missed."
            : undefined
        }
      >
        <span className="text-sm font-semibold">{vi ? "Không" : "Off"}</span>
      </SettingRow>
    );
  }

  const end = (startedAt ?? now) + SESSION_MAX_MS;
  return (
    <SettingRow
      label={label}
      help={
        vi
          ? "Sau 8 tiếng máy tự thoát. Vào ca thì quét lại mã ở quầy là đếm lại từ đầu."
          : "Signs out after 8 hours. Scan the counter code again at the start of a shift to reset."
      }
    >
      <p className="text-right text-sm tabular-nums">
        <span className="block font-semibold">
          {vi ? "Còn" : "In"} {formatElapsed(new Date(now).toISOString(), end)}
        </span>
        <span className="block text-muted-foreground">
          {vi ? "lúc" : "at"}{" "}
          {new Date(end).toLocaleTimeString(vi ? "vi-VN" : "en-US", { hour: "2-digit", minute: "2-digit" })}
        </span>
      </p>
    </SettingRow>
  );
}
