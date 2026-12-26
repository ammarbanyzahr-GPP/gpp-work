/* The Clash report as a PDF file (Ammar 26 Dec: "allow me to export the clahs report as a pdf file"). Loaded by clash.js when its PDF button is pressed.
   Same page as the daily report (index.html: pdfDoc, pdfHead): A4, the project header on every page. First a summary, then one block per point; a block is never split over two pages.
   The standard fonts of a PDF hold the Latin letters only (build.py of the report checks its texts for that). */
const L = 17.5, R = 192.5, CW = R - L, TOP = 42, BOT = 283, X = L + 25, W = R - X - 1.5, FS = 8.8, LH = 3.9;   // mm; X = where the text beside the labels starts
const TINT = [, [253, 226, 226], [253, 240, 205], [236, 239, 244]], INK = [, [155, 28, 28], [138, 90, 0], [70, 80, 100]];   // high, medium, low: the colours of the sheet

/* x: rows (the points, in their order), all (number of points in the report), group(row) = heading or '' when the points are not grouped, shown = the filter in words or '', note, KIND, KT, PRI, doc(d) = document no., revision and sheets, name(d) = title of the drawing */
export function clashPdf(doc, x) {
  let y = TOP;
  const font = (b, s = FS, c = 0) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(s); Array.isArray(c) ? doc.setTextColor(...c) : doc.setTextColor(c); };
  const page = () => { doc.addPage(); y = TOP; }, n = v => String(v), wrap = (t, w) => doc.splitTextToSize(t, w);

  /* ----- summary: what the report is, and how many points of each type ----- */
  font(false, 9); const note = wrap(x.note, CW); doc.text(note, L, y + 1); y += note.length * 4 + 1;
  if (x.shown) { font(true, 9); const s = wrap('This file holds ' + x.rows.length + ' of the ' + x.all + ' points: ' + x.shown + '.', CW); doc.text(s, L, y + 1); y += s.length * 4 + 1; }
  y += 1; const col = [L + 28, R - 72, R - 54, R - 36, R - 18], count = (k, p) => x.rows.filter(r => (!k || r.k === k) && (!p || r.p === p)).length;
  const line = (a, head) => { if (head) { doc.setFillColor(222, 228, 238); doc.rect(L, y, CW, 5.4, 'F'); } font(head === true || a[0] === 'Total', 8.8); doc.text(a[0], L + 2, y + 3.8); font(false, 8.8); doc.text(a[1], col[0], y + 3.8);
    for (let i = 1; i < 5; i++) { font(head || i === 4 || a[0] === 'Total', 8.8, !head && i < 4 && a[i + 1] !== '0' ? INK[i] : 0); doc.text(a[i + 1], col[i] + 16, y + 3.8, { align: 'right' }); } y += 5.4; doc.setDrawColor(200); doc.setLineWidth(.15); doc.line(L, y, R, y); };
  line(['Type', '', ...x.PRI.slice(1), 'Points'], true);
  for (const k in x.KIND) if (count(k)) line([x.KIND[k], x.KT[k], n(count(k, 1)), n(count(k, 2)), n(count(k, 3)), n(count(k))]);
  line(['Total', '', n(count('', 1)), n(count('', 2)), n(count('', 3)), n(x.rows.length)]); y += 6;

  /* ----- a point: its height is worked out first, then it is drawn ----- */
  function point(r, place) {
    font(true, 9.8); const title = wrap(r.t, CW - 11 - 48), part = [], add = (label, lines, h) => part.push({ label, lines, h: h || lines.length * LH }); font(false);
    if (place) add('Location', wrap(place, W));
    add('What is wrong', wrap(r.w, W)); add('To raise', wrap(r.ask, W));
    /* a drawing: number, revision and sheets, then its title in grey, on the same line when it fits */
    const D = []; for (const d of r.d) { const a = x.doc(d), b = x.name(d), w = doc.getTextWidth(a) + 3; if (w + doc.getTextWidth(b) <= W) D.push([a, b, w]); else { for (const t of wrap(a, W)) D.push([t]); for (const t of wrap(b, W - 4)) D.push(['', t, 4]); } } add('Drawings', D);
    /* the places: two beside each other when their names are short enough (33 mm for the coordinates) */
    const P = r.pl.map(p => [p[0], 'E ' + p[1].toFixed(2) + '   N ' + p[2].toFixed(2)]), pw = Math.max(...P.map(p => doc.getTextWidth(p[0]))) + 3, x2 = Math.max(W / 2, pw + 39), two = P.length > 1 && x2 + pw + 33 <= W; add(P.length > 1 ? 'Places' : 'Place', P, Math.ceil(P.length / (two ? 2 : 1)) * LH);
    if (r.m) add('In the 3D model', wrap(r.m, W));
    const th = Math.max(title.length * 4.2, 4.2) + 2.6, h = th + 1.6 + part.reduce((s, p) => s + p.h + 1.1, 0) + 3;
    return { h, draw() {
      doc.setFillColor(243, 245, 249); doc.rect(L, y, CW, th, 'F'); font(true, 9.8); doc.text(n(r.n), L + 9, y + 4.6, { align: 'right' }); doc.text(title, L + 12, y + 4.6);
      font(false, 8.2, 60); doc.text(x.KIND[r.k], R - 20, y + 4.5, { align: 'right' }); doc.setFillColor(...TINT[r.p]); doc.rect(R - 17, y + 1, 16, 4.8, 'F'); font(true, 8.2, INK[r.p]); doc.text(x.PRI[r.p], R - 9, y + 4.5, { align: 'center' });
      let t = y + th + 1.6; for (const p of part) { font(false, 7.8, 105); doc.text(p.label, L + 1, t + 2.9); font(false);
        p.lines.forEach((l, i) => { const v = t + 3;
          if (typeof l === 'string') doc.text(l, X, v + i * LH);
          else if (p.lines === P) { const c = two && i % 2 ? X + x2 : X, u = v + (two ? i >> 1 : i) * LH; doc.text(l[0], c, u); font(false, FS, 60); doc.text(l[1], c + pw, u); font(false); }
          else { if (l[0]) doc.text(l[0], X, v + i * LH); if (l[1]) { font(false, FS, 90); doc.text(l[1], X + l[2], v + i * LH); font(false); } } }); t += p.h + 1.1; }
      y += h; } };
  }

  /* ----- the points, under the unit and building they belong to ----- */
  let last = null;
  for (const r of x.rows) { const g = x.group(r), b = point(r, g ? '' : r.g), head = g && g !== last;
    if (y + (head ? 10 : 0) + b.h > BOT) page();
    if (head) { last = g; const c = x.rows.filter(q => x.group(q) === g).length; doc.setFillColor(222, 228, 238); doc.setDrawColor(0); doc.setLineWidth(.2); doc.rect(L, y, CW, 7, 'FD'); font(true, 11); doc.text(g.toUpperCase(), L + 2, y + 4.9); font(false, 8.5); doc.text(c + (c === 1 ? ' point' : ' points'), R - 2, y + 4.7, { align: 'right' });
      if (doc.outline) doc.outline.add(null, g, { pageNumber: doc.getNumberOfPages() }); y += 9; }
    b.draw(); }
  return doc;
}
