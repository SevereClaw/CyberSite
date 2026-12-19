'use strict';
// Карточка гостя картинкой (PNG) для Discord: откуда пришёл, с чего зашёл, устройство, счётчик,
// а когда ушёл — сколько пробыл и что смотрел. Здесь только HTML (проверяется тестами);
// рисует его скрытое окно Electron — renderHtml из og.js.
const V = require('./visits');

const SITE = 'https://severeclaw.github.io/';
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const hex = n => '#' + n.toString(16).padStart(6, '0');
const svg = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const ICON = {
  tg: svg('M2 11.5 21.5 3.6c.8-.3 1.5.2 1.2 1.4l-3.3 15.6c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2L6.8 13.6l-4.9-1.5c-1.1-.3-1.1-1.1.1-1.6z'),
  ds: svg('M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm4.5 6.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z'),
  yt: svg('M3 5h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm7 3.5v7l6-3.5-6-3.5z'),
  steam: svg('M7 7h10a6 6 0 0 1 6 6v1a5 5 0 0 1-8.6 3.4L13 16h-2l-1.4 1.4A5 5 0 0 1 1 14v-1a6 6 0 0 1 6-6zm0 3v1.5H5.5v2H7V15h2v-1.5h1.5v-2H9V10H7zm9.5 1a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zm2.5 2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z'),
  tt: svg('M14 3h3c.3 2 1.7 3.6 4 4v3c-1.6 0-3-.5-4-1.2V15a6 6 0 1 1-6-6v3.2a2.8 2.8 0 1 0 3 2.8z'),
  gh: svg('M8 4 2 12l6 8 1.6-1.2L4.5 12l5.1-6.8zm8 0-1.6 1.2 5.1 6.8-5.1 6.8L16 20l6-8z'),
  search: svg('M10 3a7 7 0 0 1 5.6 11.2l5.6 5.6-1.4 1.4-5.6-5.6A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z'),
  direct: svg('M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a3 3 0 0 1 4.2 4.2l-2.1 2.1-1.4-1.4 2.1-2.1a1 1 0 0 0-1.4-1.4L12 13.4a1 1 0 0 1-1.4 0zm2.8-2.8a1 1 0 0 1 0 1.4l-3.5 3.5a3 3 0 0 1-4.2-4.2l2.1-2.1 1.4 1.4-2.1 2.1a1 1 0 0 0 1.4 1.4l3.5-3.5a1 1 0 0 1 1.4 0z'),
  other: svg('M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm6.9 9a7 7 0 0 0-3.1-5.2c.6 1.4 1 3.2 1.1 5.2h2zm-4 0c-.2-3.2-1.4-5.3-2.9-6-1.5.7-2.7 2.8-2.9 6h5.8zm-7.8 0c.1-2 .5-3.8 1.1-5.2A7 7 0 0 0 5.1 11h2zm-2 2a7 7 0 0 0 3.1 5.2c-.6-1.4-1-3.2-1.1-5.2h-2zm4 0c.2 3.2 1.4 5.3 2.9 6 1.5-.7 2.7-2.8 2.9-6H9.1zm7.8 0c-.1 2-.5 3.8-1.1 5.2a7 7 0 0 0 3.1-5.2h-2z'),
};
ICON.vk = '<b class="vk">VK</b>';

// как именно поняли, откуда гость
function howLine(v) {
  const s = V.SRC[v.src];
  if (v.src === 'direct') return 'набрал адрес сам или открыл из закладок';
  if (v.how === 'link') return `по ссылке с меткой <code>?from=${esc(v.src)}</code>`;
  if (v.how === 'app') return `открыл во встроенном браузере ${esc(s.ru)}`;
  if (v.ref) return `по ссылке со страницы <code>${esc(v.ref)}</code>`;
  return v.src === 'other' ? 'с другого сайта' : `по ссылке из ${esc(s.ru)}`;
}
const fmtTime = t => new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

