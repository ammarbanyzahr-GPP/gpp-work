// GPP Work drawings: read-only front door to the R2 bucket gpp-work-drawings.
//   GET or HEAD  /<name>.enc   -> the encrypted file (the app decrypts it after sign-in)
// Why not only the bucket's own r2.dev address: Cloudflare means that one for testing (it slows down or
// refuses under load) and some security software blocks r2.dev names. Binding: B (R2 bucket).
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,HEAD,OPTIONS','Access-Control-Allow-Headers':'*','Access-Control-Max-Age':'86400'};
const say=(t,s)=>new Response(t,{status:s,headers:{'Content-Type':'text/plain','Cache-Control':'no-store',...CORS}});
const KEY=/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.enc$/;
export default{async fetch(req,env){try{
  const M=req.method;if(M==='OPTIONS')return new Response(null,{status:204,headers:CORS});
  if(M!=='GET'&&M!=='HEAD')return say('read only',405);
  const key=new URL(req.url).pathname.slice(1);if(!KEY.test(key))return say('not found',404);
  const o=M==='HEAD'?await env.B.head(key):await env.B.get(key,{onlyIf:req.headers});
  if(!o)return say('not found',404);
  const h={'Content-Type':'application/octet-stream',ETag:o.httpEtag,'Cache-Control':'no-cache',...CORS};
  if(M==='GET'&&!o.body)return new Response(null,{status:304,headers:h});/* the browser's own copy is still the current one */
  h['Content-Length']=String(o.size);return new Response(M==='HEAD'?null:o.body,{headers:h});
}catch(e){return say('storage error',502);}}};
