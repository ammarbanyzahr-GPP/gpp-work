// GPP Work · measuring on a drawing (computer only). Loaded by index.html the first time Measure is pressed in the drawing viewer.
// Ammar 24 Dec: "when opening a drawing in the app in the computer, add tools that allow the user pan and measure distance, pan is active by default".
//
// One sheet can hold a plan at 1:100 beside details at 1:20 and others that are not to scale, and a wrong distance on site is worse than none. So the scale is
// never taken from the title block alone. The sheet's own lines and texts are read, and every printed dimension whose dimension line can be found (a number, the line under
// it, the two extension lines across its ends) gives the scale at that spot: 6000 over 60 mm of paper is 1:100. A measurement takes the scale of the dimensions around it
// and compares it with the scale printed under the view:
//   checked  the printed dimensions around the points agree on it
//   printed  only written on the sheet, there was no dimension near enough to check it with
//   unsure   views of different scales meet there: the user picks, no distance is shown before that
//   nts      the view is marked not to scale, or its dimensions do not fit its lines
//   none     no scale could be read (scans, sheets without a title block): the user sets it with one known dimension
//   user     set or picked by the user at that spot
// Everything below is in page units: points (1/72 inch) from the sheet's top left corner, y down. K turns them into millimetres of paper.

export const K = 25.4 / 72;
const NICE = [1, 2, 5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 80, 100, 125, 150, 200, 250, 300, 400, 500, 600, 750, 800, 1000, 1250, 1500, 2000, 2500, 5000];

/* ---------- reading a sheet ---------- */
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

// every drawn line as x0,y0,x1,y1,curve (1 = a piece of a curve: good to snap onto, but its ends are not corners)
function linesOf(ops, O, view) {
  let M = view.slice(); const st = [], S = [], seg = (a, b, c, d, k) => { if (Math.abs(a - c) + Math.abs(b - d) > .05) S.push(a, b, c, d, k); };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const f = ops.fnArray[i], a = ops.argsArray[i];
    if (f === O.save) st.push(M);
    else if (f === O.restore || f === O.paintFormXObjectEnd || f === O.endAnnotation) { if (st.length) M = st.pop(); }
    else if (f === O.transform) M = mul(M, a);
    else if (f === O.paintFormXObjectBegin) { st.push(M); if (a && a[0]) M = mul(M, a[0]); }
    else if (f === O.beginAnnotation) { st.push(M); if (a[2]) M = mul(M, a[2]); if (a[3]) M = mul(M, a[3]); }
    else if (f === O.constructPath) {
      const next = ops.fnArray[i + 1]; if (next === O.clip || next === O.eoClip || next === O.endPath) continue;/* only clips, nothing drawn */
      const v = a[1], T = (p, q) => [M[0] * p + M[2] * q + M[4], M[1] * p + M[3] * q + M[5]]; let k = 0, x = 0, y = 0, sx = 0, sy = 0;
      for (const c of a[0]) {
        if (c === O.moveTo) { [x, y] = T(v[k], v[k + 1]); k += 2; sx = x; sy = y; }
        else if (c === O.lineTo) { const [p, q] = T(v[k], v[k + 1]); k += 2; seg(x, y, p, q, 0); x = p; y = q; }
        else if (c === O.curveTo || c === O.curveTo2 || c === O.curveTo3) {
          let c1, c2, e; if (c === O.curveTo) { c1 = T(v[k], v[k + 1]); c2 = T(v[k + 2], v[k + 3]); e = T(v[k + 4], v[k + 5]); k += 6; }
          else if (c === O.curveTo2) { c1 = [x, y]; c2 = T(v[k], v[k + 1]); e = T(v[k + 2], v[k + 3]); k += 4; }
          else { c1 = T(v[k], v[k + 1]); e = c2 = T(v[k + 2], v[k + 3]); k += 4; }
          let px = x, py = y; for (let j = 1; j <= 8; j++) { const t = j / 8, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t, nx = w0 * x + w1 * c1[0] + w2 * c2[0] + w3 * e[0], ny = w0 * y + w1 * c1[1] + w2 * c2[1] + w3 * e[1]; seg(px, py, nx, ny, 1); px = nx; py = ny; }
          x = e[0]; y = e[1];
        }
        else if (c === O.closePath) { seg(x, y, sx, sy, 0); x = sx; y = sy; }
        else if (c === O.rectangle) { const p = v[k], q = v[k + 1], w = v[k + 2], h = v[k + 3]; k += 4; const A = T(p, q), B = T(p + w, q), C = T(p + w, q + h), D = T(p, q + h); seg(...A, ...B, 0); seg(...B, ...C, 0); seg(...C, ...D, 0); seg(...D, ...A, 0); x = sx = A[0]; y = sy = A[1]; }
      }
    }
  }
  return new Float32Array(S);
}

// texts with their start point, reading direction (ux,uy) and the direction out of their feet (vx,vy = up)
export function textsOf(tc, view) {
  const out = []; for (const t of tc.items) { if (!t.str || !t.str.trim()) continue; const m = mul(view, t.transform), h = Math.hypot(m[2], m[3]) || 1, l = Math.hypot(m[0], m[1]) || 1; out.push({ s: t.str.trim(), x: m[4], y: m[5], w: t.width, h: t.height || h, ux: m[0] / l, uy: m[1] / l, vx: m[2] / h, vy: m[3] / h }); }
  return out;
}

