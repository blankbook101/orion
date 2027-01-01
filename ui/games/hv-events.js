'use strict';
/* Cosmic events: how rare each is, what it looks like, the warp drive that takes you
   there, and the encyclopedia that remembers what you have seen. */
const EVENTS=[
 {id:'comet',n:'Comet Perihelion',tier:0,w:22,col:['#bff6ff','#4aa8ff'],fx:'comet',info:'A ball of ice and dust swings close to its star. Heat boils the ice into a glowing coma, and sunlight and solar wind push out a tail that always points away from the star.'},
 {id:'meteor',n:'Meteor Storm',tier:0,w:22,col:['#ffd27a','#ff5a2a'],fx:'meteor',info:'Grit left along a comet’s path hits all at once. On a world with air, each grain burns up as a bright streak and they seem to pour from a single point in the sky.'},
 {id:'nursery',n:'Stellar Nursery',tier:0,w:20,col:['#ff6ad5','#38e8c8'],fx:'nursery',info:'Cold clouds of gas and dust collapse under their own gravity. Each dense knot heats up into a protostar, often with a disk that may later make planets.'},
 {id:'pnebula',n:'Planetary Nebula',tier:1,w:9,col:['#6affc0','#3aa0ff'],fx:'shells',info:'A dying Sun-like star sheds its outer layers. The hot core left behind, a white dwarf, lights up the expanding shells. It has nothing to do with planets.'},
 {id:'nova',n:'Classical Nova',tier:1,w:9,col:['#fff2a0','#ff9a3a'],fx:'nova',info:'A white dwarf pulls hydrogen off a companion star until the stolen layer ignites in a thermonuclear flash. The star survives and can do it again.'},
 {id:'pulsar',n:'Pulsar',tier:1,w:9,col:['#8ae8ff','#3a4aff'],fx:'pulsar',info:'A spinning neutron star sweeps two beams of radiation around like a lighthouse. Some turn hundreds of times every second.'},
 {id:'supernova',n:'Core-Collapse Supernova',tier:2,w:4,col:['#ffffff','#ff6a2a'],fx:'supernova',info:'A massive star runs out of fuel, its core collapses in under a second and the rebound blows the star apart. Much of the oxygen you breathe was made in stars like this.'},
 {id:'blackhole',n:'Feeding Black Hole',tier:2,w:4,col:['#ffb03a','#ff3a1a'],fx:'blackhole',info:'Gas spiralling into a black hole forms an accretion disk heated to millions of degrees. The hole itself is dark; its gravity bends the light around it.'},
 {id:'magnetar',n:'Magnetar Flare',tier:3,w:1.6,col:['#d18cff','#6a2aff'],fx:'magnetar',info:'A neutron star with the strongest magnetic fields known. When its crust cracks, it releases more energy in a fraction of a second than the Sun does in many thousands of years.'},
 {id:'kilonova',n:'Neutron Star Merger',tier:3,w:1.6,col:['#ffe27a','#4ac8ff'],fx:'kilonova',info:'Two neutron stars spiral together and collide. The debris forges heavy elements, including much of the gold and platinum in the universe.'},
 {id:'tde',n:'Star Torn Apart',tier:3,w:1.6,col:['#ff8a6a','#c81a5a'],fx:'tde',info:'A star strays too close to a massive black hole. Tides stretch it into a long stream, part of which falls in and flares for months.'},
 {id:'bhmerger',n:'Black Hole Merger',tier:4,w:.6,col:['#9a8aff','#1a1aff'],fx:'bhmerger',info:'Two black holes circle ever faster and join. The collision shakes spacetime itself; detectors on Earth first caught these gravitational waves in 2015.'},
 {id:'grb',n:'Gamma-Ray Burst',tier:4,w:.6,col:['#b0ffb0','#20e870'],fx:'grb',info:'The brightest explosions known. A collapsing star or merging pair fires narrow jets close to the speed of light; we see one only when a jet points our way.'},
 {id:'quasar',n:'Quasar',tier:4,w:.6,col:['#7ad8ff','#ffb84a'],fx:'quasar',info:'The blazing centre of a young galaxy, powered by a supermassive black hole. A quasar can outshine all the stars in its galaxy together.'},
 {id:'wormhole',n:'Wormhole',tier:5,w:.15,col:['#ff6ac8','#4affe8'],fx:'wormhole',info:'A theoretical tunnel joining two far-off places. General relativity allows the mathematics, but none has ever been observed.'},
 {id:'whitehole',n:'White Hole',tier:5,w:.15,col:['#ffffff','#ff9ad5'],fx:'whitehole',info:'The time-reverse of a black hole: matter and light pour out and nothing can enter. It exists only in equations; none has been observed.'}];
