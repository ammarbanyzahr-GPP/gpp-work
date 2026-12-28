/* GPP Work without internet, the page's side (Ammar, 24 Dec: "can we have these things installed with the app, so they can be opened even offline?").
   1. The program itself (page, scripts, 3D model, plan) is kept on the device by the worker sw.js, which also has the off switch. This file starts that worker and talks to it.
   2. The sign-in, the saved records and everything entered are kept in the browser's database gpp-keep, so the app opens and can be used without internet and sends what was entered later.
      Only for the person who is signed in on this device: signing out, or an account that was removed, deletes it. The project key is stored in a form that cannot be read out, and records, waiting entries and photos are encrypted
      with a key of this device that is deleted with them.
   3. Drawings, MARs and the other documents: every one that was opened stays on the device, and "Download all documents" (panel behind the person icon) fetches all of them. They stay encrypted as they are in the storage;
      without a sign-in with access nobody can open them.
   Rule for new code that saves something: go through db (mkDb in index.html). The collections in QUEUED there wait on the device when there is no internet. */
(function(){
  const SW=navigator.serviceWorker,ls=k=>{try{return localStorage.getItem(k);}catch(_){return null;}};
  /* a copy of the site on a computer of ours (tests) uses the worker only when it is asked to: localStorage gpp-sw = 1 */
  const can=!!SW&&!!window.caches&&(/\.github\.io$/.test(location.hostname)||ls('gpp-sw')==='1');
  let off=false;

  /* ---- 0. is there internet? The browser's own word (navigator.onLine) is only a first guess: an Android app can be told "no network" while there is one (power saving), and a phone can have a network that carries nothing.
     What counts is whether a server answers. Every request to one of our servers reports here (seen); after one that failed, and when the browser reports a change, the site and the storages are asked for something tiny (ask). A slow line that still
     answers is not "offline" (Ammar, 25 Dec: "The app say that it is offline, even though I do have Internet connection").
     When the line is back after such an answer, everything that waits for the browser's event 'online' is told by the same event ---- */
  const net0=window.GPPNet={up:null,/* true, false, null = not known yet */
    hosts:[],/* other servers of ours, next to the site itself (index.html) */
    get on(){return net0.up===null?navigator.onLine!==false:net0.up;},
    seen(ok){if(ok){okAt=Date.now();set(true);}else net0.ask();},
    ask(){return asking||(asking=(async()=>{const t0=Date.now(),ac=new AbortController(),t=setTimeout(()=>ac.abort(),20000);
      try{await Promise.any(['config.js',...net0.hosts].map((u,i)=>fetch(u,{method:i?'GET':'HEAD',mode:i?'no-cors':'same-origin',cache:'no-store',signal:ac.signal})));set(true);}catch(_){if(okAt<t0)set(false);}finally{clearTimeout(t);ac.abort();asking=null;}return net0.up;})());},
    onChange(f){nCbs.push(f);}};
  let asking=null,askT=0,okAt=0,told=false;const nCbs=[];
  function set(v){const was=net0.up;net0.up=v;clearTimeout(askT);if(!v)askT=setTimeout(()=>{if(!document.hidden)net0.ask();},10000);if(was===v)return;for(const f of nCbs)try{f();}catch(err){console.warn(err);}
    if(v&&was===false&&!told)dispatchEvent(new Event('online'));}
  addEventListener('offline',()=>net0.ask());addEventListener('online',e=>{if(e.isTrusted){told=true;/* the browser has told everybody already */net0.ask().finally(()=>{told=false;});}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(net0.up===false||navigator.onLine===false))net0.ask();});
  if(navigator.onLine===false)net0.ask();

  /* one question to the worker; onP(n, all) reports a download. No sign of life for a while = 'no answer' */
  const ask=(msg,onP)=>new Promise((ok,no)=>{const w=SW.controller;if(!w)return no(new Error('no answer'));const ch=new MessageChannel();let t=0;
    const wait=ms=>{clearTimeout(t);t=setTimeout(()=>{ch.port1.close();no(new Error('no answer'));},ms);};wait(20000);
    ch.port1.onmessage=e=>{const m=e.data||{};if(m.done||m.err||m.off){clearTimeout(t);ch.port1.close();if(m.off)off=true;m.done?ok(m):no(new Error(m.err||'off'));}else{wait(90000);if(onP)onP(m.n,m.all);}};w.postMessage(msg,[ch.port2]);});

  /* ---- the browser's database: me = who is signed in and the keys, snap = the records as last seen, out = entries that wait, pic = photos that wait ---- */
  let dbp=null;
  const idb=()=>dbp||(dbp=new Promise((ok,no)=>{const q=indexedDB.open('gpp-keep',1);q.onupgradeneeded=()=>{for(const n of['me','snap','out','pic'])q.result.createObjectStore(n);};
    q.onsuccess=()=>{const d=q.result;d.onversionchange=()=>{d.close();dbp=null;};d.onclose=()=>{dbp=null;};ok(d);};q.onerror=()=>no(q.error);}).catch(err=>{dbp=null;throw err;}));
  /* f gets the transaction and may return one request, whose result is the answer. What waits is written through to the disk (strict), so a phone that is switched off loses nothing */
  const tx=async(names,mode,f)=>{const d=await idb();return new Promise((ok,no)=>{const t=d.transaction(names,mode,mode==='readwrite'?{durability:'strict'}:{});let r;t.oncomplete=()=>ok(r&&r.result);t.onerror=t.onabort=()=>no(t.error||new Error('not stored'));r=f(t);});};
  const rd=(n,k)=>tx([n],'readonly',t=>t.objectStore(n).get(k)),wr=(n,k,v)=>tx([n],'readwrite',t=>{t.objectStore(n).put(v,k);}),all=async(n,r)=>tx([n],'readonly',t=>t.objectStore(n).getAll(r));
  const span=u=>IDBKeyRange.bound(u+'|',u+'|\uffff');
  let me=null,lk=null;/* who is signed in, and the key of this device for his records */
  const seal=async(b)=>{const iv=crypto.getRandomValues(new Uint8Array(12));return{iv,d:await crypto.subtle.encrypt({name:'AES-GCM',iv},lk,b)};},unseal=async e=>new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:e.iv},lk,e.d));
  const zip=async(b,back)=>new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(back?new DecompressionStream('gzip'):new CompressionStream('gzip'))).arrayBuffer());
  const J=o=>new TextEncoder().encode(JSON.stringify(o)),uJ=b=>JSON.parse(new TextDecoder().decode(b));
  const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
  const KEEP_DAYS=30;/* a sign-in that could not be checked for so long has to be done again */

  /* ---- entries that wait to be sent: path -> {n number, at, v record, b the record it was changed from, del, bad = why the server refused it, mem = could not be stored on the device}.
     A path is a record (status/…), pic:<path> a photo to upload, or unpic:<path> a photo to delete ---- */
  const Q=new Map();let chain=Promise.resolve(),T=null,live=false,cbs=[],bc=null;
  const num=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  const tellAll=()=>{for(const f of cbs)try{f();}catch(err){console.warn(err);}};
  const inLine=f=>{const p=chain.then(f);chain=p.catch(()=>{});return p;};
  const rec=async(path,e)=>({uid:me.uid,path,n:e.n,at:e.at,e:await seal(J({v:e.v,b:e.b,del:e.del,bad:e.bad}))});
  async function readQ(){const L=await all('out',span(me.uid)),seen=new Set();for(const r of L){seen.add(r.path);const h=Q.get(r.path);if(h&&(h.n===r.n||h.at>r.at))continue;try{const x=uJ(await unseal(r.e));Q.set(r.path,{n:r.n,at:r.at,...x});}catch(_){}}
    for(const[p,h]of[...Q])if(!seen.has(p)&&!h.mem&&h.stored)Q.delete(p);for(const p of seen){const h=Q.get(p);if(h)h.stored=true;}}
  async function put(path,x){const old=Q.get(path),e={n:num(),at:Date.now(),v:x.v,del:x.del?1:undefined,b:old?old.b:x.b};Q.set(path,e);tellAll();
    await inLine(async()=>{if(Q.get(path)!==e)return;try{const r=await rec(path,e);await wr('out',me.uid+'|'+path,r);e.stored=true;delete e.mem;}catch(err){e.mem=true;console.warn('not stored on the device',err);}});tellAll();kick();return!e.mem;}
  /* sent: remove the entry, unless a newer one took its place meanwhile: that one was changed from what has just been sent (now) */
  async function done(path,n,now){await inLine(async()=>{const h=Q.get(path);if(h&&h.n!==n){h.b=now;if(!h.mem)await wr('out',me.uid+'|'+path,await rec(path,h)).catch(()=>{});return;}
      Q.delete(path);await tx(['out','pic'],'readwrite',t=>{const s=t.objectStore('out'),k=me.uid+'|'+path,g=s.get(k);g.onsuccess=()=>{if(g.result&&g.result.n===n){s.delete(k);if(path.startsWith('pic:'))t.objectStore('pic').delete(k);}};}).catch(()=>{});});}
  async function refuse(path,n,why){await inLine(async()=>{const h=Q.get(path);if(!h||h.n!==n)return;h.bad=String(why||'refused').slice(0,200);if(!h.mem)await wr('out',me.uid+'|'+path,await rec(path,h)).catch(()=>{});});}
  const isNet=err=>!!err&&err.net===true;/* the sending functions mark what is only a matter of the connection */
  /* a record that shows a photo is sent after the photo itself */
  const picsOf=e=>{const v=e.v||{};return[].concat(v.a||[],v.ph||[]).map(a=>Q.get('pic:'+a)).filter(Boolean);},holds=e=>picsOf(e).length>0,isBad=e=>!!e.bad||picsOf(e).some(x=>x.bad);
  /* the status of an item and its day records belong together: they are compared with the same saved record, so they are sent in one go */
  const itemOf=p=>p.startsWith('status/')?p.slice(7):p.startsWith('day/')?p.slice(15):null;
  /* Two lanes, side by side: the records (statuses, tags, issues: a few hundred bytes each) and the photos (200 to 300 KB each). On a weak line one photo can take minutes, and until 25 Dec every status had to wait behind it */
  async function sendRecs(){
    await readQ().catch(()=>{});let max=recs.f?8:40,late=null;const skip=new Set();
    for(;;){const A=[...Q].filter(([p,e])=>!isPic(p)&&!e.bad&&!holds(e)&&!skip.has(p+e.n)).sort((a,b)=>a[1].at-b[1].at);if(!A.length)break;
      const L=A.slice(0,max),I=new Set(L.map(([p])=>itemOf(p)).filter(Boolean));for(const x of A)if(!L.includes(x)&&I.has(itemOf(x[0])))L.push(x);const N=L.map(([p,e])=>[p,e.n]);
      try{const R=await T.docs(L.map(([p,e])=>[p,{...e}]));for(const[p,n]of N)await done(p,n,R.get(p));T.sent(N.map(([p])=>[p,R.get(p)]));tellAll();}
      catch(err){if(isNet(err)&&!(err.status>=500))throw err;if(max>1){max=1;continue;}/* one refused entry does not hold up the others */
        if(isNet(err)){late=err;for(const[p,n]of N)skip.add(p+n);continue;}/* the database has trouble with this one: later */for(const[p,n]of N)await refuse(p,n,err&&err.message);tellAll();}}
    if(late)throw late;}
  async function sendPics(){
    await readQ().catch(()=>{});let late=null;const skip=new Set();
    for(;;){const x=[...Q].filter(([p,e])=>isPic(p)&&!e.bad&&!skip.has(p+e.n)).sort((a,b)=>a[1].at-b[1].at)[0];if(!x)break;const[p,e]=x,a=p.slice(p.indexOf(':')+1);
      try{if(p.startsWith('un'))await T.unpic(a);else{const b=await pic(a);if(b)await T.pic(a,b,f=>{pct=f;tellAll();},tries.get(p)||0);}await done(p,e.n);tries.delete(p);recs.kick();/* its record may go now */}
      catch(err){if(!isNet(err))await refuse(p,e.n,err&&err.message);else{tries.set(p,(tries.get(p)||0)+1);if(!await net0.ask())throw err;late=err;skip.add(p+e.n);/* there is internet, but this photo did not get through: the next one, then this one again */}}
      finally{pct=0;tellAll();}}
    if(late)throw late;}
  const isPic=p=>/^(un)?pic:/.test(p),tries=new Map();let pct=0;
  const lock=(name,f)=>navigator.locks&&navigator.locks.request?navigator.locks.request(name,{ifAvailable:true},l=>l?f():undefined):f();/* two windows of the app never send the same at the same time */
  /* f = failures in a row; a lane that fails tries again after 5, 10, 20 s, and at once when the line is back */
  const lane=(name,job,has)=>{const L={on:null,more:false,f:0,t:0,why:'',kick(){if(L.on){L.more=true;return L.on;}clearTimeout(L.t);if(!live||!T||!me||!has())return Promise.resolve();
      L.on=(async()=>{try{do{L.more=false;await lock(name,job);}while(L.more);L.f=0;L.why='';if(bc)bc.postMessage('sent');}catch(err){L.f++;L.why=String(err&&err.message||'');if(!isNet(err))console.warn('sending',err);}
        finally{L.on=null;if(has())L.t=setTimeout(L.kick,Math.min(20000,L.f?2500*2**L.f:20000));tellAll();}})();tellAll();return L.on;}};return L;};
  const recs=lane('gpp-send',sendRecs,()=>[...Q].some(([p,e])=>!isPic(p)&&!e.bad&&!holds(e))),pics=lane('gpp-pics',sendPics,()=>[...Q].some(([p,e])=>isPic(p)&&!e.bad));
  function kick(){return Promise.all([recs.kick(),pics.kick()]);}
  addEventListener('online',()=>kick());document.addEventListener('visibilitychange',()=>{if(!document.hidden)kick();});
  async function pic(a){const r=await rd('pic',me.uid+'|pic:'+a);return r?new Blob([await unseal(r)],{type:'image/jpeg'}):null;}

  const snapT={};
  /* the pictures of the design review (index.html reviewPic) go with its key */
  const noPics=()=>{try{if(window.caches)caches.delete('gpp-rev-pics').catch(()=>{});}catch(_){}};
  const keep=window.GPPKeep={
    /* ---- 1. the program ---- */
    /* is the program kept by the worker? */
    get on(){return can&&!off&&!!SW.controller;},
    /* fetches a newer version of the program, if there is one, next to the one in use: answers {t: time of the kept version, fresh} */
    update:onP=>ask({do:'update'},onP),
    state:()=>ask({do:'state'}),
    /* called once the plan is on the screen (start() in index.html): the kept version works; and on the first visit the worker starts, after the 3D view had the line for itself */
    ready(){if(!can)return;const hello=()=>ask({do:'hello',t:Date.parse(document.lastModified)||0}).catch(()=>{});if(SW.controller)hello();
      setTimeout(async()=>{try{const first=!SW.controller;
        /* first visit: only when the page has had all its data files for 6 s. The copy asks for the same files again and for all others, so on a slow line it took the line from the roads and equipment being waited for (26 Dec: at 50 KB/s everything on All layers was there after 168 s instead of 97 s) */
        const E=window.GPPEnc;if(first&&E)for(let i=0;i<600&&(E.n||performance.now()-E.t<6000);i++)await new Promise(r=>setTimeout(r,1000));
        await SW.register('sw.js',{updateViaCache:'none'});await SW.ready;for(let i=0;i<50&&!SW.controller;i++)await new Promise(r=>setTimeout(r,200));if(first&&SW.controller){await keep.update();await hello();}}catch(err){console.warn('offline copy',err);}},SW.controller?3000:8000);},

    /* ---- 2. sign-in ---- */
    ok:false,/* the browser's database works and somebody is signed in */
    get net(){return net0.on;},/* is there internet? */
    /* the person signed in on this device, if the browser still has his sign-in: {uid, email, role, key}. The app opens with it at once and checks it as soon as there is internet */
    async me(){if(!window.indexedDB||!window.crypto||!crypto.subtle)return null;let t=null;for(const k of Object.keys(localStorage))if(/^sb-.+-auth-token$/.test(k))try{t=JSON.parse(localStorage.getItem(k));}catch(_){}
      if(!t||!t.user||!t.refresh_token)return null;const m=await rd('me','me');if(!m||m.uid!==t.user.id||!m.key||Date.now()-m.at>KEEP_DAYS*864e5)return null;const l=await rd('me','lk:'+m.uid);if(!l)return null;
      me=m;lk=l;await readQ();keep.ok=true;bus();return m;},
    /* after a sign-in, and after each check of a kept one. raw = the project key as the database gave it. Answers the key for use, and whether anything differs from what was kept */
    async signIn({uid,email,role,raw}){const kh=hex(await crypto.subtle.digest('SHA-256',raw)),old=await rd('me','me').catch(()=>null),same=old&&old.uid===uid&&old.kh===kh&&old.key;
      const key=same?old.key:await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
      try{let l=await rd('me','lk:'+uid);if(!l){l=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await wr('me','lk:'+uid,l);}
        if(old&&old.uid!==uid)await tx(['snap'],'readwrite',t=>{t.objectStore('snap').clear();});/* another person: the records of the one before go */
        const m={uid,email,role,key,kh,at:Date.now()};await wr('me','me',m);const first=!me||me.uid!==uid;me=m;lk=l;if(first){Q.clear();await readQ();}keep.ok=true;bus();}catch(err){keep.ok=false;console.warn('nothing can be kept on this device',err);}
      if(role!=='admin'||old&&old.uid!==uid)await keep.adminKey(null);return{key,changed:!!old&&(old.uid!==uid||old.role!==role||old.kh!==kh)};},
    /* the key of the admin's own data file (index.html reviewData): kept like the project key, in a form that cannot be read out, and gone with the sign-in or with the role. k = keep it, null = drop it, nothing = answer the kept one */
    async adminKey(k){if(k===null)noPics();try{if(k!==undefined)return await tx(['me'],'readwrite',t=>{const o=t.objectStore('me');k?o.put({uid:me.uid,key:k},'admin'):o.delete('admin');});const r=await rd('me','admin');return r&&me&&r.uid===me.uid&&me.role==='admin'?r.key:null;}catch(_){return null;}},
    /* the sign-in has ended: records and keys go. queue = also what waits to be sent (a sign-out by hand); otherwise it waits for the same person to sign in again */
    async forget(queue){noPics();live=false;keep.ok=false;const u=me&&me.uid;me=null;try{await tx(['me','snap','out','pic'],'readwrite',t=>{t.objectStore('me').delete('me');t.objectStore('me').delete('admin');t.objectStore('snap').clear();
      if(queue&&u){t.objectStore('me').delete('lk:'+u);t.objectStore('out').delete(span(u));t.objectStore('pic').delete(span(u));}});}catch(_){}if(queue)Q.clear();if(bc)bc.postMessage('out');/* closes the drawing windows (drawing.html) */},

    /* ---- the records as last seen ---- */
    async snap(c){if(!keep.ok)return null;try{const r=await rd('snap',c);if(!r||r.uid!==me.uid)return null;return{at:r.at,m:new Map(uJ(await zip(await unseal(r.e),true)))};}catch(_){return null;}},
    keepSnap(c,m){if(!keep.ok)return;const t=snapT[c]||(snapT[c]={});t.m=m;t.at=Date.now();if(!t.t)t.t=setTimeout(()=>keep.snapNow(c),4000);},
    async snapNow(c){const t=snapT[c];if(!t||!t.t)return;clearTimeout(t.t);t.t=0;const u=me&&me.uid;if(!keep.ok||!window.CompressionStream)return;
      /* the project key row never goes into a record: the key is stored in its own, unreadable form */
      try{const e=await seal(await zip(J([...t.m].filter(([id])=>!(c==='app'&&id==='key')))));if(me&&me.uid===u)await wr('snap',c,{uid:u,at:t.at,e});}catch(err){console.warn('records not kept',err);}},

    /* ---- entries ---- */
    q:Q,put,kick,pic,
    /* a photo: kept on the device first, then uploaded */
    async addPic(a,blob){const s=await seal(await blob.arrayBuffer()),e={n:num(),at:Date.now(),v:1},p='pic:'+a;const r=await rec(p,e);await tx(['pic','out'],'readwrite',t=>{t.objectStore('pic').put(s,me.uid+'|'+p);t.objectStore('out').put(r,me.uid+'|'+p);});e.stored=true;Q.set(p,e);tellAll();kick();},
    /* a photo is deleted: also when it was never uploaded, or when nobody knows whether the upload arrived */
    async dropPic(a){const p='pic:'+a,h=Q.get(p);if(h)await done(p,h.n);await put('unpic:'+a,{v:1});},
    async pics(){const o=[];for(const p of Q.keys())if(p.startsWith('pic:'))try{const b=await pic(p.slice(4));if(b)o.push([p.slice(4),b]);}catch(_){}return o;},
    /* how the app sends (set by index.html): docs(list) -> Map path -> the record as it is saved now, pic, unpic, sent(list) */
    transport(t){T=t;},
    /* signed in and checked: sending may start */
    go(){live=true;return kick();},stop(){live=false;},
    async retryBad(){for(const[p,e]of[...Q])if(e.bad){delete e.bad;await inLine(async()=>{if(Q.get(p)===e&&!e.mem)await wr('out',me.uid+'|'+p,await rec(p,e)).catch(()=>{});});}tellAll();return kick();},
    async dropBad(){for(const[p,e]of[...Q].filter(([,e])=>isBad(e)))await done(p,e.n);tellAll();},
    onChange(f){cbs.push(f);},
    /* what a person calls an entry: a mark on an item, a photo, a tag, an issue */
    get waiting(){let n=0,bad=0;for(const[p,e]of Q)if(/^(status|photos|tags|todo|acts)\//.test(p)){n++;if(isBad(e))bad++;}const P=[...Q].filter(([p,e])=>p.startsWith('pic:')&&!e.bad);
      return{n,bad,busy:!!(recs.on||pics.on),pics:P.length,pct:pics.on?pct:0,/* photos that wait, and how much of the first one has gone, 0 to 1 */since:Math.min(...[...Q.values()].filter(e=>!e.bad).map(e=>e.at)),/* since when the oldest entry waits */fails:Math.max(recs.f,pics.f),why:recs.why||pics.why,mem:[...Q.values()].some(e=>e.mem),storing:[...Q.values()].some(e=>!e.stored&&!e.mem)};}
  };

  /* ---- 3. documents. Kept in the browser's cache gpp-docs in pieces of 4 MB, so a lost line costs one piece and not the file. The address of a piece says everything about it:
     __d/<name>?e=<etag: which version of the file>&p=<piece>&n=<number of pieces>&t=<size of the file>. A file counts when all its pieces are there ---- */
  const DC='gpp-docs',PIECE=4<<20,DK='gpp-docs-want',PH=/Android|iPhone|iPad|iPod/.test(navigator.userAgent)||/Mac/.test(navigator.platform)&&navigator.maxTouchPoints>1;
  const net=navigator.connection,cell=()=>!!net&&net.type==='cellular',nap=ms=>new Promise(r=>setTimeout(r,ms));
  let base='',D=null,dL=null,dLT=0,dAc=null,dRun='',dWhy='',dLock=null,dNow=0,dBig=false,dCbs=[],dT=0,marks=[];/* D: name -> Map etag -> {n, t, got: Set of pieces}; dL: name -> [size, etag] as the storage has it now */
  const want=v=>{try{if(v===undefined)return JSON.parse(localStorage.getItem(DK)||'null')||{};if(v)localStorage.setItem(DK,JSON.stringify(v));else localStorage.removeItem(DK);}catch(_){}return{};};/* {on: asked for everything, stop: paused by hand, cell: mobile data is fine, at: last time everything was there} */
  const dTell=now=>{if(now){clearTimeout(dT);dT=0;for(const f of dCbs)try{f();}catch(err){console.warn(err);}}else if(!dT)dT=setTimeout(()=>dTell(true),400);};
  const dUrl=(name,e,p,n,t)=>new URL('__d/'+encodeURIComponent(name)+`?e=${encodeURIComponent(e)}&p=${p}&n=${n}&t=${t}`,location.href.replace(/[?#].*$/,'')).href;
  const note=(name,e,p,n,t)=>{let m=D.get(name);if(!m)D.set(name,m=new Map());let x=m.get(e);if(!x||x.n!==n)m.set(e,x={n,t,got:new Set()});x.got.add(p);};
  let dRd=null;const dRead=()=>D?Promise.resolve():dRd||(dRd=(async()=>{const c=await caches.open(DC),K=await c.keys();D=new Map();for(const q of K){const u=new URL(q.url),g=k=>u.searchParams.get(k);note(decodeURIComponent(u.pathname.split('/').pop()),g('e'),+g('p'),+g('n'),+g('t'));}})().finally(()=>{dRd=null;}));
  const whole=x=>!!x&&x.got.size===x.n,full=(name,e)=>{const m=D&&D.get(name);return!!m&&whole(m.get(e));};
  const wipe=async(name,f)=>{const m=D.get(name);if(!m)return;const c=await caches.open(DC);for(const[e,x]of[...m])if(f(e)){m.delete(e);for(const p of x.got)await c.delete(dUrl(name,e,p,x.n,x.t));}if(!m.size)D.delete(name);};
  const tagOf=r=>(r.headers.get('etag')||'').replace(/^W\//,'').replace(/"/g,'');
  const isDwg=n=>/-dwg$/.test(n),rank=n=>isDwg(n)?4:/^mar-/.test(n)?2:/^(ms|itp)-/.test(n)?3:/^std-/.test(n)?1:0;
  const mineD=()=>[...dL].filter(([n])=>!PH||!isDwg(n));/* a phone has no program for AutoCAD files */
  const failD=(m,x)=>Object.assign(new Error(m),x);
  /* the list of the storage, at most ten minutes old */
  async function dList(fresh){if(dL&&!fresh&&Date.now()-dLT<600000)return dL;const ac=new AbortController(),t=setTimeout(()=>ac.abort(),20000);
    try{const r=await fetch(base+'/list',{cache:'no-cache',signal:ac.signal});if(!r.ok)throw failD('list '+r.status,{net:true});const L=await r.json();if(!Array.isArray(L)||!L.length)throw failD('empty list',{net:true});dL=new Map(L.map(([n,s,e])=>[n,[s,e]]));dLT=Date.now();return dL;}catch(err){throw failD(err.message,{net:true});}finally{clearTimeout(t);}}
  async function dPiece(q,sig){const{name,e,p,n,t}=q,a=p*PIECE,len=Math.min(PIECE,t-a),ac=new AbortController(),stop=()=>ac.abort();sig.addEventListener('abort',stop);let last=Date.now(),got=0;const w=setInterval(()=>{if(Date.now()-last>30000)ac.abort();},5000);/* a line that carries nothing for 30 s is given up */
    try{let r;try{r=await fetch(base+'/'+encodeURIComponent(name)+'.enc',{cache:'no-store',signal:ac.signal,headers:n>1?{Range:`bytes=${a}-${a+len-1}`}:{}});}catch(_){throw failD('no connection',{net:true});}
      if(r.status===404)throw failD('gone',{gone:true});if(!r.ok||r.status!==(n>1?206:200))throw failD('storage '+r.status,{net:true});const h=tagOf(r);if(h&&h!==e)throw failD('replaced',{old:true});
      const count=new TransformStream({transform(c,k){last=Date.now();got+=c.length;dNow+=c.length;dTell();k.enqueue(c);}});
      const u=dUrl(name,e,p,n,t),c=await caches.open(DC);
      try{await c.put(u,new Response(r.body.pipeThrough(count),{headers:{'content-type':'application/octet-stream'}}));}
      catch(err){if(/quota/i.test(err&&err.name||'')||/quota|disk|space/i.test(err&&err.message||'')&&!ac.signal.aborted)throw failD('full',{full:true});throw failD('no connection',{net:true});}
      if(got!==len){await c.delete(u);throw failD('incomplete',{net:true});}
      note(name,e,p,n,t);dNow-=got;got=0;}
    finally{dNow-=got;clearInterval(w);sig.removeEventListener('abort',stop);}}
  /* the screen of a phone that goes dark stops the app, so it stays on while a large download runs */
  async function awake(on){try{if(window.GPPNative&&GPPNative.keepOn)GPPNative.keepOn(!!on);}catch(_){}
    try{if(on&&!dLock&&navigator.wakeLock&&!document.hidden){dLock=await navigator.wakeLock.request('screen');dLock.addEventListener('release',()=>{dLock=null;});}else if(!on&&dLock){const l=dLock;dLock=null;await l.release();}}catch(_){}}
  const dState=(s,why)=>{dRun=s;dWhy=why||'';if(bc&&/done|stop|full|err/.test(s))bc.postMessage('docs');awake(s==='load'&&dBig);dTell(true);};
  const back=ms=>new Promise(r=>{const f=()=>{clearTimeout(t);removeEventListener('online',f);r();},t=setTimeout(f,ms);addEventListener('online',f);});
  async function dAll(sig){dState('list');let f=0;
    for(;;){if(sig.aborted)return;
      try{if(cell()&&!want().cell){dState('cell');while(!sig.aborted&&cell()&&!want().cell)await nap(1000);continue;}
        const L=await dList(true);f=0;await dRead();const todo=[];
        for(const[name,[t,e]]of mineD().sort((a,b)=>rank(a[0])-rank(b[0])||a[1][0]-b[1][0])){if(full(name,e))continue;const n=Math.max(1,Math.ceil(t/PIECE)),x=(D.get(name)||new Map()).get(e);for(let p=0;p<n;p++)if(!(x&&x.n===n&&x.got.has(p)))todo.push({name,e,p,n,t});}
        if(todo.length){const need=todo.reduce((a,q)=>a+Math.min(PIECE,q.t-q.p*PIECE),0);dBig=need>3e7;try{const q=await navigator.storage.estimate();if(q.quota-q.usage<need){dState('full');return;}}catch(_){}marks=[];dState('load');let bad=null,again=false;const hold=new Map();
          const work=async()=>{while(!bad&&!sig.aborted){const q=todo.shift();if(!q)return;
              if(cell()&&!want().cell){bad={cell:true};return;}
              try{await dPiece(q,sig);net0.seen(true);f=0;hold.delete(q.name);if(dRun==='net')dState('load');if(full(q.name,q.e))await wipe(q.name,e=>e!==q.e);dTell();}
              catch(err){if(sig.aborted)return;if(err.gone)continue;if(err.old){again=true;continue;}if(err.full){bad=err;return;}
                todo.unshift(q);f++;if(f>2||!await net0.ask())dState('net');await back(Math.min(60000,2000*2**Math.min(f,5)));}}};
          await Promise.all([work(),work(),work()]);if(sig.aborted)return;if(bad&&bad.full){dState('full');return;}if(bad||again)continue;}
        /* everything is there: files that the storage no longer has, or has in a newer version, go. (A list that lost half of its files is not believed) */
        if(L.size*2>D.size)for(const name of[...D.keys()])if(!L.has(name))await wipe(name,()=>true);
        const w=want();want({...w,on:1,at:Date.now()});dState('done');return;}
      catch(err){if(sig.aborted)return;if(!err.net){console.warn('documents',err);dState('err',err&&err.message);return;}f++;dState('net');await back(Math.min(60000,3000*2**Math.min(f,5)));}}}
  function dStart(){if(dAc)return;const ac=dAc=new AbortController(),run=()=>dAll(ac.signal);
    (async()=>{try{if(navigator.locks&&navigator.locks.request)await navigator.locks.request('gpp-docs',{ifAvailable:true},async l=>{if(l)return run();dState('other');});else await run();}
      catch(err){console.warn('documents',err);dState('err',err&&err.message);}finally{if(dAc===ac)dAc=null;awake(false);dTell(true);}})();}
  const docs=keep.docs={
    get can(){return!!base&&!!window.caches&&!!window.TransformStream;},
    init(o){base=String(o.base||'').replace(/\/+$/,'');},
    onChange(f){dCbs.push(f);},
    /* called when the app is open and signed in with internet, and again now and then: goes on with a download that was started, or looks for new and replaced files */
    auto(){const w=want();if(!docs.can||!w.on||w.stop||dAc)return;if(w.at&&Date.now()-w.at<1800000&&dRun!=='net'){dRun=dRun||'done';return;}dStart();},
    start(o){want({...want(),on:1,stop:0,cell:o&&o.cell||cell()?1:0});try{navigator.storage.persist().catch(()=>{});}catch(_){}if(dAc&&dRun!=='cell')return;dStart();},
    pause(){want({...want(),stop:1});if(dAc){dAc.abort();dAc=null;}dState('stop');},
    async clear(){if(dAc){dAc.abort();dAc=null;}want(null);await caches.delete(DC);D=new Map();dState('');if(bc)bc.postMessage('docs');},
    /* for the panel. n, size: what is there; all, total: what the storage has (0 = not known yet); left = seconds */
    async load(){if(!dAc)D=null;await dRead();dTell(true);try{await dList();}catch(_){}dTell(true);},
    get view(){const w=want();let n=0,size=0,all=0,total=0;const L=dL?new Map(mineD()):null;if(D)for(const[name,m]of D){if(L){const l=L.get(name);if(!l)continue;const x=m.get(l[1]);if(whole(x))n++;if(x)for(const p of x.got)size+=Math.min(x.n>1?PIECE:x.t,x.t-p*PIECE);}else for(const x of m.values())if(whole(x)){n++;size+=x.t;break;}}
      if(L){all=L.size;for(const[s]of L.values())total+=s;}size+=dNow;const t=Date.now();let left=0;
      if(dRun==='load'){marks.push([t,size]);while(marks.length>2&&t-marks[0][0]>45000)marks.shift();const[a,b]=marks[0];if(t-a>8000&&size>b)left=(total-size)/((size-b)/(t-a))/1000;}
      const run=dAc?dRun:w.on&&w.stop?'stop':dRun==='other'&&!(all&&n>=all)?'other':w.on&&w.at&&(!all||n>=all)?'done':dRun==='full'||dRun==='err'?dRun:w.on?'wait':'';
      return{can:docs.can,run,why:dWhy,n,size,all,total,left,cell:cell(),phone:PH};},
    /* ---- one document (encBytes in viewer.js) ---- */
    /* the kept copy, if there is one: {e: its version, bytes(): its content} */
    async find(name){if(!window.caches)return null;await dRead();if(!D.has(name)&&!dAc){D=null;await dRead();}/* another window may have fetched it */const m=D.get(name);if(!m)return null;const l=dL&&dL.get(name),L=[...m].filter(([,x])=>whole(x)),h=L.find(([e])=>l&&e===l[1])||L[L.length-1];if(!h)return null;const[e,x]=h;
      return{e,async bytes(){const c=await caches.open(DC),A=[];for(let p=0;p<x.n;p++){const r=await c.match(dUrl(name,e,p,x.n,x.t));if(!r){x.got.delete(p);throw new Error('not kept');}A.push(new Uint8Array(await r.arrayBuffer()));}if(A.length===1)return A[0];const b=new Uint8Array(x.t);let o=0;for(const a of A){b.set(a,o);o+=a.length;}return b;}};},
    /* the version the storage has now, or null when nobody can tell within three seconds */
    async tag(name){if(!base||!net0.on)return null;if(dL&&Date.now()-dLT<600000&&dL.has(name))return dL.get(name)[1];const ac=new AbortController(),t=setTimeout(()=>ac.abort(),3000);
      try{const r=await fetch(base+'/'+encodeURIComponent(name)+'.enc',{method:'HEAD',cache:'no-store',signal:ac.signal});return r.ok&&tagOf(r)||null;}catch(_){return null;}finally{clearTimeout(t);}},
    /* an opened document stays. r = the answer it came with */
    async keep(name,r,b){try{if(!window.caches)return;await dRead();const l=dL&&dL.get(name),h=tagOf(r),e=/^[0-9a-f]{32}(-\d+)?$/.test(h)?h:l&&l[0]===b.length?l[1]:'?'+b.length;/* only the storage's own mark says which version it is, not that of a copy on another address */if(full(name,e))return;await wipe(name,x=>x===e);await(await caches.open(DC)).put(dUrl(name,e,0,1,b.length),new Response(b));note(name,e,0,1,b.length);await wipe(name,x=>x!==e);dTell();}catch(err){console.warn('document not kept',err);}},
    async drop(name){try{await dRead();await wipe(name,()=>true);}catch(_){}}
  };
  if(net&&net.addEventListener)net.addEventListener('change',()=>dTell());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(dRun==='load'&&dBig)awake(true);if(live)docs.auto();}});setInterval(()=>{if(live)docs.auto();},1800000);

  function bus(){if(bc||!window.BroadcastChannel)return;bc=new BroadcastChannel('gpp-keep');bc.onmessage=e=>{if(e.data==='docs'){if(!dAc){D=null;dRun='';dRead().then(()=>dTell(true),()=>{});}return;}/* another window has ended its download */if(me)inLine(()=>readQ().catch(()=>{})).then(tellAll);};}
  /* the phone may stop the app at any time once it is out of sight */
  document.addEventListener('visibilitychange',()=>{if(document.hidden)for(const c in snapT)keep.snapNow(c);});
})();
