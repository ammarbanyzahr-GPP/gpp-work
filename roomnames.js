// Room names on the floor while walking (Ammar 25 Dec: "during walkthrough mode, add the name of the rooms at the floor", "transparant text").
// One see-through name lies flat on the floor of every room, as large as the free floor allows: clear of the walls, columns, equipment and furniture. It is hidden by what stands in front of it, like a painted floor marking.
// It is turned by quarter turns so that it reads upright from where the walker stands. Turning the head does not turn it, only walking to another side does.
// The names are the ones of the room items (ARM) and of the rooms on the upper floors (AXT, xk room). Everything is worked out when the walker comes near: m3d.js loads this file with the first walk and calls tick() before every picture.
const NEAR = 45, FAR = 90;                     // metres from the walker: names are shown within NEAR, their pictures given up beyond FAR
const EM = 1.12, GAP = 0.12, LOW = 0.008, HIGH = 1.9;  // line height; free floor round the text (m); what stands between LOW and HIGH above the floor is in the way, floor drains too
const MIN = 0.12, HOLD = 0.7;                  // smallest letter size (m); closer to the text than this (m) it is not turned
const wideOf = v => v < 0.8 ? 2.4 : v < 1.3 ? 4 : 5.5;   // longest line (m) by the shape of the screen (width / height), so that the whole name is in view from a few steps away, on an upright phone too

// the ways to write a name in 1 to 4 lines, each with the narrowest longest line; "&" and "-" stay with the word after them, "/" with the word before
export function wraps(t, emW) { const w = t.split(/\s+/).reduce((a, x) => { if (a.length && (x === '/' || /^[&+-]$/.test(a[a.length - 1]))) a[a.length - 1] += ' ' + x; else a.push(x); return a; }, []), out = [];
  const go = (i, n) => { if (n === 1) { const s = w.slice(i).join(' '); return [[s], emW(s)]; } let b = null; for (let j = i + 1; j <= w.length - n + 1; j++) { const s = w.slice(i, j).join(' '), r = go(j, n - 1), m = Math.max(emW(s), r[1]); if (!b || m < b[1]) b = [[s, ...r[0]], m]; } return b; };
  for (let n = 1; n <= Math.min(4, w.length); n++) { const [L, m] = go(0, n); out.push({ L, w: m, h: n * EM }); } return out; }

