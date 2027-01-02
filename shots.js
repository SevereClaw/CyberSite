// Скриншоты из LunaShot на этом же компьютере: снимки, отправленные «на сайт», она кладёт
// в «Изображения\Lunashot\На сайт». Что лежит в этой папке, то и на сайте: удалил файл — снимок исчез.
// LunaShot на другом компьютере передаёт свою папку через канал Discord (вебхук): сообщение удалено — снимок исчез.
// Картинки живут в отдельном gist: основной обновляется каждые несколько минут, и таскать их с ним незачем.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');

const KEEP = 12;                          // сколько последних снимков показывать
const FULL = 1600, THUMB = 480;           // ширина большой картинки и превью
const MAX_BYTES = 60e6;                   // больше — не снимок экрана
const IMAGE = /\.(png|jpe?g|webp)$/i;
const TEXTS = 'captions.json';            // подписи к снимкам: их пишет LunaShot рядом с ними
const LIST = 'shots.json', fullName = id => `shot-${id}.txt`;

// подпись — одна строка
const caption = t => typeof t === 'string' ? [...t.replace(/[\s\u0000-\u001f]+/g, ' ').trim()].slice(0, 120).join('') : '';
const withText = (s, t) => { const { text, ...rest } = s; return t ? { ...rest, text: t } : rest; };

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
  let texts = {};
  try { texts = JSON.parse(fs.readFileSync(path.join(dir, TEXTS), 'utf8')) || {}; } catch (e) {}     // без подписей снимок всё равно покажем
  const out = [];
  for (const name of names) {
    if (!IMAGE.test(name)) continue;
    let st; try { st = fs.statSync(path.join(dir, name)); } catch (e) { continue; }
    if (!st.isFile() || !st.size || st.size > MAX_BYTES) continue;
    out.push(withText({ id: crypto.createHash('sha1').update(name + '|' + st.size).digest('hex').slice(0, 12), name, time: shotTime(name, st.mtimeMs) }, caption(texts[name])));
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
        id: crypto.createHash('sha1').update('discord|' + a.id).digest('hex').slice(0, 12), name,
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

/* store — { gist, v, list: [{ id, name, time, w, h, game, char, charId, text }] }, его хранит бот; превью — в thumbs (по id).
   remote() — снимки с другого компьютера (см. fromMessages); его ошибка отменяет проход, чтобы не снести их с сайта.
   sync() приводит gist в соответствие с папкой и возвращает true, если что-то поменялось. */
function createShots({ dir = defaultDir(), gh, store, render: draw, remote = async () => [], about = () => ({}), save = () => {}, log = () => {} }) {
  const bad = new Set();                                  // не картинки: не пробуем снова каждые 20 секунд
  let running = false;
  const files = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === null ? null : { content: v }]));
  const listFile = (list, thumbs) => JSON.stringify({ m: Object.fromEntries(list.map(s => [s.id, thumbs[s.id]]).filter(x => x[1])) });
  const create = async f => (await gh('POST', '/gists', { description: 'SevereClaw: скриншоты для severeclaw.github.io', public: true, files: files(f) })).id;
  const drop = async id => { try { await gh('DELETE', '/gists/' + id); return true; } catch (e) { if (/GitHub 404/.test(e.message)) return true; log('Скриншоты: старый gist не удалил —', e.message); return false; } };

  async function sync({ paused = false } = {}) {
    if (running) return false;
    running = true;
    try {
      store.list = store.list || []; store.thumbs = store.thumbs || {}; store.trash = store.trash || [];
      // не удалившееся в прошлый раз — дочищаем
      for (const id of store.trash.slice()) if (await drop(id)) { store.trash = store.trash.filter(x => x !== id); save(); }
      const far = await remote(), local = listShots(dir, Infinity), here = new Set(local.map(s => s.name));
      const all = [...local, ...far.filter(s => !here.has(s.name))].filter(s => !bad.has(s.id)).sort((a, b) => b.time - a.time);
      const source = new Map(all.map(s => [s.id, s]));
      const load = id => { const s = source.get(id); return s.load ? s.load() : fs.readFileSync(path.join(dir, s.name)); };
      const want = all.slice(0, KEEP), have = new Map(store.list.map(s => [s.id, s]));
      const gone = store.list.filter(s => !all.some(x => x.id === s.id));          // файл удалили
      const aged = store.list.filter(s => !gone.includes(s) && !want.some(x => x.id === s.id));   // вытеснили новые
      const add = {}, next = []; let renamed = 0;
      for (const s of want) {
        const was = have.get(s.id);
        if (was) {
          const same = paused || (was.text || '') === (s.text || '');      // невидимка: новая подпись подождёт
          if (!same) renamed++;
          next.push(same ? was : withText(was, s.text)); continue;
        }
        if (paused) continue;                             // невидимка: новое подождёт
        const buf = s.load && await s.load();             // сеть подвела — попробуем в следующий раз
        let r;
        try { r = draw(buf || load(s.id)); }
        catch (e) { bad.add(s.id); log(`Скриншоты: «${s.name}» не показать — ${e.message}`); continue; }
        add[s.id] = r;
        next.push(Object.assign({ id: s.id, name: s.name, time: s.time }, { w: r.w, h: r.h }, about(s.time), s.text ? { text: s.text } : {}));
      }
      const fresh = Object.keys(add);
      if (!gone.length && !fresh.length && !aged.length) {
        if (!renamed) return false;
        store.list = next; save(); log(`Скриншоты: новых подписей ${renamed}`);       // картинки те же, gist не трогаем
        return true;
      }
      const thumbs = Object.fromEntries(next.map(s => [s.id, add[s.id] ? add[s.id].thumb : store.thumbs[s.id]]));
      const old = store.gist || null;
      const put = (id, f) => gh('PATCH', '/gists/' + id, { files: files(f) });
      let gist = old;
      if (!next.length) gist = null;
      else if (gone.length || !old) {
        // Убрали снимок — новый gist вместо старого: в истории правок старого картинка осталась бы доступной
        gist = await create({ [LIST]: listFile(next, thumbs) });
        try {
          // картинки — по одной: всё сразу не успевает уйти через медленный VPN
          for (const s of next) await put(gist, { [fullName(s.id)]: (add[s.id] || draw(await load(s.id))).full });
        } catch (e) { store.trash.push(gist); save(); throw e; }
      } else {
        try {
          for (const id of fresh) await put(old, { [fullName(id)]: add[id].full });
          await put(old, Object.assign({ [LIST]: listFile(next, thumbs) }, Object.fromEntries(aged.map(s => [fullName(s.id), null]))));
        } catch (e) {
          if (!/GitHub 404/.test(e.message)) throw e;
          store.gist = null; store.list = []; save(); throw new Error('gist со снимками пропал, соберу заново');
        }
      }
      Object.assign(store, { gist, list: next, thumbs, v: Date.now().toString(36) });
      if (old && old !== gist) store.trash.push(old);
      save();
      for (const id of store.trash.slice()) if (await drop(id)) { store.trash = store.trash.filter(x => x !== id); save(); }
      log(`Скриншоты: на сайте ${next.length}` + (fresh.length ? `, новых ${fresh.length}` : '') + (gone.length ? `, убрано ${gone.length}` : ''));
      return true;
    } finally { running = false; }
  }
  // что уходит на сайт в activity.json (без имён файлов и самих картинок)
  const siteData = () => store.gist && (store.list || []).length
    ? { gist: store.gist, v: store.v, list: store.list.map(({ name, ...s }) => s) } : null;
  return { sync, siteData, dir };
}

module.exports = { createShots, listShots, fromMessages, shotTime, render, defaultDir, KEEP };
