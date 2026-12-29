// Every style is data. To add a preset, add a line to PRESETS.
const LAYOUTS = {
  dock: ['Dock and bar', 'Icons at the bottom, readouts on top'],
  island: ['Island', 'One floating pill that grows when you point at it'],
  notch: ['Notch', 'An island that hangs from the screen edge'],
  split: ['Split islands', 'Apps, clock and readouts in three pills'],
  rail: ['Side rail', 'Everything in one strip on the left'],
  orbit: ['Orbit', 'Nothing but a clock, until apps circle your pointer'],
  taskbar: ['Taskbar', 'The familiar full-width strip, restyled'],
};
const SKINS = {
  glass: ['Glass', '#ffffff'], minimal: ['Minimal', '#24231f'], tiling: ['Tiling rice', '#a6e3a1'], cyber: ['Cyberpunk', '#ff2a6d'], tui: ['Terminal', '#5dfc7b'],
  neu: ['Soft UI', '#4a78e0'], clay: ['Clay', '#ff8fb1'], brutal: ['Neobrutal', '#23a094'], skeu: ['Skeuomorphic', '#a3322a'], retro: ['Retro OS', '#000080'],
  aero: ['Frutiger Aero', '#1593dd'], pixel: ['Cozy pixel', '#e2575f'], nebula: ['Nebula', '#c77dff'], blueprint: ['Blueprint', '#ffd84d'], archive: ['Archive', '#8c4a35'],
};
const PRESETS = [
  // name, layout, skin, shelf design, where the shelves start, pet
  ['Glass Island', 'island', 'glass', 'tray', 'right', 'jelly'], ['Night City', 'dock', 'cyber', 'covers', 'bottom', 'volt'], ['Orbit Nebula', 'orbit', 'nebula', 'tabs', 'right', 'wisp'], ['Green Hills', 'dock', 'aero', 'plank', 'bottom', 'bubbles'], ['Pastel Tiles', 'split', 'tiling', 'list', 'sides', 'byte'],
  ['Loud Rail', 'rail', 'brutal', 'covers', 'right', 'quack'], ['Quiet Notch', 'notch', 'minimal', 'list', 'right', 'fold'], ['Toybox', 'dock', 'clay', 'tray', 'sides', 'mochi'], ['Class of 95', 'taskbar', 'retro', 'tabs', 'right', 'floppy'], ['Drafting Table', 'rail', 'blueprint', 'list', 'right', 'tock'],
  ['Phosphor', 'split', 'tui', 'list', 'bottom', 'tilde'], ['Sunset Quest', 'dock', 'pixel', 'plank', 'bottom', 'byte'], ['Field Archive', 'orbit', 'archive', 'tabs', 'right', 'fold'], ['Soft Island', 'island', 'neu', 'tray', 'bottom', 'mochi'], ['Writing Desk', 'dock', 'skeu', 'plank', 'right', 'tock'],
].map(([name, layout, skin, shelf, place, pet]) => ({ name, layout, skin, shelf, place, pets: [pet] }));
const SHELVES = {
  tray: ['Tray', 'Icons in a soft panel'], plank: ['Plank', 'Icons standing on a real shelf'], covers: ['Covers', 'Tall cards, with game art when there is some'], list: ['List', 'Names in tidy rows'], tabs: ['Tabs', 'One panel that flips between shelves'],
};
const PLACES = { right: 'Right side', bottom: 'Above the dock', sides: 'Both sides', left: 'Left side' };
const SHELF_NAMES = { games: 'Games', work: 'Work', recent: 'Recent' };
const DEFAULTS = { ...PRESETS[0], accent: null, size: 1, round: 1, off: false, topOn: true, dockOn: true, parts: {}, clockFree: false, kept: null, solid: false, tint: false, h24: true, hideTaskbar: false, wallpaper: false, live: false, scene: null, clock: true, clockSize: 1, shelfOn: true, shelves: { games: true, work: true, recent: true }, spots: {}, lists: {}, petOn: true, petSize: 1, autostart: false, share: false, lastMix: null, pins: null, saved: [] };

// Settings saved by an earlier version have no shelves or pet yet, so take those from the matching preset.
const fill = c => ({ ...DEFAULTS, ...((p => p && { shelf: p.shelf, place: p.place, pets: p.pets })(PRESETS.find(p => p.name == c?.name) || PRESETS.find(p => p.skin == c?.skin))), ...c });

