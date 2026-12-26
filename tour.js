/* The tutorial (Ammar 26 Dec: "add a button that activate a tutorial explaining to new users how to use the app main features").
   Short steps over the real app: the part that a step is about stays bright, the rest is dimmed, and a card says what it does. Next, Back, the arrow keys, or a press on the bright part go on; ×, Esc or the phone's back button end it.
   - Everybody reads only what they have: a viewer nothing about reporting, only the admin about Design and Settings, and about To do whoever the list is shared with. Computer and phone have their own controls. A step whose button this person or device does not have is left out.
   - Nothing can be pressed or changed under the tutorial. It opens page tabs, the layer list and the card of one item to show them, and afterwards puts back the page tab and the selected item. The view, layer and look are not touched.
   A new main feature gets a step in steps(): t title, h text (or what makes it, once the step is open), at the parts to show, tab the page tab it stands on, on / off what it opens and closes. */
const CSS = `
#tour{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:none;overflow:hidden;color:var(--ink)}#tour::backdrop{background:none}
#tour .th{position:absolute;border-radius:12px;border:2px solid #ffc21a;box-shadow:0 0 0 200vmax rgba(4,9,24,.66);cursor:pointer;transition:left .25s,top .25s,width .25s,height .25s}
#tour .th.pg{box-shadow:0 0 0 200vmax rgba(4,9,24,.46)}#tour .th.no{border-color:transparent;cursor:default;box-shadow:0 0 0 200vmax rgba(4,9,24,.4)}
#tour .tc{position:absolute;box-sizing:border-box;width:min(350px,calc(100vw - 16px));max-height:calc(100% - 16px);overflow:auto;padding:13px 15px 12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);box-shadow:0 14px 44px rgba(0,0,0,.5);font-size:14.5px;line-height:1.42}
#tour .tt{display:flex;align-items:flex-start;gap:10px}#tour h3{flex:1;margin:0;font:700 17px/1.3 "Red Hat Display",sans-serif}
#tour p{margin:6px 0 0}#tour ul{list-style:none;margin:8px 0 0;padding:0;display:grid;grid-template-columns:auto 1fr;gap:7px 10px;align-items:center}#tour li{display:contents}#tour li>span:first-child{min-width:24px;display:flex;justify-content:center;gap:3px}
#tour li svg{width:21px;height:21px;fill:none;stroke:var(--ink);stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
#tour kbd{min-width:19px;padding:1px 5px;border:1px solid var(--line);border-bottom-width:2px;border-radius:5px;background:var(--bg);font:600 12px/1.5 "Red Hat Text",sans-serif;text-align:center}
#tour .ramp{flex:none;width:84px;height:8px;border-radius:4px}#tour .gr{width:84px;height:8px;border-radius:4px;background:#8a93a5}#tour .ws{color:#e5484d;font-size:17px;line-height:1}#tour .nw{padding:1px 6px;border-radius:8px;background:#7c3aed;color:#fff;font-size:10.5px;font-weight:700}
#tour .lg0,#tour .lg1,#tour .lg2{display:inline-flex}#tour li .mk svg{width:19px;height:19px;stroke:none}
#tour .tf{display:flex;align-items:center;gap:8px;margin-top:12px}#tour .tf small{flex:1;color:var(--mute);font-size:12.5px}
#tour button{height:36px;padding:0 14px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);font:inherit;font-size:14px;font-weight:600;cursor:pointer}#tour button.nx{background:#2563eb;border-color:#2563eb;color:#fff}#tour button.x{flex:none;width:30px;height:30px;margin:-4px -6px 0 0;padding:0;border:0;font-size:21px;line-height:1;color:var(--mute)}#tour button:focus-visible{outline:2px solid #ffc21a;outline-offset:2px}#tour button[hidden]{display:none}
@media(max-width:600px),(max-height:480px){#tour .tc{padding:10px 12px;font-size:14px}#tour ul{row-gap:5px;margin-top:6px}#tour .tf{margin-top:9px}}
@media(prefers-reduced-motion:reduce){#tour .th{transition:none}}`;

