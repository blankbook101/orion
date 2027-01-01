'use strict';
/* Play slide: endless Tetris, a shared leaderboard, and games against friends */
const C=q('#tet').getContext('2d'),GOLD=['#c99a14','#e6bd3d','#a87b08','#d8ac28','#8f6a06','#f0cf66','#b98a10'],SH=['1111','11/11','010/111','100/111','001/111','011/110','110/011'].map(s=>s.split('/').map(r=>[...r].map(Number))),COL=['#ffb300','#ffd966','#ff6a00','#ff8f3d','#d8a21b','#fff0b8','#e0480a'];
/* state: 'idle' before Start, 'run', 'pause', 'over' */
const T={state:'idle',score:0,lines:0,g:null,p:null,last:0,acc:0,bag:[]};
const empty=()=>Array.from({length:20},()=>Array(10).fill(0));
const gameRunning=()=>T.state==='run'||!!window.stageOpen;
function spawn(){if(!T.bag.length)T.bag=[0,1,2,3,4,5,6].sort(()=>Math.random()-.5);const i=T.bag.pop();T.p={m:SH[i],c:i+1,x:3,y:0};if(hit(T.p))eliminated()}
const hit=(p,m=p.m,x=p.x,y=p.y)=>m.some((r,j)=>r.some((v,i)=>v&&(x+i<0||x+i>9||y+j>19||T.g[y+j][x+i])));
const move=(dx,dy)=>hit(T.p,T.p.m,T.p.x+dx,T.p.y+dy)?false:(T.p.x+=dx,T.p.y+=dy,true);
function lock(){T.p.m.forEach((r,j)=>r.forEach((v,i)=>{if(v)T.g[T.p.y+j][T.p.x+i]=T.p.c}));let n=0;T.g=T.g.filter(r=>r.some(v=>!v)||!++n);while(T.g.length<20)T.g.unshift(Array(10).fill(0));T.lines+=n;T.score+=[0,100,300,500,800][n]*level();spawn()}
const level=()=>1+Math.floor(T.lines/10);
function key(k){if(T.state!=='run')return;if(k==='l')move(-1,0);if(k==='r')move(1,0);if(k==='d'){if(move(0,1))T.score++;else lock()}if(k==='s'){while(move(0,1))T.score+=2;lock()}
 if(k==='u'){const m=T.p.m[0].map((_,i)=>T.p.m.map(r=>r[i]).reverse());for(const d of[0,-1,1,-2,2])if(!hit(T.p,m,T.p.x+d)){T.p.m=m;T.p.x+=d;break}}draw()}
const palette=()=>document.body.dataset.t[1]==='g'?GOLD:COL;
function cell(x,y,c){C.fillStyle=palette()[c-1];C.fillRect(x*30+1.5,y*30+1.5,27,27);C.fillStyle='#ffffff44';C.fillRect(x*30+4,y*30+4,21,5)}
function draw(){C.clearRect(0,0,300,600);if(!T.g)return;T.g.forEach((r,j)=>r.forEach((v,i)=>v&&cell(i,j,v)));
 if(T.p&&T.state!=='over'){let gy=T.p.y;while(!hit(T.p,T.p.m,T.p.x,gy+1))gy++;
  T.p.m.forEach((r,j)=>r.forEach((v,i)=>{if(v){C.strokeStyle=css('--a');C.strokeRect((T.p.x+i)*30+3,(gy+j)*30+3,24,24);cell(T.p.x+i,T.p.y+j,T.p.c)}}))}
 if(T.state!=='run'){C.fillStyle=css('--a');C.font='bold 30px system-ui';C.textAlign='center';C.fillText({idle:'Press Start',pause:'Paused',over:'Game over'}[T.state],150,290);C.textAlign='left'}
 q('#score').textContent=T.score;q('#lines').textContent=T.lines;q('#lvl').textContent=level()}
