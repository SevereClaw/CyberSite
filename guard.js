// CyberSite: защита от спама через ntfy.
// Топик ntfy публичный: писать в него может кто угодно, а не только сайт,
// и всё, что сайт присылает о себе (vid, «уже был»), отправитель может выдумать.
// Поэтому у каждого вида событий есть общий потолок за окно времени:
// лишнее отбрасывается целиком — не попадает ни в счётчики, ни в Discord, ни в отзывы.

const MAX_MESSAGE = 3000;    // сайт шлёт меньше 1 КБ; всё длиннее — не с сайта

// [сколько, за сколько мс]
const LIMITS = {
  visit:     [40, 60_000],         // заходов в минуту
  leave:     [60, 60_000],         // «гость ушёл» (дописать карточку) в минуту
  who:       [10, 60_000],         // ответов на опрос в минуту
  review:    [4, 10 * 60_000],     // отзывов за 10 минут
  reviewDay: [20, 24 * 3600_000],  // отзывов за сутки
  login:     [15, 10 * 60_000],    // попыток отметиться за 10 минут (каждая — запрос к Discord)
  ask:       [3, 10 * 60_000],     // вопросов за 10 минут
  askDay:    [30, 24 * 3600_000],  // вопросов за сутки
  react:     [60, 60_000],         // реакций в минуту
  reactItem: [60, 3600_000],       // реакций на один снимок или клип в час
  reactNew:  [10, 3600_000],       // реакций в час от браузеров, которых среди гостей ещё не было
  reactVid:  [20, 10 * 60_000],    // реакций от одного браузера за 10 минут
};

// Невидимые и управляющие символы: ими забивают текст или прячут в нём что-то.
const JUNK = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;

// Чистый однострочный текст (имя).
function cleanLine(v, max) {
  return String(v ?? '').replace(JUNK, '').replace(/\s+/g, ' ').trim().slice(0, max);
}
// Чистый многострочный текст (отзыв): не больше одной пустой строки подряд и не больше 12 строк.
function cleanText(v, max) {
  return String(v ?? '').replace(/\r\n?/g, '\n').replace(JUNK, '')
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim()
    .split('\n').slice(0, 12).join('\n').slice(0, max).trim();
}
// Для сравнения отзывов между собой: регистр, пробелы и знаки не важны.
const fingerprint = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

function createGuard({ now = () => Date.now(), onFlood = () => {} } = {}) {
  const hits = new Map();
  const dropped = {};
  let lastReport = -Infinity;

  // key — свой счёт внутри вида (на каждый снимок, на каждого гостя); quiet — не считать лишнее наплывом
  function allow(kind, key = '', quiet = false) {
    const [max, win] = LIMITS[kind], id = kind + '|' + key;
    const t = now();
    if (!hits.has(id) && hits.size > 2000) for (const [k, l] of hits) if (t - l.at(-1) >= LIMITS[k.split('|')[0]][1]) hits.delete(k);
    const list = (hits.get(id) || []).filter(x => t - x < win);
    if (list.length >= max) { if (!quiet) drop(kind); return false; }
    list.push(t); hits.set(id, list);
    return true;
  }

  // О наплыве сообщает сразу при первом отброшенном событии, дальше — не чаще раза в 5 минут
  // одной строкой со всеми цифрами. report() бот вызывает и по таймеру, чтобы досказать хвост.
  function drop(kind) {
    dropped[kind] = (dropped[kind] || 0) + 1;
    if (now() - lastReport >= 5 * 60_000) report();
  }
  function report() {
    const total = Object.values(dropped).reduce((a, b) => a + b, 0);
    if (!total) return;
    onFlood({ ...dropped }, total);
    for (const k of Object.keys(dropped)) delete dropped[k];
    lastReport = now();
  }

  // Один и тот же vid засчитывается как заход не чаще раза в 25 минут (сайт сам шлёт раз в 30).
  const seenVid = new Map();
  function freshVisit(vid) {
    if (!vid) return true;
    const t = now();
    if (seenVid.size > 5000) for (const [k, at] of seenVid) if (t - at > 25 * 60_000) seenVid.delete(k);
    const at = seenVid.get(vid);
    if (at && t - at < 25 * 60_000) return false;
    seenVid.set(vid, t);
    return true;
  }

  // Разбор одного сообщения из ntfy. Возвращает событие или null, если это мусор.
  function parse(raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return null;
    let m; try { m = JSON.parse(raw); } catch (e) { return null; }
    if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string') return null;
    m.vid = /^[a-z0-9]{1,16}$/i.test(String(m.vid || '')) ? String(m.vid) : '';
    return m;
  }

  return { allow, freshVisit, parse, report };
}

module.exports = { createGuard, cleanLine, cleanText, fingerprint, LIMITS, MAX_MESSAGE };
