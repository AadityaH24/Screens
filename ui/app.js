{
const T = window.__TAURI__, root = document.getElementById('view');
const label = T ? T.webviewWindow.getCurrentWebviewWindow().label : 'preview';
// The style window shows a pretend desktop with sample apps, in the app and in a browser.
const sim = !T || label == 'studio';
const call = (c, a) => T.core.invoke(c, a).catch(e => { say(String(e)); throw e; });
const quiet = p => p?.catch?.(() => {});
let cfg = { ...DEFAULTS }, st = demoState(), t0;
// A short message, with a button when there is something to take back or confirm.
const say = (m, text, act) => {
  const s = document.getElementById('say'); if (!s) return; s.textContent = m; clearTimeout(t0); t0 = setTimeout(() => s.textContent = '', text ? 9000 : 5000);
  if (text) { const b = document.createElement('button'); b.className = 'ui'; b.textContent = text; b.onclick = act; s.append(b); }
};
const mine = () => [...PRESETS, ...cfg.saved], all = () => [...mine(), ...(cfg.lastMix ? [cfg.lastMix] : [])];

// ---------- settings ----------
async function set(patch) {
  cfg = { ...cfg, ...patch };
  if (T) { try { await call('save', { config: cfg }); } catch { return; } }
  else { try { localStorage.setItem('screens', JSON.stringify(cfg)); } catch {} }
  show(); return true;
}
async function use(p) {
  const n = p == cfg.lastMix ? COMPOSE.again(cfg) : COMPOSE.use(cfg, p), was = Object.fromEntries(Object.keys(n).map(k => [k, cfg[k]]));
  if (await set(n)) say(`${p.name} is on.`, 'Undo', async () => { if (await set(was)) say('Back to how it was.'); });
}
// An unsaved mix has no place in the list, so going back from it starts at the end.
const step = d => { const v = all(), i = v.findIndex(p => p.name == cfg.name); use(v[i < 0 ? d > 0 ? 0 : v.length - 1 : (i + d + v.length) % v.length]); };
// Glass shows the wallpaper, so its letters are dark on a pale one. Works from any picture's address.
const inks = new Map();
function pale(u) {
  if (!inks.has(u)) {
    if (inks.size > 60) inks.clear();
    inks.set(u, (async () => {
      const i = new Image(), c = document.createElement('canvas'); i.src = u; try { await i.decode(); } catch { return false; } c.width = c.height = 16; const x = c.getContext('2d'); x.drawImage(i, 0, 0, 16, 16);
      const d = x.getImageData(0, 0, 16, 16).data, lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; let s = 0;
      // The panel lays 18% white over the picture. Dark and white letters read equally well at a brightness of about 0.21.
      for (let k = 0; k < d.length; k += 4) s += [.2126, .7152, .0722].reduce((a, w, j) => a + w * lin((d[k + j] * .82 + 46) / 255), 0);
      return s / 256 > .21;
    })());
  }
  return inks.get(u);
}
async function ink(el, u) { el._ink = u; const p = u ? await pale(u) : false; if (el._ink == u) el.classList.toggle('pale', p); }

// ---------- what buttons in the bar, dock and island do ----------
function openApp(key, shift) {
  const a = items(st).find(x => x.key == key); if (!a) return;
  if (sim) { fakeOpen(a); return; }
  if (label == 'orbit') quiet(call('orbit'));
  if (!a.wins.length || shift) return quiet(call('launch', { target: a.target }));
  const i = a.wins.findIndex(w => w.focused);
  if (i >= 0 && a.wins.length == 1) return quiet(call('minimize', { hwnd: a.wins[0].hwnd }));
  quiet(call('focus', { hwnd: a.wins[(i + 1) % a.wins.length].hwnd }));
}
function pin(a) { const p = st.pins.filter(x => x.key.toLowerCase() != a.key.toLowerCase()); if (p.length == st.pins.length) p.push({ name: a.name, key: a.key, target: a.target, ...(a.g && { g: a.g }) }); st.pins = p; set({ pins: T ? p : null }); }
async function appMenu(key) {
  const a = items(st).find(x => x.key == key); if (!a) return;
  if (sim) return;
  const it = [{ text: 'Open new window', action: () => quiet(call('launch', { target: a.target })) }, { text: a.pinned ? 'Unpin' : 'Pin', action: () => pin(a) }];
  if (a.wins.length) it.push({ text: a.wins.length > 1 ? 'Close all windows' : 'Close window', action: () => a.wins.forEach(w => quiet(call('close', { hwnd: w.hwnd }))) });
  (await T.menu.Menu.new({ items: it })).popup();
}
async function barMenu() {
  if (sim) return;
  const go = (text, what) => ({ text, action: () => quiet(call('command', { what })) });
  (await T.menu.Menu.new({ items: [go(cfg.hideTaskbar ? 'Turn Windows taskbar on' : 'Turn Windows taskbar off', 'taskbar'), go('Next style', 'next'), { text: 'Choose a style', action: () => quiet(studioAt('presets')) }, go('Hide the bar and dock', 'parts')] })).popup();
}
// Which tab the style window shows. Kept here so that a menu in another window can open it on the right one.
const TABKEY = 'screens-tab';
const studioAt = v => { try { localStorage.setItem(TABKEY, v); } catch {} return sim ? goTab(v) : call('studio'); };
const ACT = {
  start: () => sim ? say('On your desktop, this opens the Start menu.') : call('start_menu'), studio: () => studioAt('presets'), addshelf: () => studioAt('custom/shelves'),
  orbit: () => sim ? toggleRing() : call('orbit'), prev: () => media('prev'), next: () => media('next'), play: () => media('play'),
};
function media(what) { if (!sim) return call('media', { what }); if (what == 'play') { st.media.playing = !st.media.playing; refresh(); } }
function wire(el) {
  el.addEventListener('click', e => { const b = e.target.closest('[data-act],[data-app]'); if (!b) { if (e.target.closest('.hub') && !sim) quiet(call('orbit')); return; } if (b.dataset.app) openApp(b.dataset.app, e.shiftKey); else quiet(ACT[b.dataset.act]()); });
  el.addEventListener('auxclick', e => { const b = e.target.closest('[data-app]'); if (b && e.button == 1) openApp(b.dataset.app, true); });
  el.addEventListener('contextmenu', e => { e.preventDefault(); const b = e.target.closest('[data-app]'); if (b) appMenu(b.dataset.app); else barMenu(); });
  let vt; el.addEventListener('input', e => { if (!e.target.matches('[data-vol]')) return; const value = +e.target.value; st.stats.volume = value; clearTimeout(vt); if (!sim) vt = setTimeout(() => quiet(call('volume', { value })), 60); });
  el.addEventListener('change', e => e.target.matches('[data-vol]') && e.target.blur());
  // The island opens on hover, focus or tap. In the app, Windows tells us where the pointer is instead (see 'pointer').
  let it; const go = el._go = (open, ms) => { clearTimeout(it); it = setTimeout(async () => { const i = el.querySelector('.isl'); if (!i || i.classList.contains('open') == open) return; i.classList.toggle('open', open); }, ms); };
  if (!sim) return;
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
  const n = ++fitN, { layout } = COMPOSE.of(cfg, partOf(label)), has = root.innerHTML != '', an = ANCHOR[label][layout] || 'top', em = 14 * cfg.size, cs = getComputedStyle(root);
  const top = parseFloat(cs.paddingTop), isl = root.querySelector('.isl'), solid = root.querySelector('.p');
  // The strip is as tall as the part ever gets; only what is drawn inside it changes.
  const w = an == 'left' ? root.offsetWidth : innerWidth, h = isl ? 15.4 * em + top + parseFloat(cs.paddingBottom) + 8 : an == 'bottom' ? solid ? solid.offsetHeight + 2.4 * em : 0 : root.offsetHeight;
  const thick = an == 'left' ? w : isl ? 2.7 * em + top + 4 : solid ? solid.offsetHeight + 1.3 * em : 0;
  const pos = await quiet(call('place', { width: has ? Math.ceil(w) : 0, height: has ? Math.ceil(h) : 0, anchor: an.split('-')[0], reserve: has && cfg.solid ? Math.ceil(layout == 'taskbar' ? solid.offsetHeight : thick) : 0 }));
  if (n != fitN) return;
  if (pos) { const s = root.style; s.setProperty('--bx', -pos[0] + 'px'); s.setProperty('--by', -pos[1] + 'px'); s.setProperty('--bw', pos[2] + 'px'); s.setProperty('--bh', pos[3] + 'px'); }
  hits(true);
}
// The bar is the one page that always exists, so it switches presets and paints wallpapers for the shortcuts.
let painted;
function paper() {
  if (label != 'bar') return;
  if (!cfg.wallpaper) { painted = null; return; }
  const { skin } = COMPOSE.of(cfg, 'wall'); if (painted == skin) return;
  painted = skin;
  setTimeout(() => { const d = devicePixelRatio, u = wall(skin, Math.max(1601, Math.round(screen.width * d)), Math.round(screen.height * d)); call('wallpaper', { jpeg: u.split(',')[1] }).catch(() => set({ wallpaper: false })); }, 50);
}
async function part() {
  document.body.className = 'solid'; wire(root);
  let bk = '';
  const back = async () => { const u = await quiet(call('backdrop')); bk = u ? `url(${u})` : ''; bk && document.body.style.setProperty('--bk', bk); ink(document.body, u); };
  show = () => { draw(root, label, cfg, st); hitRO.disconnect(); root.querySelectorAll('.p').forEach(e => hitRO.observe(e)); root.classList.add('away'); fit(); };
  refresh = () => fillIn(root, cfg, st);
  const on = (e, f) => T.event.listen(e, x => f(x.payload));
  const take = c => { cfg = fill(c); if (c.pins) st.pins = c.pins; show(); paper(); };
  await on('config', take);
  // Sent when this page wakes: everything it may have missed while it was paused.
  let paperName;
  await on('sync', s => {
    Object.assign(st, { apps: s.apps, stats: s.stats, media: s.media });
    if (s.config && JSON.stringify(fill(s.config)) != JSON.stringify(cfg)) take(s.config); else if (label == 'orbit') show(); else refresh();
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
  const me = T.webviewWindow.getCurrentWebviewWindow(), pl = new LIVE.Player(cv); let run = { on: true, eco: false }, shown, minute;
  if (!pl.ok) { T.event.emit('notice', 'This PC’s graphics driver can’t show living wallpapers, so they were turned off.'); return quiet(call('save', { config: { ...cfg, live: false } })); }
  // While it rests in view, the clock still has to be right.
  const tick = () => { clearTimeout(minute); if (run.clock) minute = setTimeout(() => { if (shown) pl.draw(); tick(); }, 60050 - Date.now() % 60000); };
  const go = () => { pl.fps = run.eco ? 15 : 30; pl.play(run.on); tick(); };
  show = async () => {
    const k = COMPOSE.scene(cfg); LIVE.h24 = cfg.h24; pl.clock = COMPOSE.inScene(cfg); pl.size = cfg.clockSize;
    if (k == shown) { if (!run.on) pl.draw(); return; }
    const first = !shown; shown = k; if (!first) { cv.classList.add('out'); await new Promise(r => setTimeout(r, 450)); if (shown != k) return; }
    pl.show(k); pl.draw(); cv.classList.remove('out'); go();
    // Frosted panels use a small still of the scene, without its clock.
    const s = await LIVE.still(k, false, 240, Math.round(240 * innerHeight / innerWidth)); LIVE.done(); if (s && shown == k) quiet(call('still', { name: k, jpeg: s.split(',')[1] }));
  };
  await me.listen('run', x => { run = x.payload; go(); }); await T.event.listen('config', x => { cfg = fill(x.payload); show(); });
  addEventListener('resize', () => !run.on && shown && pl.draw());
  await LIVE.ready; await show(); await quiet(call('ready'));
}

// ---------- shelves: one window lying on the desktop, under every other window ----------
async function pictures(c = cfg) {
  let got = false;
  for (const k in SHELF_NAMES) for (const a of listOf(k, c, st).slice(0, wide.has(k) ? WIDE : 8)) if (!a.g && !(a.target in st.icons)) { st.icons[a.target] = null; const u = await quiet(T.core.invoke(/^(steam|com\.epicgames\.launcher):/.test(a.target) ? 'cover' : 'icon', { target: a.target })); if (u) { st.icons[a.target] = u; got = true; } }
  return got;
}
const edited = (c, k, f) => { const v = f(listOf(k, c, st).map(({ name, target, g, art }) => ({ name, target, ...(g && { g }), ...(art && { art }) }))); return { lists: { ...c.lists, [k]: v } }; };
const edit = (k, f) => set(edited(cfg, k, f));
async function shelfMenu(el) {
  const it = el?.closest('.it[data-go]'), go = (text, action) => ({ text, action }), k = it?.dataset.k, t = it?.dataset.go;
  const v = it ? [go('Open', () => quiet(call('launch', { target: t }))), ...(/^[a-z]:\\|^\\\\/i.test(t) ? [go('Show in folder', () => quiet(call('reveal', { target: t })))] : []), ...(k != 'recent' ? [go('Take off this shelf', () => edit(k, l => l.filter(a => a.target != t)))] : [])] : [];
  (await T.menu.Menu.new({ items: [...v, go('Put shelves back in place', () => set({ spots: {} })), go('Edit shelves', () => quiet(studioAt('custom/shelves')))] })).popup();
}
function wireShelves(el, open) {
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab) { tabNow = b.dataset.tab; el._redraw(); } else if (b.dataset.more) { const k = b.dataset.more; if (!wide.delete(k)) wide.add(k); el._redraw(); el.querySelector(`[data-more=${k}]`)?.focus(); if (T) pictures(sim ? view() : cfg).then(got => got && el._redraw()); } else if (b.dataset.go) open(b.dataset.go); else if (b.dataset.act) quiet(ACT[b.dataset.act]()); });
}
async function shelfPage() {
  document.body.className = 'solid'; const el = root, on = (e, f) => T.event.listen(e, x => f(x.payload));
  const back = async () => { const u = await quiet(call('backdrop')); if (u) document.body.style.setProperty('--bk', `url(${u})`); ink(document.body, u); };
  const solid = f => { sent = f ? '' : sent; const v = [...el.children].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }), k = JSON.stringify(v); if (k != sent) { sent = k; quiet(call('hits', { rects: v })); } };
  show = el._redraw = () => { drawShelves(el, cfg, st); el.classList.toggle('solid', true); solid(); };
  const seat = async () => { const pos = await quiet(call('place', { width: 1, height: 1, anchor: 'desk', reserve: 0 })); if (pos) { const z = el.style, set = () => { z.setProperty('--bx', -pos[0] + 'px'); z.setProperty('--by', -pos[1] + 'px'); z.setProperty('--bw', pos[2] + 'px'); z.setProperty('--bh', pos[3] + 'px'); }; const d = show; show = el._redraw = () => { d(); set(); }; } show(); };
  wireShelves(el, t => quiet(call('launch', { target: t }))); el.addEventListener('contextmenu', e => { e.preventDefault(); shelfMenu(e.target); });
  dragShelves(el, { size: () => cfg.size, done: (k, v) => { solid(); set({ spots: { ...cfg.spots, [k]: v } }); } });
  const load = async v => { st.shelves = v; if (await pictures()) show(); else show(); };
  await on('config', async c => { const was = cfg; cfg = fill(c); if (JSON.stringify([was.lists, was.shelves, was.shelf]) != JSON.stringify([cfg.lists, cfg.shelves, cfg.shelf])) pictures().then(g => g && show()); show(); });
  let paper; await on('sync', s => { if (s.config) cfg = fill(s.config); show(); if (s.wall != paper) { paper = s.wall; back(); } }); await on('shelves', load); await on('relayout', seat); addEventListener('resize', () => show());
  // A clock on its own has to keep time.
  const tick = () => setTimeout(() => { if (COMPOSE.loose(cfg) && !el.querySelector('.lift')) { looseClock(el, cfg); solid(); } tick(); }, 60050 - Date.now() % 60000); LIVE.ready.then(() => { show(); tick(); });
  await document.fonts.ready; await seat(); await quiet(call('ready')); load(await call('shelves'));
}

