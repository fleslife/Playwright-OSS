#!/usr/bin/env bash
# Cek drift antara docs/ repo Playwright-OSS dan references/ skill ini.
#
# Usage:
#   bash scripts/docs_drift_check.sh
#   DOCS=/path/to/docs REFS=/path/to/references bash scripts/docs_drift_check.sh
#
# Keluaran: satu baris per masalah (DRIFT / MISSING-DOC / MISSING-REF / UNMAPPED-DOC),
# lalu ringkasan `pairs=N drift=N`. Exit 1 bila ada drift, 0 bila semua sinkron.
#
# Perbandingan mengabaikan CRLF: docs sering LF sementara referensi hasil salin CRLF,
# dan `cmp -s` mentah akan melaporkan SEMUA pasangan BEDA tanpa ada perubahan isi.
set -u

DOCS="${DOCS:-D:/OneDrive - PT Telkom Indonesia Digital Bussiness & Technology/QA-AutomationTest/Playwright-OSS/docs}"
REFS="${REFS:-$(cd "$(dirname "$0")/../references" 2>/dev/null && pwd)}"

PAIRS="
SKILL_PKKPR_Scenarios.md:pkkpr-scenarios.md
PRD_KKPR_Penilaian.md:prd-kkpr-penilaian.md
SKILL_MBR_KKPR_Automation.md:mbr.md
SKILL_MIGAS_KKPR_Automation.md:migas.md
SKILL_SKPBKI_KKPR_Automation.md:skpbki.md
SKILL_Beranda_UI_Perpanjangan.md:beranda-ui-perpanjangan.md
SKILL_Live_Browser_Verification.md:live-browser-verification.md
"

if [ ! -d "$DOCS" ]; then
  echo "DOCS tidak ditemukan: $DOCS"
  echo "Set DOCS=... ke folder docs repo Playwright-OSS."
  exit 2
fi

drift=0
pairs=0
for pair in $PAIRS; do
  src="$DOCS/${pair%%:*}"
  dst="$REFS/${pair##*:}"
  pairs=$((pairs + 1))
  if [ ! -f "$src" ]; then
    echo "MISSING-DOC   ${pair%%:*}  (tidak ada di docs/)"
    drift=$((drift + 1))
  elif [ ! -f "$dst" ]; then
    echo "MISSING-REF   ${pair##*:}  (belum ada di references/)"
    drift=$((drift + 1))
  elif ! cmp -s <(tr -d '\r' < "$src") <(tr -d '\r' < "$dst"); then
    added=$(diff <(tr -d '\r' < "$dst") <(tr -d '\r' < "$src") | grep -c '^>' || true)
    echo "DRIFT         ${pair##*:}  (+${added} baris di docs, $(wc -c < "$src") B vs $(wc -c < "$dst") B)"
    drift=$((drift + 1))
  fi
done

for f in "$DOCS"/*.md; do
  [ -e "$f" ] || continue
  base=$(basename "$f")
  case "$PAIRS" in
    *"$base:"*) ;;
    *) echo "UNMAPPED-DOC  $base  (ada di docs/, belum dipetakan ke referensi)" ;;
  esac
done

echo "---"
echo "pairs=$pairs drift=$drift"
[ "$drift" -eq 0 ] || exit 1
