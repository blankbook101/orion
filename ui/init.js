'use strict';
/* runs last, once every part of the screen is defined */
(async()=>{boot();mark(0);
 bgm.volume=.45;setMusic(null).catch(e=>console.warn(e));
 const a=await invoke('auth_state');theme(a.theme);if(!a.signedIn)await signIn(a.registered);
 await refresh();const s=S.settings;
 q('#name').value=s.username;setName(s.username);q('#net').checked=s.internet;q('#choose').checked=s.choose;q('#idle').value=String(s.idle);q('#vol').value=bgm.volume=s.volume;
 theme(s.theme);showAccess(S.access);setWall(s.background);setMusic(s.music);
 await socialStart();gamesStart();stageStartUp();aiStart();projectStart();
 if(S.mobile)q('#tform').parentElement.hidden=true;
 msg('ai','Hello '+user+'. Ask me something, or tap Grant access for voice, vision and the terminal.')})();
