// GPP Work photo storage: private R2 bucket behind the app's own sign-in.
//   POST   /sign      {paths:[...]}  any signed-in user  -> {urls:{path:url}}  (links valid 12 to 24 hours)
//   PUT    /p/<path>  JPEG or PNG body   admin or editor -> {path,size}
//   DELETE /p/<path>                     admin or editor
//   GET    /p/<path>?e=<expiry>&s=<signature>   no header needed: the signature is the permission
//   GET    /stat      admin -> {count,bytes}
// Sign-in and role come from the app's Supabase project: the caller's access token is checked there
// (auth/v1/user) and its role read with rpc my_role. Bindings: B (R2 bucket), SIGN_KEY (secret),
// SUPA_URL, SUPA_ANON (public project address and publishable key).
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,PUT,POST,DELETE,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Max-Age':'86400'};
const json=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...CORS}});
const KEY_RE=/^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*){0,5}\.(jpg|jpeg|png)$/;
const okKey=k=>k.length<=200&&KEY_RE.test(k)&&!k.includes('..');
const MAX=8*1024*1024,WIN=12*3600;
const seen=new Map();
async function who(req,env){const m=/^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization')||'');if(!m)return null;const t=m[1],now=Date.now();
  const c=seen.get(t);if(c&&c.until>now)return c;
  const h={apikey:env.SUPA_ANON,Authorization:'Bearer '+t};
  const u=await fetch(env.SUPA_URL+'/auth/v1/user',{headers:h});if(!u.ok)return null;
  const user=await u.json().catch(()=>null);if(!user||!user.id||user.aud!=='authenticated')return null;
  const r=await fetch(env.SUPA_URL+'/rest/v1/rpc/my_role',{method:'POST',headers:{...h,'Content-Type':'application/json'},body:'{}'});
  let role='viewer';if(r.ok){const v=await r.json().catch(()=>null);if(v==='admin'||v==='editor')role=v;}
  const out={id:user.id,role,until:now+120000};if(seen.size>500)seen.clear();seen.set(t,out);return out;}
let hk=null;
async function mac(env,msg){hk=hk||await crypto.subtle.importKey('raw',new TextEncoder().encode(env.SIGN_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const b=new Uint8Array(await crypto.subtle.sign('HMAC',hk,new TextEncoder().encode(msg)));let s='';for(const x of b)s+=String.fromCharCode(x);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
const same=(a,b)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
export default{async fetch(req,env){try{
  const url=new URL(req.url),path=url.pathname,M=req.method;
  if(M==='OPTIONS')return new Response(null,{status:204,headers:CORS});
  if(!env.SIGN_KEY||env.SIGN_KEY.length<32)return json({error:'storage is not set up'},500);
  if(path.startsWith('/p/')){let key;try{key=decodeURIComponent(path.slice(3));}catch(_){return json({error:'bad path'},400);}
    if(!okKey(key))return json({error:'bad path'},400);
    if(M==='GET'||M==='HEAD'){const e=+url.searchParams.get('e')||0,s=url.searchParams.get('s')||'';
      if(!s||e<Date.now()/1000||!same(s,await mac(env,key+'\n'+e)))return json({error:'link expired'},403);
      const o=M==='HEAD'?await env.B.head(key):await env.B.get(key);if(!o)return json({error:'not found'},404);
      return new Response(M==='HEAD'?null:o.body,{headers:{'Content-Type':o.httpMetadata&&o.httpMetadata.contentType||'image/jpeg','Content-Length':String(o.size),ETag:o.httpEtag,'Cache-Control':'private, max-age=86400, immutable',...CORS}});}
    const me=await who(req,env);if(!me)return json({error:'sign in again'},401);
    if(me.role!=='admin'&&me.role!=='editor')return json({error:'only editors can change photos'},403);
    if(M==='PUT'){const len=+req.headers.get('content-length')||0;if(len>MAX)return json({error:'photo too large'},413);
      const b=new Uint8Array(await req.arrayBuffer());if(!b.length||b.length>MAX)return json({error:'photo empty or too large'},413);
      const jpg=b[0]===0xFF&&b[1]===0xD8,png=b[0]===0x89&&b[1]===0x50&&b[2]===0x4E&&b[3]===0x47;if(!jpg&&!png)return json({error:'not a picture'},415);
      if(me.role!=='admin'&&await env.B.head(key))return json({error:'already there'},409);
      const o=await env.B.put(key,b,{httpMetadata:{contentType:jpg?'image/jpeg':'image/png'},customMetadata:{by:me.id}});
      return json({path:key,size:o.size});}
    if(M==='DELETE'){await env.B.delete(key);return json({ok:true});}
    return json({error:'method'},405);}
  if(path==='/sign'&&M==='POST'){const me=await who(req,env);if(!me)return json({error:'sign in again'},401);
    const body=await req.json().catch(()=>null),paths=body&&Array.isArray(body.paths)?body.paths.slice(0,500):null;if(!paths)return json({error:'bad request'},400);
    const e=(Math.floor(Date.now()/1000/WIN)+2)*WIN,urls={};
    for(const p of paths){if(typeof p!=='string'||!okKey(p))continue;urls[p]=url.origin+'/p/'+p.split('/').map(encodeURIComponent).join('/')+'?e='+e+'&s='+await mac(env,p+'\n'+e);}
    return json({urls,role:me.role});}
  if(path==='/stat'&&M==='GET'){const me=await who(req,env);if(!me)return json({error:'sign in again'},401);if(me.role!=='admin')return json({error:'admin only'},403);
    let n=0,bytes=0,cur;do{const r=await env.B.list({cursor:cur,limit:1000});for(const o of r.objects){n++;bytes+=o.size;}cur=r.truncated?r.cursor:undefined;}while(cur);return json({count:n,bytes});}
  return json({error:'not found'},404);
}catch(err){return json({error:'storage error: '+String(err&&err.message||err).slice(0,200)},500);}}};
