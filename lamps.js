// GPP Work · 3D tab, Realistic look: the light of the fixtures.
// (Ammar 25 Dec: "make lighting fixture actually light the scene using their design intensity".) Loaded by m3dreal.js when the All layer is first drawn in the Realistic look; every other view never needs it.
//
// Inside: a light map per building, worked out on the device from the fixtures in dis.enc, so a fixture that is added or moved there changes the light by itself.
//  - The building is cut into cells of 0.3 x 0.3 m and 0.5 m high. For every cell the light (lux) that falls on a face looking east, west, south, north, up and down is added up over all fixtures of the room:
//    light output x maintenance factor, spread by the kind of fixture, by the square of the distance, and only where the fixture is in sight (the room map of m3dreal.js, 10 cm cells; doors count as closed).
//  - Then the light that ceiling, walls and floor throw back, as in the lighting calculation of the project: reflectances 0.70 / 0.50 / 0.20, maintenance factor 0.80.
//  - A room with a calculated average on the lighting drawing (DESIGN) is brought to exactly that average at its working height. Rooms without one get what their fixtures give (LM).
//  - The shader reads the map in two texture fetches, however many fixtures there are.
// Outside (after dark only, the drawings give outdoor lighting a photocell): door canopies, wall lights, the masts of the camp and the poles of the perimeter. A coarse grid over the site names the few lights that reach each square; they are added up per pixel.
//
// The eye: in a room the picture is as bright as an eye that has got used to it finds it (a 100 lux corridor is dimmer than a 500 lux office, but not five times), within one picture the ratios are true.

/* ---------- design values ---------- */
// calculated average, all lights on (lux), and the height it is calculated at (m over the floor): tables on 144642 rev 03 sheet 3 (Fire Station) and 144643 rev 01 sheet 3 (Logistics). at: a point [E, N] for one of the parts of a room item
const DESIGN = [
  ['FS-R-02', 338, 0.85], ['FS-R-03', 306, 0.85, 'Changing Room'], ['FS-R-03', 279, 0.85, 'Shower Area'], ['FS-R-03', 262, 0, 'Toilet'], ['FS-R-04', 618, 0.85], ['FS-R-05', 465, 0.85], ['FS-R-06', 581, 0.85], ['FS-R-07', 260, 0.85], ['FS-R-08', 166, 0], ['FS-R-09', 283, 0], ['FS-R-10', 374, 0.85],
  ['LOG-R-01', 201, 0], ['LOG-R-02', 139, 0], ['LOG-R-03', 281, 0.85], ['LOG-R-04', 468, 0.85], ['LOG-R-05', 200, 0], ['LOG-R-06', 545, 0.85], ['LOG-R-07', 680, 0.85], ['LOG-R-08', 696, 0.85], ['LOG-R-09', 337, 0.85], ['LOG-R-10', 338, 0.85], ['LOG-R-11', 162, 0], ['LOG-R-12', 265, 0.85]];
const MF = 0.8, RHO = [0.7, 0.5, 0.2];                                      // maintenance factor; ceiling, walls, floor
const LM = { panel: 123, panels: 123, down: 118, batten: 141, highbay: 155, flood: 155, bulk: 118, wlight: 141 };   // lumen per watt. The drawings print the watts only: these values are worked back from the 23 rooms of DESIGN (they agree within about 10 percent per kind); bulkhead as the down light, wall light as the linear light
const DIM = 90;                                                             // lux in rooms where no fixture is drawn, and over the false ceilings: enough to see them
const C = 0.1, S = 3, HX = C * S, HY = 0.5;                                 // cell of the room map, cells of it per cell here, size and height of a cell
const EYE = [500, 0.95, 0.42], T = x => EYE[1] * Math.pow(Math.max(x, 3) / EYE[0], EYE[2]);   // brightness on the screen of a surface at the average light of the room one stands in

/* ---------- fixtures as points of light: [east, height, south, axis east, up, south, lumen, n, u] ; I = lm ((1 - u) (n + 1) / 2 pi cos^n + u / 4 pi) ---------- */
export function sources(t, p) {
  const k = t[0], w = parseFloat(t[5]) || 0, lm = (LM[k] || 0) * w, a = p[3] * Math.PI / 180, fe = Math.sin(a), fs = Math.cos(a), y = p[4] / 1000, o = (q, h, ax, n, u, f = 1, side = 0) => [p[1] + fe * q + fs * side, y + h, -p[2] + fs * q - fe * side, ...ax, lm * f, n, u], DN = [0, -1, 0];
  if (!lm) return [];
  switch (k) {
    case 'panel': case 'panels': return [o(0, -t[3] / 1000, DN, 1, 0)];
    case 'down': return [o(0, -0.02, DN, 2, 0)];
    case 'batten': return [-0.4, 0, 0.4].map(s => o(0, 0, DN, 1, 0.12, 1 / 3, s));
    case 'highbay': return [o(0, 0, DN, 2, 0)];
    case 'flood': return [o(0.25, -0.12, [fe * 0.82, -0.572, fs * 0.82], 2, 0)];           // looks down by 35 degrees
    case 'wlight': return [o(0.12, -0.04, [fe * 0.45, -0.893, fs * 0.45], 1, 0.2)];
    case 'bulk': return [(t[7] || [])[0] ? o(0, -0.12, DN, 1, 0.1) : o(0.14, 0, [fe, 0, fs], 1, 0.2)]; }
  return []; }

