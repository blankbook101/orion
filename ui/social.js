'use strict';
/* profile pictures, notifications, and the app messages devices send each other */
let DATA={avatars:{},scores:{},tetris:null,notes:[],unread:0},dataT=null;
function keep(){clearTimeout(dataT);dataT=setTimeout(()=>invoke('data_save',{data:DATA}).catch(e=>console.warn(e)),400)}

/* every device gets its own little pixel face, made from its ID */
const faces={};
function identicon(id){if(faces[id])return faces[id];let h=2166136261;for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;
 const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),hue=h%360;
 g.fillStyle=`hsl(${(hue+180)%360} 55% 88%)`;g.fillRect(0,0,64,64);g.fillStyle=`hsl(${hue} 75% 42%)`;
 /* a mirrored 5x5 pattern: each cell gets its own well-mixed bit */
 for(let x=0;x<3;x++)for(let y=0;y<5;y++){let v=Math.imul(h^(x*5+y+1),2654435761)>>>0;v=Math.imul(v^(v>>>15),2246822519)>>>0;
  if(v>>>31||(x===2&&y===2)){g.fillRect(12+x*8,12+y*8,8,8);g.fillRect(12+(4-x)*8,12+y*8,8,8)}}
 return faces[id]=c.toDataURL()}
const goodPicture=s=>typeof s==='string'&&s.length<9000&&/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s);
const faceSrc=id=>(S&&id===S.id?S.settings.avatar:DATA.avatars[id])||identicon(id);
function face(id,size){const i=document.createElement('img');i.className='face';i.alt='';i.dataset.face=id;i.src=faceSrc(id);if(size)i.style.setProperty('--s',size+'px');return i}
const refreshFaces=()=>qa('img[data-face]').forEach(i=>i.src=faceSrc(i.dataset.face));
function showMyFace(){const b=q('#myface');b.textContent='';b.append(face(S.id,56))}
q('#pfp').onclick=()=>q('#pfile').click();
q('#pfpd').onclick=()=>setAvatar('');
q('#pfile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const url=URL.createObjectURL(f),i=new Image();
 i.onload=()=>{const c=document.createElement('canvas');c.width=c.height=72;const s=Math.min(i.width,i.height);c.getContext('2d').drawImage(i,(i.width-s)/2,(i.height-s)/2,s,s,0,0,72,72);
  let q_=.85,out=c.toDataURL('image/jpeg',q_);while(out.length>8000&&q_>.3)out=c.toDataURL('image/jpeg',q_-=.1);URL.revokeObjectURL(url);setAvatar(out)};
 i.onerror=()=>{URL.revokeObjectURL(url);notify('Picture','That image could not be read')};i.src=url};
async function setAvatar(v){await save({avatar:v});showMyFace();refreshFaces();Object.keys(links).forEach(id=>{delete shared[id];shareMe(id)})}

/* messages between devices, one at a time per person so game moves stay in order */
const queues={},handlers={},pending={};
const onApp=(type,fn)=>handlers[type]=fn;
/* Bluetooth is slow, so a newer score or board replaces one still waiting to go */
function sendApp(id,data){const fresh=data.t==='s'||!!data.f||(data.t==='g'&&data.move.score!==undefined&&!data.move.over);
 const key=fresh?id+data.t+(data.f||'')+data.m:null;if(key&&pending[key]){pending[key].data=data;return pending[key].run}
 const item={data},run=(queues[id]||Promise.resolve()).catch(()=>{}).then(()=>{if(key&&pending[key]===item)delete pending[key];return deliver(id,'app',JSON.stringify(item.data))});
 if(key){item.run=run;pending[key]=item}queues[id]=run;return run}
const shared={};
/* my picture and best score, when we connect */
function shareMe(id){if(!S||!links[id]||shared[id])return;shared[id]=true;
 sendApp(id,{t:'av',img:S.settings.avatar||'',best:myBest(),back:true}).catch(e=>{delete shared[id];console.warn(e)})}
listen('net',e=>{const p=e.payload;if(p.kind!=='app')return;let d;try{d=JSON.parse(p.text)}catch(x){return}
 if(p.reply&&p.peer!=='bluetooth')links[p.id]={via:'hot',target:p.peer+':'+p.reply.port,code:p.reply.code};
 people[p.id]=people[p.id]||p.from;if(handlers[d.t])handlers[d.t](p.id,p.from,d)});
onApp('av',(id,from,d)=>{if(goodPicture(d.img))DATA.avatars[id]=d.img;else delete DATA.avatars[id];keep();refreshFaces();scoreFrom(id,from,d.best);
 if(d.back)sendApp(id,{t:'lb',img:S.settings.avatar||'',best:myBest()}).catch(e=>console.warn(e))});

/* notifications: a banner and a list inside Orion, plus a system one when you are elsewhere */
let toastT;
function notify(title,body,slide){const n={title:String(title).slice(0,48),body:String(body).slice(0,160),at:Date.now(),slide};
 DATA.notes.unshift(n);DATA.notes.length=Math.min(DATA.notes.length,40);DATA.unread=Math.min(DATA.unread+1,99);keep();showNotes();
 const t=q('#toast');t.textContent='';t.append(el('b',n.title),el('div',n.body));t.hidden=false;t.onclick=()=>{t.hidden=true;if(slide!==undefined)go(slide)};
 clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,4500);
 if(document.hidden||!document.hasFocus())invoke('notify',{title:n.title,body:n.body}).catch(e=>console.warn(e))}
function showNotes(){const b=q('#nbadge');b.hidden=!DATA.unread;b.textContent=DATA.unread;const l=q('#nlist');l.textContent='';
 if(!DATA.notes.length)l.append(el('p','Nothing yet.','mut'));
 DATA.notes.forEach(n=>{const r=el('div',undefined,'person'),d=el('div',n.title);d.append(el('small',n.body+' · '+new Date(n.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})));r.append(d);
  r.onclick=()=>{q('#notes').hidden=true;if(n.slide!==undefined)go(n.slide)};l.append(r)})}
q('#bell').onclick=()=>{const p=q('#notes');p.hidden=!p.hidden;if(!p.hidden){DATA.unread=0;keep();showNotes()}};
q('#nclear').onclick=()=>{DATA.notes=[];DATA.unread=0;keep();showNotes();q('#notes').hidden=true};
addEventListener('pointerdown',e=>{if(!e.target.closest('#notes,#bell'))q('#notes').hidden=true});

async function socialStart(){const d=await invoke('data_load').catch(()=>({}));DATA={...DATA,...d};showMyFace();refreshFaces();showPeople();showNotes()}
