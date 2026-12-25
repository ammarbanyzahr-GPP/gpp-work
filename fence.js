// GPP Work · the chain link fences: the external fence round the plant (type 1, with barbed wire), the AGUP fence (type 2) and their eight 3 m gates, for information only.
// Ammar 24 Dec: "add the external fence and Agup fence".
// The items come with the Early Works (ew.enc, type EQP, All tab, ids EW-FN-*) and are made by project files fences/fences.py from the layout 230054 rev 04 and the specification 124006 rev 03, which also explains the item key fnc:
//   fnc = {t: type, r: [{o: unit vector to the outside, p: [[E, N, ground level, f, footing depth], ...], a: [offset of the arm tip at the first point, at the last one]}, ...],
//          g: [[E0, N0, E1, N1, ground at the first post, at the second, highest ground under the leaves], ...], x: [mesh pieces of four corners]}
//   f: 1 strut towards the next post, 2 towards the one before, 4 no post here (drawn by another item, or the fence ends at a T wall)
//   The playing fields of the camp (EW-SP-*, type 3) have only s: [[E0, N0, lower edge, E1, N1, lower edge, height], ...], one flat piece of mesh per side; their posts and rails are in the item key bar.
// The solids of these items are the concrete beam and plain bodies for taps (pk). Posts, struts, arms and gate frames go to m3d.js as thin bars (drawn within about 200 m).
// The mesh is one flat piece per bay: the shader draws its wires at their true size, and where they get thinner than a pixel, the share of the picture that they cover. So 8 km of fence cost 12,000 triangles.

const H = { 1: 2.5, 2: 2.0 }, FOOT = { 1: 0.2, 2: 0.05 };                          // top of the mesh, its lower edge (type 1: 50 mm above the concrete beam), above the ground
const GATE = { post: 0.05, gap: 0.07, top: 2.5, ext: 0.3, r: 0.025 };             // half a gate post, gap to the road, top of the leaves, barbed wire above them, half a frame tube
const box = (x, y = x) => ({ h: 2 * y, b: 2 * x, pl: [[0, x, 0, y, 0]] });
const ANGLE = { h: 0.06, b: 0.06, pl: [[0, 0.03, -0.027, 0.003, 0], [0.027, 0.003, 0, 0.03, 0]] };   // L60x60x6, one leg flat on the mesh
const POST = box(GATE.post), TUBE = box(GATE.r), ARM = box(0.012, 0.02), BASE = box(0.25), BASE2 = box(0.15), LOW = 0.08;   // LOW: footings end below the ground, so that no corner looks out of it
const LOOK = { mesh: '#114232', steel: '#9ba1a7' };                               // PVC coated mesh RAL 6005 (inspection plan 560029 rev 03), galvanised steel

