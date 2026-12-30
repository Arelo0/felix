/* Panda Express delivery screens, scanning and tracking. */
function createPandaExpress(appState, {
  $, esc, yen, today, uid, ic, d2b, toast, openM, closeM, ask, formM, copy, get, put,
  storedShared, waitForSharedWrites, saveL, fixS, effRate, readPic, cropFrom, V, AFTER,
  ACT, go, show, card, byId, linkToPk, linkFromPk, allocatedPieces, pieceFreightText, p1AmountIsTotal
}) {
/* ---------- packages (微店 → 中台急便) ---------- */
let packageRevision=0;
const savePK=async()=>{packageRevision++;try{await put('pkgs',appState.packages);return true}catch(e){toast('保存できませんでした');return false}};
const normT=t=>String(t||'').replace(/[\s\-]/g,'').toUpperCase();
const WD_PROMPT=`添付は中国のアプリ「微店」の物流信息（配送情報）画面のスクリーンショットです。次の形のJSONオブジェクトだけを出力してください：{"track":"运单编号（追跡番号）","carrier":"承运公司","status":"物流状态","shipped":"发货时间","items":[{"name":"商品名（中国語原文）","jp":"商品名の日本語訳","spec":"規格・オプション","price":"単価（数字のみ）","qty":"数量（数字のみ）","box":[x1,y1,x2,y2]}]}。boxは、その商品の左側にある小さな商品写真（サムネイル）の位置です。画像全体の左上を(0,0)、右下を(1000,1000)とした整数の座標で、写真の四隅をできるだけ正確に。画面に写っている商品のうち、返金完了・キャンセル済みと明記された商品を除いて上から順に入れてください。「申请退款」のボタンだけでは除外しません。読めない項目は空文字。JSON以外の文章は不要。`;
const ZT_PROMPT=`添付は国際転送サービス「中台急便」（ztjbexp.com）の荷物一覧または订单详情（order details）のスクリーンショットです。写っている各荷物について、Order番号（国内の運単番号＝パケットID）、Invoice no（国際配送の追跡番号。例：EB869874654CN）、Carriers（EMSなど）、Chargeable weight（重量）を読み取り、次の形のJSON配列だけで出力してください：[{"track":"Order番号","intl":"Invoice no（なければ空文字）","carrier":"配送会社（なければ空文字）","kg":"重量（数字のみ）","goods":"GoodsNameがあれば"}]。合計値（total number・Total chargeable weight など）は荷物として出力しないでください。JSON以外の文章は不要。`;
const jsonFrom=t=>{t=String(t||'');const i=t.search(/[\[{]/),j=Math.max(t.lastIndexOf(']'),t.lastIndexOf('}'));return JSON.parse(i>=0&&j>i?t.slice(i,j+1):t)};
function cropBox(src,b){return new Promise(res=>{const im=new Image();im.onload=()=>{const W=im.naturalWidth,H=im.naturalHeight;const v=(b||[]).map(Number);if(v.length<4||!v.every(Number.isFinite))return res('');
const cut=([x1,y1,x2,y2])=>{if(x2<=x1||y2<=y1)return null;const px=(x2-x1)*.04,py=(y2-y1)*.04;x1=Math.max(0,(x1-px)/1000*W);y1=Math.max(0,(y1-py)/1000*H);x2=Math.min(W,(x2+px)/1000*W);y2=Math.min(H,(y2+py)/1000*H);const w=x2-x1,h=y2-y1;if(w<4||h<4)return null;const k=Math.min(1,1200/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,x1,y1,w,h,0,0,c.width,c.height);
let sc=0;try{const d=x.getImageData(0,0,c.width,c.height).data;let n=0,m=0,q=0,wh=0;for(let t=0;t<d.length;t+=16){const l=(d[t]*3+d[t+1]*6+d[t+2])/10;n++;m+=l;q+=l*l;if(l>235)wh++}m/=n;sc=Math.sqrt(Math.max(0,q/n-m*m))*(1-wh/n*.6)}catch(e){sc=50}return{c,sc}};
const A=cut(v),Bx=cut([v[1],v[0],v[3],v[2]]);let best=A&&(!Bx||A.sc>=Bx.sc*1.15)?A:(Bx||A);
if(!best||best.sc<8)return res('');res(best.c.toDataURL('image/jpeg',.94))};im.onerror=()=>res('');im.src=src})}
function pandaOrders(text) {
  const orders = new Set();
  const lines = text.normalize('NFKC').toUpperCase();
  for (const match of lines.matchAll(/(?:^|\n)[ \t]*ORDER\b\s*[:：#]?\s*([A-Z0-9]{6,40})(?=\s|$)/g)) {
    if (/\d/.test(match[1])) orders.add(match[1]);
  }
  return [...orders];
}

function pandaMatches(numbers, intl, packages, records) {
  return numbers.map(number => {
    const hits = packages.filter(p => normT(p.track) === number);
    const linked = records.filter(r => !excludedFromBox(r) && normT(r.track) === number);
    let reason = '';
    if (!hits.length) reason = 'Felixに未登録';
    else if (new Set([...parcelShops(hits[0],records),...linked.map(r=>parcelShop(r.shop))].filter(Boolean)).size>1) reason='ショップが異なります';else if (hits.length > 1) reason = '国内番号が重複';
    else if ([...hits,...linked].some(p => p.intl && normT(p.intl) !== intl)) reason = '別の箱に登録済み';
    return {number, reason};
  });
}

function applyPandaBox(numbers,intl,packages,records) {
  const review = pandaMatches(numbers,intl,packages,records);
  const allowed = new Set(review.filter(r=>!r.reason).map(r=>r.number));
  const assign = row => allowed.has(normT(row.track)) ? {...row,intl} : row;
  return {packages:packages.map(assign),records:records.map(r=>excludedFromBox(r)?r:assign(r)),review};
}

function boxWithFreight(numbers,intl,packages,records,studio,freight,extra){
  const next=numbers?applyPandaBox(numbers,intl,packages,records):{packages,records,review:[]};
  if(numbers&&!next.review.some(r=>!r.reason))return next;
  if(!numbers&&!packages.some(k=>normT(k.intl)===intl))throw Error('箱が見つかりません');
  if(extra!==undefined)studio={...studio,boxExtras:{...studio.boxExtras,[intl]:extra}};
  if(!freight)return extra===undefined?next:{...next,studio};
  const matches=studio.shipments.filter(sh=>normT(sh.name)===intl);
  if(matches.length>1)throw Error('同じ箱の送料が複数あります');
  const shipment={...matches[0],id:matches[0]?.id??uid(),name:intl,...freight};
  const shipments=matches.length?studio.shipments.map(sh=>sh===matches[0]?shipment:sh):[...studio.shipments,shipment];
  return {...next,studio:{...studio,shipments}};
}
// Rename a box as one transaction; shipment IDs and packet/item identities stay intact.
function renameBoxData(oldNumber,newNumber,packages,records,studio){
  const old=normT(oldNumber),next=normT(String(newNumber).normalize('NFKC'));
  if(!/^[A-Z0-9]{6,40}$/.test(next)||!/[0-9]/.test(next)||old===next)throw Error('新しい追跡番号を確認してね');
  const own=packages.filter(k=>normT(k.intl)===old);
  if(!own.length)throw Error('箱が見つかりません');
  const extras=studio.boxExtras||{},history=studio.boxNumberHistory||{};
  const occupied=(n)=>packages.some(k=>normT(k.intl)===n||normT(k.track)===n)||records.some(r=>normT(r.intl)===n||normT(r.track)===n)||studio.shipments.some(sh=>normT(sh.name)===n)||Object.keys(extras).some(k=>normT(k)===n)||Object.keys(history).some(k=>normT(k)===n);
  if(occupied(next))throw Error('新しい番号は既に登録されています。別の箱との結合はできません');
  const matchingExtras=Object.keys(extras).filter(k=>normT(k)===old);
  if(matchingExtras.length>1||studio.shipments.filter(sh=>normT(sh.name)===old).length>1)throw Error('旧番号の送料・点数に重複があります。先に確認してね');
  const boxExtras={...extras};
  if(matchingExtras.length){boxExtras[next]=extras[matchingExtras[0]];delete boxExtras[matchingExtras[0]]}
  const boxNumberHistory={...history};
  const prior=Array.isArray(history[old])?history[old]:[];
  delete boxNumberHistory[old];
  boxNumberHistory[next]=[...prior,{from:old,to:next,date:new Date().toISOString()}];
  const tracks=new Set(own.map(k=>normT(k.track)).filter(Boolean));
  const ids=new Set(own.flatMap(k=>k.items||[]).map(i=>i.lensId).filter(Boolean));
  const belongs=r=>normT(r.intl)===old||(!normT(r.intl)&&(ids.has(r.id)||(tracks.has(normT(r.track))&&own.some(k=>normT(k.track)===normT(r.track)&&parcelFits(k,r,records)))));
  return {packages:packages.map(k=>normT(k.intl)===old?{...k,intl:next}:k),records:records.map(r=>belongs(r)?{...r,intl:next}:r),studio:{...studio,boxExtras,boxNumberHistory,shipments:studio.shipments.map(sh=>normT(sh.name)===old?{...sh,name:next}:sh)},number:next};
}
// Preserve the selected shipment ID and numeric historical costs when resolving duplicates.
function editFreightData(studio,name,freight,keepId,expectedIds){
  const key=normT(name),matches=studio.shipments.filter(x=>normT(x.name)===key);
  if(!key||JSON.stringify(matches.map(x=>String(x.id)).sort())!==JSON.stringify(expectedIds.map(String).sort()))throw Error('送料の登録状況が変わりました。もう一度確認してね');
  const keep=matches.find(x=>String(x.id)===String(keepId));
  if(matches.length&&!keep)throw Error('残す送料を選んでね');
  if(!keep&&!freight)throw Error('送料を入力してね');
  const removed=new Set(matches.filter(x=>x!==keep).map(x=>String(x.id)));
  const replacement=freight?{...keep,id:keep?.id??uid(),name:keep?.name??name,...freight}:keep;
  const remap=o=>o&&o.shipment!=null&&removed.has(String(o.shipment))?{...o,shipment:keep.id}:o;
  const items=studio.items.map(x=>{const y=remap(x);return Array.isArray(y.lines)?{...y,lines:y.lines.map(remap)}:y});
  return {...studio,items,shipments:keep?studio.shipments.filter(x=>!removed.has(String(x.id))).map(x=>x===keep?replacement:x):[...studio.shipments,replacement]};
}
function freightProfitPlan(studio,name,freight,keepId){
  const matches=studio.shipments.filter(x=>normT(x.name)===normT(name)),ids=new Set(matches.map(x=>String(x.id)));
  const target=freight||matches.find(x=>String(x.id)===String(keepId));
  if(!target)return {changes:[],skipped:[]};
  const changes=[],skipped=[];
  for(const item of studio.items){
    const lines=Array.isArray(item.lines)?item.lines:null;
    const affected=lines?lines.some(l=>ids.has(String(l.shipment))):ids.has(String(item.shipment));
    if(!affected)continue;
    // Legacy calculator records lack the saved weight / allocation basis; never guess it.
    if(!lines||!Number.isFinite(item.freight)||!Number.isFinite(item.cost)||!Number.isFinite(item.profit)||Math.round(lines.reduce((n,l)=>n+Number(l.freight),0))!==item.freight){skipped.push({id:item.id,name:item.name||'商品'});continue}
    const updated=lines.map(l=>{
      if(!ids.has(String(l.shipment)))return l;
      const qty=Number(l.qty),size=Number(l.setSize??1),pieces=Number(l.boxPieces),grams=Number(l.grams);
      if(!(qty>0&&size>0&&Number.isFinite(l.freight)))return null;
      const unit=pieces>0?target.cost/pieces:grams>0&&target.weight>0?grams/1000*target.cost/target.weight:NaN;
      return Number.isFinite(unit)?{...l,freight:qty*unit/size}:null;
    });
    if(updated.some(l=>!l)){skipped.push({id:item.id,name:item.name||'商品'});continue}
    const newFreight=Math.round(updated.reduce((n,l)=>n+l.freight,0)),delta=newFreight-item.freight;
    if(delta||updated.some((l,i)=>l.freight!==lines[i].freight))changes.push({id:item.id,name:item.name||'商品',sold:!!item.sold,before:item.profit,after:item.profit-delta,oldFreight:item.freight,newFreight,lines:updated,signature:JSON.stringify(item)});
  }
  return {changes,skipped};
}
function applyFreightProfitPlan(studio,plan){
  const map=new Map(plan.changes.map(c=>[String(c.id),c]));
  return {...studio,items:studio.items.map(x=>{
    const c=map.get(String(x.id));if(!c)return x;
    return {...x,lines:x.lines.map((l,i)=>({...l,freight:c.lines[i].freight})),freight:c.newFreight,cost:x.cost+c.newFreight-c.oldFreight,profit:c.after};
  })};
}
function previewFreightProfit(name,freight,keepId){return freightProfitPlan(appState.studio,name,freight,keepId)}
async function editFreight(name,freight,keepId,expectedIds,approvedPlan){
  const change=studio=>{
    const source=fixS(studio||appState.studio);
    const next=editFreightData(source,name,freight,keepId,expectedIds);
    if(!approvedPlan)return next;
    const current=freightProfitPlan(source,name,freight,keepId);
    if(JSON.stringify(current)!==JSON.stringify(approvedPlan))throw Error('販売記録が変わりました。再確認してね');
    return applyFreightProfitPlan(next,current);
  };
  if(!appState.database){
    const next=change(JSON.parse(localStorage.getItem('felix:studio')));
    localStorage.setItem('felix:studio',JSON.stringify(next));appState.studio=next;return;
  }
  await waitForSharedWrites();
  await new Promise((resolve,reject)=>{
    const tx=appState.database.transaction('kv','readwrite'),kv=tx.objectStore('kv'),req=kv.get('studio');let failure;
    req.onsuccess=()=>{try{kv.put(storedShared(change(req.result)),'studio')}catch(e){failure=e;tx.abort()}};
    tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(failure||tx.error);
  });
  appState.studio=await get('studio');
}
async function storePandaBox(numbers,intl,freight,extra,renameTo) {
  if(!appState.database){
    const keys=['pkgs','lens','studio'],before=keys.map(k=>localStorage.getItem('felix:'+k));
    const [packages,records,studio]=before.map(s=>JSON.parse(s));
    const next=renameTo!==undefined?renameBoxData(intl,renameTo,packages||appState.packages,records||appState.purchases,studio?fixS(studio):appState.studio):boxWithFreight(numbers,intl,packages||appState.packages,records||appState.purchases,studio?fixS(studio):appState.studio,freight,extra);
    const values=[next.packages,next.records,next.studio].filter(v=>v!==undefined);
    let written=0;
    try{for(const value of values){localStorage.setItem('felix:'+keys[written],JSON.stringify(value));written++}}
    catch(error){while(written){const i=--written;if(before[i]===null)localStorage.removeItem('felix:'+keys[i]);else localStorage.setItem('felix:'+keys[i],before[i])}throw error}
    return next;
  }
  await waitForSharedWrites();
  return new Promise((resolve,reject)=>{
    const tx=appState.database.transaction('kv','readwrite'),kv=tx.objectStore('kv');
    const a=kv.get('pkgs'),b=kv.get('lens'),c=kv.get('studio');
    let next, failure;
    c.onsuccess=()=>{
      try{
        next=renameTo!==undefined?renameBoxData(intl,renameTo,a.result||appState.packages,b.result||appState.purchases,c.result?fixS(c.result):appState.studio):boxWithFreight(numbers,intl,a.result||appState.packages,b.result||appState.purchases,c.result?fixS(c.result):appState.studio,freight,extra);
        kv.put(storedShared(next.packages),'pkgs');kv.put(storedShared(next.records),'lens');
        if(next.studio)kv.put(storedShared(next.studio),'studio');
      }catch(error){failure=error;tx.abort()}
    };
    tx.oncomplete=()=>Promise.all([get('pkgs'),get('lens'),next.studio?get('studio'):Promise.resolve(undefined)]).then(([packages,records,studio])=>resolve({...next,packages,records,...(studio===undefined?{}:{studio})}),reject);
    tx.onabort=tx.onerror=()=>reject(failure||tx.error);
  });
}

function attachPandaManifest() {
  const form=$('pandaBox'), result=$('pandaReview');
  let selection=null, busy=false;
  const f=form.elements;
  let loaded='';
  function loadFee(){
    const intl=normT(f.invoice.value);
    if(intl===loaded)return;
    const old=appState.studio.shipments.find(sh=>normT(sh.name)===intl);
    if(old||loaded||Object.hasOwn(appState.studio.boxExtras||{},intl))f.extra.value=appState.studio.boxExtras?.[intl]??'';
    if(old||loaded){
      f.amount.value=old?(old.orig??old.cost):'';
      f.currency.value=old?.cur||'JPY';if(!old)f.currency.value='CNY';
      f.weight.value=old?.weight||'';f.rate.value=old?.cur==='CNY'?old.rate:effRate();
    }
    loaded=intl;
  }
  f.invoice.onchange=()=>{loadFee();$('manifestRate').hidden=f.currency.value==='JPY'};
  form.oninput=()=>{selection=null;result.replaceChildren();$('manifestRate').hidden=f.currency.value==='JPY'};

  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy)return;
    const numbers=pandaOrders(form.elements.orders.value),intl=normT(form.elements.invoice.value.normalize('NFKC'));
    if(!numbers.length||!/^([A-Z0-9]{6,40})$/.test(intl)||!/[0-9]/.test(intl)||numbers.includes(intl)){
      result.textContent='Orderのある明細と、箱の国際追跡番号（Invoice no）を確認してね。';return;
    }
    loadFee();
    const extra=f.extra.value===''?null:Number(f.extra.value);
    if(extra!==null&&(!Number.isSafeInteger(extra)||extra<0)){result.textContent='未登録の商品点数は0以上の整数で入力してね。';return}
    let freight=null;
    if(f.amount.value!==''){
      const cur=f.currency.value,orig=Number(f.amount.value),weight=Number(f.weight.value),rate=cur==='CNY'?Number(f.rate.value):1;
      if(!(weight>0&&rate>0&&Number.isFinite(orig*rate)&&orig>=0)){result.textContent='送料を保存するには箱の総重量と支払いレートを確認してね。';return}
      if(appState.studio.shipments.filter(sh=>normT(sh.name)===intl).length>1){result.textContent='同じ番号の送料が複数登録されています。「海外送料」で確認してね。';return}
      freight={cur,orig,weight,rate,cost:Math.round(orig*rate)};
    }
    if(!selection){
      const review=pandaMatches(numbers,intl,appState.packages,appState.purchases);
      selection=review.filter(r=>!r.reason).map(r=>r.number);
      const included=new Set(selection);
      const pieces=appState.packages.filter(k=>normT(k.intl)===intl||included.has(normT(k.track))).reduce((n,k)=>n+packetPieces(k,boxItems(k)),extra??0);
      result.innerHTML='<p>'+esc(intl)+' にまとめる荷物 '+selection.length+'件 ／ 明細 '+numbers.length+'件</p>'+
        (freight?'<p>この箱の送料：'+esc(freight.orig)+(freight.cur==='CNY'?'元':'円')+'（'+yen(freight.cost)+'）'+(pieces?' ／ 合計'+pieces+'点 · 1点 '+Number((freight.orig/pieces).toFixed(2))+(freight.cur==='CNY'?'元':'円'):'')+'</p>':'')+
        '<p>'+esc(extra===null?'送料は暫定（未登録の商品点数は開封後に入力）':'未登録の商品 '+extra+'点を含めて配分')+'</p>'+
        review.map(r=>'<div>'+esc(r.number)+'　'+esc(r.reason||'一致')+'</div>').join('')+
        (selection.length?'<button type="submit" class="pri">一致した荷物に反映</button>':'');
      if(!selection.length)selection=null;
      return;
    }
    if(e.submitter?.closest('#pandaReview')!==result){selection=null;form.requestSubmit();return;}
    busy=true;
    try{
      const existing=appState.studio.shipments.find(sh=>normT(sh.name)===intl);
      if(freight&&existing&&['cur','orig','weight','rate','cost'].some(k=>String(existing[k])!==String(freight[k]))){
        if(!await ask('登録済みの送料を更新しますか？\\n現在：'+yen(existing.cost)+'\\n変更後：'+yen(freight.cost),'更新する'))return;
      }
      const next=await storePandaBox(selection,intl,freight,extra);appState.packages=next.packages;appState.purchases=next.records;if(next.studio)appState.studio=next.studio;
      result.textContent=next.review.filter(r=>!r.reason).length+'件を箱 '+intl+' に反映しました。'+(freight&&next.studio?'送料も保存しました。':'');
      selection=null;paintPk();
    } catch {result.textContent='保存できませんでした。もう一度照合してください。';selection=null;}
    finally {busy=false;}
  };
}

let PQ='',PB={pics:[],groups:[],busy:false,msg:''},ZM=null;
let cloudFilter='';
const pandaClosedBox='data:image/webp;base64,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';
const pandaOpenBox='data:image/webp;base64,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';
const pandaStackedBoxes='data:image/webp;base64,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';
const deliveryClouds=[['warehouse','倉庫内の荷物','box'],['international','国際輸送中','air'],['arrived','到着済み','home']];
function deliveryStage(k){
  const status=String(k.status||'').trim();
  if(String(k.intl||'').trim()){
    return /^(到着済み|日本配達完了|日本で受取済み)$/.test(status)?'arrived':'international';
  }
  // A domestic tracking number alone can exist before the studio ships.
  if(!status)return k.shipped?'toWarehouse':'';
  const moving=/^(倉庫へ配送中|倉庫へ輸送中|発送済み?|発送しました|配送中|輸送中|配達中|国内配送中|集荷済み?|已发货|已發貨|卖家已发货|賣家已發貨|已揽收|已攬收|运输中|運輸中|在途|派送中|待收货|待收貨)$/;
  return moving.test(status)?'toWarehouse':'';
}
// Personal preview links keep the number in the URL fragment, on this device.
const previewMatch=/^#parcel=([A-Z0-9]{6,40})$/i.exec(location.hash);
const previewNumber=previewMatch?normT(previewMatch[1]):'';
async function importTrackingSnapshot(hash=location.hash){
  const match=/^#jtexpress-waiting=([A-Z0-9]{6,40})[&/](\d{4}-\d{2}-\d{2})$/i.exec(hash);
  if(!match)return false;
  const track=normT(match[1]),day=match[2];
  if(appState.packages.filter(k=>normT(k.track)===track).length>1)return false;const index=appState.packages.findIndex(k=>normT(k.track)===track);
  const previous=appState.packages[index];
  if(!previous?.trackingWaitingOn||previous.trackingWaitingOn<day){
    const parcel={...(previous||{id:uid(),track,intl:'',status:'',shipped:'',items:[],shots:[],created:today()}),
      carrier:previous?.carrier||'极兔速递',trackingWaitingOn:day};
    if(previous)appState.packages[index]=parcel;else appState.packages.unshift(parcel);
    if(!await savePK()){
      if(previous)appState.packages[index]=previous;else appState.packages=appState.packages.filter(k=>k!==parcel);
      return false;
    }
  }
  history.replaceState(null,'',location.pathname+location.search+'#home');
  return true;
}
ACT.importReceipt=async()=>{
  const f=await formM('追跡受付を取り込む',[{id:'link',label:'受付状況の反映リンク',type:'url'}]);
  if(!f)return;
  try{
    const url=new URL(f.link.trim());
    if(url.origin!==location.origin||url.pathname!==location.pathname||!/^#jtexpress-waiting=/.test(url.hash))return toast('Felixの受付状況の反映リンクを貼ってね');
    if(await importTrackingSnapshot(url.hash)){show('home');toast('このFelixに保存しました')}
  }catch{toast('リンクを確認してね')}
};
const trackingStore='pandaHomeConnectionV1';
let tracking={token:'',parcels:[],checked:0},trackingError='',trackingBusy=false;
async function trackingList(token){
  const res=await fetch('https://panda-express-api.xxx-939-yxxx.workers.dev/api/parcels',{
    method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)
  });
  if(res.status===401||res.status===403)throw new Error('合言葉を確認して、もう一度接続してください。');
  if(!res.ok)throw new Error('追跡サーバーに接続できません。');
  const data=await res.json();
  if(!Array.isArray(data.parcels))throw new Error('追跡サーバーの応答を確認できません。');
  return data;
}
function trackingRows(data){
  return data.parcels.filter(p=>p&&!p.isTest&&p.number).map(p=>({
    number:normT(p.number),carrier:p.carrierName||'',state:p.stateJa||p.subStatus||'情報待ち',
    note:p.lastContextJa||p.subMessage||'',time:p.lastTime||''
  }));
}
async function readTrackedParcels(token){return trackingRows(await trackingList(token))}
function repaintTracking(){
  const panel=document.querySelector('.home-deliveries');
  if(appState.page==='pkg'&&panel)panel.outerHTML=packageDeliveries();
  if(appState.page==='pkg'&&$('plist'))paintPk();
}
async function refreshTracking(force=false){
  if(!appState.ready||appState.page!=='pkg'||document.hidden||trackingBusy||!tracking.token||(!force&&Date.now()-tracking.checked<60000))return;
  const token=tracking.token;
  trackingBusy=true;
  try{
    const parcels=await readTrackedParcels(token);
    if(tracking.token!==token)return;
    const updated={token,parcels,checked:Date.now()};
    await put(trackingStore,updated);
    if(tracking.token===token){tracking=updated;trackingError=''}
  }catch(e){if(tracking.token===token)trackingError=e.message||'追跡状況を更新できません。'}
  finally{trackingBusy=false;repaintTracking()}
}
ACT.trackingConnect=()=>{
  openM(`<h2>配送状況の自動更新</h2><p>申込み済みの荷物をPanda Expressに表示します。合言葉はこのFelixに保存されます。</p><form id="trackingForm"><label>追跡の合言葉<input type="password" id="trackingToken" autocomplete="current-password" required></label><p id="trackingMessage" role="status"></p><button class="pri wide">接続する</button></form><button class="ghost wide" id="trackingClose">閉じる</button>`);
  $('trackingClose').onclick=closeM;
  $('trackingForm').onsubmit=async e=>{
    e.preventDefault();
    const form=e.currentTarget,button=form.querySelector('button'),message=$('trackingMessage'),token=$('trackingToken').value.trim();
    if(!token||button.disabled)return;
    button.disabled=true;
    try{
      const parcels=await readTrackedParcels(token);
      if(!form.isConnected)return;
      const next={token,parcels,checked:Date.now()};
      await put(trackingStore,next);tracking=next;trackingError='';closeM();repaintTracking();
    }catch(e){message.textContent=e.message||'接続できませんでした。';button.disabled=false}
  };
};
ACT.newPacket=()=>{
  const options=appState.packages.filter(k=>k.track).map(k=>`<option value="${esc(k.track)}">${esc(packetStudios(k).shops.join('・'))}</option>`).join('');
  openM(`<h2>新しい荷物を登録 ♡</h2><form id="newPacketForm">
    <label>中国国内のパケットID<input name="number" list="packetNumbers" placeholder="入力、または登録済みの番号を選択" autocomplete="off" required></label>
    <datalist id="packetNumbers">${options}</datalist>
    <label>配送会社（任意）<input name="carrier" placeholder="例：极兔速递"></label>
    <p role="status" id="newPacketMessage"></p>
    <button class="pri wide" type="submit">保存 ♡</button>
    
    <button class="ghost wide" type="button" id="newPacketClose">閉じる</button></form>`);
  $('newPacketClose').onclick=closeM;
  const form=$('newPacketForm'),message=$('newPacketMessage');
  let saving=false;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(saving)return;
    const number=normT(form.elements.number.value.normalize('NFKC')),carrier=form.elements.carrier.value.trim();
    if(!/^[A-Z0-9]{6,40}$/.test(number)){message.textContent='パケットIDは英数字6〜40文字で入力してね。';return}
    if(appState.packages.filter(k=>normT(k.track)===number).length>1){message.textContent='番号が重複しています。ショップを確認してください';return}const track=event.submitter?.value==='track';
    saving=true;
    try{
      appState.packages=await savePacketChange(packages=>{
        const existing=packages.find(k=>normT(k.track)===number);
        if(existing){if(carrier&&!existing.carrier)existing.carrier=carrier}
        else packages.unshift({id:uid(),track:number,carrier,intl:'',items:[],shots:[],created:today()});
        return packages;
      });
    }catch{message.textContent='保存できませんでした。もう一度試してね。';saving=false;return}
    if(!form.isConnected)return;
    closeM();cloudFilter='';PQ='';show('pkg');
    if(track)await ACT.packetOrder(appState.packages.find(k=>normT(k.track)===number).id);
    else toast('荷物を保存しました ♡');
  };
};
ACT.packetOrder=async id=>{
  const k=pkBy(id),number=normT(k?.track);
  if(!k||!/^[A-Z0-9]{6,40}$/.test(number))return;
  const carrierMap=[[/极兔|極兔|J&T|^JT/i,'jtexpress'],[/圆通|圓通|YTO|^YT/i,'yuantong'],[/中通|ZTO/i,'zhongtong'],[/顺丰|順豊|SF/i,'shunfeng'],[/申通|STO/i,'shentong'],[/韵达|Yunda/i,'yunda'],[/京东|JD/i,'jd'],[/邮政快递包裹|中国郵政/,'youzhengguonei'],[/EMS/i,'ems']];
  const carrier=(carrierMap.find(([re])=>re.test(k.carrier||''))||carrierMap.find(([re])=>re.test(number)))?.[1]||'';
  openM(`<h2>実追跡の申込み</h2><small>スタジオ → 中台倉庫</small><h3>${esc(number)}</h3><label id="orderLogin">追跡の合言葉<input id="orderToken" type="password" autocomplete="current-password"></label><p id="orderStatus" role="status"></p><button id="orderCheck">登録状況と残り枠を確認</button><label id="orderPhoneWrap" hidden>倉庫の電話番号の下4桁<input id="orderPhone" inputmode="numeric" maxlength="4"></label><button class="pri wide" id="orderConfirm" hidden>契約枠を1件使って申し込む</button><button class="ghost wide" id="orderClose">閉じる</button>`);
  const status=$('orderStatus'),login=$('orderLogin'),check=$('orderCheck'),confirm=$('orderConfirm'),phone=$('orderPhone'),phoneWrap=$('orderPhoneWrap'),close=$('orderClose');
  let token=tracking.token;
  login.hidden=!!token;
  close.onclick=closeM;
  async function preview(){
    if(!login.hidden)token=$('orderToken').value.trim();
    if(!token)return $('orderToken').focus();
    check.disabled=true;confirm.hidden=true;phoneWrap.hidden=true;
    status.textContent='登録状況を確認中…';
    try{
      const data=await trackingList(token);
      if(!status.isConnected)return;
      const next={token,parcels:trackingRows(data),checked:Date.now()};
      await put(trackingStore,next);tracking=next;trackingError='';repaintTracking();
      if(!status.isConnected)return;
      login.hidden=true;check.hidden=true;
      const existing=data.parcels.find(p=>normT(p.number)===number);
      if(existing){status.textContent='登録履歴があります（'+(existing.stateJa||existing.subStatus||'登録済み')+'）。追加の枠は使いません。';return}
      const left=data.usage?.left;
      if(!Number.isInteger(left)||left<1){status.textContent='利用できる契約枠を確認できません。';return}
      status.textContent='残り '+left+'件。新しく申し込むと1件使います。';
      phoneWrap.hidden=!['zhongtong','shunfeng'].includes(carrier);
      confirm.hidden=false;
    }catch(e){if(status.isConnected){status.textContent=e.message;login.hidden=false}}
    finally{check.disabled=false}
  }
  check.onclick=preview;
  confirm.onclick=async()=>{
    if(confirm.hidden||confirm.disabled)return;
    const phone4=phoneWrap.hidden?'':phone.value.trim();
    if(!phoneWrap.hidden&&!/^\d{4}$/.test(phone4)){status.textContent='倉庫の電話番号の下4桁を入力してね。';phone.focus();return}
    confirm.disabled=close.disabled=true;status.textContent='申込み中…';
    try{
      const res=await fetch('https://panda-express-api.xxx-939-yxxx.workers.dev/api/parcels',{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},signal:AbortSignal.timeout(25000),body:JSON.stringify({number,carrier,phone4,label:packetStudios(k).shops.join('・'),test:false,confirmNumber:number,confirmUnits:1})});
      const data=await res.json();
      if(!res.ok||(!data.duplicate&&!data.ok))throw Error(data.error||data.message||'受付状態を確認できません。');
      status.textContent=data.duplicate?'登録済みです。追加の枠消費は0件です。':'実追跡を受け付けました。';
      void refreshTracking(true);
    }catch(e){status.textContent=e.message+'　登録状況を再確認してください。';check.hidden=false}
    finally{confirm.hidden=true;confirm.disabled=close.disabled=false;phoneWrap.hidden=true}
  };
  if(token)await preview();
};
ACT.trackingRefresh=()=>refreshTracking(true);
ACT.trackingDisconnect=async()=>{await put(trackingStore,null);tracking={token:'',parcels:[],checked:0};trackingError='';repaintTracking()};


function domesticStep(state){
  let step=null;
  if(/^(情報待ち|受付済み|購読受付済み|追跡受付済み|已订阅)$/.test(state))step=0;
  else if(/^(集荷|集荷済み?|引受|引受済み?|已揽收|揽收|揽件)$/.test(state))step=1;
  else if(/^(輸送中|配送中|配達中|配達に向けて出発|在途|运输中|派件|派送中)$/.test(state))step=2;
  else if(/^(倉庫到着|配達完了|配達済み?|受取済み?|署名済み?|签收|已签收)$/.test(state))step=3;
  return step;
}
function domesticProgress(row){
  const labels=['追跡受付','集荷','輸送中','倉庫到着'];
  const state=String(row.label||'').trim();
  const step=row.stage===4?0:row.stage===0?2:row.stage===1?3:domesticStep(state);
  return `<span class="domestic-route"><small>スタジオ → 中台倉庫</small><span class="domestic-stops">${labels.map((label,n)=>`<span class="stop ${step!==null&&n<=step?'reached':''}" ${n===step?'aria-current="step"':''}><i aria-hidden="true">${n===step?ic('truck'):''}</i>${label}</span>`).join('')}</span></span>`;
}
function packageDeliveries(){
 const boxes=new Map();
 for(const k of appState.packages){const intl=normT(k.intl);if(!intl)continue;if(!boxes.has(intl))boxes.set(intl,[]);boxes.get(intl).push(k)}
 const cards=[...boxes].filter(([intl,packets])=>!packets.some(k=>deliveryStage(k)==='arrived')).map(([intl,packets])=>
 `<button class="delivery-row" data-act="homeBox" data-id="${esc(intl)}"><img src="${pandaClosedBox}" alt=""><span class="delivery-title"><b>${esc(intl)}</b><small>中台 · ${packets.length}パケット</small></span><span class="delivery-state">国際輸送中 ›</span><span class="domestic-route intl-route"><small>中台倉庫 → 日本</small><span class="domestic-stops"><span class="stop reached"><i></i>中台倉庫</span><span class="stop reached" aria-current="step"><i><img src="panda/air.webp" alt=""></i>国際輸送中</span><span class="stop"><i></i>日本で受取</span></span></span></button>`).join('');
 return `<section class="home-deliveries"><h2><img src="${pandaClosedBox}" alt="">国際配送中</h2><div class="delivery-list">${cards||'<p class="mute">国際配送中の箱はありません。</p>'}</div></section>`;
}
let selectedParcelTrack='';
ACT.parcelProducts=track=>{
  selectedParcelTrack=normT(track);
  try{sessionStorage.setItem('felixProductParcel',selectedParcelTrack)}catch{}
  go('parcelProducts');
};
V.parcelProducts=()=>{
  let track=selectedParcelTrack;
  if(!track)try{track=sessionStorage.getItem('felixProductParcel')||''}catch{}
  const products=appState.purchases.filter(p=>track&&(normT(p.track)===track||normT(p.intl)===track));
  if(!products.length)return '<p class="card">この番号に紐づいた購入商品はありません。</p><button data-go="lens">購入商品を見る</button>';
  return `<p class="mute">${esc(track)} · ${products.length}件</p>`+products.map(card).join('');
};
AFTER.parcelProducts=()=>{const details=$('view').querySelectorAll('.lc details');if(details.length===1)details[0].open=true};
let revealLost=false;
ACT.openLost=()=>{revealLost=true;cloudFilter='';PQ='';go('pkg')};
ACT.homeBox=intl=>{cloudFilter='';PQ=intl;go('pkg')};
ACT.cloudFilter=id=>{cloudFilter=cloudFilter===id?'':id;paintPk()};
V.pkg=()=>`<div class="panda-delivery"><img class="panda-header" src="panda/header.webp" alt="Panda Express 中国輸入の配送管理">
<section class="card panda-tools" aria-label="配送状況で絞り込み"><div class="panda-clouds">${deliveryClouds.map(([id,label,icon])=>`<button class="panda-cloud" data-act="cloudFilter" data-id="${id}" aria-pressed="false"><img src="${icon==='box'?pandaStackedBoxes:'panda/'+icon+'.webp'}" alt="" ${icon==='box'?'class="panda-stacked-outline"':''}><span>${label}</span><strong id="cloud-${id}">0件</strong></button>`).join('')}</div><button class="new-packet" data-act="newPacket">＋ 新しい荷物を登録 ♡</button></section><section class="card panda-manifest-card"><form id="pandaBox"><details><summary><span class="manifest-import-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1" fill="#e0e8d3"/><path d="M12 9v7m-3-3 3 3 3-3"/></svg></span><span>配送明細インポート</span><span class="manifest-chevron" aria-hidden="true"></span></summary><label>中台のコピー明細<textarea name="orders" rows="5" placeholder="Order と GoodsName を含む明細をそのまま貼り付け"></textarea></label><label>箱の国際追跡番号（Invoice no）<input name="invoice" autocomplete="off"></label><label>未登録の商品点数<input name="extra" type="number" inputmode="numeric" min="0" step="1" placeholder="開封までは空欄・未登録商品がなければ0点"></label><small>未登録パケットに入っていた商品の合計点数。空欄の間は送料を暫定表示します。</small><label>この箱の海外送料（任意）<input name="amount" type="number" min="0" step="any" placeholder="送料総額"></label><div class="g2"><label>支払通貨<select name="currency"><option value="CNY">元</option><option value="JPY">円</option></select></label><label>箱の総重量（kg）<input name="weight" type="number" min="0" step="any"></label></div><label id="manifestRate">支払いレート（円/元）<input name="rate" type="number" min="0" step="any" value="${esc(effRate())}"></label><button type="submit">照合する</button><div id="pandaReview" aria-live="polite"></div></details></form><button class="wide manifest-scan" data-act="zMatch">${ic('scan')}配送明細スキャン・ドロップ</button><input type="file" accept="image/*" id="zfile" multiple hidden></section>
<div id="zout"></div><section class="card"><input id="pq" type="search" placeholder="追跡番号・パケットID・商品名で検索" value="${esc(PQ)}"><small id="pcount"></small></section><div id="warehouseWeights" aria-live="polite"></div><div id="plist"></div>${packageDeliveries()}</div>`;
function excludedFromBox(record){
  return record?.state==='返金済み'||record?.state==='返金待ち'||record?.state==='キャンセル';
}
function boxExcludedPieces(intl){
  const box=normT(intl);
  if(!box)return 0;
  const packages=appState.packages, counted=new Set();
  let pieces=0;
  for(const record of appState.purchases){
    if(!excludedFromBox(record)||counted.has(record.id))continue;
    const recordBox=normT(record.intl),track=normT(record.track);
    if(recordBox){
      if(recordBox!==box)continue;
    }else{
      const linked=packages.filter(packet=>packet.items.some(item=>item.lensId===record.id));
      const candidates=linked.length?linked:packages.filter(packet=>track&&normT(packet.track)===track&&parcelFits(packet,record,appState.purchases));
      if(!candidates.length||(!linked.length&&candidates.length!==1))continue;
      if(candidates.some(packet=>normT(packet.intl)!==box||(track&&normT(packet.track)!==track)))continue;
    }
    counted.add(record.id);
    pieces+=purchaseQuantity(record.qty);
  }
  return pieces;
}
function boxItems(packet){
  const track=normT(packet.track);
  const records=track?appState.purchases.filter(r=>normT(r.track)===track&&parcelFits(packet,r,appState.purchases)):[];
  const directIds=new Set(packet.items.map(item=>item.lensId).filter(Boolean));
  return packet.items.filter(item=>{
    if(item.lensId){
      const record=byId(item.lensId);
      return !!record&&!excludedFromBox(record);
    }
    const matches=records.filter(record=>appState.matchesPurchase(item,record));
    if(matches.length!==1||!excludedFromBox(matches[0])||directIds.has(matches[0].id))return true;
    return packet.items.filter(row=>appState.matchesPurchase(row,matches[0])).length!==1;
  });
}
function packetProduct(packet,item){
  if(item.lensId)return byId(item.lensId);
  const track=normT(packet.track);
  if(!track)return null;
  const matches=appState.purchases.filter(r=>normT(r.track)===track&&parcelFits(packet,r,appState.purchases)&&!excludedFromBox(r)&&appState.matchesPurchase(item,r));
  return matches.length===1?matches[0]:null;
}
function packetGallery(packet){
  return packet.items.map(item=>{
    const product=packetProduct(packet,item);
    const shop=product?.shop||item.shop||'スタジオ名未登録';
    const photo=item.img||product?.photo;
    const quantity=packetQuantity(packet,item,product);
    const isXianyu=/[闲閑閒][鱼魚]|xianyu/i.test(shop.normalize('NFKC').replace(/\s+/g,''));
    const badge=photo&&quantity>1&&!isXianyu?`<span class="packet-photo-qty">×${quantity}</span>`:'';
    return `<figure><div class="packet-photo">${photo?`<img class="zoom" loading="lazy" src="${esc(photo)}" alt="${esc(item.jp||item.name||shop)}">`:`<div class="thumb">${ic('bag')}</div>`}${badge}</div><figcaption>${esc(shop)}</figcaption></figure>`;
  }).join('');
}
function pkCard(k,extra=''){const id=esc(k.id),sh=(k.shots||[]).length;return `<article class="card pkc"><div class="row" style="align-items:flex-start"><div style="flex:1;cursor:pointer" data-act="pkOpen" data-id="${id}"><small>パケットID</small><h3 style="font-size:20px;letter-spacing:.02em;overflow-wrap:anywhere">${esc(k.track||'番号なし')}</h3>${k.intl?`<small>追跡番号 <b>${esc(k.intl)}</b></small><br>`:''}<small>${[k.carrier,k.status,k.shipped&&('発送 '+k.shipped),k.kg&&(k.kg+'kg')].filter(Boolean).map(esc).join(' · ')}</small>${extra}</div><button class="ghost" style="flex:none;min-height:38px" data-act="pkCopy" data-id="${id}">コピー</button></div><button class="wide pkopen" data-act="pkOpen" data-id="${id}">中身 ${packetPieces(k)}点${sh?' · スクショ '+sh+'枚':''}　見る ▶</button><div class="pgrid">${packetGallery(k)}</div><div class="acts"><button data-act="pkMore" data-id="${id}">＋ 画像を追加</button><button data-act="pkEdit" data-id="${id}">編集</button><button class="ghost" data-act="pkDel" data-id="${id}">削除</button></div></article>`}
function packetStudios(k){
  const track=normT(k.track);
  const linked=appState.purchases.filter(r=>!excludedFromBox(r)&&((track&&normT(r.track)===track&&parcelFits(k,r,appState.purchases))||k.items.some(it=>it.lensId&&it.lensId===r.id)));
  const shops=[...new Set([...linked.map(r=>r.shop),...k.items.map(it=>it.shop)].map(s=>String(s||'').trim()).filter(Boolean))];
  return {track,linked,shops};
}
function packetSummary(k){
  const {track,linked,shops}=k.previewId
    ?{track:k.track,linked:k.items.map(it=>byId(it.lensId)).filter(Boolean),shops:[...new Set(k.items.map(it=>it.shop).filter(Boolean))]}
    :packetStudios(k);
  const count=packetPieces(k);
  let cover='';
  for(const item of k.items){
    cover=item.img||linked.find(r=>item.lensId&&r.id===item.lensId)?.photo;
    if(cover)break;
  }
  const action=k.previewId?'showOrder':k.id?'pkOpen':linked.length?'parcelProducts':'';
  const tag=action?'button':'article';
  const orders=new Set(linked.map(r=>r.orderId).filter(Boolean)).size;
  const state=[orders>1?'同梱 '+orders+'注文':'',k.kg?k.kg+' kg':''].filter(Boolean).join(' · ');
  return `<${tag} class="card packet-summary" ${action?`data-act="${action}" data-id="${esc(k.previewId||k.id||track)}"`:''}>
    <span class="packet-cover">${cover?`<img loading="lazy" alt="" src="${esc(cover)}">`:ic('bag')}</span>
    <span class="packet-info"><b>${esc(k.track||'番号なし')}</b><small>${esc([shops.join('・'),state].filter(Boolean).join(' · ')||'スタジオ未登録')}</small></span>
    <strong class="packet-count">${(k.id||k.previewId)?'計'+count+'点':'実追跡'}</strong>
  </${tag}>`;
}
function packetPrice(k){
 let cents=0,missing=0,known=0;
 for(const item of k.items){
  const product=packetProduct(k,item);
  const raw=product?.price!=null&&String(product.price).trim()!==''?product.price:item.price;
  const n=Number(raw);
  if(raw==null||String(raw).trim()===''||!Number.isFinite(n)||n<0){missing++;continue}
  cents+=Math.round(n*100)*(product&&p1AmountIsTotal(product)?1:packetQuantity(k,item,product));known++;
 }
 return {cents,missing,known};
}
function packetPriceLabel(k){
 const p=packetPrice(k);
 if(!p.known)return '金額未登録';
 return (p.cents/100).toLocaleString('ja-JP',{minimumFractionDigits:2,maximumFractionDigits:2})+' 元'+(p.missing?' + 未登録':'');
}
function pkMini(k){const {shops}=packetStudios(k);const id=esc(k.id),sh=(k.shots||[]).length;return `<div class="pkmini"><div class="row" style="align-items:center;gap:8px"><div style="flex:1;cursor:pointer;min-width:0" data-act="pkOpen" data-id="${id}"><small>パケットID</small><b style="display:block;overflow-wrap:anywhere">${esc(k.track||'番号なし')}</b><span class="packet-studio" title="${esc(shops.join('・')||'スタジオ名未登録')}">${esc(shops.join('・')||'スタジオ名未登録')}</span></div><button class="ghost" style="flex:none;min-height:34px;padding:4px 10px" data-act="pkOpen" data-id="${id}">見る ▶</button></div><div class="packet-mini-meta"><small>中身 ${packetPieces(k)}点</small><span class="packet-mini-price">${esc(packetPriceLabel(k))}</span></div>${sh||k.kg?`<small class="packet-mini-extra">${[sh?'スクショ '+sh+'枚':'',k.kg?esc(k.kg)+'kg':''].filter(Boolean).join(' · ')}</small>`:''}<div class="acts" style="margin-top:6px"><button data-act="pkMore" data-id="${id}">＋ 画像</button><button data-act="pkEdit" data-id="${id}">編集</button><button class="ghost" data-act="pkDel" data-id="${id}">削除</button></div></div>`}
let openBoxNumber='';
ACT.openBox=number=>{
  openBoxNumber=normT(number);
  try{sessionStorage.setItem('felixOpenBox',openBoxNumber)}catch{}
  go('unbox');
};
function purchaseQuantity(qty){
  return Math.max(1,parseInt(String(qty??'').normalize('NFKC'),10)||1);
}
function packetQuantity(packet,item,product=packetProduct(packet,item)){
  return purchaseQuantity(product?.qty??item.qty);
}
function packetPieces(packet,items=packet.items){
  return items.reduce((sum,item)=>sum+packetQuantity(packet,item),0);
}
function openingCount(packet,item,product){
  const expected=packetQuantity(packet,item,product);
  const received=Math.min(expected,Math.max(0,parseInt(item.receivedQty,10)||0));
  return {expected,received,held:received<expected&&item.openingHold===true};
}
function openingRow(packet,item,index,other){
  const product=packetProduct(packet,item);
  const {expected,received,held}=openingCount(packet,item,product);
  const photo=item.img||product?.photo||product?.source;
  const name=esc(item.jp||item.name||'商品');
  const shop=esc(product?.shop||item.shop||'スタジオ名未登録');
  const thumb=photo?`<img class="thumb zoom" src="${esc(photo)}" alt="${name}">`:`<span class="thumb">${ic('bag')}</span>`;
  const title=`<div class="opening-title"><h3>${name}</h3><small>${shop}</small>${other?`<small>予定の箱：${esc(packet.intl)}</small>`:''}</div>`;
  const button=(action,label,disabled=false)=>`<button class="ghost" data-act="openingChange" data-id="${esc(packet.id)}" data-index="${index}" data-change="${action}" aria-label="${name} ${action==='plus'?'1点増やす':action==='minus'?'1点減らす':label}" ${disabled?'disabled':''}>${label}</button>`;
  const qty=received+'/'+expected;
  if(received===expected)return `<details class="card opening-item opening-done" name="openingCorrection">
    <summary>${thumb}${title}<strong>✓ ${qty}</strong></summary>
    <div class="opening-correct">受取数を1点減らして確認中へ戻す ${button('minus','−')}</div></details>`;
  return `<article class="card opening-item opening-active">${thumb}<div>${title}${button('hold',held?'保留を解除':'保留')}${held?`<small>残り${expected-received}点を保留中</small>`:''}</div>
    <div class="opening-counter">${button('minus','−',received===0)}<strong>${qty}</strong>${button('plus','＋')}</div></article>`;
}
function openingFreight(number){
  if(!appState.packages.some(k=>normT(k.intl)===number))return '';
  const extra=appState.studio.boxExtras?.[number];
  const box=appState.studio.shipments.find(sh=>normT(sh.name)===number),count=allocatedPieces(box);
  return `<details class="card opening-fee"><summary>海外送料</summary><p>${box&&count?esc(pieceFreightText(box,count)):(extra==null?'点数未確認・暫定':'未登録の商品 '+extra+'点')}</p><label>未登録の商品点数<input id="openedExtra" type="number" min="0" step="1" inputmode="numeric" value="${extra??''}" placeholder="未確認なら空欄"></label><button class="wide" data-act="confirmExtra">点数を保存</button></details>`;
}
ACT.confirmExtra=async(_,button)=>{
  const input=$('openedExtra'),extra=input.value===''?null:Number(input.value);
  if(!input.checkValidity()||(extra!==null&&(!Number.isSafeInteger(extra)||extra<0)))return toast('0以上の整数を入力してね');
  button.disabled=true;
  try{const next=await storePandaBox(null,openBoxNumber,null,extra);appState.studio=next.studio;appState.packages=next.packages;appState.purchases=next.records;if(appState.page==='unbox')show('unbox');toast(extra===null?'暫定に戻しました':'点数を確定しました')}
  catch{toast('保存できませんでした。もう一度試してね')}finally{button.disabled=false}
};
V.unbox=()=>{
  if(!openBoxNumber)try{openBoxNumber=sessionStorage.getItem('felixOpenBox')||''}catch{}
  if(!appState.packages.some(k=>normT(k.intl)===openBoxNumber&&deliveryStage(k)==='arrived'))return '<button class="ghost" data-go="pkg">‹ 箱の一覧</button><p class="card">到着済みの箱から開封チェックを開いてね。</p>';
  const list=openingList(false);
  return `<div class="opening-number"><button class="ghost" data-go="pkg">‹ 箱の一覧</button><small>追跡番号　${esc(openBoxNumber)}</small></div>
    <div class="opening-switch">
      <div class="opening-meter"><b id="openingProgress" aria-live="polite">${list.progress}</b><progress aria-label="受取の進捗" id="openingBar" max="${list.expected||1}" value="${list.received}"></progress></div>
      <div id="openingTabs" role="group" aria-label="受取状況">
        <button data-act="toggleReceived" data-id="active" aria-controls="openingRows" aria-pressed="true">確認中 <span>${list.active}点</span></button>
        <button data-act="toggleReceived" data-id="done" aria-controls="openingRows" aria-pressed="false">受け取り済み <span>${list.complete}点</span></button>
      </div>
    </div>
    <div id="openingFees">${openingFreight(openBoxNumber)}</div><div id="openingRows">${list.rows}</div>`;
};
function openingList(done){
  const own=[],pending=[];
  let expected=0,received=0,complete=0;
  for(const packet of appState.packages){
    if(!packet.intl)continue;
    const other=normT(packet.intl)!==openBoxNumber;
    boxItems(packet).forEach(item=>{
      const index=packet.items.indexOf(item);
      const count=openingCount(packet,item);
      if(other&&(done||!count.held))return;
      if(!other){
        expected+=count.expected;received+=count.received;
        if(count.received===count.expected)complete+=count.expected;
      }
      if(!other&&done!==(count.received===count.expected))return;
      (other?pending:own).push(openingRow(packet,item,index,other));
    });
  }
  const empty=done?'受け取り済みの商品はまだありません。':expected?'この箱の商品はすべて受け取り済みです ♡':'この箱には商品が登録されていません。';
  return {
    progress:`受取 ${received} / ${expected}点`,
    expected,received,complete,active:expected-complete,
    rows:`${own.join('')||'<p class="card">'+empty+'</p>'}${pending.length?`<h2 class="sech">ほかの箱から保留中</h2><p class="mute">この箱で見つかったら「＋」で記録できます。</p>${pending.join('')}`:''}`
  };
}
function refreshOpening(done){
  const tabs=$('openingTabs');
  if(!tabs)return;
  const list=openingList(done);
  $('openingProgress').textContent=list.progress;
  $('openingBar').max=list.expected||1;
  $('openingBar').value=list.received;
  for(const button of tabs.querySelectorAll('button')){
    const completed=button.dataset.id==='done';
    button.setAttribute('aria-pressed',String(completed===done));
    button.querySelector('span').textContent=(completed?list.complete:list.active)+'点';
  }
  $('openingFees').hidden=done;
  $('openingRows').innerHTML=list.rows;
}
// Each rendered box owns two temporary reading positions.
const openingPositions=new WeakMap();
function openingScroller(){
  const main=document.querySelector('main');
  return /auto|scroll/.test(getComputedStyle(main).overflowY)?main:document.scrollingElement;
}
function openingPosition(scroller,button){
  const top=Math.max(0,scroller.scrollTop);
  const edge=button.parentElement.getBoundingClientRect().bottom;
  for(const row of $('openingRows').querySelectorAll('.opening-item')){
    const rect=row.getBoundingClientRect();
    if(rect.bottom<=edge)continue;
    if(rect.top>edge+16||!top)break;
    const {id,index}=row.querySelector('[data-act="openingChange"]').dataset;
    return {top,id,index,y:rect.top};
  }
  return {top};
}
ACT.toggleReceived=id=>{
  const button=$('openingTabs'),done=$('openingFees').hidden;
  if(done===(id==='done'))return;
  const scroller=openingScroller();
  const positions=openingPositions.get(button)||{};
  positions[done]=openingPosition(scroller,button);
  openingPositions.set(button,positions);
  refreshOpening(!done);
  const saved=positions[!done];
  let top=saved?.top||0;
  // Follow the same product if a correction inserted a row above it.
  if(saved?.id){
    const match=[...$('openingRows').querySelectorAll('[data-change="minus"]')]
      .find(b=>b.dataset.id===saved.id&&b.dataset.index===saved.index);
    if(match)top=scroller.scrollTop+match.closest('.opening-item').getBoundingClientRect().top-saved.y;
  }
  scroller.scrollTo({top,behavior:'instant'});
};
function applyOpeningChange(packages,packetId,index,identity,action){
  const packet=packages.find(k=>k.id===packetId),item=packet?.items[index];
  if(!item||openingIdentity(item)!==identity)throw Error('item changed');
  const {received,expected,held}=openingCount(packet,item);
  if(action==='hold')item.openingHold=!held&&received<expected;
  else item.receivedQty=Math.max(0,Math.min(expected,received+(action==='plus'?1:-1)));
  if(item.receivedQty>=expected)item.openingHold=false;
  return packages;
}
function openingIdentity(item){return JSON.stringify([item.lensId,item.name,item.jp,item.spec,item.price])}
async function savePacketChange(change){
  if(!appState.database){
    const packages=change(JSON.parse(localStorage.getItem('felix:pkgs')||JSON.stringify(appState.packages)));
    localStorage.setItem('felix:pkgs',JSON.stringify(packages));
    return Promise.resolve(packages);
  }
  await waitForSharedWrites();
  return new Promise((resolve,reject)=>{
    const tx=appState.database.transaction('kv','readwrite'),store=tx.objectStore('kv'),request=store.get('pkgs');
    let packages;
    request.onsuccess=()=>{
      try{packages=change(request.result||structuredClone(appState.packages));store.put(storedShared(packages),'pkgs')}catch{tx.abort()}
    };
    tx.oncomplete=()=>get('pkgs').then(resolve,reject);
    tx.onerror=tx.onabort=()=>reject(tx.error);
  });
}
let openingWrites=Promise.resolve();
ACT.openingChange=(id,button)=>{
  const index=Number(button.dataset.index),action=button.dataset.change;
  const item=appState.packages.find(k=>k.id===id)?.items[index];
  if(!item)return;
  const identity=openingIdentity(item);
  openingWrites=openingWrites.then(async()=>{
    appState.packages=await savePacketChange(packages=>applyOpeningChange(packages,id,index,identity,action));
    if(appState.page==='unbox')refreshOpening($('openingFees')?.hidden===true);
  }).catch(()=>toast('開封記録を保存できませんでした。箱を確認してね'));
};
function boxStatusBar(intl,stage){
  return `<div class="box-status" role="group" aria-label="箱の配送状況">${[['international','国際輸送中'],['arrived','到着済み']].map(([value,label])=>
    `<button type="button" data-act="boxStage" data-id="${esc(intl)}" data-stage="${value}" aria-pressed="${value===stage}" ${value===stage?'disabled':''}>${label}</button>`).join('')}</div>`;
}
ACT.boxStage=async(intl,button)=>{
  const status={international:'国際輸送中',arrived:'到着済み'}[button.dataset.stage];
  if(!status)return;
  button.disabled=true;
  try{
    appState.packages=await savePacketChange(packages=>packages.map(k=>normT(k.intl)===normT(intl)?{...k,status}:k));
    repaintTracking();
    toast('箱を「'+status+'」に変更しました');
  }catch{button.disabled=false;toast('箱の状態を保存できませんでした')}
};
function checkedProducts(){
  const blocked=new Set(),products=new Map(),index=new Map(appState.purchases.map(p=>[p.id,p]));
  for(const packet of appState.packages){
    const box=normT(packet.intl||'');
    if(!box)continue;
    if(deliveryStage(packet)!=='arrived')blocked.add(box);
    const linked=packet.items.every(item=>item.lensId);
    for(const item of linked?packet.items:boxItems(packet)){
      const product=item.lensId?index.get(item.lensId):packetProduct(packet,item);
      if(item.lensId&&!product){blocked.add(box);continue}
      if(product&&excludedFromBox(product))continue;
      const count=openingCount(packet,item,product);
      if(count.held||count.received!==count.expected)blocked.add(box);
      if(product)products.set(product.id,products.has(product.id)?null:box);
    }
  }
  return new Set([...products].filter(([,box])=>box&&!blocked.has(box)).map(([id])=>id));
}
function boxOpeningSummary(intl){
  let expected=0,received=0,pending=0;
  const box=normT(intl);
  for(const packet of appState.packages){
    if(normT(packet.intl)!==box)continue;
    for(const item of boxItems(packet)){
      const count=openingCount(packet,item);
      expected+=count.expected;
      received+=count.received;
      if(count.held)pending+=count.expected-count.received;
    }
  }
  return `<div class="opening-summary"><strong>開封済み ${received}点／${expected}点</strong><span class="${pending?'has-hold':''}">保留 ${pending}点</span></div>`;
}
let renamingBox=false;
ACT.renameBox=async(intl,button)=>{
  if(renamingBox)return;
  renamingBox=true;
  try{
    const old=normT(intl),f=await formM('箱の追跡番号を変更',[{id:'number',label:'新しい国際追跡番号',value:''}]);
    if(!f)return;
    const next=normT(String(f.number||'').normalize('NFKC'));
    renameBoxData(old,next,appState.packages,appState.purchases,appState.studio);
    if(!await ask(old+' → '+next+'\\n箱内の全パケット・送料・開封記録を引き継ぎます。','変更する'))return;
    await openingWrites;
    const saved=await storePandaBox(null,old,null,undefined,next);
    appState.packages=saved.packages;appState.purchases=saved.records;appState.studio=saved.studio;
    if(openBoxNumber===old){openBoxNumber=next;try{sessionStorage.setItem('felixOpenBox',next)}catch{}}
    if(normT(PQ)===old){PQ=next;if($('pq'))$('pq').value=next}
    ZM=null;if($('zout'))$('zout').innerHTML='';
    if(appState.page==='unbox')show('unbox');else if($('plist'))paintPk();
    toast('箱の追跡番号を変更しました ♡');
  }catch(error){toast(error?.message||'保存できませんでした')}
  finally{renamingBox=false}
};
function boxNumberHistory(intl){
  const history=appState.studio.boxNumberHistory?.[normT(intl)];
  return Array.isArray(history)&&history.length?'<details class="pkd"><summary>追跡番号の変更履歴（'+history.length+'件）</summary>'+history.map(h=>'<p class="mute">'+esc(h.from)+' → '+esc(h.to)+' · '+esc(String(h.date||'').slice(0,10))+'</p>').join('')+'</details>':'';
}
function boxCardWeight(matches,packetKg){
  const weights=new Set(matches.map(x=>typeof x.weight==='string'||typeof x.weight==='number'?Number(x.weight):NaN)
    .filter(kg=>Number.isFinite(kg)&&kg>0));
  if(weights.size>1)return '確定重量 要確認';
  const kg=weights.size?[...weights][0]:packetKg;
  const label=weights.size?'確定重量':'暫定重量';
  return label+' '+kg.toLocaleString('ja-JP',{minimumFractionDigits:2,maximumFractionDigits:3})+' kg';
}
function boxFreightSummary(intl,matches){
  const sh=matches[0],count=matches.length===1?allocatedPieces(sh):0;
  return '<div class="box-freight-summary"><small>'+esc(matches.length>1?'送料が重複しています':sh?'送料登録済み · '+(sh.cur==='CNY'?sh.orig+'元（'+yen(sh.cost)+'）':yen(sh.cost)):'送料未登録')+'</small>'+(count?'<p class="mute">'+esc(pieceFreightText(sh,count))+'</p>':'')+'<button class="ghost wide" data-act="boxFreight" data-id="'+esc(intl)+'">'+(matches.length>1?'送料の重複を整理':sh?'送料を編集':'送料を登録')+'</button></div>';
}
function grpCard(intl,ks,stage,packetKg){
  const matches=appState.studio.shipments.filter(x=>normT(x.name)===normT(intl));
  const excluded=boxExcludedPieces(intl),pieces=ks.reduce((sum,k)=>sum+packetPieces(k),0),car=[...new Set(ks.map(k=>k.carrier).filter(Boolean))].join('・');return `<article class="card pkc grp"><div class="row" style="align-items:flex-start"><div style="flex:1;min-width:0"><small>追跡番号（中台）</small><h3 style="font-size:21px;letter-spacing:.02em;overflow-wrap:anywhere;margin:2px 0">${esc(intl)}</h3>${ks[0].autoEMS?.length?`<small>全追跡番号　${esc(ks[0].autoEMS.join(" ／ "))}<br>課金重量　${esc(ks[0].chargeKg)} kg</small><br>`:""}<small>${[car,boxCardWeight(matches,packetKg),`パケット ${ks.length}個`,`中身 ${pieces}点`,excluded?`返金済み・返金待ち ${excluded}点は除外`:''].filter(Boolean).map(esc).join(' · ')}</small></div><button class="ghost" style="flex:none;min-height:38px" data-act="cpText" data-id="${esc(intl)}">コピー</button></div><button class="ghost wide" data-act="renameBox" data-id="${esc(intl)}">追跡番号を変更</button>${boxNumberHistory(intl)}${boxStatusBar(intl,stage)}${boxFreightSummary(intl,matches)}${stage==='arrived'?`${boxOpeningSummary(intl)}<button class="wide" data-act="openBox" data-id="${esc(intl)}">開封チェック</button>`:''}<details class="pkd box-gallery" data-gallery-id="${esc(normT(intl))}"><summary>商品画像（${pieces}点）を見る</summary><div class="pgrid"></div></details><details class="pkd"${PQ?' open':''}><summary>パケットID（${ks.length}個）を見る</summary>${ks.map(pkMini).join('')}</details></article>`}
// Share the evidence gate between confirmed parcels and unlinked warehouse candidates.
const warehouseKey=t=>normT(String(t??'').normalize('NFKC'));
function warehouseEvidence(){
 // Build once per list; history can grow over time, so avoid an O(history²) orphan scan.
 const shipped=new Set((appState.warehouseExports||[]).flatMap(b=>(b.refs||[]).map(warehouseKey)));
 const evidence=new Map();
 for(const w of appState.warehouseScans||[]){
  const no=warehouseKey(w.no),kg=w.kg;
  if(!no)continue;
  // Preserve ambiguity: even a valid second row cannot overwrite an invalid or duplicate first one.
  if(evidence.has(no)||shipped.has(no)||![1,2].includes(w.state)||w.statusCarried||
   !(typeof kg==='number'||typeof kg==='string'&&/^\d+(?:\.\d+)?$/.test(kg.trim()))||
   !Number.isFinite(Number(kg))||Number(kg)<=0){evidence.set(no,null);continue}
  evidence.set(no,w);
 }
 return evidence;
}
function warehouseIntakeRecord(track,evidence=warehouseEvidence()){
 return evidence.get(warehouseKey(track))||null;
}
function historicalIntake(track){
 const latest=appState.latestWarehouse;
 // A partial list is not proof of departure. Never drop a valid earlier scan solely
 // because it is absent from the latest page; label it as history instead.
 return !Array.isArray(latest)||!latest.some(n=>warehouseKey(n)===warehouseKey(track));
}
// A domestic number or a manually typed status is not proof of warehouse intake.
function intakeRecord(k,evidence){
 const no=warehouseKey(k.track);
 if(!no||normT(k.intl)||(k.autoTrack&&warehouseKey(k.autoTrack)!==no)||
  /^(到着済み|日本配達完了|日本で受取済み)$/.test(String(k.status||'').trim()))return null;
 const scan=warehouseIntakeRecord(no,evidence);
 if(!scan||appState.packages.filter(x=>warehouseKey(x.track)===no).length!==1)return null;
 // Do not move a previously shipped/arrived parcel back to the warehouse based on an older intake row.
 if(appState.purchases.some(r=>warehouseKey(r.track)===no&&(normT(r.intl)||r.state==='到着済み')))return null;
 return k.items.some(i=>i.lensId&&appState.purchases.some(r=>r.id===i.lensId&&
  warehouseKey(r.track)===no&&!r.intl&&!excludedFromBox(r)&&r.state!=='到着済み')) ? scan : null;
}
function confirmedInbound(k){return !!intakeRecord(k)}
function hasPacket(r){
 return !!r.track&&appState.packages.some(k=>normT(k.track)===normT(r.track)&&k.items.some(i=>i.lensId===r.id));
}
function packetCloudStage(k){
 return normT(k.intl)?deliveryStage(k):k.intakeConfirmed?'warehouse':'pending';
}
function cloudPackets(){
 const evidence=warehouseEvidence();
 return appState.packages.map(k=>{
  const scan=intakeRecord(k,evidence);
  return {...k,items:boxItems(k),intakeConfirmed:!!scan,kg:scan?scan.kg:k.kg};
 });
}
const isPriority=k=>!!k.priorityTrack&&k.priorityTrack===normT(k.track);
const priorityStar='<svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23"><path d="M12 2 15.2 8.5 22.4 9.5 17.2 14.6 18.4 21.8 12 18.4 5.6 21.8 6.8 14.6 1.6 9.5 8.8 8.5Z" stroke="currentColor" stroke-linejoin="round" stroke-width="1.6"/></svg>';
function warehouseRow(k){
 return `<div class="warehouse-row">${packetSummary(k)}<button type="button" class="priority-star" data-act="pkPriority" data-id="${esc(k.id)}" aria-label="${esc(k.track)} を優先発送" aria-pressed="${isPriority(k)}">${priorityStar}</button></div>`;
}
function paintWeights(rows){
 let total=0,selected=0,count=0;
 for(const k of rows){
  const mg=Math.round(Number(k.kg)*1e6);
  total+=mg;
  if(isPriority(k)){selected+=mg;count++}
 }
 const kg=mg=>(mg/1e6).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:6,useGrouping:false});
 $('warehouseWeights').innerHTML=`<div>倉庫内の総重量<b>${kg(total)} kg</b></div><div class="${selected>15000000?'over':''}">★ 優先発送 ${count}個<b>${kg(selected)} kg</b></div>`;
}
ACT.pkPriority=async id=>{
 const k=pkBy(id);
 if(!k||!confirmedInbound(k))return;
 const prev=k.priorityTrack;
 if(isPriority(k))delete k.priorityTrack;
 else k.priorityTrack=normT(k.track);
 const next=k.priorityTrack;
 function repaint(){
  if(appState.page!=='pkg'||!$('plist'))return;
  const open=[...$('plist').querySelectorAll('.warehouse-panel[open]')].map(d=>d.dataset.stage);
  paintPk();
  for(const d of $('plist').querySelectorAll('.warehouse-panel'))d.open=open.includes(d.dataset.stage);
 }
 repaint();
 if(!await savePK()&&k.priorityTrack===next){
  if(prev===undefined)delete k.priorityTrack;
  else k.priorityTrack=prev;
  repaint();
 }
};
// The normal button remains a tap target. A swipe only exposes the confirmation action.
function bindLostSwipe(root){
 let opened=null;
 function reveal(row,show){
  if(show&&opened&&opened!==row)reveal(opened,false);
  row.classList.toggle('revealed',show);
  const action=row.querySelector('[data-act=hideLost]');
  action.hidden=!show;
  const front=row.querySelector('[data-act=lostPacket]');
  front.style.transform='';
  if(show)opened=row;
  else if(opened===row)opened=null;
 }
 root.onpointerdown=e=>{if(opened&&!opened.contains(e.target))reveal(opened,false)};
 for(const row of root.querySelectorAll('.lostSwipe')){
  const front=row.querySelector('[data-act=lostPacket]');
  let drag=null,swiped=false;
  front.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   swiped=false;drag={id:e.pointerId,x:e.clientX,y:e.clientY,open:opened===row};
   front.setPointerCapture(e.pointerId);
  };
  front.onpointermove=e=>{
   if(!drag||e.pointerId!==drag.id)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   if(!swiped){
    if(Math.max(Math.abs(dx),Math.abs(dy))<9)return;
    if(Math.abs(dx)<=Math.abs(dy)){drag=null;return}
    swiped=true;front.style.transition='none';
   }
   front.style.transform='translateX('+Math.max(-80,Math.min(0,dx-(drag.open?80:0)))+'px)';
  };
  function finish(e){
   if(!drag||e.pointerId!==drag.id)return;
   const dx=e.clientX-drag.x;
   front.style.transition='';
   if(swiped)reveal(row,e.type==='pointerup'?(drag.open?dx<30:dx<=-30):drag.open);
   drag=null;
  }
  front.onpointerup=front.onpointercancel=front.onlostpointercapture=finish;
  front.onclick=e=>{
   if(swiped||opened===row){
    e.stopPropagation();e.preventDefault();
    if(!swiped)reveal(row,false);
    swiped=false;
   }
  };
  row.onkeydown=e=>{if(e.key==='Escape')reveal(row,false)};
 }
}
async function updateLost(no,restore){
 if(!$('m').hidden)closeM();
 if(!await appState.changeLost(no,restore)||appState.page!=='pkg')return;
 const expanded=new Set([...$('plist').querySelectorAll('.warehouse-panel[open]')].map(el=>el.dataset.stage));
 paintPk();
 for(const el of $('plist').querySelectorAll('.warehouse-panel'))if(expanded.has(el.dataset.stage)||el.dataset.stage==='lost')el.open=true;
}
ACT.hideLost=no=>updateLost(no,false);
ACT.restoreLost=no=>updateLost(no,true);
function paintPk(){
const overview=appState.packetOverview;
const stages=new Map(),boxKg=new Map(),packets=cloudPackets().concat(overview?.waiting||[]);
const previous=$('plist');const expanded=new Set([...previous.querySelectorAll('.box-gallery[open]')].map(d=>d.dataset.galleryId));
for(const k of packets){
  const intl=normT(k.intl||'');
  // Sum before search narrows the visible packets.
  if(intl)boxKg.set(intl,(boxKg.get(intl)||0)+(parseFloat(k.kg)||0));
  if(intl && stages.get(intl)!=='arrived')stages.set(intl,deliveryStage(k));
}
const stage=k=>stages.get(normT(k.intl||''))||packetCloudStage(k);
for(const [id] of deliveryClouds){
  const count=id==='warehouse'?packets.filter(k=>stage(k)==='warehouse').length:[...stages.values()].filter(s=>s===id).length;
  const el=$('cloud-'+id);el.textContent=count+'件';el.parentElement.setAttribute('aria-pressed',String(cloudFilter===id));
}
paintWeights(packets.filter(k=>stage(k)==='warehouse'));
const q=PQ.toLowerCase().replace(/\s/g,''),list=packets.filter(k=>(!cloudFilter||stage(k)===cloudFilter)&&(!q||[k.track,k.intl,...(k.autoEMS||[]),k.carrier,...k.items.flatMap(i=>[i.shop,i.name,i.jp])].join(' ').toLowerCase().replace(/\s/g,'').includes(q)));const G=new Map(),none=[],pending=[];for(const k of list){const t=String(k.intl||'').trim();if(t){const g=normT(t);if(!G.has(g))G.set(g,{intl:t,ks:[]});G.get(g).ks.push(k)}else if(stage(k)==='warehouse')none.push(k);else pending.push(k)}$('pcount').textContent=`追跡番号 ${G.size}件 · パケット ${list.length} / ${packets.length}個`;let h=[...G.values()].map(g=>grpCard(g.intl,g.ks,stages.get(normT(g.intl)),boxKg.get(normT(g.intl))||0)).join('');none.sort((a,b)=>Number(isPriority(b))-Number(isPriority(a)));
if(none.length&&cloudFilter==='warehouse')h+=`<h2 class="sech">倉庫内の荷物 · ${none.length}個</h2>`+none.map(warehouseRow).join('');
else h+=packetPanel('warehouse','倉庫内の荷物','入庫済み・箱分け前',none);

h+=packetPanel('pending','入庫待ち','中台の入庫確認前',pending);
if(!cloudFilter){
 const evidence=warehouseEvidence();
 const {active,removed}=overview?.lost||{active:[],removed:[]};
 const lost=active.filter(no=>!q||warehouseKey(no).includes(warehouseKey(q)))
  .map(no=>({no,kg:Number(warehouseIntakeRecord(no,evidence)?.kg),historical:historicalIntake(no)}));
 h+=packetPanel('lost','倉庫内の迷子ちゃん','商品と結びついていないパケットID',lost);
 const archive=removed.filter(no=>!q||warehouseKey(no).includes(warehouseKey(q)));
 if(archive.length)h+='<details class="lostArchive" '+(q?'open':'')+'><summary>迷子ちゃんの削除済み一覧（'+archive.length+'件）</summary>'+
  archive.map(no=>'<div class="lostRestore"><span>'+esc(no)+'</span><button class="ghost" data-act="restoreLost" data-id="'+esc(no)+'">復元</button></div>').join('')+'</details>';
}
function lostRow({no,kg,historical=false}){
 const label=Number.isFinite(kg)&&kg>0?kg.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6,useGrouping:false})+' kg':'重量不明';
 return `<div class="lostSwipe"><button type="button" hidden data-act="hideLost" data-id="${esc(no)}">削除</button><button type="button" class="ghost wide" style="display:flex;align-items:center;justify-content:space-between;gap:8px" data-act="lostPacket" data-id="${esc(no)}"><span style="min-width:0;text-align:left;overflow-wrap:anywhere">${esc(no)}${historical?'<small style="display:block;font-weight:400">入庫履歴・現在未確認</small>':''}</span><strong style="color:#586439;white-space:nowrap;font-variant-numeric:tabular-nums">${label}</strong></button></div>`;
}
function packetPanel(key,title,subtitle,rows){
 if(!rows.length)return '';
 return `<details class="card pkd warehouse-panel" data-stage="${key}" ${q?'open':''}><summary><img class="warehouse-icon" src="${pandaOpenBox}" alt=""><span class="warehouse-label"><b>${title}</b><small>${subtitle}</small></span><strong class="warehouse-count">${rows.length}個</strong><span class="warehouse-chevron" aria-hidden="true"></span></summary><div>${rows.map(key==='lost'?lostRow:key==='warehouse'?warehouseRow:packetSummary).join('')}</div></details>`;
}
$('plist').innerHTML=h||((cloudFilter||q)?'<p class="card empty">該当する荷物はありません。</p>':'<p class="card empty">まだ荷物がありません。<br>購入商品に国内のパケットIDを登録すると、ここに表示されます。</p>');
bindLostSwipe($('plist'));
if(revealLost){revealLost=false;const panel=$('plist').querySelector('[data-stage=lost]');if(panel){panel.open=true;panel.scrollIntoView({block:'center'})}}
for(const d of $('plist').querySelectorAll('.box-gallery')){
 const group=G.get(d.dataset.galleryId),grid=d.querySelector('.pgrid');
 const sync=()=>{if(!d.open){grid.replaceChildren();return}if(!grid.hasChildNodes())grid.innerHTML=group?.ks.map(packetGallery).join('')||'<p class="mute">まだ中身がありません</p>'};
 d.addEventListener('toggle',sync);if(expanded.has(d.dataset.galleryId)){d.open=true;sync()}
}
}
let deliveryScanBusy=false;
AFTER.pkg=()=>{attachPandaManifest();$('pq').oninput=e=>{PQ=e.target.value;paintPk()};const scanDelivery=async files=>{if(deliveryScanBusy)return toast('読み取り中です');const fs=files.slice(0,10);if(!fs.length)return;if(files.length>10)toast('10枚までにしたよ');deliveryScanBusy=true;try{if(!appState.ai)return toast('この画面では自動読み取りが使えません。番号で検索してね');ZM=[];let err0=null;for(let n=0;n<fs.length;n++){$('zout').innerHTML=`<p class="card mute">中台急便の画面を読み取り中… ${n+1} / ${fs.length} ♡</p>`;try{const pic=await readPic(fs[n]);const r=await appState.ai(ZT_PROMPT,{images:[d2b(await shrink(pic))],modelTier:'default'});let a=jsonFrom(r.text);if(!Array.isArray(a))a=[a];for(const z of a){if(!z||!normT(z.track))continue;const o=ZM.find(x=>normT(x.track)===normT(z.track));if(o){for(const k of['intl','carrier','kg','goods'])if(!o[k]&&z[k])o[k]=z[k]}else ZM.push({track:String(z.track).trim(),intl:String(z.intl||'').trim(),carrier:String(z.carrier||'').trim(),kg:String(z.kg||'').trim(),goods:String(z.goods||'')})}}catch(err){err0=err;if(err?.busy||err?.code==='rate_limited'||err?.code==='not_granted')break}}if(!ZM.length){$('zout').innerHTML=`<p class="card mute">${esc(err0?aiErr(err0):'荷物番号が見つかりませんでした')}</p>`;return}let up=0,lu=0;for(const z of ZM){const k=appState.packages.find(p=>normT(p.track)===normT(z.track));if(!k)continue;let ch=false;if(z.intl&&k.intl!==z.intl){k.intl=z.intl;ch=true}if(z.carrier&&!k.carrier){k.carrier=z.carrier;ch=true}if(z.kg&&k.kg!==z.kg){k.kg=z.kg}if(ch)up++;if(z.intl)for(const r of appState.purchases)if(normT(r.track)===normT(z.track)&&r.intl!==z.intl){r.intl=z.intl;lu++}z._new=ch}await savePK();if(lu)await saveL();paintPk();paintZ();toast(up?`${up}個の荷物に追跡番号を入れました ♡`:'照合しました ♡')}finally{deliveryScanBusy=false}};const zfile=$('zfile');zfile.onchange=()=>{const files=Array.from(zfile.files);zfile.value='';void scanDelivery(files)};bindImageDrop(document.querySelector('.manifest-scan'),scanDelivery);paintPk();if(ZM)paintZ()};
function paintZ(){if(!$('zout'))return;$('zout').innerHTML=`<section class="card" style="background:#eef6ea"><div class="row"><h2 style="flex:1;margin:0">中台急便の照合結果</h2><button class="ghost" style="flex:none;min-height:36px" data-act="zClear">閉じる</button></div><small>${ZM.length}個の荷物を読み取りました</small></section>`+ZM.map(z=>{const k=appState.packages.find(p=>normT(p.track)===normT(z.track));return k?pkCard({...k,items:boxItems(k),kg:z.kg||k.kg},`<span class="tag st-1">${z._new?'追跡番号を追加しました ♡':'登録済み ♡'}</span>`):`<article class="card"><small>パケットID</small><h3 style="overflow-wrap:anywhere">${esc(z.track)}</h3>${z.intl?`<small>追跡番号 <b>${esc(z.intl)}</b></small><br>`:''}<small>${esc(z.kg?z.kg+'kg':'')} ${esc(z.goods||'')}</small><p class="mute">まだFelixに登録されていません。「画像から翻訳・登録」でこのパケットIDを入れて商品を登録してね。</p><button class="ghost" data-act="cpText" data-id="${esc(z.track)}">番号をコピー</button></article>`}).join('')}
ACT.zMatch=()=>{if(!appState.ai)return toast('自動照合はClaudeのリンクで開いた時だけ使えます。番号で検索してね');$('zfile').click()};
ACT.zClear=()=>{ZM=null;$('zout').innerHTML=''};
ACT.cpText=t=>copy(t);
const pkBy=id=>appState.packages.find(k=>k.id===id);
let PKV=null;ACT.pkOpen=id=>{PKV=id;go('pkgview')};
V.pkgview=()=>{const k=pkBy(PKV);if(!k)return '<p class="card empty">荷物が見つかりません</p>';const items=boxItems(k),id=esc(k.id);return `<section class="card"><small>パケットID</small><h2 style="font-size:24px;overflow-wrap:anywhere;margin:2px 0">${esc(k.track)}</h2>${k.intl?`<p style="margin:2px 0"><small>追跡番号</small> <b style="overflow-wrap:anywhere">${esc(k.intl)}</b></p>`:''}<small>${[k.carrier,k.status,k.shipped&&('発送 '+k.shipped)].filter(Boolean).map(esc).join(' · ')}</small>${k.note?`<p class="pre">${esc(k.note)}</p>`:''}<div class="acts"><button data-act="pkCopy" data-id="${id}">番号コピー</button><button data-act="pkMore" data-id="${id}">＋ 画像を追加</button><button data-act="pkEdit" data-id="${id}">編集</button><button class="ghost" data-act="pkDel" data-id="${id}">削除</button></div></section>
<section class="card"><h2>中身のスクイーズ（${packetPieces(k,items)}点）</h2>${items.length?`<div class="pbig">${items.map(it=>{const src=it.img||packetProduct(k,it)?.photo;return `<figure>${src?`<img class="zoom" src="${esc(src)}" alt="">`:`<div class="thumb">${ic('bag')}</div>`}<figcaption><b>${esc(it.jp||it.name||'商品')}</b>${it.jp&&it.name?`<br><small>${esc(it.name)}</small>`:''}${it.spec?`<br><small>${esc(it.spec)}</small>`:''}<br><small>${it.price?esc(it.price)+'元':''} ×${packetQuantity(k,it)}</small></figcaption><button class="ghost" style="min-height:32px;font-size:12px;padding:4px" data-act="pkItemDel" data-id="${k.items.indexOf(it)}">外す</button></figure>`}).join('')}</div>`:'<p class="mute">まだ中身が登録されていません。「＋ 画像を追加」から、微店の「包裹商品」が写っているスクショを入れてね。</p>'}</section>
${(k.shots||[]).length?`<section class="card"><h2>元のスクショ（${k.shots.length}枚）</h2><small>タップで拡大・2本指でズーム</small>${k.shots.map(src=>`<img class="zoom" src="${src}" alt="スクショ" style="width:100%;border-radius:12px;margin-top:10px">`).join('')}</section>`:''}`};
ACT.pkItemDel=async i=>{const k=pkBy(PKV);if(k&&await ask('この商品を外しますか？','外す')){k.items.splice(+i,1);await savePK();show('pkgview')}};
ACT.pkCopy=id=>copy(pkBy(id).track);
ACT.pkDel=async id=>{if(await ask('この荷物を削除しますか？','削除する')){appState.packages=appState.packages.filter(k=>k.id!==id);await savePK();go('pkg')}};
ACT.pkMore=id=>{PB={pics:[],groups:[{track:pkBy(id).track,carrier:'',status:'',shipped:'',items:[],src:0,keep:true}],busy:false,msg:''};go('pkgadd')};
ACT.pkEdit=async id=>{const k=pkBy(id),f=await formM('荷物を編集',[{id:'t',label:'パケットID',value:k.track},{id:'i',label:'追跡番号',value:k.intl||''},{id:'c',label:'配送会社',value:k.carrier},{id:'s',label:'状態',value:k.status},{id:'n',label:'メモ',type:'textarea',value:k.note||''}]);if(!f)return;Object.assign(k,{track:f.t.trim(),intl:f.i.trim(),carrier:f.c,status:f.s,note:f.n});await savePK();show('pkg')};
const aiErr=e=>{const c=e?.code||'';if(e?.busy)return e.message;if(c==='rate_limited')return appState.externalAi?'AIの利用上限（1分あたりの回数など）に達しました。少し待ってからもう一度試してね。':'Claudeの利用上限に達しています。設定 →「読み取りに使うAI」でGeminiに切り替えると、上限と関係なく使えます。';if(c==='not_granted')return 'Claudeの利用が許可されていません。許可の確認が出たら「許可」を押してね。';if(c==='network')return e.message;return '読み取れませんでした'+(c||e?.message?'（'+[c,e?.message].filter(Boolean).join(': ').slice(0,80)+'）':'')+'。もう一度試すか、手で追加してね。'};
const shrink=(d,max=1280)=>new Promise(res=>{const i=new Image();i.onload=()=>{const k=Math.min(1,max/Math.max(i.naturalWidth,i.naturalHeight));if(k>=1)return res(d);const c=document.createElement('canvas');c.width=Math.round(i.naturalWidth*k);c.height=Math.round(i.naturalHeight*k);c.getContext('2d').drawImage(i,0,0,c.width,c.height);res(c.toDataURL('image/jpeg',.85))};i.onerror=()=>res(d);i.src=d});
const gHTML=(g,gi)=>`<div class="draft"><div class="row"><b style="flex:1">荷物 ${gi+1}</b><button class="ghost" style="flex:none;min-height:34px" data-act="pbDelG" data-id="${gi}">外す</button></div><label>追跡番号（运单编号）</label><input data-g="${gi}" data-f="track" value="${esc(g.track)}" placeholder="例：435462596400028"><div class="g2"><div><label>配送会社</label><input data-g="${gi}" data-f="carrier" value="${esc(g.carrier)}"></div><div><label>状態</label><input data-g="${gi}" data-f="status" value="${esc(g.status)}"></div></div><label>中身（${g.items.length}個）</label>${g.items.map((it,i)=>`<div class="item">${it.img?`<img class="zoom" src="${it.img}" alt="">`:`<div class="thumb" style="width:72px;height:72px">${ic('bag')}</div>`}<div style="flex:1"><input data-g="${gi}" data-i="${i}" value="${esc(it.jp||it.name)}" aria-label="商品名"><small>${esc(it.name)}${it.spec?' · '+esc(it.spec):''}${it.price?' · '+esc(it.price)+'元':''}${it.qty?' ×'+esc(it.qty):''}</small><div class="acts"><button data-act="pbCrop" data-id="${gi}:${i}">写真を切り抜き直す</button><button class="ghost" data-act="pbDelI" data-id="${gi}:${i}">外す</button></div></div></div>`).join('')}${PB.pics.length?`<button class="ghost wide" data-act="pbAddI" data-id="${gi}">＋ 商品を手で追加（切り抜き）</button>`:''}</div>`;
V.pkgadd=()=>`<section class="card"><h2>① 微店の物流信息をスクショして選ぶ</h2><label class="pick wide">＋ スクリーンショットを選ぶ・ドロップ（10枚まで）<input type="file" accept="image/*" id="pbf" multiple hidden></label>${PB.pics.length?`<div class="pthumbs">${PB.pics.map((p,i)=>`<div class="pt"><img class="zoom" src="${p}" alt="画像${i+1}"><b>${i+1}</b></div>`).join('')}</div>`:''}<small>同じ追跡番号の画像は1つの荷物にまとまります。番号が違えば別々の荷物になります。</small><p id="pbo" class="mute" aria-live="polite">${esc(PB.msg)}</p>${PB.pics.length&&appState.ai&&!PB.busy?`<button class="ghost wide" data-act="pbRead">もう一度読み取る</button>`:''}${appState.ai?'':'<p class="mute">この画面では自動読み取りが使えないので、下で番号を入力して、写真を切り抜いてね。</p>'}</section>
<section class="card"><h2>② 確認して保存</h2>${PB.groups.map(gHTML).join('')}<button class="ghost wide" data-act="pbNewG">＋ 番号を手で入力して荷物を作る</button>${PB.groups.length?`<button class="pri wide" data-act="pbSave" style="margin-top:10px">${PB.groups.length}個の荷物を保存 ♡</button>`:''}</section>`;
async function addPacketImages(files,append=false){
  if(PB.busy||PB.loading)return toast('読み取りが終わってから追加してね');
  if(!files.length)return;
  if(!append&&PB.groups.length&&!await ask('現在の読み取り結果を残して画像を追加しますか？','追加する'))return;
  append=append||PB.groups.length>0;
  const room=10-(append?PB.pics.length:0);
  if(room<=0)return toast('最大10枚までです');
  if(files.length>room)toast('最大10枚までです');
  PB.loading=true;PB.msg='画像を準備中…';if(appState.page==='pkgadd')show('pkgadd');
  const pics=[];for(const f of files.slice(0,room)){try{pics.push(await readPic(f,1800))}catch{toast('読み込めない画像がありました')}}
  PB.loading=false;
  if(!pics.length){PB.msg='画像を読み込めませんでした';if(appState.page==='pkgadd')show('pkgadd');return}
  const start=append?PB.pics.length:0;
  if(!append){PB.pics=[];PB.groups=PB.groups.filter(g=>g.keep)}
  PB.pics.push(...pics);PB.msg='';if(appState.page==='pkgadd')show('pkgadd');
  if(appState.ai)await ACT.pbRead(start,append);
}
AFTER.pkgadd=()=>{const input=$('pbf');input.onchange=()=>{const files=Array.from(input.files);input.value='';void addPacketImages(files)};bindImageDrop(input.closest('label'),files=>addPacketImages(files,true));$('view').oninput=e=>{const t=e.target,g=t.dataset.g;if(g==null)return;const G=PB.groups[+g];if(t.dataset.f)G[t.dataset.f]=t.value;else if(t.dataset.i!=null)G.items[+t.dataset.i].jp=t.value}};
const newG=(o={})=>({track:'',carrier:'',status:'',shipped:'',items:[],src:0,...o});
ACT.pbRead=async(start=0,append=false)=>{if(!appState.ai||!PB.pics.length||PB.busy||PB.loading)return;start=append===true?Number(start)||0:0;PB.busy=true;if(!append)PB.groups=PB.groups.filter(g=>g.keep).map(g=>({...g,items:[],srcs:[]}));let ok=0,fail='';const emptyN=[];for(let n=start;n<PB.pics.length;n++){PB.msg=`読み取り中… ${n+1} / ${PB.pics.length} ♡`;if(appState.page==='pkgadd')show('pkgadd');try{const r=await appState.ai(WD_PROMPT,{images:[d2b(await shrink(PB.pics[n]))],modelTier:'default'}),j=jsonFrom(r.text),items=[];for(const it of (j.items||[]))items.push({name:String(it.name||''),jp:String(it.jp||''),spec:String(it.spec||''),price:String(it.price||''),qty:String(it.qty||''),img:await cropBox(PB.pics[n],it.box),src:n});let g=PB.groups.find(x=>normT(x.track)&&normT(x.track)===normT(j.track));if(!g&&!normT(j.track)&&PB.groups.length)g=PB.groups[PB.groups.length-1];if(!g){g=newG({track:String(j.track||''),src:n});PB.groups.push(g)}g.srcs=[...new Set([...(g.srcs||[]),n])];if(!items.length)emptyN.push(n+1);g.carrier=g.carrier||String(j.carrier||'');g.status=g.status||String(j.status||'');g.shipped=g.shipped||String(j.shipped||'');g.items.push(...items);ok++}catch(e){fail=aiErr(e);if(e?.busy||e?.code==='rate_limited'||e?.code==='not_granted')break}}PB.busy=false;PB.msg=fail?(ok?`${ok}枚読み取りました。`:'')+fail:`${ok}枚読み取りました ♡ 写真がずれていたら切り抜き直してね`+(emptyN.length?`（${emptyN.join('・')}枚目は商品が見つかりませんでした。下の「包裹商品」が写るようにスクロールして撮ってね。スクショ自体は保存されます）`:'');if(appState.page==='pkgadd')show('pkgadd')};
const gi2=s=>String(s).split(':').map(Number);
ACT.pbCrop=async s=>{const[g,i]=gi2(s),it=PB.groups[g].items[i],c=await cropFrom(PB.pics[it.src??PB.groups[g].src]||PB.pics[0]);if(c){it.img=c;show('pkgadd')}};
ACT.pbAddI=async g=>{const G=PB.groups[+g],c=await cropFrom(PB.pics[G.src]||PB.pics[0]);if(c){G.items.push({name:'',jp:'',img:c,src:G.src});show('pkgadd')}};
ACT.pbDelI=s=>{const[g,i]=gi2(s);PB.groups[g].items.splice(i,1);show('pkgadd')};
ACT.pbDelG=g=>{PB.groups.splice(+g,1);show('pkgadd')};
ACT.pbNewG=()=>{PB.groups.push(newG());show('pkgadd')};
ACT.pbSave=async()=>{if(PB.busy||PB.loading)return toast('読み取りが終わってから保存してね');const gs=PB.groups.filter(g=>g.track.trim()||g.items.length);if(!gs.length)return toast('追跡番号を入力してね');if(gs.some(g=>!g.track.trim()))return toast('追跡番号が空の荷物があります');if(gs.some(d=>appState.packages.filter(k=>normT(k.track)===normT(d.track)).length>1))return toast('番号が重複しています。ショップを確認してください');for(const d of gs){const items=d.items.map(({src,...it})=>it),shots=[];for(const n of (d.srcs&&d.srcs.length?d.srcs:(PB.pics.length?[d.src||0]:[])))if(PB.pics[n])shots.push(await shrink(PB.pics[n],1200));const ex=appState.packages.find(k=>normT(k.track)===normT(d.track));if(ex){ex.items.push(...items);ex.shots=[...(ex.shots||[]),...shots];Object.assign(ex,{carrier:ex.carrier||d.carrier,status:d.status||ex.status,shipped:ex.shipped||d.shipped})}else appState.packages.unshift({id:uid(),track:d.track.trim(),carrier:d.carrier||'',status:d.status||'',shipped:d.shipped||'',items,shots,created:today()})}let ln=0;for(const d of gs){const k=appState.packages.find(x=>normT(x.track)===normT(d.track));if(k){ln+=linkFromPk(k);linkToPk(appState.purchases.filter(r=>normT(r.track)===normT(k.track)))}}if(ln)await saveL();if(await savePK()){PB={pics:[],groups:[],busy:false,msg:''};toast(gs.length+'個の荷物を保存しました ♡'+(ln?` 資料館の${ln}件と連携`:''));go('pkg')}};

ACT.toPkg=(t,b)=>{const id=b?.dataset?.product,all=appState.packages.filter(x=>normT(x.track)===normT(t)),direct=all.filter(k=>k.items.some(i=>id&&i.lensId===id));const k=direct.length===1?direct[0]:all.length===1?all[0]:null;if(k){PKV=k.id;go('pkgview')}else{PQ=t;go('pkg')}};

async function initializeTracking(){
  const storedTracking=await get(trackingStore);
  if(storedTracking?.token&&Array.isArray(storedTracking.parcels))tracking=storedTracking;
  await importTrackingSnapshot();
}

  return {
    get packageRevision(){return packageRevision}, pandaOpenBox, savePK, normT, warehouseKey, warehouseEvidence, warehouseIntakeRecord, historicalIntake, jsonFrom, cropBox, importTrackingSnapshot, excludedFromBox, boxItems, editFreight, previewFreightProfit,
    checkedProducts, deliveryStage, confirmedInbound, hasPacket, packetPieces, aiErr, shrink, initializeTracking
  };
}
