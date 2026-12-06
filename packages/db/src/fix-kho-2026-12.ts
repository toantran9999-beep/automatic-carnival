/**
 * Dọn số liệu kho một lần — anh Toàn chốt 06/12/2026 (kế hoạch "liên kết POS ⇄ Kho ⇄ bot").
 *
 * Chạy:  docker compose run --rm migrate bun run src/fix-kho-2026-12.ts
 *        (SAU migration 0018 — cần cột track_stock)
 *
 * Idempotent: khớp theo TÊN + điều kiện chặn (vd unit='gói'), chạy lần 2 in "không đổi gì".
 *
 * 1. "Ống hút co đen": đơn vị gốc là GÓI 80 cái mà định lượng trừ 1/ly → mỗi ly trừ
 *    cả gói, tồn âm 21 nghìn gói. Đổi đơn vị gốc sang CÁI (gói = 80 cái). Định lượng
 *    giữ 1 (giờ nghĩa là 1 cái). Tồn, mức tối thiểu ×80; giá vốn ÷80; các phiếu
 *    nhập/kiểm kê cũ cũng đổi theo để báo cáo theo kỳ không lẫn hai đơn vị.
 *    Dòng tự trừ (consumption) cũ KHÔNG đổi — chúng đúng là "1" theo nghĩa mới.
 *
 * 2. "Gas Soda": định lượng trừ 160 VIÊN mỗi ly soda (chắc nhầm 160ml) và tùy chọn
 *    "Thêm soda" +160 viên. Gỡ cả ba liên kết + tắt theo dõi tồn. Dòng tự trừ cũ
 *    đưa về 0 (số gốc giữ trong ghi chú) — để nguyên thì giá vốn tháng 11 ra 167tr,
 *    cao hơn doanh thu 121tr.
 *    ⏳ CHỜ anh Toàn báo 1 viên gas pha được bao nhiêu ly rồi thêm lại định lượng
 *    (tab Định lượng trên POS) và bật lại "Theo dõi tồn kho".
 *    Chỉ gỡ liên kết món↔nguyên liệu; món, nhóm tùy chọn, GIÁ giữ nguyên.
 *
 * 3. Tắt theo dõi tồn (track_stock=false) — vẫn ghi tiêu hao để tính giá vốn:
 *    - "Nước đá", "Bình nước lọc": không ai ghi phiếu nhập.
 *    - Mọi mặt hàng tên bắt đầu "Hạt " : hạt rang chưa có luồng nhập kho; sau này
 *      "đóng gói xong → nhập kho qua bot" thì bật lại.
 */
import { db, schema } from "./index";
import { and, eq, inArray, like, sql } from "drizzle-orm";

const ONG_HUT = "Ống hút co đen";
const ONG_HUT_PACK = 80;
const GAS = "Gas Soda";
const KHONG_THEO_DOI = ["Nước đá", "Bình nước lọc"];

