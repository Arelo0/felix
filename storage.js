function createFelixStorage(device) {
  /* ---------- storage: IndexedDB with localStorage fallback ---------- */
  const openDB=()=>new Promise(res=>{try{const r=indexedDB.open('FelixApp',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>res(null);r.onblocked=()=>res(null)}catch(e){res(null)}});
  const sharedRoots=new Set(['studio','lens','pkgs']);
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
  const lazyNodes=new Map();
  let lazyObserver=null;
  function releaseLazyNode(img){
   const state=lazyNodes.get(img);if(!state)return;
   lazyObserver?.unobserve(img);lazyNodes.delete(img);
   if(state.url)URL.revokeObjectURL(state.url);
  }
  async function loadLazyNode(img,state){
   if(state.loading||state.url||lazyNodes.get(img)!==state)return;
   state.loading=true;
   try{
    const blob=await readSharedBlob(state.id);
    if(!img.isConnected||lazyNodes.get(img)!==state||img.getAttribute('src')!==state.token)return;
    state.url=URL.createObjectURL(blob);img.src=state.url;
    img.removeAttribute('data-felix-loading');img.removeAttribute('data-felix-error');
   }catch{
    if(lazyNodes.get(img)===state){img.removeAttribute('data-felix-loading');img.setAttribute('data-felix-error','');img.title='画像を読み込めません。再表示すると再試行します。'}
   }finally{state.loading=false}
  }
  function registerLazyNode(img){
   const src=img.getAttribute('src'),h=lazyImageId(src),old=lazyNodes.get(img);
   if(old&&(src===old.url||src===old.token))return;
   if(old)releaseLazyNode(img);
   if(!h||!img.isConnected)return;
   const state={id:h,token:src,url:null,loading:false};lazyNodes.set(img,state);
   img.setAttribute('data-felix-loading','');img.removeAttribute('data-felix-error');
   if(img.closest('.lens-virtual')){img.loading='eager';loadLazyNode(img,state)}else if(lazyObserver)lazyObserver.observe(img);else loadLazyNode(img,state);
  }
  function startLazyImages(){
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
   const images=new Map(),seen=new Map(),packed=[];
   for(const [key,value] of entries){
    if(/^sharedImageV1:[a-f0-9]{64}$/.test(key)&&value instanceof Blob){
     images.set(key.slice('sharedImageV1:'.length),value);continue;
    }
    if(!sharedRoots.has(key)){packed.push([key,value]);continue}
    const strings=new Set();sharedWalk(value,v=>{if(typeof v==='string'&&sharedImagePattern.test(v))strings.add(v);return v});
    for(const url of strings)if(!seen.has(url)){
     const bytes=new TextEncoder().encode(url),digest=await crypto.subtle.digest('SHA-256',bytes),id=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
     seen.set(url,id);if(!images.has(id))images.set(id,device.toBlob(url));
    }
    packed.push([key,storedShared(sharedWalk(value,v=>typeof v==='string'&&seen.has(v)?{felixSharedImage:seen.get(v)}:v))]);
   }
   return {packed,images};
  }
  let sharedWriteQueue=Promise.resolve();
  function sharedWrite(entries,removals=[]){
   // Capture values before queued asynchronous hashing, so edits cannot change an in-flight snapshot.
   const captured=entries.map(([k,v])=>[k,sharedRoots.has(k)?structuredClone(v):v]);
   const task=sharedWriteQueue.then(async()=>{
    const {packed,images}=await sharedPack(captured);
    return new Promise((resolve,reject)=>{
     const tx=device.idb.transaction('kv','readwrite'),kv=tx.objectStore('kv');
     tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error||Error('shared write'));
     const changed=packed.some(([k])=>sharedRoots.has(k));
     const commit=old=>{
      try{
       const next=new Map(old);for(const [k,v] of packed)if(sharedRoots.has(k))next.set(k,v);
       const before=new Set(),after=new Set();
       for(const v of old.values())for(const h of sharedRefs(v))before.add(h);
       for(const v of next.values())for(const h of sharedRefs(v))after.add(h);
       for(const [h,blob] of images){const req=kv.get(sharedImageKey(h));req.onsuccess=()=>{if(req.result===undefined)kv.put(blob,sharedImageKey(h));else if(!(req.result instanceof Blob))tx.abort()}}
       if(changed)for(const h of after)if(!before.has(h)&&!images.has(h)){const req=kv.getKey(sharedImageKey(h));req.onsuccess=()=>{if(req.result===undefined)tx.abort()}}
       for(const [k,v] of packed)kv.put(v,k);
       for(const k of removals)kv.delete(k);
       if(changed)for(const h of before)if(!after.has(h))kv.delete(sharedImageKey(h));
      }catch{tx.abort()}
     };
     if(!changed){commit(new Map());return}
     const roots=[...sharedRoots],old=new Map();let pending=roots.length;
     for(const key of roots){const req=kv.get(key);req.onsuccess=()=>{old.set(key,req.result);if(!--pending)commit(old)}}
    });
   });
   sharedWriteQueue=task.catch(()=>{});return task;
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
    openDB, get, put, sharedWrite, migrateSharedImages,
    sharedRoots, sharedImagePattern, sharedRef, storedShared,
    lazyImageId, readSharedBlob, materializeShared, startLazyImages, backupDataURL,
    waitForSharedWrites: () => sharedWriteQueue,
    lazyNodeToken: node => lazyNodes.get(node)?.token
  };
}
