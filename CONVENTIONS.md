# CONVENTIONS.md — Viết code TODA POS thế nào cho đúng chuẩn

> Ba file tài liệu, ba việc khác nhau — đừng chép lẫn nhau:
> - [AGENTS.md](AGENTS.md) = **quy trình** (git, deploy, database, bí mật)
> - [ARCHITECTURE.md](ARCHITECTURE.md) = **bản đồ code** + gotcha đã trả giá
> - **File này = viết code thế nào cho đúng chuẩn**

Dự án có **nhiều agent + nhiều máy** cùng sửa. Không có bản chuẩn thì mỗi agent
nghĩ một kiểu, và những chỗ lệch dưới đây sẽ đẻ thêm.

Mỗi luật ở đây đều kèm **lý do** và **chỗ đã sai thật**. Luật không có lý do là
luật sẽ bị bỏ qua.

---

## 1. Vỏ phản hồi API

Mọi endpoint trả đúng một trong hai dạng:

```ts
{ success: true,  data: ... }
{ success: false, error: { code, message } }
```

### ⚠️ Luật quan trọng nhất: mọi thứ khách cần đọc phải nằm TRONG `data`

`apiFetch` ([apps/web/src/lib/fetcher.ts](apps/web/src/lib/fetcher.ts)) trả về
**đúng `json.data`**. Cái gì để ngoài là **mất trắng**.

**Đã trả giá:** `pagination` từng để ngoài `data`, nên `use-orders.ts` buộc phải
tự viết `fetch` riêng — và bản tự viết đó **thiếu phần tự làm mới phiên**. Hết
hạn token là **riêng trang Đơn hàng chết** trong khi mọi trang khác vẫn chạy,
cực khó đoán nguyên nhân. Đã vá 2026-07-27.

Dạng phân trang duy nhất:

```ts
data: { <tên số nhiều>: [...], pagination: { page, limit, total, totalPages } }
```

`totalPages` **luôn có**, kể cả khi rỗng (`0`) — đừng để bên gọi phải tự đoán.

### Ngoại lệ duy nhất: dữ liệu nhị phân

`POST /api/tts/speak` trả thẳng một khối WAV (`audio/wav`) cho loa trạm quầy —
trình duyệt cần đúng khối tiếng, không bọc JSON được. **Lỗi thì vẫn trả vỏ JSON
bình thường.** Bên web gọi bằng `apiFetchBlob` (cùng file `fetcher.ts`, cùng
đường token + tự làm mới phiên), **không** tự `fetch` tay.

---

## 2. Báo lỗi

**Hiện trạng:** `AppError` có sẵn ở
[middleware/error-handler.ts](apps/api/src/middleware/error-handler.ts) nhưng
mới có `menu`, `inventory`, `branches`, `settings`, `uploads`, `reports` dùng
(30/12/2026) — các route còn lại đang viết tay nhiều chỗ `return c.json({ success: false, ... }, 4xx)`. Dùng sẵn `notFound(khoá)`,
`badRequest(khoá)`, `orNotFound(dòng, khoá)` trong
[lib/branch-scope.ts](apps/api/src/lib/branch-scope.ts), khoá lấy ở `i18n.ts`.

**Luật cho code mới:** lỗi nghiệp vụ thì **ném `AppError(code, message, status)`**.
Lợi: mã lỗi và mã HTTP nằm cùng một chỗ, không lệch nhau.

⚠️ **Cái bẫy đang có:** `BARE_CODES` khớp lỗi bằng cách **so chuỗi**
`err.message`. Service ném `new Error("TABLE_NOT_FOUND")` mà quên thêm mã vào
bảng đó thì ra **lỗi 500 "Lỗi máy chủ"** — người dùng không hiểu gì, còn mình thì
tìm mãi không ra. Nên **service cũng dùng `AppError`**, đừng ném `Error` chuỗi trần.

Không phải sửa lại hết các chỗ cũ. Sửa dần khi có dịp đụng vào file nào.

---

## 3. Đường dẫn & phân quyền

- Đặt tên: `/api/<danh-từ-số-nhiều>`, gạch nối. Con nằm dưới cha:
  `POST /orders/:id/items`.
