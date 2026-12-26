/* Clash report, the third part of the Data tab (Ammar 25 Dec: "look for similar clashes and make a new tab under data for clash detection report", "I need to see any weird design decisions so we can raise them").
   One row per point: two things in one place, something that cannot be used as drawn, two drawings that differ, or something odd or missing in the design. A tap opens the row: what is wrong, what to ask the designer, the drawings, and the places in 3D.
   The points come from clash.enc: {d: date, D: {drawing: [document no., revision, file, name]}, R: [[no., unit, location, kind, priority, title, what, ask, [[drawing, sheets...]], [[[building or '', room or area or '', affected items], E, N, EL, from, metres, eye level or 0, [elements in blue, elements in orange]]], how the model shows it]]}.
   Ammar 26 Dec: "remove the coordinates from the clash report, the location reference is the name of the building and the name of the room, and the tag of the effected item". The coordinates of a place only move the 3D view, they are never shown.
   A number is never given to another point: the numbers are quoted in letters. The sheet looks like Materials (same styles in index.html). */
const KIND = { c: 'Clash', u: 'Not usable', d: 'Drawings differ', o: 'Design' }, KT = { c: 'Two elements take the same place', u: 'Cannot be used or reached as drawn', d: 'Two drawings, or two places on one drawing, do not agree', o: 'Odd or missing in the design' }, PRI = ['', 'High', 'Medium', 'Low'];
const HEAD = [['t', 'Point', ''], ['k', 'Type', 'k'], ['p', 'Priority', 'p'], ['l', 'Room', 'g'], ['i', 'Item', ''], ['d', 'Drawings', 'd'], ['w', 'What is wrong', '']], N = HEAD.length + 1;

