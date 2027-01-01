'use strict';
/* Polysphere: shards floating in a sphere make a picture from exactly one angle.
   Every level number gives its own picture, so there is no last level. */
const c=document.getElementById('c'),g=c.getContext('2d');
let W,H,S;
function size(){const r=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;c.width=W*r;c.height=H*r;g.setTransform(r,0,0,r,0,0);S=Math.min(W*.44,H*.34)}
addEventListener('resize',size);size();

/* pictures are drawn in a 100x100 box, then cut into shards */
const poly=(x,col,p)=>{x.fillStyle=col;x.beginPath();p.forEach((v,i)=>x[i?'lineTo':'moveTo'](v[0],v[1]));x.fill()};
const circ=(x,col,a,b,r,ry=r,rot=0)=>{x.fillStyle=col;x.beginPath();x.ellipse(a,b,r,ry,rot,0,7);x.fill()};
const rect=(x,col,a,b,w,h)=>{x.fillStyle=col;x.fillRect(a,b,w,h)};
const HOLE='#120c2e'; /* painted like this means "no shards here" */

/* the first six are hand drawn */
const HAND=[
['Bottle',x=>{rect(x,'#2f8cff',40,4,20,10);poly(x,'#bfe9ff',[[42,14],[58,14],[58,24],[73,38],[73,92],[66,97],[34,97],[27,92],[27,38],[42,24]]);rect(x,'#1c9be8',27,68,46,24);poly(x,'#1c9be8',[[27,92],[73,92],[66,97],[34,97]]);rect(x,'#ff3d71',27,44,46,18)}],
['Heart',x=>{circ(x,'#ff3d71',31,35,24);circ(x,'#ff3d71',69,35,24);poly(x,'#ff3d71',[[8,42],[50,28],[92,42],[50,94]]);circ(x,'#ff9ebd',27,30,9)}],
['Rocket',x=>{poly(x,'#ff5a5f',[[34,56],[14,82],[36,76]]);poly(x,'#ff5a5f',[[66,56],[86,82],[64,76]]);poly(x,'#ffb02d',[[38,78],[62,78],[50,99]]);circ(x,'#eef3ff',50,46,18,42);poly(x,'#ff5a5f',[[35,23],[50,2],[65,23]]);circ(x,'#2f8cff',50,38,10)}],
['Ringed planet',x=>{circ(x,'#ffb02d',50,50,48,14,-.35);circ(x,HOLE,50,50,36,8,-.35);circ(x,'#7b5cff',50,50,27);circ(x,'#b59cff',41,41,8);poly(x,'#ffd36b',[[6,66],[20,66],[84,42],[96,30],[93,42],[30,69],[5,72]])}],
['Tree',x=>{rect(x,'#9a5b32',43,66,14,31);poly(x,'#1f9d63',[[50,36],[86,76],[14,76]]);poly(x,'#2fbd73',[[50,20],[80,56],[20,56]]);poly(x,'#59d98e',[[50,5],[73,36],[27,36]])}],
['House',x=>{rect(x,'#ffd9a0',20,46,60,48);poly(x,'#e8445a',[[8,50],[50,10],[92,50]]);rect(x,'#9a5b32',43,66,15,28);rect(x,'#49b6ff',25,57,13,13);rect(x,'#49b6ff',63,57,13,13)}]];

