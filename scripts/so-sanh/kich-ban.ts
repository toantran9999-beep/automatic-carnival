/**
 * Loạt thao tác bắn vào CẢ HAI bản. Mỗi hàm nhận một `May` (máy bấm nối vào một bản) và tự
 * đọc id từ câu trả lời của chính bản đó, nên viết như đang dùng thật.
 *
 * Quy tắc: chọn món/bàn phải theo thứ tự cố định, đừng dùng Math.random; thao tác nào hỏng
 * cũng cứ gọi tiếp, vì câu báo lỗi cũng được đem ra so.
 */
export type Vai = "admin" | "quanly" | "thungan" | "phucvu" | "bep" | "khach_la" | "chu_he_thong" | "khach_qr" | "het_gio";
export interface May {
  chiNhanh: string;
  dulieu: DuLieu;
  goi(vai: Vai, method: string, path: string, body?: any, them?: { headers?: Record<string, string>; form?: FormData; /** Thân gửi nguyên văn, để thử JSON hỏng. */ tho?: string }): Promise<any>;
  /** Chờ việc chạy nền (trừ kho, đẩy tin cho quầy) xong. */
  nghi(ms?: number): Promise<void>;
  /** Chờ tới khi mọi đơn vừa đặt đều quá mốc "phiếu còn đang chạy ra" (45 giây). */
  choQuaMocIn(): Promise<void>;
}
export interface DuLieu {
  cacDuong: { method: string; path: string }[];
  matKhau: string;
  khoaCau: string;
  goiNganHang: string;
  emailTheoVai: Record<string, string>;
  /** Đơn có sẵn để đọc chi tiết và bấm lại. */
  donMau: string[];
  donBamLai: any[];
  banMau: string[];
}
const KHONG_CO = "00000000-0000-4000-8000-000000000000";
const ma = (n: number) => `5b5b5b5b-0000-4000-8000-00000000000${n}`;
/** Đồ của một chi nhánh khác, dựng sẵn trong cham.ts. */
export const LA = { chiNhanh: ma(1), dmMon: ma(2), mon: ma(3), nhom: ma(4), tuyChon: ma(5), dmKho: ma(6), kho: ma(7) };
const TIENG_ANH = { headers: { "accept-language": "en" } };
const ngayVN = (lui = 0) => new Date(Date.now() + 7 * 3_600_000 - lui * 86_400_000).toISOString().slice(0, 10);

/** Có đường trả thẳng danh sách, có đường gói trong `data.<tên>`. */
const danhSach = (r: any): any[] => (Array.isArray(r?.data) ? r.data : (Object.values(r?.data ?? {}).find(Array.isArray) as any[]) ?? []);

/** Bộ tùy chọn thứ `lan` cho một món: bắt buộc thì luôn có, còn lại xoay vòng. */
function chonTuyChon(nhom: any[], lan: number) {
  const ra: any[] = [];
  nhom.forEach((g, i) => {
    const ds = g.modifiers.filter((m: any) => m.is_available);
    if (!ds.length) return;
    const lay = g.max_selections > 1 && lan % 4 === 3 ? ds.slice(0, g.max_selections) : (lan + i) % 3 === 0 || g.is_required || g.min_selections > 0 ? [ds[(lan * 7 + i) % ds.length]] : [];
    for (const m of lay) {
      if (m.input_type === "number") {
        const min = Number(m.min_value ?? 1), max = Number(m.max_value ?? 20);
        ra.push({ modifierId: m.id, value: Math.min(max, min + (lan % 5)) });
      } else ra.push({ modifierId: m.id });
    }
  });
  return ra;
}

async function thucDon(m: May) {
  const mon = (await m.goi("thungan", "GET", "/api/menu/items"))?.data ?? [];
  const tc = (await m.goi("thungan", "GET", "/api/menu/item-modifier-groups"))?.data ?? {};
  return { ban: mon.filter((x: any) => x.is_available), het: mon.find((x: any) => !x.is_available), nhomCua: (id: string) => (tc[id] ?? tc.items?.[id] ?? []) as any[] };
}

async function docHet(m: May) {
  const [a, b30, xa] = [ngayVN(0), ngayVN(30), ngayVN(150)];
  for (const p of [
    "/health", "/api/branches", `/api/branches/${m.chiNhanh}`, "/api/menu/categories", "/api/menu/items", "/api/menu/best-sellers", "/api/menu/modifier-groups", "/api/menu/item-modifier-groups",
    "/api/tables", "/api/tables?layout=1", "/api/tables?withItems=1", "/api/tables/takeaway", "/api/tables/sessions", "/api/tables/sessions?status=completed", "/api/tables/sessions?status=pending", "/api/spaces",
    "/api/orders", "/api/orders?page=2&limit=50", "/api/orders?state=open", "/api/orders?type=takeout&limit=30", "/api/orders?print=unprinted", "/api/orders?print=ok&limit=5", "/api/orders?pay=unpaid", "/api/orders?pay=cash&limit=40", "/api/orders?pay=transfer", "/api/orders?q=1", "/api/orders?q=kh%C3%A1ch", `/api/orders?startDate=${b30}&endDate=${a}`, "/api/orders?status=cancelled", "/api/orders?limit=999", "/api/orders/unprinted",
    "/api/payments", `/api/payments?startDate=${b30}&endDate=${a}&limit=100`, "/api/payments?method=cash&page=2", "/api/payments?method=other", "/api/payments?q=FT", "/api/payments?status=refunded", "/api/payments/unpaid-orders", "/api/payments/bridge-status",
    "/api/inventory/alerts", "/api/inventory/recipes", "/api/inventory/items", "/api/inventory/movements", "/api/inventory/bean-lots", "/api/inventory/categories", `/api/inventory/report?startDate=${b30}&endDate=${a}`, "/api/inventory/report?startDate=hom-qua&endDate=1", "/api/inventory/items/lookup?code=TODA-0001", "/api/inventory/items/lookup?code=khong-co",
    "/api/staff", "/api/staff?includeInactive=true", "/api/staff/shifts", `/api/staff/shifts?startDate=${b30}&endDate=${a}`,
    "/api/settings/org", "/api/settings/branch", "/api/shifts/current", "/api/shifts/history", "/api/shifts/history?limit=100", "/api/shifts/history?limit=0", "/api/tts/voices", "/khong-co-duong-nay",
    "/api/reports/dashboard", "/api/reports/overview", "/api/reports/overview?allBranches=true", "/api/reports/top-items", "/api/reports/top-items?limit=5",
    ...["sales", "export", "top-items"].flatMap((k) => [[a, a], [ngayVN(1), ngayVN(1)], [ngayVN(6), a], [b30, a], [xa, a], [a, b30]].map(([s, e]) => `/api/reports/${k}?startDate=${s}&endDate=${e}`)),
    `/api/reports/sales?startDate=${b30}&endDate=${a}&allBranches=true`,
  ]) await m.goi("admin", "GET", p);
  // Cùng đường đó nhưng máy thu ngân, phục vụ: câu trả lời có thể khác admin.
  for (const p of ["/api/tables", "/api/tables/takeaway", "/api/orders", "/api/settings/branch", "/api/shifts/current", "/api/payments/unpaid-orders"])
    for (const v of ["thungan", "phucvu"] as Vai[]) await m.goi(v, "GET", p);
}

async function docSau(m: May) {
  for (const id of m.dulieu.donMau) {
    await m.goi("admin", "GET", `/api/orders/${id}`);
    await m.goi("thungan", "GET", `/api/payments/requests/by-order/${id}`);
  }
  for (const id of m.dulieu.banMau) {
    await m.goi("thungan", "GET", `/api/tables/${id}/history`);
    await m.goi("admin", "GET", `/api/tables/${id}/history?from=${ngayVN(20)}&to=${ngayVN(1)}`);
    await m.goi("thungan", "GET", `/api/tables/${id}/active-session`);
  }
  const { ban } = await thucDon(m);
  for (const x of ban) {
    await m.goi("admin", "GET", `/api/inventory/recipes/${x.id}`);
    await m.goi("thungan", "GET", `/api/menu/items/${x.id}/modifier-groups`);
  }
  for (const k of danhSach(await m.goi("admin", "GET", "/api/inventory/items"))) await m.goi("admin", "GET", `/api/inventory/movements?itemId=${k.id}`);
  for (const p of danhSach(await m.goi("admin", "GET", "/api/payments?limit=10"))) await m.goi("admin", "GET", `/api/payments/${p.id}`);
  for (const s of danhSach(await m.goi("thungan", "GET", "/api/tables/sessions?status=completed")).slice(0, 10)) await m.goi("thungan", "GET", `/api/tables/sessions/${s.id}`);
}

async function moCa(m: May) {
  if ((await m.goi("thungan", "GET", "/api/shifts/current"))?.data) await m.goi("thungan", "POST", "/api/shifts/close", { closingCash: 0 });
  const { ban } = await thucDon(m);
  await m.goi("thungan", "POST", "/api/orders", { type: "takeout", items: [{ menuItemId: ban[0]?.id, quantity: 1 }] }); // chưa mở ca
  await m.goi("admin", "POST", "/api/shifts/open", { openingCash: 0 });
  await m.goi("phucvu", "POST", "/api/shifts/open", { openingCash: 0 });
  await m.goi("thungan", "POST", "/api/shifts/open", { openingCash: 50_000_000, note: "ca thử" });
  await m.goi("thungan", "POST", "/api/shifts/open", { openingCash: 1 });
  await m.goi("phucvu", "GET", "/api/shifts/current");
}

