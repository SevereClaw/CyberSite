const assert = require('assert');
const { parse, createTracker, isShinri } = require('../shinri.js');
const A = (details, state, img) => ({ type: 0, name: 'Shinri Trial', application_id: '1580218962858483734', details, state,
  assets: img ? { large_image: 'mp:external/x/https/shinrireviews.com/rpc/avatar/' + img + '.png' } : null });

// разбор
let s = parse(A('Расследование · раунд 2 · сервер RU-1', 'Нагито Комаэда · UID 1234'));
assert.deepStrictEqual([s.phase, s.stage, s.round, s.char, s.uid], ['match', 'Расследование', '2', 'Нагито Комаэда', '1234']);
s = parse(A('Классный суд · раунд 3', null, 'character3_2'));
assert.deepStrictEqual([s.phase, s.char, s.charId], ['match', 'Кокичи Ома', 'character3_2']);
s = parse(A('Хаб «Академия»', 'UID 1 · ур. 15 · пати из 3', 'skin_5'));
assert.deepStrictEqual([s.phase, s.hub, s.char], ['hub', 'Хаб «Академия»', null]);
assert.strictEqual(parse(A('В очереди 2:31 · пати из 2', null)).phase, 'queue');
assert.strictEqual(parse(A('Итоги матча', 'Нагито Комаэда')).phase, 'results');
assert.strictEqual(parse(A('В главном меню', null)).phase, 'menu');
assert.ok(isShinri(A('x')) && !isShinri({ type: 0, name: "Garry's Mod" }));

