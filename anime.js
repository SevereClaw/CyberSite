// «Смотрю»: аниме, которое сейчас смотришь, из открытого профиля Shikimori или AniList (без ключей).
// В настройках: ник Shikimori, ссылка на профиль, или «anilist:ник» / ссылка anilist.co/user/ник.
'use strict';

const SHIKI = 'https://shikimori.one';
const UA = 'CyberSite (severeclaw.github.io)';

// строка из настроек → { src, user }
function parseSource(v) {
  const s = String(v || '').trim();
  if (!s || /^off$/i.test(s)) return null;
  let m;
  if ((m = s.match(/anilist\.co\/user\/([^/?#\s]+)/i)) || (m = s.match(/^anilist\s*:\s*(\S+)$/i))) return { src: 'anilist', user: decodeURIComponent(m[1]) };
  if ((m = s.match(/shiki(?:mori)?\.[a-z]+\/([^/?#\s]+)/i)) || (m = s.match(/^shiki(?:mori)?\s*:\s*(\S+)$/i))) return { src: 'shikimori', user: decodeURIComponent(m[1]) };
  return { src: 'shikimori', user: s.replace(/^@/, '') };
}

const abs = u => !u ? null : /^https?:/.test(u) ? u : SHIKI + (u.startsWith('/') ? '' : '/') + u;

// ответ /api/users/:id/anime_rates → общий вид
function fromShikimori(rates, limit = 12) {
  return (Array.isArray(rates) ? rates : []).filter(r => r && r.anime && /^(watching|rewatching)$/.test(r.status || 'watching'))
    .sort((a, b) => Date.parse(b.updated_at || 0) - Date.parse(a.updated_at || 0))
    .slice(0, limit).map(r => {
      const a = r.anime, img = a.image && (a.image.original || a.image.preview);
      return { title: a.russian || a.name || '', alt: a.russian && a.name && a.russian !== a.name ? a.name : null,
        img: img && !/missing/.test(img) ? abs(img) : null, url: abs(a.url), ep: +r.episodes || 0,
        total: +a.episodes || null, aired: a.status === 'ongoing' ? (+a.episodes_aired || null) : null,
        ongoing: a.status === 'ongoing', score: +r.score || null, kind: a.kind || null, updated: Date.parse(r.updated_at || 0) || null };
    }).filter(x => x.title);
}

// ответ AniList MediaListCollection → общий вид
function fromAniList(json, limit = 12) {
  const lists = (((json || {}).data || {}).MediaListCollection || {}).lists || [];
  return lists.flatMap(l => l.entries || []).filter(e => e && e.media)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, limit).map(e => {
      const m = e.media, t = m.title || {};
      const next = m.nextAiringEpisode && m.nextAiringEpisode.episode;
      return { title: t.english || t.romaji || t.native || '', alt: t.native || null, img: (m.coverImage && (m.coverImage.large || m.coverImage.medium)) || null,
        url: m.siteUrl || null, ep: +e.progress || 0, total: +m.episodes || null, aired: next ? next - 1 : null, ongoing: m.status === 'RELEASING',
        score: +e.score || null, kind: m.format || null, updated: e.updatedAt ? e.updatedAt * 1000 : null };
    }).filter(x => x.title);
}

const AL_QUERY = `query($u:String){MediaListCollection(userName:$u,type:ANIME,status_in:[CURRENT,REPEATING]){lists{entries{progress score(format:POINT_10) updatedAt
  media{title{romaji english native} coverImage{large} episodes status format siteUrl nextAiringEpisode{episode}}}}}}`;

async function fetchList(source, fetchFn = fetch) {
  const T = { signal: AbortSignal.timeout(20_000) };
  if (source.src === 'anilist') {
    const r = await fetchFn('https://graphql.anilist.co', Object.assign({ method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: AL_QUERY, variables: { u: source.user } }) }, T));
    if (!r.ok) throw new Error('AniList ответил ' + r.status + (r.status === 404 ? ' — нет такого пользователя или список скрыт' : ''));
    return { list: fromAniList(await r.json()), url: 'https://anilist.co/user/' + encodeURIComponent(source.user) + '/animelist' };
  }
  const H = Object.assign({ headers: { 'User-Agent': UA, Accept: 'application/json' } }, T);
  const u = await fetchFn(`${SHIKI}/api/users/${encodeURIComponent(source.user)}?is_nickname=1`, H);
  if (!u.ok) throw new Error('Shikimori ответил ' + u.status + (u.status === 404 ? ' — нет такого ника' : ''));
  const user = await u.json();
  const r = await fetchFn(`${SHIKI}/api/users/${user.id}/anime_rates?limit=100&status=watching`, H);
  if (!r.ok) throw new Error('Shikimori ответил ' + r.status + ' на список');
  let rates = await r.json();
  // пересматриваю — тоже «смотрю»
  try { const rw = await fetchFn(`${SHIKI}/api/users/${user.id}/anime_rates?limit=50&status=rewatching`, H); if (rw.ok) rates = rates.concat(await rw.json()); } catch (e) {}
  return { list: fromShikimori(rates), url: `${SHIKI}/${encodeURIComponent(user.nickname || source.user)}/list/anime/mylist/watching,rewatching` };
}

module.exports = { parseSource, fromShikimori, fromAniList, fetchList };
