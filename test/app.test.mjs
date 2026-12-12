import {Readable} from 'node:stream'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {createContext,runInContext} from 'node:vm'
import {build} from '../server.mjs'
import {formQuery,parseCourse,parseTeacher,importCSV,readSchedules} from '../sigaa.mjs'

const load=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const courses=JSON.parse(load('cursos.json'))
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function eventually(done){
 for(let i=0;i<120;i++){if(done())return;await pause(12)}
 assert.fail('Tempo excedido aguardando sincronização')
}
test('Consulta pública separa período, código, turma cancelada e blocos de um mesmo horário',()=>{
 const fields='<form name="busca" action="/sigaa/public/curso/turmas.jsf"><input name="view" type="hidden" value="abc&amp;1"><input name="busca:ano" value="2027"><select name="busca:periodo"><option value="1" selected>1</option></select><input name="buscar" type="submit" value="Buscar"></form>'
 const form=formQuery(fields)
 assert.equal(form.params.get('view'),'abc&1')
 assert.equal(form.params.get('busca:ano'),'2027')
 assert.equal(form.params.get('busca:periodo'),'1')
 const page='<h2>Turmas</h2><table><tr><td>DES0008 - Resistência dos materiais</td></tr><tr><td>01</td><td>2T3 35T34</td></tr><tr><td>02</td><td>24T56</td><td>Cancelada</td></tr><tr><td>ABC9999 - Outra matéria</td></tr><tr><td>1</td><td>35M56</td></tr></table>'
 const res=parseCourse(fields+page,courses.civil,form)
 assert.equal(res.length,1)
 assert.equal(res[0].slot,'2T3 35T34')
 assert.equal(parseCourse(fields.replace('2027','2026')+page,courses.civil,form).length,0)
 const prof='<table><tr><th>2027.1</th></tr><tr><td>DCO0073</td><td>Materiais de Construção I</td><td>60h</td><td>24M56</td></tr><tr><th>2026.2</th></tr><tr><td>DCO0073</td><td>Materiais de Construção I</td><td>60h</td><td>35T56</td></tr></table>'
 assert.deepEqual(parseTeacher(prof,'docente').map(o=>o.slot),['24M56'])
})
test('Importação por curso não apaga horários anteriores em caso de erro',t=>{
 const dir=mkdtempSync(join(tmpdir(),'meu-semestre-data-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const csv='periodo;codigo;horario\n2027.1;DES0008;2T3 35T34'
 assert.equal(importCSV(dir,'civil',csv),1)
 assert.throws(()=>importCSV(dir,'civil',csv.replace('2027.1','2026.1')))
 assert.throws(()=>importCSV(dir,'civil',csv.replace('DES0008','INVALIDO')))
 assert.equal(readSchedules(dir,'civil').rows[0].slot,'2T3 35T34')
 assert.equal(readSchedules(dir,'matematica'),null)
})
test('Contas, oito planejadores, concorrência e persistência',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'meu-semestre-test-'))
 let server,base
 async function start(){
  server=build({dir,prod:false,origin:''}).server
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  base='http://127.0.0.1:'+server.address().port
 }
 const close=async()=>{const event=once(server,'close');server.close();server.closeAllConnections();await event}
 await start()
 t.after(async()=>{if(server.listening)await close();rmSync(dir,{recursive:true,force:true})})
 async function handle(path,op){
   if(!process.env.TEST_IN_PROCESS)return fetch(base+path,op)
   const req=Readable.from(op.body?[Buffer.from(op.body)]:[])
   Object.assign(req,{method:op.method||'GET',url:path,socket:{remoteAddress:'127.0.0.1'},headers:{host:new URL(base).host,...Object.fromEntries(new Headers(op.headers))}})
   const h=new Headers()
   let result,status=200
   const res={setHeader(k,v){h.set(k,v)},writeHead(n,headers){status=n;for(const [k,v] of Object.entries(headers))h.set(k,v)},end(data){result=new Response(data,{status,headers:h})}}
   await server.listeners('request')[0](req,res)
   return result
 }
 const client=()=>{
  let cookie='',csrf=''
  async function req(path,options={}){
   const headers={origin:base,cookie,'x-app':'meu-semestre','content-type':'application/json','x-session':csrf,...Object.fromEntries(new Headers(options.headers))}
   const r=await handle(path,{redirect:'manual',...options,headers})
   if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
   return r
  }
  const post=(path,body,method='POST',headers={})=>req('/api/'+path,{method,body:JSON.stringify(body),headers})
  const get=async path=>(await req('/api/'+path)).json()
  async function auth(name,action='register'){
   const a=await post(action,{name,password:'teste-temporario-271'})
   assert.equal(a.status,200,await a.text())
   assert.match(a.headers.get('set-cookie'),/HttpOnly/)
   csrf=(await get('me')).csrf
  }
  return {req,post,get,auth}
 }
 const a=client(),b=client(),other=client()
 assert.equal((await a.req('/')).status,200)
 assert.match(await (await a.req('/')).text(),/Entrar na sua conta/)
 for(const c of Object.values(courses))assert.equal((await a.req('/'+c.file)).status,303)
 assert.equal((await a.req('/api/plans/civil')).status,401)
 assert.equal((await a.req('/dados/planos.sqlite')).status,404)
 assert.equal((await a.post('register',{name:'x',password:'curta'})).status,400)
 const nodes={}
 const document={getElementById:k=>nodes[k]??={setAttribute(){},value:''}}
 let landing
 const login=createContext({fetch:a.req,document,location:{protocol:'http:',search:'?curso=civil',replace(k){landing=k}},URLSearchParams,AbortSignal})
 runInContext(load('public/login.js'),login)
 nodes.signUp.onclick()
 document.getElementById('user').value='inscricao'
 nodes.pass.value='teste-temporario-271'
 nodes.check.value='diferente'
 await nodes.form.onsubmit({preventDefault(){}})
 assert.match(nodes.warning.textContent,/coincidem/)
 nodes.check.value=nodes.pass.value
 await nodes.form.onsubmit({preventDefault(){}})
 assert.equal(landing,'/civil')
 assert.equal((await a.get('me')).name,'inscricao')
 await a.auth('conta_a')
 assert.equal((await b.post('login',{name:'conta_a',password:'senha-incorreta-test'})).status,401)
 await b.auth('conta_a','login')
 await other.auth('conta_b')
 assert.equal((await b.post('plans/civil',{},'PUT',{'origin':'https://example.invalid'})).status,403)
 assert.equal((await b.post('plans/civil',{},'PUT',{'x-session':'stale'})).status,403)
 assert.equal((await b.post('plans/civil',{state:{},rev:0},'PUT')).status,400)
 const menu=await (await a.req('/Meu-Semestre-Lote.html')).text()
 assert.equal((menu.match(/data-course="/g)||[]).length,8)
 async function open(client,k){
  const html=await (await client.req('/'+courses[k].file)).text()
  const elements={}
  const ctx=new Proxy({measureText:t=>({width:String(t).length*10})},{get:(obj,k)=>obj[k]||(()=>{})})
  const element=()=>({getBoundingClientRect:()=>({top:90,bottom:250}),scrollIntoView(){},getContext:()=>ctx,setAttribute(){},toDataURL(){return 'data:image/png,'},textContent:'',innerHTML:'',hidden:false,style:{},dataset:{},classList:{toggle(){},add(){},remove(){}},querySelector:v=>v==='.scroll'?{}:null,focus(){},append(){},appendChild(){},addEventListener(){},replaceChildren(){}})
  const document={body:element(),getElementById(id){return id==='courseRoot'?null:(elements[id]??=element())},querySelector:element,createElement:element,addEventListener(){}}
  document.body.dataset={course:k,source:courses[k].url}
  const window={matchMedia:()=>({matches:false}),scrollTo(){},addEventListener(){}}
  const scope=createContext({console,document,window,location:{protocol:'http:',replace(){throw Error('Redirecionamento inválido')}},fetch:client.req,AbortSignal,clearTimeout(){},setTimeout(){},setInterval(){},confirm:()=>true})
  const run=src=>runInContext(src,scope)
  run(html.split('<script>')[1].split('</script>')[0])
  run(load('public/conta.js'))
  await run(load('public/planner.js'))
  assert.equal(run('started'),true,k+' não iniciou')
  assert.equal(run('S.strict'),false)
  // O filtro de horários é temporário, inclusive ao carregar um plano antigo.
  assert.equal(run('!!checkedState({...fresh(),strict:true}).strict'),false)
  assert.doesNotMatch(run("strictBox()"),/data-filter=term\s+checked/)
  assert.equal(run('historyTerms({sem:["2026.1","2026.1","2025.2","2027.1","Sem confirmação"]}).length'),2)
  assert.equal(run('times.every(g=>g.every((o,i)=>!i||(current(g[i-1])||!current(o))&&(current(g[i-1])!==current(o)||g[i-1].numTerms>=o.numTerms)))'),true)
  assert.equal(run('times.some(g=>g.some(o=>!current(o)&&available(o)))'),true)
  assert.equal(run("times.every(g=>g.every(o=>!o.numTerms||o.latest<'2027.1'))"),true)
  run('strict(true)')
  assert.equal(run('times.flat().filter(available).every(current)'),true)
  assert.match(run('strictBox()'),/data-filter=term\s+checked/)
  assert.equal(run('storedState().strict'),false)
  assert.equal(run('pending'),null)
  run('strict(false)')
  if(k==='civil'){
   run('show(28)')
   assert.match(elements.overlay.innerHTML,/Mais frequente · 4 semestres/)
   assert.match(elements.overlay.innerHTML,/46M34/)
   assert.match(elements.overlay.innerHTML,/2024\.2 ↗/)
   run('strict(true)')
   assert.doesNotMatch(elements.overlay.innerHTML,/46M34/)
   run('strict(false);show(43)')
   assert.match(elements.overlay.innerHTML,/Registro isolado/)
   run('closePanel()')
  }
  if(k==='matematica'){
   assert.equal(run('times[19].every(o=>o.old==="DMA0070"&&!current(o))'),true)
   assert.equal(run('times[19].some(available)'),false)
   assert.equal(run('S.archive=true;times[19].some(available)'),true)
   run('S.archive=false')
  }
  assert.equal(run('times.length'),courses[k].codes.length)
  assert.ok(run('coverage()').includes('2027.1'))
  assert.match(elements.content.innerHTML,/class="card/)
  run('go(1);go(2);go(3);go(0);show(1);closePanel()')
  return run
 }
 let first
 for(const k of Object.keys(courses)){
  const run=await open(a,k)
  if(k==='civil')first=run
  run("toggle(1);toggle(2);reserve('7N4')")
  await eventually(()=>run('!running'))
  assert.equal(run('pending'),null,k)
  const saved=await b.get('plans/'+k)
  assert.deepEqual(saved.state.done,[1,2])
  assert.deepEqual(saved.state.busy,['7N4'])
  assert.equal((await other.get('plans/'+k)).state,null)
 }

 // Simula uma conta gravada por uma versão anterior com o filtro marcado.
 const prior=await a.get('plans/eletrica')
 assert.equal((await a.post('plans/eletrica',{rev:prior.rev,state:{...prior.state,strict:true}},'PUT')).status,200)
 const older=await open(b,'eletrica')
 assert.equal(older('S.done.join()'),'1,2')
 older('strict(true);reserve("7N3")')
 await eventually(()=>older('!running'))
 assert.equal(older('S.strict'),true)
 assert.equal((await b.get('plans/eletrica')).state.strict,false)
 const reopened=await open(b,'eletrica')
 assert.equal(reopened('S.busy.includes("7N3")'),true)
 // Inclui os horários históricos e mantém a origem na imagem e no PDF.
 const demo=await open(other,'arquitetura')
 demo('planPeriod(1);go(1)')
 await eventually(()=>demo('!running'))
 assert.equal(demo('planned().some(n=>!current(classOption(n,S.plan[n])))'),true)
 assert.equal(demo('weekData.ops.some(a=>a[0]===1&&String(a[3]).includes("Histórico"))'),true)
 assert.equal(demo('planned().every(n=>!clash(n,S.plan[n]))'),true)
 const sticky=demo('JSON.stringify(S.plan)')
 demo('strict(true)')
 assert.equal(demo('JSON.stringify(S.plan)'),sticky)
 const demo2=await open(other,'arquitetura')
 assert.equal(demo2('JSON.stringify(S.plan)'),sticky)
 const probe=await open(other,'civil')
 importCSV(dir,'civil','periodo;codigo;horario\n2027.1;DCO0054;7N34')
 await probe("readChanges()")
 assert.equal(probe("options(1)[0].code"),'7N34')
 probe("pick(1,0); go(1); go(0); reserve('7N3')")
 await eventually(()=>probe('!running'))
 assert.equal(probe('S.plan[1]'),'7N34')
 assert.equal(probe('S.busy.length'),0)
 importCSV(dir,'civil','periodo;codigo;horario\n2027.1;DCO0054;4M34')
 const restored=await open(other,'civil')
 assert.equal(restored('S.plan[1]'),'7N34')
 assert.equal(restored('options(1).some(o=>o.code==="7N34"&&current(o))'),false)
 const remote=await open(b,'civil')
 assert.deepEqual(JSON.parse(remote('JSON.stringify(S.done)')),[1,2])
 remote("toggle(3)")
 await eventually(()=>remote('!running'))
 await first('readChanges()')
 assert.equal(first('paid(3)'),true)
 remote("toggle(4)")
 await eventually(()=>remote('!running'))
 first("toggle(5)")
 await eventually(()=>first('!running'))
 assert.equal(first('conflict'),true)
 assert.deepEqual((await b.get('plans/civil')).state.done,[1,2,3,4])
 assert.equal((await a.post('logout',{})).status,200)
 assert.equal((await a.req('/api/plans/civil')).status,401)
 assert.equal((await b.req('/api/plans/civil')).status,200)
 await close()
 await start()
 const after=client()
 await after.auth('conta_a','login')
 assert.deepEqual((await after.get('plans/civil')).state.done,[1,2,3,4])
 assert.deepEqual((await after.get('plans/eletrica')).state.done,[1,2])
})
