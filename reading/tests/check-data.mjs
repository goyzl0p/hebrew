// Checks the sentence files in js/. Run: node tests/check-data.mjs
// Prints every problem it finds and exits with code 1 on failure.

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const LEVELS = ['easy', 'normal', 'hard'];
const MARK = /[\u0591-\u05c7]/;
const LATIN = /^[a-z ]+$/;
const HEBREW = /^[\u0590-\u05ff\s.,!?]+$/;
const FINAL = /[ךםןףץ]/;

let errors = 0;
const fail = (file, msg) => {
  errors++;
  console.log(`${file}: ${msg}`);
};

const ids = new Set();
const sentences = new Set();
let total = 0;

for (const level of LEVELS) {
  const file = `sentences_${level}.js`;
  const path = join(root, 'js', file);
  if (!existsSync(path)) {
    console.log(`${file}: not found, skipped`);
    continue;
  }
  const code = readFileSync(path, 'utf8');
  const ctx = { window: {} };
  vm.runInNewContext(code, ctx);
  const list = ctx.window[`SENTENCES_${level.toUpperCase()}`];
  if (!Array.isArray(list)) {
    fail(file, 'does not define the expected global array');
    continue;
  }
  total += list.length;

  for (const s of list) {
    const where = `${file} ${s.id}`;
    for (const key of ['id', 'level', 'he', 'tr', 'ru', 'en', 'words']) {
      if (s[key] === undefined || s[key] === '') fail(where, `missing field ${key}`);
    }
    if (s.level !== level) fail(where, `level is ${s.level}`);
    if (!s.id.startsWith(level + '-')) fail(where, 'id prefix does not match the level');
    if (ids.has(s.id)) fail(where, 'duplicate id');
    ids.add(s.id);

    if (typeof s.he !== 'string' || s.he.includes('\n')) fail(where, 'he must be one line');
    if (!HEBREW.test(s.he)) fail(where, 'he contains characters outside Hebrew and punctuation');
    if (!MARK.test(s.he)) fail(where, 'he has no niqqud');
    if (!LATIN.test(s.tr)) fail(where, 'tr contains characters outside a-z and space');
    if (s.tr !== s.tr.trim() || s.tr.includes('  ')) fail(where, 'tr has stray spaces');
    if (!Array.isArray(s.words) || !s.words.length) fail(where, 'words must be a non-empty array');
    else {
      const plain = s.he.replace(/[.,!?]+$/, '');
      const joined = s.words.map((w) => w.he).join(' ');
      if (joined !== plain) fail(where, `words do not rebuild he:\n  he:  ${plain}\n  got: ${joined}`);
      const tr = s.words.map((w) => w.tr).join(' ');
      if (tr !== s.tr) fail(where, `words tr do not rebuild tr:\n  tr:  ${s.tr}\n  got: ${tr}`);
      for (const w of s.words) {
        if (!w.he || !w.tr || !w.ru || !w.en) fail(where, 'word entry is missing a field');
        if (!MARK.test(w.he)) fail(where, `word "${w.he}" has no niqqud`);
        if (/[כמנפצ]$/.test(w.he)) {
          fail(where, `word "${w.he}" ends with a regular form, expected a final form`);
        }
      }
    }

    const key = s.he.replace(/\s+/g, ' ');
    if (sentences.has(key)) fail(where, 'duplicate sentence');
    sentences.add(key);
  }
  console.log(`${file}: ${list.length} sentences`);
}

console.log(`total: ${total}`);
if (errors) {
  console.log(`\n${errors} problem(s) found`);
  process.exit(1);
}
console.log('all checks passed');
