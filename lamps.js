// GPP Work · 3D tab, Realistic look: the fixtures light what is around them, at their design intensity.
// Ammar 25 Dec: "make lighting fixture actually light the scene using their design intensity". 26 Dec: "make all lighting fixure light their surrounding using the design intensity like we did before, only not with the
// realisic light simulation that cause the app to crash". So this is made to cost the graphics chip next to nothing:
//  - The light is worked out ONCE, by the processor, a few milliseconds at a time, and kept in small flat pictures (8 bit): uLi for the rooms (20 cm cells, laid out like the room map uMap of m3dreal.js), uLo and uLp for outside (1 m cells).
//    The shaders only look it up, once or twice for each point (roomL and yard in m3dreal.js). No loop over lamps, no 3D pictures, no light thrown back step by step, no daylight, nothing drawn again while the view stands still.
//  - A light that is switched off (D.off of dis.js, Ammar 26 Dec: "allow me to switch lights on and off using the related switch") is taken out of the numbers that are kept for its building, and its room is written again (relight in solve): some 50 ms of the processor, once.
//  - If the graphics stop while this light is shown, it is left out on that device from then on (guard, below).
// It comes from the fixtures in dis.enc, so a fixture that is added or moved there changes the light by itself. A new kind needs a line in LM (lumens per watt) and in sources(); one that stands on a platform also in ABOVE.
//
// Rooms: every fixture gives its light output x maintenance factor, spread by its kind, by the square of the distance, and only where it is in sight on the room map. What ceiling, walls and floor throw back is one even value for each room (reflectances
//   0.70 / 0.50 / 0.20 and maintenance factor 0.80, as in the lighting calculation of the project). A room with a calculated average on its lighting drawing (DESIGN) is brought to exactly that average at its working height, the others get what their fixtures give.
//   uLi: light on a floor, on a wall (both as roots of half the brightness), and which way the light on the walls comes from (east-west, north-south: -2 to 2 times the wall light). One height only; the ceiling gets a share of the two.
// Outside, after dark only (the drawings give outdoor lighting a photocell): wall and canopy lights, street lights, the poles and masts of the Early Works, the lights of the plant units.
//   uLo: lamps over the ground: light on the ground, the way it comes from, height of the lamps. uLp: lamps over platforms: light on the platforms, height of the lowest and the highest lamp here.
//
// Brightness: a 100 lux corridor is dimmer than a 500 lux office, but not five times (T); within a room the ratios are true.

/* ---------- design values ---------- */
// calculated average, all lights on (lux), and the height it is calculated at (m over the floor): tables on 144642 rev 03 sheet 3 (Fire Station) and 144643 rev 01 sheet 3 (Logistics)
const DESIGN = [
  ['FS-R-02', 338, 0.85], ['FS-R-03', 306, 0.85, 'Changing Room'], ['FS-R-03', 279, 0.85, 'Shower Area'], ['FS-R-03', 262, 0, 'Toilet'], ['FS-R-04', 618, 0.85], ['FS-R-05', 465, 0.85], ['FS-R-06', 581, 0.85], ['FS-R-07', 260, 0.85], ['FS-R-08', 166, 0], ['FS-R-09', 283, 0], ['FS-R-10', 374, 0.85],
  ['LOG-R-01', 201, 0], ['LOG-R-02', 139, 0], ['LOG-R-03', 281, 0.85], ['LOG-R-04', 468, 0.85], ['LOG-R-05', 200, 0], ['LOG-R-06', 545, 0.85], ['LOG-R-07', 680, 0.85], ['LOG-R-08', 696, 0.85], ['LOG-R-09', 337, 0.85], ['LOG-R-10', 338, 0.85], ['LOG-R-11', 162, 0], ['LOG-R-12', 265, 0.85],
  // 26 Dec: 144640 (Lab), 144641 (Maintenance Workshop), 144644 (Chemical Storage), 144645 (Waste Storage), 144646 (Canteen) and 144660 (Telecom), all rev 01, sheet 3
  ['LAB-R-01', 211, 0], ['LAB-R-02', 342, 0.85], ['LAB-R-03', 209, 0], ['LAB-R-04', 588, 0.85], ['LAB-R-05', 539, 0.85], ['LAB-R-06', 540, 0.85], ['LAB-R-07', 327, 0.85], ['LAB-R-08', 511, 0.85], ['LAB-R-09', 503, 0.85], ['LAB-R-10', 352, 0], ['LAB-R-11', 283, 0], ['LAB-R-12', 276, 0.85], ['LAB-R-13', 327, 0.85], ['LAB-R-14', 206, 0], ['LAB-R-15', 276, 0.85], ['LAB-R-16', 275, 0.85],
  ['MW-R-01', 249, 0.85], ['MW-R-02', 315, 0.85], ['MW-R-03', 253, 0.85], ['MW-R-04', 272, 0.85], ['MW-R-05', 254, 0.85], ['MW-R-06', 346, 0.85], ['MW-R-07', 238, 0.85], ['MW-R-08', 293, 0.85], ['MW-R-09', 189, 0], ['MW-R-10', 142, 0], ['MW-R-11', 229, 0.85], ['MW-R-12', 275, 0.85], ['MW-R-14', 229, 0.85], ['MW-R-15', 229, 0.85], ['MW-R-16', 240, 0], ['MW-R-17', 240, 0], ['MW-R-18', 240, 0], ['MW-R-19', 240, 0], ['MW-R-22', 351, 0.85], ['MW-R-23', 209, 0.85], ['MW-R-24', 308, 0.85], ['MW-R-25', 301, 0.85], ['MW-R-26', 313, 0.85], ['MW-R-27', 234, 0.85], ['MW-R-28', 296, 0.85],
  ['MW-2F-R-01', 615, 0.85], ['MW-2F-R-02', 217, 0.85], ['MW-2F-R-04', 539, 0.85], ['MW-2F-R-05', 501, 0.85], ['MW-2F-R-06', 222, 0], ['MW-2F-R-07', 613, 0.85], ['MW-2F-R-08', 626, 0.85], ['MW-2F-R-09', 537, 0.85], ['MW-2F-R-10', 529, 0.85],
  ['CHEM-R-01', 315, 0.85], ['CHEM-R-02', 306, 0.85], ['CHEM-R-03', 232, 0.85], ['CHEM-R-04', 119, 0], ['CHEM-R-05', 322, 0.85], ['CHEM-R-06', 323, 0.85], ['CHEM-R-07', 322, 0.85], ['CHEM-R-08', 323, 0.85], ['CHEM-R-09', 330, 0.85], ['CHEM-R-10', 303, 0.85], ['CHEM-R-11', 384, 0.85], ['CHEM-R-12', 384, 0.85], ['CHEM-R-13', 383, 0.85], ['CHEM-R-14', 386, 0.85],
  ['WST-R-01', 356, 0.85], ['WST-R-02', 355, 0.85],
  ['CAN-R-01', 294, 0.85], ['CAN-R-03', 408, 0.85], ['CAN-R-04', 267, 0.85], ['CAN-R-05', 308, 0.85], ['CAN-R-06', 315, 0.85], ['CAN-R-07', 750, 0.85], ['CAN-R-08', 513, 0.85], ['CAN-R-09', 517, 0.85], ['CAN-R-10', 475, 0.85], ['CAN-R-11', 517, 0.85], ['CAN-R-12', 196, 0], ['CAN-R-13', 510, 0.85], ['CAN-R-14', 472, 0.85], ['CAN-R-16', 675, 0.85], ['CAN-R-21', 457, 0.85], ['CAN-R-22', 213, 0.85], ['CAN-R-23', 215, 0.85], ['CAN-R-24', 216, 0.85], ['CAN-R-02', 227, 0], ['CAN-R-30', 219, 0], ['CAN-R-15', 222, 0], ['CAN-R-26', 272, 0], ['CAN-R-18', 228, 0], ['CAN-R-20', 342, 0], ['CAN-R-19', 332, 0], ['CAN-R-27', 245, 0], ['CAN-R-28', 258, 0], ['CAN-R-17', 246, 0.85], ['CAN-R-25', 203, 0.85], ['CAN-R-29', 256, 0.85],
  ['TEL-R-01', 302, 0.85]];
