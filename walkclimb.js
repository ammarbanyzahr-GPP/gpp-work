// GPP Work · ladders, stairs and upper levels in the walkthrough of the 3D view.
// Ammar 26 Dec: "make the user able to climb the ladder".
// Loaded by m3d.js with the first walk, together with walkdoors.js. It has no data of its own: ladders and floors are read from the solids and the steel that m3d.js draws, so a new or moved one needs nothing here.
//
// Floors: the walker stands on what is under the feet: the ground (standY in m3d.js) or a floor above it: slabs, roofs, room floors, stairs, gratings, platforms of equipment, tank roofs, the bottom of an open pit. A step goes up by at most UP,
//   which climbs every stair, and down by at most DROP, higher than 1 m over the ground by EDGE, so that nobody steps off a platform to where there is no step back: a higher edge holds the walker back, there is no falling. With E / Q one flies freely as before, and lands on a floor on the way down.
// Ladders: a column of at least five level bars, 0.25 to 0.85 m long, one above the other every 0.15 to 0.42 m. Which side one climbs on (the cage, or away from the brackets), where the foot stands and where one steps off are looked up
//   in the model when the walker comes near, with what the shown layer draws.

const EYE = 1.7, UP = 0.5, HOP = 0.6, DROP = 0.62, EDGE = 0.52, FOOT = 0.15, CELL = 4.5, STEP = 0.12;   // m: the eye over the feet, one step up, the same from the ground (the lowest tread of many stairs is 0.4 to 0.57 above it), the drop that holds back, the same high up (the curb ring around a tank roof is 0.57 to 0.61 under the platform at its stair), half a foot, how far around the floors are gathered, one step of the walk
const AWAY = 0.38, REACH = 2, SPEED = 2, ON = 0.45, OFF = 0.5, LOOK = 0.3;                // m: the walker in front of the rungs, from how far one can take the ladder; m/s; s: getting on and off; radians: one looks up the ladder, or down
const LEVEL = 0.93;                                                            // a face is a floor up to a slope of 21 degrees (tank roofs have up to 18)
const ease = t => t * t * (3 - 2 * t), turn = a => Math.atan2(Math.sin(a), Math.cos(a)), mix = (a, b, t) => a + (b - a) * t;

