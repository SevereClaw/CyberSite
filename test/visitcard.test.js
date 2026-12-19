'use strict';
const assert = require('assert');
const V = require('../visits');
const { cardHtml, howLine } = require('../visitcard');

const base = { dev: 'Windows', br: 'Firefox', scr: '1920x1080', lang: 'en-US', tz: 'Europe/Saratov' };
const now = Date.UTC(2026, 11, 18, 17, 45);

// откуда пришёл и как это поняли
{
  assert.match(howLine(V.cleanVisit({ src: 'tg', ref: 't.me', how: 'ref' })), /со страницы <code>t\.me<\/code>/);
  assert.match(howLine(V.cleanVisit({ src: 'ds', how: 'app' })), /встроенном браузере Discord/);
  assert.match(howLine(V.cleanVisit({ src: 'steam', how: 'link' })), /\?from=steam/);
  assert.match(howLine(V.cleanVisit({ src: 'direct' })), /сам или открыл из закладок/);
  assert.strictEqual(V.cleanVisit({ src: 'vk', how: 'hack' }).how, '');
  assert.strictEqual(V.cleanVisit({ src: 'vk' }).src, 'vk');
  assert.strictEqual(V.cleanVisit({ src: 'tt', br: 'Steam' }).br, 'Steam');
  console.log('visitcard: источник ok');
}

// карточка: заголовок, плитки без пустых клеток, уход и ответ на опрос
{
  const v = V.cleanVisit(Object.assign({ src: 'tg', ref: 't.me', how: 'ref', at: 'links' }, base));
  const first = cardHtml({ v, stats: { today: 1, total: 1 }, prev: null, now });
  assert.match(first, /Новый гость/);
  assert.match(first, /сейчас на сайте/);
  assert.match(first, /Telegram/);
  assert.ok(!/На сайте<\/small>/.test(first));
  // 5 плиток (устройство, экран, язык, счётчик, раздел): последняя растянута на 2 клетки
  assert.match(first, /grid-column:span 2"><small>Открыл раздел/);

  const l = V.cleanLeave({ dur: 754000, depth: 63, seen: ['now', 'links'], clicks: ['Telegram <b>x</b>'] });
  const later = cardHtml({ v, stats: { today: 12, total: 94 }, prev: { n: 8, first: now - 18 * 36e5, last: now - 32 * 6e4 }, now, leave: l, who: 'friend' });
  assert.match(later, /Гость вернулся · 8-й визит/);
  assert.match(later, /ушёл/);
  assert.match(later, /12 мин 34 с/);
  assert.match(later, /Кто он мне:<\/span> <b>Друг/);
  assert.match(later, /32 мин назад/);
  assert.ok(later.includes('Telegram &lt;b&gt;x&lt;/b&gt;'), 'чужой текст экранируется');
  assert.ok(!later.includes('<b>x</b>'));
  console.log('visitcard: карточка ok');
}

// откуда гость: страна, город, VPN; чужие данные чистятся
{
  const g = V.cleanGeo({ cc: 'ru', country: 'Россия', region: 'Саратов', city: 'Саратов', vpn: 1, ip: '1.2.3.4' });
  assert.deepStrictEqual(g, { cc: 'RU', country: 'Россия', region: '', city: 'Саратов', vpn: true });
  assert.strictEqual(V.cleanGeo({ cc: 'RUS' }), null);
  assert.strictEqual(V.cleanGeo('x'), null);
  assert.strictEqual(V.flag('DE'), '🇩🇪');
  const v = V.cleanVisit(Object.assign({ src: 'ds', how: 'app', geo: { cc: 'DE', country: 'Германия', region: 'Гессен', city: 'Франкфурт-на-Майне', vpn: true } }, base));
  assert.ok(!('ip' in v.geo));
  const e = V.visitEmbed(v, { today: 1, total: 1 }, null, now);
  assert.strictEqual(e.fields[0].name, '🇩🇪 Откуда');
  assert.match(e.fields[0].value, /Германия, Франкфурт-на-Майне · Гессен\n⚠️ похоже на VPN/);
  const html = cardHtml({ v, stats: { today: 1, total: 1 }, prev: null, now });
  assert.match(html, /flagcdn\.com\/w80\/de\.png/);
  assert.match(html, /<b>Германия, Франкфурт-на-Майне<\/b><i>Гессен<\/i>/);
  assert.match(html, /похоже на VPN/);
  assert.ok(!/class="geo"/.test(cardHtml({ v: V.cleanVisit({ src: 'direct' }), stats: { today: 1, total: 1 }, prev: null, now })), 'нет места — нет строки');
  console.log('visitcard: откуда ok');
}

// аккаунты: Steam OpenID (форма и сайт), профиль, поле и блок на картинке
{
  const oid = { 'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res', 'openid.op_endpoint': 'https://steamcommunity.com/openid/login',
    'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198000000000', 'openid.identity': 'https://steamcommunity.com/openid/id/76561198000000000',
    'openid.return_to': 'https://severeclaw.github.io/?steam=in', 'openid.response_nonce': '2026-12-19T10:00:00Zabc', 'openid.assoc_handle': '1234567890',
    'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle', 'openid.sig': 'xyz=' };
  const SITE = 'https://severeclaw.github.io/';
  const r = V.steamOpenid(oid, SITE);
  assert.strictEqual(r.steamid, '76561198000000000');
  assert.match(r.body, /openid\.mode=check_authentication/);
  assert.strictEqual(V.steamOpenid(Object.assign({}, oid, { 'openid.return_to': 'https://evil.example/' }), SITE), null, 'вход не на наш сайт');
  assert.strictEqual(V.steamOpenid(Object.assign({}, oid, { 'openid.op_endpoint': 'https://evil.example/openid' }), SITE), null);
  assert.strictEqual(V.steamOpenid(Object.assign({}, oid, { 'openid.claimed_id': 'https://steamcommunity.com/openid/id/1' }), SITE), null);
  const p = V.steamXml('<profile><steamID><![CDATA[Вася <3]]></steamID><avatarMedium><![CDATA[https://avatars.steamstatic.com/a_medium.jpg]]></avatarMedium><customURL><![CDATA[vasya]]></customURL></profile>');
  assert.deepStrictEqual(p, { name: 'Вася <3', avatar: 'https://avatars.steamstatic.com/a_medium.jpg', custom: 'vasya' });
  assert.strictEqual(V.steamXml('<avatarMedium>javascript:alert(1)</avatarMedium>').avatar, null);
  const acc = { steam: { name: 'Вася <3', handle: 'vasya', url: 'https://steamcommunity.com/id/vasya' }, telegram: { name: 'Вася', handle: '@vasya' } };
  const e = V.withAcc(V.visitEmbed(V.cleanVisit({ src: 'tg' }), { today: 1, total: 1 }, null, now), acc);
  assert.strictEqual(e.fields[0].name, '🪪 Аккаунты');
  assert.match(e.fields[0].value, /Telegram:\*\* Вася · @vasya/);
  const html = cardHtml({ v: V.cleanVisit({ src: 'tg' }), stats: { today: 1, total: 1 }, prev: null, now, acc });
  assert.match(html, /Аккаунты — сам отметился/);
  assert.ok(html.includes('Вася &lt;3') && !html.includes('Вася <3'));
  assert.ok(!/class="acc"/.test(cardHtml({ v: V.cleanVisit({ src: 'tg' }), stats: { today: 1, total: 1 }, prev: null, now })));
  console.log('visitcard: аккаунты ok');
}
