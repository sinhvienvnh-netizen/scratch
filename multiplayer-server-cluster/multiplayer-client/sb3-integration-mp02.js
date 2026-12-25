const fs=require('fs');const NM=process.env.NM;const JSZip=require(NM+'/jszip');const VM=require(NM+'/scratch-vm');
const BT={COMMAND:'command',REPORTER:'reporter',BOOLEAN:'Boolean'},AT={STRING:'string',NUMBER:'number',BOOLEAN:'Boolean'};
global.Scratch={BlockType:BT,ArgumentType:AT,Cast:{toBoolean:v=>!!v},extensions:{register(){},unsandboxed:true}};
const SRV='/mnt/user-data/outputs/multiplayer-server/';
const Ext=require('/mnt/user-data/outputs/multiplayer-client/ffbot-network-extension.js');
const {createServer}=require(SRV+'src/server');
let ok=0,bad=0;const T=(n,c)=>{console.log(c?'PASS':'FAIL',n);c?ok++:bad++};
(async()=>{
 const srv=createServer({reconnectGraceMs:5000});const port=await srv.listen(0);const URL='ws://127.0.0.1:'+port;
 const z=await JSZip.loadAsync(fs.readFileSync(process.argv[2]));const pj=JSON.parse(await z.file('project.json').async('string'));
 const hasExt=pj.extensions.includes('ffnet')&&String(pj.extensionURLs.ffnet).startsWith('data:text/javascript;base64,');
 T('project declares ffnet extension via data: URL',hasExt);
 pj.extensions=pj.extensions.filter(e=>e==='pen');pj.extensionURLs={};
 for(const t of pj.targets)for(const b of Object.values(t.blocks)){if(b.opcode&&b.opcode.startsWith('lmsVideo')){b.opcode='looks_show';b.inputs={};b.fields={};}if(b.opcode&&b.opcode.startsWith('ffmt_'))b.opcode='sensing_ffmt'+b.opcode.slice(5);}
 z.file('project.json',JSON.stringify(pj));
 const vm=new VM();const rt=vm.runtime;Object.defineProperty(rt.constructor,'MAX_CLONES',{get(){return Infinity}});const P=rt._primitives;
 for(const k of['register','zoneDown','zoneX','zoneY','freeDown','freeX','freeY','count','touchSeen'])P['sensing_ffmt'+k]=()=>0;
 const M={x:0,y:0,down:false};let ANS='',ANSQ=[];
 P.sensing_mousex=()=>M.x;P.sensing_mousey=()=>M.y;P.sensing_mousedown=()=>M.down;P.sensing_askandwait=()=>{ANS=ANSQ.shift()||'';};P.sensing_answer=()=>ANS;
 const ext=new Ext();const svc=vm.extensionManager._registerInternalExtension(ext);vm.extensionManager._loadedExtensions.set('ffnet',svc);
 P.sensing_touchingobject=(a,u)=>{const m=String(a.TOUCHINGOBJECTMENU),t=u.target;return m==='player'&&t.sprite.name==='ĐẠN BOT'&&Math.hypot(t.x,t.y)<25;};
 await vm.loadProject(await z.generateAsync({type:'nodebuffer'}));const stage=rt.getTargetForStage();
 const get=n=>{const v=Object.values(stage.variables).find(v=>v.name===n);return v&&v.value};
 const step=n=>{for(let i=0;i<n;i++){rt._step();const e=Date.now()+8;while(Date.now()<e);}};
 const wait=async(f,ms=4000)=>{const t=Date.now();while(Date.now()-t<ms){step(1);await new Promise(r=>setTimeout(r,5));if(f())return true;}return false;};
 const nm=rt.targets.find(t=>t.sprite.name==='NetworkManager'&&t.isOriginal);
 const lst=()=>Object.values(stage.variables).find(v=>v.name==='NET_LOBBY').value.slice();
 const bc=n=>rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:n});
 const click=async(x,y)=>{M.x=x;M.y=y;M.down=true;step(3);M.down=false;step(3);await new Promise(r=>setTimeout(r,60));step(3);};
 rt.start();rt.greenFlag();
 await wait(()=>get('LOADING')==0&&nm.visible,3000);
 T('NetworkManager shows ONLINE chip in menu (not in game)',nm.visible&&nm.currentCostume===0&&Math.round(nm.x)===-372);
 T('only one NetworkManager sprite',pj.targets.filter(t=>t.name==='NetworkManager').length===1);
 const V=n=>Object.values(stage.variables).find(v=>v.name===n);
 const nmv=n=>Object.values(nm.variables).find(v=>v.name===n).value;
 const NOGO={on:false};const oh=rt.startHats.bind(rt);
 await click(-372,205);
 ANSQ=[URL,'Alice'];await click(190,120);T('Alice online',await wait(()=>ext.getStatus()==='ONLINE'));
 await click(190,80);T('room created',await wait(()=>ext.getRoomCode().length===5));const code=ext.getRoomCode();
 const bob=new Ext();bob.connect({URL,NAME:'Bob',AVATAR:2});await wait(()=>bob.getStatus()==='ONLINE');bob.joinRoom({CODE:code});await wait(()=>bob.getRoomCode()===code);
 await click(190,-40);step(3);T('BẮT ĐẦU refused while Bob not ready (still LOBBY)',ext.getMatchState()==='LOBBY'&&nmv('NET_MATCH')==0);
 bob.setReady({READY:true});await wait(()=>ext.getPlayerReady({I:2}));
 await click(190,-40);
 T('both in PLAYING after host clicks BẮT ĐẦU',await wait(()=>ext.getMatchState()==='PLAYING'&&bob.getMatchState()==='PLAYING',3000));
 T('Alice game started (INV_HUD=1, NET_MATCH=1)',await wait(()=>V('INV_HUD').value==1&&nmv('NET_MATCH')==1,60000));
 await wait(()=>V('LOADING').value==0,60000);step(30);
 T('NetworkManager hidden in match',!nm.visible);
 const cl=()=>rt.targets.filter(t=>t.sprite.name==='REMOTE_PLAYER'&&!t.isOriginal);
 T('one REMOTE_PLAYER clone for Bob',await wait(()=>cl().length===1,3000));
 // Bob sends position; remote should appear at world+(x,y)
 const X=V('x').value,Y=V('y').value;
 bob.sendPos({X:-X+120,Y:-Y+80,DIR:45,GUN:1,HP:100});
 await wait(()=>ext.getRemoteSeen({I:1}),3000);
 for(let i=0;i<12;i++){bob.sendPos({X:-X+120,Y:-Y+80,DIR:45,GUN:1,HP:100});await wait(()=>false,120);}
 const c=cl()[0];T('remote clone visible at screen (120,80) +-3',c&&c.visible&&Math.abs(c.x-(120))<3&&Math.abs(c.y-80)<3);
 // Alice pos reaches Bob
 await wait(()=>bob.getRemoteSeen({I:1}),3000);
 T('Bob receives Alice world pos = (-x,-y)',bob.getRemoteSeen({I:1})&&Math.abs(bob.getRemoteX({I:1})-(-V('x').value))<2&&Math.abs(bob.getRemoteY({I:1})-(-V('y').value))<2);
 // Bob fires at Alice: bullet from near Alice toward her
 const hp0=V('máu').value;
 let nb=0;const cnt=()=>rt.targets.filter(t=>t.sprite.name==='ĐẠN BOT'&&!t.isOriginal).length;
 bob.sendFire({X:-X+0,Y:-Y+60,DIR:180,GUN:1,DMG:7});
 T('remote shot reduced Alice health',await wait(()=>V('máu').value<hp0,3000));
 T('damage equals reported DMG (7) exactly once',hp0-V('máu').value===7);
 console.log('  hp',hp0,'->',V('máu').value);
 // Alice own shot -> Bob receives 'fired'
 V('súng đang cầm').value=2;V('đang bắn').value=1;let got=false;for(let i=0;i<100&&!got;i++){await wait(()=>false,40);if(bob.firedPending()>0)got=true;}V('đang bắn').value=0;
 console.log('  alice fire reached bob:',got);T('Alice shot is relayed to Bob',got);
 // Alice dies -> game over -> sendDied -> Bob wins
 V('máu').value=0;rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'game over'});
 T('game over -> Bob receives player_died & wins',await wait(()=>bob.iWon(),3000));
 T('Alice back to LOBBY after game over',await wait(()=>ext.getMatchState()==='LOBBY',3000)&&await wait(()=>nmv('NET_MATCH')==0,2000));
 bob.disconnect();await srv.close();console.log('MPVM2 SUMMARY',ok+'/'+(ok+bad));process.exit(bad?1:0);
})().catch(e=>{console.log('ERR',e);process.exit(2)});
