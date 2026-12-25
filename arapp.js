// GPP Work · Site camera view inside the installed Android app (version 3 or newer).
// Ammar 24 Dec: "the augmented reality asked me to open the browser to activate, I do not want that, I want it to be activated on the app".
//
// The app shows the site in a web view, and a web view has no WebXR. So the app brings its own camera part (android/: Ar, ArCoreEye, ArView): the camera picture and
// the drawing over it stand UNDER the page, and the page leaves out everything but the buttons of the view. This file is the page's side of it:
//  - enter(N) starts it and gives an object that ar.js uses like a WebXR session (place of the phone, what the middle of the picture meets, anchors, end);
//  - its draw(scene, cam) turns the three.js objects of ar.js into a list of shapes, shaders and texts for the app. The app draws that list over every new camera picture with
//    the place the phone has in that picture; so the page may be a picture late without the drawing swimming.
// Everything about what is shown is on this side: it changes with the site, without a new version of the app.

export const able = N => { try { return typeof N.arStart === 'function'; } catch (_) { return false; } };
export const state = N => { try { return N.arState(); } catch (_) { return 'no'; } };

const F = { TEST: 1, WRITE: 2, COLOR: 4, BLEND: 8, FRONT: 16, BACK: 32 };            // as in ArView.java
const b64 = u8 => { if (u8.toBase64) return u8.toBase64(); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const n5 = v => Math.round(v * 1e5) / 1e5;

/* ----- shaders: the ones of ar.js are written as three.js wants them; the same names are given to them here ----- */
const VP = '#version 300 es\n#define attribute in\n#define varying out\n#define texture2D texture\nprecision highp float;\nprecision highp int;\nuniform mat4 modelMatrix;\nuniform mat4 viewMatrix;\nuniform mat4 modelViewMatrix;\nuniform mat4 projectionMatrix;\nin vec3 position;\n';
const FP = '#version 300 es\n#define varying in\n#define texture2D texture\nprecision highp float;\nprecision highp int;\nout highp vec4 oC;\n#define gl_FragColor oC\n';
const NORMAL = /\bnormal\b/;
const FLAT = ['void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', 'uniform vec4 uC; void main() { gl_FragColor = vec4(uC.rgb * uC.a, uC.a); }'];
// a text always faces the phone: position = corner of the text, uS = its width and height in metres
const TEXT = ['uniform vec2 uS; varying vec2 vT; void main() { vT = vec2(position.x + 0.5, 0.5 - position.y); vec4 p = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0); p.xy += position.xy * uS; gl_Position = projectionMatrix * p; }', 'uniform sampler2D map; varying vec2 vT; void main() { gl_FragColor = texture2D(map, vT); }'];

/* ----- from three.js objects to the app's list ----- */
export function painter(N) {
  let id = 0, gen = -1, last = '', del = []; let progs = new Map(), geos = new Map(), texs = new Map(); const next = () => ++id;
  const reset = g => { gen = g; last = ''; del = []; progs = new Map(); geos = new Map(); texs = new Map(); };
  const prog = (key, vs, fs) => { let p = progs.get(key); if (!p) { p = next(); progs.set(key, p); N.arProg(p, VP + (NORMAL.test(vs) ? 'in vec3 normal;\n' : '') + vs, FP + fs); } return p; };
  // one row per corner: positions as they are, colours and shades as bytes; the triangles are written out
  const BYTE = { col: 1, sh: 1 };
  function geo(g, vs) { const A = g.attributes, P = A.position; if (!P || !P.count) return 0; const names = ['position', ...Object.keys(A).filter(k => k !== 'position' && (k === 'normal' ? NORMAL.test(vs) : new RegExp('\\battribute\\s+\\w+\\s+' + k + '\\b').test(vs)))], key = names.map(k => A[k].version).join(), r = geos.get(g);
    if (r && r.P === P && r.key === key) return r.id; if (r) del.push(r.id); const ix = g.index && g.index.array, n = ix ? ix.length : P.count, L = []; let st = 0; for (const k of names) { const s = A[k].itemSize, y = BYTE[k]; L.push([k, s, y ? 1 : 0, st]); st += y ? s : s * 4; } st = Math.ceil(st / 4) * 4;
    const buf = new ArrayBuffer(n * st), f = new Float32Array(buf), u = new Uint8Array(buf); for (const [k, s, y, o] of L) { const a = A[k].array; if (y) for (let i = 0; i < n; i++) { const v = (ix ? ix[i] : i) * s, w = i * st + o; for (let j = 0; j < s; j++) u[w + j] = Math.max(0, Math.min(255, Math.round(a[v + j] * 255))); } else for (let i = 0; i < n; i++) { const v = (ix ? ix[i] : i) * s, w = (i * st + o) / 4; for (let j = 0; j < s; j++) f[w + j] = a[v + j]; } }
    const q = { id: next(), P, key }; geos.set(g, q); N.arGeo(q.id, st, L.map(l => l.join()).join(';'), b64(u)); return q.id; }
  function tex(t) { let r = texs.get(t); if (!r) { r = next(); texs.set(t, r); N.arTex(r, t.image.toDataURL('image/png').split(',')[1]); t.addEventListener('dispose', () => { if (texs.get(t) === r) { texs.delete(t); del.push(r); } }); } return r; }
  const QUAD = { attributes: { position: { array: new Float32Array([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, -.5, 0, .5, .5, 0, -.5, .5, 0]), itemSize: 3, count: 6, version: 0 } } };
  const val = v => typeof v === 'number' ? [n5(v)] : v.toArray().map(n5);

  // the same order as three.js: solid things, then see-through ones; within these by renderOrder, texts from far to near
  function draw(scene, m, g) { if (g !== gen) reset(g); const V = []; const walk = o => { if (!o.visible) return; if (o.isMesh || o.isSprite) V.push(o); for (const c of o.children) walk(c); }; walk(scene);
    const far = o => { const e = o.matrixWorld.elements; return -(m[8] * (e[12] - m[12]) + m[9] * (e[13] - m[13]) + m[10] * (e[14] - m[14])); }, S = V.map(o => [o.material.transparent ? 1 : 0, o.renderOrder, o.isSprite ? -far(o) : 0, o.id, o]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]), list = [];
    for (const [, , , , o] of S) { const M = o.material, e = o.matrixWorld.elements, q = { p: 0, g: 0, f: (M.depthTest ? F.TEST : 0) | (M.depthWrite ? F.WRITE : 0) | (M.colorWrite ? F.COLOR : 0) | (M.transparent ? F.BLEND : 0), m: Array.from(e, n5) };
      if (o.isSprite) { q.p = prog('text', ...TEXT); q.g = geo(QUAD, TEXT[0]); q.x = tex(M.map); q.u = { uS: [n5(Math.hypot(e[0], e[1], e[2])), n5(Math.hypot(e[4], e[5], e[6]))] }; }
      else { if (M.side !== 2) q.f |= M.side === 1 ? F.FRONT : F.BACK;
        if (M.isShaderMaterial) { q.p = prog(M, M.vertexShader, M.fragmentShader); q.g = geo(o.geometry, M.vertexShader); q.u = {}; for (const k in M.uniforms) q.u[k] = val(M.uniforms[k].value); }
        else { const h = M.color.getHex(); q.p = prog('flat', ...FLAT); q.g = geo(o.geometry, ''); q.u = { uC: [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255, M.transparent ? M.opacity : 1].map(n5) }; } }
      if (q.g) list.push(q); }
    const t = JSON.stringify(list); if (t === last && !del.length) return; last = t; N.arDraw('{"del":' + JSON.stringify(del) + ',"list":' + t + '}'); del = []; }
  return { draw }; }

