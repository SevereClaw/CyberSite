// CyberSite без окна: тот же бот из bot.js, но на сервере (Linux). Настройки и статистика — в папке CYBERSITE_DATA.
//   node server/index.js check   проверить настройки, связь и картинки. К Discord не подключается, на сайт ничего не пишет
//   node server/index.js start   запустить бота (на компьютере он в это время должен быть выключен)
'use strict';
const fs = require('fs'), path = require('path');
const { createBot, checkConfig } = require('../bot');
const { DEFAULTS, readJson, looksLikeConfig, norm } = require('../config');
const images = require('./render');

const DATA = process.env.CYBERSITE_DATA || path.join(__dirname, 'data');
const CFG_PATH = path.join(DATA, 'config.json');
const log = (...a) => console.log(new Date().toLocaleString('ru-RU') + '  ' + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '));

function loadCfg() {
  let raw;
  try { raw = readJson(CFG_PATH); }
  catch (e) { throw new Error(e.code === 'ENOENT' ? `Нет файла ${CFG_PATH}: скопируй его из папки с настройками программы.` : `Не читается ${CFG_PATH}: ${e.message}`); }
  if (!looksLikeConfig(raw)) throw new Error(`${CFG_PATH} не похож на настройки CyberSite.`);
  const cfg = norm(Object.assign({}, DEFAULTS, raw)), err = checkConfig(cfg);
  if (err) throw new Error(err);
  return cfg;
}
// сначала во временный файл: если сервер выключится посреди записи, настройки уцелеют
function saveCfg(c) {
  const tmp = CFG_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(c, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, CFG_PATH);
}

async function check() {
  let bad = 0;
  const step = async (name, fn) => {
    try { console.log(`✓ ${name}: ${await fn()}`); } catch (e) { bad++; console.log(`✗ ${name}: ${e.message}`); }
  };
  const api = async (url, auth) => {
    const r = await fetch(url, { headers: { Authorization: auth, 'User-Agent': 'CyberSite' }, signal: AbortSignal.timeout(20_000) })
      .catch(e => { throw new Error('нет связи — ' + ((e.cause && e.cause.code) || e.message)); });
    if (r.status === 401) throw new Error('токен не подходит');
    if (!r.ok) throw new Error('ответ ' + r.status);
    return r.json();
  };
  let cfg = null;
  await step('Настройки', () => { cfg = loadCfg(); return 'прочитаны'; });
  await step('Папка с данными', () => { const f = path.join(DATA, '.check'); fs.writeFileSync(f, ''); fs.unlinkSync(f); return 'запись работает'; });
  await step('Статистика гостей', () => fs.existsSync(path.join(DATA, 'visitors-data.json')) ? 'найдена' : 'файла visitors-data.json нет — счёт начнётся с нуля');
  if (cfg) {
    await step('Discord', async () => 'бот ' + (await api('https://discord.com/api/v10/users/@me', 'Bot ' + cfg.discordToken)).username);
    await step('GitHub', async () => 'аккаунт ' + (await api('https://api.github.com/user', 'token ' + cfg.githubToken)).login);
  }
  await step('Картинки', async () => {
    const img = await images.renderHtml('<!DOCTYPE html><body style="margin:0;background:#05070d;color:#66e0ff;font:48px sans-serif"><p style="margin:0;padding:40px">CyberSite: проверка</p></body>', 600, 'auto');
    const { width, height } = img.getSize(); return `рисуются (${width}×${height})`;
  });
  console.log(`Часы сервера: ${new Date().toLocaleString('ru-RU')} — должны совпадать с твоими (часовой пояс — TZ в docker-compose.yml)`);
  console.log(bad ? `Не готово, ошибок: ${bad}.` : 'Всё готово.');
  return bad ? 1 : 0;
}

async function start() {
  const cfg = loadCfg();
  let bot = null, timer = null, tries = 0, stopping = false;
  async function run() {
    clearTimeout(timer);
    if (bot) { const b = bot; bot = null; await b.stop().catch(() => {}); }
    if (stopping) return;
    const b = bot = createBot({ cfg, dataDir: DATA, saveCfg, log, local: false, images, restart: () => { if (bot === b) { tries = 0; run(); } } });
    try { await b.start(); tries = 0; }
    catch (e) {
      if (bot !== b || stopping) return;
      log('Бот не запустился:', e.message);
      // само не исправится: ждём, пока поправят настройки и перезапустят
      if (/токен неверный|INTENT|Reset Token/i.test(e.message)) { log('Исправь это и перезапусти бота.'); timer = setInterval(() => {}, 1 << 30); return; }
      const wait = Math.min(30_000 * 2 ** tries++, 300_000);
      log(`Попробую снова через ${Math.round(wait / 1000)} с`);
      timer = setTimeout(run, wait);
    }
  }
  const stop = async sig => {
    if (stopping) return; stopping = true;
    log(`Останавливаюсь (${sig})`); clearTimeout(timer);
    if (bot) await Promise.race([bot.stop(), new Promise(r => setTimeout(r, 10_000))]).catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', () => stop('SIGTERM')); process.on('SIGINT', () => stop('SIGINT'));
  // Electron такие ошибки только пишет в журнал, а Node завершает программу
  process.on('unhandledRejection', e => log('Ошибка:', (e && e.message) || String(e)));
  await run();
}

if (require.main === module) {
  const cmd = process.argv[2];
  const job = cmd === 'check' ? check().then(c => process.exit(c)) : cmd === 'start' ? start() : Promise.reject(new Error('Напиши check (проверка) или start (запуск).'));
  job.catch(e => { console.error(e.message); process.exit(1); });
}
module.exports = { check, start };
