# ARCHITECTURE.md — Bản đồ codebase TODA POS

> Mục đích: đọc file này thay vì quét cả code mỗi lần. Khi sửa, ĐỌC file này trước rồi nhảy
> thẳng tới file liên quan. Kèm theo [AGENTS.md](AGENTS.md) (quy trình git/deploy) và
> [DEPLOY.md](DEPLOY.md) (hướng dẫn dựng VPS). **Cập nhật file này mỗi khi thêm tính năng/đổi cấu trúc.**

## 1. Stack & hạ tầng

- **Monorepo** Bun + Turborepo. `apps/api` (Hono/Bun, :3001, WebSocket `/ws`), `apps/web` (Next.js 16 App Router, :3000), `packages/{db,validators,config,ui,types}`.
- **DB:** PostgreSQL 17 + Redis 7 (Drizzle ORM).
- **Deploy:** Docker Compose + **Caddy** (auto-HTTPS) trên VPS **14.225.212.172** (`/root/toda-pos`). Domain nip.io: web `https://pos.14.225.212.172.nip.io`, api `https://api.14.225.212.172.nip.io`.
- **Git nguồn:** GitHub `toantran9999-beep/automatic-carnival`, nhánh `master`. Quy tắc phối hợp nhiều phiên Claude ở `AGENTS.md` (Codex không còn dùng từ 28/09/2026; các dòng "Codex" bên dưới là lịch sử ai làm phần nào).

## 2. apps/api/src — Backend

| Đường dẫn | Nội dung |
|---|---|
| `index.ts` | `Bun.serve` :3001, nâng cấp WS tại `/ws`, graceful shutdown. |
| `app.ts` | Mount tất cả route Hono + CORS (`CORS_ORIGINS`) + rate-limit. |
| `routes/` | `auth, orgs, branches, menu, tables, spaces, orders, payments, inventory, staff, reports, settings, uploads, ai-images, shifts, tts…` (kitchen/loyalty/coupons/customer đã gỡ 28/10/2026; `invoices`, duyệt phiên khách, gán phục vụ cho bàn gỡ 14/12/2026, bảng DB `invoices`/`table_assignments` vẫn còn, rỗng). |
| `services/` | `order.service` (tạo đơn + trừ kho + snapshot unit + hủy đơn), `session.service` (phiên bàn: create/approve/end), `inventory.service`. |
| `middleware/` | `auth` (JWT), `tenant` (đọc `x-branch-id` → tenant), `rbac` (`requirePermission`), `error-handler`, `rate-limit`. |
| `lib/` | `r2` (`storeUpload`/`deleteUpload` — R2 nếu cấu hình, ngược lại lưu cục bộ volume), `i18n` (`t(c,key)`), `logger`, `redis`, `id`, `timezone`. |
| `ws/` | `manager` (publish theo channel `branch:<id>`), `handlers`. |

**Quy ước route:** mỗi route tự gắn `authMiddleware + tenantMiddleware`. Phân quyền: `requirePermission("menu:read"...)`. Phạm vi chi nhánh qua header `x-branch-id`; report hỗ trợ `?allBranches=true` cho org_admin/super_admin (`reports.ts` → `resolveReportScope`).

## 3. apps/web/src — Frontend

