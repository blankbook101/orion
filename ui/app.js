'use strict';
const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
const {invoke}=window.__TAURI__.core,{listen}=window.__TAURI__.event;
qa('.lg').forEach(i=>i.src='logo.png');
let S=null,user='Lemon',access='';
const fail=(box,e)=>msg(box,String(e.message||e),false,'Orion');
function msg(box,text,me,who,id){const d=document.createElement('div');d.className='m'+(me?' me':'');const b=document.createElement('b'),s=document.createElement('span');b.textContent=who||(me?user:'Orion');if(id)b.prepend(face(id,18));s.textContent=text;d.append(b,s);const l=q('#'+box);l.append(d);l.scrollTop=l.scrollHeight;return d}
const save=patch=>{Object.assign(S.settings,patch);return invoke('save_settings',{patch}).catch(e=>console.warn(e))};
let saveT={};const saveSoon=(k,v)=>{clearTimeout(saveT[k]);saveT[k]=setTimeout(()=>save({[k]:v}),350)};

/* navigation: swipeable slides */
const NAMES=['ai','stream','remote','chat','play','models','settings'];
const tabs=[['✦','Orion AI'],['📟','Project'],['🔗','Remote'],['💬','Chat'],['🎮','Play'],['🧠','Models'],['⚙','Settings']],main=q('#main');
tabs.forEach(([i,n],k)=>{const b=document.createElement('button');b.innerHTML='<i>'+i+'</i>'+n;b.onclick=()=>go(k);q('#nav').append(b)});
let page=0;
function go(k){main.scrollTo({left:k*main.clientWidth,behavior:'smooth'});mark(k)}
function mark(k){page=k;qa('#nav button').forEach((b,i)=>b.classList.toggle('on',i===k));if(k!==4)pauseGame();if((k===5||k===6)&&S)refresh()}
main.onscroll=()=>{const k=Math.round(main.scrollLeft/main.clientWidth);if(k!==page)mark(k)};
addEventListener('resize',()=>main.scrollLeft=page*main.clientWidth);

/* music, background */
const bgm=q('#bgm');let wantMusic=true,musicUrl='';
function music(){if(wantMusic&&bgm.src)bgm.play().then(()=>q('#mus').classList.add('on')).catch(()=>{})}
/* the Linux web view sometimes fails a first load: reload a few times before giving up */
let retries=0;bgm.addEventListener('playing',()=>{retries=0});
bgm.addEventListener('error',()=>{if(retries<6){retries++;setTimeout(()=>{bgm.load();music()},700*retries)}});
const MIME={mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',ogg:'audio/ogg',opus:'audio/ogg',wav:'audio/wav',flac:'audio/flac',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp'};
const ext=n=>(n.split('.').pop()||'').toLowerCase();
async function blobUrl(rel){return URL.createObjectURL(new Blob([await invoke('read_file',{rel})],{type:MIME[ext(rel)]||'application/octet-stream'}))}
/* Linux web views cannot stream media from inside the app package, so the default track is loaded into memory too */
let defUrl,musicTurn=0;const defaultTrack=()=>defUrl||=fetch('bgm.mp3').then(r=>r.blob()).then(b=>URL.createObjectURL(new Blob([b],{type:'audio/mpeg'})));
async function setMusic(rel){const turn=++musicTurn;let own='';
 try{if(rel)own=await blobUrl(rel)}catch(e){rel=null}
 const src=own||await defaultTrack();if(turn!==musicTurn)return URL.revokeObjectURL(own);
 const old=musicUrl;musicUrl=own;if(bgm.src!==src)bgm.src=src;URL.revokeObjectURL(old);
 q('#track').textContent=rel?rel.split('/')[1]:'get away (Slowed) — default';music()}
let wallUrl='';
async function setWall(rel){URL.revokeObjectURL(wallUrl);wallUrl='';const w=q('#wall');w.style.backgroundImage='';if(!rel)return;
 try{wallUrl=await blobUrl(rel);const veil='color-mix(in srgb,var(--bg) 45%,transparent)';w.style.backgroundImage=`linear-gradient(${veil},${veil}),url(${wallUrl})`}catch(e){console.warn(e)}}
