// MP3 Плеер пишет, что играет, в %APPDATA%\MP3Player\nowplaying.json. В статусе Discord
// (через Music → Discord) в режиме «текст песни строчками» название трека заменяет строка песни,
// и сайт видел только альбом. CyberSite работает на том же компьютере — берём название из файла.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');

const NP_PATH = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'MP3Player', 'nowplaying.json');
let cache = { mtime: 0, data: null };

// свежая запись о том, что играет (или null)
function readNowPlaying(file = NP_PATH, now = Date.now()) {
  try {
    const st = fs.statSync(file);
    if (st.mtimeMs !== cache.mtime) cache = { mtime: st.mtimeMs, data: JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) };
  } catch (e) { return null; }
  const d = cache.data;
  if (!d || !/^(playing|paused)$/.test(d.state) || !d.title) return null;
  if (d.updated && now - d.updated * 1000 > 30_000) return null;   // плеер закрыт или завис
  return d;
}

// активность «Слушает» из статуса + запись плеера → настоящее название, исполнитель, альбом
function patchActivity(a, np) {
  if (!a || a.type !== 2 || !np) return a;
  const t = a.timestamps, len = t && t.start && t.end ? (t.end - t.start) / 1000 : null;
  const ours = /mp3/i.test(a.name || '') || (np.length && len && Math.abs(len - np.length) < 3);
  if (!ours) return a;
  const paused = np.state === 'paused';
  return Object.assign({}, a, {
    details: np.title, state: (paused ? '⏸ На паузе · ' : '') + (np.artist || '') || null,
    assets: Object.assign({}, a.assets || {}, { large_text: np.album || (a.assets && a.assets.large_text) || null }),
    np: true,
  });
}

module.exports = { NP_PATH, readNowPlaying, patchActivity };
