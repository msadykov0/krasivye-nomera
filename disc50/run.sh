#!/usr/bin/env bash
# Сбор данных сайта (GitHub Actions): каталог → data/disc50.json; аукционы → data/data.json. Части независимы: сбой одной не портит другую.
cd "$(dirname "$0")"; rc=0
# в полночь сайт занят выходом номеров — не нагружаем его с 23:15 до 00:12
hm=$(date +%H%M); if [ "$hm" -ge 2315 ] || [ "$hm" -lt 0012 ]; then s=$(( $(date -d "$([ "$hm" -ge 2315 ] && echo tomorrow || echo today) 00:12" +%s) - $(date +%s) )); echo "жду 00:12 ($s с)"; sleep "$s"; fi
echo "== каталог $(date +%T)"
MAXMIN=50 node catalog.mjs all.tsv 8 && node disc50.mjs all.tsv ../data/disc50.json ../data/disc50-cache.json 6 || { echo "::error::скидки не обновлены"; rc=1; }
echo "== аукционы $(date +%T)"
# выиграли, но не выкупили: номер снова ждёт аукциона, а в «Өткөн жок» его нет. Сбой этого списка остальному не мешает
rm -f unpaid.tsv; MAXMIN=5 node auctions.mjs unpaid unpaid.tsv "$(date -d "-60 days" +%F)" 3 || echo "::warning::список невыкупленных не получен"
MAXMIN=25 node auctions.mjs plan plan.tsv "$(date -d '+120 days' +%F)" 5 && MAXMIN=20 node auctions.mjs failed failed.tsv "$(date -d '-3 days' +%F)" 5 \
  && { cat unpaid.tsv >> failed.tsv 2>/dev/null || true; } && PLANTO=$(date -d "+119 days" +%F) node auc.mjs plan.tsv failed.tsv ../data/data.json ../data/track.txt 6 || { echo "::error::аукционы не обновлены"; rc=1; }
echo "== готово $(date +%T)"; exit $rc