| Khu vực | Đường dẫn |
|---|---|
| Root redirect | `app/page.tsx` (đã login → `/dashboard`, chưa → `/login`). |
| Layout gốc | `app/layout.tsx` (font **Be Vietnam Pro**, PWA manifest, script no-flash theme, đăng ký SW). |
| PWA | `app/manifest.ts`, `public/sw.js`, bộ icon `public/icon-*.png` (sinh từ `logo/logoden.png` bằng `scripts/build-brand-assets.ps1` — đổi icon thì PHẢI tăng số bản cache trong `sw.js`). |
| Theme tokens | `app/globals.css` (biến shadcn + `--accent-runtime` đổi màu nhấn runtime). |
| Dashboard layout | `app/(dashboard)/layout.tsx` — sidebar nav, **`allowedPaths` theo vai trò**, branch switcher, ThemeSwitcher, ClockNow, nút thu gọn. |
| Bảng điều khiển | `app/(dashboard)/dashboard/page.tsx` — chỉ quản lý thấy; số liệu từ `/api/reports/overview` (+ `/api/orders?limit=6`, `/api/inventory/alerts`). Hook `use-dashboard` giữ số cũ khi tải lỗi (`placeholderData`) → trang hiện thanh "Chưa tải được số liệu mới" + làm mờ số cũ, có nút Thử lại. `_components/`: `kpi-cards` (4 ô bấm được, so **hôm qua cùng giờ** = `yesterdaySameTime`/`deltas`), `attention-strip` ("Cần kiểm tra": bàn CHƯA IN = `today.unprintedTables` — cùng điều kiện `printIssue` ở `routes/tables.ts`; đơn đang mở; tồn thấp/âm kho), `revenue-week-chart` (hôm nay nét đứt), `hourly-chart` (giờ đang chạy sọc; cộng các giờ phải = doanh thu hôm nay), `payment-donut` (vỏ + dòng đối chiếu tổng thu = doanh thu; phần vẽ ở `components/payment-breakdown`), `recent-orders-card`, `top-items-today`, `shift-status-card`, `order-mix-card`, `low-stock-card`, 2 dialog bàn/mang về đang mở. |
| Mảnh dùng chung trang xem số | `components/chart-card.tsx` (`ChartCard`, `ChartTooltipBox`, `CheckLine` ✓/≠, `Pill`, `compactMoney`) + `components/payment-breakdown.tsx` (bánh conic-gradient + danh sách, màu CỐ ĐỊNH theo phương thức, xếp dọc/ngang theo **container query** — thẻ cha phải có `@container`). Bảng điều khiển + Báo cáo cùng dùng — sửa một chỗ, đừng chép riêng. |
| Báo cáo | `app/(dashboard)/reports/page.tsx` — `/api/reports/sales` + `/top-items` + `/export` (Excel) + lịch sử ca. Nút khoảng nhanh (nút đang dùng được tô; mặc định = "7 ngày qua") + chọn ngày tuỳ ý (bấm Áp dụng). Lỗi khi chưa có số → khối lỗi (bộ lọc vẫn dùng được); lỗi khi đã có số → giữ số cũ, làm mờ, thanh báo. `_components/`: `report-stats` (TB mỗi ngày bán chia cho số ngày CÓ BÁN = tổng `weekday[].days`, không chia độ dài khoảng), `sales-chart` (điểm hôm nay/tháng này nét đứt; máy chủ KHÔNG điền 0 ngày trống), `payment-methods-chart` (đối chiếu với `liveRevenue`, KHÔNG `totalRevenue`), `weekday-chart` (ẩn khi < `WEEKDAY_MIN_DAYS`=14 ngày có bán, tuần bắt đầu T2), `top-items-list`, `shift-history-list` (30 ca gần nhất, không theo bộ lọc ngày). |
| Đơn hàng | `app/(dashboard)/orders/page.tsx` (bọc `OrdersGate`) — thanh lọc: ô tìm (300ms → `q` tìm **trên máy chủ**: số phiếu "7"="07", số bàn, tên khách) + Ngày (mặc định **Hôm nay**) / Trạng thái / Loại / Phiếu in / Thanh toán + chip "Đang lọc" gỡ từng cái. Bấm dòng mở chi tiết: màn ≥1280px là **khung bên cạnh** (nút thao tác đặt NGAY DƯỚI tiêu đề — để ở đáy là bị thanh điều hướng dưới che), hẹp hơn là hộp thoại. `_components/`: `orders-table` (bảng `@container`, ≥56rem đủ cột, hẹp xếp khối; **không còn nút trên dòng** — vụ chạm nhầm in lại 20/09), `order-detail` (`OrderDetailBody` dùng chung cho khung & hộp thoại: người/giờ mở đơn, món + món gọi thêm, các lần thu, **Sổ in**, Hủy đơn; nút Tính tiền / Thêm món (mang về) / In hoá đơn / In lại phiếu (chỉ đơn chưa đóng & chưa thu đủ) / Chuyển trạng thái — quản lý chỉ thấy In hoá đơn), `order-badges` (pill Đơn / Phiếu in / Thanh toán), `void-order-section`. API: `GET /api/orders` nhận thêm `state=open`, `type`, `q`, `print=unprinted|ok`, `pay=unpaid|<method>` và trả thêm `kitchen_print`, `print_tracked`, `pay_methods`; `GET /api/orders/:id` trả thêm `prints` (sổ `order_prints`). ⚠️ "CHƯA IN" chỉ tính đơn tạo SAU dòng sổ in đầu tiên (`print_tracked`), bỏ đơn huỷ và đơn < 45 giây. |
| Thanh toán | `app/(dashboard)/payments/page.tsx` = **Sổ tính tiền** (Đợt 3, 19/12/2026; chỉ quản lý — máy chủ đòi `reports:read`). Mỗi dòng là MỘT lần tính tiền (đơn trả nửa tiền mặt nửa CK ra 2 dòng, dòng lẻ ghi "trên <tổng đơn>"). Ô tổng đầu trang (`_components/ledger-summary`: Tổng + Tiền mặt / Thẻ / Chuyển khoản [+ Khác]) tính trên cả khoảng ngày, **không nhảy theo bộ lọc**; bấm ô = lọc theo phương thức; khoản trả lại khách (đơn huỷ) và khoản đang chờ ghi riêng, không cộng vào tổng. Lọc: tìm số phiếu / nội dung chuyển khoản + Ngày (Hôm nay / Hôm qua / 7 ngày / Tháng này / Tuỳ chọn — **không có Mọi ngày**) / Phương thức / Trạng thái. `_components/ledger-table` (`@container`, ≥52rem đủ cột). Bấm dòng mở đơn bằng `OrderDetailBody` của trang Đơn hàng (chỉ xem + In hoá đơn; in qua hook chung `orders/_components/use-print-order-receipt`). API: `GET /api/payments?startDate&endDate&method=cash|card|transfer|other&status&q&page&limit` → `{payments, pagination, summary}` (ngày giờ VN, `method::text`). Đã gỡ: `GET /api/payments/summary`, nút "Tạo thanh toán" (quản lý bị `blockLiveOps`), hộp in hoá đơn Peru (boleta/RUC). `payment-dialog.tsx` còn ở đây vì trang Đơn hàng dùng. |
| POS | `app/(dashboard)/pos/page.tsx` + `_components/`: `product-grid`, `cart-sidebar`, `modifier-dialog`, `pos-payment-dialog`, `success-dialog`. URL: `?takeout=1`, `?addToOrderId=`. (`?tableId=&pay=1` còn chạy cho link cũ nhưng không nút nào dẫn tới nữa — thanh toán bàn mở ngay tại màn Bàn ăn.) |
| Bàn ăn | `app/(dashboard)/tables/page.tsx` + `_components/`: `grid-view`, `table-card`, `table-operations-dialog` (gộp/tách/chuyển — Codex), `space-management`, `floor-planner-view` (`FloorLiveMap` = sơ đồ sống ở Bàn ăn, chạm bàn mở POS, KHÔNG kéo được; `FloorPlannerView` = màn sắp chỗ ở `settings/floor`, kéo thả bám lưới 20px, chạm = sửa bàn), `plan-canvas` (khung chung: kéo nền, 2 ngón phóng, tự vừa khung ≥80%; bàn ở (0,0) = CHƯA XẾP CHỖ, dồn thành hàng riêng chỉ để hiện — kéo thả không bao giờ ghi về (0,0)). Bản cũ dự phòng: `tables/_legacy/` + `pos/_components/_legacy/`, bật theo máy qua `lib/ui-fallback.ts` — tạm, gỡ khi Đợt 2 ổn. |
| Thực đơn | `app/(dashboard)/menu/page.tsx` (3 tab Món · Danh mục · Tùy chọn, Đợt 4 — 20/12/2026) + `_components/`: `items-tab` (bảng món, công tắc Đang bán tại dòng, lọc trạng thái + danh mục, tìm bằng `lib/menu-search`, sắp thứ tự theo danh mục), `categories-tab` (⚠️ chặn xoá danh mục còn món vì máy chủ `onDelete: cascade` xoá luôn món), `modifier-groups-panel` (thẻ nhóm, "dùng cho N món" đếm từ `/item-modifier-groups` của POS), `product-dialog` (khung sửa + xem trước thẻ POS; gắn/gỡ nhóm chỉ ghi khi Lưu, gắn được lúc tạo món; giá chỉ nhận chữ số đồng), `category-dialog`, `modifier-group-dialog` (logic giữ nguyên), `image-upload-button`, `menu-shared`. Không thêm API. |
| Kho hàng | `app/(dashboard)/inventory/page.tsx` (5 tab Tồn kho · Nhập · Xuất · Biến động · Công thức, Đợt 4 — 22/12/2026) + `_components/`: `stock-shared` (⚠️ `stockState` tách Âm kho / Hết / Dưới tối thiểu / Không theo dõi; `signedQty` phải khớp `movementSign()` bên API; `exactQty` không làm tròn), `items-tab`, `item-panel` (khung bên ≥1280px, còn lại hộp thoại), `movements-tab` (lọc theo nguyên liệu do máy chủ, tối đa 50 dòng; hiện `notes` = món nào trừ), `stock-cart` + `item-picker` + `receive-tab` / `issue-tab` (phiếu đang soạn giữ ở `page.tsx`, qua tab khác không mất), `recipes-tab`, `recipe-dialog`, `item-dialog`. `?loc=can-xem` (từ Bảng điều khiển) mở sẵn bộ lọc Âm kho. Không thêm API, không quy đổi đơn vị, không sửa thẳng tồn. |
| Khác | `orders, staff, payments, reports, settings, connections`. |
| Khách QR | **Đã gỡ 28/10/2026** (0 đơn khách tự gọi từ 30/07). Đặt món qua app sẽ viết MỚI, không dựa code cũ. |
| Components dùng chung | `print-ticket` (phiếu bếp + in Android), `station-provider` (nghe `order:new` → tự in tại quầy), `station-toggle` (bật/tắt Trạm quầy theo thiết bị), `theme-switcher`, `brand-logo` (logo quán, dùng ảnh gốc làm mặt nạ + `currentColor`), `clock-now`, `sw-register`, `page-header`, `confirm-dialog`. |
| Stores (Zustand) | `auth-store`, `cart-store`, `customer-store`, `lang-store`, `theme-store`, `station-store` (cờ Trạm quầy + chuông, lưu theo thiết bị). |
| Hooks | `use-menu`, `use-tables`, `use-orders`, `use-payments`, `use-reports`, `use-dashboard`, `use-settings`, `use-uploads`, `use-ai-images`, `use-inventory/staff`, `use-websocket`, `use-auth`. |
| Lib | `api-client`, `fetcher` (`apiFetch` tự gắn `x-branch-id`), `translations` (VI/EN), `utils` (`formatCurrency`). |

## 4. packages

