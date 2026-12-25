const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const verbs = require(path.join(ROOT, '..', 'words', 'vocabulary', 'words_verb.json'));

function loadData() {
  const source = fs.readFileSync(path.join(ROOT, 'js', 'data.js'), 'utf8');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(source + '\nthis.ids = BINYANS.map(function (b) { return b.id; }); this.map = VERB_BINYAN;', ctx);
  return ctx;
}

test('every pack verb has a known binyan', () => {
  const data = loadData();
  assert.strictEqual(Object.keys(data.map).length, verbs.length);
  const ids = new Set(data.ids);
  for (const verb of verbs) {
    assert.ok(ids.has(data.map[verb.hebrew]), `bad binyan for ${verb.hebrew}`);
  }
});
