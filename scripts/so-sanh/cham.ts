/**
 * Người chấm. Chạy TRONG docker (xem chay.sh):
 *   bun so-sanh/cham.ts dung [gia|that]   dựng kho mẫu rồi nhân thành hai kho giống hệt
 *   bun so-sanh/cham.ts cham              bắn cùng loạt thao tác vào hai bản, so, ghi báo cáo
 */
// Máy trong docker cài gói tách riêng từng nhánh, api không có sẵn "postgres" nên lấy bên packages/db.
import postgres from "/app/packages/db/node_modules/postgres";
import Redis from "ioredis";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { sign } from "hono/jwt";
import { hash } from "@node-rs/argon2";
import { ChuanHoa, soLech, xepLai } from "./chuan-hoa";
import { KICH_BAN, LA, type DuLieu, type May, type Vai } from "./kich-ban";

const PG = process.env.PG!;
const mo = (kho: string) => postgres(`${PG}/${kho}`, { max: 4, onnotice: () => {} });
const MAT_KHAU = "thu-nghiem-123";
const KHOA_CAU = "khoa-cau-thu-nghiem";
const VAI_TRO: Record<string, string> = { admin: "org_admin", quanly: "branch_manager", thungan: "cashier", phucvu: "waiter", bep: "kitchen" };
const EMAIL = (vai: string) => `ss-${vai}@so-sanh.test`;
const KHONG_CO = "00000000-0000-4000-8000-000000000000";
const bam = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 12);

// ───────────────────────── Dựng kho ─────────────────────────
async function dung(loai: string) {
  const { migrate } = await import("/app/packages/db/node_modules/drizzle-orm/postgres-js/migrator" as string);
  const { drizzle } = await import("/app/packages/db/node_modules/drizzle-orm/postgres-js" as string);
  // Nối riêng cho migrate: drizzle đổi cách gửi jsonb trên đường nối nó nhận.
  const m0 = mo("mau");
  await migrate(drizzle(m0), { migrationsFolder: "/app/packages/db/drizzle" });
  await m0.end();
  const mau = mo("mau");
  if (loai === "gia") {
    const { dungQuanGia } = await import("./du-lieu-gia");
    await dungQuanGia();
  }
  // Làm sạch: khoá cổng tiền, mật khẩu, phiên đăng nhập, tên và số điện thoại khách, tên nhân
  // viên đều bị xoá hoặc thay TRƯỚC khi máy chủ thử nghiệm đọc tới.
  const h = await hash(MAT_KHAU);
  const [cn] = await mau`select b.id, b.organization_id from branches b left join orders o on o.branch_id=b.id group by b.id order by count(o.id) desc, b.id limit 1`;
  await mau`delete from refresh_tokens`;
  await mau`update users set password_hash=${h}, name='NV '||left(md5(name),6), email=left(md5(email),10)||'@so-sanh.test'`;
  await mau`update table_sessions set token='-', customer_phone=null, customer_name=case when customer_name='POS Staff' then customer_name else 'Khách '||left(md5(customer_name),6) end`;
  await mau`update orders set customer_name='Khách '||left(md5(customer_name),6), notes=regexp_replace(notes,'[0-9][0-9 .]{7,}[0-9]','[số]','g') where customer_name is not null or notes is not null`;
  await mau`update order_items set notes=regexp_replace(notes,'[0-9][0-9 .]{7,}[0-9]','[số]','g') where notes is not null`;
  await mau`update payments set reference='FT'||left(md5(reference),10) where reference is not null`;
  await mau`delete from customers where not exists (select 1 from orders where customer_id=customers.id)`;
  await mau`update customers set name='Khách '||left(md5(name),6), phone=null, email=null`;
  await mau`update payment_requests set provider_payload=null`;
  await mau`update payment_webhook_events set payload=null, content=null`;
  await mau`update branches set settings = settings #- '{payment,momo}' #- '{payment,sepay,webhook_secret}' #- '{orders_gate}' #- '{payment,bank_push}'`;
  await mau`update branches set settings = jsonb_set(jsonb_set(settings, '{payment}', coalesce(settings->'payment','{}'::jsonb)), '{payment,bank_push}', ${mau.json({ enabled: true, secret: KHOA_CAU, package_names: ["com.VCB"] })}) where id=${cn!.id}`;
  for (const [vai, role] of Object.entries(VAI_TRO)) {
    const [u] = await mau`insert into users (organization_id,email,password_hash,name,role) values (${cn!.organization_id},${EMAIL(vai)},${h},${"Máy thử " + vai},${role}) returning id`;
    await mau`insert into user_branches (user_id,branch_id) values (${u!.id},${cn!.id})`;
  }
  // Mã dòng mới tăng dần theo thứ tự ghi, thay vì ngẫu nhiên: hai kho ra cùng mã, cùng thứ tự.
  await mau.unsafe(`do $do$ declare c record; n int := 0; begin
    for c in select table_name, column_name from information_schema.columns where table_schema='public' and column_default like 'gen_random_uuid%' order by 1 loop
      n := n + 1;
      execute format('create sequence ss_%s', c.table_name);
      execute format($f$alter table %I alter column %I set default ('5a5a5a5a-%s-4000-8000-' || lpad(to_hex(nextval('ss_%s')), 12, '0'))::uuid$f$, c.table_name, c.column_name, lpad(to_hex(n), 4, '0'), c.table_name);
    end loop; end $do$`);
  await tachGio(mau);
  await mau.unsafe("vacuum analyze");
  const [dem] = await mau`select (select count(*) from orders) don, (select count(*) from menu_items) mon, (select count(*) from payments) tien`;
  await mau.end();
  await nhanDoi();
  console.log(`Kho mẫu (${loai}): ${dem!.don} đơn, ${dem!.mon} món, ${dem!.tien} lần tính tiền`);
  process.exit(0);
}

