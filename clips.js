// «Моменты»: последние клипы MidnightClips из канала Discord, куда программа их отправляет (вебхук).
// Имя файла от MidnightClips: «<Игра> ГГГГ-ММ-ДД ЧЧ-ММ-СС.mp4» (или «Монтаж …», «Запись …»).
// Ссылки на файлы Discord подписаны и живут ~сутки, поэтому бот обновляет их при каждой проверке.
'use strict';

const VIDEO = /\.(mp4|webm|mov|m4v)$/i;

function parseName(filename, fallbackTime) {
  const base = String(filename || '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');
  const m = base.match(/^(.*?)\s*(?:запись\s+)?(\d{4})-(\d{2})-(\d{2})\s+(\d{2})-(\d{2})-(\d{2})(?:\s*\(\d+\))?$/i);
  if (!m) return { game: null, kind: 'clip', time: fallbackTime || null };
  const time = new Date(+m[2], +m[3] - 1, +m[4], +m[5], +m[6], +m[7]).getTime();
  let game = m[1].trim() || null, kind = 'clip';
  if (/^монтаж$/i.test(game || '')) { kind = 'montage'; game = null; }
  else if (/^(клип|запись)$/i.test(game || '')) game = null;
  if (/ запись /i.test(' ' + base + ' ')) kind = 'record';
  return { game, kind, time: time || fallbackTime || null };
}

// матч Shinri и персонаж на момент клипа (клип сохраняется после момента — смотрим чуть назад)
function shinriAt(t, matches, cur) {
  if (!t) return null;
  const all = (cur ? [Object.assign({ end: Date.now() }, cur)] : []).concat(matches || []);
  const m = all.find(x => x.start - 60_000 <= t && t <= (x.end || x.last || 0) + 3 * 60_000);
  if (!m) return null;
  let char = m.char || null, stage = null, round = null;
  for (const p of (m.timeline || [])) { if (p.t <= t) { char = p.char || char; stage = p.stage || stage; round = p.round || round; } }
  return { char, charId: (m.ids && char && m.ids[char]) || (char && char === m.char ? m.charId : null) || null, stage, round };
}

// в каком лобби (хабе) Shinri сидел в момент клипа
function hubAt(t, hubs) {
  if (!t || !Array.isArray(hubs)) return null;
  const h = hubs.slice().reverse().find(x => x && x.key && x.start - 60_000 <= t && t <= (x.end || x.start) + 3 * 60_000);
  return h ? h.key : null;
}

// messages — сообщения канала (discord.js Message или объекты REST), новые первыми
// shinri: true — канал только с клипами Shinri Trial (игра известна заранее)
// На сайт идут только видео, отправленные вебхуком (MidnightClips); файлы, выложенные людьми руками, пропускаем.
const fromWebhook = msg => !!(msg && (msg.webhookId || msg.webhook_id));
function fromMessages(messages, { matches = [], cur = null, hubs = [], limit = 12, shinri = false } = {}) {
  const out = [];
  for (const msg of messages) {
    if (!fromWebhook(msg)) continue;
    const atts = msg.attachments && typeof msg.attachments.values === 'function' ? [...msg.attachments.values()] : (msg.attachments || []);
    for (const a of atts) {
      const name = a.name || a.filename || '';
      const type = a.contentType || a.content_type || '';
      if (!/^video\//.test(type) && !VIDEO.test(name)) continue;
      const posted = msg.createdTimestamp || (msg.timestamp ? Date.parse(msg.timestamp) : null);
      const info = parseName(name, posted);
      const isSh = shinri || /shinri|garry'?s\s*mod|gmod/i.test(info.game || '');
      const sh = isSh || !info.game ? shinriAt(info.time, matches, cur) : null;
      // не в матче — значит, может быть в лобби
      const hub = !sh && (isSh || !info.game) ? hubAt(info.time, hubs) : null;
      out.push({ id: String(a.id), url: a.url, proxy: a.proxyURL || a.proxy_url || null, name, size: a.size || 0,
        w: a.width || null, h: a.height || null, game: isSh || sh || hub ? 'Shinri Trial' : info.game, cat: isSh || sh || hub ? 'shinri' : 'games', kind: info.kind, time: info.time || posted, posted, hub,
        char: sh && sh.char || null, charId: sh && sh.charId || null, stage: sh && sh.stage || null, round: sh && sh.round || null,
        msg: String(msg.id), channel: String(msg.channelId || msg.channel_id || '') });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

module.exports = { parseName, shinriAt, hubAt, fromMessages, fromWebhook };
