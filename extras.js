'use strict';
// Чистые функции для сайта: достижения Steam, релизы программ, «сейчас запущено», карта активности за год.
// Без сети и без состояния — чтобы их можно было проверить тестами.

const cdata = s => String(s || '').replace(/^\s*<!\[CDATA\[\s*/, '').replace(/\s*\]\]>\s*$/, '').trim();
const tag = (src, t) => { const m = String(src).match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? cdata(m[1]) : ''; };

// ---------- Steam: достижения одной игры (steamcommunity.com/<профиль>/stats/<appid>/achievements/?xml=1) ----------
function parseAchievements(xml) {
  xml = String(xml || '');
  if (!/<playerstats>/.test(xml)) return null;
  if (tag(xml, 'privacyState') && tag(xml, 'privacyState') !== 'public') return null;
  const list = [...xml.matchAll(/<achievement([^>]*)>([\s\S]*?)<\/achievement>/g)].map(([, attr, body]) => {
    const at = +tag(body, 'unlockTimestamp') || 0;
    const closed = /closed="1"/.test(attr) || at > 0;
    return { name: tag(body, 'name'), desc: tag(body, 'description'), icon: closed ? tag(body, 'iconClosed') : tag(body, 'iconOpen'), done: closed, at: at ? at * 1000 : 0 };
  }).filter(a => a.name);
  if (!list.length) return null;
  const done = list.filter(a => a.done).length;
  const recent = list.filter(a => a.done && a.at).sort((a, b) => b.at - a.at).slice(0, 5)
    .map(({ name, desc, icon, at }) => ({ name, desc: desc.replace(/\s*\((?:[^()]*?) only\)\s*$/i, '').slice(0, 140), icon, at }));
  return { game: tag(xml, 'gameName'), total: list.length, done, pct: Math.round(done / list.length * 100), recent };
}

// Сводка для сайта: прогресс по играм и последние открытые достижения из всех игр.
function achievementsSummary(byApp, games) {
  const out = { games: {}, recent: [] };
  const names = Object.fromEntries((games || []).map(g => [String(g.appid), g.name]));
  for (const [appid, a] of Object.entries(byApp || {})) {
    if (!a || !a.total) continue;
    out.games[appid] = { done: a.done, total: a.total, pct: a.pct };
    for (const r of a.recent || []) out.recent.push(Object.assign({ game: names[appid] || a.game || '', appid }, r));
  }
  out.recent.sort((a, b) => b.at - a.at); out.recent = out.recent.slice(0, 6);
  return Object.keys(out.games).length ? out : null;
}

