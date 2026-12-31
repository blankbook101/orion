'use strict';
/* AI slide: pick a model, add your own GGUF, past chats, and what the camera sees */
let activeModel='';
const modelName=id=>(S.catalog.find(m=>m.id===id)||S.custom.find(m=>m.id===id)||{name:id}).name;
function aiModels(active){activeModel=active||'';const s=q('#msel');s.textContent='';
 if(!S.installed.length){const o=el('option','No model yet: download one in Models');o.value='';s.append(o)}
 S.installed.forEach(id=>{const o=el('option',(S.vision.includes(id)?'👁 ':'')+modelName(id));o.value=id;s.append(o)});s.value=activeModel;
 q('#modelline').textContent=activeModel?(S.vision.includes(activeModel)?'This model can see: turn on Vision to show it things.':''):'No model installed. Download one in Models, or add your own GGUF.';
 if(vis)visionNote()}
q('#msel').onchange=async e=>{if(!e.target.value)return;await save({active:e.target.value});refresh()};
function visionNote(){q('#vnote').textContent=S.vision.includes(activeModel)?'Camera live. What it sees is sent with your next question.':'Camera live, but this model reads text only. Pick a model marked 👁 (for example SmolVLM in Models).'}
/* one frame from the live camera, small enough for a vision model */
function grabView(){const v=q('#cam');if(!vis||!S.vision.includes(activeModel)||!v.videoWidth)return null;
 const k=Math.min(1,512/v.videoWidth),c=document.createElement('canvas');c.width=v.videoWidth*k;c.height=v.videoHeight*k;c.getContext('2d').drawImage(v,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.85).split(',')[1]}

/* your own model files, copied into the Orion folder a piece at a time */
q('#gadd').onclick=()=>q('#gfile').click();
q('#gfile').onchange=async e=>{const files=[...e.target.files];e.target.value='';if(!files.length)return;const box=q('#gprog');box.hidden=false;
 const eyes=files.find(f=>/mmproj/i.test(f.name)),model=files.find(f=>f!==eyes);
 try{if(!model&&!activeModel.startsWith('file:'))throw'Choose the model file together with its mmproj file, or select your own model first.';
  const name=model?model.name.replace(/\.gguf$/i,''):activeModel.slice(5);let id='';
  for(const [file,kind] of [[model,'model'],[eyes,'mmproj']]){if(!file)continue;const step=8<<20;
   for(let at=0;at<file.size;at+=step){box.textContent=`Copying ${file.name}: ${Math.floor(at/file.size*100)}%`;
    id=await invoke('model_chunk',new Uint8Array(await file.slice(at,at+step).arrayBuffer()),{headers:{'x-name':encodeURIComponent(name),'x-kind':kind,'x-offset':String(at),'x-total':String(file.size)}})}}
  box.hidden=true;await save({active:id});await refresh();notify('Model added',name,0)}
 catch(x){box.textContent=String(x)}};

/* past chats */
function showTurns(turns){const l=q('#ai');l.textContent='';turns.forEach(([who,text])=>msg('ai',who==='user'?text:visible(text),who==='user'));
 if(!turns.length)msg('ai','New chat. Ask me something.')}
async function showChats(){const list=await invoke('ai_chats'),box=q('#hlist');box.textContent='';
 if(!list.length)box.append(el('p','No past chats yet.','mut'));
 list.forEach(c=>{const r=el('div',undefined,'person'),d=el('div',c.title||'Chat'),o=el('button','Open','p'),x=el('button','Delete');r.append(d,o,x);box.append(r);
  o.onclick=async()=>{if(busy)return;showTurns(await invoke('ai_open',{id:c.id}));q('#hbox').hidden=true};
  x.onclick=async()=>{await invoke('ai_delete',{id:c.id});showChats()}})}
q('#hist').onclick=()=>{const b=q('#hbox');b.hidden=!b.hidden;if(!b.hidden)showChats()};
q('#newchat').onclick=async()=>{if(busy)return;await invoke('ai_open',{id:''});q('#hbox').hidden=true;showTurns([])};
function aiStart(){}
