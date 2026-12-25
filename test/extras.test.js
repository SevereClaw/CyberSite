'use strict';
const assert = require('assert');
const x = require('../extras');

// достижения
const xml = `<?xml version="1.0"?><playerstats><privacyState>public</privacyState><game><gameName><![CDATA[Persona 3 Reload]]></gameName></game><achievements>
<achievement closed="1"><iconClosed><![CDATA[https://a/1.jpg]]></iconClosed><iconOpen><![CDATA[https://a/l.jpg]]></iconOpen><name><![CDATA[Awakened Power]]></name><apiname><![CDATA[a1]]></apiname><description><![CDATA[Obtained Orpheus.(Persona 3 Reload main story mode only)]]></description><unlockTimestamp>1790736176</unlockTimestamp></achievement>
<achievement closed="1"><iconClosed><![CDATA[https://a/2.jpg]]></iconClosed><name><![CDATA[SEES the Day]]></name><description><![CDATA[Joined.]]></description><unlockTimestamp>1790736388</unlockTimestamp></achievement>
<achievement closed="0"><iconClosed><![CDATA[https://a/3.jpg]]></iconClosed><iconOpen><![CDATA[https://a/l.jpg]]></iconOpen><name><![CDATA[Locked]]></name><description><![CDATA[x]]></description></achievement>
</achievements></playerstats>`;
const a = x.parseAchievements(xml);
assert.strictEqual(a.game, 'Persona 3 Reload');
assert.deepStrictEqual([a.done, a.total, a.pct], [2, 3, 67]);
assert.strictEqual(a.recent[0].name, 'SEES the Day');
assert.strictEqual(a.recent[1].desc, 'Obtained Orpheus.');
assert.strictEqual(a.recent[1].icon, 'https://a/1.jpg');
assert.strictEqual(a.recent[0].at, 1790736388000);
assert.strictEqual(x.parseAchievements('<html>error</html>'), null);
assert.strictEqual(x.parseAchievements('<playerstats><privacyState>private</privacyState></playerstats>'), null);
const sum = x.achievementsSummary({ 2161700: a, 10: { total: 0 } }, [{ appid: '2161700', name: 'Persona 3 Reload' }]);
assert.deepStrictEqual(sum.games, { 2161700: { done: 2, total: 3, pct: 67 } });
assert.strictEqual(sum.recent[0].game, 'Persona 3 Reload');
assert.strictEqual(x.achievementsSummary({}, []), null);

// релизы
const rel = x.releaseSummary([
  { tag_name: 'v1.1.40', name: 'v1.1.40', published_at: '2026-12-10T10:00:00Z', html_url: 'u2', body: '## Что нового\n- Быстрее грузятся клипы\n- **Лобби** на сайте\n\n**Full Changelog**: https://x', assets: [{ download_count: 7 }, { download_count: 3 }] },
  { tag_name: 'v1.1.39', published_at: '2026-12-01T10:00:00Z', assets: [{ download_count: 20 }] },
  { tag_name: 'v2-beta', prerelease: true, published_at: '2026-12-15T10:00:00Z', assets: [{ download_count: 1 }] },
  { tag_name: 'draft', draft: true, assets: [{ download_count: 100 }] },
]);
assert.strictEqual(rel.tag, 'v1.1.40');
assert.strictEqual(rel.downloads, 31);
assert.deepStrictEqual(rel.notes, ['Быстрее грузятся клипы', 'Лобби на сайте']);
assert.strictEqual(rel.count, 3);
assert.strictEqual(x.releaseSummary([]), null);

// README
assert.strictEqual(x.readmeBlurb('# Title\n\n![img](a.png)\n\nПрограмма для **записи** клипов из [игр](http://x) на Windows.\n\n## Ещё'), 'Программа для записи клипов из игр на Windows.');
assert.strictEqual(x.readmeBlurb('# Only title'), '');

