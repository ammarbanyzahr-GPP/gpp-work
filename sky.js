// The sky of the walkthrough in the realistic look: sun, drifting clouds, dusk and stars.
// Ammar 25 Dec: "in walkthrough of the realistic mode, add cloudes and sun, the sun follow its realistic path, a button will either place the sun on its default location, or in the locattion currenlty in according to the time of day".
//
//  - Default place: the light direction the realistic look has always had. The light, shadows and colours of the model are then exactly as before.
//  - Place at this moment: worked out from the date, the time and the position of the site, half a minute after half a minute. No internet is needed. Light, shadows, sky and haze follow it.
//  - Night (Ammar 25 Dec: "add a third switch to the sun button to make it night time"): midnight on the site, at any hour of the day.
//  - At night the sun is under the horizon and the light is a dim blue one from the default place, strong enough to read the model. Rooms keep their lamp light.
//  - m3dreal.js loads this file with the first picture in the realistic look and calls tick() before every picture. Since 25 Dec it is also in the normal 3D view (Ammar: "in realistic mode, add the lighting simulation button to the 3d view as well,
//    not just the walkthrough"), where the clouds stand still.

const R = Math.PI / 180, KEEP = 'gpp-sun';     // the choice stays on the device: 'now' = the sun of this moment, 'night' = night
const IDLE = 20, STEP = 70;                    // somebody who stands still sees the clouds move for IDLE more seconds, one picture every STEP milliseconds, then no more pictures are drawn (battery)
const WIND = [-0.0105, 0.0065];                // kilometres a second at the height of the clouds

/* ---------- where the sun is ----------
   The formulas of the Astronomical Almanac for the position of the sun (0.01 degrees until 2050). ms: time as Date counts it. Answer in degrees: el above the horizon, az from true north to the east. */
export function sunAt(ms, lat, lon) {
  const d = ms / 864e5 + 2440587.5 - 2451545, g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d, L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L)), h = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * R - ra, f = lat * R;
  const el = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(h)), az = Math.atan2(-Math.sin(h) * Math.cos(dec), Math.sin(dec) * Math.cos(f) - Math.cos(dec) * Math.sin(f) * Math.cos(h));
  return { el: el / R, az: (az / R + 360) % 360 }; }
// Latitude and longitude of a point of the plant grid: toPlant() of the page (the survey datum of the drawings, also used for the GPS dot) solved backwards. null without a datum.
export function whereIs(toPlant, e, n) { let lat = 32, lon = 45; for (let i = 0; i < 12; i++) { const p = toPlant(lat, lon), a = toPlant(lat + 1e-4, lon), b = toPlant(lat, lon + 1e-4); if (!p || !a || !b) return null;
    const ax = (a[0] - p[0]) / 1e-4, ay = (a[1] - p[1]) / 1e-4, bx = (b[0] - p[0]) / 1e-4, by = (b[1] - p[1]) / 1e-4, k = ax * by - ay * bx, x = e - p[0], y = n - p[1]; if (!k) return null; lat += (x * by - y * bx) / k; lon += (y * ax - x * ay) / k; }
  return isFinite(lat) && isFinite(lon) ? { lat, lon } : null; }

/* ---------- what the light is like at each height of the sun ----------
   ze, ho: sky overhead and at the horizon; gl: glow round the sun; cl, cs: sunlit and shaded side of the clouds; hz: haze over far things (all screen colours). sc, am: sunlight and sky light on the model against the default (1 = as before). */
