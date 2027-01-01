'use strict';
/* Carrom for two to four seats: bots, or friends through Orion's invites.
   The host's board is the true one: it replays every shot and sends the result. */
const $=id=>document.getElementById(id);
const B=720,CR=16,SR=21,PR=31,WALL=36,LINE=112,LO=148,HI=B-148;
const POCKETS=[[WALL+PR-3,WALL+PR-3],[B-WALL-PR+3,WALL+PR-3],[WALL+PR-3,B-WALL-PR+3],[B-WALL-PR+3,B-WALL-PR+3]];
/* seat 0 bottom, 1 left, 2 top, 3 right: play goes round, partners sit opposite */
const STEP=1/240,MAXV=2100,DRAG=1.25,ROLL=45;   /* px/s; drag per second; friction px/s² */
const cv=$('board'),g=cv.getContext('2d');
let S=null,seats=[],me=0,online=false,host=true,skill=1,moving=null,aim=null,slideX=.5,queue=[],botT=0,boardArt=null,dpr=1,side=600;

/* ---------- state ---------- */
function rack(){const coins=[{t:'q',x:B/2,y:B/2}];
 for(let i=0;i<6;i++){const a=i*Math.PI/3;coins.push({t:i%2?'b':'w',x:B/2+Math.cos(a)*CR*2.04,y:B/2+Math.sin(a)*CR*2.04})}
 for(let i=0;i<12;i++){const a=i*Math.PI/6,r=CR*(i%2?3.55:4.1);coins.push({t:i%2?'b':'w',x:B/2+Math.cos(a)*r,y:B/2+Math.sin(a)*r})}
 return coins.map((c,id)=>({id,...c,vx:0,vy:0,in:false}))}
const fresh=()=>({coins:rack(),turn:0,cover:-1,queen:-1,won:-1,points:0,n:0,msg:''});
const teamOf=seat=>seats[seat].team;
const colour=team=>team?'b':'w';
const left=(s,t)=>s.coins.filter(c=>c.t===colour(t)&&!c.in).length;
/* where seat n's striker sits for a slide value 0..1 measured from that player's own left */
function strikerAt(pos,seat){const u=LO+(HI-LO)*pos;const i=seats[seat].side;return[[u,B-LINE],[LINE,u],[B-u,LINE],[B-LINE,B-u]][i]}
const rot=(x,y,q)=>{for(let i=0;i<((q%4)+4)%4;i++)[x,y]=[B-y,x];return[x,y]};   /* quarter turns clockwise */

/* ---------- physics ---------- */
function freeSpot(coins,x,y,r){for(let k=0;k<200;k++){const a=k*2.4,d=k*2,px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;if(coins.every(c=>c.in||Math.hypot(c.x-px,c.y-py)>r+CR+1))return[px,py]}return[x,y]}
function startShot(state,shot){const s=structuredClone(state),[x,y]=strikerAt(shot.pos,s.turn);
 /* a striker placed on a coin slides to the nearest clear point of the line */
 let p=[x,y];const horizontal=seats[s.turn].side%2===0;
 for(let k=0;k<120;k++){const d=(k%2?1:-1)*Math.ceil(k/2)*4,q=horizontal?[Math.min(HI,Math.max(LO,x+d)),y]:[x,Math.min(HI,Math.max(LO,y+d))];
  if(s.coins.every(c=>c.in||Math.hypot(c.x-q[0],c.y-q[1])>SR+CR)){p=q;break}}
 const v=Math.max(0,Math.min(1,shot.power))*MAXV;
 return{s,striker:{x:p[0],y:p[1],vx:Math.cos(shot.angle)*v,vy:Math.sin(shot.angle)*v,in:false},potted:[],foul:false,t:0}}
