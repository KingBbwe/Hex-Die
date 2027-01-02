// Aetherix and devices: complete, inside the rules, and true to the source figures.
const test = require('node:test'), assert = require('node:assert'), A = require('../engine/aetherix.js');
test('64 frequencies, all different from blank', () => { for (let n = 1; n <= 64; n++) assert.ok(A.FREQ[n].length > 4 && !/Magical/.test(A.FREQ[n]), n); assert.strictEqual(A.FREQ.length, 65); });
test('a being attunes only inside its own band of 16', () => {
  for (let d = 1; d <= 64; d++) { const s = A.slabs(d); assert.strictEqual(s.length, 16); assert.ok(s.includes(d)); for (let n = 1; n <= 64; n++) assert.strictEqual(A.canAttune(d, n), s.includes(n)); }
});
test('Gangas and Doshis do not work with aetherix', () => assert.deepStrictEqual(['none', 'ganga', 'doshi'].map(A.canWork), [true, false, false]));
test('every device can be paid for within the in-game Fuddy cap', () => {
  assert.strictEqual(A.DEVICES.length, 37); assert.strictEqual(new Set(A.DEVICES.map(d => d.name)).size, 37);
  for (const d of A.DEVICES) { assert.ok(d.type >= 1 && d.type <= 4 && d.acquire > 0 && d.use > 0 && d.per && d.text, d.name); assert.ok(A.fuddyPrice(d) >= 1 && A.fuddyPrice(d) <= 20, d.name); }
  const g = A.device('Aetheric Compass'); assert.deepStrictEqual([g.type, g.acquire, g.use, g.per, A.fuddyPrice(g)], [1, 20, 1, 'week', 1]);
});
test('every outcome has its own words', () => { const s = new Set(); for (const w of A.WORKS) for (const p of [true, false]) for (const t of 'TCD') s.add(A.tell(w.id, 18, p, t)); assert.strictEqual(s.size, 12); });
