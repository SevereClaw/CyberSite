'use strict';
const assert = require('assert');
const v = require('../visits');
const now = Date.parse('2026-12-18T00:00:00Z');
const c = v.cleanVisit({ src: 'tg', dev: 'Android', br: 'Chrome', mob: true, scr: '412x915', lang: 'ru-RU', tz: 'Europe/Saratov', ref: 't.me', at: '#projects', back: true, evil: '<script>' });
assert.deepStrictEqual([c.src, c.dev, c.br, c.mob, c.scr, c.lang, c.tz, c.ref, c.at], ['tg', 'Android', 'Chrome', true, '412x915', 'ru-RU', 'Europe/Saratov', 't.me', 'projects']);
const bad = v.cleanVisit({ src: 'x', dev: 'TempleOS', br: '<b>', scr: '1x1', lang: 'русский', tz: '../../etc', ref: 'a b', at: 'nope' });
assert.deepStrictEqual([bad.src, bad.dev, bad.br, bad.scr, bad.lang, bad.tz, bad.ref, bad.at], ['other', '?', '?', '', '', '', '', '']);
let e = v.visitEmbed(c, { today: 5, total: 87 }, { n: 3, first: now - 5 * 864e5, last: now - 2 * 864e5 }, now);
assert.ok(e.title.includes('3-й визит'));
assert.ok(e.description.includes('из Telegram') && e.description.includes('t.me'));
const f = Object.fromEntries(e.fields.map(x => [x.name, x.value]));
assert.strictEqual(f['📱 Устройство'], 'Android · Chrome · телефон');
assert.strictEqual(f['🌍 Язык и пояс'], 'ru-RU · Saratov');
assert.strictEqual(f['📊 Счётчик'], 'сегодня **5**-й · всего 87');
assert.strictEqual(f['🖥 Экран'], '412×915');
assert.strictEqual(f['📍 Открыл раздел'], 'Проекты');
assert.strictEqual(f['🕓 Прошлый визит'], '2 дня назад · впервые 5 дней назад');
const first = v.visitEmbed(v.cleanVisit({ src: 'direct', dev: 'Windows', br: 'Firefox' }), { today: 1, total: 1 }, null, now);
assert.ok(first.title.includes('Новый гость'));
assert.ok(!first.description.includes('`'));
// уход
const l = v.cleanLeave({ dur: 192000, seen: ['now', 'projects', 'now', 'hack'], clicks: ['Скачать MidnightClips', 'Telegram @SevereSilence'], depth: 73.4 });
assert.deepStrictEqual(l.secs, ['now', 'projects']);
assert.strictEqual(v.SECTIONS.updates, 'Update log');
assert.deepStrictEqual(v.cleanLeave({ seen: Object.keys(v.SECTIONS) }).secs, Object.keys(v.SECTIONS));   // посмотрел всё — ни один раздел не теряется
e = v.withLeave(e, l);
const f2 = Object.fromEntries(e.fields.map(x => [x.name, x.value]));
assert.strictEqual(f2['⏱ На сайте'], '3 мин 12 с · долистал до 73%');
assert.strictEqual(f2['👀 Смотрел'], 'Сейчас, Проекты');
assert.ok(f2['🖱 Нажимал'].includes('• Скачать MidnightClips'));
e = v.withLeave(e, v.cleanLeave({ dur: 300000, seen: [], clicks: [] }));   // второй уход заменяет, а не дублирует
assert.strictEqual(e.fields.filter(x => x.name === '⏱ На сайте').length, 1);
assert.strictEqual(e.fields.filter(x => x.name === '👀 Смотрел').length, 0);
// опрос
e = v.withWho(e, 'friend'); e = v.withWho(e, 'acq');
assert.strictEqual(e.fields[0].value, '**Знакомый**');
assert.strictEqual(e.fields.filter(x => x.name.includes('Кто он мне')).length, 1);
assert.strictEqual(v.fmtDur(45000), '45 с'); assert.strictEqual(v.fmtDur(3725000), '1 ч 2 мин');
console.log('visits ok');
