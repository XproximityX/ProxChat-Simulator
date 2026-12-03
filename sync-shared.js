// sync-shared.js — copies the SHARED TIER/WAN BLOCK from stress-test.js into server.js.
// server.js embeds the simulator in a template literal, so the block must not contain
// backticks, "${" or backslashes. Run: node sync-shared.js   (or: node sync-shared.js --check)
'use strict';
const fs = require('fs');
const path = require('path');

const BEGIN = '// ════ BEGIN SHARED TIER/WAN BLOCK';
const END = '// ════ END SHARED TIER/WAN BLOCK';
const src = path.join(__dirname, 'stress-test.js');
const dst = path.join(__dirname, 'server.js');

function extract(text, file) {
  const a = text.indexOf(BEGIN);
  const b = text.indexOf(END);
  if (a < 0 || b < a) throw new Error('shared block markers not found in ' + file);
  const lineEnd = text.indexOf('\n', b);
  return { start: a, end: lineEnd < 0 ? text.length : lineEnd, block: text.slice(a, lineEnd < 0 ? text.length : lineEnd) };
}

const srcText = fs.readFileSync(src, 'utf8');
const dstText = fs.readFileSync(dst, 'utf8');
const from = extract(srcText, 'stress-test.js');
const to = extract(dstText, 'server.js');

const unsafe = ['`', '${', '\\'].filter((t) => from.block.includes(t));
if (unsafe.length) {
  console.error('Shared block contains characters unsafe inside a template literal: ' + unsafe.join(' '));
  process.exit(1);
}

if (from.block === to.block) {
  console.log('server.js shared block already in sync.');
  process.exit(0);
}
if (process.argv.includes('--check')) {
  console.error('server.js shared block is OUT OF SYNC with stress-test.js — run: node sync-shared.js');
  process.exit(1);
}
fs.writeFileSync(dst, dstText.slice(0, to.start) + from.block + dstText.slice(to.end));
console.log('server.js shared block updated from stress-test.js.');
