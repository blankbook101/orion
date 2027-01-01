'use strict';
/* HV Adventure — fly, fight, chart new systems and witness cosmic events */
const $=function(id){return document.getElementById(id);};
const TAU=Math.PI*2;
const clamp=function(v,a,b){return v<a?a:(v>b?b:v);};
const lerp=function(a,b,t){return a+(b-a)*t;};
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse=matchMedia('(pointer: coarse)').matches;
/* how much this device can draw: particle amounts, planet detail, sharpness */
const TIERSET={low:{px:1,fx:.35,seg:32},med:{px:1.5,fx:.7,seg:48},high:{px:2,fx:1,seg:64}};
function deviceTier(){const mem=navigator.deviceMemory||4,cores=navigator.hardwareConcurrency||4;if(cores<=2||(coarse&&(mem<=4||cores<=4)))return 'low';return !coarse&&cores>=8?'high':'med';}
let TIER=TIERSET[deviceTier()],resScale=1,slowFor=0,fastFor=0;
function mulberry32(s){let a=s>>>0;return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function pick(r,a){return a[Math.floor(r()*a.length)];}
function fmt(n){return Math.floor(n).toLocaleString();}
function makeNoise(seed){
 const r=mulberry32(seed),p=new Uint8Array(512),t=[];
 for(let i=0;i<256;i++)t[i]=i;
 for(let i=255;i>0;i--){const j=Math.floor(r()*(i+1));const tmp=t[i];t[i]=t[j];t[j]=tmp;}
 for(let i=0;i<512;i++)p[i]=t[i&255];
 function fade(x){return x*x*(3-2*x);}
 function n2(x,y){const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi;
  function h(a,b){return p[(p[a&255]+b)&255]/255;}
  const u=fade(xf),v=fade(yf);
  return lerp(lerp(h(xi,yi),h(xi+1,yi),u),lerp(h(xi,yi+1),h(xi+1,yi+1),u),v);}
 function fbm(x,y,o){o=o||4;let a=.5,f=1,s=0,n=0;for(let i=0;i<o;i++){s+=n2(x*f,y*f)*a;n+=a;a*=.5;f*=2.03;}return s/n;}
 return {n2:n2,fbm:fbm};
}
const SYL1=['Ve','Ka','Tho','Ny','Ae','Sol','Mor','Ily','Cra','Zen','Ou','Rha','Lumi','Syl','Ethe','Va'];
const SYL2=['los','rin','veth','mara','dun','xis','phel','nova','gorn','thei','quil','ssar','lith','riel'];
const SYL3=[' Prime',' Minor',' Major',' IX',' VII',' Reach',' Deep',' Crown',' Veil',' Song'];
function genName(r){return pick(r,SYL1)+pick(r,SYL2)+(r()<.5?pick(r,SYL3):'');}
/* ---------------- data ---------------- */
const BIOMES={
 lush:{n:'Verdant Dream',sky:['#2a1a5e','#7ec9e8'],fog:'#6a5aa8',hemi:['#b8a8ff','#2f5f4f'],sun:'#ffe8c9',cols:['#2f7f6b','#3fae8a','#8fffd9','#5a6f8a','#d9c9a8'],water:{lvl:4,col:'#2f9fdf'},flora:['tree','mush','berry'],atmo:'#7dffb0',glow:'#58ffb1',desc:'Bioluminescent forests under a breathing aurora.'},
 ocean:{n:'Tide of Glass',sky:['#1a2a6e','#5aa8e8'],fog:'#5a7ac9',hemi:['#a8d9ff','#1f4f7f'],sun:'#fff2d9',cols:['#2f6f9f','#3f9fb0','#a8ffe8','#5a6f8a','#e8d9c9'],water:{lvl:14,col:'#2f8fd9'},flora:['fern','mush','berry'],atmo:'#7dc9ff',glow:'#7dc9ff',desc:'A luminous sea that hums back at the sky.'},
 ice:{n:'Frozen Hymn',sky:['#2a2a6e','#a8c9f2'],fog:'#8a9ad9',hemi:['#e8f2ff','#4a5f9a'],sun:'#e8f2ff',cols:['#5a7ab8','#8ab8e8','#e8faff','#4a5a8a','#c9d9f2'],water:null,flora:['spire','fan','berry'],atmo:'#c9f2ff',glow:'#a8f7ff',desc:'Glaciers singing ten thousand years of starlight.'},
 scorched:{n:'Ember Lullaby',sky:['#4e1a3e','#e87a5a'],fog:'#c96a7a',hemi:['#ffd9c9','#5e2a3a'],sun:'#ffd9a8',cols:['#7f2a4a','#b84a5a','#ffb37a','#4a2a3a','#e8a88a'],water:{lvl:-8,col:'#ff6a3d',lava:true},flora:['vent','column','berry'],atmo:'#ff9a6a',glow:'#ffb347',desc:'Lava rivers writing love letters in fire.'},
 toxic:{n:'Violet Reverie',sky:['#3a1a6e','#b06bff'],fog:'#9a6ad9',hemi:['#e8c9ff','#4a2a6f'],sun:'#f2e2ff',cols:['#5a2f8f','#8a4fb0','#e88aff','#4a3a6a','#c9a8e8'],water:{lvl:2,col:'#9a3fd9'},flora:['stalk','bubble','berry'],atmo:'#e0b3ff',glow:'#ff9ad5',desc:'Purple forests breathing in perfect unison.'},
 ash:{n:'Pale Whisper',sky:['#2a2a4e','#8a8fc9'],fog:'#7a7ab8',hemi:['#d9d9f2','#3a3f55'],sun:'#e8e8f2',cols:['#4a4f75','#7a80a8','#d9e2ff','#3a3f55','#b8c0e8'],water:null,flora:['column','spire','berry'],atmo:'#c9d2ff',glow:'#c9b8ff',desc:'Ice and ash deciding, gently, how to glow.'},
 gas:{n:'Storm Cantata',sky:['#3a1a6e','#b06bff'],fog:'#9a6ad9',hemi:['#e8c9ff','#4a2a6f'],sun:'#f2e2ff',cols:['#b06bff','#8a4fd9','#e0b3ff','#4a2a8a','#c9a8d9'],water:null,flora:[],atmo:'#e0b3ff',glow:'#e0b3ff',desc:'Storms spelling patterns no cipher has cracked.'}
};
const BIOME_ORDER=['lush','ocean','ice','scorched','toxic','gas','ash'];
const SYSTEMS=[
 {name:'Aurel Reach',g1:'#7df9ff',g2:'#58ffb1',g3:'#c9b8ff',nebA:'#123a4e',nebB:'#1a4a3e',sunCol:'#ffd27a',sunR:340,foe:'#ff5c8a',pirates:3,
  planets:[
   {name:'Haven',biome:'lush',r:620,pos:[2600,300,-1800],home:true,lore:'Your homestead. The aurora here learned your name first.'},
   {name:'Nerissa',biome:'ocean',r:540,pos:[-3400,-200,2600],ring:true,moon:true,lore:'Sonar blooms at dusk sing back at your scanners.'},
   {name:'Coldveil',biome:'ice',r:470,pos:[800,900,4200],lore:'A frozen archive of the first starlight.'}],
  station:{near:0,off:[950,220,650],name:'Wayfarer Dock'},
  boss:{kind:0,name:'THE HOLLOW MAW',sub:'Devourer of the Reach',hp:950,pos:[-1400,500,-5200],col:'#7df9ff',relic:'AUREL RELIC',intro:'It swallowed a moon whole. Your warp drive hums in its stomach.'}},
 {name:'Violet Expanse',g1:'#b06bff',g2:'#ff9ad5',g3:'#e0b3ff',nebA:'#2a0a4a',nebB:'#4a1a5a',sunCol:'#ff9adf',sunR:300,foe:'#ff5c8a',pirates:4,
  planets:[
   {name:'Vesper Major',biome:'gas',r:720,pos:[2900,-300,2200],ring:true,lore:'Its storms spell out patterns no cipher has cracked.'},
   {name:'Thistle',biome:'toxic',r:560,pos:[-2800,500,-2400],lore:'The colonists swear the planet waved goodbye.'},
   {name:'Glasswind',biome:'ice',r:460,pos:[1200,800,-4200],moon:true,lore:'Crystal dunes ringing like bells.'}],
  station:{near:1,off:[850,300,500],name:'Vesper Anchorage'},
  boss:{kind:1,name:'THE PRISM SERPENT',sub:'Light-bender of the Expanse',hp:1350,pos:[3400,-700,-3800],col:'#ff9ad5',relic:'VESPER RELIC',intro:'Every color it bends becomes a blade.'}},
 {name:'Cinder Crown',g1:'#ffb347',g2:'#ff6a3d',g3:'#ffd98a',nebA:'#4a1a0a',nebB:'#5a2a10',sunCol:'#ff8a3d',sunR:380,foe:'#ff5c8a',pirates:5,
  planets:[
   {name:'Emberfall',biome:'scorched',r:640,pos:[-2600,400,2400],lore:'Whoever built this forge left the oven on.'},
   {name:'Pale Ember',biome:'ash',r:500,pos:[2400,-500,-2600],moon:true,lore:'A world that cannot decide how to end.'},
   {name:'Null’s Pyre',biome:'gas',r:760,pos:[-1800,900,-4600],ring:true,lore:'A candle beside the Sovereign’s throne.'}],
  station:{near:0,off:[900,260,-550],name:'Emberfall Relay'},
  boss:{kind:2,name:'THE NULL SOVEREIGN',sub:'Crowned silence of the Cinder',hp:1900,pos:[-2600,1000,4800],col:'#ffd98a',relic:'CINDER RELIC',intro:'It has outlived three civilizations. Not you.'}}
];
const CREW_DEF=[
 {name:'Capt. Vega',role:'Interceptor',col:'#7dc9ff',cost:150,lines:['On your wing, Captain.','Contact bearing red — engaging.','That one had it coming.','Nice flying. Mostly.','The void blinked first.']},
 {name:'Capt. Orin',role:'Bulwark',col:'#ffd98a',cost:250,lines:['Bulwark online. Stay behind me.','I count three. Rude.','Haven raised me. I fight for it.','Reloading — cover me.','Scanning the drift… clear.']}
];
const DIFFS=[{n:'Cadet',dmg:.6,hp:.8},{n:'Pilot',dmg:1,hp:1},{n:'Veteran',dmg:1.45,hp:1.3}];
const OBJ=[
 {p:function(g){return Math.min(1,g.player.moved/600);},t:function(g){return 'Fly '+Math.floor(Math.min(600,g.player.moved))+'/600 u';}},
 {p:function(g){return Math.min(1,g.mined/15);},t:function(g){return 'Mine alloys '+Math.min(15,g.mined)+'/15 (shoot asteroids)';}},
 {p:function(g){return Math.min(1,g.stats.scans);},t:function(){return 'Survey a world: aim at a planet, hold SCAN (E)';}},
 {p:function(g){return g.docked?1:0;},t:function(){return 'Dock at the station (E near the ring)';}},
 {p:function(g){return Object.keys(g.enc.events).length?1:0;},t:function(){return 'Engage the warp drive (⟿ or G) and witness an event';}},
 {p:function(g){return g.relics[0]?1:0;},t:function(){return 'Break the Hollow Maw: follow the red signal';}},
 {p:function(g){return g.reach>=3?1:0;},t:function(){return 'Chart a new system beyond the three galaxies (M)';}},
 {p:function(g){return g.relics[1]?1:0;},t:function(){return 'Break the Prism Serpent';}},
 {p:function(g){return g.relics[2]?1:0;},t:function(){return 'Break the Null Sovereign';}},
 {p:function(){return 0;},t:function(){return 'Free exploration: the universe has no edge';}}
];
const SAVE_KEY='hv.adventure.v1';

/* ---------------- audio ---------------- */
const SND=(function(){
 let ctx=null,master=null,mg=null,eng=null,engF=null,engG=null,windG=null,windF=null,padO=[],padF=null,ready=false,on=true,pluck=0,chord=0,ci=0,boss=false;
 const SC=[[220,261.6,329.6,392,440],[196,233.1,293.7,349.2,415.3],[174.6,220,261.6,311.1,392]];
 let sc=SC[0];
 function ensure(){
  if(ready)return;
  const A=window.AudioContext||window.webkitAudioContext;if(!A)return;
  try{
   ctx=new A();master=ctx.createGain();master.gain.value=on?.9:0;master.connect(ctx.destination);
   mg=ctx.createGain();mg.gain.value=.14;mg.connect(master);
   padF=ctx.createBiquadFilter();padF.type='lowpass';padF.frequency.value=700;padF.connect(mg);
   const defs=[[0,.05],[6,.04],[-5,.035]];
   for(let i=0;i<defs.length;i++){const o=ctx.createOscillator(),og=ctx.createGain();o.type='sawtooth';o.frequency.value=110;o.detune.value=defs[i][0];og.gain.value=defs[i][1];o.connect(og);og.connect(padF);o.start();padO.push(o);}
   const lfo=ctx.createOscillator(),lg=ctx.createGain();lfo.frequency.value=.06;lg.gain.value=240;lfo.connect(lg);lg.connect(padF.frequency);lfo.start();
   const len=2*ctx.sampleRate,b=ctx.createBuffer(1,len,ctx.sampleRate),d=b.getChannelData(0);
   for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
   const ns=ctx.createBufferSource();ns.buffer=b;ns.loop=true;
   engF=ctx.createBiquadFilter();engF.type='bandpass';engF.frequency.value=220;engF.Q.value=1.2;
   engG=ctx.createGain();engG.gain.value=0;ns.connect(engF);engF.connect(engG);engG.connect(master);
   const ns2=ctx.createBufferSource();ns2.buffer=b;ns2.loop=true;
   windF=ctx.createBiquadFilter();windF.type='bandpass';windF.frequency.value=500;windF.Q.value=.7;
   windG=ctx.createGain();windG.gain.value=0;ns2.connect(windF);windF.connect(windG);windG.connect(master);
   ns.start();ns2.start();
   eng=ctx.createOscillator();eng.type='sawtooth';eng.frequency.value=48;
   const eg=ctx.createGain();eg.gain.value=.5;eng.connect(eg);eg.connect(engF);eng.start();
   ready=true;ctx.resume().catch(function(){});syncBtn();
  }catch(e){}
 }
 function tone(f0,f1,dur,type,vol,when){
  if(!ready||!on)return;when=when||0;
  const t=ctx.currentTime+when,o=ctx.createOscillator(),g=ctx.createGain();
  o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(Math.max(1,f1),t+dur);
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  o.connect(g);g.connect(master);o.start(t);o.stop(t+dur+.05);
 }
 function noise(dur,f0,f1,vol,type,when){
  if(!ready||!on)return;type=type||'lowpass';when=when||0;
  const t=ctx.currentTime+when,len=Math.max(1,Math.floor(ctx.sampleRate*dur)),b=ctx.createBuffer(1,len,ctx.sampleRate),d=b.getChannelData(0);
  for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*(1-i/len);
  const s=ctx.createBufferSource();s.buffer=b;const f=ctx.createBiquadFilter();f.type=type;
  f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+dur);
  const g=ctx.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  s.connect(f);f.connect(g);g.connect(master);s.start(t);
 }
 const S={
  laser:function(){tone(880,240,.09,'square',.055);},
  foe:function(){tone(320,140,.12,'sawtooth',.04);},
  hit:function(){noise(.1,1800,300,.12);},
  boom:function(){noise(.5,500,60,.3);tone(150,40,.4,'sine',.25);},
  bigBoom:function(){noise(.9,700,40,.4);tone(120,28,.8,'sine',.35);noise(.6,300,50,.25,'lowpass',.15);},
  pickup:function(){tone(660,990,.09,'sine',.06);tone(990,1320,.09,'sine',.045,.06);},
  berry:function(){tone(740,1180,.1,'sine',.06);tone(1180,1560,.12,'sine',.04,.07);},
  scan:function(){tone(440,880,.3,'sine',.05);},
  scanDone:function(){[523,659,784].forEach(function(f,i){tone(f,f,.16,'sine',.08,i*.1);});},
  warp:function(){noise(.9,200,2600,.22,'bandpass');tone(180,720,.9,'sine',.08);},
  build:function(){tone(90,60,.14,'sine',.2);noise(.08,2000,800,.08,'highpass',.02);},
  ui:function(){tone(520,700,.05,'sine',.045);},
  dash:function(){noise(.18,900,2400,.1,'bandpass');},
  level:function(){[523,659,784,1046].forEach(function(f,i){tone(f,f,.16,'triangle',.08,i*.09);});},
  roar:function(){tone(70,28,1.2,'sawtooth',.3);noise(1,300,60,.25);},
  alarm:function(){[0,.22,.44].forEach(function(w){tone(620,620,.12,'square',.06,w);tone(470,470,.12,'square',.06,w+.11);});},
  relic:function(){[261.6,329.6,392,493.9].forEach(function(f,i){tone(f,f,1.4,'sine',.06,i*.06);});},
  coin:function(){tone(880,1174,.08,'square',.045);},
  err:function(){tone(220,160,.15,'square',.05);},
  purr:function(){tone(180,140,.16,'sine',.05);tone(90,80,.18,'sine',.04,.02);},
  feed:function(){tone(520,380,.08,'triangle',.07);tone(660,520,.08,'triangle',.06,.09);},
  bond:function(){[392,493.9,587.3,784].forEach(function(f,i){tone(f,f,.5,'sine',.08,i*.11);});noise(.5,1200,3000,.06,'bandpass',.2);},
  claim:function(){[261.6,329.6,392,523.3].forEach(function(f,i){tone(f,f,.6,'triangle',.09,i*.13);});tone(1046,1046,.8,'sine',.05,.5);},
  chirp:function(f){tone(f,f*1.4,.12,'sine',.035);tone(f*1.4,f*1.1,.1,'sine',.025,.1);}
 };
 function play(n,arg){if(S[n])S[n](arg);}
 function frame(dt,gal,throttle,boost,pulse,surface){
  if(!ready||!on||!ctx||ctx.state!=='running')return;
  sc=SC[gal%3]||SC[0];const t=ctx.currentTime;
  const eg=surface?.02+throttle*.05:.03+throttle*.09+(boost?.05:0)+(pulse?.09:0);
  engG.gain.setTargetAtTime(eg,t,.12);
  engF.frequency.setTargetAtTime(surface?300+throttle*300:200+throttle*500+(boost?400:0)+(pulse?900:0),t,.15);
  eng.frequency.setTargetAtTime(surface?60+throttle*40:48+throttle*70+(pulse?60:0),t,.15);
  windG.gain.setTargetAtTime(surface?.025+throttle*.03:(pulse?.06:(boost?.03:0)),t,.2);
  windF.frequency.setTargetAtTime(surface?400:900+(pulse?800:0),t,.2);
  chord-=dt;
  if(chord<=0){chord=9;ci=(ci+1)%3;const root=sc[ci]*(boss?.5:1);
   for(let i=0;i<padO.length;i++)padO[i].frequency.setTargetAtTime(root*[1,1.5,1][i]*(i===2?.5:1),t,1.2);
   padF.frequency.setTargetAtTime(boss?1400:(surface?900:700),t,1);}
  pluck-=dt;
  if(pluck<=0){pluck=boss?1.4:3.4+Math.random()*2.4;const f=sc[Math.floor(Math.random()*sc.length)]*(Math.random()<.4?2:1);tone(f,f*.995,.5,'triangle',boss?.045:.035);}
 }
 function setBoss(b){boss=b;}
 function setOn(v){on=v;if(master&&ctx)master.gain.setTargetAtTime(v?.9:0,ctx.currentTime,.08);if(v){ensure();if(ctx)ctx.resume().catch(function(){});}syncBtn();}
 function syncBtn(){$('bSound').textContent=on?'🔊':'🔇';document.querySelectorAll('#pAudio button').forEach(function(b){b.classList.toggle('on',(b.dataset.a==='1')===on);});}
 document.addEventListener('visibilitychange',function(){if(!ctx)return;if(document.hidden)ctx.suspend().catch(function(){});else if(on)ctx.resume().catch(function(){});});
 return {ensure:ensure,play:play,frame:frame,setBoss:setBoss,setOn:setOn,syncBtn:syncBtn,get on(){return on;}};
})();
let gestured=false;
function gesture(){if(gestured)return;gestured=true;SND.ensure();}
document.addEventListener('pointerdown',gesture,{passive:true});
document.addEventListener('keydown',gesture);

