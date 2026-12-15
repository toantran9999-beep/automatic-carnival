"use client";

import { Sun, Moon, Palette, Check } from "lucide-react";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@restai/ui/components/popover";
import { Button } from "@restai/ui/components/button";
import { cn } from "@/lib/utils";
import { useThemeStore, ACCENTS } from "@/stores/theme-store";
import { useTranslation } from "@/stores/lang-store";
import { Switch } from "@restai/ui/components/switch";
import { useUiFallback, setUiFallback } from "@/lib/ui-fallback";

/** Trắng hay mực trên nền `hex` — cùng quy tắc với `--accent-ink` (lib/accent-tokens.ts). */
function inkOn(hex: string): string {
  const lum = (h: string) => {
    const f = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const [r, g, b] = [1, 3, 5].map((i) => f(parseInt(h.slice(i, i + 2), 16) / 255));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l = lum(hex);
  const vsWhite = 1.05 / (l + 0.05);
  const vsInk = (l + 0.05) / (lum("#131a15") + 0.05);
  return vsWhite >= vsInk ? "#ffffff" : "#131a15";
}

export function ThemeSwitcher() {
  const theme = useThemeStore((s) => s.theme);
  const accent = useThemeStore((s) => s.accent);
  const setTheme = useThemeStore((s) => s.setTheme);
  const setAccent = useThemeStore((s) => s.setAccent);
  const { lang, setLang } = useTranslation();
  const vi = lang === "vi";
  const oldPos = useUiFallback("pos");
  const oldTables = useUiFallback("tables");

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          title={vi ? "Giao diện & ngôn ngữ" : "Appearance & language"}
          aria-label={vi ? "Giao diện & ngôn ngữ" : "Appearance & language"}
        >
          <Palette className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-3 space-y-3">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {vi ? "Chế độ" : "Mode"}
          </p>
          <div className="flex gap-2">
            <Button
              variant={theme === "light" ? "default" : "outline"}
              size="sm"
              className="flex-1 gap-1.5"
              onClick={() => setTheme("light")}
            >
              <Sun className="h-4 w-4" /> {vi ? "Sáng" : "Light"}
            </Button>
            <Button
              variant={theme === "dark" ? "default" : "outline"}
              size="sm"
              className="flex-1 gap-1.5"
              onClick={() => setTheme("dark")}
            >
              <Moon className="h-4 w-4" /> {vi ? "Tối" : "Dark"}
            </Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {vi ? "Màu nhấn" : "Accent"}
          </p>
          <div className="grid grid-cols-5 gap-2">
            {ACCENTS.map((a) => {
              const active = accent.toLowerCase() === a.hex.toLowerCase();
              return (
                <button
                  key={a.id}
                  type="button"
                  title={a.label}
                  aria-label={a.label}
                  aria-pressed={active}
                  onClick={() => setAccent(a.hex)}
                  className={cn(
                    "relative h-11 rounded-lg border-2 transition-transform active:scale-95",
                    active ? "border-foreground" : "border-transparent",
                  )}
                  style={{ backgroundColor: a.hex }}
                >
                  {active && (
                    // Dấu tích đặt trên chính màu đó: màu sáng (matcha, vàng) dùng tích mực.
                    <Check
                      className="absolute inset-0 m-auto h-4 w-4"
                      style={{ color: inkOn(a.hex) }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Ngôn ngữ nằm chung ở đây để điện thoại (đầu trang chật) vẫn đổi được. */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {vi ? "Ngôn ngữ" : "Language"}
          </p>
          <div className="flex gap-2">
            <Button
              variant={vi ? "default" : "outline"}
              size="sm"
              className="flex-1"
              onClick={() => setLang("vi")}
            >
              Tiếng Việt
            </Button>
            <Button
              variant={!vi ? "default" : "outline"}
              size="sm"
              className="flex-1"
              onClick={() => setLang("en")}
            >
              English
            </Button>
          </div>
        </div>

        {/* Dự phòng Đợt 2 (lib/ui-fallback.ts) — TẠM, xoá khi Đợt 2 chạy ổn.
            Giao diện mới vướng giữa giờ bán thì gạt về bản cũ ngay trên máy này,
            không phải chờ deploy 22h. Tô vàng khi đang bật để ai nhìn cũng biết. */}
        <div className="space-y-1 border-t pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {vi ? "Dự phòng · giao diện cũ (máy này)" : "Fallback · old screens (this device)"}
          </p>
          {([
            ["pos", oldPos, vi ? "Bán hàng kiểu cũ" : "Old POS screen", vi ? "Tìm món, giỏ, tùy chọn, tính tiền" : "Search, cart, options, payment"],
            ["tables", oldTables, vi ? "Bàn ăn kiểu cũ" : "Old tables screen", vi ? "Thẻ bàn, lọc, mang về" : "Table cards, filters, takeaway"],
          ] as const).map(([area, on, title, hint]) => (
            <label
              key={area}
              className={cn(
                "flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-2",
                on && "bg-amber-500/15",
              )}
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium">{title}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
              <Switch
                checked={on}
                onCheckedChange={(v) => setUiFallback(area, v)}
                aria-label={title}
              />
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
