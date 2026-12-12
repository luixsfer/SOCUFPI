'use strict'
// Uma fila por aba. Cada gravação exige a revisão que a aba leu.
const slug=document.body.dataset.course
const pathPlan='plans/'+slug
let activeId='',activeName='',revision=0,running=false,pending=null,failed=false,conflict=false
let lastGood='',started=false,reading=false,writing=null,pollTimer=0
let scheduleAt=0
let scheduleText='Base parcial do SIGAA · 12/12/2026'
const validSource=u=>/^https:\/\/(?:www\.)?(?:sigaa|sigadmin|sigrh|sipac)\.ufpi\.br\/sigaa\/public\/(?:docente\/disciplinas\.jsf\?siape=\d+|curso\/turmas\.jsf\?id=\d+&lc=pt_BR)$/.test(u)
function mergeSchedule(data){
 if(!data||!Array.isArray(data.rows)||!data.rows.length)return
 const date=new Date(data.at).toLocaleDateString('pt-BR',{timeZone:'America/Fortaleza'})
 const updates=new Map()
 for(const t of data.rows){
  if(!valid(t.slot)||!validSource(t.url))continue
  if(!updates.has(t.code))updates.set(t.code,new Map())
  updates.get(t.code).set(t.slot,t)
 }
 if(!updates.size)return
 scheduleAt=data.at
 for(let i=0;i<times.length;i++){
  const matches=updates.get(d[i][0])
  if(!matches)continue
  const old=times[i]
  // A consulta do curso prevalece sobre a referência por docente para o mesmo código.
  const providers=new Set([...matches.values()].map(t=>t.url.split('siape=')[1]))
  for(const o of old){
   if(data.kind!=='course'&&!providers.has(o.url?.split('siape=')[1]))continue
   if(o.sem[0]==='2027.1'&&!matches.has(o.code)&&!o.old){
    o.sem=o.sem.filter(x=>x!=='2027.1')
    if(!o.sem.length)o.sem=['Sem confirmação']
   }
  }
  const latest=[]
  for(const t of matches.values()){
   const prev=old.find(o=>!o.old&&o.code===t.slot)
   latest.push({...prev,code:t.slot,url:t.url,imported:!!data.manual,sem:['2027.1',...historyTerms(prev||{})]})
  }
  times[i]=latest.concat(old.filter(x=>x.old||!matches.has(x.code)))
 }
 orderSchedules()
 scheduleText=(data.manual?'Importação do curso':data.kind==='course'?'Consulta de turmas do curso':'Consulta parcial por docente')+' · '+date
}
// As ocorrências contam semestres distintos do mesmo horário, não o número de turmas.
const targetTerm='2027.1'
function historyTerms(o){
 return [...new Set((o.sem||[]).filter(x=>/^20\d\d\.[12]$/.test(x)&&x<targetTerm))].sort().reverse()
}
function orderSchedules(){
 for(const group of times){
  for(const o of group){
   const past=historyTerms(o)
   o.numTerms=past.length
   o.latest=past[0]||''
   if(past.length&&o.historyURL===undefined)o.historyURL=current(o)?'':o.url
  }
  group.sort((a,b)=>Number(current(b))-Number(current(a))||
   Number(!!b.latest)-Number(!!a.latest)||Number(!!a.old)-Number(!!b.old)||
   b.numTerms-a.numTerms||b.latest.localeCompare(a.latest))
 }
}
function storedState(){
 // Mantém o formato das versões anteriores. O filtro pertence somente à aba.
 return {...S,strict:false}
}
function available(o){
 if(current(o))return true
 return !S.strict&&!!o.latest&&(!o.old||S.archive)
}
function classOption(n,c){return options(n).find(o=>o.code===c)}
function labelFor(o,brief=false){
 if(!o)return 'Rever no SIGAA'
 if(o.manual)return 'Manual'
 if(current(o))return brief?targetTerm:(o.imported?'Importado':o.url.includes('/curso/turmas')?'Curso':'Docente')+' · '+targetTerm
 if(!o.latest)return 'Rever no SIGAA'
 const tag=o.old?'Cód. anterior':o.latest<'2023'?'Histórico antigo':'Histórico'
 return tag+' · '+o.latest
}
function cardTime(n,o){
 const active=S.plan[n]?classOption(n,S.plan[n]):o
 if(!active){
  if(S.strict&&times[n-1].some(x=>x.latest))return 'Histórico oculto pelo filtro'
  if(times[n-1].some(x=>x.old))return 'Ver código anterior'
  return 'Cadastrar horário'
 }
 const repeated=active.numTerms>1&&!current(active)
 return '<span class="slotCode">'+active.code+'</span><span class="slotSource">'+labelFor(active,true)+(repeated?' · '+active.numTerms+' sem.':'')+'</span>'
}
function sourceLink(url,text){
 return '<a target="_blank" rel="noopener noreferrer" href="'+url+'">'+text+'</a>'
}
function evidence(n,o){
 const past=historyTerms(o)
 if(!current(o)&&!past.length)return '<small>Este horário saiu da consulta. Confira a turma no SIGAA.</small>'
 const peak=Math.max(0,...times[n-1].filter(x=>!current(x)&&!!x.old===!!o.old).map(x=>x.numTerms))
 let msg=''
 if(current(o))msg=sourceLink(o.url,o.imported?'Consultar turmas no SIGAA':'Fonte de 2027.1')
 else{
  const first=past.length>1&&o.numTerms===peak
  msg='<strong class="recurrence">'+(past.length===1?'Registro isolado':(first?'Mais frequente':'Recorrente')+' · '+past.length+' semestres')+'</strong>'
  if(o.refCode)msg+=' · Código na fonte <b>'+o.refCode+'</b>'
  if(o.old)msg+=' · '+o.old+' (matriz anterior)'
  if(o.latest<'2023')msg+='<br>Último registro em '+o.latest+'. Confira se o horário mudou.'
 }
 let details=''
 if(past.length){
  const terms=past.map((sem,i)=>{
   const url=o.sources?.[sem]||(!i?o.historyURL:'')
   return url?sourceLink(url,sem+' ↗'):sem
  })
  details='<details class="terms"><summary>Ver semestres e fontes</summary><div>'+terms.join(' · ')+'</div></details>'
 }
 return '<div class="historyInfo">'+msg+details+'</div>'
}
function semesterHint(n){
 const group=times[n-1],hasTerm=group.some(o=>current(o))
 if(S.strict){
  if(!hasTerm&&S.plan[n]&&!current(classOption(n,S.plan[n])))return 'O filtro mantém o horário já escolhido. Desmarque para comparar com outras referências.'
  if(!hasTerm&&group.some(o=>o.latest))return 'Sem registro de 2027.1 nesta base. Desmarque o filtro para ver o histórico.'
  return 'Filtro ativo. Horários já escolhidos continuam no quadro.'
 }
 if(!group.some(o=>o.latest))return hasTerm?'Confira a turma antes da matrícula.':'Sem horário na base. Cadastre uma turma abaixo se souber o horário.'
 return (hasTerm?'':'Sem registro de 2027.1 nesta base. ')+'Use o histórico para simular. Os horários mais frequentes aparecem primeiro entre as referências.'
}
function coverage(){
 const count=times.filter(g=>g.some(o=>current(o))).length
 const noCurrent=times.filter(g=>!g.some(o=>current(o)))
 const extras=noCurrent.filter(g=>g.some(o=>o.latest&&(!o.old||S.archive))).length
 const text=S.strict?'Histórico oculto pelo filtro.':'Outras '+extras+' têm horários de semestres anteriores para simulação.'
 return scheduleText+' · Registros de 2027.1 em '+count+' de '+times.length+' disciplinas. '+text+' Confirme a turma no SIGAA.'
}
orderSchedules()

