/* "Install app" on a computer (Ammar, 24 Dec: "when opening the app in a browser in computer, add a button to download the app and install it in the computer").
   Chrome and Edge install the website as an app: its own window, an icon on the desktop and in the Start menu, always the latest version. The buttons (.inst: header and sign-in page) call the browser's own install window.
   Where the browser has no such window, a small panel shows the steps instead. The buttons stay hidden on phones and tablets, in the Android app, inside the installed app, and once the app is installed. */
(function(){
  const ua=navigator.userAgent,mm=q=>!!(window.matchMedia&&matchMedia(q).matches),KEY='gpp-installed';
  /* tablets that ask for the desktop site call themselves Mac or Linux: they have a touch screen and no mouse */
  const phone=!!window.GPPNative||/Android|iPhone|iPad|iPod|Mobile/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)||(/Linux/.test(ua)&&mm('(pointer:coarse)'));
  if(phone)return;
  const inApp=()=>mm('(display-mode: standalone)')||mm('(display-mode: minimal-ui)')||mm('(display-mode: window-controls-overlay)');
  const get=()=>{try{return localStorage.getItem(KEY)==='1';}catch(_){return false;}},set=v=>{try{v?localStorage.setItem(KEY,'1'):localStorage.removeItem(KEY);}catch(_){}};
  window.GPPDesk={get inApp(){return inApp();}}; /* only on computers: the WhatsApp panel and the drawing window look for it */
  if(inApp()){set(true);return;} /* the browser tab shares this memory, so it hides its button too */
  let ev=null,dlg=null;
  const show=()=>{const on=!get();for(const b of document.querySelectorAll('.inst'))b.hidden=!on;};
  /* the browser offers the install only while the app is not installed, so an old "installed" mark is cleared (the app was removed) */
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();ev=e;set(false);show();if(dlg)dlg.querySelector('.now').hidden=false;});
  window.addEventListener('appinstalled',()=>{ev=null;set(true);show();if(dlg&&dlg.open)dlg.close();});
  if(navigator.getInstalledRelatedApps)navigator.getInstalledRelatedApps().then(a=>{if(a.length&&!ev){set(true);show();}}).catch(()=>{});

  function steps(){const edge=/Edg\//.test(ua),other=/OPR\/|Vivaldi/.test(ua),chrome=/Chrome\//.test(ua)&&!other,ff=/Firefox\//.test(ua),win=/Windows/.test(ua),mac=/Macintosh/.test(ua);
    if(edge)return['In Edge:',['Open the menu <b>…</b> at the top right.','Choose <b>More tools</b>, then <b>Apps</b>, then <b>Install this site as an app</b>.','Press <b>Install</b>.']];
    if(chrome)return['In Chrome:',['Open the menu <b>⋮</b> at the top right.','Choose <b>Cast, save, and share</b>, then <b>Install page as app</b>.','Press <b>Install</b>.']];
    if(ff&&win)return['In Firefox:',['Press the <b>web app</b> button at the right end of the address bar.','Say yes when Windows asks to pin GPP Work to the taskbar.'],'If the button is not there, open this page in Edge or Chrome and press <b>Install app</b>.'];
    if(mac&&/Safari\//.test(ua)&&!ff&&!other)return['In Safari:',['Open the <b>File</b> menu.','Choose <b>Add to Dock</b>, then <b>Add</b>.'],'If it is not in the menu, open this page in Chrome or Edge and press <b>Install app</b>.'];
    return['This browser cannot install apps.',['Open this page in <b>Edge</b> or <b>Chrome</b>.','Press <b>Install app</b> there.']];}
  function help(){
    if(!dlg){dlg=document.createElement('dialog');dlg.id='insd';dlg.setAttribute('aria-labelledby','insh');const[t,l,n]=steps();
      dlg.innerHTML='<h3 id="insh">Install GPP Work on this computer</h3><p>'+t+'</p><ol>'+l.map(s=>'<li>'+s+'</li>').join('')+'</ol>'+(n?'<p>'+n+'</p>':'')+'<p>GPP Work then opens in its own window, from an icon like any other program.</p><div class="r"><button type="button" class="q">Already installed, hide the button</button><button type="button" class="x">Close</button><button type="button" class="now" hidden>Install now</button></div>';
      dlg.querySelector('.x').addEventListener('click',()=>dlg.close());dlg.querySelector('.now').addEventListener('click',()=>{dlg.close();press();});dlg.querySelector('.q').addEventListener('click',()=>{set(true);show();dlg.close();});
      dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});dlg.addEventListener('close',()=>{if(window.backDone)backDone('ins');});document.body.appendChild(dlg);}
    if(dlg.open)return;dlg.querySelector('.now').hidden=!ev;dlg.showModal();if(window.backOpen)backOpen('ins',()=>dlg.close());}
  /* the browser's offer works once; after "Cancel" it sends a new one, and until then the button shows the steps */
  async function press(){if(!ev)return help();const e=ev;ev=null;try{await e.prompt();}catch(_){help();}}
  function start(){for(const b of document.querySelectorAll('.inst'))b.addEventListener('click',press);show();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