/**
 * Các dòng ghi chung một lượt có created_at y hệt nhau, mà máy chủ xếp theo created_at, nên
 * thứ tự của chúng tuỳ chỗ nằm trên đĩa: hai kho giống nhau vẫn ra khác. Ở kho THỬ, mỗi dòng
 * được lệch thêm vài phần triệu giây theo đúng thứ tự ghi. Bản mới ghi khác thứ tự thì vẫn lộ.
 * Chạy lại nhiều lần không sao.
 */
async function tachGio(mau: ReturnType<typeof mo>) {
  await mau.unsafe(`create or replace function ss_tach_gio() returns trigger language plpgsql as $f$ begin
    new.created_at := new.created_at + nextval('ss_gio_' || tg_table_name) * interval '1 microsecond'; return new; end $f$`);
  await mau.unsafe(`do $do$ declare c record; begin
    for c in select table_name from information_schema.columns where table_schema='public' and column_name='created_at' order by 1 loop
      execute format('drop trigger if exists ss_tach_gio on %I', c.table_name);
      execute format('update %1$I t set created_at = t.created_at + (x.n - 1) * interval ''1 microsecond'' from (select ctid c, row_number() over (partition by created_at order by ctid) n from %1$I) x where x.c = t.ctid and x.n > 1', c.table_name);
      execute format('create sequence if not exists ss_gio_%s', c.table_name);
      execute format('create trigger ss_tach_gio before insert on %I for each row execute function ss_tach_gio()', c.table_name);
    end loop; end $do$`);
}

/**
 * Một chi nhánh khác, mỗi thứ một cái, mã cố định (LA trong kich-ban.ts). Để thử: đang ở chi
 * nhánh này mà gọi mã của chi nhánh kia thì phải bị từ chối.
 */