const MF = 0.8, RHO = [0.7, 0.5, 0.2];                                      // maintenance factor; ceiling, walls, floor
// lumen per watt. The drawings print the watts only: these values are worked back from the rooms of DESIGN (they agree within about 10 percent per kind); bulkhead as the down light, wall light and the linear lights of the plant as the linear light, street light as the 10 m pole of 140035 (110.6 W, 13,345 lm), flood and high bay lights of the plant as the high bay
const LM = { panel: 123, panels: 123, down: 118, batten: 141, highbay: 155, flood: 155, bulk: 118, wlight: 141, street: 121, exlin: 141, exflood: 155, tpole: 155, exbay: 155 };
const ABOVE = { exlin: 2.6, exbay: 4, exflood: 5, tpole: 7 };                // how high these hang over the floor or platform they light (m), others 3; a lamp much higher than this over the ground stands on a platform
const DIM = 90;                                                             // lux in rooms where no fixture is drawn: enough to see them
const YARD = 0.03;                                                          // brightness of a lux outside at night, when the eye has got used to the dark
const T = x => 0.95 * Math.pow(Math.max(3, Math.min(x, 550)) / 500, 0.42);  // brightness on the screen of a surface at the average light of its room
const C = 0.1, HS = 1.5, FGL = 100;                                         // cell of the room map; height at which the light on the walls is taken; level of y = 0

/* ---------- fixtures as points of light: [east, height, south, axis east, up, south, lumen, n, u] ; I = lm ((1 - u) (n + 1) / 2 pi cos^n + u / 4 pi) ; n < 0: a ring of beams, axis: [out, down] ---------- */
export function sources(t, p) {
  const k = t[0], w = parseFloat(t[5]) || 0, lm = (LM[k] || 0) * w, a = p[3] * Math.PI / 180, fe = Math.sin(a), fs = Math.cos(a), y = p[4] / 1000, o = (q, h, ax, n, u, f = 1, side = 0) => [p[1] + fe * q + fs * side, y + h, -p[2] + fs * q - fe * side, ...ax, lm * f, n, u], DN = [0, -1, 0], F35 = [fe * 0.82, -0.572, fs * 0.82];
  if (!lm) return [];
  switch (k) {
    case 'panel': case 'panels': return [o(0, -t[3] / 1000, DN, 1, 0)];
    case 'down': return [o(0, -0.02, DN, 2, 0)];
    case 'batten': return [-0.4, 0, 0.4].map(s => o(0, 0, DN, 1, 0.12, 1 / 3, s));
    case 'exlin': return [o(0.3, 0, DN, 1, 0.12)];
    case 'highbay': case 'exbay': return [o(0, 0, DN, 2, 0)];
    case 'flood': case 'exflood': return [o(0.25, -0.12, F35, 2, 0)];                                 // looks down by 35 degrees
    case 'tpole': { const [, m = 3, g = 0] = t[7] || []; return Array.from({ length: m }, (_, i) => { const b = a + (i - (m - 1) / 2) * g * Math.PI / 180; return [p[1] + Math.sin(b) * 0.45, y + t[3] / 1000, -p[2] + Math.cos(b) * 0.45, Math.sin(b) * 0.82, -0.572, Math.cos(b) * 0.82, lm / m, 2, 0]; }); }   // m heads, g degrees apart, each 35 degrees down
    case 'street': return [o(1.25, t[3] / 1000, [fe * 0.17, -0.985, fs * 0.17], 1, 0)];               // the head is turned up by 10 degrees
    case 'wlight': return [o(0.12, -0.04, [fe * 0.45, -0.893, fs * 0.45], 1, 0.2)];
    case 'bulk': return [(t[7] || [])[0] ? o(0, -0.12, DN, 1, 0.1) : o(0.14, 0, [fe, 0, fs], 1, 0.2)]; }
  return []; }

