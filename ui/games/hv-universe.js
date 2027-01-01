'use strict';
/* The charted universe: three story systems, then systems generated from the save's
   seed as you push the frontier outward. The same seed and number always give the
   same worlds, so co-op players see the same sky. */
const STARS=[
 {k:'M',n:'red dwarf',w:34,col:'#ff8a5c',r:240},{k:'K',n:'orange star',w:24,col:'#ffb870',r:290},
 {k:'G',n:'yellow star',w:20,col:'#ffe29a',r:330},{k:'F',n:'white star',w:12,col:'#fff6e0',r:370},
 {k:'A',n:'blue star',w:7,col:'#b8d4ff',r:420},{k:'O',n:'blue giant',w:2,col:'#8fb4ff',r:540},
 {k:'N',n:'neutron star',w:1,col:'#d8f4ff',r:110}];
/* hue range, saturation, and how often each kind of world turns up */
const KINDS={lush:{h:140,v:45,s:55,w:14},ocean:{h:210,v:25,s:65,w:16},ice:{h:195,v:25,s:45,w:18},scorched:{h:14,v:18,s:65,w:16},
 toxic:{h:285,v:45,s:55,w:10},ash:{h:235,v:40,s:18,w:14},gas:{h:30,v:330,s:55,w:20}};
const SHAPES={sphere:{n:'Spheroid',w:62,from:0},oblate:{n:'Oblate spheroid',w:14,from:0},lumpy:{n:'Irregular world',w:10,from:3},
 faceted:{n:'Crystal polyhedron',w:6,from:4},twin:{n:'Double planet',w:3,from:5},torus:{n:'Ring-shaped world',w:1,from:8}};
const TIERS=[{n:'Common',c:'#b8c0e8'},{n:'Uncommon',c:'#58ffb1'},{n:'Rare',c:'#7dc9ff'},{n:'Epic',c:'#d18cff'},{n:'Legendary',c:'#ffd98a'},{n:'Mythic',c:'#ff6a9a'}];
function weighted(r,list,w){let t=0;for(let i=0;i<list.length;i++)t+=w(list[i]);let x=r()*t;for(let i=0;i<list.length;i++){x-=w(list[i]);if(x<=0)return list[i];}return list[list.length-1];}
function hsl(h,s,l){h=((h%360)+360)%360/360;s/=100;l/=100;const a=s*Math.min(l,1-l);
 const f=function(n){const k=(n+h*12)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};return '#'+f(0)+f(8)+f(4);}
function planetLook(r,kind){
 const K=KINDS[kind],h=K.h+(r()-.5)*K.v*2,s=K.s+(r()-.5)*20,h2=h+(r()<.5?1:-1)*(25+r()*70);
 return {hue:Math.round(((h%360)+360)%360),cols:[hsl(h,s,24),hsl(h,s,42),hsl(h2,s+15,74),hsl(h+20,s*.5,34),hsl(h2,s*.7,66)],atmo:hsl(h2,90,72)};
}
function planetTier(p){
 const kinds=Object.keys(KINDS).reduce(function(n,k){return n+KINDS[k].w;},0),shapes=Object.keys(SHAPES).reduce(function(n,k){return n+SHAPES[k].w;},0);
 let chance=(KINDS[p.biome].w/kinds)*(SHAPES[p.shape||'sphere'].w/shapes);
 if(p.ring)chance*=.3;if(p.moon)chance*=.6;
 const tier=chance>.06?0:chance>.02?1:chance>.006?2:chance>.0015?3:chance>.0004?4:5;
 return {tier:tier,oneIn:Math.max(2,Math.round(1/chance))};
}
const PALS=[['#7df9ff','#58ffb1','#c9b8ff'],['#b06bff','#ff9ad5','#e0b3ff'],['#ffb347','#ff6a3d','#ffd98a'],['#58ffb1','#7df9ff','#c9ffe8'],['#ff6a9a','#ffd98a','#ffd9e8'],['#6aa8ff','#b8d4ff','#d9e8ff'],['#c8ff6a','#58e8b0','#eaffc0']];
function genSystem(universe,n){
 const seed=(universe^Math.imul(n+1,2654435761))>>>0,r=mulberry32(seed);
 const star=weighted(r,STARS,function(s){return s.w;}),pal=PALS[Math.floor(r()*PALS.length)];
 /* deeper systems hold more worlds and stranger shapes */
 const count=Math.min(6,2+Math.floor(r()*3)+Math.min(2,Math.floor((n-3)/6))),planets=[];
 for(let i=0;i<count;i++){
  const zone=i/Math.max(1,count-1);
  const allowed=zone<.3?['scorched','ash','toxic','lush']:zone<.7?['lush','ocean','toxic','ash','gas']:['ice','gas','ash','ocean'];
  const kind=weighted(r,allowed,function(k){return KINDS[k].w;});
  const shapes=Object.keys(SHAPES).filter(function(k){return SHAPES[k].from<=n&&(kind!=='gas'||k==='sphere'||k==='oblate');});
  const shape=weighted(r,shapes,function(k){return SHAPES[k].w;});
  const rad=kind==='gas'?620+r()*240:360+r()*260,a=i*2.39996+r()*.8,d=2400+i*900+r()*700,look=planetLook(r,kind);
  planets.push({name:genName(r),biome:kind,shape:shape,r:rad,pos:[Math.cos(a)*d,(r()-.5)*1500,Math.sin(a)*d],
   ring:shape!=='torus'&&shape!=='twin'&&r()<(kind==='gas'?.5:.14),moon:r()<.3,cols:look.cols,atmo:look.atmo,hue:look.hue,
   lore:'Charted for the first time. '+BIOMES[kind].desc});
 }
 return {name:genName(r)+' System',g1:pal[0],g2:pal[1],g3:pal[2],nebA:hsl(r()*360,55,14),nebB:hsl(r()*360,55,17),sunCol:star.col,sunR:star.r,star:star.n,
  foe:'#ff5c8a',pirates:Math.min(7,3+Math.floor(r()*3)+Math.floor(n/10)),generated:true,seed:seed,planets:planets,
  station:{near:0,off:[900,240,600],name:genName(r)+' Relay'},boss:null};
}
let sysCache={};
function systemAt(n){
 if(n<SYSTEMS.length){const S=SYSTEMS[n];S.star=S.star||['yellow star','white star','orange star'][n];return S;}
 const key=G.universe+':'+n;return sysCache[key]||(sysCache[key]=genSystem(G.universe,n));
}
/* the mesh for a world of a given shape */
function planetGeo(shape,r,seed,seg){
 if(shape==='torus')return new T.TorusGeometry(r*.72,r*.3,Math.max(16,seg/2),seg*2);
 if(shape==='faceted'){const g=new T.IcosahedronGeometry(r,1);g.computeVertexNormals();return g;}
 const g=new T.SphereGeometry(shape==='twin'?r*.72:r,seg,Math.round(seg*.7));
 if(shape==='oblate'){g.scale(1.06,.8,1.06);g.computeVertexNormals();}
 if(shape==='lumpy'){const N=makeNoise(seed),p=g.attributes.position,v=new T.Vector3();
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const u=v.clone().normalize();v.multiplyScalar(.72+N.fbm(u.x*2.1+u.z*1.3+5,u.y*2.1-u.z*1.7+5,3)*.55);p.setXYZ(i,v.x,v.y,v.z);}
  g.computeVertexNormals();}
 return g;
}