// ---------- pets: a see-through window that only takes the mouse where a pet or toy is ----------
async function petPage() {
  document.body.className = 'solid yd'; root.className = 'yard'; const on = (e, f) => T.event.listen(e, x => f(x.payload)), W = new PETS.World(root, { onhits: v => quiet(call('hits', { rects: v })) }); let wall;
  const fitW = () => W.size(innerWidth, innerHeight), feel = () => { W.music = !!st.media?.playing; W.tired = st.stats.battery != null && st.stats.battery <= 20 && !st.stats.charging; W.idle = !!st.stats.away; };
  show = () => { fitW(); W.scale = cfg.size * cfg.petSize; W.set(cfg.share ? [] : cfg.pets || []); };
  const does = w => { const o = W.pets[Math.random() * W.pets.length | 0]; if (w == 'ball' || w == 'treat') W.toy(w); else o?.[w]?.(); };
  W.menu = async o => { const go = (text, action) => ({ text, action }), pet = o instanceof PETS.Pet; (await T.menu.Menu.new({ items: [go('Throw a ball', () => W.toy('ball')), go('Give a treat', () => W.toy('treat')), ...(pet ? [go('Do a trick', () => o.trick()), go(o.s == 'sleep' ? 'Wake up' : 'Take a nap', () => o.nap())] : [go('Put the toy away', () => W.clear(o.kind))]), go('Choose pets', () => quiet(studioAt('custom/pets'))), ...(pet ? [go(`Put ${o.d.name} away`, () => { const v = cfg.pets.filter(i => i != o.id); set({ pets: v, ...(!v.length && { petOn: false }) }); })] : [])] })).popup(); };
  await on('config', c => { cfg = fill(c); show(); }); await on('stats', s => { st.stats = s; feel(); }); await on('media', m => { st.media = m; feel(); }); await on('ground', v => { W.ground = v; }); await on('gaze', v => { if (!W.things.some(p => p.held || p.s == 'held')) W.gaze = v; }); await on('play', does);
  await on('sync', s => { st.stats = s.stats; st.media = s.media; feel(); if (s.config) { cfg = fill(s.config); show(); } }); await on('relayout', async () => { await quiet(call('place', { width: 1, height: 1, anchor: 'air', reserve: 0 })); fitW(); }); addEventListener('resize', fitW);
  await document.fonts.ready; for (const f of ['700 19px JetBrains', '20px Archivo', '600 22px Pixelify', '800 17px Nunito']) await document.fonts.load(f).catch(() => {});
  await quiet(call('place', { width: 1, height: 1, anchor: 'air', reserve: 0 })); show(); await quiet(call('ready')); W.play(true);
}