/* ---------------- state ---------------- */
const G={
 mode:'title',env:'space',diff:1,quality:'auto',render:coarse?'raster':'rt',
 res:{credits:80,alloys:30,crystals:0,fuel:70},fuelMax:100,xp:0,level:1,hullMax:100,ups:{hull:0,dmg:0,spd:0},
 relics:[false,false,false],scanned:{},mined:0,docked:false,crew:[],objIdx:0,universe:1,reach:2,pity:0,pending:null,ended:false,firing:false,
 enc:{planets:{},events:{}},encNew:0,
 stats:{kills:0,scans:0,time:0,deaths:0,warps:0,drives:0},
 sysIdx:0,sys:null,
 player:{pos:null,yaw:0,pitch:0,roll:0,vel:null,throttle:0,hp:100,shield:40,shieldMax:40,fireCd:0,inv:0,hitT:9,moved:0,boost:false,pulse:false},
 cam:{pos:null,shake:0},time:0,timeScale:1,slowT:0,pirates:[],boss:null,
 bullets:[],eBullets:[],mines:[],beams:[],pickups:[],parts:[],warpT:0,warpTo:null,
 scanT:null,scanProg:0,interact:null,chatterT:14,endT:0,fps:60,spp:0,uiOpening:false,dockTab:'refit',mapSel:null,
 codexTab:'planets',codexFilter:'all',codexSearch:'',codexSel:null
};
let T=window.THREE,renderer=null,scene=null,camera=null,spaceG=null,skySpace=null,sunMesh=null,shipMesh=null,shipGlow=null,streaks=null,rayc=null;
let spaceSkyMat=null,planetMats=[],ringMats=[],rtMats=[];
let asteroidMesh=null,asteroids=[],station=null,stationRing=null,planets3=[],moonPivots=[],bossObj=null;
let pBoltMesh=null,eBoltMesh=null,partPts=null,partGeo=null,pickMesh=null,glowTex=null,dotTex=null;
let crewMeshes=[],pirateMeshes=[];

let firstFrame=false;
const PT={ready:false,mat:null,disp:null,quad:null,scene:null,cam:null,a:null,b:null,n:0,lastP:null,lastQ:null};
const keys={};
let mouse={x:0,y:0,down:false,locked:false};
let joy={x:0,y:0,active:false,id:null};
let touchFire=false,touchBoost=false,touchPulse=false,touchAct=false,touchActEdge=false,touchMode=coarse,lookDrag=null;
if(touchMode)document.body.classList.add('touch');
addEventListener('touchstart',function(){if(!touchMode){touchMode=true;document.body.classList.add('touch');}},{passive:true,once:true});

/* ---------------- save ---------------- */
let canSave=true;
function save(){
 if(G.mode==='title'||!G.player.pos)return;
 try{
  const own=CO.on&&!CO.host&&CO.own?CO.own:G;
  const d={v:1,diff:G.diff,quality:G.quality,render:G.render,audio:SND.on,res:G.res,xp:G.xp,level:G.level,hullMax:G.hullMax,ups:G.ups,relics:own.relics,scanned:G.scanned,mined:G.mined,docked:G.docked,crew:G.crew.map(function(c){return {slot:c.slot,kills:c.kills};}),objIdx:G.objIdx,stats:G.stats,sysIdx:own.sysIdx,universe:own.universe,reach:own.reach,pity:G.pity,pending:G.pending,ended:G.ended,hp:G.player.hp,enc:G.enc};
  localStorage.setItem(SAVE_KEY,JSON.stringify(d));
  const s=$('saveDot');s.classList.add('show');setTimeout(function(){s.classList.remove('show');},1100);
 }catch(e){if(canSave){canSave=false;toast('Saving unavailable on this device');}}
}
function loadSave(){try{const s=localStorage.getItem(SAVE_KEY);return s?JSON.parse(s):null;}catch(e){return null;}}
function clearSave(){try{localStorage.removeItem(SAVE_KEY);}catch(e){}}

/* ---------------- GLSL ---------------- */
const NOISE=[
'float hash1(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}',
'float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);',
' float a=hash1(i),b=hash1(i+vec3(1,0,0)),c=hash1(i+vec3(0,1,0)),d=hash1(i+vec3(1,1,0));',
' float e=hash1(i+vec3(0,0,1)),g=hash1(i+vec3(1,0,1)),h=hash1(i+vec3(0,1,1)),k=hash1(i+vec3(1,1,1));',
' return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),mix(mix(e,g,f.x),mix(h,k,f.x),f.y),f.z);}',
'float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<3;i++){s+=vnoise(p)*a;p*=2.03;a*=.5;}return s;}'
].join('\n');
const ALBEDO=[
'vec3 planetAlbedo(vec3 lp,float seed,float type,vec3 A,vec3 B,float water,out float spec,out vec3 emis){',
' spec=0.;emis=vec3(0.);float h=fbm(lp*3.0+seed);vec3 alb=mix(A,B,smoothstep(.3,.72,h));',
' if(type==5.){float band=sin(lp.y*14.+fbm(lp*2.+seed)*4.)*.5+.5;alb=mix(A,B,band);return alb;}',
' if(water>0.&&h<water){alb=mix(alb,vec3(.1,.3,.5),.8);spec=1.;',
'  if(type==3.){alb=vec3(1.,.4,.15);emis=vec3(1.,.4,.1)*.7;spec=0.;}',
'  if(type==4.)alb=vec3(.5,.15,.7);}',
' float polar=smoothstep(.62,.85,abs(lp.y));',
' if(type==2.)alb=mix(alb,vec3(.95,.98,1.),max(polar,.55));',
' else if(type==0.)alb=mix(alb,vec3(.9,.96,1.),polar);',
' float vein=1.-abs(fbm(lp*7.+seed*2.)*2.-1.);',
' emis+=B*smoothstep(.86,.97,vein)*.55;',
' return alb;}'
].join('\n');