/* ----- the session ----- */
const SAY = { refused: 'NotAllowedError', blocked: 'NotAllowedError', unsupported: 'NotSupportedError' };
export async function enter(N) {
  const on = { end: [], visibilitychange: [] }, fire = t => { for (const f of on[t] || []) f(); }; let live = false, over = false, seen = 0, raf = 0, cb = null, cur = null, gen = 0; const P = painter(N), anchors = new Set(); let an = 0;
  await new Promise((ok, no) => { window.GPPArEvent = (t, d) => { if (t === 'started') { live = true; ok(); } else if (!live) { const e = new Error(d || t); e.name = SAY[t] || 'Error'; e.code = t; no(e); } else { ses.why = t; ses.msg = d; stop(); } }; N.arStart(); });
  document.documentElement.classList.add('arn');
  function stop() { if (over) return; over = true; cancelAnimationFrame(raf); document.documentElement.classList.remove('arn'); window.GPPArEvent = null; fire('end'); }
  const vis = () => fire('visibilitychange'); document.addEventListener('visibilitychange', vis); on.end.push(() => document.removeEventListener('visibilitychange', vis));
  // one turn per camera picture: the page's own clock asks for the newest one and passes over a picture seen before
  function turn(t) { if (over) return; raf = requestAnimationFrame(turn); let j = null; try { const s = N.arFrame(seen); if (s) j = JSON.parse(s); } catch (_) { } if (!j || !cb) return; seen = j.i; cur = j; gen = j.g; const f = cb; cb = null; f(t, frame(j)); }
  const place = m => ({ transform: { matrix: m, position: { x: m[12], y: m[13], z: m[14] } } });
  const frame = j => ({ getViewerPose: () => j.ok ? { emulatedPosition: false, views: [{ transform: { matrix: j.m }, projectionMatrix: j.p }] } : null,
    getHitTestResults: () => (j.hit || []).map(m => ({ getPose: () => place(m), createAnchor: async () => { const a = { n: ++an }; a.anchorSpace = a; N.arAnchor(a.n, m[12], m[13], m[14]); anchors.add(a); return a; } })),
    trackedAnchors: { has: a => !!(j.a && j.a[a.n]) }, getPose: a => { const p = j.a && j.a[a.n]; return p ? { transform: { position: { x: p[0], y: p[1], z: p[2] } } } : null; } });
  const ses = { app: true, why: '', renderState: { baseLayer: {} }, get visibilityState() { return document.visibilityState; }, addEventListener: (t, f) => { (on[t] || (on[t] = [])).push(f); },
    requestAnimationFrame: f => { cb = f; }, requestReferenceSpace: async () => ({}), requestHitTestSource: async () => ({ cancel() { } }),
    draw: (scene, m) => P.draw(scene, m, gen), end: async () => { if (over) return; try { N.arStop(); } catch (_) { } stop(); } };
  raf = requestAnimationFrame(turn); return ses; }
