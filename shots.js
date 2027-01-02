// Скриншоты из LunaShot на этом же компьютере: снимки, отправленные «на сайт», она кладёт
// в «Изображения\Lunashot\На сайт». Что лежит в этой папке, то и на сайте: удалил файл — снимок исчез.
// LunaShot на другом компьютере передаёт свою папку через канал Discord (вебхук): сообщение удалено — снимок исчез.
// Картинки живут в отдельном gist: основной обновляется каждые несколько минут, и таскать их с ним незачем.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');

const KEEP = 100;                         // сколько последних снимков показывать
const PACK = 10, BATCH = 10;              // снимков в одном gist; новых за один проход
const FULL = 1600, THUMB = 480;           // ширина большой картинки и превью
const MAX_BYTES = 60e6;                   // больше — не снимок экрана
const IMAGE = /\.(png|jpe?g|webp)$/i;
const TEXTS = 'captions.json';            // подписи к снимкам: их пишет LunaShot рядом с ними
const APPS = 'apps.json';                 // и в какой программе сделаны
const LIST = 'shots.json', fullName = id => `shot-${id}.txt`;

// подпись — одна строка
const caption = t => typeof t === 'string' ? [...t.replace(/[\s\u0000-\u001f]+/g, ' ').trim()].slice(0, 120).join('') : '';
const withText = (s, t) => { const { text, ...rest } = s; return t ? { ...rest, text: t } : rest; };

// Программа, в которой сделан снимок, — для фильтра по играм. LunaShot знает её по имени exe;
// браузеры, система и чаты — не игры, частые игры зовём как в Discord и Steam.
const NOT_GAME = /^(другое|проводник|рабочий стол|блокнот|explorer|notepad.*|chrom(e|ium)|google chrome|msedge.*|edge|firefox|opera.*|yandex.*|browser|brave.*|vivaldi|lunashot|cybersite|midnightclips|discord.*|telegram.*|whatsapp.*|steam|steamwebhelper|spotify|obs\d*|vlc|photos.*|фотографии|параметры|taskmgr|cmd|powershell|windowsterminal|code|electron)$/i;
const GAMES = { gmod: "Garry's Mod", hl2: "Garry's Mod", cs2: 'Counter-Strike 2', dota2: 'Dota 2', javaw: 'Minecraft', robloxplayerbeta: 'Roblox', gta5: 'Grand Theft Auto V', r5apex: 'Apex Legends', genshinimpact: 'Genshin Impact', rustclient: 'Rust' };
const gameOf = app => !app || NOT_GAME.test(app) ? '' : Object.hasOwn(GAMES, app.toLowerCase()) ? GAMES[app.toLowerCase()] : app;

function defaultDir() {
  let pics = null;
  try { pics = require('electron').app.getPath('pictures'); } catch (e) {}     // учитывает и перенос в OneDrive
  return path.join(pics || path.join(os.homedir(), 'Pictures'), 'Lunashot', 'На сайт');
}

// «2026-12-25_03-50-11.png», «2026-12-25_03-50-11_2.png» → время снимка
function shotTime(name, fallback) {
  const m = String(name).match(/^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})(?:_\d+)?\./);
  return (m && new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime()) || Math.round(fallback) || null;
}

// Снимки в папке, новые первыми. Папки нет — снимков нет; другие ошибки (диск, права) — исключение,
// чтобы из-за сбоя не снести всё с сайта.
function listShots(dir, keep = KEEP) {
  let names;
  try { names = fs.readdirSync(dir); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const notes = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) || {}; } catch (e) { return {}; } };     // без подписей снимок всё равно покажем
  const texts = notes(TEXTS), apps = notes(APPS);
  const out = [];
  for (const name of names) {
    if (!IMAGE.test(name)) continue;
    let st; try { st = fs.statSync(path.join(dir, name)); } catch (e) { continue; }
    if (!st.isFile() || !st.size || st.size > MAX_BYTES) continue;
    out.push(withText({ id: crypto.createHash('sha1').update(name + '|' + st.size).digest('hex').slice(0, 12), name, app: caption(apps[name]), time: shotTime(name, st.mtimeMs) }, caption(texts[name])));
  }
  return out.sort((a, b) => b.time - a.time).slice(0, keep);
}