const KEYS = [
  { el: -90, ze: [.042, .066, .145], ho: [.115, .150, .245], gl: [0, 0, 0], cl: [.150, .180, .270], cs: [.075, .095, .160], hz: [.090, .115, .185], sc: [.105, .135, .205], am: [.270, .315, .455], st: 1 },
  { el: -16, ze: [.042, .066, .145], ho: [.120, .155, .250], gl: [0, 0, 0], cl: [.150, .180, .270], cs: [.075, .095, .160], hz: [.095, .120, .190], sc: [.105, .135, .205], am: [.270, .315, .455], st: 1 },
  { el: -8, ze: [.080, .120, .260], ho: [.330, .300, .400], gl: [.30, .13, .10], cl: [.330, .290, .370], cs: [.150, .165, .260], hz: [.250, .250, .340], sc: [.060, .080, .125], am: [.330, .350, .490], st: .35 },
  { el: -3.5, ze: [.165, .235, .430], ho: [.720, .500, .440], gl: [.620, .270, .130], cl: [.600, .420, .420], cs: [.290, .290, .390], hz: [.480, .420, .460], sc: [0, 0, 0], am: [.430, .420, .520], st: 0 },
  { el: 0, ze: [.240, .340, .560], ho: [.900, .680, .520], gl: [.850, .440, .190], cl: [.920, .680, .550], cs: [.440, .410, .480], hz: [.680, .580, .540], sc: [.340, .165, .070], am: [.580, .550, .610], st: 0 },
  { el: 4, ze: [.280, .430, .670], ho: [.920, .780, .620], gl: [.80, .52, .26], cl: [1, .860, .710], cs: [.570, .530, .580], hz: [.760, .700, .640], sc: [.900, .580, .310], am: [.700, .680, .710], st: 0 },
  { el: 11, ze: [.290, .490, .760], ho: [.860, .840, .790], gl: [.70, .58, .40], cl: [1, .950, .860], cs: [.660, .660, .710], hz: [.800, .800, .780], sc: [1.01, .870, .670], am: [.860, .860, .890], st: 0 },
  { el: 24, ze: [.290, .510, .800], ho: [.800, .860, .910], gl: [.55, .53, .46], cl: [1, .995, .980], cs: [.700, .740, .800], hz: [.800, .840, .860], sc: [1, 1, 1], am: [1, 1, 1], st: 0 },
  { el: 90, ze: [.270, .490, .790], ho: [.800, .860, .910], gl: [.55, .53, .46], cl: [1, .995, .980], cs: [.700, .740, .800], hz: [.800, .840, .860], sc: [1, 1, 1], am: [1, 1, 1], st: 0 }];
export function lightAt(el) { let i = 1; while (i < KEYS.length - 1 && KEYS[i].el < el) i++; const a = KEYS[i - 1], b = KEYS[i], t = Math.max(0, Math.min(1, (el - a.el) / (b.el - a.el))), o = {}; for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map((v, j) => v + (b[k][j] - v) * t) : a[k] + (b[k] - a[k]) * t; return o; }

/* ---------- the clouds ----------
   Fair weather clouds: flat undersides 1.25 km over the ground, heaped up to 600 m on them, and thin streaks of ice high above. They stand over the site, so they move past somebody who walks, and drift with the wind.
   NOISE: a small picture of noise, drawn once. CLOUD: follows the lines of sight through the cloud layer, into a picture of at most BUF pixels, whatever the screen (a phone has millions). FRAG: the sky behind it, the sun and the stars in full
   sharpness, with that picture over them; drawn last, behind everything, so it costs only where the sky is seen. */
const BUF = 420000;
const NOISE = `precision highp float; precision highp int; varying vec2 vQ;
uvec2 hs(ivec2 p, int per, int s) { p = ((p % per) + per) % per; uvec2 v = uvec2(p) + uvec2(uint(s) * 1973u, uint(s) * 9277u); v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
vec2 h2(ivec2 p, int per, int s) { return vec2(hs(p, per, s) >> 8u) / 16777215.; }
float pn(vec2 x, int per, int s) { ivec2 i = ivec2(floor(x)); vec2 f = fract(x), u = f * f * f * (f * (f * 6. - 15.) + 10.); float a[4]; for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); float t = h2(i + o, per, s).x * 6.2831853; a[k] = dot(vec2(cos(t), sin(t)), f - vec2(o)); } return mix(mix(a[0], a[1], u.x), mix(a[2], a[3], u.x), u.y); }
float wo(vec2 x, int per, int s) { ivec2 i = ivec2(floor(x)); vec2 f = fract(x); float m = 0.; for (int y = -1; y < 2; y++) for (int k = -1; k < 2; k++) { vec2 o = vec2(k, y), r = o + h2(i + ivec2(k, y), per, s) - f; m = max(m, 1. - dot(r, r) * 1.15); } return m; }   // round heaps side by side
float pf(vec2 p, int f, int n, int s) { float v = 0., a = .5, w = 0.; for (int i = 0; i < n; i++) { v += a * pn(p * float(f), f, s + i); w += a; a *= .5; f *= 2; } return v / w; }
float wf(vec2 p, int f, int s) { return wo(p * float(f), f, s) * .58 + wo(p * float(f * 2), f * 2, s + 1) * .27 + wo(p * float(f * 4), f * 4, s + 2) * .15; }
void main() { vec2 p = vQ; float b = pf(p, 5, 5, 3) * .95 + .5, w = wf(p, 9, 20);
  gl_FragColor = vec4(clamp(b * .60 + w * .40, 0., 1.), wf(p, 9, 40), clamp(pf(p, 3, 3, 60) + .5, 0., 1.), clamp(pf(p + .03 * vec2(pf(p, 4, 3, 70), pf(p, 4, 3, 80)), 6, 6, 90) * 1.3 + .5, 0., 1.)); }`;
