// GPP Work · items of the other disciplines (lighting, sockets, boards, ...), for information only.
// Ammar 25 Dec: "add other desplins items for information", then "make them show only in the all layer, and in realistic, give them their realistic representation".
// Loaded by m3d.js the first time the All layer is shown. The items come from their own encrypted file dis.enc:
//   T: [[kind, w, d, h (mm), name, rating, height text of the drawing, [the kind's own numbers]]]
//   B: [{id: name of the group (never changed), b: building or area, f: level the heights are measured from, dc: discipline, src: [[drawing and sheet, key of the drawing file, page]], rm: [room item ids],
//        p: [[type, E, N, rotation, height above f (mm), 1 on hold + 2 outdoors, source, tag, room]]}]
// Pieces of one type share one shape (instanced). The drawings give place, height, type and tag; the body is a typical one, the pop-up says so.
// An item stands with its back to +y (the wall) and faces -y, x is to the right, z is up, metres; z = 0 is the printed height: the ceiling face for ceiling lights, the lower edge for hung lights, the middle for wall items.
// Grey in the Progress look, real materials in the Realistic look; what a drawing puts on hold stays grey in both.
// Nothing here is an item of the app: no status, no progress, no table row, no report.

/* ---------- materials: [realistic colour, light theme, dark theme, pattern of the Realistic look] ---------- */
const MAT = {
  wht: ['#f1f1ec', '#e3e7ee', '#aeb8c9', 'PAINT'], gry: ['#c3c7c5', '#c2cad6', '#8894a9', 'PAINT'], blk: ['#2a2c30', '#66718a', '#45516a', 'PAINT'], stl: ['#b9bdc0', '#aab4c2', '#8794aa', 'GALV'],
  lamp: ['#fffaf0', '#f8fafd', '#dbe2ee', 'LAMP'], sgn: ['#0c9a4c', '#8d99ad', '#5f6d86', 'LAMP'], sgw: ['#f4fff7', '#f5f7fb', '#d5ddea', 'LAMP'], dot: ['#36d06a', '#8d99ad', '#5f6d86', 'LAMP'],
  red: ['#c4262b', '#7f8aa0', '#5d6a83', 'PAINT'], blu: ['#1f5fae', '#8893a8', '#66738c', 'PAINT'], yel: ['#f2c21a', '#a5afbf', '#7b879d', 'PAINT'], hole: ['#3a3c40', '#7a859a', '#3d485e', 'PAINT'],
  hold: ['#a7adb8', '#aeb5c2', '#6b768c', 'HOLD'], hold2: ['#7c828d', '#8b94a5', '#4d576b', 'HOLD']
};
const matOf = (k, hold) => MAT[!hold ? k : k === 'blk' || k === 'hole' || k === 'sgn' ? 'hold2' : 'hold'];

/* ---------- parts ---------- */
const TAU = 2 * Math.PI;
// flat ellipse facing dir (z up or down), or facing -y when it stands on a wall
const face = (g, k, cx, cy, rx, ry, z, up, n = 14) => { const P = i => [cx + Math.cos(i / n * TAU) * rx, cy + Math.sin(i / n * TAU) * ry, z]; for (let i = 1; i < n - 1; i++) g.tri(k, P(0), P(i), P(i + 1), [0, 0, up ? 1 : -1]); };
// body with a rounded outline on a wall: ellipse (or, e > 2, a rounded box) in x / z, from y0 (wall) to y1 (front, the smaller number), front scaled by t
const plate = (g, k, rx, rz, y0, y1, t = 1, e = 2, n = 16, kf = k, cx = 0, cz = 0) => { const pt = (i, y, s) => { const a = i / n * TAU, c = Math.cos(a), q = Math.sin(a), f = v => Math.sign(v) * Math.abs(v) ** (2 / e); return [cx + f(c) * rx * s, y, cz + f(q) * rz * s]; };
  for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; g.quad(k, pt(i, y0, 1), pt(i + 1, y0, 1), pt(i + 1, y1, t), pt(i, y1, t), [Math.cos(a) / rx, (t - 1) * 4, Math.sin(a) / rz]); } for (let i = 1; i < n - 1; i++) g.tri(kf, pt(0, y1, t), pt(i, y1, t), pt(i + 1, y1, t), [0, -1, 0]); };
