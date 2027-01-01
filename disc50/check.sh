#!/usr/bin/env bash
# Раз в день (первый запуск после 01:00 по Бишкеку) — полная сверка. CHECK=1 — провести сейчас.
cd "$(dirname "$0")"; hm=$((10#$(date +%H%M))); last=$(grep -oE '"date": *"[0-9-]*"' ../data/check.json 2>/dev/null | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}')
if [ "$hm" -lt 30 ] || [ "$hm" -ge 2200 ]; then echo "около полуночи сайт не нагружаем"; exit 0; fi
if [ "$CHECK" != 1 ] && { [ "$hm" -lt 100 ] || [ "$last" = "$(date +%F)" ]; }; then echo "сверка за сегодня уже была или ещё рано (последняя: ${last:-нет})"; exit 0; fi
rm -f chk-*.tsv
MAXMIN=10 node auctions.mjs failed chk-failed.tsv "$(date -d '-14 days' +%F)" 5 &
MAXMIN=5 node auctions.mjs unpaid chk-unpaid.tsv "$(date -d '-60 days' +%F)" 2 & wait
node check.mjs chk-failed.tsv chk-unpaid.tsv ../data 6
