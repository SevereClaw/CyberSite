'use strict';
// Карточка «гость на сайте» для Discord: из чего она состоит и как дополняется, когда гость уходит.
// Только данные (объект embed для discord.js), без сети — чтобы проверять тестами.
const { cleanLine } = require('./guard');

const SRC = {
  tg: { ru: 'Telegram', emo: '✈️', color: 0x29b6f6 },
  ds: { ru: 'Discord', emo: '💬', color: 0x5865f2 },
  vk: { ru: 'VK', emo: '🅥', color: 0x0077ff },
  tt: { ru: 'TikTok', emo: '🎵', color: 0xfe2c55 },
  yt: { ru: 'YouTube', emo: '▶️', color: 0xff3d57 },
  steam: { ru: 'Steam', emo: '🎮', color: 0x66c0f4 },
  gh: { ru: 'GitHub', emo: '🐙', color: 0xe6edf3 },
  search: { ru: 'поиск', emo: '🔎', color: 0x4ade80 },
  direct: { ru: 'напрямую', emo: '🔗', color: 0x66e0ff },
  other: { ru: 'другой сайт', emo: '🌐', color: 0xa78bfa },
};
const SRC_FROM = { tg: 'из Telegram', ds: 'из Discord', vk: 'из VK', tt: 'из TikTok', yt: 'с YouTube', steam: 'из Steam', gh: 'с GitHub', search: 'из поиска', direct: 'напрямую', other: 'с другого сайта' };
const DEV_OK = ['Android', 'iOS', 'Windows', 'Mac', 'Linux', '?'];
const BR_OK = ['Chrome', 'Firefox', 'Safari', 'Edge', 'Opera', 'Яндекс', 'Samsung', 'Telegram', 'Discord', 'VK', 'Steam', '?'];
const SECTIONS = { now: 'Сейчас', moments: 'Моменты', links: 'Связь', qa: 'Вопросы', youtube: 'YouTube', tiktok: 'TikTok',
  telegram: 'Telegram', friends: 'Друзья', guests: 'Гости', updates: 'Update log', changes: 'GitHub', projects: 'Проекты', shinri: 'Shinri', anime: 'Аниме', secrets: 'Секреты' };
const WHO = { friend: { ru: 'Друг', emo: '🫂' }, acq: { ru: 'Знакомый', emo: '🤝' }, stranger: { ru: 'Незнакомец', emo: '👤' } };

// Откуда гость (страна и город по IP — определяет сам сайт). Только названия, без IP.
function cleanGeo(g) {
  if (!g || typeof g !== 'object') return null;
  const cc = /^[A-Za-z]{2}$/.test(String(g.cc || '')) ? String(g.cc).toUpperCase() : '';
  const r = { cc, country: cleanLine(g.country, 40), region: cleanLine(g.region, 50), city: cleanLine(g.city, 40), vpn: !!g.vpn };
  if (r.region === r.city) r.region = '';
  return r.cc || r.country || r.city ? r : null;
}
// флаг страны из двух букв кода: RU → 🇷🇺
const flag = cc => cc ? String.fromCodePoint(...[...cc].map(c => 0x1F1E6 + c.charCodeAt(0) - 65)) : '';
const placeLine = g => g ? [g.country, g.city].filter(Boolean).join(', ') : '';