- **db** — `schema/{enums,tenants,auth,tables,menu,orders,loyalty,inventory,payments,staff,coupons,register}.ts`; `drizzle/` migrations + `meta/`; `seed.ts` (⚠️ TRUNCATE toàn bộ rồi seed — KHÔNG chạy trên prod); `migrate.ts`; `setup-coffee-modifiers.ts` (script một lần dựng nhóm tùy chọn cà phê + gộp "(nhẹ)").
- **validators** — `index.ts` (zod schema cho mọi input).
- **config** — `index.ts` chứa **`PERMISSIONS`** (quyền theo vai trò) + state machine trạng thái đơn.
- **ui** — shadcn components. **types** — kiểu WS dùng chung.
- **postcss-compat** (`packages/postcss-compat/`) — plugin PostCSS nội bộ **`@restai/postcss-compat`**, hạ cấp CSS build cho WebView cũ trên máy POS Android. Chi tiết ở mục 7.

## 5. Mô hình dữ liệu — điểm cần nhớ

- Đa tenant: `organizations → branches`; mọi bảng nghiệp vụ có `branch_id` + `organization_id`. `user_branches` (n-n) gán nhân viên ↔ chi nhánh.
- `branches.settings` (jsonb) chứa flag: `print_mode` (combined/per_item), `print_driver` (browser_print/rawbt_intent/android_bridge), `inventory_enabled`. (`waiter_table_assignment_enabled` cũ có thể còn trong jsonb của chi nhánh, không ai đọc nữa.)
- `menu_items.unit` (ĐVT), `order_items.unit` (snapshot). `modifiers.price` cho phép **âm** (giảm giá). `modifiers.sort_order` + `modifier_groups.sort_order` (thứ tự nhóm/tùy chọn). `menu_item_modifier_groups` = bảng nối (item ↔ nhóm).
- `table_session_events` = nhật ký gộp/tách/chuyển/void bàn (action: transfer/merge/split/void).
- Tiền lưu **cents** (×100). VAT inclusive 10% (`branches.tax_rate=1000`).

### Migrations
| File | Nội dung |
|---|---|
| 0000, 0001 | Toàn bộ schema gốc (34 bảng). |
| 0002 | `table_session_events` (Codex). |
| 0003 | `menu_items.unit` + `order_items.unit`. |
| 0004 | `modifiers.sort_order` + `order_item_modifiers.modifier_id` FK → ON DELETE SET NULL (để xóa nhóm/modifier không vướng đơn cũ). |
| 0005 | `modifier_groups.sort_order`. |
| 0006 | `payment_requests` + `payment_webhook_events` cho QR chuyển khoản tạm tính 60 phút và đối soát webhook SePay. |
| 0007 | `register_shifts` (ca bán hàng tại quầy) + unique index 1 ca mở/chi nhánh (`WHERE status='open'`). |
| 0008 | `custom_order_items` — món nhập tay ngoài thực đơn. |
| 0009 | `shift_day_summary`. |
| 0010 | `shift_order_seq` — số phiếu đếm theo ca (01, 02…). |
| 0011 | `sales_history_daily` / `sales_history_items` — nhập 359 ngày từ POS cũ (`bigint`, đơn vị xu). |
| 0012 | `orders.created_by` + `order_items.created_by/created_at` — ghi ai order, giờ order. |
| 0013 | `bridge_heartbeat` — cầu thông báo ngân hàng. |
| 0014 | Kho hàng: barcode/`pack_size`, `recipe_ingredients`, `modifier_ingredients` (định lượng theo tùy chọn). |
| 0015 | Tùy chọn kiểu **gõ số**: `modifiers.input_type/unit/min_value/max_value/default_value`, `order_item_modifiers.input_value`, `modifier_ingredients.value_mode`. |
| 0016–0017 | `order_prints` (sổ in), `modifiers.shots/shot_bean_id` (giá shot hạt đắt). |
| 0018 | `inventory_items.track_stock` — mặt hàng **không theo dõi tồn** (nước đá, nước lọc, hạt rang tạm thời): vẫn ghi `consumption` để tính giá vốn, nhưng `current_stock` đứng yên (cả lúc trừ đơn lẫn hoàn kho khi hủy đơn), ra khỏi `/alerts` và kiểm kê. |

> Nguồn sự thật về danh sách migration là `packages/db/drizzle/meta/_journal.json` — bảng trên chỉ để tra nhanh.

> ⚠️ **Kiểm trạng thái bằng BẢN CHỤP đọc từ trước = không chặn được gì.** Mọi chỗ "đọc rồi mới ghi" trên đường tiền phải khoá dòng (`FOR UPDATE`) hoặc dùng `UPDATE … WHERE <điều kiện> RETURNING`. Đã trả giá 1,67 triệu vì chỗ này.

> ⚠️ `drizzle-kit generate` đôi khi sinh dư (re-create bảng đã có) do snapshot lệch → **rút gọn migration chỉ giữ ALTER cần thiết** + thêm `IF EXISTS/IF NOT EXISTS`.

## 6. TÍNH NĂNG đã làm (log)

- **Cầu nối ngân hàng: rà 30 ngày + APK 1.2** (15/12/2026): điện thoại → máy chủ 431/431 gói, ≤8 giây; 30 lượt chuyển khoản phải bấm tay. ① 16 lượt do kênh VPBank/Kienlong viết mã bằng **dấu cách** (`…VPBKI2RQCK9K.TODA 18 O2YGAH.2026…`) → `extractPaymentCodes()` thêm regex thứ hai dựng lại `TODA-<số>-<6 ký tự>`; phát lại toàn bộ 431 thông báo thật: 16/16 ra đúng phiếu đúng số tiền, 415 ca còn lại y như bản cũ. ② ~10 lượt do **VCB → app DigiBiz trễ** (12% trễ >1 phút, tối tới 30%) — ngoài tầm code, checklist cài đặt máy ở `pos-android/bankbridge/README.md`. ③ APK 1.2 (`versionCode 3`): mọi lần đẩy hàng đợi qua **một luồng** `Bridge.flushAsync` (bản 1.1 mỗi thông báo một `new Thread` → gửi đôi 171 lượt + `remove(0)` có thể xoá mục chưa gửi), chống trùng theo nội dung khi enqueue, gói kèm `when/charging/deviceIdle/powerSave/net` để tách trễ do VCB hay do máy. Nhịp thở kèm `bankAppBatteryExempt`, máy chủ chỉ `logger.warn` khi xấu (không lưu bảng).