function loop(now){if(T.state!=='run')return;T.acc+=Math.min(now-T.last,100);T.last=now;if(T.acc>Math.max(90,800-(level()-1)*65)){T.acc=0;if(!move(0,1))lock()}draw();requestAnimationFrame(loop)}
function buttons(){const s=T.state;q('#gstart').disabled=s==='run'||s==='pause';q('#gpause').disabled=s!=='run';q('#gcont').disabled=s!=='pause';q('#gexit').disabled=s==='idle'&&!match}
function setState(s){T.state=s;buttons();draw();if(s==='run'){T.last=performance.now();requestAnimationFrame(loop);music()}}
function reset(){T.g=empty();T.bag=[];T.score=T.lines=T.acc=0;T.state='idle';spawn()}
/* a solo game stays paused, even across restarts, until you lose or press Exit */
function stash(){if(match)return;DATA.tetris=T.state==='run'||T.state==='pause'?{g:T.g,p:T.p,bag:T.bag,score:T.score,lines:T.lines}:null;keep()}
function pauseGame(){if(T.state!=='run')return;setState('pause');stash()}
function eliminated(){T.state='over';if(!match){record(T.score);DATA.tetris=null;keep()}else tetrisReport(true);buttons();draw()}
q('#gstart').onclick=()=>{if(match){if(match.over||T.state!=='idle')return}else reset();setState('run')};
q('#gpause').onclick=pauseGame;
q('#gcont').onclick=()=>{if(T.state==='pause')setState('run')};
q('#gexit').onclick=()=>{if(match)return quitMatch();record(T.score);reset();DATA.tetris=null;keep();setState('idle')};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseGame()});

/* touch and mouse: drag sideways to move, tap to turn, flick down to drop */
{const cv=q('#tet');let at=null;
 cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);at={x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,t:performance.now(),moved:false}});
 cv.addEventListener('pointermove',e=>{if(!at)return;const step=cv.clientWidth/10;
  while(e.clientX-at.x>=step){key('r');at.x+=step;at.moved=true}while(at.x-e.clientX>=step){key('l');at.x-=step;at.moved=true}
  /* slow drags move down a row at a time; a quick flick is left for release */
  if(performance.now()-at.t>250)while(e.clientY-at.y>=step){key('d');at.y+=step;at.moved=true}});
 cv.addEventListener('pointerup',e=>{if(!at)return;const dx=e.clientX-at.x0,dy=e.clientY-at.y0,quick=performance.now()-at.t<=300;
  if(quick&&dy>cv.clientWidth/5&&dy>Math.abs(dx))key('s');else if(!at.moved&&Math.hypot(dx,dy)<10)key('u');at=null});
 cv.addEventListener('pointercancel',()=>at=null)}
addEventListener('keydown',e=>{if(!q('#ss').classList.contains('off')){if(!loading&&(e.key==='Escape'||!(playing||noLogo||e.key==='Tab'||e.target.closest('#sstools'))))hideSS();return}
 if(window.stageOpen||page!==4||/INPUT|SELECT/.test(e.target.tagName))return;if(e.key==='p'||e.key==='P')return T.state==='run'?pauseGame():q('#gcont').click();
 const k={ArrowLeft:'l',ArrowRight:'r',ArrowUp:'u',ArrowDown:'d',' ':'s'}[e.key];if(k){e.preventDefault();key(k)}});

/* leaderboard: each device shares its own best with the people it connects to */
const myBest=()=>(S&&DATA.scores[S.id]||{}).best||0;
function record(score){if(!S||score<=myBest())return;DATA.scores[S.id]={name:user,best:score};keep();showBoard();Object.keys(links).forEach(id=>sendApp(id,{t:'lb',best:score}).catch(e=>console.warn(e)))}
function scoreFrom(id,name,best){best=Math.floor(+best);if(!(best>0&&best<1e9))return showBoard();
 const before=(DATA.scores[id]||{}).best||0;DATA.scores[id]={name,best:Math.max(best,before)};keep();showBoard();
 if(best>before&&best>myBest()&&myBest())notify('Leaderboard',`${name} is ahead of you with ${best}`,4)}
onApp('lb',(id,from,d)=>{if(goodPicture(d.img)){DATA.avatars[id]=d.img;keep();refreshFaces()}scoreFrom(id,from,d.best)});
function showBoard(){const b=q('#board');b.textContent='';if(!S)return;
 const all={...DATA.scores,[S.id]:{name:user,best:myBest()}};
 Object.entries(all).sort((a,c)=>c[1].best-a[1].best).forEach(([id,v],i)=>{const r=el('div',undefined,'rank'+(id===S.id?' me':''));r.append(el('b',String(i+1)),face(id,28),el('span',v.name),el('b',String(v.best)));b.append(r)})}

/* ---------- games with friends ----------
   The one who invites is the referee: everyone else sends moves to them and
   they send the state back, so two teams never disagree. */