function hit(a,b,ra,rb,ma,mb,snd){const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),min=ra+rb;if(d>=min||!d)return;
 const nx=dx/d,ny=dy/d,over=min-d,ia=1/ma,ib=1/mb;
 a.x-=nx*over*ia/(ia+ib);a.y-=ny*over*ia/(ia+ib);b.x+=nx*over*ib/(ia+ib);b.y+=ny*over*ib/(ia+ib);
 const vn=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;if(vn>=0)return;
 const j=-(1+.9)*vn/(ia+ib);a.vx-=j*ia*nx;a.vy-=j*ia*ny;b.vx+=j*ib*nx;b.vy+=j*ib*ny;if(snd&&-vn>60)click(-vn)}
/* one fixed step, the same speed on a 60 Hz and a 120 Hz screen; false when everything rests */
function step(m,snd){const bodies=m.s.coins.filter(c=>!c.in);const k=m.striker;if(!k.in)bodies.push(k);let busy=false;
 for(const b of bodies){const v=Math.hypot(b.vx,b.vy);if(!v)continue;const nv=Math.max(0,v*(1-DRAG*STEP)-ROLL*STEP);
  b.vx*=nv/v;b.vy*=nv/v;b.x+=b.vx*STEP;b.y+=b.vy*STEP;const r=b===k?SR:CR;
  for(const[ax,av]of[['x','vx'],['y','vy']]){if(b[ax]<WALL+r){b[ax]=WALL+r;b[av]=Math.abs(b[av])*.72;if(snd&&nv>150)click(nv*.6)}else if(b[ax]>B-WALL-r){b[ax]=B-WALL-r;b[av]=-Math.abs(b[av])*.72;if(snd&&nv>150)click(nv*.6)}}
  if(nv)busy=true}
 for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){const a=bodies[i],b=bodies[j];hit(a,b,a===k?SR:CR,b===k?SR:CR,a===k?2.6:1,b===k?2.6:1,snd)}
 for(const b of bodies)for(const[px,py]of POCKETS){if(Math.hypot(b.x-px,b.y-py)<PR-6){b.in=true;b.vx=b.vy=0;if(b===k)m.foul=true;else m.potted.push(b.id);if(snd)plop();break}}
 m.t+=STEP;return busy&&m.t<14}
/* rules, applied once the board is still */
function judge(m){const s=m.s,seat=s.turn,team=teamOf(seat),mine=colour(team);
 const potted=m.potted.map(i=>s.coins[i]),own=potted.filter(c=>c.t===mine).length,queen=potted.some(c=>c.t==='q');
 const back=c=>{c.in=false;[c.x,c.y]=freeSpot(s.coins.filter(o=>o!==c),B/2,B/2,CR);c.vx=c.vy=0};
 let again=own>0,msg='';
 if(m.foul){again=false;msg='Foul: the striker went in';
  if(queen)back(s.coins[0]);potted.filter(c=>c.t===mine).forEach(back);
  const paid=s.coins.find(c=>c.t===mine&&c.in);if(paid){back(paid);msg+=', one coin comes back'}
  if(s.cover===seat){back(s.coins[0]);s.cover=-1}}
 else if(s.cover===seat||(queen&&s.queen<0)){
  if(own>0){s.queen=team;s.cover=-1;msg='Queen covered'}
  else if(queen&&s.cover<0){s.cover=seat;again=true;msg='Queen pocketed: cover her with your next shot'}
  else{back(s.coins[0]);s.cover=-1;msg='Queen not covered, she returns'}}
 /* nobody may finish while the queen is still unclaimed */
 for(const t of[0,1])if(!left(s,t)&&s.queen<0&&s.cover<0){const c=s.coins.find(c=>c.t===colour(t)&&c.in);back(c);msg='The queen must be covered first';if(t===team)again=false}
 for(const t of[0,1])if(!left(s,t)&&s.queen>=0&&s.won<0){s.won=t;s.points=left(s,1-t)+(s.queen===t?3:0)}
 if(!again){s.turn=nextSeat(seat);if(s.cover===seat){back(s.coins[0]);s.cover=-1}}
 s.msg=msg;s.n++;return s}
