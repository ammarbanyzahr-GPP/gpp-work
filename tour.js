/* The tutorial (Ammar 26 Dec: "add a button that activate a tutorial explaining to new users how to use the app main features").
   Short steps over the real app: the part that a step is about stays bright, the rest is dimmed, and a card says what it does. Next, Back, the arrow keys, or a press on the bright part go on; ×, Esc or the phone's back button end it.
   - Everybody reads only what they have: a viewer nothing about reporting. Design, To do and Settings are not in it for anybody (Ammar 26 Dec, on the step about them: "do not show that in the tutorial"). Computer and phone have their own controls. A step whose button this person or device does not have is left out.
   - Nothing can be pressed or changed under the tutorial. It opens page tabs, the layer list and the card of one item to show them, and afterwards puts back the page tab and the selected item. The view, layer and look are not touched.
   There are two: the app's main features, steps(), for everybody, and a day's work on site from the mark to the WhatsApp report, site() (Ammar 26 Dec: "a special tutorial ... explaining to him how he record the work on site, and export the report in WhatsApp"), for the people A.site names: they choose first which one they want (menu).
   A new main feature gets a step in steps(): t title, h text (or what makes it, once the step is open), at the parts to show, tab the page tab it stands on, on / off what it opens and closes. A change to the marks, the photos or the WhatsApp report goes into site() too. */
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
#tour button{height:36px;padding:0 14px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);font:inherit;font-size:14px;font-weight:600;cursor:pointer}#tour button.nx{background:#2563eb;border-color:#2563eb;color:#fff}#tour button.x{flex:none;width:30px;height:30px;margin:-4px -6px 0 0;padding:0;border:0;font-size:21px;line-height:1;color:var(--mute)}#tour button:focus-visible{outline:2px solid #ffc21a;outline-offset:2px}#tour button[hidden],#tour.mn .tf{display:none}
#tour button.tk{display:block;width:100%;height:auto;margin-top:10px;padding:10px 13px;text-align:left;line-height:1.35}#tour .tk b{display:block;font-size:15px}#tour .tk span{color:var(--mute);font-size:13px;font-weight:500}#tour .nr{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:#2563eb;color:#fff;font-weight:700;font-size:13px}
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

  /* what both tutorials use: the words for this device, the marks, and what opens the list of layers and the card of the sample item */
  function kit() {
    const touch = matchMedia('(pointer:coarse)').matches, press = touch ? 'Tap' : 'Click', flat = body.classList.contains('no3d'), V = flat ? 'map' : '3d', edit = A.role !== 'viewer';
    const [no, on, ok] = [...new DOMParser().parseFromString(A.LEG, 'text/html').body.children].map(e => '<span class="mk">' + e.querySelector('svg').outerHTML + '</span>');
    const it = sample(), card = () => { if (it) { if (A.sel !== it) A.select(it, false, false); if (!$('pop').classList.contains('on')) { const r = $('mapwrap').getBoundingClientRect(); A.showPop(it, r.left + Math.max(0, r.width / 2 - 330), r.top + 90); } } };
    const list = v => { $('lpan').hidden = !v; $('ltop').classList.toggle('op', v); };
    return { touch, press, flat, V, edit, no, on, ok, it, card, list }; }

  function steps() {
    const { touch, press, flat, V, edit, no, on, ok, it, card, list } = kit(), has = i => !$(i).hidden;
    return [
      { tab: V, t: flat ? 'The site map' : 'The whole site in 3D', h: '<p>This is the main view. Move around it like this:</p>' + (touch
        ? ul(li(G.move, '<b>One finger</b> moves the view'), li(G.zoom, '<b>Pinch</b> to zoom in and out'), !flat && li(G.turn, '<b>Two fingers</b> turn and tilt it'), li(G.press, '<b>Tap</b> an item to open its card'))
        : ul(li(G.move, '<b>Drag</b> to move the view'), li(G.zoom, '<b>Mouse wheel</b> to zoom in and out'), !flat && li(G.turn, '<b>Drag with the right button</b> to turn and tilt'), li(G.press, '<b>Click</b> an item to open its card'))) },
      { tab: V, at: () => [$('lbt'), $('lpan')], on: () => list(true), off: () => list(false), t: 'Choose what is shown', h: `<p>This button names the layer in view. ${press} it to see one kind of work only, such as Underground or Structural, or All layers together.</p>` },
      { tab: V, at: () => [$('g3lk')], t: 'Progress or real materials', h: '<p>This button switches the look. In the progress look the colours show how far the work is:</p>' + ul(li('<span class="ramp"></span>', 'Red: no work. Blue: complete'), li('<span class="gr"></span>', 'Grey: on hold, or for information only')) },
      it && { tab: V, at: () => [$('pop')], on: card, off: A.hidePop, pop: 1, t: 'Every item has a card', h: () => `<p>${press} an item to see what it is for, its size and its progress. The small buttons open:</p>` + ul(
        has('pdw') && li(svg($('pdw')), 'Drawings, standards, material approvals and method statements'), has('pinf') && li(svg($('pinf')), 'All sizes, levels and details'),
        edit && has('phb') && li(svg($('phb')), 'Take a photo. It goes into the daily report'), edit && has('phg') && li(svg($('phg')), 'Choose photos from this device'), edit && has('pal') && li(svg($('pal')), 'Add, delete or move activities, for this item or for all of its type')) },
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
      { tab: 'rep', at: () => [document.querySelector('.acts .rfb'), $('thm'), $('who')], t: 'Updates and offline use', h: ul(li(svg(document.querySelector('.acts .rfb')), `Turns green when a new version is ready. ${press} it to update`), li(svg($('thm')), 'Light or dark colours'), li(svg($('who')), 'Your account. "Download all documents" there keeps every drawing on this device')) + `<p>The app also works without internet. ${edit ? 'What you enter is sent when the connection is back.' : ''}</p>` },
      { tab: V, at: () => [...document.querySelectorAll('.tub')], t: 'That is all', h: `<p>${press} this button whenever you want to see the tutorial again.</p>` }].filter(Boolean); }
  /* A day's work on site, in the order it is done. The report steps show the last day that has photos, so there is something to see also in the morning, and open the real WhatsApp panel; nothing is sent from here */
  function site() {
    const { touch, press, flat, V, no, on, ok, it, card, list } = kit(), num = n => `<span class="nr">${n}</span>`, cam = svg($('phb')), pic = svg($('phg')), here = touch ? 'phone' : 'device', d = A.repDay(), old = d !== A.today();
    const day = () => { if (A.repPart !== 'day') A.partOpen('rep', 'day'); if ($('rd').value !== d) setDay(d); }, wa = () => { day(); if (!$('wap')) $('rwa').click(); };
    const say = old ? `<p>Shown here as an example: ${new Date(d + 'T00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}.</p>` : '';
    return [
      { tab: V, t: 'Your day on site', h: '<p>Three things make the report of the day:</p>' + ul(li(num(1), '<b>Mark</b> the work on each item'), li(num(2), 'Add a <b>photo</b> to the same item'), li(num(3), 'Send the report by <b>WhatsApp</b> at the end of the day')) + '<p>An item without a photo of that day does not come into the WhatsApp report. Only duct banks do: each one you marked that day is listed with its number.</p>' },
      { tab: V, at: () => [$('lbt'), $('lpan')], on: () => list(true), off: () => list(false), t: 'Show the kind of work', h: `<p>${press} this button and choose the kind of work you are going to record. The items are easier to find and to press than with All layers.</p><p>Manholes, duct banks, trenches and pipes are under <b>Underground</b>. Block walls, doors and finishes are under <b>Floor plan</b>.</p>` },
      { tab: V, at: () => [$('gps')], t: 'Go to the place', h: ul(li(svg($('gps')), `${press} this button on site: the view goes to where you stand`), li(G.zoom, 'Or look for the item by its name: <b>Report</b>, then <b>Progress</b>, then the search field. ' + press + ` its name there and the ${flat ? 'map' : '3D view'} opens on it`)) },
      it && { tab: V, at: () => [document.querySelector('#pop .hd')], on: card, off: A.hidePop, pop: 1, t: 'Open the item', h: `<p>${press} the item you worked on. Its card opens. Read the name and the building at the top first, so that the work goes to the right item.</p><p>Footings, columns and walls of one area are often one item together.</p>` },
      it && { tab: V, at: () => [$('pf')], on: card, off: A.hidePop, pop: 1, t: 'Mark the work', h: () => ul(li(on, '<b>Ongoing</b>: you worked on this stage today and it is not finished'), li(ok, '<b>Complete</b>: the stage is finished. The stages before it are completed too'), li(no, '<b>No work</b>: takes a wrong mark away'), !$('pal').hidden && li(svg($('pal')), 'An activity is missing? Add it with this button')) + '<p>It is saved at once. Ongoing is cleared when the day ends, so mark it again on every day the work goes on.</p>' },
      it && { tab: V, at: () => [$('phb'), $('phg')], on: card, off: A.hidePop, pop: 1, t: 'Add the photo', h: '<p>Stay on the card of the same item:</p>' + ul(li(cam, 'Take a photo now'), li(pic, `Or choose photos that are already on this ${here}, several at once`)) + '<p>Wait until the card says that the photo is saved. It counts for the report of today. A wrong photo goes away with the × on it.</p>' },
      { tab: V, at: shown($('ofp')) ? () => [$('ofp')] : undefined, t: 'No internet on site?', h: `<p>Go on as usual. Marks and photos wait on this ${here}, and a sign on the ${flat ? 'map' : '3D view'} shows how many.</p><p>They are sent by themselves when the internet is back and the app is open.</p>` },
      { tab: 'rep', on: day, at: () => [tabB('rep')], t: 'Open the report', h: '<p>At the end of the day open <b>Report</b>, and there <b>Daily report</b>.</p>' },
      { tab: 'rep', on: day, at: () => [$('rprev'), $('rd'), $('rnext')], t: 'Check the day', h: `<p>The page lists what was recorded on this day. Where it says <b>No photo</b>, the item does not come into the WhatsApp report, unless it is a duct bank: go back to it and add one.</p>${say}` },
      { tab: 'rep', on: day, at: () => [$('rwa')], t: 'Make the WhatsApp report', h: `<p>${press} this button. The app writes the message and puts a label with the place, the date and the work on every photo.</p>` },
      { tab: 'rep', on: wa, off: waShut, wa: 1, at: () => [$('wapt')], t: 'Read the message', h: `<p>This is the text for the group: by unit and building, first what is ongoing, then what was completed.</p><p>Something is wrong or missing? Close it, correct the item, and make the report again.</p>${say}` },
      { tab: 'rep', on: wa, off: waShut, wa: 1, at: () => [$('wapa')], t: 'Send it', h: window.GPPDesk
        ? '<p>On a computer this takes two presses of the green button. The first saves the photos in a folder and copies the text, the second opens WhatsApp Web.</p><p>The steps to attach the photos and paste the text then stand here.</p>'
        : `<p>Wait for <b>Ready</b>. Then ${press.toLowerCase()} the green button${window.GPPNative ? '' : ', choose WhatsApp'}, choose the group and send.</p><p>If the text does not come with the photos, paste it in WhatsApp: it is already copied.</p>` + (window.GPPNative ? '' : '<p>More than 10 photos need the GPP Work Android app. The link is at the bottom of this window.</p>') },
      { tab: V, at: () => [...document.querySelectorAll('.tub')], t: 'That is all', h: `<p>Mark, photo, WhatsApp. ${press} this button whenever you want to see it again.</p>` }].filter(Boolean); }
  const waShut = () => { if ($('wap')) $('wapx').click(); }, setDay = d => { $('rd').value = d; $('rd').dispatchEvent(new Event('change')); };
  const shown2 = i => shown($(i)) || !$(i)?.hidden && !!$(i) && !body.classList.contains('v3d');   // looked at from another page tab: the button is there when it is not marked hidden

  /* the item that stands for all of them: one of the layer in view, with a drawing and without remarks */
  function sample() { let b = null, bv = 0; for (const it of A.items) { if (!it.dr || it.hold || it.ifr || !(it.g || []).length || !A.inTab(it)) continue; const v = 1 + (it.note ? 0 : 4) + (it.ty === 'FND' ? 3 : 0) + (it.gm ? 1 : 0) + (it.bn ? 1 : 0); if (v > bv) { bv = v; b = it; } } return b; }

  const live = s => !s.at || s.at().some(shown);
  function go(n, dir) {   // to step n; a step without its button on the screen is passed over in the same direction
    const was = S[at]; if (was && was.off && !(S[n] && S[n].off === was.off)) was.off();   // what the next step needs as well stays open
    for (; n >= 0 && n < S.length; n += dir) { const s = S[n], b = tabB(s.tab); if (b && !b.classList.contains('on')) b.click(); if (s.on) s.on(); if (live(s)) break; if (s.off) s.off(); }
    if (n >= S.length) return end(); if (n < 0) return A.site ? menu() : go(0, 1); at = n; dlg.classList.remove('mn'); const s = S[n];
    dlg.querySelector('h3').textContent = s.t; dlg.querySelector('.tb').innerHTML = typeof s.h === 'function' ? s.h() : s.h; dlg.querySelector('.tf small').textContent = (n + 1) + ' of ' + S.length; dlg.querySelector('.bk').hidden = !n && !A.site; const x = dlg.querySelector('.nx'); x.textContent = n === S.length - 1 ? 'Done' : 'Next'; dlg.querySelector('.tc').scrollTop = 0; place(); x.focus({ preventScroll: true }); }

  /* the choice between the two, for the people who have both */
  function menu() { const s = S[at]; if (s && s.off) s.off(); S = [{ tab: flatV() }]; at = 0; dlg.classList.add('mn'); const v = tabB(S[0].tab); if (!v.classList.contains('on')) v.click();
    dlg.querySelector('h3').textContent = 'Which tutorial?'; dlg.querySelector('.tb').innerHTML = '<button type="button" class="tk" data-k="site"><b>Site work and WhatsApp report</b><span>Record the work of the day and send it, step by step</span></button><button type="button" class="tk" data-k="all"><b>The whole app</b><span>All main features, one after the other</span></button>';
    last = ''; place(); dlg.querySelector('.tk').focus({ preventScroll: true }); }
  const flatV = () => body.classList.contains('no3d') ? 'map' : '3d';
  function start(k) { S = k === 'site' ? site() : steps(); S = S.filter(s => s.tab !== S[0].tab || !s.at || s.on || live(s)); at = 0; last = ''; go(0, 1); }

  /* the bright part and the card beside it: right, left, below or above, where there is most room, never over the part while there is any */
  let last = '';
  function place() { if (over) return; const s = S[at], W = innerWidth, H = innerHeight, c = dlg.querySelector('.tc'), h = dlg.querySelector('.th'); let cw = c.offsetWidth, ch = c.offsetHeight, q = null;
    if (s.pop && !$('pop').classList.contains('on') || s.wa && !$('wap')) return end();   // the phone's back button has closed the item's card or the WhatsApp panel
    if (s.wa) s.at()[0].scrollIntoView({ block: 'nearest' });   // the panel grows while the photos are prepared
    if (s.at) for (const e of s.at()) if (shown(e)) { let r = e.getBoundingClientRect(); const o = e.id !== 'pop' && e.closest('#pop,#wap>div'); if (o) { const p = o.getBoundingClientRect(); r = { left: r.left, right: r.right, top: Math.max(r.top, p.top), bottom: Math.min(r.bottom, p.bottom) }; } q = q ? [Math.min(q[0], r.left), Math.min(q[1], r.top), Math.max(q[2], r.right), Math.max(q[3], r.bottom)] : [r.left, r.top, r.right, r.bottom]; }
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
    dlg.addEventListener('click', e => { const t = e.target; if (t.closest('.x')) end(); else if (t.closest('.tk')) start(t.closest('.tk').dataset.k); else if (t.closest('.bk')) go(at - 1, -1); else if (t.closest('.nx') || t.closest('.th:not(.no)')) go(at + 1, 1); });
    dlg.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); end(); } else if (dlg.classList.contains('mn')) return; else if (e.key === 'ArrowRight') go(at + 1, 1); else if (e.key === 'ArrowLeft') go(at - 1, -1); });
    dlg.addEventListener('close', end); }
  /* a press in the tutorial is no press beside the open card or list of the app, which would close them */
  const quiet = e => { if (dlg.contains(e.target)) e.stopPropagation(); };

  function open() { if (!over) return; if (!dlg) make(); over = false; if (A.g3 && A.g3.walking) A.g3.walk(false); if (A.lassoOn) A.setLasso(false); A.lyrOpen(false); A.hideBPop(); A.hidePop();
    back = { tab: document.querySelector('.tabs button.on')?.dataset.tab, sel: A.sel, part: A.repPart, day: $('rd').value }; const V = tabB(flatV()); if (!V.classList.contains('on')) V.click();
    S = []; at = 0; addEventListener('pointerdown', quiet, true); addEventListener('resize', place); timer = setInterval(place, 200); dlg.showModal(); A.backOpen('tour', end); if (A.site) menu(); else start('all'); }
  function end() { if (over) return; over = true; clearInterval(timer); removeEventListener('pointerdown', quiet, true); removeEventListener('resize', place); const s = S[at]; if (s && s.off) s.off(); A.hidePop(); if (dlg.open) dlg.close(); A.backDone('tour');
    if (A.sel !== back.sel) A.select(back.sel || null, false, false); const b = back.tab && tabB(back.tab); if (b && !b.classList.contains('on')) b.click();
    if ($('rd').value !== back.day) setDay(back.day); if (A.repPart !== back.part) { if (back.tab === 'rep') A.partOpen('rep', back.part); else A.repPart = back.part; } }
  return { open, end, get on() { return !over; }, get at() { return at; }, get n() { return S.length; } };
}
