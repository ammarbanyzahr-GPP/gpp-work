/* GPP Work without internet, the page's side (Ammar, 24 Dec: "can we have these things installed with the app, so they can be opened even offline?").
   1. The program itself (page, scripts, 3D model, plan) is kept on the device by the worker sw.js, which also has the off switch. This file starts that worker and talks to it.
   2. The sign-in, the saved records and everything entered are kept in the browser's database gpp-keep, so the app opens and can be used without internet and sends what was entered later.
      Only for the person who is signed in on this device: signing out, or an account that was removed, deletes it. The project key is stored in a form that cannot be read out, and records, waiting entries and photos are encrypted
      with a key of this device that is deleted with them.
   Rule for new code that saves something: go through db (mkDb in index.html). The collections in QUEUED there wait on the device when there is no internet. */
(function(){
  const SW=navigator.serviceWorker,ls=k=>{try{return localStorage.getItem(k);}catch(_){return null;}};
  /* a copy of the site on a computer of ours (tests) uses the worker only when it is asked to: localStorage gpp-sw = 1 */
  const can=!!SW&&!!window.caches&&(/\.github\.io$/.test(location.hostname)||ls('gpp-sw')==='1');
  let off=false;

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
  const Q=new Map();let chain=Promise.resolve(),T=null,live=false,running=null,more=false,retry=0,cbs=[],bc=null;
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
  async function sendAll(){
    await readQ().catch(()=>{});
    for(const[p,e]of[...Q].filter(([p,e])=>/^(un)?pic:/.test(p)&&!e.bad).sort((a,b)=>a[1].at-b[1].at)){const a=p.slice(p.indexOf(':')+1);
      try{if(p.startsWith('un'))await T.unpic(a);else{const b=await pic(a);if(!b){await done(p,e.n);continue;}await T.pic(a,b);}await done(p,e.n);tellAll();}catch(err){if(isNet(err))throw err;await refuse(p,e.n,err&&err.message);tellAll();}}
    for(let one=false;;){const A=[...Q].filter(([p,e])=>!/^(un)?pic:/.test(p)&&!e.bad&&!holds(e)).sort((a,b)=>a[1].at-b[1].at);if(!A.length)break;
      const L=A.slice(0,one?1:40),I=new Set(L.map(([p])=>itemOf(p)).filter(Boolean));for(const x of A)if(!L.includes(x)&&I.has(itemOf(x[0])))L.push(x);const N=L.map(([p,e])=>[p,e.n]);
      try{const R=await T.docs(L.map(([p,e])=>[p,{...e}]));for(const[p,n]of N)await done(p,n,R.get(p));T.sent(N.map(([p])=>[p,R.get(p)]));tellAll();}
      catch(err){if(isNet(err))throw err;if(!one){one=true;continue;}/* one refused entry does not hold up the others */for(const[p,n]of N)await refuse(p,n,err&&err.message);tellAll();}}}
  const lock=f=>navigator.locks&&navigator.locks.request?navigator.locks.request('gpp-send',{ifAvailable:true},l=>l?f():undefined):f();/* two windows of the app never send at the same time */
  function kick(){if(!live||!T||!me)return Promise.resolve();if(running){more=true;return running;}clearTimeout(retry);
    if(![...Q.values()].some(e=>!e.bad)){keep.net=true;return Promise.resolve();}
    running=(async()=>{try{do{more=false;await lock(sendAll);}while(more);keep.net=true;if(bc)bc.postMessage('sent');}catch(err){if(!isNet(err))console.warn('sending',err);keep.net=false;}
      finally{running=null;if([...Q.values()].some(e=>!e.bad&&!holds(e)))retry=setTimeout(kick,20000);tellAll();}})();tellAll();return running;}
  addEventListener('online',()=>kick());document.addEventListener('visibilitychange',()=>{if(!document.hidden)kick();});
  async function pic(a){const r=await rd('pic',me.uid+'|pic:'+a);return r?new Blob([await unseal(r)],{type:'image/jpeg'}):null;}

  const snapT={};
  const keep=window.GPPKeep={
    /* ---- 1. the program ---- */
    /* is the program kept by the worker? */
    get on(){return can&&!off&&!!SW.controller;},
    /* fetches a newer version of the program, if there is one, next to the one in use: answers {t: time of the kept version, fresh} */
    update:onP=>ask({do:'update'},onP),
    state:()=>ask({do:'state'}),
    /* called once the plan is on the screen (start() in index.html): the kept version works; and on the first visit the worker starts, after the 3D view had the line for itself */
    ready(){if(!can)return;const hello=()=>ask({do:'hello',t:Date.parse(document.lastModified)||0}).catch(()=>{});if(SW.controller)hello();
      setTimeout(async()=>{try{const first=!SW.controller;await SW.register('sw.js',{updateViaCache:'none'});await SW.ready;for(let i=0;i<50&&!SW.controller;i++)await new Promise(r=>setTimeout(r,200));if(first&&SW.controller){await keep.update();await hello();}}catch(err){console.warn('offline copy',err);}},SW.controller?3000:8000);},

    /* ---- 2. sign-in ---- */
    ok:false,/* the browser's database works and somebody is signed in */
    net:true,/* did the last sending work? */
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
      return{key,changed:!!old&&(old.uid!==uid||old.role!==role||old.kh!==kh)};},
    /* the sign-in has ended: records and keys go. queue = also what waits to be sent (a sign-out by hand); otherwise it waits for the same person to sign in again */
    async forget(queue){live=false;keep.ok=false;const u=me&&me.uid;me=null;try{await tx(['me','snap','out','pic'],'readwrite',t=>{t.objectStore('me').delete('me');t.objectStore('snap').clear();
      if(queue&&u){t.objectStore('me').delete('lk:'+u);t.objectStore('out').delete(span(u));t.objectStore('pic').delete(span(u));}});}catch(_){}if(queue)Q.clear();},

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
    get waiting(){let n=0,bad=0;for(const[p,e]of Q)if(/^(status|photos|tags|todo)\//.test(p)){n++;if(isBad(e))bad++;}return{n,bad,busy:!!running,mem:[...Q.values()].some(e=>e.mem),storing:[...Q.values()].some(e=>!e.stored&&!e.mem)};}
  };
  function bus(){if(bc||!window.BroadcastChannel)return;bc=new BroadcastChannel('gpp-keep');bc.onmessage=()=>{if(me)inLine(()=>readQ().catch(()=>{})).then(tellAll);};}
  /* the phone may stop the app at any time once it is out of sight */
  document.addEventListener('visibilitychange',()=>{if(document.hidden)for(const c in snapT)keep.snapNow(c);});
})();