- Động từ: `GET` đọc · `POST` tạo · `PATCH` sửa một phần · `DELETE` xoá.
  **Không dùng `PUT`.**
- Mỗi route **bắt buộc** khai `requirePermission(...)`.
- Mã (uuid) do máy khách gửi lên thì **phải kiểm có thuộc chi nhánh đang thao tác** trước khi
  đọc hay ghi: `ownRow` / `requireInBranch` trong [lib/branch-scope.ts](apps/api/src/lib/branch-scope.ts).
  Đừng viết lại câu điều kiện `branch_id` + `organization_id` bằng tay.

### ⚠️ Quyền thôi là KHÔNG ĐỦ

`PATCH /tables/:id` (đổi tên bàn — cài đặt, **cho phép** quản lý) và
`PATCH /tables/:id/status` (dữ liệu đang bán, **chặn** quản lý) dùng **chung
quyền** `tables:update`. Nên phải chặn thêm **theo từng đường dẫn** bằng
`blockLiveOps` ([middleware/rbac.ts](apps/api/src/middleware/rbac.ts)).

Route nào **chạm dữ liệu đang chảy** (đơn, bàn, thanh toán, ca) thì gắn
`blockLiveOps`.

### Sửa quyền một vai trò = sửa 3 nơi

1. `PERMISSIONS` — [packages/config/src/index.ts](packages/config/src/index.ts)
2. `allowedPaths` — [(dashboard)/layout.tsx](apps/web/src/app/(dashboard)/layout.tsx) (lọc menu)
3. **Lớp chặn đường dẫn** trong cùng file đó

⚠️ `allowedPaths` **trước đây chỉ lọc menu, không chặn gì** — ẩn mục xong gõ
thẳng `/payments` vẫn vào bình thường. Đã thêm lớp chặn thật (so **tiền tố**, nên
`/settings/floor` tính là `/settings`; có chống lặp vô hạn).

### ⚠️ Ẩn dữ liệu nhạy cảm phải ẩn Ở MÁY CHỦ

Lọc ở giao diện là **vô nghĩa**: dữ liệu vẫn nằm trong bộ nhớ trình duyệt, mở
công cụ nhà phát triển là xem được.

Hai ví dụ thật trong repo:
- `GET /payments/summary` đổi sang đòi quyền `reports:read` — vì **thu ngân và
  phục vụ đều có `payments:read`** để thu tiền, để quyền đó là hở doanh thu cả ngày.
- `GET /tables?layout=1` **thoát sớm** trước khi truy vấn phiên bàn/đơn/món, để
  tên khách và số tiền **không rời máy chủ** cho màn Sơ đồ bàn của quản lý.

---

## 4. Gọi API từ web

- **Luôn dùng `apiFetch`**. Nó lo token, **tự làm mới phiên**, gắn `x-branch-id`.
  Tự `fetch` là mất hết những thứ đó — xem bài học ở mục 1.
- Mọi lệnh gọi gói trong hook `use-*.ts`, **không gọi thẳng trong component**.
- ⚠️ Khoá `queryKey` phải **kèm `branchId`** khi dữ liệu theo chi nhánh, kẻo đổi
  chi nhánh vẫn thấy dữ liệu chi nhánh cũ.
- ⚠️ Hai màn đọc **cùng một bảng nhưng khác mức chi tiết** thì phải dùng **hai
  khoá cache khác nhau**. Ví dụ `useTables` (đầy đủ) vs `useTablesLayout`
  (`["tables-layout"]`, không có dữ liệu khách): dùng chung khoá là bản rút gọn
  đè lên bản đầy đủ, thẻ bàn mất tên khách và số tiền. Đổi dữ liệu thì nhớ **làm
  mới cả hai** (`invalidateTableSetup` trong `use-tables.ts`).

---

## 5. Giao diện

### Dùng đồ có sẵn, đừng vẽ lại

