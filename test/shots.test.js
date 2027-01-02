// скриншоты из LunaShot: что лежит в папке «На сайт», то и в gist
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { createShots, listShots, fromMessages, shotTime, gameOf, KEEP, PACK, BATCH } = require('../shots');

assert.strictEqual(shotTime('2026-12-25_03-50-11.png'), new Date(2026, 11, 25, 3, 50, 11).getTime());
assert.strictEqual(shotTime('2026-12-25_03-50-11_2.png'), new Date(2026, 11, 25, 3, 50, 11).getTime());
assert.strictEqual(shotTime('кот.png', 5.4), 5);

const gistOf = s => s.siteData().packs[0].gist;
assert.deepStrictEqual(['chrome', 'Discord', '', 'Dota2', 'steam', 'Другое', 'Hades'].map(gameOf), ['', '', '', 'Dota 2', '', '', 'Hades']);

// GitHub понарошку: хранит gist'ы и считает запросы
function github() {
  const g = {}; let n = 0; const calls = []; let fail = null;
  const gh = async (method, url, body) => {
    calls.push(method + ' ' + url); if (fail && fail(method, url, body)) throw new Error('сеть пропала');
    const id = url.split('/')[2], put = files => { for (const [k, v] of Object.entries(files)) if (v === null) delete g[id][k]; else g[id][k] = v.content; };
    if (method === 'POST') { const x = 'g' + ++n; g[x] = Object.fromEntries(Object.entries(body.files).map(([k, v]) => [k, v.content])); return { id: x }; }
    if (!g[id]) throw new Error('GitHub 404: Not Found');
    if (method === 'DELETE') delete g[id]; else put(body.files);
    return {};
  };
  return { gh, g, calls, failWhen: f => { fail = f; } };
}
const render = buf => { const t = buf.toString(); if (t === 'битая') throw new Error('картинка не читается'); return { w: 1920, h: 1080, full: 'full:' + t, thumb: 'thumb:' + t }; };

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-')), dir = path.join(root, 'На сайт');
  const add = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  const hub = github(), store = {}, logs = [];
  const s = createShots({ dir, gh: hub.gh, store, render, about: () => ({ game: 'Shinri Trial' }), log: (...a) => logs.push(a.join(' ')) });

  assert.strictEqual(await s.sync(), false, 'папки нет — и делать нечего');
  assert.strictEqual(s.siteData(), null); assert.strictEqual(hub.calls.length, 0);

  fs.mkdirSync(dir); add('2026-12-25_01-00-00.png', 'раз'); add('2026-12-25_01-00-00.tmp', 'недописанный'); add('заметка.txt', 'нет');
  assert.strictEqual(await s.sync({ paused: true }), false, 'невидимка: новое ждёт');
  assert.strictEqual(await s.sync(), true);
  let d = s.siteData();
  assert.strictEqual(d.list.length, 1); assert.strictEqual(d.list[0].game, 'Shinri Trial');
  assert.ok(!JSON.stringify(d).includes('.png'), 'имена файлов на сайт не уходят');
  const one = d.list[0].id;
  assert.strictEqual(hub.g[d.packs[0].gist][`shot-${one}.txt`], 'full:раз');
  assert.deepStrictEqual(JSON.parse(hub.g[d.packs[0].gist]['shots.json']).m, { [one]: 'thumb:раз' });
  // подпись из captions.json: меняется без запросов к GitHub, в невидимке ждёт
  const sign = o => fs.writeFileSync(path.join(dir, 'captions.json'), typeof o === 'string' ? o : JSON.stringify(o)), n0 = hub.calls.length;
  sign({ '2026-12-25_01-00-00.png': ' Последняя\n улика ' });
  assert.strictEqual(await s.sync({ paused: true }), false); assert.strictEqual(s.siteData().list[0].text, undefined);
  assert.strictEqual(await s.sync(), true); assert.strictEqual(s.siteData().list[0].text, 'Последняя улика'); assert.strictEqual(s.siteData().list[0].game, 'Shinri Trial');
  assert.strictEqual(await s.sync(), false);
  sign({}); assert.strictEqual(await s.sync(), true); assert.ok(!('text' in s.siteData().list[0]));
  sign('{'); assert.strictEqual(await s.sync(), false, 'битый файл подписей снимкам не мешает'); assert.strictEqual(hub.calls.length, n0);
  const calls = hub.calls.length;
  assert.strictEqual(await s.sync(), false); assert.strictEqual(hub.calls.length, calls, 'ничего не поменялось — запросов нет');

  // ещё снимок — тот же gist; битая картинка не мешает и пробуется один раз
  add('2026-12-25_02-00-00.png', 'два'); add('2026-12-25_02-30-00.png', 'битая');
  assert.strictEqual(await s.sync(), true); await s.sync();
  assert.strictEqual(gistOf(s), d.packs[0].gist); assert.deepStrictEqual(s.siteData().list.map(x => x.time), [shotTime('2026-12-25_02-00-00.png'), shotTime('2026-12-25_01-00-00.png')]);
  assert.strictEqual(logs.filter(x => x.includes('битая') || x.includes('02-30-00')).length, 1);

  // удалили файл — новый gist без него, старый стёрт вместе с историей; работает и в невидимке
  fs.unlinkSync(path.join(dir, '2026-12-25_01-00-00.png'));
  assert.strictEqual(await s.sync({ paused: true }), true);
  assert.notStrictEqual(gistOf(s), d.packs[0].gist); assert.ok(!hub.g[d.packs[0].gist]); assert.ok(!JSON.stringify(hub.g).includes('раз'));
  assert.strictEqual(Object.keys(hub.g).length, 1);

  // сеть пропала посреди пересборки: на сайте прежнее, мусор потом убирается
  d = s.siteData(); add('2026-12-25_03-00-00.png', 'три'); await s.sync();
  fs.unlinkSync(path.join(dir, '2026-12-25_02-00-00.png'));
  hub.failWhen(m => m === 'PATCH'); await assert.rejects(s.sync()); assert.strictEqual(gistOf(s), d.packs[0].gist);
  hub.failWhen(null); await s.sync();
  assert.strictEqual(Object.keys(hub.g).length, 1, 'лишних gist не осталось'); assert.strictEqual(s.siteData().list.length, 1);

  // архив: пачками, за проход не больше BATCH; вытесненные убираются без пересборки
  d = s.siteData();
  for (let i = 0; i < KEEP + 2; i++) add(`2026-12-26_00-0${Math.floor(i / 60)}-${String(i % 60).padStart(2, '0')}.png`, 'n' + i);
  await s.sync(); assert.ok(s.siteData().list.length <= BATCH + 1, 'новые — по частям');
  assert.strictEqual(s.siteData().list[0].time, shotTime('2026-12-26_00-01-41.png'), 'сначала самые новые');
  while (await s.sync());
  d = s.siteData(); assert.strictEqual(d.list.length, KEEP); assert.strictEqual(listShots(dir).length, KEEP); assert.ok(d.packs.length >= KEEP / PACK);
  const intact = () => { const d = s.siteData(); let n = 0; assert.strictEqual(Object.keys(hub.g).length, d.packs.length, 'лишних gist нет');
    d.packs.forEach((p, i) => { const mine = d.list.filter(x => x.p === i); n += mine.length; assert.ok(mine.length && mine.length <= PACK);
      assert.deepStrictEqual(Object.keys(hub.g[p.gist]).sort(), ['shots.json', ...mine.map(x => `shot-${x.id}.txt`)].sort());
      assert.deepStrictEqual(Object.keys(JSON.parse(hub.g[p.gist]['shots.json']).m).sort(), mine.map(x => x.id).sort()); });
    assert.strictEqual(n, d.list.length); };
  intact();
  // убрали один — пересобрана только его пачка, место занимает следующий по старшинству
  const victim = d.list[50]; fs.unlinkSync(path.join(dir, fs.readdirSync(dir).find(n => shotTime(n) === victim.time)));
  await s.sync(); let now = s.siteData(); while (await s.sync());
  assert.ok(!hub.g[d.packs[victim.p].gist]); assert.strictEqual(now.packs.filter(p => d.packs.some(q => q.gist === p.gist)).length, d.packs.length - 1);
  assert.strictEqual(s.siteData().list.length, KEEP); intact();

  // пачку удалили на GitHub руками — собирается заново
  d = s.siteData(); const lost = d.packs[d.list[0].p].gist; delete hub.g[lost];
  fs.unlinkSync(path.join(dir, fs.readdirSync(dir).filter(n => /png$/.test(n)).sort().at(-1)));
  add('2026-12-27_00-00-00.png', 'ещё');
  for (let i = 0; i < 20; i++) await s.sync().catch(e => assert.match(e.message, /соберу заново/));
  assert.strictEqual(s.siteData().list.length, KEEP); intact();

  // прежнее хранилище (один gist) подхватывается без перезаливки
  const was = github(), oldDir = path.join(root, 'старое'); fs.mkdirSync(oldDir); fs.writeFileSync(path.join(oldDir, '2026-12-25_01-00-00.png'), 'раз');
  const [o] = listShots(oldDir); was.g.gOld = { 'shots.json': '{}', [`shot-${o.id}.txt`]: 'x' };
  const os1 = { gist: 'gOld', v: 'v1', list: [{ id: o.id, name: o.name, time: o.time }], thumbs: { [o.id]: 't' } };
  const old = createShots({ dir: oldDir, gh: was.gh, store: os1, render });
  assert.deepStrictEqual(old.siteData().packs, [{ gist: 'gOld', v: 'v1' }]); assert.strictEqual(old.siteData().list[0].p, 0);
  assert.strictEqual(await old.sync(), false); assert.strictEqual(was.calls.length, 0);

  // папку убрали совсем — с сайта всё исчезло
  fs.rmSync(dir, { recursive: true });
  assert.strictEqual(await s.sync(), true); assert.strictEqual(s.siteData(), null); assert.strictEqual(Object.keys(hub.g).length, 0);
  fs.rmSync(root, { recursive: true });
  // LunaShot на другом компьютере: снимки приходят через канал Discord
  const pics = { u1: 'раз', u2: 'два' }; let net = true;
  const get = async u => ({ ok: net, status: net ? 200 : 503, arrayBuffer: async () => Buffer.from(pics[u]) });
  const msg = (n, name, extra = {}) => Object.assign({ webhookId: 'w', createdTimestamp: 5, attachments: new Map([[n, { id: n, name, size: 9, url: 'u' + n }]]) }, extra);
  const one1 = msg('1', '2026-12-25_01-00-00.png'), two2 = msg('2', '2026-12-25_02-00-00.png');
  let channel = [two2, one1, msg('3', '2026-12-25_01-00-00.png'), msg('4', 'чужой.png', { webhookId: null }), msg('5', 'клип.mp4')];
  const far = github(), fs2 = {}, none = path.join(os.tmpdir(), 'нет такой папки');
  const f = createShots({ dir: none, gh: far.gh, store: fs2, render, remote: async () => { if (!channel) throw new Error('Discord недоступен'); return fromMessages(channel, get); } });
  net = false; await assert.rejects(f.sync(), /503/); net = true;
  assert.strictEqual(await f.sync(), true, 'после обрыва — ещё раз');
  assert.deepStrictEqual(f.siteData().list.map(x => x.time), [shotTime(two2.attachments.get('2').name), shotTime('2026-12-25_01-00-00.png')]);
  one1.attachments.get('1').description = 'Dota 2'; assert.strictEqual(fromMessages([one1])[0].app, 'Dota 2');
  one1.content = 'Из Discord'; assert.strictEqual(await f.sync(), true); assert.strictEqual(f.siteData().list[1].text, 'Из Discord');
  assert.strictEqual(await f.sync(), false);
  const before = gistOf(f), list = channel; channel = null;
  await assert.rejects(f.sync(), /недоступен/); assert.strictEqual(gistOf(f), before, 'сбой Discord ничего не убирает');
  channel = list.filter(m => m !== two2);
  assert.strictEqual(await f.sync(), true);
  const left = f.siteData(); assert.strictEqual(left.list.length, 1); assert.notStrictEqual(left.packs[0].gist, before);
  assert.strictEqual(far.g[left.packs[0].gist][`shot-${left.list[0].id}.txt`], 'full:раз');
  channel = []; assert.strictEqual(await f.sync(), true); assert.strictEqual(f.siteData(), null);
  console.log('shots ok');
})().catch(e => { console.error(e); process.exit(1); });
