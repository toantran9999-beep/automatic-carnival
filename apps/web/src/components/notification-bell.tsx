"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, X, BadgeCheck, TriangleAlert } from "lucide-react";
import { useWebSocket } from "@/hooks/use-websocket";
import { useAuthStore } from "@/stores/auth-store";
import { cn, formatCurrency } from "@/lib/utils";
import type { WsMessage } from "@restai/types";
import { useTranslation } from "@/stores/lang-store";
import { beepPaid } from "@/lib/beep";
import { useQueryClient } from "@tanstack/react-query";

interface Notification {
  id: string;
  type: "payment_paid" | "payment_underpaid";
  message: string;
  tableNumber: number;
  tableId?: string;
  timestamp: number;
  read: boolean;
}

interface Toast {
  id: string;
  message: string;
  type: Notification["type"];
}

function timeAgo(ts: number, t: (key: string, defaultValue?: string) => string): string {
  const seconds = Math.floor((Date.now() - ts) / 1000);
  if (seconds < 60) return t("notifications.justNow");
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t("notifications.minutesAgo").replace("{min}", String(minutes));
  const hours = Math.floor(minutes / 60);
  return t("notifications.hoursAgo").replace("{hours}", String(hours));
}

const notificationIcon: Record<Notification["type"], typeof Bell> = {
  payment_paid: BadgeCheck,
  payment_underpaid: TriangleAlert,
};

const notificationColor: Record<Notification["type"], string> = {
  payment_paid: "text-emerald-600 dark:text-emerald-400",
  payment_underpaid: "text-destructive",
};

export function NotificationBell() {
  const { accessToken, selectedBranchId } = useAuthStore();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const addNotification = useCallback((notif: Omit<Notification, "id" | "read">) => {
    const id = crypto.randomUUID();
    setNotifications((prev) => [{ ...notif, id, read: false }, ...prev].slice(0, 50));

    // Show toast
    const toast: Toast = { id, message: notif.message, type: notif.type };
    setToasts((prev) => [...prev, toast]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const handleWsMessage = useCallback(
    (msg: WsMessage) => {
      const payload = msg.payload as any;

      /**
       * Tiền vừa về qua cổng thanh toán.
       *
       * Đây là mắt xích từng thiếu hẳn: máy chủ vẫn bắn `payment:confirmed` nhưng
       * KHÔNG màn hình nào nghe. Khách cầm phiếu tự quét QR rồi đi về thì cả quán
       * không ai biết là đã trả tiền — trừ khi đúng lúc đó thu ngân đang mở hộp
       * thoại thanh toán của chính đơn đó.
       *
       * Máy chủ chỉ gửi tin về TIỀN (về đủ / trả thiếu) — gọi phục vụ, xin hoá đơn,
       * phiên chờ duyệt là luồng khách tự quét QR, đã gỡ ở Đợt 1 (12/2026).
       */
      if (msg.type === "payment:confirmed") {
        const where = payload.tableNumber != null ? `Bàn ${payload.tableNumber}` : "Mang về";
        const who = payload.provider === "momo" ? "MoMo" : "chuyển khoản";
        addNotification({
          type: "payment_paid",
          message: `${where}${payload.orderNumber ? ` · #${payload.orderNumber}` : ""} đã thanh toán ${formatCurrency(payload.amount)} (${who})`,
          tableNumber: payload.tableNumber ?? 0,
          timestamp: msg.timestamp,
        });
        beepPaid();
        qc.invalidateQueries({ queryKey: ["orders"] });
        qc.invalidateQueries({ queryKey: ["tables"] });
        qc.invalidateQueries({ queryKey: ["payments"] });
        return;
      }

      if (msg.type === "payment:underpaid") {
        const missing = Math.max(0, (payload.expectedAmount || 0) - (payload.amount || 0));
        addNotification({
          type: "payment_underpaid",
          message: `Khách trả THIẾU ${formatCurrency(missing)} — đã nhận ${formatCurrency(payload.amount)}/${formatCurrency(payload.expectedAmount)}. Kiểm tra lại trước khi dọn bàn.`,
          tableNumber: 0,
          timestamp: msg.timestamp,
        });
        beepPaid();
        return;
      }
    },
    [addNotification, qc],
  );

  useWebSocket(
    selectedBranchId ? [`branch:${selectedBranchId}`] : [],
    handleWsMessage,
    accessToken || undefined,
  );

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const clearAll = useCallback(() => {
    setNotifications([]);
  }, []);

  // Close panel on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClick);
      return () => document.removeEventListener("mousedown", handleClick);
    }
  }, [open]);

  const handleTogglePanel = useCallback(() => {
    setOpen((prevOpen) => {
      const nextOpen = !prevOpen;
      if (nextOpen) {
        markAllRead();
      }
      return nextOpen;
    });
  }, [markAllRead]);

  return (
    <>
      {/* Toasts */}
      <div className="fixed top-2 right-2 z-[100] flex flex-col gap-2 pointer-events-none">
        {toasts.map((toast) => {
          const Icon = notificationIcon[toast.type];
          return (
            <div
              key={toast.id}
              className="pointer-events-auto flex items-center gap-3 bg-background border shadow-lg rounded-lg px-4 py-3 animate-in slide-in-from-top-2 fade-in duration-300 max-w-sm"
            >
              <Icon className={cn("h-5 w-5 shrink-0", notificationColor[toast.type])} />
              <span className="text-sm">{toast.message}</span>
              <button
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                className="ml-auto p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Bell + Panel */}
      <div className="relative" ref={panelRef}>
        <button
          onClick={handleTogglePanel}
          aria-label={t("notifications.title")}
          className="tap-44 relative flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[10px] font-medium px-1">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div className="absolute right-0 top-full mt-2 w-80 bg-popover border rounded-lg shadow-lg z-50">
            <div className="flex items-center justify-between px-4 py-3 border-b">
              <h3 className="text-sm font-semibold">{t("notifications.title")}</h3>
              {notifications.length > 0 && (
                <button
                  onClick={clearAll}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  {t("notifications.clearAll")}
                </button>
              )}
            </div>

            <div className="max-h-80 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                  {t("notifications.noNotifications")}
                </div>
              ) : (
                notifications.map((notif) => {
                  const Icon = notificationIcon[notif.type];
                  return (
                    <div
                      key={notif.id}
                      className="flex items-start gap-3 px-4 py-3 border-b last:border-b-0 hover:bg-accent/50 transition-colors"
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 mt-0.5 shrink-0",
                          notificationColor[notif.type],
                        )}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm leading-snug">{notif.message}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {timeAgo(notif.timestamp, t)}
                        </p>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          dismissNotification(notif.id);
                        }}
                        className="p-0.5 text-muted-foreground hover:text-foreground shrink-0"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
