/* "NEW" markers in the 3D view (Ammar 25 Dec: "when a new model is added, place a marker indicating that this is new, and when zoomed in, the marker go away").
   Nobody has to note what is new. The device remembers which items it has had (IndexedDB gpp-new, ids as hashes), and an item that was not there the last time is new until somebody has zoomed in on it here.
   So every phone and computer keeps its own marks, and nothing is saved online.
   - A piece that only took the place of one that is gone (a group split in two, walls drawn again under other ids) is not new.
   - New pieces that stand together share one marker, and markers that would crowd each other on the screen become one with the number of pieces.
   - Only pieces that the layer shows have a marker, and the text button hides the markers with "all text".
   - A new data file needs nothing here: infLoad() in m3d.js hands over the items of every file. */
const SPAN = 60, NEAR = 25, STAY = 800;      // m: a longer piece has a marker of its own; m: pieces this close share one; ms that the view must stay zoomed in
const close = s => 25 + 1.5 * s;             // zoomed in on pieces that are s metres large: the shorter side of the screen shows at most this many metres there
// A device that meets the markers for the first time takes the model as it is for known. Until this day it starts from the model of the evening of 24 Dec instead (known.enc), so what was added since then is marked. After that day known.enc and this can go.
const FIRST = Date.parse('2027-01-08');

