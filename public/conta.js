'use strict'
const Conta=(()=>{
 let csrf='',user=''
 async function api(path,options={}){
  if(location.protocol==='file:'){location.replace('index.html');throw Error('Abra o site pelo servidor.')}
  const r=await fetch('/api/'+path,{method:options.body?'POST':'GET',signal:AbortSignal.timeout(15000),cache:'no-store',...options,headers:{'X-App':'meu-semestre','Content-Type':'application/json','X-Session':csrf,...options.headers}})
  const data=await r.json()
  if(!r.ok)throw Object.assign(new Error(data.error||'O servidor não respondeu.'),{status:r.status})
  return data
 }
 async function init(){
  const me=await api('me')
  user=me.name
  csrf=me.csrf
  return user
 }
 async function exit(){
  try{await api('logout',{body:'{}'})}
  catch(e){if(![401,403].includes(e.status)){alert('Sem conexão para sair da conta. Tente novamente.');return}}
  if('BroadcastChannel' in window){
   const bc=new BroadcastChannel('ufpi-auth')
   bc.postMessage('sair')
   bc.close()
  }
  location.replace('/')
 }
 async function menu(){
  try{
   const name=await init()
   document.getElementById('account').textContent=name
   document.getElementById('leave').onclick=exit
   document.querySelectorAll('[data-course]').forEach(b=>b.onclick=()=>location.assign('/'+b.dataset.course))
   const target=Array.from(document.querySelectorAll('[data-course]')).find(b=>b.dataset.course===location.hash.slice(1))
   if(target)return location.replace('/'+target.dataset.course)
   document.getElementById('courseRoot').hidden=false
   document.getElementById('loading').hidden=true
  }catch(e){
   if(e.status===401)return location.replace('/')
   document.getElementById('loading').textContent='Falha ao abrir sua conta. Recarregue a página para tentar novamente.'
  }
 }
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 if('BroadcastChannel' in window){
  const bc=new BroadcastChannel('ufpi-auth')
  bc.onmessage=()=>location.replace('/')
 }
 if(document.getElementById('courseRoot'))menu()
 return {api,init,exit}
})()
