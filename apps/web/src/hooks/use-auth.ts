"use client";

import { useAuthStore } from "@/stores/auth-store";

export type LoginFailure = "wrong" | "busy" | "network" | "server";

/** Lỗi đăng nhập đã phân loại, để trang Đăng nhập nói đúng việc cần làm (theo VI/EN). */
export class LoginError extends Error {
  constructor(public kind: LoginFailure) {
    super(kind);
  }
}

/**
 * Đăng nhập rồi ghi phiên vào `auth-store`. KHÔNG chuyển trang ở đây: trang Đăng nhập
 * tự đi khi thấy phiên, nên quét mã QR kết nối lúc chưa đăng nhập vẫn tới đúng chỗ.
 */
export async function login(email: string, password: string): Promise<void> {
  const base = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
  let res: Response;
  try {
    res = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new LoginError("network");
  }
  const json = await res.json().catch(() => null);
  if (!json?.success) {
    // 400 = email/mật khẩu sai khuôn, với người gõ thì cũng là "không đúng".
    throw new LoginError(
      res.status === 401 || res.status === 400 ? "wrong" : res.status === 429 ? "busy" : "server",
    );
  }
  const { user, accessToken, refreshToken } = json.data;
  useAuthStore.getState().setAuth(user, accessToken, refreshToken);
}