let match=null,invited=new Set();
const GAMES={tetris:'Tetris',ttt:'Tic-tac-toe',rps:'Rock paper scissors',carrom:'Carrom',hv:'HV Adventure'};
/* these two run full screen and take one to three friends */
const STAGE=['carrom','hv'];
const status=t=>{q('#gstatus').textContent=t;window.stageSay?.(t)};
function showWho(){const box=q('#gwho');box.textContent='';const ids=Object.keys(people);invited=new Set([...invited].filter(i=>ids.includes(i)));
 if(!ids.length)box.append(el('span','Accept someone in Chat first, then invite them here.','mut'));
 ids.forEach(id=>{const b=el('button',people[id],invited.has(id)?'on':'');b.prepend(face(id,22));b.onclick=()=>{invited.has(id)?invited.delete(id):invited.add(id);showWho()};box.append(b)})}
const others=()=>match.players.filter(p=>p.id!==S.id);
const tell=(id,data)=>sendApp(id,{...data,m:match.id}).catch(e=>{console.warn(e);status(`Could not reach ${people[id]||'a player'}: ${e}`);throw e});
const toAll=data=>others().forEach(p=>tell(p.id,data).catch(()=>{}));
q('#ginvite').onclick=()=>invite(q('#gkind').value.split(':')[0],[...invited]);
async function invite(game,ids){
 if(match)return status('Finish the current game first (Exit).');
 const big=STAGE.includes(game),need=big?0:(+q('#gkind').value.split(':')[1])*2-1;
 if(big?ids.length<1||ids.length>3:ids.length!==need)return status(big?'Pick one to three people.':`Pick ${need} ${need>1?'people':'person'} for this game.`);
 pauseGame();stash();
 /* replies need a way back to us */
 await startHost().catch(e=>console.warn(e));if(match)return;
 /* teams alternate: you and the third pick against the others */
 const players=[{id:S.id,name:user},...ids.map(id=>({id,name:people[id]}))].map((p,i)=>({...p,team:i%2,side:ids.length===1?i*2:i}));
 match={id:S.id.slice(0,4)+Date.now().toString(36),game,host:S.id,players,waiting:new Set(ids),started:false};buttons();
 if(big)openStage(game);
 status('Invite sent. Waiting for them to accept…');const m=match;
 for(const id of ids)tell(id,{t:'inv',game,players}).catch(e=>{if(match===m)endMatch(`Could not send the invite: ${e}`)});
 setTimeout(()=>{if(match===m&&!m.started){toAll({t:'quit'});endMatch('Nobody answered the invite.')}},90000)}
onApp('inv',(id,from,d)=>{const players=Array.isArray(d.players)?d.players.slice(0,4):[];
 if(!GAMES[d.game]||!players.some(p=>p.id===S.id))return;const reply=ok=>sendApp(id,{t:'ans',m:d.m,ok}).catch(e=>status(String(e)));
 if(match||!q('#invite').hidden)return reply(false);
 notify(from,`invites you to ${GAMES[d.game]}`,4);startHost().catch(e=>console.warn(e));const box=q('#invite');q('#ititle').textContent=`${from} invites you`;q('#itext').textContent=`${GAMES[d.game]} · ${d.game==='hv'?players.length+' pilots':players.length>2?'2 v 2':'1 v 1'}`;
 const f=q('#iface');f.textContent='';f.append(face(id));box.hidden=false;box.dataset.m=d.m;
 q('#iyes').onclick=()=>{box.hidden=true;pauseGame();stash();match={id:d.m,game:d.game,host:id,players,started:false};buttons();go(4);if(STAGE.includes(d.game))openStage(d.game);status('Accepted. Waiting for the game to begin…');reply(true)};
 q('#ino').onclick=()=>{box.hidden=true;reply(false)}});
onApp('ans',(id,from,d)=>{if(!match||match.id!==d.m||match.host!==S.id||!match.waiting.has(id))return;
 if(!d.ok){toAll({t:'quit',why:`${from} declined or is busy.`});return endMatch(`${from} declined or is busy.`)}
 match.waiting.delete(id);status(match.waiting.size?'Waiting for the others…':'');
 if(!match.waiting.size){const state=firstState();toAll({t:'go',state});begin(state)}});
