"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useTranslation } from "@/stores/lang-store";
import { leaveGuard, useUnsavedStore } from "@/stores/unsaved-store";

/** Hỏi lại khi rời trang mà còn thay đổi chưa lưu. Đặt một lần ở khung Cài đặt. */
export function UnsavedChangesGuard() {
  const router = useRouter();
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const dirty = useUnsavedStore((s) => s.dirty);
  const pending = useUnsavedStore((s) => s.pending);
  const setPending = useUnsavedStore((s) => s.setPending);
  const setDirty = useUnsavedStore((s) => s.setDirty);

  useEffect(() => {
    if (!dirty) return;
    // Nghe ở `window` pha capture để chạy TRƯỚC onClick của next/link.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.origin !== window.location.origin) return;
      if (a.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      leaveGuard(() => router.push(a.pathname + a.search));
    };
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty, router]);

  // Rời khung Cài đặt bằng đường khác (nút Lùi) thì đừng để việc đang chờ sót lại.
  useEffect(() => () => setPending(null), [setPending]);

  return (
    <ConfirmDialog
      open={!!pending}
      onOpenChange={(open) => !open && setPending(null)}
      title={vi ? "Có thay đổi chưa lưu" : "Unsaved changes"}
      description={
        vi ? "Rời đi bây giờ là mất các thay đổi vừa sửa." : "Leaving now discards what you just changed."
      }
      cancelLabel={vi ? "Ở lại sửa tiếp" : "Keep editing"}
      confirmLabel={vi ? "Bỏ thay đổi" : "Discard"}
      onConfirm={() => {
        const go = pending;
        setPending(null);
        setDirty(false);
        go?.();
      }}
    />
  );
}