- **Chặn ghi thu tiền HAI LẦN** (24/08/2026, `27aa91b`): Android đẩy lại cùng một thông báo ngân hàng, hai lượt cách nhau vài phần nghìn giây cùng đọc thấy phiếu `pending` → cả hai cùng ghi một khoản thu đủ. 58 đơn, 1.673.000đ tiền chuyển khoản ảo (31/07–24/08). Vá bằng **chốt nguyên tử** trong `finalizePaidRequest`: `UPDATE payment_requests SET status='paid' WHERE id=? AND status='pending' RETURNING` — khoá dòng, lượt thua trả `null` và **không** chạy side effects, **không** phát `payment:confirmed`. Cùng đợt: `logWebhookEvent` chuyển sang `onConflictDoNothing`; đường thu tay tách `insertManualPayment()` có `SELECT … FOR UPDATE`; Bảng điều khiển + Báo cáo dùng chung dòng đối chiếu ✓/≠ (nay là `CheckLine` trong `components/chart-card.tsx`; `payment-reconcile.tsx` gỡ 16/12/2026). Đã dọn 62 dòng trùng, sao lưu ở `/root/toda-pos/backups/`.
- **Tùy chọn kiểu "gõ số"** (migration 0015): mục `input_type='number'` cho nhân viên gõ con số lúc bán — "Đường 13g" — vì 5 mức bấm sẵn không diễn tả hết yêu cầu khách. **Điểm mấu chốt: máy chủ ghép sẵn con số vào bản chụp `order_item_modifiers.name`**, nên toàn bộ đường in và hiển thị không phải sửa gì. Hàm ghép tên `modifierLabel()` nằm ở `packages/config` (một bản cho cả api lẫn web). Kho trừ **đúng số gõ** qua `modifier_ingredients.value_mode='absolute'` + bước 4 của `resolveIngredientAmounts` (đặt đè, không cộng — đường nền 7g mà cộng 13 sẽ ra 20g). Chỉ nhân viên POS gõ được: màn khách lọc `input_type='number'`, và `createOrder` nhận cờ `allowNumericInput=false` cho đường khách quét QR.
- **Việt hóa** + mặc định VN (timezone Asia/Ho_Chi_Minh, VND, VAT 10%).
- **In phiếu tách/gộp** (`branches.settings.print_mode`) — `print-ticket.tsx`; phiếu kiểu **"PHIẾU ĐẶT ĐỒ"** (iPOS): tiêu đề + MANG VỀ/BÀN + Giờ/Ngày/Nhân viên/STT + bảng `SL | Tên món | ĐVT` + footer Toda Café.
- **In trên Android**: KHÔNG dùng iframe ẩn (Chrome Android in nhầm trang app) → chèn phiếu + `@media print` ẩn app, `window.print()` top-level (`isAndroid()` trong print-ticket).
- **PWA** cài được (manifest + SW cache shell, KHÔNG cache `/api/`). **iOS safe-area**: header/nav/drawer chừa `env(safe-area-inset-*)`.
- **POS mobile** (giỏ dạng sheet) + **tối ưu màn ngang** (bỏ tiêu đề thừa, danh mục cuộn ngang, nhiều cột, ảnh thấp). Lọc danh mục client-side + badge đếm + placeholder thương hiệu.
- **Báo cáo đa chi nhánh** (`?allBranches=true`, breakdown theo chi nhánh) cho org_admin/super_admin.
- **Theme** Sáng/Tối + 4 màu nhấn (matcha/vàng Đông Dương/terracotta/xanh ngọc) — `theme-store` + `--accent-runtime`. Logo quán `brand-logo` (tự đổi màu theo nền nên hợp với mọi màu nhấn), đồng hồ realtime.
- **Bàn ăn rework**: bàn có đơn → **Thanh toán** (mở hộp thoại ngay tại màn Bàn ăn, từ 26/11/2026) hoặc **Hủy bàn** (`PATCH /api/tables/sessions/:id/void` — hủy đơn chưa-TT + free bàn + log). Khu **"Mang về"** thẻ động (`GET/PATCH /api/tables/takeaway`). Ẩn QR khách. **Phân quyền cấu trúc bàn** (thêm/sửa/xóa) chỉ admin/quản lý (`canManageTables`).
- **Codex**: gộp/tách/chuyển bàn (`table_session_events`) + **tạo ảnh AI** cho món (`routes/ai-images.ts`, fal.ai/OpenAI, lưu volume `/uploads`).
- **Đơn vị tính (ĐVT)** cho từng món (ô ở product-dialog → in trên phiếu).
- **Modifier thông minh**: tách nhóm **Độ đậm/Đá/Đường/Sữa/Loại hạt**; "(nhẹ)" gộp vào Độ đậm; giá **+/-** (giảm giá); POS **tự chọn mặc định** (tùy chọn đầu nhóm bắt buộc); **đổi thứ tự nhóm & tùy chọn** (nút ↑↓ ở `modifier-groups-panel`).
- **Upload logo/ảnh món**: `storeUpload` lưu **cục bộ** (volume `uploadsdata` → Caddy `/uploads`) khi chưa cấu hình R2. `logoUrl`/`imageUrl` chấp nhận path tương đối (`publicImageUrlSchema`).
- **Bảng điều khiển** sửa: map đúng field API + chuyển sang route `/dashboard` (tránh `app/page.tsx` redirect `/orders`).
- **Codex**: thanh toán chuyển khoản qua **phiếu tạm tính QR 60 phút** (`payment_requests`, `payment_webhook_events`, `POST /api/payments/requests`, `POST /api/payments/webhooks/sepay`). POS in phiếu tạm tính có QR/mã hết hạn, webhook SePay mới tạo `payments.method=transfer`; cấu hình ngân hàng theo chi nhánh ở Settings → Chi nhánh (`branches.settings.payment.sepay`).
- **Mở ca / Đóng ca (két quầy)**: 1 ca mở/chi nhánh (`register_shifts`, migration 0007). **Phải mở ca mới tạo được đơn** — gate ở `routes/orders.ts` POST (chưa mở ca → 409 `NO_OPEN_SHIFT`). Mở ca nhập tiền đầu ca; đóng ca đếm tiền thực tế → tính tiền mặt kỳ vọng (đầu ca + thu tiền mặt) + chênh lệch + doanh thu theo phương thức, in được phiếu cuối ca. API `routes/shifts.ts` (`GET /current`, `POST /open`, `POST /close`), hook `use-shifts`, UI `pos/_components/shift-controls.tsx` (ShiftBar/Open/Close/Blocker) — POS bị khóa bằng `ShiftClosedBlocker` khi chưa mở ca. Quyền `shifts:*` (cashier/quản lý/admin mở-đóng, waiter chỉ xem). **Đặt món bắt buộc** chọn bàn (Ăn tại bàn) hoặc Mang về — chặn ở `pos/page.tsx` + disable nút ở `cart-sidebar`.
- **Trạm in tại quầy (in tập trung qua WebSocket)**: nhân viên order bằng điện thoại (không có máy in) → máy POS ở quầy **tự in phiếu bếp + kêu chuông + toast**. Máy POS bật cờ **"Trạm quầy"** ở **Cài đặt → tab "Thiết bị này"** (`settings/_components/device-tab.tsx`) hoặc nút 🖨️ trên header (`station-toggle`) — cờ lưu trong `station-store` (localStorage **theo thiết bị**, không phải branch settings). `station-provider` (mount trong `(dashboard)/layout.tsx`) nghe `branch:<id>` → khi `order:new` thì in qua `usePrintKitchenTicket` (driver theo `print_driver`). `order:new` ở `routes/orders.ts` đã được bơm thêm **số bàn + tên khách + giờ + tên modifier + ĐVT** để in đủ phiếu mà không cần fetch thêm. **POS không còn in cục bộ lúc tạo đơn** (`pos/page.tsx`) — mọi lệnh in phiếu bếp đi 1 đường qua Trạm quầy. ⚠️ Phải bật Trạm quầy trên ĐÚNG 1 máy có máy in, nếu không sẽ không máy nào in.
- **APK "TODA POS Quầy"** (`pos-android/`): vỏ Android (WebView nạp URL POS) + cầu in native **in thẳng Gprinter qua USB** (ESC/POS thô), phơi `window.TodaPrintBridge.printBase64()` → khớp driver `android_bridge`. Thay cho RawBT (RawBT qua intent chập chờn, không hợp chạy lâu). Build bằng GitHub Actions (`.github/workflows/build-apk.yml`) → tải artifact `app-debug.apk` → sideload lên iPOS. Đổi URL ở `MainActivity.java` (`POS_URL`). Xem `pos-android/README.md`.
- **Codex**: thêm **print driver nhanh cho Android POS** (`branches.settings.print_driver`). `browser_print` giữ `window.print()` fallback, `rawbt_intent` gửi ESC/POS base64 qua RawBT trên Android, `android_bridge` gửi payload ESC/POS cho bridge/WebView native. Phiếu bếp, hóa đơn, tạm tính QR đều có đường ESC/POS.
- **Vùng bấm chuẩn 44px cho máy POS 10"** (24/08/2026): luật "≥44×44" trong `CONVENTIONS.md` trước đây chỉ sống ở nơi ai đó *nhớ* ghi đè `h-11` — bản thân `Button`/`Input`/`SelectTrigger`/`TabsList` đều 36px. Nay sửa **từ gốc** ở `packages/ui`: `Button` 40/36/44/40 + tiện ích mới **`tap-44`** (`globals.css`) nới vùng bấm lên 44 bằng lớp giả `::after` trong suốt nên **bố cục và mật độ y nguyên**; `Input` 44px và bỏ `md:text-sm` (chữ 16px mọi khổ màn — bản cũ làm máy POS màn to có chữ *nhỏ hơn* điện thoại). Đường bán hàng: nút −/+ và xoá dòng trong giỏ lên 44 thật (`cart-sidebar`), phóng chữ 10-13px lên 12-16px, nút thu gọn nhóm tùy chọn có sàn chiều cao. **Thẻ bàn**: thẻ chỉ rộng ~166px nên 5 nút icon 28×28 (QR/Lịch sử/Gán/Gộp/Xoá) đã **gom vào một nút ⋮** — `ActionsMenu` chuyển từ `menu/_components/` ra `components/actions-menu.tsx` dùng chung; chỗ trống giải phóng cho "Hủy bàn"/"Thanh toán"/"Mở bàn" lên 44px chữ 14px. Lưới vẫn 6 cột, màn Bán hàng vẫn 16 món.
- **Sổ ghi nhận in phiếu + vá 3 chỗ nuốt lỗi im lặng** (03/09/2026, `edb68d5`+`d1339e4`): sáng 03/09 mất phiếu đặt món **cả hai kiểu** (mất hẳn đơn; đơn nhiều ly ra thiếu tờ) mà **không truy được đơn nào** — vì hệ thống trước đó KHÔNG lưu bất cứ dấu vết nào về việc in. Số liệu máy chủ hoàn toàn sạch (100 đơn, 100×201, bộ đếm ca khớp, 0 lỗ hổng số phiếu), tức **không phải lỗi thao tác**. Ba gốc: ① `MainActivity.printBase64()` khai `void` rồi **vứt kết quả `writeToPrinter()`** → web luôn `return true` dù mất máy in/mất quyền USB; cộng `print_mode=per_item` bắn 2-3 lệnh in liên tiếp không nghỉ. ② `use-websocket.ts` **không hề gửi ping** (máy chủ đã có `pong`) → WiFi rớt kiểu không bắn `onclose` là trạm quầy "chết mà không biết", lệnh in mất vĩnh viễn. ③ Không có nút in lại phiếu đặt món nào. **Vá:** bảng `order_prints` (migration 0016) + `POST /orders/:id/print-ack` (ghi bằng `onConflictDoUpdate`, lần in tốt hơn nâng được lên `ok`, hỏng lại không đè xuống) · `GET /orders/unprinted` + vòng đòi phiếu 45 giây ở trạm quầy (chống trùng bằng **sổ ở máy chủ**, không phải tập RAM) · ping 20 giây + tự nối lại · cầu in USB trả **boolean** thật (APK cũ trả `undefined` → coi là `true` để không hỏng máy chưa cài bản mới) + nghỉ 300ms giữa hai tờ + thử lại 1 lần · `per_item` chỉ in lại **tờ hỏng**, và ném lỗi khi cầu in từ chối → trạm quầy hiện **khối đỏ phải bấm mới tắt** · huy hiệu **CHƯA IN/IN THIẾU** trên thẻ bàn · nút **In lại phiếu đặt món** (`POST /orders/session/:id/reprint` cho bàn, `POST /orders/:id/reprint` cho đơn mang về) với trường **`reprintToken`** riêng · thêm `branchId` vào `order:new` + lọc ở trạm quầy. Khối dựng payload phiếu gom về `services/ticket.service.ts` (trước bị chép đôi). ⚠️ **Cửa 20 phút** ở cả `/unprinted` lẫn huy hiệu: sổ trống KHÔNG có nghĩa là chưa in — thiếu chặn trên này là máy quầy in xối xả cả trăm phiếu cũ lúc vừa tải lại. 1143 đơn cũ đã lấp sổ với `device_label='backfill-truoc-khi-co-so'`.
- **Đơn đã xong thì không còn phiếu đặt món + dấu "IN LẠI" + tách bàn cấp số theo ca** (20/09/2026, `cad0df1`): chiều 20/09 quầy nhả 2 phiếu (trà chanh + trà tắc) và loa đọc to trong khi **không ai gọi món**, mã phiếu lại là dạng cũ `260919-ZFTF`. **Máy không tự in — có người bấm nhầm.** Sổ `order_prints` + log dựng lại từng giây: 17:23:20 đăng nhập → 17:23:40/42/45 lướt trang Đơn hàng 5→6→7 (mỗi trang 2 giây) → **17:23:46.8 `POST /orders/:id/reprint`** → 17:23:47.5 in 2/2 + loa đọc. Đơn bị in tạo **19/09 20:22**, đã `completed`. **Gốc là lỗi thiết kế đợt 03/09**: nút in lại *phiếu đặt món* đặt **sát** nút in *hóa đơn*, cùng cỡ cùng kiểu, chỉ khác icon, **một chạm là ra giấy**, và phiếu in ra **không hề nói nó là bản in lại**. **Vá:** ① đơn `completed`/`cancelled` → máy chủ trả **400 `ORDER_CLOSED`** ở cả `/:id/reprint` lẫn `/session/:id/reprint`, giao diện ẩn nút (chỉ còn ở đơn chưa thanh toán & chưa đóng — ~99% dòng khi lướt lịch sử không còn nút); **cố ý KHÔNG thêm hộp thoại xác nhận** vì lúc mất phiếu thật thì cần in lại nhanh. ② cờ `isReprint` in `*** IN LẠI ***` ở **cả ba** bộ dựng phiếu (ESC/POS chữ · ESC/POS ảnh — bản đang dùng thật · HTML), và loa xướng `"In lại."` trước khi đọc món (`lib/speech.ts`). ③ tách khối cấp số thành `nextOrderNumber(tx, shiftId)` export từ `order.service.ts`; `POST /tables/sessions/:id/split` dùng nó thay `generateOrderNumber()` → hết mã lạc loài (trước đó **96 đơn** tách bàn mang mã cũ, không thuộc ca nào; tiền chốt ca **không hụt** vì `computeSummary` gom theo `payments.created_at`). ⚠️ Vì đơn tách nay thuộc ca nên nó **lọt vào `/orders/unprinted` và trạm quầy sẽ in** — mà tách bàn là chuyển món, nước đã pha rồi; nên ghi sẵn một dòng `order_prints` (`status='ok'`, `device_label='tach-ban-khong-can-in'`) ngay trong transaction tách.
- **Khoá đường xem ĐƠN CŨ sau mã code của chủ quán** (20/09/2026, `15a2616`+`9007cd2`): nhân viên tọc mạch đơn cũ — cả `cashier` lẫn `waiter` vào thẳng tab Đơn hàng, trang tự hỏi lại **mỗi 5 giây**, bày tên khách, tiền từng đơn, ai bấm đơn, từng lần thu tiền. **Vá:** mã băm argon2 ở `branches.settings.orders_gate.code_hash` (`maskBranchSecrets` che, giao diện chỉ thấy `code_set`; `mergeBranchSecrets` luôn giữ hash cũ kẻo quản lý bấm Lưu là mã bay) · đặt mã qua `PUT /api/settings/orders-gate` quyền **`org:update`** (cố ý KHÔNG dùng `PATCH /settings/branch` vì `settings:update` thì `branch_manager` cũng có → họ tự mở được khoá của chính mình) · `POST /orders-gate/verify` đổi mã lấy **vé JWT 5 phút** (`signOrdersGateToken`, claim `purpose="orders_gate"` — `verifyOrdersGateToken` BẮT BUỘC kiểm claim này, thiếu là access token thường cũng lọt vì cùng khoá ký) · middleware `requireOrdersGate` (`rbac.ts`) gắn lên **đúng 3 đường**: `GET /orders`, `GET /orders/:id`, `GET /tables/:id/history`. ⚠️ **KHÔNG cắt `orders:read`** — quyền đó gánh cả `/tables/takeaway`, `/orders/unprinted`, `/kitchen/orders`, `reprint`, `print-ack`, cắt là chết POS. ⚠️ **Chưa đặt mã = tính năng nằm im** (middleware đọc thêm 1 dòng `branches`; thiếu nhánh này thì vừa deploy là nhân viên gặp ô nhập mã mà gõ gì cũng qua). Web: vé **chỉ nằm trong RAM** (`stores/orders-gate-store.ts`, **cố ý không `persist`** — đây là chỗ thực hiện luật "mỗi lần vào phải nhập lại"), `apiFetch` gắn header `x-orders-gate` và tự vứt vé khi gặp 403 `ORDERS_GATE`; `components/orders-gate.tsx` bọc trang Đơn hàng và hộp thoại Lịch sử bàn. Chống dò mã đếm theo **từng người** (`rateLimiter` có thêm `keyFn`) 10 lần/5 phút — cả quán chung một IP nên đếm theo IP là khoá cả quán. Ghi vết bằng `logger` (`docker compose logs api | grep orders-gate`), chưa làm bảng nhật ký riêng. **Đã thử trọn vòng trên máy chủ thật, 9/9 đạt.**

