const assert = require('assert');
const { parseSource, fromShikimori, fromAniList, fetchList } = require('../anime.js');
assert.deepStrictEqual(parseSource('SevereClaw'), { src: 'shikimori', user: 'SevereClaw' });
assert.deepStrictEqual(parseSource('https://shikimori.one/SevereClaw/list/anime'), { src: 'shikimori', user: 'SevereClaw', host: 'https://shikimori.one' });
assert.deepStrictEqual(parseSource('anilist:Sev'), { src: 'anilist', user: 'Sev' });
assert.deepStrictEqual(parseSource('https://anilist.co/user/Sev/animelist'), { src: 'anilist', user: 'Sev' });
assert.strictEqual(parseSource(''), null); assert.strictEqual(parseSource('off'), null);
const sh = fromShikimori([
  { status: 'watching', episodes: 3, score: 0, updated_at: '2026-12-01T10:00:00Z', anime: { name: 'Frieren', russian: 'Фрирен', image: { original: '/system/animes/original/1.jpg' }, url: '/animes/1-frieren', episodes: 28, episodes_aired: 28, status: 'released', kind: 'tv' } },
  { status: 'watching', episodes: 7, updated_at: '2026-12-10T10:00:00Z', anime: { name: 'X', russian: '', image: { original: '/assets/globals/missing_original.jpg' }, url: '/animes/2-x', episodes: 0, episodes_aired: 9, status: 'ongoing' } },
]);
assert.strictEqual(sh.length, 2);
assert.deepStrictEqual([sh[0].title, sh[0].ep, sh[0].aired, sh[0].ongoing, sh[0].img, sh[0].total], ['X', 7, 9, true, null, null]);
assert.deepStrictEqual([sh[1].title, sh[1].alt, sh[1].img, sh[1].url, sh[1].total], ['Фрирен', 'Frieren', 'https://shikimori.io/system/animes/original/1.jpg', 'https://shikimori.io/animes/1-frieren', 28]);
const al = fromAniList({ data: { MediaListCollection: { lists: [{ entries: [
  { progress: 5, score: 8, updatedAt: 100, media: { title: { romaji: 'Sousou no Frieren', english: 'Frieren', native: '葬送のフリーレン' }, coverImage: { large: 'https://img/x.jpg' }, episodes: 28, status: 'RELEASING', siteUrl: 'https://anilist.co/anime/1', nextAiringEpisode: { episode: 12 } } }] }] } } });
assert.deepStrictEqual([al[0].title, al[0].ep, al[0].aired, al[0].ongoing, al[0].img, al[0].updated], ['Frieren', 5, 11, true, 'https://img/x.jpg', 100000]);
(async () => {
  const calls = [];
  const rate = (status, name, ep, total, kind, score, d) => ({ status, episodes: ep, score, updated_at: d, anime: { name, url: '/animes/' + name, episodes: total, status: 'released', kind } });
  const fake = async (url) => { calls.push(url); return { ok: true, json: async () => /\/users\/Sev\?/.test(url) ? { id: 42, nickname: 'Sev' } : [
    rate('watching', 'A', 1, 12, 'tv', 0, '2026-01-05'), rate('completed', 'B', 0, 24, 'tv', 9, '2026-01-01'), rate('completed', 'C', 1, 1, 'movie', 7, '2026-01-03'),
    rate('planned', 'D', 0, 12, 'tv', 0, '2026-01-02'), rate('dropped', 'E', 3, 12, 'tv', 4, '2026-01-04')] }; };
  const r = await fetchList({ src: 'shikimori', user: 'Sev' }, fake);
  assert.strictEqual(r.list[0].title, 'A'); assert.ok(calls[1].includes('/api/users/42/anime_rates?limit=5000'));
  assert.deepStrictEqual(r.done.map(x => x.title), ['C', 'B']);
  assert.deepStrictEqual(r.best.map(x => x.title), ['B', 'C']);
  assert.deepStrictEqual(r.all.map(x => x.title + ':' + x.st), ['A:w', 'E:d', 'C:c', 'D:p', 'B:c']);
  assert.deepStrictEqual([r.all[1].ep, r.all[1].total], [3, 12]);
  const st = r.stats;
  assert.deepStrictEqual([st.completed, st.watching, st.planned, st.dropped, st.episodes, st.avg], [2, 1, 1, 1, 1 + 24 + 1 + 3, 6.7]);
  assert.strictEqual(st.hours, Math.round((28 * 24 + 100) / 60));
  assert.deepStrictEqual(st.kinds, [{ name: 'Сериалы', n: 1 }, { name: 'Фильмы', n: 1 }]);
  console.log('anime ok');
})().catch(e => { console.error(e); process.exit(1); });

// новый адрес Shikimori из ссылки, запасной — если первый не ответил
{
  const { parseSource, fetchList } = require('../anime.js');
  assert.deepStrictEqual(parseSource('https://shikimori.io/SevereClaw'), { src: 'shikimori', user: 'SevereClaw', host: 'https://shikimori.io' });
  (async () => {
    const seen = [];
    const fake = async url => { seen.push(url);
      if (url.startsWith('https://shikimori.io')) throw new Error('ECONNRESET');
      return { ok: true, status: 200, json: async () => /is_nickname/.test(url) ? { id: 7, nickname: 'S' } : [{ status: 'completed', episodes: 12, anime: { name: 'X', url: '/animes/x', image: { original: '/system/x.jpg' }, episodes: 12, status: 'released', kind: 'tv' } }] }; };
    const r = await fetchList({ src: 'shikimori', user: 'S' }, fake);
    assert.ok(seen[1].startsWith('https://shikimori.one/api/users/S'));
    assert.strictEqual(r.done[0].img, 'https://shikimori.one/system/x.jpg');
    console.log('anime: запасной адрес ok');
  })().catch(e => { console.error(e); process.exit(1); });
}