// процессы
const procs = x.parseTasklist('"System Idle Process","0","Services","0","8 K"\r\n"MidnightClips.exe","123","Console","1","100 K"\r\n"MP3 Player.exe","5","Console","1","1 K"\r\n"CyberSite.exe","9","Console","1","1 K"\r\n');
assert.ok(procs.includes('MidnightClips.exe'));
const repos = ['MidnightClips', 'MP3-Player', 'CyberSite', 'TVPhone'].map(n => ({ name: n, aliases: x.RUN_ALIASES[n] || [] }));
assert.deepStrictEqual(x.matchRunning(procs, repos, ['CyberSite']), ['MidnightClips', 'MP3-Player']);

// год
const now = Date.parse('2026-12-18T12:00:00Z');
const y = x.bumpYear({ '2025-01-01': 5, '2026-12-17': 10 }, '2026-12-18', 1.25, 371, now);
assert.deepStrictEqual(y, { '2026-12-17': 10, '2026-12-18': 1.3 });
assert.deepStrictEqual(x.seedYear({ '2026-12-17': 10 }, { '2026-12-17': { A: 50 }, '2026-12-16': { A: 30, B: 40 } }), { '2026-12-17': 10, '2026-12-16': 40 });
console.log('extras ok');

// свёрнутая в трей программа (окна нет) открытой не считается; программы из трея — считаются
{
  const procs = ['nekobox.exe', 'nekobox_core.exe', 'MidnightClips.exe', 'MP3 Player.exe'];
  const repos = [{ name: 'NekoBoxP3R', aliases: x.RUN_ALIASES.NekoBoxP3R }, { name: 'MidnightClips' }, { name: 'MP3-Player', aliases: x.RUN_ALIASES['MP3-Player'] }];
  assert.deepStrictEqual(x.matchRunning(procs, repos, [], null), ['NekoBoxP3R', 'MidnightClips', 'MP3-Player']);
  const onlyPlayer = x.parseWindowed('MP3 Player\r\nexplorer\r\n');
  assert.deepStrictEqual(x.matchRunning(procs, repos, [], onlyPlayer), ['MidnightClips', 'MP3-Player']);
  const nekoOpen = x.parseWindowed('nekobox\r\n');
  assert.deepStrictEqual(x.matchRunning(procs, repos, [], nekoOpen), ['NekoBoxP3R', 'MidnightClips']);
  console.log('extras: окно или трей ok');
}

// MidnightClips — программа записи, а не игра: не считается и убирается из накопленного
{
  assert.deepStrictEqual(['MidnightClips', 'Midnight Clips', 'Shinri Tracker', 'Midnight Club', undefined].map(x.isTool), [true, true, false, false, false]);
  const games = { days: { '2026-12-19': { 'Shinri Tracker': 330, MidnightClips: 120, 'Dying Light 2': 97 }, '2026-12-20': { 'Portal 2': 37 },
    '2026-12-21': { MidnightClips: 173, 'Shinri Tracker': 25, Strinova: 31 }, '2026-12-22': { MidnightClips: 60 } } };
  const year = { '2026-12-10': 500, '2026-12-19': 400, '2026-12-20': 37, '2026-12-21': 173, '2026-12-22': 60 };
  assert.strictEqual(x.dropTools(games, year), true);
  assert.deepStrictEqual(games.days, { '2026-12-19': { 'Shinri Tracker': 330, 'Dying Light 2': 97 }, '2026-12-20': { 'Portal 2': 37 }, '2026-12-21': { 'Shinri Tracker': 25, Strinova: 31 }, '2026-12-22': {} });
  assert.deepStrictEqual(year, { '2026-12-10': 500, '2026-12-19': 400, '2026-12-20': 37, '2026-12-21': 56 });
  assert.strictEqual(x.dropTools(games, year), false);          // второй раз ничего не меняет
  assert.strictEqual(x.dropTools({}, undefined), false);
  console.log('extras: MidnightClips не игра ok');
}
