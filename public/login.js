'use strict'
const el=id=>document.getElementById(id)
let create=false
const local=location.protocol==='file:'
const dest=new URLSearchParams(location.search).get('curso')||''
function switchForm(v){
 create=v
 el('signUp').setAttribute('aria-pressed',v)
 el('signIn').setAttribute('aria-pressed',!v)
 el('repeat').hidden=el('hint').hidden=!v
 el('check').required=v
 el('pass').autocomplete=v?'new-password':'current-password'
 el('pass').placeholder=v?'Pelo menos 10 caracteres':'Sua senha'
 el('pass').value=el('check').value=''
 el('pass').type='password'
 el('see').textContent='Mostrar'
 el('see').setAttribute('aria-label','Mostrar senha')
 el('title').textContent=v?'Crie sua conta':'Entrar na sua conta'
 el('intro').textContent=v?'Use a mesma conta para acessar todos os seus cursos.':'Acesse seu planejamento no celular ou no computador.'
 el('submit').textContent=v?'Criar conta':'Entrar'
 el('warning').textContent=local?'Para entrar, extraia o ZIP e execute Iniciar.cmd. Abra o endereço indicado. Um HTML isolado não se conecta ao banco de dados.':''
 if(local)for(const x of document.querySelectorAll('input,#submit'))x.disabled=true
}
el('see').onclick=()=>{
 const show=el('pass').type==='password'
 el('pass').type=show?'text':'password'
 el('see').textContent=show?'Ocultar':'Mostrar'
 el('see').setAttribute('aria-label',el('see').textContent+' senha')
}
el('signUp').onclick=()=>switchForm(true)
el('signIn').onclick=()=>switchForm(false)
switchForm(false)
el('form').onsubmit=async e=>{
 e.preventDefault()
 if(local||el('submit').disabled)return
 const name=el('user').value.trim().toLowerCase(),password=el('pass').value
 if(!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(name))return el('warning').textContent='Use letras sem acento, números, ponto, hífen ou sublinhado. Comece com letra ou número.'
 if(create&&password!==el('check').value)return el('warning').textContent='As senhas não coincidem.'
 el('warning').textContent=''
 el('submit').disabled=el('signUp').disabled=el('signIn').disabled=true
 try{
  const r=await fetch('/api/'+(create?'register':'login'),{method:'POST',headers:{'Content-Type':'application/json','X-App':'meu-semestre'},body:JSON.stringify({name,password}),signal:AbortSignal.timeout(25000)})
  const info=await r.json()
  if(!r.ok||!info.ok){el('warning').textContent=info.error||'Não foi possível entrar.';return}
  location.replace(/^(civil|producao|mecanica|eletrica|materiais|matematica|arquitetura|cartografica)$/.test(dest)?'/'+dest:'/Meu-Semestre-Lote.html')
 }catch{el('warning').textContent='O servidor não respondeu. Verifique a conexão e tente novamente.'}
 finally{el('submit').disabled=el('signUp').disabled=el('signIn').disabled=false}
}