export function create(o) {   // o: DSW (the switch of the Data tab), esc, loadEnc, openDrawing, pdf {doc, head, save} = the PDF page of the project, go(place, row) = shows a place in 3D, back() = returns to this sheet, unpin()
  const { esc } = o, $ = id => document.getElementById(id);
  let DR = {}, R = [], G = [], day = '', got = null, q = '', pin = null; const F = { k: '', p: '', g: '', d: '' }, S = { k: '', d: 1 }, open = new Set(), shut = new Set();
  const opt = (v, l) => '<option value="' + esc(v) + '">' + esc(l) + '</option>', place = r => (r.u ? 'Unit ' + r.u + ' · ' : '') + r.b, uniq = a => [...new Set(a)].join('; '),
    /* the reference of a place: building (outside the buildings of Unit 01 the unit and its area), room */ area = r => r.u && r.u !== '01' ? 'Unit ' + r.u + ', ' + (r.b === 'Underground works' ? 'underground works' : r.b) : r.b, where = (r, p) => (p[0][0] || area(r)) + (p[0][1] ? ', ' + p[0][1].replace(/^(Outside|Roofs?|Road|Limit|Between|Under|At|South|North|Tank)\b/, t => t.toLowerCase()) : ''), doc = d => { const x = DR[d[0]]; return x[0] + (x[1] ? ' rev ' + x[1] : '') + (d.length > 1 ? ', sheet ' + d.slice(1).join(', ') : ''); };

  /* ----- the sheet ----- */
  const s = $('clr');   // made by index.html, which shows its switch and "Loading" until this file is here
  s.innerHTML = '<div id="clbar">' + o.DSW + '<div id="clf"></div><input id="clq" type="search" placeholder="Search" autocomplete="off" aria-label="Search the clash report"><span id="cln" role="status"></span><button type="button" id="clx" hidden></button><button type="button" id="clpdf" title="Save the points shown here as a PDF file" disabled></button></div><div id="clbody" tabindex="0" aria-label="Clash report"><p class="mtn">Loading…</p></div>';
  const box = $('clbody');
  function load() { return got || (got = o.loadEnc('clash').then(t => { const J = JSON.parse(t); DR = J.D; day = J.d;
    R = J.R.map(a => { const r = { n: a[0], u: a[1], b: a[2], k: a[3], p: a[4], t: a[5], w: a[6], ask: a[7], d: a[8], pl: a[9], m: a[10] }; r.g = place(r); r.l = uniq(r.pl.map(p => p[0][1] || p[0][0] || r.b)); r.i = uniq(r.pl.map(p => p[0][2]));
      r.q = [r.n, r.g, KIND[r.k], PRI[r.p], r.t, r.w, r.ask, r.m, ...r.pl.map(p => where(r, p) + ' ' + p[0][2]), ...r.d.map(d => DR[d[0]][0] + ' ' + DR[d[0]][3])].join(' ').toLowerCase(); return r; });
    const U = {}; for (const r of R) U[r.g] = r.u === '' ? 99 : r.u === '00' ? 98 : +r.u;   // groups in the order of the units, site-wide and several units last
    G = Object.keys(U).sort((a, b) => U[a] - U[b]); table(); draw(); $('clpdf').disabled = false; }).catch(e => { got = null; box.innerHTML = '<p class="mtn">The clash report could not be loaded. Please check the connection and open it again.</p>'; console.warn('clash report', e); })); }
  const note = () => 'Points found by laying the drawings over each other, checked on the drawings (revisions in the folder on ' + new Date(day + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '). The 3D model shows every element where its own drawing puts it, so the clashes can be seen there. The foundation drawings ask that a clash with existing services is reported to the Company before work starts. Early Works are left out, and so are lights, switches and signs that only need a small change on site (red line).';
  function table() { const ds = [...new Set(R.flatMap(r => r.d.map(d => d[0])))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), L = { k: opt('', 'All types') + Object.keys(KIND).map(k => opt(k, KIND[k])).join(''), p: opt('', 'All') + [1, 2, 3].map(i => opt(i, PRI[i])).join(''), g: opt('', 'All places') + G.map(g => opt(g, g)).join(''), d: opt('', 'All drawings') + ds.map(d => opt(d, d + ' ' + DR[d][3])).join('') };
    const th = ([k, l, f]) => '<th scope="col"' + (k === 't' ? ' class="cm"' : '') + '><div class="msh"><button type="button" data-k="' + k + '" title="Sort by ' + l.toLowerCase() + '">' + l + '<i></i></button>' + (f ? '<label title="Filter"><select data-v="' + f + '" aria-label="Filter by ' + l.toLowerCase() + '">' + L[f] + '</select></label>' : '') + '</div></th>';
    box.innerHTML = '<table><colgroup><col class="c0"><col class="cm"><col class="ck"><col class="cs"><col class="ca"><col class="ci"><col class="cd"><col></colgroup><thead><tr><th class="c0"><button type="button" id="clall"></button></th>' + HEAD.map(th).join('') + '</tr></thead><tbody id="clrows"></tbody></table><p class="mtn">' + note() + '</p>'; }
  const on = () => !!(q.trim() || F.k || F.p || F.g || F.d);
  const nums = r => r.d.map(d => d[0]).join(', ');
  const row = r => { const op = open.has(r.n), c = (t, x) => '<td' + (x || '') + '><div class="c" title="' + esc(t) + '">' + esc(t) + '</div></td>';
    return '<tr class="mr p' + r.p + (op ? ' op' : '') + '" data-r="' + r.n + '" tabindex="-1" aria-expanded="' + op + '"><td class="c0">' + r.n + '</td>' + c(r.t, ' class="cm"') + '<td><div class="c" title="' + KT[r.k] + '">' + KIND[r.k] + '</div></td><td class="cs"><div class="c">' + PRI[r.p] + '</div></td>' + c(S.k ? uniq(r.pl.map(p => where(r, p))) : r.l) + c(r.i) + c(nums(r)) + c(r.w) + '</tr>' + (op ? more(r) : ''); };
  const pinIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.200-7-11.200a7 7 0 0 1 14 0C19 14.800 12 21 12 21z"/><circle cx="12" cy="9.800" r="2.400"/></svg>';
  function more(r) { return '<tr class="cld"><td colspan="' + N + '"><div><b>' + esc(r.t) + '</b><p>' + esc(r.w) + '</p><h4>To raise with the designer</h4><p>' + esc(r.ask) + '</p>' + (r.m ? '<h4>In the 3D model</h4><p>' + esc(r.m) + '</p>' : '') +
    '<h4>Drawings</h4><ul>' + r.d.map((d, i) => { const x = DR[d[0]], b = (t, k) => '<button type="button" class="ml" data-doc="' + i + '" data-sh="' + (d[k] || '') + '">' + esc(t) + '</button>';   // every sheet has its own link
      return '<li>' + (x[2] ? b(doc(d.slice(0, 2)), 1) + d.slice(2).map((s, k) => ', ' + b(s, k + 2)).join('') : '<span title="No file in the app">' + esc(doc(d)) + '</span>') + ' ' + esc(x[3]) + '</li>'; }).join('') + '</ul>' +
    '<h4>Location and affected item (press one to see it in 3D)</h4><div class="clb">' + r.pl.map((p, i) => '<button type="button" data-go="' + i + '">' + pinIcon + '<span>' + esc(where(r, p)) + '<b>' + esc(p[0][2]) + '</b></span></button>').join('') + '</div><div class="clb"><button type="button" data-copy="1">Copy as text</button></div></div></td></tr>'; }
  /* the points that the filters leave, in the order of the sheet: by unit and building, or by the column it is sorted by */
  function list() { const t = q.trim().toLowerCase(), k = S.k, L = R.filter(r => (!F.k || r.k === F.k) && (!F.p || r.p === +F.p) && (!F.g || r.g === F.g) && (!F.d || r.d.some(d => d[0] === F.d)) && (!t || t.split(/\s+/).every(w => r.q.includes(w))));
    if (!k) return G.flatMap(g => L.filter(r => r.g === g)); const v = r => k === 'd' ? nums(r) : k === 'k' ? KIND[r.k] : r[k];
    return L.sort((x, y) => { const a = v(x), b = v(y); return (typeof a === 'string' ? a.localeCompare(b, 'en', { numeric: true }) : a - b) * S.d || x.n - y.n; }); }
  function draw() { const tb = $('clrows'); if (!tb) return; const f = on(), k = S.k, n = x => R.filter(r => r.k === x).length;
    const chip = (v, l, c) => '<button type="button" data-f="' + v + '" aria-pressed="' + (F.k === v) + '" class="mf' + (F.k === v ? ' on' : '') + '"' + (v ? ' title="' + KT[v] + '"' : '') + '><b>' + c + '</b>' + l + '</button>';
    $('clf').innerHTML = chip('', 'All', R.length) + Object.keys(KIND).map(v => chip(v, KIND[v], n(v))).join('');
    const L = list(); let h = '';
    if (k) h = L.map(row).join('');
    else for (const g of G) { const X = L.filter(r => r.g === g), c = shut.has(g), hi = X.filter(r => r.p === 1).length; if (X.length) h += '<tr class="mg"><td colspan="' + N + '"><button type="button" data-g="' + esc(g) + '" aria-expanded="' + !c + '">' + esc(g) + '<i>' + X.length + '</i>' + (hi ? '<i>' + hi + ' high</i>' : '') + '</button></td></tr>' + (c ? '' : X.map(row).join('')); }
    if (!pdfOn) $('clpdf').disabled = !L.length;
    tb.innerHTML = h || '<tr><td class="c0"></td><td colspan="' + (N - 1) + '">Nothing matches.</td></tr>';
    $('cln').textContent = f ? L.length + ' of ' + R.length : ''; $('clx').hidden = !f && !k; $('clx').textContent = f ? 'Clear filters' : 'Clear sort';
    for (const b of box.querySelectorAll('[data-k]')) { const a = b.dataset.k === k; b.querySelector('i').textContent = a ? (S.d > 0 ? '▲' : '▼') : ''; b.closest('th').setAttribute('aria-sort', a ? (S.d > 0 ? 'ascending' : 'descending') : 'none'); }
    for (const x of box.querySelectorAll('select')) { x.value = F[x.dataset.v]; x.parentNode.classList.toggle('on', !!x.value); }
    const all = $('clall'); all.hidden = !!k; all.textContent = G.some(g => !shut.has(g)) ? '−' : '+'; all.title = all.textContent === '+' ? 'Open all groups' : 'Fold all groups'; all.setAttribute('aria-label', all.title); }
  const filter = () => { if (on()) shut.clear(); draw(); box.scrollTop = 0; };
  function toggle(tr) { const n = +tr.dataset.r, op = !open.has(n); op ? open.add(n) : open.delete(n); tr.classList.toggle('op', op); tr.setAttribute('aria-expanded', op);
    if (op) tr.insertAdjacentHTML('afterend', more(R.find(r => r.n === n))); else if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('cld')) tr.nextElementSibling.remove(); }

  /* ----- the points shown as a PDF file (clashpdf.js) ----- */
  let pdfOn = false; const pdfB = $('clpdf'), pdfT = t => { pdfB.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-4.500-4.500L12 15l4.500-4.500M5 20h14"/></svg><span>' + t + '</span>'; }; pdfT('<i>Export</i> PDF');
  pdfB.addEventListener('click', async () => { if (pdfOn) return; pdfOn = pdfB.disabled = true; pdfT('Preparing…'); let say = '';
    try { await new Promise(r => setTimeout(r, 30));   // lets the button show its text first
      const rows = list(), S0 = S.k, now = new Date(), two = v => String(v).padStart(2, '0'), f = [F.k && 'type ' + KIND[F.k], F.p && 'priority ' + PRI[F.p], F.g, F.d && 'drawing ' + F.d + ' ' + DR[F.d][3], q.trim() && 'search "' + q.trim() + '"'].filter(Boolean).join(', ');
      const [M, d] = await Promise.all([import('./clashpdf.js' + new URL(import.meta.url).search), o.pdf.doc({ compress: true })]);
      M.clashPdf(d, { rows, all: R.length, group: r => S0 ? '' : r.g, shown: f, note: note(), KIND, KT, PRI, doc, where, name: d => DR[d[0]][3] });
      o.pdf.head(d, 'GPP CLASH DETECTION REPORT', ['Points:', rows.length === R.length ? R.length + '' : rows.length + ' of ' + R.length], ['Date:', two(now.getDate()) + '-' + now.toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3) + '-' + now.getFullYear()]);
      o.pdf.save(new Blob([d.output('arraybuffer')], { type: 'application/octet-stream' }), 'GPP-clash-report-' + now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate()) + '.pdf');
    } catch (e) { console.warn('clash report PDF', e); say = 'Not made, try again'; }
    pdfOn = false; pdfB.disabled = !list().length; pdfT(say || '<i>Export</i> PDF'); if (say) setTimeout(() => { if (!pdfOn) pdfT('<i>Export</i> PDF'); }, 4000); });

  $('clf').addEventListener('click', e => { const b = e.target.closest('button[data-f]'); if (!b) return; F.k = b.dataset.f; filter(); });
  $('clq').addEventListener('input', e => { q = e.target.value; filter(); });
  $('clx').addEventListener('click', () => { if (on()) { q = $('clq').value = ''; for (const k in F) F[k] = ''; } else S.k = ''; filter(); });
  box.addEventListener('change', e => { const x = e.target.closest('select'); if (!x) return; F[x.dataset.v] = x.value; filter(); });
  const text = r => 'Clash report no. ' + r.n + ' (' + r.g + ')\n' + r.t + '\n\n' + r.w + '\n\n' + r.ask + '\n\nDrawings:\n' + r.d.map(d => '- ' + doc(d) + ', ' + DR[d[0]][3]).join('\n') + '\n\nLocation:\n' + r.pl.map(p => '- ' + where(r, p) + ': ' + p[0][2]).join('\n');
  async function copy(b, r) { let ok = false; try { await navigator.clipboard.writeText(text(r)); ok = true; } catch (_) { const a = document.createElement('textarea'); a.value = text(r); a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); try { ok = document.execCommand('copy'); } catch (_) { } a.remove(); } b.textContent = ok ? 'Copied' : 'Could not copy'; setTimeout(() => { b.textContent = 'Copy as text'; }, 1800); }
  box.addEventListener('click', e => { const t = e.target, k = t.closest('[data-k]'), g = t.closest('[data-g]'), tr = t.closest('tr.mr'), dt = t.closest('tr.cld');
    if (dt) { const r = R.find(r => r.n === +dt.previousElementSibling.dataset.r), a = t.closest('[data-doc]'), b = t.closest('[data-go]'), c = t.closest('[data-copy]');
      if (a) { const x = DR[r.d[+a.dataset.doc][0]], n = a.dataset.sh; o.openDrawing({ name: x[3], dr: { pdf: x[2], ref: x[0] + ' rev ' + x[1] + (n ? ' · sheet ' + n : '') } }); } else if (b) show(r, +b.dataset.go); else if (c) copy(c, r); return; }
    if (k) { const c = k.dataset.k; if (S.k !== c) { S.k = c; S.d = 1; } else if (S.d > 0) S.d = -1; else S.k = ''; return draw(); }
    if (t.id === 'clall') { const f = G.some(g => !shut.has(g)); shut.clear(); if (f) for (const g of G) shut.add(g); return draw(); }
    if (g) { const c = g.dataset.g; shut.has(c) ? shut.delete(c) : shut.add(c); draw(); const n = [...box.querySelectorAll('[data-g]')].find(x => x.dataset.g === c); if (n) n.focus({ preventScroll: true }); return; }
    if (tr && !String(getSelection())) toggle(tr); });
  box.addEventListener('keydown', e => { const t = e.target, r = t.closest('tr.mr');   // arrow keys move from row to row, Enter opens the row
    if ((e.key === 'Enter' || e.key === ' ') && t === r) { e.preventDefault(); return toggle(r); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (r || t === box)) { const A = [...box.querySelectorAll('tr.mr')], n = A[r ? A.indexOf(r) + (e.key === 'ArrowDown' ? 1 : -1) : 0]; e.preventDefault(); if (n) { n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } } });

  /* ----- the card over the 3D view while a point is shown there ----- */
  const card = document.createElement('div'); card.id = 'clp'; card.hidden = true; $('mapwrap').append(card);
  new ResizeObserver(() => { if (card.offsetHeight) document.body.style.setProperty('--clh', card.offsetHeight + 'px'); }).observe(card);   // on a phone the walking stick stands above the card
  function show(r, i) { const p = r.pl[i], n = r.pl.length; pin = { r, i }; card.hidden = false; document.body.classList.add('clpv');
    card.innerHTML = '<div class="clt"><b>' + r.n + ' · ' + esc(r.t) + '</b><button type="button" data-a="x" title="Close" aria-label="Close">×</button></div><div class="cls"><span>' + esc(where(r, p) + ': ' + p[0][2]) + '</span>' + (n > 1 ? '<button type="button" data-a="-" title="Previous place" aria-label="Previous place">‹</button><i>' + (i + 1) + ' of ' + n + '</i><button type="button" data-a="+" title="Next place" aria-label="Next place">›</button>' : '') + '<button type="button" data-a="r">Report</button></div>';
    o.go({ no: r.n, p: p.slice(1, 4), from: p[4], m: p[5], eye: p[6], it: p[7] }); }
  function top() { if (window.backDone) { window.backDone('clp'); window.backOpen('clp', report); } }   // the phone's back button goes back to the report, also when the walkthrough was started after the card
  function close(back) { if (!pin) return; pin = null; card.hidden = true; document.body.classList.remove('clpv'); if (window.backDone) window.backDone('clp'); o.unpin(back === true); }
  function report() { if (!pin) return; const { r } = pin; close(true); open.add(r.n); o.back(); draw(); const tr = box.querySelector('tr.mr[data-r="' + r.n + '"]'); if (tr) { const y = tr.getBoundingClientRect().top - box.getBoundingClientRect().top; if (y < 30 || y > box.clientHeight * 0.6) box.scrollTop += y - 60; tr.focus({ preventScroll: true }); } }
  card.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || !pin) return; const { r, i } = pin, n = r.pl.length;
    if (b.dataset.a === 'x') return close(); if (b.dataset.a === '+') return show(r, (i + 1) % n); if (b.dataset.a === '-') return show(r, (i + n - 1) % n);
    report(); });

  return { el: s, load, draw, show(n, i = 0) { const r = R.find(r => r.n === n); if (r) show(r, i); }, close, top, get rows() { return R; }, get pin() { return pin; } };
}
