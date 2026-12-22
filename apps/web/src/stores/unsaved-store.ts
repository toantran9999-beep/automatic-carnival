import { create } from "zustand";

/**
 * "Có thay đổi chưa lưu" — để hỏi lại trước khi rời trang Cài đặt.
 *
 * Trang con báo `setDirty`; mọi lối đi khỏi trang (bấm menu, đổi chi nhánh, đăng
 * xuất) đi qua `leaveGuard(việc_định_làm)`: không có gì dở thì làm luôn, có thì giữ
 * việc đó lại cho hộp hỏi (`UnsavedChangesGuard`).
 *
 * ⚠️ Nút Lùi của trình duyệt KHÔNG chặn được (App Router không có móc cho việc đó).
 */
interface UnsavedState {
  dirty: boolean;
  pending: (() => void) | null;
  setDirty: (dirty: boolean) => void;
  setPending: (pending: (() => void) | null) => void;
}

export const useUnsavedStore = create<UnsavedState>((set) => ({
  dirty: false,
  pending: null,
  setDirty: (dirty) => set({ dirty }),
  setPending: (pending) => set({ pending }),
}));

export function leaveGuard(proceed: () => void) {
  const { dirty, setPending } = useUnsavedStore.getState();
  if (dirty) setPending(proceed);
  else proceed();
}
