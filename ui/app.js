{
const T = window.__TAURI__, root = document.getElementById('view');
const label = T ? T.webviewWindow.getCurrentWebviewWindow().label : 'preview';
const call = (c, a) => T.core.invoke(c, a).catch(e => { say(String(e)); throw e; });
const quiet = p => p?.catch?.(() => {});
let cfg = { ...DEFAULTS }, st = demoState(), t0;
const say = m => { const s = document.getElementById('say'); if (s) { s.textContent = m; clearTimeout(t0); t0 = setTimeout(() => s.textContent = '', 5000); } };
const all = () => [...PRESETS, ...cfg.saved];

// ---------- settings ----------
async function set(patch) {
  cfg = { ...cfg, ...patch };
  if (T) { try { await call('save', { config: cfg }); } catch { return; } }
  else { try { localStorage.setItem('screens', JSON.stringify(cfg)); } catch {} }
  show();
}
const use = p => set({ accent: null, round: 1, scene: null, ...p });
const step = d => { const v = all(), i = v.findIndex(p => p.name == cfg.name); use(v[(i + d + v.length) % v.length]); };

// ---------- what buttons in the bar, dock and island do ----------
function openApp(key, shift) {
  const a = items(st).find(x => x.key == key); if (!a) return;
  if (!T) { fakeOpen(a); return; }
  if (label == 'orbit') quiet(call('orbit'));
  if (!a.wins.length || shift) return quiet(call('launch', { target: a.target }));
  const i = a.wins.findIndex(w => w.focused);
  if (i >= 0 && a.wins.length == 1) return quiet(call('minimize', { hwnd: a.wins[0].hwnd }));
  quiet(call('focus', { hwnd: a.wins[(i + 1) % a.wins.length].hwnd }));
}
function pin(a) { const p = st.pins.filter(x => x.key.toLowerCase() != a.key.toLowerCase()); if (p.length == st.pins.length) p.push({ name: a.name, key: a.key, target: a.target, ...(a.g && { g: a.g }) }); st.pins = p; set({ pins: T ? p : null }); }
async function appMenu(key) {
  const a = items(st).find(x => x.key == key); if (!a) return;
  if (!T) return;
  const it = [{ text: 'Open new window', action: () => quiet(call('launch', { target: a.target })) }, { text: a.pinned ? 'Unpin' : 'Pin', action: () => pin(a) }];
  if (a.wins.length) it.push({ text: a.wins.length > 1 ? 'Close all windows' : 'Close window', action: () => a.wins.forEach(w => quiet(call('close', { hwnd: w.hwnd }))) });
  (await T.menu.Menu.new({ items: it })).popup();
}
async function barMenu() {
  if (!T) return;
  const go = (text, what) => ({ text, action: () => quiet(call('command', { what })) });
  (await T.menu.Menu.new({ items: [go(cfg.hideTaskbar ? 'Turn Windows taskbar on' : 'Turn Windows taskbar off', 'taskbar'), go('Next style', 'next'), go('Choose a style', 'studio'), go('Hide the bar and dock', 'parts')] })).popup();
}
const ACT = {
  start: () => T ? call('start_menu') : say('In the app, this opens the Start menu.'), studio: () => T ? call('studio') : document.getElementById('styles')?.scrollIntoView({ behavior: 'smooth' }),
  orbit: () => T ? call('orbit') : toggleRing(), prev: () => media('prev'), next: () => media('next'), play: () => media('play'),
};
function media(what) { if (T) return call('media', { what }); if (what == 'play') { st.media.playing = !st.media.playing; refresh(); } }
function wire(el) {
  el.addEventListener('click', e => { const b = e.target.closest('[data-act],[data-app]'); if (!b) { if (e.target.closest('.hub') && T) quiet(call('orbit')); return; } if (b.dataset.app) openApp(b.dataset.app, e.shiftKey); else quiet(ACT[b.dataset.act]()); });
  el.addEventListener('auxclick', e => { const b = e.target.closest('[data-app]'); if (b && e.button == 1) openApp(b.dataset.app, true); });
  el.addEventListener('contextmenu', e => { e.preventDefault(); const b = e.target.closest('[data-app]'); if (b) appMenu(b.dataset.app); else barMenu(); });
  let vt; el.addEventListener('input', e => { if (!e.target.matches('[data-vol]')) return; const value = +e.target.value; st.stats.volume = value; clearTimeout(vt); if (T) vt = setTimeout(() => quiet(call('volume', { value })), 60); });
  el.addEventListener('change', e => e.target.matches('[data-vol]') && e.target.blur());
  // The island opens on hover, focus or tap. In the app, Windows tells us where the pointer is instead (see 'pointer').
  let it; const go = el._go = (open, ms) => { clearTimeout(it); it = setTimeout(async () => { const i = el.querySelector('.isl'); if (!i || i.classList.contains('open') == open) return; i.classList.toggle('open', open); }, ms); };
  if (T) return;
  el.addEventListener('pointerover', e => e.target.closest('.isl') && go(true, 90));
  el.addEventListener('pointerout', e => { if (e.target.closest('.isl') && !e.relatedTarget?.closest?.('.isl')) go(false, 260); });
  el.addEventListener('focusin', e => e.target.closest('.isl') && go(true, 0)); el.addEventListener('focusout', e => !e.relatedTarget?.closest?.('.isl') && !el.querySelector('.isl:hover') && go(false, 200));
}

// ---------- inside the app: one small window per part ----------
let fitN = 0, sent = '';
const hitRO = new ResizeObserver(() => hits());
function hits(force) {
  const v = [...root.querySelectorAll('.p')].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(n => Math.round(n)); }), k = JSON.stringify(v);
  if (k != sent || force) { sent = k; quiet(call('hits', { rects: v })); }
}
async function fit() {
  if (!T || !['bar', 'dock'].includes(label)) return;
  const n = ++fitN, has = root.innerHTML != '' && !cfg.off, an = ANCHOR[label][cfg.layout] || 'top', em = 14 * cfg.size, cs = getComputedStyle(root);
  const top = parseFloat(cs.paddingTop), isl = root.querySelector('.isl'), solid = root.querySelector('.p');
  // The strip is as tall as the part ever gets; only what is drawn inside it changes.
  const w = an == 'left' ? root.offsetWidth : innerWidth, h = isl ? 15.4 * em + top + parseFloat(cs.paddingBottom) + 8 : an == 'bottom' ? solid ? solid.offsetHeight + 2.4 * em : 0 : root.offsetHeight;
  const thick = an == 'left' ? w : isl ? 2.7 * em + top + 4 : solid ? solid.offsetHeight + 1.3 * em : 0;
  const pos = await quiet(call('place', { width: has ? Math.ceil(w) : 0, height: has ? Math.ceil(h) : 0, anchor: an.split('-')[0], reserve: has && cfg.solid ? Math.ceil(cfg.layout == 'taskbar' ? solid.offsetHeight : thick) : 0 }));
  if (n != fitN) return;
  if (pos) { const s = root.style; s.setProperty('--bx', -pos[0] + 'px'); s.setProperty('--by', -pos[1] + 'px'); s.setProperty('--bw', pos[2] + 'px'); s.setProperty('--bh', pos[3] + 'px'); }
  hits(true);
}
// The bar is the one page that always exists, so it switches presets and paints wallpapers for the shortcuts.
let painted;
function paper() {
  if (label != 'bar') return;
  if (!cfg.wallpaper) { painted = null; return; }
  if (painted == cfg.skin) return;
  painted = cfg.skin;
  setTimeout(() => { const d = devicePixelRatio, u = wall(cfg.skin, Math.max(1601, Math.round(screen.width * d)), Math.round(screen.height * d)); call('wallpaper', { jpeg: u.split(',')[1] }).catch(() => set({ wallpaper: false })); }, 50);
}
async function part() {
  document.body.className = 'solid'; wire(root);
  let bk = '';
  const back = async () => { const u = await quiet(call('backdrop')); bk = u ? `url(${u})` : ''; bk && document.body.style.setProperty('--bk', bk); };
  show = () => { draw(root, label, cfg, st); hitRO.disconnect(); root.querySelectorAll('.p').forEach(e => hitRO.observe(e)); root.classList.add('away'); fit(); };
  refresh = () => fillIn(root, cfg, st);
  const on = (e, f) => T.event.listen(e, x => f(x.payload));
  const take = c => { cfg = { ...DEFAULTS, ...c }; if (c.pins) st.pins = c.pins; show(); paper(); };
  await on('config', take);
  // Sent when this page wakes: everything it may have missed while it was paused.
  let paperName;
  await on('sync', s => {
    Object.assign(st, { apps: s.apps, stats: s.stats, media: s.media });
    if (s.config && JSON.stringify({ ...DEFAULTS, ...s.config }) != JSON.stringify(cfg)) take(s.config); else if (label == 'orbit') show(); else refresh();
    if (s.wall != paperName) { paperName = s.wall; back(); } icons();
  });
  if (label == 'bar') await on('do', w => step(w == 'next' ? 1 : -1)); await on('relayout', () => fit()); addEventListener('resize', () => hits());
  await T.webviewWindow.getCurrentWebviewWindow().listen('pointer', x => { root.classList.toggle('away', !x.payload); root._go?.(x.payload, x.payload ? 60 : 220); }); await on('backdrop', back);
  await on('apps', async a => { st.apps = a; refresh(); await icons(); }); await on('stats', s => { st.stats = s; refresh(); }); await on('media', m => { st.media = m; refresh(); });
  if (label == 'orbit') { addEventListener('keydown', e => e.key == 'Escape' && quiet(call('orbit'))); addEventListener('pointerdown', e => !e.target.closest('button,.hub') && quiet(call('orbit'))); }
  await document.fonts.ready; show(); paper(); await quiet(call('ready')); icons(); setInterval(() => fillIn(root, cfg, st), 5000);
}
async function icons() {
  let got = false;
  for (const a of items(st)) for (const k of [a.target]) if (!(k in st.icons)) { st.icons[k] = null; const u = await quiet(T.core.invoke('icon', { target: k })); if (u) { st.icons[k] = u; got = true; } }
  if (got) refresh();
}