async function chiNhanhLa(mau: ReturnType<typeof mo>) {
  const [{ organization_id: org }] = await mau`select organization_id from users where email=${EMAIL("admin")}` as any;
  await mau`insert into branches (id, organization_id, name, slug) values (${LA.chiNhanh}, ${org}, 'Chi nhánh lạ', 'chi-nhanh-la-ss') on conflict do nothing`;
  const chung = { branch_id: LA.chiNhanh, organization_id: org };
  for (const [bang, dong] of [
    ["menu_categories", { id: LA.dmMon, name: "DM lạ", ...chung }],
    ["menu_items", { id: LA.mon, category_id: LA.dmMon, name: "Món lạ", price: 100, ...chung }],
    ["modifier_groups", { id: LA.nhom, name: "Nhóm lạ", ...chung }],
    ["modifiers", { id: LA.tuyChon, group_id: LA.nhom, name: "Tùy chọn lạ" }],
    ["inventory_categories", { id: LA.dmKho, name: "DM kho lạ", ...chung }],
    ["inventory_items", { id: LA.kho, name: "Hàng lạ", unit: "g", barcode: "8930009999999", ...chung }],
  ] as const) await mau`insert into ${mau(bang)} ${mau(dong as any)} on conflict do nothing`;
}

async function nhanDoi() {
  const m = mo("mau");
  await chiNhanhLa(m);
  await m.end();
  const g = mo("postgres");
  await g`select pg_terminate_backend(pid) from pg_stat_activity where datname='mau' and pid<>pg_backend_pid()`;
  for (const k of ["cu", "moi"]) {
    await g.unsafe(`drop database if exists ${k} with (force)`);
    await g.unsafe(`create database ${k} template mau`);
  }
  await g.end();
}

// ───────────────────────── Bắn thao tác ─────────────────────────
interface Ghi { kb: string; nhan: string; duong: string; ma: number; than: any; dau: any; tin: string[] }

/** Dòng đầu của câu trả lời (CORS, giới hạn lượt, kiểu dữ liệu…): trình duyệt chặn hay cho là do đây. */
function dongDau(h: Headers) {
  const ra: any = Object.fromEntries([...h].filter(([k]) => k !== "date" && k !== "content-length"));
  // Giờ hết hạn đếm lượt: hai bản lệch nhau vài phần giây, chỉ kiểm nó nằm trong khoảng hợp lý.
  const con = Number(ra["x-ratelimit-reset"]) - Date.now() / 1000;
  if ("x-ratelimit-reset" in ra) ra["x-ratelimit-reset"] = con > -1 && con <= 61 ? "<trong 1 phút>" : con > 0 && con <= 301 ? "<trong 5 phút>" : `<lạ: ${con}>`;
  return ra;
}

class MayThu implements May {
  ghi: Ghi[] = [];
  kb = "";
  private so = 0;
  private datCuoi = 0;
  private tinCho: any[] = [];
  private ve: Record<string, string> = {};
  constructor(private goc: string, public chiNhanh: string, public dulieu: DuLieu, public ch: ChuanHoa, private khop: (m: string, p: string) => string) {}

  async chuanBi(users: any[], org: string, redis: string) {
    const now = Math.floor(Date.now() / 1000);
    for (const [vai, role] of Object.entries(VAI_TRO)) {
      const u = users.find((x) => x.email === EMAIL(vai));
      this.ve[vai] = await sign({ sub: u.id, org, role, branches: [this.chiNhanh], iat: now, exp: now + 3600 }, process.env.JWT_SECRET!);
    }
    // Ba vé đặc biệt: chủ hệ thống, khách quét QR (luồng cũ), và vé ký đúng nhưng đã hết giờ.
    const chu = users.find((x) => x.email === EMAIL("admin"))!.id;
    this.ve.chu_he_thong = await sign({ sub: chu, org, role: "super_admin", branches: [], iat: now, exp: now + 3600 }, process.env.JWT_SECRET!);
    this.ve.khach_qr = await sign({ sub: KHONG_CO, org, role: "customer", branch: this.chiNhanh, table: KHONG_CO, iat: now, exp: now + 3600 }, process.env.JWT_SECRET!);
    this.ve.het_gio = await sign({ sub: chu, org, role: "org_admin", branches: [], iat: now - 7200, exp: now - 3600 }, process.env.JWT_SECRET!);
    // Nghe mọi tin máy chủ phát cho quầy (in phiếu, đổi trạng thái bàn). Lệch ở đây là
    // quầy không in, dù câu trả lời trên màn hình vẫn đúng.
    const r = new Redis(redis);
    r.on("pmessage", (_p, kenh, tin) => this.tinCho.push({ kenh, ...JSON.parse(tin) }));
    await r.psubscribe("*");
  }

