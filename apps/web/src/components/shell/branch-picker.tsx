"use client";

import { Building2 } from "lucide-react";
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from "@restai/ui/components/select";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";

export interface BranchOption {
  id: string;
  name: string;
}

/**
 * Chi nhánh đang xem. Có hơn một chi nhánh thì chọn được, một chi nhánh thì chỉ
 * hiện tên. Đổi chi nhánh = `onChange` (khung xoá sạch cache, xem layout).
 */
export function BranchPicker({
  branches,
  value,
  onChange,
  className,
}: {
  branches: BranchOption[];
  value: string | null;
  onChange: (id: string) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const current = branches.find((b) => b.id === value);

  if (branches.length > 1) {
    return (
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger
          // [&>span]:min-w-0: cho tên chi nhánh co lại và cắt "…" khi đầu trang chật.
          className={cn("gap-2 text-sm font-medium [&>span]:min-w-0", className)}
          aria-label={t("nav.activeBranch")}
        >
          <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
          <SelectValue placeholder={t("nav.selectBranch")} />
        </SelectTrigger>
        <SelectContent>
          {branches.map((b) => (
            <SelectItem key={b.id} value={b.id}>
              {b.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  if (!current) return null;
  return (
    <div className={cn("flex min-w-0 items-center gap-2 text-sm text-muted-foreground", className)}>
      <Building2 className="h-4 w-4 shrink-0" />
      <span className="truncate">{current.name}</span>
    </div>
  );
}
