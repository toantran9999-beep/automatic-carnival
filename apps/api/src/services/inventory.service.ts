import { and, eq, sql } from "drizzle-orm";
import { db, schema, type DbOrTx } from "@restai/db";
import type { inventoryMovementTypes } from "@restai/validators";

/*
 * Lõi kho. Hai luật, mọi chỗ đụng tồn kho đều phải theo:
 *  1. Tồn chỉ đổi cùng lúc với một dòng phiếu (`inventory_movements`), trong cùng một
 *     transaction. Đổi tồn mà không có phiếu là sau này không ai lần ra vì sao lệch.
 *  2. Phiếu cộng hay trừ do `movementSign()` quyết định, không nơi nào tự đoán.
 */

export type MovementType = (typeof inventoryMovementTypes)[number];

/**
 * Dấu của một loại phiếu: +1 cộng vào kho, -1 trừ ra.
 *
 * ⚠️ `adjustment` trả +1 nhưng SỐ LƯỢNG được phép âm — kiểm kê phát hiện thiếu thì
 * ghi số âm. Trước đây hàm này ép `adjustment` luôn cộng, nên kiểm kê chỉ ghi được
 * chiều thừa: đếm thiếu 200g sữa mà bấm vào là kho lại TĂNG thêm 200g.
 */
export function movementSign(type: MovementType): 1 | -1 {
  return type === "purchase" || type === "adjustment" ? 1 : -1;
}

const stock = schema.inventoryItems.current_stock;
const cost = schema.inventoryItems.cost_per_unit;

/**
 * Tồn hiện tại cộng thêm một lượng (âm là bớt), tính ngay trong câu UPDATE để hai máy bấm
 * cùng lúc không đè mất của nhau.
 *
 * ⚠️ TUYỆT ĐỐI KHÔNG thêm `::text` vào cuối. Drizzle khai cột numeric là chuỗi nên rất dễ
 * tưởng phải ép về text, nhưng Postgres không tự ép text → numeric khi gán: API trả 500. Lỗi
 * này từng nằm sẵn trong code mà không ai thấy, tới lần đầu lưu phiếu nhập (07/08/2026) mới lộ.
 */
const stockPlus = (delta: number) => sql`(${stock}::numeric + ${delta})`;

/**
 * Giá vốn bình quân gia quyền sau khi nhập thêm: (tồn cũ × giá cũ + nhập × giá nhập) / tổng.
 * Đơn vị là XU. Tồn cũ ≤ 0 (kho mới dựng) thì lấy thẳng giá nhập, không thì chia cho 0.
 */
const averagedCost = (quantity: number, unitCost: number) => sql`CASE
  WHEN ${stock}::numeric > 0
  THEN round((${stock}::numeric * ${cost} + ${quantity}::numeric * ${unitCost}) / (${stock}::numeric + ${quantity}))::int
  ELSE ${unitCost}
END`;

export interface NewMovement {
  itemId: string;
  type: MovementType;
  quantity: number;
  reference?: string | null;
  notes?: string | null;
  createdBy?: string | null;
  /** Giá nhập (XU / đơn vị nền). Có giá thì giá vốn của mặt hàng được tính lại. */
  unitCost?: number | null;
}

/** Ghi một dòng phiếu và đổi tồn theo. Gọi TRONG transaction của bên gọi. */
export async function postMovement(tx: DbOrTx, m: NewMovement) {
  const [movement] = await tx
    .insert(schema.inventoryMovements)
    .values({
      item_id: m.itemId,
      type: m.type,
      quantity: String(m.quantity),
      reference: m.reference || null,
      notes: m.notes || null,
      created_by: m.createdBy || null,
      unit_cost: m.unitCost ?? null,
    })
    .returning();

  await tx
    .update(schema.inventoryItems)
    .set({
      current_stock: stockPlus(movementSign(m.type) * m.quantity),
      ...(m.unitCost != null && { cost_per_unit: averagedCost(m.quantity, m.unitCost) }),
    })
    .where(eq(schema.inventoryItems.id, m.itemId));

  return movement!;
}

/**
 * Cả phiếu nằm trong MỘT transaction: nhập 8 loại mà lỗi ở loại thứ 5, ghi được 4 dòng rồi
 * dừng thì tồn kho sai mà không ai biết sai chỗ nào.
 */
