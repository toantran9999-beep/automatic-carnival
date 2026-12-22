"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, QrCode } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { Input } from "@restai/ui/components/input";
import { Label } from "@restai/ui/components/label";
import { PasswordInput } from "@restai/ui/components/password-input";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { login, LoginError, type LoginFailure } from "@/hooks/use-auth";
import { CACHE_STORAGE_KEY } from "@/lib/query-config";
import { landingPathForRole } from "@/lib/roles";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";

const FAILURE: Record<LoginFailure, { vi: string; en: string }> = {
  wrong: {
    vi: "Email hoặc mật khẩu không đúng. Quên mật khẩu thì nhờ quản lý đặt lại ở trang Nhân viên.",
    en: "Wrong email or password. Ask a manager to reset it on the Staff page if you forgot.",
  },
  busy: {
    vi: "Thử nhiều lần quá. Đợi một phút rồi đăng nhập lại.",
    en: "Too many attempts. Wait a minute and try again.",
  },
  network: {
    vi: "Không nối được máy chủ. Kiểm tra wifi rồi bấm Đăng nhập lại.",
    en: "Can't reach the server. Check the wifi and try again.",
  },
  server: {
    vi: "Máy chủ đang trục trặc. Đợi một chút rồi thử lại.",
    en: "The server is having trouble. Try again in a moment.",
  },
};

/** Chi nhánh trong mã QR quét lúc chưa đăng nhập (`/login?connect=…`, xem layout khung chính). */
const scannedBranch = () => new URLSearchParams(window.location.search).get("connect");

export default function LoginPage() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [missing, setMissing] = useState<{ email?: boolean; password?: boolean }>({});
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const [loading, setLoading] = useState(false);
  const [fromScan, setFromScan] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => setFromScan(!!scannedBranch()), []);

  // Đã có phiên (vừa đăng nhập xong, hoặc mở lại trang này) thì vào thẳng.
  // ⚠️ Đọc bằng getState(): lần vẽ đầu của Next chưa có dữ liệu trong máy.
  useEffect(() => {
    const s = useAuthStore.getState();
    if (!s.user || !s.accessToken) return;
    const branch = scannedBranch();
    router.replace(
      branch ? `/connections?connect=${encodeURIComponent(branch)}` : landingPathForRole(s.user.role),
    );
  }, [user, accessToken, router]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const mail = email.trim();
    const bad = { email: !/^\S+@\S+\.\S+$/.test(mail), password: !password };
    setMissing(bad);
    setFailure(null);
    if (bad.email) return emailRef.current?.focus();
    if (bad.password) return passwordRef.current?.focus();

    setLoading(true);
    try {
      // Máy bị văng phiên (không bấm Đăng xuất) còn giữ dữ liệu người trước → bỏ hết.
      queryClient.clear();
      try {
        window.localStorage.removeItem(CACHE_STORAGE_KEY);
      } catch {
        // Trình duyệt chặn localStorage: clear() ở trên đã dọn phần trong bộ nhớ.
      }
      await login(mail, password);
      // Giữ nút ở trạng thái đang chạy cho tới khi sang trang.
    } catch (err) {
      setFailure(err instanceof LoginError ? err.kind : "server");
      setLoading(false);
      passwordRef.current?.focus();
    }
  };

  return (
    <div className="w-full max-w-sm">
      <div className="mb-6 flex flex-col items-center text-center">
        <BrandLogo size={72} className="text-accent-text" />
        <h1 className="mt-3 text-2xl font-bold text-foreground">TODA POS</h1>
      </div>

      <form
        onSubmit={onSubmit}
        noValidate
        className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm"
      >
        {fromScan && (
          <p className="flex items-start gap-2 rounded-xl bg-muted p-3 text-sm leading-snug">
            <QrCode className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {vi
              ? "Đã nhận mã kết nối. Đăng nhập xong là máy tự nối vào chi nhánh vừa quét."
              : "Connection code received. Sign in and this device joins that branch."}
          </p>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            ref={emailRef}
            id="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!missing.email}
            aria-describedby={missing.email ? "email-error" : undefined}
          />
          {missing.email && (
            <p id="email-error" role="alert" className="text-sm font-medium text-destructive">
              {vi ? "Nhập email đầy đủ, có @ và tên miền" : "Enter a full email address"}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password">{vi ? "Mật khẩu" : "Password"}</Label>
          <PasswordInput
            ref={passwordRef}
            id="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showLabel={vi ? "Hiện mật khẩu" : "Show password"}
            hideLabel={vi ? "Ẩn mật khẩu" : "Hide password"}
            aria-invalid={!!missing.password || failure === "wrong"}
            aria-describedby={missing.password || failure ? "login-error" : undefined}
          />
          {(missing.password || failure) && (
            <p
              id="login-error"
              role="alert"
              className="flex items-start gap-1.5 text-sm font-medium leading-snug text-destructive"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {failure ? FAILURE[failure][lang] : vi ? "Nhập mật khẩu" : "Enter your password"}
            </p>
          )}
        </div>

        <Button type="submit" className="h-12 w-full text-base font-semibold" disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {loading ? (vi ? "Đang đăng nhập…" : "Signing in…") : vi ? "Đăng nhập" : "Sign in"}
        </Button>
      </form>

      <div className="mt-4 flex justify-center">
        <LanguageSwitcher />
      </div>
    </div>
  );
}
