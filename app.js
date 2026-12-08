(function(){
  'use strict';
  var d=document;d.documentElement.classList.add('js');
  var reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Header + mobile CTA */
  var top=d.querySelector('.top'),mcta=d.querySelector('.mobile-cta'),form=d.getElementById('inscricao');
  function onScroll(){
    var y=window.scrollY;top.classList.toggle('scrolled',y>10);
    if(mcta&&form){var r=form.getBoundingClientRect();mcta.classList.toggle('show',y>500&&!(r.top<window.innerHeight&&r.bottom>0))}
  }
  window.addEventListener('scroll',onScroll,{passive:true});onScroll();

  /* Reveal on scroll */
  var els=d.querySelectorAll('.reveal');
  if('IntersectionObserver' in window&&!reduce){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{rootMargin:'0px 0px -8% 0px',threshold:.12});
    els.forEach(function(el){io.observe(el)});
  }else{els.forEach(function(el){el.classList.add('in')})}

  /* Poster tilt (desktop, pointer fine) */
  var poster=d.querySelector('.poster');
  if(poster&&!reduce&&window.matchMedia('(pointer:fine)').matches){
    var fr=poster.querySelector('.frame');
    poster.addEventListener('pointermove',function(e){var b=poster.getBoundingClientRect(),x=(e.clientX-b.left)/b.width-.5,y=(e.clientY-b.top)/b.height-.5;fr.style.setProperty('--ry',(x*8).toFixed(2)+'deg');fr.style.setProperty('--rx',(-y*8).toFixed(2)+'deg')});
    poster.addEventListener('pointerleave',function(){fr.style.setProperty('--ry','0deg');fr.style.setProperty('--rx','0deg')});
  }

  /* Countdown: 19 Dec 2026, Luanda (WAT, UTC+1). Event time not announced: counts to start of day. */
  var START=Date.UTC(2026,11,18,23,0,0),END=START+864e5;
  var cd=d.getElementById('cd');
  if(cd){
    var u={d:cd.querySelector('[data-u=d]'),h:cd.querySelector('[data-u=h]'),m:cd.querySelector('[data-u=m]'),s:cd.querySelector('[data-u=s]')};
    var p=function(n){return n<10?'0'+n:''+n};
    var tick=function(){
      var now=Date.now(),diff=START-now;
      if(diff<=0){clearInterval(iv);var box=d.getElementById('cd-box');box.querySelector('.cd').hidden=true;var msg=box.querySelector('.cd-done');msg.hidden=false;msg.textContent=now<END?'É hoje! Até já, em Luanda.':'O Meet the Leader Luanda 2026 já se realizou. Obrigado a todos os participantes.';return}
      var s=Math.floor(diff/1e3);u.d.textContent=p(Math.floor(s/86400));u.h.textContent=p(Math.floor(s%86400/3600));u.m.textContent=p(Math.floor(s%3600/60));u.s.textContent=p(s%60);
    };
    var iv=setInterval(tick,1000);tick();
  }

  /* Form */
  var f=d.getElementById('form');if(!f)return;
  var WA='https://wa.me/244925605681';
  var btn=f.querySelector('button[type=submit]'),btnTxt=btn.querySelector('.txt'),status=d.getElementById('status');
  var ts=f.querySelector('[name=t]');ts.value=String(Date.now());
  function normPhone(v){
    var x=v.replace(/[\s().\-\/]/g,'');
    if(x.indexOf('00')===0)x='+'+x.slice(2);
    if(x.charAt(0)!=='+'){if(/^9\d{8}$/.test(x))x='+244'+x;else if(/^244\d{9}$/.test(x))x='+'+x;else return ''}
    return /^\+[1-9]\d{7,14}$/.test(x)?x:'';
  }
  var rules={
    nome:function(v){v=v.trim().replace(/\s+/g,' ');if(v.length<3||!/\s/.test(v))return 'Indica o teu nome completo (nome e apelido).';if(v.length>120)return 'Nome demasiado longo.';if(!/^[\p{L}\p{M}' .-]+$/u.test(v))return 'O nome contém caracteres inválidos.';return ''},
    telefone:function(v){var x=normPhone(v.trim());if(!x)return 'Indica o número com o indicativo do país, por exemplo +244 925 605 681.';if(x.indexOf('+244')===0&&x.length!==13)return 'Os números de Angola têm 9 dígitos após o +244.';return ''},
    email:function(v){v=v.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)||v.length>254)return 'Indica um e-mail válido.';return ''}
  };
  function check(name){
    var el=f.elements[name],msg=rules[name](el.value),er=d.getElementById('err-'+name);
    el.setAttribute('aria-invalid',msg?'true':'false');er.textContent=msg;return !msg;
  }
  function showErr(name,msg){var el=f.elements[name],er=d.getElementById(name==='consentimento'?'err-consent':'err-'+name);if(el&&el.setAttribute)el.setAttribute('aria-invalid','true');if(er)er.textContent=msg}
  Object.keys(rules).forEach(function(n){var el=f.elements[n];el.addEventListener('blur',function(){if(el.value)check(n)});el.addEventListener('input',function(){if(el.getAttribute('aria-invalid')==='true')check(n)})});
  /* Prefixo +244 ao focar um campo vazio, para preservar o indicativo */
  var tel=f.elements.telefone;
  tel.addEventListener('focus',function(){if(!tel.value){tel.value='+244 ';try{tel.setSelectionRange(5,5)}catch(_){}}});
  tel.addEventListener('blur',function(){if(tel.value.trim()==='+244')tel.value=''});
  function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function say(type,html){status.className='status '+type;status.innerHTML=html}
  function waUrl(first){
    var msg='Olá! '+(first?'O meu nome é '+first+'. ':'')+'Acabei de realizar a minha inscrição no Meet the Leader Luanda, no dia 19 de dezembro. Gostaria de receber mais informações sobre o evento.';
    return WA+'?text='+encodeURIComponent(msg);
  }
  var busy=false;
  f.addEventListener('submit',function(e){
    e.preventDefault();if(busy)return;
    var ok=['nome','telefone','email'].map(check).every(Boolean);
    var c=f.elements.consentimento;
    if(!c.checked){d.getElementById('err-consent').textContent='É necessário o teu consentimento para concluir a inscrição.';ok=false}else d.getElementById('err-consent').textContent='';
    if(!ok){say('bad','Revê os campos assinalados.');var first=f.querySelector('[aria-invalid=true]')||c;first.focus();return}
    busy=true;btn.disabled=true;btn.classList.add('loading');btnTxt.textContent='A registar a inscrição…';say('','');
    var nome=f.elements.nome.value.trim().replace(/\s+/g,' ');
    var data={nome:nome,telefone:normPhone(tel.value.trim()),email:f.elements.email.value.trim(),consentimento:'on',website:f.elements.website.value,t:ts.value};
    var ctrl=('AbortController' in window)?new AbortController():null,to=setTimeout(function(){if(ctrl)ctrl.abort()},30000);
    fetch('/api/inscricao',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'same-origin',signal:ctrl?ctrl.signal:undefined})
    .then(function(r){return r.json().catch(function(){return {}}).then(function(j){return {r:r,j:j}})})
    .then(function(x){
      if(!(x.r.ok&&x.j.ok===true)){
        if(x.j.errors){Object.keys(x.j.errors).forEach(function(k){showErr(k,x.j.errors[k])})}
        var er=new Error(x.j.message||(x.r.status===404?'O serviço de inscrições não está disponível.':''));er.server=true;throw er;
      }
      /* Gravação confirmada pelo servidor: mostrar sucesso e abrir o WhatsApp */
      var dup=x.j.duplicate===true,first=(x.j.primeiroNome||nome.split(' ')[0]||'').slice(0,40),url=waUrl(first);
      f.innerHTML='<div class="success" tabindex="-1"><div class="ok-ic"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg></div><h3>'+(dup?'Já estás inscrito, '+esc(first)+'!':'Inscrição confirmada, '+esc(first)+'!')+'</h3><p>'+(dup?'Já existe uma inscrição registada com estes dados. Não é necessário repetir.':'Os teus dados foram registados com sucesso.')+' <span class="wa-wait">A abrir o WhatsApp oficial do evento…</span></p><a class="btn wa-btn" id="wa-go" href="'+esc(url)+'">Abrir o WhatsApp <span class="arr" aria-hidden="true">→</span></a><p class="note">Se o WhatsApp não abrir automaticamente, toca no botão acima.</p></div>';
      var s=f.querySelector('.success');s.focus({preventScroll:true});s.scrollIntoView({block:'center',behavior:reduce?'auto':'smooth'});
      if(window.gtag)try{gtag('event','generate_lead')}catch(_){}
      setTimeout(function(){window.location.href=url},1400);
    })
    .catch(function(err){
      var m=err&&err.name==='AbortError'?'O servidor demorou demasiado a responder.':(err&&err.server&&err.message)||'Não foi possível contactar o servidor. Verifica a tua ligação à internet.';
      say('bad','<strong>A inscrição não foi concluída.</strong> '+esc(m)+' Os teus dados continuam no formulário: tenta novamente. Se o problema persistir, fala connosco pelo <a href="'+WA+'" target="_blank" rel="noopener">WhatsApp +244 925 605 681</a>.');
    })
    .finally(function(){clearTimeout(to);busy=false;if(btn.isConnected){btn.disabled=false;btn.classList.remove('loading');btnTxt.textContent='Tentar novamente'}});
  });
})();
