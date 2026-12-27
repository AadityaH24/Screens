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
const appBtn = (a, st, label) => `<button class="app ${a.wins.length ? 'on' : ''} ${a.wins.some(w => w.focused) ? 'now' : ''}" data-app="${esc(a.key)}" title="${esc(a.wins.length ? a.wins.map(w => w.title).join('\n') : a.name)}" aria-label="${esc(a.name)}"><i>${appIcon(a, st)}</i>${label ? `<span>${esc(a.name)}</span>` : ''}</button>`;
const EQ = [45, 80, 60, 95, 50, 72, 35];
const time = c => { const d = c.at || new Date(), h = d.getHours(); return [c.h24 ? String(h).padStart(2, '0') : String(h % 12 || 12), String(d.getMinutes()).padStart(2, '0')]; };

const SLOTS = {
  apps: s => items(s).map(a => appBtn(a, s)).join(''),
  tabs: s => items(s).map(a => appBtn(a, s, a.wins.length)).join(''),
  ring: s => { const v = items(s).slice(0, 12); return v.map((a, i) => { const t = i / v.length * 2 * Math.PI - Math.PI / 2; return `<span class="sat" style="left:${50 + 38 * Math.cos(t)}%;top:${50 + 38 * Math.sin(t)}%;--d:${i * 22}ms">${appBtn(a, s)}</span>`; }).join(''); },
  clock: (s, c) => time(c).join(':'), stack: (s, c) => time(c).join('<br>'),
  date: () => new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
  title: s => esc((s.apps || []).find(a => a.focused)?.title || 'Desktop'),
  stats: s => `<span title="Processor use">CPU ${s.stats.cpu ?? 0}%</span><span title="Memory use">RAM ${s.stats.ram ?? 0}%</span>` + (s.stats.battery == null ? '' : `<span title="Battery">${s.stats.charging ? 'Chg' : 'Bat'} ${s.stats.battery}%</span>`),
  eq: s => s.media ? EQ.map((h, i) => `<i class="${s.media.playing ? 'go' : ''}" style="--h:${s.media.playing ? h / 100 : .2};--d:${-i * 170}ms"></i>`).join('') : '',
  art: s => s.media?.art ? `<img src="${s.media.art}" alt="">` : glyph('music'),
  track: s => s.media ? `<b>${esc(s.media.title)}</b><span>${esc(s.media.artist)}</span>` : '<b>Nothing playing</b><span>Start some music</span>',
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

function draw(el, part, cfg, st) {
  el.className = `fx ${cfg.skin} l-${cfg.layout} v-${part}${cfg.tint ? ' tint' : ''}`;
  el.style.cssText = `--size:${cfg.size};--k:${cfg.round};${cfg.accent ? `--ac:${cfg.accent};` : ''}`;
  el.innerHTML = part == 'orbit' ? ORBIT : HTML[part][cfg.layout] || '';
  fillIn(el, cfg, st);
}
function fillIn(el, cfg, st) {
  for (const s of el.querySelectorAll('[data-slot]')) { const h = SLOTS[s.dataset.slot](st, cfg); if (s._h !== h) { s._h = h; s.innerHTML = h; } }
  const v = el.querySelector('[data-vol]'); if (v && document.activeElement !== v) v.value = st.stats.volume ?? 0;
}
