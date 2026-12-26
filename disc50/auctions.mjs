// Список аукционов nomer.srs.kg/auctions.xhtml → TSV «key⇥гггг-мм-дд чч:мм⇥заявки». Страницы качаем параллельно, у каждого потока своя сессия.
// node auctions.mjs plan|failed|unpaid out.tsv до_или_с(гггг-мм-дд) [P=5]     plan: назначенные до даты; failed: «Өткөн жок» с даты; unpaid: «Сатып алынган жок» (выиграли, но не выкупили) с даты
import fs from 'fs';
const [, , mode, outF, border, Pc = '5'] = process.argv;
const U = 'https://nomer.srs.kg/auctions.xhtml', UA = { 'User-Agent': 'Mozilla/5.0' }, sleep = ms => new Promise(r => setTimeout(r, ms));
const LIMIT = Date.now() + (+process.env.MAXMIN || 60) * 6e4, SIZE = 10;   // больше 10 строк за раз сайт не отдаёт
const want = `kg.infocom.auction.enums.AuctionStatus@${{ plan: 1, unpaid: 8 }[mode] || 9}`;
class Session {
  async open() {
    const r = await fetch(U, { headers: UA, signal: AbortSignal.timeout(40000) }); const h = await r.text();
    this.ck = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const p = h.indexOf('AuctionStatus@'), i = h.lastIndexOf('<form', p), f = h.slice(i, h.indexOf('</form>', i));
    this.form = f.match(/<form id="([^"]+)"/)[1];
    this.vs = f.match(/name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/)[1];
    const sel = [...f.matchAll(/<select[^>]*name="([^"]+)_input"[^>]*>([\s\S]*?)<\/select>/g)].map(m => ({ id: m[1], o: m[2] }));
    this.st = sel.find(s => s.o.includes('AuctionStatus@')).id;
    this.base = Object.fromEntries(sel.map(s => [s.id + '_input', s.id === this.st ? want : (s.o.match(/<option value="([^"]*)"[^>]*selected/) || s.o.match(/<option value="([^"]*)"/))[1]]));
    this.t0 = await this.post({ 'javax.faces.source': this.st, 'javax.faces.partial.event': 'change', 'javax.faces.behavior.event': 'valueChange', 'javax.faces.partial.execute': [...sel.map(s => s.id), 'digits', 'series'].join(' '), 'javax.faces.partial.render': 'table ' + this.form });
  }
  async post(x) {
    const b = new URLSearchParams({ [this.form]: this.form, ...this.base, digits: '', series: '', 'javax.faces.ViewState': this.vs, 'javax.faces.partial.ajax': 'true', ...x });
    const r = await fetch(U, { method: 'POST', headers: { ...UA, cookie: this.ck, 'Faces-Request': 'partial/ajax', 'X-Requested-With': 'XMLHttpRequest' }, body: b, signal: AbortSignal.timeout(60000) });
    const t = await r.text(); if (!r.ok || !t.includes('partial-response')) throw new Error('ответ ' + r.status);
    const v = t.match(/ViewState[^>]*"><!\[CDATA\[([^\]]+)/); if (v) this.vs = v[1]; return t;
  }
  page(n) { return this.post({ 'javax.faces.source': 'table', 'javax.faces.partial.execute': 'table', 'javax.faces.partial.render': 'table', table: 'table', table_pagination: 'true', table_first: String(n * SIZE), table_rows: String(SIZE), table_encodeFeature: 'true' }); }
}
const parse = t => { const x = t.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  return [...x.matchAll(/ (\d\d) (\d{3}) ([A-Z]{3}) ([^.]*?)(\d\d)\.(\d\d)\.(\d{4}) (\d\d:\d\d)/g)].map(m => ({ key: `${m[1]}_${m[2]}${m[3]}`, d: `${m[7]}-${m[6]}-${m[5]} ${m[8]}`, st: m[4].trim(), i: m.index })) };
const over = d => mode === 'plan' ? d.slice(0, 10) > border : d.slice(0, 10) < border;
const out = new Map(); let next = 0, stop = Infinity, bad = 0, total = 0, dbg = '';
await Promise.all(Array.from({ length: +Pc }, async () => {
  let s = null;
  while (next < stop && Date.now() < LIMIT) {
    const n = next++; let ok = false;
    for (let t = 1; t <= 5 && !ok; t++) try {
      if (!s) { s = new Session(); await s.open(); total = +(s.t0.match(/rowCount:(\d+)/) || [])[1] || total; }
      const h = await s.page(n), L = parse(h); if (n === 0) dbg = h;
      if (!L.length) { if (total && n * SIZE >= total) { stop = Math.min(stop, n); ok = true; break; } throw new Error('пусто'); }
      for (const r of L) if (!over(r.d)) { const o = out.get(r.key); if (!o || r.d < o.d) out.set(r.key, r); }
      if (over(L.at(-1).d)) stop = Math.min(stop, n + 1); ok = true;
    } catch (e) { s = null; if (t === 5) console.error(`стр. ${n}: ${e.message}`); await sleep(1500 * t); }
    if (!ok) { bad++; if (bad > 10) { console.error('СТОП: много ошибок'); process.exit(2); } }
  }
}));
if (process.env.DBG) fs.writeFileSync(process.env.DBG, dbg);
console.error(`аукционы ${mode}: номеров ${out.size}, страниц ${next} (по ${SIZE}), всего строк на сайте ${total}, ошибок ${bad}`);
fs.writeFileSync(outF, [...out.values()].map(r => [r.key, r.d, r.st].join('\t')).join('\n') + '\n');
if (!out.size || Date.now() >= LIMIT || bad > 3) process.exit(2);
