// GPP Work · 3D tab, Realistic look: the light outdoors that does not come straight from the sun or a lamp.
// (Ammar 25 Dec: "if we simulate the world lighting in the realistic model, will the app handle it?", then "add it, and add a switch for it so we can compare performance".) Loaded by m3dreal.js only while the switch is on.
//
// What it gives: under a canopy, between two walls, below a pipe rack there is less sky, so it is darker there; ground and walls in the sun throw their light and a little of their colour on what stands beside them, by night those under the lamps.
//
// How: a box of points around the viewer (N x N x K), and for each point the light that arrives there from all sides, as four numbers per colour (the mean and how it leans to the east, up and south).
//  - The model is drawn small from P directions, each time once from above and once from below. The picture from above says for every point whether it sees the sky in that direction, and what it sees the other way: the first surface below it.
//    The picture from below does the same for what lies under a roof. So one pair of pictures serves all points at once, and the graphics chip does the work.
//  - What the small pictures show is lit by the sun (with its shadows), the lamps and the box of the time before, so the light bounces more than once.
//  - One picture per frame, so walking stays smooth; then nothing is worked out until the viewer has gone some way, the sun has moved or other things are shown. Nothing is downloaded, and changes of the model are in the light by themselves.
//  - The shaders read the box in six texture fetches (WORLD in m3dreal.js), however much there is around.

const FAR = -1e4;