/** Mọi món × nhiều bộ tùy chọn: chỗ dễ lệch tiền nhất. */
async function bangGia(m: May) {
  const { ban, het, nhomCua } = await thucDon(m);
  const soLan = Math.max(2, Math.min(10, Math.floor(400 / Math.max(1, ban.length))));
  for (const [i, x] of ban.entries())
    for (let lan = 0; lan < (nhomCua(x.id).length ? soLan : 1); lan++)
      await m.goi(lan % 2 ? "phucvu" : "thungan", "POST", "/api/orders", { type: "takeout", items: [{ menuItemId: x.id, quantity: 1 + ((i + lan) % 3), modifiers: chonTuyChon(nhomCua(x.id), lan) }] });
  const x = ban.find((y: any) => nhomCua(y.id).length) ?? ban[0];
  const tcCuaX = nhomCua(x.id).flatMap((g: any) => g.modifiers);
  const monTron = ban.find((y: any) => !nhomCua(y.id).length) ?? ban[1];
  const so = tcCuaX.find((t: any) => t.input_type === "number");
  for (const items of [
    [], [{ quantity: 1 }], [{ menuItemId: KHONG_CO, quantity: 1 }], [{ menuItemId: het?.id ?? KHONG_CO, quantity: 1 }], [{ menuItemId: x.id, quantity: 0 }], [{ menuItemId: x.id, quantity: 100 }],
    [{ menuItemId: x.id, quantity: 1 }], // thiếu tùy chọn bắt buộc
    [{ menuItemId: monTron.id, quantity: 1, modifiers: [{ modifierId: tcCuaX[1]?.id }] }], // tùy chọn của món khác
    [{ menuItemId: x.id, quantity: 1, modifiers: tcCuaX.slice(0, 2).map((t: any) => ({ modifierId: t.id })) }], // chọn quá số cho phép
    ...(so ? [undefined, 0, 9999, 12.5].map((value) => [{ menuItemId: x.id, quantity: 1, modifiers: [{ modifierId: so.id, value }] }]) : []),
    [{ customName: "Món khác", customPrice: 1_234_500, quantity: 3 }], [{ customName: "Món khác", quantity: 1 }], [{ customName: " ", customPrice: 1, quantity: 1 }],
    [{ menuItemId: x.id, quantity: 2, notes: "ít đá", modifiers: chonTuyChon(nhomCua(x.id), 1) }, { menuItemId: x.id, quantity: 1, modifiers: chonTuyChon(nhomCua(x.id), 2) }, { customName: "Bánh", customPrice: 500_000, quantity: 1 }],
  ]) await m.goi("thungan", "POST", "/api/orders", { type: "takeout", customerName: "Khách Thử", notes: "ghi chú cả đơn", items });
}

/** Bấm lại những đơn đã có trong dữ liệu gốc. */
async function bamLaiDonCu(m: May) {
  for (const d of m.dulieu.donBamLai) await m.goi("thungan", "POST", "/api/orders", d);
}

async function banAn(m: May) {
  const { ban, nhomCua } = await thucDon(m);
  const mon = (i: number, q = 1) => ({ menuItemId: ban[i % ban.length].id, quantity: q, modifiers: chonTuyChon(nhomCua(ban[i % ban.length].id), i) });
  const trong = danhSach(await m.goi("thungan", "GET", "/api/tables")).filter((t: any) => t.status === "available").sort((a: any, b: any) => a.number - b.number);
  const [A, B, C, D, E, F] = trong;
  const don = async (t: any, ...i: any[]) => (await m.goi("phucvu", "POST", "/api/orders", { type: "dine_in", tableId: t.id, items: i }))?.data;
  await m.goi("phucvu", "POST", "/api/orders", { type: "dine_in", items: [mon(0)] }); // quên chọn bàn
  await m.goi("phucvu", "POST", "/api/orders", { type: "dine_in", tableId: KHONG_CO, items: [mon(0)] });
  await m.goi("admin", "POST", "/api/orders", { type: "dine_in", tableId: A.id, items: [mon(0)] });
  const a1 = await don(A, mon(0, 3), mon(1));
  const a2 = await don(A, mon(2, 2));
  await don(B, mon(3));
  const c1 = await don(C, mon(4, 2), mon(5), { customName: "Bánh ngoài", customPrice: 1_500_000, quantity: 2 });
  await m.goi("thungan", "POST", `/api/orders/${a1?.id}/items`, { items: [mon(1, 2)] });
  await m.goi("thungan", "POST", `/api/orders/${KHONG_CO}/items`, { items: [mon(1)] });
  const phien = async (t: any) => (await m.goi("thungan", "GET", `/api/tables/${t.id}/active-session`))?.data?.session;
  const [pA, pB, pC] = [await phien(A), await phien(B), await phien(C)];
  await m.goi("thungan", "GET", "/api/tables?withItems=1");
  await m.goi("thungan", "GET", `/api/tables/sessions/${pA?.id}`);
  await m.goi("thungan", "POST", `/api/orders/session/${pA?.id}/reprint`, {});
  // chuyển, gộp, tách: đủ cả đường đúng lẫn đường sai
  await m.goi("thungan", "POST", `/api/tables/sessions/${pA?.id}/transfer`, { targetTableId: A.id });
  await m.goi("thungan", "POST", `/api/tables/sessions/${pA?.id}/transfer`, { targetTableId: B.id });
  await m.goi("admin", "POST", `/api/tables/sessions/${pA?.id}/transfer`, { targetTableId: D.id });
  await m.goi("phucvu", "POST", `/api/tables/sessions/${pA?.id}/transfer`, { targetTableId: D.id });
  await m.goi("thungan", "POST", "/api/tables/sessions/merge", { targetSessionId: pA?.id, sourceSessionIds: [pA?.id] });
  await m.goi("thungan", "POST", "/api/tables/sessions/merge", { targetSessionId: pA?.id, sourceSessionIds: [pB?.id] });
  await m.goi("thungan", "POST", "/api/tables/sessions/merge", { targetSessionId: pA?.id, sourceSessionIds: [pB?.id] }); // gộp lần hai
  const dong = a1?.items ?? [], dongC = c1?.items ?? [];
  await m.goi("thungan", "POST", `/api/tables/sessions/${pA?.id}/split`, { targetTableId: E.id, items: [{ orderItemId: dong[0]?.id, quantity: 99 }] });
  await m.goi("thungan", "POST", `/api/tables/sessions/${pA?.id}/split`, { targetTableId: E.id, items: [{ orderItemId: dong[0]?.id, quantity: 1 }, { orderItemId: a2?.items?.[0]?.id, quantity: 2 }] });
  await m.goi("thungan", "POST", `/api/tables/sessions/${pC?.id}/split`, { targetTableId: E.id, items: dongC.map((x: any) => ({ orderItemId: x.id, quantity: x.quantity })) });
  await m.goi("thungan", "POST", `/api/tables/sessions/${pC?.id}/split`, { targetTableId: B.id, items: [{ orderItemId: dongC[2]?.id, quantity: 1 }] });
  for (const t of [A, B, C, D, E]) await m.goi("thungan", "GET", `/api/tables/${t.id}/active-session`);
  await m.goi("thungan", "GET", "/api/tables");
  // Tính tiền cả bàn D: trả một phần rồi trả hết
  const pD = await phien(D);
  const no = danhSach(await m.goi("thungan", "GET", "/api/payments/unpaid-orders"));
  const donD = no.find((x) => x.table_session_id === pD?.id) ?? { id: a1?.id };
  await m.goi("phucvu", "POST", "/api/payments", { orderId: donD.id, method: "cash", amount: 1_000_000 });
  await m.goi("thungan", "POST", "/api/payments", { orderId: donD.id, method: "transfer", amount: 100_000_000, reference: "FT-thu" });
  await m.goi("thungan", "POST", "/api/payments", { orderId: donD.id, method: "cash", amount: 1_000_000 }); // trả lần nữa
  await m.nghi();
  await m.goi("thungan", "GET", `/api/tables/${D.id}/active-session`);
  // Hủy bàn E, kết thúc phiên C, mở phiên tay
  const [pE, pC2] = [await phien(E), await phien(C)];
  await m.goi("thungan", "PATCH", `/api/tables/sessions/${pE?.id}/void`, {});
  await m.goi("thungan", "PATCH", `/api/tables/sessions/${pE?.id}/void`, {});
  await m.goi("thungan", "PATCH", `/api/tables/sessions/${pC2?.id}/end`, {});
  await don(F, mon(6));
  const pF = await phien(F);
  await m.goi("thungan", "PATCH", `/api/tables/sessions/${pF?.id}/end`, {}); // bàn còn nợ mà bấm kết thúc
  await m.goi("thungan", "GET", `/api/tables/${F.id}/active-session`);
  const tay = await m.goi("thungan", "POST", "/api/tables/sessions", { tableId: A.id, customerName: "Khách Bàn", customerPhone: "0900000001" });
  await m.goi("thungan", "PATCH", `/api/tables/sessions/${tay?.data?.session?.id}/end`, {});
  for (const status of ["reserved", "occupied", "maintenance", "available"]) await m.goi("thungan", "PATCH", `/api/tables/${B.id}/status`, { status });
  for (const t of [A, D, E]) await m.goi("thungan", "GET", `/api/tables/${t.id}/history`);
}

