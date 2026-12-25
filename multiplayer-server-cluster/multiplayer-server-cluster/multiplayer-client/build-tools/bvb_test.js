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
 const buf=fs.readFileSync(process.argv[2]);const H=await mk(buf,'solo');
 const both=async(f,ms=4000)=>{const t=Date.now();while(Date.now()-t<ms){H.step(1);await sleep(5);if(f())return true;}return false;};
 await both(()=>H.V('LOADING').value==0,30000);
 H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'play'});await both(()=>false,600);
 H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'alok'});H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'Trung Bình '});
 await both(()=>H.zs().length>=40,30000);await both(()=>false,1500);
 const setv=(t,n,v)=>{const x=Object.values(t.variables).find(v=>v.name===n);x.value=v;};
 const px=-H.V('x').value,py=-H.V('y').value;H.S.pin=[H.V('x').value,H.V('y').value];
 // freeze the other bots' guns/AI influence is not possible; just arm and place two bots 300 away from the player, 100 from each other
 const a=H.bot(5),b=H.bot(6);
 for(const [t,dx,dy] of [[a,300,0],[b,300,100]]){setv(t,'BOT_X',px+dx);setv(t,'BOT_Y',py+dy);t.setXY(dx,dy);setv(t,'CÓ SÚNG',1);setv(t,'LOẠI SÚNG BOT',1);setv(t,'BOT_MAG',30);setv(t,'BOT_RES',90);setv(t,'MÁU BOT',200);setv(t,'BOT_STATE',1);setv(t,'BOT_HDG',0);}
 let minA=200,minB=200,bvb=0,tgt=0;
 for(let i=0;i<1500;i++){H.step(1);await sleep(2);
   const ha=H.lv(a,'MÁU BOT'),hb=H.lv(b,'MÁU BOT');minA=Math.min(minA,ha);minB=Math.min(minB,hb);
   const qv=Object.values(H.stage.variables).find(v=>v.name==='BVB_DMG');const q=qv&&qv.value;if(q&&(q[4]>0||q[5]>0))bvb++;
   if(H.lv(a,'BVB_T')==6||H.lv(b,'BVB_T')==5)tgt++;
 }
 console.log('  botA hp min',minA,'botB hp min',minB,'frames with queued bvb dmg',bvb,'frames targeting each other',tgt,'A dead',H.lv(a,'BOT_DEAD'),'B dead',H.lv(b,'BOT_DEAD'));
 T('bot-vs-bot: bots targeted each other',tgt>0);
 T('bot-vs-bot: at least one bot lost HP from the other bot',minA<200||minB<200);
 console.log('BVB',ok,bad);process.exit(0);
})();
