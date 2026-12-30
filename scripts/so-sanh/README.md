# Bộ so sánh máy chủ cũ và mới

Dùng khi viết lại phần máy chủ (`apps/api`, `packages/*`): chạy bản cũ và bản mới cạnh nhau trên hai kho dữ liệu giống hệt, bấm cùng một loạt thao tác, rồi so từng câu trả lời. Chạy trên máy này bằng Docker, không đụng VPS.

```bash
bash scripts/so-sanh/chay.sh                 # origin/master với code đang sửa, dữ liệu giả
bash scripts/so-sanh/chay.sh --that          # như trên, dữ liệu thật đã làm sạch
bash scripts/so-sanh/chay.sh --cu a1b2c3 --moi d4e5f6
bash scripts/so-sanh/chay.sh --thu-bo        # tự kiểm bộ so sánh
GIU=1 bash scripts/so-sanh/chay.sh           # để docker chạy, lượt sau nhanh hơn
```

Thoát 0 là giống hệt, 1 là có chỗ lệch. Báo cáo ở `D:\Projects\_so-sanh-pos\ket-qua\bao-cao.md` (không để trên Desktop vì Desktop tự lên Google Drive).

## So những gì

- **Câu trả lời**: mã trả về và toàn bộ nội dung của khoảng 2.300 lượt bấm, đủ vai (chưa đăng nhập, bếp, phục vụ, thu ngân, quản lý, chủ), kèm dòng đầu (CORS, giới hạn lượt).
- **Tin phát cho quầy**: phiếu in, đổi trạng thái bàn. Lệch ở đây là quầy không in dù màn hình vẫn đúng.
- **Kho dữ liệu**: mọi dòng thêm, đổi, mất ở mọi bảng.

Mã mới sinh, giờ ghi, vé đăng nhập, mật khẩu băm, mã tiền ngẫu nhiên được thay bằng nhãn trước khi so (`chuan-hoa.ts`). Tiền, tên, số lượng, trạng thái so nguyên văn. "(chỉ khác thứ tự dòng)" là nội dung giống nhưng xếp khác.

## Trước khi tin kết quả

- Sửa gì trong thư mục này thì chạy lại `--thu-bo`: cũ với cũ phải giống hệt, và bản cố ý sai 9 chỗ phải bị bắt đủ 9.
- Viết lại một đường mà nó chưa được bấm tới nơi (báo cáo có liệt kê) thì thêm thao tác vào `kich-ban.ts` **trước**, chạy cũ với cũ cho xanh, rồi mới viết lại.
- Thêm dòng che vào `chuan-hoa.ts` là làm mù đúng chỗ đó. Che càng hẹp càng tốt.

Ba thứ từng gây báo động giả với dữ liệu thật (30/12/2026), nay đã chặn sẵn:

- **Dòng ghi cùng lượt có giờ trùng nhau.** Kho thử tự lệch mỗi dòng vài phần triệu giây theo thứ tự ghi (`tachGio` trong `cham.ts`). Trên máy chủ thật các dòng này VẪN có thể đổi chỗ, vì chỗ đọc chỉ xếp theo `created_at`.
- **Đồng hồ Docker nhảy khi vừa mở.** Lượt đo có đồng hồ nhảy bị bỏ, `chay.sh` tự đo lại, tối đa 3 lần.
- **Danh sách "chưa in" chỉ lấy đơn cũ hơn 45 giây.** Hỏi đúng lúc một đơn vắt qua mốc thì hai bản khác nhau; trước khi đọc lại, bộ chờ cho mọi đơn qua mốc (`choQuaMocIn`).

**Bộ này không kiểm được:** giao diện web, máy in và loa thật, tốc độ, hai máy bấm cùng lúc, ảnh AI, giọng đọc, đường MoMo, mất Redis giữa chừng (30/12/2026 đã thử tay: hai bản như nhau, máy quầy vẫn nhận tin).

## Dữ liệu thật

`nhap-du-lieu.sh` tải bản chép có sẵn trên máy chủ, làm sạch rồi xoá tệp gốc ở cả hai nơi. Làm sạch gồm: tên và số điện thoại khách, tên và email nhân viên, nội dung chuyển khoản, mật khẩu, phiên đăng nhập, khoá cổng tiền. Giữ nguyên thực đơn, giá, số tiền, giờ giấc. Bên trong docker không có đường ra internet.

Chỉ chép trên máy chủ sau giờ đóng cửa, và hỏi anh Toàn trước mỗi lần.
