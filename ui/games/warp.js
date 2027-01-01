'use strict';
/* HV Adventure's warp drive: one new charge each calendar day, saved up when unused.
   Shared by the game and by Orion, which tells you when a charge arrives. */
const HVWarp={key:'hv.warp',max:99,
 today(){const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*60000)/86400000)},
 read(){try{const w=JSON.parse(localStorage.getItem(this.key));return w&&Number.isFinite(w.day)&&Number.isFinite(w.n)?w:null}catch(e){return null}},
 write(w){try{localStorage.setItem(this.key,JSON.stringify(w))}catch(e){}},
 tick(){const now=this.today();let w=this.read();if(!w){this.write({day:now,n:1});return{n:1,added:0}}
  let added=0;if(now>w.day){added=Math.max(0,Math.min(this.max-w.n,now-w.day));w.n+=added;w.day=now;this.write(w)}return{n:w.n,added}},
 use(){if(!this.tick().n)return false;const w=this.read();if(!w)return false;w.n--;this.write(w);return true},
 msLeft(){const d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate()+1)-d}
};
