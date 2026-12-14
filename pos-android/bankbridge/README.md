# TODA Bank Bridge — APK đọc thông báo ngân hàng

APK **riêng**, cài trên **điện thoại chủ quán** (KHÔNG phải máy quầy). Đọc thông
báo đẩy của app ngân hàng rồi báo về POS để **đơn tự chốt, bàn tự dọn**.

## Vì sao có cái này

Bốn đường tự động khác đều tắc hoặc tốn tiền:

| Đường | Kết cục |
|---|---|
| MoMo | Từ chối hộ kinh doanh nhỏ/lẻ |
| SePay | 176.000đ/tháng/chi nhánh |
| PayOS | Miễn phí nhưng **không hỗ trợ Vietcombank** |
| SMS biến động số dư | 11k/tháng chỉ được 20 tin, tin thứ 21 trở đi 770đ → ~265.000đ/tháng |

Thông báo đẩy của app ngân hàng thì **miễn phí và không giới hạn**.

## Vì sao tách khỏi app quầy

Máy quầy là máy dùng chung. Không nên cấp quyền đọc thông báo ở đó, và cũng
không nên bắt máy quầy đăng nhập ngân hàng.

## Nguyên tắc thiết kế

- **Điện thoại KHÔNG bóc tách gì cả** — gửi nguyên văn thông báo về máy chủ.
  Ngân hàng đổi câu chữ thì sửa regex rồi deploy, khỏi build lại APK và cài tay.
- **Chỉ gửi thông báo của đúng app ngân hàng đã khai.** Tin nhắn riêng tư, Zalo,
  mọi thứ khác không bao giờ rời khỏi máy.
- **Hàng đợi ghi xuống đĩa.** Mỗi mục là một lần khách đã trả tiền; mất mạng hay
  bị Android giết tiến trình cũng phải đẩy được sau đó.

## Khoá ký — làm một lần, để về sau cài đè được

Không có khoá cố định thì **mỗi lần cập nhật phải gỡ hẳn app**, kéo theo mất khoá
cầu nối, mất danh sách app theo dõi, mất quyền đọc thông báo. Android báo:

> *"Chưa cài đặt được ứng dụng do gói xung đột với một gói hiện có."*

Đó là do CI tự sinh khoá debug mới mỗi lần chạy. Cách chữa:

### 1. Sinh keystore (chạy trong Git Bash, một lần duy nhất)

Máy không cần Java — dùng OpenSSL, JDK 17 đọc PKCS12 bình thường.

```bash
# Đổi MAT_KHAU_CUA_ANH thành mật khẩu tự chọn (đừng dùng dấu nháy đơn trong đó)
PASS='MAT_KHAU_CUA_ANH'

# ⚠️ MSYS_NO_PATHCONV=1 là BẮT BUỘC trên Git Bash/Windows.
# Thiếu nó, Git Bash tưởng "/CN=..." là đường dẫn và đổi thành
# "C:/Program Files/Git/CN=..." → openssl báo lỗi định dạng subject.
MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -sha256 -days 10000 -nodes \
  -keyout toda-key.pem -out toda-cert.pem \
  -subj "/CN=TODA CAFE/O=TODA/C=VN"

openssl pkcs12 -export -inkey toda-key.pem -in toda-cert.pem \
  -name toda -out toda-bankbridge.p12 -passout pass:"$PASS"

base64 -w0 toda-bankbridge.p12 > toda-bankbridge.p12.b64

rm -f toda-key.pem toda-cert.pem   # dọn file trung gian
```

Kiểm nhanh (alias phải ra `toda`):

```bash
openssl pkcs12 -in toda-bankbridge.p12 -nokeys -passin pass:"$PASS" -info 2>&1 | grep friendlyName
```

Chép base64 thẳng vào clipboard, khỏi mở file:

```bash
cat toda-bankbridge.p12.b64 | clip
```

⚠️ **Cất `toda-bankbridge.p12` ở chỗ an toàn và ĐỪNG bỏ vào repo** (repo công
khai). Mất khoá là vĩnh viễn không cài đè được nữa, phải gỡ cài lại lần nữa.

### 2. Thêm 2 secret trên GitHub

Repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Tên secret | Giá trị |
|---|---|
| `TODA_KEYSTORE_BASE64` | toàn bộ nội dung `toda-bankbridge.p12.b64` |
| `TODA_KEYSTORE_PASSWORD` | mật khẩu vừa đặt |

Chưa thêm secret thì CI vẫn chạy bình thường, chỉ là chữ ký vẫn ngẫu nhiên như cũ.

