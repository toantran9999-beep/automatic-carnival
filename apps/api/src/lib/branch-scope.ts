import type { Context } from "hono";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@restai/db";
import type { JwtPayload, TenantContext } from "@restai/types";
import type { AppEnv } from "../types.js";
import type { MessageKey } from "./i18n.js";
import { AppError } from "../middleware/error-handler.js";

/*
 * Mọi thứ trong quán đều thuộc MỘT chi nhánh, và mã (uuid) do máy khách gửi lên thì không
 * đáng tin: phải kiểm mã đó có thuộc chi nhánh đang thao tác không trước khi đọc hay ghi.
 * Gom cách kiểm vào đây để không route nào phải tự viết lại (viết lại là có ngày quên).
 */

/** Bảng có cột chi nhánh. */
export type BranchTable = PgTable & { id: PgColumn; branch_id: PgColumn; organization_id: PgColumn };

export const scopeOf = (c: Context<AppEnv>): TenantContext => c.get("tenant");
export const staffIdOf = (c: Context<AppEnv>): string => (c.get("user") as JwtPayload).sub;

/** Điều kiện "dòng này thuộc chi nhánh đang thao tác". */
export const inBranch = (table: BranchTable, scope: TenantContext) =>
  and(eq(table.branch_id, scope.branchId), eq(table.organization_id, scope.organizationId))!;

/** Điều kiện "đúng dòng này, và nó thuộc chi nhánh đang thao tác". */
export const ownRow = (table: BranchTable, id: string, scope: TenantContext) =>
  and(eq(table.id, id), inBranch(table, scope))!;

/** Lỗi 404 với câu báo có sẵn trong i18n (error-handler tự dịch theo ngôn ngữ máy khách). */
export const notFound = (message: MessageKey) => new AppError("NOT_FOUND", message, 404);
/** Lỗi 400: dữ liệu gửi lên không dùng được. `message` là khoá i18n hoặc câu viết thẳng. */
export const badRequest = (message: string) => new AppError("BAD_REQUEST", message, 400);

/** Trả lại chính nó nếu có, không thì báo 404. */
export function orNotFound<T>(row: T | undefined, message: MessageKey): T {
  if (row === undefined) throw notFound(message);
  return row;
}

/** Tất cả mã đều thuộc chi nhánh này? Mã trùng nhau tính một lần. */
export async function allInBranch(table: BranchTable, ids: string[], scope: TenantContext): Promise<boolean> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return true;
  const found = await db
    .select({ id: table.id })
    .from(table as PgTable)
    .where(and(inArray(table.id, wanted), inBranch(table, scope)));
  return found.length === wanted.length;
}

/** Như trên, nhưng thiếu một mã là báo 404 luôn. */
export async function requireInBranch(table: BranchTable, ids: string[], scope: TenantContext, message: MessageKey) {
  if (!(await allInBranch(table, ids, scope))) throw notFound(message);
}

/**
 * Đổi thân yêu cầu (camelCase) sang cột DB, CHỈ lấy trường có gửi. Trường không gửi thì vắng
 * mặt hẳn: lúc tạo cột tự lấy mặc định, lúc sửa cột giữ nguyên.
 *
 * ⚠️ Thêm trường mới mà quên khai vào bảng cột là lưu vẫn báo thành công nhưng không đổi gì.
 */
export function toColumns<B extends object>(
  body: B,
  columns: { [K in keyof B]?: string | [column: string, convert: (value: any) => unknown] },
): Record<string, any> {
  const out: Record<string, unknown> = {};
  for (const [field, target] of Object.entries(columns) as [keyof B, string | [string, (v: any) => unknown]][]) {
    const value = body[field];
    if (value === undefined) continue;
    if (typeof target === "string") out[target] = value;
    else out[target[0]] = target[1](value);
  }
  return out;
}

/** Cột `numeric` của Postgres nhận chuỗi. `null` giữ nguyên là null. */
export const toNumeric = (value: number | null) => (value === null ? null : String(value));
/** Chuỗi rỗng nghĩa là "bỏ trống". */
export const emptyToNull = (value: string | null) => value || null;