export function create({ THREE, scene, renderer, camera, cam, wk, M, REC, B, E0, N0, FGL, emW, inPoly, box, inval, hidden, furniture, real, ppm, aspect }) {
  let wide = wideOf(aspect());
  /* ----- the rooms ----- */
  // a list in brackets after the name is left out ("Main Workshop Hall (Machine Shop, Equipment Repair, ...)"); paved ground outside a building is not a room
  const nameOf = t => String(t || '').replace(/\s*\([^()]*,[^()]*\)\s*$/, '').trim(), R = [];
  for (const r of REC.values()) { const it = r.it, p = r.P && r.P[0]; if (!(it.ty === 'ARM' || (it.ty === 'AXT' && it.xk === 'room')) || !p || !p.rings || !it.nm || /^Room \d+$/.test(it.nm) || /\(outside\)/i.test(it.nm)) continue;
    R.push({ r, it, t: nameOf(it.nm), rings: p.rings, bb: box(p.rings[0]), y: p.z1 - FGL, fit: null, mesh: null, q: -1, a: 0 }); }
  const inside = (x, y, rings) => { let c = false; for (const g of rings) if (inPoly(x, y, g)) c = !c; return c; };

  /* ----- where the name goes: the floor in squares, taken or free ----- */
  const near2 = (x, y, a, b, d) => { const ux = b[0] - a[0], uy = b[1] - a[1], l = ux * ux + uy * uy, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / l)) : 0, dx = x - a[0] - ux * t, dy = y - a[1] - uy * t; return dx * dx + dy * dy < d * d; };
  function grid(o) { const [e0, n0, e1, n1] = o.bb, c = (e1 - e0) * (n1 - n0) > 150 ? 0.2 : 0.1, nx = Math.max(1, Math.ceil((e1 - e0) / c)), ny = Math.max(1, Math.ceil((n1 - n0) / c)), bad = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!inside(e0 + (i + 0.5) * c, n0 + (j + 0.5) * c, o.rings)) bad[j * nx + i] = 1;
    // marks what a shape on plan covers, thin ones too
    const mark = rings => { const b = box(rings[0]), i0 = Math.max(0, Math.floor((b[0] - e0) / c - 1)), i1 = Math.min(nx - 1, Math.ceil((b[2] - e0) / c)), j0 = Math.max(0, Math.floor((b[1] - n0) / c - 1)), j1 = Math.min(ny - 1, Math.ceil((b[3] - n0) / c));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { if (bad[j * nx + i]) continue; const x = e0 + (i + 0.5) * c, y = n0 + (j + 0.5) * c; if (inside(x, y, rings) || rings.some(g => g.some((p, k) => near2(x, y, p, g[(k + 1) % g.length], c * 0.75)))) bad[j * nx + i] = 1; } };
    return { e0, n0, c, nx, ny, bad, mark }; }
  const SKIP = new Set(['ARM', 'ARF', 'AEX', 'AWN', 'PIPE', 'LSC']), rect = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
  // walls, columns, equipment, trench kerbs, cubicles ...: every solid of the model that stands on this floor
  function solids(o, g) { const [e0, n0, e1, n1] = o.bb, x0 = e0 - E0, x1 = e1 - E0, z0 = N0 - n1, z1 = N0 - n0, lo = o.y + LOW, hi = o.y + HIGH;
    for (const r of REC.values()) { const b = r.bb; if (r === o.r || r.fr || !b || SKIP.has(r.it.ty) || b[0] > x1 || b[3] < x0 || b[2] > z1 || b[5] < z0 || b[1] > hi || b[4] < lo) continue; let v = r.v0;
      (r.P || []).forEach((p, i) => { const a = v, z = r.pv[i]; v = Math.max(v, z || 0); if (p.under) return; if (p.rings && p.z1 != null) { if (p.z0 - FGL < hi && p.z1 - FGL > lo) { const q = box(p.rings[0]); if (q[0] < e1 && q[2] > e0 && q[1] < n1 && q[3] > n0) g.mark(p.rings); } return; }
        const P = B[r.k].pos; if (!P || !(z > a)) return; const k = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let s = a * 3; s < z * 3; s++) { const j = s % 3; if (P[s] < k[j]) k[j] = P[s]; if (P[s] > k[j + 3]) k[j + 3] = P[s]; }
        if (k[1] < hi && k[4] > lo && k[0] < x1 && k[3] > x0 && k[2] < z1 && k[5] > z0 && k[3] - k[0] < 6 && k[5] - k[2] < 6) g.mark([rect(k[0] + E0, N0 - k[5], k[3] + E0, N0 - k[2])]); }); } }
  function chairs(o, g) { const F = furniture(); if (!F) return; const [e0, n0, e1, n1] = o.bb;
    for (const u of F.G) { const b = u.box; if (b[0] > e1 + 3 || b[2] < e0 - 3 || b[1] > n1 + 3 || b[3] < n0 - 3) continue;
      for (const q of u.L) { const s = q.geo.boundingBox; for (const p of q.P) { if (p[1] < e0 - 3 || p[1] > e1 + 3 || p[2] < n0 - 3 || p[2] > n1 + 3) continue; const y = u.b.f[p[4] || 0] - FGL + (p[7] || 0) / 1000; if (y + s.min.y > o.y + HIGH || y + s.max.y < o.y + LOW) continue;
        const a = p[3] * Math.PI / 180, C = Math.cos(a), S = Math.sin(a), put = L => g.mark([L.map(([x, z]) => [p[1] + x * C + z * S, p[2] - (z * C - x * S)])]);
        if (Math.min(s.max.x - s.min.x, s.max.z - s.min.z) < 1.5) { put(rect(s.min.x, s.min.z, s.max.x, s.max.z)); continue; }   // a large piece can be hollow (the cold rooms of the Canteen): its own surfaces
        const P = q.S.pos; for (let i = 0; i < P.length; i += 9) { const h = Math.max(P[i + 1], P[i + 4], P[i + 7]) + y, l = Math.min(P[i + 1], P[i + 4], P[i + 7]) + y; if (h > o.y + LOW && l < o.y + HIGH) put([[P[i], P[i + 2]], [P[i + 3], P[i + 5]], [P[i + 6], P[i + 8]]]); } } } } }
  // the largest writing that fits: for ax 0 the text runs east-west, for ax 1 north-south
  // soft: squares that may be covered when there is no better place (furniture): then the place with the fewest of them, and half the size is enough
  const sums = (g, a) => { const { nx, ny } = g, S = new Int32Array((nx + 1) * (ny + 1)); for (let j = 0; j < ny; j++) for (let i = 0, s = 0; i < nx; i++) { s += a[j * nx + i]; S[(j + 1) * (nx + 1) + i + 1] = S[j * (nx + 1) + i + 1] + s; } return S; };
  function fits(o, g, bad, soft) { const { nx, ny, c } = g, S = sums(g, bad), F = soft && sums(g, soft), V = wraps(o.t, emW), sum = (S, i, j, a, b) => S[(j + b) * (nx + 1) + i + a] - S[j * (nx + 1) + i + a] - S[(j + b) * (nx + 1) + i] + S[j * (nx + 1) + i];
    let A = 0, cx = 0, cy = 0; for (const r of o.rings.slice(0, 1)) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const k = (r[j][0] - o.bb[0]) * (r[i][1] - o.bb[1]) - (r[i][0] - o.bb[0]) * (r[j][1] - o.bb[1]); A += k; cx += (r[i][0] + r[j][0] - 2 * o.bb[0]) * k; cy += (r[i][1] + r[j][1] - 2 * o.bb[1]) * k; } cx /= 3 * A || 1; cy /= 3 * A || 1; A = Math.abs(A / 2);
    const cap = (soft ? 0.6 : 1) * Math.max(0.4, Math.min(1.3, 0.3 + Math.sqrt(A) * 0.035)), res = [null, null];
    const at = (w, h) => { const a = Math.ceil((w + 2 * GAP) / c), b = Math.ceil((h + 2 * GAP) / c); if (a > nx || b > ny) return null; let m = null, d = 1e18; for (let j = 0; j + b <= ny; j++) for (let i = 0; i + a <= nx; i++) { if (sum(S, i, j, a, b)) continue; const x = (i + a / 2) * c, y = (j + b / 2) * c, q = (x - cx) ** 2 + (y - cy) ** 2 + (F ? sum(F, i, j, a, b) * 1e4 : 0); if (q < d) { d = q; m = [g.e0 + x, g.n0 + y]; } } return m; };
    for (const ax of [0, 1]) { let best = 0; for (const v of V) { const shape = 1 - 0.1 * Math.abs(Math.log(v.w / v.h / 3)); /* of two writings of one size the more compact one */ for (let s = Math.min(cap, wide / v.w); s >= MIN && s * shape > best; s *= 0.93) { const p = ax ? at(v.h * s, v.w * s) : at(v.w * s, v.h * s); if (p) { best = s * shape; res[ax] = { p, s, v }; break; } } } if (res[0]) [cx, cy] = [res[0].p[0] - g.e0, res[0].p[1] - g.n0]; /* the other way round: as near to it as possible */ }
    return res[0] || res[1] ? res : null; }
  function layout(o) { const g = grid(o); solids(o, g); const hard = g.bad.slice(); chairs(o, g); const a = fits(o, g, g.bad), big = f => f ? Math.max(f[0] ? f[0].s : 0, f[1] ? f[1].s : 0) : 0; if (big(a) >= 0.24) return a;
    const b = fits(o, g, hard, g.bad); if (b) b.soft = 1; return big(a) >= big(b) * 0.6 ? a : b || a; }   // a room full of furniture: rather partly under a table than too small to read

  /* ----- the letters: one small picture per writing, only its coverage (one byte per point); the edge is sharpened in the shader, so it stays crisp close up ----- */
  const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, 0, -.5, -.5, 0, .5, .5, 0, .5, .5, 0, -.5]), 3)); quad.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1, 1, 0]), 2)); quad.setIndex([0, 1, 2, 0, 2, 3]);
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true }), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  function picture(v) { const px = Math.min(96, 1400 / v.w), w = cv.width = Math.ceil(v.w * px), h = cv.height = Math.ceil(v.h * px); cx.fillStyle = '#000'; cx.fillRect(0, 0, w, h); cx.fillStyle = '#fff'; cx.font = '700 ' + px + 'px Arial,"Liberation Sans",sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; v.L.forEach((t, i) => cx.fillText(t, w / 2, (i + 0.54) * EM * px, w));
    const s = cx.getImageData(0, 0, w, h).data, d = new Uint8Array(w * h); for (let i = 0; i < d.length; i++) d[i] = s[i * 4]; const T = new THREE.DataTexture(d, w, h, THREE.RedFormat); T.unpackAlignment = 1; T.minFilter = THREE.LinearMipmapLinearFilter; T.magFilter = THREE.LinearFilter; T.generateMipmaps = true; T.anisotropy = aniso; T.needsUpdate = true; return T; }
  const VS = 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
  const FS = 'uniform sampler2D uT; uniform vec3 uC; uniform float uA; varying vec2 vU; void main(){ float c=texture2D(uT,vU).r, w=max(fwidth(c)*.7,.03), a=smoothstep(.5-w,.5+w,c)*uA; if(a<.004) discard; gl_FragColor=vec4(uC,a);\n#include <colorspace_fragment>\n}';
  const INK = new THREE.Color('#0f172a'), PALE = new THREE.Color('#f8fafc');
  function meshOf(o) { const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { uT: { value: null }, uC: { value: PALE }, uA: { value: 0 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); m.renderOrder = 4.2; m.visible = false; scene.add(m); return m; }
  const drop = o => { if (!o.mesh) return; scene.remove(o.mesh); for (const t of o.tx || []) if (t) t.dispose(); o.mesh.material.dispose(); o.mesh = o.tx = null; o.q = -1; o.a = 0; };
  function turn(o, q) { const f = o.fit[q % 2], m = o.mesh, T = o.tx[q % 2] || (o.tx[q % 2] = picture(f.v)); o.q = q; m.material.uniforms.uT.value = T; m.position.set(f.p[0] - E0, o.y + 0.012, N0 - f.p[1]); m.rotation.y = -q * Math.PI / 2; m.scale.set(f.v.w * f.s, 1, f.v.h * f.s); }
  // light letters on a dark floor, dark ones on a light floor. In the progress look the floors are always dark red to blue; in the realistic look the colour of the finish tells
  function ink(o) { const m = o.mesh.material.uniforms, rc = real() && M[o.r.k].geometry.attributes.rc; let d = false; if (rc) { const i = o.r.v0 * 4, a = rc.array; d = a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11 > 105; } m.uC.value = d ? INK : PALE; return d ? 0.5 : 0.55; }

  /* ----- before every picture ----- */
  let last = 0, sig = '';
  function tick() { if (!wk.on || hidden()) { for (const o of R) if (o.mesh) { o.mesh.visible = false; o.a = 0; } return; }
    const t = performance.now(), dt = Math.min(0.05, (t - last) / 1000); last = t; wide = wideOf(aspect()); const s = [REC.size, furniture() ? 1 : 0, wide].join(); if (s !== sig) { sig = s; for (const o of R) { o.fit = null; drop(o); } }   // equipment or furniture has arrived, the phone was turned: look for the free floor again
    const e = cam.x + E0, n = N0 - cam.z, y = camera.position.y, L = []; let more = false;
    for (const o of R) { const b = o.bb, d = Math.hypot(Math.max(b[0] - e, 0, e - b[2]), Math.max(b[1] - n, 0, n - b[3]), y - o.y); if (d < NEAR && y > o.y && M[o.r.k].visible) L.push([d, o]); else if (o.mesh) { if (d > FAR) drop(o); else { o.mesh.visible = false; o.a = 0; } } }
    L.sort((a, b) => a[0] - b[0]);
    for (const [, o] of L) { if (o.fit === null) { if (performance.now() - t > 6) { more = true; continue; } o.fit = layout(o) || false; } if (!o.fit) continue; if (!o.mesh) { o.mesh = meshOf(o); o.tx = [null, null]; }
      // the quarter turn that reads best from here: the way from the walker to the text; the present one is kept for a while, a much smaller writing is avoided
      const F = o.fit, big = Math.max(F[0] ? F[0].s : 0, F[1] ? F[1].s : 0), now = o.q < 0 ? null : F[o.q % 2]; let q = o.q, D = 0; { const p = (now || F[0] || F[1]).p, dx = p[0] - e, dy = p[1] - n; D = Math.hypot(dx, dy); const az = D < HOLD ? cam.az : Math.atan2(dx, dy); if (q < 0 || D >= HOLD) { let b = -9; for (let i = 0; i < 4; i++) { const f = F[i % 2]; if (!f) continue; const v = Math.cos(az - i * Math.PI / 2) + (f.s / big - 1) * 0.8 + (i === o.q ? 0.3 : 0); if (v > b) { b = v; q = i; } } } }
      const f = F[q % 2], d3 = Math.hypot(D, y - o.y) || 1, size = f.s * ppm() * (y - o.y) / d3 / d3, seen = Math.max(0, Math.min(1, (size - 2) / 3));   // letter height on the screen in pixels: too small to read = not shown
      if (o.q < 0 || (q !== o.q && o.a < 0.02)) turn(o, q); const goal = q !== o.q ? 0 : seen, step = dt / 0.16; o.a = o.a < goal ? Math.min(goal, o.a + step) : Math.max(goal, o.a - step); if (o.a !== goal || q !== o.q) more = true;
      o.mesh.visible = o.a > 0.01; if (o.mesh.visible) o.mesh.material.uniforms.uA.value = ink(o) * o.a; }
    if (more) inval(); }
  return { tick, R, layout };
}
