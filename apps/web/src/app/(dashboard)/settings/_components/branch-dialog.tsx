"use client";

import { useMemo, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { VN_BANKS, resolveBankBin } from "@restai/config";
import { Button } from "@restai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@restai/ui/components/dialog";
import { Input } from "@restai/ui/components/input";
import { Label } from "@restai/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@restai/ui/components/select";
import { Switch } from "@restai/ui/components/switch";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useBridgeStatus } from "@/hooks/use-payments";
import { useCreateBranch, useUpdateBranchById } from "@/hooks/use-settings";
import { apiFetch } from "@/lib/fetcher";
import { normalizeVi } from "@/lib/menu-search";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";

/**
 * Thêm / sửa chi nhánh: thông tin, tài khoản nhận chuyển khoản, cầu thông báo ngân hàng.
 *
 * ⚠️ `PATCH /api/branches/:id` ghi đè NGUYÊN CỤC `settings` (mẫu phiếu, kho, nhóm bán
 * chạy… đều nằm trong đó). Vì vậy:
 *   - không đụng phần thanh toán thì KHÔNG gửi `settings`;
 *   - có đụng thì hỏi lại máy chủ bản MỚI NHẤT ngay trước khi lưu rồi mới ghép vào.
 * Trước đây ghép vào danh sách chi nhánh đang nằm trong cache: vừa lưu mẫu phiếu xong
 * qua sửa số tài khoản là mẫu phiếu quay về bản cũ.
 *
 * Khoá bí mật không bao giờ được máy chủ trả về — ô để trống nghĩa là "giữ nguyên"
 * (`mergeBranchSecrets`).
 */

/** Khoá là thứ duy nhất chặn người lạ báo khống "đã nhận tiền" → dùng crypto, KHÔNG Math.random(). */
function randomBridgeKey() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const slugify = (text: string) => normalizeVi(text).replace(/ /g, "-");
const splitPackages = (raw: string) => raw.split(",").map((s) => s.trim()).filter(Boolean);

function formFrom(branch: any | null) {
  const sepay = branch?.settings?.payment?.sepay || branch?.settings?.sepay || {};
  const momo = branch?.settings?.payment?.momo || {};
  const push = branch?.settings?.payment?.bank_push || {};
  return {
    name: (branch?.name as string) || "",
    slug: (branch?.slug as string) || "",
    address: (branch?.address as string) || "",
    phone: (branch?.phone as string) || "",
    bankCode: (sepay.bank_code || sepay.bankCode || "") as string,
    accountNumber: (sepay.account_number || sepay.accountNumber || "") as string,
    accountName: (sepay.account_name || sepay.accountName || "") as string,
    webhookSecret: "",
    pushEnabled: Boolean(push.enabled),
    pushSecret: "",
    pushPackages: Array.isArray(push.package_names) ? push.package_names.join(", ") : "com.VCB",
    momoEnabled: Boolean(momo.enabled),
    momoEnv: (momo.env === "test" ? "test" : "production") as "test" | "production",
    momoPartnerCode: (momo.partner_code as string) || "",
    momoAccessKey: (momo.access_key as string) || "",
    momoSecretKey: "",
  };
}
type BranchForm = ReturnType<typeof formFrom>;

const SEPAY_KEYS = ["bankCode", "accountNumber", "accountName", "webhookSecret"] as const;
const PUSH_KEYS = ["pushEnabled", "pushSecret", "pushPackages"] as const;
const MOMO_KEYS = ["momoEnabled", "momoEnv", "momoPartnerCode", "momoAccessKey", "momoSecretKey"] as const;

