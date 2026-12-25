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
 const mode=process.argv[3];
 const H=await mk(fs.readFileSync(process.argv[2]),'a');
 const both=async(f,ms=4000)=>{const t=Date.now();while(Date.now()-t<ms){H.step(1);await sleep(5);if(f())return true;}return false;};
 const O=n=>H.rt.targets.find(t=>t.sprite.name===n&&t.isOriginal);
 await both(()=>false,800);
 H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'alok'});H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'Trung Bình '});
 await both(()=>H.zs().length>=40,30000);await both(()=>H.V('LOADING').value==0,40000);
 const ban=O('end_banner'),pan=O('end_panel'),rk=O('end_rank'),kl=O('end_kills'),pl=O('player');
 T('before end: banner and panel hidden, ZOOM=ZOOM_BASE',!ban.visible&&!pan.visible&&Number(H.V('ZOOM').value)===Number(H.V('ZOOM_BASE').value));
 H.V('KILL').value=7;
 if(mode==='dead'){H.V('máu').value=0;}
 else{H.V('BOT CÒN LẠI').value=0;H.V('NET_ON').value=0;H.V('máu').value=100;}
 await both(()=>ban.visible,3000);
 T(mode+': banner shown at bottom, costume '+ban.currentCostume+' y='+ban.y,ban.visible&&ban.y<=-120&&ban.currentCostume===(mode==='dead'?0:1));
 const z0=Number(H.V('ZOOM').value);
 await both(()=>false,900);
 await both(()=>false,10);console.log('  dbg thr',H.rt.threads.filter(t=>t.target===ban).map(t=>t.topBlock+':'+t.peekStack()),'ghost',ban.effects.ghost,'order',H.rt.executableTargets.map(t=>t.sprite.name).filter(n=>/player|end_/.test(n)).join(','));const z1=Number(H.V('ZOOM').value);
 T('camera zoom animating down (ZOOM '+z0.toFixed(2)+'->'+z1.toFixed(2)+')',z1<z0);
 T('panel not yet shown while zooming',!pan.visible);
 await both(()=>pan.visible,5000);
 await both(()=>false,600);
 const zf=Number(H.V('ZOOM').value);
 T('panel + rank + kills visible, ZOOM final '+zf.toFixed(2),pan.visible&&rk.visible&&kl.visible&&zf<0.8*Number(H.V('ZOOM_BASE').value)+0.05);
 console.log('  rank costume',rk.getCostumes()[rk.currentCostume].name,'kills costume',kl.getCostumes()[kl.currentCostume].name,'KILL',H.V('KILL').value,'player visible',pl.visible,'panel layer>player',H.rt.getTargetForStage&&true);
 T('player still visible behind the panel',pl.visible);
 T('kills costume = k7',kl.getCostumes()[kl.currentCostume].name==='k7');
 console.log('ok',ok,'bad',bad);process.exit(0);
})().catch(e=>{console.log('ERR',e);process.exit(1)});