const nextSeat=i=>(i+1)%seats.length;

/* ---------- bot ---------- */
function botShot(){const s=S,seat=s.turn,team=teamOf(seat),mine=colour(team);let best=null;
 const targets=s.coins.filter(c=>!c.in&&(c.t===mine||(c.t==='q'&&s.queen<0)));
 /* try real shots in the engine and keep the best outcome */
 const tries=[];for(const c of targets)for(const[px,py]of POCKETS){const dx=px-c.x,dy=py-c.y,d=Math.hypot(dx,dy),gx=c.x-dx/d*(SR+CR-1),gy=c.y-dy/d*(SR+CR-1);
  for(const pos of[.5,.2,.8,.05,.95]){const[x,y]=strikerAt(pos,seat),ax=gx-x,ay=gy-y,a=Math.hypot(ax,ay),cut=(ax*dx+ay*dy)/(a*d);
   if(cut>.35)tries.push({pos,angle:Math.atan2(ay,ax),power:Math.min(1,.28+(a+d)/1500/Math.max(.5,cut)),rank:cut*2-(a+d)/900})}}
 tries.sort((a,b)=>b.rank-a.rank);
 for(const t of tries.slice(0,[8,18,36][skill])){const m=startShot(s,t);while(step(m,false));
  const got=m.potted.map(i=>m.s.coins[i]),score=got.filter(c=>c.t===mine).length*3+(got.some(c=>c.t==='q')?2:0)-got.filter(c=>c.t!==mine&&c.t!=='q').length*2-(m.foul?5:0)+t.rank*.2;
  if(!best||score>best.score)best={...t,score}}
 if(!best){const[x,y]=strikerAt(.5,seat);best={pos:.5,angle:Math.atan2(B/2-y,B/2-x),power:.7}}
 const miss=[.075,.03,.008][skill];return{pos:best.pos,angle:best.angle+(Math.random()-.5)*2*miss,power:Math.min(1,best.power*(1+(Math.random()-.5)*miss*4))}}

/* ---------- turns ---------- */
const myTurn=()=>S&&S.won<0&&!moving&&!queue.length&&S.turn===me;
/* host: accept a shot from whoever's turn it is, tell everyone, then play it */
function hostShot(shot){if(moving||S.won>=0)return;const clean={pos:+shot.pos,angle:+shot.angle,power:+shot.power};
 if(!Object.values(clean).every(Number.isFinite))return;
 const m=startShot(S,clean);const sim=structuredClone(m);while(step(sim,false));const after=judge(sim);
 if(online)Orion.send('net',{to:'all',data:{k:'shot',shot:clean,before:S.n,after}});
 play(m,after)}
function play(m,after){moving={m,after,acc:0};status('');aim=null}
function shoot(shot){if(!myTurn())return;if(host)hostShot(shot);else{Orion.send('net',{to:'host',data:{k:'shoot',shot}});status('Sending your shot…')}}
function settle(){S=moving.after;moving=null;hud();
 if(queue.length)return nextQueued();
 if(S.won>=0)return finish();
 botT=seats[S.turn].bot&&host?.7:0}
function nextQueued(){const d=queue.shift(),m=startShot(S,d.shot);play(m,d.after)}
function finish(){const mine=teamOf(me);$('winTitle').textContent=S.won===mine?'You win':'You lose';
 $('winSub').textContent=`${teamLabel(S.won)} scored ${S.points} point${S.points===1?'':'s'}.`;$('over').hidden=false;$('again').hidden=online;tone(S.won===mine?[523,659,784,1046]:[400,300,220])}

/* ---------- screen ---------- */
const teamLabel=t=>seats.filter(p=>p.team===t).map(p=>p.name).join(' + ');
function status(t){$('status').textContent=t||(!S?'Carrom':S.won>=0?'':S.turn===me?'Your turn: slide, then pull back':`${seats[S.turn].name}’s turn`)+(S&&S.msg&&!t?` · ${S.msg}`:'')}
function hud(){for(const t of[0,1]){const el=$('t'+t);el.querySelector('b').textContent=teamLabel(t);el.querySelector('small').textContent=`${left(S,t)} left${S.queen===t?' · ♛ queen':''}`;el.classList.toggle('on',S.won<0&&teamOf(S.turn)===t)}
 $('slide').disabled=S.turn!==me||S.won>=0;status('')}