async function tien(m: May) {
  const { ban, nhomCua } = await thucDon(m);
  let k = 0;
  const donMoi = async () => (await m.goi("thungan", "POST", "/api/orders", { type: "takeout", items: [{ menuItemId: ban[k % ban.length].id, quantity: 1 + (k % 2), modifiers: chonTuyChon(nhomCua(ban[k++ % ban.length].id), 1) }] }))?.data;
  for (const method of ["cash", "card", "transfer", "yape", "plin", "other"]) {
    const d = await donMoi();
    const r = await m.goi("thungan", "POST", "/api/payments", { orderId: d?.id, method, amount: d?.total, tip: method === "card" ? 200_000 : 0 });
    await m.goi("admin", "GET", `/api/payments/${r?.data?.id ?? r?.data?.[0]?.id ?? KHONG_CO}`);
  }
  const thua = await donMoi();
  await m.goi("thungan", "POST", "/api/payments", { orderId: thua?.id, method: "cash", amount: (thua?.total ?? 0) + 5_000_000 });
  const chia = await donMoi();
  await m.goi("thungan", "POST", "/api/payments", { orderId: chia?.id, method: "cash", amount: 100 });
  await m.goi("thungan", "POST", "/api/payments", { orderId: chia?.id, method: "card", amount: (chia?.total ?? 200) - 100 });
  await m.goi("thungan", "POST", "/api/payments", { orderId: chia?.id, method: "cash", amount: 0 });
  await m.goi("thungan", "POST", "/api/payments", { orderId: KHONG_CO, method: "cash", amount: 100 });

  // Chuyển khoản: xin mã QR, rồi giả tin báo ngân hàng
  const H = { "x-toda-branch": m.chiNhanh, "x-toda-bridge-key": m.dulieu.khoaCau };
  const tin = (text: string, h: any = H, pkg = m.dulieu.goiNganHang) => m.goi("khach_la", "POST", "/api/payments/webhooks/bank-push", { packageName: pkg, title: "Thông báo VCB", text }, { headers: h });
  const vnd = (xu: number) => Math.round(xu / 100).toLocaleString("en-US");
  await m.goi("khach_la", "POST", "/api/payments/webhooks/bridge-ping", { appVersion: "1.2", queueSize: 0, listenerOk: true }, { headers: H });
  await m.goi("khach_la", "POST", "/api/payments/webhooks/bridge-ping", {}, { headers: { ...H, "x-toda-bridge-key": "sai" } });
  await m.goi("thungan", "GET", "/api/payments/bridge-status");
  const qr = async () => {
    const d = await donMoi();
    const r = (await m.goi("thungan", "POST", "/api/payments/requests", { orderId: d?.id, amount: d?.total, provider: "sepay" }))?.data;
    const yc = r?.request ?? r;
    return { d, yc, ma: String(yc?.payment_code ?? yc?.paymentCode ?? "TODA-X-ABCDEF"), tien: Number(yc?.amount ?? d?.total ?? 0) };
  };
  const q1 = await qr();
  await m.goi("thungan", "GET", `/api/payments/requests/${q1.yc?.id ?? KHONG_CO}`);
  await tin(`SD TK 000 +${vnd(q1.tien)}VND luc 08:00. ND ${q1.ma}`, { ...H, "x-toda-bridge-key": "sai" });
  await tin(`SD TK 000 +${vnd(q1.tien)}VND luc 08:00. ND ${q1.ma}`, H, "vn.app.la");
  await tin(`SD TK 000 -${vnd(q1.tien)}VND luc 08:00. ND ${q1.ma}`);
  await tin(`SD TK 000 +${vnd(q1.tien)}VND luc 08:00. ND khong co ma`);
  await tin(`SD TK 000 +${vnd(q1.tien)}VND luc 08:01. ND ${q1.ma.replaceAll("-", " ")} chuyen tien`);
  await tin(`SD TK 000 +${vnd(q1.tien)}VND luc 08:01. ND ${q1.ma.replaceAll("-", " ")} chuyen tien`); // máy gửi lặp
  await m.nghi();
  await m.goi("thungan", "GET", `/api/payments/requests/${q1.yc?.id ?? KHONG_CO}`);
  await m.goi("thungan", "GET", `/api/payments/requests/by-order/${q1.d?.id}`);
  const q2 = await qr();
  await tin(`SD TK 000 +${vnd(q2.tien - 100_000)}VND luc 08:02. ND ${q2.ma.replaceAll("-", "")}`); // thiếu tiền
  await tin(`SD TK 000 +${vnd(q2.tien + 100_000)}VND luc 08:03. ND ${q2.ma.replaceAll("-", "")}`); // dư tiền
  await m.goi("thungan", "POST", "/api/payments/requests", { orderId: q2.d?.id }); // xin lại mã
  await m.goi("thungan", "POST", "/api/payments", { orderId: q2.d?.id, method: "transfer", amount: q2.d?.total });
  await m.goi("thungan", "POST", "/api/payments/requests", { orderId: q2.d?.id }); // đơn đã trả
  await m.goi("thungan", "POST", "/api/payments/requests", { orderId: (await donMoi())?.id, provider: "momo" });
  await m.goi("khach_la", "POST", "/api/payments/webhooks/momo", { orderId: "x", resultCode: 0 });
  await m.nghi();
}

async function inPhieu(m: May) {
  const { ban, nhomCua } = await thucDon(m);
  const d = (await m.goi("phucvu", "POST", "/api/orders", { type: "takeout", notes: "gấp", items: ban.slice(0, 3).map((x: any, i: number) => ({ menuItemId: x.id, quantity: i + 1, notes: i ? "riêng ly này" : undefined, modifiers: chonTuyChon(nhomCua(x.id), 3) })) }))?.data;
  await m.goi("thungan", "GET", "/api/orders/unprinted");
  const ack = (b: any) => m.goi("thungan", "POST", `/api/orders/${d?.id}/print-ack`, b);
  await ack({ status: "failed", ticketsTotal: 3, ticketsOk: 0, error: "hết giấy", deviceLabel: "Quầy" });
  await m.goi("thungan", "GET", "/api/orders/unprinted");
  await ack({ status: "ok", ticketsTotal: 3, ticketsOk: 3 });
  await ack({ status: "partial", ticketsTotal: 3, ticketsOk: 1 }); // không được đè lần tốt
  await ack({ status: "ok", kind: "receipt", ticketsOk: 1 });
  await ack({ status: "la" });
  await m.goi("thungan", "GET", "/api/orders/unprinted");
  await m.goi("thungan", "POST", `/api/orders/${d?.id}/reprint`, {});
  await m.goi("thungan", "POST", `/api/orders/${KHONG_CO}/reprint`, {});
  await m.goi("thungan", "POST", `/api/orders/${d?.id}/items`, { items: [{ menuItemId: ban[1].id, quantity: 2, modifiers: chonTuyChon(nhomCua(ban[1].id), 2) }] });
  await m.goi("admin", "GET", `/api/orders/${d?.id}`);
  for (const status of ["preparing", "ready", "pending", "served"]) await m.goi("bep", "PATCH", `/api/orders/${d?.id}/items/${d?.items?.[0]?.id}/status`, { status });
  for (const status of ["confirmed", "completed", "preparing", "ready", "served", "completed", "cancelled"]) await m.goi("thungan", "PATCH", `/api/orders/${d?.id}/status`, { status });
}

async function huyDon(m: May) {
  const { ban, nhomCua } = await thucDon(m);
  const donMoi = async (tra: boolean) => {
    const d = (await m.goi("thungan", "POST", "/api/orders", { type: "takeout", items: [{ menuItemId: ban[0].id, quantity: 2, modifiers: chonTuyChon(nhomCua(ban[0].id), 0) }] }))?.data;
    if (tra) await m.goi("thungan", "POST", "/api/payments", { orderId: d?.id, method: "cash", amount: d?.total });
    await m.nghi();
    return d;
  };
  const d1 = await donMoi(true), d2 = await donMoi(false), d3 = await donMoi(false);
  await m.goi("quanly", "PUT", "/api/settings/orders-gate", { code: "2468" });
  await m.goi("admin", "PUT", "/api/settings/orders-gate", { code: "12" });
  await m.goi("admin", "PUT", "/api/settings/orders-gate", { code: "2468" });
  await m.goi("thungan", "GET", "/api/orders");
  await m.goi("thungan", "POST", "/api/settings/orders-gate/verify", { code: "1111" });
  const ve = (await m.goi("thungan", "POST", "/api/settings/orders-gate/verify", { code: "2468" }))?.data;
  const h = { "x-orders-gate": String(ve?.token ?? ve?.ticket ?? "") };
  await m.goi("thungan", "GET", "/api/orders", undefined, { headers: h });
  await m.goi("phucvu", "GET", "/api/orders", undefined, { headers: h }); // vé của người khác
  await m.goi("thungan", "GET", `/api/orders/${d1?.id}`, undefined, { headers: h });
  await m.goi("thungan", "POST", `/api/orders/${d1?.id}/void`, { code: "sai", reason: "bấm lộn" });
  await m.goi("thungan", "POST", `/api/orders/${d1?.id}/void`, { code: "2468", reason: "x" });
  await m.goi("thungan", "POST", `/api/orders/${d1?.id}/void`, { code: "2468", reason: "bấm lộn món" });
  await m.goi("thungan", "POST", `/api/orders/${d1?.id}/void`, { code: "2468", reason: "hủy lần hai" });
  await m.goi("thungan", "PATCH", `/api/orders/${d2?.id}/status`, { status: "cancelled" });
  await m.goi("thungan", "PATCH", `/api/tables/takeaway/${d3?.id}/void`, {});
  await m.goi("thungan", "PATCH", `/api/tables/takeaway/${d3?.id}/void`, {});
  await m.nghi();
  for (const d of [d1, d2, d3]) await m.goi("admin", "GET", `/api/orders/${d?.id}`);
  await m.goi("admin", "PUT", "/api/settings/orders-gate", { code: "" });
}