const front = (g, k, x0, x1, z0, z1, y) => g.quad(k, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0]);
const under = (g, k, x0, x1, y0, y1, z) => g.quad(k, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, -1]);
const sensor = (g, x, y, z) => g.ell('wht', x, y, [[0.03, 0.03, z], [0.028, 0.028, z - 0.012], [0.014, 0.014, z - 0.024]], 8);      // motion sensor
// not at a wall: x[0] mm above the floor, a post down to it
const post = (g, x, w = 0.05) => { if (x[0] > 0) { g.box('stl', -w / 2, w / 2, 0, 0.03, -x[0] / 1000, 0.05); g.box('stl', -0.08, 0.08, -0.06, 0.09, -x[0] / 1000, -x[0] / 1000 + 0.008); } };
// one outlet of a BS 1363 socket plate, with its switch
const outlet = (g, x, sw, y, ups) => { front(g, 'hole', x - 0.004, x + 0.004, 0.005, 0.017, y); for (const s of [-1, 1]) front(g, 'hole', x + s * 0.011 - 0.005, x + s * 0.011 + 0.005, -0.014, -0.008, y); if (sw) g.box(ups ? 'red' : 'wht', x - 0.007, x + 0.007, y - 0.003, y, 0.022, 0.034); };
// the plate itself: flush in a room, a closed box with a cover where the drawing asks for IP55 or IP65
const box86 = (g, w, x) => { if (x[1]) { g.box('gry', -w / 2, w / 2, -0.05, 0, -0.05, 0.05); g.box('wht', -w / 2 + 0.006, w / 2 - 0.006, -0.058, -0.05, -0.043, 0.036); g.box('gry', -w / 2 + 0.01, w / 2 - 0.01, -0.062, -0.05, 0.036, 0.046); return -0.058; } g.box('wht', -w / 2, w / 2, -0.01, 0, -0.043, 0.043); return -0.0105; };
const LET = { E: [[0, 0, 1, 5], [1, 4, 3, 5], [1, 2, 2.6, 3], [1, 0, 3, 1]], I: [[0, 0, 1, 5]], T: [[1, 0, 2, 4], [0, 4, 3, 5]] };          // letters of 5 rows, [x0, z0, x1, z1]; the X is drawn from two bars
const word = (g, x, z, u, y) => { for (const c of 'EXIT') { if (c === 'X') { for (const s of [0, 1]) { const a = s ? 3 : 0, b = s ? 0 : 3, h = 0.62; g.quad('sgw', [x + (a - h) * u, y, z], [x + (a + h) * u, y, z], [x + (b + h) * u, y, z + 5 * u], [x + (b - h) * u, y, z + 5 * u], [0, -1, 0]); } x += 4.4 * u; } else { let w = 0; for (const [a, b, d, e] of LET[c]) { front(g, 'sgw', x + a * u, x + d * u, z + b * u, z + e * u, y); w = Math.max(w, d); } x += (w + (c === 'E' ? 1.4 : 1)) * u; } } };
const arrow = (g, cx, cz, r, dir, y) => { const P = (a, b) => { const q = dir === 'd' ? [b, -a] : dir === 'l' ? [-a, b] : [a, b]; return [cx + q[0] * r, y, cz + q[1] * r]; }; g.tri('sgw', P(1, 0), P(0, 0.85), P(0, -0.85), [0, -1, 0]); g.quad('sgw', P(-1, -0.32), P(0.02, -0.32), P(0.02, 0.32), P(-1, 0.32), [0, -1, 0]); };
const sign = dir => (g, w, d, h, x) => { const v = x[0] || 0; if (v < 0) post(g, [-v]); else if (v > 0) for (const s of [-1, 1]) g.rod('stl', [s * w * 0.35, -d / 2, h / 2], [s * w * 0.35, -d / 2, v / 1000], 0.004, 4);
  g.box('sgn', -w / 2, w / 2, -d, 0, -h / 2, h / 2); const l = dir === 'l', q = l ? -0.052 : -0.155; word(g, q, -0.0425, 0.017, -d - 0.001); arrow(g, l ? -0.115 : 0.115, 0, 0.036, dir, -d - 0.001); };
