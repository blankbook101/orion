'use strict';
/* Co-op over the same Wi-Fi or a hotspot. Orion carries the messages both ways;
   the host's universe, current system and warp drive are shared. */
const CO={on:false,host:false,me:null,players:[],peers:{},own:null,t:0};
const coopName=function(id){const p=CO.players.find(function(x){return x.id===id;});return p?p.name:'Wingmate';};
function coopSend(data,to){if(CO.on)Orion.send('net',{to:to||(CO.host?'all':'host'),data:data});}
const coopWorld=function(to){return {k:'w',u:G.universe,n:G.sysIdx,reach:G.reach,relics:G.relics};};
function coopSystem(){if(CO.on&&CO.host)coopSend(coopWorld());}
function coopEvent(id,seed){if(CO.on&&CO.host)coopSend({k:'ev',id:id,seed:seed});}
function peer(id){
 let p=CO.peers[id];if(p)return p;
 const hue=(Object.keys(CO.peers).length*95+40)%360,col=hsl(hue,85,65);
 const mesh=new T.Mesh(buildShipGeo('#eef2ff',col),new T.MeshPhongMaterial({vertexColors:true,shininess:70}));
 mesh.add(sprite(col,11,.8));scene.add(mesh);
 p=CO.peers[id]={mesh:mesh,col:col,to:new T.Vector3(),q:new T.Quaternion(),pos:new T.Vector3(),n:null,fire:false,cd:0,seen:0,event:false};
 return p;
}
function dropPeer(id){const p=CO.peers[id];if(!p)return;scene.remove(p.mesh);p.mesh.geometry.dispose();delete CO.peers[id];}
function coopHide(h){for(const id in CO.peers)CO.peers[id].mesh.visible=!h;}
function coopEnd(why){
 if(!CO.on)return;
 Object.keys(CO.peers).forEach(dropPeer);CO.on=false;$('coopChip').textContent='';
 /* a guest goes back to their own universe */
 if(!CO.host&&CO.own){Object.assign(G,CO.own);CO.own=null;sysCache={};endEventScene();enterSystem(G.sysIdx,false);placeAtStation();setMode('play');}
 toast(why||'Co-op ended');
}
function coopStart(d){
 CO.on=true;CO.host=!!d.host;CO.me=d.me;CO.players=Array.isArray(d.players)?d.players:[];
 if(G.mode==='title'){const s=loadSave();if(s){loadRun(s);}else newRun();setMode('play');}
 if(!CO.host){CO.own={universe:G.universe,sysIdx:G.sysIdx,reach:G.reach,relics:G.relics.slice()};toast('Joining the host’s universe…');coopSend({k:'hi'});}
 else coopSend(coopWorld());
}
function coopReceive(from,d){
 if(!CO.on||!d||typeof d!=='object')return;
 if(d.k==='hi'&&CO.host){coopSend(coopWorld(),from);return;}
 if(d.k==='w'&&!CO.host){
  const same=G.universe===d.u&&G.sysIdx===d.n;
  G.universe=d.u>>>0;G.reach=Math.max(2,d.reach|0);G.relics=(d.relics||[]).slice(0,3).map(Boolean);
  if(!same){sysCache={};if(G.mode==='event'){endEventScene();setMode('play');}enterSystem(Math.max(0,d.n|0),true);placeAtStation();}
  return;
 }
 if(d.k==='ev'&&!CO.host){const e=eventBy(d.id);if(e){G.pending={id:e.id,seed:d.seed>>>0};tunnel(e,d.seed>>>0);}return;}
 if(d.k==='say'){comms(coopName(d.id||from).toUpperCase(),peer(d.id||from).col,String(d.text).slice(0,60));return;}
 if(d.k!=='s'||!Array.isArray(d.p))return;
 const id=d.id||from;if(id===CO.me)return;
 /* the host passes each guest's position on to the others */
 if(CO.host&&!d.id)CO.players.forEach(function(o){if(o.id!==CO.me&&o.id!==from)coopSend(Object.assign({},d,{id:from}),o.id);});
 const p=peer(id);
 if(p.n!==d.n||!p.seen)p.pos.set(+d.p[0],+d.p[1],+d.p[2]);
 p.to.set(+d.p[0],+d.p[1],+d.p[2]);p.q.setFromEuler(new T.Euler(+d.r[0],+d.r[1],+d.r[2],'YXZ'));
 p.n=d.n;p.fire=!!d.f;p.event=!!d.e;p.seen=performance.now();
 if(d.boss!==null&&bossObj&&bossObj.active&&!bossObj.dead&&d.n===G.sysIdx&&d.boss<bossObj.hp)damageBoss(bossObj.hp-Math.max(0,+d.boss));
}
function updateCoop(dt){
 if(!CO.on)return;
 CO.t-=dt;
 if(CO.t<=0){CO.t=.15;const p=G.player,r=function(v){return Math.round(v*100)/100;};
  coopSend({k:'s',p:[r(p.pos.x),r(p.pos.y),r(p.pos.z)],r:[r(p.pitch),r(p.yaw),r(p.roll)],n:G.sysIdx,f:G.firing?1:0,e:G.mode==='event'?1:0,boss:bossObj&&bossObj.active?Math.ceil(bossObj.hp):null});}
 let near=0;
 for(const id in CO.peers){
  const p=CO.peers[id];
  p.pos.lerp(p.to,1-Math.exp(-dt*9));p.mesh.position.copy(p.pos);p.mesh.quaternion.slerp(p.q,1-Math.exp(-dt*9));
  const here=p.n===G.sysIdx&&!p.event&&G.mode!=='event'&&performance.now()-p.seen<4000;
  p.mesh.visible=here;if(here)near++;
  p.cd-=dt;
  if(here&&p.fire&&p.cd<=0&&G.mode==='play'){p.cd=.2;const f=new T.Vector3(0,0,-1).applyQuaternion(p.mesh.quaternion);fireBolt(p.pos.clone().addScaledVector(f,8),f,8,false,p.col,900);}
 }
 $('coopChip').textContent='CO-OP · '+CO.players.length+' pilots'+(near?' · '+near+' beside you':'');
}
Orion.on.start=coopStart;
Orion.on.net=function(d){coopReceive(d.from,d.data);};
Orion.on.left=function(d){if(!CO.on)return;if(!d.id||d.id===(CO.players[0]||{}).id&&!CO.host)coopEnd(d.why);else{dropPeer(d.id);CO.players=CO.players.filter(function(p){return p.id!==d.id;});toast(d.why||'A wingmate left');if(CO.players.length<2)coopEnd(d.why);}};
