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

// id по имени (у Бьякуи и Джунко по два id — берётся первый, портрет у них похожий)
// английские имена (трекер на английском присылает их)
const CHAR_EN = {
  character1_1: 'Makoto Naegi', character1_2: 'Byakuya Togami', character1_3: 'Kiyotaka Ishimaru', character1_4: 'Mondo Owada',
  character1_5: 'Chihiro Fujisaki', character1_6: 'Kyoko Kirigiri', character1_7: 'Sayaka Maizono', character1_8: 'Celestia Ludenberg',
  character1_9: 'Junko Enoshima', character1_10: 'Toko Fukawa', character1_11: 'Aoi Asahina', character1_12: 'Sakura Ogami',
  character1_13: 'Hifumi Yamada', character1_14: 'Leon Kuwata', character1_15: 'Yasuhiro Hagakure', character1_16: 'Mukuro Ikusaba',
  character1_17: 'Junko Enoshima', character2_1: 'Hajime Hinata', character2_2: 'Nagito Komaeda', character2_3: 'Gundham Tanaka',
  character2_4: 'Fuyuhiko Kuzuryu', character2_5: 'Ibuki Mioda', character2_6: 'Sonia Nevermind', character2_7: 'Chiaki Nanami',
  character2_8: 'Mikan Tsumiki', character2_9: 'Peko Pekoyama', character2_10: 'Mahiru Koizumi', character2_11: 'Akane Owari',
  character2_12: 'Hiyoko Saionji', character2_13: 'Byakuya Togami', character2_14: 'Nekomaru Nidai', character2_15: 'Teruteru Hanamura',
  character2_16: 'Kazuichi Soda', character3_1: 'Shuichi Saihara', character3_2: 'Kokichi Oma', character3_3: 'K1-B0',
  character3_4: 'Kaito Momota', character3_5: 'Rantaro Amami', character3_6: 'Korekiyo Shinguji', character3_7: 'Gonta Gokuhara',
  character3_8: 'Kaede Akamatsu', character3_9: 'Maki Harukawa', character3_10: 'Tenko Chabashira', character3_11: 'Miu Iruma',
  character3_12: 'Himiko Yumeno', character3_13: 'Kirumi Tojo', character3_14: 'Tsumugi Shirogane', character3_15: 'Angie Yonaga',
  character3_16: 'Ryoma Hoshi', character4_1: 'Komaru Naegi', character4_2: 'Jataro Kemuri', character4_3: 'Masaru Daimon',
  character4_4: 'Nagisa Shingetsu', character4_5: 'Kotoko Utsugi', character4_6: 'Monaca Towa', character5_1: 'Ryoko Otonashi',
  character10_1: 'Monokuma', character10_2: 'Monotaro', character10_3: 'Monosuke', character10_4: 'Monodam',
  character10_5: 'Monokid', character10_6: 'Monophanie', character10_7: 'Monomi', skin_1_2_2: 'Kaguya Togami',
  skin2_4_1: 'Fuyuko Kuzuryu', skin2_9_1: 'Rei Pekoyama',
};
const norm = t => String(t || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
const NAME_IDS = {};
for (const [id, n] of [...Object.entries(CHAR_IDS), ...Object.entries(CHAR_EN)]) if (!NAME_IDS[norm(n)]) NAME_IDS[norm(n)] = id;
const idOf = name => NAME_IDS[norm(name)] || null;
// персонаж ли это вообще: в лобби трекер пишет на месте персонажа ник игрока («SevereClaw»)
const isChar = name => !!idOf(name);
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
  else if (o.char && idOf(o.char)) { o.charId = idOf(o.char); o.char = CHAR_IDS[o.charId]; }   // трекер прислал только имя — id по имени
  else o.char = null;                                                   // не персонаж: в лобби там ник игрока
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
// Лобби (хаб) из статуса → «Лобби #N», как его называет сам сервер; по номеру находится адрес для «Зайти»
function hubKey(name) {
  const t = String(name || '').replace(/[«»"]/g, '').trim();
  const m = t.match(/(?:#|№)\s*(\d+)/) || t.match(/(?:лобби|lobby|хаб|hub)\s*(\d+)/i) || t.match(/^(\d+)$/);
  return m ? 'Лобби #' + +m[1] : (t || null);
}
const KEEP_MATCHES = 15, KEEP_DAYS = 30, MIN_MATCH = 2 * 60_000;

function createTracker(store, { now = () => Date.now(), log = () => {} } = {}) {
  store.matches = Array.isArray(store.matches) ? store.matches : [];
  store.days = store.days && typeof store.days === 'object' ? store.days : {};
  store.cur = store.cur || null;
  store.ach = store.ach && typeof store.ach === 'object' ? store.ach : {};
  store.hubs = store.hubs && typeof store.hubs === 'object' ? store.hubs : {};   // лобби: { 'Лобби #4': { min, visits, last } }
  store.hubLog = Array.isArray(store.hubLog) ? store.hubLog : [];                  // когда в каком лобби сидел: [{ key, start, end }] — для подписи клипов
  // старые записи: убрать ник игрока, который раньше считался персонажем (в лобби трекер пишет ник)
  {
    const clean = o => { if (o && typeof o === 'object') for (const n of Object.keys(o)) if (!isChar(n)) delete o[n]; };
    for (const day of Object.values(store.days)) clean(day);
    if (store.life) clean(store.life.chars);
    if (store.cur) clean(store.cur.chars);
    for (const m of [...store.matches, store.cur].filter(Boolean)) {
      if (Array.isArray(m.chars)) m.chars = m.chars.filter(isChar);
      if (m.char && !isChar(m.char)) m.char = (m.chars && m.chars[0]) || null;
      if (m.ids) clean(m.ids);
      let last = null;
      for (const p of m.timeline || []) { if (p.char && !isChar(p.char)) p.char = last; else if (p.char) last = p.char; }
    }
    if (store.cur && store.cur.lastChar && !isChar(store.cur.lastChar)) store.cur.lastChar = null;
  }
  let changed = false;
  const dayKeyOf = t => new Date(t).toLocaleDateString('sv-SE');
  // вечер — с 17:00 до 05:00 следующего дня (матчи после полуночи — тот же вечер)
  const eveningOf = t => { const d = new Date(t); if (d.getHours() >= 17 || d.getHours() < 5) return dayKeyOf(t - 5 * 3600e3); return null; };
  // Счётчики за всё время (для достижений). Первый запуск — собираем из того, что уже есть.
  if (!store.life) {
    const life = store.life = { matches: 0, min: 0, chars: {}, maxRound: 0, results: 0, evenings: {}, days: {}, night: 0, firstAt: null };
    for (const [d, day] of Object.entries(store.days)) for (const [n, e] of Object.entries(day)) {
      const c = life.chars[n] = life.chars[n] || { n: 0, min: 0, id: e.id || null };
      c.n += e.matches; c.min += e.min; life.matches += e.matches; life.min += e.min; life.days[d] = (life.days[d] || 0) + e.min;
    }
    for (const m of store.matches) { life.maxRound = Math.max(life.maxRound, m.round || 0); if (m.results) life.results++; const ev = eveningOf(m.start); if (ev) life.evenings[ev] = (life.evenings[ev] || 0) + 1;
      if (!life.firstAt || m.start < life.firstAt) life.firstAt = m.start; }
  }
  function lifeAdd(m, chars) {
    const L = store.life;
    L.matches++; L.firstAt = L.firstAt || m.start;
    for (const [n, ms] of chars) { const c = L.chars[n] = L.chars[n] || { n: 0, min: 0, id: null }; c.min = Math.round((c.min + ms / 60_000) * 10) / 10; if (n === m.char) c.n++; if (!c.id && m.ids && m.ids[n]) c.id = m.ids[n]; }
    const dur = (m.end - m.start) / 60_000; L.min = Math.round((L.min + dur) * 10) / 10;
    const dk = dayKeyOf(m.start); L.days[dk] = Math.round(((L.days[dk] || 0) + dur) * 10) / 10;
    L.maxRound = Math.max(L.maxRound, m.round || 0); if (m.results) L.results++;
    const ev = eveningOf(m.start); if (ev) L.evenings[ev] = (L.evenings[ev] || 0) + 1;
    const h = new Date(m.end).getHours(); if (h >= 2 && h < 6) L.night++;
    // старые дни и вечера не копим бесконечно: для достижений важен только максимум
    const keep = o => { const ks = Object.keys(o).sort(); if (ks.length > 120) { const best = Math.max(...ks.map(k => o[k])); for (const k of ks.slice(0, ks.length - 120)) delete o[k]; o._best = Math.max(o._best || 0, best); } };
    keep(L.days); keep(L.evenings);
  }

  const dayKey = t => new Date(t).toLocaleDateString('sv-SE');
  function finish(t, why) {
    const c = store.cur; store.cur = null; changed = true;
    if (!c) return;
    const dur = (c.last || t) - c.start;
    const chars = Object.entries(c.chars).sort((x, y) => y[1] - x[1]);
    if (dur < MIN_MATCH || !chars.length && !c.round) { log(`Shinri: короткая запись (${Math.round(dur / 1000)} с) не считается матчем`); return; }
    const main = chars.length ? chars[0][0] : null;
    const m = { start: c.start, end: c.last || t, char: main, charId: c.ids[main] || idOf(main), chars: chars.map(([n]) => n),
      round: c.round || null, chapter: c.chapter || null, chapterName: c.chapterName || null, stage: c.stage || null,
      results: !!c.results, uid: c.uid || null, ids: c.ids, timeline: (c.timeline || []).slice(-40) };
    lifeAdd(m, chars);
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
    // лобби: где сижу сейчас и сколько всего времени в каждом
    const hk = s && s.phase === 'hub' && s.hub ? hubKey(s.hub) : null, hc = store.hubCur;
    if (hk) {
      const h = store.hubs[hk] = store.hubs[hk] || { min: 0, visits: 0, last: 0 };
      const same = hc && hc.key === hk && t - hc.last <= END_GRACE;
      if (same) h.min = Math.round((h.min + Math.min(t - hc.last, 120_000) / 60_000) * 10) / 10;
      else { h.visits++; changed = true; log('Shinri: в лобби ' + hk); }
      h.last = t;
      store.hubCur = { key: hk, since: same ? hc.since : t, last: t };
      const lg = store.hubLog[store.hubLog.length - 1];
      if (same && lg && lg.key === hk) lg.end = t;
      else { store.hubLog.push({ key: hk, start: t, end: t }); const old = t - KEEP_DAYS * 864e5; store.hubLog = store.hubLog.filter(x => x.end >= old).slice(-400); }
    } else if (hc && (s || t - hc.last > END_GRACE)) { store.hubCur = null; changed = true; }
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
    const hubs = Object.entries(store.hubs).map(([name, h]) => ({ name, min: Math.round(h.min), visits: h.visits, last: h.last }))
      .filter(h => h.min >= 1 || h.visits >= 2).sort((a, b) => b.min - a.min || b.visits - a.visits).slice(0, 6);
    const hc = store.hubCur && t - store.hubCur.last <= END_GRACE ? { name: store.hubCur.key, since: store.hubCur.since } : null;
    return { days: KEEP_DAYS, matches: store.matches.slice(0, 5), chars: m.chars, total: m.total, week: w, uid: store.uid || null, hubs, hubNow: hc,
             achievements: achievements(store, t), life: { matches: store.life.matches, min: Math.round(store.life.min) } };
  }
  // текущий матч для статуса на сайте: начало матча и текущей стадии
  function current() { const c = store.cur; return c ? { match_since: c.start, stage_since: c.stageSince || c.start } : null; }
  return { tick, siteData, current, achievements: () => achievements(store, now()) };
}

// ---------- достижения: считаются по счётчикам за всё время, дата получения запоминается ----------
const maxOf = o => Math.max(0, o._best || 0, ...Object.entries(o || {}).filter(([k]) => k !== '_best').map(([, v]) => v));
function achievements(store, t = Date.now()) {
  const L = store.life || { matches: 0, min: 0, chars: {}, maxRound: 0, results: 0, evenings: {}, days: {}, night: 0 };
  const top = Object.entries(L.chars).sort((a, b) => b[1].n - a[1].n || b[1].min - a[1].min)[0];
  const topN = top ? top[1].n : 0, topName = top ? top[0] : null;
  const variety = Object.values(L.chars).filter(c => c.n > 0).length;
  const list = [
    ['first', '⚖️', 'Первый суд', 'Сыграть первый матч', L.matches, 1],
    ['m10', '🎲', 'Завсегдатай', '10 матчей', L.matches, 10],
    ['m50', '🎓', 'Выпускник Академии', '50 матчей', L.matches, 50],
    ['m100', '👑', 'Абсолютный ученик', '100 матчей', L.matches, 100],
    ['char10', '💞', 'Верный выбор', topName ? `10 матчей за ${topName}` : '10 матчей за одного персонажа', topN, 10, topName && top[1].id],
    ['char30', '🫀', 'Одержимость', topName ? `30 матчей за ${topName}` : '30 матчей за одного персонажа', topN, 30, topName && top[1].id],
    ['round3', '🔍', 'Следователь', 'Дойти до 3 раунда', L.maxRound, 3],
    ['round5', '🗝️', 'Выживший', 'Дойти до 5 раунда', L.maxRound, 5],
    ['evening3', '🌙', 'Вечер суда', '3 матча за вечер', maxOf(L.evenings), 3],
    ['evening6', '🌌', 'До рассвета', '6 матчей за вечер', maxOf(L.evenings), 6],
    ['day3h', '⏳', 'Марафон', '3 часа в Shinri за день', Math.floor(maxOf(L.days)), 180],
    ['var5', '🎭', 'Многоликий', 'Сыграть за 5 разных персонажей', variety, 5],
    ['var15', '🃏', 'Тысяча лиц', 'Сыграть за 15 разных персонажей', variety, 15],
    ['results10', '🏁', 'До конца', 'Доиграть 10 матчей до итогов', L.results, 10],
    ['night', '🦉', 'Ночная смена', 'Закончить матч между 2 и 6 часами ночи', L.night, 1],
  ];
  return list.map(([id, icon, title, desc, cur, goal, charId]) => {
    const done = cur >= goal;
    if (done && !store.ach[id]) store.ach[id] = t;
    return { id, icon, title, desc, done, at: store.ach[id] || null, progress: [Math.min(cur, goal), goal], charId: charId || null };
  });
}

// Список лобби Shinri (адреса для «Зайти через Steam» и сколько там людей) — тот же, что у «Кто на хабах» на Shinri Reviews
async function fetchServers({ fetch: f = fetch, base = REVIEWS_BASE } = {}) {
  const r = await f(base + '/rapi/tracker/servers', { headers: { Accept: 'application/json', 'User-Agent': 'severeclaw-presence-bot' }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error('Shinri Reviews ' + r.status);
  const j = await r.json();
  const list = (Array.isArray(j && j.servers) ? j.servers : [])
    .filter(x => x && x.hub && /^[\d.]+:\d+$/.test(String(x.addr || '')))
    .map(x => ({ name: hubKey(x.name) || String(x.name), addr: String(x.addr), players: Number(x.players) || 0, max: Number(x.maxPlayers) || 0 }))
    .sort((a, b) => (+a.name.replace(/\D/g, '') || 0) - (+b.name.replace(/\D/g, '') || 0));
  return { list, checked: Date.now() };
}

// «Домашние»: кого я убивал в матчах. Берётся из хроник матчей на Shinri Reviews (там по каждой смерти — кто убил и чем).
// cache — объект, который бот хранит у себя: { done: { <id матча>: { at, char, kills: [...] } } }; хроника готового матча
// не меняется, поэтому каждый матч запрашивается один раз (за запуск — не больше maxNew новых, с паузой между запросами).
async function fetchKills(uid, cache, { fetch: f = fetch, base = REVIEWS_BASE, maxNew = 25, pause = 400 } = {}) {
  const me = String(uid);
  const get = async p => {
    const r = await f(base + '/rapi' + p, { headers: { Accept: 'application/json', 'User-Agent': 'severeclaw-presence-bot' }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) { const e = new Error('Shinri Reviews ' + r.status); e.status = r.status; throw e; }
    return r.json();
  };
  // ver 2: в каждом матче ещё и суды — старый кэш без них собираем заново
  if (cache.ver !== 2) { cache.done = {}; cache.ver = 2; }
  cache.done = cache.done && typeof cache.done === 'object' ? cache.done : {};
  const all = ((await get('/tracker/players/' + encodeURIComponent(me) + '/matches?limit=200')).items || []).filter(m => m && m.id);
  cache.mates = matesOf(all, me);
  const list = all.filter(m => m.hasChronicle && m.state === 'ended');
  let fresh = 0;
  for (const m of list) {
    if (cache.done[m.id] || fresh >= maxNew) continue;
    let c; try { c = await get('/tracker/matches/' + m.id + '/chronicle'); } catch (e) { if (e.status === 404) continue; throw e; }
    if (!c || c.status !== 'ready') continue;                        // хроника ещё собирается — в следующий раз
    fresh++;
    const self = (m.players || []).find(p => String(p.playerId) === me) || {};
    cache.done[m.id] = { at: m.startedAt || m.foundAt || 0, char: self.character || null, trial: trialOf(c, me),
      kills: (c.deaths || []).filter(d => d && d.killer && String(d.killer.playerId) === me && d.victim)
        .map(d => ({ id: d.victim.playerId || null, nick: d.victim.nick || d.victim.playerName || '?', char: d.victim.name || null,
                     charId: d.victim.character || null, weapon: d.weapon || d.damage || null, round: d.round || null })) };
    if (pause) await new Promise(r => setTimeout(r, pause));
  }
  // старые матчи не копим бесконечно
  const ids = Object.keys(cache.done).sort((a, b) => cache.done[b].at - cache.done[a].at);
  for (const id of ids.slice(400)) delete cache.done[id];
  return { fresh, summary: killsSummary(cache) };
}
// Суды одного матча: был ли я убийцей и вычислили ли меня, сколько голосов было против меня, казнили ли меня зря
function trialOf(c, me) {
  const t = { rounds: 0, asKiller: 0, caught: 0, escaped: 0, framed: 0, votes: 0, suspected: 0 };
  for (const r of ((c && c.trial && c.trial.rounds) || [])) {
    t.rounds++;
    const killerMe = !!(r.killer && String(r.killer.playerId) === me);
    const v = (r.votes || [])[(r.votes || []).length - 1] || {};
    const counts = (v.counts || []).slice().sort((a, b) => (b.votes || 0) - (a.votes || 0));
    const mine = (counts.find(x => x.who && String(x.who.playerId) === me) || {}).votes || 0;
    const executedMe = !v.draw && counts[0] && counts[0].who && String(counts[0].who.playerId) === me;
    if (killerMe) { t.asKiller++; if (r.verdict === 'right') t.caught++; else if (r.verdict === 'wrong') t.escaped++; }
    else if (executedMe && r.killer) t.framed++;
    t.votes += mine; if (mine) t.suspected++;
  }
  return t;
}
// С кем чаще всего попадаю в один матч (по списку матчей с Shinri Reviews)
function matesOf(items, me) {
  const by = {};
  for (const m of items) for (const p of (m.players || [])) {
    if (!p || !p.playerId || String(p.playerId) === me || p.declined) continue;
    const at = m.startedAt || m.foundAt || 0;
    const v = by[p.playerId] = by[p.playerId] || { id: p.playerId, nick: p.nick || '?', n: 0, last: 0, char: null, charId: null, charAt: -1 };
    v.n++;
    if (at >= v.last) Object.assign(v, { last: at, nick: p.nick || v.nick });
    // персонаж — из последнего матча, где он известен: в матче без персонажа картинка не пропадает
    if ((p.character || p.characterId) && at >= v.charAt) Object.assign(v, { char: p.character || null, charId: p.characterId || null, charAt: at });
  }
  return Object.values(by).filter(v => v.n >= 2).sort((a, b) => b.n - a.n || b.last - a.last).slice(0, 12)
    .map(({ charAt, ...v }) => v);
}
// Смерть от падения в «Домашние» не считаем: хроника Shinri Reviews приписывает её убийцей тому, кто был рядом,
// и это часто неправда.
const isFall = k => /паден|fall/i.test(String(k && k.weapon || ''));
function killsSummary(cache) {
  const by = {}; let total = 0;
  const games = Object.values(cache.done || {}).map(g => Object.assign({}, g, { kills: (g.kills || []).filter(k => !isFall(k)) }));
  for (const g of games) for (const k of g.kills) {
    total++;
    const key = k.id ? 'id' + k.id : 'n' + k.nick;
    const v = by[key] = by[key] || { id: k.id, nick: k.nick, n: 0, last: 0, charId: null, char: null, weapon: null, as: null };
    v.n++;
    if (g.at >= v.last) Object.assign(v, { last: g.at, nick: k.nick, charId: k.charId, char: k.char, weapon: k.weapon, as: g.char });
  }
  const list = Object.values(by).sort((a, b) => b.n - a.n || b.last - a.last).slice(0, 30);
  const trials = { matches: 0, rounds: 0, asKiller: 0, caught: 0, escaped: 0, framed: 0, votes: 0, suspected: 0 };
  for (const g of games) if (g.trial) { trials.matches++; for (const k of Object.keys(g.trial)) trials[k] += g.trial[k]; }
  // убийства по матчам (для превью ссылки: кого убил в последнем матче)
  const recent = games.filter(g => g.kills.length).sort((a, b) => b.at - a.at).slice(0, 5)
    .map(g => ({ at: g.at, char: g.char, kills: g.kills.map(k => k.nick) }));
  return { list, trials, mates: cache.mates || [], recent, total, victims: Object.keys(by).length, matches: games.length, withKills: games.filter(g => g.kills.length).length };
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

// Сообщение бота в канале «Я в лобби» → когда в каком лобби сидел (для старых клипов, до истории лобби).
// Живое: «<ник> в Лобби #4 — заходите!»; погашенное: «~~Сидел в **Лобби #4**~~ · …» — конец = время правки.
function hubFromLobbyMsg(msg, now = Date.now()) {
  const e = msg && (msg.embeds || [])[0]; if (!e) return null;
  const title = e.title || '', desc = e.description || '';
  const start = msg.createdTimestamp || (msg.timestamp ? Date.parse(msg.timestamp) : 0);
  const edited = msg.editedTimestamp || (msg.edited_timestamp ? Date.parse(msg.edited_timestamp) : 0);
  let m = desc.match(/Сидел в \*{0,2}(.+?)\*{0,2}~~/);
  if (m && start) return { key: hubKey(m[1]), start, end: edited || start };
  m = title.match(/ в (.+?) — заходите/);
  if (m && start) return { key: hubKey(m[1]), start, end: now, live: true };
  return null;
}
// добавить восстановленные визиты в историю, не дублируя уже записанные
function mergeHubLog(log, items) {
  const out = (Array.isArray(log) ? log : []).slice(); let added = 0;
  for (const h of items || []) {
    if (!h || !h.key || out.some(x => x.key === h.key && x.start <= h.end + 60_000 && h.start <= x.end + 60_000)) continue;
    out.push({ key: h.key, start: h.start, end: h.end }); added++;
  }
  out.sort((a, b) => a.start - b.start);
  return { log: out.slice(-400), added };
}

module.exports = { hubFromLobbyMsg, mergeHubLog, isFall, SHINRI_APP, CHAR_IDS, idOf, isChar, hubKey, isShinri, parse, createTracker, fetchProfile, fetchServers, fetchKills, killsSummary, trialOf, matesOf };
