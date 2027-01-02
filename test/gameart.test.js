// обложка из списка игр Discord — для игр, которых нет в Steam
const assert = require('assert'), { createDiscordArt } = require('../gameart');
const h = c => c.repeat(32), id = n => '14622829699001221' + n;
(async () => {
  let t = 0, calls = 0, ok = false;
  const list = [{ id: id(43), name: 'Silver Palace', aliases: [], cover_image_hash: h('b'), icon_hash: null }, { id: id(44), name: 'Без картинки' },
    { id: id(45), name: 'Игра: вторая', aliases: ['Silver Palace', 'Вторая'], icon_hash: h('c') }];
  const art = createDiscordArt({ norm: s => s.toLowerCase().replace(/:/g, ''), now: () => t, get: async u => { if (u.endsWith('/rpc')) return { ok: u.includes(id(43)), json: async () => ({ icon: h('d') }) }; calls++; return { ok, status: 500, json: async () => list }; } });
  await assert.rejects(art('Silver Palace'), /500/); ok = true;
  const [a, b] = await Promise.all([art('silver palace'), art('Вторая')]);
  assert.strictEqual(a.header, `https://cdn.discordapp.com/app-icons/${id(43)}/${h('b')}.png?size=512`); assert.ok(a.bar.includes(h('d')) && b.bar === null);
  assert.ok(b.header.includes(h('c'))); assert.strictEqual(calls, 2, 'список скачан один раз на двоих');
  assert.strictEqual(await art('Без картинки'), null); assert.strictEqual(await art('Silver'), null, 'только точное имя');
  t = 25 * 3600_000; await art('Вторая'); assert.strictEqual(calls, 3);
  console.log('gameart ok');
})().catch(e => { console.error(e); process.exit(1); });
