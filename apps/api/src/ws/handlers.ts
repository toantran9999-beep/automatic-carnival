import type { CustomerJwtPayload, JwtPayload } from "@restai/types";
import { verifyAccessToken } from "../lib/jwt.js";
import type { Socket, WebSocketManager } from "./manager.js";

/** Vé này được nghe những phòng nào. Máy khách không tự chọn được phòng. */
function roomsFor(user: JwtPayload | CustomerJwtPayload): string[] {
  if (user.role === "customer") {
    const guest = user as CustomerJwtPayload;
    return [`branch:${guest.branch}`, `table:${guest.table}`, `session:${guest.sub}`];
  }
  return ((user as JwtPayload).branches ?? []).map((id) => `branch:${id}`);
}

/** Tin từ máy quầy gửi lên. Chỉ có hai việc: đưa vé để bắt đầu nghe, và "ping" để biết còn nối. */
export async function handleWsMessage(clientId: string, socket: Socket, raw: string, manager: WebSocketManager) {
  const reply = (message: object) => socket.send(JSON.stringify(message));
  const refuse = (message: string) => reply({ type: "error", message });

  let data: { type?: unknown; token?: string } | null;
  try {
    data = JSON.parse(raw);
  } catch {
    return refuse("Invalid JSON");
  }

  switch (data?.type) {
    case "ping":
      return reply({ type: "pong", timestamp: Date.now() });
    case "auth": {
      if (!data.token) return refuse("Token required");
      try {
        const user = (await verifyAccessToken(data.token)) as unknown as JwtPayload | CustomerJwtPayload;
        for (const room of roomsFor(user)) await manager.joinRoom(clientId, room);
        return reply({ type: "auth:success", userId: user.sub, timestamp: Date.now() });
      } catch {
        return reply({ type: "auth:error", message: "Invalid token", timestamp: Date.now() });
      }
    }
    case "join":
      return refuse("Rooms are assigned automatically on auth");
    case "leave":
      return refuse("Room management is automatic");
    default:
      return refuse(`Unknown type: ${data?.type}`);
  }
}