async function main() {
  let changed = 0;
  const log = (s: string) => {
    changed++;
    console.log("  ✔ " + s);
  };

  await db.transaction(async (tx) => {
    // ---- 1. Ống hút co đen: gói → cái -----------------------------------------
    const straws = await tx
      .select()
      .from(schema.inventoryItems)
      .where(and(eq(schema.inventoryItems.name, ONG_HUT), eq(schema.inventoryItems.unit, "gói")));
    for (const it of straws) {
      await tx
        .update(schema.inventoryItems)
        .set({
          unit: "cái",
          pack_size: String(ONG_HUT_PACK),
          pack_label: `gói ${ONG_HUT_PACK} cái`,
          current_stock: sql`${schema.inventoryItems.current_stock}::numeric * ${ONG_HUT_PACK}`,
          min_stock: sql`${schema.inventoryItems.min_stock}::numeric * ${ONG_HUT_PACK}`,
          cost_per_unit: Math.round(it.cost_per_unit / ONG_HUT_PACK),
        })
        .where(eq(schema.inventoryItems.id, it.id));
      const moved = await tx
        .update(schema.inventoryMovements)
        .set({
          quantity: sql`${schema.inventoryMovements.quantity}::numeric * ${ONG_HUT_PACK}`,
          unit_cost: sql`round(${schema.inventoryMovements.unit_cost}::numeric / ${ONG_HUT_PACK})::int`,
        })
        .where(
          and(
            eq(schema.inventoryMovements.item_id, it.id),
            inArray(schema.inventoryMovements.type, ["purchase", "adjustment", "waste", "issue"]),
            // Dòng hoàn kho do hủy đơn là trả lại đúng số đã tự trừ (đơn vị "1/ly") → giữ.
            sql`coalesce(${schema.inventoryMovements.notes}, '') NOT LIKE 'Hoàn kho:%'`,
          ),
        )
        .returning({ id: schema.inventoryMovements.id });
      log(`${ONG_HUT} (${it.branch_id.slice(0, 8)}): gói → cái ×${ONG_HUT_PACK}, đổi ${moved.length} phiếu cũ`);
    }

    // ---- 2. Gas Soda: gỡ định lượng 160 viên ---------------------------------
    const gas = await tx
      .select({ id: schema.inventoryItems.id })
      .from(schema.inventoryItems)
      .where(eq(schema.inventoryItems.name, GAS));
    const gasIds = gas.map((g) => g.id);
    if (gasIds.length) {
      const r1 = await tx
        .delete(schema.recipeIngredients)
        .where(inArray(schema.recipeIngredients.inventory_item_id, gasIds))
        .returning({ m: schema.recipeIngredients.menu_item_id });
      if (r1.length) log(`${GAS}: gỡ ${r1.length} dòng định lượng món`);
      const r2 = await tx
        .delete(schema.modifierIngredients)
        .where(inArray(schema.modifierIngredients.inventory_item_id, gasIds))
        .returning({ m: schema.modifierIngredients.modifier_id });
      if (r2.length) log(`${GAS}: gỡ ${r2.length} dòng định lượng tùy chọn`);

      // Dòng tự trừ cũ: 13.440 "viên" chỉ riêng tháng 11 → báo cáo giá vốn ra 130tr
      // (cao hơn cả doanh thu). Số đó SAI từ gốc nên đưa về 0, nhưng KHÔNG xoá dòng —
      // giữ số gốc trong ghi chú để vẫn truy lại được. Đã đánh dấu thì lần sau bỏ qua.
      const r3 = await tx
        .update(schema.inventoryMovements)
        .set({
          notes: sql`coalesce(${schema.inventoryMovements.notes}, '') || ' [06/12/2026: định lượng sai 160 viên/ly — gốc ' || ${schema.inventoryMovements.quantity}::text || ', đưa về 0]'`,
          quantity: "0",
        })
        .where(
          and(
            inArray(schema.inventoryMovements.item_id, gasIds),
            eq(schema.inventoryMovements.type, "consumption"),
            sql`${schema.inventoryMovements.quantity}::numeric <> 0`,
          ),
        )
        .returning({ id: schema.inventoryMovements.id });
      if (r3.length) log(`${GAS}: đưa ${r3.length} dòng tự trừ sai về 0 (giữ số gốc trong ghi chú)`);
      // Hoàn kho do hủy đơn cũng trả đúng cái số sai đó → về 0 theo.
      const r4 = await tx
        .update(schema.inventoryMovements)
        .set({
          notes: sql`${schema.inventoryMovements.notes} || ' [06/12/2026: gốc ' || ${schema.inventoryMovements.quantity}::text || ', đưa về 0]'`,
          quantity: "0",
        })
        .where(
          and(
            inArray(schema.inventoryMovements.item_id, gasIds),
            eq(schema.inventoryMovements.type, "adjustment"),
            like(schema.inventoryMovements.notes, "Hoàn kho:%"),
            sql`${schema.inventoryMovements.quantity}::numeric <> 0`,
          ),
        )
        .returning({ id: schema.inventoryMovements.id });
      if (r4.length) log(`${GAS}: đưa ${r4.length} dòng hoàn kho hủy đơn về 0`);
    }

    // ---- 3. Tắt theo dõi tồn -------------------------------------------------
    const off = await tx
      .update(schema.inventoryItems)
      .set({ track_stock: false })
      .where(
        and(
          eq(schema.inventoryItems.track_stock, true),
          sql`(${inArray(schema.inventoryItems.name, [...KHONG_THEO_DOI, GAS])} OR ${like(schema.inventoryItems.name, "Hạt %")})`,
        ),
      )
      .returning({ name: schema.inventoryItems.name });
    for (const o of off) log(`${o.name}: tắt theo dõi tồn`);
  });

  console.log(changed ? `\nXong: ${changed} thay đổi.` : "\nKhông đổi gì (đã chạy trước đó).");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