- **Thanh toán bàn nhanh + nút KHÔNG IN to** (26/11/2026): máy quầy APK "mở bàn và thanh toán cực kỳ chậm" trong khi máy chủ ghi tiền chỉ ~40ms (log 72h: `POST /api/payments` p50 37ms) → chậm nằm ở máy bấm. ① Nút Thanh toán ở thẻ bàn trước nhảy sang `/pos?pay=1` (dựng cả lưới thực đơn chỉ để mở hộp thoại) → nay `qc.fetchQuery` đúng phiên bàn rồi mở `PosPaymentDialog` tại `/tables`; phần tính tiền tách thành `lib/table-payment.ts` (`buildTablePayment`, cắt nguyên văn từ `handlePayUnpaidOrders`, cả hai màn cùng gọi — đối chiếu 50 phiên thật khớp từng xu). ② Hộp thoại bỏ màn "Đã thanh toán" đứng chờ cố định **1,5 giây** → đóng ngay + toast nói đúng có in hay không; dựng ảnh hóa đơn dời sang **sau** khi đóng (`requestAnimationFrame`+`setTimeout`). ③ Bỏ ô "Loại chứng từ" (DNI/RUC/factura của Peru, code gốc) — hóa đơn truyền cố định `boleta_simple`, in ra không đổi. ④ Hai nút chốt to ngang nhau `h-16` lưới 2 cột cố định: **THU TIỀN – KHÔNG IN** | **THU TIỀN & IN** (QR đã in: Đã chuyển – KHÔNG IN | Đã chuyển & IN). ⑤ **Đo tạm thời** `lib/perf.ts` → `POST /api/perf` (chỉ `console.log`, không DB): 3 mốc `mo-ban` / `mo-thanh-toan` / `thu-tien` + số lần luồng giao diện bị khoá (`longtask`). Đọc: `docker compose logs api | grep "\[perf\]"`. Gỡ khi đã kết luận nguyên nhân "bấm vô bàn chậm".