/* ---------------- boot ---------------- */
function boot(){
 T=window.THREE;
 renderer=new T.WebGLRenderer({canvas:$('game'),antialias:deviceTier()!=='low',powerPreference:'high-performance'});
 if(!renderer.getContext())throw new Error('no WebGL context');
 scene=new T.Scene();
 camera=new T.PerspectiveCamera(74,innerWidth/innerHeight,.5,32000);
 rayc=new T.Raycaster();
 G.player.pos=new T.Vector3();G.player.vel=new T.Vector3();G.cam.pos=new T.Vector3();
 spaceG=new T.Group();scene.add(spaceG);
 const dl=new T.DirectionalLight(0xffffff,1.15);dl.name='sun';scene.add(dl);scene.add(dl.target);
 const hl=new T.HemisphereLight(0x88aaff,0x0a0a14,.55);hl.name='hemi';scene.add(hl);
 glowTex=makeGlowTex();dotTex=makeDotTex();
 buildSky();buildShip();buildPools();buildStreaks();
 initTouch();initInput();initUI();initEventInput();
 const s=loadSave();if(s){G.universe=s.universe||1;G.quality=s.quality||'auto';applyQuality();}
 enterSystem(0,false);
 G.player.pos.copy(G.sys.planets3[0].pos).add(new T.Vector3(0,180,1150));
 G.cam.pos.copy(G.player.pos);
 resize();addEventListener('resize',resize);
 document.addEventListener('visibilitychange',function(){if(document.hidden&&G.mode==='play'&&!CO.on)openPause();if(document.hidden)save();});
 addEventListener('beforeunload',function(){if(G.mode!=='title')save();});
 refreshTitle();setMode('title');SND.syncBtn();setRender(G.render);
 requestAnimationFrame(loop);
 Orion.send('ready',{game:'hv'});
}
function applyQuality(){TIER=TIERSET[G.quality==='auto'?deviceTier():G.quality]||TIERSET.med;resScale=1;}
function makeGlowTex(){const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),gr=g.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.25,'rgba(255,255,255,.55)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);return new T.CanvasTexture(c);}
function makeDotTex(){const c=document.createElement('canvas');c.width=c.height=32;const g=c.getContext('2d'),gr=g.createRadialGradient(16,16,0,16,16,16);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.5,'rgba(255,255,255,.4)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,32,32);return new T.CanvasTexture(c);}
function sprite(col,scale,op){const m=new T.SpriteMaterial({map:glowTex,color:col,transparent:true,opacity:op===undefined?1:op,blending:T.AdditiveBlending,depthWrite:false});const s=new T.Sprite(m);s.scale.set(scale,scale,1);return s;}
function resize(){
 if(!renderer)return;
 renderer.setPixelRatio(Math.max(.5,Math.min(devicePixelRatio||1,TIER.px)*resScale));
 renderer.setSize(innerWidth,innerHeight);
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
 if(PT.ready)PTresize();
}
/* keep the frame rate up: lower sharpness when slow, raise it again when there is room */
function adapt(){
 if(G.quality!=='auto')return;
 if(G.fps<38){slowFor++;fastFor=0;}else if(G.fps>55){fastFor++;slowFor=0;}else slowFor=fastFor=0;
 if(slowFor>=5&&resScale>.55){resScale=Math.max(.55,resScale-.15);slowFor=0;resize();}
 else if(fastFor>=10&&resScale<1){resScale=Math.min(1,resScale+.1);fastFor=0;resize();}
}

/* ---------------- sky ---------------- */
function buildSky(){
 const vs='varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
 spaceSkyMat=new T.ShaderMaterial({
  uniforms:{uTime:{value:0},uA:{value:new T.Color('#123a4e')},uB:{value:new T.Color('#1a4a3e')},uSunDir:{value:new T.Vector3(1,0,0)},uSunCol:{value:new T.Color('#ffd27a')},uRT:{value:1}},
  vertexShader:vs,
  fragmentShader:NOISE+'\nvarying vec3 vDir;uniform float uTime,uRT;uniform vec3 uA,uB,uSunCol,uSunDir;void main(){vec3 d=normalize(vDir);float n1=fbm(d*2.6),n2=fbm(d*5.2+7.);vec3 col=mix(uA,uB,n1)*n2*.9;col+=mix(uA,uB,.5)*pow(1.-abs(dot(d,normalize(vec3(.3,1.,.2)))),6.)*.25;vec3 p=d*180.;vec3 id=floor(p);float h=hash1(id);if(h>.968){col+=vec3(.9,.95,1.)*smoothstep(.16,.0,length(fract(p)-.5))*(h-.968)*26.;}float sd=max(dot(d,uSunDir),0.);col+=uSunCol*pow(sd,900.)*3.;float wisps=uRT>0.5?fbm(d*24.+uTime*.02):1.;col+=uSunCol*pow(sd,60.)*.5*mix(.7,wisps,.6);col+=uSunCol*pow(sd,14.)*.12;gl_FragColor=vec4(col,1.);}',
  side:T.BackSide,depthWrite:false,fog:false});
 skySpace=new T.Mesh(new T.SphereGeometry(15000,32,20),spaceSkyMat);skySpace.frustumCulled=false;scene.add(skySpace);
 rtMats.push(spaceSkyMat);
}

/* ---------------- geometry helpers ---------------- */
function M(x,y,z,rx,ry,rz,s){rx=rx||0;ry=ry||0;rz=rz||0;s=s===undefined?1:s;const m=new T.Matrix4();m.compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),new T.Vector3(s,s,s));return m;}
function mergeParts(parts){
 const pos=[],nor=[],col=[];const m=new T.Matrix4(),nm=new T.Matrix3(),v=new T.Vector3(),c=new T.Color();
 for(let p=0;p<parts.length;p++){
  const part=parts[p];const g=part.geo.index?part.geo.toNonIndexed():part.geo;
  const pa=g.attributes.position,na=g.attributes.normal;
  m.copy(part.matrix||new T.Matrix4());nm.getNormalMatrix(m);c.set(part.color||'#ffffff');
  for(let i=0;i<pa.count;i++){v.fromBufferAttribute(pa,i).applyMatrix4(m);pos.push(v.x,v.y,v.z);v.fromBufferAttribute(na,i).applyMatrix3(nm).normalize();nor.push(v.x,v.y,v.z);col.push(c.r,c.g,c.b);}
  if(g!==part.geo)g.dispose();part.geo.dispose();
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));
 g.setAttribute('color',new T.Float32BufferAttribute(col,3));
 return g;
}
function buildShipGeo(hull,accent){
 return mergeParts([
  {geo:new T.ConeGeometry(2.4,10,6),color:hull,matrix:M(0,0,-2,-Math.PI/2)},
  {geo:new T.BoxGeometry(11,.7,4.4),color:accent,matrix:M(0,-.4,2.4)},
  {geo:new T.BoxGeometry(2.2,1.6,5),color:hull,matrix:M(0,.4,1.5)},
  {geo:new T.SphereGeometry(1.5,10,8),color:'#c9f2ff',matrix:M(0,1.1,-1.2)},
  {geo:new T.BoxGeometry(1,2.6,2.6),color:accent,matrix:M(-5.4,.6,3.2)},
  {geo:new T.BoxGeometry(1,2.6,2.6),color:accent,matrix:M(5.4,.6,3.2)},
  {geo:new T.CylinderGeometry(.9,1.2,2,8),color:'#3a4260',matrix:M(-2.4,0,4.6,Math.PI/2)},
  {geo:new T.CylinderGeometry(.9,1.2,2,8),color:'#3a4260',matrix:M(2.4,0,4.6,Math.PI/2)}]);
}
function buildShip(){
 shipMesh=new T.Mesh(buildShipGeo('#eef2ff','#7df9ff'),new T.MeshPhongMaterial({vertexColors:true,shininess:70,specular:0x8899ff}));
 shipGlow=new T.Group();
 const g1=sprite('#7df9ff',7,.9),g2=sprite('#7df9ff',7,.9);
 g1.position.set(-2.4,0,5.6);g2.position.set(2.4,0,5.6);
 shipGlow.add(g1);shipGlow.add(g2);shipMesh.add(shipGlow);scene.add(shipMesh);
}
function buildPools(){
 const boltGeo=new T.SphereGeometry(1,6,5);boltGeo.scale(.5,.5,3.2);
 pBoltMesh=new T.InstancedMesh(boltGeo,new T.MeshBasicMaterial({color:'#7df9ff',blending:T.AdditiveBlending,transparent:true,depthWrite:false}),64);
 pBoltMesh.frustumCulled=false;scene.add(pBoltMesh);
 eBoltMesh=new T.InstancedMesh(new T.SphereGeometry(2.1,8,6),new T.MeshBasicMaterial({color:'#ff5c8a',blending:T.AdditiveBlending,transparent:true,depthWrite:false}),300);
 eBoltMesh.frustumCulled=false;scene.add(eBoltMesh);
 partGeo=new T.BufferGeometry();const N=700;
 partGeo.setAttribute('position',new T.BufferAttribute(new Float32Array(N*3),3).setUsage(T.DynamicDrawUsage));
 partGeo.setAttribute('aCol',new T.BufferAttribute(new Float32Array(N*3),3).setUsage(T.DynamicDrawUsage));
 partGeo.setAttribute('aSize',new T.BufferAttribute(new Float32Array(N),1).setUsage(T.DynamicDrawUsage));
 const pm=new T.ShaderMaterial({uniforms:{uMap:{value:dotTex}},
  vertexShader:'attribute vec3 aCol;attribute float aSize;varying vec3 vC;void main(){vC=aCol;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=aSize*300./max(1.,-mv.z);gl_Position=projectionMatrix*mv;}',
  fragmentShader:'uniform sampler2D uMap;varying vec3 vC;void main(){gl_FragColor=vec4(vC,texture2D(uMap,gl_PointCoord).a);}',
  transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 partPts=new T.Points(partGeo,pm);partPts.frustumCulled=false;scene.add(partPts);
 pickMesh=new T.InstancedMesh(new T.OctahedronGeometry(2.4),new T.MeshBasicMaterial({color:'#58ffb1',blending:T.AdditiveBlending,transparent:true,depthWrite:false}),40);
 pickMesh.frustumCulled=false;scene.add(pickMesh);
}
function buildStreaks(){
 const N=200,pos=new Float32Array(N*6);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
 streaks=new T.LineSegments(g,new T.LineBasicMaterial({color:'#c9b8ff',transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}));
 streaks.frustumCulled=false;scene.add(streaks);streaks.userData.seeds=[];
 const r=mulberry32(5);for(let i=0;i<N;i++)streaks.userData.seeds.push({a:r()*TAU,d:20+r()*160,z:-r()*600});
}

/* ---------------- system ---------------- */
function disposeGroup(g){
 const mats=new Set();
 g.traverse(function(o){if(o.geometry)o.geometry.dispose();if(o.material){const arr=Array.isArray(o.material)?o.material:[o.material];for(let i=0;i<arr.length;i++)mats.add(arr[i]);}});
 mats.forEach(function(m){if(m!==spaceSkyMat)m.dispose();});
 while(g.children.length)g.remove(g.children[0]);
}
function enterSystem(idx,announce){
 announce=announce!==false;
 disposeGroup(spaceG);
 planetMats=[];ringMats=[];
 rtMats=[spaceSkyMat];
 planets3=[];moonPivots=[];asteroids=[];
 G.pirates=[];G.boss=null;bossObj=null;
 G.bullets=[];G.eBullets=[];G.mines=[];G.beams=[];G.pickups=[];
 pirateMeshes.forEach(function(m){scene.remove(m);});pirateMeshes=[];
 const sys=systemAt(idx);
 G.sysIdx=idx;G.sys=sys;
 document.documentElement.style.setProperty('--g1',sys.g1);
 document.documentElement.style.setProperty('--g2',sys.g2);
 document.documentElement.style.setProperty('--g3',sys.g3);
 spaceSkyMat.uniforms.uA.value.set(sys.nebA);spaceSkyMat.uniforms.uB.value.set(sys.nebB);spaceSkyMat.uniforms.uSunCol.value.set(sys.sunCol);
 scene.fog=null;
 spaceG.visible=true;
 const sunPos=new T.Vector3(-6500,2600,-8000);sys.sunPos=sunPos;
 sunMesh=new T.Mesh(new T.SphereGeometry(sys.sunR,24,18),new T.MeshBasicMaterial({color:sys.sunCol}));
 sunMesh.position.copy(sunPos);spaceG.add(sunMesh);
 const sg=sprite(sys.sunCol,sys.sunR*7,.85);sg.position.copy(sunPos);spaceG.add(sg);
 const streak=sprite(sys.sunCol,sys.sunR*16,.22);streak.scale.set(sys.sunR*20,sys.sunR*2.4,1);streak.position.copy(sunPos);spaceG.add(streak);
 sys.planets3=[];
 for(let i=0;i<sys.planets.length;i++){
  const pc=sys.planets[i];
  const seed=((sys.generated?sys.seed:idx*1000)+i*97+13)%2147480000;
  const B=BIOMES[pc.biome],type=BIOME_ORDER.indexOf(pc.biome);
  const mat=new T.ShaderMaterial({
   uniforms:{uSunDir:{value:new T.Vector3(0,1,0)},uSunCol:{value:new T.Color(sys.sunCol)},uA:{value:new T.Color((pc.cols||B.cols)[1])},uB:{value:new T.Color((pc.cols||B.cols)[2])},uSeed:{value:seed%100},uType:{value:type},uWater:{value:B.water?0.46:0},uTime:{value:0},uRT:{value:G.render==='raster'?0:1},uHome:{value:pc.home?1:0},uHasRing:{value:pc.ring?1:0},uRingN:{value:new T.Vector3(0,1,0)},uRingR0:{value:pc.r*1.4},uRingR1:{value:pc.r*2.1},uCenter:{value:new T.Vector3()},uOthers:{value:[new T.Vector4(),new T.Vector4(),new T.Vector4()]},uOtherCol:{value:[new T.Color(),new T.Color(),new T.Color()]},uNO:{value:0},uSkyA:{value:new T.Color(sys.nebA)},uSkyB:{value:new T.Color(sys.nebB)}},
   vertexShader:'varying vec3 vN,vW,vL;void main(){vL=normalize(position);vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
   fragmentShader:NOISE+'\n'+ALBEDO+'\nvarying vec3 vN,vW,vL;uniform vec3 uSunDir,uSunCol,uA,uB,uCenter,uRingN,uSkyA,uSkyB;uniform float uSeed,uType,uWater,uTime,uRT,uHome,uHasRing,uRingR0,uRingR1;uniform int uNO;uniform vec4 uOthers[3];uniform vec3 uOtherCol[3];float ringBands(float rr){float t=(rr-uRingR0)/(uRingR1-uRingR0);float n=vnoise(vec3(t*26.,uSeed,0.));float a=smoothstep(.25,.55,n);a*=smoothstep(0.,.06,t)*smoothstep(1.,.94,t);return a;}void main(){vec3 n=normalize(vN);vec3 V=normalize(cameraPosition-vW);vec3 sd=normalize(uSunDir);float spec;vec3 emis;vec3 alb=planetAlbedo(vL,uSeed,uType,uA,uB,uWater,spec,emis);float diff=max(dot(n,sd),0.);float sh=1.;if(uHasRing>0.5&&uRT>0.5){float acc=0.;for(int i=0;i<2;i++){vec3 jd=normalize(sd+vec3(hash1(vW+float(i))-.5,hash1(vW*1.3+float(i))-.5,hash1(vW*2.1+float(i))-.5)*.06);float dn=dot(jd,uRingN);if(abs(dn)>1e-4){float t=dot(uCenter-vW,uRingN)/dn;if(t>0.){vec3 hp=vW+jd*t;float rr=length(hp-uCenter);if(rr>uRingR0&&rr<uRingR1)acc+=ringBands(rr)*.85;}}}sh=1.-acc*.5;}vec3 col=alb*(diff*sh*uSunCol*1.5+vec3(.06,.05,.12));col+=emis;if(spec>0.5&&uRT>0.5){vec3 rd=reflect(-V,n);float sp=pow(max(dot(rd,sd),0.),400.)*3.;vec3 rc=mix(uSkyA,uSkyB,.5)*2.;for(int i=0;i<3;i++){if(i>=uNO)break;vec3 oc=uOthers[i].xyz-vW;float t=dot(oc,rd);if(t>0.){float d2=dot(oc,oc)-t*t;float r=uOthers[i].w;if(d2<r*r)rc=uOtherCol[i]*1.2;}}float fres=pow(1.-max(dot(n,V),0.),4.);col+=vec3(sp)*uSunCol+rc*fres*.5;}if(uHome>0.5&&diff<0.04){float h=hash1(floor(vL*90.));if(h>.985&&vL.y<.6)col+=vec3(1.,.8,.5)*(h-.985)*40.*smoothstep(.04,.0,diff);}gl_FragColor=vec4(col,1.);}'
  });
  planetMats.push(mat);rtMats.push(mat);
  const mesh=new T.Mesh(planetGeo(pc.shape,pc.r,seed,TIER.seg),mat);
  mesh.position.fromArray(pc.pos);spaceG.add(mesh);
  const atmo=new T.Mesh(planetGeo(pc.shape,pc.r*1.05,seed,TIER.seg),new T.ShaderMaterial({
   uniforms:{uCol:{value:new T.Color(pc.atmo||B.atmo)},uSunDir:{value:new T.Vector3(0,1,0)}},
   vertexShader:'varying vec3 vN,vW;void main(){vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
   fragmentShader:'varying vec3 vN,vW;uniform vec3 uCol,uSunDir;void main(){vec3 V=normalize(cameraPosition-vW);float f=pow(1.-abs(dot(normalize(vN),V)),3.);float s=max(dot(normalize(vN),normalize(uSunDir)),0.)*.7+.3;gl_FragColor=vec4(uCol*f*s*1.5,f);}',
   transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.FrontSide}));
  atmo.position.copy(mesh.position);spaceG.add(atmo);
  const p3={cfg:pc,mesh:mesh,atmo:atmo,pos:mesh.position,r:pc.r,seed:seed,mat:mat,id:(sys.generated?'g'+sys.seed:idx)+'_'+i};
  if(pc.shape==='twin'){const piv=new T.Group();piv.position.copy(mesh.position);spaceG.add(piv);const tw=new T.Mesh(planetGeo('sphere',pc.r*.4,seed+1,TIER.seg),new T.MeshPhongMaterial({color:(pc.cols||B.cols)[4],shininess:12}));tw.position.set(pc.r*1.5,0,0);piv.add(tw);moonPivots.push({piv:piv,sp:.25});}
  if(pc.ring){
   const tilt=new T.Euler(.5+((seed%10)/10)*.5,0,.3+((seed%7)/7)*.4);
   const rn=new T.Vector3(0,1,0).applyEuler(tilt);
   mat.uniforms.uHasRing.value=1;mat.uniforms.uRingN.value.copy(rn);mat.uniforms.uCenter.value.copy(mesh.position);
   const rm=new T.ShaderMaterial({
    uniforms:{uA:{value:new T.Color((pc.cols||B.cols)[4])},uB:{value:new T.Color(sys.g1)},uSeed:{value:seed%100},uR0:{value:pc.r*1.4},uR1:{value:pc.r*2.1},uSunDir:{value:new T.Vector3(0,1,0)},uSunCol:{value:new T.Color(sys.sunCol)},uCenter:{value:mesh.position.clone()},uPR:{value:pc.r},uRT:{value:G.render==='raster'?0:1}},
    vertexShader:'varying vec3 vW,vL;void main(){vL=position;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader:NOISE+'\nvarying vec3 vW,vL;uniform vec3 uA,uB,uSunCol,uSunDir,uCenter;uniform float uSeed,uR0,uR1,uPR,uRT;void main(){float rr=length(vL.xy);float t=(rr-uR0)/(uR1-uR0);float n=vnoise(vec3(t*26.,uSeed,0.));float a=smoothstep(.25,.55,n)*smoothstep(0.,.06,t)*smoothstep(1.,.94,t);if(a<.02)discard;vec3 sd=normalize(uSunDir);float sh=1.;if(uRT>0.5){vec3 oc=uCenter-vW;float b=dot(oc,sd);float c=dot(oc,oc)-uPR*uPR;float disc=b*b-c;if(disc>0.&&b>0.)sh=.15;}vec3 col=mix(uA,uB,t)*(sh*1.2+.12)*uSunCol;gl_FragColor=vec4(col,a*.85);}',
    transparent:true,side:T.DoubleSide,depthWrite:false});
   ringMats.push(rm);rtMats.push(rm);
   const ring=new T.Mesh(new T.RingGeometry(pc.r*1.4,pc.r*2.1,96,1),rm);
   ring.position.copy(mesh.position);ring.rotation.copy(tilt);ring.rotateX(Math.PI/2);
   spaceG.add(ring);p3.ring=ring;
  }
  if(pc.moon){
   const piv=new T.Group();piv.position.copy(mesh.position);spaceG.add(piv);
   const mr=pc.r*.22;
   const mm=new T.Mesh(new T.SphereGeometry(mr,24,16),new T.MeshPhongMaterial({color:'#b8b0d9',shininess:8}));
   mm.position.set(pc.r*2.6,pc.r*.3,0);piv.add(mm);
   moonPivots.push({piv:piv,sp:.05+((seed%5)/5)*.06});
   p3.moonMesh=mm;p3.moonR=mr;
  }
  planets3.push(p3);sys.planets3.push(p3);
 }
 for(let i=0;i<planets3.length;i++){
  const p=planets3[i];let n=0;
  for(let j=0;j<planets3.length&&n<3;j++){
   const o=planets3[j];if(o===p)continue;
   p.mat.uniforms.uOthers.value[n].set(o.pos.x,o.pos.y,o.pos.z,o.r);
   p.mat.uniforms.uOtherCol.value[n].set((o.cfg.cols||BIOMES[o.cfg.biome].cols)[1]);n++;
  }
  p.mat.uniforms.uNO.value=n;
 }
 const sp=sys.planets3[sys.station.near];
 station=new T.Group();
 station.position.copy(sp.pos).add(new T.Vector3().fromArray(sys.station.off));
 station.add(new T.Mesh(new T.SphereGeometry(46,18,14),new T.MeshPhongMaterial({color:'#9a94b8',shininess:60})));
 stationRing=new T.Mesh(new T.TorusGeometry(120,10,10,48),new T.MeshPhongMaterial({color:'#6a6488',shininess:40,emissive:new T.Color(sys.g1).multiplyScalar(.12)}));
 stationRing.rotation.x=Math.PI/2.3;station.add(stationRing);
 for(let i=0;i<4;i++){const arm=new T.Mesh(new T.BoxGeometry(90,8,8),new T.MeshPhongMaterial({color:'#7a7498'}));arm.rotation.y=i*TAU/4;arm.position.set(Math.cos(i*TAU/4)*60,0,Math.sin(i*TAU/4)*60);station.add(arm);}
 station.add(sprite(sys.g1,180,.3));
 station.userData.name=sys.station.name;spaceG.add(station);
 const r=mulberry32((sys.generated?sys.seed:idx*77)+99);
 const an=70;
 asteroidMesh=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),new T.MeshPhongMaterial({color:'#8a8298',shininess:10,flatShading:true}),an);
 asteroidMesh.frustumCulled=false;
 const m4=new T.Matrix4(),q=new T.Quaternion(),s3=new T.Vector3();
 for(let i=0;i<an;i++){
  const a=r()*TAU,d=1500+r()*4200,y=(r()-.5)*1600,rad=16+r()*44;
  const pos=new T.Vector3(Math.cos(a)*d,y,Math.sin(a)*d);
  q.setFromEuler(new T.Euler(r()*TAU,r()*TAU,r()*TAU));s3.set(rad,rad*(.7+r()*.5),rad);
  m4.compose(pos,q,s3);asteroidMesh.setMatrixAt(i,m4);
  asteroids.push({pos:pos,r:rad,rot:r()*TAU,hp:3,dead:false,respawn:0,crystal:r()<.4,idx:i});
 }
 asteroidMesh.instanceMatrix.needsUpdate=true;spaceG.add(asteroidMesh);
 for(let i=0;i<sys.pirates;i++)spawnPirate(true);
 if(sys.boss&&!G.relics[sys.boss.kind]){bossObj=makeBoss(sys.boss);spaceG.add(bossObj.group);}
 $('sysName').textContent=sys.name.toUpperCase();
 $('galName').textContent=(sys.generated?'Charted system '+(idx+1):'Galaxy '+(idx+1)+' of 3')+' · '+sys.star;
 $('btnPulse').classList.add('show');
 $('bossBar').classList.remove('show');SND.setBoss(false);
 const dl=scene.getObjectByName('sun');dl.intensity=1.2;dl.color.set(sys.sunCol);
 const hl=scene.getObjectByName('hemi');hl.color.set('#9a8aff');hl.groundColor.set('#0a0a14');hl.intensity=.5;
 PTreset();coopSystem();
 if(announce){
  banner(sys.name.toUpperCase(),sys.generated?sys.star.toUpperCase()+' · '+sys.planets.length+' WORLDS':'JUMP COMPLETE','',2.2);
  comms('NAV',sys.g1,'Arrived in '+sys.name+'. '+(sys.boss&&!G.relics[sys.boss.kind]?'A sovereign signal burns on the scope.':(sys.generated?'No chart has ever named these worlds.':'The lane is quiet.')));
 }
 save();
}

/* ---------------- enemies ---------------- */
function fighterGeo(col){return mergeParts([{geo:new T.ConeGeometry(3,12,5),color:col,matrix:M(0,0,-2,-Math.PI/2)},{geo:new T.BoxGeometry(12,.8,4),color:'#3a2a4a',matrix:M(0,0,3)},{geo:new T.SphereGeometry(1.6,8,6),color:'#ff9aaa',matrix:M(0,1,-1)}]);}
function spawnPirate(initial){
 const a=Math.random()*TAU,d=initial?1800+Math.random()*2500:1400;
 const base=G.player.pos;
 const pos=new T.Vector3(base.x+Math.cos(a)*d,base.y+(Math.random()-.5)*800,base.z+Math.sin(a)*d);
 const mesh=new T.Mesh(fighterGeo(G.sys.foe),new T.MeshPhongMaterial({vertexColors:true,shininess:40}));
 mesh.add(sprite(G.sys.foe,10,.6));scene.add(mesh);
 const hp=40*DIFFS[G.diff].hp;
 const f={pos:pos,vel:new T.Vector3(),mesh:mesh,hp:hp,hpMax:hp,r:9,fireCd:1+Math.random()*2,t:Math.random()*10,dead:false,kind:'pirate'};
 G.pirates.push(f);pirateMeshes.push(mesh);return f;
}
function spawnPirateNear(pos){
 const mesh=new T.Mesh(fighterGeo(G.sys.foe),new T.MeshPhongMaterial({vertexColors:true,shininess:40}));
 mesh.add(sprite(G.sys.foe,10,.6));scene.add(mesh);
 const hp=40*DIFFS[G.diff].hp;
 G.pirates.push({pos:pos.clone().add(new T.Vector3((Math.random()-.5)*300,(Math.random()-.5)*300,(Math.random()-.5)*300)),vel:new T.Vector3(),mesh:mesh,hp:hp,hpMax:hp,r:9,fireCd:1.5,t:0,dead:false,kind:'pirate'});
 pirateMeshes.push(mesh);
}
function makeBoss(def){
 const g=new T.Group();g.position.fromArray(def.pos);
 const col=new T.Color(def.col);
 if(def.kind===0){
  for(let i=0;i<3;i++){const ring=new T.Mesh(new T.TorusGeometry(90-i*22,7-i,10,40),new T.MeshPhongMaterial({color:'#2a3a4a',emissive:col.clone().multiplyScalar(.3),shininess:60}));ring.userData.ax=i;g.add(ring);}
  for(let i=0;i<12;i++){const tooth=new T.Mesh(new T.ConeGeometry(9,30,5),new T.MeshPhongMaterial({color:def.col,emissive:col.clone().multiplyScalar(.4)}));const a=i/12*TAU;tooth.position.set(Math.cos(a)*52,Math.sin(a)*52,0);tooth.rotation.z=a-Math.PI/2;g.add(tooth);}
  g.add(new T.Mesh(new T.SphereGeometry(26,20,14),new T.MeshBasicMaterial({color:def.col})));
  g.add(sprite(def.col,220,.5));
 }else if(def.kind===1){
  const head=new T.Mesh(new T.ConeGeometry(34,90,6),new T.MeshPhongMaterial({color:'#6a2a8a',emissive:col.clone().multiplyScalar(.35),shininess:80}));
  head.rotation.x=Math.PI/2;g.add(head);
  const segs=[];
  for(let i=0;i<8;i++){const s=new T.Mesh(new T.SphereGeometry(26-i*2,14,10),new T.MeshPhongMaterial({color:i%2?'#8a3aaa':'#6a2a8a',emissive:col.clone().multiplyScalar(.25)}));g.add(s);segs.push(s);}
  g.userData.segs=segs;g.add(sprite(def.col,180,.5));
 }else{
  g.add(new T.Mesh(new T.DodecahedronGeometry(70),new T.MeshPhongMaterial({color:'#3a2410',emissive:col.clone().multiplyScalar(.3),shininess:70,flatShading:true})));
  for(let i=0;i<6;i++){const spike=new T.Mesh(new T.ConeGeometry(14,70,5),new T.MeshPhongMaterial({color:def.col,emissive:col.clone().multiplyScalar(.5)}));const a=i/6*TAU;spike.position.set(Math.cos(a)*80,20,Math.sin(a)*80);spike.rotation.z=-Math.cos(a)*.7;spike.rotation.x=Math.sin(a)*.7;g.add(spike);}
  const halo=new T.Mesh(new T.TorusGeometry(110,4,8,48),new T.MeshBasicMaterial({color:def.col,transparent:true,opacity:.7}));
  halo.rotation.x=Math.PI/2;g.add(halo);g.userData.halo=halo;
  g.add(new T.Mesh(new T.SphereGeometry(22,16,12),new T.MeshBasicMaterial({color:'#fff'})));
  g.add(sprite(def.col,260,.55));
 }
 const hp=def.hp*DIFFS[G.diff].hp;
 return {def:def,group:g,pos:g.position,hp:hp,hpMax:hp,r:def.kind===1?50:100,active:false,dead:false,phase:1,t:0,patT:2.4,patI:0,spin:0,dashT:0,dashTele:0,dashV:new T.Vector3(),dashTo:new T.Vector3(),hitCd:0,vel:new T.Vector3()};
}

