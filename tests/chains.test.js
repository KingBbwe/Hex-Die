const test = require('node:test'), assert = require('node:assert');
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'engine', 'narratives.js'), 'utf8');
const i = src.indexOf('"lookup"'), L = JSON.parse(src.slice(src.indexOf('{', i), src.indexOf('}', i) + 1));
const { chain, RECIPES } = require('../engine/chains.js');
const diff = (a, b) => [1, 2, 3, 4, 5, 6].filter(k => L[a][k - 1] !== L[b][k - 1]);
const SIZES = { 1: [2, 1, 2, 1, 2, 1, 2], 2: [4, 2, 2, 2, 2, 2, 2], 3: [6, 3, 2, 2, 2, 2, 2] };
test('all 192 chains: 8 different hexagrams, each step a real change of the stated lines', () => {
  for (let n = 1; n <= 64; n++) for (const lv of [1, 2, 3]) {
    const c = chain(n, lv, L); assert.strictEqual(c.length, 8); assert.strictEqual(new Set(c).size, 8, `${n} L${lv}`); assert.strictEqual(c[0], n);
    for (let s = 0; s < 7; s++) { const d = diff(c[s], c[s + 1]); assert.deepStrictEqual(d, RECIPES[lv][s]); assert.strictEqual(d.length, SIZES[lv][s]); if (s) assert.notDeepStrictEqual(d, diff(c[s - 1], c[s])); }
  }
});
test('known changes: 1 opens to 33, 20 and 2', () => { assert.strictEqual(chain(1, 1, L)[1], 33); assert.strictEqual(chain(1, 2, L)[1], 20); assert.strictEqual(chain(1, 3, L)[1], 2); });
test('levels stay within their lines: 3, 4 and 6', () => { for (const [lv, max] of [[1, 3], [2, 4], [3, 6]]) assert.ok(Math.max(...RECIPES[lv].flat()) <= max); });
test('bad input is refused', () => { assert.throws(() => chain(65, 1, L)); assert.throws(() => chain(1, 4, L)); });
