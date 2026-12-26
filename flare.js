// The flame of the flare tower in the realistic look (Ammar 26 Dec: "add the flare flame effect").
// It burns on each tip of the tower that eq.enc holds (item EQ-P-10-FZ-36-...): where the tips are and how wide is read from the shape of that item, so the flames follow a new revision of it. No tower, no flame.
// For looks only: it is no item of the app (no pop-up, count, report or mark for new models) and it does not light the model. How long the flames are and which way they lean (north-west wind) is a choice, no drawing gives it.
//
// Very light on purpose (Ammar 26 Dec: "keep it very light and basic"):
//  - Three flat pictures that turn to the viewer, painted by a short shader that looks a few times into the noise picture of m3dreal.js. Not in the picture or smaller than a dot: nothing is done at all.
//  - While the view moves the flames are part of its pictures. While it stands still THE MODEL IS NOT DRAWN AGAIN: what stands in front of the flames is worked out once (depth of that small piece of the view), then only the flames are drawn,
//    small and at most RATE times a second, and shown on a little canvas of their own over the picture. That stops when the page is hidden, after IDLE seconds without a movement, and where the flames are behind something.

const ITEM = /^EQ-P-10-FZ-36-/;
const RATE = 18, IDLE = 180, REST = 160;         // pictures a second; s; ms after the last picture of the view until it counts as standing still
const PIX = 180000;                              // the little canvas has not more points than this
const SEEN = 1.2, MOVES = 5;                     // height of the tallest flame in points of the screen: from here on it is drawn, from here on it moves while the view stands still

