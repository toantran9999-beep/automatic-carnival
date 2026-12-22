"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Switch } from "@restai/ui/components/switch";
import { hasPrintBridge } from "@/components/print-ticket";
import { SettingRow, SettingSection } from "@/components/settings/setting-row";
import { StationSpeechSettings } from "@/components/station-speech-settings";
import { useBranchSettings } from "@/hooks/use-settings";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";
import { useStationLinkStore } from "@/stores/station-link-store";
import { useStationStore } from "@/stores/station-store";

/** Máy này có phải Trạm quầy không. Giá trị nằm trong máy nên lần vẽ đầu luôn là "không". */
export function useIsStation(): boolean {
  const isStation = useStationStore((s) => s.isStation);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted && isStation;
}

/**
 * Khối "Trạm in tại quầy", dùng chung cho trang Kết nối (máy quầy, tài khoản thu ngân)
 * và Cài đặt → Thiết bị này (quản lý). Lưu trên máy nên gạt là ăn liền.
 */
export function StationSettings() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const station = useIsStation();
  const soundEnabled = useStationStore((s) => s.soundEnabled);
  const setStation = useStationStore((s) => s.setStation);
  const setSound = useStationStore((s) => s.setSound);
  const stationLabel = vi ? "Máy này là Trạm quầy" : "This device is the counter station";
  const soundLabel = vi ? "Chuông báo đơn mới" : "New-order chime";

  return (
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
            : "Prints and chimes for every new order, including phone orders. Enable on one device per branch only."
        }
      >
        <Switch aria-label={stationLabel} checked={station} onCheckedChange={setStation} />
      </SettingRow>
      {station && <StationHealth vi={vi} />}
      <SettingRow
        label={soundLabel}
        help={vi ? "Chỉ kêu khi máy này là Trạm quầy." : "Only when this device is the station."}
      >
        <Switch
          aria-label={soundLabel}
          checked={station && soundEnabled}
          onCheckedChange={setSound}
          disabled={!station}
        />
      </SettingRow>
      <div className="p-4">
        <StationSpeechSettings />
      </div>
    </SettingSection>
  );
}

/** Hai thứ quyết định phiếu có ra giấy: đường truyền với máy chủ và cầu in USB. */
function StationHealth({ vi }: { vi: boolean }) {
  const link = useStationLinkStore((s) => s.link);
  // Chỉ vẽ sau khi trang đã chạy trong trình duyệt (xem useIsStation) nên đọc window được.
  const bridge = hasPrintBridge();
  // Có cầu in mà chi nhánh chưa chọn "Cầu in qua app POS" thì máy vẫn in đường khác.
  const { data: branch } = useBranchSettings();
  const direct = bridge && (branch as any)?.settings?.print_driver === "android_bridge";

  return (
    <ul className="space-y-3 px-4 py-3.5" aria-live="polite">
      <HealthLine
        state={link === "online" ? "ok" : link === "offline" ? "bad" : "wait"}
        title={
          link === "online"
            ? vi ? "Đang nhận đơn từ máy chủ" : "Receiving orders"
            : link === "offline"
              ? vi ? "Mất kết nối với máy chủ" : "Disconnected from the server"
              : vi ? "Đang nối với máy chủ…" : "Connecting…"
        }
        help={
          link === "offline"
            ? vi
              ? "Kiểm tra wifi của máy này. Máy tự nối lại, phiếu bị lỡ trong 20 phút gần nhất sẽ tự in bù."
              : "Check this device's wifi. It reconnects by itself and reprints tickets missed in the last 20 minutes."
            : undefined
        }
      />
      {(!bridge || branch) && (
        <HealthLine
          state={direct ? "ok" : "bad"}
          title={
            direct
              ? vi ? "Có cầu in USB, in thẳng ra giấy" : "USB print bridge ready"
              : bridge
                ? vi ? "Có cầu in USB nhưng chưa dùng" : "USB print bridge found but not used"
                : vi ? "Không thấy cầu in USB" : "No USB print bridge"
          }
          help={
            direct
              ? undefined
              : bridge
                ? vi
                  ? "Nhờ quản lý vào Cài đặt → In ấn → Cách gửi lệnh in, chọn “Cầu in qua app POS”."
                  : "Ask a manager to set Settings → Printing → Print channel to the app bridge."
                : vi
                  ? "Phiếu sẽ hiện hộp thoại in thay vì ra giấy liền. Muốn in thẳng thì mở bằng app TODA POS Quầy."
                  : "Tickets open a print dialog. Open the TODA POS counter app to print directly."
          }
        />
      )}
    </ul>
  );
}

function HealthLine({ state, title, help }: { state: "ok" | "bad" | "wait"; title: string; help?: string }) {
  const Icon = state === "ok" ? CheckCircle2 : state === "bad" ? AlertTriangle : Loader2;
  return (
    <li className="flex items-start gap-2.5">
      <Icon
        className={cn(
          "mt-0.5 h-4 w-4 shrink-0",
          state === "ok" && "text-green-700 dark:text-green-400",
          state === "bad" && "text-destructive",
          state === "wait" && "animate-spin text-muted-foreground",
        )}
        aria-hidden
      />
      <div className="min-w-0">
        <p className={cn("text-sm font-medium", state === "bad" && "text-destructive")}>{title}</p>
        {help && <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{help}</p>}
      </div>
    </li>
  );
}