async function kho(m: May) {
  const Q = "quanly" as const, P = "/api/inventory";
  const dm = (await m.goi(Q, "POST", `${P}/categories`, { name: "Danh mục thử" }))?.data;
  const tao = async (b: any) => (await m.goi(Q, "POST", `${P}/items`, b))?.data;
  const x = await tao({ name: "Siro thử", unit: "ml", currentStock: 1000.5, minStock: 200, costPerUnit: 1500, categoryId: dm?.id, packSize: 750, packLabel: "Chai", barcode: "8930001112223" });
  const y = await tao({ name: "Hạt thử", unit: "g" });
  await tao({ name: "Trùng mã", unit: "ml", barcode: "8930001112223" });
  await tao({ name: "", unit: "ml" });
  await tao({ name: "Danh mục lạ", unit: "ml", categoryId: KHONG_CO });
  await m.goi(Q, "GET", `${P}/items/lookup?code=8930001112223`);
  for (const b of [{ name: "Siro đổi tên", minStock: 5000 }, { barcode: null, packLabel: null, categoryId: null }, { trackStock: false }, { trackStock: true, isActive: true, packSize: 2.5 }, {}]) await m.goi(Q, "PATCH", `${P}/items/${x?.id}`, b);
  await m.goi(Q, "PATCH", `${P}/items/${KHONG_CO}`, { name: "x" });
  for (const [type, quantity] of [["purchase", 10.25], ["consumption", 3], ["waste", 1.125], ["adjustment", -7], ["adjustment", 2], ["issue", 5], ["purchase", -1], ["waste", 999_999], ["la", 1]] as const) await m.goi(Q, "POST", `${P}/movements`, { itemId: x?.id, type, quantity, unitCost: type === "purchase" ? 2000 : undefined, reference: "PN1", notes: "thử" });
  await m.goi(Q, "POST", `${P}/receipts`, { lines: [{ itemId: x?.id, quantity: 100, unitCost: 1700 }, { itemId: y?.id, quantity: 50.555 }], reference: "PN2", notes: "nhập" });
  await m.goi(Q, "POST", `${P}/receipts`, { lines: [{ itemId: x?.id, quantity: 1 }, { itemId: KHONG_CO, quantity: 1 }] }); // hỏng giữa chừng: không được ghi nửa vời
  for (const b of [{ type: "issue", reason: "pha", lines: [{ itemId: x?.id, quantity: 20 }] }, { type: "waste", reason: "bể", lines: [{ itemId: y?.id, quantity: 1 }, { itemId: x?.id, quantity: 2 }] }, { type: "adjustment", reason: "lệch", lines: [{ itemId: y?.id, quantity: -3.5 }] }, { type: "issue", reason: "", lines: [{ itemId: x?.id, quantity: 1 }] }, { type: "issue", reason: "âm", lines: [{ itemId: x?.id, quantity: -4 }] }]) await m.goi(Q, "POST", `${P}/issues`, b);
  await m.goi(Q, "POST", `${P}/stocktake`, { reason: "kiểm kê", lines: [{ itemId: x?.id, counted: 900 }, { itemId: y?.id, counted: 46.055 }] });
  await m.goi(Q, "POST", `${P}/stocktake`, { reason: "kiểm kê", lines: [{ itemId: x?.id, counted: 900 }, { itemId: x?.id, counted: 1 }] });
  await m.goi(Q, "GET", `${P}/movements?itemId=${x?.id}`);
  await m.goi(Q, "GET", `${P}/report?startDate=${ngayVN(0)}&endDate=${ngayVN(0)}`);
  // Công thức: đọc cái đang có, ghi lại y nguyên, đổi, rồi bán thử xem kho trừ đúng không
  const { ban, nhomCua } = await thucDon(m);
  const mon = ban.find((z: any) => nhomCua(z.id).length) ?? ban[0];
  const tc = nhomCua(mon.id).flatMap((g: any) => g.modifiers);
  await m.goi(Q, "GET", `${P}/recipes/${mon.id}`);
  const ghi = (b: any) => m.goi(Q, "POST", `${P}/recipes`, { menuItemId: mon.id, ...b });
  await ghi({ ingredients: [] });
  await ghi({ ingredients: [{ inventoryItemId: KHONG_CO, quantityUsed: 1 }] });
  await ghi({ ingredients: [{ inventoryItemId: x?.id, quantityUsed: 30.5 }, { inventoryItemId: y?.id, quantityUsed: 18 }], modifierIngredients: [{ modifierId: tc[1]?.id, inventoryItemId: y?.id, quantityDelta: -6 }, { modifierId: tc[0]?.id, inventoryItemId: x?.id, quantityDelta: 4.5 }] });
  await m.goi(Q, "GET", `${P}/recipes/${mon.id}`);
  for (let lan = 0; lan < 4; lan++) {
    const d = (await m.goi("thungan", "POST", "/api/orders", { type: "takeout", items: [{ menuItemId: mon.id, quantity: 2, modifiers: chonTuyChon(nhomCua(mon.id), lan) }] }))?.data;
    await m.goi("thungan", "POST", "/api/payments", { orderId: d?.id, method: "cash", amount: d?.total });
    await m.nghi();
  }
  await m.goi(Q, "GET", `${P}/movements?itemId=${y?.id}`);
  const lo = danhSach(await m.goi(Q, "GET", `${P}/bean-lots`));
  const l0 = lo[0];
  await m.goi(Q, "POST", `${P}/bean-lots`, { modifierId: l0?.modifier_id ?? l0?.modifierId ?? tc[0]?.id, inventoryItemId: y?.id, replacesItemId: l0?.replaces_item_id ?? l0?.replacesItemId ?? x?.id });
  await m.goi(Q, "POST", `${P}/bean-lots`, { modifierId: KHONG_CO, inventoryItemId: y?.id, replacesItemId: x?.id });
  await m.goi(Q, "GET", `${P}/bean-lots`);
  for (const id of [y?.id, (await tao({ name: "Xóa ngay", unit: "g" }))?.id, KHONG_CO]) await m.goi(Q, "DELETE", `${P}/items/${id}`);
  for (const p of ["items", "alerts", "recipes", "movements", "categories"]) await m.goi(Q, "GET", `${P}/${p}`);
}

