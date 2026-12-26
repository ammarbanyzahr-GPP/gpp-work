// A dog in the realistic look, just for fun (Ammar 26 Dec: "add a dog appearing in random location in realistic mode, just for fun").
// It stands or sits somewhere at random near the place one looks at, on free ground or on the floor of a room, and turns up at another place once one has gone elsewhere.
// It looks at the viewer and wags its tail when one comes near or taps it. It is no item of the app: no pop-up, no count, no report, no mark for new models.
//  - Loaded by m3d.js the first time the realistic look is on. Its shape is worked out here once for each pose (about 7,000 corners), there is no data file.
//  - Very light on purpose (Ammar 26 Dec: "keep it very light and basic"): it moves only in pictures that are drawn anyway, and for WAG seconds after one comes near or taps it.

const WAG = 4, CLOSE = 14;                       // s; m: from here on it notices the walker
const NEAR = 7, FAR = 38, GONE = 65;             // m: how far from the walker it turns up, and from where on it is somewhere else
const SEEN = 12, LOST = 4;                       // 3D view: a new place is looked for from this many pixels for a metre on, and it is drawn down to so many
const CELL = 0.0175;                             // m: how fine its skin is

/* ---------- the shape: round pieces that flow into each other, nose to +x, y up, the feet on 0 ----------
   ['c', from, radius, to, radius, colour, blend] a limb; ['e', middle, half sizes, colour, blend, turn round x, y, z] an egg. m: the same on the other side too. */
const TAN = [196, 146, 88], CREAM = [238, 222, 192], DARK = [104, 68, 42], SADDLE = [158, 108, 62], BLACK = [28, 24, 22], PINK = [214, 120, 118], ORANGE = [236, 112, 30];
const HEAD = (x, y) => [   // x, y: where the head sits on the neck
  ['e', [x + 0.035, y + 0.045, 0], [0.098, 0.078, 0.074], TAN, 0.03], ['e', [x + 0.085, y + 0.062, 0.026], [0.035, 0.026, 0.026], TAN, 0.03, , 'm'],
  ['c', [x + 0.09, y + 0.022, 0], 0.052, [x + 0.205, y + 0.004, 0], 0.036, CREAM, 0.035], ['c', [x + 0.09, y - 0.018, 0], 0.036, [x + 0.178, y - 0.028, 0], 0.021, CREAM, 0.014]];
