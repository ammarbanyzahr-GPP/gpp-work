// GPP Work drawings: read-only front door to the R2 bucket gpp-work-drawings.
//   GET or HEAD  /<name>.enc   -> the encrypted file (the app decrypts it after sign-in); a part of it when Range is asked for
//   GET          /list         -> [[name without .enc, size, etag], ...] of every file, for "Download all documents" (offline.js): what is new or was replaced since the last time
// Why not only the bucket's own r2.dev address: Cloudflare means that one for testing (it slows down or
// refuses under load) and some security software blocks r2.dev names. Binding: B (R2 bucket).
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,HEAD,OPTIONS','Access-Control-Allow-Headers':'*','Access-Control-Expose-Headers':'ETag,Content-Length,Content-Range','Access-Control-Max-Age':'86400'};
const say=(t,s)=>new Response(t,{status:s,headers:{'Content-Type':'text/plain','Cache-Control':'no-store',...CORS}});
const KEY=/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.enc$/;
let memo=null,memoT=0;/* the list is read again after a minute */
async function list(B){if(!memo||Date.now()-memoT>60000){const L=[];let cursor;do{const r=await B.list({cursor,limit:1000});for(const o of r.objects)if(KEY.test(o.key))L.push([o.key.slice(0,-4),o.size,o.etag]);cursor=r.truncated?r.cursor:undefined;}while(cursor);memo=JSON.stringify(L);memoT=Date.now();}return memo;}
export default{async fetch(req,env){try{
  const M=req.method;if(M==='OPTIONS')return new Response(null,{status:204,headers:CORS});
  if(M!=='GET'&&M!=='HEAD')return say('read only',405);
  const key=new URL(req.url).pathname.slice(1);
  if(key==='list')return new Response(M==='HEAD'?null:await list(env.B),{headers:{'Content-Type':'application/json','Cache-Control':'no-cache',...CORS}});
  if(!KEY.test(key))return say('not found',404);
  const o=M==='HEAD'?await env.B.head(key):await env.B.get(key,{onlyIf:req.headers,range:req.headers});
  if(!o)return say('not found',404);
  const h={'Content-Type':'application/octet-stream',ETag:o.httpEtag,'Cache-Control':'no-cache',...CORS};
  if(M==='GET'&&!o.body)return new Response(null,{status:304,headers:h});/* the browser's own copy is still the current one */
  if(M==='GET'&&req.headers.get('Range')&&o.range){const a=o.range.offset??Math.max(0,o.size-(o.range.suffix||0)),n=Math.min(o.range.length??o.size,o.size-a);
    h['Content-Range']=`bytes ${a}-${a+n-1}/${o.size}`;h['Content-Length']=String(n);return new Response(o.body,{status:206,headers:h});}
  h['Content-Length']=String(o.size);return new Response(M==='HEAD'?null:o.body,{headers:h});
}catch(e){return say('storage error',502);}}};
