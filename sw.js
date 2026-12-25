/* GPP Work without internet (Ammar, 24 Dec: "Rather than loading the 3d model and the drawings online every time the app is opened in the phone and the computer, can we have these things installed with the app, so they can be opened even offline?").
   This worker keeps the whole program on the device: the page, its scripts, the 3D code, the plan and equipment files (.enc, still encrypted) and the fonts. The page starts from the kept copies, with or without internet.
   Drawings, sign-in and what people enter are not its business: see offline.js.

   OFF SWITCH: set ON to false and publish. Every device then removes the kept program and reads the site directly again, at its next opening with internet. Nothing else has to change.

   Versions: a publish gives every file of the site a new Last-Modified time (all within about 2 s), and that time names the version. The worker puts a new version together next to the one in use and switches only when it is complete,
   so a page never mixes files of two versions; a page that is open goes on with the version it was opened with.
   With internet, opening the app looks for a newer version first and waits for it a few seconds at most; on a slow line it opens the kept one and the new one arrives in the background (the refresh button then turns green). */
const ON=true;

const FILES='gpp-app-files',META='gpp-app-meta',OLD='gpp-enc'/* where the page itself kept its .enc files before this worker */;
const ROOT=new URL('./',self.location).href,LOCAL=/^(localhost|127\.)/.test(self.location.hostname);
const SAME=15000;/* two times closer than this belong to one publish */
const CHECK=1200,WAIT=4000;/* how long an opening waits for the answer whether there is a newer version, and for that version itself */
/* the program: everything in the root of the site and in vendor/ that the page can ask for. The rest of the repository (drawings, database scripts, Android sources, the .apk) is not kept */
const mine=p=>p==='index.html'||p==='drawing.html'/* the window of a drawing on a computer */||/^[^/]+\.(m?js|css|enc|webmanifest|woff2|png|svg)$/.test(p)&&p!=='sw.js'||/^vendor\/.+\.(m?js|css|woff2|wasm)$/.test(p);
const code=p=>/^[^/]+\.(html|m?js|css|webmanifest)$/.test(p),enc=p=>p.endsWith('.enc');
const TYPE={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webmanifest:'application/manifest+json',png:'image/png',svg:'image/svg+xml',woff2:'font/woff2',wasm:'application/wasm'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const when=r=>Date.parse(r.headers.get('last-modified')||'')||0;

/* ---- what is kept: st = {cur, old, who, tries}; a version = {t time, files:{path:[sha,size]}, part:true when the list of files could not be checked} ---- */
let st=null;
const load=()=>st||(st=(async()=>{try{const r=await(await caches.open(META)).match(ROOT+'__state');if(r)return await r.json();}catch(_){}return{cur:null,old:[],who:{},tries:0};})());
let writing=Promise.resolve();
const store=()=>writing=writing.then(async()=>{const s=await load();await(await caches.open(META)).put(ROOT+'__state',new Response(JSON.stringify(s)));}).catch(()=>{});
const blobUrl=sha=>ROOT+'__f/'+sha;

/* the same number git gives a file, so the list of the repository tells what a kept file is */
async function gitSha(b){const h=new TextEncoder().encode('blob '+b.length+'\0'),a=new Uint8Array(h.length+b.length);a.set(h);a.set(b,h.length);
  return[...new Uint8Array(await crypto.subtle.digest('SHA-1',a))].map(x=>x.toString(16).padStart(2,'0')).join('');}

/* ---- the live site ---- */
/* gives up when nothing arrives for ms; a slow line may take as long as it needs */
async function ask(path,opt={},ms=30000){const ac=new AbortController();let t=0;const wait=()=>{clearTimeout(t);t=setTimeout(()=>ac.abort(),ms);};wait();
  try{const r=await fetch(ROOT+(path==='index.html'?'':path),{cache:'no-cache',...opt,signal:ac.signal});if(opt.method==='HEAD'||!r.body)return{r,b:new Uint8Array(0)};
    const L=[],rd=r.body.getReader();let n=0;for(;;){wait();const{done,value}=await rd.read();if(done)break;L.push(value);n+=value.length;}
    const b=new Uint8Array(n);let o=0;for(const c of L){b.set(c,o);o+=c.length;}return{r,b};}finally{clearTimeout(t);}}
/* the files of the repository with git's number of each. GitHub answers 60 times an hour per address without a sign-in; it is asked once per new version */
async function tree(){const m=/^([\w-]+)\.github\.io$/.exec(self.location.hostname),repo=ROOT.split('/')[3];const u=LOCAL?ROOT+'__tree':m&&repo&&'https://api.github.com/repos/'+m[1]+'/'+repo+'/git/trees/HEAD?recursive=1';if(!u)return null;
  const ac=new AbortController(),t=setTimeout(()=>ac.abort(),12000);
  try{const r=await fetch(u,{cache:'no-cache',credentials:'omit',signal:ac.signal});if(!r.ok)return null;const j=await r.json();if(!Array.isArray(j.tree)||j.truncated)return null;
    const o={};for(const f of j.tree)if(f.type==='blob'&&mine(f.path))o[f.path]=[f.sha,f.size];return o['index.html']?o:null;}catch(_){return null;}finally{clearTimeout(t);}}

/* Is there a newer version, and fetch it. One run at a time; say(done, all) reports the bytes. Answers {t, fresh} or throws 'offline' */
let run=null,found=false,asked=0,tell=new Set();
function update(say){if(say)tell.add(say);if(!run){found=false;run=renew().finally(()=>{run=null;tell.clear();});}return run;}
async function renew(){for(let n=0;;n++){const x=await once();if(x!=='again')return x;if(n===3)throw new Error('the site is being updated, try again in a minute');found=true;await sleep(3000);}}
async function once(){
  const s=await load();let h;try{h=(await ask('index.html',{method:'HEAD',cache:'no-store'},15000)).r;}catch(_){throw new Error('offline');}
  const t=when(h);if(!h.ok||!t)throw new Error(h.ok?'offline':'answer '+h.status);/* a sign-in page of a public network has no such time */
  asked=Date.now();if(s.cur&&t<=s.cur.t+SAME&&!s.cur.part&&s.cur.files['drawing.html'])return{t:s.cur.t,fresh:false};
  found=true;const T=await tree(),was=s.cur?s.cur.files:{};if(!T&&!s.cur)throw new Error('the list of files is not available');if(!T&&t<=s.cur.t+SAME)return{t:s.cur.t,fresh:false};
  const C=await caches.open(FILES),here=new Set((await C.keys()).map(r=>r.url)),has=sha=>here.has(blobUrl(sha));
  const list=Object.keys({...(T||{}),...(T?{}:was)}),files={};let done=0,all=0,again=false;for(const p of list)all+=(T&&T[p]||was[p])[1];
  const step=n=>{done+=n;for(const f of tell)try{f(done,all);}catch(_){}};step(0);
  const keep=async(p,b)=>{const sha=await gitSha(b);if(!has(sha)){await C.put(blobUrl(sha),new Response(b,{headers:{'content-type':TYPE[p.split('.').pop()]||'application/octet-stream','content-length':String(b.length)}}));here.add(blobUrl(sha));}files[p]=[sha,b.length];};
  const other=r=>{const x=when(r);return x&&Math.abs(x-t)>SAME;};/* belongs to another publish */
  const one=async p=>{const size=(T&&T[p]||was[p])[1];
    /* the plan and equipment files start with 12 random bytes that are new each time they are written, so those and the size tell whether a kept copy is the live one */
    if(enc(p)){const have=was[p]&&has(was[p][0])?was[p]:T&&has(T[p][0])?T[p]:null;let b=have?new Uint8Array(await(await C.match(blobUrl(have[0]))).arrayBuffer()):null;
      if(!b)try{const r=await(await caches.open(OLD)).match(p);if(r)b=new Uint8Array(await r.arrayBuffer());}catch(_){}
      if(b&&b.length>28){const{r,b:x}=await ask(p,{headers:{Range:'bytes=0-11'},cache:'no-store'});if(other(r)){again=true;return;}
        if(r.status===206){const n=+(/\/(\d+)$/.exec(r.headers.get('content-range')||'')||[])[1];if(n===b.length&&x.length===12&&x.every((v,i)=>v===b[i])){if(have)files[p]=have;else await keep(p,b);step(size);return;}}
        else if(r.ok&&x.length>28){await keep(p,x);step(size);return;}}}
    /* the libraries, fonts and pictures hardly ever change: the repository's list tells */
    else if(!code(p)){const k=T&&has(T[p][0])?T[p]:!T&&was[p]&&has(was[p][0])?was[p]:null;if(k){files[p]=k;step(size);return;}}
    const{r,b}=await ask(p);if(r.status===404)return;/* in the repository but not published yet */if(!r.ok)throw new Error('answer '+r.status);if(other(r)){again=true;return;}
    await keep(p,b);step(size);};
  const L=[...list];let bad=null;
  await Promise.all([0,1,2,3].map(async()=>{while(L.length&&!again&&!bad){try{await one(L.shift());}catch(err){bad=err;}}}));
  if(bad)throw/^answer/.test(bad.message)||bad.name==='QuotaExceededError'?bad:new Error('offline');
  if(again)return'again';if(!files['index.html'])throw new Error('answer 404');
  /* complete: switch */
  const v={t,files};if(!T||Object.keys(files).some(p=>code(p)&&(!T[p]||T[p][0]!==files[p][0])))v.part=true;/* the list was missing or of another version, so a new file could be missing: looked at again at the next check */const same=s.cur&&s.cur.t===t;if(s.cur&&s.cur.t!==t)s.old.unshift(s.cur);s.cur=v;s.tries=0;await tidy();await store();
  try{const o=await caches.open(OLD);for(const p in files)if(enc(p))await o.delete(p);}catch(_){}
  return{t,fresh:!same};}
/* removes the versions no open page uses, and their files */
async function tidy(){const s=await load(),open=new Set((await self.clients.matchAll({includeUncontrolled:true})).map(c=>c.id));
  for(const id in s.who)if(!open.has(id)&&Date.now()-s.who[id][1]>60000)delete s.who[id];
  const used=new Set(Object.values(s.who).map(w=>w[0]));s.old=s.old.filter(v=>used.has(v.t)).slice(0,4);
  const keep=new Set([s.cur,...s.old].filter(Boolean).flatMap(v=>Object.values(v.files).map(f=>blobUrl(f[0])))),C=await caches.open(FILES);
  for(const r of await C.keys())if(!keep.has(r.url))await C.delete(r);}

/* ---- answers for the page ---- */
async function kept(v,p,req){const f=v&&v.files[p];if(!f)return null;const r=await(await caches.open(FILES)).match(blobUrl(f[0]));if(!r)return null;
  const H=new Headers(r.headers);H.set('last-modified',new Date(v.t).toUTCString());H.set('x-gpp-kept','1');H.set('accept-ranges','bytes');
  H.set('cache-control','no-cache');/* without it the browser goes on using a script it has in memory after a reload, without asking here, and mixes two versions (found in the test of a slow line) */
  const m=/^bytes=(\d+)-(\d*)$/.exec(req&&req.headers.get('range')||'');if(!m)return new Response(r.body,{headers:H});
  const b=await r.blob(),a=+m[1],z=Math.min(m[2]===''?b.size-1:+m[2],b.size-1);if(a>z)return new Response(null,{status:416,headers:{'content-range':'bytes */'+b.size}});
  H.set('content-range','bytes '+a+'-'+z+'/'+b.size);H.set('content-length',String(z-a+1));return new Response(b.slice(a,z+1),{status:206,headers:H});}
const within=(p,ms)=>Promise.race([p.then(()=>true,()=>true),sleep(ms).then(()=>false)]);
/* opening the app. Any address of the page (also ?ar=1, the site camera view) gets the same page */
async function openPage(e){const s=await load();
  /* three openings in a row that never got as far as the plan: something kept is broken, so this one comes from the site and everything is fetched again */
  if(s.cur&&s.tries>=3){try{const r=await fetch(e.request);if(r.ok){s.cur=null;s.old=[];s.tries=0;await caches.delete(FILES);await store();return r;}}catch(_){}}
  if(!s.cur)return fetch(e.request);
  if(Date.now()-asked>20000){/* without a look at navigator.onLine: Android can say "no network" while there is one, and without a network the question fails at once anyway */const u=update();e.waitUntil(u.catch(()=>{}));if(!await within(u,CHECK)&&found)await within(u,WAIT-CHECK);}
  const v=s.cur,r=await kept(v,'index.html');if(!r)return fetch(e.request);
  s.tries++;if(e.resultingClientId)s.who[e.resultingClientId]=[v.t,Date.now()];e.waitUntil(store());return r;}
/* the window of a drawing: the app that opens it has looked for a newer version already, so it comes at once */
async function openWin(e){const s=await load(),v=s.cur,r=await kept(v,'drawing.html');if(!r)return fetch(e.request);if(e.resultingClientId){s.who[e.resultingClientId]=[v.t,Date.now()];e.waitUntil(store());}return r;}
async function openFile(e,p){const s=await load(),w=s.who[e.clientId],v=w&&[s.cur,...s.old].find(x=>x&&x.t===w[0]);
  if(v){const r=await kept(v,p,e.request);if(r)return r;}
  /* a page that did not start from the kept copies (the very first visit) reads the site, and the kept copy when the site does not answer */
  if(!(s.cur&&s.cur.files[p]))return fetch(e.request);
  if(!p.startsWith('vendor/')){const net=fetch(e.request).catch(()=>null),r=await Promise.race([net,sleep(6000)]);if(r)return r;const k=await kept(s.cur,p,e.request);return k||await net||Response.error();}
  return await kept(s.cur,p,e.request)||fetch(e.request);}

self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  if(ON){await self.clients.claim();return;}
  await caches.delete(FILES);await caches.delete(META);await self.registration.unregister();})()));