const VERT = `attribute vec4 fu; attribute vec2 fk; varying vec4 vU; varying vec2 vK; varying vec3 vP;
void main() { vU = fu; vK = fk; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
// vU: metres along the wire pattern, height above the lower edge, metres from the first post of the bay, length of the bay; vK: 0 chain link, 1 barbed wire, 2 chain link without line wires and posts (gates); height of the mesh
const FRAG = `precision highp float; varying vec4 vU; varying vec2 vK; varying vec3 vP; uniform vec3 uMesh; uniform vec3 uSteel; uniform float uHz; uniform vec3 uAm; uniform vec3 uHc;
float foot(float x) { return max(length(vec2(dFdx(x), dFdy(x))), 1e-5); }
float comb(float x, float P, float w, float f) { float a = x - 0.5 * f, b = x + 0.5 * f; return mix(clamp((floor(b / P) * w + min(mod(b, P), w) - floor(a / P) * w - min(mod(a, P), w)) / f, 0.0, 1.0), w / P, smoothstep(0.35, 0.9, f / P)); }   // share of a pixel f wide that wires of width w every P cover; where a pixel takes in most of a mesh opening, the mean (else stripes appear)
float bar(float x, float c, float w, float f) { return clamp((min(x + 0.5 * f, c + 0.5 * w) - max(x - 0.5 * f, c - 0.5 * w)) / f, 0.0, 1.0); }
void main() { vec3 E = cameraPosition - vP; float d = length(E), far = smoothstep(120.0, 700.0, d), u = vU.x, v = vU.y, fv = foot(v), a = 0.0, p = 0.0;
  float g = min(1.0 / max(abs(dot(normalize(cross(dFdx(vP), dFdy(vP))), E / d)), 0.08), 6.0);   // seen along the fence the gaps close, the wires keep their width
  if (vK.x > 0.5 && vK.x < 1.5) { float fu = foot(u); for (int i = 0; i < 3; i++) { float c = 0.1 + 0.14 * float(i); a = max(a, max(bar(v, c, 0.004, fv), bar(v, c, 0.022, fv) * comb(u + 0.03 * float(i), 0.1, 0.005, fu))); } a = max(a, 0.22 * far); p = 1.0; }
  else { float s = (u + v) * 0.70711, t = (u - v) * 0.70711 + 50.0, w = min(0.0039 * g, 0.03); a = 1.0 - (1.0 - comb(s, 0.05, w, foot(s))) * (1.0 - comb(t, 0.05, w, foot(t)));
    if (vK.x < 0.5) { for (int i = 0; i < 4; i++) a = max(a, bar(v, 0.01 + (vK.y - 0.02) * float(i) / 3.0, 0.004, fv)); float q = min(vU.z, vU.w - vU.z); p = bar(q, 0.0, 0.06, foot(vU.z)) * smoothstep(50.0, 110.0, d); }
    a = max(max(a, p), 0.45 * far); }
  if (a < 0.004) discard; vec3 o = mix(uMesh, uSteel, p) * uAm; if (uHz > 0.0) o = mix(o, uHc, (1.0 - exp(-d * d * uHz)) * 0.75);
  gl_FragColor = vec4(o, a);
  #include <colorspace_fragment>
}`;
// a line along the top of the fence, for views from above and from far away
const LVERT = `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const LFRAG = `precision highp float; varying vec3 vP; uniform vec3 uMesh; uniform vec3 uSteel; uniform vec3 uAm; void main() { float a = 0.85 * smoothstep(90.0, 350.0, length(cameraPosition - vP)); if (a < 0.004) discard; gl_FragColor = vec4(mix(uMesh, uSteel, 0.4) * uAm, a);
  #include <colorspace_fragment>
}`;

