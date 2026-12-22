"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { SettingSection } from "@/components/settings/setting-row";
import { useTranslation } from "@/stores/lang-store";

/** Mã QR cho điện thoại phục vụ: quét là máy đó chuyển sang đúng chi nhánh này. */
export function PhoneQr({ branchId, branchName }: { branchId: string | null; branchName?: string }) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const url = branchId && origin ? `${origin}/connections?connect=${branchId}` : "";

  return (
    <SettingSection
      title={vi ? "Nối điện thoại phục vụ" : "Connect a phone"}
      description={
        vi
          ? "Mở camera điện thoại, quét mã này. Chưa đăng nhập thì đăng nhập xong là tự nối."
          : "Scan with the phone camera. If it is signed out, it connects right after signing in."
      }
      scope="branch"
    >
      <div className="flex flex-col items-center gap-3 p-4 text-center">
        {url ? (
          <>
            {/* Nền trắng cố định: camera cần tương phản, kể cả khi app đang ở chế độ tối. */}
            <div className="rounded-2xl border border-border bg-white p-4">
              <QRCodeSVG
                value={url}
                size={208}
                level="M"
                title={vi ? `Mã kết nối ${branchName ?? ""}` : `Connection code ${branchName ?? ""}`}
              />
            </div>
            <p className="font-semibold">{branchName}</p>
            <p className="max-w-xs select-all break-all text-xs text-muted-foreground">{url}</p>
          </>
        ) : (
          <p className="py-8 text-sm text-muted-foreground">
            {vi ? "Chọn chi nhánh trước đã." : "Pick a branch first."}
          </p>
        )}
      </div>
    </SettingSection>
  );
}