export function postMovements(movements: NewMovement[]) {
  return db.transaction(async (tx) => {
    const created = [];
    for (const m of movements) created.push(await postMovement(tx, m));
    return created;
  });
}

/**
 * Trừ kho cho một đơn vừa xong, theo công thức từng món và tùy chọn khách chọn, rồi đánh dấu
 * đơn đã trừ. Chi nhánh chưa bật kho thì không làm gì (và không đánh dấu).
 */
export async function deductForOrder(order: { orderId: string; orderNumber: string; branchId: string }): Promise<void> {
  const [branch] = await db
    .select({ settings: schema.branches.settings })
    .from(schema.branches)
    .where(eq(schema.branches.id, order.branchId));
  if (!(branch?.settings as { inventory_enabled?: boolean } | null)?.inventory_enabled) return;

  const lines = await db.select().from(schema.orderItems).where(eq(schema.orderItems.order_id, order.orderId));

  await db.transaction(async (tx) => {
    for (const line of lines) await deductLine(tx, line, order.orderNumber);
    await tx.update(schema.orders).set({ inventory_deducted: true }).where(eq(schema.orders.id, order.orderId));
  });
}

async function deductLine(tx: DbOrTx, line: typeof schema.orderItems.$inferSelect, orderNumber: string) {
  // Món nhập tay không gắn với thực đơn nên không có công thức.
  if (!line.menu_item_id) return;
  const recipe = await tx
    .select()
    .from(schema.recipeIngredients)
    .where(eq(schema.recipeIngredients.menu_item_id, line.menu_item_id));
  if (recipe.length === 0) return;

  const chosen = await tx
    .select({
      modifier_id: schema.orderItemModifiers.modifier_id,
      modifier_name: schema.orderItemModifiers.name,
      inventory_item_id: schema.modifierIngredients.inventory_item_id,
      quantity_delta: schema.modifierIngredients.quantity_delta,
      replaces_item_id: schema.modifierIngredients.replaces_item_id,
      value_mode: schema.modifierIngredients.value_mode,
      input_value: schema.orderItemModifiers.input_value,
    })
    .from(schema.orderItemModifiers)
    .innerJoin(
      schema.modifierIngredients,
      eq(schema.modifierIngredients.modifier_id, schema.orderItemModifiers.modifier_id),
    )
    .where(eq(schema.orderItemModifiers.order_item_id, line.id));

  const { amounts, modifierNames } = resolveIngredientAmounts(recipe, chosen);
  const options = modifierNames.length ? ` (${modifierNames.join(", ")})` : "";

  for (const [itemId, perUnit] of amounts) {
    // Tùy chọn có thể bớt sạch một nguyên liệu ("Không đường"). Ghi phiếu 0 hoặc âm là bịa.
    if (perUnit <= 0) continue;
    const used = perUnit * line.quantity;

    // Không dùng postMovement: hàng không theo dõi tồn (nước đá, nước lọc…) vẫn phải ghi phiếu
    // để báo cáo giá vốn đủ, nhưng tồn đứng yên. Không ai ghi phiếu nhập mấy thứ này, trừ mãi
    // chỉ ra số âm vô nghĩa che mất món âm thật.
    await tx
      .update(schema.inventoryItems)
      .set({ current_stock: stockPlus(-used) })
      .where(and(eq(schema.inventoryItems.id, itemId), eq(schema.inventoryItems.track_stock, true)));
    await tx.insert(schema.inventoryMovements).values({
      item_id: itemId,
      type: "consumption",
      quantity: String(used),
      reference: orderNumber,
      notes: `Tự trừ: ${line.name} x${line.quantity}${options}`,
    });
  }
}

/**
 * Gộp công thức nền với các tùy chọn khách chọn, ra lượng dùng cho MỘT phần.
 *
 * ⚠️ THỨ TỰ Ở ĐÂY LÀ BẮT BUỘC, làm sai là sai âm thầm:
 *
 *   1. Dựng bản đồ {nguyên liệu → lượng} từ công thức nền.
 *   2. Áp `replaces_item_id` TRƯỚC — đổi hạt: chuyển lượng sang nguyên liệu mới,
 *      giữ nguyên số.
 *   3. RỒI MỚI cộng `quantity_delta`, và đích của delta cũng phải đi qua bản đồ
 *      thay thế ở bước 2.
 *   4. CUỐI CÙNG là các dòng `value_mode = 'absolute'` — con số nhân viên gõ
 *      ("Đường 13g") ĐẶT ĐÈ lên kết quả, không cộng vào.
 *
 * Ca chứng minh vì sao: ly "Cà phê đá — Arabica + Nhẹ". Cả hai tùy chọn cùng đụng
 * vào bột. Cộng dồn thẳng sẽ ra `hạt nền −24g, Arabica +18g` — sai cả hai vế.
 * Đúng phải là `Arabica −12g`, hạt nền không đụng tới.
 *
 * Tách hàm riêng (không nhét trong transaction) để test được bằng số thuần.
 */
