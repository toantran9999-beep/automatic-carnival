"use client";

import { useState } from "react";
import { DayPicker, type ClassNames } from "react-day-picker";
import { vi } from "date-fns/locale";
import { CalendarDays } from "lucide-react";
import { cn } from "../utils";
import { Button } from "./button";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

export interface DatePickerProps {
  /** Ngày dạng `YYYY-MM-DD`; rỗng = chưa chọn. */
  value?: string;
  /** Trả `YYYY-MM-DD`, hoặc `undefined` khi chạm lại đúng ngày đang chọn (bỏ chọn). */
  onChange?: (day: string | undefined) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
}

const two = (n: number) => String(n).padStart(2, "0");

/**
 * `YYYY-MM-DD` ↔ Date theo giờ MÁY, không đi qua UTC.
 * ⚠️ Đừng thay bằng `new Date(chuỗi)` / `toISOString()`: chuỗi trần bị hiểu là nửa
 * đêm UTC, đổi ngược lại ở giờ VN thì lùi mất một ngày.
 */
function parseDay(text?: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? "");
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  // 31/02 tự trôi sang tháng 3 → coi như không hợp lệ.
  return date.getMonth() === mo - 1 && date.getDate() === d ? date : undefined;
}
const dayKey = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dayLabel = (d: Date) => `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
const arrow = `inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted ${focusRing}`;

/** Ô ngày 44px: máy quầy bấm bằng ngón tay. 7 ô = 308px, vừa điện thoại 360px. */
const styles: Partial<ClassNames> = {
  months: "relative",
  nav: "absolute inset-x-0 top-0 z-10 flex justify-between",
  button_previous: arrow,
  button_next: arrow,
  chevron: "size-5 fill-current",
  month_caption: "flex h-11 items-center justify-center text-sm font-semibold",
  month_grid: "border-collapse",
  weekday: "h-8 text-xs font-medium text-muted-foreground",
  day: "p-0",
  day_button: `size-11 rounded-lg text-sm tabular-nums hover:bg-muted ${focusRing}`,
  // Trạng thái gắn ở ô bảng, màu phải tô lên nút bên trong.
  today: "[&>button]:font-bold [&:not([aria-selected])>button]:text-accent-text",
  outside: "[&:not([aria-selected])>button]:text-muted-foreground/60",
  selected:
    "[&>button]:bg-primary [&>button]:font-semibold [&>button]:text-primary-foreground [&>button]:hover:bg-primary",
};

export function DatePicker({
  value,
  onChange,
  placeholder = "Chọn ngày",
  className,
  disabled,
  id,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const day = parseDay(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn("h-11 w-full justify-start gap-2 px-3 font-normal", !day && "text-muted-foreground", className)}
        >
          <CalendarDays className="size-4 shrink-0" />
          <span className="truncate tabular-nums">{day ? dayLabel(day) : placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} className="w-auto p-2">
        <DayPicker
          mode="single"
          locale={vi}
          showOutsideDays
          autoFocus
          defaultMonth={day}
          selected={day}
          onSelect={(picked) => {
            onChange?.(picked && dayKey(picked));
            setOpen(false);
          }}
          classNames={styles}
          formatters={{ formatCaption: (m) => `Tháng ${m.getMonth() + 1}/${m.getFullYear()}` }}
          labels={{
            labelPrevious: () => "Tháng trước",
            labelNext: () => "Tháng sau",
            labelDayButton: (d, m) => `${dayLabel(d)}${m.today ? ", hôm nay" : ""}${m.selected ? ", đang chọn" : ""}`,
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
