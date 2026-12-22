"use client";

import { useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import { Input } from "@restai/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@restai/ui/components/select";
import {
  SettingRow,
  SettingSection,
  SettingsLoadState,
  SettingsSaveBar,
} from "@/components/settings/setting-row";
import { useDraft } from "@/hooks/use-draft";
import { useBranchSettings, useOrgSettings, useUpdateBranch, useUpdateOrg } from "@/hooks/use-settings";
import { useUploadImage } from "@/hooks/use-uploads";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";
import { OrdersGateSection } from "../_components/orders-gate-section";

/**
 * "Quán": tên + logo (cả quán) và thông tin chi nhánh đang chọn.
 *
 * ⚠️ Hai nơi lưu, hai quyền: tên/logo quán đi `PATCH /settings/org` (`org:update`,
 * chỉ chủ quán), phần chi nhánh đi `PATCH /settings/branch` (quản lý cũng được).
 * Chỉ gọi đường nào có ô thay đổi — trước đây luôn gọi đường chủ quán trước nên
 * quản lý bấm Lưu là báo lỗi quyền và số điện thoại chi nhánh không lưu được.
 */
const TIMEZONES = ["Asia/Ho_Chi_Minh", "Asia/Bangkok", "Asia/Singapore", "Asia/Tokyo", "UTC"];
const CURRENCIES: Record<string, string> = { VND: "VND (đ)", USD: "USD ($)", EUR: "EUR (€)" };
const withCurrent = (list: string[], value: string) => (list.includes(value) ? list : [value, ...list]);

export default function ShopSettingsPage() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const role = useAuthStore((s) => s.user?.role);
  const isOwner = role === "org_admin" || role === "super_admin";
  const orgQ = useOrgSettings();
  const branchQ = useBranchSettings();
  const updateOrg = useUpdateOrg();
  const updateBranch = useUpdateBranch();
  const uploadImage = useUploadImage();
  const logoFileRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);

  const org: any = orgQ.data;
  const branch: any = branchQ.data;
  const saved = useMemo(
    () =>
      org && branch
        ? {
            orgName: (org.name as string) || "",
            logoUrl: (org.logo_url as string) || "",
            branchName: (branch.name as string) || "",
            address: (branch.address as string) || "",
            phone: (branch.phone as string) || "",
            taxRate: String((branch.tax_rate ?? 1000) / 100),
            timezone: (branch.timezone as string) || "Asia/Ho_Chi_Minh",
            currency: (branch.currency as string) || "VND",
          }
        : null,
    [org, branch],
  );
  const { form, set, changes, dirty, discard, commit } = useDraft(saved);

  if (!form) {
    return (
      <SettingsLoadState
        error={orgQ.error ?? branchQ.error}
        onRetry={() => {
          orgQ.refetch();
          branchQ.refetch();
        }}
      />
    );
  }

  const tax = Number(form.taxRate);
  const nameErr = vi ? "Tên phải từ 2 ký tự" : "At least 2 characters";
  const errors = {
    orgName: isOwner && form.orgName.trim().length < 2 ? nameErr : "",
    branchName: form.branchName.trim().length < 2 ? nameErr : "",
    phone: form.phone.trim().length > 20 ? (vi ? "Tối đa 20 ký tự" : "20 characters max") : "",
    taxRate:
      form.taxRate.trim() === "" || !(tax >= 0 && tax <= 100)
        ? vi ? "Nhập số từ 0 đến 100" : "Enter 0–100"
        : "",
  };

  const handleSave = async () => {
    const { orgName, logoUrl, ...b } = changes;
    setSaving(true);
    try {
      if (orgName !== undefined || logoUrl !== undefined) {
        await updateOrg.mutateAsync({
          ...(orgName !== undefined && { name: orgName.trim() }),
          ...(logoUrl !== undefined && { logoUrl: logoUrl || null }),
        });
        commit({
          ...(orgName !== undefined && { orgName }),
          ...(logoUrl !== undefined && { logoUrl }),
        });
      }
      if (Object.keys(b).length > 0) {
        await updateBranch.mutateAsync({
          ...(b.branchName !== undefined && { name: b.branchName.trim() }),
          ...(b.address !== undefined && { address: b.address.trim() }),
          ...(b.phone !== undefined && { phone: b.phone.trim() }),
          ...(b.taxRate !== undefined && { taxRate: Math.round(parseFloat(b.taxRate) * 100) }),
          ...(b.timezone !== undefined && { timezone: b.timezone }),
          ...(b.currency !== undefined && { currency: b.currency }),
        });
        commit(b);
      }
      toast.success(vi ? "Đã lưu thông tin quán" : "Shop details saved");
    } catch (err: any) {
      toast.error(`${vi ? "Lưu không được" : "Could not save"}: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="@container space-y-4">
      <div className="grid gap-4 @[52rem]:grid-cols-2 @[52rem]:items-start">
        <div className="space-y-4">
          <SettingSection
            title={vi ? "Tên quán và logo" : "Shop name and logo"}
            description={
              isOwner
                ? vi ? "Hiện ở đầu menu của mọi chi nhánh." : "Shown at the top of the menu in every branch."
                : vi ? "Chỉ tài khoản Admin sửa được phần này." : "Only the Admin account can edit this."
            }
            scope="shop"
          >
            <SettingRow label={vi ? "Tên quán" : "Shop name"} htmlFor="orgName" error={errors.orgName} stacked>
              <Input
                id="orgName"
                value={form.orgName}
                disabled={!isOwner}
                aria-invalid={!!errors.orgName}
                onChange={(e) => set({ orgName: e.target.value })}
              />
            </SettingRow>
            <SettingRow
              label="Logo"
              help={vi ? "JPEG, PNG, WebP hoặc GIF, tối đa 5MB." : "JPEG, PNG, WebP or GIF, 5MB max."}
              stacked
            >
              <div className="flex items-center gap-4">
                {form.logoUrl && (
                  <img
                    src={form.logoUrl}
                    alt="Logo"
                    className="h-20 w-20 rounded-xl border border-border object-cover"
                  />
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  onClick={() => logoFileRef.current?.click()}
                  disabled={!isOwner || uploadImage.isPending}
                >
                  <Upload className="h-4 w-4" />
                  {uploadImage.isPending
                    ? vi ? "Đang tải lên…" : "Uploading…"
                    : form.logoUrl
                      ? vi ? "Đổi logo" : "Change logo"
                      : vi ? "Tải logo lên" : "Upload logo"}
                </Button>
                <input
                  ref={logoFileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const result = await uploadImage.mutateAsync({ file, type: "logo" });
                      set({ logoUrl: result.url });
                      toast.success(vi ? "Đã tải ảnh, bấm Lưu để dùng" : "Uploaded — press Save to apply");
                    } catch (err: any) {
                      toast.error(err.message || (vi ? "Tải logo không được" : "Upload failed"));
                    }
                    if (logoFileRef.current) logoFileRef.current.value = "";
                  }}
                />
              </div>
            </SettingRow>
          </SettingSection>

          {/* Có nút Lưu riêng — xem ghi chú trong component. */}
          <OrdersGateSection />
        </div>

        <SettingSection
          title={vi ? "Chi nhánh đang chọn" : "Selected branch"}
          description={
            vi ? "Tên, địa chỉ, số điện thoại in trên hoá đơn." : "Name, address and phone printed on receipts."
          }
          scope="branch"
        >
          <SettingRow
            label={vi ? "Tên chi nhánh" : "Branch name"}
            htmlFor="branchName"
            error={errors.branchName}
            stacked
          >
            <Input
              id="branchName"
              value={form.branchName}
              aria-invalid={!!errors.branchName}
              onChange={(e) => set({ branchName: e.target.value })}
            />
          </SettingRow>
          <SettingRow label={vi ? "Số điện thoại" : "Phone"} htmlFor="branchPhone" error={errors.phone} stacked>
            <Input
              id="branchPhone"
              type="tel"
              inputMode="tel"
              value={form.phone}
              aria-invalid={!!errors.phone}
              onChange={(e) => set({ phone: e.target.value })}
            />
          </SettingRow>
          <SettingRow label={vi ? "Địa chỉ" : "Address"} htmlFor="branchAddress" stacked>
            <Input
              id="branchAddress"
              maxLength={500}
              value={form.address}
              onChange={(e) => set({ address: e.target.value })}
            />
          </SettingRow>
          <SettingRow
            label={vi ? "Thuế VAT (%)" : "VAT (%)"}
            help={vi ? "Ví dụ 8 là 8%. Nhập 0 nếu không tính." : "E.g. 8 for 8%. Enter 0 for none."}
            htmlFor="branchTaxRate"
            error={errors.taxRate}
            stacked
          >
            <Input
              id="branchTaxRate"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              max="100"
              className="max-w-40 tabular-nums"
              value={form.taxRate}
              aria-invalid={!!errors.taxRate}
              onChange={(e) => set({ taxRate: e.target.value })}
            />
          </SettingRow>
          <SettingRow label={vi ? "Múi giờ" : "Timezone"} stacked>
            <Select value={form.timezone} onValueChange={(v) => set({ timezone: v })}>
              <SelectTrigger aria-label={vi ? "Múi giờ" : "Timezone"}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {withCurrent(TIMEZONES, form.timezone).map((tz) => (
                  <SelectItem key={tz} value={tz}>
                    {tz === "Asia/Ho_Chi_Minh" && vi ? "Việt Nam (Asia/Ho_Chi_Minh)" : tz}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>
          <SettingRow label={vi ? "Tiền tệ" : "Currency"} stacked>
            <Select value={form.currency} onValueChange={(v) => set({ currency: v })}>
              <SelectTrigger aria-label={vi ? "Tiền tệ" : "Currency"}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {withCurrent(Object.keys(CURRENCIES), form.currency).map((c) => (
                  <SelectItem key={c} value={c}>
                    {CURRENCIES[c] ?? c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>
        </SettingSection>
      </div>

      <SettingsSaveBar
        dirty={dirty}
        saving={saving}
        invalid={Object.values(errors).some(Boolean)}
        onSave={handleSave}
        onDiscard={discard}
      />
    </div>
  );
}