// share of the light that one of two equal parallel rectangles a x b, h apart, sends straight to the other
function facing(a, b, h) { const x = a / h, y = b / h, p = 1 + x * x, q = 1 + y * y; return Math.max(0, Math.min(1, 2 / (Math.PI * x * y) * (0.5 * Math.log(p * q / (p + y * y)) + x * Math.sqrt(q) * Math.atan(x / Math.sqrt(q)) + y * Math.sqrt(p) * Math.atan(y / Math.sqrt(p)) - x * Math.atan(x) - y * Math.atan(y)))); }
// the cells of a map (corner x0, y0 = north, w x h cells of c metres) inside the rings: fn(cell)
function raster(m, c, rings, fn) { let lo = 1e9, hi = -1e9; for (const r of rings) for (const p of r) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
  for (let j = Math.max(0, Math.floor((m.y0 - hi) / c)); j < m.h && j <= Math.ceil((m.y0 - lo) / c); j++) { const n = m.y0 - (j + 0.5) * c, xs = []; for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) if ((r[i][1] > n) !== (r[k][1] > n)) xs.push(r[i][0] + (n - r[i][1]) / (r[k][1] - r[i][1]) * (r[k][0] - r[i][0]));
    xs.sort((p, q) => p - q); for (let i = 0; i + 1 < xs.length; i += 2) for (let k = Math.max(0, Math.ceil((xs[i] - m.x0) / c - 0.5)); k < m.w && m.x0 + (k + 0.5) * c < xs[i + 1]; k++) fn(j * m.w + k); } }
const root = v => Math.round(Math.sqrt(Math.min(2, Math.max(0, v)) / 2) * 255), way = v => Math.round((Math.max(-2, Math.min(2, v)) + 2) / 4 * 255);   // how brightness and direction are written in a picture

/* ---------- the rooms of one building or floor, in steps ----------
   v: {m: room map {x0, y0, w, h, in, ax, ay}, ceil(cell): height of the false ceiling over the floor or 0, L: points of light (height over the floor), slabs: [{r: ring of plant points, z0, z1}] over the floor, part: rings of partitions that the room map does not have,
   want: [{e, n, lux, h}], rf: height of the flat roof over the floor, f0: level of the floor}. Fills v.out: 4 bytes for each cell of 20 cm, v.tall: cells of halls, higher than the flat roof: height of the lamps over y = 0 in 0.1 m */
