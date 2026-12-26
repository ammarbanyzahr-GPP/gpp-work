// GPP Work · the gratings: covers of drain channels, catch basins, floor drains and pits (and any solid with the key gt).
// Ammar 25 Dec: "model all gratings, and make all trenches cut the site floor away".
// A grating is one flat piece at its top level; the shader works out from the direction of view which bearing bars and cross bars stand in the way, so one looks through it from above and it closes at a flat angle, as on site.
// Where the bars get thinner than a pixel, the share of the picture that they cover is drawn instead. So a grating costs two triangles, whatever its size.
//   gt on a solid {r: outline, z: [bottom, top]} = [direction of the bearing bars in degrees from east towards north, their centres, their thickness, centres of the cross bars, length of one piece or 0]; metres.
//   Standard 230014 rev 04 (drain channels), 230044 rev 03 (catch basins), 220018 rev 02 (platforms, walkways and stair treads of the steel structures).
// The solid itself stays in m3d.js for taps and the selection outline and is not drawn there.

const VERT = `attribute vec3 fu; attribute vec4 fg; attribute vec4 fh; attribute vec3 fc; varying vec3 vU; varying vec4 vG; varying vec4 vH; varying vec3 vC; varying vec3 vP; uniform float uCut;
//SEAT
void main() { vU = fu; vG = fg; vH = fh; vC = fc; vP = position;
#ifdef REAL
  gl_Position = seat(cameraPosition - position, vec3(0.0, 1.0, 0.0), 8.0, 0.0);   // in front of the edge of a cover flush with it, see SEAT in m3dreal.js
#else
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
#endif
  if (uCut * (position.y - cameraPosition.y) > 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;
// vU: metres across the bars, metres along them, across the pieces; vG: bar direction (x, z), centres, thickness; vH: depth of the bars, centres of the cross bars, length of a piece, look from below (1 = a ceiling of light)
const FRAG = `precision highp float; varying vec3 vU; varying vec4 vG; varying vec4 vH; varying vec3 vC; varying vec3 vP; uniform float uReal; uniform vec3 uSteel; uniform float uHz; uniform vec3 uS; uniform vec3 uSc; uniform vec3 uAm; uniform vec3 uHc;
#ifdef REAL
  precision highp sampler2DShadow; uniform sampler2DShadow uSh; uniform mat4 uSM; uniform float uSO; uniform float uSt;
  float shd(vec3 p) { if (uSO < 0.5) return 1.0; vec3 q = (uSM * vec4(p, 1.0)).xyz; if (min(q.x, q.y) < 0.002 || max(q.x, q.y) > 0.998 || q.z > 1.0) return 1.0; return 0.5 * (textureLod(uSh, vec3(q.xy + uSt * vec2(-0.6, 0.4), q.z), 0.0) + textureLod(uSh, vec3(q.xy + uSt * vec2(0.6, -0.4), q.z), 0.0)); }