function badge(label,detail=''){
 $('saveBadge').textContent=label
 $('saving').textContent=detail||label
}
function hideWarning(){$('syncError').hidden=true}
function showWarning(msg,type='error'){
 const box=$('syncError')
 box.replaceChildren()
 box.hidden=false
 const p=document.createElement('span')
 p.textContent=msg
 box.append(p)
 function button(text,fn){const b=document.createElement('button');b.textContent=text;b.onclick=fn;box.append(b)}
 if(type==='conflict'){
  button('Abrir versão salva',()=>{if(confirm('Descartar as alterações desta aba e abrir a versão da conta?')){pending=null;location.reload()}})
 }else if(type==='session'){
  button('Entrar novamente',()=>{if(!pending||confirm('Exporte primeiro se quiser manter as alterações pendentes. Continuar?')){pending=null;location.replace('/'+slug)}})
 }else button('Tentar novamente',()=>started?flush():location.reload())
 if(started)button('Exportar minha cópia',backup)
}
function save(){
 if(!started)return
 pending=JSON.stringify(storedState())
 if(!conflict)void flush()
}
function flush(){
 if(running)return writing
 if(!pending||conflict)return Promise.resolve()
 running=true
 failed=false
 hideWarning()
 badge('Salvando…')
 writing=(async()=>{
  try{
   while(pending!==null){
    const raw=pending
    if(raw!==lastGood){
     const res=await Conta.api(pathPlan,{method:'PUT',body:JSON.stringify({rev:revision,state:JSON.parse(raw)}),keepalive:raw.length<50000})
     revision=res.rev
     lastGood=raw
    }
    if(pending===raw)pending=null
   }
   badge('✓ Salvo na conta','Salvo na conta de '+activeName+'. Entre com o mesmo usuário em outro dispositivo para continuar.')
  }catch(e){
   failed=true
   badge('Alterações pendentes')
   if(e.status===409){
    try{
     const latest=await Conta.api(pathPlan)
     if(JSON.stringify(latest.state)===pending){
      revision=latest.rev
      lastGood=pending
      pending=null
      failed=false
      badge('✓ Salvo na conta')
      return
     }
    }catch{}
    conflict=true
    showWarning('Outro dispositivo salvou uma versão diferente. Exporte esta cópia antes de recarregar.','conflict')
   }else if([401,403].includes(e.status)){
    conflict=true
    showWarning('Sessão encerrada ou conta trocada. Suas últimas alterações não foram salvas.','session')
   }else showWarning(e.status?e.message:'Sem conexão. Mantenha esta aba aberta ou exporte uma cópia.')
  }finally{running=false}
 })()
 return writing
}
async function leaveCourse(logout){
 if(running)await writing
 if(pending&&!conflict)await flush()
 if(pending)return notify('Resolva as alterações pendentes ou exporte uma cópia antes de sair.')
 if(logout)await Conta.exit()
 else location.assign('/Meu-Semestre-Lote.html')
}
function checkedState(v){
 if(!v)return fresh()
 if(v.course&&v.course!==(fresh().course||key))throw Error('Curso incompatível')
 if(slug==='civil'&&!v.course&&('requires' in v||'archive' in v))throw Error('Curso incompatível')
 // Guardar horários já escolhidos quando uma turma sair da consulta pública.
 for(const [k,code] of Object.entries(v.plan||{})){
  if(nums.includes(+k)&&valid(code)&&!times[k-1].some(o=>o.code===code)&&!v.manual?.[k]?.includes(code)){
   times[k-1].push({code,sem:['Sem confirmação'],numTerms:0,latest:'',url:document.body.dataset.source})
  }
 }
 return validate({...v,strict:false})
}
async function readChanges(){
 if(!started||reading||running||conflict||document.hidden)return
 if(pending){await flush();return}
 reading=true
 const when=revision
 try{
  const data=await Conta.api(pathPlan,{headers:{'X-Offers':'1','X-Schedule-At':String(scheduleAt)}})
  if(pending||running||when!==revision||!started)return
  if(data.rev>revision||data.schedules?.at>scheduleAt){
   if(openN||pickingMany||document.activeElement?.matches('input,textarea,select'))return
   const hasPlanChanges=data.rev>revision
   if(data.schedules?.at>scheduleAt)mergeSchedule(data.schedules)
   const keepFilter=S.strict
   S=checkedState(data.state)
   S.strict=keepFilter
   lastGood=JSON.stringify(storedState())
   revision=data.rev
   render()
   notify(hasPlanChanges?'Atualizado com as alterações de outro dispositivo.':'Novos dados do SIGAA carregados.')
  }
  badge(revision?'✓ Salvo na conta':'Conta conectada')
 }catch(e){
  if([401,403].includes(e.status)&&!pending)return location.replace('/'+slug)
  if(!pending)badge('Sem sincronização')
 }finally{reading=false}
}
async function bootPlanner(){
 try{
  activeName=await Conta.init()
  activeId=slug+'/'+activeName
  const data=await Conta.api(pathPlan,{headers:{'X-Offers':'1'}})
  mergeSchedule(data.schedules)
  S=checkedState(data.state)
  lastGood=JSON.stringify(storedState())
  revision=data.rev
  $('accountName').textContent=activeName
  $('profileBar').hidden=false
  $('planner').hidden=false
  $('loading').hidden=true
  badge(revision?'✓ Salvo na conta':'Conta conectada')
  go(0)
  started=true
  window.addEventListener('beforeunload',ev=>{if(pending||running){ev.preventDefault();ev.returnValue=''}})
  window.addEventListener('pageshow',ev=>{
   if(ev.persisted&&S.strict)strict(false)
  })
  window.addEventListener('online',readChanges)
  window.addEventListener('focus',readChanges)
  document.addEventListener('visibilitychange',readChanges)
  pollTimer=setInterval(readChanges,30000)
 }catch(e){
  if([401,403].includes(e.status))return location.replace('/'+slug)
  $('loading').textContent='Não foi possível carregar seu planejamento. Nenhum dado foi substituído.'
  showWarning('Verifique a conexão e tente de novo.')
 }
}
bootPlanner()