// Снимки из канала Discord: картинки, отправленные вебхуком LunaShot; выложенное людьми руками пропускаем.
// Одно и то же имя дважды (повтор после обрыва связи) — один снимок. load() скачивает картинку.
function fromMessages(messages, get = fetch) {
  const out = new Map();
  for (const msg of messages) {
    if (!msg || !(msg.webhookId || msg.webhook_id)) continue;
    const atts = msg.attachments && typeof msg.attachments.values === 'function' ? [...msg.attachments.values()] : (msg.attachments || []);
    for (const a of atts) {
      const name = a.name || a.filename || '';
      if (!IMAGE.test(name) || out.has(name) || a.size > MAX_BYTES) continue;
      out.set(name, withText({
        id: crypto.createHash('sha1').update('discord|' + a.id).digest('hex').slice(0, 12), name, app: caption(a.description),
        time: shotTime(name, msg.createdTimestamp || Date.parse(msg.timestamp)),
        load: async () => {
          const r = await get(a.url, { signal: AbortSignal.timeout(60_000) });
          if (!r.ok) throw new Error(`«${name}» не скачался из Discord — ${r.status}`);
          return Buffer.from(await r.arrayBuffer());
        },
      }, caption(msg.content)));
    }
  }
  return [...out.values()];
}

// nativeImage из Electron: большая картинка и превью (JPEG, как data:-ссылки)
function render(buf, ni) {
  const img = ni.createFromBuffer(buf);
  if (img.isEmpty()) throw new Error('картинка не читается');
  const { width: w, height: h } = img.getSize();
  const jpeg = (max, q) => 'data:image/jpeg;base64,' + (w > max ? img.resize({ width: max, quality: 'best' }) : img).toJPEG(q).toString('base64');
  return { w, h, full: jpeg(FULL, 82), thumb: jpeg(THUMB, 74) };
}

/* store — { packs: [{ gist, v }], list: [{ id, name, time, w, h, game, char, charId, text, gist }], thumbs: { id: превью }, trash }, его хранит бот.
   Снимки лежат пачками по PACK, каждая в своём gist: убрали один — пересобирается только его пачка.
   remote() — снимки с другого компьютера (см. fromMessages); его ошибка отменяет проход, чтобы не снести их с сайта.
   sync() приводит пачки в соответствие с папкой и возвращает true, если что-то поменялось. За раз — не больше BATCH новых. */