const G = {
  pc: '<path d="M3 4h18v12H3zM8 20h8M12 16v4"/>', doc: '<path d="M6 3h9l4 4v14H6zM9 11h7M9 15h7"/>', sheet: '<path d="M4 4h16v16H4zM4 10h16M4 15h16M10 4v16"/>', mail: '<path d="M3 5h18v14H3zM3 6l9 7 9-7"/>', cal: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>', star: '<path d="M12 3l3 6 6 1-4.500 4.500 1 6.500-5.500-3-5.500 3 1-6.500L3 10l6-1z"/>', rocket: '<path d="M12 2c4 3 5 8 4 13H8C7 10 8 5 12 2zM8 12l-4 4v3l4-2M16 12l4 4v3l-4-2M12 18v4"/>', dice: '<path d="M4 4h16v16H4zM8 8h.01M16 16h.01M12 12h.01M16 8h.01M8 16h.01"/>', bolt: '<path d="M13 2L5 14h6l-1 8 9-13h-6z"/>',
  start: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" fill="currentColor" stroke="none"/>', folder: '<path d="M3 6h7l2 3h9v10H3z"/>', web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 5-5 13 0 18c5-5 5-13 0-18"/>',
  music: '<path d="M9 18V5l10-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>', chat: '<path d="M3 4h18v12H11l-5 5v-5H3z"/>', code: '<path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/>', game: '<path d="M7 7h10a5 5 0 0 1 4 9c-2 2-4-2-6-2H9c-2 0-4 4-6 2a5 5 0 0 1 4-9zM8 9v4M6 11h4M16 11h.01"/>', photo: '<path d="M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 4"/>',
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>', next: '<path d="M5 5l10 7-10 7zM19 5v14" fill="currentColor"/>', prev: '<path d="M19 5L9 12l10 7zM5 5v14" fill="currentColor"/>',
  vol: '<path d="M4 9h4l5-5v16l-5-5H4zM17 8c2 2 2 6 0 8"/>', brush: '<path d="M4 20c4 0 5-2 5-5l3 3c0 2-3 3-8 2zM10 14L20 3l1 1-9 12"/>', app: '<path d="M4 5h16v14H4zM4 9h16"/>',
};
const glyph = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${G[n] || G.app}</svg>`;
const DEMO_APPS = [['Files', 'folder'], ['Browser', 'web'], ['Music', 'music'], ['Chat', 'chat'], ['Editor', 'code'], ['Games', 'game'], ['Photos', 'photo']];
const DEMO_SHELVES = {
  games: [['Star Courier', 'rocket', '#5a3fd0,#ff5d8f'], ['Dice Dungeon', 'dice', '#134e4a,#e9c46a'], ['Neon Drift', 'bolt', '#0b132b,#05d9e8'], ['Pocket Golf', 'star', '#2a9d3a,#d9f27a'], ['Block Party', 'game', '#e2575f,#ffb347']],
  work: [['Documents', 'folder'], ['Report', 'doc'], ['Budget', 'sheet'], ['Mail', 'mail'], ['Calendar', 'cal'], ['Editor', 'code'], ['Chat', 'chat']],
  recent: [['Trip plan.docx', 'doc'], ['Beach.jpg', 'photo'], ['Mix tape.mp3', 'music'], ['Prices.xlsx', 'sheet'], ['Ideas.txt', 'doc'], ['Downloads', 'folder']],
};
const demoShelves = () => Object.fromEntries(Object.entries(DEMO_SHELVES).map(([k, v]) => [k, v.map(([name, g, art]) => ({ name, target: name, g, art }))]));
const demoState = () => ({
  shelves: demoShelves(),   demo: true, icons: {}, pins: DEMO_APPS.map(([name, g]) => ({ name, key: name, target: name, g })),
  apps: [{ hwnd: 1, title: 'Holiday photos', key: 'Files', name: 'Files', focused: true, minimized: false }, { hwnd: 2, title: 'Night Drive', key: 'Music', name: 'Music', focused: false, minimized: false }],
  stats: { cpu: 18, ram: 46, battery: 82, charging: false, volume: 60, muted: false }, media: { title: 'Night Drive', artist: 'Sample Artist', playing: true, art: null },
});