### 3. Kiểm

Chạy workflow hai lần, xem bước **"In van tay chung chi APK cau noi"** trong log.
Hai lần phải ra **cùng một SHA-256**. Khác nhau là khoá chưa ăn.

> ⚠️ **Vẫn phải gỡ cài đặt MỘT lần cuối.** Bản đầu ký bằng khoá mới vẫn khác chữ
> ký bản đang chạy. Từ bản **thứ hai** trở đi mới cài đè được.

*(APK máy quầy cố ý CHƯA dùng khoá này — đổi chữ ký là mất quyền USB máy in và cờ
Trạm quầy, phải chọn giờ đóng cửa. Khi cần, thêm `apply from: "$rootDir/signing.gradle"`
vào `app/build.gradle`.)*

## Cài đặt

1. **Build**: GitHub Actions → workflow *Build POS Android APK*
   (`.github/workflows/build-apk.yml`) → tải artifact
   **`toda-bank-bridge-apk`** (`bankbridge-debug.apk`).
2. **Lấy chuỗi cấu hình**: POS → **Cài đặt → Chi nhánh** → sửa chi nhánh → bật
   **Cầu thông báo ngân hàng** → bấm **Tạo khóa** → **Lưu** → chép chuỗi cấu hình.
   > ⚠️ Chuỗi chỉ hiện đúng lúc đó. Đóng hộp thoại là không lấy lại được (máy chủ
   > che khóa đi) — phải tạo khóa mới.
3. **Trên điện thoại**: cài APK → mở app → dán chuỗi → **Lưu cấu hình**.
4. Bấm **Bật quyền đọc thông báo** → tìm *TODA Bank Bridge* → bật.
5. Bấm **Tắt tối ưu pin cho app này**.
6. Bấm **Gửi thử** → nhật ký phải hiện `Đã gửi`. Ra `HTTP 401` là sai khóa,
   ra `mất mạng` là sai địa chỉ API.

### Máy Xiaomi / Oppo / Vivo

Mấy dòng này diệt tiến trình nền rất mạnh. Làm thêm:

- Cài đặt → Ứng dụng → TODA Bank Bridge → bật **Tự khởi động**
- Mở trình đa nhiệm → **khoá** app lại
- Cài đặt → Pin → chọn **Không giới hạn** cho app này

Không làm mấy bước này thì app chạy vài tiếng rồi im, và **không báo lỗi gì cả**
— chỉ đơn giản là không đơn nào tự chốt nữa.

### ⚠️ Làm Y HỆT cho app **VCB DigiBiz** (`com.vcb.sme`), không chỉ app cầu nối

Rà 15/12/2026, 30 ngày thật: khúc điện thoại → máy chủ luôn dưới 8 giây, nhưng
khúc **VCB → app DigiBiz trên điện thoại** có **12% thông báo trễ hơn 1 phút**
(có lượt 55 phút; buổi tối 17–20h trễ tới ~30%). Thu ngân chờ không nổi, bấm tay.
Cầu nối chỉ đọc được thông báo SAU khi DigiBiz hiện nó lên — DigiBiz bị hãm thì
cầu nối có khoẻ mấy cũng phải chờ.

- Cài đặt → Ứng dụng → VCB DigiBiz → Tiết kiệm pin: **Không hạn chế**; bật **Tự khởi động**
- **Khoá** DigiBiz trong trình đa nhiệm
- **TẮT** "Tạm dừng hoạt động ứng dụng nếu không sử dụng"
- **Cắm sạc** điện thoại cầu nối suốt giờ bán (đang sạc thì Android không ngủ sâu/Doze)
- Wi-Fi: "Giữ Wi-Fi bật khi ngủ" = Luôn luôn; **tắt** Tiết kiệm pin / Siêu tiết kiệm pin

Từ bản 1.2, mỗi gói gửi kèm `when` (mốc DigiBiz gắn), `charging`, `deviceIdle`,
`powerSave`, `net`; nhịp thở kèm `bankAppBatteryExempt`. Máy chủ ghi cảnh báo
vào log khi DigiBiz chưa được miễn tối ưu pin hoặc máy bật tiết kiệm pin. Đo trễ:
giờ VCB trong nội dung (`lúc dd-mm-yyyy HH:MM:SS`) so với `payload.postedAt`.

## Nhịp thở — chỗ chữa lỗi "chết câm"

