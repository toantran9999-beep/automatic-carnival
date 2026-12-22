"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@restai/ui/components/select";
import { Switch } from "@restai/ui/components/switch";
import {
  SettingRow,
  SettingSection,
  SettingsLoadState,
  SettingsSaveBar,
} from "@/components/settings/setting-row";
import { useDraft } from "@/hooks/use-draft";
import { useBranchSettings, useUpdateBranch } from "@/hooks/use-settings";
import { useTranslation } from "@/stores/lang-store";
import { receiptFormFrom, receiptPayloadFrom } from "../_components/receipt-form";
import { ReceiptTab } from "../_components/receipt-tab";

/**
 * "In ấn" — MỘT chỗ cho mọi cấu hình in của chi nhánh, MỘT nút Lưu.
 *
 * Trước đây phần máy in và mẫu phiếu mỗi phần một nút Lưu: lưu phần này thì phần kia
 * bị tải lại và mất thứ đang sửa. Riêng Trạm quầy nằm ở "Thiết bị này" vì lưu trên máy.
 */
type PrintMode = "combined" | "per_item";
type PrintDriver = "browser_print" | "rawbt_intent" | "android_bridge";
const PRINTER_KEYS = ["printMode", "printDriver", "autoPrintReceiptOnPaid"] as const;

export default function PrintingSettingsPage() {
  const { t, lang } = useTranslation();
  const vi = lang === "vi";
  const { data, error, refetch } = useBranchSettings();
  const updateBranch = useUpdateBranch();

  const saved = useMemo(() => {
    if (!data) return null;
    const s = (data as any).settings ?? {};
    return {
      printMode: (s.print_mode === "per_item" ? "per_item" : "combined") as PrintMode,
      printDriver: (["rawbt_intent", "android_bridge"].includes(s.print_driver)
        ? s.print_driver
        : "browser_print") as PrintDriver,
      // Chưa có khoá trong settings = quán chưa từng đụng tới → mặc định BẬT.
      autoPrintReceiptOnPaid: s.auto_print_receipt_on_paid !== false,
      ...receiptFormFrom(s.receipt),
    };
  }, [data]);
  const { form, set, changes, dirty, discard, commit } = useDraft(saved);

  if (!form) return <SettingsLoadState error={error} onRetry={() => refetch()} />;

  const handleSave = async () => {
    const sent = changes;
    const body: Record<string, unknown> = {};
    for (const k of PRINTER_KEYS) if (sent[k] !== undefined) body[k] = sent[k];
    // Mẫu phiếu ghi nguyên cục `settings.receipt` nên có sửa mới gửi, và gửi đủ mọi ô.
    if (Object.keys(sent).some((k) => !(PRINTER_KEYS as readonly string[]).includes(k))) {
      body.receipt = receiptPayloadFrom(form);
    }
    try {
      await updateBranch.mutateAsync(body);
      commit(sent);
      toast.success(vi ? "Đã lưu cài đặt in" : "Print settings saved");
    } catch (err: any) {
      toast.error(`${vi ? "Lưu không được" : "Could not save"}: ${err.message}`);
    }
  };

  const autoLabel = vi ? "Tự in hoá đơn khi tiền về" : "Auto-print receipt when a transfer arrives";

  return (
    <div className="space-y-4">
      <SettingSection
        title={vi ? "Máy in" : "Printer"}
        description={vi ? "Phiếu in kiểu nào và qua đường nào." : "How tickets print and through which channel."}
        scope="branch"
      >
        <SettingRow
          label={vi ? "Kiểu in phiếu đặt món" : "Order ticket layout"}
          help={
            vi
              ? "Mỗi món một phiếu thì máy in lần lượt từng tờ để pha theo."
              : "One per item prints a separate slip for each drink."
          }
          stacked
        >
          <Select value={form.printMode} onValueChange={(v) => set({ printMode: v as PrintMode })}>
            <SelectTrigger aria-label={vi ? "Kiểu in phiếu đặt món" : "Order ticket layout"}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="combined">{t("settings.printModeCombined")}</SelectItem>
              <SelectItem value="per_item">{t("settings.printModePerItem")}</SelectItem>
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow
          label={vi ? "Cách gửi lệnh in" : "Print channel"}
          help={
            vi
              ? "Máy quầy dùng app TODA POS Quầy thì chọn “Cầu in qua app POS”."
              : "On the counter device running the TODA POS app, choose the app bridge."
          }
          stacked
        >
          <Select value={form.printDriver} onValueChange={(v) => set({ printDriver: v as PrintDriver })}>
            <SelectTrigger aria-label={vi ? "Cách gửi lệnh in" : "Print channel"}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="android_bridge">{t("settings.printDriverBridge")}</SelectItem>
              <SelectItem value="browser_print">{t("settings.printDriverBrowser")}</SelectItem>
              <SelectItem value="rawbt_intent">{t("settings.printDriverRawbt")}</SelectItem>
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow
          label={autoLabel}
          help={
            vi
              ? "Khách quét QR trả xong, Trạm quầy tự in hoá đơn, thu ngân không phải bấm. Tắt nếu chỉ in khi khách hỏi."
              : "When a QR transfer is confirmed the counter prints the receipt by itself."
          }
        >
          <Switch
            aria-label={autoLabel}
            checked={form.autoPrintReceiptOnPaid}
            onCheckedChange={(v) => set({ autoPrintReceiptOnPaid: v })}
          />
        </SettingRow>
      </SettingSection>

      <ReceiptTab form={form} set={set} />

      <SettingsSaveBar
        dirty={dirty}
        saving={updateBranch.isPending}
        onSave={handleSave}
        onDiscard={discard}
      />
    </div>
  );
}