// the lines sorted into 24-point squares, so looking around a point does not go through a million of them
function gridOf(S, w, h) {
  const c = 24, nx = Math.ceil(w / c) + 1, ny = Math.ceil(h / c) + 1, N = S.length / 5, cnt = new Uint32Array(nx * ny + 1), cl = (v, m) => v < 0 ? 0 : v >= m ? m - 1 : v;
  const walk = (i, cb) => {
    const x0 = S[i], y0 = S[i + 1], x1 = S[i + 2], y1 = S[i + 3], a = cl(Math.floor(Math.min(x0, x1) / c), nx), b = cl(Math.floor(Math.max(x0, x1) / c), nx), d = cl(Math.floor(Math.min(y0, y1) / c), ny), e = cl(Math.floor(Math.max(y0, y1) / c), ny);
    if (a === b || d === e) { for (let q = d; q <= e; q++) for (let p = a; p <= b; p++) cb(q * nx + p); return; }
    const k = (x1 - x0) / (y1 - y0);/* slanted: only the squares it passes, row by row */
    for (let q = d; q <= e; q++) { let u = x0 + (q * c - y0) * k, v = u + c * k; if (u > v) [u, v] = [v, u]; for (let p = cl(Math.floor(Math.max(Math.min(x0, x1), u) / c), nx), z = cl(Math.floor(Math.min(Math.max(x0, x1), v) / c), nx); p <= z; p++) cb(q * nx + p); }
  };
  for (let i = 0; i < N; i++) walk(i * 5, k => cnt[k + 1]++); for (let k = 0; k < nx * ny; k++) cnt[k + 1] += cnt[k];
  const at = cnt.slice(), L = new Uint32Array(cnt[nx * ny]); for (let i = 0; i < N; i++) walk(i * 5, k => { L[at[k]++] = i * 5; });
  return (x0, y0, x1, y1) => { const s = new Set(); for (let q = cl(Math.floor(y0 / c), ny), e = cl(Math.floor(y1 / c), ny); q <= e; q++) for (let p = cl(Math.floor(x0 / c), nx), b = cl(Math.floor(x1 / c), nx); p <= b; p++) for (let k = q * nx + p, j = cnt[k]; j < cnt[k + 1]; j++) s.add(L[j]); return s; };
}

// the millimetres a dimension text stands for, 0 when it is not one
function mmOf(s) {
  s = s.replace(/\s+/g, ''); let m = /^\(?(?:[LHW]=)?(\d{1,3}(?:,\d{3})+|\d{2,6})(?:\.0+)?\)?(?:\(TYP\.?\))?$/i.exec(s); if (m) return +m[1].replace(/,/g, '');
  m = /^\d+[xX×@*]\d+=\(?(\d{3,6})\)?$/.exec(s); return m ? +m[1] : 0;
}

// dimensions: number, dimension line under it, extension lines across both ends. L = the lengths the two ends can give
function dimsOf(S, near, T) {
  const out = [];
  for (const t of T) {
    const v = mmOf(t.s); if (!v) continue; const cx = t.x + t.ux * t.w / 2, cy = t.y + t.uy * t.w / 2, R = t.h * 1.3 + 2, C = [];
    for (const i of near(cx - R, cy - R, cx + R, cy + R)) {
      if (S[i + 4]) continue; const dx = S[i + 2] - S[i], dy = S[i + 3] - S[i + 1], l = Math.hypot(dx, dy); if (l < 1.5 || Math.abs(dx * t.ux + dy * t.uy) / l < .9998) continue;
      const rx = cx - S[i], ry = cy - S[i + 1], al = (rx * dx + ry * dy) / l, up = rx * t.vx + ry * t.vy; if (up >= -.2 * t.h && up <= 1.1 * t.h && al >= -1 && al <= l + 1) C.push([up, i]);
    }
    C.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0])); const done = [];
    for (const [up, i] of C.slice(0, 6)) {
      const ox = cx - t.vx * up, oy = cy - t.vy * up, al = j => (S[j] - ox) * t.ux + (S[j + 1] - oy) * t.uy, ac = j => (S[j] - ox) * t.vx + (S[j + 1] - oy) * t.vy;
      let a = al(i), b = al(i + 2); if (a > b) [a, b] = [b, a]; if (done.some(d => Math.abs(d[0] - a) < .1 && Math.abs(d[1] - b) < .1)) continue; done.push([a, b]);
      // the line is drawn between the arrow heads, so the extension line stands a few points past its end
      const ends = (q, sg) => {
        const px = ox + t.ux * q, py = oy + t.uy * q, H = new Set(); for (const j of near(px - 13, py - 13, px + 13, py + 13)) {
          if (S[j + 4]) continue; const ex = S[j + 2] - S[j], ey = S[j + 3] - S[j + 1], el = Math.hypot(ex, ey); if (el < 2.5 || Math.abs(ex * t.ux + ey * t.uy) / el > .02) continue;
          const p0 = ac(j), p1 = ac(j + 2); if (Math.min(p0, p1) > .3 || Math.max(p0, p1) < -.3) continue; const d = (al(j) - q) * sg; if (d > -1.5 && d < 12) H.add(+d.toFixed(2));
        } return [...H].sort((x, y) => x - y).slice(0, 4);
      };
      const A = ends(a, -1), B = ends(b, 1), L = []; for (const p of A) for (const q of B) if (b - a + p + q >= 12) L.push([b - a + p + q, a - p, b + q]);
      if (L.length) out.push({ v, x: ox, y: oy, ux: t.ux, uy: t.uy, L }); if (done.length > 1) break;
    }
  }
  return out;
}