const VERT = `varying vec3 vD; uniform mat4 uIP; uniform mat4 uCW; void main() { vec4 a = uIP * vec4(position.xy, 1., 1.); vD = (uCW * vec4(a.xyz / a.w, 0.)).xyz; gl_Position = vec4(position.xy, 1., 1.); }`;
const AIR = `precision highp float; precision highp int; varying vec3 vD; uniform vec3 uS, uZe, uHo, uGl;
vec3 over(vec3 a, vec3 b) { return 1. - (1. - a) * (1. - min(b, vec3(1.))); }
float low() { return 1. - smoothstep(.0, .42, uS.y); }
// the clear sky with the bright air round the sun, wider and stronger when it stands low; at dusk the colours are on the side of the sun, the other side is a grey blue
vec3 air(vec3 d, float m) { float l = low(), k = l * smoothstep(.9, -.7, dot(normalize(d.xz + 1e-5), normalize(uS.xz + 1e-5))); vec3 h = mix(uHo, mix(uZe, vec3(dot(uHo, vec3(.3, .5, .2))), .62) * vec3(1.02, .97, 1.04), k * .8);
  return over(mix(h, uZe, pow(max(d.y, 0.), mix(.55, .42, l))), uGl * pow(m, 6.) * .26 * (.3 + 1.1 * l)); }`;
const CLOUD = AIR + `
uniform sampler2D uN; uniform vec3 uCl, uCs; uniform vec2 uO; uniform float uPx;
const float H0 = 1.25, TH = .62, RE = 900.;
float far(float y, float h) { float b = RE * max(y, 0.); return sqrt(b * b + 2. * RE * h + h * h) - b; }   // km along the line of sight to the height h; the bend of the earth, stronger than it is, brings the clouds down to the horizon
// how high the cloud over the point p is heaped (0 to 1), l: level of detail
float cloud(vec2 p, float l, float cut) { float b = textureLod(uN, p * .105, max(l - 3.25, 2.1)).r - cut; if (b < .54) return 0.; float c = textureLod(uN, p * .021 + .37, l - 5.5).b, x = clamp((b - mix(.83, .545, smoothstep(.15, .85, c))) * 4.4, 0., 1.); return x * (2. - x); }
void main() { vec3 d = normalize(vD); if (d.y < -.01) { gl_FragColor = vec4(0.); return; } float mu = dot(d, uS), m = max(mu, 0.), y = max(d.y, 0.); vec3 c = vec3(0.), s = vec3(0.); float q = 0., a = 0.;
  // thin ice clouds, 7 km up
  { vec2 p = d.xz * far(d.y, 7.); float l = log2(max(length(p) * uPx * 512. * .02, 1e-3)), t = length(p); p += uO * .4; vec2 r = vec2(p.x * .8 + p.y * .6, p.y * .8 - p.x * .6); float v = textureLod(uN, r * vec2(.012, .034), l).a, k = textureLod(uN, r * .009 + .2, l - 1.).b; q = smoothstep(.46, .95, v) * smoothstep(.40, .72, k) * exp(-t * .022) * .5; c = over(uCl, uGl * pow(m, 10.) * .4) * q; }
  float t0 = far(d.y, H0), t1 = far(d.y, H0 + TH), open = .10 * smoothstep(.972, .9985, mu);
  if (t0 < 50.) { vec2 sun = normalize(uS.xz + 1e-4) * mix(.34, .20, clamp(uS.y, 0., 1.)); float lod = log2(max(t0 * uPx * 512., 1e-3)); int N = int(clamp((t1 - t0) / .05, 18., 34.)); float dl = (t1 - t0) / float(N), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    for (int i = 0; i < N; i++) { float f = (float(i) + j) / float(N); vec2 p = uO + d.xz * (t0 + (t1 - t0) * f); float h = cloud(p, lod, open); if (h <= f * .8) continue;
      float w = textureLod(uN, p * .46 + vec2(.11, .3) * f, lod - 1.1).g, e = h - f - (1. - w) * mix(.70, .36, h) + .08; if (e <= 0.) continue;
      float g = 1. - exp(-min(e * 5., 1.) * dl * 15.), o = max(h - f, 0.) * .75 + max(cloud(p + sun, lod + 1., 0.) - f, 0.) * .85 + max(cloud(p + sun * 2.3, lod + 1.5, 0.) - f - .1, 0.) * .5;
      float lit = exp(-o * 1.7) * (.66 + .34 * smoothstep(.45, .9, w)) + .16 * f; vec3 k = over(mix(uCs, uCl, clamp(lit * 1.18, 0., 1.)), uGl * pow(m, 14.) * (.7 * exp(-e * 6.) + .1));   // bright rims in front of the sun
      s += (1. - a) * g * k; a += (1. - a) * g; if (a > .985) { s /= a; a = 1.; break; } }
    float z = exp(-max(t0 - 3., 0.) * .036) * smoothstep(50., 30., t0); s = mix(air(d, m) * a, s, z); }
  gl_FragColor = vec4(c * (1. - a) + s, 1. - (1. - q) * (1. - a)); }`;
