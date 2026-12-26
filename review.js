/* Design review, the page tab "Design" of the admin (Ammar 25 Dec: "look for similar clashes and make a new tab under data for clash detection report";
   26 Dec: "lets call it design review rather than clash report, make it visible to me only", "the design review will have its own tab called design").
   One row per point. A tap opens the row: what is wrong, what to ask the designer, the drawings and the places. "Go there" shows the place in the walkthrough. The sheet can stand in a window of its own beside the app.
   The points come from review.enc, which has its own key, given to the admin only (index.html reviewData, cloudflare/review-worker.js): {d: date, D: {drawing: [document no., revision, file, name]}, R: [[no., unit, location, title, what, ask, [[drawing, sheets...]], [[[building or '', room or area or '', affected items], E, N, EL, from, metres, eye level or 0, [elements in blue, elements in orange]]], how the model shows it, [buildings and units it also concerns, without a place there]]]}.
   from = the bearing on which the walker stands, metres from the place; as a text ('' or '90') the place is buried or on a roof: the walker stands above it, and it can also be seen from above, metres across.
   Ammar 26 Dec: "remove the coordinates from the clash report, the location reference is the name of the building and the name of the room, and the tag of the effected item". The coordinates of a place only move the 3D view, they are never shown.
   Ammar 26 Dec: "allow me to export the design review report per building": the PDF button asks what to save. A point belongs to every building of Unit 01 and every other unit in which it has a place (at), so it is in the PDF of each of them.
   A number is never given to another point: the numbers are quoted in letters. The sheet looks like Materials (same styles in index.html). This repository is public: nothing about the points themselves in its files, comments or change texts. */
const HEAD = [['t', 'Point', ''], ['l', 'Room', 'g'], ['i', 'Item', ''], ['d', 'Drawings', 'd'], ['w', 'What is wrong', '']], N = HEAD.length + 2;