export function create(o) {   // o: g (the svg group), files (names of the data files that load later), loadEnc, REC, M, wk, camera, cam, proj, view() -> [w, h], hidden(), inval, E0, N0
  const { REC, M, camera, proj } = o, recOf = it => it.rec || REC.get(it);   // rec: pieces that are no items of the app (dis.js) bring their own place, one entry per building and discipline
  let known = null, fresh = null, first = null;   // known: hash -> [file, type, box on plan]; fresh: hashes that still have a marker; first: data files that this device has not read yet, nothing in them is new
  const L = [];                                   // the new items of this visit: { it, h, was: its marker has been on the screen }
  let G = [], sig = '', D = [];                   // groups, for which layers they were made, what is drawn

  /* ----- what is new ----- */
  const hash = s => { let v = 0x811c9dc5; for (let i = 0; i < s.length; i++) v = Math.imul(v ^ s.charCodeAt(i), 0x01000193); return v >>> 0; };
  const db = new Promise((ok, no) => { const q = indexedDB.open('gpp-new', 1); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  const get = async k => { const d = await db; return new Promise((ok, no) => { const q = d.transaction('s').objectStore('s').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
  const put = async e => { const d = await db; return new Promise((ok, no) => { const t = d.transaction('s', 'readwrite'), s = t.objectStore('s'); for (const k in e) s.put(e[k], k); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); };
  const start = (async () => {
    const k = await get('known'); if (k) { fresh = await get('fresh') || new Set(); first = await get('first') || new Set(); known = k; return; }
    let b = null; if (Date.now() < FIRST) { const s = atob(await o.loadEnc('known')), u = Uint8Array.from(s, c => c.charCodeAt(0)); b = new Uint32Array(u.buffer); }
    fresh = new Set(); first = new Set(b ? [] : ['data', ...o.files]); known = new Map(b ? Array.from(b, h => [h, []]) : []); })();
  // the items of one data file, after their shapes were made
  async function add(file, items) { await start; const all = first.delete(file), now = new Map(), gone = []; let ch = all;
    for (const it of items) { const r = recOf(it), b = r && r.bb; now.set(hash(String(it.id)), [it, b ? [file, it.ty, Math.floor(b[0]), Math.floor(b[2]), Math.ceil(b[3]), Math.ceil(b[5])] : [file]]); }
    for (const [h, e] of known) if (e[0] === file && !now.has(h)) { if (e.length > 2) { gone.push(e); ch = true; } known.set(h, [file]); }
    // equipment that replaces other equipment is a new model; anything else in the place of a vanished piece of its kind was only cut or named differently
    const again = e => e[1] !== 'EQP' && gone.some(q => { const x = (e[2] + e[4]) / 2, y = (e[3] + e[5]) / 2; return q[1] === e[1] && x > q[2] - 1 && x < q[4] + 1 && y > q[3] - 1 && y < q[5] + 1; });
    for (const [h, [it, e]] of now) { const k = known.get(h); if (!k && !all && !(e.length > 2 && again(e))) fresh.add(h); if (fresh.has(h)) L.push({ it, h }); if (!k || k.length !== e.length || k.some((v, i) => v !== e[i])) { known.set(h, e); ch = true; } }
    if (ch) await put({ known, fresh, first }); sig = ''; o.inval(); }

  /* ----- groups: the new pieces that the layer shows ----- */
  function groups() { const s = Object.keys(M).filter(k => M[k].visible).join(); if (s === sig) return G; sig = s; G = [];
    for (const n of L) { const r = recOf(n.it); if (!r || !M[r.k].visible) continue; const b = r.bb, long = Math.max(b[3] - b[0], b[5] - b[2]) > SPAN; let g = long ? null : G.find(g => !g.long && Math.hypot(g.c[0] - r.c[0], g.c[2] - r.c[2]) < NEAR);
      if (!g) G.push(g = { long, c: r.c, n: [], R: [], b: b.slice(), t: 0 }); g.n.push(n); g.R.push(r); for (let i = 0; i < 3; i++) { g.b[i] = Math.min(g.b[i], b[i]); g.b[i + 3] = Math.max(g.b[i + 3], b[i + 3]); } }
    for (const g of G) { const m = [(g.b[0] + g.b[3]) / 2, (g.b[2] + g.b[5]) / 2], d = p => Math.hypot(p[0] - m[0], p[2] - m[1]);
      if (g.long) { g.P = along(g.R[0]); const p = g.P.reduce((a, q) => d(q) < d(a) ? q : a); g.p = p; }   // the middle of a fence or a road is not on it: the marker stands on its nearest point
      else { g.P = g.R.flatMap(r => [r.c, [r.c[0], r.bb[1], r.c[2]]]); const r = g.R.reduce((a, q) => d(q.c) < d(a.c) ? q : a); g.p = [r.c[0], r.bb[4], r.c[2]]; }
      g.s = Math.min(SPAN, Math.max(...[0, 1, 2].map(i => g.b[i + 3] - g.b[i]))); }
    return G; }
  // points along a long piece, one every 15 m
  function along(r) { const s = r.sk, P = []; for (let i = 0; i < s.length && P.length < 400; i += 6) { const n = Math.ceil(Math.hypot(s[i + 3] - s[i], s[i + 5] - s[i + 2]) / 15) || 1; for (let j = 0; j < n; j++) { const f = (j + 0.5) / n; P.push([0, 1, 2].map(k => s[i + k] + (s[i + k + 3] - s[i + k]) * f)); } } return P.length ? P : [r.c]; }

  /* ----- drawing, after every picture ----- */
  function draw() { if (!L.length) { if (D.length) { D = []; o.g.innerHTML = ''; } return; }
    const [vw, vh] = o.view(), k = vh / (2 * Math.tan(camera.fov * Math.PI / 360)), C = camera.position, now = performance.now(), out = [], done = [], show = !o.hidden() && !o.wk.on; let wait = false;
    for (const g of groups()) {
      // zoomed in: one of its points is in the picture, and near enough
      const far = k * close(g.s) / Math.min(vw, vh), b = g.b, off = Math.hypot(Math.max(b[0] - C.x, 0, C.x - b[3]), Math.max(b[1] - C.y, 0, C.y - b[4]), Math.max(b[2] - C.z, 0, C.z - b[5]));
      if (off < far && g.P.some(p => { if (Math.hypot(p[0] - C.x, p[1] - C.y, p[2] - C.z) > far) return false; const q = proj(p[0], p[1], p[2]); return q && q[0] > vw * 0.04 && q[0] < vw * 0.96 && q[1] > vh * 0.04 && q[1] < vh * 0.96; })) {
        if (!g.t) g.t = now; if (g.n.some(n => n.was)) { if (now - g.t >= STAY) done.push(g); else wait = true; } continue; }   // a marker that was never seen (the app opened right beside the new piece) stays for later
      g.t = 0; if (!show) continue; const q = proj(g.p[0], g.p[1], g.p[2]); if (q && q[0] > 0 && q[0] < vw && q[1] > 0 && q[1] < vh + 20) out.push([g, q]); }
    out.sort((a, b) => b[0].n.length - a[0].n.length); D = [];
    for (const [g, q] of out) { for (const n of g.n) n.was = true; const d = D.find(d => Math.abs(d.x - q[0]) < 80 && Math.abs(d.y - q[1]) < 44); if (d) { d.n += g.n.length; d.G.push(g); } else D.push({ x: q[0], y: q[1], n: g.n.length, G: [g] }); }
    D.sort((a, b) => a.y - b.y); let s = ''; for (const d of D) { const t = d.n > 1 ? d.n + ' NEW' : 'NEW', w = d.w = 15 + t.length * 7, x = d.x, y = d.y;
      s += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><path d="M0 0V-14"/><circle r="3"/><rect x="${-w / 2}" y="-31" width="${w}" height="18" rx="9"/><text y="-21.7">${t}</text></g>`; }
    o.g.innerHTML = s;
    if (done.length) { const T = new Set(done.flatMap(g => g.n)); for (let i = L.length - 1; i >= 0; i--) if (T.has(L[i])) { fresh.delete(L[i].h); L.splice(i, 1); } sig = ''; put({ fresh }).catch(e => console.warn('new markers', e)); }
    if (wait) { clearTimeout(draw.t); draw.t = setTimeout(o.inval, STAY + 50); } }

  /* ----- a tap on a marker zooms in on its pieces ----- */
  const at = (x, y) => D.find(d => Math.abs(x - d.x) < d.w / 2 + 6 && y > d.y - 38 && y < d.y + 6);
  const box = d => { const B = [1e9, 1e9, -1e9, -1e9]; for (const g of d.G) { const b = g.long ? [g.p[0] - SPAN / 2, 0, g.p[2] - SPAN / 2, g.p[0] + SPAN / 2, 0, g.p[2] + SPAN / 2] : g.b; B[0] = Math.min(B[0], b[0]); B[1] = Math.min(B[1], b[2]); B[2] = Math.max(B[2], b[3]); B[3] = Math.max(B[3], b[5]); }
    const x = (B[0] + B[2]) / 2, z = (B[1] + B[3]) / 2, w = Math.max(20, B[2] - B[0]) / 2, h = Math.max(20, B[3] - B[1]) / 2; return { e0: x - w + o.E0, e1: x + w + o.E0, n0: -(z + h) + o.N0, n1: -(z - h) + o.N0 }; };
  return { add, draw, at, box, get list() { return L; }, get groups() { return G; }, get drawn() { return D; } };
}
