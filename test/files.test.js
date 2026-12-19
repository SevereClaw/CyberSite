// каждый локальный модуль, который подключают main.js и бот, должен попасть в сборку (build.files)
const assert = require('assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), files = require('../package.json').build.files;
const seen = new Set(), queue = ['main.js'];
while (queue.length) {
  const f = queue.shift(); if (seen.has(f)) continue; seen.add(f);
  for (const [, m] of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/require\(['"]\.\/([\w./-]+?)(?:\.js)?['"]\)/g)) queue.push(m + '.js');
}
for (const f of seen) assert.ok(files.includes(f), `${f} нет в build.files — программа не запустится после сборки`);
console.log('files ok:', [...seen].join(', '));
