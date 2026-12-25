const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { readWatching, mtime, merge } = require('../watching.js');
const { fetchList } = require('../anime.js');

// файл от Music → Discord
const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'watch-')), 'watching.json');
assert.deepStrictEqual([readWatching(f), mtime(f)], [[], 0]);
fs.writeFileSync(f, '{оборвано'); assert.deepStrictEqual(readWatching(f), []);
fs.writeFileSync(f, JSON.stringify({ version: 1, list: [{ title: ' ДжоДжо ', season: 0, shiki: 14719, ep: 5, ts: 1000 }, { title: '', ep: 1, ts: 1 }, { title: 'X', ep: 0, ts: 1 }, null] }));
assert.deepStrictEqual(readWatching(f), [{ title: 'ДжоДжо', season: 0, shiki: 14719, ep: 5, ts: 1000000 }]);
assert.ok(mtime(f) > 0);

const D = 864e5, T = Date.parse('2026-12-20T12:00:00Z');
const E = (id, title, status, ep, total, updated, more) => Object.assign({ id, title, alt: null, status, ep, total, updated, ongoing: false, kind: 'tv' }, more);
const S = (title, ep, ts, more) => Object.assign({ title, season: 0, shiki: 0, ep, ts }, more);
const offline = { getJson: async () => { throw new Error('нет связи'); }, toEntry: () => assert.fail() };
const one = async (e, s) => { const r = await merge([e], [s], offline); assert.strictEqual(r.length, 1, 'не раздвоилось'); return [r[0].status, r[0].ep]; };

(async () => {
  // есть в списке
  assert.deepStrictEqual(await one(E(1, 'А', 'watching', 3, 12, T), S('другое имя', 5, T + 1, { shiki: 1 })), ['watching', 5]);
  assert.deepStrictEqual(await one(E(1, 'А', 'watching', 7, 12, T), S('а', 5, T + 1)), ['watching', 7]);
  assert.deepStrictEqual(await one(E(1, 'А', 'planned', 0, 12, T), S('А', 1, T + 1)), ['watching', 1]);
  assert.deepStrictEqual(await one(E(1, 'А', 'dropped', 4, 12, T), S('А', 4, T - 1)), ['dropped', 4]);       // бросил после серии
  assert.deepStrictEqual(await one(E(1, 'А', 'on_hold', 4, 12, T), S('А', 5, T + 1)), ['watching', 5]);      // вернулся
  assert.deepStrictEqual(await one(E(1, 'А', 'watching', 11, 12, T), S('А', 12, T + 1)), ['completed', 12]); // последняя серия
  assert.deepStrictEqual(await one(E(1, 'А', 'watching', 11, 12, T, { ongoing: true }), S('А', 12, T + 1)), ['watching', 12]);
  assert.deepStrictEqual(await one(E(1, 'А', 'completed', 12, 12, T), S('А', 12, T + 9 * D)), ['completed', 12]);
  assert.deepStrictEqual(await one(E(1, 'А', 'completed', 12, 12, T), S('А', 11, T + 60e3)), ['completed', 12]);
  assert.deepStrictEqual(await one(E(1, 'А', 'completed', 12, 12, T), S('А', 2, T + 9 * D)), ['rewatching', 2]);
  // сезоны не путаются
  const s2 = await merge([E(1, 'Магическая битва', 'completed', 24, 24, T), E(2, 'Магическая битва 2', 'planned', 0, 23, T)], [S('Магическая битва', 5, T + 9 * D, { season: 2 })], offline);
  assert.deepStrictEqual(s2.map(x => x.status + x.ep), ['completed24', 'watching5']);
  // нет в списке и нет связи — карточка без постера; исходный список не тронут
  const src = [], off = await merge(src, [S('Магическая битва', 5, T, { season: 2 })], offline);
  assert.deepStrictEqual([off[0].title, off[0].status, off[0].ep, off[0].img, src.length], ['Магическая битва · 2 сезон', 'watching', 5, null, 0]);

  // целиком: список с Shikimori + две новинки, сведения — с Shikimori
  const calls = [];
  const A = (id, russian, name, episodes, kind = 'tv') => ({ id, russian, name, image: { original: `/system/${id}.jpg` }, url: `/animes/${id}-x`, kind, status: 'released', episodes, episodes_aired: episodes, aired_on: '2023-07-06' });
  const fake = async url => { calls.push(url); const p = url.replace(/^https:\/\/[^/]+/, '');
    const json = /is_nickname/.test(p) ? { id: 42, nickname: 'Sev' } : /anime_rates/.test(p) ? [{ status: 'watching', episodes: 1, updated_at: '2026-12-01', anime: A(1, 'Фрирен', 'Frieren', 28) }]
      : p === '/api/animes/14719' ? A(14719, 'Невероятное приключение ДжоДжо', 'JoJo no Kimyou na Bouken (TV)', 26)
      : /search=/.test(p) ? [A(9, 'Магическая битва', 'Jujutsu Kaisen', 24), A(8, 'Магическая битва 2: Спешл', 'JJK 2 Special', 1, 'special'), A(7, 'Магическая битва 2', 'Jujutsu Kaisen 2nd Season', 23)] : assert.fail(url);
    return { ok: true, status: 200, json: async () => json }; };
  const seen = [S('ДжоДжо', 5, T, { shiki: 14719 }), S('Магическая битва', 23, T + 1, { season: 2 }), S('Фрирен', 4, T + 2)];
  const r = await fetchList({ src: 'shikimori', user: 'Sev' }, fake, seen);
  assert.deepStrictEqual(r.list.map(x => [x.title, x.ep, x.total]), [['Фрирен', 4, 28], ['Невероятное приключение ДжоДжо', 5, 26]]);
  assert.deepStrictEqual([r.list[1].img, r.list[1].url], ['https://shikimori.io/system/14719.jpg', 'https://shikimori.io/animes/14719-x']);
  assert.deepStrictEqual(r.done.map(x => x.title), ['Магическая битва 2']);
  assert.deepStrictEqual([r.stats.watching, r.stats.completed, r.all.map(x => x.st).join('')], [2, 1, 'wcw']);
  assert.ok(!('id' in r.list[0]) && !('status' in r.list[0]));
  const n = calls.length; await fetchList({ src: 'shikimori', user: 'Sev' }, fake, seen);
  assert.strictEqual(calls.length - n, 2, 'сведения об аниме второй раз не спрашиваем');
  assert.deepStrictEqual((await fetchList({ src: 'shikimori', user: 'Sev' }, fake)).list.map(x => x.ep), [1]);      // без файла — как раньше
  console.log('watching ok');
})().catch(e => { console.error(e); process.exit(1); });
