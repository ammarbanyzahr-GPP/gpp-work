/* GPP Work without internet, the page's side (Ammar, 24 Dec: "can we have these things installed with the app, so they can be opened even offline?").
   The program itself (page, scripts, 3D model, plan) is kept on the device by the worker sw.js, which also has the off switch. This file starts that worker and talks to it. */
(function(){
  const SW=navigator.serviceWorker,ls=k=>{try{return localStorage.getItem(k);}catch(_){return null;}};
  /* a copy of the site on a computer of ours (tests) uses the worker only when it is asked to: localStorage gpp-sw = 1 */
  const can=!!SW&&!!window.caches&&(/\.github\.io$/.test(location.hostname)||ls('gpp-sw')==='1');
  let off=false;

  /* one question to the worker; onP(n, all) reports a download. No sign of life for a while = 'no answer' */
  const ask=(msg,onP)=>new Promise((ok,no)=>{const w=SW.controller;if(!w)return no(new Error('no answer'));const ch=new MessageChannel();let t=0;
    const wait=ms=>{clearTimeout(t);t=setTimeout(()=>{ch.port1.close();no(new Error('no answer'));},ms);};wait(20000);
    ch.port1.onmessage=e=>{const m=e.data||{};if(m.done||m.err||m.off){clearTimeout(t);ch.port1.close();if(m.off)off=true;m.done?ok(m):no(new Error(m.err||'off'));}else{wait(90000);if(onP)onP(m.n,m.all);}};w.postMessage(msg,[ch.port2]);});

  const keep=window.GPPKeep={
    /* is the program kept by the worker? */
    get on(){return can&&!off&&!!SW.controller;},
    /* fetches a newer version of the program, if there is one, next to the one in use: answers {t: time of the kept version, fresh} */
    update:onP=>ask({do:'update'},onP),
    state:()=>ask({do:'state'}),
    /* called once the plan is on the screen (start() in index.html): the kept version works; and on the first visit the worker starts, after the 3D view had the line for itself */
    ready(){if(!can)return;const hello=()=>ask({do:'hello',t:Date.parse(document.lastModified)||0}).catch(()=>{});if(SW.controller)hello();
      setTimeout(async()=>{try{const first=!SW.controller;await SW.register('sw.js',{updateViaCache:'none'});await SW.ready;for(let i=0;i<50&&!SW.controller;i++)await new Promise(r=>setTimeout(r,200));if(first&&SW.controller){await keep.update();await hello();}}catch(err){console.warn('offline copy',err);}},SW.controller?3000:8000);}
  };
})();
