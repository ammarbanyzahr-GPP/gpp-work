// GPP Work · walls that stop the walker, and doors that open, in the walkthrough of the 3D view.
// Ammar 26 Dec: "in the walkthrough mode, add colliders to the walls so the user cannot pass through them and allow the user to open doors and cross them".
// And, later that day: "add a collider to furniture".
// Loaded by m3d.js with the first walk. It has no data of its own: walls and doors are the solids that m3d.js draws, furniture the pieces of fur.js, so a new or moved wall, door or piece needs nothing here.
//
// Walls: the walker is a circle of radius R in plan. Of the solids around it only the pieces between knee and eye count (BAND), as lines in plan; a step into a line is pushed back out of it,
//   which leaves the part of the step along the wall. So one passes over kerbs, thresholds and steps, and under lintels, and with E over a wall.
//   Solid: walls, concrete walls, parapets, columns, windows, doors, cladding, the camp, air lock and guard buildings, T walls and their gates. Not solid: equipment, tanks (one walks into them), handrails, roofs, floors, the site fence.
//   Only what the shown layer draws is solid, and nothing is while the eye is under the ground.
// Furniture: the convex outlines that fur.js gives (solid()), from shin height (SHIN) to the eye, so that one steps over a shower tray and into a shower, and passes under what hangs over the head. Where there is furniture the walker is narrower, also beside the walls (SLIM, CHAIR): people turn sideways there, and push a chair in.
//   Whoever stands where a piece appears (the furniture comes a moment after the walk begins, a tab changes, a pin of the design review lies there) is put on the nearest free place from which there is a way on.
// Doors: m3d.js marks the solids of a leaf, or of a panel of a folding wall (s.dr = {o opening, k leaf, w [hinge end, side it opens to], from the plan}). A leaf is turned, lifted or slid by moving its corners in the drawn buffers, so its colour, its glass and the taps
//   on it stay as they are. A partition can have doors of its own (toilet cubicles, freezer rooms): it.ld = the openings, dr in its solids. Doors stay open until they are closed, or until the walk ends: then the model is as it was drawn.

const R = 0.22, BAND = [-1.25, 0.1], STUB = 0.5, CELL = 4.5, STEP = 0.12, NEAR = 0.25;       // m: the walker, the band from the eye, what one steps over from the ground (floors are 0.3 above it), how far around it the walls are gathered, one step, the near plane of the camera
const SLIM = 0.15, CHAIR = 0.05, SHIN = 0.2, HEAD = 0.35;                         // m: the walker in a furnished place, and beside a chair, which gives way a little; what one steps over inside; what stands higher than this under the eye can cut the picture
const REACH = 2.2, WIDE = 4.5;                                                   // from how far a door can be opened; gates and shutters
const WALLS = new Set(['AWL', 'AWN', 'ADR', 'COL', 'PAR']), PARTS = new Set(['partition', 'inwall', 'door', 'window', 'upstand']), CAMP = new Set(['Camp building', 'Air lock building', 'Guard house', 'Transformer shed', 'T wall', 'Sliding gate']);
const ease = t => t * t * (3 - 2 * t);

