const assert = require('assert');
const { scene, html } = require('../og.js');
const shinri = require('../shinri.js');
const A = (d, s, img) => ({ type: 0, name: 'Shinri Tracker', application_id: '1580218962858483734', details: d, state: s, assets: img ? { large_image: 'mp:external/x/https/shinrireviews.com/rpc/avatar/' + img + '.png' } : null });
let sc = scene({ shinri, user: { discord_status: 'online', activities: [A('Классный суд · раунд 2', 'Нагито Комаэда · UID 1', 'character2_2')] }, act: {} });
assert.strictEqual(sc.key, 'shinri|Нагито Комаэда'); assert.strictEqual(sc.line, 'за Нагито Комаэда'); assert.strictEqual(sc.sub, 'Классный суд · раунд 2');
assert.strictEqual(sc.img, 'https://severeclaw.github.io/art/chars/character2_2.jpg');
// стадия сменилась — ключ тот же, новой картинки не нужно
assert.strictEqual(scene({ shinri, user: { discord_status: 'online', activities: [A('Голосование · раунд 3', 'Нагито Комаэда · UID 1', 'character2_2')] }, act: {} }).key, sc.key);
sc = scene({ shinri, user: { discord_status: 'online', activities: [{ type: 0, name: 'Roblox', roblox: { name: 'Grow a Garden', icon: 'x.png' }, art: { background: 'b.png' } }] }, act: {} });
assert.deepStrictEqual([sc.key, sc.title, sc.line], ['game|Grow a Garden', 'Grow a Garden', 'Roblox']);
sc = scene({ shinri, user: { discord_status: 'offline', activities: [] }, act: { shinri: { matches: [{ start: Date.now() - 3e6, end: Date.now() - 2e6, char: 'Кокичи Ома', charId: 'character3_2', round: 3 }] } } });
assert.ok(sc.key.startsWith('last|')); assert.strictEqual(sc.sub, 'дошёл до 3 раунда');
assert.strictEqual(scene({ shinri, user: { discord_status: 'online', activities: [] }, act: {} }).key, 'idle');
assert.ok(html(sc).includes('Кокичи Ома'));
assert.ok(!html({ key: 'x', label: '<b>', title: '"><script>', line: '', sub: '', img: null, bg: null, acc: '#fff' }).includes('<script>'));
console.log('og ok');
// превью последнего матча: кого убил (по хронике)
{
  const t0 = Date.now() - 3e6;
  const sc2 = scene({ shinri, user: { discord_status: 'offline', activities: [] }, act: { shinri: { matches: [{ start: t0, end: t0 + 1e6, char: 'Бьякуя Тогами', round: 4 }] },
    shinriKills: { summary: { recent: [{ at: t0 + 60e3, char: 'Бьякуя Тогами', kills: ['AxeSay', 'kanatan'] }] } } } });
  assert.strictEqual(sc2.sub, 'дошёл до 4 раунда · убил AxeSay, kanatan');
  assert.strictEqual(sc2.img, 'https://severeclaw.github.io/art/chars/character1_2.jpg');
  console.log('og: убийства в превью ok');
}