const hung = (g, w, l, z) => { for (const s of [-1, 1]) g.rod('stl', [s * w, 0, z], [s * w, 0, l], 0.005, 4); };

/* ---------- shapes: (g, width, depth, height, own numbers). Light fittings: x = [emergency, motion sensor, length of the rods] ---------- */
const KIND = {
  panel(g, w, d, h, x) { const a = w / 2, b = d / 2; g.box('wht', -a, a, -b, b, -h, 0); under(g, 'lamp', -a + 0.02, a - 0.02, -b + 0.02, b - 0.02, -h - 0.001); if (x[0]) under(g, 'dot', a - 0.016, a - 0.005, -0.006, 0.006, -h - 0.002); if (x[1]) sensor(g, 0, -b - 0.12, 0); },
  panels(g, w, d, h, x) { const a = w / 2, b = d / 2; g.box('wht', -a, a, -b, b, 0, h); under(g, 'lamp', -a + 0.02, a - 0.02, -b + 0.02, b - 0.02, -0.001); if (x[0]) under(g, 'dot', a - 0.016, a - 0.005, -0.006, 0.006, -0.002); if (x[2]) for (const s of [-1, 1]) for (const t of [-1, 1]) g.rod('stl', [s * (a - 0.05), t * (b - 0.05), h], [s * (a - 0.05), t * (b - 0.05), x[2] / 1000], 0.003, 3); },
  down(g, w, d, h, x) { g.cyl('wht', 0, 0, w / 2, -h, 0, 18); face(g, 'lamp', 0, 0, w * 0.41, w * 0.41, -h - 0.001, false, 18); if (x[0]) under(g, 'dot', w * 0.43, w * 0.47, -0.004, 0.004, -h - 0.002); },
  batten(g, w, d, h, x) { const a = w / 2, b = d / 2; g.box('gry', -a, a, -b, b, h * 0.5, h); for (const s of [-1, 1]) { g.quad('lamp', [-a + 0.03, s * b * 0.92, h * 0.5], [a - 0.03, s * b * 0.92, h * 0.5], [a - 0.03, s * b * 0.55, 0], [-a + 0.03, s * b * 0.55, 0], [0, s, -0.3]); g.box('gry', s * a - s * 0.03, s * a, -b, b, 0, h * 0.5); } under(g, 'lamp', -a + 0.03, a - 0.03, -b * 0.55, b * 0.55, 0);
    if (x[0]) under(g, 'dot', a - 0.02, a - 0.01, -0.005, 0.005, -0.001); if (x[1]) sensor(g, a * 0.5, 0, 0); if (x[2]) hung(g, a * 0.75, x[2] / 1000, h); },
  highbay(g, w, d, h, x) { const r = w / 2; g.ell('blk', 0, 0, [[r, r, 0.012], [r, r, 0.05], [r * 0.62, r * 0.62, 0.08], [r * 0.5, r * 0.5, h]], 20); for (let i = 0; i < 10; i++) { const t = i / 10 * TAU, c = Math.cos(t), s = Math.sin(t); g.obox('blk', [c * r * 0.72, s * r * 0.72, 0.085], [c * r * 0.22, s * r * 0.22, 0], [-s * 0.004, c * 0.004, 0], [0, 0, 0.035]); } g.cyl('gry', 0, 0, r * 0.97, 0, 0.012, 20); face(g, 'lamp', 0, 0, r * 0.88, r * 0.88, -0.001, false, 20); g.rod('stl', [0, 0, h], [0, 0, h + (x[2] || 800) / 1000], 0.01, 6); if (x[1]) sensor(g, r + 0.04, 0, 0.05); },
  exit: sign('d'), exitl: sign('l'), exitr: sign('r'),
  bulk(g, w, d, h) { plate(g, 'gry', w / 2, h / 2, 0, -0.045, 1, 2.6, 20); plate(g, 'lamp', w * 0.42, h * 0.39, -0.045, -d, 0.82, 2.4, 18); g.box('gry', -0.006, 0.006, -d - 0.004, -0.045, -h * 0.42, h * 0.42); },
  wlight(g, w, d, h) { for (const s of [-1, 1]) { g.box('stl', s * w * 0.35 - 0.02, s * w * 0.35 + 0.02, -0.008, 0, -h * 0.6, h * 0.8); g.box('stl', s * w * 0.35 - 0.012, s * w * 0.35 + 0.012, -d + 0.05, 0, h * 0.4, h * 0.5); } const a = w / 2, y1 = -d + 0.06, y0 = -d - 0.05; g.box('gry', -a, a, y0, y1, 0, h * 0.45); g.quad('lamp', [-a + 0.03, y0, 0], [a - 0.03, y0, 0], [a - 0.03, y0 + 0.025, -h * 0.5], [-a + 0.03, y0 + 0.025, -h * 0.5], [0, -1, -0.3]); g.quad('lamp', [-a + 0.03, y1, 0], [a - 0.03, y1, 0], [a - 0.03, y1 - 0.025, -h * 0.5], [-a + 0.03, y1 - 0.025, -h * 0.5], [0, 1, -0.3]); under(g, 'lamp', -a + 0.03, a - 0.03, y0 + 0.025, y1 - 0.025, -h * 0.5); for (const s of [-1, 1]) g.box('gry', s * a - s * 0.03, s * a, y0, y1, -h * 0.5, 0); },
  // the head hangs in a fork at the end of a wall arm and looks down by 35 degrees
  flood(g, w, d, h) { const c = Math.cos(0.61), s = Math.sin(0.61), y = -d * 0.8, a = w / 2; g.box('stl', -0.06, 0.06, -0.01, 0, -0.08, 0.08); g.rod('stl', [0, 0, 0], [0, y, 0], 0.02, 8); for (const t of [-1, 1]) g.box('stl', t * (a + 0.012) - 0.004, t * (a + 0.012) + 0.004, y - 0.03, y + 0.03, -0.09, 0.02); g.box('stl', -a - 0.016, a + 0.016, y - 0.03, y + 0.03, 0.01, 0.018);
    const o = [0, y - 0.01, -0.1], n = [0, -c, -s], v = [0, -s, c]; g.obox('blk', o, [a, 0, 0], v.map(q => q * h / 2 * 0.8), n.map(q => q * 0.035)); const F = (p, q, e) => o.map((k, i) => k + [1, 0, 0][i] * p + v[i] * q + n[i] * e), b = h * 0.4 - 0.02; g.quad('lamp', F(-a + 0.02, -b, 0.036), F(a - 0.02, -b, 0.036), F(a - 0.02, b, 0.036), F(-a + 0.02, b, 0.036), n); for (let i = -3; i <= 3; i++) g.obox('blk', o.map((k, j) => k - n[j] * 0.05 + (j ? 0 : i * a / 3.6)), [0.003, 0, 0], v.map(q => q * h * 0.34), n.map(q => q * 0.02)); },
  sw1(g, w, d, h, x) { post(g, x); const y = box86(g, w, x); g.box('wht', -0.016, 0.016, y - 0.005, y, -0.026, 0.026); },
  sw2(g, w, d, h, x) { post(g, x); const y = box86(g, w, x); for (const s of [-1, 1]) g.box('wht', s * 0.016 - 0.0145, s * 0.016 + 0.0145, y - 0.005, y, -0.026, 0.026); },
  sk1(g, w, d, h, x) { post(g, x); outlet(g, 0, 1, box86(g, w, x) - 0.0005); },
  sk2(g, w, d, h, x) { post(g, x); const y = box86(g, w, x) - 0.0005; for (const s of [-1, 1]) outlet(g, s * 0.036, 1, y); },
  sku(g, w, d, h, x) { post(g, x); const y = box86(g, w, x) - 0.0005; for (const s of [-1, 1]) outlet(g, s * 0.036, 1, y, true); },
  sk25(g, w, d, h) { g.box('gry', -w / 2, w / 2, -0.06, 0, -h / 2, h / 2); plate(g, 'blu', 0.034, 0.034, -0.06, -d, 1, 2, 14, 'blu', 0, -0.02); g.obox('blu', [0, -d - 0.004, -0.018], [0.038, 0, 0], [0, 0.005, 0], [0, 0, 0.042]); },
  sk63(g, w, d, h, x) { post(g, x, 0.09); g.box('gry', -w / 2, w / 2, -0.11, 0, -h / 2, h / 2); plate(g, 'red', 0.055, 0.055, -0.11, -d, 1, 2, 16, 'red', 0, -0.07); g.obox('red', [0, -d - 0.006, -0.066], [0.06, 0, 0], [0, 0.007, 0], [0, 0, 0.066]); plate(g, 'blk', 0.028, 0.028, -0.11, -0.118, 1, 2, 12, 'yel', 0, 0.09); g.box('red', -0.008, 0.008, -0.14, -0.118, 0.066, 0.114); },
  // x[0]: built into the wall, only the frame and the door stand out
  db(g, w, d, h, x) { const a = w / 2, b = h / 2, y = x[0] ? -0.012 : -d; g.box('gry', -a, a, y, 0, -b, b); g.box('gry', -a + 0.02, a - 0.02, y - 0.014, y, -b + 0.02, b - 0.02); front(g, 'hole', -a + 0.016, a - 0.016, -b + 0.016, b - 0.016, y - 0.001); g.box('blk', a - 0.075, a - 0.045, y - 0.034, y - 0.014, -0.07, 0.07);
    const Y = y - 0.0155, z = b - 0.3; g.tri('yel', [-0.07, Y, z - 0.06], [0.07, Y, z - 0.06], [0, Y, z + 0.062], [0, -1, 0]); g.quad('hole', [-0.004, Y - 0.001, z + 0.03], [0.014, Y - 0.001, z + 0.03], [0.004, Y - 0.001, z - 0.005], [-0.012, Y - 0.001, z - 0.005], [0, -1, 0]); g.quad('hole', [0.002, Y - 0.001, z + 0.004], [0.014, Y - 0.001, z + 0.004], [-0.004, Y - 0.001, z - 0.045], [-0.008, Y - 0.001, z - 0.04], [0, -1, 0]); front(g, 'wht', -0.12, 0.12, b - 0.17, b - 0.11, Y); },
  heater(g, w, d, h) { const a = w / 2, r = h / 2, y = -r - 0.02, R = []; const ring = (x, q) => Array.from({ length: 19 }, (_, i) => [x, y + Math.cos(i / 18 * TAU) * q, Math.sin(i / 18 * TAU) * q]), S = [[-a, r * 0.8], [-a + 0.03, r], [a - 0.03, r], [a, r * 0.8]].map(([x, q]) => ring(x, q)); for (let j = 1; j < 4; j++) for (let i = 0; i < 18; i++) g.quad('wht', S[j - 1][i], S[j][i], S[j][i + 1], S[j - 1][i + 1], [j === 1 ? -0.8 : j === 3 ? 0.8 : 0, Math.cos((i + 0.5) / 18 * TAU), Math.sin((i + 0.5) / 18 * TAU)]);
    for (const [s, k] of [[S[0], -1], [S[3], 1]]) for (let i = 1; i < 17; i++) g.tri('gry', s[0], s[i], s[i + 1], [k, 0, 0]); for (const s of [-1, 1]) { g.rod('stl', [s * 0.12, y, -r + 0.01], [s * 0.12, y, -r - 0.12], 0.011, 6); g.rod('stl', [s * 0.12, y, -r - 0.12], [s * 0.12, 0, -r - 0.12], 0.011, 6); g.box('stl', s * a * 0.6 - 0.02, s * a * 0.6 + 0.02, -0.03, 0, 0, r * 0.9); } front(g, 'dot', a * 0.7, a * 0.7 + 0.012, -0.006, 0.006, y - r - 0.001); },
  box(g, w, d, h) { g.box('gry', -w / 2, w / 2, -d, 0, -h / 2, h / 2); }
};