  /** Nối websocket như một máy quầy thật, gửi lần lượt từng câu, giữ lại mọi tin nhận được. */
  private async noiWs(gui: string[]) {
    const ws = new WebSocket(this.goc.replace("http", "ws") + "/ws");
    const nhan: any[] = [];
    ws.onmessage = (e) => nhan.push(JSON.parse(String(e.data)));
    await new Promise((x, loi) => { ws.onopen = x; ws.onerror = loi; });
    for (const g of gui) { ws.send(g); await Bun.sleep(40); }
    return { ws, nhan };
  }

  /** Ai nối vào thì nghe được gì: sai vé, đúng vé, vào rồi thoát, vào lại, khách QR, chủ không gắn chi nhánh. */
  async thuWs() {
    const vao = (vai: string) => JSON.stringify({ type: "auth", token: this.ve[vai] });
    const som = await this.noiWs([vao("phucvu"), vao("phucvu")]); // vào hai lần rồi thoát: phòng trống phải mở lại được
    som.ws.close();
    await Bun.sleep(100);
    const ds = [som];
    ds.push(await this.noiWs(["khong phai json", ...[{ type: "ping" }, { type: "la" }, {}, { type: "join", room: "x" }, { type: "leave", room: "x" }, { type: "auth" }, { type: "auth", token: "sai" }, { type: "auth", token: this.ve.het_gio }].map((x) => JSON.stringify(x)), vao("thungan")]));
    ds.push(await this.noiWs([vao("khach_qr")]), await this.noiWs([vao("chu_he_thong")]), await this.noiWs([]));
    const thoat = await this.noiWs([vao("phucvu")]); // thoát khi phòng còn người: người còn lại vẫn phải nghe
    thoat.ws.close();
    ds.push(thoat);
    return ds.map((d) => d.nhan);
  }

  async nghi(ms = 120) { await Bun.sleep(ms); }

  // Danh sách "chưa in" chỉ lấy đơn cũ hơn 45 giây tính theo giờ lúc hỏi. Hỏi đúng lúc một đơn
  // vắt qua mốc thì hai bản trả lời khác nhau dù code y hệt.
  async choQuaMocIn() { await Bun.sleep(Math.max(0, this.datCuoi + 47_000 - Date.now())); }

  async goi(vai: Vai, method: string, path: string, body?: any, them: { headers?: Record<string, string>; form?: FormData; tho?: string } = {}) {
    // Mỗi lượt một địa chỉ mạng giả, không thì vướng giới hạn 100 lượt/phút.
    this.so++;
    const headers: Record<string, string> = { "x-forwarded-for": `10.${(this.so >> 16) & 255}.${(this.so >> 8) & 255}.${this.so & 255}`, "x-branch-id": this.chiNhanh, ...them.headers };
    if (this.ve[vai] && !headers.Authorization) headers.Authorization = `Bearer ${this.ve[vai]}`;
    if ((body !== undefined || them.tho !== undefined) && !them.form) headers["content-type"] = "application/json";
    if (method === "POST" && path.includes("/orders")) this.datCuoi = Date.now();
    let ma = 0, than: any, dau: any = null;
    try {
      const r = await fetch(this.goc + path, { method, headers, body: them.form ?? them.tho ?? (body === undefined ? undefined : JSON.stringify(body)), signal: AbortSignal.timeout(20_000) });
      ma = r.status;
      dau = dongDau(r.headers);
      const t = await r.text();
      try { than = JSON.parse(t); } catch { than = t ? { chu: t.slice(0, 500), kieu: r.headers.get("content-type") } : null; }
    } catch (e) { than = { loiMang: String(e) }; }
    this.ch.nguCanh = `lượt ${this.so}`;
    this.ghi.push({ kb: this.kb, nhan: `${vai} ${method} ${this.ch.chuoi(path)}`, duong: this.khop(method, path), ma, than: this.ch.doi(than), dau, tin: [] });
    return than;
  }