async function importFile(dir,file,name){return invoke('import_file',new Uint8Array(await file.arrayBuffer()),{headers:{'x-dir':dir,'x-name':encodeURIComponent(name||file.name)}})}
q('#mus').onclick=e=>{e.stopPropagation();wantMusic=bgm.paused;wantMusic?music():(bgm.pause(),q('#mus').classList.remove('on'))};
addEventListener('pointerdown',e=>{if(!e.target.closest('#mus')&&bgm.paused)music()});
q('#vol').oninput=e=>{bgm.volume=+e.target.value;saveSoon('volume',bgm.volume)};
q('#addm').onclick=()=>q('#mfile').click();
q('#mfile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const rel=await importFile('music',f);save({music:rel});wantMusic=true;setMusic(rel)}catch(x){q('#track').textContent=String(x)}};
q('#defm').onclick=()=>{save({music:null});wantMusic=true;setMusic(null)};
q('#addbg').onclick=()=>q('#bgfile').click();
q('#bgfile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const rel=await importFile('backgrounds',f);save({background:rel});setWall(rel)}catch(x){console.warn(x)}};
q('#defbg').onclick=()=>{save({background:null});setWall(null)};

/* themes, name */
const TH={wo:['White & Orange','#fff8f2','#2b1709','#ff6a00','#ffb300','orange'],bo:['Black & Orange','#0c0705','#fff1e6','#ff7411','#ffb12b','orange'],wg:['White & Gold','#fffdf6','#2c2410','#b0830f','#e3bd52','gold'],bg:['Black & Gold','#090805','#f8f0da','#d8b13c','#f6e08f','gold']};
function theme(k,keep){if(!TH[k])k='wo';document.body.dataset.t=k;qa('.th').forEach(b=>b.classList.toggle('on',b.dataset.k===k));setPalette(TH[k][5]);q('meta[name=theme-color]').content=TH[k][1];L3.gold(TH[k][5]==='gold');draw();idleFeed();projectDraw();if(keep&&S)save({theme:k})}
Object.entries(TH).forEach(([k,[n,bg,ink,a,a2]])=>{const b=document.createElement('button');b.className='th';b.dataset.k=k;b.style.cssText=`background:${bg};color:${ink}`;b.innerHTML=`<span class="sw" style="background:linear-gradient(90deg,${a},${a2})"></span>${n}`;b.onclick=()=>theme(k,true);q('#themes').append(b)});
function setName(n){user=(n||'').trim()||'Guest';qa('.uname').forEach(x=>x.textContent=user)}
q('#name').oninput=e=>{setName(e.target.value);saveSoon('username',user)};

/* 3D logo: grain sphere, raised glasses, orbits that pass behind it */
const L3=(()=>{const none={gold(){},play(){}};const flat=()=>{q('#logo3d').hidden=true;q('#sslogo').hidden=false;return none};
try{const T3=window.THREE,cv=q('#logo3d'),R=new T3.WebGLRenderer({canvas:cv,alpha:true,antialias:true});R.setPixelRatio(Math.min(devicePixelRatio||1,2));
const S=new T3.Scene(),cam=new T3.PerspectiveCamera(30,1,.1,20);cam.position.z=6.1;const G=new T3.Group();S.add(G);
const u={core:{value:new T3.Color()},mid:{value:new T3.Color()},rim:{value:new T3.Color()}};
const vs='varying vec3 n;varying vec3 v;void main(){vec4 m=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=-m.xyz;gl_Position=projectionMatrix*m;}';
G.add(new T3.Mesh(new T3.SphereGeometry(1,72,72),new T3.ShaderMaterial({uniforms:u,vertexShader:vs,fragmentShader:'uniform vec3 core,mid,rim;varying vec3 n;varying vec3 v;void main(){vec3 N=normalize(n),V=normalize(v),L=normalize(vec3(-.55,.65,.75));float d=max(dot(N,L),0.),f=pow(1.-max(dot(N,V),0.),2.2);vec3 c=mix(core,mid,d);c=mix(c,rim,f);c+=rim*pow(max(dot(N,normalize(L+V)),0.),38.)*.38;c*=.78+.3*d;gl_FragColor=vec4(c,1.);}'})));
const N=5200,pos=new Float32Array(N*3);for(let i=0;i<N;i++){const y=1-2*(i+.5)/N,r=Math.sqrt(1-y*y),p=i*2.399963,k=1.006+Math.random()*.022;pos.set([Math.cos(p)*r*k,y*k,Math.sin(p)*r*k],i*3)}
const pg=new T3.BufferGeometry();pg.setAttribute('position',new T3.BufferAttribute(pos,3));const dots=new T3.PointsMaterial({size:.02,transparent:true,opacity:.75});G.add(new T3.Points(pg,dots));
S.add(new T3.AmbientLight(0xffffff,.72));const dl=new T3.DirectionalLight(0xffffff,.55);dl.position.set(-2,3,4);S.add(dl);
const white=new T3.MeshStandardMaterial({color:0xffffff,roughness:.25,metalness:.1,emissive:0x555555});
const add=(geo,x,y,z,mat)=>{const m=new T3.Mesh(geo,mat||white);m.position.set(x,y,z);G.add(m);return m};
[-1,1].forEach(s=>{add(new T3.TorusGeometry(.235,.028,20,72),s*.32,0,1.07).rotation.y=s*.27;add(new T3.SphereGeometry(.056,24,24),s*.31,0,1.09)});
add(new T3.CylinderGeometry(.025,.025,.18,16),0,0,1.11).rotation.z=Math.PI/2;
const gold=new T3.MeshBasicMaterial({color:0xffc94a}),orbs=[];
[[1.34,.2,.26,.7,0],[1.42,.3,-.22,-.55,2.6]].forEach(([r,tx,tz,sp,ph])=>{const o=new T3.Group();o.rotation.set(tx,0,tz);G.add(o);const ring=new T3.Mesh(new T3.TorusGeometry(r,.008,8,160),gold);ring.rotation.x=Math.PI/2;o.add(ring);
 [0,2.2].forEach(d=>{const e=new T3.Mesh(new T3.SphereGeometry(.05,18,18),gold);o.add(e);orbs.push({e,r,sp,ph:ph+d})})});
let px=0,py=0,size=0,play=false,rx=0,ry=0,vx=0,vy=0,zoom=1,hop=0,pinch=0,moved=0,prev=0;const P=new Map();
const dist=()=>{const[a,b]=[...P.values()];return Math.hypot(a.x-b.x,a.y-b.y)},clampZ=z=>Math.min(1.25,Math.max(.45,z));
cv.addEventListener('pointerdown',e=>{if(!play)return;cv.setPointerCapture(e.pointerId);if(!P.size)moved=0;P.set(e.pointerId,{x:e.clientX,y:e.clientY});vx=vy=0;if(P.size===2){pinch=dist();moved=99}});
cv.addEventListener('pointermove',e=>{const o=P.get(e.pointerId);if(!o)return;const dx=e.clientX-o.x,dy=e.clientY-o.y;P.set(e.pointerId,{x:e.clientX,y:e.clientY});moved+=Math.abs(dx)+Math.abs(dy);
 if(P.size===2){const d=dist();if(pinch)zoom=clampZ(zoom*d/pinch);pinch=d}else{vy=dx*.012;vx=dy*.012;ry+=vy;rx+=vx}});
const up=e=>{if(!P.delete(e.pointerId))return;pinch=0;if(!P.size&&moved<8&&e.type==='pointerup'){hop=1;vy=.35}};
cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
cv.addEventListener('wheel',e=>{if(!play)return;e.preventDefault();zoom=clampZ(zoom-e.deltaY*.001)},{passive:false});
const setPlay=v=>{play=v;rx=ry=vx=vy=hop=0;zoom=1;P.clear()};addEventListener('pointermove',e=>{px=e.clientX/innerWidth-.5;py=e.clientY/innerHeight-.5},{passive:true});
function tint(g){u.core.value.set(g?0x8a6200:0xe84a00);u.mid.value.set(g?0xd9a514:0xff7a00);u.rim.value.set(g?0xfff0a8:0xffd84a);dots.color.set(g?0xffe98a:0xffd23a);gold.color.set(g?0xf6d96b:0xffc94a);q('#ss').classList.toggle('gold',g)}
tint(false);
(function frame(now){requestAnimationFrame(frame);if(q('#ss').classList.contains('off'))return;const dt=Math.min((now-prev)/1000,.05);prev=now;const w=cv.clientWidth;if(w&&w!==size){size=w;R.setSize(w,w,false)}const s=now/1000;
 if(play){if(!P.size){ry+=vy;rx+=vx;vy*=Math.exp(-dt*1.6);vx*=Math.exp(-dt*1.6)}hop*=Math.exp(-dt*3);G.rotation.set(rx,ry,0);G.position.y=Math.sin(s*1.5)*.04+Math.abs(Math.sin(hop*9))*hop*.22}
 else{G.rotation.set(-.03+Math.sin(s*.55)*.12+py*.35,Math.sin(s*.9)*.55+px*.5,0);G.position.y=Math.sin(s*1.5)*.04}
 G.scale.setScalar(zoom);
 orbs.forEach(o=>{const a=s*o.sp+o.ph;o.e.position.set(Math.cos(a)*o.r,0,Math.sin(a)*o.r)});R.render(S,cam)})(0);
return{gold:tint,play:setPlay};
}catch(e){console.warn(e);return flat()}})();


/* screensaver */
let idleT,loading=true;
let playing=false,noLogo=false,downAt=null; /* noLogo lasts for this session only, never saved */
function ssHint(){q('#sshint').textContent=loading?'WAKING ORION…':playing?'DRAG TO SPIN · PINCH TO ZOOM · TAP TO BOUNCE':noLogo?'DRAG TO LOOK AROUND · ✕ TO EXIT':'TAP TO RETURN · DRAG TO LOOK AROUND'}
function ssMode(){const c=q('#ss').classList;c.toggle('boot',loading);c.toggle('play',playing&&!loading);c.toggle('nologo',noLogo&&!loading);
 [['#bplay',playing],['#bhide',noLogo]].forEach(([id,v])=>{q(id).classList.toggle('on',v);q(id).setAttribute('aria-pressed',v)});
 q('#bhide').textContent=noLogo?'● Show logo':'◌ Hide logo';L3.play(playing);SS.free(playing||noLogo);ssHint()}
function showSS(){const c=q('#ss').classList;if(!c.contains('off')&&!loading)return;pauseGame();SS.on(true);c.remove('off');ssMode()}
function hideSS(){playing=false;q('#ss').classList.add('off');setTimeout(()=>{if(q('#ss').classList.contains('off'))SS.on(false)},950);arm()}
function arm(){clearTimeout(idleT);const s=+q('#idle').value;if(s&&!loading)idleT=setTimeout(()=>gameRunning()?arm():showSS(),s*1000)}
function boot(){loading=true;playing=false;clearTimeout(idleT);showSS();ssMode();setTimeout(()=>{loading=false;hideSS()},3600)}
q('#ss').addEventListener('pointerdown',e=>downAt=[e.clientX,e.clientY],true);
q('#ss').addEventListener('click',e=>{if(loading||playing||noLogo||e.target.closest('#sstools'))return;if(downAt&&Math.hypot(e.clientX-downAt[0],e.clientY-downAt[1])>8)return;hideSS()});
q('#bplay').onclick=()=>{playing=!playing;if(playing)noLogo=false;ssMode()};
q('#bhide').onclick=()=>{noLogo=!noLogo;if(noLogo)playing=false;ssMode()};
q('#bexit').onclick=hideSS;
['pointerdown','keydown','wheel'].forEach(ev=>addEventListener(ev,arm,{passive:true}));
q('#idle').onchange=arm;q('#ssbtn').onclick=q('#ssbtn2').onclick=showSS;q('#reload').onclick=boot;



/* access */
function showAccess(g){access=g;q('#gstat').textContent='Access: '+(g==='temp'?'temporary (15 min)':g==='always'?'24/7':'not granted');q('#grant').textContent=g?'Revoke access':'Grant access';
 if(!g){stopVision();if(hosting&&q('#src').value==='cam')stopSharing()}}
async function setAccess(g){try{showAccess(await invoke('set_access',{grant:g}))}catch(e){fail('ai',e)}}
q('#grant').onclick=()=>access?setAccess(''):q('#modal').style.display='grid';
qa('[data-g]').forEach(b=>b.onclick=()=>{q('#modal').style.display='none';setAccess(b.dataset.g)});
const need=()=>access?true:(q('#modal').style.display='grid',false);

/* AI, speech, vision */
let voice=true,live=null,buf='',busy=false;
const visible=s=>s.includes('</think>')?s.slice(s.lastIndexOf('</think>')+8).trimStart():s.startsWith('<think>')?'Thinking…':s;
const talking=v=>q('#orb').classList.toggle('talk',v);
function speak(t){if(!voice)return;const sy=window.speechSynthesis;
 if(sy&&sy.getVoices().length){sy.cancel();const u=new SpeechSynthesisUtterance(t);u.onstart=()=>talking(true);u.onend=u.onerror=()=>talking(false);sy.speak(u)}
 else invoke('speak',{text:t}).catch(e=>{voice=false;q('#tts').classList.remove('on');msg('ai','Voice reply is off: '+e)})}
async function ask(t){if(busy)return;busy=true;const image=grabView();msg('ai',(image?'👁 ':'')+t,true);live=msg('ai','Thinking…').lastChild;buf='';talking(true);
 try{const r=await invoke('ask',{text:t,image});live.textContent=r||'(no answer)';talking(false);speak(r)}catch(e){live.textContent=String(e);talking(false)}
 live=null;busy=false}
listen('token',e=>{if(!live)return;buf+=e.payload;live.textContent=visible(buf);const l=q('#ai');l.scrollTop=l.scrollHeight});
q('#tts').onclick=()=>{voice=!voice;q('#tts').classList.toggle('on',voice);if(!voice){window.speechSynthesis?.cancel();invoke('speak',{text:''}).catch(()=>{});talking(false)}};
q('#mic').onclick=()=>{if(!need())return;const R=window.SpeechRecognition||window.webkitSpeechRecognition,b=q('#mic');
 const no=()=>{b.classList.remove('on');msg('ai','Speech input is not supported by this system\u2019s web view. Type instead.')};
 if(!R)return no();try{const r=new R();r.onresult=e=>ask(e.results[0][0].transcript);r.onerror=no;r.onend=()=>b.classList.remove('on');b.classList.add('on');r.start()}catch(e){no()}};
const camera=()=>navigator.mediaDevices.getUserMedia({video:{width:640,height:360}});
const stop=s=>s&&s.getTracks().forEach(t=>t.stop());
let vis=null;
function stopVision(){stop(vis);vis=null;q('#vbox').hidden=true;q('#vis').classList.remove('on')}
q('#vis').onclick=async()=>{if(!need())return;const box=q('#vbox');if(!box.hidden)return stopVision();
 box.hidden=false;q('#vis').classList.add('on');try{const s=await camera();if(box.hidden||!access)return stop(s);vis=s;q('#cam').srcObject=s;visionNote()}catch(e){q('#vnote').textContent='Camera unavailable: '+e.message}};

/* in-app terminal: the same commands as orion-cli, run by the backend */
function term(s){const l=q('#tlog');l.textContent+='\n'+s;l.scrollTop=l.scrollHeight}
q('#tform').onsubmit=async e=>{e.preventDefault();const line=q('#tin').value.trim();q('#tin').value='';if(!line)return;term('$ '+line);try{term(await invoke('term',{line}))}catch(x){term(String(x))}};
listen('access',e=>showAccess(e.payload));
listen('ui',e=>{const p=e.payload;if(p.open!==undefined){const i=NAMES.indexOf(p.open);if(i>=0)go(i)}if(p.theme)theme(p.theme);if(p.name){q('#name').value=p.name;setName(p.name)}if(p.refresh)refresh()});

/* hosting, shared by Stream and Chat */
let hosting=null,sharing=false,scam=null,sendT=0,hist=[];
async function startHost(){if(hosting)return hosting;hosting=await invoke('host_start');showHost();return hosting}
async function stopHost(){stopSharing();await invoke('host_stop');hosting=null;showHost()}
function showHost(){const h=hosting,text=h?`Address ${h.addr} · Code ${h.code} · Bluetooth: ${h.bluetooth}`:'';
 ['#hinfo','#minfo'].forEach(s=>{q(s).hidden=!h;q(s).textContent=text});
 note('c',h&&h.bluetooth!=='on'?'Others cannot find you over Bluetooth: '+h.bluetooth:'');
 q('#visible').textContent=h?'Visible: on':'Visible: off';q('#visible').classList.toggle('on',!!h);q('#host').textContent=sharing?'Stop hosting':'Host a stream'}
q('#visible').onclick=()=>(hosting?stopHost():startHost()).catch(e=>fail('chat',e));

/* stream */
const feed=q('#feed'),fc=feed.getContext('2d');let watching=false;
const css=n=>getComputedStyle(document.body).getPropertyValue(n);
function idleFeed(){if(sharing||watching)return;fc.fillStyle=css('--deck');fc.fillRect(0,0,640,360);fc.fillStyle=css('--a');fc.font='15px monospace';fc.textAlign='center';fc.fillText('No stream',320,180);fc.textAlign='left'}
async function frame(){if(!sharing)return;
 try{if(q('#src').value==='cam'){if(!scam){if(!need())return stopSharing();const s=await camera();if(!sharing||!access)return stop(s);scam=s;const v=q('#scam');v.srcObject=s;await v.play()}fc.drawImage(q('#scam'),0,0,640,360)}
  else{stop(scam);scam=null;const s=await invoke('stats');hist.push(s);if(hist.length>80)hist.shift();fc.fillStyle=css('--deck');fc.fillRect(0,0,640,360);fc.font='15px monospace';
   [['cpu','--a'],['ram','--a2']].forEach(([k,c],n)=>{fc.strokeStyle=fc.fillStyle=css(c);fc.lineWidth=3;fc.beginPath();hist.forEach((h,i)=>{const x=i*8,y=340-h[k]*3;i?fc.lineTo(x,y):fc.moveTo(x,y)});fc.stroke();fc.fillText(`${k.toUpperCase()} ${s[k].toFixed(0)}%`,500,24+n*20)})}
  const b=await new Promise(r=>feed.toBlob(r,'image/jpeg',.6));
  if(b&&sharing){const n=await invoke('push_frame',new Uint8Array(await b.arrayBuffer()));q('#sstat').textContent=`Live · ${n} watching`}
 }catch(e){stopSharing();q('#sstat').textContent='Stream stopped: '+(e.message||e);return}
 sendT=setTimeout(frame,q('#src').value==='cam'?120:500)}
function stopSharing(){sharing=false;clearTimeout(sendT);stop(scam);scam=null;q('#sstat').textContent='Idle';showHost();idleFeed()}
q('#host').onclick=async()=>{if(sharing)return stopHost();if(q('#src').value==='cam'&&!need())return;leave();try{await startHost();sharing=true;showHost();frame()}catch(e){q('#sstat').textContent=String(e)}};
function leave(){if(!watching)return;watching=false;invoke('watch_stop');q('#join').textContent='Join';q('#sstat').textContent='Idle';idleFeed()}
q('#join').onclick=()=>{if(watching)return leave();const addr=q('#jaddr').value.trim(),code=q('#jcode').value.trim();if(!addr||!code)return q('#sstat').textContent='Enter the host address and code.';
 if(sharing)stopSharing();watching=true;q('#join').textContent='Leave';q('#sstat').textContent='Connecting…';invoke('watch_start',{addr,code})};
listen('frame',e=>{if(!watching)return;const i=new Image();i.onload=()=>{if(watching){fc.drawImage(i,0,0,640,360);q('#sstat').textContent='Watching the host'}};i.src='data:image/jpeg;base64,'+e.payload});
listen('watch-end',e=>{if(!watching)return;leave();q('#sstat').textContent=e.payload||'The host closed the stream'});
q('#exp').onclick=async()=>{const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const page=`<!doctype html><meta charset="utf-8"><title>Orion capture</title><h1 contenteditable>Capture by ${esc(user)}</h1><img src="${feed.toDataURL()}"><p contenteditable>Write your analysis here.</p>`;
 try{q('#sstat').textContent='Saved Orion/'+await importFile('captures',new Blob([page]),'capture.html')}catch(e){q('#sstat').textContent=String(e)}};

/* finding stream hosts */
qa('.find').forEach(b=>b.onclick=async()=>{const p=b.dataset.to,box=q('#'+p+'found');box.textContent='Looking…';
 try{const list=await invoke('discover');box.textContent=list.length?'':'Nobody found. Type the address shown on the host.';list.forEach(([name,addr])=>{const x=document.createElement('button');x.textContent=name+' · '+addr;x.onclick=()=>q('#'+p+'addr').value=addr;box.append(x)})}catch(e){box.textContent=String(e)}});

/* people: every device has a signed ID, and you accept a person once */
let people={},chatPeer=null,aiPeer=null,links={},asked=[],waiting={};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
function confirmPerson(id,name,status,how,title){return new Promise(done=>{const m=q('#trust'),bad=status==='clash';m.classList.toggle('warn',bad);
 q('#ttitle').textContent=bad?`⚠ Another device is using “${name}”`:title||`Accept ${name}?`;
 q('#ttext').textContent=bad?`You already accepted someone called ${name} with a different ID. This may not be them.`:how+' Check that this ID matches the one on their screen.';
 q('#tid').textContent=id;const y=q('#tyes'),n=q('#tno');y.textContent=bad?'Accept as a different person':'Accept';n.textContent=bad||title?'Block':'Cancel';y.className=bad?'':'p';n.className=bad?'p':'';m.hidden=false;
 y.onclick=async()=>{m.hidden=true;try{await invoke('set_person',{id,name});people[id]=name;showPeople();shareMe(id);done(true)}catch(e){fail('chat',e);done(false)}};
 n.onclick=()=>{m.hidden=true;done(false)}})}
function showPeople(){if(window.gamesReady)showWho();const f=q('#friends'),t=q('#trusted'),ids=Object.keys(people);if(window.gamesReady)showWho();f.textContent='';t.textContent='';
 const label=id=>people[id]+(ids.filter(i=>people[i]===people[id]).length>1?' · '+id.slice(-4):'');
 if(!ids.length){f.append(el('span','Nobody accepted yet.','mut'));t.append(el('p','None yet.','mut'))}
 ids.forEach(id=>{const b=el('button',label(id),id===chatPeer?'on':'');b.prepend(face(id,22));b.onclick=async()=>{chatPeer=id;showPeople();if(links[id])return;note('c',`Looking for ${people[id]}…`);try{await reach(id);note('c','')}catch(e){note('c',String(e))}};f.append(b);
  const r=el('div',undefined,'person'),d=el('div',people[id]),x=el('button','Remove');d.append(el('small',id));r.append(face(id,32),d,x);t.append(r);
  x.onclick=async()=>{await invoke('set_person',{id,name:null});delete people[id];delete links[id];if(chatPeer===id)chatPeer=null;if(aiPeer===id){aiPeer=null;q('#lstat').textContent='Not linked'}showPeople()}})}
/* connect: over Bluetooth by name and ID; by address and code as a backup */
const note=(p,t)=>{const n=q('#'+p+'stat');n.hidden=!t;n.textContent=t};
async function reach(id){if(!links[id])links[id]={via:'bt',target:await invoke('bt_find',{id})};return links[id]}
function linked(p,id,how){shareMe(id);if(p==='c'){chatPeer=id;showPeople()}else{aiPeer=id;q('#lstat').textContent=`Linked to ${people[id]} over ${how} · ${id}`}}
async function connectNearby(p,f,btn){
 if(f.status==='clash'&&!await confirmPerson(f.id,f.name,f.status,''))return;
 btn.disabled=true;btn.textContent='Asking…';note(p,'');
 try{
  /* being visible lets them answer us */
  const h=await startHost();
  const status=await invoke('bt_connect',{device:f.device,id:f.id,name:f.name});
  people[f.id]=f.name;links[f.id]={via:'bt',target:f.device};showPeople();
  if(status==='accepted'){btn.textContent='✓ Accepted';linked(p,f.id,'Bluetooth')}
  else{btn.textContent='Waiting…';waiting[f.id]={p,btn};note(p,`Waiting for ${f.name} to tap Accept.`)}
  if(h.bluetooth!=='on')note(p,'You can send to them, but they cannot reply: '+h.bluetooth)}
 catch(e){btn.disabled=false;btn.textContent='Connect';note(p,String(e))}}
async function search(p){const box=q('#'+p+'list'),btn=q('#'+p+'find');btn.disabled=true;note(p,'');box.textContent='';box.append(el('span','Searching with Bluetooth…','mut'));
 try{const found=await invoke('nearby');box.textContent='';
  if(!found.length)box.append(el('span','Nobody found. Ask them to turn visibility on and stay close.','mut'));
  found.forEach(f=>{const known=f.status==='known',r=el('div',undefined,'person'+(f.status==='clash'?' bad':'')),d=el('div',f.name),b=el('button',known?'✓ Accepted':'Connect',known?'':'p');
   d.append(el('small',f.id+(f.status==='clash'?' · same name as someone you accepted':'')));r.append(face(f.id,32),d,b);b.onclick=()=>connectNearby(p,f,b);box.append(r);
   if(known)links[f.id]={via:'bt',target:f.device}})}
 catch(e){box.textContent='';note(p,String(e))}
 btn.disabled=false}
async function connect(p,target){const code=q('#'+p+'code').value.trim(),say=t=>note(p,t);
 if(!/^\d{6}$/.test(code))return say('Type the six-digit code shown on their device first.');
 if(!target)return say('Enter their address.');say('Checking who that is…');
 try{const r=await invoke('peer_hello',{via:'hot',target,code});
  if(r.status!=='known'&&!await confirmPerson(r.id,r.name,r.status,'Found at that address.'))return say('Not connected.');
  people[r.id]=r.name;links[r.id]={via:'hot',target,code};say(`Connected to ${r.name}.`);linked(p,r.id,'Wi-Fi')}
 catch(e){say(String(e))}}
['c','r'].forEach(p=>{q('#'+p+'find').onclick=()=>search(p);q('#'+p+'go').onclick=()=>connect(p,q('#'+p+'addr').value.trim())});

/* remote AI and chat */
async function deliver(id,op,text){const l=await reach(id);
 try{const r=await invoke('send',{via:l.via,target:l.target,code:l.code||'',to:id,op,text});if(op!=='app')shareMe(id);return r}
 catch(e){if(l.via==='bt'&&!String(e).includes('accept'))delete links[id];throw e}}
/* files are too big for Bluetooth: they go over a shared hotspot or Wi-Fi */
async function wifi(id){const l=await reach(id);if(l.via==='hot')return l;
 return{via:'hot',...await invoke('bt_link',{device:l.target,id})}}
q('#att').onclick=()=>chatPeer?q('#file').click():msg('chat','Pick a person first: tap Find people.');
q('#file').onchange=async e=>{const files=[...e.target.files];e.target.value='';const id=chatPeer;if(!id)return;
 for(const f of files){const d=msg('chat','📄 '+f.name+' — sending…',true).lastChild;try{const l=await wifi(id),rel=await importFile('chat',f);await invoke('send_file',{addr:l.target,code:l.code,to:id,rel});d.textContent=`📄 ${f.name} — sent (${(f.size/1048576).toFixed(2)} MB)`}catch(x){d.textContent=`📄 ${f.name} — ${x}`}}};
qa('form[data-f]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const i=f.querySelector('input'),t=i.value.trim(),k=f.dataset.f;if(!t)return;
 if(k==='ai'){if(!busy){i.value='';ask(t)}return}
 const id=k==='chat'?chatPeer:aiPeer;if(!id)return msg(k,k==='chat'?'Pick a person first: tap Find people.':'Find a device and connect first.');
 i.value='';msg(k,t,true,null,S.id);
 if(k==='chat'){try{await deliver(id,'chat',t)}catch(x){fail(k,x)}return}
 const d=msg('remote','Waiting for the host\u2019s AI…',false,'AI on '+people[id]).lastChild;try{d.textContent=(await deliver(id,'ask',t)).text}catch(x){d.textContent=String(x)}});
listen('net',async e=>{const p=e.payload;
 if(p.kind==='chat'){msg('chat',p.text,false,p.from,p.id);notify(p.from,p.text,3);if(p.reply&&p.peer!=='bluetooth'){links[p.id]={via:'hot',target:p.peer+':'+p.reply.port,code:p.reply.code};chatPeer=p.id;showPeople()}else if(p.peer==='bluetooth'&&!chatPeer){chatPeer=p.id;showPeople()}}
 else if(p.kind==='linked'){const w=waiting[p.id];delete waiting[p.id];
  if(w){w.btn.textContent='✓ Accepted';note(w.p,'');linked(w.p,p.id,'Bluetooth');if(w.p==='c')msg('chat',`${p.from} accepted. You can chat now.`)}
  else reach(p.id).catch(e=>console.warn(e))}
 else if(p.kind==='request'&&p.via==='bluetooth'){if(asked.includes(p.id)||!q('#trust').hidden)return;asked.push(p.id);notify(p.from,'wants to connect',3);
  if(!await confirmPerson(p.id,p.from,p.status,'Nothing is delivered unless you accept.',`${p.from} wants to connect`))return;
  asked=asked.filter(x=>x!==p.id);go(3);note('c',`Connecting back to ${p.from}…`);
  try{const l=await reach(p.id);await invoke('bt_connect',{device:l.target,id:p.id,name:p.from});note('c','');linked('c',p.id,'Bluetooth');msg('chat',`Connected to ${p.from}.`)}
  catch(e){note('c',`Accepted, but could not connect back: ${e} Ask them to tap Connect again.`)}}
 else if(p.kind==='request'){if(asked.includes(p.id)||!q('#trust').hidden)return;asked.push(p.id);
  if(await confirmPerson(p.id,p.from,p.status,'They are trying to send you something.'))msg('chat',`Accepted ${p.from}. Ask them to send it again.`);else setTimeout(()=>asked=asked.filter(x=>x!==p.id),60000)}
 else if(p.kind==='file'){const d=msg('chat',`📄 ${p.name} (saved in Orion/received)`,false,p.from,p.id);notify(p.from,'sent '+p.name,3);if((MIME[ext(p.name)]||'').startsWith('image/')){try{const img=new Image();img.src=await blobUrl('received/'+p.name);d.append(img)}catch(x){console.warn(x)}}}
 else if(p.kind==='ask')msg('chat','asked your AI: '+p.text,false,p.from)});

/* models */
let got={};
function models(){const s=S.settings,L=q('#mlist'),by=id=>S.catalog.find(m=>m.id===id);q('#netstat').textContent=s.internet?'internet on':'internet off';L.innerHTML='';
 const show=(s.choose?S.fits:S.fits.slice(0,1)).slice();S.installed.forEach(i=>{if(by(i)&&!show.includes(i))show.push(i)});
 if(!show.length)L.innerHTML='<div class="card">No listed model fits this device\u2019s memory.</div>';
 const active=S.installed.includes(s.active)?s.active:S.installed[0];
 aiModels(active);
 show.forEach(id=>{const m=by(id),d=document.createElement('div');d.className='card mc';
  d.innerHTML=`<div class="row"><h2>${m.name}</h2>${id===S.fits[0]?'<span class="tag">★ best for this device</span>':''}</div><div class="mut">${m.company}${S.vision.includes(id)?' · 👁 sees pictures':''} · ≈${m.gb} GB download · needs ≈${m.need.toFixed(1)} GB free RAM · huggingface.co/${m.repo}</div>`;
  const r=document.createElement('div');r.className='row';r.style.marginTop='9px';const btn=(t,fn,c)=>{const b=document.createElement('button');b.textContent=t;b.className=c||'';b.onclick=fn;r.append(b)};
  const p=got[id];
  if(p!==undefined){const pct=p.total?Math.floor(p.have/p.total*100):0;d.insertAdjacentHTML('beforeend',`<div class="prog"><i style="width:${pct}%"></i></div><div class="mut">Downloading ${pct}%</div>`);btn('Cancel',()=>invoke('cancel_download'))}
  else if(S.installed.includes(id)){btn(id===active?'✓ In use':'Use',async()=>{await save({active:id});refresh()},id===active?'on':'');btn('Delete',async()=>{await invoke('delete_model',{id});refresh()})}
  else btn(s.internet?'⬇ Download':'Turn on internet to download',()=>s.internet?download(id):go(6),s.internet?'p':'');
  if(errors[id]){const x=document.createElement('div');x.className='mut';x.textContent=errors[id];r.append(x)}
  d.append(r);L.append(d)});
 S.custom.forEach(m=>{const d=el('div',undefined,'card mc'),r=el('div',undefined,'row'),u=el('button',m.id===active?'✓ In use':'Use',m.id===active?'on':''),x=el('button','Delete');
  u.onclick=async()=>{await save({active:m.id});refresh()};x.onclick=async()=>{await invoke('delete_model',{id:m.id});refresh()};r.style.marginTop='9px';r.append(u,x);
  d.append(el('h2',m.name),el('div',`Your model · ${m.gb.toFixed(2)} GB${S.vision.includes(m.id)?' · 👁 sees pictures':''}`,'mut'),r);L.append(d)});
 q('#spec').textContent=`This device: ${S.ram.toFixed(1)} GB RAM, ${S.cpus} CPU threads. About ${S.budget.toFixed(1)} GB is usable for a model; ${S.fits.length} of ${S.catalog.length} fit.`+(s.choose?'':' Auto-pick is on; turn on choosing in Settings to see all that fit.')}
const errors={};
async function download(id){got[id]={have:0,total:0};delete errors[id];models();try{await invoke('download_model',{id})}catch(e){errors[id]=String(e)}delete got[id];refresh()}
listen('download',e=>{const p=e.payload;if(got[p.id]!==undefined){got[p.id]=p;models()}});
async function refresh(){S=await invoke('state');people=S.people;qa('.myid').forEach(x=>x.textContent=S.id);showPeople();q('#tree').textContent='Orion/\n'+S.tree.map(d=>'  '+d.dir+'/'+d.files.map(n=>'\n    '+n).join('')).join('\n')+'\n  settings.json';q('#root').textContent=S.root;models()}
q('#net').onchange=async e=>{await save({internet:e.target.checked});models()};
q('#choose').onchange=async e=>{await save({choose:e.target.checked});models()};
q('#idle').addEventListener('change',e=>save({idle:+e.target.value}));

/* local account: the backend refuses every other command until this succeeds */
function signIn(registered){return new Promise(done=>{const box=q('#auth'),behind=['header','main','nav'].map(s=>q(s));let mode=registered?'in':'up';
 const show=m=>{mode=m;const up=m==='up';q('#atitle').textContent=up?'Create your account':'Welcome back';q('#ahint').textContent=up?'Stored only on this device. There is no password recovery.':'Sign in to open Orion.';
  q('#ago').textContent=up?'Register':'Sign in';q('#apass2').hidden=!up;q('#aerr').textContent='';qa('#atabs button').forEach(b=>b.classList.toggle('on',b.dataset.m===m))};
 qa('#atabs button').forEach(b=>b.onclick=()=>{const m=b.dataset.m;if(m==='up'&&registered){show('in');q('#aerr').textContent='This device already has an account.'}else if(m==='in'&&!registered){show('up');q('#aerr').textContent='No account yet. Register first.'}else show(m)});
 q('#asee').onclick=()=>{const see=q('#apass').type==='password';q('#apass').type=q('#apass2').type=see?'text':'password';q('#asee').textContent=see?'Hide':'Show'};
 behind.forEach(x=>x.inert=true);box.hidden=false;show(mode);
 q('#aform').onsubmit=async e=>{e.preventDefault();const username=q('#auser').value.trim(),password=q('#apass').value,err=q('#aerr'),b=q('#ago');
  if(!username||!password)return err.textContent='Enter a username and password.';
  if(mode==='up'&&password!==q('#apass2').value)return err.textContent='The passwords do not match.';
  b.disabled=true;err.textContent='Checking…';
  try{await invoke(mode==='up'?'register':'login',{username,password});q('#aform').reset();box.hidden=true;behind.forEach(x=>x.inert=false);done()}
  catch(x){err.textContent=String(x)}b.disabled=false}})}
q('#logout').onclick=async()=>{await invoke('logout');location.reload()};

