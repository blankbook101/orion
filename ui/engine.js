/* ===== STARWEFT animation engine: your code, UI stripped ===== */
const SS=(()=>{'use strict';
const $=id=>document.getElementById(id);
let ON=true,FREE=false;
const clamp = (v,a,b)=>Math.min(b,Math.max(a,v));
const lerp = (a,b,t)=>a+(b-a)*t;
const wrap01 = u=>((u%1)+1)%1;
const TAU = Math.PI*2;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;

function mulberry32(seed){let a=seed>>>0;return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

const PALETTES = {
  nebula:[188,262,316,210],
  solar:[12,38,52,330],
  aurora:[152,176,204,268],
  ultra:[258,286,322,228],
  prism:[0,55,120,180,240,300],
  orange:[16,26,38,8],
  gold:[40,46,52,34]
};

const CFG={speed:1.15,fov:80,count:16,spread:46,turb:.45,twist:2,flow:1.2,density:.8,glow:1.2,haze:40,hue:0,vol:0,palette:'orange',quality:(matchMedia('(pointer: coarse)').matches||innerWidth<860)?'medium':'high',streaks:true,guide:false,nebula:true,seed:1337};
const SIM={u:0,dist:0,speed:1,eff:0,paused:false,sector:-1,fps:0};
let H=null;
function lerpHue(a,b,f){const d=((b-a+540)%360)-180;return a+d*f;}
function hueAt(t){const s=PALETTES[CFG.palette];t=wrap01(t);const n=s.length,f=t*n,i=Math.floor(f)%n,j=(i+1)%n;return lerpHue(s[i],s[j],f-Math.floor(f))+CFG.hue;}
const hslCss=(h,s,l,a=1)=>`hsla(${((h%360)+360)%360},${s}%,${l}%,${a})`;


const FMT={speed:String},toast=()=>{},dismissIntro=()=>{},hideVeil=()=>{},velBump=()=>{},hudTick=()=>{},saveCanvasPNG=()=>{},syncUI=()=>{},AudioMod={update(){}};
const applyAll=()=>{if(H)Object.keys(H.apply).forEach(k=>{if(k in CFG)H.apply[k](CFG[k]);});};
/* velocity sliders do not exist here */
const _q=document.getElementById.bind(document);
function init3D(){
  const T=window.THREE;
  const canvas=$('scene');
  let renderer;
  try{
    renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  }catch(e){return;}
  if(!renderer.getContext())return;

  const STAR_MAX=9000,DUST_MAX=2400,S=560,STREAK_MAX=360;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(CFG.fov,innerWidth/innerHeight,.1,15000);
  scene.fog=new T.FogExp2(0x05040f,.0016);
  scene.background=new T.Color(0x05040f);

  /* ---- color registries: everything recolors live ---- */
  const colorables=[]; // {attr,t,s,l,count}
  const spriteColors=[]; // {mat,t,s,l}
  const tmpColor=new T.Color();
  function registerColors(attr,count,rng,satFn,lightFn,tFn){
    const t=new Float32Array(count),s=new Float32Array(count),l=new Float32Array(count);
    for(let i=0;i<count;i++){t[i]=tFn(i,rng);s[i]=satFn(i,rng);l[i]=lightFn(i,rng);}
    const entry={attr,t,s,l,count};colorables.push(entry);return entry;
  }
  function paintEntry(e){
    const a=e.attr.array;
    for(let i=0;i<e.count;i++){
      tmpColor.setHSL(wrap01((hueAt(e.t[i]))/360),e.s[i],e.l[i]);
      a[i*3]=tmpColor.r;a[i*3+1]=tmpColor.g;a[i*3+2]=tmpColor.b;
    }
    e.attr.needsUpdate=true;
  }

  /* ---- textures ---- */
  function dotTexture(){
    const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
    const gr=g.createRadialGradient(32,32,0,32,32,32);
    gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.25,'rgba(255,255,255,.9)');
    gr.addColorStop(.55,'rgba(255,255,255,.28)');gr.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=gr;g.fillRect(0,0,64,64);
    return new T.CanvasTexture(c);
  }
  function nebulaTexture(seed){
    const r=mulberry32(seed),c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
    g.globalCompositeOperation='lighter';
    for(let i=0;i<7;i++){
      const x=64+r()*128,y=64+r()*128,rad=40+r()*90;
      const gr=g.createRadialGradient(x,y,0,x,y,rad);
      gr.addColorStop(0,'rgba(255,255,255,'+(0.10+r()*0.12)+')');gr.addColorStop(1,'rgba(255,255,255,0)');
      g.fillStyle=gr;g.beginPath();g.arc(x,y,rad,0,TAU);g.fill();
    }
    g.globalCompositeOperation='destination-in';
    const mask=g.createRadialGradient(128,128,20,128,128,128);
    mask.addColorStop(0,'rgba(0,0,0,1)');mask.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=mask;g.fillRect(0,0,256,256);
    return new T.CanvasTexture(c);
  }
  const texDot=dotTexture(),texNeb=[nebulaTexture(11),nebulaTexture(77)];

  /* ---- point shaders ---- */
  const timeMats=[],pxMats=[];
  function pointsMaterial({attenuate=0,fog=false,bright=1.2,twSpeed=1}){
    const m=new T.ShaderMaterial({
      uniforms:{uTime:{value:0},uPx:{value:1},uMap:{value:texDot},uFog:{value:0},uAtt:{value:attenuate},uBright:{value:bright},uTw:{value:twSpeed}},
      vertexShader:`
        attribute float aSize; attribute float aPhase; attribute vec3 aColor;
        uniform float uTime,uPx,uAtt,uTw;
        varying vec3 vC; varying float vTw; varying float vFade;
        uniform float uFog;
        void main(){
          vec4 mv=modelViewMatrix*vec4(position,1.);
          float dist=length(mv.xyz);
          float tw=.72+.28*sin(uTime*uTw*(.6+aPhase*.35)+aPhase*17.);
          vTw=tw; vC=aColor;
          vFade=uFog>0.?exp(-dist*uFog*1.5):1.;
          float size=aSize*uPx*(0.8+0.4*tw);
          if(uAtt>0.) size=clamp(aSize*uPx*uAtt/max(dist,1.),1.,7.*uPx);
          gl_PointSize=size;
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:`
        uniform sampler2D uMap; uniform float uBright;
        varying vec3 vC; varying float vTw; varying float vFade;
        void main(){
          float a=texture2D(uMap,gl_PointCoord).a;
          gl_FragColor=vec4(vC*vTw*uBright*vFade,a);
        }`,
      transparent:true,depthWrite:false,blending:T.AdditiveBlending
    });
    timeMats.push(m);pxMats.push(m);return m;
  }

  /* ---- starfield ---- */
  const starGeo=new T.BufferGeometry();
  {
    const r=mulberry32(42);
    const pos=new Float32Array(STAR_MAX*3),size=new Float32Array(STAR_MAX),ph=new Float32Array(STAR_MAX),col=new Float32Array(STAR_MAX*3);
    for(let i=0;i<STAR_MAX;i++){
      let x=r()*2-1,y=r()*2-1,z=r()*2-1;const m=Math.hypot(x,y,z)||1;
      const rad=3800+r()*2400;
      pos[i*3]=x/m*rad;pos[i*3+1]=y/m*rad;pos[i*3+2]=z/m*rad;
      size[i]=.9+Math.pow(r(),3)*3.4;ph[i]=r()*10;
    }
    starGeo.setAttribute('position',new T.BufferAttribute(pos,3));
    starGeo.setAttribute('aSize',new T.BufferAttribute(size,1));
    starGeo.setAttribute('aPhase',new T.BufferAttribute(ph,1));
    const ca=new T.BufferAttribute(col,3);starGeo.setAttribute('aColor',ca);
    registerColors(ca,STAR_MAX,r,()=>.3+r()*.6,(i)=>r()<.12?.95:.55+r()*.4,()=>r());
  }
  const stars=new T.Points(starGeo,pointsMaterial({bright:1.25}));
  stars.frustumCulled=false;stars.renderOrder=-2;scene.add(stars);

  /* ---- spiral galaxies ---- */
  const galaxies=[];
  const galMat=pointsMaterial({attenuate:900,bright:1.05,twSpeed:.5});
  function makeGalaxy(n,R,arms,seed,pos,tilt,spin){
    const r=mulberry32(seed),group=new T.Group();
    group.position.copy(pos);group.rotation.set(tilt.x,tilt.y,tilt.z);
    const geo=new T.BufferGeometry();
    const p=new Float32Array(n*3),sz=new Float32Array(n),ph=new Float32Array(n),col=new Float32Array(n*3);
    const tt=new Float32Array(n);
    for(let i=0;i<n;i++){
      const rad=Math.pow(r(),.62)*R,f=rad/R;
      const ang=(i%arms)/arms*TAU+f*4.6+(r()-.5)*.55*(1-f*.5);
      const gauss=(r()+r()+r()-1.5);
      p[i*3]=Math.cos(ang)*rad;p[i*3+1]=gauss*(12+46*(1-f));p[i*3+2]=Math.sin(ang)*rad;
      sz[i]=1+r()*2.4+(f<.1?1.2:0);ph[i]=r()*10;tt[i]=.05+f*.85+(r()-.5)*.08;
    }
    geo.setAttribute('position',new T.BufferAttribute(p,3));
    geo.setAttribute('aSize',new T.BufferAttribute(sz,1));
    geo.setAttribute('aPhase',new T.BufferAttribute(ph,1));
    const ca=new T.BufferAttribute(col,3);geo.setAttribute('aColor',ca);
    const entry={attr:ca,t:tt,s:new Float32Array(n),l:new Float32Array(n),count:n};
    for(let i=0;i<n;i++){const white=r()<.14;entry.s[i]=white?.1:.6+r()*.35;entry.l[i]=white?.92:(tt[i]<.16?.85:.55+r()*.3);}
    colorables.push(entry);
    const pts=new T.Points(geo,galMat);pts.frustumCulled=false;pts.renderOrder=-1;group.add(pts);
    // bulge + halo
    const bulge=new T.Sprite(new T.SpriteMaterial({map:texNeb[0],transparent:true,opacity:.55,blending:T.AdditiveBlending,depthWrite:false,fog:false}));
    bulge.scale.set(R*.42,R*.42,1);group.add(bulge);
    spriteColors.push({mat:bulge.material,t:.08,s:.75,l:.72});
    const halo=new T.Sprite(new T.SpriteMaterial({map:texNeb[1],transparent:true,opacity:.14,blending:T.AdditiveBlending,depthWrite:false,fog:false}));
    halo.scale.set(R*1.15,R*1.15,1);group.add(halo);
    spriteColors.push({mat:halo.material,t:.45,s:.7,l:.5});
    scene.add(group);galaxies.push({group,spin});
    return group;
  }
  makeGalaxy(13000,1700,3,101,new T.Vector3(1500,420,-2300),{x:.95,y:.2,z:.35},.02);
  makeGalaxy(5000,900,2,202,new T.Vector3(-3200,-700,2600),{x:1.2,y:-.4,z:-.3},-.03);

  /* ---- the path ---- */
  let curve,frames,pathLen,rngPath;
  function buildPath(seed){
    rngPath=mulberry32(seed);
    const pts=[];
    for(let i=0;i<12;i++){
      const a=i/12*TAU,rad=470+rngPath()*220;
      pts.push(new T.Vector3(Math.cos(a)*rad,Math.sin(i*1.9+seed%7)*130+(rngPath()-.5)*160,Math.sin(a)*rad));
    }
    curve=new T.CatmullRomCurve3(pts,true,'centripetal');
    curve.arcLengthDivisions=600;
    pathLen=curve.getLength();
    frames=curve.computeFrenetFrames(S,true);
  }

  /* ---- luminous string ribbons + cores (merged: 2 draw calls) ---- */
  const ribbonMat=new T.ShaderMaterial({
    uniforms:{uTime:{value:0},uFlow:{value:CFG.flow},uFog:{value:.0016}},
    vertexShader:`
      attribute vec3 aColor; attribute float aPhase;
      varying vec3 vC; varying vec2 vUv; varying float vPh; varying float vDist;
      void main(){
        vC=aColor;vUv=uv;vPh=aPhase;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        vDist=length(mv.xyz);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform float uTime,uFlow,uFog;
      varying vec3 vC; varying vec2 vUv; varying float vPh; varying float vDist;
      void main(){
        float pulse=.6+.4*sin(vUv.x*6.28318-uTime*(.4+uFlow*1.6)+vPh*6.28318);
        float edge=pow(sin(vUv.y*3.14159),.65);
        float fade=exp(-vDist*uFog*1.35);
        gl_FragColor=vec4(vC*(.55+pulse)*1.35,edge*fade);
      }`,
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending
  });
  const coreMat=new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.85,blending:T.AdditiveBlending,depthWrite:false});
  const ribbonMesh=new T.Mesh(new T.BufferGeometry(),ribbonMat);ribbonMesh.frustumCulled=false;ribbonMesh.renderOrder=2;scene.add(ribbonMesh);
  const coreLines=new T.LineSegments(new T.BufferGeometry(),coreMat);coreLines.frustumCulled=false;coreLines.renderOrder=3;scene.add(coreLines);
  let ribbonEntry=null,coreEntry=null;

  function buildStrings(){
    const N=Math.round(CFG.count),r=mulberry32(CFG.seed+991);
    const vertsPer=(S+1)*2,total=vertsPer*N;
    const pos=new Float32Array(total*3),col=new Float32Array(total*3),uvA=new Float32Array(total*2),ph=new Float32Array(total);
    const idx=new Uint32Array(N*S*6);
    const corePos=new Float32Array(N*S*2*3),coreCol=new Float32Array(N*S*2*3);
    const tArr=new Float32Array(total),sArr=new Float32Array(total),lArr=new Float32Array(total);
    const ctArr=new Float32Array(N*S*2),csArr=new Float32Array(N*S*2),clArr=new Float32Array(N*S*2);
    const P=new Array(S+1),tv=new T.Vector3(),dir=new T.Vector3(),wd=new T.Vector3(),p=new T.Vector3();
    let vi=0,ii=0,ci=0,cci=0;
    for(let s=0;s<=S;s++)P[s]=curve.getPointAt(s/S,new T.Vector3());
    for(let n=0;n<N;n++){
      const ang0=r()*TAU,radMul=.55+r()*.9,twDir=r()>.5?1:-1,phase=r(),hueOff=r(),hueCyc=1+(n%2),wBase=.16+r()*.3;
      const base=vi;
      for(let s=0;s<=S;s++){
        const u=s/S;
        const a=ang0+twDir*CFG.twist*TAU*u+Math.sin(u*TAU*3+phase*TAU)*CFG.turb*.9;
        const rad=CFG.spread*radMul*(1+CFG.turb*.55*Math.sin(u*TAU*5+phase*17)+CFG.turb*.3*Math.sin(u*TAU*11+phase*8));
        const Nv=frames.normals[s],Bv=frames.binormals[s];
        dir.set(Nv.x*Math.cos(a)+Bv.x*Math.sin(a),Nv.y*Math.cos(a)+Bv.y*Math.sin(a),Nv.z*Math.cos(a)+Bv.z*Math.sin(a));
        p.copy(P[s]).addScaledVector(dir,rad);
        const prev=P[(s-1+S)%S===S?0:(s-1+S)%(S+1)]||P[0];
        const sPrev=s===0?S-1:s-1,sNext=s===S?1:s+1;
        tv.subVectors(P[sNext],P[sPrev]).normalize();
        wd.crossVectors(tv,dir).normalize();
        const w=wBase*(.6+.4*Math.sin(u*TAU*7+phase*TAU));
        const hueT=hueOff+u*hueCyc,sat=.9,lig=.6;
        for(let k=0;k<2;k++){
          const sign=k===0?1:-1,o=(vi+k)*3;
          pos[o]=p.x+wd.x*w*sign;pos[o+1]=p.y+wd.y*w*sign;pos[o+2]=p.z+wd.z*w*sign;
          uvA[(vi+k)*2]=u*40;uvA[(vi+k)*2+1]=k;
          ph[vi+k]=phase;tArr[vi+k]=hueT;sArr[vi+k]=sat;lArr[vi+k]=lig;
        }
        if(s<S){
          const a0=base+s*2;
          idx[ii++]=a0;idx[ii++]=a0+1;idx[ii++]=a0+2;
          idx[ii++]=a0+1;idx[ii++]=a0+3;idx[ii++]=a0+2;
          // bright core segment
          const co=ci*6;
          corePos[co]=p.x;corePos[co+1]=p.y;corePos[co+2]=p.z;
          const pn=P[s+1],a2=ang0+twDir*CFG.twist*TAU*((s+1)/S)+Math.sin(((s+1)/S)*TAU*3+phase*TAU)*CFG.turb*.9;
          const rad2=CFG.spread*radMul*(1+CFG.turb*.55*Math.sin(((s+1)/S)*TAU*5+phase*17)+CFG.turb*.3*Math.sin(((s+1)/S)*TAU*11+phase*8));
          const N2=frames.normals[s+1],B2=frames.binormals[s+1];
          corePos[co+3]=pn.x+(N2.x*Math.cos(a2)+B2.x*Math.sin(a2))*rad2;
          corePos[co+4]=pn.y+(N2.y*Math.cos(a2)+B2.y*Math.sin(a2))*rad2;
          corePos[co+5]=pn.z+(N2.z*Math.cos(a2)+B2.z*Math.sin(a2))*rad2;
          ctArr[ci]=hueT;csArr[ci]=.55;clArr[ci]=.85;
          ctArr[ci+1]=hueOff+((s+1)/S)*hueCyc;csArr[ci+1]=.55;clArr[ci+1]=.85;
          ci+=2;
        }
        vi+=2;
      }
    }
    const rg=new T.BufferGeometry();
    rg.setAttribute('position',new T.BufferAttribute(pos,3));
    const rca=new T.BufferAttribute(col,3);rg.setAttribute('aColor',rca);
    rg.setAttribute('uv',new T.BufferAttribute(uvA,2));
    rg.setAttribute('aPhase',new T.BufferAttribute(ph,1));
    rg.setIndex(new T.BufferAttribute(idx,1));
    ribbonMesh.geometry.dispose();ribbonMesh.geometry=rg;
    const cg=new T.BufferGeometry();
    cg.setAttribute('position',new T.BufferAttribute(corePos,3));
    const cca=new T.BufferAttribute(coreCol,3);cg.setAttribute('color',cca);
    coreLines.geometry.dispose();coreLines.geometry=cg;
    if(ribbonEntry){const i=colorables.indexOf(ribbonEntry);if(i>-1)colorables.splice(i,1);}
    if(coreEntry){const i=colorables.indexOf(coreEntry);if(i>-1)colorables.splice(i,1);}
    ribbonEntry={attr:rca,t:tArr,s:sArr,l:lArr,count:total};colorables.push(ribbonEntry);
    coreEntry={attr:cca,t:ctArr,s:csArr,l:clArr,count:N*S*2};colorables.push(coreEntry);
    paintEntry(ribbonEntry);paintEntry(coreEntry);
  }

  /* ---- corridor dust ---- */
  const dustGeo=new T.BufferGeometry();
  const dustPos=new Float32Array(DUST_MAX*3);
  {
    const r=mulberry32(555);
    const sz=new Float32Array(DUST_MAX),ph=new Float32Array(DUST_MAX),col=new Float32Array(DUST_MAX*3);
    for(let i=0;i<DUST_MAX;i++){sz[i]=1+r()*2;ph[i]=r()*10;}
    dustGeo.setAttribute('position',new T.BufferAttribute(dustPos,3).setUsage(T.DynamicDrawUsage));
    dustGeo.setAttribute('aSize',new T.BufferAttribute(sz,1));
    dustGeo.setAttribute('aPhase',new T.BufferAttribute(ph,1));
    const ca=new T.BufferAttribute(col,3);dustGeo.setAttribute('aColor',ca);
    registerColors(ca,DUST_MAX,r,()=>.8,()=>.5+r()*.2,()=>r());
  }
  const dustMat=pointsMaterial({attenuate:160,fog:true,bright:.9,twSpeed:1.4});
  const dust=new T.Points(dustGeo,dustMat);dust.frustumCulled=false;dust.renderOrder=1;scene.add(dust);
  function placeDust(){
    const r=mulberry32(CFG.seed+31),p=new T.Vector3();
    for(let i=0;i<DUST_MAX;i++){
      curve.getPointAt(r(),p);
      const a=r()*TAU,b=(r()-.5)*Math.PI,rad=Math.pow(r(),1.5)*58;
      dustPos[i*3]=p.x+Math.cos(a)*Math.cos(b)*rad;
      dustPos[i*3+1]=p.y+Math.sin(b)*rad;
      dustPos[i*3+2]=p.z+Math.sin(a)*Math.cos(b)*rad;
    }
    dustGeo.attributes.position.needsUpdate=true;
  }

  /* ---- nebulae along the corridor ---- */
  const nebGroup=new T.Group();scene.add(nebGroup);
  const nebs=[];
  {
    const r=mulberry32(808);
    for(let i=0;i<24;i++){
      const mat=new T.SpriteMaterial({map:texNeb[i%2],transparent:true,opacity:.1+r()*.1,blending:T.AdditiveBlending,depthWrite:false,fog:false});
      const sp=new T.Sprite(mat);
      const base=180+r()*300;
      nebs.push({sp,mat,base,ph:r()*TAU,rot:(r()-.5)*.1,t:r()});
      spriteColors.push({mat,t:r(),s:.75,l:.5});
      nebGroup.add(sp);
    }
  }
  function placeNebulae(){
    const r=mulberry32(CFG.seed+77),p=new T.Vector3();
    nebs.forEach(n=>{
      curve.getPointAt(r(),p);
      const a=r()*TAU,b=(r()-.5)*Math.PI,rad=140+r()*320;
      n.sp.position.set(p.x+Math.cos(a)*Math.cos(b)*rad,p.y+Math.sin(b)*rad,p.z+Math.sin(a)*Math.cos(b)*rad);
    });
  }

  /* ---- warp streaks (camera-space, speed-reactive) ---- */
  const streakGeo=new T.BufferGeometry();
  const streakPos=new Float32Array(STREAK_MAX*2*3),streakCol=new Float32Array(STREAK_MAX*2*3);
  const streaks=[];
  {
    const r=mulberry32(909);
    for(let i=0;i<STREAK_MAX;i++){
      const a=r()*TAU,rad=6+r()*64;
      streaks.push({x:Math.cos(a)*rad,y:Math.sin(a)*rad,z:-5-r()*330});
    }
    streakGeo.setAttribute('position',new T.BufferAttribute(streakPos,3).setUsage(T.DynamicDrawUsage));
    const ca=new T.BufferAttribute(streakCol,3);streakGeo.setAttribute('color',ca);
    const t=new Float32Array(STREAK_MAX*2),s=new Float32Array(STREAK_MAX*2),l=new Float32Array(STREAK_MAX*2);
    for(let i=0;i<STREAK_MAX;i++){const tt=r();t[i*2]=tt;t[i*2+1]=tt;s[i*2]=.85;s[i*2+1]=.85;l[i*2]=.75;l[i*2+1]=.3;}
    const e={attr:ca,t,s,l,count:STREAK_MAX*2};colorables.push(e);
  }
  const streakMat=new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.5,blending:T.AdditiveBlending,depthWrite:false});
  const streakLines=new T.LineSegments(streakGeo,streakMat);streakLines.frustumCulled=false;streakLines.renderOrder=4;scene.add(streakLines);
  let streakCount=STREAK_MAX;

  /* ---- path guide ---- */
  const guideMat=new T.LineDashedMaterial({color:0x8b5cff,dashSize:6,gapSize:9,transparent:true,opacity:.35});
  const guideLine=new T.Line(new T.BufferGeometry(),guideMat);guideLine.frustumCulled=false;guideLine.visible=CFG.guide;scene.add(guideLine);
  function buildGuide(){
    const g=new T.BufferGeometry().setFromPoints(curve.getPoints(500));
    guideLine.geometry.dispose();guideLine.geometry=g;guideLine.computeLineDistances();
  }

  /* ---- post pipeline: bright-pass bloom + filmic composite ---- */
  const QUAD_VS=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
  const quadScene=new T.Scene(),quadCam=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),null);quad.frustumCulled=false;quadScene.add(quad);
  function passMat(fs,uniforms){return new T.ShaderMaterial({uniforms,vertexShader:QUAD_VS,fragmentShader:fs,depthTest:false,depthWrite:false});}
  const brightMat=passMat(`
    uniform sampler2D tSrc;uniform float uThresh;varying vec2 vUv;
    void main(){vec3 c=texture2D(tSrc,vUv).rgb;float l=dot(c,vec3(.299,.587,.114));
    gl_FragColor=vec4(c*smoothstep(uThresh,uThresh+.4,l),1.);}`,
    {tSrc:{value:null},uThresh:{value:.5}});
  const blurMat=passMat(`
    uniform sampler2D tSrc;uniform vec2 uDir;varying vec2 vUv;
    void main(){
      vec3 c=texture2D(tSrc,vUv).rgb*.227027;
      c+=texture2D(tSrc,vUv+uDir*1.).rgb*.1945946;c+=texture2D(tSrc,vUv-uDir*1.).rgb*.1945946;
      c+=texture2D(tSrc,vUv+uDir*2.).rgb*.1216216;c+=texture2D(tSrc,vUv-uDir*2.).rgb*.1216216;
      c+=texture2D(tSrc,vUv+uDir*3.).rgb*.054054;c+=texture2D(tSrc,vUv-uDir*3.).rgb*.054054;
      c+=texture2D(tSrc,vUv+uDir*4.).rgb*.016216;c+=texture2D(tSrc,vUv-uDir*4.).rgb*.016216;
      gl_FragColor=vec4(c,1.);}`,
    {tSrc:{value:null},uDir:{value:new T.Vector2()}});
  const compMat=passMat(`
    uniform sampler2D tScene,tBloom;
    uniform float uBloom,uTime,uCA,uFlash,uFade,uVig;
    uniform vec2 uRes;uniform vec3 uFlashC;varying vec2 vUv;
    void main(){
      vec2 d=vUv-.5;vec2 off=d*uCA;
      vec3 sc=vec3(texture2D(tScene,vUv+off).r,texture2D(tScene,vUv).g,texture2D(tScene,vUv-off).b);
      vec3 c=sc+texture2D(tBloom,vUv).rgb*uBloom;
      c+=uFlashC*uFlash;
      c=1.-exp(-c*1.35);
      c*=1.-uVig*smoothstep(.55,1.25,length(d)*1.55);
      float g=fract(sin(dot(vUv*uRes+uTime*61.7,vec2(12.9898,78.233)))*43758.5453);
      c+=(g-.5)*.045;
      c=pow(max(c,vec3(0.)),vec3(.92));
      gl_FragColor=vec4(c*uFade,1.);}`,
    {tScene:{value:null},tBloom:{value:null},uBloom:{value:CFG.glow},uTime:{value:0},uCA:{value:.0016},
     uFlash:{value:0},uFade:{value:0},uVig:{value:.42},uRes:{value:new T.Vector2(1,1)},uFlashC:{value:new T.Color(1,.85,1)}});
  const rtOpts={minFilter:T.LinearFilter,magFilter:T.LinearFilter,format:T.RGBAFormat};
  const rtScene=new T.WebGLRenderTarget(2,2,{...rtOpts,depthBuffer:true});
  const rtA=new T.WebGLRenderTarget(2,2,{...rtOpts,depthBuffer:false,stencilBuffer:false});
  const rtB=new T.WebGLRenderTarget(2,2,{...rtOpts,depthBuffer:false,stencilBuffer:false});
  brightMat.uniforms.tSrc.value=rtScene.texture;
  compMat.uniforms.tScene.value=rtScene.texture;
  compMat.uniforms.tBloom.value=rtA.texture;
  let bloomIter=2;
  function fsPass(mat,target){quad.material=mat;renderer.setRenderTarget(target);renderer.render(quadScene,quadCam);}
  function renderPipeline(){
    renderer.setRenderTarget(rtScene);renderer.render(scene,camera);
    fsPass(brightMat,rtA);
    const tx=1.6/rtA.width,ty=1.6/rtA.height;
    for(let i=0;i<bloomIter;i++){
      blurMat.uniforms.tSrc.value=rtA.texture;blurMat.uniforms.uDir.value.set(tx,0);fsPass(blurMat,rtB);
      blurMat.uniforms.tSrc.value=rtB.texture;blurMat.uniforms.uDir.value.set(0,ty);fsPass(blurMat,rtA);
    }
    fsPass(compMat,null);
  }

  /* ---- resize & quality ---- */
  function onResize(){
    const w=innerWidth,h=innerHeight;
    renderer.setSize(w,h);
    camera.aspect=w/h;camera.updateProjectionMatrix();
    const pr=renderer.getPixelRatio(),BW=Math.max(2,Math.floor(w*pr)),BH=Math.max(2,Math.floor(h*pr));
    rtScene.setSize(BW,BH);
    rtA.setSize(Math.max(2,BW>>2),Math.max(2,BH>>2));
    rtB.setSize(Math.max(2,BW>>2),Math.max(2,BH>>2));
    compMat.uniforms.uRes.value.set(BW,BH);
    pxMats.forEach(m=>m.uniforms.uPx.value=pr);
  }
  function applyQuality(){
    const caps={low:1,medium:1.5,high:2};
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,caps[CFG.quality]));
    bloomIter=CFG.quality==='low'?1:2;
    streakCount={low:160,medium:260,high:STREAK_MAX}[CFG.quality];
    streakGeo.setDrawRange(0,streakCount*2);
    onResize();
  }
  addEventListener('resize',onResize);

  /* ---- recolor everything ---- */
  let dirtyRecolor=false,lastRecolor=0;
  function recolorNow(){
    colorables.forEach(paintEntry);
    spriteColors.forEach(e=>e.mat.color.setHSL(wrap01(hueAt(e.t)/360),e.s,e.l));
    const bgH=wrap01(hueAt(.3)/360);
    scene.background.setHSL(bgH,.5,.035);
    scene.fog.color.copy(scene.background);
    guideMat.color.setHSL(wrap01(hueAt(.6)/360),.7,.6);
    compMat.uniforms.uFlashC.value.setHSL(wrap01(hueAt(.15)/360),.8,.7);
  }

  /* ---- pointer steering ---- */
  let hoverX=0,hoverY=0,dragYaw=0,dragPitch=0,dragging=false,lastPX=0,lastPY=0,pinchD=0;
  const pointers=new Map();
  canvas.addEventListener('pointerdown',e=>{
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    canvas.setPointerCapture(e.pointerId);
    if(pointers.size===1){dragging=true;lastPX=e.clientX;lastPY=e.clientY;canvas.classList.add('dragging');}
    if(pointers.size===2){const p=[...pointers.values()];pinchD=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);}
    dismissIntro();
  });
  canvas.addEventListener('pointermove',e=>{
    hoverX=(e.clientX/innerWidth-.5)*2;hoverY=(e.clientY/innerHeight-.5)*2;
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){
      const p=[...pointers.values()],d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);
      if(pinchD>0){CFG.speed=clamp(CFG.speed*(d/pinchD),0,3);velBump();}
      pinchD=d;return;
    }
    if(dragging){
      dragYaw=dragYaw-(e.clientX-lastPX)*.0032;if(!FREE)dragYaw=clamp(dragYaw,-1.15,1.15);
      dragPitch=clamp(dragPitch-(e.clientY-lastPY)*.0026,FREE?-1.45:-.7,FREE?1.45:.7);
      lastPX=e.clientX;lastPY=e.clientY;
    }
  });
  function endPointer(e){
    pointers.delete(e.pointerId);
    if(pointers.size<2)pinchD=0;
    if(pointers.size===0){dragging=false;canvas.classList.remove('dragging');}
    else{const p=[...pointers.values()][0];lastPX=p.x;lastPY=p.y;}
  }
  canvas.addEventListener('pointerup',endPointer);
  canvas.addEventListener('pointercancel',endPointer);
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    const dy=e.deltaMode===1?e.deltaY*33:e.deltaY;
    CFG.speed=clamp(CFG.speed-dy*.0011,0,3);
    velBump();
  },{passive:false});

  /* ---- engine hooks ---- */
  let dirtyStrings=false,lastBuild=0,flash=0,fade=0,tAmb=0,tFlow=0;
  function reseed(seed){
    buildPath(seed);buildStrings();placeDust();placeNebulae();buildGuide();
  }
  H={
    apply:{
      speed(){},fov(v){camera.fov=v;camera.updateProjectionMatrix();},
      count(){dirtyStrings=true;},spread(){dirtyStrings=true;},turb(){dirtyStrings=true;},twist(){dirtyStrings=true;},
      flow(v){ribbonMat.uniforms.uFlow.value=v;},
      density(v){starGeo.setDrawRange(0,Math.floor(STAR_MAX*v));dustGeo.setDrawRange(0,Math.floor(DUST_MAX*v));},
      glow(v){compMat.uniforms.uBloom.value=v;},
      haze(v){const d=v/100*.004;scene.fog.density=d;ribbonMat.uniforms.uFog.value=d;dustMat.uniforms.uFog.value=d;},
      hue(){dirtyRecolor=true;},palette(){dirtyRecolor=true;},
      quality(){applyQuality();},
      streaks(){},guide(v){guideLine.visible=v;},nebula(v){nebGroup.visible=v;},
      vol(){}
    },
    reseed,
    recolor(){recolorNow();},
    flash(){flash=1;},
    exportFrame(){renderPipeline();saveCanvasPNG(canvas);}
  };

  /* ---- boot scene ---- */
  buildPath(CFG.seed);buildStrings();placeDust();placeNebulae();buildGuide();
  recolorNow();applyQuality();applyAll();syncUI();

  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();toast('Graphics context lost — reload the page');});

  /* ---- main loop ---- */
  const tmpP=new T.Vector3(),tmpA=new T.Vector3(),tmpT0=new T.Vector3(),tmpT1=new T.Vector3(),
        tmpCross=new T.Vector3(),tmpV=new T.Vector3(),right=new T.Vector3(),upV=new T.Vector3(),fwd=new T.Vector3(),
        m4=new T.Matrix4(),qBase=new T.Quaternion(),qTmp=new T.Quaternion(),qTarget=new T.Quaternion(),
        AXIS_X=new T.Vector3(1,0,0),AXIS_Y=new T.Vector3(0,1,0),AXIS_Z=new T.Vector3(0,0,1),UP=new T.Vector3(0,1,0);
  let bank=0,smHoverX=0,smHoverY=0,last=performance.now(),fpsFrames=0,fpsLast=last,firstFrame=false;
  const srng=mulberry32(1234);

  function loop(now){
    requestAnimationFrame(loop);
    if(!ON){last=now;return;}
    const dt=clamp((now-last)/1000,0,.05);last=now;
    tAmb+=dt;tFlow+=dt*(SIM.paused?.35:1);

    // deferred rebuilds (throttled while sliders drag)
    if(dirtyStrings&&now-lastBuild>140){dirtyStrings=false;lastBuild=now;buildStrings();}
    if(dirtyRecolor&&now-lastRecolor>90){dirtyRecolor=false;lastRecolor=now;recolorNow();}

    // travel
    SIM.speed=lerp(SIM.speed,CFG.speed,1-Math.exp(-dt*3));
    const eff=SIM.paused?0:SIM.speed;SIM.eff=eff;
    SIM.u=wrap01(SIM.u+eff*dt*55/pathLen);
    SIM.dist+=eff*dt*3.1;
    flash*=Math.exp(-dt*2.2);
    fade=Math.min(1,fade+dt/2.2);

    // camera along the weave
    curve.getPointAt(SIM.u,tmpP);
    curve.getPointAt(wrap01(SIM.u+.0035),tmpA);
    curve.getTangentAt(SIM.u,tmpT0);
    curve.getTangentAt(wrap01(SIM.u+.006),tmpT1);
    tmpCross.crossVectors(tmpT0,tmpT1);
    const bankT=clamp(tmpCross.y*9,-.32,.32)*(reducedMotion?.4:1);
    bank=lerp(bank,bankT,1-Math.exp(-dt*2.5));
    if(!dragging&&!FREE){dragYaw=Math.atan2(Math.sin(dragYaw),Math.cos(dragYaw));dragYaw*=Math.exp(-dt*1.2);dragPitch*=Math.exp(-dt*1.2);}
    smHoverX=lerp(smHoverX,hoverX,1-Math.exp(-dt*4));
    smHoverY=lerp(smHoverY,hoverY,1-Math.exp(-dt*4));
    m4.lookAt(tmpP,tmpA,UP);qBase.setFromRotationMatrix(m4);
    const yaw=dragYaw+(reducedMotion?0:-smHoverX*.1),pitch=dragPitch+(reducedMotion?0:-smHoverY*.07);
    qTarget.copy(qBase)
      .multiply(qTmp.setFromAxisAngle(AXIS_Y,yaw))
      .multiply(qTmp.setFromAxisAngle(AXIS_X,pitch))
      .multiply(qTmp.setFromAxisAngle(AXIS_Z,bank));
    camera.quaternion.slerp(qTarget,1-Math.exp(-dt*6));
    right.set(1,0,0).applyQuaternion(camera.quaternion);
    upV.set(0,1,0).applyQuaternion(camera.quaternion);
    camera.position.copy(tmpP).addScaledVector(right,smHoverX*1.6).addScaledVector(upV,-smHoverY*1.0);
    fwd.set(0,0,-1).applyQuaternion(camera.quaternion);

    // warp streaks
    const sOp=CFG.streaks?Math.min(.9,eff*.55):0;
    streakMat.opacity=sOp;streakLines.visible=sOp>.02;
    if(streakLines.visible){
      const len=3+eff*30;
      for(let i=0;i<streakCount;i++){
        const st=streaks[i];
        st.z+=(eff*95+30)*dt;
        if(st.z>8){st.z=-260-srng()*90;const a=srng()*TAU,rad=6+srng()*64;st.x=Math.cos(a)*rad;st.y=Math.sin(a)*rad;}
        tmpV.set(st.x,st.y,st.z).applyQuaternion(camera.quaternion).add(camera.position);
        const o=i*6;
        streakPos[o]=tmpV.x;streakPos[o+1]=tmpV.y;streakPos[o+2]=tmpV.z;
        streakPos[o+3]=tmpV.x-fwd.x*len;streakPos[o+4]=tmpV.y-fwd.y*len;streakPos[o+5]=tmpV.z-fwd.z*len;
      }
      streakGeo.attributes.position.needsUpdate=true;
    }

    // ambient life
    galaxies.forEach(g=>g.group.rotation.y+=dt*g.spin);
    nebs.forEach(n=>{
      n.mat.rotation+=dt*n.rot;
      const s=n.base*(1+.04*Math.sin(tAmb*.3+n.ph));
      n.sp.scale.set(s,s,1);
    });
    timeMats.forEach(m=>m.uniforms.uTime.value=tAmb);
    ribbonMat.uniforms.uTime.value=tFlow;

    // composite uniforms
    compMat.uniforms.uTime.value=reducedMotion?0:tAmb;
    compMat.uniforms.uCA.value=reducedMotion?0:.0016+eff*.0012+flash*.008;
    compMat.uniforms.uFlash.value=flash;
    compMat.uniforms.uFade.value=fade*fade*(3-2*fade);

    renderPipeline();
    if(!firstFrame){firstFrame=true;hideVeil();}

    AudioMod.update(eff);
    hudTick(now);
    fpsFrames++;
    if(now-fpsLast>500){SIM.fps=Math.round(fpsFrames*1000/(now-fpsLast));fpsFrames=0;fpsLast=now;}
  }
  requestAnimationFrame(loop);
}


try{if(window.THREE)init3D();}catch(e){console.error(e);}
return{on(v){ON=v;},free(v){FREE=v;},palette(p){CFG.palette=p;if(H){H.apply.palette();}}};
})();
const setPalette=p=>SS.palette(p);

