function createFelixStorage(device) {
  /* ---------- storage: IndexedDB with localStorage fallback ---------- */
  const openDB=()=>new Promise(res=>{try{const r=indexedDB.open('FelixApp',1);r.onupgradeneeded=()=>{r.result.createObjectStore('kv');device.journal?.created()};r.onsuccess=()=>res(r.result);r.onerror=()=>res(null);r.onblocked=()=>res(null)}catch(e){res(null)}});
  const sharedRoots=new Set(['studio','lens','pkgs','library44']);
  const sharedImageKey=id=>'sharedImageV1:'+id;
  const sharedImagePattern=/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+={0,2}$/i;
  const sharedRef=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===1&&typeof v.felixSharedImage==='string'&&/^[a-f0-9]{64}$/.test(v.felixSharedImage);
  function sharedWalk(v,fn){
   const found=fn(v);if(found!==v)return found;
   if(Array.isArray(v))return v.map(x=>sharedWalk(x,fn));
   if(v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype)return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,sharedWalk(x,fn)]));
   return v;
  }
  function sharedRefs(v){const ids=new Set();sharedWalk(v,x=>{if(sharedRef(x))ids.add(x.felixSharedImage);return x});return ids}
  // Runtime-only references: persistent image storage and portable backup formats are unchanged.
  const lazyImagePrefix='data:,felix-shared-';
  const lazyImageId=v=>typeof v==='string'&&v.startsWith(lazyImagePrefix)&&/^[a-f0-9]{64}$/.test(v.slice(lazyImagePrefix.length))?v.slice(lazyImagePrefix.length):null;
  const lazyImageToken=h=>lazyImagePrefix+h;
  function runtimeShared(v){return sharedWalk(v,x=>sharedRef(x)?lazyImageToken(x.felixSharedImage):x)}
  function storedShared(v){return sharedWalk(v,x=>lazyImageId(x)?{felixSharedImage:lazyImageId(x)}:x)}
  const imageReads=new Map();
  function readSharedBlob(h){
   if(imageReads.has(h))return imageReads.get(h);
   const p=new Promise((resolve,reject)=>{
    if(!device.idb){reject(Error('Image storage unavailable'));return}
    const q=device.idb.transaction('kv').objectStore('kv').get(sharedImageKey(h));
    q.onsuccess=()=>q.result instanceof Blob?resolve(q.result):reject(Error('Missing shared image'));
    q.onerror=()=>reject(q.error);
   });
   imageReads.set(h,p);p.then(()=>imageReads.delete(h),()=>imageReads.delete(h));return p;
  }
  async function materializeShared(v){
   const ids=new Set();sharedWalk(v,x=>{const h=lazyImageId(x);if(h)ids.add(h);return x});
   const urls=new Map();for(const h of ids)urls.set(h,await backupDataURL(await readSharedBlob(h)));
   return sharedWalk(v,x=>lazyImageId(x)?urls.get(lazyImageId(x)):x);
  }
  // Rebuildable thumbnails. Only gallery/list nodes use them. No backup references.
  const thumbPrefix='lensThumbV1:', thumbTotal=thumbPrefix+'bytes', thumbCap=32*1024*1024;
  const thumbRange=()=>IDBKeyRange.bound(thumbPrefix,thumbPrefix+'\uffff');
  let roomCheck,epoch=0;
  function clearThumbnails(){
   epoch++;
   return new Promise((resolve,reject)=>{
    const tx=device.idb.transaction('kv','readwrite');
    tx.objectStore('kv').delete(thumbRange());
    tx.objectStore('kv').delete(orderKey);
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
   });
  }
  async function canCache(extra=0){
   if(!roomCheck)roomCheck=(async()=>{
    const estimate=await navigator.storage?.estimate?.();
    return estimate ? estimate.quota-estimate.usage : 0;
   })().catch(()=>false).finally(()=>roomCheck=null);
   return (await roomCheck)>128*1024*1024+extra;
  }
  // Oldest first. Pre-upgrade thumbnails have no history until displayed.
  const orderKey='lensThumbOrderV1';
  const validThumbId=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
  function updateOrder(kv,remove,append=[]){
   const q=kv.get(orderKey);
   q.onsuccess=()=>{
    const prior=Array.isArray(q.result)?q.result:[];
    const next=prior.filter(h=>!remove.has(h));
    if(append.length||next.length!==prior.length)kv.put(next.concat(append),orderKey);
   };
  }
  function touchThumbs(ids){
   if(!device.idb||!ids.length)return;
   try{
    const kv=device.idb.transaction('kv','readwrite').objectStore('kv');
    const seen=new Set(ids),hits=[];
    for(const h of seen){
     const q=kv.getKey(thumbPrefix+h);
     q.onsuccess=()=>{if(q.result)hits.push(h)};
    }
    updateOrder(kv,seen,hits);
   }catch{} // A failed cache update must not block rendering.
  }
  async function cacheThumb(id,blob,generation){
   if(!validThumbId(id)||blob.size>thumbCap||!await canCache(blob.size)||generation!==epoch)return;
   const tx=device.idb.transaction('kv','readwrite'),kv=tx.objectStore('kv');
   const key=thumbPrefix+id,source=kv.getKey(sharedImageKey(id)),old=kv.getKey(key),size=kv.get(thumbTotal);
   size.onsuccess=()=>{
    if(!source.result||old.result||generation!==epoch)return;
    let total=(size.result||0)+blob.size;
    const removed=new Set([id]);
    function save(){
     kv.put(blob,key);kv.put(total,thumbTotal);updateOrder(kv,removed,[id]);
    }
    if(total<=thumbCap){save();return}
    // Resolve only the keys at capacity, then fetch just the victims.
    const keys=kv.getAllKeys(thumbRange()),order=kv.get(orderKey);
    order.onsuccess=()=>{
     const known=new Set(Array.isArray(order.result)?order.result.filter(validThumbId):[]);
     const legacy=keys.result.map(k=>k.slice(thumbPrefix.length)).filter(h=>validThumbId(h)&&!known.has(h));
     const candidates=[...legacy,...known];
     let i=0;
     function evict(){
      if(total<=thumbCap){save();return}
      if(i===candidates.length){tx.abort();return}
      const victim=candidates[i++],k=thumbPrefix+victim,q=kv.get(k);
      q.onsuccess=()=>{
       removed.add(victim);
       if(q.result instanceof Blob){total-=q.result.size;kv.delete(k)}
       evict();
      };
     }
     evict();
    };
   };
  }
  function dropThumbs(kv,ids){
   if(!ids.length)return;
   updateOrder(kv,new Set(ids));
   let removed=0;
   for(const h of ids){
    const key=thumbPrefix+h,q=kv.get(key);
    q.onsuccess=()=>{if(q.result instanceof Blob){removed+=q.result.size;kv.delete(key)}};
   }
   const q=kv.get(thumbTotal);
   q.onsuccess=()=>{if(removed)kv.put(Math.max(0,(q.result||0)-removed),thumbTotal)};
  }
  const jobs=[],pending=new Map();
  let running=0;
  function pump(){
   while(running<2&&jobs.length){
    // Newly visible tiles should not queue behind overscan rows after a jump.
    const index=jobs.findIndex(j=>j.nodes.some(img=>{
     if(!img.isConnected)return false;
     const outer=img.closest('.lens-scroll')?.getBoundingClientRect();
     const area=img.getBoundingClientRect();
     return outer&&area.bottom>outer.top&&area.top<outer.bottom;
    }));
    const [job]=jobs.splice(Math.max(index,0),1);
    if(job.background!==epoch&&!job.nodes.some(img=>img.isConnected&&lazyNodes.get(img)?.id===job.id)){
     pending.delete(job.id);job.resolve(null);continue;
    }
    running++;
    makeThumb(job.id).then(job.resolve,job.reject).finally(()=>{
     running--;pending.delete(job.id);pump();
    });
   }
  }
  async function makeThumb(id){
   const generation=epoch,original=await readSharedBlob(id);
   if(!['image/jpeg','image/png','image/webp'].includes(original.type)||original.size<65536||!window.createImageBitmap)return original;
   let pic;
   try{
    pic=await createImageBitmap(original);
    const scale=320/Math.max(pic.width,pic.height);
    if(scale>=1)return original;
    const cv=document.createElement('canvas');
    cv.width=Math.max(1,Math.round(pic.width*scale));cv.height=Math.max(1,Math.round(pic.height*scale));
    cv.getContext('2d').drawImage(pic,0,0,cv.width,cv.height);
    pic.close();pic=null;
    const blob=await new Promise(resolve=>cv.toBlob(resolve,original.type==='image/jpeg'?'image/jpeg':'image/webp',0.8));
    cv.width=cv.height=1;
    if(!blob||blob.size>=original.size)return original;
    cacheThumb(id,blob,generation).catch(()=>{});
    return blob;
   }catch{return original}finally{pic?.close()}
  }
  async function listImage(id,img,generation=epoch){
   const cached=await get(thumbPrefix+id).catch(()=>null);
   if(cached instanceof Blob)return cached;
   if(!img&&generation!==epoch)return null;
   if(!pending.has(id)){
    const job={id,nodes:[]};
    job.promise=new Promise((resolve,reject)=>Object.assign(job,{resolve,reject}));
    pending.set(id,job);jobs.push(job);
   }
   const job=pending.get(id);if(img)job.nodes.push(img);else job.background=generation;pump();return job.promise;
  }
  const lazyNodes=new Map();
  let lazyObserver=null,viewObserver=null;
  function releaseLazyNode(img){
   const state=lazyNodes.get(img);if(!state)return;
   viewObserver?.unobserve(img);lazyObserver?.unobserve(img);lazyNodes.delete(img);
   if(state.onError)img.removeEventListener('error',state.onError);
   if(state.url?.startsWith('blob:'))URL.revokeObjectURL(state.url);
  }
  async function loadLazyNode(img,state){
   if(state.loading||state.url||lazyNodes.get(img)!==state)return;
   const current=()=>img.isConnected&&lazyNodes.get(img)===state&&img.getAttribute('src')===(state.url||state.token);
   const fail=()=>{
    if(!current())return;
    if(!state.retried){
     state.retried=true;
     setTimeout(async()=>{
      if(!current())return;
      try{
       // Bypass both the thumbnail cache and blob URL decoding on a failed tile.
       const data=await backupDataURL(await readSharedBlob(state.id));
       if(!current())return;
       if(state.url?.startsWith('blob:'))URL.revokeObjectURL(state.url);
       state.url=data;img.src=data;
       img.removeAttribute('data-felix-loading');img.removeAttribute('data-felix-error');
      }catch{fail()}
     },350);
     return;
    }
    img.removeAttribute('data-felix-loading');img.setAttribute('data-felix-error','');
    img.title='画像を読み込めません。再表示すると再試行します。';
   };
   state.loading=true;
   state.onError=()=>{if(state.url)fail()};
   img.addEventListener('error',state.onError);
   try{
    const list=img.closest('#lcards,.joinPhotos,.stagePhoto,.packet-photo,.packet-cover,.opening-item,.pbig,.lens-tile-photo,.libGrid');
    const blob=list?await listImage(state.id,img):await readSharedBlob(state.id);
    if(!current())return;
    if(!blob?.size){fail();return}
    state.url=URL.createObjectURL(blob);img.src=state.url;
    if(list||img.closest('.lens-detail')){
     if(viewObserver)viewObserver.observe(img);else touchThumbs([state.id]);
    }
    img.removeAttribute('data-felix-loading');img.removeAttribute('data-felix-error');
   }catch{fail()}
  }
  function registerLazyNode(img){
   const src=img.getAttribute('src'),h=lazyImageId(src),old=lazyNodes.get(img);
   if(old&&(src===old.url||src===old.token))return;
   if(old)releaseLazyNode(img);
   if(!h||!img.isConnected)return;
   const state={id:h,token:src,url:null,loading:false};lazyNodes.set(img,state);
   img.setAttribute('data-felix-loading','');img.removeAttribute('data-felix-error');
   if(img.closest('.lens-virtual')||img.closest('#lcards .lens-tile:nth-child(-n+12)')){img.loading='eager';loadLazyNode(img,state)}else if(lazyObserver)lazyObserver.observe(img);else loadLazyNode(img,state);
  }
  function startLazyImages(){
   // Keep actual screen visits distinct from the gallery's offscreen preload.
   if(typeof IntersectionObserver==='function')viewObserver=new IntersectionObserver(entries=>{
    touchThumbs(entries.filter(e=>e.isIntersecting&&e.intersectionRatio>0)
     .map(e=>lazyNodes.get(e.target)?.id).filter(validThumbId));
   },{threshold:[0,0.01]});
   if(typeof IntersectionObserver==='function')lazyObserver=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){const state=lazyNodes.get(entry.target);if(state)loadLazyNode(entry.target,state)}
   },{rootMargin:'800px'});
   const scan=node=>{if(node.nodeType!==1)return;if(node.matches('img'))registerLazyNode(node);node.querySelectorAll('img').forEach(registerLazyNode)};
   const observer=new MutationObserver(records=>{
    for(const record of records){
     if(record.type==='attributes'){if(record.target.matches('img'))registerLazyNode(record.target)}
     else for(const node of record.addedNodes)scan(node);
    }
    for(const img of lazyNodes.keys())if(!img.isConnected)releaseLazyNode(img);
   });
   observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['src']});
   document.querySelectorAll('img').forEach(registerLazyNode);
  }
  async function sharedPack(entries){
   const images=new Map(),seen=new Map(),packed=[],restored=new Set();
   for(const [key,value] of entries){
    if(/^sharedImageV1:[a-f0-9]{64}$/.test(key)&&value instanceof Blob){
     const id=key.slice('sharedImageV1:'.length);images.set(id,value);restored.add(id);continue;
    }
    if(!sharedRoots.has(key)){packed.push([key,value]);continue}
    const strings=new Set();sharedWalk(value,v=>{if(typeof v==='string'&&sharedImagePattern.test(v))strings.add(v);return v});
    for(const url of strings)if(!seen.has(url)){
     const bytes=new TextEncoder().encode(url),digest=await crypto.subtle.digest('SHA-256',bytes),id=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
     seen.set(url,id);if(!images.has(id))images.set(id,device.toBlob(url));
    }
    packed.push([key,storedShared(sharedWalk(value,v=>typeof v==='string'&&seen.has(v)?{felixSharedImage:seen.get(v)}:v))]);
   }
   return {packed,images,restored};
  }
  // Registration only. Start after commit, outside the product transaction.
  function warmList(ids){
   const generation=epoch;
   async function next(){
    if(!ids.length||generation!==epoch||!await canCache())return;
    if(generation!==epoch)return;
    const id=ids.shift();
    try{await listImage(id,null,generation)}catch{}
    if(ids.length)schedule();
   }
   function schedule(){
    const run=()=>next().catch(()=>{});
    if(window.requestIdleCallback)window.requestIdleCallback(run,{timeout:500});
    else setTimeout(run,30);
   }
   if(ids.length)schedule();
  }
  async function saveProducts(rows,changed,options={}){
   if(!device.idb)return put('lens',rows);
   const picked=new Set(changed);
   const targets=[];
   rows.forEach((row,i)=>{
    if(picked.has(row)){
     const key=row.photo?'photo':'source';
     targets.push({row,i,key,original:row[key]});
    }
   });
   const stored=await sharedWrite([['lens',rows],...(options.extras||[])],options.removals||[],true,options);
   const ids=new Set();
   for(const {row,i,key,original} of targets){
    const ref=stored[i]?.[key];
    if(!sharedRef(ref)||row[key]!==original)continue;
    row[key]=lazyImageToken(ref.felixSharedImage);
    ids.add(ref.felixSharedImage);
   }
   warmList([...ids]);
  }
  let sharedWriteQueue=Promise.resolve();
  function sharedWrite(entries,removals=[],returnLens=false,options={}){
   // Capture values before queued asynchronous hashing, so edits cannot change an in-flight snapshot.
   const captured=entries.map(([k,v])=>[k,sharedRoots.has(k)?structuredClone(v):v]);
   const task=sharedWriteQueue.then(async()=>{
    const {packed,images,restored}=await sharedPack(captured);
    // Keep a cheap, atomic change marker. Credentials, thumbnails and diagnostics are not backup content.
    const tracked=k=>sharedRoots.has(k)||['gloss','privateScan','p1Prefs','fx','ptext','photo','atelierDraft43','presetsV1','studioFontList','projects','projectsV1'].includes(k)||/^(project|studioFont:|sharedImageV1:)/.test(k);
    const affectsBackup=captured.some(([k])=>tracked(k))||removals.some(tracked);
    return new Promise((resolve,reject)=>{
     const tx=device.idb.transaction('kv','readwrite'),kv=tx.objectStore('kv');
     tx.oncomplete=()=>{
       resolve(returnLens?packed[0][1]:undefined);
       if(affectsBackup||captured.some(([k])=>k==='driveReceipt1'))window.dispatchEvent(new Event('felix-backup-state'));
     };tx.onabort=tx.onerror=()=>reject(tx.error||Error('shared write'));
     if(affectsBackup)kv.put(crypto.randomUUID(),'driveRevision1');
     // Keep the first local change time in the same transaction as the revision.
     const receipt=packed.find(([key])=>key==='driveReceipt1');
     if(affectsBackup||receipt||options.initDriveClock){
      const revision=kv.get('driveRevision1'),last=kv.get('driveReceipt1'),clock=kv.get('driveDirtySince1');
      clock.onsuccess=()=>{
       const rev=revision.result||'initial',saved=receipt?receipt[1]:last.result,now=Date.now();
       if(saved?.revision===rev||(!saved&&rev==='initial'))kv.delete('driveDirtySince1');
       else if(!Number.isFinite(clock.result)||clock.result<=0||clock.result>now)kv.put(now,'driveDirtySince1');
      };
     }
     const changed=packed.some(([k])=>sharedRoots.has(k));
     // The draft and roots are checked under the same lock as registration.
     const guardRead=options.guardKey?kv.get(options.guardKey):null;
     const commit=old=>{
      try{
       if(options.guard&&!options.guard(old,guardRead?.result)){tx.abort();return}
       // A second P1 tab can change records while the comparison is open.
       if(changed||packed.some(([k])=>['studio','ptext','photo','atelierDraft43','gloss','p1Prefs'].includes(k)||k.startsWith('project'))){
        const checkpoint=packed.find(([k])=>k==='p1Undo43')?.[1];
        if(checkpoint){
         const check=kv.get('p1DataRevision43');
         check.onsuccess=()=>{if((check.result??null)!==checkpoint.expected)tx.abort()}
        }
        kv.put(crypto.randomUUID(),'p1DataRevision43')
       }
       const next=new Map(old);for(const [k,v] of packed)if(sharedRoots.has(k))next.set(k,v);
       const before=new Set(),after=new Set();
       for(const v of old.values())for(const h of sharedRefs(v))before.add(h);
       for(const v of next.values())for(const h of sharedRefs(v))after.add(h);
       for(const [h,blob] of images){
        // ZIP images were verified by SHA-256. Replace even a stale or unreadable Blob.
        if(restored.has(h)){kv.put(blob,sharedImageKey(h));continue}
        const req=kv.get(sharedImageKey(h));req.onsuccess=()=>{if(req.result===undefined)kv.put(blob,sharedImageKey(h));else if(!(req.result instanceof Blob))tx.abort()}}
       if(changed)for(const h of after)if(!before.has(h)&&!images.has(h)){const req=kv.getKey(sharedImageKey(h));req.onsuccess=()=>{if(req.result===undefined)tx.abort()}}
       for(const [k,v] of packed)kv.put(v,k);
       for(const k of removals)kv.delete(k);
       if(changed){
        const gone=[...before].filter(h=>!after.has(h));
        for(const h of gone)kv.delete(sharedImageKey(h));
        dropThumbs(kv,gone.concat([...restored]));
       }
      }catch{tx.abort()}
     };
     // Recheck the candidate against all current references inside the write transaction.
     if(options.auditImage){
      const cursor=kv.openCursor(),roots=new Map();
      cursor.onsuccess=()=>{
       try{
        const row=cursor.result;
        if(!row){
         if(!options.auditImage(null,null)){tx.abort();return}
         commit(roots);
         if(options.dropThumb)dropThumbs(kv,[options.dropThumb]);
         return
        }
        const v=row.value;
        if(sharedRoots.has(row.key))roots.set(row.key,v);
        options.auditImage(row.key,v);row.continue()
       }catch{tx.abort()}
      };
      return
     }
     if(!changed){
      const save=()=>{commit(new Map());if(restored.size)dropThumbs(kv,[...restored])};
      if(guardRead)guardRead.onsuccess=save;else save();
      return
     }
     const roots=[...sharedRoots],old=new Map();let pending=roots.length;
     for(const key of roots){const req=kv.get(key);req.onsuccess=()=>{old.set(key,req.result);if(!--pending)commit(old)}}
    });
   });
   sharedWriteQueue=task.catch(()=>{});
   if(device.journal)task.then(()=>{
    if(captured.some(([k])=>sharedRoots.has(k)||['gloss','projectsV1','ptext','photo','presetsV1'].includes(k)))device.journal.saved();
   },()=>device.journal.writeFailed()).catch(()=>{});
   return task;
  }
  async function sharedRead(key){
   const value=await new Promise((resolve,reject)=>{
    const q=device.idb.transaction('kv').objectStore('kv').get(key);
    q.onsuccess=()=>resolve(q.result??null);q.onerror=()=>reject(q.error);
   });
   return sharedRoots.has(key)?runtimeShared(value):value;
  }
  async function migrateSharedImages(){
   if(!device.idb)return;
   const entries=[];
   for(const k of sharedRoots){
    const value=await new Promise((resolve,reject)=>{const q=device.idb.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
    if(value!==undefined){let inline=false;sharedWalk(value,v=>{if(typeof v==='string'&&sharedImagePattern.test(v))inline=true;return v});if(inline)entries.push([k,await sharedRead(k)])}
   }
   if(entries.length)await sharedWrite(entries);
  }
  const get=k=>{if(!device.idb){try{return Promise.resolve(JSON.parse(localStorage.getItem('felix:'+k)))}catch{return Promise.resolve(null)}}return sharedRead(k)};
  const put=(k,v)=>{if(!device.idb){try{localStorage.setItem('felix:'+k,JSON.stringify(v));return Promise.resolve()}catch(e){return Promise.reject(e)}}return sharedWrite([[k,v]])};
  const backupDataURL=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)});

  return {
    openDB, get, put, saveProducts, sharedWrite, migrateSharedImages,
    sharedRoots, sharedImagePattern, sharedRef, storedShared,
    lazyImageId, readSharedBlob, materializeShared, startLazyImages, backupDataURL,
    waitForSharedWrites: () => sharedWriteQueue,
    clearThumbnails, lazyNodeToken: node => lazyNodes.get(node)?.token
  };
}
