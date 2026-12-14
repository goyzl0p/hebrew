// Checks the transliteration scoring. Run: node tests/check-scoring.mjs

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ctx = { window: {} };
vm.runInNewContext(readFileSync(join(root, 'js', 'normalize.js'), 'utf8'), ctx);
const { score, norm } = ctx.window.NORM;

let failed = 0;
function check(name, reference, answer, status, reason) {
  const res = score(reference, answer);
  const ok = res.status === status && (reason === undefined || res.reason === reason);
  if (!ok) {
    failed++;
    console.log(`FAIL ${name}: got ${res.status}/${res.reason || '-'}, want ${status}/${reason || '-'}`);
  }
}

check('exact', 'hu tzame', 'hu tzame', 'clean');
check('case and dot', 'hu tzame', 'Hu Tzame.', 'clean');
check('double letter', 'shalom', 'shallom', 'clean');
check('kh for ch', 'cham', 'kham', 'clean');
check('ts for tz', 'tzame', 'tsame', 'clean');
check('trailing h', 'tora', 'torah', 'clean');
check('hyphen split', 'hu tzame', 'hu-tzame', 'clean');
check('q for k', 'katan', 'qatan', 'clean');
check('vowel swap', 'katan', 'katon', 'close', 'vowel');
check('consonant swap', 'katan', 'kadan', 'close', 'consonant');
check('transposition', 'shalom', 'shlaom', 'close', 'typo');
check('wrong word', 'katan', 'gadol', 'fail');
check('missing word', 'hu tzame', 'hu', 'fail');
check('cyrillic', 'hu tzame', 'ху цаме', 'script');
check('empty', 'hu tzame', '   ', 'empty');
check('short word strict', 'kar', 'kat', 'fail');
check('short word typo', 'kar', 'kra', 'fail');
check('h is not ch', 'har', 'char', 'fail');
check('z is not tz', 'zar', 'tzar', 'fail');

console.log('norm examples:');
for (const s of ['Hu Tzame.', 'kham', 'tsame', 'torah', 'shallom', 'hu-tzame']) {
  console.log(`  ${s} -> ${norm(s)}`);
}

if (failed) {
  console.log(`\n${failed} scoring check(s) failed`);
  process.exit(1);
}
console.log('\nall scoring checks passed');
