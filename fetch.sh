#!/usr/bin/env bash
# Скачивает страницы номеров (ключи вида 01_100AAB из файла $1) в папку $2. Страница годится, если в ней есть «Тиби … Макамы».
cd "$(dirname "$0")"; L="$1"; D="$2"; mkdir -p "$D"
one(){ p=$1; d=$2
  for i in 1 2 3 4 5; do
    curl -sS -m 30 -A "Mozilla/5.0" "https://nomer.srs.kg/plate.xhtml?region=${p%_*}&symbols=${p#*_}" -o "$d/$p.tmp" 2>/dev/null \
      && grep -q "Макамы" "$d/$p.tmp" && grep -q "Тиби" "$d/$p.tmp" && { mv "$d/$p.tmp" "$d/$p.html"; return 0; }
    sleep $((i*3))
  done; rm -f "$d/$p.tmp"; echo "$p" >> "$d/_failed.txt"; }
export -f one
rm -f "$D/_failed.txt"
sort -u "$L" | while read p; do [ -s "$D/$p.html" ] || echo "$p"; done | xargs -P ${P:-4} -I{} bash -c 'one {} '"$D"
echo "fetch: страниц $(ls "$D"/*.html 2>/dev/null | wc -l) из $(sort -u "$L" | wc -l), не скачано $( [ -f "$D/_failed.txt" ] && wc -l < "$D/_failed.txt" || echo 0)"
