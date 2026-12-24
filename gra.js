// GPP Work · perimeter of the GRA (ditch, berm and T walls), for information only.
// Ammar 24 Dec: "model the GRA ditch, berm and T walls".
// The items come with the equipment (eq.enc, type EQP, All tab) and are made from drawing 230003 rev 05 by project files gra-perimeter/gragen.py.
// Ditch and berm are ordinary solids of m3d.js. This file, loaded with them, adds what the solids alone cannot do:
//   cut   (item)  areas where the ground is open: the ground sheet of the progress look and the sand of the realistic look are left out there
//   site  (item)  its upper faces are ground: the walker goes down into the ditch and over the berm, and the site lines of the plan inside its outline follow it
//   tw    (item)  rows of T wall units: {z: level of the underside, r: [[E, N, angle, number of units, length factor], ...]}, one unit every 1.36 m to the north (0) or east (90).
//                 The solids of these items with pk are plain bodies for taps and outlines only; the units are drawn here as instances of one shape,
//                 with their joints and the razor wire near the camera and as plain rows further away.

const PITCH = 1.36, UNIT = 1.35, ROW = 16;                                   // m; units per row piece
const HB = 0.5475, HS = 0.16, H1 = 0.32, H2 = 0.641, H3 = 3.659;             // half base, half wall, top of the base edge, foot of the wall, top (section 1 of 230003, sheet 2)
const LA = 0.725, SA = 0.625, LB = 0.55, SB = 0.45, CH = 0.02;               // ends of the two halves of a unit (they interlock by 100 mm), of the base edge, and the bevel of the joint
const WIRE = { y: 4.104, r: 0.295, arm: [0.345, 4.014] };                    // centre and radius of the razor wire coil, tip of the Y post, above the underside of the unit
const NEAR = 160, NEARW = 90, CAP = 900, CAPW = 220, TURNS = 4, SEG = 12;    // m, m, most units drawn in detail, most with wire; turns of the coil per unit and lines per turn
const LOOK = { c: ['#a9a8a4', 'SCREED', 1], j: ['#6e6c67', 'SCREED', 0.55], g: ['#9ba1a7', 'GALV', 0.8] };   // concrete, joint, galvanised steel: [realistic colour, surface, shade in the progress look]

/* ---------- shapes: x across the wall, y along it, z up from the underside ---------- */
class Shape {
  constructor() { this.k = new Map(); }
  poly(k, ...P) { let g = this.k.get(k); if (!g) this.k.set(k, g = []); for (let i = 2; i < P.length; i++) g.push(P[0], P[i - 1], P[i]); }   // anticlockwise seen from outside
}
function unitShape() { const g = new Shape();
  for (const s of [1, -1]) { const p = (x, y, z) => [s * x, s * y, z], Q = (k, ...P) => g.poly(k, ...P.map(q => p(...q)));   // a unit is the same turned by 180 degrees
    Q('c', [HS, -LA + CH, H2], [HS, SA - CH, H2], [HS, SA - CH, H3], [HS, -LA + CH, H3]);
    Q('j', [HS - CH, -LA, H2], [HS, -LA + CH, H2], [HS, -LA + CH, H3], [HS - CH, -LA, H3]); Q('j', [HS, SA - CH, H2], [HS - CH, SA, H2], [HS - CH, SA, H3], [HS, SA - CH, H3]);
    Q('j', [0, -LA, 0], [HS - CH, -LA, 0], [HS - CH, -LA, H3], [0, -LA, H3]); Q('j', [HS - CH, SA, 0], [0, SA, 0], [0, SA, H3], [HS - CH, SA, H3]); Q('j', [0, -SA, 0], [0, -LA, 0], [0, -LA, H3], [0, -SA, H3]);
    Q('j', [HS, -LA, H2], [HS, -LA + CH, H2], [HS - CH, -LA, H2]); Q('j', [HS, SA, H2], [HS - CH, SA, H2], [HS, SA - CH, H2]);
    Q('c', [HB, -LB, H1], [HB, SB, H1], [HS, SB, H2], [HS, -LB, H2]); Q('c', [HS, -LA, H1], [HB, -LB, H1], [HS, -LB, H2]); Q('c', [HB, SB, H1], [HS, SA, H1], [HS, SB, H2]);
    Q('c', [HS, -LA, H1], [HS, -LB, H2], [HS, -LA, H2]); Q('c', [HS, SA, H1], [HS, SA, H2], [HS, SB, H2]);
    Q('c', [HB, -LB, 0], [HB, SB, 0], [HB, SB, H1], [HB, -LB, H1]); Q('c', [HS, -LA, 0], [HB, -LB, 0], [HB, -LB, H1], [HS, -LA, H1]); Q('c', [HB, SB, 0], [HS, SA, 0], [HS, SA, H1], [HB, SB, H1]);
    Q('c', [0, -LA, H3], [HS - CH, -LA, H3], [HS, -LA + CH, H3], [HS, SA - CH, H3], [HS - CH, SA, H3], [0, SA, H3]); }
  return g; }
