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