export function create(A) {   // A: what index.html hands over (tourOpen)
  const $ = i => document.getElementById(i), body = document.body, tabB = t => document.querySelector('.tabs button[data-tab="' + t + '"]');
  const shown = e => !!e && (e.checkVisibility ? e.checkVisibility() : !!e.offsetWidth) && e.getBoundingClientRect().width > 0;
  const svg = e => { const s = e && e.querySelector('svg'); return s ? s.outerHTML.replace(/ (width|height)="\d+"/g, '') : ''; };   // the picture on a button, so the text shows the same one
  const li = (a, b) => `<li><span>${a}</span><span>${b}</span></li>`, ul = (...r) => '<ul>' + r.filter(Boolean).join('') + '</ul>', K = (...k) => k.map(x => `<kbd>${x}</kbd>`).join('');
  const I = d => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>', G = {
    move: I('<path d="M12 3v18M3 12h18M9.500 5.500L12 3l2.500 2.500M9.500 18.500L12 21l2.500-2.500M5.500 9.500L3 12l2.500 2.500M18.500 9.500L21 12l-2.500 2.500"/>'), zoom: I('<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21M8 10.500h5M10.500 8v5"/>'),
    turn: I('<path d="M20 12a8 8 0 1 1-2.600-5.900M20.500 3v4h-4"/>'), press: I('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8" stroke-dasharray="3 3"/>'), stick: I('<circle cx="12" cy="12" r="9"/><circle cx="14" cy="10" r="3.500"/>'), door: I('<path d="M6 21V3h12v18M3 21h18M14.500 12v.1"/>') };
  let dlg = null, S = [], at = 0, timer = 0, back = null, over = true;

  function steps() {
    const touch = matchMedia('(pointer:coarse)').matches, press = touch ? 'Tap' : 'Click', tap = press.toLowerCase(), flat = body.classList.contains('no3d'), V = flat ? 'map' : '3d', edit = A.role !== 'viewer', boss = A.role === 'admin';
    const [no, on, ok] = [...new DOMParser().parseFromString(A.LEG, 'text/html').body.children].map(e => '<span class="mk">' + e.querySelector('svg').outerHTML + '</span>');
    const has = i => !$(i).hidden, it = sample(), card = () => { if (it) { if (A.sel !== it) A.select(it, false, false); if (!$('pop').classList.contains('on')) { const r = $('mapwrap').getBoundingClientRect(); A.showPop(it, r.left + Math.max(0, r.width / 2 - 330), r.top + 90); } } };
    const list = v => { $('lpan').hidden = !v; $('ltop').classList.toggle('op', v); };
    return [
      { tab: V, t: flat ? 'The site map' : 'The whole site in 3D', h: '<p>This is the main view. Move around it like this:</p>' + (touch
        ? ul(li(G.move, '<b>One finger</b> moves the view'), li(G.zoom, '<b>Pinch</b> to zoom in and out'), !flat && li(G.turn, '<b>Two fingers</b> turn and tilt it'), li(G.press, '<b>Tap</b> an item to open its card'))
        : ul(li(G.move, '<b>Drag</b> to move the view'), li(G.zoom, '<b>Mouse wheel</b> to zoom in and out'), !flat && li(G.turn, '<b>Drag with the right button</b> to turn and tilt'), li(G.press, '<b>Click</b> an item to open its card'))) },
      { tab: V, at: () => [$('lbt'), $('lpan')], on: () => list(true), off: () => list(false), t: 'Choose what is shown', h: `<p>This button names the layer in view. ${press} it to see one kind of work only, such as Underground or Structural, or All layers together.</p>` },
      { tab: V, at: () => [$('g3lk')], t: 'Progress or real materials', h: '<p>This button switches the look. In the progress look the colours show how far the work is:</p>' + ul(li('<span class="ramp"></span>', 'Red: no work. Blue: complete'), li('<span class="gr"></span>', 'Grey: on hold, or for information only')) },
      it && { tab: V, at: () => [$('pop')], on: card, off: A.hidePop, pop: 1, t: 'Every item has a card', h: () => `<p>${press} an item to see what it is for, its size and its progress. The small buttons open:</p>` + ul(
        has('pdw') && li(svg($('pdw')), 'Drawings, standards, material approvals and method statements'), has('pinf') && li(svg($('pinf')), 'All sizes, levels and details'),
        edit && has('phb') && li(svg($('phb')), 'Take a photo. It goes into the daily report'), edit && has('phg') && li(svg($('phg')), 'Choose photos from this device')) },
      it && (edit
        ? { tab: V, at: () => [$('pf')], on: card, off: A.hidePop, pop: 1, t: 'Report the progress', h: '<p>Each stage of the work has three marks:</p>' + ul(li(no, 'No work'), li(on, 'Ongoing. It goes back to No work when the day ends'), li(ok, 'Complete. The stages before it are completed too')) }
        : { tab: V, at: () => [$('pf')], on: card, off: A.hidePop, pop: 1, t: 'The stages of the work', h: '<p>Each stage shows how far it is:</p>' + ul(li(no, 'No work'), li(on, 'Ongoing'), li(ok, 'Complete')) }),
      edit && { tab: V, at: () => [$('lso')], t: 'Update many items at once', h: `<p>${press} this button and drag a box around the items. Then choose a stage and mark it for all of them together.</p>` },
      { tab: V, at: () => [$('g3w')], t: 'Walk through the site', h: '<p>Walk around at eye level, also inside the buildings.</p>' + (touch
        ? ul(li(G.stick, '<b>Stick</b> at the bottom left to walk'), li(G.turn, '<b>Drag</b> anywhere else to look around'), li(G.door, 'A button appears in front of a <b>door</b>'), li(svg($('g3w')), 'Tap this button again to leave'))
        : ul(li(K('W', 'A', 'S', 'D'), 'Walk'), li(K('Shift'), 'Hold it to go faster'), li(G.turn, '<b>Drag</b> to look around'), li(K('F'), 'Open or close a door'), li(K('Esc'), 'Leave'))) },
      { tab: V, at: () => [$('gps'), $('g3ar'), $('g3sun'), $('g3x')], t: 'More buttons', h: ul(li(svg($('gps')), 'Shows where you are on the site'), shown2('g3ar') && li(svg($('g3ar')), 'Shows the underground items over the camera picture'), shown2('g3sun') && li(svg($('g3sun')), 'Changes the sun: the time now, night, or normal'),
        !flat && li(I(($('g3x').querySelector('.tt') || {}).outerHTML || ''), 'Hides the warnings, then all text'), li('<span class="ws">▲</span>', 'Red sign: the drawings disagree or clash here'), !flat && li('<span class="nw">NEW</span>', 'Added to the model lately. It goes when you zoom in')) },
      { tab: 'qual', at: () => [tabB('qual')], t: 'Quality', h: `<p>Inspection and test plans (ITP) and material approvals (MAR). ${press} a document number to open the document.</p>` },
      { tab: 'sum', at: () => [tabB('sum')], t: 'Summary', h: `<p>The overall progress, by area of work and by unit. ${press} a line to see more of it.</p>` },
      { tab: 'rep', at: () => [tabB('rep')], t: 'Report', h: `<p><b>Daily report</b> shows the work and the photos of a day. It can be saved as a PDF or sent by WhatsApp.</p><p><b>Progress</b> is a sheet of all items with their stages. ${press} the name of an item there to see it on the ${flat ? 'map' : '3D view'}.</p>` },
      boss ? { tab: 'rep', at: () => [tabB('design'), tabB('todo'), tabB('hist')], t: 'Tabs for the admin', h: ul(li(svg(tabB('design')), '<b>Design</b>: points to raise with the designer. Only you see it'), li(svg(tabB('todo')), '<b>To do</b>: issues to follow up. The flag on an item\'s card adds one. Settings has the people who see the list'), li(svg(tabB('hist')), '<b>Settings</b>: users, visits and backups. Only you see it')) }
        : A.tdCan() && tabB('todo') && { tab: 'rep', at: () => [tabB('todo')], t: 'To do', h: '<p>Issues to follow up. The list is shared with you.' + (edit ? ' The flag on an item\'s card adds an issue about that item.' : '') + '</p>' },
      { tab: 'rep', at: () => [document.querySelector('.acts .rfb'), $('thm'), $('who')], t: 'Updates and offline use', h: ul(li(svg(document.querySelector('.acts .rfb')), `Turns green when a new version is ready. ${press} it to update`), li(svg($('thm')), 'Light or dark colours'), li(svg($('who')), 'Your account. "Download all documents" there keeps every drawing on this device')) + `<p>The app also works without internet. ${edit ? 'What you enter is sent when the connection is back.' : ''}</p>` },
      { tab: V, at: () => [...document.querySelectorAll('.tub')], t: 'That is all', h: `<p>${press} this button whenever you want to see the tutorial again.</p>` }].filter(Boolean); }
  const shown2 = i => shown($(i)) || !$(i)?.hidden && !!$(i) && !body.classList.contains('v3d');   // looked at from another page tab: the button is there when it is not marked hidden

  /* the item that stands for all of them: one of the layer in view, with a drawing and without remarks */
  function sample() { let b = null, bv = 0; for (const it of A.items) { if (!it.dr || it.hold || it.ifr || !(it.g || []).length || !A.inTab(it)) continue; const v = 1 + (it.note ? 0 : 4) + (it.ty === 'FND' ? 3 : 0) + (it.gm ? 1 : 0) + (it.bn ? 1 : 0); if (v > bv) { bv = v; b = it; } } return b; }

  const live = s => !s.at || s.at().some(shown);
  function go(n, dir) {   // to step n; a step without its button on the screen is passed over in the same direction
    const was = S[at]; if (was && was.off) was.off(); for (; n >= 0 && n < S.length; n += dir) { const s = S[n], b = tabB(s.tab); if (b && !b.classList.contains('on')) b.click(); if (s.on) s.on(); if (live(s)) break; if (s.off) s.off(); }
    if (n >= S.length) return end(); if (n < 0) return go(0, 1); at = n; const s = S[n];
    dlg.querySelector('h3').textContent = s.t; dlg.querySelector('.tb').innerHTML = typeof s.h === 'function' ? s.h() : s.h; dlg.querySelector('.tf small').textContent = (n + 1) + ' of ' + S.length; dlg.querySelector('.bk').hidden = !n; const x = dlg.querySelector('.nx'); x.textContent = n === S.length - 1 ? 'Done' : 'Next'; dlg.querySelector('.tc').scrollTop = 0; place(); x.focus({ preventScroll: true }); }

  /* the bright part and the card beside it: right, left, below or above, where there is most room, never over the part while there is any */
  let last = '';
  function place() { if (over) return; const s = S[at], W = innerWidth, H = innerHeight, c = dlg.querySelector('.tc'), h = dlg.querySelector('.th'); let cw = c.offsetWidth, ch = c.offsetHeight, q = null;
    if (s.pop && !$('pop').classList.contains('on')) return end();   // the phone's back button has closed the item's card
    if (s.at) for (const e of s.at()) if (shown(e)) { let r = e.getBoundingClientRect(); const o = e.id !== 'pop' && e.closest('#pop'); if (o) { const p = o.getBoundingClientRect(); r = { left: r.left, right: r.right, top: Math.max(r.top, p.top), bottom: Math.min(r.bottom, p.bottom) }; } q = q ? [Math.min(q[0], r.left), Math.min(q[1], r.top), Math.max(q[2], r.right), Math.max(q[3], r.bottom)] : [r.left, r.top, r.right, r.bottom]; }
    const key = [q, W, H, cw, ch, at].join(); if (key === last) return; c.style.width = ''; cw = c.offsetWidth; ch = c.offsetHeight; const cl = (v, a, b) => Math.max(a, Math.min(b, v)), set = (e, o) => { for (const k in o) e.style[k] = Math.round(o[k]) + 'px'; }; const q0 = q && q.join(); h.classList.toggle('no', !q); h.classList.toggle('pg', s.tab !== S[0].tab);   // on the other pages the dimming is lighter, so the page behind can be read
    if (!q) { set(h, { left: W / 2, top: H / 2, width: 0, height: 0 }); set(c, { left: (W - cw) / 2, top: W <= 600 ? H - ch - 60 : (H - ch) / 2 }); last = [q0, W, H, cw, ch, at].join(); return; }
    const m = 5, g = 12; q = [Math.max(2, q[0] - m), Math.max(2, q[1] - m), Math.min(W - 2, q[2] + m), Math.min(H - 2, q[3] + m)]; set(h, { left: q[0], top: q[1], width: q[2] - q[0], height: q[3] - q[1] });
    { const r = Math.max(W - q[2], q[0]) - g - 16; if (H < 500 && r >= 250 && r < cw) { c.style.width = r + 'px'; cw = r; ch = c.offsetHeight; } }   // a phone held sideways: a slightly narrower card fits beside the part
    const mx = cl((q[0] + q[2] - cw) / 2, 8, W - cw - 8), my = cl(q[1], 8, H - ch - 8), P = [[W - q[2] - g - cw - 8, q[2] + g, my], [q[0] - g - cw - 8, q[0] - g - cw, my], [H - q[3] - g - ch - 8, mx, q[3] + g], [q[1] - g - ch - 8, mx, q[1] - g - ch]];
    let b = q[3] < 70 && P[2][0] >= 0 ? P[2] : null; if (!b) for (const p of P) if (p[0] >= 0 && (!b || p[0] > b[0])) b = p;   // a part of the title bar has it below
    if (!b) { const v = [q[0] + W - q[2], q[1] > H - q[3]]; b = [0, q[0] > W - q[2] ? 8 : W - cw - 8, v[1] ? 8 : H - ch - 8]; }   // no room anywhere: in the corner that covers least of it
    set(c, { left: b[1], top: b[2] }); last = [q0, W, H, cw, ch, at].join(); }

  function make() { const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); dlg = document.createElement('dialog'); dlg.id = 'tour'; dlg.setAttribute('aria-labelledby', 'tourh');
    dlg.innerHTML = '<div class="th"></div><div class="tc"><div class="tt"><h3 id="tourh"></h3><button type="button" class="x" aria-label="Close the tutorial" title="Close the tutorial">×</button></div><div class="tb" aria-live="polite"></div><div class="tf"><small></small><button type="button" class="bk">Back</button><button type="button" class="nx">Next</button></div></div>'; body.append(dlg);
    dlg.addEventListener('click', e => { const t = e.target; if (t.closest('.x')) end(); else if (t.closest('.bk')) go(at - 1, -1); else if (t.closest('.nx') || t.closest('.th:not(.no)')) go(at + 1, 1); });
    dlg.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); end(); } else if (e.key === 'ArrowRight') go(at + 1, 1); else if (e.key === 'ArrowLeft') go(at - 1, -1); });
    dlg.addEventListener('close', end); }
  /* a press in the tutorial is no press beside the open card or list of the app, which would close them */
  const quiet = e => { if (dlg.contains(e.target)) e.stopPropagation(); };

  function open() { if (!over) return; if (!dlg) make(); over = false; if (A.g3 && A.g3.walking) A.g3.walk(false); if (A.lassoOn) A.setLasso(false); A.lyrOpen(false); A.hideBPop(); A.hidePop();
    back = { tab: document.querySelector('.tabs button.on')?.dataset.tab, sel: A.sel }; const V = tabB(body.classList.contains('no3d') ? 'map' : '3d'); if (!V.classList.contains('on')) V.click();
    S = steps(); S = S.filter(s => s.tab !== S[0].tab || !s.at || s.on || live(s)); at = 0; last = ''; addEventListener('pointerdown', quiet, true); addEventListener('resize', place); timer = setInterval(place, 200); dlg.showModal(); A.backOpen('tour', end); go(0, 1); }
  function end() { if (over) return; over = true; clearInterval(timer); removeEventListener('pointerdown', quiet, true); removeEventListener('resize', place); const s = S[at]; if (s && s.off) s.off(); A.hidePop(); if (dlg.open) dlg.close(); A.backDone('tour');
    if (A.sel !== back.sel) A.select(back.sel || null, false, false); const b = back.tab && tabB(back.tab); if (b && !b.classList.contains('on')) b.click(); }
  return { open, end, get on() { return !over; }, get at() { return at; }, get n() { return S.length; } };
}
