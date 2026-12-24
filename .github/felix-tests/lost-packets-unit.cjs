/*
 * Executes the exact repository functions in a Node VM, with synthetic state.
 * Node >= 18; no dependencies, no network, no real data.
 * Usage: node lost-packets-unit.cjs /path/to/felix
 * DOM and IndexedDB writes in saveLostProduct are intentionally mocked.
 * For real browser storage/UI tests use lost-packets-regression.cjs.
 */
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'.');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('index.html'),panda=read('panda-express.js'),integrate=read('integrate.js'),local=read('felix-local.js');
const between=(source,start,end)=>{
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 if(a<0||b<0)throw Error('Source markers not found: '+start+' / '+end);
 return source.slice(a,b);
};
const patched=panda.includes('function warehouseIntakeRecord(');
const source = [
 integrate,
 between(local,'const parcelShop=','\nfunction parcelFits(')+between(local,'\nfunction parcelFits(', '\n}',)+'\n}',
 between(panda,'const normT=', '\n'),
 between(panda,'function excludedFromBox(', '\nfunction boxExcludedPieces('),
 between(panda,'function deliveryStage(', '\n// Personal preview links'),
 between(panda,patched?'const warehouseKey=':'function intakeRecord(', '\nfunction hasPacket('),
 between(panda,'function packetCloudStage(', '\nconst isPriority='),
 between(panda,'const isPriority=', '\nconst priorityStar='),
 between(panda,'function paintWeights(', '\nACT.pkPriority='),
 between(panda,' function lostRow('.trimStart(), '\nfunction packetPanel('),
 between(html,'function feedTrack(raw)', '\nfunction feedShop('),
 between(html,'function lostGroups()', '\nACT.lostPacket='),
 between(panda,'function bindLostSwipe(', '\nasync function updateLost('),
 between(html,'const nameKey=', '\nfunction syncPk('),
 between(html,'function linkToPk(', '\nfunction linkFromPk('),
 between(html,'async function saveLostProduct(', '\nasync function ingest('),
].join('\n');
const no=i=>'TEST'+String(i).padStart(12,'0');
const scan=(i,x={})=>({no:no(i),state:1,kg:'1.50',time:'2026-12-01',...x});
const product=(i,x={})=>({id:'r'+i,shop:'Test Studio',name:'Test Toy '+i,track:no(i),intl:'',price:'10',qty:'1',state:'購入済み',...x});
const packet=(i,x={})=>({id:'p'+i,track:no(i),intl:'',status:'',items:[{lensId:'r'+i,name:'Test Toy '+i,qty:'1'}],shots:[],...x});
const db=(w=[],x={})=>({o:[],s:[],w,ems:[],links:{},owners:{},rev:0,...x});
const ems=(...is)=>({codes:['ZZ000000001ZZ'],refs:is.map(no),n:is.length,kg:'1.5'});
const W=items=>({v:12,kind:'W',items});
const O=(i,track)=>({v:12,kind:'O',id:String(9900000000+i),no:track,shop:'Test Studio',goods:[['Test Toy','',1000,1]],units:0,less:0,original:1000,lines:[['Test Toy','',1000,1,'',0]]});
const j=x=>JSON.parse(JSON.stringify(x));
function harness({lens=[],pkgs=[],privateScan=db()}={}){
 const ctx=vm.createContext({console,L:j(lens),PK:j(pkgs),inbox:j(privateScan),G:[],idb:true,ED:null,seq:0,notices:[],writes:0});
 vm.runInContext(source+'\n'+`
 const appState={get warehouseScans(){return inbox.w},get warehouseExports(){return inbox.ems},
  get latestWarehouse(){return inbox.lastWarehouse},get packages(){return PK},get purchases(){return L}};
 const pandaExpress={normT,excludedFromBox,
   ...(typeof warehouseKey==='function'?{warehouseKey,warehouseEvidence,warehouseIntakeRecord,historicalIntake}:{})};
 const boxItems=k=>k.items;
 const today=()=> '2026-12-24',uid=()=> 'fake-id-'+(++seq);
 const esc=t=>String(t);
 const toast=t=>notices.push(t);
 let answer=false,questions=[];
 const ask=async(message,action)=>{questions.push({message,action});return answer};
 const submit={disabled:false};
 const weightDisplay={innerHTML:''};
 const $=id=>id==='warehouseWeights'?weightDisplay:({querySelector:()=>submit});
 const clean=x=>x;
 let busyImport=false;
 const sharedWrite=async(entries,_blobs,_flag,opts)=>{
   if(!opts.guard(null,{rev:forceConflict?inbox.rev+1:inbox.rev}))throw Error('test guard rejected');
   if(entries.length!==1||entries[0][0]!=='privateScan')throw Error('unexpected write');
   writes++;
 };
 const get=async k=>k==='lens'?L:k==='pkgs'?PK:null;
 const storedShared=x=>x;
 let currentRev=inbox.rev;
 let forceConflict=false;
 const saveProducts=async(next,changed,opts)=>{
   const roots=new Map([['lens',L],['pkgs',PK]]);
   if(!opts.guard(roots,{rev:forceConflict?currentRev+1:inbox.rev}))throw Error('test guard rejected');
   writes++;
 };
 const ACT={homeBox:()=>{}};
 `,ctx);
 const run=(expr)=>vm.runInContext(expr,ctx);
 const apply=(...packets)=>{
   ctx.batch=j(packets);
   const r=run("FelixImport.apply({db:inbox,lens:L,pkgs:PK,gloss:G},batch,'2026-12-24')");
   ctx.inbox=r.db;ctx.L=r.lens;ctx.PK=r.pkgs;
   return j(r);
 };
 return {ctx,run,apply,lost:()=>j(run('lostPackets()')),state:()=>j(run('({db:inbox,lens:L,pkgs:PK})')),
  stages:()=>j(run('cloudPackets().map(k=>[k.track,packetCloudStage(k),k.kg||null])')),
  row:i=>{ctx.track=no(i);return run("lostRow({no:track,kg:Number(inbox.w.find(w=>w.no===track)?.kg),historical:typeof historicalIntake==='function'&&historicalIntake(track)})")},
  groups:()=>j(run('lostGroups()')),
  hide:async(i,yes=true)=>{ctx.track=no(i);ctx.yes=yes;return await run('answer=yes;changeLost(track,false)')},
  restore:async(i)=>{ctx.track=no(i);return await run('changeLost(track,true)')},
  register:async(i,x={})=>{ctx.ED={_lost:no(i)};ctx.newProduct=product(i,x);await run('saveLostProduct(newProduct)');return {writes:ctx.writes,notices:j(ctx.notices)}},
  manual:i=>{ctx.newProduct=product(i);return run("L=[newProduct,...L];linkToPk([newProduct])")},
  approve:async(p,yes=false)=>{ctx.incoming=p;ctx.yes=yes;return await run("answer=yes;typeof confirmManualScan==='function'?confirmManualScan(incoming):true")},
 };
}
const cases=[
 ['01 known domestic pending, intake, international and arrived; orphan distinct; read-only',()=>{
  const h=harness({lens:[product(1),product(2),product(3,{intl:'ZZ000000002ZZ'}),product(4,{intl:'ZZ000000003ZZ',state:'到着済み'})],pkgs:[packet(1),packet(2),packet(3,{intl:'ZZ000000002ZZ',status:'国際輸送中'}),packet(4,{intl:'ZZ000000003ZZ',status:'到着済み'})],privateScan:db([scan(2),scan(3),scan(4),scan(5)])});
  const before=h.state();
  assert.deepEqual(h.lost(),[no(5)]);
  assert.deepEqual(h.stages().map(x=>x[1]),['pending','warehouse','international','arrived']);
  assert.equal(h.stages()[1][2],'1.50');assert.deepEqual(h.state(),before);
 }],
 ['02 state unknown rejected',()=>assert.deepEqual(harness({privateScan:db([scan(10,{state:0})])}).lost(),[])],
 ['03 state hold rejected',()=>assert.deepEqual(harness({privateScan:db([scan(11,{state:3})])}).lost(),[])],
 ['04 carried state rejected',()=>assert.deepEqual(harness({privateScan:db([scan(12,{statusCarried:true})])}).lost(),[])],
 ['05 weight zero rejected',()=>assert.deepEqual(harness({privateScan:db([scan(13,{kg:'0'})])}).lost(),[])],
 ['06 weight Infinity rejected for both confirmed and orphan',()=>{
  const h=harness({lens:[product(14)],pkgs:[packet(14)],privateScan:db([scan(14,{kg:'Infinity'}),scan(15,{kg:'Infinity'})])});
  assert.deepEqual({lost:h.lost(),stages:h.stages().map(x=>x[1])},{lost:[],stages:['pending']});
 }],
 ['07 duplicate exact rows in old backup held',()=>assert.deepEqual(harness({privateScan:db([scan(16),scan(16)])}).lost(),[])],
 ['08 duplicate normalized IDs with conflict held',()=>assert.deepEqual(harness({privateScan:db([scan(17),scan(17,{no:'TEST-'+no(17).slice(4),state:3})])}).lost(),[])],
 ['09 valid state 1 and 2 kept',()=>assert.deepEqual(harness({privateScan:db([scan(18),scan(19,{state:2})])}).lost(),[no(18),no(19)])],
 ['10 existing orphan suppressed by explicit international manifest',()=>assert.deepEqual(harness({privateScan:db([scan(20)],{ems:[ems(20)]})}).lost(),[])],
 ['11 unlinked EMS shipment must not count as confirmed warehouse',()=>{
  const h=harness({lens:[product(21)],pkgs:[packet(21)],privateScan:db([scan(21)],{ems:[ems(21)]})});
  assert.deepEqual(h.lost(),[]);assert.equal(h.stages()[0][1],'pending');
 }],
 ['12 arrived product without intl does not return as warehouse',()=>{
  const h=harness({lens:[product(22,{state:'到着済み'})],pkgs:[packet(22)],privateScan:db([scan(22)])});
  assert.deepEqual(h.lost(),[]);assert.equal(h.stages()[0][1],'pending');
 }],
 ['13 arrived package status with missing intl cannot count as warehouse',()=>{
  const h=harness({lens:[product(23)],pkgs:[packet(23,{status:'到着済み'})],privateScan:db([scan(23)])});
  assert.equal(h.stages()[0][1],'pending');
 }],
 ['14 mixed arrived + active product in same parcel cannot count as warehouse',()=>{
  const h=harness({lens:[product(24),product(25,{track:no(24),state:'到着済み'})],pkgs:[packet(24,{items:[{lensId:'r24'},{lensId:'r25'}]})],privateScan:db([scan(24)])});
  assert.equal(h.stages()[0][1],'pending');
 }],
 ['15 partial scan retains earlier valid orphan explicitly marked history',()=>{
  const h=harness();h.apply(W([scan(26),scan(27)]));h.apply(W([scan(27)]));
  assert.deepEqual(h.lost(),[no(26),no(27)]);assert.equal(h.state().db.w.length,2);
  assert.match(h.row(26),/入庫履歴/);assert.doesNotMatch(h.row(27),/入庫履歴/);
 }],
 ['16 repeated same scan keeps one row; carried and hold hide; valid scan restores',()=>{
  const h=harness();h.apply(W([scan(28)]));h.apply(W([scan(28)]));assert.deepEqual(h.lost(),[no(28)]);assert.equal(h.state().db.w.length,1);
  h.apply(W([scan(28,{state:0})]));assert.equal(h.state().db.w[0].statusCarried,true);assert.deepEqual(h.lost(),[]);
  h.apply(W([scan(28,{state:3})]));assert.deepEqual(h.lost(),[]);
  h.apply(W([scan(28,{state:2,kg:'2.0'})]));assert.deepEqual(h.lost(),[no(28)]);
 }],
 ['17 duplicate rows inside a single scan rejected atomically',()=>{
  const h=harness();const before=h.state();assert.throws(()=>h.apply(W([scan(29),scan(29)])));assert.deepEqual(h.state(),before);
 }],
 ['18 lost registration links product and parcel exactly once',async()=>{
  const h=harness();h.apply(W([scan(30)]));const r=await h.register(30);
  assert.equal(r.writes,1);assert.deepEqual(h.lost(),[]);
  const d=h.state();assert.equal(d.lens.length,1);assert.equal(d.pkgs.length,1);assert.equal(d.pkgs[0].items[0].lensId,d.lens[0].id);assert.equal(h.stages()[0][1],'warehouse');
  h.apply(W([scan(30)]));assert.equal(h.state().pkgs.length,1);assert.deepEqual(h.lost(),[]);
  await h.register(30);assert.equal(h.ctx.writes,1);
 }],
 ['19 lost registration with state arrived is blocked before writes',async()=>{
  const h=harness({privateScan:db([scan(31)])});const before=h.state();const r=await h.register(31,{state:'到着済み'});
  assert.equal(r.writes,0);assert.deepEqual(h.state(),before);
 }],
 ['20 stale revision guard prevents lost registration (mock storage)',async()=>{
  const h=harness({privateScan:db([scan(32)])});h.run('forceConflict=true');const before=h.state();
  const r=await h.register(32);assert.equal(r.writes,0);assert.deepEqual(h.state(),before);
 }],
 ['21 Weidian order rescan links and removes orphan without duplicate',()=>{
  const h=harness();h.apply(W([scan(33)]));assert.deepEqual(h.lost(),[no(33)]);h.apply(O(33,no(33)));
  assert.deepEqual(h.lost(),[]);const d=h.state();assert.equal(d.lens.length,1);assert.equal(d.pkgs.length,1);assert.equal(d.pkgs[0].items[0].lensId,d.lens[0].id);assert.equal(h.stages()[0][1],'warehouse');
  h.apply(O(33,no(33)));assert.equal(h.state().lens.length,1);assert.equal(h.state().pkgs.length,1);
 }],
 ['22 existing product manual parcel linking: one product/packet; orphan disappears',()=>{
  const h=harness({lens:[product(34,{track:''})],privateScan:db([scan(34)])});assert.deepEqual(h.lost(),[no(34)]);
  h.ctx.newProduct=product(34);assert.equal(h.run('L=L.map(r=>r.id===newProduct.id?newProduct:r);linkToPk([newProduct])'),1);
  assert.deepEqual(h.lost(),[]);assert.equal(h.state().lens.length,1);assert.equal(h.state().pkgs.length,1);assert.equal(h.state().pkgs[0].items[0].lensId,'r34');assert.equal(h.stages()[0][1],'warehouse');
 }],
 ['23 warehouse scan followed by genuine EMS scan removes previously visible orphan',()=>{
  const h=harness();h.apply(W([scan(35)]));assert.deepEqual(h.lost(),[no(35)]);
  h.apply({v:12,kind:'I',...ems(35)});assert.deepEqual(h.lost(),[]);assert.equal(h.state().db.w.length,1);assert.equal(h.state().db.ems.length,1);
 }],
 ['24 known parcel with duplicate package IDs remains unconfirmed, not lost',()=>{
  const h=harness({lens:[product(36)],pkgs:[packet(36),packet(36,{id:'other'})],privateScan:db([scan(36)])});
  assert.deepEqual(h.lost(),[]);assert.deepEqual(h.stages().map(x=>x[1]),['pending','pending']);
 }],
 ['25 full-width manual packet ID matches normalized warehouse ID',()=>{
  const full=no(37).replace(/[A-Z0-9]/g,c=>String.fromCharCode(c.charCodeAt(0)+0xfee0));
  const h=harness({lens:[product(37,{track:full})],pkgs:[packet(37,{track:full})],privateScan:db([scan(37)])});
  assert.deepEqual(h.lost(),[]);assert.equal(h.stages()[0][1],'warehouse');
 }],
 ['26 missing latest list metadata marks history; no arbitrary age cutoff',()=>{
  const h=harness({privateScan:db([scan(38,{time:'2020-01-01'})])});assert.deepEqual(h.lost(),[no(38)]);assert.match(h.row(38),/入庫履歴/);
 }],
 ['27 excluded refund product cannot be counted as warehouse, nor orphan',()=>{
  const h=harness({lens:[product(39,{state:'返金済み'})],pkgs:[packet(39)],privateScan:db([scan(39)])});assert.deepEqual(h.lost(),[]);assert.equal(h.stages()[0][1],'pending');
 }],
 ['28 domestic dispatched product with no intake remains pending',()=>{
  const h=harness({lens:[product(40)],pkgs:[packet(40,{status:'発送済み'})]});assert.deepEqual(h.lost(),[]);assert.equal(h.stages()[0][1],'pending');
 }],
 ['29 unrelated purchase with international number must not suppress a genuine orphan',()=>{
  const h=harness({lens:[product(41,{intl:'ZZ000000004ZZ'})],pkgs:[packet(41,{intl:'ZZ000000004ZZ'})],privateScan:db([scan(42)])});assert.deepEqual(h.lost(),[no(42)]);
 }],
 ['30 confirmed warehouse scan + international scan after auto-linked order transitions to international',()=>{
  const h=harness();h.apply(W([scan(43)]),O(43,no(43)));assert.equal(h.stages()[0][1],'warehouse');
  h.apply({v:12,kind:'I',...ems(43)});assert.deepEqual(h.lost(),[]);assert.equal(h.stages()[0][1],'international');
 }],
 ['31 actual weight renderer excludes orphan/pending/shipped, retains selected priority',()=>{
  const h=harness({lens:[product(50),product(51),product(52,{intl:'ZZ000000005ZZ'})],pkgs:[packet(50,{priorityTrack:no(50)}),packet(51,{priorityTrack:no(51)}),packet(52,{intl:'ZZ000000005ZZ',priorityTrack:no(52)})],privateScan:db([scan(50,{kg:'2.5'}),scan(52,{kg:'9'}),scan(53,{kg:'16'})])});
  assert.deepEqual(h.lost(),[no(53)]);
  h.run("paintWeights(cloudPackets().filter(k=>packetCloudStage(k)==='warehouse'))");
  const text=h.run('weightDisplay.innerHTML');assert.match(text,/倉庫内の総重量<b>2\.50 kg/);assert.match(text,/優先発送 1個<b>2\.50 kg/);
 }],
 ['32 a valid old record followed by explicit held scan is excluded, not deleted',()=>{
  const h=harness();h.apply(W([scan(54)]));h.apply(W([scan(54,{state:3})]));h.apply(W([scan(55)]));
  assert.deepEqual(h.lost(),[no(55)]);assert.equal(h.state().db.w.length,2);assert.equal(h.state().db.w[0].state,3);
 }],
 ['33 registered number from an existing order with linked product remains excluded',()=>{
  const h=harness();h.apply(O(56,no(56)));h.apply(W([scan(56)]));assert.deepEqual(h.lost(),[]);assert.equal(h.state().lens.length,1);assert.equal(h.state().pkgs.length,1);
 }],

 ['34 manual product then first Weidian scan is gated; decline preserves all data',async()=>{
  const h=harness();h.apply(W([scan(57)]));await h.register(57,{name:'Test Toy'});
  const before=h.state();
  const allowed=await h.approve(O(57,no(57)),false);
  if(allowed)h.apply(O(57,no(57)));
  assert.equal(allowed,false);assert.deepEqual(h.state(),before);
  assert.match(h.run('questions[0].message'),/未連携の商品が 1 件/);
 }],
 ['35 different same-packet order can be intentionally saved, no guessing or merging',async()=>{
  const h=harness();h.apply(W([scan(58)]));await h.register(58);
  assert.equal(await h.approve(O(58,no(58)),true),true);
  h.apply(O(58,no(58)));assert.equal(h.state().lens.length,2);assert.equal(h.state().pkgs.length,1);
 }],
 ['36 existing scanned order rescan and unrelated number do not trigger warning',async()=>{
  const h=harness();h.apply(W([scan(59)]),O(59,no(59)));assert.equal(await h.approve(O(59,no(59))),true);
  assert.equal(await h.approve(O(60,no(60))),true);
  assert.equal(h.run('questions.length'),0);
 }],

 ['37 hidden packet: cancel no writes, confirm only changes hidden preference and revision',async()=>{
  const h=harness({privateScan:db([scan(70,{kg:'0.75'})])});const before=h.state();
  assert.equal(await h.hide(70,false),false);assert.deepEqual(h.state(),before);
  assert.equal(await h.hide(70,true),true);assert.deepEqual(h.groups(),{active:[],removed:[no(70)]});
  const d=h.state();assert.deepEqual(d.db.w,before.db.w);assert.deepEqual(d.lens,before.lens);assert.deepEqual(d.pkgs,before.pkgs);assert.equal(d.db.rev,before.db.rev+1);assert.equal(h.ctx.writes,1);
 }],
 ['38 hidden number remains hidden after rescan, survives reload state and can restore',async()=>{
  const h=harness();h.apply(W([scan(71)]));await h.hide(71);
  h.apply(W([scan(71,{kg:'1.25'})]));assert.deepEqual(h.groups(),{active:[],removed:[no(71)]});
  const d=h.state(),reloaded=harness({privateScan:d.db,lens:d.lens,pkgs:d.pkgs});
  assert.equal(await reloaded.restore(71),true);assert.deepEqual(reloaded.groups(),{active:[no(71)],removed:[]});
  assert.match(reloaded.row(71),/1\.25 kg/);
 }],
 ['39 hide while valid then scan hold, restore preference only, wait for valid scan',async()=>{
  const h=harness();h.apply(W([scan(72)]));await h.hide(72);
  h.apply(W([scan(72,{state:3})]));assert.deepEqual(h.groups(),{active:[],removed:[no(72)]});
  assert.equal(await h.restore(72),true);assert.deepEqual(h.groups(),{active:[],removed:[]});assert.equal(h.state().db.w.length,1);
  h.apply(W([scan(72,{state:2,kg:'2.10'})]));assert.deepEqual(h.groups(),{active:[no(72)],removed:[]});
 }],
 ['40 legacy full-width hidden key normalized; restore removes only equivalent key',async()=>{
  const f=no(73).replace(/[A-Z0-9]/g,c=>String.fromCharCode(c.charCodeAt(0)+0xfee0));
  const h=harness({privateScan:db([scan(73)],{hiddenLost:[f,no(74)]})});
  assert.deepEqual(h.groups(),{active:[],removed:[no(73)]});assert.equal(await h.restore(73),true);
  assert.deepEqual(h.groups(),{active:[no(73)],removed:[]});assert.deepEqual(h.state().db.hiddenLost,[no(74)]);
 }],
 ['41 hidden orphan still links when order is scanned, archive no longer lists known parcel',async()=>{
  const h=harness();h.apply(W([scan(75)]));await h.hide(75);h.apply(O(75,no(75)));
  assert.deepEqual(h.groups(),{active:[],removed:[]});assert.equal(h.stages()[0][1],'warehouse');assert.equal(h.state().lens.length,1);assert.equal(h.state().pkgs.length,1);
 }],
 ['42 hidden number later found in EMS is excluded even from archive',async()=>{
  const h=harness();h.apply(W([scan(76)]));await h.hide(76);h.apply({v:12,kind:'I',...ems(76)});
  assert.deepEqual(h.groups(),{active:[],removed:[]});assert.equal(h.state().db.w.length,1);assert.equal(h.state().db.ems.length,1);
 }],
 ['43 stale revision blocks hide/restore; preserves other data',async()=>{
  const h=harness({privateScan:db([scan(77),scan(78)],{hiddenLost:[no(78)]})});const before=h.state();h.run('forceConflict=true');
  assert.equal(await h.hide(77),false);assert.equal(await h.restore(78),false);assert.deepEqual(h.state(),before);assert.equal(h.ctx.writes,0);
 }],
 ['44 individual lost weight, historical and deletion buttons remain separate',()=>{
  const h=harness({privateScan:db([scan(79,{kg:'0.75'})],{lastWarehouse:[]})});
  const row=h.row(79);assert.match(row,/0\.75 kg/);assert.match(row,/入庫履歴/);assert.match(row,/data-act="hideLost"/);
  h.run("paintWeights(cloudPackets().filter(k=>packetCloudStage(k)==='warehouse'))");assert.match(h.run('weightDisplay.innerHTML'),/倉庫内の総重量<b>0\.00 kg/);
 }],
 ['45 synthetic pointer gesture only exposes action and suppresses click; vertical gesture not swipe',()=>{
  const h=harness();
  const classes=new Set(), action={hidden:true},front={style:{},setPointerCapture:()=>{}};
  const row={querySelector:s=>s.includes('hideLost')?action:front,classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k)}};
  const root={querySelectorAll:()=>[row]};h.ctx.fakeRoot=root;h.run('bindLostSwipe(fakeRoot)');
  const event=(x,y,type='pointermove')=>({isPrimary:true,button:0,pointerId:1,clientX:x,clientY:y,type});
  front.onpointerdown(event(100,50,'pointerdown'));front.onpointermove(event(15,50));front.onpointerup(event(15,50,'pointerup'));
  assert.equal(action.hidden,false);assert.ok(classes.has('revealed'));
  let prevented=false,stopped=false;front.onclick({stopPropagation:()=>stopped=true,preventDefault:()=>prevented=true});assert.ok(stopped&&prevented);
  row.onkeydown({key:'Escape'});assert.equal(action.hidden,true);
  front.onpointerdown(event(100,50,'pointerdown'));front.onpointermove(event(95,110));front.onpointerup(event(95,110,'pointerup'));assert.equal(action.hidden,true);
  assert.equal(h.ctx.writes,0);
 }],

];
(async()=>{let fail=0; for(const [name,fn] of cases){try{await fn();console.log('PASS '+name)}catch(e){fail++;console.log('FAIL '+name+'\n  '+String(e.message).replace(/\n/g,'\n  '))}}console.log('RESULT '+(cases.length-fail)+'/'+cases.length+' passed, '+fail+' failed');
 process.exitCode=fail?1:0})().catch(e=>{console.error(e);process.exitCode=1});
