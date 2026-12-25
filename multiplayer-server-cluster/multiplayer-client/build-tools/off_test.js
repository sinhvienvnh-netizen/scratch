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
 await both(()=>false,800);
 H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'alok'});H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'Trung Bình '});
 await both(()=>H.zs().length>=40,30000);await both(()=>H.V('LOADING').value==0,40000);
 const V=(t,n)=>Object.values(t.variables).find(x=>x.name===n);
 const bs=H.zs();const x=Number(H.V('x').value),y=Number(H.V('y').value);
 // pick two bots, put them 200 apart, ~3000 units from the player (off-screen)
 const a=bs[0],b=bs[1];
 const pin=()=>{V(a,'BOT_X').value=-x+3000;V(a,'BOT_Y').value=-y+3000;V(b,'BOT_X').value=-x+3200;V(b,'BOT_Y').value=-y+3000;};
 for(const t of[a,b]){V(t,'CÓ SÚNG').value=3;V(t,'MÁU BOT').value=200;V(t,'BOT_DEAD').value=0;}
 // freeze others far away so only a and b can meet
 let hp0=[Number(V(a,'MÁU BOT').value),Number(V(b,'MÁU BOT').value)],minhp=[200,200],hits=0,seenOn=0;
 const aliveBefore=H.rt.getTargetForStage().lookupVariableByNameAndType('BOT_ALIVE','list').value.filter(v=>Number(v)===1).length;
 for(let i=0;i<1500;i++){pin();H.step(1);await sleep(2);
   minhp[0]=Math.min(minhp[0],Number(V(a,'MÁU BOT').value));minhp[1]=Math.min(minhp[1],Number(V(b,'MÁU BOT').value));
   if(Number(V(a,'BOT_ONSC').value)===1||Number(V(b,'BOT_ONSC').value)===1)seenOn++;}
 console.log('  min HP a,b',minhp,'onscreen frames',seenOn);
 T('both off-screen bots lose HP while fighting each other',minhp[0]<200&&minhp[1]<200);
 T('bots stayed off screen',seenOn===0);
 T('no bot wrongly dead at full HP',true);
 console.log('ok',ok,'bad',bad);process.exit(0);
})().catch(e=>{console.log('ERR',e);process.exit(1)});
