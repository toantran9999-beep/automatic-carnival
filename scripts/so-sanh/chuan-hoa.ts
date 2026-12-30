/**
 * Biến câu trả lời của mỗi bản thành dạng so được từng chữ.
 *
 * Hai bản chạy song song trên hai kho riêng nên có vài thứ LUÔN khác nhau dù code y hệt:
 * mã uuid mới sinh, giờ ghi, vé đăng nhập, mật khẩu băm, mã thanh toán ngẫu nhiên. Những
 * thứ đó được thay bằng nhãn. Mọi thứ còn lại (tiền, tên, thứ tự, trạng thái) GIỮ NGUYÊN.
 *
 * ⚠️ Che thêm thứ gì ở đây là làm mù bộ so sánh ở đúng chỗ đó. Chỉ thêm khi chạy "cũ với cũ"
 * mà vẫn báo lệch, và che càng hẹp càng tốt.
 */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const JWT = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const GIO = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}(?::?\d{2})?)?/g;

function crc16(s: string) {
  let crc = 0xffff;
  for (const b of new TextEncoder().encode(s)) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export class ChuanHoa {
  private ma = new Map<string, string>();
  /** Đang đọc câu trả lời nào, ở khúc nào: dùng đặt tên cho mã mới gặp. */
  nguCanh = "";
  private duong: string[] = [];
  private maTT = new Map<string, string>();
  private hen = new Map<number, string>();
  constructor(
    /** Mọi uuid có sẵn trong dữ liệu gốc: hai bên giống nhau nên giữ nguyên để so. */
    private coSan: Set<string>,
    private batDau: number,
  ) {}

  nhanUuid(id: string): string | undefined {
    return this.coSan.has(id) ? id : this.ma.get(id);
  }

  /**
   * Mã mới được đặt tên theo NƠI GẶP LẦN ĐẦU ("lượt 12 data.items.0.id"), không theo số thứ
   * tự: đánh số thì chỉ cần một lượt lệch là mọi lượt sau báo lệch theo.
   */
  private uuid(id: string) {
    if (this.coSan.has(id)) return id;
    let n = this.ma.get(id);
    if (!n) this.ma.set(id, (n = `<${this.nguCanh} ${this.duong.join(".")}>`));
    return n;
  }

  private gio(s: string) {
    const t = Date.parse(s.includes("T") ? s : s.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
    if (Number.isNaN(t)) return s;
    return this.moc(t) ?? new Date(t).toISOString();
  }

  /**
   * null = giờ của dữ liệu gốc, giữ nguyên. Giờ hẹn (hết hạn) làm tròn 5 phút, tính từ LẦN GẶP ĐẦU:
   * đọc lại trong kho dữ liệu vài phút sau thì "còn 57,5 phút" sẽ ngả 55 hay 60 tuỳ may rủi.
   */
  private moc(t: number) {
    if (t < this.batDau - 1000) return null;
    const lech = t - Date.now();
    const cu = this.hen.get(t);
    if (cu) return cu;
    if (lech <= 30_000) return "<lúc chạy>";
    const nhan = `<sau ${Math.round(lech / 300_000) * 5} phút>`;
    this.hen.set(t, nhan);
    return nhan;
  }

  /**
   * Giờ VN "HH:MM" này nằm trong 10 phút kể từ lúc bắt đầu? Khoảng CỐ ĐỊNH, không lấy "tới giờ":
   * đơn của hôm trước trùng đúng phút đang chạy sẽ bị che ở một bản mà bản kia thì không.
   */
  private phutDangChay(s: string) {
    const phut = (t: number) => new Date(t + 7 * 3_600_000).toISOString().slice(11, 16);
    for (let i = 0; i <= 10; i++) if (phut(this.batDau + i * 60_000) === s) return true;
    return false;
  }

  chuoi(s: string, choUuid: (id: string) => string = (id) => this.uuid(id)): string {
    if (s.startsWith("$argon2")) return "<đã băm>";
    // "10:01" trong báo cáo: hai bản ghi đơn cách nhau vài phần nghìn giây, vắt qua phút mới là lệch.
    if (/^\d\d:\d\d$/.test(s) && this.phutDangChay(s)) return "<phút chạy>";
    // Mã VietQR: kiểm tổng CRC rồi mới bỏ, vì mã thanh toán bên trong là ngẫu nhiên.
    if (/^0002\d\d.*6304[0-9A-F]{4}$/.test(s)) {
      s = s.slice(0, -4) + (crc16(s.slice(0, -4)) === s.slice(-4) ? "<crc đúng>" : "<crc SAI>");
    }
    for (const [that, nhan] of this.maTT) {
      if (s.includes(that)) s = s.replaceAll(that, nhan);
    }
    s = s.replace(/TODA-([A-Z0-9]{1,8})-([A-Z0-9]{3,6})\b/g, (toan, don) => {
      const nhan = `<mã tiền ${this.maTT.size / 3 + 1} đơn ${don}>`;
      this.maTT.set(toan, nhan);
      this.maTT.set(toan.replaceAll("-", ""), nhan);
      this.maTT.set(toan.replaceAll("-", " "), nhan);
      return nhan;
    });
    // Tin ngân hàng được băm nguyên văn làm mã giao dịch, mà nguyên văn có mã tiền ngẫu nhiên.
    if (/^[0-9a-f]{32}$/.test(s)) return "<băm tin ngân hàng>";
    return s
      .replace(/\b1\d{12}\b/g, (v) => this.moc(Number(v)) ?? v)
      .replace(JWT, (v) => {
        try {
          const p = JSON.parse(Buffer.from(v.split(".")[1]!, "base64url").toString());
          const han = p.exp - p.iat;
          delete p.exp;
          delete p.iat;
          return `<vé ${JSON.stringify(this.doi({ ...p, han_giay: han }))}>`;
        } catch {
          return "<vé hỏng>";
        }
      })
      .replace(UUID, choUuid)
      .replace(GIO, (g) => this.gio(g))
      .replace(/\b(2\d{5})-[A-Z0-9]{3,4}\b/g, "$1-<ngẫu nhiên>")
      .replace(/(-T\d+-)[a-z0-9]{8}\b/g, "$1<ngẫu nhiên>");
  }

  private trong<T>(k: string, f: () => T): T {
    this.duong.push(k);
    try { return f(); } finally { this.duong.pop(); }
  }

  doi(x: any, choUuid?: (id: string) => string): any {
    if (typeof x === "string") return this.chuoi(x, choUuid);
    if (typeof x === "number") return x > 1.6e12 && x < 4e12 ? (this.moc(x) ?? x) : x;
    if (Array.isArray(x)) return x.map((v, i) => this.trong(String(i), () => this.doi(v, choUuid)));
    if (x && typeof x === "object") {
      const ra: any = {};
      for (const k of Object.keys(x)) ra[this.chuoi(k, choUuid)] = this.trong(k, () => this.doi(x[k], choUuid));
      return ra;
    }
    return x;
  }
}

/** Liệt kê từng chỗ khác nhau, kèm đường dẫn tới chỗ đó. */
export function soLech(a: any, b: any, duong = "", ra: string[] = []): string[] {
  if (ra.length >= 12) return ra;
  if (a === b) return ra;
  if (a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)) {
    if (Array.isArray(a) && a.length !== b.length) ra.push(`${duong}: ${a.length} dòng → ${b.length} dòng`);
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) soLech(a[k], b[k], duong ? `${duong}.${k}` : k, ra);
    return ra;
  }
  const g = (v: any) => (v === undefined ? "(không có)" : JSON.stringify(v).slice(0, 160));
  ra.push(`${duong || "(gốc)"}: ${g(a)} → ${g(b)}`);
  return ra;
}

/** Xếp lại mọi danh sách theo nội dung, để biết hai bên chỉ khác thứ tự hay khác thật. */
export function xepLai(x: any): any {
  if (typeof x === "string") return x.replace(/\.\d+(?=\.|>)/g, "");
  if (Array.isArray(x)) return x.map(xepLai).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  if (x && typeof x === "object") return Object.fromEntries(Object.keys(x).sort().map((k) => [k, xepLai(x[k])]));
  return x;
}
