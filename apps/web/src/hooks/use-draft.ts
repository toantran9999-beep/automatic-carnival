"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useUnsavedStore } from "@/stores/unsaved-store";

type Primitive = string | number | boolean | null;

/**
 * Bản nháp của một biểu mẫu cài đặt: chỉ nhớ NHỮNG Ô ĐÃ SỬA, phần còn lại luôn lấy
 * từ máy chủ.
 *
 * Vì sao không chép cả bản máy chủ vào `useState` như trước: cài đặt được tải lại
 * ngầm (máy khác sửa thực đơn → `menu:updated` → tải lại cài đặt), mỗi lần như vậy
 * `useEffect` chép đè là mất sạch thứ đang gõ dở.
 *
 * `saved` = null khi chưa tải được → form null, trang KHÔNG được vẽ biểu mẫu. Vẽ bằng
 * giá trị mặc định rồi bấm Lưu là ghi đè cấu hình thật.
 */
export function useDraft<T extends { [K in keyof T]: Primitive }>(saved: T | null) {
  const [patch, setPatch] = useState<Partial<T>>({});

  const form = useMemo(() => (saved ? { ...saved, ...patch } : null), [saved, patch]);

  /** Các ô thật sự khác bản đã lưu (sửa rồi sửa lại như cũ thì không tính). */
  const changes = useMemo(() => {
    const out: Partial<T> = {};
    if (!saved) return out;
    for (const k of Object.keys(patch) as (keyof T)[]) {
      if (patch[k] !== saved[k]) out[k] = patch[k];
    }
    return out;
  }, [patch, saved]);
  const dirty = Object.keys(changes).length > 0;

  const set = useCallback((p: Partial<T>) => setPatch((cur) => ({ ...cur, ...p })), []);
  const discard = useCallback(() => setPatch({}), []);
  /** Gọi sau khi lưu xong: bỏ các ô vừa gửi, giữ ô được gõ thêm trong lúc chờ. */
  const commit = useCallback((sent: Partial<T>) => {
    setPatch((cur) => {
      const next = { ...cur };
      for (const k of Object.keys(sent) as (keyof T)[]) {
        if (next[k] === sent[k]) delete next[k];
      }
      return next;
    });
  }, []);

  const setDirty = useUnsavedStore((s) => s.setDirty);
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);

  return { form, set, changes, dirty, discard, commit };
}