// ---------- the living wallpaper: one window behind the desktop icons ----------
async function wallPage() {
  document.body.className = 'wall'; const cv = document.createElement('canvas'); root.replaceWith(cv);
  const me = T.webviewWindow.getCurrentWebviewWindow(), pl = new LIVE.Player(cv); let run = { on: true, eco: false }, shown;
  if (!pl.ok) { T.event.emit('notice', 'This PC’s graphics driver can’t show living wallpapers, so they were turned off.'); return quiet(call('save', { config: { ...cfg, live: false } })); }
  const go = () => { pl.fps = run.eco ? 15 : 30; pl.play(run.on); };
  show = async () => {
    const k = sceneOf(cfg); LIVE.h24 = cfg.h24; pl.clock = cfg.clock; pl.size = cfg.clockSize;
    if (k == shown) { if (!run.on) pl.draw(); return; }
    const first = !shown; shown = k; if (!first) { cv.classList.add('out'); await new Promise(r => setTimeout(r, 450)); if (shown != k) return; }
    pl.show(k); pl.draw(); cv.classList.remove('out'); go();
    // Frosted panels use a small still of the scene, without its clock.
    const s = await LIVE.still(k, false, 240, Math.round(240 * innerHeight / innerWidth)); LIVE.done(); if (s && shown == k) quiet(call('still', { name: k, jpeg: s.split(',')[1] }));
  };
  await me.listen('run', x => { run = x.payload; go(); }); await T.event.listen('config', x => { cfg = { ...DEFAULTS, ...x.payload }; show(); });
  addEventListener('resize', () => !run.on && shown && pl.draw());
  await LIVE.ready; await show(); await quiet(call('ready'));
}