/** Mã lạ, mã của chi nhánh khác, mã hỏng, thiếu trường, và câu báo lỗi tiếng Anh. */
async function khoTuChoi(m: May) {
  const Q = "quanly" as const, P = "/api/inventory";
  const { ban, nhomCua } = await thucDon(m);
  const mon = ban.find((z: any) => nhomCua(z.id).length) ?? ban[0];
  const tc = nhomCua(mon.id).flatMap((g: any) => g.modifiers);
  const x = (await m.goi(Q, "POST", `${P}/items`, { name: "Hàng thử từ chối", unit: "g", currentStock: 0, barcode: null }))?.data;
  for (const id of [KHONG_CO, LA.kho]) {
    await m.goi(Q, "PATCH", `${P}/items/${id}`, { name: "chiếm" });
    await m.goi(Q, "DELETE", `${P}/items/${id}`);
    await m.goi(Q, "GET", `${P}/movements?itemId=${id}`);
    await m.goi(Q, "POST", `${P}/movements`, { itemId: id, type: "purchase", quantity: 1 });
    await m.goi(Q, "POST", `${P}/receipts`, { lines: [{ itemId: x?.id, quantity: 1 }, { itemId: id, quantity: 1 }] });
    await m.goi(Q, "POST", `${P}/issues`, { type: "issue", reason: "x", lines: [{ itemId: id, quantity: 1 }] });
    await m.goi(Q, "POST", `${P}/stocktake`, { reason: "x", lines: [{ itemId: id, counted: 1 }] });
    await m.goi(Q, "POST", `${P}/recipes`, { menuItemId: mon.id, ingredients: [{ inventoryItemId: x?.id, quantityUsed: 1 }], modifierIngredients: [{ modifierId: tc[0]?.id, inventoryItemId: x?.id, quantityDelta: 1, replacesItemId: id }] });
    await m.goi(Q, "POST", `${P}/bean-lots`, { modifierId: tc[0]?.id, inventoryItemId: x?.id, replacesItemId: id });
  }
  for (const id of [KHONG_CO, LA.dmKho]) {
    await m.goi(Q, "PATCH", `${P}/items/${x?.id}`, { categoryId: id });
    await m.goi(Q, "POST", `${P}/items`, { name: "x", unit: "g", categoryId: id });
  }
  for (const id of [KHONG_CO, LA.mon]) {
    await m.goi(Q, "GET", `${P}/recipes/${id}`);
    await m.goi(Q, "POST", `${P}/recipes`, { menuItemId: id, ingredients: [{ inventoryItemId: x?.id, quantityUsed: 1 }] });
  }
  for (const id of [KHONG_CO, LA.tuyChon]) {
    await m.goi(Q, "POST", `${P}/recipes`, { menuItemId: mon.id, ingredients: [{ inventoryItemId: x?.id, quantityUsed: 1 }], modifierIngredients: [{ modifierId: id, inventoryItemId: x?.id, quantityDelta: 1 }] });
    await m.goi(Q, "POST", `${P}/bean-lots`, { modifierId: id, inventoryItemId: x?.id, replacesItemId: x?.id });
  }
  // Mã vạch: chi nhánh khác đang giữ thì chi nhánh này vẫn dùng được; trong chi nhánh thì không.
  await m.goi(Q, "GET", `${P}/items/lookup?code=8930009999999`);
  await m.goi(Q, "PATCH", `${P}/items/${x?.id}`, { barcode: "8930009999999" });
  const y = (await m.goi(Q, "POST", `${P}/items`, { name: "Hàng thử 2", unit: "g" }))?.data;
  await m.goi(Q, "PATCH", `${P}/items/${y?.id}`, { barcode: "8930009999999" });
  await m.goi(Q, "PATCH", `${P}/items/${x?.id}`, { barcode: "8930009999999", unit: "kg", costPerUnit: 77, packLabel: "Bao" });
  await m.goi(Q, "GET", `${P}/items/lookup?code=${encodeURIComponent(` ${String(x?.internal_code).toLowerCase()} `)}`);
  await m.goi(Q, "GET", `${P}/items/lookup?code=`);
  // Giá vốn bình quân: kho rỗng, kho đang có, có và không có giá, cùng một món hai dòng trong một phiếu.
  for (const lines of [[{ quantity: 10, unitCost: 333 }], [{ quantity: 7.333, unitCost: 1001 }], [{ quantity: 3 }], [{ quantity: 1, unitCost: 0 }, { quantity: 2.5, unitCost: 999 }], [{ quantity: 0 }]]) await m.goi(Q, "POST", `${P}/receipts`, { lines: lines.map((l) => ({ itemId: x?.id, ...l })) });
  await m.goi(Q, "POST", `${P}/issues`, { type: "adjustment", reason: "âm kho", lines: [{ itemId: x?.id, quantity: -500 }, { itemId: x?.id, quantity: 0 }] });
  await m.goi(Q, "POST", `${P}/receipts`, { lines: [{ itemId: x?.id, quantity: 5, unitCost: 1234 }] }); // tồn đang âm
  await m.goi(Q, "POST", `${P}/issues`, { type: "waste", reason: "0", lines: [{ itemId: x?.id, quantity: 0 }] });
  // Tùy chọn gõ số trừ đúng số gõ, đổi hạt, chọn đúng hạt nền.
  await m.goi(Q, "POST", `${P}/recipes`, { menuItemId: mon.id, ingredients: [{ inventoryItemId: x?.id, quantityUsed: 18 }], modifierIngredients: [{ modifierId: tc[0]?.id, inventoryItemId: y?.id, quantityDelta: 0, replacesItemId: x?.id }, { modifierId: tc[1]?.id, inventoryItemId: x?.id, quantityDelta: 0, valueMode: "absolute" }, { modifierId: tc[1]?.id, inventoryItemId: y?.id, quantityDelta: -20 }] });
  await m.goi(Q, "GET", `${P}/recipes/${mon.id}`);
  for (let lan = 0; lan < 3; lan++) {
    const d = (await m.goi("thungan", "POST", "/api/orders", { type: "takeout", items: [{ menuItemId: mon.id, quantity: 1, modifiers: chonTuyChon(nhomCua(mon.id), lan) }, { customName: "Nhập tay", customPrice: 100, quantity: 1 }] }))?.data;
    await m.goi("thungan", "POST", "/api/payments", { orderId: d?.id, method: "cash", amount: d?.total });
    await m.nghi();
  }
  await m.goi(Q, "POST", `${P}/bean-lots`, { modifierId: tc[0]?.id, inventoryItemId: y?.id, replacesItemId: x?.id });
  await m.goi(Q, "POST", `${P}/bean-lots`, { modifierId: tc[0]?.id, inventoryItemId: x?.id, replacesItemId: x?.id });
  await m.goi(Q, "GET", `${P}/recipes/${mon.id}`);
  await m.goi(Q, "GET", `${P}/report?startDate=${ngayVN(0)}&endDate=${ngayVN(3)}`);
  await m.goi(Q, "GET", `${P}/report?startDate=x&endDate=y`);
  await m.goi(Q, "POST", `${P}/categories`, { name: "" });
  await m.goi(Q, "PATCH", `${P}/items/khong-phai-ma`, { name: "x" });
  await m.goi(Q, "DELETE", `${P}/items/${KHONG_CO}`, undefined, TIENG_ANH);
  await m.goi(Q, "DELETE", `${P}/items/${x?.id}`, undefined, TIENG_ANH);
  await m.goi(Q, "GET", `${P}/items`, undefined, { headers: { "x-branch-id": "" } });
  await m.goi("admin", "GET", `${P}/items`, undefined, { headers: { "x-branch-id": LA.chiNhanh } });
  await m.goi("admin", "GET", `${P}/movements`, undefined, { headers: { "x-branch-id": LA.chiNhanh } });
  for (const p of ["items", "alerts", "movements", "bean-lots"]) await m.goi(Q, "GET", `${P}/${p}`);
}

async function thucDonTuChoi(m: May) {
  const Q = "quanly" as const, P = "/api/menu";
  const { ban } = await thucDon(m);
  const g = (await m.goi(Q, "POST", `${P}/modifier-groups`, { name: "Nhóm từ chối", sortOrder: 40 }))?.data;
  await m.goi(Q, "POST", `${P}/modifier-groups`, { name: "" });
  await m.goi(Q, "POST", `${P}/modifier-groups`, { name: "Tự xếp cuối" });
  const t = (await m.goi(Q, "POST", `${P}/modifiers`, { groupId: g?.id, name: "Đủ trường", price: 5, isAvailable: false, sortOrder: 7, inputType: "number", unit: " ml ", minValue: 0, maxValue: 0.125, defaultValue: 0 }))?.data;
  await m.goi(Q, "PATCH", `${P}/modifiers/${t?.id}`, { inputType: "choice", unit: null, minValue: null, maxValue: null, defaultValue: null, name: "Bỏ số" });
  await m.goi(Q, "PATCH", `${P}/modifiers/${t?.id}`, {});
  await m.goi(Q, "PATCH", `${P}/modifier-groups/${g?.id}`, { minSelections: 0, maxSelections: 3, isRequired: false });
  await m.goi(Q, "PATCH", `${P}/modifier-groups/${g?.id}`, {});
  const mon = ban[0].id;
  for (const [monX, nhomX, tcX, dmX] of [[KHONG_CO, KHONG_CO, KHONG_CO, KHONG_CO], [LA.mon, LA.nhom, LA.tuyChon, LA.dmMon]] as const) {
    await m.goi(Q, "PATCH", `${P}/items/${monX}`, { name: "chiếm" });
    await m.goi(Q, "DELETE", `${P}/items/${monX}`);
    await m.goi(Q, "GET", `${P}/items/${monX}/modifier-groups`);
    await m.goi(Q, "GET", `${P}/items?categoryId=${dmX}`);
    await m.goi(Q, "POST", `${P}/items`, { categoryId: dmX, name: "x", price: 1 });
    await m.goi(Q, "PATCH", `${P}/categories/${dmX}`, { name: "chiếm" });
    await m.goi(Q, "DELETE", `${P}/categories/${dmX}`);
    await m.goi(Q, "PATCH", `${P}/modifier-groups/${nhomX}`, { name: "chiếm" });
    await m.goi(Q, "DELETE", `${P}/modifier-groups/${nhomX}`);
    await m.goi(Q, "POST", `${P}/modifiers`, { groupId: nhomX, name: "x" });
    await m.goi(Q, "PATCH", `${P}/modifiers/${tcX}`, { name: "chiếm" });
    await m.goi(Q, "DELETE", `${P}/modifiers/${tcX}`);
    await m.goi(Q, "POST", `${P}/items/${mon}/modifier-groups`, { groupId: nhomX });
    await m.goi(Q, "POST", `${P}/items/${monX}/modifier-groups`, { groupId: g?.id });
    await m.goi(Q, "DELETE", `${P}/items/${mon}/modifier-groups/${nhomX}`);
    await m.goi(Q, "DELETE", `${P}/items/${monX}/modifier-groups/${g?.id}`);
  }
  await m.goi(Q, "DELETE", `${P}/items/${mon}/modifier-groups/${g?.id}`); // chưa gắn
  await m.goi(Q, "DELETE", `${P}/items/${mon}/modifier-groups/khong-phai-ma`);
  await m.goi(Q, "GET", `${P}/items?categoryId=khong-phai-ma`);
  await m.goi(Q, "DELETE", `${P}/modifiers/khong-phai-ma`);
  await m.goi(Q, "DELETE", `${P}/modifiers/${KHONG_CO}`, undefined, TIENG_ANH);
  await m.goi(Q, "DELETE", `${P}/modifiers/${t?.id}`, undefined, TIENG_ANH);
  await m.goi(Q, "DELETE", `${P}/modifier-groups/${g?.id}`, undefined, TIENG_ANH);
  await m.goi(Q, "DELETE", `${P}/categories/${ban[0].category_id}`); // nhóm đang có món đã bán
  for (const p of ["categories", "items", "modifier-groups", "item-modifier-groups"]) {
    await m.goi("admin", "GET", `${P}/${p}`, undefined, { headers: { "x-branch-id": LA.chiNhanh } });
    await m.goi(Q, "GET", `${P}/${p}`, undefined, { headers: { "x-branch-id": LA.chiNhanh } });
  }
}

