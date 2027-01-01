// Ежедневная сверка с nomer.srs.kg. Запускается ДО сбора: найденное исправляет сам сбор в том же запуске.
//  1. у каждого номера «на аукционе» из data.json открываем страницу: первый аукцион, срок (D) и показанная дата должны совпасть.
//     Не совпало → запись убираем из кэша, сбор прочитает страницу заново.
//  2. несостоявшиеся и невыкупленные аукционы, которых сборщик не знает → добавляем в track.txt.
//  3. кто по вчерашнему прогнозу должен был выйти к сегодняшнему дню — вышел ли.
// node check.mjs failed.tsv unpaid.tsv ../data [P=6]      отчёт: data/check.json и сводка запуска. Код 1 — сверка не удалась, 3 — ошибок подозрительно много
import fs from 'fs'; import { parsePage, exit, add3, iso, pretty } from './auc.mjs';
const [, , failF, unpaidF, dir, Pc = '6'] = process.argv, LIM = +process.env.LIMIT || Infinity, END = Date.now() + (+process.env.MAXMIN || 40) * 6e4;
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, J = (f, d) => { try { return JSON.parse(read(f)); } catch { return d; } };
const lines = f => read(f).split('\n').map(l => l.trim()).filter(Boolean), nowS = () => iso(new Date(Date.now() + 6 * 36e5));
const data = J(`${dir}/data.json`, null); if (!data) { console.error('нет data.json'); process.exit(1); }
const now = nowS(), today = now.slice(0, 10), prev = J(`${dir}/check.json`, {}), cache = J(`${dir}/auc-cache.json`, {});
const track = lines(`${dir}/track.txt`), known = new Set([...track, ...J(`${dir}/disc50.json`, { plates: [] }).plates.map(r => r[0])]);
const page = async k => { for (let t = 1; t <= 4; t++) try { const r = await fetch(`https://nomer.srs.kg/plate.xhtml?region=${+k.slice(0, 2)}&symbols=${k.slice(3)}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(40000) }); const p = parsePage(await r.text()); if (p) return p; throw 0; } catch { await new Promise(s => setTimeout(s, 1500 * t)); } return null; };
const pool = async (list, fn) => { let i = 0; await Promise.all(Array.from({ length: +Pc }, async () => { while (i < list.length && Date.now() < END) { const x = list[i++]; await fn(x, await page(x)); } })); return i; };

const rec = new Map(data.plates.filter(r => r[5] === 'auction' || r[5] === 'wait').map(r => [r[0], r]));
const keys = [...rec.keys()].slice(0, LIM), errors = [], got = new Map(); let bad = 0, moved = 0, ok = 0;
const fix = (k, what) => { errors.push([k, what]); delete cache[k]; };
await pool(keys, (k, p) => {
  if (!p) { bad++; return; } got.set(k, p); const r = rec.get(k);
  if (!p.auction) { moved++; return; }                                                  // вышел или продан после сбора — это не ошибка
  if (p.first.slice(0, 10) !== r[11]) return fix(k, `первый аукцион ${r[11]}, на сайте ${p.first.slice(0, 10)}`);
  if ((p.next || '') !== (r[14] || '') && (!r[14] || r[14] > now)) { moved++; delete cache[k]; return; }   // аукцион назначили или перенесли после сбора
  const D = add3(p.first); if (D !== r[15]) return fix(k, `срок ${r[15]}, должен быть ${D}`);
  const e = exit(p.first, p.last, p.next, data.asof)[0]; if (r[5] === 'auction' && D > today && e !== r[4]) return fix(k, `дата выхода ${r[4]}, должна быть ${e}`);
  ok++;
});
// пропуски
const lost = [...new Set([...lines(failF), ...lines(unpaidF)].map(l => l.split('\t')[0]))].filter(k => /^\d\d_\d{3}[A-Z]{3}$/.test(k) && pretty(k) && !known.has(k)), missing = [];
await pool(lost, (k, p) => { if (!p) bad++; else if (!p.sold) missing.push(k); });
// вчерашний прогноз
const due = Object.entries(prev.expect || {}).filter(([, d]) => d <= today), late = []; let came = 0;
await pool(due.map(x => x[0]), async (k, p) => { p = got.get(k) || p; if (!p) bad++; else if (p.auction) late.push([k, prev.expect[k], p.next || '']); else came++; });
const lim = new Date(Date.now() + 6 * 36e5 + 3 * 864e5), to = iso(lim).slice(0, 10), expect = {};
for (const [k, p] of got) if (p.auction && !p.pay && p.first) { const d = exit(p.first, p.last, p.next, now)[0]; if (d.slice(0, 10) > today && d.slice(0, 10) <= to && d.endsWith('00:00')) expect[k] = d.slice(0, 10); }

const done = ok + moved + errors.length, full = done + bad >= keys.length && bad <= keys.length * .02;
const rep = { date: full ? today : prev.date || '', at: nowS(), checked: done, ok, moved, errors: errors.length, missing: missing.length, unread: bad, forecast: { expected: due.length, came, late: late.length }, errorList: errors.slice(0, 50), missingList: missing.slice(0, 50), lateList: late.slice(0, 50), expect: full ? expect : prev.expect || {} };
fs.writeFileSync(`${dir}/check.json`, JSON.stringify(rep, null, 1));
if (errors.length || moved) fs.writeFileSync(`${dir}/auc-cache.json`, JSON.stringify(cache));
if (missing.length) fs.writeFileSync(`${dir}/track.txt`, [...new Set([...track, ...missing])].sort().join('\n') + '\n');
const md = [`## Сверка с nomer.srs.kg, ${rep.at}`, '', '| | |', '|---|---|', `| Проверено номеров | ${done} |`, `| Верно | ${ok} |`, `| Изменились после прошлого сбора | ${moved} |`, `| Ошибок (исправляются этим же запуском) | ${errors.length} |`, `| Найдено пропущенных (добавлены) | ${missing.length} |`, `| Не открылось страниц | ${bad} |`, `| Должны были выйти / вышли / не вышли | ${due.length} / ${came} / ${late.length} |`,
  '', ...errors.slice(0, 20).map(e => `- ${e[0].replace('_', ' ')}: ${e[1]}`), ...missing.slice(0, 20).map(k => `- ${k.replace('_', ' ')}: был пропущен`), ...late.slice(0, 20).map(l => `- ${l[0].replace('_', ' ')}: ждали ${l[1]}, не вышел${l[2] ? `, назначен аукцион ${l[2]}` : ''}`)].join('\n') + '\n';
console.log(md); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
if (!full) { console.log('::warning::сверка неполная, повторим при следующем обновлении'); process.exit(1); }
if (errors.length > Math.max(20, done * .01) || late.filter(l => !l[2]).length > Math.max(5, due.length * .2)) { console.log('::error::сверка нашла слишком много расхождений, проверьте расчёт'); process.exit(3); }
