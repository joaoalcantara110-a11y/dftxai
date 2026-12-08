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
  var btn=f.querySelector('button[type=submit]'),btnTxt=btn.querySelector('.txt'),status=d.getElementById('status');
  var ts=f.querySelector('[name=t]');ts.value=String(Date.now());
  var rules={
    nome:function(v){v=v.trim();if(v.length<3||!/\s/.test(v))return 'Indica o teu nome completo (nome e apelido).';if(v.length>120)return 'Nome demasiado longo.';if(!/^[\p{L}\p{M}' .-]+$/u.test(v))return 'O nome contém caracteres inválidos.';return ''},
    telefone:function(v){var x=v.replace(/[\s().-]/g,'');if(!/^\+?\d{9,15}$/.test(x))return 'Indica um número válido, por exemplo +244 925 605 681.';return ''},
    email:function(v){v=v.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)||v.length>254)return 'Indica um e-mail válido.';return ''}
  };
  function check(name){
    var el=f.elements[name],msg=rules[name](el.value),er=d.getElementById('err-'+name);
    el.setAttribute('aria-invalid',msg?'true':'false');er.textContent=msg;return !msg;
  }
  Object.keys(rules).forEach(function(n){var el=f.elements[n];el.addEventListener('blur',function(){if(el.value)check(n)});el.addEventListener('input',function(){if(el.getAttribute('aria-invalid')==='true')check(n)})});
  function say(type,html){status.className='status '+type;status.innerHTML=html}
  var busy=false;
  f.addEventListener('submit',function(e){
    e.preventDefault();if(busy)return;
    var ok=['nome','telefone','email'].map(check).every(Boolean);
    var c=f.elements.consentimento;
    if(!c.checked){d.getElementById('err-consent').textContent='É necessário o teu consentimento para concluir a inscrição.';ok=false}else d.getElementById('err-consent').textContent='';
    if(!ok){say('bad','Revê os campos assinalados.');var first=f.querySelector('[aria-invalid=true]')||c;first.focus();return}
    busy=true;btn.disabled=true;btn.classList.add('loading');btnTxt.textContent='A registar a inscrição…';say('','');
    var data={nome:f.elements.nome.value.trim(),telefone:f.elements.telefone.value.trim(),email:f.elements.email.value.trim(),consentimento:'on',website:f.elements.website.value,t:ts.value};
    var ctrl=new AbortController(),to=setTimeout(function(){ctrl.abort()},25000);
    fetch('/api/inscricao',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:ctrl.signal})
    .then(function(r){return r.json().catch(function(){return {}}).then(function(j){return {r:r,j:j}})})
    .then(function(x){
      if(x.r.ok&&x.j.ok===true){
        var dup=x.j.duplicate===true;
        f.innerHTML='<div class="success" tabindex="-1"><div class="ok-ic"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg></div><h3>'+(dup?'Já estás inscrito':'Inscrição confirmada')+'</h3><p>'+(dup?'Já existe uma inscrição registada com estes dados. Não é necessário repetir.':'Os teus dados foram registados com sucesso. A equipa CODE V entrará em contacto contigo com os detalhes do evento.')+'</p><a class="btn ghost sm" href="https://wa.me/244925605681?text=Ol%C3%A1!%20Acabei%20de%20me%20inscrever%20no%20Meet%20the%20Leader%20Luanda%202026." target="_blank" rel="noopener">Falar connosco no WhatsApp</a></div>';
        var s=f.querySelector('.success');s.focus();
        if(window.gtag)try{gtag('event','generate_lead')}catch(_){}
      }else{throw new Error(x.j.message||'')}
    })
    .catch(function(err){
      var m=err&&err.name==='AbortError'?'O servidor demorou demasiado a responder.':(err&&err.message)||'Não foi possível concluir o envio.';
      say('bad',m.replace(/</g,'&lt;')+' Tenta novamente ou fala connosco pelo <a href="https://wa.me/244925605681" target="_blank" rel="noopener">WhatsApp +244 925 605 681</a>.');
    })
    .finally(function(){clearTimeout(to);busy=false;if(btn.isConnected){btn.disabled=false;btn.classList.remove('loading');btnTxt.textContent='Quero participar'}});
  });
})();
