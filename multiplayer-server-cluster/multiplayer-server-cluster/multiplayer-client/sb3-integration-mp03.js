const fs=require('fs');const NM=process.env.NM;const JSZip=require(NM+'/jszip');const VM=require(NM+'/scratch-vm');
const BT={COMMAND:'command',REPORTER:'reporter',BOOLEAN:'Boolean'},AT={STRING:'string',NUMBER:'number',BOOLEAN:'Boolean'};
global.Scratch={BlockType:BT,ArgumentType:AT,Cast:{toBoolean:v=>!!v},extensions:{register(){},unsandboxed:true}};
const Ext=require('/mnt/user-data/outputs/multiplayer-client/ffbot-network-extension.js');
const {createServer}=require('/mnt/user-data/outputs/multiplayer-server/src/server');
let ok=0,bad=0;const T=(n,c)=>{console.log(c?'PASS':'FAIL',n);c?ok++:bad++};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function mk(zbuf,name){
 const z=await JSZip.loadAsync(zbuf);const pj=JSON.parse(await z.file('project.json').async('string'));
 pj.extensions=pj.extensions.filter(e=>e==='pen');pj.extensionURLs={};
 for(const t of pj.targets)for(const b of Object.values(t.blocks)){if(b.opcode&&b.opcode.startsWith('lmsVideo')){b.opcode='looks_show';b.inputs={};b.fields={};}if(b.opcode&&b.opcode.startsWith('ffmt_'))b.opcode='sensing_ffmt'+b.opcode.slice(5);}
 z.file('project.json',JSON.stringify(pj));
 const vm=new VM();const rt=vm.runtime;Object.defineProperty(rt.constructor,'MAX_CLONES',{get(){return Infinity}});const P=rt._primitives;
 for(const k of['register','zoneDown','zoneX','zoneY','freeDown','freeX','freeY','count','touchSeen'])P['sensing_ffmt'+k]=()=>0;
 const M={x:0,y:0,down:false};let ANS='',ANSQ=[];const S={hitIdx:0,playerHit:true};
 P.sensing_mousex=()=>M.x;P.sensing_mousey=()=>M.y;P.sensing_mousedown=()=>M.down;P.sensing_askandwait=()=>{ANS=ANSQ.shift()||'';};P.sensing_answer=()=>ANS;
 P.sensing_touchingobject=(a,u)=>{const m=String(a.TOUCHINGOBJECTMENU),t=u.target,n=t.sprite.name;
   if(m==='player'&&n==='ĐẠN BOT')return Math.hypot(t.x,t.y)<25;
   if(m==='ĐẠN'&&n==='zombie')S.calls=(S.calls||0)+1;
   if(m==='ĐẠN'&&n==='zombie'&&!t.isOriginal&&S.hitIdx){const v=Object.values(t.variables).find(v=>v.name==='MY_INDEX');if(v&&v.value==S.hitIdx){S.hitIdx=0;return true;}}
   return false;};
 const ext=new Ext();const svc=vm.extensionManager._registerInternalExtension(ext);vm.extensionManager._loadedExtensions.set('ffnet',svc);
 await vm.loadProject(await z.generateAsync({type:'nodebuffer'}));const stage=rt.getTargetForStage();
 const V=n=>Object.values(stage.variables).find(v=>v.name===n);
 const step=n=>{for(let i=0;i<n;i++){rt._step();const e=Date.now()+4;while(Date.now()<e);}};
 const nm=rt.targets.find(t=>t.sprite.name==='NetworkManager'&&t.isOriginal);
 const click=async(x,y)=>{M.x=x;M.y=y;M.down=true;step(3);M.down=false;step(3);await sleep(40);step(3);};
 const lv=(t,n)=>{const v=Object.values(t.variables).find(v=>v.name===n);return v&&v.value};
 const lst=n=>Object.values(stage.lists).find(l=>l.name===n).value;
 const zs=()=>rt.targets.filter(t=>t.sprite.name==='zombie'&&!t.isOriginal);
 const s0=rt._step.bind(rt);rt._step=function(){if(S.pin){V('x').value=S.pin[0];V('y').value=S.pin[1];V('máu').value=100;const h=rt.targets.find(t=>t.sprite.name==='hitbox_tuong'&&t.isOriginal);if(h)h.setXY(S.pin[0],S.pin[1]);V('BO_TAM_X').value=0;V('BO_TAM_Y').value=0;V('BO_BAN_KINH_HIEN_TAI').value=30000;}return s0();};
 rt.start();rt.greenFlag();
 return {name,vm,rt,ext,M,S,V,step,nm,click,lv,stage,zs,lst,ANSQ,setAns:a=>{ANSQ.push(...a)},bot:i=>zs().find(t=>lv(t,'MY_INDEX')==i)};
}
(async()=>{
 const srv=createServer({reconnectGraceMs:5000});const port=await srv.listen(0);const URL='ws://127.0.0.1:'+port;
 const buf=fs.readFileSync(process.argv[2]);
 const H=await mk(buf,'host'),G=await mk(buf,'guest');
 const both=async(f,ms=4000)=>{const t=Date.now();while(Date.now()-t<ms){H.step(1);G.step(1);await sleep(5);if(f())return true;}return false;};
 await both(()=>H.V('LOADING').value==0&&G.V('LOADING').value==0,30000);
 for(const X of [H,G]){await X.click(-372,205);}
 H.setAns([URL,'Host']);await H.click(190,120);G.setAns([URL,'Guest']);await G.click(190,120);
 T('both online',await both(()=>H.ext.getStatus()==='ONLINE'&&G.ext.getStatus()==='ONLINE'));
 await H.click(190,80);await both(()=>H.ext.getRoomCode().length===5);const code=H.ext.getRoomCode();
 G.setAns([code]);await G.click(190,40);T('guest joined',await both(()=>G.ext.getRoomCode()===code));
 await G.click(190,0);await both(()=>H.ext.getPlayerReady({I:2}));
 const sent={};let echo=0;const o=H.ext._sendRaw.bind(H.ext);H.ext._sendRaw=m=>{sent[m.type]=(sent[m.type]||0)+1;if(m.type==='bot_fire'&&H.V('NET_RELAY').value==1)echo++;return o(m)};
 const og={};const oG=G.ext._sendRaw.bind(G.ext);G.ext._sendRaw=m=>{og[m.type]=(og[m.type]||0)+1;return oG(m)};
 await H.click(190,-40);
 T('both started and in game',await both(()=>H.V('INV_HUD').value==1&&G.V('INV_HUD').value==1&&H.ext.getMatchState()==='PLAYING'&&G.ext.getMatchState()==='PLAYING',60000));
 await both(()=>H.V('LOADING').value==0&&G.V('LOADING').value==0&&H.zs().length>=40,60000);
 for(let i=0;i<40;i++){await both(()=>false,25);}
 T('host: NET_HOSTM=1, NET_GUEST=0; guest: NET_GUEST=1',H.V('NET_HOSTM').value==1&&H.V('NET_GUEST').value==0&&G.V('NET_GUEST').value==1&&G.V('NET_HOSTM').value==0);
 T('menu leftovers hidden (Button2/alok/oscar not visible)',['Button2','alok','oscar','Sprite3','cửa hàng'].every(n=>![H,G].some(X=>X.rt.targets.find(t=>t.sprite.name===n&&t.isOriginal).visible)));
 T('host runs 40 bots, guest has 40 puppets',H.zs().length==40&&G.zs().length==40);
 T('host sends bots_sync (and not too fast)',(sent.bots_sync||0)>3);
 await both(()=>G.ext.getBotSeen({I:40}),3000);
 let maxd=0,cnt=0;for(let i=1;i<=40;i++){const h=H.bot(i),g=G.bot(i);if(!h||!g)continue;const d=Math.hypot(H.lv(h,'BOT_X')-G.lv(g,'BOT_X'),H.lv(h,'BOT_Y')-G.lv(g,'BOT_Y'));maxd=Math.max(maxd,d);cnt++;}
 console.log('  compared',cnt,'bots, max world distance host vs guest',maxd.toFixed(1));
 T('guest puppet positions follow host (<80 world units after settle)',cnt==40&&maxd<80);
 T('guest AI is off: guest bots only changed via sync (puppet flag T4=1)',G.zs().every(t=>G.lv(t,'BOT_T4')==1));
 T('guest ALIVE counter mirrors host bot count',G.V('BOT CÒN LẠI').value==H.V('BOT CÒN LẠI').value);
 // host bot dies -> guest puppet hides
 H.V('máu').value=100;G.V('máu').value=100;const hb=H.bot(5);hb.variables&&Object.values(hb.variables).find(v=>v.name==='MÁU BOT')&&(Object.values(hb.variables).find(v=>v.name==='MÁU BOT').value=0);
 T('host bot 5 dies (local), count drops',await both(()=>H.V('BOT CÒN LẠI').value==39&&H.zs().length==39,3000));
 T('guest learns bot 5 dead and counter = 39',await both(()=>!G.ext.getBotAlive({I:5})&&G.V('BOT CÒN LẠI').value==39,3000));
 const st=()=>console.log('  state host NET_ON',H.V('NET_ON').value,'INV',H.V('INV_HUD').value,'hp',H.V('máu').value,'ms',H.ext.getMatchState(),'| guest NET_ON',G.V('NET_ON').value,'INV',G.V('INV_HUD').value,'hp',G.V('máu').value,'ms',G.ext.getMatchState());st();
 // guest shoots bot 7
 const gb7=G.bot(7);const hp7=()=>H.lv(H.bot(7),'MÁU BOT');const h0=hp7();G.V('DAMAGE').value=40;G.S.hitIdx=7;
 // puppet is only 'on screen' hit-checked when in view: put guest camera so bot 7 is on screen
 const g7=gb7;const bx=G.lv(g7,'BOT_X'),by=G.lv(g7,'BOT_Y');G.V('x').value=-bx;G.V('y').value=-by;
 {const c=G.bot(7);console.log('  puppet7 vis',c.visible,c.x,c.y,'BOT_X',G.lv(c,'BOT_X'),G.lv(c,'BOT_Y'),'T4',G.lv(c,'BOT_T4'),'x,y',G.V('x').value,G.V('y').value,'seen',G.ext.getBotSeen({I:7}),G.ext.getBotX({I:7}),G.ext.getBotY({I:7}));}
 const pin=i=>{H.V('máu').value=100;const c=G.bot(i);if(c){G.S.pin=[-G.lv(c,'BOT_X'),-G.lv(c,'BOT_Y')];}};pin(7);G.step(6);{const c=G.bot(7);console.log('  DBG puppet7 vis',c.visible,'xy',c.x,c.y,'BOT',G.lv(c,'BOT_X'),G.lv(c,'BOT_Y'),'cam',G.V('x').value,G.V('y').value,'pin',G.S.pin,'alive',G.ext.getBotAlive({I:7}),'MY',G.lv(c,'MY_INDEX'),'T4',G.lv(c,'BOT_T4'),'guest',G.V('NET_GUEST').value,'thr',c.sprite.name);}
 const r7=await both(()=>{pin(7);return hp7()===h0-40;},4000);{const c=G.bot(7);console.log('  after: calls',G.S.calls,'puppet7 vis',c.visible,'xy',c.x,c.y,'BOT',G.lv(c,'BOT_X'),G.lv(c,'BOT_Y'),'camera',G.V('x').value,G.V('y').value,'sendBotHit',typeof G.ext.sendBotHit,'isHost',G.ext.isHost(),'myAlive',G.ext.myAlive);}console.log('  bot7 hp',h0,'->',hp7(),'og.bot_hit',og.bot_hit,'hitIdx left',G.S.hitIdx,'hostHitPending',H.ext.botHitPending(),'gx',G.V('x').value,'guest cam',G.V('x').value,G.V('y').value,'alive?',G.ext.getBotAlive({I:7}));T('guest shot on bot 7 reaches host and damages 40',r7);
 st();
 // bot 8 killed by guest hits => dies on host
 G.V('x').value=-G.lv(G.bot(8),'BOT_X');G.V('y').value=-G.lv(G.bot(8),'BOT_Y');
 for(let k=0;k<6;k++){G.V('DAMAGE').value=40;G.S.hitIdx=8;await both(()=>{pin(8);return G.S.hitIdx==0},1500);await both(()=>{pin(8);return false},200);}
 T('bot 8 (200hp) dies on host after 5x40 damage from guest',await both(()=>!H.bot(8),4000));
 // bot shot on host -> guest bullet hurts guest
 G.S.pin=null;G.V('máu').value=100;G.V('x').value=0;G.V('y').value=0;await both(()=>false,200);G.V('máu').value=100;
 H.V('BOT BẮN X').value=H.V('x').value+0;H.V('BOT BẮN Y').value=H.V('y').value+60;H.V('BOT_FIRE_DIR').value=180;H.V('BOT_FIRE_DMG').value=9;
 const hh=H.V('máu').value;
 // host broadcast bot_bắn directly (as a bot would). guest world origin: shot at guest's (0,0)+60 -> need world coords: guest player world = (-x,-y)=(0,0)
 G.S.pin=[G.V('x').value,G.V('y').value];H.V('BOT BẮN X').value=(-G.V('x').value)+H.V('x').value;H.V('BOT BẮN Y').value=(-G.V('y').value)+60+H.V('y').value;
 H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'bot_bắn'});
 T('host forwarded the bot shot (bot_fire sent)',await both(()=>(sent.bot_fire||0)>=1,2000));
 G.S.pin=null;const r9=await both(()=>G.V('máu').value===91,3000);console.log('  guest hp',G.V('máu').value,'guest bullets',G.rt.targets.filter(t=>t.sprite.name==='ĐẠN BOT'&&!t.isOriginal).length,'fired pending',G.ext.firedPending(),'NET_ON',G.V('NET_ON').value,'maTCH',G.lv(G.nm,'NET_MATCH'),'INV_HUD',G.V('INV_HUD').value,'dead?',G.ext.myAlive);T('guest took exactly 9 damage from relayed bot bullet',r9);
 // no echo for relayed guest shot
 const rf0=H.ext.fired.length;G.V('súng đang cầm').value=2;G.V('đang bắn').value=1;await both(()=>false,600);G.V('đang bắn').value=0;await both(()=>false,600);
 T('guest shot reached host and was replayed without re-broadcast as bot shot',(og.fire||0)>=1&&echo===0);
 // VICTORY guard
 H.V('BOT CÒN LẠI').value=0;await both(()=>false,500);
 console.log('  TRẬN',H.V('TRẬN KẾT THÚC').value,'NET_ON',H.V('NET_ON').value,'host hp',H.V('máu').value);T('bot counter 0 does not trigger VICTORY while online',H.V('TRẬN KẾT THÚC').value==0);
 // match end still works
 G.V('máu').value=0;G.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'game over'});
 T('guest dies -> host wins -> host victory path ok (NET_ON=0 then counter 0)',await both(()=>H.ext.iWon(),3000)&&await both(()=>H.V('NET_ON').value==0,3000));
 await srv.close();console.log('MPVM3 SUMMARY',ok+'/'+(ok+bad));process.exit(bad?1:0);
})().catch(e=>{console.log('ERR',e);process.exit(2)});
