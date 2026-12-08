#!/usr/bin/env bash
# Список аукционов сайта (все регионы) по статусу ST. Пишет строки в OUT.
#   ST=1 (Пландалган, список по дате ↑): идём, пока дата ≤ UNTIL (ггггммдд)
#   ST=9 (Өткөн жок, список по дате ↓): идём, пока дата ≥ SINCE (ггггммдд)
# Выход 0 — дошли до границы; 2 — оборвалось раньше (сбой сайта).
cd "$(dirname "$0")"
ST=${ST:-1}; OUT=${OUT:-crawl_$ST.txt}; J=$(mktemp); A=$(mktemp)
H=(-H "Faces-Request: partial/ajax" -H "X-Requested-With: XMLHttpRequest")
rows(){ sed -e 's/<[^>]*>/ /g' -e 's/PrimeFaces\.cw([^;]*;//g' | tr -s ' \n\t' ' ' | grep -oE ' [0-9]{2} [0-9]{3} [A-Z]{3} [^.]*[0-9]{2}\.[0-9]{2}\.[0-9]{4} [0-9]{2}:[0-9]{2}' | sed 's/^ //'; }
for i in 1 2 3 4 5 6; do rm -f $J; curl -sS -m 40 -A "Mozilla/5.0" -c $J -b $J https://nomer.srs.kg/auctions.xhtml -o $A && grep -q ViewState $A && break; sleep 10; done
grep -q ViewState $A || { echo "crawl ST=$ST: сайт не отвечает"; exit 2; }
VS=$(grep -oE 'ViewState:2" value="[^"]+"' $A | sed 's/.*value="//;s/"//')
FORM=$(awk 'BEGIN{RS="<form id=\""} /AuctionStatus/ {split($0,a,"\""); print a[1]; exit}' $A)
STSEL=$(grep -oE 'id="j_idt[0-9]+_input" name' $A | head -1 | sed 's/id="//;s/_input".*//')
RGSEL=$(grep -oE 'id="j_idt[0-9]+_input" name' $A | sed -n 2p | sed 's/id="//;s/_input".*//')
ALL=$(grep -oE '<option value="[^"]+" selected="selected" data-escape="true">Бүткүл' $A | head -1 | sed 's/<option value="//;s/".*//')
TOTAL=$(grep -oE 'rowCount:[0-9]+' $A | head -1 | cut -d: -f2)
req(){ curl -sS -m 60 -A "Mozilla/5.0" -c $J -b $J "${H[@]}" https://nomer.srs.kg/auctions.xhtml --data-urlencode "$FORM=$FORM" \
  --data-urlencode "${STSEL}_input=kg.infocom.auction.enums.AuctionStatus@$ST" --data-urlencode "${RGSEL}_input=$ALL" --data-urlencode "digits=" --data-urlencode "series=" --data-urlencode "javax.faces.ViewState=$VS" "$@"; }
for try in 1 2 3 4; do req --data-urlencode "javax.faces.source=$STSEL" --data-urlencode "javax.faces.partial.event=change" --data-urlencode "javax.faces.partial.execute=$STSEL" \
  --data-urlencode "javax.faces.partial.render=table $FORM" --data-urlencode "javax.faces.behavior.event=valueChange" --data-urlencode "javax.faces.partial.ajax=true" -o $A.r && grep -q 'partial-response' $A.r && break; sleep 5; done
pg(){ for try in 1 2 3 4 5; do o=$(req --data-urlencode "javax.faces.source=table" --data-urlencode "javax.faces.partial.execute=table" --data-urlencode "javax.faces.partial.render=table" --data-urlencode "javax.faces.partial.ajax=true" --data-urlencode "table=table" --data-urlencode "table_pagination=true" --data-urlencode "table_first=$1" --data-urlencode "table_rows=10" --data-urlencode "table_encodeFeature=true" | rows); [ -n "$o" ] && break; sleep $((try*3)); done; echo "$o"; }
: > "$OUT"; f=0; rc=2
while [ $f -lt 80000 ]; do
  out=$(pg $f); [ -z "$out" ] && { [ -n "$TOTAL" ] && [ $f -ge "$TOTAL" ] && rc=0; break; }
  echo "$out" >> "$OUT"
  last=$(echo "$out" | tail -1 | awk '{print $(NF-1)}' | awk -F. '{print $3$2$1}')
  if [ "$ST" = 1 ] && [ "$last" -gt "${UNTIL:-99999999}" ]; then rc=0; break; fi
  if [ "$ST" = 9 ] && [ "$last" -lt "${SINCE:-0}" ]; then rc=0; break; fi
  f=$((f+10))
done
rm -f $J $A $A.r
echo "crawl ST=$ST: строк $(wc -l < "$OUT") (всего на сайте $TOTAL), код $rc"
exit $rc
