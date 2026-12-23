// Все красивые номера без аукциона (catalog.mjs → all.tsv) -> data/disc50.json: свободные и в брони, со скидкой 20% и 50%.
// Полная цена и последний аукцион безаукционного номера не меняются — берём из кэша (data/disc50-cache.json),
// страницу открываем только для новых номеров и для тех, что в брони (срок брони).
// Серии из трёх разных букв не берём. Скидка 50% — в 00:00 через 6 месяцев после ВЫХОДА в бронь (не после последнего аукциона):
//   выход = первый аукцион + 3 месяца, а если последний аукцион был не раньше — следующий день после него. Проверено на номерах июня 2026.
// node disc50.mjs all.tsv ../data/disc50.json ../data/disc50-cache.json [P=6]
import fs from 'fs'; import { add3, T, iso } from './auc.mjs';
const [, , inT, outF, cacheF, Pc] = process.argv; const P = +Pc || 6;
const cat = s => s[0] === s[1] && s[1] === s[2] || s[0] === s[1] || s[1] === s[2] || s[0] === s[2];
const half = (p, f) => f > 0 && Math.abs(p * 2 - f) <= 2;
const d50 = (first, last) => { if (!first || !last) return ''; const n = T(last.slice(0, 10)); n.setUTCDate(n.getUTCDate() + 1); const out = [add3(first), iso(n).slice(0, 10)].sort()[1]; return add3(add3(out)); };
let cache = {}; try { cache = JSON.parse(fs.readFileSync(cacheF, 'utf8')); } catch { }
const seen = new Set(), list = [];
for (const l of fs.readFileSync(inT, 'utf8').split('\n')) {
  const m = l.match(/^((\d\d)_(\d{3})([A-Z]{3}))\t(\d+)\t(free|busy)/); if (!m) continue;   // строки catalog.mjs
  const key = m[1]; if (seen.has(key)) continue; seen.add(key);
  if (!cat(m[4])) continue;
  list.push({ key, reg: +m[2], sym: m[3] + m[4], price: +m[5], busy: m[6] === 'busy' });
}
const dt = s => { const m = s.match(/(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d)/); return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4]}:${m[5]}` : ''; };
const txt = h => h.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u00a0/g, '').replace(/\s+/g, ' ');
async function page(x) {
  for (let t = 1; t <= 3; t++) {
    try {
      const r = await fetch(`https://nomer.srs.kg/plate.xhtml?region=${x.reg}&symbols=${x.sym}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(40000) });
      const t0 = txt(await r.text());
      const m = t0.match(/Баасы (\d[\d ]*?) \/ (\d[\d ]*?) /); if (!m) throw new Error('нет цены');
      x.full = +m[1].replace(/\D/g, ''); x.price = +m[2].replace(/\D/g, '');
      const auc = [...t0.matchAll(/(\d\d\.\d\d\.\d{4} \d\d:\d\d) Тастыкталган \d+ Бардыгы \/ \d+ (Өткөн жок|Өттү|Пландалган|[^\d]{1,20}?)(?= \d\d\.| ©|$)/g)]
        .filter(a => !/Пландалган/.test(a[2])).map(a => dt(a[1])).sort();
      x.last = auc.at(-1) || '';
      const h1 = t0.indexOf('Колдонуучу'), h2 = t0.indexOf('Колдонуучу', h1 + 1);   // первая таблица = активные брони
      const act = h1 < 0 ? '' : t0.slice(h1, h2 > 0 ? h2 : undefined);
      const b = x.busy && act.match(/\d\d\.\d\d\.\d{4} \d\d:\d\d (\d\d\.\d\d\.\d{4} \d\d:\d\d) Төлөнө элек/);
      x.dl = b ? dt(b[1]) : '';
      x.first = auc[0] || ''; cache[x.key] = [x.full, x.last, x.first]; return true;
    } catch (e) { await new Promise(s => setTimeout(s, 1500 * t)); }
  }
  return false;
}
const todo = list.filter(x => x.busy || !cache[x.key] || cache[x.key].length < 3 && !half(x.price, cache[x.key][0]));
let i = 0, done = 0, bad = 0;
await Promise.all(Array.from({ length: P }, async () => {
  while (i < todo.length) { const x = todo[i++]; if (!(await page(x))) bad++; if (++done % 500 === 0) console.error(`${done}/${todo.length}`); }
}));
const now = new Date(Date.now() + 6 * 36e5), p2 = n => String(n).padStart(2, '0');
const asof = `${now.getUTCFullYear()}-${p2(now.getUTCMonth() + 1)}-${p2(now.getUTCDate())} ${p2(now.getUTCHours())}:${p2(now.getUTCMinutes())}`;
const out = [];
for (const x of list) {
  const c = cache[x.key]; if (!c || !c[0]) continue;
  const full = c[0], last = c[1], price = x.price;                                // цена со страницы, иначе из каталога
  out.push([x.key, full, price, x.busy ? 'busy' : 'free', last, x.dl || '', d50(c[2] || (half(price, full) ? '2000-01-01' : ''), last)]);
}
if (out.length < 1000) { console.error(`слишком мало номеров (${out.length}) — файл не перезаписан`); process.exit(1); }
fs.writeFileSync(outF, JSON.stringify({ asof, plates: out }));
fs.writeFileSync(cacheF, JSON.stringify(cache));
console.error(`номеров ${list.length}, страниц открыто ${todo.length} (ошибок ${bad}); в файле ${out.length}, из них 50%: ${out.filter(r => Math.abs(r[2] * 2 - r[1]) <= 2).length}`);
