// GPP Work design review: hands out the key of review.enc, to the admin only.
//   GET /key   the caller's sign-in of the app in the header "authorization: Bearer <token>" -> {k}, 401 without a valid sign-in, 403 for every other role
// The file itself lies on the public site next to the other data files, but it is encrypted with this key and not with the project key that all users get.
// Sign-in and role come from the app's Supabase project, as in photos-worker.js: the token is checked there (auth/v1/user) and the role read with rpc my_role.
// Bindings: REVIEW_KEY (secret, 32 bytes in hex), SUPA_URL, SUPA_ANON (public project address and publishable key).
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,OPTIONS','Access-Control-Allow-Headers':'authorization','Access-Control-Max-Age':'86400'};
const json=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...CORS}});
async function role(req,env){const m=/^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization')||'');if(!m)return null;
  const h={apikey:env.SUPA_ANON,Authorization:'Bearer '+m[1]},u=await fetch(env.SUPA_URL+'/auth/v1/user',{headers:h});if(!u.ok)return null;
  const user=await u.json().catch(()=>null);if(!user||!user.id||user.aud!=='authenticated')return null;
  const r=await fetch(env.SUPA_URL+'/rest/v1/rpc/my_role',{method:'POST',headers:{...h,'Content-Type':'application/json'},body:'{}'});
  return r.ok&&await r.json().catch(()=>null)==='admin'?'admin':'other';}
export default{async fetch(req,env){try{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:CORS});
  if(new URL(req.url).pathname!=='/key'||req.method!=='GET')return json({error:'not found'},404);
  if(!/^[0-9a-f]{64}$/.test(env.REVIEW_KEY||''))return json({error:'not set up'},500);
  const r=await role(req,env);if(!r)return json({error:'sign in again'},401);if(r!=='admin')return json({error:'admin only'},403);
  return json({k:env.REVIEW_KEY});
}catch(_){return json({error:'not available'},500);}}};