/* H: {THREE, renderer, scene, camera, cam, wk, U, K: kinds of surface of m3dreal.js, VERT, BOX and WORLD: size of the box and how a shader reads it, lamps: GLSL of the lamps outside, things(): {meshes, steel}, cull, inval} */
export function create(H) {
  const { THREE, renderer, scene, cam, wk, U, K: KD, VERT, BOX: { N, K, TX, TY, TOP, LOW }, WORLD, lamps, things, cull, inval } = H, V3 = () => new THREE.Vector3(), HF = THREE.HalfFloatType;
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) throw new Error('no float pictures on this device');
  const P1 = 10, P2 = 28, VS = 320;                                          // directions of the quick first box and of the good one; size of the small pictures
  const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { format: THREE.RGBAFormat, type: HF, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false, ...o });
  let rt = null; const make = () => { rt = { up: target(VS, VS, { depthBuffer: true }), dn: target(VS, VS, { depthBuffer: true }), gr: target(VS, VS, { depthBuffer: true }), sum: target(N * TX, N * TY, { count: 4 }), box: [0, 1].map(() => target(N * TX, N * TY * 3, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })) }; };

  /* ----- the small pictures: colour of what is seen, lit; and how far it is along the line of sight ----- */
  const vu = { uD: { value: V3() }, uC: { value: V3() }, uCut: { value: new THREE.Vector2(-1e3, 1e3) }, uGl: { value: 0 }, uPw: { value: 0 } };
  const LIT = `precision highp float; precision highp int; precision highp sampler2DShadow; precision highp sampler3D; varying vec3 vP; uniform vec3 uD, uC, uS, uSc, uAm; uniform vec2 uCut; uniform sampler2DShadow uSh; uniform mat4 uSM; uniform float uSO, uSt, uR, uPw;
${lamps}
${WORLD}
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
float shd(vec3 p){ if(uSO<.5) return 1.; vec3 q=(uSM*vec4(p,1.)).xyz; if(min(q.x,q.y)<.002||max(q.x,q.y)>.998||q.z>1.) return 1.; return textureLod(uSh,q,0.); }
vec4 seen(vec3 c,vec3 N){ gP=vP; if(dot(N,uD)<0.) N=-N; float nl=dot(N,uS); vec3 e=mix(GNDC,SKYC,N.y*.5+.5)*uAm, L=uPw>.5?world(N,e*.6):e*.8; if(nl>0.) L+=SUNC*uSc*nl*shd(vP+N*(.05+.35*uSt*uR)); if(uLE.y>0.) L+=vec3(1.,.965,.90)*min(outside(N)*uLE.y,1.5); L*=c; for(int i=0;i<3;i++) if(!(L[i]>=0.&&L[i]<8.)) L[i]=0.; /* one pixel that is not a number (a face without a direction) would spread over the whole box */ return vec4(L,dot(vP-uC,uD)); }`;
  const same = () => { const o = { ...vu }; for (const k in U) if (/^u(L|O|W|Sh$|SM|SO|St|R$|S$|Sc|Am|Map|Pal|MR|MS|AH)/.test(k)) o[k] = U[k]; return o; };
  const solid = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: VERT, uniforms: same(), fragmentShader: `${LIT}
varying vec3 vN; varying vec3 vC; flat varying int vK; flat varying int vM; uniform sampler2D uMap, uPal; uniform vec4 uMR[12]; uniform vec2 uMS[12];
void main(){ if(vP.y<uCut.x||vP.y>uCut.y) discard; vec3 N=normalize(vN), c=vC; int m=vM&15; if(dot(N,uD)<0.) N=-N;
  if(m<12&&(vK==${KD.ROOM}||vK==${KD.SOFFIT}||vK==${KD.DECK}||vK==${KD.FOOT})&&N.y<.6){ ivec2 q=clamp(ivec2(floor((vP.xz+N.xz*.2-uMR[m].xy)*10.)),ivec2(0),ivec2(uMS[m])-1); int id=int(texelFetch(uMap,q+ivec2(uMR[m].zw),0).r*255.+.5)&127; if(id>0) c=texelFetch(uPal,ivec2(id,N.y<-.6?4:0),0).rgb; }
  if(vK==${KD.LEAF}) c*=.75; gl_FragColor=seen(lin(c),N); }` });
  let frame = null;                                                          // the steel frames of m3d.js: their own vertex shader
  const frameMat = v => frame || (frame = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: v.vertexShader, defines: { ...v.defines }, uniforms: { ...v.uniforms, ...same() }, fragmentShader: `${LIT}
varying vec3 vN; flat varying int vF; uniform vec3 uFc[4]; void main(){ if(vP.y<uCut.x||vP.y>uCut.y) discard; gl_FragColor=seen(uFc[vF],normalize(vN)); }` }));
  const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), right = V3(), up = V3(), M4 = new THREE.Matrix4(), CC = new THREE.Color();
  // the frame of a direction d (to the viewer) that holds the whole box: [middle right, middle up, half width, half height]
  function aim(d, b) { if (Math.abs(d.y) > 0.999) right.set(1, 0, 0); else right.set(d.z, 0, -d.x).normalize(); up.crossVectors(d, right); let r0 = 1e9, r1 = -1e9, u0 = 1e9, u1 = -1e9; for (let i = 0; i < 8; i++) { const x = i & 1 ? b.h : -b.h, y = i & 2 ? TOP - b.y : -b.y, z = i & 4 ? b.h : -b.h, r = x * right.x + y * right.y + z * right.z, u = x * up.x + y * up.y + z * up.z; r0 = Math.min(r0, r); r1 = Math.max(r1, r); u0 = Math.min(u0, u); u1 = Math.max(u1, u); } return { r: right.clone(), u: up.clone(), m: [(r0 + r1) / 2, (u0 + u1) / 2, (r1 - r0) / 2, (u1 - u0) / 2] }; }
  function draw(to, d, b, lo, hi, ground, wide = 1) { const f = aim(d, b), T = things(), L = b.h * 2 + 80, was = scene.children.map(o => o.visible), old = renderer.getRenderTarget(), ac = renderer.autoClear, ca = renderer.getClearAlpha(); renderer.getClearColor(CC);
    f.m[2] *= wide; f.m[3] *= wide; eye.left = -f.m[2]; eye.right = f.m[2]; eye.top = f.m[3]; eye.bottom = -f.m[3]; eye.near = 0; eye.far = 2 * L; eye.position.set(b.x, b.y, b.z).addScaledVector(f.r, f.m[0]).addScaledVector(f.u, f.m[1]).addScaledVector(d, L); M4.makeBasis(f.r, f.u, d); eye.quaternion.setFromRotationMatrix(M4); eye.updateProjectionMatrix(); eye.updateMatrixWorld(true);
    vu.uD.value.copy(d); vu.uC.value.set(b.x, b.y, b.z); vu.uCut.value.set(lo, hi); const e = U.uWb.value.w; if (e > 0 && e < 1) U.uWb.value.w = 1;
    try { const A = new Set(ground ? [...T.meshes, ...T.ground] : T.meshes); for (const o of scene.children) o.visible = A.has(o); scene.overrideMaterial = solid; renderer.setRenderTarget(to); renderer.setClearColor(0, FAR); renderer.autoClear = true; cull(eye, VS / (2 * f.m[2])); renderer.render(scene, eye);
      if (T.steel) { scene.overrideMaterial = null; const F = frameMat(T.steel.look), ms = T.steel.m.map(o => o.material); for (const o of scene.children) o.visible = false; for (const o of T.steel.m) { o.visible = true; o.material = F; } renderer.autoClear = false; try { renderer.render(scene, eye); } finally { T.steel.m.forEach((o, i) => { o.material = ms[i]; }); } } }
    finally { scene.overrideMaterial = null; renderer.autoClear = ac; renderer.setClearColor(CC, ca); renderer.setRenderTarget(old); scene.children.forEach((o, i) => { o.visible = was[i]; }); U.uWb.value.w = e; }
    return f; }

  /* ----- adding a pair of pictures to all points ----- */
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const FS = 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', POINT = `precision highp float; precision highp int; uniform vec4 uB; uniform float uCy;
vec3 point(ivec2 c){ ivec2 t=c/${N}; float k=float(t.y*${TX}+t.x)/${K - 1}.; vec2 g=vec2(c-t*${N})+.5; return vec3(uB.x+g.x/uB.z,${LOW}+${TOP}.*k*k,uB.y+g.y/uB.z); }`;
  const au = { uB: { value: new THREE.Vector4() }, uCy: { value: 0 }, uUp: { value: null }, uDn: { value: null }, uGr: { value: null }, uD: { value: V3() }, uC: { value: V3() }, uX: { value: V3() }, uY: { value: V3() }, uF: { value: new THREE.Vector4() }, uGF: { value: new THREE.Vector4() }, uW: { value: 0 }, uAm: U.uAm, uSc: U.uSc, uS: U.uS, uBi: { value: 0.1 }, uPx: { value: 1 } };
  const add = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS, uniforms: au, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, fragmentShader: `${POINT}
