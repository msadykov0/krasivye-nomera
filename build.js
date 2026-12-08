// Сборка data.json для сайта из plates.tsv (parse.awk) + apps.tsv; держит список отслеживаемых (свободные/брони/ждут перевода).
// node build.js <plates.tsv> <apps.tsv> <prev data.json> <out data.json> <track.txt>
// Код выхода 3 — данных подозрительно мало по сравнению с прошлым разом (не публиковать).
const fs = require('fs');
const [,, tsvF, appsF, prevF, outF, trackF] = process.argv;
const THR = 92, HORIZON = 100;
const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const day = d => iso(d).slice(0, 10);
const pd = s => { const m = /^(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d)$/.exec(s); return m ? new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5]) : null; };
const days = (a, b) => (a - b) / 864e5;
const cat = s => s[0] === s[1] && s[1] === s[2] ? 1 : (s[0] === s[1] || s[1] === s[2]) ? 2 : s[0] === s[2] ? 3 : 0;
const dnice = d => d[0] === d[1] && d[1] === d[2] ? 'ХХХ' : d[0] !== '0' && d[1] === '0' && d[2] === '0' ? 'Х00' : d[0] === '0' && d[1] === '0' ? '00Х' : d[0] === '0' && d[2] === '0' ? '0Х0' : d[0] === d[2] ? 'ХYХ' : '';
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

let prev = null; try { prev = JSON.parse(read(prevF)); } catch {}
const prevMap = new Map((prev?.plates || []).map(r => [r[0], r]));
const apps = new Map(read(appsF).split('\n').filter(Boolean).map(l => l.split('\t')));
const wanted = new Set(read(process.env.KEYS || '').split('\n').map(s => s.trim()).filter(Boolean));

const out = [], seen = new Set(); let bad = 0;
for (const line of read(tsvF).split('\n')) {
  const c = line.split('\t'); if (c.length < 6) continue;
  const key = c[0], reg = key.slice(0, 2), dig = key.slice(3, 6), ser = key.slice(6, 9);
  const k = cat(ser); if (!k) continue;
  const type = c[2].replace(/c/g, 'с'), st = c[3];
  const auc = c[5].split(';').filter(Boolean).map(a => { const f = a.split('|'); return { d: pd(f[0]), s: f[3] || '' }; }).filter(a => a.d);
  if (!type || !st || !auc.length) { bad++; continue; }            // битая страница — возьмём вчерашнюю запись ниже
  seen.add(key);
  if (/Сатылды|Сатып алынды/.test(st)) continue;
  const past = auc.filter(a => !/Пландалган/.test(a.s)).sort((a, b) => a.d - b.d);
  const fut = auc.filter(a => /Пландалган/.test(a.s)).sort((a, b) => a.d - b.d);
  const first = auc.map(a => a.d).sort((a, b) => a - b)[0];
  let state, final, kind;
  if (!/Аукциондук/.test(type)) {
    if (/Бош/.test(st)) state = 'free'; else if (/Сатып алууну/.test(st)) state = 'busy'; else continue;
    final = past.length ? past[past.length - 1].d : first; kind = 'прошёл';
  } else {
    const lp = past[past.length - 1], hit = fut.find(a => days(a.d, first) >= THR - 1);
    if (!fut.length && lp && days(lp.d, first) >= THR - 1 && /Өткөн жок/.test(lp.s)) { state = 'wait'; final = lp.d; kind = 'прошёл без участников'; }
    else if (hit) { state = 'auction'; final = hit.d; kind = hit === fut[0] ? 'ближайший — финальный' : 'назначен'; }
    else {
      const ds = auc.map(a => a.d).sort((a, b) => a - b); let step = 14;
      if (ds.length >= 2) { step = Math.round(days(ds[ds.length - 1], ds[0]) / (ds.length - 1)); if (step < 7) step = 14; }
      final = new Date(ds[ds.length - 1]); do { final.setDate(final.getDate() + step); } while (days(final, first) < THR);
      state = 'auction'; kind = `≈ оценка (шаг ~${step} дн.)`;
    }
  }
  if (days(final, today) > HORIZON) continue;
  const daysAt = Math.round(days(final, first) * 10) / 10;
  const doubt = daysAt >= THR - 1 && daysAt < THR + 0.5 ? 1 : 0;
  const pr = (c[4] || '').split('/').map(s => +s.replace(/\D/g, '') || 0);
  const price = pr[0] || 0, disc = pr[1] || Math.round(price * 0.8);   // без аукциона цена со скидкой 20%
  const p = prevMap.get(key);
  const since = state === 'free' ? (p && p[5] === 'free' ? (p[12] || '') : (prev ? day(now) : '')) : '';   // в самый первый запуск дату «свободен с» не знаем
  out.push([key, c[1], k, dnice(dig), iso(final), state, doubt, apps.get(key) || '', price, kind, daysAt, day(first), since, disc, fut.length ? iso(fut[0].d) : ""]);
}
// вчерашние записи для номеров, чьи страницы сегодня не скачались
let kept = 0;
for (const [key, r] of prevMap) if (!seen.has(key) && wanted.has(key)) { out.push(r); kept++; }
out.sort((a, b) => a[4].localeCompare(b[4]) || a[2] - b[2] || a[0].localeCompare(b[0]));

const cnt = s => out.filter(r => r[5] === s).length;
const data = { asof: iso(now), trackSince: prev?.trackSince || process.env.TRACK_SINCE || day(now), counts: { all: out.length, free: cnt('free'), busy: cnt('busy'), wait: cnt('wait'), auction: cnt('auction') }, plates: out };
console.log(`build: номеров ${out.length} (свободны ${data.counts.free}, брони ${data.counts.busy}, ждут ${data.counts.wait}, аукцион ${data.counts.auction}); битых страниц ${bad}; взято вчерашних ${kept}`);
if (prev && prev.plates && out.length < prev.plates.length * 0.6) { console.log(`build: СТОП — было ${prev.plates.length}, стало ${out.length}`); process.exit(3); }
fs.writeFileSync(outF, JSON.stringify(data));
fs.writeFileSync(trackF, out.filter(r => r[5] !== 'auction').map(r => r[0]).join('\n') + '\n');