export function create(X) {
  const { THREE, scene, camera, canvas, A, E0, N0, FGL, Shape, dark, inval, body, wrap } = X;
  const NEAR = 130, NEARO = 330, WALK = 45, WALKO = 160;   // indoors / outdoors, metres: drawn when the view is closer than this; while walking, what lies within this distance
  const G = [], own = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); let real = null, shown = '', D = null;
  const lit = n => 0.62 + 0.38 * Math.max(0, n[1]) + 0.1 * Math.abs(n[2]) - (n[1] < -0.5 ? 0.12 : 0);
  /* one geometry per type: position, normal, a baked shade and the material of every vertex */
  function geometry(t) { const s = new Shape(), f = KIND[t[0]] || KIND.box; f(s, t[1] / 1000, t[2] / 1000, t[3] / 1000, t[7] || []); let n = 0; for (const g of s.m.values()) n += g.p.length; const pos = new Float32Array(n), nor = new Float32Array(n), run = []; let o = 0, r = 0;
    for (const [k, g] of s.m) { pos.set(g.p, o); nor.set(g.n, o); run.push([k, o / 3, g.p.length / 3]); o += g.p.length; } const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) { const j = i % 3; if (pos[i] < bb[j]) bb[j] = pos[i]; if (pos[i] > bb[j + 3]) bb[j + 3] = pos[i]; }
    const c = [0, 1, 2].map(j => (bb[j] + bb[j + 3]) / 2); for (let i = 0; i < n; i += 3) r = Math.max(r, Math.hypot(pos[i] - c[0], pos[i + 1] - c[1], pos[i + 2] - c[2])); return { pos, nor, run, c, r }; }
  function paint(q) { const i = dark() ? 2 : 1, c = new THREE.Color(), a = q.geo.attributes.color.array, n = q.S.nor; for (const [k, v0, vn] of q.S.run) { c.set(matOf(k, q.hold)[i]); const fl = k === 'lamp' || k === 'sgw'; for (let v = v0; v < v0 + vn; v++) { const s = fl ? 1 : Math.min(1, lit([n[v * 3], n[v * 3 + 1], n[v * 3 + 2]])); a[v * 3] = c.r * s; a[v * 3 + 1] = c.g * s; a[v * 3 + 2] = c.b * s; } } q.geo.attributes.color.needsUpdate = true; }
  // the Realistic look (m3dreal.js, RL): its own attributes on the same vertices, one kind and colour per material; lamp light in the rooms, daylight outside
  function dress(q, RL) { if (q.dressed) return; q.dressed = true; const parts = q.S.run.map(([k, v0, vn]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(q.S.pos.slice(v0 * 3, (v0 + vn) * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(q.S.nor.slice(v0 * 3, (v0 + vn) * 3), 3)); const m = matOf(k, q.hold); RL.dress(g, m[3], m[0], q.out ? 0 : 1); return g; });
    for (const name of Object.keys(parts[0].attributes)) { if (q.geo.attributes[name]) continue; const a0 = parts[0].attributes[name], out = new a0.array.constructor(q.S.pos.length / 3 * a0.itemSize); let o = 0; for (const g of parts) { out.set(g.attributes[name].array, o); o += g.attributes[name].array.length; } q.geo.setAttribute(name, new THREE.BufferAttribute(out, a0.itemSize, a0.normalized)); } for (const g of parts) g.dispose(); }
  const SH = new Map(), shape = i => { let s = SH.get(i); if (!s) SH.set(i, s = geometry(D.T[i])); return s; };
  function load(d) { D = d; const m4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), qt = new THREE.Quaternion();
    for (const b of d.B) { const by = new Map(), box = [1e9, 1e9, -1e9, -1e9]; for (const p of b.p) { const k = p[0] + '|' + p[5]; if (!by.has(k)) by.set(k, []); by.get(k).push(p); box[0] = Math.min(box[0], p[1]); box[1] = Math.min(box[1], p[2]); box[2] = Math.max(box[2], p[1]); box[3] = Math.max(box[3], p[2]); }
      const L = []; for (const P of by.values()) { const S = shape(P[0][0]), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(S.pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(S.nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(S.pos.length), 3));
        const mesh = new THREE.InstancedMesh(geo, own, P.length), at = new Float32Array(P.length * 3); P.forEach((p, i) => { qt.setFromAxisAngle(up, p[3] * Math.PI / 180); v.set(p[1] - E0, b.f - FGL + p[4] / 1000, -(p[2] - N0)); mesh.setMatrixAt(i, m4.compose(v, qt, one)); v.set(...S.c).applyMatrix4(m4); at.set([v.x, v.y, v.z], i * 3); });
        mesh.computeBoundingSphere(); mesh.visible = false; scene.add(mesh); const q = { mesh, geo, S, P, at, t: P[0][0], hold: !!(P[0][5] & 1), out: !!(P[0][5] & 2) }; L.push(q); paint(q); }
      G.push({ b, L, box }); }
    shown = ''; if (real) look(real); inval(); }
  /* on show: the All layer only, near enough to see something of that size */
  function tick(cam, walking) { const all = body.classList.contains('allv'), e = cam.x + E0, n = N0 - cam.z; let s = '';
    for (const g of G) { const b = g.box, far = Math.hypot(Math.max(b[0] - e, 0, e - b[2]), Math.max(b[1] - n, 0, n - b[3])), i = all && (walking ? far < WALK : cam.dist < NEAR && far < NEAR), o = all && (walking ? far < WALKO : cam.dist < NEARO && far < NEARO); for (const q of g.L) { const v = q.out ? o : i; q.mesh.visible = v; s += v ? 1 : 0; } }
    if (s !== shown) { shown = s; if (!s.includes('1')) hide(); } }
  const theme = () => { for (const g of G) for (const q of g.L) paint(q); };
  function look(RL) { real = RL || null; for (const g of G) for (const q of g.L) { if (real) { dress(q, real); q.mesh.material = real.mat; if (q.out && real.cast && !q.cast) { q.cast = true; real.cast(q.mesh); } } else q.mesh.material = own; } inval(); }
  /* picking: first the ball round each piece, then its triangles; a switch is small, so a tap close beside one counts too */
  const inv = new THREE.Matrix4(), mi = new THREE.Matrix4(), hitP = new THREE.Vector3(), R = new THREE.Ray(), ta = new THREE.Vector3(), tb = new THREE.Vector3(), tc = new THREE.Vector3();
  function pick(ray, far) { let best = null, bt = far == null ? 1e12 : far, by = null, bd = 1e9; const o = ray.origin, d = ray.direction, px = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, canvas.clientHeight), lim = far == null ? 1e12 : far;
    for (const g of G) for (const q of g.L) { if (!q.mesh.visible) continue; const P = q.S.pos, A3 = q.at, r = q.S.r; for (let i = 0; i < q.P.length; i++) { const x = A3[i * 3] - o.x, y = A3[i * 3 + 1] - o.y, z = A3[i * 3 + 2] - o.z, t = x * d.x + y * d.y + z * d.z; if (t < 0 || t - r > lim) continue; const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)), near = Math.min(0.12, 9 * px * t); if (off > r + near) continue;
      const make = t => ({ g, q, i, p: q.P[i], T: D.T[q.t], t }); if (r < 0.2 && t < lim + 0.12 && off < near + 0.05 && off < bd) { bd = off; by = make(t); } if (off > r) continue;
      q.mesh.getMatrixAt(i, mi); inv.copy(mi).invert(); R.copy(ray).applyMatrix4(inv);
      for (let k = 0; k < P.length; k += 9) { ta.set(P[k], P[k + 1], P[k + 2]); tb.set(P[k + 3], P[k + 4], P[k + 5]); tc.set(P[k + 6], P[k + 7], P[k + 8]); const h = R.intersectTriangle(ta, tb, tc, false, hitP); if (!h) continue; const s = R.origin.distanceTo(h); if (s < bt) { bt = s; best = make(s); } } } } return best || by; }
  /* pop-up: what it is, its room and tag, its rating and height, and a way on to the drawing and the room */
  const roomOf = h => { const id = h.g.b.rm && h.g.b.rm[h.p[8]]; return id && A.byId ? A.byId(id) || null : null; }, nice = r => r && !/^Room \d+$/.test(r.nm || '') ? r.nm || '' : '';
  const pop = document.createElement('div'); pop.id = 'dpop'; pop.setAttribute('role', 'dialog'); pop.innerHTML = '<div class="hd"><b></b><button class="x" type="button" aria-label="Close">×</button></div><small class="a"></small><small class="r"></small><small class="n"></small><div class="bb"><button class="d" type="button">Open the drawing</button><button class="m" type="button">Open the room</button></div>'; wrap.appendChild(pop);
  const $q = s => pop.querySelector(s); let room = null, at = [0, 0], cur = null; $q('.x').addEventListener('click', hide); $q('.m').addEventListener('click', () => { const r = room; hide(); if (r) { A.select(r, false, true); A.showPop(r, at[0], at[1]); } });
  $q('.d').addEventListener('click', () => { if (cur) A.openDrawing(cur); });
  function show(h, cx, cy) { const T = h.T, b = h.g.b, s = b.src[h.p[6]] || []; room = roomOf(h); at = [cx, cy]; cur = s[1] && A.openDrawing ? { name: T[4] + (h.p[7] ? ' ' + h.p[7] : ''), dr: { pdf: s[1], ref: s[0], pg: s[2] || 0 } } : null; $q('b').textContent = T[4]; $q('.a').textContent = [h.p[7], nice(room) || (h.q.out ? 'Outside' : '')].filter(Boolean).join(' · '); $q('.r').textContent = [T[5], T[6]].filter(Boolean).join(' · ');
    $q('.n').textContent = (h.q.hold ? 'ON HOLD on the drawing · ' : '') + [s[0], b.note, 'information only, body shape is typical'].filter(Boolean).join(' · '); $q('.d').hidden = !cur; $q('.m').hidden = !room; $q('.bb').hidden = !cur && !room; for (const k of ['.a', '.r']) $q(k).hidden = !$q(k).textContent; pop.classList.add('on'); A.tip(null);
    if (innerWidth > 600) { const r = wrap.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(cx - r.left + 16, r.width - pop.offsetWidth - 8)) + 'px'; pop.style.top = Math.max(8, Math.min(cy - r.top - 20, r.height - pop.offsetHeight - 8)) + 'px'; } else pop.style.left = pop.style.top = ''; if (window.backOpen) window.backOpen('dis', hide); }
  function hide() { if (!pop.classList.contains('on')) return; pop.classList.remove('on'); room = cur = null; if (window.backDone) window.backDone('dis'); }
  addEventListener('keydown', e => { if (e.key === 'Escape' && pop.classList.contains('on')) { hide(); e.stopPropagation(); } }, true);
  const tipOf = h => [h.T[4], h.p[7], nice(roomOf(h))].filter(Boolean).join(' · ') + ' · for information only';
  // for the "NEW" markers (newmark.js): one entry per group, with its place; the id of a group must stay the same from publish to publish
  const marks = () => G.map(g => { const [e0, n0, e1, n1] = g.box, y = g.L.flatMap(q => [...q.at].filter((_, i) => i % 3 === 1)), y0 = Math.min(...y), y1 = Math.max(...y), bb = [e0 - E0, y0, N0 - n1, e1 - E0, y1, N0 - n0], c = [0, 1, 2].map(i => (bb[i] + bb[i + 3]) / 2), wide = bb[3] - bb[0] > bb[5] - bb[2]; return { id: 'DIS-' + g.b.id, ty: 'DIS', rec: { k: 'eq', bb, c, sk: wide ? [bb[0], c[1], c[2], bb[3], c[1], c[2]] : [c[0], c[1], bb[2], c[0], c[1], bb[5]] } }; });
  return { load, marks, tick, theme, look, pick, show, hide, tipOf, get ready() { return !!D; }, kindOf: i => D.T[i][0], G, KIND, geometry };
}