uniform sampler2D uUp, uDn, uGr; uniform vec3 uD, uC, uX, uY, uAm, uSc, uS; uniform vec4 uF, uGF; ${WORLD.slice(0, WORLD.indexOf(';') + 1)} uniform float uW, uBi, uPx; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
void main(){ vec3 p=point(ivec2(gl_FragCoord.xy)), r=p-uC; vec2 a=vec2(dot(r,uX),dot(r,uY)); float s=dot(r,uD); vec2 u=(a-uF.xy)/uF.zw*.5+.5; vec4 U=textureLod(uUp,u,0.), D=textureLod(uDn,vec2(1.-u.x,u.y),0.);
  float h=max(uBi,uPx*.75*sqrt(1.-uD.y*uD.y)+.03); bool sky=(U.a-s)*uD.y<h||U.a-s<uBi, low=(D.a+s)*uD.y<h||D.a+s<uBi; /* what is in the way must be higher than the point by more than a pixel of the picture is wide, else flat ground would shade itself */ vec3 sand=vec3(.60,.48,.30)*(SKYC*uAm+SUNC*uSc*max(uS.y,0.)), up=vec3(0.), dn=vec3(0.); float ku=1., kd=1.;   // up: light from the direction uD (above), dn: from the opposite one
  if(sky) up=SKYC*uAm; else if(low) up=D.rgb; else ku=0.;
  if(sky) dn=U.a>-9e3?U.rgb:sand; else if(low){ vec3 q=p-uD*(p.y/uD.y); vec2 g=((q.xz-uC.xz)-uGF.xy)/uGF.zw*.5+.5; g.y=1.-g.y; vec4 G=textureLod(uGr,g,0.); dn=all(lessThan(abs(g-.5),vec2(.499)))&&G.a>-9e3?G.rgb:sand; } else kd=0.;
  vec4 A=vec4(.25,.5*uD)*uW, B=vec4(.25,-.5*uD)*uW; o0=A*up.r+B*dn.r; o1=A*up.g+B*dn.g; o2=A*up.b+B*dn.b; o3=A*(1.-ku)+B*(1.-kd); }` });
  /* ----- the finished box: what is not known (inside a stack of things) gets half of the mean light around; points in rooms and in solid things take the light of their neighbours, else they would darken the walls they are next to ----- */
  const ends = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS, depthTest: false, depthWrite: false, uniforms: { uB: au.uB, uCy: au.uCy, uAm: U.uAm, uMap: U.uMap, uPal: U.uPal, uMR: U.uMR, uMS: U.uMS, uRf: U.uRf, u0: { value: null }, u1: { value: null }, u2: { value: null }, u3: { value: null } }, fragmentShader: `${POINT}
