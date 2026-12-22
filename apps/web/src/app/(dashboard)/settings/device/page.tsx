"use client";

import { useEffect, useState } from "react";
import { SettingSection } from "@/components/settings/setting-row";
import { StationSettings } from "@/components/station-settings";
import { useTranslation } from "@/stores/lang-store";

/**
 * "Thiết bị này" — lưu TRÊN MÁY (localStorage), không phải cài đặt chi nhánh, nên gạt
 * là ăn liền, không có thanh Lưu. Khối Trạm quầy dùng chung với trang Kết nối.
 */
export default function DeviceSettingsPage() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const [ua, setUa] = useState("");
  useEffect(() => setUa(navigator.userAgent), []);
  const chrome = ua.match(/Chrome\/(\d+[\d.]*)/)?.[1];

  return (
    <div className="space-y-4">
      <StationSettings />
      {ua && (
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
            <p className="break-all text-xs text-muted-foreground">{ua}</p>
          </div>
        </SettingSection>
      )}
    </div>
  );
}
