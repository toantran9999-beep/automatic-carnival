"use client";

import { create } from "zustand";

/**
 * Đường truyền của Trạm quầy với máy chủ, để trang Kết nối nói được máy có đang nhận
 * đơn hay không. KHÔNG lưu xuống máy: mở lại trang là phải nối lại từ đầu.
 *
 * "online" chỉ bật khi máy chủ đã nhận thẻ đăng nhập (`auth:success`). Mở được đường
 * truyền mà thẻ hết hạn thì vẫn không nhận được đơn nào.
 */
export type StationLink = "connecting" | "online" | "offline";

export const useStationLinkStore = create<{
  link: StationLink;
  setLink: (link: StationLink) => void;
}>((set) => ({
  link: "connecting",
  setLink: (link) => set({ link }),
}));