/* a small seeded random: the same level is always the same puzzle */
const rng=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const star=(x,col,cx,cy,n,a,b,turn=0)=>poly(x,col,Array.from({length:n*2},(_,i)=>{const r=i%2?b:a,t=i*Math.PI/n-Math.PI/2+turn;return[cx+Math.cos(t)*r,cy+Math.sin(t)*r]}));
/* generated pictures: a shape family, random proportions and random colours */
const MADE=[
['Flower',(x,r,p)=>{const n=5+r()*5|0;rect(x,'#2fbd73',46,55,8,43);circ(x,'#59d98e',34,78,15,7,-.6);circ(x,'#59d98e',66,72,15,7,.6);for(let i=0;i<n;i++){const t=i*6.283/n+r()*.1;circ(x,p[i%2],50+Math.cos(t)*23,38+Math.sin(t)*23,17,10,t)}circ(x,p[2],50,38,14)}],
['Star',(x,r,p)=>{const n=5+r()*4|0;star(x,p[0],50,50,n,48,20+r()*8);star(x,p[1],50,50,n,30,14,3.14/n);circ(x,p[2],50,50,10)}],
['Fish',(x,r,p)=>{poly(x,p[1],[[72,50],[98,22+r()*12],[92,50],[98,78-r()*12]]);poly(x,p[1],[[38,32],[58,10+r()*10],[64,34]]);circ(x,p[0],44,50,36,22+r()*8);for(let i=0;i<3;i++)circ(x,p[2],42+i*13,50,4,18-i*3);circ(x,'#fff',22,43,7);circ(x,HOLE,21,43,3)}],
['Butterfly',(x,r,p)=>{for(const m of[-1,1]){circ(x,p[0],50+m*25,33,24,19+r()*5,m*.4);circ(x,p[1],50+m*21,69,18+r()*3,17,-m*.5);circ(x,p[2],50+m*28,31,7+r()*5);circ(x,p[2],50+m*22,70,6)}rect(x,'#6a4bb0',46,22,8,66);circ(x,'#6a4bb0',50,20,7)}],
['Mushroom',(x,r,p)=>{rect(x,'#f4e3c1',36,50,28,46);circ(x,'#f4e3c1',50,94,19,6);poly(x,p[0],[[4,58],[10,34],[28,14],[50,8],[72,14],[90,34],[96,58]]);for(let i=0;i<6;i++)circ(x,p[2],18+r()*64,26+r()*24,4+r()*5);circ(x,p[1],50,82,6,10)}],
['Sailboat',(x,r,p)=>{rect(x,'#c89a6a',48,6,5,70);poly(x,p[0],[[45,10],[45,66],[8+r()*14,66]]);poly(x,p[1],[[56,20],[56,66],[84+r()*10,66]]);poly(x,p[2],[[8,73],[94,73],[78,90],[24,90]]);rect(x,'#2f8cff',2,91,96,8)}],
['Balloon',(x,r,p)=>{circ(x,p[0],50,36,32,34);circ(x,p[1],50,36,18+r()*4,34);circ(x,p[2],50,36,6,34);poly(x,'#c89a6a',[[30,62],[34,62],[44,82],[40,82]]);poly(x,'#c89a6a',[[70,62],[66,62],[56,82],[60,82]]);rect(x,'#9a5b32',38,81,24,16)}],
['Cat',(x,r,p)=>{poly(x,p[0],[[14,48],[17,6+r()*8],[42,28]]);poly(x,p[0],[[86,48],[83,6+r()*8],[58,28]]);circ(x,p[0],50,57,39,35);for(const m of[-1,1]){circ(x,'#fff',50+m*17,49,10,11);circ(x,HOLE,50+m*17,50,4,8);poly(x,'#fff',[[50+m*14,66],[50+m*44,60],[50+m*44,66]])}poly(x,p[1],[[43,62],[57,62],[50,70]]);circ(x,p[2],50,80,11,5)}],
['Umbrella',(x,r,p)=>{for(let i=0;i<6;i++)poly(x,p[i%2],[[50,8],[5+i*15,54],[20+i*15,54]]);rect(x,p[2],47,54,6,34);rect(x,p[2],47,86,22,7);rect(x,p[2],63,74,6,16)}],
['Ice cream',(x,r,p)=>{poly(x,'#e0a255',[[30,54],[70,54],[50,98]]);circ(x,p[0],36,48,17);circ(x,p[1],64,48,17);circ(x,p[2],50,30,20);circ(x,'#ff3d71',50,9,7);for(let i=0;i<9;i++)rect(x,'#fff',28+r()*44,22+r()*32,4,4)}],
['Gem',(x,r,p)=>{const t=24+r()*14;poly(x,p[0],[[t,14],[100-t,14],[94,40],[6,40]]);poly(x,p[1],[[6,40],[36,40],[50,96]]);poly(x,p[2],[[36,40],[64,40],[50,96]]);poly(x,p[0],[[64,40],[94,40],[50,96]]);poly(x,p[2],[[t,14],[36,40],[50,14]]);poly(x,p[1],[[100-t,14],[64,40],[50,14]])}],
['Sun and moon',(x,r,p)=>{const n=8+r()*7|0;star(x,p[0],50,50,n,49,33);circ(x,p[1],50,50,31);circ(x,p[2],60+r()*5,43,22);circ(x,p[1],69+r()*4,37,18)}]];
/* beyond those: mirrored creatures and emblems that are new every time */
const SIGIL=(x,r,p)=>{const half=(col,pts)=>{poly(x,col,pts);poly(x,col,pts.map(([a,b])=>[100-a,b]))};
 circ(x,p[0],50,50,17+r()*9,24+r()*12);
 for(let i=0;i<3+r()*3;i++){const y=12+r()*70;half(p[1+(i&1)],[[46,y],[4+r()*26,y-16+r()*32],[14+r()*30,y+8+r()*24]])}
 const e=8+r()*9;for(const m of[-1,1]){circ(x,'#fff',50+m*e,40,6);circ(x,HOLE,50+m*e,40,2.6)}circ(x,p[2],50,60,5+r()*6,4)};
