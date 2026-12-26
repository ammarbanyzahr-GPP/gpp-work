/* The Design review as a PDF file (Ammar 26 Dec: "allow me to export the clahs report as a pdf file"). Loaded by review.js when its PDF button is pressed.
   Same page as the daily report (index.html: pdfDoc, pdfHead): A4, the project header on every page. One block per point; a block is never split over two pages.
   The standard fonts of a PDF hold the Latin letters only (build.py of the report checks its texts for that). */
const L = 17.5, R = 192.5, CW = R - L, TOP = 42, BOT = 283, X = L + 25, W = R - X - 1.5, FS = 8.8, LH = 3.9;   // mm; X = where the text beside the labels starts

/* x: rows (the points, in their order), all (number of points in the report), group(row) = heading or '' when the points are not grouped, where(row, place) = building and room of a place, places(row) = the places to list, also(row) = the other buildings and units of the point in the PDF of one building, or '', shown = the filter in words or '', doc(d) = document no., revision and sheets, name(d) = title of the drawing, pics(row) = its pictures [PNG bytes, width, height, drawing, caption] */
export function reviewPdf(doc, x) {
  let y = TOP;
  const font = (b, s = FS, c = 0) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(s); Array.isArray(c) ? doc.setTextColor(...c) : doc.setTextColor(c); };
  const page = () => { doc.addPage(); y = TOP; }, n = v => String(v), wrap = (t, w) => doc.splitTextToSize(t, w);
  const GAP = 3; let np = 0;   // mm between two pictures

  /* ----- which points the file holds, when it is not all of them ----- */
  if (x.shown) { font(true, 9); const s = wrap('This file holds ' + x.rows.length + ' of the ' + x.all + ' points: ' + x.shown + '.', CW); doc.text(s, L, y + 1); y += s.length * 4 + 5; }

  /* ----- a point: its height is worked out first, then it is drawn ----- */
  function point(r) {
    font(true, 9.8); const title = wrap(r.t, CW - 14), part = [], add = (label, lines, h) => part.push({ label, lines, h: h || lines.length * LH }); font(false);
    /* the places: building and room, beside it the tag of the affected item */
    let P, c2; for (const c of [66, 70, 62, 74, 58, 78, 54, 82, 86, 90]) { const T = []; let last = '';   // c = where the tags start: 66 mm, or the next best that takes fewer lines
      for (const p of x.places(r)) { const w = x.where(r, p), a = w === last ? [] : wrap(w, c - 3); last = w; font(true); const b = wrap(p[0][2], W - c); font(false); for (let i = 0; i < Math.max(a.length, b.length); i++) T.push([a[i] || '', b[i] || '']); }
      if (!P || T.length < P.length) { P = T; c2 = c; } }
    add('Location, item', P); const o = x.also(r); if (o) add('Also in', wrap(o, W));
    add('What is wrong', wrap(r.w, W));
    const at = part.length;   // the pictures come after the text, see below
    /* a drawing: number, revision and sheets, then its title in grey, on the same line when it fits */
    const D = []; for (const d of r.d) { const a = x.doc(d), b = x.name(d), w = doc.getTextWidth(a) + 3; if (w + doc.getTextWidth(b) <= W) D.push([a, b, w]); else { for (const t of wrap(a, W)) D.push([t]); for (const t of wrap(b, W - 4)) D.push(['', t, 4]); } } add('Drawings', D);
    const th = Math.max(title.length * 4.2, 4.2) + 2.6, F = x.pics(r), hs = () => th + 1.6 + part.reduce((s, p) => s + p.h + 1.1, 0) + 3, h0 = hs();
    /* the pictures of the drawings in two columns over the whole width, each in the column that is shorter; one alone is a little larger. They are made smaller when the point does not fit on a page otherwise */
    if (F.length) for (const max of [64, 54, 45, 37, 30]) { const cw = F.length > 1 ? (CW - GAP) / 2 : 116, Y = [0, 0], G = []; font(false, 7.4);
      for (const [b, w, h, d, c] of F) { const ph = Math.min(cw * h / w, F.length > 1 ? max : max * 1.25), k = F.length > 1 && Y[1] < Y[0] - 1 ? 1 : 0, t = wrap(d + (c ? ': ' + c : ''), cw - 1); G.push({ b, t, ph, pw: ph * w / h, x0: L + k * (cw + GAP), y0: Y[k] }); Y[k] += ph + t.length * 3.1 + 2.6; }
      const H = Math.max(...Y); if (h0 + H + 1.1 > BOT - TOP - 9 && max > 30) continue; font(false);
      part.splice(at, 0, { h: H, draw(t) { for (const g of G) { const v = t + .6 + g.y0; doc.addImage(g.b, 'PNG', g.x0, v, g.pw, g.ph, 'p' + np++, 'FAST'); doc.setDrawColor(170); doc.setLineWidth(.15); doc.rect(g.x0, v, g.pw, g.ph); font(false, 7.4, 70); doc.text(g.t, g.x0 + .3, v + g.ph + 3, { lineHeightFactor: 1.19 }); } font(false); } }); break; }
    const h = hs();
    return { h, draw() {
      doc.setFillColor(243, 245, 249); doc.rect(L, y, CW, th, 'F'); font(true, 9.8); doc.text(n(r.n), L + 9, y + 4.6, { align: 'right' }); doc.text(title, L + 12, y + 4.6);
      let t = y + th + 1.6; for (const p of part) { if (p.draw) { p.draw(t); t += p.h + 1.1; continue; } font(false, 7.8, 105); doc.text(p.label, L + 1, t + 2.9); font(false);
        p.lines.forEach((l, i) => { const v = t + 3;
          if (typeof l === 'string') doc.text(l, X, v + i * LH);
          else if (p.lines === P) { if (l[0]) doc.text(l[0], X, v + i * LH); if (l[1]) { font(true); doc.text(l[1], X + c2, v + i * LH); font(false); } }
          else { if (l[0]) doc.text(l[0], X, v + i * LH); if (l[1]) { font(false, FS, 90); doc.text(l[1], X + l[2], v + i * LH); font(false); } } }); t += p.h + 1.1; }
      y += h; } };
  }

  /* ----- the points, under the unit and building they belong to ----- */
  let last = null;
  for (const r of x.rows) { const g = x.group(r), b = point(r), head = g && g !== last;
    if (y + (head ? 10 : 0) + b.h > BOT) page();
    if (head) { last = g; const c = x.rows.filter(q => x.group(q) === g).length; doc.setFillColor(222, 228, 238); doc.setDrawColor(0); doc.setLineWidth(.2); doc.rect(L, y, CW, 7, 'FD'); font(true, 11); doc.text(g.toUpperCase(), L + 2, y + 4.9); font(false, 8.5); doc.text(c + (c === 1 ? ' point' : ' points'), R - 2, y + 4.7, { align: 'right' });
      if (doc.outline) doc.outline.add(null, g, { pageNumber: doc.getNumberOfPages() }); y += 9; }
    b.draw(); }
  return doc;
}
