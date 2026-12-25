const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const verbs = require(path.join(ROOT, '..', 'words', 'vocabulary', 'words_verb.json'));

function loadInfinitiveMap() {
  const source = fs.readFileSync(path.join(ROOT, 'js', 'data.js'), 'utf8');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(source + '\nthis.INF = VERB_INF;', ctx);
  return ctx.INF;
}

test('every pack verb has a unique non-empty infinitive', () => {
  const map = loadInfinitiveMap();
  assert.strictEqual(Object.keys(map).length, verbs.length);
  const seen = new Set();
  for (const verb of verbs) {
    const entry = map[verb.hebrew];
    assert.ok(entry, `missing infinitive for ${verb.hebrew}`);
    for (const field of ['inf', 'nikud', 'tr', 'trEn']) {
      assert.ok(typeof entry[field] === 'string' && entry[field].trim(), `empty ${field} for ${verb.hebrew}`);
    }
    assert.match(entry.inf, /^ל/);
    assert.ok(!seen.has(entry.inf), `duplicate infinitive ${entry.inf}`);
    seen.add(entry.inf);
  }
});
