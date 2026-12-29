// Run with: node --test
const test = require('node:test'), eq = require('node:assert').strict.equal, fs = require('fs'), path = require('path'), vm = require('vm');
const page = vm.createContext({ console, setTimeout, document: { createElement: () => ({ getContext() {} }), fonts: { load: async () => {} } } });
for (const f of ['data', 'parts', 'live', 'compose']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../ui', f + '.js'), 'utf8'), page);
const [C, PRESETS, fill] = vm.runInContext('[COMPOSE, PRESETS, fill]', page), PARTS = Object.keys(C.PARTS), all = PRESETS.map(fill);
const by = n => all.find(p => p.name == n), and = (c, patch) => ({ ...c, ...patch }), showing = c => PARTS.filter(p => C.on(c, p)).join(), same = (a, b) => eq(JSON.stringify(a), JSON.stringify(b));

test('any part can be the only one, in every template', () => {
  for (const p of PARTS) { let c = and(fill(null), C.only(fill(null), p)); eq(showing(c), p); for (const t of PRESETS) { c = and(c, C.use(c, t)); eq(showing(c), p, `${p} in ${t.name}`); } }
});
test('taking a part from a template leaves the other parts alone', () => {
  const c = fill(null), before = JSON.stringify(c);
  for (const p of PARTS) for (const t of all.filter(t => C.has(t, p))) {
    const n = and(c, C.take(c, p, t)); eq(C.on(n, p), true);
    if (C.PARTS[p].shapes) { eq(C.shape(n, p), t.layout); eq(C.of(n, p).skin, t.skin); }
    for (const q of PARTS) if (q != p && !(p == 'wall' && q == 'clock')) same(C.source(n, q, all)?.name, C.source(c, q, all)?.name);
  }
  eq(JSON.stringify(c), before);
});
test('a saved mix brings its own set of parts, and the person’s set comes back after it', () => {
  const c = fill(null); let m = and(c, C.only(c, 'top')); m = and(m, C.take(m, 'top', by('Quiet Notch'))); const mine = C.keep(m, 'Mine');
  let n = and(c, C.use(c, mine)); eq(showing(n), 'top'); eq(C.shape(n, 'top'), 'notch'); eq(C.of(n, 'top').skin, 'minimal');
  n = and(n, C.use(n, mine)); n = and(n, C.use(n, PRESETS[1])); eq(showing(n), showing(and(c, C.use(c, PRESETS[1])))); eq(n.kept, null);
});
test('asking for the top bar while both are hidden does not bring back the dock', () => { const c = { ...by('Night City'), off: true }; eq(showing(and(c, C.turn(c, 'top', true))), 'top,shelves,pets'); });
test('a skin for everything replaces the skins of single parts but keeps their shapes', () => { const c = and(by('Toybox'), C.take(by('Toybox'), 'top', by('Glass Island'))); same(C.whole(c, { skin: 'clay', accent: null }).parts, { top: { layout: 'island' } }); });
test('settings from an earlier version look the same', () => eq(showing(fill({ name: 'Night City', layout: 'dock', skin: 'cyber', live: true, saved: [] })), 'top,dock,wall,clock,shelves,pets'));
test('switching style keeps an unsaved mix and the places of shelves', () => {
  let c = and(fill(null), { spots: { games: [.2, .4] } }); c = and(c, { ...C.take(c, 'top', by('Quiet Notch')), name: '' }); const mix = JSON.stringify(c.parts);
  let n = and(c, C.use(c, PRESETS[3])); same(n.spots, { games: [.2, .4] }); eq(n.lastMix.name, 'Last mix'); eq(n.parts.top, undefined);
  n = and(n, C.again(n)); eq(JSON.stringify(n.parts), mix); eq(n.name, ''); eq(n.lastMix, null); eq(n.layout, c.layout);
});
test('going back to the last mix keeps the unsaved mix that was in use', () => { let c = and(fill(null), { name: '', skin: 'clay' }); c = and(c, C.use(c, PRESETS[1])); c = and(c, { name: '', skin: 'tui' }); c = and(c, C.again(c)); eq(c.skin, 'clay'); eq(c.lastMix.skin, 'tui'); });