| Cần gì | Dùng cái này |
|---|---|
| Nút gạt bật/tắt | `Switch` — `@restai/ui/components/switch` |
| Ô xám lúc chờ | `Skeleton` — `@restai/ui/components/skeleton` |
| Tiêu đề trang | `PageHeader` — `@/components/page-header` |
| Một dòng cài đặt | `SettingSection` / `SettingRow` / `SettingsSaveBar` — `@/components/settings/setting-row` |
| Tab | `Tabs` — `@restai/ui/components/tabs` |

**Vì sao có mục này:** nút gạt từng bị **chép tay 8 lần** ở 5 file, `Skeleton`
định nghĩa lại **32 file**, thanh tab ở Cài đặt vẽ tay bằng nút bấm trong khi app
có sẵn `Tabs`. Mỗi bản chép một dáng — đó chính là cái làm giao diện trông chắp vá.

**Thêm một cài đặt mới = khai báo, không vẽ lại:**

```tsx
<SettingSection title="…" description="…">
  <SettingRow label="…" help="…">
    <Switch checked={x} onCheckedChange={setX} />
  </SettingRow>
</SettingSection>
```

### Màu

Chỉ dùng **token**: `bg-card`, `text-muted-foreground`, `border-border`, `bg-primary`…
Không màu cứng kiểu `bg-slate-800`. Đổi màu nhấn thì sửa `--accent-runtime`
(globals.css) hoặc `ACCENTS` (theme-store).

**Vàng là tính tiền.** `variant="cta"` / `bg-cta text-cta-foreground` chỉ dùng cho nút
Tính tiền, để thu ngân nhìn vàng là biết nút tiền. Việc khác dùng `bg-primary`.

- Không đặt chữ trắng trên vàng, không dùng chữ vàng trên nền sáng (không đủ tương phản).
- Không viết `bg-cta/90` hay `bg-cta/15`: cần nền vàng nhạt thì dùng `bg-cta-soft`
  (WebView cũ không hiểu `color-mix`, sẽ tô vàng đặc).
- Chữ phụ dùng `text-muted-foreground`; đừng làm mờ bằng `opacity-70` hay
  `text-foreground/65`, trên nền Cloud Dancer sẽ tụt dưới 4,5:1.

### Chữ đa ngôn ngữ

Chỉ dùng `t("khóa")`. **Không viết `lang === "vi" ? … : …`** trong giao diện.
Hiện còn **369 chỗ** viết tay, nặng nhất là `loyalty/_components/programs-tab.tsx`
và `tables/page.tsx` — sửa dần khi đụng vào.

⚠️ Tuyệt đối **không đoán ngôn ngữ bằng cách so chuỗi đã dịch** (kiểu
`t("common.actions") !== "Actions"`). Còn một chỗ như vậy trong
`menu/_components/modifier-group-dialog.tsx`, phải bỏ.

### Vùng bấm trên máy POS

Máy quầy bấm bằng **ngón tay**, không phải chuột. Mọi thứ bấm được phải có vùng
bấm **tối thiểu 44×44px**.

⚠️ **Từ 24/08/2026 mặc định đã đạt chuẩn — đừng ghi đè `h-11` nữa.** Trước đó luật
này chỉ sống ở nơi ai đó *nhớ* ghi đè, vì bản thân component dùng chung không size
nào đạt (`Button` 36/32/40/36, `Input` 36, `SelectTrigger` 36, `TabsList` 36). Nay:

| Component | Hình nút | Vùng bấm |
|---|---|---|
| `Button` default / sm / lg / icon | 40 / 36 / 44 / 40 | **44** (nhờ `tap-44`) |
| `Input` | 44, chữ **16px mọi khổ màn** | 44 |
| `SelectTrigger` / `SelectItem` | 44 | 44 |
| `TabsList` / `TabsTrigger` | 48 / 40 | 40 |

**`tap-44`** (khai ở `globals.css`) nới vùng bấm lên 44×44 bằng lớp giả `::after`
**trong suốt**, nên hình nút và bố cục y nguyên. Đây là bản dùng lại được của thủ
pháp `Switch` (24×44 nhìn thấy, 44×44 bấm được).

