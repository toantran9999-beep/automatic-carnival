/**
 * Tìm món nhanh ở màn Bán hàng (Đợt 2, mẫu bản 2 đã duyệt 14/12/2026).
 *
 * - Bỏ dấu, đ→d, không phân biệt hoa thường, gộp khoảng trắng: "ca phe da" → Cà phê đá.
 * - Gõ chữ đầu: "cpd" → Cà phê đá / Cà phê đen, "bx" → Bạc xỉu.
 * - Điểm bằng nhau thì món bán chạy lên trước, rồi tới thứ tự chủ quán tự sắp.
 * - Enter chỉ thêm khi món đầu khớp RÕ hơn hẳn món thứ hai (xem `pickEnterTarget`).
 *
 * File thuần (không React) để kiểm thử độc lập.
 */

/** Chuẩn hoá để so: bỏ dấu, đ→d, chữ thường, mọi thứ không phải chữ/số thành 1 dấu cách. */
export function normalizeVi(input: string): string {
  return String(input)
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export type SearchEntry<T> = {
  item: T;
  /** Tên đã chuẩn hoá */
  text: string;
  words: string[];
  /** Chữ cái đầu của từng từ: "ca phe da" → "cpd" */
  initials: string;
  /** Thứ hạng bán chạy: càng lớn càng bán chạy, 0 = không nằm trong danh sách */
  hot: number;
  /** Vị trí trong thực đơn đã sắp (sort_order) */
  order: number;
};

/** Dựng chỉ mục một lần mỗi khi thực đơn đổi — gõ phím chỉ còn so chuỗi. */
export function buildSearchIndex<T extends { id: string; name: string }>(
  items: T[],
  bestSellerIds: string[] = [],
): SearchEntry<T>[] {
  const hotRank = new Map<string, number>();
  bestSellerIds.forEach((id, i) => hotRank.set(id, bestSellerIds.length - i));
  return items.map((item, order) => {
    const text = normalizeVi(item.name);
    const words = text ? text.split(" ") : [];
    return {
      item,
      text,
      words,
      initials: words.map((w) => w[0]).join(""),
      hot: hotRank.get(item.id) ?? 0,
      order,
    };
  });
}

/** Mức khớp: 0 = không khớp. Ngưỡng ≥ 75 là "khớp chắc" (đủ để Enter tự thêm). */
export const MATCH_EXACT = 100;
const MATCH_PREFIX = 90;
const MATCH_WORD_PREFIXES = 80;
const MATCH_INITIALS = 75;
const MATCH_SUBSTRING = 50;
const MATCH_INITIALS_INSIDE = 40;
export const MATCH_CONFIDENT = MATCH_INITIALS;

export function matchScore(entry: { text: string; words: string[]; initials: string }, query: string): number {
  if (!query) return 0;
  if (entry.text === query) return MATCH_EXACT;
  if (entry.text.startsWith(query)) return MATCH_PREFIX;

  // Từng từ gõ vào là đầu của các từ trong tên, đúng thứ tự: "ca da" → "ca phe da"
  const parts = query.split(" ");
  let w = 0;
  let allFound = true;
  for (const part of parts) {
    while (w < entry.words.length && !entry.words[w].startsWith(part)) w++;
    if (w === entry.words.length) {
      allFound = false;
      break;
    }
    w++;
  }
  if (allFound) return MATCH_WORD_PREFIXES;

  const oneWord = !query.includes(" ");
  // Chữ đầu: tên càng ít từ thừa càng sát ("bx" hợp "bac xiu" hơn "bac xiu nong")
  if (oneWord && entry.initials.startsWith(query)) {
    return MATCH_INITIALS - (entry.initials.length - query.length);
  }
  if (entry.text.includes(query)) return MATCH_SUBSTRING;
  if (oneWord && query.length >= 2 && entry.initials.includes(query)) return MATCH_INITIALS_INSIDE;
  return 0;
}

export type SearchHit<T> = { entry: SearchEntry<T>; score: number };

/**
 * Trả `null` khi từ khoá chưa có chữ/số ("", "   ", "!!!") — coi như chưa tìm,
 * để lưới vẫn hiện theo danh mục.
 */
export function searchMenu<T>(index: SearchEntry<T>[], rawQuery: string): SearchHit<T>[] | null {
  const query = normalizeVi(rawQuery);
  if (!/[a-z0-9]/.test(query)) return null;
  const hits: SearchHit<T>[] = [];
  for (const entry of index) {
    const score = matchScore(entry, query);
    if (score > 0) hits.push({ entry, score });
  }
  hits.sort(
    (a, b) => b.score - a.score || b.entry.hot - a.entry.hot || a.entry.order - b.entry.order,
  );
  return hits;
}

export type EnterTarget<T> =
  | { kind: "none" }
  | { kind: "add"; item: T }
  | { kind: "ambiguous" };

/**
 * Enter thêm món nào. Chỉ thêm khi rõ ràng:
 * - còn đúng 1 món khớp, hoặc
 * - món đầu khớp chắc (≥ chữ đầu) VÀ điểm cao hơn hẳn món thứ hai.
 * Hoà điểm (vd "cpd": Cà phê đá / Cà phê đen) → bắt chạm chọn, không đoán.
 */
export function pickEnterTarget<T>(hits: SearchHit<T>[] | null): EnterTarget<T> {
  if (!hits || hits.length === 0) return { kind: "none" };
  if (hits.length === 1) return { kind: "add", item: hits[0].entry.item };
  const [first, second] = hits;
  if (first.score >= MATCH_CONFIDENT && first.score > second.score) {
    return { kind: "add", item: first.entry.item };
  }
  return { kind: "ambiguous" };
}
