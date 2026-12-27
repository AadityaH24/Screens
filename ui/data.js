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
  ['Glass Island', 'island', 'glass'], ['Night City', 'dock', 'cyber'], ['Orbit Nebula', 'orbit', 'nebula'], ['Green Hills', 'dock', 'aero'], ['Pastel Tiles', 'split', 'tiling'],
  ['Loud Rail', 'rail', 'brutal'], ['Quiet Notch', 'notch', 'minimal'], ['Toybox', 'dock', 'clay'], ['Class of 95', 'taskbar', 'retro'], ['Drafting Table', 'rail', 'blueprint'],
  ['Phosphor', 'split', 'tui'], ['Sunset Quest', 'dock', 'pixel'], ['Field Archive', 'orbit', 'archive'], ['Soft Island', 'island', 'neu'], ['Writing Desk', 'dock', 'skeu'],
].map(([name, layout, skin]) => ({ name, layout, skin }));
const DEFAULTS = { ...PRESETS[0], accent: null, size: 1, round: 1, off: false, solid: false, tint: false, h24: true, hideTaskbar: false, wallpaper: false, live: false, scene: null, clock: true, clockSize: 1, autostart: false, pins: null, saved: [] };

const G = {
  start: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" fill="currentColor" stroke="none"/>', folder: '<path d="M3 6h7l2 3h9v10H3z"/>', web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 5-5 13 0 18c5-5 5-13 0-18"/>',
  music: '<path d="M9 18V5l10-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>', chat: '<path d="M3 4h18v12H11l-5 5v-5H3z"/>', code: '<path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/>', game: '<path d="M7 7h10a5 5 0 0 1 4 9c-2 2-4-2-6-2H9c-2 0-4 4-6 2a5 5 0 0 1 4-9zM8 9v4M6 11h4M16 11h.01"/>', photo: '<path d="M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 4"/>',
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>', next: '<path d="M5 5l10 7-10 7zM19 5v14" fill="currentColor"/>', prev: '<path d="M19 5L9 12l10 7zM5 5v14" fill="currentColor"/>',
  vol: '<path d="M4 9h4l5-5v16l-5-5H4zM17 8c2 2 2 6 0 8"/>', brush: '<path d="M4 20c4 0 5-2 5-5l3 3c0 2-3 3-8 2zM10 14L20 3l1 1-9 12"/>', app: '<path d="M4 5h16v14H4zM4 9h16"/>',
};
const glyph = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${G[n] || G.app}</svg>`;
const DEMO_APPS = [['Files', 'folder'], ['Browser', 'web'], ['Music', 'music'], ['Chat', 'chat'], ['Editor', 'code'], ['Games', 'game'], ['Photos', 'photo']];
const demoState = () => ({
  demo: true, icons: {}, pins: DEMO_APPS.map(([name, g]) => ({ name, key: name, target: name, g })),
  apps: [{ hwnd: 1, title: 'Holiday photos', key: 'Files', name: 'Files', focused: true, minimized: false }, { hwnd: 2, title: 'Night Drive', key: 'Music', name: 'Music', focused: false, minimized: false }],
  stats: { cpu: 18, ram: 46, battery: 82, charging: false, volume: 60, muted: false }, media: { title: 'Night Drive', artist: 'Sample Artist', playing: true, art: null },
});
