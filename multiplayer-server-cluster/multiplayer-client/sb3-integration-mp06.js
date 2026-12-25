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
 const srv=createServer({reconnectGraceMs:5000,serverBots:true});const port=await srv.listen(0);const URL='ws://127.0.0.1:'+port;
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
 await both(()=>H.V('LOADING').value==0&&G.V('LOADING').value==0&&H.zs().length>=40,60000);
 for(let i=0;i<60;i++){await both(()=>false,25);}
 T('server mode flag seen by both clients',H.ext.isServerBots()&&G.ext.isServerBots());
 T('host is puppet too: NET_HOSTM=0, NET_GUEST=1 on both',H.V('NET_HOSTM').value==0&&H.V('NET_GUEST').value==1&&G.V('NET_GUEST').value==1&&G.V('NET_HOSTM').value==0);
 T('menu leftovers hidden incl. all 4 difficulty buttons',['Button2','Button3','Button4','Button6','Button7','alok','oscar','Sprite3','cửa hàng'].every(n=>![H,G].some(X=>X.rt.targets.find(t=>t.sprite.name===n&&t.isOriginal).visible)));
 T('difficulty auto = medium (trung bình)',H.V('ĐỘ KHÓ ZOMBIE').value==='trung bình'&&G.V('ĐỘ KHÓ ZOMBIE').value==='trung bình');
 T('both have 40 bot clones, no host sends bots_sync',H.zs().length==40&&G.zs().length==40&&!(sent.bots_sync>0));
 let maxd=0,cnt=0;for(let i=1;i<=40;i++){const h=H.bot(i),g=G.bot(i);if(!h||!g)continue;const d=Math.hypot(H.lv(h,'BOT_X')-G.lv(g,'BOT_X'),H.lv(h,'BOT_Y')-G.lv(g,'BOT_Y'));maxd=Math.max(maxd,d);cnt++;}
 console.log('  compared',cnt,'bots, max distance host vs guest',maxd.toFixed(1));
 T('host and guest see bots at (nearly) the same places (<120 units)',cnt==40&&maxd<120);
 T('both counters = 40',H.V('BOT CÒN LẠI').value==40&&G.V('BOT CÒN LẠI').value==40);
 {const r0=[...srv.rooms.rooms.values()][0];r0.sim.botVsBot=false;r0.sim.lootTaken.fill(1);r0.sim.bots.forEach(b=>{b.state=0;b.dur=1e9;b.gun=0;b.lootAt=1e9;});} // freeze AI: this test is about sync, AI has its own server tests
 // host kills bot 7 with 5 x 40 dmg through the server
 const k0=H.V('KILL').value,p0=H.V('Điểm').value,g0=G.V('KILL').value;
 H.V('DAMAGE').value=40;
 for(let n=0;n<5;n++){const b=H.bot(7);if(!b)break;H.S.pin=[-H.lv(b,'BOT_X'),-H.lv(b,'BOT_Y')];await both(()=>false,150);H.S.hitIdx=7;await both(()=>H.S.hitIdx===0,1500);await both(()=>false,120);}
 H.S.pin=null;
 T('server killed bot 7: host counter 39 and guest counter 39',await both(()=>H.V('BOT CÒN LẠI').value==39&&G.V('BOT CÒN LẠI').value==39,4000));
 T('killer (host) got KILL +1 and points, guest did not',H.V('KILL').value==k0+1&&H.V('Điểm').value>p0&&G.V('KILL').value==g0);
 T('bot 7 gone on both screens',await both(()=>!G.ext.getBotAlive({I:7})&&!H.ext.getBotAlive({I:7}),3000));
 // guest kills bot 9
 const gk=G.V('KILL').value;G.V('DAMAGE').value=40;
 for(let n=0;n<5;n++){const b=G.bot(9);if(!b)break;G.S.pin=[-G.lv(b,'BOT_X'),-G.lv(b,'BOT_Y')];await both(()=>false,150);G.S.hitIdx=9;await both(()=>G.S.hitIdx===0,1500);await both(()=>false,120);}
 G.S.pin=null;
 T('guest kills bot 9: guest KILL +1, counters 38 everywhere',await both(()=>G.V('KILL').value==gk+1&&H.V('BOT CÒN LẠI').value==38&&G.V('BOT CÒN LẠI').value==38,4000));

 // ---- phase 2/3: server bot shoots the guest; zone reported ----
 const rm=[...srv.rooms.rooms.values()][0];
 await both(()=>false,800);
 T('zone reported by clients reaches server sim (r>0 and from client)',rm.sim.zone.r>0&&rm.sim.zone.r<=30000);
 {const sim=rm.sim;sim.bots.forEach(o=>{o.state=0;o.dur=1e9;o.gun=0;o.lootAt=1e9});
  const gp=[ -G.V('x').value, -G.V('y').value ];G.S.pin=[G.V('x').value,G.V('y').value];
  const b=sim.bots.find(o=>o.alive);b.x=gp[0]+200;b.y=gp[1];b.gun=1;
  const hp0=G.V('máu').value;G.S.pin=null;
  const gx=G.V('x').value,gy=G.V('y').value;
  T('guest takes damage from a bullet fired by a SERVER bot',await both(()=>{G.V('x').value=gx;G.V('y').value=gy;return G.V('máu').value<hp0;},8000));
  console.log('  guest hp',hp0,'->',G.V('máu').value,'(bot at',b.x,b.y,'guest world',gp,')');}

 // ---- loot sync ----
 {const d=require('/mnt/user-data/outputs/multiplayer-server/data/botdata.json');const stF=X=>Object.values(X.stage.variables).find(v=>v.name==='LOOT_STATE').value;const fr=d.lootIdx.filter(v=>stF(H)[v-1]==1&&stF(G)[v-1]==1);const i1=fr[1],i2=fr[2],i3=fr[5];rm.sim.lootTaken[d.lootIdx.indexOf(i1)]=0;rm.sim.lootTaken[d.lootIdx.indexOf(i2)]=0;
  const st=X=>Object.values(X.stage.variables).find(v=>v.name==='LOOT_STATE').value;
  T('LOOT_STATE starts 1 on both',st(H)[i1-1]==1&&st(G)[i1-1]==1);
  rm.sim.lootEvents.push(i1);
  T('bot took loot -> hidden (LOOT_STATE=0) on BOTH clients',await both(()=>st(H)[i1-1]==0&&st(G)[i1-1]==0,8000));
  H.ext.sendLootPick({I:i2});
  T('host took loot -> guest LOOT_STATE=0, server marks it taken',await both(()=>st(G)[i2-1]==0&&rm.sim.lootTaken[d.lootIdx.indexOf(i2)]==1,8000));
  T('loot not taken stays 1',st(G)[i3-1]==1);}
 await sleep(10);srv.close&&await srv.close();
 console.log('SB3 MP04 SUMMARY',ok+'/'+(ok+bad));process.exit(bad?1:0);
})();
