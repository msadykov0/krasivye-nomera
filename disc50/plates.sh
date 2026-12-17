#!/usr/bin/env bash
# Каталог nomer.srs.kg/plates.xhtml с фильтрами. STATUS=notSold|booked|"" DISC=true|false|"" DIG=777 SER= REG=uuid|"" MAXP=страниц
J=$(mktemp); A=$(mktemp); U=https://nomer.srs.kg/plates.xhtml
H=(-H "Faces-Request: partial/ajax" -H "X-Requested-With: XMLHttpRequest")
curl -sS -m 40 -A "Mozilla/5.0" -c $J -b $J $U -o $A
VS=$(grep -oE 'ViewState:2" value="[^"]+"' $A | sed 's/.*value="//;s/"//'); [ -z "$VS" ] && VS=$(grep -oE 'name="javax.faces.ViewState"[^>]*value="[^"]+"' $A | tail -1 | sed 's/.*value="//;s/"//')
FORM=$(grep -oE '<form id="[^"]+"' $A | sed 's/<form id="//;s/"//' | tail -1)
ALLREG=$(grep -oE '<option value="[^"]+" selected="selected" data-escape="true">Бүткүл' $A | sed 's/<option value="//;s/".*//')
s=(j_idt53 j_idt61 j_idt68 j_idt75)
body(){ printf -- '--data-urlencode %s ' ; }
req(){ curl -sS -m 60 -A "Mozilla/5.0" -c $J -b $J "${H[@]}" $U --data-urlencode "$FORM=$FORM" \
  --data-urlencode "j_idt53_input=${STATUS-notSold}" --data-urlencode "j_idt61_input=${DISC-}" --data-urlencode "j_idt68_input=${PROD-}" \
  --data-urlencode "j_idt75_input=${REG:-$ALLREG}" --data-urlencode "digits=${DIG-}" --data-urlencode "series=${SER-}" --data-urlencode "javax.faces.ViewState=$VS" "$@"; }
rows(){ sed -e 's/<[^>]*>/ /g' -e 's/\$(function[^;]*;//g' | tr -s ' \n\t' ' ' | grep -oE ' [0-9]{2} [^K]{0,40}KG [0-9]{3} [A-Z]{3} [0-9 ]+%?' ; }
links(){ grep -oE 'region=[0-9]+&amp;symbols=[0-9]{3}[A-Z]{3}' | sed 's/&amp;/ /'; }
req --data-urlencode "javax.faces.source=j_idt75" --data-urlencode "javax.faces.partial.event=change" --data-urlencode "javax.faces.partial.execute=j_idt53 j_idt61 j_idt68 j_idt75 digits series" \
  --data-urlencode "javax.faces.partial.render=table $FORM" --data-urlencode "javax.faces.behavior.event=valueChange" --data-urlencode "javax.faces.partial.ajax=true" -o $A.r
echo "FOUND $(sed 's/<[^>]*>/ /g' $A.r | grep -oE 'Табылды[^0-9]*[0-9]+' | grep -oE '[0-9]+$' | head -1)"
grep -oE 'lp-pub-wrap[^"]*"|region=[0-9]+&amp;symbols=[0-9A-Z]+|lp-pub-discounted-sign">%|<span[^>]*>[0-9 ]+ ?</span>' $A.r | head -0
R=${ROWS:-10}; for ((f=0; f<${MAXP:-1}*R; f+=R)); do
  [ $f -gt 0 ] && req --data-urlencode "javax.faces.source=table" --data-urlencode "javax.faces.partial.execute=table" --data-urlencode "javax.faces.partial.render=table" --data-urlencode "javax.faces.partial.ajax=true" --data-urlencode "table=table" --data-urlencode "table_pagination=true" --data-urlencode "table_first=$f" --data-urlencode "table_rows=$R" --data-urlencode "table_encodeFeature=true" -o $A.r
  # каждая карточка: ссылка, класс, «%», цена
  awk 'BEGIN{RS="<li class=\"ui-datalist-item"} NR>1 { k=""; if (match($0,/region=[0-9]+&amp;symbols=[0-9]+[A-Z]+/)) k=substr($0,RSTART,RLENGTH); gsub(/&amp;/," ",k); d=($0 ~ /discounted-sign/)?"%":"-"; c=""; if (match($0,/lp-pub [A-Z_]+/)) c=substr($0,RSTART+7,RLENGTH-7); t=$0; gsub(/<[^>]*>/," ",t); gsub(/\$\(function[^;]*;/,"",t); gsub(/[ \t\n]+/," ",t); p=""; gsub(/\302\240/,"",t); if (match(t,/KG [0-9]+ [A-Z][A-Z][A-Z] [0-9]+/)) { p=substr(t,RSTART,RLENGTH); sub(/^KG [0-9]+ [A-Z]+ /,"",p) }; print k"\t"d"\t"c"\t"p }' $A.r
done
rm -f $J $A $A.r
