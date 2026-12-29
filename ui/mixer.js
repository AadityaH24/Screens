// The controls for one part of a template: on or off, only this one, and which template it comes from.
// MIXER.block(part) is self-contained, so it can sit in any panel of the style window.
const MIXER = (() => {
  const P = COMPOSE.PARTS, LOOKS = ['top', 'dock', 'shelves'];
  const opts = o => Object.entries(o).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('');
  const block = p => `<section class="part" data-part="${p}" aria-labelledby="pt-${p}"><div class="ph"><h3 id="pt-${p}">${P[p].name}</h3><button class="ui sm" role="switch" data-pon="${p}" aria-labelledby="pt-${p}"></button></div><p class="ps"></p><div class="pf"><label>Take it from<select data-pfrom="${p}"></select></label>${P[p].shapes ? `<label>Shape<select data-pshape="${p}">${opts(P[p].shapes)}</select></label>` : ''}${LOOKS.includes(p) ? `<label>Skin<select data-pskin="${p}">${opts(Object.fromEntries(Object.entries(SKINS).map(([k, [n]]) => [k, n])))}</select></label>` : ''}</div>
  <button class="ui" data-ponly="${p}">Show only this</button></section>`;
  // view() gives the settings on show, all() the templates, and change(patch) changes the settings.
  function wire(root, { view, all, change }) {
    root.addEventListener('click', e => { const d = e.target.closest('button')?.dataset; if (d?.pon) change(COMPOSE.turn(view(), d.pon, !COMPOSE.on(view(), d.pon))); else if (d?.ponly) change(COMPOSE.only(view(), d.ponly)); });
    root.addEventListener('change', e => {
      const { pfrom, pshape, pskin } = e.target.dataset, c = view(), v = e.target.value;
      if (pfrom) { const t = all().find(t => t.name == v); if (t) change({ ...COMPOSE.take(c, pfrom, fill(t)), name: '' }); }
      else if (pshape || pskin) { const p = pshape || pskin, r = COMPOSE.turn(c, p, true); change({ ...r, name: '', ...COMPOSE.look({ ...c, ...r }, p, pshape ? { layout: v } : { skin: v, accent: null }) }); }
    });
  }
  function show(root, c, all) {
    const list = all.map(fill);
    root.querySelectorAll('[data-part]').forEach(s => {
      const p = s.dataset.part, on = COMPOSE.on(c, p), src = COMPOSE.source(c, p, list), $ = q => s.querySelector(q), sw = $('[data-pon]'), missing = P[p].shapes && !COMPOSE.shape(c, p);
      sw.setAttribute('aria-checked', on); sw.textContent = on ? 'On' : 'Off'; s.classList.toggle('off', !on);
      $('.ps').textContent = missing ? `${c.name || 'This layout'} has no ${P[p].short}. Turn it on or pick a template to add one.` : !on ? 'Not showing.' : src ? src.name == c.name ? `From ${src.name}, like the rest.` : `From ${src.name}.` : 'Your own mix.';
      const names = list.filter(t => COMPOSE.has(t, p)).map(t => t.name), f = $('[data-pfrom]'), k = JSON.stringify([names, !src]);
      if (f._k != k) { f._k = k; f.innerHTML = (src ? '' : `<option value="">${missing ? 'Choose a template' : 'Your own mix'}</option>`) + opts(Object.fromEntries(names.map(n => [n, n]))); }
      f.value = src?.name || '';
      const h = $('[data-pshape]'), l = $('[data-pskin]'); if (h) h.value = COMPOSE.shape(c, p) || ''; if (l) l.value = COMPOSE.of(c, p).skin;
    });
  }
  return { block, wire, show };
})();