// a row of units as one body, UNIT long
function rowShape() { const g = new Shape(), h = UNIT / 2, P = [[HB, 0], [HB, H1], [HS, H2], [HS, H3], [-HS, H3], [-HS, H2], [-HB, H1], [-HB, 0]];
  for (let i = 1; i < P.length; i++) { const [a, b] = P[i - 1], [c, d] = P[i]; g.poly('c', [a, -h, b], [a, h, b], [c, h, d], [c, -h, d]); }
  for (const s of [1, -1]) { const y = -s * h, q = (a, b) => [s * a, y, b]; g.poly('c', q(-HB, 0), q(HB, 0), q(HB, H1), q(-HB, H1)); g.poly('c', q(-HB, H1), q(HB, H1), q(HS, H2), q(-HS, H2)); g.poly('c', q(-HS, H2), q(HS, H2), q(HS, H3), q(-HS, H3)); }
  return g; }
function postShape() { const g = new Shape(), t = 0.02; for (const s of [1, -1]) { const [X, Z] = WIRE.arm, l = Math.hypot(X, Z - H3), ux = s * X / l, uz = (Z - H3) / l, nx = -uz * t, nz = ux * t, a = [[nx, -t, H3 + nz], [nx, t, H3 + nz], [-nx, t, H3 - nz], [-nx, -t, H3 - nz]], b = a.map(p => [p[0] + ux * l, p[1], p[2] + uz * l]);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.poly('g', a[j], a[i], b[i], b[j]); } g.poly('g', b[3], b[2], b[1], b[0]); }
  return g; }
const coil = (() => { const o = [], at = i => { const t = i / SEG * 2 * Math.PI; return [Math.cos(t) * WIRE.r, (i / (SEG * TURNS) - 0.5) * PITCH, WIRE.y + Math.sin(t) * WIRE.r]; }; for (let i = 0; i < SEG * TURNS; i++) o.push(at(i), at(i + 1)); return o; })();

