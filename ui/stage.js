'use strict';
/* Polysphere, Carrom and HV Adventure each run full screen in their own frame.
   This passes their messages to the people you play with. */
const FRAMES={poly:{url:'games/poly.html',turn:'portrait'},carrom:{url:'games/carrom.html',turn:'any'},hv:{url:'games/hv.html',turn:'landscape'}};
let stage=null,picked=new Set();
const turnScreen=mode=>invoke('orient',{mode}).catch(e=>console.warn(e));
function openStage(game){
 if(stage&&stage.game===game)return;
 if(stage)closeStage();
 pauseGame();
 const box=el('div'),f=el('iframe'),say=el('p',undefined,'stagesay');box.id='stage';f.title=GAMES[game]||'Polysphere';f.src=FRAMES[game].url;say.hidden=true;
 f.onload=()=>f.contentWindow.focus();box.append(f,say);document.body.append(box);
 stage={game,box,f,say,ready:false,wait:[]};window.stageOpen=true;
 turnScreen(FRAMES[game].turn);if(game==='hv')bgm.pause()}
function closeStage(){if(!stage)return;stage.box.remove();stage=null;window.stageOpen=false;turnScreen('any');music();warpCheck()}
function post(msg){if(!stage)return;if(stage.ready)stage.f.contentWindow.postMessage(msg,location.origin);else stage.wait.push(msg)}
function stageSay(text){if(!stage)return;const p=q('#pickstat');if(p)p.textContent=text;stage.say.textContent=text;stage.say.hidden=!text||!!p;
 clearTimeout(stage.sayT);stage.sayT=setTimeout(()=>{if(stage)stage.say.hidden=true},6000)}
const playing_=game=>match&&match.started&&match.game===game;
addEventListener('message',e=>{
 if(!stage||e.source!==stage.f.contentWindow)return;const d=e.data;if(!d||d.orion!==1)return;
 if(d.type==='ready'){stage.ready=true;stage.wait.splice(0).forEach(post)}
 else if(d.type==='exit'){const online=match&&match.game===stage.game;closeStage();if(online)quitMatch()}
 else if(d.type==='quit'){if(match&&match.game===stage.game)quitMatch()}
 else if(d.type==='friends')picker(stage.game)
 else if(d.type==='net'){if(!playing_(stage.game)||!d.data)return;
  const host=match.host===S.id,ids=!host?[match.host]:others().filter(p=>d.to==='all'||p.id===d.to).map(p=>p.id);
  /* positions are only worth the newest one, so older ones waiting to go are replaced */
  const f=d.data.k==='s'?'s'+(d.data.id||''):undefined;
  ids.forEach(id=>tell(id,{t:'c',data:d.data,f}).catch(()=>{}))}});
onApp('c',(id,from,d)=>{if(!mine(d)||!match.started||!stage||stage.game!==match.game)return;
 if(id===match.host||(match.host===S.id&&match.players.some(p=>p.id===id)))post({cmd:'net',from:id,data:d.data})});
/* one pilot left a co-op flight that carries on */
onApp('drop',(id,from,d)=>{if(!mine(d)||id!==match.host)return;match.players=match.players.filter(p=>p.id!==d.who);post({cmd:'left',id:d.who,why:String(d.why||'A wingmate left').slice(0,80)})});
function stageStart(){q('.pick')?.remove();stageSay('');
 const s=match.state;if(match.game==='hv')post({cmd:'start',host:match.host===S.id,me:S.id,players:match.players.map(p=>({id:p.id,name:String(p.name).slice(0,24)}))});
 else post({cmd:'start',seats:s.seats,me:s.seats.findIndex(p=>p.id===S.id),host:match.host===S.id})}