/* ---------------- path tracer (lazy) ---------------- */
function PTinit(){
 if(PT.ready)return;
 PT.scene=new T.Scene();PT.cam=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const vs='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
 const frag=NOISE+'\n'+ALBEDO+'\n'+[
 'varying vec2 vUv;uniform sampler2D uPrev;uniform vec2 uRes;uniform float uFrame,uSeed,uTan,uAspect,uSunR;uniform int uNP,uNR,uND,uBounces;',
 'uniform vec3 uCamPos,uSunPos,uSunCol,uSkyA,uSkyB;uniform mat3 uBasis;',
 'uniform vec4 uP[6],uPC[6],uR[2],uRN[2],uD[10],uDC[10];',
 'float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}',
 'vec3 env(vec3 d){float n1=fbm(d*2.6),n2=fbm(d*5.2+7.);vec3 c=mix(uSkyA,uSkyB,n1)*n2*1.4;vec3 p=d*200.;vec3 id=floor(p);float h=hash1(id);if(h>.972)c+=vec3(.9,.95,1.)*smoothstep(.14,.0,length(fract(p)-.5))*(h-.972)*22.;float sd=max(dot(d,normalize(uSunPos-uCamPos)),0.);c+=uSunCol*pow(sd,600.)*4.+uSunCol*pow(sd,30.)*.4;return c;}',
 'bool hitScene(vec3 o,vec3 d,out float t,out vec3 hp,out vec3 n,out vec3 alb,out vec3 emis,out float spec){t=1e9;bool hit=false;emis=vec3(0.);spec=0.;',
 ' for(int i=0;i<6;i++){if(i>=uNP)break;vec3 oc=uP[i].xyz-o;float b=dot(oc,d);float c=dot(oc,oc)-uP[i].w*uP[i].w;float disc=b*b-c;if(disc>0.){float tt=b-sqrt(disc);if(tt>0.01&&tt<t){t=tt;hit=true;hp=o+d*tt;n=normalize(hp-uP[i].xyz);vec3 lp=(hp-uP[i].xyz)/uP[i].w;float sp;vec3 em;alb=planetAlbedo(lp,uPC[i].w,mod(float(i),7.),uPC[i].rgb,vec3(.6,.65,.7),0.46,sp,em);spec=sp;emis=em;}}}',
 ' {vec3 oc=uSunPos-o;float b=dot(oc,d);float c=dot(oc,oc)-uSunR*uSunR;float disc=b*b-c;if(disc>0.){float tt=b-sqrt(disc);if(tt>0.01&&tt<t){t=tt;hit=true;hp=o+d*tt;n=normalize(hp-uSunPos);alb=vec3(0.);emis=uSunCol*14.;spec=0.;}}}',
 ' for(int i=0;i<2;i++){if(i>=uNR)break;vec3 rn=uRN[i].xyz;float dn=dot(d,rn);if(abs(dn)<1e-5)continue;float tt=dot(uR[i].xyz-o,rn)/dn;if(tt>0.01&&tt<t){vec3 ph=o+d*tt;float rr=length(ph-uR[i].xyz);float r0=uR[i].w,r1=uRN[i].w;if(rr>r0&&rr<r1){float bt=(rr-r0)/(r1-r0);float n=vnoise(vec3(bt*26.,float(i),0.));float a=smoothstep(.25,.55,n)*smoothstep(0.,.06,bt)*smoothstep(1.,.94,bt);if(a>.35){t=tt;hit=true;hp=ph;n=rn*(dn<0.?1.:-1.);alb=mix(vec3(.75,.72,.68),vec3(.6,.65,.75),bt);emis=vec3(0.);spec=0.;}}}}',
 ' for(int i=0;i<10;i++){if(i>=uND)break;vec3 oc=uD[i].xyz-o;float r=uD[i].w;float b=dot(oc,d);float c=dot(oc,oc)-r*r;float disc=b*b-c;if(disc>0.){float tt=b-sqrt(disc);if(tt>0.01&&tt<t){t=tt;hit=true;hp=o+d*tt;n=normalize(hp-uD[i].xyz);alb=uDC[i].rgb;emis=uDC[i].rgb*step(0.5,fract(uDC[i].w));spec=0.;}}}',
 ' return hit;}',
 'bool occluded(vec3 o,vec3 d,float maxT){for(int i=0;i<6;i++){if(i>=uNP)break;vec3 oc=uP[i].xyz-o;float b=dot(oc,d);if(b<0.||b>maxT)continue;float c=dot(oc,oc)-uP[i].w*uP[i].w;if(b*b-c>0.)return true;}for(int i=0;i<10;i++){if(i>=uND)break;vec3 oc=uD[i].xyz-o;float b=dot(oc,d);if(b<0.||b>maxT)continue;float c=dot(oc,oc)-uD[i].w*uD[i].w;if(b*b-c>0.)return true;}return false;}',
 'vec3 sunNEE(vec3 hp,vec3 n,vec3 alb,float seed){vec3 toSun=uSunPos-hp;float dist=length(toSun);vec3 w=normalize(toSun);vec3 u=normalize(cross(w,abs(w.y)<.9?vec3(0,1,0):vec3(1,0,0)));vec3 v=cross(w,u);float a=rnd(vUv*uRes+seed)*6.2831;float rr=sqrt(rnd(vUv*uRes+seed+7.))*uSunR*.9;vec3 sp=uSunPos+u*cos(a)*rr+v*sin(a)*rr;vec3 ld=sp-hp;float l2=dot(ld,ld);ld=normalize(ld);float cosA=max(dot(n,ld),0.);if(cosA<=0.)return vec3(0.);if(occluded(hp+n*.5,ld,sqrt(l2)-uSunR*.5))return vec3(0.);float solid=3.14159*uSunR*uSunR/l2;return alb*uSunCol*14.*cosA*solid*.32;}',
 'vec3 cosine(vec3 n,vec2 s){float a=rnd(s)*6.2831;float r2=rnd(s+3.);float r=sqrt(r2);vec3 u=normalize(cross(n,abs(n.y)<.9?vec3(0,1,0):vec3(1,0,0)));vec3 v=cross(n,u);return normalize(u*cos(a)*r+v*sin(a)*r+n*sqrt(1.-r2));}',
 'void main(){vec2 jitter=vec2(rnd(vUv*uRes+uSeed),rnd(vUv*uRes+uSeed+11.))-.5;vec2 ndc=(vUv*2.-1.)+jitter*2./uRes;vec3 d=normalize(uBasis*vec3(ndc.x*uAspect*uTan,ndc.y*uTan,-1.));vec3 o=uCamPos;vec3 col=vec3(0.);vec3 thr=vec3(1.);float t;vec3 hp,n,alb,emis;float spec;',
 ' for(int b=0;b<3;b++){if(b>uBounces)break;if(!hitScene(o,d,t,hp,n,alb,emis,spec)){col+=thr*env(d);break;}col+=thr*emis;',
 '  if(spec>0.5&&b==0){vec3 rd=reflect(d,n);rd=normalize(rd+cosine(n,vUv*uRes+uSeed+7.)*.06);thr*=mix(alb,vec3(1.),.5)*.9;o=hp+n*.5;d=rd;continue;}',
 '  col+=thr*sunNEE(hp,n,alb,uSeed+float(b)*17.);if(b==uBounces){col+=thr*alb*mix(uSkyA,uSkyB,.5)*1.2;break;}thr*=alb;o=hp+n*.5;d=cosine(n,vUv*uRes+uSeed+float(b)*23.+5.);}',
 ' col=1.-exp(-col*1.1);vec3 prev=texture2D(uPrev,vUv).rgb;vec3 outc=uFrame<0.5?col:(prev*uFrame+col)/(uFrame+1.);gl_FragColor=vec4(outc,1.);}'
 ].join('\n');
 PT.mat=new T.ShaderMaterial({
  uniforms:{uPrev:{value:null},uRes:{value:new T.Vector2(1,1)},uFrame:{value:0},uSeed:{value:0},uTan:{value:1},uAspect:{value:1},uCamPos:{value:new T.Vector3()},uBasis:{value:new T.Matrix3()},uSunPos:{value:new T.Vector3()},uSunR:{value:300},uSunCol:{value:new T.Color()},uSkyA:{value:new T.Color()},uSkyB:{value:new T.Color()},uNP:{value:0},uP:{value:[]},uPC:{value:[]},uNR:{value:0},uR:{value:[]},uRN:{value:[]},uND:{value:0},uD:{value:[]},uDC:{value:[]},uBounces:{value:2}},
  vertexShader:vs,fragmentShader:frag,depthTest:false,depthWrite:false});
 for(let i=0;i<6;i++){PT.mat.uniforms.uP.value.push(new T.Vector4());PT.mat.uniforms.uPC.value.push(new T.Vector4());}
 for(let i=0;i<2;i++){PT.mat.uniforms.uR.value.push(new T.Vector4());PT.mat.uniforms.uRN.value.push(new T.Vector4());}
 for(let i=0;i<10;i++){PT.mat.uniforms.uD.value.push(new T.Vector4());PT.mat.uniforms.uDC.value.push(new T.Vector4());}
 PT.disp=new T.ShaderMaterial({uniforms:{uT:{value:null},uTime:{value:0},uRes:{value:new T.Vector2(1,1)}},vertexShader:vs,
  fragmentShader:'varying vec2 vUv;uniform sampler2D uT;uniform float uTime;uniform vec2 uRes;void main(){vec3 c=texture2D(uT,vUv).rgb;c=pow(c,vec3(.4545));vec2 d=vUv-.5;c*=1.-.4*smoothstep(.5,1.2,length(d)*1.5);float g=fract(sin(dot(vUv*uRes+uTime*61.7,vec2(12.9898,78.233)))*43758.5453);c+=(g-.5)*.03;gl_FragColor=vec4(c,1.);}',depthTest:false,depthWrite:false});
 PT.quad=new T.Mesh(new T.PlaneGeometry(2,2),PT.mat);PT.quad.frustumCulled=false;PT.scene.add(PT.quad);
 PT.ready=true;PTresize();
}
function PTresize(){
 if(!PT.ready)return;
 const sc={low:.4,med:.5,high:.6}[G.quality]||.5;
 const w=Math.max(2,Math.floor(innerWidth*sc)),h=Math.max(2,Math.floor(innerHeight*sc));
 const opt={minFilter:T.LinearFilter,magFilter:T.LinearFilter,format:T.RGBAFormat,depthBuffer:false,stencilBuffer:false};
 if(PT.a){PT.a.dispose();PT.b.dispose();}
 PT.a=new T.WebGLRenderTarget(w,h,opt);PT.b=new T.WebGLRenderTarget(w,h,opt);
 PT.mat.uniforms.uRes.value.set(w,h);
 PT.mat.uniforms.uAspect.value=innerWidth/innerHeight;
 PT.mat.uniforms.uTan.value=Math.tan(camera.fov*Math.PI/360);
 PT.disp.uniforms.uRes.value.set(innerWidth,innerHeight);
 PTreset();
}
function PTreset(){PT.n=0;PT.lastP=null;PT.lastQ=null;}
function PTsync(){
 const u=PT.mat.uniforms;
 u.uCamPos.value.copy(camera.position);
 u.uBasis.value.setFromMatrix4(new T.Matrix4().extractRotation(camera.matrixWorld));
 u.uTan.value=Math.tan(camera.fov*Math.PI/360);
 u.uAspect.value=innerWidth/innerHeight;
 u.uSunPos.value.copy(G.sys.sunPos);u.uSunR.value=G.sys.sunR;u.uSunCol.value.set(G.sys.sunCol);
 u.uSkyA.value.set(G.sys.nebA);u.uSkyB.value.set(G.sys.nebB);
 let np=0;
 for(let i=0;i<planets3.length&&np<6;i++){
  const p=planets3[i],B=BIOMES[p.cfg.biome];
  u.uP.value[np].set(p.pos.x,p.pos.y,p.pos.z,p.r);
  const a=new T.Color(B.cols[1]);
  u.uPC.value[np].set(a.r,a.g,a.b,p.seed%100);np++;
  if(p.moonMesh&&np<6){const wp=new T.Vector3();p.moonMesh.getWorldPosition(wp);u.uP.value[np].set(wp.x,wp.y,wp.z,p.moonR);u.uPC.value[np].set(.6,.63,.72,p.seed%100);np++;}
 }
 u.uNP.value=np;
 let nr=0;
 for(let i=0;i<planets3.length&&nr<2;i++){
  const p=planets3[i];if(!p.ring)continue;
  const rn=p.mat.uniforms.uRingN.value;
  u.uR.value[nr].set(p.pos.x,p.pos.y,p.pos.z,p.r*1.4);
  u.uRN.value[nr].set(rn.x,rn.y,rn.z,p.r*2.1);nr++;
 }
 u.uNR.value=nr;
 let nd=0;const cc=new T.Color();
 function add(pos,r,col,emis){if(nd>=10)return;u.uD.value[nd].set(pos.x,pos.y,pos.z,r);u.uDC.value[nd].set(col.r,col.g,col.b,emis?1:0);nd++;}
 if(station)add(station.position,52,cc.set('#9a94b8'),false);
 add(G.player.pos,7,cc.set('#eef2ff'),false);
 for(let i=0;i<G.crew.length&&nd<10;i++){if(G.crew[i].hp>0)add(G.crew[i].pos,6,cc.set(CREW_DEF[G.crew[i].slot].col),false);}
 for(let i=0;i<G.pirates.length&&nd<10;i++){if(!G.pirates[i].dead)add(G.pirates[i].pos,9,cc.set(G.sys.foe),true);}
 if(bossObj&&!bossObj.dead&&nd<10)add(bossObj.pos,bossObj.r*.8,cc.set(bossObj.def.col),true);
 u.uND.value=nd;
 u.uBounces.value=G.quality==='low'?1:2;
}
function PTrender(){
 PTinit();PTsync();camera.updateMatrixWorld();
 const moved=!PT.lastP||camera.position.distanceToSquared(PT.lastP)>0.02||(1-Math.abs(camera.quaternion.dot(PT.lastQ)))>1e-7;
 if(moved){PT.n=0;PT.lastP=camera.position.clone();PT.lastQ=camera.quaternion.clone();}
 PT.mat.uniforms.uFrame.value=PT.n;
 PT.mat.uniforms.uSeed.value=Math.random()*1000;
 PT.mat.uniforms.uPrev.value=PT.a.texture;
 PT.quad.material=PT.mat;
 renderer.setRenderTarget(PT.b);renderer.render(PT.scene,PT.cam);
 const tmp=PT.a;PT.a=PT.b;PT.b=tmp;
 PT.quad.material=PT.disp;
 PT.disp.uniforms.uT.value=PT.a.texture;PT.disp.uniforms.uTime.value=G.time;
 renderer.setRenderTarget(null);renderer.render(PT.scene,PT.cam);
 PT.n=Math.min(999,PT.n+1);G.spp=PT.n;
}

/* ---------------- input ---------------- */
function initInput(){
 const cv=$('game');
 addEventListener('keydown',function(e){
  const k=e.key.toLowerCase();
  if(e.target&&e.target.tagName==='INPUT')return;
  if(k===' '||k.indexOf('arrow')===0||k==='tab')e.preventDefault();
  keys[k]=true;if(e.repeat)return;
  if(G.mode==='title'){if(k==='enter')launchNew();return;}
  if(k==='escape'){if(G.mode==='play')openPause();else if(G.mode==='event'){if(!$('evBack').disabled)leaveEvent();}else if(['pause','map','dock','codex','warp'].indexOf(G.mode)>=0)closeOv();return;}
  if(G.mode==='play'){
   if(k==='m'||k==='tab')openMap();else if(k==='k')openCodex();else if(k==='g')openWarp();else if(k==='e')interactPress();else if(k==='p')openPause();
   else if(k==='1')setRender('raster');else if(k==='2')setRender('rt');else if(k==='3')setRender('pt');
  }else if(G.mode==='map'&&(k==='m'||k==='tab'))closeOv();
  else if(G.mode==='codex'&&k==='k')closeOv();
  else if(G.mode==='warp'&&k==='g')closeOv();
  else if(G.mode==='dock'&&k==='e')closeOv();
 });
 addEventListener('keyup',function(e){keys[e.key.toLowerCase()]=false;});
 cv.addEventListener('click',function(){if(G.mode==='play'&&!touchMode&&!document.pointerLockElement){try{const r=cv.requestPointerLock();if(r&&r.catch)r.catch(function(){});}catch(e){}}});
 document.addEventListener('pointerlockchange',function(){mouse.locked=document.pointerLockElement===cv;if(!mouse.locked&&G.mode==='play'&&!G.uiOpening&&!touchMode&&!CO.on)openPause();});
 addEventListener('mousemove',function(e){if(mouse.locked&&G.mode==='play'){G.player.yaw-=e.movementX*.0023;G.player.pitch=clamp(G.player.pitch-e.movementY*.0021,-1.35,1.35);}mouse.x=e.clientX;mouse.y=e.clientY;});
 cv.addEventListener('mousedown',function(e){if(e.button===0&&G.mode==='play')mouse.down=true;});
 addEventListener('mouseup',function(){mouse.down=false;});
 addEventListener('blur',function(){for(const k in keys)keys[k]=false;mouse.down=false;});
 cv.addEventListener('pointerdown',function(e){if(!touchMode||G.mode!=='play')return;lookDrag={id:e.pointerId,x:e.clientX,y:e.clientY};cv.setPointerCapture(e.pointerId);});
 cv.addEventListener('pointermove',function(e){
  if(!lookDrag||e.pointerId!==lookDrag.id||G.mode!=='play')return;
  G.player.yaw-=(e.clientX-lookDrag.x)*.0042;G.player.pitch=clamp(G.player.pitch-(e.clientY-lookDrag.y)*.0038,-1.35,1.35);lookDrag.x=e.clientX;lookDrag.y=e.clientY;
 });
 function endLook(e){if(lookDrag&&e.pointerId===lookDrag.id)lookDrag=null;}
 cv.addEventListener('pointerup',endLook);cv.addEventListener('pointercancel',endLook);
}
function initTouch(){
 const jb=$('joyBase'),jk=$('joyKnob');
 jb.addEventListener('pointerdown',function(e){joy.active=true;joy.id=e.pointerId;jb.setPointerCapture(e.pointerId);jm(e);});
 jb.addEventListener('pointermove',function(e){if(joy.active&&e.pointerId===joy.id)jm(e);});
 function jm(e){
  const r=jb.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
  let dx=e.clientX-cx,dy=e.clientY-cy;
  const m=Math.hypot(dx,dy),mx=r.width*.36;
  if(m>mx){dx=dx/m*mx;dy=dy/m*mx;}
  joy.x=dx/mx;joy.y=dy/mx;
  jk.style.transform='translate(calc(-50% + '+dx+'px),calc(-50% + '+dy+'px))';
 }
 function je(e){if(e.pointerId===joy.id){joy.active=false;joy.x=joy.y=0;jk.style.transform='translate(-50%,-50%)';}}
 jb.addEventListener('pointerup',je);jb.addEventListener('pointercancel',je);
 function hold(el,on,off){
  el.addEventListener('pointerdown',function(e){e.preventDefault();el.setPointerCapture(e.pointerId);el.classList.add('held');on();});
  function end(){el.classList.remove('held');if(off)off();}
  el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
 }
 hold($('btnFire'),function(){touchFire=true;},function(){touchFire=false;});
 hold($('btnBoost'),function(){touchBoost=true;},function(){touchBoost=false;});
 hold($('btnPulse'),function(){touchPulse=true;},function(){touchPulse=false;});
 hold($('btnAct'),function(){touchAct=true;touchActEdge=true;},function(){touchAct=false;});
}