uniform sampler2D u0, u1, u2, u3, uMap, uPal; uniform vec4 uMR[12]; uniform vec2 uMS[12]; uniform float uRf[12]; uniform vec3 uAm; out vec4 o;
float ok(ivec2 c){ float k=1.-texelFetch(u3,c,0).x; if(!(k>.1)) return 0.; float a=texelFetch(u0,c,0).x+texelFetch(u1,c,0).x+texelFetch(u2,c,0).x; if(!(a>=0.&&a<99.)) return 0.; vec3 p=point(c); for(int i=0;i<12;i++){ vec2 g=(p.xz-uMR[i].xy)*10.; if(g.x<0.||g.y<0.||g.x>=uMS[i].x||g.y>=uMS[i].y) continue; if(p.y<uRf[i]&&texelFetch(uPal,ivec2(int(texelFetch(uMap,ivec2(g)+ivec2(uMR[i].zw),0).r*255.+.5)&127,5),0).r>.5) return 0.; } return k; }
vec4 val(ivec2 c,int h){ vec4 v=h==0?texelFetch(u0,c,0):h==1?texelFetch(u1,c,0):texelFetch(u2,c,0), w=texelFetch(u3,c,0); return v+w*(v.x/max(1.-w.x,.1))*.5; }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); int h=c.y/${N * TY}; c.y-=h*${N * TY}; if(ok(c)>0.){ o=val(c,h); return; } ivec2 t=c/${N}, q=c-t*${N}; vec4 s=vec4(0.); float n=0.;
  for(int r=1;r<4&&n<.5;r++) for(int y=-r;y<=r;y++) for(int x=-r;x<=r;x++){ if(max(abs(x),abs(y))!=r) continue; ivec2 d=q+ivec2(x,y); if(any(lessThan(d,ivec2(0)))||any(greaterThanEqual(d,ivec2(${N})))) continue; d+=t*${N}; if(ok(d)>0.){ float w=1./float(x*x+y*y); s+=val(d,h)*w; n+=w; } }
  o=n>0.?s/n:vec4((h==0?.10*uAm.r:h==1?.10*uAm.g:.10*uAm.b),0.,.03,0.); }` });
  const full = new THREE.Scene(), sheet = new THREE.Mesh(tri, add), flat = new THREE.OrthographicCamera(); sheet.frustumCulled = false; full.add(sheet);
  function pass(m, to, clear) { sheet.material = m; const old = renderer.getRenderTarget(), ac = renderer.autoClear, ca = renderer.getClearAlpha(); renderer.getClearColor(CC); try { renderer.setRenderTarget(to); renderer.autoClear = false; if (clear) { renderer.setClearColor(0, 0); renderer.clear(true, false, false); } renderer.render(full, flat); } finally { renderer.autoClear = ac; renderer.setClearColor(CC, ca); renderer.setRenderTarget(old); } }

  /* ----- one piece of work per frame ----- */
  const DOWN = new THREE.Vector3(0, 1, 0), dir = (i, n) => { const y = (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963 + 0.7; return V3().set(Math.cos(a) * r, y, Math.sin(a) * r); };
  function* build(b, n) { const e = au; au.uB.value.set(b.x - b.h, b.z - b.h, N / (2 * b.h), 0); au.uC.value.set(b.x, b.y, b.z); au.uBi.value = Math.max(0.12, b.h / 400); au.uW.value = 2 / n;   // each direction stands for 4 pi / 2 n of the sphere; divided by pi: light in the measure of the shaders
    const gf = draw(rt.gr, DOWN, b, -1e3, 1.6, true, 1.4); e.uGF.value.set(...gf.m); e.uGr.value = rt.gr.texture; e.uUp.value = rt.up.texture; e.uDn.value = rt.dn.texture; yield; let first = true;
    for (let i = 0; i < n; i++) { const d = dir(i, n), f = draw(rt.up, d, b, -1e3, 1e3, true); yield; draw(rt.dn, d.clone().negate(), b, 0.45, 1e3, false); e.uD.value.copy(d); e.uX.value.copy(f.r); e.uY.value.copy(f.u); e.uF.value.set(...f.m); e.uPx.value = 2 * Math.max(f.m[2], f.m[3]) / VS; pass(add, rt.sum, first); first = false; yield; } }
  let job = null, raf = 0, last = 0, slow = 0, now = null, side = 0, was = 0, rest = 0, seen = '';
  const show = (i, b, w) => { const u = i ? U.uWb.value : U.uWa.value; u.set(b.x - b.h, b.z - b.h, N / (2 * b.h), w); (i ? U.uWB : U.uWA).value = rt.box[i].texture; };
  function done() { const u = ends.uniforms; for (let i = 0; i < 4; i++) u['u' + i].value = rt.sum.textures[i]; const i = now ? 1 - side : 0; pass(ends, rt.box[i], false);
    const j = job; job = null; api.ms = Math.round(performance.now() - j.t); if (now) { api.fade = i ? 0 : 1; api.to = i; } else { api.fade = api.to = 0; } show(i, j.b, i ? 0.001 : 1); if (!now) { U.uWb.value.w = 0; api.fade = 0; } side = i; now = { ...j.b, key: j.key, n: j.n, am: j.am }; U.uWk.value.set(1, 1, 1); inval(1); }
  function pump() { raf = 0; if (!job) return; const t = performance.now(), dt = t - last; last = t; if (dt > 45 && dt < 1000 && (slow = 1 - slow)) { raf = requestAnimationFrame(pump); return; }   // a device that is short of time: every second frame
    try { const u = U.uWa.value.w; void u; vu.uPw.value = now ? 1 : 0; for (let i = dt < 14 ? 2 : 1; i > 0 && job; i--) { if (job.end) { if (api.fade === api.to) done(); break; } if (job.g.next().done) job.end = true; } } catch (e) { console.warn('world light', e); job = null; api.bad = true; off(); }
    if (job) raf = requestAnimationFrame(pump); }
  function off() { job = null; now = null; if (raf) cancelAnimationFrame(raf); raf = 0; U.uWa.value.w = U.uWb.value.w = 0; }
  const api = { fade: 0, to: 0, bad: false, ms: 0,
    // before every picture. ver: changes when other things are shown
    tick(v, ver) { if (api.bad) return; if (!v) { if (now || job) off(); return; } if (!rt) make(); const t = performance.now(), dt = Math.min(0.1, (t - was) / 1000); was = t;
      if (api.fade !== api.to) { const s = api.to > api.fade ? 1 : -1; api.fade = Math.max(0, Math.min(1, api.fade + s * dt / 0.6)); if (Math.abs(api.fade - api.to) < 0.01) api.fade = api.to; U.uWb.value.w = api.fade; inval(1); }
      const H0 = wk.on ? 64 : Math.min(1024, 64 * Math.pow(2, Math.max(0, Math.ceil(Math.log2(cam.dist * 0.8 / 64))))), st = H0 / 4, x = Math.round(cam.x / st) * st, z = Math.round(cam.z / st) * st, S = U.uS.value, am = U.uAm.value, sc = U.uSc.value, key = [ver, H0, S.x.toFixed(2), S.z.toFixed(2), am.y.toFixed(2), sc.y.toFixed(2), U.uLE.value.y > 0 ? 1 : 0].join('|');
      if (now) U.uWk.value.set(am.x / now.am[0], am.y / now.am[1], am.z / now.am[2]);
      const of = job || now, stale = !of || of.key !== key || Math.hypot(cam.x - (job ? job.b.x : now.x), cam.z - (job ? job.b.z : now.z)) > H0 * (wk.on ? 0.36 : 0.5); if (!stale && !(now && !job && now.n < P2)) return;
      if (!wk.on) { const s = cam.x.toFixed(1) + cam.z.toFixed(1) + cam.dist.toFixed(1) + cam.az.toFixed(2) + cam.tilt.toFixed(2); if (s !== seen) { seen = s; rest = t; } if (t - rest < 300 && now) { setTimeout(() => inval(1), 320); return; } }   // the normal 3D view: only once it rests
      if (stale || !job) { const n = !now || now.key !== key && now.h !== H0 ? P1 : P2, b = { x, y: 12, z, h: H0 }; job = { b, n, key, am: am.toArray(), t, g: build(b, n) }; last = t; if (!raf) raf = requestAnimationFrame(pump); } },
    off, get busy() { return !!job || api.fade !== api.to; }, get now() { return now; }, get rt() { return rt; }, get job() { return job; },
    free() { off(); if (rt) { for (const k of ['up', 'dn', 'gr', 'sum']) rt[k].dispose(); rt.box.forEach(b => b.dispose()); rt = null; } } };
  renderer.domElement.addEventListener('webglcontextrestored', () => { off(); inval(); });
  return api; }
