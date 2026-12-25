// скриншоты из LunaShot: что лежит в папке «На сайт», то и в gist
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { createShots, listShots, shotTime, KEEP } = require('../shots');

assert.strictEqual(shotTime('2026-12-25_03-50-11.png'), new Date(2026, 11, 25, 3, 50, 11).getTime());
assert.strictEqual(shotTime('2026-12-25_03-50-11_2.png'), new Date(2026, 11, 25, 3, 50, 11).getTime());
assert.strictEqual(shotTime('кот.png', 5.4), 5);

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
  assert.strictEqual(hub.g[d.gist][`shot-${one}.txt`], 'full:раз');
  assert.deepStrictEqual(JSON.parse(hub.g[d.gist]['shots.json']).m, { [one]: 'thumb:раз' });
  const calls = hub.calls.length;
  assert.strictEqual(await s.sync(), false); assert.strictEqual(hub.calls.length, calls, 'ничего не поменялось — запросов нет');

  // ещё снимок — тот же gist; битая картинка не мешает и пробуется один раз
  add('2026-12-25_02-00-00.png', 'два'); add('2026-12-25_02-30-00.png', 'битая');
  assert.strictEqual(await s.sync(), true); await s.sync();
  assert.strictEqual(s.siteData().gist, d.gist); assert.deepStrictEqual(s.siteData().list.map(x => x.time), [shotTime('2026-12-25_02-00-00.png'), shotTime('2026-12-25_01-00-00.png')]);
  assert.strictEqual(logs.filter(x => x.includes('битая') || x.includes('02-30-00')).length, 1);

  // удалили файл — новый gist без него, старый стёрт вместе с историей; работает и в невидимке
  fs.unlinkSync(path.join(dir, '2026-12-25_01-00-00.png'));
  assert.strictEqual(await s.sync({ paused: true }), true);
  assert.notStrictEqual(s.siteData().gist, d.gist); assert.ok(!hub.g[d.gist]); assert.ok(!JSON.stringify(hub.g).includes('раз'));
  assert.strictEqual(Object.keys(hub.g).length, 1);

  // сеть пропала посреди пересборки: на сайте прежнее, мусор потом убирается
  d = s.siteData(); add('2026-12-25_03-00-00.png', 'три'); await s.sync();
  fs.unlinkSync(path.join(dir, '2026-12-25_02-00-00.png'));
  hub.failWhen(m => m === 'PATCH'); await assert.rejects(s.sync()); assert.strictEqual(s.siteData().gist, d.gist);
  hub.failWhen(null); await s.sync();
  assert.strictEqual(Object.keys(hub.g).length, 1, 'лишних gist не осталось'); assert.strictEqual(s.siteData().list.length, 1);

  // больше KEEP: старые вытесняются без пересборки
  d = s.siteData();
  for (let i = 0; i < KEEP + 2; i++) add(`2026-12-26_00-00-${String(i).padStart(2, '0')}.png`, 'n' + i);
  await s.sync();
  assert.strictEqual(s.siteData().gist, d.gist); assert.strictEqual(s.siteData().list.length, KEEP); assert.strictEqual(listShots(dir).length, KEEP);
  assert.strictEqual(Object.keys(hub.g[d.gist]).length, KEEP + 1, 'картинка вытесненного снимка убрана');

  // gist удалили на GitHub руками — собирается заново
  delete hub.g[d.gist]; add('2026-12-27_00-00-00.png', 'ещё');
  await assert.rejects(s.sync(), /соберу заново/); assert.strictEqual(await s.sync(), true); assert.strictEqual(s.siteData().list.length, KEEP);

  // папку убрали совсем — с сайта всё исчезло
  fs.rmSync(dir, { recursive: true });
  assert.strictEqual(await s.sync(), true); assert.strictEqual(s.siteData(), null); assert.strictEqual(Object.keys(hub.g).length, 0);
  fs.rmSync(root, { recursive: true });
  console.log('shots ok');
})().catch(e => { console.error(e); process.exit(1); });