const mine=d=>match&&match.id===d.m;
onApp('go',(id,from,d)=>{if(mine(d)&&id===match.host&&!match.started)begin(d.state)});
onApp('s',(id,from,d)=>{if(mine(d)&&id===match.host&&match.started){match.state=d.state;showMatch()}});
onApp('g',(id,from,d)=>{if(mine(d)&&match.host===S.id&&match.started&&match.players.some(p=>p.id===id))referee(id,d.move)});
onApp('quit',(id,from,d)=>{if(!q('#invite').hidden&&q('#invite').dataset.m===d.m)q('#invite').hidden=true;
 if(!mine(d)||!match.players.some(p=>p.id===id))return;const why=d.why||`${from} left the game.`;
 if(match.game==='hv'&&match.started&&match.host===S.id&&match.players.length>2){match.players=match.players.filter(p=>p.id!==id);toAll({t:'drop',who:id,why});post({cmd:'left',id,why});return}
if(match.host===S.id)others().filter(p=>p.id!==id).forEach(p=>tell(p.id,{t:'quit',why}).catch(()=>{}));endMatch(why);notify(from,why,4)});

function firstState(){const g=match.game;
 if(g==='hv')return{won:null};
 if(g==='carrom'){const P=match.players,bots=['Bot Asha','Bot Kiran','Bot Meera'];
  return{won:null,seats:P.length===2?P:[0,1,2,3].map(side=>P.find(p=>p.side===side)||{name:bots[side-1],team:side%2,side,bot:true})}}
 if(g==='ttt')return{cells:Array(9).fill(''),turn:0,won:null};
 if(g==='rps')return{picks:{},last:null,points:[0,0],won:null};
 return{p:Object.fromEntries(match.players.map(p=>[p.id,{score:0,board:'',over:false}])),won:null}}
function begin(state){match.started=true;match.state=state;status('');if(STAGE.includes(match.game))return stageStart();q('#solo').hidden=match.game!=='tetris';q('#friendsplay').hidden=true;q('#vs').hidden=false;
 q('#gtitle').textContent=GAMES[match.game];if(match.game==='tetris'){reset();setState('idle');status('');match.timer=setInterval(()=>{if(T.state==='run')tetrisReport(false)},2000)}
 showMatch();go(4);notify('Game on',`${GAMES[match.game]} has started${match.game==='tetris'?': press Start':''}`,4)}
function move_(mv){if(!match||!match.started)return;if(match.host===S.id)referee(S.id,mv);else tell(match.host,{t:'g',move:mv}).catch(()=>{})}
function tetrisReport(over){if(!match||match.game!=='tetris')return;move_({score:T.score,board:T.g.map(r=>r.join('')).join(''),over})}
const LINES=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function referee(id,mv){const s=match.state,me=match.players.find(p=>p.id===id);if(!me||!mv||s.won!==null)return;
 if(match.game==='ttt'){const c=mv.cell;if(match.players[s.turn%match.players.length].id!==id||!(c>=0&&c<9)||s.cells[c])return;
  s.cells[c]=me.team?'O':'X';s.turn++;if(LINES.some(l=>l.every(i=>s.cells[i]===s.cells[c])))s.won=me.team;else if(s.cells.every(Boolean))s.won=-1}
 else if(match.game==='rps'){if(![0,1,2].includes(mv.pick)||s.picks[id]!==undefined)return;s.picks[id]=mv.pick;
  if(Object.keys(s.picks).length===match.players.length){const [a,b]=match.players.map(p=>s.picks[p.id]),r=(a-b+3)%3;s.last=[a,b];s.picks={};
   if(r)s.points[r===1?0:1]++;const top=s.points.findIndex(v=>v>=3);if(top>=0)s.won=top}}
 else{const p=s.p[id];if(!p||p.over)return;p.score=Math.max(0,Math.floor(+mv.score)||0);p.board=String(mv.board||'').slice(0,200);p.over=!!mv.over;
  if(Object.values(s.p).every(v=>v.over)){const t=teamScores();s.won=t[0]===t[1]?-1:t[0]>t[1]?0:1}}
 toAll({t:'s',state:s});showMatch()}
const teamScores=()=>[0,1].map(t=>match.players.filter(p=>p.team===t).reduce((n,p)=>n+(match.state.p[p.id]?.score||0),0));

/* small original pixel drawings: a stone, a sheet and shears */
const PIX=[['............','....oooo....','..ooxxxxoo..','.oxxwwxxxxo.','.oxwxxxxxxo.','oxxxxxxxxxxo','oxxxxxxxdxxo','oxxxxxxddxxo','.oxxxxddddo.','.ooxddddddo.','...oooooooo.','............'],
 ['..oooooo....','..owwwwwo...','..owwwwwwo..','..owxxxxwo..','..owwwwwwo..','..owxxxxwo..','..owwwwwwo..','..owxxxxwo..','..owwwwwwo..','..owwwwwwo..','..oooooooo..','............'],
 ['.ww......ww.','.oww....wwo.','..oww..wwo..','...owwwwo...','....owwo....','....owwo....','..xxx..xxx..','.x..x..x..x.','.x..x..x..x.','..xx....xx..','............','............']];