Hai chỗ `tap-44` **không** cứu được, phải tăng kích thước THẬT:
1. Nút nằm trong khung `overflow-hidden` → phần nới bị cắt.
2. Hai nút sát nhau mà khoảng cách **nhỏ hơn** phần nới → vùng chồng lấn thuộc về
   nút đứng **sau**, bấm mép nút trước lại ra nút sau. Vì thế các tab dính liền
   nhau dùng `h-10` thật chứ không dùng `tap-44`.

⚠️ Chỗ chật không nhét đủ nút to thì **gom lại**, đừng thu nhỏ. Thẻ bàn chỉ rộng
~166px, 5 nút icon 44px = 220px là tràn — nên 5 nút icon trần đã gom vào một nút
⋮ (`components/actions-menu.tsx`, dùng chung với trang Thực đơn), mỗi mục có cả
icon lẫn **chữ**.

⚠️ **Đừng viết `text-base md:text-sm` cho ô nhập.** Ý gốc là chống iOS tự phóng to
khi gõ (Safari chỉ phóng khi chữ < 16px), nhưng `md:` đo màn hình nên hệ quả là
**máy POS màn to lại có chữ nhỏ hơn điện thoại**. Để `text-base` là xong cả hai.

---

## 6. Năm cái bẫy đã trả giá — đọc kỹ

### 💰 "Còn nợ bao nhiêu" CHỈ được hỏi `dueBreakdown()`

Một câu hỏi, một nơi trả lời. Muốn biết một đơn hay một bàn còn phải trả bao nhiêu
thì gọi `dueBreakdown()` trong `routes/payments.ts` — **tuyệt đối không tự cộng lại
ở chỗ khác**, dù chỉ hai dòng.

Sáng **05/08/2026 bàn 13**: phiếu QR in ra liệt kê **85.000đ** tiền món nhưng dòng
**TỔNG CẦN TRẢ ghi 70.000đ**. Khách chuyển đúng 70.000đ theo tờ phiếu, rồi máy chủ
**từ chối chốt** vì bàn nợ 85.000đ. Bàn treo 31 phút, cuối cùng bấm tay.

Nguyên nhân: **ba** chỗ cùng trả lời câu hỏi đó, mỗi chỗ một kiểu.

| Chỗ | Tính kiểu gì | Ra số |
|---|---|---|
| máy POS gửi lên | đọc bộ nhớ đệm trên máy, có thể đã cũ | 70.000 |
| gom món để in | "cho đơn vào rồi mới trừ tiền" → lấy trọn đơn cuối | 85.000 |
| lúc nhận tiền | tổng nợ cả bàn | 85.000 |

Ba luật rút ra, đừng phá:

1. **Số tiền do máy chủ tính.** Máy khách gửi số nào cũng chỉ để ghi log khi lệch —
   nó đọc từ bộ nhớ đệm nên không đáng tin.
2. **Phiếu in không được tự mâu thuẫn.** `Tạm tính + Thuế = TỔNG CẦN TRẢ`, và
   `subtotal` phải **suy ngược từ** tổng chứ không cộng độc lập.
3. **Vòng lặp "gom tới khi hết tiền" là bẫy.** Kiểm *đơn này có vừa túi không* rồi
   mới lấy, đừng *lấy rồi mới trừ*.

Chốt chặn hiện có, đủ ba lớp: máy chủ tự tính lúc dựng phiếu → `GET /requests/:id`
tự huỷ phiếu khi số tiền đổi (hộp thoại hỏi lại mỗi 5 giây) → lúc tiền về so lần
nữa và bắn `payment:mismatch` cho thu ngân.

⚠️ Chốt chặn đặt ở đường **ĐỌC**, cố ý không gắn vào từng chỗ sửa món. Gắn từng chỗ
thì quên một chỗ là lỗi quay lại, mà quên chỗ nào cũng không ai biết cho tới lúc có
khách chuyển tiền hụt.

### Nút làm ra GIẤY hoặc TIẾNG ở quầy phải được đối xử như nút nguy hiểm

Bấm một nút trên điện thoại mà **máy in ở quầy nhả giấy và loa đọc to lên** thì
đó không còn là thao tác trong màn hình nữa — nó làm phiền cả quán.