export function resolveIngredientAmounts(
  baseRecipe: { inventory_item_id: string; quantity_used: string }[],
  chosen: {
    modifier_id: string | null;
    modifier_name: string;
    inventory_item_id: string;
    quantity_delta: string;
    replaces_item_id: string | null;
    /** 'delta' (mặc định) | 'absolute' — xem bước 4. */
    value_mode?: string | null;
    /** Con số nhân viên gõ lúc bán, chỉ có với tùy chọn kiểu số. */
    input_value?: string | null;
  }[],
): { amounts: Map<string, number>; modifierNames: string[] } {
  // Bước 1 — công thức nền.
  const amounts = new Map<string, number>();
  for (const ing of baseRecipe) {
    amounts.set(
      ing.inventory_item_id,
      (amounts.get(ing.inventory_item_id) ?? 0) + parseFloat(ing.quantity_used),
    );
  }

  // `modifier_id` null = tùy chọn đã bị xoá khỏi thực đơn; dòng order_item_modifiers
  // chỉ còn tên đã chụp lại, không còn đường nào lần ra định lượng. Bỏ qua.
  const active = chosen.filter((m) => m.modifier_id);
  const modifierNames = [...new Set(active.map((m) => m.modifier_name))];

  // Bước 2 — thay nguyên liệu (đổi loại hạt).
  const substituted = new Map<string, string>();
  for (const mod of active) {
    if (!mod.replaces_item_id) continue;
    const from = mod.replaces_item_id;
    const to = mod.inventory_item_id;
    if (from === to) continue;

    const qty = amounts.get(from);
    if (qty === undefined) continue; // Món này không dùng nguyên liệu đó — không có gì để thay.

    amounts.delete(from);
    amounts.set(to, (amounts.get(to) ?? 0) + qty);
    substituted.set(from, to);
  }

  // Bước 3 — cộng/trừ, đích đi qua bản đồ thay thế ở bước 2.
  for (const mod of active) {
    if (mod.replaces_item_id) continue;
    if (mod.value_mode === "absolute") continue; // để bước 4 lo
    const target = substituted.get(mod.inventory_item_id) ?? mod.inventory_item_id;
    const delta = parseFloat(mod.quantity_delta);
    if (!Number.isFinite(delta)) continue;
    amounts.set(target, (amounts.get(target) ?? 0) + delta);
  }

  /*
   * Bước 4 — con số nhân viên gõ, ĐẶT ĐÈ.
   *
   * ⚠️ Phải là "đặt bằng" chứ không phải "cộng vào": đường nền 7g, nhân viên gõ
   * "13g" nghĩa là ly đó dùng 13g, không phải 7+13 = 20g. Đây là toàn bộ lý do
   * `modifier_ingredients.value_mode` tồn tại.
   *
   * ⚠️ Đích vẫn phải đi qua bản đồ thay thế ở bước 2 — ly "Arabica + tự nhập" mà
   * bỏ qua chỗ này là ghi vào bao hạt nền vốn đã được chuyển đi hết.
   *
   * Đặt CUỐI cùng nên nếu vì lý do gì mà một nguyên liệu vừa có delta vừa có
   * absolute thì absolute thắng — đúng, vì đó là số người pha thật sự dùng.
   */
  for (const mod of active) {
    if (mod.replaces_item_id) continue;
    if (mod.value_mode !== "absolute") continue;
    if (mod.input_value === null || mod.input_value === undefined) continue;
    const value = parseFloat(mod.input_value);
    if (!Number.isFinite(value)) continue;
    const target = substituted.get(mod.inventory_item_id) ?? mod.inventory_item_id;
    amounts.set(target, value);
  }

  return { amounts, modifierNames };
}