export function BranchDialog({ branch, onClose }: { branch: any | null; onClose: () => void }) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const createBranch = useCreateBranch();
  const updateBranch = useUpdateBranchById();

  const [initial] = useState(() => formFrom(branch));
  const [form, setForm] = useState(initial);
  const set = (patch: Partial<BranchForm>) => setForm((f) => ({ ...f, ...patch }));
  const [slugEdited, setSlugEdited] = useState(!!branch);
  const [saving, setSaving] = useState(false);
  const [askClose, setAskClose] = useState(false);
  /** Lưu xong mà vừa đặt khoá cầu nối → hiện chuỗi để dán sang điện thoại, chỉ một lần này. */
  const [bridgeConfig, setBridgeConfig] = useState<string | null>(null);

  const payment = branch?.settings?.payment ?? {};
  const secretSet = {
    sepay: Boolean(payment.sepay?.webhook_secret_set),
    push: Boolean(payment.bank_push?.secret_set),
    momo: Boolean(payment.momo?.secret_key_set),
  };

  // Nhịp thở chỉ hỏi được cho chi nhánh ĐANG xem (máy chủ lấy theo phiên) — chi nhánh
  // khác mà hiện con số này là của nơi khác, sai mà nhìn như đúng.
  const own = !!branch && branch.id === selectedBranchId;
  const { data: bridgeData } = useBridgeStatus(own && initial.pushEnabled);
  const bridge = bridgeData as any;

  const changed = (keys: readonly (keyof BranchForm)[]) => keys.some((k) => form[k] !== initial[k]);
  const dirty = changed(Object.keys(form) as (keyof BranchForm)[]);

  const errors = useMemo(
    () => ({
      name: form.name.trim().length < 2 ? (vi ? "Tên phải từ 2 ký tự" : "At least 2 characters") : "",
      slug: /^[a-z0-9-]{2,100}$/.test(form.slug)
        ? ""
        : vi ? "Chỉ dùng chữ thường không dấu, số và dấu gạch ngang" : "Lowercase letters, digits and dashes only",
      phone: form.phone.trim().length > 20 ? (vi ? "Tối đa 20 ký tự" : "20 characters max") : "",
      bank:
        form.bankCode && !resolveBankBin(form.bankCode)
          ? vi
            ? `Chưa nhận ra “${form.bankCode}”. Chọn lại trong danh sách, nếu không mã QR sẽ không quét được.`
            : `Unknown bank “${form.bankCode}”. Pick one from the list or the QR will not scan.`
          : "",
    }),
    [form, vi],
  );
  const invalid = !!(errors.name || errors.slug || errors.phone);

  /** Ghép phần thanh toán ĐÃ SỬA vào `settings` mới nhất; cổng không đụng thì giữ nguyên. */
  const mergeSettings = (settings: any) => {
    const next = { ...(settings ?? {}), payment: { ...(settings?.payment ?? {}) } };
    if (changed(SEPAY_KEYS)) {
      next.payment.sepay = {
        ...next.payment.sepay,
        // Lưu về mã BIN 6 số cho chuẩn VietQR; chưa nhận ra thì giữ chuỗi cũ.
        bank_code: resolveBankBin(form.bankCode) || form.bankCode.trim(),
        account_number: form.accountNumber.trim(),
        account_name: form.accountName.trim(),
        webhook_secret: form.webhookSecret.trim(),
      };
    }
    if (changed(PUSH_KEYS)) {
      next.payment.bank_push = {
        ...next.payment.bank_push,
        enabled: form.pushEnabled,
        secret: form.pushSecret.trim(),
        package_names: splitPackages(form.pushPackages),
      };
    }
    if (changed(MOMO_KEYS)) {
      next.payment.momo = {
        ...next.payment.momo,
        enabled: form.momoEnabled,
        env: form.momoEnv,
        partner_code: form.momoPartnerCode.trim(),
        access_key: form.momoAccessKey.trim(),
        secret_key: form.momoSecretKey.trim(),
      };
    }
    return next;
  };

  const save = async () => {
    const paymentChanged = changed([...SEPAY_KEYS, ...PUSH_KEYS, ...MOMO_KEYS]);
    setSaving(true);
    try {
      let id: string = branch?.id;
      if (branch) {
        const settings = paymentChanged
          ? mergeSettings((await apiFetch(`/api/branches/${branch.id}`, { includeBranchHeader: false })).settings)
          : undefined;
        await updateBranch.mutateAsync({
          id,
          ...(changed(["name"]) && { name: form.name.trim() }),
          ...(changed(["slug"]) && { slug: form.slug }),
          ...(changed(["address"]) && { address: form.address.trim() }),
          ...(changed(["phone"]) && { phone: form.phone.trim() }),
          ...(settings && { settings }),
        });
      } else {
        const created: any = await createBranch.mutateAsync({
          name: form.name.trim(),
          slug: form.slug,
          address: form.address.trim() || undefined,
          phone: form.phone.trim() || undefined,
          ...(paymentChanged && { settings: mergeSettings({}) }),
        });
        id = created?.id;
      }
      toast.success(
        branch ? (vi ? "Đã lưu chi nhánh" : "Branch saved") : vi ? "Đã thêm chi nhánh" : "Branch added",
      );
      if (id && form.pushEnabled && form.pushSecret.trim()) {
        setBridgeConfig(
          btoa(
            JSON.stringify({
              api: (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, ""),
              branchId: id,
              key: form.pushSecret.trim(),
              pkgs: splitPackages(form.pushPackages),
            }),
          ),
        );
      } else {
        onClose();
      }
    } catch (err: any) {
      toast.error(`${vi ? "Lưu không được" : "Could not save"}: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const requestClose = () => {
    if (saving) return;
    if (dirty && !bridgeConfig) setAskClose(true);
    else onClose();
  };

  const copyConfig = async () => {
    try {
      await navigator.clipboard.writeText(bridgeConfig ?? "");
      toast.success(vi ? "Đã chép chuỗi cấu hình" : "Config copied");
    } catch {
      toast.error(vi ? "Máy này không cho chép. Bấm giữ vào ô chữ rồi chép tay." : "Copy blocked — select the text manually");
    }
  };

  const keepHint = vi ? "Đã có khoá, để trống là giữ nguyên" : "Already set — leave blank to keep";

  if (bridgeConfig) {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        {/* Chuỗi chỉ hiện một lần: lỡ chạm ra ngoài không được đóng. */}
        <DialogContent onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>{vi ? "Dán chuỗi này vào điện thoại" : "Paste this into the phone"}</DialogTitle>
            <DialogDescription>
              {vi
                ? "Chép rồi dán vào app TODA Bank Bridge. Đóng hộp này là chuỗi không hiện lại, muốn lấy lại phải tạo khoá mới."
                : "Paste into the TODA Bank Bridge app. It is shown only once."}
            </DialogDescription>
          </DialogHeader>
          <textarea
            readOnly
            aria-label={vi ? "Chuỗi cấu hình" : "Config string"}
            value={bridgeConfig}
            onFocus={(e) => e.target.select()}
            className="h-32 w-full resize-none rounded-md border border-input bg-muted/40 p-3 font-mono text-xs"
          />
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={onClose}>
              {vi ? "Đã dán xong, đóng" : "Done, close"}
            </Button>
            <Button className="h-11" onClick={copyConfig}>
              <Copy className="h-4 w-4" />
              {vi ? "Chép chuỗi" : "Copy"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && requestClose()}>
        <DialogContent className="flex max-h-[92dvh] max-w-2xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="border-b border-border px-4 py-3 pr-14 text-left">
            <DialogTitle className="leading-snug">
              {branch ? `${vi ? "Sửa" : "Edit"} ${branch.name}` : vi ? "Thêm chi nhánh" : "Add branch"}
            </DialogTitle>
            <DialogDescription className={branch ? "sr-only" : undefined}>
              {branch
                ? vi ? "Thông tin và tài khoản nhận tiền" : "Details and bank account"
                : vi
                  ? "Chi nhánh mới mặc định VAT 10%, đổi ở Cài đặt → Quán sau khi tạo."
                  : "New branches default to 10% VAT; change it in Settings → Shop."}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="branch-name" label={vi ? "Tên chi nhánh" : "Branch name"} error={form.name !== initial.name ? errors.name : ""}>
                <Input
                  id="branch-name"
                  value={form.name}
                  onChange={(e) =>
                    set({
                      name: e.target.value,
                      ...(!slugEdited && { slug: slugify(e.target.value) }),
                    })
                  }
                />
              </Field>
              <Field id="branch-phone" label={vi ? "Số điện thoại" : "Phone"} error={errors.phone}>
                <Input
                  id="branch-phone"
                  type="tel"
                  inputMode="tel"
                  value={form.phone}
                  onChange={(e) => set({ phone: e.target.value })}
                />
              </Field>
              <Field id="branch-address" label={vi ? "Địa chỉ" : "Address"} className="sm:col-span-2">
                <Input
                  id="branch-address"
                  maxLength={500}
                  value={form.address}
                  onChange={(e) => set({ address: e.target.value })}
                />
              </Field>
              <Field
                id="branch-slug"
                label={vi ? "Mã đường dẫn" : "Slug"}
                help={vi ? "Tên không dấu dùng trong liên kết, không trùng chi nhánh khác." : "Unique ID used in links."}
                error={form.slug !== initial.slug ? errors.slug : ""}
                className="sm:col-span-2"
              >
                <Input
                  id="branch-slug"
                  autoCapitalize="none"
                  value={form.slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    set({ slug: e.target.value });
                  }}
                />
              </Field>
            </div>

            <Block
              title={vi ? "Tài khoản nhận chuyển khoản" : "Bank account for transfers"}
              help={
                vi
                  ? "Mã QR in trên phiếu tạm tính sẽ chuyển tiền vào đúng tài khoản này."
                  : "The QR printed on provisional bills pays into this account."
              }
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Lưu MÃ BIN 6 số — chuẩn VietQR bắt buộc; gõ tay tên ngân hàng ra QR không quét được. */}
                <Field id="branch-bank" label={vi ? "Ngân hàng" : "Bank"} error={errors.bank}>
                  <Select value={resolveBankBin(form.bankCode) || ""} onValueChange={(v) => set({ bankCode: v })}>
                    <SelectTrigger id="branch-bank">
                      <SelectValue placeholder={vi ? "Chọn ngân hàng" : "Select a bank"} />
                    </SelectTrigger>
                    <SelectContent>
                      {VN_BANKS.map((bank) => (
                        <SelectItem key={bank.bin} value={bank.bin}>
                          {bank.name} ({bank.bin})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field id="branch-account" label={vi ? "Số tài khoản" : "Account number"}>
                  <Input
                    id="branch-account"
                    className="tabular-nums"
                    value={form.accountNumber}
                    onChange={(e) => set({ accountNumber: e.target.value })}
                  />
                </Field>
                <Field
                  id="branch-holder"
                  label={vi ? "Tên người nhận" : "Account holder"}
                  className="sm:col-span-2"
                >
                  <Input
                    id="branch-holder"
                    value={form.accountName}
                    onChange={(e) => set({ accountName: e.target.value })}
                  />
                </Field>
              </div>
            </Block>

            <Block
              title={vi ? "Tự chốt đơn khi tiền về" : "Auto-confirm transfers"}
              help={
                vi
                  ? "Điện thoại đọc thông báo app ngân hàng rồi báo về quầy: đơn tự chốt, bàn tự dọn. Không tốn phí."
                  : "A phone reads bank notifications and confirms the order. Free."
              }
              toggle={
                <Switch
                  aria-label={vi ? "Tự chốt đơn khi tiền về" : "Auto-confirm transfers"}
                  checked={form.pushEnabled}
                  onCheckedChange={(v) => set({ pushEnabled: v })}
                />
              }
            >
              {form.pushEnabled && (
                <div className="space-y-4">
                  {own && bridge?.enabled && (
                    <p
                      className={`rounded-lg px-3 py-2 text-sm ${
                        bridge.healthy ? "bg-muted text-muted-foreground" : "bg-destructive/10 font-medium text-destructive"
                      }`}
                    >
                      {bridge.awaitingFirstBeat
                        ? vi
                          ? "Chưa nghe thấy điện thoại lần nào. Bản app cũ hơn 1.1 không báo được tình trạng."
                          : "No signal from the phone yet."
                        : [
                            bridge.healthy
                              ? vi ? "Điện thoại đang hoạt động" : "Phone is online"
                              : vi ? "Điện thoại mất tín hiệu" : "Phone is offline",
                            typeof bridge.minutesSince === "number" &&
                              (vi ? `nghe thấy ${bridge.minutesSince} phút trước` : `${bridge.minutesSince} min ago`),
                            bridge.appVersion && (vi ? `bản ${bridge.appVersion}` : `v${bridge.appVersion}`),
                            bridge.queueSize > 0 && (vi ? `${bridge.queueSize} tin đang kẹt` : `${bridge.queueSize} queued`),
                            bridge.listenerOk === false &&
                              (vi ? "đã tắt quyền đọc thông báo" : "notification access is off"),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                    </p>
                  )}
                  <Field
                    id="branch-push-secret"
                    label={vi ? "Khoá kết nối điện thoại" : "Phone key"}
                    help={
                      vi
                        ? "Tạo khoá mới là điện thoại đang chạy ngừng báo tiền, phải dán lại chuỗi cấu hình (hiện ra sau khi lưu)."
                        : "A new key disconnects the current phone until you paste the new config (shown after saving)."
                    }
                  >
                    <div className="flex gap-2">
                      <Input
                        id="branch-push-secret"
                        type="password"
                        autoComplete="off"
                        placeholder={secretSet.push ? keepHint : vi ? "Bấm Tạo khoá" : "Press Generate"}
                        value={form.pushSecret}
                        onChange={(e) => set({ pushSecret: e.target.value })}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 shrink-0"
                        onClick={() => set({ pushSecret: randomBridgeKey() })}
                      >
                        <RefreshCw className="h-4 w-4" />
                        {vi ? "Tạo khoá" : "Generate"}
                      </Button>
                    </div>
                  </Field>
                  <Field
                    id="branch-push-packages"
                    label={vi ? "App ngân hàng được đọc" : "Bank app packages"}
                    help={
                      vi
                        ? "Vietcombank là com.VCB. Nhiều app thì cách nhau bằng dấu phẩy. Thông báo của app khác không bị gửi đi."
                        : "Vietcombank is com.VCB. Separate several with commas."
                    }
                  >
                    <Input
                      id="branch-push-packages"
                      autoCapitalize="none"
                      placeholder="com.VCB"
                      value={form.pushPackages}
                      onChange={(e) => set({ pushPackages: e.target.value })}
                    />
                  </Field>
                </div>
              )}
            </Block>

            {/* Hai cổng quán không dùng (chốt 2026): giữ nguyên chức năng, gấp lại cho đỡ rối. */}
            <details className="rounded-2xl border border-border" open={initial.momoEnabled || undefined}>
              <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-muted-foreground">
                {vi ? "Cổng thanh toán khác (SePay, MoMo)" : "Other gateways (SePay, MoMo)"}
              </summary>
              <div className="space-y-4 border-t border-border p-4">
                <Field id="branch-sepay-secret" label={vi ? "Khoá webhook SePay" : "SePay webhook key"}>
                  <Input
                    id="branch-sepay-secret"
                    type="password"
                    autoComplete="off"
                    placeholder={secretSet.sepay ? keepHint : vi ? "Dán khoá của SePay" : "Paste the SePay key"}
                    value={form.webhookSecret}
                    onChange={(e) => set({ webhookSecret: e.target.value })}
                  />
                </Field>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium">{vi ? "Thanh toán MoMo" : "MoMo payments"}</p>
                  <Switch
                    aria-label={vi ? "Thanh toán MoMo" : "MoMo payments"}
                    checked={form.momoEnabled}
                    onCheckedChange={(v) => set({ momoEnabled: v })}
                  />
                </div>
                {form.momoEnabled && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field id="branch-momo-env" label={vi ? "Môi trường" : "Environment"} className="sm:col-span-2">
                      <Select
                        value={form.momoEnv}
                        onValueChange={(v) => set({ momoEnv: v as "test" | "production" })}
                      >
                        <SelectTrigger id="branch-momo-env">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="test">{vi ? "Thử nghiệm (không mất tiền thật)" : "Sandbox"}</SelectItem>
                          <SelectItem value="production">{vi ? "Thật (tiền thật)" : "Production"}</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field id="branch-momo-partner" label="Partner Code">
                      <Input
                        id="branch-momo-partner"
                        value={form.momoPartnerCode}
                        onChange={(e) => set({ momoPartnerCode: e.target.value })}
                      />
                    </Field>
                    <Field id="branch-momo-access" label="Access Key">
                      <Input
                        id="branch-momo-access"
                        value={form.momoAccessKey}
                        onChange={(e) => set({ momoAccessKey: e.target.value })}
                      />
                    </Field>
                    <Field
                      id="branch-momo-secret"
                      label="Secret Key"
                      // POS gửi kèm địa chỉ này trong từng giao dịch; hiện ra để đối chiếu khi MoMo hỏi.
                      help={`IPN URL: ${(process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "")}/api/payments/webhooks/momo`}
                      className="sm:col-span-2"
                    >
                      <Input
                        id="branch-momo-secret"
                        type="password"
                        autoComplete="off"
                        placeholder={secretSet.momo ? keepHint : ""}
                        value={form.momoSecretKey}
                        onChange={(e) => set({ momoSecretKey: e.target.value })}
                      />
                    </Field>
                  </div>
                )}
              </div>
            </details>
          </div>

          <div className="flex justify-end gap-2 border-t border-border p-3">
            <Button variant="outline" className="h-11" onClick={requestClose} disabled={saving}>
              {vi ? "Hủy" : "Cancel"}
            </Button>
            <Button className="h-11 px-6" onClick={save} disabled={saving || invalid || !dirty}>
              {saving
                ? vi ? "Đang lưu…" : "Saving…"
                : branch
                  ? vi ? "Lưu" : "Save"
                  : vi ? "Thêm chi nhánh" : "Add branch"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={askClose}
        onOpenChange={setAskClose}
        title={vi ? "Có thay đổi chưa lưu" : "Unsaved changes"}
        description={vi ? "Đóng bây giờ là mất các thay đổi vừa sửa." : "Closing now discards your changes."}
        cancelLabel={vi ? "Ở lại sửa tiếp" : "Keep editing"}
        confirmLabel={vi ? "Bỏ thay đổi" : "Discard"}
        onConfirm={onClose}
      />
    </>
  );
}

function Field({
  id,
  label,
  help,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`min-w-0 space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {help && <p className="text-sm leading-snug text-muted-foreground [overflow-wrap:anywhere]">{help}</p>}
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function Block({
  title,
  help,
  toggle,
  children,
}: {
  title: string;
  help?: string;
  toggle?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-2xl border border-border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{title}</h3>
          {help && <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{help}</p>}
        </div>
        {toggle && <div className="shrink-0 pt-1">{toggle}</div>}
      </div>
      {children}
    </section>
  );
}