**Chiều 20/09/2026:** có người lướt ngược trang Đơn hàng (trang 5→6→7, mỗi trang
2 giây) rồi chạm nhầm nút "In lại phiếu đặt món" trên một đơn của **hôm trước**.
Quầy nhả 2 tờ, loa đọc to, không ai gọi món — cả quán tưởng hệ thống tự đẻ đơn.
Nút đó nằm **sát** nút in hóa đơn, **cùng cỡ `h-10 w-10`, cùng kiểu `ghost`**,
chỉ khác cái icon, và lời nhắc chỉ nằm ở `title` — màn cảm ứng không có chuột
để rê.

Ba luật:

1. **Bỏ hẳn nút ở nơi nó vô nghĩa, đừng thêm câu hỏi xác nhận.** Phiếu đặt món
   chỉ có nghĩa khi ly nước chưa pha; đơn đã thanh toán thì không hiện nút nữa.
   Hộp thoại xác nhận nghe thì an toàn nhưng làm chậm đúng lúc cần nhanh (phiếu
   mất thật), rồi nhân viên bấm bừa cho qua — che lỗi chứ không chữa.
2. ⚠️ **Chặn ở MÁY CHỦ, không chỉ giấu nút.** Máy POS có thể đang mở bản giao
   diện cũ. `POST /orders/:id/reprint` trả `400 ORDER_CLOSED` cho đơn đã đóng.
3. **Tờ giấy phải tự khai nó là gì.** Có `isReprint` → in `*** IN LẠI ***`, có
   `isAddOn` → `*** THÊM MÓN ***`. Sửa là phải sửa **cả ba** bộ dựng phiếu
   (ESC/POS chữ · ESC/POS ảnh · HTML), thiếu một chỗ là máy in kiểu khác mất
   dòng đó. Loa cũng phải xướng (`lib/speech.ts`).

Không đặt nút có hậu quả vật lý **sát** nút vô hại cùng cỡ cùng màu. Khác icon
là không đủ.


### 🔒 Giấu dữ liệu nhạy cảm: chặn theo ĐƯỜNG DẪN, không cắt quyền, không giấu ở giao diện

Ba luật rút ra khi khoá tab Đơn hàng (20/09/2026):

1. ⚠️ **Đừng cắt quyền trong `PERMISSIONS` cho gọn.** Một quyền thường gánh
   nhiều việc: `orders:read` đang đỡ cả `/tables/takeaway`, `/orders/unprinted`,
   `/kitchen/orders`, `reprint`, `print-ack`. Cắt nó khỏi `cashier` là **chết
   POS**. Muốn chặn một màn hình thì viết **middleware theo từng đường dẫn**,
   đúng kiểu `blockLiveOps` / `requireOrdersGate`, rồi gắn lên đúng route đó.
2. ⚠️ **Giấu ở giao diện là KHÔNG giấu gì cả.** `GET /api/orders` trả nguyên cục
   `getTableColumns(orders)` — ẩn tab hay lọc ở client thì dữ liệu vẫn về tới
   máy, mở tab Network là đọc. `allowedPaths` và route guard trong
   `(dashboard)/layout.tsx` chỉ là **tiện lợi**, không phải bảo vệ.
3. **Hai bên phải khớp nhau.** Máy chủ miễn cho ai thì giao diện cũng phải miễn
   đúng người đó (ở đây: `MANAGER_ROLES`), và chưa bật thì cả hai cùng nằm im.
   Lệch nhau là ra cái cửa gõ gì cũng qua — tệ hơn không có cửa, vì nó dạy nhân
   viên rằng khoá ở đây là đồ giả.

Khi làm cơ chế "nhập mã để mở":

- Mã **băm** (`hashPassword`, argon2), **không bao giờ** lưu mã thật, và thêm
  vào khuôn che của `branch-secrets.ts` để nó không rời máy chủ.
- Đường **đặt mã** phải ở quyền CAO HƠN người bị khoá. Đừng nhét vào
  `PATCH /settings/branch` — `settings:update` thì `branch_manager` cũng có.
- Vé mở khoá là **vé riêng, ngắn hạn**, claim có `purpose` và **phải kiểm
  `purpose`** — cùng một khoá ký thì access token thường cũng lọt qua cửa.
  Đừng nhét claim vào access token: nó làm mới mỗi 15 phút, claim sẽ rụng.