/* ---------------- UI ---------------- */
function setMode(m){
 G.mode=m;
 ['title','map','dock','pause','death','end','codex','warp'].forEach(function(id){$(id).classList.toggle('show',id===m);});
 $('hud').style.opacity=m==='title'||m==='event'?'0':'1';$('hud').style.visibility=m==='event'?'hidden':'';$('markers').style.display=m==='play'?'':'none';
 const panel=['map','dock','pause','death','end','codex','warp'].indexOf(m)>=0;document.body.classList.toggle('panel',panel);
 $('topbar').style.display=m==='event'||panel?'none':'';if(m!=='play')$('ti').classList.remove('show');
 $('cross').style.display=m==='play'?'block':'none';
 $('touchUI').classList.toggle('play',m==='play');
 if(m!=='play'){for(const k in keys)keys[k]=false;mouse.down=false;touchFire=touchBoost=touchPulse=touchAct=false;joy.active=false;joy.x=joy.y=0;}
 if(m!=='play'&&document.pointerLockElement){G.uiOpening=true;document.exitPointerLock();setTimeout(function(){G.uiOpening=false;},80);}
}
function closeOv(){setMode('play');SND.play('ui');}
function initUI(){
 $('mapX').onclick=closeOv;$('dockX').onclick=closeOv;$('pauseX').onclick=closeOv;$('codexX').onclick=closeOv;$('bResume').onclick=closeOv;
 $('bMap').onclick=function(){if(G.mode==='play')openMap();};
 $('bPause').onclick=function(){if(G.mode==='play')openPause();};
 $('bSound').onclick=function(){SND.setOn(!SND.on);};
 $('bCodex').onclick=function(){if(G.mode==='codex')closeOv();else openCodex();};
 document.querySelectorAll('#pRender button').forEach(function(b){b.onclick=function(){setRender(b.dataset.m);};});
 document.querySelectorAll('#segDiff button,#pDiff button').forEach(function(b){b.onclick=function(){G.diff=+b.dataset.d;syncSegs();SND.play('ui');save();};});
 document.querySelectorAll('#segQual button,#pQual button').forEach(function(b){b.onclick=function(){G.quality=b.dataset.q;syncSegs();applyQuality();resize();SND.play('ui');save();};});
 document.querySelectorAll('#pAudio button').forEach(function(b){b.onclick=function(){SND.setOn(b.dataset.a==='1');save();};});
 $('bContinue').onclick=function(){const s=loadSave();if(s){loadRun(s);if(G.mode!=='event')setMode('play');SND.ensure();}};
 $('bNew').onclick=function(){if(loadSave())$('newConfirm').classList.add('show');else launchNew();};
 $('bNewYes').onclick=function(){clearSave();launchNew();};
 $('bNewNo').onclick=function(){$('newConfirm').classList.remove('show');};
 $('bSaveNow').onclick=function(){save();toast('Expedition saved');};
 $('bRestart').onclick=function(){$('confirmRestart').classList.add('show');};
 $('bRestartNo').onclick=function(){$('confirmRestart').classList.remove('show');};
 $('bRestartYes').onclick=function(){clearSave();newRun();setMode('play');};
 $('bQuit').onclick=function(){save();setMode('title');refreshTitle();};
 $('bRespawn').onclick=respawn;
 $('bEndContinue').onclick=function(){setMode('play');};
 $('bEndCodex').onclick=function(){setMode('play');openCodex();};
 $('bWarp').onclick=doWarp;
 $('bExit').onclick=$('bLeave').onclick=function(){save();Orion.send('exit');};
 $('bCoop').onclick=$('bCoopT').onclick=function(){save();if(CO.on){Orion.send('quit');coopEnd('You left co-op');}else Orion.send('friends',{game:'hv'});};
 document.querySelectorAll('#dockTabs button').forEach(function(b){b.onclick=function(){G.dockTab=b.dataset.t;renderDock();SND.play('ui');};});
 document.querySelectorAll('#cxTabs button').forEach(function(b){b.onclick=function(){G.codexTab=b.dataset.t;G.codexFilter='all';G.codexSel=null;renderCodex();SND.play('ui');};});
 $('cxSearch').addEventListener('input',function(){G.codexSearch=this.value;G.codexSel=null;renderCodex();});
 syncSegs();syncRender();
}
function syncSegs(){
 document.querySelectorAll('#segDiff button,#pDiff button').forEach(function(b){b.classList.toggle('on',+b.dataset.d===G.diff);});
 document.querySelectorAll('#segQual button,#pQual button').forEach(function(b){b.classList.toggle('on',b.dataset.q===G.quality);});
}
function setRender(m){
 G.render=m;syncRender();PTreset();
 const rt=m==='raster'?0:1;
 for(let i=0;i<rtMats.length;i++){const mat=rtMats[i];if(mat.uniforms&&mat.uniforms.uRT)mat.uniforms.uRT.value=rt;}
 if(m==='pt'){
  try{PTinit();}catch(e){console.error(e);G.render='rt';syncRender();toast('Path tracer unavailable — ray traced core active');}
  
 }
 SND.play('ui');save();
}
function syncRender(){
 document.querySelectorAll('#renderSeg button,#pRender button').forEach(function(b){b.classList.toggle('on',b.dataset.m===G.render);});
 $('spp').classList.toggle('show',G.render==='pt');
}
function refreshTitle(){const s=loadSave();$('bContinue').style.display=s?'inline-flex':'none';$('newConfirm').classList.remove('show');syncSegs();}
function launchNew(){newRun();setMode('play');SND.ensure();}

/* ---------------- map ---------------- */
/* a spiral chart: the three galaxies first, then each system you push out to */
function mapPos(n){const a=n*.92-2.4,r=70+n*19;return [500+Math.cos(a)*r*1.45,290+Math.sin(a)*r*.82];}
function mapOpen(n){return n<3?n<=G.relics.filter(Boolean).length:G.relics[0]&&n<=G.reach+1;}
function mapName(n){return n>G.reach?'Uncharted frontier':systemAt(n).name;}
function openMap(){if(G.mode!=='play')return;setMode('map');SND.play('ui');G.mapSel=null;buildMapSvg();selectMap(G.sysIdx);}
function buildMapSvg(){
 let h='',x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
 /* the newest sixty stay on the chart */
 const first=Math.max(0,G.reach-60),list=[];for(let n=first;n<=Math.max(2,G.reach+1);n++)list.push(n);
 if(list.indexOf(G.sysIdx)<0)list.unshift(G.sysIdx);
 list.forEach(function(n,i){const p=mapPos(n);x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1]);
  if(i&&list[i-1]===n-1){const q=mapPos(n-1);h+='<line x1="'+q[0]+'" y1="'+q[1]+'" x2="'+p[0]+'" y2="'+p[1]+'" stroke="#8f7bd8" stroke-width="1.5" stroke-dasharray="5 7" opacity=".5"/>';}});
 list.forEach(function(n){
  const p=mapPos(n),front=n>G.reach,S=front?null:systemAt(n),un=mapOpen(n),boss=S&&S.boss&&!G.relics[n],col=front?'#ffd98a':(boss?'#ff5c8a':(un?S.sunCol:'#666'));
  h+='<g class="mapNode'+(un?'':' locked')+'" data-g="'+n+'">';
  if(G.sysIdx===n)h+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="30" fill="none" stroke="'+col+'" stroke-width="1.5" class="pulseRing"/>';
  if(n===G.mapSel)h+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="25" fill="none" stroke="#fff" stroke-width="2"/>';
  h+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="20" fill="'+col+'33" stroke="'+col+'" stroke-width="2"/>';
  /* one dot per world, in its own colour */
  if(S)S.planets.forEach(function(q,i){const a=i/S.planets.length*TAU;h+='<circle cx="'+(p[0]+Math.cos(a)*13)+'" cy="'+(p[1]+Math.sin(a)*13)+'" r="3" fill="'+(q.atmo||BIOMES[q.biome].atmo)+'"/>';});
  h+='<text x="'+p[0]+'" y="'+(p[1]+5)+'" text-anchor="middle" font-size="12" fill="'+col+'">'+(front?'✦':boss?'☠':n===0?'⌂':'')+'</text>';
  h+='<text x="'+p[0]+'" y="'+(p[1]+38)+'" text-anchor="middle" font-size="12" fill="'+(un?'#ded6f8':'#777')+'">'+(front?'FRONTIER':S.name)+(un?'':' 🔒')+'</text></g>';
 });
 const pad=60,w=Math.max(640,x1-x0+pad*2),ht=Math.max(360,y1-y0+pad*2);
 $('mapSvg').setAttribute('viewBox',((x0+x1-w)/2)+' '+((y0+y1-ht)/2)+' '+w+' '+ht);
 $('mapSvg').innerHTML=h;
 $('mapSvg').querySelectorAll('.mapNode').forEach(function(g){g.addEventListener('click',function(){const n=+g.dataset.g;SND.play('ui');selectMap(n);});});
}
function selectMap(n){
 G.mapSel=n;buildMapSvg();
 const front=n>G.reach,S=front?null:systemAt(n),cur=G.sysIdx===n,guest=CO.on&&!CO.host,open=mapOpen(n);
 $('miGal').textContent=front?'Beyond the chart':n<3?'Galaxy '+(n+1):'Charted system '+(n+1);$('miGal').style.color=S?S.g2:'#ffd98a';
 $('miName').textContent=mapName(n);
 $('miType').textContent=front?'✦ NEW WORLDS':S.boss&&!G.relics[n]?'☠ SOVEREIGN LAIR':S.star.toUpperCase();
 $('miType').style.color=S&&S.boss&&!G.relics[n]?'var(--bad)':'var(--ok)';
 $('miDesc').textContent=front?'No chart names it. Jump there and it is generated: its star, worlds, shapes and colours.':S.planets.map(function(p){return p.name+' ('+BIOMES[p.biome].n+(p.shape&&p.shape!=='sphere'?', '+SHAPES[p.shape].n.toLowerCase():'')+')';}).join(' · ');
 $('miThreat').textContent=front?'':'THREATS: '+S.pirates+' pirate wings'+(S.boss&&!G.relics[n]?' + '+S.boss.name:'');
 $('miCost').textContent=cur?'IN SYSTEM':'JUMP COST: ▲25 fuel (you: '+Math.floor(G.res.fuel)+')';
 const note=cur?'You are already here.':!open?'Break the previous sovereign to open this lane.':guest?'The host chooses where to jump.':G.res.fuel<25?'Not enough fuel: mine ▲ cells or refuel at a dock.':'';
 $('miNote').textContent=note;
 $('bWarp').disabled=!!note;
 $('bWarp').textContent=cur?'⟿ IN SYSTEM':'⟿ JUMP — ▲25';
}
function doWarp(){
 const n=G.mapSel;
 if(n===null||G.mode!=='map'||n===G.sysIdx||!mapOpen(n)||G.res.fuel<25||(CO.on&&!CO.host))return;
 G.res.fuel-=25;G.stats.warps++;G.reach=Math.max(G.reach,n);
 setMode('play');G.warpT=1.4;G.warpTo=n;SND.play('warp');
}
function updateWarp(dt){
 if(G.warpT<=0)return;
 G.warpT-=dt;
 $('fader').style.background='#070312';$('fader').style.opacity=Math.max(0,1-Math.abs(G.warpT-.7)/.7)*.95;
 if(G.warpT<.7&&G.warpTo!==null){const to=G.warpTo;G.warpTo=null;enterSystem(to,true);placeAtStation();checkObj();}
 if(G.warpT<=0)$('fader').style.opacity=0;
}

/* ---------------- dock ---------------- */
function openDock(){setMode('dock');G.docked=true;SND.play('ui');$('dockName').textContent=G.sys.station.name.toUpperCase();renderDock();checkObj();save();}
function upCost(n){return Math.round(120*Math.pow(1.6,n));}
function renderDock(){
 document.querySelectorAll('#dockTabs button').forEach(function(b){b.classList.toggle('on',b.dataset.t===G.dockTab);});
 const R=G.res;let h='';
 function row(nm,ds,btn,cost,act,dis){return '<div class="dRow"><div><div class="nm">'+nm+'</div><div class="ds">'+ds+'</div></div><div style="text-align:right"><div class="cost" style="color:'+(dis?'var(--bad)':'var(--warn)')+'">'+cost+'</div>'+(btn?'<button class="btn small" data-act="'+act+'" '+(dis?'disabled':'')+' style="margin-top:5px">'+btn+'</button>':'')+'</div></div>';}
 if(G.dockTab==='refit'){
  h+=row('Hull Repair','Restore to '+G.hullMax+'. Now: '+Math.ceil(G.player.hp)+'.','REPAIR','◈30','repair',R.credits<30||G.player.hp>=G.hullMax);
  h+=row('Refuel','+40 ▲ (max '+G.fuelMax+'). Now: '+Math.floor(R.fuel)+'.','REFUEL','◈20','refuel',R.credits<20||R.fuel>=G.fuelMax);
  h+=row('Sell Crystals','5 ✦ → ◈30. Brokers pay in silence.','SELL','+◈30','sell',R.crystals<5);
  h+=row('Buy Alloys','10 ⬡ for ◈25.','BUY','◈25','buy',R.credits<25);
 }else if(G.dockTab==='ups'){
  const ups=[['hull','Reinforced Hull','+25 max hull, full repair.'],['dmg','Pulse Amplifier','+20% cannon damage.'],['spd','Ion Engines','+12% thrust & top speed.']];
  for(let i=0;i<ups.length;i++){
   const k=ups[i][0],nm=ups[i][1],ds=ups[i][2];
   const n=G.ups[k],max=n>=5,cost=upCost(n);
   let pips='';for(let j=0;j<5;j++)pips+='<i class="'+(j<n?'on':'')+'"></i>';
   h+='<div class="dRow"><div><div class="nm">'+nm+'</div><div class="ds">'+ds+'</div><div class="pips">'+pips+'</div></div><div style="text-align:right"><div class="cost" style="color:'+(R.credits<cost?'var(--bad)':'var(--warn)')+'">'+(max?'MAX':'◈'+cost)+'</div><button class="btn small" data-act="up:'+k+'" '+(max||R.credits<cost?'disabled':'')+' style="margin-top:5px">INSTALL</button></div></div>';
  }
 }else{
  h+='<div class="simNote">◉ AI WINGMATES<br>AI captains fly, fight and score beside you, offline. For friends, use CO-OP in the pause menu.</div>';
  for(let i=0;i<CREW_DEF.length;i++){
   const cd=CREW_DEF[i];
   const c=G.crew.find(function(x){return x.slot===i;});
   if(c)h+='<div class="dRow"><div><div class="nm" style="color:'+cd.col+'">● '+cd.name+'</div><div class="ds">'+cd.role+' · '+c.kills+' kills · '+(c.hp>0?'on your wing':'rebooting '+Math.ceil(c.respawn)+'s')+'</div></div><button class="btn small danger" data-act="dis:'+i+'">DISMISS</button></div>';
   else h+=row(cd.name,cd.role+' — auto-engages hostiles, respawns if lost.','RECRUIT','◈'+cd.cost,'rec:'+i,R.credits<cd.cost);
  }
  h+='<div class="dRow"><div><div class="nm">🏆 Squadron Board</div><div class="ds">You — '+G.stats.kills+' kills'+G.crew.map(function(c){return ' · '+CREW_DEF[c.slot].name.split(' ')[1]+' — '+c.kills;}).join('')+'</div></div></div>';
 }
 $('dockBody').innerHTML=h;
 $('dockBody').querySelectorAll('[data-act]').forEach(function(b){b.onclick=function(){dockAct(b.dataset.act);};});
}
function dockAct(a){
 const R=G.res;
 if(a==='repair'&&R.credits>=30){R.credits-=30;G.player.hp=G.hullMax;SND.play('build');}
 else if(a==='refuel'&&R.credits>=20){R.credits-=20;R.fuel=Math.min(G.fuelMax,R.fuel+40);SND.play('pickup');}
 else if(a==='sell'&&R.crystals>=5){R.crystals-=5;R.credits+=30;SND.play('coin');}
 else if(a==='buy'&&R.credits>=25){R.credits-=25;R.alloys+=10;SND.play('coin');}
 else if(a.indexOf('up:')===0){const k=a.slice(3),n=G.ups[k],c=upCost(n);if(n<5&&R.credits>=c){R.credits-=c;G.ups[k]++;if(k==='hull'){G.hullMax+=25;G.player.hp=G.hullMax;}SND.play('level');toast('Upgrade installed');}}
 else if(a.indexOf('rec:')===0){
  const i=+a.slice(4),cd=CREW_DEF[i];
  if(R.credits>=cd.cost&&!G.crew.find(function(c){return c.slot===i;})){
   R.credits-=cd.cost;
   const mesh=new T.Mesh(buildShipGeo('#d8d0f5',cd.col),new T.MeshPhongMaterial({vertexColors:true,shininess:60}));
   mesh.add(sprite(cd.col,8,.7));scene.add(mesh);
   G.crew.push({slot:i,kills:0,pos:G.player.pos.clone().add(new T.Vector3(-40,10,40)),vel:new T.Vector3(),mesh:mesh,hp:90,hpMax:90,fireCd:0,respawn:0,t:0});
   crewMeshes.push(mesh);
   comms(cd.name.toUpperCase(),cd.col,cd.lines[0]);SND.play('level');toast(cd.name+' joined your wing');
  }
 }else if(a.indexOf('dis:')===0){
  const i=+a.slice(4);
  const c=G.crew.find(function(x){return x.slot===i;});
  if(c){scene.remove(c.mesh);crewMeshes=crewMeshes.filter(function(m){return m!==c.mesh;});}
  G.crew=G.crew.filter(function(x){return x.slot!==i;});
  R.credits+=Math.floor(CREW_DEF[i].cost/2);toast('Captain dismissed — half fare back');
 }
 renderDock();updateHUD(true);save();
}

