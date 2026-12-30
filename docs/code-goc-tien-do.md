# Tiến độ viết lại code gốc RestAI

Repo này clone từ `github.com/EijunnN/restai` (tác giả Vicenzo). Repo gốc **không có giấy phép** (kiểm 28/10/2026: GitHub API `license: null`, đường `LICENSE` chưa từng có commit), nên về luật tác giả giữ mọi quyền. Anh Toàn chốt: **viết lại dần tới khi không còn dòng nào của tác giả gốc**, và gỡ luôn phần nặng hoặc không dùng.

Thước đo: `bash scripts/dem-code-goc.sh` (thêm `--file` để in từng file). **Xong = 0.**

## Nguyên tắc mỗi đợt

1. Viết mới từ bản mô tả hành vi theo `CONVENTIONS.md`. **Không chép rồi đổi tên** code cũ (vẫn là tác phẩm phái sinh). Giữ tên bảng, cột và đường API.
2. Soát mức sử dụng bằng số liệu thật trước: số dòng trong DB, lượt gọi route. 0 lượt thì gỡ hẳn, không viết lại.
3. Logic tùy chọn món và tiền: giữ nguyên hành vi, đối chiếu từng xu trên đơn thật.
4. Mỗi đợt anh Toàn duyệt kế hoạch riêng. Ban ngày chỉ commit + push; **VPS tự deploy lúc 22h** (`scripts/vps-deploy.sh`).

## Nhật ký

| Ngày | Đợt | Dòng gốc còn lại | Việc |
|---|---|---|---|
| 28/10/2026 | (đo đầu) | **37.917** / 233 file | Mốc ban đầu, tính mọi file trong git trừ lockfile/ảnh |
| 28/10/2026 | 0 | **25.262** / 182 file (−12.655) | Gỡ Bếp/KDS, tích điểm/coupon, khách tự gọi QR (số liệu: 0 lượt dùng), nút "QR bàn", cửa tự đăng ký tổ chức `POST /api/auth/register` (đang mở công khai), `proxy.ts` rỗng, `.agents/skills` bên thứ ba, `PHASE-A-CHANGELOG.md` |
| 14/12/2026 | 1 (giao 1) | **23.884** / 179 file (−918 so với 24.802 trước giao) | Gỡ hoá đơn (`/api/invoices`), duyệt phiên khách, gán phục vụ cho bàn. 0 lượt dùng thật, nhưng máy quầy tự gọi ~23.400 lượt/8 ngày (~18% tải API). Bảng DB để nguyên. Commit 26101de |
| 23/12/2026 | Sau Đợt 4 giao diện | **18.957** / 155 file (19.928 ngay trước đó) | Gỡ màn Bán hàng/Bàn ăn kiểu cũ (`_legacy`). So `packages/ui` với shadcn/ui kiểu "new-york" bằng mã: badge, button, card, dialog, input, popover, select, sheet, tabs trùng 86–100% (phần lệch của select là `NativeSelect`, đã viết mới) → là code MIT, ghi `packages/ui/NOTICE` và **bỏ khỏi phép đếm (~700 dòng)**. Phần tác giả gốc tự viết (calendar, date-picker, label) đã viết mới hoặc thay bằng bản shadcn |
| 27/12/2026 | Máy chủ, giao A | **18.634** / 151 file | Gỡ webhook SePay và các đường không ai gọi (0 lượt trong nhật ký): `/api/orgs`, `GET /auth/me`, `POST /auth/logout`, `GET /reports/revenue-by-hour`, `DELETE /uploads/:id` (31666ea). Dựng bộ so sánh cũ/mới `scripts/so-sanh/`, từ giao B trở đi mỗi lần viết lại phải qua bộ này |
| 30/12/2026 | Máy chủ, giao B | **17.476** / 151 file (−1.158) | Viết mới phần máy chủ của kho và thực đơn: `routes/menu.ts`, `routes/inventory.ts`, `services/inventory.service.ts`, schema đầu vào (`packages/validators/src/{menu,inventory,common}.ts`), gom cách kiểm chi nhánh vào `lib/branch-scope.ts`. Dữ liệu thật: giống hệt bản cũ 2.443 lượt bấm, 7.936 dòng dữ liệu (d87c4ec). ~200 dòng còn bị đếm trong 3 tệp này là dấu ngoặc và dòng import. Phần web của kho/thực đơn thuộc giao D, khai báo bảng thuộc giao H |
| 30/12/2026 | Máy chủ, giao C | **16.613** / 151 file (−863) | Viết mới báo cáo, chi nhánh, cài đặt, tải ảnh và khung máy chủ (`app.ts`, `index.ts`, `ws/`, `middleware/{tenant,rate-limit,error-handler}`, `lib/{r2,redis,logger,timezone,id}`, `packages/validators/src/{branch,report}.ts`). Dữ liệu thật: giống hệt bản cũ 2.919 lượt bấm, 7.940 dòng dữ liệu (b3ffdcf). Đăng nhập, quyền, mật khẩu (`auth`, `rbac`, `jwt`, `hash`) để giao F |