// scales written under the views ("SCALE 1:50", "(SCALE NTS)", "DETAIL 2 1:50") and in the title block. s = 0: not to scale. A lone "1:250" is a pipe slope and is left out.
export function labelsOf(T, w, h) {
  const all = [], N = '1\\s*[:：]\\s*(\\d+)', isN = /(?<![A-Z])N\.?\s?T\.?\s?S(?![A-Z])|NO SCALE|NOT TO SCALE/;
  const F = T.filter(t => t.ux > .95 && !/slop|sand|mortar|cement|grout/i.test(t.s));
  const w0 = T.find(t => /^Scale\s*:$/.test(t.s) && t.x > w * .6 && t.y > h * .6); let title = null;/* the title block's own */
  for (const t of F) {
    const add = (s, x = t.x + t.w / 2) => { if (s === 1) return; if (t === w0) title = s; else all.push({ x, y: t.y, s }); };
    const m = new RegExp('SCALE\\s*[-:=：]?\\s*' + N, 'i').exec(t.s) || new RegExp('(?:DETAIL|SECTION|PLAN|ELEVATION|VIEW|TYPE).*\\b' + N + '\\s*\\)?$', 'i').exec(t.s) || new RegExp('^\\(' + N + '\\)$').exec(t.s);
    if (m) { add(+m[1]); continue; } if (isN.test(t.s)) { add(0); continue; }
    if (!/SCALE\s*[:：=]?\s*$/i.test(t.s)) continue;
    let b = null, bd = 60; for (const o of F) { const d = o.x - t.x - t.w; if (Math.abs(o.y - t.y) < t.h * .6 && d > -2 && d < bd && (/^1\s*[:：]\s*\d/.test(o.s) || /^N\.?T\.?S/.test(o.s))) { b = o; bd = d; } }
    if (b) { const q = new RegExp(N).exec(b.s); add(q ? +q[1] : 0, (t.x + b.x + b.w) / 2); }
  }
  // the word "Scale:" in the title block is 11.88 points high on a sheet in its own size. Many PDFs were plotted smaller to fit the paper (244611 at 80 %, 235123 at 96 %, others 1 %)
  // or larger (230003): the height of that word tells by how much, and z puts every length back to the size the written scales are meant for
  const z0 = w0 ? 11.88 / w0.h : 0, z = Math.abs(z0 - 1) < .004 ? 1 : z0, full = z > .4 && z < 2.5;
  return { views: all, title, full, z: full ? z : 1 };
}

// Site plans carry few dimensions but many plant coordinates: "N. 1816.000" on a line across the sheet, "E. 1491.355" along one that goes up. Two of them give a scale too.
// Returns the places of the coordinates that all fit one scale (plant north up), or nothing. A coordinate written at the end of a leader fits nothing and drops out.
export function coordsOf(S, near, T, printed, z) {
  const N = new Map(), E = new Map(); for (const t of T) {
    const m = /(?:^|[^A-Z])([EN])\s*[.=:]?\s*(\d{3,4}(?:\.\d{1,3})?)$/.exec(t.s), up = Math.abs(t.uy) > .99; if (!m || (m[1] === 'E') !== up || !up && t.ux < .99) continue;
    // the lines the text can stand on or hang under
    const x = t.x + t.ux * t.w / 2, y = t.y + t.uy * t.w / 2, r = t.w / 2 + 20, h = Math.max(t.h * 2.2, 10), at = new Set(); for (const i of near(up ? x - h : x - r, up ? y - r : y - h, up ? x + h : x + r, up ? y + r : y + h)) {
      if (S[i + 4]) continue; const dx = Math.abs(S[i + 2] - S[i]), dy = Math.abs(S[i + 3] - S[i + 1]), l = up ? dy : dx; if (l < 8 || (up ? dx : dy) > .02 * l) continue; const q = up ? S[i] : -S[i + 1], a = up ? S[i + 1] : S[i], b = up ? S[i + 3] : S[i + 2], c = up ? y : x;
      if (Math.abs(q - (up ? x : -y)) <= h && Math.min(a, b) < c + r && Math.max(a, b) > c - r) at.add(Math.round(q * 4) / 4); }
    if (at.size && at.size < 30) (up ? E : N).set(m[2] + '@' + Math.round(up ? x : y), { v: +m[2], at: [...at], x, y });
  }
  const fit = (M, s) => { const L = [...M.values()]; let best = []; for (const a of L) for (const p of a.at) { const f = new Map([[a.v, [a, p]]]); for (const b of L) { if (f.has(b.v)) continue; const w = p + (b.v - a.v) * 1000 / (K * s * z), q = b.at.find(q => Math.abs(q - w) < .8); if (q !== undefined) f.set(b.v, [b, q]); } if (f.size > best.length) best = [...f.values()]; } const p = best.map(b => b[1]); return best.length > 1 && Math.max(...p) - Math.min(...p) > 150 ? best.map(b => b[0]) : []; };
  const R = NICE.filter(s => s >= 50).map(s => { const n = fit(N, s), e = fit(E, s); return { s, n: Math.max(0, n.length - 1) + Math.max(0, e.length - 1), L: [...n, ...e] }; }).sort((a, b) => b.n - a.n), [a, b] = R;
  return a.n > b.n && (a.n >= 4 && b.n <= a.n / 2 && a.s <= 1000 || a.n >= 2 && printed.has(a.s)) ? { s: a.s, n: a.n, L: a.L.map(q => [q.x, q.y]) } : null;
}