const POSES = {
  stand: { head: [0.375, 0.685], neck: [[0.25, 0.53], [0.385, 0.70]], tail: [[-0.35, 0.565], [-0.425, 0.60], [-0.50, 0.68], [-0.535, 0.78], [-0.515, 0.86]], collar: [0.322, 0.625, 0.86], P: [
    ['e', [0.165, 0.475, 0], [0.190, 0.158, 0.118], TAN, 0.05], ['e', [0.225, 0.42, 0], [0.115, 0.115, 0.082], CREAM, 0.05], ['c', [0.08, 0.485, 0], 0.132, [-0.20, 0.515, 0], 0.103, TAN, 0.07], ['c', [0.10, 0.52, 0], 0.112, [-0.20, 0.535, 0], 0.096, SADDLE, 0.05], ['e', [-0.255, 0.515, 0], [0.128, 0.122, 0.102], TAN, 0.06],
    ['c', [0.245, 0.545, 0], 0.103, [0.385, 0.70, 0], 0.071, TAN, 0.06],
    ['c', [0.195, 0.43, 0.075], 0.068, [0.165, 0.29, 0.085], 0.042, TAN, 0.05, , 'm'], ['c', [0.165, 0.29, 0.085], 0.041, [0.185, 0.10, 0.082], 0.0265, TAN, 0.008, , 'm'], ['c', [0.185, 0.10, 0.082], 0.0275, [0.195, 0.045, 0.082], 0.028, CREAM, 0.008, , 'm'], ['e', [0.215, 0.030, 0.082], [0.052, 0.030, 0.037], CREAM, 0.018, , 'm'],
    ['c', [-0.265, 0.49, 0.065], 0.090, [-0.205, 0.325, 0.088], 0.054, TAN, 0.05, , 'm'], ['c', [-0.205, 0.325, 0.088], 0.052, [-0.340, 0.180, 0.086], 0.029, TAN, 0.008, , 'm'], ['c', [-0.340, 0.180, 0.086], 0.028, [-0.318, 0.045, 0.086], 0.026, CREAM, 0.008, , 'm'], ['e', [-0.290, 0.030, 0.086], [0.052, 0.030, 0.036], CREAM, 0.018, , 'm']] },
  sit: { head: [0.255, 0.715], neck: [[0.12, 0.55], [0.255, 0.73]], tail: [[-0.30, 0.085], [-0.38, 0.050], [-0.47, 0.040], [-0.56, 0.060], [-0.63, 0.105]], collar: [0.192, 0.655, 0.93], P: [
    ['e', [0.085, 0.475, 0], [0.135, 0.180, 0.116], TAN, 0.05, [0, 0, 0.25]], ['e', [0.150, 0.445, 0], [0.085, 0.140, 0.080], CREAM, 0.05], ['c', [0.03, 0.44, 0], 0.128, [-0.155, 0.225, 0], 0.128, TAN, 0.07], ['c', [0.00, 0.50, 0], 0.096, [-0.19, 0.27, 0], 0.112, SADDLE, 0.05], ['e', [-0.185, 0.165, 0], [0.145, 0.145, 0.125], TAN, 0.06],
    ['c', [0.115, 0.575, 0], 0.100, [0.255, 0.73, 0], 0.071, TAN, 0.06],
    ['c', [0.115, 0.42, 0.072], 0.066, [0.120, 0.27, 0.080], 0.042, TAN, 0.05, , 'm'], ['c', [0.120, 0.27, 0.080], 0.040, [0.165, 0.10, 0.078], 0.0265, TAN, 0.008, , 'm'], ['c', [0.165, 0.10, 0.078], 0.0275, [0.178, 0.045, 0.078], 0.028, CREAM, 0.008, , 'm'], ['e', [0.200, 0.030, 0.078], [0.052, 0.030, 0.037], CREAM, 0.018, , 'm'],
    ['e', [-0.105, 0.165, 0.115], [0.150, 0.118, 0.062], TAN, 0.04, [0, 0, 0.35], 'm'], ['c', [-0.02, 0.150, 0.135], 0.048, [-0.135, 0.050, 0.140], 0.030, TAN, 0.03, , 'm'], ['c', [-0.13, 0.036, 0.140], 0.030, [0.02, 0.030, 0.150], 0.028, CREAM, 0.008, , 'm'], ['e', [0.040, 0.028, 0.150], [0.050, 0.028, 0.036], CREAM, 0.018, , 'm']] } };

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// {pos, nor, col: three numbers for each corner; gl: 1 where it shines; idx; hw, tw: how far a corner goes with the head and with the tail; pose}
// It is worked out in small steps (yield), so that the view does not stop meanwhile
export function* shape(name) {
  const T = POSES[name], L = [], tl = [], q3 = (a, b, c, d, t) => a.map((_, i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t));
  T.tail.forEach((p, i, A) => { tl.push(p); if (i < A.length - 1) for (const t of [1 / 3, 2 / 3]) tl.push(q3(A[i - 1] || p, p, A[i + 1], A[i + 2] || A[i + 1], t)); }); const thick = i => 0.036 - 0.021 * i / (tl.length - 1);   // the tail as a smooth bend
  const put = (p, s) => { const m = q => [q[0], q[1], q[2] * s], c = p[0] === 'c', f = { c, a: m(p[1]), col: p[c ? 5 : 3], k: p[c ? 6 : 4] }; if (c) { f.r = p[2]; const b = m(p[3]); f.d = b.map((v, i) => v - f.a[i]); f.l = f.d.reduce((q, v) => q + v * v, 0); f.e = p[4] - p[2]; } else { f.s = p[2]; const [x, y, z] = p[5] || [0, 0, 0], X = [x * s, y * s, z]; // turned back into its own axes
        const mx = [Math.cos(X[0]), Math.sin(X[0])], my = [Math.cos(X[1]), Math.sin(X[1])], mz = [Math.cos(X[2]), Math.sin(X[2])]; f.t = v => { let [i, j, k] = v; [i, j] = [i * mz[0] + j * mz[1], -i * mz[1] + j * mz[0]]; [i, k] = [i * my[0] - k * my[1], i * my[1] + k * my[0]]; [j, k] = [j * mx[0] + k * mx[1], -j * mx[1] + k * mx[0]]; return [i, j, k]; }; f.turned = !!p[5]; }
    L.push(f); };
  for (const p of [...T.P, ...HEAD(...T.head), ...tl.slice(1).map((q, i) => ['c', [...tl[i], 0], thick(i), [...q, 0], thick(i + 1), i > 8 ? CREAM : i > 1 ? SADDLE : TAN, i ? 0.006 : 0.04])]) { put(p, 1); if (p[p.length - 1] === 'm') put(p, -1); }
  const one = (f, x, y, z) => { x -= f.a[0]; y -= f.a[1]; z -= f.a[2]; if (f.c) { const t = Math.max(0, Math.min(1, (x * f.d[0] + y * f.d[1] + z * f.d[2]) / f.l)); return Math.hypot(x - t * f.d[0], y - t * f.d[1], z - t * f.d[2]) - f.r - t * f.e; }
    if (f.turned) [x, y, z] = f.t([x, y, z]); const [a, b, c] = f.s, p = Math.hypot(x / a, y / b, z / c), q = Math.hypot(x / a / a, y / b / b, z / c / c); return q < 1e-9 ? -Math.min(a, b, c) : p * (p - 1) / q; };
  const dist = (x, y, z) => { let d = 1e9; for (const f of L) { const e = one(f, x, y, z), h = Math.max(f.k - Math.abs(d - e), 0) / f.k; d = Math.min(d, e) - h * h * f.k / 4; } return d; };
  // the skin: one corner in every cell that it runs through, pulled onto it. Only the blocks of 4 x 4 x 4 cells near the skin are worked out
  const b0 = [-0.70, -0.03, -0.22], n = [Math.ceil(1.36 / CELL / 4) * 4, Math.ceil(0.98 / CELL / 4) * 4, Math.ceil(0.44 / CELL / 4) * 4], sx = 1, sy = n[0] + 1, sz = sy * (n[1] + 1), V = new Float32Array(sz * (n[2] + 1)).fill(1), at = i => [b0[0] + i[0] * CELL, b0[1] + i[1] * CELL, b0[2] + i[2] * CELL];
  for (let k = 0; k < n[2]; k += 4) for (let j = 0; j < n[1]; j += 4, yield) for (let i = 0; i < n[0]; i += 4) { const d = dist(...at([i + 2, j + 2, k + 2])); if (Math.abs(d) > CELL * 5) { if (d < 0) for (let c = 0; c <= 4; c++) for (let b = 0; b <= 4; b++) for (let a = 0; a <= 4; a++) { const q = i + a + (j + b) * sy + (k + c) * sz; if (V[q] === 1) V[q] = -1; } continue; }
    for (let c = 0; c <= 4; c++) for (let b = 0; b <= 4; b++) for (let a = 0; a <= 4; a++) V[i + a + (j + b) * sy + (k + c) * sz] = dist(...at([i + a, j + b, k + c])); }
  const pos = [], nor = [], col = [], gl = [], idx = [], id = new Int32Array(V.length).fill(-1), E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], off = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz];
  const slope = (x, y, z) => { const h = 0.002, g = [dist(x + h, y, z) - dist(x - h, y, z), dist(x, y + h, z) - dist(x, y - h, z), dist(x, y, z + h) - dist(x, y, z - h)], l = Math.hypot(...g) || 1; return g.map(v => v / l); };
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++, yield) for (let i = 0; i < n[0]; i++) { const q = i + j * sy + k * sz; let m = 0; for (let c = 0; c < 8; c++) if (V[q + off[c]] < 0) m |= 1 << c; if (!m || m === 255) continue;
    let x = 0, y = 0, z = 0, w = 0; for (const [a, b] of E) { const u = V[q + off[a]], v = V[q + off[b]]; if (u < 0 === v < 0) continue; const t = u / (u - v), g = c => [c & 1, c >> 1 & 1, c >> 2], A = g(a), Z = g(b); x += A[0] + t * (Z[0] - A[0]); y += A[1] + t * (Z[1] - A[1]); z += A[2] + t * (Z[2] - A[2]); w++; }
    let p = at([i + x / w, j + y / w, k + z / w]); { const d = dist(...p), g = slope(...p); p = p.map((v, i) => v - g[i] * Math.max(-CELL, Math.min(CELL, d))); }
    id[q] = pos.length / 3; pos.push(...p); nor.push(...slope(...p)); gl.push(0); let c = [0, 0, 0], s = 0; for (const f of L) { const e = Math.exp(-one(f, ...p) / 0.007); s += e; c = c.map((v, i) => v + e * f.col[i]); } col.push(...c.map(v => v / s)); }
  for (let k = 1; k < n[2]; k++) for (let j = 1; j < n[1]; j++) for (let i = 1; i < n[0]; i++) { const q = i + j * sy + k * sz, u = V[q] < 0; for (const [d, a, b] of [[sx, sy, sz], [sy, sz, sx], [sz, sx, sy]]) { if (u === V[q + d] < 0) continue; const A = id[q - a - b], B = id[q - b], C = id[q], D = id[q - a]; if (Math.min(A, B, C, D) < 0) continue; if (u) idx.push(A, B, C, A, C, D); else idx.push(A, C, B, A, D, C); } }
  // eyes, nose, tongue, ears: small balls; the collar: a ring round the neck
  const ball = (c, r, k, g, U = 10, W = 7, T = v => v) => { const o = pos.length / 3; for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) { const a = i / U * 2 * Math.PI, b = j / W * Math.PI, d = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)], m = d.map((v, i) => v / r[i]), l = Math.hypot(...m); const e = T(d.map((v, i) => v * r[i])); pos.push(...c.map((v, i) => v + e[i])); nor.push(...T(m.map(v => v / l))); col.push(...k); gl.push(g); if (i < U && j < W) { const e = o + j * (U + 1) + i; idx.push(e, e + 1, e + U + 1, e + 1, e + U + 2, e + U + 1); } } };
  const [hx, hy] = T.head; for (const s of [1, -1]) { ball([hx + 0.112, hy + 0.066, s * 0.043], [0.0130, 0.0145, 0.0130], BLACK, 1); const [cx, sx] = [Math.cos(0.36), Math.sin(0.36) * s], [cy, sy] = [Math.cos(0.30), Math.sin(0.30)]; ball([hx - 0.010, hy + 0.052, s * 0.086], [0.036, 0.070, 0.011], DARK, 0, 16, 12, ([x, y, z]) => { [x, y] = [x * cy - y * sy, x * sy + y * cy]; return [x, y * cx + z * sx, z * cx - y * sx]; }); } ball([hx + 0.238, hy + 0.018, 0], [0.018, 0.016, 0.022], BLACK, 1); ball([hx + 0.192, hy - 0.034, 0], [0.034, 0.007, 0.019], PINK, 1);
  { const [cx, cy, a] = T.collar, o = pos.length / 3, U = 32, W = 6, X = [Math.sin(a), -Math.cos(a)], Y = [Math.cos(a), Math.sin(a)]; for (let i = 0; i <= U; i++) { const t = i / U * 2 * Math.PI, d = [Math.cos(t) * X[0], Math.cos(t) * X[1], Math.sin(t)]; let r = 0.05; for (let k = 0; k < 8; k++) r -= dist(cx + d[0] * r, cy + d[1] * r, d[2] * r);   // it lies on the neck all round
      for (let j = 0; j <= W; j++) { const b = j / W * 2 * Math.PI, c = Math.cos(b), e = Math.sin(b), q = r + 0.001 + 0.007 * c; pos.push(cx + d[0] * q + Y[0] * 0.013 * e, cy + d[1] * q + Y[1] * 0.013 * e, d[2] * q); nor.push(d[0] * c + Y[0] * e, d[1] * c + Y[1] * e, d[2] * c); col.push(...ORANGE); gl.push(0); if (i < U && j < W) { const v = o + i * (W + 1) + j; idx.push(v, v + W + 1, v + 1, v + 1, v + W + 1, v + W + 2); } } } }
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], u = [0, 1, 2].map(q => pos[b + q] - pos[a + q]), v = [0, 1, 2].map(q => pos[c + q] - pos[a + q]); if ((u[1] * v[2] - u[2] * v[1]) * (nor[a] + nor[b] + nor[c]) + (u[2] * v[0] - u[0] * v[2]) * (nor[a + 1] + nor[b + 1] + nor[c + 1]) + (u[0] * v[1] - u[1] * v[0]) * (nor[a + 2] + nor[b + 2] + nor[c + 2]) < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; if (i % 3000 === 0) yield; }   // all seen from outside
  // what goes with the head (from the shoulders up the neck) and with the tail (more and more towards its tip)
  const N = pos.length / 3, hw = new Float32Array(N), tw = new Float32Array(N), [[ax, ay], [bx, by]] = T.neck, nl = (bx - ax) ** 2 + (by - ay) ** 2, t0 = tl[0]; for (let i = 0; i < N; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; hw[i] = smooth(0.05, 0.95, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / nl); if (x < t0[0] + 0.01 && Math.abs(z) < 0.05 && (name === 'stand' ? y > t0[1] - 0.05 : y < 0.16)) tw[i] = smooth(0, 0.16, Math.hypot(x - t0[0], y - t0[1]) - 0.03); }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), col: Uint8Array.from(col, v => Math.round(v)), gl, idx, hw, tw, pose: T };
}

