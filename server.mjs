import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto'
import {readFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {promisify} from 'node:util'
import {refresh,readSchedules} from './sigaa.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
const pub=join(root,'public')
const courses=JSON.parse(readFileSync(join(root,'cursos.json'),'utf8'))
const token=()=>randomBytes(32).toString('hex')
const hash=x=>createHash('sha256').update(x).digest('hex')
const crypt=promisify(scrypt)
const derive=(password,salt)=>crypt(password,salt,64,{N:131072,r:8,p:1,maxmem:180*1024*1024})
const days=14*86400
const validUser=/^[a-z0-9][a-z0-9._-]{2,31}$/
const validCode=x=>typeof x==='string'&&x.length<=160&&x.split(' ').every(i=>/^[2-7]+(?:[MT][1-6]+|N[1-4]+)$/.test(i))
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
function validPlan(s,c){
 if(!obj(s)||typeof s.strict!=='boolean'||!obj(s.plan)||!obj(s.manual))return false
 const id=n=>Number.isInteger(n)&&n>=1&&n<=c.codes.length
 const list=v=>Array.isArray(v)&&v.every(id)&&v.length===new Set(v).size
 const dict=(v,test)=>obj(v)&&Object.entries(v).every(([k,a])=>String(+k)===k&&id(+k)&&test(a,+k))
 if(!list(s.done)||!list(s.ok)||!Array.isArray(s.busy)||!s.busy.every(x=>validCode(x)&&x.length===3))return false
 if(!dict(s.plan,(v,n)=>validCode(v)&&!s.done.includes(n))||!dict(s.manual,a=>Array.isArray(a)&&a.every(validCode)))return false
 if(c.key&&s.course!==c.key)return false
 if(c.key==='mat-2026')return typeof s.archive==='boolean'&&[s.ac,s.ace].every(x=>Number.isInteger(x)&&x>=0&&x<=9999)
 return !c.key||dict(s.requires,(a,n)=>list(a)&&!a.includes(n)&&c.unknown.includes(n))
}
function fail(status,message){throw Object.assign(new Error(message),{status})}
async function bodyOf(req){
 if(req.headers['content-type']?.split(';')[0]!=='application/json')fail(415,'Envie dados em JSON.')
 const chunks=[]
 let n=0
 for await(const chunk of req){
  if((n+=chunk.length)>131072)fail(413,'Arquivo grande demais. O limite é 128 KB.')
  chunks.push(chunk)
 }
 try{const b=JSON.parse(Buffer.concat(chunks).toString('utf8')); if(obj(b))return b}catch{}
 fail(400,'Dados inválidos.')
}
export function build({dir=resolve(process.env.DATA_DIR||join(root,'dados')),origin=process.env.PUBLIC_ORIGIN||'',prod=process.env.NODE_ENV==='production'}={}){
 if(prod&&!origin)throw Error('Configure PUBLIC_ORIGIN com a URL HTTPS do site.')
 if(origin&&(new URL(origin).origin!==origin||!origin.startsWith('https://')))throw Error('Use uma origem HTTPS sem barra no fim em PUBLIC_ORIGIN.')
 mkdirSync(dir,{recursive:true,mode:0o700})
 const db=new DatabaseSync(join(dir,'planos.sqlite'))
 db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;')
 db.exec([
  'CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, digest TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY,uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,csrf TEXT NOT NULL,expires INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS exp ON sessions(expires)',
  'CREATE TABLE IF NOT EXISTS plans(uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,course TEXT NOT NULL,rev INTEGER NOT NULL,content TEXT NOT NULL,modified INTEGER NOT NULL,PRIMARY KEY(uid,course))'
 ].join(';'))
 const sql=s=>db.prepare(s)
 const cookie=origin?'__Host-semestre':'semestre'
 const cookieValue=(v,life)=>cookie+'='+v+'; Path=/; SameSite=Lax; HttpOnly; Max-Age='+life+(origin?'; Secure':'')
 const memory=new Map()
 const fakeSalt=token()
 let signing=0
 function limit(key,cap){
  const time=Date.now()
  if(memory.size>5000)for(const [k,v] of memory)if(v.end<=time)memory.delete(k)
  let entry=memory.get(key)
  if(!entry||entry.end<=time){entry={count:0,end:time+600000};memory.set(key,entry)}
  if(++entry.count>cap)fail(429,'Muitas tentativas. Aguarde dez minutos e tente de novo.')
 }
 const assets=new Map(['index.html','login.js','login.css','conta.js','planner.js','Meu-Semestre-Lote.html',...Object.values(courses).map(c=>c.file)].map(name=>['/'+name,readFileSync(join(pub,name))]))
 const coursePaths=Object.fromEntries(Object.entries(courses).map(([key,c])=>['/'+c.file,key]))
 const server=createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','DENY')
  const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))}
  const redirect=path=>{res.writeHead(303,{Location:path});res.end()}
  try{
   if(!origin&&!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host||''))fail(403,'Configure a URL pública do site.')
   const path=new URL(req.url,'http://localhost').pathname
   const method=req.method
   if(path==='/health')return json(200,{ok:true})
   const raw=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||''
   const sid=hash(raw)
   const user=raw&&sql('SELECT u.id,u.name,s.csrf FROM sessions s JOIN users u ON s.uid=u.id WHERE s.sid=? AND s.expires>?').get(sid,Date.now())
   const session=()=>{if(!user)fail(401,'Sessão encerrada. Entre novamente.')}
   const protect=()=>{session();if(req.headers['x-session']!==user.csrf)fail(403,'Sua conta mudou em outra aba. Entre novamente.')}
   if(method!=='GET'){
    if(req.headers.origin!==(origin||'http://'+req.headers.host)||req.headers['x-app']!=='meu-semestre')fail(403,'Origem da solicitação inválida.')
   }
   if(['/api/login','/api/register'].includes(path)&&method==='POST'){
    const ip=req.socket.remoteAddress
    limit('ip:'+ip,120)
    const {name,password}=await bodyOf(req)
    const login=typeof name==='string'?name.trim().toLowerCase():''
    if(!validUser.test(login))fail(400,'Escolha um usuário de 3 a 32 caracteres, começando com letra ou número.')
    if(typeof password!=='string'||password.length<10||password.length>128)fail(400,'A senha deve ter entre 10 e 128 caracteres.')
    limit('user:'+login,12)
    if(signing>=2)fail(503,'Servidor ocupado. Tente de novo em alguns segundos.')
    const create=path==='/api/register'
    const old=sql('SELECT * FROM users WHERE name=?').get(login)
    const salt=create?token():(old?.salt||fakeSalt)
    let digest
    signing++
    try{digest=await derive(password,salt)}finally{signing--}
    let uid=old?.id
    if(create){
     const result=sql('INSERT OR IGNORE INTO users(name,salt,digest) VALUES(?,?,?)').run(login,salt,digest.toString('hex'))
     if(!result.changes)fail(409,'Esse usuário já existe. Escolha outro ou entre na sua conta.')
     uid=result.lastInsertRowid
    }else if(!old||!timingSafeEqual(digest,Buffer.from(old.digest,'hex')))fail(401,'Usuário ou senha incorretos.')
    memory.delete('user:'+login)
    const v=token()
    sql('DELETE FROM sessions WHERE sid=? OR expires<=?').run(sid,Date.now())
    sql('INSERT INTO sessions VALUES(?,?,?,?)').run(hash(v),uid,token(),Date.now()+days*1000)
    res.setHeader('Set-Cookie',cookieValue(v,days))
    return json(200,{ok:true})
   }
   if(path==='/api/me'&&method==='GET'){
    session()
    return json(200,{name:user.name,csrf:user.csrf})
   }
   if(path==='/api/logout'&&method==='POST'){
    protect()
    sql('DELETE FROM sessions WHERE sid=?').run(sid)
    res.setHeader('Set-Cookie',cookieValue('',0))
    return json(200,{ok:true})
   }
   const m=path.match(/^\/api\/plans\/([a-z]+)$/)
   if(m&&Object.hasOwn(courses,m[1])){
    protect()
    const k=m[1],c=courses[k]
    if(method==='GET'){
     const row=sql('SELECT * FROM plans WHERE uid=? AND course=?').get(user.id,k)
     const response={rev:row?.rev||0,state:row?JSON.parse(row.content):null,modified:row?.modified||0}
     if(req.headers['x-offers']==='1'){
      const schedule=readSchedules(dir,k)
      if(schedule&&String(schedule.at)!==req.headers['x-schedule-at'])response.schedules=schedule
     }
     return json(200,response)
    }
    if(method==='PUT'){
     const {rev,state}=await bodyOf(req)
     if(!Number.isSafeInteger(rev)||rev<0||!validPlan(state,c))fail(400,'Não foi possível validar as alterações.')
     if(!sql('SELECT 1 FROM sessions WHERE sid=? AND expires>?').get(sid,Date.now()))fail(401,'Sua sessão expirou.')
     const now=Date.now(),data=JSON.stringify(state)
     const result=rev===0?
      sql('INSERT OR IGNORE INTO plans VALUES(?,?,1,?,?)').run(user.id,k,data,now):
      sql('UPDATE plans SET content=?,modified=?,rev=rev+1 WHERE uid=? AND course=? AND rev=?').run(data,now,user.id,k,rev)
     if(!result.changes)fail(409,'Há uma versão mais recente em outro dispositivo.')
     return json(200,{rev:rev+1,modified:now})
    }
   }
   if(method!=='GET')fail(405,'Método não permitido.')
   let file=path==='/'?'/index.html':path
   if(Object.hasOwn(courses,path.slice(1)))file='/'+courses[path.slice(1)].file
   if(!assets.has(file))fail(404,'Página não encontrada.')
   if(file.endsWith('.html')){
    if(file==='/index.html'&&user)return redirect('/Meu-Semestre-Lote.html')
    if(file!=='/index.html'&&!user)return redirect('/index.html'+(coursePaths[file]?'?curso='+coursePaths[file]:''))
   }
   const isCourse=Object.hasOwn(coursePaths,file)
   res.setHeader('Content-Security-Policy',"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'"+(isCourse?" 'unsafe-inline'":""))
   res.setHeader('Content-Type',(file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript')+'; charset=utf-8')
   res.end(assets.get(file))
  }catch(e){
   if(!e.status)console.error('Erro interno',e.code||e.name)
   if(!res.headersSent)json(e.status||500,{error:e.status?e.message:'Erro no servidor. Tente novamente.'})
   else res.end()
  }
 })
 server.on('close',()=>db.close())
 return {server,dir}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const {server,dir}=build(), port=Number(process.env.PORT||3000)
 server.on('error',e=>{
  console.error(e.code==='EADDRINUSE'?'A porta já está em uso. Se o planejador já estiver aberto, use a janela existente.':e.message)
  process.exitCode=1
 })
 server.listen(port,process.env.PUBLIC_ORIGIN?'0.0.0.0':'127.0.0.1',()=>{
  console.log('Meu semestre | '+(process.env.PUBLIC_ORIGIN||'http://127.0.0.1:'+port))
  if(process.argv.includes('--open')&&process.platform==='win32'&&!process.env.PUBLIC_ORIGIN){
   const open=spawn('explorer.exe',['http://127.0.0.1:'+port+'/'],{windowsHide:true,stdio:'ignore'})
   open.on('error',()=>console.log('Abra o endereço acima no navegador.'))
   open.unref()
  }
  if(process.env.SIGAA_AUTO!=='0'){
   const update=()=>refresh(dir).catch(e=>console.error('Consulta ao SIGAA indisponível.',e.message))
   update()
   setInterval(update,12*3600*1000).unref()
  }
 })
}