const FRAG = AIR + `
uniform sampler2D uB; uniform vec3 uDi, uGr; uniform vec2 uBs; uniform float uSt, uPx; uniform vec2 uDd;
float h13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
void main() { vec3 d = normalize(vD); float mu = dot(d, uS), m = max(mu, 0.), y = max(d.y, 0.), up = smoothstep(-.012, .012, d.y); vec3 c = air(d, m);
  c = over(c, uGl * (pow(m, 60.) * .34 + pow(m, 900.) * .75));
  if (uSt > 0. && d.y > 0.) { vec3 q = d * 150., i = floor(q); float r = h13(i); if (r > .985) { vec3 o = vec3(h13(i + 3.1), h13(i + 7.7), h13(i + 13.3)) * .6 + .2; float e = length(q - i - o), w = max(uPx * 150. * 1.2, .035); c += uSt * smoothstep(0., .25, y) * smoothstep(w, 0., e) * mix(.25, .95, fract(r * 977.)) * vec3(.9, .95, 1.); } }
  c = over(c, uDi * smoothstep(cos(.0094), cos(.0074), mu));                       // the sun itself, about 0.9 degrees wide: bright things look larger than they are
  vec2 p = gl_FragCoord.xy * uDd; vec4 b = vec4(0.); for (int k = 0; k < 9; k++) b += texture2D(uB, p + uBs * vec2(k % 3 - 1, k / 3 - 1)); b /= 9.; c = c * (1. - b.a) + b.rgb;   // the grain of the marching evens out over 3 x 3 points
  c = mix(mix(uHo, uGr, smoothstep(0., .06, -d.y)), c, up);
  gl_FragColor = vec4(pow(clamp(c, 0., 1.), vec3(2.2)), 1.);
  #include <colorspace_fragment>
}`;