const eventBy=function(id){return EVENTS.find(function(e){return e.id===id;});};
const WITNESS=6,EVC={g:null,fx:null,ev:null,t:0,seen:false,yaw:.6,pitch:.25,dist:900,drag:null,back:null};

/* rarity: rare things become likelier the longer you go without one, and things you
   have never seen get a small nudge */
function eventWeight(e){const seen=G.enc.events[e.id];return e.w*(e.tier>=2?1+.15*G.pity:1)*(seen?1:1.35);}
function eventOdds(){const t=EVENTS.reduce(function(n,e){return n+eventWeight(e);},0);return EVENTS.map(function(e){return {e:e,p:eventWeight(e)/t};});}
function rollEvent(){return weighted(Math.random,EVENTS,eventWeight);}

/* ---------- the drive ---------- */
function openWarp(){if(G.mode!=='play')return;setMode('warp');SND.play('ui');renderWarp();}
function renderWarp(){
 const n=HVWarp.tick().n,ms=HVWarp.msLeft(),h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),guest=CO.on&&!CO.host;
 $('wCharges').textContent=n;
 $('wNext').textContent='Next charge in '+h+' h '+m+' min. Unused charges stack.';
 $('wGo').disabled=!n||guest;
 $('wGo').textContent=guest?'THE HOST ENGAGES THE DRIVE':n?'⟿ ENGAGE WARP DRIVE':'RECHARGING';
 const odds=eventOdds();
 $('wOdds').innerHTML=TIERS.map(function(t,i){const p=odds.filter(function(o){return o.e.tier===i;}).reduce(function(a,o){return a+o.p;},0);
  return '<div class="odd"><span style="color:'+t.c+'">'+t.n+'</span><i><b style="width:'+Math.max(1,p*100)+'%;background:'+t.c+'"></b></i><em>'+(p*100<10?(p*100).toFixed(1):Math.round(p*100))+'%</em></div>';}).join('');
}
function engageWarp(){
 if(G.mode!=='warp'||(CO.on&&!CO.host))return;
 if(!HVWarp.use()){SND.play('err');renderWarp();return;}
 const e=rollEvent(),seed=(Math.random()*1e9)>>>0;
 G.pity=e.tier>=2?0:G.pity+1;G.stats.drives++;
 G.pending={id:e.id,seed:seed};save();
 coopEvent(e.id,seed);tunnel(e,seed);
}
/* a short jump through a tunnel in the colours of where you are going */
function tunnel(e,seed){
 setMode('event');$('evHud').classList.remove('show');
 const el=$('tunnel'),c=el.getContext('2d'),w=el.width=Math.min(1280,innerWidth),h=el.height=Math.round(w*innerHeight/innerWidth);
 const r=mulberry32(seed),lines=[];for(let i=0;i<220;i++)lines.push({a:r()*TAU,d:r(),c:r()<.5?e.col[0]:e.col[1],s:.4+r()});
 el.classList.add('show');SND.play('warp');
 let t0=performance.now(),prev=t0,arrived=false;
 (function step(now){
  const t=(now-t0)/2200,dt=Math.min(.05,(now-prev)/1000);prev=now;
  c.fillStyle='rgba(3,2,10,.35)';c.fillRect(0,0,w,h);
  const R=Math.hypot(w,h)/2;
  for(let i=0;i<lines.length;i++){const l=lines[i];l.d+=dt*l.s*(.5+t*3);if(l.d>1)l.d-=1;
   const a=l.a+l.d*1.4,d0=l.d*l.d*R,d1=Math.min(R,d0+10+l.d*120*(.3+t));
   c.strokeStyle=l.c;c.lineWidth=1+l.d*3;c.beginPath();c.moveTo(w/2+Math.cos(a)*d0,h/2+Math.sin(a)*d0);c.lineTo(w/2+Math.cos(a)*d1,h/2+Math.sin(a)*d1);c.stroke();}
  if(!arrived&&t>.6){arrived=true;startEvent(e,seed);}
  el.style.opacity=t<.7?1:Math.max(0,1-(t-.7)/.3);
  if(t<1)requestAnimationFrame(step);else{el.classList.remove('show');c.clearRect(0,0,w,h);}
 })(t0);
}