function createShots({ dir = defaultDir(), gh, store, render: draw, remote = async () => [], about = () => ({}), save = () => {}, log = () => {} }) {
  const bad = new Set();                                  // не картинки: не пробуем снова каждые 20 секунд
  let running = false;
  const files = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === null ? null : { content: v }]));
  const listFile = list => JSON.stringify({ m: Object.fromEntries(list.map(s => [s.id, store.thumbs[s.id]]).filter(x => x[1])) });
  const create = async f => (await gh('POST', '/gists', { description: 'SevereClaw: скриншоты для severeclaw.github.io', public: true, files: files(f) })).id;
  const drop = async id => { try { await gh('DELETE', '/gists/' + id); return true; } catch (e) { if (/GitHub 404/.test(e.message)) return true; log('Скриншоты: старый gist не удалил —', e.message); return false; } };
  const sweep = async () => { for (const id of store.trash.slice()) if (await drop(id)) { store.trash = store.trash.filter(x => x !== id); save(); } };
  const inside = gist => store.list.filter(s => s.gist === gist);
  const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  function prepare() {
    store.list = store.list || []; store.thumbs = store.thumbs || {}; store.trash = store.trash || []; store.packs = store.packs || [];
    if ('gist' in store) {                                 // до архива все снимки лежали в одном gist
      if (store.gist) { store.packs.push({ gist: store.gist, v: store.v || stamp() }); store.list.forEach(s => { s.gist = s.gist || store.gist; }); }
      delete store.gist; delete store.v;
    }
  }
  // то, что уже записано в gist, — в список; снимков, которых больше нет, в нём не остаётся
  function commit(list) {
    store.list = list.sort((a, b) => b.time - a.time);
    store.packs = store.packs.filter(p => inside(p.gist).length);
    const ids = new Set(list.map(s => s.id));
    for (const id of Object.keys(store.thumbs)) if (!ids.has(id)) delete store.thumbs[id];
    save();
  }
  async function put(gist, f) {
    try { await gh('PATCH', '/gists/' + gist, { files: files(f) }); }
    catch (e) {
      if (!/GitHub 404/.test(e.message) || !store.packs.some(p => p.gist === gist)) throw e;
      commit(store.list.filter(s => s.gist !== gist));
      throw new Error('gist со снимками пропал, соберу заново');
    }
  }

  async function sync({ paused = false } = {}) {
    if (running) return false;
    running = true;
    try {
      prepare();
      await sweep();                                       // не удалившееся в прошлый раз — дочищаем
      const far = await remote(), local = listShots(dir, Infinity), here = new Set(local.map(s => s.name));
      const all = [...local, ...far.filter(s => !here.has(s.name))].filter(s => !bad.has(s.id)).sort((a, b) => b.time - a.time);
      const source = new Map(all.map(s => [s.id, s])), want = new Map(all.slice(0, KEEP).map(s => [s.id, s]));
      const load = async id => { const s = source.get(id); return s.load ? await s.load() : fs.readFileSync(path.join(dir, s.name)); };
      const gone = store.list.filter(s => !source.has(s.id)).length;
      let aged = 0, renamed = 0, added = 0;

      for (const pack of store.packs.slice()) {
        const now = inside(pack.gist), stay = now.filter(s => want.has(s.id));
        if (stay.length === now.length) continue;
        const rest = store.list.filter(s => s.gist !== pack.gist);
        if (!stay.length) { store.trash.push(pack.gist); commit(rest); continue; }
        const old = now.filter(s => source.has(s.id) && !want.has(s.id));          // вытеснили новые
        if (old.length + stay.length === now.length) {
          await put(pack.gist, Object.assign({ [LIST]: listFile(stay) }, Object.fromEntries(old.map(s => [fullName(s.id), null]))));
          aged += old.length; pack.v = stamp(); commit([...rest, ...stay]);
          continue;
        }
        // Убрали снимок — новый gist вместо старого: в истории правок старого картинка осталась бы доступной
        const gist = await create({ [LIST]: listFile(stay) });
        try {
          // картинки — по одной: всё сразу не успевает уйти через медленный VPN
          for (const s of stay) await put(gist, { [fullName(s.id)]: draw(await load(s.id)).full });
        } catch (e) { store.trash.push(gist); save(); throw e; }
        store.trash.push(pack.gist);
        store.packs[store.packs.indexOf(pack)] = { gist, v: stamp() };
        commit([...rest, ...stay.map(s => ({ ...s, gist }))]);
      }

      if (!paused) {                                       // невидимка: новые снимки и подписи подождут
        const next = store.list.map(s => { const t = want.get(s.id).text; if ((s.text || '') === (t || '')) return s; renamed++; return withText(s, t); });
        if (renamed) commit(next);                         // картинки те же, gist не трогаем
      }
      const have = new Set(store.list.map(s => s.id)), queue = paused ? [] : [...want.values()].filter(s => !have.has(s.id));
      const left = Math.max(0, queue.length - BATCH);
      queue.length = Math.min(queue.length, BATCH);
      while (queue.length) {
        let pack = store.packs.find(p => inside(p.gist).length < PACK);
        const fresh = [], room = PACK - (pack ? inside(pack.gist).length : 0);
        while (queue.length && fresh.length < room) {
          const s = queue.shift(), buf = await load(s.id);  // сеть подвела — попробуем в следующий раз
          let r;
          try { r = draw(buf); }
          catch (e) { bad.add(s.id); log(`Скриншоты: «${s.name}» не показать — ${e.message}`); continue; }
          fresh.push({ full: r.full, thumb: r.thumb, s: Object.assign({ id: s.id, name: s.name, time: s.time, w: r.w, h: r.h }, about(s.time, s.app), s.text ? { text: s.text } : {}) });
        }
        if (!fresh.length) continue;
        fresh.forEach(x => { store.thumbs[x.s.id] = x.thumb; });
        const list = listFile([...(pack ? inside(pack.gist) : []), ...fresh.map(x => x.s)]);
        const made = !pack;
        if (made) pack = { gist: await create({ [LIST]: list }) };
        try {
          for (const x of fresh) await put(pack.gist, { [fullName(x.s.id)]: x.full });
          if (!made) await put(pack.gist, { [LIST]: list });
        } catch (e) { if (made) { store.trash.push(pack.gist); save(); } throw e; }
        pack.v = stamp();
        if (made) store.packs.push(pack);
        added += fresh.length;
        commit([...store.list, ...fresh.map(x => ({ ...x.s, gist: pack.gist }))]);
      }
      if (!gone && !aged && !renamed && !added) return false;
      await sweep();
      log(`Скриншоты: на сайте ${store.list.length}` + (added ? `, новых ${added}` : '') + (gone ? `, убрано ${gone}` : '') + (renamed ? `, новых подписей ${renamed}` : '') + (left ? `, догружу ещё ${left}` : ''));
      return true;
    } finally { running = false; }
  }
  // что уходит на сайт в activity.json (без имён файлов и самих картинок); p — номер пачки
  function siteData() {
    prepare();
    const no = new Map(store.packs.map((p, i) => [p.gist, i]));
    return store.list.length ? { packs: store.packs.map(p => ({ ...p })), list: store.list.map(({ name, gist, ...s }) => ({ ...s, p: no.get(gist) })) } : null;
  }
  return { sync, siteData, dir };
}

module.exports = { createShots, listShots, fromMessages, shotTime, render, defaultDir, gameOf, KEEP, PACK, BATCH };
