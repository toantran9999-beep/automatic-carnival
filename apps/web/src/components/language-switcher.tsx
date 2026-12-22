"use client";

import { cn } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";

const LANGS = [
  { key: "vi", label: "Tiếng Việt" },
  { key: "en", label: "English" },
] as const;

/** Đổi ngôn ngữ ở trang Đăng nhập. Trong app thì nằm ở nút Giao diện (`theme-switcher`). */
export function LanguageSwitcher() {
  const { lang, setLang } = useTranslation();
  return (
    <div role="group" aria-label="Ngôn ngữ / Language" className="flex gap-0.5 rounded-xl bg-muted p-1">
      {LANGS.map((l) => (
        <button
          key={l.key}
          type="button"
          aria-pressed={lang === l.key}
          onClick={() => setLang(l.key)}
          className={cn(
            "h-11 rounded-lg px-4 text-sm font-semibold transition-colors",
            lang === l.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
