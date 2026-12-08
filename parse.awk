# Разбор страниц номеров: одна строка TSV на номер
# key  region_name  type  status  price  auctions(date|conf|all|status;...)  bookings_count
BEGINFILE { buf = "" }
{ buf = buf " " $0 }
ENDFILE {
    gsub(/<script[^>]*>[^<]*<\/script>/, " ", buf)
    gsub(/<[^>]*>/, " ", buf); gsub(/&nbsp;|\xc2\xa0/, " ", buf); gsub(/[ \t\r\n]+/, " ", buf)
    key = FILENAME; sub(/.*\//, "", key); sub(/\.html$/, "", key)
    typ = ""; st = ""; price = ""; rname = ""
    if (match(buf, /Тиби [^ ]+ Макамы [^0-9]+ Баасы [0-9 \/]+/)) {
        s = substr(buf, RSTART, RLENGTH)
        t = s; sub(/^Тиби /, "", t); typ = t; sub(/ Макамы.*/, "", typ); gsub(/c/, "с", typ)
        t = s; sub(/.* Макамы /, "", t); st = t; sub(/ Баасы.*/, "", st)
        t = s; sub(/.* Баасы /, "", t); price = t; sub(/ *$/, "", price)
    }
    if (match(buf, / [0-9][0-9] [^0-9]+ KG /)) { rname = substr(buf, RSTART + 4, RLENGTH - 8) }
    out = ""; t = buf
    while (match(t, /[0-9][0-9]\.[0-9][0-9]\.[0-9]{4} [0-9][0-9]:[0-9][0-9] Тастыкталган [0-9]+ Бардыгы \/ [0-9]+ [^0-9]+/)) {
        s = substr(t, RSTART, RLENGTH); t = substr(t, RSTART + RLENGTH)
        split(s, w, " ")
        stt = s; sub(/^.* Бардыгы \/ [0-9]+ /, "", stt); sub(/ +(Күнү|Колдонуучулук|©).*$/, "", stt); sub(/ +$/, "", stt)
        out = out (out == "" ? "" : ";") w[1] " " w[2] "|" w[4] "|" w[7] "|" stt
    }
    printf "%s\t%s\t%s\t%s\t%s\t%s\n", key, rname, typ, st, price, out
}