// the scale each dimension stands for, and the scales that are really used on this sheet
export function judge(sh) {
  const cnt = new Map(), val = new Map(), pr = new Set(sh.views.map(l => l.s)); if (sh.title) pr.add(sh.title);
  for (const d of sh.D) {
    d.s = 0; d.c = []; for (const [L, a, b] of d.L) { const s = d.v / (L * K * sh.z); for (const n of NICE) { const e = Math.abs(s / n - 1); if (e < Math.max(.003, .2 / L)) d.c.push([e * L, n, a, b]); } }
    d.c.sort((p, q) => p[0] - q[0]); d.a = d.c.length ? d.c[0][2] : d.L[0][1]; d.b = d.c.length ? d.c[0][3] : d.L[0][2]; d.len = d.L[0][0]; if (d.c.length) { const s = d.c[0][1]; cnt.set(s, (cnt.get(s) || 0) + 1); if (!val.has(s)) val.set(s, new Set()); val.get(s).add(d.v); }
  }
  // a scale that is not written on the sheet needs several different dimensions behind it: one overwritten number repeated ten times fits some scale by chance
  const sum = [...cnt.values()].reduce((a, b) => a + b, 0); sh.used = new Set([...cnt].filter(([s, n]) => pr.has(s) ? n >= 2 : s < 5 || s > 500 ? false : n >= 6 && n >= sum * .25 && val.get(s).size > 3 || !pr.size && n >= 4 && n >= sum * .7 && val.get(s).size > 2).map(x => x[0]));
  if (sh.C) sh.used.add(sh.C.s);
  for (const d of sh.D) { const c = d.c.find(c => sh.used.has(c[1])); if (c) { d.s = c[1]; d.a = c[2]; d.b = c[3]; }
    // odd: a real dimension (a number in a table or a list is none) that fits no scale in use, not even roughly. A few per cent off is a view drawn a little loosely, not another scale
    const q = d.v / (d.len * K * sh.z); d.odd = !d.s && d.len >= 20 && q > 2 && !d.L.some(([L]) => [...sh.used].some(s => Math.abs(d.v / (L * K * sh.z) / s - 1) < .12)); }
  // the last tenths of a per cent (244602: 0.27 %, 10 cm in 39 m) show in the long dimensions. f: what to multiply a length on this sheet by
  const f = sh.D.filter(d => d.s && d.b - d.a > 100).map(d => d.v / ((d.b - d.a) * K * d.s)).sort((a, b) => a - b); sh.f = f.length > 4 ? f[f.length >> 1] : sh.z; if (Math.abs(sh.f - 1) < .0005) sh.f = 1;
  return sh;
}

export function sheetFrom(S, T, w, h) { const near = gridOf(S, w, h), sh = { S, near, w, h, D: dimsOf(S, near, T), user: [] }; Object.assign(sh, labelsOf(T, w, h)); sh.C = coordsOf(S, near, T, new Set([sh.title, ...sh.views.map(l => l.s)]), sh.z); return judge(sh); }
export async function readSheet(pdfjs, page) {
  const vp = page.getViewport({ scale: 1 }), [ops, tc] = await Promise.all([page.getOperatorList(), page.getTextContent()]);
  return sheetFrom(linesOf(ops, pdfjs.OPS, vp.transform), textsOf(tc, vp.transform), vp.width, vp.height);
}