- Vé giữ ở đâu = luật vận hành. **Trong RAM** = mỗi lần vào phải nhập lại;
  `persist` xuống localStorage = nhớ theo thiết bị. Chọn rồi thì ghi rõ lý do,
  đừng để người sau "tiện tay" thêm `persist`.
- **Chống dò mã đếm theo TỪNG NGƯỜI, không theo IP** — cả quán chung một địa
  chỉ mạng, đếm theo IP là một người gõ sai vài lần thì khoá cả quán.
- ⚠️ **Thêm header mới ở `apiFetch` thì PHẢI khai vào `allowHeaders` của CORS**
  (`apps/api/src/app.ts`). Trình duyệt hỏi trước rồi mới gửi; header lạ là nó
  chặn **ngay tại máy**, không gói tin nào tới máy chủ — giao diện chỉ thấy
  `Failed to fetch`, không có mã lỗi nào để lần ra.
  ⚠️ **Thử bằng curl hay script chạy trên máy chủ sẽ KHÔNG bắt được lỗi này** vì
  đường đó không đi qua CORS. Phải thử preflight thật:
  `curl -X OPTIONS <url> -H "Origin: <web>" -H "Access-Control-Request-Headers: <header mới>"`
  rồi soi `Access-Control-Allow-Headers` trong câu trả lời.


### 🖨️ Đường in phải có XÁC NHẬN — cấm `return true` khi chưa biết kết quả

Máy bấm đơn KHÔNG in phiếu. Máy chủ phát `order:new`, **Trạm quầy** nghe rồi tự
in. Cả chuỗi đó đi qua WebSocket + Redis pub/sub: **không lưu lịch sử, không
hàng đợi, không thử lại**. Rớt một nhịp là mất phiếu vĩnh viễn.

**Sáng 03/09/2026** mất phiếu cả hai kiểu (mất hẳn đơn; đơn 3 ly ra 1 tờ) mà
**không truy được đơn nào**, vì chẳng có chỗ nào ghi lại. Ba luật rút ra:

1. **Ghi lại mọi lượt in.** Trạm quầy in xong phải gọi
   `POST /api/orders/:id/print-ack`, **kể cả khi hỏng**. Không có dòng trong
   `order_prints` = **chưa in**.
2. ⚠️ **Không hàm in nào được `return true` khi chưa biết giấy có chạy ra không.**
   Bản cũ của cầu in USB khai `printBase64` là `void` rồi vứt kết quả — mất máy
   in, mất quyền USB, gửi lỗi đều chỉ hiện Toast 2 giây rồi thôi, còn web thì
   luôn tin là đã in. Đó là gốc của toàn bộ sự im lặng.
   Cầu in nay trả `boolean`; **`undefined` = APK cũ, phải coi là thành công**,
   kẻo máy chưa cài bản mới bị coi như hỏng hết rồi rơi xuống in trình duyệt.
3. **Có lưới an toàn, đừng tin đường phát tin.** `GET /api/orders/unprinted` +
   vòng đòi phiếu 45 giây ở trạm quầy. Chống trùng dựa vào **sổ ở máy chủ**,
   KHÔNG phải tập trong RAM — F5 một cái là tập kia trắng.
   ⚠️ Luôn có **chặn trên theo thời gian** (đang để 20 phút). Sổ trống không có
   nghĩa là chưa in: thiếu chặn trên là lần deploy đầu máy quầy in xối xả cả
   trăm phiếu từ đầu ca.

Kèm hai bẫy cùng họ:

- Trạm quầy chống in trùng theo `reprintToken || addOnId || orderId`. Muốn phát
  lại một phiếu thì **phải có khóa mới** — dùng lại `orderId` là bị nuốt im
  lặng. Và **đừng mượn `addOnId`**: nó làm phiếu in ra ghi "THÊM MÓN" sai sự thật.
- Máy chủ cho client vào phòng của **MỌI chi nhánh trong token**
  (`ws/handlers.ts`). Gói tin in phải kèm `branchId` và trạm quầy phải tự lọc,
  kẻo quầy chi nhánh này in luôn phiếu chi nhánh kia.

