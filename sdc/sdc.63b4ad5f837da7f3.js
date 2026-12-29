(function(ctx){
"use strict";
// 搜打撤 177：纯函数，不依赖页面或联网。输入 hd_soudache 的完整对象。
const SdcCore = (() => {
  const hms = n => Math.floor(n/10000)*3600 + Math.floor(n/100)%100*60 + n%100;
  function build(config) {
    const r = config?.Root;
    if (!['Common','Item','Safezone','Extraction','Opentime','Technology','Tiles','Monster']
      .every(k=>Array.isArray(r?.[k]) && r[k].length)) return null;
    const map = a=>new Map(a.map(x=>[x.id,x]));
    const common=map(r.Common), items=map(r.Item), exits=map(r.Extraction);
    const num = id=>Number(common.get(id)?.param1);
    const [base,step] = String(common.get(6)?.param1).split(',').map(Number);
    const [cap,range,regen]=[1,4,6].map(k=>r.Technology.find(t=>t.techtree===k&&t.level===1)?.param1);
    if (![base,step,cap,range,regen,num(11),num(12),num(13)].every(x=>Number.isFinite(x)&&x>0)) return null;
    const slots=r.Opentime.map(t=>({...t,open:hms(t.signon),close:hms(t.signoff),enter:hms(t.enteron),start:hms(t.starttime)})).sort((a,b)=>a.start-b.start);
    function signup(date,sec) {
      const group=slots.filter(t=>t.validfrom<=date && date<=t.validto);
      if(!group.length)return {phase:'outside'};
      const s=group.find(t=>sec<t.start);
      if(!s)return {phase:'ended'};
      if(sec<s.open)return {phase:'waiting',until:s.open,slot:s};
      if(sec<=s.close)return {phase:'signup',until:s.close,slot:s};
      return {phase:sec<s.enter?'closed':'enter',until:sec<s.enter?s.enter:s.start,slot:s};
    }
    function route({distance,ap,reach=range,rate=regen/1000,limit=cap,reserve=0}) {
      if(!Number.isInteger(distance)||distance<0||!Number.isInteger(reach)||reach<1||
        ![ap,rate,limit,reserve].every(Number.isFinite)||rate<=0||ap<0||reserve<0||limit<base+step||reserve>limit) return null;
      const hop=Math.min(reach,Math.floor((limit-base)/step));
      const moves=Math.ceil(distance/hop),cost=distance*step+moves*base;
      return {moves,cost,wait:Math.max(0,Math.ceil((cost+reserve-ap)/rate-1e-9))};
    }
    function poison(value) {
      if(!Number.isFinite(value)||value<0||value>num(12))return null;
      return {exposure:(num(12)-value)/num(11),clear:value/num(13)};
    }
    function budget(plan,exitId,seconds,buffer=0){
      const e=exits.get(exitId);
      if(!plan||!e||!Number.isFinite(seconds)||!Number.isFinite(buffer)||buffer<0)return null;
      const need=plan.wait+e.casttime+buffer;
      return {need,slack:seconds-need};
    }
    function price(id,count=1) {
      const x=items.get(id);
      if(!x||!Number.isInteger(count)||count<1)return null;
      return {value:x.value*count,weight:x.mass*count/100,density:x.mass>0?100*x.value/x.mass:null,sellable:x.cantsell===0};
    }
    const mobs=new Map(r.Monster.map(x=>[x.generalgroup,x]));
    const encounters=r.Tiles.filter(x=>x.type===11).map(t=>({tile:t,monster:mobs.get(t.enemy)}));
    return {slots,signup,route,price,poison,budget,items,exits,encounters,common,range,rate:regen/1000,cap,phases:r.Safezone};
  }
  return {build,hms};
})();
// 数据层。只保留展示所需索引，物品号与卡牌、技能号分开。
const read=(fn,fallback=null)=>{try{return fn()??fallback}catch{return fallback}};
const list=v=>Array.isArray(v)?v:[];
const by=(rows,key)=>new Map(list(rows).map(t=>[+t[key],t]));
const text=x=>String(x??'').replace(/<[^>]*>|&nbsp;/g,' ').trim();
const num=v=>{
  if(v==null||v==='')return null;
  if(typeof v==='object'&&'low' in v)v=(v.high||0)*4294967296+(v.low>>>0);
  return Number.isFinite(+v)?+v:null;
};
const fmt=n=>n==null?'—':Number(n.toFixed(2)).toLocaleString('zh-CN');
const clock=n=>n==null?'—':[Math.floor(n/60),Math.floor(n%60)].map(i=>String(i).padStart(2,'0')).join(':');
const key=(q,r)=>q+','+r;
const steps=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
const dist=(a,b)=>Math.max(Math.abs(a.q-b.q),Math.abs(a.r-b.r),Math.abs(a.q+a.r-b.q-b.r));
function index(data){
 const R=data?.root;
 const model=SdcCore.build({Root:R});
 if(!model)return null;
 const {items}=model, tiles=by(R.Tiles,'id'),equip=by(R.Equip,'id');
 const itemName=id=>equip.get(+id)?.name||items.get(+id)?.name||'#'+id;
 const mobs=new Map(model.encounters.filter(a=>a.monster).map(({tile:t,monster:x})=>[t.id,{
   title:t.name+' · '+x.generalname,level:t.level,
   info:x.hp+' 血 / 起手 '+x.cardnum+' / '+t.apcost+' 点',
   skills:String(x.getspell||'').split(';').filter(Boolean).map(i=>data.spells[i]||i).join('、'),
   drop:String(x.showdrop||'').split(';').filter(Boolean).map(itemName).join('、')
 }]));
 const tasks=data.tasks||[],tech=list(R.Technology).slice().sort((a,b)=>a.unlockrank-b.unlockrank);
 const tat=new Map(list(R.Tactics).map(a=>[a.zhanfaid,itemName(a.CitationID)]));
 const names=(arr,map)=>list(arr).map(x=>map?.get(+x)||data.spells[x]||'#'+x);
 const phase=t=>model.phases.find(x=>t<x.endtime);
 return {...model,R,tiles,equip,itemName,mobs,tasks,tech,tat,names,phase,data};
}
function slotText(m,now){
 const d=new Date(now+8*3600000),sec=d.getUTCHours()*3600+d.getUTCMinutes()*60+d.getUTCSeconds();
 const s=m.signup(+d.toISOString().slice(0,10).replace(/-/g,''),sec);
 const label={signup:'报名剩余',waiting:'距报名',closed:'距入场',enter:'请入场 · 距开局',outside:'本期未开放',ended:'今日场次已结束'};
 return s.slot?clock(s.slot.start/60)+' 场 · '+label[s.phase]+' '+clock(s.until-sec):label[s.phase];
}
// 记录已见六边格，按可走格求最短路径。未观察到的格不用于连通判断。
function graph(seen,origin) {
 const from=new Map(), start=key(origin.q,origin.r),queue=[start];from.set(start,null);
 for(let i=0;i<queue.length;i++){
  const here=queue[i], [q,r]=here.split(',').map(Number);
  for(const [x,y] of steps){
   const k=key(q+x,r+y);
   if(from.has(k)||!seen.get(k)?.walk)continue;
   from.set(k,here);queue.push(k);
  }
 }
 return dest=>{
  let k=key(dest.q,dest.r);
  if(!from.has(k))return null;
  const out=[];while(k!==start){out.push(seen.get(k));k=from.get(k)}
  return out.reverse();
 };
}
function routes(m,state,buffer){
 const {self,seen,points,ap,rate,reach}=state;
 if(!self||!seen.size)return [];
 const pathTo=graph(seen,self);
 const here=Array.from(points.values()).filter(x=>x.exit&&(x.exit!==3002||x.uses!==0));
 return here.map(x=>{
   const path=pathTo(x),length=path?path.length:dist(x,self);
   const cost=m.route({distance:length,ap,rate,reach,limit:state.limit||m.cap});
   const end=m.phases[m.phases.length-1].endtime;
   const budget=path&&cost&&state.elapsed!=null?m.budget(cost,x.exit,Math.max(0,end-state.elapsed),buffer+(x.cool||0)):null;
   const risk=path&&state.zone?.HasSafeZoneData?read(()=>path.filter(c=>!state.zone.IsInSafeZone(c.q,c.r)).length):null;
   return {...x,path,length,cost,budget,risk,score:(path?0:100000)+(risk||0)*20+(x.fresh?0:30)+length+(cost?.wait||0)+(x.cool||0)+m.exits.get(x.exit).casttime};
 }).sort((a,b)=>a.score-b.score);
}
function pack(m,p) {
 const bag=[],safe=[];
 for(const [input,out] of [[p.Items,bag],[p.SafeBoxItems,safe],[p.SafeBoxEquipmentItems,safe]]){
  for(const t of list(input)){
   const id=+(t.itemId||t.equipmentId),n=+(t.count??1),v=m.price(id,n);
   if(n<=0||!id)continue;
   out.push({id,n,name:m.itemName(id),...v,kind:m.items.get(id)?.type});
  }
 }
 const room=p.SafeBoxWeightLimit==null||p.SafeBoxWeight==null?null:Math.max(0,p.SafeBoxWeightLimit-p.SafeBoxWeight);
 const sorted=a=>a.sort((x,y)=>(y.density||0)-(x.density||0));
 sorted(bag);sorted(safe);
 // 按可分堆数量做有界背包。特殊用途物品单列，锁定格不动。
 const cap=room==null?0:Math.min(2000,Math.floor(room*100+1e-6)),dp=Array(cap+1).fill(null);dp[0]={value:0,take:{}};
 for(const x of bag.filter(x=>x.kind===1&&x.weight>0)){
  const w=m.items.get(x.id).mass;
  for(let i=0;i<Math.min(x.n,Math.floor(cap/w));i++)for(let c=cap;c>=w;c--){
   const a=dp[c-w],v=(a?.value||0)+x.value/x.n;
   if(a&&(!dp[c]||v>dp[c].value))dp[c]={value:v,take:{...a.take,[x.id]:(a.take[x.id]||0)+1}};
  }
 }
 const best=dp.reduce((a,x)=>x&&x.value>a.value?x:a);
 const money=bag.filter(t=>t.kind===1).reduce((a,x)=>a+x.value,0);
 return {bag,safe,room,money,advice:Object.entries(best.take).map(([id,n])=>m.itemName(id)+' ×'+n).join('、')};
}
function gameKey(id){
 if(id&&typeof id==='object'&&'low' in id)return (id.high>>>0)+'-'+(id.low>>>0);
 return String(id||'');
}
function score(t,sid) {
 const a=t?.summary;
 const id=gameKey(a?.gameId||t?.gameId)||sid;
 if(!a||!id)return null;
 const win=!!a.extracted||t.outcome===1;
 if(!win&&a.extracted==null&&!t.outcome)return null;
 const entry=num(a.entryValue),out=win?num(a.extractionValue):0;
 // 分项保留回执，宝箱与宝图可能有重叠，不将两组数量相加。
 const valuable=list(t.valuableItems).map(x=>({item:+(x.itemId||x.equipment?.equipmentId),count:num(x.count)??1,durability:num(x.equipment?.durability)})).filter(x=>x.item>0);
 const chest=list(t.chestRewards).map(x=>({item:+x.itemId,goods:+x.rewardGoodsId,count:num(x.rewardCount)}));
 const treasure=list(t.treasureRewards).map(x=>({goods:+x.goodsId,count:num(x.count)}));
 return {id,win,entry,out,valuable,chest,treasure,exp:num(a.qualificationExp),net:entry==null||out==null?null:out-entry,sec:num(a.durationSec),rank:num(t.rank),players:num(t.playerKillCount),monsters:num(t.monsterKillCount),search:num(t.searchCount)};
}
function record(rows,x,stamp){
 const old=rows.find(t=>t.id===x.id);
 return [{...x,stamp:old?.stamp||stamp},...rows.filter(t=>t.id!==x.id)].sort((a,b)=>b.stamp-a.stamp).slice(0,200);
}
function totals(rows){
 const wins=rows.filter(x=>x.win).length,known=rows.filter(x=>x.net!=null);
 return {wins,rate:rows.length?Math.round(100*wins/rows.length):null,sum:known.reduce((a,x)=>a+x.net,0),known:known.length};
}
// 在可见场景中读取本人的状态，不改写客户端对象。
function raceOf(scene){
 const valid=t=>t&&typeof t.GetSelfCell==='function'&&typeof t.GetGameElapsedSec==='function'&&'SelfPlayerData' in t;
 for(const x of [scene?.raceManager,scene?.manager,scene?.raceMap?.manager,scene?.map?.manager])if(valid(x))return x;
 // 地图管理器在活动时通过 Laya.timer.frameLoop 注册自己。
 const L=window.Laya;
 for(const item of list(L?.timer?._handlers)){
   if(item?.method&&valid(item.caller))return item.caller;
 }
 return null;
}
function progress(ctx,t){
 const x=read(()=>ctx.bridge.quest(t.Id));
 if(!x||x.HasServerData===false||x.hasServerData===false)return null;
 const a=(x.condition_data||x._condition_data)?.[0],b=(x.taskConditions||x.TaskConditions)?.[0];
 const n=num(a?.condition_cnt??b?.nowCount??b?.NowCount);
 const done=!!(x.HasAward||x.CanAward||x.rewarded||x._rewarded||+(x.status??x.Status)===3||+(x.completeTimes??x.complete_cnt)>0);
 return done?'已完成':n==null?null:'进度 '+fmt(n);
}
function workshop(m,h){
 const rank=num(h?.QualificationLevel);
 const done=new Set(),lines=[];
 for(const t of m.tech){
   const level=num(read(()=>h.GetTechnologyLevel(t.techtree)));
   if(t.level<2||done.has(t.techtree)||level!=null&&t.level!==Math.max(1,level)+1)continue;
   done.add(t.techtree);
   const needs=(t.cost||'').split(';').filter(Boolean).map(k=>{
     const [id,n]=k.split(',').map(Number);
     const have=id===10000?num(h?.SeasonData?.progressData?.ancientCoin):h?.WarehouseData?num(read(()=>h.GetWarehouseItemCount(id))):null;
     return m.itemName(id)+(have==null?'需 '+fmt(n):have<n?'差 '+fmt(n-have):'已齐');
   });
   lines.push([t.name+' Lv.'+t.level,t.description,'冒险 '+t.unlockrank+' 级'+(rank!=null&&rank<t.unlockrank?' · 未解锁':''),needs.join('，')]);
 }
 return lines;
}
function observe(m,state,manager){
 const entity=manager.SelfEntity;
 if(!entity)return;
 const c=manager.GetSelfCell();
 if(!Number.isInteger(c?.q)||!Number.isInteger(c?.r))return;
 state.self={q:c.q,r:c.r};
 const cells=list(manager.GetGridsInRadius?.(c.q,c.r,Math.max(10,state.reach)));
 const updated=new Set();
 for(const cell of cells){
  if(!cell?.Visible)continue;
  const q=cell.Q??cell.q,r=cell.R??cell.r;
  if(!Number.isInteger(q)||!Number.isInteger(r))continue;
  const k=key(q,r);updated.add(k);
  state.seen.set(k,{q,r,walk:!!cell.Walkable||k===key(c.q,c.r)});
 }
 state.seen.set(key(c.q,c.r),{...state.self,walk:true});
 for(const [k,x] of state.points){
   if(updated.has(k))state.points.delete(k);else x.fresh=false;
 }
 // 只接收当前界面可见的静态地块。地图记忆不保存玩家位置。
 function visit(x){
   if(!x||x===entity||!Number.isInteger(x.Q)||!Number.isInteger(x.R))return;
   const q=x.Q,r=x.R,k=key(q,r);
   const id=+x.ConfigId,t=m.tiles.get(id);
   const exit=m.exits.has(+x.ExtractionId)?+x.ExtractionId:id===2?(x.IsAdvanced?3002:3001):null;
   if(!exit&&![5,6,10,11,15,16].includes(t?.type))return;
   const cell=manager.GetGrid(q,r);
   if(!cell?.Visible||x.Visible===false||manager.IsHiddenAtVisionTip?.(x))return;
   const uses=num(x.RemainingUses);
   if(exit===3002&&uses===0){state.points.delete(k);return}
   const name=exit?m.exits.get(exit).name:t.name.split('--')[0];
   const info={q,r,id,name,exit,uses,cool:Math.ceil((x.GetCooldownProgress?.()?.remainMs||0)/1000),fresh:true};
   if(!state.points.get(k)?.exit||exit)state.points.set(k,info);
   state.seen.set(k,{q,r,walk:!!cell.Walkable||!!exit});
 }
 manager.GetEntityDict?.()?.forEach((a,b)=>visit(typeof a==='object'?a:b));
}
function connect(ctx,notify){
 let manager=null,off=[],lastLookup=0,lastSave='',account='',sid='',history=[],lastSample=0,lastQuest=0;
 let state={},boundData=null,m=null,activity=0,manual={},slots={},notice='',error='';
 const storage=()=>account?'xc.sdc.v1.'+account:null;
 function save(){
  if(!storage())return;
  try{localStorage.setItem(storage(),JSON.stringify({history,manual}))}catch{error='本地空间不足，本次只保存到内存'}
 }
 function fresh(){state={seen:new Map(),points:new Map(),routes:[],heroes:[],quests:{},h:null};sid='';lastSample=lastQuest=0;lastSave=''}
 fresh();
 function resetManager(){for(const f of off.splice(0))read(f);manager=null;lastLookup=0}
 function settle(t){
   if(!t||t.uid&&account&&String(t.uid)!==account||String(read(()=>ctx.bridge.account(),"")||"")!==account)return;
   const x=score(t,sid);if(!x||JSON.stringify(x)===lastSave)return;
   lastSave=JSON.stringify(x);history=record(history,x,Date.now());save();
   state.result=x;state.fight=false;
 }
 function bind(obj){
   resetManager();manager=obj;if(!obj?.on||!obj.off)return;
   for(const type of ['SHOW_SETTLEMENT','SETTLEMENT_UPDATED','UNIT_BATTLE_START','GAME_DATA_REFRESH','SELF_STATE_CHANGED','PUBLIC_EXTRACTION_CHANGED','SAFE_ZONE_CHANGED','POISON_CHANGED','PLAYER_INVENTORY_CHANGED','GAME_PHASE_CHANGED','RESOURCE_SEARCH_CHANGED','TREASURE_TASK_CHANGED','EXTRACTION_UPDATE']){
    const event='SDC_'+type;
    const handler=data=>{
     if(manager!==obj)return;
     if(type.includes('SETTLEMENT'))settle(data);
     else if(type==='UNIT_BATTLE_START'&&data?.selfIn)state.role=data.vsMonster?'野怪':data.selfAttacking?'进攻':'防守';
     if(type==='GAME_DATA_REFRESH')state.routes=[];
     lastSample=0;
    };
    obj.on(event,stateOwner,handler);off.push(()=>obj.off(event,stateOwner,handler));
   }
 }
 const stateOwner={};
 function update(){
  const now=Date.now(),scene=ctx.scene(),sn=ctx.name(scene),who=String(read(()=>ctx.bridge.account(),'')||'');
  if(who!==account){
   resetManager();fresh();account=who;error="";const loaded=account?read(()=>JSON.parse(localStorage.getItem(storage())),{}):{};
   history=list(loaded.history).slice(0,200);manual=loaded.manual||{};slots={};
  }
  if(ctx.bridge.data!==boundData){resetManager();fresh();boundData=ctx.bridge.data;m=read(()=>index(boundData));lastSample=0}
  if(!m){state.sn=sn;return}
  if(now-lastQuest>=4000){
   lastQuest=now;state.quests=Object.fromEntries(m.tasks.map(t=>[t.Id,progress(ctx,t)]));
  }
  const hall=sn==='SDCHallScene',race=sn==='SDCRaceScene',battle=sn==='SDCTableGameScene';
  state.sn=sn;state.inMode=hall||race||battle;
  if(hall&&scene.hallManager)state.h=scene.hallManager;
  if(!race&&!battle){
   if(!hall)state.h=null;
   state.ready=false;
   if(manager&&now-activity>2200){settle(manager.SettlementNtf);resetManager();const h=hall?state.h:null;fresh();state.h=h;state.sn=sn;state.inMode=hall}
   state.fight=false;return;
  }
  activity=now;
  if(!manager||manager.destroyed||now-lastLookup>2000){
   const obj=raceOf(scene);
   if(obj&&obj!==manager)bind(obj);
   else if(!obj&&race&&manager&&!manager.IsSceneReady)resetManager();
   lastLookup=now;
  }
  state.fight=battle||!!manager?.IsChildTableActive;
  if(!manager){state.ready=false;return}
  const z=manager,p=z.SelfPlayerData;
  if(account&&p?.Uid&&String(p.Uid)!==account){state.ready=false;return}
  const gid=gameKey(z.NetManager?.ParentGameId||z.SettlementNtf?.summary?.gameId||z.SettlementNtf?.gameId);
  if(gid&&sid&&gid!==sid){const h=state.h;fresh();state.h=h;state.inMode=true;state.sn=sn;state.fight=battle||!!z.IsChildTableActive}
  if(gid)sid=gid;
  if(z.SettlementNtf)settle(z.SettlementNtf);
  if(z.IsPreview||!p||state.result||!state.fight&&(z.RaceReady===false||z.IsSceneReady===false)){state.ready=false;return}
  state.ready=true;
  state.elapsed=num(z.GetGameElapsedSec());state.phase=z.GamePhase;
  state.ap=num(p.Ap);state.limit=num(p.ApMax);state.rate=p.ApRecoverIntervalMs>0?1000/p.ApRecoverIntervalMs:m.rate;
  state.reach=m.tech.find(t=>t.techtree===4&&t.level===state.h?.GetTechnologyLevel?.(4))?.param1||m.range;
  state.tox=num(p.Poison);state.protect=num(p.PoisonProtectionRemainMs);
  state.zone=z.PoisonCircle;
  state.heroes=list(p.GeneralInfos).map(t=>({id:t.GeneralId,name:m.data.heroes[t.GeneralId]||'#'+t.GeneralId,hp:t.Hp,max:t.HpMax,dead:t.Dead,main:t.GeneralId===p.CurGeneralId}));
  state.skills=m.names(p.SkillIds);state.tactics=m.names(p.ZhanfaIds,m.tat);state.cards=list(p.CardIds).map(id=>m.data.cards[id]||'#'+id);
  state.weight=num(p.CurrentWeight);state.capacity=num(p.WeightLimit);state.box=num(p.SafeBoxWeightLimit);
  const treasure=z.NetManager?.TreasureTask;
  state.treasure=treasure&&list(m.R.TreasureMap).find(a=>a.itemid===treasure.mapItemId||a.level===treasure.level);
  state.bag=pack(m,p);state.cast=z.GetSelfExtractionProgress?.();
  if(state.fight){
   if(z.IsMonsterChildTable)state.role='野怪';
   state.round=num(scene.BattleRound??scene.battleRound);
   state.wasFight=true;return;
  }
  if(state.wasFight){state.role='';state.wasFight=false;lastSample=0}
  if(now-lastSample>=950){
   lastSample=now;state.self=null;state.routes=[];
   observe(m,state,z);state.routes=routes(m,state,ctx.settings.buffer);
  }
 }
 function poll(){
  try{
   update();
   if(!m)return;
   const label=slotText(m,Date.now());
   if(ctx.settings.remind&&/报名剩余|请入场/.test(label)){
    const id=new Date(Date.now()+28800000).toISOString().slice(0,10)+label.split(' · ')[0]+label.includes('入场');
    if(!slots[id]){slots[id]=true;notify(label)}
   }
  }catch(e){error=text(e.message).slice(0,120);state.ready=false}
 }
 return {poll,stop:resetManager,get view(){return {m,s:state,history,manual,error,account:!!account,connected:!!manager}},
  mark(id){manual[id]=!manual[id];save()},clear(){history=[];save()}};
}
const esc=s=>String(s??'—').replace(/[&<>"']/g,t=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[t]));
const line=(a,b,c='',tag='')=>'<div class="line '+tag+'"><div><b>'+esc(a)+'</b><strong>'+esc(b)+'</strong></div>'+(c?'<small>'+esc(c)+'</small>':'')+'</div>';
const note=s=>'<p>'+esc(s)+'</p>';
const pills=(a)=>'<div class="chips">'+a.map(([k,v])=>'<div><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join('')+'</div>';
function mapInfo(m,s){
 const next=m.phases.find(x=>s.elapsed<x.endtime);
 const timer=s.elapsed==null?'计时待同步':next?(s.elapsed<next.starttime?'距缩圈 '+clock(next.starttime-s.elapsed):'正在缩圈 · '+clock(next.endtime-s.elapsed)):'已过末圈';
 const tox=m.poison(s.tox),poison=tox?'满毒约 '+fmt(tox.exposure)+' 秒':'毒量未知';
 const route=s.routes[0],left=route?.budget?.slack;
 const exposure=read(()=>s.zone?.HasSafeZoneData&&s.self&&!s.zone.IsInSafeZone(s.self.q,s.self.r));
 const casting=s.cast?'撤离读条 '+(s.cast.waiting?'等待确认':fmt(Math.ceil(s.cast.remainMs/1000))+' 秒'):'';
 const alert=exposure?'身处瘴气 · '+poison:s.tox>=70?'毒量过高 · '+poison:left!=null&&left<20?'撤离余量偏低':s.bag?.money>=150000?'财货已达 15 万，建议撤离':s.heroes.some(x=>x.dead)?'一将已负伤，优先撤离':'';
 return {alert,timer,casting,poison};
}
function heroes(m,s){
 const a=s.heroes.map(x=>line((x.main?'主 · ':'备 · ')+x.name,x.dead?'负伤':fmt(x.hp)+' / '+fmt(x.max),'',x.dead?'warn':'')).join('');
 const skill=s.skills||[],tat=s.tactics||[];
 const advice=[];
 if(!skill.length)advice.push('缺技能，优先行军帐篷');
 if(!tat.length)advice.push('缺战法，找帐篷或营地');
 if(!s.cards?.length)advice.push('缺携带牌，找藏书亭');
 if(skill.some(n=>/武圣|无双/.test(n)))advice.push('有杀输出，关注连击、淬血与军鼓');
 if(tat.some(n=>/连击|淬血/.test(n)))advice.push('已有杀系战法，优先补杀来源或武圣');
 if(s.heroes.some(h=>h.dead||h.hp<=1))advice.push('负伤或低血，优先补甲、切将或避战');
 return a+line('技能',skill.length,skill.join('、'))+line('战法',tat.length,tat.join('、'))+line('携带牌',s.cards?.length||0,s.cards?.join('、'))+note(advice.join('。')||'首轮依赖核心技能时慎抢先手。防守撑过三轮即可获胜。');
}
function basic(m,s,ctx){
 const h=s.h;
 if(s.result&&s.inMode&&s.sn!=='SDCHallScene')return line(s.result.win?'已撤离':'未撤离',fmt(s.result.out),'详见战绩 · 已按对局去重');
 if(!s.inMode||s.sn==='SDCHallScene'){
  const w=h?.WarehouseData;
  return line('北京时间',slotText(m,Date.now()),'报名不可取消，开局前 25 秒开放入场。')+
   pills([['冒险等级',h?.QualificationLevel],['体力',h?.Power],['古币',h?.AncientCoinText]])+
   line('仓库',w?list(w.items).length+' 种物品':'未同步',w?'负重 '+fmt(num(w.currentWeightExact??w.currentWeight))+' / '+fmt(num(w.weightLimitExact??w.weightLimit))+' · 请在入场前核对':'进入搜打撤大厅后读取仓库。')+
   note('初期先完成六项引导，预留 2 万古币与 10 个铜锁芯升级暗格。')+
   line('普通撤离','20 秒','带出约一半普通包物资，安全箱另计。')+line('高级撤离','30 秒','全带出，每点限用 2 次。争夺胜者可直接撤离。');
 }
 if(!s.ready)return note('等待本局数据。场景切换或未适配时不估算实时状态。');
 if(s.fight)return line('交战 · '+(s.role||'攻守待确认'),s.round?'轮次参考 '+s.round:'三轮上限',s.role==='防守'?'守满三轮即胜。':s.role==='野怪'?'玩家先手。击败后另留 2 点开箱。':'攻方超时不掉落。争先手会封印自身技能至第二轮。','warn')+heroes(m,s);
 const a=mapInfo(m,s);
 return (a.alert?line('注意',a.alert,'','warn'):'')+pills([['行动点',fmt(s.ap)+' / '+fmt(s.limit)],['毒素',fmt(s.tox)],['已过',clock(s.elapsed)]])+
 line(a.casting||'地图',a.timer,'回点 '+fmt(s.rate)+'/秒 · 无保护时'+a.poison+(s.protect>0?' · 保护 '+Math.ceil(s.protect/1000)+' 秒':''))+
 exits(m,s,ctx,2)+(s.treasure?line(m.itemName(s.treasure.itemid),'挖掘 '+s.treasure.apcost+' 点 · '+s.treasure.digsec+' 秒','确认宝箱已带出后再核对奖励。'):'')+heroes(m,s);
}
function exits(m,s,ctx,limit){
 if(!s.routes.length)return note('暂无已见且可用的撤离点。');
 return s.routes.slice(0,limit).map((x,i)=>{
  const next=x.path?.[Math.min(s.reach,x.path.length)-1];
  const a=x.budget?.slack,info=[x.fresh?'可见':'曾见，请复核',x.uses!=null&&x.exit===3002?'余 '+x.uses+' 次':'',x.cool?'冷却 '+x.cool+' 秒':'',x.path?x.length+' 格':'直距 ≥'+x.length+' 格',x.cost?'约 '+x.cost.cost+' 点':'',x.risk?'经过圈外 '+x.risk+' 格':'',next?'下一段 ('+next.q+','+next.r+')':''].filter(Boolean);
  return line((i+1)+' · '+x.name+' ('+x.q+','+x.r+')',a==null?'路径待确认':(a<=0?'差 ':'余 ')+Math.abs(a)+' 秒',info.join(' · '),a!=null&&a<=10?'warn':'');
 }).join('')+note('按末圈结束估算，预留 '+ctx.settings.buffer+' 秒。占用、交战、缩圈途中变化另计。');
}
function sketch(s){
 if(!s.self)return '';
 const {q,r}=s.self,origin=c=>[(c.q-q+(c.r-r)/2)*11+160,(c.r-r)*9.53+82];
 const vis=c=>dist(c,s.self)<=10;
 let content='';
 for(let i=q-10;i<=q+10;i++)for(let j=r-10;j<=r+10;j++){
   const cell=s.seen.get(key(i,j));if(!cell||!vis(cell))continue;
   const [x,y]=origin(cell);
   content+='<circle cx="'+x+'" cy="'+y+'" r="4.5" fill="'+(cell.walk?'var(--sgs-road)':'var(--sgs-wall)')+'"/>';
 }
 const path=[s.self,...(s.routes[0]?.path||[])].filter(vis);
 content+='<polyline stroke="var(--sgs-accent)" stroke-width="2" fill="none" points="'+path.map(c=>origin(c).join(',')).join(' ')+'"/>';
 for(const c of [...s.points.values(),s.self])if(vis(c)){
  const [x,y]=origin(c);
  content+='<circle cx="'+x+'" cy="'+y+'" r="4" opacity="'+(c.fresh||c===s.self?1:.48)+'" fill="'+(c===s.self?'white':c.exit?'var(--sgs-positive)':mType(c)==='野'?'var(--sgs-danger)':'var(--sgs-gold)')+'"/>';
 }
 return '<svg viewBox="0 0 320 164" style="width:100%">'+content+'</svg>'+note('白 · 自己　绿 · 撤离　金 · 资源　红 · 野怪　淡色为历史。仅显示附近已见格。');
 function mType(c){return s.mobIds?.has(c.id)?'野':''}
}
function details(m,t){
 const names={12145000:'古币',12146301:'宝玉',9030201:'地主豆'};
 const rewards=xs=>list(xs).filter(x=>x.goods).map(x=>(names[x.goods]||'#'+x.goods)+' ×'+fmt(x.count)).join('、');
 const valuable=list(t.valuable).map(x=>m.itemName(x.item)+' ×'+fmt(x.count)+(x.durability==null?'':'（耐久 '+x.durability+'）')).join('、');
 const a=rewards(t.chest),b=rewards(t.treasure);
 return [t.exp!=null?'冒险经验 '+fmt(t.exp):'',valuable?'贵重物品 '+valuable:'',a?'宝箱 '+a:'',b?'宝图 '+b:''].filter(Boolean).map(x=>' · '+x).join('');
}
function content(ctx,v,tab,filter){
 const {m,s,manual,history}=v;
 if(!m)return note('等待 hd_soudache 配置。空表或版本不兼容时暂停。')+note(v.error||'可在下方查看更新状态。');
 const match=(...a)=>!filter||a.join(' ').toLowerCase().includes(filter.toLowerCase());
 const rows=a=>a.join('')||note('暂无对应记录');
 switch(tab){
 case '概览':return basic(m,s,ctx);
 case '地图':{
  if(!s.ready||s.fight)return note('地图对局中显示路径，交战时暂停。')+m.phases.map(x=>line('第 '+x.safezoneid+' 圈',clock(x.starttime)+' – '+clock(x.endtime))).join('');
  s.mobIds=m.mobs;
  return sketch(s)+exits(m,s,ctx,4)+line('已见 '+s.seen.size+' 格','当前位置 '+(s.self?key(s.self.q,s.self.r):'—'))+
   rows([...s.points.values()].filter(x=>!x.exit&&match(x.name,x.id,m.mobs.get(x.id)?.title)).sort((a,b)=>s.self?dist(a,s.self)-dist(b,s.self):0).slice(0,30).map(x=>{
    const mob=m.mobs.get(x.id);return line(mob?.title||x.name,key(x.q,x.r),(x.fresh?'当前':'曾见')+' · '+(mob?mob.info+' · '+mob.skills:(m.tiles.get(x.id)?.apcost??0)+' 点'));
   }));
 }
 case '背包':{
  const b=s.ready&&s.bag;
  const goods=b?b.bag:[...m.items.values()].filter(x=>x.mass>0).map(t=>({...t,...m.price(t.id),name:m.itemName(t.id),n:1})).sort((a,b)=>b.density-a.density);
  return (b?line('负重 '+fmt(s.weight)+' / '+fmt(s.capacity),'财货 '+fmt(b.money),'安全箱剩余 '+fmt(b.room)+' · 已存 '+(b.safe.map(x=>x.name+'×'+x.n).join('、')||'无'))+
    line('建议入箱',b.advice||'无适合的财货','仅按空余容量优化财货，宝玉、豆箱、任务材料另核。'+(b.bag.some(x=>x.id===11100)?'含玉玺，注意一键售卖！':''),'warn'):note('离线物资表 · 进入地图后切换为背包。'))+
   rows(goods.filter(x=>match(x.id,x.name)).map(x=>line(x.name+' ×'+x.n,'价值 '+fmt(x.value),'重 '+fmt(x.weight)+' · 单重 '+fmt(x.density)+(x.sellable===false?' · 不可卖':'')+(b?'':' · '+text(m.items.get(x.id)?.desc)))));
 }
 case '任务':return note('进度来自客户端。无数据时可手动标记，独立于游戏，不领取奖励。')+rows(m.tasks.filter(x=>match(x.Name,x.Id,x.Desc)).map(t=>{
   const status=s.quests[t.Id]||(manual[t.Id]?'手记完成':'未同步');
   return '<button class="task" data-mark="'+t.Id+'">'+line(t.Name,status,t.Id+(t.PrevTask?' · 前置 '+t.PrevTask:'')+' · '+(t.reward||'')+(t.Desc!==t.Name?' · '+t.Desc:''))+'</button>';
 }));
 case '改装':return rows(workshop(m,s.h).filter(a=>match(...a)).map(a=>line(a[0],a[2],a[1]+' · '+a[3])));
 case '野怪':return rows([...m.mobs].sort((a,b)=>b[1].level-a[1].level).filter(([id,x])=>match(id,x.title,x.skills,x.drop)).map(([id,x])=>line(x.title,x.info,x.skills+' · 预览 '+x.drop)));
 case '战绩':{
  const a=totals(history);
  return pills([['场次',history.length],['撤离率',a.rate==null?'—':a.rate+'%'],['净价值',a.known?fmt(a.sum):'—']])+note('最近 200 场 · '+a.known+' 场有完整价值。净值取带出减带入，非古币到账。'+(v.account?'':'账号未识别，仅本次临时记录。'))+
   '<button data-act="export">导出 JSON</button> <button data-act="clear">清空记录</button>'+
   rows(history.map(t=>line((t.win?'成功撤离':'未撤离')+' · '+clock(t.sec),'净 '+fmt(t.net),new Date(t.stamp).toLocaleString()+' · 带入 '+fmt(t.entry)+' / 带出 '+fmt(t.out)+' · 搜 '+fmt(t.search)+' · 击败玩家 '+fmt(t.players)+' / 野怪 '+fmt(t.monsters)+details(m,t))));
 }
 }
}
// 一个实例只持有一个轮询器。热切换或关闭时释放订阅。
const labels=['概览','地图','背包','任务','改装','野怪','战绩'];
const con=connect(ctx,ctx.notify);
const body=ctx.body;
body.innerHTML='<nav>'+labels.map(t=>'<button>'+t+'</button>').join('')+'</nav><div class="filter"><input placeholder="筛选名称、编号、效果" aria-label="筛选"></div><div class="scroll"></div>';
const theme=document.createElement('style');
theme.textContent="/* 延用小抄工具页、主导航与斗地主的颜色。宿主只提供挂载点。 */\n:host{\n --sgs-accent:#C4A7E7;--sgs-muted:#b8a8d4;--sgs-bg:#1E1B2A;--sgs-card:#282438;\n --sgs-line:rgba(196,167,231,.28);--sgs-faint:rgba(196,167,231,.14);\n --sgs-gold:#ffe9b0;--sgs-positive:#9fdc8f;--sgs-danger:#ef8890;\n --sgs-input:#15131F;--sgs-text:#f6eafa;--sgs-road:#483e60;--sgs-wall:#2b263b;\n}\n*{box-sizing:border-box;font:13px/1.55 \"Microsoft Yahei\",sans-serif;color:var(--sgs-text);scrollbar-width:thin;scrollbar-color:#67547f transparent}\n[hidden]{display:none!important}\nsection,#badge,#notice{pointer-events:auto;box-shadow:0 8px 28px #0005;background:var(--sgs-bg);border:1px solid var(--sgs-line);border-radius:8px}\nsection{width:min(378px,96vw);overflow:auto;max-height:94vh}\nheader,footer,nav,.tools,.line>div,.chips{display:flex;align-items:center;gap:6px}\nheader{background:var(--sgs-card);padding:7px 10px;cursor:move;touch-action:none;user-select:none;border-bottom:1px solid var(--sgs-faint)}\nheader b{font-size:15px;color:var(--sgs-accent);flex:1}\nsmall,#status,#message,p,label{font-size:12px;color:var(--sgs-muted);overflow-wrap:anywhere}\n#message{color:var(--sgs-gold)}\np{margin:6px 0}\nnav{padding:4px 5px;gap:2px;border-bottom:1px solid var(--sgs-faint)}\nbutton,input{background:transparent;border:1px solid var(--sgs-line);border-radius:5px;min-width:0;margin:0;font-size:12.5px}\ninput{background:var(--sgs-input);padding:4px 7px;accent-color:var(--sgs-accent)}\nbutton{color:var(--sgs-accent);cursor:pointer;padding:0 10px;min-height:27px;font-weight:700;transition:background .12s}\nbutton:hover:enabled{background:var(--sgs-faint);border-color:rgba(196,167,231,.45)}\nbutton:disabled{opacity:.45;cursor:default}\nbutton:focus-visible,input:focus-visible{outline:1px solid var(--sgs-accent);outline-offset:1px}\nnav button{flex:1;padding:6px 0;border:0;line-height:16px;font-weight:400}\nnav button.sel{color:var(--sgs-gold);background:#c4a7e71a;box-shadow:inset 0 -2px var(--sgs-accent);font-weight:bold}\n#enter,#apply{background:var(--sgs-faint);border-color:rgba(196,167,231,.5);color:#fff3d0}\n#enter:hover,#apply:hover{background:rgba(196,167,231,.24)}\n#entryStatus{flex:1;min-width:124px}\n.filter{padding:7px 10px 0}\n.filter input{width:100%}input::placeholder{color:#a897c8}\ninput[type=number]{width:54px}\ninput[type=checkbox]{vertical-align:middle;margin-right:3px}\n.scroll{max-height:min(48vh,445px);padding:6px 11px;overflow:auto;overscroll-behavior:contain}\n.line{border-bottom:1px solid var(--sgs-faint);padding:8px 0}\n.line>div{justify-content:space-between;flex-wrap:wrap}\nstrong,.chips b{color:var(--sgs-accent);font-weight:bold}\nb{font-weight:bold}\n.line.warn strong,.danger{color:var(--sgs-danger)}\n.chips>div{padding:6px 8px;flex:1;background:var(--sgs-card);border-radius:5px}\n.chips b{display:block;font-size:14px;color:var(--sgs-gold)}\n.task{width:100%;text-align:left;background:none;border-color:transparent;padding:0 4px}\nfooter,.tools{flex-wrap:wrap;padding:6px 10px;gap:8px}\nfooter{border-top:1px solid var(--sgs-line)}\n#status,#message{padding:2px 11px}\n#status{border-top:1px solid var(--sgs-faint);padding-top:5px}\n#message{padding-bottom:8px}\n#badge,#notice{max-width:94vw;padding:6px 12px}\n#badge{color:var(--sgs-accent)}\n#badge.danger,#notice{color:var(--sgs-gold);border-color:var(--sgs-gold)}\nsvg{display:block;background:var(--sgs-input);border-radius:5px}";body.append(theme);
const scroll=body.querySelector('.scroll'),input=body.querySelector('input');
let tab='概览',prev='',interval,alive=true;
function paint(){
 if(!alive)return;
 const view=con.view,{m,s}=view;
 const a=m&&s.ready&&!s.fight&&s.inMode?mapInfo(m,s):null;
 const first=s.routes[0];
 let tiny=s.fight?'交战 · '+(s.role||'三轮上限'):a?(a.casting||a.alert||('AP '+fmt(s.ap)+' · 毒 '+fmt(s.tox)+' · '+(first?.budget?'撤离余 '+first.budget.slack+'s':a.timer))):'搜打撤';
 ctx.badge(tiny,!!a?.alert,s.inMode);
 if(ctx.hidden())return;
 ctx.entryVisible(!s.inMode||s.sn==='SDCHallScene');
 body.querySelectorAll('nav button').forEach(b=>b.classList.toggle('sel',b.textContent===tab));
 input.parentNode.hidden=['概览','战绩'].includes(tab);
 const markup=content(ctx,view,tab,input.parentNode.hidden?'':input.value.trim());
 if(markup!==prev){const y=scroll.scrollTop;scroll.innerHTML=markup;scroll.scrollTop=y;prev=markup}
 ctx.status([s.sn||'等待场景',view.connected?'已连接地图':s.sn==='SDCRaceScene'?'地图未识别':'',m?'配置已载入':'等待配置',view.error].filter(Boolean).join(' · '));
}
function run(){try{con.poll();paint()}catch(e){ctx.status('读取异常 · '+e.message)}}
body.onclick=e=>{
 const btn=e.target.closest('button');if(!btn)return;
 if(btn.closest('nav')){tab=btn.textContent;input.value='';scroll.scrollTop=0;prev=''}
 if(btn.dataset.mark)con.mark(+btn.dataset.mark);
 if(btn.dataset.act==='clear'&&confirm('清空当前账号的搜打撤本地战绩？'))con.clear();
 if(btn.dataset.act==='export'){
   const a=document.createElement('a');
   a.download='搜打撤战绩.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(con.view.history,null,2)],{type:'application/json'}));
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 paint();
};
input.oninput=()=>{scroll.scrollTop=0;paint()};
return {start(){run();interval=setInterval(run,500)},refresh:run,busy(){const {s,connected}=con.view;return !!(s.fight||s.sn==='SDCRaceScene'||connected&&s.inMode&&s.sn!=='SDCHallScene')},
 status(){const v=con.view;return {scene:v.s.sn||'',configured:!!v.m,connected:v.connected,seen:v.s.seen.size,records:v.history.length,error:v.error}},
 destroy(){alive=false;clearInterval(interval);con.stop();body.onclick=input.oninput=null;body.replaceChildren()}};
})
