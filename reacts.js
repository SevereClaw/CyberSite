// Реакции гостей на снимки и клипы в «Моментах»: 🔥 😂 💀, от одного браузера — одна на каждый.
// Сайт присылает, какая реакция стоит теперь (или что её сняли), поэтому повтор события ничего не портит.
// Всё, что прислано, можно подделать, поэтому: только существующие снимки и клипы, потолок на браузер,
// на один снимок и общий, а браузерам, которых бот ещё не видел среди гостей, — совсем маленький.
'use strict';

const KINDS = ['fire', 'lol', 'dead'];
const ITEMS = 400;                        // для скольких снимков и клипов помнить реакции
const SEEN = 30;                          // о скольких последних событиях сказать сайту «принято»

// store — { items: { ключ: { at, by: { vid: реакция } } }, seen: [id событий] }; exists(ключ) — есть ли это на сайте
function createReacts({ store, guard, exists, isGuest, save = () => {} }) {
  store.items = store.items || {}; store.seen = store.seen || [];

  // true — счётчики поменялись
  function take(m) {
    const key = String(m.k || ''), vid = m.vid, r = m.r || '';
    if (!vid || !/^[sc]:[\w-]{4,40}$/.test(key) || (r && !KINDS.includes(r)) || !exists(key)) return false;
    const item = Object.hasOwn(store.items, key) ? store.items[key] : null, was = (item && Object.hasOwn(item.by, vid) && item.by[vid]) || '';
    const e = /^[\w-]{4,24}$/.test(String(m.e || '')) ? String(m.e) : '';
    const seen = () => { if (e) store.seen = [...store.seen, e].slice(-SEEN); };
    if (was === r) { seen(); return false; }
    if (!guard.allow('reactVid', vid, true)) return false;              // один гость щёлкает без конца — не повод для тревоги
    if (!isGuest(vid) && !guard.allow('reactNew')) return false;
    if (!guard.allow('reactItem', key) || !guard.allow('react')) return false;
    const it = item || (store.items[key] = { at: 0, by: {} });
    if (r) it.by[vid] = r; else delete it.by[vid];
    it.at = Date.now();
    const keys = Object.keys(store.items);
    if (keys.length > ITEMS) keys.sort((a, b) => store.items[a].at - store.items[b].at).slice(0, keys.length - ITEMS).forEach(k => delete store.items[k]);
    seen();
    save();
    return true;
  }

  // для сайта: счётчики без самих гостей
  function siteData() {
    const counts = {};
    for (const [key, it] of Object.entries(store.items)) {
      const c = {}; for (const r of Object.values(it.by)) c[r] = (c[r] || 0) + 1;
      if (Object.keys(c).length && exists(key)) counts[key] = c;
    }
    return { counts, seen: store.seen };
  }
  return { take, siteData };
}

module.exports = { createReacts, KINDS };