  /** Gom tin đã phát trong kịch bản vừa xong. Thứ tự giữa các tin không quan trọng. */
  layTin() {
    const ra = this.tinCho.map((t) => { this.ch.nguCanh = `tin ${t.type}`; return JSON.stringify(this.ch.doi(t)); }).sort();
    this.tinCho = [];
    return ra;
  }
}

// ───────────────────────── So kho dữ liệu ─────────────────────────
/**
 * Lấy những dòng thêm/đổi/mất so với kho mẫu. Mã uuid đã gặp trong câu trả lời thì dùng tên
 * đã đặt; mã chưa gặp thì thay bằng "dấu vân tay" của chính dòng mang mã đó. Nhờ vậy gắn
 * nhầm món vào đơn khác là lộ, mà một dòng lệch không kéo cả bảng lệch theo.
 */
async function doiGi(kho: string, bang: string[], mau: Map<string, Set<string>>, ch: ChuanHoa) {
  const sql = mo(kho);
  const dong: { bang: string; loai: string; r: any }[] = [];
  await Promise.all(bang.map(async (b) => {
    const cu = mau.get(b)!, con = new Set<string>();
    for (const { j } of await sql.unsafe(`select to_jsonb(t)::text j from "${b}" t`)) (cu.has(j) ? con.add(j) : dong.push({ bang: b, loai: "có", r: JSON.parse(j) }));
    for (const j of cu) if (!con.has(j)) dong.push({ bang: b, loai: "mất/đổi", r: JSON.parse(j) });
  }));
  await sql.end();
  let dau = new Map<string, string>();
  const viet = () => dong.map((d) => {
    const chinh = d.r.id;
    return `${d.bang} ${d.loai} ${JSON.stringify(ch.doi(d.r, (id) => ch.nhanUuid(id) ?? (id === chinh ? "<mã mới>" : `<${dau.get(id) ?? "?"}>`)))}`;
  });
  for (let vong = 0; vong < 4; vong++) {
    const chu = viet();
    dau = new Map(dong.flatMap((d, i) => (typeof d.r.id === "string" ? [[d.r.id, bam(chu[i]!)] as [string, string]] : [])));
  }
  return viet().sort();
}

/** Hai danh sách đã xếp: dòng nào chỉ có một bên. */
function hieu(a: string[], b: string[]) {
  const dem = new Map<string, number>();
  for (const x of a) dem.set(x, (dem.get(x) ?? 0) + 1);
  const chiB: string[] = [];
  for (const x of b) { const n = dem.get(x) ?? 0; if (n) dem.set(x, n - 1); else chiB.push(x); }
  return { chiA: [...dem].flatMap(([x, n]) => Array(n).fill(x) as string[]), chiB };
}

