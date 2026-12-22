"use client";

import { useState } from "react";
import { AlertTriangle, RefreshCw, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PageHeader } from "@/components/page-header";
import { useCreateShift, useEndShift, useShifts, useStaffList, useUpdateStaff } from "@/hooks/use-staff";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";
import { ClockList } from "./_components/clock-list";
import { PasswordDialog } from "./_components/password-dialog";
import { StaffDialog } from "./_components/staff-dialog";
import { DEFAULT_STAFF_FILTERS, StaffList } from "./_components/staff-list";

/** Trang Nhân viên (Đợt 4): danh sách tài khoản, và chấm công ở tab riêng. */
export default function StaffPage() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const currentUser = useAuthStore((s) => s.user);

  const [tab, setTab] = useState<"staff" | "clock">("staff");
  const [filters, setFilters] = useState(DEFAULT_STAFF_FILTERS);
  const [editing, setEditing] = useState<{ member: any | null } | null>(null);
  const [passwordFor, setPasswordFor] = useState<any | null>(null);
  const [confirmOff, setConfirmOff] = useState<any | null>(null);

  const staffQ = useStaffList(true);
  const shiftsQ = useShifts();
  const updateStaff = useUpdateStaff();
  const createShift = useCreateShift();
  const endShift = useEndShift();

  const staff: any[] = (staffQ.data as any[]) ?? [];
  const shifts: any[] = (shiftsQ.data as any[]) ?? [];
  const nActive = staff.filter((m) => m.isActive).length;
  const hardError = !!staffQ.error && !staffQ.data;

  const run = async (job: () => Promise<unknown>, done: string) => {
    try {
      await job();
      toast.success(done);
      return true;
    } catch (err: any) {
      toast.error(`${vi ? "Không làm được" : "Failed"}: ${err.message}`);
      return false;
    }
  };

  const setActive = (member: any, isActive: boolean) =>
    run(
      () => updateStaff.mutateAsync({ id: member.id, isActive }),
      isActive
        ? vi ? `Đã mở lại ${member.name}` : `Enabled ${member.name}`
        : vi ? `Đã khoá ${member.name}` : `Disabled ${member.name}`,
    );

  const tabs = [
    { key: "staff" as const, label: vi ? "Nhân viên" : "Staff" },
    { key: "clock" as const, label: vi ? "Chấm công" : "Time log" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={vi ? "Nhân viên" : "Staff"}
        description={
          staffQ.isLoading
            ? vi ? "Đang tải…" : "Loading…"
            : hardError
              ? undefined
              : vi
                ? `${nActive} tài khoản đang dùng · ${staff.length - nActive} đã khoá`
                : `${nActive} active · ${staff.length - nActive} disabled`
        }
        actions={
          <Button onClick={() => setEditing({ member: null })}>
            <UserPlus className="h-4 w-4" />
            {vi ? "Thêm nhân viên" : "Add staff"}
          </Button>
        }
      />

      <div role="tablist" aria-label={vi ? "Nhân viên" : "Staff"} className="flex gap-0.5 rounded-xl bg-muted p-1 sm:w-fit">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "h-11 flex-1 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors",
              tab === t.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "staff" && (
        <>
          {staffQ.error && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
              <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
              <p className="min-w-0 flex-1 text-sm text-destructive">
                {hardError
                  ? `${vi ? "Không tải được danh sách nhân viên" : "Could not load staff"}: ${(staffQ.error as Error).message}`
                  : vi ? "Không làm mới được, đang hiện danh sách cũ." : "Couldn't refresh — showing the older list."}
              </p>
              <Button variant="outline" onClick={() => staffQ.refetch()}>
                <RefreshCw className="h-4 w-4" />
                {vi ? "Thử lại" : "Retry"}
              </Button>
            </div>
          )}
          {staffQ.isLoading ? (
            <div className="space-y-2">
              <div className="h-24 animate-pulse rounded-2xl bg-muted" />
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          ) : (
            !hardError && (
              <StaffList
                staff={staff}
                vi={vi}
                filters={filters}
                setFilters={setFilters}
                onEdit={(member) => setEditing({ member })}
                onPassword={setPasswordFor}
                onToggleActive={(m) => (m.isActive ? setConfirmOff(m) : setActive(m, true))}
              />
            )
          )}
        </>
      )}

      {tab === "clock" && (
        <ClockList
          shifts={shifts}
          isLoading={shiftsQ.isLoading}
          error={shiftsQ.data ? null : shiftsQ.error}
          onRetry={() => shiftsQ.refetch()}
          currentUserId={currentUser?.id}
          onStart={() => run(() => createShift.mutateAsync({}), vi ? "Đã chấm vào" : "Clocked in")}
          onEnd={(id) => run(() => endShift.mutateAsync(id), vi ? "Đã chấm ra" : "Clocked out")}
          busy={createShift.isPending || endShift.isPending}
          vi={vi}
        />
      )}

      {editing && (
        <StaffDialog key={editing.member?.id ?? "new"} member={editing.member} onClose={() => setEditing(null)} />
      )}
      {passwordFor && <PasswordDialog key={passwordFor.id} member={passwordFor} onClose={() => setPasswordFor(null)} />}
      {confirmOff && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirmOff(null)}
          title={vi ? `Khoá tài khoản ${confirmOff.name}?` : `Disable ${confirmOff.name}?`}
          description={
            // Thẻ truy cập sống 15 phút (JWT_CONFIG), hết là không xin thẻ mới được nữa.
            vi
              ? "Không đăng nhập được nữa; máy đang mở sẵn sẽ văng ra trong vòng 15 phút. Đơn cũ vẫn giữ tên người này, và mở lại lúc nào cũng được."
              : "They can no longer sign in; open devices are signed out within 15 minutes. Past orders keep their name."
          }
          confirmLabel={vi ? "Khoá tài khoản" : "Disable"}
          loading={updateStaff.isPending}
          onConfirm={async () => {
            if (await setActive(confirmOff, false)) setConfirmOff(null);
          }}
        />
      )}
    </div>
  );
}
