/* ITPs, the first part of the Quality tab (Ammar 26 Dec: "add all the available ITP to the app in a new tab called Quality").
   One row per inspection and test plan. The document number opens the file; a tap on the row shows what the plan covers, opens it at the inspection table and, for the site works, at each checklist.
   The list comes from itp.enc: {d: date of the list, G: [[s = site works or v = vendor, group]], I: [[package, number, project part 10 or 11, revision, date, pages, group no., title, by, covers, page of the inspection table, note, [[page, code, checklist]]]]}.
   The files are in the drawings storage as itp-<package>-<number>-pdf. How to add one: project files, gpp-hosting/quality-tab/README.md. The sheet looks like Materials (same styles in index.html). */
const HEAD = [['t', 'ITP', 'g'], ['n', 'Document', ''], ['r', 'Rev', ''], ['b', 'By', 'b'], ['c', 'Covers', ''], ['e', 'Rev. date', '']], N = HEAD.length + 1, WHO = { s: 'Site works', v: 'Vendors' };

export function create(o) {   // o: DSW (the switch of the Quality tab), esc, loadEnc, openDrawing
  const { esc } = o, $ = id => document.getElementById(id);
  let R = [], G = [], day = '', got = null, q = ''; const F = { w: '', g: '', b: '' }, S = { k: '', d: 1 }, open = new Set(), shut = new Set();
  const opt = (v, l) => '<option value="' + esc(v) + '">' + esc(l) + '</option>', date = d => new Date(d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  /* ----- the sheet ----- */
  const s = $('itp');   // made by index.html, which shows its switch and "Loading" until this file is here
  s.innerHTML = '<div id="itbar">' + o.DSW + '<div id="itf"></div><input id="itq" type="search" placeholder="Search" autocomplete="off" aria-label="Search ITP, vendor, equipment tag or checklist"><span id="itn" role="status"></span><button type="button" id="itx" hidden></button></div><div id="itbody" tabindex="0" aria-label="Inspection and test plans"><p class="mtn">Loading…</p></div>';
  const box = $('itbody');
  function load() { return got || (got = o.loadEnc('itp').then(t => { const J = JSON.parse(t); day = J.d; G = J.G.map(g => g[1]);
    R = J.I.map((a, i) => { const r = { i, n: a[0] + '-' + a[1], no: 'IQ-GMP-' + a[2] + '-' + a[0] + '-' + a[1], pdf: 'itp-' + a[0].toLowerCase() + '-' + a[1] + '-pdf', r: a[3], e: a[4], p: a[5], g: G[a[6]], w: J.G[a[6]][0], t: a[7], b: a[8], c: a[9], tab: a[10], note: a[11], ch: a[12].map(c => [c[0], (c[1] ? c[1] + ' ' : '') + c[2]]) };
      r.q = [r.no, r.t, r.b, r.c, r.g].join(' ').toLowerCase(); r.qa = r.q + ' ' + r.ch.map(c => c[1]).join(' ').toLowerCase(); return r; });
    table(); draw(); }).catch(e => { got = null; box.innerHTML = '<p class="mtn">The list of ITPs could not be loaded. Please check the connection and open it again.</p>'; console.warn('ITPs', e); })); }
  function table() { const L = { g: opt('', 'All groups') + G.map(g => opt(g, g)).join(''), b: opt('', 'All') + [...new Set(R.map(r => r.b))].sort((a, b) => a.localeCompare(b)).map(b => opt(b, b)).join('') };
    const th = ([k, l, f]) => '<th scope="col"' + (k === 't' ? ' class="cm"' : '') + '><div class="msh"><button type="button" data-k="' + k + '" title="Sort by ' + l.toLowerCase() + '">' + l + '<i></i></button>' + (f ? '<label title="Filter"><select data-v="' + f + '" aria-label="Filter by ' + (f === 'g' ? 'group' : 'who made it') + '">' + L[f] + '</select></label>' : '') + '</div></th>';
    box.innerHTML = '<table><colgroup><col class="c0"><col class="cm"><col class="ci"><col class="cr"><col class="cb"><col><col class="ce"></colgroup><thead><tr><th class="c0"><button type="button" id="itall"></button></th>' + HEAD.map(th).join('') + '</tr></thead><tbody id="itrows"></tbody></table><p class="mtn">Every inspection and test plan in our folder on ' + new Date(day + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + ', all issued for construction (IFC). Numbers in blue open the file, a row opens its inspection table and checklists.</p>'; }
  const on = () => !!(q.trim() || F.w || F.g || F.b), words = () => q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  /* a search that is met by a checklist only says so in place of what the plan covers */
  const hit = (r, W) => { const M = W.filter(w => !r.q.includes(w)), f = k => r.ch.filter(c => M[k](w => c[1].toLowerCase().includes(w))); return M.length ? f('every').concat(f('some')).filter((c, i, a) => a.indexOf(c) === i) : []; };
  const row = (r, k, W) => { const op = open.has(r.i), h = hit(r, W), c = (t, x) => '<td' + (x || '') + '><div class="c" title="' + esc(t) + '">' + esc(t) + '</div></td>';
    return '<tr class="mr' + (op ? ' op' : '') + '" data-r="' + r.i + '" tabindex="-1" aria-expanded="' + op + '"><td class="c0">' + (k + 1) + '</td>' + c(r.t, ' class="cm"') + '<td><div class="c"><a class="ml" role="button" data-pg="0" title="Open ' + r.no + '">' + r.n + '</a></div></td>' + c(r.r) + c(r.b) + c(h.length ? 'Checklist: ' + h.map(x => x[1]).join(', ') : r.c) + c(date(r.e)) + '</tr>' + (op ? more(r) : ''); };
  const icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/></svg>';
  function more(r) { const b = (pg, t) => '<button type="button" data-pg="' + pg + '">' + icon + t + '</button>';
    return '<tr class="cld"><td colspan="' + N + '"><div><p>' + esc(r.c) + (/[.]$/.test(r.c) ? '' : '.') + '</p><p class="itm">' + r.no + ' rev ' + r.r + ' · ' + date(r.e) + ' · ' + r.p + ' pages · ' + esc(r.b) + (r.note ? '<br>' + esc(r.note) : '') + '</p><div class="clb">' + b(1, 'Open the ITP') + b(r.tab, 'Inspection table, page ' + r.tab) + '</div>' +
      (r.ch.length ? '<h4>' + (r.w === 's' ? 'Checklists and forms' : 'Also in this file') + ' (press one to open it)</h4><ul class="itc">' + r.ch.map(c => '<li><button type="button" class="ml" data-pg="' + c[0] + '"><i>' + c[0] + '</i>' + esc(c[1]) + '</button></li>').join('') + '</ul>' : '') + '</div></td></tr>'; }
  /* the plans that the filters leave, in the order of the sheet: by group, or by the column it is sorted by */
  function list() { const W = words(), k = S.k, L = R.filter(r => (!F.w || r.w === F.w) && (!F.g || r.g === F.g) && (!F.b || r.b === F.b) && W.every(w => r.qa.includes(w)));
    return k ? L.sort((x, y) => x[k].localeCompare(y[k], 'en', { numeric: true }) * S.d || x.i - y.i) : L; }
  function draw() { const tb = $('itrows'); if (!tb) return; const f = on(), k = S.k, W = words(), n = w => R.filter(r => r.w === w).length;
    const chip = (v, l, c) => '<button type="button" data-f="' + v + '" aria-pressed="' + (F.w === v) + '" class="mf' + (F.w === v ? ' on' : '') + '"><b>' + c + '</b>' + l + '</button>';
    $('itf').innerHTML = chip('', 'All', R.length) + Object.keys(WHO).map(v => chip(v, WHO[v], n(v))).join('');
    const L = list(); let h = '', c = 0;
    if (k) h = L.map((r, i) => row(r, i, W)).join('');
    else for (const g of G) { const X = L.filter(r => r.g === g), sh = shut.has(g); if (X.length) h += '<tr class="mg"><td colspan="' + N + '"><button type="button" data-g="' + esc(g) + '" aria-expanded="' + !sh + '">' + esc(g) + '<i>' + X.length + '</i></button></td></tr>' + (sh ? '' : X.map((r, i) => row(r, c + i, W)).join('')); c += X.length; }
    tb.innerHTML = h || '<tr><td class="c0"></td><td colspan="' + (N - 1) + '">Nothing matches.</td></tr>';
    $('itn').textContent = f ? L.length + ' of ' + R.length : ''; $('itx').hidden = !f && !k; $('itx').textContent = f ? 'Clear filters' : 'Clear sort';
    for (const b of box.querySelectorAll('[data-k]')) { const a = b.dataset.k === k; b.querySelector('i').textContent = a ? (S.d > 0 ? '▲' : '▼') : ''; b.closest('th').setAttribute('aria-sort', a ? (S.d > 0 ? 'ascending' : 'descending') : 'none'); }
    for (const x of box.querySelectorAll('select')) { x.value = F[x.dataset.v]; x.parentNode.classList.toggle('on', !!x.value); }
    const all = $('itall'); all.hidden = !!k; all.textContent = G.some(g => !shut.has(g)) ? '−' : '+'; all.title = all.textContent === '+' ? 'Open all groups' : 'Fold all groups'; all.setAttribute('aria-label', all.title); }
  const filter = () => { if (on()) shut.clear(); draw(); box.scrollTop = 0; };
  function toggle(tr) { const n = +tr.dataset.r, op = !open.has(n); op ? open.add(n) : open.delete(n); tr.classList.toggle('op', op); tr.setAttribute('aria-expanded', op);
    if (op) tr.insertAdjacentHTML('afterend', more(R[n])); else if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('cld')) tr.nextElementSibling.remove(); }
  const show = (r, pg) => o.openDrawing({ name: 'ITP · ' + r.t, dr: { pdf: r.pdf, ref: r.no + ' rev ' + r.r, doc: 1, pg: pg || 1 } });

  $('itf').addEventListener('click', e => { const b = e.target.closest('button[data-f]'); if (!b) return; F.w = b.dataset.f; filter(); });
  $('itq').addEventListener('input', e => { q = e.target.value; filter(); });
  $('itx').addEventListener('click', () => { if (on()) { q = $('itq').value = ''; for (const k in F) F[k] = ''; } else S.k = ''; filter(); });
  box.addEventListener('change', e => { const x = e.target.closest('select'); if (!x) return; F[x.dataset.v] = x.value; filter(); });
  box.addEventListener('click', e => { const t = e.target, k = t.closest('[data-k]'), g = t.closest('[data-g]'), p = t.closest('[data-pg]'), dt = t.closest('tr.cld'), tr = dt ? dt.previousElementSibling : t.closest('tr.mr');
    if (p) return show(R[+tr.dataset.r], +p.dataset.pg); if (dt) return;
    if (k) { const c = k.dataset.k; if (S.k !== c) { S.k = c; S.d = 1; } else if (S.d > 0) S.d = -1; else S.k = ''; return draw(); }
    if (t.id === 'itall') { const f = G.some(g => !shut.has(g)); shut.clear(); if (f) for (const g of G) shut.add(g); return draw(); }
    if (g) { const c = g.dataset.g; shut.has(c) ? shut.delete(c) : shut.add(c); draw(); const n = [...box.querySelectorAll('[data-g]')].find(x => x.dataset.g === c); if (n) n.focus({ preventScroll: true }); return; }
    if (tr && !String(getSelection())) toggle(tr); });
  box.addEventListener('keydown', e => { const t = e.target, r = t.closest('tr.mr');   // arrow keys move from row to row, Enter opens the row
    if ((e.key === 'Enter' || e.key === ' ') && t === r) { e.preventDefault(); return toggle(r); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (r || t === box)) { const A = [...box.querySelectorAll('tr.mr')], n = A[r ? A.indexOf(r) + (e.key === 'ArrowDown' ? 1 : -1) : 0]; e.preventDefault(); if (n) { n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } } });

  return { el: s, load, draw, get rows() { return R; } };
}
