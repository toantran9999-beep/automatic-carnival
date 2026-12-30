import type { CustomerJwtPayload, JwtPayload, TenantContext } from "@restai/types";

/** Thứ các middleware gắn vào mỗi yêu cầu: người gọi (auth.ts) và phạm vi quán/chi nhánh (tenant.ts). */
export type AppEnv = {
  Variables: { user: JwtPayload | CustomerJwtPayload; tenant: TenantContext };
};