export function* solve(v) {
  const { m } = v, W = m.w, HX = 2 * C, nx = Math.ceil(W / 2), nz = Math.ceil(m.h / 2), N = nx * nz, big = W * m.h, blk = new Uint8Array(big); let work = 0;
  for (let i = 0; i < big; i++) blk[i] = m.in[i] ? 1 : 0; for (const r of v.part || []) raster(m, C, [r], c => { blk[c] = 1; });
  // gaps up to 0.8 m between two walls are not openings: there a column stands, or a wall was traced a little short
  const close = (n, len, at) => { for (let j = 0; j < n; j++) for (let i = 0, was = -99; i < len; i++) if (blk[at(j, i)]) { if (i - was > 1 && i - was < 10) for (let k = was + 1; k < i; k++) blk[at(j, k)] = 1; was = i; } }; close(m.h, W, (j, i) => j * W + i); yield; close(W, m.h, (i, j) => j * W + i); yield;
  let sb = null, st = null; for (const s of v.slabs || []) { sb = sb || new Float32Array(big); st = st || new Float32Array(big); raster(m, C, [s.r], c => { sb[c] = s.z0; st[c] = s.z1; }); }
  // rooms: cells of 20 cm without a wall in them, joined
  const id = new Int32Array(N).fill(-1), ok = new Uint8Array(N), rim = new Uint8Array(N), R = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const p = 2 * j * W + 2 * i, x = 2 * i + 1 < W ? 1 : 0, z = 2 * j + 1 < m.h ? W : 0; const c = j * nx + i; ok[c] = blk[p] || blk[p + x] || blk[p + z] || blk[p + x + z] || !v.room(p) ? 0 : 1; rim[c] = v.room(p) || v.room(p + x) || v.room(p + z) || v.room(p + x + z) ? 1 : 0; }
  for (let s = 0; s < N; s++) { if (id[s] >= 0 || !ok[s]) continue; const r = { cells: [], lm: 0, per: 0 }, Q = [s]; id[s] = R.length; while (Q.length) { const c = Q.pop(), x = c % nx, z = (c / nx) | 0; r.cells.push(c); for (const [d, in_] of [[1, x < nx - 1], [-1, x > 0], [nx, z < nz - 1], [-nx, z > 0]]) { const b = c + d; if (!in_ || !ok[b]) { r.per += HX; continue; } if (id[b] < 0) { id[b] = R.length; Q.push(b); } } } R.push(r); if ((work += r.cells.length) > 2e4) { work = 0; yield; } }
  const at = (x, z) => { const i = Math.floor(x / HX), j = Math.floor(z / HX); let b = -1, bd = 1e9; for (let q = -3; q < 4; q++) for (let p = -3; p < 4; p++) { const a = i + p, d = j + q, c = d * nx + a; if (a < 0 || d < 0 || a >= nx || d >= nz || !ok[c]) continue; const e = Math.hypot((a + 0.5) * HX - x, (d + 0.5) * HX - z); if (e < bd) { bd = e; b = c; } } return b; };
  // every fixture of a room of the table has a vote (one that hangs on a wall can be taken for the room behind it)
  for (const w of v.want || []) { const a = at(w.e - m.x0, m.y0 - w.n), r = a < 0 ? null : R[id[a]]; if (!r) continue; const q = r.votes = r.votes || new Map(), k = (q.get(w.id) || [0])[0] + 1; q.set(w.id, [k, w]); if (!r.most || k > r.most) { r.most = k; r.want = w; } }
  // in sight: no wall between the light and a cell, nor an upper floor that the light stands over
  function sees(ax, ay, az, bx, bz) { const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), n = Math.ceil(L / 0.11); let free = false; for (let i = 1; i < n; i++) { const t = i / n, c = Math.floor((az + dz * t) / C) * W + Math.floor((ax + dx * t) / C); if (sb && sb[c] && ay > sb[c] && ay * (1 - t) + t > sb[c]) return false; if (!blk[c]) { free = true; continue; } if (free || t * L > 0.4) return false; } return true; }
  const up = new Float32Array(N), side = new Float32Array(N), vx = new Float32Array(N), vz = new Float32Array(N);
  // light l added to the cells that it reaches (sg 1), or taken away again (-1); gives its room
  function* shine(l, sg) { const ax = l[0] - m.x0, az = l[2] + m.y0, ay = l[1], a = at(ax, az); if (a < 0) { v.lost = (v.lost || 0) + 1; return null; } if (st) { const c = Math.min(m.h - 1, ((a / nx) | 0) * 2) * W + (a % nx) * 2; if (st[c] && ay > st[c]) return null; } /* it stands on an upper floor that has no map */ const r = R[id[a]], P = l[6] * MF * sg, nn = l[7], kn = P * (1 - l[8]) * (nn + 1) / (2 * Math.PI), ku = P * l[8] / (4 * Math.PI), rad = Math.max(6, Math.min(26, Math.sqrt(Math.abs(kn + ku) / 0.5))), h = r.want ? r.want.h : 0.85; r.lm += P; r.on = (r.on || 0) + sg; r.any = true; r.hi = Math.max(r.hi || 0, ay);
    const g = r.cells.length > 9000 ? 2 : 1, i0 = Math.max(0, Math.floor((ax - rad) / HX / g)), i1 = Math.min(Math.ceil(nx / g) - 1, Math.floor((ax + rad) / HX / g)), j0 = Math.max(0, Math.floor((az - rad) / HX / g)), j1 = Math.min(Math.ceil(nz / g) - 1, Math.floor((az + rad) / HX / g));   // in a hall one look for 2 x 2 cells
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { let q = -1; for (let d = 0; d < g && q < 0; d++) for (let e = 0; e < g; e++) { const x = i * g + e, z = j * g + d; if (x < nx && z < nz && id[z * nx + x] === id[a]) { q = z * nx + x; break; } } if (q < 0) continue; const ex = ax - (i + 0.5) * g * HX, ez = az - (j + 0.5) * g * HX; if (ex * ex + ez * ez > rad * rad) continue; work += 1 + Math.hypot(ex, ez); if (!sees(ax, ay, az, ((q % nx) + 0.5) * HX, (((q / nx) | 0) + 0.5) * HX)) continue;
      for (let d = 0; d < g; d++) for (let e = 0; e < g; e++) { const cx = i * g + e, cz = j * g + d, c = cz * nx + cx; if (cx >= nx || cz >= nz || id[c] !== id[a]) continue; const x = ax - (cx + 0.5) * HX, z = az - (cz + 0.5) * HX, h2 = x * x + z * z + 0.02;
        for (const s of [0, 1]) { const y = ay - (s ? HS : h), d2 = h2 + y * y, dd = Math.sqrt(d2), cs = -(x * l[3] + y * l[4] + z * l[5]) / dd, f = ((cs > 0 ? kn * (nn === 1 ? cs : Math.pow(cs, nn)) : 0) + ku) / (d2 * dd); if (s) { side[c] += f * (Math.abs(x) + Math.abs(z)) / 4; vx[c] += f * x / 2; vz[c] += f * z / 2; } else if (y > 0) up[c] += f * y; } }
      if (work > 6000) { work = 0; yield; } } return r; }
  for (const l of v.L) yield* shine(l, 1);
  // the light thrown back: ceiling, walls and floor of each room, one value each
  function back(r) { if (!r.any) { r.lux = DIM; return; } if (!r.on) { for (const c of r.cells) up[c] = side[c] = vx[c] = vz[c] = 0; r.lm = 0; r.back = [0, 0, 0]; return; } const n = r.cells.length, A = n * HX * HX, H = Math.max(2, Math.min(r.hi, v.ceil(r.cells[n >> 1]) || r.hi)); let ff = 0; for (const c of r.cells) ff += up[c]; ff /= n;
    const hp = r.per / 2, dc = hp * hp / 4 - A, s1 = dc > 0 ? hp / 2 + Math.sqrt(dc) : Math.sqrt(A), Aw = Math.max(1, r.per * H), fw = Math.max(0, r.lm - ff * A) / Aw, F = facing(s1, A / s1, H), Fw = Math.min(0.5, A * (1 - F) / Aw); let c = 0, w = fw, f = ff; for (let i = 0; i < 60; i++) { const c1 = F * RHO[2] * f + (1 - F) * RHO[1] * w, f1 = ff + F * RHO[0] * c + (1 - F) * RHO[1] * w, w1 = fw + Fw * (RHO[0] * c + RHO[2] * f) + (1 - 2 * Fw) * RHO[1] * w; c = c1; f = f1; w = w1; } r.back = [c, w - fw, f - ff]; if (r.f) return;   // with some lights off the room keeps the scale of all its lights
    // average at the working height, half a metre off the walls as in the calculation, against the calculated one of the drawing
    let s = 0, k = 0; const deep = d => { s = k = 0; for (const c of r.cells) { const x = c % nx, z = (c / nx) | 0; if (x < d || z < d || x >= nx - d || z >= nz - d || id[c - d] !== id[c] || id[c + d] !== id[c] || id[c - d * nx] !== id[c] || id[c + d * nx] !== id[c]) continue; s += up[c]; k++; } return k; }; deep(2) || deep(0); r.avg = s / k + r.back[2]; r.area = A; r.lux = r.want ? r.want.lux : r.avg; r.f = T(r.lux) / r.avg; r.tall = r.hi > v.rf - 0.1; }
  for (const r of R) { back(r); if ((work += r.cells.length) > 2e4) { work = 0; yield; } }
  // the picture; the cells in the walls (the half of a wall that belongs to the room) take the light of the cells beside them
  function* draw() { const G = new Float32Array(N * 4), done = new Uint8Array(N), out = new Uint8Array(N * 4), tall = new Uint8Array(N), dim = T(DIM);
  for (let c = 0; c < N; c++) { if (!ok[c]) continue; const r = R[id[c]], o = c * 4; done[c] = 1; if (r.tall) tall[c] = Math.max(1, Math.min(254, Math.round((r.hi + v.f0 - FGL) * 10))); if (!r.any) { G[o] = dim; G[o + 1] = dim * 0.9; continue; } G[o] = (up[c] + r.back[2]) * r.f; G[o + 1] = (side[c] + r.back[1]) * r.f; G[o + 2] = vx[c] * r.f; G[o + 3] = vz[c] * r.f; }
  yield;
  for (let pass = 1; pass < 4; pass++) for (let c = 0; c < N; c++) { if (done[c] || !rim[c]) continue; const x = c % nx, o = c * 4; let n = 0; for (const d of [x ? -1 : 0, x < nx - 1 ? 1 : 0, c >= nx ? -nx : 0, c < N - nx ? nx : 0]) { if (!d || !done[c + d] || done[c + d] > pass) continue; n++; if (tall[c + d]) tall[c] = tall[c + d]; for (let i = 0; i < 4; i++) G[o + i] += G[(c + d) * 4 + i]; } if (n) { for (let i = 0; i < 4; i++) G[o + i] /= n; done[c] = pass + 1; } }
  for (let c = 0; c < N; c++) { if (!done[c]) continue; const o = c * 4, s = Math.max(1e-4, G[o + 1]); out[o] = root(G[o]); out[o + 1] = Math.max(14, root(s)); out[o + 2] = way(G[o + 2] / s); out[o + 3] = way(G[o + 3] / s); }
  v.out = out; v.tall = tall; }
  yield* draw();
  // lights switched on or off: Q [[light, 1 or -1]]
  v.relight = function* (Q) { const S = new Set(); for (const [l, sg] of Q) { const r = yield* shine(l, sg); if (r) S.add(r); } S.forEach(back); yield; yield* draw(); };
  v.nx = nx; v.nz = nz; v.R = R; v.id = id; v.at = at; return v; }

