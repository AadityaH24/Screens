// The bar, dock, island and orbit. Drawn once per style; live values go into data-slot elements.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const btn = (act, label, inner, cls = '') => `<button class="b ${cls}" data-act="${act}" title="${esc(label)}" aria-label="${esc(label)}">${inner}</button>`;
const slot = (n, cls = '', tag = 'span') => `<${tag} data-slot="${n}" class="${cls}"></${tag}>`;

function items(st) {
  const m = new Map(), k = s => s.toLowerCase();
  for (const p of st.pins || []) m.set(k(p.key), { ...p, pinned: true, wins: [] });
  for (const w of st.apps || []) { if (!m.has(k(w.key))) m.set(k(w.key), { name: w.name, key: w.key, target: w.key, wins: [] }); m.get(k(w.key)).wins.push(w); }
  return [...m.values()];
}
const appIcon = (a, st) => { const u = st.icons[a.target] || st.icons[a.key]; return a.g ? glyph(a.g) : u ? `<img src="${u}" alt="" draggable="false"><em style="--m:url(${u})"></em>` : glyph('app'); };
const appBtn = (a, st, label, hush) => `<button class="app ${a.wins.length ? 'on' : ''} ${a.wins.some(w => w.focused) ? 'now' : ''}" data-app="${esc(a.key)}" title="${esc(a.wins.length && !hush ? a.wins.map(w => w.title).join('\n') : a.name)}" aria-label="${esc(a.name)}"><i>${appIcon(a, st)}</i>${label ? `<span>${esc(a.name)}</span>` : ''}</button>`;
const EQ = [45, 80, 60, 95, 50, 72, 35];
const time = c => { const d = c.at || new Date(), h = d.getHours(); return [c.h24 ? String(h).padStart(2, '0') : String(h % 12 || 12), String(d.getMinutes()).padStart(2, '0')]; };

const SLOTS = {
  apps: (s, c) => items(s).map(a => appBtn(a, s, false, c.share)).join(''),
  tabs: (s, c) => items(s).map(a => appBtn(a, s, a.wins.length, c.share)).join(''),
  ring: (s, c) => { const v = items(s).slice(0, 12); return v.map((a, i) => { const t = i / v.length * 2 * Math.PI - Math.PI / 2; return `<span class="sat" style="left:${50 + 38 * Math.cos(t)}%;top:${50 + 38 * Math.sin(t)}%;--d:${i * 22}ms">${appBtn(a, s, false, c.share)}</span>`; }).join(''); },
  clock: (s, c) => time(c).join(':'), stack: (s, c) => time(c).join('<br>'),
  date: () => new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
  // Share mode shows which app is in front, but not what is open in it.
  title: (s, c) => esc((s.apps || []).find(a => a.focused)?.[c.share ? 'name' : 'title'] || 'Desktop'),
  stats: s => `<span title="Processor use">CPU ${s.stats.cpu ?? 0}%</span><span title="Memory use">RAM ${s.stats.ram ?? 0}%</span>` + (s.stats.battery == null ? '' : `<span title="Battery">${s.stats.charging ? 'Chg' : 'Bat'} ${s.stats.battery}%</span>`),
  eq: s => s.media ? EQ.map((h, i) => `<i class="${s.media.playing ? 'go' : ''}" style="--h:${s.media.playing ? h / 100 : .2};--d:${-i * 170}ms"></i>`).join('') : '',
  art: (s, c) => s.media?.art && !c.share ? `<img src="${s.media.art}" alt="">` : glyph('music'),
  track: (s, c) => s.media && c.share ? '<b>Music</b><span>Title hidden</span>' : s.media ? `<b>${esc(s.media.title)}</b><span>${esc(s.media.artist)}</span>` : '<b>Nothing playing</b><span>Start some music</span>',
  pp: s => glyph(s.media?.playing ? 'pause' : 'play'),
};
const start = btn('start', 'Start menu', glyph('start'), 'st'), brush = btn('studio', 'Choose a style', glyph('brush'));
const ctl = `<div class="ctl">${btn('prev', 'Previous track', glyph('prev'))}${btn('play', 'Play or pause', slot('pp'))}${btn('next', 'Next track', glyph('next'))}</div>`;
const island = `<div class="p isl" tabindex="0" aria-label="Island: point at it to open"><div class="mini">${slot('art', 'art')}${slot('clock', 'clk')}${slot('eq', 'eq')}</div>
  <div class="full"><div class="row">${slot('art', 'art big')}<div class="grow">${slot('track', 'trk', 'div')}${ctl}</div><div class="when">${slot('clock', 'clk')}${slot('date')}</div></div>
  <label class="vol">${glyph('vol')}<input type="range" min="0" max="100" data-vol aria-label="Volume"></label><div class="row apps">${start}${slot('apps', 'apps')}${brush}</div>${slot('stats', 'sts', 'div')}</div></div>`;