Cầu nối chỉ lên tiếng khi có tiền vào, nên **im vì chết** và **im vì vắng khách**
nhìn y hệt nhau. Ngày **04/08/2026 nó im đúng 9 tiếng** (12:51 → 21:38): MIUI đóng
băng tiến trình, hai lượt chuyển khoản lúc 20:40 phải bấm tay, và **không có lỗi
nào được ghi ở đâu cả**.

Ba lớp chữa, đi kèm nhau:

| Lớp | Làm gì |
|---|---|
| `BridgeService` — **dịch vụ nổi** | Neo tiến trình lại để Android không đóng băng. Cái giá là một thông báo thường trực; đổi lại nó cũng là chỗ liếc nhanh xem cầu nối ra sao. |
| **Nhịp thở 5 phút** | Gọi `POST /api/payments/webhooks/bridge-ping` kèm phiên bản APK, số tin đang kẹt, còn quyền đọc thông báo hay không. |
| **Tự nối lại trình nghe** | Mỗi nhịp, nếu còn quyền mà trình nghe chưa nối thì `requestRebind()`. `onListenerDisconnected()` không đủ: Android giết cả tiến trình thì hàm đó **không bao giờ chạy** — đúng lỗ hổng đã làm im 9 tiếng. |

Máy chủ coi là chết sau **15 phút** — tức phải **hụt ba nhịp liền**, để một lần
chập 4G không làm POS báo đỏ oan. Khi đỏ, hộp thoại thanh toán trên POS hiện dòng
cảnh báo để thu ngân biết mà bấm tay.

⚠️ Kiểu dịch vụ nổi là **`specialUse`**, KHÔNG phải `dataSync` — Android 15 chặn
`dataSync` **6 tiếng/ngày**, mà cầu nối phải sống suốt giờ mở cửa. App cài tay,
không qua kiểm duyệt Play, nên `specialUse` dùng được thoải mái.

⚠️ **`versionCode`/`versionName` phải tăng mỗi lần sửa APK.** Điện thoại khai số
này về và nó hiện ở **Cài đặt → Chi nhánh** — quên tăng là mất luôn cách duy nhất
biết máy đang chạy bản nào.

## Tự kiểm

Các dòng đầu trên màn hình phải xanh:

```
✓ Đã cấu hình: https://api...
✓ Đã có quyền đọc thông báo
Đang chờ gửi: 0
Phiên bản: 1.1
```

`Đang chờ gửi` cứ tăng mà không về 0 nghĩa là không gửi được — xem nhật ký.

Trên POS: **Cài đặt → Chi nhánh → Cầu thông báo ngân hàng** hiện *"✓ Cầu nối đang
sống · nghe thấy 3 phút trước · bản 1.1"*. Đây là chỗ chẩn đoán chính thức.

## Ghi chú kỹ thuật

- `BankNotificationListener` bắt cả `EXTRA_TITLE`, `EXTRA_TEXT`, `EXTRA_BIG_TEXT`
  và `EXTRA_TEXT_LINES`. Phần đầy đủ hay nằm ở `bigText`, còn `text` chỉ là dòng
  rút gọn ngoài màn khoá — chỉ đọc `text` là mất mã `TODA-…`.
- `onListenerDisconnected()` → `requestRebind()`. Thiếu chỗ này là app chết câm
  sau mỗi lần Android ngắt dịch vụ.
- Hàng đợi + nhật ký nằm trong `SharedPreferences` (`Bridge.java`), tối đa 200
  mục và 20 dòng nhật ký.
- Thử lại bằng `JobScheduler` (chờ có mạng) và `BOOT_COMPLETED`.
- `allowBackup=false` — máy giữ khóa cầu nối, đừng để lọt vào sao lưu đám mây.
- Máy chủ nhận ở `POST /api/payments/webhooks/bank-push` (tiền vào) và
  `POST /api/payments/webhooks/bridge-ping` (nhịp thở). Cả hai xác thực bằng cùng
  hai header `X-Toda-Branch` + `X-Toda-Bridge-Key`, qua chung một hàm
  `authenticateBridgeCall()` — đừng chép lại chuỗi kiểm tra cho endpoint thứ ba.
- POS đọc trạng thái ở `GET /api/payments/bridge-status` (quyền `payments:read`,
  vì **thu ngân** mới là người cần biết).
- Nhịp thở lưu ở bảng `bridge_heartbeats` (migration `0013`). Cố ý không nhét vào
  `branches.settings`: đó là JSONB người dùng sửa qua giao diện, ghi đè mỗi 5 phút
  là đua nhau với nút Lưu.
