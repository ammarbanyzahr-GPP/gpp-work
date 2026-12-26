// GPP Work · 3D tab.
// The same items, tabs, sub-tabs and tools as the 2D map (index.html), drawn in 3D at their real levels.
// Loaded on first use of the 3D tab: index.html calls create(G3) with a small bridge to the map's own state and functions,
// so status, selection, lasso, photos, pop-ups and GPS are shared and never duplicated.
// World: x = E - E0, y = EL - 100 (finished ground level FGL = EL +100.000), z = -(N - N0). Units are metres.
import * as THREE from './vendor/three/three.module.min.js';

const FGL = 100;
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const elOf = s => { const m = /EL\.?\s*\+?\s*(\d{2,3}\.\d+)/.exec(s || ''); return m ? +m[1] : null; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = z => 'EL +' + z.toFixed(3);

/* ---------- plan geometry helpers (E, N) ---------- */
function clean(r) { const o = []; for (const p of r) { const q = o[o.length - 1]; if (!q || Math.abs(q[0] - p[0]) > 1e-4 || Math.abs(q[1] - p[1]) > 1e-4) o.push(p); }
  if (o.length > 1) { const a = o[0], b = o[o.length - 1]; if (Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4) o.pop(); } return o; }
function area(r) { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s / 2; }
function ccw(r, want) { return (area(r) > 0) === want ? r : r.slice().reverse(); }
// Short name of the equipment a foundation carries, for the see-through text in 3D: [key, text], or null for no text. The eq value is "<name> [<tag no>] [· <part>] [· GTG X]".
// No text for the GTG itself (its train name is already shown) or for pipe supports (not equipment). Footings with the same key and close together share one text.
function eqName(eq) { let t = String(eq || '').trim(), tr = ''; const m = t.match(/\s·\s(GTG [A-Z])$/); if (m) { tr = m[1]; t = t.slice(0, m.index).trim(); }
  t = t.split(/\s·\s/)[0].trim();   // "<equipment> · dyke wall" is a part of that equipment's foundation: same name
  if (!t || /^Gas Turbine Generator/i.test(t) || /pipe support/i.test(t)) return null;
  const R = [[/^Waste Heat Recovery Unit/i, 'WHRU'], [/^WHRU seal air fan/i, 'Seal Air Fan'], [/^Lube Oil Cooler/i, 'Lube Oil Cooler'], [/^Step-up Transformer/i, 'Step-up Transformer'], [/^Bus[- ]duct/i, 'Bus Duct'], [/^CEMS/i, 'CEMS'], [/^Fire & Gas CO2 Container/i, 'CO2 Container'], [/^External Gas Fuel Unit/i, 'Gas Fuel Unit']];
  let s = null; for (const [re, v] of R) if (re.test(t)) { s = v; break; }
  if (!s) { const l = t.match(/^Local Equipment Room\s+(\S+)/i); s = l ? l[1] : t.replace(/\s+\d{2}-[A-Z]{2}-\d{2}-\d{4}([A-Z]?)$/, (x, c) => c ? ' ' + c : ''); }
  return [s + '|' + tr, s]; }
// width of a watermark text in em (bold Arial with the .04em letter spacing of the name styles), measured once per text
const emW = (() => { const m = new Map(); let c; return t => { let w = m.get(t); if (w == null) { try { c = c || document.createElement('canvas').getContext('2d'); c.font = '700 100px Arial,"Liberation Sans",sans-serif'; w = c.measureText(t).width / 100 + t.length * 0.04; } catch (_) { w = t.length * 0.7; } m.set(t, w); } return w; }; })();
// a long name in two lines: the break that gives the narrower pair, never leaving "&", "+" or "/" at the end of the first line
function twoLines(t) { const w = String(t).split(/\s+/); if (w.length < 2) return null; let best = null, bw = 1e9; for (let i = 1; i < w.length; i++) { if (/^[&+\/-]$/.test(w[i - 1])) continue; const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(emW(a), emW(b)); if (m < bw) { bw = m; best = [a, b]; } } return best; }
function box(r) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of r) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; } return [a, b, c, d]; }
function inPoly(x, y, p) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const xi = p[i][0], yi = p[i][1], xj = p[j][0], yj = p[j][1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function cen(r) { let x = 0, y = 0; for (const p of r) { x += p[0]; y += p[1]; } return [x / r.length, y / r.length]; }
// a point safely inside a ring (CCW): middle of the longest edge, pushed 2 cm inward
function inner(r) { let bi = 0, bl = -1; for (let i = 0; i < r.length; i++) { const q = r[(i + 1) % r.length], l = Math.hypot(q[0] - r[i][0], q[1] - r[i][1]); if (l > bl) { bl = l; bi = i; } }
  const p = r[bi], q = r[(bi + 1) % r.length], l = bl || 1; return [(p[0] + q[0]) / 2 - (q[1] - p[1]) / l * 0.02, (p[1] + q[1]) / 2 + (q[0] - p[0]) / l * 0.02]; }
// parallel offset of a CCW ring; d > 0 moves the edges inward. null when the result is not a clean ring.
// an outline with rounded corners made square again: the sides of 0.6 m and more, extended until they meet (null when two sides that follow each other are parallel)
function sharpC(r) { const n = r.length, E = [], o = []; for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l >= 0.6) E.push([a, (b[0] - a[0]) / l, (b[1] - a[1]) / l]); }
  for (let i = 0; i < E.length; i++) { const [a, ux, uy] = E[i], [c, vx, vy] = E[(i + 1) % E.length], x = ux * vy - uy * vx; if (Math.abs(x) < 0.2) return null; const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / x; o.push([a[0] + ux * t, a[1] + uy * t]); } return o; }
function offset(r, d) { const n = r.length, o = []; if (n < 3) return null;
  for (let i = 0; i < n; i++) { const a = r[(i - 1 + n) % n], p = r[i], b = r[(i + 1) % n]; let ax = p[0] - a[0], ay = p[1] - a[1], bx = b[0] - p[0], by = b[1] - p[1]; const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1; ax /= la; ay /= la; bx /= lb; by /= lb;
    const k = 1 + (-ay) * (-by) + ax * bx; if (k < 0.08) o.push([p[0] - ay * d, p[1] + ax * d]); else o.push([p[0] + d * (-ay - by) / k, p[1] + d * (ax + bx) / k]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if ((o[j][0] - o[i][0]) * (r[j][0] - r[i][0]) + (o[j][1] - o[i][1]) * (r[j][1] - r[i][1]) <= 0) return null; }
  const a0 = area(r), a1 = area(o); if (!(a1 > 0) || (d > 0 && a1 >= a0)) return null; return o; }
// False ceiling at level cz inside the outline r: an underside-only sheet (under: 1), and 4 mm lower the bars of its tile grid and the trim along the walls, 24 mm wide.
// G = it.cg says where the grid lies (Ammar 25 Dec: "the false ceiling pattern, is it correct?"; read from the ceiling plans, else set so that each ceiling light fills a tile):
// [[e, n, t]], or in a room with more than one grid [[e, n, t, e0, n0, e1, n1], ...] = boxes that fill the room. e, n = one bar in each direction, t = tile in m, 0 = no tiles in that box.
// Two boxes with different grids have a bar between them.
function ceilP(P, r, cz, G) {
  const w = 0.012, q = box(r), z = { z0: cz - 0.004, z1: cz, under: 1, f: 0.7 }; P.push({ k: 'x', rings: [r], z0: cz, z1: cz + 0.02, under: 1, f: 1.25 });
  const bar = (ax, v, lo, hi) => { const xs = []; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i][ax], b = r[j][ax]; if ((a > v) !== (b > v)) xs.push(r[i][1 - ax] + (v - a) / (b - a) * (r[j][1 - ax] - r[i][1 - ax])); } xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) { const a = Math.max(xs[i], lo), b = Math.min(xs[i + 1], hi); if (b - a >= 0.05) P.push({ k: 'x', rings: [ax ? [[a, v - w], [b, v - w], [b, v + w], [a, v + w]] : [[v - w, a], [v + w, a], [v + w, b], [v - w, b]]], ...z }); } };
  const L = (G || [[0, 0, 0.6]]).map(g => ({ g, b: g.length > 3 ? g.slice(3) : q })), J = [];
  for (const A of L) for (const B of L) for (const ax of [0, 1]) { const v = A.b[ax + 2], lo = Math.max(A.b[1 - ax], B.b[1 - ax], q[1 - ax]), hi = Math.min(A.b[3 - ax], B.b[3 - ax], q[3 - ax]); if (Math.abs(v - B.b[ax]) > 1e-6 || hi - lo < 0.05 || v < q[ax] + 0.05 || v > q[ax + 2] - 0.05 || [0, 1, 2].every(i => A.g[i] === B.g[i])) continue; J.push([ax, v, lo, hi]); bar(ax, v, lo, hi); }
  for (const { g, b } of L) if (g[2] > 0) for (const ax of [0, 1]) { const t = g[2], lo = Math.max(b[1 - ax], q[1 - ax]), hi = Math.min(b[3 - ax], q[3 - ax]), end = Math.min(b[ax + 2], q[ax + 2] - 0.05) - 1e-6;
    for (let k = Math.ceil((Math.max(b[ax], q[ax] + 0.05) - g[ax]) / t - 1e-6), v; (v = g[ax] + k * t) < end; k++) if (!J.some(j => j[0] === ax && Math.abs(j[1] - v) < 0.05 && j[2] <= lo + 0.05 && j[3] >= hi - 0.05)) bar(ax, v, lo, hi); }
  const c = ccw(clean(r), true), o = offset(c, 2 * w); if (o) { P.push({ k: 'x', rings: [c, o], ...z }); return; }   // an outline with jogs smaller than the trim: a strip along each side
  c.forEach((a, i) => { const b = c[(i + 1) % c.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = -(b[1] - a[1]) / l * 2 * w, y = (b[0] - a[0]) / l * 2 * w; if (l >= 0.05) P.push({ k: 'x', rings: [[a, b, [b[0] + x, b[1] + y], [a[0] + x, a[1] + y]]], ...z }); }); }
// even-odd ring soup -> polygons with holes
function nest(rings) { const R = rings.map(r => ccw(clean(r), true)).filter(r => r.length >= 3 && Math.abs(area(r)) > 1e-4).map(r => ({ r, a: Math.abs(area(r)), b: box(r), q: inner(r), d: 0, par: null, h: [] })).sort((x, y) => y.a - x.a);
  for (let i = 0; i < R.length; i++) { const x = R[i]; for (let j = i - 1; j >= 0; j--) { const y = R[j]; if (x.q[0] < y.b[0] || x.q[0] > y.b[2] || x.q[1] < y.b[1] || x.q[1] > y.b[3]) continue; if (inPoly(x.q[0], x.q[1], y.r)) { if (!x.par || y.a < x.par.a) x.par = y; } } if (x.par) { x.d = x.par.d + 1; } }
  for (const x of R) if (x.d % 2 === 1 && x.par) x.par.h.push(x.r); return R.filter(x => x.d % 2 === 0).map(x => [x.r, ...x.h]); }

/* ---------- triangle buffers with baked directional shading ---------- */
const LX = 0.5, LY = 0.8, LZ = 0.33;
const shade = (x, y, z) => 0.34 + 0.66 * clamp((x * LX + y * LY + z * LZ) / 0.8, 0, 1);
const faceShade = shade;   // the same under a name that nothing inside create() hides
// P = positions, S = shade, n = vertices so far: arrays that grow by half when they are full (plain arrays took three times as long and left as much again to clean up). p and s are views of the filled part.
// A buffer of a mesh group (new Buf(true)) also keeps, for the index it is drawn with (see "what is drawn of a mesh group"): Q = its solids,
// and L1, L2 = triangles (three vertex numbers each) that stand for the round shapes from far away, with fewer sides, made of the same vertices.
class Buf { constructor(group) { this.P = new Float32Array(1152); this.S = new Float32Array(384); this.n = 0; if (group) { this.Q = []; this.L1 = []; this.L2 = []; } }
  get p() { return this.P.subarray(0, this.n * 3); }
  get s() { return this.S.subarray(0, this.n); }
  put(a, b, c, r, s, t) { const n = this.n; if (n + 3 > this.S.length) { const m = Math.ceil(this.S.length / 2) * 3, P = new Float32Array(m * 3), S = new Float32Array(m); P.set(this.P); S.set(this.S); this.P = P; this.S = S; }
    const P = this.P, S = this.S; let i = n * 3; P[i++] = a[0]; P[i++] = a[1]; P[i++] = a[2]; P[i++] = b[0]; P[i++] = b[1]; P[i++] = b[2]; P[i++] = c[0]; P[i++] = c[1]; P[i] = c[2]; S[n] = r; S[n + 1] = s; S[n + 2] = t; this.n = n + 3; }
  tri(a, b, c, nx, ny, nz) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const w = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0; if (w) { const t = b; b = c; c = t; }
    const s = shade(nx, ny, nz); this.put(a, b, c, s, s, s); return w ? 1 : 0; }   // 1 = the second and third corner were exchanged
  // the same with a normal per corner (round surfaces look round)
  tri3(a, b, c, m, n, o) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], x = m[0] + n[0] + o[0], y = m[1] + n[1] + o[1], z = m[2] + n[2] + o[2];
    const w = (uy * vz - uz * vy) * x + (uz * vx - ux * vz) * y + (ux * vy - uy * vx) * z < 0; if (w) { let t = b; b = c; c = t; t = n; n = o; o = t; }
    this.put(a, b, c, shade(m[0], m[1], m[2]), shade(n[0], n[1], n[2]), shade(o[0], o[1], o[2])); return w ? 1 : 0; } }
// Round shapes of S sides from far away: with S1 = half of the sides, and S2 = a quarter (at least 6). For side j of the fewer sides: the first and the last of the sides it replaces.
const fewer = S => S < 9 ? null : [Math.max(6, Math.ceil(S / 2)), Math.max(6, Math.ceil(S / 4))], sides = (S, T, j) => [Math.round(j * S / T) % S, Math.round((j + 1) * S / T) - 1];
const sag = T => 1 - Math.cos(Math.PI / T);   // how far a circle of radius 1 is from its polygon of T sides

/* ---------- steel frames with their real sections (Ammar 23 Dec: "for the steel structure, draw them following their design shape") ----------
   An item's frame is it.fr:
     k = [section names], c = columns [E, N, bottom, top, k, angle of the section depth in degrees from east],
     b = beams [E0, N0, E1, N1, top of steel, k, (top at the far end), (depth at the near end, depth at the far end: tapered)],
     x = members between two points, on their centre line [E0, N0, z0, E1, N1, z1, k, (turn about the axis in degrees)].
   Section names: H/HN/HM/HW.. depth x width x web x flange (I and H sections; the thinner of the last two is the web), T.. (tees, flange on top), C.. (channels), L a x b x t (angles),
   2L (two angles back to back), B h x b x t (box and hollow sections), P d x t (pipes), F h x b (flats and plates), X.. (crossed H).
   A section is a set of flat plates in its own plane: [centre x, half width x, centre y, half height y, turn], x sideways, y along the depth; every plate is one instance of a single box.
   So all the members of the site share one small shape, and far away a plate is drawn as a single rectangle. */
const SECS = new Map();
function secOf(name) { let q = SECS.get(name); if (q) return q; const m = /^(2L|[A-Z]+?)[A-Z]*?(\d.*)$/.exec(String(name).toUpperCase().replace(/^H[NMWPE][AB]?/, 'H').replace(/^T[NMW]/, 'T')), f = m ? m[1][0] === '2' ? '2L' : m[1][0] : 'H', n = (m ? m[2] : '300').split(/[X*]/).map(v => +v / 1000), pl = []; let h = n[0] || 0.3, b = n[1] || h;
  if (f === 'H' || f === 'I' || f === 'X') { const t = [n[2] || b * 0.045, n[3] || b * 0.06], w = Math.min(...t), g = Math.max(...t), I = r => pl.push([0, b / 2, h / 2 - g / 2, g / 2, r], [0, b / 2, -h / 2 + g / 2, g / 2, r], [0, w / 2, 0, h / 2 - g, r]); I(0); if (f === 'X') I(Math.PI / 2); }
  else if (f === 'T') { const t = [n[2] || b * 0.045, n[3] || b * 0.06], w = Math.min(...t), g = Math.max(...t); pl.push([0, b / 2, h / 2 - g / 2, g / 2, 0], [0, w / 2, -g / 2, (h - g) / 2, 0]); }
  else if (f === 'C') { const t = [n[2] || 0.008, n[3] || 0.012], w = Math.min(...t), g = Math.max(...t); pl.push([-b / 2 + w / 2, w / 2, 0, h / 2, 0], [w / 2, (b - w) / 2, h / 2 - g / 2, g / 2, 0], [w / 2, (b - w) / 2, -h / 2 + g / 2, g / 2, 0]); }
  else if (f === 'L') { if (n.length < 3) n.splice(1, 0, n[0]); b = n[1]; const t = n[2] || 0.008; pl.push([-b / 2 + t / 2, t / 2, 0, h / 2, 0], [t / 2, (b - t) / 2, -h / 2 + t / 2, t / 2, 0]); }
  else if (f === '2L') { if (n.length < 3) n.splice(1, 0, n[0]); b = n[1]; const t = n[2] || 0.008; pl.push([0, b + 0.005, h / 2 - t / 2, t / 2, 0], [0, t + 0.005, -t / 2, (h - t) / 2, 0]); b = 2 * b + 0.01; }
  else if (f === 'B' || f === 'R') { if (n.length < 3) n.splice(1, 0, n[0]); b = n[1]; const t = n[2] || 0.008; pl.push([0, b / 2, h / 2 - t / 2, t / 2, 0], [0, b / 2, -h / 2 + t / 2, t / 2, 0], [-b / 2 + t / 2, t / 2, 0, h / 2 - t, 0], [b / 2 - t / 2, t / 2, 0, h / 2 - t, 0]); }
  else if (f === 'P') { b = h; const t = Math.min(n[1] || 0.006, h / 4), a = h / 2 * Math.tan(Math.PI / 8); for (let i = 0; i < 8; i++) pl.push([0, a, h / 2 - t / 2, t / 2, i * Math.PI / 4]); }
  else pl.push([0, b / 2, 0, h / 2, 0]);
  SECS.set(name, q = { h, b, pl, f }); return q; }
// the members of a frame in plan coordinates: {p, q (axis ends [e, n, z] at mid depth), s: section, r: turn, up: depth direction for a column [e, n], h0, h1: depths of a tapered member}
function frMembers(f) { const M = []; if (!f.k) { /* a frame without section names: c = [E, N, bottom, top], b = [E0, N0, E1, N1, top of steel, depth, (top at the far end)], w = column width: plain bars */ const w = Math.round((f.w || 0.3) * 1000), k = ['F' + w + 'x' + w], ix = d => { const n = 'F' + Math.round(d * 1000) + 'x200'; let i = k.indexOf(n); if (i < 0) i = k.push(n) - 1; return i; }; f = { k, c: (f.c || []).map(c => [...c.slice(0, 4), 0, 0]), b: (f.b || []).map(b => [...b.slice(0, 5), ix(b[5] || 0.3), ...(b.length > 6 ? [b[6]] : [])]), x: [] }; }
  const K = f.k;
  for (const [i, [e, n, a, c, k, g]] of (f.c || []).entries()) { const t = (g || 0) * Math.PI / 180; M.push({ p: [e, n, a], q: [e, n, c], s: secOf(K[k]), r: 0, up: [Math.cos(t), Math.sin(t)], w: 'c', i, k: K[k] }); }
  const nb = (f.b || []).length; for (const [j, [e0, n0, e1, n1, z, k, z1, d0, d1]] of [...(f.b || []), ...(f.s || [])].entries()) { const s = secOf(K[k]), t = z1 == null ? z : z1; if (Math.hypot(e1 - e0, n1 - n0) < 0.02) continue; M.push({ p: [e0, n0, z], q: [e1, n1, t], s, r: 0, top: 1, h0: d0 || s.h, h1: d1 || d0 || s.h, w: 'b', i: j, k: K[k], ...(j < nb ? {} : { st: 1 }) /* stair beam: not in the levels of the item */ }); }
  for (const [i, [e0, n0, z0, e1, n1, z1, k, g]] of (f.x || []).entries()) M.push({ p: [e0, n0, z0], q: [e1, n1, z1], s: secOf(K[k]), r: (g || 0) * Math.PI / 180, w: 'x', i, k: K[k] });
  return M; }
/* What the members are finished with in the realistic look (Ammar 25 Dec: "give steel structure its realistic material rather than just gray, the material as per the design"). The Progress look does not use it.
   Colour schedule of specification 310008 rev 03, appendix 4: structural steel RAL 9006 (0), fireproofed steel RAL 7016 (1), ladders, stairways, handrails, kick plates, platforms, bridges and monorails RAL 1003 (3).
   Hot dip galvanized (2): purlins and side rails (220001 rev 03), overhead line towers and gantry (224340, 224342, 224343). Steel buildings: only their purlins are channels.
   Fireproofing (230059 rev 04, 310014): lightweight cementitious, 35 mm, as marked member by member on the structure drawings. f.f = {b: one digit for each beam, x: for each brace, c: for each column 0, the digit or [digit, level up to which it goes]}:
   0 no, 1 following the profile (FP1), 2 the same with the top flange left free (FPX1), 3 a box around it (FP2), 4 a box with the top flange free (FPX2); made by project files steel-info/fireproof. LPG mound (231044 rev 02): intumescent paint, drawn 8 mm thick (5, or 6 with the top flange free). */
function frFinish(it, M) { const id = it.id, ff = it.fr.f, lpg = /^LPG-PLATFORM/.test(id), acc = /-(CO|PLTF)-\d|^LPG-|-VZ-|^LER-/.test(id), ohl = /^OHTL/.test(id), shed = /^(MW|LOG|CHEM|WST|TEL|FPS|ADM-TR|FS-GR)-STL$|^SHED-/.test(id);
  for (const m of M) { const F = m.s.f; m.fin = ohl ? 2 : m.st ? 3 : F === 'I' && /^I/i.test(m.k) ? 3 : F === 'C' && shed ? 2 : acc && (F === 'C' && !/SUPPORTS/.test(id) || F === 'P' || /^(F50x5|F150x5|F40x5|F80x10|F20x20|L60x60x6)$/.test(m.k)) ? 3 : 0;
    if (ff && !m.st) { const c = m.w === 'c' ? ff.c[m.i] : +ff[m.w][m.i]; if (c && c.length) { m.fp = c[0]; m.sp = c[1]; } else m.fp = c || 0; } else if (lpg && F === 'H') m.fp = /^HN4/.test(m.k) ? 6 : /^HW/.test(m.k) ? 5 : 0; } }
// one plate of a member in the realistic look: [finish, wider by, moved up by, higher by] with the fireproofing around it, c = its digit
const PFP = 0.035;
function frPlate(m, pl, c) { if (!c) return [m.fin || 0, 0, 0, 0]; const s = m.s, [, hx, cy, hy, r] = pl, HT = !r && (s.f === 'H' || s.f === 'I' || s.f === 'T'), flat = hx > hy; if (m.top && !(c % 2) && flat && cy + hy > s.h / 2 - 1e-4) return [0, 0, 0, 0]; const t = c > 4 ? 0.008 : PFP;
  if (!HT || flat) return [1, t, 0, t]; const w = (c === 3 || c === 4 ? s.b / 2 - hx : 0) + t; return s.f === 'T' ? [1, w, -t / 2, t / 2] : [1, w, 0, 0]; }
// the gratings of a frame as flat solids with the key gt (grate.js): f.g = floors [[top, bar direction 0 = E-W / 90 = N-S, outline, holes ...], ...] (a hole of three numbers is a circle [E, N, radius]),
// f.t = stair flights [[0 = runs E-W / 1 = runs N-S, middle of the lane, start at the upper landing, 1 / -1 = the side it climbs to, level of the upper landing, treads, going, rise, width], ...],
// and the flat pieces F30 x width of the tank and LPG platforms, which are in f.b: those members get gr = 1 and are not drawn as plates. Bearing bars 30 x 5 at 30 mm, cross bars at 100 mm (standard 220018 rev 02).
function frGratings(f, ms) { const L = [], T = 0.03, put = (rings, z, deg) => L.push({ k: 'x', rings, z0: z - T, z1: z, gt: [deg, 0.03, 0.005, 0.1, 0] });
  for (const [z, deg, ...R] of f.g || []) put(R.map((h, i) => i && typeof h[0] === 'number' ? Array.from({ length: 24 }, (_, j) => [h[0] + h[2] * Math.cos(j * Math.PI / 12), h[1] + h[2] * Math.sin(j * Math.PI / 12)]) : h), z, deg);
  for (const [ns, c, a, d, z, n, g, r, w] of f.t || []) for (let i = 0; i < n; i++) { const p = a - d * i * g, q = a - d * (i + 1) * g, y = [[p, c - w / 2], [q, c - w / 2], [q, c + w / 2], [p, c + w / 2]]; put([ns ? y.map(v => [v[1], v[0]]) : y], z - (i + 1) * r, ns ? 0 : 90); }
  for (const m of ms) { const s = m.s, [a, b, z] = m.p, [c, e, z1] = m.q; if (!m.top || s.pl.length > 1 || s.h !== T || s.b < 0.25 || Math.abs(z - z1) > 0.01) continue; const l = Math.hypot(c - a, e - b), x = (c - a) / l, y = (e - b) / l, w = s.b / 2, on = Math.min(l, s.b) <= 0.36 ? l >= s.b : l <= s.b;   // a tread: bars along it; a platform: over its short side
    m.gr = 1; put([[[a + y * w, b - x * w], [c + y * w, e - x * w], [c - y * w, e + x * w], [a - y * w, b + x * w]]], z, ((Math.atan2(y, x) * 180 / Math.PI + (on ? 0 : 90)) % 180 + 180) % 180); }
  return L; }

/* ---------- covers of the concrete cable trenches (Ammar 24 Dec: "add the trench cover slabs") ----------
   Standard drawing 230007 (sheets 1 to 5): precast slabs lie across the full outer width of the trench, on both walls, with their top at paving level: 600 wide, 500 wide in two rows
   where an intermediate wall divides the trench (type 2), 10 mm gap with seal between them and a 20 mm sealed joint along the paving; 200 thick (250 where vehicles run: it.ct).
   At a junction the slabs of the main run go straight through and the branch starts at its wall.
   They are worked out from the outline of the trench each time it is drawn, so a trench that is moved, corrected or added gets its covers by itself.
   Buildings have steel cover plates instead, laid out one by one on the foundation drawings: it.cv = [[E0, N0, E1, N1, width, [plate sizes along the run]], ...]; an empty list = no cover. */
const CVT = 0.2, CVP = 0.007;
// part of a convex ring on the left of the line through p along the unit direction (ux, uy)
function halfPlane(r, px, py, ux, uy) { const o = [], n = r.length, s = q => ux * (q[1] - py) - uy * (q[0] - px); for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n], x = s(a), y = s(b); if (x >= 0) o.push(a); if ((x > 0 && y < 0) || (x < 0 && y > 0)) { const t = x / (x - y); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return o; }
const ringOk = r => { const c = clean(r); return c.length >= 3 && Math.abs(area(c)) > 0.002 ? c : null; };
// Cuts the outline (CCW) of a trench into straight legs without re-entrant corners. Returns [{r: ring, w: [1 where the edge from that corner is a trench wall, 0 where the outline was cut]}]
function trLegs(ring, w, depth = 0) { const n = ring.length; w = w || ring.map(() => 1); const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; }, crs = (a, b) => a[0] * b[1] - a[1] * b[0];
  const D = ring.map((p, i) => dir(p, ring[(i + 1) % n])), re = ring.map((p, i) => crs(D[(i - 1 + n) % n], D[i]) < -0.03); let best = null;
  if (depth < 24 && re.some(Boolean)) for (let i = 0; i < n; i++) if (re[i]) { const v = ring[i], din = D[(i - 1 + n) % n], dout = D[i], C = [];
    // the two walls of the corner prolonged across the trench
    for (const [u, own, oth] of [[[din[0], din[1]], din[2], dout[2]], [[-dout[0], -dout[1]], dout[2], din[2]]]) { let t = 1e9, k = -1; for (let j = 0; j < n; j++) { if (j === i || j === (i - 1 + n) % n) continue; const a = ring[j], e = D[j], c = crs(u, e); if (Math.abs(c) < 1e-6) continue; const wx = a[0] - v[0], wy = a[1] - v[1], tt = (wx * e[1] - wy * e[0]) / c, s = (wx * u[1] - wy * u[0]) / c; if (tt > 0.01 && s > -1e-3 && s < e[2] + 1e-3 && tt < t) { t = tt; k = j; } }
      if (k < 0) continue; const p = [v[0] + u[0] * t, v[1] + u[1] * t]; let q = -1; for (const j of [k, (k + 1) % n]) if (Math.hypot(ring[j][0] - p[0], ring[j][1] - p[1]) < 0.06) q = j; const fw = u[0] * din[0] + u[1] * din[1] > 0.999, f = q >= 0 && re[q] ? (fw ? D[q] : D[(q - 1 + n) % n]) : null, thru = f && (fw ? f[0] * din[0] + f[1] * din[1] : f[0] * dout[0] + f[1] * dout[1]) > 0.99; C.push({ i, k, p, q, thru, len: t, cost: t * (thru ? 0.3 : own >= oth ? 0.75 : 1) }); }
    // a bend of the trench: mitred from the inner corner to the outer corner that turns by the same angle
    const bend = din[0] * dout[0] + din[1] * dout[1], turn = c => Math.asin(clamp(Math.abs(c), 0, 1)) * 180 / Math.PI, tv = turn(crs(din, dout));
    if (bend > 0 && tv > 4 && tv < 70 && !C.some(c => c.thru)) for (let j = 0; j < n; j++) { const e0 = D[(j - 1 + n) % n], e1 = D[j]; if (re[j] || j === i || j === (i + 1) % n || j === (i - 1 + n) % n || e0[0] * e1[0] + e0[1] * e1[1] < 0 || Math.abs(turn(crs(e0, e1)) - tv) > 3) continue; const u = dir(v, ring[j]); if (crs(din, u) < 0 || crs(dout, u) < 0) continue;
      let clear = true; for (let k = 0; k < n && clear; k++) { const k2 = (k + 1) % n; if (k === i || k2 === i || k === j || k2 === j) continue; const sd = q => u[0] * (q[1] - v[1]) - u[1] * (q[0] - v[0]), a1 = sd(ring[k]), a2 = sd(ring[k2]); if ((a1 > 0) === (a2 > 0)) continue; const f = a1 / (a1 - a2), x = ring[k][0] + (ring[k2][0] - ring[k][0]) * f, y = ring[k][1] + (ring[k2][1] - ring[k][1]) * f, t = (x - v[0]) * u[0] + (y - v[1]) * u[1]; if (t > 0.01 && t < u[2] - 0.01) clear = false; }
      if (clear) C.push({ i, k: j, p: ring[j], q: j, len: u[2], cost: u[2] * 0.25 }); }
    for (const c of C) if (!best || c.cost < best.cost) best = c; }
  if (!best) return [{ r: ring, w }];
  // split along the chord from corner i to point p (corner q, or a point on edge k)
  const A = [], Aw = [], B = [], Bw = [], { i, k, p, q } = best, end = q >= 0 ? q : k + 1; let j = i; for (;;) { A.push(ring[j]); Aw.push(w[j]); j = (j + 1) % n; if (j === end % n) break; } A.push(q >= 0 ? ring[q] : p); Aw.push(0);
  if (q >= 0) { j = q; for (;;) { B.push(ring[j]); Bw.push(w[j]); j = (j + 1) % n; if (j === i) break; } } else { B.push(p); Bw.push(w[k]); j = (k + 1) % n; while (j !== i) { B.push(ring[j]); Bw.push(w[j]); j = (j + 1) % n; } } B.push(ring[i]); Bw.push(0);
  const out = []; for (const [r, f] of [[A, Aw], [B, Bw]]) if (r.length >= 3 && Math.abs(area(r)) > 0.01) out.push(...trLegs(r, f, depth + 1)); return out; }
// GTG trains (140201 rev 04 sheets 3, 4, 20 to 22; standard 230007 rev 02 sheet 3): the inner corners of a trench are cut at 45 degrees (it.cf = length of the legs in metres).
// unflare(ring) -> {r: the outline with square corners, C: [{c: square corner, a, b: ends of the cut}]}; two trenches mitred at a bend have half of the cut each
function unflare(ring, cf) { const n = ring.length, r = [], C = []; const isCut = i => { const a = ring[i], b = ring[(i + 1) % n], x = Math.abs(b[0] - a[0]), y = Math.abs(b[1] - a[1]); return Math.abs(x - y) < 0.01 && (Math.abs(x - cf) < 0.012 || Math.abs(x - cf / 2) < 0.006); };
  let i0 = 0; if (isCut(n - 1)) i0 = n - 1; for (let k = 0; k < n; k++) { const i = (i0 + k) % n; if (!isCut(i)) { r.push(ring[i]); continue; } const p = ring[(i - 1 + n) % n], a = ring[i], b = ring[(i + 1) % n], q = ring[(i + 2) % n], ux = a[0] - p[0], uy = a[1] - p[1], vx = q[0] - b[0], vy = q[1] - b[1], d = ux * vy - uy * vx; if (Math.abs(d) < 1e-6) { r.push(a); continue; }
    const t = ((b[0] - a[0]) * vy - (b[1] - a[1]) * vx) / d, c = [a[0] + ux * t, a[1] + uy * t]; C.push({ c, a, b }); r.push(c); k++; } return { r, C }; }
// A paving that falls to its catch basins (item key fall = {hi, lo, p: [[E0, N0, E1, N1 of the panel, e0, n0, e1, n1 of its basin], or only the panel where it is flat]}): convex pieces, each one plane; k = [a, b, c] gives the level a + b E + c N
function fallPlanes(fl) { const O = [], H = fl.hi, D = fl.lo - fl.hi, put = (r, k) => { r = ccw(r, true); O.push({ r, k, b: box(r) }); };
  for (const [x0, y0, x1, y1, a0, b0, a1, b1] of fl.p) { if (a0 == null) { put([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], [H, 0, 0]); continue; } const sl = (e, c) => D / (c - e), X = (e, c) => [H - sl(e, c) * e, sl(e, c), 0], Y = (e, c) => [H - sl(e, c) * e, 0, sl(e, c)];
    put([[x0, y0], [a0, b0], [a0, b1], [x0, y1]], X(x0, a0)); put([[x1, y0], [x1, y1], [a1, b1], [a1, b0]], X(x1, a1)); put([[x0, y0], [x1, y0], [a1, b0], [a0, b0]], Y(y0, b0)); put([[x0, y1], [a0, b1], [a1, b1], [x1, y1]], Y(y1, b1)); put([[a0, b0], [a1, b0], [a1, b1], [a0, b1]], [fl.lo, 0, 0]); } return O; }
// a convex ring cut along the creases of that paving -> [[ring, plane], ...]
function onFalls(r, F) { const q = box(r), O = []; for (const f of F) { if (f.b[0] > q[2] || f.b[2] < q[0] || f.b[1] > q[3] || f.b[3] < q[1]) continue; let c = r; for (let i = 0; i < f.r.length && c.length; i++) { const a = f.r[i], b = f.r[(i + 1) % f.r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; c = halfPlane(c, a[0], a[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l); } c = clean(c); if (c.length >= 3 && Math.abs(area(c)) > 2e-5) O.push([c, f.k]); } return O; }
// a convex ring cut along the stretches where the walls have another top: wt = [level, [level, E0, N0, E1, N1], ...], the first one counts outside all rectangles -> [[ring, level], ...]
function byStretch(r, wt) { let L = [r]; const O = []; for (const [z, e0, n0, e1, n1] of wt.slice(1)) { const N = []; for (let c of L) for (const h of [[e0, n0, 0, -1], [e1, n1, 0, 1], [e0, n0, 1, 0], [e1, n1, -1, 0], null]) { if (!c.length) break; if (!h) { O.push([c, z]); break; } const o = halfPlane(c, h[0], h[1], -h[2], -h[3]); if (o.length >= 3 && Math.abs(area(o)) > 1e-5) N.push(o); c = halfPlane(c, ...h); if (c.length < 3 || Math.abs(area(c)) < 1e-5) c = []; } L = N; } for (const c of L) O.push([c, wt[0]]); return O; }
// convex outline round a set of points, anticlockwise
function convex(P) { P = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = Q => { const o = []; for (const p of Q) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (p[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (p[0] - o[o.length - 2][0]) <= 1e-6) o.pop(); o.push(p); } o.pop(); return o; }; return [...half(P), ...half(P.reverse())]; }
// Covers of one outline: {S: slabs [{r: ring, pt: painted all over}], M: painted bands and stripes [ring], J: the convex pieces of the outline [ring]}
// C: corners cut at 45 degrees (unflare). The slabs of the main run go straight past, the first slab of the branch widens to the ends of the cuts.
function trCovers(ring, iw, C = []) { const S = [], M = [], J = [];
  for (const L of trLegs(ring)) { J.push(L.r); const r = L.r, n = r.length, E = r.map((a, i) => { const b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9; return { a, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], l, w: L.w[i] }; });
    // direction of the run: the pair of facing walls with the greatest length; the slabs lie across it
    let dir = null, top = -1; for (const wall of [1, 0]) { if (dir) break; for (const e of E) { if (wall && !e.w) continue; let p = 0, m = 0; for (const f of E) if ((!wall || f.w) && Math.abs(e.u[0] * f.u[1] - e.u[1] * f.u[0]) < 0.06) { if (e.u[0] * f.u[0] + e.u[1] * f.u[1] > 0) p += f.l; else m += f.l; } const s = Math.min(p, m) * 2 + 0.05 * (p + m) + e.l * 1e-3; if (s > top) { top = s; dir = e.u; } } }
    const [ux, uy] = dir, s = q => q[0] * ux + q[1] * uy, t = q => -q[0] * uy + q[1] * ux, at = (a, b) => [a * ux - b * uy, a * uy + b * ux], T = r.map(t), t0 = Math.min(...T), t1 = Math.max(...T), wd = t1 - t0;
    // clear of the paving by 20 mm along the walls, half a joint where the outline was cut
    let body = r; for (const e of E) { const d = e.w ? 0.02 : 0.005; body = halfPlane(body, e.a[0] - e.u[1] * d, e.a[1] + e.u[0] * d, e.u[0], e.u[1]); } if (!ringOk(body)) continue;
    // rows: the slabs meet over an intermediate wall; a trench wider than one slab can span has rows of equal length
    const cut = []; for (const x of iw || []) for (let i = 0; i + 1 < x.p.length; i++) { const a = x.p[i], b = x.p[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; if (Math.abs((b[0] - a[0]) * uy - (b[1] - a[1]) * ux) / l > 0.06) continue; const lo = Math.max(Math.min(s(a), s(b)), Math.min(...r.map(s))), hi = Math.min(Math.max(s(a), s(b)), Math.max(...r.map(s))), c = (t(a) + t(b)) / 2; if (hi - lo > 0.4 * (Math.max(...r.map(s)) - Math.min(...r.map(s))) && c > t0 + 0.35 && c < t1 - 0.35 && !cut.some(y => Math.abs(y - c) < 0.1)) cut.push(c); }
    if (!cut.length && wd > 3) { const k = Math.ceil(wd / 2.5); for (let i = 1; i < k; i++) cut.push(t0 + wd * i / k); } cut.sort((a, b) => a - b);
    const rows = [t0, ...cut, t1], ps = (cut.length ? 0.5 : 0.6) + 0.01;
    // cut corners at the ends of this leg: the end slab reaches over them. cap = [s where that slab stops, its ring]
    let capA = null, capB = null; const s0 = Math.min(...r.map(s)), s1 = Math.max(...r.map(s)); for (const at1 of [0, 1]) { const X = C.filter(c => { let i = r.findIndex(q => Math.hypot(q[0] - c.c[0], q[1] - c.c[1]) < 0.004); if (i < 0) return false; const a = r[(i - 1 + n) % n], b = r[(i + 1) % n]; if (Math.abs((c.c[0] - a[0]) * (b[1] - c.c[1]) - (c.c[1] - a[1]) * (b[0] - c.c[0])) < 0.02) return false; /* the main run passes this corner */ const m = Math.max(...[c.a, c.b].map(q => Math.abs(s(q) - s(c.c)))); return m > 0.29 && (at1 ? s1 - s(c.c) < 0.85 && s(c.c) - s0 > 0.3 : s(c.c) - s0 < 0.85 && s1 - s(c.c) > 0.3); }); if (!X.length) continue;
      const sg = at1 ? -1 : 1, lim = at1 ? Math.min(...X.flatMap(c => [s(c.a), s(c.b)])) : Math.max(...X.flatMap(c => [s(c.a), s(c.b)])), p = at(lim, 0); let z = halfPlane(r, p[0], p[1], -uy * sg, ux * sg); if (z.length < 3) continue;
      z = convex([...z, ...X.flatMap(c => [c.a, c.b])]); const e = z.map((a, i) => { const b = z[(i + 1) % z.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], w = E.find(f => Math.abs(f.u[0] * u[0] + f.u[1] * u[1]) > 0.999 && Math.abs(f.u[0] * (a[1] - f.a[1]) - f.u[1] * (a[0] - f.a[0])) < 0.004); return { a, u, l, w: w ? w.w : Math.abs(u[0] * ux + u[1] * uy) < 0.02 ? 0 : 1 }; });
      let bd = z; for (const f of e) { const d = f.w ? 0.02 : 0.005; bd = halfPlane(bd, f.a[0] - f.u[1] * d, f.a[1] + f.u[0] * d, f.u[0], f.u[1]); } if (!ringOk(bd)) continue; const o = { s: lim, r: bd, E: e }; if (at1) capB = o; else capA = o; for (const c of X) J.push(ccw([c.c, c.a, c.b], true)); }
    const both = capA && capB && capA.s > capB.s + 0.03 ? [capB.s, capA.s] : null;   // a short piece between two bends: the cuts of both ends lie beside each other
    for (let k = 0; k + 1 < rows.length; k++) { let row = body; if (k) { const p = at(0, rows[k] + 0.005); row = halfPlane(row, p[0], p[1], ux, uy); } if (k + 2 < rows.length) { const p = at(0, rows[k + 1] - 0.005); row = halfPlane(row, p[0], p[1], -ux, -uy); } row = ringOk(row); if (!row) continue;
      // start and end of the row; a skewed end gets one slab of its own shape
      const Q = row.map(q => [s(q), t(q)]), a0 = Math.min(...Q.map(q => q[0])), b1 = Math.max(...Q.map(q => q[0])), tm = [Math.min(...Q.map(q => q[1])) + 0.03, Math.max(...Q.map(q => q[1])) - 0.03].map(c => { let lo = 1e9, hi = -1e9; for (let i = 0; i < Q.length; i++) { const p = Q[i], q = Q[(i + 1) % Q.length]; if ((p[1] - c) * (q[1] - c) > 0 || p[1] === q[1]) continue; const v = p[0] + (q[0] - p[0]) * (c - p[1]) / (q[1] - p[1]); lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; }), a1 = Math.max(tm[0][0], tm[1][0]), b0 = Math.min(tm[0][1], tm[1][1]);
      const X = [a0]; let e = b1; if (both) X.push(both[0]); else if (capA) X.push(capA.s); else if (a1 - a0 > 0.08 && a1 - a0 < 1.2 && b1 - a0 > 1.2) X.push(Math.max(a0 + ps, a1 + 0.12)); const tail = !!capB || b1 - b0 > 0.08 && b1 - b0 < 1.2 && b1 - X[X.length - 1] > 1.2; if (tail) e = both ? both[1] : capB ? capB.s : Math.min(b1 - ps, b0 - 0.12);
      const inRow = z => { if (k) { const p = at(0, rows[k] + 0.005); z = halfPlane(z, p[0], p[1], ux, uy); } if (k + 2 < rows.length) { const p = at(0, rows[k + 1] - 0.005); z = halfPlane(z, p[0], p[1], -ux, -uy); } return z; };
      let x = X[X.length - 1]; while (e - x > ps + 1e-6) { x += ps; X.push(x); } if (e - x < 0.2 && X.length > 2 && e - x > 1e-6) X[X.length - 1] = (X[X.length - 2] + e) / 2; X.push(e); if (tail) X.push(b1);
      for (let i = 0; i + 1 < X.length; i++) { if (X[i + 1] - X[i] < 0.03) continue; const cp = capA && !i ? capA : capB && i + 2 === X.length ? capB : both ? capA : null, CE = cp ? cp.E : E; let c = cp ? inRow(cp.r) : row; if (both && cp && X.length === 4) { const band = z => { let o = z; if (i) { const p = at(X[i], 0); o = halfPlane(o, p[0], p[1], uy, -ux); } if (i < 2 && o.length) { const p = at(X[i + 1], 0); o = halfPlane(o, p[0], p[1], -uy, ux); } return o; }; c = convex([...band(inRow(capA.r)), ...band(inRow(capB.r))]); } if (i) { const p = at(X[i] + 0.005, 0); c = halfPlane(c, p[0], p[1], uy, -ux); } if (i + 2 < X.length) { const p = at(X[i + 1] - 0.005, 0); c = halfPlane(c, p[0], p[1], -uy, ux); } c = ringOk(c); if (!c) continue;
        // colour marking (sheet 5): inside width up to 1.0 m painted all over; wider: solid bands over the walls and 100 mm stripes at 60 degrees between them
        const solid = wd - 0.4 <= 1.01; S.push({ r: c, pt: solid }); if (solid) continue;
        let mid = c; for (const e2 of CE) { const par = Math.abs(e2.u[0] * uy - e2.u[1] * ux) < 0.06; if (!e2.w && !par) continue; const b = ringOk(halfPlane(c, e2.a[0] - e2.u[1] * 0.2, e2.a[1] + e2.u[0] * 0.2, -e2.u[0], -e2.u[1])); if (b) M.push(b); mid = halfPlane(mid, e2.a[0] - e2.u[1] * 0.2, e2.a[1] + e2.u[0] * 0.2, e2.u[0], e2.u[1]); } mid = ringOk(mid); if (!mid) continue;
        const h = Math.PI / 3, vx = ux * Math.cos(h) - uy * Math.sin(h), vy = uy * Math.cos(h) + ux * Math.sin(h), g = q => -q[0] * vy + q[1] * vx, G = mid.map(g), gp = 1.3 * Math.sin(h), o = g(at(Math.min(...r.map(s)), t0)); for (let m = Math.floor((o - Math.max(...G)) / gp) - 1; m <= Math.ceil((o - Math.min(...G)) / gp) + 1; m++) { const c0 = o - m * gp; if (c0 + 0.05 < Math.min(...G) || c0 - 0.05 > Math.max(...G)) continue; let z = halfPlane(mid, -(c0 - 0.05) * vy, (c0 - 0.05) * vx, vx, vy); z = halfPlane(z, -(c0 + 0.05) * vy, (c0 + 0.05) * vx, -vx, -vy); z = ringOk(z); if (z) M.push(z); } } } }
  return { S, M, J }; }
// steel cover plates of a building trench, one by one along each run
function trPlates(cv) { const S = []; for (const [e0, n0, e1, n1, w, sz] of cv) { const l = Math.hypot(e1 - e0, n1 - n0) || 1, ux = (e1 - e0) / l, uy = (n1 - n0) / l, h = w / 2, g = (l - sz.reduce((a, b) => a + b, 0)) / sz.length, j = Math.max(0.0025, g / 2); let x = 0; for (const a of sz) { const p = x + j, q = x + a + g - j; x += a + g; S.push({ r: [[e0 + ux * p + uy * h, n0 + uy * p - ux * h], [e0 + ux * q + uy * h, n0 + uy * q - ux * h], [e0 + ux * q - uy * h, n0 + uy * q + ux * h], [e0 + ux * p - uy * h, n0 + uy * p + ux * h]] }); } } return S; }

export function create(A) {
  const $ = id => document.getElementById(id), body = document.body, wrap = $('mapwrap'), root = $('m3'), msg = $('m3msg');
  const D = A.data || {}, LV = D.lv3 || {}, LB = LV.b || {}, LT = LV.t || {};
  const full = A.full, E0 = (full.e0 + full.e1) / 2, N0 = (full.n0 + full.n1) / 2;
  const W = (e, n, z) => [e - E0, z - FGL, -(n - N0)];

  /* ================= levels: where every element sits, from the drawing data the app already holds ================= */
  // Each solid: {k:'x', rings:[outer,...holes], z0, z1, open?} (vertical prism) or {k:'t', p:[[E,N,z]...], r} (round pipe)
  const peds = new Map();            // footing item -> pedestal rings standing on it
  const loose = [];                  // pedestals of the foundation drawings that sit on no footing item
  function linkPeds() { for (const f of D.fdn || []) { const its = A.items.filter(i => i.ty === 'FND' && i.bn === f.name && !i.pb && !i.bf && !i.gs && i.g.length).map(i => ({ i, b: box(i.g.flatMap(g => g.p)), a: 0 }));
      for (const x of its) x.a = (x.b[2] - x.b[0]) * (x.b[3] - x.b[1]);
      for (const [pi, raw] of (f.p || []).entries()) { const r = clean(raw); if (r.length < 3) continue; if (f.pz && f.pz[pi] != null) r.top = f.pz[pi]; const c = cen(r); let best = null;
        for (const x of its) { if (c[0] < x.b[0] || c[0] > x.b[2] || c[1] < x.b[1] || c[1] > x.b[3]) continue; if (!x.i.g.some(g => g.k === 'p' && inPoly(c[0], c[1], g.p))) continue; if (!best || x.a < best.a) best = x; }
        if (best) { if (!peds.has(best.i)) peds.set(best.i, []); peds.get(best.i).push(r); } else loose.push({ r, f }); } } }
  const bld = it => LB[it.bn] || null;
  const T = it => (it && it.top) || it;      // an element of a group item answers for its group (A.items holds the elements, the app selects and updates the group)
  const roofs = new Map(); function roofOf(bn) { if (!bn) return null; if (!roofs.has(bn)) { const sl = A.items.find(i => i.ty === 'SLB' && !i.dck /* a slab on steel deck inside a steel building is no roof level */ && i.bn === bn); roofs.set(bn, sl ? elOf(sl.info || '') : null); } return roofs.get(bn); }
  function fthk(b, ring) { if (!b || !b.ft) return null; const q = box(ring), w = q[2] - q[0], h = q[3] - q[1], a = Math.min(w, h), c = Math.max(w, h); let best = null, bd = 0.08;
    for (const [x, y, t] of b.ft) { const d = Math.max(Math.abs(Math.min(x, y) - a), Math.abs(Math.max(x, y) - c)); if (d < bd) { bd = d; best = t; } } return best; }
  const tabD = (tab, mk, id) => { const e = tab && mk ? tab[mk] : null; if (e == null) return null; if (typeof e === 'number') return e; const m = /\/([^/]+)$/.exec(id || ''), v = m && e.s ? e.s[m[1]] : null; return v != null ? v : e.d != null ? e.d : null; };
  const mhPipes = m => String(m.pipes || '').split(',').map(s => { const x = /^\s*([NESW])\s+(\d+(?:\.\d+)?)@(\d+\.\d+)/.exec(s); return x ? { d: x[1], dia: +x[2], il: +x[3] } : null; }).filter(Boolean);

  // Trench junctions: where the end of one trench meets another trench, the wall between the two is left open so the channel runs through.
  // trOpen(it, ring) -> null, or per ring edge a list of openings {s0, s1 (m along the edge), zb (top of the other trench's base)}.
  let TJ = null;
  function trZ0(o) { if (Array.isArray(o.z)) return +o.z[0]; const m = /(\d{3,4})\s*W\s*[x×]\s*(\d{3,4})\s*D/i.exec(o.note || ''); return FGL + 0.15 - (m ? +m[2] / 1000 : 1.2); }
  // An edge is the end of a trench when it is short: up to 2.6 m, or for a wide trench under 0.45 of its length (CT-05-004/005 are 3.6 m wide and meet end to end).
  const trEnd = (l, mx) => (l <= 2.6 || l <= 0.45 * mx) && l < mx - 0.01;
  function trEdges() { if (TJ) return TJ; TJ = []; for (const o of A.items) if (o.ty === 'CT' || o.ty === 'ICT') for (const g of o.g || []) if (g.k === 'p') { const r = ccw(clean(g.p), true), L = r.map((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }), mx = Math.max(...L);
        const rk = r[0][0] + ',' + r[0][1] + ',' + r.length;
        /* fa, fb: the outline turns by 45 degrees there, the mouth of a branch with cut corners (o.cf); its length without the cuts decides if it is the end of a trench */
        const n = r.length, fl = r.map((p, i) => { if (!o.cf) return 0; const a = r[(i - 1 + n) % n], b = r[(i + 1) % n], c = ((a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])) / (L[(i - 1 + n) % n] * L[i]); return Math.abs(c - Math.SQRT1_2) < 0.02 ? 1 : 0; });
        for (let i = 0; i < n; i++) { const j = (i + 1) % n; TJ.push({ o, rk, a: r[i], b: r[j], l: L[i], fa: fl[i], fb: fl[j], end: trEnd(L[i] - (o.cf || 0) * (fl[i] + fl[j]), mx) }); } } return TJ; }
  function trOpen(it, r) { const E = trEdges(), n = r.length, L = r.map((p, i) => { const q = r[(i + 1) % n]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }), mx = Math.max(...L), out = [], rk = r[0][0] + ',' + r[0][1] + ',' + n; let any = false;
    for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n], l = L[i], ops = []; out.push(ops); if (l < 0.45) continue; const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, me = it.cf ? E.find(e => e.o === it && e.rk === rk && e.a[0] === a[0] && e.a[1] === a[1]) : null, mine = me ? me.end : trEnd(l, mx);
      for (const e of E) { if (e.o === it && e.rk === rk) continue; if (Math.abs(a[0] - e.a[0]) > l + e.l + 1 || Math.abs(a[1] - e.a[1]) > l + e.l + 1) continue; if (Math.abs(ux * (e.a[1] - a[1]) - uy * (e.a[0] - a[0])) > 0.03 || Math.abs(ux * (e.b[1] - a[1]) - uy * (e.b[0] - a[0])) > 0.03) continue;
        const sa = ux * (e.a[0] - a[0]) + uy * (e.a[1] - a[1]), sb = ux * (e.b[0] - a[0]) + uy * (e.b[1] - a[1]); if (sb >= sa) continue; const lo = Math.max(0, sb), hi = Math.min(l, sa); if (hi - lo < 0.45) continue;
        if (!((mine && hi - lo >= l - 0.03) || (e.end && hi - lo >= e.l - 0.03))) continue; /* s along the outside of the wall, t along its inside: between square walls the same, at a cut corner the inside of the slanting wall runs on at 45 degrees */
        const D = 0.2, w = f => f ? [D * Math.SQRT2, D * (Math.SQRT2 + (f === 2 ? 1 : -1))] : [D, D], A = w(mine && me && me.fa ? 2 : e.end && e.fb ? 1 : 0), B = w(mine && me && me.fb ? 2 : e.end && e.fa ? 1 : 0); ops.push({ s0: lo + A[0], s1: hi - B[0], t0: lo + A[1], t1: hi - B[1], zb: trZ0(e.o) + 0.2 }); any = true; }
      ops.sort((x, y) => x.s0 - y.s0); for (let k = ops.length - 1; k > 0; k--) if (ops[k].s0 < ops[k - 1].s1 + 0.01) ops.splice(k, 1); }
    return any ? out : null; }
  // the covers of a trench outline, worked out once (levels() is asked for several times)
  const CVM = new Map(); function coversOf(it, r) { const k = JSON.stringify([r, it.iw && it.iw.map(w => w.p)]); let c = CVM.get(k); if (!c) { const u = it.cf ? unflare(r, it.cf) : { r }; CVM.set(k, c = trCovers(u.r, it.iw, u.C)); } return c; }
  // the planes of the paving that the covers of this trench follow (it.fal = id of the paving)
  const FALL = new Map(); function fallsOf(id) { if (!FALL.has(id)) { const v = A.items.find(i => i.id === id); FALL.set(id, v && v.fall ? fallPlanes(v.fall) : null); } return FALL.get(id); }
  // A trench of the GTG trains (140201 rev 04 sheet 23): walls with their top by stretch (it.wt), 200 mm covers level with the paving and falling with it, cement mortar between the two.
  // it.co = outline of the covers where the trench ends under the kerb of the paving. Wall pieces carry wl (counted by vol()), mortar mo.
  function slopedTrench(it, polys, z0, z1, F, P, rows) { const zb = z0 + 0.2, ct = it.ct || CVT, H = [], lv = (k, q) => k[0] + k[1] * q[0] + k[2] * q[1]; let lo = 1e9, hi = -1e9, n = 0; rows.length = 0;
    const slab = (r, dz0, dz1, o) => { for (const [c, k] of onFalls(r, F)) { const p = c.map(q => { const v = lv(k, q); return [q[0], q[1], v + dz0, v + dz1]; }); P.push({ k: 'h', p, rings: [c], z0: Math.min(...p.map(q => q[2])), z1: Math.max(...p.map(q => q[3])), part: 1, ...o }); if (o.cv && !o.cap) for (const q of p) { lo = Math.min(lo, q[3]); hi = Math.max(hi, q[3]); } } };
    const wall = (r, za, zt) => { r = clean(r); if (r.length < 3 || Math.abs(area(r)) < 1e-4) return; r = ccw(r, true); for (const [c, top] of byStretch(r, it.wt)) { const zz = zt == null ? top : Math.min(zt, top); if (zz - za < 0.01) continue; P.push({ k: 'x', rings: [c], z0: za, z1: zz, part: 1, wl: 1 }); if (zz < top - 0.001) continue;
        for (const [m, k] of onFalls(c, F)) { const p = m.map(q => [q[0], q[1], top, Math.max(top + 0.002, lv(k, q) - ct)]); P.push({ k: 'h', p, rings: [m], z0: top, z1: Math.max(...p.map(q => q[3])), part: 1, mo: 1 }); } } };
    polys.forEach((r0, gi) => { const r = ccw(clean(r0), true), m = r.length, q = offset(r, 0.2); P.push({ k: 'x', rings: [r], z0, z1: zb }); H.push({ k: 'x', rings: [r], z0, z1 }); if (!q || q.length !== m) return; const op = trOpen(it, r) || r.map(() => []);
      for (let i = 0; i < m; i++) { const j = (i + 1) % m, a = r[i], b = r[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, at = s => [a[0] + ux * s, a[1] + uy * s], inn = s => [a[0] + ux * s - uy * 0.2, a[1] + uy * s + ux * 0.2]; let po = a, pi = q[i];
        for (const o of op[i]) { wall([po, at(o.s0), inn(o.t0), pi], zb); if (o.zb > zb + 0.01) wall([at(o.s0), at(o.s1), inn(o.t1), inn(o.t0)], zb, o.zb); po = at(o.s1); pi = inn(o.t1); }
        wall([po, b, q[j], pi], zb); }
      const c = coversOf(it, it.co && it.co[gi] ? ccw(clean(it.co[gi]), true) : r); for (const s of c.S) slab(s.r, -ct, 0, { cv: 1, ...(s.pt ? { pt: 1 } : {}) }); for (const m of c.M) slab(m, 0, 0.004, { cap: 1, cv: 1, pt: 1 }); for (const m of c.J) slab(m, -ct, -0.03, { cap: 1, jt: 1, f: 0.45 }); n += c.S.length; });
    for (const w of it.iw || []) { const t = (w.t || 0.2) / 2, zt = w.h ? zb + w.h : null;   // intermediate wall, see below
      for (let i = 0; i + 1 < w.p.length; i++) { const a = w.p[i], b = w.p[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, qd = (s0, s1, za) => { if (s1 - s0 > 0.01) wall([[a[0] + ux * s0 + uy * t, a[1] + uy * s0 - ux * t], [a[0] + ux * s1 + uy * t, a[1] + uy * s1 - ux * t], [a[0] + ux * s1 - uy * t, a[1] + uy * s1 + ux * t], [a[0] + ux * s0 - uy * t, a[1] + uy * s0 + ux * t]], za, zt); };
        const ops = (w.op || []).filter(o => o[0] >= Math.min(a[0], b[0]) && o[0] < Math.max(a[0], b[0])).map(o => { const c = (o[0] - a[0]) / ux; return [Math.max(0, c - o[1] / 2), Math.min(l, c + o[1] / 2), o[2]]; }).concat((w.os || []).map(o => [Math.max(0, o[0] - o[1] / 2), Math.min(l, o[0] + o[1] / 2), o[2]])).sort((x, y) => x[0] - y[0]);
        let s = 0; for (const o of ops) { qd(s, o[0], zb); qd(o[0], o[1], zb + o[2]); s = o[1]; } qd(s, l, zb); } }
    const mm = v => Math.round(v * 1000) / 1000; lo = mm(lo); hi = mm(hi);
    if (hi - lo > 0.004) rows.push(['top of cover, high end', hi], ['top of cover, low end', lo]); else rows.push(['top of cover', hi]);
    const wt = [...new Set(P.filter(p => p.wl).map(p => p.z1).filter(v => it.wt.some(w => (Array.isArray(w) ? w[0] : w) === v)))].sort((a, b) => b - a); rows.push(wt.length > 1 ? ['top of walls, by stretch', null, wt.map(fmt).join(' / ')] : ['top of walls', wt[0]], ['top of base', zb], ['underside of base', z0], ['cover slabs', null, n]); P.H = H; }
  // architectural items (rooms, walls, doors, windows, roof and external finishes): they stand between the finished floor and the wall top of their building; heights are typical, not read per element
  // Walls: floor to wall top, or the height band of a piece over a door / under or over a window (it.hz, metres above floor level).
  // Doors and windows with an opening rectangle in the wall (it.op = [[e0, n0, e1, n1, leaves]], heights from the door and window schedules: it.dh, it.ws, it.wh)
  // are built from parts: frame, leaf or shutter curtain, glass, handle. A part can carry f (lighter or darker than the item colour) or gl (glass).
  // which way the leaves of a door swing, read from the arcs of the architectural plan: for each leaf [hinge end: 0 = the lower coordinate, 1 = the higher one; side it opens to: 1 = towards higher E or N, -1 = lower, 0 = the plan does not say (or both ways)].
  // Used for the side of the handle and by walkdoors.js, which opens the doors in the walkthrough.
  const ARCS = new Map();
  function arcsOf(bn) { let L = ARCS.get(bn); if (L) return L; ARCS.set(bn, L = []); for (const b of D.arch || []) if (b.name === bn) for (const p of b.d || []) { if (p.length < 4) continue; const a = p[0], m = p[p.length >> 1], c = p[p.length - 1], q = 2 * (a[0] * (m[1] - c[1]) + m[0] * (c[1] - a[1]) + c[0] * (a[1] - m[1])); if (Math.abs(q) < 1e-6) continue;
      const s = v => v[0] * v[0] + v[1] * v[1], x = (s(a) * (m[1] - c[1]) + s(m) * (c[1] - a[1]) + s(c) * (a[1] - m[1])) / q, y = (s(a) * (c[0] - m[0]) + s(m) * (a[0] - c[0]) + s(c) * (m[0] - a[0])) / q, r = Math.hypot(a[0] - x, a[1] - y); if (r > 0.3 && r < 3 && p.every(v => Math.abs(Math.hypot(v[0] - x, v[1] - y) - r) < 0.05 * r + 0.02)) L.push({ c: [x, y], r, m }); } return L; }
  function swings(bn, a0, a1, cm, hz, n) { const H = [[], []], w = (a1 - a0) / n; for (const { c, r, m } of arcsOf(bn)) { const u = c[hz ? 0 : 1], v = c[hz ? 1 : 0], e = Math.abs(u - a0) <= Math.abs(u - a1) ? 0 : 1, d = Math.abs(u - (e ? a1 : a0)); if (Math.abs(v - cm) > 0.35 || d > 0.25 || Math.abs(r - w) > 0.3) continue; H[e].push([d + Math.abs(r - w), m[hz ? 1 : 0] > cm ? 1 : -1]); }
    const best = e => { const L = H[e].sort((x, y) => x[0] - y[0]); return L.length ? [L[0][0], L.some(x => x[1] !== L[0][1] && x[0] < L[0][0] + 0.05) ? 0 : L[0][1]] : null; }, A0 = best(0), A1 = best(1);
    return n === 2 ? [[0, A0 ? A0[1] : A1 ? A1[1] : 0], [1, A1 ? A1[1] : A0 ? A0[1] : 0]] : [A1 && (!A0 || A1[0] < A0[0]) ? [1, A1[1]] : [0, A0 ? A0[1] : 0]]; }
  function archLv(it) { const b = (D.arch || []).find(x => x.name === it.bn), H0 = b ? bldLevels(b) : { ffl: 100.3, top: 104.3 }, polys = (it.g || []).filter(g => g.k === 'p').map(g => g.p), P = [];
    // An architectural item with its own solids (AXT: canopies, roof access ladders, handrails): it.sol = [{r: rings, z: [bottom, top], f: shade, tn: material tint, gl: glass, n / nb: level names}], read from the roof plans and elevations
    if (Array.isArray(it.sol) && it.sol.length) { const rows = [], seen = new Set(); let lo = 1e9, hi = -1e9;
      it.sol.forEach((s, i) => { const a = +s.z[0], c = +s.z[1]; if (!(c > a) || !s.r || !s.r.length) return; P.push({ k: 'x', rings: s.r, z0: a, z1: c, ...(s.f ? { f: s.f } : {}), ...(s.tn ? { tn: s.tn } : {}), ...(s.gl ? { gl: 1 } : {}), ...(i ? { part: 1 } : {}) }); lo = Math.min(lo, a); hi = Math.max(hi, c);
        for (const [n, v] of [[s.n === '' ? '' : s.n || (i ? '' : 'top'), c], [s.nb || '', a]]) if (n && !seen.has(n + v)) { seen.add(n + v); rows.push([n, v]); } });
      if (!P.length) return null; rows.sort((x, y) => y[1] - x[1]); return { P, z0: lo, z1: hi, as: it.zn ? String(it.zn) : '', rows, rm: '' }; }
    // external blockwork of the steel buildings stops at the top of wall level of the section (cladding above): lv3 wte
    const H = it.ty === 'AWL' && H0.etop != null && H0.etop < H0.top && (/^External/.test(it.info || '') || (it.top && /^External/.test(it.top.nm || ''))) ? { ...H0, top: H0.etop } : it.ty === 'AWL' && it.wt != null ? { ...H0, top: +it.wt } /* this wall's own top level, read from a section (Maintenance Workshop partitions) */ : H0; const F = it.fz != null ? +it.fz : H.ffl /* it.fz: the item's own base level, for items outside the buildings (step-up transformer fence, mesh and gate) */; let z0 = F, z1 = H.top;
    // a box along the opening: a = along the wall, c = across it
    const bx = (o, hz, a0, a1, c0, c1, za, zb, x) => { if (a1 - a0 < 0.005 || zb - za < 0.005) return; const r = hz ? [[a0, c0], [a1, c0], [a1, c1], [a0, c1]] : [[c0, a0], [c1, a0], [c1, a1], [c0, a1]]; P.push({ k: 'x', rings: [r], z0: za, z1: zb, ...x }); };
    if (it.ty === 'ARM') { z0 = F - 0.1; z1 = F + 0.02;
      // Raised access floor (Ammar 23 Dec): rooms with a Raised Floor stage are drawn as floor panels at finished floor level on pedestals standing on the slab below
      // (standard 240010: panels on adjustable pedestals, height "see building section"). Slab top = the grade slab under the room (gs item), else it.rfz, else 300 mm below (the standard's minimum).
      const sq = D.asq && it.sq != null ? D.asq[it.sq] : it.st;
      if (sq && sq.includes('Raised Floor') && polys.length) { const lb = it.lab || {}, bb0 = box(polys[0]), cx = lb.x != null ? lb.x : (bb0[0] + bb0[2]) / 2, cy = lb.y != null ? lb.y : (bb0[1] + bb0[3]) / 2; let zs = null;
        for (const o of A.items) if (o.gs && o.bn === it.bn && o.z && o.g.some(g => g.k === 'p' && inPoly(cx, cy, g.p))) { zs = o.z[1]; break; }
        if (zs == null) zs = it.rfz != null ? +it.rfz : F - 0.3; const m = /(\d{3})\s*x\s*(\d{3})\s*mm[^·]*raised/i.exec(it.info || ''), pw = m ? +m[1] / 1000 : 0.6, pt = 0.04, top = F + 0.02, hp = 0.03;
        z0 = zs; z1 = top; for (const r of polys) P.push({ k: 'x', rings: [r], z0: top - pt, z1: top });
        // panel joints: thin darker strips on the grid lines, cut to the room outline
        for (const r of polys) { const q = box(r), cut = (v, ax) => { const xs = []; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i][ax], b2 = r[j][ax]; if ((a > v) !== (b2 > v)) xs.push(r[i][1 - ax] + (v - a) / (b2 - a) * (r[j][1 - ax] - r[i][1 - ax])); } return xs.sort((m, n) => m - n); }, w = 0.008;
          for (const ax of [0, 1]) for (let v = Math.ceil((q[ax] + 0.05) / pw) * pw; v < q[ax + 2] - 0.05; v += pw) { const xs = cut(v, ax); for (let i = 0; i + 1 < xs.length; i += 2) { const a = xs[i], b2 = xs[i + 1]; if (b2 - a < 0.05) continue; P.push({ k: 'x', rings: [ax ? [[a, v - w], [b2, v - w], [b2, v + w], [a, v + w]] : [[v - w, a], [v + w, a], [v + w, b2], [v - w, b2]]], z0: top - 0.01, z1: top + 0.003, f: 0.55 }); } } }
        if (top - pt - zs > 0.05) for (const r of polys) { const q = box(r), x0 = Math.ceil((q[0] + 0.05) / pw) * pw, y0 = Math.ceil((q[1] + 0.05) / pw) * pw;
          for (let x = x0; x < q[2] - 0.05; x += pw) for (let y = y0; y < q[3] - 0.05; y += pw) if (inPoly(x, y, r)) { P.push({ k: 'x', rings: [[[x - hp, y - hp], [x + hp, y - hp], [x + hp, y + hp], [x - hp, y + hp]]], z0: zs, z1: top - pt, f: 0.6 });
            P.push({ k: 'x', rings: [[[x - 0.06, y - 0.06], [x + 0.06, y - 0.06], [x + 0.06, y + 0.06], [x - 0.06, y + 0.06]]], z0: zs, z1: zs + 0.012, f: 0.6 }); } } }
      // False ceiling (Ammar 23 Dec): rooms with a False Ceiling stage get the ceiling as an underside-only sheet with its tile grid (ceilP), so it is seen from inside the room
      // (walk mode, low views) and never hides the room from above. Level = it.cz, else the building's lv3 cl (read from sections / reflected ceiling plans), else 3.0 m above the floor.
      if (sq && sq.includes('False Ceiling') && polys.length) { if (!P.length) { if (it.ev) P.push({ k: 'x', rings: polys, eo: 1, z0, z1 }); else for (const r of polys) P.push({ k: 'x', rings: [r], z0, z1 }); } const LBn = LB[it.bn] || {}, cz0 = it.cz != null ? +it.cz : LBn.cl != null ? +LBn.cl : F + 3;
        // it.ca = [[outline, level], ...]: a ceiling in more than one level (Canteen dining area), it.cu = [[e0, n0, e1, n1, bottom, top], ...]: the upstands between the levels
        for (const u of it.cu || []) P.push({ k: 'x', rings: [[[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]]], z0: u[4], z1: u[5], f: 1.2, cu: 1, part: 1 });
        for (const [r, cz] of it.ca || polys.map(r => [r, cz0])) if (cz < H.top + 0.5) ceilP(P, r, cz, it.cg); }
    } else if (it.sh) { // sloping solids: roof sheeting faces and wall cladding up to the roof line; each = convex plan polygon with a bottom and a top level per corner
      z0 = 1e9; z1 = -1e9; it.sh.forEach((h, i) => { let a = 1e9, c = -1e9; for (const v of h) { a = Math.min(a, v[2]); c = Math.max(c, v[3]); } P.push({ k: 'h', p: h, rings: [h.map(v => [v[0], v[1]])], z0: a, z1: c, part: 1 }); z0 = Math.min(z0, a); z1 = Math.max(z1, c); });
    } else if (it.ty === 'ARF' && it.rz) { z0 = 1e9; z1 = -1e9; polys.forEach((r, i) => { const z = it.rz[Math.min(i, it.rz.length - 1)]; P.push({ k: 'x', rings: [r], z0: +z[0], z1: +z[1], ...(i ? { part: 1 } : {}) }); z0 = Math.min(z0, +z[0]); z1 = Math.max(z1, +z[1]); });
    } else if (it.ty === 'ARF') { z0 = H.top + 0.2; z1 = H.top + 0.35; } else if (it.ty === 'AEX') { z1 = H.top + 0.2; const pw = D.items.find(o => o.ty === 'PAR' && o.bn === it.bn && !o.z), pz = pw ? elOf(pw.info) : null; if (pz != null) z1 = Math.max(z1, pz + (+(LB[it.bn] || {}).par || 1)); /* the finish runs up the outside of the roof parapet */ /* the band is drawn 0.66 m outside the wall face so that it is easy to tap on a flat plan; in 3D it is pulled in to 0.12 m so that the door canopies, ladders and handrails (AXT) stand clear of it */ if (it.ev && polys.length > 1 && D.items.some(o => o.ty === 'AXT' && o.bn === it.bn)) { const R = ccw(clean(polys[0]), true), g = offset(R, 0.54) || (!it.sh && offset(sharpC(R) || [], 0.54)); if (g && g.length >= 3) { polys[0] = g; const h = !it.sh && polys.length === 2 && (offset(g, 0.115) || offset(sharpC(g) || [], 0.115)); if (h && h.length >= 3) polys[1] = h; /* a skin on the outside of the wall: the 1.2 m wide band of the plan came through the walls into the rooms and over the parapet */ } } }
    else if (it.ty === 'AWL' && it.fn) { // chain link fence: posts about every 2.5 m, top and bottom rails, mesh as thin bars both ways
      const fh = +it.fh || 2; z1 = F + fh;
      for (const r of polys) { const q = box(r), hz = q[2] - q[0] >= q[3] - q[1], a0 = hz ? q[0] : q[1], a1 = hz ? q[2] : q[3], cm = hz ? (q[1] + q[3]) / 2 : (q[0] + q[2]) / 2, o = null, L = a1 - a0, np = Math.max(1, Math.round(L / 2.5));
        for (let k = 0; k <= np; k++) { const a = a0 + L * k / np; bx(o, hz, a - 0.03, a + 0.03, cm - 0.03, cm + 0.03, F, z1, { f: 0.6, tn: 1, ...(k ? { part: 1 } : {}) }); }
        bx(o, hz, a0, a1, cm - 0.02, cm + 0.02, z1 - 0.04, z1, { f: 0.6, tn: 1, part: 1 }); bx(o, hz, a0, a1, cm - 0.02, cm + 0.02, F + 0.03, F + 0.07, { f: 0.6, tn: 1, part: 1 });
        const nv = Math.max(2, Math.round(L / 0.2)), nh = Math.max(2, Math.round(fh / 0.2)); for (let i = 1; i < nv; i++) { const v = a0 + L * i / nv; bx(o, hz, v - 0.006, v + 0.006, cm - 0.006, cm + 0.006, F + 0.07, z1 - 0.04, { f: 0.85, tn: 1, part: 1 }); }
        for (let i = 1; i < nh; i++) { const z = F + fh * i / nh; bx(o, hz, a0, a1, cm - 0.006, cm + 0.006, z - 0.006, z + 0.006, { f: 0.85, tn: 1, part: 1 }); } } }
    else if (it.ty === 'AWL' && it.rl && (LB[it.bn] || {}).rp) { // walls that run up to a sloping roof: rp = {a: axis of the slope, c: ridge or high side, z: level there, s: slope}; kb = concrete kerb under the wall
      const R = LB[it.bn].rp, ax = R.a === 'n' ? 1 : 0, zr = v => +R.z - +R.s * Math.abs(v - +R.c), zb = F + (it.hz ? +it.hz[0] || 0 : 0), zt = it.hz && it.hz[1] != null ? F + +it.hz[1] : 1e9, kb = zb < F + 0.01 ? +it.kb || 0 : 0; z0 = zb; z1 = -1e9;
      for (const r of polys) { const q = box(r); if (kb) { P.push({ k: 'x', rings: [r], z0: zb, z1: zb + kb, f: 0.8, kb: 1, ...(P.length ? { part: 1 } : {}) }); }
        const cuts = [q[ax], ...(q[ax] < R.c - 0.01 && q[ax + 2] > +R.c + 0.01 ? [+R.c] : []), q[ax + 2]];
        for (let i = 0; i + 1 < cuts.length; i++) { const b4 = q.slice(); b4[ax] = cuts[i]; b4[ax + 2] = cuts[i + 1]; const h = [[b4[0], b4[1]], [b4[2], b4[1]], [b4[2], b4[3]], [b4[0], b4[3]]].map(c => [c[0], c[1], zb + kb, Math.min(zt, zr(c[ax]))]); let hi = -1e9, lo = 1e9; for (const v of h) { hi = Math.max(hi, v[3]); lo = Math.min(lo, v[3]); } if (lo - zb - kb < 0.03) continue; z1 = Math.max(z1, hi); P.push({ k: 'h', p: h, rings: [h.map(v => [v[0], v[1]])], z0: zb + kb, z1: hi, ...(P.length ? { part: 1 } : {}) }); } }
      if (!P.length) return null; if (z1 < z0) z1 = z0 + kb; }
    else if (it.ty === 'AWL' && it.hz) { z0 = F + (+it.hz[0] || 0); z1 = it.hz[1] != null ? Math.min(F + +it.hz[1], H.top) : H.top; if (z1 - z0 < 0.03) return null; }
    else if (it.ty === 'ADR' && it.op) { const dh = it.dk === 'sh' ? +it.dh || 2.2 : Math.min(+it.dh || 2.2, H.top - F), top = F + dh, fw = 0.06, pr = 0.025; z1 = top;
      for (const o of it.op) { const hz = o[2] - o[0] >= o[3] - o[1], a0 = hz ? o[0] : o[1], a1 = hz ? o[2] : o[3], c0 = hz ? o[1] : o[0], c1 = hz ? o[3] : o[2], cm = (c0 + c1) / 2, nl = o[4] || 1, oi = it.op.indexOf(o), SW = 'sl dl cu mg'.includes(it.dk) ? swings(it.bn, a0, a1, cm, hz, nl) : [], dr = k => ({ dr: { o: oi, k, w: SW[k] } }) /* dr: a solid that moves with leaf k of opening o (walkdoors.js) */;
        if (it.dk === 'cu') { // toilet or shower cubicle door: a thin leaf standing clear of the floor, no frame (its fixed panels, cp, are drawn once below)
          bx(o, hz, a0 + 0.005, a1 - 0.005, cm - 0.015, cm + 0.015, F + 0.12, top, { f: 1.05, ...dr(0) }); const c = SW[0][0] ? a0 + 0.05 : a1 - 0.1; bx(o, hz, c, c + 0.05, cm - 0.05, cm + 0.05, F + 1.0, F + 1.04, { f: 0.45, part: 1, ...dr(0) }); continue; }
        bx(o, hz, a0, a1, c0 - 0.03, c1 + 0.03, F - 0.1, F + 0.02, { f: 0.62, part: 1 }); // the floor runs through the door opening (Ammar 23 Dec: no openings in the floor at the doors)
        if (it.dk === 'mg') { // steel mesh gate (door schedule): posts, framed panels of the widths in gw (fixed side panels and leaves), mesh as thin bars both ways
          const gw = it.gw && it.gw.length ? it.gw : [a1 - a0], tw = gw.reduce((m, n) => m + n, 0), k = (a1 - a0) / tw, sd = (gw.length - nl) / 2; let x = a0;
          for (const [i, w0] of gw.entries()) { const mv = i >= sd && i < sd + nl ? dr(i - sd) : {}, w = w0 * k, p0 = x, p1 = x + w; x = p1; bx(o, hz, p0, p0 + 0.05, cm - 0.03, cm + 0.03, F, top, { f: 0.6, tn: 1, part: 1, ...mv }); bx(o, hz, p1 - 0.05, p1, cm - 0.03, cm + 0.03, F, top, { f: 0.6, tn: 1, part: 1, ...mv }); bx(o, hz, p0 + 0.05, p1 - 0.05, cm - 0.03, cm + 0.03, top - 0.05, top, { f: 0.6, tn: 1, part: 1, ...mv }); bx(o, hz, p0 + 0.05, p1 - 0.05, cm - 0.03, cm + 0.03, F + 0.05, F + 0.1, { f: 0.6, tn: 1, part: 1, ...mv });
            const nv = Math.max(2, Math.round((w - 0.1) / 0.15)), nh = Math.max(2, Math.round((dh - 0.15) / 0.15)); for (let i = 1; i < nv; i++) { const v = p0 + 0.05 + (w - 0.1) * i / nv; bx(o, hz, v - 0.006, v + 0.006, cm - 0.006, cm + 0.006, F + 0.1, top - 0.05, { f: 0.85, tn: 1, part: 1, ...mv }); }
            for (let i = 1; i < nh; i++) { const z = F + 0.1 + (dh - 0.15) * i / nh; bx(o, hz, p0 + 0.05, p1 - 0.05, cm - 0.006, cm + 0.006, z - 0.006, z + 0.006, { f: 0.85, tn: 1, part: 1, ...mv }); } }
          continue; }
        if (it.dk === 'sh') { // rolling shutter: side guides, slatted curtain, and the roller box over the opening on the inside of the building only, clear of the door canopy outside. it.sb = [side: 1 = towards higher E or N, -1 = lower, depth, height]; without it no box is drawn (Logistics has its own outside boxes, LOG-SH)
          bx(o, hz, a0, a0 + 0.08, c0 - pr, c1 + pr, F, top, { f: 0.7, part: 1 }); bx(o, hz, a1 - 0.08, a1, c0 - pr, c1 + pr, F, top, { f: 0.7, part: 1 });
          const n = Math.max(4, Math.round(dh / 0.3)), st = dh / n; for (let k = 0; k < n; k++) bx(o, hz, a0 + 0.08, a1 - 0.08, cm - (k % 2 ? 0.03 : 0.045), cm + (k % 2 ? 0.03 : 0.045), F + k * st, F + (k + 1) * st, { f: k % 2 ? 1.08 : 0.9, tn: 1, part: k ? 1 : 0, ...dr(0) });
          if (it.sb) { const [sd, bd, bh] = it.sb; bx(o, hz, a0, a1, sd > 0 ? c1 : c0 - bd, sd > 0 ? c1 + bd : c0, top, top < H.top ? Math.min(top + bh, H.top) : top + bh, { f: 0.7, part: 1 }); } continue; }
        bx(o, hz, a0, a0 + fw, c0 - pr, c1 + pr, F, top, { f: 0.68, ...(it.dk === 'fr' ? {} : { part: 1 }) }); bx(o, hz, a1 - fw, a1, c0 - pr, c1 + pr, F, top, { f: 0.68, part: 1 }); bx(o, hz, a0 + fw, a1 - fw, c0 - pr, c1 + pr, top - fw, top, { f: 0.68, part: 1 });
        if (it.dk === 'fr') continue; // a door frame without a leaf
        const w = (a1 - a0 - 2 * fw) / nl, alu = /Aluminium/i.test(it.info || ''), tn = /Timber/i.test(it.info || '') ? 2 : 1;
        // a board of the leaf from x0 to x1 and y0 to y1, open where the glass stands: G = [from, to, bottom, top] of the pane
        const board = (x0, x1, t, y0, y1, G, s) => { if (!G) return bx(o, hz, x0, x1, cm - t, cm + t, y0, y1, s); const q = { ...s, part: 1 }; bx(o, hz, x0, x1, cm - t, cm + t, G[3], y1, s); /* not a part: its outline answers a near miss, at the top of the leaf */ bx(o, hz, x0, x1, cm - t, cm + t, y0, G[2], q); bx(o, hz, x0, G[0], cm - t, cm + t, G[2], G[3], q); bx(o, hz, G[1], x1, cm - t, cm + t, G[2], G[3], q); };
        for (let k = 0; k < nl; k++) { const l0 = a0 + fw + k * w + 0.008, l1 = a0 + fw + (k + 1) * w - 0.008, lt = top - fw - 0.008, c = (l0 + l1) / 2, G = !it.gl ? null : alu || it.gl === 2 ? [l0 + 0.09, l1 - 0.09, F + 0.25, lt - 0.1] : [c - 0.1, c + 0.1, F + 1.2, Math.min(F + 1.8, lt - 0.1)];
          board(l0 - (k ? 0.008 : 0.013), l1 + (k < nl - 1 ? 0.008 : 0.013), 0.008, F + 0.005, top - fw + 0.005, G && [G[0] - 0.005, G[1] + 0.005, G[2] - 0.005, G[3] + 0.005], { f: 0.5, tn, part: 1, ...dr(k) }); // rebate behind the joints: no daylight between the two leaves or between leaf and frame
          board(l0, l1, 0.025, F + 0.01, lt, G, { f: 1.05, tn, ...dr(k) }); if (G) bx(o, hz, G[0], G[1], cm - 0.006, cm + 0.006, G[2], G[3], { gl: 1, part: 1, ...dr(k) });
          const hs = SW[k][0] ? l0 + 0.04 : l1 - 0.16; /* the handle is opposite the hinge */ bx(o, hz, hs, hs + 0.12, cm - 0.075, cm + 0.075, F + 1.0, F + 1.06, { f: 0.45, part: 1, ...dr(k) }); } }
      for (const c of it.cw || []) P.push({ k: 'x', rings: [[[c[0], c[1]], [c[2], c[1]], [c[2], c[3]], [c[0], c[3]]]], z0: F - 0.1, z1: F + 0.02, f: 0.62, part: 1 });
      for (const c of it.cp || []) P.push({ k: 'x', rings: [[[c[0], c[1]], [c[2], c[1]], [c[2], c[3]], [c[0], c[3]]]], z0: F + (c[4] != null ? +c[4] : 0.12), z1: c[5] != null ? F + +c[5] : top, f: 0.95, part: 1 }); }
    else if (it.ty === 'AWN' && it.op && it.fw) { // glazed partitions and folding walls: fw = [[panel width, [[from, to, 'g' glass | 's' solid], ...]], ...], heights above the floor
      const p = 0.05; z0 = F + (+it.ws || 0); z1 = Math.min(z0 + (+it.wh || 3), H.top - 0.05); let first = true;
      for (const o of it.op) { const hz = o[2] - o[0] >= o[3] - o[1], a0 = hz ? o[0] : o[1], a1 = hz ? o[2] : o[3], c0 = hz ? o[1] : o[0], c1 = hz ? o[3] : o[2], cm = (c0 + c1) / 2, k = (a1 - a0) / it.fw.reduce((m, n) => m + n[0], 0); let x = a0;
        bx(o, hz, a0, a1, c0 - 0.03, c1 + 0.03, F - 0.1, F + 0.02, { f: 0.62, part: 1 }); bx(o, hz, a0, a1, cm - 0.045, cm + 0.045, z1 - p, z1, { f: 0.72, part: 1 });
        for (const [w0, cells] of it.fw) { const x0 = x, x1 = x + w0 * k; x = x1; bx(o, hz, x0, x0 + p / 2, cm - 0.04, cm + 0.04, z0, z1 - p, { f: 0.72, part: 1 }); bx(o, hz, x1 - p / 2, x1, cm - 0.04, cm + 0.04, z0, z1 - p, { f: 0.72, part: 1 });
          for (const [za, zb, t] of cells) { const lo = z0 + za, hi = Math.min(z0 + zb, z1); bx(o, hz, x0 + p / 2, x1 - p / 2, cm - 0.035, cm + 0.035, lo, lo + p, { f: 0.72, part: 1 }); bx(o, hz, x0 + p / 2, x1 - p / 2, cm - 0.035, cm + 0.035, hi - p, hi, { f: 0.72, part: 1 });
            bx(o, hz, x0 + p / 2, x1 - p / 2, cm - (t === 'g' ? 0.012 : 0.025), cm + (t === 'g' ? 0.012 : 0.025), lo + p, hi - p, { ...(t === 'g' ? { gl: 1 } : { f: 1.05, tn: 1 }), ...(first ? {} : { part: 1 }) }); first = false; } } } }
    else if (it.ty === 'AWN' && it.op) { const fw = 0.055, pr = 0.02; z0 = Math.min(F + (+it.ws || 0), H.top - 0.4); z1 = Math.min(z0 + (+it.wh || 1.3), H.top - 0.05);
      for (const o of it.op) { const hz = o[2] - o[0] >= o[3] - o[1], a0 = hz ? o[0] : o[1], a1 = hz ? o[2] : o[3], c0 = hz ? o[1] : o[0], c1 = hz ? o[3] : o[2], cm = (c0 + c1) / 2;
        bx(o, hz, a0 + fw, a1 - fw, cm - 0.015, cm + 0.015, z0 + fw, z1 - fw, { gl: 1 });
        bx(o, hz, a0, a0 + fw, c0 - pr, c1 + pr, z0, z1, { f: 0.72, part: 1 }); bx(o, hz, a1 - fw, a1, c0 - pr, c1 + pr, z0, z1, { f: 0.72, part: 1 }); bx(o, hz, a0 + fw, a1 - fw, c0 - pr, c1 + pr, z0, z0 + fw, { f: 0.72, part: 1 }); bx(o, hz, a0 + fw, a1 - fw, c0 - pr, c1 + pr, z1 - fw, z1, { f: 0.72, part: 1 });
        const n = it.pn || (a1 - a0 > 1.3 ? Math.round((a1 - a0) / 0.8) : 1); /* pn: panes of the window schedule */ for (let k = 1; k < n; k++) { const x = a0 + (a1 - a0) * k / n; bx(o, hz, x - 0.022, x + 0.022, cm - 0.04, cm + 0.04, z0 + fw, z1 - fw, { f: 0.72, part: 1 }); }
        for (const t of it.tl || (it.pn == null && z1 - z0 > 1.8 ? [(z1 - z0) / 2] : [])) { const zm = z0 + t; /* tl: transoms, metres above the sill */ bx(o, hz, a0 + fw, a1 - fw, cm - 0.04, cm + 0.04, zm - 0.022, zm + 0.022, { f: 0.72, part: 1 }); } } }
    else if (it.ty === 'ADR') z1 = Math.min(F + 2.1, H.top); else if (it.ty === 'AWN') { z0 = Math.min(F + 0.9, H.top - 0.4); z1 = Math.min(F + 2.1, H.top - 0.1); }
    if (!P.length) { if (it.ev) P.push({ k: 'x', rings: polys, eo: 1, z0, z1 }); else for (const r of polys) P.push({ k: 'x', rings: [r], z0, z1 }); }
    // the foot of a wall: foot() moves the solids that start at level a down to b, sloping ones (k h) with their corners
    const foot = (a, b) => { for (const p of P) if (Math.abs(p.z0 - a) < 1e-6) { p.z0 = b; if (p.k === 'h') p.p = p.p.map(v => [v[0], v[1], Math.abs(v[2] - a) < 1e-6 ? b : v[2], v[3]]); } if (Math.abs(z0 - a) < 1e-6) z0 = b; };
    if (it.ty === 'AWL' && !it.fn && it.fz == null) { const t = +(LB[it.bn] || {}).toc; if (t < F && F - t < 0.2) foot(F, t); } // masonry starts on the plinth beam, not at the finished floor
    if (it.ft != null && P.length) foot(Math.min(...P.map(p => p.z0)), +it.ft); // ft: this wall or outside finish starts lower than that: a partition on the slab, a kerb in the ground, a finish that runs down to the apron
    return { P, z0, z1, as: H0.wsrc && it.ty === 'AWL' ? '' : 'wall top is typical', rows: [['top', z1], ['bottom', z0]], rm: '' }; }
  // A tree as solids: planting pit, trunk and branches (pipes) and crown (k 'b' = leafy ball: centre c, radius r across and q up). The same place always gives the same tree.
  function treeParts(s, [e, n]) { const z = +s.z, H = +s.H || 6, R = (+s.D || 4) / 2, sh = s.tr === 'shrub', P = [], rnd = (h => () => { h = Math.imul(h ^ h >>> 15, 2246822519) + 0x6d2b79f5 | 0; return (h ^ h >>> 13) >>> 0; })(Math.round(e * 97 + n * 1009)), f = () => rnd() / 4294967296;
    const ball = (x, y, l, r, q, o) => P.push({ k: 'b', c: [e + x, n + y, z + l], r, q, sd: rnd() % 997, z0: z + l - q, z1: z + l + q, part: 1, lf: 1, ...o }), pipe = (p, r, S, o) => P.push({ k: 't', p, r, S, z0: p[0][2], z1: p[p.length - 1][2], tn: 2, ...o });
    P.push({ k: 'x', rings: [[[e - 0.5, n - 0.5], [e + 0.5, n - 0.5], [e + 0.5, n + 0.5], [e - 0.5, n + 0.5]]], z0: z - 1, z1: z + 0.02, part: 1, pit: 1 });
    const a0 = f() * 6.283; if (sh) { pipe([[e, n, z], [e, n, z + H * 0.35]], 0.06, 5); const m = 8; ball(0, 0, H * 0.55, R * 0.72, H * 0.38); for (let i = 0; i < m; i++) { const a = a0 + i / m * 6.283, d = R * (0.5 + f() * 0.16), l = H * (0.3 + 0.42 * f()), r = R * (0.34 + f() * 0.14); ball(Math.cos(a) * d, Math.sin(a) * d, l, r, r * 0.95, i % 4 !== 3 ? { fw: 1 } : {}); } ball(R * 0.15, -R * 0.1, H * 0.8, R * 0.42, H * 0.2, { fw: 1 }); return P; }
    // eucalyptus: a slim, slightly leaning trunk that forks at about a third of its height, and a loose crown of separate leaf masses
    const lx = (f() - 0.5) * 0.5, ly = (f() - 0.5) * 0.5, fk = H * (0.32 + f() * 0.06), top = [e + lx, n + ly, z + fk]; pipe([[e, n, z], [e + lx * 0.35, n + ly * 0.35, z + fk * 0.5], top], 0.13, 7);
    const m = 4; for (let i = 0; i < m; i++) { const a = a0 + (i + f() * 0.5) / m * 6.283, d = R * (0.42 + f() * 0.2), l = H * (0.56 + f() * 0.16), x = lx + Math.cos(a) * d, y = ly + Math.sin(a) * d; pipe([top, [e + lx + Math.cos(a) * d * 0.45, n + ly + Math.sin(a) * d * 0.45, z + (fk + l) / 2], [e + x, n + y, z + l]], 0.06, 5, { part: 1 }); const r = R * (0.42 + f() * 0.1); ball(x, y, l, r, r * 0.8); ball(x * 1.15 - ly * 0.3, y * 1.15 + lx * 0.3, l - r * 0.75, r * 0.62, r * 0.55); }
    pipe([top, [e + lx * 1.4, n + ly * 1.4, z + H * 0.8]], 0.07, 5, { part: 1 }); ball(lx, ly, H * 0.8, R * 0.52, R * 0.46); ball(lx + (f() - 0.5) * 0.6, ly + (f() - 0.5) * 0.6, H * 0.91, R * 0.32, H * 0.09); return P; }
  // the axis of a body of revolution: from its first point to the point farthest from it; [e, n, up] direction, upright when all points are at one place
  function axisOf(v) { const o = v[0]; let b = null, bd = 1e-6; for (const p of v) { const d = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]); if (d > bd) { bd = d; b = p; } } return { o, d: b ? [(b[0] - o[0]) / bd, (b[1] - o[1]) / bd, (b[2] - o[2]) / bd] : [0, 0, 1] }; }
  function levels(it) {
    if (it.arc && !(Array.isArray(it.sol) && it.sol.length)) return archLv(it);   // an architectural item with its own solids (step-up transformer walls and side sheeting) is built from them, below
    // An item can carry its own solids, read from its drawing: it.sol = [{r: [ring, ...] (first the outline, then holes; eo: 1 = even-odd ring set), z: [bottom, top], n: name of the level}].
    // Used by the foundations shown for information only (it.inf); the first solid is the body, the others are parts standing on it.
    // Two more kinds of solid: h = [[e, n, bottom, top], ...] a sloping solid over a convex plan polygon (ramps, rafters, roof panels), t = [[e, n, level], ...] a pipe of radius d along that line (handrails, ladder rungs).
    // v = [[e, n, level, radius], ...] a body of revolution: the radius at points along one straight axis of any direction, S sides (24). First point = last point gives a ring (wind girder, kerb, flange).
    // m = [e, n, up, ...] whole millimetres from the point o = [E, N, level], i = [corner numbers, three for each triangle, anticlockwise seen from outside]: a shape taken from a 3D model.
    // Equipment (type EQP: tanks, turbines, stacks, vessels; Ammar 24 Dec: "model any equpment that we have information about, and keep it gray for information, they will not appear in the other tabs, only in the all tab"; grey in the Progress look only, since 25 Dec the Realistic look shows its colours, key fi)
    // is built from all of these kinds; its solids name a level only when n is given.
    // And tr = 'tree' | 'shrub': one tree at every point of p, standing on level z, H high with a crown of diameter D (landscaping, see treeParts).
    if (Array.isArray(it.sol) && it.sol.length) { const P = [], rows = []; let lo = 1e9, hi = -1e9; const seen = new Set();
      it.sol.forEach((s, i) => { let a, c; const o = { ...(s.f ? { f: s.f } : {}), ...(s.tn ? { tn: s.tn } : {}), ...(s.gl ? { gl: 1 } : {}), ...(s.mt ? { mt: s.mt } : {}), ...(s.fi ? { fi: s.fi } : {}) /* surface and finish in the realistic look, see m3dreal.js */, ...(s.pk ? { pk: 1 } : {}) /* for taps and outlines only, drawn by gra.js */, ...(s.gt || (it.ext === 'drain' && s.tn === 1 && s.z) ? { gt: s.gt || GRT0(s) } : {}) /* a grating: this body answers taps, grate.js draws it */, ...(it.ty === 'DCH' ? { vis: 1 } : {}), ...(i ? { part: 1 } : {}) };
        if (s.tr) { for (const q of s.p) P.push(...treeParts(s, q)); if (it.ew) for (const q of P) delete q.tn; /* Early Works are grey in the Progress look: no timber colour on the trunks */ a = +s.z; c = a + (+s.H || 6); }
        else if (s.h) { a = 1e9; c = -1e9; for (const v of s.h) { a = Math.min(a, v[2]); c = Math.max(c, v[3]); } P.push({ k: 'h', p: s.h, rings: [s.h.map(v => [v[0], v[1]])], z0: a, z1: c, ...o }); }
        else if (s.t) { if (s.t.length < 2) return; const r = +s.d || 0.025; a = 1e9; c = -1e9; s.t.forEach((v, j) => { let e = r; if (it.ty === 'EQP') { const w = s.t[j ? j - 1 : 1], l = Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2]) || 1; e = r * Math.hypot(v[0] - w[0], v[1] - w[1]) / l; } /* an upright pipe ends at its end, not a radius further */ a = Math.min(a, v[2] - e); c = Math.max(c, v[2] + e); }); P.push({ k: 't', p: s.t, r, S: s.S || 6, z0: a, z1: c, ...(s.j ? { j: 1 } : {}) /* pipe with bends: no gaps at the corners */, ...o }); }
        else if (s.v) { if (s.v.length < 2) return; const X = axisOf(s.v); a = 1e9; c = -1e9; for (const v of s.v) { const r = v[3] * Math.sqrt(Math.max(0, 1 - X.d[2] * X.d[2])); a = Math.min(a, v[2] - r); c = Math.max(c, v[2] + r); } P.push({ k: 'v', p: s.v, S: s.S || 24, z0: a, z1: c, ...o }); }
        else if (s.m) { a = 1e9; c = -1e9; for (let j = 2; j < s.m.length; j += 3) { const v = s.o[2] + s.m[j] / 1000; a = Math.min(a, v); c = Math.max(c, v); } P.push({ k: 'm', m: s.m, i: s.i, w: s.o, dp: s.dp || 0, z0: a, z1: c, ...o }); }
        else { a = +s.z[0]; c = +s.z[1]; if (!(c > a) || !s.r || !s.r.length) return; P.push({ k: 'x', rings: s.r, z0: a, z1: c, ...(s.eo ? { eo: 1 } : {}), ...o }); }
        lo = Math.min(lo, a); hi = Math.max(hi, c);
        for (const [n, v] of [[s.n === '' ? '' : s.n || (s.h || s.t || s.v || s.m || it.ty === 'EQP' ? '' : i ? 'top' : 'top of base'), c], [s.nb || '', a]]) if (n && !seen.has(n + v)) { seen.add(n + v); rows.push([n, v]); } });
      if (it.ty === 'AXT' && it.ca) for (const [r, cz] of it.ca) ceilP(P, r, cz, it.cg);   // a room of an upper floor with a false ceiling (Maintenance Workshop)
      if (!P.length) return null; if (!rows.length && it.ty === 'EQP') rows.push(['top', hi], ['bottom', lo]); rows.sort((x, y) => y[1] - x[1]); return { P, z0: lo, z1: hi, as: it.zn ? String(it.zn) : '', rows, rm: it.zr ? String(it.zr) : '' }; }
    const ty = it.ty, info = it.info || '', polys = (it.g || []).filter(g => g.k === 'p').map(g => g.p), P = [], rows = []; let z0 = null, z1 = null, as = '';
    const Z = Array.isArray(it.z) ? it.z.map(Number) : null, b = bld(it);
    const all = (a, c, o) => { if (it.ev) P.push({ k: 'x', rings: polys, eo: 1, z0: a, z1: c, ...o }); else for (const r of polys) P.push({ k: 'x', rings: [r], z0: a, z1: c, ...o }); };
    const sz = /(\d{3,4})\s*[x×]\s*(\d{3,4})\s*mm/.exec(info);
    if (!polys.length && ty !== 'PIPE') return null;
    switch (ty) {
      case 'MH': { const m = it.mh || {}, top = num(m.top), inv = num(m.inv), t = chamber(it, ccw(clean(polys[0]), true)).tb;
        if (Z) { z0 = Z[0]; z1 = Z[1]; } else if (top != null && inv != null && top > inv) { z1 = top; z0 = inv - t; rows.push(['cover', top], ['invert', inv], ['underside of base', z0]); }
        else { z1 = FGL + 0.15; z0 = z1 - 2.5 - t; as = 'cover level and depth are typical values'; }
        all(z0, z1); break; }
      case 'CB': { const c = it.cb || {}, top = num(c.top), inv = num(c.inv); if (Z) { z0 = Z[0]; z1 = Z[1]; } else if (top != null && inv != null && top > inv) { const t = chamber(it, ccw(clean(polys[0]), true)).tb; z1 = top; z0 = inv - t; rows.push(['top', top], ['invert', inv], ['underside of base', z0]); } else { z1 = FGL; z0 = FGL - 1.5; as = 'top at ground level and 1.5 m depth are typical values'; } basin(it, polys, z0, z1, P); P.H = polys.map(r => ({ k: 'x', rings: [r], z0, z1: Math.max(z1, c.dt || 0) })); break; }
      case 'VAP': if (Z) { z0 = Z[0]; z1 = Z[1]; } else { z1 = FGL + 0.15; z0 = FGL - 1.65; as = 'top level and 1.8 m depth are typical values'; } all(z0, z1); break;
      case 'PPS': if (Z) { z0 = Z[0]; z1 = Z[1]; } else { z1 = FGL - 0.5; z0 = z1 - 0.25; as = 'slab 250 mm thick (230079), 0.5 m below ground is assumed'; } all(z0, z1); break;
      case 'EDB': case 'IDB': { const d = it.db || {}, toc = num(d.toc); let h = num(d.h);
        if (Z) { z0 = Z[0]; z1 = Z[1]; } else { z1 = toc != null && toc > 80 ? toc : null; if (z1 == null) { z1 = FGL - 1; as = 'top of concrete assumed 1.0 m below ground'; }
          if (h == null) { const rn = +d.r > 0 ? +d.r : 0; /* a record whose row count is not a number gets the assumed depth, not an empty shape */ h = rn ? (d.dia >= 150 ? 200 + 300 * rn : 200 + 100 * rn) : 800; as += (as ? '; ' : '') + (rn ? 'depth from the typical section for ' + rn + ' row' + (rn > 1 ? 's' : '') : 'depth of 0.8 m assumed'); }
          z0 = z1 - h / 1000; rows.push(['top of concrete', z1], ['underside of concrete', z0]); }
        all(z0, z1); break; }
      case 'CT': case 'ICT': { const m = /(\d{3,4})\s*W\s*[x×]\s*(\d{3,4})\s*D/i.exec(it.note || ''); let dp = m ? +m[2] / 1000 : null;
        if (Z) { z0 = Z[0]; z1 = Z[1]; if (z1 - z0 > 0.45) rows.push(['top of cover', z1], ['top of base', z0 + 0.2], ['underside of base', z0]); } else { z1 = FGL + 0.15; as = 'top of the covers taken at paving level EL +100.150'; if (dp == null) { dp = 1.2; as += '; depth of 1.2 m assumed'; } z0 = z1 - dp; if (dp > 0.45) rows.push(['top of cover', z1], ['underside of base', z0]); }
        const FP = it.fal && it.wt ? fallsOf(it.fal) : null; if (FP) { slopedTrench(it, polys, z0, z1, FP, P, rows); break; }
        const deep = z1 - z0 > 0.45, ct = !deep ? 0 : it.cv ? (it.cv.length ? 0.01 : 0) : it.ct || CVT, zw = z1 - ct, H = [];   // the walls stop under the covers
        for (const r0 of polys) { const r = ccw(clean(r0), true), q = offset(r, 0.2); if (q && q.length === r.length && z1 - z0 > 0.45) { P.push({ k: 'x', rings: [r], z0, z1: z0 + 0.2 }); const op = trOpen(it, r);
            if (!op) P.push({ k: 'x', rings: [r, q], z0: z0 + 0.2, z1: zw });
            else for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length, a = r[i], b = r[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, at = s => [a[0] + ux * s, a[1] + uy * s], inn = s => [a[0] + ux * s - uy * 0.2, a[1] + uy * s + ux * 0.2]; let po = a, pi = q[i];
              for (const o of op[i]) { P.push({ k: 'x', rings: [[po, at(o.s0), inn(o.s0), pi]], z0: z0 + 0.2, z1: zw, part: 1 }); if (o.zb > z0 + 0.21) P.push({ k: 'x', rings: [[at(o.s0), at(o.s1), inn(o.s1), inn(o.s0)]], z0: z0 + 0.2, z1: Math.min(o.zb, zw), part: 1 }); po = at(o.s1); pi = inn(o.s1); }
              P.push({ k: 'x', rings: [[po, b, q[j], pi]], z0: z0 + 0.2, z1: zw, part: 1 }); } } else P.push({ k: 'x', rings: [r], z0, z1: zw }); H.push({ k: 'x', rings: [r], z0, z1 }); }
        // Intermediate wall inside a trench (it.iw, from a drawing): a wall along the line p, t thick and h high above the base, with cable openings at its foot: op = [E of the centre, width, height], os = [distance of the centre along the line, width, height].
        if (deep) for (const w of it.iw || []) { const t = (w.t || 0.2) / 2, zb = z0 + 0.2, zt = Math.min(zw, zb + (w.h || zw - zb));
          for (let i = 0; i + 1 < w.p.length; i++) { const a = w.p[i], b = w.p[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
            const qd = (s0, s1, za) => { if (s1 - s0 > 0.01 && zt - za > 0.01) P.push({ k: 'x', rings: [[[a[0] + ux * s0 + uy * t, a[1] + uy * s0 - ux * t], [a[0] + ux * s1 + uy * t, a[1] + uy * s1 - ux * t], [a[0] + ux * s1 - uy * t, a[1] + uy * s1 + ux * t], [a[0] + ux * s0 - uy * t, a[1] + uy * s0 + ux * t]]], z0: za, z1: zt, part: 1 }); };
            const ops = (w.op || []).filter(o => o[0] >= Math.min(a[0], b[0]) && o[0] < Math.max(a[0], b[0])).map(o => { const c = (o[0] - a[0]) / ux; return [Math.max(0, c - o[1] / 2), Math.min(l, c + o[1] / 2), o[2]]; }).concat((w.os || []).map(o => [Math.max(0, o[0] - o[1] / 2), Math.min(l, o[0] + o[1] / 2), o[2]])).sort((x, y) => x[0] - y[0]);
            let s = 0; for (const o of ops) { qd(s, o[0], zb); qd(o[0], o[1], zb + o[2]); s = o[1]; } qd(s, l, zb); } }
        if (ct) { let n = 0; const top = (S, M) => { for (const c of S) { n++; P.push({ k: 'x', rings: [c.r], z0: zw + (it.cv ? 0.007 : 0), z1: it.cv ? z1 + 0.004 : z1, part: 1, cv: 1, ...(c.pt ? { pt: 1 } : {}) }); } for (const m of M) P.push({ k: 'x', rings: [m], z0: z1, z1: z1 + 0.004, part: 1, cap: 1, cv: 1, pt: 1 }); };
          if (it.cv) top(trPlates(it.cv), []); else for (const h of H) { const c = coversOf(it, h.rings[0]); top(c.S, c.M); P.push({ k: 'x', rings: h.rings, z0: zw, z1: z1 - 0.03, part: 1, cap: 1, jt: 1, f: 0.45 }); /* the seal seen in the joints */ }
          rows.push([it.cv ? 'steel cover plates' : 'cover slabs', null, n]); }
        P.H = H; break; }
      case 'PIPE': return null;                                  // placed afterwards, between the structures they join
      case 'FND': {
        if (it.gs && Z) { z0 = Z[0]; z1 = Z[Z.length - 1]; all(z0, z1); rows.push(['top of slab', z1], ['underside of slab', z0]); break; }
        if (it.pb) { z1 = Z ? Z[1] : elOf(info); if (z1 == null) { z1 = (b && b.toc) || 100.24; as = 'top level typical'; } let d = Z ? Z[1] - Z[0] : sz ? +sz[2] / 1000 : null; const mk = /\b(PB\d+[A-Z]?)\b/.exec(info); if (d == null && b && mk) d = tabD(b.pb, mk[1], it.id);
          if (d == null && b && b.pbd) { d = b.pbd; if (!b.pb || Object.keys(b.pb).length > 1) as += (as ? '; ' : '') + 'beam mark not read, depth of the typical plinth beam (' + d.toFixed(2) + ' m) used'; } if (d == null) { d = 0.6; as += (as ? '; ' : '') + 'beam depth of 0.60 m assumed'; } z0 = z1 - d; all(z0, z1); break; }
        if (/containment pit/i.test(info) && polys.length > 1) { const bot = elOf(info), sl = /(\d{3})\s*mm base slab/.exec(info); z0 = Z ? Z[0] : bot != null ? bot : b && b.bof != null ? b.bof : 98; z1 = Z ? Z[1] : (b && b.toc) || FGL + 0.15; const st = sl ? +sl[1] / 1000 : 0.4;
          const srt = polys.slice().sort((p, q) => Math.abs(area(q)) - Math.abs(area(p))), out = ccw(clean(srt[0]), true), wt = /(\d{3})\s*mm walls/.exec(info), q = offset(out, wt ? +wt[1] / 1000 : 0.25); P.push({ k: 'x', rings: [out], z0, z1: z0 + st }); if (q) P.push({ k: 'x', rings: [out, q], z0: z0 + st, z1 }); rows.push(['top of walls', z1], ['top of base slab', z0 + st], ['bottom', z0]); break; }
        const bof = Z ? Z[0] : b && b.bof != null ? b.bof : null, r0 = polys[0]; let t = Z && Z.length > 2 ? Z[1] - Z[0] : fthk(b, r0), toc = Z ? Z[Z.length - 1] : b && b.toc != null ? b.toc : null;
        z0 = bof != null ? bof : 98; if (bof == null) as = 'bottom of footing assumed at EL +98.000';
        if (t == null && b && b.t) t = b.t; if (t == null) { t = 0.5; as += (as ? '; ' : '') + 'thickness of ' + t.toFixed(2) + ' m is typical'; }
        const tof = z0 + t, pd = peds.get(it) || [], wl = (it.w || []);
        if (toc == null) { toc = 100.24; if (pd.length || wl.length) as += (as ? '; ' : '') + 'top of pedestal assumed at EL +100.240'; }
        if (pd.length && !wl.length && pd.every(r => r.top != null)) toc = Math.max(...pd.map(r => r.top));   // printed top of its own pedestals, not the building's typical level
        z1 = pd.length || wl.length ? Math.max(toc, tof) : tof;
        if (Z && Z.length === 2 && !pd.length && !wl.length) { z1 = Z[1]; all(z0, z1); rows.push(['top', z1], ['bottom', z0]); break; }
        all(z0, tof); for (const r of pd) P.push({ k: 'x', rings: [r], z0: tof, z1: r.top != null ? r.top : toc, part: 1 }); for (const r of wl) P.push({ k: 'x', rings: [r], z0: tof, z1: toc, part: 1 });
        rows.push(['bottom of footing', z0], ['top of footing', tof]); if (pd.length || wl.length) rows.push([wl.length ? 'top of wall' : 'top of pedestal', toc]); break; }
      case 'COL': { const top = elOf(info);
        if (Z) { z0 = Z[0]; z1 = Z[1]; } else { z0 = b && b.toc != null ? b.toc : it.stl ? FGL + 0.3 : it.u2c ? FGL + 0.15 : 100.24; if (!(b && b.toc != null)) as = 'base level assumed at ' + fmt(z0);
          const rf = roofOf(it.bn); if (top != null && top > z0) z1 = top; else if (rf != null && rf > z0 && !it.stl) { z1 = rf; as += (as ? '; ' : '') + 'top taken at the roof slab level of the building'; } else { z1 = z0 + (it.stl ? 6 : 3.5); as += (as ? '; ' : '') + 'height of ' + (z1 - z0).toFixed(1) + ' m assumed'; } }
        all(z0, z1); break; }
      case 'BM': { const top = elOf(info);
        if (Z) { z0 = Z[0]; z1 = Z[1]; } else if (/RC wall/i.test(info)) { z0 = (b && b.ffl) || 100.3; z1 = z0 + 3; as = 'wall height of 3.0 m assumed'; }
        else { z1 = top; if (z1 == null) { z1 = (b && b.roof) || FGL + 4; as = 'top level assumed'; } let d = sz ? +sz[2] / 1000 : null; if (d == null && b) { const mk = /\b(RB\d+[A-Z]?)\b/.exec(info); if (mk) d = tabD(b.rb, mk[1], it.id); } if (d == null) { d = 0.5; as += (as ? '; ' : '') + 'beam depth of 0.50 m assumed'; } z0 = z1 - d; }
        all(z0, z1); break; }
      case 'SLB': { const m = /(\d{2,4})\s*mm thick/.exec(info); z1 = Z ? Z[1] : elOf(info); if (z1 == null) { z1 = FGL + 4; as = 'level assumed'; } z0 = Z ? Z[0] : z1 - (m ? +m[1] / 1000 : 0.175); P.push({ k: 'x', rings: polys, eo: 1, z0, z1 }); break; }
      case 'PAR': { z0 = Z ? Z[0] : elOf(info); if (z0 == null) { z0 = FGL + 4; as = 'roof level assumed'; } const h = b && b.par; z1 = Z ? Z[1] : z0 + (h || 1); if (!Z && !h) as += (as ? '; ' : '') + 'parapet height of 1.0 m assumed'; all(z0, z1); break; }
      case 'RPD': { let h = null, m = /(\d{2,4})\s*mm high/.exec(info); if (m) h = +m[1] / 1000; else if ((m = /(\d{2,4})\s*[x×]\s*(\d{2,4})\s*[x×]\s*(\d{2,4})\s*mm/.exec(info))) h = +m[3] / 1000;
        z0 = Z ? Z[0] : elOf(info); if (z0 == null) { z0 = FGL + 4; as = 'roof level assumed'; } if (h == null) { h = 0.3; as += (as ? '; ' : '') + 'height of 0.3 m assumed'; } z1 = Z ? Z[1] : z0 + h; all(z0, z1); break; }
      default: z1 = FGL; z0 = FGL - 1; as = 'level assumed'; all(z0, z1);
    }
    if (it.zn) as = String(it.zn);                               // note written with the levels when they were read from a drawing
    if (!rows.length) rows.push(['top', z1], ['bottom', z0]);
    return { P, z0, z1, as, rows, rm: it.zr ? String(it.zr) : '', ...(P.H ? { H: P.H } : {}) /* H: plain solids for the selection outline, where the drawn ones are many */ };
  }
  // A catch basin (standard 230044 rev 03): base, walls, one or more square cells side by side, each under a grating of its own, 30 mm thick on a seat of 40 mm all round.
  // it.cb.dt = top as drawn: the paving is modelled flat, so a basin in it is drawn up to it (its printed top, the low point of the paving, stays in the levels).
  // it.cb.en = [[E, N, invert], ...]: where a drain channel (type DCH) comes in through the wall, 350 mm wide and open up to the grating.
  const GRT0 = s => { const b = box(s.r[0]), x = b[2] - b[0], y = b[3] - b[1]; return [x > y ? 90 : 0, 0.03, 0.005, 0.1, 0]; };   // standard 220018 rev 02: bars 30 x 5 at 30 mm over the short side, cross bars at 100 mm
  function basin(it, polys, z0, z1, P) { const cb = it.cb || {}, zt = Math.max(z1, cb.dt || 0), S = 0.04, T = 0.03;
    for (const r0 of polys) { const r = ccw(clean(r0), true), q = box(r), c = chamber(it, r), t = c.t, zb = z0 + c.tb, sq = r.length === 4 && Math.abs(area(r)) > 0.98 * (q[2] - q[0]) * (q[3] - q[1]); P.push({ k: 'x', rings: [r], z0, z1: zb, vis: 1 });
      if (!sq) { const o = offset(r, t), s = offset(r, t - S); if (!o || !s) { P.push({ k: 'x', rings: [r], z0: zb, z1: zt, part: 1 }); continue; } P.push({ k: 'x', rings: [r, o], z0: zb, z1: zt - T, part: 1, vis: 1 }, { k: 'x', rings: [r, s], z0: zt - T, z1: zt, part: 1 }, { k: 'x', rings: [s], z0: zt - T, z1: zt, part: 1, gt: [0, 0.03, 0.005, 0.1, 0] }); continue; }
      const hz = q[2] - q[0] >= q[3] - q[1], at = (a0, b0, a1, b1) => hz ? [[a0, b0], [a1, b0], [a1, b1], [a0, b1]] : [[b0, a0], [b1, a0], [b1, a1], [b0, a1]], L0 = hz ? q[0] : q[1], L1 = hz ? q[2] : q[3], B0 = hz ? q[1] : q[0], B1 = hz ? q[3] : q[2], w = B1 - B0 - 2 * t, l = L1 - L0 - 2 * t /* clear width and length */, n = Math.max(1, Math.round((l + t) / (w + t))), a = (l - (n - 1) * t) / n;
      const C = Array.from({ length: n }, (_, i) => [L0 + t + i * (a + t), L0 + t + i * (a + t) + a]);   // the cells, side by side along the basin
      // its walls as straight pieces, d thicker or thinner on the inside, open over the width 2 g where a channel comes in: up to the invert of the channel (low) or over the full height
      const walls = (d, za, zc, g, low) => { const W4 = [[L0, L1, B0, B0 + t - d, 1], [L0, L1, B1 - t + d, B1, 1], [L0, L0 + t - d, B0 + t - d, B1 - t + d, 0], [L1 - t + d, L1, B0 + t - d, B1 - t + d, 0]]; for (let i = 1; i < n; i++) W4.push([C[i - 1][1] + d, C[i][0] - d, B0 + t - d, B1 - t + d, 0]);
        for (const [a0, a1, b0, b1, al] of W4) { const s0 = al ? a0 : b0, s1 = al ? a1 : b1, pc = (u, v, z) => { if (v - u > 0.005 && z - za > 0.001) P.push({ k: 'x', rings: [al ? at(u, b0, v, b1) : at(a0, u, a1, v)], z0: za, z1: z, part: 1, vis: 1 }); };
          const cuts = (cb.en || []).map(([e, m, il]) => [hz ? e : m, hz ? m : e, il]).filter(([x, y]) => x > a0 - 0.03 && x < a1 + 0.03 && y > b0 - 0.03 && y < b1 + 0.03).map(([x, y, il]) => [Math.max(s0, (al ? x : y) - g), Math.min(s1, (al ? x : y) + g), il]).sort((u, v) => u[0] - v[0]);
          let u = s0; for (const [x, y, il] of cuts) { pc(u, x, zc); if (low) pc(x, y, il); u = y; } pc(u, s1, zc); } };
      walls(0, zb, zt - T, 0.175, 1); walls(S, zt - T, zt, 0.215);
      for (const [x, y] of C) P.push({ k: 'x', rings: [at(x - S, B0 + t - S, y + S, B1 - t + S)], z0: zt - T, z1: zt, part: 1, gt: [hz ? 90 : 0, 0.03, 0.005, 0.1, 0] }); } }
  // Blinding and structural fill under a foundation (Ammar, 25 Dec: "model the blinding layer and the structural fill below the foundations"): it.ly = [{n, d: [top, bottom], r: [outline, ...holes]}, ...],
  // d = metres below the underside of the concrete, n = b blinding, f structural fill, e the fill inside a tank ring wall. The outlines come from the foundation details, cut where two foundations meet
  // (ly.py, project files gpp-hosting/earthwork-merge: to be run again when a footing changes its outline or level). Drawn after the concrete of the item, each layer in the colour of its own stage.
  // They are only drawn: levels() and vol() know the concrete alone.
  const LYN = { b: 'Blinding', f: 'Structural Fill', e: 'Engineering Fill' };
  function layers(it, L) { if (!it.ly || !it.ly.length) return L; const P = L.P.slice(), lo = {}; for (const y of it.ly) { const z0 = L.z0 - y.d[1]; P.push({ k: 'x', rings: y.r, z0, z1: L.z0 - y.d[0], part: 1, ly: y.n, f: y.n === 'b' ? 1.3 : 0.72 }); lo[y.n] = Math.min(z0, lo[y.n] ?? 1e9); }
    return { ...L, P, rows: [...L.rows, ...(lo.b ? [['underside of blinding', lo.b]] : []), ...(lo.f ? [['underside of structural fill', lo.f]] : [])] }; }
  // Concrete quantity of one item in m³, from the same solids the 3D view draws: {q, as} (as = what was assumed), or null when the item is not concrete.
  // Chambers (manholes, catch basins, valve pits) are counted as base + walls (+ cover slab for manholes), duct banks less their ducts, trenches without their covers.
  function ringsArea(rings) { let a = 0; for (const g of nest(rings)) { a += Math.abs(area(g[0])); for (let i = 1; i < g.length; i++) a -= Math.abs(area(g[i])); } return a; }
  // plan area of the walls of a chamber or trench with outline r and wall thickness t
  function shell(r, t) { const A0 = Math.abs(area(r)), o = offset(r, t); if (o && o.length === r.length) return A0 - Math.abs(area(o)); let per = 0; for (let i = 0; i < r.length; i++) { const b = r[(i + 1) % r.length]; per += Math.hypot(b[0] - r[i][0], b[1] - r[i][1]); } return Math.max(0, Math.min(A0, per * t - 4 * t * t)); }
  // Standard chamber thicknesses (m): manholes 230043 rev 04 Table-1, catch basins 230044 rev 03 Table-1, valve pits 230042 rev 03 Table-1 (steel tear-drop cover, no concrete cover slab).
  const MHT = { 'TYPE-1': [0.2, 0.2, 0.2], 'TYPE-2': [0.25, 0.25, 0.2], 'TYPE-3': [0.25, 0.25, 0.2], 'TYPE-4': [0.25, 0.25, 0.25], 'TYPE-5': [0.25, 0.25, 0.25], 'TYPE-6': [0.3, 0.3, 0.25],
    'Type 1a': [0.25, 0.25, 0.25], 'Type 1b': [0.25, 0.25, 0.25], 'Type 2': [0.3, 0.3, 0.25] };   // the last three are the names of the 230008 schedule (1.2, 1.5 and 2.0 m inside)
  // plan area of the cross walls of a chamber built as a row of square cells (outline r, wall t)
  function cells(r, t) { const b = box(r), x = b[2] - b[0], y = b[3] - b[1], l = Math.max(x, y) - 2 * t, w = Math.min(x, y) - 2 * t, n = Math.round((l + t) / (w + t)); return n > 1 ? Math.max(0, l - n * w) * w : 0; }
  function chamber(it, r) { const b = box(r), s = Math[it.mh && it.mh.dc ? 'min' : 'max'](b[2] - b[0], b[3] - b[1]), near = v => Math.abs(s - v) < 0.06;
    if (it.ty === 'VAP') return { t: 0.25, tb: 0.35, tc: 0, src: '250 mm walls and 350 mm base from the valve pit standard 230042' };
    if (it.ty === 'CB') { const c = it.cb || {}, ty = String(c.type || ''), a = num(c.a); let t = /TYPE-1$/.test(ty) || a === 600 ? 0.15 : /TYPE-3/.test(ty) || a === 1000 ? 0.25 : /TYPE-2/.test(ty) || a === 700 ? 0.2 : null, std = t != null;
      if (t == null) { if (near(0.9) || near(1.0)) { t = 0.15; std = true; } else if (near(1.1) || near(1.2)) { t = 0.2; std = true; } else t = 0.25; }
      return { t, tb: t, tc: 0, side: a && !c.tr && !/2A/.test(ty) ? a / 1000 + 2 * t : null, src: (t * 1000) + ' mm walls and base ' + (std ? 'from the catch basin standard 230044' : 'taken (not a standard catch basin size)') }; }
    const m = it.mh || {}; let T = MHT[m.type], std = !!T;
    if (!T) { if (near(1.6)) T = MHT['TYPE-1']; else if (near(1.7)) T = MHT['TYPE-4']; else if (near(2.0)) T = MHT['TYPE-5']; else if (near(2.5)) T = MHT['TYPE-3']; else if (near(2.6)) T = MHT['TYPE-6']; std = !!T; if (!T) T = [0.25, 0.25, 0.25]; }
    return { t: T[0], tb: T[1], tc: T[2], hole: Math.PI * 0.35 * 0.35, src: 'walls ' + T[0] * 1000 + ', base ' + T[1] * 1000 + ', cover slab ' + T[2] * 1000 + ' mm ' + (std ? 'from the manhole standard 230043' : 'taken (not a standard manhole size)') }; }
  // convex polygon intersection area (Sutherland-Hodgman); both rings counter-clockwise
  function clipArea(sub, clipr) { let out = sub; for (let i = 0; i < clipr.length && out.length; i++) { const a = clipr[i], b = clipr[(i + 1) % clipr.length], inp = out; out = []; const side = p => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      for (let j = 0; j < inp.length; j++) { const p = inp[j], q = inp[(j + 1) % inp.length], sp = side(p), sq = side(q); if (sp >= 0) out.push(p); if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } }
    return out.length >= 3 ? { a: Math.abs(area(out)), c: cen(out) } : null; }
  // Junctions are counted once: a column keeps its full height, a beam loses the part inside a column and one of two crossing beams loses the crossing,
  // a plinth beam loses the part inside a pedestal, and a roof slab loses the plan area of the beams cast with it.
  let DED = null;
  function deductions() { if (DED) return DED; DED = new Map(); const by = new Map(), sub = (it, v) => DED.set(it, (DED.get(it) || 0) + v);
    const rec = (it, k) => { let L = null; try { L = levels(it); } catch (e) { } if (!L) return; const rs = []; for (const p of L.P) if (p.k === 'x') for (const r0 of p.rings) { const r = ccw(clean(r0), true); if (r.length >= 3) rs.push({ r, b: box(r), z0: p.z0, z1: p.z1 }); } if (!rs.length) return; const key = it.bn || ''; if (!by.has(key)) by.set(key, { COL: [], BM: [], PB: [], SLB: [], PED: [] }); by.get(key)[k].push({ it, rs, z0: L.z0, z1: L.z1, net: rs.reduce((t, x) => t + Math.abs(area(x.r)), 0) }); };
    for (const it of A.items) { if (!it.bn || it.stl) continue; if (it.ty === 'COL') rec(it, 'COL'); else if (it.ty === 'BM') rec(it, 'BM'); else if (it.ty === 'SLB') rec(it, 'SLB'); else if (it.ty === 'FND' && it.pb) rec(it, 'PB'); }
    for (const [f, list] of peds) { const g = by.get(f.bn || ''); if (!g) continue; let L = null; try { L = levels(f); } catch (e) { } if (!L) continue; for (const p of L.P) if (p.part && p.k === 'x') { const r = ccw(clean(p.rings[0]), true); g.PED.push({ rs: [{ r, b: box(r), z0: p.z0, z1: p.z1 }] }); } }
    const hit = (x, y) => x.b[0] < y.b[2] && y.b[0] < x.b[2] && x.b[1] < y.b[3] && y.b[1] < x.b[3] ? clipArea(x.r, y.r) : null, zov = (x, y) => Math.min(x.z1, y.z1) - Math.max(x.z0, y.z0);
    const run = (beams, posts) => {
      for (const bm of beams) for (const x of bm.rs) for (const c of posts) for (const y of c.rs) { const dz = zov(x, y); if (dz <= 0.01) continue; const h = hit(x, y); if (h && h.a > 1e-4) { sub(bm.it, h.a * dz); } }
      for (let i = 0; i < beams.length; i++) for (let j = i + 1; j < beams.length; j++) { const p = beams[i], q = beams[j]; for (const x of p.rs) for (const y of q.rs) { const dz = zov(x, y); if (dz <= 0.01) continue; const h = hit(x, y); if (!h || h.a < 1e-4) continue;
            const lose = (x.z1 - x.z0) < (y.z1 - y.z0) ? p : q; lose.net -= h.a; if (posts.some(c => c.rs.some(r => zov(r, x) > 0.01 && inPoly(h.c[0], h.c[1], r.r)))) continue; sub(lose.it, h.a * dz); } } };
    for (const g of by.values()) { run(g.BM, g.COL); run(g.PB, g.PED);
      for (const sl of g.SLB) { const t = sl.z1 - sl.z0; let a = 0; for (const bm of g.BM) { if (Math.abs(bm.z1 - sl.z1) > 0.06 || bm.z1 - bm.z0 <= t) continue; const c = cen(bm.rs[0].r); if (sl.rs.some(r => inPoly(c[0], c[1], r.r))) a += Math.max(0, bm.net); } if (a > 0) sub(sl.it, a * t); } }
    return DED; }
  // vol(it) -> {q, as, k}: k 'c' = concrete m³ (structural concrete only, no blinding); null for pipes and steel. The m³ of earthwork are written in the data (ewo).
  function vol(it) {
    const ty = it.ty; if (ty === 'PIPE' || it.stl || it.arc) return null;
    let L = null; try { L = levels(it); } catch (e) { return null; } if (!L || !L.P.length) return null;
    const H = L.z1 - L.z0; let q = 0, as = L.as || '';
    const add = t => { as += (as ? '; ' : '') + t; };
    if (ty === 'MH' || ty === 'CB' || ty === 'VAP') { let src = '';
      for (const p of L.H || L.P) for (const r0 of p.rings) { const r = ccw(clean(r0), true), c = chamber(it, r); let A0 = Math.abs(area(r)), w = shell(r, c.t); if (c.side) { A0 = c.side * c.side; w = A0 - (c.side - 2 * c.t) ** 2; } else if ((it.mh || {}).dc || (it.cb || {}).tr) w += cells(r, c.t);   // cross walls of double manholes and sand traps
        q += A0 * c.tb + Math.max(0, A0 - (c.hole || 0)) * c.tc + w * Math.max(0, H - c.tb - c.tc); src = c.src; }
      add(src); }
    else if (it.wt && it.fal) { for (const p of L.P) if (p.k === 'x' && (p.wl || !p.part)) q += ringsArea(p.rings) * (p.z1 - p.z0); }   // base and the wall pieces as they stand; covers and mortar are not counted
    else if ((ty === 'CT' || ty === 'ICT') && H > 0.45) { const ct = it.cv ? 0.01 : it.ct || CVT; for (const g of it.g || []) if (g.k === 'p') { const r = ccw(clean(g.p), true); q += Math.abs(area(r)) * 0.2 + shell(r, 0.2) * (H - 0.2 - ct); const op = trOpen(it, r); if (op) for (const e of op) for (const o of e) q -= Math.max(0, o.s1 - o.s0) * 0.2 * Math.max(0, L.z1 - ct - Math.max(o.zb, L.z0 + 0.2)); }
      for (const w of it.iw || []) { const t = w.t || 0.2, h = Math.min(H - 0.2 - ct, w.h || H - 0.2); for (let i = 0; i + 1 < w.p.length; i++) q += Math.hypot(w.p[i + 1][0] - w.p[i][0], w.p[i + 1][1] - w.p[i][1]) * t * h; for (const o of [...(w.op || []), ...(w.os || [])]) q -= o[1] * o[2] * t; } }   // base + walls up to the covers, less the wall left open where another trench joins; the covers are precast and not counted
    else { for (const p of L.P) if (p.k === 'x' && !p.open) q += ringsArea(p.rings) * Math.max(0, p.z1 - p.z0);
      if (ty === 'EDB' || ty === 'IDB') { const d = it.db || {}, n = (num(d.r) || 0) * (num(d.c) || 0), dia = (num(d.dia) || 0) / 1000; let len = num(d.w) ? L.P.reduce((a, p) => a + ringsArea(p.rings), 0) / num(d.w) * 1000 : 0;   // the length drawn, not the length in the tag box: several banks run on over the next sheet
        if (!(len > 0)) { len = 0; for (const p of L.P) for (const r of p.rings) { const b = box(r); len += Math.max(b[2] - b[0], b[3] - b[1]); } }
        if (!(q > 0)) { q = (num(d.w) || 800) / 1000 * 0.8 * len; add('duct bank depth of 0.8 m taken for the quantity'); }
        else if (n && dia) q = Math.max(q * 0.3, q - n * Math.PI * dia * dia / 4 * len); }
      const d = deductions().get(it); if (d > 0) q = Math.max(q * 0.1, q - d); }
    if (it.dck) q *= 0.1745 / 0.2;   // slab on steel deck: 200 mm less the ribs of the deck (51 mm), 174.5 mm of concrete on average
    return q > 0 ? { q, as, k: 'c' } : null;
  }
  // Pipes: invert levels come from the manholes they join (their schedule lists each pipe by side and invert level)
  function pipeLevels(it, structs) {
    const g = (it.g || []).find(x => x.k === 'l' && x.p.length > 1); if (!g) return null; const pts = g.p, d = it.pp || {}, Z = Array.isArray(it.z) ? it.z.map(Number) : null;
    /* building water supply and drainage: a level at every point (it.zp, pipe centre) and the size in mm (pp.dn). Under the floor thin pipes are drawn up to 80 mm wide so they can be seen and picked,
       but never through the floor finish; above the floor they are drawn at their real size (at least 40 mm), so that a pipe recessed in a wall stays in the wall */
    if (Array.isArray(it.zp) && it.zp.length === pts.length) { const zs = it.zp.map(Number), dn = num(d.dn) || 110, r0 = dn / 2000, lo = Math.min(...zs), hi = Math.max(...zs), fl = it.bn && LB[it.bn] && LB[it.bn].ffl != null ? LB[it.bn].ffl : 100.3;
      const rad = z => Math.round(1000 * Math.max(r0, z > fl ? 0.02 : Math.min(0.04, fl - 0.012 - z))) / 1000, P = [];
      for (let i = 1; i < pts.length; i++) { const r = rad(Math.max(zs[i - 1], zs[i])), a = [pts[i - 1][0], pts[i - 1][1], zs[i - 1]], b = [pts[i][0], pts[i][1], zs[i]], q = P[P.length - 1]; if (q && q.r === r) q.p.push(b); else P.push({ k: 't', p: [a, b], r, ...(it.cdt ? { j: 1 } : {}) }); }
      const len = q => q.p.reduce((t, p, i) => t + (i ? Math.hypot(p[0] - q.p[i - 1][0], p[1] - q.p[i - 1][1], p[2] - q.p[i - 1][2]) : 0), 0), main = P.reduce((m, q) => len(q) > len(m) ? q : m, P[0]); for (const q of P) if (q !== main) q.part = 1;
      return { P, z0: lo - rad(lo), z1: hi + rad(hi), as: '', rows: it.cdt ? [['centre of the conduit in the ground', lo], ['top of the riser', hi], ['size (mm)', null, dn]] : hi - lo < 0.005 ? [['pipe level', lo], ['size (mm)', null, dn]] : [['pipe level, low end', lo], ['pipe level, high end', hi], ['size (mm)', null, dn]] }; }
    let as = ''; let dia = num(d.dia); if (!dia) { dia = 12; as = 'diameter of 12" assumed'; } const r = dia * 0.0254 / 2;
    const end = (p, o) => { let best = null, bd = 0.8; for (const s of structs) { const dd = Math.hypot(Math.max(s.b[0] - p[0], 0, p[0] - s.b[2]), Math.max(s.b[1] - p[1], 0, p[1] - s.b[3])); if (dd < bd) { bd = dd; best = s; } }
      if (!best) return null; const m = best.it.mh || best.it.cb || {}, c = [(best.b[0] + best.b[2]) / 2, (best.b[1] + best.b[3]) / 2], dx = o[0] - c[0], dy = o[1] - c[1], dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'N' : 'S');
      const pl = mhPipes(m), hit = pl.find(x => x.d === dir && Math.abs(x.dia - dia) < 0.6) || pl.find(x => x.d === dir); if (hit) return { il: hit.il, k: 2 }; const inv = num(m.inv); if (inv != null && inv > 80) return { il: inv + 0.3, k: 1 }; return null; };
    let a = Z ? { il: Z[0], k: 3 } : end(pts[0], pts[pts.length - 1]), c = Z ? { il: Z[Z.length - 1], k: 3 } : end(pts[pts.length - 1], pts[0]);
    if (!Z) { if (a && c) { if (a.k < 2 || c.k < 2) as += (as ? '; ' : '') + 'invert taken 300 mm above the manhole invert where the schedule gives no pipe level'; }
      else if (a || c) { a = a || c; c = c || a; as += (as ? '; ' : '') + 'invert known at one end only, shown level'; }
      else { a = c = { il: FGL - 1.7 }; as += (as ? '; ' : '') + 'invert level assumed 1.7 m below ground'; } }
    /* Levels along one run between two chambers. A drain falls about 1:250 and drops the rest at the lower chamber, through a 22.5 degree bend just outside its wall (sealed manhole, section A of the manhole standard 230043). */
    const run = (q, za, zc) => { const cum = [0]; for (let i = 1; i < q.length; i++) cum.push(cum[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1])); const L = cum[cum.length - 1], dz = Math.abs(za - zc), e = dz - L / 250;
      if (!(L > 1.5) || e < 0.25) return q.map((p, i) => [p[0], p[1], za + (zc - za) * (L ? cum[i] / L : 0) + r]);
      const up = za > zc, Q = up ? q.slice().reverse() : q, C = up ? cum.map(v => L - v).reverse() : cum, lo = Math.min(za, zc), o = Q[0], n = Q[1], sl = Math.hypot(n[0] - o[0], n[1] - o[1]) || 1, ux = (n[0] - o[0]) / sl, uy = (n[1] - o[1]) / sl; let w = 0;
      for (const s of structs) if (o[0] > s.b[0] - 0.05 && o[0] < s.b[2] + 0.05 && o[1] > s.b[1] - 0.05 && o[1] < s.b[3] + 0.05) w = Math.max(w, Math.min(ux > 0.01 ? (s.b[2] - o[0]) / ux : ux < -0.01 ? (s.b[0] - o[0]) / ux : 1e9, uy > 0.01 ? (s.b[3] - o[1]) / uy : uy < -0.01 ? (s.b[1] - o[1]) / uy : 1e9) - 0.3);
      w = Math.max(0, Math.min(w, L * 0.4)); const h = Math.min(e / Math.tan(Math.PI / 8), (L - w) * 0.6), zat = t => t <= w ? lo : t <= w + h ? lo + e * (t - w) / h : lo + e + (dz - e) * (t - w - h) / (L - w - h || 1);
      const S = [...new Set([...C, w, w + h])].sort((x, y) => x - y), out = S.map(t => { let i = 1; while (i < Q.length - 1 && C[i] < t) i++; const f = (t - C[i - 1]) / (C[i] - C[i - 1] || 1); return [Q[i - 1][0] + (Q[i][0] - Q[i - 1][0]) * f, Q[i - 1][1] + (Q[i][1] - Q[i - 1][1]) * f, zat(t) + r]; });
      return up ? out.reverse() : out; };
    return { P: [{ k: 't', p: run(pts, a.il, c.il), r }], z0: Math.min(a.il, c.il), z1: Math.max(a.il, c.il) + 2 * r, as, rows: a.il === c.il ? [['invert', a.il], ['diameter (mm)', null, Math.round(dia * 25.4)]] : [['invert, first end', a.il], ['invert, other end', c.il]] };
  }
  const LVL = new Map();
  function lvText(it) { const L = LVL.get(it); if (!L) return ''; const t = L.rows.map(r => r[0] + ' ' + (r[1] == null ? r[2] : fmt(r[1]))).join(' · ');
    return (L.as ? 'Levels (partly assumed): ' : 'Levels: ') + t + (L.rm ? '. ' + L.rm : '') + (L.as ? '. Not read from a drawing yet: ' + L.as + '.' : ''); }

  /* ================= scene ================= */
  root.insertAdjacentHTML('beforeend', '<canvas></canvas><svg id="m3o" xmlns="http://www.w3.org/2000/svg"><g id="m3u"></g><g id="m3w"></g><g id="m3n"></g><g id="m3c"></g><g id="m3me"></g><path id="m3p"/></svg>');
  const canvas = root.querySelector('canvas'), ov = $('m3o');
  // stencil: the realistic look leaves the sand out where a road or a paving is, see m3dreal.js. A browser that refuses the strong graphics card may still give the other one, so it is asked twice.
  // Refused twice: e.gl tells index.html (no3d) that the browser is the reason, e.why is what the browser says about it
  let renderer, glWhy = ''; canvas.addEventListener('webglcontextcreationerror', e => { glWhy = e.statusMessage || glWhy; });
  for (const o of [{ powerPreference: 'high-performance' }, {}]) if (!renderer) try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, ...o }); } catch (e) { if (o.powerPreference) continue; e.gl = 1; e.why = glWhy; throw e; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, 1, 20000);
  const cam = { x: 0, z: 0, az: 0, tilt: 0.95, dist: 900 }, FOV = 36;
  const wk = { on: false, pitch: 0, h: 1.7, sp: 6, dist0: 0, keys: new Set(), jx: 0, jy: 0, jv: 0, raf: 0, t: 0 };   // walkthrough state, see "walkthrough" below
  let on = false, dirty = false, raf = 0, vw = 1, vh = 1;
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const dark = () => document.documentElement.dataset.theme !== 'light';

  function place() { if (wk.on) { // walkthrough: the camera stands at cam.x / cam.z, wk.h above the ground, road or paving there, and looks along cam.az with its own pitch
      const hf = Math.tan(35 * Math.PI / 180), fv = clamp(2 * Math.atan(hf / Math.min(camera.aspect, 1.15)) * 180 / Math.PI, 55, 92); camera.fov = fv;
      camera.quaternion.setFromEuler(new THREE.Euler(wk.pitch, -cam.az, 0, 'YXZ')); camera.position.set(cam.x, wk.h + standY(cam.x, cam.z), cam.z); camera.near = WKD ? WKD.near() : 0.25; camera.far = 6000; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true); return; }
    camera.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2 + cam.tilt, -cam.az, 0, 'YXZ')); const f = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
    camera.position.set(cam.x + f.x * cam.dist, f.y * cam.dist, cam.z + f.z * cam.dist); camera.near = Math.max(0.2, cam.dist / 60); camera.far = Math.max(9000, cam.dist * 14); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true); if (pin && pin.cut != null) cutNear(pin.cut); }
  // inval(1): only the clouds have moved on (sky.js), so the names and the mini-map over the picture stay as they are
  let hush = true; function inval(v) { dirty = true; if (v !== 1) hush = false; if (on && !raf) raf = requestAnimationFrame(frame); }
  let hlD = 0;
  function eqSide() { const v = wk.on ? THREE.DoubleSide : THREE.FrontSide; for (const k of INF) { const m = M[k] && M[k].material; if (m && m.side !== v) { m.side = v; m.needsUpdate = true; } } }   // walking: equipment keeps its walls, floor and roof when one steps inside it
  function frame(t) { raf = 0; if (!on || !dirty) return; const still = hush; dirty = false; hush = true; place(); eqSide(); lidTick(); if (FUR) FUR.tick(cam, wk.on); if (DIS) DIS.tick(cam, wk.on); if (hl.n && Math.abs(Math.log(cam.dist / hlD)) > 0.22) drawHl(); frLod(); if (GRA) GRA.tick(); if (GRW) GRW.tick(); if (RL) RL.frame(DIS); if (RMN) RMN.tick(); if (WKD && wk.on) WKD.tick(); cull(camera, pxAt()); borders(); renderer.render(scene, camera); if (still) return; drawOv(); if (NEW) NEW.draw(); if (pin) drawPin(); if (wk.on) drawMini(); }
  const rc = new THREE.Raycaster(), v2 = new THREE.Vector2(), v3 = new THREE.Vector3(), cutP = new THREE.Plane(), CUTN = new THREE.Vector3(0, -1, 0);
  function ray(cx, cy) { const r = canvas.getBoundingClientRect(); v2.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height * 2 - 1)); rc.setFromCamera(v2, camera); if (pin && pin.cut != null && !wk.on && rc.ray.direction.y < -0.01 && camera.position.y > pin.cut) rc.ray.origin.addScaledVector(rc.ray.direction, (pin.cut - camera.position.y) / rc.ray.direction.y); /* what is cut away does not answer a tap */ return rc.ray; }
  function ground(cx, cy, y = 0) { const q = ray(cx, cy); if (q.direction.y > -1e-4) return null; const t = (y - q.origin.y) / q.direction.y; if (t <= 0 || t > 60000) return null; return [q.origin.x + q.direction.x * t, q.origin.z + q.direction.z * t]; }
  function proj(x, y, z) { v3.set(x, y, z).project(camera); return v3.z > 1 || v3.z < -1 ? null : [(v3.x + 1) / 2 * vw, (1 - v3.y) / 2 * vh, v3.z]; }
  const ppm = () => vh / (2 * cam.dist * Math.tan(camera.fov * Math.PI / 360));

  /* ----- build the items ----- */
  const GK = ['ug', 'ff', 'fp', 'fg', 'sc', 'sw', 'sr', 'ap', 'ar', 'at', 'au', 'ls', 'lt', 'eq', 'ew', 'et'], INF = ['eq', 'ew'] /* groups with a data file of their own, see infLoad(); et: the trees in the file of ew, which need the material of leaves */;
  const grpOf = it => it.ty === 'EQP' ? it.ew ? it.sol && it.sol[0] && it.sol[0].tr ? 'et' : 'ew' /* Early Works */ : 'eq' /* equipment: both on the All tab only */ : it.ty === 'LSC' ? (it.xk === 'grass' || it.xk === 'interlock' || it.xk === 'gravel' ? 'ls' : 'lt') /* landscaping: ground surfaces, and what stands on them */ : it.arc ? (it.fl ? 'au' /* above the ground floor: Upper floors sub-tab and All */ : (it.ty === 'ARF' && it.rz) || it.at || it.sh ? 'at' /* a roof with no concrete slab under it (Admin transformer rooms): also on the All tab, see-through like the roof slabs */ : it.ty === 'ARF' || it.ty === 'AEX' || it.ty === 'AXT' ? 'ar' : 'ap') : it.ty === 'FND' ? (it.gs ? 'fg' /* grade slabs: their own Foundation sub-tab, so they do not cover the footings */ : it.pb ? 'fp' : 'ff') : it.ty === 'BM' && it.rw ? 'sw' : (it.ty === 'COL' || it.ty === 'BM') ? 'sc' : (it.ty === 'SLB' || it.ty === 'PAR' || it.ty === 'RPD') ? 'sr' : 'ug';
  const B = {}, M = {}, REC = new Map();
  function tris(rings) { const c = rings[0]; if (rings.length === 1) { if (c.length === 3) return { v: c, f: [[0, 1, 2]] };
      if (c.length === 4) { const s = i => { const a = c[i], b = c[(i + 1) % 4], d = c[(i + 2) % 4]; return (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) > 0; }; if (s(0) === s(1) && s(1) === s(2) && s(2) === s(3)) return { v: c, f: [[0, 1, 2], [0, 2, 3]] }; } }
    const V = r => r.map(p => new THREE.Vector2(p[0], p[1])); let f = []; try { f = THREE.ShapeUtils.triangulateShape(V(c), rings.slice(1).map(V)); } catch (_) { } return { v: rings.flat(), f }; }
  function prism(buf, rings, z0, z1, o) { /* o.cap: only the top face (paint and seals of the trench covers) */ const y0 = z0 - FGL, y1 = z1 - FGL, R = [ccw(clean(rings[0]), true), ...rings.slice(1).map(r => ccw(clean(r), false))].filter(r => r.length >= 3); if (!R.length || !(y1 > y0)) return;
    if (o && o.under) { const T = tris(R); for (const [i, j, k] of T.f) { const a = T.v[i], b = T.v[j], c = T.v[k]; buf.tri([a[0] - E0, y0, -(a[1] - N0)], [b[0] - E0, y0, -(b[1] - N0)], [c[0] - E0, y0, -(c[1] - N0)], 0, -1, 0); } return; } /* false ceiling: underside only, so it shows from inside the room and never from above */
    const cap = !!(o && o.cap); if (!cap) for (const r of R) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); if (l < 1e-5) continue; const nx = dy / l, nz = dx / l, px = p[0] - E0, pz = -(p[1] - N0), qx = q[0] - E0, qz = -(q[1] - N0);
      const a = [px, y0, pz], b = [qx, y0, qz], c = [qx, y1, qz], d = [px, y1, pz]; buf.tri(a, b, c, nx, 0, nz); buf.tri(a, c, d, nx, 0, nz); }
    const T = tris(R); for (const [i, j, k] of T.f) { const a = T.v[i], b = T.v[j], c = T.v[k]; if (!(o && o.open)) buf.tri([a[0] - E0, y1, -(a[1] - N0)], [b[0] - E0, y1, -(b[1] - N0)], [c[0] - E0, y1, -(c[1] - N0)], 0, 1, 0);
      if (!cap) buf.tri([a[0] - E0, y0, -(a[1] - N0)], [b[0] - E0, y0, -(b[1] - N0)], [c[0] - E0, y0, -(c[1] - N0)], 0, o && o.open ? 1 : -1, 0); } }
  // tube along the points pts. J: at every corner the two pieces are cut at the plane between them, so that they meet (pipes with bends); without J each piece ends square.
  function tube(buf, pts, r, S = 10, J = 0) { const dirOf = i => { if (i < 1 || i >= pts.length) return null; const a = W(...pts[i - 1]), b = W(...pts[i]), l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); return l < 1e-4 ? null : [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; };
    for (let s = 1; s < pts.length; s++) { const a = W(...pts[s - 1]), b = W(...pts[s]); let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz); if (l < 1e-4) continue; dx /= l; dy /= l; dz /= l;
      let ux = -dz, uy = 0, uz = dx; const ul = Math.hypot(ux, uz); if (ul < 1e-4) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; } const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux;
      const cut = n => { if (!J || !n) return null; const m = [n[0] + dx, n[1] + dy, n[2] + dz], q = m[0] * dx + m[1] * dy + m[2] * dz; return q < 0.3 ? null : [m[0] / q, m[1] / q, m[2] / q]; }, ca = cut(dirOf(s - 1)), cb = cut(dirOf(s + 1));
      const pt = (c, k) => { const t = k / S * 2 * Math.PI, cs = Math.cos(t) * r, sn = Math.sin(t) * r, x = ux * cs + wx * sn, y = uy * cs + wy * sn, z = uz * cs + wz * sn, m = c === a ? ca : cb, h = m ? x * m[0] + y * m[1] + z * m[2] : 0; return [c[0] + x - dx * h, c[1] + y - dy * h, c[2] + z - dz * h]; };
      const F = buf.Q && fewer(S), f0 = buf.n, x0 = F && [], x1 = F && [], e0 = F && [], ee = F && [];   // for each side: where its triangles start, and which of them were turned
      for (let k = 0; k < S; k++) { const t = (k + 0.5) / S * 2 * Math.PI, nx = ux * Math.cos(t) + wx * Math.sin(t), ny = uy * Math.cos(t) + wy * Math.sin(t), nz = uz * Math.cos(t) + wz * Math.sin(t), p0 = pt(a, k), p1 = pt(a, k + 1), q0 = pt(b, k), q1 = pt(b, k + 1), n = buf.n;
        const w = buf.tri(p0, p1, q1, nx, ny, nz); buf.tri(p0, q1, q0, nx, ny, nz); if (F) { x0.push(n); x1.push(w); e0.push(buf.n); } if (s === 1) { const v = buf.tri(a, p0, p1, -dx, -dy, -dz); if (F) ee.push(v); } if (s === pts.length - 1) { const v = buf.tri(b, q0, q1, dx, dy, dz); if (F) ee.push(v); } }
      if (F) { const nc = ee.length / S; F.forEach((T, l) => { const L = l ? buf.L2 : buf.L1; for (let j = 0; j < T; j++) { const [g, h] = sides(S, T, j), w = x1[g], A0 = x0[g], B0 = x0[h], p0 = A0, q0 = A0 + 4 + (1 - w), p1 = B0 + 1 + w, q1 = B0 + 2 - w; if (w) L.push(p0, q1, p1, p0, q0, q1); else L.push(p0, p1, q1, p0, q1, q0);
            for (let i = 0; i < nc; i++) { const v = ee[g * nc + i], u = e0[g] + i * 3, z = e0[h] + i * 3; if (v) L.push(u, z + 1, u + 2); else L.push(u, u + 1, z + 2); } } }); } } }
  function hull(buf, h, cap) { const n = h.length, T = h.map(v => W(v[0], v[1], v[3])), Bt = h.map(v => W(v[0], v[1], v[2])), nrm = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
    const tri = (a, b, c, up) => { let m = nrm(a, b, c); if (up != null && (m[1] > 0) !== up) { m = [-m[0], -m[1], -m[2]]; buf.tri(a, c, b, m[0], m[1], m[2]); } else buf.tri(a, b, c, m[0], m[1], m[2]); };
    let cx = 0, cz = 0; for (const t of T) { cx += t[0] / n; cz += t[2] / n; }
    if (cap) { for (let i = 1; i + 1 < n; i++) tri(T[0], T[i], T[i + 1], true); return; }
    for (let i = 1; i + 1 < n; i++) { tri(T[0], T[i], T[i + 1], true); tri(Bt[0], Bt[i], Bt[i + 1], false); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = Bt[i], b = Bt[j], c = T[j], d = T[i]; let m = nrm(a, b, c); if (Math.abs(m[0]) + Math.abs(m[1]) + Math.abs(m[2]) < 0.5) m = nrm(a, b, d); const out = m[0] * ((a[0] + b[0]) / 2 - cx) + m[2] * ((a[2] + b[2]) / 2 - cz) >= 0; if (!out) m = [-m[0], -m[1], -m[2]];
      if (out) { buf.tri(a, b, c, m[0], m[1], m[2]); buf.tri(a, c, d, m[0], m[1], m[2]); } else { buf.tri(a, c, b, m[0], m[1], m[2]); buf.tri(a, d, c, m[0], m[1], m[2]); } } }
  // body of revolution (kind v): smooth around the axis, sharp edges along the profile. It leaves its axis on the solid (s.ax) for the realistic look.
  function lathe(buf, s, grow) { const { o, d } = axisOf(s.p), S = s.S, O = W(o[0], o[1], o[2]), u = [d[0], d[2], -d[1]], n = s.p.length, H = s.p.map(p => [(p[0] - o[0]) * d[0] + (p[1] - o[1]) * d[1] + (p[2] - o[2]) * d[2], Math.max(0, p[3])]);
    const ring = n > 3 && Math.abs(H[0][0] - H[n - 1][0]) < 1e-6 && Math.abs(H[0][1] - H[n - 1][1]) < 1e-6; let R = H.slice(); if (ring) R.pop(); else { if (R[0][1] > 1e-6) R.unshift([R[0][0], 0]); if (R[R.length - 1][1] > 1e-6) R.push([R[R.length - 1][0], 0]); } R = ccw(clean(R), true);
    if (grow) R = (offset(R, -grow) || R.map(q => [q[0], q[1] + grow])).map(q => [q[0], Math.max(0, q[1])]); else s.ax = { o: O, u };
    let e1 = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [-u[2], 0, u[0]]; const l1 = Math.hypot(...e1); e1 = e1.map(v => v / l1); { const k = e1[0] * u[0] + e1[1] * u[1] + e1[2] * u[2]; e1 = e1.map((v, i) => v - k * u[i]); const l = Math.hypot(...e1); e1 = e1.map(v => v / l); } const e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
    const C = []; for (let k = 0; k <= S; k++) { const t = k % S / S * 2 * Math.PI, a = Math.cos(t), b = Math.sin(t); C.push([e1[0] * a + e2[0] * b, e1[1] * a + e2[1] * b, e1[2] * a + e2[2] * b]); }
    const at = (q, c) => [O[0] + u[0] * q[0] + c[0] * q[1], O[1] + u[1] * q[0] + c[1] * q[1], O[2] + u[2] * q[0] + c[2] * q[1]];
    for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length]; if (a[1] < 1e-6 && b[1] < 1e-6) continue; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue; const nh = (b[1] - a[1]) / l, nr = (a[0] - b[0]) / l, N = c => [u[0] * nh + c[0] * nr, u[1] * nh + c[1] * nr, u[2] * nh + c[2] * nr];
      const F = buf.Q && fewer(S), t1 = [], t2 = [];
      for (let k = 0; k < S; k++) { const c = C[k], g = C[k + 1], m = N(c), q = N(g), A = at(a, c), B1 = at(a, g), D1 = at(b, c), E = at(b, g); if (a[1] > 1e-6) { const n = buf.n; t1.push(n, buf.tri3(A, B1, E, m, q, q)); } if (b[1] > 1e-6) { const n = buf.n; t2.push(n, buf.tri3(A, E, D1, m, q, m)); } }
      if (F) F.forEach((T, l) => { const L = l ? buf.L2 : buf.L1; for (let j = 0; j < T; j++) { const [g, h] = sides(S, T, j); if (t1.length) L.push(t1[g * 2], t1[h * 2] + 1, t1[h * 2] + 2); if (t2.length) { const w = t2[g * 2 + 1], u = t2[g * 2], z = t2[h * 2]; if (w) L.push(u, u + 1, z + 2); else L.push(u, z + 1, u + 2); } } }); } }
  // triangle shape (kind m); grown along its corner normals for the selection outline
  function solidM(buf, s, grow) { const m = s.m, f = s.i, w = s.w, n = m.length / 3, V = []; for (let j = 0; j < n; j++) V.push(W(w[0] + m[j * 3] / 1000, w[1] + m[j * 3 + 1] / 1000, w[2] + m[j * 3 + 2] / 1000));
    const nrm = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
    if (grow) { const N = V.map(() => [0, 0, 0]); for (let j = 0; j < f.length; j += 3) { const q = nrm(V[f[j]], V[f[j + 1]], V[f[j + 2]]), l = Math.hypot(...q) || 1; for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) N[f[j + k]][d] += q[d] / l; } V.forEach((v, j) => { const l = Math.hypot(...N[j]) || 1; for (let d = 0; d < 3; d++) v[d] += N[j][d] / l * grow; }); }
    for (let j = 0; j < f.length; j += 3) { const a = V[f[j]], b = V[f[j + 1]], c = V[f[j + 2]], q = nrm(a, b, c), l = Math.hypot(...q); if (l < 1e-9) continue; buf.tri(a, b, c, q[0] / l, q[1] / l, q[2] / l);
      if (s.dp) { const d = v => [v[0], v[1] - s.dp, v[2]]; buf.tri(d(a), d(c), d(b), -q[0] / l, -q[1] / l, -q[2] / l); } } }   // a paving with levels: its underside, dp below, so that it is as see-through as a flat one
  // leafy ball: a sphere of 80 triangles with uneven radius
  let BALL = null; function ball(buf, s, grow) { if (!BALL) { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position.array; BALL = []; for (let i = 0; i < p.length; i += 3) BALL.push([p[i], p[i + 1], p[i + 2]]); g.dispose();
      BALL.c = []; for (let f = 0; f < BALL.length; f += 12) { const K = BALL.slice(f, f + 12).map(v => v.map(q => q.toFixed(4)).join()); K.forEach((q, i) => { if (K.indexOf(q) === i && K.lastIndexOf(q) === i) BALL.c.push(f + i); }); } }   // c: the corners of the 20 large faces, each of which is four triangles
    const c = W(...s.c), V = BALL.map(v => { const h = Math.sin(Math.round(v[0] * 50) * 12.9898 + Math.round(v[1] * 50) * 78.233 + Math.round(v[2] * 50) * 37.719 + s.sd) * 43758.5453, k = 0.8 + 0.34 * (h - Math.floor(h)); return [c[0] + v[0] * (s.r * k + grow), c[1] + v[1] * (s.q * k + grow), c[2] + v[2] * (s.r * k + grow)]; });
    if (buf.Q) for (let i = 0, n = buf.n, C = BALL.c; i < C.length; i += 3) { const t = [n + C[i], n + C[i + 1], n + C[i + 2]]; buf.L1.push(...t); buf.L2.push(...t); }
    for (let i = 0; i < V.length; i += 3) { const a = V[i], b = V[i + 1], d = V[i + 2], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1, o = x * (a[0] - c[0]) + y * (a[1] - c[1]) + z * (a[2] - c[2]) < 0 ? -l : l; buf.tri(a, b, d, x / o, y / o, z / o); } }
  const shade = (buf, n0, s) => { if (s.f || s.gl || s.tn) for (let i = n0, S = buf.S; i < buf.n; i++) S[i] = s.gl ? -S[i] : Math.min(9, S[i] * (s.f || 1)) + 10 * (s.tn || 0); };   // f = lighter or darker, tn = material tint, gl = glass
  function emit(buf, P, grow = 0) { for (const s of P) { if (grow && s.under) continue; if (s.k === 't' || s.k === 'h' || s.k === 'b' || s.k === 'v' || s.k === 'm') { const n0 = buf.n; if (s.k === 't') tube(buf, s.p, s.r + grow, s.S, s.j); else if (s.k === 'v') lathe(buf, s, grow); else if (s.k === 'm') solidM(buf, s, grow); else if (s.k === 'b') ball(buf, s, grow); else hull(buf, s.p, s.cap); if (!grow) shade(buf, n0, s); continue; }
      const polys = s.eo ? nest(s.rings) : [s.rings]; for (let rr of polys) { if (grow) { const o = ccw(clean(rr[0]), true), g = offset(o, -grow); rr = [g || o]; } const n0 = buf.n; prism(buf, rr, s.z0 - grow, s.z1 + grow, grow ? null : s); if (!grow) shade(buf, n0, s); } } }
  // Door and window openings in concrete walls (Ammar 23 Dec, accuracy of all walls): the wall solid is drawn with the openings of the architectural doors and windows
  // that sit in it cut out. Drawing only: the item's levels and concrete quantity are untouched (openings are not deducted from the quantity, as its note says).
  // a wall between a0 and a1 cut at the sides of its openings: [from, to, openings over that strip from low to high], so openings above each other (a door under a louvre) are all cut
  const strips = (a0, a1, ops) => { const X = [...new Set([a0, a1, ...ops.flatMap(o => [o.a0, o.a1])])].sort((m, n) => m - n), S = []; for (let i = 0; i + 1 < X.length; i++) if (X[i + 1] - X[i] >= 0.01) S.push([X[i], X[i + 1], ops.filter(o => o.a0 <= X[i] + 0.001 && o.a1 >= X[i + 1] - 0.001).sort((m, n) => m.za - n.za)]); return S; };
  let OPN = null;
  function cutRW(it, P) { if (!OPN) { OPN = new Map(); for (const o of A.items) if (o.arc && o.op && (o.ty === 'ADR' || o.ty === 'AWN')) { const b = (D.arch || []).find(x => x.name === o.bn), H = b ? bldLevels(b) : { ffl: 100.3, top: 104.3 }, F = H.ffl, za = o.ty === 'ADR' ? F : F + (+o.ws || 0), zb = o.ty === 'ADR' ? F + (+o.dh || 2.2) : za + (+o.wh || 1.3); if (!OPN.has(o.bn)) OPN.set(o.bn, []); for (const q of [...o.op, ...(o.cw || []) /* cw: opening in a second wall behind the door */]) if (Math.max(q[2] - q[0], q[3] - q[1]) >= (o.ty === 'AWN' ? 0.5 : 0.7)) OPN.get(o.bn).push({ b: q, za, zb }); }
      for (const o of A.items) if (o.ty === 'AXT' && (o.oz || o.xk === 'window') && o.sol && o.sol[0].z) { const z = o.oz || o.sol[0].z; if (!OPN.has(o.bn)) OPN.set(o.bn, []); OPN.get(o.bn).push({ b: box(o.g[0].p), za: z[0], zb: z[1] }); }   // upper floor windows, and doors that give their opening (oz = [bottom, top])
      for (const o of A.items) if (o.ho) for (const h of o.ho) if (h[4] != null) { if (!OPN.has(o.bn)) OPN.set(o.bn, []); OPN.get(o.bn).push({ b: h, za: h[4], zb: h[5], mn: 0.02 }); } }   // mn: service openings are cut from 200 mm wide, also where one runs over two wall pieces
    const ops = OPN.get(it.bn); if (!ops || !ops.length) return P; const out = [];
    for (const p of P) { const r = p.k === 'x' && p.rings.length === 1 && !p.eo ? p.rings[0] : null, w = r ? box(r) : null; if (!r || Math.abs(area(r)) < 0.97 * (w[2] - w[0]) * (w[3] - w[1])) { out.push(p); continue; }
      const hz = w[2] - w[0] >= w[3] - w[1], a0 = hz ? w[0] : w[1], a1 = hz ? w[2] : w[3], c0 = hz ? w[1] : w[0], c1 = hz ? w[3] : w[2], hit = [];
      for (const o of ops) { const q = o.b, oa0 = Math.max(a0, hz ? q[0] : q[1]), oa1 = Math.min(a1, hz ? q[2] : q[3]), oc0 = hz ? q[1] : q[0], oc1 = hz ? q[3] : q[2]; if ((q[2] - q[0] >= q[3] - q[1]) !== hz || oa1 - oa0 < (o.mn || 0.3) || Math.min(c1, oc1 + 0.15) - Math.max(c0, oc0 - 0.15) < 0.05 || o.zb <= p.z0 + 0.05 || o.za >= p.z1 - 0.05) continue; hit.push({ a0: oa0, a1: oa1, za: Math.max(o.za, p.z0), zb: Math.min(o.zb, p.z1) }); }
      if (!hit.length) { out.push(p); continue; } let first = true;
      const pc = (x0, x1, za, zb, part) => { if (x1 - x0 < 0.01 || zb - za < 0.01) return; out.push({ ...p, rings: [hz ? [[x0, c0], [x1, c0], [x1, c1], [x0, c1]] : [[c0, x0], [c1, x0], [c1, x1], [c0, x1]]], z0: za, z1: zb, ...(part || !first ? { part: 1 } : {}) }); if (!part) first = false; };
      for (const [x0, x1, op] of strips(a0, a1, hit)) { if (!op.length) { pc(x0, x1, p.z0, p.z1); continue; } let z = p.z0; for (const o of op) { pc(x0, x1, z, o.za, 1); z = Math.max(z, o.zb); } pc(x0, x1, z, p.z1, 1); } }
    return out; }
  // openings a drawing puts under hold: a grey panel in the wall opening, or on top of the slab
  function holdP(it, P) { if (!it.ho || !P.length) return P; const b0 = P[0], out = P.slice(); let zt = -1e9; for (const p of P) if (p.z1 > zt) zt = p.z1;
    for (const h of it.ho) { const hz = h[2] - h[0] >= h[3] - h[1], wall = h[4] != null; let r = [h[0], h[1], h[2], h[3]];
      if (wall) { if (hz) { const c = (h[1] + h[3]) / 2; r[1] = c - 0.02; r[3] = c + 0.02; } else { const c = (h[0] + h[2]) / 2; r[0] = c - 0.02; r[2] = c + 0.02; } }
      out.push({ ...b0, k: 'x', rings: [[[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]], eo: undefined, z0: wall ? h[4] : zt, z1: wall ? h[5] : zt + 0.03, f: 0.55, tn: 1, part: 1 }); }
    return out; }
  // the same door, shutter and window openings cut through the wall cladding of the steel buildings (sloping solids of the external finish item)
  function cutSH(it, P) { cutRW({ bn: it.bn }, []); const ops = OPN && OPN.get(it.bn); if (!ops || !ops.length) return P; const out = [];
    for (const p of P) { const h = p.k === 'h' && p.p.length === 4 ? p.p : null; if (!h) { out.push(p); continue; } const w = box(h.map(v => [v[0], v[1]])), hz = w[2] - w[0] >= w[3] - w[1], t = hz ? w[3] - w[1] : w[2] - w[0]; if (t > 0.3) { out.push(p); continue; }
      const ax = hz ? 0 : 1, a0 = w[ax], a1 = w[ax + 2], c0 = hz ? w[1] : w[0], c1 = hz ? w[3] : w[2], zb = h[0][2], e0 = h.filter(v => Math.abs(v[ax] - a0) < 0.01)[0], e1 = h.filter(v => Math.abs(v[ax] - a1) < 0.01)[0]; if (!e0 || !e1 || a1 - a0 < 0.05) { out.push(p); continue; }
      const top = a => e0[3] + (e1[3] - e0[3]) * (a - a0) / (a1 - a0), hit = [];
      for (const o of ops) { const q = o.b, oa0 = Math.max(a0, hz ? q[0] : q[1]), oa1 = Math.min(a1, hz ? q[2] : q[3]), oc0 = hz ? q[1] : q[0], oc1 = hz ? q[3] : q[2]; if ((q[2] - q[0] >= q[3] - q[1]) !== hz || oa1 - oa0 < 0.3 || Math.min(c1, oc1 + 0.6) - Math.max(c0, oc0 - 0.6) < 0 || o.zb <= zb + 0.05) continue; hit.push({ a0: oa0, a1: oa1, za: Math.max(o.za, zb), zb: o.zb }); }
      if (!hit.length) { out.push(p); continue; }
      const pc = (x0, x1, b0, b1, t0, t1) => { if (x1 - x0 < 0.01 || (t0 - b0 < 0.01 && t1 - b1 < 0.01)) return; const P4 = hz ? [[x0, c0, b0, t0], [x1, c0, b1, t1], [x1, c1, b1, t1], [x0, c1, b0, t0]] : [[c0, x0, b0, t0], [c0, x1, b1, t1], [c1, x1, b1, t1], [c1, x0, b0, t0]]; out.push({ ...p, p: P4, rings: [P4.map(v => [v[0], v[1]])], z0: Math.min(b0, b1), z1: Math.max(t0, t1) }); };
      for (const [x0, x1, op] of strips(a0, a1, hit)) { const lim = Math.min(top(x0), top(x1)); let z = zb; for (const o of op) { if (o.za > z) pc(x0, x1, z, z, Math.min(o.za, lim), Math.min(o.za, lim)); z = Math.max(z, Math.min(o.zb, lim)); } pc(x0, x1, z, z, top(x0), top(x1)); } }
    return out; }
  // the external finish band of the concrete buildings: below the highest opening it is drawn as a 0.1 m skin along the outline, open at every door, shutter and window; above that it stays one closed band
  function cutEO(it, P) { cutRW({ bn: it.bn }, []); const ops = OPN && OPN.get(it.bn); if (!ops || !ops.length) return P; const out = [];
    for (const p of P) { if (p.k === 'x' && !p.eo && p.rings.length === 1 && p.rings[0].length === 4) { // a finish split at the expansion joints: one straight strip per outside face, open at every door, shutter and window in it
        const w = box(p.rings[0]), hz = w[2] - w[0] >= w[3] - w[1], a0 = hz ? w[0] : w[1], a1 = hz ? w[2] : w[3], c = hz ? (w[1] + w[3]) / 2 : (w[0] + w[2]) / 2, hit = [];
        for (const o of ops) { const q = o.b, oa0 = Math.max(a0, hz ? q[0] : q[1]), oa1 = Math.min(a1, hz ? q[2] : q[3]); if ((q[2] - q[0] >= q[3] - q[1]) !== hz || oa1 - oa0 < 0.3 || Math.abs((hz ? q[1] + q[3] : q[0] + q[2]) / 2 - c) > 0.7 || o.za > p.z1 - 0.05 || o.zb <= p.z0 + 0.05 || (o.mn && o.zb > p.z1 - 0.05)) continue; hit.push({ a0: oa0, a1: oa1, za: Math.max(o.za, p.z0), zb: Math.min(o.zb, p.z1) }); }
        let n = 0; const pc = (s0, s1, za, zb) => { if (s1 - s0 < 0.01 || zb - za < 0.01) return; out.push({ ...p, rings: [hz ? [[s0, w[1]], [s1, w[1]], [s1, w[3]], [s0, w[3]]] : [[w[0], s0], [w[2], s0], [w[2], s1], [w[0], s1]]], z0: za, z1: zb, ...(n++ ? { part: 1 } : {}) }); };
        if (!hit.length) out.push(p); else for (const [s0, s1, op] of strips(a0, a1, hit)) { let z = p.z0; for (const o of op) { pc(s0, s1, z, o.za); z = Math.max(z, o.zb); } pc(s0, s1, z, p.z1); } continue; }
      if (!(p.k === 'x' && p.eo && p.rings.length === 2)) { out.push(p); continue; } const R = ccw(clean(p.rings[0]), true), n = R.length, E = []; let zt = p.z0, tall = null; /* tall: an opening that runs over the top of the band (shutter of the Admin stack room) */
      for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, hit = [];
        if (l > 0.5) for (const o of ops) { const q = o.b, w = Math.max(q[2] - q[0], q[3] - q[1]), hz = q[2] - q[0] >= q[3] - q[1], m = [(q[0] + q[2]) / 2 - a[0], (q[1] + q[3]) / 2 - a[1]]; if (Math.abs(hz ? ux : uy) < 0.98 || o.za > p.z1 - 0.05 || o.zb <= p.z0 + 0.05) continue; const d = ux * m[1] - uy * m[0], s = ux * m[0] + uy * m[1]; if (d < -0.1 || d > 0.75) continue;
          const a0 = Math.max(0, s - w / 2), a1 = Math.min(l, s + w / 2); if (a1 - a0 < 0.3) continue; if (o.zb > p.z1 - 0.05) { if (!o.mn) tall = { i, a0, a1, za: o.za }; continue; } hit.push({ a0, a1, za: Math.max(o.za, p.z0), zb: o.zb }); zt = Math.max(zt, o.zb); }
        E.push({ a, b, l, ux, uy, hit }); }
      if (zt <= p.z0) { out.push(p); continue; } const t = 0.1, C = tall && tall.za >= zt ? notch(R, ccw(clean(p.rings[1]), true), E[tall.i], tall) : null; if (C) { out.push({ ...p, z0: zt, z1: tall.za }, { ...p, eo: undefined, rings: [C], z0: tall.za, part: 1 }); } else out.push({ ...p, z0: zt });
      const pc = (e, s0, s1, za, zb) => { if (s1 - s0 < 0.01 || zb - za < 0.01) return; const at = (s, c) => [e.a[0] + e.ux * s - e.uy * c, e.a[1] + e.uy * s + e.ux * c]; out.push({ ...p, eo: undefined, rings: [[at(s0, 0), at(s1, 0), at(s1, t), at(s0, t)]], z0: za, z1: zb, part: 1 }); };
      for (const e of E) for (const [s0, s1, op] of strips(0, e.l, e.hit)) { let z = p.z0; for (const o of op) { pc(e, s0, s1, z, o.za); z = Math.max(z, o.zb); } pc(e, s0, s1, z, zt); } }
    return out; }
  // a band (outline R, inside H) with one gap a0 to a1 on side e: one ring that goes round the outside and back along the inside
  function notch(R, H, e, { i, a0, a1 }) { const n = R.length, m = H.length, sc = q => [(q[0] - e.a[0]) * e.ux + (q[1] - e.a[1]) * e.uy, (q[1] - e.a[1]) * e.ux - (q[0] - e.a[0]) * e.uy], at = (s, c) => [e.a[0] + e.ux * s - e.uy * c, e.a[1] + e.uy * s + e.ux * c];
    for (let j = 0; j < m; j++) { const [s0, c0] = sc(H[j]), [s1, c1] = sc(H[(j + 1) % m]); if (Math.abs(c1 - c0) > 0.05 || c0 < 0.02 || c0 > 2 || s0 > a0 || s1 < a1) continue; const o = [at(a1, 0)]; for (let k = 1; k <= n; k++) o.push(R[(i + k) % n]); o.push(at(a0, 0), at(a0, c0)); for (let k = 0; k < m; k++) o.push(H[(j - k + m) % m]); o.push(at(a1, c0)); return o; } return null; }
  // one drawn solid of a mesh group: its vertices a to z, the box it fills, how large it looks, and its far away shapes
  function solid(k, s, a, l1, l2, bb) { const buf = B[k], p = buf.P, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = a * 3, e = buf.n * 3; i < e; i += 3) { if (p[i] < b[0]) b[0] = p[i]; if (p[i] > b[3]) b[3] = p[i]; if (p[i + 1] < b[1]) b[1] = p[i + 1]; if (p[i + 1] > b[4]) b[4] = p[i + 1]; if (p[i + 2] < b[2]) b[2] = p[i + 2]; if (p[i + 2] > b[5]) b[5] = p[i + 2]; }
    for (let j = 0; j < 3; j++) { if (b[j] < bb[j]) bb[j] = b[j]; if (b[j + 3] > bb[j + 3]) bb[j + 3] = b[j + 3]; }
    const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2], D = Math.max(x, y, z), d = x + y + z - D - Math.min(x, y, z), S = s.S || 10, F = buf.L1.length > l1, R = !F ? 0 : s.k === 'v' ? s.p.reduce((m, q) => Math.max(m, q[3]), 0) : s.r;
    if (s.gt) { buf.gt = 1; return; }   // a grating: only its body for taps, never in the index
    buf.Q.push({ a, z: buf.n, b, vis: s.vis, e: Math.min(D, 15 * d), l1, m1: buf.L1.length, l2, m2: buf.L2.length, r1: F ? R * (s.k === 'b' ? 0.14 : sag(fewer(S)[0])) : 0, r2: F ? R * (s.k === 'b' ? 0.14 : sag(fewer(S)[1])) : 0 }); }
  function record(it, L) { const k = grpOf(it); for (const s of L.P) if (s.gt) { GL.push({ it, k, s }); inG.add(it); } const buf = B[k], v0 = buf.n, FP = holdP(it, it.rw ? cutRW(it, L.P) : it.ty === 'AEX' ? (it.sh ? cutSH(it, L.P) : it.sol ? L.P : cutEO(it, L.P)) : L.P), pv = [], bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const s of FP) { const a = buf.n, l1 = buf.L1.length, l2 = buf.L2.length; emit(buf, [s]); pv.push(buf.n); if (buf.n > a) solid(k, s, a, l1, l2, bb); } /* P, pv: the drawn solids and the vertex where each one ends, for the realistic look (m3dreal.js) */ const vn = buf.n - v0; if (!vn) return; LVL.set(it, L); if (it.ty === 'SLB') BLV.clear();
    // skeleton for near-miss taps and the label anchor
    const sk = []; let c;
    for (const s of L.P) { if (INF.includes(k) && s.part) continue; /* equipment can have hundreds of small parts: only its body answers a near miss */ if (s.k === 'v') { const a = s.p[0], b = s.p[s.p.length - 1]; sk.push(...W(a[0], a[1], a[2]), ...W(b[0], b[1], b[2])); } else if (s.k === 'm') continue; else if (s.k === 't') { for (let i = 1; i < s.p.length; i++) sk.push(...W(...s.p[i - 1]), ...W(...s.p[i])); const m = s.p[Math.floor((s.p.length - 1) / 2)], n = s.p[Math.ceil((s.p.length - 1) / 2)]; if (!s.part) c = W((m[0] + n[0]) / 2, (m[1] + n[1]) / 2, (m[2] + n[2]) / 2 + s.r); }
      else if (!s.part) { const r = clean(s.rings[0]); for (let i = 0; i < r.length; i++) { const q = r[(i + 1) % r.length]; sk.push(...W(r[i][0], r[i][1], s.z1), ...W(q[0], q[1], s.z1)); } } }
    if (!c) { const q = box(it.g.flatMap(g => g.p)); let e = (q[0] + q[2]) / 2, n = (q[1] + q[3]) / 2; const r0 = it.g.find(g => g.k === 'p'); if (r0 && !it.ev && it.g.length === 1 && !inPoly(e, n, r0.p)) { const i = inner(ccw(clean(r0.p), true)); e = i[0]; n = i[1]; } c = W(e, n, L.z1); }
    REC.set(it, { it, k, v0, vn, P: FP, pv, bb, sk: new Float32Array(sk), c, flat: it.ty === 'SLB' || it.ty === 'ARM' || !!it.gs || k === 'ls' }); }
  /* ----- steel frames (it.fr): plates as instances, see the section notes at the top ----- */
  const FRV = `attribute vec3 iA; attribute vec3 iB; attribute vec4 iU; attribute vec4 iP; attribute vec2 iQ; uniform float uGrow;
    #ifdef REAL
    attribute vec4 iF; varying vec3 vP; varying vec3 vN; flat varying int vF;
    #else
    const vec4 iF = vec4(0.0);
    varying float vS; varying float vT;
    #endif
    float sh(vec3 n) { return 0.34 + 0.66 * clamp(dot(n, vec3(${LX}, ${LY}, ${LZ})) / 0.8, 0.0, 1.0); }
    void main() { vec3 ax = iB - iA; float L = max(length(ax), 1e-4); ax /= L; vec3 X = abs(ax.y) > 0.98 ? normalize(cross(iU.xyz, ax)) : normalize(cross(ax, vec3(0.0, 1.0, 0.0))), Y = cross(X, ax);
      float c = cos(iU.w), s = sin(iU.w); vec3 X2 = X * c + Y * s, Y2 = Y * c - X * s; float t = position.z, cy = mix(iP.z, iQ.x, t) + iF.z, hy = mix(iP.w, iQ.y, t) + iF.w, hx = iP.y + iF.y;
      #ifdef FLAT
        bool th = iP.y < iP.w; float u = position.x, x = iP.x + (th ? 0.0 : u * hx), y = cy + (th ? u * hy : 0.0); vec3 N = th ? -X2 : Y2;
      #else
        float x = iP.x + position.x * (hx + uGrow), y = cy + position.y * (hy + uGrow); vec3 N = X2 * normal.x + Y2 * normal.y + ax * normal.z;
      #endif
      vec3 P = mix(iA, iB, t) + ax * ((t * 2.0 - 1.0) * uGrow) + X2 * x + Y2 * y;
      #ifdef REAL
        vP = P; vN = N; vF = int(iF.x + 0.5);
      #else
        vS = sh(N); vT = sh(-N);
      #endif
      gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0); }`;
  const FRF = `uniform vec3 uColor; uniform float uOp; uniform float uSh; varying float vS; varying float vT;
    void main() { gl_FragColor = vec4(uColor * mix(1.0, gl_FrontFacing ? vS : vT, uSh), uOp);
      #include <colorspace_fragment>
    }`;
  // realistic look: painted, fireproofed and galvanized steel (frFinish) in the same sun, sky and shadows as m3dreal.js (its uniforms are shared, so the picture of the shadows is too)
  const FRR = `precision highp float; precision highp sampler2DShadow; varying vec3 vP; varying vec3 vN; flat varying int vF; uniform vec3 uFc[4]; uniform sampler2D uNo; uniform sampler2DShadow uSh; uniform mat4 uSM; uniform float uSO; uniform float uSt; uniform float uR; uniform vec3 uS; uniform float uHz; uniform vec3 uSc; uniform vec3 uAm; uniform vec3 uHc;
    //LAMPS
    float shd(vec3 p) { if (uSO < 0.5) return 1.0; vec3 q = (uSM * vec4(p, 1.0)).xyz; if (min(q.x, q.y) < 0.002 || max(q.x, q.y) > 0.998 || q.z > 1.0) return 1.0; return 0.25 * (textureLod(uSh, vec3(q.xy + uSt * vec2(-0.9, -0.4), q.z), 0.0) + textureLod(uSh, vec3(q.xy + uSt * vec2(0.4, -0.9), q.z), 0.0) + textureLod(uSh, vec3(q.xy + uSt * vec2(0.9, 0.4), q.z), 0.0) + textureLod(uSh, vec3(q.xy + uSt * vec2(-0.4, 0.9), q.z), 0.0)); }
    void main() { vec3 V = normalize(cameraPosition - vP), N = normalize(vN); if (dot(N, V) < 0.0) N = -N; float nl = dot(N, uS), su = nl > 0.0 ? nl * shd(vP + N * (0.05 + 0.35 * uSt * uR)) : 0.0, fr = pow(1.0 - max(dot(N, V), 0.0), 5.0), dist = length(cameraPosition - vP);
      vec2 u = abs(N.y) > 0.6 ? vP.xz : vec2(dot(vP.xz, normalize(vec2(-N.z, N.x))), vP.y); vec4 n0 = texture2D(uNo, u * 1.7), n1 = texture2D(uNo, u * 0.23); float nr = 1.0 - smoothstep(0.004, 0.03, max(fwidth(u.x), fwidth(u.y)));
      float gl = vF == 1 ? 0.06 : vF == 2 ? 0.4 : 0.22; vec3 c = uFc[vF] * (1.0 + (n1.r - 0.5) * (vF == 1 ? 0.16 : 0.07) + (n0.g - 0.5) * nr * (vF == 1 ? 0.3 : vF == 2 ? 0.16 : 0.03));   // the trowelled skin of the fireproofing, the zinc flowers
      vec3 L = mix(vec3(0.46, 0.43, 0.39), vec3(0.56, 0.61, 0.69), N.y * 0.5 + 0.5) * uAm + vec3(1.02, 0.95, 0.84) * 0.62 * su * uSc;
      //LIT
      vec3 o = c * L, r = reflect(-V, N); o += uAm * pow(mix(vec3(0.55, 0.52, 0.46), vec3(0.62, 0.72, 0.84), smoothstep(-0.1, 0.3, r.y)), vec3(2.2)) * gl * (0.02 + 0.45 * fr) + uSc * 0.22 * gl * pow(max(dot(r, uS), 0.0), 40.0) * step(0.01, su);
      if (uHz > 0.0) o = mix(o, uHc, (1.0 - exp(-dist * dist * uHz)) * 0.75);
      gl_FragColor = vec4(min(o, vec3(1.0)), 1.0);
      #include <colorspace_fragment>
    }`;
  const frMat = (o, u, d) => new THREE.ShaderMaterial({ vertexShader: FRV, fragmentShader: FRF, defines: d || {}, uniforms: { uColor: { value: new THREE.Color(0x7d848e) }, uGrow: { value: 0 }, uOp: { value: 1 }, uSh: { value: 1 }, ...u }, ...o });
  const FR = { ch: [], bars: [], items: [], box: null, flat: null, near: null, far: null };   // chunks of frames that stand together: {near mesh, far mesh, box}
  function frBase(flatOne) { const p = [], n = [], x = []; const quad = (a, b, c, d, m) => { const i = p.length / 3; for (const v of [a, b, c, d]) { p.push(...v); n.push(...m); } x.push(i, i + 1, i + 2, i, i + 2, i + 3); };
    if (flatOne) quad([-1, 0, 0], [-1, 0, 1], [1, 0, 1], [1, 0, 0], [0, 1, 0]);
    else { quad([1, -1, 0], [1, 1, 0], [1, 1, 1], [1, -1, 1], [1, 0, 0]); quad([-1, -1, 0], [-1, -1, 1], [-1, 1, 1], [-1, 1, 0], [-1, 0, 0]); quad([-1, 1, 0], [-1, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]); quad([-1, -1, 0], [1, -1, 0], [1, -1, 1], [-1, -1, 1], [0, -1, 0]); quad([-1, -1, 0], [-1, 1, 0], [1, 1, 0], [1, -1, 0], [0, 0, -1]); quad([-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [0, 0, 1]); }
    return { p: new Float32Array(p), n: new Float32Array(n), x }; }
  // instance data of a list of members: 20 numbers per plate (the last four: finish in the realistic look, see frPlate; a column that is fireproofed up to a level is two pieces), the plates that still show from far away first:
  // class 0 = one flange and the web of members 200 mm deep or more, class 1 = the main plate of the small members, class 2 = all other plates
  function frClass(m, pl) { const H = m.s.pl; let main; if (H.length > 2) main = !(pl[2] < -1e-6 && pl[1] > pl[3]); else main = pl === H.reduce((a, b) => Math.max(b[1], b[3]) > Math.max(a[1], a[3]) ? b : a); if (!main) return 3; if (m.s.h < 0.195) return 2;
    if (Math.hypot(m.q[0] - m.p[0], m.q[1] - m.p[1], m.q[2] - m.p[2]) < 3) return 1; return pl === (H.find(q => m.up ? q[3] >= q[1] : q[1] > q[3] && q[2] >= -1e-6) || H[0]) ? 0 : 1; }
  function frInst(ms) { const N = [0, 0, 0, 0]; for (const m of ms) for (const pl of m.s.pl) N[frClass(m, pl)] += m.sp ? 2 : 1; let n = 0; const at = N.map(k => { const s = n * 20; n += k; return s; }), a = new Float32Array(n * 20);
    for (const m of ms) for (const [P, Q, fp] of m.sp ? [[m.p, [m.q[0], m.q[1], m.sp], m.fp], [[m.p[0], m.p[1], m.sp], m.q, 0]] : [[m.p, m.q, m.fp]]) { const A3 = W(...P), B3 = W(...Q), up = m.up ? [m.up[0], 0, -m.up[1]] : [1, 0, 0], h = m.s.h;
      for (const pl of m.s.pl) { const [cx, hx, cy, hy, r] = pl, cl = frClass(m, pl); let i = at[cl]; at[cl] += 20; const fit = H => { if (!m.top) return [cy, hy]; if (Math.abs(H - h) < 1e-4) return [cy - h / 2, hy]; /* tapered: flanges keep their thickness, the web takes the rest */ const web = Math.abs(cy) < 1e-6; return web ? [-H / 2, hy + (H - h) / 2] : [(cy > 0 ? cy - h / 2 : cy + h / 2 - H), hy]; };
        const u = fit(m.h0), v = fit(m.h1); a.set(A3, i); a.set(B3, i + 3); a.set(up, i + 6); a[i + 9] = m.r + r; a[i + 10] = cx; a[i + 11] = hx; a[i + 12] = u[0]; a[i + 13] = u[1]; a[i + 14] = v[0]; a[i + 15] = v[1]; a.set(frPlate(m, pl, fp), i + 16); } }
    return { a, n, nl: [N[0], N[0] + N[1], N[0] + N[1] + N[2], n] }; }
  function frGeom(base, inst, bs) { const g = new THREE.InstancedBufferGeometry(); g.setIndex(base.ix); g.setAttribute('position', base.pa); g.setAttribute('normal', base.na); const ib = inst.ib; g.setAttribute('iA', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 3, 3)); g.setAttribute('iU', new THREE.InterleavedBufferAttribute(ib, 4, 6)); g.setAttribute('iP', new THREE.InterleavedBufferAttribute(ib, 4, 10)); g.setAttribute('iQ', new THREE.InterleavedBufferAttribute(ib, 2, 14)); g.setAttribute('iF', new THREE.InterleavedBufferAttribute(ib, 4, 16)); g.instanceCount = inst.n; g.boundingSphere = bs; return g; }
  const frb = f => { const q = frBase(f); return { pa: new THREE.BufferAttribute(q.p, 3), na: new THREE.BufferAttribute(q.n, 3), ix: new THREE.BufferAttribute(new Uint16Array(q.x), 1) }; };
  function recordFr(it) { const ms = frMembers(it.fr); if (!ms.length) return; frFinish(it, ms); let lo = 1e9, hi = -1e9; const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], sk = new Float32Array(ms.length * 6);
    ms.forEach((m, i) => { const g = Math.max(m.s.h, m.s.b, m.h0 || 0, m.h1 || 0) / 2 * (m.top ? 2 : 1), v = m.up ? 0 : 1; if (!m.st) { lo = Math.min(lo, m.p[2] - (v && m.top ? m.h0 : 0), m.q[2] - (v && m.top ? m.h1 : 0)); hi = Math.max(hi, m.p[2], m.q[2]); } m.a = W(...m.p); m.b = W(...m.q); m.g = g; sk.set(m.a, i * 6); sk.set(m.b, i * 6 + 3); for (const w of [m.a, m.b]) for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], w[k] - g); bb[k + 3] = Math.max(bb[k + 3], w[k] + g); } });
    const gr = frGratings(it.fr, ms).map(s => { GL.push({ it, k: 'sc', s }); inG.add(it); const w = s.rings.map(r => r.map(p => W(p[0], p[1], s.z1))), b = [1e9, w[0][0][1] - 0.03, 1e9, -1e9, w[0][0][1], -1e9]; for (const v of w[0]) { b[0] = Math.min(b[0], v[0]); b[2] = Math.min(b[2], v[2]); b[3] = Math.max(b[3], v[0]); b[5] = Math.max(b[5], v[2]); } for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], b[k]); bb[k + 3] = Math.max(bb[k + 3], b[k + 3]); } return { b, r: w.map(r => r.map(v => [v[0], v[2]])) }; });   // gr: their outlines, for taps
    LVL.set(it, { P: [], z0: lo, z1: hi, as: it.zn ? String(it.zn) : '', rows: it.fr.lv || [['top of steel', hi], ['underside of base plate', lo]], rm: it.zr ? String(it.zr) : '' });
    const q = [(bb[0] + bb[3]) / 2, bb[4], (bb[2] + bb[5]) / 2]; REC.set(it, { it, k: 'sc', v0: 0, vn: 0, P: [], pv: [], bb, sk, c: q, flat: false, fr: ms, gr }); FR.items.push(it); }
  // frames within the same 60 m square are drawn together
  function buildFr() { if (!FR.items.length) return; FR.box = frb(false); FR.flat = frb(true); FR.near = frMat({ side: THREE.FrontSide }); FR.far = frMat({ side: THREE.DoubleSide }, null, { FLAT: 1 });
    const G = new Map(); for (const it of FR.items) { const r = REC.get(it), k = Math.floor(r.c[0] / 60) + ',' + Math.floor(r.c[2] / 60); let g = G.get(k); if (!g) G.set(k, g = { ms: [], bb: r.bb.slice() }); g.ms.push(...r.fr.filter(m => !m.gr)); for (let i = 0; i < 3; i++) { g.bb[i] = Math.min(g.bb[i], r.bb[i]); g.bb[i + 3] = Math.max(g.bb[i + 3], r.bb[i + 3]); } }
    for (const g of G.values()) { const q = frInst(g.ms), b = g.bb, inst = { n: q.n, ib: new THREE.InstancedInterleavedBuffer(q.a, 20, 1) }, bs = new THREE.Sphere(new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2);
      const nm = new THREE.Mesh(frGeom(FR.box, inst, bs), FR.near), fm = new THREE.Mesh(frGeom(FR.flat, inst, bs), FR.far); for (const m of [nm, fm]) { m.renderOrder = 1; m.visible = false; scene.add(m); } FR.ch.push({ nm, fm, bb: b, n: q.nl }); } }
  // Thin parts of equipment (handrails, ladder rungs, cages, small pipes): it.bar = {o: [E, N, level], l: [[half the thickness in mm, e, n, up, de, dn, dz, ...], ...]}, each a line of bars,
  // whole centimetres from the point o, every next corner counted from the one before. One instance for each bar, drawn like the plates of the steel frames, and only within about 200 m: from further away a rail is thinner than a pixel.
  function buildBars(L) { const ms = [], SE = new Map();
    for (const it of L) { if (!it.bar) continue; const o = it.bar.o; for (const b of it.bar.l) { const r = b[0] / 1000; let s = SE.get(r); if (!s) SE.set(r, s = { h: 2 * r, b: 2 * r, pl: [[0, r, 0, r, 0]] }); let p = [o[0] + b[1] / 100, o[1] + b[2] / 100, o[2] + b[3] / 100]; const at = p;
        for (let i = 4; i < b.length; i += 3) { const q = [p[0] + b[i] / 100, p[1] + b[i + 1] / 100, p[2] + b[i + 2] / 100]; ms.push({ p, q, s, r: 0, at, fin: /^EQ-/.test(it.id) ? 3 : 2 }); p = q; } } }
    addBars(ms); }
  // members (see frInst), those that start in the same 60 m square are drawn together; at: the point that names the square, for bars that belong together
  function addBars(ms) { if (!ms.length) return; if (!FR.box) { FR.box = frb(false); FR.near = frMat({ side: THREE.FrontSide }); FR.far = frMat({ side: THREE.DoubleSide }, null, { FLAT: 1 }); frTheme(); } const G = new Map();
    for (const m of ms) { const w = W(...(m.at || m.p)), k = Math.floor(w[0] / 60) + ',' + Math.floor(w[2] / 60); let g = G.get(k); if (!g) G.set(k, g = { ms: [], bb: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }); g.ms.push(m); for (const v of [W(...m.p), W(...m.q)]) for (let j = 0; j < 3; j++) { g.bb[j] = Math.min(g.bb[j], v[j]); g.bb[j + 3] = Math.max(g.bb[j + 3], v[j]); } }
    for (const g of G.values()) { const q = frInst(g.ms), b = g.bb, inst = { n: q.n, ib: new THREE.InstancedInterleavedBuffer(q.a, 20, 1) }, m = new THREE.Mesh(frGeom(FR.box, inst, new THREE.Sphere(new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 + 0.1)), FR.near); m.renderOrder = 1; m.visible = false; scene.add(m); FR.bars.push({ nm: m, bb: b }); } }
  // near the camera the plates have their thickness, further away they are flat: the switch is where 12 mm is about a third of a screen pixel
  // from where 250 mm is about a pixel only one flange and the web are drawn, from where 150 mm is half a pixel the small members are left out as well,
  // and from where 400 mm is half a pixel (the whole plant on the screen) one plate stands for each long member
  function frLod() { const vis = M.sc.visible, p = camera.position, px = vh * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360)), lim = clamp(px * 0.012 / 0.35, 45, 110), l1 = Math.max(px * 0.25 / 1.2, 160), l2 = Math.max(px * 0.15 / 0.5, 300), l3 = Math.max(px * 0.4 / 0.5, 700);
    for (const c of FR.ch) { const b = c.bb, d = Math.hypot(Math.max(b[0] - p.x, 0, p.x - b[3]), Math.max(b[1] - p.y, 0, p.y - b[4]), Math.max(b[2] - p.z, 0, p.z - b[5])), n = d < lim; c.nm.visible = vis && n; c.fm.visible = vis && !n; c.fm.geometry.instanceCount = c.n[d < l1 ? 3 : d < l2 ? 2 : d < l3 ? 1 : 0]; }
    const lb = clamp(px * 0.045 / 0.3, 70, 220); for (const c of FR.bars) { const b = c.bb; c.nm.visible = M.eq.visible && Math.hypot(Math.max(b[0] - p.x, 0, p.x - b[3]), Math.max(b[1] - p.y, 0, p.y - b[4]), Math.max(b[2] - p.z, 0, p.z - b[5])) < lb; } }
  // the materials and the shadow of the frames in the realistic look
  function frLook() { if (!FR.near) return; const v = real(); if (v && !FR.rn) { const U = RL.dbg.U, col = { value: RL.steelC.map(c => new THREE.Color(c)) }, mk = (side, d) => new THREE.ShaderMaterial({ vertexShader: FRV, fragmentShader: FRR.replace('//LAMPS', RL.lamps.gl).replace('//LIT', RL.lamps.lit), side, defines: { REAL: 1, ...d }, uniforms: { ...RL.lamps.u, uSh: U.uSh, uSM: U.uSM, uSO: U.uSO, uSt: U.uSt, uR: U.uR, uS: U.uS, uHz: U.uHz, uSc: U.uSc, uAm: U.uAm, uHc: U.uHc, uNo: U.uNo, uFc: col, uGrow: { value: 0 } } }); FR.rn = mk(THREE.FrontSide, {}); FR.rf = mk(THREE.DoubleSide, { FLAT: 1 }); FR.dm = frMat({ side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 }, null, { FLAT: 1 }); }
    for (const c of FR.ch) { c.nm.material = v ? FR.rn : FR.near; c.fm.material = v ? FR.rf : FR.far; } for (const c of FR.bars) c.nm.material = v ? FR.rn : FR.near;
    if (v) RL.steel(M.sc.visible ? { m: FR.ch.map(c => c.fm), mat: FR.dm } : null); }
  function frTheme() { if (!FR.near) return; const c = colour({ inf: 1 }); FR.near.uniforms.uColor.value.copy(c); FR.far.uniforms.uColor.value.copy(c); }
  // nearest hit of the view ray on the members of a frame, taken as solid bars of the section's outer size
  function frHit(o, d, r) { let best = 1e12; for (const m of r.fr) { const a = m.a, b = m.b, hh = (m.top ? Math.max(m.h0, m.h1) : m.s.h) / 2, R = Math.hypot(hh, m.s.b / 2); let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]; const L = Math.hypot(ux, uy, uz); if (L < 1e-4) continue; ux /= L; uy /= L; uz /= L; const dy = m.top ? -hh : 0;
      const wx = o.x - a[0], wy = o.y - a[1] - dy, wz = o.z - a[2], du = d.x * ux + d.y * uy + d.z * uz, wu = wx * ux + wy * uy + wz * uz, dw = d.x * wx + d.y * wy + d.z * wz, den = 1 - du * du; let t = den < 1e-9 ? -dw : (du * wu - dw) / den; let s = clamp(wu + t * du, 0, L); t = s * du - dw; if (t <= 0) continue;
      const x = wx + d.x * t - ux * s, y = wy + d.y * t - uy * s, z = wz + d.z * t - uz * s; if (x * x + y * y + z * z < R * R * 0.64 && t < best) best = t; }
    for (const { b, r: R } of r.gr) { const t = (b[4] - o.y) / d.y; if (!(t > 0 && t < best)) continue; const x = o.x + d.x * t, z = o.z + d.z * t; if (x > b[0] && x < b[3] && z > b[2] && z < b[5] && inPoly(x, z, R[0]) && !R.some((h, i) => i && inPoly(x, z, h))) best = t; } return best; }

  // the geometry of a mesh group from its buffer: positions, baked shade, and a colour that paintRec fills in (16 bits each, the fourth is 1, but 0 for glass, see panes()). Its index is made once the group has been shown, see orderSoon()
  function geoOf(k) { const b = B[k], g = new THREE.BufferGeometry(); b.pos = b.P.slice(0, b.n * 3); b.sh = b.S.slice(0, b.n); b.col = new Uint16Array(b.n * 4).fill(65535); b.P = b.S = null;
    g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(b.col, 4, true)); g.computeBoundingSphere(); return g; }
  // Window panes and the glass of doors are see-through (Ammar 25 Dec: "make the windows glass transparant showing the outside"). They keep their place in the buffers of the group, for the taps, but its own mesh leaves them out
  // (fourth colour value 0) and a small mesh that hangs on it, so it is shown and hidden with it, draws them after everything solid. The realistic look has panes of its own (m3dreal.js).
  const PANE = new THREE.MeshBasicMaterial({ color: 0x9cc9ec, transparent: true, opacity: 0.16, depthWrite: false }), paneOf = {};
  const noGlass = s => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_COLOR_ALPHA\nif (color.a < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n#endif'); };
  function panes(k) { const { sh, pos, col } = B[k], p = []; for (let v = 0; v < sh.length; v++) if (sh[v] < 0) { p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); col[v * 4 + 3] = 0; } if (!p.length) return;
    const m = M[k].userData.pm; m.onBeforeCompile = noGlass; m.needsUpdate = true; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); const o = paneOf[k] = new THREE.Mesh(g, PANE); o.renderOrder = 6; o.frustumCulled = false; M[k].add(o); }

  /* ----- what is drawn of a mesh group (24 Dec, Ammar: "can we optimize the app to improve performance?") -----
     In the buffers every item keeps its own place (r.v0, r.vn, r.pv): painting, taps and the realistic look go by that and need not know about this part.
     What the graphics chip gets is an index over the same vertices, in another order, so that parts of it can be left out:
     - corners that two triangles of one flat face or round surface share are worked out once;
     - the solids are put in squares of 40 m and sorted by how large they look, so one record = the solids of about one size in one square;
     - cull() picks, before every picture, the records in the view, leaves out those smaller than a third of a pixel, and takes round shapes with fewer sides where that moves their outline by less than a third of a pixel.
     Neighbours in the index are drawn together, so the whole plant is still drawn with a few calls. See-through groups keep the order of the items (it shows where two of them overlap).
     New item kinds and solids need nothing for this. A group whose items change after build() must come through geoOf() again, as the equipment does. */
  const PLAIN = new Set(['sr', 'fg', 'at', 'ls']), CELL = 40;
  // for each vertex an earlier one of the same solid with the same place and shade, or itself; it is looked for among the 15 before it
  function same(b) { const P = b.pos, S = b.sh, I = new Uint32Array(b.n); for (const { a, z } of b.Q) for (let v = a, i = a * 3; v < z; v++, i += 3) { const x = P[i], y = P[i + 1], w = P[i + 2], s = S[v]; let f = v; for (let u = v - 1, j = i - 3, e = Math.max(a, v - 15); u >= e; u--, j -= 3) if (P[j] === x && P[j + 2] === w && P[j + 1] === y && S[u] === s) { f = I[u]; break; } I[v] = f; } return I; }
  // The index of a group is made after the first picture that shows the group (until then all of it is drawn), one group at a time, so a tab opens without waiting for it.
  let ordT = 0; const waits = k => M[k] && M[k].visible && B[k].Q && B[k].n;
  function orderSoon() { if (ordT) return; ordT = setTimeout(() => { ordT = 0; const k = on && GK.find(waits); if (!k) return; M[k].geometry.setIndex(new THREE.BufferAttribute(order(k), 1)); unshare(k); if (GK.some(waits)) orderSoon(); else inval(); }, 20); }
  function order(k) { const b = B[k], Q = b.Q, I = same(b), L = [b.L1, b.L2], R = b.R = [], z2 = v => { v &= 1023; v = (v | v << 8) & 0xff00ff; v = (v | v << 4) & 0xf0f0f0f; v = (v | v << 2) & 0x33333333; return (v | v << 1) & 0x55555555; };
    if (PLAIN.has(k)) { const q = Q.reduce((a, s) => { for (let j = 0; j < 3; j++) { a[j] = Math.min(a[j], s.b[j]); a[j + 3] = Math.max(a[j + 3], s.b[j + 3]); } return a; }, [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); if (b.n) R.push({ b: q, e: 1e9, i: [0], n: [b.n], r: [0], f: 0 }); b.V = b.gt ? Q.map(s => [s.a, s.a, s.z - s.a]) : [[0, 0, b.n]]; b.Q = b.L1 = b.L2 = null; return I; }
    // group = 0 to 4: flat solids, from large to small; 5 to 8: round ones, from large to small; of each, first what is wholly under the ground (the realistic look leaves it out, see dry in cull); vis: seen through a grating, so never left out
    const key = Float64Array.from(Q, (s, i) => { const f = s.m1 > s.l1, g = f ? 5 + (s.r2 > 0.4 ? 0 : s.r2 > 0.1 ? 1 : s.r2 > 0.03 ? 2 : 3) : s.e >= 0.8 ? 0 : s.e >= 0.4 ? 1 : s.e >= 0.2 ? 2 : s.e >= 0.1 ? 3 : 4, x = Math.floor((s.b[0] + s.b[3]) / 2 / CELL) + 512, y = Math.floor((s.b[2] + s.b[5]) / 2 / CELL) + 512; return ((g * 2 + (s.b[4] < -0.3 && !s.vis ? 0 : 1)) * 1048576 + (z2(x) | z2(y) << 1)) * 262144 + i; }).sort();
    const S = []; let last = -1; for (const v of key) { const s = Q[v % 262144], c = Math.floor(v / 262144), g = Math.floor(c / 2097152); let q = R[R.length - 1]; if (c !== last) { R.push(q = { b: s.b.slice(), e: 0, i: [], n: [], r: [0, 0, 0], f: g > 4 ? 2 : 0, s: [] }); last = c; } else for (let j = 0; j < 3; j++) { q.b[j] = Math.min(q.b[j], s.b[j]); q.b[j + 3] = Math.max(q.b[j + 3], s.b[j + 3]); } q.e = Math.max(q.e, s.e); q.r[1] = Math.max(q.r[1], s.r1); q.r[2] = Math.max(q.r[2], s.r2); if (s.vis) q.vis = 1; q.s.push(s); }
    const out = new Uint32Array(b.n + b.L1.length + b.L2.length), V = b.V = []; let o = 0;   // V: where the vertices of each solid stand in the index [place, first vertex, how many]
     for (let l = 0; l < 3; l++) for (const q of R) { if (l > q.f) continue; q.i[l] = o; for (const s of q.s) if (!l) { V.push([o, s.a, s.z - s.a]); for (let v = s.a; v < s.z; v++) out[o++] = I[v]; } else { const F = L[l - 1]; for (let v = l > 1 ? s.l2 : s.l1, e = l > 1 ? s.m2 : s.m1; v < e; v++) out[o++] = I[F[v]]; } q.n[l] = o - q.i[l]; }
    for (const q of R) delete q.s; b.Q = b.L1 = b.L2 = null; return out; }
  // cam: the camera of the picture, px: pixels per metre 1 m in front of it (or, for the shadow picture seen from the sun, pixels per metre)
  const cuM = new THREE.Matrix4(), cuF = new THREE.Frustum();
  function cull(cm, px) { cuF.setFromProjectionMatrix(cuM.multiplyMatrices(cm.projectionMatrix, cm.matrixWorldInverse)); const F = cuF.planes.map(p => [p.normal.x, p.normal.y, p.normal.z, p.constant]), c = cm.position, ortho = !!cm.isOrthographicCamera, dry = real() && RL.solid && camera.position.y > 0.5;   // dry: realistic look above the ground, which hides what is under it (but not where it is open, see dug)
    for (const k of GK) { const m = M[k]; if (!m || !m.visible || !B[k].n) continue; const g = m.geometry, R = B[k].R, W3 = [[], [], []]; if (!R) { orderSoon(); continue; } let g0 = [false, false, false], end = [-1, -1, -1];
      // W3: for each of the three shapes the runs [from, to] in the index; a short stretch out of the view between two runs is drawn with them, but never one that is drawn in another shape
      for (const q of R) { const b = q.b; let see = true; for (const f of F) if (f[0] * (f[0] > 0 ? b[3] : b[0]) + f[1] * (f[1] > 0 ? b[4] : b[1]) + f[2] * (f[2] > 0 ? b[5] : b[2]) + f[3] < 0) { see = false; break; }
        const d = ortho ? 1 : Math.max(0.05, Math.hypot(Math.max(b[0] - c.x, 0, c.x - b[3]), Math.max(b[1] - c.y, 0, c.y - b[4]), Math.max(b[2] - c.z, 0, c.z - b[5]))), s = px / d; if (see && (q.e * s < 0.35 || (dry && b[4] < -0.3 && !q.vis && !dug(q)))) see = false; if (!see) continue;
        let l = 0; while (l < q.f && q.r[l + 1] * s < 0.1) l++; if (q.f) for (let j = 0; j < 3; j++) if (j !== l) g0[j] = true;
        const w = W3[l], a = q.i[l], z = a + q.n[l]; if (w.length && a - end[l] <= 3000 && !g0[l]) w[w.length - 1][1] = z; else w.push([a, z]); end[l] = z; g0[l] = false; }
      const runs = []; for (const w of W3) for (const v of w) { const u = runs[runs.length - 1]; if (u && u[1] === v[0]) u[1] = v[1]; else runs.push(v); }
      const C = m.userData.runs || (m.userData.runs = []); g.setDrawRange(runs.length ? runs[0][0] : 0, runs.length ? runs[0][1] - runs[0][0] : 0);
      while (C.length < runs.length - 1) { const o = new THREE.Mesh(new THREE.BufferGeometry(), m.material); o.frustumCulled = o.matrixAutoUpdate = false; C.push(o); m.add(o); }
      C.forEach((o, i) => { const v = runs[i + 1]; o.visible = !!v; if (!v) return; const q = o.geometry; if (q.index !== g.index) q.setIndex(g.index); for (const n in g.attributes) if (q.attributes[n] !== g.attributes[n]) q.setAttribute(n, g.attributes[n]); q.boundingSphere = g.boundingSphere; q.setDrawRange(v[0], v[1] - v[0]); o.material = m.material; o.renderOrder = m.renderOrder; }); } }
  // is the flat ground left out somewhere over the box of a record (or within 4 m of it): over an open pit, or in the band of the perimeter (looked up once, every 2 m). Any new opening in the ground must be added here.
  function dug(q) { const b = q.b; if (PITS.some(p => { const X = p.map(v => v[0]), Z = p.map(v => v[1]); return Math.min(...X) < b[3] + 4 && Math.max(...X) > b[0] - 4 && Math.min(...Z) < b[5] + 4 && Math.max(...Z) > b[2] - 4; })) return true; if (!RD.v) return false;
    if (q.o == null) { q.o = false; for (let x = b[0]; !q.o && x < b[3] + 2; x += 2) for (let z = b[2]; z < b[5] + 2; z += 2) if (inBand(Math.min(x, b[3]), Math.min(z, b[5]))) { q.o = true; break; } } return q.o; }
  const pxAt = () => vh * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  // the realistic look has two more values at every vertex: a corner that is shared by triangles with different ones gets its own again
  function unshare(k) { const g = M[k].geometry, x = g.index; if (!x || !g.attributes.rn) return 0; const a = x.array, t = ['rn', 'rc'].map(n => new Uint32Array(g.attributes[n].array.buffer)); let n = 0; for (const [o, v0, m] of B[k].V) for (let i = 0; i < m; i++) { const v = v0 + i, u = a[o + i]; if (u !== v && (t[0][u] !== t[0][v] || t[1][u] !== t[1][v])) { a[o + i] = v; n++; } } if (n) x.needsUpdate = true; return n; }

  // Equipment is in a file of its own (eq.enc: a list of EQP items), loaded the first time the All tab is shown, so the plan does not wait for it.
  // The Early Works (camp, boundary fence, gates, watch towers, air lock buildings; Ammar 24 Dec: "start adding EW items to the model, keep them out of scope and out of reporting") are the same kind of items
  // in a second file (ew.enc) and a mesh group of their own (ew), which is left out of the picture when the camera looks elsewhere. They come after the equipment, and are only on the All tab too.
  // it.as = [id, dE, dN, dZ]: the same shape as that item, moved (the five GTG trains are alike). it.gr: its upper faces are ground that one walks on.
  const infP = {};
  function infLoad(k) { return infP[k] || (infP[k] = A.loadEnc(k).then(t => { const L = JSON.parse(t), ID = new Map(L.map(i => [i.id, i])); for (const i of L) { if (k === 'ew') i.ew = 1; if (i.as) { const o = ID.get(i.as[0]); i.sol = o && o.sol ? o.sol.map(s => shifted(s, i.as.slice(1))) : []; if (o && o.bar) i.bar = { ...o.bar, o: o.bar.o.map((v, k) => v + i.as[k + 1]) }; } } for (const i of L) if (i.sol && i.sol.some(s => s.q)) i.sol = i.sol.flatMap(copies);
      const ks = k === 'ew' ? ['ew', 'et'] : [k]; A.addInf(L); for (const j of ks) B[j] = new Buf(true); for (const it of L) { try { const v = levels(it); if (v) record(it, v); } catch (e) { console.warn('3D ' + k, it.id, e); } }
      for (const j of ks) { const g = geoOf(j); M[j].geometry.dispose(); M[j].geometry = g; if (k === 'ew') M[j].frustumCulled = true; for (const r of REC.values()) if (r.k === j) paintRec(r); if (RL) RL.renew(j); } if (L.some(i => i.gr)) standG = null; graLoad(L, M[k].geometry, k); fenLoad(L); buildBars(L); grtLoad(); newAdd(k, L); tab(); })
    .catch(e => { console.warn('information items', k, e); setTimeout(() => { infP[k] = null; }, 60000); })); }
  // The perimeter of the GRA (ditch, berm, T walls; Ammar 24 Dec) comes in the same file; gra.js draws the T wall units and the lines of ditch and berm.
  // The T walls round the company camp (Ammar 24 Dec) come with the Early Works and are a second drawing of the same kind (GRW): walls only, no ditch and no ground of its own.
  let GRA = null, GRW = null;
  // the "NEW" markers (newmark.js, Ammar 25 Dec: "when a new model is added, place a marker indicating that this is new, and when zoomed in, the marker go away"): every data file hands its items over once their shapes are made
  let NEW = null, newP = null; function newAdd(k, L) { newP = newP || import('./newmark.js' + new URL(import.meta.url).search).then(m => NEW = m.create({ g: $('m3n'), files: [...INF, 'dis'], loadEnc: A.loadEnc, REC, M, wk, camera, proj, view: () => [vw, vh], hidden: () => txH === 2, inval, E0, N0 })); newP.then(n => n.add(k, L)).catch(e => console.warn('new markers', e)); }
  function graLoad(L, g, k) { const S = L.filter(i => i.tw || i.site), H = L.filter(i => i.tw || i.site || i.tap); if (!H.length) return;   // tap: only a body for taps, its surfaces are in roads.enc (roads of the air locks) or drawn by fence.js
    const p = B[k].pos.slice(); let any = false; for (const it of H) { const r = REC.get(it); if (r) r.P.forEach((s, i) => { if (!s.pk) return; any = true; const a = (i ? r.pv[i - 1] : r.v0) * 3; for (let j = a; j < r.pv[i] * 3; j += 3) { p[j] = p[a]; p[j + 1] = p[a + 1]; p[j + 2] = p[a + 2]; } }); } if (any) g.setAttribute('position', new THREE.BufferAttribute(p, 3));   // bodies with pk stay in the pos of the group for the taps, and are shrunk to nothing in the drawn copy
    if (S.length) import('./gra.js' + new URL(import.meta.url).search).then(m => { const q = m.create({ THREE, scene, camera, E0, N0, FGL, shade: faceShade, colour: () => colour({ inf: 1 }), gridOf, levelAt, LVL }); q.load(S); if (k === 'ew') GRW = q; else GRA = q; if (real()) q.look(RL); if (q === GRA && ctx.rfill) q.split(ctx.roads, overDip); tab(); }).catch(e => console.warn('perimeter', e)); }
  // The fence round the plant and the AGUP fence (Ammar 24 Dec: "add the external fence and Agup fence") come with the Early Works; fence.js draws the mesh and hands posts and struts over as bars.
  // The gratings (Ammar 25 Dec: "model all gratings"): solids with the key gt, drawn by grate.js. GL: those of the records made since the last call
  let GRT = null, GL = []; const inG = new Set();
  function grtLoad() { if (!GL.length) return; const L = GL; GL = []; const go = () => { GRT.add(L); inval(); }; if (GRT) return go(); grtLoad.p = (grtLoad.p || import('./grate.js' + new URL(import.meta.url).search).then(m => { GRT = m.create({ THREE, scene, W, tris, colour, visible: k => !!M[k] && M[k].visible }); if (real()) GRT.look(RL); })).then(go).catch(e => console.warn('gratings', e)); }
  let FEN = null;
  function fenLoad(L) { const F = L.filter(i => i.fnc); if (F.length) import('./fence.js' + new URL(import.meta.url).search).then(m => { const q = m.create({ THREE, scene, W, bars: addBars, colour: () => colour({ inf: 1 }) }); q.load(F); FEN = q; if (real()) q.look(RL); tab(); }).catch(e => console.warn('fences', e)); }
  // a solid of it.sol moved by d = [dE, dN, dZ]
  function shifted(s, d) { const [x, y, z = 0] = d, p = v => [v[0] + x, v[1] + y, ...(v.length > 2 ? [v[2] + z] : []), ...v.slice(3)], o = { ...s }; if (s.r) o.r = s.r.map(r => r.map(p)); if (Array.isArray(s.z)) o.z = s.z.map(v => v + z); if (s.h) o.h = s.h.map(v => [v[0] + x, v[1] + y, v[2] + z, v[3] + z]); if (s.t) o.t = s.t.map(p); if (s.v) o.v = s.v.map(p); if (s.o) o.o = p(s.o); if (s.q) o.q = p(s.q.slice(0, 2)).concat(s.q.slice(2)); return o; }
  // q = [E, N, n, a, dz] on a solid: n copies in all, each turned by a degrees clockwise (seen from above) about the point E, N and raised by dz from the one before: anchor chairs, roof rafters, stair treads, ladder rungs
  function copies(s) { if (!s.q) return [s]; const [e, n, c, a = 0, dz = 0] = s.q, L = []; for (let i = 0; i < c; i++) { const t = a * i * Math.PI / 180, C = Math.cos(t), S = Math.sin(t), p = v => { const x = v[0] - e, y = v[1] - n; return [e + x * C + y * S, n - x * S + y * C, ...v.slice(2)]; }, z = v => { const w = p(v); w[2] += dz * i; return w; }, o = { ...s }; delete o.q;
      if (s.r) o.r = s.r.map(r => r.map(p)); if (Array.isArray(s.z)) o.z = s.z.map(v => v + dz * i); if (s.h) o.h = s.h.map(v => { const w = z(v); w[3] += dz * i; return w; }); if (s.t) o.t = s.t.map(z); if (s.v) o.v = s.v.map(z);
      if (s.o) { o.o = z(s.o); const m = o.m = s.m.slice(); for (let j = 0; j < m.length; j += 3) { const x = m[j], y = m[j + 1]; m[j] = x * C + y * S; m[j + 1] = y * C - x * S; } } L.push(o); } return L; }

  function build() { TJ = null;
    for (const k of GK) B[k] = new Buf(true); linkPeds();
    const structs = []; for (const it of A.items) { if (it.ty === 'PIPE' || it.arc) continue; if (it.stl && it.fr) { try { recordFr(it); } catch (e) { console.warn('3D steel', it.id, e); } continue; } let L = null; try { L = levels(it); } catch (e) { console.warn('3D levels', it.id, e); } if (!L) continue; record(it, layers(it, L)); if ((it.ty === 'MH' || it.ty === 'CB' || it.ty === 'VAP') && it.g.length) structs.push({ it, b: box(it.g.flatMap(g => g.p)) }); }
    for (const it of A.items) if (it.ty === 'PIPE') { let L = null; try { L = pipeLevels(it, structs); } catch (e) { console.warn('3D pipe', it.id, e); } if (L) record(it, L); }
    for (const it of A.items) if (it.arc) { let L = null; try { L = levels(it); } catch (e) { console.warn('3D arch', it.id, e); } if (L) record(it, L); }
    for (const k of GK) { const g = geoOf(k);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true })); m.renderOrder = 1; m.frustumCulled = false; m.userData.pm = m.material; M[k] = m; scene.add(m);
      // faces that lie in one plane (a column flush with a wall, a concrete wall against blockwork) used to flicker into each other in a comb pattern up close:
      // the structure is drawn a hair in front: columns and beams first, then the grey plan columns (set at the start), then concrete walls, then the rest
      const po = { sc: 3, sw: 1, ls: 1 }[k]; if (po) { m.material.polygonOffset = true; m.material.polygonOffsetFactor = -po; m.material.polygonOffsetUnits = -po * 2; } panes(k); }
    buildFr(); for (const r of REC.values()) paintRec(r); grtLoad();
    /* Unit 01 walls and columns, lowest 1.2 m only, as a see-through ghost on the Underground tab, so pipes can be compared with the building above them.
       (Ammar 23 Dec asked first for ghost foundations, then: "I didnt really like it, lets try adding a 1.2meter portion of the walls and the columns instead".)
       Built from the plan shapes of the blockwork walls, concrete walls and columns, from the building's floor level up 1.2 m. It is not in REC, so taps, hover and box selection pass through it, and it never writes depth, so pipes inside or behind it stay visible. */
    { const gb = new Buf(); for (const it of A.items) { if (!/^(OSA|Unit 01)$/.test(it.part || '') || !it.g || !it.g.length || !((it.ty === 'COL' && !it.fg) || (it.ty === 'AWL' && !it.fn) || (it.ty === 'BM' && it.rw))) continue; const L = bld(it), f = L && L.ffl != null ? +L.ffl : FGL + 0.3; for (const q of it.g) if (q.k === 'p' && q.p.length >= 3) { try { prism(gb, [q.p], f, f + 1.2); } catch (e) { } } }
      const g = new THREE.BufferGeometry(), n = gb.p.length / 3, gc = new Float32Array(n * 3), gs = gb.s; for (let v = 0; v < n; v++) { const q = Math.min(1, Math.abs(gs[v]) || 1); gc[v * 3] = gc[v * 3 + 1] = gc[v * 3 + 2] = q; }
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gb.p), 3)); g.setAttribute('color', new THREE.BufferAttribute(gc, 3));
      ghost = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })); ghost.renderOrder = 4; ghost.frustumCulled = false; ghost.visible = false; scene.add(ghost); }
  }
  let ghost = null;
  const tc = new THREE.Color();
  function colour(it) { if (it.inf) return tc.set(dark() ? '#7d848e' : '#a3a9b2'); /* shown for information only: always grey */ if (it.hold) return tc.set('#8a9099'); return hue(A.prog(it.s)); }
  function hue(p) { return tc.setHSL(Math.round(p * 230) / 360, (p > .35 && p < .65 ? 70 : 80) / 100, (p > .3 && p < .6 ? 40 : 48) / 100, THREE.SRGBColorSpace); }
  function paintRec(r) { if (GRT && inG.has(r.it)) GRT.paint(r.it); if (r.it.ty === 'ARM') lidV++; if (r.fr) return; /* steel frames: one colour for all, see frTheme() */ let v = r.v0; const it = r.it;
    if (it.ly && !it.inf && !it.hold) r.P.forEach((s, i) => { if (!s.ly) return; const a = i ? r.pv[i - 1] : r.v0, p = A.stage(it, LYN[s.ly]); if (p == null) return; if (a > v) paintSpan(r, v, a, colour(it)); paintSpan(r, a, r.pv[i], hue(p)); v = r.pv[i]; });   // blinding and structural fill: the state of their own stage
    if (r.v0 + r.vn > v) paintSpan(r, v, r.v0 + r.vn, colour(it));
    const at = M[r.k].geometry.attributes.color; at.addUpdateRange(r.v0 * 4, r.vn * 4); /* only this item's part goes to the graphics chip again */ at.needsUpdate = true; }
  function paintSpan(r, v0, e, c) { const b = B[r.k], op = !!r.it.op, fk = r.it.ty === 'ARM' ? 0.55 : !op && (r.it.ty === 'ADR' || r.it.ty === 'AWN') ? 1.25 : 1, cr = Math.min(1, c.r * fk + (fk > 1 ? 0.12 : 0)), cg = Math.min(1, c.g * fk + (fk > 1 ? 0.12 : 0)), cb = Math.min(1, c.b * fk + (fk > 1 ? 0.12 : 0)), col = b.col, sh = b.sh, put = (i, x, y, z) => { col[i] = x >= 1 ? 65535 : x * 65535 + 0.5; col[i + 1] = y >= 1 ? 65535 : y * 65535 + 0.5; col[i + 2] = z >= 1 ? 65535 : z * 65535 + 0.5; };
    for (let v = v0; v < e; v++) { const s = sh[v]; if (s < 0) continue; /* glass: see panes() */
      if (s >= 10) { /* door leaf or shutter: half the item colour, half the material (1 steel grey, 2 timber) */ const tm = s >= 20, q = s - (tm ? 20 : 10), tr = tm ? 0.74 : 0.8, tg = tm ? 0.54 : 0.82, tb = tm ? 0.34 : 0.85; put(v * 4, q * (cr + tr) / 2, q * (cg + tg) / 2, q * (cb + tb) / 2); } else put(v * 4, cr * s, cg * s, cb * s); } }

  /* ----- the false ceilings from above (Ammar 25 Dec: "when going above the false ceiling, show the false ceiling below") -----
     In the mesh group of the rooms a false ceiling is an underside only, so that it never hides a room in the normal view from above. A walker who has gone up through it, into the space
     between the ceiling and the roof, sees its upper side: tiles and the bars of their grid, one small mesh per building, made the first time and shown only while the walker is up there.
     x of LID: ol outlines of the building, lo upper side of its lowest ceiling, top underside of its roof slab, roof items of its roofs, R its rooms with a ceiling, O its other rooms, m the mesh of the tiles with the grid hanging on it, v the state of the room colours it was painted with (lidV). */
  let LID = null, lidX = null, lidUp = false, lidV = 1; const lidM = new THREE.MeshBasicMaterial({ vertexColors: true });
  function lidList() { LID = []; for (const [b, H] of bH) { const x = { b, ol: (b.ol || b.w || []).map(clean).filter(r => r.length >= 3), lo: 1e9, top: H.top - FGL, roof: [], R: [], O: [], m: null };
      for (const r of REC.values()) { const it = r.it; if (it.bn !== b.name) continue; if (it.ty === 'SLB' || it.ty === 'ARF') x.roof.push(r); else if (it.ty === 'ARM' || (it.ty === 'AXT' && it.ca)) { const U = r.P.filter(s => s.under); if (!U.length) { x.O.push(...r.P.filter(s => s.rings).slice(0, 1).map(s => s.rings[0])); continue; }
          const S = U.filter(s => s.f > 1).map(s => ({ r: s.rings[0], y: s.z1 - FGL })); x.R.push({ it, U, S }); for (const s of S) x.lo = Math.min(x.lo, s.y); } } if (x.R.length) LID.push(x); } }
  function lidMake(x) { const bufs = [new Buf(), new Buf()]; for (const q of x.R) { q.v = bufs.map(b => [b.n]); for (const s of q.U) { if (s.f > 1) prism(bufs[0], s.rings, s.z0, s.z1, { cap: 1 }); else prism(bufs[1], s.rings, s.z0 + 0.01, s.z0 + 0.05); } q.v.forEach((v, i) => v.push(bufs[i].n)); }   // the bars of the grid stand 25 mm out of the tiles
    const mesh = b => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.p), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.n * 3), 3)); const m = new THREE.Mesh(g, lidM); m.renderOrder = 1; m.userData.s = new Float32Array(b.s); return m; };
    x.m = mesh(bufs[0]); x.m.add(mesh(bufs[1])); scene.add(x.m); }
  // progress look: the colour of the room, as its floor has it, the grid darker
  function lidPaint(x) { for (const q of x.R) { const c = colour(q.it), k = [c.r * 0.6, c.g * 0.6, c.b * 0.6]; [x.m, x.m.children[0]].forEach((m, i) => { const a = m.geometry.attributes.color.array, s = m.userData.s, f = i ? 0.6 : 1; for (let v = q.v[i][0]; v < q.v[i][1]; v++) for (let j = 0; j < 3; j++) a[v * 3 + j] = k[j] * s[v] * f; }); }
    for (const m of [x.m, x.m.children[0]]) m.geometry.attributes.color.needsUpdate = true; }
  const upV = new THREE.Vector3(0, 1, 0);
  function lidRoof(x, p) { return p.y < x.top || x.roof.some(r => { const b = r.bb; if (b[4] < p.y || p.x < b[0] || p.x > b[3] || p.z < b[2] || p.z > b[5]) return false; const P = B[r.k].pos; for (let i = r.v0 * 3, e = (r.v0 + r.vn) * 3; i < e; i += 9) if (hitTri(p, upV, P, i) > 0) return true; return false; }); }   // still inside: below the roof slab, or a higher roof is overhead
  function lidTick() { let now = null; if (wk.on && M.ap.visible) { if (!LID) lidList(); const p = camera.position, e = p.x + E0, n = N0 - p.z; now = LID.find(x => p.y > x.lo && x.ol.some(r => inPoly(e, n, r)) && lidRoof(x, p)) || null;
      if (now) { if (now.R.some(q => q.S.some(s => p.y > s.y && inPoly(e, n, s.r)))) lidUp = true; else if (now.O.some(r => inPoly(e, n, r))) lidUp = false; } }   // in a wall between two rooms it stays as it was
    if (now !== lidX) { if (lidX) lidX.m.visible = false; if (now) { if (!now.m) lidMake(now); now.m.visible = true; } lidX = now; } if (!now) { lidUp = false; return; }
    const L = [now.m, now.m.children[0]]; if (real()) L.forEach((m, i) => { if (!m.geometry.attributes.rn) RL.dress(m.geometry, 'PAINT', i ? '#aeb1b0' : '#d3d0c7'); m.material = RL.mat; }); else { for (const m of L) m.material = lidM; if (now.v !== lidV) { lidPaint(now); now.v = lidV; } } }
  // the ceiling a view ray meets from above: [distance, room]
  function lidHit(o, d, ok) { if (d.y >= 0) return null; let h = null; for (const q of lidX.R) for (const s of q.S) { const t = (s.y - o.y) / d.y; if (t > 0 && (!h || t < h[0]) && inPoly(o.x + d.x * t + E0, N0 - o.z - d.z * t, s.r) && ok(q.it)) h = [t, q.it]; } return h; }

  /* ----- context: roads, unit areas, buildings, GTG foundations, architecture plans ----- */
  const ctx = {};
  function lineSeg(arr, color, op) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(arr), 3)); const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: op < 1, opacity: op, depthWrite: false })); m.frustumCulled = false; return m; }
  function meshOf(buf, color, op, o) { const g = new THREE.BufferGeometry(), pos = new Float32Array(buf.p), sh = buf.s, col = new Float32Array(pos.length); for (let i = 0; i < sh.length; i++) { col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = sh[i]; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, color, transparent: op < 1, opacity: op, depthWrite: op >= 1, side: op < 1 ? THREE.DoubleSide : THREE.FrontSide, ...o })); m.frustumCulled = false; return m; }
  function flat(buf, ring, z) { const r = ccw(clean(ring), true); if (r.length < 3) return; const T = tris([r]); for (const [i, j, k] of T.f) buf.tri(W(T.v[i][0], T.v[i][1], z), W(T.v[j][0], T.v[j][1], z), W(T.v[k][0], T.v[k][1], z), 0, 1, 0); }
  const names = [];                 // watermark names shown over the view: {t, s, p:[x,y,z], w (metres across), cls, show()}
  const bH = new Map();             // building -> {ffl, top}
  const BLV = new Map();            // kept answers of bldLevels: they only change when another roof slab gets its levels (record)
  function bldLevels(b) { let v = BLV.get(b.name); if (!v) BLV.set(b.name, v = bldLv(b)); return { ...v }; }
  function bldLv(b) { const t = LB[b.name] || {}, ffl = t.ffl != null ? t.ffl : 100.3; let top = t.wt != null ? t.wt : null; if (top == null) { let roof = t.roof; if (roof == null) for (const it of A.items) if (it.ty === 'SLB' && !it.dck && it.bn === b.name) { const L = LVL.get(it); if (L && (roof == null || L.z0 < roof)) roof = L.z0; /* the lowest slab: a higher slab over one block (Admin HVAC stack room) must not lift every wall */ } top = roof != null ? roof : ffl + 4; } return { ffl, top, etop: t.wte != null ? Math.min(t.wte, top) : top, wsrc: t.wsrc || '' }; }
  // a standing quad over the plan line p-q, from level z0 to z1
  function quadV(buf, p, q, z0, z1) { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.05) return; const nx = (q[1] - p[1]) / l, nz = (q[0] - p[0]) / l, a = W(p[0], p[1], z0), c = W(q[0], q[1], z0), e = W(q[0], q[1], z1), f = W(p[0], p[1], z1); buf.tri(a, c, e, nx, 0, nz); buf.tri(a, e, f, nx, 0, nz); }
  // window openings of a plan: the parallel lines (or the frame rectangle) of one window joined into one rectangle {r:[e0,n0,e1,n1], h: runs east-west}; lines off the plant axes come back as {p,q}
  function winRects(n) { const S = [], out = [];
    for (const pl of n) { const cl = pl.length >= 4 && Math.hypot(pl[0][0] - pl[pl.length - 1][0], pl[0][1] - pl[pl.length - 1][1]) < 0.01; if (cl) { const q = box(pl); S.push({ q, h: q[2] - q[0] >= q[3] - q[1] }); continue; }
      for (let i = 1; i < pl.length; i++) { const p = pl[i - 1], q = pl[i], dx = Math.abs(q[0] - p[0]), dy = Math.abs(q[1] - p[1]); if (Math.max(dx, dy) < 0.25) continue; if (dy < 0.03 || dx < 0.03) S.push({ q: [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])], h: dy < 0.03 }); else out.push({ p, q }); } }
    const par = S.map((_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const a = S[i], b = S[j]; if (a.h !== b.h) continue; const k = a.h ? 0 : 1, c = 1 - k, ov = Math.min(a.q[k + 2], b.q[k + 2]) - Math.max(a.q[k], b.q[k]), gap = Math.max(a.q[c], b.q[c]) - Math.min(a.q[c + 2], b.q[c + 2]); if (ov > 0.5 * Math.min(a.q[k + 2] - a.q[k], b.q[k + 2] - b.q[k]) && gap < 0.45) par[find(i)] = find(j); }
    const G = new Map(); S.forEach((x, i) => { const r = find(i), g = G.get(r); if (!g) G.set(r, { r: x.q.slice(), h: x.h }); else { g.r[0] = Math.min(g.r[0], x.q[0]); g.r[1] = Math.min(g.r[1], x.q[1]); g.r[2] = Math.max(g.r[2], x.q[2]); g.r[3] = Math.max(g.r[3], x.q[3]); } });
    for (const g of G.values()) { const c = g.h ? 1 : 0; if (g.r[c + 2] - g.r[c] < 0.12) { const m = (g.r[c] + g.r[c + 2]) / 2; g.r[c] = m - 0.1; g.r[c + 2] = m + 0.1; } out.push(g); } return out; }
  function buildCtx() {
    // roads and site lines (the grey background of the map), drawn on the ground
    buildCtxRoads();
    // unit areas: tinted ground. Their edges: buildBorders()
    const ub = new THREE.Group(); (D.units || []).forEach((u, i) => { const [e0, n0, e1, n1] = u.r, hue = (i * 67 + 205) % 360, col = new THREE.Color().setHSL(hue / 360, 0.65, 0.5, THREE.SRGBColorSpace);
      const g = new THREE.PlaneGeometry(e1 - e0, n1 - n0); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.06, depthWrite: false })); m.position.set((e0 + e1) / 2 - E0, -0.06, -((n0 + n1) / 2 - N0)); m.renderOrder = 0; ub.add(m);
      names.push({ t: 'UNIT ' + u.n, s: u.name, p: W((e0 + e1) / 2, (n0 + n1) / 2, FGL), w: Math.min(e1 - e0, n1 - n0), hue, cls: 'un' }); }); ctx.units = ub; scene.add(ub); buildBorders();
    // areas outside the plant units (Ammar 24 Dec: "add the title of other zones outside the GPP"): D.zones = name as printed (t), second text (s), limits (r), more rectangles of the same area (x), k 1 = road, of = part of the area with that name. Names only, on every tab like those of the units
    for (const z of D.zones || []) { const [e0, n0, e1, n1] = z.r, o = { t: z.t, l2: twoLines(z.t), s: z.s || [], p: W((e0 + e1) / 2, (n0 + n1) / 2, FGL), b4: [W(e0, n0, FGL), W(e1, n0, FGL), W(e1, n1, FGL), W(e0, n1, FGL)], w: Math.min(e1 - e0, n1 - n0), W: Math.max(e1 - e0, n1 - n0), road: !!z.k, cls: 'zn' }; if (z.of && (o.big = names.find(n => n.cls === 'zn' && n.t === z.of))) o.big.parts = true; names.push(o); }
    // buildings: a block in the Underground tab; a faint footprint with the name in the building tabs; the ground-floor plan standing up in the Architecture tab
    const blk = new Buf(), foot = new Buf(), edge = [], wall = new Buf(), wsl = new Buf(), colm = new Buf(), glass = new Buf(), leaf = new Buf(), ol = [], dl = [];
    // columns of the ground-floor plan: the concrete ones with the clean outline of their structural items (the plan hatches some of them like walls), steel sections as traced
    const colO = {}; for (const it of D.items || []) if (it.ty === 'COL' && !it.inf && it.bn && !(it.z && +it.z[0] > 101)) for (const g of it.g || []) if (g.p && g.p.length > 2) (colO[it.bn] = colO[it.bn] || []).push({ p: g.p, q: box(g.p) });
    const planCols = b => { const C = colO[b.name] || []; return [...C.map(c => [c.p]), ...nest(b.c || []).filter(rr => { const q = box(rr[0]), x = (q[0] + q[2]) / 2, y = (q[1] + q[3]) / 2; return !C.some(o => x > o.q[0] && x < o.q[2] && y > o.q[1] && y < o.q[3]); })]; };
    for (const b of D.arch || []) { const rings = (b.ol || b.w || []).map(clean).filter(r => r.length >= 3); if (!rings.length) continue; const H = bldLevels(b); bH.set(b, H);
      for (const r of rings) { prism(blk, [r], FGL, H.top + 0.2); flat(foot, r, FGL + 0.01); for (let i = 0; i < r.length; i++) { const q = r[(i + 1) % r.length]; edge.push(...W(r[i][0], r[i][1], FGL + 0.02), ...W(q[0], q[1], FGL + 0.02)); } }
      const q = box(rings.flat()); names.push({ t: b.name, l2: twoLines(b.name), p: W((q[0] + q[2]) / 2, (q[1] + q[3]) / 2, FGL), b4: [W(q[0], q[1], FGL), W(q[2], q[1], FGL), W(q[2], q[3], FGL), W(q[0], q[3], FGL)], w: Math.min(q[2] - q[0], q[3] - q[1]), W: Math.max(q[2] - q[0], q[3] - q[1]), cls: 'bn' });
      for (const rr of nest(b.w || [])) prism(wall, rr, H.ffl, H.top); for (const rr of planCols(b)) prism(colm, rr, H.ffl, H.top);
      const fl = H.ffl + 0.02 - FGL, seg = (arr, pl, y) => { for (let i = 1; i < pl.length; i++) arr.push(pl[i - 1][0] - E0, y, -(pl[i - 1][1] - N0), pl[i][0] - E0, y, -(pl[i][1] - N0)); };
      for (const pl of b.o || []) seg(ol, pl, fl); for (const pl of b.d || []) seg(dl, pl, fl);
      // windows: the opening gets a sill wall below and a lintel wall above, with glass between; door leaves stand open
      const sill = Math.min(H.ffl + 0.9, H.top - 0.4), head = Math.min(H.ffl + 2.1, H.top - 0.1);
      for (const w of winRects(b.n || [])) { if (w.r) { const [a0, b0, a1, b1] = w.r, r = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]; prism(wall, [r], H.ffl, sill); prism(wall, [r], head, H.top); prism(wsl, [r], H.ffl, sill); prism(wsl, [r], head, H.top); if (w.h) quadV(glass, [a0, (b0 + b1) / 2], [a1, (b0 + b1) / 2], sill, head); else quadV(glass, [(a0 + a1) / 2, b0], [(a0 + a1) / 2, b1], sill, head); } else quadV(glass, w.p, w.q, sill, head); }
      for (const pl of b.d || []) if (pl.length === 2) { const l = Math.hypot(pl[1][0] - pl[0][0], pl[1][1] - pl[0][1]); if (l > 0.55 && l < 1.25) quadV(leaf, pl[0], pl[1], H.ffl, Math.min(H.ffl + 2.1, H.top)); } }
    ctx.blk = meshOf(blk, 0xffffff, 0.42); ctx.blk.renderOrder = 4; ctx.foot = meshOf(foot, 0xffffff, 0.16); ctx.edge = lineSeg(edge, 0x808080, 0.6); ctx.wall = meshOf(wall, 0xffffff, 1, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }); ctx.wsl = meshOf(wsl, 0xffffff, 1, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }); ctx.colm = meshOf(colm, 0xffffff, 1, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }); ctx.glass = meshOf(glass, 0x60a5fa, 0.45); ctx.glass.renderOrder = 6; ctx.leaf = meshOf(leaf, 0xfbbf24, 0.6); ctx.leaf.renderOrder = 6; ctx.ol = lineSeg(ol, 0x808080, 0.9); ctx.dl = lineSeg(dl, 0xfbbf24, 1);
    // roof parapets (Structural items) as a grey context of the Roof & external sub-tab, so a roof without external finish on one side (Fire Station, garage side) is not open there
    const par = new Buf(); for (const it of D.items || []) if (it.ty === 'PAR' && !it.inf) { const z = it.z ? it.z[0] : elOf(it.info); if (z == null || it.z && Math.abs(z - roofOf(it.bn)) > 0.01) continue; for (const g of it.g || []) if (g.p && g.p.length > 2) prism(par, [clean(g.p)], z, it.z ? it.z[1] : z + (+(LB[it.bn] || {}).par || 1)); } // one with its own levels only when it stands on the roof slab (Canteen canopy edge), not on concrete walls that this sub-tab does not show
    ctx.par = meshOf(par, 0xffffff, 1, { polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 });
    // GTG foundation outlines (context in the Underground tab)
    const gt = new Buf(), ge = []; for (const g of D.gtg || []) { const r = clean(g.p); if (r.length < 3) continue; if (g.k !== 'pit') flat(gt, r, FGL + (g.k === 'ped' ? 0.03 : 0.01)); for (let i = 0; i < r.length; i++) { const q = r[(i + 1) % r.length]; ge.push(...W(r[i][0], r[i][1], FGL + 0.04), ...W(q[0], q[1], FGL + 0.04)); }
      if (g.k === 'fdn' && g.no) { const q = box(r); names.push({ t: g.no, p: W((q[0] + q[2]) / 2, (q[1] + q[3]) / 2, FGL), w: Math.min(q[2] - q[0], q[3] - q[1]), cls: 'gn' }); } }
    ctx.gtg = meshOf(gt, 0xffffff, 0.5); ctx.gtge = lineSeg(ge, 0x808080, 0.9);
    // equipment names (Ammar 22 Dec: "add the name of this equipment as a transparent text to the center of the foundation"): one text per piece of equipment, at the centre of all the footings that carry it
    { const cl = []; for (const r of REC.values()) { const it = r.it; if (it.ty !== 'FND' || !it.eq) continue; const e = eqName(it.eq); if (e) cl.push({ key: e[0], t: e[1], k: r.k, b: [r.bb[0], r.bb[2], r.bb[3], r.bb[5]], y: r.bb[4] }); }
      for (let again = true; again;) { again = false; scan: for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) { const a = cl[i], b = cl[j]; if (a.key !== b.key || a.b[0] - 15 > b.b[2] || b.b[0] - 15 > a.b[2] || a.b[1] - 15 > b.b[3] || b.b[1] - 15 > a.b[3]) continue;
        a.b = [Math.min(a.b[0], b.b[0]), Math.min(a.b[1], b.b[1]), Math.max(a.b[2], b.b[2]), Math.max(a.b[3], b.b[3])]; a.y = Math.max(a.y, b.y); cl.splice(j, 1); again = true; break scan; } }
      for (const c of cl) names.push({ t: c.t, p: [(c.b[0] + c.b[2]) / 2, c.y, (c.b[1] + c.b[3]) / 2], w: Math.min(c.b[2] - c.b[0], c.b[3] - c.b[1]), W: Math.max(c.b[2] - c.b[0], c.b[3] - c.b[1]), k: c.k, cls: 'en' }); }
    // pedestals of the foundation drawings that stand on no footing item, and raw traced framing of the steel buildings (context, grey)
    const lp = new Buf(); for (const x of loose) { const t = LB[x.f.name] || {}, bof = t.bof != null ? t.bof : 98; prism(lp, [x.r], bof + (t.t || 0.5), t.toc != null ? t.toc : 100.24); } ctx.lp = meshOf(lp, 0xffffff, 1);
    const sf = new Buf(); for (const s of D.str || []) { const t = LB[s.name] || {}, y = (t.ffl != null ? t.ffl : 100.3); for (const r of s.f || []) flat(sf, r, y + 0.02); for (const r of s.p || []) prism(sf, [clean(r)], t.toc != null ? t.toc : 100.24, y + 0.5); } ctx.sf = meshOf(sf, 0xffffff, 0.8);
    for (const k of ['blk', 'foot', 'edge', 'wall', 'wsl', 'colm', 'par', 'glass', 'leaf', 'ol', 'dl', 'gtg', 'gtge', 'lp', 'sf']) scene.add(ctx[k]);
    // the ground: a sheet of tinted glass at FGL, so what is below ground reads as below and what stands on it as above
    const gg = new THREE.PlaneGeometry(1, 1); gg.rotateX(-Math.PI / 2); ctx.gnd = new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false })); ctx.gnd.scale.set(full.e1 - full.e0 + 1600, 1, full.n1 - full.n0 + 1600); ctx.gnd.position.set(0, -0.01, 0); ctx.gnd.renderOrder = 3; ctx.gnd.material.stencilWrite = true; ctx.gnd.material.stencilRef = 1; ctx.gnd.material.stencilFunc = THREE.NotEqualStencilFunc; /* left out where ctx.lid and ctx.hole mark their pixels, see buildBand and buildPits */ scene.add(ctx.gnd); buildPits();
    // GPS accuracy disc
    const dg = new THREE.CircleGeometry(1, 64); dg.rotateX(-Math.PI / 2); ctx.acc = new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ color: 0x2f6fed, transparent: true, opacity: 0.16, depthWrite: false, depthTest: false })); ctx.acc.renderOrder = 8; ctx.acc.visible = false; scene.add(ctx.acc);
    const rg = new THREE.RingGeometry(0.985, 1, 64); rg.rotateX(-Math.PI / 2); ctx.accr = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0x2f6fed, transparent: true, opacity: 0.6, depthWrite: false, depthTest: false })); ctx.accr.renderOrder = 8; ctx.accr.visible = false; scene.add(ctx.accr);
  }
  /* Borders of the units and of the named areas outside them (Ammar 24 Dec: "when activating text both in realistic and progress mode, show the borders of the units and other areas"). They belong to the names: in both
     looks, on every tab, shown while the names are (T button). Limits: D.units (key plan 150006) and D.zones, roads left out; where two limits share a line it is drawn once. Units = heavier line, long dash and two dots as on
     the key plan; areas = dashes; a part of an area = finer. The lines lie on the ground at its level: drawn before the items, over any ground, and written to the depth, so what stands in front covers them. */
  const BORD = { L: [] }; function buildBorders() { const G = { x: [], z: [] }, L = BORD.L;   // G: the lines so far, x = along the north (fixed east), z = along the east: { c, k, on: [[from, to], ...] }
    const add = (ax, c, a, b, k) => { let q = G[ax].find(o => Math.abs(o.c - c) < (k ? 3 : 0.3) && o.on.some(r => r[0] < b && r[1] > a)); /* the limits of the areas are read from the plot plan to about a metre: beside a line already there it is that line */ if (!q) G[ax].push(q = { c, on: [] });
      let R = [[a, b]]; for (const o of q.on) R = R.flatMap(r => o[1] <= r[0] || o[0] >= r[1] ? [r] : [[r[0], o[0]], [o[1], r[1]]].filter(w => w[1] - w[0] > 0.05)); for (const r of R) { q.on.push(r); L.push({ ax, c: q.c, a: r[0], b: r[1], k }); } };
    const put = (R, k) => R.forEach((r, i) => { const [e0, n0, e1, n1] = r, inn = (e, n) => R.some((o, j) => j !== i && e > o[0] && e < o[2] && n > o[1] && n < o[3]);   // an area of several rectangles: only its outer edge
      const edge = (ax, c, a, b, out) => { const cut = [a, b]; for (const o of R) for (const v of ax === 'x' ? [o[1], o[3]] : [o[0], o[2]]) if (v > a && v < b) cut.push(v); cut.sort((p, q) => p - q); let s = null; for (let m = 0; m + 1 < cut.length; m++) { const h = (cut[m] + cut[m + 1]) / 2, hid = cut[m + 1] - cut[m] < 0.01 || (ax === 'x' ? inn(c + out, h) : inn(h, c + out)); if (!hid && s == null) s = cut[m]; if (hid && s != null) { add(ax, c, s, cut[m], k); s = null; } } if (s != null) add(ax, c, s, b, k); };
      edge('x', e0, n0, n1, -0.5); edge('x', e1, n0, n1, 0.5); edge('z', n0, e0, e1, -0.5); edge('z', n1, e0, e1, 0.5); });
    for (const u of D.units || []) put([u.r], 0); for (const z of D.zones || []) if (!z.k) put([z.r, ...(z.x || [])], z.of ? 2 : 1); if (!L.length) return;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, transparent: false /* sorted with the solid things, before the items */, depthFunc: THREE.AlwaysDepth,
      uniforms: { uV: { value: new THREE.Vector2() }, uR: { value: 1 }, uM: { value: 1 }, uW: { value: 1 }, uP: { value: 8 }, uFar: { value: 1e6 }, uC: { value: new THREE.Color() }, uE: { value: new THREE.Color() }, uO: { value: new THREE.Vector2() } },
      // each piece is turned into a strip of a fixed width on the screen, at least 14 cm on the ground, so that a border close to a walker looks like a painted line
      vertexShader: `attribute vec3 a, b; attribute vec3 t; uniform vec2 uV; uniform float uR, uM, uW; varying vec4 vS; varying float vL, vK, vD;
        void main() { vec4 A = viewMatrix * vec4(a, 1.), B = viewMatrix * vec4(b, 1.); float n = -projectionMatrix[3][2] / (1. - projectionMatrix[2][2]) * 1.02, s = 0., e = 1.; vK = t.z;
          if (A.z > -n && B.z > -n) { gl_Position = vec4(2., 2., 2., 1.); return; } if (A.z > -n) { s = (-n - A.z) / (B.z - A.z); A = mix(A, B, s); } else if (B.z > -n) { e = (-n - A.z) / (B.z - A.z); B = mix(A, B, e); }
          vec4 p = projectionMatrix * A, q = projectionMatrix * B; vec2 d = (q.xy / q.w - p.xy / p.w) * uV; d = length(d) > 1e-4 ? normalize(d) : vec2(1., 0.);
          vec4 V = position.x < .5 ? A : B, c = position.x < .5 ? p : q; float w = max((vK < .5 ? 2.4 : vK < 1.5 ? 1.9 : 1.4) * uR * uW, .14 * uM / -V.z) * .5, h = w + uR + 1.;
          c.xy += vec2(-d.y, d.x) * position.y * h * 2. / uV * c.w; vec4 z = projectionMatrix * vec4(V.xy, V.z * .998, 1.); c.z = z.z / z.w * c.w; /* a little nearer than the ground it lies on */
          vL = mix(t.x, t.y, position.x < .5 ? s : e); vS = vec4(position.y * h, w, 1., 0.) * c.w; vD = -V.z; gl_Position = c; }`,
      fragmentShader: `uniform float uR, uP, uFar; uniform vec3 uC, uE; uniform vec2 uO; varying vec4 vS; varying float vL, vK, vD;
        float on(float q, float a, float b, float f) { return clamp((q - a) / f + .5, 0., 1.) * clamp((b - q) / f + .5, 0., 1.); }
        void main() { float s = abs(vS.x / vS.z), w = vS.y / vS.z, core = clamp(w + .5 - s, 0., 1.), edge = clamp(w + uR + .5 - s, 0., 1.), P = vK < .5 ? uP * 1.5 : uP, f = max(fwidth(vL) / P, 1e-5), q = fract(vL / P);
          float d = vK < .5 ? on(q, .04, .56, f) + on(q, .67, .75, f) + on(q, .86, .94, f) : on(q, .15, .8, f); d = mix(clamp(d, 0., 1.), .72, smoothstep(.06, .2, f)); /* too far away to tell the dashes: an even line */
          float v = 1. - smoothstep(uFar * .6, uFar, vD), k = edge * d * v, o = mix(uO.y, uO.x, core); if (k * o < .01) discard; gl_FragColor = vec4(mix(uE, uC, core), k * o); #include <colorspace_fragment>
        }`.replace('; #include', ';\n#include') });
    BORD.g = g; BORD.m = m; ctx.bord = new THREE.Mesh(g, m); ctx.bord.frustumCulled = false; ctx.bord.renderOrder = -0.5; layBorders(null); scene.add(ctx.bord); }
  // the lines on their ground: at(x, z) = its level. Read every 2 m, split where a straight piece would leave the ground by more than 4 cm
  function layBorders(at) { const a = [], b = [], t = []; for (const l of BORD.L) { const n = at ? Math.max(1, Math.ceil((l.b - l.a) / 2)) : 1, P = []; for (let i = 0; i <= n; i++) { const v = l.a + (l.b - l.a) * i / n, x = (l.ax === 'x' ? l.c : v) - E0, z = N0 - (l.ax === 'x' ? v : l.c); P.push([x, (at ? at(x, z) : 0) + 0.01, z, v]); }
      const cut = (s, e) => { let m = 0, d = 0.04; for (let k = s + 1; k < e; k++) { const w = Math.abs(P[k][1] - P[s][1] - (P[e][1] - P[s][1]) * (k - s) / (e - s)); if (w > d) { d = w; m = k; } } if (m) { cut(s, m); cut(m, e); } else { a.push(P[s][0], P[s][1], P[s][2]); b.push(P[e][0], P[e][1], P[e][2]); t.push(P[s][3], P[e][3], l.k); } }; cut(0, n); }
    const g = BORD.g; for (const [k, v] of [['a', a], ['b', b], ['t', t]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(v), 3)); g.instanceCount = a.length / 3; delete g._maxInstanceCount; }
  const INK = new THREE.Color('#0f172a'), VIOLET = new THREE.Color('#7c3aed'), PALE = new THREE.Color('#e8eef8'), NIGHT = new THREE.Color('#0a1430'), WHITE = new THREE.Color('#ffffff');
  function borders() { const o = ctx.bord; if (!o) return; o.visible = txH < 2; if (!o.visible) return; const u = BORD.m.uniforms, r = renderer.getPixelRatio(), k = 2 * Math.tan(camera.fov * Math.PI / 360) / vh, day = real() && !nofl, pale = !day && dark();   // violet with a white rim on the daylight ground of the realistic look: borders often run along roads, where dark is lost on the asphalt and white looks like road paint
    u.uV.value.set(vw * r, vh * r); u.uR.value = r; u.uM.value = r / k; u.uW.value = wk.on ? 1 : clamp(1.25 - cam.dist * k * 0.14, 0.6, 1); /* finer when the whole site is in view */ u.uP.value = wk.on ? 6 : clamp(2 ** Math.round(Math.log2(cam.dist * k * 30)), 4, 256); u.uFar.value = wk.on ? 260 : 1e6; u.uC.value.copy(day ? VIOLET : pale ? PALE : INK); u.uE.value.copy(pale ? NIGHT : WHITE); u.uO.value.set(day ? 0.95 : pale ? 0.78 : 0.72, day ? 0.7 : 0.45); }
  function buildCtxRoads() { if (ctx.roads) return; const d = ($('bg') && $('bg').getAttribute('d')) || ''; if (!d) { setTimeout(buildCtxRoads, 1500); return; } const a = []; let px = 0, py = 0; for (const m of d.matchAll(/([ML])\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)) { const x = +m[2], y = +m[3]; if (m[1] === 'L') a.push(px - E0, 0, py + N0, x - E0, 0, y + N0); px = x; py = y; } ctx.roads = lineSeg(a, 0x808080, 1); scene.add(ctx.roads); if (RD.v) liftRoads(); buildCtxRoadFill(); if (GRA && ctx.rfill) GRA.split(ctx.roads, overDip); if (ctx.blk) theme(); }
  /* Road surfaces at their levels: roads.enc, made from the printed top of road levels (TOR) of the road layout 230006 and the falls of the road standard 230011 (project files, roads3/tools/levels.py).
     o = [E, N, level] of the origin; v = the corner points as steps from one to the next, in cm east, cm north, mm up; asphalt, gravel, concrete, side (shoulders and side slopes) = three corner numbers per triangle, as steps.
     The band of the perimeter (project files, gra-perimeter/strip.py: strip of the T walls, air lock platforms, natural ground at the fence, at the levels of the Early Works drawings): grade = its ground without the roads, ditch and berm;
     plug = the ground over ditch and berm, while they are not shown; lid = its outline 4 mm over the flat ground, which is left out there; band = how many triangles of asphalt, gravel, concrete and side, from the first, lie in it.
     The air locks and the roads of the Early Works (project files, airlock-roads/airlock.py): tile, kerb (with its upright faces), gzone (gravel ground), green = more surfaces; mark, myel = white and yellow road paint; cmark = the paint on the camp roads (their ground is in ew.enc, so it is shown only together with that); line = outlines, two corners each;
     gpav (project files, unit-paving/gravel.py) = the gravel paving between the roads of the process units, level with the flat ground: only the realistic look draws it */
  const RD = { v: null, t: {}, band: [] }, SURFACES = ['asphalt', 'gravel', 'concrete', 'side'], LOCKS = ['tile', 'kerb', 'gzone', 'green'];
  function readRoads(t) { const J = JSON.parse(t), n = J.v.length / 3, v = new Float32Array(n * 3); let e = 0, m = 0, h = 0; for (let i = 0; i < n; i++) { e += J.v[i * 3]; m += J.v[i * 3 + 1]; h += J.v[i * 3 + 2]; v[i * 3] = J.o[0] + e / 100 - E0; v[i * 3 + 1] = J.o[2] - FGL + h / 1000; v[i * 3 + 2] = N0 - J.o[1] - m / 100; }
    for (const k of [...SURFACES, ...LOCKS, 'mark', 'myel', 'cmark', 'line', 'grade', 'dip', 'plug', 'lid', 'gpav']) { let c = 0; RD.t[k] = Uint32Array.from(J[k] || [], d => c += d); } RD.band = J.band || []; RD.v = v; }
  // the level (0 = finished grade) of the road surface at a point, the highest one where two overlap; tol: also just outside its edge. 10 m cells
  function gridOf(T) { const g = new Map(); T.forEach(([v, a, b, c], i) => { const x = [v[a], v[b], v[c]], z = [v[a + 2], v[b + 2], v[c + 2]]; for (let p = Math.floor(Math.min(...x) / 10); p <= Math.max(...x) / 10; p++) for (let q = Math.floor(Math.min(...z) / 10); q <= Math.max(...z) / 10; q++) { const k = p * 100003 + q, l = g.get(k); if (l) l.push(i); else g.set(k, [i]); } }); return { T, g }; }
  function levelAt(G, x, z, tol = 0) { let y = null; const near = (v, a, b) => { const ex = v[b] - v[a], ez = v[b + 2] - v[a + 2], q = ex * ex + ez * ez, k = q ? Math.min(1, Math.max(0, ((x - v[a]) * ex + (z - v[a + 2]) * ez) / q)) : 0; if (Math.hypot(v[a] + k * ex - x, v[a + 2] + k * ez - z) > tol) return; const h = v[a + 1] + k * (v[b + 1] - v[a + 1]); if (y == null || h > y) y = h; };
    for (const i of G.g.get(Math.floor(x / 10) * 100003 + Math.floor(z / 10)) || []) { const [v, a, b, c] = G.T[i], ux = v[b] - v[a], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wz = v[c + 2] - v[a + 2], d = ux * wz - uz * wx; if (Math.abs(d) < 1e-6) continue; const px = x - v[a], pz = z - v[a + 2], s = (px * wz - pz * wx) / d, t = (ux * pz - uz * px) / d;
      if (s < 0 || t < 0 || s + t > 1) { if (tol) { near(v, a, b); near(v, b, c); near(v, c, a); } continue; } const h = v[a + 1] + s * (v[b + 1] - v[a + 1]) + t * (v[c + 1] - v[a + 1]); if (y == null || h > y) y = h; } return y; }
  const roadTris = ks => ks.flatMap(k => { const f = RD.t[k], o = []; for (let i = 0; i < f.length; i += 3) o.push([RD.v, f[i] * 3, f[i + 1] * 3, f[i + 2] * 3]); return o; });
  // where the walker stands: on a road, its shoulder, a paving, the grass, in the ditch or on the berm (All tab), otherwise on the finished grade
  const OPEN = ['CT', 'ICT', 'DCH', 'CB'];   // hollow and open at the ground: the ground, roads and pavings are cut away over them
  let standG = null, plugG = null, lidG = null; function standY(x, z) { if (!RD.v) return 0; if (!standG) { const T = roadTris([...SURFACES, ...LOCKS, 'grade', 'dip']), up = (p, i, n) => { for (; i < n; i += 9) { const ux = p[i + 3] - p[i], uz = p[i + 5] - p[i + 2], wx = p[i + 6] - p[i], wz = p[i + 8] - p[i + 2]; if (uz * wx - ux * wz > 1e-6) T.push([p, i, i + 3, i + 6]); } }; up(B.ls.pos, 0, B.ls.pos.length); for (const r of REC.values()) if (r.vn && (r.it.gr || r.it.pav || r.it.fal || ['ramp', 'step', 'apron'].includes(r.it.ext))) up(B[r.k].pos, r.v0 * 3, (r.v0 + r.vn) * 3); /* one walks over the covers and gratings of trenches, channels and basins, the ground is open there */ for (const r of REC.values()) if (r.vn && !r.it.fal && OPEN.includes(r.it.ty)) { const Q = []; for (const g of r.it.g || []) if (g.k === 'p' && g.p.length > 2) { const t = tris([ccw(clean(g.p), true)]); for (const f of t.f) for (const i of f) Q.push(t.v[i][0] - E0, r.bb[4], N0 - t.v[i][1]); } for (let i = 0; i < Q.length; i += 9) T.push([Q, i, i + 3, i + 6]); } standG = gridOf(T); } const y = levelAt(standG, x, z), q = GRA ? GRA.level(x, z) : null; /* in the ditch, on the berm */ if (y == null && q == null) { if (!plugG) plugG = gridOf(roadTris(['plug'])); return levelAt(plugG, x, z) || 0; } return y == null ? q : q == null ? y : Math.max(y, q); }
  const inBand = (x, z) => { if (!RD.v || !RD.t.lid.length) return false; if (!lidG) lidG = gridOf(roadTris(['lid'])); return levelAt(lidG, x, z) != null; };
  // the road outlines follow the surface: read every metre, corners kept where the straight piece would leave the surface by more than 12 mm, pieces of at most 10 m. overDip: pieces that run only on the plug, which is not there while ditches and channels are shown (split() in gra.js)
  let overDip = null; function liftRoads() { const G = gridOf(roadTris([...SURFACES, ...LOCKS, 'grade'])), P = gridOf(roadTris(['plug'])), p = ctx.roads.geometry.attributes.position.array, a = [], on = [], at = (x, z) => { let h = levelAt(G, x, z, 0.06), o = false; if (h == null) { h = levelAt(P, x, z, 0.06); o = h != null; } return [x, h == null ? 0 : h + 0.008, z, o]; };
    for (let i = 0; i < p.length; i += 6) { const dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], n = Math.max(1, Math.ceil(Math.hypot(dx, dz))), q = []; for (let j = 0; j <= n; j++) q.push(at(p[i] + dx * j / n, p[i + 2] + dz * j / n));
      const cut = (s, e) => { let m = 0, d = 0.012; for (let k = s + 1; k < e; k++) { const w = q[k][3] !== q[s][3] ? 1 : Math.abs(q[k][1] - q[s][1] - (q[e][1] - q[s][1]) * (k - s) / (e - s)); if (w > d) { d = w; m = k; if (w === 1) break; } } if (!m && e - s > 10) m = (s + e) >> 1; if (m) { cut(s, m); cut(m, e); } else { a.push(q[s][0], q[s][1], q[s][2], q[e][0], q[e][1], q[e][2]); on.push(all || q[s][3] && q[e][3]); } }, all = n > 7 && q.filter(w => w[3]).length > n / 4 /* the edge of such a ditch in the plan */; cut(0, n); } overDip = on;
    for (const i of RD.t.line) a.push(RD.v[i * 3], RD.v[i * 3 + 1] + 0.008, RD.v[i * 3 + 2]);
    ctx.roads.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(a), 3)); 
    for (const n of names) if (n.cls === 'zn') { const h = levelAt(G, n.p[0], n.p[2]) ?? levelAt(P, n.p[0], n.p[2]); if (h != null) for (const q of [n.p, ...n.b4]) q[1] = h; }   // the names of the areas lie on their ground (AGUP side EL.101.100)
    if (ctx.bord) layBorders((x, z) => levelAt(G, x, z) ?? levelAt(P, x, z) ?? 0); }
  // Open pits (item key pit = corners of the opening, convex): the flat ground of both looks is left out over them on the All and Structural tabs, so one looks down into the pit at its stairs, platforms and grating steel. Marked in the same way as the band of the perimeter
  // Trenches, drain channels and catch basins cut the ground away in the same way (Ammar 25 Dec: "make all trenches cut the site floor away"), on the All tab, where they are shown. Roads and gravel are cut in roads.enc (project files gratings/cut.py), pavings and grade slabs in the data.
  const PITS = []; function buildPits() { const p = [], t = [], put = (q, o) => { const T = tris([ccw(clean(q), true)]); for (const f of T.f) for (const i of f) o.push(T.v[i][0] - E0, -0.006, N0 - T.v[i][1]); };
    for (const it of A.items) if (it.pit) { PITS.push(it.pit.map(([e, n]) => [e - E0, N0 - n])); put(it.pit, p); } else if (OPEN.includes(it.ty)) for (const g of it.g || []) if (g.k === 'p' && g.p.length > 2) put(g.p, t);
    const add = (k, a) => { if (!a.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(a), 3)); const o = ctx[k] = new THREE.Mesh(g, lidMat()); o.frustumCulled = false; o.visible = false; scene.add(o); }; add('hole', p); add('cuts', t); }
  const lidMat = () => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
  const inPit = (x, z) => PITS.some(q => { let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], c = Math.sign((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])); if (c && s && c !== s) return false; s = s || c; } return true; });
  // the ground of the perimeter band. Progress look: the same tinted glass as the ground sheet, its slopes a little darker. lid: not drawn itself, it marks its pixels and the flat ground of both looks is left out there
  function buildBand() { const { t, v, band } = RD; if (!t.grade.length) return; const at = new THREE.BufferAttribute(v, 3), add = (k, I, m, ro) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', at); g.setIndex(I); const o = ctx[k] = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = ro; o.visible = false; scene.add(o); };
    const glass = () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }), f = t.grade;
    // slopes: tint of each triangle by its steepness, nothing up to 6 %, full from 22 %, so that no ragged edge shows where a slope runs out
    const slopes = (k, T) => { const P = [], C = []; for (let i = 0; i < T.length; i += 3) { const [a, b, c] = [T[i] * 3, T[i + 1] * 3, T[i + 2] * 3], ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2], q = Math.min(1, (Math.hypot(uy * wz - uz * wy, ux * wy - uy * wx) / Math.max(Math.abs(uz * wx - ux * wz), 1e-9) - 0.06) / 0.16); if (q > 0.02) for (const o of [a, b, c]) { P.push(v[o], v[o + 1], v[o + 2]); C.push(1, 1, 1, q); } }
      const g = new THREE.BufferGeometry(), m = glass(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(C), 4)); m.vertexColors = true; const o = ctx[k] = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 3.1; o.visible = false; scene.add(o); };
    add('grd', [...f, ...SURFACES.flatMap((k, i) => [...t[k].subarray(0, (band[i] || 0) * 3)]), ...LOCKS.flatMap(k => [...t[k]])], glass(), 3); add('plug', [...t.plug], glass(), 3); add('dip', [...t.dip], glass(), 3); /* dip: the ground beside the open storm water ditches and channels, All tab only, plug lies there on the other tabs */ slopes('slope', f); slopes('dslope', t.dip);
    add('lid', [...t.lid], lidMat(), 2); theme(); }
  // faint road surface of the progress look
  function buildCtxRoadFill() { if (ctx.rfill || buildCtxRoadFill.on) return; buildCtxRoadFill.on = true; const put = g => { ctx.rfill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x7c90b4, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })); ctx.rfill.frustumCulled = false; ctx.rfill.renderOrder = -1; scene.add(ctx.rfill); floor(); inval(); };
    A.loadEnc('roads').then(t => { readRoads(t); buildBand(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(RD.v, 3)); g.setIndex([...RD.t.asphalt, ...RD.t.gravel, ...RD.t.concrete, ...RD.t.tile]); ctx.rd = RD; liftRoads(); paintMarks(); put(g); if (GRA) GRA.split(ctx.roads, overDip); }).catch(e => { console.warn('road levels', e); buildCtxRoadFill.on = false; flatRoads(put); }); }
  // road markings of the progress look
  function paintMarks() { for (const k of ['mark', 'myel', 'cmark']) { if (!RD.t[k].length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(RD.v, 3)); g.setIndex([...RD.t[k]]); const o = ctx[k] = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -8 })); o.frustumCulled = false; o.renderOrder = 3.2; scene.add(o); } theme(); }
  // without that file: the closed road areas of #bg2 (rings, holes by winding) laid flat just under the road lines
  function flatRoads(put) { const d = ($('bg2') && $('bg2').getAttribute('d')) || ''; if (!d) { if ((flatRoads.n = (flatRoads.n || 0) + 1) < 8) setTimeout(() => flatRoads(put), 1500); return; }
    try { const rings = []; let cur = null; for (const m of d.matchAll(/([ML])\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)) { if (m[1] === 'M') rings.push(cur = []); cur.push(new THREE.Vector2(+m[2], +m[3])); }
      // each area is written outline first, then its holes, with opposite winding
      const shapes = []; let s0 = 0; for (const r of rings) { const s = Math.sign(THREE.ShapeUtils.area(r)); if (!s0) s0 = s; if (s === s0 || !shapes.length) shapes.push(new THREE.Shape(r)); else shapes[shapes.length - 1].holes.push(new THREE.Path(r)); }
      const g = new THREE.ShapeGeometry(shapes); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - E0, -0.02, p.getY(i) + N0); put(g); } catch (e) { console.warn('road fill', e); } }
  function theme() { const dk = dark(); renderer.setClearColor(new THREE.Color(css('--map') || (dk ? '#0a1430' : '#ffffff')), 1);
    const set = (o, c, op) => { if (!o) return; const m = o.userData.pm || o.material; m.color.set(c); if (op != null) m.opacity = op; };
    set(ctx.gnd, css('--map') || (dk ? '#0a1430' : '#ffffff'), dk ? 0.34 : 0.4); for (const k of ['grd', 'plug', 'dip']) set(ctx[k], css('--map') || (dk ? '#0a1430' : '#ffffff'), dk ? 0.34 : 0.4); for (const k of ['slope', 'dslope']) set(ctx[k], dk ? '#5b6886' : '#7c8aa0', dk ? 0.2 : 0.16); set(ctx.roads, dk ? '#5b6886' : '#a3a9b5'); set(ctx.mark, dk ? '#cbd5e1' : '#8b95a7'); set(ctx.myel, dk ? '#d8bd62' : '#c9a227'); set(ctx.cmark, dk ? '#dbe2ec' : '#f7f9fc'); set(ctx.blk, dk ? '#55617c' : '#c4cad6', dk ? 0.5 : 0.55); set(ctx.foot, dk ? '#7c9bb4' : '#88aac3', dk ? 0.16 : 0.22); set(ctx.edge, dk ? '#60a5fa' : '#1d4ed8', 0.4);
    set(ctx.wall, dk ? '#a9b6c9' : '#7c8aa0'); set(ctx.colm, dk ? '#f1f5f9' : '#1e293b'); set(ctx.par, dk ? '#a9b6c9' : '#94a3b8'); set(ctx.ol, dk ? '#cbd5e1' : '#475569', 0.7); set(ctx.dl, dk ? '#fbbf24' : '#b45309'); set(ctx.glass, dk ? '#60a5fa' : '#3b82f6'); set(ctx.leaf, dk ? '#fbbf24' : '#b45309');
    set(ctx.gtg, dk ? '#2a3c6c' : '#c9d1e2', 0.24); set(ctx.gtge, dk ? '#9aa4bb' : '#5a6275', 0.32);   // GTG foundation outlines: a faint watermark, only drawn in the Underground tab set(ctx.lp, dk ? '#9fb0c8' : '#64748b'); set(ctx.sf, dk ? '#94a3b8' : '#64748b', 0.8);
    if (ghost) { ghost.material.color.set(dk ? '#9fb4d6' : '#5b6b86'); ghost.material.opacity = dk ? 0.22 : 0.26; }
    frTheme(); mm.col = null; if (RL) RL.look(); if (FUR) FUR.theme(); if (DIS) DIS.theme(); if (GRA) GRA.theme(); if (GRW) GRW.theme(); if (FEN) FEN.theme(); if (GRT) GRT.theme(); inval(); }
  // Underground and Foundation tabs: no ground surface over the items (Ammar 23 Dec: "when activating underground or foundation tab, hide the site floor"). The ground sheet, the road fill and the unit tint go; the road and unit outlines stay to show where one is.
  let nofl = false;
  function floor() { ctx.open = !!GRA && M.eq.visible; /* ditch and berm are shown */ ctx.camp = M.ew.visible && B.ew.n > 0; /* the camp ground is shown */ for (const k of ['gnd', 'rfill', 'mark', 'myel', 'cmark', 'grd', 'slope', 'dslope', 'plug', 'dip']) if (ctx[k]) ctx[k].visible = !nofl && !real() && !(k === 'plug' && ctx.open) && !((k === 'dip' || k === 'dslope') && !ctx.open) && !(k === 'cmark' && !ctx.camp); for (const o of [ctx.lid, ctx.hole, ctx.cuts]) if (o) { o.visible = !nofl && (o === ctx.lid || body.classList.contains('allv') || (o === ctx.hole && body.classList.contains('strv'))); o.renderOrder = real() ? -3.5 : 2; } /* the realistic look has a ground of its own; this also runs when the road file arrives late, on a slow line */ if (ctx.units) for (const o of ctx.units.children) if (o.isMesh) o.visible = !nofl; }
  function tab() { const c = body.classList, all = c.contains('allv'), fdn = c.contains('fdnv'), str = c.contains('strv'), bt = c.contains('archv'), ar = bt && !fdn && !str, rfv = c.contains('rfv'), arv = c.contains('arv'), gsv = fdn && c.contains('gsv'), hasA = M.ap.geometry.attributes.position.count > 0, auv = c.contains('auv'), alv = ar && c.contains('alv') /* Landscaping sub-tab */, apl = all || (ar && !arv && !auv && !alv);
    if (WKD) WKD.rest(); M.ap.visible = apl; M.ar.visible = ar && arv && !all; M.at.visible = all || (ar && arv); M.au.visible = all || (ar && auv); M.ls.visible = M.lt.visible = all || alv; M.eq.visible = M.ew.visible = M.et.visible = all; if (all) infLoad('eq').then(() => infLoad('ew'));
    M.ug.visible = !bt; if (ghost) ghost.visible = !bt && !all; /* Underground tab only */ M.ff.visible = M.fp.visible = all || (fdn && !gsv); M.fg.visible = all || gsv; /* Ammar 22 Dec: footings and plinth beams are one view in 3D (the Map keeps its two sub-tabs) */ M.sc.visible = all || (str && !rfv && !c.contains('wlv')); M.sw.visible = all || (str && c.contains('wlv')); /* concrete walls have their own Structural sub-tab */ M.sr.visible = all || (str && rfv);
    ctx.blk.visible = false; ctx.gtg.visible = ctx.gtge.visible = !bt && !all; ctx.foot.visible = ctx.edge.visible = bt || all; ctx.wall.visible = ctx.glass.visible = ctx.leaf.visible = !hasA && (ar || all); ctx.wsl.visible = false; /* the wall under and over a window is a wall piece of the walls item now */ ctx.ol.visible = ctx.dl.visible = hasA ? apl : (ar || all); ctx.colm.visible = !all && ctx.ol.visible; /* All tab: the Structural column items stand there, so no grey architectural columns */ ctx.par.visible = M.ar.visible; ctx.lp.visible = all || fdn; ctx.sf.visible = all || (str && !rfv);
    for (const k of ['sr', 'fg', 'at', 'ls']) { const sr = M[k].userData.pm; if (sr.transparent !== all) { sr.transparent = all; sr.opacity = all ? (k === 'ls' ? 0.16 /* the underground items stay readable under the paving and the grass */ : 0.4) : 1; sr.depthWrite = !all; sr.side = all ? THREE.DoubleSide : THREE.FrontSide; sr.needsUpdate = true; } M[k].renderOrder = all && !real() ? 5 : k === 'ls' && real() ? -2.5 : 1; }
    nofl = !all && (!bt || fdn); floor(); root.classList.toggle('nofl', nofl);
    if (GRA) GRA.show(M.eq.visible); if (GRW) GRW.show(M.ew.visible); if (FEN) FEN.show(M.ew.visible); if (GRT) GRT.show(); for (const k in paneOf) paneOf[k].visible = !real(); if (real()) RL.tab({ all, fdn, str, bt, ar, arv, auv, alv, nofl }); frLook(); if (WKD) WKD.back(); if ((ar && !arv && !alv) || (all && wk.on)) furLoad(); if (all) disLoad(); drawHl(); inval(); }
  /* furniture of the architectural plans (fur.js + fur.enc, Ammar 23 Dec: "start bringing in furnitrue, place it in the floor plan tab"): for information only, loaded the first time a view needs it */
  let FUR = null, furP = null;
  function furLoad() { if (furP) return; const q = new URL(import.meta.url).search; furP = Promise.all([import('./fur.js' + q), A.loadEnc('fur')]).then(([m, d]) => { const f = m.create({ THREE, scene, A, E0, N0, FGL, dark, inval, body, wrap }); f.load(JSON.parse(d)); FUR = f; if (real()) f.look(RL); inval(); }).catch(e => { console.warn('furniture', e); setTimeout(() => { furP = null; }, 60000); }); }
  /* items of the other disciplines (dis.js + dis.enc, Ammar 25 Dec: "add other desplins items for information", "make them show only in the all layer"): lights, sockets, boards; the shapes are built with the shape builder of fur.js */
  let DIS = null, disP = null;
  function disLoad() { if (disP) return; const q = new URL(import.meta.url).search; disP = Promise.all([import('./dis.js' + q), import('./fur.js' + q), A.loadEnc('dis')]).then(([m, f, d]) => { const x = m.create({ THREE, scene, camera, canvas, A, E0, N0, FGL, Shape: f.Shape, dark, inval, body, wrap }); x.load(JSON.parse(d)); DIS = x; if (real()) x.look(RL); newAdd('dis', x.marks()); inval(); }).catch(e => { console.warn('other disciplines', e); setTimeout(() => { disP = null; }, 60000); }); }
  const disAt = (cx, cy, fu) => DIS ? DIS.pick(ray(cx, cy), fu ? Math.min(fu.t, pick.t) : pick.t) : null;   // the same for these, in front of the furniture too
  const furAt = (cx, cy) => FUR ? FUR.pick(ray(cx, cy), pick.t) : null;   // the piece under a screen point, if no wall or floor of the last pick() is in front of it
  /* ----- the two looks: progress colours (this file) and realistic materials (m3dreal.js, loaded the first time it is asked for). Ammar 23 Dec: "add a switch to change the visuals of the buildings, between the red/blue progress visual, and the realistic visuals with the material stated in the drawings". Items, tabs, taps and pop-ups are the same in both. ----- */
  let RL = null, want = false; const real = () => !!(RL && RL.on);
  async function look(v) { v = !!v; want = v; if (v === real()) return v;
    if (v && !RL) { msg.textContent = 'Loading the materials…'; msg.hidden = false; try { const m = await import('./m3dreal.js' + new URL(import.meta.url).search); await new Promise(r => setTimeout(r, 40)); if (!RL) RL = m.createReal({ THREE, A, D, B, M, REC, ctx, scene, renderer, cam, camera, wk, bldLevels, Buf, emit, box, E0, N0, inval, cull, unshare, say, root }); } finally { msg.hidden = true; } if (!want) return false; }
    let bad = ''; renderer.debug.onShaderError = v ? (gl, pr) => { bad = bad || gl.getProgramInfoLog(pr) || 'shader'; } : null;
    RL.set(v); if (FUR) FUR.look(v ? RL : null); if (DIS) DIS.look(v ? RL : null); if (GRA) GRA.look(v ? RL : null); if (GRW) GRW.look(v ? RL : null); if (FEN) FEN.look(v ? RL : null); if (GRT) GRT.look(v ? RL : null); root.classList.toggle('real', v); if (!v) RL.leave(); theme(); tab();
    if (v && on) { await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); if (bad) throw new Error('materials: ' + bad); }   // a graphics chip that cannot run the materials: index.html goes back to the progress look and says so
    return v; }

  /* ----- selection outlines: the selected item (blue) and the lasso set (orange) ----- */
  const hl = { n: 0, m: [] };
  function drawHl() { for (const m of hl.m) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); } hl.m = []; hl.n = 0; hlD = cam.dist; const grow = clamp(cam.dist * 0.0035, 0.03, 6);
    const add = (list, color) => { const buf = new Buf(), see = new Buf(), fr = []; /* see: chain link fences, only tinted, the mesh stays see-through */ for (const g of list) for (const it of g.m || [g]) { const L = LVL.get(it), r = REC.get(it); if (!L || !r || !M[r.k].visible) continue; hl.n++; if (r.fr) { fr.push(...r.fr); continue; } emit(it.fnc ? see : buf, L.H || L.P, it.fnc ? Math.min(grow, 0.3) : grow); }
      if (see.n) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(see.p), 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false })); m.renderOrder = 5; m.frustumCulled = false; scene.add(m); hl.m.push(m); }
      if (fr.length) { const q = frInst(fr), g = frGeom(frb(false), { n: q.n, ib: new THREE.InstancedInterleavedBuffer(q.a, 20, 1) }, null), u = () => ({ uColor: { value: new THREE.Color(color) }, uGrow: { value: clamp(grow, real() ? 0.05 : 0.03, 0.35) }, uSh: { value: 0 } });
        const a = new THREE.Mesh(g, frMat({ side: THREE.BackSide }, u())); a.renderOrder = 2; const b = new THREE.Mesh(g, frMat({ side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false }, { ...u(), uOp: { value: 0.22 } })); b.renderOrder = 9; for (const m of [a, b]) { m.frustumCulled = false; scene.add(m); hl.m.push(m); } }
      if (!buf.n) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf.p), 3));
      const a = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.BackSide })); a.renderOrder = 2; a.frustumCulled = false; const b = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, transparent: true, opacity: 0.22, depthTest: false, depthWrite: false })); b.renderOrder = 9; b.frustumCulled = false; scene.add(a, b); hl.m.push(a, b); };
    const ls = A.lsSel; if (ls && ls.size) add(ls, 0xd97a2b); if (A.sel && !(ls && ls.has(A.sel))) add([A.sel], real() && !nofl ? 0x0a5cff : dark() ? 0xffffff : 0x0b1f4b); inval(); }

  /* ----- picking ----- */
  function hitTri(o, d, p, i) { const ax = p[i], ay = p[i + 1], az = p[i + 2], e1x = p[i + 3] - ax, e1y = p[i + 4] - ay, e1z = p[i + 5] - az, e2x = p[i + 6] - ax, e2y = p[i + 7] - ay, e2z = p[i + 8] - az;
    const hx = d.y * e2z - d.z * e2y, hy = d.z * e2x - d.x * e2z, hz = d.x * e2y - d.y * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (det > -1e-9 && det < 1e-9) return -1; const f = 1 / det, sx = o.x - ax, sy = o.y - ay, sz = o.z - az, u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) return -1;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (d.x * qx + d.y * qy + d.z * qz); if (v < 0 || u + v > 1) return -1; return f * (e2x * qx + e2y * qy + e2z * qz); }
  function hitBox(o, d, b) { let t0 = 0, t1 = 1e9; const O = [o.x, o.y, o.z], Dr = [d.x, d.y, d.z]; for (let k = 0; k < 3; k++) { if (Math.abs(Dr[k]) < 1e-12) { if (O[k] < b[k] || O[k] > b[k + 3]) return false; continue; } let a = (b[k] - O[k]) / Dr[k], c = (b[k + 3] - O[k]) / Dr[k]; if (a > c) { const t = a; a = c; c = t; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return false; } return true; }
  // the item under a screen point: nearest surface along the view ray; thin items also answer within 16 px
  function pick(cx, cy, ok) { const q = ray(cx, cy), o = q.origin, d = q.direction, thru = !real() && body.classList.contains('allv'), low = real() && RL.solid && o.y > 0 ? -0.03 : -1e9; /* realistic look: the roof is not see-through, and what the ground hides is not tapped through it */ let best = null, bt = 1e12, flat = null, ft = 1e12, vt = 1e12, roof = null, rt = 1e12;   // All tab: the see-through roof slab is picked last, after the rooms and anything else under it
    const pit = GRA && low > -1 && d.y < 0 && inBand(o.x - d.x * o.y / d.y, o.z - d.z * o.y / d.y);   // the ray meets the flat ground in the band of the perimeter, where it is left out: the ditch is seen, and tapped
    const dig = low > -1 && d.y < 0 && inPit(o.x - d.x * o.y / d.y, o.z - d.z * o.y / d.y);   // through the opening of a pit
    for (const r of REC.values()) { const lw = dig || (pit && (r.it.site || r.it.dg)) ? -1e9 : low; /* dg: storm water ditches and channels, open in ground that the road file has */ if (!M[r.k].visible || (r.bb[4] < low && lw === low) || !ok(r.it) || !hitBox(o, d, r.bb)) continue; if (r.fr) { const t = frHit(o, d, r); if (t < bt && o.y + d.y * t > lw) { bt = t; best = r.it; } continue; } const p = B[r.k].pos; for (let i = r.v0 * 3, e = (r.v0 + r.vn) * 3; i < e; i += 9) { const t = hitTri(o, d, p, i); if (t > 0 && o.y + d.y * t > lw) { if (thru && r.flat && (r.k === 'sr' || r.k === 'fg' || r.k === 'at' || r.k === 'ls')) { if (t < rt) { rt = t; roof = r.it; } } else if (r.flat) { if (t < ft) { ft = t; flat = r.it; } if (t < vt && ((p[i + 5] - p[i + 2]) * (p[i + 6] - p[i]) - (p[i + 3] - p[i]) * (p[i + 8] - p[i + 2])) * d.y <= 0) vt = t; /* the nearest floor or ceiling that is drawn towards the viewer: a false ceiling is not seen from above */ } else if (t < bt) { bt = t; best = r.it; } } } }
    if (lidX) { const h = lidHit(o, d, ok); if (h && h[0] < bt) { bt = h[0]; best = h[1]; } }   // walking above the false ceilings: they are seen, and what is below them is not tapped through them
    pick.t = Math.min(bt, vt); if (real() && flat && ft <= bt + 0.02 && body.classList.contains('allv')) return flat;   // realistic, All tab: the slab or floor that is seen, not what is under it
    if (best) return best;
    const R = canvas.getBoundingClientRect(), x = cx - R.left, y = cy - R.top; let nb = null, nd = 16;
    for (const r of REC.values()) { if (r.flat || !M[r.k].visible || r.bb[4] < low || !ok(r.it)) continue; const c = proj(r.c[0], r.c[1], r.c[2]); if (!c) continue; const lim = 16 + Math.hypot(r.bb[3] - r.bb[0], r.bb[5] - r.bb[2]) * ppm() * 1.2; if (Math.abs(c[0] - x) > lim || Math.abs(c[1] - y) > lim) continue;
      const s = r.sk; for (let i = 0; i < s.length; i += 6) { const a = proj(s[i], s[i + 1], s[i + 2]); if (!a) continue; const ax = a[0], ay = a[1], b = proj(s[i + 3], s[i + 4], s[i + 5]); if (!b) continue; const dx = b[0] - ax, dy = b[1] - ay, l = dx * dx + dy * dy; let t = l ? ((x - ax) * dx + (y - ay) * dy) / l : 0; t = clamp(t, 0, 1); const dd = Math.hypot(ax + t * dx - x, ay + t * dy - y); if (dd < nd) { nd = dd; nb = r.it; } } }
    return nb || flat || roof; }
  function pickBld(cx, cy) { const q = ray(cx, cy); let best = null, bt = 1e12; for (const x of A.blds()) { const H = bH.get(x.b) || { top: FGL + 4 }, bb = [x.e0 - E0, -0.5, -(x.n1 - N0), x.e1 - E0, H.top - FGL, -(x.n0 - N0)]; if (!hitBox(q.origin, q.direction, bb)) continue; const a = (x.e1 - x.e0) * (x.n1 - x.n0); if (a < bt) { bt = a; best = x.b; } } return best; }
  const newAt = (cx, cy) => { if (!NEW) return null; const R = canvas.getBoundingClientRect(); return NEW.at(cx - R.left, cy - R.top); };   // the "NEW" marker under a screen point
  function tap(cx, cy) { const nw = newAt(cx, cy); if (nw) { fit(NEW.box(nw)); return; } const c = body.classList; let it = pick(cx, cy, A.inTab); const fu = furAt(cx, cy), di = disAt(cx, cy, fu); if (FUR) FUR.hide(); if (DIS) DIS.hide(); if (fu || di) { if (A.desel) A.desel(); else A.hidePop(); A.hideBPop(); if (di) DIS.show(di, cx, cy); else FUR.show(fu, cx, cy); return; }
    it = T(it); if (it) { A.hideBPop(); A.select(it, false, true); A.showPop(it, cx, cy); return; }
    if (A.desel) A.desel(); else A.hidePop(); if (c.contains('archv') || c.contains('allv')) { const b = pickBld(cx, cy); if (b) A.showBPop(b, cx, cy); else A.hideBPop(); } }

  /* ----- overlay: names, warnings, GPS dot. No item tags in 3D (Ammar 22 Dec: "in the 3d view, hid all tags"); an item's tag is in its hover tip and pop-up ----- */
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // text button (Ammar 23 Dec: "add a switch to hide all text"; 24 Dec: "the first press hide only warnings, the second press hide all text, then show all"): what is drawn over the model, in walk mode too. The device remembers it: gpp-notext 0 = all shown, w = warnings hidden, 1 = all hidden
  let txH = 0; try { txH = { w: 1, 1: 2 }[localStorage.getItem('gpp-notext')] || 0; } catch (_) { }
  function drawOv() { if (txH === 2) { if ($('m3u').firstChild) $('m3u').innerHTML = ''; if ($('m3w').firstChild) $('m3w').innerHTML = ''; drawMe(); return; }
    const c = body.classList, bt = c.contains('archv'), k = ppm();
    // watermark names: units, one see-through name per GTG train on every tab (Ammar 22 Dec: "add one transparent text only for that GTG is this"), one per building in the same style (Ammar 22 Dec: "building names should also be transparant text similar to the gtgs"), then the equipment names
    let u = ''; const used = [], eqs = [], bns = [], uns = [], zns = [], clash = b => used.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]), tbox = (x, y, fs, t) => { const hw = fs * emW(t) / 2 + 2; return [x - hw, y - fs * 0.6, x + hw, y + fs * 0.6]; };
    const wide = (n, s) => { let x0 = 1e9, x1 = -1e9; for (const c of n.b4) { const q = proj(c[0], c[1], c[2]); if (!q) return n.W * s; if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; } return x1 > x0 ? x1 - x0 : n.W * s; };   // how wide a building or an area looks on screen from this side
    for (const n of names) { if (n.parts) n.f = 1e9; if (n.cls === 'en' && !M[n.k].visible) continue; if (wk.on && (wkUp || lidUp)) continue; /* inside a tank: no names of things behind its shell; above a false ceiling: none of what is below it */ const top = 0, p = proj(n.p[0], n.p[1] + top, n.p[2]); if (!p || p[0] < -200 || p[0] > vw + 200 || p[1] < -100 || p[1] > vh + 100) continue; const d = camera.position.distanceTo(v3.set(n.p[0], n.p[1] + top, n.p[2])), s = vh / (2 * d * Math.tan(camera.fov * Math.PI / 360)); if (wk.on && d > (n.cls === 'un' || n.cls === 'zn' ? 220 : 90)) continue;   // walking: no distant text (Ammar 23 Dec: "in walking mode, hide distant text"); names within 90 m, the name of a unit or an area within 220 m of its centre
      if (n.cls === 'un') { const fs = clamp(n.w * s * 0.16, 0, 40); if (fs >= 9) uns.push([n, p, fs]); }
      else if (n.cls === 'gn') { const f0 = n.w * s * 0.9; if (f0 < 7) continue; const fs = clamp(f0, 12, wk.on ? 24 : 60); used.push(tbox(p[0], p[1], fs, n.t)); u += `<text class="gn" x="${p[0].toFixed(1)}" y="${p[1].toFixed(1)}" font-size="${fs.toFixed(1)}">${esc(n.t)}</text>`; }
      else if (n.cls === 'en') { const f0 = Math.min(n.W * 1.15 / emW(n.t), n.w * 0.9, 3.4) * s; if (f0 >= 6.5) eqs.push([n.W * n.w, n, p, clamp(f0, 10.5, 30)]); }
      else if (n.cls === 'zn') { // an area: like a building name, smaller for its size; the name of an area with parts gives way to those of its parts when it is close
        if (n.road) { const f0 = n.W * s * 0.06; if (f0 >= 4) zns.push([n.W * n.w, n, p, clamp(f0, 10.5, 24), false, 200]); continue; }
        const wd = wide(n, s), hx = wd * 0.85, h = n.w * s * (n.w > 140 ? 0.12 : 0.4), f1 = Math.min(hx / emW(n.t), h), f2 = n.l2 ? Math.min(hx / Math.max(emW(n.l2[0]), emW(n.l2[1])), h) : 0, two = f2 > f1 * 1.15, f0 = two ? f2 : f1;
        if (n.parts) { n.f = f0; if (f0 >= 27) continue; } if (n.big && n.big.f < 27) continue; if (f0 >= 4.5) zns.push([n.W * n.w, n, p, clamp(f0, 10.5, wk.on ? 24 : 34), two, wd]); }
      else if (n.cls === 'bn') { // as wide as the building looks on screen from this side, in two lines when that makes it larger
        const hx = wide(n, s), f1 = Math.min(hx * 0.9 / emW(n.t), n.w * s * 0.9), f2 = n.l2 ? Math.min(hx * 0.9 / Math.max(emW(n.l2[0]), emW(n.l2[1])), n.w * s * 0.45) : 0, two = f2 > f1 * 1.15, f0 = two ? f2 : f1; if (f0 >= 7) bns.push([n.W * n.w, n, p, clamp(f0, 11, wk.on ? 24 : 60), two]);   /* names stay small while walking: up close they would cover the view */ } }
    bns.sort((a, b) => b[0] - a[0]); for (const [, n, p, fs, two] of bns) { const L = two ? n.l2 : [n.t], hw = fs * Math.max(...L.map(emW)) / 2 + 2, hh = fs * (0.6 + 0.55 * (L.length - 1)), bx = [p[0] - hw, p[1] - hh, p[0] + hw, p[1] + hh]; if (clash(bx)) continue; used.push(bx);
      L.forEach((t, i) => { u += `<text class="bn" x="${p[0].toFixed(1)}" y="${(p[1] + (i - (L.length - 1) / 2) * fs * 1.1).toFixed(1)}" font-size="${fs.toFixed(1)}">${esc(t)}</text>`; }); }
    eqs.sort((a, b) => b[0] - a[0]); for (const [, n, p, fs] of eqs) { const bx = tbox(p[0], p[1], fs, n.t); if (clash(bx)) continue; used.push(bx); u += `<text class="en" x="${p[0].toFixed(1)}" y="${p[1].toFixed(1)}" font-size="${fs.toFixed(1)}">${esc(n.t)}</text>`; }
    // a unit name gives way to any name drawn over it, so two texts never lie on each other
    const ub = []; for (const [n, p, fs] of uns) { const sub = fs > 16 && n.s, hw = Math.max(fs * emW(n.t), sub ? fs * 0.42 * emW(n.s) : 0) / 2 + 2, bx = [p[0] - hw, p[1] - fs * 0.6, p[0] + hw, p[1] + (sub ? fs * 1.05 : fs * 0.6)]; if (clash(bx)) continue; ub.push(bx);
      u += `<text class="un" style="--uh:${n.hue}" x="${p[0].toFixed(1)}" y="${p[1].toFixed(1)}" font-size="${fs.toFixed(1)}">${esc(n.t)}</text>`; if (sub) u += `<text class="uq" style="--uh:${n.hue}" x="${p[0].toFixed(1)}" y="${(p[1] + fs * 0.75).toFixed(1)}" font-size="${(fs * 0.42).toFixed(1)}">${esc(n.s)}</text>`; }
    // the areas outside the plant: larger ones first, the second text (what the area is for) from a readable size on
    used.push(...ub); zns.sort((a, b) => b[0] - a[0]); for (const [, n, p, fs, two, wd] of zns) { const L = two ? n.l2 : [n.t], m = Math.max(0, ...n.s.map(emW)), q = Math.min(Math.max(fs * 0.42, 9.5), wd * 0.96 / (m || 1)), y0 = p[1] - (L.length - 1) * fs * 0.55, y1 = y0 + (L.length - 1) * fs * 1.1 + fs * 0.42;
      const at = S => { const hw = Math.max(fs * Math.max(...L.map(emW)), S.length ? q * m : 0) / 2 + 2; return [p[0] - hw, y0 - fs * 0.6, p[0] + hw, S.length ? y1 + S.length * q * 1.25 : y1 + fs * 0.18]; }; let S = fs >= 16 && q >= 8 ? n.s : [], bx = at(S); if (S.length && clash(bx)) bx = at(S = []); if (clash(bx)) continue; used.push(bx);
      L.forEach((t, i) => { u += `<text class="zn" x="${p[0].toFixed(1)}" y="${(y0 + i * fs * 1.1).toFixed(1)}" font-size="${fs.toFixed(1)}">${esc(t)}</text>`; }); S.forEach((t, i) => { u += `<text class="zn" x="${p[0].toFixed(1)}" y="${(y1 + (i + 0.6) * q * 1.25).toFixed(1)}" font-size="${q.toFixed(1)}">${esc(t)}</text>`; }); }
    $('m3u').innerHTML = u;
    // warnings of the Underground tab
    let w = ''; if (!bt && !txH) for (const x of D.warn || []) { if (wk.on && Math.hypot(x.p[0] - E0 - cam.x, -(x.p[1] - N0) - cam.z) > 50) continue; /* walking: warnings within 50 m only */ const p = proj(x.p[0] - E0, 0, -(x.p[1] - N0)); if (!p || p[0] < 0 || p[0] > vw || p[1] < 0 || p[1] > vh) continue; w += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="5"/>`; if (k > 2.5) String('⚠ ' + x.t).split('\n').forEach((ln, i) => { w += `<text x="${(p[0] + 9).toFixed(1)}" y="${(p[1] + 4 + i * 14).toFixed(1)}">${esc(ln)}</text>`; }); else w += `<text x="${(p[0] + 9).toFixed(1)}" y="${(p[1] + 4).toFixed(1)}">⚠</text>`; }
    $('m3w').innerHTML = w;
    drawMe(); }
  let meP = null;
  function drawMe() { const f = A.fix, g = $('m3me'); let s = '';
    if (meP && f) { const q = proj(meP[0] - E0, 0, -(meP[1] - N0)); if (q && f.acc <= A.GPS_ROUGH) s += `<circle class="dot" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="8"/>`; }
    g.innerHTML = s; }
  function me() { const f = A.fix; meP = f && A.ok ? A.toPlant(f.lat, f.lon) : null; const v = !!meP; ctx.acc.visible = ctx.accr.visible = v; if (v) { const r = Math.max(f.acc, 0.5); for (const m of [ctx.acc, ctx.accr]) { m.position.set(meP[0] - E0, 0.05, -(meP[1] - N0)); m.scale.set(r, 1, r); } } inval(); }

  /* ----- camera moves ----- */
  const lim = () => { cam.tilt = clamp(cam.tilt, 0, 1.5); cam.dist = clamp(cam.dist, 4, 9000); cam.x = clamp(cam.x, full.e0 - E0 - 400, full.e1 - E0 + 400); cam.z = clamp(cam.z, -(full.n1 - N0) - 400, -(full.n0 - N0) + 400); };
  // keep the ground point g under the screen point after a change of the camera
  function hold(g, cx, cy) { if (!g) return; place(); const h = ground(cx, cy); if (h) { cam.x += g[0] - h[0]; cam.z += g[1] - h[1]; } }
  function zoomAt(f, cx, cy) { const g = ground(cx, cy), d0 = cam.dist; cam.dist = clamp(cam.dist * f, 4, 9000); if (g && Math.hypot(g[0] - cam.x, g[1] - cam.z) < d0 * 6) hold(g, cx, cy); lim(); inval(); }
  function fit(b, pad = 1.08) { if (!b) return; if (wk.on) walk(false); const w = (b.e1 - b.e0) * pad, h = (b.n1 - b.n0) * pad, vf = Math.tan(camera.fov * Math.PI / 360), hf = vf * camera.aspect; cam.x = (b.e0 + b.e1) / 2 - E0; cam.z = -((b.n0 + b.n1) / 2 - N0); cam.dist = Math.max(w / (2 * hf), h * Math.max(Math.cos(cam.tilt), 0.45) / (2 * vf), 8) * 1.05; lim(); inval(); }
  // a point of the design review (review.js): q = { no, p: [E, N, EL], from, m, eye, it, up, top }. from = the bearing on which the walker stands, m metres from the point and with the eyes at level eye. up = the place is buried or on a roof: the walker stands
  // near it on the ground or on the roof and looks down at it; with top it is seen from above instead, m metres across, with everything above the point cut away (cutNear). it = [ids, ids]: the elements that meet there, drawn in blue and in orange, also through what covers them. null = no point; with back also the view of before the first point again
  let pin = null, pinBack = null, pinM = [];
  function pinAt(q, back) { if (q && !pin) pinBack = { w: wk.on, h: wk.h, p: wk.pitch, c: { x: cam.x, z: cam.z, dist: cam.dist, tilt: cam.tilt, az: cam.az } }; pin = q; $('m3c').innerHTML = ''; for (const m of pinM) { scene.remove(m); m.material.dispose(); if (!m.userData.sh) m.geometry.dispose(); } pinM = [];
    if (!q) { if (back && pinBack) { const b = pinBack; walk(b.w); Object.assign(cam, b.c); if (b.w) { wk.h = b.h; wk.pitch = b.p; } lim(); } pinBack = null; return inval(); }
    const [e, n, z] = q.p, m = q.m, y = z - FGL; q.cut = null; (q.it || []).forEach((l, i) => pinEl(l, i ? [1, 0.6, 0.05] : [0.16, 0.5, 1]));
    if (q.top) { cam.tilt = 0.7; cam.az = 0; fit({ e0: e - m / 2, e1: e + m / 2, n0: n - m / 2, n1: n + m / 2 }, 1); cam.z -= y * Math.tan(cam.tilt); cam.dist += y / Math.cos(cam.tilt); q.cut = Math.max(0.28, y + (y > 0.9 ? 0.6 : 0.15)); lim(); inval(); return; }
    const b = q.from * Math.PI / 180, far = q.up ? clamp(m * 0.4, 4.5, 11) : m, eye = q.eye || (q.up && z > FGL + 2.2 ? z + 1.9 : FGL + 1.95); walk(true); cam.x = e - E0 + far * Math.sin(b); cam.z = -(n - N0) - far * Math.cos(b); cam.az = b + Math.PI; wk.h = eye - FGL - standY(cam.x, cam.z); wk.pitch = clamp(Math.atan2(z - eye, far), -1.2, 1.2); lim(); inval(); }
  function pinEl(ids, c) { const buf = new Buf(), S = new Set(ids); if (!S.size) return; for (const [it, L] of LVL) if (S.has(it.id)) emit(buf, L.H || L.P, 0.015); if (!buf.n) return; const p = new Float32Array(buf.p), C = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 9) { const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, w = ux * vy - uy * vx, l = Math.hypot(x, y, w) || 1, s = 0.62 + 0.38 * Math.abs(y / l) - 0.12 * Math.abs(x / l); for (let k = 0; k < 9; k++) C[i + k] = c[k % 3] * s; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    for (const [o, ro] of [[1, 2], [0.4, 9]]) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: o < 1, opacity: o, depthTest: o === 1, depthWrite: o === 1 })); m.renderOrder = ro; m.frustumCulled = false; m.userData.sh = o < 1; scene.add(m); pinM.push(m); } }
  // moves the near plane of the camera onto the level y, so that nothing above it is drawn, whatever its material (oblique near plane, E. Lengyel)
  function cutNear(y) { if (camera.position.y < y + 0.5) return; const P = camera.projectionMatrix.elements, c = cutP.set(CUTN, y).applyMatrix4(camera.matrixWorldInverse), a = c.normal, k = 2 / (a.x * (Math.sign(a.x) + P[8]) / P[0] + a.y * (Math.sign(a.y) + P[9]) / P[5] - a.z + c.constant * (1 + P[10]) / P[14]);
    P[2] = a.x * k; P[6] = a.y * k; P[10] = a.z * k + 1; P[14] = c.constant * k; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }
  function drawPin() { const [e, n, z] = pin.p, g = $('m3c'), q = proj(e - E0, z - FGL, -(n - N0)); if (!q) { g.innerHTML = ''; return; } const t = 'No. ' + pin.no, w = 16 + t.length * 6.8, r = 26;
    g.innerHTML = `<g transform="translate(${q[0].toFixed(1)} ${q[1].toFixed(1)})"><circle r="${r}"/><circle r="${r}"/><path d="M0 ${-r}V${-r - 14}"/><rect x="${-w / 2}" y="${-r - 34}" width="${w}" height="20" rx="10"/><text y="${-r - 23.6}">${t}</text></g>`; }
  function centre(e, n) { cam.x = e - E0; cam.z = -(n - N0); if (wk.on) { lim(); inval(); return; } const w = 80 / (2 * Math.tan(camera.fov * Math.PI / 360) * camera.aspect); if (cam.dist > w) cam.dist = Math.max(w, 30); lim(); inval(); }
  function fromMap() { const v = A.view(); if (!v) return; cam.x = v.e - E0; cam.z = -(v.n - N0); cam.dist = v.w / (2 * Math.tan(camera.fov * Math.PI / 360) * camera.aspect); lim(); }
  function toMap() { A.setView({ e: cam.x + E0, n: -cam.z + N0, w: 2 * cam.dist * Math.tan(camera.fov * Math.PI / 360) * camera.aspect }); }

  /* ----- pointer input: one finger or left button moves, two fingers pinch / twist / tilt, right button or Shift turns ----- */
  const P = new Map(); let wkLk = false, moved = 0, anchor = null, turn = false, multi = false, g2 = null, lasso = null, hovT = 0;
  const two = () => { const [a, b] = [...P.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  root.addEventListener('contextmenu', e => e.preventDefault());
  root.addEventListener('pointerdown', e => { if (e.target.closest('#m3msg,#wkui')) return; if (e.pointerType === 'touch') root.classList.add('tch'); root.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); root.classList.add('drag');
    if (P.size === 1) { moved = 0; multi = false; turn = e.pointerType === 'mouse' && (e.button === 2 || e.shiftKey || e.altKey); place(); anchor = turn ? null : ground(e.clientX, e.clientY); lasso = null; }
    else if (P.size === 2) { multi = true; lasso = null; lassoDraw(); const t = two(); g2 = { ...t, sd: 0, sa: 0, sy: 0, sx: 0, mode: null }; } });
  root.addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') { if (e.target.closest('#wkui')) A.tip(null); else hover(e); } return; } const lk = document.pointerLockElement === root, dx = lk ? e.movementX : e.clientX - p.x, dy = lk ? e.movementY : e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (lk && (Math.abs(dx) > 250 || Math.abs(dy) > 250)) return; /* a held pointer can report one wild jump when the browser re-centres it */ moved += Math.abs(dx) + Math.abs(dy);
    if (wk.on && !A.lassoOn) { if (moved < 4) return;
      // looking with the mouse never stops at the screen edge (Ammar 23 Dec: "if the mouse pointer reaches the edge of the screen, it should continue moving"): a page cannot move the
      // real pointer to the other side, so the pointer is held (hidden) while a button is down and comes back where it was on release
      if (e.pointerType === 'mouse' && !lk && !wkLk && root.requestPointerLock) { wkLk = true; try { const q = root.requestPointerLock(); if (q && q.catch) q.catch(() => { }); } catch (_) { } }
      const k = camera.fov * Math.PI / 180 / vh * 1.15; cam.az += dx * k; wk.pitch = clamp(wk.pitch - dy * k, -1.45, 1.45); A.unfollow(); inval(); return; }   // walkthrough: a drag looks around
    if (P.size >= 2) { if (!g2) return; const t = two(); let da = t.a - g2.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; const dd = t.d - g2.d, my = t.y - g2.y, mx = t.x - g2.x; g2.sd += dd; g2.sa += da; g2.sy += my; g2.sx += mx;
      if (!g2.mode) { const tw = Math.abs(g2.sa) * t.d / 2; if (Math.abs(g2.sy) > 14 && Math.abs(g2.sy) > 2 * Math.abs(g2.sd) && Math.abs(g2.sy) > 2 * tw && Math.abs(g2.sy) > 1.5 * Math.abs(g2.sx)) g2.mode = 'tilt'; else if (Math.abs(g2.sd) > 8 || tw > 8 || Math.abs(g2.sx) > 14) g2.mode = 'pz'; }
      if (g2.mode === 'tilt') { cam.tilt -= my * 0.006; lim(); inval(); }
      else if (g2.mode === 'pz') { place(); const g = ground(g2.x, g2.y); cam.dist = clamp(cam.dist * g2.d / t.d, 4, 9000); cam.az -= da; hold(g, t.x, t.y); lim(); inval(); }
      g2.d = t.d; g2.a = t.a; g2.x = t.x; g2.y = t.y; A.unfollow(); return; }
    if (A.lassoOn && !turn && !multi) { const R = canvas.getBoundingClientRect(), q = [e.clientX - R.left, e.clientY - R.top]; if (!lasso) lasso = []; if (A.lsRect && lasso.length) { const a = lasso[0]; lasso = [a, [q[0], a[1]], q, [a[0], q[1]]]; } else lasso.push(q); lassoDraw(); return; }
    if (turn) { cam.az += dx * 0.006; cam.tilt -= dy * 0.006; lim(); inval(); return; }
    if (moved < 4) return; if (anchor) { hold(anchor, e.clientX, e.clientY); } else { const s = 1 / ppm(), c = Math.cos(cam.az), sn = Math.sin(cam.az); cam.x -= (dx * c + dy * sn) * s; cam.z -= (-dx * sn + dy * c) * s; } lim(); inval(); });
  // when a finger lifts and others stay down they carry on from where they are now: the pinch restarts on the two that are left, and a single
  // finger left after a pinch, twist or tilt pans from its own spot (it used to drag the first touch's ground point under it: the view jumped on release)
  const up = e => { if (!P.has(e.pointerId)) return false; P.delete(e.pointerId); if (!P.size) { wkLk = false; if (document.pointerLockElement === root) document.exitPointerLock(); } if (!P.size) root.classList.remove('drag');
    if (P.size >= 2) { const t = two(); g2 = { ...t, sd: 0, sa: 0, sy: 0, sx: 0, mode: g2 ? g2.mode : null }; } else g2 = null;
    if (P.size === 1 && !turn) { const [q] = [...P.values()]; place(); anchor = ground(q.x, q.y); }
    return true; };
  root.addEventListener('pointercancel', e => { up(e); lasso = null; lassoDraw(); });
  root.addEventListener('pointerup', e => { if (!up(e) || P.size) return; const was = moved, cx = e.clientX, cy = e.clientY; if (multi) { multi = false; return; }
    if (A.lassoOn) { lassoEnd(cx, cy, was); return; }
    if ((e.ctrlKey || e.metaKey) && was < 6 && A.isOwn) { A.hidePop(); A.hideBPop(); lassoEnd(cx, cy, was); return; }
    if (was >= 6) { A.unfollow(); return; }
    place(); tap(cx, cy); });
  root.addEventListener('wheel', e => { e.preventDefault(); if (wk.on) { wkSpeed(e.deltaY < 0 ? 1 : -1); return; } place(); zoomAt(Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.clientX, e.clientY); }, { passive: false });
  root.addEventListener('dblclick', e => { if (wk.on) return; place(); zoomAt(0.5, e.clientX, e.clientY); });
  root.addEventListener('pointerleave', () => A.tip(null));
  function hover(e) { const t = performance.now(); if (t - hovT < 70) return; hovT = t; if (!on) return; const nw = newAt(e.clientX, e.clientY); if (nw) { A.tip((nw.n > 1 ? nw.n + ' new items' : 'New item') + ' · click to zoom in', e.clientX, e.clientY); return; } place(); const it = T(pick(e.clientX, e.clientY, A.inTab)), fu = furAt(e.clientX, e.clientY), di = disAt(e.clientX, e.clientY, fu); A.tip(di ? DIS.tipOf(di) : fu ? FUR.tipOf(fu) : it, e.clientX, e.clientY); }
  function lassoDraw() { $('m3p').setAttribute('d', lasso && lasso.length > 1 ? 'M' + lasso.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L') + 'z' : ''); }
  function lassoEnd(cx, cy, was) { const pts = lasso; lasso = null; lassoDraw(); const S = A.lsSel, mark = (it, v) => { if (v) S.add(it); else S.delete(it); if (it.el) it.el.classList.toggle('ls', v); };
    if (was < 6) { place(); let it = T(pick(cx, cy, A.inTab)); if (it && A.lsEligible(it)) mark(it, !S.has(it)); A.lsBar(); return; }
    if (!pts || pts.length < 3) return; place();
    for (const r of REC.values()) { if (!M[r.k].visible) continue; const q = proj(r.c[0], (r.bb[1] + r.bb[4]) / 2, r.c[2]); if (!q || !inPoly(q[0], q[1], pts)) continue; if (A.lsEligible(T(r.it))) mark(T(r.it), true); }
    A.lsBar(); A.lsMsg(''); }

  /* ----- view buttons: walk and hide text. No zoom, north or 2D buttons (Ammar 24 Dec: "remove the highlighted buttons from the interface"): wheel, right drag and two fingers do it ----- */
  const grp = document.createElement('div'); grp.className = 'grp'; grp.id = 'g3grp';
  grp.innerHTML = '<button id="g3w" type="button" aria-label="Walk through the site" title="Walk through the site"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="13" cy="4.3" r="1.7"/><path d="M13 8.2l-3.2 2.3v3.3M13 8.2v5l3 3.2.8 4.6M13 13.2l-1.6 4L8 21M13 8.2l2.6 2.8 2.9.6"/></svg></button><button id="g3x" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="tt" d="M6 8V5h12v3M12 5v14M9.5 19h5"/><path class="tw" d="M12 4l9 15.5H3zM12 10v4.2M12 16.9v.1"/><path class="sb" d="M3.5 3.5l17 17"/><path class="sl" d="M3.5 3.5l17 17"/></svg></button>';
  document.querySelector('.zb').append(grp);
  const txBtn = () => { const b = $('g3x'), t = ['Hide the warnings', 'Hide all text', 'Show all text'][txH]; b.classList.toggle('on', txH > 0); b.classList.toggle('w', txH === 1); b.title = t; b.setAttribute('aria-label', t); }; txBtn();
  // a short word beside the button says what the press did: a phone shows no button titles, and a layer without warnings looks the same after the first press
  root.insertAdjacentHTML('beforeend', '<div id="g3xh" role="status"></div>'); let txT = 0;
  const say = (b, t, ms = 1600) => { const h = $('g3xh'), m = root.getBoundingClientRect(), r = b.getBoundingClientRect(); h.textContent = t; h.style.right = (m.right - r.left + 8) + 'px'; h.style.top = ((r.top + r.bottom) / 2 - m.top) + 'px'; h.classList.add('on'); clearTimeout(txT); txT = setTimeout(() => h.classList.remove('on'), ms); };
  $('g3x').addEventListener('click', () => { $('g3x').blur(); txH = (txH + 1) % 3; try { localStorage.setItem('gpp-notext', ['0', 'w', '1'][txH]); } catch (_) { } txBtn(); say($('g3x'), ['All text shown', 'Warnings hidden', 'All text hidden'][txH]); inval(); });

  /* ----- walkthrough (Ammar 23 Dec: "add a walkthrough option where i can move around the site like a video game"): stand on the ground and move.
     Computer: W A S D or the arrow keys move (left / right arrows turn), drag looks around, Shift runs, E / Q go up / down, the wheel changes the walking speed, F opens or closes a door, Esc leaves.
     Phone: the left stick moves, a drag anywhere else looks around, the two arrows go up / down. A tap still opens an item.
     Walls stop the walker and doors open with F or the button that shows in front of them: walkdoors.js.
     The walker uses cam.x / cam.z / cam.az, so the GPS button and the tab switches work as they are. ----- */
  root.insertAdjacentHTML('beforeend', '<div id="wkui" hidden><div id="wkj"><i></i></div><div id="wkv"><button type="button" data-v="1" aria-label="Go up"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 14l6-6 6 6"/></svg></button><button type="button" data-v="-1" aria-label="Go down"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10l6 6 6-6"/></svg></button></div><div id="wkh"></div><button type="button" id="wkd" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path class="o" d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18"/><path class="c" d="M15 12h.01"/><path class="p" d="M8 21V6l7-3v18z M12.5 12.5h.01"/></svg><span></span><kbd>F</kbd></button><div id="wkm" role="button" aria-label="Mini-map: tap to switch between the area around you and the whole building" title="Tap to switch between the area around you and the whole building"><canvas></canvas><span></span></div></div>');
  const wkui = $('wkui'), wkj = $('wkj'), wkh = $('wkh'); let wkHt = 0;
  /* mini-map (Ammar 23 Dec: "in the walk mode, add a game like mini-map showing the architectural plan of the building and our location in it"):
     the plan lines of data.arch (walls w, columns c, other lines o, doors d, windows n, outline ol), north up, with an arrow and a view cone at the walker.
     It follows the walker at a fixed scale; a tap switches to the whole building the walker stands in, and back. */
  const mm = { full: false, P: null, R: null, col: null, cv: $('wkm').firstChild, cap: $('wkm').lastChild };
  function mmPlans() { if (mm.P) return mm.P; const mk = (a, close) => { const q = new Path2D(); for (const r of a || []) { if (!r || r.length < 2) continue; r.forEach((v, i) => i ? q.lineTo(v[0], -v[1]) : q.moveTo(v[0], -v[1])); if (close) q.closePath(); } return q; };
    return mm.P = (D.arch || []).map(b => { const pts = ((b.ol && b.ol.length ? b.ol : b.w) || []).flat(); return pts.length ? { b, bb: box(pts), ol: mk(b.ol, 1), w: mk(b.w, 1), c: mk(b.c, 1), o: mk(b.o), d: mk(b.d), n: mk(b.n) } : null; }).filter(Boolean); }
  // room names (Ammar 23 Dec: "in the minimap, add the name of rooms"): the names of the room items (ARM), sized to their room, in two lines when that is larger.
  // Rooms the drawings give no name ("Room 12", not matched to the finishing schedule) are left blank.
  function mmRooms() { if (mm.R) return mm.R; mm.R = []; for (const it of A.items) { if (it.ty !== 'ARM' || !it.nm || /^Room \d+$/.test(it.nm)) continue; const g = (it.g || []).find(x => x.k === 'p'); if (!g) continue; const q = box(g.p), c = it.lab && it.lab.x != null ? [it.lab.x, it.lab.y] : [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2];
      mm.R.push({ t: it.nm, l2: twoLines(it.nm), r: g.p, bb: q, x: inPoly(c[0], c[1], g.p) ? c[0] : (q[0] + q[2]) / 2, y: inPoly(c[0], c[1], g.p) ? c[1] : (q[1] + q[3]) / 2, W: q[2] - q[0], H: q[3] - q[1] }); } return mm.R; }
  // the site around the buildings (Ammar 23 Dec: "the mini map need to show things other than buildings as well"): roads, unit outlines, foundations and columns, underground chambers,
  // trenches, duct banks and pipes. The shapes are gathered once into one Path2D per 40 m square and kind, so a frame draws only the squares in view.
  function mmSite() { if (mm.S) return mm.S; const P = mmPlans(), G = new Map(), CS = 40, KIND = { FND: 'c', COL: 'c', SLB: 'c', PPS: 'c', RPD: 'c', PAR: 'c', MH: 'u', CB: 'u', DCH: 't', VAP: 'u', CT: 't', EDB: 't', IDB: 't', PIPE: 'p' };
    const inBld = (x, y) => P.some(b => x >= b.bb[0] && x <= b.bb[2] && y >= b.bb[1] && y <= b.bb[3] && (!b.b.ol || !b.b.ol.length || b.b.ol.some(r => inPoly(x, y, r))));
    const add = (kd, r, close) => { if (!r || r.length < 2) return; const q = box(r), cx = (q[0] + q[2]) / 2, cy = (q[1] + q[3]) / 2; if (kd !== 'p' && inBld(cx, cy)) return; const key = Math.floor(cx / CS) + ',' + Math.floor(cy / CS); let g = G.get(key); if (!g) G.set(key, g = { bb: [1e9, 1e9, -1e9, -1e9] });
      const pa = g[kd] || (g[kd] = new Path2D()); r.forEach((v, i) => i ? pa.lineTo(v[0], -v[1]) : pa.moveTo(v[0], -v[1])); if (close) pa.closePath(); g.bb = [Math.min(g.bb[0], q[0]), Math.min(g.bb[1], q[1]), Math.max(g.bb[2], q[2]), Math.max(g.bb[3], q[3])]; };
    for (const it of A.items) { const kd = KIND[it.ty]; if (!kd || it.arc) continue; for (const g of it.g || []) { if (g.k === 'p') add(kd, g.p, 1); else if (g.k === 'l' && kd === 'p') for (let i = 1; i < g.p.length; i++) add('p', [g.p[i - 1], g.p[i]], 0); } }
    for (const g of D.gtg || []) if (g.k !== 'pit') add('c', g.p, 1);
    const pth = id => { const d = $(id) && $(id).getAttribute('d'); try { return d ? new Path2D(d) : null; } catch (_) { return null; } }, rl = pth('bg'), rf = pth('bg2');
    // names of the equipment and the GTG trains, at their foundations
    const N = names.filter(n => n.cls === 'en' || n.cls === 'gn').map(n => { const w = n.w || 4, Wd = n.W || w; return { t: n.t, l2: twoLines(n.t), x: n.p[0] + E0, y: -n.p[2] + N0, w, W: Wd, r: Math.max(w, Wd) / 2 }; });
    const S = { G: [...G.values()], rl, rf, N }; if (rl) mm.S = S; /* the road picture can arrive after the first walk: look again until it is there */ return S; }
  // the name of the smallest area outside the plant units at a point
  function zoneAt(E, N) { let b = null, a = 1e12; for (const z of D.zones || []) for (const r of [z.r, ...(z.x || [])]) if (E >= r[0] && E <= r[2] && N >= r[1] && N <= r[3]) { const c = (r[2] - r[0]) * (r[3] - r[1]); if (c < a) { a = c; b = z.t; } } return b; }
  function drawMini() { const cv = mm.cv, dpr = Math.min(devicePixelRatio || 1, 2), cw = cv.clientWidth, ch = cv.clientHeight; if (!cw || !ch) return; if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); }
    const c = cv.getContext('2d'), P = mmPlans(), E = cam.x + E0, N = -cam.z + N0, dk = dark(); if (!mm.col) mm.col = { bg: css('--panel') || (dk ? '#0f1a38' : '#fff'), ink: css('--ink') || (dk ? '#e8edf7' : '#0b1f4b'), acc: css('--acc') || '#2f6fed' };
    const inB = x => E >= x.bb[0] && E <= x.bb[2] && N >= x.bb[1] && N <= x.bb[3] && (!x.b.ol || !x.b.ol.length || x.b.ol.some(r => inPoly(E, N, r))); let cur = P.find(inB) || null, near = cur;
    let bd = cur ? 0 : 40; if (!near) { for (const x of P) { const dx = Math.max(x.bb[0] - E, 0, E - x.bb[2]), dy = Math.max(x.bb[1] - N, 0, N - x.bb[3]), d0 = Math.hypot(dx, dy); if (d0 < bd) { bd = d0; near = x; } } }
    let cE = E, cN = N, k; if (mm.full && near) { const q = near.bb; cE = (q[0] + q[2]) / 2; cN = (q[1] + q[3]) / 2; k = Math.min(cw / (q[2] - q[0] + 6), ch / (q[3] - q[1] + 6)); } else k = Math.min(cw, ch) / (cur ? 36 : mm.full ? 260 : 80);   // outside the buildings a tap widens the map to 260 m
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.fillStyle = mm.col.bg; c.globalAlpha = 0.9; c.fillRect(0, 0, cv.width, cv.height); c.globalAlpha = 1;
    c.setTransform(k * dpr, 0, 0, k * dpr, (cw / 2 - cE * k) * dpr, (ch / 2 + cN * k) * dpr); const px = 1 / k, hw = cw / 2 / k + 2, hh = ch / 2 / k + 2; c.lineJoin = c.lineCap = 'round';
    const S = mmSite(), cu = dk ? '#2dd4bf' : '#0f766e'; let unit = null;
    for (const u of D.units || []) { const [e0, n0, e1, n1] = u.r; if (!unit && E >= e0 && E <= e1 && N >= n0 && N <= n1) unit = u; if (e1 < cE - hw || e0 > cE + hw || n1 < cN - hh || n0 > cN + hh) continue; c.globalAlpha = 0.5; c.strokeStyle = mm.col.acc; c.lineWidth = 1 * px; c.setLineDash([5 * px, 4 * px]); c.strokeRect(e0, -n1, e1 - e0, n1 - n0); c.setLineDash([]); }
    if (S.rf) { c.globalAlpha = dk ? 0.16 : 0.12; c.fillStyle = mm.col.ink; c.fill(S.rf); } if (S.rl) { c.globalAlpha = 0.45; c.strokeStyle = mm.col.ink; c.lineWidth = 0.8 * px; c.stroke(S.rl); }
    for (const g of S.G) { if (g.bb[2] < cE - hw || g.bb[0] > cE + hw || g.bb[3] < cN - hh || g.bb[1] > cN + hh) continue;
      if (g.p) { c.globalAlpha = 0.5; c.strokeStyle = dk ? '#60a5fa' : '#2563eb'; c.lineWidth = 0.8 * px; c.stroke(g.p); }
      if (g.t) { c.globalAlpha = 0.22; c.fillStyle = cu; c.fill(g.t); c.globalAlpha = 0.8; c.strokeStyle = cu; c.lineWidth = 0.8 * px; c.stroke(g.t); }
      if (g.u) { c.globalAlpha = 0.9; c.fillStyle = cu; c.fill(g.u); }
      if (g.c) { c.globalAlpha = 0.3; c.fillStyle = mm.col.ink; c.fill(g.c); c.globalAlpha = 0.75; c.strokeStyle = mm.col.ink; c.lineWidth = 0.8 * px; c.stroke(g.c); } }
    c.globalAlpha = 1;
    for (const x of P) { if (x.bb[2] < cE - hw || x.bb[0] > cE + hw || x.bb[3] < cN - hh || x.bb[1] > cN + hh) continue;
      c.fillStyle = mm.col.ink; c.globalAlpha = 0.07; c.fill(x.ol); c.globalAlpha = 0.55; c.strokeStyle = mm.col.ink; c.lineWidth = 1 * px; c.stroke(x.ol);
      if (k > 2.2) { c.globalAlpha = 0.3; c.lineWidth = 0.7 * px; c.stroke(x.o); c.globalAlpha = 1; c.strokeStyle = dk ? '#60a5fa' : '#2563eb'; c.lineWidth = 1 * px; c.stroke(x.n); c.strokeStyle = dk ? '#fbbf24' : '#b45309'; c.stroke(x.d); }
      c.globalAlpha = 1; c.fillStyle = mm.col.ink; c.fill(x.w); c.fill(x.c); if (k <= 2.2) { c.strokeStyle = mm.col.ink; c.lineWidth = 0.8 * px; c.stroke(x.w); } }
    // room names, in screen pixels, largest rooms first, never one over another
    c.setTransform(dpr, 0, 0, dpr, 0, 0); let room = null, eq = null, eqD = 30; { const used = [], L = []; for (const m of mmRooms()) { if (!room && E >= m.bb[0] && E <= m.bb[2] && N >= m.bb[1] && N <= m.bb[3] && inPoly(E, N, m.r)) room = m; if (m.bb[2] < cE - hw || m.bb[0] > cE + hw || m.bb[3] < cN - hh || m.bb[1] > cN + hh) continue;
        const f1 = Math.min(m.W * k * 0.9 / emW(m.t), m.H * k * 0.6), f2 = m.l2 ? Math.min(m.W * k * 0.9 / Math.max(emW(m.l2[0]), emW(m.l2[1])), m.H * k * 0.38) : 0, two = f2 > f1 * 1.1, f0 = Math.min(two ? f2 : f1, 11); if (f0 >= 6) L.push([m.W * m.H, m, two ? m.l2 : [m.t], f0]); }
      for (const m of S.N) { const d0 = Math.hypot(m.x - E, m.y - N) - m.r; if (!cur && d0 < eqD) { eqD = d0; eq = m; } if (m.x + m.r < cE - hw || m.x - m.r > cE + hw || m.y + m.r < cN - hh || m.y - m.r > cN + hh) continue;
        const bw = Math.max(m.W * k, 46), bh = Math.max(m.w * k, 20), f1 = Math.min(bw * 0.95 / emW(m.t), bh * 0.7), f2 = m.l2 ? Math.min(bw * 0.95 / Math.max(emW(m.l2[0]), emW(m.l2[1])), bh * 0.42) : 0, two = f2 > f1 * 1.1, f0 = Math.min(two ? f2 : f1, 10); if (f0 >= 5.5) L.push([m.W * m.w, m, two ? m.l2 : [m.t], f0, 1]); }
      L.sort((a, b) => b[0] - a[0]); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = mm.col.ink; c.globalAlpha = 0.92;
      for (const [, m, T2, fs, halo] of L) { const x = cw / 2 + (m.x - cE) * k, y = ch / 2 - (m.y - cN) * k, w2 = fs * Math.max(...T2.map(emW)) / 2 + 1, h2 = fs * (0.6 + 0.55 * (T2.length - 1)), bx = [x - w2, y - h2, x + w2, y + h2]; if (used.some(q => bx[0] < q[2] && bx[2] > q[0] && bx[1] < q[3] && bx[3] > q[1])) continue; used.push(bx);
        c.font = '700 ' + fs.toFixed(1) + 'px Arial,"Liberation Sans",sans-serif'; T2.forEach((t, i) => { const ty = y + (i - (T2.length - 1) / 2) * fs * 1.1; if (halo) { c.strokeStyle = mm.col.bg; c.lineWidth = 2.5; c.lineJoin = 'round'; c.strokeText(t, x, ty); } c.fillText(t, x, ty); }); } c.globalAlpha = 1; }
    // the walker: view cone and arrow, in screen pixels
    c.setTransform(dpr, 0, 0, dpr, 0, 0); const sx = cw / 2 + (E - cE) * k, sy = ch / 2 - (N - cN) * k, a = cam.az - Math.PI / 2, hfv = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect), R = Math.min(cw, ch) * 0.3;
    c.globalAlpha = 0.22; c.fillStyle = mm.col.acc; c.beginPath(); c.moveTo(sx, sy); c.arc(sx, sy, R, a - hfv, a + hfv); c.closePath(); c.fill(); c.globalAlpha = 1;
    c.translate(sx, sy); c.rotate(cam.az); c.beginPath(); c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(0, 3); c.lineTo(-5.5, 6); c.closePath(); c.fillStyle = mm.col.acc; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); c.setTransform(1, 0, 0, 1, 0, 0);
    const t = (room ? room.t + ' · ' : '') + (cur ? cur.b.name : eq && !(near && bd <= Math.max(eqD, 0)) ? 'Near ' + eq.t + (unit ? ' · Unit ' + unit.n : '') : near ? 'Near ' + near.b.name : unit ? 'Unit ' + unit.n + ' · ' + unit.name : zoneAt(E, N) || 'Outside'); if (mm.cap.textContent !== t) mm.cap.textContent = t; }
  $('wkm').addEventListener('click', () => { mm.full = !mm.full; inval(); });
  function wkMove(f, r) { const s = Math.sin(cam.az), c = Math.cos(cam.az), dx = s * f + c * r, dz = -c * f + s * r; [cam.x, cam.z] = WKD ? WKD.go(dx, dz) : [cam.x + dx, cam.z + dz]; lim(); wkIns(); A.unfollow(); inval(); }
  // Inside a tank one stands on the tank bottom, not on the ground under it (Ammar 24 Dec: "when i am entering the tank, i need to see how it will look like from the inside"): item key ins = [inner radius, level of the bottom].
  let wkUp = 0; function wkIns() { let z = 0; if (wk.on && M.eq.visible) for (const it of A.items) if (it.ins && Math.hypot(it.lab.x - E0 - cam.x, N0 - it.lab.y - cam.z) < it.ins[0]) { z = it.ins[1] - 100; break; } if (z !== wkUp) { wk.h += z - wkUp; wkUp = z; } }
  function wkHud(force) { const h = wk.h - wkUp, t = 'Eye level ' + (h >= 0 ? '+' : '') + h.toFixed(1) + ' m'; if (Math.abs(h - 1.7) < 0.05 && !force) { if (performance.now() > wkHt) wkh.classList.remove('on'); return; } wkh.textContent = force || t; wkh.classList.add('on'); }
  // the mouse wheel sets the walking speed, as in a game editor (Ammar 23 Dec: "if I scroll up or down using the mouse, walking speed should increase or decrease"): up = faster, x1.25 a notch, 0.5 to 60 m/s, remembered
  let wkWh = 0; try { const v = +localStorage.getItem('gpp-wkspeed'); if (v >= 0.5 && v <= 60) wk.sp = v; } catch (_) { }
  function wkSpeed(dir) { const t = performance.now(); if (t - wkWh < 45) return; wkWh = t; /* a touchpad sends a burst of small wheel events: one step per 45 ms */
    wk.sp = clamp(wk.sp * (dir > 0 ? 1.25 : 0.8), 0.5, 60); if (Math.abs(wk.sp - 6) < 0.4) wk.sp = 6; try { localStorage.setItem('gpp-wkspeed', wk.sp.toFixed(2)); } catch (_) { }
    wkHt = t + 1600; wkh.textContent = 'Speed ' + (wk.sp < 10 ? wk.sp.toFixed(1) : wk.sp.toFixed(0)) + ' m/s'; wkh.classList.add('on'); setTimeout(() => { if (wk.on && performance.now() >= wkHt) wkHud(); }, 1700); }
  function wkStep(t) { wk.raf = 0; if (!wk.on || !on) return; const dt = Math.min(0.2, (t - wk.t) / 1000 || 0); wk.t = t; const K = wk.keys, run = K.has('ShiftLeft') || K.has('ShiftRight') ? 4 : 1;
    let f = (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0) - (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0), r = (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0); const tr = (K.has('ArrowRight') ? 1 : 0) - (K.has('ArrowLeft') ? 1 : 0), v = (K.has('KeyE') || K.has('Space') ? 1 : 0) - (K.has('KeyQ') || K.has('KeyC') ? 1 : 0) + wk.jv;
    const n = Math.hypot(f, r); if (n > 1) { f /= n; r /= n; } f *= wk.sp * run; r *= wk.sp * run;
    const jm = Math.hypot(wk.jx, wk.jy); if (jm > 0.08) { const sp = (2 + 14 * jm * jm) * wk.sp / 6; f += -wk.jy / jm * sp; r += wk.jx / jm * sp; }   // stick: slow near the middle, fast at the rim
    if (!f && !r && !tr && !v) return;
    if (tr) cam.az += tr * 1.5 * dt; if (v) { wk.h = clamp(wk.h + v * 3 * run * dt, -12, 80); wkHt = performance.now() + 1500; wkHud(); }
    if (f || r) wkMove(f * dt, r * dt); else inval();
    wk.raf = requestAnimationFrame(wkStep); }
  const wkGo = () => { if (wk.on && on && !wk.raf) { wk.t = performance.now(); wk.raf = requestAnimationFrame(wkStep); } };
  // the names of the rooms on their floors (roomnames.js, Ammar 25 Dec: "during walkthrough mode, add the name of the rooms at the floor"), loaded with the first walk
  let RMN = null, rmnP = null; function rmnLoad() { rmnP = rmnP || import('./roomnames.js' + new URL(import.meta.url).search).then(m => { RMN = m.create({ THREE, scene, renderer, camera, cam, wk, M, REC, B, E0, N0, FGL, emW, inPoly, box, inval, hidden: () => txH === 2, furniture: () => FUR, real, ppm: () => vh / (2 * Math.tan(camera.fov * Math.PI / 360)), aspect: () => vw / vh }); inval(); }).catch(e => { console.warn('room names', e); rmnP = null; }); }
  // walls stop the walker, and doors open (walkdoors.js, Ammar 26 Dec: "add colliders to the walls so the user cannot pass through them and allow the user to open doors and cross them"), loaded with the first walk
  let WKD = null, wkdP = null; function wkdLoad() { wkdP = wkdP || import('./walkdoors.js' + new URL(import.meta.url).search).then(m => { WKD = m.create({ cam, camera, M, B, REC, LVL, E0, N0, FGL, shade: faceShade, paneOf, paintRec, inval, ground: standY, eye: (x, z) => wk.h + standY(x, z), arch: () => M.ap.visible, RL: () => RL, outline: drawHl, ui: $('wkd'), say: t => { wkHt = performance.now() + 2500; wkHud(t); setTimeout(() => { if (wk.on) wkHud(); }, 2600); } });
      if (wk.on) { WKD.start(); inval(); } }).catch(e => { console.warn('walls and doors', e); wkdP = null; }); }
  $('wkd').addEventListener('click', () => { $('wkd').blur(); if (WKD) WKD.toggle(); });
  function walk(v) { v = !!v; if (v === wk.on) return; wk.keys.clear(); wk.jx = wk.jy = wk.jv = 0; wkj.firstChild.style.transform = '';
    if (v) { wk.dist0 = cam.dist; wk.pitch = 0; wk.h = 1.7; wkUp = 0; cam.dist = 25; wk.on = true; wkIns(); rmnLoad(); if (WKD) WKD.start(); else wkdLoad(); if (window.backOpen) window.backOpen('walk', () => walk(false));
      wkHt = performance.now() + 7000; wkHud(matchMedia('(hover:hover) and (pointer:fine)').matches && !root.classList.contains('tch') ? 'W A S D or arrows: move  ·  Drag: look around  ·  Shift: run  ·  Wheel: speed  ·  E / Q: up / down  ·  F: open a door  ·  Esc: leave' : 'Left stick: move  ·  Drag: look around  ·  Arrows: up / down'); setTimeout(() => { if (wk.on) wkHud(); }, 7100); }
    else { wk.on = false; if (WKD) WKD.end(); if (document.pointerLockElement === root) document.exitPointerLock(); camera.fov = FOV; cam.dist = clamp(wk.dist0, 40, 300); if (cam.tilt < 0.5) cam.tilt = 0.95; wkh.classList.remove('on'); if (window.backDone) window.backDone('walk'); }
    wkui.hidden = !v; body.classList.toggle('wlk', v); $('g3w').classList.toggle('on', v); lim(); drawHl(); inval(); }
  $('g3w').addEventListener('click', () => { $('g3w').blur(); walk(!wk.on); });
  const typing = e => { const t = e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); }, WK = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyC', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
  addEventListener('keydown', e => { if (!wk.on || !on || typing(e) || e.ctrlKey || e.metaKey || e.altKey || body.classList.contains('dvon')) return;
    if (e.key === 'Escape') { if (!$('pop').classList.contains('on')) walk(false); return; } if (e.code === 'KeyF') { if (!e.repeat && WKD) WKD.toggle(); return; } if (!WK.has(e.code)) return; if (!e.code.startsWith('Shift')) e.preventDefault(); wk.keys.add(e.code); wkGo();  }, true);   // capture: it sees the pop-up still open before the page's own Esc handler closes it
  addEventListener('keyup', e => { wk.keys.delete(e.code); });
  addEventListener('blur', () => wk.keys.clear());
  { let jp = null; const knob = wkj.firstChild, set = e => { const b = wkj.getBoundingClientRect(), R = b.width / 2; let x = (e.clientX - b.left - R) / (R * 0.62), y = (e.clientY - b.top - R) / (R * 0.62); const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } wk.jx = x; wk.jy = y; knob.style.transform = `translate(${(x * R * 0.62).toFixed(1)}px,${(y * R * 0.62).toFixed(1)}px)`; wkGo(); },
      end = e => { if (e.pointerId !== jp) return; jp = null; wk.jx = wk.jy = 0; knob.style.transform = ''; };
    wkj.addEventListener('pointerdown', e => { e.preventDefault(); if (jp != null) return; jp = e.pointerId; wkj.setPointerCapture(jp); set(e); });
    wkj.addEventListener('pointermove', e => { if (e.pointerId === jp) set(e); }); wkj.addEventListener('pointerup', end); wkj.addEventListener('pointercancel', end);
    for (const b of $('wkv').children) { const off = () => { wk.jv = 0; }; b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); wk.jv = +b.dataset.v; wkGo(); }); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); }
    wkui.addEventListener('contextmenu', e => e.preventDefault()); }

  /* ----- start ----- */
  build(); buildCtx(); if (ctx.colm) { const cm = ctx.colm.material; cm.polygonOffset = true; cm.polygonOffsetFactor = -2; cm.polygonOffsetUnits = -4; } /* the grey plan columns stay in front of a wall that is flush with them, and behind the column items */ theme(); tab(); newAdd('data', A.items.slice()); me(); msg.hidden = true;
  new ResizeObserver(() => { const r = root.getBoundingClientRect(); if (!r.width || !r.height) return; vw = r.width; vh = r.height; renderer.setSize(vw, vh, false); camera.aspect = vw / vh; ov.setAttribute('viewBox', `0 0 ${vw} ${vh}`); inval(); }).observe(root);
  new MutationObserver(() => { if (on) tab(); }).observe(body, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  // the graphics can stop while the app is open (driver, sleep, a crash of the browser's graphics part). Mostly the browser gives them back by itself; if not within 6 s of being looked at, index.html shows the flat map and says so
  const glGone = () => renderer.getContext().isContextLost(); let glT = 0; const glWait = () => { clearTimeout(glT); glT = setTimeout(() => { if (glGone() && !document.hidden && on) A.lost(); }, 6000); };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); glWait(); }); canvas.addEventListener('webglcontextrestored', () => { clearTimeout(glT); inval(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden && glGone()) glWait(); });
  const api = {
    get on() { return on; }, get lost() { return glGone(); }, cam, E0, N0, redraw: inval, lvText /* only the check scripts read this one */, lvOf: it => LVL.get(it), vol, fit, centre, me,
    // the drawn shape of one item for the site camera view (ar.js), a foundation without the blinding and fill under it: its triangles (pos, sh from vertex v0, vn of them, pv = where each solid of P ends), box and levels. null for steel frames
    shape(it) { const r = REC.get(it); if (!r || r.fr) return null; const n = it.ly ? r.P.findIndex(s => s.ly) : -1; return { pos: B[r.k].pos, sh: B[r.k].sh, v0: r.v0, vn: n > 0 ? r.pv[n - 1] - r.v0 : r.vn, P: n > 0 ? r.P.slice(0, n) : r.P, pv: r.pv, bb: r.bb, L: LVL.get(it) }; },
    show() { on = true; wk.keys.clear(); const r = root.getBoundingClientRect(); if (r.width) { vw = r.width; vh = r.height; renderer.setSize(vw, vh, false); camera.aspect = vw / vh; ov.setAttribute('viewBox', `0 0 ${vw} ${vh}`); } if (!wk.on) fromMap(); /* a walker stays where it stood */ tab(); me(); inval(); },
    hide() { if (!on) return; on = false; toMap(); },
    walk, get walking() { return wk.on; }, wk, look, get real() { return real(); },
    paint(it) { for (const x of it.m || [it]) { const r = REC.get(x); if (r) paintRec(r); } inval(); },
    sel() { drawHl(); }, ls() { root.classList.toggle('lasso', !!A.lassoOn); drawHl(); }, labs() { inval(); }, pin: pinAt,
    _dbg: { A, REC, LVL, M, B, ctx, names, pick, proj, place, scene, camera, renderer, get FUR() { return FUR; }, furAt, get DIS() { return DIS; }, disAt, get RL() { return RL; }, get GRA() { return GRA; }, get GRW() { return GRW; }, get FEN() { return FEN; }, get GRT() { return GRT; }, get RMN() { return RMN; }, get WKD() { return WKD; }, get NEW() { return NEW; }, get lid() { return lidX; } }
  };
  window.__g3 = api;                                           // handle for checks from the console
  return api;
}