/* ---------- effects ---------- */
const PVS=[
 'attribute vec4 aS;uniform float uTime,uMode,uR,uSize,uPx;uniform vec3 uA,uB;varying vec3 vC;varying float vF;',
 'void main(){vec3 p=position;float f=1.0,life,a,r;',
 ' if(uMode<0.5){life=fract(uTime*(0.12+aS.x*0.2)+aS.y);p=position*uR*(0.08+life*1.3);f=1.0-life;}',                                   /* burst */
 ' else if(uMode<1.5){r=uR*(0.22+aS.x*aS.x*1.1);a=aS.y*6.2832+uTime*uR*uR*0.35/(r*sqrt(r)*8.0+1.0);p=vec3(cos(a)*r,(aS.z-0.5)*uR*0.05,sin(a)*r);f=1.1-aS.x;}', /* disk */
 ' else if(uMode<2.5){life=fract(uTime*(0.35+aS.x*0.4)+aS.y);float s=aS.w<0.5?1.0:-1.0;p=vec3(position.x*uR*0.14*life,s*life*uR*2.2,position.z*uR*0.14*life);f=1.0-life;}', /* twin jets */
 ' else if(uMode<3.5){a=uTime*0.05*(1.0+aS.x);p=position*uR*(0.3+aS.y);p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;p.y*=0.45;f=0.35+0.65*aS.z;}', /* cloud */
 ' else if(uMode<4.5){life=fract(uTime*(0.2+aS.x*0.3)+aS.y);p=vec3(life*uR*3.0,position.y*uR*0.35*life+life*life*uR*0.4*(aS.z-0.5),position.z*uR*0.35*life);f=1.0-life;}', /* tail */
 ' else if(uMode<5.5){life=fract(uTime*(0.3+aS.x*0.5)+aS.y);p=vec3((aS.z-0.5)*uR*4.0,(0.5-life)*uR*3.0,(aS.w-0.5)*uR*4.0);p.x+=life*uR*1.4;f=sin(life*3.1416);}', /* rain */
 ' else {life=fract(uTime*0.09+aS.y);r=uR*(1.5-life*1.35);a=life*13.0+aS.z*0.6;p=vec3(cos(a)*r,(aS.x-0.5)*uR*0.16*(1.0-life),sin(a)*r);f=0.3+life;}', /* stream */
 ' vC=mix(uA,uB,aS.w);vF=clamp(f,0.0,1.0);vec4 mv=modelViewMatrix*vec4(p,1.0);gl_PointSize=clamp(uSize*uPx*600.0/max(1.0,-mv.z),1.0,64.0);gl_Position=projectionMatrix*mv;}'].join('\n');
