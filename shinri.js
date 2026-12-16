// Shinri Trial: разбор Discord-статуса, который ставит Shinri Tracker (shinrireviews.com/tracker),
// и учёт матчей для сайта: «Последний матч» и «Мои персонажи».
// Правила разбора те же, что на сайте (index.html, shinriParse).
'use strict';

const SHINRI_APP = '1580218962858483734';

// id персонажей — как в самом трекере (портрет: shinrireviews.com/rpc/avatar/<id>.png)
const CHAR_IDS = {
  character1_1: 'Макото Наэги', character1_2: 'Бьякуя Тогами', character1_3: 'Киётака Ишимару', character1_4: 'Мондо Овада',
  character1_5: 'Чихиро Фуджисаки', character1_6: 'Кёко Киригири', character1_7: 'Саяка Майзоно', character1_8: 'Селестия Люденберг',
  character1_9: 'Джунко Эношима', character1_10: 'Токо Фукава', character1_11: 'Аой Асахина', character1_12: 'Сакура Огами',
  character1_13: 'Хифуми Ямада', character1_14: 'Леон Кувата', character1_15: 'Ясухиро Хагакурэ', character1_16: 'Мукуро Икусаба',
  character1_17: 'Джунко Эношима',
  character2_1: 'Хаджимэ Хината', character2_2: 'Нагито Комаэда', character2_3: 'Гандам Танака', character2_4: 'Фуюхико Кузурю',
  character2_5: 'Ибуки Миода', character2_6: 'Сония Невермайнд', character2_7: 'Чиаки Нанами', character2_8: 'Микан Цумики',
  character2_9: 'Пеко Пекояма', character2_10: 'Махиру Коизуми', character2_11: 'Аканэ Овари', character2_12: 'Хиёко Сайонджи',
  character2_13: 'Бьякуя Тогами', character2_14: 'Нэкомару Нидай', character2_15: 'Тэрутэру Ханамура', character2_16: 'Казуичи Сода',
  character3_1: 'Шуичи Сайхара', character3_2: 'Кокичи Ома', character3_3: 'K1-B0', character3_4: 'Кайто Момота',
  character3_5: 'Рантаро Амами', character3_6: 'Корекиё Шингуджи', character3_7: 'Гонта Гокухара', character3_8: 'Каэде Акамацу',
  character3_9: 'Маки Харукава', character3_10: 'Тенко Чабашира', character3_11: 'Миу Ирума', character3_12: 'Химико Юмено',
  character3_13: 'Кируми Тоджо', character3_14: 'Цумуги Широганэ', character3_15: 'Анджи Ёнага', character3_16: 'Рёма Хоши',
  character4_1: 'Комару Наэги', character4_2: 'Джатаро Кемури', character4_3: 'Масару Даймон', character4_4: 'Нагиса Шингецу',
  character4_5: 'Котоко Уцуги', character4_6: 'Монака Това', character5_1: 'Рёко Отонаши',
  character10_1: 'Монокума', character10_2: 'Монотаро', character10_3: 'Моноске', character10_4: 'Монодам',
  character10_5: 'Монокид', character10_6: 'Монофани', character10_7: 'Мономи',
  skin_1_2_2: 'Кагуя Тогами', skin2_4_1: 'Фуюко Кузурю', skin2_9_1: 'Рэй Пекояма',
};

const STAGES = ['Подготовка к суду', 'Подготовка', 'Расследование', 'Классный суд', 'Голосование', 'Казнь', 'Конец раунда', 'Конец игры', 'День', 'Ночь', 'Игра',
  'Preparation', 'Investigation', 'Class trial', 'Voting', 'Execution', 'End of round', 'End of game', 'Day', 'Night', 'Game'];
const STATUS = /^(В матче|In a match|Итоги матча|Match results|Ищет игру|Looking for a game|В хабе|In the hub|Игра найдена|Match found|Принимает матч|Accepting the match|Матч начинается|Match starting|Все приняли, загрузка|Everyone accepted, loading|В Shinri Trial|In Shinri Trial|В главном меню|In the main menu)$/i;

const isShinri = a => !!a && a.type !== 4 && (String(a.application_id || a.applicationId || '') === SHINRI_APP || /shinri/i.test(String(a.name || '')));