### Hành vi cũ giữ nguyên, chờ hỏi anh Toàn

- ~~Giới hạn 100 lượt/phút của cả quán~~: anh Toàn duyệt nâng lên **600** (30/12/2026), vì 7 lượt tải sơ đồ bàn bị chặn lúc 7h38 sáng 30/12. Đăng nhập (20/phút) và mã mở khoá (10 lần/5 phút) giữ nguyên.
- ~~Câu báo tiếng Tây Ban Nha~~: đã đổi hết sang tiếng Việt (30/12/2026), cả câu "món đang ngưng bán" lúc gửi đơn.
- Mất Redis quá khoảng 1 phút thì máy chủ thôi nối lại, phải khởi động lại API quầy mới nhận tin. Chưa từng xảy ra.
- `PATCH /api/settings/branch` với chi nhánh không tồn tại vẫn báo thành công (chỉ chủ quán gọi được). Đổi đường dẫn chi nhánh trùng nhau ra lỗi 500 thay vì câu báo trùng.
- PATCH thân rỗng ở kho/thực đơn ra lỗi 500; `POST /inventory/movements` bỏ qua `unitCost`; món gọi cùng lượt có thể đổi chỗ vì chỉ xếp theo `created_at`.

## Còn lại sau đợt 0 (theo khu)

| Khu | Dòng | Đợt dự kiến |
|---|---|---|
| Migration SQL (0000–0004 của tác giả gốc) | 7.600 | 10. Gộp mốc migration, kế hoạch riêng, rủi ro DB |
| Khung, WS, lib, UI chung, gói chung | 3.901 | 9 |
| Bàn ăn | 3.096 | 5 |
| Menu | 2.644 | 7 |
| Đơn / POS / thanh toán | 2.428 | 8. Lõi tiền, làm cuối |
| Auth / nhân viên | 2.214 | 6 |
| Báo cáo / cài đặt | 1.246 | 1 |
| Kho | 1.190 | 4 |
| Cấu hình / tài liệu gốc repo | 448 | 9 |
| Thông báo / lịch (chuông thông báo trạm quầy, `calendar` UI) | 312 | 9 |
| Schema DB tích điểm/coupon (bảng rỗng, chưa xoá bảng) | 183 | 10 |

## Số liệu soát sử dụng (28/10/2026, DB production)

- 0 dòng: `coupons`, `coupon_redemptions`, `coupon_assignments`, `loyalty_programs`, `loyalty_tiers`, `loyalty_transactions`, `customer_loyalty`, `rewards`, `reward_redemptions`, `customers`, `invoices`, `table_assignments`.
- `organizations` = 1 (chỉ quán). Không ai dùng cửa tự đăng ký.
- 0/15.353 đơn từng có `discount ≠ 0` hay gắn `customer_id`, nên gỡ coupon/điểm không đổi tiền đơn nào.
- Tài khoản vai trò `kitchen`: 1 cái, đã khoá, chưa từng đăng nhập.
- Còn dùng: `spaces` (khu vực bàn), `shifts`, mọi bảng đơn/thanh toán/kho/menu.
- `invoices`: route đã gỡ 14/12/2026 (bảng rỗng còn trong DB). Còn chưa quyết: `orgs` (route quản lý đa tổ chức), soát ở đợt 6.