// матчи
let t = Date.parse('2026-12-16T12:00:00'); const store = {};
const tr = createTracker(store, { now: () => t });
const step = (a, min = 1) => { t += min * 60_000; return tr.tick(a); };
step(A('Ищет игру', null));
step(A('Подготовка к суду · раунд 1', 'Нагито Комаэда · UID 7'));
for (let i = 0; i < 10; i++) step(A('Расследование · раунд ' + (1 + (i > 5)), 'Нагито Комаэда · UID 7'));
step(A('Итоги матча', 'Нагито Комаэда'));
assert.strictEqual(store.matches.length, 1);
assert.deepStrictEqual([store.matches[0].char, store.matches[0].round, store.matches[0].results, store.matches[0].uid], ['Нагито Комаэда', 2, true, '7']);
// второй матч обрывается: статус пропал больше чем на 3 минуты
step(A('Расследование · раунд 1', 'Кёко Киригири · UID 7'));
for (let i = 0; i < 4; i++) step(A('Расследование · раунд 1', 'Кёко Киригири · UID 7'));
step(null); assert.strictEqual(store.matches.length, 1);    // ещё ждём
step(null, 4); assert.strictEqual(store.matches.length, 2);
// слишком короткий — не матч
step(A('Расследование · раунд 1', 'Монокума')); step(A('В главном меню', null));
assert.strictEqual(store.matches.length, 2);
const d = tr.siteData();
assert.deepStrictEqual(d.chars.map(c => [c.name, c.matches]), [['Нагито Комаэда', 1], ['Кёко Киригири', 1]]);
assert.strictEqual(d.matches[0].char, 'Кёко Киригири');
assert.strictEqual(d.total.matches, 2);
console.log('shinri ok', JSON.stringify(d).slice(0, 300));
// таймер стадии
{
  let t = 0; const st = {}; const tr = createTracker(st, { now: () => t });
  const go = a => { t += 60_000; tr.tick(a); };
  go(A('Расследование · раунд 1', 'Кокичи Ома')); const s0 = t;
  go(A('Расследование · раунд 1', 'Кокичи Ома'));
  assert.strictEqual(tr.current().stage_since, s0);
  go(A('Классный суд · раунд 1', 'Кокичи Ома'));
  assert.strictEqual(tr.current().stage_since, t);
  assert.strictEqual(tr.current().match_since, s0);
  console.log('stage timer ok');
}
// профиль Shinri Reviews (запросы подменены)
(async () => {
  const { fetchProfile } = require('../shinri.js');
  const urls = [];
  const fake = async (u) => { urls.push(u); const ok = b => ({ ok: true, status: 200, json: async () => b });
    if (u.endsWith('/rapi/tracker/players/1234')) return ok({ id: 1234, name: 'SevereClaw', level: 15, rating: { avg: 4.666, count: 3 },
      stats: { games: 42, leftGames: 1, characters: [{ character: 'Нагито Комаэда', characterId: 'character2_2', n: 9 }] } });
    if (u.endsWith('/rapi/reviews/1234')) return ok({ reviews: [
      { rating: 5, text: 'Отличный   игрок', authorName: 'A', createdAt: '2026-12-01T10:00:00Z' },
      { rating: 4, text: 'x'.repeat(400), authorGameName: 'B', updatedAt: '2026-12-10T10:00:00Z', likes: 2 }] });
    return { ok: false, status: 404 }; };
  const p = await fetchProfile('1234', { fetch: fake });
  assert.deepStrictEqual(urls.sort(), ['https://shinrireviews.com/rapi/reviews/1234', 'https://shinrireviews.com/rapi/tracker/players/1234']);
  assert.deepStrictEqual(p.rating, { avg: 4.67, count: 3 });
  assert.strictEqual(p.reviews[0].author, 'B');                 // свежие сверху
  assert.strictEqual(p.reviews[0].text.length, 240);
  assert.strictEqual(p.reviews[1].text, 'Отличный игрок');
  assert.deepStrictEqual(p.characters, [{ name: 'Нагито Комаэда', id: 'character2_2', n: 9 }]);
  await assert.rejects(fetchProfile('999', { fetch: async () => ({ ok: false, status: 401 }) }), e => e.status === 401);
  console.log('profile ok');
})().catch(e => { console.error(e); process.exit(1); });
// достижения
{
  let t = new Date(2026, 11, 16, 20, 0).getTime(); const st = {}; const tr = createTracker(st, { now: () => t });
  const play = (ch, rounds) => { for (let i = 0; i < 6; i++) { t += 60_000; tr.tick(A('Расследование · раунд ' + Math.min(rounds, 1 + i), ch + ' · UID 1')); } t += 60_000; tr.tick(A('Итоги матча', ch)); t += 10 * 60_000; tr.tick(A('Ищет игру', null)); };
  play('Нагито Комаэда', 3); play('Нагито Комаэда', 2); play('Кокичи Ома', 5);
  const a = Object.fromEntries(tr.achievements().map(x => [x.id, x]));
  assert.ok(a.first.done && a.round3.done && a.round5.done && a.evening3.done);
  assert.ok(!a.m10.done); assert.deepStrictEqual(a.m10.progress, [3, 10]);
  assert.strictEqual(a.char10.desc, '10 матчей за Нагито Комаэда'); assert.deepStrictEqual(a.char10.progress, [2, 10]);
  assert.ok(a.first.at > 0);
  console.log('achievements ok');
}
// трекер прислал только имя — id находится по имени
assert.strictEqual(parse(A('Расследование · раунд 1', 'Хаджимэ Хината · UID 5')).charId, 'character2_1');
console.log('ok: id по имени');
// в лобби на месте персонажа ник игрока — это не персонаж
s = parse(A('Подготовка · раунд 1', 'SevereClaw · UID 6166'));
assert.strictEqual(s.char, null);
// английский трекер: имя по-английски → тот же персонаж
s = parse(A('Investigation · round 2', 'Nagito Komaeda · UID 1'));
assert.deepStrictEqual([s.char, s.charId], ['Нагито Комаэда', 'character2_2']);
// старые записи с ником чистятся при запуске
{
  const st = { days: { '2026-12-17': { 'Бьякуя Тогами': { min: 130, matches: 1, id: null }, 'SevereClaw': { min: 21, matches: 0, id: null } } },
    matches: [{ start: 1, end: 2, char: 'Бьякуя Тогами', chars: ['Бьякуя Тогами', 'SevereClaw', '~SevereClaw~'], ids: {},
      timeline: [{ t: 1, char: 'SevereClaw' }, { t: 2, char: 'Бьякуя Тогами' }, { t: 3, char: '~SevereClaw~' }] }],
    life: { matches: 1, min: 151, maxRound: 0, results: 0, evenings: {}, days: {}, night: 0, chars: { 'Бьякуя Тогами': { n: 1, min: 130 }, 'SevereClaw': { n: 0, min: 21 } } } };
  const tr2 = createTracker(st, { now: () => Date.parse('2026-12-17T20:00:00Z') });
  assert.deepStrictEqual(Object.keys(st.days['2026-12-17']), ['Бьякуя Тогами']);
  assert.deepStrictEqual(st.matches[0].chars, ['Бьякуя Тогами']);
  assert.deepStrictEqual(st.matches[0].timeline.map(p => p.char), [null, 'Бьякуя Тогами', 'Бьякуя Тогами']);
  assert.deepStrictEqual(Object.keys(st.life.chars), ['Бьякуя Тогами']);
  assert.deepStrictEqual(tr2.siteData().chars.map(c => c.name), ['Бьякуя Тогами']);
}
console.log('ok: ник игрока не считается персонажем');
// лобби: название → «Лобби #N», время и заходы, где сижу сейчас
{
  const { hubKey } = require('../shinri.js');
  assert.strictEqual(hubKey('Лобби #4'), 'Лобби #4');
  assert.strictEqual(hubKey('Хаб 12'), 'Лобби #12');
  assert.strictEqual(hubKey('Lobby #3'), 'Лобби #3');
  assert.strictEqual(hubKey('Хаб «Академия»'), 'Хаб Академия');
  let t = 1e12; const st = {}; const tr3 = createTracker(st, { now: () => t });
  const H = n => A('Лобби #' + n, 'UID 6166 · ур. 73 · пати из 1');
  tr3.tick(H(4)); for (let i = 0; i < 10; i++) { t += 60e3; tr3.tick(H(4)); }
  let d = tr3.siteData(t);
  assert.deepStrictEqual(d.hubNow, { name: 'Лобби #4', since: 1e12 });
  assert.deepStrictEqual(d.hubs.map(h => [h.name, h.min, h.visits]), [['Лобби #4', 10, 1]]);
  t += 60e3; tr3.tick(A('В очереди 0:10 · пати из 1', null));          // ушёл в поиск
  assert.strictEqual(tr3.siteData(t).hubNow, null);
  t += 600e3; tr3.tick(H(2)); t += 60e3; tr3.tick(H(2)); t += 600e3; tr3.tick(H(4)); t += 60e3; tr3.tick(H(4));
  d = tr3.siteData(t);
  assert.deepStrictEqual(d.hubs.map(h => [h.name, h.min, h.visits]), [['Лобби #4', 11, 2], ['Лобби #2', 1, 1]]);
  assert.strictEqual(d.hubNow.name, 'Лобби #4');
}
// список лобби с Shinri Reviews
(async () => {
  const { fetchServers } = require('../shinri.js');
  const r = await fetchServers({ fetch: async () => ({ ok: true, json: async () => ({ servers: [
    { addr: '1.2.3.4:28016', name: 'Лобби #4', hub: true, players: 59, maxPlayers: 100 },
    { addr: '1.2.3.4:28036', name: 'ST - Быстрая игра 2А6', hub: false, players: 10, maxPlayers: 100 },
    { addr: '1.2.3.5:28015', name: 'Лобби #1', hub: true, players: 38, maxPlayers: 100 }] }) }) });
  assert.deepStrictEqual(r.list, [{ name: 'Лобби #1', addr: '1.2.3.5:28015', players: 38, max: 100 }, { name: 'Лобби #4', addr: '1.2.3.4:28016', players: 59, max: 100 }]);
  console.log('ok: лобби');
})().catch(e => { console.error(e); process.exit(1); });
// «Домашние»: убийства из хроник
(async () => {
  const { fetchKills } = require('../shinri.js');
  const V = (id, nick, ch, name) => ({ playerId: id, nick, character: ch, name });
  const me = V(6166, '~SevereClaw~', 'character1_2', 'Бьякуя Тогами');
  const chron = {
    1: { status: 'ready', deaths: [{ victim: V(10177, 'AxeSay', 'character3_9', 'Маки Харукава'), killer: me, weapon: 'Молоток', round: 1 },
                                  { victim: V(10246, 'kanatan', 'character3_2', 'Кокичи Ома'), killer: me, weapon: 'Молоток', round: 2 },
                                  { victim: V(380, 'artemlolper', 'character2_1', 'Хаджимэ Хината'), killer: V(10246, 'kanatan'), round: 2 },
                                  { victim: me, killer: null }] },
    2: { status: 'ready', deaths: [{ victim: V(10177, 'AxeSay', 'character1_1', 'Макото Наэги'), killer: Object.assign({}, me, { name: 'Нагито' }), damage: 'огонь', round: 1 }] },
    3: { status: 'processing' } };
  const items = [{ id: 1, state: 'ended', hasChronicle: true, startedAt: 100, players: [{ playerId: 6166, character: 'Бьякуя Тогами' }] },
                 { id: 2, state: 'ended', hasChronicle: true, startedAt: 200, players: [{ playerId: 6166, character: 'Нагито Комаэда' }] },
                 { id: 3, state: 'ended', hasChronicle: true, startedAt: 300, players: [] },
                 { id: 4, state: 'ended', hasChronicle: false, startedAt: 400, players: [] }];
  const calls = [];
  const f = async u => { calls.push(u); const m = u.match(/matches\/(\d+)\/chronicle/);
    return { ok: true, json: async () => m ? chron[m[1]] : { items } }; };
  const cache = {};
  let r = await fetchKills('6166', cache, { fetch: f, pause: 0 });
  assert.strictEqual(r.fresh, 2);
  assert.deepStrictEqual(r.summary.list.map(v => [v.nick, v.n, v.char, v.weapon, v.as]),
    [['AxeSay', 2, 'Макото Наэги', 'огонь', 'Нагито Комаэда'], ['kanatan', 1, 'Кокичи Ома', 'Молоток', 'Бьякуя Тогами']]);
  assert.deepStrictEqual([r.summary.total, r.summary.victims, r.summary.matches], [3, 2, 2]);
  calls.length = 0; r = await fetchKills('6166', cache, { fetch: f, pause: 0 });       // второй раз — только список и недоделанная хроника
  assert.deepStrictEqual(calls.map(u => u.replace(/^.*\/rapi/, '')), ['/tracker/players/6166/matches?limit=200', '/tracker/matches/3/chronicle']);
  console.log('ok: домашние');
})().catch(e => { console.error(e); process.exit(1); });
// суды и соигроки
{
  const { trialOf, matesOf } = require('../shinri.js');
  const W = (id) => ({ playerId: id });
  const c = { trial: { rounds: [
    { killer: W(6166), verdict: 'right', votes: [{ draw: false, counts: [{ who: W(6166), votes: 8 }, { who: W(1), votes: 1 }] }] },
    { killer: W(6166), verdict: 'wrong', votes: [{ draw: false, counts: [{ who: W(2), votes: 5 }, { who: W(6166), votes: 2 }] }] },
    { killer: W(3), verdict: 'wrong', votes: [{ draw: false, counts: [{ who: W(6166), votes: 3 }, { who: W(3), votes: 1 }] }] },
    { killer: W(4), verdict: 'right', votes: [{ draw: false, counts: [{ who: W(4), votes: 6 }] }] }] } };
  assert.deepStrictEqual(trialOf(c, '6166'), { rounds: 4, asKiller: 2, caught: 1, escaped: 1, framed: 1, votes: 13, suspected: 3 });
  const items = [{ startedAt: 1, players: [{ playerId: 6166 }, { playerId: 5, nick: 'a', character: 'X' }, { playerId: 7, nick: 'b' }] },
                 { startedAt: 2, players: [{ playerId: 6166 }, { playerId: 5, nick: 'a2', character: 'Y' }, { playerId: 8, nick: 'c', declined: true }] },
                 { startedAt: 3, players: [{ playerId: 5, nick: 'a3' }, { playerId: 8, nick: 'c' }, { playerId: 8, nick: 'c' }] }];
  assert.deepStrictEqual(matesOf(items, '6166').map(v => [v.id, v.n, v.nick]), [[5, 3, 'a3'], [8, 2, 'c']]);
  // в последнем матче персонаж не известен — остаётся последний известный, а не пустота
  assert.deepStrictEqual(matesOf(items, '6166').map(v => [v.id, v.char]), [[5, 'Y'], [8, null]]);
  assert.ok(!('charAt' in matesOf(items, '6166')[0]));
  console.log('ok: суды и соигроки');
}