// ---------- the studio, and the browser preview ----------
const still = matchMedia('(prefers-reduced-motion:reduce)');
let hero, heroSeen = true, hov;
// A picture for a card: the living scene when those are on, or the still wallpaper.
function pic(s, c) { s.style.backgroundImage = `url(${wall(c.skin, 640, 400)})`; if (cfg.live) LIVE.still(sceneOf(c), cfg.clock).then(u => u && (s.style.backgroundImage = `url(${u})`)); }
let show = () => {}, refresh = () => {}, ring = false, win = null, big;
const ro = new ResizeObserver(es => es.forEach(e => size(e.target)));
function size(s) { const w = s.clientWidth, v = +s.dataset.w, d = s.querySelector(':scope>.desk'); if (!w || !d) return; const z = w / v; d.style.cssText = `width:${v}px;height:${s.clientHeight / z}px;transform:scale(${z})`; }
function desk(s, c, state, w, ringOn) {
  s.dataset.w = w; if (s != big) pic(s, c);
  const d = document.createElement('div'); d.className = 'desk';
  for (const p of ['bar', 'dock', ...(ringOn ? ['orbit'] : [])]) { const e = document.createElement('div'); draw(e, p, c, state); d.append(e); }
  s.replaceChildren(...(s == big && cfg.live && hero ? [hero.canvas, d] : [d])); ro.observe(s); size(s);
}
const toggleRing = () => { ring = !ring; show(); };
function fakeOpen(a) { const f = a.wins[0]; st.apps.forEach(w => w.focused = false); if (f && win == a.name) { st.apps = st.apps.filter(w => w != f); win = null; } else { if (!f) st.apps.push({ hwnd: Date.now(), title: a.name, key: a.key, name: a.name }); st.apps.find(w => w.key == a.key).focused = true; win = a.name; } if (cfg.layout == 'orbit') ring = false; show(true); }
const TOG = [['wallpaper', 'Use the matching still wallpaper', 'Turns the living wallpaper off. Yours is backed up and returns when you quit. A slideshow returns as a still picture.'], ['autostart', 'Start with Windows', 'Loads quietly after you sign in.']];
const TOG2 = [['solid', 'Always show, and shrink maximized windows to fit', 'When off, maximized windows fill the screen and the bar and dock step aside. Rest the pointer on their screen edge to bring them back.'], ['tint', 'Tint app icons', 'Recolours your real icons with the accent.'], ['h24', '24-hour clock', '']];
function studio() {
  document.body.className = 'st'; root.outerHTML = `<main id="view"></main>`; const r = document.getElementById('view');
  const tog = v => `<div class="tog">${v.map(([k, a, b]) => `<label><input type="checkbox" id="t-${k}" data-k="${k}"><span>${a}<small>${b}</small></span></label>`).join('')}</div>`;
  r.innerHTML = `<div class="band hero"><div class="head"><div><h1 id="nm"></h1><p id="sub"></p></div><div class="acts"><button class="ui" id="pv">Previous</button><button class="ui main" id="nx">Next style</button></div></div>${T ? '' : '<div class="stage big" id="big"></div><p>This is a preview with sample apps. Point at the island, click icons, or press the left and right arrow keys to switch styles.</p>'}</div>
  ${T ? `<div class="band"><h2>On this PC</h2><div class="sws"><button class="ui" role="switch" id="sw-tb"><b>Windows taskbar</b><span></span></button><button class="ui" role="switch" id="sw-fc"><b>Bar and dock</b><span></span></button></div>${tog(TOG)}</div>` : ''}
  <div class="band"><h2>Living wallpapers</h2><p>${T ? 'They play behind your desktop icons and stop while a window is maximized or a game is running. ' : ''}Every style has its own scene, or pick any scene for any style. The clock is part of each one.</p>
  <div class="sws"><button class="ui" role="switch" id="sw-lv"><b>Living wallpaper</b><span></span></button><button class="ui" role="switch" id="sw-ck"><b>Clock in the scene</b><span></span></button></div>
  <div class="two"><label>Clock size <span id="czv"></span><input type="range" id="cz" min="0.6" max="1.3" step="0.05"></label><button class="ui" id="auto">Match the scene to the style</button></div><div class="gal scn" id="scn"></div></div>
  <div class="band" id="styles"><h2>Presets</h2><div class="gal" id="gal"></div></div>
  <div class="band mix"><h2>Mix your own</h2><section><h3>Layout</h3><div class="seg" id="lay"></div></section><section><h3>Skin</h3><div class="sks" id="sks"></div></section>
  <section class="tune"><label>Accent colour<br><input type="color" id="ac"> <button class="ui" id="ac0">Use the skin’s</button></label><label>Size <span id="szv"></span><input type="range" id="sz" min="0.8" max="1.5" step="0.05"></label><label>Roundness <span id="rdv"></span><input type="range" id="rd" min="0" max="2" step="0.1"></label></section>
  ${tog(T ? TOG2 : TOG2.slice(2))}<section><h3>Keep this mix</h3><form class="acts" id="sv"><input type="text" id="svn" maxlength="30" placeholder="Name your preset" aria-label="Preset name"><button class="ui main">Save preset</button></form></section></div>
  <div class="band"><h2>Shortcuts${T ? '' : ' in the Windows app'}</h2><dl class="keys"><dt>Ctrl Alt →</dt><dd>Next style. Use ← for the previous one.</dd><dt>Ctrl Alt Space</dt><dd>Open the app ring at your pointer, in any layout.</dd><dt>Ctrl Alt S</dt><dd>Open this window.</dd><dt>Ctrl Alt T</dt><dd>Turn the Windows taskbar on or off.</dd><dt>Ctrl Alt B</dt><dd>Turn the bar and dock on or off.</dd></dl>${T ? '<p style="margin-top:20px"><button class="ui" id="qt">Quit and restore Windows</button></p>' : ''}</div><div id="say" role="status"></div>`;
  const $ = i => document.getElementById(i); big = $('big'); if (big) wire(big);
  const demo = demoState(); demo.media.playing = false;
  let savedKey;
  const cards = () => {
    const k = JSON.stringify([cfg.saved, cfg.live, cfg.clock]); if (k == savedKey) return; savedKey = k;
    $('gal').innerHTML = all().map((p, i) => `<div class="cell"><button class="card" data-i="${i}"><span class="stage" style="display:block" aria-hidden="true" inert></span><b>${esc(p.name)}</b><small>${LAYOUTS[p.layout][0]}, ${SKINS[p.skin][0]}</small></button>${i >= PRESETS.length ? `<button class="ui del" data-del="${i - PRESETS.length}" aria-label="Delete ${esc(p.name)}">Delete</button>` : ''}</div>`).join('');
    document.querySelectorAll('#gal .stage').forEach((s, i) => { const p = all()[i]; desk(s, { ...DEFAULTS, ...p }, demo, 760, p.layout == 'orbit' && !cfg.live); });
  };
  $('lay').innerHTML = Object.entries(LAYOUTS).map(([k, [a, b]]) => `<button class="ui" data-l="${k}">${a}<small>${b}</small></button>`).join('');
  $('sks').innerHTML = Object.entries(SKINS).map(([k, [a]]) => `<button class="sw" data-s="${k}"><i style="background-image:url(${wall(k, 640, 400)})"></i>${a}</button>`).join('');
  $('scn').innerHTML = Object.entries(SCENES).map(([k, s]) => `<button class="card" data-scene="${k}"><span class="stage"></span><b>${s.name}</b><small>${s.note}</small></button>`).join('');
  document.querySelectorAll('#scn .card').forEach(c => LIVE.still(c.dataset.scene).then(u => { if (u) c.firstChild.style.backgroundImage = `url(${u})`; }));
  // Point at a scene to see it move.
  const peek = c => { if (!c) { if (hov) { hov.play(false); hov.canvas.remove(); } return; } if (still.matches) return; hov ||= new LIVE.Player(document.createElement('canvas'), { cap: 640 }); if (!hov.ok || c.firstChild == hov.canvas.parentNode) return; c.firstChild.append(hov.canvas); hov.show(c.dataset.scene); hov.draw(); hov.play(true); };
  $('scn').addEventListener('pointerover', e => peek(e.target.closest('.card'))); $('scn').addEventListener('pointerleave', () => peek()); $('scn').addEventListener('focusin', e => peek(e.target.closest('.card'))); $('scn').addEventListener('focusout', () => peek());
  if (big) { hero = new LIVE.Player(document.createElement('canvas'), { cap: 1600 }); if (!hero.ok) hero = null; else LIVE.ready.then(() => { hero.fonts = 1; hero.scene && cfg.live && hero.draw(); }); new IntersectionObserver(v => { heroSeen = v[0].isIntersecting; hero?.play(heroSeen && cfg.live && !still.matches); }).observe(big); if (hero) setInterval(() => still.matches && cfg.live && hero.draw(), 5000); }
  let was = '';
  show = keep => {
    LIVE.h24 = cfg.h24; cards(); $('nm').textContent = cfg.name || 'Your mix'; $('sub').textContent = `${LAYOUTS[cfg.layout][0]} with ${SKINS[cfg.skin][0]}. ${LAYOUTS[cfg.layout][1]}.` + (cfg.live ? ` Wallpaper: ${SCENES[sceneOf(cfg)].name}.` : '');
    document.querySelectorAll('[data-scene]').forEach(b => b.setAttribute('aria-pressed', cfg.live && b.dataset.scene == sceneOf(cfg))); $('cz').value = cfg.clockSize; $('czv').textContent = Math.round(cfg.clockSize * 100) + '%'; $('auto').disabled = !cfg.scene;
    document.querySelectorAll('#gal .card').forEach((c, i) => c.setAttribute('aria-pressed', all()[i].name == cfg.name));
    document.querySelectorAll('[data-l]').forEach(b => b.setAttribute('aria-pressed', b.dataset.l == cfg.layout)); document.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', b.dataset.s == cfg.skin));
    $('ac').value = cfg.accent || SKINS[cfg.skin][1]; $('sz').value = cfg.size; $('rd').value = cfg.round; $('szv').textContent = Math.round(cfg.size * 100) + '%'; $('rdv').textContent = Math.round(cfg.round * 100) + '%';
    document.querySelectorAll('[data-k]').forEach(i => i.checked = !!cfg[i.dataset.k]);
    for (const [i, on] of [['sw-tb', !cfg.hideTaskbar], ['sw-fc', !cfg.off], ['sw-lv', cfg.live], ['sw-ck', cfg.clock]]) { const b = $(i); if (b) { b.setAttribute('aria-checked', !!on); b.lastChild.textContent = on ? 'On' : 'Off'; } }
    if (big) { if (was != cfg.layout + cfg.skin) { ring = cfg.layout == 'orbit' && keep !== true && !cfg.live; was = cfg.layout + cfg.skin; } const w = big.clientWidth < 600 ? 640 : 1120; big.style.aspectRatio = w == 640 ? '1' : '16/9'; desk(big, cfg, st, w, ring); if (!cfg.live && ring === false && keep !== true) big.querySelector('.isl')?.classList.add('open'); big.style.backgroundImage = `url(${wall(cfg.skin)})`; if (hero) { hero.clock = cfg.clock; hero.size = cfg.clockSize; if (cfg.live) { hero.show(sceneOf(cfg)); hero.draw(); } hero.play(heroSeen && cfg.live && !still.matches); } if (win) { const f = document.createElement('div'); f.className = 'fake'; f.innerHTML = '<b></b><p>Sample window. Click its icon again to close it.</p>'; f.firstChild.textContent = win; big.querySelector('.desk').prepend(f); } }
  };
  refresh = () => big && big.querySelectorAll('.fx').forEach(e => fillIn(e, cfg, st));
  r.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.closest('#big')) return; const d = b.dataset;
    if (d.scene) set({ scene: d.scene, live: true, wallpaper: false }); else if (d.i) use(all()[+d.i]); else if (d.del) set({ saved: cfg.saved.filter((_, i) => i != +d.del) }); else if (d.l) set({ layout: d.l, name: '' }); else if (d.s) set({ skin: d.s, name: '', accent: null });
    else if (b.id == 'nx') step(1); else if (b.id == 'pv') step(-1); else if (b.id == 'ac0') set({ accent: null }); else if (b.id == 'sw-tb') set({ hideTaskbar: !cfg.hideTaskbar }); else if (b.id == 'sw-fc') set({ off: !cfg.off }); else if (b.id == 'sw-lv') set({ live: !cfg.live, ...(!cfg.live && { wallpaper: false }) }); else if (b.id == 'sw-ck') set({ clock: !cfg.clock }); else if (b.id == 'auto') set({ scene: null }); else if (b.id == 'qt') call('quit');
    if ((d.i || d.scene) && big && big.getBoundingClientRect().bottom < 80) big.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  r.addEventListener('change', e => { const k = e.target.dataset.k; if (k) set({ [k]: e.target.checked, ...(k == 'wallpaper' && e.target.checked && { live: false }) }); });
  let dt; r.addEventListener('input', e => { const p = { ac: ['accent', String], sz: ['size', Number], rd: ['round', Number], cz: ['clockSize', Number] }[e.target.id]; if (p) { clearTimeout(dt); const v = e.target.value; dt = setTimeout(() => set({ [p[0]]: p[1](v), ...(p[0] != 'clockSize' && { name: '' }) }), 90); } });
  $('sv').addEventListener('submit', e => { e.preventDefault(); const name = $('svn').value.trim(); if (!name) return say('Type a name first.'); if (all().some(p => p.name == name)) return say('That name is taken. Try another.'); const { layout, skin, accent, round, scene } = cfg; $('svn').value = ''; set({ name, saved: [...cfg.saved, { name, layout, skin, accent, round, scene }] }); say(`Saved ${name}.`); });
  addEventListener('keydown', e => { if (e.target.closest?.('input') || !['ArrowRight', 'ArrowLeft'].includes(e.key) || e.ctrlKey || e.altKey || e.metaKey) return; step(e.key == 'ArrowRight' ? 1 : -1); });
  if (big) { let bw = 0; new ResizeObserver(() => { const n = big.clientWidth < 600; if (n !== bw) { bw = n; show(true); } }).observe(big); setInterval(refresh, 5000); }
  if (T) { T.event.listen('notice', x => say(x.payload)); T.event.listen('config', x => { cfg = { ...DEFAULTS, ...x.payload }; show(); }); }
  document.fonts.ready.then(() => show());
}
(async () => {
  if (T) { const d = await call('load'); cfg = { ...DEFAULTS, ...(d.config || {}) }; st = { icons: {}, apps: [], pins: cfg.pins || d.pins, stats: {}, media: null }; if (label == 'studio') studio(); else if (label == 'wall') await wallPage(); else await part(); }
  else { try { cfg = { ...cfg, live: true, ...JSON.parse(localStorage.getItem('screens') || localStorage.getItem('facet') || '{}') }; } catch {} studio(); show(); }
})();
}