const HTML = {
  bar: {
    dock: `<div class="p bar">${brush}${slot('title', 'ttl')}${slot('clock', 'clk')}${slot('eq', 'eq')}${slot('stats', 'sts')}</div>`,
    split: `<div class="tri"><div class="p pill">${start}${slot('apps', 'apps')}</div><div class="p pill">${slot('clock', 'clk')}${slot('date')}</div><div class="p pill">${slot('eq', 'eq')}${slot('stats', 'sts')}${brush}</div></div>`,
    island, notch: island,
    orbit: `<div class="p pill">${slot('clock', 'clk')}${btn('orbit', 'Open the app ring', glyph('start'))}${brush}</div>`,
  },
  dock: {
    dock: `<div class="p dk">${start}${slot('apps', 'apps')}</div>`,
    rail: `<div class="p rl">${start}${slot('apps', 'apps')}<div class="grow"></div>${brush}${slot('eq', 'eq')}${slot('stats', 'sts')}${slot('stack', 'clk')}</div>`,
    taskbar: `<div class="p tb">${start}${slot('tabs', 'apps')}<div class="grow"></div>${brush}${slot('stats', 'sts')}${slot('clock', 'clk')}</div>`,
  },
};
const ORBIT = `<div class="orb"><div class="p hub">${slot('clock', 'clk')}${slot('date')}</div>${slot('ring', 'ring', 'div')}</div>`;
// Where each part sits, and whether other windows should stay clear of it.
const ANCHOR = { bar: { dock: 'top-full', split: 'top-full' }, dock: { rail: 'left', taskbar: 'bottom-full', dock: 'bottom' } };

// Draw one window's part of the template: the bar page shows the top part, the dock page the dock.
const partOf = page => page == 'dock' ? 'dock' : 'top';
function draw(el, part, all, st) {
  const p = partOf(part), cfg = COMPOSE.of(all, p), rail = p == 'top' && COMPOSE.on(all, 'dock') && COMPOSE.shape(all, 'dock') == 'rail';
  el.className = `fx ${cfg.skin} l-${cfg.layout} v-${part}${cfg.tint ? ' tint' : ''}${rail ? ' by-rail' : ''}`;
  el.style.cssText = `--size:${cfg.size};--k:${cfg.round};${cfg.accent ? `--ac:${cfg.accent};` : ''}`;
  el.innerHTML = part == 'orbit' ? ORBIT : COMPOSE.on(all, p) ? HTML[part][cfg.layout] : '';
  fillIn(el, cfg, st);
}
function fillIn(el, cfg, st) {
  for (const s of el.querySelectorAll('[data-slot]')) { const h = SLOTS[s.dataset.slot](st, cfg); if (s._h !== h) { s._h = h; s.innerHTML = h; } }
  const v = el.querySelector('[data-vol]'); if (v && document.activeElement !== v) v.value = st.stats.volume ?? 0;
}

