// Roblox: Discord показывает только «Играет в Roblox», без названия режима.
// Название, картинку и ссылку берём из открытого API Roblox (presence + thumbnails) по твоему аккаунту Roblox.
// Режим виден, только если в Roblox → Настройки → Приватность → «Кто может присоединяться ко мне» стоит «Все»
// (иначе Roblox не сообщает посторонним, где ты играешь).
'use strict';

const UA = { 'User-Agent': 'severeclaw-presence-bot', Accept: 'application/json' };
const isRoblox = a => !!a && a.type === 0 && /^roblox$/i.test(String(a.name || '').trim());

function createRoblox({ cfg, log = () => {}, fetch: f = fetch, now = () => Date.now() }) {
  let userId = null, userKey = '', lastErr = '';
  let current = null;                       // { name, placeId, universeId, url, icon, thumb, since }
  const games = new Map();                  // universeId -> { name, icon, thumb, rootPlaceId }

  async function j(url, body) {
    const r = await f(url, body ? { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) }
                                : { headers: UA, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) { const e = new Error('Roblox ' + r.status); e.status = r.status; throw e; }
    return r.json();
  }
  // в настройках — ник или числовой ID (или ссылка на профиль)
  async function resolveUser() {
    const raw = String(cfg.roblox || '').trim();
    if (!raw) { userId = null; userKey = ''; return null; }
    if (raw === userKey && userId) return userId;
    userKey = raw; userId = null;
    const m = raw.match(/roblox\.com\/users\/(\d+)/i) || raw.match(/^(\d{3,15})$/);
    if (m) userId = +m[1];
    else {
      const r = await j('https://users.roblox.com/v1/usernames/users', { usernames: [raw.replace(/^@/, '')], excludeBannedUsers: false });
      userId = r.data && r.data[0] ? r.data[0].id : null;
      if (!userId) log(`Roblox: не нашёл пользователя «${raw}»`);
    }
    return userId;
  }
  async function gameInfo(universeId, placeId) {
    if (!universeId && placeId) {
      const u = await j(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`).catch(() => null);
      universeId = u && u.universeId;
    }
    if (!universeId) return null;
    if (games.has(universeId)) return games.get(universeId);
    const [g, ic, th] = await Promise.all([
      j(`https://games.roblox.com/v1/games?universeIds=${universeId}`).catch(() => null),
      j(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeId}&size=512x512&format=Png&isCircular=false`).catch(() => null),
      j(`https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${universeId}&countPerUniverse=1&size=768x432&format=Png`).catch(() => null),
    ]);
    const gd = g && g.data && g.data[0];
    const info = {
      universeId, name: gd ? gd.name : null, rootPlaceId: gd ? gd.rootPlaceId : placeId || null,
      icon: ic && ic.data && ic.data[0] && ic.data[0].state === 'Completed' ? ic.data[0].imageUrl : null,
      thumb: th && th.data && th.data[0] && th.data[0].thumbnails && th.data[0].thumbnails[0] && th.data[0].thumbnails[0].state === 'Completed' ? th.data[0].thumbnails[0].imageUrl : null,
    };
    games.set(universeId, info);
    return info;
  }

  // зовётся, пока в статусе Discord есть «Roblox» (и раз в минуту, пока он запущен)
  async function poll(running) {
    if (!running) { current = null; return false; }
    try {
      const id = await resolveUser();
      if (!id) return false;
      const r = await j('https://presence.roblox.com/v1/presence/users', { userIds: [id] });
      const p = r.userPresences && r.userPresences[0];
      const was = current ? current.universeId + '|' + current.name : '';
      if (p && p.userPresenceType === 2 && (p.universeId || p.placeId || p.rootPlaceId || p.lastLocation)) {
        const g = await gameInfo(p.universeId, p.rootPlaceId || p.placeId).catch(() => null);
        const name = (g && g.name) || p.lastLocation || null;
        const placeId = (g && g.rootPlaceId) || p.rootPlaceId || p.placeId || null;
        current = { name, universeId: (g && g.universeId) || p.universeId || null, placeId,
          url: placeId ? `https://www.roblox.com/games/${placeId}` : null,
          icon: g && g.icon, thumb: g && g.thumb, since: current && current.name === name ? current.since : now() };
      } else current = null;
      if (lastErr) { lastErr = ''; }
      const is = current ? current.universeId + '|' + current.name : '';
      if (is !== was) log(current ? `Roblox: играешь в «${current.name || '?'}»` : 'Roblox: режим не виден (не в игре или приватность Roblox скрывает его)');
      return is !== was;
    } catch (e) {
      if (e.message !== lastErr) { lastErr = e.message; log('Roblox: не смог спросить —', e.message); }
      return false;
    }
  }

  // дополняет активность «Roblox» из Discord: название режима, картинка, ссылка
  function enrich(a) {
    if (!isRoblox(a) || !current || !current.name) return a;
    return Object.assign(a, {
      details: a.details || current.name,
      roblox: { name: current.name, url: current.url, icon: current.icon, thumb: current.thumb, since: current.since },
      art: current.thumb || current.icon ? { appid: 'roblox:' + (current.universeId || current.name), hero: null, background: current.thumb || current.icon, header: current.thumb || current.icon } : a.art,
    });
  }
  const gameName = () => (current && current.name ? current.name : null);
  const art = () => (current ? current.thumb || current.icon : null);
  return { poll, enrich, gameName, art, current: () => current };
}

module.exports = { createRoblox, isRoblox };