// убийства от падения не считаются
{
  const sh = require('../shinri'), assert = require('assert');
  const cache = { done: {
    a: { at: 1, char: 'Гандам Танака', kills: [{ id: 1, nick: 'Мирия', weapon: 'падение' }, { id: 2, nick: 'danger', weapon: 'Молоток' }] },
    b: { at: 2, char: 'Бьякуя', kills: [{ id: 1, nick: 'Мирия', weapon: 'fall' }] } } };
  const s = sh.killsSummary(cache);
  assert.strictEqual(s.total, 1);
  assert.deepStrictEqual(s.list.map(v => v.nick), ['danger']);
  assert.strictEqual(s.withKills, 1);
  console.log('shinri: падение не считается ok');
}

// история лобби — для подписи клипов
{
  const sh = require('../shinri');
  let now = 1_000_000; const store = {};
  const tr = sh.createTracker(store, { now: () => now });
  const hub = n => ({ name: 'Shinri Trial', details: `Лобби #${n}`, state: 'UID 123 · ур. 5' });
  tr.tick(hub(4)); now += 60e3; tr.tick(hub(4)); now += 60e3; tr.tick(hub(2));
  assert.deepStrictEqual(store.hubLog.map(h => [h.key, h.end - h.start]), [['Лобби #4', 60e3], ['Лобби #2', 0]]);
  console.log('shinri: история лобби ok');
}

// история лобби из сообщений канала «Я в лобби»
{
  const sh = require('../shinri');
  const gone = { createdTimestamp: 1000, editedTimestamp: 9000, embeds: [{ description: '~~Сидел в **Лобби #4**~~ · ушёл в матч' }] };
  const live = { createdTimestamp: 20000, embeds: [{ title: 'SevereClaw в Лобби #2 — заходите!' }] };
  assert.deepStrictEqual(sh.hubFromLobbyMsg(gone), { key: 'Лобби #4', start: 1000, end: 9000 });
  assert.strictEqual(sh.hubFromLobbyMsg(live, 30000).key, 'Лобби #2');
  assert.strictEqual(sh.hubFromLobbyMsg({ createdTimestamp: 1, embeds: [{ title: 'другое' }] }), null);
  const r = sh.mergeHubLog([{ key: 'Лобби #4', start: 2000, end: 8000 }], [sh.hubFromLobbyMsg(gone), { key: 'Лобби #1', start: 100, end: 500 }]);
  assert.deepStrictEqual([r.added, r.log.map(x => x.key)], [1, ['Лобби #1', 'Лобби #4']]);
  console.log('shinri: лобби из канала ok');
}
