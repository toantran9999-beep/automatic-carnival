"use client";

import { useEffect, useState } from "react";
import { Switch } from "@restai/ui/components/switch";
import { SettingRow, SettingSection } from "@/components/settings/setting-row";
import { StationSpeechSettings } from "@/components/station-speech-settings";
import { useTranslation } from "@/stores/lang-store";
import { useStationStore } from "@/stores/station-store";

/**
 * "Thiết bị này" — lưu TRÊN MÁY (localStorage), không phải cài đặt chi nhánh, nên gạt
 * là ăn liền, không có thanh Lưu. Bật Trạm quầy trên đúng máy POS có gắn máy in.
 */
export default function DeviceSettingsPage() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const isStation = useStationStore((s) => s.isStation);
  const soundEnabled = useStationStore((s) => s.soundEnabled);
  const setStation = useStationStore((s) => s.setStation);
  const setSound = useStationStore((s) => s.setSound);

  // Tránh lệch SSR/CSR vì giá trị nằm ở localStorage.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const station = mounted && isStation;

  const chrome = mounted ? navigator.userAgent.match(/Chrome\/(\d+[\d.]*)/)?.[1] : undefined;
  const stationLabel = vi ? "Máy này là Trạm quầy" : "This device is the counter station";
  const soundLabel = vi ? "Chuông báo đơn mới" : "New-order chime";

  return (
    <div className="space-y-4">
      <SettingSection
        title={vi ? "Trạm in tại quầy" : "Counter print station"}
        description={vi ? "Gạt là áp dụng liền, không cần bấm Lưu." : "Applies immediately, no need to save."}
        scope="device"
      >
        <SettingRow
          label={stationLabel}
          help={
            vi
              ? "Tự in phiếu và báo khi có đơn mới, kể cả đơn gửi từ điện thoại. Mỗi chi nhánh chỉ bật trên một máy có gắn máy in, bật hai máy là in hai lần."
              : "Prints and announces every new order, including those from phones. Turn on for one device per branch, or tickets print twice."
          }
        >
          <Switch aria-label={stationLabel} checked={station} onCheckedChange={setStation} />
        </SettingRow>
        <SettingRow
          label={soundLabel}
          help={vi ? "Chỉ kêu khi máy này là Trạm quầy." : "Only when this device is the station."}
        >
          <Switch
            aria-label={soundLabel}
            checked={mounted && soundEnabled}
            onCheckedChange={setSound}
            disabled={!station}
          />
        </SettingRow>
        <div className="p-4">
          <StationSpeechSettings />
        </div>
        {station && (
          <p className="px-4 py-3.5 text-sm leading-snug text-muted-foreground">
            {vi
              ? "Muốn in thẳng không hiện hộp thoại: mở bằng app TODA POS Quầy, rồi vào Cài đặt → In ấn → Cách gửi lệnh in, chọn “Cầu in qua app POS”."
              : "To print without a dialog: use the TODA POS app, then Settings → Printing → Print channel → app bridge."}
          </p>
        )}
      </SettingSection>

      {mounted && (
        <SettingSection title={vi ? "Trình duyệt máy này" : "This device's browser"} scope="device">
          <div className="space-y-1 px-4 py-3.5 text-sm">
            <p className="font-medium">
              {chrome
                ? `Chromium ${chrome}`
                : vi ? "Không phải nhân Chromium" : "Not Chromium-based"}
              {chrome && parseInt(chrome, 10) < 100
                ? vi ? " (bản cũ, đang chạy chế độ tương thích)" : " (old, compatibility mode)"
                : ""}
            </p>
            <p className="break-all text-xs text-muted-foreground">{navigator.userAgent}</p>
          </div>
        </SettingSection>
      )}
    </div>
  );
}