export function create(o) {   // o: esc, data() = the text of review.enc, openDrawing, pdf {doc, head, save} = the PDF page of the project, go(place) = shows a place in 3D, back() = returns to this sheet, to3d() = opens the 3D tab, unpin(), key = GPPKey
  const s = document.getElementById('clr'), { esc } = o, $ = id => s.querySelector('#' + id);   // made by index.html, which shows "Loading" until this file is here. Its things are looked for in it, because it can stand in another window
  let DR = {}, R = [], G = [], B = [], day = '', got = null, q = '', pin = null; const F = { g: '', d: '' }, S = { k: '', d: 1 }, open = new Set(), shut = new Set();
  const opt = (v, l) => '<option value="' + esc(v) + '">' + esc(l) + '</option>', place = r => (r.u ? 'Unit ' + r.u + ' · ' : '') + r.b, uniq = a => [...new Set(a)].join('; '),
    /* the reference of a place: building (outside the buildings of Unit 01 the unit and its area), room */ area = r => r.u && r.u !== '01' ? 'Unit ' + r.u + ', ' + (r.b === 'Underground works' ? 'underground works' : r.b) : r.b, where = (r, p) => (p[0][0] || area(r)) + (p[0][1] ? ', ' + p[0][1].replace(/^(Outside|Roofs?|Road|Limit|Between|Under|At|South|North|Tank)\b/, t => t.toLowerCase()) : ''), doc = d => { const x = DR[d[0]]; return x[0] + (x[1] ? ' rev ' + x[1] : '') + (d.length > 1 ? ', sheet ' + d.slice(1).join(', ') : ''); };

  /* the building (Unit 01) or the units a place is in */ const at = (r, p) => { const m = /Units? (\d\d)/.exec(p[0][0]) || (r.u ? /^Limit of Units (\d\d) and (\d\d)/ : /Unit (\d\d)/).exec(p[0][1]); return m ? m.slice(1).map(u => 'Unit ' + u) : [r.u === '01' ? p[0][0] || r.b : 'Unit ' + r.u]; };
  const units = b => /^Unit \d\d$/.test(b), groups = () => [['Unit 01, by building', B.filter(b => !units(b))], ['Other units', B.filter(units)]].map(([l, a]) => '<optgroup label="' + l + '">' + a.map(b => opt(b, b + ' (' + R.filter(r => r.at.has(b)).length + ')')).join('') + '</optgroup>').join('');

  /* ----- the sheet ----- */
  s.innerHTML = '<div id="clbar"><b>Design review</b><input id="clq" type="search" placeholder="Search" autocomplete="off" aria-label="Search the design review"><span id="cln" role="status"></span><button type="button" id="clx" hidden></button><button type="button" id="clpop" title="Open the design review in a window of its own, beside the app" hidden></button><span class="clpx"><button type="button" id="clpdf" tabindex="-1" disabled></button><select id="clpdw" title="Save the whole review, or one building, as a PDF file" aria-label="Export PDF" disabled></select></span></div><div id="clbody" tabindex="0" aria-label="Design review"><p class="mtn">Loading…</p></div>';
  const box = $('clbody');
  function load() { return got || (got = o.data().then(t => { const J = JSON.parse(t); DR = J.D; day = J.d;
    R = J.R.map(a => { const r = { n: a[0], u: a[1], b: a[2], t: a[3], w: a[4], ask: a[5], d: a[6], pl: a[7], m: a[8] }; r.at = new Set([...r.pl.flatMap(p => at(r, p)), ...a[9] || []]); r.g = place(r); r.l = uniq(r.pl.map(p => p[0][1] || p[0][0] || r.b)); r.i = uniq(r.pl.map(p => p[0][2]));
      r.q = [r.n, r.g, r.t, r.w, r.ask, r.m, ...r.pl.map(p => where(r, p) + ' ' + p[0][2]), ...r.d.map(d => DR[d[0]][0] + ' ' + DR[d[0]][3])].join(' ').toLowerCase(); return r; });
    const U = {}; for (const r of R) U[r.g] = r.u === '' ? 99 : r.u === '00' ? 98 : +r.u;   // groups in the order of the units, site-wide and several units last
    G = Object.keys(U).sort((a, b) => U[a] - U[b]); B = [...new Set(R.flatMap(r => [...r.at]))].sort((a, b) => units(a) - units(b) || a.localeCompare(b, 'en', { numeric: true })); table(); draw(); }).catch(e => { got = null; box.innerHTML = '<p class="mtn">The design review could not be loaded. Please check the connection and open it again.</p>'; console.warn('design review', e); })); }
  const note = () => 'Points found by laying the drawings over each other, checked on the drawings (revisions in the folder on ' + new Date(day + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '). The 3D model shows every element where its own drawing puts it, so the points can be seen there. The foundation drawings ask that a clash with existing services is reported to the Company before work starts. Early Works are left out.';
  function table() { const ds = [...new Set(R.flatMap(r => r.d.map(d => d[0])))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), L = { g: opt('', 'All places') + groups(), d: opt('', 'All drawings') + ds.map(d => opt(d, d + ' ' + DR[d][3])).join('') };
    const th = ([k, l, f]) => '<th scope="col"' + (k === 't' ? ' class="cm"' : '') + '><div class="msh"><button type="button" data-k="' + k + '" title="Sort by ' + l.toLowerCase() + '">' + l + '<i></i></button>' + (f ? '<label title="Filter"><select data-v="' + f + '" aria-label="Filter by ' + l.toLowerCase() + '">' + L[f] + '</select></label>' : '') + '</div></th>';
    box.innerHTML = '<table><colgroup><col class="c0"><col class="cw"><col class="cm"><col class="ca"><col class="ci"><col class="cd"><col></colgroup><thead><tr><th class="c0"><button type="button" id="clall"></button></th><th scope="col" class="cw"><span title="Shows the place in the 3D view, in the walkthrough">Walk</span></th>' + HEAD.map(th).join('') + '</tr></thead><tbody id="clrows"></tbody></table><p class="mtn">' + note() + '</p>'; }
  const on = () => !!(q.trim() || F.g || F.d);
  const nums = r => r.d.map(d => d[0]).join(', ');
  const row = r => { const op = open.has(r.n), c = (t, x) => '<td' + (x || '') + '><div class="c" title="' + esc(t) + '">' + esc(t) + '</div></td>';
    return '<tr class="mr' + (op ? ' op' : '') + (pin && pin.r === r ? ' cur' : '') + '" data-r="' + r.n + '" tabindex="-1" aria-expanded="' + op + '"><td class="c0">' + r.n + '</td><td class="cw"><button type="button" class="clgo" data-walk="1" title="Go there in the walkthrough" aria-label="Point ' + r.n + ': go there in the walkthrough">' + walkIcon + '<span>Go there</span></button></td>' + c(r.t, ' class="cm"') + c(S.k ? uniq(r.pl.map(p => where(r, p))) : r.l) + c(r.i) + c(nums(r)) + c(r.w) + '</tr>' + (op ? more(r) : ''); };
  const walkIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="13" cy="4.200" r="1.700"/><path d="M8 21l2.500-5.500M15.500 21l-1.500-5-3-2.500 1-5.500 3 3 3 1M12 8l-3.500 1.500L7 13"/></svg>';
  const pinIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.200-7-11.200a7 7 0 0 1 14 0C19 14.800 12 21 12 21z"/><circle cx="12" cy="9.800" r="2.400"/></svg>';
  function more(r) { return '<tr class="cld"><td colspan="' + N + '"><div><b>' + esc(r.t) + '</b><p>' + esc(r.w) + '</p><h4>To raise with the designer</h4><p>' + esc(r.ask) + '</p>' + (r.m ? '<h4>In the 3D model</h4><p>' + esc(r.m) + '</p>' : '') +
    '<h4>Drawings</h4><ul>' + r.d.map((d, i) => { const x = DR[d[0]], b = (t, k) => '<button type="button" class="ml" data-doc="' + i + '" data-sh="' + (d[k] || '') + '">' + esc(t) + '</button>';   // every sheet has its own link
      return '<li>' + (x[2] ? b(doc(d.slice(0, 2)), 1) + d.slice(2).map((s, k) => ', ' + b(s, k + 2)).join('') : '<span title="No file in the app">' + esc(doc(d)) + '</span>') + ' ' + esc(x[3]) + '</li>'; }).join('') + '</ul>' +
    '<h4>Location and affected item (press one to go there in the walkthrough)</h4><div class="clb">' + r.pl.map((p, i) => '<button type="button" data-go="' + i + '">' + pinIcon + '<span>' + esc(where(r, p)) + '<b>' + esc(p[0][2]) + '</b></span></button>').join('') + '</div><div class="clb"><button type="button" data-copy="1">Copy as text</button></div></div></td></tr>'; }
  /* the points that the filters leave, in the order of the sheet: by unit and building, or by the column it is sorted by */
  function list() { const t = q.trim().toLowerCase(), k = S.k, L = R.filter(r => (!F.g || r.at.has(F.g)) && (!F.d || r.d.some(d => d[0] === F.d)) && (!t || t.split(/\s+/).every(w => r.q.includes(w))));
    if (!k) return G.flatMap(g => L.filter(r => r.g === g)); const v = r => k === 'd' ? nums(r) : r[k];
    return L.sort((x, y) => { const a = v(x), b = v(y); return (typeof a === 'string' ? a.localeCompare(b, 'en', { numeric: true }) : a - b) * S.d || x.n - y.n; }); }
  function draw() { const tb = $('clrows'); if (!tb) return; const f = on(), k = S.k;
    const L = list(); let h = '';
    if (k) h = L.map(row).join('');
    else for (const g of G) { const X = L.filter(r => r.g === g), c = shut.has(g); if (X.length) h += '<tr class="mg"><td colspan="' + N + '"><button type="button" data-g="' + esc(g) + '" aria-expanded="' + !c + '">' + esc(g) + '<i>' + X.length + '</i>' + '</button></td></tr>' + (c ? '' : X.map(row).join('')); }
    if (!pdfOn) pdfL(L.length);
    tb.innerHTML = h || '<tr><td class="c0"></td><td colspan="' + (N - 1) + '">Nothing matches.</td></tr>';
    $('cln').textContent = (f ? L.length + ' of ' : '') + R.length + ' points'; $('clx').hidden = !f && !k; $('clx').textContent = f ? 'Clear filters' : 'Clear sort';
    for (const b of box.querySelectorAll('[data-k]')) { const a = b.dataset.k === k; b.querySelector('i').textContent = a ? (S.d > 0 ? '▲' : '▼') : ''; b.closest('th').setAttribute('aria-sort', a ? (S.d > 0 ? 'ascending' : 'descending') : 'none'); }
    for (const x of box.querySelectorAll('select')) { x.value = F[x.dataset.v]; x.parentNode.classList.toggle('on', !!x.value); }
    const all = $('clall'); all.hidden = !!k; all.textContent = G.some(g => !shut.has(g)) ? '−' : '+'; all.title = all.textContent === '+' ? 'Open all groups' : 'Fold all groups'; all.setAttribute('aria-label', all.title); }
  const filter = () => { if (on()) shut.clear(); draw(); box.scrollTop = 0; };
  function toggle(tr) { const n = +tr.dataset.r, op = !open.has(n); op ? open.add(n) : open.delete(n); tr.classList.toggle('op', op); tr.setAttribute('aria-expanded', op);
    if (op) tr.insertAdjacentHTML('afterend', more(R.find(r => r.n === n))); else if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('cld')) tr.nextElementSibling.remove(); }

  /* ----- as a PDF file (reviewpdf.js) ----- */
  /* The list of what can be saved lies unseen over the button, so the phone shows it its own way: the points shown now (when the sheet is filtered or sorted), all points, one building, one unit */
  let pdfOn = false; const pdfB = $('clpdf'), pdfW = $('clpdw'), pdfT = t => { pdfB.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-4.500-4.500L12 15l4.500-4.500M5 20h14"/></svg><span>' + t + '</span>'; }; pdfT('<i>Export</i> PDF');
  function pdfL(n = list().length) { pdfW.innerHTML = '<option value="" disabled hidden>Export PDF</option>' + ((on() || S.k) && n ? opt('*now', 'Points shown now (' + n + ')') : '') + opt('*all', 'All points (' + R.length + ')') + groups(); pdfW.value = ''; pdfB.disabled = pdfW.disabled = false; }
  pdfW.addEventListener('change', async () => { const v = pdfW.value; if (pdfOn || !v) return; pdfOn = pdfB.disabled = pdfW.disabled = true; pdfT('Preparing…'); let say = '';
    try { await new Promise(r => setTimeout(r, 30));   // lets the button show its text first
      const now = v === '*now', b = now ? F.g : v === '*all' ? '' : v, S0 = now && S.k, rows = now ? list() : G.flatMap(g => R.filter(r => r.g === g && (!b || r.at.has(b)))), d0 = new Date(), two = v => String(v).padStart(2, '0');
      const f = [b, now && F.d && 'drawing ' + F.d + ' ' + DR[F.d][3], now && q.trim() && 'search "' + q.trim() + '"'].filter(Boolean).join(', ');
      const [M, d] = await Promise.all([import('./reviewpdf.js' + new URL(import.meta.url).search), o.pdf.doc({ compress: true })]);
      /* the PDF of one building lists the places there, and names the other buildings and units of the point */
      const here = r => { const P = b ? r.pl.filter(p => at(r, p).includes(b)) : []; return P.length ? P : r.pl; };
      M.reviewPdf(d, { rows, all: R.length, group: r => S0 ? '' : r.g, shown: f, note: note(), doc, where, places: here, also: r => b ? [...r.at].filter(x => x !== b).sort((x, y) => B.indexOf(x) - B.indexOf(y)).join(', ') : '', name: d => DR[d[0]][3] });
      o.pdf.head(d, 'GPP DESIGN REVIEW' + (b ? ' · ' + b.toUpperCase() : ''), ['Points:', rows.length === R.length ? R.length + '' : rows.length + ' of ' + R.length], ['Date:', two(d0.getDate()) + '-' + d0.toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3) + '-' + d0.getFullYear()]);
      o.pdf.save(new Blob([d.output('arraybuffer')], { type: 'application/octet-stream' }), 'GPP-design-review-' + (b ? b.replace(/[^A-Za-z0-9]+/g, '-') + '-' : '') + d0.getFullYear() + '-' + two(d0.getMonth() + 1) + '-' + two(d0.getDate()) + '.pdf', s.ownerDocument);
    } catch (e) { console.warn('design review PDF', e); say = 'Not made, try again'; }
    pdfOn = false; pdfL(); pdfT(say || '<i>Export</i> PDF'); if (say) setTimeout(() => { if (!pdfOn) pdfT('<i>Export</i> PDF'); }, 4000); });

  $('clq').addEventListener('input', e => { q = e.target.value; filter(); });
  $('clx').addEventListener('click', () => { if (on()) { q = $('clq').value = ''; for (const k in F) F[k] = ''; } else S.k = ''; filter(); });
  box.addEventListener('change', e => { const x = e.target.closest('select'); if (!x) return; F[x.dataset.v] = x.value; filter(); });
  const text = r => 'Design review no. ' + r.n + ' (' + r.g + ')\n' + r.t + '\n\n' + r.w + '\n\n' + r.ask + '\n\nDrawings:\n' + r.d.map(d => '- ' + doc(d) + ', ' + DR[d[0]][3]).join('\n') + '\n\nLocation:\n' + r.pl.map(p => '- ' + where(r, p) + ': ' + p[0][2]).join('\n');
  async function copy(b, r) { let ok = false; try { await s.ownerDocument.defaultView.navigator.clipboard.writeText(text(r)); ok = true; } catch (_) { const D = s.ownerDocument, a = D.createElement('textarea'); a.value = text(r); a.style.cssText = 'position:fixed;opacity:0'; D.body.append(a); a.select(); try { ok = D.execCommand('copy'); } catch (_) { } a.remove(); } b.textContent = ok ? 'Copied' : 'Could not copy'; setTimeout(() => { b.textContent = 'Copy as text'; }, 1800); }
  box.addEventListener('click', e => { const t = e.target, k = t.closest('[data-k]'), wk = t.closest('[data-walk]'), g = t.closest('[data-g]'), tr = t.closest('tr.mr'), dt = t.closest('tr.cld');
    if (dt) { const r = R.find(r => r.n === +dt.previousElementSibling.dataset.r), a = t.closest('[data-doc]'), b = t.closest('[data-go]'), c = t.closest('[data-copy]');
      if (a) { const x = DR[r.d[+a.dataset.doc][0]], n = a.dataset.sh; o.openDrawing({ name: x[3], dr: { pdf: x[2], ref: x[0] + ' rev ' + x[1] + (n ? ' · sheet ' + n : '') } }, win); } else if (b) show(r, +b.dataset.go); else if (c) copy(c, r); return; }
    if (wk) return show(R.find(r => r.n === +tr.dataset.r), 0);
    if (k) { const c = k.dataset.k; if (S.k !== c) { S.k = c; S.d = 1; } else if (S.d > 0) S.d = -1; else S.k = ''; return draw(); }
    if (t.id === 'clall') { const f = G.some(g => !shut.has(g)); shut.clear(); if (f) for (const g of G) shut.add(g); return draw(); }
    if (g) { const c = g.dataset.g; shut.has(c) ? shut.delete(c) : shut.add(c); draw(); const n = [...box.querySelectorAll('[data-g]')].find(x => x.dataset.g === c); if (n) n.focus({ preventScroll: true }); return; }
    if (tr && !String(s.ownerDocument.getSelection())) toggle(tr); });
  box.addEventListener('keydown', e => { const t = e.target, r = t.closest('tr.mr');   // arrow keys move from row to row, Enter opens the row
    if ((e.key === 'Enter' || e.key === ' ') && t === r) { e.preventDefault(); return toggle(r); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (r || t === box)) { const A = [...box.querySelectorAll('tr.mr')], n = A[r ? A.indexOf(r) + (e.key === 'ArrowDown' ? 1 : -1) : 0]; e.preventDefault(); if (n) { n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } } });

  /* ----- the card over the 3D view while a point is shown there ----- */
  const card = document.createElement('div'); card.id = 'clp'; card.hidden = true; document.getElementById('mapwrap').append(card);
  new ResizeObserver(() => { if (card.offsetHeight) document.body.style.setProperty('--clh', card.offsetHeight + 'px'); }).observe(card);   // on a phone the walking stick stands above the card
  /* top = from above, for what is buried or on a roof; the walkthrough is the first view of every place */
  function show(r, i, top = false) { const p = r.pl[i], n = r.pl.length, up = typeof p[4] === 'string'; pin = { r, i, top }; mark(); card.hidden = false; document.body.classList.add('clpv');
    card.innerHTML = '<div class="clt"><b>' + r.n + ' · ' + esc(r.t) + '</b><button type="button" data-a="x" title="Close" aria-label="Close">×</button></div><div class="cls"><span>' + esc(where(r, p) + ': ' + p[0][2]) + '</span>' + (n > 1 ? '<button type="button" data-a="-" title="Previous place" aria-label="Previous place">‹</button><i>' + (i + 1) + ' of ' + n + '</i><button type="button" data-a="+" title="Next place" aria-label="Next place">›</button>' : '') + (up ? '<button type="button" data-a="t" title="' + (top ? 'See it in the walkthrough' : 'See it from above, with everything over it cut away') + '">' + (top ? 'Walk' : 'From above') + '</button>' : '') + '<button type="button" data-a="r" title="Back to the design review">Review</button></div>';
    o.go({ no: r.n, p: p.slice(1, 4), from: up ? +(p[4] || 180) : p[4], m: p[5], eye: p[6], it: p[7], up, top }); }
  function mark() { for (const x of box.querySelectorAll('tr.mr.cur')) x.classList.remove('cur'); if (pin) { const x = box.querySelector('tr.mr[data-r="' + pin.r.n + '"]'); if (x) x.classList.add('cur'); } }   // the row whose place is shown in 3D
  function back() { if (window.backDone) { window.backDone('clp'); window.backOpen('clp', report); } }   // the phone's back button goes back to the report, also when the walkthrough was started after the card
  function close(back) { if (!pin) return; pin = null; mark(); card.hidden = true; document.body.classList.remove('clpv'); if (window.backDone) window.backDone('clp'); o.unpin(back === true); }
  function report() { if (!pin) return; const { r } = pin; open.add(r.n); if (win) win.focus(); else { close(true); o.back(); } draw(); const tr = box.querySelector('tr.mr[data-r="' + r.n + '"]'); if (tr) { const y = tr.getBoundingClientRect().top - box.getBoundingClientRect().top; if (y < 30 || y > box.clientHeight * 0.6) box.scrollTop += y - 60; tr.focus({ preventScroll: true }); } }
  card.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || !pin) return; const { r, i } = pin, n = r.pl.length;
    if (b.dataset.a === 'x') return close(); if (b.dataset.a === '+') return show(r, (i + 1) % n); if (b.dataset.a === '-') return show(r, (i + n - 1) % n); if (b.dataset.a === 't') return show(r, i, !pin.top);
    report(); });

  /* ----- in a window of its own (Ammar 26 Dec: "allow me to pup the window of the report up to place it next to the app to compare against the walkthrough"), on a computer only -----
     The sheet itself moves into the other window and stays a part of this page: nothing is loaded or signed in there, its buttons move the 3D view here, and when this page goes, the window goes too. In its place stands a note with a button to get it back */
  const popB = $('clpop'), popT = t => { popB.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-8.500 8.500M19 14v4.500a1.500 1.500 0 0 1-1.500 1.500h-12A1.500 1.500 0 0 1 4 18.500v-12A1.500 1.500 0 0 1 5.500 5H10"/></svg><span>' + t + '</span>'; }, WIN = 'gpp-rev-win';
  popT('Own window'); popB.hidden = !o.windows; popB.addEventListener('click', pop);
  let win = null, rest = null, winT = 0, look = null;
  function pop() { if (win) return win.focus();
    const L = screen.availLeft || 0, T = screen.availTop || 0, W = screen.availWidth, H = screen.availHeight; let r = null; try { r = JSON.parse(localStorage.getItem(WIN)); } catch (_) { }
    let w = Math.min(980, Math.round(W * 0.45)), h = H - 70, x = L + W - w, y = T, v = null; if (r && r.w >= 320 && r.h >= 240) { w = Math.min(r.w, W); h = Math.min(r.h, H); x = L + W - w; if (r.x > L - w / 2 && r.x < L + W - 100 && r.y >= T - 10 && r.y < T + H - 100) { x = r.x; y = r.y; } }
    try { v = window.open('', 'gpp-review', `popup=yes,width=${Math.round(w)},height=${Math.round(h)},left=${Math.round(x)},top=${Math.round(y)}`); } catch (_) { }
    if (!v) { popT('Blocked by the browser'); setTimeout(() => popT('Own window'), 4000); return; }
    const d = v.document; d.open(); d.write('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Design review · GPP Work</title></head><body class="clwin"></body></html>'); d.close();
    for (const e of document.querySelectorAll('link[rel="icon"],link[rel="stylesheet"],style')) d.head.append(d.importNode(e, true)); for (const e of d.querySelectorAll('link')) e.href = new URL(e.getAttribute('href'), location.href).href;
    const theme = () => { d.documentElement.dataset.theme = document.documentElement.dataset.theme || ''; }; theme(); look = new MutationObserver(theme); look.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const y0 = box.scrollTop; rest = document.createElement('section'); rest.id = 'clr'; rest.innerHTML = '<div class="clrest"><p>The design review is open in its own window.</p><button type="button" data-w="1">Show the window</button><button type="button">Bring it back here</button></div>'; rest.hidden = s.hidden;
    rest.addEventListener('click', e => { const b = e.target.closest('button'); if (b) b.dataset.w ? win && win.focus() : home(); });
    s.replaceWith(rest); s.hidden = false; d.body.append(s); box.scrollTop = y0; popB.hidden = true; win = v; v.GPPKey = o.key; v.addEventListener('pagehide', () => home());
    /* the place of the window is written down for the next time; a window that is gone without a word is noticed here too */
    winT = setInterval(() => { if (!win || win.closed) return home(); const q = { x: win.screenX, y: win.screenY, w: win.innerWidth, h: win.innerHeight }; if (q.w >= 320) try { localStorage.setItem(WIN, JSON.stringify(q)); } catch (_) { } }, 1000);
    o.to3d(); v.focus(); }
  function home() { if (!rest) return; const v = win, a = rest, y0 = box.scrollTop; win = rest = null; clearInterval(winT); look.disconnect(); s.hidden = a.hidden; a.replaceWith(s); popB.hidden = false; box.scrollTop = y0; if (v && !v.closed) v.close(); }
  addEventListener('pagehide', () => { if (win) win.close(); });

  return { el: s, load, draw, pop, home, show(n, i = 0, t) { const r = R.find(r => r.n === n); if (r) show(r, i, t); }, close, back, get rows() { return R; }, get pin() { return pin; }, get win() { return win; } };
}