/* choosing who to play with, and joining someone over Wi-Fi or a hotspot */
function picker(game){
 if(!stage)return;q('.pick')?.remove();picked=new Set();
 const wrap=el('div',undefined,'pick'),card=el('div',undefined,'card'),who=el('div',undefined,'row'),stat=el('p',undefined,'mut'),send=el('button','Send invite','p'),close=el('button','Close');
 stat.id='pickstat';wrap.append(card);
 const paint=()=>{who.textContent='';const ids=Object.keys(people);
  if(!ids.length)who.append(el('span','Nobody accepted yet. Join them below, or find them in Chat.','mut'));
  ids.forEach(id=>{const b=el('button',people[id],picked.has(id)?'on':'');b.prepend(face(id,22));b.onclick=()=>{picked.has(id)?picked.delete(id):picked.size<3&&picked.add(id);paint()};who.append(b)})};
 send.onclick=()=>invite(game,[...picked]);close.onclick=()=>wrap.remove();
 const more=el('details'),mineAt=el('p','Starting…','mut'),row=el('div',undefined,'row nw'),code=el('input'),addr=el('input'),go_=el('button','Connect');
 code.placeholder='Code';code.className='pin';code.maxLength=6;code.inputMode='numeric';addr.placeholder='Their address';addr.className='addr';row.append(code,addr,go_);
 more.append(el('summary','Same Wi-Fi or hotspot: join by address'),mineAt,row);
 go_.onclick=async()=>{const t=addr.value.trim(),c=code.value.trim();if(!t||!/^\d{6}$/.test(c))return stageSay('Type their address and six-digit code.');
  stageSay('Checking who that is…');
  try{const r=await invoke('peer_hello',{via:'hot',target:t,code:c});
   if(r.status!=='known'&&!await confirmPerson(r.id,r.name,r.status,'Found at that address.'))return stageSay('Not connected.');
   people[r.id]=r.name;links[r.id]={via:'hot',target:t,code:c};showPeople();linked('c',r.id,'Wi-Fi');picked.add(r.id);paint();
   stageSay(`Connected to ${r.name}. Send the invite. If they are asked to accept you first, send it once more.`)}
  catch(x){stageSay(String(x))}};
 const btns=el('div',undefined,'row');btns.append(send,close);
 card.append(el('h2',game==='hv'?'Fly together':'Play with friends'),el('p','Pick up to three people.','mut'),who,more,btns,stat);
 stage.box.append(wrap);paint();
 startHost().then(h=>mineAt.textContent=`Yours: ${h.addr} · code ${h.code}`).catch(x=>mineAt.textContent=String(x))}

/* the Play slide buttons, and HV Adventure's daily warp charge */
qa('#arcade button').forEach(b=>b.onclick=()=>{if(match&&STAGE.includes(match.game)&&match.game!==b.dataset.game)return;if(match&&!STAGE.includes(match.game))return status('Finish the current game first (Exit).');openStage(b.dataset.game)});
let warpDay=0;
function warpCheck(){
 const line=q('#warpline');if(!HVWarp.read()){line.textContent='Space flight · warp once a day';return}
 const w=HVWarp.tick(),today=HVWarp.today();line.textContent=w.n?`🌀 ${w.n} warp charge${w.n>1?'s':''} ready`:'Warp drive recharges tomorrow';
 let told=0;try{told=+localStorage.getItem('hv.warp.told')||0}catch(e){}
 if(today>told&&told&&w.n)notify('Warp drive replenished',`${w.n} charge${w.n>1?'s':''} ready in HV Adventure`,4);
 if(today>told)try{localStorage.setItem('hv.warp.told',today)}catch(e){}
 /* phones also get a reminder tomorrow morning, even with Orion closed */
 if(warpDay!==today&&S&&S.mobile){warpDay=today;invoke('notify_at',{title:'Warp drive replenished',body:'A new warp charge is waiting in HV Adventure',inMs:Math.round(HVWarp.msLeft()+9*3600e3)}).catch(e=>console.warn(e))}}
function stageStartUp(){warpCheck();setInterval(warpCheck,60000)}
