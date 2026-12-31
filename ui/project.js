'use strict';
/* Project slide: boards over Bluetooth, a folder per project, graphs, video, and
   the loaded model explaining what the numbers say */
const projects={};          /* name -> {devices, series, last, log, note, auto} */
let openName=null,dirty=new Set(),redraw=false;
const linkUp={},retry={};     /* device id -> connected; reconnect timers */
const usersOf=id=>Object.keys(projects).filter(n=>projects[n].devices.some(d=>d.id===id));
const isWanted=id=>usersOf(id).some(n=>projects[n].devices.some(d=>d.id===id&&d.on));
const deviceName=id=>{for(const n of usersOf(id))return projects[n].devices.find(d=>d.id===id).name;return id};

/* ---------- connections: on by default, and they stay on ---------- */
function connectBoard(id){clearTimeout(retry[id]?.timer);if(!isWanted(id))return;
 invoke('board_open',{id}).catch(e=>boardState({id,on:false,why:String(e)}))}
function boardState({id,on,why}){const was=linkUp[id]?.on;linkUp[id]={on,why};
 if(on){retry[id]={wait:5000};if(!was)notify('Board connected',deviceName(id),1)}
 else if(isWanted(id)){if(was)notify('Board lost',deviceName(id),1);const r=retry[id]||={wait:5000};clearTimeout(r.timer);r.timer=setTimeout(()=>connectBoard(id),r.wait);r.wait=Math.min(r.wait*2,60000)}
 redraw=true}
listen('board-state',e=>boardState(e.payload));
function stopBoard(id){clearTimeout(retry[id]?.timer);delete linkUp[id];invoke('board_close',{id}).catch(e=>console.warn(e))}

/* a line may be JSON, name:value pairs, or plain numbers */
function parseLine(line){try{const o=JSON.parse(line);if(o&&typeof o==='object'&&!Array.isArray(o))return o;if(typeof o==='number')return{value:o}}catch(e){}
 const out={};line.split(/[,;\t]/).forEach((part,i)=>{const m=part.match(/^\s*([^:=]{1,24})[:=]\s*(-?\d+(\.\d+)?)/);if(m)out[m[1].trim()]=+m[2];else if(part.trim()!==''&&!isNaN(part))out['v'+(i+1)]=+part});return out}
listen('board',e=>{const{id,line}=e.payload,o=parseLine(String(line).slice(0,600)),now=Date.now();if(!linkUp[id]?.on)linkUp[id]={on:true};
 for(const n of usersOf(id)){const p=projects[n],series=p.series[id]||={},last=p.last[id]||={};
  for(const[k,v]of Object.entries(o).slice(0,16)){const key=String(k).slice(0,24);
   if(key==='video'){if(typeof v==='string'&&p.video?.[id]!==v){(p.video||={})[id]=v.slice(0,200);notify('Video available',deviceName(id),1)}continue}
   if(typeof v==='number'&&isFinite(v)){(series[key]||=[]).push([now,v]);if(series[key].length>300)series[key].shift();last[key]=v}
   else if(typeof v==='string'||typeof v==='boolean')last[key]=String(v).slice(0,40)}
  p.log.push(`${new Date(now).toLocaleTimeString()} ${deviceName(id)}: ${line}`.slice(0,200));if(p.log.length>100)p.log.shift();
  dirty.add(n);p.fresh=true;if(n===openName)redraw=true}});

/* ---------- folders ---------- */
const saveProject=n=>invoke('project_save',{name:n,data:JSON.stringify({...projects[n],fresh:undefined,thinking:undefined})}).catch(e=>console.warn(e));
setInterval(()=>{dirty.forEach(saveProject);dirty.clear()},10000);
function showFolders(){const box=q('#pfolders');box.textContent='';const names=Object.keys(projects).sort();
 if(!names.length)return box.append(el('p','No projects yet.','mut'));
 const g=el('div',undefined,'folders');names.forEach(n=>{const p=projects[n],b=el('button',n),up=p.devices.filter(d=>linkUp[d.id]?.on).length;
  b.prepend(el('i','📁'));b.append(el('small',`${up}/${p.devices.length} live`,'mut'));b.onclick=()=>openProject(n);g.append(b)});box.append(g)}