const PALETTES=[['#ff3d71','#ffb02d','#ffe27a'],['#2f8cff','#59d9ff','#eef3ff'],['#7b5cff','#ff9ad5','#ffd9f0'],['#1f9d63','#59d98e','#e8ff8a'],['#ff6a3d','#ff3d71','#ffd36b'],['#00c2b2','#7b5cff','#ffe27a'],['#e8445a','#2f8cff','#ffd9a0']];
const NAMES1=['Ember','Lunar','Coral','Velvet','Astral','Jade','Solar','Misty','Neon','Royal','Frost','Amber'],NAMES2=['Moth','Sprite','Crest','Idol','Beetle','Warden','Totem','Sigil','Mask','Drake'];
function picture(level){if(level<HAND.length)return HAND[level];
 const r=rng(level*2654435761),p=[...PALETTES[r()*PALETTES.length|0]].sort(()=>r()-.5),k=level-HAND.length;
 /* every third level is a brand new creature; the others take the families in turn */
 if(k%3===2)return[NAMES1[r()*NAMES1.length|0]+' '+NAMES2[r()*NAMES2.length|0],x=>SIGIL(x,rng(level*97+13),p)];
 const made=MADE[(k-Math.floor((k+1)/3))%MADE.length];return[made[0],x=>made[1](x,rng(level*97+13),p)]}