// ───────────────────────── Chấm ─────────────────────────
async function cham() {
  const t0 = Date.now();
  const mau = mo("mau");
  const bang = (await mau`select tablename from pg_tables where schemaname='public' order by 1`).map((x) => x.tablename as string);
  const dongMau = new Map<string, Set<string>>();
  const coSan = new Set<string>();
  await Promise.all(bang.map(async (b) => {
    const s = new Set<string>();
    for (const { j } of await mau.unsafe(`select to_jsonb(t)::text j from "${b}" t`)) {
      s.add(j);
      for (const id of j.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g) ?? []) coSan.add(id);
    }
    dongMau.set(b, s);
  }));
  coSan.add(KHONG_CO);
  const users = await mau`select id, email, organization_id from users where email like 'ss-%@so-sanh.test'`;
  const [ub] = await mau`select branch_id from user_branches where user_id=${users[0]!.id}`;
  const cn = ub!.branch_id as string;

  // Đơn để đọc lại và bấm lại: rải đều cả sổ, thứ tự cố định theo mã.
  const soBamLai = Number(process.env.BAM_LAI ?? 400);
  const don = await mau`select id from orders where branch_id=${cn} and status<>'cancelled' order by md5(id::text) limit ${soBamLai}`;
  const ct = await mau`select o.id, o.customer_name, o.notes, json_agg(json_build_object('menuItemId',i.menu_item_id,'customName',case when i.menu_item_id is null then i.name end,'customPrice',case when i.menu_item_id is null then i.unit_price end,'quantity',i.quantity,'notes',i.notes,
      'modifiers',(select coalesce(json_agg(json_build_object('modifierId',m.modifier_id,'value',m.input_value) order by m.id),'[]') from order_item_modifiers m where m.order_item_id=i.id and m.modifier_id is not null)) order by i.id) items
    from orders o join order_items i on i.order_id=o.id where o.id = any(${don.map((x) => x.id)}) group by o.id order by md5(o.id::text)`;
  const gon = (o: any) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));
  const { app } = await import("/app/apps/api/src/app.ts" as string);
  const cacDuong = [...new Map((app.routes as any[]).filter((r) => r.method !== "ALL" && !r.path.includes("*")).map((r) => [`${r.method} ${r.path}`, { method: r.method, path: r.path }])).values()];
  const mauDuong = cacDuong.map((d) => ({ ...d, re: new RegExp(`^${d.path.replace(/:[A-Za-z]+/g, "[^/]+")}/?$`), dong: d.path.split("/:").length }));
  const khop = (m: string, p: string) => {
    const x = mauDuong.filter((d) => d.method === m && d.re.test(p.split("?")[0]!)).sort((a, b) => a.dong - b.dong)[0];
    return x ? `${x.method} ${x.path}` : `${m} (ngoài danh sách)`;
  };
  const ban = await mau`select t.id from tables t left join table_sessions s on s.table_id=t.id where t.branch_id=${cn} group by t.id order by count(s.id) desc, t.id limit 6`;
  await mau.end();
  const dulieu: DuLieu = {
    cacDuong, matKhau: MAT_KHAU, khoaCau: KHOA_CAU, goiNganHang: "com.VCB", emailTheoVai: {},
    donMau: don.slice(0, 40).map((x) => x.id), banMau: ban.map((x) => x.id),
    donBamLai: ct.map((o) => gon({ type: "takeout", customerName: o.customer_name, notes: o.notes, items: o.items.map((i: any) => gon({ ...i, modifiers: i.modifiers.map((m: any) => gon({ ...m, value: m.value === null ? null : Number(m.value) })) })) })),
  };

  const batDau = Date.now();
  // Docker vừa mở hay chỉnh lại đồng hồ giữa chừng. Đồng hồ nhảy thì đơn sau có giờ trước đơn
  // trước, hai bản xếp khác nhau: lượt đo đó bỏ, chay.sh tự đo lại.
  const [d0, p0] = [Date.now(), performance.now()];
  let nhay = 0;
  setInterval(() => { nhay = Math.max(nhay, Math.abs(Date.now() - d0 - (performance.now() - p0))); }, 100);
  const hai = await Promise.all(["cu", "moi"].map(async (k) => {
    const goc = `http://api-${k}:3001`;
    for (let i = 0; ; i++) {
      if (await fetch(goc + "/health").then((r) => r.ok, () => false)) break;
      if (i > 150) throw new Error(`Bản "${k}" không khởi động được. Xem: docker logs pos-so-sanh-api-${k}-1`);
      await Bun.sleep(200);
    }
    const m = new MayThu(goc, cn, dulieu, new ChuanHoa(coSan, batDau), khop);
    await m.chuanBi(users as any, users[0]!.organization_id, `redis://redis-${k}:6379`);
    return m;
  }));
  const [cu, moi] = hai as [MayThu, MayThu];
  const ws = await Promise.all(hai.map((m) => m.thuWs()));

  const lech: { kb: string; o: string; chiTiet: string[] }[] = [];
  const tomTat: string[] = [];
  for (const [ten, chay] of KICH_BAN) {
    const [a0, t] = [cu.ghi.length, Date.now()];
    const truoc = lech.length;
    // Hai bản chạy song song để cùng một thời điểm, giờ giấc không lệch nhau.
    const loi = await Promise.all(hai.map(async (m) => { m.kb = ten; try { await chay(m); return null; } catch (e: any) { return String(e?.stack ?? e).split("\n").slice(0, 3).join(" "); } }));
    await Bun.sleep(400);
    if (loi[0] || loi[1]) lech.push({ kb: ten, o: "Kịch bản đứt giữa chừng", chiTiet: [`cũ: ${loi[0]}`, `mới: ${loi[1]}`] });
    const n = Math.max(cu.ghi.length, moi.ghi.length);
    for (let i = a0; i < n; i++) {
      const [x, y] = [cu.ghi[i], moi.ghi[i]];
      const d = soLech({ goi: x?.nhan, ma: x?.ma, than: x?.than, dau: x?.dau }, { goi: y?.nhan, ma: y?.ma, than: y?.than, dau: y?.dau });
      if (!d.length) continue;
      const chiThuTu = x && y && x.ma === y.ma && x.nhan === y.nhan && JSON.stringify(x.dau) === JSON.stringify(y.dau) && JSON.stringify(xepLai(x.than)) === JSON.stringify(xepLai(y.than));
      lech.push({ kb: ten, o: `${chiThuTu ? "(chỉ khác thứ tự dòng) " : ""}Lượt ${i + 1}: ${x?.nhan ?? y?.nhan}`, chiTiet: d });
    }
    const tin = hieu(cu.layTin(), moi.layTin());
    if (tin.chiA.length || tin.chiB.length) lech.push({ kb: ten, o: `Tin phát cho quầy: cũ có riêng ${tin.chiA.length}, mới có riêng ${tin.chiB.length}`, chiTiet: tin.chiA.length === 1 && tin.chiB.length === 1 ? soLech(JSON.parse(tin.chiA[0]!), JSON.parse(tin.chiB[0]!)) : [...tin.chiA.slice(0, 3).map((s) => "cũ:  " + s.slice(0, 400)), ...tin.chiB.slice(0, 3).map((s) => "mới: " + s.slice(0, 400))] });
    tomTat.push(`| ${ten} | ${cu.ghi.length - a0} | ${lech.length - truoc} | ${((Date.now() - t) / 1000).toFixed(1)}s |`);
  }
  const [wa, wb] = ws.map((may, i) => may.flatMap((nhan, k) => nhan.map((x) => `máy ${k + 1} ${JSON.stringify(hai[i]!.ch.doi(x))}`)).sort()) as [string[], string[]];
  const wd = hieu(wa, wb);
  if (wd.chiA.length || wd.chiB.length) lech.push({ kb: "Websocket", o: `Tin tới máy quầy: cũ có riêng ${wd.chiA.length}, mới có riêng ${wd.chiB.length}`, chiTiet: [...wd.chiA.slice(0, 3), ...wd.chiB.slice(0, 3)].map((s) => s.slice(0, 400)) });

  if (nhay > 300) { console.log(`Đồng hồ Docker nhảy ${Math.round(nhay)} phần nghìn giây giữa chừng, bỏ lượt đo này.`); process.exit(3); }
  if (Math.floor(batDau / 3_600_000) !== Math.floor(Date.now() / 3_600_000)) { console.log("Chạy vắt qua giờ mới, báo cáo theo giờ có thể lệch, bỏ lượt đo này."); process.exit(3); }
  await Bun.sleep(800);
  const [da, db] = await Promise.all([doiGi("cu", bang, dongMau, cu.ch), doiGi("moi", bang, dongMau, moi.ch)]);
  const dd = hieu(da, db);
  const theoBang = new Map<string, [string[], string[]]>();
  for (const [ds, i] of [[dd.chiA, 0], [dd.chiB, 1]] as const) for (const s of ds) { const b = s.split(" ")[0]!; if (!theoBang.has(b)) theoBang.set(b, [[], []]); theoBang.get(b)![i].push(s); }
  for (const [b, [x, y]] of theoBang) lech.push({ kb: "Kho dữ liệu", o: `Bảng ${b}: cũ có riêng ${x.length} dòng, mới có riêng ${y.length} dòng`, chiTiet: [...x.slice(0, 3).map((s) => "cũ:  " + s.slice(0, 600)), ...y.slice(0, 3).map((s) => "mới: " + s.slice(0, 600))] });

  // Đường nào chưa được bấm cho ra kết quả tốt thì bộ này chưa bảo vệ được đường đó.
  const thuTu = lech.filter((l) => l.o.startsWith("(chỉ khác")).length;
  const daTot = new Set(cu.ghi.filter((g) => g.ma >= 200 && g.ma < 300).map((g) => g.duong));
  const chua = cacDuong.map((d) => `${d.method} ${d.path}`).filter((x) => !daTot.has(x));
  const ma5 = cu.ghi.filter((g) => g.ma >= 500 || g.ma === 0);
  const donOk = cu.ghi.filter((g) => g.kb === "Bấm lại đơn cũ" && g.duong === "POST /api/orders");
  const luotTin = wa.length;

  const bao = [
    `# So sánh ${process.env.TEN_CU} với ${process.env.TEN_MOI} (${process.env.LOAI})`, "",
    `Kết quả: **${lech.length ? `LỆCH ${lech.length} chỗ${thuTu ? `, trong đó ${thuTu} chỗ chỉ khác thứ tự dòng` : ""}` : "GIỐNG HỆT"}**`, "",
    `- ${cu.ghi.length} lượt bấm mỗi bản, ${da.length} dòng dữ liệu thay đổi được so, ${luotTin} tin tới máy quầy, ${((Date.now() - t0) / 1000).toFixed(0)} giây`,
    `- Bấm lại đơn có sẵn: ${donOk.filter((g) => g.ma === 201).length}/${donOk.length} đơn nhận`,
    `- Đường đã thử ra kết quả tốt: ${cacDuong.length - chua.length}/${cacDuong.length}`,
    ...(chua.length ? [`- Chưa thử tới nơi: ${chua.join(", ")}`] : []),
    ...(ma5.length ? [`- Bản cũ tự báo lỗi máy chủ ${ma5.length} lượt: ${[...new Set(ma5.map((g) => `${g.duong} (${g.ma})`))].join(", ")}`] : []),
    "", "| Phần | Lượt | Lệch | Lâu |", "|---|---|---|---|", ...tomTat, "",
    ...lech.slice(0, 400).flatMap((l) => [`## ${l.kb}: ${l.o}`, ...l.chiTiet.map((c) => `- ${c}`), ""]),
  ].join("\n");
  writeFileSync("/ket-qua/bao-cao.md", bao);
  writeFileSync("/ket-qua/luot-cu.jsonl", cu.ghi.map((g) => JSON.stringify(g)).join("\n"));
  console.log(bao.split("\n").slice(0, 80).join("\n"));
  process.exit(lech.length ? 1 : 0);
}

const [lenh, loai] = process.argv.slice(2);
if (lenh === "dung") await dung(loai ?? "gia");
else if (lenh === "nhan") { await nhanDoi(); process.exit(0); }
else if (lenh === "tach") { const m = mo("mau"); await tachGio(m); await m.unsafe("vacuum analyze"); await m.end(); await nhanDoi(); process.exit(0); }
else if (lenh === "cham") await cham();
else { console.error("Cần: dung [gia|that] | cham"); process.exit(2); }
