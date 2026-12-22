"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@restai/ui/components/dialog";
import { Input } from "@restai/ui/components/input";
import { Label } from "@restai/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@restai/ui/components/select";
import { useBranches } from "@/hooks/use-settings";
import { useCreateStaff, useUpdateStaff } from "@/hooks/use-staff";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";
import { MIN_PASSWORD, NewPasswordField } from "./new-password-field";
import { STAFF_ROLES, canManageRole, staffRoleHint, staffRoleName } from "./staff-shared";

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Thêm (`member` = null) hoặc sửa một tài khoản nhân viên. Sửa thì chỉ gửi ô đã đổi. */
export function StaffDialog({ member, onClose }: { member: any | null; onClose: () => void }) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const me = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const { data: branchData, error: branchError, refetch: refetchBranches } = useBranches();
  const branches: any[] = branchData ?? [];
  const createStaff = useCreateStaff();
  const updateStaff = useUpdateStaff();
  const saving = createStaff.isPending || updateStaff.isPending;

  const [initial] = useState(() => ({
    name: (member?.name as string) ?? "",
    email: (member?.email as string) ?? "",
    role: (member?.role as string) ?? "waiter",
    branchIds: member
      ? ((member.branches ?? []).map((b: any) => b.id) as string[])
      : selectedBranchId
        ? [selectedBranchId]
        : [],
  }));
  const [form, setForm] = useState({ ...initial, password: "" });
  const [tried, setTried] = useState(false);
  const isSelf = !!member && member.id === me?.id;

  const errors = {
    name: form.name.trim().length < 2 ? (vi ? "Tên phải từ 2 ký tự" : "At least 2 characters") : "",
    email:
      !member && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
        ? vi ? "Email chưa đúng, ví dụ lan@gmail.com" : "Enter a valid email"
        : "",
    password: !member && form.password.length < MIN_PASSWORD,
    branches: form.branchIds.length === 0 ? (vi ? "Chọn ít nhất một chi nhánh" : "Select at least one branch") : "",
  };
  const invalid = !!(errors.name || errors.email || errors.password || errors.branches);

  const save = async () => {
    setTried(true);
    if (invalid) return;
    const name = form.name.trim();
    try {
      if (member) {
        await updateStaff.mutateAsync({
          id: member.id,
          ...(name !== initial.name && { name }),
          ...(form.role !== initial.role && { role: form.role }),
          ...(!sameSet(form.branchIds, initial.branchIds) && { branchIds: form.branchIds }),
        });
      } else {
        await createStaff.mutateAsync({
          name,
          email: form.email.trim(),
          password: form.password,
          role: form.role,
          branchIds: form.branchIds,
        });
      }
      toast.success(member ? (vi ? `Đã lưu ${name}` : `Saved ${name}`) : vi ? `Đã thêm ${name}` : `Added ${name}`);
      onClose();
    } catch (err: any) {
      toast.error(`${vi ? "Lưu không được" : "Could not save"}: ${err.message}`);
    }
  };

  const toggleBranch = (id: string) =>
    setForm((f) => ({
      ...f,
      branchIds: f.branchIds.includes(id) ? f.branchIds.filter((x) => x !== id) : [...f.branchIds, id],
    }));

  const roles = STAFF_ROLES.filter((r) => canManageRole(me?.role, r) || r === form.role);

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="flex max-h-[92dvh] max-w-lg flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-4 py-3 pr-14 text-left">
          <DialogTitle className="leading-snug">
            {member ? (vi ? `Sửa ${member.name}` : `Edit ${member.name}`) : vi ? "Thêm nhân viên" : "Add staff"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {vi ? "Tên, vai trò và chi nhánh được vào" : "Name, role and branches"}
          </DialogDescription>
        </DialogHeader>

        <form
          id="staff-form"
          className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto p-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="staff-name">{vi ? "Tên" : "Name"}</Label>
            <Input
              id="staff-name"
              maxLength={255}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <p className="text-sm text-muted-foreground">
              {vi ? "Tên này in trên phiếu đặt món và hoá đơn." : "Printed on order tickets and receipts."}
            </p>
            {tried && <FieldError>{errors.name}</FieldError>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="staff-email">{vi ? "Email đăng nhập" : "Login email"}</Label>
            <Input
              id="staff-email"
              type="email"
              autoComplete="off"
              autoCapitalize="none"
              value={form.email}
              disabled={!!member}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="ten@example.com"
            />
            {tried && <FieldError>{errors.email}</FieldError>}
          </div>

          {!member && (
            <div>
              <NewPasswordField
                value={form.password}
                onChange={(password) => setForm((f) => ({ ...f, password }))}
                vi={vi}
                label={vi ? "Mật khẩu" : "Password"}
              />
              {tried && !form.password && <FieldError>{vi ? "Chưa đặt mật khẩu" : "Set a password"}</FieldError>}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="staff-role">{vi ? "Vai trò" : "Role"}</Label>
            <Select value={form.role} onValueChange={(role) => setForm({ ...form, role })} disabled={isSelf}>
              <SelectTrigger id="staff-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r} value={r}>
                    {staffRoleName(r, vi)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm leading-snug text-muted-foreground">
              {isSelf
                ? vi ? "Không tự đổi vai trò của chính mình." : "You cannot change your own role."
                : staffRoleHint(form.role, vi)}
            </p>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{vi ? "Chi nhánh được vào" : "Branches"}</legend>
            {branchError && !branchData ? (
              <div className="flex items-center gap-2 text-sm text-destructive">
                <span className="flex-1">{vi ? "Không tải được danh sách chi nhánh" : "Could not load branches"}</span>
                <Button type="button" variant="outline" onClick={() => refetchBranches()}>
                  {vi ? "Thử lại" : "Retry"}
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                {branches.map((b) => {
                  const checked = form.branchIds.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggleBranch(b.id)}
                      className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded border-2",
                          checked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40",
                        )}
                      >
                        {checked && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </span>
                      {b.name}
                    </button>
                  );
                })}
              </div>
            )}
            <FieldError>{errors.branches}</FieldError>
          </fieldset>
        </form>

        <div className="flex justify-end gap-2 border-t border-border p-3">
          <Button variant="outline" className="h-11" onClick={onClose} disabled={saving}>
            {vi ? "Hủy" : "Cancel"}
          </Button>
          <Button type="submit" form="staff-form" className="h-11 px-6" disabled={saving}>
            {saving ? (vi ? "Đang lưu…" : "Saving…") : member ? (vi ? "Lưu" : "Save") : vi ? "Thêm nhân viên" : "Add staff"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FieldError({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-sm font-medium text-destructive">
      {children}
    </p>
  );
}
