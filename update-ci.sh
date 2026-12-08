#!/usr/bin/env bash
# Обновление данных сайта на серверах GitHub (запускается из .github/workflows/update.yml)
set -u; cd "$(dirname "$0")"; mkdir -p data
echo "===== $(date '+%d.%m.%Y %T') начало"
beauty(){ awk '{k=$1"_"$2$3; s=$3; a=substr(s,1,1);b=substr(s,2,1);c=substr(s,3,1); if(a==b||b==c||a==c) print k}'; }
run(){ for t in 1 2 3; do "$@" && return 0; echo "повтор через 2 мин"; sleep 120; done; return 1; }
run env ST=1 UNTIL=$(date -d '+35 days' +%Y%m%d) OUT=c1.txt bash crawl.sh || { echo "СТОП: список аукционов не собран"; exit 1; }
run env ST=9 SINCE=$(date -d '-5 days' +%Y%m%d) OUT=c9.txt bash crawl.sh || { echo "СТОП: список «Өткөн жок» не собран"; exit 1; }
awk '{k=$1"_"$2$3; s=$3; a=substr(s,1,1);b=substr(s,2,1);c=substr(s,3,1); if(a==b||b==c||a==c){ m=$0; sub(/^.*Пландалган /,"",m); sub(/ Тастыкталган.*/,"",m); print k"\t"m } }' c1.txt | sort -u > apps.tsv
{ cut -f1 apps.tsv; beauty < c9.txt; cat data/track.txt 2>/dev/null; } | grep -E '^[0-9]{2}_[0-9]{3}[A-Z]{3}$' | sort -u > keys.txt
echo "номеров к проверке: $(wc -l < keys.txt)"
rm -rf pages; P=6 bash fetch.sh keys.txt pages
[ -f pages/_failed.txt ] && { sleep 60; P=3 bash fetch.sh keys.txt pages; }
awk -f parse.awk pages/*.html > plates.tsv
KEYS=keys.txt TRACK_SINCE=2026-12-03 node build.js plates.tsv apps.tsv data/data.json data/data.new data/track.new || { echo "СТОП: сборка данных — данные не обновлены"; exit 1; }
mv data/data.new data/data.json; mv data/track.new data/track.txt
echo "===== $(date '+%d.%m.%Y %T') готово"