function begin(list,mine,isOnline,isHost){seats=list;me=mine;online=isOnline;host=isHost;S=fresh();moving=null;queue=[];aim=null;botT=0;slideX=.5;$('slide').value=500;
 $('menu').hidden=true;$('over').hidden=true;hud()}
const BOT_NAMES=['Bot Asha','Bot Kiran','Bot Meera'];
function offline(n){const list=n===2?[{name:'You',team:0,side:0},{name:'Bot',team:1,side:2,bot:true}]
  :[{name:'You',team:0,side:0},{name:BOT_NAMES[0],team:1,side:1,bot:true},{name:BOT_NAMES[1],team:0,side:2,bot:true},{name:BOT_NAMES[2],team:1,side:3,bot:true}];
 begin(list,0,false,true)}

/* wood is drawn once, then copied every frame */
function paintBoard(){const c=document.createElement('canvas');c.width=c.height=Math.round(side*dpr);const x=c.getContext('2d');x.scale(c.width/B,c.width/B);
 const round=(a,b,w,h,r)=>{x.beginPath();x.moveTo(a+r,b);x.arcTo(a+w,b,a+w,b+h,r);x.arcTo(a+w,b+h,a,b+h,r);x.arcTo(a,b+h,a,b,r);x.arcTo(a,b,a+w,b,r);x.closePath()};
 let gr=x.createLinearGradient(0,0,B,B);gr.addColorStop(0,'#7b4a22');gr.addColorStop(.5,'#3f2410');gr.addColorStop(1,'#6b3f1d');round(0,0,B,B,30);x.fillStyle=gr;x.fill();
 round(5,5,B-10,B-10,26);x.strokeStyle='#d9a94f';x.lineWidth=2;x.stroke();
 gr=x.createRadialGradient(B/2,B/2,60,B/2,B/2,B*.72);gr.addColorStop(0,'#f8e2b4');gr.addColorStop(1,'#dcb474');x.fillStyle=gr;x.fillRect(WALL,WALL,B-2*WALL,B-2*WALL);
 let seed=7;const r=()=>(seed=(seed*16807)%2147483647)/2147483647;
 x.save();x.beginPath();x.rect(WALL,WALL,B-2*WALL,B-2*WALL);x.clip();
 for(let i=0;i<140;i++){const y=r()*B;x.beginPath();x.moveTo(0,y);x.bezierCurveTo(B*.3,y+r()*14-7,B*.7,y+r()*14-7,B,y+r()*10-5);x.strokeStyle=`rgba(120,70,25,${.03+r()*.07})`;x.lineWidth=.6+r()*2;x.stroke()}
 x.restore();
 x.strokeStyle='#2a1709';x.lineWidth=3;x.strokeRect(WALL,WALL,B-2*WALL,B-2*WALL);
 for(let q=0;q<4;q++){x.save();x.translate(B/2,B/2);x.rotate(q*Math.PI/2);x.translate(-B/2,-B/2);
  x.strokeStyle='#4a2a12';x.lineWidth=2.5;x.beginPath();x.moveTo(LO,B-LINE+17);x.lineTo(HI,B-LINE+17);x.stroke();x.lineWidth=1.2;x.beginPath();x.moveTo(LO,B-LINE-17);x.lineTo(HI,B-LINE-17);x.stroke();
  for(const u of[LO,HI]){x.beginPath();x.arc(u,B-LINE,17,0,7);x.fillStyle='#b83a2a';x.fill();x.strokeStyle='#f3d08a';x.lineWidth=1.5;x.stroke()}
  x.strokeStyle='#4a2a12';x.lineWidth=1.6;x.beginPath();x.moveTo(B-92,B-92);x.lineTo(B-205,B-205);x.stroke();x.beginPath();x.arc(B-214,B-214,24,-.3,Math.PI/2+.3);x.stroke();x.restore()}
 x.lineWidth=2.5;x.strokeStyle='#4a2a12';x.beginPath();x.arc(B/2,B/2,96,0,7);x.stroke();x.lineWidth=1;x.beginPath();x.arc(B/2,B/2,88,0,7);x.stroke();
 for(let i=0;i<8;i++){const a=i*Math.PI/4;x.beginPath();x.moveTo(B/2+Math.cos(a)*80,B/2+Math.sin(a)*80);x.lineTo(B/2+Math.cos(a+.39)*30,B/2+Math.sin(a+.39)*30);x.lineTo(B/2,B/2);x.lineTo(B/2+Math.cos(a-.39)*30,B/2+Math.sin(a-.39)*30);x.closePath();x.fillStyle=i%2?'#2b4d48':'#b83a2a';x.fill()}
 for(const[px,py]of POCKETS){x.beginPath();x.arc(px,py,PR+5,0,7);x.fillStyle='#d9a94f';x.fill();x.beginPath();x.arc(px,py,PR+1,0,7);x.fillStyle='#3a220e';x.fill();
  gr=x.createRadialGradient(px,py,3,px,py,PR);gr.addColorStop(0,'#000');gr.addColorStop(1,'#1c0f06');x.beginPath();x.arc(px,py,PR-2,0,7);x.fillStyle=gr;x.fill();
  x.strokeStyle='#ffffff14';x.lineWidth=1;for(let i=-20;i<=20;i+=10){x.beginPath();x.moveTo(px+i,py-20);x.lineTo(px-i,py+20);x.stroke()}}
 return c}