const PFS='uniform sampler2D uMap;varying vec3 vC;varying float vF;void main(){float a=texture2D(uMap,gl_PointCoord).a*vF;gl_FragColor=vec4(vC,a);}';
function motes(mode,count,R,size,a,b,seed){
 const n=Math.max(60,Math.round(count*TIER.fx)),r=mulberry32(seed+mode*71),pos=new Float32Array(n*3),s=new Float32Array(n*4);
 for(let i=0;i<n;i++){const u=r()*2-1,t=r()*TAU,q=Math.sqrt(1-u*u);pos[i*3]=q*Math.cos(t);pos[i*3+1]=u;pos[i*3+2]=q*Math.sin(t);for(let k=0;k<4;k++)s[i*4+k]=r();}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('aS',new T.BufferAttribute(s,4));
 const m=new T.ShaderMaterial({uniforms:{uTime:{value:0},uMode:{value:mode},uR:{value:R},uSize:{value:size},uPx:{value:renderer.getPixelRatio()},uMap:{value:dotTex},uA:{value:new T.Color(a)},uB:{value:new T.Color(b)}},
  vertexShader:PVS,fragmentShader:PFS,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 const p=new T.Points(g,m);p.frustumCulled=false;return p;
}
function shell(col,R){return new T.Mesh(new T.SphereGeometry(R,32,20),new T.ShaderMaterial({uniforms:{uCol:{value:new T.Color(col)},uOp:{value:1}},
 vertexShader:'varying vec3 vN,vV;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}',
 fragmentShader:'uniform vec3 uCol;uniform float uOp;varying vec3 vN,vV;void main(){float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),2.5);gl_FragColor=vec4(uCol,f*uOp);}',
 transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide}));}
function orb(col,R,glow){const g=new T.Group();g.add(new T.Mesh(new T.SphereGeometry(R,24,16),new T.MeshBasicMaterial({color:col})));g.add(sprite(col,R*(glow||7),.8));return g;}
function hoop(col,R,tube,op){return new T.Mesh(new T.TorusGeometry(R,tube,8,96),new T.MeshBasicMaterial({color:col,transparent:true,opacity:op===undefined?.8:op,blending:T.AdditiveBlending,depthWrite:false}));}
function darkHole(R,col){const g=new T.Group();g.add(new T.Mesh(new T.SphereGeometry(R,32,24),new T.MeshBasicMaterial({color:'#000'})));
 const ring=hoop(col,R*1.18,R*.05,.95);g.add(ring);const lens=shell(col,R*1.6);g.add(lens);g.userData.ring=ring;return g;}
function ripples(g,col,n,R){const list=[];for(let i=0;i<n;i++){const h=hoop(col,100,1.4,.6);h.rotation.x=Math.PI/2;g.add(h);list.push(h);}
 return function(t,speed){for(let i=0;i<list.length;i++){const k=(t*speed+i/list.length)%1;list[i].scale.setScalar(.2+k*R/100);list[i].material.opacity=(1-k)*.7;}};}

/* each returns a function of time that animates what it built */
const FX={
 comet:function(g,c,s){const core=orb('#eaffff',34,6);g.add(core);const ion=motes(4,1400,260,3,c[0],c[1],s),dust=motes(4,900,200,4,'#ffe8c0',c[0],s+1);dust.rotation.z=.28;g.add(ion,dust);
  const sun=orb('#ffd27a',60,10);sun.position.set(-900,0,-200);g.add(sun);return function(t){core.rotation.y=t*.4;return [ion,dust];};},
 meteor:function(g,c,s){const rain=motes(5,2200,330,5,c[0],c[1],s);g.add(rain);const rocks=[],r=mulberry32(s);
  for(let i=0;i<26;i++){const m=new T.Mesh(new T.DodecahedronGeometry(6+r()*16,0),new T.MeshPhongMaterial({color:'#5a4238',emissive:new T.Color(c[1]).multiplyScalar(.5),flatShading:true}));m.userData={x:(r()-.5)*900,o:r(),z:(r()-.5)*900,v:.12+r()*.18};m.add(sprite(c[0],60,.55));g.add(m);rocks.push(m);}
  return function(t){rocks.forEach(function(m){const u=m.userData,k=(t*u.v+u.o)%1;m.position.set(u.x+k*420,(.5-k)*800,u.z);m.rotation.set(t*2,t*3,0);});return [rain];};},
 nursery:function(g,c,s){const cloud=motes(3,3200,420,22,c[0],c[1],s);cloud.material.uniforms.uMap.value=glowTex;g.add(cloud);const stars=[],r=mulberry32(s);
  for(let i=0;i<5;i++){const st=orb(i%2?'#fff1c0':c[1],10+r()*10,9);st.position.set((r()-.5)*500,(r()-.5)*200,(r()-.5)*500);g.add(st);stars.push(st);}
  const jets=motes(2,500,110,4,'#ffffff',c[0],s+2);jets.position.copy(stars[0].position);g.add(jets);
  return function(t){stars.forEach(function(st,i){st.scale.setScalar(1+Math.sin(t*1.7+i*2)*.18);});return [cloud,jets];};},
 shells:function(g,c,s){const dwarf=orb('#f4fbff',12,12);g.add(dwarf);const a=shell(c[0],200),b=shell(c[1],280),dust=motes(0,2600,340,3.5,c[0],c[1],s);g.add(a,b,dust);
  const r1=hoop(c[0],230,14,.25),r2=hoop(c[1],270,8,.3);r1.rotation.x=1.1;r2.rotation.x=1.1;r2.rotation.y=.3;g.add(r1,r2);dust.material.uniforms.uTime.value=0;
  return function(t){a.scale.setScalar(1+Math.sin(t*.5)*.08);b.scale.setScalar(1+Math.sin(t*.4+2)*.08);r1.rotation.z=t*.06;r2.rotation.z=-t*.05;dust.userData.slow=.35;return [dust];};},
 nova:function(g,c,s){const dwarf=orb('#f4fbff',16,9),giant=orb('#ff6a3a',80,4);g.add(dwarf,giant);const stream=motes(6,900,190,4,'#ff9a5a','#ffd27a',s),blast=motes(0,1800,420,5,c[0],c[1],s+1),wave=shell(c[0],100);g.add(stream,blast,wave);
  return function(t){const a=t*.45;dwarf.position.set(Math.cos(a)*110,0,Math.sin(a)*110);giant.position.set(-Math.cos(a)*190,0,-Math.sin(a)*190);stream.position.copy(dwarf.position);
   const k=(t%7)/7;wave.position.copy(dwarf.position);wave.scale.setScalar(.2+k*5);wave.material.uniforms.uOp.value=1-k;blast.position.copy(dwarf.position);blast.scale.setScalar(.2+k);dwarf.scale.setScalar(1+Math.max(0,1-k*4)*2.5);return [stream,blast];};},
 pulsar:function(g,c,s){const core=orb('#eaffff',26,10);g.add(core);const spin=new T.Group();spin.rotation.z=.5;g.add(spin);const beams=new T.Group();spin.add(beams);
  [1,-1].forEach(function(d){const cone=new T.Mesh(new T.ConeGeometry(70,900,32,1,true),new T.MeshBasicMaterial({color:c[0],transparent:true,opacity:.22,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));cone.position.y=d*450;cone.rotation.x=d>0?Math.PI:0;beams.add(cone);});
  beams.rotation.z=.7;const disk=motes(1,1600,230,3,c[0],c[1],s);spin.add(disk);const wave=ripples(spin,c[1],4,500);
  return function(t){spin.rotation.y=t*3.2;core.scale.setScalar(1+Math.pow(Math.abs(Math.sin(t*6.4)),8)*.35);wave(t,.5);return [disk];};},
 supernova:function(g,c,s){const star=orb('#ff5a2a',150,3.6),flash=sprite('#ffffff',100,0);g.add(star,flash);const debris=motes(0,4200,620,6,c[0],c[1],s),hot=motes(0,1600,380,8,'#ffd27a','#b06bff',s+3),w1=shell('#ffffff',100),w2=shell(c[1],100);g.add(debris,hot,w1,w2);const rem=orb('#8ad8ff',9,14);g.add(rem);
  return function(t){const k=t%16;const boom=k>3;const u=boom?k-3:0;star.visible=!boom;star.scale.setScalar(k<2?1+Math.sin(k*9)*.04:Math.max(.08,1-(k-2)*.95));
   flash.material.opacity=boom?Math.max(0,1-u*.8):0;flash.scale.setScalar(200+u*2600);debris.visible=hot.visible=w1.visible=w2.visible=rem.visible=boom;
   debris.scale.setScalar(Math.min(1,.15+u*.25));hot.scale.setScalar(Math.min(1,.15+u*.3));w1.scale.setScalar(.4+u*1.1);w1.material.uniforms.uOp.value=Math.max(.05,1-u/8);w2.scale.setScalar(.2+u*.7);w2.material.uniforms.uOp.value=Math.max(.1,1-u/12);return [debris,hot];};},
 blackhole:function(g,c,s){const bh=darkHole(70,c[0]);g.add(bh);const disk=motes(1,5200,340,4,'#fff0c0',c[1],s),halo=motes(1,1800,160,3,c[0],c[1],s+1);disk.rotation.z=.18;halo.rotation.x=1.45;g.add(disk,halo);const jets=motes(2,700,190,3,'#bfe0ff',c[0],s+2);g.add(jets);
  return function(t){bh.userData.ring.lookAt(camera.position);return [disk,halo,jets];};},
 magnetar:function(g,c,s){const core=orb('#f0e0ff',30,9);g.add(core);const field=new T.Group();g.add(field);
  for(let i=0;i<10;i++){const h=hoop(i%2?c[0]:c[1],100+(i%3)*45,1.6,.55);h.position.x=100+(i%3)*45;const arm=new T.Group();arm.rotation.y=i/10*TAU;arm.add(h);field.add(arm);}
  const flare=motes(0,2400,480,5,c[0],'#ffffff',s),wave=shell(c[0],100);g.add(flare,wave);
  return function(t){field.rotation.y=t*.8;field.rotation.z=Math.sin(t*.7)*.25;const k=(t%5)/5;wave.scale.setScalar(.3+k*5);wave.material.uniforms.uOp.value=1-k;flare.scale.setScalar(.25+k*.75);core.scale.setScalar(1+Math.max(0,1-k*5)*1.8);return [flare];};},
 kilonova:function(g,c,s){const a=orb(c[1],24,8),b=orb('#eaffff',22,8);g.add(a,b);const burst=motes(0,3200,520,6,c[0],c[1],s),disk=motes(1,1800,260,4,c[0],'#ff8a3a',s+1),jets=motes(2,800,260,4,'#ffffff',c[1],s+2),wave=ripples(g,c[1],5,900);g.add(burst,disk,jets);
  return function(t){const k=t%14,merged=k>8,r=merged?0:170*Math.pow(1-k/8,.55)+14,ang=merged?0:k*k*.55+k;
   a.position.set(Math.cos(ang)*r,0,Math.sin(ang)*r);b.position.set(-a.position.x,0,-a.position.z);b.visible=!merged;a.scale.setScalar(merged?1.8:1);
   burst.visible=disk.visible=jets.visible=merged;burst.scale.setScalar(Math.min(1,.1+(k-8)*.3));wave(t,merged?.45:.18);return [burst,disk,jets];};},
 tde:function(g,c,s){const bh=darkHole(56,c[0]);g.add(bh);const stream=motes(6,3600,300,5,'#ffd8a0',c[1],s),disk=motes(1,2200,200,3.5,c[0],c[1],s+1),star=orb('#ffd27a',34,6);g.add(stream,disk,star);
  return function(t){const a=t*.5,r=340+Math.sin(t*.4)*60;star.position.set(Math.cos(a)*r,0,Math.sin(a)*r);star.scale.set(1.7,.6,.8);star.rotation.y=-a;stream.rotation.y=-a-1.2;bh.userData.ring.lookAt(camera.position);return [stream,disk];};},
 bhmerger:function(g,c,s){const a=darkHole(44,c[0]),b=darkHole(36,'#ff8ad0');g.add(a,b);const dust=motes(1,3000,420,3,c[0],c[1],s),wave=ripples(g,c[0],7,1100);g.add(dust);
  return function(t){const k=t%14,merged=k>8,r=merged?0:200*Math.pow(1-k/8,.5),ang=merged?0:k*k*.45+k;
   a.position.set(Math.cos(ang)*r,0,Math.sin(ang)*r);b.position.set(-a.position.x*1.2,0,-a.position.z*1.2);b.visible=!merged;a.scale.setScalar(merged?1.45:1);
   a.userData.ring.lookAt(camera.position);b.userData.ring.lookAt(camera.position);wave(t,merged?.55:.2+k*.03);return [dust];};},
 grb:function(g,c,s){const core=orb('#ffffff',34,12);g.add(core);const jets=motes(2,4200,520,6,'#ffffff',c[1],s),glow=motes(2,900,540,18,c[0],c[1],s+1);glow.material.uniforms.uMap.value=glowTex;const shellA=shell(c[0],90),wave=ripples(g,c[0],5,700);g.add(jets,glow,shellA);
  return function(t){const p=Math.pow(Math.abs(Math.sin(t*2.3)),3);core.scale.setScalar(1+p*1.6);shellA.scale.setScalar(1+p);jets.rotation.z=glow.rotation.z=.6;wave(t,.8);return [jets,glow];};},
 quasar:function(g,c,s){const bh=darkHole(48,c[1]);g.add(bh);const core=sprite('#fff6d0',700,.5);g.add(core);const disk=motes(1,5600,520,5,c[1],c[0],s),jets=motes(2,2600,620,6,'#ffffff',c[0],s+1),galaxy=motes(3,2200,900,9,c[0],'#6a4aff',s+2);g.add(disk,jets,galaxy);g.rotation.z=.35;
  return function(t){core.material.opacity=.4+Math.sin(t*3)*.1;bh.userData.ring.lookAt(camera.position);return [disk,jets,galaxy];};},
 wormhole:function(g,c,s){const hoops=[];for(let i=0;i<34;i++){const h=hoop(hsl(i*11+200,95,65),60+Math.pow((i-16.5)/16.5,2)*190,2.4,.7);h.position.z=(i-16.5)*24;g.add(h);hoops.push(h);}
  const swirl=motes(6,2400,240,4,c[0],c[1],s);swirl.rotation.x=Math.PI/2;g.add(swirl);const end=sprite('#ffffff',220,.8);end.position.z=-420;g.add(end);
  return function(t){hoops.forEach(function(h,i){h.rotation.z=t*.5+i*.2;h.scale.setScalar(1+Math.sin(t*3-i*.5)*.06);});return [swirl];};},
 whitehole:function(g,c,s){const core=orb('#ffffff',74,9);g.add(core);const out=motes(0,4200,640,6,'#ffffff',c[1],s),gold=motes(0,1400,520,9,'#ffe8a0',c[1],s+5),wave=ripples(g,c[1],6,900),a=shell('#ffffff',130);g.add(out,gold,a);
  return function(t){core.scale.setScalar(1+Math.sin(t*4)*.07);a.scale.setScalar(1+Math.sin(t*2)*.12);wave(t,.35);return [out,gold];};}
};

/* ---------- visiting ---------- */
function startEvent(e,seed){
 endEventScene();setMode('event');
 EVC.ev=e;EVC.t=0;EVC.last=performance.now();EVC.seen=false;EVC.yaw=.6;EVC.pitch=.25;
 EVC.g=new T.Group();scene.add(EVC.g);EVC.fx=FX[e.fx](EVC.g,e.col,seed);
 EVC.dist=Math.max(760,900*Math.max(1,innerHeight/innerWidth));
 spaceG.visible=false;coopHide(true);
 spaceSkyMat.uniforms.uA.value.set(e.col[1]).multiplyScalar(.14);spaceSkyMat.uniforms.uB.value.set(e.col[0]).multiplyScalar(.1);spaceSkyMat.uniforms.uSunCol.value.set('#000000');
 $('evName').textContent=e.n;$('evTier').textContent=TIERS[e.tier].n;$('evTier').style.color=TIERS[e.tier].c;
 $('evNote').textContent='Recording…';$('evBack').disabled=true;$('evHud').classList.add('show');
 SND.play(e.tier>=3?'relic':'scanDone');
}
function witness(){
 const e=EVC.ev;EVC.seen=true;
 const rec=G.enc.events[e.id]||(G.enc.events[e.id]={seen:0,first:Date.now(),where:G.sys.name});
 const isNew=!rec.seen;rec.seen++;rec.last=Date.now();G.pending=null;
 const pay=[60,120,240,500,1200,3000][e.tier];G.res.credits+=pay;G.res.crystals+=4*(e.tier+1);gainXP(20*(e.tier+1));
 if(isNew){G.encNew++;updateCodexBadge();}
 $('evNote').textContent=(isNew?'New encyclopedia entry':'Witnessed again (×'+rec.seen+')')+' · +'+pay+'◈';
 $('evBack').disabled=false;SND.play('level');checkObj();save();
}
function endEventScene(){
 if(!EVC.g)return;
 scene.remove(EVC.g);EVC.g.traverse(function(o){if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});
 EVC.g=EVC.fx=EVC.ev=null;$('evHud').classList.remove('show');
}
function leaveEvent(){
 if(G.mode!=='event')return;
 endEventScene();
 const S=G.sys;spaceG.visible=true;coopHide(false);
 spaceSkyMat.uniforms.uA.value.set(S.nebA);spaceSkyMat.uniforms.uB.value.set(S.nebB);spaceSkyMat.uniforms.uSunCol.value.set(S.sunCol);
 G.cam.pos.copy(G.player.pos);G.player.inv=2;setMode('play');SND.play('warp');
}
function updateEvent(dt){
 if(!EVC.g)return;
 /* by the clock, so a slow device waits no longer than a fast one */
 const now=performance.now();EVC.t+=Math.min(.5,(now-EVC.last)/1000);EVC.last=now;
 const list=EVC.fx(EVC.t)||[];
 for(let i=0;i<list.length;i++){const u=list[i].material.uniforms;u.uTime.value=EVC.t*(list[i].userData.slow||1);u.uPx.value=renderer.getPixelRatio();}
 if(!EVC.seen){$('evBar').style.transform='scaleX('+clamp(EVC.t/WITNESS,0,1)+')';if(EVC.t>=WITNESS)witness();}
 if(!EVC.drag&&!reduced)EVC.yaw+=dt*.07;
 const cp=Math.cos(EVC.pitch),d=EVC.dist;
 camera.position.set(Math.sin(EVC.yaw)*cp*d,Math.sin(EVC.pitch)*d,Math.cos(EVC.yaw)*cp*d);camera.lookAt(0,0,0);camera.fov=70;camera.updateProjectionMatrix();camera.updateMatrixWorld();
 skySpace.position.copy(camera.position);
 /* your ship hangs in the foreground, watching */
 const f=new T.Vector3(0,-9,-42).applyQuaternion(camera.quaternion);shipMesh.visible=true;shipMesh.position.copy(camera.position).add(f);shipMesh.lookAt(camera.position.clone().multiplyScalar(2).sub(shipMesh.position));
}
function initEventInput(){
 const cv=$('game');
 cv.addEventListener('pointerdown',function(e){if(G.mode!=='event')return;EVC.drag={id:e.pointerId,x:e.clientX,y:e.clientY};cv.setPointerCapture(e.pointerId);});
 cv.addEventListener('pointermove',function(e){const d=EVC.drag;if(!d||d.id!==e.pointerId||G.mode!=='event')return;EVC.yaw-=(e.clientX-d.x)*.006;EVC.pitch=clamp(EVC.pitch+(e.clientY-d.y)*.005,-1.3,1.3);d.x=e.clientX;d.y=e.clientY;});
 const up=function(){EVC.drag=null;};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
 cv.addEventListener('wheel',function(e){if(G.mode==='event')EVC.dist=clamp(EVC.dist*(e.deltaY>0?1.08:.93),350,2200);},{passive:true});
 $('evBack').onclick=leaveEvent;$('wGo').onclick=engageWarp;$('warpX').onclick=closeOv;$('bDrive').onclick=openWarp;
}

/* ---------- encyclopedia ---------- */
function updateCodexBadge(){const b=$('codexBadge');b.textContent=G.encNew;b.classList.toggle('show',G.encNew>0);}
function openCodex(){if(G.mode!=='play')return;setMode('codex');SND.play('ui');G.encNew=0;updateCodexBadge();renderCodex();}
function recordPlanet(p){
 if(G.enc.planets[p.id])return;
 const c=p.cfg,t=planetTier(c);
 G.enc.planets[p.id]={id:p.id,name:c.name,biome:c.biome,shape:c.shape||'sphere',ring:!!c.ring,moon:!!c.moon,size:Math.round(p.r*11),col:c.atmo||BIOMES[c.biome].atmo,
  tier:t.tier,oneIn:t.oneIn,sys:G.sys.name,star:G.sys.star,n:G.sysIdx,lore:c.lore||'',at:Date.now()};
 G.encNew++;updateCodexBadge();
}
function codexEntries(){
 const q=G.codexSearch.trim().toLowerCase(),f=G.codexFilter;
 if(G.codexTab==='events')return EVENTS.filter(function(e){const seen=G.enc.events[e.id];
  if(f==='seen'&&!seen)return false;if(f==='unseen'&&seen)return false;return !q||(seen&&e.n.toLowerCase().indexOf(q)>=0)||TIERS[e.tier].n.toLowerCase().indexOf(q)>=0;});
 return Object.keys(G.enc.planets).map(function(k){return G.enc.planets[k];}).filter(function(p){
  if(f==='rare'&&p.tier<2)return false;return !q||(p.name+' '+p.sys+' '+BIOMES[p.biome].n+' '+SHAPES[p.shape].n+' '+TIERS[p.tier].n).toLowerCase().indexOf(q)>=0;
 }).sort(function(a,b){return b.at-a.at;});
}
function renderCodex(){
 const isE=G.codexTab==='events',seenE=Object.keys(G.enc.events).length,worlds=Object.keys(G.enc.planets).length;
 $('cxStats').innerHTML='<span class="cxStat"><b>'+worlds+'</b> worlds</span><span class="cxStat"><b>'+seenE+'/'+EVENTS.length+'</b> events</span><span class="cxStat"><b>'+(G.reach+1)+'</b> systems</span>';
 document.querySelectorAll('#cxTabs button').forEach(function(b){b.classList.toggle('on',b.dataset.t===G.codexTab);});
 const chips=isE?[['all','ALL'],['seen','WITNESSED'],['unseen','NOT YET']]:[['all','ALL'],['rare','RARE +']];
 $('cxChips').innerHTML=chips.map(function(c){return '<button class="cxChip'+(G.codexFilter===c[0]?' on':'')+'" data-f="'+c[0]+'">'+c[1]+'</button>';}).join('');
 $('cxChips').querySelectorAll('button').forEach(function(b){b.onclick=function(){G.codexFilter=b.dataset.f;renderCodex();SND.play('ui');};});
 const arr=codexEntries();
 if(!G.codexSel||!arr.some(function(e){return e.id===G.codexSel;}))G.codexSel=arr.length?arr[0].id:null;
 $('cxList').innerHTML=arr.length?arr.map(function(e){
  const seen=!isE||G.enc.events[e.id],col=isE?(seen?e.col[0]:'#666'):e.col,tier=TIERS[e.tier];
  return '<button class="cxCard'+(G.codexSel===e.id?' sel':'')+'" data-id="'+e.id+'"><span class="cxSw" style="background:'+col+'33;color:'+col+'">'+(isE?(seen?'✦':'?'):'◍')+'</span><span class="t"><span class="n">'+(isE?(seen?e.n:'Unknown event'):e.name)+'</span><span class="s" style="color:'+tier.c+'">'+tier.n+(isE?'':' · '+BIOMES[e.biome].n)+'</span></span></button>';
 }).join(''):'<div class="cxNone">'+(G.codexSearch?'No matches.':isE?'Nothing here yet. Engage the warp drive.':'No worlds yet. Aim at a planet and hold SCAN.')+'</div>';
 $('cxList').querySelectorAll('.cxCard').forEach(function(b){b.onclick=function(){G.codexSel=b.dataset.id;renderCodex();SND.play('ui');};});
 renderDetail();
}
function renderDetail(){
 const box=$('cxDetail'),isE=G.codexTab==='events',e=codexEntries().find(function(x){return x.id===G.codexSel;});
 if(!e){box.innerHTML='<div class="empty"><div class="big">✦</div><div>Pick an entry.</div></div>';return;}
 const tier=TIERS[e.tier],row=function(k,v){return '<div class="kv"><span>'+k+'</span><b>'+v+'</b></div>';};
 const day=function(t){return new Date(t).toLocaleDateString();};
 if(isE){const rec=G.enc.events[e.id],p=eventOdds().find(function(o){return o.e.id===e.id;}).p*100;
  box.innerHTML='<h3 style="color:'+(rec?e.col[0]:'#888')+'">'+(rec?e.n:'Unknown event')+'</h3><div class="tierTag" style="color:'+tier.c+'">'+tier.n.toUpperCase()+'</div>'+
   '<p>'+(rec?e.info:'Not witnessed yet. The warp drive chooses where you go; rare events grow likelier the longer you go without one.')+'</p>'+
   row('Chance on your next warp',p<1?p.toFixed(2)+'%':p.toFixed(1)+'%')+(rec?row('Times witnessed',rec.seen)+row('First seen',day(rec.first)+' from '+rec.where):'');
 }else{
  box.innerHTML='<h3 style="color:'+e.col+'">'+e.name+'</h3><div class="tierTag" style="color:'+tier.c+'">'+tier.n.toUpperCase()+' · about 1 world in '+e.oneIn+'</div><div class="pArt" style="--c:'+e.col+'"><i class="s-'+e.shape+(e.ring?' ringed':'')+'"></i></div><p>'+e.lore+'</p>'+
   row('Class',BIOMES[e.biome].n)+row('Shape',SHAPES[e.shape].n)+row('Diameter',fmt(e.size*2)+' km')+row('Rings',e.ring?'Yes':'No')+row('Moon',e.moon?'Yes':'No')+row('System',e.sys)+row('Star',e.star)+row('Surveyed',day(e.at));
 }
}
