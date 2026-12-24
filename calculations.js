/* Profit, international shipping and currency calculator screens. */
const sellingDefaults=Object.freeze({domestic:160,pack:20,fee:5,mercari:10});
const saleFeeEstimate=(price,rate)=>Math.floor(price*rate/100);
const recompute=i=>{i.fee=Math.floor((+i.price||0)*(+i.feeRate||0)/100);i.profit=(+i.price||0)-(+i.cost||0)-(+i.domestic||0)-(+i.pack||0)-i.fee};

const listingProfitGoal=1000;
function suggestListingPrice(cost,rate){
 if(!Number.isSafeInteger(cost)||cost<0)return 0;
 const net=cost+listingProfitGoal;
 let lo=1,hi=9999999;
 while(lo<hi){
  const mid=Math.floor((lo+hi)/2),price=mid*10;
  if(price-saleFeeEstimate(price,rate)>=net)hi=mid;else lo=mid+1
 }
 return lo*10-saleFeeEstimate(lo*10,rate)>=net?lo*10:0
}

function registerCalculators(V, AFTER, ACT, state, {
  SIZES, $, num, val, field, esc, yen, effRate, rateNote, allocatedPieces, pieceFreightText,
  readPic, normT, boxPieceCount, toast, saveS, go, show, ask, put, formM, openM, closeM, editFreight, previewFreightProfit
}) {
  let draft=null,calcPhoto='',basis=null;
  V.calc=()=>{const s=state.studio.settings;return `<section class="card"><h2>仕入れ原価</h2><label for="mode">購入方法</label><select id="mode"><option value="single">単品購入</option><option value="set">セット購入</option></select><div class="g2 g2end"><div>${field('cost','<span id="costL">購入価格（元）</span>',state.prefill?state.prefill.cost:150)}</div><div id="countWrap">${field('count','セット個数',4)}</div></div><label for="allocation">セット内の配分方法</label><select id="allocation"><option value="equal">均等配分</option><option value="round">5元単位切り上げ（試算）</option><option value="manual">個別原価を指定</option></select><div id="manualWrap" hidden>${field('manual','個別原価（元）',40)}</div><div class="fxp" aria-live="polite"><small>1点あたりの原価（自動計算）</small><div id="unitAmount" class="big"></div><small id="unitHow" style="display:block"></small><small id="unitYen"></small></div>${field('rate','決済レート（円/元）',effRate())+rateNote()}<button class="ghost wide" data-act="applyFx" style="margin-top:8px">為替換算のレート＋手数料を反映</button><label for="shipment">中台の荷物</label><select id="shipment"><option value="">未指定・標準送料</option>${state.studio.shipments.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select><div id="calcWeight"><label for="size">商品の推定重量（海外送料用）</label><select id="size">${SIZES.map((n,i)=>`<option value="${state.studio.settings.weights[i]}" ${i===2?'selected':''}>${n}（約${state.studio.settings.weights[i]}g）</option>`).join('')}</select></div>${field('kg','標準海外送料（円/kg）',s.kg)}${field('extra','その他仕入れ費（円）',0)}</section>
<section class="card"><h2>販売条件</h2>${field('price','販売予定価格（円）',3500)}<div class="g2 g2end"><div>${field('domestic','国内送料（円）',sellingDefaults.domestic)}</div><div>${field('pack','梱包費（円）',sellingDefaults.pack)}</div><div>${field('fee','販売手数料（%）',s.fee)}</div><div>${field('target','希望利益（円）',1000)}</div></div></section>
<section class="card" id="result"></section>
<section class="card"><h2>在庫に登録</h2>${field('name','商品名',state.prefill?state.prefill.name:'','text')}<label>商品写真（任意）</label><div class="row"><label class="pick" style="margin:0">写真を選ぶ<input id="photo" type="file" accept="image/*" hidden></label><img id="cph" class="thumb" alt="" ${calcPhoto?`src="${calcPhoto}"`:'hidden'}></div><button class="pri wide" data-act="addItem" style="margin-top:12px">この商品を在庫に追加</button></section>`};
  AFTER.calc=()=>{basis=state.prefill;if(state.prefill?.shipment)$('shipment').value=String(state.prefill.shipment);calcPhoto=state.prefill?.photo||'';if(calcPhoto){$('cph').src=calcPhoto;$('cph').hidden=false}state.prefill=null;$('view').oninput=$('view').onchange=e=>{if(e.target.id==='photo')return;calc()};$('photo').onchange=async e=>{try{calcPhoto=await readPic(e.target.files[0],640,.7);$('cph').src=calcPhoto;$('cph').hidden=false}catch(_){toast('写真を読み込めませんでした')}};calc()};
  function calc(){if(!$('cost'))return;let unit=num('cost');if(val('mode')==='set'){unit=unit/Math.max(1,num('count'));if(val('allocation')==='round')unit=Math.ceil(unit/5)*5;if(val('allocation')==='manual')unit=num('manual')}const isSet=val('mode')==='set',cnt=Math.max(1,num('count'));$('countWrap').style.visibility=isSet?'visible':'hidden';$('allocation').disabled=!isSet;$('costL').textContent=isSet?'セット総額（元）':'購入価格（元）';$('unitHow').textContent=isSet?(val('allocation')==='manual'?'個別原価を指定':`${num('cost').toLocaleString('ja-JP')}元 ÷ ${cnt}個`+(val('allocation')==='round'?'（5元単位切り上げ）':'')):'単品購入';$('manualWrap').hidden=!(isSet&&val('allocation')==='manual');$('unitAmount').textContent=Number(unit.toFixed(4)).toLocaleString('ja-JP',{maximumFractionDigits:4})+'元';$('unitYen').textContent='約 '+yen(unit*num('rate'))+'（海外送料別）';const sh=state.studio.shipments.find(x=>String(x.id)===val('shipment')),pieces=allocatedPieces(sh),freight=Math.round(pieces?sh.cost/pieces:(sh?sh.cost/sh.weight:num('kg'))*num('size')/1000),base=Math.round(unit*num('rate')),cost=base+freight+num('extra'),price=num('price'),fee=saleFeeEstimate(price,num('fee')),fixed=cost+num('domestic')+num('pack'),profit=price-fee-fixed,ratio=num('fee')/100,target=ratio<1?Math.ceil((fixed+num('target'))/(1-ratio)):null;$('calcWeight').hidden=!!pieces;$('size').disabled=!!pieces;$('kg').disabled=!!sh;draft={unit,base,freight,cost,price,fee,profit,rate:num('rate'),extra:num('extra'),...(basis?.productId?{productId:basis.productId}:{}),...(isSet||(basis&&unit!==basis.cost)?{manualCost:true}:{}),domestic:num('domestic'),pack:num('pack'),feeRate:num('fee'),shipment:sh?.id||null};$('result').innerHTML=`<small>推定利益</small><div class="big ${profit<0?'danger':''}">${yen(profit)}</div><p>利益率 ${price?(profit/price*100).toFixed(1):0}%</p><p class="mute">個別原価 ${unit.toFixed(2)}元 / 商品代 ${yen(base)}<br>推定海外送料 ${yen(freight)}<br>仕入れ原価 ${yen(cost)}<br>販売手数料 ${yen(fee)}</p><b>希望利益を確保する販売価格：${target===null?'計算不可':yen(target)}</b><p><small>${pieces?pieceFreightText(sh,pieces):'送料は推定重量による概算。'}切り上げ配分は実際の原価と一致しません。</small></p>`}
  ACT.addItem=async()=>{if(!val('name').trim())return toast('商品名を入力してね');if(num('fee')>=100)return toast('手数料は100%未満にしてね');calc();state.studio.items.push({...draft,id:Date.now(),name:val('name').trim(),sold:false,date:'',photo:calcPhoto});calcPhoto='';if(await saveS()){toast('在庫に追加しました ♡');go('stock')}};
  ACT.applyFx=()=>{const r=Number(state.fx.manual)>0?Number(state.fx.manual):state.fx.rate;if(!r)return toast('為替換算でレートを入力してね');$('rate').value=(r*(1+state.fx.fee/100)).toFixed(4);calc()};

  V.ship=()=>`<section class="card"><h2>荷物を登録</h2><label for="shipname">荷物名・国際追跡番号</label><input id="shipname" list="ship-boxes" placeholder="点数で割る箱の国際追跡番号"><datalist id="ship-boxes">${[...new Set(state.packages.map(p=>normT(p.intl||'')).filter(Boolean))].map(n=>`<option value="${esc(n)}"></option>`).join('')}</datalist><small id="shipPieces"></small>${field('shipweight','総重量（kg）',24)}<label>支払った通貨</label><div class="g2"><button data-act="shipCur" data-id="CNY" class="${SHC==='CNY'?'pri':'ghost'}">元で払った</button><button data-act="shipCur" data-id="JPY" class="${SHC==='JPY'?'pri':'ghost'}">円で払った</button></div><div class="g2"><div>${field('shipcost','海外送料総額（'+(SHC==='CNY'?'元':'円')+'）',SHC==='CNY'?800:18000)}</div><div ${SHC==='CNY'?'':'hidden'}>${field('shiprate','支払いレート（円/元）',effRate())+rateNote()}</div></div><div class="fxp" ${SHC==='CNY'?'':'hidden'}><small>利益計算に使う円の金額</small><div class="big" id="shipyen">—</div><small>レートは決済手数料込みで、実際に支払ったレートを入れると正確になります</small></div><button class="pri wide" data-act="addShip" style="margin-top:12px">荷物を保存</button></section><section class="card"><h2>荷物一覧</h2>${state.studio.shipments.map(x=>`<div class="item" style="display:block;overflow-wrap:anywhere"><div style="display:grid;grid-template-columns:minmax(0,1fr) 44px 44px;align-items:center"><b>${esc(x.name)}</b><button type="button" aria-label="編集（${esc(x.name)}）" style="width:44px;height:44px;padding:0;background:transparent;border:none;box-shadow:none;color:#996c55;display:grid;place-items:center" data-act="shipEdit" data-id="${esc(x.id)}"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M4 16 17 3l4 4-13 13-5 1zM14 6l4 4"/></svg></button><button type="button" aria-label="削除（${esc(x.name)}）" style="width:44px;height:44px;padding:0;background:transparent;border:none;box-shadow:none;color:#b4627b;display:grid;place-items:center" data-act="delShip" data-id="${esc(x.id)}"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button></div><p class="mute">${esc(x.weight)}kg / ${x.cur==='CNY'?esc((+x.orig).toLocaleString('ja-JP'))+'元（×'+esc(x.rate)+'）= ':''}${yen(x.cost)} / <b>${allocatedPieces(x)?pieceFreightText(x,allocatedPieces(x)):yen(x.cost/x.weight)+'/kg'}</b></p></div>`).join('')||'<p class="empty">まだ荷物がありません</p>'}</section>`;
  let SHC='CNY';ACT.shipCur=c=>{if(c===SHC)return;const name=val('shipname'),weight=val('shipweight');SHC=c;show('ship');$('shipname').value=name;$('shipweight').value=weight;$('view').dispatchEvent(new Event('input'))};AFTER.ship=()=>{const u=()=>{const extra=state.studio.boxExtras?.[normT(val('shipname'))],count=boxPieceCount(val('shipname'))+(extra??0);$('shipPieces').textContent=count?(extra==null?'暫定':'確定')+' · 合計 '+count+'点 · 1点あたり '+Number((num('shipcost')/count).toFixed(2))+(SHC==='CNY'?'元':'円'):'中台の箱を選ぶと商品点数で均等割りします。';if($('shipyen'))$('shipyen').textContent=yen(num('shipcost')*num('shiprate'))+(num('shipweight')>0?'（'+Number((num('shipcost')/num('shipweight')).toFixed(2))+'元/kg）':'')};$('view').oninput=u;u()};
  let shipBusy=false;
  const feeText=x=>x.cur==='CNY'?x.orig+'元（'+yen(x.cost)+'）':yen(x.cost);
  function freightFrom(cur,orig,weight,rate){
    if(!['CNY','JPY'].includes(cur)||!Number.isFinite(orig)||orig<0||!Number.isFinite(weight)||weight<=0||!Number.isFinite(rate)||rate<=0||!Number.isFinite(orig*rate))throw Error('送料・重量・レートを確認してね');
    return {cur,orig,weight,rate:cur==='CNY'?rate:1,cost:Math.round(orig*(cur==='CNY'?rate:1))};
  }
  const refreshFee=()=>show(state.page==='pkg'||state.page==='unbox'?state.page:'ship');
  async function chooseFreight(matches){
    return new Promise(resolve=>{
      openM('<h2>重複した送料を整理</h2><p>正しい記録を選んでね。選ばなかった記録への参照は引き継ぎ、確定済みの原価・利益は変更しません。</p>'+matches.map(x=>'<button class="wide" data-keep="'+esc(x.id)+'">'+esc(feeText(x))+' ／ '+esc(x.weight)+'kg</button>').join('')+'<button class="ghost wide" data-cancel>やめる</button>');
      $('m').onclick=e=>{const b=e.target.closest('[data-keep],[data-cancel]');if(!b)return;const id=b.dataset.keep;closeM();resolve(id??null)};
    });
  }
  async function confirmProfitPlan(name,freight,keepId){
    const plan=previewFreightProfit(name,freight,keepId);
    if(!plan.changes.length&&!plan.skipped.length)return plan;
    return new Promise(resolve=>{
      openM('<h2>送料変更による利益の見直し</h2><p>保存済みの配分情報を使って、影響のある記録だけを再計算します。</p>'+plan.changes.map(c=>'<div class="item"><div><b>'+esc(c.name)+'</b><small> '+(c.sold?'販売済み':'在庫')+'</small><p>利益 '+yen(c.before)+' → '+yen(c.after)+'</p><small>海外送料 '+yen(c.oldFreight)+' → '+yen(c.newFreight)+'</small></div></div>').join('')+(plan.skipped.length?'<p class="mute">自動計算できない記録（手動確認）：'+plan.skipped.map(c=>esc(c.name)).join('、')+'</p>':'')+'<button class="pri wide" data-profit="apply" '+(!plan.changes.length?'disabled':'')+'>利益も一括修正する ♡</button><button class="ghost wide" data-profit="keep">送料のみ更新する</button><button class="ghost wide" data-profit="cancel">やめる</button>');
      $('m').onclick=e=>{const b=e.target.closest('[data-profit]');if(!b||b.disabled)return;const v=b.dataset.profit;closeM();resolve(v==='apply'?plan:v==='keep'?null:false)};
    });
  }
  async function saveFreight(name,freight,preferred){
    const matches=state.studio.shipments.filter(x=>normT(x.name)===normT(name));
    let keep=preferred==null?matches[0]:matches.find(x=>String(x.id)===String(preferred));
    if(matches.length>1){
      const id=await chooseFreight(matches);if(id===null)return false;
      keep=matches.find(x=>String(x.id)===id);
      if(!keep)return false;
      if(!await ask('選んだ送料 '+feeText(keep)+' を残して重複を整理しますか？','整理する'))return false;
      const plan=await confirmProfitPlan(name,null,keep.id);if(plan===false)return false;
      await editFreight(name,null,keep.id,matches.map(x=>x.id),plan);return true;
    }
    if(keep&&freight&&!await ask('この箱は送料登録済みです ♡\\n現在：'+feeText(keep)+'\\n変更後：'+feeText(freight)+'\\n既存の送料を更新しますか？','更新する'))return false;
    const plan=await confirmProfitPlan(name,freight,keep?.id);if(plan===false)return false;
    await editFreight(name,freight,keep?.id,matches.map(x=>x.id),plan);return true;
  }
  ACT.addShip=async()=>{
    if(shipBusy)return;shipBusy=true;
    try{
      const name=val('shipname').trim();if(!name||val('shipcost')==='')throw Error('荷物名と送料を入力してね');
      const f=freightFrom(SHC,num('shipcost'),num('shipweight'),SHC==='CNY'?num('shiprate'):1);
      if(await saveFreight(name,f)){refreshFee();toast('送料を保存しました ♡')}
    }catch(e){toast(e?.message||'保存できませんでした')}finally{shipBusy=false}
  };
  ACT.shipEdit=async id=>{
    const x=state.studio.shipments.find(s=>String(s.id)===String(id));if(x)await ACT.boxFreight(x.name);
  };
  ACT.boxFreight=async name=>{
    if(shipBusy)return;shipBusy=true;
    try{
      const matches=state.studio.shipments.filter(x=>normT(x.name)===normT(name));
      if(matches.length>1){if(await saveFreight(name,null)){refreshFee();toast('重複を整理しました ♡')}return}
      const x=matches[0],cur=x?.cur||'CNY';
      const f=await formM('箱の海外送料',[{id:'cur',label:'支払通貨（CNY または JPY）',value:cur},{id:'orig',label:'送料総額（元・円）',type:'number',value:x?.orig??x?.cost??''},{id:'weight',label:'総重量（kg）',type:'number',value:x?.weight??''},{id:'rate',label:'支払いレート（円/元・円払いは不要）',type:'number',value:x?.rate??effRate()}]);
      if(!f)return;if(f.orig==='')throw Error('送料を入力してね');
      const c=f.cur.trim().toUpperCase(),fee=freightFrom(c,Number(f.orig),Number(f.weight),c==='JPY'?1:Number(f.rate));
      if(await saveFreight(name,fee,x?.id)){refreshFee();toast('送料を保存しました ♡')}
    }catch(e){toast(e?.message||'保存できませんでした')}finally{shipBusy=false}
  };
  ACT.delShip=async id=>{if(await ask('荷物を削除しますか？\n登録済み商品の原価は変わりません。','削除する')){state.studio.shipments=state.studio.shipments.filter(x=>String(x.id)!==String(id));await saveS();show('ship')}};

  V.fx=()=>`<section class="card"><div class="fxp"><small>人民元 / 日本円 · 参考レート</small><div class="big" id="fxRate">—</div><small id="fxStatus"></small><button class="ghost wide" data-act="fxGet" style="margin-top:8px">↻ 最新レートを取得</button></div><label for="fxDir">換算方向</label><select id="fxDir"><option value="CNY" ${state.fx.dir==='CNY'?'selected':''}>人民元 → 日本円</option><option value="JPY" ${state.fx.dir==='JPY'?'selected':''}>日本円 → 人民元</option></select>${field('fxAmount','金額',state.fx.amount)}${field('fxFee','海外決済手数料（%）',state.fx.fee)}${field('fxManual','手動レート（円/元・空欄なら取得値）',state.fx.manual)}<div class="fxp"><small>参考換算額</small><div id="fxBase" class="big">—</div><small id="fxFeeText"></small><hr style="border:0;border-top:1px solid var(--line)"><small id="fxTotalLabel"></small><div id="fxTotal" class="big">—</div></div><small>公的機関の参考レート（リアルタイム市場レートではありません）。実際のカード・Alipay決済額とは異なる場合があります。</small></section>`;
  AFTER.fx=()=>{$('view').oninput=$('view').onchange=()=>{state.fx.amount=$('fxAmount').value;state.fx.fee=Math.max(0,Number($('fxFee').value)||0);state.fx.dir=$('fxDir').value;state.fx.manual=$('fxManual').value;put('fx',state.fx).catch(()=>{});fxPaint()};fxPaint()};
  function fxPaint(){if(!$('fxRate'))return;const m=Number(state.fx.manual),r=m>0?m:state.fx.rate;$('fxRate').textContent=r?'1元 = '+(+r).toFixed(4)+'円':'未取得';$('fxStatus').textContent=(m>0?'手動レート使用 / ':'')+(state.fx.date?'公表日 '+state.fx.date+' / ':'')+state.fx.status+(state.fx.src?' / '+state.fx.src:'')+(state.fx.fetchedAt?' / 取得 '+new Date(state.fx.fetchedAt).toLocaleString('ja-JP'):'');const a=Math.max(0,Number(state.fx.amount)||0),f=1+state.fx.fee/100,fmt=n=>state.fx.dir==='CNY'?yen(n):n.toLocaleString('ja-JP',{maximumFractionDigits:2})+'元';$('fxBase').textContent=r?fmt(state.fx.dir==='CNY'?a*r:a/r):'—';$('fxTotal').textContent=r?fmt(state.fx.dir==='CNY'?a*r*f:a/(r*f)):'—';$('fxTotalLabel').textContent=state.fx.dir==='CNY'?'手数料込みの推定支払額':'手数料込み予算で購入できる元';$('fxFeeText').textContent='手数料 '+state.fx.fee+'%'}
  ACT.fxGet=async(_,b)=>{b.disabled=true;state.fx.status='取得中…';fxPaint();const ac=new AbortController(),t=setTimeout(()=>ac.abort(),8000);try{const res=await fetch('https://api.frankfurter.dev/v2/rate/cny/jpy',{signal:ac.signal,cache:'no-store'});if(!res.ok)throw 0;const x=await res.json(),r=x.rate;if(x.base!=='CNY'||x.quote!=='JPY'||typeof r!=='number'||!(r>10&&r<60)||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||state.fx.date&&x.date<state.fx.date)throw 0;state.fx.src='Frankfurter v2';state.fx.fetchedAt=new Date().toISOString();state.fx.rate=r;state.fx.date=String(x.date||'');state.fx.status='取得成功';put('fx',state.fx).catch(()=>{})}catch(e){state.fx.status=state.fx.rate?'取得できませんでした・前回のレートを使用':'この画面では自動取得できません。手動レートを入力してね'}clearTimeout(t);b.disabled=false;fxPaint()};
}
