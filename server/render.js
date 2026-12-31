// Картинки без Electron: страницы рисует Chromium, размер и формат меняет sharp.
// Chromium запускается на время одного снимка и закрывается: в памяти сервера постоянно не висит.
'use strict';
const fs = require('fs');
const sharp = require('sharp');
const puppeteer = require('puppeteer-core');

const CHROME = () => process.env.CHROME_PATH || ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].find(f => fs.existsSync(f));

// То же, что renderHtml из og.js: height 'auto' — по содержимому, но не больше maxH.
async function draw(doc, width, height, maxH) {
  const executablePath = CHROME();
  if (!executablePath) throw new Error('не найден Chromium (путь можно задать в CHROME_PATH)');
  const browser = await puppeteer.launch({ executablePath, headless: true, timeout: 60_000, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  try {
    const page = await browser.newPage();
    const size = h => page.setViewport({ width, height: h, deviceScaleFactor: 1 });
    await size(height === 'auto' ? 600 : height);
    // не ждём сеть бесконечно: картинка не загрузилась за 8 с — рисуем без неё
    await page.setContent(doc, { waitUntil: 'load', timeout: 8_000 }).catch(() => {});
    const h = await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 4000))])
      .then(() => new Promise(r => setTimeout(r, 300))).then(() => Math.ceil(document.body.getBoundingClientRect().height)));
    const hh = height === 'auto' ? Math.max(100, Math.min(maxH, h || 600)) : height;
    await size(hh);
    const png = Buffer.from(await page.screenshot({ type: 'png' }));
    const jpg = await sharp(png).jpeg({ quality: 86 }).toBuffer();
    return { toPNG: () => png, toJPEG: () => jpg, getSize: () => ({ width, height: hh }) };
  } finally { await browser.close().catch(() => {}); }
}
// по одному снимку за раз: два Chromium сразу на маленьком сервере могут не поместиться в память
let queue = Promise.resolve();
function renderHtml(doc, width, height, maxH = 2400) {
  const job = queue.then(() => draw(doc, width, height, maxH));
  queue = job.catch(() => {});
  return job;
}

// Ужать до ширины width, JPEG. Не картинка — null.
async function shrink(buf, width, quality) {
  try { return await sharp(buf).rotate().resize({ width, withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality }).toBuffer(); }
  catch (e) { return null; }
}

module.exports = { renderHtml, shrink };
