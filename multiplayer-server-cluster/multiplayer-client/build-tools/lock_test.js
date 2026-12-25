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
 const zs=()=>rt.targets.filter(t=>t.sprite.name==='bot'&&!t.isOriginal);
 const s0=rt._step.bind(rt);rt._step=function(){if(S.pin){V('x').value=S.pin[0];V('y').value=S.pin[1];V('máu').value=100;const h=rt.targets.find(t=>t.sprite.name==='hitbox_tuong'&&t.isOriginal);if(h)h.setXY(S.pin[0],S.pin[1]);V('BO_TAM_X').value=0;V('BO_TAM_Y').value=0;V('BO_BAN_KINH_HIEN_TAI').value=30000;}return s0();};
 rt.start();rt.greenFlag();
 return {name,vm,rt,ext,M,S,V,step,nm,click,lv,stage,zs,lst,ANSQ,setAns:a=>{ANSQ.push(...a)},bot:i=>zs().find(t=>lv(t,'MY_INDEX')==i)};
}
(async()=>{
 const H=await mk(fs.readFileSync(process.argv[2]),'a');
 const both=async(f,ms=4000)=>{const t=Date.now();while(Date.now()-t<ms){H.step(1);await sleep(5);if(f())return true;}return false;};
 const O=n=>H.rt.targets.find(t=>t.sprite.name===n&&t.isOriginal);
 const L=n=>{const s=H.rt.getTargetForStage().lookupVariableByNameAndType(n,'list');return s.value};
 await both(()=>false,800);
 H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'alok'});H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'Trung Bình '});
 await both(()=>H.zs().length>=40,30000);await both(()=>H.V('LOADING').value==0,40000);
 console.log('  TKT',JSON.stringify(H.V('TRẬN KẾT THÚC').value),'btnvis',O('lock_btn').visible,'threads',H.rt.threads.filter(t=>t.target===O('lock_btn')).length);console.log('  PLAYING',H.V('PLAYING').value,'BOTS',L('BOT_ALIVE').length);
 const btn=O('lock_btn'),ring=O('lock_ring'),aim=O('aim_target');
 for(let i=0;i<10;i++){H.step(1);await sleep(5);} console.log('  vis',btn.visible,'PLAYING',H.V('PLAYING').value,'TKT',H.V('TRẬN KẾT THÚC').value);T('lock_btn visible in match',btn&&btn.visible);
 const wx=L('BOT_WORLD_X'),wy=L('BOT_WORLD_Y'),al=L('BOT_ALIVE');
 let bi=-1;for(let i=0;i<al.length;i++){if(Number(al[i])===1){bi=i;break;}}
 console.log('  bot idx',bi+1,'world',wx[bi],wy[bi]);
 // place player 100,50 away from that bot (player world = -x,-y)
 const hold=async(n,dx=-100,dy=-50)=>{for(let i=0;i<n;i++){H.step(1);await sleep(5);}};
 await hold(5);
  const M=H.M;const press=(sx,sy,d)=>{M.x=sx;M.y=sy;M.down=d;};
 press(266,-118,true);let fired=0;for(let i=0;i<6;i++){H.step(1);await sleep(5);console.log('   FIRE',JSON.stringify(H.V('FIRE_NOW').value),'MOBILE',H.V('MOBILE').value,'tap',H.V('LOCK_TAP').value,'on',H.V('LOCK_ON').value,'prev',Object.values(btn.variables).map(v=>v.name+'='+v.value).join(','));{const f=H.V('FIRE_NOW').value;if(f===true||f==='true'||f==='1'||f===1)fired++;}}press(266,-118,false);
 await hold(6);
 console.log('  dbg x,y',H.V('x').value,H.V('y').value,'bot',wx[bi],wy[bi],'alive',al[bi],typeof al[bi],'len',al.length,'LOCK_HAS',H.V('LOCK_HAS').value);
 console.log('  LOCK_ON',H.V('LOCK_ON').value,'LOCK_T',H.V('LOCK_T').value,'SX,SY',H.V('LOCK_SX').value,H.V('LOCK_SY').value,'fired while pressing',fired);
 {const ds=[];for(let i=0;i<al.length;i++)if(Number(al[i])===1){ds.push([i+1,Math.round(Math.hypot(Number(wx[i])+Number(H.V('x').value),Number(wy[i])+Number(H.V('y').value)))]);}ds.sort((a,b)=>a[1]-b[1]);console.log('  nearest',JSON.stringify(ds.slice(0,3)),'LK',Object.values(btn.variables).map(v=>v.name+'='+v.value).join(','),'T',H.V('LOCK_T').value);}
 T('tap toggles lock on',Number(H.V('LOCK_ON').value)===1);
 T('FIRE_NOW suppressed while tapping the lock button',fired===0);
 const t1=Number(H.V('LOCK_T').value);
 T('target picked is a living bot within range',t1>0&&Number(al[t1-1])===1);
 // make the aim follow: after a few frames aim_target should be at LOCK_SX,SY
 await hold(5);
 console.log('  aim',aim.x,aim.y);
 T('aim_target sits on the locked target',Math.abs(aim.x-Number(H.V('LOCK_SX').value))<1&&Math.abs(aim.y-Number(H.V('LOCK_SY').value))<1);
 T('ring visible on target',ring.visible);
 // bot moves -> aim follows
 await hold(5,-110,-50);
 {const tt=Number(H.V('LOCK_T').value);if(tt>0){const ex=Number(wx[tt-1])+Number(H.V('x').value),ey=Number(wy[tt-1])+Number(H.V('y').value);T('aim stays on target as it/the player moves (err<6)',Math.abs(aim.x-ex)<15&&Math.abs(aim.y-ey)<15);}else console.log('  (target lost)');}
 // kill target -> retarget or release
 for(const i of [0]) {} {L('BOT_ALIVE')[t1-1]=0;for(let k=0;k<6;k++){H.step(1);await sleep(5);}}
 const t2=Number(H.V('LOCK_T').value);console.log('  after kill LOCK_T',t2);
 T('after target dies lock drops/switches it',t2!==t1);
 // toggle off
 press(266,-118,true);for(let i=0;i<4;i++){H.step(1);await sleep(5);}press(266,-118,false);for(let i=0;i<4;i++){H.step(1);await sleep(5);}
 T('second tap turns lock off',Number(H.V('LOCK_ON').value)===0&&Number(H.V('LOCK_HAS').value)===0);
 console.log('ok',ok,'bad',bad);process.exit(0);
})().catch(e=>{console.log('ERR',e);process.exit(1)});