/* H: {THREE, renderer, scene, camera, U: shared uniforms of m3dreal.js, LT: the picture uLi {d, w, h}, XT: the index uLx {d, at(e, n) -> cell}, RF: height of the flat roof of each building, MAPS, IX, FIN, codeOf, bldLevels, D, A, E0, N0, inval} */
export function create(H) {
  const { THREE, renderer, scene, camera, U, LT, XT, RF, MAPS, IX, FIN, codeOf, bldLevels, D, A, E0, N0, inval } = H, VOL = []; let dis = null, loft = null, yard = null, yardOf = '', glow = null;

  /* ----- guard: if the graphics stop while this light is shown, or the app ends in the seconds after it was first drawn, the light stays out on this device for 7 days ----- */
  const KEY = 'gpp-lamps', mem = { get: () => { try { return localStorage.getItem(KEY) || ''; } catch (_) { return ''; } }, set: v => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (_) { } } }, out = () => mem.set('off ' + Date.now());
  let state = mem.get(), off = false, lit = false; if (state === 'start') { out(); state = mem.get(); } if (/^off/.test(state)) { if (Date.now() - +state.slice(4) < 7 * 864e5) off = true; else mem.set(''); }
  renderer.domElement.addEventListener('webglcontextlost', () => { if (lit && !document.hidden) { out(); off = true; } });
  function first() { lit = true; mem.set('start'); const end = () => { if (mem.get() === 'start') mem.set(''); }; setTimeout(end, 8000); addEventListener('pagehide', end, { once: true }); document.addEventListener('visibilitychange', end, { once: true }); }

  /* ----- what is lit: one volume per building, and the second floor of the Maintenance Workshop, which has a room map of its own ----- */
  function plan(d) { VOL.length = 0; loft = null; const by = new Map();
    for (const g of d.B) for (const p of g.p) { const t = d.T[p[0]]; if (!LM[t[0]] || p[5] & 2) continue; const rm = g.rm && g.rm[p[8]] && A.byId ? A.byId(g.rm[p[8]]) : null, upper = rm && rm.ty === 'AXT' && rm.sol, code = codeOf(g.b); if (upper && !/^MW-2F/.test(rm.id)) { if (IX.has(code)) (loft = loft || { i: IX.get(code), P: [] }).P.push(p); continue; } /* the room on the roof of Admin keeps the even light, as much of it as lamps are on */ const key = upper ? 'MW2' : code; if (!IX.has(key)) continue; if (!by.has(key)) by.set(key, { b: g.b, P: [] }); by.get(key).P.push([t, p, rm, g.f]); }
    for (const [key, e] of by) { const b = (D.arch || []).find(x => x.name === e.b), i = IX.get(key), m = MAPS[i]; if (!b) continue; const up = key === 'MW2', rm = up && e.P.find(q => q[2] && q[2].sol), f0 = up ? Math.max(...rm[2].sol[0].z) : bldLevels(b).ffl, v = { key, mi: i, m, f0, slabs: [], want: [], part: [], rf: up ? 1e3 : RF[i] + FGL - f0 };
      v.room = c => { const o = FIN[m.a[c]]; return !!(o && o.i); }; v.ceil = c => { const nx = Math.ceil(m.w / 2), o = FIN[m.a[Math.min(m.h - 1, ((c / nx) | 0) * 2) * m.w + (c % nx) * 2]]; return o && o.top ? o.top - 0.1 - f0 : 0; };
      if (up) v.part = A.items.filter(q => q.xk === 'partition' && q.bn === e.b && q.sol).flatMap(q => q.sol.map(s => s.r[0])); else { v.part = A.items.filter(q => q.ty === 'AWL' && q.sol && q.bn === e.b && /artition/.test(q.nm || '') && !/ubicle/.test(q.nm)).flatMap(q => q.g.filter(g => g.k === 'p').map(g => g.p)); for (const s of A.items) if (s.ty === 'SLB' && s.z && s.bn === e.b && s.z[0] - f0 > 2) for (const g of s.g) if (g.k === 'p') v.slabs.push({ r: g.p, z0: s.z[0] - f0, z1: s.z[1] - f0 }); }
      v.L = e.P.flatMap(([t, p, , f]) => sources(t, p).map(q => (q[1] += f - f0, q[9] = p, q))); const hi = Math.max(...v.L.map(l => l[1])); v.slabs = v.slabs.filter(s => s.z1 < hi);
      // where a room of the table has its fixtures; the parts of one room item are told apart by the fixtures in them
      const parts = {}; for (const w of DESIGN) { const Q = e.P.filter(q => q[2] && q[2].id === w[0]).map(q => q[1]); if (!Q.length) continue; if (w[3]) { (parts[w[0]] = parts[w[0]] || { Q, w: [] }).w.push(w); continue; } const lowest = Math.min(...Q.map(q => q[4])); for (const q of Q) if (q[4] === lowest) v.want.push({ e: q[1], n: q[2], lux: w[1], h: w[2], id: w[0] }); }
      for (const k in parts) { const { Q, w } = parts[k]; for (const q of Q) { const n = PART[k] ? PART[k](q[1], q[2]) : 0; if (w[n]) v.want.push({ e: q[1], n: q[2], lux: w[n][1], h: w[n][2], id: k + ' ' + w[n][3] }); } }
      v.c = [m.x0 - E0 + m.w * C / 2, N0 - m.y0 + m.h * C / 2]; VOL.push(v); } }
  const PART = { 'FS-R-03': (e, n) => n > 1494.05 ? e > 1085.4 ? 2 : 1 : 0 };
  // into the picture of all buildings
  function put(v) { const { m, nx, nz, out, tall } = v; for (let j = 0; j < nz; j++) for (let i = 0, p = j * nx * 4, o = ((m.ay / 2 + j) * LT.w + m.ax / 2) * 4; i < nx; i++, p += 4, o += 4) { if (!out[p + 1]) { if (LT.d[o + 1]) LT.d.fill(0, o, o + 4); continue; } LT.d[o] = out[p]; LT.d[o + 1] = out[p + 1]; LT.d[o + 2] = out[p + 2]; LT.d[o + 3] = out[p + 3]; } U.uLi.value.needsUpdate = true; }
  function ready(v) { const { m, nx, tall } = v; put(v);
    if (v.R.some(r => r.tall)) { if (v.key !== 'MW2') U.uLH.value[v.mi] = 1e3; for (let c = 0; c < tall.length; c++) if (tall[c]) { const o = XT.at(m.x0 + ((c % nx) + 0.5) * 2 * C, m.y0 - (((c / nx) | 0) + 0.5) * 2 * C); if (o >= 0) { XT.d[o * 4 + 1] = 255; if (XT.d[o * 4 + 3] === 255) XT.d[o * 4 + 2] = Math.min(255, tall[c]); } } U.uLx.value.needsUpdate = true; }
    v.out = v.tall = null; v.done = true; press(v); if (!next() || !drawn++) inval(); }   // a picture after the first building and one after the last, not one for each

  // lights of a building that were switched since its picture was made: at once, before other buildings; what is switched meanwhile follows
  function press(v) { if (!v.done || v.busy) return; const Q = v.L.filter(l => dis.off.has(l[9]) !== !!l.off).map(l => [l, (l.off = !l.off) ? -1 : 1]); if (!Q.length) return; v.busy = true; if (job) held.push(job); start(v, v.relight(Q), again); }
  function again(v) { put(v); v.out = v.tall = null; v.busy = false; press(v); next(); inval(); }

  /* ----- working it out, a few milliseconds at a time: the building nearest to the camera first, then outside when it is dark ----- */
  const chan = new MessageChannel(); let job = null, drawn = 0, sent = false, seen = 0; const slice = 6, held = [], post = () => { if (!sent) { sent = true; chan.port2.postMessage(0); } };
  chan.port1.onmessage = () => { sent = false; const J = job; if (!J) return; const t = performance.now(); try { let r; do r = J.g.next(); while (!r.done && performance.now() - t < slice); const q = performance.now() - t; J.ms += q; J.max = Math.max(J.max, q); if (r.done) { J.v.ms = Math.round(J.ms); J.v.max = Math.round(J.max); job = held.pop() || null; J.f(J.v); } } catch (e) { console.warn('lamps', e); J.v.bad = true; if (job === J) job = held.pop() || null; } if (job) post(); };
  const start = (v, g, f) => { job = { v, g, f, ms: 0, max: 0 }; post(); return true; };
  function next() { if (job) return true; const p = camera.position, at = v => Math.hypot(v.c[0] - p.x, v.c[1] - p.z), wait = VOL.filter(v => !v.done && !v.bad).sort((a, b) => at(a) - at(b)); if (yard && !yard.done && !yard.bad && !(wait.length && at(wait[0]) < 40)) return start(yard, outside(yard), open_); return wait.length ? start(wait[0], solve(wait[0]), ready) : false; }

  /* ----- outside ----- */
  // light output of the floodlights as printed on 140035 rev 01: 110.6 W on the 10 m poles, 234 W on the masts of the camp, beam NEMA 7 x 6. The drawings of the perimeter poles print none: taken the same as the 10 m poles of the camp
  const POLE = 13345, MAST = 37774, BEAM = 3;
  // a light outside: place, axis, kind 0 one beam, 1 two beams back to back, 2 a ring of beams; candela, exponent, tilt, reach; face: only in front of the wall it hangs on; over: it lights a platform at this height, not the ground
  function lights() { const Y = [], lean = down => { const a = down * Math.PI / 180; return [Math.cos(a), Math.sin(a)]; }, put = (e, n, y, ax, kind, I, ex, tilt, reach, size, more) => Y.push({ x: e - E0, y, z: N0 - n, ax, kind, I, ex, tilt, reach, size, ...more });
    for (const g of dis.B) for (const p of g.p) if (p[5] & 2) { const t = dis.T[p[0]], k = t[0], a = p[3] * Math.PI / 180, wall = k === 'wlight' || k === 'flood' || k === 'bulk' && !(t[7] || [])[0]; for (const q of sources(t, p)) { const I = q[6] * MF * (q[7] + 1) / (2 * Math.PI), y = q[1] + g.f - FGL, over = k === 'street' ? 0 : y - (ABOVE[k] || 3); put(q[0], -q[2], y, [q[3], q[4], q[5]], 0, I, q[7], [1, 0], Math.max(8, Math.min(over > 2.5 ? 14 : 32, Math.sqrt(I / 0.8))), k === 'street' || k === 'tpole' ? 0.5 : 0.3, { ...(wall ? { face: [Math.sin(a), Math.cos(a)] } : {}), ...(over > 2.5 ? { over } : {}) }); } }
    const P = A.items.filter(i => /^EW-(PL|CL)-\d+$/.test(i.id) && i.lab).map(i => { const n = /with (one|two|\d+) flood/.exec(i.info || ''), z = /top EL\.([\d.]+)/.exec(i.info || ''); return { e: i.lab.x, n: i.lab.y, k: n ? { one: 1, two: 2 }[n[1]] || +n[1] : 2, z: (z ? +z[1] : FGL + 0.3) - FGL }; }), beam = POLE * MF * (BEAM + 1) / (2 * Math.PI);
    for (const p of P) { if (p.k > 2) { const t = lean(30); let s = 0; for (let i = 0; i < 400; i++) { const a = (i + 0.5) / 400 * Math.PI, c = Math.sin(a) * t[0] + Math.cos(a) * t[1]; if (c > 0) s += Math.pow(c, BEAM) * Math.sin(a) * 2 * Math.PI * Math.PI / 400; } put(p.e, p.n, p.z + 15.82, [0, 0, 0], 2, p.k * MAST * MF / s, BEAM, t, 85, 0.9); }   // masts: aimed at 60 degrees from straight down, as printed
      else if (p.k === 1) { const c = Math.SQRT1_2; put(p.e + 0.55, p.n, p.z + 10.1, [c, -c, 0], 0, beam, BEAM, [1, 0], 40, 0.6); }
      else { let q = null, d = 1e9; for (const o of P) if (o !== p) { const x = Math.hypot(o.e - p.e, o.n - p.n); if (x < d) { d = x; q = o; } } const ew = q && Math.abs(q.e - p.e) > Math.abs(q.n - p.n); put(p.e, p.n, p.z + 10.1, ew ? [0, 0, 1] : [1, 0, 0], 1, beam, BEAM, lean(45), 40, 0.6); } }   // two floodlights looking across the wall that runs from pole to pole
    return Y; }
  function* outside(v) { const Y = v.Y; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const l of Y) { x0 = Math.min(x0, l.x - l.reach); x1 = Math.max(x1, l.x + l.reach); z0 = Math.min(z0, l.z - l.reach); z1 = Math.max(z1, l.z + l.reach); }
    const c = Math.max(1, (x1 - x0) / 2048, (z1 - z0) / 2048), w = Math.ceil((x1 - x0) / c), h = Math.ceil((z1 - z0) / c), N = w * h; v.w = w; v.h = h; v.box = [x0, z0, 1 / (w * c), 1 / (h * c)];
    // what stands in the way: the buildings, up to their roof
    const top = new Uint8Array(N); for (const b of D.arch || []) { const i = IX.get(codeOf(b.name)), r = i == null ? 6 : Math.min(25, RF[i] > 900 ? 6 : RF[i]); if ((b.ol || []).length) raster({ x0: x0 + E0, y0: N0 - z0, w, h }, c, b.ol, q => { top[q] = Math.ceil(r * 10); }); } yield;
    const g = { e: new Float32Array(N), x: new Float32Array(N), z: new Float32Array(N), y: new Float32Array(N) }; let work = 0, any = 0, e2 = null, lo = null, hi = null;
    for (const l of Y) { const o = l.over || 0, H1 = l.y - o; if (o && !e2) { e2 = new Float32Array(N); lo = new Uint8Array(N); hi = new Uint8Array(N); }
      for (let j = Math.max(0, Math.floor((l.z - l.reach - z0) / c)); j <= Math.min(h - 1, (l.z + l.reach - z0) / c); j++) { for (let i = Math.max(0, Math.floor((l.x - l.reach - x0) / c)); i <= Math.min(w - 1, (l.x + l.reach - x0) / c); i++) { const x = (i + 0.5) * c + x0 - l.x, z = (j + 0.5) * c + z0 - l.z, r2 = x * x + z * z; if (r2 > l.reach * l.reach) continue; if (l.face && x * l.face[0] + z * l.face[1] < -0.6 * c) continue; work++;
          const y = Math.max(H1, 0.5), d2 = r2 + y * y, d = Math.sqrt(d2), t = (l.kind === 0 ? l.ax[0] * x - l.ax[1] * y + l.ax[2] * z : (l.kind === 1 ? Math.abs(l.ax[0] * x + l.ax[2] * z) : Math.sqrt(r2)) * l.tilt[0] + y * l.tilt[1]) / d; if (t <= 0) continue; let q = l.I * Math.pow(t, l.ex) / (d2 * d); const s = 1 - (r2 / (l.reach * l.reach)) ** 2; q *= s * s; if (q * d < 0.05) continue; const k = j * w + i;
          if (o) { e2[k] += q * y; const u = Math.min(255, Math.round(l.y * 5)); lo[k] = lo[k] ? Math.min(lo[k], u) : u; hi[k] = Math.max(hi[k], u); continue; }
          if (r2 > 4) { let hid = false; const n = Math.ceil(Math.sqrt(r2) / c); for (let a = Math.ceil(1.2 / c); a < n - 1; a++) { const p = a / n, m = top[Math.floor((l.z + z * p - z0) / c) * w + Math.floor((l.x + x * p - x0) / c)]; if (m && l.y * (1 - p) * 10 < m) { hid = true; break; } } if (hid) continue; }
          g.e[k] += q * y; g.x[k] -= q * x; g.z[k] -= q * z; g.y[k] += q * y * l.y; }
        if (work > 4000) { work = 0; yield; } } }
    const d = v.d = new Uint8Array(N * 4); for (let k = 0; k < N; k++) { const e = g.e[k]; if (e > 0) { d[k * 4] = root(e * YARD); d[k * 4 + 1] = way(g.x[k] / e); d[k * 4 + 2] = way(g.z[k] / e); d[k * 4 + 3] = Math.min(255, Math.round(g.y[k] / e * 10)); any++; } else d[k * 4 + 1] = d[k * 4 + 2] = 128; if ((k & 0x3ffff) === 0x3ffff) yield; } yield;
    if (e2) { const p = v.p = new Uint8Array(N * 4); for (let k = 0; k < N; k++) { p[k * 4] = root(e2[k] * YARD); p[k * 4 + 1] = lo[k]; p[k * 4 + 2] = hi[k]; if ((k & 0x3ffff) === 0x3ffff) yield; } } v.lit = any; }
  const pic = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  function open_(v) { for (const u of [U.uLo, U.uLp]) if (u.value.image.width > 1) u.value.dispose(); U.uLo.value = pic(v.d, v.w, v.h); if (v.p) U.uLp.value = pic(v.p, v.w, v.h); U.uLR.value.set(...v.box); v.done = true; v.d = v.p = null; next();
    // a small glow on every lamp, so that a lamp is seen from afar
    if (glow) { scene.remove(glow); glow.geometry.dispose(); glow.material.dispose(); } const Y = v.Y, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Y.flatMap(l => [l.x, l.y, l.z])), 3)); g.setAttribute('sz', new THREE.BufferAttribute(new Float32Array(Y.map(l => l.size)), 1));
    glow = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uOn: { value: 0 }, uPx: { value: 500 }, uHz: U.uHz }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute float sz; uniform float uPx, uHz; varying float vA; void main(){ vec4 p=viewMatrix*vec4(position,1.); float d=length(p.xyz); p.xyz*=max(1.-.7/d,.2); gl_Position=projectionMatrix*p; float s=sz*2.4*uPx/max(d,1.); gl_PointSize=clamp(s,2.,40.); vA=min(1.,.25+s*.12)*exp(-d*d*uHz*.5); }', fragmentShader: 'precision highp float; uniform float uOn; varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.; if(r>1.) discard; float a=pow(1.-r,2.6)*.55+smoothstep(.30,.10,r)*.75; gl_FragColor=vec4(vec3(1.,.965,.88)*a*vA*uOn,1.); }' })); glow.frustumCulled = false; glow.renderOrder = 1001; glow.visible = false; scene.add(glow); inval(); }

  const api = {
    // before every picture in the Realistic look. d: the data of dis.js, null when the fixtures are not shown
    tick(d) { if (off || !d) { U.uLn.value = 0; U.uLE.value.set(0, 0); if (glow) glow.visible = false; return; } if (!lit) first();
      if (d !== dis) { dis = d; plan(d); yard = null; }
      const p = camera.position, night = Math.max(0, Math.min(1, (0.62 - U.uAm.value.y) / 0.17));   // photocell: on when the daylight has gone down to dusk
      if (night > 0) { const k = A.byId && A.byId('EW-PL-001') ? 'ew' : 'no'; if (!yard || yardOf !== k) { yardOf = k; const Y = lights(); yard = Y.length ? { Y } : { Y, done: true, none: true }; } }
      next(); if (d.off && d.ov !== seen) { seen = d.ov; VOL.forEach(press); if (loft) U.uLA.value.set(loft.i, Math.max(0.12, 0.8 * loft.P.filter(p => !d.off.has(p)).length / loft.P.length)); }
      U.uLn.value = d.off && d.off.size ? 2 : 1; const on = yard && yard.done && !yard.none ? night : 0; U.uLE.value.set(on, U.uLp.value.image.width > 1 ? 1 : 0); if (glow) { glow.visible = on > 0; glow.material.uniforms.uOn.value = on; glow.material.uniforms.uPx.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); } },
    get off() { return off; }, get busy() { return !!job; }, get VOL() { return VOL; }, get yard() { return yard; }, get glow() { return glow; }
  };
  return api;
}