function pixel(k){const c=document.createElement('canvas');c.width=c.height=12;c.className='px';const g=c.getContext('2d'),col={o:'#3a2414',x:css('--a'),w:'#f4f4f4',d:css('--a2')};
 PIX[k].forEach((r,y)=>[...r].forEach((v,x)=>{if(col[v]){g.fillStyle=col[v];g.fillRect(x,y,1,1)}}));return c}
const WEAPON=['Rock','Paper','Scissors'];
function miniBoard(board){const c=document.createElement('canvas');c.width=10;c.height=20;const g=c.getContext('2d');[...board].forEach((v,i)=>{if(+v){g.fillStyle=palette()[v-1];g.fillRect(i%10,Math.floor(i/10),1,1)}});return c}
const teamName=t=>match.players.filter(p=>p.team===t).map(p=>p.id===S.id?'You':p.name).join(' + ');
function showMatch(){const box=q('#vs'),s=match.state;box.textContent='';const myTeam=match.players.find(p=>p.id===S.id).team;
 const head=el('h2',s.won===null?`${teamName(0)}  vs  ${teamName(1)}`:s.won===-1?'Draw':s.won===myTeam?'🏆 You win':'You lose');box.append(head);
 if(match.game==='ttt'){const turn=match.players[s.turn%match.players.length];if(s.won===null)box.append(el('p',(turn.id===S.id?'Your turn':turn.name+'’s turn')+` · you are ${myTeam?'O':'X'}`,'mut'));
  const g=el('div',undefined,'ttt');s.cells.forEach((v,i)=>{const b=el('button',v||' ');b.disabled=!!v||s.won!==null||turn.id!==S.id;b.onclick=()=>move_({cell:i});g.append(b)});box.append(g)}
 else if(match.game==='rps'){box.append(el('p',`First to 3 · ${teamName(0)} ${s.points[0]} : ${s.points[1]} ${teamName(1)}`,'mut'));
  if(s.last){const r=el('div',undefined,'row');r.append(pixel(s.last[0]),el('b','vs'),pixel(s.last[1]));box.append(r)}
  if(s.won===null){const picked=s.picks[S.id]!==undefined,r=el('div',undefined,'row rps');WEAPON.forEach((n,k)=>{const b=el('button',undefined,s.picks[S.id]===k?'on':'');b.append(pixel(k),n);b.disabled=picked;b.onclick=()=>{move_({pick:k});if(match&&match.host!==S.id){s.picks[S.id]=k;showMatch()}};r.append(b)});box.append(r);if(picked)box.append(el('p','Waiting for the other pick…','mut'))}}
 else{const t=teamScores(),row=el('div',undefined,'teams');[0,1].forEach(team=>{const col=el('div',undefined,'team');col.append(el('b',`${teamName(team)} · ${t[team]}`));
   match.players.filter(p=>p.team===team&&p.id!==S.id).forEach(p=>{const v=s.p[p.id];col.append(miniBoard(v.board),el('span',`${p.name}: ${v.score}${v.over?' · out':''}`,'mut'))});row.append(col)});box.append(row)}
 if(s.won!==null){match.over=true;clearInterval(match.timer);if(match.game==='tetris'){if(T.state==='run')setState('over');record(T.score)}
  const b=el('button','Back to menu','p');b.onclick=()=>endMatch('');box.append(b)}
 else{const b=el('button','Exit game');b.onclick=quitMatch;box.append(b)}
 buttons()}
function quitMatch(){if(!match)return;if(!match.over){if(match.host===S.id)toAll({t:'quit'});else tell(match.host,{t:'quit'}).catch(()=>{})}endMatch('')}
function endMatch(why){if(!match)return;clearInterval(match.timer);if(STAGE.includes(match.game)&&match.started)post({cmd:'left',id:'',why:why||'The game ended'});match=null;q('#vs').hidden=true;q('#solo').hidden=false;q('#friendsplay').hidden=false;q('#gtitle').textContent='Tetris · Endless';status(why);gamesRestore()}
function gamesRestore(){const d=DATA.tetris;if(d){T.g=d.g;T.p=d.p;T.bag=d.bag;T.score=d.score;T.lines=d.lines;T.acc=0;setState('pause')}else{reset();setState('idle')}}
function gamesStart(){window.gamesReady=true;gamesRestore();showBoard();showWho()}
reset();buttons();draw();
