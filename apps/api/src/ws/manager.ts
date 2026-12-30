import { createSubscriber, redis } from "../lib/redis.js";
import { logger } from "../lib/logger.js";

/** Phần của websocket mà ở đây cần tới. */
export interface Socket {
  readyState: number;
  send(message: string): unknown;
}

const OPEN = 1;

/**
 * Chuyển tin tới đúng các máy đang nối. Mỗi máy nghe vài "phòng" (`branch:<mã>`,
 * `table:<mã>`…), mỗi phòng là một kênh Redis cùng tên: máy chủ gửi tin lên Redis, nghe lại
 * từ Redis rồi mới phát cho các máy trong phòng.
 */
export class WebSocketManager {
  private sockets = new Map<string, Socket>();
  private members = new Map<string, Set<string>>();
  private subscriber = createSubscriber();

  constructor() {
    this.subscriber.on("message", (room, message) => this.deliver(room, message));
  }

  addClient(id: string, socket: Socket) {
    this.sockets.set(id, socket);
  }

  removeClient(id: string) {
    this.sockets.delete(id);
    for (const [room, ids] of this.members) {
      if (!ids.delete(id) || ids.size > 0) continue;
      this.members.delete(room);
      this.subscriber.unsubscribe(room).catch((err) => this.warn("unsubscribe", room, err));
    }
  }

  async joinRoom(id: string, room: string) {
    if (!this.sockets.has(id)) return; // máy đã thoát trong lúc chờ kiểm vé
    const ids = this.members.get(room);
    if (ids) {
      ids.add(id);
      return;
    }
    this.members.set(room, new Set([id]));
    await this.subscriber.subscribe(room);
  }

  /** Không bao giờ ném lỗi: mất Redis thì phát thẳng cho các máy đang nối vào đây. */
  async publish(room: string, data: object) {
    const message = JSON.stringify(data);
    try {
      await redis.publish(room, message);
    } catch (err) {
      this.warn("publish", room, err);
      this.deliver(room, message);
    }
  }

  private deliver(room: string, message: string) {
    for (const id of this.members.get(room) ?? []) {
      const socket = this.sockets.get(id);
      if (socket?.readyState === OPEN) socket.send(message);
    }
  }

  private warn(action: string, room: string, err: unknown) {
    logger.error(`WebSocket ${action} failed`, { room, error: err instanceof Error ? err.message : String(err) });
  }
}

export const wsManager = new WebSocketManager();
