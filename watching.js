// Аниме, которое я смотрю на сайтах (YummyAnime, AnimeGO…): Music → Discord на этом же компьютере
// пишет засчитанные серии в %APPDATA%\VLCDiscord\watching.json. Здесь они дополняют список
// с Shikimori / AniList: чего там нет — появляется в «Смотрю», у остального растёт номер серии.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');

const WATCH_PATH = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'VLCDiscord', 'watching.json');
const DAY = 864e5;

// записи файла → [{ title, season, shiki, ep, ts }], ts — в миллисекундах; нет файла или испорчен — []
function readWatching(file = WATCH_PATH) {
  let list;
  try { list = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')).list; } catch (e) { return []; }
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x.title === 'string' && x.title.trim() && +x.ep > 0 && +x.ts > 0)
    .map(x => ({ title: x.title.trim().slice(0, 200), season: +x.season || 0, shiki: +x.shiki || 0, ep: Math.floor(+x.ep), ts: +x.ts * 1000 }));
}
const mtime = (file = WATCH_PATH) => { try { return fs.statSync(file).mtimeMs; } catch (e) { return 0; } };

const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// как может называться этот сезон: «Магическая битва 2», «… 2 сезон», «… 2nd Season»
function names(x) {
  const t = norm(x.title), n = x.season;
  if (n < 2) return [t];
  const ord = n + (n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
  return [`${t} ${n}`, `${t} ${n} сезон`, `${t} сезон ${n}`, `${t} season ${n}`, `${t} ${ord} season`];
}
// только точное совпадение названия: лучше карточка без постера, чем чужое аниме
const sameName = (x, ...titles) => { const w = names(x); return titles.some(t => t && w.includes(norm(t))); };

// Аниме, которого нет в моём списке, — сведения с Shikimori: по id, иначе поиском по названию.
// Не нашлось — null; нет связи — исключение (спросим в следующий раз).
async function lookup(x, getJson) {
  if (x.shiki) return getJson('/api/animes/' + x.shiki);
  const q = x.season > 1 ? `${x.title} ${x.season}` : x.title;
  const found = (await getJson('/api/animes?limit=10&search=' + encodeURIComponent(q)) || []).filter(a => a && sameName(x, a.russian, a.name));
  return found.find(a => a.kind === 'tv') || found[0] || null;
}

// Список с сайта + то, что смотрел сам. Запись в списке новее серии (бросил, досмотрел) — верим списку.
// cache живёт 12 часов: у онгоинга меняется число вышедших серий. pause — между запросами к Shikimori (лимит 90 в минуту)
async function merge(entries, seen, { getJson, toEntry, cache = new Map(), pause = 0 }) {
  const out = entries.map(e => Object.assign({}, e));
  for (const x of [...seen].sort((a, b) => a.ts - b.ts)) {
    const find = id => out.find(e => id && e.id === id);
    let e = find(x.shiki) || out.find(o => sameName(x, o.title, o.alt));
    if (!e) {
      const key = x.shiki || names(x)[0];
      let hit = cache.get(key);
      if (!hit || Date.now() - hit.at > DAY / 2) {
        try { hit = { info: await lookup(x, getJson) || null, at: Date.now() }; cache.set(key, hit); } catch (err) { /* нет связи — прежние сведения или без постера */ }
        if (pause) await new Promise(ok => setTimeout(ok, pause));
      }
      const info = hit ? hit.info : null;
      e = info && find(+info.id);
      if (!e) {
        e = info ? toEntry(info) : { title: x.title + (x.season > 1 ? ` · ${x.season} сезон` : ''), alt: null, img: null, url: null,
          total: null, aired: null, ongoing: false, score: null, kind: null, dur: null, year: null };
        out.push(Object.assign(e, { status: 'planned', ep: 0, updated: 0 }));
      }
    }
    const at = e.updated || 0, last = e.total && !e.ongoing && x.ep >= e.total;
    if (e.status === 'completed') {
      if (last || x.ts < at + DAY) continue;                 // только что досмотрел и отметил — не пересмотр
      Object.assign(e, { status: 'rewatching', ep: x.ep });
    } else if (/^(re)?watching$/.test(e.status)) e.ep = Math.max(e.ep || 0, x.ep);
    else if (x.ts > at) Object.assign(e, { status: 'watching', ep: Math.max(e.ep || 0, x.ep) });
    else continue;                                           // отложил или бросил уже после этой серии
    if (last) e.status = 'completed';
    e.updated = Math.max(at, x.ts);
  }
  return out;
}

module.exports = { WATCH_PATH, readWatching, mtime, merge };
