#!/usr/bin/env bash
# Ежедневный сбор номеров со скидкой → data/disc50.json (запуск из GitHub Actions)
set -e; cd "$(dirname "$0")"
parts="0:49 50:149 150:299 300:499 500:749 750:999"
for p in $parts; do f=${p%:*}; t=${p#*:}; OUT=all_$f.tsv FROM=$f TO=$t bash all.sh 2> log_$f.txt & done; wait
tail -n1 log_*.txt || true; cat all_*.tsv > all.tsv; cat all_*.miss > all.miss 2>/dev/null || true
echo "каталог: $(wc -l < all.tsv) строк, переполненных групп: $(wc -l < all.miss)"
node disc50.mjs all.tsv ../data/disc50.json ../data/disc50-cache.json 6
