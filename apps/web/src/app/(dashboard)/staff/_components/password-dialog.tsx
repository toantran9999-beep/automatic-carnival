"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@restai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@restai/ui/components/dialog";
import { useChangePassword } from "@/hooks/use-staff";
import { useTranslation } from "@/stores/lang-store";
import { MIN_PASSWORD, NewPasswordField } from "./new-password-field";

/**
 * Đổi mật khẩu nhân viên.
 *
 * ⚠️ KHÔNG có nút "xem mật khẩu cũ" và sẽ không bao giờ có: `users.password_hash`
 * là băm argon2 một chiều. Muốn có nút đó thì phải lưu mật khẩu thật trong DB — ai
 * xem được DB (kể cả lộ một bản sao lưu) là cầm luôn tài khoản của cả quán.
 */
export function PasswordDialog({ member, onClose }: { member: any; onClose: () => void }) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const [password, setPassword] = useState("");
  const changePassword = useChangePassword();

  const save = async () => {
    try {
      await changePassword.mutateAsync({ id: member.id, password });
      toast.success(vi ? `Đã đổi mật khẩu của ${member.name}` : `Password changed for ${member.name}`);
      onClose();
    } catch (err: any) {
      toast.error(`${vi ? "Đổi mật khẩu không được" : "Could not change password"}: ${err.message}`);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="leading-snug">
            {vi ? `Đổi mật khẩu · ${member.name}` : `Change password · ${member.name}`}
          </DialogTitle>
          <DialogDescription>
            {vi
              ? "Mật khẩu cũ không xem lại được. Đặt mật khẩu mới rồi báo cho nhân viên."
              : "The old password cannot be shown. Set a new one and tell the staff member."}
          </DialogDescription>
        </DialogHeader>
        <NewPasswordField
          value={password}
          onChange={setPassword}
          vi={vi}
          label={vi ? "Mật khẩu mới" : "New password"}
        />
        <DialogFooter className="gap-2">
          <Button variant="outline" className="h-11" onClick={onClose}>
            {vi ? "Hủy" : "Cancel"}
          </Button>
          <Button
            className="h-11"
            onClick={save}
            disabled={changePassword.isPending || password.length < MIN_PASSWORD}
          >
            {changePassword.isPending ? (vi ? "Đang lưu…" : "Saving…") : vi ? "Đổi mật khẩu" : "Change password"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