async function suaThucDon(m: May) {
  const Q = "quanly" as const, P = "/api/menu";
  const { ban, nhomCua } = await thucDon(m);
  const dm = (await m.goi(Q, "POST", `${P}/categories`, { name: "Nhóm thử", description: "mô tả", sortOrder: 9 }))?.data;
  await m.goi(Q, "POST", `${P}/categories`, { name: "" });
  await m.goi(Q, "PATCH", `${P}/categories/${dm?.id}`, { name: "Nhóm thử 2", isActive: false });
  await m.goi(Q, "PATCH", `${P}/categories/${dm?.id}`, {});
  await m.goi(Q, "PATCH", `${P}/categories/${KHONG_CO}`, { name: "x" });
  const mon = (await m.goi(Q, "POST", `${P}/items`, { categoryId: dm?.id, name: "Món thử", price: 3_300_000, description: "ngon", unit: "Ly", preparationTimeMin: 5, imageUrl: "/uploads/x.webp" }))?.data;
  for (const b of [{ categoryId: KHONG_CO, name: "x", price: 1 }, { categoryId: dm?.id, name: "x", price: -1 }, { categoryId: dm?.id, name: "x", price: 1, imageUrl: "javascript:1" }]) await m.goi(Q, "POST", `${P}/items`, b);
  for (const b of [{ price: 3_400_000, name: "Món thử đổi" }, { isAvailable: false }, { isAvailable: true, sortOrder: 3 }, {}, { categoryId: KHONG_CO }]) await m.goi(Q, "PATCH", `${P}/items/${mon?.id}`, b);
  const g = (await m.goi(Q, "POST", `${P}/modifier-groups`, { name: "Nhóm chọn thử", minSelections: 1, maxSelections: 2, isRequired: true }))?.data;
  const t1 = (await m.goi(Q, "POST", `${P}/modifiers`, { groupId: g?.id, name: "Bớt tiền", price: -200_000 }))?.data;
  const t2 = (await m.goi(Q, "POST", `${P}/modifiers`, { groupId: g?.id, name: "Gõ số", inputType: "number", unit: "g", minValue: 5, maxValue: 25, defaultValue: 10 }))?.data;
  for (const b of [{ groupId: g?.id, name: "Số ngược", inputType: "number", minValue: 9, maxValue: 1 }, { groupId: KHONG_CO, name: "x" }, { groupId: g?.id, name: "" }]) await m.goi(Q, "POST", `${P}/modifiers`, b);
  await m.goi(Q, "PATCH", `${P}/modifiers/${t2?.id}`, { maxValue: 30, unit: "ml", price: 100_000 });
  await m.goi(Q, "PATCH", `${P}/modifiers/${t2?.id}`, { minValue: 99 });
  await m.goi(Q, "PATCH", `${P}/modifiers/${t1?.id}`, { sortOrder: 5, isAvailable: true });
  await m.goi(Q, "PATCH", `${P}/modifier-groups/${g?.id}`, { name: "Nhóm chọn đổi", sortOrder: 2 });
  await m.goi(Q, "POST", `${P}/items/${mon?.id}/modifier-groups`, { groupId: g?.id });
  await m.goi(Q, "POST", `${P}/items/${mon?.id}/modifier-groups`, { groupId: g?.id });
  await m.goi(Q, "POST", `${P}/items/${mon?.id}/modifier-groups`, { groupId: KHONG_CO });
  await m.goi(Q, "GET", `${P}/items/${mon?.id}/modifier-groups`);
  for (const modifiers of [[{ modifierId: t1?.id }], [{ modifierId: t1?.id }, { modifierId: t2?.id, value: 7.5 }], [{ modifierId: t2?.id, value: 31 }], []]) await m.goi("thungan", "POST", "/api/orders", { type: "takeout", items: [{ menuItemId: mon?.id, quantity: 2, modifiers }] });
  await m.goi(Q, "GET", `${P}/items?categoryId=${dm?.id}`);
  await m.goi(Q, "DELETE", `${P}/items/${mon?.id}/modifier-groups/${g?.id}`);
  await m.goi(Q, "DELETE", `${P}/items/${mon?.id}`); // đã có đơn
  const bo = (await m.goi(Q, "POST", `${P}/items`, { categoryId: dm?.id, name: "Bỏ", price: 100 }))?.data;
  await m.goi(Q, "DELETE", `${P}/items/${bo?.id}`);
  await m.goi(Q, "DELETE", `${P}/modifiers/${t1?.id}`);
  await m.goi(Q, "DELETE", `${P}/modifier-groups/${g?.id}`);
  await m.goi(Q, "DELETE", `${P}/categories/${dm?.id}`);
  await m.goi(Q, "DELETE", `${P}/categories/${KHONG_CO}`);
  await m.goi(Q, "DELETE", `${P}/categories/${(await m.goi(Q, "POST", `${P}/categories`, { name: "Rỗng" }))?.data?.id}`);
  await m.goi(Q, "PATCH", `${P}/items/${ban[0].id}`, { price: ban[0].price + 100_000 });
  await m.goi("thungan", "POST", "/api/orders", { type: "takeout", items: [{ menuItemId: ban[0].id, quantity: 1, modifiers: chonTuyChon(nhomCua(ban[0].id), 0) }] });
  for (const p of ["categories", "items", "modifier-groups", "item-modifier-groups", "best-sellers"]) await m.goi("thungan", "GET", `${P}/${p}`);
}

async function soDoBan(m: May) {
  const Q = "quanly" as const;
  const k = (await m.goi(Q, "POST", "/api/spaces", { name: "Sân thử", floorNumber: 1, sortOrder: 7 }))?.data;
  await m.goi(Q, "POST", "/api/spaces", { name: "Sân thử" });
  await m.goi(Q, "PATCH", `/api/spaces/${k?.id}`, { name: "Sân đổi", isActive: false });
  await m.goi(Q, "PATCH", `/api/spaces/${KHONG_CO}`, { name: "x" });
  const t = (await m.goi(Q, "POST", "/api/tables", { number: 901, capacity: 6, spaceId: k?.id }))?.data;
  await m.goi(Q, "POST", "/api/tables", { number: 901 });
  await m.goi(Q, "POST", "/api/tables", { number: 0 });
  await m.goi(Q, "PATCH", `/api/tables/${t?.id}`, { capacity: 8, spaceId: null });
  await m.goi(Q, "PATCH", `/api/tables/${t?.id}`, { spaceId: k?.id });
  await m.goi(Q, "PATCH", `/api/tables/${t?.id}/position`, { x: 120, y: 340 });
  await m.goi(Q, "PATCH", `/api/tables/${t?.id}/status`, { status: "reserved" });
  await m.goi(Q, "GET", `/api/tables?spaceId=${k?.id}`);
  await m.goi(Q, "DELETE", `/api/spaces/${k?.id}`);
  await m.goi(Q, "DELETE", `/api/tables/${t?.id}`);
  await m.goi(Q, "DELETE", `/api/tables/${t?.id}`);
  await m.goi(Q, "DELETE", `/api/tables/${m.dulieu.banMau[0]}`); // bàn đã có lịch sử
  await m.goi(Q, "DELETE", `/api/spaces/${k?.id}`);
  await m.goi(Q, "GET", "/api/spaces");
  await m.goi(Q, "GET", "/api/tables");
}

async function nhanVien(m: May) {
  const mk = m.dulieu.matKhau, cn = [m.chiNhanh];
  const dangNhap = (email: string, password: string) => m.goi("khach_la", "POST", "/api/auth/login", { email, password });
  const moi = (await m.goi("admin", "POST", "/api/staff", { email: "moi@so-sanh.test", password: mk, name: "Người Mới", role: "waiter", branchIds: cn }))?.data;
  await m.goi("admin", "POST", "/api/staff", { email: "moi@so-sanh.test", password: mk, name: "Trùng", role: "waiter", branchIds: cn });
  await m.goi("admin", "POST", "/api/staff", { email: "a@so-sanh.test", password: "ngan", name: "x", role: "waiter", branchIds: [] });
  await m.goi("admin", "POST", "/api/staff", { email: "b@so-sanh.test", password: mk, name: "Lạ", role: "waiter", branchIds: [KHONG_CO] });
  await m.goi("quanly", "POST", "/api/staff", { email: "c@so-sanh.test", password: mk, name: "Leo quyền", role: "org_admin", branchIds: cn });
  const v = (await dangNhap("moi@so-sanh.test", mk))?.data;
  await dangNhap("moi@so-sanh.test", mk + "x");
  await dangNhap("khong-co@so-sanh.test", mk);
  await dangNhap("khong phai email", mk);
  await m.goi("khach_la", "POST", "/api/auth/refresh", { refreshToken: v?.refreshToken });
  await m.goi("khach_la", "POST", "/api/auth/refresh", { refreshToken: v?.accessToken });
  await m.goi("khach_la", "POST", "/api/auth/refresh", {});
  await m.goi("khach_la", "GET", "/api/tables", undefined, { headers: { Authorization: `Bearer ${v?.accessToken}` } });
  for (const b of [{ name: "Tên Đổi", role: "cashier" }, { branchIds: [] }, { branchIds: cn }, { role: "org_admin" }, {}]) await m.goi("quanly", "PATCH", `/api/staff/${moi?.id}`, b);
  await m.goi("quanly", "PATCH", `/api/staff/${moi?.id}/password`, { password: mk + "2" });
  await m.goi("thungan", "PATCH", `/api/staff/${moi?.id}/password`, { password: mk + "3" });
  await dangNhap("moi@so-sanh.test", mk);
  await dangNhap("moi@so-sanh.test", mk + "2");
  await m.goi("admin", "PATCH", `/api/staff/${moi?.id}`, { isActive: false });
  await dangNhap("moi@so-sanh.test", mk + "2");
  await m.goi("khach_la", "POST", "/api/auth/refresh", { refreshToken: v?.refreshToken });
  await m.goi("admin", "PATCH", `/api/staff/${KHONG_CO}`, { name: "xx" });
  const ca = (await m.goi("quanly", "POST", "/api/staff/shifts", { notes: "vào ca" }))?.data;
  await m.goi("quanly", "POST", "/api/staff/shifts", {});
  await m.goi("quanly", "PATCH", `/api/staff/shifts/${ca?.id}`, {});
  await m.goi("quanly", "PATCH", `/api/staff/shifts/${ca?.id}`, {});
  await m.goi("admin", "GET", "/api/staff?includeInactive=true");
  await m.goi("admin", "GET", "/api/staff/shifts");
}

