#!/usr/bin/env bash
# Все номера со скидкой (свободные или в брони): по цифрам 000..999; >64 — по регионам; >64 — ещё и «Өндүрүлгөн» да/нет
cd "$(dirname "$0")"; OUT=${OUT:-all.tsv}; FROM=${FROM:-0}; TO=${TO:-999}; MISS=${OUT%.tsv}.miss; : > "$OUT"; : > "$MISS"
q(){ STATUS=$1 DISC=true DIG=$2 REG=$3 PROD=$4 MAXP=1 timeout 90 bash plates.sh 2>/dev/null; }
put(){ echo "$1" | grep symbols | sed "s/\$/\t$2/" >> "$OUT"; }
cnt(){ echo "$1" | head -1 | grep -oE '[0-9]+$'; }
for st in ${STS:-notSold booked}; do
 for ((i=FROM; i<=TO; i++)); do d=$(printf %03d $i)
  o=$(q $st $d "" ""); n=$(cnt "$o")
  if [ "${n:-0}" -le 64 ]; then put "$o" $st; else
   while IFS=$'\t' read u name; do o2=$(q $st $d $u ""); n2=$(cnt "$o2")
    if [ "${n2:-0}" -le 64 ]; then put "$o2" $st; else
     for pr in true false; do o3=$(q $st $d $u $pr); n3=$(cnt "$o3"); put "$o3" $st; [ "${n3:-0}" -gt 64 ] && echo "$st $d $name prod=$pr: $n3" >> "$MISS"; done
    fi
   done < regs.tsv
  fi
  [ $((i % 50)) -eq 0 ] && echo "$(date +%T) $st $d: строк $(wc -l < "$OUT")" >&2
 done
done