#endif
float foot(float x) { return max(length(vec2(dFdx(x), dFdy(x))), 1e-5); }
// share of a pixel f wide that is covered by strips of length w which start at every multiple of P; where a pixel takes in most of a gap, the mean (else stripes appear)
float comb(float x, float P, float w, float f) { if (w >= P) return 1.0; float a = x - 0.5 * f, b = x + 0.5 * f; return mix(clamp((floor(b / P) * w + min(mod(b, P), w) - floor(a / P) * w - min(mod(a, P), w)) / f, 0.0, 1.0), w / P, smoothstep(0.35, 0.9, f / P)); }
void main() { vec3 E = vP - cameraPosition; float d = length(E); vec3 V = E / d; float up = sign(V.y), vy = max(abs(V.y), 0.02);
  vec2 dir = vG.xy, prp = vec2(dir.y, -dir.x); float P = vG.z, b = vG.w, t = vH.x, C = vH.y;
  float s = dot(V.xz, prp) / vy * t * -up, sc = dot(V.xz, dir) / vy * 0.006 * -up;   // how far the line of sight moves across the bars (along them) from the top of the grating to its underside
  float fu = foot(vU.x), fv = foot(vU.y);
  float all = comb(vU.x + max(s, 0.0), P, min(b + abs(s), P), fu), face = up < 0.0 ? comb(vU.x, P, b, fu) : comb(vU.x + s, P, b, fu);
  float cr = comb(vU.y + max(sc, 0.0), C, min(0.006 + abs(sc), C), fv) * step(0.001, C);
  if (vH.z > 0.0) { float e = comb(vU.x + 0.006, vH.z, 0.012, fu) * 0.8; face = max(face, e); all = max(all, e); }   // the end bars of two pieces side by side
  all = max(all, face); float A = 1.0 - (1.0 - all) * (1.0 - cr), k = all > 0.0 ? face / all : 0.0;
  float veil = up < 0.0 ? 0.34 : 0.1;                                                // what lies under a grating is in its shade
  vec3 top, side, dark; float sun = 1.0;
  if (uReal > 0.5) {
  #ifdef REAL
    sun = shd(vP + vec3(0.0, 0.05, 0.0));
  #endif
    top = uSteel * (vec3(0.56, 0.61, 0.69) * uAm + vec3(1.02, 0.95, 0.84) * 0.62 * max(uS.y, 0.0) * sun * uSc) * (up < 0.0 ? 1.0 : 0.55); float w = max(dot(uS.xz, prp) * -sign(dot(V.xz, prp)), 0.0); side = uSteel * (vec3(0.34, 0.33, 0.32) * uAm + vec3(1.02, 0.95, 0.84) * 0.5 * w * sun * uSc); dark = vec3(0.02, 0.02, 0.022); }
  else { top = vC; side = vC * 0.62; dark = vC * 0.25; }
  vec3 bar = mix(side, top, clamp(k, 0.0, 1.0)); bar = mix(bar, top * 0.92, cr * (1.0 - all));
  float a = A + (1.0 - A) * veil; vec3 o = (bar * A + dark * (1.0 - A) * veil) / max(a, 1e-4);
  if (uHz > 0.0) o = mix(o, uHc, (1.0 - exp(-d * d * uHz)) * 0.75);
  gl_FragColor = vec4(min(o, vec3(1.0)), a);
  #include <colorspace_fragment>
}`;

export function create({ THREE, scene, W, tris, colour, visible }) {
  let RL = null; const G = new Map(), of = new Map(), CELL = 240;   // groups by mesh group and square of 240 m: {k, ms: its meshes, pos, ...}; of: item -> [[group, first vertex, vertices], ...]
  // The floors and stairs of the steel structures lie above each other and are see-through, so the far one must be drawn first. They are flat: under the camera the lower one is always further away, above it the higher one.
  // So they are one group for the whole site with two meshes on the same vertices: the levels under the camera from low to high, and those above it from high to low. uCut hides the other half: 0 = all, 1 = under the camera, -1 = above it.
  const U = { uReal: { value: 0 }, uSteel: { value: new THREE.Color('#b4babd') } /* hot dip galvanized, realistic look */, uHz: { value: 0 }, uS: { value: new THREE.Vector3(0.5, 0.8, 0.33) }, uSc: { value: new THREE.Vector3(1, 1, 1) }, uAm: { value: new THREE.Vector3(1, 1, 1) }, uHc: { value: new THREE.Vector3() } };
  const mk = (u, d) => new THREE.ShaderMaterial({ vertexShader: RL ? VERT.replace('//SEAT', RL.seat) : VERT, fragmentShader: FRAG, uniforms: { ...U, ...u }, defines: d || {}, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), three = (u, d) => [0, 1, -1].map(c => mk({ ...u, uCut: { value: c } }, d)); let plain = three({}), realM = null; const mat = c => (RL ? realM : plain)[c < 0 ? 2 : c];

  // L: [{it, k: mesh group, s: solid with gt}]
  function add(L) { const touched = new Set();
    for (const { it, k, s } of L) { const [deg, P, b, C, Q = 0] = s.gt, a = deg * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), px = -dy, py = dx, T = tris(s.rings.map((r, i) => r)), o = s.rings[0][0], lo = Math.min(...s.rings[0].map(p => (p[0] - o[0]) * px + (p[1] - o[1]) * py)), la = Math.min(...s.rings[0].map(p => (p[0] - o[0]) * dx + (p[1] - o[1]) * dy)), key = k === 'sc' ? k : k + '|' + Math.floor(o[0] / CELL) + ',' + Math.floor(o[1] / CELL);
      let g = G.get(key); if (!g) G.set(key, g = { k, pos: [], fu: [], fg: [], fh: [], n: 0, ms: [], col: null }); const v0 = g.n;
      for (const f of T.f) for (const i of f) { const p = T.v[i], u = (p[0] - o[0]) * px + (p[1] - o[1]) * py - lo, v = (p[0] - o[0]) * dx + (p[1] - o[1]) * dy - la; g.pos.push(...W(p[0], p[1], s.z1)); g.fu.push(u, v, 0); g.fg.push(dx, -dy, P, b); g.fh.push(s.z1 - s.z0, C, Q, 0); g.n++; }
      if (!of.has(it)) of.set(it, []); of.get(it).push([g, v0, g.n - v0]); touched.add(g); }
    for (const g of touched) { for (const m of g.ms) { scene.remove(m); m.geometry.dispose(); } const q = new THREE.BufferGeometry(), put = (n, a, k) => q.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k)); put('position', g.pos, 3); put('fu', g.fu, 3); put('fg', g.fg, 4); put('fh', g.fh, 4); q.setAttribute('fc', g.col = new THREE.BufferAttribute(new Float32Array(g.n * 3), 3)); q.computeBoundingSphere(); let L = [[q, 0]];
      if (g.k === 'sc') { const T = Array.from({ length: g.n / 3 }, (_, i) => i).sort((a, b) => g.pos[a * 9 + 1] - g.pos[b * 9 + 1] || a - b), ix = t => new THREE.BufferAttribute(new Uint32Array(t.flatMap(i => [3 * i, 3 * i + 1, 3 * i + 2])), 1), r = new THREE.BufferGeometry(); for (const n in q.attributes) r.setAttribute(n, q.attributes[n]); r.boundingSphere = q.boundingSphere; q.setIndex(ix(T)); r.setIndex(ix(T.reverse())); L = [[q, 1], [r, -1]]; }
      g.ms = L.map(([q, c]) => { const m = new THREE.Mesh(q, mat(c)); m.userData.cut = c; m.renderOrder = c ? 4.1 : 4; m.matrixAutoUpdate = false; m.visible = false; scene.add(m); return m; }); }
    for (const it of of.keys()) paint(it); show(); }

  // the colour of one item (progress look)
  function paint(it) { const L = of.get(it); if (!L) return; const c = colour(it); for (const [g, v0, n] of L) { const a = g.col; const t = g.k === 'sc' ? 0.22 : 0, f = v => v + (1 - v) * t;   // on a steel structure a little lighter than its beams
      for (let i = v0; i < v0 + n; i++) a.setXYZ(i, f(c.r), f(c.g), f(c.b)); a.needsUpdate = true; } }
  function show() { for (const g of G.values()) for (const m of g.ms) m.visible = visible(g.k); }
  function theme() { for (const it of of.keys()) paint(it); }
  function look(r) { RL = r || null; U.uReal.value = RL ? 1 : 0; if (RL && !realM) { const u = RL.dbg.U; realM = three({ uSh: u.uSh, uSM: u.uSM, uSO: u.uSO, uSt: u.uSt, uHz: u.uHz, uS: u.uS, uSc: u.uSc, uAm: u.uAm, uHc: u.uHc }, { REAL: 1 }); } for (const g of G.values()) for (const m of g.ms) m.material = mat(m.userData.cut); }
  return { add, paint, show, theme, look, has: it => of.has(it), get dbg() { return { G, of }; } };
}
