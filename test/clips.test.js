const assert = require('assert');
const { parseName, fromMessages } = require('../clips.js');
let p = parseName("Garry's Mod 2026-12-16 15-20-11.mp4");
assert.strictEqual(p.game, "Garry's Mod"); assert.strictEqual(new Date(p.time).getHours(), 15);
assert.strictEqual(parseName('Монтаж 2026-12-16 15-20-11.mp4').kind, 'montage');
assert.strictEqual(parseName('Shinri Trial запись 2026-12-16 15-20-11 (2).mp4').kind, 'record');
assert.strictEqual(parseName('random.mp4').game, null);
const t = new Date(2026, 11, 16, 15, 20, 11).getTime();
const matches = [{ start: t - 10 * 60e3, end: t + 5 * 60e3, char: 'Нагито Комаэда', charId: 'character2_2', ids: { 'Кокичи Ома': 'character3_2' },
  timeline: [{ t: t - 10 * 60e3, char: 'Нагито Комаэда', stage: 'Расследование', round: 1 }, { t: t - 60e3, char: 'Кокичи Ома', stage: 'Классный суд', round: 2 }] }];
const msgs = [{ id: '1', webhookId: 'h1', createdTimestamp: t + 30e3, channelId: '9', attachments: [{ id: 'a', name: "Garry's Mod 2026-12-16 15-20-11.mp4", url: 'u', contentType: 'video/mp4', size: 5 }] },
  { id: '2', webhookId: 'h1', createdTimestamp: t, attachments: [{ id: 'b', name: 'pic.png', url: 'x', contentType: 'image/png' }] }];
const c = fromMessages(msgs, { matches });
assert.strictEqual(c.length, 1);
assert.deepStrictEqual([c[0].game, c[0].char, c[0].charId, c[0].stage, c[0].round], ['Shinri Trial', 'Кокичи Ома', 'character3_2', 'Классный суд', 2]);
console.log('clips ok');

// отдельный канал Shinri: любой клип оттуда — Shinri Trial
{
  const c = require('../clips');
  const msg = { id: '9', webhook_id: 'h2', channelId: '2', createdTimestamp: Date.parse('2026-12-17T20:00:00Z'), attachments: [{ id: 'x', url: 'u', name: 'firefox 2026-12-17 23-00-00.mp4', content_type: 'video/mp4' }] };
  const a = c.fromMessages([msg], { shinri: true })[0];
  require('assert').deepStrictEqual([a.game, a.cat], ['Shinri Trial', 'shinri']);
  const b = c.fromMessages([msg], {})[0];
  require('assert').deepStrictEqual([b.game, b.cat], ['firefox', 'games']);
  console.log('clips: отдельный канал Shinri ok');
}

// только вебхуки: видео, выложенное человеком (без webhookId), на сайт не попадает
{
  const { fromMessages } = require('../clips');
  const att = [{ id: 'v', url: 'u', name: 'Клип 2026-12-16 15-20-11.mp4', content_type: 'video/mp4' }];
  const got = fromMessages([{ id: '1', author: { id: 'user' }, attachments: att }, { id: '2', webhookId: 'h', attachments: [Object.assign({}, att[0], { id: 'w' })] }], {});
  require('assert').deepStrictEqual(got.map(c => c.id), ['w']);
  console.log('clips: только вебхуки ok');
}

// лобби: клип не в матче, но в хабе — подпись «Лобби #N»
{
  const c = require('../clips');
  const t = new Date(2026, 11, 17, 20, 0, 0).getTime(), d = new Date(t), p2 = n => String(n).padStart(2, '0');
  const name = `Shinri Trial ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} 20-00-00.mp4`;
  const msgs = [{ id: '5', webhookId: 'h', createdTimestamp: t + 20e3, attachments: [{ id: 'z', name, url: 'u', contentType: 'video/mp4' }] }];
  const hubs = [{ key: 'Лобби #2', start: t - 30 * 60e3, end: t - 20 * 60e3 }, { key: 'Лобби #4', start: t - 5 * 60e3, end: t + 60e3 }];
  const [x] = c.fromMessages(msgs, { hubs });
  assert.deepStrictEqual([x.hub, x.game, x.cat], ['Лобби #4', 'Shinri Trial', 'shinri']);
  const [y] = c.fromMessages(msgs, { hubs: [] }); assert.strictEqual(y.hub, null);
  console.log('clips hub ok');
}