/* H: {THREE, renderer, scene, camera, cam, wk, U: the shared light of m3dreal.js (uS direction, uSc sunlight, uAm sky light, uHc haze), toPlant, centre: [E, N] of the site, inval, say: a short word beside a button, root: the 3D view} */
export function create({ THREE, renderer, scene, camera, cam, wk, U, toPlant, centre, inval, say, root }) {
  const DEF = U.uS.value.clone(), HAZE = U.uHc.value.clone(), v3 = () => new THREE.Vector3(), lin = (v, a) => v.set(...a.map(x => Math.pow(x, 2.2)));
  let on = false, mode = 0 /* of the button: 0 default place, 1 sun of this moment, 2 night */, pos = null, el = 90, offs = [0, 0], last = 0, timer = 0, idle = 0, moved = 0, slow = false, hold = false, was = '', night = false; try { mode = Math.max(0, ['', 'now', 'night'].indexOf(localStorage.getItem(KEEP))); } catch (_) { }
  const site = whereIs(toPlant, centre[0], centre[1]), dir = v3().copy(DEF);

  /* ----- the picture of the noise, drawn once by the graphics chip ----- */
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const rt = new THREE.WebGLRenderTarget(512, 512, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, depthBuffer: false }); let baked = false;
  function bake() { baked = true; const m = new THREE.Mesh(tri, new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: NOISE, depthTest: false, depthWrite: false })); m.frustumCulled = false; const s = new THREE.Scene(); s.add(m); const a = renderer.getRenderTarget(); try { renderer.setRenderTarget(rt); renderer.render(s, camera); } finally { renderer.setRenderTarget(a); m.material.dispose(); } }
  renderer.domElement.addEventListener('webglcontextrestored', () => { baked = false; });

  /* ----- the sky: drawn after everything solid, only where nothing stands in front of it. If a device cannot run it, the plain sky of m3dreal.js behind it is seen ----- */
  const u = { uIP: { value: camera.projectionMatrixInverse }, uCW: { value: camera.matrixWorld }, uN: { value: rt.texture }, uS: { value: dir }, uO: { value: new THREE.Vector2() }, uSt: { value: 0 }, uPx: { value: 0.001 }, uB: { value: null }, uBs: { value: new THREE.Vector2() }, uDd: { value: new THREE.Vector2() } }; for (const k of ['uZe', 'uHo', 'uGl', 'uDi', 'uCl', 'uCs', 'uGr']) u[k] = { value: v3() };
  const sky = new THREE.Mesh(tri, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, depthWrite: false, depthFunc: THREE.LessEqualDepth })); sky.frustumCulled = false; sky.renderOrder = 1000; sky.visible = false; scene.add(sky);
  // the picture of the clouds as they stand on the screen, for this view
  const box = new THREE.Scene(), cm = new THREE.Mesh(tri, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: CLOUD, uniforms: { ...u, uPx: { value: 0.001 } }, depthTest: false, depthWrite: false })); cm.frustumCulled = false; box.add(cm);
  const cb = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); u.uB.value = cb.texture;
  function clouds() { const W = renderer.domElement.width, H = renderer.domElement.height, k = Math.min(1, Math.sqrt((slow ? BUF / 3 : BUF) / (W * H))), w = Math.max(4, Math.round(W * k)), h = Math.max(4, Math.round(H * k)); if (cb.width !== w || cb.height !== h) cb.setSize(w, h); const f = 2 * Math.tan(camera.fov * Math.PI / 360);
    u.uBs.value.set(1 / w, 1 / h); u.uDd.value.set(1 / W, 1 / H); u.uPx.value = f / H; cm.material.uniforms.uPx.value = f / h; const a = renderer.getRenderTarget(); try { renderer.setRenderTarget(cb); renderer.render(box, camera); } finally { renderer.setRenderTarget(a); } }

  /* ----- light ----- */
  // the direction to the sun in the 3D view: x = plant east, y = up, z = plant south. Plant north is turned 44 degrees from true north: toPlant() knows how much
  function sunNow(t) { const s = sunAt(t, site.lat, site.lon), k = 1e-4, a = s.az * R, p = toPlant(site.lat, site.lon), q = toPlant(site.lat + k * Math.cos(a), site.lon + k * Math.sin(a) / Math.cos(site.lat * R)), l = Math.hypot(q[0] - p[0], q[1] - p[1]), c = Math.cos(s.el * R); return { el: s.el, az: s.az, d: v3().set((q[0] - p[0]) / l * c, Math.sin(s.el * R), -(q[1] - p[1]) / l * c) }; }
  const midnight = t => Math.floor((t + 108e5) / 864e5) * 864e5 - 108e5;       // the night of the button: midnight on the site (3 hours before UTC)
  function light() { pos = mode && site ? sunNow(mode === 2 ? midnight(api.time()) : api.time()) : null; el = pos ? pos.el : 90; const K = lightAt(el); dir.copy(pos ? pos.d : DEF);
    // the light on the model: the sun, never lower than 4 degrees (else the shadows get endless and ragged), and under the horizon the dim light of the night
    const s = U.uS.value; if (!pos || el < -3.5) s.copy(DEF); else { const e = Math.max(el, 4) * R, h = Math.hypot(pos.d.x, pos.d.z) || 1; s.set(pos.d.x / h * Math.cos(e), Math.sin(e), pos.d.z / h * Math.cos(e)); }
    U.uSc.value.set(...K.sc); U.uAm.value.set(...K.am); if (pos) lin(U.uHc.value, K.hz); else U.uHc.value.copy(HAZE);
    u.uZe.value.set(...K.ze); u.uHo.value.set(...K.ho); u.uGl.value.set(...K.gl); u.uCl.value.set(...K.cl); u.uCs.value.set(...K.cs); u.uSt.value = K.st; const b = Math.max(0, Math.min(1, (el + 1.2) / 3)); u.uDi.value.set(1.2 * b, 1.1 * b, .95 * b); u.uGr.value.set(.78 * K.hz[0] / .8, .735 * K.hz[1] / .84, .64 * K.hz[2] / .86);
    if (night !== el < -2) { night = !night; root.classList.toggle('dusk', night); } }   // names over the model turn light
  function plain() { U.uS.value.copy(DEF); U.uSc.value.set(1, 1, 1); U.uAm.value.set(1, 1, 1); U.uHc.value.copy(HAZE); if (night) { night = false; root.classList.remove('dusk'); } }

  /* ----- the button ----- */
  // one press after the other: the default place, the sun of this moment, night
  const SUNI = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2.200M12 18.800V21M3 12h2.200M18.800 12H21M5.640 5.640l1.550 1.550M16.810 16.810l1.550 1.550M5.640 18.360l1.550-1.550M16.810 7.190l1.550-1.550"/></svg>', MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.500A8.300 8.300 0 0 1 9.500 4a8.300 8.300 0 1 0 10.500 10.500z"/></svg>';
  const btn = document.createElement('button'); btn.id = 'g3sun'; btn.type = 'button'; btn.hidden = true;
  const face = () => { const t = ['Put the sun where it is now, by the time of day', 'Make it night', 'Put the sun back in its default place'][mode]; btn.innerHTML = mode === 2 ? MOON : SUNI; btn.classList.toggle('on', mode > 0); btn.setAttribute('aria-pressed', mode > 0); btn.title = t; btn.setAttribute('aria-label', t); }; face();
  const clock = t => { try { return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baghdad' }).format(t); } catch (_) { return new Date(t + 108e5).toISOString().slice(11, 16); } };
  btn.addEventListener('click', () => { btn.blur(); mode = (mode + 1) % 3; try { localStorage.setItem(KEEP, ['', 'now', 'night'][mode]); } catch (_) { } face(); light(); say(btn, mode === 2 ? 'Night' : mode ? 'Sun now, ' + clock(api.time()) + (el < -0.8 ? ' (below the horizon)' : '') : 'Sun in its default place', 2600); inval(); });
  if (site) { const g = document.querySelector('.zb .grp') || document.querySelector('.zb'); g.append(btn); }

  /* ----- before every picture ----- */
  // is any sky in the picture: the upper edge of it looks over the horizon
  const ray = v3(); function skyward() { for (const x of [-1, 0, 1]) { ray.set(x, 1, 0.5).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld); if (ray.y > -0.01) return true; } return false; }
  // clouds keep moving for a while in front of somebody who stands still. A device that needs long for a picture leaves them where they are and gets them in a third of the points
  function drift() { idle = 0; if (!on || !wk.on /* the normal 3D view stands still between two gestures: the whole site is a lot to draw */ || slow || hold || document.hidden || performance.now() - moved > IDLE * 1000) return; requestAnimationFrame(() => { if (!on) return; const t = performance.now(); inval(1); requestAnimationFrame(() => requestAnimationFrame(() => { if (on && !document.hidden && performance.now() - t > 90) slow = true; })); }); }
  const api = {
    time: () => Date.now(),
    tick(v) { if (!v) { if (on) { on = false; sky.visible = false; btn.hidden = true; clearInterval(timer); clearTimeout(idle); idle = 0; plain(); } return; }
      const t = performance.now(); if (!on) { on = true; sky.visible = true; btn.hidden = false; last = t; moved = t; slow = false; light(); timer = setInterval(() => { if (mode === 1 && on && !document.hidden) { light(); inval(); } }, 30000); } if (!baked) bake();
      const s = cam.x.toFixed(2) + '|' + cam.z.toFixed(2) + '|' + cam.az.toFixed(3) + '|' + wk.pitch.toFixed(3) + '|' + wk.h.toFixed(2); if (s !== was) { was = s; moved = t; }
      const dt = Math.min(0.25, Math.max(0, (t - last) / 1000)); last = t; offs[0] += WIND[0] * dt; offs[1] += WIND[1] * dt; u.uO.value.set(cam.x / 1000 - offs[0], cam.z / 1000 - offs[1]); if (skyward()) clouds();
      if (!idle && wk.on) idle = setTimeout(drift, STEP); },
    get dbg() { return { set(m) { mode = m; face(); light(); inval(); }, site, pos, el, mode, on, slow, dir, u, sunNow, light, btn, set still(v) { hold = v; }, set quick(v) { slow = !v; } }; }
  };
  return api;
}