Báo lỗi in **không được dùng toast** — máy quầy không có ai ngồi canh màn hình.
Phải là khối chặn ngang, bấm mới tắt.


### `sm:` / `md:` đo MÀN HÌNH, không đo khung chứa

Trong hộp thoại, thẻ, ngăn bên — chúng là **sai công cụ**. `DialogFooter` xếp nút
ngang bằng `sm:flex-row`; máy POS màn rộng nên `sm:` bật, trong khi hộp thoại chỉ
`max-w-md`. Nhồi 3 nút vào là tràn ra ngoài.

**Đúng:** hộp thoại ≥3 nút thì xếp **dọc** bằng `<div className="flex flex-col gap-2">`,
đừng sửa `DialogFooter` dùng chung.

### Khoá một chiều `overflow` thì chiều kia TỰ thành `auto`

Luật CSS. Hậu quả đã gặp **2 lần**:
1. `DialogContent` có `overflow-y-auto` → trượt ngang được → **cắt cụt chữ mà im
   lặng**, mất số tiền Tổng cộng trên máy POS mà không ai biết.
2. `<main>` có `overflow-y-auto` → thành khung cuộn ngang → `scrollIntoView`
   **cuộn mọi khung cha** nên kéo lệch NGANG cả trang.

**Đúng:** thêm `overflow-x-hidden` cho hộp thoại. Trong khung trượt ngang thì đặt
thẳng `scrollLeft`, **không dùng `scrollIntoView`**:

```ts
box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
```

⚠️ Đừng vá bằng `overflow-x-hidden` cho `<main>` — sẽ cắt cụt các trang có bảng rộng.

Hàng "nhãn — số tiền": `min-w-0` cho nhãn + `shrink-0` cho số, để nhãn co trước
và **số tiền không bao giờ bị đẩy ra ngoài**. `SettingRow` đã làm sẵn.

### `h-screen` / `100vh` nuốt mất hàng cuối trên Android

Dùng **`h-dvh`**, và đệm dưới phải cộng `env(safe-area-inset-bottom)`.

### `dark:` từng ăn theo hệ điều hành

Tailwind v4 mặc định cho `dark:` chạy theo `prefers-color-scheme`, nhưng app đổi
giao diện bằng **nút Sáng/Tối riêng** (class `.dark` trên thẻ gốc). Đã khai
`@custom-variant dark (&:where(.dark, .dark *));` ở đầu `globals.css` — **đừng xoá**,
xoá là 236 chỗ `dark:` lại chạy sai.

---

## 7. PWA & máy POS Android

⚠️ Đổi chiến lược cache trong `apps/web/public/sw.js` thì **phải tăng số bản**
`toda-pos-shell-vN`, kẻo máy đã cài PWA giữ mãi bản cũ.

Deploy web xong máy POS báo **"Failed to load chunk"** = kẹt cache, không phải máy
hỏng. App đã tự chữa; máy kẹt từ trước bản vá thì xoá bộ nhớ đệm app bằng tay.
Chi tiết ở [ARCHITECTURE.md](ARCHITECTURE.md) mục 8.

---

## 8. Còn nợ (sửa dần, không làm một lần)

| Việc | Quy mô |
|---|---|
| 369 chỗ `lang === "vi"` → `t()` | ~25 file, làm theo từng file khi đụng vào |
| ~97 chỗ báo lỗi viết tay → `AppError` | 13 route, làm dần |
| 30 file còn tự định nghĩa `Skeleton` | thay khi đụng vào |
| 3 chỗ còn `role="switch"` vẽ tay → `Switch` | connections, device-tab, tables |
| Món tùy chọn (`menu/_components/`): nút ↑↓ chép đôi ở 2 chỗ, ô tích thô của trình duyệt, min/max không chặn cấu hình vô lý (tối thiểu 2 mà tối đa 1), đoán ngôn ngữ bằng so chuỗi | một đợt riêng |
| `kitchen/page.tsx` chưa dùng `PageHeader` | cố ý hoãn — bố cục full-height, mà KDS đang tắt |