- **Đơn hàng lọc theo ngày + Báo cáo xuất Excel chi tiết** (27/11/2026): ① Trang Đơn hàng có nút nhanh Mọi ngày / Hôm nay / Hôm qua / 7 ngày / Tháng này + 2 ô Từ–Đến (mặc định **Mọi ngày** = như cũ). `GET /api/orders?startDate&endDate` so `created_at >= 'YYYY-MM-DDT00:00:00+07:00'::timestamptz` (ngày VN, vẫn dùng được chỉ mục — đối chiếu khớp `to_char(+7h)` của báo cáo). ② Trang Báo cáo nút **Xuất Excel** cho đúng khoảng đang hiển thị (tối đa 93 ngày): `GET /api/reports/export` trả JSON (đơn completed + cancelled, dòng món kèm tùy chọn SNAPSHOT, lần thu tiền, số tổng POS cũ cho ngày ≤ mốc nối) — mọi bảng con lọc bằng JOIN sang `orders`, không `inArray` (trần 65.535 tham số). Tệp .xlsx dựng ở trình duyệt `lib/report-export.ts` bằng `import("xlsx")` động (gói `xlsx` nằm ở `package.json` gốc): trang Theo ngày (tách tiền mặt/chuyển khoản/thẻ) · Đơn hàng · Chi tiết món · Tổng theo món · Đơn đã hủy (không cộng doanh thu). Tiền là SỐ đồng (÷100) định dạng `#,##0`. Đã chạy thử trên ngày thật 26/11: 185 đơn / 3.989.000đ khớp DB từng đồng ở mọi trang. ③ `lib/vn-date.ts` (ngày giờ VN): các nút ngày nhanh ở Báo cáo trước dùng ngày **UTC** → 0h–7h sáng bấm "Hôm nay" ra số hôm qua; nay đã sửa.
- **Shot hạt đắt (Brazil / Cầu Đất) lấy giá cao hơn** (28/11/2026, anh Toàn yêu cầu đích danh — vùng giá của chủ quán): "Cà phê đá + Thêm 1 shot cà phê Brazil" từng ra 23k = đúng ly 1 shot Brazil bán lẻ, trong khi ly đó còn 2 shot Robusta. Nay máy tính cả "cách 2" (1 shot hạt đắt làm nền = ly Nhẹ của hạt đó, mọi shot còn lại tính giá shot thường): `giá Nhẹ + phụ thu hạt đắt + (tổng shot − 1) × giá shot thường`, rồi **lấy số lớn hơn** → 33k. Hàm thuần dùng chung `packages/config/src/bean-shot-pricing.ts` (`applyBeanShotPricing`) — máy chủ `resolveOrderItems` và POS `modifier-dialog` gọi CÙNG hàm; chú thích đầu file có bảng 8 ca anh đã duyệt. Migration **0017** thêm `modifiers.shots` (Nhẹ −1, Thêm 1/2 shot 1/2) + `modifiers.shot_bean_id` (trỏ tùy chọn Loại hạt), điền theo TÊN. Chỉ áp cho món có CẢ nút Nhẹ lẫn shot thường (Bạc xỉu, món sữa giữ nguyên). Phần chênh **dồn vào giá dòng shot hạt** ("+18.000") nên cộng dọc vẫn ra tổng; in/báo cáo/Excel đọc giá đã chụp, không sửa. ⚠️ `order_item_modifiers.price` nay lấy `orderItemsData[].modifiers[].price` (giá thật của dòng), KHÔNG lấy `modifierMap.price`. `CACHE_VERSION` lên `v2`. Chưa có ô sửa `shots`/`shot_bean_id` trên màn Thực đơn; hai nút "Thêm 1 shot cà phê Brazil/Cầu Đất" vẫn giữ (anh hẹn bàn lại).

