/**
 * Quán giả cho bộ so sánh: đủ kiểu món, tùy chọn, công thức, 12 ngày đơn cũ.
 * Bịa hoàn toàn, KHÔNG phải số thật của quán. Chạy lại lần nào cũng ra y hệt (ngẫu nhiên có mầm).
 */
import { db, schema as s } from "@restai/db";

let mam = 20261227;
const nn = () => ((mam = (mam * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const chon = <T>(a: T[]) => a[Math.floor(nn() * a.length)]!;
const nguyen = (a: number, b: number) => a + Math.floor(nn() * (b - a + 1));
const d = (nghin: number) => Math.round(nghin * 1000 * 100); // nghìn đồng → xu
const NGAY = 86_400_000;

export async function dungQuanGia() {
  const [org] = await db.insert(s.organizations).values({ name: "Quán Giả", slug: "quan-gia", plan: "pro" }).returning();
  const o = { organization_id: org!.id };
  const mauCN = {
    ...o, address: "1 Đường Thử", phone: "0900000000", tax_rate: 800,
    settings: {
      inventory_enabled: true, print_mode: "combined", show_best_sellers: true,
      payment: { sepay: { enabled: true, bank_bin: "970436", bank_code: "VCB", account_number: "0000000000", account_name: "QUAN GIA" } },
      receipt: { header: "QUÁN GIẢ" },
    },
  };
  const [cn] = await db.insert(s.branches).values({ ...mauCN, name: "Chi nhánh Thử", slug: "thu" }).returning();
  const [cn2] = await db.insert(s.branches).values({ ...mauCN, name: "Chi nhánh Hai", slug: "hai" }).returning();
  const b = { ...o, branch_id: cn!.id };

  const nv: any[] = [];
  for (const [ten, role] of [["Chủ Thử", "org_admin"], ["Quản Lý Thử", "branch_manager"], ["Thu Ngân Thử", "cashier"], ["Phục Vụ Thử", "waiter"], ["Phục Vụ Nghỉ", "waiter"]] as const) {
    const [u] = await db.insert(s.users).values({ ...o, email: `${role}${nv.length}@so-sanh.test`, password_hash: "-", name: ten, role, is_active: ten !== "Phục Vụ Nghỉ" }).returning();
    await db.insert(s.userBranches).values({ user_id: u!.id, branch_id: cn!.id });
    nv.push(u);
  }
  const thuNgan = nv[2];

  const khu = await db.insert(s.spaces).values([{ ...b, name: "Tầng trệt", sort_order: 1 }, { ...b, name: "Lầu 1", floor_number: 2, sort_order: 2 }]).returning();
  const ban: any[] = [];
  for (let i = 1; i <= 14; i++) {
    const [t] = await db.insert(s.tables).values({ ...b, space_id: i === 14 ? null : khu[i > 8 ? 1 : 0]!.id, number: i, qr_code: `thu-ban-${i}`, status: i === 13 ? "maintenance" : "available", position_x: i * 40 }).returning();
    ban.push(t);
  }
  await db.insert(s.tables).values({ ...o, branch_id: cn2!.id, number: 1, qr_code: "hai-ban-1" });

  // ── Tùy chọn: đủ các kiểu quán đang dùng (bớt tiền, gõ số, shot trỏ hạt, bắt buộc, chọn nhiều)
  const nhom: Record<string, any> = {};
  const tc: Record<string, any> = {};
  const themNhom = async (ten: string, cfg: any, ds: any[]) => {
    const [g] = await db.insert(s.modifierGroups).values({ ...b, name: ten, sort_order: Object.keys(nhom).length, ...cfg }).returning();
    nhom[ten] = g;
    for (const [i, m] of ds.entries()) {
      const [r] = await db.insert(s.modifiers).values({ group_id: g!.id, sort_order: i, ...m }).returning();
      tc[`${ten}/${m.name}`] = r;
    }
  };
  await themNhom("Độ đậm", { is_required: true, min_selections: 1 }, [{ name: "Vừa", price: 0 }, { name: "Nhẹ", price: d(-2), shots: -1 }]);
  await themNhom("Đường", {}, [{ name: "Không đường" }, { name: "Ít đường" }, { name: "Đường", input_type: "number", unit: "g", min_value: "1", max_value: "40", default_value: "13" }]);
  await themNhom("Đá", {}, [{ name: "Ít đá" }, { name: "Không đá" }, { name: "Đá riêng", is_available: false }]);
  await themNhom("Sữa", {}, [{ name: "Ít sữa" }, { name: "Nhiều sữa", price: d(3) }]);
  await themNhom("Loại hạt", {}, [{ name: "Mix", price: d(4) }, { name: "Arabica Brazil", price: d(10) }, { name: "Arabica Cầu Đất", price: d(7) }]);
  await themNhom("Món thêm", { max_selections: 5 }, [
    { name: "Thêm 1 shot", price: d(5), shots: 1 },
    { name: "Thêm 1 shot Brazil", price: d(8), shots: 1, shot_bean_id: tc["Loại hạt/Arabica Brazil"].id },
    { name: "Thêm 1 shot Cầu Đất", price: d(7), shots: 1, shot_bean_id: tc["Loại hạt/Arabica Cầu Đất"].id },
    { name: "Trân châu", price: d(5) },
  ]);
  const CF = ["Độ đậm", "Đường", "Đá", "Loại hạt", "Món thêm"];

  // ── Thực đơn
  const mon: any[] = [];
  const thucDon: [string, [string, number, string[], any?][]][] = [
    ["Cà phê", [["Cà phê đá", 15, CF], ["Cà phê sữa đá", 18, [...CF, "Sữa"]], ["Bạc xỉu", 22, ["Đường", "Đá", "Sữa", "Món thêm"]], ["Espresso", 20, ["Độ đậm", "Loại hạt"]]]],
    ["Trà", [["Trà đào", 28, ["Đường", "Đá"]], ["Trà lài", 10, ["Đường", "Đá"]], ["Trà vải (hết)", 28, ["Đường"], { is_available: false }]]],
    ["Yaourt", [["Yaourt đá xay", 25, ["Đường"]], ["Yaourt dâu tây", 32, []]]],
    ["Hạt gói", [["Cà phê Toda 1 (500g)", 135, [], { unit: "Gói" }]]],
    ["Nhóm ẩn", [["Món cũ", 12.5, []]]],
  ];
  for (const [i, [tenDM, ds]] of thucDon.entries()) {
    const [dm] = await db.insert(s.menuCategories).values({ ...b, name: tenDM, sort_order: i, is_active: tenDM !== "Nhóm ẩn" }).returning();
    for (const [j, [ten, gia, g, them]] of ds.entries()) {
      const [m] = await db.insert(s.menuItems).values({ ...b, category_id: dm!.id, name: ten, price: d(gia), sort_order: j, unit: "Ly", ...them }).returning();
      if (g.length) await db.insert(s.menuItemModifierGroups).values(g.map((x) => ({ item_id: m!.id, group_id: nhom[x].id })));
      mon.push({ ...m, nhom: g });
    }
  }

  // ── Kho + công thức
  const [dmKho] = await db.insert(s.inventoryCategories).values({ ...b, name: "Nguyên liệu" }).returning();
  const kho: Record<string, any> = {};
  for (const [i, [ten, dv, ton, min, gia, them]] of ([
    ["Hạt Robusta", "g", 5000, 1000, 22, { pack_size: "1000", pack_label: "Túi 1kg", barcode: "8930000000017" }],
    ["Hạt Mix", "g", 800, 1000, 26, {}], ["Hạt Brazil", "g", 3000, 500, 45, {}], ["Hạt Cầu Đất", "g", 0, 500, 40, {}],
    ["Đường", "g", 9000, 500, 3, {}], ["Sữa đặc", "g", 3800, 760, 7, { pack_size: "380", pack_label: "Lon" }],
    ["Đá", "g", 0, 0, 0, { track_stock: false }], ["Ly nhựa", "cái", 300, 50, 60, {}], ["Hàng ngừng", "cái", 5, 0, 10, { is_active: false }],
  ] as [string, string, number, number, number, any][]).entries()) {
    const [r] = await db.insert(s.inventoryItems).values({ ...b, category_id: i === 7 ? null : dmKho!.id, name: ten, unit: dv, current_stock: String(ton), min_stock: String(min), cost_per_unit: gia * 100, internal_code: `TODA-${String(i + 1).padStart(4, "0")}`, ...them }).returning();
    kho[ten] = r;
  }
  for (const m of mon.filter((m) => m.nhom.includes("Loại hạt"))) {
    await db.insert(s.recipeIngredients).values([
      { menu_item_id: m.id, inventory_item_id: kho["Hạt Robusta"].id, quantity_used: "18" },
      { menu_item_id: m.id, inventory_item_id: kho["Ly nhựa"].id, quantity_used: "1" },
      { menu_item_id: m.id, inventory_item_id: kho["Đá"].id, quantity_used: "150.5" },
      ...(m.name.includes("sữa") ? [{ menu_item_id: m.id, inventory_item_id: kho["Sữa đặc"].id, quantity_used: "25" }] : []),
    ]);
  }
  await db.insert(s.modifierIngredients).values([
    { modifier_id: tc["Độ đậm/Nhẹ"].id, inventory_item_id: kho["Hạt Robusta"].id, quantity_delta: "-6" },
    { modifier_id: tc["Đường/Đường"].id, inventory_item_id: kho["Đường"].id, quantity_delta: "0", value_mode: "absolute" },
    { modifier_id: tc["Sữa/Nhiều sữa"].id, inventory_item_id: kho["Sữa đặc"].id, quantity_delta: "10" },
    { modifier_id: tc["Loại hạt/Mix"].id, inventory_item_id: kho["Hạt Mix"].id, quantity_delta: "0", replaces_item_id: kho["Hạt Robusta"].id },
    { modifier_id: tc["Loại hạt/Arabica Brazil"].id, inventory_item_id: kho["Hạt Brazil"].id, quantity_delta: "0", replaces_item_id: kho["Hạt Robusta"].id },
    { modifier_id: tc["Món thêm/Thêm 1 shot"].id, inventory_item_id: kho["Hạt Robusta"].id, quantity_delta: "9" },
    { modifier_id: tc["Món thêm/Thêm 1 shot Brazil"].id, inventory_item_id: kho["Hạt Brazil"].id, quantity_delta: "9" },
  ]);

  // ── 12 ngày đơn cũ và hôm nay, mỗi ngày một ca. Có giờ 6h sáng (dễ rơi sang hôm trước nếu
  // quên +7). Hôm nay thì rải từ đầu ngày tới lúc này, không thì biểu đồ theo giờ trống trơn.
  const homNay = Math.floor((Date.now() + 7 * 3_600_000) / NGAY) * NGAY - 7 * 3_600_000;
  const lucNay = Date.now();
  for (let n = 12; n >= 0; n--) {
    const mo = new Date(n ? homNay - n * NGAY + 5.5 * 3_600_000 : homNay);
    const [ca] = await db.insert(s.registerShifts).values({ ...b, status: "closed", opened_by: thuNgan.id, opened_at: mo, opening_cash: d(500), created_at: mo }).returning();
    let tienMat = 0, tong = 0, soDon = 0;
    for (let k = 1; k <= 14; k++) {
      const luc = n === 0 ? new Date(homNay + ((lucNay - homNay) * k) / 16) : new Date(mo.getTime() + 30 * 60_000 + k * 55 * 60_000 + nguyen(0, 900) * 1000);
      const loai = chon(["dine_in", "dine_in", "takeout"] as const);
      const huy = nn() < 0.07;
      let phien: any = null;
      if (loai === "dine_in") {
        [phien] = await db.insert(s.tableSessions).values({ ...b, table_id: chon(ban).id, customer_name: "POS Staff", token: "-", status: "completed", started_at: luc, ended_at: new Date(luc.getTime() + 40 * 60_000) }).returning();
      }
      const dong = Array.from({ length: nguyen(1, 3) }, () => {
        const m = chon(mon);
        const them = m.nhom.includes("Loại hạt") && nn() < 0.4 ? tc[chon(["Loại hạt/Mix", "Loại hạt/Arabica Brazil", "Độ đậm/Nhẹ"])] : null;
        const sl = nguyen(1, 3);
        return { m, them, sl, tien: (m.price + (them?.price ?? 0)) * sl };
      });
      const total = dong.reduce((x, y) => x + y.tien, 0);
      const tax = Math.round(total - total / 1.08);
      const [don] = await db.insert(s.orders).values({ ...b, table_session_id: phien?.id ?? null, order_number: String(k).padStart(2, "0"), register_shift_id: ca!.id, shift_seq: k, type: loai, status: huy ? "cancelled" : "completed", subtotal: total - tax, tax, total, notes: nn() < 0.1 ? "ít ngọt giúp em" : null, customer_name: nn() < 0.15 ? "Khách Giả" : null, inventory_deducted: !huy, created_by: chon(nv).id, created_at: luc, updated_at: luc }).returning();
      for (const x of dong) {
        const [oi] = await db.insert(s.orderItems).values({ order_id: don!.id, menu_item_id: x.m.id, name: x.m.name, unit_price: x.m.price, quantity: x.sl, total: x.tien, unit: x.m.unit, status: "served", created_by: thuNgan.id, created_at: luc }).returning();
        if (x.them) await db.insert(s.orderItemModifiers).values({ order_item_id: oi!.id, modifier_id: x.them.id, name: x.them.name, price: x.them.price });
      }
      await db.insert(s.orderPrints).values({ order_id: don!.id, kind: "kitchen", status: nn() < 0.1 ? "failed" : "ok", tickets_ok: 1, device_label: "Quầy", printed_at: luc });
      if (huy) continue;
      const cach = chon(["cash", "cash", "transfer", "card"] as const);
      await db.insert(s.payments).values({ ...b, order_id: don!.id, method: cach, amount: total, status: "completed", reference: cach === "transfer" ? `FT${nguyen(1e6, 9e6)}` : null, created_at: new Date(luc.getTime() + 60_000) });
      tong += total; soDon++;
      if (cach === "cash") tienMat += total;
    }
    const dong = n ? new Date(mo.getTime() + 16 * 3_600_000) : new Date(lucNay - 60_000);
    const { registerShifts: rs } = s;
    const { eq } = await import("drizzle-orm");
    await db.update(rs).set({ closed_by: thuNgan.id, closed_at: dong, order_seq: 14, cash_sales: tienMat, total_sales: tong, order_count: soDon, expected_cash: d(500) + tienMat, closing_cash: d(500) + tienMat - d(2), cash_difference: d(-2), updated_at: dong }).where(eq(rs.id, ca!.id));
  }
  for (const [i, k] of Object.values(kho).entries()) {
    await db.insert(s.inventoryMovements).values(["purchase", "consumption", "waste"].map((type, j) => ({ item_id: k.id, type: type as any, quantity: String(10 + i * 3 + j), unit_cost: type === "purchase" ? 500 : null, notes: "giả", created_by: nv[1].id, created_at: new Date(homNay - (j + 1) * NGAY + i * 60_000) })));
  }

  // ── Lịch sử POS cũ (trước 12 ngày trên)
  for (let n = 60; n >= 20; n--) {
    const ngay = new Date(homNay - n * NGAY + 12 * 3_600_000).toISOString().slice(0, 10);
    const ds = ["Cà phê đá", "Cà phê đá (nhẹ)", "Sữa chua", "Trà đào"].map((item_name, i) => ({ ...b, business_date: ngay, item_name, group_name: i === 3 ? "Trà" : "Cà phê", unit: "Ly", quantity: String(nguyen(3, 40)), revenue: d(nguyen(50, 600)), source: "legacy-pos" }));
    await db.insert(s.salesHistoryItems).values([...ds, { ...b, business_date: ngay, item_name: "Không đường", group_name: "Đường sữa", unit: null as any, quantity: "9", revenue: 0, source: "legacy-pos" }]);
    await db.insert(s.salesHistoryDaily).values({ ...b, business_date: ngay, revenue: ds.reduce((x, y) => x + y.revenue, 0), order_count: nguyen(30, 80), source: "legacy-pos" });
  }
}
