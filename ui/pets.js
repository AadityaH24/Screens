// Desktop pets. Each one is a drawing function: feet at (0, 0), about 90 units tall, facing right.
// The pose p says what it is doing; every pet turns that into its own kind of movement.
//   t seconds, ph walking phase, mv moving 0-1, sl asleep 0-1, hap happy 0-1, dn dancing 0-1, held, eat, sad 0-1,
//   blink, gx/gy where it looks (-1 to 1), tk progress of its trick (0 = none)
const PETS = (() => {
  const { sin, cos, abs, PI, floor, min, max } = Math;
  const el = (c, x, y, a, b, f, r = 0) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y, abs(a), abs(b), r, 0, 7); c.fill(); };
  const pg = (c, f, ...v) => { c.fillStyle = f; c.beginPath(); for (let i = 0; i < v.length; i += 2) c.lineTo(v[i], v[i + 1]); c.closePath(); c.fill(); };
  const ln = (c, col, w, ...v) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(v[0], v[1]); if (v.length == 6) c.quadraticCurveTo(...v.slice(2)); else if (v.length == 8) c.bezierCurveTo(...v.slice(2)); else for (let i = 2; i < v.length; i += 2) c.lineTo(v[i], v[i + 1]); c.stroke(); };
  const rr = (c, x, y, w, h, r, f) => { c.fillStyle = f; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
  const gr = (c, y0, y1, ...s) => { const g = c.createLinearGradient(0, y0, 0, y1); s.forEach((k, i) => g.addColorStop(i / (s.length - 1), k)); return g; };
  const shut = p => p.sl > .5 || p.blink;
  // A pair of eyes that can look, blink, smile and droop.
  const eyes = (c, p, x, y, gap, r, col, shine = '#fff') => { for (const s of [-1, 1]) { const ex = x + s * gap / 2;
    if (p.hap > .4 && !p.sl) ln(c, col, r * .6, ex - r, y + r * .3, ex, y - r * 1.4, ex + r, y + r * .3); else if (shut(p)) ln(c, col, r * .5, ex - r, y, ex, y + r * .9, ex + r, y);
    else { el(c, ex + p.gx * r * .4, y + p.gy * r * .4, r * .85, r * (p.held ? 1.25 : 1.1), col); if (shine) el(c, ex + p.gx * r * .4 + r * .28, y + p.gy * r * .4 - r * .4, r * .3, r * .3, shine); if (p.sad > .5) ln(c, col, r * .4, ex - r * s * 1.1, y - r * 2.2, ex + r * s * .9, y - r * 1.6); } } };
  const mouth = (c, p, x, y, r, col) => { if (p.held) el(c, x, y + r * .4, r * .55, r * .75, col); else if (p.eat) el(c, x, y + r * .2, r * .8, r * (.3 + .6 * abs(sin(p.t * 14))), col); else if (p.sad > .5) ln(c, col, r * .4, x - r, y + r * .6, x, y - r * .4, x + r, y + r * .6); else ln(c, col, r * .4, x - r, y, x, y + r * (1 + p.hap), x + r, y); };
  const lift = (p, off) => p.mv ? max(0, sin(p.ph + off)) : p.dn ? max(0, sin(p.t * 9 + off)) * .8 : 0;

  const L = {
    byte: { name: 'Byte', note: 'A pixel cat. Chases, pounces and curls up to sleep.', trick: 'pounces',
      draw(c, p) { const u = 4, D = '#3a2a4d', O = '#f2a65a', Q = '#ffd9a0', W = '#fff6e6', R = (x, y, w, h, k) => { c.fillStyle = k; c.fillRect(Math.round(x) * u, Math.round(y) * u, w * u, h * u); };
        if (p.sl > .5) { const b = sin(p.t * 1.6) > 0 ? 1 : 0; R(-9, -9 - b, 14, 9 + b, D); R(-11, -6, 20, 6, D); R(-8, -8 - b, 12, 7 + b, O); R(-10, -5, 18, 4, O); [-6, -3, 0].forEach(x => R(x, -8 - b, 1, 3, '#d07a35')); R(0, -10, 11, 9, D); R(0, -12, 3, 3, D); R(8, -12, 3, 3, D); R(1, -11, 1, 2, '#e2575f'); R(9, -11, 1, 2, '#e2575f'); R(1, -9, 9, 7, O); R(4, -5, 5, 3, W); R(6, -5, 1, 1, '#e2575f'); R(2, -6, 2, 1, D); R(7, -6, 2, 1, D); R(-10, -2, 11, 1, Q); R(-1, -3, 3, 2, W); return; }
        const f = p.mv ? floor(p.ph / PI * 2) % 4 : 0, by = p.mv && f % 2 ? -1 : 0, dn = p.dn && sin(p.t * 9) > 0 ? -1 : 0, crouch = p.tk && p.tk < .3 ? 2 : 0, y = by + dn + crouch, w = floor(p.t * (p.mv || p.hap ? 6 : 2)) % 4;
        // tail
        const tl = [[-10, -9], [-11, -11], [-11, -13], [-10 + (w == 1 ? 1 : w == 3 ? -1 : 0), -15]]; tl.forEach(([a, b]) => R(a - 1, b + y, 3, 3, D)); tl.forEach(([a, b], i) => R(a, b + 1 + y, 1, 2, i == 3 ? W : O));
        // legs
        const lg = p.held ? [1, 1, 1, 1] : p.mv ? [[0, -1, -1, 0], [-1, 0, 0, -1], [0, 0, -1, -1], [-1, -1, 0, 0]][f] : [0, 0, 0, 0]; [-7, -4, 1, 4].forEach((x, i) => { R(x - 1, -4 + (lg[i] < 0 ? -1 : 0) + (p.held ? 1 : 0), 4, 4, D); R(x, -4 + (lg[i] < 0 ? -1 : 0) + (p.held ? 1 : 0), 2, 3, i % 2 ? O : '#d98a42'); });
        R(-9, -10 + y, 15, 8 - y, D); R(-8, -9 + y, 13, 6 - y, O); [-6, -3, 0].forEach(x => R(x, -9 + y, 1, 3, '#d07a35')); R(-5, -4, 8, 1, Q);
        // head
        const hy = y - (p.hap > .4 ? 1 : 0) + (p.eat ? 4 + (floor(p.t * 8) % 2) : 0); R(1, -17 + hy, 11, 10, D); R(1, -19 + hy, 3, 3, D); R(9, -19 + hy, 3, 3, D); R(2, -18 + hy, 1, 2, '#e2575f'); R(10, -18 + hy, 1, 2, '#e2575f'); R(2, -16 + hy, 9, 8, O); R(5, -11 + hy, 5, 3, W); R(7, -11 + hy, 1, 1, '#e2575f');
        const ex = p.gx > .4 ? 1 : 0; for (const x of [4, 9]) if (p.hap > .4) { R(x - 1, -13 + hy, 1, 1, D); R(x, -14 + hy, 1, 1, D); R(x + 1, -13 + hy, 1, 1, D); } else if (shut(p)) R(x - 1, -13 + hy, 2, 1, D); else R(x + ex - 1, -14 + hy + (p.sad > .5 ? 1 : 0), p.held ? 2 : 1, 2, D); } },

    jelly: { name: 'Jelly', note: 'A blob of glass. Squashes, stretches and splits in two.', trick: 'splits in two', soft: 1,
      draw(c, p) { const hop = p.mv ? abs(sin(p.ph * .5)) : 0, br = sin(p.t * 2.2) * .03, q = p.mv ? (hop < .25 ? 1 - .22 * (1 - hop * 4) : 1.06) : p.sl ? .62 + br : p.dn ? 1 + .16 * sin(p.t * 9) : p.held ? 1.28 : 1 + br, sp = p.tk ? sin(p.tk * PI) : 0;
        const one = (x, k, face) => { c.save(); c.translate(x, -hop * 16); c.scale(k / Math.sqrt(q), k * q); const g = c.createRadialGradient(-12, -48, 4, 0, -26, 48); g.addColorStop(0, '#ffffffee'); g.addColorStop(.25, '#b9e4ffdd'); g.addColorStop(.62, '#7ea2ffd0'); g.addColorStop(1, '#ff8fc4e6'); c.fillStyle = g; c.beginPath(); c.moveTo(-36, -4); c.bezierCurveTo(-46, -40, -24, -66, 0, -66); c.bezierCurveTo(24, -66, 46, -40, 36, -4); c.bezierCurveTo(28, 3, -28, 3, -36, -4); c.fill(); c.strokeStyle = '#ffffffaa'; c.lineWidth = 2; c.stroke(); el(c, -15, -52, 9, 5, '#ffffffd0', -.5); el(c, 22, -14, 3.5, 5, '#ffffff70'); el(c, -20, -13 - (p.t * 9 % 30), 2.5, 2.5, '#ffffff80'); el(c, 14, -10 - (p.t * 7 % 34), 2, 2, '#ffffff80');
          if (face) { eyes(c, p, 7 + p.gx * 4, -32, 22, 5, '#26306b'); mouth(c, p, 7 + p.gx * 4, -21, 4.5, '#26306b'); el(c, -9, -23, 4, 2.5, '#ff6fa580'); el(c, 24, -23, 4, 2.5, '#ff6fa580'); } c.restore(); };
        if (sp > .02) { one(-34 * sp, 1 - .32 * sp, 1); one(34 * sp, 1 - .32 * sp, 1); } else one(0, 1, 1); } },

    volt: { name: 'Volt', note: 'A hovering drone. Scans, loops and throws sparks.', trick: 'flies a loop', fly: 34,
      draw(c, p) { const N = '#05d9e8', M = '#ff2a6d', by = sin(p.t * 3) * 3 + (p.sl ? 20 : 0); c.save(); c.translate(0, by); c.rotate(p.mv * .16 + (p.dn ? sin(p.t * 9) * .22 : 0)); c.shadowColor = N; c.shadowBlur = 10;
        const fl = p.sl ? .15 : .7 + .3 * sin(p.t * 40); for (const s of [-1, 1]) { pg(c, `rgba(255,42,109,${.75 * fl})`, s * 20 - 5, -10, s * 20 + 5, -10, s * 20, 2 + 12 * fl); }
        c.shadowBlur = 8; rr(c, -30, -52, 60, 38, 12, '#0b0b2a'); c.strokeStyle = N; c.lineWidth = 2.5; c.stroke(); for (const s of [-1, 1]) { rr(c, s * 34 - 5, -42, 10, 20, 4, '#1a1145'); c.strokeStyle = M; c.lineWidth = 2; c.stroke(); rr(c, s * 20 - 7, -15, 14, 6, 2, '#1a1145'); c.stroke(); }
        ln(c, N, 2, 0, -52, sin(p.t * 5) * 3, -64); el(c, sin(p.t * 5) * 3, -67, 4, 4, p.sad > .5 ? '#ffb000' : sin(p.t * 6) > 0 ? M : '#7a1238');
        rr(c, -23, -46, 46, 26, 7, '#02040f'); c.shadowBlur = 6; c.shadowColor = N; const x = p.gx * 6 + 3, k = p.sad > .5 ? '#ffb000' : N;
        if (p.hap > .4) { ln(c, k, 3.5, x - 15, -30, x - 9, -38, x - 3, -30); ln(c, k, 3.5, x + 3, -30, x + 9, -38, x + 15, -30); } else if (shut(p)) { ln(c, k, 3, x - 14, -33, x - 5, -33); ln(c, k, 3, x + 5, -33, x + 14, -33); } else if (p.held) { for (const s of [-9, 9]) { ln(c, M, 3, x + s - 4, -38, x + s + 4, -29); ln(c, M, 3, x + s + 4, -38, x + s - 4, -29); } } else if (p.dn) { [0, 1, 2, 3, 4].forEach(i => { const h = 4 + 14 * abs(sin(p.t * 8 + i * 1.3)); c.fillStyle = i % 2 ? M : N; c.fillRect(-17 + i * 7.5, -24 - h, 4, h); }); } else { rr(c, x - 13, -39 + p.gy * 2, 7, 11, 2, k); rr(c, x + 5, -39 + p.gy * 2, 7, 11, 2, k); }
        if (p.eat) for (let i = 0; i < 4; i++) ln(c, '#fff36b', 2, 14 + sin(p.t * 40 + i * 2) * 8, -12, 20 + cos(p.t * 37 + i) * 14, 2 + i * 2);
        if (!p.mv && !p.sl && !p.hap && !p.dn && !p.held && sin(p.t * .7) > .6) { c.globalAlpha = .28; pg(c, N, 10, -20, 26 + sin(p.t * 3) * 14, 24, 54 + sin(p.t * 3) * 14, 24); c.globalAlpha = 1; } c.restore(); } },

    wisp: { name: 'Wisp', note: 'A shy little ghost. Drifts, waves and vanishes.', trick: 'vanishes and returns', fly: 22,
      draw(c, p) { c.save(); c.globalAlpha = p.tk ? max(.04, abs(1 - 2 * p.tk)) : p.sl ? .75 : .95; c.translate(0, sin(p.t * 1.7) * 5 + (p.sl ? 14 : 0)); c.transform(1, 0, -p.mv * .22 + (p.dn ? sin(p.t * 6) * .2 : 0), 1, 0, 0); c.shadowColor = '#c77dff'; c.shadowBlur = 18; c.fillStyle = gr(c, -74, 4, '#ffffff', '#e4d4ff', '#a98bff'); c.beginPath(); c.moveTo(-28, -4); c.bezierCurveTo(-34, -46, -26, -74, 0, -74); c.bezierCurveTo(26, -74, 34, -46, 28, -4); for (let i = 0; i < 4; i++) { const x = 28 - i * 14; c.quadraticCurveTo(x - 3.500, 8 + sin(p.t * 4 + i * 1.6) * 5, x - 7, -3 + sin(p.t * 4 + i) * 2); c.quadraticCurveTo(x - 10.500, -12, x - 14, -4); } c.fill(); c.shadowBlur = 0;
        const wv = p.hap > .4 || p.dn ? sin(p.t * 11) * .7 - .7 : .4 + sin(p.t * 1.7) * .15; el(c, 32, -32 + (wv < 0 ? -10 : 0), 10, 6, '#e9dcff', wv); el(c, -31, -30, 9, 6, '#cdb6ff', -.6); eyes(c, p, 6 + p.gx * 5, -48, 21, 5.500, '#3a1f6b'); if (p.held || p.dn || p.eat) el(c, 6 + p.gx * 5, -34, 5, 6 + (p.eat ? 3 * sin(p.t * 14) : 0), '#3a1f6b'); else mouth(c, p, 6 + p.gx * 5, -36, 4, '#3a1f6b'); el(c, -11 + p.gx * 5, -39, 5, 3, '#ff9ed280'); el(c, 23 + p.gx * 5, -39, 5, 3, '#ff9ed280');
        c.restore(); for (let i = 0; i < 4; i++) { const a = p.t * .8 + i * 1.6; c.globalAlpha = .5 + .5 * sin(p.t * 3 + i * 2); el(c, cos(a) * 46, -38 + sin(a) * 20, 1.8, 1.8, '#fff'); } c.globalAlpha = 1; } },

    bubbles: { name: 'Bubbles', note: 'A goldfish in a floating bubble. Pops it now and then.', trick: 'pops the bubble', fly: 26,
      draw(c, p) { const by = sin(p.t * 1.5) * 5, pop = p.tk > .12 && p.tk < .7; c.save(); c.translate(0, -38 + by); if (p.held) c.scale(1.08, .94);
        const g = c.createRadialGradient(-10, -14, 4, 0, 0, 40); g.addColorStop(0, '#ffffff55'); g.addColorStop(.7, '#9be4ff40'); g.addColorStop(1, '#2aa6e8a0'); if (!pop) el(c, 0, 0, 38, 38, g);
        c.save(); const a = pop ? p.t * 9 : p.sl ? .25 : p.mv * .1 + sin(p.t * 1.5) * .1; c.rotate(a); if (!p.mv && !p.sl) c.translate(sin(p.t * .9) * 5, 0); const tw = sin(p.t * (p.mv || p.dn ? 14 : 5)) * 6; c.fillStyle = gr(c, -14, 14, '#ffb347', '#ff6a2b'); c.beginPath(); c.moveTo(-10, 0); c.quadraticCurveTo(-24, -16 + tw, -29, -13 + tw); c.quadraticCurveTo(-22, 0, -29, 13 + tw); c.quadraticCurveTo(-24, 16 + tw, -10, 0); c.fill(); pg(c, '#ff8a3a', -4, -9, 4, -19 - tw * .3, 9, -9); el(c, 2, 0, 18, 12.500, gr(c, -13, 13, '#ffc65c', '#ff7a2f')); el(c, 3, 5, 12, 6, '#fff3d880'); for (let i = 0; i < 3; i++) ln(c, '#e85a1c88', 1.300, -6 + i * 5, -5, -3 + i * 5, 0, -6 + i * 5, 5); el(c, 1, 4, 7, 3.500, '#ff8a3a', .5 + sin(p.t * 8) * .3);
        if (p.hap > .4) ln(c, '#33200f', 2, 8, -3, 11, -7, 14, -3); else if (shut(p)) ln(c, '#33200f', 2, 8, -4, 14, -4); else { el(c, 11, -4, 5, 5, '#fff'); el(c, 12 + p.gx * 1.500, -4 + p.gy * 1.500, 2.800, 2.800, '#33200f'); } el(c, 20, 2, 2, p.eat || p.held ? 3 : 1.500, '#b8420e'); c.restore();
        if (pop) for (let i = 0; i < 10; i++) { const r = 34 + p.tk * 40, k = i * .628; el(c, cos(k) * r, sin(k) * r + p.tk * 20, 3 - p.tk * 2, 3 - p.tk * 2, '#8fdcff'); } else { c.strokeStyle = '#ffffffd0'; c.lineWidth = 1.800; c.beginPath(); c.arc(0, 0, 37.500, 0, 7); c.stroke(); c.strokeStyle = '#ff9ee080'; c.beginPath(); c.arc(0, 0, 35, .2, 1.700); c.stroke(); c.strokeStyle = '#9dffd080'; c.beginPath(); c.arc(0, 0, 35, 2.200, 3.600); c.stroke(); el(c, -17, -20, 9, 5, '#ffffffcc', -.7); el(c, 18, 21, 4, 2.500, '#ffffff99', -.7); for (let i = 0; i < 3; i++) el(c, 24 - i * 3, 14 - (p.t * 14 + i * 13) % 38, 1.800, 1.800, '#ffffffb0'); } c.restore(); } },

    mochi: { name: 'Mochi', note: 'A soft clay bear. Waddles, rolls and naps a lot.', trick: 'rolls over', roll: 1,
      draw(c, p) { const A = gr(c, -80, 0, '#fff4e4', '#f6d2b4'), S = '#e9b490', w = p.mv ? sin(p.ph) * .10 : p.dn ? sin(p.t * 9) * .14 : 0, sit = p.sl ? 14 : 0; c.save(); c.rotate(w); if (p.sl) c.translate(0, 4);
        const foot = (x, l) => { el(c, x, -5 - l * 8, 12, 8, S); el(c, x + 1, -6.500 - l * 8, 10.500, 6.500, '#f8dcc4'); }; if (!sit) { foot(-13, lift(p, 0)); foot(15, lift(p, PI)); } el(c, 0, -26 + sit * .7, 28, 24 - sit * .4, S); el(c, -1, -28 + sit * .7, 27, 23 - sit * .4, A); el(c, 5, -23 + sit * .7, 16, 15 - sit * .4, '#fffaf2');
        const ar = p.held ? -1.500 : p.hap > .4 || p.dn ? -1.2 + sin(p.t * 12) * .4 : .5; for (const s of [-1, 1]) el(c, s * 25, -32 + sit * .6 + (ar < 0 ? -8 : 0), 7, 13, s < 0 ? S : '#f9ddc6', s * -ar);
        const hy = sit * 1.300 + (p.eat ? 6 + sin(p.t * 14) * 2 : 0); c.translate(3, hy); for (const s of [-1, 1]) { el(c, s * 20, -75, 9, 9, S); el(c, s * 20, -75.500, 7.500, 7.500, '#f9ddc6'); el(c, s * 20, -74.500, 4.500, 4.500, '#ff9fbe'); } el(c, 0, -57, 28, 23, S); el(c, -.500, -58.500, 27.500, 22, gr(c, -80, -36, '#fffaf0', '#fbe0c8')); el(c, -10, -72, 8, 4, '#ffffffc0', -.4);
        const x = 5 + p.gx * 4; eyes(c, p, x, -59, 24, 4.200, '#4b3a6b'); el(c, x, -51, 8.500, 6, '#fff'); el(c, x, -53.500, 3.800, 2.700, '#4b3a6b'); mouth(c, p, x, -48.500, 3, '#4b3a6b'); el(c, x - 19, -51, 5, 3.300, '#ff8fb18c'); el(c, x + 18, -51, 5, 3.300, '#ff8fb18c'); c.restore(); } },

    quack: { name: 'Quack', note: 'A loud duck made of poster shapes. Struts and shouts.', trick: 'says it out loud',
      draw(c, p) { const K = '#000', st = (f, d, w = 4.500) => { c.fillStyle = f; c.strokeStyle = K; c.lineWidth = w; c.lineJoin = 'miter'; c.beginPath(); d(); c.closePath(); c.fill(); c.stroke(); }, hb = p.mv ? sin(p.ph * 2) * 3 : p.dn ? sin(p.t * 9) * 5 : 0, dn = p.sl ? 11 : 0;
        if (!p.sl) for (const [x, o] of [[-6, 0], [10, PI]]) { const l = lift(p, o) * 11; ln(c, K, 5, x, -20, x + l * .3, -5 - l); st('#ff5a36', () => { c.moveTo(x - 4, -l); c.lineTo(x + 14, -l); c.lineTo(x + 3, -8 - l); }, 3.500); }
        c.save(); c.translate(0, dn); st('#ffc900', () => { c.moveTo(-36, -46); c.lineTo(26, -46); c.arc(-3, -44, 29, 0, PI); c.lineTo(-36, -46); }); const fw = p.hap > .4 || p.dn || p.held ? -abs(sin(p.t * 14)) * 16 : 0; st('#23a094', () => { c.moveTo(-18, -40 + fw * .2); c.lineTo(12, -40 + fw * .2); c.lineTo(-10, -26 + fw); }, 3.500);
        c.translate(hb * .5 + 2, (p.sl ? 9 : 0) + (p.eat ? 12 + sin(p.t * 16) * 5 : 0)); st('#ffc900', () => c.rect(10, -84, 32, 40)); st('#ff90e8', () => c.rect(10, -93, 32, 10), 3.500); const o = p.eat || p.held || (p.tk && sin(p.tk * 30) > 0) ? 9 : 2; st('#ff5a36', () => { c.moveTo(42, -68); c.lineTo(62, -64); c.lineTo(42, -60); }, 3.500); st('#ff5a36', () => { c.moveTo(42, -60 + o * .2); c.lineTo(58, -60 + o); c.lineTo(42, -54 + o * .4); }, 3.500);
        if (p.hap > .4) ln(c, K, 4, 23, -69, 28, -76, 33, -69); else if (shut(p)) ln(c, K, 4, 23, -71, 34, -71); else { st('#fff', () => c.arc(29, -72, 7, 0, 7), 3); el(c, 30 + p.gx * 3, -72 + p.gy * 3, 3, 3, K); } c.restore();
        if (p.tk) { c.save(); c.scale(p.dir || 1, 1); c.font = '900 17px Archivo,sans-serif'; c.textAlign = 'center'; const s = 1 + .08 * sin(p.t * 30); c.translate(-8 * (p.dir || 1), -108); c.scale(s, s); st('#fff', () => c.rect(-44, -15, 88, 26), 4); c.fillStyle = K; c.fillText('QUACK!', 0, 4); c.restore(); } } },

    fold: { name: 'Fold', note: 'A paper fox. Refolds itself into a crane and flutters.', trick: 'refolds into a crane',
      draw(c, p) { const O = '#e8713a', M = '#c9552a', D = '#9c3f22', W = '#fbf4e8', G = '#dccfbd', k = p.tk ? min(1, sin(p.tk * PI) * 1.8) : 0;
        if (k > .5) { const f = sin(p.t * 13) * 20, y = -34 - k * 22; pg(c, G, -10, y, 10, y - 4, 2, y + 16); pg(c, W, -8, y - 2, -34, y - 26 - f, 6, y + 2); pg(c, '#eee2d2', 6, y, 26, y - 30 - f, -4, y + 4); pg(c, W, 6, y + 2, 34, y - 20, 14, y + 10); pg(c, O, 34, y - 20, 47, y - 13, 31, y - 13); pg(c, G, -6, y + 4, -36, y - 8, -8, y + 13); return; }
        const s = 1 - k * 1.600; c.save(); c.scale(max(.1, s), 1);
        if (p.sl > .5) { const b = sin(p.t * 1.500); pg(c, M, -34, 0, -20, -24 - b, 14, -28 - b, 34, 0); pg(c, O, -20, -24 - b, 14, -28 - b, 4, 0, -30, 0); pg(c, O, 10, -6, 20, -26, 40, -10, 30, 0); pg(c, W, 22, -2, 40, -10, 30, 0); pg(c, D, 14, -18, 14, -32, 24, -23); pg(c, M, -34, 0, 6, -9, 26, 0); pg(c, W, 6, -9, 26, 0, 12, 0); ln(c, D, 2, 22, -13, 28, -11); c.restore(); return; }
        const b = p.mv ? abs(sin(p.ph)) * 3 : p.dn ? abs(sin(p.t * 9)) * 6 : 0, y = -b, tw = sin(p.t * (p.hap > .4 ? 12 : 2)) * 7; pg(c, M, -26, -30 + y, -58, -44 + tw + y, -44, -20 + y); pg(c, W, -58, -44 + tw + y, -66, -60 + tw + y, -46, -48 + tw + y);
        [[-22, 0], [-14, PI], [12, PI], [20, 0]].forEach(([x, o], i) => { const l = p.held ? 0 : lift(p, o) * 7, sw = p.mv ? cos(p.ph + o) * 7 : p.held ? sin(p.t * 9 + i) * 5 : 0; pg(c, i % 2 ? O : D, x - 5, -20 + y, x + 6, -20 + y, x + 2 + sw, -l, x - 2 + sw, -l); }); pg(c, O, -30, -34 + y, 24, -40 + y, 20, -14 + y, -26, -14 + y); pg(c, M, -30, -34 + y, 0, -14 + y, -26, -14 + y); pg(c, W, 24, -40 + y, 27, -20 + y, 12, -14 + y);
        c.translate(0, y + (p.eat ? 18 + sin(p.t * 14) * 3 : p.sad > .5 ? 7 : 0)); c.save(); c.translate(20, -50); c.rotate(p.gy * .2 + (p.dn ? sin(p.t * 9) * .2 : 0)); pg(c, O, -14, -14, 14, -14, 34, 8, 4, 14); pg(c, M, -14, -14, 4, 14, -6, 8); pg(c, W, 4, 14, 34, 8, 12, 0); pg(c, D, 34, 8, 28, 4, 28, 9); pg(c, D, -13, -12, -12, -32, -1, -13); pg(c, O, 3, -13, 9, -32, 14, -12); pg(c, W, 5, -14, 9, -26, 11, -13); if (p.hap > .4) ln(c, '#2c1810', 2.200, 9, -1, 12, -6, 16, -1); else if (shut(p)) ln(c, '#2c1810', 2.200, 9, -3, 15, -2); else pg(c, '#2c1810', 10, -6, 16, -2, 10, 0); c.restore(); c.restore(); } },

    tock: { name: 'Tock', note: 'A tin wind-up mouse. Runs down, then winds itself up again.', trick: 'winds up and spins',
      draw(c, p) { const V = gr(c, -46, 0, '#f3dfa6', '#b9862f', '#7a5416'), D = '#4a3210', sh = p.mv || p.tk ? sin(p.t * 50) * .8 : 0; c.save(); c.translate(0, sh); const tl = sin(p.t * (p.mv ? 12 : 3)) * 10; ln(c, D, 3, -38, -14, -56, -10 + tl, -62, -30 - tl, -72, -24 + tl);
        c.save(); c.translate(-10, -46); const a = p.sl ? .3 : p.t * (p.tk ? 26 : p.mv || p.dn ? 9 : 1.200), kx = cos(a); ln(c, '#8d8d95', 4, 0, 6, 0, -8); for (const s of [-1, 1]) { c.strokeStyle = '#c9ccd6'; c.lineWidth = 4; c.beginPath(); c.ellipse(s * 8 * kx, -14, max(1, abs(8 * kx)), 7, 0, 0, 7); c.stroke(); } c.restore();
        c.fillStyle = V; c.strokeStyle = D; c.lineWidth = 2; c.beginPath(); c.moveTo(-40, -7); c.bezierCurveTo(-46, -46, 10, -56, 28, -34); c.quadraticCurveTo(40, -24, 47, -12); c.quadraticCurveTo(44, -6, 34, -6); c.closePath(); c.fill(); c.stroke(); el(c, -14, -36, 15, 5, '#fff8dcaa', -.2); ln(c, D + '99', 1.500, 4, -46, -2, -26, 4, -6); for (const [x, y] of [[-32, -14], [-4, -12], [-2, -40]]) el(c, x, y, 2, 2, D);
        c.save(); c.translate(-20, -20); c.strokeStyle = '#6b4a12'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 9, 0, 7); c.stroke(); for (let i = 0; i < 8; i++) { const q = i * PI / 4 + p.t * (p.mv ? 6 : .6); ln(c, '#6b4a12', 2.500, cos(q) * 9, sin(q) * 9, cos(q) * 12, sin(q) * 12); } c.restore();
        el(c, 14, -45, 12, 13, D); el(c, 14, -45, 10, 11, '#d9a94a'); el(c, 15, -44, 6, 7, '#f7b3a3'); if (p.hap > .4) ln(c, '#1c1206', 2.800, 25, -26, 29, -32, 33, -26); else if (shut(p)) ln(c, '#1c1206', 2.500, 25, -28, 32, -27); else { el(c, 29, -27, 4.500, 5, '#1c1206'); el(c, 30 + p.gx, -29, 1.600, 1.600, '#fff'); } el(c, 47, -13, 4, 3.500, '#d44a3a'); for (const s of [-1, 0, 1]) ln(c, D, 1.200, 42, -12, 56, -13 + s * 6 + (p.eat ? sin(p.t * 20) * 3 : 0));
        c.restore(); for (const x of [-22, 20]) { c.save(); c.translate(x, -7 + (p.held ? 3 : 0)); c.rotate(p.held ? p.t * 14 : p.ph * 1.600); el(c, 0, 0, 8, 8, D); el(c, 0, 0, 5.500, 5.500, '#c9ccd6'); ln(c, D, 1.500, -5, 0, 5, 0); ln(c, D, 1.500, 0, -5, 0, 5); c.restore(); } } },

    tilde: { name: 'Tilde', note: 'Lives in the terminal. Made entirely of typed characters.', trick: 'flips a table',
      draw(c, p) { c.save(); c.scale(p.dir || 1, 1); const G = '#5dfc7b', f = floor(p.t * 4) % 2, w = floor(p.ph / PI * 2) % 2; const b = p.dn ? (f ? -5 : 0) : 0; c.font = '700 19px JetBrains,monospace'; c.textAlign = 'center'; c.fillStyle = G; c.shadowColor = '#0a3d16'; c.shadowBlur = 0; c.lineJoin = 'round';
        const e = p.sl ? '-.-' : p.hap > .4 ? '^o^' : p.held ? 'O_O' : p.sad > .5 ? 'T_T' : p.eat ? (f ? '>o<' : '>~<') : p.blink ? '-_-' : p.gx > .5 ? ' o.o' : 'o.o'; let v = p.sl ? ['', '    /\\_/\\ ', `~~( ${e} )`] : [' /\\_/\\ ', `( ${e} )`, p.hap > .4 || p.dn ? (f ? '\\(   )/' : '/(   )\\') : ' (   ) ', p.held ? '  | |  ' : p.mv ? (w ? ' /   \\ ' : '  | |  ') : '  " "  ']; if (p.tk) { const q = p.tk; v = q < .35 ? ['', ' /\\_/\\ ', '( o_o )┬─┬', '  " "      '] : [' /\\_/\\ ', '(╯°□°)╯', ' (   )  ', '  " "  ']; if (q >= .35) { c.save(); c.translate(44 + (q - .35) * 46, -46 - sin((q - .35) * 4.500) * 34); c.rotate((q - .35) * 11); c.strokeStyle = '#031a08'; c.lineWidth = 6; c.strokeText('┻━┻', 0, 6); c.fillText('┻━┻', 0, 6); c.restore(); } }
        c.strokeStyle = '#031a08'; c.lineWidth = 7; v.forEach((s, i) => { const y = -4 - (v.length - 1 - i) * 18 + b; c.strokeText(s, 0, y); }); v.forEach((s, i) => c.fillText(s, 0, -4 - (v.length - 1 - i) * 18 + b)); if (f && !p.mv && !p.tk) { c.fillStyle = G; c.fillRect(46, -18, 9, 17); } c.restore(); } },

    floppy: { name: 'Floppy', note: 'A 1.44 MB friend with little legs. Saves things. Crashes sometimes.', trick: 'crashes and restarts',
      draw(c, p) { const T = '#1f6fb5', bl = p.tk > .15 && p.tk < .8, hb = p.mv ? abs(sin(p.ph)) * 4 : p.dn ? abs(sin(p.t * 9)) * 8 : 0, sit = p.sl ? 13 : 0; if (!p.sl) for (const [x, o] of [[-13, 0], [13, PI]]) { const l = p.held ? sin(p.t * 12 + o) * 5 : lift(p, o) * 9; ln(c, '#111', 4, x, -20, x + (p.mv ? cos(p.ph + o) * 5 : 0), -4 - max(0, l)); rr(c, x - 5 + (p.mv ? cos(p.ph + o) * 5 : 0), -6 - max(0, l), 15, 6, 2, '#111'); }
        const ar = p.hap > .4 || p.dn || p.held ? -18 + sin(p.t * 13) * 7 : 8; for (const s of [-1, 1]) { ln(c, '#111', 4, s * 32, -44 - hb + sit, s * 46, -40 + ar - hb + sit); el(c, s * 46, -40 + ar - hb + sit, 5, 5, '#fff'); c.strokeStyle = '#111'; c.lineWidth = 2; c.stroke(); }
        c.save(); c.translate(0, -hb + sit); c.rotate(p.mv ? sin(p.ph) * .06 : 0); pg(c, '#0d3c66', -33, -83, 26, -83, 36, -73, 36, -14, -33, -14); pg(c, bl ? '#0000aa' : T, -34, -85, 24, -85, 34, -75, 34, -16, -34, -16); c.fillStyle = '#ffffff30'; c.fillRect(-34, -85, 3, 69); c.fillRect(-34, -85, 58, 3); c.fillStyle = '#c0c0c0'; c.fillRect(-16, -85, 34, 21); c.fillStyle = '#808080'; c.fillRect(-16, -66, 34, 2); c.fillStyle = bl ? '#0000aa' : T; const sl = p.eat ? sin(p.t * 14) * 5 : 0; c.fillRect(5 + sl, -82, 8, 15); c.fillStyle = '#fff'; c.fillRect(-26, -57, 52, 37); c.fillStyle = '#e2575f'; c.fillRect(-26, -57, 52, 5);
        if (bl) { c.fillStyle = '#0000aa'; c.fillRect(-26, -57, 52, 37); c.save(); c.scale(p.dir || 1, 1); c.fillStyle = '#fff'; c.font = '600 22px Pixelify,monospace'; c.textAlign = 'center'; c.fillText(':(', 0, -38); c.fillRect(-20, -29, 40 * min(1, (p.tk - .15) / .6), 4); c.restore(); } else { eyes(c, p, 4 + p.gx * 4, -40, 21, 4.500, '#111'); mouth(c, p, 4 + p.gx * 4, -30, 4, '#111'); } c.restore(); } },
  };

  // ---------- how they behave ----------
  const BOX = 200, FEET = 176, G = 1900, REST = 1 / 12;
  const rnd = (a, b) => a + Math.random() * (b - a), pick = v => v[Math.random() * v.length | 0];
  class Sprite {
    constructor(world, w, h, foot) { Object.assign(this, { world, x: 0, y: 0, vx: 0, vy: 0, w, h, foot }); this.el = document.createElement('div'); this.el.className = 'pet'; this.cv = document.createElement('canvas'); this.el.append(this.cv, document.createElement('i')); this.c = this.cv.getContext('2d'); }
    fit() { const k = this.world.scale, d = (this.world.dpr || devicePixelRatio) * k; if (this.k != d) { this.k = d; this.cv.width = this.w * d; this.cv.height = this.h * d; this.cv.style.width = this.w * k + 'px'; this.cv.style.height = this.h * k + 'px'; const b = this.box, h = this.el.lastChild.style; h.left = b[0] - this.x + this.w / 2 * k + 'px'; h.top = b[1] - this.y + this.foot * k + 'px'; h.width = b[2] + 'px'; h.height = b[3] + 'px'; } }
    put() { const k = this.world.scale; this.el.style.transform = `translate3d(${(this.x - this.w / 2 * k).toFixed(1)}px,${(this.y - this.foot * k).toFixed(1)}px,0)`; }
  }
  class Pet extends Sprite {
    constructor(world, id) { super(world, BOX, BOX, FEET); this.id = id; this.d = L[id]; this.dir = 1; this.t = rnd(0, 9); this.ph = 0; this.p = { gx: 0, gy: 0, sl: 0, hap: 0, mv: 0, sad: 0 }; this.bits = []; this.go('idle', rnd(.5, 2)); this.el.dataset.pet = id; }
    go(s, d = 2, o = {}) { this.s = s; this.left = d; this.dur = d; Object.assign(this, o); }
    emit(ch, n = 1, col) { for (let i = 0; i < n; i++) this.bits.push({ ch, col, x: rnd(-22, 22), y: -80 - rnd(0, 14), vx: rnd(-12, 12), vy: rnd(-46, -26), a: 1 }); }
    // Standing or sleeping with nothing else going on: a few pictures a second are enough.
    get calm() { return this.s == 'sleep' || this.s == 'idle' && !this.bits.length && !this.p.mv && this.p.hap < .02 && this.sq < .01 && this.look < .02; }
    get up() { return this.d.fly && !this.p.sl ? this.d.fly * this.world.scale : 0; }
    // What the pet can stand on at x.
    floor(x = this.x) { let f = this.world.h; for (const r of this.world.ground) if (x > r[0] - 6 && x < r[0] + r[2] + 6) f = min(f, r[1]); return f; }
    think() {
      const w = this.world, r = Math.random(); if (w.music && r < .55) return this.go('dance', rnd(3, 7)); if (w.idle) return this.go('sleep', rnd(20, 40)); if (w.tired) return r < .6 ? this.go('idle', rnd(3, 6)) : r < .8 ? this.go('sleep', rnd(10, 20)) : this.stroll(40);
      if (r < .46) this.stroll(rnd(80, 420)); else if (r < .74) this.go('idle', rnd(1.5, 5)); else if (r < .86) this.go('trick', 1.7); else if (r < .94) this.go('sleep', rnd(8, 18)); else this.go('happy', 1.2);
    }
    stroll(d) { const m = 60 * this.world.scale; let x = this.x + pick([-1, 1]) * d; if (x < m || x > this.world.w - m) x = this.x - (x - this.x); this.go('walk', 14, { to: max(m, min(this.world.w - m, x)) }); }
    pet() { if (this.s == 'fall') return; this.pokes = (this.pokes || 0) + 1; clearTimeout(this.pk); this.pk = setTimeout(() => this.pokes = 0, 1800); if (this.pokes >= 4) { this.pokes = 0; this.go('trick', 1.7); } else this.go('happy', 1.4); this.emit('heart', 3); }
    trick() { this.go('trick', 1.7); }
    nap() { this.s == 'sleep' ? this.go('happy', 1) : this.go('sleep', 60); }
    step(dt) {
      const w = this.world, p = this.p, k = w.scale; this.t += dt; this.left -= dt; const spd = (this.s == 'chase' ? 210 : w.tired ? 34 : 74) * k;
      if (this.s == 'held') { this.dir = this.vx > 60 ? 1 : this.vx < -60 ? -1 : this.dir; }
      else if (this.s == 'fall') {
        this.vy += G * k * dt; this.x += this.vx * dt; this.y += this.vy * dt; const m = 40 * k; if (this.x < m || this.x > w.w - m) { this.x = max(m, min(w.w - m, this.x)); this.vx *= -.55; } if (this.y < 60 * k) { this.y = 60 * k; this.vy = abs(this.vy) * .3; }
        const f = this.floor() - this.up; if (this.y >= f && this.vy > 0) { this.y = f; const hard = this.vy > 1000 * k; if (this.vy > 300 * k && !this.d.fly) { this.vy *= -.38; this.vx *= .6; this.sq = .3; } else { this.vx = this.vy = 0; if (this.hurt || hard) { this.hurt = 0; this.go('dizzy', 1.8); this.emit('star', 4); } else this.go(this.after || 'idle', 1.2); this.after = 0; this.sq = .25; } if (hard) this.hurt = 1; }
        if (this.d.fly && this.y > f - 300 * k) this.vy *= .93;
      } else {
        const toy = w.treat || w.ball; if (toy && !w.tired && this.s != 'eat' && this.s != 'happy' && this.s != 'dizzy' && this.s != 'trick') { if (abs(toy.x - this.x) > 34 * k) { if (this.s != 'chase') this.go('chase', 9); this.to = toy.x; }
          else if (toy == w.treat) { if (toy.rest) { w.eat(toy); this.go('eat', 2.2, { after: 0 }); } } else if (!toy.held && toy.y > this.y - 70 * k) { w.kick(toy, this); this.go('happy', .7); } }
        else if (this.s == 'chase' && !toy) this.go('idle', 1);
        if ((this.s == 'walk' || this.s == 'chase') && this.to != null) { const d = this.to - this.x, sp = min(abs(d), spd * dt); if (abs(d) < 3) this.left = 0; else { this.dir = d < 0 ? -1 : 1; this.x += this.dir * sp; this.ph += dt * (this.s == 'chase' ? 17 : w.tired ? 5 : 9.500); } }
        const f = this.floor() - this.up, off = f - this.y; if (this.d.fly) this.y += off * min(1, dt * 4); else if (off > 4) { this.vx = this.dir * spd * .8; this.vy = -60 * k; this.after = this.s == 'chase' ? 'chase' : 'idle'; this.go('fall', 9); } else if (off < -4) { this.vy = -Math.sqrt(2 * G * k * (-off + 26 * k)); this.vx = this.dir * 130 * k; this.after = this.s == 'chase' ? 'chase' : 'idle'; this.go('fall', 9); } else this.y = f;
        if (this.left <= 0) { if (this.s == 'eat') { this.go('happy', 1.4); this.emit('heart', 4); } else if (this.s == 'sleep' && w.idle) this.left = 10; else this.think(); }
        if (this.s == 'sleep' && this.t % 1.500 < dt) this.emit('z'); if (this.s == 'dance' && this.t % .9 < dt) this.emit('note'); if (w.tired && this.t % 5 < dt) this.emit('low');
      }
      const s = this.s, ease = (n, v, r = 9) => p[n] += (v - p[n]) * min(1, dt * r); p.t = this.t; p.ph = this.ph; p.dir = this.dir; ease('mv', s == 'walk' || s == 'chase' ? 1 : 0, 14); if (p.mv < .05) p.mv = 0; ease('hap', s == 'happy' ? 1 : 0); p.sl = s == 'sleep' ? 1 : 0; p.dn = s == 'dance' ? 1 : 0; p.held = s == 'held' || s == 'fall'; p.eat = s == 'eat'; ease('sad', w.tired || s == 'dizzy' ? 1 : 0); p.tk = s == 'trick' ? max(.001, 1 - this.left / this.dur) : 0; p.blink = this.t % 3.700 < .13;
      let gx = .35, gy = 0; if (w.gaze) { const dx = w.gaze[0] - this.x, dy = w.gaze[1] - (this.y - 50 * k), r = Math.hypot(dx, dy) || 1; if (r < 420 * k) { gx = dx / r * this.dir; gy = dy / r; if (s == 'idle' && gx < -.5) this.dir *= -1; } } ease('gx', gx, 7); ease('gy', gy, 7); this.look = max(abs(gx - p.gx), abs(gy - p.gy));
      this.sq = (this.sq || 0) * (1 - min(1, dt * 9)); this.bits = this.bits.filter(b => (b.a -= dt * .7) > 0); for (const b of this.bits) { b.x += b.vx * dt; b.y += b.vy * dt; }
      this.draw(); this.put();
    }
    draw() {
      const c = this.c, k = this.k, p = this.p; this.fit(); c.setTransform(this.k, 0, 0, this.k, 0, 0); c.clearRect(0, 0, BOX, BOX); c.translate(BOX / 2, FEET);
      if (!p.held && !this.noshadow) { c.globalAlpha = .22; el(c, 0, this.up / this.world.scale + 1, 30, 4.500, '#000'); c.globalAlpha = 1; }
      c.save(); let r = 0; const s = this.s, id = this.id; if (s == 'held') r = max(-.6, min(.6, this.vx * .0005)) + sin(this.t * 7) * .08; else if (s == 'fall') r = max(-.7, min(.7, this.vx * .0006)); else if (s == 'dizzy') r = sin(this.t * 11) * .13;
      let y = 0; if (p.tk) { const q = p.tk, a = sin(q * PI); if (id == 'byte') y = -a * 52 * (q > .3 ? 1 : 0); if (id == 'mochi') r = q * PI * 2; if (id == 'volt') { r = -q * PI * 2; y = -a * 26; } if (id == 'tock') r = 0; } if (s == 'happy' && !this.d.fly) y = -abs(sin(this.t * 9)) * 12;
      c.translate(0, y); c.scale(this.dir, 1); if (r) { const m = s == 'held' ? -80 : -40; c.translate(0, m); c.rotate(r * this.dir); c.translate(0, -m); } c.scale(1 + this.sq * .7, 1 - this.sq); if (id == 'tock' && p.tk) c.scale(cos(p.tk * PI * 6), 1); this.d.draw(c, p); c.restore();
      for (const b of this.bits) { c.globalAlpha = min(1, b.a * 1.500); c.save(); c.translate(b.x, b.y); bit(c, b.ch, this.t); c.restore(); } c.globalAlpha = 1;
    }
    get box() { const k = this.world.scale; return [this.x - 42 * k, this.y - (this.s == 'sleep' ? 62 : 94) * k, 84 * k, (this.s == 'sleep' ? 62 : 94) * k]; }
  }
  const out = (c, s, f, z) => { c.font = `800 ${z}px Nunito,sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round'; c.strokeStyle = '#1b1430cc'; c.lineWidth = 4; c.strokeText(s, 0, 0); c.fillStyle = f; c.fillText(s, 0, 0); };
  function bit(c, k, t) {
    if (k == 'heart') { c.fillStyle = '#ff4d79'; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 6); c.bezierCurveTo(-13, -4, -6, -12, 0, -5); c.bezierCurveTo(6, -12, 13, -4, 0, 6); c.stroke(); c.fill(); } else if (k == 'z') out(c, 'z', '#fff', 17); else if (k == 'note') { ln(c, '#1b1430', 5, 3, 3, 3, -11, 9, -8); el(c, 0, 4, 5.500, 4.500, '#1b1430'); ln(c, '#ffd43b', 2.500, 3, 3, 3, -11, 9, -8); el(c, 0, 4, 4, 3, '#ffd43b'); }
    else if (k == 'star') { c.rotate(t * 4); c.fillStyle = '#ffd43b'; c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 3 : 7; c.lineTo(cos(i * PI / 5) * r, sin(i * PI / 5) * r); } c.fill(); } else { rr(c, -11, -6, 20, 12, 2, '#1b1430'); c.fillStyle = '#1b1430'; c.fillRect(9, -3, 3, 6); c.fillStyle = '#ff5a36'; c.fillRect(-8, -3, 5, 6); }
  }
  class Ball extends Sprite {
    constructor(world, kind) { super(world, 44, 44, 38); this.kind = kind; this.el.dataset.toy = kind; this.age = 0; this.a = 0; }
    step(dt) {
      const w = this.world, k = w.scale; this.age += dt; const q = 18 * k; if (!this.held) { this.vy += G * k * dt; this.x += this.vx * dt; this.y += this.vy * dt; if (this.x < q || this.x > w.w - q) { this.x = max(q, min(w.w - q, this.x)); this.vx *= -.75; } if (this.y < 40 * k) { this.y = 40 * k; this.vy = abs(this.vy) * .5; } let f = w.h; for (const r of w.ground) if (this.x > r[0] && this.x < r[0] + r[2] && this.y - this.vy * dt <= r[1] + 12) f = min(f, r[1]); this.rest = false; if (this.y >= f) { this.y = f; if (abs(this.vy) > 130 * k) this.vy *= this.kind == 'ball' ? -.68 : -.25; else { this.vy = 0; this.rest = true; } this.vx *= 1 - min(1, dt * (this.kind == 'ball' ? 1.1 : 7)); } this.a += this.vx * dt / (15 * k); }
      this.fit(); const c = this.c; c.setTransform(this.k, 0, 0, this.k, 0, 0); c.clearRect(0, 0, 44, 44); c.translate(22, 23);
      if (this.kind == 'ball') { c.save(); c.rotate(this.a); el(c, 0, 0, 15, 15, '#ff5a36'); c.save(); c.beginPath(); c.arc(0, 0, 15, 0, 7); c.clip(); c.fillStyle = '#fff'; c.fillRect(-16, -4, 32, 8); el(c, 0, 0, 5, 5, '#ffd43b'); c.restore(); c.strokeStyle = '#1b1430'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 14.500, 0, 7); c.stroke(); c.restore(); el(c, -5, -7, 4, 2.500, '#ffffffaa', -.6); }
      else { el(c, 0, 3, 13, 12, '#1b1430'); el(c, 0, 3, 11.500, 10.500, '#d99a55'); for (const [x, y] of [[-4, 0], [4, -1], [0, 6], [6, 6], [-7, 6]]) el(c, x, y, 1.900, 1.900, '#5b2f16'); } this.put();
    }
    get box() { const r = 20 * this.world.scale; return [this.x - r, this.y - 2 * r, 2 * r, 2 * r]; }
  }
  // The place where pets live. `host` is an element that covers it; `zoom` is how much that element is scaled.
  class World {
    constructor(host, o = {}) { Object.assign(this, { host, w: 800, h: 600, scale: 1, zoom: () => 1, ground: [], pets: [], music: false, tired: false, idle: false, gaze: null, onhits: null, menu: null }, o); this.wire(); }
    get things() { return [...this.pets, ...[this.ball, this.treat].filter(Boolean)]; }
    set(ids) { ids = ids.filter(i => L[i]); this.pets = this.pets.filter(p => ids.includes(p.id) || p.el.remove()); ids.forEach((id, i) => { if (this.pets.some(p => p.id == id)) return; const p = new Pet(this, id); p.x = this.w * (.24 + .19 * i + rnd(-.03, .03)); p.y = this.h - 190 * this.scale; p.vy = 0; p.go('fall', 9, { after: 'happy' }); this.pets.push(p); this.host.append(p.el); }); this.hits(1); }
    size(w, h) { if (w == this.w && h == this.h) return; const k = w / this.w; for (const p of this.things) { p.x *= k; if (p.y > h) p.y = h; } this.w = w; this.h = h; }
    toy(kind, x) { if (kind == 'ball' && this.ball) this.ball.el.remove(); if (kind == 'treat' && this.treat) this.treat.el.remove(); const b = this[kind] = new Ball(this, kind); b.x = x ?? this.w * rnd(.2, .8); b.y = this.h * .3; b.vx = kind == 'ball' ? pick([-1, 1]) * rnd(150, 420) : 0; this.host.append(b.el); for (const p of this.pets) if (p.s == 'sleep') p.go('idle', .4); }
    clear(k) { this[k]?.el.remove(); this[k] = null; this.hits(1); }
    eat() { this.clear('treat'); }
    kick(b, p) { b.vy = -rnd(500, 900) * this.scale; b.vx = (b.x >= p.x ? 1 : -1) * rnd(160, 520) * this.scale; if (b.age > 45) this.clear('ball'); }
    step(dt) {
      for (const p of this.things) { p.due = (p.due || 0) + dt; if (p.calm && p.due < REST - .01) continue; const d = min(p.due, p.calm ? .125 : .06); p.due = 0; p.step(d); }
      if (this.ball && this.ball.age > 90 && !this.ball.held) this.clear('ball');
      // Two pets that meet say hello.
      for (let i = 0; i < this.pets.length; i++) for (let j = i + 1; j < this.pets.length; j++) { const a = this.pets[i], b = this.pets[j]; if (abs(a.x - b.x) < 74 * this.scale && [a, b].every(p => ['idle', 'walk'].includes(p.s)) && !(a.met > a.t)) { a.met = a.t + 40; const d = b.x > a.x ? 1 : -1; a.dir = d; b.dir = -d; for (const p of [a, b]) { p.go('happy', 1.300); p.emit('heart', 1); } } }
      this.hits();
    }
    hits(force) { if (!this.onhits) return; const n = performance.now(); if (!force && n - (this.sent || 0) < 100) return; const v = this.things.map(p => p.box.map(Math.round)), k = JSON.stringify(v); if (k != this.last) { this.last = k; this.sent = n; this.onhits(v); } }
    // `step` also slows down each pet that rests while another one moves.
    get fps() { return this.things.some(p => p.held || p.s == 'held' || p.s == 'fall' || p instanceof Ball) ? 60 : this.pets.every(p => p.calm) ? 1 / REST : 30; }
    play(on) { if (on == !!this.raf) return; cancelAnimationFrame(this.raf); this.raf = 0; if (!on) return; let last = performance.now(); const tick = t => { this.raf = requestAnimationFrame(tick); const d = t - last; if (d < 1000 / this.fps - 4) return; last = t; if (this.pets.length || this.ball || this.treat) this.step(min(d, 125) / 1000); }; this.raf = requestAnimationFrame(tick); }
    wire() {
      const at = e => { const r = this.host.getBoundingClientRect(), z = this.zoom(); return [(e.clientX - r.x) / z, (e.clientY - r.y) / z]; }, find = ([x, y]) => this.things.reverse().find(p => { const b = p.box; return x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]; }); let g = null;
      this.down = e => { const q = at(e), o = find(q); if (!o || e.button) return false; g = { o, q, off: [o.x - q[0], o.y - q[1]], moved: false, trail: [[...q, e.timeStamp]] }; try { this.host.setPointerCapture(e.pointerId); } catch {} return true; };
      this.move = e => { const q = at(e); if (!g) { this.gaze = q; return; } this.gaze = null; if (!g.moved && Math.hypot(q[0] - g.q[0], q[1] - g.q[1]) < 5) return; if (!g.moved) { g.moved = true; if (g.o instanceof Pet) g.o.go('held', 999); else { g.o.held = true; g.o.rest = false; } } g.trail.push([...q, e.timeStamp]); while (g.trail.length > 2 && e.timeStamp - g.trail[0][2] > 90) g.trail.shift(); const a = g.trail[0], dt = max(.016, (e.timeStamp - a[2]) / 1000); g.o.vx = (q[0] - a[0]) / dt; g.o.vy = (q[1] - a[1]) / dt; g.o.x = q[0] + g.off[0]; g.o.y = q[1] + g.off[1]; };
      this.up = e => { if (!g) return; const o = g.o; if (!g.moved) { if (o instanceof Pet) o.pet(); else { o.vy = -700 * this.scale; o.vx = pick([-1, 1]) * 200; } } else { const c = 1800 * this.scale, still = e && e.timeStamp - g.trail.at(-1)[2] > 90; o.vx = still ? 0 : max(-c, min(c, o.vx)); o.vy = still ? 0 : max(-c, min(c, o.vy)); if (o instanceof Pet) o.go('fall', 9, { after: 'happy', hurt: 0 }); else { o.held = false; o.age = min(o.age, 30); } } g = null; };
      const h = this.host; h.addEventListener('pointerdown', e => { if (this.down(e)) e.preventDefault(); }); h.addEventListener('pointermove', e => this.move(e)); h.addEventListener('pointerup', e => this.up(e)); h.addEventListener('pointercancel', () => this.up()); h.addEventListener('pointerleave', () => { if (!g) this.gaze = null; });
      h.addEventListener('contextmenu', e => { e.preventDefault(); const o = find(at(e)); if (o && this.menu) this.menu(o); });
    }
  }
  // One pet on its own, for a card: it runs through what it can do.
  function pose(canvas, id, s = 'idle') { const w = { w: 1e4, h: 0, scale: 1, ground: [], things: [] }, p = new Pet(w, id); p.cv = canvas; p.c = canvas.getContext('2d'); p.fit = function () { const d = canvas.width / BOX; this.k = d; }; p.put = () => {}; p.x = 5000; p.y = p.floor() - p.up; const list = ['walk', 'trick', 'happy', 'dance', 'sleep', 'idle']; let n = 0; p.think = () => { const s = list[n++ % list.length]; p.go(s, { trick: 1.7, sleep: 2.500, happy: 1.200 }[s] || 2, { to: 5e6 }); }; p.go(s, 1); return p; }
  return { list: L, World, Pet, pose, BOX };
})();