const LOOK={w:['#fff7e0','#efd9a6','#a8854c'],b:['#5a5a60','#26262b','#050507'],q:['#ff8a75','#cf2f24','#6e0d08'],s:['#ffffff','#bfe3ea','#3f7f8c']};
const sprites={};
function sprite(t,r){const k=t+r+side*dpr;if(sprites[k])return sprites[k];const c=document.createElement('canvas'),px=Math.ceil((r*2+10)*side*dpr/B);c.width=c.height=px;const x=c.getContext('2d');x.scale(px/(r*2+10),px/(r*2+10));x.translate(r+5,r+5);
 const[a,b,d]=LOOK[t];x.beginPath();x.arc(2,3,r,0,7);x.fillStyle='#0006';x.fill();
 const gr=x.createRadialGradient(-r*.35,-r*.4,r*.1,0,0,r);gr.addColorStop(0,a);gr.addColorStop(.55,b);gr.addColorStop(1,d);x.beginPath();x.arc(0,0,r,0,7);x.fillStyle=gr;x.fill();
 x.strokeStyle=d;x.lineWidth=1.5;x.stroke();for(const k2 of[.72,.45]){x.beginPath();x.arc(0,0,r*k2,0,7);x.strokeStyle=t==='s'?'#2a6b78':t==='b'?'#77777f':t==='q'?'#ffd0a0':'#9c7a44';x.lineWidth=1.1;x.stroke()}
 if(t==='s'){x.fillStyle='#d9a94f';for(let i=0;i<6;i++){const n=i*Math.PI/3;x.beginPath();x.arc(Math.cos(n)*r*.6,Math.sin(n)*r*.6,2,0,7);x.fill()}}
 return sprites[k]=c}
const put=(t,r,x,y)=>g.drawImage(sprite(t,r),x-r-5,y-r-5,r*2+10,r*2+10);
function resize(){const box=cv.parentElement.getBoundingClientRect();side=Math.max(200,Math.floor(Math.min(box.width,box.height,860)));dpr=Math.min(devicePixelRatio||1,2);
 cv.style.width=cv.style.height=side+'px';cv.width=cv.height=Math.round(side*dpr);boardArt=paintBoard();for(const k in sprites)delete sprites[k]}
