const assert = require('assert');
const { createGuard, cleanLine, cleanText, fingerprint } = require('../guard.js');
let t = 0; const reports = [];
const g = createGuard({ now: () => t, onFlood: (by, n) => reports.push([t, by, n]) });

// 1000 заходов за секунду с разными vid: пропускает 40
let ok = 0; for (let i = 0; i < 1000; i++) if (g.freshVisit('v' + i) && g.allow('visit')) ok++;
assert.strictEqual(ok, 40);
assert.strictEqual(reports.length, 1);                  // сообщил сразу, один раз
t += 61_000; assert.ok(g.allow('visit'));               // через минуту снова пускает
// тот же vid повторно — не заход
assert.ok(g.freshVisit('abc')); t += 60_000; assert.ok(!g.freshVisit('abc')); t += 25 * 60_000; assert.ok(g.freshVisit('abc'));

// отзывы: 4 за 10 минут, 20 в сутки
const g2 = createGuard({ now: () => t });
let r = 0; for (let i = 0; i < 10; i++) if (g2.allow('review') && g2.allow('reviewDay')) r++;
assert.strictEqual(r, 4);
let day = 4; for (let h = 0; h < 23; h++) { t += 3600_000; for (let i = 0; i < 10; i++) if (g2.allow('review') && g2.allow('reviewDay')) day++; }
assert.strictEqual(day, 20);

// хвост отчёта: в течение 5 минут копит, report() досказывает
const before = reports.length; g.allow; t += 1;
for (let i = 0; i < 100; i++) g.allow('who');
assert.strictEqual(reports.length, before + 1);         // прошло >5 мин с прошлого отчёта — сразу
for (let i = 0; i < 50; i++) g.allow('who');
assert.strictEqual(reports.length, before + 1);
g.report(); assert.strictEqual(reports.at(-1)[2], 89 + 50);

// разбор сообщений
assert.strictEqual(g.parse('x'.repeat(4000)), null);
assert.strictEqual(g.parse('[1]'), null);
assert.strictEqual(g.parse('{"t":"visit","vid":"<img>"}').vid, '');
assert.strictEqual(g.parse('{"t":"visit","vid":"ab12cd"}').vid, 'ab12cd');

// чистка текста
assert.strictEqual(cleanLine('  Ва​ся\n\nПупкин‮ ', 40), 'Вася Пупкин');
assert.strictEqual(cleanText('a\n\n\n\n\nb\r\nc' + '\nx'.repeat(30), 600).split('\n').length, 12);
assert.strictEqual(fingerprint('Классная  прога!!!'), fingerprint('классная прога'));
console.log('all passed', reports.map(x => x[2]));
