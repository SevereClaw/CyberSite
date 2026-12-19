const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { readNowPlaying, patchActivity } = require('../nowplaying.js');
const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'np-')), 'nowplaying.json'), now = Date.now();
fs.writeFileSync(f, JSON.stringify({ state: 'playing', title: 'A Way of Life', artist: 'Mayumi Fujita', album: 'Persona 3 Portable OST', length: 140, updated: now / 1000 }));
const np = readNowPlaying(f, now);
assert.strictEqual(np.title, 'A Way of Life');
// строка песни вместо названия → подставляем название
const a = { type: 2, name: 'MP3 Player', details: null, state: 'Mayumi Fujita', lyric_mode: true, timestamps: { start: 0, end: 140000 }, assets: { large_text: 'Persona 3 Portable OST', large_image: 'mp:x' } };
const p = patchActivity(a, np);
assert.deepStrictEqual([p.details, p.state, p.assets.large_text, p.assets.large_image], ['A Way of Life', 'Mayumi Fujita', 'Persona 3 Portable OST', 'mp:x']);
// пауза
assert.strictEqual(patchActivity(a, Object.assign({}, np, { state: 'paused' })).state, '⏸ На паузе · Mayumi Fujita');
// чужой плеер (Spotify) не трогаем
const sp = { type: 2, name: 'Spotify', details: 'X', state: 'Y', timestamps: { start: 0, end: 200000 } };
assert.strictEqual(patchActivity(sp, np), sp);
// старая запись (плеер закрыт) не используется
assert.strictEqual(readNowPlaying(f, now + 60_000), null);
assert.strictEqual(readNowPlaying(f + '.nope', now), null);
console.log('nowplaying ok');
