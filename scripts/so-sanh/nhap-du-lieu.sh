#!/usr/bin/env bash
# Lấy bản chép dữ liệu thật từ máy chủ về, làm sạch, rồi chạy thử bộ so sánh trên đó.
# Không tự chép gì trên máy chủ: chỉ tải tệp mà lịch hẹn giờ 23h đã để sẵn.
#
#   bash scripts/so-sanh/nhap-du-lieu.sh              tải về + làm sạch + so cũ với cũ
#   TEP=<tệp.dump> bash scripts/so-sanh/nhap-du-lieu.sh   dùng tệp có sẵn trên máy (để thử)
#
# Kết quả: $KHO/restai-sach.dump. Tệp gốc (còn tên khách, khoá cổng tiền) bị xoá ngay sau khi làm sạch.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
XA=/root/so-sanh-pos/restai.dump
CHI_NAP=1 GIU=1; export GIU
set --; . scripts/so-sanh/chay.sh
exec > >(tee "$KHO/ket-qua/nhap-du-lieu.txt") 2>&1
echo "[$(date '+%F %T')] bắt đầu"
THO="$KHO/restai-tho.dump"
trap 'rm -f "$THO"; don_dep' EXIT

if [ -n "${TEP:-}" ]; then cp "$TEP" "$THO"; else
  bash ../vps.sh get "$XA" "$(win "$KHO")/restai-tho.dump"
  [ "$(sha256sum < "$THO" | cut -d' ' -f1)" = "$(bash ../vps.sh "cat $XA.sha256" | tr -d '\r\n')" ] || { echo "❌ Tệp tải về không khớp, chưa làm gì."; exit 1; }
fi
nhip "Đã có tệp $(du -h "$THO" | cut -f1)"
CU_DIR=$(win "$D_CU"); MOI_DIR="$CU_DIR"; export CU_DIR MOI_DIR
dc up -d --wait postgres redis-cu redis-moi > /dev/null 2>&1
dc exec -T postgres dropdb -U ss --if-exists --force mau 2> /dev/null
dc exec -T postgres createdb -U ss mau
dc exec -T postgres pg_restore -U ss -d mau --no-owner --no-privileges < "$THO"
dc run --rm -T cham bun apps/api/so-sanh/cham.ts dung that < /dev/null 2>&1 | grep -vE "Container|Network"
dc exec -T postgres pg_dump -U ss -Fc mau > "$KHO/restai-sach.dump.tmp"
mv "$KHO/restai-sach.dump.tmp" "$KHO/restai-sach.dump"
rm -f "$THO"
[ -n "${TEP:-}" ] || bash ../vps.sh "rm -f $XA $XA.sha256"   # xoá bản chép trên máy chủ, đã có bản sạch
nhip "Đã làm sạch: $(du -h "$KHO/restai-sach.dump" | cut -f1)"
LOAI=that; export LOAI
mot_luot "$D_CU" "$D_CU" "$CU" "chính nó" && echo "✅ Cũ với cũ trên dữ liệu thật: giống hệt" || echo "❌ Còn chỗ lệch, xem bao-cao.md"
