"use client";

import { useState } from "react";
import { Landmark, MapPin, Pencil, Phone, Plus, Store } from "lucide-react";
import { bankDisplayName, resolveBankBin } from "@restai/config";
import { Button } from "@restai/ui/components/button";
import { ScopeTag, SettingsLoadState } from "@/components/settings/setting-row";
import { useBranches } from "@/hooks/use-settings";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";
import { BranchDialog } from "./branch-dialog";

/** "Chi nhánh": danh sách chi nhánh + tài khoản nhận tiền của từng nơi. */
export function BranchesSection() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const { data, error, refetch } = useBranches();
  const role = useAuthStore((s) => s.user?.role);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  // Khớp quyền máy chủ: `branch:create` chỉ có ở Admin.
  const canCreate = role === "org_admin" || role === "super_admin";
  const [dialog, setDialog] = useState<{ branch: any | null } | null>(null);

  if (!data) return <SettingsLoadState error={error} onRetry={() => refetch()} />;
  const branches = data as any[];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">
            {vi ? `${branches.length} chi nhánh` : `${branches.length} branches`}
          </h2>
          <ScopeTag scope="shop" />
        </div>
        {canCreate && (
          <Button onClick={() => setDialog({ branch: null })}>
            <Plus className="h-4 w-4" />
            {vi ? "Thêm chi nhánh" : "Add branch"}
          </Button>
        )}
      </div>

      {branches.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border px-4 py-12 text-center">
          <Store className="mx-auto mb-3 h-10 w-10 text-muted-foreground" aria-hidden />
          <p className="font-semibold">{vi ? "Chưa có chi nhánh nào" : "No branches yet"}</p>
        </div>
      )}

      {branches.map((b) => {
        const sepay = b.settings?.payment?.sepay || b.settings?.sepay || {};
        const rawBank = sepay.bank_code || sepay.bankCode || "";
        const bin = resolveBankBin(rawBank);
        const account = sepay.account_number || sepay.accountNumber || "";
        const holder = sepay.account_name || sepay.accountName || "";
        const pushOn = Boolean(b.settings?.payment?.bank_push?.enabled);
        return (
          <article key={b.id} className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
            <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-accent-text sm:flex">
              <Store className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 space-y-1 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold">{b.name}</span>
                {b.id === selectedBranchId && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-accent-text">
                    {vi ? "Đang xem" : "Viewing"}
                  </span>
                )}
              </p>
              <Line icon={MapPin}>{b.address || (vi ? "Chưa có địa chỉ" : "No address")}</Line>
              <Line icon={Phone}>{b.phone || (vi ? "Chưa có số điện thoại" : "No phone")}</Line>
              <Line icon={Landmark}>
                {account ? (
                  <>
                    <span className={bin ? undefined : "font-medium text-destructive"}>
                      {bin
                        ? bankDisplayName(bin)
                        : vi ? `Chưa nhận ra ngân hàng “${rawBank}”` : `Unknown bank “${rawBank}”`}
                    </span>
                    {" · "}
                    <span className="tabular-nums text-foreground">{account}</span>
                    {holder && ` · ${holder}`}
                    {" · "}
                    {pushOn
                      ? vi ? "tự chốt khi tiền về" : "auto-confirm on"
                      : vi ? "xác nhận tay" : "manual confirm"}
                  </>
                ) : vi ? (
                  "Chưa có tài khoản nhận chuyển khoản"
                ) : (
                  "No bank account for transfers"
                )}
              </Line>
            </div>
            <Button
              variant="outline"
              className="h-11 shrink-0"
              aria-label={`${vi ? "Sửa" : "Edit"} ${b.name}`}
              onClick={() => setDialog({ branch: b })}
            >
              <Pencil className="h-4 w-4" />
              <span className="hidden sm:inline">{vi ? "Sửa" : "Edit"}</span>
            </Button>
          </article>
        );
      })}

      {dialog && <BranchDialog branch={dialog.branch} onClose={() => setDialog(null)} />}
    </div>
  );
}

function Line({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-muted-foreground">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}