/* ---------- starting: name, board, code for it, then find it ---------- */
function wizard(into){const w=q('#pwiz');w.hidden=false;w.textContent='';
 const name=el('input');name.type='text';name.placeholder='Project name';name.maxLength=40;name.value=into||'';name.disabled=!!into;
 const kind=el('select');Object.keys(BOARDS).forEach(k=>kind.append(el('option',k)));
 const help=el('p','','mut'),det=el('details'),pre=el('pre',undefined,'code'),copy=el('button','Copy code'),find=el('button','Find boards','p'),cancel=el('button','Cancel'),note_=el('p','','mut'),list=el('div');
 det.append(el('summary','Code to put on the board'),copy,pre);
 const show=()=>{const b=BOARDS[kind.value];help.textContent=b.how;det.hidden=!b.code;pre.textContent=b.code};kind.onchange=show;show();
 copy.onclick=()=>navigator.clipboard.writeText(pre.textContent).then(()=>copy.textContent='Copied',()=>copy.textContent='Select the text to copy');
 const row=el('div',undefined,'row');row.append(find,cancel);
 cancel.onclick=()=>w.hidden=true;
 find.onclick=async()=>{const n=name.value.trim().replace(/[^\p{L}\p{N} _.-]/gu,'').replace(/^\.+|\.+$/g,'');if(!n)return note_.textContent='Give the project a name first.';
  find.disabled=true;note_.textContent='Looking over Bluetooth…';list.textContent='';
  try{const found=await invoke('board_scan');note_.textContent=found.length?'Add as many as you like.':'No boards found. Power one on with the code loaded, keep it close, and try again.';
   found.forEach(d=>{const r=el('div',undefined,'person'),t=el('div',d.name),a=el('button','Add','p');t.append(el('small',`${d.link==='classic'?'Classic Bluetooth':'BLE'} · ${d.id}`));r.append(t,a);list.append(r);
    a.onclick=()=>{const p=projects[n]||={devices:[],series:{},last:{},log:[],note:'',auto:true};
     if(!p.devices.some(x=>x.id===d.id))p.devices.push({id:d.id,name:d.name,link:d.link,board:kind.value,on:true});
     a.textContent='✓ Added';a.disabled=true;saveProject(n);connectBoard(d.id);showFolders();open_.hidden=false;open_.onclick=()=>{w.hidden=true;openProject(n)}}})}
  catch(e){note_.textContent=String(e)}find.disabled=false};
 const open_=el('button','Open project','p');open_.hidden=true;
 w.append(el('h3',into?'Add a board':'New project'),name,kind,help,det,row,note_,list,open_);
 [kind,help,det,row].forEach(x=>x.style.marginTop='9px');w.scrollIntoView({block:'nearest'})}
q('#pstart').onclick=()=>wizard('');

/* ---------- inside a folder ---------- */
let V=null;   /* the parts of the open view that are redrawn */
const videos={};
function stopVideos(){Object.keys(videos).forEach(url=>{invoke('cam_stop',{url});delete videos[url]})}
listen('cam',e=>{const{url,jpeg,ended}=e.payload,v=videos[url];if(!v)return;if(jpeg){v.img.src='data:image/jpeg;base64,'+jpeg;v.note.textContent='Live'}else v.note.textContent='Video stopped. '+(ended||'')});
function openProject(n){openName=n;const p=projects[n],v=q('#pview');q('#phome').hidden=true;v.hidden=false;v.textContent='';stopVideos();
 const head=el('div',undefined,'card'),top=el('div',undefined,'row'),back=el('button','← Projects'),add=el('button','＋ Board'),del=el('button','Delete'),devs=el('div');
 top.append(back,el('h2','📁 '+n),el('span',undefined,'sp'),add,del);head.append(top,devs);
 back.onclick=closeProject;add.onclick=()=>{closeProject();wizard(n)};
 del.onclick=()=>{if(del.textContent!=='Tap again to delete')return del.textContent='Tap again to delete';const ids=p.devices.map(d=>d.id);delete projects[n];dirty.delete(n);ids.filter(i=>!isWanted(i)).forEach(stopBoard);invoke('project_delete',{name:n}).catch(e=>console.warn(e));closeProject()};
 const ai=el('div',undefined,'card'),arow=el('div',undefined,'row'),now=el('button','Explain now','p'),auto=el('label',undefined,'sw2'),box=el('input'),say=el('p',p.note||'The model’s reading of your data appears here.');
 box.type='checkbox';box.checked=p.auto;box.onchange=()=>{p.auto=box.checked;dirty.add(n)};auto.append(box,el('span','Keep reading new data'));now.onclick=()=>explain(n,true);arow.append(el('h3','What the model sees'),el('span',undefined,'sp'),now);ai.append(arow,say,auto);
 const vids=el('div'),charts=el('div'),raw=el('div',undefined,'card'),log=el('div',undefined,'log');raw.append(el('h3','Raw lines'),log);
 v.append(head,vids,ai,charts,raw);V={n,devs,say,vids,charts,log,lastDevs:''};redraw=true;render()}
function closeProject(){openName=null;V=null;stopVideos();q('#pview').hidden=true;q('#phome').hidden=false;showFolders()}
function chart(points){const c=document.createElement('canvas');c.className='graph';c.width=600;c.height=120;const g=c.getContext('2d'),ys=points.map(p=>p[1]),lo=Math.min(...ys),hi=Math.max(...ys),span=hi-lo||1,t0=points[0][0],dt=points[points.length-1][0]-t0||1;
 g.strokeStyle=css('--a');g.lineWidth=3;g.lineJoin='round';g.beginPath();points.forEach(([t,y],i)=>{const x=6+(t-t0)/dt*588,py=104-(y-lo)/span*86;i?g.lineTo(x,py):g.moveTo(x,py)});g.stroke();
 g.fillStyle=css('--deckink');g.font='16px monospace';g.fillText(String(+hi.toFixed(2)),6,14);g.fillText(String(+lo.toFixed(2)),6,118);return c}