/* ---------- the scale at a place ---------- */
const toDim = (d, x, y) => { const t = Math.max(d.a, Math.min(d.b, (x - d.x) * d.ux + (y - d.y) * d.uy)); return Math.hypot(d.x + d.ux * t - x, d.y + d.uy * t - y); };
// skip: dimensions left out (only for testing the rule against the dimensions themselves)
export function scaleAt(sh, x, y, skip) {
  const opts = [...new Set([...sh.used, ...sh.views.map(l => l.s), sh.title, ...sh.user.map(u => u.s)])].filter(Boolean).sort((a, b) => a - b), R = (s, how) => ({ s, how, opts });
  let u = null, ur = 1e9; for (const p of sh.user) { const r = Math.hypot(p.x - x, p.y - y); if (r < ur) { ur = r; u = p; } } if (u && (ur < 90 || !sh.used.size)) return R(u.s, 'user');
  let lb = null, lm = 1e9; for (const l of sh.views) { const dy = l.y - y; if (dy < -12) continue; const m = dy + Math.abs(l.x - x); if (m < lm) { lm = m; lb = l; } }/* the title stands under its view */
  const L = lb ? lb.s : null; if (!sh.used.size) return L ? sh.full ? R(L, 'printed') : R(0, 'none') : L === 0 ? R(0, 'nts') : sh.title && sh.full ? R(sh.title, 'printed') : R(0, sh.title === 0 ? 'nts' : 'none');
  const N = []; for (const d of sh.D) { if (skip && skip(d, toDim(d, x, y))) continue; if (d.s || d.odd) N.push([toDim(d, x, y), d.s, d.v]); } if (sh.C) for (const [cx, cy] of sh.C.L) N.push([Math.hypot(cx - x, cy - y), sh.C.s, cx + cy]);
  N.sort((a, b) => a[0] - b[0]); const w = r => 1 / (r + 20), A = N.slice(0, 6), all = A.reduce((p, n) => p + w(n[0]), 0), bad = A.reduce((p, n) => p + (n[1] ? 0 : w(n[0])), 0) / (all || 1);
  const g = N.filter(n => n[1]).slice(0, 6), W = new Map(); let sum = 0; for (const [r, s] of g) { W.set(s, (W.get(s) || 0) + w(r)); sum += w(r); }
  const top = [...W].sort((a, b) => b[1] - a[1])[0], most = top && top[1] / sum >= .8, r0 = g.length ? g[0][0] : 1e9;
  if (bad > .5) return R(0, L === 0 ? 'nts' : 'unsure');/* the dimensions around do not fit any scale in use: a view out of scale */
  if (L === 0 && !(r0 <= 40 && most)) return R(0, 'nts');
  if (!top) return R(0, 'unsure');
  const s = top[0], one = new Set([...sh.used, ...sh.views.map(l => l.s).filter(Boolean)]).size === 1, by = g.filter(n => n[1] === s && n[0] <= 150);
  if (most && L === s && r0 > 150 && !one) return R(s, 'printed');/* nothing near enough to call it checked */
  if (one || most && (L === s || r0 <= 60 && by.length >= (L ? 3 : 2) && new Set(by.map(n => n[2])).size > 1)) return R(s, 'checked');
  return R(0, 'unsure');
}
// a measurement belongs to one view: what is certain at one end holds for the other, two different scales mean two views
export function scaleOf(sh, a, b) {
  const q = [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b].map(p => scaleAt(sh, p.x, p.y)), sure = q.filter(r => r.s), S = new Set(sure.map(r => r.s)), opts = q[0].opts, has = h => q.some(r => r.how === h);
  if (S.size === 1 && !has('nts')) return { s: sure[0].s, how: ['user', 'checked', 'printed'].find(h => sure.some(r => r.how === h)), opts };
  return { s: 0, how: S.size ? 'unsure' : has('nts') ? 'nts' : has('none') ? 'none' : 'unsure', opts };
}