// share of the light that one of two equal parallel rectangles a x b, h apart, sends straight to the other
function facing(a, b, h) { const x = a / h, y = b / h, p = 1 + x * x, q = 1 + y * y; return Math.max(0, Math.min(1, 2 / (Math.PI * x * y) * (0.5 * Math.log(p * q / (p + y * y)) + x * Math.sqrt(q) * Math.atan(x / Math.sqrt(q)) + y * Math.sqrt(p) * Math.atan(y / Math.sqrt(p)) - x * Math.atan(x) - y * Math.atan(y)))); }

const inside = (r, e, n) => { let q = false; for (let i = 0, k = r.length - 1; i < r.length; k = i++) if ((r[i][1] > n) !== (r[k][1] > n) && e < r[i][0] + (n - r[i][1]) / (r[k][1] - r[i][1]) * (r[k][0] - r[i][0])) q = !q; return q; };
/* ---------- the light map of one building or floor, in steps ----------
   v: {m: room map {x0, y0, w, h, a, in, out}, top(id): false ceiling over the floor or 0, L: points of light (height over the floor), K: number of layers, slabs: [{r: ring of plant points, z0, z1}] over the floor, part: rings of partitions that the room map does not have, want: [{e, n, lux, h}]} */
export function* solve(v, half) {
  const { m, K } = v, W = m.w, nx = Math.ceil(W / S), nz = Math.ceil(m.h / S), N = nx * nz, big = m.w * m.h, yk = k => (k + 0.5) * HY;
  const blk = new Uint8Array(big); for (let i = 0; i < big; i++) blk[i] = m.in[i] ? 1 : 0;                                   // 0 open, 1 wall, 2 under an upper floor slab, 3 wall under it
  for (const r of v.part || []) for (let j = 0, x0 = Math.min(...r.map(p => p[0])), x1 = Math.max(...r.map(p => p[0])); j < m.h; j++) { const n = m.y0 - (j + 0.5) * C; for (let i = Math.max(0, Math.floor((x0 - m.x0) / C)); i < Math.min(W, (x1 - m.x0) / C + 1); i++) if (inside(r, m.x0 + (i + 0.5) * C, n)) blk[j * W + i] = 1; }
  // gaps up to 0.8 m between two walls are not openings: there a column stands, or a wall was traced a little short
  const close = (n, len, at) => { for (let j = 0; j < n; j++) for (let i = 0, was = -99; i < len; i++) if (blk[at(j, i)] === 1) { if (i - was > 1 && i - was < 10) for (let k = was + 1; k < i; k++) blk[at(j, k)] = 1; was = i; } }; close(m.h, W, (j, i) => j * W + i); close(W, m.h, (i, j) => j * W + i);
  let st = null, sb = null; for (const s of v.slabs || []) { st = st || new Float32Array(big); sb = sb || new Float32Array(big); let e0 = 1e9, e1 = -1e9, n0 = 1e9, n1 = -1e9; for (const p of s.r) { e0 = Math.min(e0, p[0]); e1 = Math.max(e1, p[0]); n0 = Math.min(n0, p[1]); n1 = Math.max(n1, p[1]); }
    for (let j = Math.max(0, Math.floor((m.y0 - n1) / C)); j < Math.min(m.h, (m.y0 - n0) / C); j++) for (let i = Math.max(0, Math.floor((e0 - m.x0) / C)); i < Math.min(W, (e1 - m.x0) / C); i++) { const c = j * W + i; if (m.a[c] === m.out && !m.in[c]) continue; blk[c] = blk[c] === 1 ? 3 : 2; st[c] = s.z1; sb[c] = s.z0; } }
  if (st) { const put = (c, o) => { blk[c] = blk[c] === 1 ? 3 : 2; st[c] = st[o]; sb[c] = sb[o]; }, join = (n, len, at) => { for (let j = 0; j < n; j++) for (let i = 0, sl = -99, wl = -99; i < len; i++) { const b = blk[at(j, i)]; if (b > 1) { if (i - sl > 1 && i - sl < 10) for (let k = sl + 1; k < i; k++) put(at(j, k), at(j, sl)); else if (sl < wl && i - wl < 7) for (let k = wl + 1; k < i; k++) put(at(j, k), at(j, i)); sl = i; } else if (b) { if (sl > wl && i - sl < 7) for (let k = sl + 1; k < i; k++) put(at(j, k), at(j, sl)); wl = i; } } }; join(m.h, W, (j, i) => j * W + i); join(W, m.h, (i, j) => j * W + i); }   // the joint between two slabs and the strip beside the outside wall are no holes
  const mid = c => (Math.min(m.h - 1, ((c / nx) | 0) * S + 1)) * W + Math.min(W - 1, (c % nx) * S + 1);                      // the cell of the room map in the middle of a cell here
  const ok = new Uint8Array(N), low = new Float32Array(N).fill(1e3), dk = new Float32Array(N); for (let c = 0; c < N; c++) { const q = mid(c); if (blk[q] > 1) { dk[c] = st[q]; low[c] = sb[q]; } if (blk[q] & 1 || m.a[q] === m.out) continue; ok[c] = 1; const t = v.top(m.a[q]); if (t) low[c] = Math.min(low[c], t); }
  // rooms: cells joined where no wall stands between them; node c + N: the space over an upper floor slab
  const id = new Int32Array(2 * N).fill(-1), R = [], wall = (a, b) => { const p = mid(a), q = mid(b), s = (q - p) / S; for (let i = 1; i < S; i++) if (blk[p + s * i] & 1) return true; return false; };
  for (let s = 0; s < 2 * N; s++) { if (id[s] >= 0 || !(s < N ? ok[s] : dk[s - N])) continue; const r = { cells: [], lm: 0, per: 0 }, Q = [s], go = b => { if (id[b] < 0) { id[b] = R.length; Q.push(b); } }; id[s] = R.length;
    while (Q.length) { const a = Q.pop(), c = a % N, x = c % nx, z = (c / nx) | 0; r.cells.push(a); for (const [d, in_] of [[1, x < nx - 1], [-1, x > 0], [nx, z < nz - 1], [-nx, z > 0]]) { const b = c + d; if (a >= N) { if (in_ && dk[b]) go(b + N); else if (in_ && ok[b]) go(b); else r.per += HX; continue; } if (in_ && !dk[c] && dk[b]) go(b + N); if (in_ && ok[b] && !wall(c, b)) go(b); else r.per += HX; } } R.push(r); }
  yield;
  const E = new Float32Array(N * K * 6), at = (x, y, z) => { const i = Math.floor(x / HX), j = Math.floor(z / HX); let b = -1, bd = 1e9; for (let q = -2; q < 3; q++) for (let p = -2; p < 3; p++) { const a = i + p, d = j + q, c = d * nx + a; if (a < 0 || d < 0 || a >= nx || d >= nz || !(ok[c] || dk[c] && y > dk[c])) continue; const e = Math.hypot((a + 0.5) * HX - x, (d + 0.5) * HX - z); if (e < bd) { bd = e; b = c; } } return b < 0 ? -1 : dk[b] && y > dk[b] ? b + N : b; };
  // sight from a light to the column of cells at (bx, bz): the lowest height that is seen, or never. A light under a slab is stopped by every wall; one beside or over it looks over the rooms under the slab
  function sight(ax, ay, az, bx, bz, under) { const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), n = Math.ceil(L / 0.11); let z = -1e9, free = false; for (let i = 1; i < n; i++) { const t = i / n, c = Math.floor((az + dz * t) / C) * W + Math.floor((ax + dx * t) / C), b = blk[c]; if (!b || under && b === 2) { free = true; continue; } if (!free && t * L < 0.4) continue; if (under || b === 1) return 1e9; const q = ay + (st[c] - ay) / t; if (q > z) z = q; } return z; }
  let work = 0;
  for (const l of v.L) { const ax = l[0] - m.x0, az = l[2] + m.y0, ay = l[1], a = at(ax, ay, az); if (a < 0) { v.lost = (v.lost || 0) + 1; continue; } const r = id[a], und = a < N && !!dk[a], P = l[6] * MF, kn = P * (1 - l[8]) * (l[7] + 1) / (2 * Math.PI), ku = P * l[8] / (4 * Math.PI), rad = Math.max(6, Math.min(26, Math.sqrt((kn + ku) / 0.5))); R[r].lm += P; R[r].any = true; if (ay > v.rf - 0.1) R[r].tall = true; R[r].rho = R[r].rho || l[9];
    const i0 = Math.max(0, Math.floor((ax - rad) / HX)), i1 = Math.min(nx - 1, Math.floor((ax + rad) / HX)), j0 = Math.max(0, Math.floor((az - rad) / HX)), j1 = Math.min(nz - 1, Math.floor((az + rad) / HX));
    for (let j = j0; j <= j1; j++) { for (let i = i0; i <= i1; i++) { const c = j * nx + i, lo = ok[c] && id[c] === r, hi = dk[c] && id[c + N] === r; if (!lo && !hi) continue; const bx = (i + 0.5) * HX, bz = (j + 0.5) * HX, x = ax - bx, z = az - bz, h2 = x * x + z * z; if (h2 > rad * rad) continue; const see = sight(ax, ay, az, bx, bz, und); work++; if (see > 1e8) continue;
        for (let k = 0; k < K; k++) { let yy = yk(k); if (yy < low[c] ? !lo : !(hi && yy > dk[c])) { if (!lo || yy > low[c] + HY) continue; yy = low[c] - 0.04; } /* the layer that lies just over a ceiling holds the light right under it */ if (yy < see) continue; const y = ay - yy, d2 = h2 + y * y + 0.02, d = Math.sqrt(d2), cs = -(x * l[3] + y * l[4] + z * l[5]) / d, I = (cs > 0 ? kn * (l[7] === 1 ? cs : Math.pow(cs, l[7])) : 0) + ku; if (I <= 0) continue; const q = I / (d2 * d), o = (k * N + c) * 6; if (x > 0) E[o] += q * x; else E[o + 1] -= q * x; if (z > 0) E[o + 2] += q * z; else E[o + 3] -= q * z; if (y > 0) E[o + 4] += q * y; else E[o + 5] -= q * y; } }
      if (work > 1500) { work = 0; yield; } } }
  // the light thrown back: three surfaces (ceiling, walls, floor) of each room, then a little more of it where more light falls (spread by about 2 m)
  const first = a => a < N ? 0 : Math.ceil(dk[a - N] / HY - 0.5), last = a => { const c = a % N; if (a >= N) return K - 1; return Math.min(K - 1, Math.ceil(low[c] / HY - 0.5) - 1); }, oo = (a, k) => (k * N + a % N) * 6;
  const near = new Float32Array(2 * N), tmp = new Float32Array(2 * N);
  for (const r of R) { const n = r.cells.length, A = n * HX * HX; let ff = 0, fc = 0, hc = 0; for (const a of r.cells) { const k0 = first(a), k1 = Math.max(k0, last(a)), f = E[oo(a, k0) + 4]; near[a] = f; ff += f; fc += E[oo(a, k1) + 5]; hc += Math.min(low[a % N] < 900 && a < N ? low[a % N] : v.high, v.high) - (a < N ? 0 : dk[a - N]); }
    hc = Math.max(2, hc / n); ff /= n; fc /= n; r.area = A; r.h = hc; const half_ = r.per / 2, dc = half_ * half_ / 4 - A, s1 = dc > 0 ? half_ / 2 + Math.sqrt(dc) : Math.sqrt(A), s2 = A / s1, Aw = Math.max(1, r.per * hc), fw = Math.max(0, r.lm - (ff + fc) * A) / Aw, F = facing(s1, s2, hc), Fw = Math.min(0.5, A * (1 - F) / Aw); let c = fc, w = fw, f = ff;
    // twice: as the calculation of the project does it, for the lux; and with the finishes the rooms have here, for how it is shared between ceiling, walls and floor
    const back = q => { let c = fc, w = fw, f = ff; for (let i = 0; i < 60; i++) { const c1 = fc + F * q[2] * f + (1 - F) * q[1] * w, f1 = ff + F * q[0] * c + (1 - F) * q[1] * w, w1 = fw + Fw * (q[0] * c + q[2] * f) + (1 - 2 * Fw) * q[1] * w; c = c1; f = f1; w = w1; } return [c - fc, w - fw, f - ff]; }; r.back = back(RHO); r.look = back(r.rho || RHO); r.ff = ff; }
  yield;
  for (let g = 0; g < 16; g++) { for (const r of R) if (r.any && r.cells.length > 30) for (const a of r.cells) { const c = a % N; let s = near[a], n = 1; for (const d of [1, -1, nx, -nx]) { const b = c + d; if (b < 0 || b >= N) continue; for (const q of [b, b + N]) if (id[q] === id[a]) { s += near[q]; n++; } } tmp[a] = s / n; } for (const r of R) if (r.any && r.cells.length > 30) for (const a of r.cells) near[a] = tmp[a]; if (g & 1) yield; }
  // average at the working height, against the calculated one of the drawing
  for (const r of R) { r.avg = (h, back = r.back) => { let s = 0, n = 0; for (const a of r.cells) { const c = a % N, x = c % nx; if (a >= N || !(id[a + 1] === id[a] && id[a - 1] === id[a] && id[a + nx] === id[a] && id[a - nx] === id[a])) continue; const t = Math.max(0, h / HY - 0.5), k = Math.min(K - 2, Math.floor(t)), u = t - k; s += E[oo(a, k) + 4] * (1 - u) + E[oo(a, k + 1) + 4] * u + back[2] * (r.ff ? 0.4 + 0.6 * near[a] / r.ff : 1); n++; } return n ? s / n : 0; }; }
  for (const w of v.want || []) { const a = at(w.e - m.x0, w.h + 0.5, m.y0 - w.n), r = a < 0 ? null : R[id[a]]; if (!r || !r.any || r.want) continue; r.want = w; r.raw = r.avg(w.h); }
  for (const r of R) { if (!r.any) { r.lux = DIM; continue; } const h = r.want ? r.want.h : 0.85; r.raw = r.avg(h) || r.ff + r.back[2]; r.lux = r.want ? r.want.lux : r.raw; r.f = r.lux / (r.avg(h, r.look) || r.ff + r.look[2]); }
  yield;
  /* two textures: [east, west, south, north] and [up, down, weight, weight in a hall]: a face that looks east gets what comes from the east, and so on. Cells inside walls count next to nothing and repeat their neighbours */
  const A1 = new Uint16Array(N * K * 4), B1 = new Uint16Array(N * K * 4), one = half(1), few = half(0.02), room = new Int16Array(2 * N).fill(-1); for (let a = 0; a < 2 * N; a++) room[a] = id[a];
  const F = new Float32Array(N * 6), W1 = new Uint8Array(N), hall = new Uint8Array(N);                                       // hall: a room that is higher than the flat roof of the building (steel halls)
  for (let k = 0; k < K; k++) { const y = yk(k); F.fill(0); W1.fill(0); hall.fill(0);
    for (let c = 0; c < N; c++) { const up = dk[c] && y > dk[c]; if (!up && !ok[c]) continue; W1[c] = 1; const o = c * 6, a = up ? c + N : c, r = R[id[a]]; if (r.tall) hall[c] = 1; const q = Math.min(k, Math.max(first(a), last(a))); if (!r.any || k > q + 1) { F[o] = F[o + 1] = F[o + 2] = F[o + 3] = DIM * 0.9; F[o + 4] = DIM; F[o + 5] = DIM * 0.8; continue; }
      const e = oo(a, q), g = r.ff ? 0.4 + 0.6 * near[a] / r.ff : 1; for (let i = 0; i < 4; i++) F[o + i] = (E[e + i] + r.look[1] * g) * r.f; F[o + 4] = k > q && a < N ? DIM : (E[e + 4] + r.look[2] * g) * r.f; F[o + 5] = (E[e + 5] + r.look[0] * g) * r.f; }
    for (let pass = 1; pass < 3; pass++) for (let c = 0; c < N; c++) { if (W1[c]) continue; let n = 0; const o = c * 6, x = c % nx; for (const d of [x ? -1 : 0, x < nx - 1 ? 1 : 0, c >= nx ? -nx : 0, c < N - nx ? nx : 0]) { if (!d || !W1[c + d] || W1[c + d] > pass) continue; n++; if (hall[c + d]) hall[c] = 1; for (let i = 0; i < 6; i++) F[o + i] += F[(c + d) * 6 + i]; } if (n) { for (let i = 0; i < 6; i++) F[o + i] /= n; W1[c] = pass + 1; } }
    for (let c = 0; c < N; c++) { const t = W1[c]; if (!t) continue; const o = c * 6, p = (k * N + c) * 4, s = t === 1 ? 1 : 0.02; for (let i = 0; i < 4; i++) A1[p + i] = half(Math.min(F[o + i], 3e4) * s); B1[p] = half(Math.min(F[o + 4], 3e4) * s); B1[p + 1] = half(Math.min(F[o + 5], 3e4) * s); B1[p + 2] = t === 1 ? one : few; if (hall[c]) B1[p + 3] = B1[p + 2]; }
    if (k & 1) yield; }
  v.nx = nx; v.nz = nz; v.R = R; v.room = room; v.dk = dk; v.N = N; v.A = A1; v.B = B1; v.at = at; return v; }

