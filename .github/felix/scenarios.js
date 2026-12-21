// Executed only by run.cjs in a fresh, isolated test page.
if(location.origin!=='http://127.0.0.1:4186'||!idb.name.startsWith('FelixCI-'))throw Error('Test isolation failed');
const goods=[['Test','',100,1]],url='https://test.geilicdn.com/photo.jpg',packet={v:12,kind:'O',id:'100000000000000001',shop:'工房',no:'',goods,units:0,less:0,lines:[['Test','',100,1,url,0]],original:100};
const canvas=document.createElement('canvas');canvas.width=canvas.height=80;
const payload=at=>'FelixDirect1:'+JSON.stringify({at,packet,pictures:[[url,canvas.toDataURL().split(',')[1]]]});
let reads=0,clip=payload(Date.now());
Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>{reads++;if(!clip)throw Error();return clip}}});
const btn=()=>document.querySelector('button.directImport');
const route=v=>{history.replaceState(null,'','#'+v);renderRoute()};
route('lens');check(!btn(),'items');route('orders');check(!btn(),'orders');route('bridge');check(btn()?.offsetHeight>=90&&$("directPaste").hidden&&btn().textContent.includes("Directから読み取る")&&document.querySelectorAll('[data-act=directScan]').length===1,'Lens only');btn().click();await pause();document.querySelector('#m [data-v="0"]').click();await pause();check(reads===0&&cur==='bridge','browser cancel');
Object.defineProperty(navigator,'standalone',{value:true});
btn().click();await pause();await pause();check(cur==='bridge'&&L.length===1&&L[0].photo&&reads===1,'photo import '+$('directState')?.textContent);
G=[{zh:'奶糖泥',ja:'キャラメル泥'},{zh:'泥',ja:'クレイ'},{zh:'软',ja:'やわらか'},{zh:'Test',ja:'テスト訳'}];
const rawSpec='奶糖泥（软）',jpSpec='キャラメル泥（やわらか）';
const td=FelixImport.apply({db:FelixImport.empty(),lens:[],pkgs:[],gloss:G},[{...packet,goods:[['Test',rawSpec,100,1]],lines:[['Test',rawSpec,100,1,url,0]]}],today()).lens[0];
check(td.texture===rawSpec&&td.jp==='テスト訳'&&td.textureJP===jpSpec,'Direct glossary');
check(FelixImport.userText('奶糖泥＋泥',G)==='キャラメル泥＋クレイ','longest');
check(toDrafts([{name:'Test',texture:rawSpec,textureJP:'旧'}],0)[0].textureJP===jpSpec,'scan');
L[0].name=L[0].original='奶糖泥';L[0].texture=rawSpec;L[0].textureJP='旧';L[0].jp='昔';
await put('lens',L);L=await get('lens');
S.templates=[{name:'商品説明文',text:'{素材}'}];
ACT.prepareListing(L[0].id);check($('lsBody').value===jpSpec,'Yahoo glossary');$('lsM').click();check($('lsBody').value===rawSpec,'Mercari original');closeM();
await saveG();
const originalRow=structuredClone(L[0]);
L.push({...L[0],id:'protected',keepJP:true,keepTexture:true},{...L[0],id:'second',photo:'',saleDraft:{v:1,photos:[],sites:[{body:'編集'},{body:'手動'}]}});
await put('lens',L);L=await get('lens');
check(await refreshGlossary()===2,'bulk');
check((await get('lens'))[0].textureJP===jpSpec&&L[0].jp==='キャラメル泥'&&L[0].photo===originalRow.photo&&L[0].texture===rawSpec,'original data');
check(L[1].jp==='昔'&&L[1].textureJP==='旧'&&L[2].saleDraft.sites[1].body==='手動','typed and draft');
check(await applyGlossary()===0,'no repeat writes');
route('gloss');check(!$('gChoices')&&document.querySelector('[data-act=gUndo]'),'undo available');
await gSave({z:'奶糖泥',j:'再更新',n:''},0);check(L[0].jp==='再更新'&&L[2].textureJP.startsWith('再更新'),'on save');
L=(await get('lens')).map(clean);
check(await applyGlossary(true)===2&&L[0].jp==='昔'&&L[2].textureJP==='旧'&&!canUndoGloss(L[0])&&await applyGlossary()===0,'undo and reopen');
L=[originalRow];await put('lens',L);L=await get('lens');G=[];await saveG();
route('lens/'+L[0].id);await pause();check(document.querySelector('.lens-detail .mute.notr').textContent==='奶糖泥'&&document.querySelector('.lens-detail .tex b').textContent===rawSpec&&document.querySelector('.lens-detail p.pre[translate=no]').textContent==='奶糖泥','Chinese detail');
const manualRow=clean({...L[0],textureJP:'自分の訳'});markTyped(manualRow,'textureJP');check(clean(manualRow).keepTexture,'protected edit');
G=[];
const sample=L[0];Object.assign(sample,{qty:'3',shop:'Nicocake',jp:'いちごプリン',texture:'糯米泥',textureJP:'もち米',price:'20'});
await put('lens',L);L=await get('lens');
S.templates=[{name:'商品タイトル',text:'title'},{name:'投稿用の説明文',text:'post'},{name:'商品説明文',category:1,text:'wrong category'},{name:'商品説明文',category:0,text:'nicocake\n\n- テクスチャ: 旧\n- 付属品: タグ、ステッカー\n\n発送します。'}];
route('lens/'+sample.id);await pause();
const openListing=()=>{document.querySelector('[data-act=prepareListing]').click();check($('lsY').getAttribute('aria-pressed')==='true'&&$('lsM').getAttribute('aria-pressed')==='false','yahoo first');if(L[0].saleDraft)check($('lsBody').value==='手動','manual Yahoo first');$('lsM').click()};
const goodTpl=S.templates.pop();
openListing();check(!$('lsTpl')&&!$('lsBody').value,'missing template');$('lsBottomClose').click();check(!$('ls'),'clean close');
S.templates.push(goodTpl);
openListing();check(!$('lsTpl')&&$('lsBody').value.includes('発送します。'),'only description');
check(!$('lsCT')&&!$('lsCB')&&$('lsDone')&&$('lsSave'),'actions');
let copiedText='';
navigator.clipboard.writeText=async v=>{copiedText=v};
const originalText=$('lsBody').value;
$('lsBody').value=originalText.repeat(6);
$('lsBodyQuick').click();
check(copiedText===originalText.repeat(6)&&$('lsBody').rows===5&&$('lsBodyQuick').offsetWidth>0,'collapsed full copy');
$('lsBody').value=originalText;
$('lsQuick').click();check(copiedText===$('lsTitle').value,'title copy');
const lsInput=(k,v)=>{const a=$('ls'+k);a.value=v;a.dispatchEvent(new Event('input',{bubbles:true}))};
lsInput('Body','続き');$('lsBottomClose').click();check($('lsBody').value==='続き'&&$('lsMsg').textContent.includes('破棄'),'guard');$('lsMsg').lastElementChild.click();check($('lsBody').value==='続き'&&!$('lsMsg').textContent,'resume');$('lsBottomClose').click();$('lsMsg').querySelector('button').click();check(!$('ls'),'discard');openListing();
check($('lsTitle').value==='Nicocake スクイーズ 捏捏 squishy'&&$('lsBody').value.includes('糯米泥'),'template');
$('lsIncl').click();check($('lsTitle').value.includes('Nicocake いちごプリン スク'),'name');
lsInput('base',700);lsInput('ship','');check(!$('lsPrice').value&&$('lsProfit').textContent==='—','missing');
lsInput('ship',180);check(+$('lsPrice').value===2290&&$('lsProfit').textContent==='¥1,001','mercari');
$('lsY').click();check(+$('lsPrice').value===2170&&$('lsProfit').textContent==='¥1,002','yahoo');
lsInput('Price',2150);$('lsM').click();lsInput('base',800);check(+$('lsPrice').value===2400,'recalc');
$('lsY').click();check(+$('lsPrice').value===2150,'manual kept');$('lsOffer').click();check(+$('lsPrice').value===2280,'reset');
const oldRate=S.settings.fee;
for(const rate of [0,5,7,8.5,10,25]){S.settings.fee=rate;for(const y of [0,1])for(let cost=0;cost<30000;cost+=7){
 const n=marketSuggestion(y,cost);
 if(n%10||n-marketFee(y,n)-cost<1000||n-10-marketFee(y,n-10)-cost>=1000)throw Error('pricing')
}}
S.settings.fee=oldRate;log.push('price bounds');
lsInput('base',700);lsInput('post',200);lsInput('pack',25);
lsInput('Price',1880);lsInput('Body','手動');$('lsBodyQuick').click();check(copiedText==='手動','edited yahoo copy');$('lsM').click();lsInput('Price',2100);$('lsY').click();
check($('lsPrice').value==='1880'&&$('lsBody').value==='手動','manual');
$('lsSave').click();await pause();check(!document.querySelector('#ls')&&listing(L[0]).listed===0,'saved '+($('lsMsg')?.textContent||''));
check(goodTpl.text.startsWith('nicocake')&&goodTpl.text.includes('旧'),'Notes untouched');
goodTpl.text='最新 {スタジオ名} {素材}';
openListing();check($('lsBody').value==='最新 Nicocake 糯米泥','refresh generated');check($('lsCost').textContent==='¥1,105','fees saved');$('lsY').click();check($('lsPrice').value==='1880'&&$('lsBody').value==='手動'&&$('lsPics').querySelector('img'),'reopen');
$('lsDone').click();$('lsCommit').click();await pause();check(listing(L[0]).listed===1,'one');
openListing();$('lsDone').click();$('lsCommit').click();await pause();check(listing(L[0]).listed===1,'no double');
L[0].qty='1';await put('lens',L);
const fx=window.fake,k=n=>fx.fakeFiles.filter(x=>fx.smartKind(x)===n&&!x.trashed),save=()=>fx.smartRun(true);
await put('cloudBackupFolderV1',{root:true});route('setup');await pause();check($('smartNote')&&typeof ACT.smartSave==='function','ui');
await fx.smartRun(false);check(!fx.fakeFiles.length,'read only');
await save();
check(k('home').length===1&&k('records').length===1&&k('media').length===1&&k('full').length===1,'folders');
check(k('complete').length===1&&k('record').length===1&&k('pack').length===1,'initial');
route('home');await pause();
const badge=()=>$('homeBackup')?.dataset.state;
check(badge()==='ok','saved '+badge());
const letterTest=async dirty=>{
const b=$('homeBackup'); b.parentNode.style.width='280px';const rect=b.getBoundingClientRect(),p=b.parentNode.getBoundingClientRect();
check(Math.abs(rect.right-p.right)<1&&rect.left>=p.left&&b.scrollWidth<=b.clientWidth+1&&b.querySelector('small').textContent==='購入1件'&&b.querySelector('span').textContent===(dirty?'未保存':'保存済み')&&getComputedStyle(b.querySelector(dirty?'.opened':'.sealed')).display!=='none'&&getComputedStyle(b.querySelector(dirty?'.sealed':'.opened')).display==='none','letter '+dirty+' '+rect.width+' '+b.textContent.trim().slice(-24));
};
await letterTest(false);
const rec=await get('driveReceipt1');
await put('driveReceipt1',{...rec,at:new Date(Date.now()-4*864e5).toISOString()});await pause();check(badge()==='due','aged');
await put('driveReceipt1',rec);await put('cloudBackupLastV1',rec.at);await pause();check(badge()==='ok','metadata ignored');
await put('lens',L);await pause();check(badge()==='dirty','dirty '+badge());
await letterTest(true);$('homeBackup').click();await pause();await pause();check($('drivePanel')?.open,'jump');
await fx.smartRun(false);route('home');await pause();check(badge()==='ok','check same '+badge());route('setup');await pause();
const first=k('record')[0],firstPack=k('pack')[0];
const before=await fx.inlineBackup(await fx.readSmart(first)),zip=await fx.inlineBackup(await fx.readBackupFile(fx.bodies.get(k('complete')[0].id)));
check(before.lens[0].photo.startsWith('data:image')&&JSON.stringify(before)===JSON.stringify(zip),'ZIP equivalent');
const n=fx.writes;await save();check(fx.writes===n,'skip');
L[0].qty='3';await save();check(fx.writes===n+1&&k('pack').length===1,'metadata only');
canvas.getContext('2d').fillRect(0,0,50,50);
L.push({...L[0],id:'sample2',name:'Sample',photo:canvas.toDataURL()});
fx.fail='draft';try{await save()}catch{}
check(k('record').length===2&&k('pack').length===2,'interrupted');fx.fail='';await save();check(k('pack').length===2&&k('record').length===3,'resume');
const last=k('record')[0],result=await fx.inlineBackup(await fx.readSmart(last));
check(result.lens.length===2&&result.lens[0].qty==='3'&&result.lens[1].photo===canvas.toDataURL(),'restore contents');
let blocked=false;firstPack.trashed=true;try{await fx.readSmart(last)}catch{blocked=true}
check(blocked,'missing');firstPack.trashed=false;
const original=fx.bodies.get(firstPack.id);fx.bodies.set(firstPack.id,new Blob(['x']));blocked=false;try{await fx.readSmart(first)}catch{blocked=true}
check(blocked,'corrupt');fx.bodies.set(firstPack.id,original);
k('complete')[0].createdTime='2026-01-01T00:00:00Z';await save();check(k('complete').length===2,'periodic');
await ACT.cloudHistory(null,null);check($('cloudList').textContent.includes('スマート保存'),'history');
await ACT.cloudSave();check(fx.fakeFiles.some(x=>!fx.smartKind(x)&&x.appProperties.felixBackup==='1'),'legacy ZIP');
const oldLegacy=fx.fakeFiles.find(x=>!fx.smartKind(x)&&x.appProperties.felixBackup==='1');
for(let i=0;i<11;i++){L[0].qty=String(10+i);await save()}
const weekKey='smartWeekly1:'+k('home')[0].id;
const previous=await get(weekKey);
check(Number.isFinite(previous)&&$('smartWeekly').checked,'initial auto');
const backDays=d=>new Date(Date.now()-d*86400000).toISOString();
for(const f of k('record'))f.createdTime=backDays(15);
const oldCount=k('record').length;
L[0].memo='within week';await save();check(k('record').length===oldCount+1,'weekly throttle');
await put(weekKey,Date.now()-8*86400000);
$('smartWeekly').click();await pause();
L[0].memo='disabled';await save();check(k('record').length===oldCount+2&&await get('smartWeeklyOff1')===true,'disabled');
$('smartWeekly').click();await pause();
await fx.smartRun(false);await save();check(k('record').length===oldCount+2,'check and skip safe');
const oldFull=k('complete').at(-1);
for(let i=0;i<2;i++){
 const {id,...rest}=oldFull;
 const clone=fx.make({...rest,createdTime:backDays(20+i)});
 fx.bodies.set(clone.id,fx.bodies.get(id));
}
const fullNow=k('complete').find(f=>Date.parse(f.createdTime)>Date.now()-86400000);
fx.fakeFiles.splice(fx.fakeFiles.indexOf(fullNow),1);fx.fakeFiles.unshift(fullNow);
const oldBad=k('record').at(-1);const oldBase=oldBad.appProperties.base;oldBad.appProperties.base='other';
L[0].memo='wrong folder';await save();
check(!oldBad.trashed&&$('smartNote').textContent.includes('整理を停止')&&k('complete').length===4,'unsafe stopped');
oldBad.appProperties.base=oldBase;
const young=k('record').slice(0,11);young.forEach((f,i)=>f.createdTime=backDays(1+i/3));
L[0].memo='updated';await save();
check(k('record').length===12&&young.every(f=>!f.trashed)&&k('complete').length===3&&k('pack').length===2&&!oldLegacy.trashed&&$('smartNote').textContent.includes('ゴミ箱'),'keep week and 3 ZIPs');
for(const f of k('record'))f.createdTime=backDays(12);
await put(weekKey,Date.now()-8*86400000);L[0].memo='next week';await save();
check(k('record').length===10&&k('complete').length===3&&k('pack').length===2&&!oldLegacy.trashed,'retention');
await ACT.cloudHistory(null,null);
const chosen=k('record')[0];
L[0].qty='73';
const task=ACT.cloudRestore(chosen.id,null);
for(let i=0;i<25;i++){
 await new Promise(r=>setTimeout(r,60));
 const confirm=document.querySelector('#mbox [data-v="1"],#mbox [data-plan="replace"]');
 if(confirm&&confirm.offsetHeight)confirm.click();
 if(L[0].qty==='20')break
}
await Promise.race([task,pause()]);
check(L[0].qty==='20'&&L.length===2&&(await get('lens'))[0].qty==='20','device restore '+$('cloudStatus')?.textContent);
const parent=fx.make({name:'本番バックアップ',mimeType:'application/vnd.google-apps.folder',capabilities:{canAddChildren:true},parents:['driveRoot']});
const lookalike=fx.make({name:'Felix 自動バックアップ',parents:[parent.id],mimeType:parent.mimeType});
await put('cloudBackupFolderV1',{name:parent.name,id:parent.id});
await save();await save();
const root=k('home').find(x=>x.parents[0]===parent.id);
check(root&&k('home').length===2&&!fx.fakeFiles.some(x=>x.parents?.includes(lookalike.id))&&fx.fakeFiles.filter(x=>x.parents?.includes(root.id)).length===3,'selected folder + same name');
check(k('record').length===11,'reuse selected');
await put('cloudBackupFolderV1',{root:true});
const dest=fx.make({name:'バックアップ',mimeType:parent.mimeType,capabilities:{canAddChildren:true},parents:['sampleFolder']});
await put('cloudBackupFolderV1',{name:dest.name,id:dest.id});
const beforePrep=fx.writes;
const button=document.querySelector('[data-act=smartPrepare]');
fx.mockTime=0;button.click();check($('prepareNotice').textContent.includes('先にGoogle'),'offline notice');
fx.mockTime=Date.now()+600000;button.click();
check(button.textContent.includes('確認中'),'progress');
for(let i=0;i<15&&button.disabled;i++)await pause();
check($('prepareNotice').textContent.includes('準備完了'),'button click '+$('prepareNotice').textContent);
const special=k('home').find(x=>x.parents[0]===dest.id);
check(special&&beforePrep===fx.writes,'prepare only');
special.parents=['sampleFolder'];await save();await save();
check(k('home').length===3&&k('media').some(x=>x.parents[0]===special.id),'sibling reused');
await put('smartHome1:'+dest.id,null);await save();check(k('home').length===3,'rediscover');
special.parents=['elsewhere'];let stopped=false;try{await save()}catch{stopped=true}check(stopped,'unexpected move stopped');
check(L[0].saleDraft.sites[1].body==='手動','draft restored');L[0].saleDraft.sites.forEach(x=>delete x.manual);L[0].saleDraft.auto=false;ACT.prepareListing(L[0].id);$('lsM').click();
check(+$('lsPrice').value===2100,'old mercari');$('lsY').click();check(+$('lsPrice').value===1880,'old yahoo');closeM();
L[0].saleDraft.post='225';delete L[0].saleDraft.pack;
ACT.prepareListing(L[0].id);$('lsM').click();check(+$('lspost').value===225&&+$('lspack').value===0&&$('lsCost').textContent==='¥1,105','legacy');$('lsDefault').click();check($('lsCost').textContent==='¥1,060','reset');closeM();
route('calc');check(+$('domestic').value===160&&+$('pack').value===20&&+$('fee').value===5,'calculator')
route('setup');await pause();check(!$('careToggle').checked&&!$('careToggle').disabled,'default off');
$('careToggle').click();$('mbox').querySelector('[data-v="0"]').click();await pause();check(!$('careToggle').checked&&!await get('libraryTidySince1'),'cancel');
const imgId=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
const testItems=[];
for(let j=1;j<=4;j++){
 canvas.getContext('2d').fillStyle='rgb('+j*40+',10,10)';canvas.getContext('2d').fillRect(0,0,80,80);
 const src=canvas.toDataURL();testItems.push({id:await imgId(d2b(src)),src,name:'Test'+j,date:today()})
}
const broken=clean({id:'broken',name:'broken',photo:'data:,felix-shared-'+ 'd'.repeat(64)});
const receipt=clean({id:'receipt',name:'receipt',source:testItems[3].src});
L.push(receipt);await put('lens',L);L=await get('lens');
const productBefore99=await get('lens'),ref99=productBefore99[0].photo;
const pic99=await readSharedBlob(lazyImageId(ref99)),productHash99=await imgId(pic99);
check(productHash99===await imgId(lazyImageId(L[0].photo)?await readSharedBlob(lazyImageId(L[0].photo)):d2b(L[0].photo)),'in-memory matches stored bytes');
testItems.push({id:productHash99,name:'linked',src:ref99,date:today()});
const day99=86400000,ids99=testItems.map(r=>r.id);
await put('library44',{items:testItems,trash:ids99,favorites:[ids99[2]],trashAt:{[productHash99]:Date.now()-31*day99,[ids99[0]]:Date.now()-31*day99,[ids99[1]]:Date.now()-28*day99,[ids99[2]]:Date.now()-31*day99},rev:crypto.randomUUID()});
const libBefore=await get('library44');
route('library');await pause();await pause();
check(JSON.stringify(await get('library44'))===JSON.stringify(libBefore)&&$('libCount').textContent.includes('枚'),'no deletion');
route('setup');await pause();
const ghost='a'.repeat(64),fakeKey='projectImageV2:'+ghost;
await put(fakeKey,new Blob(['abc']));await put('studioFont:test99',new Blob(['test']));await put('receiptFilesV1',[new Blob(['xyz'])]);
const scanButton99=document.querySelector('[data-act=careScan]');
await ACT.careScan(null,scanButton99);
check($('careResult').textContent.includes('作品の画像　1枚')&&(await get(fakeKey)).size===3&&JSON.stringify(await get('library44'))===JSON.stringify(libBefore),'read-only orphan '+$('careResult').textContent);
await ACT.storageScan(null,document.querySelector('[data-act=storageScan]'));
check(['追加フォント','スキャンの一時保存','写真庫の管理情報'].every(n=>$('storageAnalysis').textContent.includes(n)),'breakdown');
$('careToggle').click();$('mbox').querySelector('[data-v="1"]').click();await pause();check(await get('libraryTidySince1')>0,'explicit enable');
route('library');await pause();await pause();check((await get('library44')).items.length===5,'protected prior');
await put('libraryTidySince1',Date.now()-33*day99);route('home');route('library');await pause();await pause();
const left99=await get('library44');
check(left99.items.length===4&&!left99.trash.includes(ids99[0])&&left99.items.every(r=>ids99.slice(1).includes(r.id)),'only eligible');
check(JSON.stringify(await get('lens'))===JSON.stringify(productBefore99)&&await imgId(await readSharedBlob(lazyImageId(ref99)))===productHash99,'kept product bytes');
L.push(broken);route('home');route('library');await pause();await pause();
const lb100=async(k,extra='')=>{const b=document.querySelector('#lib [data-lib="'+k+'"]'+extra);if(!b)throw Error('button '+k);b.click();await pause()};
const confirm100=async yes=>{$('mbox').querySelector('[data-v="'+yes+'"]').click();await pause();await pause()};
await lb100('tab','[data-i="6"]');await lb100('purgeAll');await confirm100(0);
check((await get('library44')).items.length===4,'cancel purge');
await lb100('select');
const ts103=[...$('libScroll').querySelectorAll('[data-lib="view"]')];
$('libFilter').hidden=false;
for(const key of ['libStudio','libDay']){$(key).focus();check(getComputedStyle($(key)).outlineStyle==='none',key);$(key).blur()}
$('libFilter').hidden=true;
$('libQ').focus();check(getComputedStyle($('libQ')).outlineStyle==='none','search');$('libQ').blur();
while(ts103.length>2&&ts103[0].offsetTop!==ts103[1].offsetTop)ts103.shift();
ts103[0].scrollIntoView({block:'center'});await pause();
const swipe103=async(type,i,dy=0)=>{
 const t=ts103[0],b=ts103[i].getBoundingClientRect(),e=new Event(type,{bubbles:true,cancelable:true});
 e.touches=[{clientX:b.left+b.width/2,clientY:b.top+b.height/2+dy}];t.dispatchEvent(e);return e.defaultPrevented
};
await swipe103('touchstart',0);check(!await swipe103('touchmove',0,24),'vertical scroll');await swipe103('touchend',0);
for(const n of [2,0]){
 await swipe103('touchstart',0);check(await swipe103('touchmove',1),'drag');await swipe103('touchend',1);
 check(ts103.filter(t=>t.getAttribute('aria-pressed')==='true').length===n,'swipe '+n+' '+ts103.map(t=>[t.offsetTop,t.getAttribute('aria-pressed'),t.getBoundingClientRect().top]).join('/'))
}
await lb100('view','[data-id="'+ids99[1]+'"]');await lb100('view','[data-id="'+ids99[3]+'"]');
check($('libCount').textContent.includes('削除可 1枚 ・ 保護 1枚')&&$('libScroll').textContent.includes('注文原本'),'mixed with unreadable');
await lb100('purge');await confirm100(1);
check((await get('library44')).items.length===3,'purge selected');
check((await get('library44')).trash.includes(ids99[3])&&$('libScroll').querySelector('[data-lib="purgeAll"]').disabled,'order source protected');
L.pop();const orig103=L.find(r=>r.id==='receipt');
L.push({...orig103,id:'receipt2',photo:ref99});await put('lens',L);
const reload103=async()=>{route('home');route('library');await pause();await pause();await lb100('tab','[data-i="6"]')};
await reload103();
check($('libScroll').querySelector('[data-lib="purgeAll"]').disabled,'one missing protects both');
orig103.photo=ref99;await put('lens',L);
const before103=await get('lens');
await reload103();
await lb100('purgeAll');check($('mbox').textContent.includes('商品2件'),'warn both');await confirm100(0);
check(JSON.stringify(await get('lens'))===JSON.stringify(before103),'cancel keeps originals');
await lb100('purgeAll');await confirm100(1);check(JSON.stringify(await get('lens'))===JSON.stringify(before103.map(p=>p.id.startsWith('receipt')?{...p,source:''}:p))&&L.filter(p=>p.id.startsWith('receipt')).every(p=>!p.source&&p.photo===ref99),'only source removed');
const protected100=await get('library44');check(protected100.items.length===2&&protected100.trash.includes(productHash99)&&protected100.trash.includes(ids99[2]),'purge all protected');
await lb100('select');await lb100('view','[data-id="'+ids99[2]+'"]');await lb100('restore');
check(!(await get('library44')).trash.includes(ids99[2]),'restore');
route('setup');await pause();
const orphan100=async(j,shared=false)=>{
 canvas.getContext('2d').fillStyle='rgb(20,'+j+',70)';canvas.getContext('2d').fillRect(0,0,80,80);
 const src=canvas.toDataURL(),blob=d2b(src),hash=await imgId(blob),key=shared?'sharedImageV1:'+await imgId(new Blob([src])):'projectImageV2:'+hash;
 await put(key,blob);return {key,blob,hash}
};
const lost=await orphan100(140);
const start100=async()=>{await ACT.careScan(null,document.querySelector('[data-act=careScan]'));await pause();await pause();document.querySelector('#careResult canvas').parentNode.click();await pause()};
await start100();check(!!$('careLib'),'thumb');
$('careLib').click();await pause();await pause();
check(!await get(lost.key)&&(await get('library44')).items.some(r=>r.id===lost.hash),'rescue library');
const lost2=await orphan100(160,true);
L=await get('lens');L.push(clean({id:'missingPhoto',name:'empty',shop:'test'}));await put('lens',L);
await start100();$('careProducts').value='missingPhoto';$('careProducts').onchange();$('careLink').click();await pause();await pause();
check(lazyImageId((await get('lens')).at(-1).photo)===lost2.key.split(':')[1],'rescue product');
let protect100=false;try{await careMove(lost2.key,lost2.blob.size,'delete')}catch{protect100=true}
check(protect100&&await get(lost2.key),'stale reference protected');
const lost3=await orphan100(200);
await start100();$('careDelete').click();await confirm100(0);check(await get(lost3.key),'cancel delete');
await start100();$('careDelete').click();await confirm100(1);check(!await get(lost3.key),'delete orphan');

// Two separate products with identical bytes must share one original in IndexedDB.
const fixture = document.createElement('canvas');
fixture.width=fixture.height=86;
const paint = fixture.getContext('2d');
paint.fillStyle='#ffddbc';
paint.fillRect(0,0,86,86);
const identical=fixture.toDataURL();
const mediaKeys=()=>new Promise((resolve,reject)=>{
 const query=idb.transaction('kv').objectStore('kv').getAllKeys();
 query.onsuccess=()=>resolve(query.result.filter(key=>String(key).startsWith('sharedImageV1:')));
 query.onerror=()=>reject(query.error);
});
const countBefore=(await mediaKeys()).length;
const snapshot=await get('lens');
const copies=['copyA','copyB'].map(id=>clean({id,name:id,photo:identical}));
await put('lens',[...snapshot,...copies]);
const ids=(await get('lens')).slice(-2).map(x=>lazyImageId(x.photo));
check(ids[0]&&ids[0]===ids[1]&&(await mediaKeys()).length===countBefore+1,'identical product images share one stored original');
await put('lens',[...snapshot,copies[0]]);
check(await imgId(await readSharedBlob(ids[0]))===await imgId(d2b(identical)),'removing the second reference keeps the first photo');