// ---------- shelves: Games, Work and Recent, lying on the desktop ----------
const listOf = (k, cfg, st) => (k != 'recent' && cfg.lists?.[k]) || st.shelves?.[k] || [];
const ROOM = { tray: 8, plank: 5, covers: 4, list: 5, tabs: 8 };
let tabNow = 'games';
// Shelves that were opened to show everything on them, until the desktop is drawn afresh.
const wide = new Set(), WIDE = 32;
function shelfItems(k, cfg, st) {
  const all = listOf(k, cfg, st).slice(0, WIDE), room = ROOM[cfg.shelf], more = all.length > room, open = wide.has(k), v = more && !open ? all.slice(0, room - 1) : all;
  if (!v.length) return `<button class="none" data-act="addshelf">${k == 'recent' ? 'Files you open will show up here.' : 'Nothing here yet. Add something.'}</button>`;
  return v.map(a => { const u = st.icons[a.target], full = u?.startsWith?.('art:'), src = full ? u.slice(4) : u; return `<button class="it" data-go="${esc(a.target)}" data-k="${k}" title="${esc(a.name)}"><i class="${full || a.art ? 'art1' : ''}"${a.art ? ` style="background:linear-gradient(160deg,${a.art});color:#fff"` : ''}>${a.g ? glyph(a.g) : src ? `<img src="${src}" alt="" draggable="false">` : glyph('app')}</i><span>${esc(a.name)}</span></button>`; }).join('') + (more ? `<button class="it more" data-more="${k}" aria-expanded="${open}"><i>${open ? '–' : '+' + (all.length - v.length)}</i><span>${open ? 'Less' : 'More'}</span></button>` : '');
}
function drawShelves(el, all, st) {
  const cfg = COMPOSE.of(all, 'shelves');
  el.className = `fx ${cfg.skin} v-shelf s-${cfg.shelf}`; el.style.cssText = `--size:${cfg.size};--k:${cfg.round};${cfg.accent ? `--ac:${cfg.accent};` : ''}`;
  const on = Object.keys(SHELF_NAMES).filter(k => cfg.shelfOn && cfg.shelves[k] && !(cfg.share && k == 'recent')); if (!on.includes(tabNow)) tabNow = on[0];
  const box = (k, head, body) => `<section class="shf ${wide.has(k == 'all' ? tabNow : k) ? 'wide ' : ''}${cfg.shelf == 'plank' || cfg.shelf == 'covers' ? '' : 'p'}" data-sh="${k}">${head}<div class="its">${body}</div></section>`;
  el.innerHTML = !on.length ? '' : cfg.shelf == 'tabs' ? box('all', `<div class="tbs" role="tablist">${on.map(k => `<button role="tab" data-tab="${k}" aria-selected="${k == tabNow}">${SHELF_NAMES[k]}</button>`).join('')}</div>`, shelfItems(tabNow, cfg, st)) : on.map(k => box(k, `<h4><span>${SHELF_NAMES[k]}</span></h4>`, shelfItems(k, cfg, st))).join('');
  arrange(el, cfg);
  if (COMPOSE.loose(all)) looseClock(el, all);
}
// The clock on its own. It lies among the shelves, so it can be dragged like one.
function looseClock(el, cfg) {
  const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
  let s = el.querySelector('.lone'); if (!s) { s = document.createElement('section'); s.className = 'shf lone'; s.dataset.sh = 'clock'; s.setAttribute('role', 'img'); s.append(document.createElement('canvas')); el.prepend(s); }
  LIVE.h24 = cfg.h24; const at = LIVE.loose(s.firstChild, COMPOSE.scene(cfg, 'clock'), W, H, cfg.clockSize), w = s.offsetWidth, h = s.offsetHeight, a = cfg.spots?.clock;
  s.setAttribute('aria-label', time(cfg).join(':')); s.style.left = Math.round(a ? a[0] * (W - w) : at[0] * W - w / 2) + 'px'; s.style.top = Math.round(a ? a[1] * (H - h) : at[1] * H - h / 2) + 'px';
}
// Where each shelf goes: where you left it, or the preset's own arrangement.
function arrange(el, cfg) {
  const W = el.clientWidth, H = el.clientHeight, em = 14 * cfg.size, s = [...el.children], under = COMPOSE.on(cfg, 'dock') && COMPOSE.shape(cfg, 'dock'); if (!s.length || !W) return;
  const g = 1.1 * em, m = 1.8 * em, top = 4.2 * em, base = H - ({ dock: 6.6, taskbar: 4 }[under] || 2) * em, left = under == 'rail' ? 7 * em : m, z = s.map(e => [e.offsetWidth, e.offsetHeight]);
  const col = (v, right) => { const h = v.reduce((a, i) => a + z[i][1] + g, -g); let y = Math.max(top, (top + base - h) / 2); return v.forEach(i => { pos[i] = [right ? W - m - z[i][0] : left, y]; y += z[i][1] + g; }); }, pos = [];
  if (cfg.place == 'bottom') { const w = z.reduce((a, q) => a + q[0] + 1.6 * em, -1.6 * em); let x = Math.max(left, (W - w) / 2); z.forEach((q, i) => { pos[i] = [x, base - q[1]]; x += q[0] + 1.6 * em; }); }
  else if (cfg.place == 'sides' && s.length > 1) { col([0], false); col(s.map((_, i) => i).slice(1), true); } else col(s.map((_, i) => i), cfg.place != 'left');
  const at = s.map((e, i) => { const a = cfg.spots?.[e.dataset.sh], q = a ? [a[0] * (W - z[i][0]), a[1] * (H - z[i][1])] : pos[i]; return [Math.max(0, Math.min(W - z[i][0], q[0])), Math.max(0, Math.min(H - z[i][1], q[1])), !!a]; });
  // Shelves the person placed stay put; one that would lie under them moves to the nearest free place.
  if (at.some(a => a[2])) {
    const set = at.flatMap((a, i) => a[2] ? [[...a, ...z[i]]] : []), hits = (x, y, w, h) => set.some(b => x < b[0] + b[3] && b[0] < x + w && y < b[1] + b[4] && b[1] < y + h);
    at.forEach((a, i) => {
      if (a[2]) return; const [w, h] = z[i];
      if (hits(a[0], a[1], w, h)) {
        const xs = [a[0], ...set.flatMap(b => [b[0] - w - g, b[0] + b[3] + g])], ys = [a[1], ...set.flatMap(b => [b[1] - h - g, b[1] + b[4] + g])];
        const free = xs.flatMap(x => ys.map(y => [x, y])).filter(([x, y]) => x >= 0 && y >= 0 && x + w <= W && y + h <= H && !hits(x, y, w, h)).sort((p, q) => Math.hypot(p[0] - a[0], p[1] - a[1]) - Math.hypot(q[0] - a[0], q[1] - a[1]))[0];
        if (free) [a[0], a[1]] = free;
      }
      set.push([a[0], a[1], false, w, h]);
    });
  }
  s.forEach((e, i) => { e.style.left = Math.round(at[i][0]) + 'px'; e.style.top = Math.round(at[i][1]) + 'px'; });
}
// Drag a shelf by any part of it. It lines up with the screen edges and with the other shelves.
function dragShelves(el, { zoom = () => 1, done, moved = () => {}, size = () => 1 }) {
  let g, block; const lim = (v, a, b) => Math.max(a, Math.min(b, v));
  el.addEventListener('pointerdown', e => { const s = e.target.closest('.shf'); if (!s || e.button) return; block = false; g = { s, id: e.pointerId, x: e.clientX, y: e.clientY, l: s.offsetLeft, t: s.offsetTop }; listen(addEventListener); });
  // A quick flick leaves the shelf before the first move arrives, so follow the pointer everywhere until it is let go.
  const move = e => {
    if (!g || e.pointerId != g.id) return; const z = zoom(), dx = (e.clientX - g.x) / z, dy = (e.clientY - g.y) / z; if (!g.on) { if (Math.hypot(dx, dy) < 5) return; g.on = true; block = true; try { el.setPointerCapture(g.id); } catch {} g.s.classList.add('lift'); }
    const s = g.s, W = el.clientWidth, H = el.clientHeight, w = s.offsetWidth, h = s.offsetHeight, m = 18 * size(), rest = [...el.children].filter(q => q != s), near = (v, list) => list.find(q => Math.abs(q - v) < 9) ?? v;
    s.style.left = Math.round(lim(near(g.l + dx, [m, W - m - w, (W - w) / 2, ...rest.flatMap(q => [q.offsetLeft, q.offsetLeft + q.offsetWidth - w])]), 0, W - w)) + 'px'; s.style.top = Math.round(lim(near(g.t + dy, [m, H - m - h, (H - h) / 2, ...rest.flatMap(q => [q.offsetTop, q.offsetTop + q.offsetHeight + 15])]), 0, H - h)) + 'px'; moved();
  };
  const end = () => { listen(removeEventListener); if (!g) return; const s = g.s, on = g.on; g = null; if (!on) return; s.classList.remove('lift'); setTimeout(() => { block = false; }); const f = (v, r) => r > 0 ? +(v / r).toFixed(4) : 0; done(s.dataset.sh, [f(s.offsetLeft, el.clientWidth - s.offsetWidth), f(s.offsetTop, el.clientHeight - s.offsetHeight)]); };
  const listen = f => { f('pointermove', move); f('pointerup', end); f('pointercancel', end); };
  el.addEventListener('click', e => { if (block) { e.stopPropagation(); e.preventDefault(); block = false; } }, true);
}