new ResizeObserver(resize).observe(cv.parentElement);
/* the board is turned so your own side is always at the bottom */
const view=()=>S?seats[me].side:0;
function draw(){if(!boardArt)return;g.setTransform(cv.width/B,0,0,cv.width/B,0,0);g.clearRect(0,0,B,B);g.drawImage(boardArt,0,0,B,B);if(!S)return;
 const q=(4-view())%4;g.translate(B/2,B/2);g.rotate(q*Math.PI/2);g.translate(-B/2,-B/2);
 const s=moving?moving.m.s:S;
 for(const c of s.coins)if(!c.in)put(c.t,CR,c.x,c.y);
 if(moving){if(!moving.m.striker.in)put('s',SR,moving.m.striker.x,moving.m.striker.y)}
 else if(S.won<0){const shot={pos:myTurn()?slideX:.5,angle:0,power:0},k=startShot(S,shot).striker;put('s',SR,k.x,k.y);
  if(!aim){g.beginPath();g.arc(k.x,k.y,SR+7+Math.sin(performance.now()/220)*3,0,7);g.strokeStyle=myTurn()?'#fff8':'#0004';g.lineWidth=2.5;g.stroke()}
  if(aim&&aim.power>.03)guide(k,aim)}}
/* where the striker will first touch, and which way that coin will leave */
function guide(k,a){const dx=Math.cos(a.angle),dy=Math.sin(a.angle);let dist=1e9,coin=null;
 for(const c of S.coins){if(c.in)continue;const rx=c.x-k.x,ry=c.y-k.y,along=rx*dx+ry*dy,off=rx*rx+ry*ry-along*along,R=SR+CR;if(along>0&&off<R*R){const d=along-Math.sqrt(R*R-off);if(d<dist){dist=d;coin=c}}}
 for(const[p,v]of[[k.x,dx],[k.y,dy]])if(v){const d=((v>0?B-WALL-SR:WALL+SR)-p)/v;if(d<dist){dist=d;coin=null}}
 const ex=k.x+dx*dist,ey=k.y+dy*dist,hue=120-a.power*120;
 g.strokeStyle='#fffc';g.lineWidth=2.5;g.setLineDash([4,9]);g.beginPath();g.moveTo(k.x,k.y);g.lineTo(ex,ey);g.stroke();g.setLineDash([]);
 g.beginPath();g.arc(ex,ey,SR,0,7);g.lineWidth=1.5;g.stroke();
 if(coin){const nx=coin.x-ex,ny=coin.y-ey,l=Math.hypot(nx,ny)||1;g.strokeStyle='#2b4d48';g.lineWidth=3;g.beginPath();g.moveTo(coin.x,coin.y);g.lineTo(coin.x+nx/l*70,coin.y+ny/l*70);g.stroke()}
 /* the elastic behind the striker grows with power */
 g.strokeStyle=`hsl(${hue} 90% 45%)`;g.lineCap='round';g.lineWidth=7;g.beginPath();g.moveTo(k.x,k.y);g.lineTo(k.x-dx*(20+a.power*110),k.y-dy*(20+a.power*110));g.stroke();
 g.lineWidth=6;g.beginPath();g.arc(k.x,k.y,SR+9,-Math.PI/2,-Math.PI/2+a.power*Math.PI*2);g.stroke();g.lineCap='butt';
 g.save();g.translate(k.x,k.y);g.rotate(-((4-view())%4)*Math.PI/2);g.font='800 20px system-ui';g.textAlign='center';g.fillStyle='#2a1709';g.fillText(Math.round(a.power*100)+'%',0,-SR-18);g.restore()}

