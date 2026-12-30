const SITE = 'https://mods.yutene.net';
const headers = {
 'Access-Control-Allow-Origin': SITE,
 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
 'Access-Control-Allow-Headers': 'Content-Type,Authorization',
 'Cache-Control': 'no-store',
 'Vary': 'Origin'
};
const reply = (status, data={}) => Response.json(data,{status,headers});
const encoder = new TextEncoder();
const digest = s => crypto.subtle.digest('SHA-256',encoder.encode(s));
const hex = b => Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const hash = async s => hex(await digest(s));
const schema = db => db.prepare("CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,subject TEXT NOT NULL,details TEXT NOT NULL,version TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'new',created INTEGER NOT NULL)").run();
async function sessionSchema(db){
 await db.prepare('CREATE TABLE IF NOT EXISTS admin_sessions(token_hash TEXT PRIMARY KEY,expires INTEGER NOT NULL)').run();
}
async function read(req){
 const reader=req.body?.getReader();
 if(!reader)throw Error();
 let text='',size=0;
 const decoder=new TextDecoder();
 for(;;){
  const {value,done}=await reader.read();
  if(done)break;
  if((size+=value.length)>16384){await reader.cancel();throw Error()}
  text+=decoder.decode(value,{stream:true});
 }
 return JSON.parse(text+decoder.decode());
}
async function captcha(env,token,action){
 if(typeof token!=='string'||!token||token.length>2048)return false;
 const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
  method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token}),
  signal:AbortSignal.timeout(7000)
 });
 if(!r.ok)throw Error();
 const checked=await r.json();
 return checked.success===true&&checked.hostname==='mods.yutene.net'&&checked.action===action;
}
async function sessionId(req,db){
 const auth=req.headers.get('Authorization')||'';
 if(!/^Bearer [a-f0-9]{64}$/.test(auth))return null;
 await sessionSchema(db);
 const id=await hash(auth.slice(7));
 const row=await db.prepare('SELECT expires FROM admin_sessions WHERE token_hash=? AND expires>?').bind(id,Date.now()).first();
 return row?id:null;
}
async function login(db,env,data){
 const {password,token}=data||{};
 if(typeof password!=='string'||password.length<1||password.length>256)return reply(400);
 if(!await captcha(env,token,'admin_login'))return reply(403);
 // A global limit after successful human verification. No IP addresses are recorded.
 await db.prepare('CREATE TABLE IF NOT EXISTS admin_attempts(id INTEGER PRIMARY KEY,window INTEGER NOT NULL,attempts INTEGER NOT NULL)').run();
 const window=Math.floor(Date.now()/600000);
 const result=await db.prepare('INSERT INTO admin_attempts(id,window,attempts) VALUES(1,?,1) ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN admin_attempts.window=excluded.window THEN MIN(admin_attempts.attempts+1,6) ELSE 1 END,window=excluded.window RETURNING attempts').bind(window).first();
 if(!result||result.attempts>5)return reply(429);
 if(!crypto.subtle.timingSafeEqual(await digest(password),await digest(env.ADMIN_PASSWORD)))return reply(401);
 await sessionSchema(db);
 await db.prepare('DELETE FROM admin_attempts WHERE id=1').run();
 await db.prepare('DELETE FROM admin_sessions WHERE expires<=?').bind(Date.now()).run();
 const key=hex(crypto.getRandomValues(new Uint8Array(32)));
 const expires=Date.now()+3600000;
 await db.prepare('INSERT INTO admin_sessions(token_hash,expires) VALUES(?,?)').bind(await hash(key),expires).run();
 return reply(200,{key,expires});
}
async function handle(req,env){
 const path=new URL(req.url).pathname,method=req.method,db=env.DB;
 if(req.headers.get('Origin')!==SITE)return reply(403);
 if(!['/yuteplus','/login','/logout','/inbox'].includes(path))return reply(404);
 if(method==='OPTIONS')return new Response(null,{status:204,headers});
 if(!db)return reply(503);
 if(path!=='/yuteplus'&&(!env.ADMIN_PASSWORD||env.ADMIN_PASSWORD.length<8||env.ADMIN_PASSWORD.length>256))return reply(503);
 if((path==='/yuteplus'||path==='/login')&&(!env.TURNSTILE_SITE_KEY||!env.TURNSTILE_SECRET))return reply(503);
 if((path==='/yuteplus'||path==='/login')&&method==='GET')return reply(200,{key:env.TURNSTILE_SITE_KEY});
 let id;
 if(path==='/inbox'||path==='/logout'){
  id=await sessionId(req,db);
  if(!id)return reply(401);
 }
 if(path==='/inbox'&&method==='GET'){
  const before=Number(new URL(req.url).searchParams.get('before')||Number.MAX_SAFE_INTEGER);
  if(!Number.isSafeInteger(before)||before<1)return reply(400);
  await schema(db);
  const {results}=await db.prepare('SELECT * FROM reports WHERE id < ? ORDER BY id DESC LIMIT 21').bind(before).all();
  return reply(200,{items:results.slice(0,20),more:results.length>20});
 }
 if(method!=='POST')return reply(405);
 if(path==='/logout'){
  await db.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(id).run();
  return reply(200,{ok:true});
 }
 if(req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return reply(415);
 let data;
 try{data=await read(req)}catch{return reply(400)}
 if(path==='/login')return login(db,env,data);
 if(path==='/inbox'){
  const {id,status}=data||{};
  if(!Number.isSafeInteger(id)||id<=0||!['new','read','done','delete'].includes(status))return reply(400);
  const result=status==='delete'?await db.prepare('DELETE FROM reports WHERE id=?').bind(id).run():await db.prepare('UPDATE reports SET status=? WHERE id=?').bind(status,id).run();
  return result.meta.changes?reply(200,{ok:true}):reply(404);
 }
 const {kind,subject,details,version,token}=data||{};
 if(!['bug','idea'].includes(kind)||![[subject,90],[details,1500],[version,80],[token,2048]].every(([v,n])=>typeof v==='string'&&v.length<=n)||!subject.trim()||!details.trim()||!token)return reply(400);
 if(!await captcha(env,token,'yuteplus'))return reply(403);
 await schema(db);
 await db.prepare('INSERT INTO reports(kind,subject,details,version,created) VALUES(?,?,?,?,?)').bind(kind,subject.trim(),details.trim(),version.trim(),Date.now()).run();
 return reply(200,{ok:true});
}
export default {async fetch(req,env){try{return await handle(req,env)}catch{return reply(503)}}};