export function create({ cam, camera, M, B, REC, LVL, E0, N0, FGL, shade, paneOf, paintRec, inval, ground, eye, arch, RL, outline, ui, say, fur = () => null }) {
  let ver = 0, seen = -1, solids = [], doors = [], S = [], F = [], at = null, cand = null, busy = 0, last = 0, stuck = false;

  /* ----- what is solid ----- */
  function kind(r) { const it = r.it; if (r.fr) return r.fr.some(m => m.w === 'c') ? 2 : 0; if (!r.vn) return 0;
    if (WALLS.has(it.ty) || (it.ty === 'BM' && it.rw) || (it.ty === 'AEX' && it.sh) || (it.ty === 'AXT' && PARTS.has(it.xk)) || CAMP.has(it.kn) || /^EQ-GRA-TW-/.test(it.id)) return 1; return 0; }
  function scan() { if (REC.size === seen) return; const old = new Map(); for (const d of doors) { if (!old.has(d.r)) old.set(d.r, []); old.get(d.r).push(d); } seen = REC.size; solids = []; doors = [];
    for (const r of REC.values()) { const k = kind(r); if (!k) continue; solids.push(r); if (k === 1) doors.push(...(old.get(r) || leaves(r))); } ver++; }   // the doors that are known stay as they are: they are found by their shape as drawn, and one may stand open now
  const drawn = r => M[r.k].visible || (arch() && (r.k === 'sw' || (r.k === 'sc' && !r.fr)));   // the architectural layers show concrete walls and columns as part of the plan

  /* ----- walls: the lines around the walker ----- */
  const low = (x, z, y) => Math.max(y + BAND[0], Math.min(ground(x, z) + STUB, y - 0.1));   // what the feet pass over; also for somebody who looks from lower down
  function gather(x, z, y) { const lo = low(x, z, y), hi = y + BAND[1], x0 = x - CELL, x1 = x + CELL, z0 = z - CELL, z1 = z + CELL; S = []; F = []; at = { x, z, y, ver };
    const line = (ax, az, bx, bz) => { if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (az < z0 && bz < z0) || (az > z1 && bz > z1)) return; S.push([ax, az, bx, bz]); };
    if (y < -0.2) return;
    if (fur()) fur().solid(x, z, CELL, Math.max(y - 1.5, Math.min(ground(x, z) + SHIN, y - 0.1)), hi, (p, top, q, seat) => { let a = 0, b = 0, r = 0; const n = p.length / 2; for (let i = 0; i < p.length; i += 2) { a += p[i] / n; b += p[i + 1] / n; } for (let i = 0; i < p.length; i += 2) r = Math.max(r, Math.hypot(p[i] - a, p[i + 1] - b)); F.push({ p, x: a, z: b, r, q, tall: top > y - HEAD, R: seat ? CHAIR : SLIM }); });
    for (const r of solids) { const b = r.bb; if (b[0] > x1 || b[3] < x0 || b[2] > z1 || b[5] < z0 || b[1] > hi || b[4] < lo || !drawn(r)) continue;
      if (r.fr) { for (const m of r.fr) { if (m.w !== 'c' || (m.s.h < 0.09 && m.s.b < 0.09) /* the posts of a handrail */ || m.a[0] > x1 || m.a[0] < x0 || m.a[2] > z1 || m.a[2] < z0 || Math.min(m.a[1], m.b[1]) > hi || Math.max(m.a[1], m.b[1]) < lo) continue; const h = m.s.h / 2, w = m.s.b / 2, [ux, uy] = m.up, c = [[h, w], [-h, w], [-h, -w], [h, -w]].map(([i, j]) => [m.a[0] + ux * i - uy * j, m.a[2] - uy * i - ux * j]); c.forEach((p, i) => { const q = c[(i + 1) % 4]; line(p[0], p[1], q[0], q[1]); }); } continue; }
      const pos = B[r.k].pos; let v = r.v0;
      for (let i = 0; i < r.P.length; i++) { const s = r.P[i], e = r.pv[i], a = v; v = e; if (e <= a || s.z0 - FGL > hi || s.z1 - FGL < lo) continue; if (r.off && r.off.has(i)) continue;   // off: leaves that stand open
        if (s.k === 'x' && s.rings && !s.under) { for (const g of s.rings) for (let j = 0, k = g.length - 1; j < g.length; k = j++) line(g[k][0] - E0, N0 - g[k][1], g[j][0] - E0, N0 - g[j][1]); continue; }
        for (let j = a * 3; j < e * 3; j += 9) { if (r.gap && r.gap(j / 3)) continue; const ax = pos[j], bx = pos[j + 3], cx = pos[j + 6]; if ((ax > x1 && bx > x1 && cx > x1) || (ax < x0 && bx < x0 && cx < x0)) continue; const az = pos[j + 2], bz = pos[j + 5], cz = pos[j + 8]; if ((az > z1 && bz > z1 && cz > z1) || (az < z0 && bz < z0 && cz < z0)) continue;
          const ay = pos[j + 1], by = pos[j + 4], cy = pos[j + 7]; if ((ay > hi && by > hi && cy > hi) || (ay < lo && by < lo && cy < lo)) continue; face([ax, ay, az], [bx, by, bz], [cx, cy, cz], lo, hi, line); } } } }
  // the piece of a steep triangle between two levels, seen from above: a line
  function face(a, b, c, lo, hi, line) { const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), h = Math.hypot(nx, nz), l = Math.hypot(h, ny); if (l < 1e-9 || Math.abs(ny) > 0.7 * l) return;
    const tx = -nz / h, tz = nx / h; let p = [a, b, c]; for (const [y, s] of [[lo, 1], [hi, -1]]) { const q = []; p.forEach((v, i) => { const w = p[(i + 1) % p.length], d = (v[1] - y) * s, e = (w[1] - y) * s; if (d >= 0) q.push(v); if (d * e < 0) { const t = d / (d - e); q.push([v[0] + (w[0] - v[0]) * t, y, v[2] + (w[2] - v[2]) * t]); } }); p = q; if (p.length < 2) return; }
    let u = p[0], w = p[0], m = 1e9, n = -1e9; for (const v of p) { const d = v[0] * tx + v[2] * tz; if (d < m) { m = d; u = v; } if (d > n) { n = d; w = v; } } if (n - m > 1e-4) line(u[0], u[2], w[0], w[2]); }
  const look = (x, z, y) => { if (!at || at.ver !== ver || Math.abs(at.y - y) > 0.02 || Math.hypot(x - at.x, z - at.z) > 2) gather(x, z, y); };

  // the nearest thing: [how far the walker is clear of it (less than 0: too close, or in it), the way out of it x, z, how far the eye is from what stands up to it]
  function nearest(x, z) { let d = 1e9, px = 0, pz = 0; for (const s of S) { const ux = s[2] - s[0], uz = s[3] - s[1], l = ux * ux + uz * uz, t = l ? Math.max(0, Math.min(1, ((x - s[0]) * ux + (z - s[1]) * uz) / l)) : 0, qx = s[0] + ux * t, qz = s[1] + uz * t, e = (x - qx) * (x - qx) + (z - qz) * (z - qz); if (e < d) { d = e; px = qx; pz = qz; } }
    let v = Math.sqrt(d), g = v - (F.length ? SLIM : R), nx = v > 1e-5 ? (x - px) / v : 0, nz = v > 1e-5 ? (z - pz) / v : 0;
    for (const f of F) { if (Math.hypot(x - f.x, z - f.z) - f.r - R > g) continue; const [e, a, b] = depth(f.p, x, z); if (f.tall && e < v) v = e; if (e - f.R < g) { g = e - f.R; nx = a; nz = b; } } return [g, nx, nz, v]; }
  // from a convex outline: [distance, less than 0 inside, the way out x, z]
  function depth(p, x, z) { let d = 1e9, qx = 0, qz = 0, hx = 0, hz = 0, pos = 0, neg = 0; const n = p.length; for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ax = p[j], az = p[j + 1], ux = p[i] - ax, uz = p[i + 1] - az, l = ux * ux + uz * uz || 1e-12, k = ux * (z - az) - uz * (x - ax); if (k > 0) pos++; else neg++; const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l)), bx = ax + ux * t, bz = az + uz * t, e = (x - bx) * (x - bx) + (z - bz) * (z - bz); if (e < d) { d = e; qx = bx; qz = bz; hx = uz; hz = -ux; } }
    const inn = !pos || !neg, w = Math.sqrt(d) * (inn ? -1 : 1); if (Math.abs(w) > 1e-5) return [w, (x - qx) / w, (z - qz) / w]; const h = Math.hypot(hx, hz) || 1, s = neg > pos ? -1 : 1; return [0, hx / h * s, hz / h * s]; }
  const side = (ax, az, bx, bz, x, z) => (bx - ax) * (z - az) - (bz - az) * (x - ax), cut = (ax, az, bx, bz, cx, cz, dx, dz) => side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0;
  const crosses = (ax, az, bx, bz) => S.some(s => cut(ax, az, bx, bz, s[0], s[1], s[2], s[3]));   // a wall between two places
  const through = (ax, az, bx, bz) => F.some(f => { const p = f.p; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (cut(ax, az, bx, bz, p[j], p[j + 1], p[i], p[i + 1])) return true; return false; });   // a piece of furniture
  // the free place for a walker who wants to stand at x, z: out of the walls and the furniture by up to a few small pushes, or null
  function push(x, z) { for (let i = 0; i < 8; i++) { const [g, nx, nz] = nearest(x, z); if (g >= -1e-3) return [x, z]; if (!nx && !nz) return null; x += nx * (1e-4 - g); z += nz * (1e-4 - g); } return nearest(x, z)[0] >= -0.01 ? [x, z] : null; }
  // the walk began, or the location button or a pin led, into a wall or a piece of furniture: the nearest free place on this side of the walls from which there is a way on, else any free place there, else one within 0.8 m
  function out(x, z) { const ring = (m, ok) => { for (let r = 0.05; r <= m; r += 0.05) for (let i = 0, n = r > 1 ? 40 : 24; i < n; i++) { const a = i * 2 * Math.PI / n, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; if (nearest(u, v)[0] >= 0 && ok(u, v)) return [u, v]; } return null; };
    if (F.length) { const no = new Set(), D = doors.filter(d => Math.abs(d.a[0] - x) < 8 && Math.abs(d.a[1] - z) < 8 && at.y > d.y0 && at.y + BAND[0] < d.y1), p = ring(3, (u, v) => !crosses(x, z, u, v) && leads(u, v, no, D)) || ring(3, (u, v) => !crosses(x, z, u, v)); if (p) return p; } return ring(0.8, () => true); }
  // whether somebody who stands at x, z can get away: to one of the doors D, or to 6 m2 of floor (in squares of 0.15 m). no: the places that are known to be shut in
  function leads(x, z, no, D) { const C = 0.15, key = (i, j) => i * 65536 + j, o = [Math.round(x / C), Math.round(z / C)], done = new Set([key(...o)]), Q = [o]; if (no.has(key(...o))) return false;
    for (let k = 0; k < Q.length; k++) { if (Q.length > 266) return true; const [i, j] = Q[k]; if (D.some(d => seg(d, i * C, j * C).d < 0.4)) return true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b, q = key(u, v); if (done.has(q)) continue; done.add(q); if (nearest(u * C, v * C)[0] >= -0.02 && !crosses(i * C, j * C, u * C, v * C)) Q.push([u, v]); } }
    for (const [i, j] of Q) no.add(key(i, j)); return false; }

  // a step of the walker by dx, dz: returns where it ends
  function go(dx, dz) { scan(); let x = cam.x, z = cam.z; const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / STEP)), sx = dx / n, sz = dz / n;
    for (let i = 0; i < n; i++) { look(x, z, eye(x, z)); if (!S.length && !F.length) { x += sx; z += sz; stuck = false; continue; }
      const c = nearest(x, z)[0]; if (c < -0.02) { const p = stuck ? null : (c > -0.1 && push(x, z)) || out(x, z); if (p) { [x, z] = p; continue; } stuck = true; x += sx; z += sz; continue; }   // no free place near: it may walk out of there
      stuck = false; const p = push(x + sx, z + sz); if (!p || crosses(x, z, p[0], p[1]) || through(x, z, p[0], p[1])) break; const s = Math.hypot(p[0] - x, p[1] - z); [x, z] = p; if (s < 1e-4) break; }
    return [x, z]; }
  // for walkclimb.js: whether a walker with the eye at level y can stand at a place, and whether a wall stands between two places
  const free = (x, z, y) => { scan(); look(x, z, y); return nearest(x, z)[0] >= 0; }, blocked = (ax, az, bx, bz, y) => { scan(); look(ax, az, y); return crosses(ax, az, bx, bz); };
  // close to a wall or a cupboard the near plane of the camera comes closer, so that it does not cut it open
  function near() { if (seen < 0) return NEAR; look(cam.x, cam.z, camera.position.y); return Math.max(0.07, Math.min(NEAR, nearest(cam.x, cam.z)[3] * 0.45)); }

  /* ----- doors ----- */
  // the doors of an item: {id, r, name, a, b the two ends of the opening in plan, y0, y1, L leaves, wide, t 0 closed to 1 open, goal}; a leaf: {i the numbers of its solids or v the runs of vertices, how: turn | lift | slide, ...}
  function leaves(r) { const it = r.it; if (it.ty === 'ADR' || it.ld) return hung(r); if (it.ty === 'AWN') return /^Folding/.test(it.nm || '') ? folding(r) : []; if (it.ty === 'AXT' && it.xk === 'door') return upper(r); if (it.kn === 'Sliding gate') return sliding(r); if (it.kn === 'Camp building' || it.kn === 'Air lock building' || it.kn === 'Guard house') return camp(r); return []; }
  const mk = (r, n, o) => ({ id: r.it.id + '/' + n, r, t: 0, goal: 0, wide: false, name: 'door', ...o, dur: o.L[0].how !== 'turn' ? 2.2 : o.name === 'gate' ? 1.2 : 0.7 });
  // the plan box of some solids
  const plan = L => { const b = [1e9, 1e9, -1e9, -1e9]; for (const s of L) for (const v of s.rings[0]) { b[0] = Math.min(b[0], v[0]); b[1] = Math.min(b[1], v[1]); b[2] = Math.max(b[2], v[0]); b[3] = Math.max(b[3], v[1]); } return b; };
  // a leaf that turns about its hinge: q = its plan box, e = hinge end, w = side it opens to (0: away from the walker)
  const turn = (i, q, hz, e, w) => { const c = hz ? (q[1] + q[3]) / 2 : (q[0] + q[2]) / 2, h = hz ? (e ? q[2] - 0.025 : q[0] + 0.025) : (e ? q[3] - 0.025 : q[1] + 0.025); return { how: 'turn', i, hz, e, w, x: (hz ? h : c) - E0, z: N0 - (hz ? c : h), l: hz ? q[2] - q[0] : q[3] - q[1] }; };
  function hung(r) { const it = r.it, D = [], op = it.ld || it.op; if (!op || it.dk === 'fr') return D;
    op.forEach((o, n) => { const hz = o[2] - o[0] >= o[3] - o[1], c = hz ? (o[1] + o[3]) / 2 : (o[0] + o[2]) / 2, w = hz ? o[2] - o[0] : o[3] - o[1], G = new Map(); r.P.forEach((s, i) => { if (s.dr && s.dr.o === n) { if (!G.has(s.dr.k)) G.set(s.dr.k, []); G.get(s.dr.k).push(i); } }); if (!G.size) return; let y0 = 1e9, y1 = -1e9; const L = [];
      for (const I of G.values()) { const Q = I.map(i => r.P[i]); for (const s of Q) { y0 = Math.min(y0, s.z0 - FGL); y1 = Math.max(y1, s.z1 - FGL); } if (it.dk === 'sh') L.push({ how: 'lift', i: I }); else { const [e, s] = Q[0].dr.w || [0, 0]; L.push(turn(I, plan(Q), hz, e, s)); } }
      D.push(mk(r, n, { L, y0, y1, a: hz ? [o[0] - E0, N0 - c] : [c - E0, N0 - o[1]], b: hz ? [o[2] - E0, N0 - c] : [c - E0, N0 - o[3]], name: it.dk === 'sh' ? 'shutter' : it.dk === 'mg' ? 'gate' : 'door', wide: w > 2.4 || it.dk === 'sh' })); }); return D; }
  // a folding wall: its panels turn by turns about their near and their far end, to the same side, and draw together at the lower end of the opening like an accordion (f = how many panels a hinge moves along, th = how far they turn: 0.1 m stays between them)
  function folding(r) { const it = r.it, D = []; it.op.forEach((o, n) => { const hz = o[2] - o[0] >= o[3] - o[1], c = hz ? (o[1] + o[3]) / 2 : (o[0] + o[2]) / 2, G = new Map(); let y0 = 1e9, y1 = -1e9; r.P.forEach((s, i) => { if (!s.dr || s.dr.o !== n) return; if (!G.has(s.dr.k)) G.set(s.dr.k, []); G.get(s.dr.k).push(i); y0 = Math.min(y0, s.z0 - FGL); y1 = Math.max(y1, s.z1 - FGL); }); if (!G.size) return;
      const L = [...G].map(([k, I]) => { const q = plan(I.map(i => r.P[i])), f = turn(I, q, hz, k % 2, 0), l = f.l; f[hz ? 'x' : 'z'] += (k % 2 ? 0.025 : -0.025) * (hz ? 1 : -1); return { ...f, f: (k + k % 2) * l, th: Math.acos(0.1 / l) }; }); D.push({ ...mk(r, n, { L, y0, y1, a: hz ? [o[0] - E0, N0 - c] : [c - E0, N0 - o[1]], b: hz ? [o[2] - E0, N0 - c] : [c - E0, N0 - o[3]], name: 'folding wall', wide: true }), dur: 2.5 }); }); return D; }
  // doors of an upper floor carry their own solids: the leaf comes first and is the only one in the door material, a rolling shutter has many slats. it.sw = [[[hinge end, side]]] as for the other doors (swings() in m3d.js)
  function upper(r) { const I = r.P.map((s, i) => i).filter(i => r.P[i].tn); if (!I.length) return []; const q = plan(I.map(i => r.P[i])), hz = q[2] - q[0] >= q[3] - q[1], up = I.length > 3, w = r.it.sw && r.it.sw[0] ? r.it.sw[0][0] : [0, 0], Q = I.map(i => r.P[i]), c = hz ? (q[1] + q[3]) / 2 : (q[0] + q[2]) / 2;
    return [mk(r, 0, { L: [up ? { how: 'lift', i: I } : turn(I, q, hz, ...w)], y0: Math.min(...Q.map(s => s.z0)) - FGL, y1: Math.max(...Q.map(s => s.z1)) - FGL, a: hz ? [q[0] - E0, N0 - c] : [c - E0, N0 - q[1]], b: hz ? [q[2] - E0, N0 - c] : [c - E0, N0 - q[3]], name: up ? 'shutter' : 'door', wide: up })]; }

  // the separate pieces of the mesh solids of an item: {i solid, v runs of its vertices, n triangles, b box}
  function pieces(r) { const L = [], p = B[r.k].pos; r.P.forEach((s, i) => { const a = i ? r.pv[i - 1] : r.v0; if (s.k !== 'm' || r.pv[i] - a !== s.i.length) return; const I = s.i, U = Array.from({ length: s.m.length / 3 }, (_, v) => v), top = v => { while (U[v] !== v) v = U[v] = U[U[v]]; return v; }, G = new Map(); for (let t = 0; t < I.length; t += 3) { U[top(I[t + 1])] = top(I[t]); U[top(I[t + 2])] = top(I[t]); }
      for (let t = 0; t < I.length; t += 3) { const k = top(I[t]); let g = G.get(k); if (!g) { G.set(k, g = { i, v: [], n: 0, b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }); L.push(g); } g.n++; const q = g.v[g.v.length - 1], v = a + t; if (q && q[1] === v) q[1] = v + 3; else g.v.push([v, v + 3]); for (let j = v * 3; j < v * 3 + 9; j++) { const c = (j - v * 3) % 3; if (p[j] < g.b[c]) g.b[c] = p[j]; if (p[j] > g.b[c + 3]) g.b[c + 3] = p[j]; } } }); return L; }
  const join = L => L.flatMap(q => q.v).sort((a, b) => a[0] - b[0]);

  /* the site gates (Early Works): the second solid holds the leaves; frame, rail and barbed wire of a leaf are pieces of the others that stand within its length. They slide apart, to the end of the track */
  function sliding(r) { const X = pieces(r), b = r.bb, ax = b[3] - b[0] >= b[5] - b[2] ? 0 : 2, cr = 2 - ax, core = X.filter(q => q.i === 1 && q.b[ax + 3] - q.b[ax] > 1.5).sort((p, q) => p.b[ax] - q.b[ax]); if (!core.length) return [];
    const mid = core.length > 1 ? core.length / 2 : 0, L = core.map((c, i) => { const cm = (c.b[cr] + c.b[cr + 3]) / 2, own = X.filter(q => q === c || (!core.includes(q) && q.b[ax] > c.b[ax] - 0.02 && q.b[ax + 3] < c.b[ax + 3] + 0.02 && q.b[cr] > cm - 0.1 && q.b[cr + 3] < cm + 0.1 && q.b[1] > c.b[1] - 0.1)), l = c.b[ax + 3] - c.b[ax], up = i >= mid, g = Math.abs(up ? b[ax + 3] - c.b[ax + 3] : c.b[ax] - b[ax]), d = (g > 1.5 ? Math.min(l, g) : l) * (up ? 1 : -1); return { how: 'slide', v: join(own), d: ax ? [0, d] : [d, 0] }; });
    const cm = (core[0].b[cr] + core[0].b[cr + 3]) / 2, P = u => ax ? [cm, u] : [u, cm]; return [mk(r, 0, { L, y0: core[0].b[1], y1: core[0].b[4], a: P(core[0].b[ax]), b: P(core[core.length - 1].b[ax + 3]), name: 'gate', wide: true })]; }

  /* camp, air lock and guard buildings: a leaf is a single upright rectangle a little inside the wall; the handle and the joint between two leaves are small pieces beside it. The solid of the leaves carries how they open: sw = [[e, n, hinge end, side], ...], e n = middle of the door in whole millimetres from the origin of the solid, hinge end 0 = the lower coordinate, 1 = the higher one (two leaves turn on both ends), side 1 = towards higher E or N, -1 = lower */
  function camp(r) { const X = pieces(r), D = [], hz = q => q.b[3] - q.b[0] > q.b[5] - q.b[2], lo = q => hz(q) ? q.b[0] : q.b[2], hi = q => hz(q) ? q.b[3] : q.b[5], at = q => hz(q) ? q.b[2] : q.b[0], th = q => Math.min(q.b[3] - q.b[0], q.b[5] - q.b[2]);
    const Q = X.filter(q => { const h = q.b[4] - q.b[1], w = hi(q) - lo(q); return q.n === 2 && h > 1.9 && h < 4.5 && th(q) < 0.01 && w > 0.55 && w < 2.5; }).sort((x, y) => hz(x) - hz(y) || at(x) - at(y) || lo(x) - lo(y)), small = X.filter(q => th(q) < 0.06 && Math.max(q.b[3] - q.b[0], q.b[5] - q.b[2]) < 0.3);
    for (let i = 0; i < Q.length; i++) { const q = Q[i], h = hz(q), o = Q[i + 1], two = o && hz(o) === h && Math.abs(at(o) - at(q)) < 0.01 && lo(o) - hi(q) < 0.05 && Math.abs(o.b[1] - q.b[1]) < 0.01, G = two ? [q, o] : [q], c = at(q), a = lo(q), b = hi(G[G.length - 1]), wide = b - a > 2.4, s = r.P[q.i], X0 = h ? (a + b) / 2 : c, Z0 = h ? c : (a + b) / 2, sw = (s.sw || []).find(t => Math.abs(s.w[0] + t[0] / 1000 - E0 - X0) < 0.05 && Math.abs(N0 - s.w[1] - t[1] / 1000 - Z0) < 0.05); if (two) i++;
      const u = h ? 0 : 2, L = G.map((g, j) => { const k = !two && sw && (sw[2] ? h : !h) ? 1 : j /* the end the leaf turns on: 0 = lower x or z */, v = join([g, ...small.filter(p => { const m = (p.b[u] + p.b[u + 3]) / 2; return m > lo(g) - (j ? 0 : 0.01) && m < hi(g) + (j ? 0.01 : 0.03) && p.b[2 - u] > c - 0.12 && p.b[5 - u] < c + 0.12 && p.b[1] > g.b[1] - 0.02 && p.b[4] < g.b[4] + 0.02; })]), l = hi(g) - lo(g), d = (k ? 1 : -1) * l; return wide ? { how: 'slide', v, d: h ? [d, 0] : [0, d] } : { how: 'turn', v, hz: h, e: h ? k : 1 - k, w: sw ? sw[3] : 0, x: h ? (k ? hi(g) : lo(g)) : c, z: h ? c : (k ? hi(g) : lo(g)), l }; });   // z runs to the south: the lower z is the higher N
      D.push(mk(r, D.length, { L, y0: q.b[1], y1: q.b[4], a: h ? [a, c] : [c, a], b: h ? [b, c] : [c, b], wide })); } return D; }

  // the vertices of a leaf, their places as drawn, and where the same corners stand in the copies: the pane meshes and the drawn copy of a group with hidden bodies
  function base(d, f) { if (f.v0) return; const r = d.r, pos = B[r.k].pos; f.v0 = f.v || f.i.map(i => [i ? r.pv[i - 1] : r.v0, r.pv[i]]); f.n = f.v0.reduce((m, q) => m + q[1] - q[0], 0); f.p = new Float32Array(f.n * 3); f.s = new Float32Array(f.n); let o = 0; for (const [a, b] of f.v0) { f.p.set(pos.subarray(a * 3, b * 3), o * 3); f.s.set(B[r.k].sh.subarray(a, b), o); o += b - a; }
    const m = f.how === 'lift' ? 0 : f.how === 'turn' ? f.l + 0.1 + (f.f || 0) : Math.hypot(...f.d); if (m) grow(r.k, f.v0, m); if (!r.bb0) r.bb0 = r.bb.slice(); d.m = Math.max(d.m || 0, m); }
  // the box of the drawn record that holds these vertices gets m metres on every side in plan, so that cull() does not leave out a leaf that stands open
  function grow(k, V, m) { const b = B[k], inn = v => V.some(q => v >= q[0] && v < q[1]), wide = c => { c[0] -= m; c[2] -= m; c[3] += m; c[5] += m; }; if (b.R) { const G = new Set(); for (const [o, a] of b.V) if (inn(a)) { const q = b.R.find(q => o >= q.i[0] && o < q.i[0] + q.n[0]); if (q) G.add(q); } for (const q of G) wide(q.b); } else if (b.Q) for (const q of b.Q) if (inn(q.a)) wide(q.b); }
  // a corner that two faces share when the door is closed may get two shades when it is open: every corner of a leaf stands for itself
  function apart(k, f) { const g = M[k].geometry, x = g.index; if (!x || f.ix === x || !B[k].V) return; f.ix = x; for (const [o, a, n] of B[k].V) if (f.v0.some(q => a >= q[0] && a < q[1])) { for (let i = 0; i < n; i++) x.array[o + i] = a + i; x.addUpdateRange(o, n); x.needsUpdate = true; } }
  const send = (a, i, n) => { a.addUpdateRange(i, n); a.needsUpdate = true; };
  // the number of glass corners before vertex v, in the pane mesh of the progress look (sh) or of the realistic look (rn)
  const glassAt = (n, test) => { let c = 0; for (let v = 0; v < n; v++) if (test(v)) c++; return c; };

  // draws the leaf f of door d at t = 0 (closed, exactly as drawn) to 1 (open)
  function put(d, f, t) { base(d, f); const r = d.r, k = r.k, b = B[k], g = M[k].geometry, pos = b.pos, A = g.attributes.position, RN = g.attributes.rn, C = A.array === pos ? null : A.array; apart(k, f);
    const w = f.how === 'turn' ? (f.w || f.way || 1) : 0, th = w ? t * (f.th || Math.PI / 2) * w * (f.hz ? 1 : -1) * (f.e ? -1 : 1) : 0, c = Math.cos(th), s = Math.sin(th), dy = f.how === 'lift' ? t * (d.y1 - d.y0 - 0.1) : 0, u = f.f ? f.f * (1 - c) : 0, mx = f.how === 'slide' ? f.d[0] * t : f.hz ? -u : 0, mz = f.how === 'slide' ? f.d[1] * t : f.hz ? 0 : u;
    const PG = paneOf[k] && paneOf[k].geometry.attributes.position, RG = RL() && RL().dbg.glass[k], GK = RG ? RL().dbg.K.GLASS : 0; let o = 0;
    for (const [a, e] of f.v0) { const gl = f.s[o] < 0; let p0 = -1, q0 = -1; if (gl) { f.gp = f.gp || {}; const key = a + (RG ? 'r' : ''); if (PG) p0 = f.gp['p' + a] ?? (f.gp['p' + a] = glassAt(a, v => b.sh[v] < 0)); if (RG && RN) q0 = f.gp[key] ?? (f.gp[key] = glassAt(a, v => RN.array[v * 4 + 3] === GK)); }
      if (RN && !(f.rn && f.rn.of === RN && f.rn[a])) { if (!f.rn || f.rn.of !== RN) f.rn = { of: RN }; f.rn[a] = RN.array.slice(a * 4, e * 4); }   // the normals as drawn (the leaf is closed when they are made, see rest())
      for (let v = a; v < e; v++, o++) { const x = f.p[o * 3], y = f.p[o * 3 + 1], z = f.p[o * 3 + 2]; let X = x, Y = y, Z = z; if (t) { if (w) { const dx = x - f.x, dz = z - f.z; X = f.x + c * dx + s * dz + mx; Z = f.z - s * dx + c * dz + mz; } else if (dy) Y = Math.min(y + dy, d.y1); else { X = x + mx; Z = z + mz; } }
        const j = v * 3; pos[j] = X; pos[j + 1] = Y; pos[j + 2] = Z; if (C) { C[j] = X; C[j + 1] = Y; C[j + 2] = Z; } if (p0 >= 0) { const q = (p0 + v - a) * 3; PG.array[q] = X; PG.array[q + 1] = Y; PG.array[q + 2] = Z; } if (q0 >= 0) { const q = (q0 + v - a) * 3, G = RG.geometry.attributes.position.array; G[q] = X; G[q + 1] = Y; G[q + 2] = Z; } }
      send(A, a * 3, (e - a) * 3); if (p0 >= 0) send(PG, p0 * 3, (e - a) * 3); if (q0 >= 0) send(RG.geometry.attributes.position, q0 * 3, (e - a) * 3);
      if (w || !t) turned(f, a, e, o - (e - a), c, s, t, RN, b, q0 >= 0 ? [RG.geometry.attributes.rn, q0] : null); }
    if (r.vn < 60000) paintRec(r); }
  // shades and normals of the solid with the vertices a to e, turned with the leaf
  function turned(f, a, e, o, c, s, t, RN, b, G) { for (let v = a, i = o; v < e; v += 3, i += 3) { const p = f.p, j = i * 3; let nx = (p[j + 4] - p[j + 1]) * (p[j + 8] - p[j + 2]) - (p[j + 5] - p[j + 2]) * (p[j + 7] - p[j + 1]), ny = (p[j + 5] - p[j + 2]) * (p[j + 6] - p[j]) - (p[j + 3] - p[j]) * (p[j + 8] - p[j + 2]), nz = (p[j + 3] - p[j]) * (p[j + 7] - p[j + 1]) - (p[j + 4] - p[j + 1]) * (p[j + 6] - p[j]); const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const q = shade(c * nx + s * nz, ny, c * nz - s * nx) / shade(nx, ny, nz);
      for (let u = 0; u < 3; u++) { const h = f.s[i + u], T = h >= 20 ? 20 : h >= 10 ? 10 : 0; b.sh[v + u] = !t || h < 0 ? h : T + (h - T) * q; } }
    const rot = (N, i, B0, j) => { N[i] = t ? Math.round(c * B0[j] + s * B0[j + 2]) : B0[j]; N[i + 2] = t ? Math.round(c * B0[j + 2] - s * B0[j]) : B0[j + 2]; };
    if (RN) { const n = f.rn[a]; for (let v = a; v < e; v++) rot(RN.array, v * 4, n, (v - a) * 4); send(RN, a * 4, (e - a) * 4); if (G) { const N = G[0].array; f.gn = f.gn || {}; const g0 = f.gn[a] && f.gn[a].of === G[0] ? f.gn[a] : (f.gn[a] = Object.assign(N.slice(G[1] * 4, (G[1] + e - a) * 4), { of: G[0] })); for (let v = 0; v < e - a; v++) rot(N, (G[1] + v) * 4, g0, v * 4); send(G[0], G[1] * 4, (e - a) * 4); } } }

  // the door as a whole at its present t: its leaves, whether it is solid, its box for the taps and its outline
  function set(d) { const t = ease(d.t); for (const f of d.L) put(d, f, t); const r = d.r, open = d.t >= 0.5; if (open !== !!d.open) { d.open = open; ver++; }
    const D = doors.filter(q => q.r === r && q.open), I = D.flatMap(q => q.L.flatMap(f => f.i || [])), V = D.flatMap(q => q.L.flatMap(f => f.v || [])); r.off = I.length ? new Set(I) : null; r.gap = V.length ? v => V.some(q => v >= q[0] && v < q[1]) : null;
    const up = doors.filter(q => q.r === r && q.t > 0), m = Math.max(0, ...up.map(q => q.m)); r.bb.forEach((_, i) => { r.bb[i] = r.bb0[i] + (i === 1 || i === 4 ? 0 : i < 3 ? -m : m); });
    const L = LVL.get(r.it); if (L && d.L[0].i) { const H = up.length ? r.P.map((s, i) => { const q = up.find(q => q.L.some(f => f.i.includes(i))); if (!q) return s; const f = q.L.find(f => f.i.includes(i)); return moved(q, f, s); }).filter(Boolean) : null; if (H) L.H = H; else delete L.H; } }
  // a solid of an open leaf where it stands now, for the outline of the selected item
  function moved(d, f, s) { const t = ease(d.t); if (f.how === 'lift') { const dy = t * (d.y1 - d.y0 - 0.1), z0 = Math.min(s.z0 + dy, d.y1 + FGL), z1 = Math.min(s.z1 + dy, d.y1 + FGL); return z1 - z0 > 0.005 ? { ...s, z0, z1 } : null; }
    const th = t * (f.th || Math.PI / 2) * (f.w || f.way || 1) * (f.hz ? 1 : -1) * (f.e ? -1 : 1), c = Math.cos(th), q = Math.sin(th), px = f.x + E0, py = N0 - f.z, u = (f.f || 0) * (1 - c), ue = f.hz ? u : 0, un = f.hz ? 0 : u; return { ...s, rings: s.rings.map(r => r.map(([x, y]) => [px + c * (x - px) - q * (y - py) - ue, py + q * (x - px) + c * (y - py) - un])) }; }

  const seg = (d, x, z) => { const ux = d.b[0] - d.a[0], uz = d.b[1] - d.a[1], l = Math.hypot(ux, uz) || 1, t = ((x - d.a[0]) * ux + (z - d.a[1]) * uz) / l, u = Math.max(0, Math.min(l, t)); return { d: Math.hypot(x - d.a[0] - ux / l * u, z - d.a[1] - uz / l * u), l, u, n: ((x - d.a[0]) * uz - (z - d.a[1]) * ux) / l /* which side of the opening */, ux: ux / l, uz: uz / l }; };
  const stands = d => { const q = seg(d, cam.x, cam.z), y = camera.position.y; return q.d < R + 0.06 && y > d.y0 && low(cam.x, cam.z, y) < d.y1; };   // the walker is in the doorway

  // the door that F or the button works on: near, in front, and not behind a wall
  function find() { scan(); const x = cam.x, z = cam.z, y = camera.position.y, fx = Math.sin(cam.az), fz = -Math.cos(cam.az); let best = null, bs = 1e9; if (y < -0.2) return null;
    for (const d of doors) { const far = d.wide ? WIDE : REACH; if (Math.abs((d.a[0] + d.b[0]) / 2 - x) > far + 6 || Math.abs((d.a[1] + d.b[1]) / 2 - z) > far + 6) continue; if (y + BAND[0] > d.y1 || y < d.y0 || !M[d.r.k].visible) continue; const q = seg(d, x, z); if (q.d > far) continue;
      const u = Math.max(Math.min(0.4, q.l / 2), Math.min(q.l - Math.min(0.4, q.l / 2), q.u)), tx = d.a[0] + q.ux * u, tz = d.a[1] + q.uz * u, dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz) || 1, c = (dx * fx + dz * fz) / l; if (c < 0.25 && l > 0.7) continue;
      if (Math.abs(q.n) > 0.3) { const o = 0.25 * Math.sign(q.n); look(x, z, y); if (crosses(x, z, tx + q.uz * o, tz - q.ux * o)) continue; }
      const s = l + (1 - c) * 1.5; if (s < bs) { bs = s; best = d; } } return best; }

  function toggle(d = cand) { if (!d) return false; const shut = d.goal === 1; if (shut && stands(d)) { say('Step out of the doorway to close the ' + d.name); return false; }
    d.goal = shut ? 0 : 1; if (!shut && d.t === 0) { const q = seg(d, cam.x, cam.z); for (const f of d.L) if (f.how === 'turn' && !f.w) f.way = q.n * (f.hz ? q.ux : q.uz) > 0 ? -1 : 1; }   // the plan does not say which way: away from the walker
    if (!busy) { last = performance.now(); busy = requestAnimationFrame(run); } button(); return true; }
  function run(t) { busy = 0; const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t; let more = false, any = false;
    for (const d of doors) { if (d.t === d.goal) continue; any = true; const was = d.t; d.t = d.goal ? Math.min(1, d.t + dt / d.dur) : Math.max(0, d.t - dt / d.dur); if (!d.goal && was >= 0.5 && d.t < 0.5 && stands(d)) { d.t = 0.5; d.goal = 1; } set(d); if (d.t !== d.goal) more = true; }
    if (any && !more) { if (RL()) RL().recast(); outline(); } inval(); if (more) busy = requestAnimationFrame(run); }

  // the button at the bottom of the screen
  let shown = ''; function button(o) { const t = o ? o.t : cand ? (cand.goal ? 'Close ' : 'Open ') + cand.name : ''; if (t === shown) return; shown = t; ui.hidden = !t; if (t) { ui.querySelector('span').textContent = t; ui.classList.toggle('op', !o && !!cand.goal); ui.classList.toggle('ld', !!o); } }

  return {
    // the angle between where the walker looks and the opening of the door at hand (0: into it), 9 with no door: F works a light switch if the walker looks more at that (swTick in m3d.js)
    aim() { if (!cand) return 9; const w = q => { const a = Math.atan2(q[0] - cam.x, cam.z - q[1]) - cam.az; return Math.atan2(Math.sin(a), Math.cos(a)); }, a = w(cand.a), b = w(cand.b); return a * b <= 0 && Math.abs(a - b) < Math.PI ? 0 : Math.min(Math.abs(a), Math.abs(b)); },
    go, near, find, toggle, scan, free, blocked, pieces,
    // before every picture of a walk; o = {t: the words of a ladder that has the button, see walkclimb.js}
    tick(o) { cand = o ? null : find(); button(o); },
    // the walk begins, or the furniture appears around it: out of a wall or a piece, if it stands in one; returns whether it moved
    start() { scan(); ver++; look(cam.x, cam.z, eye(cam.x, cam.z)); const p = nearest(cam.x, cam.z)[0] < 0 && out(cam.x, cam.z); if (p) { cam.x = p[0]; cam.z = p[1]; } stuck = false; return !!p; },
    // the walk ends: every door as it was drawn
    end() { if (busy) cancelAnimationFrame(busy); busy = 0; let any = false; for (const d of doors) if (d.t || d.goal) { d.t = d.goal = 0; set(d); any = true; } cand = null; button(); if (any) { if (RL()) RL().recast(); outline(); } },
    // the layer or the look changes. The realistic look reads its vertex values from the drawn buffers the first time it shows a group, so the doors are closed for that moment
    rest() { ver++; for (const d of doors) if (d.t) for (const f of d.L) put(d, f, 0); },
    back() { ver++; for (const d of doors) if (d.t) for (const f of d.L) put(d, f, ease(d.t)); },
    get doors() { scan(); return doors; }, get lines() { return S; }, get boxes() { return F; }, clear: (x, z) => nearest(x, z)[0], get cand() { return cand; }, get moving() { return !!busy; }, R
  };
}
