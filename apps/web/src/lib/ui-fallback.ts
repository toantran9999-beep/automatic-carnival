"use client";

import { useSyncExternalStore } from "react";

/**
 * Công tắc DỰ PHÒNG "dùng giao diện cũ" — theo TỪNG MÁY (localStorage), không qua máy chủ.
 *
 * Vì sao có: VPS chỉ deploy lúc 22h, ban ngày không được deploy. Giao diện mới (Đợt 2)
 * mà vướng chỗ nào lúc đang bán thì không thể chờ tới tối — nhân viên gạt công tắc
 * trong bảng "Giao diện" là máy đó quay về đúng màn cũ ngay, không cần mạng hay deploy.
 *
 * Chia 2 cụm độc lập để chỉ lùi đúng phần vướng:
 *   pos    — Bán hàng: tìm món + lưới món, giỏ, hộp tùy chọn, hộp thu tiền
 *            (hộp thu tiền ở màn Bàn ăn cũng theo cụm này)
 *   tables — màn Bàn ăn
 *
 * Bản cũ nằm ở `pos/_components/_legacy/` và `tables/_legacy/` — là bản đang chạy
 * trước Đợt 2 (commit 939f16b), chép nguyên văn, chỉ sửa đường import.
 *
 * ⚠️ TẠM THỜI: khi Đợt 2 chạy ổn ~1 tuần thì xoá hẳn 2 thư mục _legacy + file này
 * + mục công tắc trong theme-switcher.tsx. Đừng sửa tính năng vào bản _legacy.
 */
export type UiArea = "pos" | "tables";

const KEY = "toda_ui_old";
const EVENT = "toda-ui-fallback";

function read(): Record<UiArea, boolean> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { pos: raw.pos === true, tables: raw.tables === true };
  } catch {
    return { pos: false, tables: false };
  }
}

export function setUiFallback(area: UiArea, useOld: boolean) {
  const next = { ...read(), [area]: useOld };
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb); // tab khác trên cùng máy
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** true = máy này đang chọn dùng giao diện CŨ cho cụm `area`. */
export function useUiFallback(area: UiArea): boolean {
  return useSyncExternalStore(
    subscribe,
    () => read()[area],
    () => false, // lúc dựng sẵn trên máy chủ: bản mới; trình duyệt tự đổi sau khi nạp
  );
}