export function create({ THREE, scene, W, bars, colour }) {
  let RL = null, shown = false, mesh = null, line = null; const none = { value: 0 }, one = { value: new THREE.Vector3(1, 1, 1) }, U = { uMesh: { value: new THREE.Color() }, uSteel: { value: new THREE.Color() }, uHz: none, uAm: one, uHc: one };

  function load(L) { const pos = [], fu = [], fk = [], ln = [], ms = []; let posts = 0;
    const quad = (P, T, k, h) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...W(...P[i])); fu.push(...T[i]); fk.push(k, h); } };
    const bar = (p, q, s, up) => ms.push({ p, q, s, r: 0, up, fin: 2 });
    // a piece of fence between the points a and b, moved by off to the outside; u0: where the pattern stands at a
    const bay = (a, b, o, off, u0, z0, z1, k) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = o[0] * off, y = o[1] * off, h = z1 - z0; quad([[a[0] + x, a[1] + y, a[2] + z0], [b[0] + x, b[1] + y, b[2] + z0], [b[0] + x, b[1] + y, b[2] + z1], [a[0] + x, a[1] + y, a[2] + z1]], [[u0, 0, 0, l], [u0 + l, 0, l, l], [u0 + l, h, l, l], [u0, h, 0, l]], k, h); return l; };
    for (const it of L) { const { t, r = [], g = [], x = [], s = [] } = it.fnc, h = H[t];
      for (const [e0, n0, z0, e1, n1, z1, k] of s) { bay([e0, n0, z0], [e1, n1, z1], [0, 0], 0, 0, 0, k, 2); ln.push(...W(e0, n0, z0 + k), ...W(e1, n1, z1 + k)); }
      for (const { o, p, a } of r) { let u = 0; const n = p.length - 1, tip = i => i === 0 ? a[0] : i === n ? a[1] : [0.2828 * o[0], 0.2828 * o[1]];
        p.forEach((q, i) => { const [e, m, z, f, d] = q; if (f & 3) u = 0;
          if (!(f & 4)) { posts++; bar([e, m, z - Math.max(0.05, d - 0.3)], [e, m, z + h], ANGLE, o); bar([e, m, z - d], [e, m, z - LOW], BASE, o); }
          if (t === 1 && !(f & 4 && i && i < n)) { const w = tip(i); if (!(f & 4)) bar([e, m, z + h - 0.02], [e + w[0], m + w[1], z + h + 0.2828], ARM); }
          for (const [bit, j] of [[1, i + 1], [2, i - 1]]) if (f & bit && p[j]) { const v = p[j], l = Math.hypot(v[0] - e, v[1] - m), k = Math.min(0.8 * h, l - 0.35) / l, b = -0.05, E = e + (v[0] - e) * k + o[0] * b, N = m + (v[1] - m) * k + o[1] * b, z1 = z + (v[2] - z) * k; bar([e + o[0] * b, m + o[1] * b, z + 0.8 * h], [E, N, z1 - 0.1], ANGLE); bar([E, N, z1 - 0.5], [E, N, z1 - LOW], BASE2, o); }
          if (i === n) return; const v = p[i + 1], l = bay(q, v, o, 0.034, u, FOOT[t], h, 0), c = tip(i), d1 = tip(i + 1);
          if (t === 1) quad([[e, m, z + h], [v[0], v[1], v[2] + h], [v[0] + d1[0], v[1] + d1[1], v[2] + h + 0.2828], [e + c[0], m + c[1], z + h + 0.2828]], [[u, 0, 0, l], [u + l, 0, l, l], [u + l, 0.4, l, l], [u, 0.4, 0, l]], 1, 0.4);
          ln.push(...W(e, m, z + h), ...W(v[0], v[1], v[2] + h)); u += l; }); }
      for (const [e0, n0, e1, n1, za, zb, zm] of g) { const l = Math.hypot(e1 - e0, n1 - n0), x = (e1 - e0) / l, y = (n1 - n0) / l, o = [-y, x], at = (s, z) => [e0 + x * s, n0 + y * s, zm + z], { post: P, gap, top, ext, r: R } = GATE;
        for (const [s, z] of [[-P, za], [l + P, zb]]) { posts++; const b = at(s, 0); bar([b[0], b[1], z - 0.7], [b[0], b[1], zm + top + ext], POST, o); bar([b[0], b[1], z - 1], [b[0], b[1], z - LOW], BASE, o); }
        for (const [s0, s1, hinge] of [[0.05, l / 2 - 0.01, 1], [l / 2 + 0.01, l - 0.05, 0]]) { const a = s0 + R, b = s1 - R, z0 = gap + R, z1 = top - R, zc = (z0 + z1) / 2; for (const s of [a, b]) bar(at(s, z0 - R), at(s, top + ext), TUBE, o); for (const z of [z0, zc, z1]) bar(at(a, z), at(b, z), TUBE); bar(at(hinge ? a : b, z0), at(hinge ? b : a, zc), box(0.015));   // two leaves with frame, middle rail and brace
          const A = at(a, 0), B = at(b, 0); bay(A, B, o, 0, 0, z0, z1, 2); bay(A, B, o, 0, 0, top - 0.1, top + ext, 1); }
        ln.push(...W(...at(0, top)), ...W(...at(l, top))); }
      for (const P of x) { const u = q => Math.hypot(q[0] - P[0][0], q[1] - P[0][1]); quad(P, P.map(q => [u(q), q[2] - 90, 0, 1]), 2, 1); } }
    bars(ms);
    const geo = (p, more = {}) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); for (const k in more) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(more[k]), pos.length && more[k].length / (pos.length / 3))); return g; };
    const mat = (v, f, o) => new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: f, uniforms: U, transparent: true, depthWrite: false, ...o });
    mesh = new THREE.Mesh(geo(pos, { fu, fk }), mat(VERT, FRAG, { side: THREE.DoubleSide })); line = new THREE.LineSegments(geo(ln), mat(LVERT, LFRAG)); for (const m of [mesh, line]) { m.frustumCulled = false; m.renderOrder = 4; m.visible = shown; scene.add(m); }
    api.count = { posts, bars: ms.length, triangles: pos.length / 9 }; theme(); }

  function show(v) { shown = v; for (const m of [mesh, line]) if (m) m.visible = v; }
  function theme() { if (RL) { U.uMesh.value.set(LOOK.mesh); U.uSteel.value.set(LOOK.steel); } else { U.uMesh.value.copy(colour()).multiplyScalar(0.8); U.uSteel.value.copy(colour()).multiplyScalar(0.7); } }
  function look(r) { RL = r || null; const h = RL ? RL.dbg.U : { uHz: none, uAm: one, uHc: one }; for (const m of [mesh, line]) if (m) for (const k of ['uHz', 'uAm', 'uHc']) m.material.uniforms[k] = h[k]; theme(); }
  const api = { load, show, theme, look, count: null, get dbg() { return { mesh, line }; } }; return api;
}
