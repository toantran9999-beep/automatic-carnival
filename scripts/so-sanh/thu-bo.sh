# Gọi từ chay.sh --thu-bo. Bộ so sánh có đáng tin không?
#   1) cũ với cũ   → phải GIỐNG HỆT (không báo động giả)
#   2) cũ với bản cố ý làm sai 9 chỗ → phải bắt đủ cả 9
# Mỗi lỗi một dòng: tên | tệp | lệnh sed | dấu hiệu phải thấy trong báo cáo
if [ "${BUOC:-1}" = 1 ]; then
echo "── Bước 1: cũ với cũ, phải giống hệt"
mot_luot "$D_CU" "$D_CU" "$CU" "chính nó" > "$KHO/ket-qua/thu-1.txt" 2>&1 || { tail -40 "$KHO/ket-qua/thu-1.txt"; echo "❌ Báo động giả."; exit 1; }
grep -E "^- [0-9]+ lượt" "$KHO/ket-qua/thu-1.txt"
fi   # BUOC=2: chỉ chạy bước 2

SAI="$KHO/ma/co-y-sai"; mkdir -p "$SAI"
cp -r "$D_CU/." "$SAI/"
LOI='shot hạt đắt tính thiếu 1 shot|packages/config/src/bean-shot-pricing.ts|s/(totalShots - 1)/(totalShots - 2)/|^## Giá từng món: Lượt
kho trừ dư 1%|apps/api/src/services/inventory.service.ts|s/stockPlus\(-used\)/stockPlus(-used * 1.01)/|^## Kho dữ liệu: Bảng inventory_items
quên báo quầy khi bàn trả xong|apps/api/src/routes/payments.ts|s/type: "session:ended"/type: "session:end"/|^## Tính tiền: Tin phát|^## Bàn ăn: Tin phát
phục vụ xem được doanh thu|packages/config/src/index.ts|s/"payments:create", "payments:read",/"payments:create", "payments:read", "reports:read",/|^## Quyền từng vai: Lượt [0-9]+: phucvu GET .api.reports
báo cáo lệch 1 tiếng|apps/api/src/routes/reports.ts|s/7 hours., .HH24.\)/6 hours'"'"', '"'"'HH24'"'"')/|^## Đọc mọi trang: Lượt [0-9]+: admin GET .api.reports.overview
sổ in quên tên máy|apps/api/src/routes/orders.ts|s/device_label: body.deviceLabel \?\? null/device_label: null/|^## In phiếu: |^## Kho dữ liệu: Bảng order_prints
lệch két ngược dấu|apps/api/src/routes/shifts.ts|s/body.closingCash - expectedCash/expectedCash - body.closingCash/|^## Đóng ca, báo cáo: Lượt
quên lưu một ô cài đặt|apps/api/src/routes/settings.ts|s/^ *printDriver: .print_driver.,$//|^## Cài đặt: Lượt
trình duyệt chặn mã mở khoá|apps/api/src/app.ts|s/, "X-Orders-Gate"\]/]/|^## Lớp vỏ máy chủ: Lượt [0-9]+: khach_la OPTIONS'
while IFS='|' read -r ten tep lenh _; do
  sed -i -E "$lenh" "$SAI/$tep"
  cmp -s "$D_CU/$tep" "$SAI/$tep" && { echo "❌ Không cài được lỗi thử \"$ten\": code ở $tep đã đổi, sửa lại thu-bo.sh."; exit 1; }
done <<< "$LOI"

echo "── Bước 2: cũ với bản cố ý sai 9 chỗ, phải bắt đủ"
mot_luot "$D_CU" "$SAI" "$CU" "bản cố ý sai" > "$KHO/ket-qua/thu-2.txt" 2>&1 && { echo "❌ Không bắt được lỗi nào."; exit 1; }
HONG=0
while IFS='|' read -r ten _ _ dau1 dau2; do
  if grep -qE "$dau1${dau2:+|$dau2}" "$KHO/ket-qua/bao-cao.md"; then echo "✅ bắt được: $ten"; else echo "❌ LỌT: $ten"; HONG=1; fi
done <<< "$LOI"
exit $HONG
