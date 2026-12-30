import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@restai/db";
import type { TenantContext } from "@restai/types";
import { createBranchSchema, idParamSchema, updateBranchSchema } from "@restai/validators";
import type { AppEnv } from "../types.js";
import { authMiddleware } from "../middleware/auth.js";
import { AppError } from "../middleware/error-handler.js";
import { requirePermission } from "../middleware/rbac.js";
import { tenantMiddleware } from "../middleware/tenant.js";
import { notFound, orNotFound, scopeOf, toColumns } from "../lib/branch-scope.js";
import { maskBranchList, maskBranchSecrets, mergeBranchSecrets } from "../lib/branch-secrets.js";

/*
 * Danh sách chi nhánh của quán. Ở đây KHÔNG cần đang chọn chi nhánh nào (khác các route khác),
 * nên lọc theo quán chứ không theo `x-branch-id`.
 *
 * ⚠️ `settings` của chi nhánh có khoá ký lệnh tiền: trả ra phải qua `maskBranch…`, ghi vào
 * phải qua `mergeBranchSecrets`.
 */

const table = schema.branches;

const branches = new Hono<AppEnv>();
branches.use("*", authMiddleware, tenantMiddleware);

const canRead = requirePermission("branch:read");
const idParam = zValidator("param", idParamSchema);

const inOrg = (scope: TenantContext) => eq(table.organization_id, scope.organizationId);
const ownBranch = (id: string, scope: TenantContext) => and(eq(table.id, id), inOrg(scope));

branches.get("/", canRead, async (c) => {
  const rows = await db.select().from(table).where(inOrg(scopeOf(c)));
  return c.json({ success: true, data: maskBranchList(rows) });
});

branches.post("/", requirePermission("branch:create"), zValidator("json", createBranchSchema), async (c) => {
  const { taxRate, ...body } = c.req.valid("json");
  const scope = scopeOf(c);

  // Đường dẫn chỉ cần khác nhau trong cùng một quán.
  const sameSlug = await db.$count(table, and(inOrg(scope), eq(table.slug, body.slug)));
  if (sameSlug > 0) throw new AppError("CONFLICT", "branch_slug_exists", 409);

  const [created] = await db
    .insert(table)
    .values({ ...body, tax_rate: taxRate, organization_id: scope.organizationId })
    .returning();
  return c.json({ success: true, data: maskBranchSecrets(created) }, 201);
});

branches.get("/:id", canRead, idParam, async (c) => {
  const [row] = await db.select().from(table).where(ownBranch(c.req.valid("param").id, scopeOf(c)));
  return c.json({ success: true, data: maskBranchSecrets(orNotFound(row, "branch_not_found")) });
});

branches.patch(
  "/:id",
  requirePermission("branch:update"),
  idParam,
  zValidator("json", updateBranchSchema),
  async (c) => {
    const body = c.req.valid("json");
    const own = ownBranch(c.req.valid("param").id, scopeOf(c));

    const changes = toColumns(body, {
      name: "name",
      slug: "slug",
      address: "address",
      phone: "phone",
      timezone: "timezone",
      currency: "currency",
      taxRate: "tax_rate",
    });
    if (body.settings !== undefined) {
      // Client không bao giờ nhận được khóa bí mật (đã che ở GET), nên nó gửi lên
      // chuỗi rỗng. Ghi thẳng là xoá sổ khóa MoMo/SePay chỉ vì ai đó sửa số điện
      // thoại chi nhánh — phải ghép lại với giá trị đang lưu.
      const [current] = await db.select({ settings: table.settings }).from(table).where(own);
      if (!current) throw notFound("branch_not_found");
      changes.settings = mergeBranchSecrets(body.settings, current.settings);
    }

    const [updated] = await db.update(table).set({ ...changes, updated_at: new Date() }).where(own).returning();
    return c.json({ success: true, data: maskBranchSecrets(orNotFound(updated, "branch_not_found")) });
  },
);

export { branches };
