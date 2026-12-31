// Настройки по умолчанию и их проверка: общие для программы (main.js) и сервера (server/index.js).
'use strict';
const fs = require('fs');

// Discord-сервер, где сидит бот и видит статусы. Сменить можно в «Настройках» → «ID сервера».
const SITE_GUILD = '1571960941875040298';
const DEFAULTS = {
  discordToken: '', githubToken: '', guildId: SITE_GUILD, logChannelId: '', lobbyChannel: '', inboxChannel: '', clipsShinriChannel: '',
  discordClientSecret: '', telegramBotToken: '', telegramBotName: '',
  ownerId: '326495406970109962',
  friends: ['952898114321281084', '552120303153578015', '813521412165861397', '839747625887465482', '985113810266386432', '983770743198347294'].map(id => ({ id, name: '' })),
  hide: { games: false, music: false, all: false },
  ignoreGames: ['Wallpaper Engine'],
  notify: 'dm',
  youtube: '@SevereClaw',
  anime: '',
  telegram: ['SevereSilence', 'gagavrodi'],
  steam: 'SevereClaw',
  commits: true,
  shots: true,
  commitsExclude: ['CyberSite'],
  gameArt: {}, ntfyTopic: 'sc-site-u1bacv0rngvi2x', siteUrl: 'https://severeclaw.github.io/', gistId: '',
  autostart: true, startHidden: true, autoUpdate: true,
};

const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, ''));
const looksLikeConfig = o => o && typeof o === 'object' && ('discordToken' in o || 'githubToken' in o || 'guildId' in o);
const normFriends = list => (Array.isArray(list) ? list : []).map(f => typeof f === 'string' ? { id: f, name: '' } : { id: String(f.id || ''), name: String(f.name || '') })
  .filter(f => /^\d{17,20}$/.test(f.id)).filter((f, i, a) => a.findIndex(x => x.id === f.id) === i);
function norm(c) {
  // Разовый переезд: прежний сервер удалён, статусы теперь берутся с SITE_GUILD (и из старого config.json тоже).
  // Потом ID в настройках можно менять как угодно — сюда больше не вернёмся.
  if (c.guildMovedTo !== SITE_GUILD) { c.guildId = SITE_GUILD; c.guildMovedTo = SITE_GUILD; }
  if (!String(c.guildId || '').trim()) c.guildId = SITE_GUILD;
  c.friends = normFriends(c.friends); c.hide = Object.assign({ games: false, music: false, all: false }, c.hide || {}); return c; }

module.exports = { SITE_GUILD, DEFAULTS, readJson, looksLikeConfig, normFriends, norm };
