// CyberSite: логика бота. Следит за статусами Discord у тебя и друзей,
// принимает гостей с сайта и выкладывает всё в публичный gist,
// откуда это читает severeclaw.github.io.

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Client, GatewayIntentBits, Events, ChannelType, PermissionFlagsBits, EmbedBuilder, AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { createDiscordArt } = require('./gameart');
const { createReacts } = require('./reacts');
const { createGuard, cleanLine, cleanText, fingerprint } = require('./guard');
const shinri = require('./shinri');
const { createRoblox, isRoblox } = require('./roblox');
const { createOg, renderHtml } = require('./og');
const visitcard = require('./visitcard');
const clipsLib = require('./clips');
const shotsLib = require('./shots');
const animeLib = require('./anime');
const watching = require('./watching');
const nowPlaying = require('./nowplaying');
const extras = require('./extras');
const visits = require('./visits');

const clean = v => String(v || '').trim().replace(/^["'`]+|["'`]+$/g, '').replace(/^Bot\s+/i, '').replace(/\s+/g, '');

// Чистит настройки и возвращает текст ошибки или null.
function checkConfig(cfg) {
  cfg.discordToken = clean(cfg.discordToken);
  cfg.githubToken = clean(cfg.githubToken);
  cfg.guildId = clean(cfg.guildId);
  if (!cfg.discordToken) return 'Не указан токен бота Discord.';
  if (!cfg.githubToken) return 'Не указан токен GitHub.';
  if (!cfg.guildId) return 'Не указан ID сервера.';
  const t = cfg.discordToken;
  const hint = 'Нужен токен со вкладки Bot (Reset Token), а не Application ID, Public Key или Client Secret.';
  if (/^\d{17,20}$/.test(t)) return 'В поле токена стоит ID (только цифры). ' + hint;
  if (/^[a-f0-9]{64}$/i.test(t)) return 'В поле токена стоит Public Key. ' + hint;
  if (t.split('.').length !== 3) return 'Это не похоже на токен бота: у токена три части через точку. ' + hint;
  if (!/^\d{17,20}$/.test(cfg.guildId)) return 'ID сервера — это число из 17–20 цифр (ПКМ по серверу → Копировать ID сервера).';
  return null;
}

function createBot({ cfg, dataDir, saveCfg: persist, log, emit = () => {}, restart = () => {} }) {
  let stopped = false, hbTimer = null, ntfyAbort = null, guardTimer = null;
  const saveCfg = () => persist(cfg);

  const friendList = () => (cfg.friends || []).map(f => typeof f === 'string' ? { id: f, name: '' } : f).filter(f => f && /^\d{17,20}$/.test(String(f.id)));
  const IDS = [cfg.ownerId, ...friendList().map(f => String(f.id))].filter(Boolean);
  const hide = () => cfg.hide || {};
  const ignored = () => new Set((cfg.ignoreGames || []).map(n => String(n).trim().toLowerCase()).filter(Boolean));
  const isIgnored = a => a.type === 0 && ignored().has(String(a.name).toLowerCase());
  // Карточка VPN из Music → Discord — не игра, какой бы вид ей ни дал Discord («Играет» или «Соревнуется»).
  const isVpn = a => !!a && /^nekoboxp3r$/i.test(String(a.name || '').trim());
  // Что из твоего статуса можно показывать на сайте (переключатели «не показывать»).
  function privacy(u) {
    if (!u) return u;
    const h = hide();
    if (h.all) return Object.assign({}, u, { discord_status: 'offline', activities: [] });
    return Object.assign({}, u, { activities: u.activities.filter(a => !isIgnored(a) && !(h.games && (a.type === 0 || a.type === 5) && !isVpn(a)) && !(h.music && a.type === 2)) });
  }
  const FILE = 'presence.json';
  const VFILE = 'visitors.json';
  const MIN_GAP = 30_000;      // не чаще раза в 30 секунд
  const HEARTBEAT = 240_000;   // раз в 4 минуты, даже если ничего не поменялось
  // Защита лимитов GitHub: после ошибки пауза растёт (30 с, 1 мин, 2 мин… до 10 мин),
  // при «rate limit» ждём до времени сброса, которое сообщает GitHub.
  let nextAllowed = 0, errStreak = 0, rate = null, limitHits = 0;
  const hhmm = t => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildPresences, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessages],
  });

  const ms = d => (d ? new Date(d).getTime() : undefined);

  // ---------- арт игры из Steam ----------
  // Discord знает только название игры, поэтому ищем её в магазине Steam
  // и берём оттуда фон страницы, баннер библиотеки и шапку.
  const artCache = new Map();          // имя игры -> арт или null (не нашли)
  const norm = s => String(s).toLowerCase().replace(/[™®©:'’!?.,\-–—]/g, ' ').replace(/\s+/g, ' ').trim();
  async function steam(url) {
    const r = await fetch(url, { headers: { 'User-Agent': 'severeclaw-presence-bot' }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error('Steam ' + r.status);
    return r.json();
  }
  const discordArt = createDiscordArt({ norm });
  async function lookupArt(name) {
    if (artCache.has(name)) return;
    artCache.set(name, null);
    const manual = cfg.gameArt && cfg.gameArt[name];
    if (manual) { artCache.set(name, { background: manual }); schedule(); return; }
    try {
      const s = await steam(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(name)}&l=english&cc=US`);
      const items = s.items || [];
      const q = norm(name);
      const hit = items.find(i => norm(i.name) === q)
        || items.find(i => norm(i.name).startsWith(q) || q.startsWith(norm(i.name)));
      if (!hit) {
        const art = await discordArt(name);
        if (!art) { log(`Арт: «${name}» не нашёл ни в Steam, ни в Discord (можно задать вручную в gameArt)`); return; }
        artCache.set(name, art); log(`Арт: «${name}» → обложка из Discord`); schedule();
        return;
      }
      const d = await steam(`https://store.steampowered.com/api/appdetails?appids=${hit.id}&l=english`);
      const data = d[hit.id] && d[hit.id].success ? d[hit.id].data : {};
      artCache.set(name, {
        appid: hit.id,
        hero: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${hit.id}/library_hero.jpg`,
        background: data.background_raw || data.background || null,
        header: data.header_image || null,
      });
      log(`Арт: «${name}» → Steam ${hit.id} (${hit.name})`);
      schedule();
    } catch (e) {
      artCache.delete(name);           // попробуем ещё раз при следующем обновлении
      log(`Арт: не смог узнать обложку «${name}»:`, e.message);
    }
  }

  const KIND_RU = { 0: 'Играет', 1: 'Стримит', 2: 'Слушает', 3: 'Смотрит', 4: 'Статус', 5: 'Соревнуется' };
  let lastOwnerLine = '';
  function logOwner(users) {
    const u = users[cfg.ownerId];
    let line;
    if (!u) line = 'тебя нет на сервере — статус не виден';
    else if (!u.activities.length) line = `${u.discord_status}, Discord не передаёт ни одной активности`;
    else line = u.discord_status + ' | ' + u.activities.map(a => `${isVpn(a) ? 'VPN' : KIND_RU[a.type] || a.type}: ${a.type === 4 ? a.state : a.name}${a.source === 'steam' ? ' (из Steam)' : ''}`).join(' | ');
    if (line !== lastOwnerLine) { lastOwnerLine = line; log('Ты сейчас:', line); emit('owner', { line, user: u || null }); }
  }

  // Плееры в режиме «текст песни строчками» кладут в статус текущую строку с ♪ —
  // это не название трека, и на сайт такие строки не попадают.
  const isLyric = t => typeof t === 'string' && /^\s*[♪♫🎵🎶]/.test(t);

  function snapshotUser(member) {
    const u = member.user;
    const p = member.presence;
    return {
      discord_user: { id: u.id, username: u.username, global_name: u.globalName || null, avatar: u.avatar || null },
      discord_status: p ? p.status : 'offline',
      // VPN — в конец списка: первой на сайте идёт настоящая игра
      activities: (p ? [...p.activities].sort((x, y) => isVpn(x) - isVpn(y)) : []).map(a => ({
        type: a.type,
        name: a.name,
        vpn: isVpn(a) || undefined,
        details: isLyric(a.details) ? null : (a.details || null),
        state: isLyric(a.state) ? null : (a.state || null),
        application_id: a.applicationId || null,
        timestamps: a.timestamps ? { start: ms(a.timestamps.start), end: ms(a.timestamps.end) } : null,
        assets: a.assets ? { large_image: a.assets.largeImage || null, large_text: a.assets.largeText || null,
                             small_image: a.assets.smallImage || null, small_text: a.assets.smallText || null } : null,
        lyric_mode: (isLyric(a.details) || isLyric(a.state)) || undefined,
        art: a.type === 0 && !isVpn(a) ? (lookupArt(a.name), artCache.get(a.name) || null) : undefined,
      // свой статус: если играет MP3 Плеер — название, исполнитель и альбом из его nowplaying.json
      })).map(a => u.id === cfg.ownerId ? nowPlaying.patchActivity(nowPlaying.fromLyricState(a), nowPlaying.readNowPlaying()) : a),
    };
  }

  let guild = null;
  function buildUsers() {
    const users = {};
    if (!guild) return users;
    for (const id of IDS) {
      const m = guild.members.cache.get(id);
      if (m) users[id] = snapshotUser(m);
    }
    return users;
  }

  async function gh(method, url, body) {
    // Без таймаута повисший запрос (сон ноутбука, смена VPN) навсегда блокировал очередь записей.
    const r = await fetch('https://api.github.com' + url, {
      signal: AbortSignal.timeout(20_000),
      method,
      headers: {
        Authorization: `Bearer ${cfg.githubToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'severeclaw-presence-bot',
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const rem = r.headers.get('x-ratelimit-remaining');
    if (rem !== null) rate = { remaining: +rem, limit: +r.headers.get('x-ratelimit-limit'), reset: +r.headers.get('x-ratelimit-reset') * 1000 };
    if (!r.ok) {
      const text = (await r.text()).slice(0, 200);
      const err = new Error(`GitHub ${r.status}: ${text}`);
      if ((r.status === 403 || r.status === 429) && /rate limit/i.test(text)) {
        const after = +r.headers.get('retry-after');
        const hourly = !!(rate && rate.remaining === 0 && rate.reset);
        limitHits++;
        // GitHub назвал срок — ждём его; кончился часовой запас — до его сброса;
        // иначе («слишком часто») — 2, 4, 8, 15 минут, а не сразу четверть часа.
        err.rateLimitUntil = after ? Date.now() + after * 1000 : hourly ? rate.reset + 5000
          : Date.now() + Math.min(2 * 60_000 * 2 ** (limitHits - 1), 15 * 60_000);
        err.rateLimitWhy = hourly
          ? `кончился часовой запас запросов этого токена GitHub (${rate.limit} в час; его тратят все программы с этим токеном)`
          : 'GitHub решил, что запросы идут слишком часто' + (after ? ` (просит подождать ${Math.ceil(after / 60)} мин)` : '');
      }
      throw err;
    }
    limitHits = 0;
    return r.status === 204 ? null : r.json();
  }

  async function ensureGist(files) {
    if (cfg.gistId) return;
    const g = await gh('POST', '/gists', {
      description: 'SevereClaw: статус и гости для severeclaw.github.io',
      public: true,
      files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, { content: v }])),
    });
    cfg.gistId = g.id;
    saveCfg();
    log('Создал gist', g.html_url);
  }

  // ---------- музыка и игры ----------
  // Roblox: название режима вместо просто «Roblox» (по нику Roblox из настроек)
  const rbx = createRoblox({ cfg, log });
  let rbxRunning = false, rbxPolledAt = 0;
  function pollRoblox(running) {
    if (running === rbxRunning && Date.now() - rbxPolledAt < 55_000) return;
    rbxRunning = running; rbxPolledAt = Date.now();
    rbx.poll(running && !!cfg.roblox).then(ch => { if (ch) { lastUsersJson = ''; schedule(); } });
  }
  const AFILE = 'activity.json';
  const ACT_PATH = path.join(dataDir, 'activity-data.json');
  let act = { music: { day: '', tracks: [] }, games: { days: {}, art: {} }, lastTick: 0 };
  try { act = Object.assign(act, JSON.parse(fs.readFileSync(ACT_PATH, 'utf8'))); } catch (e) {}
  extras.dropTools(act.games, act.year);                                // MidnightClips — не игра: чистим и то, что уже насчитано
  act.year = extras.seedYear(act.year, act.games && act.games.days);   // карта активности за год
  let actDirty = true, lastTrackKey = '', tickN = 0, lastGamesKey = '';
  const saveAct = () => { try { fs.writeFileSync(ACT_PATH, JSON.stringify(act)); } catch (e) {} };
  // Видео, открытые в плеере (клипы Medal, записи экрана), — не музыка
  const VIDEO_RE = /\.(mp4|m4v|mkv|webm|mov|avi|wmv|flv|ts|3gp)\b|^medal\s*tv|^(clip|replay|recording|запись)[\s_-]*\d/i;
  const isVideoFile = (...ts) => ts.some(t => typeof t === 'string' && VIDEO_RE.test(t.trim()));
  if (act.music && Array.isArray(act.music.tracks)) act.music.tracks = act.music.tracks.filter(t => t && t.title && !/^\s*[♪♫🎵🎶]/.test(t.title) && !isVideoFile(t.title, t.artist));
  // Shinri Trial: матчи и персонажи (статус ставит Shinri Tracker)
  act.shinri = act.shinri || {};
  const shTracker = shinri.createTracker(act.shinri, { log });
  function trackShinri(u) {
    const a = u && !hide().all && !hide().games ? u.activities.find(shinri.isShinri) : null;
    const uidWas = act.shinri.uid, nWas = (act.shinri.matches || []).length && act.shinri.matches[0].start;
    if (shTracker.tick(a || null)) { actDirty = true; saveAct(); schedule(); }
    if ((act.shinri.matches || []).length && act.shinri.matches[0].start !== nWas) { setTimeout(fetchShinriKills, 5 * 60_000); setTimeout(fetchShinriKills, 20 * 60_000); }
    if (act.shinri.uid && act.shinri.uid !== uidWas && !cfg.shinriUid) setTimeout(fetchShinriProfile, 5_000);
    // сижу в лобби — освежить список лобби (адрес для «Зайти» и сколько там людей)
    if (act.shinri.hubCur && (!act.shinriServers || Date.now() - act.shinriServers.checked > 3 * 60_000)) fetchShinriServers();
    // «Я в лобби — заходите»: пока сижу в лобби (и пока ищу игру из него) — сообщение в канале; ушёл в матч или вышел — оно гаснет
    const sh = a ? shinri.parse(a) : null, was = act.lobbyMsg && act.lobbyMsg.key;
    const want = act.shinri.hubCur ? act.shinri.hubCur.key : (sh && sh.phase === 'queue' && was) ? was : null;
    if (want !== (was || null)) lobbyAnnounce(want, sh && sh.phase === 'match' ? 'ушёл в матч' : 'вышел из лобби');
  }
  // ---------- «Я в лобби — заходите» (канал из настроек) ----------
  const lobbyChannelId = () => {
    const v = String(cfg.lobbyChannel || '').trim();
    const m = v.match(/channels\/(?:\d{17,20}|@me)\/(\d{17,20})/) || v.match(/(\d{17,20})/);
    return m ? m[1] : null;
  };
  let lobbyQueue = Promise.resolve(), lobbyNote = '';
  // История лобби из сообщений канала «Я в лобби»: так и у клипов, снятых до записи истории, видно лобби
  async function backfillHubs() {
    const chId = lobbyChannelId(); if (!chId || !client.isReady()) return;
    try {
      const ch = await client.channels.fetch(chId); const items = []; let before;
      for (let i = 0; i < 5; i++) {
        const page = await ch.messages.fetch(Object.assign({ limit: 100 }, before ? { before } : {}));
        if (!page.size) break;
        for (const m of page.values()) if (m.author && m.author.id === client.user.id) { const h = shinri.hubFromLobbyMsg(m); if (h && !h.live) items.push(h); }
        before = page.last().id; if (page.size < 100) break;
      }
      const r = shinri.mergeHubLog(act.shinri.hubLog, items);
      if (r.added) { act.shinri.hubLog = r.log; saveAct(); log(`Лобби: восстановил из канала ${r.added} визит(ов) — для подписи старых клипов`); setTimeout(fetchClips, 2_000); }
    } catch (e) { log('Лобби: не смог прочитать историю канала —', e.message); }
  }
  function lobbyAnnounce(key, why) { lobbyQueue = lobbyQueue.then(() => lobbyPost(key, why)).catch(() => {}); }
  async function lobbyPost(key, why) {
    const chId = lobbyChannelId();
    if (!chId || !client.isReady()) { if (!key) act.lobbyMsg = null; return; }
    try {
      const ch = await client.channels.fetch(chId);
      const prev = act.lobbyMsg;
      if (prev && prev.key !== key) {                        // старое сообщение гасим: без кнопки, с пометкой
        const m = await ch.messages.fetch(prev.id).catch(() => null);
        if (m) await m.edit({ embeds: [new EmbedBuilder().setColor(0x3a4150).setDescription(`~~Сидел в **${prev.key}**~~ · ${key ? 'перешёл в ' + key : why}`)], components: [] }).catch(() => {});
        act.lobbyMsg = null; saveAct();
      }
      if (!key || (act.lobbyMsg && act.lobbyMsg.key === key)) return;
      const srv = ((act.shinriServers && act.shinriServers.list) || []).find(x => x.name === key);
      const owner = client.users.cache.get(cfg.ownerId);
      const name = (owner && (owner.globalName || owner.username)) || 'SevereClaw';
      const site = (cfg.siteUrl || 'https://severeclaw.github.io/').replace(/\/?$/, '/');
      const emb = new EmbedBuilder().setColor(0xf0c040).setTitle(`${name} в ${key} — заходите!`)
        .setDescription(['Shinri Trial', srv && srv.max ? `${srv.players}/${srv.max} в лобби` : ''].filter(Boolean).join(' · '))
        .setTimestamp(new Date());
      if (owner) emb.setThumbnail(owner.displayAvatarURL({ size: 128 }));
      const row = new ActionRowBuilder();
      // Discord пускает в кнопки только http(s) — поэтому через сайт: он сам откроет steam://connect/…
      if (srv) row.addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('▶ Зайти (Steam)').setURL(site + '?join=' + encodeURIComponent(srv.addr)));
      row.addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Сайт').setURL(site));
      const msg = await ch.send({ embeds: [emb], components: [row] });
      act.lobbyMsg = { id: msg.id, key, at: Date.now() }; saveAct(); lobbyNote = '';
      log('Лобби: написал в канал —', key);
    } catch (e) {
      const note = /Missing Access|Missing Permissions|Unknown Channel/i.test(e.message) ? 'бот не может писать в канал для «Я в лобби» — дай ему право отправлять сообщения' : e.message;
      if (note !== lobbyNote) { lobbyNote = note; log('Лобби:', note); }
    }
  }
  function coverOf(a) {
    const img = a.assets && a.assets.large_image;
    if (!img) return null;
    if (img.startsWith('mp:')) return 'https://media.discordapp.net/' + img.slice(3);
    if (img.startsWith('spotify:')) return 'https://i.scdn.co/image/' + img.slice(8);
    return a.application_id ? `https://cdn.discordapp.com/app-assets/${a.application_id}/${img}.png` : null;
  }
  function trackMusic(u) {
    const d = new Date().toLocaleDateString('sv-SE');
    if (act.music.day !== d) { act.music = { day: d, tracks: [] }; actDirty = true; }
    const a = u && u.activities.find(x => x.type === 2 && x.details && !isVideoFile(x.details, x.state));   // без названия (строка 1 — текст песни) и видео не записываем
    if (!a) { lastTrackKey = ''; return; }
    // пауза — тот же трек: метку «⏸ На паузе ·» в ключ и в историю не берём
    const unpause = t => typeof t === 'string' ? (t.replace(/^\s*(⏸\uFE0F?\s*)?(на паузе|paused|пауза)\s*[•·:|—-]?\s*/i, '').replace(/^\s*⏸\uFE0F?\s*/, '').trim() || null) : t;
    const title = unpause(a.details) || a.details, artist = unpause(a.state);
    const key = [a.name, title, artist].join('|');
    if (key === lastTrackKey) {
      // обложка из файла появляется не сразу (Music → Discord сначала её загружает) — дописываем
      const top = act.music.tracks[0], c = coverOf(a);
      if (top && top.key === key && c && top.cover !== c) { top.cover = c; actDirty = true; saveAct(); schedule(); }
      return;
    }
    lastTrackKey = key;
    const last = act.music.tracks[0];
    if (last && last.key === key && Date.now() - last.time < 15 * 60_000) return;   // тот же трек после перезапуска
    const t = a.timestamps;
    if (last && last.title === title && (last.artist || null) === (artist || null)) return;   // и после паузы — не новый
    act.music.tracks.unshift({ key, title, artist: artist || null, app: a.name,
      cover: coverOf(a), time: Date.now(), dur: t && t.start && t.end ? t.end - t.start : null });
    act.music.tracks.length = Math.min(act.music.tracks.length, 10);
    actDirty = true; saveAct(); schedule();
  }
  // Картинки для всех игр недели: если игра шла, пока Steam был недоступен (429), арт не нашёлся —
  // спрашиваем ещё раз уже после игры, не чаще раза в 30 минут на игру.
  const artTried = new Map();
  function fillArt(now) {
    const week = new Date(now - 7 * 864e5).toLocaleDateString('sv-SE');
    const names = new Set();
    for (const [d, day] of Object.entries(act.games.days)) if (d >= week) Object.keys(day).forEach(g => names.add(g));
    for (const g of names) {
      if (act.games.art[g] || /^(shinri\s*(tracker|trial)|roblox)$/i.test(g) || (act.games.roblox || []).includes(g)) continue;
      const a = artCache.get(g);
      if (a && a.header) { act.games.art[g] = a.bar || a.header; actDirty = true; continue; }
      const t = artTried.get(g) || { at: 0, n: 0 };
      if (t.n >= 4 || now - t.at < 30 * 60_000) continue;                    // не больше 4 попыток на игру за запуск
      artTried.set(g, { at: now, n: t.n + 1 }); artCache.delete(g); lookupArt(g);
    }
  }
  let gamesNow = [];                       // во что играю прямо сейчас
  function gameTick() {
    const now = Date.now();
    const delta = act.lastTick ? Math.min(now - act.lastTick, 120_000) : 0;
    act.lastTick = now;
    const m = guild && guild.members.cache.get(cfg.ownerId);
    const games = (hide().all || hide().games) ? [] : (m && m.presence ? m.presence.activities : []).filter(a => a.type === 0 && !isIgnored(a) && !isVpn(a) && !extras.isTool(a.name)).map(a => a.name);
    { const sa = steamActivity(); if (sa && !games.some(g => g.toLowerCase() === sa.name.toLowerCase())) games.unshift(sa.name); }
    { const running = games.some(g => /^roblox$/i.test(g)); pollRoblox(running);
      const rn = rbx.gameName();
      if (running && rn) { const i = games.findIndex(g => /^roblox$/i.test(g)); games[i] = rn; if (rbx.art()) act.games.art[rn] = rbx.art();
        act.games.roblox = [...new Set([rn, ...(act.games.roblox || [])])].slice(0, 40); } }
    // Shinri Trial — режим Garry's Mod: когда трекер ставит свой статус, это одна игра, а не две
    if (games.some(g => /shinri/i.test(g))) { for (let i = games.length - 1; i >= 0; i--) if (/garry'?s\s*mod|^gmod$/i.test(games[i])) games.splice(i, 1); }
    gamesNow = games;
    const d = new Date().toLocaleDateString('sv-SE');
    if (games.length && delta) {
      extras.bumpYear(act.year, d, delta / 60_000);   // за год — минуты «в игре», без суммы параллельных игр
      const day = act.games.days[d] = act.games.days[d] || {};
      for (const g of games) {
        day[g] = Math.round(((day[g] || 0) + delta / 60_000) * 10) / 10;
        const art = artCache.get(g);
        if (art && art.header) act.games.art[g] = art.bar || art.header;
      }
    }
    const old = new Date(now - 14 * 864e5).toLocaleDateString('sv-SE');
    for (const k of Object.keys(act.games.days)) if (k < old) delete act.games.days[k];
    fillArt(now);
    try { trackShinri(m ? privacy(snapshotUser(m)) : null); } catch (e) { log('Shinri:', e.message); }
    saveAct();
    const gk = games.join('|');
    if (gk !== lastGamesKey || (games.length && ++tickN % 5 === 0)) { lastGamesKey = gk; actDirty = true; schedule(); }
  }
  function activityFile() {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 864e5).toLocaleDateString('sv-SE');
      days.push({ date: d, games: act.games.days[d] || {} });
    }
    const used = new Set(days.flatMap(x => Object.keys(x.games)));
    const art = Object.fromEntries(Object.entries(act.games.art).filter(([k]) => used.has(k)));
    const rbxNames = (act.games.roblox || []).filter(n => used.has(n));
    return JSON.stringify({ updated: Date.now(), music: { day: act.music.day, tracks: act.music.tracks.map(({ key, ...t }) => t) }, games: { days, art, roblox: rbxNames }, shinri: Object.assign(shTracker.siteData(), { profile: act.shinriProfile || null, servers: act.shinriServers || null, kills: (act.shinriKills && act.shinriKills.summary) || null }), clips: act.clips || null, shots: cfg.shots === false ? null : shots.siteData(), youtube: act.youtube || null, anime: act.anime || null, telegram: act.telegram || null, tgMediaV: tgMedia.v || null, steam: act.steam || null, commits: act.commits || null, achievements: hide().games ? null : (act.steamAchSum || null), programs: act.programs || null, running: hide().all ? [] : running, year: act.year || null });
  }
  let gameTimer = null;

  // ---------- голосовой канал ----------
  // На сайт попадают только ты и друзья из списка; остальные — числом, без ников.
  let voiceSince = 0, voiceChan = null;
  function voiceInfo() {
    const m = guild && guild.members.cache.get(cfg.ownerId);
    const ch = m && m.voice && m.voice.channel;
    if (!ch) { voiceChan = null; voiceSince = 0; return null; }
    if (voiceChan !== ch.id) { voiceChan = ch.id; voiceSince = Date.now(); }
    if (hide().all) return null;
    const known = new Set(IDS);
    const names = Object.fromEntries(friendList().map(f => [String(f.id), f.name]));
    const all = [...ch.members.values()];
    const people = all.filter(x => known.has(x.id)).map(x => ({
      id: x.id, name: names[x.id] || x.user.globalName || x.user.username, avatar: x.user.avatar || null, me: x.id === cfg.ownerId,
      mute: !!(x.voice.selfMute || x.voice.serverMute), deaf: !!(x.voice.selfDeaf || x.voice.serverDeaf),
      stream: !!x.voice.streaming, video: !!x.voice.selfVideo,
    })).sort((a, b) => b.me - a.me);
    return { channel: ch.name, since: voiceSince, people, others: all.length - people.length };
  }

  // ---------- Telegram: последние посты публичных каналов (страница t.me/s, без ключей) ----------
  let tgTimer = null;
  const TG_POSTS = 8;                    // сколько последних постов каждого канала выкладывать на сайт
  const tgChannels = () => (Array.isArray(cfg.telegram) ? cfg.telegram : String(cfg.telegram || '').split(/[\s,]+/))
    .map(c => String(c).trim().replace(/^https?:\/\/t\.me\/(s\/)?/i, '').replace(/^@/, '').replace(/\/.*$/, '')).filter(c => /^\w{4,}$/.test(c));
  const unhtml = t => String(t || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).trim();
  // Запросы к t.me / YouTube: сначала обычный fetch, а если сеть «не пускает» (VPN не в режиме TUN —
  // Node идёт мимо прокси), повторяем через сетевой стек Electron: он, как Chrome, ходит через системный прокси.
  // Третья попытка — прямо через локальный порт VPN (NekoBox слушает 127.0.0.1:2080, даже когда системный прокси
  // выключен и TUN не включён). Адрес можно задать в config.json: "proxy": "socks5://127.0.0.1:2080". DNS — на стороне VPN.
  let elNet = null; try { elNet = require('electron').net; } catch (e) {}
  let vpnSes = null, vpnRule = '', portSeen = { at: 0, ok: false };
  const proxyRule = () => String(cfg.proxy || 'socks5://127.0.0.1:2080').trim();
  function portOpen(rule) {
    if (Date.now() - portSeen.at < 60_000 && portSeen.rule === rule) return Promise.resolve(portSeen.ok);
    const m = rule.match(/^(?:socks5?|https?):\/\/([^:/]+):(\d{2,5})$/i);
    if (!m) return Promise.resolve(false);
    return new Promise(res => {
      const sock = require('net').connect({ host: m[1], port: +m[2] });
      const done = ok => { sock.destroy(); portSeen = { at: Date.now(), ok, rule }; res(ok); };
      sock.setTimeout(500, () => done(false)); sock.once('connect', () => done(true)); sock.once('error', () => done(false));
    });
  }
  async function viaVpnPort(url, opts) {
    const rule = proxyRule();
    if (!(await portOpen(rule))) throw new Error(`VPN не слушает ${rule.replace(/^\w+:\/\//, '')}`);
    const { session } = require('electron');
    if (!vpnSes) vpnSes = session.fromPartition('cybersite-vpn');
    if (vpnRule !== rule) { await vpnSes.setProxy({ proxyRules: rule }); vpnRule = rule; }
    return vpnSes.fetch(url, opts);
  }
  // у каждой попытки свои 20 с: общий таймаут съедала первая, и следующие сразу отменялись
  async function xfetch(url, { signal, ...base } = {}) {
    const opts = () => Object.assign({}, base, { signal: AbortSignal.timeout(20_000) });
    try { return await fetch(url, opts()); }
    catch (e) {
      if (!elNet || !elNet.fetch) throw e;
      try { return await elNet.fetch(url, opts()); }
      catch (e2) {
        try { return await viaVpnPort(url, opts()); }
        catch (e3) { throw new Error(`${e.message}; через системный прокси тоже — ${e2.message}; через порт VPN — ${e3.message}`); }
      }
    }
  }
  // Фото постов Telegram лежат на CDN по временным ссылкам — через несколько дней они дают 404.
  // Поэтому бот сам скачивает их, ужимает (до 560 px, JPEG) и кладёт копии в telegram-media.json.
  let tgMedia = { v: '', m: {} }, mediaDirty = false, mirrorWhy = '';
  try { tgMedia = Object.assign(tgMedia, JSON.parse(fs.readFileSync(path.join(dataDir, 'telegram-media.json'), 'utf8'))); } catch (e) {}
  async function shrinkImage(url, width) {
    let ni = null; try { ni = require('electron').nativeImage; } catch (e) {}
    const r = await xfetch(url, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error('CDN ответил ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    // без Electron (или если картинку он не разобрал) — кладём как есть, если она небольшая
    const raw = () => { if (buf.length > 400_000) throw new Error(`не смог ужать картинку (${Math.round(buf.length / 1024)} КБ)`);
      return `data:${(r.headers.get('content-type') || 'image/jpeg').split(';')[0]};base64,` + buf.toString('base64'); };
    if (!ni) return raw();
    let img = ni.createFromBuffer(buf);
    if (img.isEmpty()) return raw();
    const sz = img.getSize();
    if (sz.width > width) img = img.resize({ width, quality: 'good' });
    return 'data:image/jpeg;base64,' + img.toJPEG(72).toString('base64');
  }
  async function mirrorTelegram(chans) {
    const want = {};
    for (const c of chans) {
      if (c.avatar) want['avatar:' + c.channel] = [c.avatar, 96];
      for (const p of c.posts || []) (p.photos || []).slice(0, 4).forEach((u, i) => { want[`${p.id}#${i}`] = [u, 560]; });
    }
    let changed = false, fail = 0, why = '';
    for (const k of Object.keys(tgMedia.m)) if (!want[k]) { delete tgMedia.m[k]; changed = true; }
    for (const [k, [u, w]] of Object.entries(want)) {
      if (tgMedia.m[k] && !k.startsWith('avatar:')) continue;            // фото поста не меняется; аватарку обновляем
      try { const d = await shrinkImage(u, w); if (d && d !== tgMedia.m[k]) { tgMedia.m[k] = d; changed = true; } }
      catch (e) { fail++; why = e.message; }
    }
    // раньше ошибки глотались молча — и на сайте были заглушки без объяснений
    if (fail && why !== mirrorWhy) log(`Telegram: не скачал ${fail} фото для копий — ${why}`);
    mirrorWhy = fail ? why : '';
    if (!changed) return;
    tgMedia.v = Date.now().toString(36);
    try { fs.writeFileSync(path.join(dataDir, 'telegram-media.json'), JSON.stringify(tgMedia)); } catch (e) {}
    mediaDirty = true; actDirty = true; schedule();
    log(`Telegram: сохранил копии фото (${Object.keys(tgMedia.m).length} шт.) — на сайте они не протухнут`);
  }
  // Музыка из канала: Telegram не отдаёт аудиофайлы сайтам, поэтому ищем этот трек на YouTube —
  // сайт играет его целиком встроенным плеером YouTube. Найденное помним (act.tgYt), за проход ищем не больше 3 треков.
  async function tgFindYouTube(chans) {
    act.tgYt = act.tgYt || {};
    let left = 3, dirty = false;
    for (const c of chans) for (const p of c.posts || []) {
      if (!p.audio) continue;
      const key = (p.audio.artist + ' — ' + p.audio.title).toLowerCase();
      if (!(key in act.tgYt) && left > 0) {
        left--;
        try {
          const q = `${p.audio.artist.split(/,|&/)[0].trim()} ${p.audio.title}`.trim();
          const html = await ytGet(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAQ%253D%253D`);
          const v = videosFromPage(html)[0];
          act.tgYt[key] = v ? v.id : '';
          dirty = true;
          log(v ? `Telegram: трек «${p.audio.title}» — нашёл на YouTube (${v.title})` : `Telegram: трек «${p.audio.title}» на YouTube не нашёл`);
        } catch (e) { log(`Telegram: поиск трека «${p.audio.title}» на YouTube —`, e.message); }
      }
      if (act.tgYt[key]) p.audio.yt = act.tgYt[key];
    }
    if (dirty) saveAct();
  }
  async function fetchTelegram() {
    const list = tgChannels();
    if (!list.length) { if (act.telegram) { act.telegram = null; actDirty = true; schedule(); } return; }
    const out = [];
    for (const c of list) {
      try {
        const r = await xfetch(`https://t.me/s/${c}`, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'ru' } });
        if (!r.ok) throw new Error('t.me ' + r.status);
        const html = await r.text();
        const title = unhtml((html.match(/<div class="tgme_channel_info_header_title"[^>]*>([\s\S]*?)<\/div>/) || [])[1]);
        const avatar = (html.match(/<i class="tgme_page_photo_image[^"]*"[^>]*><img src="([^"]+)"/) || [])[1] || null;
        const blocks = html.split('<div class="tgme_widget_message_wrap').slice(1);
        const bg = /background-image:url\('([^']+)'\)/;
        const posts = blocks.map(b => {
          const id = (b.match(/data-post="([^"]+)"/) || [])[1];
          // свой текст поста (не цитата из ответа — у неё класс js-message_reply_text)
          const textHtml = (b.match(/<div class="tgme_widget_message_text js-message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)
            || b.match(/<div class="tgme_widget_message_text(?! js-message_reply_text)[^"]*"[^>]*>([\s\S]*?)<\/div>/) || [])[1];
          // все фото и превью видео (в альбоме их несколько)
          let photos = [...b.matchAll(/class="tgme_widget_message_(?:photo_wrap|video_thumb|roundvideo_thumb)[^"]*"[^>]*?style="([^"]*)"/g)]
            .map(m => (m[1].match(bg) || [])[1]).filter(Boolean);
          if (!photos.length){                                   // картинка из превью ссылки
            const lp = (b.match(/class="link_preview_(?:right_)?image"[^>]*?style="([^"]*)"/) || [])[1];
            if (lp && bg.test(lp)) photos = [lp.match(bg)[1]];
          }
          photos = [...new Set(photos)].slice(0, 4);
          const date = Date.parse((b.match(/<time datetime="([^"]+)"/) || [])[1]) || null;
          const views = (b.match(/<span class="tgme_widget_message_views">([^<]+)/) || [])[1] || null;
          let text = unhtml(textHtml), audio = null;
          // музыкальный файл: значок «audio» у документа (у голосовых — tgme_widget_message_audio)
          const isAudio = /tgme_widget_message_document_icon[^"]*\baudio\b/.test(b) || b.includes('tgme_widget_message_audio');
          if (!text){                                             // музыка/файл или ссылка без подписи
            const doc = unhtml((b.match(/<div class="tgme_widget_message_document_title[^"]*"[^>]*>([\s\S]*?)<\/div>/) || [])[1]);
            const extra = unhtml((b.match(/<div class="tgme_widget_message_document_extra[^"]*"[^>]*>([\s\S]*?)<\/div>/) || [])[1]);
            const lpt = unhtml((b.match(/<div class="link_preview_title"[^>]*>([\s\S]*?)<\/div>/) || [])[1]);
            if (doc) text = (isAudio ? '♪ ' : '') + doc + (extra ? ' — ' + extra : '');
            if (doc && isAudio) audio = { title: doc, artist: extra || '' };
            else if (lpt) text = lpt;
          }
          if (text.length > 420) text = text.slice(0, 400).replace(/\s+\S*$/, '') + '…';
          return { id, text, photo: photos[0] || null, photos, date, views, url: id ? `https://t.me/${id}` : `https://t.me/${c}`, ...(audio ? { audio } : {}) };
        }).filter(p => p.id && (p.text || p.photos.length));
        if (!posts.length) continue;
        // последние посты канала, новые сверху; post — самый новый (для старой версии сайта)
        const recent = posts.slice(-TG_POSTS).reverse();
        out.push({ channel: c, title: title || '@' + c, avatar, post: recent[0], posts: recent });
      } catch (e) { log(`Telegram @${c}: не получилось —`, e.message); }
    }
    if (!out.length) return;
    await tgFindYouTube(out);
    out.sort((a, b) => (b.post.date || 0) - (a.post.date || 0));
    const was = JSON.stringify(act.telegram);
    act.telegram = out;
    if (JSON.stringify(out) !== was) { log(`Telegram: последний пост в @${out[0].channel}`); actDirty = true; saveAct(); schedule(); }
    mirrorTelegram(out).catch(e => log('Telegram: копии фото —', e.message));
  }

  // ---------- Steam: во что играл за 2 недели (открытый профиль ?xml=1, без ключа) ----------
  let steamTimer = null;
  // Игра «прямо сейчас» из профиля Steam — на случай, если Discord её не показывает.
  let steamNow = null, steamNowTimer = null, steamPauseUntil = 0;
  const steamPaused = () => Date.now() < steamPauseUntil;
  function steamRefused(st) { if (st === 429 || st === 403) { steamPauseUntil = Date.now() + 15 * 60_000; log('Steam попросил подождать (' + st + '), пауза 15 минут'); } }
  async function fetchSteamNow() {
    if (steamPaused()) return;
    const id = String(cfg.steam || '').trim().replace(/^https?:\/\/steamcommunity\.com\/(id|profiles)\//i, '').replace(/\/.*$/, '');
    if (!id || id === 'off') { steamNow = null; return; }
    try {
      const path_ = /^\d{17}$/.test(id) ? `profiles/${id}` : `id/${id}`;
      const r = await fetch(`https://steamcommunity.com/${path_}/?xml=1&t=${Date.now()}`, { signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) { steamRefused(r.status); throw new Error('Steam ' + r.status); }
      const xml = await r.text();
      const info = (xml.match(/<inGameInfo>([\s\S]*?)<\/inGameInfo>/) || [])[1];
      const name = info && ((info.match(/<gameName>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/gameName>/) || [])[1] || '').trim();
      const appid = info && ((info.match(/app\/(\d+)/) || [])[1] || null);
      const was = steamNow && steamNow.name;
      if (name) {
        if (was !== name) {
          steamNow = { name, appid, since: Date.now() };
          log(`Steam: сейчас играешь в «${name}»${appid ? ' (app ' + appid + ')' : ''}`);
          schedule();
        }
      } else if (was) { steamNow = null; log('Steam: вышел из игры'); schedule(); }
    } catch (e) { if (steamNow) log('Steam (сейчас): не получилось —', e.message); }
  }
  const steamApps = new Map();        // appid -> { header, background } или null
  async function steamApp(appid) {
    if (!appid) return null;
    if (steamApps.has(appid)) return steamApps.get(appid);
    try {
      const d = await steam(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=english&filters=basic`);
      const data = d[appid] && d[appid].success ? d[appid].data : null;
      const v = data ? { header: data.header_image || data.capsule_image || null, background: data.background_raw || data.background || null } : null;
      steamApps.set(appid, v);
      return v;
    } catch (e) { return null; }
  }
  function steamActivity() {
    if (!steamNow || hide().all || hide().games) return null;
    const a = { type: 0, name: steamNow.name, details: null, state: null, application_id: null, source: 'steam',
      timestamps: { start: steamNow.since }, assets: null };
    if (isIgnored(a)) return null;
    const own = artCache.get(steamNow.name);
    if (!own && !artCache.has(steamNow.name)) lookupArt(steamNow.name);
    const app = steamNow.appid ? steamApps.get(steamNow.appid) : null;
    if (steamNow.appid && !steamApps.has(steamNow.appid)) steamApp(steamNow.appid).then(v => { if (v) schedule(); });
    a.art = steamNow.appid ? {
      appid: +steamNow.appid,
      hero: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamNow.appid}/library_hero.jpg`,
      header: (app && app.header) || (own && own.header) || `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamNow.appid}/header.jpg`,
      background: (app && app.background) || (own && own.background) || null,
    } : (own || null);
    return a;
  }

  async function fetchSteam() {
    if (steamPaused()) return;
    const id = String(cfg.steam || '').trim().replace(/^https?:\/\/steamcommunity\.com\/(id|profiles)\//i, '').replace(/\/.*$/, '');
    if (!id || id === 'off') { if (act.steam) { act.steam = null; actDirty = true; schedule(); } return; }
    try {
      const path_ = /^\d{17}$/.test(id) ? `profiles/${id}` : `id/${id}`;
      const r = await fetch(`https://steamcommunity.com/${path_}/?xml=1&l=russian`, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) { steamRefused(r.status); throw new Error('Steam ' + r.status); }
      const xml = await r.text();
      const tag = (src, t) => { const m = src.match(new RegExp(`<${t}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${t}>`)); return m ? m[1].trim() : ''; };
      if (tag(xml, 'privacyState') && tag(xml, 'privacyState') !== 'public') throw new Error('профиль Steam закрыт — открой его в настройках приватности');
      const games = [...xml.matchAll(/<mostPlayedGame>([\s\S]*?)<\/mostPlayedGame>/g)].map(([, g]) => {
        const link = tag(g, 'gameLink'); const appid = (link.match(/app\/(\d+)/) || [])[1] || null;
        const num = v => {               // «1,234» — тысячи, «12,5» — дробь, «1 234,5» — тоже
          let t = String(v).replace(/[\s\u00a0]/g, '');
          if (/,\d{3}(\D|$)/.test(t) && !/,\d{1,2}$/.test(t)) t = t.replace(/,/g, ''); else t = t.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
          return parseFloat(t.replace(/[^\d.]/g, '')) || 0;
        };
        return { name: tag(g, 'gameName'), appid, h2w: num(tag(g, 'hoursPlayed')), total: num(tag(g, 'hoursOnRecord')),
          img: null, logo: tag(g, 'gameLogo') || tag(g, 'gameIcon') || null };
      }).filter(g => g.name);
      // Настоящая ссылка на шапку из магазина; если магазин не ответил — логотип из профиля.
      for (const g of games) {
        const app = await steamApp(g.appid);
        g.img = (app && app.header) || g.logo || (g.appid ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${g.appid}/header.jpg` : null);
        if (g.logo === g.img) g.logo = null;
      }
      const steam = { profile: `https://steamcommunity.com/${path_}`, name: tag(xml, 'steamID'), level: null,
        state: tag(xml, 'onlineState'), stateText: unhtml(tag(xml, 'stateMessage')), games, checked: Date.now() };
      const was = JSON.stringify(act.steam && act.steam.games);
      act.steam = steam;
      if (JSON.stringify(games) !== was) {
        log(games.length ? `Steam: за 2 недели — ${games.map(g => `${g.name} ${g.h2w} ч`).join(', ')}` : 'Steam: за 2 недели игр нет (или скрыты «Игровые данные» в приватности)');
        actDirty = true; saveAct(); schedule();
      }
      setTimeout(fetchAchievements, 5_000);
    } catch (e) { log('Steam: не получилось —', e.message); }
  }

  // ---------- Steam: достижения по играм за 2 недели (открытая страница ?xml=1, без ключа) ----------
  let achBusy = false;
  async function fetchAchievements() {
    if (achBusy || steamPaused() || !act.steam || !act.steam.profile) return;
    achBusy = true;
    try {
      const games = (act.steam.games || []).filter(g => g.appid).slice(0, 6);
      act.steamAch = act.steamAch || {};
      for (const g of games) {
        if (steamPaused()) break;
        try {
          const r = await fetch(`${act.steam.profile}/stats/${g.appid}/achievements/?xml=1&l=russian`, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'Mozilla/5.0' } });
          if (!r.ok) { steamRefused(r.status); continue; }
          const a = extras.parseAchievements(await r.text());
          act.steamAch[g.appid] = a ? Object.assign(a, { checked: Date.now() }) : { total: 0, checked: Date.now() };   // у игры нет достижений
        } catch (e) {}
        await new Promise(res => setTimeout(res, 2_500));
      }
      // старые игры (не играл больше месяца) убираем
      for (const [k, v] of Object.entries(act.steamAch)) if (Date.now() - (v.checked || 0) > 30 * 864e5) delete act.steamAch[k];
      const sum = extras.achievementsSummary(act.steamAch, games.length ? games : (act.steam.games || []));
      const was = JSON.stringify(act.steamAchSum || null);
      act.steamAchSum = sum;
      if (JSON.stringify(sum) !== was) {
        if (sum) log('Steam: достижения — ' + Object.entries(sum.games).map(([id, x]) => `${(games.find(g => g.appid == id) || {}).name || id} ${x.pct}%`).join(', '));
        actDirty = true; saveAct(); schedule();
      }
    } finally { achBusy = false; }
  }

  // ---------- программы: последний релиз, скачивания, «что нового», описание из README ----------
  let progTimer = null;
  async function fetchPrograms() {
    try {
      if (!ghLogin) ghLogin = (await gh('GET', '/user')).login;
      const repos = (await gh('GET', `/users/${ghLogin}/repos?per_page=100&type=owner`)).filter(r => !r.private && !r.fork && !r.archived);
      const old = act.programs || {}, out = {};
      for (const r of repos) {
        const prev = old[r.name] || {};
        const item = { desc: prev.desc || '' };
        try {
          const rel = extras.releaseSummary(await gh('GET', `/repos/${r.full_name}/releases?per_page=100`));
          if (rel) Object.assign(item, rel);
        } catch (e) { if (e.rateLimitUntil) throw e; Object.assign(item, prev); }
        if (!r.description && !item.desc) {
          try {
            const rd = await gh('GET', `/repos/${r.full_name}/readme`);
            item.desc = extras.readmeBlurb(Buffer.from(rd.content || '', 'base64').toString('utf8'));
          } catch (e) { if (e.rateLimitUntil) throw e; }
        }
        if (r.description) item.desc = '';
        if (item.tag || item.desc) out[r.name] = item;
      }
      programRepos = repos.map(r => r.name);
      const was = JSON.stringify(act.programs || null);
      act.programs = out;
      if (JSON.stringify(out) !== was) {
        const dl = Object.values(out).reduce((s, x) => s + (x.downloads || 0), 0);
        log(`Программы: ${Object.keys(out).length} шт., скачиваний всего ${dl}`);
        actDirty = true; saveAct(); schedule();
      }
    } catch (e) { log('Программы: не получилось —', e.message); }
  }

  // ---------- «сейчас запущено»: какие из моих программ открыты на этом ПК ----------
  let running = [], runTimer = null, programRepos = null;
  // процессы с видимым окном (у свёрнутых в трей окна нет). Не вышло — null: тогда считаем по одному списку процессов
  function windowedProcs() {
    return new Promise(res => require('child_process').execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', 'Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { $_.ProcessName }'],
      { windowsHide: true, timeout: 20_000, maxBuffer: 1 << 20 }, (err, out) => res(err ? null : extras.parseWindowed(out))));
  }
  function checkRunning() {
    if (process.platform !== 'win32') return;
    require('child_process').execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, timeout: 15_000, maxBuffer: 4 << 20 }, async (err, out) => {
      if (err) return;
      const names = programRepos || Object.keys(act.programs || {}).concat(Object.keys(extras.RUN_ALIASES));
      const repos = [...new Set(names)].map(n => ({ name: n, aliases: extras.RUN_ALIASES[n] || [] }));
      const procs = extras.parseTasklist(out);
      // окна проверяем, только если хоть одна моя программа запущена (PowerShell не дёргаем зря)
      const win = extras.matchRunning(procs, repos, ['CyberSite']).length ? await windowedProcs() : null;
      const now = extras.matchRunning(procs, repos, ['CyberSite'], win);
      if (now.join('|') !== running.join('|')) {
        running = now;
        log(now.length ? 'Сейчас открыто: ' + now.join(', ') : 'Мои программы закрыты');
        actDirty = true; schedule();
      }
    });
  }

  // ---------- лента изменений: последние коммиты из публичных репозиториев ----------
  // Только публичные репозитории (список /users/…/repos приватные не отдаёт) и только первая строка сообщения.
  // ---------- Shinri Reviews: рейтинг и отзывы (UID — из статуса трекера или cfg.shinriUid) ----------
  let shinriTimer = null, shinriFailNote = '';
  async function fetchShinriProfile() {
    const uid = String(cfg.shinriUid || (act.shinri && act.shinri.uid) || '').trim();
    if (!/^\d{1,12}$/.test(uid)) return;                    // UID ещё не видели — появится после первого статуса трекера
    try {
      const p = await shinri.fetchProfile(uid);
      const was = JSON.stringify(Object.assign({}, act.shinriProfile, { checked: 0 }));
      act.shinriProfile = p; shinriFailNote = '';
      if (JSON.stringify(Object.assign({}, p, { checked: 0 })) !== was) {
        log(`Shinri Reviews: ${p.name || 'UID ' + uid}${p.rating ? `, рейтинг ${p.rating.avg} (${p.rating.count})` : ', рейтинга пока нет'}, отзывов ${p.reviewCount}`);
        actDirty = true; saveAct(); schedule();
      }
    } catch (e) {
      const note = e.status === 401 || e.status === 403 ? 'сайт не отдаёт профиль без входа' : e.message;
      if (note !== shinriFailNote) { shinriFailNote = note; log('Shinri Reviews: не получил профиль —', note); }
    }
  }
  // «Домашние»: кого я убивал в матчах (по хроникам Shinri Reviews)
  let killsBusy = false, killsNote = '';
  async function fetchShinriKills() {
    const uid = String(cfg.shinriUid || (act.shinri && act.shinri.uid) || '').trim();
    if (!/^\d{1,12}$/.test(uid) || killsBusy) return;
    killsBusy = true;
    try {
      act.shinriKills = act.shinriKills || {};
      if (act.shinriKills.uid && act.shinriKills.uid !== uid) act.shinriKills = {};          // другой аккаунт — считаем заново
      act.shinriKills.uid = uid;
      const r = await shinri.fetchKills(uid, act.shinriKills);
      act.shinriKills.summary = r.summary; killsNote = '';
      if (r.fresh) { log(`Shinri: хроники ещё ${r.fresh} матчей, всего убийств ${r.summary.total}`); actDirty = true; }
      saveAct(); if (r.fresh) schedule();
      if (r.fresh >= 25) setTimeout(fetchShinriKills, 60_000);                           // первый раз матчей много — дальше частями
    } catch (e) { if (e.message !== killsNote) { killsNote = e.message; log('Shinri: хроники не получены —', e.message); } }
    finally { killsBusy = false; }
  }
  // Лобби Shinri: адреса и онлайн (для кнопки «Зайти» на сайте)
  let serversBusy = false, serversNote = '';
  async function fetchShinriServers() {
    if (serversBusy) return; serversBusy = true;
    try {
      const r = await shinri.fetchServers();
      if (r.list.length) { act.shinriServers = r; serversNote = ''; actDirty = true; saveAct(); schedule(); }
    } catch (e) { if (e.message !== serversNote) { serversNote = e.message; log('Shinri: список лобби не получен —', e.message); } }
    finally { serversBusy = false; }
  }
  // «живое» превью ссылки на сайт (og.jpg в репозитории сайта)
  act.og = act.og || {};
  const ogLive = createOg({ cfg, gh: (m, u, b) => gh(m, u, b), log, shinri, store: act.og, save: () => saveAct() });
  // ---------- «Моменты»: скриншоты, отправленные на сайт из LunaShot ----------
  let shotsTimer = null, shotsNote = '';
  const SHOTS_PATH = path.join(dataDir, 'shots-data.json');
  let shotStore = {};
  try { shotStore = JSON.parse(fs.readFileSync(SHOTS_PATH, 'utf8')) || {}; } catch (e) {}
  // что было на экране: матч Shinri — по его хронике, другая игра — если снимок только что сделан
  function aboutShot(t, app) {
    if (hide().all || hide().games) return {};
    const sh = clipsLib.shinriAt(t, (act.shinri && act.shinri.matches) || [], act.shinri && act.shinri.cur);
    if (sh) return { game: 'Shinri Trial', char: sh.char || null, charId: sh.charId || null };
    const game = (Date.now() - t < 3 * 60_000 && gamesNow[0]) || shotsLib.gameOf(app);
    return game ? { game } : {};
  }
  const shots = shotsLib.createShots({
    dir: cfg.shotsDir || undefined, gh, store: shotStore, about: aboutShot, log, remote: remoteShots,
    render: buf => { const { nativeImage } = require('electron'); return shotsLib.render(buf, nativeImage); },
    save: () => { try { fs.writeFileSync(SHOTS_PATH, JSON.stringify(shotStore)); } catch (e) { log('Скриншоты: не сохранил список —', e.message); } },
  });
  // LunaShot на другом компьютере кладёт снимки в канал Discord. Канал перечитываем раз в минуту.
  let farShots = [], farAt = 0;
  async function remoteShots() {
    const ids = chanIds(cfg.shotsChannel);
    if (!ids.length) return [];
    if (Date.now() - farAt < 55_000) return farShots;
    const msgs = [];
    for (const id of ids) {
      try { msgs.push(...await readShotChannel(id)); }
      catch (e) {
        throw new Error('канал Discord: ' + (e.message === 'intent'
          ? 'Discord прячет файлы от бота — включи «Message Content Intent» (вкладка Bot в Developer Portal) или дай боту право «Управлять вебхуками» в канале'
          : /Missing Access|Unknown Channel|Missing Permissions/i.test(e.message) ? 'бот его не видит — дай ему права «Просматривать канал» и «Читать историю сообщений»' : e.message));
      }
    }
    farShots = shotsLib.fromMessages(msgs); farAt = Date.now();
    return farShots;
  }
  // Весь канал, страница за страницей: недочитанное сошло бы за удалённое, поэтому любая ошибка отменяет проход.
  const viaHook = new Map();                                     // прочитанное через вебхук: по одному сообщению — дорого
  async function readShotChannel(id) {
    const ch = await client.channels.fetch(id), msgs = [];
    for (let before; msgs.length < 1000;) {
      const page = [...(await ch.messages.fetch(Object.assign({ limit: 100 }, before ? { before } : {}))).values()];
      msgs.push(...page);
      if (page.length < 100) break;
      before = page.at(-1).id;
    }
    const files = m => m.attachments && m.attachments.size;
    if (msgs.some(files) || !msgs.some(m => m.webhookId)) return msgs;
    // без «Message Content Intent» файлов не видно — как и в readClipChannel, читаем через сам вебхук
    let hooks;
    try { hooks = new Map([...(await ch.fetchWebhooks()).values()].filter(h => h.token).map(h => [h.id, h])); }
    catch (e) { if (/Missing Permissions/i.test(e.message)) throw new Error('intent'); throw e; }
    const out = [];
    for (const m of msgs.filter(m => hooks.has(m.webhookId))) {
      let x = viaHook.get(m.id);
      if (!x || x.edited !== m.editedTimestamp || Date.now() - x.at > 12 * 3600_000) {       // ссылки на файлы живут около суток
        try { x = { edited: m.editedTimestamp, at: Date.now(), msg: await hooks.get(m.webhookId).fetchMessage(m.id) }; }
        catch (e) { if (e.code === 10008) continue; throw e; }                                // удалили, пока читали
        viaHook.set(m.id, x);
      }
      out.push(x.msg);
    }
    const ids = new Set(msgs.map(m => m.id));
    for (const k of viaHook.keys()) if (!ids.has(k) && Date.now() - viaHook.get(k).at > 12 * 3600_000) viaHook.delete(k);
    if (!out.some(files)) throw new Error('intent');
    return out;
  }
  // без этого в журнале не видно, почему снимков нет: выключено, пустая папка или не указан канал
  function aboutShots() {
    if (cfg.shots === false) return log('Скриншоты: показ на сайте выключен в настройках');
    let n; try { n = shotsLib.listShots(shots.dir, Infinity).length; } catch (e) { n = e.message; }
    log(`Скриншоты: в папке «${shots.dir}» — ${n}; канал Discord ${chanIds(cfg.shotsChannel).length ? 'указан' : 'не указан (нужен, если LunaShot на другом компьютере)'}; на сайте ${(shotStore.list || []).length}`);
  }
  async function syncShots() {
    if (cfg.shots === false || stopped || Date.now() < nextAllowed) return;
    const was = JSON.stringify(shots.siteData());
    try {
      await shots.sync({ paused: !!hide().all });
      shotsNote = '';
    } catch (e) {
      if (e.rateLimitUntil) nextAllowed = Math.max(nextAllowed, e.rateLimitUntil);
      if (e.message !== shotsNote) { shotsNote = e.message; log('Скриншоты:', e.message); }
    }
    // и после сбоя: часть пачек могла уже обновиться
    if (JSON.stringify(shots.siteData()) !== was) { actDirty = true; schedule(); }
  }
  // ---------- «Моменты»: клипы MidnightClips из канала Discord ----------
  let clipsTimer = null, clipsNote = '';
  // ID канала: просто число, <#канал> или ссылка discord.com/channels/<сервер>/<канал>[/<сообщение>] — берём именно канал
  const chanId = v => { v = String(v || '').trim(); const m = v.match(/channels\/(?:\d{17,20}|@me)\/(\d{17,20})/) || v.match(/(\d{17,20})/); return m ? m[1] : null; };
  // в поле можно указать несколько каналов — через запятую, пробел или с новой строки
  const chanIds = v => [...new Set(String(v || '').split(/[\s,;]+/).map(chanId).filter(Boolean))];
  const clipsChannelIds = () => chanIds(cfg.clipsChannel);              // клипы из обычных игр
  const clipsShinriIds = () => chanIds(cfg.clipsShinriChannel);         // отдельные каналы с клипами Shinri Trial
  const clipChannels = () => [...new Set([...clipsChannelIds(), ...clipsShinriIds()])];
  async function readClipChannel(id) {
    const ch = await client.channels.fetch(id);
    let msgs = [...(await ch.messages.fetch({ limit: 60 })).values()];
    const hasFiles = list => list.some(m => m.attachments && (m.attachments.size || m.attachments.length));
    if (msgs.length && !hasFiles(msgs) && msgs.some(m => m.webhookId)) {
      // Без «Message Content Intent» Discord отдаёт боту сообщения без файлов. Обход: читать их через сам вебхук
      // MidnightClips — так файлы видны всегда (нужно право боту «Управлять вебхуками» в этом канале).
      let viaHook = [];
      try {
        const hooks = new Map([...(await ch.fetchWebhooks()).values()].filter(h => h.token).map(h => [h.id, h]));
        for (const m of msgs.filter(m => m.webhookId && hooks.has(m.webhookId)).slice(0, 30)) {
          try { viaHook.push(await hooks.get(m.webhookId).fetchMessage(m.id)); } catch (e) {}
        }
      } catch (e) {}
      if (hasFiles(viaHook)) msgs = viaHook;
      else throw new Error('intent');
    }
    return msgs;
  }
  async function fetchClips() {
    const ids = clipChannels();
    if (!ids.length) { if (act.clips) { act.clips = null; actDirty = true; schedule(); } return; }
    const all = [], notes = [];
    let okAny = false;
    for (const id of ids) {
      const shinriCh = clipsShinriIds().includes(id) && !clipsChannelIds().includes(id);
      try {
        const msgs = await readClipChannel(id);
        all.push(...clipsLib.fromMessages(msgs, { matches: (act.shinri && act.shinri.matches) || [], cur: act.shinri && act.shinri.cur, hubs: (act.shinri && act.shinri.hubLog) || [], limit: 12, shinri: shinriCh }));
        okAny = true;
      } catch (e) {
        const what = shinriCh ? 'канал с клипами Shinri' : 'канал с клипами';
        notes.push(e.message === 'intent'
          ? `${what}: Discord прячет файлы от бота — включи «Message Content Intent» (вкладка Bot в Developer Portal) или дай боту право «Управлять вебхуками» в канале`
          : /Missing Access|Unknown Channel|Missing Permissions/i.test(e.message) ? `${what}: бот не видит канал — добавь ему право «Читать историю сообщений»` : `${what}: ${e.message}`);
      }
    }
    const note = notes.join('; ');
    if (note !== clipsNote) { clipsNote = note; if (note) log('Моменты:', note); }
    if (!okAny) return;
    const seen = new Set();
    const list = all.filter(c => !seen.has(c.id) && seen.add(c.id)).sort((a, b) => (b.time || 0) - (a.time || 0)).slice(0, 18);
    const was = JSON.stringify((act.clips || []).map(c => [c.id, c.char, c.cat]));
    act.clips = list; actDirty = true;
    if (JSON.stringify(list.map(c => [c.id, c.char, c.cat])) !== was) {
      const sh = list.filter(c => c.cat === 'shinri').length;
      log(`Моменты: клипов на сайте — ${list.length} (Shinri ${sh}, другие игры ${list.length - sh})`);
    }
    saveAct(); schedule();
  }
  let commitsTimer = null, ghLogin = null;
  async function fetchCommits() {
    if (cfg.commits === false) { if (act.commits) { act.commits = null; actDirty = true; schedule(); } return; }
    try {
      if (!ghLogin) ghLogin = (await gh('GET', '/user')).login;
      const skip = new Set((cfg.commitsExclude || ['CyberSite']).map(x => String(x).toLowerCase()));
      skip.add(`${ghLogin}.github.io`.toLowerCase());          // сам сайт: про него — Update log
      const repos = (await gh('GET', `/users/${ghLogin}/repos?per_page=100&sort=pushed&type=owner`))
        .filter(r => !r.private && !r.fork && !skip.has(r.name.toLowerCase()))
        .filter(r => Date.now() - Date.parse(r.pushed_at) < 30 * 864e5)
        .slice(0, 8);
      const all = [];
      for (const r of repos) {
        try {
          const list = await gh('GET', `/repos/${r.full_name}/commits?per_page=5`);
          for (const c of list) {
            const msg = String(c.commit && c.commit.message || '').split('\n')[0].trim();
            if (!msg || /^Merge (branch|pull request)/i.test(msg)) continue;
            all.push({ repo: r.name, sha: c.sha.slice(0, 7), msg: msg.length > 140 ? msg.slice(0, 137) + '…' : msg,
              time: Date.parse(c.commit.committer && c.commit.committer.date || c.commit.author.date), url: c.html_url });
          }
        } catch (e) { if (e.rateLimitUntil) throw e; }
      }
      all.sort((a, b) => b.time - a.time);
      const top = all.slice(0, 10);
      const was = JSON.stringify(act.commits);
      act.commits = top;
      if (JSON.stringify(top) !== was) { log(`Лента изменений: ${top.length ? 'последний коммит в ' + top[0].repo : 'коммитов нет'}`); actDirty = true; saveAct(); schedule(); }
    } catch (e) { log('Лента изменений: не получилось —', e.message); }
  }

  // ---------- YouTube: последние ролики канала (лента RSS, без ключей) ----------
  let ytTimer = null;
  const ytHandle = () => String(cfg.youtube || '@SevereClaw').trim();
  const unxml = t => String(t || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  async function ytGet(url) {
    const r = await xfetch(url, { signal: AbortSignal.timeout(20_000),
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36',
        'Accept-Language': 'ru,en;q=0.8', Cookie: 'CONSENT=YES+1; SOCS=CAI' } });
    if (!r.ok) throw new Error('YouTube ответил ' + r.status);
    if (/consent\.youtube\.com|accounts\.google/.test(r.url)) throw new Error('YouTube показал страницу согласия с cookies');
    return r.text();
  }
  // Запасной путь: список роликов со страницы канала (данные ytInitialData), если лента RSS не отвечает.
  function videosFromPage(html) {
    const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/) || html.match(/ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);
    if (!m) return [];
    let data; try { data = JSON.parse(m[1]); } catch (e) { return []; }
    const out = [], seen = new Set();
    const text = t => t ? (t.simpleText || t.content || (t.runs || []).map(r => r.text).join('')) : '';
    (function walk(o) {
      if (!o || typeof o !== 'object' || out.length >= 8) return;
      if (o.videoRenderer && o.videoRenderer.videoId) {
        const v = o.videoRenderer;
        if (!seen.has(v.videoId)) { seen.add(v.videoId); out.push({ id: v.videoId, title: text(v.title), published: null, publishedText: text(v.publishedTimeText),
          views: parseInt(text(v.viewCountText).replace(/\D/g, '')) || null, short: false }); }
        return;
      }
      if (o.lockupViewModel && o.lockupViewModel.contentId && /VIDEO/.test(o.lockupViewModel.contentType || 'VIDEO')) {
        const v = o.lockupViewModel, md = v.metadata && v.metadata.lockupMetadataViewModel;
        const rows = JSON.stringify(md && md.metadata || {});
        const parts = [...rows.matchAll(/"content":"([^"]+)"/g)].map(x => x[1]);
        if (!seen.has(v.contentId)) { seen.add(v.contentId); out.push({ id: v.contentId, title: md ? text(md.title) : '', published: null,
          publishedText: parts.find(x => /назад|ago/.test(x)) || null, views: parseInt((parts.find(x => /просмотр|view/i.test(x)) || '').replace(/\D/g, '')) || null, short: false }); }
        return;
      }
      for (const k in o) walk(o[k]);
    })(data);
    return out.filter(v => v.title).slice(0, 4);
  }
  async function fetchYouTube() {
    const h = ytHandle();
    if (!h || h === 'off') { if (act.youtube) { act.youtube = null; actDirty = true; schedule(); } return; }
    const handlePath = /^UC[\w-]{22}$/.test(h) ? 'channel/' + h : (h.startsWith('@') ? h : '@' + h);
    let videos = [], id = /^UC[\w-]{22}$/.test(h) ? h : (cfg.youtubeChannelId && cfg.youtubeHandleFor === h ? cfg.youtubeChannelId : null);
    let channelTitle = '', how = '';
    try {
      if (!id) {
        const page = await ytGet('https://www.youtube.com/' + handlePath);
        const m = page.match(/"externalId":"(UC[\w-]{22})"/) || page.match(/"channelId":"(UC[\w-]{22})"/) || page.match(/channel\/(UC[\w-]{22})/);
        if (!m) throw new Error('не нашёл ID канала на странице ' + h);
        id = m[1]; cfg.youtubeChannelId = id; cfg.youtubeHandleFor = h; saveCfg();
        log(`YouTube: канал ${h} → ${id}`);
      }
      const xml = await ytGet('https://www.youtube.com/feeds/videos.xml?channel_id=' + id);
      videos = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 4).map(([, e]) => ({
        id: (e.match(/<yt:videoId>([^<]+)/) || [])[1],
        title: unxml((e.match(/<title>([^<]*)/) || [])[1]),
        published: Date.parse((e.match(/<published>([^<]+)/) || [])[1]) || null,
        views: +((e.match(/<media:statistics views="(\d+)"/) || [])[1] || 0) || null,
        short: /\/shorts\//.test(e),
      })).filter(v => v.id);
      channelTitle = unxml((xml.match(/<title>([^<]*)/) || [])[1]);
      how = 'лента RSS';
    } catch (e) {
      log('YouTube: лента RSS не сработала —', e.message, '— пробую страницу канала');
    }
    if (!videos.length) {
      try {
        const page = await ytGet('https://www.youtube.com/' + handlePath + '/videos');
        videos = videosFromPage(page);
        channelTitle = channelTitle || unxml((page.match(/<meta property="og:title" content="([^"]*)"/) || [])[1]);
        how = 'страница канала';
        if (!videos.length) log('YouTube: на странице канала роликов не нашёл (нет видео или YouTube поменял страницу)');
      } catch (e) {
        log('YouTube: не получилось открыть канал —', e.message, '(без VPN в режиме TUN YouTube может не открываться)');
        return;
      }
    }
    const was = JSON.stringify(act.youtube && act.youtube.videos);
    act.youtube = { channelId: id, handle: h, title: channelTitle, videos, checked: Date.now() };
    if (JSON.stringify(videos) !== was) {
      log(`YouTube (${how}): ${videos.length ? 'последнее видео «' + videos[0].title + '»' : 'роликов нет'}`);
      actDirty = true; saveAct(); schedule();
    }
  }


  // ---------- аниме «Смотрю»: Shikimori или AniList ----------
  // плюс то, что смотрю на сайтах с аниме: серии оттуда пишет Music → Discord (watching.js)
  let animeTimer = null, watchTimer = null, watchSeen = watching.mtime(), seenEps = [];
  function watchTick() {                                   // засчитана новая серия — не ждём полчаса
    const m = watching.mtime();
    if (m && m !== watchSeen && !hide().all){ watchSeen = m; fetchAnime(); }
  }
  async function fetchAnime() {
    const src = animeLib.parseSource(cfg.anime);
    if (!src) { if (act.anime) { act.anime = null; actDirty = true; schedule(); } return; }
    if (!hide().all) seenEps = watching.readWatching();    // невидимка — новое на сайт не уходит
    try {
      const r = await animeLib.fetchList(src, xfetch, seenEps), list = r.list;
      const was = act.anime && JSON.stringify([act.anime.list, act.anime.done, act.anime.stats]);
      act.anime = Object.assign({ src: src.src, user: src.user, checked: Date.now() }, r);
      if (JSON.stringify([r.list, r.done, r.stats]) !== was) { log(`Аниме (${src.src === 'anilist' ? 'AniList' : 'Shikimori'}): смотрю ${list.length}, просмотрено ${r.stats.completed}, ≈${r.stats.hours} ч${list[0] ? '; последнее — «' + list[0].title + '» (' + list[0].ep + ' эп.)' : ''}`); actDirty = true; saveAct(); schedule(); }
    } catch (e) { log('Аниме: не получилось —', e.message); }
  }

  // ---------- гости ----------
  const VIS_PATH = path.join(dataDir, 'visitors-data.json');
  let vis = { total: 0, days: {}, srcDays: {}, guests: [], who: {} };
  try { vis = Object.assign(vis, JSON.parse(fs.readFileSync(VIS_PATH, 'utf8'))); } catch (e) {}
  const today = () => new Date().toLocaleDateString('sv-SE');      // 2026-11-11, по времени ноутбука
  let visDirty = true;
  function saveVis() { fs.writeFileSync(VIS_PATH, JSON.stringify(vis)); visDirty = true; schedule(); }
  // ---------- отзывы о программах ----------
  // На сайт попадают только одобренные тобой отзывы.
  const RFILE = 'reviews.json';
  const REV_PATH = path.join(dataDir, 'reviews-data.json');
  let rev = { pending: [], approved: [] };
  try { rev = Object.assign(rev, JSON.parse(fs.readFileSync(REV_PATH, 'utf8'))); } catch (e) {}
  let revDirty = true;
  const saveRev = () => { try { fs.writeFileSync(REV_PATH, JSON.stringify(rev)); } catch (e) {} revDirty = true; emit('reviews', rev); schedule(); };
  // ---------- анонимные вопросы: приходят в личку, ответ — кнопкой, пара «вопрос — ответ» уходит на сайт ----------
  const ASK_PATH = path.join(dataDir, 'asks-data.json');
  let asks = { pending: [], answered: [] };
  try { asks = Object.assign(asks, JSON.parse(fs.readFileSync(ASK_PATH, 'utf8'))); } catch (e) {}
  const saveAsks = () => { try { fs.writeFileSync(ASK_PATH, JSON.stringify(asks)); } catch (e) {} revDirty = true; emit('asks', asks); schedule(); };
  const askButtons = id => [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ask:reply:' + id).setLabel('Ответить').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('ask:delete:' + id).setLabel('Удалить').setStyle(ButtonStyle.Danger))];
  async function onAsk(m) {
    const text = cleanText(m.text, 500), fp = fingerprint(text);
    if (fp.length < 3) return;
    if ([...asks.pending, ...asks.answered].some(a => fingerprint(a.q) === fp)) return log('Вопрос: такой уже есть, пропускаю');
    if (asks.pending.length >= 50) return log('Вопросов без ответа слишком много (50), новые не принимаю — разбери очередь');
    if (!guard.allow('ask') || !guard.allow('askDay')) return;
    const a = { id: crypto.randomBytes(5).toString('hex'), q: text, qt: Date.now(), vid: m.vid || null };
    asks.pending.unshift(a); saveAsks();
    log('Новый анонимный вопрос');
    emit('visit', { text: 'Анонимный вопрос', time: Date.now() });
    const dm = await ownerDM(); if (!dm) return;
    const msg = await dm.send({ embeds: [new EmbedBuilder().setColor(0x66e0ff).setTitle('❓ Анонимный вопрос с сайта').setDescription(text)
      .setFooter({ text: 'на сайте появится вместе с твоим ответом' }).setTimestamp(new Date(a.qt))], components: askButtons(a.id) })
      .catch(e => { log('Не смог прислать вопрос в личку:', e.message); return null; });
    if (msg) { a.dm = { ch: msg.channelId, msg: msg.id }; saveAsks(); }
  }
  async function askAction(id, action, answer) {
    const pi = asks.pending.findIndex(a => a.id === id), ai = asks.answered.findIndex(a => a.id === id);
    const a = pi >= 0 ? asks.pending[pi] : ai >= 0 ? asks.answered[ai] : null;
    if (!a) return false;
    if (action === 'delete') { if (pi >= 0) asks.pending.splice(pi, 1); else asks.answered.splice(ai, 1); log('Вопрос удалён'); }
    else if (action === 'answer') {
      const t = cleanText(answer, 800);
      if (!fingerprint(t).length) return false;
      a.a = t; a.at = Date.now();
      if (pi >= 0) { asks.pending.splice(pi, 1); asks.answered.unshift(a); }
      asks.answered.length = Math.min(asks.answered.length, 40);
      log('Ответ на вопрос опубликован');
    } else return false;
    saveAsks();
    if (a.dm) {
      const ch = await client.channels.fetch(a.dm.ch).catch(() => null);
      const msg = ch && await ch.messages.fetch(a.dm.msg).catch(() => null);
      if (msg) msg.edit({ content: action === 'delete' ? '🗑 Удалён' : '💬 Ответ на сайте: ' + a.a, components: action === 'delete' ? [] : askButtons(a.id) }).catch(() => {});
    }
    return true;
  }
  // ---------- реакции гостей на снимки и клипы ----------
  const REACT_PATH = path.join(dataDir, 'reactions-data.json');
  let reactStore = {};
  try { reactStore = JSON.parse(fs.readFileSync(REACT_PATH, 'utf8')) || {}; } catch (e) {}
  const momentOf = k => k[0] === 's' ? (cfg.shots === false ? [] : shotStore.list || []).find(s => 's:' + s.id === k) : (act.clips || []).find(c => 'c:' + c.id === k);
  const reacts = createReacts({
    store: reactStore, guard: { allow: (...a) => guard.allow(...a) }, exists: k => !!momentOf(k), isGuest: vid => !!(vis.seen && Object.hasOwn(vis.seen, vid)),
    save: () => { try { fs.writeFileSync(REACT_PATH, JSON.stringify(reactStore)); } catch (e) { log('Реакции не сохранил —', e.message); } },
  });
  function onReact(m) {
    if (!reacts.take(m)) return;
    revDirty = true; schedule();
    const x = momentOf(m.k), face = { fire: '🔥', lol: '😂', dead: '💀' }[m.r];
    if (face) emit('visit', { text: `${face} на ${m.k[0] === 's' ? 'снимок' : 'клип'}${x.text || x.char || x.game ? ': ' + (x.text || x.char || x.game) : ''}`, time: Date.now() });
  }
  function reviewsFile() {
    return JSON.stringify({ updated: Date.now(), reacts: reacts.siteData(), asks: asks.answered.map(({ id, q, a, qt, at }) => ({ id, q, a, qt, at })), reviews: rev.approved.map(({ id, repo, stars, text, name, time, reply }) => ({ id, repo, stars, text, name, time, reply: reply || undefined })) });
  }
  const starsTxt = n => '★'.repeat(n) + '☆'.repeat(5 - n);
  function reviewButtons(id, approved = false) {
    const b = [];
    if (!approved) b.push(new ButtonBuilder().setCustomId('rv:approve:' + id).setLabel('Опубликовать').setStyle(ButtonStyle.Success));
    b.push(new ButtonBuilder().setCustomId('rv:reply:' + id).setLabel(approved ? 'Ответить' : 'Опубликовать и ответить').setStyle(ButtonStyle.Primary));
    b.push(new ButtonBuilder().setCustomId('rv:delete:' + id).setLabel('Удалить').setStyle(ButtonStyle.Danger));
    return [new ActionRowBuilder().addComponents(...b)];
  }
  const findRev = id => rev.pending.find(r => r.id === id) || rev.approved.find(r => r.id === id) || null;
  // Ответ автора под отзывом на сайте. Неопубликованный отзыв при ответе публикуется. Пустой текст — убрать ответ.
  async function reviewReply(id, text) {
    const pi = rev.pending.findIndex(r => r.id === id);
    if (pi >= 0) { const [r] = rev.pending.splice(pi, 1); rev.approved.unshift(r); log(`Отзыв на ${r.repo} опубликован`); }
    const r = rev.approved.find(x => x.id === id);
    if (!r) return false;
    const t = cleanText(text, 500);
    if (fingerprint(t).length) { r.reply = { text: t, time: Date.now() }; log(`Ответ на отзыв (${r.repo}) опубликован`); }
    else { delete r.reply; log(`Ответ на отзыв (${r.repo}) убран`); }
    saveRev();
    if (r.dm) {
      const ch = await client.channels.fetch(r.dm.ch).catch(() => null);
      const msg = ch && await ch.messages.fetch(r.dm.msg).catch(() => null);
      if (msg) msg.edit({ content: r.reply ? `✅ Опубликован · 💬 твой ответ: ${r.reply.text}` : '✅ Опубликован на сайте', components: reviewButtons(r.id, true) }).catch(() => {});
    }
    return true;
  }
  async function ownerDM() {
    const me = await client.users.fetch(String(cfg.ownerId)).catch(() => null);
    return me ? me.createDM().catch(() => null) : null;
  }
  async function onReview(m) {
    const repo = String(m.repo || '').trim();
    const stars = Math.round(+m.stars);
    const text = cleanText(m.text, 600);
    const name = cleanLine(m.name, 40) || 'Аноним';
    const vid = m.vid;
    if (!/^[\w.-]{1,60}$/.test(repo) || !(stars >= 1 && stars <= 5) || fingerprint(text).length < 3) return;
    if (vid && [...rev.pending, ...rev.approved].some(r => r.vid === vid && r.repo === repo)) return log(`Отзыв на ${repo}: повтор с того же браузера, пропускаю`);
    const fp = fingerprint(text);
    if ([...rev.pending, ...rev.approved].some(r => fingerprint(r.text) === fp)) return log(`Отзыв на ${repo}: такой текст уже есть, пропускаю`);
    if (rev.pending.length >= 50) return log('Отзывов на проверке слишком много (50), новые не принимаю — разбери очередь');
    if (!guard.allow('review') || !guard.allow('reviewDay')) return;
    const r = { id: crypto.randomBytes(5).toString('hex'), repo, stars, text, name, vid, time: Date.now() };
    rev.pending.unshift(r);
    saveRev();
    log(`Новый отзыв на ${repo}: ${starsTxt(stars)} от «${name}»`);
    emit('visit', { text: `Отзыв на ${repo}: ${starsTxt(stars)}`, time: Date.now() });
    const dm = await ownerDM();
    if (!dm) return;
    const msg = await dm.send({
      embeds: [new EmbedBuilder().setColor(0xffd36b).setTitle(`Новый отзыв · ${repo}`).setDescription(`${starsTxt(stars)}\n\n${text}`)
        .setFooter({ text: `${name} · появится на сайте после одобрения` }).setTimestamp(new Date(r.time))],
      components: reviewButtons(r.id),
    }).catch(e => { log('Не смог прислать отзыв в личку:', e.message); return null; });
    if (msg) { r.dm = { ch: msg.channelId, msg: msg.id }; saveRev(); }
  }
  async function reviewAction(id, action) {
    const pi = rev.pending.findIndex(r => r.id === id), ai = rev.approved.findIndex(r => r.id === id);
    const r = pi >= 0 ? rev.pending[pi] : ai >= 0 ? rev.approved[ai] : null;
    if (!r) return false;
    if (action === 'approve' && pi >= 0) { rev.pending.splice(pi, 1); rev.approved.unshift(r); log(`Отзыв на ${r.repo} опубликован`); }
    else if (action === 'delete') { if (pi >= 0) rev.pending.splice(pi, 1); else rev.approved.splice(ai, 1); log(`Отзыв на ${r.repo} удалён`); }
    else return false;
    saveRev();
    if (r.dm) {                                // убрать кнопки в личке
      const ch = await client.channels.fetch(r.dm.ch).catch(() => null);
      const msg = ch && await ch.messages.fetch(r.dm.msg).catch(() => null);
      if (msg) msg.edit({ content: action === 'approve' ? '✅ Опубликован на сайте' : '🗑 Удалён', components: action === 'approve' ? reviewButtons(r.id, true) : [] }).catch(() => {});
    }
    return true;
  }

  function visitorsFile() {
    const d = today();
    return JSON.stringify({
      updated: Date.now(),
      stats: { total: vis.total, today: vis.days[d] || 0, bySourceToday: vis.srcDays[d] || {}, who: vis.who || {} },
      guests: vis.guests.slice(0, 60),
    });
  }
  function siteInfo() {
    return {
      friends: friendList().map(f => ({ id: String(f.id), name: f.name || '' })),
      discordClientId: cfg.discordClientSecret && client.application ? client.application.id : null,
      telegramBot: cfg.telegramBotToken && cfg.telegramBotName ? cfg.telegramBotName.replace(/^@/, '') : null,
      inbox: inboxUrl(),        // куда сайт шлёт заходы, отзывы и вопросы (вебхук скрытого канала)
    };
  }

  let lastUsersJson = '';
  let lastSent = 0;
  let timer = null;

  // То же занятие с началом/концом в пределах 3 секунд от уже опубликованных — берём опубликованные.
  let steadyTs = new Map();
  function steady(users) {
    const next = new Map();
    for (const [id, u] of Object.entries(users)) for (const a of (u && u.activities) || []) {
      if (!a.timestamps) continue;
      const key = [id, a.type, a.name, a.details, a.state].join('|');
      const was = steadyTs.get(key);
      for (const k of ['start', 'end'])
        if (was && a.timestamps[k] && was[k] && Math.abs(a.timestamps[k] - was[k]) <= 3000) a.timestamps[k] = was[k];
      next.set(key, { start: a.timestamps.start, end: a.timestamps.end });
    }
    steadyTs = next;
  }

  // Публикации идут строго по одной: два одновременных PATCH дают у GitHub ошибку 409.
  let busy = null, busyAt = 0, again = null, conflicts = 0;
  async function publish(force = false, online = true) {
    if (Date.now() < nextAllowed && online) { schedule(); return; }
    if (busy && Date.now() - busyAt > 90_000) { log('Запись в gist зависла, начинаю заново'); busy = null; }
    if (busy) {
      again = { force: (again && again.force) || force, online };
      return busy;
    }
    busyAt = Date.now();
    busy = doPublish(force, online).finally(() => { busy = null; });
    await busy;
    if (again) { const a = again; again = null; await publish(a.force, a.online); }
  }
  async function rotateGist(files) {
    const old = cfg.gistId;
    log('Gist перестал принимать обновления, создаю новый (сайт найдёт его сам)');
    cfg.gistId = '';
    await ensureGist(files);
    if (old) await gh('DELETE', `/gists/${old}`).then(() => log('Старый gist удалён')).catch(e => log('Старый gist не удалил:', e.message));
  }
  async function doPublish(force, online) {
    const users = buildUsers();
    logOwner(users);
    if (users[cfg.ownerId]) users[cfg.ownerId] = privacy(users[cfg.ownerId]);
    {
      // Игра из Steam добавляется, даже если в статусе уже есть другая «Играет»
      // (например, карточка NekoBoxP3R из Music → Discord), и встаёт первой — фон берётся от неё.
      const sa = steamActivity(), u = users[cfg.ownerId];
      if (sa && u && !u.activities.some(a => a.type === 0 && a.name.toLowerCase() === sa.name.toLowerCase())) {
        let i = u.activities.findIndex(a => a.type === 0);
        if (i < 0) i = u.activities.findIndex(a => a.vpn);        // игра — перед карточкой VPN
        if (i < 0) u.activities.push(sa); else u.activities.splice(i, 0, sa);
      }
    }
    {
      const u = users[cfg.ownerId];
      if (u) { pollRoblox(u.activities.some(isRoblox)); u.activities.forEach(a => rbx.enrich(a)); }
    }
    steady(users);
    if (online) ogLive.tick({ user: users[cfg.ownerId], act }).catch(() => {});
    trackMusic(users[cfg.ownerId]);
    try {
      trackShinri(users[cfg.ownerId]);
      // для таймера стадии на сайте: когда начались матч и текущая стадия
      const cur = shTracker.current(), sa = users[cfg.ownerId] && users[cfg.ownerId].activities.find(shinri.isShinri);
      if (cur && sa) Object.assign(sa, { shinri: cur });
    } catch (e) { log('Shinri:', e.message); }
    emit('people', { users, friends: friendList(), hide: hide() });
    const voice = voiceInfo();
    const usersJson = JSON.stringify([users, voice]);
    if (!force && usersJson === lastUsersJson && !visDirty && !actDirty && !revDirty) return;
    const files = { [FILE]: JSON.stringify({ updated: Date.now(), bot: online, site: siteInfo(), users, voice: online ? voice : null }) };
    if (visDirty || force) files[VFILE] = visitorsFile();
    if (actDirty || force) files[AFILE] = activityFile();
    if (revDirty || force) files[RFILE] = reviewsFile();
    if (mediaDirty || force) files['telegram-media.json'] = JSON.stringify(tgMedia);
    // в новый gist (первый или взамен заблокированного) — все файлы: иначе копии фото Telegram и отзывы
    // пропадали, пока не поменяются сами, а сайт по tgMediaV искал telegram-media.json и не находил
    const full = () => {
      files[VFILE] = files[VFILE] || visitorsFile();
      files[AFILE] = files[AFILE] || activityFile();
      files[RFILE] = files[RFILE] || reviewsFile();
      if (tgMedia.v && !files['telegram-media.json']) files['telegram-media.json'] = JSON.stringify(tgMedia);
    };
    try {
      if (!cfg.gistId){ full(); await ensureGist(files); }
      else {
        for (let attempt = 0; ; attempt++) {
          try {
            await gh('PATCH', `/gists/${cfg.gistId}`, { files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, { content: v }])) });
            conflicts = 0;
            break;
          } catch (e) {
            if (!/GitHub 409/.test(e.message)) throw e;
            if (attempt < 2) { await new Promise(r => setTimeout(r, 4000 * (attempt + 1))); continue; }
            if (++conflicts >= 3) {
              conflicts = 0;
              full();
              await rotateGist(files);
              break;
            }
            throw e;
          }
        }
      }
      lastUsersJson = usersJson;
      visDirty = false;
      actDirty = false;
      revDirty = false;
      mediaDirty = false;
      lastSent = Date.now();
      errStreak = 0; nextAllowed = 0;
      emit('gist', { state: 'ok', text: 'обновлено ' + new Date().toLocaleTimeString('ru-RU') + (rate ? ` · запросов осталось ${rate.remaining} из ${rate.limit}` : ''), id: cfg.gistId });
      emit('visitors', JSON.parse(visitorsFile()));
    } catch (e) {
      lastSent = Date.now();
      errStreak++;
      if (e.rateLimitUntil) {
        nextAllowed = e.rateLimitUntil;
        log(`GitHub ограничил запросы: ${e.rateLimitWhy || 'причину не назвал'}. Сайт не обновляется до ${hhmm(nextAllowed)}`);
        emit('gist', { state: 'error', text: `GitHub временно ограничил запросы — сайт показывает старое. Продолжу сам в ${hhmm(nextAllowed)}, данные не потеряются.` });
      } else {
        nextAllowed = Date.now() + Math.min(30_000 * 2 ** (errStreak - 1), 600_000);
        log('Не смог обновить gist:', e.message, `— повтор в ${hhmm(nextAllowed)}`);
        emit('gist', { state: 'error', text: /401/.test(e.message) ? 'токен GitHub не подходит (нужен classic с галочкой gist)' : e.message });
      }
      schedule();
    }
  }

  function schedule() {
    if (timer) return;
    const wait = Math.max(0, lastSent + MIN_GAP - Date.now(), nextAllowed - Date.now());
    timer = setTimeout(() => { timer = null; if (!stopped) publish(); }, wait);
  }

  // ---------- сообщения в Discord ----------
  let logChannel = null;
  let sentThisMinute = 0, minuteStart = Date.now(), skipped = 0;
  async function say(payload) {
    if (!logChannel) return;
    if (Date.now() - minuteStart > 60_000) {
      if (skipped) logChannel.send(`…и ещё ${skipped} заход(ов) за минуту, не стал спамить.`).catch(() => {});
      minuteStart = Date.now(); sentThisMinute = 0; skipped = 0;
    }
    if (++sentThisMinute > 15) { skipped++; return null; }
    try { return await logChannel.send(payload); } catch (e) { log(/Cannot send messages to this user|50007/.test(e.message) ? 'Не могу написать тебе в личку: в Discord закрыты сообщения от участников сервера (ПКМ по серверу → Настройки конфиденциальности → Личные сообщения)' : 'Не смог написать про гостя: ' + e.message); return null; }
  }

  const SRC_RU = visits.SRC_FROM;
  // Карточки заходов: по vid гостя — сообщение в Discord, чтобы дописать в него, что он делал и кто он.
  const visitCards = new Map();
  // Карточка гостя — картинкой. Рисуем по очереди (одно скрытое окно за раз); не вышло — обычная текстовая карточка.
  let drawQ = Promise.resolve(), drawNote = '';
  function drawCard(st) {
    const job = drawQ.then(() => renderHtml(visitcard.cardHtml(st), 1000, 'auto')).then(img => img.toPNG());
    drawQ = job.catch(() => {});
    return job;
  }
  async function cardPayload(st, embed, edit) {
    if (cfg.visitImage !== false) {
      try {
        const png = await drawCard(st);
        const name = `guest-${Date.now()}.png`;
        const e = { color: embed.color, title: embed.title, image: { url: 'attachment://' + name }, footer: embed.footer, timestamp: embed.timestamp };
        return Object.assign({ embeds: [new EmbedBuilder(e)], files: [new AttachmentBuilder(png, { name })] }, edit ? { attachments: [] } : {});
      } catch (e) { if (e.message !== drawNote) { drawNote = e.message; log('Карточка гостя картинкой не нарисовалась, шлю текстом:', e.message); } }
    }
    return Object.assign({ embeds: [new EmbedBuilder(embed)] }, edit ? { attachments: [], files: [] } : {});
  }
  function rememberCard(vid, msg, embed, st) {
    if (!vid || !msg) return;
    visitCards.set(vid, { msg, embed, st, at: Date.now(), edits: 0 });
    for (const [k, c] of visitCards) if (Date.now() - c.at > 6 * 3600_000) visitCards.delete(k);
  }
  // fn меняет текстовую карточку, patch — данные картинки (leave / who)
  async function editCard(vid, fn, patch) {
    const c = vid && visitCards.get(vid);
    if (!c || c.edits >= 8) return false;
    c.embed = fn(c.embed); c.edits++;
    if (c.st) Object.assign(c.st, patch);
    try { await c.msg.edit(await cardPayload(c.st || {}, c.embed, true)); return true; } catch (e) { return false; }
  }
  async function onVisit(m) {
    if (!guard.freshVisit(m.vid) || !guard.allow('visit')) return;
    const v = visits.cleanVisit(m);
    const d = today();
    vis.total++;
    vis.days[d] = (vis.days[d] || 0) + 1;
    vis.srcDays[d] = vis.srcDays[d] || {};
    vis.srcDays[d][v.src] = (vis.srcDays[d][v.src] || 0) + 1;
    for (const k of Object.keys(vis.days)) if (k < new Date(Date.now() - 40 * 864e5).toLocaleDateString('sv-SE')) { delete vis.days[k]; delete vis.srcDays[k]; }
    // сколько раз этот браузер уже заходил (по vid; до 3000 последних гостей)
    vis.seen = vis.seen || {};
    let prev = null;
    if (m.vid) {
      const was = vis.seen[m.vid];
      prev = { n: (was ? was.n : 0) + 1, first: was ? was.first : Date.now(), last: was ? was.last : 0 };
      vis.seen[m.vid] = { n: prev.n, first: prev.first, last: Date.now(), acc: was && was.acc };
      if (!vis.seen[m.vid].acc) delete vis.seen[m.vid].acc;
      const keys = Object.keys(vis.seen);
      if (keys.length > 3000) keys.sort((a, b) => vis.seen[a].last - vis.seen[b].last).slice(0, keys.length - 3000).forEach(k => delete vis.seen[k]);
    }
    saveVis();
    const stats = { today: vis.days[d], total: vis.total }, now = Date.now();
    const acc = (m.vid && vis.seen[m.vid] && vis.seen[m.vid].acc) || null;   // кто это — если уже отмечался с этого браузера
    const embed = visits.withAcc(visits.visitEmbed(v, stats, prev, now), acc);
    const st = { v, stats, prev, now, acc };
    const msg = await say(await cardPayload(st, embed));
    rememberCard(m.vid, msg, embed, st);
    const short = `${SRC_RU[v.src]} · ${[v.dev, v.br].filter(x => x && x !== '?').join(' ') || '?'}${prev && prev.n > 1 ? ` · ${prev.n}-й раз` : ''}`;
    log('Гость ' + short);
    emit('visit', { text: 'Зашли ' + short, time: Date.now() });
  }
  // Гость ушёл со страницы: сколько пробыл, что смотрел, что нажимал — дописываем в его карточку.
  async function onLeave(m) {
    if (!m.vid || !guard.allow('leave')) return;
    const l = visits.cleanLeave(m);
    if (l.dur < 1000) return;
    const ok = await editCard(m.vid, e => visits.withLeave(e, l), { leave: l });
    if (ok) log(`Гость пробыл ${visits.fmtDur(l.dur)}${l.secs.length ? ', смотрел: ' + l.secs.map(k => visits.SECTIONS[k]).join(', ') : ''}`);
  }

  const WHO_RU = { friend: 'Друг', acq: 'Знакомый', stranger: 'Незнакомец' };
  const WHO_EMO = { friend: '🫂', acq: '🤝', stranger: '👤' };
  const answered = new Set();
  async function onWho(m) {
    if (!WHO_RU[m.a]) return;
    const key = m.vid;
    if (key && answered.has(key)) return;            // один ответ с одного браузера за запуск
    if (!guard.allow('who')) return;
    if (key) answered.add(key);
    vis.who = vis.who || {};
    vis.who[m.a] = (vis.who[m.a] || 0) + 1;
    saveVis();
    // ответ на опрос — прямо в карточку захода; если карточки нет (бот перезапускался) — отдельной
    if (!(await editCard(m.vid, e => visits.withWho(e, m.a), { who: m.a }))) {
      const v = visits.cleanVisit(m);
      say({ embeds: [new EmbedBuilder({ color: 0x66e0ff, title: `${WHO_EMO[m.a]} Гость ответил, кто он тебе: ${WHO_RU[m.a]}`,
        description: `${visits.SRC[v.src].emo} ${SRC_RU[v.src]}${v.dev !== '?' ? ' · ' + v.dev : ''}`, timestamp: new Date().toISOString() })] });
    }
    log(`Опрос: ${WHO_RU[m.a]}`);
    emit('visit', { text: `Ответил на опрос: ${WHO_RU[m.a]}`, time: Date.now() });
  }

  const VIA_RU = { discord: 'Discord', telegram: 'Telegram', steam: 'Steam' };
  const okVid = vid => typeof vid === 'string' && /^[a-z0-9]{6,16}$/.test(vid) ? vid : '';
  // аккаунт, через который гость отметился, — запоминаем за его браузером и дописываем в карточку захода
  async function linkAcc(vid, g) {
    vid = okVid(vid); if (!vid) return;
    vis.seen = vis.seen || {};
    const s = vis.seen[vid] = vis.seen[vid] || { n: 1, first: Date.now(), last: Date.now() };
    s.acc = Object.assign({}, s.acc, { [g.via]: { id: String(g.id), name: g.name, handle: g.handle || '', url: g.url || null, avatar: g.avatar || null } });
    saveVis();
    await editCard(vid, e => visits.withAcc(e, s.acc), { acc: s.acc });
  }
  function addGuest(g, vid) {
    vis.guests = [g, ...vis.guests.filter(x => !(x.via === g.via && x.id === g.id))].slice(0, 100);
    saveVis();
    linkAcc(vid, g);
    const via = VIA_RU[g.via] || g.via;
    say({ embeds: [new EmbedBuilder().setColor(0x66e0ff).setTitle(`✅ ${g.name} отметился на сайте`)
      .setDescription(`через ${via}${g.handle ? ` · ${g.handle}` : ''}`).setThumbnail(g.avatar || null).setTimestamp(new Date())] });
    log(`Отметился ${g.name} (${via})`);
    emit('visit', { text: `${g.name} отметился через ${via}`, avatar: g.avatar, time: Date.now() });
  }

  // гость сам убрал отметку — подтвердив, что это он, тем же входом (Discord/Telegram)
  function removeGuest(via, id) {
    const before = vis.guests.length;
    vis.guests = vis.guests.filter(x => !(x.via === via && x.id === id));
    // убрал отметку — забываем и привязку аккаунта к его браузеру
    for (const s of Object.values(vis.seen || {})) if (s.acc && s.acc[via] && s.acc[via].id === id) delete s.acc[via];
    if (vis.guests.length === before) { saveVis(); return; }
    saveVis(); log(`Гость убрал свою отметку (${VIA_RU[via] || via})`);
  }

  const usedCodes = new Set();
  async function onDiscordLogin(code, remove = false, vid = '') {
    if (!cfg.discordClientSecret || typeof code !== 'string' || code.length > 100 || usedCodes.has(code)) return;
    usedCodes.add(code);
    try {
      const tr = await fetch('https://discord.com/api/v10/oauth2/token', {
        signal: AbortSignal.timeout(15_000),
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: client.application.id, client_secret: cfg.discordClientSecret,
          grant_type: 'authorization_code', code, redirect_uri: cfg.siteUrl || 'https://severeclaw.github.io/' }),
      });
      const tok = await tr.json();
      if (!tok.access_token) return log('Discord-отметка не прошла:', JSON.stringify(tok).slice(0, 200));
      const u = await (await fetch('https://discord.com/api/v10/users/@me', { signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${tok.access_token}` } })).json();
      if (!u.id) return;
      if (remove) return removeGuest('discord', String(u.id));
      addGuest({ via: 'discord', id: u.id, name: cleanLine(u.global_name, 60) || u.username, handle: '@' + u.username,
        avatar: u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(u.id) >> 22n) % 6n)}.png`,
        url: `https://discord.com/users/${u.id}`, time: Date.now() }, vid);
    } catch (e) { log('Discord-отметка: ошибка', e.message); }
  }

  function onTelegramLogin(user, remove = false, vid = '') {
    if (!cfg.telegramBotToken || !user || typeof user !== 'object' || !user.hash) return;
    const { hash, ...data } = user;
    const check = Object.keys(data).sort().map(k => `${k}=${data[k]}`).join('\n');
    const secret = crypto.createHash('sha256').update(cfg.telegramBotToken).digest();
    const hmac = crypto.createHmac('sha256', secret).update(check).digest('hex');
    if (hmac !== hash) return log('Telegram-отметка с неверной подписью, пропускаю');
    if (Date.now() / 1000 - Number(data.auth_date) > 86400) return log('Telegram-отметка устарела, пропускаю');
    if (remove) return removeGuest('telegram', String(data.id));
    const name = cleanLine([data.first_name, data.last_name].filter(Boolean).join(' '), 60) || data.username || 'Гость';
    addGuest({ via: 'telegram', id: String(data.id), name, handle: data.username ? '@' + data.username : '',
      avatar: data.photo_url || null, url: data.username ? `https://t.me/${data.username}` : null, time: Date.now() }, vid);
  }

  // Steam: сайт принёс ответ Steam OpenID — спрашиваем у самого Steam, настоящий ли он, и берём открытый профиль
  const usedNonces = new Set();
  async function onSteamLogin(oid, remove = false, vid = '') {
    const r = visits.steamOpenid(oid, cfg.siteUrl || 'https://severeclaw.github.io/');
    if (!r || usedNonces.has(r.nonce)) return;
    usedNonces.add(r.nonce); if (usedNonces.size > 500) usedNonces.clear();
    try {
      const ok = await (await fetch('https://steamcommunity.com/openid/login', { method: 'POST', signal: AbortSignal.timeout(15_000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: r.body })).text();
      if (!/is_valid\s*:\s*true/.test(ok)) return log('Steam-отметка: Steam не подтвердил вход, пропускаю');
      if (remove) return removeGuest('steam', r.steamid);
      let p = { name: '', avatar: null, custom: '' };
      try { p = visits.steamXml(await (await fetch(`https://steamcommunity.com/profiles/${r.steamid}/?xml=1`, { signal: AbortSignal.timeout(15_000) })).text()); } catch (e) {}
      addGuest({ via: 'steam', id: r.steamid, name: p.name || 'Steam ' + r.steamid.slice(-4), handle: p.custom || r.steamid,
        avatar: p.avatar, url: p.custom ? `https://steamcommunity.com/id/${p.custom}` : `https://steamcommunity.com/profiles/${r.steamid}`, time: Date.now() }, vid);
    } catch (e) { log('Steam-отметка: ошибка', e.message); }
  }

  // ---------- приём событий с сайта ----------
  // Одно событие может прийти дважды (вебхук и ntfy) — у каждого свой id «e» с сайта.
  const seenEid = new Map();
  function freshEid(e) {
    if (!e) return true;
    e = String(e).slice(0, 24);
    if (seenEid.has(e)) return false;
    seenEid.set(e, Date.now());
    if (seenEid.size > 3000) for (const k of [...seenEid.keys()].slice(0, 1000)) seenEid.delete(k);
    return true;
  }
  function dispatch(m) {
    if (!freshEid(m.e)) return;
    if (m.t === 'visit') onVisit(m);
    else if (m.t === 'leave') onLeave(m);
    else if (m.t === 'who') onWho(m);
    else if (m.t === 'review') onReview(m);
    else if (m.t === 'ask') onAsk(m);
    else if (m.t === 'react') onReact(m);
    else if ((m.t === 'login' || m.t === 'logout') && (m.via === 'discord' || m.via === 'telegram' || m.via === 'steam')) {
      if (!guard.allow('login')) return;
      const rm = m.t === 'logout';
      if (m.via === 'discord') onDiscordLogin(m.code, rm, m.vid);
      else if (m.via === 'steam') onSteamLogin(m.oid, rm, m.vid);
      else onTelegramLogin(m.user, rm, m.vid);
    }
  }

  // Основной путь (с 16.12.2026): ntfy.sh больше не принимает сообщения со страниц других сайтов.
  // Сайт шлёт события в вебхук скрытого канала #cybersite-inbox на твоём сервере; бот читает их
  // через сам вебхук (Message Content Intent не нужен) и сразу стирает. Удалят вебхук — бот сделает новый.
  let inbox = null, inboxChannelId = null, inboxBusy = null, inboxTimer = null, inboxWarned = '';
  const takenMsgs = new Set();
  function inboxUrl() { return inbox ? `https://discord.com/api/webhooks/${inbox.id}/${inbox.token}` : null; }
  async function findInboxChannel() {
    const want = String(cfg.inboxChannel || '').trim().match(/(\d{17,20})\s*$/);
    if (want) { const ch = await client.channels.fetch(want[1]).catch(() => null); if (ch && ch.isTextBased() && ch.guildId) return ch; }
    await guild.channels.fetch().catch(() => {});
    const found = guild.channels.cache.find(c => c.type === ChannelType.GuildText && c.name === 'cybersite-inbox');
    if (found) return found;
    try {
      const ch = await guild.channels.create({
        name: 'cybersite-inbox', type: ChannelType.GuildText,
        topic: 'Служебный канал CyberSite: сюда сайт присылает заходы, отзывы и вопросы. Бот читает и сразу стирает.',
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.MentionEveryone] },
          { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageWebhooks, PermissionFlagsBits.SendMessages] },
        ],
      });
      log('Создал скрытый канал #cybersite-inbox — через него сайт присылает гостей, отзывы и вопросы');
      return ch;
    } catch (e) {
      // нет права «Управлять каналами» — запасной вариант: канал с клипами (сообщения там не задерживаются)
      const alt = clipsChannelIds()[0] && await client.channels.fetch(clipsChannelIds()[0]).catch(() => null);
      if (alt) return alt;
      throw new Error('не могу создать канал (' + e.message + ')');
    }
  }
  function setupInbox(recreate = false) {
    if (inboxBusy) return inboxBusy;
    inboxBusy = (async () => {
      if (!guild) return;
      try {
        const ch = await findInboxChannel();
        const hooks = await ch.fetchWebhooks();
        let hook = [...hooks.values()].find(h => h.token && h.owner && h.owner.id === client.user.id && h.name === 'CyberSite · сайт') || null;
        if (hook && recreate) { await hook.delete('вебхук сайта пересоздаётся').catch(() => {}); hook = null; }
        if (!hook) hook = await ch.createWebhook({ name: 'CyberSite · сайт', reason: 'приём событий с сайта severeclaw.github.io' });
        const changed = !inbox || inbox.id !== hook.id;
        inbox = hook; inboxChannelId = ch.id; inboxWarned = '';
        if (changed) {
          log(`Слушаю сайт через вебхук в #${ch.name}`);
          emit('ntfy', { state: 'ok', text: 'сайт подключён' });
          visDirty = true; schedule();                   // адрес вебхука уходит на сайт в presence.json
        }
        await sweepInbox();
      } catch (e) {
        const note = /Missing Permissions|50013/.test(e.message) ? 'боту не хватает прав «Управлять вебхуками» (и «Управлять каналами», чтобы создать #cybersite-inbox). Выдай их роли бота или укажи готовый канал в настройках.' : e.message;
        if (note !== inboxWarned) { inboxWarned = note; log('Приём событий с сайта не работает:', note); emit('ntfy', { state: 'error', text: 'сайт не подключён: ' + note }); }
      }
    })().finally(() => { inboxBusy = null; });
    return inboxBusy;
  }
  async function takeInbox(id) {
    if (!inbox || takenMsgs.has(id)) return;
    takenMsgs.add(id);
    if (takenMsgs.size > 2000) for (const k of [...takenMsgs].slice(0, 1000)) takenMsgs.delete(k);
    let msg;
    try { msg = await inbox.fetchMessage(id); }
    catch (e) { if (e.code === 10015) { inbox = null; setupInbox(); } return; }
    inbox.deleteMessage(id).catch(() => {});
    const raw = String(msg.content || '').trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
    const m = guard.parse(raw);
    if (m) dispatch(m);
  }
  async function sweepInbox() {
    if (!inbox || !inboxChannelId) return;
    const ch = await client.channels.fetch(inboxChannelId).catch(() => null); if (!ch) return;
    const list = await ch.messages.fetch({ limit: 100 }).catch(() => null); if (!list) return;
    const mine = [...list.values()].filter(x => x.webhookId === inbox.id).sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    for (const x of mine) await takeInbox(x.id);
  }

  // ---------- старый путь: ntfy (подписка работает; публиковать с сайта ntfy.sh больше не даёт) ----------
  const FLOOD_RU = { react: 'реакций', reactItem: 'реакций на один снимок', reactNew: 'реакций от незнакомых браузеров', visit: 'заходов', who: 'ответов на опрос', review: 'отзывов', reviewDay: 'отзывов сверх суточного лимита', login: 'попыток отметиться', leave: 'уходов', ask: 'вопросов', askDay: 'вопросов сверх суточного лимита' };
  const guard = createGuard({ onFlood: (by, total) => {
    const parts = Object.entries(by).map(([k, n]) => `${FLOOD_RU[k] || k}: ${n}`).join(', ');
    log(`Похоже, в канал сайта шлют спам — отбросил лишнее (${parts})`);
    emit('visit', { text: `Отброшен спам: ${total} событий`, time: Date.now() });
    say(`⚠️ В канал сайта пришло слишком много событий сразу, лишнее не засчитал (${parts}). Если это повторяется, кто-то шлёт их не с сайта.`);
  } });
  const TOPIC = cfg.ntfyTopic || 'sc-site-u1bacv0rngvi2x';
  let ntfySince = cfg.ntfySince || '1h', ntfyOnce = false, ntfyFails = 0;
  async function listen() {
    while (!stopped) {
      try {
        ntfyAbort = new AbortController();
        const ab = ntfyAbort;
        let idle = setTimeout(() => ab.abort(), 120_000);
        const r = await fetch(`https://ntfy.sh/${TOPIC}/json?since=${encodeURIComponent(ntfySince)}`, { signal: ntfyAbort.signal });
        if (!r.ok) throw new Error('ntfy ' + r.status);
        if (!ntfyOnce) { ntfyOnce = true; log('Слушаю и старый канал ntfy (на случай, если ntfy.sh снова разрешит сайтам писать)'); }
        ntfyFails = 0;
        let buf = '';
        const dec = new TextDecoder();
        for await (const chunk of r.body) {
          clearTimeout(idle); idle = setTimeout(() => ab.abort(), 120_000);
          buf += dec.decode(chunk, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i); buf = buf.slice(i + 1);
            if (!line.trim()) continue;
            let ev; try { ev = JSON.parse(line); } catch (e) { continue; }
            if (ev.event !== 'message') continue;
            ntfySince = ev.id;
            if (cfg.ntfySince !== ev.id) { cfg.ntfySince = ev.id; saveCfg(); }
            const m = guard.parse(ev.message);
            if (m) dispatch(m);
          }
        }
        throw new Error('соединение закрыто');
      } catch (e) {
        if (stopped) return;
        if (++ntfyFails % 30 === 1) log('ntfy:', e.message, '— переподключаюсь (это запасной канал, основной — вебхук)');
        await new Promise(r => setTimeout(r, Math.min(300_000, 10_000 * ntfyFails)));
      }
    }
  }

  // Ссылка, по которой бота можно добавить на сервер, и список серверов, где он уже есть, —
  // их показывают «Настройки» рядом с полем «ID сервера».
  const inviteUrl = () => client.user ? `https://discord.com/oauth2/authorize?client_id=${client.user.id}&scope=bot&permissions=0` : '';
  const emitGuilds = () => emit('guilds', {
    invite: inviteUrl(),
    current: guild ? guild.id : null,
    list: [...client.guilds.cache.values()].map(g => ({ id: g.id, name: g.name })),
  });

  client.once(Events.ClientReady, async () => {
    guild = client.guilds.cache.get(String(cfg.guildId))
      || await client.guilds.fetch(String(cfg.guildId)).catch(() => null);
    if (!guild) {
      const list = [...client.guilds.cache.values()];
      log(`Сервера ${cfg.guildId} среди серверов бота нет. Бот состоит на: ${list.map(g => `${g.name} (${g.id})`).join(', ') || 'ни одном'}`);
      // Сам на другой сервер не переключаемся: в «Настройках» его можно выбрать в один клик,
      // а когда бота пригласят на нужный, он подключится сам (GuildCreate ниже).
      const text = `Бота нет на сервере ${cfg.guildId}. Пригласи его: «Настройки» → «Пригласить бота на сервер», статусы заработают сами.`
        + (list.length ? ` Или выбери там сервер, где бот уже есть: ${list.map(g => `«${g.name}»`).join(', ')}.` : '');
      log('Ссылка, чтобы пригласить бота:', inviteUrl());
      emitGuilds();
      emit('discord', { state: 'error', text });
      return;
    }
    emitGuilds();
    await guild.members.fetch({ user: IDS, withPresences: true }).catch(e => log('fetch members:', e.message));
    const missing = IDS.filter(id => !guild.members.cache.has(id));
    log(`Вошёл как ${client.user.tag}, сервер «${guild.name}». Слежу за ${IDS.length - missing.length} из ${IDS.length}.`);
    emit('discord', { state: 'ok', text: `${client.user.tag} · ${guild.name}`, tracked: IDS.length - missing.length, total: IDS.length, missing });
    if (missing.length) log('Нет на сервере (их статус не будет виден):', missing.join(', '));
    // Куда писать про гостей: в личку (по умолчанию), в канал или никуда.
    const where = cfg.notify || 'dm';
    if (where === 'dm') {
      const me = await client.users.fetch(String(cfg.ownerId)).catch(() => null);
      logChannel = me ? await me.createDM().catch(() => null) : null;
      if (logChannel) log(`Про гостей пишу тебе в личку (${me.username})`);
      else log('Не смог открыть личку с тобой — про гостей пишу только сюда');
    } else if (where === 'channel' && /^\d{17,20}$/.test(String(cfg.logChannelId || '').trim())) {
      logChannel = await client.channels.fetch(String(cfg.logChannelId)).catch(() => null);
      if (!logChannel || !logChannel.isTextBased()) { log('Не нашёл канал для гостей — пишу только сюда'); logChannel = null; }
      else log(`Про гостей пишу в #${logChannel.name}`);
    } else log('Про гостей в Discord не пишу (выключено в настройках)');
    await client.application.fetch().catch(() => {});
    await publish(true);
    hbTimer = setInterval(() => publish(true), HEARTBEAT);
    emit('reviews', rev); emit('asks', asks);
    guardTimer = setInterval(() => guard.report(), 5 * 60_000);
    gameTimer = setInterval(gameTick, 60_000); gameTick();
    ytTimer = setInterval(fetchYouTube, 30 * 60_000); setTimeout(fetchYouTube, 8_000);
    animeTimer = setInterval(fetchAnime, 30 * 60_000); setTimeout(fetchAnime, 10_000); watchTimer = setInterval(watchTick, 60_000);
    tgTimer = setInterval(fetchTelegram, 10 * 60_000); setTimeout(fetchTelegram, 12_000);
    steamTimer = setInterval(fetchSteam, 30 * 60_000); setTimeout(fetchSteam, 16_000);
    steamNowTimer = setInterval(fetchSteamNow, 180_000); setTimeout(fetchSteamNow, 6_000);
    aboutShots(); shotsTimer = setInterval(syncShots, 20_000); setTimeout(syncShots, 8_000);
    commitsTimer = setInterval(fetchCommits, 20 * 60_000); setTimeout(fetchCommits, 20_000);
    shinriTimer = setInterval(() => { fetchShinriProfile(); fetchShinriServers(); fetchShinriKills(); }, 20 * 60_000); setTimeout(fetchShinriProfile, 24_000); setTimeout(fetchShinriServers, 30_000); setTimeout(fetchShinriKills, 45_000);
    clipsTimer = setInterval(fetchClips, 10 * 60_000); setTimeout(fetchClips, 10_000); setTimeout(backfillHubs, 6_000);
    progTimer = setInterval(fetchPrograms, 60 * 60_000); setTimeout(fetchPrograms, 35_000);
    runTimer = setInterval(checkRunning, 60_000); setTimeout(checkRunning, 4_000);
    setupInbox(); inboxTimer = setInterval(() => setupInbox(), 5 * 60_000);
    listen();
  });

  client.on(Events.InteractionCreate, async i => {
    // ответ из окна ввода
    if (i.isModalSubmit() && i.customId.startsWith('rvm:')) {
      if (i.user.id !== String(cfg.ownerId)) return;
      const id = i.customId.slice(4), text = i.fields.getTextInputValue('text');
      const ok = await reviewReply(id, text);
      return i.reply({ content: !ok ? 'Этого отзыва уже нет.' : fingerprint(cleanText(text, 500)).length ? '💬 Ответ появится на сайте через минуту.' : 'Ответ убран.', ephemeral: true }).catch(() => {});
    }
    if (i.isModalSubmit() && i.customId.startsWith('askm:')) {
      if (i.user.id !== String(cfg.ownerId)) return;
      const ok = await askAction(i.customId.slice(5), 'answer', i.fields.getTextInputValue('text'));
      return i.reply({ content: ok ? '💬 Ответ появится на сайте через минуту.' : 'Этого вопроса уже нет или ответ пустой.', ephemeral: true }).catch(() => {});
    }
    if (i.isButton() && i.customId.startsWith('ask:')) {
      if (i.user.id !== String(cfg.ownerId)) return i.reply({ content: 'Это может сделать только владелец сайта.', ephemeral: true }).catch(() => {});
      const [, action, id] = i.customId.split(':');
      const a = asks.pending.find(x => x.id === id) || asks.answered.find(x => x.id === id);
      if (!a) return i.update({ content: 'Этого вопроса уже нет.', components: [] }).catch(() => {});
      if (action === 'delete') { await askAction(id, 'delete'); return i.update({ content: '🗑 Удалён', components: [] }).catch(() => {}); }
      const input = new TextInputBuilder().setCustomId('text').setLabel('Твой ответ').setStyle(TextInputStyle.Paragraph).setMaxLength(800).setRequired(true);
      if (a.a) input.setValue(a.a);
      return i.showModal(new ModalBuilder().setCustomId('askm:' + id).setTitle('Ответ на вопрос').addComponents(new ActionRowBuilder().addComponents(input))).catch(e => log('Окно ответа не открылось:', e.message));
    }
    if (!i.isButton() || !i.customId.startsWith('rv:')) return;
    if (i.user.id !== String(cfg.ownerId)) return i.reply({ content: 'Это может сделать только владелец сайта.', ephemeral: true }).catch(() => {});
    const [, action, id] = i.customId.split(':');
    if (action === 'reply') {
      const r = findRev(id);
      if (!r) return i.reply({ content: 'Этого отзыва уже нет.', ephemeral: true }).catch(() => {});
      const input = new TextInputBuilder().setCustomId('text').setLabel(`Ответ на отзыв · ${r.repo}`.slice(0, 45)).setStyle(TextInputStyle.Paragraph)
        .setMaxLength(500).setRequired(false).setPlaceholder('Пусто — убрать ответ');
      if (r.reply && r.reply.text) input.setValue(r.reply.text);
      return i.showModal(new ModalBuilder().setCustomId('rvm:' + id).setTitle('Ответ на сайте').addComponents(new ActionRowBuilder().addComponents(input))).catch(e => log('Окно ответа не открылось:', e.message));
    }
    const ok = await reviewAction(id, action);
    await i.update({ content: !ok ? 'Этого отзыва уже нет.' : action === 'approve' ? '✅ Опубликован на сайте' : '🗑 Удалён',
      components: ok && action === 'approve' ? reviewButtons(id, true) : [] }).catch(() => {});
  });
  client.on(Events.VoiceStateUpdate, (o, n) => {
    if (!guild || (n.guild && n.guild.id !== guild.id)) return;
    const mine = voiceChan;
    if (n.id === cfg.ownerId || o.channelId === mine || n.channelId === mine) schedule();
  });
  // новый клип в канале MidnightClips — обновить «Моменты» сразу, не дожидаясь проверки раз в 10 минут
  client.on(Events.MessageCreate, m => {
    if (inbox && m.webhookId === inbox.id) { takeInbox(m.id); return; }
    if (m.webhookId && clipChannels().includes(m.channelId)) setTimeout(fetchClips, 5_000);
  });
  client.on(Events.WebhooksUpdate, ch => { if (ch && ch.id === inboxChannelId) setupInbox(); });
  client.on(Events.PresenceUpdate, (_old, p) => { if (p.guild && p.guild.id === guild?.id && IDS.includes(p.userId)) schedule(); });
  client.on(Events.UserUpdate, (_old, u) => { if (IDS.includes(u.id)) schedule(); });
  client.on(Events.GuildMemberAdd, m => { if (IDS.includes(m.id)) schedule(); });
  client.on(Events.GuildMemberRemove, m => { if (IDS.includes(m.id)) schedule(); });
  // Бота пригласили на сервер, которого ждали, — перезапускаемся и начинаем следить там.
  client.on(Events.GuildCreate, g => {
    emitGuilds();
    if (!guild && !stopped && g.id === String(cfg.guildId)) {
      log(`Бот добавлен на сервер «${g.name}» — подключаюсь к нему`);
      restart();
    }
  });
  // Сервер удалили или бота с него выгнали — перезапуск покажет, что делать дальше.
  client.on(Events.GuildDelete, g => {
    emitGuilds();
    if (guild && g.id === guild.id && !stopped) { log(`Бота больше нет на сервере «${guild.name}»`); restart(); }
  });


  async function start() {
    emit('discord', { state: 'connecting', text: 'подключаюсь…' });
    try {
      await client.login(cfg.discordToken);
    } catch (e) {
      const m = (e.code || '') + ' ' + e.message;
      let text = e.message;
      if (/disallowed intents/i.test(m)) text = 'Включи в Developer Portal → Bot: PRESENCE INTENT и SERVER MEMBERS INTENT и сохрани.';
      else if (/invalid token|TokenInvalid|401/i.test(m)) text = 'Discord говорит, что токен неверный. Нажми Reset Token на вкладке Bot и вставь новый.';
      else if (/ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|connect/i.test(m)) text = 'Нет связи с Discord. Включи VPN в режиме TUN.';
      log('Не смог войти в Discord:', e.message);
      emit('discord', { state: 'error', text });
      throw new Error(text);
    }
  }

  async function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(hbTimer);
    clearInterval(gameTimer);
    clearInterval(guardTimer);
    clearInterval(ytTimer); clearInterval(animeTimer); clearInterval(watchTimer);
    clearInterval(tgTimer);
    clearInterval(steamTimer);
    clearInterval(steamNowTimer);
    clearInterval(shotsTimer); clearInterval(commitsTimer); clearInterval(shinriTimer); clearInterval(clipsTimer); clearInterval(progTimer); clearInterval(runTimer); clearInterval(inboxTimer);
    try { gameTick(); } catch (e) {}
    clearTimeout(timer);
    if (ntfyAbort) ntfyAbort.abort();
    try { if (guild) await publish(true, false); } catch (e) {}
    client.destroy();
    emit('discord', { state: 'off', text: 'остановлен' });
  }

  // Поменялись «не показывать» или имена друзей — сразу выложить.
  function refresh() { lastUsersJson = ''; actDirty = true; if (guild) publish(true); }

  return { start, stop, refresh, reviewAction, reviewReply, askAction, reviews: () => rev, asks: () => asks };
}

module.exports = { createBot, checkConfig };
