/* The drawing viewer of GPP Work: drawings, MARs and method statements. Used in two places:
   - index.html shows it over the app on a phone or tablet, in the Android app, and on a computer whose browser does not open the window
   - drawing.html is the window of its own a drawing opens in on a computer (Ammar, 25 Dec: "the drawing is opened in a new window that can be moved away from the app in the desktop version, so I can read the drawing while reviewing the model at the same time")
   GPPViewer(o) makes the viewer. o: {cfg: GPP_CONFIG, docs: GPPKeep.docs or null, key(): the project key or a promise of it, save(blob, name), opened(), closed(), own: true in the window of its own}
   A drawing is {name, dr: {pdf, ref, pg, doc, dwg, file}}. The files are AES-encrypted like the map data, so they only open after sign-in. */
window.GPPViewer=function(o){
const $=i=>document.getElementById(i);
{const st=document.createElement('style');st.textContent=`#dview{position:fixed;inset:0;z-index:50;background:light-dark(#e9ecf1,#0d1220);display:flex;flex-direction:column}
#dview[hidden]{display:none}
.dvh{display:flex;align-items:center;gap:8px;padding:8px 10px;padding-top:calc(8px + env(safe-area-inset-top));background:var(--panel);border-bottom:1px solid var(--line);color:var(--ink)}
.dvh b{font:700 15px/1.2 "Red Hat Display",sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto}
.dvh span{flex:1;color:var(--mute);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.dvh button{flex:none;border:1px solid var(--line);background:var(--bg);color:var(--ink);font:inherit;font-weight:700;font-size:15px;min-width:38px;height:36px;border-radius:10px;cursor:pointer;padding:0 10px}
#dvb{flex:1;overflow:auto;padding:10px;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y}
/* pan and measure (measure.js): only where a mouse is the main pointer; a finger already pans */
#dvtl{display:none;flex:none;gap:2px;padding:2px;border:1px solid var(--line);border-radius:11px;background:var(--bg)}
#dvtl button{display:flex;align-items:center;gap:6px;height:30px;border:0;background:transparent;color:var(--mute);border-radius:9px;font-size:13.5px}#dvtl button:hover{color:var(--ink)}#dvtl button[aria-pressed=true]{background:var(--acc);color:#fff}
#dvtl button:focus-visible{outline:2px solid var(--acc);outline-offset:2px}#dvtl svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
@media (hover:hover) and (pointer:fine){#dvtl{display:flex}#dvb.pan .pg{cursor:grab}#dvb.drag,#dvb.drag .pg{cursor:grabbing!important;user-select:none}}
#dvb .pg{position:relative;overflow:hidden;margin:0 auto 12px;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.25);max-width:none}
.dverr{max-width:440px;margin:12vh auto 0;padding:20px;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:14px;font-size:14.5px;line-height:1.45}
.dverr b{font:700 17px/1.3 "Red Hat Display",sans-serif}.dverr p{margin:8px 0 0}.dverr button{margin-top:16px;border:0;background:var(--acc);color:#fff;font:inherit;font-weight:700;min-height:44px;padding:0 18px;border-radius:10px;cursor:pointer}.dverr small{display:block;margin-top:16px;color:var(--mute);font-size:12px;white-space:pre-line;overflow-wrap:anywhere}
#dvb canvas.base{display:block;width:100%;height:100%}
#dvb canvas.det{position:absolute;display:block;pointer-events:none}
body.dvon{overflow:hidden}
/* in a window of its own (drawing.html): no way back needed, and the words of the buttons go when the window is made narrow */
#dview.own #dvx{display:none}#dvk{display:flex;align-items:center;gap:6px;font-size:13.5px}#dvk svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}#dvk[aria-pressed=true]{background:var(--acc);border-color:var(--acc);color:#fff}
@media (max-width:640px){#dview.own #dvtl button,#dview.own #dvk{font-size:0;gap:0}}`;document.head.append(st);}
const dv=document.createElement('div');dv.id='dview';dv.hidden=true;dv.classList.toggle('own',!!o.own);
dv.innerHTML='<div class="dvh"><button id="dvx" type="button" aria-label="Back to map">←</button><b id="dvt"></b><span id="dvs"></span><div id="dvtl" role="group" aria-label="Tools"><button id="dvpan" type="button" title="Pan: drag the drawing to move it (Ctrl + wheel zooms)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v6m0-3.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.8a6 6 0 0 1-4.6-2.2L4.3 14.6a1.6 1.6 0 0 1 2.4-2.1L8 14"/></svg>Pan</button><button id="dvme" type="button" title="Measure: click the two ends of a distance"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 15.5 15.5 3 21 8.5 8.5 21zM6.5 12l2 2M9.5 9l3 3M12.5 6l2 2"/></svg>Measure</button></div><button id="dvzo" type="button" aria-label="Zoom out">−</button><button id="dvzi" type="button" aria-label="Zoom in">+</button><button id="dvd" type="button" title="Download the AutoCAD file">.dwg</button>'+(o.own?'<button id="dvk" type="button" aria-pressed="false" title="Keep this drawing open: the next one opens in another window"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h6l-.8 6.2 3.3 3.3v2h-11v-2l3.3-3.3zM12 15v5.5"/></svg>Keep</button>':'')+'</div><div id="dvb"></div>';
document.body.appendChild(dv);
/* Drawing files (24 Dec: another user got "the drawing file is missing" for files that were all there: the one storage address was blocked for them). The same encrypted file
   is now looked for on several addresses in turn, until one answers and the file opens: o.cfg.drawBase, o.cfg.drawMore, this site's drawings/ folder, and the identical copy in the
   repository's public history (o.cfg.drawCopies; drawings/copies.json says which commit holds it). An address that did not answer goes to the end of the list for ten minutes. */
const dBad=new Map();let dCop=null;
async function dRoutes(name){const q=name+'.enc?v='+(o.cfg.dataVersion||1),L=[];
  for(const b of [o.cfg.drawBase,...(o.cfg.drawMore||[])])if(b)L.push({h:new URL(b).hostname,u:b.replace(/\/+$/,'')+'/'+q});
  if(o.cfg.drawCopies)L.push({h:new URL(o.cfg.drawCopies).hostname,copy:1,u:async()=>{dCop=dCop||await fetch('drawings/copies.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null);const c=dCop&&Object.keys(dCop).find(k=>dCop[k].includes(name));return c?o.cfg.drawCopies.replace(/\/+$/,'')+'/'+c+'/drawings/'+name+'.enc':null;}});
  L.push({h:location.hostname,site:1,u:'drawings/'+q});
  const bad=r=>(dBad.get(r.h)||0)>Date.now()?1:0;return L.sort((a,b)=>bad(a)-bad(b));}
async function encBytes(name){const why=[];let miss=0,off=0;const K=o.docs,key=await o.key(),dec=async b=>new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12)},key,b.subarray(12)));
  /* a document that was opened before, or came with "Download all documents", is on the device (offline.js). It is used when it is the version the storage has now, or when nobody can tell; a replaced one only when the new one does not come */
  const k=K&&await K.find(name).catch(()=>null),now=k?await K.tag(name):null,kept=async t=>{const d=await dec(await k.bytes());d.note=t;return d;};
  if(k&&(!now||now===k.e))try{return await kept(now?'':'saved copy, not checked online');}catch(_){await K.drop(name);}
  try{return await fetched();}catch(e){if(k&&now&&now!==k.e)try{return await kept('older saved copy, the new one could not be loaded');}catch(_){}throw e;}
  async function fetched(){
  for(const r of await dRoutes(name)){let step='no answer';
    try{const u=typeof r.u==='string'?r.u:await r.u();if(!u)continue;
      const ac=new AbortController(),t=setTimeout(()=>ac.abort(),15000);let x;try{x=await fetch(u,{cache:'no-cache',signal:ac.signal});}finally{clearTimeout(t);}/* 15 s for the answer to begin; the file itself may take as long as it needs */
      if(!x.ok){if(!r.site){why.push(r.h+': '+(x.status===404?'no such file':'refused ('+x.status+')'));if(x.status===404)miss++;else{off++;dBad.set(r.h,Date.now()+600000);}}continue;}
      step='stopped halfway';const b=new Uint8Array(await x.arrayBuffer());
      step='sent something else';const d=await dec(b);
      dBad.delete(r.h);if(K)K.keep(name,x,b);return d;
    }catch(e){if(r.site)continue;off++;dBad.set(r.h,Date.now()+600000);why.push(r.h+': '+step);}}
  const none=window.GPPNet?!await Promise.race([GPPNet.ask(),new Promise(r=>setTimeout(r,5000,GPPNet.on))]):navigator.onLine===false;
  const e=new Error(none?'this document is not on this device yet, and there is no internet':miss?'the drawing file is missing':off?'this phone or network does not let the app reach the drawing storage':'the drawing could not be loaded');
  e.help=none?'Open it once with internet and it stays on this device. "Download all documents" (tap the person icon) brings all of them.':off&&!miss?'Try mobile data or another Wi-Fi. If a VPN, ad blocker or security app is on, switch it off for this app.':'';e.why=why.join('\n');throw e;}}
/* the reason in full on the empty page, with a way to try again: the header line is too short for it on a phone */
function dvFail(b,e){const d=document.createElement('div');d.className='dverr';d.setAttribute('role','alert');const add=(t,x)=>{if(!x)return;const n=document.createElement(t);n.textContent=x;d.appendChild(n);return n;};
  const m=e&&e.message||'error';add('b','The drawing did not open');add('p',m[0].toUpperCase()+m.slice(1)+'.');add('p',e&&e.help);add('button','Try again').addEventListener('click',()=>{if(dvB===b)openDrawing(b);});add('small',e&&e.why);$('dvb').replaceChildren(d);}
async function dlDwg(b,msg){if(!b||!b.dr)return;msg.textContent='Preparing '+b.dr.file+'.dwg…';
  try{const d=await encBytes(b.dr.dwg);o.save(new Blob([d],{type:'application/octet-stream'}),b.dr.file+'.dwg');msg.textContent='Saved '+b.dr.file+'.dwg ('+(d.length/1048576).toFixed(1)+' MB)';}
  catch(e){msg.textContent='Could not get the file: '+(e&&e.message||'error');}}
let pdfjs=null,dvDoc=null,dvZ=1,dvObs=null,dvB=null,dvGen=0;const dvPages=[];
async function openDrawing(b){if(!b||!b.dr)return;dvB=b;$('dvd').hidden=!b.dr.dwg;const gen=++dvGen;dv.hidden=false;if(o.opened)o.opened();document.body.classList.add('dvon');dvVP(true);if(dvM)dvM.reset();dvSet('pan');$('dvt').textContent=b.name;$('dvs').textContent=b.dr.doc?'Opening document…':'Opening drawing…';$('dvb').innerHTML='';dvPages.length=0;dvZ=1;
  try{if(!pdfjs){pdfjs=await import('./vendor/pdfjs/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('vendor/pdfjs/pdf.worker.min.mjs',location.href).href;}
    const data=await encBytes(b.dr.pdf),nt=data.note;if(gen!==dvGen)return;if(dvDoc){dvDoc.destroy();dvDoc=null;}
    dvDoc=await pdfjs.getDocument({data,isEvalSupported:false}).promise;if(gen!==dvGen)return;
    if(dvObs)dvObs.disconnect();dvObs=new IntersectionObserver(es=>{for(const e of es){const p=dvPages[+e.target.dataset.i];if(!p)continue;p.vis=e.isIntersecting;if(p.vis)dvRender(p);}},{root:$('dvb'),rootMargin:'300px'});
    for(let i=1;i<=dvDoc.numPages;i++){const pg=await dvDoc.getPage(i);if(gen!==dvGen)return;const vp=pg.getViewport({scale:1});const el=document.createElement('div');el.className='pg';el.dataset.i=i-1;el.style.aspectRatio=vp.width+'/'+vp.height;const cv=document.createElement('canvas');cv.className='base';el.appendChild(cv);$('dvb').appendChild(el);const p={pg,vp,el,cv,sc:0,task:null,vis:false};dvPages.push(p);dvObs.observe(el);}
    dvSize();$('dvs').textContent=dvDoc.numPages+(b.dr.doc?' pages':' sheets');const pg=+(/\bsheets? (\d+)/i.exec(b.dr.ref||'')||[])[1]||b.dr.pg;/* the sheet named in the reference; some items hold pg counted from 0 */if(pg&&dvPages[pg-1]){const P=dvPages[pg-1].el;requestAnimationFrame(()=>P.scrollIntoView({block:'start'}));$('dvs').textContent=(b.dr.doc?'Page ':'Sheet ')+pg+' of '+dvDoc.numPages;}if(nt)$('dvs').textContent+=' · '+nt;}/* data itself has gone to the PDF reader by now */
  catch(e){if(gen===dvGen){$('dvs').textContent='Could not open';dvFail(b,e);}}}
function dvVP(on){const m=document.querySelectorAll('meta[name=viewport]');m.forEach(x=>x.setAttribute('content','width=device-width,initial-scale=1'+(on?',maximum-scale=1,user-scalable=no':'')));}
function dvSize(){for(const p of dvPages)p.el.style.width=(dvZ*100)+'%';}
function dvRender(p){const dpr=Math.min(devicePixelRatio||1,2);let sc=Math.min(p.el.clientWidth*dpr,2400)/p.vp.width;if(Math.abs(sc-p.sc)<0.01*sc){dvDetail(p);return;}
  if(p.task){p.task.cancel();p.task=null;}p.sc=sc;const v=p.pg.getViewport({scale:sc}),c=document.createElement('canvas');c.className='base';c.width=Math.floor(v.width);c.height=Math.floor(v.height);
  const t=p.pg.render({canvasContext:c.getContext('2d'),viewport:v,background:'#ffffff'});p.task=t;t.promise.then(()=>{if(p.task!==t)return;p.task=null;p.el.replaceChild(c,p.cv);p.cv=c;dvDetail(p);}).catch(()=>{});}
// Sharp tile: re-render just the part of the sheet that is on screen, at the true zoom resolution
function dvDetail(p){const dpr=Math.min(devicePixelRatio||1,3),B=$('dvb').getBoundingClientRect(),r=p.el.getBoundingClientRect();
  const x0=Math.max(r.left,B.left)-r.left,y0=Math.max(r.top,B.top)-r.top,x1=Math.min(r.right,B.right)-r.left,y1=Math.min(r.bottom,B.bottom)-r.top;
  if(p.dt){p.dt.cancel();p.dt=null;}
  const need=p.el.clientWidth*dpr>p.cv.width*1.05;if(x1<=x0||y1<=y0||!need){if(p.dc){p.dc.remove();p.dc=null;}return;}
  const sc=p.el.clientWidth*dpr/p.vp.width,c=document.createElement('canvas');c.className='det';c.width=Math.ceil((x1-x0)*dpr);c.height=Math.ceil((y1-y0)*dpr);
  Object.assign(c.style,{left:x0+'px',top:y0+'px',width:(x1-x0)+'px',height:(y1-y0)+'px'});
  const v=p.pg.getViewport({scale:sc,offsetX:-x0*dpr,offsetY:-y0*dpr});const t=p.pg.render({canvasContext:c.getContext('2d'),viewport:v,background:'#ffffff'});p.dt=t;
  t.promise.then(()=>{if(p.dt!==t)return;p.dt=null;if(p.dc)p.dc.remove();p.dc=c;p.el.appendChild(c);}).catch(()=>{});}
function dvRefresh(){clearTimeout(dvRefresh.t);dvRefresh.t=setTimeout(()=>{for(const p of dvPages)if(p.vis)dvRender(p);},180);}
function dvZoom(f,cx,cy){const B=$('dvb'),r=B.getBoundingClientRect();cx=cx??r.left+r.width/2;cy=cy??r.top+r.height/2;const ox=B.scrollLeft+cx-r.left,oy=B.scrollTop+cy-r.top;const z=Math.max(1,Math.min(16,dvZ*f));const k=z/dvZ;if(k===1)return;dvZ=z;dvSize();B.scrollLeft=ox*k-(cx-r.left);B.scrollTop=oy*k-(cy-r.top);for(const p of dvPages)if(p.dc){p.dc.remove();p.dc=null;}dvRefresh();}
function closeDrawing(){if(o.closed)o.closed();dvGen++;if(dvM)dvM.reset();dvVP(false);dv.hidden=true;document.body.classList.remove('dvon');for(const p of dvPages){if(p.task)p.task.cancel();if(p.dt)p.dt.cancel();}dvPages.length=0;$('dvb').innerHTML='';if(dvObs)dvObs.disconnect();if(dvDoc){dvDoc.destroy();dvDoc=null;}}
$('dvx').addEventListener('click',closeDrawing);
$('dvb').addEventListener('scroll',dvRefresh,{passive:true});addEventListener('resize',()=>{if(!dv.hidden)dvRefresh();});
$('dvzi').addEventListener('click',()=>dvZoom(1.5));$('dvzo').addEventListener('click',()=>dvZoom(1/1.5));
$('dvd').addEventListener('click',()=>dlDwg(dvB,$('dvs')));
addEventListener('keydown',e=>{if(e.key!=='Escape'||dv.hidden)return;if(dvTool==='me'){if(!(dvM&&dvM.esc()))dvSet('pan');}else if(!o.own)closeDrawing();});/* Escape drops the started measurement, then the tool, then closes the drawing. A window of its own is closed as every window */
/* Tools of the viewer on a computer (24 Dec, Ammar: "add tools that allow the user pan and measure distance, pan is active by default"). Pan drags the sheets; the pressed wheel pans in both tools. Measuring is measure.js. */
let dvTool='pan',dvM=null,dvMp=null;
function dvSet(t){dvTool=t;$('dvpan').setAttribute('aria-pressed',t==='pan');$('dvme').setAttribute('aria-pressed',t==='me');$('dvb').classList.toggle('pan',t==='pan');if(dvM){dvM.set(t==='me');return;}if(t!=='me'||!pdfjs)return;
  dvMp=dvMp||import('./measure.js?v='+(o.cfg.dataVersion||1));dvMp.then(m=>{dvM=dvM||m.create({box:$('dvb'),host:dv,pages:dvPages,name:()=>dvB&&dvB.dr.pdf,pdfjs:()=>pdfjs});if(!dv.hidden)dvM.set(dvTool==='me');}).catch(()=>{dvMp=null;$('dvs').textContent='Measuring could not load, check the connection';dvSet('pan');});}
$('dvpan').addEventListener('click',()=>dvSet('pan'));$('dvme').addEventListener('click',()=>dvSet('me'));dvSet('pan');
{const B=$('dvb');let d=null;const end=()=>{d=null;B.classList.remove('drag');};
  B.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault();});/* no autoscroll of the browser under the pressed wheel */
  B.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'||!(e.button===1||e.button===0&&dvTool==='pan')||e.target.closest('button,.dverr'))return;const r=B.getBoundingClientRect();if(e.clientX>r.left+B.clientWidth||e.clientY>r.top+B.clientHeight)return;/* the scroll bars stay scroll bars */
    d={x:e.clientX,y:e.clientY,l:B.scrollLeft,t:B.scrollTop};B.setPointerCapture(e.pointerId);B.classList.add('drag');});
  B.addEventListener('pointermove',e=>{if(!d)return;if(!e.buttons){end();return;}B.scrollLeft=d.l-(e.clientX-d.x);B.scrollTop=d.t-(e.clientY-d.y);});B.addEventListener('pointerup',end);B.addEventListener('pointercancel',end);B.addEventListener('lostpointercapture',end);}
$('dvb').addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();dvZoom(e.deltaY<0?1.25:0.8,e.clientX,e.clientY);},{passive:false});
{let t0=null;const B=$('dvb');const d=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
  B.addEventListener('touchstart',e=>{if(e.touches.length===2){t0={d:d(e.touches),x:(e.touches[0].clientX+e.touches[1].clientX)/2,y:(e.touches[0].clientY+e.touches[1].clientY)/2};}},{passive:true});
  B.addEventListener('touchmove',e=>{if(t0&&e.touches.length===2){e.preventDefault();const f=d(e.touches)/t0.d;if(f>1.06||f<0.94){dvZoom(f,t0.x,t0.y);t0.d=d(e.touches);}}},{passive:false});
  B.addEventListener('touchend',()=>{t0=null;});
  for(const ev of ['gesturestart','gesturechange'])B.addEventListener(ev,e=>e.preventDefault(),{passive:false});}
return{el:dv,open:openDrawing,close:closeDrawing,dwg:dlDwg,zoom:dvZoom,pages:dvPages,get tool(){return dvTool;},get showing(){return dvB;}};
};
