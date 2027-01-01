'use strict';
/* every game runs in its own frame and talks to Orion through these */
const Orion={
 send(type,data){parent.postMessage({orion:1,type,...data},location.origin==='null'?'*':location.origin)},
 on:{},
 store:{get(k,d){try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}}
};
addEventListener('message',e=>{if(e.source!==parent||e.origin!==location.origin)return;const f=Orion.on[e.data&&e.data.cmd];if(f)f(e.data)});
addEventListener('contextmenu',e=>e.preventDefault());