/* H: {THREE, renderer, scene, camera, cam, wk, U: shared uniforms of m3dreal.js, MAPS, IX, FIN, codeOf, bldLevels, D, A, E0, N0, FGL, inval} */
export function create(H) {
  const { THREE, renderer, scene, camera, wk, U, MAPS, IX, FIN, codeOf, finishOf, bldLevels, D, A, E0, N0, FGL, inval } = H, half = THREE.DataUtils.toHalfFloat;
  const VOL = []; let dis = null, busy = null, eye = 0, last = 0, off = false;

  // share of the light that the finishes of a room throw back: ceiling, walls, floor. Part of floor and walls is taken by furniture, doors, shelves
  const lum = f => { const c = f && f[1] ? [1, 3, 5].map(j => (parseInt(f[1].slice(j, j + 2), 16) / 255) ** 2.2) : [0.5, 0.5, 0.5]; return Math.max(0.1, Math.min(0.75, (0.21 * c[0] + 0.72 * c[1] + 0.07 * c[2]) * 0.85)); };
  /* ----- what is lit: one volume per building, one more per upper floor with fixtures ----- */
  function plan(d) { VOL.length = 0; const by = new Map(); for (const g of d.B) { if (!g.p.length) continue; for (const p of g.p) { const t = d.T[p[0]]; if (!LM[t[0]] || p[5] & 2) continue; const rm = g.rm && g.rm[p[8]] && A.byId ? A.byId(g.rm[p[8]]) : null, upper = rm && rm.ty === 'AXT' && rm.sol ? rm : null, key = g.b + (upper ? '|' + (upper.fg || 1) : ''); if (!by.has(key)) by.set(key, { b: g.b, f: g.f, P: [], rooms: new Set() }); const e = by.get(key); e.P.push([t, p, rm, g.f]); if (upper) e.rooms.add(upper); } }
    for (const [key, e] of by) { const b = (D.arch || []).find(x => x.name === e.b), code = codeOf(e.b), i = IX.get(code); if (!b) continue; const v = { key, slabs: [], want: [] }; let f0;
      if (e.rooms.size) { const all = [...e.rooms].map(r => r.sol[0]), P = all.flatMap(s => s.r[0]), x0 = Math.min(...P.map(p => p[0])) - 0.5, y0 = Math.max(...P.map(p => p[1])) + 0.5, w = Math.ceil((Math.max(...P.map(p => p[0])) + 0.5 - x0) / C), h = Math.ceil((y0 + 0.5 - Math.min(...P.map(p => p[1]))) / C), m = { x0, y0, w, h, a: new Uint8Array(w * h).fill(1), in: new Uint8Array(w * h).fill(128), out: 0 }; f0 = Math.max(...all[0].z);
        for (const s of all) for (let j = 0; j < h; j++) { const n = y0 - (j + 0.5) * C, xs = []; for (const r of s.r) for (let a = 0, q = r.length - 1; a < r.length; q = a++) if ((r[a][1] > n) !== (r[q][1] > n)) xs.push(r[a][0] + (n - r[a][1]) / (r[q][1] - r[a][1]) * (r[q][0] - r[a][0])); xs.sort((p, q) => p - q); for (let a = 0; a + 1 < xs.length; a += 2) for (let c = Math.max(0, Math.ceil((xs[a] - x0) / C - 0.5)); c < w && x0 + (c + 0.5) * C < xs[a + 1]; c++) m.in[j * w + c] = 0; }
        Object.assign(v, { m, mi: -1, top: () => 0 }); }
      else { if (i == null) continue; f0 = bldLevels(b).ffl; v.m = MAPS[i]; v.mi = i; v.top = q => { const o = FIN[q]; return o && o.top ? o.top - 0.1 - f0 : 0; }; v.part = A.items.filter(q => q.ty === 'AWL' && q.sol && q.bn === e.b && /artition/.test(q.nm || '') && !/ubicle/.test(q.nm)).flatMap(q => q.g.filter(g => g.k === 'p').map(g => g.p)); for (const s of A.items) if (s.ty === 'SLB' && s.z && s.bn === e.b && s.z[0] - f0 > 2) for (const g of s.g) if (g.k === 'p') v.slabs.push({ r: g.p, z0: s.z[0] - f0, z1: s.z[1] - f0 }); }
      v.f0 = f0; v.L = e.P.flatMap(([t, p, rm, f]) => { const o = rm && finishOf(code, rm.nm), u = o ? [lum(o.ce), lum(o.w), lum(o.fl)] : null; return sources(t, p).map(q => (q[1] += f - f0, q[9] = u, q)); }); const hi = Math.max(...v.L.map(l => l[1])); v.high = hi + 1; v.K = Math.max(5, Math.ceil((hi + 0.9) / HY)); v.rf = v.mi < 0 ? 1e3 : U.uRf.value[v.mi] + FGL - f0; v.slabs = v.slabs.filter(s => s.z1 < hi);
      // where a room of the table has its fixtures; the parts of one room item are told apart by the fixtures in them
      for (const w of DESIGN) { const Q = e.P.filter(q => q[2] && q[2].id === w[0]).map(q => q[1]); if (!Q.length) continue; if (w[3]) { v.parts = v.parts || {}; (v.parts[w[0]] = v.parts[w[0]] || { Q, w: [] }).w.push(w); continue; } const lowest = Q.reduce((a, q) => q[4] < a[4] ? q : a); for (const q of Q) if (q[4] === lowest[4]) v.want.push({ e: q[1], n: q[2], lux: w[1], h: w[2], id: w[0] }); }
      for (const k in v.parts || {}) { const { Q, w } = v.parts[k]; for (const q of Q) { const n = PART[k] ? PART[k](q[1], q[2]) : 0; if (w[n]) v.want.push({ e: q[1], n: q[2], lux: w[n][1], h: w[n][2], id: k + ' ' + w[n][3] }); } }
      const m = v.m; v.box = [m.x0 - E0, f0 - FGL, N0 - m.y0, m.x0 - E0 + Math.ceil(m.w / S) * HX, f0 - FGL + v.K * HY, N0 - m.y0 + Math.ceil(m.h / S) * HX]; VOL.push(v); } }
  const PART = { 'FS-R-03': (e, n) => n > 1494.05 ? e > 1085.4 ? 2 : 1 : 0 };

  /* ----- working it out, a few milliseconds at a time ----- */
  const chan = new MessageChannel(); let job = null, slice = 7; chan.port1.onmessage = () => { if (!job) return; const t = performance.now(); try { let r; do r = job.g.next(); while (!r.done && performance.now() - t < slice); job.ms += performance.now() - t; if (r.done) { const v = job.v; v.ms = Math.round(job.ms); job = null; ready(v); } else chan.port2.postMessage(0); } catch (e) { console.warn('lamps', e); job.v.bad = true; job = null; } };
  const tex3 = (d, v) => { const t = new THREE.Data3DTexture(d, v.nx, v.nz, v.K); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t; };
  function ready(v) { v.done = true; v.w = 0; v.t = performance.now(); inval(); }
  const free = v => { if (v.ta) { v.ta.dispose(); v.tb.dispose(); v.ta = v.tb = null; } v.done = false; v.A = v.B = null; };
  const far = (v, p) => { const b = v.box; return Math.hypot(Math.max(b[0] - p.x, 0, p.x - b[3]), Math.max(b[1] - p.y, 0, p.y - b[4]), Math.max(b[2] - p.z, 0, p.z - b[5])); };
  const slot = [null, null], none = U.uLA0.value;
  renderer.domElement.addEventListener('webglcontextrestored', () => { put(0, null); put(1, null); for (const v of VOL) free(v); inval(); });   // the maps lived on the graphics card only: work them out again
  function put(i, v) { slot[i] = v; const a = U['uLA' + i], b = U['uLB' + i]; if (!v) { a.value = b.value = none; U.uLW.value.setComponent(i, 0); return; } if (!v.ta) { v.ta = tex3(v.A, v); v.tb = tex3(v.B, v); v.A = v.B = null; } a.value = v.ta; b.value = v.tb; U.uLO.value[i].set(v.box[0], v.box[1], v.box[2]); U.uLZ.value[i].set(1 / (v.box[3] - v.box[0]), 1 / (v.box[4] - v.box[1]), 1 / (v.box[5] - v.box[2])); U.uLM.value[i] = v.mi; }
  // the room at a point of the 3D view: its average light, or 0
  function roomAt(p) { for (const v of slot) { if (!v || far(v, p) > 0) continue; const x = p.x - v.box[0], z = p.z - v.box[2], y = p.y - v.box[1], a = v.at(x, y, z); if (a >= 0) return v.R[v.room[a]]; } return null; }

  /* ----- outside: fixtures on the buildings (dis.enc) and the poles of the Early Works, after dark ----- */
  // light output of the floodlights as printed on 140035 rev 01: 110.6 W on the 10 m poles, 234 W on the masts of the camp, beam NEMA 7 x 6. The drawings of the perimeter poles print none: taken the same as the 10 m poles of the camp
  const POLE = 13345, MAST = 37774, BEAM = 3, CELL = 8, YARD = 0.03;       // YARD: brightness of a lux outside at night, when the eye has got used to the dark
  let yard = null, yardOf = '', glow = null; const TW = 64;
  function outside() { const Y = [], lean = down => { const a = down * Math.PI / 180; return [Math.cos(a), Math.sin(a)]; }, put = (e, n, y, ax, kind, I, ex, tilt, reach, size) => Y.push({ x: e - E0, y, z: N0 - n, ax, kind, I, ex, tilt, reach, size });
    for (const g of dis.B) for (const p of g.p) if (p[5] & 2) for (const q of sources(dis.T[p[0]], p)) { const I = q[6] * MF * (q[7] + 1) / (2 * Math.PI); put(q[0], -q[2], q[1] + g.f - FGL, [q[3], q[4], q[5]], 0, I, q[7], [1, 0], Math.max(8, Math.min(45, Math.sqrt(I / 0.8))), 0.3); }
    const P = A.items.filter(i => /^EW-(PL|CL)-\d+$/.test(i.id) && i.lab).map(i => { const n = /with (one|two|\d+) flood/.exec(i.info || ''), z = /top EL\.([\d.]+)/.exec(i.info || ''); return { e: i.lab.x, n: i.lab.y, k: n ? { one: 1, two: 2 }[n[1]] || +n[1] : 2, z: (z ? +z[1] : FGL + 0.3) - FGL }; }), beam = POLE * MF * (BEAM + 1) / (2 * Math.PI);
    for (const p of P) { if (p.k > 2) { const t = lean(30); let s = 0; for (let i = 0; i < 400; i++) { const a = (i + 0.5) / 400 * Math.PI, c = Math.sin(a) * t[0] + Math.cos(a) * t[1]; if (c > 0) s += Math.pow(c, BEAM) * Math.sin(a) * 2 * Math.PI * Math.PI / 400; } put(p.e, p.n, p.z + 15.82, [0, 0, 0], 2, p.k * MAST * MF / s, BEAM, t, 85, 0.9); }   // masts: aimed at 60 degrees from straight down, as printed
      else if (p.k === 1) { const c = Math.SQRT1_2; put(p.e + 0.55, p.n, p.z + 10.1, [c, -c, 0], 0, beam, BEAM, [1, 0], 45, 0.6); }
      else { let q = null, d = 1e9; for (const o of P) if (o !== p) { const x = Math.hypot(o.e - p.e, o.n - p.n); if (x < d) { d = x; q = o; } } const ew = q && Math.abs(q.e - p.e) > Math.abs(q.n - p.n); put(p.e, p.n, p.z + 10.1, ew ? [0, 0, 1] : [1, 0, 0], 1, beam, BEAM, lean(45), 45, 0.6); } }   // two floodlights looking across the wall that runs from pole to pole
    if (!Y.length) return null; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const l of Y) { x0 = Math.min(x0, l.x - l.reach); x1 = Math.max(x1, l.x + l.reach); z0 = Math.min(z0, l.z - l.reach); z1 = Math.max(z1, l.z + l.reach); }
    const nx = Math.ceil((x1 - x0) / CELL), nz = Math.ceil((z1 - z0) / CELL), rows = Math.ceil(Y.length / TW), dl = new Float32Array(TW * 3 * rows * 4), dg = new Float32Array(nx * 2 * nz * 4), by = Array.from({ length: nx * nz }, () => []);
    // what a light gives (lux, towards it) at the ground x, z beside it: the eight strongest of a square are kept; the same sum as outside() in m3dreal.js
    const shine = (l, x, z) => { const d = Math.sqrt(x * x + z * z + l.y * l.y + 0.02), t = (l.kind === 0 ? l.ax[0] * x - l.ax[1] * l.y + l.ax[2] * z : (l.kind === 1 ? Math.abs(l.ax[0] * x + l.ax[2] * z) : Math.hypot(x, z)) * l.tilt[0] + l.y * l.tilt[1]) / d; return t > 0 ? l.I * Math.pow(t, l.ex) / (d * d) : 0; };
    Y.forEach((l, i) => { const o = ((i / TW | 0) * TW * 3 + (i % TW) * 3) * 4; dl.set([l.x, l.y, l.z, l.reach, ...l.ax, l.kind, l.I, l.ex, ...l.tilt], o); for (let j = Math.floor((l.z - l.reach - z0) / CELL); j <= Math.floor((l.z + l.reach - z0) / CELL); j++) for (let k = Math.floor((l.x - l.reach - x0) / CELL); k <= Math.floor((l.x + l.reach - x0) / CELL); k++) { if (j < 0 || k < 0 || j >= nz || k >= nx) continue; const ex = Math.max(Math.abs((k + 0.5) * CELL + x0 - l.x) - CELL / 2, 0), ez = Math.max(Math.abs((j + 0.5) * CELL + z0 - l.z) - CELL / 2, 0), d2 = ex * ex + ez * ez; if (d2 >= l.reach * l.reach) continue; let w = 0; for (const [u, v] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]) w = Math.max(w, shine(l, (k + u) * CELL + x0 - l.x, (j + v) * CELL + z0 - l.z)); if (w > 0.01) by[j * nx + k].push([w, i]); } });
    let over = 0; by.forEach((L, c) => { if (L.length > 8) over++; L.sort((a, b) => b[0] - a[0]).slice(0, 8).forEach((q, k) => { dg[((c / nx | 0) * nx * 2 + (c % nx) * 2) * 4 + k] = q[1] + 1; }); });
    const t = (d, w, h) => { const x = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); x.minFilter = x.magFilter = THREE.NearestFilter; x.needsUpdate = true; return x; };
    if (yard) { yard.a.dispose(); yard.b.dispose(); } if (glow) { scene.remove(glow); glow.geometry.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Y.flatMap(l => [l.x, l.y, l.z])), 3)); g.setAttribute('sz', new THREE.BufferAttribute(new Float32Array(Y.map(l => l.size)), 1));
    glow = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uOn: { value: 0 }, uPx: { value: 500 }, uHz: U.uHz }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute float sz; uniform float uPx, uHz; varying float vA; void main(){ vec4 p=viewMatrix*vec4(position,1.); float d=length(p.xyz); p.xyz*=max(1.-.7/d,.2); gl_Position=projectionMatrix*p; float s=sz*3.2*uPx/max(d,1.); gl_PointSize=clamp(s,3.,110.); vA=min(1.,.35+s*.12)*exp(-d*d*uHz*.5); }', fragmentShader: 'precision highp float; uniform float uOn; varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.; if(r>1.) discard; float a=pow(1.-r,2.6)*.55+smoothstep(.30,.10,r)*.75; gl_FragColor=vec4(vec3(1.,.965,.88)*a*vA*uOn,1.); }' })); glow.frustumCulled = false; glow.renderOrder = 1001; glow.visible = false; scene.add(glow);
    return { a: t(dg, nx * 2, nz), b: t(dl, TW * 3, rows), Y, n: Y.length, over, box: [x0, z0, 1 / CELL] }; }
  // photocell: on when the daylight has gone down to dusk
  function dusk() { const am = U.uAm.value.y, on = wk.on ? Math.max(0, Math.min(1, (0.62 - am) / 0.17)) : 0; if (on > 0) { const k = A.byId && A.byId('EW-PL-001') ? 'ew' : 'no'; if (!yard || yardOf !== k) { yard = outside(); yardOf = k; if (yard) { U.uOG.value = yard.a; U.uOL.value = yard.b; U.uOB.value.set(...yard.box, 0); } } }
    if (glow) { glow.visible = on > 0; glow.material.uniforms.uOn.value = on; glow.material.uniforms.uPx.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); } return on; }

  const api = {
    // before every picture of the All layer in the Realistic look. d: the data of dis.js
    tick(d, active) { const now = performance.now(), dt = Math.min(0.2, (now - last) / 1000); last = now; slice = Math.max(7, Math.min(40, dt * 250)); /* a slow device: a little more between two pictures, else it never ends */ if (!active || off) { if (slot[0] || slot[1]) { put(0, null); put(1, null); } U.uLE.value.set(0, 0, 0); if (glow) glow.visible = false; return; }
      if (d !== dis) { dis = d; for (const v of VOL) free(v); put(0, null); put(1, null); plan(d); yardOf = ''; }
      const p = camera.position, reach = wk.on ? 70 : 260, Q = VOL.filter(v => !v.bad).map(v => [far(v, p), v]).filter(q => q[0] < reach).sort((a, b) => a[0] - b[0]).slice(0, 2); let more = false;
      if (!job) for (const [, v] of Q) if (!v.done) { const old = VOL.filter(o => o.done && !slot.includes(o)); if (old.length > 1) free(old[0]); job = { v, g: solve(v, half), ms: 0 }; chan.port2.postMessage(0); break; }
      for (let i = 0; i < 2; i++) if (slot[i] && !Q.some(q => q[1] === slot[i])) put(i, null); for (const [, v] of Q) if (v.done && !slot.includes(v)) { const i = slot.indexOf(null); if (i >= 0) { v.w = 0; put(i, v); } }
      for (let i = 0; i < 2; i++) { const v = slot[i]; if (!v) continue; if (v.w < 1) { v.w = Math.min(1, v.w + dt / 0.6); more = v.w < 1 || more; } U.uLW.value.setComponent(i, v.w); }
      const r = wk.on ? roomAt(p) : null, lux = r ? r.lux : 300, want = Math.log(T(lux) / lux); eye = eye === 0 || !wk.on ? want : Math.abs(want - eye) < 0.004 ? want : (more = true, eye + (want - eye) * (1 - Math.exp(-dt / 0.35)));
      const on = dusk(); U.uLE.value.set(slot[0] || slot[1] ? Math.exp(eye) : 0, yard ? on * YARD : 0, on); api.lux = lux;
      api.settled = !more; if (more) inval(); },
    lux: 300, settled: false, roomAt, VOL, get busy() { return !!job; }, plan, get slots() { return slot; }, get yard() { return yard; }
  };
  return api;
}