/* ---------- a point under the pointer: corners first, then crossings, then the nearest line. from: the first point, so the second can land square across from it ---------- */
export function snapTo(sh, x, y, r, from) {
  const { S } = sh, L = [], R = r + 12, I = [...sh.near(x - R, y - R, x + R, y + R)]; let best = null, bd = r; const E = [];
  for (const i of I) {
    const x0 = S[i], y0 = S[i + 1], dx = S[i + 2] - x0, dy = S[i + 3] - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy))), px = x0 + t * dx, py = y0 + t * dy, d = Math.hypot(px - x, py - y); if (d < r) L.push([d, px, py, i]);
    if (S[i + 4]) continue; for (const k of [0, 2]) { const e = Math.hypot(S[i + k] - x, S[i + k + 1] - y); if (e < R) E.push([e, i, k]); }
  }
  // a dimension line stops at the foot of its arrow head, 2.5 mm short of the extension line: the point wanted is the tip, never the foot or its corners
  const H = [], F = []; for (const i of I) { const l = Math.hypot(S[i + 2] - S[i], S[i + 3] - S[i + 1]); if (l > 3 && l < 12 && !S[i + 4]) F.push([i, l]); }
  if (F.length < 400) for (let a = 0; a < F.length; a++) for (let b = a + 1; b < F.length; b++) {
    const [i, l] = F[a], [j, m] = F[b]; if (Math.abs(l - m) > .05 * l) continue; for (const k of [0, 2]) for (const n of [0, 2]) {
      if (Math.abs(S[i + k] - S[j + n]) + Math.abs(S[i + k + 1] - S[j + n + 1]) > .2) continue; const p = i + 2 - k, q = j + 2 - n, w = Math.hypot(S[p] - S[q], S[p + 1] - S[q + 1]) / l; if (w > .12 && w < .6) H.push([S[i + k], S[i + k + 1], [S[p], S[p + 1]], [S[q], S[q + 1]], [(S[p] + S[q]) / 2, (S[p + 1] + S[q + 1]) / 2]]); } }
  for (const [e, i, k] of E) { let x1 = S[i + k], y1 = S[i + k + 1], d = e; for (const h of H) if (h.slice(2).some(q => Math.abs(q[0] - x1) + Math.abs(q[1] - y1) < .4)) { [x1, y1] = h; d = Math.hypot(x1 - x, y1 - y); break; } if (d < bd) { bd = d; best = { x: x1, y: y1, k: 'end' }; } }
  if (from) for (const [, , , i] of L) {
    if (S[i + 4] || Math.hypot(S[i + 2] - S[i], S[i + 3] - S[i + 1]) < 12) continue; const dx = S[i + 2] - S[i], dy = S[i + 3] - S[i + 1], t = ((from.x - S[i]) * dx + (from.y - S[i + 1]) * dy) / (dx * dx + dy * dy); if (t < 0 || t > 1) continue; const px = S[i] + t * dx, py = S[i + 1] + t * dy, d = Math.hypot(px - x, py - y) * .7; if (d < bd && Math.hypot(px - from.x, py - from.y) > r) { bd = d; best = { x: px, y: py, k: 'perp' }; }
  }
  if (best && bd < r * .8 || !L.length) return best; L.sort((a, b) => a[0] - b[0]);
  const N = L.filter(l => !S[l[3] + 4]).slice(0, 24); for (let a = 0; a < N.length; a++) for (let b = a + 1; b < N.length; b++) {
    const i = N[a][3], j = N[b][3], ax = S[i + 2] - S[i], ay = S[i + 3] - S[i + 1], bx = S[j + 2] - S[j], by = S[j + 3] - S[j + 1], q = ax * by - ay * bx; if (Math.abs(q) < .05 * Math.hypot(ax, ay) * Math.hypot(bx, by)) continue;
    const u = ((S[j] - S[i]) * by - (S[j + 1] - S[i + 1]) * bx) / q, w = ((S[j] - S[i]) * ay - (S[j + 1] - S[i + 1]) * ax) / q; if (u < 0 || u > 1 || w < 0 || w > 1) continue; const px = S[i] + u * ax, py = S[i + 1] + u * ay, d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = { x: px, y: py, k: 'cross' }; } }
  return best || (L[0][0] < r * .7 ? { x: L[0][1], y: L[0][2], k: 'line' } : null);
}

// as fine as the paper allows: a sheet is exact to about 0.05 mm, which is 5 mm of concrete at 1:100
export function fmt(mm, s) {
  if (s > 250) return (Math.round(mm / 50) * .05).toFixed(2) + ' m'; const q = s <= 25 ? 1 : s <= 100 ? 5 : 10; return (Math.round(mm / q) * q).toLocaleString('en-US') + ' mm';
}
export const scaleFrom = (mm, len) => { const s = mm / (len * K), n = NICE.find(n => Math.abs(s / n - 1) < .01); return n || +s.toPrecision(4); };

/* ---------- the tool ---------- */
const CSS = `.dvmo{position:absolute;inset:0;z-index:2;pointer-events:none}.dvmo svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}.dvmo line{vector-effect:non-scaling-stroke;stroke:#1d5fe0;stroke-width:2;stroke-linecap:round}.dvmo line.pt{stroke-width:9}.dvmo line.halo{stroke:#fff;stroke-width:5;opacity:.8}.dvmo .q line:not(.halo){stroke:#b45309}
.dvmo b{position:absolute;transform:translate(-50%,-150%);background:#1d5fe0;color:#fff;font:700 13px/1.25 "Red Hat Display",system-ui,sans-serif;padding:3px 9px;border-radius:7px;white-space:nowrap;box-shadow:0 1px 5px rgba(5,12,30,.35);font-variant-numeric:tabular-nums}.dvmo b small{font-weight:600;font-size:11px;opacity:.85;margin-left:6px}.dvmo b.q{background:#b45309}.dvmo b.old{opacity:.75}.dvmo b.low{transform:translate(-50%,50%)}
.dvmo i{position:absolute;width:11px;height:11px;margin:-7.5px 0 0 -7.5px;border:2px solid #0a9d58;background:rgba(255,255,255,.6)}.dvmo i.line{border-radius:50%}.dvmo i.cross{transform:rotate(45deg)}
#dvm{position:absolute;left:20px;right:20px;bottom:18px;width:fit-content;max-width:760px;margin:0 auto;z-index:3;display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:8px 12px;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:12px;box-shadow:var(--sh);padding:9px 12px;font-size:13.5px;line-height:1.35}#dvm[hidden]{display:none}
#dvm strong{font:700 19px/1.1 "Red Hat Display",system-ui,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap}#dvm .q{color:light-dark(#9a4a06,#fbbf6b)}#dvm small{color:var(--mute);font-size:12px;flex-basis:100%;text-align:center}
#dvm button{border:1px solid var(--line);background:var(--bg);color:var(--ink);font:inherit;font-weight:600;height:32px;padding:0 11px;border-radius:9px;cursor:pointer;white-space:nowrap}#dvm button:hover{border-color:var(--acc)}#dvm button:focus-visible,#dvm input:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
#dvm form{display:flex;align-items:center;gap:6px;margin:0}#dvm input{width:86px;height:32px;box-sizing:border-box;border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:9px;padding:0 8px;font:inherit;font-variant-numeric:tabular-nums}
#dvb.meas,#dvb.meas .pg{cursor:crosshair}`;

