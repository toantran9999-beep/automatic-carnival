"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import { PasswordInput } from "@restai/ui/components/password-input";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SettingRow, SettingSection } from "@/components/settings/setting-row";
import { useBranchSettings } from "@/hooks/use-settings";
import { apiFetch } from "@/lib/fetcher";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";

/**
 * Mã mở khoá tab Đơn hàng.
 *
 * ⚠️ Có nút lưu RIÊNG, không đi chung thanh Lưu của trang: mã lưu qua đường riêng
 * `PUT /api/settings/orders-gate` với quyền `org:update` (chỉ chủ quán), khác hẳn
 * `PATCH /settings/branch` mà quản lý chi nhánh cũng dùng được.
 *
 * Máy chủ không bao giờ trả mã về đây — chỉ có cờ `code_set`.
 */
export function OrdersGateSection() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const user = useAuthStore((s) => s.user);
  const { data: branch, refetch } = useBranchSettings();
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);

  // Máy chủ cũng chặn bằng `org:update`, hai bên phải khớp nhau.
  if (!user || !["super_admin", "org_admin"].includes(user.role)) return null;

  const isSet = Boolean((branch as any)?.settings?.orders_gate?.code_set);

  const save = async (nextCode: string) => {
    setSaving(true);
    try {
      await apiFetch("/api/settings/orders-gate", {
        method: "PUT",
        body: JSON.stringify({ code: nextCode }),
      });
      setCode("");
      setConfirmOff(false);
      await refetch();
      toast.success(
        nextCode
          ? vi ? "Đã đặt mã mở khoá" : "Unlock code set"
          : vi ? "Đã bỏ khoá tab Đơn hàng" : "Orders tab unlocked",
      );
    } catch (e: any) {
      toast.error(e?.message || (vi ? "Không lưu được" : "Could not save"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingSection
      title={vi ? "Khoá xem đơn cũ" : "Lock past orders"}
      description={
        vi
          ? "Có mã thì nhân viên phải nhập mới xem được đơn cũ (tab Đơn hàng và nút Lịch sử trên thẻ bàn). Quản lý trở lên không cần nhập."
          : "Staff must enter the code to see past orders. Managers do not."
      }
      scope="branch"
    >
      <SettingRow
        label={vi ? "Mã mở khoá" : "Unlock code"}
        htmlFor="ordersGateCode"
        help={
          isSet
            ? vi ? "Đang khoá. Gõ mã mới để đổi." : "Locked. Type a new code to change it."
            : vi
              ? "Chưa khoá, ai cũng xem được đơn cũ. Mã từ 4 ký tự."
              : "Not locked. Use at least 4 characters."
        }
        stacked
      >
        <PasswordInput
          id="ordersGateCode"
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={64}
          showLabel={vi ? "Hiện mã" : "Show code"}
          hideLabel={vi ? "Ẩn mã" : "Hide code"}
          placeholder={isSet ? (vi ? "Gõ mã mới để đổi" : "New code") : vi ? "Đặt mã" : "Set a code"}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button className="h-11" disabled={saving || code.trim().length < 4} onClick={() => save(code.trim())}>
            {saving ? (vi ? "Đang lưu…" : "Saving…") : isSet ? (vi ? "Đổi mã" : "Change code") : vi ? "Đặt mã" : "Set code"}
          </Button>
          {isSet && (
            <Button
              variant="outline"
              className="h-11 text-destructive"
              disabled={saving}
              onClick={() => setConfirmOff(true)}
            >
              {vi ? "Bỏ khoá" : "Remove lock"}
            </Button>
          )}
        </div>
      </SettingRow>
      <ConfirmDialog
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title={vi ? "Bỏ khoá xem đơn cũ?" : "Remove the lock?"}
        description={
          vi
            ? "Mọi nhân viên sẽ xem được đơn cũ: tên khách, tiền từng đơn, ai bấm đơn."
            : "All staff will see past orders, including customer names and amounts."
        }
        confirmLabel={vi ? "Bỏ khoá" : "Remove lock"}
        onConfirm={() => save("")}
        loading={saving}
      />
    </SettingSection>
  );
}