- **Kho ⇄ bot Quản Gia** (06/12/2026): bot @todaadsbot đã ghi phiếu nhập từ Nhật ký 22h qua `POST /inventory/receipts` (`reference` = `toda-agent #id`, tài khoản `branch_manager` riêng). Đợt này thêm: `POST /inventory/stocktake` — kiểm kê theo **số đếm thật**, máy chủ tự tính lệch trong transaction `FOR UPDATE`, ghi `adjustment` có dấu với `reference='Kiểm kê'` (lệch 0 vẫn ghi để biết ngày kiểm kê gần nhất); `GET /inventory/report?startDate&endDate` — nhập (tiền thật theo `unit_cost`) / tiêu hao (**ước tính** = consumption × `cost_per_unit` hiện tại, trừ phần hoàn do hủy đơn) / hủy / lệch kiểm kê theo từng mặt hàng, ngày VN so bằng `AT TIME ZONE 'Asia/Ho_Chi_Minh'` (không `to_char` từng dòng — bảng movements >100k dòng); `/alerts` nay lọc `is_active AND track_stock AND min_stock>0`. Dọn số liệu một lần: `packages/db/src/fix-kho-2026-12.ts` (Ống hút co đen gói→cái ×80, gỡ định lượng Gas Soda 160 *viên*/ly chờ anh Toàn báo số thật, tắt theo dõi Nước đá/Bình nước lọc/Hạt …). ⚠️ Kiểm kê qua tab Xuất kho cũ (`/issues` type adjustment) KHÔNG gắn `reference='Kiểm kê'` nên báo cáo không nhận là kiểm kê.

## 7. [ĐÃ TẮT 2026-07-04] Tương thích WebView cũ trên máy POS Android

> **Cập nhật 2026-07-04:** toàn bộ máy POS đã lên Android System WebView hiện đại (~Chromium 149, tự động qua Play Store). Lớp hạ cấp mô tả bên dưới đã **TẮT** để tối ưu tốc độ (bundle JS/CSS build ra không còn bị hạ cấp cú pháp cho toàn bộ người dùng, kể cả trang khách quét QR):
> - `apps/web/package.json` → `browserslist` nâng lên `chrome >= 111, edge >= 111, firefox >= 113, safari >= 16.4, ios_saf >= 16.4` (đúng ngưỡng Tailwind v4/Next 16 xuất ra tự nhiên, không hạ nữa).
> - `apps/web/postcss.config.mjs` → gỡ đăng ký `@restai/postcss-compat` (package vẫn còn trong `packages/postcss-compat/`, chỉ không gọi tới — nếu cần bật lại chỉ việc thêm lại dòng plugin).
> - Class `legacy-webview` + rule tắt animation/backdrop-blur trong `globals.css` **giữ nguyên** — tự vô hiệu khi Chrome UA ≥ 100 nên không cần đụng, không tốn chi phí runtime đáng kể.
>
> **Nếu sau này có máy POS nào tụt lại WebView cũ** (< Chrome 111) và app đứng khựng ở "Đang tải..."/vỡ layout: thêm lại dòng `"@restai/postcss-compat": {}` vào `postcss.config.mjs` và hạ `browserslist` như phần lịch sử bên dưới, build lại. Toàn bộ code hạ cấp KHÔNG bị xoá, chỉ tắt.

Máy POS quầy (iPOS, Android 11) chạy APK `pos-android/` (xem bullet "APK TODA POS Quầy" ở mục 6, và `pos-android/README.md`) — WebView nạp thẳng web POS. **Android System WebView của máy từng rất cũ (~Chromium 83)** dù bản Android mới, trong khi Next.js 16 / React 19 / Tailwind v4 xuất JS/CSS cho engine hiện đại (Chrome 111+). Chạy thẳng bằng Chrome ngoài thì OK (Chrome tự cập nhật), nhưng **trong APK từng vỡ hoàn toàn** nếu không hạ cấp. Đã từng xử các lớp sau (lịch sử, xem ghi chú TẮT ở trên):

1. **JS — toán tử logic gán mới (`??=`/`||=`/`&&=`, cần Chrome 85):** `apps/web/package.json` có field `"browserslist"` (`chrome >= 74`, `safari >= 13`...) → Next/Turbopack tự biên dịch xuống cú pháp cũ hơn. Thiếu field này → `Uncaught SyntaxError: Unexpected token '='` → app đứng khựng ở màn "Đang tải..." (không load được gì).
2. **CSS — toàn bộ xử trong plugin `@restai/postcss-compat`** (bảng lớp bên dưới). Bài học từ đợt đầu: từng THỬ và BỎ polyfill `@csstools/postcss-cascade-layers` vì nó thêm hack `:not(#\#)` vào specificity, làm vài utility (`max-height`, `gap`) thua độ ưu tiên → vỡ layout khác. **Đơn giản (gỡ vỏ / hạ cú pháp tương đương) > polyfill "đúng chuẩn".**

Các lớp CSS trong `packages/postcss-compat/index.mjs` (mỗi lớp = 1 tính năng + ngưỡng Chrome cần có):

| Lớp | Tính năng | Cần Chrome | Cách xử | Hậu quả nếu thiếu |
|---|---|---|---|---|
| A | `@property` | 85 | Đổ `initial-value` xuống `*` | Biến `--tw-*` không có giá trị đầu → transform/shadow/space invalid |
| B | `@layer` | 99 | Gỡ vỏ, giữ thứ tự nguồn | Mất sạch style Tailwind |
| C | `@supports` test color-mix/oklch | — | Gỡ vỏ (điều kiện dương) | Engine cũ evaluate false → vứt cả khối |
| D | `@media` range syntax `(width >= X)` | 104 | → `(min-width: X)` | **Mất TOÀN BỘ responsive `sm:/md:/lg:`** |
| E | `:is()` / `:where()` | 88 | Expand thành selector thường (hand-rolled, selector không expand được → tách rule riêng + warn lúc build) | `dark:`, `space-*`, `divide-*`, `group/peer-*` bị vứt nguyên rule → chữ dính |
| F | `oklch()` / `oklab()` | 111 | Convert toán học tĩnh → `rgb()` | Toàn bộ màu theme invalid |
| G | `color-mix()` | 111 | Lấy màu đầu tiên (đặc) | Nền/viền/badge trong suốt |
| H | `dvh`/`svh` | 108 | Chèn fallback `vh` trước decl gốc | Phần tử full-height sai |
| I | Logical shorthand `padding-inline`/`margin-inline`/`inset-inline`... | 87 | → physical left/right (app LTR) | **`px-*`/`mx-*` mất hết → chữ dính** |
| J | `inset:` shorthand | 87 | → top/right/bottom/left | Overlay dialog sai vị trí |
| K | Thuộc tính riêng `translate:`/`rotate:`/`scale:` (TW v4) | 104 | Gộp về 1 decl `transform:` pipeline kiểu TW v3 (var có fallback) | **Dialog mất `translate(-50%,-50%)` → lệch khỏi màn hình** |

> Lưu ý lớp K: đợt vá đầu chỉ đổ default cho `--tw-translate-*` (lớp A) mà không biết Tailwind v4 dùng **thuộc tính `translate:` riêng** (không phải `transform:`) → dialog vẫn lệch. Phải gộp về `transform:` mới ăn trên engine cũ.

Ngoài plugin còn 2 lớp hỗ trợ ở web:
- **Class `legacy-webview`** (script no-flash trong `app/layout.tsx` gắn khi UA Chrome < 100) + rule trong `globals.css` tắt toàn bộ animation/transition → giảm lag + né lỗi `animate-in/out` của Radix trên engine cũ.
- **Cài đặt → tab "Thiết bị này"** (`settings/_components/device-tab.tsx`) hiển thị **phiên bản Chromium + UA** của máy — chẩn đoán tại quán không cần adb. Nếu máy báo **Chromium < 84** thì `gap` trong flexbox cũng không chạy → cần vá thêm lớp gap-fallback (chưa làm, chờ xác nhận version).