function render(){if(!V)return;const p=projects[V.n];if(!p)return;
 const state=p.devices.map(d=>[d.id,d.on,linkUp[d.id]?.on,linkUp[d.id]?.why]).join('|');
 if(state!==V.lastDevs){V.lastDevs=state;V.devs.textContent='';p.devices.forEach(d=>{const s=linkUp[d.id],r=el('div',undefined,'person'),t=el('div',d.name),sw=el('button',d.on?'On':'Off',d.on?'on':''),x=el('button','✕');
   t.append(el('small',!d.on?'Switched off':s?.on?'Connected':s?.why?'Retrying: '+s.why:'Connecting…'));r.append(el('span',undefined,'dot'+(d.on&&s?.on?' on':'')),t,sw,x);V.devs.append(r);
   sw.onclick=()=>{d.on=!d.on;dirty.add(V.n);if(d.on)connectBoard(d.id);else if(!isWanted(d.id))stopBoard(d.id);redraw=true};
   x.onclick=()=>{p.devices=p.devices.filter(y=>y.id!==d.id);delete p.series[d.id];delete p.last[d.id];if(p.video)delete p.video[d.id];dirty.add(V.n);if(!isWanted(d.id))stopBoard(d.id);redraw=true}})}
 /* video pops up by itself when a board says where its camera is */
 for(const d of p.devices){const url=p.video?.[d.id];if(!url||videos[url])continue;const card=el('div',undefined,'card'),img=el('img',undefined,'video'),note_=el('p','Connecting to the camera…','mut'),again=el('button','Restart video');
  card.append(el('h3','Video · '+d.name),img,note_,again);V.vids.append(card);videos[url]={img,note:note_};
  const start=()=>invoke('cam_start',{url}).catch(e=>note_.textContent=String(e));again.onclick=start;start()}
 V.charts.textContent='';
 for(const d of p.devices){const last=p.last[d.id];if(!last)continue;const card=el('div',undefined,'card'),g=el('div',undefined,'gauges');card.append(el('h3',d.name),g);
  Object.entries(last).forEach(([k,v])=>{const c=el('div',undefined,'gauge');c.append(el('b',typeof v==='number'?String(+v.toFixed(2)):v),el('span',k,'mut'));g.append(c)});
  Object.entries(p.series[d.id]||{}).forEach(([k,pts])=>{if(pts.length>1){const s=el('p',k,'mut');s.style.marginTop='9px';card.append(s,chart(pts))}});V.charts.append(card)}
 V.log.textContent=p.log.slice(-30).join('\n');V.log.scrollTop=V.log.scrollHeight;V.say.textContent=p.note||V.say.textContent}
setInterval(()=>{if(redraw&&openName&&page===1){redraw=false;render()}},700);
const projectDraw=()=>{redraw=true};

/* the loaded model reads a summary of the numbers, never the whole history */
function summary(p){return p.devices.map(d=>{const s=Object.entries(p.series[d.id]||{}).map(([k,pts])=>{const y=pts.slice(-60).map(x=>x[1]),avg=y.reduce((a,b)=>a+b,0)/y.length;
  return `${k}: now ${y[y.length-1]}, average ${avg.toFixed(2)}, lowest ${Math.min(...y)}, highest ${Math.max(...y)}, ${y.length} readings`});return s.length?`Board "${d.name}": ${s.join('; ')}`:''}).filter(Boolean).join('\n')}
async function explain(n,asked){const p=projects[n];if(!p||p.thinking||busy)return;const data=summary(p);
 if(!data){if(asked&&V)V.say.textContent='No numbers have arrived yet.';return}
 if(!S.installed.length){if(V)V.say.textContent='Download or add a model to have the data explained.';return}
 p.thinking=true;p.fresh=false;if(V&&V.n===n&&(asked||!p.note))V.say.textContent='Reading the data…';
 try{const r=await invoke('ask',{text:`These are live sensor readings from my project "${n}". In at most four short sentences, say what they show and point out anything unusual. Do not invent units or values.\n${data}`.slice(0,3500),keep:false});
  p.note=visible(r);dirty.add(n);if(openName===n)redraw=true}
 catch(e){if(V&&V.n===n)V.say.textContent=String(e)}p.thinking=false}
/* only for the folder on screen: the model is slow and uses battery */
setInterval(()=>{const p=openName&&projects[openName];if(p&&p.auto&&p.fresh&&page===1&&!document.hidden)explain(openName,false)},45000);

async function projectStart(){for(const n of await invoke('projects').catch(()=>[])){try{const p=JSON.parse(await invoke('project_load',{name:n}));projects[n]={devices:[],series:{},last:{},log:[],note:'',auto:true,...p}}catch(e){console.warn(n,e)}}
 showFolders();[...new Set(Object.values(projects).flatMap(p=>p.devices.filter(d=>d.on).map(d=>d.id)))].forEach(connectBoard);
 setInterval(()=>{if(!openName&&page===1&&q('#pwiz').hidden)showFolders()},3000)}