// st: { v, stats: {today,total}, prev: {n,first,last}|null, now, leave?: cleanLeave(), who?: 'friend'|'acq'|'stranger' }
function cardHtml(st) {
  const { v, stats, prev, leave, who } = st;
  const now = st.now || Date.now();
  const s = V.SRC[v.src] || V.SRC.other, acc = hex(s.color);
  const n = prev ? prev.n : 1;
  const tile = (k, val, sub) => `<div class="tl"><small>${esc(k)}</small><b>${val}</b>${sub ? `<i>${sub}</i>` : ''}</div>`;
  const dev = [v.dev === '?' ? '' : v.dev, v.br === '?' ? '' : v.br].filter(Boolean).join(' · ') || 'не понял';
  const kind = v.mob ? 'телефон' : (v.dev === 'Android' || v.dev === 'iOS') ? 'планшет' : 'компьютер';
  const tiles = [
    tile('Устройство', esc(dev), kind),
    v.scr ? tile('Экран', esc(v.scr.replace('x', '×'))) : '',
    tile('Язык и пояс', esc(v.lang || '—'), esc(v.tz ? v.tz.split('/').pop().replace(/_/g, ' ') : '')),
    tile('Счётчик', `сегодня <em>${esc(stats.today)}</em>-й`, `всего ${esc(stats.total)}`),
    n > 1 && prev.last ? tile('Прошлый визит', esc(V.agoRu(now - prev.last)), 'впервые ' + esc(V.agoRu(now - prev.first))) : '',
    v.at ? tile('Открыл раздел', esc(V.SECTIONS[v.at])) : '',
  ].filter(Boolean);
  // последняя плитка растягивается до конца ряда — без пустых клеток
  const rest = tiles.length % 3;
  if (rest) tiles[tiles.length - 1] = tiles[tiles.length - 1].replace('<div class="tl">', `<div class="tl" style="grid-column:span ${4 - rest}">`);
  const g = v.geo;
  const geoRow = g ? `<div class="geo">${g.cc ? `<span class="fl"><img src="https://flagcdn.com/w80/${esc(g.cc.toLowerCase())}.png" onerror="this.remove()"><em>${esc(g.cc)}</em></span>` : ''}
    <div><small>Откуда</small><b>${esc(V.placeLine(g) || 'не понял')}</b>${g.region ? `<i>${esc(g.region)}</i>` : ''}</div>
    ${g.vpn ? '<span class="vpn">похоже на VPN — место может быть не настоящим</span>' : ''}</div>` : '';
  const AI = { discord: ['ds', '#5865f2'], telegram: ['tg', '#29b6f6'], steam: ['steam', '#66c0f4'] };
  const accList = Object.keys(AI).filter(k => st.acc && st.acc[k]);
  const accRow = accList.length ? `<div class="acc"><small>Аккаунты — сам отметился на сайте</small><div class="al">${accList.map(k => { const a = st.acc[k];
    return `<div class="ai" style="--c:${AI[k][1]}"><span class="av">${a.avatar ? `<img src="${esc(a.avatar)}" onerror="this.remove()">` : ''}<i>${ICON[AI[k][0]]}</i></span>
      <div><b>${esc(a.name || '—')}</b><em>${esc(V.ACC[k].ru)}${a.handle && a.handle !== a.name ? ' · ' + esc(a.handle) : ''}</em></div></div>`; }).join('')}</div></div>` : '';
  const whoTag = who && V.WHO[who] ? `<div class="who ${esc(who)}">${V.WHO[who].emo} <span>Кто он мне:</span> <b>${esc(V.WHO[who].ru)}</b></div>` : '';
  const stay = leave ? `<div class="stay">
    <div class="tm"><small>На сайте</small><b>${esc(V.fmtDur(leave.dur))}</b>${leave.depth ? `<i>долистал до ${esc(leave.depth)}%</i>` : ''}</div>
    <div class="lst">${leave.secs.length ? `<small>Смотрел</small><div class="chips">${leave.secs.map(k => `<span>${esc(V.SECTIONS[k])}</span>`).join('')}</div>` : ''}
      ${leave.clicks.length ? `<small>Нажимал</small><ul>${leave.clicks.slice(0, 6).map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}</div></div>` : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Oswald;font-weight:600;src:url(${SITE}fonts/oswald-600.woff) format("woff")}
@font-face{font-family:Rubik;font-weight:400;src:url(${SITE}fonts/rubik-400.woff) format("woff")}
@font-face{font-family:Rubik;font-weight:500;src:url(${SITE}fonts/rubik-500.woff) format("woff")}
*{margin:0;padding:0;box-sizing:border-box}
html{background:#05070d}
body{width:1000px;color:#e8eef7;font:400 20px/1.35 Rubik,Arial,sans-serif;position:relative;overflow:hidden;
  background:linear-gradient(115deg,transparent 58%,${acc}14 58% 66%,transparent 66%),radial-gradient(800px 380px at 0 0,${acc}2e,transparent 70%),linear-gradient(160deg,#0d1f4d,#070d1e 55%,#05070d)}
.bar{position:absolute;left:0;top:0;bottom:0;width:10px;background:${acc};box-shadow:0 0 30px ${acc}}
.in{padding:34px 44px 30px 54px}
.top{display:flex;align-items:center;gap:18px}
.pl{position:relative;isolation:isolate;padding:7px 16px 6px;font:600 22px/1 Oswald,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#0a1a4a}
.pl:before{content:"";position:absolute;inset:0;z-index:-1;background:#f2fbff;transform:skewX(-14deg);box-shadow:5px 5px 0 ${acc}}
.top .st{margin-left:auto;text-align:right;font-size:17px;color:#a3b1c6}
.top .st b{display:block;font-weight:500;color:${leave ? '#a3b1c6' : '#4ade80'}}
.hero{display:flex;align-items:center;gap:26px;margin-top:28px}
.ic{width:112px;height:112px;flex:none;display:grid;place-items:center;background:${acc};clip-path:polygon(12% 0,100% 0,88% 100%,0 100%);box-shadow:0 0 40px ${acc}}
.ic svg{width:58px;height:58px;fill:#fff}
.ic .vk{font:600 44px/1 Oswald,sans-serif;color:#fff}
.hero small{display:block;font-size:16px;letter-spacing:.2em;text-transform:uppercase;color:${acc}}
.hero h1{font:600 64px/1.05 Oswald,sans-serif;text-transform:uppercase;letter-spacing:.01em;margin-top:2px}
.hero p{font-size:20px;color:#c3cede;margin-top:4px}
code{font:500 19px Consolas,monospace;color:#fff;background:#ffffff14;padding:1px 7px}
.geo{display:flex;align-items:center;gap:18px;margin-top:24px;padding:14px 18px;background:#0a1430;border-left:4px solid ${acc}}
.geo small{display:block;font-size:14px;letter-spacing:.16em;text-transform:uppercase;color:#6f7e96}
.geo b{display:block;font:600 34px/1.15 Oswald,sans-serif;letter-spacing:.01em}
.geo i{display:block;font-style:normal;font-size:17px;color:#a3b1c6}
.fl{position:relative;width:72px;height:48px;flex:none;display:grid;place-items:center;background:#1a2540;box-shadow:0 0 0 2px #ffffff22}
.fl img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.fl em{font:600 22px Oswald,sans-serif;font-style:normal;color:#a3b1c6}
.vpn{margin-left:auto;max-width:260px;padding:6px 12px;font-size:16px;line-height:1.3;color:#ffd36b;border:1px solid #ffd36b66;background:#ffd36b14}
.acc{margin-top:14px;padding:14px 18px;background:#0a1430;border-left:4px solid #f2fbff}
.acc small{display:block;font-size:14px;letter-spacing:.16em;text-transform:uppercase;color:#6f7e96;margin-bottom:10px}
.al{display:flex;flex-wrap:wrap;gap:14px 28px}
.ai{display:flex;align-items:center;gap:12px;min-width:0}
.av{position:relative;width:54px;height:54px;flex:none;border-radius:50%;background:var(--c);box-shadow:0 0 0 3px var(--c)}
.av img{width:100%;height:100%;border-radius:50%;object-fit:cover;display:block}
.av i{position:absolute;right:-6px;bottom:-6px;width:26px;height:26px;border-radius:50%;background:var(--c);display:grid;place-items:center;box-shadow:0 0 0 3px #0a1430}
.av i svg{width:15px;height:15px;fill:#fff}
.ai b{display:block;font:600 26px/1.15 Oswald,sans-serif;max-width:330px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ai em{display:block;font-style:normal;font-size:16px;color:#a3b1c6}
.who{display:inline-flex;align-items:center;gap:8px;margin-top:22px;padding:8px 16px;border-left:4px solid #66e0ff;background:#66e0ff14;font-size:20px}
.who span{color:#a3b1c6}.who.friend{border-color:#ff6bcb;background:#ff6bcb14}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:2px;margin-top:26px;background:#ffffff10;border:2px solid #ffffff10}
.tl{padding:14px 18px;background:#0a1430}
.tl small,.stay small{display:block;font-size:14px;letter-spacing:.16em;text-transform:uppercase;color:#6f7e96}
.tl b{display:block;font-weight:500;font-size:22px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tl b em{font-style:normal;color:${acc};font-family:Oswald,sans-serif;font-size:26px}
.tl i{display:block;font-style:normal;font-size:16px;color:#a3b1c6}
.stay{display:flex;gap:30px;margin-top:22px;padding:18px 20px;background:#0a1430;border-left:4px solid ${acc}}
.tm b{display:block;font:600 46px/1.1 Oswald,sans-serif}
.tm i{font-style:normal;font-size:16px;color:#a3b1c6}
.lst{flex:1;min-width:0;display:grid;gap:6px;align-content:start}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chips span{font-size:17px;padding:3px 10px;background:#f2fbff;color:#0a1a4a;font-weight:500}
ul{list-style:none;font-size:17px;color:#c3cede}
li{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}li:before{content:"◆ ";color:${acc};font-size:12px}
.ft{display:flex;justify-content:space-between;margin-top:22px;font-size:15px;color:#6f7e96}
.ft b{font:600 17px Oswald,sans-serif;letter-spacing:.04em;color:#a3b1c6}
</style></head><body><div class="bar"></div><div class="in">
<div class="top"><div class="pl">${n > 1 ? `Гость вернулся · ${esc(n)}-й визит` : 'Новый гость'}</div>
  <div class="st"><b>${leave ? 'ушёл' : '● сейчас на сайте'}</b>${esc(fmtTime(now))}</div></div>
<div class="hero"><div class="ic">${ICON[v.src] || ICON.other}</div>
  <div><small>${v.src === 'direct' ? 'зашёл' : 'пришёл'}</small><h1>${esc(v.src === 'direct' ? 'напрямую' : v.src === 'other' && v.ref ? v.ref : s.ru)}</h1><p>${howLine(v)}</p></div></div>
${geoRow}${accRow}${whoTag}<div class="grid">${tiles.join('')}</div>${stay}
<div class="ft"><b>SEVERECLAW · ГОСТИ</b><span>severeclaw.github.io</span></div>
</div></body></html>`;
}

module.exports = { cardHtml, howLine };
