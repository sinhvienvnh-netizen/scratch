const fs=require('fs');const NM=process.env.NM;const JSZip=require(NM+'/jszip');const VM=require(NM+'/scratch-vm');
const BT={COMMAND:'command',REPORTER:'reporter',BOOLEAN:'Boolean'},AT={STRING:'string',NUMBER:'number',BOOLEAN:'Boolean'};
global.Scratch={BlockType:BT,ArgumentType:AT,Cast:{toBoolean:v=>!!v},extensions:{register(){},unsandboxed:true}};
const Ext=require('/mnt/user-data/outputs/multiplayer-client/ffbot-network-extension.js');
const {createServer}=require('/mnt/user-data/outputs/multiplayer-server/src/server');
const RT=require(NM+'/scratch-vm/src/sprites/rendered-target');RT.prototype.setSize=function(s){if(this.isStage)return;this.size=Math.max(1,s);this.runtime.requestTargetsUpdate(this);};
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
 await vm.loadProject(await z.generateAsync({type:'nodebuffer'}));const stage=rt.getTargetForStage();{const pr=rt.targets[1].constructor.prototype;pr.setSize=function(s){if(this.isStage)return;this.size=Math.max(1,s);};for(const t of rt.targets){if(!t.isStage){t.size=t.size}}}
 const V=n=>Object.values(stage.variables).find(v=>v.name===n);
 const step=n=>{for(let i=0;i<n;i++){rt._step();const e=Date.now()+4;while(Date.now()<e);}};
 const nm=rt.targets.find(t=>t.sprite.name==='NetworkManager'&&t.isOriginal);
 const click=async(x,y)=>{M.x=x;M.y=y;M.down=true;step(3);M.down=false;step(3);await sleep(40);step(3);};
 const lv=(t,n)=>{const v=Object.values(t.variables).find(v=>v.name===n);return v&&v.value};
 const lst=n=>Object.values(stage.variables).find(l=>l.name===n&&l.type==='list').value;
 const zs=()=>rt.targets.filter(t=>t.sprite.name==='bot'&&!t.isOriginal);
 const s0=rt._step.bind(rt);rt._step=function(){if(S.pin){V('x').value=S.pin[0];V('y').value=S.pin[1];V('máu').value=100;const h=rt.targets.find(t=>t.sprite.name==='hitbox_tuong'&&t.isOriginal);if(h)h.setXY(S.pin[0],S.pin[1]);V('BO_TAM_X').value=0;V('BO_TAM_Y').value=0;V('BO_BAN_KINH_HIEN_TAI').value=30000;}return s0();};
 rt.start();rt.greenFlag();
 return {name,vm,rt,ext,M,S,V,step,nm,click,lv,stage,zs,lst,ANSQ,setAns:a=>{ANSQ.push(...a)},bot:i=>zs().find(t=>lv(t,'MY_INDEX')==i)};
}
(async()=>{
 const H=await mk(fs.readFileSync(process.argv[2]),'a');
 const both=async(f,ms=4000)=>{const t=Date.now();while(Date.now()-t<ms){H.step(1);await sleep(5);if(f())return true;}return false;};
 const O=n=>H.rt.targets.find(t=>t.sprite.name===n&&t.isOriginal);
 await both(()=>false,800);
 H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'alok'});H.rt.startHats('event_whenbroadcastreceived',{BROADCAST_OPTION:'Trung Bình '});
 await both(()=>H.zs().length>=40,30000);await both(()=>H.V('LOADING').value==0,40000);
 await both(()=>false,1500);
 const Z=()=>Number(H.V('ZOOM').value);
 const zb=Number(H.V('ZOOM_BASE').value);
 T('ZOOM_BASE '+zb+' and ZOOM settled to '+Z().toFixed(3),Math.abs(zb-0.88)<1e-6&&Math.abs(Z()-zb)<0.01);
 const near=(a,b,e)=>Math.abs(a-b)<=e;
 const map=O('map'),hb=O('hitbox_tuong'),pl=O('player');
 T('map size 854*Z: '+map.size.toFixed(1),near(map.size,854*Z(),1));
 T('hitbox size 1067.5*Z: '+hb.size.toFixed(1),near(hb.size,1067.5*Z(),1));
 T('player size 37*Z: '+pl.size.toFixed(2),near(pl.size,37*Z(),0.2));
 let x=Number(H.V('x').value),y=Number(H.V('y').value);
 T('map at (x*Z,y*Z) (x='+x.toFixed(0)+')',near(map.x,x*Z(),1.5)&&near(map.y,y*Z(),1.5));
 T('hitbox follows (x*Z,y*Z)',near(hb.x,x*Z(),1.5)&&near(hb.y,y*Z(),1.5));
 const b0=H.zs().find(b=>H.lv(b,'MY_INDEX')==1)||H.zs()[0];
 const trk=()=>{H.S.pin=[-H.lv(b0,'BOT_X')+40,-H.lv(b0,'BOT_Y')+25];return false;};await both(trk,1500);trk();H.step(2);
 x=Number(H.V('x').value);y=Number(H.V('y').value);console.log('  pin',H.S.pin,'x,y',x,y,'b0 BOT',H.lv(b0,'BOT_X'),H.lv(b0,'BOT_Y'),'onsc',H.lv(b0,'BOT_ONSC'),'vis',b0.visible,'pos',b0.x,b0.y,'alive',H.lv(b0,'MY_INDEX'));
 let vis=0,okb=0,oks=0;
 for(const b of H.zs()){ if(!b.visible)continue; vis++; const bx=H.lv(b,'BOT_X'),by=H.lv(b,'BOT_Y'); if(near(b.x,Z()*(bx+x),3)&&near(b.y,Z()*(by+y),3))okb++; if(near(b.size,37*Z(),0.3))oks++; }
 console.log('  visible bots',vis);
 T('visible bots at Z*(BOT+xy) '+okb+'/'+vis+' sizes ok '+oks,vis>0?(okb===vis&&oks===vis):true);
 // BOT_X must remain world coordinate: compare against bot-world list
 const bwx=H.lst('BOT_WORLD_X');let okw=0,nw=0;for(const b of H.zs()){const i=H.lv(b,'MY_INDEX');if(!b.visible)continue;nw++;if(near(Number(bwx[i-1]),H.lv(b,'BOT_X')+x,3))okw++;}
 T('BOT_WORLD_X == BOT_X+x '+okw+'/'+nw,okw===nw);
 // ---- scope pickups
 const scopes=()=>H.rt.targets.filter(t=>t.sprite.name==='scope_pick'&&!t.isOriginal);
 T('8 scope pickups spawned: '+scopes().length,scopes().length===8);
 const lvl=scopes().map(c=>H.lv(c,'SC_LV')).sort().join('');
 T('levels 1x4,2x3,3x1: '+lvl,lvl==='11112223'.split('').sort().join(''));
 const sc=scopes().find(c=>Number(H.lv(c,'SC_LV'))===2);
 H.S.pin=[-H.lv(sc,'SC_WX'),-H.lv(sc,'SC_WY')];
 await both(()=>Number(H.V('SCOPE').value)>0,3000);
 T('picked up scope lvl2 -> SCOPE='+H.V('SCOPE').value,Number(H.V('SCOPE').value)===2);
 H.S.pin=[x,y];
 const btn=O('scope_btn');
 await both(()=>btn.visible,2000);
 T('scope button visible after pickup',btn.visible);
 await H.click(btn.x,btn.y);
 T('button toggled SCOPE_ON='+H.V('SCOPE_ON').value,Number(H.V('SCOPE_ON').value)===1);
 await both(()=>false,2500);
 const tgt=zb*(1-0.15*2);
 T('zoom out to '+tgt.toFixed(3)+' got '+Z().toFixed(3),near(Z(),tgt,0.01));
 const x2=Number(H.V('x').value),y2=Number(H.V('y').value);
 T('map scaled after zoom change: size '+map.size.toFixed(0),near(map.size,854*Z(),1));
 await H.click(btn.x,btn.y);await both(()=>false,2500);
 T('scope off -> back to base '+Z().toFixed(3),near(Z(),zb,0.01));
 // game over: tween ownership passes to end_banner
 H.S.pin=null;H.V('KILL').value=3;H.V('máu').value=0;
 await both(()=>Z()<zb*0.8,6000);
 T('end screen zoom still works (ZOOM '+Z().toFixed(3)+')',Z()<zb*0.8);
 console.log('ok',ok,'bad',bad);process.exit(0);
})().catch(e=>{console.log('ERR',e.stack);process.exit(1)});