let level=Math.max(0,Orion.store.get('poly.level',+(Orion.store.get('shards',0))||0)),shards=[],M,solved=0,time=0,drag=null,name='',hint=0;
const best=Orion.store.get('poly.best',{});
const mul=(a,b)=>a.map(r=>[0,1,2].map(j=>r[0]*b[0][j]+r[1]*b[1][j]+r[2]*b[2][j]));
const rx=a=>[[1,0,0],[0,Math.cos(a),-Math.sin(a)],[0,Math.sin(a),Math.cos(a)]];
const ry=a=>[[Math.cos(a),0,Math.sin(a)],[0,1,0],[-Math.sin(a),0,Math.cos(a)]];
function load(){const art=document.createElement('canvas');art.width=art.height=200;const x=art.getContext('2d',{willReadFrequently:true});x.scale(2,2);const pic=picture(level);name=pic[0];pic[1](x);
 const d=x.getImageData(0,0,200,200).data,N=Math.min(26,18+Math.floor(level/4)),r=rng(level*7919+1),pts=[];
 for(let j=0;j<=N;j++)for(let i=0;i<=N;i++)pts.push([(i+(r()-.5)*.65)/N*100,(j+(r()-.5)*.65)/N*100]);
 shards=[];
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=j*(N+1)+i,q=[a,a+1,a+N+2,a+N+1];
  for(const t of((i+j)%2?[[0,1,2],[0,2,3]]:[[0,1,3],[1,2,3]])){const v=t.map(k=>pts[q[k]]);
   const mx=(v[0][0]+v[1][0]+v[2][0])/3,my=(v[0][1]+v[1][1]+v[2][1])/3,o=(Math.max(0,Math.min(199,my*2|0))*200+Math.max(0,Math.min(199,mx*2|0)))*4;
   if(d[o+3]<128||(d[o]===18&&d[o+2]===46))continue;
   const X=(mx-50)/50,Y=(my-50)/50,reach=Math.sqrt(Math.max(.15,1.3-X*X-Y*Y)),z=(r()*2-1)*reach*.9,l=.88+r()*.24;
   shards.push({p:v.map(w=>[(w[0]-50)/50,(w[1]-50)/50,z+(r()-.5)*.22]),col:[d[o],d[o+1],d[o+2]].map(u=>Math.min(255,u*l))})}}
 /* random start, always well away from the answer */
 M=mul(ry((.9+Math.random()*1.2)*(Math.random()<.5?-1:1)),rx((.5+Math.random())*(Math.random()<.5?-1:1)));solved=0;time=0;hint=0}
const near=()=>M[2][2];
function turn(dx,dy){M=mul(mul(ry(dx),rx(-dy)),M);
 /* keep the matrix orthonormal */
 const n=v=>{const l=Math.hypot(...v);return v.map(a=>a/l)},a=n(M[0]),k=a[0]*M[1][0]+a[1]*M[1][1]+a[2]*M[1][2],b=n(M[1].map((v,i)=>v-k*a[i]));
 M=[a,b,[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]]}
let ac;function beep(f,t){try{ac=ac||new AudioContext();const o=ac.createOscillator(),a=ac.createGain();o.frequency.value=f;a.gain.setValueAtTime(.12,ac.currentTime+t);a.gain.exponentialRampToValueAtTime(.001,ac.currentTime+t+.4);o.connect(a).connect(ac.destination);o.start(ac.currentTime+t);o.stop(ac.currentTime+t+.4)}catch(e){}}
function win(){solved=.001;drag=null;[523,659,784,1046].forEach((f,i)=>beep(f,i*.1));
 const s=Math.max(1,Math.floor(time));if(!best[level]||s<best[level]){best[level]=s;Orion.store.set('poly.best',best)}Orion.store.set('poly.level',level+1);Orion.send('score',{game:'poly',value:level+1})}
const next=()=>{level++;Orion.store.set('poly.level',level);load()};
c.onpointerdown=e=>{if(solved){if(solved>1)next();return}c.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY};try{ac=ac||new AudioContext()}catch(x){}};
c.onpointermove=e=>{if(!drag||solved)return;
 /* slower turning close to the answer, for fine aim */
 const k=(near()>.95?.35:1)*2.6/S;turn((e.clientX-drag.x)*k*.8,(e.clientY-drag.y)*k*.8);drag={x:e.clientX,y:e.clientY}};