export function create({ cam, camera, wk, M, B, REC, E0, N0, FGL, ground, wall, inval, inTank, tankAt, lim }) {
  let fl = null, off = 0, lad = null, ver = 0, seen = -1, floors = [], ladders = [], pits = [], at = null, T = [], G = [], raf = 0, last = 0, cand = null, held = -1e9;   // fl: the level of the feet on a floor, null on the ground; off: what the eye still has to rise or sink
  const known = new WeakMap();

  /* ----- what one can stand on ----- */
  const CAMP = new Set(['Camp building', 'Air lock building', 'Guard house']);
  function floorOf(r) { const it = r.it; if (r.gr && r.gr.length) return 1; if (!r.vn) return 0;
    if (it.ty === 'SLB' || it.ty === 'ARF' || it.ty === 'ARM' || (it.ty === 'AXT' && (it.xk === 'stair' || it.xk === 'room')) || (it.ty === 'FND' && (it.pit || it.gs /* the steps, ramps and aprons at the doors */ || /-(STEPS|MOUND)$/.test(it.id))) || CAMP.has(it.kn)) return 2; return it.ty === 'EQP' ? 3 : 0; }
  // of equipment only thin level plates count (platforms with their frame, treads), and of a tank its roof and the concrete steps up to it
  const thin = (h, a, b) => Math.min(a, b) > (h > 0.12 ? 0.6 : 0.18) && h < 0.26;
  function plate(it, s) { if (s.k === 'v') return !!it.ins && s.z1 > it.ins[1] + 2 && s.p.some(p => p[3] > it.ins[0] * 0.9); const step = !!it.ins && s.fi === 'c' && s.z1 < FGL + 1.6; if (s.k !== 'x' || (s.z1 - s.z0 > 0.26 && !step)) return false; const b = [1e9, 1e9, -1e9, -1e9]; for (const v of s.rings[0]) { b[0] = Math.min(b[0], v[0]); b[1] = Math.min(b[1], v[1]); b[2] = Math.max(b[2], v[0]); b[3] = Math.max(b[3], v[1]); } return step || thin(s.z1 - s.z0, b[2] - b[0], b[3] - b[1]); }
  // the ladders and floors are read once for each item; X: the loose parts of a shape that is made of triangles
  function scan() { if (REC.size === seen) return; seen = REC.size; floors = []; ladders = []; pits = []; const F = [], tk = []; for (const r of REC.values()) { if (r.it.ty === 'FND' && r.vn) F.push(r); else if (r.it.ins) tk.push(r.it); let k = known.get(r); if (!k) { const X = r.it.ty === 'EQP' && r.P.some(s => s.k === 'm') ? wall.pieces(r) : []; known.set(r, k = { f: floorOf(r), l: rungs(r, X), m: X.filter(q => thin(q.b[4] - q.b[1], q.b[3] - q.b[0], q.b[5] - q.b[2])) }); } if (k.f) floors.push([r, k.f, k.m]); ladders.push(...k.l); if (r.it.pit && r.it.ty === 'FND') pits.push(r.it.pit.map(p => [p[0] - E0, N0 - p[1]])); }
    for (const { lab: c, ins: [R, z] } of tk) for (const r of F) { const b = r.bb, w = (b[3] - b[0]) / 2; if (w > R - 0.5 && w < R + 2 && Math.hypot((b[0] + b[3]) / 2 - c.x + E0, (b[2] + b[5]) / 2 - N0 + c.y) < 0.5 && Math.abs(b[4] - z + FGL) < 0.6) floors.push([r, 2, []]); }   // the ring wall that a tank stands on: its stairs begin there
    ver++; }
  const inside = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  const land = (x, z) => pits.some(p => inside(x, z, p)) ? -1e3 : ground(x, z);   // over an open pit there is no ground

  // the floors around a point, at most 1.5 m above and 4.5 m below the level y: T triangles, G gratings [level, outline]
  function gather(x, z, y) { at = { x, z, y, ver }; T = []; G = []; const x0 = x - CELL, x1 = x + CELL, z0 = z - CELL, z1 = z + CELL, lo = y - 4.5, hi = y + 1.5;
    for (const [r, k, X] of floors) { const b = r.bb; if (b[0] > x1 || b[3] < x0 || b[2] > z1 || b[5] < z0 || b[1] > hi || b[4] < lo || !M[r.k].visible) continue;
      if (k === 1) { for (const g of r.gr) { const q = g.b; if (q[0] < x1 && q[3] > x0 && q[2] < z1 && q[5] > z0 && q[4] < hi && q[4] > lo) G.push([q[4], g.r]); } continue; }
      const p = B[r.k].pos; for (const q of X) if (q.b[4] > lo && q.b[1] < hi && q.b[0] < x1 && q.b[3] > x0 && q.b[2] < z1 && q.b[5] > z0) for (const [a, e] of q.v) faces(a, e);
      let v = r.v0; for (let i = 0; i < r.P.length; i++) { const s = r.P[i], e = r.pv[i], a = v; v = e; if (e > a && !s.under && s.z1 - FGL > lo && s.z0 - FGL < hi && (k !== 3 || plate(r.it, s))) faces(a, e); }
      function faces(a, e) { for (let j = a * 3; j < e * 3; j += 9) { const ax = p[j], bx = p[j + 3], cx = p[j + 6]; if ((ax > x1 && bx > x1 && cx > x1) || (ax < x0 && bx < x0 && cx < x0)) continue; const az = p[j + 2], bz = p[j + 5], cz = p[j + 8]; if ((az > z1 && bz > z1 && cz > z1) || (az < z0 && bz < z0 && cz < z0)) continue;
          const ay = p[j + 1], by = p[j + 4], cy = p[j + 7], ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); if (ny < 1e-6 || Math.max(ay, by, cy) < lo || Math.min(ay, by, cy) > hi) continue; const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (ny < LEVEL * Math.hypot(nx, ny, nz)) continue; T.push([ax, ay, az, bx, by, bz, cx, cy, cz]); } } } }
  const look = (x, z, y) => { if (!at || at.ver !== ver || Math.abs(at.y - y) > 1 || Math.hypot(x - at.x, z - at.z) > 2.5) gather(x, z, y); };
  // the highest floor at a point that is not above `top`, or -1000
  function under(x, z, top) { let y = -1e3; for (const [l, r] of G) if (l > y && l <= top && r.reduce((c, q) => c !== inside(x, z, q), false)) y = l;
    for (const t of T) { const ux = t[3] - t[0], uz = t[5] - t[2], wx = t[6] - t[0], wz = t[8] - t[2], d = ux * wz - uz * wx, px = x - t[0], pz = z - t[2], s = (px * wz - pz * wx) / d, u = (ux * pz - uz * px) / d; if (s < -1e-6 || u < -1e-6 || s + u > 1.000001) continue; const l = t[1] + s * (t[4] - t[1]) + u * (t[7] - t[1]); if (l > y && l <= top) y = l; } return y; }
  // the level a walker stands on at a point: the highest floor under the foot, or the ground
  function foot(x, z, top) { look(x, z, top); let y = under(x, z, top); for (const [a, b] of [[FOOT, 0], [-FOOT, 0], [0, FOOT], [0, -FOOT]]) y = Math.max(y, under(x + a, z + b, top)); const g = land(x, z); return g <= top ? Math.max(y, g) : y; }

  /* ----- standing, walking, flying ----- */
  const feet = () => fl == null ? ground(cam.x, cam.z) : fl, standing = () => !inTank() && Math.abs(wk.h - EYE) < 0.35;
  function put(y) { const was = feet(), g = ground(cam.x, cam.z); fl = Math.abs(y - g) < 0.005 && land(cam.x, cam.z) === g ? null : y; return was; }
  function soft(d) { if (Math.abs(d) < 0.03) return; off = Math.max(-0.5, Math.min(0.5, off + d)); run(); }   // the eye follows a step within a moment
  function free() { if (fl != null) { wk.h += fl - ground(cam.x, cam.z); fl = null; } }

  function go(dx, dz) { scan(); if (lad) return [cam.x, cam.z]; let y = feet(); if (fl != null && (!standing() || foot(cam.x, cam.z, y + 0.05) < y - 0.1)) free();   // the floor has gone with a change of the layer, or the walker flies
    if (!standing()) return wall.go(dx, dz); const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / STEP)), a = dx / n, b = dz / n;
    const step = (p, q) => { const x0 = cam.x, z0 = cam.z; y = feet(); const [x, z] = wall.go(p, q); if (Math.abs(x - x0) + Math.abs(z - z0) < 1e-6) return false; if (fl != null) { const b = tankAt(x, z); if (b && Math.abs(y - b) < 1.2) { fl = null; cam.x = x; cam.z = z; return true; } } /* from the steps of a tank into it: wkIns() in m3d.js puts the walker on its bottom */ let f = foot(x, z, y + (fl == null ? HOP : UP)); if (f < y - (fl != null && f > land(x, z) + 1 ? EDGE : DROP)) { const g = land(x, z); if (fl != null || g < -100) return false; f = g; }   // from ground to ground as ever
      const e = fl == null && f === ground(x, z); cam.x = x; cam.z = z; put(f); if (!e) soft(y - f); return true; };
    for (let i = 0; i < n; i++) { if (step(a, b)) continue; let ok = false; for (const t of [0.35, -0.35, 0.8, -0.8, 1.25, -1.25]) { const c = Math.cos(t), s = Math.sin(t); if (step((a * c - b * s) * c, (a * s + b * c) * c)) { ok = true; break; } } if (!ok) break; }   // along the edge
    return [cam.x, cam.z]; }

  // E / Q and the arrows: up and down by d metres. On the way down one lands on a floor; the key pressed again goes through it
  function fly(d) { const t = performance.now(); if (d < 0 && t - held < 250) { held = t; return; } const y0 = feet() + wk.h - EYE - (inTank() || 0); free(); wk.h = Math.max(-12, Math.min(80, wk.h + d)); if (d >= 0 || inTank()) return; scan(); const g = ground(cam.x, cam.z), y1 = g + wk.h - EYE; look(cam.x, cam.z, y0); const f = under(cam.x, cam.z, y0 - 0.02);
    if (f >= y1 && (f > g + 0.15 || land(cam.x, cam.z) < -100)) { fl = f; wk.h = EYE; held = t; } }

  /* ----- ladders ----- */
  function rungs(r, X) { const L = new Map(), add = (ax, ay, az, bx, by, bz) => { const l = Math.hypot(bx - ax, bz - az); if (l < 0.25 || l > 0.85 || Math.abs(ay - by) > 0.02) return; const cx = (ax + bx) / 2, cz = (az + bz) / 2, k = cx.toFixed(1) + ' ' + cz.toFixed(1) + ' ' + l.toFixed(1); let g = L.get(k); if (!g) L.set(k, g = { x: cx, z: cz, u: bx > ax || (bx === ax && bz > az) ? [(bx - ax) / l, (bz - az) / l] : [(ax - bx) / l, (az - bz) / l], w: l, y: [] }); g.y.push((ay + by) / 2); };
    if (r.fr) { for (const m of r.fr) if (!m.up && !m.gr && m.s.h < 0.07 && m.s.b < 0.07) add(...m.a, ...m.b); }
    else for (const s of r.P) { if (s.k === 't' && s.p.length === 2) { const [a, b] = s.p; add(a[0] - E0, a[2] - FGL, N0 - a[1], b[0] - E0, b[2] - FGL, N0 - b[1]); } else if (s.k === 'x' && s.rings.length === 1 && s.rings[0].length === 4 && s.z1 - s.z0 < 0.07) { const q = s.rings[0], d = (i, j) => Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]), i = d(0, 1) < d(1, 2) ? 0 : 1; if (d(i, i + 1) > 0.09) continue; const c = (i, j) => [(q[i][0] + q[j][0]) / 2, (q[i][1] + q[j][1]) / 2], a = c(i, i + 1), b = c(i + 2, (i + 3) % 4), y = (s.z0 + s.z1) / 2 - FGL; add(a[0] - E0, y, N0 - a[1], b[0] - E0, y, N0 - b[1]); } }
    for (const { b } of X) { const w = b[3] - b[0], d = b[5] - b[2], y = (b[1] + b[4]) / 2; if (b[4] - b[1] < 0.07 && Math.min(w, d) < 0.09) w > d ? add(b[0], y, (b[2] + b[5]) / 2, b[3], y, (b[2] + b[5]) / 2) : add((b[0] + b[3]) / 2, y, b[2], (b[0] + b[3]) / 2, y, b[5]); }
    const O = []; for (const g of L.values()) { if (g.y.length < 5) continue; g.y.sort((a, b) => a - b); let q = [g.y[0]]; const end = () => { if (q.length > 4) { const l = ladder(r, g, q, X); if (l) O.push(l); } }; for (let i = 1; i < g.y.length; i++) { const d = g.y[i] - q[q.length - 1]; if (d < 0.05) continue; if (d < 0.15 || d > 0.42) { end(); q = [g.y[i]]; } else q.push(g.y[i]); } end(); } return O; }
  // {r, x, z the middle of the rungs in plan, u along a rung, n across it to the side one climbs on (0: not known), y0, y1 the lowest and the highest rung}
  function ladder(r, g, q, X) { const l = { r, x: g.x, z: g.z, u: g.u, n: [-g.u[1], g.u[0]], w: g.w, y0: q[0], y1: q[q.length - 1], side: 0 }, ext = [0, 0], cage = [0, 0];   // cage: how many parts reach further than 0.4 m from the rungs, on each side
    const part = L => { let a = 0, b = 0; for (const [x, z] of L) { const dx = x - l.x, dz = z - l.z; if (dx * dx + dz * dz > 1.3) return; const d = dx * l.n[0] + dz * l.n[1]; a = Math.max(a, d); b = Math.max(b, -d); } ext[0] = Math.max(ext[0], a); ext[1] = Math.max(ext[1], b); if (a > 0.4) cage[0]++; if (b > 0.4) cage[1]++; };
    if (r.fr) { for (const m of r.fr) if (Math.max(m.a[1], m.b[1]) > l.y0 && Math.min(m.a[1], m.b[1]) < l.y1 && !m.gr && m.s.h < 0.09) part([[m.a[0], m.a[2]], [m.b[0], m.b[2]]]); }
    else { for (const s of r.P) if (s.z1 - FGL > l.y0 && s.z0 - FGL < l.y1 && (s.rings || s.k === 't')) part((s.rings ? s.rings[0] : s.p).map(v => [v[0] - E0, N0 - v[1]])); for (const { b } of X) if (b[4] > l.y0 && b[1] < l.y1) part([[b[0], b[2]], [b[3], b[2]], [b[3], b[5]], [b[0], b[5]]]); }
    if (Math.max(...ext) < 0.08) return null;   // the wires of a fence
    l.low = r.it.ty === 'EQP' && l.y1 - l.y0 < 2.4 /* too low for a cage: see deck() */; l.side = cage[0] + cage[1] > 2 ? (cage[0] > cage[1] ? 1 : -1) : Math.abs(ext[0] - ext[1]) > 0.05 ? (ext[0] > ext[1] ? -1 : 1) : 0; return l; }

  // the foot and the landing of a ladder in the shown layer: {n, hold the place in front of the rungs, yF its level there, foot [x, z, level] where one gets off, top: {x, z, y} or null, end: how high one gets}
  function solve(l) { if (l.s && l.s.ver === ver) return l.s; const P = (s, a, b) => [l.x + l.n[0] * s * a + l.u[0] * b, l.z + l.n[1] * s * a + l.u[1] * b];
    const base = s => { let y = -1e3; for (const a of [0.45, 0.7]) { const p = P(s, a, 0); y = Math.max(y, foot(p[0], p[1], l.y0 + 0.1)); } return y > l.y0 - 1 ? y : null; }, room = s => { let c = 0; for (const a of [0.4, 0.6, 0.8, 1]) { const p = P(s, a, 0); if (wall.free(p[0], p[1], (base(s) ?? l.y0) + EYE)) c++; } return c + (base(s) != null ? 0.5 : 0); };
    const deck = () => { const [a, b] = [1, -1].map(s => { const p = P(s, 0.6, 0); look(p[0], p[1], l.y1); return under(p[0], p[1], l.y1 + 0.4) > l.y1 - 0.6; }); return a === b ? 0 : a ? -1 : 1; };   // a low ladder at a platform with rails: one climbs on the side without the platform
    const s = l.low && deck() || l.side || (room(1) >= room(-1) ? 1 : -1), yF = base(s) ?? l.y0 - 0.3, hold = P(s, AWAY, 0); let st = null; for (const a of [0.8, 0.65, 1, AWAY]) { const p = P(s, a, 0); if (wall.free(p[0], p[1], yF + EYE)) { const y = foot(p[0], p[1], yF + 0.3); if (y > yF - 1.7) { st = [...p, y]; break; } } }   // the ladder of a tank can end above the ground, on its ring wall
    // where one steps off: through the ladder, to a side, or back; the highest floor there that is at most a step above the last rung
    let top = null, bs = -1e9; for (const [a, b, c] of [[-0.55, 0, 0], [-0.8, 0, 0], [-1.1, 0, 0.1], [-1.4, 0, 0.25], [0.1, 0.75, 0.1], [0.1, -0.75, 0.1], [0.1, 1.05, 0.2], [0.1, -1.05, 0.2], [-0.5, 0.75, 0.2], [-0.5, -0.75, 0.2], [0.95, 0, 0.35], [1.25, 0, 0.4], [0.8, 0.7, 0.4], [0.8, -0.7, 0.4], [0.5, 1.3, 0.6], [0.5, -1.3, 0.6], [1.1, 1.1, 0.7], [1.1, -1.1, 0.7], [-0.9, 1.1, 0.7], [-0.9, -1.1, 0.7], [1.6, 0, 0.7], [0.9, 1.6, 0.9], [0.9, -1.6, 0.9]]) {
      const p = P(s, a, b); look(p[0], p[1], l.y1); const g = land(p[0], p[1]); let y = under(p[0], p[1], l.y1 + 0.4); if (g <= l.y1 + 0.4) y = Math.max(y, g); if (y < l.y1 - 1.7 || y < yF + 1 || !wall.free(p[0], p[1], y + EYE)) continue; const v = y - c * 0.5; if (v > bs + 0.02) { bs = v; top = { x: p[0], z: p[1], y, back: a > 0.5, side: Math.abs(b) > 0.3 }; } }
    return l.s = { ver, n: [l.n[0] * s, l.n[1] * s], hold, yF, foot: st || [...hold, yF], top, end: top ? top.y : Math.max(yF + 0.5, l.y1 - 0.9) }; }

  // the ladder in front of the walker, and whether it goes up or down from here
  function find() { scan(); if (lad || !standing()) return null; const y = feet(), fx = Math.sin(cam.az), fz = -Math.cos(cam.az); let best = null, bs = 1e9;
    for (const l of ladders) { if (Math.abs(l.x - cam.x) > 3 || Math.abs(l.z - cam.z) > 3 || y > l.y1 + 0.6 || y < l.y0 - 2.1 || !M[l.r.k].visible) continue; const s = solve(l);
      for (const d of [1, -1]) { if (d < 0 && !s.top) continue; if (d > 0 ? y > s.yF + 0.45 || y < Math.min(s.yF - 0.45, s.foot[2] - 0.1) : Math.abs(y - s.top.y) > 0.45) continue; const p = d > 0 ? [s.hold[0], s.hold[1]] : [s.top.x, s.top.z], r = Math.hypot(p[0] - cam.x, p[1] - cam.z), dx = l.x - cam.x, dz = l.z - cam.z, q = Math.hypot(dx, dz) || 1, c = (dx * fx + dz * fz) / q; if (Math.min(r, q) > REACH || (c < 0.35 && Math.min(r, q) > 0.6)) continue;
        if (d > 0 && wall.blocked(cam.x, cam.z, p[0], p[1], y + EYE)) continue; const v = Math.min(r, q) + (1 - c) * 1.2; if (v < bs) { bs = v; best = { l, s, d, dist: q }; } } } return best; }

  const label = () => lad ? (lad.auto ? -lad.d : lad.d === 1 && lad.y >= lad.s.end - 0.01 ? -1 : lad.d === -1 && lad.y <= lad.s.yF + 0.01 ? 1 : lad.d) : cand ? cand.d : 0;
  function use() { const d = label(); if (!d) return false; if (lad) { if (lad.ph === 1) { lad.d = d; lad.auto = true; } run(); return true; } const { l, s } = cand; lad = { l, s, d, y: feet(), auto: true, ph: 0, t: 0, p: [cam.x, cam.z], y0: feet(), az: cam.az, da: turn(Math.atan2(-s.n[0], s.n[1]) - cam.az), pt: wk.pitch }; wk.h = EYE; fl = lad.y; off = 0; cand = null; run(); return true; }
  // the keys on a ladder: f up (+) or down (-)
  function climb(f, dt) { if (!lad || lad.ph !== 1 || !f) return; lad.auto = false; lad.d = f > 0 ? 1 : -1; move(f * SPEED * dt); inval(); }
  function move(d) { const s = lad.s; lad.y += d; if (lad.y >= s.end) { lad.y = s.end; if (s.top) leave(1); else lad.auto = false; } else if (d < 0 && lad.y <= s.yF) { lad.y = s.yF; leave(-1); } if (lad) fl = lad.y; }
  function leave(d) { const s = lad.s, p = d > 0 ? [s.top.x, s.top.z] : s.foot; Object.assign(lad, { ph: 2, t: 0, p: [cam.x, cam.z], to: p, y0: lad.y, y1: d > 0 ? s.top.y : s.foot[2], pt: wk.pitch, lk: Math.abs(Math.abs(wk.pitch) - LOOK) < 0.001 /* nobody has looked around on the way */, az: cam.az, da: d > 0 && (s.top.side || s.top.back) ? turn(Math.atan2(p[0] - s.hold[0], -(p[1] - s.hold[1])) - cam.az) : 0 }); run(); }
  function run() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(t) { raf = 0; const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t; if (off) { off *= Math.exp(-dt * 12); if (Math.abs(off) < 0.002) off = 0; }
    if (lad) { const s = lad.s; if (lad.ph === 1) { if (lad.auto) move(lad.d * SPEED * dt); } else { lad.t = Math.min(1, lad.t + dt / (lad.ph ? OFF : ON)); const k = ease(lad.t), to = lad.ph ? lad.to : s.hold; cam.x = mix(lad.p[0], to[0], k); cam.z = mix(lad.p[1], to[1], k); cam.az = lad.az + lad.da * k; if (!lad.ph) { wk.pitch = mix(lad.pt, LOOK * lad.d, k); fl = lad.y; } else { fl = mix(lad.y0, lad.y1, k); if (lad.lk) wk.pitch = mix(lad.pt, -0.08, k); }
        if (lad.t === 1) { if (!lad.ph) lad.ph = 1; else { lad = null; const y = fl; fl = null; put(y); lim(); } } } }
    inval(); if (off || (lad && (lad.ph !== 1 || lad.auto))) raf = requestAnimationFrame(tick); }

  return {
    go, fly, climb, use, scan,
    // the level that the eye height counts from
    base: (x, z) => (fl == null ? ground(x, z) : fl) + off,
    // before every picture of a walk: the words for the button, or nothing
    tick() { cand = find(); const d = label(); return d ? { t: d > 0 ? 'Climb up' : 'Climb down', d } : null; },
    start() { this.end(); scan(); const f = foot(cam.x, cam.z, ground(cam.x, cam.z) + UP); if (standing()) put(f); },
    // the walk ends, or the walker is put somewhere else
    end() { lad = null; fl = null; off = 0; cand = null; },
    touch() { ver++; }, get on() { return !!lad; }, get level() { return fl; }, set level(y) { fl = y; }, get ladders() { scan(); return ladders; }, solve, foot, get cand() { return cand; }, get state() { return lad; }
  };
}