if(ON)self.addEventListener('fetch',e=>{const q=e.request;if(q.method!=='GET'||!q.url.startsWith(ROOT))return;const p=q.url.slice(ROOT.length).replace(/[?#].*$/,'');
  if(q.mode==='navigate'){if(p===''||p==='index.html')e.respondWith(openPage(e).catch(()=>fetch(q)));else if(p==='drawing.html')e.respondWith(openWin(e).catch(()=>fetch(q)));return;}
  if(q.cache==='reload')return;/* the page asks for the live file itself */
  const f=p===''?'index.html':p;if(mine(f))e.respondWith(openFile(e,f).catch(()=>fetch(q)));});

/* The page asks through a message channel: update = look for a newer version and fetch it; state = what is kept; hello = the page got as far as the plan (t = the time of the version it runs on) */
self.addEventListener('message',e=>{const m=e.data||{},port=e.ports[0],say=x=>{try{port&&port.postMessage(x);}catch(_){}};if(!ON){say({off:true});return;}
  e.waitUntil((async()=>{try{
    if(m.do==='update'){const x=await update((n,all)=>say({n,all}));say({done:true,...x});}
    else if(m.do==='state'){const s=await load();say({done:true,t:s.cur&&s.cur.t||0,size:s.cur?Object.values(s.cur.files).reduce((a,f)=>a+f[1],0):0,part:!!(s.cur&&s.cur.part)});}
    else if(m.do==='hello'){const s=await load();s.tries=0;if(e.source&&e.source.id&&!s.who[e.source.id]&&s.cur&&Math.abs(s.cur.t-m.t)<=SAME)s.who[e.source.id]=[s.cur.t,Date.now()];await store();say({done:true});}
    else say({done:true});
  }catch(err){say({err:String(err&&err.message||err)});}})());});
