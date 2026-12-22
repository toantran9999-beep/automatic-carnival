"use client";

import { Copy, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import { Label } from "@restai/ui/components/label";
import { PasswordInput } from "@restai/ui/components/password-input";

export const MIN_PASSWORD = 8;

// Bỏ các ký tự dễ đọc nhầm khi chép tay/đọc qua điện thoại: 0-O, 1-l-I.
const SAFE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";

function suggestPassword() {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  // `% length` lệch tần suất một chút — gợi ý cho người gõ tay, không phải sinh khoá.
  return `toda${Array.from(bytes, (b) => SAFE_CHARS[b % SAFE_CHARS.length]).join("")}`;
}

/** Ô mật khẩu MỚI + gợi ý + sao chép. Dùng cho cả thêm nhân viên lẫn đổi mật khẩu. */
export function NewPasswordField({
  value,
  onChange,
  vi,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  vi: boolean;
  label: string;
}) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(vi ? "Đã chép mật khẩu" : "Password copied");
    } catch {
      // Máy POS chạy qua http thì trình duyệt khoá clipboard — báo thật.
      toast.error(vi ? "Máy này không cho chép, anh chép tay giúp" : "Copy blocked — write it down");
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="new-password">{label}</Label>
      <PasswordInput
        id="new-password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={vi ? "Từ 8 ký tự" : "At least 8 characters"}
        autoComplete="new-password"
        showLabel={vi ? "Hiện mật khẩu" : "Show password"}
        hideLabel={vi ? "Ẩn mật khẩu" : "Hide password"}
      />
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => onChange(suggestPassword())}>
          <Wand2 className="h-4 w-4" />
          {vi ? "Gợi ý" : "Suggest"}
        </Button>
        <Button type="button" variant="outline" className="h-11 flex-1" disabled={!value} onClick={copy}>
          <Copy className="h-4 w-4" />
          {vi ? "Sao chép" : "Copy"}
        </Button>
      </div>
      {value.length > 0 && value.length < MIN_PASSWORD && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {vi ? "Mật khẩu phải từ 8 ký tự" : "At least 8 characters"}
        </p>
      )}
      <p className="text-sm leading-snug text-muted-foreground">
        {vi ? "Ghi lại trước khi lưu, lưu rồi là không xem lại được." : "Write it down first — it cannot be shown again."}
      </p>
    </div>
  );
}