export function create({ THREE, scene, camera, E0, N0, FGL, shade, colour, gridOf, levelAt, LVL }) {
  let RL = null, shown = false, last = null, grid = null, lid = null, lines = null, edges = null, wire = null; const U = [], C = [], mesh = [], region = [];   // U: units, C: row pieces [x, y, z, angle, length factor, units from, to]
  const dir = a => { const t = a * Math.PI / 180; return [Math.cos(t), Math.sin(t)]; };
  const own = new THREE.MeshBasicMaterial({ vertexColors: true }), none = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), wireM = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.8 });

  // the shape turned by a, in the axes of the view, with the shade of the progress look in its colours
  function geometry(S, a) { const [c, s] = dir(a), pos = [], col = [], run = [];
    for (const [k, P] of S.k) { run.push([k, pos.length / 3, P.length]); for (let i = 0; i < P.length; i += 3) { const V = P.slice(i, i + 3).map(p => [p[0] * c - p[1] * s, p[2], -(p[0] * s + p[1] * c)]), [A, B, D] = V, u = B.map((v, j) => v - A[j]), w = D.map((v, j) => v - A[j]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, q = shade(n[0] / l, n[1] / l, n[2] / l) * LOOK[k][2]; for (const v of V) { pos.push(...v); col.push(q, q, q); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3)); g.userData.run = run; return g; }
  function dress(g) { if (g.attributes.rn) return; const n = g.attributes.position.count, rn = new Int8Array(n * 4), rc = new Uint8Array(n * 4);
    for (const [k, v0, vn] of g.userData.run) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(g.attributes.position.array.slice(v0 * 3, (v0 + vn) * 3), 3)); RL.dress(q, LOOK[k][1], LOOK[k][0], 0); rn.set(q.attributes.rn.array, v0 * 4); rc.set(q.attributes.rc.array, v0 * 4); }
    g.setAttribute('rn', new THREE.BufferAttribute(rn, 4, true)); g.setAttribute('rc', new THREE.BufferAttribute(rc, 4, true)); }
  const m4 = new THREE.Matrix4(); const put = (m, i, x, y, z, a, f) => { const sx = a === 90 ? f : 1, sz = a === 0 ? f : 1; m4.set(sx, 0, 0, x, 0, 1, 0, y, 0, 0, sz, z, 0, 0, 0, 1); m.setMatrixAt(i, m4); };

  function load(L) {
    for (const it of L) { if (it.site) for (const g of it.g) region.push(g.p); if (!it.tw) continue;
      for (const [e, n, a, c, f = 1] of it.tw.r) { const [cs, sn] = dir(a), dx = a === 90 ? 1 : -sn, dn = a === 90 ? 0 : cs;   // the row runs east for 90, else along the unit
        for (let i = 0; i < c; i += ROW) { const k = Math.min(ROW, c - i), u0 = U.length; for (let j = i; j < i + k; j++) U.push([e + dx * PITCH * j - E0, it.tw.z - FGL, N0 - n - dn * PITCH * j, a, f]); const m = (U[u0][0] + U[U.length - 1][0]) / 2, z = (U[u0][2] + U[U.length - 1][2]) / 2; C.push([m, it.tw.z - FGL, z, a, c === 1 ? f : (k * PITCH + (i + k < c ? 0 : UNIT - PITCH)) / UNIT, u0, U.length]); } } }
    // instances per direction of the wall, because the shade of a face is part of the shape
    const S = { unit: unitShape(), row: rowShape(), post: postShape() }, add = (kind, a, n, mat) => { const g = geometry(S[kind], a), m = new THREE.InstancedMesh(g, mat || own, Math.max(1, n)); m.frustumCulled = false; m.renderOrder = 1; m.visible = false; m.count = 0; scene.add(m); const q = { m, g, kind, a, cap: n, mat }; mesh.push(q); return q; };
    for (const a of new Set(U.map(u => u[3]))) { const nu = U.filter(u => u[3] === a).length, rows = C.filter(c => c[3] === a); add('unit', a, Math.min(CAP, nu)); add('row', a, rows.length); add('post', a, Math.min(CAPW, nu));
      const s = add('row', a, rows.length, none); s.cast = true; rows.forEach((c, i) => put(s.m, i, c[0], c[1], c[2], a, c[4])); s.m.count = rows.length; }   // the shadow of the walls: always all rows, never seen themselves, so it does not change when the detail moves with the camera
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CAPW * coil.length * 3), 3).setUsage(THREE.DynamicDrawUsage)); wg.setDrawRange(0, 0); wire = new THREE.LineSegments(wg, wireM); wire.frustumCulled = false; wire.renderOrder = 1; wire.visible = false; scene.add(wire);
    // the lid over ditch and berm: not drawn itself, it marks its pixels, and the ground is left out where the mark is
    const P = []; for (const it of L) for (const q of it.cut || []) { const v = q.map(p => [p[0] - E0, 0.004, N0 - p[1]]), up = (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) > 0; for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) P.push(...v[a], ...(up ? [...v[b], ...v[c]] : [...v[c], ...v[b]])); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); lid = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp })); lid.frustumCulled = false; lid.visible = false; scene.add(lid);
    // where the walker stands: the upper faces of ditch, berm and gravel bed
    const T = []; for (const it of L) if (it.site || it.tw) for (const s of (LVL.get(it) || { P: [] }).P) { if (s.k !== 'm' || s.pk) continue; const v = new Float32Array(s.m.length); for (let i = 0; i < v.length; i += 3) { v[i] = s.w[0] + s.m[i] / 1000 - E0; v[i + 1] = s.w[2] + s.m[i + 2] / 1000 - FGL; v[i + 2] = N0 - s.w[1] - s.m[i + 1] / 1000; }
      for (let i = 0; i < s.i.length; i += 3) { const [a, b, c] = [s.i[i] * 3, s.i[i + 1] * 3, s.i[i + 2] * 3]; if ((v[b + 2] - v[a + 2]) * (v[c] - v[a]) - (v[b] - v[a]) * (v[c + 2] - v[a + 2]) > 0.01) T.push([v, a, b, c]); } }
    grid = gridOf(T); theme(); }

  // units near the camera in detail, the rest as rows
  function tick() { if (!shown || !U.length) return; const p = camera.position; if (last && Math.hypot(p.x - last[0], p.y - last[1], p.z - last[2]) < 8) return; last = [p.x, p.y, p.z];
    const N = {}, D = C.map(c => [Math.hypot(Math.max(0, Math.abs(p.x - c[0]) - (c[3] === 90 ? 10.9 : 0)), p.y - c[1], Math.max(0, Math.abs(p.z - c[2]) - (c[3] === 0 ? 10.9 : 0))), c]).sort((a, b) => a[0] - b[0]);
    for (const q of mesh) if (!q.cast) { q.m.count = 0; N[q.kind + q.a] = q; } const w = wire.geometry.attributes.position.array; let nw = 0;
    for (const [d, c] of D) { const u = N['unit' + c[3]], o = N['post' + c[3]]; if (d < NEAR && u.m.count + c[6] - c[5] <= u.cap) { for (let i = c[5]; i < c[6]; i++) { const v = U[i]; put(u.m, u.m.count++, v[0], v[1], v[2], v[3], v[4]);
          if (d < NEARW && nw < CAPW && o.m.count < o.cap) { put(o.m, o.m.count++, v[0], v[1], v[2], v[3], 1); const [cs, sn] = dir(v[3]); let k = nw++ * coil.length * 3; for (const q of coil) { const y = q[1] * v[4]; w[k++] = v[0] + q[0] * cs - y * sn; w[k++] = v[1] + q[2]; w[k++] = v[2] - q[0] * sn - y * cs; } } } }
      else { const r = N['row' + c[3]]; put(r.m, r.m.count++, c[0], c[1], c[2], c[3], c[4]); } }
    for (const k in N) { const a = N[k].m.instanceMatrix; a.clearUpdateRanges(); if (N[k].m.count) { a.addUpdateRange(0, N[k].m.count * 16); a.needsUpdate = true; } }
    const a = wire.geometry.attributes.position; a.clearUpdateRanges(); if (nw) { a.addUpdateRange(0, nw * coil.length * 3); a.needsUpdate = true; } wire.geometry.setDrawRange(0, nw * coil.length); }

  // vis: the items are on the shown tab
  function show(vis) { if (vis && !shown) last = null; shown = vis; for (const q of mesh) q.m.visible = vis && (!q.cast || !!RL); wire.visible = vis; lid.visible = vis; lid.renderOrder = RL ? -3.5 : 2; if (lines) { lines.visible = !vis; edges.visible = vis && !RL; } }
  function look(r) { RL = r || null; for (const q of mesh) { if (RL) { dress(q.g); if (q.cast) RL.cast(q.m); } if (!q.cast) q.m.material = RL ? RL.mat : own; } theme(); show(shown); }
  function theme() { own.color.copy(colour()); wireM.color.set(RL ? '#8b9196' : own.color); if (edges) edges.material.color.copy(own.color).multiplyScalar(0.45); }

  const inside = (P, x, z, t) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], ex = b[0] - a[0], ey = b[1] - a[1], d = (ex * (N0 - z - a[1]) - ey * (x + E0 - a[0])) / Math.hypot(ex, ey); if (Math.abs(d) <= t) continue; if (s && Math.sign(d) !== s) return false; s = Math.sign(d); } return true; };   // P: convex, plan coordinates
  const open = (x, z, t = 0) => region.some(P => inside(P, x, z, t));
  // the site lines of the plan that run inside ditch and berm: a drawing of their own, flat while the solids are not shown and on their edges while they are
  function split(roads) { if (lines || !region.length || !roads) return; const p = roads.geometry.attributes.position.array, a = [], b = []; for (let i = 0; i < p.length; i += 6) (open(p[i], p[i + 2], 0.05) && open(p[i + 3], p[i + 5], 0.05) ? b : a).push(...p.subarray(i, i + 6));
    const geo = q => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(q), 3)); return g; }; roads.geometry.dispose(); roads.geometry = geo(a); lines = new THREE.LineSegments(geo(b), roads.material); lines.frustumCulled = false; lines.renderOrder = roads.renderOrder; scene.add(lines);
    const e = [], y = (x, z) => (levelAt(grid, x, z, 0.06) || 0) + 0.03;   // in short pieces: a line of a kilometre loses its depth, and one across the corner has to follow the slopes
    for (let i = 0; i < b.length; i += 6) { const dx = b[i + 3] - b[i], dz = b[i + 5] - b[i + 2], n = Math.ceil(Math.hypot(dx, dz) / (Math.min(Math.abs(dx), Math.abs(dz)) > 0.1 ? 0.5 : 5)); let q = null; for (let j = 0; j <= n; j++) { const x = b[i] + dx * j / n, z = b[i + 2] + dz * j / n, w = [x, y(x, z), z]; if (q) e.push(...q, ...w); q = w; } }
    edges = new THREE.LineSegments(geo(e), new THREE.LineBasicMaterial()); edges.frustumCulled = false; edges.renderOrder = 1; scene.add(edges); theme(); show(shown); }

  return { load, tick, show, look, theme, split, open, level: (x, z) => shown && grid ? levelAt(grid, x, z) : null, get count() { return U.length; }, dbg: { mesh, U, C, get lid() { return lid; }, get lines() { return lines; }, get edges() { return edges; }, get wire() { return wire; } } };
}
