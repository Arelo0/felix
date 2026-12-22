const FelixImport=(()=>{
function guard16(v){if(!v)throw Error("発送明細を確認してください")}
function check17(db,d){
 if(d.kind!=="O")return "";
 const old=db.o.find(o=>o.id===d.id);if(!old)return "";
 if(old.no&&d.no&&d.no!==old.no)return "追跡番号が以前と異なります";
 const key=x=>JSON.stringify([norm(x[0]),norm(x[1]),x[2],x[3]]);
 const seen=new Map();
 for(const line of old.lines){
  const k=key(line);if(!seen.has(k))seen.set(k,[]);seen.get(k).push(line)
 }
 if(old.lines.length!==d.lines.length)return "商品行数が変わっています";
 const newLines=d.lines.slice().sort((a,b)=>b[5]-a[5]);
 for(const line of newLines){
  const a=seen.get(key(line));if(!a?.length)return "商品・規格・単価または数量が以前と異なります";
  let i=a.findIndex(x=>x[5]===line[5]&&x[4]===line[4]);
  if(i<0)i=a.findIndex(x=>x[5]===line[5]);
  if(i<0)i=0;
  const prev=a.splice(i,1)[0];
  if(prev[5]===2&&line[5]===0)return "返金済みの表示が消えています";
  if(!line[4])line[4]=prev[4]
 }
 return ""
}

function recalc(db){
 const mine=terms17(db);
 const os=db.o,ss=db.s.slice();
 // Preserve the raw scans. Compute a delivery for each explicit domestic ID.
 const claimed=new Set([...os.map(o=>o.no),...Object.values(db.manual||{})].filter(Boolean));
 const index=(map,key,value)=>{
  if(!map.has(key))map.set(key,[]);
  map.get(key).push(value)
 };
 const claimedRows=new Map(),firstScan=new Map();
 for(const o of os)for(const n of new Set([o.no,db.manual?.[o.id]]))if(n)index(claimedRows,n,o);
 db.s.forEach((s,i)=>{if(!firstScan.has(s.no))firstScan.set(s.no,i)});
 for(const n of claimed){
   const members=claimedRows.get(n)||[];
   const original=db.s[firstScan.get(n)];
   const parts=original?.parts|| (original?[original]:[]);
   const plus=members.filter(o=>!parts.some(p=>p.id===o.id&&bag(p)===bag(o))).map(o=>({id:o.id,no:n,state:5,goods:o.goods,pictures:[],explicit:true}));
   if(!plus.length)continue;
   const all=[...parts,...plus];
   const item={...all[0],parts:all};
   if(original)ss[firstScan.get(n)]=item;else ss.push(item);
 }
 const warehouse=new Map();
 for(const w of db.w)warehouse.set(w.no,warehouse.has(w.no)?null:w);
 const recent=db.lastWarehouse?new Set(db.lastWarehouse):null;
 // 番号がある場合は番号を優先。矛盾・複数口・同一内容の別注文は保留。
 const manifests=s=>s.parts||[s];
 const direct=(o,s)=>!!(o.no===s.no||db.manual?.[o.id]===s.no||db.confirmed?.[o.id]===s.no||manifests(s).some(x=>x.id===o.id));
 // Keep every competing candidate and original scan order, including conflicts.
 const byNumber=new Map(),byOrder=new Map(),byShipment=new Map();
 ss.forEach((s,i)=>{
  index(byNumber,s.no,i);
  for(const x of manifests(s))index(byOrder,x.id,i)
 });
 const strong=os.map(o=>{
  const ids=new Set(byOrder.get(o.id));
  for(const n of [o.no,db.manual?.[o.id],db.confirmed?.[o.id]])for(const i of byNumber.get(n)||[])ids.add(i);
  return [...ids].sort((a,b)=>a-b).map(i=>{index(byShipment,ss[i],o);return ss[i]})
 });
 const keys=new Map([...os,...ss].map(x=>[x,bag(x)]));
 const shippedKeys=new Set(ss.map(s=>keys.get(s)));
 const full=new Map(os.filter(x=>x.units&&x.goods.length).map(x=>[x,bag({goods:x.lines})]));
 const agrees=(o,s)=>{const key=keys.get(s)||bag(s);return keys.get(o)===key||full.get(o)===key};
 const groups=new Map();
 for(const s of ss){
  const parts=manifests(s),members=byShipment.get(s)||[];
  if(members.length<2&&parts.length===1)continue;
  const active=members.filter(o=>o.goods.length||o.lines.some((l,i)=>{const a=db.adjust?.[o.id+":"+i];return a&&a.refund+a.cancel<l[3]}));
  const all=members.flatMap(o=>o.lines),live=active.flatMap(o=>o.goods);
  const total=rows=>{
   const m=new Map();
   for(const [t,p,u,q] of rows){const k=JSON.stringify([norm(t),norm(p),u]);m.set(k,(m.get(k)||0)+q)}
   return JSON.stringify([...m].sort(([a],[b])=>a<b?-1:a>b?1:0))
  };
  const combined=x=>total(x.goods)===total(live)||total(x.goods)===total(all);
  const fits=(x,o)=>(!x.id||x.id===o.id)&&(agrees(o,x)||(!o.goods.length&&bag({goods:o.lines})===bag(x)));
  const complete=parts.some(combined)||active.every(o=>parts.some(x=>fits(x,o)&&(x.id||o.no===s.no||db.manual?.[o.id]===s.no||db.confirmed?.[o.id]===s.no)));
  // Incomplete shipping manifests require an explicit confirmation for each order.
  const manual=!complete&&active.length>1&&active.every(o=>db.confirmed?.[o.id]===s.no&&o.shop&&!o.shopMany&&!o.shopWarn&&norm(o.shop)===norm(active[0].shop));
  const shopOK=members.length===1||members.every(o=>o.shop&&!o.shopMany&&!o.shopWarn&&norm(o.shop)===norm(members[0].shop));
  const ok=shopOK&&active.length&&members.every(o=>strong[os.indexOf(o)].length===1&&(!o.no||o.no===s.no))&&
   parts.every(x=>!x.conflict&&x.no===s.no&&(!x.id||members.some(o=>o.id===x.id))&&(combined(x)||members.some(o=>fits(x,o))))&&
   (complete||manual);
  groups.set(s,{ok,manual,count:active.length})
 }
 const candidates=strong;
 const counts=new Map();
 for(const a of candidates)for(const s of a)counts.set(s,(counts.get(s)||0)+1);
 db.list=os.map((o,i)=>{
  let photoMatch=false,parcel=null,link=null,why=ss.length?"一致する配送なし・明細と番号を確認":"配送待ち";
  const a=candidates[i],s=a[0];
  if(!o.goods.length&&!o.lines.some((l,i)=>{const a=db.adjust?.[o.id+":"+i];return a&&a.refund+a.cancel<l[3]}))why="全額返金済み・配送対象外";
  else if(a.length>1)why="保留・複数の配送候補";
  else if(s){
   const group=groups.get(s);
   if(group&&!group.ok)why="保留・同梱の注文番号と明細を確認";
   else if(!group&&counts.get(s)>1)why="保留・同じ配送に注文候補が複数";
   else if(!group&&(s.conflict||o.no&&o.no!==s.no||s.id&&s.id!==o.id||!agrees(o,s)))why="保留・番号または明細に相違";
   else{
    // 配送判定と中台実重量を独立させる。番号の一部や価格のみでは紐づけない。
    const held=[4,6,8,9].includes(s.state);
    const w=warehouse.get(s.no),exact=direct(o,s);
    const ok=w&&[1,2].includes(w.state);
    const historical=!!(w&&recent&&!recent.has(w.no));
    const kg=ok?w.kg:(w?.lastConfirmed||"");
    const status=w?(historical?"前回記録・最終状態「"+wh[w.state]+"」":w.statusCarried?"状態は前回記録「"+wh[w.state]+"」":wh[w.state]):"中台待ち";
    const info={manual:!!group?.manual,orders:group?.count||1,no:s.no,state:state[s.state],exact,kg,time:w?.time||"",wh:status+(!ok&&kg?"（重量は前回確認分）":""),matched:!!w,historical};
    const detail=w?" ／ 中台は追跡番号全桁一致":warehouse.has(s.no)?" ／ 中台の番号重複・要確認":" ／ 中台に全桁一致なし";
    if(!w)info.wh=warehouse.has(s.no)?"重量保留":"中台待ち";
    if(ok&&!w.statusCarried&&s.state!==8&&Number(w.kg)>0){
     link={...info,inbound:true,source:info.state,state:historical?"入庫履歴":"倉庫内の荷物"};
     why=(historical?"中台の入庫履歴・今回の一覧外":"Panda Express ／ 倉庫内の荷物")+(exact?" ／ 番号・明細一致":" ／ 注文は明細で仮照合")+detail+" ／ 微店の表示「"+state[s.state]+"」";
    }else if(held){
     photoMatch=true;
     parcel=info;
     why="配送は保留（"+state[s.state]+"） ／ "+(exact?"番号・明細一致":"仮照合・明細のみ一致")+detail+(w&&!ok?"・入庫保留":"");
    }else{
     link=info;
     why=(keys.get(o)!==keys.get(s)?"返金行を含む全明細で照合 ／ ":"")+(exact?"番号と明細が一致":"仮照合・明細のみ一致")+detail+(w&&!ok?"・入庫保留":"")
    }
   }
  }else if(shippedKeys.has(keys.get(o)))why="保留・対応番号を確認";
  if(s&&groups.get(s)?.ok&&groups.get(s).count>1&&o.goods.length)why="同梱 "+groups.get(s).count+"注文・1個口 ／ "+why;
  if(groups.get(s)?.manual&&groups.get(s).ok)why=why.replace(/番号・明細一致|番号と明細が一致/g,"同梱を手動確認・配送明細は一部のみ");
  const photoFor=line=>{
   if(groups.has(s)){
    if(!groups.get(s).ok)return "";
    const own=manifests(s).find(x=>x.id===o.id&&agrees(o,x));
    if(!own?.pictures)return "";
    const row=bag({goods:[line]}),match=x=>bag({goods:[x]})===row;
    if(o.lines.filter(match).length!==1||own.goods.filter(match).length!==1)return "";
    const url=own.pictures[own.goods.findIndex(match)];
    return safeImg(url)?url:""
   }
   if(!(link||photoMatch)||!s?.pictures)return "";
   const key=x=>bag({goods:[x]}),k=key(line);
   const pos=s.goods.findIndex(x=>key(x)===k);
   if(pos<0||o.lines.filter(x=>key(x)===k).length!==1||s.goods.filter(x=>key(x)===k).length!==1)return "";
   return safeImg(s.pictures[pos])?s.pictures[pos]:""
  };
  if(s?.explicit&&(link||parcel))why=(db.manual?.[o.id]?"パケットIDを手入力":"注文詳細からID取得")+" ／ "+(link?.inbound?"中台で全桁一致":"中台のスキャン待ち");
  return {id:o.id,at:o.at,shop:o.shop||"ショップ未登録",studio:o.shop||"",shopWarn:!!(o.shopWarn||o.shopMany),lines:o.lines.map(([cn,spec,u,q,url,f])=>({studio:o.shop||"",cn,spec,u,q,url:url||photoFor([cn,spec,u,q]),f,jp:nameOf(cn,mine)})),why,link,...(photoMatch?{photoNo:s.no,parcel}:{})}
 })
 for(const b of db.boxes||[])for(const x of b.items){
  const o=db.list.find(o=>o.id===x.id);
  if(!o)continue;
  const l=o.link;
  o.why=(b.arrived?"到着済み":"国際輸送中")+"　箱 "+b.id+"　"+x.kg+" kg（箱詰め時）"+(!l?.inbound||l.no!==x.no||Number(l.kg)!==Number(x.kg)?" ／ 最新の照合に相違・要確認":"");
  if(l?.no===x.no)l.state=(b.arrived?"到着済み":"国際輸送中")+"　箱 "+b.id
 }
}
function update16(db,d){
 if(d.kind==="W"){
  // 画面には一部しか表示されないことがある。追跡番号全体をキーに既存の記録へ反映。
  const byNo=new Map(db.w.map(x=>[x.no,x]));
  if(byNo.size!==db.w.length)throw Error("duplicate stored tracking");
  let added=0,changed=0,same=0;
  const kept=byNo.size;
  for(const item of d.items){
   const prev=byNo.get(item.no);
   const row={...item,time:item.time||prev?.time||"",seen:Date.now()};
   if(item.state===0&&prev?.state){row.state=prev.state;row.statusCarried=true}
   if(row.state===3||row.state===0){
    const kg=prev&&[1,2].includes(prev.state)?prev.kg:prev?.lastConfirmed;
    if(kg)row.lastConfirmed=kg;
   }
   if(!prev)added++;
   else if(Number(prev.kg)!==Number(row.kg)||prev.time!==row.time||prev.state!==row.state)changed++;
   else same++;
   byNo.set(item.no,row)
  }
  db.w=Array.from(byNo.values());
  db.lastWarehouse=d.items.map(x=>x.no);
  return "中台　新規 "+added+"件　更新 "+changed+"件　変更なし "+same+"件\n今回の一覧外で保持 "+(kept-changed-same)+"件　累計 "+db.w.length+"件"+(d.skipped?"　読取保留 "+d.skipped+"件":"")
 }
 const order=d.kind==="O",arr=order?db.o:db.s,key=order?"id":"no";
 const idx=arr.findIndex(x=>x[key]===d[key]),old=arr[idx];
 if(old){
  if(!order){
   // Keep each order-specific manifest under its domestic tracking number.
   const parts=(old.parts||[old]).map(x=>({...x}));
   const i=parts.findIndex(x=>x.id===d.id&&bag(x)===bag(d));
   if(i>=0){
    const prev=parts.splice(i,1)[0];
    if(prev.pictures?.length&&JSON.stringify(prev.goods)===JSON.stringify(d.goods))d.pictures=prev.pictures.map((x,j)=>x||d.pictures?.[j]||"");
   }
   if(parts.length>=100)throw Error("配送明細が多すぎます");
   if(parts.length)d.parts=[{...d},...parts];
  }else{
    if(!d.no)d.no=old.no;
    if(old.shop){
     if(!d.shop||d.shop.normalize("NFKC").toLowerCase()!==old.shop.normalize("NFKC").toLowerCase()){
      d.shopWarn=!!(d.shop||d.shopMany||old.shopWarn);
      d.shop=old.shop;
     }
    }
   }
  arr.splice(idx,1);
 }
 arr.unshift({...d,at:Date.now()});
 return (order?"注文 ":"配送 ")+mask(d[key])+(old?" を更新（重複なし）":order?" を自動登録":" を受信")
}
function cleanEMS(x){
 guard16(x&&Number.isSafeInteger(x.n)&&x.n>0&&x.n<=500&&Array.isArray(x.refs)&&x.refs.length===x.n&&x.refs.every(no)&&new Set(x.refs).size===x.n&&Array.isArray(x.codes)&&x.codes.length>0&&x.codes.length<=100&&x.codes.every(c=>typeof c==="string"&&/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(c))&&new Set(x.codes).size===x.codes.length&&typeof x.kg==="string"&&/^\d{1,5}(\.\d{1,3})?$/.test(x.kg)&&Number(x.kg)>0);
 return {codes:x.codes,refs:x.refs.slice().sort(),n:x.n,kg:x.kg}
}
function mergeEMS(arr,r){
 const a=arr.find(x=>x.codes.some(c=>r.codes.includes(c))||x.refs.some(t=>r.refs.includes(t)));
 if(!a){arr.push(r);return 1}
 return JSON.stringify(a)===JSON.stringify(r)?0:-1
}
    const terms=new Map(Object.entries({
      "草莓小猫吐司":"いちご猫トースト","香草巧克力瑞士卷":"バニラチョコロール",
      "睡觉波点猫":"お昼寝ドット猫","鸡蛋":"たまご","鸡蛋猫爪":"たまごの猫の肉球",
      "小猫":"子猫","瑞士卷":"ロールケーキ","香草":"バニラ","猫爪":"猫の肉球",
      "黄油泥":"バタースライム","糯奶油泥":"もちもちクリームスライム",
      "蓬松奶油泥":"ふわふわクリームスライム","绵密泥":"きめ細かいスライム",
      "芝士片吐司":"スライスチーズトースト","兔兔毛巾":"うさぎタオル",
      "苹果QQ吐司":"りんごのもちもちトースト","芝士猫头":"チーズねこフェイス",
      "车轮饼":"今川焼き","煎蛋牛角包":"目玉焼きクロワッサン",
      "抹茶长熊头":"抹茶の長いくまフェイス","抹茶馍片":"抹茶のスライス蒸しパン",
      "限定":"限定","限量":"数量限定","裹绒款":"起毛タイプ","裹绒":"起毛",
      "碎碎大仙贝":"サクサクの大きなおせんべい","吐司":"トースト",
      "奶油泥":"クリームスライム","草莓":"いちご","抹茶":"抹茶","芝士":"チーズ",
      "巧克力":"チョコレート","苹果":"りんご","牛角包":"クロワッサン",
      "面包":"パン","蛋糕":"ケーキ","奶油":"クリーム","兔兔":"うさぎ",
      "猫头":"ねこフェイス","熊头":"くまフェイス","捏捏":"スクイーズ"
    }));
    // 2つの入力に共通の翻訳処理。先に個人用語を確保し、その隙間だけ標準辞書で訳す。
    const clean=t=>t.normalize("NFKC").replace(/[【】\s]/g,"").replace(/[-—–]/g,"・").replace(/\(/g,"（").replace(/\)/g,"）");
    // 「泥」を単独で優先しても、前半の素材名を訳せるようにする。
    for(const [zh,jp] of Object.entries({"黄油":"バター","糯奶油":"もちもちクリーム","蓬松奶油":"ふわふわクリーム","绵密":"きめ細かい"})) terms.set(zh,jp);
    const examples="泥＝泥";
    function dictionary(text){
      const mine=new Map();
      for(const [n,line] of text.split(/\r?\n/).entries()){
        if(!line.trim())continue;
        const pair=line.split(/[=＝]/);
        const key=clean(pair[0]);
        if(pair.length!==2||!key||!pair[1].trim()||mine.has(key))
          throw Error((n+1)+"行目の書式か重複を確認してね。中国語=日本語");
        mine.set(key,pair[1].trim());
      }
      return mine;
    }
    function translate(title,mine){
      const src=clean(title),slots=[],used=new Set();
      let jp="",unknown=false,hit=false;
      for(const dict of [mine.userTerms||new Map(),mine,terms]){
        for(const k of [...dict.keys()].sort((a,b)=>b.length-a.length)){
          for(let pos=src.indexOf(k);pos>=0;pos=src.indexOf(k,pos+1)){
            if(slots.slice(pos,pos+k.length).some(Boolean))continue;
            slots[pos]={word:dict.get(k),length:k.length};
            for(let n=1;n<k.length;n++)slots[pos+n]=true;
            if(dict===mine||dict===mine.userTerms)used.add(k);
          }
        }
      }
      for(let i=0;i<src.length;){
        if(slots[i]){jp+=slots[i].word;i+=slots[i].length;hit=true}
        else{if(/[\u3400-\u9fff]/.test(src[i]))unknown=true;jp+=src[i++]}
      }
      const label=(!hit?"辞書未登録":unknown?"一部原文":"試訳")+(used.size?" · 私の用語集 "+[...used].join(" / "):"");
      return {jp:hit?jp:"",label,used:used.size};
    }

function nameOf(t,myTerms){const v=translate(t,myTerms);return (v.jp||t)+(v.label.includes("原文")?"（一部原文）":v.jp?"":"（原文）")}
const state=["配達済み","集荷済み","配達中","輸送中","集荷待ち","発送済み","発送待ち","引受済み","返送済み","未確認"];
const wh=["状態不明","入庫表示","申請可","保留"];
const now=Date.now(),day=86400000;
const mask=n=>"••••"+n.slice(-4);
const yen=n=>(n/100).toFixed(2)+"元";
const num=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max;
const no=x=>typeof x==="string"&&/^[A-Z0-9][A-Z0-9-]{7,39}$/.test(x)&&(x.match(/\d/g)||[]).length>=7;
const oid=x=>typeof x==="string"&&/^\d{8,25}$/.test(x);
function require11(ok){if(!ok)throw Error("形式が違います。ScriptableのTextの項目に「JavaScriptの結果」を指定してね。")}
function goods(a){
 require11(Array.isArray(a)&&a.length<=100);
 return a.map(g=>{
   require11(Array.isArray(g)&&g.length===4&&typeof g[0]==="string"&&g[0].trim()&&g[0].length<=160&&typeof g[1]==="string"&&g[1].length<=100&&num(g[2],99999999)&&num(g[3],9999)&&g[3]>0);
   return [g[0],g[1],g[2],g[3]];
 });
}
// Checkout totals are integer fen. Keep the original goods untouched for shipment matching.
function checkoutTotals(data,gross){
 const {paid,freight,off}=data||{};
 if(![paid,freight,off].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999999999)||
    off>gross||gross-off+freight!==paid)throw Error("商品代・割引・送料・実付款を照合できません。注文詳細を確認してね。変更なし");
 return {paid,freight,off};
}
function allocateCheckout(data,lines){
 const amounts=lines.map(l=>l[2]*l[3]),gross=amounts.reduce((a,b)=>a+b,0);
 const totals=checkoutTotals(data,gross),den=BigInt(gross||1);
 const parts=amounts.map((value,i)=>{
  const n=BigInt(value)*BigInt(totals.off);
  return {i,cut:Number(n/den),rem:Number(n%den)};
 });
 const left=totals.off-parts.reduce((s,p)=>s+p.cut,0);
 // Largest remainder, tie-broken in the original registration order.
 const byRemainder=[...parts].sort((a,b)=>Number(b.rem-a.rem)||a.i-b.i);
 for(let i=0;i<left;i++)byRemainder[i].cut++;
 return {...totals,shares:parts.map(p=>p.cut)};
}
function lineCost(order,i,n){
 const [,,unit,q]=order.lines[i],cut=order.checkout?.shares[i]||0;
 return Math.round((unit*q-cut)*n/q);
}
function unitPrice(order,i,a){
 const q=order.lines[i][3],kept=q-(a?.refund||0)-(a?.cancel||0);
 const net=lineCost(order,i,kept)-(a?.discount||0);
 if(net<0)throw Error("一部返金が割引後の商品代を超えています。変更なし");
 return String(kept?net/(kept*100):lineCost(order,i,q)/(q*100));
}
function cleanShop16(v){
 if(typeof v!=="string"||v.length>140)return "";
 const n=v.normalize("NFC").replace(/[\u200b\u200e\u200f\ufeff]/g,"").replace(/\s+/g," ").trim()
 .replace(/^(?:店铺名称|店铺名|店铺|商家名称|商家|卖家名称|卖家|工作室名称|工作室名|ショップ名|スタジオ名)\s*[:：]\s*/,"")
 .replace(/^[🏪🏬]\s*/u,"").replace(/\s*[›»〉>》→]+\s*$/,"").trim();
 const k=n.normalize("NFKC");
 if(!n||n.length>70||!/[a-z\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/i.test(k)||/[<>@¥￥…【】\u202a-\u202e\u2066-\u2069]/.test(n)||/\.{3}|https?:|www\.|(?:\d[+ ().-]*){7}|地址|物流|运单|订单|收货|收件|联系|卖家留言|手机|电话|客服|收款|商品金额|实付款|已发货|已签收|退款|快递|付款|待发货|发货时间|查看|进入店铺|进店|推荐|猜你喜欢|你可能|更多商品|关注|包裹|优惠|销量|已售|邮编|省.{1,10}市|区.{1,12}街|^店铺名称$|^店铺$|^商家$|^卖家$|^微店$|^shop$|^studio$|^工作室$/i.test(k))return "";
 return n
}
function validate(d){
 require11(d&&d.v===12);
 if(d.kind==="W"){
   require11(Array.isArray(d.items)&&d.items.length&&d.items.length<=500);
   const seen=new Set();
   const items=d.items.map(x=>{
     require11(no(x.no)&&!seen.has(x.no)&&num(x.state,3)&&typeof x.kg==="string"&&/^\d{1,6}(\.\d{1,6})?$/.test(x.kg)&&Number(x.kg)>0&&typeof x.time==="string"&&/^[0-9年日月 /:.-]{0,28}$/.test(x.time));
     seen.add(x.no);return {no:x.no,kg:x.kg,time:x.time,state:x.state};
   });
   return {kind:"W",items,skipped:num(d.skipped,9999)?d.skipped:0};
 }
 if(d.kind==="O"){
   require11(oid(d.id)&&(d.no===""||no(d.no))&&num(d.units,999999)&&num(d.less,99999999999999));
   const active=goods(d.goods);
   require11(Array.isArray(d.lines)&&d.lines.length>0&&d.lines.length<=100);
   const lines=goods(d.lines.map(x=>x.slice(0,4))).map((g,i)=>{require11(d.lines[i].length===6);
     const [, , , ,url,status]=d.lines[i];
     require11(num(status,2)&&typeof url==="string"&&url.length<=450);
     const safe=safeImg(url);
     return [...g,safe?url:"",status];
   });
   const excluded=lines.filter(x=>x[5]===2);
   require11(JSON.stringify(active)===JSON.stringify(lines.filter(x=>x[5]!==2).map(x=>x.slice(0,4)))&&
     d.units===excluded.reduce((n,x)=>n+x[3],0)&&d.less===excluded.reduce((n,x)=>n+x[2]*x[3],0)&&
     d.original===lines.reduce((n,x)=>n+x[2]*x[3],0));
   return {kind:"O",...(d.checkout!=null?{checkout:checkoutTotals(d.checkout,d.original)}:{}),shop:d.shopMany===true?"":cleanShop16(d.shop),shopMany:d.shopMany===true,id:d.id,no:d.no,goods:active,units:d.units,less:d.less,lines};
 }
 require11(d.kind==="S"&&no(d.no)&&(d.id===""||oid(d.id))&&num(d.state,9)&&Array.isArray(d.goods)&&d.goods.length);
 const pictures=Array.isArray(d.pictures)&&d.pictures.length===d.goods.length?d.pictures.map(x=>safeImg(x)?x:""):[];
 return {kind:"S",no:d.no,id:d.id,state:d.state,goods:goods(d.goods),pictures};
}
const norm=t=>t.normalize("NFKC").replace(/\s/g,"");
const bag=x=>JSON.stringify(x.goods.map(([t,p,u,q])=>JSON.stringify([norm(t),norm(p),u,q])).sort());
function safeImg(u){
 if(typeof u!=="string"||u.length>450||/[\r\n]/.test(u))return false;
 const m=u.match(/^https:\/\/(?:[a-z0-9-]+\.)*geilicdn\.com\/((?:[a-z0-9_-][a-z0-9_.-]*\/)*([a-z0-9_.-]{1,240}))$/i);
 if(!m||/placeholder|default[_-]?img|loading\.|blank\.|transparent\.|avatar|qrcode/i.test(m[1]))return false;
 if(/^[a-z0-9_-][a-z0-9_.-]{11,}$/i.test(m[2])&&/\d{5}/.test(m[2])&&!/\.(html?|js|css|json|svg|php|xml)$/i.test(m[2]))return true;
 return /^(?:pcitem|item)[a-z0-9_.-]+$/i.test(m[2])||/\.(?:jpe?g|png|webp|avif)$/i.test(m[2])||/[_-]\d{2,5}_\d{2,5}$/.test(m[2])||/^(?:wdpic|wdseller|wditem|weidian)[a-z0-9_.-]{8,}$/i.test(m[2])||/^[a-f0-9-]{24,}$/i.test(m[2])
}
function terms17(db){
 const m=dictionary(examples);m.userTerms=new Map();
 for(const {zh,ja} of db.user||[]){if(zh&&ja&&clean(zh))m.userTerms.set(clean(zh),ja)}
 return m
}
function empty(){return {o:[],s:[],w:[],ems:[],links:{},owners:{},rev:0}}
const copy=x=>JSON.parse(JSON.stringify(x)),normNo=t=>String(t||'').toUpperCase().replace(/[\s-]/g,'');
function inspect(db,user){db=copy(db||empty());db.user=user;recalc(db);return db.list}
function apply(snapshot,packets,date,images={},join=null){
 let edit=join?.action?join:null;if(edit)join=null;
 const db=copy(snapshot.db||empty()),lens=copy(snapshot.lens||[]),pkgs=copy(snapshot.pkgs||[]),old=new Set(db.o.map(o=>o.id)),messages=[];
 for(const r of lens)if(r.state==='キャンセル')r.state='返金待ち';
 const hold=t=>{throw Error(t+'。変更なし')};
 if(!Array.isArray(packets)||(!packets.length&&!join&&!edit)||packets.length>1000)hold('件数を確認してください');
 const repriced=new Set();
 for(const p of packets){
  if(p?.v!==12||!['O','W','I','S'].includes(p.kind))hold('読み取り保留。全件が表示されているか確認してください');
  if(p.kind==='I'){
   const r=cleanEMS(p),n=mergeEMS(db.ems,r);
   if(n<0)hold('国際発送の番号または明細が前回と異なります');
   messages.push(n?'国際発送を受信':'国際発送は登録済み');continue
  }
  const d=validate(p),warning=check17(db,d);
  if(warning)hold(warning);
  if(d.kind==='O'||d.kind==='S'){
   if(d.no&&(d.no===d.id||/^0+$/.test(d.no)))hold('パケットIDが注文番号と同じか無効です');
   if(d.id&&d.no&&db.manual?.[d.id]){
    if(db.manual[d.id]!==d.no)hold('手入力とスキャンのパケットIDが異なります。明細で確認してください');
    delete db.manual[d.id]
   }
  }
  if(d.kind==='O'){
   const prev=db.o.find(o=>o.id===d.id);
   if(prev){
    const rest=d.lines.slice();
    d.lines=prev.lines.map(x=>{
      const match=y=>JSON.stringify(x.slice(0,4))===JSON.stringify(y.slice(0,4));
      let i=rest.findIndex(y=>match(y)&&x[4]===y[4]&&x[5]===y[5]);
      if(i<0)i=rest.findIndex(match);
      if(i<0)hold('商品が一致しません');
      return rest.splice(i,1)[0]
    })
   }else if(lens.some(x=>x.orderId===d.id))hold('同じ注文番号がすでにあります');
   if(!d.checkout&&prev?.checkout)d.checkout=prev.checkout;
   if(d.checkout){
    d.checkout=allocateCheckout(d.checkout,d.lines);
    if((prev?.checkout?.off||0)!==d.checkout.off){
     repriced.add(d.id);
     if(prev)prev.lines.forEach((line,i)=>{
      const row=lens.find(r=>r.id===db.links[d.id]?.[i]);
      const adj=db.adjust?.[d.id+':'+i];
      if(!row||row.orderId!==d.id||!String(row.price??'').trim()||
         Number(row.qty)!==(line[3]-(adj?.refund||0)-(adj?.cancel||0)||line[3])||
         Math.abs(Number(row.price)-Number(unitPrice(prev,i,adj)))>1e-8||!Number.isFinite(Number(row.price)))
        hold('登録済みの単価・数量に手動変更または欠落があります。商品を確認してね');
     });
    }
   }
  }
  messages.push(update16(db,d))
 }
 if(edit){
  const o=db.o.find(x=>x.id===edit.id);
  if(!o||edit.rev!==db.rev)hold("注文を開き直してください");
  const k=pkgs.find(x=>x.id===db.owners[o.id]);
  if(k&&(k.intl||k.autoEMS||k.track!==k.autoTrack||k.items.some(x=>x.receivedQty||x.openingHold)))hold("箱分け済みのため要確認");
  if(edit.action==='packet'){
   const n=edit.no.normalize("NFKC").trim().toUpperCase();
   if(n&&(!no(n)||db.o.some(x=>x.id===n)||/^0+$/.test(n)))hold("パケットID全桁を確認してください");
   if(o.no&&n!==o.no||db.s.some(x=>x.no!==n&&(x.parts||[x]).some(y=>y.id===o.id)))hold("読み取り済みの配送番号と異なります");
   if(k&&n!==k.track&&k.shots?.length)hold("倉庫写真のある荷物を確認してください");
   db.manual??={};delete db.manual[o.id];if(n)db.manual[o.id]=n;
   edit.no=n;
  }else if(edit.action==='adjust'||edit.action==='settle'){
   if(!Number.isInteger(+edit.i)||!o.lines[edit.i])hold('商品が見つかりません');
   const r=lens.find(item=>item.id===db.links[o.id]?.[edit.i]);
   if(!r||r.intl||r.state==='到着済み')hold('到着済み・発送済み、または商品が見つかりません');
   if(edit.action==='settle'){
    const previous=db.adjust?.[o.id+":"+edit.i]||(r.state==='返金待ち'?{cancel:o.lines[edit.i][3],refund:0,discount:0}:null);
    if(!previous?.cancel||!['paid','withdraw'].includes(edit.result))hold('返金待ちの状態を確認してください');
    edit={...edit,cancel:0,refund:previous.refund+(edit.result==='paid'?previous.cancel:0),discount:previous.discount};
   }
   const line=o.lines[edit.i];
   if(!line||!num(edit.refund,line[3])||!num(edit.cancel,line[3]-edit.refund)||!num(edit.discount,lineCost(o,edit.i,line[3]-edit.refund-edit.cancel)))hold("点数または返金額を確認してください");
   db.adjust??={};db.adjust[o.id+":"+edit.i]={refund:edit.refund,cancel:edit.cancel,discount:edit.discount,scan:line[5]};
  }else hold("操作を確認してください");
 }
 if(join){
  const ship=db.s.find(x=>x.no===join.no);
  if(!ship||join.ids.length<2||new Set(join.ids).size!==join.ids.length)hold('同梱の注文を2件以上選んでください');
  if((ship.parts||[ship]).some(x=>x.id&&!join.ids.includes(x.id)))hold('この配送には選択外の注文番号があります。微店の配送詳細を確認してください');
  db.confirmed=db.confirmed||{};
  for(const id of join.ids){
   const o=db.o.find(o=>o.id===id);
   if(!o?.goods.length||o.no&&o.no!==ship.no||db.confirmed[id]&&db.confirmed[id]!==ship.no)hold('追跡番号を確認してください');
   db.confirmed[id]=ship.no
  }
 }
 db.user=snapshot.gloss||[];recalc(db);delete db.user;
 if(edit?.action==='packet'&&edit.no){
  const row=db.list.find(x=>x.id===edit.id);
  if((row.link||row.parcel)?.no!==edit.no)hold("別ショップ・配送明細の相違、または対象外の注文です");
 }
 if(join&&join.ids.some(id=>{
  const o=db.list.find(x=>x.id===id),info=o.link||o.parcel;
  return info?.no!==join.no||info.orders!==join.ids.length
 }))hold('配送の明細や注文番号が一致しません');
 const pending=[],wanted=new Map(),add=[];
 for(const o of db.list){
  const source=db.o.find(row=>row.id===o.id);
  const ids=db.links[o.id]||(db.links[o.id]=[]);
  const rows=o.lines.map((x,i)=>{
   const id=ids[i]||('wd-'+o.id+'-'+i);
   let r=lens.find(p=>p.id===id);
   if(!ids[i]){
    if(r)hold('商品IDの重複');
    ids[i]=id;
    r={id,orderId:o.id,shop:o.studio||'',name:x.cn,jp:x.jp,texture:x.spec,textureJP:userText(x.spec,snapshot.gloss),original:x.cn,translation:x.jp,price:String(x.u/100),qty:String(x.q),weight:'',date,state:x.f===2?'返金済み':'購入済み',memo:'微店',track:'',intl:'',photo:'',source:''};
    add.push(r);lens.push(r)
   }
   if(!r)return null;
   if(!r.shop&&o.studio)r.shop=o.studio;
   if(!r.photo&&x.url&&Object.hasOwn(images,x.url))r.photo=images[x.url];
   if(x.url&&!r.photo)pending.push([id,x.url]);
   const key=o.id+":"+i;
   let a=db.adjust?.[key];
   if(a&&x.f===2&&a.scan!==2){delete db.adjust[key];a=null}
   if((a||x.f===2)&&!r.intl){
    const q=a?x.q-a.refund-a.cancel:0;
    r.qty=String(q||x.q);
    r.state=q?'購入済み':a?.cancel?'返金待ち':'返金済み';
    r.price=unitPrice(source,i,a);
    if(a&&!a.refund&&!a.cancel&&!a.discount&&x.f!==2)delete db.adjust[key];
   }
   if(repriced.has(o.id)){
    r.price=unitPrice(source,i,a);
    for(const box of pkgs)for(const item of box.items||[])if(item.lensId===id)item.price=r.price;
   }
   if(!r.intl&&r.track&&pkgs.some(k=>k.id===db.owners[o.id]&&k.track===r.track&&k.autoTrack===k.track&&!k.intl)&&o.link?.no!==r.track&&edit?.action==='packet'&&o.id===edit.id)r.track='';

   return r
  });
  const link=o.link,live=rows.filter((r,i)=>r&&!['返金済み','返金待ち'].includes(r.state));
  if(!link?.inbound||!live.length||rows.some(r=>!r))continue;
  if(live.some(r=>r.track&&r.track!==link.no))continue;
  wanted.set(o.id,{link,live});
 }
 if(add.length){lens.splice(lens.length-add.length);lens.unshift(...add)}
 // One parcel per complete tracking number, one owner entry per order.
 const inactive=new Set(db.list.filter(o=>db.links[o.id].every(id=>lens.some(r=>r.id===id&&['返金済み','返金待ち'].includes(r.state)))).map(o=>o.id));
 const parcels=new Map(),verified=new Set();
 for(const [id,{link,live}] of wanted){
  if(!parcels.has(link.no))parcels.set(link.no,{link,ids:[],live:[]});
  const g=parcels.get(link.no);g.ids.push(id);g.live.push(...live);
 }
 for(const key of new Set(Object.values(db.owners))){
  const k=pkgs.find(x=>x.id===key);
  if(!k||k.intl||k.track!==k.autoTrack)continue;
  const ids=Object.keys(db.owners).filter(id=>db.owners[id]===key);
  const g=parcels.get(k.track);
  if(g){for(const id of ids)if(!g.ids.includes(id)&&edit?.action==="packet"&&id===edit.id){delete db.owners[id];k.items=k.items.filter(it=>!db.links[id].includes(it.lensId))}continue}
  if(k.shots?.length||k.items.some(it=>it.receivedQty||it.openingHold||!ids.some(id=>db.links[id]?.includes(it.lensId))))continue;
  if(db.list.some(o=>ids.includes(o.id)&&o.why.includes("同梱の注文番号"))||
     db.s.some(s=>s.no===k.track&&s.parts?.length>1&&s.parts.some(x=>x.id&&!db.o.some(o=>o.id===x.id))))continue;
  pkgs.splice(pkgs.indexOf(k),1);
  for(const id of ids){
   delete db.owners[id];
   for(const r of lens)if(db.links[id]?.includes(r.id)&&r.track===k.track&&!r.intl)r.track=''
  }
 }
 for(const [no,{link,live,ids}] of parcels){
  const shops=new Set(live.map(r=>String(r.shop||'').normalize('NFKC').trim()));
  if(shops.size>1||(!live[0]?.shop&&ids.length>1)){messages.push('同じ番号のショップを確認してください');continue}
  const hits=pkgs.filter(k=>normNo(k.track)===normNo(no));
  let k=hits[0];
  const owned=k?Object.keys(db.owners).filter(id=>db.owners[id]===k.id):[];
  const removed=owned.filter(id=>!ids.includes(id)&&inactive.has(id));
  const allowed=new Set([...ids,...removed].flatMap(id=>db.links[id]));
  if(ids.length!==db.list.filter(o=>o.link?.no===no&&!inactive.has(o.id)).length||hits.length>1||ids.some(id=>db.owners[id]&&db.owners[id]!==k?.id)||
    (k&&(!owned.length||k.track!==no||k.autoTrack!==no||k.intl||k.autoEMS||owned.some(id=>!ids.includes(id)&&!removed.includes(id))||
     k.items.some(it=>!allowed.has(it.lensId)||it.receivedQty||it.openingHold)))||
    live.some(r=>r.intl)||lens.some(r=>!allowed.has(r.id)&&normNo(r.track)===normNo(no))){
    messages.push('箱分け済み・手動変更または明細を確認');continue
  }
  if(!k){
   k={id:'wdp-'+no,track:no,autoTrack:no,intl:'',carrier:'',status:'入庫済み',shipped:'',items:[],shots:[],created:date};
   if(pkgs.some(p=>p.id===k.id))continue;
   pkgs.unshift(k)
  }
  for(const id of removed)delete db.owners[id];
  for(const id of ids)db.owners[id]=k.id;
  for(const r of lens)if(allowed.has(r.id)&&!live.includes(r)&&r.track===no&&!r.intl)r.track='';
  k.kg=link.kg;
  k.items=live.map(r=>{r.track=no;const prior=k.items.find(i=>i.lensId===r.id);return prior?{...prior,qty:r.qty,price:r.price}:{lensId:r.id,name:r.name,jp:r.jp,price:r.price,spec:r.texture,qty:r.qty,img:''}});
  verified.add(k);
 }
 if(edit){
   const row=db.list.find(x=>x.id===edit.id);
   if(row.link?.inbound&&!inactive.has(row.id)&&![...verified].some(k=>k.track===row.link.no))hold("入庫明細と照合できません");
   if(pkgs.some(k=>k.items.some(it=>db.links[row.id].includes(it.lensId)&&(!wanted.get(row.id)?.live.some(r=>r.id===it.lensId)||k.track!==row.link?.no))))hold("箱の明細を確認してください");
 }
 if(join&&db.list.some(o=>join.ids.includes(o.id)&&o.link?.inbound)&&!Array.from(verified).some(k=>k.track===join.no))hold('箱分け済み、または手動の変更があります');
 for(const b of db.ems){
  const group=b.refs.map(n=>pkgs.filter(k=>k.track===n));
  if(group.some(a=>a.length!==1)){messages.push('国際発送は全荷物の照合待ち');continue}
  const members=group.map(a=>a[0]),intl=b.codes[0];
  if(members.every(k=>k.intl===intl&&k.autoEMS))continue;
  if(members.some(k=>k.intl||k.autoEMS||!k.items.length||!k.kg||!k.autoTrack||!verified.has(k))||pkgs.some(k=>b.codes.includes(k.intl))||lens.some(r=>b.codes.includes(r.intl))){
   messages.push('既存の箱または手動変更を保持・要確認');continue
  }
  for(const k of members){
   k.intl=intl;k.autoEMS=b.codes;k.chargeKg=b.kg;k.status='国際輸送中';
   for(const r of lens)if(k.items.some(i=>i.lensId===r.id))r.intl=intl
  }
  messages.push('国際輸送中へ移動・'+b.codes.length+'番号を1箱に保存')
 }
 for(const o of db.list)if(!o.link?.inbound||!db.owners[o.id]||!pkgs.some(k=>k.id===db.owners[o.id]))messages.push(mask(o.id)+'　'+(o.link?.inbound?'手動編集または明細を確認':o.why));
 db.rev++;delete db.list;
 return {db,lens,pkgs,pending,messages}
}
// Match original spans once, so a translated word cannot trigger another replacement.
function userText(value,G=[]){
 const src=String(value||''), spans=[];
 for(const {zh,ja} of G.filter(g=>g.zh&&g.ja).sort((a,b)=>b.zh.length-a.zh.length)){
  for(let at=src.indexOf(zh);at>=0;at=src.indexOf(zh,at+1)){
   if(spans.slice(at,at+zh.length).some(Boolean))continue;
   for(let j=1;j<zh.length;j++)spans[at+j]=true;
   spans[at]={ja,length:zh.length}
  }
 }
 if(!spans.length)return '';
 let result='';
 for(let i=0;i<src.length;){
  const match=spans[i];
  if(match){result+=match.ja;i+=match.length}else result+=src[i++]
 }
 return result
}
function userTitle(name,G){
 const mine=new Map();for(const g of G)if(g.zh&&g.ja&&clean(g.zh))mine.set(clean(g.zh),g.ja);
 const x=translate(String(name),mine);return x.used?x.jp+(x.label.startsWith('一部原文')?'（一部原文）':''):''
}
function shippingReport(raw,images,db){
 const p=raw||{};
 const names=[...new Set([p.shop,p.shopName,p.shop_name,p.storeName,p.store_name,p.shop?.name,p.shopInfo?.shopName,p.shopInfo?.name,p.seller?.shopName].map(cleanShop16).filter(Boolean))];
 const conflicting=!!p.shopMany||names.length>1;
 const shop=conflicting?'':names[0]||'';
 const id=oid(p.id)&&!/^0+$/.test(p.id)?p.id:'';
 const track=no(p.no)&&p.no!==p.id&&!/^0+$/.test(p.no)?p.no:'';
 let rows=[];
 try{rows=goods(p.goods)}catch{}
 const pics=Array.isArray(p.pictures)&&p.pictures.length===rows.length?p.pictures:[];
 const urls=rows.map((_,i)=>safeImg(pics[i])&&Object.hasOwn(images,pics[i])&&images[pics[i]]?pics[i]:'');
 const known=db.o.find(o=>o.id===id);
 const issues=[];
 if(!track)issues.push('パケットID');
 if(!rows.length)issues.push('商品名・単価・数量');
 if(!id)issues.push('注文番号');
 if(urls.some(x=>!x))issues.push('商品写真');
 if(conflicting)issues.push("ショップ名が複数");
 if(p.conflict||p.partial||p.truncated||p.hasMore||p.multiPackage||p.skipped||p.units||p.less||p.refunded||p.cancelled||p.state===8)issues.push('分割・返金・返品などの確認');
 if(!num(p.state,9))issues.push('配送状態');
 const savedShop=!conflicting&&!known?.shopWarn&&!known?.shopMany?cleanShop16(known?.shop):'';
 return {shop,id,track,rows,urls,known,issues,savedShop,conflicting}
}
function fromShipping(snapshot,p,images,date,review){
 const db=snapshot.db;
 if(p.kind!=='S'||p.v!==12||db.rev!==review.rev)throw Error('注文を開き直してください');
 const {shop,id,track,rows,urls,known,issues}=shippingReport(p,images,db);
 const label=shop||cleanShop16(review.shop);
 if(known||issues.length||!label||!['none','exclude'].includes(review.mode))throw Error('注文詳細と照合してください');
 if(!Array.isArray(review.counts)||review.counts.length!==rows.length)throw Error('点数を確認してください');
 let excluded=0;
 const lines=rows.map((r,i)=>{
  const count=review.counts[i];
  if(!num(count,r[3]))throw Error('返金待ちの点数が購入点数の範囲外です');
  excluded+=count;
  return [...r,urls[i],0]
 });
 if((review.mode==='none')!==(!excluded))throw Error('返金待ちの点数を確認してください');
 if(excluded===rows.reduce((v,r)=>v+r[3],0))throw Error('全点が返金待ちの場合は注文詳細から登録してください');
 const o={v:12,kind:'O',id,shop:label,no:'',goods:rows,lines,units:0,less:0,original:rows.reduce((v,r)=>v+r[2]*r[3],0)};
 const adjust={...db.adjust};
 review.counts.forEach((n,i)=>{if(n)adjust[id+':'+i]={refund:0,cancel:n,discount:0,scan:0}});
 const out=apply({...snapshot,db:{...db,adjust}},[o,p],date,images);
 const row=inspect(out.db,snapshot.gloss).find(x=>x.id===id);
 if((row.link||row.parcel)?.no!==track||row.link?.inbound&&!out.db.owners[id])throw Error('配送番号や同梱の明細が一致しません。注文詳細を確認してください');
 return out
}
return {apply,inspect,empty,allocateCheckout,lineCost,safeImg,userText,userTitle,shippingReport,fromShipping}
})();
