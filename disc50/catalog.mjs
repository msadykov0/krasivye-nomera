// Каталог nomer.srs.kg/plates.xhtml: все номера со скидкой (свободные и в брони) → TSV «key⇥цена⇥free|busy».
// Поля формы (j_idtNN) и коды регионов сайт меняет — берём их со страницы. Каждый ответ сверяем с запрошенными цифрами.
// node catalog.mjs out.tsv [P=8] [FROM=0] [TO=999]      Код 2 — форма не фильтрует (сайт изменился) или собрано слишком мало.
import fs from 'fs';
const [, , outF, Pc = '8', FROM = '0', TO = '999'] = process.argv;
const U = 'https://nomer.srs.kg/plates.xhtml', UA = { 'User-Agent': 'Mozilla/5.0' };
const LIMIT = Date.now() + (+process.env.MAXMIN || 100) * 6e4;
const sleep = ms => new Promise(r => setTimeout(r, ms));
class Session {
  static c = 0;
  async open() {
    const r = await fetch(U, { headers: UA, signal: AbortSignal.timeout(40000) }); const h = await r.text();
    this.ck = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const i = h.lastIndexOf('<form'); const f = h.slice(i);
    this.form = f.match(/<form id="([^"]+)"/)[1];
    this.vs = [...f.matchAll(/name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/g)].at(-1)[1];
    const sel = [...f.matchAll(/<select[^>]*name="([^"]+)_input"[^>]*>([\s\S]*?)<\/select>/g)].map(m => ({ id: m[1], o: m[2] }));
    this.st = sel.find(s => /value="notSold"/.test(s.o)).id; this.reg = sel.find(s => /value="[0-9a-f-]{36}"/.test(s.o)).id;
    const bools = sel.filter(s => /value="true"/.test(s.o)); this.disc = bools[0].id; this.prod = bools[1].id;   // порядок на странице: скидка, өндүрүлгөн
    this.all = this.o1(sel.find(s => s.id === this.reg).o); this.n = 0;
  }
  o1(o) { return o.match(/<option value="([^"]+)"/)[1]; }
  async post(extra, q) {
    const b = new URLSearchParams({ [this.form]: this.form, [this.st + '_input']: q.st, [this.disc + '_input']: 'true', [this.prod + '_input']: '', [this.reg + '_input']: this.all, digits: q.dig, series: '', 'javax.faces.ViewState': this.vs, 'javax.faces.partial.ajax': 'true', ...extra });
    const r = await fetch(U, { method: 'POST', headers: { ...UA, cookie: this.ck, 'Faces-Request': 'partial/ajax', 'X-Requested-With': 'XMLHttpRequest' }, body: b, signal: AbortSignal.timeout(60000) });
    const t = await r.text(); if (!r.ok || !t.includes('partial-response')) throw new Error('ответ ' + r.status);
    const v = t.match(/ViewState[^>]*"><!\[CDATA\[([^\]]+)/); if (v) this.vs = v[1];
    return t;
  }
  rows(t) {
    return t.split('<li class="ui-datalist-item').slice(1).map(x => {
      const k = x.match(/region=(\d+)&amp;symbols=(\d{3})([A-Z]{3})/); if (!k) return null;
      const s = x.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|\u00a0/g, '').replace(/\s+/g, ' ').match(/KG \d+ [A-Z]{3} (\d[\d ]*)/);
      return { key: `${k[1].padStart(2, '0')}_${k[2]}${k[3]}`, dig: k[2], disc: /discounted-sign/.test(x), price: s ? +s[1].replace(/\D/g, '') : 0 };
    }).filter(Boolean);
  }
  async query(st, dig) {
    const q = { st, dig }, t = await this.post({ 'javax.faces.source': this.st, 'javax.faces.partial.event': 'change', 'javax.faces.behavior.event': 'valueChange', 'javax.faces.partial.execute': [this.st, this.disc, this.prod, this.reg, 'digits', 'series'].join(' '), 'javax.faces.partial.render': 'table ' + this.form }, q);
    const m = t.replace(/<[^>]*>/g, ' ').match(/Табылды[^0-9]*(\d+)/); const rc = t.match(/rowCount:(\d+)/); const n = m ? +m[1] : rc ? +rc[1] : 0;
    const L = this.rows(t); const size = Math.max(L.length, 1);
    for (let f = L.length; f < n && L.length; f += size) {
      const p = this.rows(await this.post({ 'javax.faces.source': 'table', 'javax.faces.partial.execute': 'table', 'javax.faces.partial.render': 'table', table: 'table', table_pagination: 'true', table_first: String(f), table_rows: String(size), table_encodeFeature: 'true' }, q));
      if (!p.length) break; L.push(...p);
    }
    if (L.some(r => r.dig !== dig)) throw new Error('фильтр не сработал');
    if (new Set(L.map(r => r.key)).size < n) throw new Error(`неполный список ${new Set(L.map(r => r.key)).size}/${n}`);
    return L;
  }
}
const Q = []; for (let i = +FROM; i <= +TO; i++) for (const st of ['notSold', 'booked']) Q.push([st, String(i).padStart(3, '0')]);
let i = 0, bad = 0, done = 0; const out = new Map(), miss = [];
await Promise.all(Array.from({ length: +Pc }, async () => {
  let s = null;
  while (i < Q.length && Date.now() < LIMIT) {
    const [st, dig] = Q[i++]; let ok = false, err = '';
    for (let t = 1; t <= 4 && !ok; t++) try {
      if (!s || s.n > 60) { s = new Session(); await s.open(); }
      s.n++; for (const r of await s.query(st, dig)) if (r.disc || st === 'booked') out.set(r.key, [r.key, r.price, st === 'booked' ? 'busy' : 'free'].join('\t'));
      ok = true;
    } catch (e) { err = e.message; s = null; await sleep(1500 * t); }
    if (!ok) { bad++; miss.push(`${st} ${dig}: ${err}`); }
    if (++done === 24 && bad > 12) { console.error('СТОП: каталог не фильтрует — форма сайта изменилась. ' + miss[0]); process.exit(2); }
    if (++Session.c % 250 === 0) console.error(`${Session.c}/${Q.length}, номеров ${out.size}, ошибок ${bad}`);
  }
}));
const left = Q.length - done;
console.error(`каталог: номеров ${out.size}, запросов ${done}/${Q.length}, ошибок ${bad}${miss.length ? ' · ' + miss.slice(0, 5).join('; ') : ''}`);
fs.writeFileSync(outF, [...out.values()].join('\n') + '\n');
if (bad + left > Q.length * 0.02) process.exit(2);
