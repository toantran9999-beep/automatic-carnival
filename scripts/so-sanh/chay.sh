#!/usr/bin/env bash
# So máy chủ bản cũ với bản mới trên cùng một dữ liệu. Chạy trên máy này, KHÔNG đụng VPS.
#
#   bash scripts/so-sanh/chay.sh                    bản đã đẩy (origin/master) với code đang sửa, dữ liệu giả
#   bash scripts/so-sanh/chay.sh --cu <commit>      chọn bản cũ khác
#   bash scripts/so-sanh/chay.sh --moi <commit>     so hai commit, không lấy code đang sửa
#   bash scripts/so-sanh/chay.sh --that             dùng bản chép dữ liệu thật (xem README)
#   bash scripts/so-sanh/chay.sh --thu-bo           tự kiểm bộ so sánh: cũ với cũ phải giống, cố ý làm sai phải bắt được
#
# Thoát 0 = giống hệt, 1 = có chỗ lệch.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
SS=scripts/so-sanh
CU=origin/master; MOI=""; LOAI=gia; THU=0
while [ $# -gt 0 ]; do case "$1" in
  --cu) CU="$2"; shift 2;; --moi) MOI="$2"; shift 2;; --that) LOAI=that; shift;; --thu-bo) THU=1; shift;;
  *) echo "Không hiểu: $1" >&2; exit 2;; esac; done

# ⚠️ Để NGOÀI Desktop: Desktop tự sao lên Google Drive, mà ở đây có thể có dữ liệu thật.
KHO="${POS_SO_SANH_DIR:-/d/Projects/_so-sanh-pos}"
mkdir -p "$KHO/ma" "$KHO/ket-qua"
[ "$LOAI" = gia ] || [ -f "$KHO/restai-sach.dump" ] || { echo "Chưa có $KHO/restai-sach.dump. Chạy nhap-du-lieu.sh trước." >&2; exit 2; }
docker info > /dev/null 2>&1 || { echo "Docker chưa chạy. Mở Docker Desktop rồi thử lại." >&2; exit 2; }
docker image inspect pos-so-sanh-nen > /dev/null 2>&1 || docker build -q -f Dockerfile.api --target base -t pos-so-sanh-nen .

lay() { # lấy nguyên code của một commit ra thư mục riêng
  local sha; sha=$(git rev-parse --verify "$1^{commit}"); local d="$KHO/ma/${sha:0:10}"
  [ -d "$d/packages" ] || { mkdir -p "$d"; git archive "$sha" apps/api packages | tar -x -C "$d"; }
  echo "$d"
}
win() { (cd "$1" && pwd -W); }
SS_DIR=$(win "$SS"); KQ_DIR=$(win "$KHO/ket-qua"); export SS_DIR KQ_DIR LOAI
export MSYS_NO_PATHCONV=1
dc() { docker compose -f "$SS/docker-compose.yml" "$@"; }
nhip() { echo "[$(( SECONDS ))s] $*"; }
don_dep() { dc --profile cham down -v --remove-orphans > /dev/null 2>&1 || true; }

mot_luot() { # <thư mục cũ> <thư mục mới> <tên cũ> <tên mới>
  CU_DIR=$(win "$1"); MOI_DIR=$(win "$2"); TEN_CU="$3"; TEN_MOI="$4"; export CU_DIR MOI_DIR TEN_CU TEN_MOI
  # Giữ kho dữ liệu chạy giữa các lượt (đỡ nửa phút mỗi lần), chỉ dựng lại phần bên trong.
  dc up -d --wait postgres redis-cu redis-moi > /dev/null 2>&1
  # Kho mẫu chỉ dựng lại khi có gì đổi (tệp tạo bảng, dữ liệu, ngày); không thì nhân đôi lại từ bản cũ.
  local dau; dau=$( { date +%F; echo "$LOAI"; cat "$1"/packages/db/drizzle/*.sql "$SS"/du-lieu-gia.ts "$SS"/cham.ts; if [ "$LOAI" = that ]; then sha1sum < "$KHO/restai-sach.dump"; fi; } | sha1sum | cut -c1-12)
  if [ "$(dc exec -T postgres psql -U ss -d postgres -tAc "select shobj_description(oid,'pg_database') from pg_database where datname='mau'" | tr -d '\r')" = "$dau" ]; then
    dc run --rm -T cham bun apps/api/so-sanh/cham.ts nhan < /dev/null 2>&1 | grep -vE "Container|Network" || true
  else
    nhip "Dựng dữ liệu ($LOAI)"
    dc exec -T postgres dropdb -U ss --if-exists --force mau 2> /dev/null
    dc exec -T postgres createdb -U ss mau
    if [ "$LOAI" = that ]; then # bản đã làm sạch sẵn, xem nhap-du-lieu.sh
      dc exec -T postgres pg_restore -U ss -d mau --no-owner --no-privileges < "$KHO/restai-sach.dump"
      dc run --rm -T cham bun apps/api/so-sanh/cham.ts tach < /dev/null 2>&1 | grep -vE "Container|Network" || true
    else
      dc run --rm -T cham bun apps/api/so-sanh/cham.ts dung gia < /dev/null 2>&1 | grep -vE "Container|Network"
    fi
    dc exec -T postgres psql -U ss -d postgres -qc "comment on database mau is '$dau'"
  fi
  nhip "Mở hai bản máy chủ"
  dc up -d --force-recreate api-cu api-moi > /dev/null 2>&1
  nhip "Bắt đầu so"
  local ma=0
  dc run --rm -T -e TEN_CU -e TEN_MOI -e LOAI -e BAM_LAI="${BAM_LAI:-400}" cham bun apps/api/so-sanh/cham.ts cham < /dev/null || ma=$?
  dc logs --no-log-prefix api-moi > "$KHO/ket-qua/log-moi.txt" 2>&1; dc logs --no-log-prefix api-cu > "$KHO/ket-qua/log-cu.txt" 2>&1
  nhip "Xong. Báo cáo: $KHO/ket-qua/bao-cao.md"
  if [ $ma = 3 ] && [ "${LAN:-1}" -lt 3 ]; then nhip "Đo lại"; LAN=$(( ${LAN:-1} + 1 )); mot_luot "$@"; return $?; fi
  LAN=1
  return $ma
}
[ "${GIU:-0}" = 1 ] || trap don_dep EXIT   # GIU=1: để docker chạy, lượt sau nhanh hơn

D_CU=$(lay "$CU")
if [ "${CHI_NAP:-0}" = 1 ]; then return 0; fi   # nhap-du-lieu.sh mượn các hàm ở trên
if [ "$THU" = 1 ]; then
  . "$SS/thu-bo.sh"
else
  if [ -n "$MOI" ]; then D_MOI=$(lay "$MOI"); TM="$MOI"; else D_MOI=.; TM="code đang sửa"; fi
  mot_luot "$D_CU" "$D_MOI" "$CU" "$TM"
fi