Plugin là package workspace `@restai/postcss-compat` (export default 1 hàm `compat()` chạy ở `OnceExit`). Đăng ký ở `apps/web/postcss.config.mjs`:
```js
plugins: { "@tailwindcss/postcss": {}, "@restai/postcss-compat": {} }
```
⚠️ **Turbopack (Next 16) chỉ nhận plugin PostCSS khai báo theo TÊN PACKAGE** trong `postcss.config.mjs` — KHÔNG nhận đường dẫn tương đối (`"./foo.mjs"`) hay giá trị hàm/mảng import trực tiếp (build lỗi `module not found` / parse config). Vì vậy plugin tùy biến phải đóng gói thành package workspace thật, không phải file rời trong `apps/web/`.

⚠️ **Gotcha Docker khi thêm package workspace mới** (áp dụng cho `postcss-compat` và bất kỳ package mới nào sau này): phải copy `package.json` của package đó trong **CẢ `Dockerfile.web` VÀ `Dockerfile.api`** (đoạn `COPY packages/<tên>/package.json ...` trước dòng `RUN bun install --frozen-lockfile`) — `bun.lock` liệt kê cả workspace nên `bun install --frozen-lockfile` cần thấy đủ mọi `package.json`, kể cả service không dùng tới package đó. Quên 1 trong 2 Dockerfile → lỗi `Workspace dependency "@restai/xxx" not found` / `lockfile had changes, but lockfile is frozen`.

**Cách kiểm tra nhanh trước khi deploy** (đỡ tốn 1 vòng build VPS chậm — VPS 2GB dễ OOM khi build):
```bash
bun run --filter @restai/web build
f=$(find apps/web/.next -name "*.css" -size +10k | xargs ls -S | head -1)
# TẤT CẢ phải ra 0 (padding-inline:/inset: chỉ tính shorthand thật, --tw-ring-inset không tính):
for p in 'oklch\(' 'oklab\(' 'color-mix\(' '@layer' ':is\(' ':where\(' \
         '(width|height)\s*[<>]' 'padding-inline:' 'margin-inline:' \
         'translate:var' 'rotate:var' 'scale:var' '@container'; do
  echo "$p => $(grep -oE "$p" "$f" | wc -l)"
done
grep -c -- '--tw-translate-x:0' "$f"   # phải >= 1 (default đã đổ xuống *)
```

**Trạng thái (2026-07-02):** sau commit `2c03078` (4 lớp đầu) máy thật VẪN lỗi (dialog lệch khỏi màn hình, chữ dính, lag) → khảo sát lại phát hiện thêm 7 lớp thiếu (D, E, F, H, I, J, K ở bảng trên — nặng nhất là K `translate:`, D media range, I `padding-inline`) và đã vá đủ + build check sạch 100% + smoke-test Chrome desktop OK. Đang chờ anh Toàn xác nhận trên máy POS thật: (a) dialog modifier **căn giữa + cuộn + chọn được**, (b) thanh danh mục + spacing hết dính chữ, (c) màu theme đúng, (d) đọc **phiên bản Chromium** ở Cài đặt → Thiết bị này để quyết vụ flex-gap (nếu < 84 phải vá thêm), (e) in phiếu qua APK ra Gprinter **ngầm, không hộp thoại A4** (hộp thoại A4 CHỈ mất khi mở bằng app "TODA POS Quầy", KHÔNG phải Chrome). Nếu còn lỗi UI chỉ-trên-WebView-cũ → tiếp tục vá trong `packages/postcss-compat/index.mjs` theo cùng nguyên tắc (tra ngưỡng Chrome version của tính năng, so với ~83).

## 8. Gotchas (đọc kỹ trước khi sửa)

> 📐 Quy ước viết code (vỏ API, `AppError`, phân quyền, `Switch`/`Skeleton`/`PageHeader`/`SettingRow` dùng chung, 4 cái bẫy CSS đã trả giá): [CONVENTIONS.md](CONVENTIONS.md).

- **WebView cũ trên POS Android**: xem mục 7 — đã TẮT (2026-07-04) vì cả fleet lên WebView mới. Nếu máy nào tụt lại bản cũ, bật lại theo hướng dẫn ở đầu mục 7.
- **In**: máy in phải gắn ở thiết bị mở web. Desktop/browser fallback dùng `window.print()` (luôn hiện hộp thoại, không tắt được — hạn chế của trình duyệt, không phải bug). Android POS dùng APK `pos-android/` với `print_driver=android_bridge` để in ngầm qua USB; `rawbt_intent` (RawBT qua intent) đã THỬ và BỎ vì chập chờn, không hợp chạy lâu dài.
- **Deploy web xong máy POS báo "Failed to load chunk /_next/static/chunks/….js"** = kẹt cache, KHÔNG phải máy hỏng. HTML bản cũ do service worker phục vụ đi đòi file JS mà build mới đã xoá. Từ 2026-07-27 app **tự chữa** (xoá cache + gỡ SW + tải lại, có chốt chống lặp ở `global-error.tsx` / `(dashboard)/error.tsx`) và `sw.js` điều hướng đã đổi sang **ưu tiên mạng, hạn chờ 2 giây**. Máy nào lỡ kẹt từ trước bản vá thì chữa tay: Cài đặt → Ứng dụng → TODA POS Quầy → Bộ nhớ → **Xoá bộ nhớ đệm** (không khỏi mới **Xoá dữ liệu** — sẽ phải đăng nhập + quét lại QR kết nối). ⚠️ Đổi chiến lược cache trong `sw.js` thì **phải tăng số bản** `toda-pos-shell-vN`.
- **seed.ts TRUNCATE** sạch DB — chỉ cho DB trống. Backup `pg_dump` trước khi đụng DB (`/root/menu-backups`, `/root/db-backup-*`).
- **Phân quyền**: server ở `packages/config/src/index.ts` (`PERMISSIONS`); ẩn nav ở `(dashboard)/layout.tsx` (`allowedPaths`). Sửa 1 vai trò nhớ sửa cả 2 nơi.
- **Upload**: `lib/r2.ts` `storeUpload`/`deleteUpload`. Volume `uploadsdata` mount api(rw)/web(ro)/caddy(ro `/srv/uploads`).
- **Theme**: đổi accent → sửa `--accent-runtime` (globals.css) hoặc `ACCENTS` (theme-store).
- **CRLF**: `.gitattributes` ép LF; local đặt `git config core.autocrlf false`.
- **Thêm package workspace mới** (packages/xxx): nhớ copy `package.json` vào cả `Dockerfile.web` và `Dockerfile.api` (xem mục 7).

## 9. Deploy / script nhanh

```bash
# Trên VPS (/root/toda-pos)
git pull --ff-only origin master
docker compose up -d --build           # build web+api, migrate tự áp migration mới
docker compose up -d --build web        # chỉ web (~10p)  | api: nhanh

# ⚠️ VPS chỉ 2GB RAM — build "up -d --build web" đôi khi KÉO THEO rebuild
# api/migrate (base image chung đổi) → dễ OOM/kẹt. Nếu chỉ sửa web và muốn
# nhẹ hơn, tách 2 bước (không đụng service khác đang chạy):
docker compose build web && docker compose up -d --no-deps web

# Chạy script một lần (rebuild image migrate):
docker compose run --build --rm migrate bun run src/<tên-script>.ts
```
Tài khoản seed: `admin@toda.local/admin12345`, `quanly/quanly123`, `thungan/thungan123`, `phucvu/phucvu123`, `bep/bep12345`. Branch hiện tại id `d7da975e-15df-40ef-8088-f6317d809a6a`.