/* ---------------- pause / death / end ---------------- */
function openPause(){
 setMode('pause');SND.play('ui');save();
 const st=G.stats,mm=Math.floor(st.time/60),ss=Math.floor(st.time%60);
 const stats=[[fmt(st.kills),'kills'],[fmt(st.scans),'scans'],[fmt(st.drives),'warps'],[fmt(G.reach+1),'systems'],[mm+':'+String(ss).padStart(2,'0'),'flight'],[G.fps+' fps','render']];
 $('pauseStats').innerHTML=stats.map(function(s){return '<div class="stat"><div class="v">'+s[0]+'</div><div class="k">'+s[1]+'</div></div>';}).join('');
 $('pauseCrew').innerHTML=G.crew.length?G.crew.map(function(c){const cd=CREW_DEF[c.slot];return '<div class="cc" style="margin-bottom:4px"><span class="dot" style="color:'+cd.col+';background:'+cd.col+'"></span>'+cd.name+' · '+c.kills+' kills · '+(c.hp>0?'active':'rebooting')+'</div>';}).join(''):'<div class="dim" style="font-size:10.5px">No wing captains yet — recruit at any dock.</div>';
 syncSegs();syncRender();SND.syncBtn();
 $('confirmRestart').classList.remove('show');
}
function playerDie(){
 G.stats.deaths++;G.res.credits=Math.floor(G.res.credits*.8);
 explode(G.player.pos,60,'#7df9ff',true);
 if(G.boss){G.boss.active=false;G.boss.hp=G.boss.hpMax;$('bossBar').classList.remove('show');SND.setBoss(false);G.eBullets=[];G.beams=[];}
 setMode('death');save();
}
function respawn(){
 G.player.hp=G.hullMax;G.player.shield=G.player.shieldMax;G.player.inv=2;
 enterSystem(CO.on&&!CO.host?G.sysIdx:0,false);placeAtStation();
 setMode('play');banner('RESPAWNED','A beacon caught your escape pod','',2);
}
function placeAtStation(){G.player.pos.copy(station.position).add(new T.Vector3(0,140,460));G.player.vel.set(0,0,0);G.cam.pos.copy(G.player.pos);G.crew.forEach(function(c){c.pos.copy(G.player.pos).add(new T.Vector3(-40,10,40));});}
function showEnd(){
 setMode('end');
 $('relicRow').innerHTML=SYSTEMS.map(function(s){return '<div class="relic" style="border-color:'+s.boss.col+';color:'+s.boss.col+';box-shadow:0 0 20px '+s.boss.col+'66">✦</div>';}).join('');
 const st=G.stats,mm=Math.floor(st.time/60),ss=Math.floor(st.time%60);
 const stats=[[mm+':'+String(ss).padStart(2,'0'),'flight'],[fmt(st.kills),'kills'],[fmt(st.scans),'scans'],[fmt(st.drives),'warps'],[fmt(st.warps),'jumps'],[fmt(G.reach+1),'systems']];
 $('endStats').innerHTML=stats.map(function(s){return '<div class="stat"><div class="v">'+s[0]+'</div><div class="k">'+s[1]+'</div></div>';}).join('');
 SND.play('relic');save();
}

/* ---------------- comms / banner / toast / prompt ---------------- */
const commsArr=[];
function comms(who,col,text){commsArr.push({who:who,col:col,text:text,t:9});if(commsArr.length>4)commsArr.shift();renderComms();}
function renderComms(){$('comms').innerHTML=commsArr.map(function(c){return '<div class="comm'+(c.t<2?' fade':'')+'" style="border-left-color:'+c.col+'"><span class="who" style="color:'+c.col+'">'+c.who+'</span><span>'+c.text+'</span></div>';}).join('');}
let bannerQ=[],bannerT=0;
function banner(title,sub,cls,dur){bannerQ.push({title:title,sub:sub,cls:cls,dur:dur||2.4});}
function tickBanner(dt){
 if(bannerT>0){bannerT-=dt;if(bannerT<=0){$('banner').classList.remove('show');document.body.classList.remove('letterbox');}return;}
 if(bannerQ.length){const b=bannerQ.shift();$('bannerTitle').textContent=b.title;$('bannerSub').textContent=b.sub;$('banner').className='show'+(b.cls?' '+b.cls:'');if(b.cls==='boss')document.body.classList.add('letterbox');bannerT=b.dur;}
}
let toastT=0;
function toast(m){$('toast').textContent=m;$('toast').classList.add('show');clearTimeout(toastT);toastT=setTimeout(function(){$('toast').classList.remove('show');},2400);}
function showPrompt(key,txt,scan){$('prompt').classList.add('show');$('promptKey').textContent=key;$('promptTxt').textContent=txt;$('scanTrack').style.display=scan?'block':'none';}
function hidePrompt(){$('prompt').classList.remove('show');}

/* ---------------- combat helpers ---------------- */
function fireBolt(origin,dir,dmg,foe,col,speed){
 const arr=foe?G.eBullets:G.bullets;
 if(arr.length>(foe?290:60))arr.splice(0,10);
 arr.push({pos:origin.clone(),vel:dir.clone().multiplyScalar(speed||900),dmg:dmg,life:2.6,col:col});
}
function burst(pos,col,n,sp,size){
 n=n||16;sp=sp||120;size=size||3;
 const cap=G.quality==='low'?300:650;
 for(let i=0;i<n;i++){
  if(G.parts.length>cap)G.parts.splice(0,10);
  const d=new T.Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize().multiplyScalar(sp*(.3+Math.random()));
  G.parts.push({pos:pos.clone(),vel:d,life:.4+Math.random()*.5,max:.9,col:new T.Color(col),size:size*(.6+Math.random())});
 }
}
function explode(pos,size,col,big){
 burst(pos,col,big?40:20,big?260:160,big?5:3.5);
 burst(pos,'#ffffff',big?12:6,80,big?7:5);
 G.cam.shake=Math.min(24,G.cam.shake+(big?16:6)*(1/(1+pos.distanceTo(G.player.pos)/400)));
 SND.play(big?'bigBoom':'boom');
}
function dropPickups(pos,n,crystalBias){
 crystalBias=crystalBias||0;
 for(let i=0;i<n;i++){
  const roll=Math.random();
  let kind='alloys',amt=2+Math.floor(Math.random()*3);
  if(roll<.14+crystalBias){kind='crystals';amt=1+Math.floor(Math.random()*2);}
  else if(roll<.3){kind='fuel';amt=5;}
  else if(roll>.92){kind='credits';amt=8;}
  G.pickups.push({pos:pos.clone().add(new T.Vector3((Math.random()-.5)*20,(Math.random()-.5)*20,(Math.random()-.5)*20)),vel:new T.Vector3((Math.random()-.5)*60,(Math.random()-.5)*60,(Math.random()-.5)*60),kind:kind,amt:amt,t:30});
 }
}
function damagePlayer(dmg){
 const p=G.player;
 if(p.inv>0||G.mode!=='play')return;
 p.hitT=0;
 const s=Math.min(p.shield,dmg);p.shield-=s;dmg-=s;p.hp-=dmg;
 G.cam.shake=Math.min(18,G.cam.shake+4);SND.play('hit');
 $('dmg').style.opacity=.8;setTimeout(function(){$('dmg').style.opacity=0;},140);
 if(p.hp<=0){p.hp=0;playerDie();}
}
function hitmark(){$('hitmark').classList.remove('show');void $('hitmark').offsetWidth;$('hitmark').classList.add('show');}
function killFoe(f,byCrew){
 f.dead=true;explode(f.pos,f.r*2.4,G.sys.foe);
 dropPickups(f.pos,f.kind==='pirate'?4:3);
 G.res.credits+=f.kind==='pirate'?14:8;pulseRes('rCredits');
 G.stats.kills++;gainXP(f.kind==='pirate'?8:6);
 if(byCrew)byCrew.kills++;
 scene.remove(f.mesh);
}
function pulseRes(id){const el=$(id);el.classList.remove('pulse');void el.offsetWidth;el.classList.add('pulse');}
function gainXP(n){
 G.xp+=n;
 function need(){return Math.round(60*Math.pow(G.level,1.25));}
 while(G.xp>=need()){G.xp-=need();G.level++;G.hullMax+=10;G.player.hp=G.hullMax;banner('LEVEL '+G.level,'HULL REINFORCED · SYSTEMS RESTORED','level',2);SND.play('level');}
}
function checkObj(){
 const o=OBJ[G.objIdx];
 if(!o||G.objIdx>=OBJ.length-1)return;
 if(o.p(G)>=1){
  G.objIdx++;SND.play('scanDone');
  const el=$('objText');el.classList.remove('done');void el.offsetWidth;el.classList.add('done');
  if(G.relics.every(Boolean)&&!G.ended){G.ended=true;G.endT=2.6;banner('THE SOVEREIGN FALLS','ALL THREE RELICS CLAIMED · THE CODEX IS YOURS','relic',3);}
  save();
 }
}

/* ---------------- interact ---------------- */
function findInteract(){
 const p=G.player.pos;
 if(station&&p.distanceTo(station.position)<260)return {kind:'dock'};
 for(let i=0;i<planets3.length;i++){const pl=planets3[i];if(p.distanceTo(pl.pos)-pl.r<420)return {kind:'scan',pl:pl};}
 return null;
}
function interactPress(){if(G.interact&&G.interact.kind==='dock')openDock();}
function updateInteract(dt){
 G.interact=findInteract();
 const t=G.interact,held=keys['e']||touchAct,ba=$('btnAct');
 if(t&&t.kind==='dock'){
  showPrompt(touchMode?'TAP':'E','Dock at '+G.sys.station.name);ba.textContent='DOCK';ba.classList.add('show');
  if(touchActEdge)interactPress();G.scanProg=0;
 }else if(t){
  showPrompt(touchMode?'HOLD':'HOLD E',(G.scanned[t.pl.id]?'Re-scan ':'Scan ')+t.pl.cfg.name,true);ba.textContent='SCAN';ba.classList.add('show');
  if(held){G.scanProg+=dt/2.4;G.scanT=t.pl;if(Math.random()<dt*6)SND.play('scan');if(G.scanProg>=1)completeScan(t.pl);}
  else G.scanProg=Math.max(0,G.scanProg-dt*.7);
 }else{hidePrompt();ba.classList.remove('show');G.scanProg=0;G.scanT=null;}
 $('scanFill').style.transform='scaleX('+clamp(G.scanProg,0,1)+')';
 touchActEdge=false;
}
function completeScan(pl){
 const first=!G.scanned[pl.id];G.scanProg=0;touchAct=false;keys['e']=false;
 if(!first){comms('SCIENCE',G.sys.g1,pl.cfg.name+' is already in the encyclopedia.');return;}
 G.scanned[pl.id]=true;G.stats.scans++;recordPlanet(pl);
 const tier=G.enc.planets[pl.id].tier,cr=60*(1+tier);
 G.res.credits+=cr;G.res.crystals+=8;
 SND.play('scanDone');gainXP(20+10*tier);pulseRes('rCredits');pulseRes('rCrystals');
 comms('SCIENCE',G.sys.g1,pl.cfg.name+': '+(pl.cfg.lore||'A world worth remembering.'));
 banner(pl.cfg.name.toUpperCase(),TIERS[tier].n.toUpperCase()+' WORLD · +'+cr+'◈ +8✦','level',1.8);
 checkObj();save();
}

/* ---------------- flight ---------------- */
function shipQuat(){return new T.Quaternion().setFromEuler(new T.Euler(G.player.pitch,G.player.yaw,G.player.roll,'YXZ'));}
function updatePlayer(dt){
 const p=G.player;
 let mx=0,mz=0;
 if(keys['w']||keys['arrowup'])mz-=1;
 if(keys['s']||keys['arrowdown'])mz+=1;
 if(keys['a']||keys['arrowleft'])mx-=1;
 if(keys['d']||keys['arrowright'])mx+=1;
 if(joy.active){mx=joy.x;mz=joy.y;}
 const m=Math.hypot(mx,mz);if(m>1){mx/=m;mz/=m;}
 if(!mouse.locked&&!touchMode&&!lookDrag&&G.mode==='play'){
  const nx=(mouse.x/innerWidth-.5)*2,ny=(mouse.y/innerHeight-.5)*2;
  if(Math.abs(nx)>.12)p.yaw-=nx*Math.abs(nx)*1.6*dt;
  if(Math.abs(ny)>.12)p.pitch=clamp(p.pitch-ny*Math.abs(ny)*1.3*dt,-1.35,1.35);
 }
 p.boost=!!(keys[' ']||touchBoost);
 const hostNear=hostiles().some(function(f){return f.pos.distanceTo(p.pos)<900;});
 p.pulse=!!(keys['shift']||touchPulse)&&!hostNear&&G.res.fuel>1;
 if(p.pulse){
  G.res.fuel=Math.max(0,G.res.fuel-2*dt);
  let near=false;
  for(let i=0;i<planets3.length;i++){if(p.pos.distanceTo(planets3[i].pos)<planets3[i].r+900)near=true;}
  if(station&&p.pos.distanceTo(station.position)<600)near=true;
  if(bossObj&&!bossObj.dead&&p.pos.distanceTo(bossObj.pos)<1700)near=true;
  if(near)p.pulse=false;
 }
 $('pulseChip').classList.toggle('on',p.pulse);
 const q=shipQuat();
 const fwd=new T.Vector3(0,0,-1).applyQuaternion(q);
 const right=new T.Vector3(1,0,0).applyQuaternion(q);
 const spdBase=420+G.ups.spd*50;
 const vmax=spdBase*(p.boost?2.1:1)*(p.pulse?7.5:1);
 const acc=spdBase*3.2;
 p.vel.addScaledVector(fwd,-mz*acc*dt*(p.pulse?4:1));
 p.vel.addScaledVector(right,mx*acc*dt);
 p.vel.multiplyScalar(Math.exp(-dt*2.2));
 const vm=p.vel.length();if(vm>vmax)p.vel.multiplyScalar(vmax/vm);
 p.pos.addScaledVector(p.vel,dt);
 p.moved+=vm*dt;
 p.throttle=lerp(p.throttle,clamp(Math.abs(mz)+Math.abs(mx)*.5,0,1),1-Math.exp(-dt*5));
 p.roll=lerp(p.roll,-mx*.5,1-Math.exp(-dt*6));
  for(let i=0;i<planets3.length;i++){
   const pl=planets3[i];
   if(p.pos.distanceTo(pl.pos)<pl.r+40){
    const n=p.pos.clone().sub(pl.pos).normalize();
    p.pos.copy(pl.pos).addScaledVector(n,pl.r+40);
    p.vel.multiplyScalar(.3);damagePlayer(4);
   }
  }
  if(station&&p.pos.distanceTo(station.position)<150){
   const n=p.pos.clone().sub(station.position).normalize();
   p.pos.copy(station.position).addScaledVector(n,150);p.vel.multiplyScalar(.3);
  }
 p.inv=Math.max(0,p.inv-dt);p.hitT+=dt;
 if(p.hitT>4)p.shield=Math.min(p.shieldMax,p.shield+8*dt);
 G.res.fuel=Math.min(G.fuelMax,G.res.fuel+.35*dt);
 p.fireCd-=dt;
 const firing=!!(mouse.down||keys['j']||touchFire);G.firing=firing;
 if(firing&&p.fireCd<=0&&G.warpT<=0){
  p.fireCd=.15;
  const dmg=12*(1+G.ups.dmg*.2);
  let dir=fwd.clone(),best=null,bd=1e9;
  const hs=hostiles();
  for(let i=0;i<hs.length;i++){
   const f=hs[i];const to=f.pos.clone().sub(p.pos);const d=to.length();
   if(d<1500){to.normalize();if(to.angleTo(fwd)<.14&&d<bd){bd=d;best=f;}}
  }
  if(bossObj&&bossObj.active&&!bossObj.dead){
   const to=bossObj.pos.clone().sub(p.pos);const d=to.length();
   if(d<2000&&to.normalize().angleTo(fwd)<.16){best=bossObj;bd=d;}
  }
  if(best){const lead=best.pos.clone();if(best.vel)lead.addScaledVector(best.vel,bd/900*.6);dir=lead.sub(p.pos).normalize();}
  const side=(Math.floor(G.time*13)%2)?1:-1;
  fireBolt(p.pos.clone().addScaledVector(right,side*4.5).addScaledVector(fwd,8),dir,dmg,false,'#7df9ff',900);
  SND.play('laser');
 }
 if(p.throttle>.2&&Math.random()<dt*30*(G.quality==='low'?.5:1)){
  const back=p.pos.clone().addScaledVector(fwd,-7).add(new T.Vector3((Math.random()-.5)*4,(Math.random()-.5)*4,(Math.random()-.5)*4));
  G.parts.push({pos:back,vel:fwd.clone().multiplyScalar(-60),life:.3,max:.3,col:new T.Color(p.pulse?'#c9b8ff':G.sys.g1),size:2.5});
 }
 shipMesh.position.copy(p.pos);shipMesh.quaternion.copy(shipQuat());
 shipGlow.children.forEach(function(s){s.material.opacity=.3+p.throttle*.6+(p.boost?.2:0);});
 shipMesh.visible=G.mode!=='death';
}
function hostiles(){return G.pirates.filter(function(f){return !f.dead;});}
function updateCamera(dt){
 const p=G.player,q=shipQuat();
 const fwd=new T.Vector3(0,0,-1).applyQuaternion(q);
 const up=new T.Vector3(0,1,0).applyQuaternion(q);
 const target=p.pos.clone().addScaledVector(fwd,-26).addScaledVector(up,8);
 G.cam.pos.lerp(target,1-Math.exp(-dt*7));
 G.cam.shake*=Math.exp(-dt*5);
 const sh=reduced?0:G.cam.shake;
 camera.position.copy(G.cam.pos).add(new T.Vector3((Math.random()-.5)*sh,(Math.random()-.5)*sh,(Math.random()-.5)*sh));
 camera.lookAt(p.pos.clone().addScaledVector(fwd,80));
 camera.fov=lerp(camera.fov,74+(p.boost?8:0)+(p.pulse?16:0),1-Math.exp(-dt*4));
 camera.updateProjectionMatrix();camera.updateMatrixWorld();
}

