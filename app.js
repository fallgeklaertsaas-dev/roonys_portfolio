(()=>{
'use strict';

const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const root=document.documentElement;
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse=matchMedia('(pointer: coarse)').matches;
const saveData=Boolean(navigator.connection?.saveData);
const lowPower=coarse||saveData||((navigator.hardwareConcurrency||8)<=4);
const engineCapable=typeof requestAnimationFrame==='function';
const gsap=window.gsap;
const plugins=Object.fromEntries(['ScrollTrigger','Flip','MotionPathPlugin','SplitText','DrawSVGPlugin','MorphSVGPlugin','CustomEase','ScrollToPlugin','Observer'].map(n=>[n,window[n]]));
if(gsap)for(const p of Object.values(plugins))if(p)try{gsap.registerPlugin(p)}catch(e){console.warn('Optional motion plugin:',e)}
let customEase=null;
try{if(plugins.CustomEase)customEase=plugins.CustomEase.create('rooMotion','0.45,0,0.2,1')}catch{}
const motionExtras=()=>Boolean(gsap&&!reduce);
const splitActive=new Set();
function clearSplits(){for(const split of splitActive)split.revert();splitActive.clear()}

const motionDriver=gsap?'gsap':'raf';

history.scrollRestoration='manual';

const stage=$('#stage');
const scan=$('#scan');
const boot=$('#boot');
const hint=$('#hint');
const hud=$('#hud');
const bar=$('#bar');
const progressTrack=$('#progressTrack');
const st=$('#st');
const nDone=$('#nDone');
const nAll=$('#nAll');
const nAgents=$('#nAgents');
const avs=$('#avs');
const bTour=$('#bTour');
const bAuto=$('#bAuto');
const bSpeed=$('#bSpeed');
const bSound=$('#bSound');
const bSkip=$('#bSkip');
const bootSkip=$('#bootSkip');
const bReplay=$('#bReplay');
const icoPlay=$('#icoPlay');
const canvas=$('#swarm');
const ctx=canvas?.getContext?.('2d')||null;

const COLORS=['#ff6b5e','#ffb02e','#ffe14d','#7dff8f','#35e0c2','#4db8ff','#8f93ff','#d07bff','#ff7ac8','#8fe1ff','#b7ff65','#ff8bb1'];
const ROLES=['layout','text','produkt','system','security','ai'];
const AGENT_COUNT=coarse?4:(lowPower?5:9);

let speed=1;
let started=false;
let finished=false;
let paused=false;
let auto=!coarse&&!saveData&&!reduce;
let touring=false;
let visibleBuilding=false;
let manualUntil=0;
let scrollToken=0;
let buildDone=0;
let soundOn=false;
let finaleStarted=false;
let particles=[];
let lastProgressAt=Date.now();
let manualTimer=null;
let pausedByVisibility=false;
let buildEpoch=0;
let replayTimer=null;
const isCurrent=epoch=>epoch===buildEpoch&&!(finished&&root.classList.contains('instant'));
const activeMotions=new Set();
const cancelMotions=()=>{for(const stop of [...activeMotions])stop()};
const builtItems=new WeakSet();

if(engineCapable&&!reduce&&!root.classList.contains('instant')) root.classList.add('build-mode','locked');

nAgents.textContent=AGENT_COUNT;
hint.textContent=reduce?'Animation wird vorbereitet…':`${AGENT_COUNT} Build-Agenten setzen das Portfolio zusammen…`;
bAuto.classList.toggle('on',auto);
bAuto.setAttribute('aria-pressed',String(auto));

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=customEase|| (gsap?gsap.parseEase('power2.inOut'):t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2);
const sleep=ms=>new Promise(r=>setTimeout(r,Math.max(1,ms/speed)));

function setStatus(value){st.textContent=value}
function setAccent(c){root.style.setProperty('--acc',c)}
function setProgress(){
  const max=Math.max(1,allItems.length);
  const pct=Math.round(buildDone/max*100);
  nDone.textContent=buildDone;
  bar.style.width=pct+'%';
  progressTrack?.setAttribute('aria-valuenow',String(pct));
  lastProgressAt=Date.now();
  if(buildDone>0&&window.__portfolioFailsafe){clearTimeout(window.__portfolioFailsafe);window.__portfolioFailsafe=null}
}
function updatePlayIcon(){
  const glyph=!started||paused?'play':finished?'replay':'pause';
  if(motionExtras()&&plugins.MorphSVGPlugin){
    const paths={play:'M6 4 L19 12 L6 20 Z',pause:'M6 4 H10 V20 H6 Z M14 4 H18 V20 H14 Z',replay:'M20 8 V3 L16 7 A8 8 0 1 0 20 16 L17 15 A5 5 0 1 1 15 9 Z'};
    let path=icoPlay.querySelector('path');
    if(!path){icoPlay.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="'+paths[glyph]+'"/></svg>';path=icoPlay.querySelector('path')}
    else gsap.to(path,{morphSVG:paths[glyph],duration:.22,overwrite:true});
  }else icoPlay.textContent=!started?'▶':finished?'↻':paused?'▶':'❚❚';
  bTour.setAttribute('aria-label',!started?'Build starten':finished?'Build erneut starten':paused?'Build fortsetzen':'Build pausieren');
}
function updateSoundButton(){
  bSound.classList.toggle('off',!soundOn);
  bSound.setAttribute('aria-pressed',String(soundOn));
  bSound.setAttribute('aria-label',soundOn?'Soundeffekte ausschalten':'Soundeffekte einschalten');
}

// GSAP drives scan, cursor paths, wire drawing, text reveal, scrolling and finale.
// Keep an rAF fallback if the vendored script cannot load.
function animate(ms,onFrame,cancel,epoch=buildEpoch){
  const valid=()=>isCurrent(epoch)&&!cancel?.();
  const duration=Math.max(1,ms);
  return new Promise(resolve=>{
    if(!valid()){resolve(false);return}
    let frame=0,tween=null,done=false,elapsed=0,last=performance.now();
    const settle=ok=>{
      if(done)return;
      done=true;cancelAnimationFrame(frame);activeMotions.delete(stop);
      if(!ok)tween?.kill();
      resolve(ok);
    };
    const stop=()=>settle(false);
    activeMotions.add(stop);
    const render=t=>{
      if(!valid()){stop();return}
      onFrame(ease(t),t);
    };
    if(gsap){
      const progress={t:0};
      tween=gsap.to(progress,{t:1,duration:duration/1000,ease:'none',paused:true,
        onUpdate:()=>render(progress.t),
        onComplete:()=>settle(valid())});
      const sync=()=>{
        if(done||!valid()){stop();return}
        if(tween.timeScale()!==speed)tween.timeScale(speed);
        if(tween.paused()!==paused)tween.paused(paused);
        if(!done)frame=requestAnimationFrame(sync);
      };
      sync();
    }else{
      const tick=now=>{
        if(!valid()){stop();return}
        const dt=Math.min(40,now-last);last=now;
        if(!paused)elapsed+=dt*speed;
        const t=clamp(elapsed/duration,0,1);
        render(t);
        if(done)return;
        if(t<1)frame=requestAnimationFrame(tick);
        else settle(true);
      };
      frame=requestAnimationFrame(tick);
    }
  });
}

function emergencyReveal(reason='fallback'){
  try{
    skipBuild();
    setStatus(reason==='error'?'Fallback':reason==='stalled'?'Stabil':'Fertig');
  }catch{
    root.classList.remove('locked','build-mode');
    root.classList.add('instant','inked');
  }
}

window.addEventListener('error',event=>{
  const source=String(event?.filename||'');
  const message=String(event?.message||'');
  const isPortfolioEngine=source.includes('app.js')||/portfolio|build|agent|wire|tour/i.test(message);
  if(isPortfolioEngine&&root.classList.contains('locked'))setTimeout(()=>emergencyReveal('error'),0);
});
window.addEventListener('unhandledrejection',event=>{
  const reason=String(event?.reason?.message||event?.reason||'');
  if(root.classList.contains('locked')&&/portfolio|build|agent|wire|tour|undefined|null/i.test(reason)){
    setTimeout(()=>emergencyReveal('error'),0);
  }
});

/* ---------- lightweight sound ---------- */
const sfx={
  ctx:null,
  ensure(){
    if(!this.ctx){
      try{this.ctx=new (window.AudioContext||window.webkitAudioContext)()}catch{}
    }
    this.ctx?.resume?.();
  },
  tone(freq=620,dur=.045,vol=.022){
    if(!soundOn)return;
    this.ensure();
    if(!this.ctx)return;
    const o=this.ctx.createOscillator(),g=this.ctx.createGain(),t=this.ctx.currentTime;
    o.type='triangle';o.frequency.value=freq;
    g.gain.setValueAtTime(.0001,t);
    g.gain.exponentialRampToValueAtTime(vol,t+.008);
    g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    o.connect(g);g.connect(this.ctx.destination);o.start(t);o.stop(t+dur+.02);
  },
  build(i){this.tone(360+(i%7)*48,.045,.018)},
  chord(){[330,440,550].forEach((f,i)=>setTimeout(()=>this.tone(f,.18,.022),i*60))}
};

/* ---------- agents ---------- */
const arrowSvg=c=>`<svg class="arrow" viewBox="0 0 18 23"><path d="M2 1.5v16l4.3-4 3.1 7 2.7-1.1-3-6.8h6z" fill="${c}" stroke="#fff" stroke-width="1.25" stroke-linejoin="round"/></svg>`;
const crossSvg=`<svg class="cross" viewBox="0 0 18 18"><path d="M9 1v16M1 9h16" stroke="#060607" stroke-width="4.4" stroke-linecap="round"/><path d="M9 1v16M1 9h16" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const ibeamSvg=`<svg class="ibeam" viewBox="0 0 18 18"><path d="M5 2h8M5 16h8M9 2v14" stroke="#060607" stroke-width="4.2" stroke-linecap="round"/><path d="M5 2h8M5 16h8M9 2v14" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/></svg>`;

class Agent{
  constructor(i){
    this.i=i;
    this.color=COLORS[i%COLORS.length];
    this.x=innerWidth/2+(i-AGENT_COUNT/2)*7;
    this.y=innerHeight/2+(i%3)*6;
    this.el=document.createElement('div');
    this.el.className='agent';
    this.el.style.color=this.color;
    this.el.innerHTML=arrowSvg(this.color)+crossSvg+ibeamSvg+(ROLES[i]?`<label style="background:${this.color}">${ROLES[i]}</label>`:'');
    this.el.dataset.mode='arrow';
    stage?.appendChild(this.el);
    this.render();
  }
  render(){this.el.style.transform=`translate3d(${this.x.toFixed(1)}px,${this.y.toFixed(1)}px,0)`}
  mode(m){this.el.dataset.mode=m}
  click(){this.el.classList.remove('click');void this.el.offsetWidth;this.el.classList.add('click')}
  async moveTo(x,y,dur,epoch=buildEpoch){
    const sx=this.x,sy=this.y;
    const dx=x-sx,dy=y-sy,d=Math.hypot(dx,dy)||1;
    const bend=Math.sin((this.i+1)*1.63+x*.009+y*.007)*Math.min(82,d*.16);
    const cx=(sx+x)/2-dy/d*bend,cy=(sy+y)/2+dx/d*bend;
    const base=dur??clamp(150+d*.28,180,520);
    let path=null;
    try{if(plugins.MotionPathPlugin)path=plugins.MotionPathPlugin.getRawPath('M'+sx+','+sy+' Q'+cx+','+cy+' '+x+','+y)}catch{}
    return animate(base,e=>{
      const u=1-e;
      this.x=u*u*sx+2*u*e*cx+e*e*x;
      this.y=u*u*sy+2*u*e*cy+e*e*y;
      if(path){const pos=plugins.MotionPathPlugin.getPositionOnPath(path,e);this.x=pos.x;this.y=pos.y}
      this.render();
    },null,epoch);
  }
}
const agents=engineCapable?Array.from({length:AGENT_COUNT},(_,i)=>new Agent(i)):[];
avs.innerHTML=agents.slice(0,5).map(a=>`<i style="background:${a.color}"></i>`).join('');

/* ---------- blocks ---------- */
const blocks=$$('[data-block]').map((el,bi)=>{
  const items=[...el.querySelectorAll('[data-item]')].filter(x=>x.closest('[data-block]')===el);
  if(el.hasAttribute('data-item'))items.unshift(el);
  return {el,items:[...new Set(items)],index:bi,built:false,building:false};
});
const allItems=[...new Set(blocks.flatMap(b=>b.items))];
nAll.textContent=allItems.length;
setProgress();

function rect(el){return el.getBoundingClientRect()}
function renderable(el){
  if(!el?.isConnected)return false;
  const s=getComputedStyle(el);
  if(s.display==='none'||s.visibility==='hidden')return false;
  const r=rect(el);
  return el.getClientRects().length>0&&(r.width>0||r.height>0);
}
function onscreen(el){
  const r=rect(el);
  return r.bottom>16&&r.top<innerHeight-16&&r.right>8&&r.left<innerWidth-8;
}
function markBuilt(item){
  if(builtItems.has(item))return false;
  builtItems.add(item);
  item.classList.add('built');
  buildDone++;
  setProgress();
  sfx.build(buildDone);
  return true;
}
function visibleRect(el){
  const r=rect(el);
  const left=clamp(r.left,5,innerWidth-10);
  const top=clamp(r.top,5,innerHeight-10);
  const right=clamp(r.right,10,innerWidth-5);
  const bottom=clamp(r.bottom,10,innerHeight-5);
  return {left,top,width:Math.max(8,right-left),height:Math.max(8,bottom-top)};
}
function makeWire(r){
  const w=document.createElement('div');
  w.className='wire';
  w.innerHTML='<em>0 × 0</em>';
  w.style.left=r.left+'px';w.style.top=r.top+'px';w.style.width='0px';w.style.height='0px';
  stage.appendChild(w);
  return w;
}
async function drawWire(agent,el,epoch){
  const r=visibleRect(el);
  if(!await agent.moveTo(r.left,r.top,185,epoch)||!isCurrent(epoch))return null;
  agent.mode('cross');
  const w=makeWire(r),label=w.querySelector('em');
  let outline=null;
  if(plugins.DrawSVGPlugin&&gsap){
    w.classList.add('svg-wire');
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 '+r.width+' '+r.height);
    outline=document.createElementNS(ns,'rect');outline.setAttribute('x','1');outline.setAttribute('y','1');outline.setAttribute('width',String(Math.max(1,r.width-2)));outline.setAttribute('height',String(Math.max(1,r.height-2)));outline.setAttribute('rx','3');svg.append(outline);w.append(svg);
    w.style.width=r.width+'px';w.style.height=r.height+'px';gsap.set(outline,{drawSVG:'0%'});
  }
  const ok=await animate(clamp(120+Math.hypot(r.width,r.height)*.14,145,315),e=>{
    if(outline)gsap.set(outline,{drawSVG:(e*100)+'%'});
    else{w.style.width=(r.width*e)+'px';w.style.height=(r.height*e)+'px'}
    label.textContent=Math.round(r.width*e)+' × '+Math.round(r.height*e);
    agent.x=r.left+r.width*e;agent.y=r.top+r.height*e;agent.render();
  },null,epoch);
  if(!ok){w.remove();return null}
  return w;
}
async function revealText(agent,el,epoch){
  if(!isCurrent(epoch))return;
  // Reveal the original markup without splitting or replacing DOM nodes.
  const r=visibleRect(el);
  agent.mode('ibeam');
  let split=null;
  if(plugins.SplitText&&el.matches('h1,h2,h3,.hello,.kicker')&&!el.querySelector('a,button')&&el.textContent.length<85){
    try{split=plugins.SplitText.create(el,{type:'words,chars',aria:'auto'});splitActive.add(split);gsap.set(split.chars,{opacity:0,y:8})}catch{split=null}
  }
  if(!split)el.style.clipPath='inset(0 100% 0 0)';
  markBuilt(el);
  const duration=clamp((el.textContent||'').trim().length*4.4,110,340);
  await animate(duration,(e,t)=>{
    if(split){const n=split.chars.length;split.chars.forEach((ch,i)=>{const p=clamp(t*n-i,0,1);gsap.set(ch,{opacity:p,y:8*(1-p)})})}
    else el.style.clipPath=`inset(0 ${100*(1-t)}% 0 0)`;
    agent.x=clamp(r.left+r.width*t,0,innerWidth-12);
    agent.y=clamp(r.top+r.height*.55,0,innerHeight-12);
    agent.render();
  },null,epoch);
  if(split&&splitActive.has(split)){split.revert();splitActive.delete(split)}
  if(isCurrent(epoch))el.style.removeProperty('clip-path');
}
async function buildItem(item,index,epoch){
  if(!isCurrent(epoch)||builtItems.has(item)||item.classList.contains('built'))return;
  if(!renderable(item)||!onscreen(item)){markBuilt(item);return}
  const agent=agents[index%agents.length];
  if(!agent){markBuilt(item);return}
  const wire=await drawWire(agent,item,epoch);
  if(!wire||!isCurrent(epoch))return;
  if(item.dataset.item==='text'){
    await revealText(agent,item,epoch);
  }else if(item.dataset.item==='mega'){
    markBuilt(item);agent.mode('arrow');agent.click();
    await animate(470,()=>{},null,epoch);
  }else{
    const rr=visibleRect(item);
    if(await agent.moveTo(rr.left+rr.width*.52,rr.top+rr.height*.48,125,epoch)&&isCurrent(epoch)){
      agent.mode('arrow');agent.click();
      item.style.clipPath='inset(0 0 100% 0 round 2px)';
      markBuilt(item);
      await animate(120,e=>{item.style.clipPath=`inset(0 0 ${100*(1-e)}% 0 round 2px)`},null,epoch);
      if(isCurrent(epoch))item.style.removeProperty('clip-path');
    }
  }
  if(isCurrent(epoch)){wire.classList.add('out');setTimeout(()=>wire.remove(),180)}
}
async function buildBlock(block,epoch=buildEpoch){
  if(!isCurrent(epoch)||block.built||block.building)return;
  block.building=true;setStatus('Aufbau');
  const items=block.items.filter(x=>!builtItems.has(x)&&!x.classList.contains('built'));
  const batchSize=lowPower?2:Math.min(3,agents.length||1);
  for(let i=0;i<items.length;i+=batchSize){
    while(paused&&isCurrent(epoch))await sleep(70);
    if(!isCurrent(epoch))return;
    const batch=items.slice(i,i+batchSize);
    await Promise.all(batch.map((it,j)=>sleep(j*(lowPower?34:30)).then(()=>buildItem(it,i+j+block.index,epoch))));
    if(!isCurrent(epoch))return;
  }
  block.built=true;block.building=false;
}


/* ---------- tour ---------- */
function visibleBlocks(){
  return blocks.filter(b=>{
    const r=rect(b.el);
    return r.bottom>70&&r.top<innerHeight-40;
  });
}
async function buildVisibleSequential(){
  if(visibleBuilding||finished||!started)return;
  const epoch=buildEpoch;
  visibleBuilding=true;
  for(const block of visibleBlocks()){
    if(!isCurrent(epoch))return;
    await buildBlock(block,epoch);
  }
  if(!isCurrent(epoch))return;
  visibleBuilding=false;
  if(blocks.every(b=>b.built)&&!finished)finishBuild();
}
function targetY(block){
  const r=rect(block.el);
  const absolute=scrollY+r.top;
  if(block.index===0)return 0;
  return clamp(absolute-Math.max(36,(innerHeight-Math.min(r.height,innerHeight*.82))/2),0,Math.max(0,document.documentElement.scrollHeight-innerHeight));
}
async function smoothTo(y,duration=760,token=scrollToken,epoch=buildEpoch){
  const from=scrollY,dist=y-from;
  if(Math.abs(dist)<4)return isCurrent(epoch)&&token===scrollToken;
  return animate(clamp(duration,260,1050),e=>{if(plugins.ScrollToPlugin&&gsap)gsap.set(window,{scrollTo:{y:from+dist*e,autoKill:false}});else scrollTo(0,from+dist*e)},()=>token!==scrollToken,epoch);
}
async function tour(){
  if(touring||finished||!started||!auto)return;
  touring=true;
  const token=++scrollToken,epoch=buildEpoch;
  const valid=()=>isCurrent(epoch)&&auto&&token===scrollToken&&!finished;
  for(const block of blocks){
    if(!valid())break;
    if(block.built)continue;
    while(valid()&&(Date.now()<manualUntil||paused||blocks.some(b=>b.building)))await sleep(70);
    if(!valid())break;
    if(block.built)continue;
    setStatus('Auto');
    if(!await smoothTo(targetY(block),block.index===0?360:720,token,epoch)||!valid())break;
    await sleep(130);
    if(!valid())break;
    await buildBlock(block,epoch);
    if(!valid())break;
    await sleep(block.index===0?320:185);
  }
  if(epoch!==buildEpoch||token!==scrollToken)return;
  touring=false;
  if(blocks.every(b=>b.built)&&!finished)finishBuild();
}

function finishBuild(){
  if(finished)return;
  finished=true;touring=false;
  root.classList.remove('locked');
  root.classList.add('inked');
  setAccent('#fff313');
  setStatus('Fertig');
  history.scrollRestoration='auto';
  const hudState=motionExtras()&&plugins.Flip?plugins.Flip.getState([...hud.children].filter(el=>el.getClientRects().length)):null;
  bSkip.hidden=true;
  updatePlayIcon();
  if(hudState)plugins.Flip.from(hudState,{duration:.4,ease:'power2.inOut',scale:true,absolute:false});
  sfx.chord();
  runFinale();
  document.dispatchEvent(new Event('portfolio:complete'));
  const epoch=buildEpoch;setTimeout(()=>{if(epoch===buildEpoch)stage?.classList.add('settled')},700);
}

function skipBuild(){
  buildEpoch++;cancelMotions();clearSplits();clearTimeout(replayTimer);finaleStarted=false;
  scrollToken++;
  touring=false;paused=false;started=true;finished=true;
  root.classList.remove('locked','build-mode');
  root.classList.add('instant','inked');
  allItems.forEach(el=>{el.classList.add('built');el.style.removeProperty('clip-path');builtItems.add(el)});
  blocks.forEach(b=>{b.built=true;b.building=false});
  buildDone=allItems.length;
  setProgress();setStatus('Übersprungen');
  history.scrollRestoration='auto';
  bSkip.hidden=true;
  updatePlayIcon();
  boot?.classList.add('off');
  if(scan)scan.style.opacity='0';
  $$('.wire').forEach(w=>w.remove());
  stage?.classList.add('settled');
  if(canvas)canvas.style.display='none';
  ctx?.clearRect(0,0,innerWidth,innerHeight);
  clearTimeout(window.__portfolioFailsafe);window.__portfolioFailsafe=null;
  document.dispatchEvent(new Event('portfolio:complete'));
}

/* ---------- startup ---------- */
async function brandPass(epoch){
  for(const c of ['#8f93ff','#35e0c2','#fff313']){
    if(!isCurrent(epoch))return;
    setAccent(c);
    await animate(70,()=>{},null,epoch);
  }
  if(isCurrent(epoch))root.classList.add('inked');
}
async function start(){
  if(started||!engineCapable||reduce)return;
  const epoch=buildEpoch;
  started=true;paused=false;
  if(window.__portfolioFailsafe){clearTimeout(window.__portfolioFailsafe);window.__portfolioFailsafe=null}
  lastProgressAt=Date.now();
  updatePlayIcon();setStatus('Scan');
  scan.style.opacity='1';scan.style.transform='translateY(0)';
  if(!await animate(610,e=>{scan.style.transform=`translateY(${innerHeight*e}px)`},null,epoch))return;
  scan.style.opacity='0';boot.classList.add('off');
  stage?.classList.remove('idle','settled');
  await brandPass(epoch);
  if(!isCurrent(epoch))return;
  if(auto)tour();else buildVisibleSequential();
}

const handsOn=()=>{
  if(!started||finished)return;
  manualUntil=Date.now()+1350;
  document.body.classList.add('manual');
  clearTimeout(manualTimer);
  manualTimer=setTimeout(()=>document.body.classList.remove('manual'),900);
  scrollToken++;
  if(touring)touring=false;
  setStatus('Manuell');
  buildVisibleSequential();
  const epoch=buildEpoch;
  if(auto)setTimeout(()=>{if(epoch===buildEpoch&&started&&!finished&&auto&&!touring&&Date.now()>=manualUntil)tour()},1420);
};
if(plugins.Observer&&motionExtras()){
  plugins.Observer.create({target:window,type:'wheel,touch',preventDefault:false,onChangeY:handsOn,tolerance:6});
}else{
  addEventListener('wheel',handsOn,{passive:true});
  addEventListener('touchmove',handsOn,{passive:true});
}

if('IntersectionObserver' in window){
  const observer=new IntersectionObserver(entries=>{
    if(!started||auto)return;
    if(entries.some(e=>e.isIntersecting))buildVisibleSequential();
  },{threshold:.1});
  blocks.forEach(b=>observer.observe(b.el));
}

/* ---------- active nav ---------- */
const navAnchors=$$('.nav a[href^="#"],.mobile-nav-panel a[href^="#"]');
if('IntersectionObserver' in window&&navAnchors.length){
  const sectionLinks=new Map();
  navAnchors.forEach(a=>{
    const id=a.getAttribute('href')?.slice(1);
    if(!id)return;
    if(!sectionLinks.has(id))sectionLinks.set(id,[]);
    sectionLinks.get(id).push(a);
  });
  const navObserver=new IntersectionObserver(entries=>{
    const visible=entries.filter(e=>e.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];
    if(!visible)return;
    navAnchors.forEach(a=>{a.classList.remove('active');a.removeAttribute('aria-current')});
    (sectionLinks.get(visible.target.id)||[]).forEach(a=>{a.classList.add('active');a.setAttribute('aria-current','location')});
  },{rootMargin:'-35% 0px -50%',threshold:[0,.2,.5,.8]});
  sectionLinks.forEach((_,id)=>{const sec=document.getElementById(id);if(sec)navObserver.observe(sec)});
}

/* ---------- viewport motion ---------- */
const motionTargets=$$('.card,.hero');
if('IntersectionObserver' in window){
  const motionObserver=new IntersectionObserver(entries=>{
    entries.forEach(entry=>entry.target.classList.toggle('motion-active',entry.isIntersecting));
  },{rootMargin:'140px 0px 140px 0px',threshold:.02});
  motionTargets.forEach(el=>motionObserver.observe(el));
}else{
  motionTargets.forEach(el=>el.classList.add('motion-active'));
}

/* ---------- controls ---------- */
function togglePause(){
  if(finished){replay();return}
  if(!started){start();return}
  paused=!paused;
  lastProgressAt=Date.now();
  setStatus(paused?'Pausiert':touring?'Auto':'Aufbau');
  updatePlayIcon();
  if(!paused&&auto&&!touring)setTimeout(tour,70);
}
function toggleAuto(){
  auto=!auto;
  bAuto.classList.toggle('on',auto);
  bAuto.setAttribute('aria-pressed',String(auto));
  setStatus(auto?'Auto':'Manuell');
  if(!auto){
    scrollToken++;touring=false;buildVisibleSequential();
  }else if(started&&!finished){
    setTimeout(tour,80);
  }
}
function setSpeed(v){speed=v;bSpeed.textContent=v+'×';bSpeed.setAttribute('aria-label',`Animationsgeschwindigkeit ${v} fach`)}
function toggleSound(){
  soundOn=!soundOn;updateSoundButton();
  if(soundOn){sfx.ensure();sfx.tone(660,.11,.035)}
}
function resetBuildState(){
  document.dispatchEvent(new Event('portfolio:reset'));
  buildEpoch++;cancelMotions();clearSplits();clearTimeout(replayTimer);
  scrollToken++;
  touring=false;visibleBuilding=false;finished=false;paused=false;started=false;finaleStarted=false;pausedByVisibility=false;
  auto=!coarse&&!saveData&&!reduce;
  bAuto.classList.toggle('on',auto);bAuto.setAttribute('aria-pressed',String(auto));
  buildDone=0;setProgress();setStatus('Bereit');
  history.scrollRestoration='manual';
  bSkip.hidden=false;
  if(canvas)canvas.style.display='';
  stage?.classList.remove('settled');
  stage?.classList.add('idle');
  root.classList.add('build-mode','locked');
  root.classList.remove('instant','inked');
  stage?.classList.remove('settled');
  setAccent('#fff313');
  allItems.forEach(el=>{builtItems.delete(el);el.classList.remove('built','text-sweep');el.style.removeProperty('clip-path')});
  $$('.wire').forEach(w=>w.remove());
  agents.forEach((a,i)=>{a.x=innerWidth/2+(i-AGENT_COUNT/2)*7;a.y=innerHeight/2+(i%3)*6;a.mode('arrow');a.render()});
  blocks.forEach(b=>{b.built=false;b.building=false});
  ctx?.clearRect(0,0,innerWidth,innerHeight);
  if(boot){boot.classList.remove('off');hint.textContent=`${AGENT_COUNT} Build-Agenten setzen das Portfolio zusammen…`}
  stage?.removeAttribute('hidden');
  scan.style.opacity='0';
  manualUntil=0;clearTimeout(manualTimer);document.body.classList.remove('manual');
  lastProgressAt=Date.now();
  scrollTo(0,0);updatePlayIcon();
}
function replay(){if(reduce||!engineCapable)return;resetBuildState();replayTimer=setTimeout(start,420)}

bTour.addEventListener('click',togglePause);
bAuto.addEventListener('click',toggleAuto);
bSpeed.addEventListener('click',()=>setSpeed(speed===1?2:1));
bSound.addEventListener('click',toggleSound);
bSkip.addEventListener('click',skipBuild);
bootSkip?.addEventListener('click',skipBuild);
bReplay.addEventListener('click',replay);
updateSoundButton();

function navigateDuringBuild(anchor,event){
  if(!started||finished)return;
  const href=anchor.getAttribute('href')||'';
  const id=href.startsWith('#')?href.slice(1):'';
  const target=id?document.getElementById(id):null;
  if(!target)return;
  event.preventDefault();
  auto=false;
  bAuto.classList.remove('on');
  bAuto.setAttribute('aria-pressed','false');
  paused=false;
  scrollToken++;
  touring=false;
  manualUntil=Date.now()+1800;
  setStatus('Manuell');
  updatePlayIcon();
  const token=scrollToken;
  const max=document.documentElement.scrollHeight-innerHeight;
  const y=clamp(scrollY+target.getBoundingClientRect().top-18,0,Math.max(0,max));
  smoothTo(y,560,token).then(ok=>{
    if(!ok||token!==scrollToken)return;
    history.replaceState(null,'','#'+id);
    buildVisibleSequential();
  });
}
$$('a[href^="#"]').forEach(a=>a.addEventListener('click',e=>navigateDuringBuild(a,e)));
const mobileNav=$('.mobile-nav');
$$('.mobile-nav-panel a').forEach(a=>a.addEventListener('click',()=>mobileNav?.removeAttribute('open')));
document.addEventListener('pointerdown',e=>{
  if(mobileNav?.open&&!mobileNav.contains(e.target))mobileNav.removeAttribute('open');
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&mobileNav?.open)mobileNav.removeAttribute('open');
});

document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&started&&!finished&&!paused){
    paused=true;pausedByVisibility=true;setStatus('Pause');updatePlayIcon();
  }else if(!document.hidden&&pausedByVisibility){
    paused=false;pausedByVisibility=false;lastProgressAt=Date.now();setStatus(auto?'Auto':'Aufbau');updatePlayIcon();
    if(auto&&!touring)setTimeout(tour,100);
  }
});

addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||/input|textarea|select/i.test(e.target?.tagName)||e.target?.isContentEditable)return;
  const k=e.key.toLowerCase();
  if(k===' '&&!e.target?.closest?.('button,a,summary')){e.preventDefault();togglePause()}
  else if(k==='r')replay();
  else if(k==='a')toggleAuto();
  else if(k==='m')toggleSound();
  else if(k==='s')skipBuild();
  else if(k==='1')setSpeed(1);
  else if(k==='2')setSpeed(2);
});

/* ---------- case studies ---------- */
const CASES={
  autpilot:{
    kicker:'Legal-Tech SaaS · Aktiver Prototyp',title:'AutPilot',
    blocks:[
      ['Problem','Fall-, Dokumenten- und Kommunikationsprozesse liegen häufig in mehreren Systemen. Das erzeugt Medienbrüche, doppelte Arbeit und fehlenden Kontext.'],
      ['Meine Rolle','Produktkonzept, Informationsarchitektur, Full-Stack-Umsetzung sowie Entscheidungen rund um Authentifizierung und Row Level Security.'],
      ['Ansatz','Fallorientiertes Datenmodell, rollenbasierter Zugriff, strukturierte Dokumentenworkflows sowie Parser-/AI-Komponenten als unterstützende Layer.'],
      ['Lernwert','Praktische Vertiefung von Auth, RLS, Storage, Parser-Services, B2B-Workflow-Design und sicherer Systemgrenzziehung.']
    ],
    decision:'Sicherheit und Autorisierung bleiben deterministisch und serverseitig. AI darf Prozesse unterstützen, aber keine Zugriffslogik ersetzen.'
  },
  lifeos:{
    kicker:'Produktivitätsplattform · Web',title:'Life-OS',
    blocks:[
      ['Problem','Studium, Aufgaben, Notizen und Planung verteilen sich schnell auf mehrere Tools; Prioritäten und Kontext gehen beim Wechsel verloren.'],
      ['Meine Rolle','Product Design, Informationsarchitektur, Frontend-/Backend-Implementierung und laufende UX-Iteration.'],
      ['Ansatz','Gemeinsame Datenmodelle für Planner, Studium und Notizen; kompakte Tagesansichten; mobile Nutzung und PWA-Verhalten als Kernanforderungen.'],
      ['Lernwert','Synchronisation, Informationsdichte, Datenmodellierung, Produkt-Scope und die Frage, welche Funktionen wirklich zusammengehören.']
    ],
    decision:'Zusammengehörige Kontexte werden bewusst verbunden. Nicht jede Funktion erhält eine eigene App oder isolierte Seite.'
  },
  unisation:{
    kicker:'Native iOS · Local-first',title:'Unisation',
    blocks:[
      ['Problem','Studienorganisation liegt zwischen Kalender, Lernapps, Notizen und Zeittracking. Fortschritt bleibt dadurch häufig intransparent.'],
      ['Meine Rolle','Native iOS Product Design, SwiftUI-Umsetzung, lokale Datenlogik und Interaktionskonzept.'],
      ['Ansatz','Local-first MVP mit Planner, Modulen, Deadlines, Study Timer und formelbasiertem Lernfortschritt.'],
      ['Lernwert','Native UX, Datenhaltung, Accessibility und motivierende, aber nachvollziehbare Fortschrittsdarstellung.']
    ],
    decision:'Messbarer Fortschritt bleibt deterministisch. AI wird nur dort ergänzt, wo sie echten Mehrwert liefert.'
  }
};
const dialog=$('#caseDialog'),caseTitle=$('#caseTitle'),caseKicker=$('#caseKicker'),caseGrid=$('#caseGrid'),caseDecision=$('#caseDecision'),caseClose=$('#caseClose');
let lastFocus=null;
let caseWasPaused=false;
function openCase(btn){
  const c=CASES[btn.dataset.case];if(!c)return;
  lastFocus=btn;
  caseWasPaused=paused;
  if(started&&!finished){paused=true;setStatus('Detail');updatePlayIcon()}
  caseKicker.textContent=c.kicker;caseTitle.textContent=c.title;
  caseGrid.innerHTML=c.blocks.map(([h,p])=>`<div><b>${h}</b><p>${p}</p></div>`).join('');
  caseDecision.innerHTML=`<b>Architektur- / Produktentscheidung</b><p>${c.decision}</p>`;
  if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
  if(motionExtras())gsap.fromTo(dialog.querySelector('.dialog-inner'),{opacity:0,y:12,scale:.98},{opacity:1,y:0,scale:1,duration:.32,ease:'power2.out',clearProps:'opacity,transform',overwrite:true});
  requestAnimationFrame(()=>caseClose.focus());
}
function closeCase(){
  if(typeof dialog.close==='function'&&dialog.open)dialog.close();else dialog.removeAttribute('open');
}
$$('[data-case]').forEach(btn=>btn.addEventListener('click',()=>openCase(btn)));
caseClose.addEventListener('click',closeCase);
dialog.addEventListener('click',e=>{if(e.target===dialog)closeCase()});
dialog.addEventListener('close',()=>{
  lastFocus?.focus();
  if(started&&!finished&&!caseWasPaused){
    paused=false;
    setStatus(auto?'Auto':'Aufbau');
    updatePlayIcon();
    if(auto&&!touring)setTimeout(tour,140);
    else if(!auto)buildVisibleSequential();
  }
});

/* ---------- finale swarm ---------- */
function sizeCanvas(){
  if(!ctx||!canvas)return 1;
  const d=Math.min(2,devicePixelRatio||1);
  canvas.width=Math.max(1,innerWidth*d);canvas.height=Math.max(1,innerHeight*d);
  canvas.style.width=innerWidth+'px';canvas.style.height=innerHeight+'px';
  ctx.setTransform(d,0,0,d,0,0);
  return d;
}
function textPoints(word,count){
  const off=document.createElement('canvas');
  off.width=Math.min(1100,innerWidth);off.height=Math.min(340,innerHeight*.4);
  const ox=off.getContext('2d',{willReadFrequently:true});
  if(!ox)return [];
  let fs=Math.min(off.height*.7,180);
  ox.font=`900 ${fs}px Arial Narrow, Arial, sans-serif`;
  while(ox.measureText(word).width>off.width*.84&&fs>40){fs-=4;ox.font=`900 ${fs}px Arial Narrow, Arial, sans-serif`}
  ox.fillStyle='#fff';ox.textAlign='center';ox.textBaseline='middle';ox.fillText(word,off.width/2,off.height/2);
  const data=ox.getImageData(0,0,off.width,off.height).data;
  const pts=[],step=lowPower?9:6;
  for(let y=0;y<off.height;y+=step)for(let x=0;x<off.width;x+=step)if(data[(y*off.width+x)*4+3]>120)pts.push([x,y]);
  for(let i=pts.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pts[i],pts[j]]=[pts[j],pts[i]]}
  return Array.from({length:count},(_,i)=>pts[i%Math.max(1,pts.length)]||[off.width/2,off.height/2]).map(([x,y])=>[x+(innerWidth-off.width)/2,y+innerHeight*.3]);
}
function runFinale(){
  if(finaleStarted||reduce||!ctx||saveData)return;
  const epoch=buildEpoch;
  finaleStarted=true;sizeCanvas();
  const targets=textPoints('ROONY',lowPower?72:220);
  particles=targets.map((t,i)=>({sx:Math.random()<.5?-24:innerWidth+24,sy:Math.random()*innerHeight,tx:t[0],ty:t[1],c:COLORS[i%COLORS.length],delay:(i%17)/110}));
  animate(lowPower?2200:3000,(_,t)=>{
    ctx.clearRect(0,0,innerWidth,innerHeight);
    particles.forEach(p=>{
      const phase=clamp((t-p.delay)/.54,0,1);
      const q=1-Math.pow(1-phase,3);
      const x=p.sx+(p.tx-p.sx)*q,y=p.sy+(p.ty-p.sy)*q;
      ctx.globalAlpha=clamp((1-t)*5,0,1);
      ctx.fillStyle=p.c;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+7,y+3.5);ctx.lineTo(x+2.5,y+9);ctx.closePath();ctx.fill();
    });
    ctx.globalAlpha=1;
  },null,epoch).then(()=>{
    if(epoch!==buildEpoch)return;
    ctx.clearRect(0,0,innerWidth,innerHeight);finaleStarted=false;
  });
}

addEventListener('resize',()=>{
  if(finaleStarted)sizeCanvas();
  agents.forEach(a=>{
    a.x=clamp(a.x,0,Math.max(0,innerWidth-18));
    a.y=clamp(a.y,0,Math.max(0,innerHeight-22));
    a.render();
  });
},{passive:true});

/* ---------- post-build motion: independent of the build timeline ---------- */
let postContext=null;
function stopPostMotion(){postContext?.revert();postContext=null}
function startPostMotion(){
  if(!motionExtras()||saveData||postContext)return;
  postContext=gsap.context(()=>{
    if(plugins.ScrollTrigger){
      $$('.sec .h,.card .thumb,.newsletter-mark').forEach(el=>{
        if(el.getBoundingClientRect().top<innerHeight) return;
        gsap.fromTo(el,{y:12},{y:0,duration:.65,ease:'power2.out',clearProps:'transform',scrollTrigger:{trigger:el,start:'top 92%',once:true}});
      });
    }
    if(!coarse&&matchMedia('(hover: hover)').matches){
      $$('.card .thumb').forEach(el=>{
        const art=el.querySelector('svg');if(!art)return;
        const x=gsap.quickTo(art,'x',{duration:.4,ease:'power3.out'}),y=gsap.quickTo(art,'y',{duration:.4,ease:'power3.out'});
        const move=e=>{const r=el.getBoundingClientRect();x((e.clientX-r.left-r.width/2)*.035);y((e.clientY-r.top-r.height/2)*.035)};
        const leave=()=>{x(0);y(0)};
        el.addEventListener('pointermove',move);el.addEventListener('pointerleave',leave);
        // context cleanup is registered explicitly, not via a second animation context
        postCleanups.push(()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerleave',leave);x.tween.kill();y.tween.kill();gsap.set(art,{clearProps:'transform'})});
      });
    }
  });
}
const postCleanups=[];
document.addEventListener('portfolio:complete',startPostMotion);
document.addEventListener('portfolio:reset',()=>{postCleanups.splice(0).forEach(fn=>fn());stopPostMotion()});

/* ---------- fail-safes + startup ---------- */
setTimeout(()=>{
  if(engineCapable&&started&&!finished&&!paused&&buildDone===0&&boot?.classList.contains('off'))emergencyReveal('fallback');
},9000);
setInterval(()=>{
  if(engineCapable&&started&&!finished&&!paused&&(auto||touring||visibleBuilding)&&Date.now()-lastProgressAt>10500)emergencyReveal('stalled');
},2500);

if(!engineCapable||reduce){
  skipBuild();
  setStatus('Fertig');
}else{
  root.classList.add('motion-ready');
  root.dataset.motionEngine=motionDriver;
  updatePlayIcon();
  if(root.classList.contains('instant'))skipBuild();
  else replayTimer=setTimeout(()=>{if(!started)start()},420);
}

})();