// a — активность в виде presence.json (details, state, assets.large_image/large_text/small_text)
function parse(a) {
  const o = { phase: null, stage: null, round: null, server: null, char: null, charId: null, uid: null, chapter: null, chapterName: null, hub: null, status: null };
  const as = a.assets || {};
  const lines = [a.details, a.state, as.large_text, as.small_text].filter(t => typeof t === 'string' && t.trim());
  const take = (k, v) => { if (v != null && v !== '' && o[k] == null) o[k] = String(v).trim(); };
  const seen = new Set();
  lines.forEach((line, li) => line.split(/\s+[·•|]\s+/).forEach(raw => {
    const p = raw.trim(); if (!p || seen.has(p.toLowerCase())) return; seen.add(p.toLowerCase());
    let m;
    if ((m = p.match(/^(?:раунд|round)\s*(\d+)/i))) return take('round', m[1]);
    if ((m = p.match(/^(?:сервер|server)\s+(.+)/i))) return take('server', m[1]);
    if ((m = p.match(/^UID\s*:?\s*(\S+)/i))) return take('uid', m[1]);
    if (/^(?:ур\.?|уровень|lvl|level)\s*\d+/i.test(p) || /^(?:пати из|party of)\s*\d+/i.test(p) || /^(?:игроков|players)\s*:?\s*\d+/i.test(p)) return;
    if (/^(?:в очереди|in queue)/i.test(p)) { o.phase = 'queue'; return; }
    if ((m = p.match(/^(?:глава|chapter)\s*(\d+)\.?\s*(.*)$/i))) { take('chapter', m[1]); return take('chapterName', m[2]); }
    if (STATUS.test(p)) return take('status', p);
    const st = STAGES.find(s => s.toLowerCase() === p.toLowerCase());
    if (st) return take('stage', st);
    if (/shinri\s*(tracker|reviews)/i.test(p)) return;
    if (li === 0 && !o.stage && /(раунд|round)\s*\d/i.test(a.details || '')) return take('stage', p);
    if (li === 0 && !o.hub && a.state && /UID/i.test(a.state) && /(ур\.|lvl)/i.test(a.state)) return take('hub', p);
    if (!o.char && li <= 2) return take('char', p);
  }));
  const img = String(as.large_image || '');
  const fm = img.match(/\/rpc\/avatar\/([^/?#]+?)(?:\.png)?(?:[?#]|$)/i);
  const id = fm ? decodeURIComponent(fm[1]) : null;
  if (id && CHAR_IDS[id]) { o.charId = id; if (!o.char || CHAR_IDS[o.char]) o.char = CHAR_IDS[id]; }
  else if (o.char && CHAR_IDS[o.char]) { o.charId = o.char; o.char = CHAR_IDS[o.char]; }
  if (/итоги матча|match results/i.test(o.status || '')) o.phase = 'results';
  else if (o.stage || o.round || o.chapter || (o.char && o.server)) o.phase = 'match';
  else if (/^(в матче|in a match|матч начинается|match starting|все приняли|everyone accepted)/i.test(o.status || '')) o.phase = 'match';
  else if (o.phase === 'queue' || /ищет|looking|найдена|found|принимает|accepting/i.test(o.status || '')) o.phase = 'queue';
  else if (o.hub || /хаб|hub/i.test(o.status || '')) o.phase = 'hub';
  else o.phase = 'menu';
  if (o.phase !== 'match' && o.phase !== 'results') { o.char = null; o.charId = null; }
  return o;
}

// Учёт матчей. store — объект, который бот хранит у себя (act.shinri); tick() зовётся раз в минуту
// и при каждом изменении статуса. Матч начинается, когда трекер пишет стадию/раунд/главу,
// и заканчивается на «Итогах матча», выходе в хаб/поиск/меню или когда статус Shinri пропал больше чем на 3 минуты.
const END_GRACE = 3 * 60_000;
const KEEP_MATCHES = 15, KEEP_DAYS = 30, MIN_MATCH = 2 * 60_000;

function createTracker(store, { now = () => Date.now(), log = () => {} } = {}) {
  store.matches = Array.isArray(store.matches) ? store.matches : [];
  store.days = store.days && typeof store.days === 'object' ? store.days : {};
  store.cur = store.cur || null;
  let changed = false;

  const dayKey = t => new Date(t).toLocaleDateString('sv-SE');
  function finish(t, why) {
    const c = store.cur; store.cur = null; changed = true;
    if (!c) return;
    const dur = (c.last || t) - c.start;
    const chars = Object.entries(c.chars).sort((x, y) => y[1] - x[1]);
    if (dur < MIN_MATCH || !chars.length && !c.round) { log(`Shinri: короткая запись (${Math.round(dur / 1000)} с) не считается матчем`); return; }
    const main = chars.length ? chars[0][0] : null;
    const m = { start: c.start, end: c.last || t, char: main, charId: c.ids[main] || null, chars: chars.map(([n]) => n),
      round: c.round || null, chapter: c.chapter || null, chapterName: c.chapterName || null, stage: c.stage || null,
      results: !!c.results, uid: c.uid || null, ids: c.ids, timeline: (c.timeline || []).slice(-40) };
    store.matches.unshift(m);
    store.matches.length = Math.min(store.matches.length, KEEP_MATCHES);
    const d = dayKey(m.start);
    const day = store.days[d] = store.days[d] || {};
    for (const [n, ms] of chars) {
      const e = day[n] = day[n] || { min: 0, matches: 0, id: c.ids[n] || null };
      e.min = Math.round((e.min + ms / 60_000) * 10) / 10;
      if (n === main) e.matches++;
      if (!e.id && c.ids[n]) e.id = c.ids[n];
    }
    const old = dayKey(t - KEEP_DAYS * 864e5);
    for (const k of Object.keys(store.days)) if (k < old) delete store.days[k];
    log(`Shinri: матч записан — ${main || 'персонаж неизвестен'}, ${Math.round(dur / 60_000)} мин${m.round ? ', раунд ' + m.round : ''} (${why})`);
  }

  // activity — активность Shinri из статуса (или null, если её нет)
  function tick(activity) {
    const t = now();
    const s = activity ? parse(activity) : null;
    const c = store.cur;
    if (s && s.uid && store.uid !== s.uid) { store.uid = s.uid; changed = true; }
    if (!s) { if (c && t - c.last > END_GRACE) finish(c.last, 'статус Shinri пропал'); return flush(); }
    if (s.phase === 'match' || (s.phase === 'results' && c)) {
      if (!c) { store.cur = { start: t, last: t, chars: {}, ids: {}, round: null, stage: null, chapter: null, chapterName: null, results: false, uid: null }; changed = true; log('Shinri: матч начался'); }
      const cur = store.cur;
      // когда началась текущая стадия (стадия + раунд); перерыв статуса больше чем на 3 минуты — это уже другая стадия
      const sk = (s.stage || '') + '|' + (s.round || '');
      if ((s.stage || s.round) && (sk !== cur.stageKey || t - cur.last > END_GRACE)) { cur.stageKey = sk; cur.stageSince = t; }
      const delta = Math.min(t - cur.last, 120_000);
      if (s.char) { cur.chars[s.char] = (cur.chars[s.char] || 0) + delta; if (s.charId) cur.ids[s.char] = s.charId; }
      else if (cur.lastChar) cur.chars[cur.lastChar] = (cur.chars[cur.lastChar] || 0) + delta;
      if (s.char) cur.lastChar = s.char;
      if (s.round && +s.round > (+cur.round || 0)) { cur.round = +s.round; changed = true; }
      if (s.stage && s.stage !== cur.stage) { cur.stage = s.stage; changed = true; }
      // ход матча: кто, какая стадия, какой раунд — по времени (для подписи клипов)
      cur.timeline = cur.timeline || [];
      const lp = cur.timeline[cur.timeline.length - 1];
      if (!lp || lp.char !== (s.char || lp.char) || lp.stage !== (s.stage || lp.stage) || lp.round !== (+s.round || lp.round))
        { cur.timeline.push({ t, char: s.char || (lp && lp.char) || null, stage: s.stage || (lp && lp.stage) || null, round: +s.round || (lp && lp.round) || null }); if (cur.timeline.length > 60) cur.timeline.shift(); }
      if (s.chapter) { cur.chapter = +s.chapter; cur.chapterName = s.chapterName || cur.chapterName; }
      if (s.uid) { cur.uid = s.uid; if (store.uid !== s.uid) { store.uid = s.uid; changed = true; } }
      cur.last = t;
      if (s.phase === 'results') { cur.results = true; finish(t, 'итоги матча'); }
    } else if (c) finish(c.last, s.phase === 'queue' ? 'снова поиск' : s.phase === 'hub' ? 'вышел в хаб' : 'вышел в меню');
    return flush();
  }
  function flush() { const r = changed; changed = false; return r; }

  // то, что уходит на сайт в activity.json
  function topChars(t, days) {
    const chars = {};
    const from = dayKey(t - (days - 1) * 864e5);
    for (const [d, day] of Object.entries(store.days)) {
      if (d < from) continue;
      for (const [n, e] of Object.entries(day)) {
        const x = chars[n] = chars[n] || { name: n, id: e.id || null, min: 0, matches: 0 };
        x.min = Math.round((x.min + e.min) * 10) / 10; x.matches += e.matches; if (!x.id && e.id) x.id = e.id;
      }
    }
    const top = Object.values(chars).sort((a, b) => b.matches - a.matches || b.min - a.min);
    const total = top.reduce((s, x) => ({ min: s.min + x.min, matches: s.matches + x.matches }), { min: 0, matches: 0 });
    return { chars: top.slice(0, 12), total: { min: Math.round(total.min), matches: total.matches } };
  }
  function siteData(t = now()) {
    const m = topChars(t, KEEP_DAYS), w = topChars(t, 7);
    return { days: KEEP_DAYS, matches: store.matches.slice(0, 5), chars: m.chars, total: m.total, week: w, uid: store.uid || null };
  }
  // текущий матч для статуса на сайте: начало матча и текущей стадии
  function current() { const c = store.cur; return c ? { match_since: c.start, stage_since: c.stageSince || c.start } : null; }
  return { tick, siteData, current };
}

// Профиль на Shinri Reviews: рейтинг, отзывы, персонажи по версии сайта.
// Те же запросы, что делает сам трекер на странице игрока: <сайт>/rapi + путь; id игрока — его UID в игре.
const REVIEWS_BASE = 'https://shinrireviews.com';
async function fetchProfile(uid, { fetch: f = fetch, base = REVIEWS_BASE } = {}) {
  const get = async p => {
    const r = await f(base + '/rapi' + p, { headers: { Accept: 'application/json', 'User-Agent': 'severeclaw-presence-bot' }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) { const e = new Error('Shinri Reviews ' + r.status); e.status = r.status; throw e; }
    return r.json();
  };
  const id = encodeURIComponent(String(uid));
  const [p, rv] = await Promise.all([get('/tracker/players/' + id), get('/reviews/' + id).catch(e => (e.status === 404 ? { reviews: [] } : Promise.reject(e)))]);
  const cut = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const reviews = (Array.isArray(rv && rv.reviews) ? rv.reviews : [])
    .filter(r => r && (r.text || r.rating))
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
    .slice(0, 6)
    .map(r => ({ rating: Number(r.rating) || 0, text: cut(r.text, 240), author: cut(r.authorGameName || r.authorName || '', 40),
                 at: new Date(r.updatedAt || r.createdAt || 0).getTime() || null, likes: Number(r.likes) || 0 }));
  const st = p.stats || {};
  return {
    uid: String(uid), name: p.name || null, level: p.level ?? null,
    rating: p.rating && p.rating.count ? { avg: Math.round(Number(p.rating.avg) * 100) / 100, count: Number(p.rating.count) } : null,
    games: Number(st.games) || 0, left: Number(st.leftGames) || 0,
    characters: (Array.isArray(st.characters) ? st.characters : []).slice(0, 8).map(c => ({ name: CHAR_IDS[c.characterId] || c.character || null, id: c.characterId || null, n: Number(c.n) || 0 })).filter(c => c.name),
    reviews, reviewCount: Array.isArray(rv && rv.reviews) ? rv.reviews.length : 0,
    url: REVIEWS_BASE + '/p/' + id, checked: Date.now(),
  };
}

module.exports = { SHINRI_APP, CHAR_IDS, isShinri, parse, createTracker, fetchProfile };
