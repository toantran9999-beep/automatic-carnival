"use client";

import { create } from "zustand";
import { applyAccentTokens } from "@/lib/accent-tokens";

export type ThemeMode = "dark" | "light";

export const ACCENTS: { id: string; label: string; hex: string }[] = [
  { id: "covit", label: "Xanh cổ vịt (TODA)", hex: "#07494c" },
  { id: "matcha", label: "Xanh matcha", hex: "#7aa653" },
  // Không có vàng: vàng chỉ dành cho nút Tính tiền (`--cta`), nút Gửi mà cũng vàng thì bấm lộn.
  // #b06b4e cũ: chữ trắng chỉ 4,2:1. Máy đã lưu màu cũ được đổi tự động (xem readInitial).
  { id: "terracotta", label: "Terracotta gạch", hex: "#a56549" },
  { id: "jade", label: "Xanh ngọc", hex: "#5a9d8c" },
];

const THEME_KEY = "toda_theme";
const ACCENT_KEY = "toda_accent";
// ⚠️ Mặc định chỉ áp cho máy CHƯA TỪNG chọn. Phải khớp script đầu trang (app/layout.tsx).
const DEFAULT_THEME: ThemeMode = "light";
const DEFAULT_ACCENT = "#07494c";

/** Nền sáng/tối đổi thì màu chữ nhấn cũng phải tính lại, nên luôn áp cả hai. */
function apply(theme: ThemeMode, accent: string) {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  el.classList.toggle("dark", theme === "dark");
  el.classList.toggle("light", theme === "light");
  applyAccentTokens(el, accent, theme === "dark");
}

function readInitial(): { theme: ThemeMode; accent: string } {
  if (typeof localStorage === "undefined") {
    return { theme: DEFAULT_THEME, accent: DEFAULT_ACCENT };
  }
  const theme = (localStorage.getItem(THEME_KEY) as ThemeMode) || DEFAULT_THEME;
  let accent = localStorage.getItem(ACCENT_KEY) || DEFAULT_ACCENT;
  if (accent.toLowerCase() === "#b06b4e") {
    accent = "#a56549";
    localStorage.setItem(ACCENT_KEY, accent);
  }
  if (["#1e6b3c", "#c79a2e"].includes(accent.toLowerCase())) {
    accent = DEFAULT_ACCENT;
    localStorage.setItem(ACCENT_KEY, accent);
  }
  return { theme, accent };
}

interface ThemeState {
  theme: ThemeMode;
  accent: string;
  setTheme: (t: ThemeMode) => void;
  toggleTheme: () => void;
  setAccent: (hex: string) => void;
}

const initial = readInitial();

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: initial.theme,
  accent: initial.accent,
  setTheme: (theme) => {
    if (typeof localStorage !== "undefined") localStorage.setItem(THEME_KEY, theme);
    apply(theme, get().accent);
    set({ theme });
  },
  toggleTheme: () => {
    const next: ThemeMode = get().theme === "dark" ? "light" : "dark";
    if (typeof localStorage !== "undefined") localStorage.setItem(THEME_KEY, next);
    apply(next, get().accent);
    set({ theme: next });
  },
  setAccent: (accent) => {
    if (typeof localStorage !== "undefined") localStorage.setItem(ACCENT_KEY, accent);
    apply(get().theme, accent);
    set({ accent });
  },
}));
