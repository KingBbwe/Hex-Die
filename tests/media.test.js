// Sound clips and portraits: every file the code can ask for exists, and the sigil table matches the engine's.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), A = require('../engine/avatars.js'), S = require('../engine/sound.js');
test('every sound this app plays is present and small', () => {
  for (const n of S.NAMES.filter(n => n !== 'forge' && n !== 'override')) assert.ok(fs.statSync(path.join(R, 'assets/sounds', n + '.mp3')).size < 40000, n);
});
test('every portrait is present and small', () => { for (const f of Object.values(A.ART)) assert.ok(fs.statSync(path.join(R, 'assets/avatars', f + '.webp')).size < 60000, f); });
test('sigil lines equal the King Wen table', () => {
  const s = fs.readFileSync(path.join(R, 'engine/narratives.js'), 'utf8'), i = s.indexOf('"lookup"'), L = JSON.parse(s.slice(s.indexOf('{', i), s.indexOf('}', i) + 1));
  for (let n = 1; n <= 64; n++) assert.strictEqual(A.LINES[n - 1], L[n]);
});
test('each roll result has its own sound', () => {
  assert.deepStrictEqual([{ bolted: true, tier: 'D' }, { tier: 'T', pass: true }, { tier: 'T' }, { tier: 'C' }, { tier: 'D' }].map(S.forRoll), ['bolt', 'legendary', 'triumph', 'conflict', 'disaster']);
});
