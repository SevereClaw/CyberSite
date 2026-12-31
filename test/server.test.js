// сервер: образ собирается из *.js в корне, без Electron бот загружается, а то, что есть только на ПК, не трогает
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const Module = require('module'), load = Module._load;
Module._load = function (id, ...a) { if (id === 'electron') throw new Error('на сервере Electron нет'); return load.call(this, id, ...a); };
const { DEFAULTS, norm, SITE_GUILD } = require('../config');
const { createBot, checkConfig } = require('../bot');

const old = norm(Object.assign({}, DEFAULTS, { guildId: '1', friends: ['952898114321281084', 'x', '952898114321281084'] }));
assert.deepStrictEqual([old.guildId, old.friends.length, old.friends[0].id], [SITE_GUILD, 1, '952898114321281084']);
assert.strictEqual(norm(Object.assign({}, old, { guildId: '123456789012345678' })).guildId, '123456789012345678');
assert.ok(checkConfig(Object.assign({}, DEFAULTS)));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-')), cfg = Object.assign({}, DEFAULTS, { shotsDir: path.join(dir, 'нет') });
const bot = createBot({ cfg, dataDir: dir, saveCfg() {}, log() {}, local: false, images: { renderHtml: async () => {}, shrink: async () => null } });
assert.ok(bot.start && bot.stop);
const src = fs.readFileSync(path.join(__dirname, '../bot.js'), 'utf8');
assert.match(src, /if \(!local \|\| cfg\.shots === false/, 'на сервере снимки LunaShot трогать нельзя: сотрёт их с сайта');
assert.match(src, /if \(!local \|\| process\.platform/);
fs.rmSync(dir, { recursive: true });
console.log('server ok'); process.exit(0);
