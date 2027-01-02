// End-to-end page test. Needs jsdom: npm i -D jsdom. Offline stylesheets/config.local.js are expected to fail to load.
const { JSDOM, VirtualConsole } = require('jsdom');
const file = require('path').join(__dirname, '..', 'index.html');
const errors = []; const checks = [];
const ok = (name, cond, extra) => { checks.push([cond ? 'PASS' : 'FAIL', name, extra || '']); };
function load(pre, url) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/config\.local\.js|Could not load script|Could not load link/.test(String(e.message))) errors.push('jsdomError: ' + e.message); });
  vc.on('error', m => errors.push('console.error: ' + m));
  return JSDOM.fromFile(file, Object.assign(url ? { url } : {}, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.confirm = () => true; w.alert = m => { (w.__alerts = w.__alerts || []).push(m); };
      w.crypto = require('crypto').webcrypto; w.__fetches = [];
      const mem = {}; Object.defineProperty(w, 'localStorage', { value: { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } } });
      w.fetch = (u, o) => { w.__fetches.push({ u, o }); return Promise.resolve({ ok: true, json: async () => ({}) }); };
      pre && pre(w);
    } })).then(d => new Promise(r => d.window.addEventListener('load', () => setTimeout(() => r(d.window), 80))));
}
(async () => {
  // ---- 1. statistical run: 500 rolls with reveals / mitigation / wounds
  let w = await load(); let $ = id => w.document.getElementById(id);
  const cells = new Set(); let pull = 0, bolt = 0, up = 0, legend = 0;
  for (let i = 0; i < 500; i++) {
    $('dc').value = 1 + Math.floor(Math.random() * 64); $('dieType').value = [6, 8, 12, 20][i % 4];
    $('stepDownToggle').checked = i % 7 === 0; $('modifier').value = (i % 5) - 2;
    $(['personalMode', 'generalMode', 'actionMode'][i % 3]).click();
    if (i % 50 === 0) $('newSceneBtn').click();
    if ($('fatePoints').value < 5 && i % 3 === 0) w.addFatePoint();
    $('rollButton').click();
    const t = $('result').querySelector('h3').textContent; cells.add(t.split(' — ')[0]);
    const txt = $('result').textContent; if (/Ovine Pull/.test(txt)) pull++; if (/The Bolt/.test(txt)) bolt++; if (/Legendary Feat/.test(txt)) legend++;
    if (i % 4 === 0 && !$('oraclizeBtn').disabled) { $('oraclizeBtn').click(); if (/tier rises/.test($('result').textContent)) up++; }
    if (i % 6 === 0 && !$('mitigateBtn').disabled) $('mitigateBtn').click();
    if (i % 40 === 0) $('dmgBtn').click();
  }
  ok('all six join cells appear', cells.size === 6, [...cells].join(' | '));
  ok('Pull, Bolt, tier-rise and Legendary all observed', pull && bolt && up && legend, `pull ${pull} bolt ${bolt} up ${up} legend ${legend}`);
  ok('Fate Points stay within 0..5', +$('fatePoints').value >= 0 && +$('fatePoints').value <= 5, $('fatePoints').value);
  $('dc').value = ''; $('rollButton').click();
  ok('empty DC rejected', /1 to 64/.test($('result').textContent));
  ok('d100 option removed', ![...$('dieType').options].some(o => o.value === '100'));
  ok('no secrets in page', !/\d{8,}:[A-Za-z0-9_-]{30,}/.test(w.document.documentElement.outerHTML) && !/1002185533073/.test(w.document.documentElement.outerHTML));
  ok('no fetch without config', w.__fetches.length === 0, String(w.__fetches.length));

  // ---- 2. Telegram only when configured; plain text; no Markdown parse mode
  w = await load(x => { x.TELEGRAM_BOT_TOKEN = 'TESTTOKEN'; x.TELEGRAM_CHAT_ID = '-1009999999999'; }); $ = id => w.document.getElementById(id);
  $('dc').value = 20; $('rollButton').click();
  const f = w.__fetches.find(x => /Harmonized/.test(x.o.body)); const body = f && JSON.parse(f.o.body);
  ok('Telegram posts to bot URL with configured chat', f && f.u === 'https://api.telegram.org/botTESTTOKEN/sendMessage' && body.chat_id === '-1009999999999', f && f.u);
  ok('Telegram body is plain text (no parse_mode)', body && !('parse_mode' in body) && /Harmonized Hex & Die/.test(body.text));

  // ---- 3. GM code works across devices (fresh browser has no shared storage)
  w = await load(); $ = id => w.document.getElementById(id);
  $('groupName').value = 'Ewe Crew ✨'; $('chatId').value = '-1001234567890'; w.setupNewGameGroup();
  const code = $('gmCodeText').textContent; ok('GM code generated', /^GM_/.test(code), code);
  $('chatId').value = 'nonsense'; w.setupNewGameGroup(); ok('bad chat id rejected', (w.__alerts || []).some(a => /does not look like/.test(a)));
  let w2 = await load(x => { x.TELEGRAM_BOT_TOKEN = 'T2'; x.TELEGRAM_CHAT_ID = '-1000000000000'; });
  w2.document.getElementById('gmCode').value = code; w2.document.getElementById('playerName').value = 'Bleat'; w2.joinGameGroup();
  ok('second device joins with the code', (w2.__alerts || []).some(a => /Ewe Crew/.test(a)), (w2.__alerts || []).join('|'));
  w2.document.getElementById('dc').value = 10; w2.document.getElementById('rollButton').click();
  const f2 = JSON.parse(w2.__fetches.find(x => /Harmonized/.test(x.o.body)).o.body);
  ok('joined player\'s rolls go to the GM\'s chat, tagged with their name', f2.chat_id === '-1001234567890' && /Bleat/.test(f2.text));
  w2.document.getElementById('gmCode').value = 'GM_garbage'; w2.joinGameGroup(); ok('garbage GM code rejected', (w2.__alerts || []).some(a => /Invalid GM code/.test(a)));

  // ---- 4. Fate Point persistence: legacy shape + daily regen with cap
  w = await load(x => x.localStorage.setItem('auldEweFatePoints', JSON.stringify({ points: 2, timestamp: Date.now() - 25 * 3600e3 })));
  ok('legacy FP shape migrates; +3 daily regen capped at 5', w.document.getElementById('fatePoints').value === '5', w.document.getElementById('fatePoints').value);
  w = await load(x => x.localStorage.setItem('auldEweFatePoints', JSON.stringify({ points: 2, timestamp: Date.now() - 3600e3 })));
  ok('no regen inside 24h', w.document.getElementById('fatePoints').value === '2', w.document.getElementById('fatePoints').value);

  // ---- 5. Character import
  const fx = require('./fixtures/character.example.json'), CHm = require('../engine/character.js');
  const fileURL = 'file://' + file;
  w = await load(null, fileURL + '#' + CHm.toFragment(fx)); $ = id => w.document.getElementById(id);
  ok('character arrives by URL fragment and the fragment is cleared', /Aralen/.test($('characterInfo').textContent) && w.location.hash === '', $('characterInfo').textContent);
  ok('four domain buttons with DC and mode', $('domainBtns').children.length === 4 && /Intellectual 5 · Over/.test($('domainBtns').children[0].textContent) && /Physical 20 · Under/.test($('domainBtns').children[1].textContent), [...$('domainBtns').children].map(b => b.textContent).join(' | '));
  $('domain-physical').click();
  ok('picking a domain fills the DC and shows its mode', $('dc').value === '20' && /Roll-Under/.test($('modeHint').textContent), $('modeHint').textContent);
  ok('narrative mode opens at General', $('generalMode').classList.contains('active') && !$('personalMode').classList.contains('active'));
  ok('picking a profile leaves the narrative mode alone', $('generalMode').classList.contains('active') && $('domain-physical').classList.contains('active'));
  ok('the DC label names the profile it came from', /Physical profile/.test($('dcSource').textContent), $('dcSource').textContent);
  $('actionMode').click();
  ok('changing narrative mode keeps the profile and its DC', $('domain-physical').classList.contains('active') && $('dc').value === '20' && $('actionMode').classList.contains('active'));
  $('domain-emotional').click();
  ok('a second profile replaces the DC', $('dc').value === String(fx.dc.emotional.value) && !$('domain-physical').classList.contains('active') && $('actionMode').classList.contains('active'), $('dc').value);
  $('domain-physical').click(); $('generalMode').click();
  ok('character die tier preselects the die', $('dieType').value === String(fx.dieTier));
  w.__fetches.length = 0; w.TELEGRAM_BOT_TOKEN = 'T'; w.TELEGRAM_CHAT_ID = '-1000000000001';
  $('rollButton').click();
  ok('result is labelled with the domain', /Physical check/.test($('result').textContent));
  const tf = w.__fetches.find(x => /Harmonized/.test(x.o.body));
  ok('Telegram names the character and the domain', tf && /Aralen/.test(JSON.parse(tf.o.body).text) && /Physical check/.test(JSON.parse(tf.o.body).text));
  $('dc').value = 21; $('dc').dispatchEvent(new w.Event('input'));
  ok('editing the DC by hand drops the domain label', !$('domain-physical').classList.contains('active'));
  $('rollButton').click(); ok('and the result is no longer labelled', !/Physical check/.test($('result').textContent));
  // remembered across reload on the same origin store
  const keep = w.localStorage.getItem('auldEweActiveCharacter');
  w = await load(x => x.localStorage.setItem('auldEweActiveCharacter', keep)); $ = id => w.document.getElementById(id);
  ok('character is remembered between visits', /Aralen/.test($('characterInfo').textContent));
  // file picker
  w = await load(); $ = id => w.document.getElementById(id);
  const feed = (text) => new Promise(r => { const f = new w.File([text], 'c.json', { type: 'application/json' }); Object.defineProperty($('characterFile'), 'files', { value: [f], configurable: true }); $('characterFile').dispatchEvent(new w.Event('change')); setTimeout(r, 60); });
  await feed(JSON.stringify(fx)); ok('file picker loads a Character', /Aralen/.test($('characterInfo').textContent));
  await feed('not json'); ok('non-JSON file is refused politely', /not valid JSON/.test($('characterInfo').textContent));
  const tampered = JSON.parse(JSON.stringify(fx)); tampered.dc.spiritual.mode = 'under';
  await feed(JSON.stringify(tampered)); ok('a Character whose mode disagrees with its DC is rejected', /Not a usable Character/.test($('characterInfo').textContent), $('characterInfo').textContent.slice(0, 80));
  const future = JSON.parse(JSON.stringify(fx)); future.version = 2;
  await feed(JSON.stringify(future)); ok('an unknown schema version is rejected', /version/.test($('characterInfo').textContent));

  // skills: picker, modifier arithmetic
  w = await load(); $ = id => w.document.getElementById(id);
  ok('skill picker hidden until a Character loads', $('skillGroup').style.display === 'none');
  await feed(JSON.stringify(fx));
  ok('skill picker appears with a Character', $('skillGroup').style.display === '');
  const mine = Object.keys(fx.skills);
  ok("picker lists the character's skills first, then the rest at -2", $('skillSelect').querySelector('optgroup').label === 'Your skills' && $("skillSelect").querySelectorAll("option").length === 1 + 134, $('skillSelect').querySelectorAll('option').length);
  const other = [...$('skillSelect').querySelectorAll('option')].map(o => o.value).find(v => v && !mine.includes(v));
  async function formulaFor(skill, modv) {
    $('dieType').value = '6'; $('modifier').value = String(modv); $('skillSelect').value = skill; $('dc').value = '40';
    $('rollButton').click(); await new Promise(r => setTimeout(r, 30));
    return [...$('result').querySelectorAll('p')].map(p => p.textContent).find(t => /=|\+/.test(t) && /dc|DC|vs/i.test(t)) || $('result').textContent;
  }
  // an Acquired Skillset the character holds appears and adds its modifier (0); one not held does not appear
  const fxA = JSON.parse(JSON.stringify(fx)); fxA.acquired = { 'Rapport Building': 0 };
  await feed(JSON.stringify(fxA));
  const acqOpts = [...$('skillSelect').querySelectorAll('optgroup')].filter(g => g.label === 'Acquired skillsets').flatMap(g => [...g.querySelectorAll('option')].map(o => o.value));
  ok('a held Acquired Skillset is offered, an unheld one is not', acqOpts.join() === 'Rapport Building', acqOpts.join());
  ok('skills show their attribute', /· (Inspiration|Intellect|Prowess|SelfAwareness|Instinct|Drive|Energy|Emotion|Will) \(/.test($('skillSelect').textContent));
  await feed(JSON.stringify(fx));
  const fMine = await formulaFor(mine[0], 0), fOther = await formulaFor(other, 0), fOther3 = await formulaFor(other, 3), fNone = await formulaFor('', 0);
  ok('an assigned skill adds nothing (modifier 0)', /^\d+ \+ (\d+|\(−\d+ Bolt\)) = /.test(fMine), fMine);
  ok('an unassigned skill subtracts 2', /^\d+ \+ (\d+|\(−\d+ Bolt\)) − 2 = /.test(fOther), fOther);
  ok('the skill modifier stacks with the manual modifier (3 + -2 = +1)', /^\d+ \+ (\d+|\(−\d+ Bolt\)) \+ 1 = /.test(fOther3), fOther3);
  ok('no skill selected adds nothing', /^\d+ \+ (\d+|\(−\d+ Bolt\)) = /.test(fNone), fNone);

  // ---- 6. Shake-to-roll (the Cyber interface's signature move)
  const shake = async (win, seconds, mag) => {                       // feed devicemotion events on a fake clock
    let t = 1e6; win.Date.now = () => t;
    const ev = m => { const e = new win.Event('devicemotion'); e.accelerationIncludingGravity = { x: m, y: 0, z: 0 }; return e; };
    for (let ms = 0; ms <= seconds * 1000; ms += 100) { t += 100; win.dispatchEvent(ev(mag)); }
    t += 700; win.dispatchEvent(ev(1));                              // hold still: the roll fires
  };
  const rolled = win => !!win.document.getElementById('result').querySelector('h3');          // a real outcome heading, not a validation message
  const setDc = win => { win.document.getElementById('dc').value = 20; };
  // Android-style: no permission prompt, so shake must be on without any tap
  w = await load(x => { x.DeviceMotionEvent = function () {}; });
  const st = () => w.document.getElementById('shakeStatus'), msg = () => st().textContent, state = () => st().getAttribute('data-state');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  ok('shake switches itself on where no permission is needed', state() === 'blocked' && /Pick a profile or enter a DC/.test(msg()), msg());
  ok('enable button stays hidden there', w.document.getElementById('enableMotion').style.display !== 'block');
  w.document.getElementById('dc').value = 20; w.document.getElementById('dc').dispatchEvent(new w.Event('input'));
  ok('entering a DC turns the hint to Ready', state() === 'idle' && /^Ready/.test(msg()), msg());
  w.SHAKE_UI.shortMs = 60; w.SHAKE_UI.doneMs = 60; w.SHAKE_UI.blockedMs = 60;
  // charging reports progress; a short shake does not roll and says so, then clears itself
  { let t = 1e6; w.Date.now = () => t; const ev = m => { const e = new w.Event('devicemotion'); e.accelerationIncludingGravity = { x: m, y: 0, z: 0 }; return e; };
    for (let ms = 0; ms <= 1000; ms += 100) { t += 100; w.dispatchEvent(ev(30)); }
    ok('mid-shake it shows charging with the time left and a partly filled bar', state() === 'charging' && /Charging\.\.\. 0\.9s|Charging\.\.\. 1\.0s/.test(msg()) && +st().style.getPropertyValue('--charge') > 0.4 && +st().style.getPropertyValue('--charge') < 0.6, msg() + ' ' + st().style.getPropertyValue('--charge'));
    t += 700; w.dispatchEvent(ev(1));
    ok('a short shake does not roll and explains why', !rolled(w) && state() === 'short' && /Too short/.test(msg()), msg());
    await sleep(120);
    ok('the too-short message clears itself back to Ready', state() === 'idle', msg());
    for (let ms = 0; ms <= 2500; ms += 100) { t += 100; w.dispatchEvent(ev(30)); }
    ok('after two seconds it says Charged and the bar is full', state() === 'charged' && /Charged/.test(msg()) && +st().style.getPropertyValue('--charge') === 1, msg());
    t += 700; w.dispatchEvent(ev(1));
    ok('releasing rolls, and the status reports the outcome', rolled(w) && state() === 'done' && /^Rolled: (Triumph|Conflict|Disaster)/.test(msg()), msg());
    await sleep(120);
    ok('the roll message then resets to Ready (no stale "hold still")', state() === 'idle' && !/hold still to roll/.test(msg()), msg());
    // activity-aware: other actions clear a lingering result message at once
    w.SHAKE_UI.doneMs = 60000;
    w.document.getElementById('rollButton').click();
    ok('rolling by button also reports the outcome', state() === 'done', msg());
    w.document.getElementById('dc').value = 21; w.document.getElementById('dc').dispatchEvent(new w.Event('input'));
    ok('editing the DC clears the outcome message immediately', state() === 'idle', msg());
    w.document.getElementById('rollButton').click(); w.document.getElementById('actionMode').click();
    ok('changing narrative mode clears it too', state() === 'idle', msg());
    // a charged shake with no DC does not pretend to roll
    w.document.getElementById('dc').value = ''; w.document.getElementById('dc').dispatchEvent(new w.Event('input'));
    for (let ms = 0; ms <= 2500; ms += 100) { t += 100; w.dispatchEvent(ev(30)); }
    t += 700; w.dispatchEvent(ev(1));
    ok('a charged shake with no DC asks for one instead of reporting a roll', state() === 'blocked' && /DC/.test(msg()), msg());
    // leaving the tab mid-shake abandons it
    w.document.getElementById('dc').value = 20; w.document.getElementById('dc').dispatchEvent(new w.Event('input'));
    for (let ms = 0; ms <= 500; ms += 100) { t += 100; w.dispatchEvent(ev(30)); }
    Object.defineProperty(w.document, 'hidden', { value: true, configurable: true }); w.document.dispatchEvent(new w.Event('visibilitychange'));
    ok('backgrounding the page mid-shake cancels it', state() === 'idle' && !w.document.body.classList.contains('shaking'), msg());
  }
  // iOS-style: permission required, nothing rolls until it is granted
  w = await load(x => { x.DeviceMotionEvent = function () {}; x.DeviceMotionEvent.requestPermission = () => Promise.resolve('granted'); });
  ok('iOS shows the enable button and does not auto-enable', w.document.getElementById('enableMotion').style.display === 'block');
  setDc(w); await shake(w, 2.5, 30);
  ok('no roll before permission is granted', !rolled(w));
  w.enableShakeDetection(); await new Promise(r => setTimeout(r, 30));
  ok('granting permission hides the button', w.document.getElementById('enableMotion').style.display === 'none');
  await shake(w, 2.5, 30);
  ok('shake rolls after permission is granted', rolled(w));
  w = await load(x => { x.DeviceMotionEvent = function () {}; x.DeviceMotionEvent.requestPermission = () => Promise.resolve('denied'); });
  w.enableShakeDetection(); await new Promise(r => setTimeout(r, 30));
  ok('a refusal is explained, not silent', /refused/.test(w.document.getElementById('shakeStatus').textContent), w.document.getElementById('shakeStatus').textContent);

  // ---- 7. Haptics: vibration where supported (Android); the iOS 18+ switch tick where it is not (iPhone)
  w = await load(x => { x.DeviceMotionEvent = function () {}; });                 // jsdom, like iPhone Safari, has no navigator.vibrate
  w.document.getElementById('dc').value = 20; w.document.getElementById('rollButton').click();
  let sw = w.document.querySelector('#hapticTap input[type=checkbox][switch]');
  let ticks = 0; if (sw) sw.addEventListener('click', () => ticks++);
  w.document.getElementById('rollButton').click(); await shake(w, 2.5, 30);
  ok('no Vibration API: a hidden iOS switch is toggled for haptics on each roll and when a shake starts', !!sw && ticks >= 3 && w.document.getElementById('hapticTap').getAttribute('aria-hidden') === 'true', 'ticks ' + ticks);
  w = await load(x => { x.navigator.vibrate = p => { (x.__vib = x.__vib || []).push(p); return true; }; });
  w.document.getElementById('dc').value = 20; w.document.getElementById('rollButton').click();
  ok('with a Vibration API (Android) the phone vibrates and no switch is added', (w.__vib || []).length === 1 && !w.document.getElementById('hapticTap'), JSON.stringify(w.__vib));

  // ---- 8. Sound, portrait, grimoire
  { const C2 = require('../engine/character.js'), fx2 = JSON.parse(JSON.stringify(require('./fixtures/character.example.json')));
    const go = async name => { fx2.lineage.name = name; return load(() => {}, 'file://' + file + '#' + C2.toFragment(fx2)); };
    w = await go('Mersheep'); const q = id => w.document.getElementById(id), log = () => w.AuldEweSound.__log;
    ok('a known lineage shows its portrait', /mersheep\.webp$/.test((q('avatarSlot').querySelector('img') || {}).src || ''), (q('avatarSlot').querySelector('img') || {}).src);
    q('domain-physical').click(); ok('picking a profile makes the select sound', log().includes('select'));
    let match = true; const seen = new Set();
    for (let k = 0; k < 120; k++) { q('rollButton').click(); const cls = q('result').className, s = log().at(-1), bolt = /The Bolt/.test(q('result').textContent), want = bolt ? 'bolt' : /tier-T/.test(cls) ? (/pass/.test(cls) ? 'legendary' : 'triumph') : /tier-D/.test(cls) ? 'disaster' : 'conflict';
      if (s !== want || !q('avatarSlot').querySelector('.av-' + (bolt ? 'B' : cls.match(/tier-(.)/)[1])) || !q('result').querySelector('.av-' + (bolt ? 'B' : cls.match(/tier-(.)/)[1]))) match = false; seen.add(s); }
    ok('120 rolls: sound and portrait always match the result', match && seen.size >= 4, [...seen].join(','));
    q('soundBtn').click(); const n = log().length; q('rollButton').click();
    ok('muting stops every sound and is remembered', log().length === n && w.localStorage.getItem('auldEweSound') === 'off');
    q('chainHex').value = '1'; q('chainHex').dispatchEvent(new w.Event('change'));
    ok('the grimoire shows three 8-step chains', q('chainOut').querySelectorAll('ol').length === 3 && q('chainOut').querySelectorAll('li').length === 24 && /33/.test(q('chainOut').textContent));
    w = await go('Ewelings'); const sp = fx2.dc.spiritual.value, AXT = require('../engine/aetherix.js');
    ok('aetherix offers the 16 slabs of the Spiritual band', q('axSlab').options.length === 16 && +q('axSlab').value === sp && AXT.canAttune(sp, +q('axSlab').options[0].value) && AXT.canAttune(sp, +q('axSlab').options[15].value));
    let axOk = true; for (let k = 0; k < 40; k++) { q('axBtn').click(); const c = q('result').className, want = AXT.tell(q('axWork').value, sp, /pass/.test(c), c.match(/tier-(.)/)[1]); if (q('result').querySelector('.aetherix-line').textContent !== want || +q('dc').value !== sp) axOk = false; }
    ok('40 aetherix checks: always on the Spiritual DC, and the words match the result', axOk);
    w = await load(); ok('without a Sentient, aetherix waits for a DC', q('axBtn').disabled); setDc(w); q('dc').dispatchEvent(new w.Event('input')); ok('then uses the DC entered', !q('axBtn').disabled && q('axSlab').options.length === 16);
    w = await go('Mersheep Eweings'); ok('a lineage without art shows a sigil', !!w.document.querySelector('#avatarSlot .av-sigil') && !w.document.querySelector('#avatarSlot img')); }
  console.log(checks.map(c => c.join('  ')).join('\n'));
  console.log('JS errors:', errors.length ? errors : 'none');
  process.exit(checks.some(c => c[0] === 'FAIL') || errors.length ? 1 : 0);
})();