/* ---------------- foes / crew / boss ---------------- */
function updateFoes(dt){
 const p=G.player,d=DIFFS[G.diff];
 const list=hostiles();
 for(let i=0;i<list.length;i++){
  const f=list[i];
  f.t+=dt;f.fireCd-=dt;
  const to=p.pos.clone().sub(f.pos),dd=to.length();
  const orbit=f.kind==='pirate'?340:90;
  const oa=Math.atan2(to.x,to.z)+Math.PI/2*(Math.sin(f.t*.7)>0?1:-1);
  let desired;
  if(dd>orbit+60)desired=new T.Vector3(to.x,0,to.z).normalize().multiplyScalar(f.kind==='pirate'?260:150);
  else desired=new T.Vector3(Math.cos(oa),Math.sin(f.t*.9)*.3,Math.sin(oa)).multiplyScalar(f.kind==='pirate'?200:120);
  f.vel.lerp(desired,1-Math.exp(-dt*2));
  f.pos.addScaledVector(f.vel,dt);
  f.mesh.position.copy(f.pos);f.mesh.lookAt(p.pos);
  if(f.fireCd<=0&&dd<(f.kind==='pirate'?900:420)){
   f.fireCd=f.kind==='pirate'?2.2:1.7;
   const dir=p.pos.clone().addScaledVector(p.vel,dd/500*.5).sub(f.pos).normalize();
   const shots=f.kind==='pirate'?3:1;
   for(let j=0;j<shots;j++){
    const jd=dir.clone().add(new T.Vector3((Math.random()-.5)*.06,(Math.random()-.5)*.06,(Math.random()-.5)*.06)).normalize();
    fireBolt(f.pos,jd,8*d.dmg,true,G.sys.foe,500);
   }
   SND.play('foe');
  }
  if(dd<f.r+8){damagePlayer(10*d.dmg);f.vel.multiplyScalar(-.5);}
 }
 G.pirates=G.pirates.filter(function(f){return !f.dead;});
 if(G.pirates.length<G.sys.pirates&&Math.random()<dt*.15)spawnPirate(false);
}
function updateCrew(dt){
 for(let i=0;i<G.crew.length;i++){
  const c=G.crew[i],cd=CREW_DEF[c.slot];
  if(c.hp<=0){
   c.respawn-=dt;c.mesh.visible=false;
   if(c.respawn<=0){c.hp=c.hpMax;c.pos.copy(G.player.pos).add(new T.Vector3(-40,10,40));c.mesh.visible=true;burst(c.pos,cd.col,10,80);comms(cd.name.toUpperCase(),cd.col,'Rebooted. Back on your wing.');}
   continue;
  }
  c.t+=dt;c.fireCd-=dt;
  let target=null,bd=800;
  const hs=hostiles();
  for(let j=0;j<hs.length;j++){const f=hs[j];const dd=f.pos.distanceTo(c.pos);if(dd<bd){bd=dd;target=f;}}
  if(bossObj&&bossObj.active&&!bossObj.dead&&bossObj.pos.distanceTo(c.pos)<1200)target=bossObj;
  let to;
  if(target){
   const a=Math.atan2(c.pos.x-target.pos.x,c.pos.z-target.pos.z)+.5;
   to=new T.Vector3(target.pos.x+Math.sin(a)*220,target.pos.y+40,target.pos.z+Math.cos(a)*220);
   if(c.fireCd<=0&&bd<750){c.fireCd=.55;fireBolt(c.pos,target.pos.clone().sub(c.pos).normalize(),8,false,cd.col,800);}
  }else{
   const q=shipQuat();
   const fwd=new T.Vector3(0,0,-1).applyQuaternion(q);
   const right=new T.Vector3(1,0,0).applyQuaternion(q);
   to=G.player.pos.clone().addScaledVector(fwd,-60-i*30).addScaledVector(right,(i?1:-1)*45).add(new T.Vector3(0,10+Math.sin(G.time+i*2)*6,0));
   c.hp=Math.min(c.hpMax,c.hp+4*dt);
  }
  const dd=to.distanceTo(c.pos),sp=Math.min(500,dd*2.2);
  c.pos.addScaledVector(to.clone().sub(c.pos).normalize(),sp*dt);
  c.mesh.position.copy(c.pos);
  if(dd>4)c.mesh.lookAt(to);
 }
}
function bossRing(b,n,sp){
 const fwd=G.player.pos.clone().sub(b.pos).normalize();
 const right=new T.Vector3(0,1,0).cross(fwd).normalize();
 if(right.lengthSq()<.1)right.set(1,0,0);
 const up=new T.Vector3().crossVectors(fwd,right);
 for(let i=0;i<n;i++){
  const a=i/n*TAU+b.spin;
  fireBolt(b.pos,right.clone().multiplyScalar(Math.cos(a)).addScaledVector(up,Math.sin(a)),9*DIFFS[G.diff].dmg,true,b.def.col,sp);
 }
}
function bossAimed(b,n,spread,sp){
 const base=G.player.pos.clone().addScaledVector(G.player.vel,.4).sub(b.pos).normalize();
 for(let i=0;i<n;i++){
  const jd=base.clone().add(new T.Vector3((Math.random()-.5)*spread,(Math.random()-.5)*spread,(Math.random()-.5)*spread)).normalize();
  fireBolt(b.pos,jd,10*DIFFS[G.diff].dmg,true,'#ffffff',sp);
 }
}
function updateBoss(dt){
 const b=bossObj;if(!b||b.dead||G.env!=='space')return;
 const p=G.player,d=DIFFS[G.diff],dd=b.pos.distanceTo(p.pos);
 if(!b.active){
  b.spin+=dt*.3;b.group.rotation.y+=dt*.2;
  if(dd<1500){
   b.active=true;G.boss=b;
   banner(b.def.name,b.def.sub,'boss',2.8);
   comms('???','#ff5c8a',b.def.intro);
   SND.play('roar');SND.setBoss(true);
   $('bossName').textContent=b.def.name;$('bossBar').classList.add('show');
  }
  return;
 }
 b.t+=dt;b.spin+=dt*(.6+b.phase*.3);b.hitCd-=dt;
 const frac=b.hp/b.hpMax,np=frac>.66?1:(frac>.33?2:3);
 if(np!==b.phase){b.phase=np;SND.play('roar');G.cam.shake=14;bossRing(b,26,300);comms('SHIP','#c9b8ff',np===2?'It’s shedding armor!':'Core exposed — it’s desperate!');}
 if(dd>2400){
  b.active=false;G.boss=null;b.hp=b.hpMax;b.phase=1;
  G.beams.forEach(function(bm){scene.remove(bm.mesh);});G.beams=[];G.eBullets=[];
  $('bossBar').classList.remove('show');SND.setBoss(false);
  comms('NAV','#7dc9ff','Warp anchor released. The sovereign recovers in its lair.');
  return;
 }
 if(b.dashT>0){b.dashT-=dt;b.pos.addScaledVector(b.dashV,dt);if(dd<b.r+20&&b.hitCd<=0){b.hitCd=.6;damagePlayer(24*d.dmg);}}
 else if(b.dashTele>0){b.dashTele-=dt;if(b.dashTele<=0){b.dashV.copy(b.dashTo).sub(b.pos).normalize().multiplyScalar(900);b.dashT=.5;SND.play('dash');}}
 else{
  const want=b.def.kind===1?520:430;
  const dir=p.pos.clone().sub(b.pos).normalize();
  const spd=60+b.phase*30;
  if(dd>want+100)b.pos.addScaledVector(dir,spd*dt);
  else if(dd<want-100)b.pos.addScaledVector(dir,-spd*dt);
  b.pos.add(new T.Vector3(Math.sin(b.t*.5),Math.cos(b.t*.4)*.5,Math.cos(b.t*.5)).multiplyScalar(spd*.6*dt));
 }
 b.group.position.copy(b.pos);b.group.lookAt(p.pos);
 if(b.def.kind===0){
  b.group.children.forEach(function(ch){if(ch.userData.ax!==undefined){ch.rotation.x+=dt*(.4+ch.userData.ax*.3);ch.rotation.y+=dt*(.3-ch.userData.ax*.1);}});
 }else if(b.def.kind===1){
  const segs=b.group.userData.segs;let prev=b.pos.clone();
  for(let i=0;i<segs.length;i++){
   const s=segs[i];const wp=new T.Vector3();s.getWorldPosition(wp);
   const dir=prev.clone().sub(wp);const dd2=dir.length();
   if(dd2>52)wp.addScaledVector(dir.normalize(),dd2-52);
   s.position.copy(b.group.worldToLocal(wp.clone()));prev=wp;
  }
 }else if(b.group.userData.halo)b.group.userData.halo.rotation.z+=dt*.8;
 b.patT-=dt;
 if(b.patT<=0){
  const P=b.phase;
  if(b.def.kind===0){
   const pats=[function(){bossRing(b,16+P*6,300+P*40);SND.play('foe');},function(){bossAimed(b,3+P,.12,460);},function(){if(P>=2)for(let i=0;i<3;i++)spawnPirateNear(b.pos);},function(){if(P>=2){b.dashTele=.8;b.dashTo.copy(p.pos);SND.play('alarm');}}];
   b.patI=(b.patI+1)%pats.length;pats[b.patI]();b.patT=P===3?1.5:2.2;
  }else if(b.def.kind===1){
   const pats=[function(){bossAimed(b,5+P*2,.09,500);SND.play('foe');},
    function(){for(let k=0;k<10+P*4;k++){setTimeout(function(){if(b.active&&!b.dead&&G.mode==='play'){const a=b.spin*3+k*.5;fireBolt(b.pos,new T.Vector3(Math.cos(a),Math.sin(a*.7)*.4,Math.sin(a)).normalize(),9*d.dmg,true,'#e0b3ff',360);}},k*70);}},
    function(){addBeam(b,angAround(b,p.pos)-.9,.5);SND.play('alarm');},
    function(){if(P>=3)addBeam(b,angAround(b,p.pos)+1.2,-.45);}];
   b.patI=(b.patI+1)%pats.length;pats[b.patI]();b.patT=P===3?1.7:2.4;
  }else{
   const pats=[function(){bossAimed(b,4+P,.1,520);bossRing(b,10+P*4,280);SND.play('foe');},
    function(){for(let i=0;i<3+P;i++){const dir=new T.Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize();G.mines.push({pos:b.pos.clone().addScaledVector(dir,200+Math.random()*260),vel:dir.clone().multiplyScalar(60),t:0,mesh:makeMineMesh(b.def.col)});}},
    function(){if(P>=2)for(let i=0;i<2;i++)spawnPirateNear(b.pos);},
    function(){if(P>=2){for(let k=0;k<4;k++)addBeam(b,b.spin+k*TAU/4,.4);SND.play('alarm');}}];
   b.patI=(b.patI+1)%pats.length;pats[b.patI]();b.patT=P===3?1.6:2.3;
  }
 }
 $('bossFill').style.transform='scaleX('+clamp(frac,0,1)+')';
 document.querySelectorAll('#bossPips i').forEach(function(el,i){el.classList.toggle('on',i<b.phase);});
}
function angAround(b,target){const d=target.clone().sub(b.pos);return Math.atan2(d.x,d.z);}
function makeMineMesh(col){const m=new T.Mesh(new T.OctahedronGeometry(6),new T.MeshBasicMaterial({color:col}));m.add(sprite(col,20,.6));scene.add(m);return m;}
function addBeam(b,a,rot){
 const mesh=new T.Mesh(new T.CylinderGeometry(3,3,1,8,1,true),new T.MeshBasicMaterial({color:b.def.col,transparent:true,opacity:.25,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));
 scene.add(mesh);
 G.beams.push({b:b,a:a,rot:rot,warm:1.1,dur:1.7,t:0,mesh:mesh,hitCd:0});
}
function updateBeams(dt){
 const p=G.player;
 for(let i=G.beams.length-1;i>=0;i--){
  const bm=G.beams[i];bm.t+=dt;
  if(bm.b.dead||!bm.b.active){scene.remove(bm.mesh);G.beams.splice(i,1);continue;}
  if(bm.t>bm.warm)bm.a+=bm.rot*dt;
  const dir=new T.Vector3(Math.sin(bm.a),Math.sin(bm.t*2)*.15,Math.cos(bm.a)).normalize();
  const len=1600;
  bm.mesh.position.copy(bm.b.pos).addScaledVector(dir,len/2);
  bm.mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir);
  const active=bm.t>bm.warm;
  bm.mesh.scale.set(active?4:1,len,active?4:1);
  bm.mesh.material.opacity=active?.7:.2+.1*Math.sin(G.time*14);
  if(active){
   bm.hitCd-=dt;
   const to=p.pos.clone().sub(bm.b.pos);const proj=to.dot(dir);
   if(proj>0&&proj<len){
    const perp=to.clone().addScaledVector(dir,-proj).length();
    if(perp<26&&bm.hitCd<=0){bm.hitCd=.25;damagePlayer(9*DIFFS[G.diff].dmg);}
   }
  }
  if(bm.t>bm.warm+bm.dur){scene.remove(bm.mesh);G.beams.splice(i,1);}
 }
}
function updateMines(dt){
 for(let i=G.mines.length-1;i>=0;i--){
  const m=G.mines[i];m.t+=dt;m.pos.addScaledVector(m.vel,dt);
  m.mesh.position.copy(m.pos);m.mesh.rotation.y+=dt*3;
  const s=1+Math.sin(m.t*8)*.15;m.mesh.scale.set(s,s,s);
  if(m.t>4||m.pos.distanceTo(G.player.pos)<30){
   explode(m.pos,26,'#ffd98a');
   for(let k=0;k<10;k++)fireBolt(m.pos,new T.Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize(),8*DIFFS[G.diff].dmg,true,'#ffd98a',300);
   scene.remove(m.mesh);G.mines.splice(i,1);
  }
 }
}
function damageBoss(dmg){
 const b=bossObj;if(!b||!b.active||b.dead)return;
 b.hp-=dmg;hitmark();
 if(b.hp<=0){
  b.hp=0;b.dead=true;b.active=false;G.boss=null;
  G.timeScale=.3;G.slowT=1.1;
  explode(b.pos,110,b.def.col,true);
  setTimeout(function(){explode(b.pos.clone().add(new T.Vector3(60,-40,30)),80,'#ffffff',true);},200);
  setTimeout(function(){explode(b.pos.clone().add(new T.Vector3(-50,50,-40)),90,b.def.col,true);},420);
  G.eBullets=[];
  G.beams.forEach(function(bm){scene.remove(bm.mesh);});G.beams=[];
  G.mines.forEach(function(m){scene.remove(m.mesh);});G.mines=[];
  spaceG.remove(b.group);
  G.relics[b.def.kind]=true;
  G.res.credits+=250;G.res.crystals+=30;
  G.stats.kills++;gainXP(120);
  banner(b.def.relic+' CLAIMED','+250◈ +30✦ · '+(b.def.kind===0?'THE FRONTIER IS OPEN':'THE NEXT LANE OPENS'),'relic',3);
  comms('RELIC','#ffd98a','The '+b.def.relic+' hums in your hold. '+(b.def.kind===0?'The frontier is open: chart new systems from the map.':'A new galaxy burns on the chart.'));
  SND.play('relic');SND.setBoss(false);
  $('bossBar').classList.remove('show');
  checkObj();save();
 }
}

/* ---------------- bullets / pickups / parts ---------------- */
function updateBullets(dt){
 const p=G.player;
 function step(arr,foe){
  for(let i=arr.length-1;i>=0;i--){
   const b=arr[i];
   b.pos.addScaledVector(b.vel,dt);b.life-=dt;
   if(b.life<=0||b.pos.distanceToSquared(p.pos)>3600*3600){arr.splice(i,1);continue;}
   let hit=false;
   if(!foe){
    const hs=hostiles();
    for(let j=0;j<hs.length;j++){
     const f=hs[j];if(f.dead)continue;
     const rr=f.r+3;
     if(b.pos.distanceToSquared(f.pos)<rr*rr){f.hp-=b.dmg;hit=true;hitmark();burst(b.pos,b.col,4,60,2);if(f.hp<=0)killFoe(f);break;}
    }
    if(!hit&&bossObj&&bossObj.active&&!bossObj.dead){
     const rr=bossObj.r+4;
     if(b.pos.distanceToSquared(bossObj.pos)<rr*rr){hit=true;damageBoss(b.dmg);burst(b.pos,bossObj.def.col,4,80,2);}
    }
    if(!hit&&G.env==='space'){
     for(let j=0;j<asteroids.length;j++){
      const a=asteroids[j];if(a.dead)continue;
      const rr=a.r+3;
      if(b.pos.distanceToSquared(a.pos)<rr*rr){
       a.hp--;hit=true;burst(b.pos,'#c3cbe8',5,80,2);
       if(a.hp<=0){
        a.dead=true;a.respawn=45;
        explode(a.pos,a.r,'#8a8298');
        dropPickups(a.pos,4,a.crystal?.3:0);
        G.mined+=3;checkObj();
        asteroidMesh.setMatrixAt(a.idx,new T.Matrix4().compose(a.pos,new T.Quaternion(),new T.Vector3(0,0,0)));
        asteroidMesh.instanceMatrix.needsUpdate=true;
       }
       break;
      }
     }
    }

   }else{
    if(b.pos.distanceToSquared(p.pos)<64&&p.inv<=0){hit=true;damagePlayer(b.dmg);}
    if(!hit){
     for(let j=0;j<G.crew.length;j++){
      const c=G.crew[j];if(c.hp<=0)continue;
      if(b.pos.distanceToSquared(c.pos)<81){
       hit=true;c.hp-=b.dmg;burst(b.pos,CREW_DEF[c.slot].col,4,60,2);
       if(c.hp<=0){c.hp=0;c.respawn=25;explode(c.pos,26,CREW_DEF[c.slot].col);comms(CREW_DEF[c.slot].name.toUpperCase(),CREW_DEF[c.slot].col,'Hull gone — rebooting in 25. Fly safe.');}
       break;
      }
     }
    }

   }
   if(hit)arr.splice(i,1);
  }
 }
 step(G.bullets,false);step(G.eBullets,true);
 const up=new T.Vector3(0,0,1),one=new T.Vector3(1,1,1);
 let n=0;
 for(let i=0;i<G.bullets.length&&n<64;i++){
  const b=G.bullets[i];
  const q=new T.Quaternion().setFromUnitVectors(up,b.vel.clone().normalize());
  pBoltMesh.setMatrixAt(n,new T.Matrix4().compose(b.pos,q,one));n++;
 }
 pBoltMesh.count=n;pBoltMesh.instanceMatrix.needsUpdate=true;
 n=0;eBoltMesh.material.color.set(G.sys.foe);
 const iq=new T.Quaternion();
 for(let i=0;i<G.eBullets.length&&n<300;i++){
  eBoltMesh.setMatrixAt(n,new T.Matrix4().compose(G.eBullets[i].pos,iq,one));n++;
 }
 eBoltMesh.count=n;eBoltMesh.instanceMatrix.needsUpdate=true;
}
function updatePickups(dt){
 const p=G.player;let n=0;
 for(let i=G.pickups.length-1;i>=0;i--){
  const pk=G.pickups[i];pk.t-=dt;
  const d=pk.pos.distanceTo(p.pos);
  if(d<220)pk.vel.addScaledVector(p.pos.clone().sub(pk.pos).normalize(),1400*dt);
  pk.vel.multiplyScalar(Math.exp(-dt*1.5));
  pk.pos.addScaledVector(pk.vel,dt);
  if(d<16){
   G.res[pk.kind]+=pk.amt;SND.play('pickup');
   pulseRes('r'+pk.kind[0].toUpperCase()+pk.kind.slice(1));
   G.pickups.splice(i,1);continue;
  }
  if(pk.t<=0){G.pickups.splice(i,1);continue;}
  if(n<40){
   const cols={alloys:'#c3cbe8',crystals:'#58ffb1',fuel:'#7dc9ff',credits:'#ffd98a'};
   pickMesh.material.color.set(cols[pk.kind]||'#fff');
   const q=new T.Quaternion().setFromEuler(new T.Euler(G.time*2,G.time*3,0));
   pickMesh.setMatrixAt(n,new T.Matrix4().compose(pk.pos,q,new T.Vector3(1,1,1)));n++;
  }
 }
 pickMesh.count=n;pickMesh.instanceMatrix.needsUpdate=true;
}
function updateParts(dt){
 const pa=partGeo.attributes.position.array,ca=partGeo.attributes.aCol.array,sa=partGeo.attributes.aSize.array;
 let n=0;
 for(let i=G.parts.length-1;i>=0;i--){
  const pt=G.parts[i];pt.life-=dt;
  if(pt.life<=0){G.parts.splice(i,1);continue;}
  pt.pos.addScaledVector(pt.vel,dt);pt.vel.multiplyScalar(Math.exp(-dt*2));
  if(n<700){
   pa[n*3]=pt.pos.x;pa[n*3+1]=pt.pos.y;pa[n*3+2]=pt.pos.z;
   const f=pt.life/pt.max;
   ca[n*3]=pt.col.r*f;ca[n*3+1]=pt.col.g*f;ca[n*3+2]=pt.col.b*f;
   sa[n]=pt.size*f;n++;
  }
 }
 partGeo.setDrawRange(0,n);
 partGeo.attributes.position.needsUpdate=true;
 partGeo.attributes.aCol.needsUpdate=true;
 partGeo.attributes.aSize.needsUpdate=true;
}
function updateStreaks(dt){
 const sp=G.player.vel.length();
 const op=clamp((sp-500)/1800,0,.8);
 streaks.material.opacity=op;streaks.visible=op>.02;
 if(!streaks.visible)return;
 const pos=streaks.geometry.attributes.position.array;
 const fwd=new T.Vector3(0,0,-1).applyQuaternion(camera.quaternion);
 const right=new T.Vector3(1,0,0).applyQuaternion(camera.quaternion);
 const up=new T.Vector3(0,1,0).applyQuaternion(camera.quaternion);
 const len=clamp(sp*.06,10,160);
 const seeds=streaks.userData.seeds;
 for(let i=0;i<seeds.length;i++){
  const s=seeds[i];s.z+=sp*dt*1.2;
  if(s.z>40)s.z=-600-Math.random()*200;
  const base=camera.position.clone().addScaledVector(right,Math.cos(s.a)*s.d).addScaledVector(up,Math.sin(s.a)*s.d).addScaledVector(fwd,-s.z);
  const end=base.clone().addScaledVector(fwd,-len);
  pos[i*6]=base.x;pos[i*6+1]=base.y;pos[i*6+2]=base.z;
  pos[i*6+3]=end.x;pos[i*6+4]=end.y;pos[i*6+5]=end.z;
 }
 streaks.geometry.attributes.position.needsUpdate=true;
}

