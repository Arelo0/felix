// The gallery references P1 records. Only direct imports own an image here.
function checkedLibrary(v,pattern,lazy){
 const hash=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
 if(!Array.isArray(v.items)||!['trash','favorites'].every(k=>Array.isArray(v[k])&&v[k].every(hash)))throw Error('写真庫の形式が不正です');
 const items=v.items.map(({id,name,date,src})=>{
  if(!hash(id)||typeof name!=='string'||typeof date!=='string'||typeof src!=='string'||!(pattern.test(src)||lazy(src)))throw Error('写真庫の画像が不正です');
  return {id,name,date,src}
 });
 return {items,trash:v.trash,favorites:v.favorites,rev:crypto.randomUUID()}
}
function installLibrary({journalHeader,$,esc,ic,ICONS,today,toast,ask,openM,closeM,zOpen,go,saveFile,get,sharedWrite,lazyImageId,readSharedBlob,sharedImagePattern,d2b,V,AFTER,photoAtelier,p1Capacity,readReceiptOriginal,products,stock,storedShared,refreshProducts}){
 Object.assign(ICONS,{
  album:'<rect x="5" y="6" width="16" height="15" rx="3"/><path d="M2 16V6a3 3 0 0 1 3-3h12M6 18l4-4 3 3 3-4 5 5"/><circle cx="10" cy="10.5" r="1"/>',
  note:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  findPic:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  tunePic:'<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
  likePic:'<path d="M12 21C10 19 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-8 11-10 13Z"/>'
 });
 const tabs=['すべて','商品写真','注文','Atelier','お気に入り','未分類','最近削除'];
 const button=(act,label,extra='')=>'<button type="button" data-lib="'+act+'" '+extra+'>'+label+'</button>';
 const prior=AFTER.photo;
 let incoming;
 AFTER.photo=(...args)=>{prior?.(...args);if(incoming){const files=incoming;incoming=null;photoAtelier.addPhotos(files).catch(()=>toast('写真を読み込めませんでした'))}};
 const cache=new Map();
 async function digest(blob){
  const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
 }
 const original=src=>lazyImageId(src)?readSharedBlob(lazyImageId(src)):d2b(src);
 const day=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d/.test(d)?d.slice(0,10):d&&Number.isFinite(+new Date(d))?new Date(+new Date(d)-new Date(d).getTimezoneOffset()*60000).toISOString().slice(0,10):'';
 const norm=s=>String(s||'').normalize('NFKC').toLowerCase().trim();
 V.library=()=>'<section id="lib" class="paper-chapter purchasePaper"><div class="paper-body">'+
 '<section class="lens-sticky floralHeader" aria-label="Photo Library">'+journalHeader('Photo Library')+'<div class="libHead">'+
 '<div class="libSearch"><label>'+ic('findPic')+'<input id="libQ" type="search" placeholder="写真を検索" aria-label="商品名・スタジオ・注文番号・日付"></label>'+
 button('filter',ic('tunePic'),'aria-label="絞り込み"')+button('select','選択')+'</div>'+
 '<div id="libFilter" hidden><label>日付<input type="date" id="libDay"></label><label>スタジオ<select id="libStudio"><option value="">すべて</option></select></label>'+button('reset','解除')+'</div>'+
 '<div class="libTabs">'+tabs.map((v,i)=>button('tab',v,'data-i="'+i+'"')).join('')+'</div>'+
 '<div class="libBar"><span id="libCount" role="status">端末内を確認中…</span>'+button('sort','新しい順 ↓')+button('add','＋','aria-label="写真を追加"')+'<input hidden type="file" id="libFile" accept="image/*" multiple></div></div>'+
 '</section><div id="libScroll" class="lens-scroll"></div><div id="libTools" hidden></div></div></section>';
 AFTER.library=()=>{
  const root=$('lib'),scroll=$('libScroll'),q=$('libQ'),date=$('libDay'),studio=$('libStudio'),file=$('libFile'),tools=$('libTools');
  const rows=new Map(),selected=new Set(),urls=new Map();
  let state,tab=0,desc=true,select=false,busy=false,ready=false,missing=0;
  const watcher=new MutationObserver(()=>{if(!root.isConnected){cancelPress();watcher.disconnect();urls.forEach(u=>URL.revokeObjectURL(u));urls.clear();observer.disconnect()}});
  watcher.observe($('view'),{childList:true});
  const observer=new IntersectionObserver(async entries=>{
   for(const e of entries)if(e.isIntersecting){
    const im=e.target;observer.unobserve(im);
    try{
     const row=rows.get(im.dataset.project);
     if(!urls.has(row.id)){
      const b=await row.read();if(!im.isConnected||!b)continue;
      if(!urls.has(row.id))urls.set(row.id,URL.createObjectURL(b))
     }
     im.src=urls.get(row.id)
    }catch{im.alt='読込エラー'}
   }
  },{root:scroll,rootMargin:'180px'});
  const find=k=>root.querySelector('[data-lib="'+k+'"]');
  let favorites,trash,owned,ordered;
  function setLibrary(next){
   state=next;
   favorites=new Set(next.favorites);
   trash=new Set(next.trash);
   owned=new Map(next.items.map(x=>[x.id,x.src]))
  }
  const fav=id=>favorites.has(id),hidden=id=>trash.has(id);
  function add(id,src,kind,r,read){
   ordered=null;
   const name=r.jp||r.name||r.shop||tabs[kind],d=day(r.date||r.updated);
   if(!rows.has(id))rows.set(id,{id,src,read,name,types:new Set(),links:new Map(),shops:new Set(),dates:new Set(),date:d,terms:[]});
   const item=rows.get(id);
   if(kind===2)(item.sources??=[]).push({id:r.id,src,photo:r.photo,hasPhoto:!!r.photoId&&r.photoId!==id});
   item.types.add(kind);if(r.shop)item.shops.add(r.shop);
   if(d)item.dates.add(d);if(d>item.date)item.date=d;
   item.terms.push(norm([r.jp,r.name,r.shop,r.orderId,r.track,d].join(' ')));
   if(r.product)item.links.set(r.id,{name,shop:r.shop,date:d,order:r.orderId,variant:r.textureJP||r.texture})
  }
  async function tidyLibrary(){
   const start=await get('libraryTidySince1'),now=Date.now();
   if(!Number.isSafeInteger(start)||start<=0||now-start<30*86400000||missing||!root.isConnected)return;
   const expired=new Set();
   for(const item of state.items){
    const id=item.id,r=rows.get(id),at=state.trashAt?.[id];
    if(!Number.isSafeInteger(at)||at<start||now-at<30*86400000)continue;
    if(!hidden(id)||fav(id)||!r||r.types.size!==1||!r.types.has(5))continue;
    if(lazyImageId(item.src))expired.add(id)
   }
   if(!expired.size)return;
   const next=structuredClone(state);
   next.items=next.items.filter(r=>!expired.has(r.id));
   next.trash=next.trash.filter(id=>!expired.has(id));
   for(const id of expired)delete next.trashAt[id];
   next.rev=crypto.randomUUID();
   await sharedWrite([['library44',next]],[],false,{guardKey:'libraryTidySince1',guard:(roots,current)=>{
    const lib=roots.get('library44');
    return current===start&&root.isConnected&&!!state.rev&&lib?.rev===state.rev
   }});
   setLibrary(next);
   for(const id of expired)rows.delete(id);
   toast('写真庫の「最近削除」を'+expired.size+'枚整理しました')
  }
  async function load(){
   setLibrary(await get('library44')||{items:[],favorites:[],trash:[]});
   const local=new Map(),pending=new Map();
   async function identify(src){
    const key=lazyImageId(src);
    if(!key&&!sharedImagePattern.test(src))return;
    try{
     const ids=key?cache:local,token=key||src;
     if(ids.has(token))return ids.get(token);
     if(pending.has(token))return await pending.get(token);
     const work=Promise.resolve(original(src)).then(digest);
     pending.set(token,work);
     let id;
     try{id=await work}finally{pending.delete(token)}
     if(key&&ids.size>=10000)ids.delete(ids.keys().next().value);
     ids.set(token,id);
     return id
    }catch{missing++}
   }
   // Read at most six images at once. Commit results in source order to
   // preserve the first thumbnail, links and stable sort for identical dates.
   async function index(records,kind){
    for(let i=0;i<records.length;i+=6){
     if(!root.isConnected)return;
     const batch=records.slice(i,i+6);
     const ids=await Promise.all(batch.map(r=>identify(kind===5?r.src:r.photo)));
     const sources=kind===1?await Promise.all(batch.map(r=>identify(r.source))):[];
     for(let j=0;j<batch.length;j++){
      const r=batch[j],src=kind===5?r.src:r.photo;
      const rec=kind===1?{...r,product:true,photoId:ids[j]}:r;
      if(ids[j])add(ids[j],src,kind===5?5:1,rec,()=>original(src));
      if(sources[j])add(sources[j],r.source,2,rec,()=>original(r.source))
     }
     if(i%30===0&&rows.size&&root.isConnected)$('libCount').textContent='確認中　'+rows.size+'枚'
    }
   }
   await index(products(),1);
   await index(stock(),0); // inventory contributes photos but no order links
   await index(state.items,5);
   if(!root.isConnected)return;
   for(const p of await get('projectIndexV2')||[])for(const id of p.hashes||[]){
    if(/^[0-9a-f]{64}$/.test(id))add(id,'',3,p,()=>get('projectImageV2:'+id))
   }
   if(!root.isConnected)return;
   if(state.trash.length)try{await tidyLibrary()}catch{toast('写真の自動整理を見送りました')}
   if(!root.isConnected)return;
   for(const s of [...new Set([...rows.values()].flatMap(r=>[...r.shops]))].sort())studio.add(new Option(s,s));
   ready=true;render()
  }
  let visibleCount=0;
  function countLabel(){return '端末内　'+visibleCount+'枚'+(missing?' ・ 読込不可 '+missing+'枚':'')}
  function markTile(tile,on){
   const id=tile.dataset.id;
   if(on)selected.add(id);else selected.delete(id);
   tile.setAttribute('aria-pressed',String(on));tile.querySelector('b').textContent=on?'✓':''
  }
  function render(reset=false){
   if(!root.isConnected||!ready)return;
   const words=norm(q.value).split(/\s+/).filter(Boolean);
   if(!ordered||ordered.desc!==desc){
    const sorted=[...rows.values()].sort((a,b)=>(desc?-1:1)*a.date.localeCompare(b.date));
    ordered={desc,sorted}
   }
   const chosenDay=date.value,chosenShop=studio.value;
   const list=ordered.sorted.filter(r=>hidden(r.id)===(tab===6)&&
    (!tab||tab===6||(tab===4?fav(r.id):r.types.has(tab)))&&(!chosenDay||r.dates.has(chosenDay))&&
    (!chosenShop||r.shops.has(chosenShop))&&words.every(w=>r.terms.some(t=>t.includes(w))));

   const y=scroll.scrollTop;
   if(reset&&y)scroll.scrollTop=0;
   root.querySelectorAll('[data-i]').forEach(el=>el.setAttribute('aria-pressed',+el.dataset.i===tab));
   find('filter').setAttribute('aria-pressed',!!(date.value||studio.value));
   find('select').textContent=select?'完了':'選択';find('sort').textContent=desc?'新しい順 ↓':'古い順 ↑';
   visibleCount=list.length;$('libCount').textContent=countLabel();
   const eligible=tab===6?list.filter(disposable).length:0;
   let out=tab===6?'<p>注文原本は、関連する全商品に別の写真がある場合のみ完全削除できます。商品写真・作品・お気に入りは残ります。</p>'+
    (list.length&&!q.value&&!date.value&&!studio.value?button('purgeAll','すべて完全削除（'+eligible+'枚）','class="libDanger"'+(eligible?'':' disabled')):''):'',last;
   for(const r of list){
    if(last!==r.date){
     out+=(last!==undefined?'</div>':'')+'<h3>'+(r.date?r.date.replace(/-(\d\d)-(\d\d)/,(_,m,d)=>'年'+Number(m)+'月'+Number(d)+'日'):'日付なし')+'</h3><div class="libGrid">';last=r.date
    }
    const a='data-id="'+r.id+'"',on=selected.has(r.id);
    const reason=tab===6?protectedBy(r):'';
    out+='<div class="libTile">'+button('view','<img loading="lazy" alt="'+esc(r.name)+'" '+(r.src?'src="'+esc(r.src)+'"':'data-project="'+r.id+'"')+'>'+favoriteMark(r.id)+(reason?'<span style="position:absolute;left:3px;bottom:3px;font-size:10px;background:#fffcf1ed;color:#744c47;border-radius:7px;padding:2px 4px">'+reason+'</span>':'')+(select?'<b>'+(on?'✓':'')+'</b>':''),a+(select?' aria-pressed="'+on+'"':''))+
'</div>'
   }
   observer.disconnect();scroll.innerHTML=out+(list.length?'</div>':'<div class="libEmpty">'+ic('album')+'<strong>'+(tab===6?'最近削除した写真はありません':!rows.size?'まだ写真がありません':'該当する写真がありません')+'</strong>'+(tab===0&&!rows.size?'購入商品とAtelierの保存作品の写真がここに並びます。<br>'+button('add','＋ 写真を追加'):button('all','すべての写真へ'))+'</div>');
   scroll.querySelectorAll('[data-project]').forEach(im=>observer.observe(im));
   if(!reset&&y)scroll.scrollTop=y;
   updateTools()
  }
  function updateTools(){
   if(!selected.size&&tab===6)$('libCount').textContent=countLabel();
   tools.hidden=!select;tools.innerHTML='<span>'+selected.size+'枚</span>'+button('save','保存')+(tab===6?button('restore','元に戻す')+button('purge','選択して完全削除','class="libDanger"'):button('edit','写真加工')+button('trash','削除'));
   tools.querySelectorAll('button').forEach(b=>b.disabled=!selected.size);
   if(tab===6&&select){
    const n=[...selected].filter(id=>disposable(rows.get(id))).length;
    tools.querySelector('[data-lib="purge"]').disabled=!n;
    if(selected.size)$('libCount').textContent='削除可 '+n+'枚 ・ 保護 '+(selected.size-n)+'枚'
   }
  }
  async function write(change,removed,release){
   const next=structuredClone(state);change(next);
   const old=new Set(state.trash),at=Date.now();
   next.trashAt=Object.fromEntries(next.trash.map(id=>[id,old.has(id)?state.trashAt?.[id]:at]).filter(([,v])=>Number.isSafeInteger(v)));
   next.rev=crypto.randomUUID();
   const entries=[['library44',next]];
   if(release)entries.push(['lens',release.updated]);
   await sharedWrite(entries,[],false,{guardKey:removed?'projectIndexV2':undefined,guard:(roots,index)=>roots.get('library44')?.rev===state.rev&&(!removed||(
    !!state.rev&&root.isConnected&&
    (!release||(products()===release.base&&JSON.stringify(roots.get('lens'))===JSON.stringify(storedShared(release.stored))))&&!(index||[]).some(p=>p.hashes?.some(h=>removed.has(h)))
   ))});
   if(release)refreshProducts(release.base,release.updated);
   setLibrary(await get('library44'))
  }
  async function importPhotos(files){
   if(!files.length)return;
   const note=await p1Capacity(files.reduce((n,f)=>n+f.size,0)*2);
   if(note)return toast(note);
   const fresh=new Map(),restore=new Set();
   for(const f of files){
    if(!root.isConnected)return;
    const id=await digest(f);
    if(hidden(id))restore.add(id);
    else if(!rows.has(id)&&!fresh.has(id))fresh.set(id,{id,src:await readReceiptOriginal(f),name:f.name,date:today()})
   }
   if(!fresh.size&&!restore.size)return toast('すでに写真庫にあります');
   await write(s=>{s.items.push(...fresh.values());s.trash=s.trash.filter(id=>!restore.has(id))});
   for(const r of state.items)if(fresh.has(r.id))add(r.id,r.src,5,r,()=>original(r.src));
   resetAll();toast(fresh.size+'枚追加'+(restore.size?'・'+restore.size+'枚復元':'')+' ♡')
  }
  function resetAll(){q.value=date.value=studio.value='';tab=0;select=false;selected.clear();render(true)}
  function purchaseLink(r){
   if(!r.links.size)return '';
   const [first]=r.links.keys();
   return r.links.size===1
    ?button('product','購入商品へ','data-product="'+esc(first)+'"')
    :button('choose','購入商品へ（'+r.links.size+'件）')
  }
  function choosePurchase(r){
   const same=[...r.links.values()].every(p=>norm(p.name)===norm(r.name));
   const links=[...r.links].map(([id,p],i)=>{
    const meta=[p.date,p.shop,p.variant,p.order&&'注文 …'+String(p.order).slice(-6)].filter(Boolean);
    const label=[same?'':p.name,...meta].filter(Boolean).join(' ・ ');
    return button('product','<b>'+(i+1)+'</b><span>'+esc(label||'購入記録')+'</span>','data-product="'+esc(id)+'"')
   }).join('');
   openM('<div class="libChoose"><h3>購入記録を選択</h3>'+(same?'<strong>'+esc(r.name)+'</strong>':'')+links+button('back','写真に戻る')+'</div>');
   $('mbox').querySelector('.libChoose').onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    closeM();
    if(b.dataset.product)location.hash='lens/'+encodeURIComponent(b.dataset.product);
    else run(()=>detail(r))
   }
  }
  async function detail(r){
   const blob=await r.read();if(!root.isConnected||!blob)throw Error();
   if(!urls.has(r.id))urls.set(r.id,URL.createObjectURL(blob));
   const src=urls.get(r.id);
   openM('<div class="libDetail"><div class="libDetailBar">'+(tab===6?'':button('heart',ic('likePic'),'aria-label="お気に入り" aria-pressed="'+fav(r.id)+'"'))+button('close','閉じる')+'</div><img alt="拡大" src="'+src+'"><strong>'+esc(r.name)+'</strong><small>'+[...r.types].map(i=>tabs[i]).join(' ・ ')+'　'+esc(r.date)+'</small><div>'+button('save','保存')+(tab===6?button('restore','元に戻す')+(disposable(r)?button('purge','完全削除','class="libDanger"'):''):button('edit','写真加工')+button('trash','写真庫から削除'))+'</div>'+purchaseLink(r)+'</div>');
   $('mbox').querySelector('img').onclick=()=>zOpen(src);
   $('mbox').querySelector('.libDetail').onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.lib==='heart')return run(async()=>{
     await toggleFavorite(r.id);
     b.setAttribute('aria-pressed',fav(r.id))
    });
    if(b.dataset.lib==='choose')return choosePurchase(r);
    closeM();if(b.dataset.product)location.hash='lens/'+encodeURIComponent(b.dataset.product);
    else if(b.dataset.lib!=='close')run(()=>action(b.dataset.lib,[r]))
   }
  }
  function protectedBy(r){
   if(!r||!hidden(r.id))return '確認不可';
   if(fav(r.id))return 'お気に入り';
   if(r.types.has(1))return '商品写真';
   if(r.types.has(3))return '作品';
   if(r.types.has(2))return r.sources?.every(p=>p.hasPhoto)?'':'注文原本を保護';
   if(r.types.size!==1||!r.types.has(5)||owned.get(r.id)!==r.src)return '確認不可';
   return ''
  }
  function disposable(r){return !protectedBy(r)}
  async function purge(list){
   if(tab!==6||!list.length)return;
   const ids=new Set(),linked=new Map(),base=products(),verified=new Set();
   const stored=list.some(r=>disposable(r)&&r.sources)?await get('lens'):null;
   let originals=0;
   for(const r of list.filter(disposable)){
    try{
     if(await digest(await r.read())!==r.id)continue;
     if(r.sources){
      const sources=new Set(r.sources.map(p=>p.src));
      const matches=stored.filter(p=>sources.has(p.source));
      if(matches.length!==r.sources.length||matches.some(p=>!p.photo||!r.sources.some(x=>x.id===p.id&&x.src===p.source&&x.photo===p.photo)))continue;
      for(const p of matches){
       if(verified.has(p.photo))continue;
       const blob=await original(p.photo);
       if(!blob?.size||await digest(blob)===r.id)throw Error();
       const url=URL.createObjectURL(blob);
       try{const img=new Image();img.src=url;await img.decode()}finally{URL.revokeObjectURL(url)}
       verified.add(p.photo)
      }
      for(const p of matches)linked.set(p,p.source);
      originals++
     }
     ids.add(r.id)
    }catch{}
   }
   if(!ids.size)return toast('削除できる写真がありません。商品写真や原本の使用先を確認してね');
   const kept=list.length-ids.size;
   const notice=originals?' 注文原本'+originals+'枚は、関連する商品'+linked.size+'件の原本欄からも消えます。商品写真と記録は残ります。':'';
   if(!root.isConnected||!await ask(ids.size+'枚を完全に削除しますか？'+notice+' 元に戻せません。'+(kept?' 保護対象の'+kept+'枚は残ります。':''),'完全削除する')||!root.isConnected)return;
   const release=linked.size?{base,stored,updated:stored.map(p=>linked.has(p)?{...p,source:''}:p)}:null;
   await write(s=>{
    s.items=s.items.filter(x=>!ids.has(x.id));
    s.trash=s.trash.filter(h=>!ids.has(h))
   },ids,release);
   for(const h of ids){
    ordered=null;rows.delete(h);
    if(urls.has(h)){URL.revokeObjectURL(urls.get(h));urls.delete(h)}
   }
   selected.clear();select=false;render();toast(ids.size+'枚を完全削除しました'+(kept?' ・ '+kept+'枚を保護しました':''))
  }
  async function action(k,list){
   if(k==='purge')return purge(list);
   if(!list.length)return;
   const ids=list.map(r=>r.id);
   if(k==='trash'||k==='restore'){
    if(k==='trash'&&!await ask(list.length+'枚を「最近削除」に移しますか？\n購入商品や作品の写真はそのまま残ります。','移動する'))return;
    await write(s=>s.trash=k==='trash'?[...new Set([...s.trash,...ids])]:s.trash.filter(id=>!ids.includes(id)));
    selected.clear();select=false;render();return
   }
   if(k==='edit'){
    if(list.length+photoAtelier.currentPhotos().length>12)return toast('編集中の写真と合わせて12枚までです');
    const files=await Promise.all(list.map(r=>r.read()));
    if(!root.isConnected||files.some(b=>!b))throw Error();
    incoming=files;go('photo')
   }
   if(k==='save')for(const r of list){
    const b=await r.read();if(!b||!root.isConnected)throw Error();
    const ext=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/heic':'heic','image/gif':'gif'})[b.type]||'img';
    if(!await saveFile('Felix_'+r.id.slice(0,12)+'.'+ext,b))return toast('写真を拡大して長押しで保存してください')
   }
  }
  async function run(fn){
   if(busy||!ready)return;
   busy=true;root.setAttribute('aria-busy','true');
   try{await fn()}catch{toast('処理できませんでした。写真庫を開き直して、空き容量も確認してください。')}
   finally{busy=false;root.removeAttribute('aria-busy')}
  }
  function favoriteMark(id){
   return fav(id)?'<span class="libFavorite" role="img" aria-label="お気に入り">♥</span>':''
  }
  async function toggleFavorite(id){
   const remove=fav(id);
   await write(s=>{s.favorites=remove?s.favorites.filter(h=>h!==id):[id,...s.favorites]});
   if(!root.isConnected)return;
   if(tab===4){render(false);return}
   const tile=scroll.querySelector('[data-lib="view"][data-id="'+id+'"]');
   if(!tile)return;
   tile.querySelector('.libFavorite')?.remove();
   if(fav(id))tile.insertAdjacentHTML('beforeend',favoriteMark(id))
  }
  // Long press toggles the same saved flag as the detail button.
  let press=null,blocked=null;
  function cancelPress(){
   if(!press)return;
   clearTimeout(press.timer);
   press=null
  }
  const tileOf=e=>e.target.closest('.libTile [data-lib="view"]');
  let sweep=null,frame=0,suppress=false;
  function finishSweep(cancel=false){
   cancelAnimationFrame(frame);frame=0;
   const s=sweep;sweep=null;
   if(!s?.active)return;
   suppress=true;
   if(cancel&&s.first.isConnected){
    selected.clear();s.before.forEach(id=>selected.add(id));render()
   }
  }
  function startSweep(e,p){
   suppress=false;
   const first=tileOf(e);
   if(!select||busy||!ready||!first)return;
   sweep={first,x:p.clientX,y:p.clientY}
  }
  function paintSweep(s,end){
   if(end<0||end===s.end&&s.painted)return;s.painted=true;
   const low=Math.min(end,s.end),high=Math.max(end,s.end);
   s.end=end;
   for(let i=low;i<=high;i++){
    const tile=s.tiles[i],id=tile.dataset.id;
    const on=i>=Math.min(s.start,end)&&i<=Math.max(s.start,end)?s.add:s.before.has(id);
    if(selected.has(id)===on)continue;
    markTile(tile,on)
   }
   updateTools()
  }
  function sweepFrame(){
   frame=0;
   const s=sweep;
   if(!s?.active||!s.first.isConnected||!select||busy)return finishSweep();
   const b=scroll.getBoundingClientRect(),edge=Math.min(44,b.height/5);
   const speed=Math.min(14,Math.max(-14,(Math.min(0,s.py-b.top-edge)+Math.max(0,s.py-b.bottom+edge))/4));
   const prev=scroll.scrollTop;
   if(speed)scroll.scrollTop+=speed;
   const t=document.elementFromPoint(Math.max(b.left+1,Math.min(b.right-1,s.px)),Math.max(b.top+2,Math.min(b.bottom-2,s.py)))?.closest('.libTile');
   if(t)paintSweep(s,s.tiles.indexOf(t.querySelector('[data-lib="view"]')));
   else if(speed&&scroll.scrollTop===prev&&(s.py<=b.top||s.py>=b.bottom))paintSweep(s,speed<0?0:s.tiles.length-1);
   if(scroll.scrollTop!==prev)frame=requestAnimationFrame(sweepFrame)
  }
  function moveSweep(e,p){
   const s=sweep;if(!s)return;
   if(!s.first.isConnected||busy||!select)return finishSweep();
   if(!s.active){
    const dx=Math.abs(p.clientX-s.x),dy=Math.abs(p.clientY-s.y);
    if(Math.max(dx,dy)<6)return;
    if(dy>=dx||!e.cancelable)return finishSweep();
    s.tiles=Array.from(scroll.querySelectorAll('[data-lib="view"]'));
    s.start=s.tiles.indexOf(s.first);s.end=s.start;
    s.before=new Set(selected);s.active=true;s.add=!selected.has(s.first.dataset.id);
    paintSweep(s,s.start)
   }
   if(e.cancelable)e.preventDefault();
   s.px=p.clientX;s.py=p.clientY;
   if(frame)cancelAnimationFrame(frame);sweepFrame()
  }
  scroll.addEventListener('touchstart',e=>{
   if(e.touches.length===1)startSweep(e,e.touches[0]);else finishSweep(true)
  },{passive:true});
  scroll.addEventListener('touchmove',e=>{if(e.touches.length===1)moveSweep(e,e.touches[0])},{passive:false});
  scroll.addEventListener('touchend',()=>finishSweep());
  scroll.addEventListener('touchcancel',()=>finishSweep(true));
  scroll.addEventListener('pointerdown',e=>{
   if(e.pointerType==='mouse'&&e.button===0){startSweep(e,e);if(sweep)sweep.first.setPointerCapture(e.pointerId)}
  });
  scroll.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&e.buttons===1)moveSweep(e,e)});
  scroll.addEventListener('pointercancel',e=>{if(e.pointerType==='mouse')finishSweep(true)});
  scroll.addEventListener('pointerup',e=>{if(e.pointerType==='mouse')finishSweep()});
  scroll.addEventListener('dragstart',e=>{if(select)e.preventDefault()});
  scroll.addEventListener('click',e=>{if(suppress&&e.detail){suppress=false;e.preventDefault();e.stopImmediatePropagation()}},true);
  root.addEventListener('pointerdown',e=>{
   cancelPress();blocked=null;
   const tile=tileOf(e);
   if(!tile||!e.isPrimary||e.button!==0||select||tab===6||busy||!ready)return;
   const id=tile.dataset.id;
   const hold=press={pointer:e.pointerId,x:e.clientX,y:e.clientY,tile};
   hold.timer=setTimeout(()=>{
    if(press!==hold)return;
    cancelPress();
    if(!tile.isConnected||!root.isConnected||document.hidden||select||tab===6||busy||!rows.has(id)||hidden(id))return;
    blocked=tile;
    run(async()=>{
     await toggleFavorite(id);
     if(root.isConnected)toast(fav(id)?'お気に入りに追加しました ♡':'お気に入りを解除しました')
    })
   },500)
  });
  root.addEventListener('pointermove',e=>{
   if(press&&press.pointer===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)cancelPress()
  },{passive:true});
  for(const event of ['pointerup','pointercancel','pointerleave','lostpointercapture']){
   root.addEventListener(event,cancelPress)
  }
  scroll.addEventListener('scroll',cancelPress,{passive:true});
  scroll.addEventListener('contextmenu',e=>{if(tileOf(e)&&!select&&tab!==6)e.preventDefault()});
  root.addEventListener('click',e=>{
   if(blocked&&e.detail!==0&&(tileOf(e)===blocked||!blocked.isConnected)){
    blocked=null;e.preventDefault();e.stopImmediatePropagation()
   }
  },true);
  file.onchange=()=>{const files=[...file.files];file.value='';run(()=>importPhotos(files))};
  q.oninput=date.onchange=studio.onchange=()=>{selected.clear();render(true)};
  root.onclick=e=>{
   const b=e.target.closest('[data-lib]');if(!b)return;
   run(async()=>{
    const k=b.dataset.lib,id=b.dataset.id;
    if(k==='add')return file.click();
    if(k==='filter'){$('libFilter').hidden=!$('libFilter').hidden;return}
    if(k==='all')return resetAll();
    if(k==='reset'){date.value=studio.value='';selected.clear()}
    if(k==='tab'){tab=+b.dataset.i;selected.clear()}
    if(k==='sort')desc=!desc;
    if(k==='select'){
     select=!select;selected.clear();b.textContent=select?'完了':'選択';
     for(const tile of scroll.querySelectorAll('[data-lib="view"]')){
      if(select){tile.setAttribute('aria-pressed','false');tile.append(document.createElement('b'))}
      else{tile.removeAttribute('aria-pressed');tile.querySelector('b')?.remove()}
     }
     return updateTools()
    }
    if(k==='view'){
     if(!select)return detail(rows.get(id));
     markTile(b,!selected.has(id));return updateTools()
    }
    if(k==='purgeAll'&&tab===6&&!q.value&&!date.value&&!studio.value)return purge([...rows.values()].filter(r=>hidden(r.id)));
    if(['purge','trash','restore','edit','save'].includes(k))return action(k,[...selected].map(h=>rows.get(h)));
    render(k==='tab'||k==='sort'||k==='reset')
   })
  };
  load().catch(()=>{if(root.isConnected)$('libCount').textContent='読込失敗・開き直してください'})
 }
}
