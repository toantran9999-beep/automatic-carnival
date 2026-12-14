/**
 * Màu nhấn → bốn biến CSS dùng được ở cả nền sáng lẫn nền tối.
 *
 * Trước đây chữ trên nút luôn trắng (`--primary-foreground: #ffffff`), nên với
 * matcha (màu mặc định cũ) tỷ lệ tương phản chỉ 2,84:1, dưới chuẩn 4,5:1.
 * Giờ máy tự chọn chữ trắng hay chữ mực, và tự làm đậm/nhạt màu nhấn khi
 * dùng làm chữ hay nét biểu đồ cho tới khi đủ tương phản.
 *
 * - `--accent-runtime`: màu gốc, tô nền nút/điểm nhấn.
 * - `--accent-ink`: chữ đặt TRÊN nền màu nhấn (trắng hoặc mực).
 * - `--accent-text`: màu nhấn dùng làm CHỮ trên nền thẻ, ≥ 4,5:1.
 * - `--accent-graphic`: màu nhấn dùng làm ĐỒ HOẠ (cột, đường), ≥ 3:1 trên thẻ và nền trang.
 *
 * ⚠️ Hàm này được nhúng NGUYÊN VĂN vào script đầu trang (`app/layout.tsx`,
 * qua `.toString()`) để tô đúng màu TRƯỚC khi trang vẽ, khỏi chớp màu. Vì vậy:
 * không import, không dùng biến/hằng ngoài hàm, không gọi hàm ngoài hàm.
 * Màu nền thẻ/nền trang bên dưới phải khớp `globals.css`.
 */
export function applyAccentTokens(root: HTMLElement, accentHex: string, dark: boolean): void {
  var hexOk = /^#[0-9a-fA-F]{6}$/.test(accentHex || "");
  var src = hexOk ? accentHex.toLowerCase() : "#1e6b3c";
  // Terracotta cũ #b06b4e chữ trắng chỉ 4,2:1 → đã đổi sang #a56549 (4,6:1).
  if (src === "#b06b4e") src = "#a56549";

  var rgb = function (h: string) {
    return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); });
  };
  var toHex = function (a: number[]) {
    return "#" + a.map(function (v) {
      var n = Math.max(0, Math.min(255, Math.round(v)));
      return (n < 16 ? "0" : "") + n.toString(16);
    }).join("");
  };
  var lum = function (a: number[]) {
    var f = function (c: number) {
      c = c / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]);
  };
  var ratio = function (a: number[], b: number[]) {
    var x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  // Pha dần màu nhấn về phía `to` (đen ở nền sáng, trắng ở nền tối) tới khi đạt.
  var toward = function (a: number[], to: number[], ok: (c: number[]) => boolean) {
    var c = a, w = 0;
    while (!ok(c) && w < 1) {
      w += 0.04;
      c = a.map(function (v, i) { return v + (to[i] - v) * w; });
    }
    return c;
  };

  var a = rgb(src);
  var white = [255, 255, 255];
  var ink = [19, 26, 21]; // #131a15, = --foreground nền sáng
  var card = dark ? [21, 26, 23] : white; // --card
  var page = dark ? [13, 17, 15] : [243, 245, 242]; // --background
  var to = dark ? white : [0, 0, 0];

  var s = root.style;
  s.setProperty("--accent-runtime", src);
  s.setProperty("--accent-ink", ratio(a, white) >= ratio(a, ink) ? "#ffffff" : "#131a15");
  s.setProperty("--accent-text", toHex(toward(a, to, function (c) { return ratio(c, card) >= 4.5; })));
  s.setProperty(
    "--accent-graphic",
    toHex(toward(a, to, function (c) { return ratio(c, card) >= 3 && ratio(c, page) >= 3; })),
  );
}