/* ---------- input: pull back from anywhere on the board ---------- */
$('slide').oninput=e=>slideX=e.target.value/1000;
function pull(e){const dx=e.clientX-aim.x,dy=e.clientY-aim.y,len=Math.hypot(dx,dy);
 /* full power at 38% of the board, whatever the screen size */
 aim.power=Math.max(0,Math.min(1,(len-10)/(side*.38)));
 aim.angle=Math.atan2(-dy,-dx)+view()*Math.PI/2}
cv.addEventListener('pointerdown',e=>{if(!myTurn())return;wake();cv.setPointerCapture(e.pointerId);aim={id:e.pointerId,x:e.clientX,y:e.clientY,power:0,angle:0}});
cv.addEventListener('pointermove',e=>{if(aim&&e.pointerId===aim.id)pull(e)});
cv.addEventListener('pointerup',e=>{if(!aim||e.pointerId!==aim.id)return;pull(e);const a=aim;aim=null;
 if(a.power>.03)shoot({pos:slideX,angle:a.angle,power:Math.pow(a.power,1.25)*.96+.04})});
cv.addEventListener('pointercancel',()=>aim=null);
addEventListener('keydown',e=>{if(e.key==='Escape')aim=null;if(!myTurn())return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){slideX=Math.max(0,Math.min(1,slideX+(e.key==='ArrowLeft'?-.03:.03)));$('slide').value=slideX*1000}});

/* ---------- sound ---------- */
let ac,lastClick=0;
function wake(){try{ac=ac||new AudioContext();ac.resume()}catch(e){}}
function beep(f,d,type,vol,when=0){if(!ac)return;const t=ac.currentTime+when,o=ac.createOscillator(),a=ac.createGain();o.type=type;o.frequency.setValueAtTime(f,t);a.gain.setValueAtTime(vol,t);a.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(a).connect(ac.destination);o.start(t);o.stop(t+d)}
const click=v=>{const t=performance.now();if(t-lastClick<35)return;lastClick=t;beep(900+Math.random()*300,.05,'triangle',Math.min(.18,v/6000))};
const plop=()=>{beep(220,.18,'sine',.2);beep(130,.25,'sine',.15,.05)};
const tone=a=>a.forEach((f,i)=>beep(f,.3,'sine',.12,i*.13));

/* ---------- loop ---------- */
let last=performance.now();
function loop(t){const dt=Math.min(.05,(t-last)/1000);last=t;
 if(moving){moving.acc+=dt;let busy=true;while(busy&&moving.acc>=STEP){busy=step(moving.m,true);moving.acc-=STEP}if(!busy)settle()}
 else if(botT>0&&$('over').hidden){botT-=dt;if(botT<=0){slideX=.5;hostShot(botShot())}}
 draw();requestAnimationFrame(loop)}

/* ---------- menu and Orion ---------- */
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{wake();offline(+b.dataset.mode)});
document.querySelectorAll('#skill button').forEach(b=>b.onclick=()=>{skill=+b.dataset.s;document.querySelectorAll('#skill button').forEach(o=>o.classList.toggle('on',o===b))});
$('again').onclick=()=>offline(seats.length);
$('exit').onclick=$('leave').onclick=$('back').onclick=()=>Orion.send('exit');
$('online').onclick=()=>Orion.send('friends',{game:'carrom'});
/* Orion starts a game with friends: seats in turn order, mine marked */
Orion.on.start=m=>begin(m.seats,m.me,true,m.host);
Orion.on.left=m=>{if(!online)return;S=null;moving=null;queue=[];aim=null;botT=0;
 $('winTitle').textContent='Game over';$('winSub').textContent=String(m.why||'A player left').slice(0,80);$('again').hidden=true;$('over').hidden=false};
Orion.on.net=m=>{const d=m.data;if(!d||!S)return;
 if(host){const seat=seats.findIndex(p=>p.id===m.from);if(d.k==='shoot'&&seat===S.turn&&!moving)hostShot(d.shot)}
 else if(d.k==='shot'){queue.push(d);if(!moving)nextQueued()}};
requestAnimationFrame(loop);
Orion.send('ready',{game:'carrom'});
