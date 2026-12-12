// Consulta pública, sem dados dos usuários. Não tenta resolver desafios de acesso.
import {readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
const root=fileURLToPath(new URL('.',import.meta.url))
const courses=JSON.parse(readFileSync(join(root,'cursos.json'),'utf8'))
const teachers=JSON.parse(readFileSync(join(root,'docentes.json'),'utf8'))
const codes=new Set(Object.values(courses).flatMap(c=>c.codes))
const target='2027.1'
const extract=s=>s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim()
const norm=s=>s.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
const attr=tag=>{
 const props={}
 for(const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)){
  props[m[1].toLowerCase()]=(m[2]??m[3]??m[4]).replace(/&amp;/g,'&').replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(Number(n)))
 }
 return props
}
const rows=html=>Array.from(html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi),m=>Array.from(m[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi),c=>norm(extract(c[1])))).filter(a=>a.length)
const period=t=>t.match(/\b(20\d\d)\s*[./-]\s*([1-4])\b(?![./-]\d)/)?.slice(1).join('.')
const blocks=/\b[2-7]+(?:[MT][1-6]+|N[1-4]+)\b/g
function schedule(cells){
 for(const cell of cells){
  const parts=cell.match(blocks)
  if(parts&&parts.length<=10&&parts.join(' ').length<=160&&!/\b[1-7]+[MTN][0-9]+\b/.test(cell.replace(blocks,'')))return [...new Set(parts)].join(' ')
 }
 return ''
}
function codeIn(s){
 const v=s.match(/(?:^|\s)([A-Z]{1,12}(?:\/[A-Z]{1,9})?\d{2,8}|\d{6})(?=\s|$|[-–:])/)
 return v?.[1]||''
}
function list(map,code,slot,url){
 if(code&&slot&&codes.has(code))map.set(code+' '+slot,{code,slot,url})
}
export function parseTeacher(html,url){
 const out=new Map()
 let active=false
 for(const cells of rows(html)){
  const text=cells.join(' ')
  const sem=period(text)
  if(sem&&cells.length<=2){active=sem===target;continue}
  if(!active||cells.length<3)continue
  list(out,codeIn(cells[0]),schedule(cells.slice(1)),url)
 }
 return [...out.values()]
}
export function formQuery(html){
 for(const m of html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form\s*>/gi)){
  const fields=Array.from(m[2].matchAll(/<input\b[^>]*>/gi),x=>attr(x[0])).filter(f=>f.name)
  const year=fields.find(f=>/ano/i.test(f.name)&&f.type!=='hidden')||fields.find(f=>(!f.type||f.type==='text')&&(/^20\d\d$/.test(f.value)||f.maxlength==='4'))
  const sels=Array.from(m[2].matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi),x=>({...attr(x[1]),options:x[2]}))
  const per=sels.find(x=>/period|semest/i.test(x.name))||sels.find(x=>/value=["']?1\b/i.test(x.options))
  if(!year||!per?.name)continue
  const submit=fields.filter(x=>x.type==='submit').sort((a,b)=>Number(/busca|consulta|pesquisa/i.test(b.value))-Number(/busca|consulta|pesquisa/i.test(a.value)))[0]
  const form=attr(m[1]),params=new URLSearchParams()
  for(const f of fields)if(f.type==='hidden')params.append(f.name,f.value||'')
  if(form.name&&!params.has(form.name))params.set(form.name,form.name)
  params.set(year.name,'2027')
  params.set(per.name,'1')
  if(submit)params.set(submit.name,submit.value||'Buscar')
  return {params,action:form.action,year:year.name,per:per.name}
 }
 throw Error('Formulário de ano e período não identificado')
}
function selectedTerm(html,form){
 const year=Array.from(html.matchAll(/<input\b[^>]*>/gi),x=>attr(x[0])).some(a=>a.name===form.year&&a.value==='2027')
 const per=Array.from(html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)).some(m=>attr(m[1]).name===form.per&&Array.from(m[2].matchAll(/<option\b[^>]*>/gi)).some(x=>/\bselected\b/i.test(x[0])&&attr(x[0]).value==='1'))
 return year&&per
}
export function parseCourse(html,c,form={}){
 const out=new Map()
 const accepted=new Set(c.codes)
 const head=norm(extract(html))
 if(!/TURMAS?/.test(head))return []
 const term=selectedTerm(html,form)||/\b(?:TURMAS|PERIODO|SEMESTRE|OFERTA|ANO)\b[^0-9]{0,50}2027\s*[./-]\s*1\b/.test(head)
 let active=term,code=''
 for(const cells of rows(html)){
  const text=cells.join(' ')
  const sem=period(text)
  if(sem&&cells.length<=2&&!codeIn(text)){active=sem===target;code='';continue}
  const next=codeIn(cells[0])||cells.flatMap(x=>[codeIn(x)]).find(x=>x&&codes.has(x))||codeIn(text)
  if(next)code=next
  else if(cells.length===1&&/^[A-Z0-9/]+\s*[-–]/.test(text)&&!schedule(cells))code=''
  if(!accepted.has(code)||!(sem?sem===target:active))continue
  if(/\b(CANCELADA|EXCLUIDA|REMOVIDA|INATIVA)\b/.test(text))continue
  list(out,code,schedule(cells),c.url)
 }
 return [...out.values()]
}
const base='https://sigaa.ufpi.br'
async function request(url,jar,post,hop=0){
 const u=new URL(url)
 if(u.origin!==base||!u.pathname.startsWith('/sigaa/public/')||hop>3)throw Error('Redirecionamento fora da consulta pública')
 const headers={'User-Agent':'MeuSemestreUFPI/1.0 (consulta publica de horarios)','Accept-Language':'pt-BR'}
 if(jar.size)headers.Cookie=[...jar].map(([k,v])=>k+'='+v).join('; ')
 const r=await fetch(u,{headers,method:post?'POST':'GET',body:post,redirect:'manual',signal:AbortSignal.timeout(14000)})
 for(const line of r.headers.getSetCookie()){
  const pair=line.split(';')[0],i=pair.indexOf('=')
  if(i>0)jar.set(pair.slice(0,i),pair.slice(i+1))
 }
 if([301,302,303,307,308].includes(r.status)&&r.headers.get('location')){
  await r.body?.cancel()
  return request(new URL(r.headers.get('location'),u),jar,[307,308].includes(r.status)?post:undefined,hop+1)
 }
 if(!r.ok){await r.body?.cancel();throw Error('HTTP '+r.status)}
 const a=await r.arrayBuffer()
 if(a.byteLength>12000000)throw Error('Resposta excessiva')
 const enc=/8859|1252/i.test(r.headers.get('content-type')||'')?'windows-1252':'utf-8'
 const html=new TextDecoder(enc).decode(a)
 if(/confirme que voc[eê] (?:n[aã]o )?[eé] (?:um )?rob|<div[^>]+class=["']g-recaptcha/i.test(html))throw Error('Verificação manual exigida')
 return html
}
async function courseSchedule(c){
 const jar=new Map()
 const html=await request(c.url,jar)
 const form=formQuery(html)
 const action=new URL(form.action||c.url,c.url)
 if(!action.pathname.startsWith('/sigaa/public/curso/turmas.jsf'))throw Error('Página de turmas indisponível')
 const result=await request(action,jar,form.params)
 const data=parseCourse(result,c,form)
 if(!data.length)throw Error('Sem horários de 2027.1 reconhecidos')
 return data
}
function read(dir,key){
 try{return JSON.parse(readFileSync(join(dir,key+'.json'),'utf8'))}catch{return null}
}
function put(dir,key,obj){
 const dest=join(dir,key+'.json')
 const tmp=dest+'.'+process.pid+'.tmp'
 writeFileSync(tmp,JSON.stringify(obj))
 renameSync(tmp,dest)
}
export function readSchedules(dir,k){
 if(!Object.hasOwn(courses,k))return null
 return read(dir,'sigaa-'+k)
}
let busy=false
export async function refresh(dir,force=false){
 if(busy)return
 busy=true
 const misses=[]
 try{
  mkdirSync(dir,{recursive:true})
  const last=read(dir,'consulta')?.at||0
  if(!force&&Date.now()-last<11*3600*1000)return
  put(dir,'consulta',{at:Date.now()})
  for(const [k,c] of Object.entries(courses)){
   try{
    const data=await courseSchedule(c)
    put(dir,'sigaa-'+k,{kind:'course',at:Date.now(),rows:data})
    console.log(k,data.length,'horários do curso')
   }catch(e){
    console.log(k,e.message)
    misses.push(k)
    if(/HTTP (403|429)|Verificação manual/.test(e.message))return
    if(misses.length===2&&/fetch failed/.test(e.message))return
   }
   await wait(1100)
  }
  if(!misses.length||process.env.SIGAA_DOCENTES==='0')return
  const old=read(dir,'docentes')||{}
  if(!force&&Date.now()-(old.at||0)<6*86400000)return
  const found=new Map()
  let errors=0,seen=0
  for(const id of teachers){
   if(!/^\d+$/.test(id))continue
   const url=base+'/sigaa/public/docente/disciplinas.jsf?siape='+id
   try{
    const html=await request(url,new Map())
    if(!/Disciplinas Ministradas/i.test(extract(html)))throw Error('Sem tabela pública')
    for(const t of parseTeacher(html,url))list(found,t.code,t.slot,url)
    errors=0
    seen++
   }catch(e){
    if(/HTTP (403|429)|Verificação manual/.test(e.message)||++errors>=4)break
   }
   await wait(1400)
  }
  if(seen)put(dir,'docentes',{at:Date.now(),seen})
  for(const k of misses){
   if(readSchedules(dir,k)?.kind==='course')continue
   const data=[...found.values()].filter(t=>courses[k].codes.includes(t.code))
   if(data.length){
    const prev=readSchedules(dir,k)
    if(prev&&seen<teachers.length)for(const row of prev.rows)if(!data.some(x=>x.code===row.code&&x.slot===row.slot))data.push(row)
    put(dir,'sigaa-'+k,{kind:'teacher',at:Date.now(),rows:data})
    console.log(k,data.length,'horários por docente')
   }
  }
 }finally{busy=false}
}
export function importCSV(dir,k,content){
 if(!Object.hasOwn(courses,k))throw Error('Curso desconhecido.')
 const c=courses[k]
 const lines=content.replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(a=>a.split(';').map(s=>s.trim().replace(/^"|"$/g,'')))
 const fields=lines.shift().map(norm)
 if(fields.join(';')!=='PERIODO;CODIGO;HORARIO')throw Error('Cabeçalho esperado: periodo;codigo;horario')
 const data=new Map()
 for(const [i,item] of lines.entries()){
  const [term,code,slot]=item
  if(item.length!==3||term!==target||!c.codes.includes(code)||!slot||slot!==schedule([slot]))throw Error('Verifique o período, o código e o horário na linha '+(i+2)+'. Nada foi importado.')
  list(data,code,slot,c.url)
 }
 if(!data.size)throw Error('Nenhum horário informado.')
 mkdirSync(dir,{recursive:true})
 const old=readSchedules(dir,k),replaced=new Set([...data.values()].map(t=>t.code))
 if(old?.kind==='course')for(const t of old.rows)if(!replaced.has(t.code))list(data,t.code,t.slot,c.url)
 put(dir,'sigaa-'+k,{kind:'course',at:Date.now(),rows:[...data.values()],manual:true})
 return data.size
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const dir=resolve(process.env.DATA_DIR||join(root,'dados'))
 if(process.argv[2]==='importar'){
  const k=process.argv[3]
  console.log(importCSV(dir,k,readFileSync(process.argv[4],'utf8')),'horários na base do curso')
 }else await refresh(dir,true)
 for(const [k,c] of Object.entries(courses))console.log(c.course,readSchedules(dir,k)?.rows?.length||'Base inicial')
}
