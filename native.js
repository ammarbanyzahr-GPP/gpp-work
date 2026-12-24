/* GPP Work inside the Android app (android/ in this repository).
   The app shows this site and offers window.GPPNative for what a browser tab cannot do.
   In a normal browser this file does nothing. */
(function(){
  const N=window.GPPNative;if(!N)return;
  /* Newest Android app version and where it is. Raise LATEST when a new gpp-work.apk is published. */
  const LATEST=3,APK='gpp-work.apk';
  const PIECE=384*1024;
  const TYPES={pdf:'application/pdf',html:'text/html',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',dwg:'application/acad',dxf:'application/dxf'};
  let chain=Promise.resolve();
  const queue=job=>{const r=chain.then(job);chain=r.catch(()=>{});return r;};
  const b64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]||'');r.onerror=()=>no(r.error||new Error('read failed'));r.readAsDataURL(blob);});
  async function put(name,blob){N.begin(name);for(let o=0;o<blob.size;o+=PIECE){if(!N.append(name,await b64(blob.slice(o,o+PIECE))))throw new Error('The phone could not store '+name);}}

  /* Sharing: every image goes to WhatsApp in one go (no limit of 10 as in Chrome) */
  navigator.canShare=()=>true;
  navigator.share=d=>queue(async()=>{d=d||{};const files=Array.from(d.files||[]),names=[];N.clear();
    for(const f of files){await put(f.name,f);names.push(f.name);}
    const text=[d.title,d.text,d.url].filter(Boolean).join('\n');
    if(!N.share(text,JSON.stringify(names),'whatsapp'))throw new Error('The phone could not open the share screen');});

  /* Saving: files the page makes (PDF report, drawings, images) go to the phone's Downloads or gallery */
  let said=0;
  function saveUrl(href,name){name=name||'file';queue(async()=>{
    try{const blob=await(await fetch(href)).blob(),ext=(name.split('.').pop()||'').toLowerCase(),type=TYPES[ext]||blob.type||'application/octet-stream';
      await put(name,blob);const img=type.startsWith('image/');
      if(!N.save(name,type,type==='application/pdf'||type==='text/html'))throw new Error('not saved');
      if(img&&Date.now()-said>4000){said=Date.now();N.toast('Images saved in the gallery, album GPP Work');}
    }catch(e){N.toast('Could not save '+name);}});}
  const grab=a=>{if(!a.hasAttribute('download')||!/^(blob:|data:)/.test(a.href))return false;saveUrl(a.href,a.getAttribute('download'));return true;};
  const click=HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click=function(){if(!grab(this))click.call(this);};
  HTMLAnchorElement.prototype.dispatchEvent=function(ev){if(ev&&ev.type==='click'&&grab(this))return true;return EventTarget.prototype.dispatchEvent.call(this,ev);};
  document.addEventListener('click',e=>{const a=e.target&&e.target.closest&&e.target.closest('a[download]');if(a&&grab(a))e.preventDefault();},true);

  /* A photo opened "in a new tab" shows over the app instead; other links open outside */
  window.open=function(url){if(!url)return null;const u=String(url);
    if(!/^(https?:|blob:|data:image)/.test(u)){N.openUrl(u);return null;}
    let o=document.getElementById('gppview');if(o)o.remove();o=document.createElement('div');o.id='gppview';
    o.style.cssText='position:fixed;inset:0;z-index:200;background:#000;display:flex;align-items:center;justify-content:center;overflow:auto';
    const im=document.createElement('img');im.style.cssText='max-width:100%;max-height:100%;touch-action:pinch-zoom';
    im.onerror=()=>{o.remove();if(/^https?:/.test(u))N.openUrl(u);};im.src=u;o.appendChild(im);
    o.addEventListener('click',()=>o.remove());document.body.appendChild(o);return null;};

  /* The phone's back button closes the photo shown above first; the page's own panels and drawings
     close through the page's history, which the app steps back through next */
  window.GPPBack=function(){const e=document.getElementById('gppview');if(e){e.remove();return true;}return false;};

  /* A newer Android app: offer it once per start */
  /* for a part of the site that needs a newer app than the installed one: gives the function that starts the update, or null when there is none */
  window.GPPNewApp=function(){let v=0,store='link';try{v=N.version();if(N.store)store=N.store();}catch(_){}return store==='link'&&v<LATEST?()=>N.update(new URL(APK,location.href).href):null;};
  function offer(){let v=0;try{v=N.version();}catch(_){}
    let store='link';try{if(N.store)store=N.store();}catch(_){}
    if(store!=='link'||v>=LATEST||document.getElementById('gppupd'))return; /* Google Play updates its own version */
    const b=document.createElement('div');b.id='gppupd';
    b.style.cssText='position:fixed;left:8px;right:8px;bottom:8px;z-index:150;background:#0b1f4b;color:#fff;border:1px solid #3a4f86;border-radius:14px;padding:10px 12px;display:flex;align-items:center;gap:10px;font:14px system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45)';
    const t=document.createElement('span');t.style.flex='1';t.textContent='A new version of the GPP Work app is ready.';
    const u=document.createElement('button');u.type='button';u.textContent='Update';u.style.cssText='height:40px;padding:0 16px;border:0;border-radius:10px;background:#1faa59;color:#fff;font:inherit;font-weight:700';
    const x=document.createElement('button');x.type='button';x.textContent='Later';x.style.cssText='height:40px;padding:0 10px;border:0;background:transparent;color:#fff;font:inherit;opacity:.8';
    u.addEventListener('click',()=>{N.update(new URL(APK,location.href).href);b.remove();});x.addEventListener('click',()=>b.remove());
    b.append(t,u,x);document.body.appendChild(b);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',offer);else offer();
})();
