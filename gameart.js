// Обложка игры, которой нет в Steam (Epic, свой лаунчер): её знает Discord — он ведёт список игр, которые умеет узнавать.
'use strict';

const URL = 'https://discord.com/api/v9/applications/detectable';
const HASH = /^(a_)?[\da-f]{32}$/;
const DAY = 24 * 3600_000;

function createDiscordArt({ norm, get = fetch, now = Date.now }) {
  let games = null, at = 0, loading = null;
  // список большой (13 МБ), поэтому держим только номера и картинки и перечитываем не чаще раза в сутки
  async function load() {
    const r = await get(URL, { signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error('Discord ' + r.status);
    const map = new Map();
    for (const g of await r.json()) {
      const pic = g.cover_image_hash || g.icon_hash;
      if (!/^\d{17,20}$/.test(g.id) || !HASH.test(pic || '')) continue;
      for (const n of [g.name, ...(g.aliases || [])]) if (n && (n === g.name || !map.has(norm(n)))) map.set(norm(n), [g.id, pic]);
    }
    games = map; at = now();
  }
  // null — такой игры там нет
  return async name => {
    if (!games || now() - at > DAY) await (loading = loading || load().finally(() => { loading = null; }));
    const hit = games.get(norm(name)); if (!hit) return null;
    const pic = hash => `https://cdn.discordapp.com/app-icons/${hit[0]}/${hash}.png?size=512`;
    // в узкую полоску списка игр значок (часто это логотип) ложится лучше обложки; в общем списке он бывает пуст
    let icon = null;
    try { const r = await get(`https://discord.com/api/v9/applications/${hit[0]}/rpc`, { signal: AbortSignal.timeout(15_000) }); if (r.ok) icon = (await r.json()).icon; } catch (e) {}
    return { appid: 'discord:' + hit[0], hero: null, background: null, header: pic(hit[1]), bar: HASH.test(icon || '') ? pic(icon) : null };
  };
}

module.exports = { createDiscordArt };
