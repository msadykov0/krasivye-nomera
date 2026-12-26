// Номера, которые ещё на аукционе → data/data.json. Дата выхода в бронь считается по правилу сайта (проверено на снимках 16–23.12.2026):
//  D = первый аукцион + 3 месяца. Если назначен аукцион не раньше D — номер выходит после него (kind=set).
//  Если в день D аукциона не назначено — выходит в 00:00 дня D (kind=gap). Новые аукционы публикуются по понедельникам, поэтому дальше — оценка (kind=est).
// node auc.mjs plan.tsv failed.tsv ../data/data.json ../data/track.txt [P=8]      KEYS=файл — добавить ключи к проверке
import fs from 'fs'; import { fileURLToPath } from 'url';
const p2 = n => String(n).padStart(2, '0');
export const iso = d => `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
export const T = s => { const m = /^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?/.exec(s); return new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0))); };   // «настенное» время Бишкека как UTC
export const cat = s => s[0] === s[1] && s[1] === s[2] ? 1 : (s[0] === s[1] || s[1] === s[2]) ? 2 : s[0] === s[2] ? 3 : 0;
export const dnice = d => d[0] === d[1] && d[1] === d[2] ? 'ХХХ' : d[0] !== '0' && d[1] === '0' && d[2] === '0' ? 'Х00' : d[0] === '0' && d[1] === '0' ? '00Х' : d[0] === '0' && d[2] === '0' ? '0Х0' : d[0] === d[2] ? 'ХYХ' : '';
export const pretty = k => !!cat(k.slice(6));   // серии из трёх разных букв владельцу не нужны — не собираем совсем
export const add3 = s => { const d = T(s.slice(0, 10)), t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d.getUTCDate(), last)); return iso(t).slice(0, 10); };
const plus = (s, n) => { const d = T(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const monday = s => { let d = plus(s.slice(0, 10), 1); while (T(d).getUTCDay() !== 1) d = plus(d, 1); return d.slice(0, 10); };   // первый понедельник после дня s
// → [дата выхода 'гггг-мм-дд чч:мм', kind]
export function exit(first, last, next, now) {
  const D = add3(first), D0 = D + ' 00:00', today = now.slice(0, 10);
  let t = next && next > now ? next : '';
  if (t && t.slice(0, 10) >= D) return [t, 'set'];
  if (!t) {
    if (D <= today) return [D > (last || '').slice(0, 10) ? D0 : last, 'gap'];          // срок настал: вот-вот переведут
    const M = monday(today); if (D <= M) return [D0, 'gap'];
    t = [plus((last || now).slice(0, 10), 14), plus(M, 3)].sort().at(-1).slice(0, 10) + (last || ' 12:00').slice(-6);
    if (t.slice(0, 10) >= D) return [t, 'est'];
  } else if (D <= monday(t)) return [D0, 'gap'];
  for (let i = 0; i < 12; i++) { if (t.slice(0, 10) >= D) return [t, 'est']; if (D <= monday(t)) return [D0, 'est']; t = plus(t, 14); }
  return [D0, 'est'];
}
const dt = s => `${s.slice(6, 10)}-${s.slice(3, 5)}-${s.slice(0, 2)} ${s.slice(11, 16)}`;
export function parsePage(h) {
  const x = h.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u00a0/g, ' ').replace(/\s+/g, ' ');
  const m = x.match(/Тиби (\S+) Макамы (.+?) Баасы ([\d ]+)(?:\/ ([\d ]+))?/); if (!m) return null;
  const auc = [...x.matchAll(/(\d\d\.\d\d\.\d{4} \d\d:\d\d) Тастыкталган \d+ Бардыгы \/ \d+ ([^\d©]+)/g)].map(a => ({ d: dt(a[1]), plan: /Пландалган/.test(a[2]) })).sort((a, b) => a.d < b.d ? -1 : 1);
  const n = s => +(s || '').replace(/\D/g, '') || 0;
  return { auction: /^Аукциондук/.test(m[1]), sold: /Сатылды|Сатып алынды/.test(m[2]), pay: /Сатып алууну/.test(m[2]), free: /Бош/.test(m[2]), price: n(m[3]), disc: n(m[4]),
    first: auc[0]?.d || '', last: auc.filter(a => !a.plan).at(-1)?.d || '', next: auc.find(a => a.plan)?.d || '' };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , planF, failF, dataF, trackF, Pc = '8'] = process.argv;
  const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, lines = f => read(f).split('\n').map(l => l.trim()).filter(Boolean);
  const now = iso(new Date(Date.now() + 6 * 36e5)), today = now.slice(0, 10);
  let prev = null; try { prev = JSON.parse(read(dataF)); } catch { }
  const pm = new Map((prev?.plates || []).map(r => [r[0], r]));
  // кэш страниц: key → [первый аукцион, последний прошедший, назначенный, цена]
  const cacheF = dataF.replace('data.json', 'auc-cache.json'); let cache = {}; try { cache = JSON.parse(read(cacheF)); } catch { for (const r of pm.values()) if (r.length >= 18 && (r[5] === 'auction' || r[5] === 'wait')) cache[r[0]] = [r[11], r[17], r[14], r[8]]; }
  const plan = new Map(lines(planF).map(l => l.split('\t')).map(c => [c[0], { d: c[1], apps: (c[2].match(/(\d+) \| (\d+)/) || []).slice(1).join('/') }]));
  const keys = new Set([...plan.keys(), ...lines(failF).map(l => l.split('\t')[0]), ...lines(trackF), ...(process.env.KEYS ? lines(process.env.KEYS) : [])].filter(k => /^\d\d_\d{3}[A-Z]{3}$/.test(k) && pretty(k)));
  // страницу открываем, только если что-то могло измениться; иначе хватает прошлой записи и списка аукционов
  const same = k => { const c = cache[k], p = plan.get(k); if (!c) return false;
    if (c[2] && c[2] > now) return p ? p.d === c[2] : c[2].slice(0, 10) > (process.env.PLANTO || '9999'); return !c[2] && !p && add3(c[0]) > today; };
  const todo = [...keys].filter(k => !same(k)), got = new Map(); let i = 0, bad = 0;
  await Promise.all(Array.from({ length: +Pc }, async () => {
    while (i < todo.length) { const k = todo[i++]; let ok = null;
      for (let t = 1; t <= 4 && !ok; t++) try { const r = await fetch(`https://nomer.srs.kg/plate.xhtml?region=${+k.slice(0, 2)}&symbols=${k.slice(3)}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(40000) }); ok = parsePage(await r.text()); if (!ok) throw 0; } catch { await new Promise(s => setTimeout(s, 1500 * t)); }
      if (ok) got.set(k, ok); else bad++;
      if ((got.size + bad) % 500 === 0) console.error(`${got.size + bad}/${todo.length}`); } }));
  const RN = { '01': 'Бишкек ш.', '02': 'Ош ш.', '03': 'Баткен обл.', '04': 'Жалал-Абад обл.', '05': 'Нарын облусу', '06': 'Ош обл.', '07': 'Талас обл.', '08': 'Чүй обл.', '09': 'Ысык-Көл обл.' };
  const out = [], track = [], nc = {}; let sold = 0; const far = plus(today, 125);
  for (const k of keys) {
    const g = got.get(k), r = pm.get(k), p = plan.get(k), ser = k.slice(6), dig = k.slice(3, 6);
    const c = cache[k];
    if (!g && !c) { track.push(k); continue; }                         // не скачалась — попробуем в следующий раз
    if (g && g.sold) { sold++; continue; }
    track.push(k);
    const [first, last, next, price] = g ? [g.first, g.last, g.next, g.price] : c;
    if (!first) continue;
    if (g && g.auction && g.pay) continue;                                              // выкуплен на аукционе, ждёт оплаты
    if (!g || g.auction) nc[k] = [first, last, next, price];
    const st = !g || g.auction ? 'auction' : g.pay ? 'busy' : g.free ? 'free' : ''; if (!st) continue;
    let fin, kind; if (st === 'auction') [fin, kind] = exit(first, last, next, now); else { fin = last || first; kind = 'прошёл'; }
    if (st === 'auction' && (next || last).slice(0, 10) > plus(add3(first), 45)) continue;  // выставляют годами (серия AFL): правило 3 месяцев не действует, дату выхода не знаем
    if (fin > far) continue;                                                            // на сайте — ближайшие 120 дней (с запасом, точно отсекает страница)
    const wait = st === 'auction' && add3(first) <= today && !(next && next > now);
    const since = st === 'free' ? (r && r[5] === 'free' ? r[12] || '' : today) : '';
    out.push([k, RN[k.slice(0, 2)] || '', cat(ser), dnice(dig), fin, wait ? 'wait' : st, 0, p?.apps || '', price, kind, Math.round((T(fin) - T(first)) / 864e4) / 10, first.slice(0, 10), since, g?.disc || Math.round(price * .8), next && next > now ? next : '', add3(first), kind, last]);
  }
  out.sort((a, b) => a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : a[2] - b[2]);
  const cnt = s => out.filter(r => r[5] === s).length;
  console.error(`аукционные: ключей ${keys.size}, открыто страниц ${todo.length} (не скачалось ${bad}), в файле ${out.length}: аукцион ${cnt('auction')}, ждут ${cnt('wait')}, свободны ${cnt('free')}, брони ${cnt('busy')}; продано ${sold}`);
  if (bad > todo.length * .2 + 5 || (prev && out.length < prev.plates.filter(r => pretty(r[0])).length * .5)) { console.error('СТОП: данных подозрительно мало'); process.exit(3); }
  fs.writeFileSync(dataF, JSON.stringify({ asof: now, trackSince: prev?.trackSince || today, counts: { all: out.length, free: cnt('free'), busy: cnt('busy'), wait: cnt('wait'), auction: cnt('auction') }, plates: out }));
  fs.writeFileSync(cacheF, JSON.stringify(nc));
  fs.writeFileSync(trackF, track.sort().join('\n') + '\n');
}
