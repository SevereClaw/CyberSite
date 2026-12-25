// Аниме для сайта: «Смотрю» и «Просмотрено» со статистикой — из открытого профиля Shikimori или AniList (без ключей).
// В настройках: ник Shikimori, ссылка на профиль, или «anilist:ник» / ссылка anilist.co/user/ник.
'use strict';
const watching = require('./watching');

// Shikimori переезжал (shikimori.one → shikimori.io): адрес берём из ссылки в настройках, иначе — по порядку отсюда
const SHIKI_HOSTS = ['https://shikimori.io', 'https://shikimori.one'];
let SHIKI = SHIKI_HOSTS[0];
const UA = 'CyberSite (severeclaw.github.io)';

// строка из настроек → { src, user }
function parseSource(v) {
  const s = String(v || '').trim();
  if (!s || /^off$/i.test(s)) return null;
  let m;
  if ((m = s.match(/anilist\.co\/user\/([^/?#\s]+)/i)) || (m = s.match(/^anilist\s*:\s*(\S+)$/i))) return { src: 'anilist', user: decodeURIComponent(m[1]) };
  if ((m = s.match(/(?:https?:\/\/)?((?:www\.)?shiki(?:mori)?\.[a-z]+)\/([^/?#\s]+)/i))) return { src: 'shikimori', user: decodeURIComponent(m[2]), host: 'https://' + m[1].toLowerCase().replace(/^www\./, '') };
  if ((m = s.match(/^shiki(?:mori)?\s*:\s*(\S+)$/i))) return { src: 'shikimori', user: decodeURIComponent(m[1]) };
  return { src: 'shikimori', user: s.replace(/^@/, '') };
}

const abs = u => !u ? null : /^https?:/.test(u) ? u : SHIKI + (u.startsWith('/') ? '' : '/') + u;

// одна запись Shikimori (/api/users/:id/anime_rates) → общий вид
function shikiEntry(r) {
  const a = r.anime || {}, img = a.image && (a.image.original || a.image.preview);
  return { id: +a.id || null, status: r.status || 'watching', title: a.russian || a.name || '', alt: a.russian && a.name && a.russian !== a.name ? a.name : null,
    img: img && !/missing/.test(img) ? abs(img) : null, url: abs(a.url), ep: +r.episodes || 0,
    total: +a.episodes || null, aired: a.status === 'ongoing' ? (+a.episodes_aired || null) : null,
    ongoing: a.status === 'ongoing', score: +r.score || null, kind: a.kind || null, dur: null,
    year: a.aired_on ? +String(a.aired_on).slice(0, 4) || null : null, updated: Date.parse(r.updated_at || 0) || null };
}
// одна запись AniList → общий вид
const AL_STATUS = { CURRENT: 'watching', REPEATING: 'rewatching', COMPLETED: 'completed', PLANNING: 'planned', PAUSED: 'on_hold', DROPPED: 'dropped' };
function alEntry(e) {
  const m = e.media || {}, t = m.title || {}, next = m.nextAiringEpisode && m.nextAiringEpisode.episode;
  return { id: +m.idMal || null, status: AL_STATUS[e.status] || 'watching', title: t.english || t.romaji || t.native || '', alt: t.native || null,
    img: (m.coverImage && (m.coverImage.large || m.coverImage.medium)) || null, url: m.siteUrl || null, ep: +e.progress || 0,
    total: +m.episodes || null, aired: next ? next - 1 : null, ongoing: m.status === 'RELEASING', score: +e.score || null,
    kind: m.format ? String(m.format).toLowerCase() : null, dur: +m.duration || null, year: +m.seasonYear || null,
    updated: e.updatedAt ? e.updatedAt * 1000 : null };
}

// минут в серии, если источник не сказал (у Shikimori в списке длительности нет) — примерно по типу
const DUR = { tv: 24, tv_short: 12, movie: 100, ova: 28, ona: 20, special: 15, tv_special: 30, music: 4, pv: 2, cm: 1 };
const KIND_RU = { tv: 'Сериалы', tv_short: 'Сериалы', movie: 'Фильмы', ova: 'OVA', ona: 'ONA', special: 'Спешлы', tv_special: 'Спешлы', music: 'Клипы' };

// статус коротко (экономим место в gist): c — просмотрено, w — смотрю, h — отложено, d — брошено, p — в планах
const ST_SHORT = { completed: 'c', watching: 'w', rewatching: 'w', on_hold: 'h', dropped: 'd', planned: 'p' };

// все записи → то, что уходит на сайт
function summarize(all, { watchingMax = 12, doneMax = 80, allMax = 400 } = {}) {
  const es = (all || []).filter(x => x && x.title);
  const by = s => es.filter(x => x.status === s);
  const recent = (a, b) => (b.updated || 0) - (a.updated || 0);
  const watching = es.filter(x => /^(watching|rewatching)$/.test(x.status)).sort(recent);
  const done = by('completed');
  // просмотренные серии: у досмотренных — все серии тайтла, у остальных — сколько отмечено
  const seen = x => x.status === 'completed' ? (x.total || x.ep || 0) : x.status === 'planned' ? 0 : x.ep;
  const episodes = es.reduce((s, x) => s + seen(x), 0);
  const minutes = es.reduce((s, x) => s + seen(x) * (x.dur || DUR[x.kind] || 24), 0);
  const scored = es.filter(x => x.score);
  const kinds = {};
  for (const x of done) { const k = KIND_RU[x.kind] || 'Другое'; kinds[k] = (kinds[k] || 0) + 1; }
  const stats = {
    completed: done.length, watching: watching.length, planned: by('planned').length, onHold: by('on_hold').length, dropped: by('dropped').length,
    episodes, hours: Math.round(minutes / 60), avg: scored.length ? Math.round(scored.reduce((s, x) => s + x.score, 0) / scored.length * 10) / 10 : null,
    scored: scored.length, kinds: Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })),
  };
  const slim = x => ({ title: x.title, alt: x.alt, img: x.img, url: x.url, ep: x.total || x.ep || null, score: x.score, kind: x.kind, year: x.year, updated: x.updated });
  return {
    list: watching.slice(0, watchingMax).map(({ id, status, dur, year, ...x }) => x),
    done: done.slice().sort(recent).slice(0, doneMax).map(slim),
    // весь список со статусами — для панели на сайте (просмотрено / брошено / …)
    all: es.slice().sort(recent).slice(0, allMax).map(x => ({ title: x.title, alt: x.alt, img: x.img, url: x.url, st: ST_SHORT[x.status] || 'w',
      ep: x.ep || null, total: x.total || null, score: x.score, kind: x.kind, year: x.year, updated: x.updated })),
    best: done.filter(x => x.score).sort((a, b) => b.score - a.score || recent(a, b)).slice(0, 10).map(slim),
    stats,
  };
}

function alEntries(json) {
  const lists = (((json || {}).data || {}).MediaListCollection || {}).lists || [];
  return lists.flatMap(l => l.entries || []).filter(e => e && e.media).map(e => alEntry(Object.assign({ status: 'CURRENT' }, e)));
}
// только «Смотрю» (как раньше)
const fromShikimori = (rates, limit = 12) => summarize((Array.isArray(rates) ? rates : []).filter(r => r && r.anime).map(shikiEntry), { watchingMax: limit }).list;
const fromAniList = (json, limit = 12) => summarize(alEntries(json), { watchingMax: limit }).list;

const AL_QUERY = `query($u:String){MediaListCollection(userName:$u,type:ANIME){lists{entries{status progress score(format:POINT_10) updatedAt
  media{idMal title{romaji english native} coverImage{large} episodes duration seasonYear status format siteUrl nextAiringEpisode{episode}}}}}}`;

// seen — серии, которые я смотрел на сайтах (watching.js); они дополняют список
const infoCache = new Map();
async function fetchList(source, fetchFn = fetch, seen = []) {
  const T = { signal: AbortSignal.timeout(30_000) };
  const H = Object.assign({ headers: { 'User-Agent': UA, Accept: 'application/json' } }, T);
  // сведения об аниме, которого нет в списке, — с Shikimori (и когда сам список на AniList)
  const getJson = async p => { const r = await fetchFn(SHIKI + p, Object.assign({}, H, { signal: AbortSignal.timeout(20_000) }));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('Shikimori ответил ' + r.status);
    return r.json(); };
  const withSeen = es => seen.length ? watching.merge(es, seen, { getJson, toEntry: a => shikiEntry({ anime: a }), cache: infoCache, pause: 700 }) : es;
  if (source.src === 'anilist') {
    const r = await fetchFn('https://graphql.anilist.co', Object.assign({ method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: AL_QUERY, variables: { u: source.user } }) }, T));
    if (!r.ok) throw new Error('AniList ответил ' + r.status + (r.status === 404 ? ' — нет такого пользователя или список скрыт' : ''));
    const url = 'https://anilist.co/user/' + encodeURIComponent(source.user) + '/animelist';
    return Object.assign(summarize(await withSeen(alEntries(await r.json()))), { url, doneUrl: url + '/Completed', profile: 'https://anilist.co/user/' + encodeURIComponent(source.user) });
  }
  // адрес из ссылки — первым, потом известные; 404 «нет ника» — окончательный ответ, сеть/5xx — пробуем следующий
  let user = null, why = '';
  for (const host of [...new Set([source.host, ...SHIKI_HOSTS].filter(Boolean))]) {
    try {
      const u = await fetchFn(`${host}/api/users/${encodeURIComponent(source.user)}?is_nickname=1`, H);
      if (u.ok) { const j = await u.json(); if (j && j.id) { user = j; SHIKI = host; break; } }
      if (u.status === 404) throw Object.assign(new Error(`Shikimori (${host}): нет такого ника — «${source.user}»`), { final: true });
      why = `${host} ответил ${u.status}`;
    } catch (e) { if (e.final) throw e; why = `${host}: ${e.message}`; }
  }
  if (!user) throw new Error('Shikimori не ответил — ' + why);
  // весь список разом (все статусы) — из него и «Смотрю», и «Просмотрено», и статистика
  const r = await fetchFn(`${SHIKI}/api/users/${user.id}/anime_rates?limit=5000`, H);
  if (!r.ok) throw new Error('Shikimori ответил ' + r.status + ' на список');
  const rates = (await r.json()).filter(x => x && x.anime);
  const nick = encodeURIComponent(user.nickname || source.user);
  return Object.assign(summarize(await withSeen(rates.map(shikiEntry))), { url: `${SHIKI}/${nick}/list/anime/mylist/watching,rewatching`, doneUrl: `${SHIKI}/${nick}/list/anime/mylist/completed`, profile: `${SHIKI}/${nick}` });
}

module.exports = { parseSource, fromShikimori, fromAniList, summarize, shikiEntry, alEntry, fetchList };