// ---------- программы: релизы с GitHub ----------
function cleanNotes(body) {
  const lines = String(body || '').replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').split('\n')
    .map(l => l.replace(/^#+\s*/, '').replace(/^[-*+]\s+/, '').replace(/\*\*|__|`/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim())
    .filter(l => l && !/^(full changelog|what'?s changed|что нового|изменения|changelog)[:\s]*$/i.test(l) && !/^\*?\*?full changelog/i.test(l) && !/^https?:\/\//.test(l));
  return lines.slice(0, 3).map(l => l.length > 120 ? l.slice(0, 117) + '…' : l);
}
function releaseSummary(releases) {
  const list = (releases || []).filter(r => r && !r.draft);
  if (!list.length) return null;
  const pub = list.filter(r => !r.prerelease);
  const last = (pub.length ? pub : list).slice().sort((a, b) => Date.parse(b.published_at || b.created_at) - Date.parse(a.published_at || a.created_at))[0];
  const downloads = list.reduce((s, r) => s + (r.assets || []).reduce((t, a) => t + (+a.download_count || 0), 0), 0);
  return { tag: last.tag_name || last.name || '', name: last.name || '', at: Date.parse(last.published_at || last.created_at) || 0,
    url: last.html_url || '', downloads, notes: cleanNotes(last.body), count: list.length };
}
// Первый осмысленный абзац README — описание для репозитория без описания.
function readmeBlurb(md) {
  const text = String(md || '').replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/```[\s\S]*?```/g, '');
  for (const para of text.split(/\n\s*\n/)) {
    const p = para.split('\n').filter(l => !/^\s*(#|!\[|<|\||>|\[!\[|---|===)/.test(l)).join(' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`|<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (p.length >= 25 && /[a-zа-яё]/i.test(p)) return p.length > 220 ? p.slice(0, 217).replace(/\s+\S*$/, '') + '…' : p;
  }
  return '';
}

// ---------- «сейчас запущено»: процессы Windows → мои программы ----------
const normName = s => String(s || '').toLowerCase().replace(/\.exe$/, '').replace(/[^a-zа-яё0-9]/g, '');
// Вывод `tasklist /fo csv /nh`: "Name.exe","PID","Session","#","Mem"
function parseTasklist(out) {
  const names = new Set();
  for (const line of String(out || '').split(/\r?\n/)) { const m = line.match(/^"([^"]+)"/); if (m) names.add(m[1]); }
  return [...names];
}
// repos: [{ name, aliases?:[] }] → имена репозиториев, чья программа сейчас открыта.
// windowed — процессы с видимым окном (null — не знаем, тогда хватает того, что процесс запущен).
// Программа, свёрнутая в трей (окно закрыли крестиком, а процесс живёт), открытой не считается —
// кроме TRAY_APPS, которые и работают из трея.
function matchRunning(procs, repos, skip, windowed = null) {
  const have = new Set((procs || []).map(normName).filter(Boolean));
  const win = windowed ? new Set([...windowed].map(normName).filter(Boolean)) : null;
  const no = new Set((skip || []).map(normName));
  const tray = new Set(TRAY_APPS.map(normName));
  const out = [];
  for (const r of repos || []) {
    const keys = [r.name].concat(r.aliases || []).map(normName).filter(k => k.length >= 3);
    if (no.has(normName(r.name))) continue;
    if (!keys.some(k => have.has(k))) continue;
    if (win && !tray.has(normName(r.name)) && !keys.some(k => win.has(k))) continue;
    out.push(r.name);
  }
  return out;
}
// Вывод PowerShell: по имени процесса (без .exe) в строке — те, у кого есть видимое главное окно.
function parseWindowed(out) {
  return new Set(String(out || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean));
}
// Программы, которые работают из трея без окна, — для них хватает запущенного процесса.
const TRAY_APPS = ['MidnightClips', 'DiscordMonitror'];
// Известные имена процессов, которые не совпадают с именем репозитория.
const RUN_ALIASES = {
  CyberDirStart: ['CyberDirStat', 'windirstat'],
  'MP3-Player': ['MP3 Player', 'MP3Player', 'MP3 Плеер'],
  DiscordMonitror: ['DiscordMonitor', 'Music Discord', 'MusicDiscord', 'Music → Discord'],
  NekoBoxP3R: ['nekobox', 'NekoBox P3R', 'nekoray'],
  StealYourVoice: ['Steal Your Voice'],
  AttackOnShadow: ['Attack On Shadow'],
  MidnightClips: ['Midnight Clips'],
};

// ---------- карта активности за год: минуты в играх по дням ----------
function bumpYear(year, date, minutes, keepDays = 371, now = Date.now()) {
  year = year || {};
  if (minutes > 0) year[date] = Math.round(((year[date] || 0) + minutes) * 10) / 10;
  const old = new Date(now - keepDays * 864e5).toLocaleDateString('sv-SE');
  for (const k of Object.keys(year)) if (k < old) delete year[k];
  return year;
}
// Начальное заполнение из недельной истории игр (act.games.days).
function seedYear(year, days) {
  year = year || {};
  for (const [d, games] of Object.entries(days || {})) {
    if (year[d] != null) continue;
    const vals = Object.values(games || {});
    // в один день одна игра может идти параллельно с другой (Steam + Discord) — берём максимум, а не сумму
    const m = vals.length ? Math.max(...vals) : 0;
    if (m > 0) year[d] = Math.round(m * 10) / 10;
  }
  return year;
}

// ---------- не игры: программы, которые Discord показывает как «Играет» (запись клипов идёт поверх любой игры) ----------
const isTool = name => /^midnight\s*clips$/i.test(String(name || '').trim());
// Убирает их из уже накопленного: из игр по дням — совсем, а день в карте за год ужимает до суммы настоящих игр
// (больше неё в играх быть не могло). Дни старше games.days не трогает: по ним разбивки уже нет.
function dropTools(games, year) {
  let changed = false;
  for (const [d, day] of Object.entries((games && games.days) || {})) {
    const tools = Object.keys(day).filter(isTool);
    if (!tools.length) continue;
    tools.forEach(t => delete day[t]); changed = true;
    const real = Math.round(Object.values(day).reduce((s, m) => s + m, 0) * 10) / 10;
    if (year && year[d] > real) { if (real > 0) year[d] = real; else delete year[d]; }
  }
  return changed;
}

module.exports = { isTool, dropTools, parseAchievements, achievementsSummary, releaseSummary, cleanNotes, readmeBlurb,
  parseTasklist, parseWindowed, matchRunning, normName, RUN_ALIASES, TRAY_APPS, bumpYear, seedYear };