c.onpointerup=c.onpointercancel=()=>{drag=null;if(!solved&&near()>.993)win()};
addEventListener('keydown',e=>{const s=near()>.95?.02:.08,m={ArrowLeft:[-s,0],ArrowRight:[s,0],ArrowUp:[0,-s],ArrowDown:[0,s]}[e.key];if(m&&!solved){turn(...m);if(near()>.997)win()}});
document.getElementById('exit').onclick=()=>Orion.send('exit');
document.getElementById('skip').onclick=next;
/* a hint turns the sphere part of the way home */
document.getElementById('hint').onclick=()=>{if(!solved){hint=.5;time+=15}};
function txt(t,x,y,s,col='#fff'){g.font='800 '+s+'px system-ui,sans-serif';g.textAlign='center';g.fillStyle=col;g.fillText(t,x,y)}
const stars=Array.from({length:60},(_,i)=>{const r=rng(i+5);return[r(),r()]});
function draw(dt){
 if(!solved){time+=dt;if(hint>0){hint-=dt;const k=1-Math.exp(-dt*1.6);M=M.map((r,i)=>r.map((v,j)=>v+((i===j?1:0)-v)*k*(near()<.9?1:0)));turn(0,0)}}
 else{solved+=dt;/* ease into the exact picture, upright */const k=1-Math.exp(-dt*5);M=M.map((r,i)=>r.map((v,j)=>v+((i===j?1:0)-v)*k))}
 const bg=g.createRadialGradient(W/2,H/2,0,W/2,H/2,Math.max(W,H)*.7);bg.addColorStop(0,solved?'#4a2c86':'#2d1f66');bg.addColorStop(1,'#0b0720');g.fillStyle=bg;g.fillRect(0,0,W,H);
 const now=performance.now()/1000;g.fillStyle='#fff';
 stars.forEach(([a,b],i)=>{g.globalAlpha=.2+.4*Math.abs(Math.sin(now+i));g.fillRect(a*W,b*H,2,2)});g.globalAlpha=1;
 g.strokeStyle='#ffffff14';g.lineWidth=2;g.beginPath();g.arc(W/2,H/2,S*1.22,0,7);g.stroke();
 const list=shards.map(s=>{const p=s.p.map(v=>M.map(r=>r[0]*v[0]+r[1]*v[1]+r[2]*v[2]));return{p,z:p[0][2]+p[1][2]+p[2][2],col:s.col}}).sort((a,b)=>a.z-b.z);
 for(const s of list){const[a,b,d]=s.p,u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[d[0]-a[0],d[1]-a[1],d[2]-a[2]];
  const nx=u[1]*v[2]-u[2]*v[1],ny=u[2]*v[0]-u[0]*v[2],nz=u[0]*v[1]-u[1]*v[0],f=Math.abs(nz)/(Math.hypot(nx,ny,nz)||1);
  const lit=solved?1:.62+.38*f+s.z*.04,col=`rgb(${s.col.map(q=>Math.min(255,q*lit)|0)})`;
  g.fillStyle=g.strokeStyle=col;g.lineWidth=1;g.beginPath();s.p.forEach((q,i)=>g[i?'lineTo':'moveTo'](W/2+q[0]*S,H/2+q[1]*S));g.closePath();g.fill();g.stroke()}
 txt('Level '+(level+1),W/2,76,24);txt(Math.floor(time)+' s'+(best[level]?'  ·  best '+best[level]+' s':''),W/2,98,14,'#b8a8ff');
 const bar=Math.min(220,W*.6),p=Math.max(0,(near()+1)/2)**5;
 g.fillStyle='#ffffff1c';g.fillRect(W/2-bar/2,H-54,bar,8);g.fillStyle=p>.9?'#7dff9a':'#8f7bff';g.fillRect(W/2-bar/2,H-54,bar*(solved?1:p),8);
 if(solved){txt(name+'!',W/2,H*.18,34,'#ffe27a');if(solved>1)txt('Tap for the next puzzle',W/2,H-70,17)}
 else txt(p>.9?'So close. Let go when it looks right':'Drag to spin until a picture appears',W/2,H-26,Math.min(15,W*.038),'#d8d0ff')}
let last=performance.now();
function loop(t){const dt=Math.min(.05,(t-last)/1000);last=t;draw(dt);requestAnimationFrame(loop)}
load();requestAnimationFrame(loop);
