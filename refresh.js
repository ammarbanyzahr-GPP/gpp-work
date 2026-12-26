/* Refresh button (Ammar, 24 Dec: "add a refresh button to the desktop and phone apps to refresh the app when changes are made to it").
   The buttons (.rfb) stand in the title bar and, on a phone, in the panel of the 3D view, which has no title bar there. They turn green when a newer version of the app is live. One press fetches the new version
   past every kept copy, waits until everything entered is saved, and starts the app again in the same tab and the same 3D view. If the new version cannot be fetched or something cannot be saved, the app stays open as it is and says why.
   This is about the site, which the Android app shows too. A new Android app itself is offered by its own Update banner (native.js). */
(function(){
  const KEY='gpp-ref',PAGE=location.pathname+location.search,WAIT=ms=>new Promise(r=>setTimeout(r,ms));
  let going=false,fresh=false;

  /* ---- is a newer version live? Every publish gives all files of the site a new Last-Modified time. The version in use is as old as the older one of this page and its config.js (a browser may have taken one of them from its cache);
     the live version counts once both are served in it, so a press always brings what the mark promises. */
  const time=r=>Date.parse(r.headers.get('last-modified')||'')||0;
  const page=(m=>m?new Date(+m[3],m[1]-1,+m[2],+m[4],+m[5],+m[6]).getTime():Date.now())(/^(\d+)\/(\d+)\/(\d+) (\d+):(\d+):(\d+)$/.exec(document.lastModified));
  const mine=fetch('config.js',{cache:'force-cache'}).then(r=>Math.min(page,time(r)||page)).catch(()=>page);
  let asked=0;
  async function check(){
    if(fresh||going||document.hidden||Date.now()-asked<30000)return;asked=Date.now();
    /* where the program is kept on the device (sw.js), the newer version is fetched first, in the background: the button turns green when it is there, and the press takes no time, even if the line is gone by then */
    if(window.GPPKeep&&GPPKeep.on){try{const r=await GPPKeep.update();if(r.t>await mine+15000){fresh=true;show();}return;}catch(err){if(GPPKeep.on){asked=0;return;}}}
    try{const R=await Promise.all([PAGE,'config.js'].map(u=>fetch(u,{method:'HEAD',cache:'no-store'})));
      if(R.every(r=>r.ok)&&Math.min(...R.map(time))>await mine+15000){/* the files of one publish are up to a few seconds apart (2 s measured on 24 Dec); two publishes are at least half a minute apart */fresh=true;show();}}catch(_){asked=0;/* no connection: ask again at the next chance */}}
  setTimeout(check,15000);setInterval(check,300000);
  document.addEventListener('visibilitychange',check);addEventListener('online',check);

  /* ---- the buttons and the line of text ---- */
  function show(){const t=going?'Refreshing…':fresh?'A newer version is ready. Press to refresh':'Refresh: load the latest version of the app';
    for(const b of document.querySelectorAll('.rfb')){b.classList.toggle('new',fresh);b.classList.toggle('busy',going);b.setAttribute('aria-busy',going);b.title=t;b.setAttribute('aria-label',t);}}
  let sayT=0;
  function say(t,bad){let m=document.getElementById('rfm');clearTimeout(sayT);if(!t){if(m)m.remove();return;}
    if(!m){m=document.createElement('div');m.id='rfm';m.setAttribute('role','status');document.body.appendChild(m);}m.classList.toggle('bad',!!bad);m.textContent=t;if(bad)sayT=setTimeout(say,8000);}

  /* ---- one press ---- */
  /* GPPWork (index.html): 0 = everything is saved, 1 = a mark, photo or note is on its way, 2 = the last try to save failed (with true it is tried again at once) */
  async function saved(){const work=()=>window.GPPWork?window.GPPWork():0;if(!work())return;say('Saving first…');let bad=0;
    for(const t=Date.now();Date.now()-t<180000;){await WAIT(200);const w=work();if(!w)return;if(w===1)bad=0;else if(!bad)bad=Date.now();else if(Date.now()-bad>10000)break;}
    /* a save that can never succeed (a sign-in that has ended, for example) must not lock the button */
    if(!(window.GPPLeave=confirm('Some of your last changes could not be saved yet. Refresh anyway? They would be lost.')))throw new Error('Not refreshed. The app keeps trying to save the last changes.');}
  /* Asks the server for every program file of the app, so the browser's copies are the live ones when the page starts again (a plain reload may take files up to 10 minutes old from the cache). The plan and the equipment files (.enc) check themselves at every start. */
  async function load(){
    let past='no-cache';
    if(window.GPPKeep&&GPPKeep.on){try{const r=await GPPKeep.update((n,all)=>{if(all)say('Loading the latest version… '+Math.min(99,Math.round(n/all*100))+'%');});if(r)return;}
      catch(err){if(err.message==='offline'&&fresh)return;/* the newer version is on the device already */if(err.message!=='no answer'&&err.message!=='off')throw new Error('Not refreshed: '+(err.message==='offline'?'no connection':/^answer/.test(err.message)?'the site did not answer ('+err.message.slice(7)+')':err.message)+'. The app stays as it is.');past='reload';/* past the worker too */}}
    const ac=new AbortController(),t=setTimeout(()=>ac.abort(),120000);
    const get=async(u,must)=>{const r=await fetch(u,{cache:past,signal:ac.signal}),x=await r.text();if(must&&!r.ok)throw new Error('answer '+r.status);return x;};
    try{const v=(/dataVersion:\s*(\d+)/.exec(await get('config.js',true))||[])[1],U=new Set();
      for(const s of document.scripts)U.add(s.src);for(const e of performance.getEntriesByType('resource'))U.add(e.name);
      const L=[...U].filter(u=>u.startsWith(location.origin+'/')&&/\.m?js(\?|$)/.test(u)&&!/\/config\.js|\/vendor\/(pdfjs|jspdf)/.test(u)).map(u=>v?u.replace(/\?v=\d+$/,'?v='+v):u);
      await Promise.all([get(PAGE,true),...L.map(u=>get(u))]);
    }catch(err){throw new Error('Not refreshed: '+(err.name==='AbortError'?'the connection is too slow':/^answer/.test(err.message)?'the site did not answer ('+err.message.slice(7)+')':'no connection')+'. The app stays as it is.');}
    finally{clearTimeout(t);}}
  async function press(){if(going)return;going=true;show();
    try{say('Loading the latest version…');if(window.GPPWork)window.GPPWork(true);await load();await saved();keep();location.reload();setTimeout(()=>{going=window.GPPLeave=false;show();say();},20000);}
    catch(err){going=false;show();say(err.message,true);}}

  /* ---- after the restart: the same tab and the same 3D view (Ammar 22 Dec: the view never moves by itself) ---- */
  function keep(){try{const g=window.__g3,c=g&&(g.walking?{...g.cam,tilt:.95,dist:Math.min(300,Math.max(40,g.wk.dist0))}/* a walk ends as with its button */:g.cam),b=document.querySelector('.tabs button.on');sessionStorage.setItem(KEY,JSON.stringify({at:Date.now(),tab:b&&b.dataset.tab,cam:c&&{x:c.x,z:c.z,az:c.az,tilt:c.tilt,dist:c.dist}}));}catch(_){}}
  let back=null;try{back=JSON.parse(sessionStorage.getItem(KEY)||'null');sessionStorage.removeItem(KEY);if(back&&!(Date.now()-back.at<300000))back=null;}catch(_){}
  window.GPPRefresh={
    cam:!!(back&&back.cam&&Object.values(back.cam).every(Number.isFinite)),
    /* puts the kept view back, once; false = there is none */
    view(g){if(!this.cam||!back)return false;Object.assign(g.cam,back.cam);back=null;g.redraw();return true;},
    tab(){let t=back&&back.tab;/* pressed in a version that still had the tab Data (before it Table and Materials): its parts are in Report and Quality now */
      if(t==='list'||t==='mat'||t==='data')try{const m=t==='mat'||t==='data'&&localStorage.getItem('gpp-data')==='mat';t=m?'qual':'rep';localStorage.setItem('gpp-part-'+t,m?'mat':'prog');}catch(_){}
      const b=t&&t!=='3d'&&document.querySelector('.tabs button[data-tab="'+t+'"]');if(b&&b.dataset.tab!=='map')b.click();}};

  function start(){for(const b of document.querySelectorAll('.rfb'))b.addEventListener('click',press);show();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