// Всё, что прислал сайт, — чужие данные: оставляем только знакомые значения и короткие строки.
function cleanVisit(m) {
  const pick = (v, ok, def) => ok.includes(v) ? v : def;
  return {
    src: SRC[m.src] ? m.src : 'other',
    dev: pick(m.dev, DEV_OK, '?'),
    br: pick(m.br, BR_OK, '?'),
    mob: !!m.mob,
    scr: /^\d{3,5}x\d{3,5}$/.test(String(m.scr || '')) ? String(m.scr) : '',
    lang: /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(String(m.lang || '')) ? String(m.lang) : '',
    tz: /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(String(m.tz || '')) ? String(m.tz).slice(0, 40) : '',
    ref: /^[a-z0-9.-]{3,80}$/i.test(String(m.ref || '')) ? String(m.ref).toLowerCase() : '',
    how: ['link', 'ref', 'app'].includes(m.how) ? m.how : '',
    geo: cleanGeo(m.geo),
    at: SECTIONS[String(m.at || '').replace(/^#/, '')] ? String(m.at).replace(/^#/, '') : '',
    back: !!m.back,
    theme: cleanLine(m.theme, 30),
  };
}
// Что гость делал на сайте (присылается при уходе со страницы).
function cleanLeave(m) {
  const secs = [...new Set((Array.isArray(m.seen) ? m.seen : []).map(String).filter(s => SECTIONS[s]))];
  const clicks = (Array.isArray(m.clicks) ? m.clicks : []).map(c => cleanLine(c, 48)).filter(Boolean).slice(0, 8);
  const dur = Math.max(0, Math.min(6 * 3600_000, Math.round(+m.dur || 0)));
  return { secs, clicks, dur, depth: Math.max(0, Math.min(100, Math.round(+m.depth || 0))) };
}

function plural(n, a, b, c) { return n % 10 === 1 && n % 100 !== 11 ? a : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? b : c; }
function fmtDur(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return s + ' с';
  const m = Math.floor(s / 60), r = s % 60;
  if (m < 60) return r ? `${m} мин ${r} с` : `${m} мин`;
  const h = Math.floor(m / 60);
  return `${h} ч ${m % 60} мин`;
}
function agoRu(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return m <= 1 ? 'только что' : `${m} мин назад`;
  const h = Math.round(m / 60); if (h < 24) return `${h} ${plural(h, 'час', 'часа', 'часов')} назад`;
  const d = Math.round(h / 24); if (d === 1) return 'вчера';
  return `${d} ${plural(d, 'день', 'дня', 'дней')} назад`;
}
const tzCity = tz => tz ? tz.split('/').pop().replace(/_/g, ' ') : '';
const devLine = v => [v.dev === '?' ? '' : v.dev, v.br === '?' ? '' : v.br, v.mob ? 'телефон' : (v.dev === 'Android' || v.dev === 'iOS') ? 'планшет' : 'компьютер'].filter(Boolean).join(' · ');

// Карточка захода. stats: { today, total }, prev: { n, first, last } — сколько раз этот браузер уже был.
function visitEmbed(v, stats, prev, now = Date.now()) {
  const s = SRC[v.src];
  const n = prev ? prev.n : 1;
  const title = n > 1 ? `🔁 Гость вернулся — ${n}-й визит` : '👁 Новый гость на сайте';
  const from = `${s.emo} ${SRC_FROM[v.src]}${v.ref && v.src !== 'direct' ? ` · \`${v.ref}\`` : ''}`;
  const fields = [];
  if (v.geo) fields.push({ name: `${flag(v.geo.cc) || '📍'} Откуда`, value: (placeLine(v.geo) || '—') + (v.geo.region ? ` · ${v.geo.region}` : '') + (v.geo.vpn ? '\n⚠️ похоже на VPN — место может быть не настоящим' : ''), inline: false });
  fields.push(
    { name: '📱 Устройство', value: devLine(v) || 'не понял', inline: true },
    { name: '🌍 Язык и пояс', value: [v.lang, tzCity(v.tz)].filter(Boolean).join(' · ') || '—', inline: true },
    { name: '📊 Счётчик', value: `сегодня **${stats.today}**-й · всего ${stats.total}`, inline: true },
  );
  if (v.scr) fields.push({ name: '🖥 Экран', value: v.scr.replace('x', '×'), inline: true });
  if (v.at) fields.push({ name: '📍 Открыл раздел', value: SECTIONS[v.at], inline: true });
  if (n > 1 && prev.last) fields.push({ name: '🕓 Прошлый визит', value: `${agoRu(now - prev.last)} · впервые ${agoRu(now - prev.first)}`, inline: true });
  return { color: s.color, title, description: from, fields, footer: { text: 'сайт · пока на странице…' }, timestamp: new Date(now).toISOString() };
}
// Дописать в карточку, что гость делал и кто он (ответ на опрос).
function withLeave(embed, l) {
  const e = JSON.parse(JSON.stringify(embed));
  e.fields = (e.fields || []).filter(f => !/^(⏱|👀|🖱)/.test(f.name));
  e.fields.push({ name: '⏱ На сайте', value: fmtDur(l.dur) + (l.depth ? ` · долистал до ${l.depth}%` : ''), inline: true });
  if (l.secs.length) e.fields.push({ name: '👀 Смотрел', value: l.secs.map(k => SECTIONS[k]).join(', '), inline: false });
  if (l.clicks.length) e.fields.push({ name: '🖱 Нажимал', value: l.clicks.map(c => '• ' + c).join('\n').slice(0, 1000), inline: false });
  e.footer = { text: 'сайт · ушёл' };
  return e;
}
function withWho(embed, a) {
  const e = JSON.parse(JSON.stringify(embed));
  e.fields = (e.fields || []).filter(f => !/^Кто он мне/.test(f.name.replace(/^\S+\s/, '')));
  e.fields.unshift({ name: `${WHO[a].emo} Кто он мне`, value: `**${WHO[a].ru}**`, inline: false });
  return e;
}

// ---------- аккаунты гостя: только те, через которые он сам отметился на сайте ----------
const ACC = { discord: { ru: 'Discord', emo: '💬' }, telegram: { ru: 'Telegram', emo: '✈️' }, steam: { ru: 'Steam', emo: '🎮' } };
const accLine = a => [a.name, a.handle && a.handle !== a.name ? a.handle : ''].filter(Boolean).join(' · ');
// поле для текстовой карточки
function accField(acc) {
  const list = Object.keys(ACC).filter(k => acc && acc[k]);
  if (!list.length) return null;
  return { name: '🪪 Аккаунты', value: list.map(k => `${ACC[k].emo} **${ACC[k].ru}:** ${acc[k].url ? `[${accLine(acc[k])}](${acc[k].url})` : accLine(acc[k])}`).join('\n'), inline: false };
}
function withAcc(embed, acc) {
  const e = JSON.parse(JSON.stringify(embed));
  e.fields = (e.fields || []).filter(f => f.name !== '🪪 Аккаунты');
  const f = accField(acc); if (f) e.fields.unshift(f);
  return e;
}
// Steam OpenID: ответ Steam, который принёс сайт. Проверяем форму и что вход был именно на наш сайт;
// настоящий ли он — спросит у Steam бот (check_authentication). → { steamid, body } или null
function steamOpenid(oid, siteUrl) {
  if (!oid || typeof oid !== 'object') return null;
  const g = k => typeof oid['openid.' + k] === 'string' ? oid['openid.' + k] : '';
  if (g('mode') !== 'id_res' || g('op_endpoint') !== 'https://steamcommunity.com/openid/login') return null;
  if (!g('return_to').startsWith(siteUrl)) return null;
  const m = g('claimed_id').match(/^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
  if (!m || g('identity') !== g('claimed_id') || !g('sig') || !g('signed') || !g('response_nonce')) return null;
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(oid)) if (/^openid\.[a-z_.]{2,30}$/.test(k) && typeof v === 'string') body.set(k, v.slice(0, 600));
  body.set('openid.mode', 'check_authentication');
  return { steamid: m[1], nonce: g('response_nonce'), body: body.toString() };
}
// профиль Steam в XML (steamcommunity.com/profiles/<id>/?xml=1) — без ключа API
function steamXml(xml) {
  const tag = t => { const m = String(xml || '').match(new RegExp(`<${t}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${t}>`)); return m ? m[1].trim() : ''; };
  const name = cleanLine(tag('steamID'), 60), avatar = tag('avatarMedium') || tag('avatarIcon'), custom = tag('customURL');
  return { name, avatar: /^https:\/\/[a-z0-9.-]+\.(steamstatic|akamaihd|cloudflare)\.[a-z.]+\//i.test(avatar) ? avatar : null,
    custom: /^[A-Za-z0-9_-]{2,32}$/.test(custom) ? custom : '' };
}

module.exports = { ACC, accField, withAcc, steamOpenid, steamXml, flag, placeLine, cleanGeo, SRC, SRC_FROM, SECTIONS, WHO, DEV_OK, cleanVisit, cleanLeave, visitEmbed, withLeave, withWho, fmtDur, agoRu, plural };