async function caiDat(m: May) {
  const goc = (await m.goi("admin", "GET", "/api/settings/branch"))?.data;
  await m.goi("admin", "PATCH", "/api/settings/org", { name: "Tên Quán Đổi", logoUrl: "/brand/mark.png" });
  await m.goi("quanly", "PATCH", "/api/settings/org", { name: "Không được" });
  for (const b of [{ name: "CN đổi", address: "2 Đường", taxRate: 1000 }, { printMode: "per_item", printDriver: "android_bridge" }, { inventoryEnabled: false }, { inventoryEnabled: true }, { hidePosNav: true, showBestSellers: false, bestSellersLimit: 5, bestSellersDays: 7, autoPrintReceiptOnPaid: false }, { receipt: { header: "ĐẦU PHIẾU", footer: "Cảm ơn" } }, { settings: goc?.settings ?? {} }, { taxRate: 10001 }, { bestSellersLimit: 1 }, {}]) await m.goi("quanly", "PATCH", "/api/settings/branch", b);
  await m.goi("thungan", "PATCH", "/api/settings/branch", { name: "Không được" });
  await m.goi("thungan", "GET", "/api/settings/branch");
  await m.goi("admin", "GET", "/api/menu/best-sellers");
  const cn = (await m.goi("admin", "POST", "/api/branches", { name: "Chi nhánh Mới", slug: "moi-mo", taxRate: 800 }))?.data;
  await m.goi("admin", "POST", "/api/branches", { name: "Trùng", slug: "moi-mo" });
  await m.goi("admin", "POST", "/api/branches", { name: "Sai", slug: "Có Dấu" });
  await m.goi("admin", "PATCH", `/api/branches/${cn?.id}`, { phone: "0911", settings: { payment: { momo: { enabled: true, secret_key: "bi-mat" }, bank_push: { enabled: true, secret: "bi-mat-2" } } } });
  await m.goi("admin", "PATCH", `/api/branches/${cn?.id}`, { settings: { payment: { momo: { enabled: false, secret_key: "" } } } }); // để trống = giữ khoá cũ
  await m.goi("admin", "GET", `/api/branches/${cn?.id}`);
  await m.goi("quanly", "GET", `/api/branches/${cn?.id}`);
  await m.goi("thungan", "GET", "/api/tables", undefined, { headers: { "x-branch-id": cn?.id ?? KHONG_CO } }); // chi nhánh không được vô
  await m.goi("admin", "GET", "/api/tables", undefined, { headers: { "x-branch-id": cn?.id ?? KHONG_CO } });
  await m.goi("admin", "GET", "/api/branches");
}

/** Chi nhánh và cài đặt: thiếu chi nhánh, mã lạ, từng ô một, câu tiếng Anh, khoá bí mật không được rơi. */
async function chiNhanhKy(m: May) {
  const khongCN = { headers: { "x-branch-id": "" } };
  const cnLa = { headers: { "x-branch-id": KHONG_CO } };
  // Đầy đủ mọi ô, tối thiểu, rồi từng kiểu sai.
  const day = { name: "Đủ Ô", slug: "du-o", address: "3 Đường", phone: "0922", timezone: "Asia/Bangkok", currency: "THB", taxRate: 0, settings: { print_mode: "per_item", payment: { sepay: { enabled: true, webhook_secret: "mat-a" }, momo: { enabled: true, secret_key: "mat-b" } } } };
  const a = (await m.goi("admin", "POST", "/api/branches", day))?.data;
  const b = (await m.goi("chu_he_thong", "POST", "/api/branches", { name: "Tối thiểu", slug: "toi-thieu" }))?.data;
  await m.goi("admin", "POST", "/api/branches", { ...day, name: "Trùng tiếng Anh" }, TIENG_ANH);
  await m.goi("quanly", "POST", "/api/branches", { name: "Leo quyền", slug: "leo" });
  for (const x of [{}, { name: "x", slug: "ok" }, { name: "Ok", slug: "A B" }, { name: "Ok", slug: "ok", currency: "VNDD" }, { name: "Ok", slug: "ok", taxRate: 1.5 }, { name: "Ok", slug: "ok", taxRate: -1 }, { name: "Ok", slug: "ok", phone: "0".repeat(21) }, { name: "Ok", slug: "ok", settings: "chu" }]) await m.goi("admin", "POST", "/api/branches", x);
  for (const x of [{ name: "Đổi Tên" }, { slug: "du-o-2" }, { address: "4 Đường" }, { phone: "0933" }, { timezone: "Asia/Ho_Chi_Minh" }, { currency: "VND" }, { taxRate: 500 }, { settings: { payment: { sepay: { webhook_secret: "mat-moi", webhook_secret_set: true }, momo: { secret_key: "" } } } }, { settings: {} }, {}, { slug: "toi-thieu" }, { taxRate: 10001 }]) await m.goi("admin", "PATCH", `/api/branches/${a?.id}`, x);
  await m.goi("quanly", "PATCH", `/api/branches/${b?.id}`, { phone: "0944" });
  await m.goi("thungan", "PATCH", `/api/branches/${b?.id}`, { phone: "0955" });
  for (const id of [KHONG_CO, "khong-phai-ma", LA.chiNhanh]) for (const h of [undefined, TIENG_ANH]) {
    await m.goi("admin", "GET", `/api/branches/${id}`, undefined, h);
    await m.goi("admin", "PATCH", `/api/branches/${id}`, { address: "5 Đường", settings: { la: 1 } }, h);
  }
  for (const v of ["chu_he_thong", "quanly", "thungan", "phucvu", "bep", "khach_qr"] as Vai[]) await m.goi(v, "GET", "/api/branches");
  await m.goi("admin", "GET", "/api/branches", undefined, khongCN);

  // Cài đặt của quán và của chi nhánh.
  for (const x of [{ name: "Chỉ Tên" }, { logoUrl: null }, { settings: { mau: "xanh" } }, { logoUrl: "javascript:1" }, { name: "x" }, {}]) await m.goi("admin", "PATCH", "/api/settings/org", x);
  for (const v of ["thungan", "khach_qr", "chu_he_thong"] as Vai[]) for (const p of ["org", "branch"]) await m.goi(v, "GET", `/api/settings/${p}`);
  for (const h of [khongCN, cnLa, { headers: { ...khongCN.headers, ...TIENG_ANH.headers } }, { headers: { ...cnLa.headers, ...TIENG_ANH.headers } }]) {
    await m.goi("admin", "GET", "/api/settings/branch", undefined, h);
    await m.goi("admin", "PATCH", "/api/settings/branch", { name: "Không đâu", hidePosNav: true, settings: { la: 1 } }, h);
    await m.goi("quanly", "GET", "/api/settings/branch", undefined, h);
  }
  await m.goi("admin", "GET", `/api/settings/branch?branchId=${a?.id}`, undefined, khongCN);
  await m.goi("quanly", "GET", `/api/settings/branch?branchId=${a?.id}`, undefined, khongCN);
  const taiA = { headers: { "x-branch-id": a?.id ?? KHONG_CO } };
  for (const x of [
    { name: "Tên Qua Cài Đặt" }, { address: "6 Đường" }, { phone: "0966" }, { taxRate: 0 }, { timezone: "UTC" }, { currency: "USD" },
    { inventoryEnabled: true }, { printMode: "combined" }, { printDriver: "rawbt_intent" }, { hidePosNav: false }, { showBestSellers: true }, { bestSellersLimit: 30 }, { bestSellersDays: 365 }, { autoPrintReceiptOnPaid: true }, { receipt: { header: "A" } },
    { settings: { rieng: 1, receipt: { header: "B" }, payment: { momo: { enabled: true, secret_key: "mat-c" } } }, hidePosNav: true, receipt: { header: "C" } }, // ghép hai nguồn cùng lúc
    { settings: { payment: { momo: { enabled: false } } }, printMode: "per_item" }, { settings: {} },
    { printMode: "la" }, { printDriver: "la" }, { bestSellersDays: 0 }, { bestSellersLimit: 31 }, { inventoryEnabled: "true" }, { settings: [] },
  ]) await m.goi("admin", "PATCH", "/api/settings/branch", x, taiA);
  await m.goi("admin", "GET", "/api/settings/branch", undefined, taiA);
}

/** Báo cáo: phạm vi một chi nhánh hay cả quán, thiếu ngày, ngày lạ, số lượng món muốn xem. */
async function baoCaoKy(m: May) {
  const [a, b] = [ngayVN(0), ngayVN(10)];
  const khoang = `startDate=${b}&endDate=${a}`;
  const DUONG = ["dashboard", "overview", `sales?${khoang}`, `export?${khoang}`, `top-items?${khoang}`];
  const cau = (p: string, q: string) => `/api/reports/${p}${p.includes("?") ? "&" : "?"}${q}`;
  for (const p of DUONG) {
    for (const h of [{ "x-branch-id": "" }, { "x-branch-id": "", "accept-language": "en" }, { "x-branch-id": KHONG_CO }, { "x-branch-id": LA.chiNhanh }]) for (const v of ["admin", "quanly"] as Vai[]) await m.goi(v, "GET", `/api/reports/${p}`, undefined, { headers: h as any });
    for (const v of ["chu_he_thong", "admin", "quanly"] as Vai[]) {
      await m.goi(v, "GET", cau(p, "allBranches=true"));
      await m.goi(v, "GET", cau(p, "allBranches=1"));
    }
    await m.goi("admin", "GET", cau(p, "allBranches=true"), undefined, { headers: { "x-branch-id": "" } });
    await m.goi("admin", "GET", cau(p, `branchId=${LA.chiNhanh}`), undefined, { headers: { "x-branch-id": "" } });
    await m.goi("admin", "GET", cau(p, "branchId=khong-phai-ma"));
    await m.goi("khach_qr", "GET", `/api/reports/${p}`);
  }
  for (const n of ["1", "3", "50", "51", "0", "-2", "abc", "2.9", ""]) await m.goi("admin", "GET", `/api/reports/top-items?${khoang}&limit=${n}`);
  for (const k of ["sales", "export", "top-items"]) for (const q of ["", `?startDate=${a}`, `?endDate=${a}`, "?startDate=&endDate=", "?startDate=hom-qua&endDate=hom-nay", `?startDate=${ngayVN(400)}&endDate=${a}`, "?startDate=2020-01-01&endDate=2020-01-31", "?startDate=2026-02-30&endDate=2026-03-01"]) await m.goi("admin", "GET", `/api/reports/${k}${q}`);
}

