// реакции гостей: одна от браузера, только на существующее, накрутка упирается в потолок
const assert = require('assert');
const { createReacts } = require('../reacts'), { createGuard, LIMITS } = require('../guard');

let t = 0; const floods = [], store = {}, guests = new Set(['anna', 'boris']);
const make = (st = store) => createReacts({ store: st, guard: createGuard({ now: () => t, onFlood: by => floods.push(by) }), exists: k => /^(s:abcdef|c:1234)/.test(k), isGuest: v => guests.has(v) });
const r = make(); let e = 0;
const put = (vid, k, kind, x = r) => x.take({ t: 'react', vid, k, r: kind, e: 'event' + ++e });

assert.ok(put('anna', 's:abcdef', 'fire')); assert.ok(put('boris', 's:abcdef', 'fire'));
assert.deepStrictEqual(r.siteData().counts, { 's:abcdef': { fire: 2 } });
assert.ok(!put('anna', 's:abcdef', 'fire'), 'второй раз то же — не считается');
assert.ok(put('anna', 's:abcdef', 'dead')); assert.deepStrictEqual(r.siteData().counts['s:abcdef'], { fire: 1, dead: 1 });
assert.ok(put('anna', 's:abcdef', '')); assert.deepStrictEqual(r.siteData().counts['s:abcdef'], { fire: 1 });
assert.ok(put('boris', 's:abcdef', '')); assert.deepStrictEqual(r.siteData().counts, {});
assert.ok(put('anna', 'c:1234', 'lol'));
assert.ok(r.siteData().seen.includes('event7')); assert.ok(!JSON.stringify(r.siteData()).includes('anna'), 'кто поставил — не публикуем');

for (const [vid, k, kind] of [['', 's:abcdef', 'fire'], ['anna', 's:ffffff', 'fire'], ['anna', 's:abcdef', 'poop'], ['anna', '__proto__', 'fire'], ['anna', 's:abcdef', 'constructor']])
  assert.ok(!put(vid, k, kind), [vid, k, kind].join());
assert.ok(put('constructor', 's:abcdef', 'fire'), 'странный, но допустимый vid не ломает счёт');

// один гость щёлкает без конца: упирается в свой потолок, и тревоги нет
const a = make({}); let n = 0;
for (let i = 0; i < 100; i++) if (put('anna', 's:abcdef', i % 2 ? '' : 'fire', a)) n++;
assert.strictEqual(n, LIMITS.reactVid[0]); assert.strictEqual(floods.length, 0);
// выдуманные браузеры
const b = make({}); n = 0;
for (let i = 0; i < 500; i++) if (put('fake' + i, 's:abcdef' + i, 'fire', b)) n++;
assert.strictEqual(n, LIMITS.reactNew[0]); assert.strictEqual(floods.length, 1);
// настоящие гости, но все на один снимок
const c = make({}); n = 0;
for (let i = 0; i < 500; i++) { guests.add('g' + i); t += 2000; if (put('g' + i, 's:abcdef', 'fire', c)) n++; }
assert.strictEqual(n, LIMITS.reactItem[0]);
// старое забывается, место не растёт
const d = {}, x = make(d); for (let i = 0; i < 450; i++) { t += 3600_000; put('anna', 's:abcdef' + i, 'fire', x); }
assert.strictEqual(Object.keys(d.items).length, 400);
console.log('reacts ok');