const VERT = `attribute vec4 fa; attribute vec4 fb; varying vec4 vA; varying vec4 vB; void main() { vA = fa; vB = fb; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
// vA: m along the flame, m across, half width of the tip, seed. vB: length, bend, nozzles side by side (0: one pipe), how much the length is foreshortened. The colours are those of the screen, multiplied by the cover (premultiplied)
const FRAG = `precision highp float; varying vec4 vA; varying vec4 vB; uniform sampler2D uN; uniform float uT, uFog; uniform vec3 uHa;
void main() { float L = vB.x, R = vA.z, v = vA.x / L, q = clamp(v, 0., 1.), g = L / 24., x = vA.y - vB.y * 4. * q * (1. - q), k = 15. * sqrt(g), up = 13. * sqrt(g) * uT;   // gas goes up at 13 m/s in a flame of 24 m
  x -= (texture2D(uN, vec2(vA.w, (vA.x - up * .7) / (k * 3.4))).r - .5) * .16 * L * q;                                       // the whole flame sways
  vec2 p = vec2(x, (vA.x - up) * .55) / k + vA.w; float a = texture2D(uN, p).r, b = texture2D(uN, p * 2.6 + vec2((a - .5) * .30, -uT * .06)).r, n = a * .58 + b * .42 - .5;
  float w = mix(R * 1.35, R * .75 + .115 * L, smoothstep(0., .34, q)) * pow(1. - q * .96, .62), d = 1. - abs(x) / w;                  // the outline: from the tip it widens, then runs to a point
  if (vB.z > 0.) d -= (1. - smoothstep(.0, .15, q)) * (.42 - .42 * cos(x / R * vB.z * 3.1416));                                // one jet over each nozzle
  float f = d * 1.15 + n * mix(.7, 3.1, q) - q * q * .55 - smoothstep(.93, 1.1, v), c = smoothstep(.0, .46, f) * smoothstep(-.004, .02, v);
  float h = clamp(f * .95 + (b - .5) * .5 + .30 - q * .62, 0., 1.);                                                           // how hot: bright inside and low down, red at the ends
  vec3 o = mix(vec3(.90, .30, .05), vec3(1., .50, .09), smoothstep(.0, .36, h)); o = mix(o, vec3(1., .76, .27), smoothstep(.28, .66, h)); o = mix(o, vec3(1., .95, .72), smoothstep(.62, 1., h));
  c *= mix(.80, .97, h) * (1. - uFog * .35); gl_FragColor = vec4(mix(o, uHa, uFog) * c, c); }`;
const GVERT = `uniform float uS; varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * (viewMatrix * modelMatrix * vec4(0., 0., 0., 1.) + vec4(position.xy * uS, 0., 0.)); }`;
const GFRAG = `precision highp float; varying vec2 vQ; uniform float uG; void main() { float r = max(0., 1. - length(vQ)); gl_FragColor = vec4(vec3(1., .55, .20) * r * r * r * uG, 0.); }`;   // the shine in the air round the flames: only adds light

// H: what m3d.js hands over. on(): the 3D view is shown; shown(): the equipment is shown; view(): size of the picture; inval(1): draw a picture without the names over it
export function create(H) {
  const { THREE, renderer, scene, camera, canvas, wk, RL, REC, E0, N0, FGL, toPlant, inval, view } = H, U = RL.dbg.U, v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  // the wind comes from the north-west: which way that is in the plant grid
  const wind = (() => { const a = toPlant(32, 45), b = toPlant(32 - 1e-3, 45 + 1.18e-3); if (!a || !b) return v3(1, 0, 0); return v3(b[0] - a[0], 0, a[1] - b[1]).normalize(); })();

  /* ----- the tips of the tower ----- */
  // upright round pieces that end in the top 3 m of it are the risers; the ends of the small pipes round one of them are its nozzles
  let tips = null, mid = null; function find() { let it = null; for (const r of REC.values()) if (ITEM.test(r.it.id)) { it = r.it; break; } if (!it || !it.sol) return; const top = s => { const p = s.v || s.t; return p && p[p.length - 1]; }, L = it.sol.map(s => [s, top(s)]).filter(q => q[1]), Z = Math.max(...L.map(q => q[1][2])), T = []; if (!(Z > FGL + 20)) { tips = []; return; }
    for (const [s, p] of L) if (s.v && p[2] > Z - 3 && !T.some(t => Math.hypot(t.e - p[0], t.n - p[1]) < 0.5)) T.push({ e: p[0], n: p[1], z: 0, r: 0, k: 0 });
    for (const t of T) for (const [s, p] of L) { const f = s.t ? s.t[0] : p, d = Math.hypot(p[0] - t.e, p[1] - t.n); if (p[2] < Z - 1 || Math.hypot(f[0] - t.e, f[1] - t.n) > (s.t ? 0.6 : 0.05)) continue; t.z = Math.max(t.z, p[2]); t.r = Math.max(t.r, s.t ? d + s.d / 2 : p[3]); if (s.t) t.k = 2.5; }   // a nozzle belongs to the riser it starts from
    tips = T.filter(t => t.r > 0).map((t, i) => { const L = 4 + 9.5 * t.r, a = v3(t.e - E0, t.z - FGL - 0.1, N0 - t.n); return { a, L, r: t.r, k: t.k, seed: 0.137 + 0.271 * i, b: a.clone().add(v3(0, L * 0.80, 0)).addScaledVector(wind, L * 0.52), c: a.clone().add(v3(0, L * 0.50, 0)).addScaledVector(wind, L * 0.06) }; });   // a: foot, b: end, c: where the bend pulls to
    if (tips.length) { mid = v3(0, 0, 0); let w = 0; for (const t of tips) { mid.addScaledVector(t.a.clone().lerp(t.b, 0.4), t.L); w += t.L; } mid.divideScalar(w); glow.position.copy(mid); gu.uS.value = 3.2 * Math.max(...tips.map(t => t.L)); build(); } }

  /* ----- the flames: one flat picture each, along the flame and turned to the viewer ----- */
  const u = { uN: U.uNo, uT: { value: 0 }, uFog: { value: 0 }, uHa: { value: v3(0.8, 0.84, 0.86) } }, prem = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, ...prem })); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1002; scene.add(mesh);
  const gu = { uS: { value: 1 }, uG: { value: 0 } }, glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: GVERT, fragmentShader: GFRAG, uniforms: gu, ...prem })); glow.frustumCulled = false; glow.visible = false; glow.renderOrder = 1001; scene.add(glow);
  const only = new THREE.Scene(), alone = new THREE.Mesh(mesh.geometry, mesh.material); alone.frustumCulled = false; only.add(alone);   // the same flames without the model
  let P, FA, FB; function build() { const g = mesh.geometry, n = tips.length * 4, I = []; P = new Float32Array(n * 3); FA = new Float32Array(n * 4); FB = new Float32Array(n * 4); for (let i = 0; i < n; i += 4) I.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    g.setIndex(I); for (const [k, a, s] of [['position', P, 3], ['fa', FA, 4], ['fb', FB, 4]]) g.setAttribute(k, new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage)); }
  const w = v3(), d = v3(), e = v3(), s = v3(), m = v3(), q = v3();
  function turn() { const c = camera.position; tips.sort((a, b) => b.a.distanceToSquared(c) - a.a.distanceToSquared(c)); tips.forEach((t, i) => {
      m.copy(t.a).add(t.b).multiplyScalar(0.5); w.copy(c).sub(m).normalize(); d.copy(t.b).sub(t.a); const full = d.length(); e.copy(d).addScaledVector(w, -d.dot(w)); let l = e.length(); if (l < 0.02 * full) e.setFromMatrixColumn(camera.matrixWorld, 1); e.normalize(); l = Math.max(l, 0.42 * t.L);   // seen from its end it stays a short, wide flame
      s.crossVectors(e, w).normalize(); const bend = q.copy(t.c).sub(m).dot(s) * 0.5, H = t.r + 0.24 * t.L + Math.abs(bend);
      for (let j = 0; j < 4; j++) { const v = j < 2 ? -0.03 : 1.1, x = j % 2 ? H : -H, o = i * 4 + j; q.copy(t.a).addScaledVector(e, v * l).addScaledVector(s, x); P[o * 3] = q.x; P[o * 3 + 1] = q.y; P[o * 3 + 2] = q.z; FA[o * 4] = v * t.L; FA[o * 4 + 1] = x; FA[o * 4 + 2] = t.r; FA[o * 4 + 3] = t.seed; FB[o * 4] = t.L; FB[o * 4 + 1] = bend; FB[o * 4 + 2] = t.k; } });
    for (const k of ['position', 'fa', 'fb']) mesh.geometry.attributes[k].needsUpdate = true; }

  /* ----- while the view stands still ----- */
  const cv = document.createElement('canvas'); cv.style.cssText = 'left:0;top:0;right:auto;bottom:auto;pointer-events:none;transform:scaleY(-1);visibility:hidden'; cv.setAttribute('aria-hidden', 'true'); canvas.after(cv); const cx = cv.getContext('2d');
  let rt = null, job = 0, timer = 0, hold = null, img = null, buf = null, began = 0, off = false, runs = 0; const still = matchMedia('(prefers-reduced-motion: reduce)'), now = () => performance.now(), clock = () => { u.uT.value = now() / 1000 % 900; };
  // the piece of the picture that the flames can reach, in points of the page, or null
  function piece() { const [W, Hh] = view(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < P.length; i += 3) { q.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(camera.matrixWorldInverse); if (q.z > -camera.near) return { x: 0, y: 0, w: Math.round(W), h: Math.round(Hh) }; q.applyMatrix4(camera.projectionMatrix); const x = (q.x + 1) / 2 * W, y = (1 - q.y) / 2 * Hh; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(Math.round(W), Math.ceil(x1)); y1 = Math.min(Math.round(Hh), Math.ceil(y1)); return x1 - x0 < 2 || y1 - y0 < 2 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }
  // draws a scene as that piece of the view, into rt
  function draw(sc, r, clear) { const [W, Hh] = view(), p = camera.projectionMatrix.clone(), pi = camera.projectionMatrixInverse.clone(), kx = W / r.w, ky = Hh / r.h, a = renderer.getRenderTarget(), ac = renderer.autoClear;
    camera.projectionMatrix.premultiply(new THREE.Matrix4().set(kx, 0, 0, kx - 1 - 2 * r.x / r.w, 0, ky, 0, 1 - ky + 2 * r.y / r.h, 0, 0, 1, 0, 0, 0, 0, 1)); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); try { renderer.setRenderTarget(rt); renderer.autoClear = false; renderer.setClearColor(0, 0); renderer.clear(true, clear, clear); renderer.render(sc, camera); } finally { renderer.setRenderTarget(a); renderer.autoClear = ac; renderer.setClearColor(cc, ca); camera.projectionMatrix.copy(p); camera.projectionMatrixInverse.copy(pi); } }
  // the points of rt to the little canvas (there without the multiplied cover). false: no flame in it
  function paint() { const o = img.data; let any = false; for (let i = 3, n = buf.length; i < n; i += 4) { const a = buf[i]; o[i] = a; if (!a) continue; any = true; const k = 255 / a; o[i - 3] = buf[i - 3] * k; o[i - 2] = buf[i - 2] * k; o[i - 1] = buf[i - 1] * k; } cx.putImageData(img, 0, 0); return any; }
  const lost = () => renderer.getContext().isContextLost(), same = () => hold && hold.w.equals(camera.matrixWorld) && hold.p.equals(camera.projectionMatrix);
  async function rest() { timer = 0; if (off || still.matches || document.hidden || !H.on() || !mesh.visible || lost()) return; const r = piece(); if (!r) return; const f = Math.min(renderer.getPixelRatio(), Math.sqrt(PIX / (r.w * r.h))), w = Math.max(2, Math.round(r.w * f)), h = Math.max(2, Math.round(r.h * f));
    try { if (!rt) { rt = new THREE.WebGLRenderTarget(w, h, { stencilBuffer: true, generateMipmaps: false }); rt.texture.colorSpace = renderer.outputColorSpace; rt.texture.internalFormat = 'RGBA8' /* the colours as the shader writes them, not brightened once more */; rt.isXRRenderTarget = true; }   // isXRRenderTarget: three.js then draws into it with the same programs as on the screen, else it would make every one of them a second time
      rt.setSize(w, h); mesh.visible = false; const g = glow.visible; glow.visible = false; try { draw(scene, r, true); } finally { mesh.visible = true; glow.visible = g; }   // for its depth only: the colours are wiped at once
      if (!img || img.width !== w || img.height !== h) { img = new ImageData(w, h); buf = new Uint8Array(w * h * 4); } cv.width = w; cv.height = h; for (const [k, v] of [['left', r.x], ['top', r.y], ['width', r.w], ['height', r.h]]) cv.style[k] = v + 'px';
      clock(); draw(only, r, false); const me = job; await read(); if (me !== job || !H.on() || lost()) return;   // without waiting for the graphics: a plain read held the app up until every picture still being drawn was ready (26 Dec)
      if (!paint()) return;   // behind something
      hold = { r, w: camera.matrixWorld.clone(), p: camera.projectionMatrix.clone(), show: false }; began = now(); inval(1); }   // one more picture of the view, without the flames: tick() puts the little canvas over it
    catch (err) { console.warn('flame', err); off = true; stop(); } }
  function read() { const got = renderer.readRenderTargetPixelsAsync(rt, 0, 0, rt.width, rt.height, buf), gl = renderer.getContext(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); /* three.js leaves it bound while it waits, and other reading would fail */ return got; }
  function stop() { job++; clearTimeout(timer); timer = 0; if (hold) { hold = null; cv.style.visibility = 'hidden'; } }
  function run(ms) { const me = job; timer = setTimeout(async () => { if (me !== job || !hold || !H.on()) return; if (document.hidden) { run(1000); return; } if (now() - began > IDLE * 1000) return; const t = now(); try { clock(); draw(only, hold.r, false); await read(); } catch (err) { console.warn('flame', err); return; } if (me !== job) return; paint(); runs++; run(Math.max(1000 / RATE - (now() - t), (now() - t) * 2, 8)); }, ms); }   // a slow device gets fewer pictures: never more than a third of its time

  /* ----- before every picture. quiet: a picture without the names, asked for with inval(1) ----- */
  function tick(quiet) { const on = RL.on && RL.solid && H.shown(); if (on && !tips) find(); if (!on || !tips || !tips.length) { stop(); mesh.visible = glow.visible = false; return; }
    if (hold && quiet && same()) { if (!hold.show) { hold.show = true; cv.style.visibility = 'visible'; run(1000 / RATE); } mesh.visible = false; return; }
    stop(); const [W, Hh] = view(), far = camera.position.distanceTo(mid), px = Hh / (2 * Math.tan(camera.fov * Math.PI / 360)) / Math.max(1, far) * Math.max(...tips.map(t => t.L)); q.copy(mid).applyMatrix4(camera.matrixWorldInverse); const back = q.z > 60, vis = px * renderer.getPixelRatio() > SEEN && !back; mesh.visible = glow.visible = vis; if (!vis) return;
    turn(); clock(); const am = U.uAm.value.y, hz = U.uHc.value; gu.uG.value = 0.07 + 0.53 * Math.max(0, Math.min(1, (0.95 - am) / 0.6)); u.uFog.value = 0.30 * (1 - Math.exp(-far * far * U.uHz.value)); u.uHa.value.set(...[hz.x, hz.y, hz.z].map(v => Math.pow(v, 1 / 2.2)));
    if (px >= MOVES && piece()) timer = setTimeout(rest, REST); }
  renderer.domElement.addEventListener('webglcontextlost', stop); document.addEventListener('visibilitychange', () => { if (!document.hidden && tips && tips.length && mesh.visible && !hold && !timer && H.on()) inval(1); });
  return { tick, get dbg() { return { tips, mesh, glow, cv, wind, u, gu, get hold() { return hold; }, get runs() { return runs; }, get off() { return off; }, get size() { return rt && [rt.width, rt.height]; } }; } };
}
