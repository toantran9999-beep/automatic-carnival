"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import { Input } from "@restai/ui/components/input";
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

/**
 * "Màn bán hàng" — nhân viên thấy gì khi bán, và có tự trừ kho hay không.
 *
 * ⚠️ Chỉ gửi ô đã đổi: `PATCH /settings/branch` gộp từng trường nên không đụng tới
 * mẫu phiếu hay thông tin quán.
 */
/** Phải khớp giới hạn ở `updateBranchSettingsSchema`. */
const LIMIT = { min: 3, max: 30 };
const DAYS = { min: 1, max: 365 };

export default function PosSettingsPage() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const { data, error, refetch } = useBranchSettings();
  const updateBranch = useUpdateBranch();

  const saved = useMemo(() => {
    if (!data) return null;
    const s = (data as any).settings ?? {};
    return {
      hidePosNav: Boolean(s.hide_pos_nav ?? false),
      inventoryEnabled: Boolean(s.inventory_enabled ?? false),
      // Chưa có khoá = BẬT (tính năng mặc định bật sẵn).
      showBestSellers: Boolean(s.show_best_sellers ?? true),
      bestSellersLimit: String(s.best_sellers_limit ?? 10),
      bestSellersDays: String(s.best_sellers_days ?? 30),
    };
  }, [data]);
  const { form, set, changes, dirty, discard, commit } = useDraft(saved);

  if (!form || !saved) return <SettingsLoadState error={error} onRetry={() => refetch()} />;

  const check = (raw: string, r: { min: number; max: number }) => {
    const n = Number(raw);
    return Number.isInteger(n) && raw.trim() !== "" && n >= r.min && n <= r.max
      ? ""
      : vi ? `Nhập số nguyên từ ${r.min} đến ${r.max}` : `Enter a whole number ${r.min}–${r.max}`;
  };
  const limitErr = form.showBestSellers ? check(form.bestSellersLimit, LIMIT) : "";
  const daysErr = form.showBestSellers ? check(form.bestSellersDays, DAYS) : "";

  const handleSave = async () => {
    const sent = changes;
    try {
      await updateBranch.mutateAsync({
        ...sent,
        ...(sent.bestSellersLimit !== undefined && { bestSellersLimit: Number(sent.bestSellersLimit) }),
        ...(sent.bestSellersDays !== undefined && { bestSellersDays: Number(sent.bestSellersDays) }),
      });
      commit(sent);
      toast.success(vi ? "Đã lưu cài đặt màn bán hàng" : "Sales screen settings saved");
    } catch (err: any) {
      toast.error(`${vi ? "Lưu không được" : "Could not save"}: ${err.message}`);
    }
  };

  const labels = {
    hide: vi ? "Ẩn mục “Bán hàng” trên menu" : "Hide “Point of sale” in the menu",
    stock: vi ? "Quản lý kho hàng" : "Inventory control",
    best: vi ? "Hiện nhóm “Bán chạy”" : "Show “Best sellers”",
  };

  return (
    <div className="space-y-4">
      <SettingSection title={vi ? "Màn bán hàng" : "Sales screen"} scope="branch">
        <SettingRow
          label={labels.hide}
          help={
            vi
              ? "Nhân viên vào bán hàng qua Bàn ăn: chọn bàn hoặc Mang về là mở. Tránh bán khi chưa chọn bàn."
              : "Staff start sales from Tables: pick a table or Takeaway first."
          }
        >
          <Switch
            aria-label={labels.hide}
            checked={form.hidePosNav}
            onCheckedChange={(v) => set({ hidePosNav: v })}
          />
        </SettingRow>
        <SettingRow
          label={labels.stock}
          help={
            vi
              ? "Bật thì mỗi lần bán tự trừ kho theo công thức. Tắt thì trang Kho hàng cũng đóng lại."
              : "Deducts stock by recipe on each sale. Off also closes the Inventory page."
          }
        >
          <Switch
            aria-label={labels.stock}
            checked={form.inventoryEnabled}
            onCheckedChange={(v) => set({ inventoryEnabled: v })}
          />
        </SettingRow>
      </SettingSection>

      <SettingSection
        title={vi ? "Nhóm Bán chạy" : "Best sellers"}
        description={
          vi
            ? "Gom món khách hay gọi lên đầu cho nhân viên bấm nhanh. Chưa có dữ liệu bán thì tự ẩn."
            : "Puts the most ordered items first. Hidden until there is sales data."
        }
        scope="branch"
      >
        <SettingRow label={labels.best}>
          <Switch
            aria-label={labels.best}
            checked={form.showBestSellers}
            onCheckedChange={(v) =>
              // Tắt thì hai ô số ẩn đi → trả về số đã lưu, kẻo số gõ sai nằm khuất chặn nút Lưu.
              set(
                v
                  ? { showBestSellers: true }
                  : {
                      showBestSellers: false,
                      bestSellersLimit: saved.bestSellersLimit,
                      bestSellersDays: saved.bestSellersDays,
                    },
              )
            }
          />
        </SettingRow>
        {form.showBestSellers && (
          <>
            <SettingRow
              label={vi ? "Số món hiện" : "Items shown"}
              help={vi ? "Từ 3 đến 30 món." : "3 to 30 items."}
              htmlFor="bestSellersLimit"
              error={limitErr}
            >
              <Input
                id="bestSellersLimit"
                type="number"
                inputMode="numeric"
                min={LIMIT.min}
                max={LIMIT.max}
                aria-invalid={!!limitErr}
                className="w-24 text-center tabular-nums"
                value={form.bestSellersLimit}
                onChange={(e) => set({ bestSellersLimit: e.target.value })}
              />
            </SettingRow>
            <SettingRow
              label={vi ? "Tính theo số ngày gần đây" : "Based on the last N days"}
              help={vi ? "Từ 1 đến 365 ngày." : "1 to 365 days."}
              htmlFor="bestSellersDays"
              error={daysErr}
            >
              <Input
                id="bestSellersDays"
                type="number"
                inputMode="numeric"
                min={DAYS.min}
                max={DAYS.max}
                aria-invalid={!!daysErr}
                className="w-24 text-center tabular-nums"
                value={form.bestSellersDays}
                onChange={(e) => set({ bestSellersDays: e.target.value })}
              />
            </SettingRow>
          </>
        )}
      </SettingSection>

      <SettingsSaveBar
        dirty={dirty}
        saving={updateBranch.isPending}
        invalid={!!limitErr || !!daysErr}
        onSave={handleSave}
        onDiscard={discard}
      />
    </div>
  );
}
