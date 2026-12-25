// «Живое» превью ссылки на сайт (og.jpg): картинка 1200×630 с тем, чем ты занят сейчас
// или чем занимался последним. Рисуется скрытым окном Electron и кладётся в репозиторий сайта
// через GitHub API — не чаще раза в час и только когда картинка по смыслу изменилась.
'use strict';

const SITE = 'https://severeclaw.github.io/';
const SHINRI_APP = '1580218962858483734';
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const isShinri = a => !!a && a.type !== 4 && (a.application_id === SHINRI_APP || /shinri/i.test(String(a.name || '')));
const isVpn = a => !!a && (a.vpn || /^nekoboxp3r$/i.test(String(a.name || '').trim()));
const THEME = [[/shinri/i, '#f0c040'], [/^roblox$/i, '#3ddc84'], [/^osu!?$/i, '#ff66aa'], [/garry'?s\s*mod/i, '#4fa3ff']];
const accOf = name => (THEME.find(([re]) => re.test(String(name || ''))) || [null, '#66e0ff'])[1];
const mediaUrl = (a, img) => !img ? null : img.startsWith('mp:') ? 'https://media.discordapp.net/' + img.slice(3)
  : img.startsWith('spotify:') ? 'https://i.scdn.co/image/' + img.slice(8)
  : a.application_id ? `https://cdn.discordapp.com/app-assets/${a.application_id}/${img}.png` : null;
// портреты персонажей лежат на сайте: art/chars/<id>.jpg (нет файла — картинка просто не показывается)
const portraitOf = id => id ? SITE + 'art/chars/' + encodeURIComponent(id) + '.jpg' : null;
const agoRu = t => { const m = Math.round((Date.now() - t) / 60000); if (m < 2) return 'только что'; if (m < 60) return m + ' мин назад';
  const h = Math.round(m / 60); if (h < 24) return h + ' ч назад'; const d = Math.round(h / 24); return d === 1 ? 'вчера' : d + ' дн. назад'; };

// Что показать. key — «смысл» картинки: пока он тот же, новая картинка не нужна.
function scene({ user, act, shinri }) {
  const acts = (user && user.activities) || [];
  const online = user && user.discord_status && user.discord_status !== 'offline';
  const sh = acts.find(isShinri);
  if (online && sh && shinri) {
    const s = shinri.parse(sh);
    if (s.phase === 'match' || s.phase === 'results') {
      const portrait = portraitOf(s.charId) || mediaUrl(sh, sh.assets && sh.assets.large_image);
      return { key: `shinri|${s.char || ''}`, label: 'Сейчас играет', title: 'Shinri Trial', line: s.char ? 'за ' + s.char : 'в матче',
        sub: [s.stage, s.round ? 'раунд ' + s.round : ''].filter(Boolean).join(' · '), img: portrait, bg: SITE + 'art/shinri.jpg', acc: accOf('shinri') };
    }
    return { key: 'shinri|lobby', label: 'Сейчас', title: 'Shinri Trial', line: 'ищет матч', sub: '', img: SITE + 'art/shinri-icon.png', bg: SITE + 'art/shinri.jpg', acc: accOf('shinri') };
  }
  const game = online && acts.find(a => a.type === 0 && !isVpn(a));
  if (game) {
    const name = game.roblox && game.roblox.name ? game.roblox.name : game.name;
    const art = game.art || {};
    return { key: 'game|' + name, label: 'Сейчас играет', title: name, line: game.roblox ? 'Roblox' : (game.details || ''), sub: game.details && !game.roblox ? (game.state || '') : '',
      img: (game.roblox && game.roblox.icon) || mediaUrl(game, game.assets && game.assets.large_image) || art.header || null,
      bg: art.background || art.hero || art.header || null, acc: accOf(game.name) };
  }
  const music = online && acts.find(a => a.type === 2 && a.details);
  if (music) return { key: 'music|' + music.details, label: 'Сейчас слушает', title: music.details, line: music.state || '', sub: '',
    img: mediaUrl(music, music.assets && music.assets.large_image), bg: null, acc: '#4ade80' };
  // ничего не запущено — последний матч в Shinri, если был за последние сутки
  const m = act && act.shinri && act.shinri.matches && act.shinri.matches[0];
  if (m && Date.now() - m.end < 24 * 3600e3) {
    // кого убил в этом матче (из хроники Shinri Reviews; матч там начинается в пределах ~10 минут от нашего)
    const rec = ((act.shinriKills && act.shinriKills.summary && act.shinriKills.summary.recent) || []).find(g => Math.abs(g.at - m.start) < 10 * 60_000);
    const kills = rec ? rec.kills : [];
    const killTxt = kills.length ? 'убил ' + (kills.length > 3 ? kills.slice(0, 3).join(', ') + ' и ещё ' + (kills.length - 3) : kills.join(', ')) : '';
    return { key: `last|${m.start}|${kills.length}`, label: 'Последний матч · ' + agoRu(m.end), title: 'Shinri Trial', line: m.char ? 'за ' + m.char : '',
      sub: [m.round ? 'дошёл до ' + m.round + ' раунда' : '', killTxt].filter(Boolean).join(' · '), img: portraitOf(m.charId || (shinri && shinri.idOf && shinri.idOf(m.char))) || SITE + 'art/shinri-icon.png',
      bg: SITE + 'art/shinri.jpg', acc: accOf('shinri') };
  }
  return { key: 'idle', label: online ? 'В сети' : 'Сейчас не в сети', title: 'Программы и темы', line: 'для Windows и Android', sub: 'статус, игры и музыка — на сайте',
    img: null, bg: null, acc: '#66e0ff' };
}

function html(sc) {
  const a = sc.acc;
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Oswald:wght@500;600&family=Rubik:wght@400;500&display=swap" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1200px;height:630px;overflow:hidden;background:#05070d;color:#e8eef7;font-family:Rubik,Arial,sans-serif}
.bg{position:absolute;inset:0;background:${sc.bg ? `url("${esc(sc.bg)}") 70% 30%/cover` : 'none'};opacity:.55;filter:saturate(1.05)}
.sh{position:absolute;inset:0;background:linear-gradient(90deg,#05070d 0%,rgba(5,7,13,.92) 42%,rgba(5,7,13,.35) 75%,rgba(5,7,13,.2)),
  linear-gradient(0deg,#05070d,transparent 40%),radial-gradient(700px 400px at 0% 0%,${a}22,transparent 70%)}
.bar{position:absolute;left:0;top:0;bottom:0;width:10px;background:${a}}
.logo{position:absolute;left:70px;top:58px;font:600 92px/1 Oswald,Arial Narrow,sans-serif;letter-spacing:.01em;text-transform:uppercase}
.logo i{font-style:normal;color:${a}}
.tag{position:absolute;left:72px;top:168px;font-size:24px;color:#8492a6}
.card{position:absolute;left:70px;bottom:92px;right:70px;display:flex;gap:30px;align-items:center}
.pic{width:170px;height:170px;flex:none;object-fit:cover;border:3px solid ${a};background:#111827;box-shadow:0 0 50px ${a}55}
.t{min-width:0}
.lb{font-size:22px;letter-spacing:.16em;text-transform:uppercase;color:${a};display:flex;align-items:center;gap:12px}
.lb:before{content:"";width:14px;height:14px;border-radius:50%;background:${a}}
.ti{font:600 64px/1.08 Oswald,Arial Narrow,sans-serif;margin-top:8px;max-width:900px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ln{font-size:32px;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:900px}
.sb{font-size:24px;color:#8492a6;margin-top:6px}
.ft{position:absolute;left:72px;right:70px;bottom:34px;display:flex;justify-content:space-between;font-size:22px;color:#4a5568}
.ft b{color:#8492a6;font-weight:500}
</style></head><body>
<div class="bg"></div><div class="sh"></div><div class="bar"></div>
<div class="logo">Severe<i>Claw</i></div>
<div class="tag">Программы для Windows и Android · темы в стиле Persona</div>
<div class="card">${sc.img ? `<img class="pic" src="${esc(sc.img)}" onerror="this.remove()">` : ''}
  <div class="t"><div class="lb">${esc(sc.label)}</div><div class="ti">${esc(sc.title)}</div>${sc.line ? `<div class="ln">${esc(sc.line)}</div>` : ''}${sc.sub ? `<div class="sb">${esc(sc.sub)}</div>` : ''}</div></div>
<div class="ft"><b>severeclaw.github.io</b><span>обновлено ${new Date().toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span></div>
</body></html>`;
}

// Рисует HTML скрытым окном Electron. Ждёт загрузки картинок и шрифтов (не дольше 8 с).
// height: 'auto' — высота по содержимому (не больше maxH). Возвращает nativeImage.
// Размер страницы задаётся через протокол отладки, а не окном: окно выше экрана Windows обрезает,
// и длинная карточка гостя получалась без низа и растянутой.
async function renderHtml(doc, width, height, maxH = 2400) {
  const { BrowserWindow, nativeImage } = require('electron');
  const w = new BrowserWindow({ width, height: Math.min(600, height === 'auto' ? 600 : height), show: false, frame: false, useContentSize: true,
    webPreferences: { offscreen: true, javascript: true, sandbox: true, contextIsolation: true } });
  const dbg = w.webContents.debugger;
  const size = h => dbg.sendCommand('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: 1, mobile: false });
  try {
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(doc));
    dbg.attach('1.3');
    await size(height === 'auto' ? 600 : height);
    const h = await w.webContents.executeJavaScript(`Promise.race([
      Promise.all([document.fonts.ready, ...[...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))]),
      new Promise(r => setTimeout(r, 8000))]).then(() => new Promise(r => setTimeout(r, 300))).then(() => Math.ceil(document.body.getBoundingClientRect().height))`);
    const hh = height === 'auto' ? Math.max(100, Math.min(maxH, h || 600)) : height;
    await size(hh);
    const { data } = await dbg.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: hh, scale: 1 } });
    const img = nativeImage.createFromBuffer(Buffer.from(data, 'base64')), got = img.getSize();
    // лучше обычная текстовая карточка, чем кривая картинка
    if (Math.abs(got.width / got.height - width / hh) > 0.01) throw new Error(`снимок ${got.width}×${got.height} вместо ${width}×${hh}`);
    return got.width === width ? img : img.resize({ width, height: hh });
  } finally { try { dbg.detach(); } catch (e) {} w.destroy(); }
}
async function render(sc) { return (await renderHtml(html(sc), 1200, 630)).toJPEG(86); }

// Кладёт og.jpg в репозиторий сайта. gh(method, url, body) — запросы к API GitHub с токеном бота.
async function upload(gh, repo, buf, note) {
  const url = `/repos/${repo}/contents/og.jpg`;
  const cur = await gh('GET', url).catch(e => (/ 404/.test(e.message) ? null : Promise.reject(e)));
  await gh('PUT', url, { message: 'Превью ссылки: ' + note, content: buf.toString('base64'), sha: cur ? cur.sha : undefined });
}

function createOg({ cfg, gh, log, shinri, store = {}, save = () => {} }) {
  let busy = false, blockedUntil = 0;   // store.key / store.at — что и когда выложено в последний раз (переживает перезапуск)
  const HOUR = 60 * 60_000;
  async function tick(data, force = false) {
    if (cfg.ogLive === false || busy || Date.now() < blockedUntil) return;
    const sc = scene(Object.assign({ shinri }, data));
    if (!force && (sc.key === store.key || Date.now() - (store.at || 0) < HOUR)) return;
    busy = true;
    try {
      const buf = await render(sc);
      await upload(gh, cfg.siteRepo || 'SevereClaw/SevereClaw.github.io', buf, `${sc.label}: ${sc.title}`);
      store.key = sc.key; store.at = Date.now(); save();
      log(`Превью ссылки обновлено: ${sc.label} — ${sc.title}${sc.line ? ' ' + sc.line : ''}`);
    } catch (e) {
      if (/GitHub (403|404)/.test(e.message)) {
        blockedUntil = Date.now() + 6 * HOUR;
        log('Превью ссылки: токену GitHub нужен доступ к репозиторию сайта (classic-токен: галочка public_repo). Попробую снова через 6 ч');
      } else { blockedUntil = Date.now() + 10 * 60_000; log('Превью ссылки: не получилось —', e.message); }
    } finally { busy = false; }
  }
  return { tick };
}

module.exports = { createOg, scene, html, renderHtml };
