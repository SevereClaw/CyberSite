const assert = require('assert');
const { createRoblox, isRoblox } = require('../roblox.js');
const ok = b => ({ ok: true, status: 200, json: async () => b });
let inGame = true; const calls = [];
const fake = async (u, o) => { calls.push(u);
  if (u.includes('usernames/users')) return ok({ data: [{ id: 555, name: 'SevereClaw' }] });
  if (u.includes('presence/users')) return ok({ userPresences: [inGame ? { userPresenceType: 2, lastLocation: 'Grow a Garden', placeId: 126884695634066, rootPlaceId: 126884695634066, universeId: 7436755782, userId: 555 } : { userPresenceType: 1, userId: 555 }] });
  if (u.includes('games.roblox.com/v1/games?')) return ok({ data: [{ id: 7436755782, name: 'Grow a Garden 🍄', rootPlaceId: 126884695634066 }] });
  if (u.includes('games/icons')) return ok({ data: [{ state: 'Completed', imageUrl: 'https://tr.rbxcdn.com/icon.png' }] });
  if (u.includes('multiget/thumbnails')) return ok({ data: [{ thumbnails: [{ state: 'Completed', imageUrl: 'https://tr.rbxcdn.com/thumb.png' }] }] });
  return { ok: false, status: 404 }; };
(async () => {
  const r = createRoblox({ cfg: { roblox: 'SevereClaw' }, fetch: fake });
  assert.ok(await r.poll(true));
  const a = r.enrich({ type: 0, name: 'Roblox', details: null, state: null, art: null });
  assert.strictEqual(a.details, 'Grow a Garden 🍄');
  assert.strictEqual(a.roblox.url, 'https://www.roblox.com/games/126884695634066');
  assert.strictEqual(a.art.background, 'https://tr.rbxcdn.com/thumb.png');
  assert.strictEqual(r.gameName(), 'Grow a Garden 🍄');
  assert.ok(!(await r.poll(true)));                 // ничего не поменялось
  inGame = false; assert.ok(await r.poll(true)); assert.strictEqual(r.gameName(), null);
  assert.ok(isRoblox({ type: 0, name: 'Roblox' }) && !isRoblox({ type: 2, name: 'Roblox' }));
  assert.strictEqual(calls.filter(u => u.includes('usernames')).length, 1);   // ник ищется один раз
  console.log('roblox ok');
})().catch(e => { console.error(e); process.exit(1); });