// H: what m3d.js hands over. ground(x, z): the level of the ground; hole(x, z): it is open there; foot(x, z, top): the floor or ground a walker stands on, null before the first walk; soft(ray, far): furniture or a light in the way; view(): the size of the picture
export function create(H) {
  const { THREE, scene, camera, cam, wk, M, REC, B, RL, E0, N0, FGL, inPoly, hitBox, hitTri, frHit, inval, view } = H;
  const G = {}, mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), RL.mat, 1); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1; scene.add(mesh); RL.cast(mesh);
  let at = null, L = [], since = 0, tm = 0, anim = 0, until = -1e9, near = false, yaw = 0, pit = 0, last = 0, said = '', size = 0, no = null; const first = { w: 1, o: 1 }, die = () => Math.random() < 0.5 ? 'stand' : 'sit'; let next = die();   // at: where it is {x, y, z, a: turned by, pose, inn: in a room}; no: from where nothing was found the last time
  const rnd = (a, b) => a + (b - a) * Math.random(), v = new THREE.Vector3(), ray = new THREE.Ray();

  // its shape, a few milliseconds at a time
  async function make(name) { if (G[name]) return; G[name] = 1; const it = shape(name); let r, e = performance.now(); for (;;) { const t = performance.now(), ms = Math.max(10, Math.min(60, (t - e) / 4)) /* longer steps where the pictures are slow */; do r = it.next(); while (!r.done && performance.now() - t < ms); if (r.done) break; e = performance.now(); await new Promise(q => setTimeout(q, 4)); }
    const S = r.value, n = S.hw.length, g = new THREE.BufferGeometry(), rn = new Int8Array(n * 4), rc = new Uint8Array(n * 4), pos = S.pos.slice(); for (let i = 0; i < n; i++) { rn.set([0, 1, 2].map(k => Math.round(S.nor[i * 3 + k] * 127)), i * 4); rn[i * 4 + 3] = S.gl[i] ? RL.K.STEEL : RL.K.FABRIC; rc.set(S.col.subarray(i * 3, i * 3 + 3), i * 4); rc[i * 4 + 3] = 15; }
    g.setIndex(S.idx); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('rn', new THREE.BufferAttribute(rn, 4, true).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('rc', new THREE.BufferAttribute(rc, 4, true));
    G[name] = { g, S, I: Uint32Array.from([...S.hw.keys()].filter(i => S.hw[i] > 0 || S.tw[i] > 0)), inn: 0 }; inval(); }

  /* ----- where it can be ----- */
  // what the shown layer draws in a box on plan, above the level y
  function around(x0, z0, x1, z1, y) { L = []; for (const r of REC.values()) { const b = r.bb; if (b && M[r.k].visible && b[0] < x1 && b[3] > x0 && b[2] < z1 && b[5] > z0 && b[4] > y) L.push(r); } }
  const OPEN = ['CT', 'ICT', 'DCH', 'CB'];   // open at the ground
  function blocked(x, y, z) { const q = 0.62, x0 = x - q, x1 = x + q, z0 = z - q, z1 = z + q, y1 = y + 1; for (const r of L) { const b = r.bb, y0 = OPEN.includes(r.it.ty) ? y - 0.4 : y + 0.07; if (b[0] > x1 || b[3] < x0 || b[2] > z1 || b[5] < z0 || b[1] > y1 || b[4] < y0) continue;
      if (r.fr) { for (const m of r.fr) { const d = [0, 1, 2].map(i => m.b[i] - m.a[i]), l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], t = l ? Math.max(0, Math.min(1, ((x - m.a[0]) * d[0] + (y + 0.6 - m.a[1]) * d[1] + (z - m.a[2]) * d[2]) / l)) : 0; if (Math.hypot(x - m.a[0] - t * d[0], y + 0.6 - m.a[1] - t * d[1], z - m.a[2] - t * d[2]) < 0.75) return true; } continue; }
      const p = B[r.k].pos; for (let i = r.v0 * 3, e = (r.v0 + r.vn) * 3; i < e; i += 9) if (Math.min(p[i], p[i + 3], p[i + 6]) < x1 && Math.max(p[i], p[i + 3], p[i + 6]) > x0 && Math.min(p[i + 2], p[i + 5], p[i + 8]) < z1 && Math.max(p[i + 2], p[i + 5], p[i + 8]) > z0 && Math.min(p[i + 1], p[i + 4], p[i + 7]) < y1 && Math.max(p[i + 1], p[i + 4], p[i + 7]) > y0) return true; }
    for (const [a, b, c, d, e, f, l] of [[x - q, y + 0.3, z, 1, 0, 0, 2 * q], [x, y + 0.3, z - q, 0, 0, 1, 2 * q], [x, y + 1.1, z, 0, -1, 0, 1]]) { ray.origin.set(a, b, c); ray.direction.set(d, e, f); if (H.soft(ray, l)) return true; } return false; }
  // is something of the model on the straight way from a to b
  function hidden(a, b) { v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const far = v.length(), d = v.clone().divideScalar(far), o = new THREE.Vector3(...a); for (const r of L) { if (!hitBox(o, d, r.bb)) continue; if (r.fr) { if (frHit(o, d, r) < far) return true; continue; } const p = B[r.k].pos; for (let i = r.v0 * 3, e = (r.v0 + r.vn) * 3; i < e; i += 9) { const t = hitTri(o, d, p, i); if (t > 0 && t < far) return true; } } return false; }
  function room(x, z, y) { for (const r of L) { const it = r.it, p = r.P && r.P[0]; if (!(it.ty === 'ARM' || (it.ty === 'AXT' && it.xk === 'room')) || !p || !p.rings || /\(outside\)/i.test(it.nm || '') || Math.abs(p.z1 - FGL - y) > 0.35) continue; let c = false; for (const g of p.rings) if (inPoly(x + E0, N0 - z, g)) c = !c; if (c) return true; } return false; }
  const level = (x, z, top) => { const y = H.foot(x, z, top); return y == null ? H.ground(x, z) : y; };
  // free, level ground at x, z: {y, inn}, or null
  function good(x, z, base) { const top = base + 0.6, y = level(x, z, top); if (!(Math.abs(y - base) < 1.3) || blocked(x, y, z)) return null; for (const [a, b] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.35, 0.35], [-0.35, 0.35], [0.35, -0.35], [-0.35, -0.35]]) { if (Math.abs(level(x + a, z + b, top) - y) > 0.07 || (y < 0.5 && H.hole(x + a, z + b))) return null; }
    const inn = room(x, z, y); return !inn && hidden([x, y + 1, z], [x, y + 60, z]) ? null : { y, inn }; }   // under a roof only in a room: so it is never inside of something

  function find() { tm = 0; if (!RL.on || !RL.solid) return; since = 0; const W = wk.on, f = first[W ? 'w' : 'o'], c = camera.position, base = W ? c.y - wk.h : 0, R = W ? FAR + 1 : cam.dist * 2.2; around(Math.min(c.x, cam.x - R), Math.min(c.z, cam.z - R), Math.max(c.x, cam.x + R), Math.max(c.z, cam.z + R), base - 1);
    for (let i = 0; i < 40; i++) { let x, z; const see = W ? f && i < 30 : f; if (W) { const a = see ? cam.az + rnd(-0.42, 0.42) : rnd(0, 2 * Math.PI), d = see ? rnd(6, 18) : NEAR + (FAR - NEAR) * Math.sqrt(Math.random()); x = c.x + Math.sin(a) * d; z = c.z - Math.cos(a) * d; }
      else { const s = f ? 0.72 : 1.5; v.set(rnd(-s, s), rnd(-s, s), 0.5).unproject(camera).sub(c); if (v.y > -1e-3) continue; const t = -c.y / v.y; if (t > cam.dist * 2) continue; x = c.x + v.x * t; z = c.z + v.z * t; }
      const g = good(x, z, base); if (!g || (!W && g.inn) || (see && hidden([c.x, c.y, c.z], [x, g.y + 0.6, z]))) continue;
      first[W ? 'w' : 'o'] = 0; no = null; near = false; yaw = pit = 0; put({ x, z, y: g.y, inn: g.inn, a: Math.atan2(z - c.z, c.x - x) + rnd(-1.5, 1.5) /* more or less towards the viewer */, pose: next }); next = die(); return at; }
    no = [cam.x, cam.z, W, cam.dist]; }
  function put(p) { at = p; make(p.pose); size = REC.size; inval(); }

  /* ----- before every picture ----- */
  const spot = () => at && at.x.toFixed(2) + at.z.toFixed(2) + at.pose;
  function tick() { const c = camera.position, W = wk.on, pm = view()[1] / (2 * Math.tan(camera.fov * Math.PI / 360)), t = performance.now(); let vis = false;
    if (RL.on && RL.solid) { const far = at ? Math.hypot(at.x - cam.x, at.z - cam.z) : 1e9, need = W ? far > GONE : pm / cam.dist > SEEN && (far > Math.max(45, cam.dist * 1.1) || at.inn);
      if (at && size !== REC.size) touch();   // more of the model has come in
      if (need && !(no && no[2] === W && Math.hypot(cam.x - no[0], cam.z - no[1]) < 6 && Math.abs(no[3] / cam.dist - 1) < 0.2)) { since = since || t; clearTimeout(tm); tm = setTimeout(find, t - since > 1500 ? 0 : 350); }   // when the view has come to rest, or after a while of walking
      const g = at && G[at.pose]; if (g && g.g) { const d = Math.max(0.5, Math.hypot(at.x - c.x, at.y + 0.5 - c.y, at.z - c.z)); vis = pm / d > LOST; if (vis) { dress(g); move(g, d, pm / d, t, W); } } }
    const k = vis ? spot() : ''; if (k !== said || mesh.visible !== vis) { said = k; mesh.visible = vis; RL.recast(); } }
  function dress(g) { if (mesh.geometry !== g.g) mesh.geometry = g.g; if (g.inn !== +at.inn) { g.inn = +at.inn; const a = g.g.attributes.rc; for (let i = 3; i < a.array.length; i += 4) a.array[i] = 15 | (at.inn ? 16 : 0); a.needsUpdate = true; }   // in a room it has the light of the room
    if (spot() !== said) { mesh.setMatrixAt(0, new THREE.Matrix4().makeRotationY(at.a).setPosition(at.x, at.y, at.z)); mesh.instanceMatrix.needsUpdate = true; } }
  // the head turns to the viewer, the tail wags
  function move(g, d, px, t, W) { const c = camera.position, close = W && d < CLOSE; if (close && !near) until = t + WAG * 1000; if (!W || d < CLOSE || d > CLOSE + 3) near = close; const burst = t < until, dt = Math.min(1, (t - last) / 1000); last = t; if (px < 25) return;   // too small to see it
    const S = g.S, [hx, hy] = S.pose.head, C = Math.cos(at.a), s = Math.sin(at.a), dx = c.x - at.x, dz = c.z - at.z, fx = C * dx - s * dz, fz = s * dx + C * dz, w = Math.atan2(-fz, fx), k = 1 - Math.exp(-dt * 5), want = Math.abs(w) > 2.4 ? 0 : Math.max(-1, Math.min(1, w)); yaw += (want - yaw) * k; pit += (Math.max(-0.2, Math.min(0.45, Math.atan2(c.y - at.y - hy, Math.max(0.5, Math.hypot(fx, fz) - hx)))) - pit) * k;
    const amp = burst ? 0.62 * Math.min(1, (until - t) / 500 + 0.4) : close ? 0.25 : 0, ph = t / 1000 * 2 * Math.PI * 2.4, P = g.g.attributes.position, N = g.g.attributes.rn, p = P.array, n = N.array, [ax, ay] = S.pose.neck[0], [tx] = S.pose.tail[0];
    for (const i of g.I) { const j = i * 3, h = S.hw[i], q = S.tw[i]; let X = S.pos[j], Y = S.pos[j + 1], Z = S.pos[j + 2], a = S.nor[j], b = S.nor[j + 1], e = S.nor[j + 2];
      if (h > 0) { const cp = Math.cos(pit * h * 0.8), sp = Math.sin(pit * h * 0.8), cy = Math.cos(yaw * h), sy = Math.sin(yaw * h); X -= ax; Y -= ay; [X, Y] = [X * cp - Y * sp, X * sp + Y * cp]; [a, b] = [a * cp - b * sp, a * sp + b * cp]; [X, Z] = [X * cy + Z * sy, -X * sy + Z * cy]; [a, e] = [a * cy + e * sy, -a * sy + e * cy]; X += ax; Y += ay; }
      else { const r = amp * q * Math.sin(ph - q * 0.9), cr = Math.cos(r), sr = Math.sin(r); X -= tx; [X, Z] = [X * cr + Z * sr, -X * sr + Z * cr]; [a, e] = [a * cr + e * sr, -a * sr + e * cr]; X += tx; }
      p[j] = X; p[j + 1] = Y; p[j + 2] = Z; n[i * 4] = Math.round(a * 127); n[i * 4 + 1] = Math.round(b * 127); n[i * 4 + 2] = Math.round(e * 127); }
    P.needsUpdate = N.needsUpdate = true; if ((burst || Math.abs(want - yaw) > 0.02) && !anim) anim = setTimeout(() => { anim = 0; inval(1); }, 45); }   // pictures of its own only while it wags or turns its head

  // the shown layer or the model has changed: is its place still free
  function touch() { size = REC.size; no = null; if (!at || !RL.on || !RL.solid) return; around(at.x - 1, at.z - 1, at.x + 1, at.z + 1, at.y - 1); if (blocked(at.x, at.y, at.z)) { at = null; since = 0; } }
  // a tap on it (r: the ray of the tap, far: what is in front): it wags its tail, and nothing behind it opens
  function tap(r, far) { if (!mesh.visible) return false; const h = G[at.pose].S.pose.head[1] + 0.12, m = new THREE.Vector3(), l = Math.sqrt(r.distanceSqToSegment(new THREE.Vector3(at.x, at.y + 0.2, at.z), new THREE.Vector3(at.x, at.y + h - 0.25, at.z), m)), d = r.origin.distanceTo(m); if (l > 0.42 || d > far + 0.4) return false; until = performance.now() + WAG * 1000; inval(1); return true; }
  make(next);
  return { tick, touch, tap, find, put, get at() { return at; }, get mesh() { return mesh; }, good: (x, z, b = 0) => { around(x - 1, z - 1, x + 1, z + 1, b - 1); return good(x, z, b); }, get anim() { return anim; } };
}