// ---------- the studio, and the browser preview ----------
const still = matchMedia('(prefers-reduced-motion:reduce)');
let hero, heroSeen = true, hov;
// A picture for a card: the living scene when those are on, or the still wallpaper.
function pic(s, c) { const put = u => { s.style.backgroundImage = `url(${u})`; ink(s, u); }; put(wall(COMPOSE.of(c, 'wall').skin, 640, 400)); if (c.live) LIVE.still(COMPOSE.scene(c), COMPOSE.inScene(c)).then(u => u && put(u)); }
let show = () => {}, refresh = () => {}, ring = false, win = null, big;
const ro = new ResizeObserver(es => es.forEach(e => size(e.target)));
function size(s) { const w = s.clientWidth, v = +s.dataset.w, d = s.querySelector(':scope>.desk'); if (!w || !d) return; const z = w / v; d.style.cssText = `width:${v}px;height:${s.clientHeight / z}px;transform:scale(${z})`; }
function desk(s, c, state, w, ringOn) {
  s.dataset.w = w; if (s != big) pic(s, c);
  const d = document.createElement('div'); d.className = 'desk';
  const roomy = w > 700, sh = (c.shelfOn || COMPOSE.loose(c)) && roomy && document.createElement('div'); if (sh) d.append(sh);
  for (const p of [...(c.off ? [] : ['bar', 'dock']), ...(ringOn ? ['orbit'] : [])]) { const e = document.createElement('div'); draw(e, p, c, state); d.append(e); }
  s.replaceChildren(...(s == big && c.live && hero ? [hero.canvas, d] : [d])); ro.observe(s); size(s);
  if (sh) { sh._redraw = () => drawShelves(sh, c, state); sh._redraw(); if (s == big) { wireShelves(sh, () => say('On your desktop, this opens it.')); dragShelves(sh, { zoom: () => zoomOf(s), size: () => c.size, done: (k, v) => change({ spots: { ...c.spots, [k]: v } }) }); } }
  if (s == big) { d.append(yard.host); yard.size(d.clientWidth, d.clientHeight); yard.scale = c.size * c.petSize; yard.set(c.petOn && !c.share ? c.pets : []); const f = d.querySelector('.dk,.tb'), z = zoomOf(s), b = d.getBoundingClientRect(), r = f?.getBoundingClientRect(); yard.ground = r ? [[(r.x - b.x) / z, (r.y - b.y) / z, r.width / z]] : []; if (still.matches) for (let i = 0; i < 40; i++) yard.step(.05); }
  else if (c.petOn && !c.share && c.pets?.length) { const k = document.createElement('canvas'), z = 200 * c.size; k.width = k.height = 200; k.style.cssText = `position:absolute;width:${z}px;height:${z}px;left:9%;bottom:${-24 * c.size + (COMPOSE.on(c, 'dock') && COMPOSE.shape(c, 'dock') == 'taskbar' ? 44 : 0)}px`; d.append(k); const q = PETS.pose(k, c.pets[0]); document.fonts.ready.then(() => q.step(.02)); }
}
const zoomOf = s => s.clientWidth / +s.dataset.w;
let yard;
const toggleRing = () => { ring = !ring; show(); };
function fakeOpen(a) { const f = a.wins[0]; st.apps.forEach(w => w.focused = false); if (f && win == a.name) { st.apps = st.apps.filter(w => w != f); win = null; } else { if (!f) st.apps.push({ hwnd: Date.now(), title: a.name, key: a.key, name: a.name }); st.apps.find(w => w.key == a.key).focused = true; win = a.name; } if (COMPOSE.shape(view(), 'top') == 'orbit') ring = false; show(true); }
const TOG = {
  wallpaper: ['Use the matching still wallpaper', 'Turns the living wallpaper off. Yours is backed up and returns when you quit. A slideshow returns as a still picture.'],
  autostart: ['Start with Windows', 'Loads quietly after you sign in.'],
  solid: ['Always show, and shrink maximized windows to fit', 'When off, maximized windows fill the screen and the bar and dock step aside. Rest the pointer on their screen edge to bring them back.'],
  tint: ['Tint app icons', 'Recolours your real icons with the accent.'],
  h24: ['24-hour clock', 'For the clocks in the bar, dock and wallpaper.'],
};
// The tabs of this window. Custom has one sub tab per part of the desktop; each has a panel with the id pn-<key>.
const TABS = { presets: 'Presets', custom: 'Custom', settings: T ? 'Settings' : 'Shortcuts' };
const PARTS = { bar: 'Bar and dock', skin: 'Skin', wall: 'Wallpaper', clock: 'Clock', shelves: 'Shelves', pets: 'Pets' };
let goTab = () => {};
// Choices under Custom go into a draft that only the preview shows, until Apply. The draft is a copy of these settings, so a
// style that is switched meanwhile (a shortcut, say) does not change it. Lists and shelf places join it only once they are edited.
const DRAFT = ['name', 'layout', 'skin', 'accent', 'size', 'round', 'off', 'topOn', 'dockOn', 'parts', 'solid', 'tint', 'h24', 'wallpaper', 'live', 'scene', 'clock', 'clockFree', 'clockSize', 'shelf', 'place', 'shelfOn', 'shelves', 'pets', 'petOn', 'petSize'];
let draft = null, mixing = false;
// Changes that wait for Apply are kept when the window closes.
const DRAFTKEY = 'screens-draft';
const stash = () => { try { draft ? localStorage.setItem(DRAFTKEY, JSON.stringify(draft)) : localStorage.removeItem(DRAFTKEY); } catch {} };
const view = () => mixing && draft ? { ...cfg, ...draft } : cfg;
function change(patch) {
  if (!mixing) return set(patch);
  draft = { ...(draft || Object.fromEntries(DRAFT.map(k => [k, cfg[k]]))), ...patch };
  // Back to what is already on the desktop: nothing left to apply.
  if (Object.keys(draft).every(k => k == 'name' || JSON.stringify(draft[k]) == JSON.stringify(cfg[k]))) draft = null;
  stash();
  show();
}
function studio() {
  document.body.className = 'st'; root.outerHTML = `<main id="view"></main>`; const r = document.getElementById('view');
  const tog = (...v) => `<div class="tog">${v.map(k => `<label><input type="checkbox" id="t-${k}" data-k="${k}"><span>${TOG[k][0]}<small>${TOG[k][1]}</small></span></label>`).join('')}</div>`;
  const sw = (id, name) => `<button class="ui" role="switch" id="${id}"><b>${name}</b><span></span></button>`;
  const tabs = (v, at, name, cls) => `<div class="${cls}"><div role="tablist" aria-label="${name}">${Object.entries(v).map(([k, n]) => `<button role="tab" id="tb-${k}" aria-controls="pn-${k}" data-view="${at}${k}">${n}</button>`).join('')}</div></div>`;
  const panel = (k, body, cls = 'band') => `<div class="${cls}" role="tabpanel" id="pn-${k}" aria-labelledby="tb-${k}" hidden>${body}</div>`;
  const custom = {
    bar: `<p>Show both, one of them or neither, and take each from any preset.</p><div class="picks">${MIXER.block('top')}${MIXER.block('dock')}</div><section><h2>One layout for both</h2><div class="seg" id="lay"></div></section>${T ? tog('solid') : ''}`,
    skin: `<section><h2>One skin for everything</h2><div class="sks" id="sks"></div></section>
      <section class="tune"><label>Accent colour<br><input type="color" id="ac"> <button class="ui" id="ac0">Use the skin’s</button></label><label>Size <span id="szv"></span><input type="range" id="sz" min="0.8" max="1.5" step="0.05"></label><label>Roundness <span id="rdv"></span><input type="range" id="rd" min="0" max="2" step="0.1"></label></section>${T ? tog('tint') : ''}`,
    wall: `<p>${T ? 'Living wallpapers play behind your desktop icons and stop while windows cover the desktop, a game is running or you are away. ' : ''}Every style has its own scene, or pick any scene for any style.</p>
      ${MIXER.block('wall')}${T ? tog('wallpaper') : ''}
      <section><h2>Scene</h2><button class="ui" id="auto">Match the scene to the style</button><div class="gal scn" id="scn"></div></section>`,
    clock: `<p>Each living wallpaper has its own clock, drawn into the scene. With another wallpaper, the clock stands on its own and you can drag it.</p>${MIXER.block('clock')}
      <div class="two"><label>Clock size <span id="czv"></span><input type="range" id="cz" min="0.6" max="1.3" step="0.05"></label></div>${tog('h24')}`,
    shelves: `<p>Drag a shelf anywhere, on the desktop or in the preview. It stays there, under your open windows. Each preset has its own shelf design.</p>
      ${MIXER.block('shelves')}<div class="sws">${Object.entries(SHELF_NAMES).map(([k, n]) => sw('sw-s-' + k, n)).join('')}</div>
      <section><h2>Design</h2><div class="seg" id="shs">${Object.entries(SHELVES).map(([k, [a, b]]) => `<button class="ui" data-shelf="${k}">${a}<small>${b}</small></button>`).join('')}</div></section>
      <section><h2>Position</h2><div class="acts" id="plc">${Object.entries(PLACES).map(([k, a]) => `<button class="ui" data-place="${k}">${a}</button>`).join('')}</div></section><div class="edit" id="edit"></div>`,
    pets: `<p>Click a pet to stroke it. Pick it up and throw it, play ball or give it a treat${T ? ', all from its right-click menu' : ''}. Pets dance to your music, nap when you are away and get tired when the battery is low. You can have up to four at once.</p>
      ${MIXER.block('pets')}
      <div class="two"><label>Pet size <span id="pzv"></span><input type="range" id="pz" min="0.6" max="1.8" step="0.1"></label><button class="ui" data-play="ball">Throw a ball</button><button class="ui" data-play="treat">Give a treat</button><button class="ui" data-play="trick">Do a trick</button></div><div class="gal petz" id="petz"></div>`,
  };
  r.innerHTML = `<div class="band hero" id="top"><div class="head"><div><h1 id="nm"></h1><p id="sub"></p></div><div class="acts" id="step"><button class="ui" id="pv">Previous</button><button class="ui main" id="nx">Next style</button></div></div></div>
  ${tabs(TABS, '', 'Style window', 'tabs')}
  <div class="band show" id="show"><div class="stage big" id="big" role="group" aria-label="Preview"></div><p>Preview with sample apps. Point at the island, click icons, drag shelves and pick up pets.</p></div>
  ${panel('presets', `<div class="sws">${sw('sw-live', 'Bring each preset’s wallpaper')}${T ? sw('sw-tb', 'Windows taskbar') : ''}${sw('sw-share', 'Share mode: hide recent files, titles and pets')}</div><div class="gal" id="gal"></div>`)}
  ${panel('custom', `${tabs(PARTS, 'custom/', 'Parts of the desktop', 'tabs parts')}${Object.entries(custom).map(([k, v]) => panel(k, v)).join('')}
  <div class="keep"><div><form class="acts" id="sv"><input type="text" id="svn" maxlength="30" placeholder="Name your preset" aria-label="Preset name"><button class="ui">Save preset</button></form><div class="acts"><span id="dirty" role="status"></span><button class="ui" id="undo">Undo changes</button><button class="ui main" id="apply">Apply</button></div></div></div>`, '')}
  ${panel('settings', `${T ? tog('autostart') : ''}<section><h2>Shortcuts${T ? '' : ' in the Windows app'}</h2><dl class="keys"><dt>Ctrl Alt →</dt><dd>Next style. Use ← for the previous one.</dd><dt>Ctrl Alt Space</dt><dd>Open the app ring at your pointer, in any layout.</dd><dt>Ctrl Alt S</dt><dd>Open this window.</dd><dt>Ctrl Alt T</dt><dd>Turn the Windows taskbar on or off.</dd><dt>Ctrl Alt B</dt><dd>Turn the bar and dock on or off.</dd><dt>Ctrl Alt H</dt><dd>Turn share mode on or off, before others see your screen.</dd></dl></section>${T ? '<section><button class="ui" id="qt">Quit and restore Windows</button></section>' : ''}`)}<div id="say" role="status"></div>`;
  const $ = i => document.getElementById(i); big = $('big'); wire(big);
  const demo = demoState(); demo.media.playing = false;
  MIXER.wire(r, { view, all: mine, change });
  const mixed = c => c.parts?.top || c.parts?.dock;
  let savedKey;
  const cards = () => {
    // Cards are drawn to size, so they wait until their tab is open.
    if ($('pn-presets').hidden) return;
    const k = JSON.stringify([cfg.saved, cfg.share, cfg.lastMix, cfg.kept, COMPOSE.FLAGS.map(k => cfg[k]), (cfg.topOn && cfg.dockOn) || [COMPOSE.shape(cfg, 'top'), COMPOSE.shape(cfg, 'dock')]]); if (k == savedKey) return; savedKey = k;
    $('gal').innerHTML = all().map((p, i) => `<div class="cell"><button class="card" data-i="${i}"><span class="stage" style="display:block" aria-hidden="true" inert></span><b>${esc(p.name)}</b><small>${p == cfg.lastMix ? 'Not saved. Kept until your next mix.' : mixed(p) ? 'Your own parts' : `${LAYOUTS[p.layout][0]}, ${SKINS[p.skin][0]}`}</small></button>${i >= PRESETS.length && p != cfg.lastMix ? `<button class="ui del" data-del="${i - PRESETS.length}" aria-label="Delete ${esc(p.name)}">Delete</button>` : ''}</div>`).join('');
    document.querySelectorAll('#gal .stage').forEach((s, i) => { const p = all()[i], c = { ...cfg, ...COMPOSE.use(cfg, p), spots: p.spots || {}, off: false, size: 1, petSize: 1, clockSize: 1, tint: false }; desk(s, c, demo, c.shelfOn || COMPOSE.loose(c) ? 1120 : 760, COMPOSE.on(c, 'top') && COMPOSE.shape(c, 'top') == 'orbit' && !c.live); });
  };
  $('lay').innerHTML = Object.entries(LAYOUTS).map(([k, [a, b]]) => `<button class="ui" data-l="${k}">${a}<small>${b}</small></button>`).join('');
  $('sks').innerHTML = Object.entries(SKINS).map(([k, [a]]) => `<button class="sw" data-s="${k}"><i style="background-image:url(${wall(k, 640, 400)})"></i>${a}</button>`).join('');
  $('scn').innerHTML = Object.entries(SCENES).map(([k, s]) => `<button class="card" data-scene="${k}"><span class="stage"></span><b>${s.name}</b><small>${s.note}</small></button>`).join('');
  let scenes = () => { scenes = () => {}; document.querySelectorAll('#scn .card').forEach(c => LIVE.still(c.dataset.scene).then(u => { if (u) c.firstChild.style.backgroundImage = `url(${u})`; })); };
  $('petz').innerHTML = Object.entries(PETS.list).map(([k, d]) => `<button class="card" data-pet="${k}"><span class="stage" aria-hidden="true"><canvas width="300" height="300"></canvas></span><b>${d.name}</b><small>${d.note}</small></button>`).join('');
  { const v = [...document.querySelectorAll('#petz canvas')].map(c => [PETS.pose(c, c.closest('[data-pet]').dataset.pet), c]), seen = new Set(), io = new IntersectionObserver(es => { es.forEach(e => seen[e.isIntersecting ? 'add' : 'delete'](e.target)); if (seen.size && !run) { last = performance.now(); run = requestAnimationFrame(tick); } }); let run = 0, last; const tick = t => { if (!seen.size) { run = 0; return; } run = requestAnimationFrame(tick); if (t - last < 40) return; const d = Math.min(.06, (t - last) / 1000); last = t; for (const [p, c] of v) if (seen.has(c)) p.step(d); }; document.fonts.ready.then(() => v.forEach(([p, c]) => { p.step(.02); if (!still.matches) io.observe(c); })); }
  { yard = new PETS.World(Object.assign(document.createElement('div'), { className: 'yard' }), { zoom: () => zoomOf(big) }); yard.dpr = devicePixelRatio; big.addEventListener('pointermove', e => { const r = big.getBoundingClientRect(), z = zoomOf(big); yard.gaze = [(e.clientX - r.x) / z, (e.clientY - r.y) / z]; }); big.addEventListener('pointerleave', () => yard.gaze = null); yard.menu = o => o.trick?.(); }
  // What is on the Games and Work shelves.
  let apps = T ? null : DEMO_APPS.map(([name, g]) => ({ name, target: name, g }));
  const lists = () => { $('edit').innerHTML = ['games', 'work'].map(k => `<section><h3>On the ${SHELF_NAMES[k]} shelf</h3><ul>${listOf(k, view(), st).map((a, i) => `<li><span>${esc(a.name)}</span><button data-off="${k}" data-n="${i}" aria-label="Take ${esc(a.name)} off">×</button></li>`).join('') || '<li style="padding:9px 12px">Nothing yet</li>'}</ul><div class="acts"><input type="text" list="apps" data-add="${k}" placeholder="Type an app’s name" aria-label="Add an app to ${SHELF_NAMES[k]}"><button class="ui" data-addb="${k}">Add</button>${T ? `<button class="ui" data-file="${k}">Add a file</button><button class="ui" data-folder="${k}">Add a folder</button>` : ''}${view().lists?.[k] ? `<button class="ui" data-auto="${k}">Start over</button>` : ''}</div></section>`).join('') + `<datalist id="apps">${(apps || []).map(a => `<option value="${esc(a.name)}">`).join('')}</datalist>`; };
  const editDraft = (k, f) => change(edited(view(), k, f));
  const put = (k, a) => editDraft(k, l => l.some(x => x.target == a.target) ? l : [a, ...l]);
  const addApp = k => { const i = document.querySelector(`[data-add=${k}]`), n = i.value.trim().toLowerCase(), a = n && ((apps || []).find(x => x.name.toLowerCase() == n) || (apps || []).find(x => x.name.toLowerCase().includes(n))); if (!a) return say(n ? 'No app with that name was found.' : 'Type an app’s name first.'); put(k, a); };
  if (T) { call('apps').then(v => { apps = v; lists(); }).catch(() => {}); call('shelves').then(v => { st.shelves = v; show(); }).catch(() => {}); }
  // Point at a scene to see it move.
  const peek = c => { if (!c) { if (hov) { hov.play(false); hov.canvas.remove(); } return; } if (still.matches) return; hov ||= new LIVE.Player(document.createElement('canvas'), { cap: 640 }); if (!hov.ok || c.firstChild == hov.canvas.parentNode) return; c.firstChild.append(hov.canvas); hov.show(c.dataset.scene); hov.draw(); hov.play(true); };
  $('scn').addEventListener('pointerover', e => peek(e.target.closest('.card'))); $('scn').addEventListener('pointerleave', () => peek()); $('scn').addEventListener('focusin', e => peek(e.target.closest('.card'))); $('scn').addEventListener('focusout', () => peek());
  { hero = new LIVE.Player(document.createElement('canvas'), { cap: 1600 }); if (!hero.ok) hero = null; else LIVE.ready.then(() => { hero.fonts = 1; hero.scene && view().live && hero.draw(); }); new IntersectionObserver(v => { heroSeen = v[0].isIntersecting; hero?.play(heroSeen && view().live && !still.matches); yard.play(heroSeen && !still.matches); }).observe(big); if (hero) setInterval(() => still.matches && heroSeen && view().live && hero.draw(), 5000); }
  // ---------- tabs ----------
  let part = 'bar', tabWas, own;
  if (T) call('backdrop').then(u => { own = cfg.live ? null : u; show(true); }).catch(() => {});
  goTab = (v, focus) => {
    let [a, b] = String(v).split('/'); if (!(a in TABS)) a = 'presets'; if (b in PARTS) part = b;
    for (const [v, at] of [[TABS, a], [PARTS, part]]) for (const k in v) { const t = $('tb-' + k); t.setAttribute('aria-selected', k == at); t.tabIndex = k == at ? 0 : -1; $('pn-' + k).hidden = k != at; }
    try { localStorage.setItem(TABKEY, a == 'custom' ? 'custom/' + part : a); } catch {}
    mixing = a == 'custom'; document.body.classList.toggle('mixing', mixing); $('step').hidden = mixing; $('show').hidden = a == 'settings' || (T && a == 'presets');
    peek(); if (mixing && part == 'wall') scenes(); show(true);
    // Start a new panel from its top when the page was scrolled down in the last one.
    const y = b && tabWas == a ? $('show').offsetTop + $('show').offsetHeight - 48 : $('top').offsetHeight; tabWas = a; if (scrollY > y) scrollTo(0, y);
    if (focus) $('tb-' + (focus == 'part' ? part : a)).focus();
  };
  r.addEventListener('keydown', e => {
    const t = e.target.closest('.tabs [role=tab]'); if (!t || e.ctrlKey || e.altKey || e.metaKey) return;
    const v = [...t.parentNode.children], n = v.length, i = v.indexOf(t), to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key]; if (to == null) return;
    e.preventDefault(); goTab(v[to].dataset.view, t.closest('.parts') ? 'part' : 'tab');
  });
  addEventListener('storage', e => e.key == TABKEY && e.newValue && goTab(e.newValue));
  const marks = () => document.querySelectorAll('#gal .card').forEach((c, i) => c.setAttribute('aria-pressed', all()[i].name == cfg.name));
  let was = '';
  show = keep => {
    const c = view(); LIVE.h24 = c.h24; cards(); $('nm').textContent = c.name || 'Your mix'; $('sub').textContent = (mixed(c) ? 'Your own parts.' : `${LAYOUTS[c.layout][0]} with ${SKINS[c.skin][0]}. ${LAYOUTS[c.layout][1]}.`) + (c.live ? ` Wallpaper: ${SCENES[COMPOSE.scene(c)].name}.` : '');
    document.querySelectorAll('[data-scene]').forEach(b => b.setAttribute('aria-pressed', c.live && b.dataset.scene == COMPOSE.scene(c))); $('cz').value = c.clockSize; $('czv').textContent = Math.round(c.clockSize * 100) + '%'; $('auto').disabled = !c.scene && !c.parts?.wall; MIXER.show(r, c, mine());
    for (const [a, v] of [['shelf', c.shelf], ['place', c.place]]) document.querySelectorAll(`button[data-${a}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset[a] == v)); document.querySelectorAll('[data-pet]').forEach(b => b.matches('.card') && b.setAttribute('aria-pressed', c.petOn && c.pets.includes(b.dataset.pet))); $('pz').value = c.petSize; $('pzv').textContent = Math.round(c.petSize * 100) + '%'; { const k = JSON.stringify([c.lists, st.shelves]); if (k != lists.was) { lists.was = k; lists(); if (T) pictures(c).then(got => got && show(true)); } }
    marks(); $('dirty').textContent = draft ? 'Not applied yet' : 'No changes to apply'; $('undo').hidden = !draft; $('apply').disabled = !draft;
    document.querySelectorAll('[data-l]').forEach(b => b.setAttribute('aria-pressed', b.dataset.l == c.layout)); document.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', b.dataset.s == c.skin));
    $('ac').value = c.accent || SKINS[c.skin][1]; $('sz').value = c.size; $('rd').value = c.round; $('szv').textContent = Math.round(c.size * 100) + '%'; $('rdv').textContent = Math.round(c.round * 100) + '%';
    document.querySelectorAll('[data-k]').forEach(i => i.checked = !!c[i.dataset.k]);
    for (const [i, on] of [['sw-tb', !cfg.hideTaskbar], ['sw-live', cfg.live], ['sw-share', cfg.share], ...Object.keys(SHELF_NAMES).map(k => ['sw-s-' + k, c.shelves[k]])]) { const b = $(i); if (b) { b.setAttribute('aria-checked', !!on); b.lastChild.textContent = on ? 'On' : 'Off'; } }
    if (!$('show').hidden) { const top = COMPOSE.of(c, 'top'), key = top.layout + top.skin + c.topOn; if (was != key) { ring = COMPOSE.on(c, 'top') && top.layout == 'orbit' && keep !== true && !c.live; was = key; } const w = innerWidth < 600 ? 640 : c.shelfOn || COMPOSE.loose(c) ? 1360 : 1120; big.style.aspectRatio = w == 640 ? '1' : '16/9'; desk(big, c, st, w, ring && !c.off); if (!c.live && ring === false && keep !== true) big.querySelector('.isl')?.classList.add('open'); { const u = own && !c.wallpaper && !c.live ? own : wall(COMPOSE.of(c, 'wall').skin); big.style.backgroundImage = `url(${u})`; if (c.live) LIVE.still(COMPOSE.scene(c), false).then(v => ink(big, v || u)); else ink(big, u); } if (hero) { hero.clock = COMPOSE.inScene(c); hero.size = c.clockSize; if (c.live) { hero.show(COMPOSE.scene(c)); hero.draw(); } hero.play(heroSeen && view().live && !still.matches); } if (win) { const f = document.createElement('div'); f.className = 'fake'; f.innerHTML = '<b></b><p>Sample window. Click its icon again to close it.</p>'; f.firstChild.textContent = win; big.querySelector('.desk').prepend(f); } }
  };
  refresh = () => !$('show').hidden && big.querySelectorAll('.fx').forEach(e => e.matches('.v-shelf') || fillIn(e, view(), st));
  r.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.closest('#big')) return; const d = b.dataset;
    if (d.view) return goTab(d.view);
    const c = view();
    if (d.pet) { const has = c.petOn && c.pets.includes(d.pet), v = !c.petOn ? [d.pet] : has ? c.pets.filter(i => i != d.pet) : [...c.pets, d.pet].slice(-4); change({ pets: v, petOn: v.length > 0 }); } else if (d.shelf) change({ shelf: d.shelf, shelfOn: true, spots: {} }); else if (d.place) change({ place: d.place, spots: {} }); else if (d.play) { if (!c.petOn) return say('Turn pets on first.'); if (d.play == 'trick') yard.pets.forEach(p => p.trick()); else yard.toy(d.play); if (big.getBoundingClientRect().bottom < 180) big.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    else if (d.off) editDraft(d.off, l => l.filter((_, i) => i != +d.n)); else if (d.addb) addApp(d.addb); else if (d.auto) change({ lists: { ...c.lists, [d.auto]: null } }); else if (d.file || d.folder) call('pick', { folder: !!d.folder }).then(a => a && put(d.file || d.folder, a)).catch(() => {});
    else if (b.id.startsWith('sw-s-')) { const k = b.id.slice(5); change({ shelves: { ...c.shelves, [k]: !c.shelves[k] } }); }
    else if (d.scene) change({ scene: d.scene, live: true, wallpaper: false }); else if (d.i) use(all()[+d.i]); else if (d.del) { const p = cfg.saved[+d.del]; set({ saved: cfg.saved.filter(q => q != p) }).then(ok => ok && say(`Deleted ${p.name}.`, 'Undo', () => set({ saved: [...cfg.saved, p] }).then(ok => ok && say(`${p.name} is back.`)))); } else if (d.l) change({ ...COMPOSE.whole(c, { layout: d.l }), name: '' }); else if (d.s) change({ ...COMPOSE.whole(c, { skin: d.s, accent: null }), name: '' });
    else if (b.id == 'apply') apply(); else if (b.id == 'undo') { draft = null; stash(); show(); } else if (b.id == 'nx') step(1); else if (b.id == 'pv') step(-1); else if (b.id == 'ac0') change(COMPOSE.whole(c, { accent: null })); else if (b.id == 'sw-tb') set({ hideTaskbar: !cfg.hideTaskbar }); else if (b.id == 'sw-live') set({ live: !cfg.live, ...(!cfg.live && { wallpaper: false }) }); else if (b.id == 'sw-share') set({ share: !cfg.share }); else if (b.id == 'auto') change({ scene: null, parts: { ...c.parts, wall: undefined } }); else if (b.id == 'qt') call('quit');
    if ((d.i || d.scene) && big.getBoundingClientRect().bottom < 180) big.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  r.addEventListener('change', e => { const k = e.target.dataset.k; if (k) (k == 'autostart' ? set : change)({ [k]: e.target.checked, ...(k == 'wallpaper' && e.target.checked && { live: false }) }); });
  let dt; r.addEventListener('input', e => { const p = { ac: ['accent', String], sz: ['size', Number], rd: ['round', Number], cz: ['clockSize', Number], pz: ['petSize', Number] }[e.target.id]; if (p) { clearTimeout(dt); const v = e.target.value; dt = setTimeout(() => change({ ...(p[0] == 'accent' ? COMPOSE.whole(view(), { accent: v }) : { [p[0]]: p[1](v) }), ...(!['clockSize', 'petSize'].includes(p[0]) && { name: '' }) }), 90); } });
  const apply = async () => { const now = draft; if (!now || !await set(now)) return; if (draft == now) draft = null; stash(); show(); say(T ? 'Applied to your desktop.' : 'Applied.'); };
  $('sv').addEventListener('submit', async e => {
    e.preventDefault(); const name = $('svn').value.trim(); if (!name) return say('Type a name first.'); if (name == 'Last mix' || PRESETS.some(p => p.name == name)) return say('That name is taken. Try another.');
    if (cfg.saved.some(p => p.name == name)) return say(`You already have ${name}.`, 'Replace it', () => keepAs(name)); keepAs(name);
  });
  const keepAs = async name => {
    // With changes waiting, this only saves them. The desktop takes the name once they are applied.
    const m = COMPOSE.keep(view(), name); if (!await set({ saved: cfg.saved.some(p => p.name == name) ? cfg.saved.map(p => p.name == name ? m : p) : [...cfg.saved, m], ...(!draft && { name }) })) return;
    if (draft) { draft.name = name; stash(); } $('svn').value = ''; show(); say(`Saved ${name} under Presets.${draft ? ' Choose Apply to use it now.' : ''}`);
  };
  r.addEventListener('keydown', e => { if (e.key == 'Enter' && e.target.dataset.add) addApp(e.target.dataset.add); });
  addEventListener('keydown', e => { if (mixing || e.target.closest?.('input,[role=tab]') || !['ArrowRight', 'ArrowLeft'].includes(e.key) || e.ctrlKey || e.altKey || e.metaKey) return; step(e.key == 'ArrowRight' ? 1 : -1); });
  { let bw = 0; new ResizeObserver(() => { const n = innerWidth < 600; if (n !== bw) { bw = n; show(true); } }).observe(big); setInterval(refresh, 5000); }
  if (T) { T.event.listen('notice', x => say(x.payload)); T.event.listen('config', x => { cfg = fill(x.payload); show(); }); }
  try { const d = JSON.parse(localStorage.getItem(DRAFTKEY)); if (d && typeof d == 'object') draft = d; } catch {}
  { let v; try { v = localStorage.getItem(TABKEY); } catch {} goTab(v || 'presets'); }
  document.fonts.ready.then(() => show());
}
(async () => {
  if (T) { const d = await call('load'); cfg = fill(d.config || PRESETS[0]); st = label == 'studio' ? { ...demoState(), shelves: {} } : { shelves: d.shelves, icons: {}, apps: [], pins: cfg.pins || d.pins, stats: {}, media: null }; if (label == 'studio') studio(); else if (label == 'wall') await wallPage(); else if (label == 'shelf') await shelfPage(); else if (label == 'pet') await petPage(); else await part(); }
  else { try { const o = JSON.parse(localStorage.getItem('screens') || localStorage.getItem('facet') || 'null'); cfg = fill({ live: true, ...(o || PRESETS[0]) }); } catch {} studio(); show(); }
})();
}