const ANH = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
async function linhTinh(m: May) {
  const anh = (type: string, loai?: string, bytes: Uint8Array = ANH) => {
    const f = new FormData();
    f.append("file", new File([bytes as any], "a", { type }));
    if (loai !== undefined) f.append("type", loai);
    return f;
  };
  const chuThayTep = new FormData();
  chuThayTep.append("file", "chỉ là chữ");
  const MB5 = 5 * 1024 * 1024;
  for (const form of [
    anh("image/png", "menu"), anh("image/png", "logo"), anh("image/png", "category"), anh("image/png"), anh("image/png", ""), anh("image/jpeg", "menu"), anh("image/webp", "menu"), anh("image/gif", "menu"), // tệp không khớp kiểu khai vẫn phải lưu được
    anh("image/png", "la"), anh("text/plain", "menu"), anh("image/svg+xml", "menu"), anh("", "menu"), new FormData(), chuThayTep,
    anh("image/gif", "menu", new Uint8Array(MB5)), anh("image/gif", "la", new Uint8Array(MB5 + 1)), anh("text/plain", "la", new Uint8Array(MB5 + 1)), anh("image/png", "menu", new Uint8Array(100)), // vừa khít 5MB, quá 1 byte, sai nhiều thứ một lúc, ảnh hỏng
  ]) await m.goi("quanly", "POST", "/api/uploads", undefined, { form });
  for (const form of [anh("image/png", "la"), anh("text/plain"), new FormData(), anh("image/gif", "menu", new Uint8Array(MB5 + 1))]) await m.goi("quanly", "POST", "/api/uploads", undefined, { form, ...TIENG_ANH });
  await m.goi("thungan", "POST", "/api/uploads", undefined, { form: anh("image/png", "menu") });
  await m.goi("khach_la", "POST", "/api/uploads", undefined, { form: anh("image/png", "menu") });
  await m.goi("admin", "POST", "/api/uploads", { file: "json" });
  await m.goi("quanly", "POST", "/api/ai-images/menu-item", { name: "Cà phê đá" });
  for (const text of ["", "x".repeat(2000), "<b>", "Bàn ba."]) await m.goi("thungan", "POST", "/api/tts/speak", { text, voice: "nam" });
  await m.goi("thungan", "POST", "/api/perf", { samples: [{ name: "mo-ban", ms: 12, longTasks: 0, longMs: 0 }] });
  await m.goi("thungan", "POST", "/api/perf", { samples: [] });
}

/** Lớp vỏ quanh mọi đường: trình duyệt hỏi trước (CORS), vé, chi nhánh, chặn bấm dồn, JSON hỏng. */
async function khung(m: May) {
  for (const Origin of ["http://web.so-sanh", "http://may-khac.so-sanh", "http://ke-la.test", ""]) {
    await m.goi("khach_la", "OPTIONS", "/api/orders", undefined, { headers: { Origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type,x-branch-id,x-orders-gate" } });
    await m.goi("admin", "GET", "/api/branches", undefined, { headers: { Origin } });
    await m.goi("khach_la", "GET", "/khong-co", undefined, { headers: { Origin } });
  }
  for (const [method, p] of [["GET", "/ws"], ["GET", "/ws/"], ["GET", "/ws?x=1"], ["POST", "/health"], ["HEAD", "/health"], ["DELETE", "/api/branches"], ["GET", "/api"], ["GET", "/api/branches/"]]) await m.goi("admin", method!, p!);
  for (const tho of ["{", "", "[]", "null", '"chu"', '{"name":']) {
    await m.goi("admin", "POST", "/api/branches", undefined, { tho });
    await m.goi("quanly", "PATCH", "/api/settings/branch", undefined, { tho, ...TIENG_ANH });
  }
  for (const Authorization of ["Bearer ", "Bearer sai", "bearer x", "Basic x"]) for (const h of [{}, TIENG_ANH.headers]) await m.goi("khach_la", "GET", "/api/branches", undefined, { headers: { Authorization, ...h } });
  await m.goi("het_gio", "GET", "/api/branches");
  await m.goi("khach_la", "GET", "/api/branches", undefined, TIENG_ANH);
  // Chi nhánh lấy từ dòng đầu, rồi tới đường dẫn; nhân viên không được sang chi nhánh khác.
  for (const v of ["thungan", "quanly", "admin", "chu_he_thong", "khach_qr"] as Vai[]) for (const [cn, q] of [["", ""], ["", m.chiNhanh], ["", LA.chiNhanh], [LA.chiNhanh, ""], [LA.chiNhanh, m.chiNhanh], [m.chiNhanh, LA.chiNhanh]]) for (const p of ["/api/spaces", "/api/menu/categories"])
    await m.goi(v, "GET", `${p}${q ? `?branchId=${q}` : ""}`, undefined, { headers: { "x-branch-id": cn! } });
  await m.goi("thungan", "GET", "/api/spaces", undefined, { headers: { "x-branch-id": LA.chiNhanh, ...TIENG_ANH.headers } });
  // Bấm dồn từ một địa chỉ: quá 600 lượt/phút thì chặn; đăng nhập 20 lượt; đếm theo địa chỉ CUỐI, địa chỉ đầu là tự khai.
  const tu = (ip: string, rieng = "") => ({ headers: { "x-forwarded-for": ip, ...(rieng ? { "x-real-ip": rieng } : {}) } });
  for (let i = 0; i < 603; i++) await m.goi("khach_la", "GET", "/health", undefined, tu(`${i % 250}.1.1.1, 9.9.9.1`));
  await m.goi("khach_la", "GET", "/health", undefined, tu("9.9.9.1, 9.9.9.2"));
  await m.goi("khach_la", "GET", "/health", undefined, tu(" 9.9.9.3 , , "));
  await m.goi("khach_la", "GET", "/health", undefined, tu("", "9.9.9.4"));
  for (let i = 0; i < 2; i++) await m.goi("khach_la", "GET", "/health", undefined, tu(""));
  for (let i = 0; i < 23; i++) await m.goi("khach_la", "POST", "/api/auth/refresh", {}, tu("9.9.9.5"));
  await m.goi("thungan", "GET", "/api/tts/voices", undefined, tu("9.9.9.6"));
  await m.goi("thungan", "POST", "/api/settings/orders-gate/verify", { code: "1111" }, tu("9.9.9.7"));
}

async function dongCa(m: May) {
  await m.goi("thungan", "GET", "/api/shifts/current");
  await m.goi("admin", "POST", "/api/shifts/close", { closingCash: 0 });
  await m.goi("thungan", "POST", "/api/shifts/close", { closingCash: -1 });
  await m.goi("thungan", "POST", "/api/shifts/close", { closingCash: 77_700_000, note: "đếm tay" });
  await m.goi("thungan", "POST", "/api/shifts/close", { closingCash: 0 });
  await m.goi("thungan", "GET", "/api/shifts/history?limit=3");
  await m.choQuaMocIn();
  // Đọc lại mọi báo cáo sau một ngày bán giả: chỗ này lộ hết sai số cộng dồn.
  await docHet(m);
}

/** Mọi đường × mọi vai × thân rỗng: bắt lỗi mở nhầm hoặc khóa nhầm quyền. */
async function quetQuyen(m: May) {
  for (const { method, path } of m.dulieu.cacDuong)
    for (const vai of ["khach_la", "bep", "phucvu", "thungan", "quanly", "admin"] as Vai[]) {
      const p = path.replace(/:[A-Za-z]+/g, KHONG_CO);
      await m.goi(vai, method, p, method === "GET" ? undefined : {});
    }
}

export const KICH_BAN: [string, (m: May) => Promise<void>][] = [
  ["Đọc mọi trang", docHet], ["Đọc chi tiết", docSau], ["Mở ca", moCa], ["Giá từng món", bangGia], ["Bấm lại đơn cũ", bamLaiDonCu],
  ["Bàn ăn", banAn], ["Tính tiền", tien], ["In phiếu", inPhieu], ["Hủy đơn", huyDon], ["Kho", kho], ["Kho, bị từ chối", khoTuChoi], ["Thực đơn", suaThucDon], ["Thực đơn, bị từ chối", thucDonTuChoi],
  ["Sơ đồ bàn", soDoBan], ["Nhân viên, đăng nhập", nhanVien], ["Cài đặt", caiDat], ["Chi nhánh, cài đặt, thử kỹ", chiNhanhKy], ["Ảnh, loa", linhTinh], ["Đóng ca, báo cáo", dongCa], ["Báo cáo, thử kỹ", baoCaoKy], ["Quyền từng vai", quetQuyen], ["Lớp vỏ máy chủ", khung],
];
