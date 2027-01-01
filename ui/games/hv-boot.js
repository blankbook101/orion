'use strict';
/* every part is loaded: start the game */
try{boot();}
catch(e){console.error(e);const v=$('veilMsg');v.textContent='This game needs 3D graphics (WebGL), which would not start on this device.';const b=document.createElement('button');b.className='btn';b.textContent='Back';b.onclick=function(){Orion.send('exit');};$('veil').append(b);}