/* ---------------- markers / radar / target ---------------- */
const mkPool=[];
function marker(i){
 if(!mkPool[i]){const d=document.createElement('div');d.className='mk';d.innerHTML='<div class="dia"></div><div class="nm"></div><div class="ds"></div>';$('markers').appendChild(d);mkPool[i]=d;}
 return mkPool[i];
}
let mkT=0;
function updateMarkers(now){
 if(now-mkT<100)return;mkT=now;
 const list=[];
 {
  for(let i=0;i<planets3.length;i++){
   const p=planets3[i];
   list.push({pos:p.pos,name:p.cfg.name+(G.scanned[p.id]?' ✓':''),col:p.cfg.atmo||BIOMES[p.cfg.biome].atmo,off:p.r});
  }
  for(const id in CO.peers){const q=CO.peers[id];if(q.mesh.visible)list.push({pos:q.pos,name:coopName(id),col:q.col,off:12,edge:true});}
  if(station)list.push({pos:station.position,name:G.sys.station.name,col:'#7dc9ff',off:140,edge:true});
  if(bossObj&&!bossObj.dead)list.push({pos:bossObj.pos,name:'SOVEREIGN SIGNAL',col:'#ff5c8a',off:120,edge:true});
 }
 let i=0;const v=new T.Vector3();
 for(let j=0;j<list.length;j++){
  const m=list[j];
  const d=m.pos.distanceTo(G.player.pos);
  if(d<m.off+60||d>14000)continue;
  v.copy(m.pos).project(camera);
  const behind=v.z>1;
  let x=(v.x*.5+.5)*innerWidth,y=(-v.y*.5+.5)*innerHeight;
  let edge=false;
  if(behind||x<0||x>innerWidth||y<0||y>innerHeight){
   if(!m.edge)continue;
   edge=true;
   if(behind){x=innerWidth-x;y=innerHeight-y;}
   x=clamp(x,44,innerWidth-44);y=clamp(y,70,innerHeight-90);
  }
  if(i>=14)continue;
  const el=marker(i);i++;
  el.style.display='block';el.style.left=x+'px';el.style.top=y+'px';el.style.color=m.col;
  el.classList.toggle('edge',edge);
  el.children[1].textContent=m.name.toUpperCase();
  el.children[2].textContent=d>1000?(d/1000).toFixed(1)+'k u':Math.floor(d)+' u';
 }
 for(;i<mkPool.length;i++)mkPool[i].style.display='none';
}
const rctx=$('radar').getContext('2d');
let rdT=0;
function updateRadar(now){
 if(now-rdT<100)return;rdT=now;
 const S=224,c=S/2,r=c-8;
 rctx.clearRect(0,0,S,S);
 rctx.strokeStyle='rgba(160,130,255,.25)';rctx.lineWidth=1.5;
 [r,r*.66,r*.33].forEach(function(rr){rctx.beginPath();rctx.arc(c,c,rr,0,TAU);rctx.stroke();});
 if(rctx.createConicGradient){
  const gr=rctx.createConicGradient(G.time*1.4,c,c);
  gr.addColorStop(0,'rgba(201,184,255,.2)');gr.addColorStop(.12,'rgba(0,0,0,0)');gr.addColorStop(1,'rgba(0,0,0,0)');
  rctx.fillStyle=gr;rctx.beginPath();rctx.arc(c,c,r,0,TAU);rctx.fill();
 }
 const range=4000,p=G.player.pos;
 const cos=Math.cos(-G.player.yaw),sin=Math.sin(-G.player.yaw);
 function dot(pos,col,sz){
  const dx=pos.x-p.x,dz=pos.z-p.z;
  const rx=dx*cos-dz*sin,rz=dx*sin+dz*cos;
  let x=rx/range*r,y=rz/range*r;
  const dd=Math.hypot(x,y);if(dd>r){x=x/dd*r;y=y/dd*r;}
  rctx.fillStyle=col;rctx.beginPath();rctx.arc(c+x,c+y,sz,0,TAU);rctx.fill();
 }
 for(let i=0;i<planets3.length;i++)dot(planets3[i].pos,planets3[i].cfg.atmo||BIOMES[planets3[i].cfg.biome].atmo,5);
 if(station)dot(station.position,'#7dc9ff',4.5);
 for(let i=0;i<asteroids.length;i++){if(!asteroids[i].dead)dot(asteroids[i].pos,'rgba(180,170,210,.4)',1.6);}
 for(let i=0;i<G.pirates.length;i++)dot(G.pirates[i].pos,'#ff5c8a',3.4);
 if(bossObj&&!bossObj.dead)dot(bossObj.pos,'#ff2d55',7);
 for(const id in CO.peers){if(CO.peers[id].mesh.visible)dot(CO.peers[id].pos,CO.peers[id].col,4);}
 for(let i=0;i<G.crew.length;i++){if(G.crew[i].hp>0)dot(G.crew[i].pos,CREW_DEF[G.crew[i].slot].col,3);}
 rctx.fillStyle='#fff';rctx.beginPath();rctx.arc(c,c,4,0,TAU);rctx.fill();
 rctx.strokeStyle='#fff';rctx.beginPath();rctx.moveTo(c,c-7);rctx.lineTo(c,c-12);rctx.stroke();
}
let tiT=0;
function updateTarget(now){
 if(now-tiT<100)return;tiT=now;
 const p=G.player.pos,q=shipQuat();
 const fwd=new T.Vector3(0,0,-1).applyQuaternion(q);
 let best=null,bd=1e9,bname='',bhp=0,bhpMax=0;
 function consider(pos,name,hp,hpMax){
  const to=pos.clone().sub(p);const d=to.length();
  if(d<2200){to.normalize();if(to.angleTo(fwd)<.1&&d<bd){bd=d;best=pos;bname=name;bhp=hp;bhpMax=hpMax;}}
 }
 const hs=hostiles();
 for(let i=0;i<hs.length;i++){const f=hs[i];consider(f.pos,'PIRATE WING',f.hp,f.hpMax);}
 if(bossObj&&!bossObj.dead)consider(bossObj.pos,bossObj.def.name,bossObj.hp,bossObj.hpMax);
 for(let i=0;i<planets3.length;i++){const pl=planets3[i];consider(pl.pos,(pl.cfg.name+' · '+BIOMES[pl.cfg.biome].n).toUpperCase(),0,0);}
 if(station)consider(station.position,G.sys.station.name.toUpperCase(),0,0);
 $('cross').classList.toggle('hot',!!best&&bhpMax>0);
 if(best){
  $('ti').classList.add('show');$('tiName').textContent=bname;
  $('tiDist').textContent=bd>1000?(bd/1000).toFixed(1)+'k u':Math.floor(bd)+' u';
  $('tiHpW').style.display=bhpMax>0?'block':'none';
  if(bhpMax>0)$('tiHp').style.transform='scaleX('+clamp(bhp/bhpMax,0,1)+')';
 }else $('ti').classList.remove('show');
}

/* ---------------- HUD ---------------- */
let hudT=0;
function updateHUD(force){
 const now=performance.now();
 if(!force&&now-hudT<100)return;hudT=now;
 const p=G.player;
 const hp=clamp(p.hp/G.hullMax,0,1),hf=$('hullFill');
 hf.style.transform='scaleX('+hp+')';
 hf.style.background=hp>.5?'linear-gradient(90deg,#2bd98a,#58ffb1)':(hp>.25?'linear-gradient(90deg,#d9a02b,#ffd98a)':'linear-gradient(90deg,#d92b4d,#ff5c8a)');
 $('hullTxt').textContent=Math.ceil(p.hp)+'/'+G.hullMax;
 $('shieldFill').style.transform='scaleX('+clamp(p.shield/p.shieldMax,0,1)+')';
 $('shieldTxt').textContent=Math.ceil(p.shield);
 $('lvlChip').textContent='LV '+G.level;
 $('xpFill').style.transform='scaleX('+clamp(G.xp/Math.round(60*Math.pow(G.level,1.25)),0,1)+')';
 $('vCredits').textContent=fmt(G.res.credits);$('vAlloys').textContent=fmt(G.res.alloys);
 $('vCrystals').textContent=fmt(G.res.crystals);$('vFuel').textContent=Math.floor(G.res.fuel);
 $('objText').innerHTML='◆ <b>'+(G.objIdx>=OBJ.length-1?'Free play':'Objective')+'</b> — '+OBJ[G.objIdx].t(G);
 $('crewChips').innerHTML=G.crew.map(function(c){const cd=CREW_DEF[c.slot];return '<span class="cc"><span class="dot" style="color:'+cd.col+';background:'+cd.col+'"></span>'+cd.name.split(' ')[1]+'<span class="chp"><i style="transform:scaleX('+clamp(c.hp/c.hpMax,0,1)+')"></i></span></span>';}).join('');
 $('spdVal').textContent=Math.floor(p.vel.length());
 $('vDrive').textContent=HVWarp.tick().n;
 if(G.render==='pt')$('spp').textContent=(PT.n>=999?'999+ SPP':PT.n+' SPP')+(PT.n>64?' · CONVERGED':'');
}

/* ---------------- run lifecycle ---------------- */
function resetPlayer(){
 const p=G.player;
 p.pos.set(0,0,0);p.vel.set(0,0,0);p.yaw=0;p.pitch=0;p.roll=0;
 p.hp=G.hullMax;p.shield=40;p.throttle=0;p.inv=1.5;p.hitT=9;p.moved=0;p.fireCd=0;
}
function newRun(){
 G.res={credits:80,alloys:30,crystals:0,fuel:70};
 G.xp=0;G.level=1;G.hullMax=100;G.ups={hull:0,dmg:0,spd:0};
 G.relics=[false,false,false];G.scanned={};G.mined=0;G.docked=false;
 G.objIdx=0;G.universe=(Math.random()*4294967295)>>>0||1;G.reach=2;G.pity=0;G.pending=null;G.ended=false;sysCache={};
 G.enc={planets:{},events:{}};G.encNew=0;updateCodexBadge();
 G.stats={kills:0,scans:0,time:0,deaths:0,warps:0,drives:0};
 G.crew.forEach(function(c){scene.remove(c.mesh);});G.crew=[];crewMeshes=[];
 G.time=0;G.timeScale=1;G.slowT=0;G.endT=0;G.warpT=0;G.warpTo=null;
 resetPlayer();
 enterSystem(0,true);
 G.player.pos.copy(G.sys.planets3[0].pos).add(new T.Vector3(0,180,1150));
 G.cam.pos.copy(G.player.pos);
 comms('HAVEN','#58ffb1','Welcome, Captain. Your warp drive holds '+HVWarp.tick().n+' charge(s).');
 checkObj();save();
}
function loadRun(d){
 G.diff=d.diff===undefined?1:d.diff;G.quality=d.quality||'auto';G.render=d.render||G.render;applyQuality();resize();
 G.res=d.res;G.xp=d.xp;G.level=d.level;G.hullMax=d.hullMax;G.ups=d.ups;G.relics=d.relics;
 G.scanned=d.scanned||{};G.mined=d.mined;G.docked=d.docked;G.objIdx=d.objIdx;G.stats=d.stats;
 G.universe=d.universe||1;G.reach=d.reach||2;G.pity=d.pity||0;G.ended=!!d.ended;sysCache={};
 G.enc=d.enc||{planets:{},events:{}};G.encNew=0;updateCodexBadge();
 SND.setOn(d.audio!==false);
 G.crew.forEach(function(c){scene.remove(c.mesh);});G.crew=[];crewMeshes=[];
 const crew=d.crew||[];
 for(let i=0;i<crew.length;i++){
  const cd=CREW_DEF[crew[i].slot];
  const mesh=new T.Mesh(buildShipGeo('#d8d0f5',cd.col),new T.MeshPhongMaterial({vertexColors:true,shininess:60}));
  mesh.add(sprite(cd.col,8,.7));scene.add(mesh);
  G.crew.push({slot:crew[i].slot,kills:crew[i].kills,pos:new T.Vector3(),vel:new T.Vector3(),mesh:mesh,hp:90,hpMax:90,fireCd:0,respawn:0,t:0});
  crewMeshes.push(mesh);
 }
 G.time=d.stats.time||0;G.timeScale=1;G.slowT=0;G.endT=0;G.warpT=0;G.warpTo=null;
 resetPlayer();G.player.hp=Math.min(d.hp||G.hullMax,G.hullMax);
 enterSystem(d.sysIdx||0,true);placeAtStation();
 setRender(G.render);syncSegs();
 comms('NAV','#7dc9ff','Expedition restored.');
 /* a warp that was cut short is not lost */
 G.pending=d.pending||null;const e=G.pending&&eventBy(G.pending.id);if(e){setMode('play');startEvent(e,G.pending.seed);}
}

/* ---------------- render ---------------- */
function renderFrame(){
  const sd=G.sys.sunPos.clone().sub(G.player.pos).normalize();
  spaceSkyMat.uniforms.uSunDir.value.copy(sd);
  const dl=scene.getObjectByName('sun');
  dl.position.copy(G.player.pos).addScaledVector(sd,2000);
  dl.target.position.copy(G.player.pos);
  for(let i=0;i<planetMats.length;i++)planetMats[i].uniforms.uTime.value=G.time;
  for(let i=0;i<planets3.length;i++){
   const p=planets3[i];
   const pd=G.sys.sunPos.clone().sub(p.pos).normalize();
   p.mat.uniforms.uSunDir.value.copy(pd);
   if(p.atmo)p.atmo.material.uniforms.uSunDir.value.copy(pd);
  }
  for(let i=0;i<ringMats.length;i++)ringMats[i].uniforms.uSunDir.value.copy(sd);
  if(G.mode!=='event')skySpace.position.copy(camera.position);
  for(let i=0;i<moonPivots.length;i++)moonPivots[i].piv.rotation.y+=moonPivots[i].sp*.016;
  if(stationRing)stationRing.rotation.z+=.003;
 spaceSkyMat.uniforms.uTime.value=G.time;
 if(G.render==='pt'&&G.mode!=='title'&&G.mode!=='event')PTrender();
 else{renderer.setRenderTarget(null);renderer.render(scene,camera);}
}

/* ---------------- main loop ---------------- */
let last=performance.now(),fpsN=0,fpsT=last,autoSave=20,commPrune=0;
function loop(now){
 requestAnimationFrame(loop);
 let dt=clamp((now-last)/1000,0,.05);last=now;
 if(G.slowT>0){G.slowT-=dt;if(G.slowT<=0)G.timeScale=1;}
 const sdt=dt*G.timeScale;
 G.time+=sdt;
 tickBanner(dt);
 commPrune-=dt;
 if(commPrune<=0){
  commPrune=1;let ch=false;
  for(let i=0;i<commsArr.length;i++){commsArr[i].t-=1;if(commsArr[i].t<2)ch=true;}
  while(commsArr.length&&commsArr[0].t<=0){commsArr.shift();ch=true;}
  if(ch)renderComms();
 }
 if(G.mode==='play'){
  G.stats.time+=sdt;
  updateWarp(dt);
  if(G.warpT<=0){updatePlayer(sdt);updateInteract(sdt);}
  updateCamera(sdt);
  updateCrew(sdt);updateFoes(sdt);updateBoss(sdt);updateBeams(sdt);updateMines(sdt);
  updateBullets(sdt);updatePickups(sdt);updateParts(sdt);updateStreaks(sdt);
  for(let i=0;i<asteroids.length;i++){
   const a=asteroids[i];if(!a.dead)continue;
   a.respawn-=sdt;
   if(a.respawn<=0){
    a.dead=false;a.hp=3;
    const q=new T.Quaternion().setFromEuler(new T.Euler(a.rot,a.rot*2,0));
    asteroidMesh.setMatrixAt(a.idx,new T.Matrix4().compose(a.pos,q,new T.Vector3(a.r,a.r*.85,a.r)));
    asteroidMesh.instanceMatrix.needsUpdate=true;
   }
  }
  G.chatterT-=sdt;
  if(G.chatterT<=0){
   G.chatterT=18+Math.random()*16;
   if(G.crew.length){const c=G.crew[Math.floor(Math.random()*G.crew.length)];if(c.hp>0){const cd=CREW_DEF[c.slot];comms(cd.name.toUpperCase(),cd.col,pick(Math.random,cd.lines));}}
  }
  checkObj();
  if(G.endT>0){G.endT-=dt;if(G.endT<=0)showEnd();}
  autoSave-=dt;if(autoSave<=0){autoSave=20;save();}
  updateCoop(dt);
  renderFrame();
  updateHUD();updateMarkers(now);updateRadar(now);updateTarget(now);
 }else if(G.mode==='title'){
  const pl=G.sys.planets3[0];
  const a=G.time*.06;
  camera.position.set(pl.pos.x+Math.cos(a)*1600,pl.pos.y+420+Math.sin(G.time*.1)*120,pl.pos.z+Math.sin(a)*1600);
  camera.lookAt(pl.pos);camera.updateMatrixWorld();
  shipMesh.visible=false;
  G.player.pos.copy(camera.position);
  renderFrame();
 }else if(G.mode==='event'){
  updateEvent(dt);updateCoop(dt);renderFrame();
 }else{
  updateCoop(dt);renderFrame();updateHUD();
 }
 SND.frame(dt,G.sysIdx,G.mode==='play'?G.player.throttle:0,G.player.boost,G.player.pulse,false);
 fpsN++;
 if(now-fpsT>500){G.fps=Math.round(fpsN*1000/(now-fpsT));fpsN=0;fpsT=now;if(G.mode==='play'||G.mode==='event')adapt();}
 if(!firstFrame){firstFrame=true;$('veil').classList.add('gone');}
}
