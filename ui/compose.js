// A template is made of six parts, and each part can be switched off or taken from another template.
// The settings hold one template (layout, skin, accent and so on). `parts` holds only what differs from it:
//   parts: { top: { layout: 'island', skin: 'glass', accent: null } }
// Everything that draws a part asks COMPOSE.of() for that part's look, so no part needs to know about the others.
const COMPOSE = (() => {
  const PARTS = {
    top: { name: 'Top bar or island', short: 'top bar', shapes: { dock: 'Bar', island: 'Island', notch: 'Notch', split: 'Three pills', orbit: 'Corner clock and app ring' } },
    dock: { name: 'Dock', short: 'dock', shapes: { dock: 'Dock', rail: 'Side rail', taskbar: 'Taskbar' } },
    wall: { name: 'Wallpaper', short: 'wallpaper' }, clock: { name: 'Clock', short: 'clock' }, shelves: { name: 'Shelves', short: 'shelves' }, pets: { name: 'Pets', short: 'pets' },
  };
  // What a saved mix remembers about which parts were on.
  const FLAGS = ['topOn', 'dockOn', 'live', 'wallpaper', 'clock', 'clockFree', 'shelfOn', 'petOn', 'shelves'];
  const pick = (c, ks) => Object.fromEntries(ks.map(k => [k, c[k]]));
  // The template with this part's own choices on top. The clock belongs to the wallpaper unless it has its own.
  const of = (c, p) => ({ ...c, ...(p == 'clock' && c.parts?.wall), ...c.parts?.[p] });
  const scene = (c, p = 'wall') => sceneOf(of(c, p));
  const shape = (c, p) => { const l = of(c, p).layout; return l in PARTS[p].shapes ? l : null; };
  const on = {
    top: c => !c.off && c.topOn !== false && !!shape(c, 'top'), dock: c => !c.off && c.dockOn !== false && !!shape(c, 'dock'),
    wall: c => !!(c.live || c.wallpaper), clock: c => !!(c.clock && (c.live || c.clockFree)),
    shelves: c => c.shelfOn && Object.values(c.shelves).some(Boolean), pets: c => c.petOn && c.pets?.length > 0,
  };
  // The clock is drawn into its own scene when that scene is the wallpaper, and lies loose on the desktop otherwise.
  const inScene = c => !!c.clock && (!c.clockFree || scene(c, 'clock') == scene(c));
  const loose = c => !!(c.clock && c.clockFree && !(c.live && inScene(c)));
  const look = (c, p, v) => ({ parts: { ...c.parts, [p]: { ...c.parts?.[p], ...v } } });

  // Each of these returns the settings to change, and leaves the ones it was given alone.
  function turn(c, p, yes) {
    if (p == 'top' || p == 'dock') {
      const other = p == 'top' ? 'dockOn' : 'topOn';
      // With the bar and dock both hidden, asking for one of them should not bring back the other.
      return { [p + 'On']: yes, ...(yes && c.off && { off: false, [other]: false }), ...(yes && !shape(c, p) && look(c, p, { layout: 'dock' })) };
    }
    if (p == 'wall') return yes ? on.wall(c) ? {} : { live: true } : { live: false, wallpaper: false };
    if (p == 'clock') return { clock: yes, clockFree: yes && (!c.live || !!c.clockFree) };
    if (p == 'shelves') return { shelfOn: yes, ...(yes && !Object.values(c.shelves).some(Boolean) && { shelves: { games: true, work: true, recent: true } }) };
    return { petOn: yes, ...(yes && !c.pets?.length && { pets: ['byte'] }) };
  }
  // Switch every other part off. The part itself goes last, because a clock without a wallpaper has to stand alone.
  function only(c, p) {
    let r = {}; for (const k of [...Object.keys(PARTS).filter(k => k != p), p]) r = { ...r, ...turn({ ...c, ...r }, k, k == p) };
    return r;
  }
  // Use one part of template t and keep everything else.
  function take(c, p, t) {
    const r = turn(c, p, true), n = { ...c, ...r }, { skin, accent = null, layout } = of(t, p);
    if (p == 'top' || p == 'dock') return { ...r, ...look(n, p, { layout, skin, accent }) };
    if (p == 'wall') return { ...r, ...look(n, p, { skin }), scene: t.scene || null };
    if (p == 'clock') return { ...r, ...look(n, p, { scene: scene(t, p) }), clockFree: true };
    if (p == 'shelves') return { ...r, ...look(n, p, { skin, accent }), shelf: t.shelf, place: t.place, spots: c.spots?.clock ? { clock: c.spots.clock } : {} };
    return { ...r, pets: [...t.pets] };
  }
  const has = (t, p) => PARTS[p].shapes ? t[p + 'On'] !== false && !!shape(t, p) : p != 'pets' || t.pets?.length > 0;
  const print = (c, p) => { const o = of(c, p); return JSON.stringify(p == 'wall' ? [scene(c), o.skin] : p == 'clock' ? scene(c, p) : p == 'pets' ? [...(c.pets || [])].sort() : [o.skin, o.accent || null, p == 'shelves' ? [c.shelf, c.place] : o.layout]); };
  // The template that this part looks the same as, if there is one. The one in use comes first.
  const source = (c, p, list) => [...list].sort((a, b) => (b.name == c.name) - (a.name == c.name)).find(t => has(t, p) && print(t, p) == print(c, p));
  // Set something for every part at once, so drop what single parts had chosen for it.
  function whole(c, patch) {
    const parts = {}; for (const [p, v] of Object.entries(c.parts || {})) { const e = Object.entries(v).filter(([k]) => !(k in patch)); if (e.length) parts[p] = Object.fromEntries(e); }
    return { ...patch, parts };
  }

  // Switch to a template. Parts that are off stay off. A saved mix also brings its own set of parts,
  // and the person's own set comes back when they move on.
  function use(c, { show, ...t }) {
    const n = { accent: null, round: 1, scene: null, shelf: 'tray', place: 'right', parts: {}, ...(show ? { ...show, kept: c.kept || pick(c, FLAGS) } : c.kept ? { ...c.kept, kept: null } : {}), ...t };
    // A mix that was never saved is kept as the last mix, so that switching style does not lose it.
    if (!c.name) n.lastMix = keep(c, 'Last mix');
    const r = { ...c, ...n };
    // Someone who shows only a top bar still wants one in a template without it, so keep the shape and change the look.
    for (const [p, o] of [['top', 'dock'], ['dock', 'top']]) if (r[p + 'On'] !== false && r[o + 'On'] === false && !shape(r, p) && shape(c, p)) Object.assign(n, look(r, p, { layout: shape(c, p) }));
    return n;
  }
  // Going back to the last mix. If another unsaved mix is in use, that one takes its place.
  const again = c => { const { name, ...m } = c.lastMix; return { lastMix: null, ...use(c, m), name: '' }; };
  const keep = (c, name) => ({ name, ...pick(c, ['layout', 'skin', 'accent', 'round', 'scene', 'shelf', 'place', 'spots', 'shelves', 'pets', 'parts']), show: pick(c, FLAGS) });
  return { PARTS, FLAGS, of, scene, shape, on: (c, p) => !!on[p](c), inScene, loose, look, turn, only, take, has, source, whole, use, again, keep };
})();