// c: { box: the scrolling area, host: the viewer, pages: its list of open sheets [{pg, vp, el}], name(): which drawing is open, pdfjs() }
export function create(c) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const bar = document.createElement('div'); bar.id = 'dvm'; bar.hidden = true; bar.setAttribute('role', 'status'); c.host.append(bar);
  const mine = new Map();/* scales the user gave, per drawing and sheet, until the app is reloaded */ let on = false, M = [], cur = null, open = null, asked = false, down = null, raf = 0, last = null, sheets = [];
  const NS = 'http://www.w3.org/2000/svg', len = m => Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y);

  function sheet(p) {
    if (p.ms) return p.ms; p.ms = readSheet(c.pdfjs(), p.pg).then(sh => {
      const k = c.name() + '#' + c.pages.indexOf(p); if (!mine.has(k)) mine.set(k, []); sh.user = mine.get(k); p.sh = sh; sheets = [...sheets.filter(q => q !== p), p]; if (sheets.length > 3) { const o = sheets.shift(); o.ms = o.sh = null; }/* a big sheet holds a million lines: keep the last three */
      for (const m of M) if (m.p === p && !m.how) resolve(m); draw(p); show(); return sh;
    }).catch(() => { p.ms = null; }); return p.ms;
  }
  function resolve(m) { const r = m.p.sh && len(m) > .5 ? scaleOf(m.p.sh, m.a, m.b) : null; m.f = m.p.sh ? m.p.sh.f : 1; m.s = r ? r.s : 0; m.how = r ? r.how : ''; m.opts = r ? r.opts : []; }
  const text = m => m.s ? fmt(len(m) * K * m.s * m.f, m.s) : '';

  /* what is drawn over the sheet: positions in per cent, so it follows every zoom by itself */
  function layer(p) { if (!p.mo || p.mo.parentNode !== p.el) { p.mo = document.createElement('div'); p.mo.className = 'dvmo'; p.el.append(p.mo); } return p.mo; }
  function draw(p, snap) {
    const o = layer(p), W = p.vp.width, H = p.vp.height, svg = document.createElementNS(NS, 'svg'), out = [svg]; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
    const put = (n, x, y) => { n.style.left = x / W * 100 + '%'; n.style.top = y / H * 100 + '%'; out.push(n); };
    for (const m of open && open.p === p ? [...M, open] : M) {
      if (m.p !== p) continue; const g = document.createElementNS(NS, 'g'), ln = (a, b, k) => { const l = document.createElementNS(NS, 'line'); l.setAttribute('x1', a.x); l.setAttribute('y1', a.y); l.setAttribute('x2', b.x); l.setAttribute('y2', b.y); if (k) l.setAttribute('class', k); g.append(l); }, q = m.how && (!m.s || m.how === 'printed');
      if (q) g.setAttribute('class', 'q'); if (m.b) { ln(m.a, m.b, 'halo'); ln(m.a, m.b); ln(m.b, m.b, 'pt'); } ln(m.a, m.a, 'pt'); svg.append(g); if (!m.b || len(m) < .5) continue;
      const b = document.createElement('b'), s = document.createElement('small'); b.textContent = m.s ? text(m) : m.how ? 'Scale?' : '…'; if (m.s) { s.textContent = '1:' + m.s + (m.how === 'printed' ? ', not checked' : ''); b.append(s); } if (q) b.className = 'q'; if (m !== cur && m !== open) b.classList.add('old'); if (m.a.y + m.b.y < H * .08) b.classList.add('low'); put(b, (m.a.x + m.b.x) / 2, (m.a.y + m.b.y) / 2);
    }
    if (snap) { const i = document.createElement('i'); i.className = snap.k; put(i, snap.x, snap.y); } o.replaceChildren(...out);
  }
  const redraw = () => { for (const p of c.pages) if (p.mo) draw(p); };

  const el = (t, x, k) => { const n = document.createElement(t); if (x) n.textContent = x; if (k) n.className = k; return n; };
  const btn = (x, f) => { const b = el('button', x); b.type = 'button'; b.addEventListener('click', f); return b; };
  function give(m, s) { if (!m.p.sh) { sheet(m.p).then(() => m.p.sh && give(m, s)); return; } const u = m.p.sh.user, t = m.id; for (let i = u.length; i--;)if (u[i].id === t) u.splice(i, 1); for (const q of [m.a, { x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2 }, m.b]) u.push({ x: q.x, y: q.y, s, id: t }); asked = false; resolve(m); m.s = s; m.how = 'user'; draw(m.p); show(); }
  function show() {
    bar.hidden = !on; if (!on) return; const m = cur, out = [];
    if (!m) { const p = last && last.p; out.push(el('span', open ? 'Click the other end. Hold Shift for a level or upright line.' : 'Click the two ends of the distance.')); if (p && p.ms && !p.sh) out.push(el('small', 'Reading the scale of this sheet…')); }
    else if (!m.how) out.push(el('span', 'Reading the scale of this sheet…'));
    else {
      if (m.s) out.push(el('strong', text(m))); const pick = !m.s || asked;
      out.push(el('span', m.how === 'checked' ? `Scale 1:${m.s}, checked against the numbers printed here.` : m.how === 'user' ? `Scale 1:${m.s}, set by you.` : m.how === 'printed' ? `Scale 1:${m.s} as printed on the sheet. No dimension nearby to check it with.` : m.how === 'nts' ? 'This view is not to scale.' : m.how === 'none' ? 'The scale of this sheet could not be read.' : m.opts.length > 1 ? 'Views of different scales meet here. Which one is this?' : 'The dimensions printed here do not fit the scale of the sheet.', m.s && m.how !== 'printed' ? '' : 'q'));
      if (pick) {
        if (m.how !== 'nts' && m.how !== 'none') for (const s of m.opts) if (s !== m.s) out.push(btn('1:' + s, () => give(m, s)));
        const f = el('form'), i = el('input'), l = el('label', 'Real length'); i.id = 'dvml'; l.htmlFor = i.id; i.inputMode = 'decimal'; i.autocomplete = 'off'; i.placeholder = 'mm'; const ok = el('button', 'Set'); ok.type = 'submit'; f.append(l, i, ok); f.title = 'Measure along a dimension that is printed on the drawing, then type its value';
        f.addEventListener('submit', e => { e.preventDefault(); const v = +i.value.replace(/[,\s]/g, '').replace(/mm$/i, ''); if (v > 0 && isFinite(v)) give(m, scaleFrom(v, len(m) * m.f)); else i.focus(); }); out.push(f);
      } else out.push(btn('Change scale', () => { asked = true; show(); }));
      out.push(btn('Clear', clear)); out.push(el('small', pick && !m.s ? 'Or measure along a printed dimension and type its value: that sets the scale here.' : 'A written dimension always comes before a measured one.'));
    }
    bar.replaceChildren(...out);
  }
  function clear() { M = []; cur = open = null; asked = false; redraw(); show(); }

  /* pointer: click both ends, or press, drag and let go */
  function at(e, snap = true) {
    const n = document.elementFromPoint(e.clientX, e.clientY), g = n && n.closest('#dvb .pg'), p = g && c.pages.find(q => q.el === g); if (!p) return null; const r = g.getBoundingClientRect(), k = p.vp.width / r.width; let q = { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }, s = null;
    if (snap && p.sh) { s = snapTo(p.sh, q.x, q.y, 10 * k, open && open.p === p ? open.a : null); if (s) q = { x: s.x, y: s.y }; }
    if (open && open.p === p && e.shiftKey) { q = Math.abs(q.x - open.a.x) > Math.abs(q.y - open.a.y) ? { x: q.x, y: open.a.y } : { x: open.a.x, y: q.y }; if (s && (s.x !== q.x || s.y !== q.y)) s = null; } return { p, q, s };
  }
  let ids = 0;
  function finish(h) { open.b = h.q; if (len(open) < .5) { open.b = null; return; } resolve(open); M.push(open); cur = open; open = null; asked = false; draw(h.p, h.s); show(); const i = !cur.s && cur.how && bar.querySelector('input'); if (i && !cur.opts.length) i.focus(); }
  c.box.addEventListener('pointerdown', e => { if (!on || e.button || e.pointerType === 'touch' || e.target.closest('button,input')) return; const h = at(e); if (!h) return; e.preventDefault(); sheet(h.p); down = { x: e.clientX, y: e.clientY, first: !open || open.p !== h.p }; if (down.first) { const o = open && open.p; open = { id: ++ids, p: h.p, a: h.q, b: null, s: 0, f: 1, how: '' }; cur = null; if (o && o !== h.p) draw(o); draw(h.p, h.s); show(); } });
  addEventListener('pointerup', e => { if (!on || !down || e.button) return; const d = down; down = null; if (!open || d.first && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return; const h = at(e); if (h && h.p === open.p) finish(h); });
  c.box.addEventListener('pointermove', e => { if (!on || e.pointerType === 'touch') return; const ev = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey }; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (!on) return; const h = at(ev), o = last; last = h; if (o && (!h || o.p !== h.p) && o.p.mo && c.pages.includes(o.p)) draw(o.p); if (!h) return; if (!h.p.ms) { sheet(h.p); show(); } if (open && open.p === h.p) { open.b = h.q; resolve(open); } draw(h.p, h.s); if (open) open.b = null; }); });
  c.box.addEventListener('pointerleave', () => { cancelAnimationFrame(raf); if (last && c.pages.includes(last.p)) draw(last.p); last = null; });

  return {
    set(v) { on = v; open = null; c.box.classList.toggle('meas', on); if (on) { const b = c.box.getBoundingClientRect(), mid = c.pages.find(p => { const r = p.el.getBoundingClientRect(); return r.bottom > b.top + b.height / 2; }); if (mid) sheet(mid); } redraw(); show(); },
    esc() { if (!on) return false; if (open) { open = down = null; redraw(); show(); return true; } return false; },/* true: Escape was used up here */
    reset() { on = false; M = []; cur = open = down = last = null; asked = false; sheets = []; c.box.classList.remove('meas'); bar.hidden = true; }
  };
}
