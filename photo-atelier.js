/* Photo Atelier editor, projects, presets and rendering. */
function createPhotoAtelier(appState, {
  $, esc, uid, d2b, toast, openM, closeM, ask, formM, get, put, sharedWrite,
  backupDataURL, saveFile, V, AFTER, ACT, show
}) {
/* ---------- PHOTO STUDIO ---------- */
const PD={frame:'none',look:0,mix:80,exp:0,bri:0,con:0,hil:0,sha:0,sat:0,warm:0,ratio:'1:1',tpl:'',cells:'auto',gap:1.5,outer:2,round:4,fit:'cover',nums:true,start:1,nstyle:'cute',ncol:'#ed8e9e',nsize:18,cat:true,catc:'#e7c5a6',bright:100,bg:'#ffffff',logo:'',size:1600,fmt:'image/jpeg'};
let P={...PD},PH=[],hit=[],SEL=null,EXP=false;
let projects=[],activeProject=null,projectBusy=false;

let presets=[],presetBusy=false;
function presetSettings(value){
 const p={...PD};for(const k of Object.keys(PD))if(Object.hasOwn(value,k)&&typeof value[k]===typeof PD[k])p[k]=value[k];
 if(!RATIOS.includes(p.ratio)||![800,1200,1600,2000].includes(+p.size)||!Object.hasOwn(PhotoFrames.choices,p.frame))throw Error('preset settings');
 return p;
}
function presetShape(v){
 return !!v&&typeof v.id==='string'&&typeof v.name==='string'&&!!v.settings&&typeof v.settings==='object'&&RATIOS.includes(v.settings.ratio)&&[800,1200,1600,2000].includes(+v.settings.size)&&Array.isArray(v.text)&&v.text.every(t=>t&&typeof t.id==='string'&&[t.x,t.y,t.s].every(Number.isFinite)&&t.s>0&&(!t.stamp?typeof t.text==='string':Array.isArray(t.stamp)&&!!stampSets[t.stamp[0]]?.[1]?.[t.stamp[1]]));
}
function presetCloneText(rows){return JSON.parse(JSON.stringify(rows.map(({_b,...t})=>t)))}
function presetSnapshot(name){return {id:uid(),name,settings:{...P},text:presetCloneText(TX),updated:new Date().toISOString()}}
function paintPresetTile(cv,p){
 const [a,b]=p.settings.ratio.split(':').map(Number),scale=180/Math.max(a,b),w=Math.round(a*scale),h=Math.round(b*scale);cv.width=w;cv.height=h;
 const src=document.createElement('canvas');src.width=w;src.height=h;const c=src.getContext('2d');c.fillStyle=p.settings.bg;c.fillRect(0,0,w,h);
 const count=p.settings.cells==='auto'?1:Math.max(1,Math.min(12,Number(p.settings.cells)||1)),g=Math.min(w,h)*p.settings.gap/100,o=Math.min(w,h)*p.settings.outer/100;
 // A neutral sample: no real product photo is stored or rendered here.
 const cols=Math.ceil(Math.sqrt(count)),rows=Math.ceil(count/cols),cw=(w-2*o-g*(cols-1))/cols,ch=(h-2*o-g*(rows-1))/rows;
 for(let i=0;i<count;i++){const x=o+(i%cols)*(cw+g),y=o+Math.floor(i/cols)*(ch+g);c.fillStyle=['#e7d2c7','#e9cbd6','#ddd6e9'][i%3];rr(c,x,y,cw,ch,Math.min(cw,ch)*p.settings.round/100);c.fill()}
 const dest=cv.getContext('2d');PhotoFrames.render(dest,src,p.settings.frame);
 // Decorations are drawn in output coordinates; suppress selection boxes.
 for(const t of p.text)drawText(dest,t,w,h,undefined,true);
 const lg=String(p.settings.logo||'').trim();if(lg){dest.save();dest.font='700 '+Math.max(4,w*.028)+'px sans-serif';dest.textAlign='right';dest.textBaseline='bottom';dest.fillStyle='#79534f';dest.fillText(lg,w*.98,h-w*.02);dest.restore()}
}
function presetMenu(){
 openM('<h2>My Presets ♡</h2><p class="mute">写真は保存せず、デザインだけを保存します。</p><button class="pri wide" data-preset="save">＋ 今のデザインを保存</button><div id="presetGrid" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:12px 0">'+presets.map(p=>'<div style="min-width:0"><button data-preset="apply" data-id="'+esc(p.id)+'" aria-label="'+esc(p.name)+'" style="display:block;width:100%;padding:3px;min-height:0"><canvas style="display:block;width:100%;aspect-ratio:2/3;object-fit:contain"></canvas></button><small style="display:block;text-align:center;overflow-wrap:anywhere">'+esc(p.name)+'</small><button class="ghost wide" data-preset="delete" data-id="'+esc(p.id)+'" aria-label="'+esc(p.name)+'を削除" style="padding:2px;min-height:28px;font-size:12px">×</button></div>').join('')+'</div><button class="wide ghost" data-preset="close">閉じる</button>');
 const grid=$('presetGrid');const repaint=()=>{if(!grid.isConnected)return;[...grid.querySelectorAll('canvas')].forEach((cv,i)=>{try{paintPresetTile(cv,presets[i])}catch{}})};repaint();
 loadStickerFonts(presets.flatMap(p=>p.text)).then(repaint);
 const groups=new Set(presets.flatMap(p=>p.text.filter(t=>t.stamp).map(t=>t.stamp[0])));atlasBatch++;Promise.allSettled([...groups].map(g=>atlasFor(g).ready)).then(repaint).finally(()=>{atlasBatch--;trimStampAtlases()});
 $('m').onclick=async e=>{const b=e.target.closest('[data-preset]');if(!b||presetBusy)return;const action=b.dataset.preset,id=b.dataset.id;closeM();if(action==='save')await ACT.presetSave();else if(action==='apply')await ACT.presetApply(id);else if(action==='delete')await ACT.presetDelete(id)};
}
ACT.presets=()=>{if(!presetBusy&&!appState.backupIsBusy())presetMenu()};
ACT.presetSave=async()=>{
 if(presetBusy||appState.backupIsBusy())return;
 const f=await formM('デザインを保存 ♡',[{id:'name',label:'デザイン名',value:'My Design'}]);if(!f?.name.trim()||presetBusy)return;
 presetBusy=true;
 try{const name=f.name.trim().slice(0,60),p=presetSnapshot(name),next=[p,...presets];await put('presetsV1',next);presets=next;presetMenu()}catch{toast('デザインを保存できませんでした')}finally{presetBusy=false}
};
ACT.presetApply=async id=>{
 const p=presets.find(v=>v.id===id);if(!p||presetBusy||appState.backupIsBusy())return;
 if(!await ask('現在の写真はそのままに、デザイン・文字・スタンプを置き換えます。','適用する'))return;
 if(presetBusy||appState.backupIsBusy()||appState.page!=='photo')return;
 try{
  const settings=presetSettings(p.settings),text=presetCloneText(p.text).map(t=>({...t,id:uid()}));
  if(!photoHistory.current)photoHistory.current=capturePhotoEdit();
  P=settings;TX=text;SEL=null;TSEL=null;GUIDE={on:false,x:false,y:false,lvl:false};adjLut=null;clearTimeout(adjT);photoBaseKey='';photoFrameKey='';
  fixTpl();recordPhotoEdit();savePT();saveTX();show('photo');
 }catch{toast('デザインを適用できませんでした')}
};
ACT.presetDelete=async id=>{
 if(presetBusy||appState.backupIsBusy()||!await ask('保存したデザインを削除しますか？','削除する'))return;
 if(presetBusy||appState.backupIsBusy())return;presetBusy=true;
 try{const next=presets.filter(p=>p.id!==id);await put('presetsV1',next);presets=next;presetMenu()}catch{toast('デザインを削除できませんでした')}finally{presetBusy=false}
};


const projectIndexKey='projectIndexV2',projectKey=id=>'projectV2:'+id,projectImageKey=id=>'projectImageV2:'+id;
let projectStorageReady=false;
async function projectHash(blob){
 const bytes=await blob.arrayBuffer(),digest=await crypto.subtle.digest('SHA-256',bytes);
 return [...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join('');
}
async function projectRead(key){
 if(!appState.database)throw Error('IndexedDB required');
 return new Promise((resolve,reject)=>{const q=appState.database.transaction('kv').objectStore('kv').get(key);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
}
async function projectWrite(entries,removals=[]){
 if(!appState.database)throw Error('IndexedDB required');
 await sharedWrite(entries,removals);
}
async function projectThumbnail(blob){
 const url=URL.createObjectURL(blob),im=new Image();
 try{im.src=url;await im.decode();const k=Math.min(1,160/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.naturalWidth*k));c.height=Math.max(1,Math.round(im.naturalHeight*k));c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.8)}finally{URL.revokeObjectURL(url)}
}
async function projectPack(p,blobs){
 const photos=[];
 for(const row of p.photos){
  const blob=row.blob||d2b(row.url),hash=await projectHash(blob);
  if(!blobs.has(hash))blobs.set(hash,blob);
  const {url,blob:unused,...meta}=row;photos.push({...meta,hash,mime:blob.type});
 }
 const stored={...p,photos},summary={id:p.id,name:p.name,updated:p.updated,count:photos.length,hashes:photos.map(v=>v.hash),thumb:p.photos.length?await projectThumbnail(blobs.get(photos[0].hash)):''};
 return {stored,summary};
}
function projectUnused(before,after){
 const keep=new Set(after.flatMap(p=>p.hashes));
 return [...new Set(before.flatMap(p=>p.hashes))].filter(h=>!keep.has(h)).map(projectImageKey);
}
async function projectPrepareAll(rows){
 const blobs=new Map(),entries=[],index=[];
 for(const p of rows){if(!projectShape(p))throw Error('project');const {stored,summary}=await projectPack(p,blobs);entries.push([projectKey(p.id),stored]);index.push(summary)}
 for(const [h,blob] of blobs)entries.push([projectImageKey(h),blob]);
 entries.push([projectIndexKey,index]);return {entries,index};
}
async function projectInit(){
 if(!appState.database)return;
 const index=await projectRead(projectIndexKey);
 if(Array.isArray(index)){projects=index;projectStorageReady=true;return}
 const old=await projectRead('projects');
 if(old!==undefined&&!Array.isArray(old))throw Error('legacy projects');
 const prepared=await projectPrepareAll(old||[]);
 await projectWrite(prepared.entries,['projects']);projects=prepared.index;projectStorageReady=true;
}
async function projectExport(){
 if(!projectStorageReady){const old=appState.database?await projectRead('projects'):await get('projects');return old||[]}
 const rows=[],images=new Map();
 for(const meta of projects){const p=await projectRead(projectKey(meta.id));if(!p)throw Error('missing project');const photos=[];
 for(const row of p.photos){if(!images.has(row.hash)){const blob=await projectRead(projectImageKey(row.hash));if(!(blob instanceof Blob))throw Error('missing photo');images.set(row.hash,blob)}const {hash,mime,...rest}=row;const blob=images.get(hash);photos.push({...rest,url:await backupDataURL(blob.type===mime?blob:new Blob([blob],{type:mime}))})}rows.push({...p,photos})}
 return rows;
}
async function projectSavePacked(p){
 const blobs=new Map(),{stored,summary}=await projectPack(p,blobs),next=[...projects.filter(v=>v.id!==p.id),summary],entries=[[projectKey(p.id),stored],[projectIndexKey,next]];
 for(const [h,blob] of blobs){const existing=await projectRead(projectImageKey(h));if(existing===undefined)entries.push([projectImageKey(h),blob]);else if(!(existing instanceof Blob))throw Error('invalid image')}
 await projectWrite(entries,projectUnused(projects,next));projects=next;
}

function projectShape(p){
 return !!p&&typeof p.id==='string'&&typeof p.name==='string'&&p.settings&&typeof p.settings==='object'&&Array.isArray(p.text)&&Array.isArray(p.photos)&&p.photos.length<=12&&p.photos.every(v=>v&&typeof v.url==='string'&&/^data:image\/[a-z0-9.+-]+;base64,/i.test(v.url)&&[v.x,v.y,v.z,v.rot].every(Number.isFinite)&&v.z>0);
}
async function projectSnapshot(name,id){
 const settings=JSON.parse(JSON.stringify(P)),text=JSON.parse(JSON.stringify(TX.map(({_b,...t})=>t)));
 const photos=await Promise.all(PH.map(async ({url,x,y,z,rot})=>{
  const res=await fetch(url);if(!res.ok)throw Error('photo');
  return {url,x,y,z,rot,blob:await res.blob()};
 }));
 return {id,name,updated:new Date().toISOString(),settings,text,photos};
}
function projectMenu(){
 const rows=projects.slice().sort((a,b)=>String(b.updated).localeCompare(String(a.updated)));
 openM(`<h2>My Projects ♡</h2><p class="mute">写真・装飾・編集設定を保存して、いつでも再開できます。</p><div class="acts"><button class="pri" data-project="save">作品を保存</button><button data-project="new">新しい作品</button></div>${rows.map(p=>`<section class="card" style="padding:9px;margin-top:8px"><div class="row" style="align-items:center">${p.thumb? `<img src="${esc(p.thumb)}" alt="" loading="lazy" style="width:54px;height:54px;object-fit:cover;border-radius:8px">`:''}<div style="flex:1;min-width:0;overflow-wrap:anywhere"><b>${esc(p.name)}</b><br><small>${p.count}枚 · ${esc(String(p.updated).slice(0,10))}</small></div></div><div class="acts"><button data-project="open" data-id="${esc(p.id)}">再開</button><button data-project="delete" data-id="${esc(p.id)}" class="ghost">削除</button></div></section>`).join('')||'<p class="mute">まだ保存した作品はありません。</p>'}<button class="wide ghost" data-project="close">閉じる</button>`);
 $('m').onclick=async e=>{const b=e.target.closest('[data-project]');if(!b||projectBusy)return;const action=b.dataset.project,id=b.dataset.id;closeM();if(action==='save')await ACT.projectSave();else if(action==='new')await ACT.projectNew();else if(action==='open')await ACT.projectOpen(id);else if(action==='delete')await ACT.projectDelete(id)};
}
ACT.projects=()=>{if(!projectStorageReady)return toast('作品の保存領域を利用できません。設定からバックアップを保存してね');if(!projectBusy&&!appState.backupIsBusy())projectMenu()};
ACT.projectSave=async()=>{
 if(projectBusy||!PH.length)return toast('写真を追加してね');
 const current=projects.find(p=>p.id===activeProject);
 const f=await formM('作品を保存 ♡',[{id:'name',label:'作品名',value:current?.name||'My Photo'}]);if(!f||!f.name.trim()||projectBusy)return;
 projectBusy=true;
 try{const p=await projectSnapshot(f.name.trim(),current?.id||uid());await projectSavePacked(p);activeProject=p.id;toast('作品を保存しました ♡')}catch{toast('作品を保存できませんでした。空き容量を確認してね')}finally{projectBusy=false}
};
async function applyProject(p){
 if(!p||!Array.isArray(p.photos)||p.photos.length>12)throw Error('project');
 const settings={...PD,...p.settings};if(!RATIOS.includes(settings.ratio)||![800,1200,1600,2000].includes(+settings.size))throw Error('settings');
 if(!Object.hasOwn(PhotoFrames.choices,settings.frame))settings.frame='none';
 const photos=[];
 try{for(const row of p.photos){const stored=await projectRead(projectImageKey(row.hash));if(!(stored instanceof Blob))throw Error('missing image');const url=URL.createObjectURL(stored.type===row.mime?stored:new Blob([stored],{type:row.mime})),im=new Image();photos.push({url,im,x:row.x,y:row.y,z:row.z,rot:row.rot});im.src=url;await im.decode()}
 const text=JSON.parse(JSON.stringify(p.text));cancelDraft();clearTimeout(savePT.t);clearTimeout(saveTX.t);
 if(appState.database)await appState.writeFullBackup([[draftKey,await draftRows(photos)],['photo',settings],['ptext',text]]);else{await put('photo',settings);await put('ptext',text)}
 const previousPhotos=PH;PH=photos;resetPhotoHistory(previousPhotos);P=settings;TX=text;SEL=null;TSEL=null;activeProject=p.id;adjLut=null;photoBaseKey='';photoFrameKey='';PT='ph';show('photo');
 }catch(e){for(const v of photos)if(!PH.includes(v))URL.revokeObjectURL(v.url);throw e}
}
ACT.projectOpen=async id=>{if(projectBusy)return;const p=projects.find(v=>v.id===id);if(!p)return;if(PH.length&&!await ask('現在の編集内容は保存しましたか？ 保存していない変更は失われます。','再開する'))return;if(projectBusy)return;projectBusy=true;try{await applyProject(await projectRead(projectKey(p.id)))}catch{toast('作品を読み込めませんでした')}finally{projectBusy=false}};
ACT.projectNew=async()=>{if(projectBusy)return;if(PH.length&&!await ask('現在の編集内容は保存しましたか？ 保存していない変更は失われます。','新しく作る'))return;if(projectBusy)return;projectBusy=true;try{cancelDraft();clearTimeout(savePT.t);clearTimeout(saveTX.t);if(appState.database)await appState.writeFullBackup([[draftKey,[]],['photo',{...PD}],['ptext',[]]]);else{await put('photo',{...PD});await put('ptext',[])}const previousPhotos=PH;PH=[];resetPhotoHistory(previousPhotos);P={...PD};TX=[];SEL=null;TSEL=null;activeProject=null;adjLut=null;photoBaseKey='';photoFrameKey='';PT='ph';show('photo')}catch{toast('新しい作品を作れませんでした')}finally{projectBusy=false}};
ACT.projectDelete=async id=>{if(projectBusy||!await ask('保存した作品を削除しますか？','削除する'))return;if(projectBusy)return;projectBusy=true;try{const next=projects.filter(p=>p.id!==id);await projectWrite([[projectIndexKey,next]],[projectKey(id),...projectUnused(projects,next)]);projects=next;if(activeProject===id)activeProject=null;projectMenu()}catch{toast('作品を削除できませんでした')}finally{projectBusy=false}};

// Session-only edits. Keep original decoded photos by URL and snapshot only their placement.
const photoHistory={past:[],future:[],current:null,images:new Map(),group:null,session:0};
function photoHistoryButtons(){
 const undo=$('pUndo'),redo=$('pRedo');
 if(undo)undo.disabled=!photoHistory.past.length;
 if(redo)redo.disabled=!photoHistory.future.length;
}
function capturePhotoEdit(){
 const photos=PH.map(({url,im,x,y,z,rot})=>{
  photoHistory.images.set(url,im);
  return {url,x,y,z,rot};
 });
 const settings={...P},text=TX.map(({_b,...item})=>({...item, ...(item.stamp?{stamp:[...item.stamp]}:{})}));
 return {photos,settings,text,key:JSON.stringify([photos,settings,text])};
}
function releaseUnusedPhotoURLs(){
 const keep=new Set(PH.map(p=>p.url));
 for(const state of [...photoHistory.past,photoHistory.current,...photoHistory.future]){
  for(const photo of state?.photos||[])keep.add(photo.url);
 }
 for(const url of photoHistory.images.keys())if(!keep.has(url)){
  const im=photoHistory.images.get(url);if(im)photoPreviewCache.delete(im);URL.revokeObjectURL(url);photoHistory.images.delete(url);
 }
}
function resetPhotoHistory(previous){
 for(const {url,im} of previous)photoHistory.images.set(url,im);
 photoHistory.past=[];photoHistory.future=[];photoHistory.current=null;
 photoHistory.group=null;photoHistory.session++;releaseUnusedPhotoURLs();
}
function recordPhotoEdit(group=null){
 fixTpl();
 const state=capturePhotoEdit(),history=photoHistory;
 if(history.current?.key===state.key)return;
 scheduleDraft();
 if(history.current&&(!group||group!==history.group)){
  history.past.push(history.current);
  if(history.past.length>30)history.past.shift();
 }
 history.current=state;history.group=group;history.future=[];
 releaseUnusedPhotoURLs();photoHistoryButtons();
}
function stepPhotoHistory(from,to){
 const history=photoHistory,state=history[from].pop();
 if(!state)return;
 history[to].push(history.current);history.current=state;history.group=null;
 const live=new Map(PH.map(photo=>[photo.url,photo]));
 PH=state.photos.map(photo=>Object.assign(live.get(photo.url)||{im:history.images.get(photo.url)},photo));
 P={...state.settings};TX=state.text.map(item=>({...item,...(item.stamp?{stamp:[...item.stamp]}:{})}));
 SEL=null;TSEL=null;GUIDE={on:false,x:false,y:false,lvl:false};adjLut=null;
 clearTimeout(adjT);
 const panel=$('photoSettings'),scroll=panel.scrollTop,expanded=$('photoDrawer').dataset.open==='true';
 savePT();saveTX();show('photo');
 if(expanded)setDrawerExpanded(true);
 $('photoSettings').scrollTop=scroll;
}
ACT.pUndo=()=>stepPhotoHistory('past','future');
ACT.pRedo=()=>stepPhotoHistory('future','past');
ACT.pClearCanvas=()=>{
 if(projectBusy)return;
 recordPhotoEdit();
 photoHistory.session++;
 const {ratio,size,fmt}=P;
 PH=[];TX=[];P={...PD,ratio,size,fmt};
 SEL=null;TSEL=null;GUIDE={on:false,x:false,y:false,lvl:false};
 clearTimeout(adjT);adjLut=null;
 recordPhotoEdit();savePT();saveTX();
 show('photo');
 trimStampAtlases();
};

const RATIOS=['1:1','4:5','3:4','2:3','9:16','3:2','4:3'],NCOLS=['#ed8e9e','#b96e83','#f2a65a','#f4c84b','#7fb38a','#7aa6d6','#9b86c9','#6b4743','#ffffff'],BGS=['#ffffff','#fff3e6','#fbe1e9','#ece4f6','#e3eedc','#353535'];
const savePT=()=>{scheduleDraft();clearTimeout(savePT.t);savePT.t=setTimeout(()=>put('photo',P).catch(()=>{}),400)};
const ADJ=['exp','bri','con','hil','sha','sat','warm'];let adjLut=null,adjT=0;
const adjOn=()=>ADJ.some(k=>+P[k]);
function mkLut(){const L=new Uint8ClampedArray(256),e=Math.pow(2,(+P.exp||0)/50),g=Math.pow(2,-(+P.bri||0)/100),cc=1+(+P.con||0)/100,h=(+P.hil||0)/100,sh=(+P.sha||0)/100,sm=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};for(let i=0;i<256;i++){let v=Math.min(1,i/255*e);v=Math.pow(v,g);v=(v-.5)*cc+.5;v+=h*.3*sm(.5,1,v);v+=sh*.3*(1-sm(0,.5,v));L[i]=Math.round(Math.max(0,Math.min(1,v))*255)}return L}
const photoLooks=[['オリジナル',1,1,0,0,0],['自然光',1.04,1.02,5,5,5],['ミルク',.87,.89,17,15,14],['桜',.95,.92,16,4,9],['焼き菓子',1.07,1.12,10,3,-7],['透明感',1.02,.91,2,8,14],['桃',.96,1.1,16,8,3],['朝霧',.82,.78,12,16,18],['琥珀',1.12,1.18,10,1,-13],['ソーダ',.96,.95,-5,10,13],['ラベンダー',.93,.87,9,2,16],['生成り',.92,.8,13,10,2],['くっきり',1.17,1.08,1,1,1],['シネマ',1.12,.72,-4,2,5],['ローズ',1.03,.98,12,-5,3],['モノクロ',1.06,0,0,0,0]];
function grade(data,i,t){const [,c,s,r,g,b]=photoLooks[i],a=data.data;for(let p=0;p<a.length;p+=4){const y=.299*a[p]+.587*a[p+1]+.114*a[p+2];for(let k=0;k<3;k++){const v=a[p+k],offset=k===0?r:k===1?g:b;a[p+k]=v+t*(((y+(v-y)*s-128)*c+128+offset)-v)}}}
function paintLookShelf(){
 const shelf=$('lookShelf');if(!shelf)return;
 const original=PH[SEL]?.im||PH[0]?.im,im=original?previewPhotoSource(original,240):null;
 for(const b of shelf.children){
  const i=Number(b.dataset.id),c=b.querySelector('canvas');b.classList.toggle('on',i===Number(P.look||0));b.setAttribute('aria-pressed',String(i===Number(P.look||0)));
  if(c.previewImage===im&&c.built)continue;
  c.previewImage=im;c.built=true;const x=c.getContext('2d');x.clearRect(0,0,80,52);
  if(im){const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height,scale=Math.max(80/iw,52/ih);x.drawImage(im,(80-iw*scale)/2,(52-ih*scale)/2,iw*scale,ih*scale)}
  else{const g=x.createLinearGradient(0,0,80,52);g.addColorStop(0,'#e5b8ab');g.addColorStop(.5,'#f6e6c4');g.addColorStop(1,'#98ada1');x.fillStyle=g;x.fillRect(0,0,80,52)}
  const d=x.getImageData(0,0,80,52);grade(d,i,1);x.putImageData(d,0,0)
 }
}
ACT.photoLook=id=>{P.look=Number(id);paintLookShelf();draw();savePT()};
let photoPreviewCache=new WeakMap();
function previewPhotoSource(im,cap){
 const k=Math.min(1,cap/Math.max(im.naturalWidth,im.naturalHeight));
 if(k>=1)return im;
 let variants=photoPreviewCache.get(im);if(!variants){variants=new Map();photoPreviewCache.set(im,variants)}if(variants.has(cap))return variants.get(cap);
 const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(im.naturalWidth*k));canvas.height=Math.max(1,Math.round(im.naturalHeight*k));
 canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);for(const key of variants.keys())if(key!==240&&cap!==240)variants.delete(key);variants.set(cap,canvas);return canvas;
}
function photoEditWidth(outputWidth,ratio,exporting){
 if(exporting)return outputWidth;
 // Never upscale the selected export width. Cap the longest preview side at 1100 px.
 return Math.max(1,Math.min(outputWidth,Math.round(1100/Math.max(1,ratio))));
}
function photoAdjustmentCap(p){
 if(EXP)return Math.max(1200,+P.size||1600);
 return Math.min(1200,Math.max(640,Math.round(Math.max(+$('cv')?.width||0,+$('cv')?.height||0)*Math.max(1,Math.min(2,p.z||1)))));
}
function adjSrc(p){const effect=photoLooks[P.look]&&+P.look&&+P.mix;if(!adjOn()&&!effect)return EXP?p.im:previewPhotoSource(p.im,photoAdjustmentCap(p));const key=[...ADJ,'look','mix'].map(k=>P[k]).join(','),cap=photoAdjustmentCap(p);if(p.ak===key&&p.ac&&p.acap===cap)return p.ac;const im=p.im,k=Math.min(1,cap/Math.max(im.naturalWidth,im.naturalHeight)),cv=p.ac||document.createElement('canvas');cv.width=Math.max(1,Math.round(im.naturalWidth*k));cv.height=Math.max(1,Math.round(im.naturalHeight*k));const x=cv.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0,cv.width,cv.height);const d=x.getImageData(0,0,cv.width,cv.height),a=d.data,T=adjLut||(adjLut=mkLut()),sat=1+(+P.sat||0)/100,w=(+P.warm||0)/100*28;if(effect)grade(d,+P.look,+P.mix/100);for(let i=0;i<a.length;i+=4){let r=T[a[i]],g=T[a[i+1]],b=T[a[i+2]];if(sat!==1){const l=.299*r+.587*g+.114*b;r=l+(r-l)*sat;g=l+(g-l)*sat;b=l+(b-l)*sat}if(w){r+=w;g+=w*.25;b-=w}a[i]=r;a[i+1]=g;a[i+2]=b}x.putImageData(d,0,0);p.ac=cv;p.ak=key;p.acap=cap;return cv}
ACT.adjReset=()=>{ADJ.forEach(k=>P[k]=0);adjLut=null;savePT();show('photo')};
function comps(n){const r=[],rec=(left,c)=>{if(!left){r.push(c);return}if(c.length>=4)return;for(let k=Math.min(4,left);k>=1;k--)rec(left-k,[...c,k])};rec(n,[]);return r}
function norm(k,a){if(k==='c'&&a.length===1)return 'r:'+Array(a[0]).fill(1);if(k==='c'&&a.every(v=>v===1))return 'r:'+a.length;return k+':'+a}
function tpls(n){if(n<=1)return['r:1'];const gr=[];for(let c=2;c<=4;c++)if(c<n&&n%c)gr.push('g:'+c);const c=comps(n).map(a=>({a,s:Math.max(...a)-Math.min(...a)+Math.abs(a.length-Math.sqrt(n))*.7+(a.length===1&&n>3?9:0)})).sort((x,y)=>x.s-y.s).slice(0,7),o=[];for(const{a}of c){o.push(norm('r',a));if(!(a.length===a[0]&&a.every(v=>v===a[0])))o.push(norm('c',a))}const all=[...new Set(o)];return[...all.slice(0,2),...gr,...all.slice(2)].slice(0,14)}
function rects(t,W,H,o,g){let [k,s]=t.split(':');if(k==='g'){const c=+s,r=Math.ceil(cells()/c);k='r';s=Array(r).fill(c).join(',')}const a=s.split(',').map(Number),R=a.length,out=[];if(k==='r'){const h=(H-2*o-g*(R-1))/R;a.forEach((c,i)=>{const w=(W-2*o-g*(c-1))/c;for(let j=0;j<c;j++)out.push([o+j*(w+g),o+i*(h+g),w,h])})}else{const w=(W-2*o-g*(R-1))/R;a.forEach((c,i)=>{const h=(H-2*o-g*(c-1))/c;for(let j=0;j<c;j++)out.push([o+i*(w+g),o+j*(h+g),w,h])})}return out}
const cells=()=>P.cells==='auto'?Math.max(1,PH.length):+P.cells;
function fixTpl(){const l=tpls(cells());if(!l.includes(P.tpl))P.tpl=l[0];return l}
const rr=(c,x,y,w,h,r)=>{r=Math.max(0,Math.min(r,w/2,h/2));c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()};
const ell=(c,x,y,a,b,col)=>{c.fillStyle=col;c.beginPath();c.ellipse(x,y,a,b,0,0,Math.PI*2);c.fill()};
function kitty(c,x,y,w,h){c.save();c.translate(x+w/2,y+h/2);const s=Math.min(w,h)*.0035;c.scale(s,s);const k=P.catc;ell(c,0,32,22,24,k);c.fillStyle=k;c.beginPath();c.moveTo(-32,-4);c.lineTo(-34,-44);c.lineTo(-9,-25);c.lineTo(9,-25);c.lineTo(34,-44);c.lineTo(32,-4);c.fill();ell(c,0,-4,36,29,k);ell(c,-13,-7,3,4,'#79534f');ell(c,13,-7,3,4,'#79534f');ell(c,-24,5,6,3,'#e9a5aa');ell(c,24,5,6,3,'#e9a5aa');c.strokeStyle='#79534f';c.lineWidth=2;c.beginPath();c.moveTo(-5,5);c.quadraticCurveTo(0,11,5,5);c.stroke();c.restore()}
function numMark(c,i,x,y,w,h){
 const cellSize=Math.min(w,h),fs=Math.round(cellSize*P.nsize/100),t=String((+P.start||0)+i);
 // Keep the visible outline clear of the rounded corner, even with larger corner radii.
 const cornerInset=cellSize*P.round/100*(1-Math.SQRT1_2);
 c.save();
 c.font=`900 ${fs}px "Zen Maru Gothic","Arial Rounded MT Bold","Hiragino Maru Gothic ProN",sans-serif`;
 c.lineJoin='round';
 c.lineCap='round';
 if(P.nstyle==='circle'){
  const r=Math.max(fs*.72,c.measureText(t).width/2+fs*.32),stroke=fs*.08;
  const inset=Math.max(fs*.18,cornerInset)+stroke/2;
  const cx=x+inset+r,cy=y+inset+r;
  ell(c,cx,cy,r,r,P.ncol);
  c.strokeStyle='#fff';
  c.lineWidth=stroke;
  c.beginPath();
  c.arc(cx,cy,r,0,Math.PI*2);
  c.stroke();
  c.fillStyle=P.ncol.toLowerCase()==='#ffffff'?'#6b4743':'#fff';
  c.textAlign='center';
  c.textBaseline='middle';
  c.fillText(t,cx,cy+fs*.04);
 }else{
  const cute=P.nstyle==='cute',stroke=fs*(cute?.24:.13);
  const inset=Math.max(fs*.26,cornerInset)+stroke/2;
  c.textBaseline='top';
  const {actualBoundingBoxLeft,actualBoundingBoxAscent}=c.measureText(t);
  const tx=x+inset+actualBoundingBoxLeft,ty=y+inset+actualBoundingBoxAscent;
  c.strokeStyle=cute?P.ncol:'#fff';
  c.lineWidth=stroke;
  c.strokeText(t,tx,ty);
  if(cute){
   c.strokeStyle='#fff';
   c.lineWidth=fs*.13;
   c.strokeText(t,tx,ty);
  }
  c.fillStyle=cute?P.ncol:'#59463d';
  c.fillText(t,tx,ty);
 }
 c.restore();
}
const frameSource=document.createElement('canvas');
const frameThumbSource=document.createElement('canvas');
const framedPhotoCache=document.createElement('canvas');
const photoImageIds=new WeakMap();let nextPhotoImageId=0;
let photoBaseKey='',photoFrameKey='',photoAssetVersion=0;
const galleryKeys=new WeakMap();
function photoImageId(im){if(!photoImageIds.has(im))photoImageIds.set(im,++nextPhotoImageId);return photoImageIds.get(im)}
function photoBackgroundKey(W,H){
 return JSON.stringify([W,H,EXP,P.tpl,P.cells,P.gap,P.outer,P.round,P.fit,P.bg,...ADJ.map(k=>P[k]),P.look,P.mix,PH.map(p=>[photoImageId(p.im),p.x,p.y,p.z,p.rot])]);
}
function releasePhotoRenderCaches(){
 if(pendingPhotoDraw){cancelAnimationFrame(pendingPhotoDraw);pendingPhotoDraw=0}
 for(const p of PH){if(p.ac){p.ac.width=1;p.ac.height=1}delete p.ac;delete p.ak;delete p.acap}
 photoPreviewCache=new WeakMap();for(const canvas of [frameSource,frameThumbSource,framedPhotoCache]){canvas.width=1;canvas.height=1}
 photoBaseKey='';photoFrameKey='';adjLut=null;releaseUnusedPhotoURLs();if(!atlasBatch&&!EXP)for(const [g,a] of atlases)if(a.loaded)atlases.delete(g);
}
function photoAssetsChanged(){photoAssetVersion++;if(appState.page==='photo')draw()}
let pendingPhotoDraw=0;
function queuePhotoDraw(){if(!pendingPhotoDraw)pendingPhotoDraw=requestAnimationFrame(()=>{pendingPhotoDraw=0;if(appState.page==='photo')draw()})}
document.fonts?.addEventListener?.('loadingdone',()=>{photoAssetsChanged();txPreviews()});
function drawFrameNumbers(c,id,W,H){
 c.save();
 const p=PhotoFrames.pose(id,W,H);
 c.transform(p.a,p.b,p.c,p.d,p.e,p.f);
 hit.forEach(([x,y,w,h],i)=>{if(PH[i]&&P.nums)numMark(c,i,x,y,w,h)});
 c.restore();
}
function drawFrameText(c,W,H,updateBounds){
 for(const T of TX){const b=drawText(c,T,W,H,undefined,!updateBounds);if(updateBounds)T._b=b}
}
function drawFrameLogo(c,W,H){
 const lg=String(P.logo||'').trim();if(!lg)return;
 c.save();c.font=`700 ${Math.round(W*.028)}px "Zen Maru Gothic",sans-serif`;
 c.textAlign='right';c.textBaseline='bottom';c.strokeStyle='#fff';
 c.lineWidth=W*.006;c.lineJoin='round';
 c.strokeText(lg,W-W*.02,H-W*.02);c.fillStyle='#79534f';
 c.fillText(lg,W-W*.02,H-W*.02);c.restore();
}
function compositeFrame(cv){
 const preview=PT==='frames'&&!EXP,W=cv.width,H=cv.height,c=cv.getContext('2d');
 if(P.frame==='none'){c.drawImage(frameSource,0,0)}
 else{
  const key=JSON.stringify([photoBaseKey,P.frame,photoAssetVersion]);
  if(photoFrameKey!==key){
   if(framedPhotoCache.width!==W)framedPhotoCache.width=W;
   if(framedPhotoCache.height!==H)framedPhotoCache.height=H;
   const fc=framedPhotoCache.getContext('2d');fc.setTransform(1,0,0,1,0,0);fc.clearRect(0,0,W,H);
   PhotoFrames.render(fc,frameSource,P.frame);photoFrameKey=key;
  }
  c.drawImage(framedPhotoCache,0,0);
 }
 if(!preview)return;
 const shelf=$('photoFrames');if(!shelf)return;
 const buttons=[...shelf.querySelectorAll('button')];if(!buttons.length)return;
 for(const btn of buttons)btn.setAttribute('aria-pressed',String(btn.dataset.id===P.frame));
 const longest=Math.min(360,Math.max(180,Math.ceil(Math.max(...buttons.map(b=>b.clientHeight))*(window.devicePixelRatio||1))));
 const scale=longest/Math.max(W,H),tw=Math.max(1,Math.round(W*scale)),th=Math.max(1,Math.round(H*scale));
 const key=JSON.stringify([photoBaseKey,photoAssetVersion,tw,th,P.nums,P.start,P.nstyle,P.ncol,P.nsize,P.logo]);
 if(galleryKeys.get(shelf)===key)return;
 if(frameThumbSource.width!==tw)frameThumbSource.width=tw;
 if(frameThumbSource.height!==th)frameThumbSource.height=th;
 const small=frameThumbSource.getContext('2d');small.clearRect(0,0,tw,th);small.drawImage(frameSource,0,0,tw,th);
 for(const btn of buttons){
  const tile=btn.querySelector('canvas'),id=btn.dataset.id;
  if(tile.width!==tw)tile.width=tw;if(tile.height!==th)tile.height=th;
  const c=tile.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,tw,th);
  PhotoFrames.render(c,frameThumbSource,id);
  c.save();c.scale(tw/W,th/H);drawFrameNumbers(c,id,W,H);drawFrameLogo(c,W,H);c.restore();
 }
 galleryKeys.set(shelf,key);
}
PhotoFrames.plume.addEventListener('load',photoAssetsChanged);
ACT.photoFrame=id=>{if(!Object.hasOwn(PhotoFrames.choices,id))return;P.frame=id;draw();savePT()};
function draw(){const cv=$('cv');if(!cv)return;
 $('cvw').classList.toggle('atelier-empty',!PH.length && !TX.length && !P.logo && P.frame==='none');
 fixTpl();const c=cv.getContext('2d'),[a,b]=P.ratio.split(':').map(Number),W=photoEditWidth(+P.size,b/a,EXP),H=Math.round(W*b/a),m=Math.min(W,H),g=P.gap*m/100,o=P.outer*m/100;if(pendingPhotoDraw){cancelAnimationFrame(pendingPhotoDraw);pendingPhotoDraw=0}if(cv.width!==W)cv.width=W;if(cv.height!==H)cv.height=H;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,W,H);hit=rects(P.tpl,W,H,o,g);const key=photoBackgroundKey(W,H);if(photoBaseKey!==key){if(frameSource.width!==W)frameSource.width=W;if(frameSource.height!==H)frameSource.height=H;const c=frameSource.getContext('2d');c.setTransform(1,0,0,1,0,0);c.fillStyle=P.bg;c.fillRect(0,0,W,H);hit.forEach(([x,y,w,h],i)=>{const p=PH[i];c.save();rr(c,x,y,w,h,Math.min(w,h)*P.round/100);c.clip();if(p){const im=p.im,rot=(p.rot||0)%360,sw=rot%180?im.naturalHeight:im.naturalWidth,sh=rot%180?im.naturalWidth:im.naturalHeight;let k=P.fit==='cover'?Math.max(w/sw,h/sh):Math.min(w/sw,h/sh);k*=p.z;if(P.fit==='contain'){c.fillStyle='#fff';c.fillRect(x,y,w,h)}c.translate(x+w/2+p.x*w/100,y+h/2+p.y*h/100);c.rotate(rot*Math.PI/180);const dw=im.naturalWidth*k,dh=im.naturalHeight*k;c.drawImage(adjSrc(p),-dw/2,-dh/2,dw,dh)}else{}c.restore()});photoBaseKey=key;photoFrameKey=''}compositeFrame(cv);drawFrameNumbers(c,P.frame,W,H);c.save();c.setTransform(PhotoFrames.pose(P.frame,W,H));hit.forEach(([x,y,w,h],i)=>{const p=PH[i];if(i===SEL&&p&&!EXP){c.save();c.strokeStyle='#e0567f';c.lineWidth=Math.max(5,W*.007);c.setLineDash([W*.018,W*.012]);rr(c,x+c.lineWidth/2,y+c.lineWidth/2,w-c.lineWidth,h-c.lineWidth,Math.min(w,h)*P.round/100);c.stroke();c.restore()}});c.restore();drawFrameText(c,W,H,true);if(GUIDE.on&&!EXP){const ln=(a,b,d,e)=>{c.beginPath();c.moveTo(a,b);c.lineTo(d,e);c.stroke()};c.save();c.lineWidth=Math.max(2,W*.0025);c.strokeStyle='#ffffffb0';c.setLineDash([W*.012,W*.009]);for(const f of[1/3,2/3]){ln(f*W,0,f*W,H);ln(0,f*H,W,f*H)}c.setLineDash([]);c.lineWidth=Math.max(3,W*.004);c.strokeStyle='#ff4f8b';if(GUIDE.x)ln(W/2,0,W/2,H);if(GUIDE.y)ln(0,H/2,W,H/2);const T=curTx(),lab=[];if(GUIDE.x||GUIDE.y)lab.push(GUIDE.x&&GUIDE.y?'ど真ん中 ✓':GUIDE.x?'左右の中央 ✓':'上下の中央 ✓');if(GUIDE.lvl&&T){c.strokeStyle='#18b89a';ln(0,T.y*H,W,T.y*H);lab.push('まっすぐ ✓')}if(lab.length){const fs=W*.032,t=lab.join('  ');c.font=`900 ${fs}px "Zen Maru Gothic",sans-serif`;const tw=c.measureText(t).width;c.fillStyle='#ff4f8bE6';rr(c,W/2-tw/2-fs*.7,fs*.6,tw+fs*1.4,fs*1.7,fs*.85);c.fill();c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.fillText(t,W/2,fs*1.45)}c.restore()}posHandles();drawFrameLogo(c,W,H);const over=PH.length>hit.length;$('pstat').textContent=over?`写真${PH.length}枚に対して枠が${hit.length}個です。枠の数を増やしてね`:`${+P.size} × ${Math.round(+P.size*b/a)} px · 写真 ${PH.length}/${hit.length}枠`;$('pSave').disabled=!PH.length}
const tplSvg=t=>{const[a,b]=P.ratio.split(':').map(Number),W=60,H=Math.round(60*b/a),r=rects(t,W,H,3,3),n=cells();return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><rect width="${W}" height="${H}" rx="4" fill="#f6eef0"/>${r.map(([x,y,w,h],i)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${i<n?'#e5c6cf':'#f6eef0'}" ${i<n?'':'stroke="#e5c6cf" stroke-dasharray="2 2"'}/>`).join('')}</svg>`};
const rng=(k,l,min,max,st,u='%')=>`<label class="rv" for="p_${k}">${l}<span id="pv_${k}" data-for="p_${k}" class="numtap">${P[k]}${u}</span></label><input type="range" id="p_${k}" data-p="${k}" data-u="${u}" min="${min}" max="${max}" step="${st}" value="${P[k]}">`;
const swatch=(k,list)=>`<div class="sw">${list.map(cl=>`<button data-act="pSw" data-id="${k}|${cl}" class="${P[k].toLowerCase()===cl?'on':''}" style="background:${cl}" aria-label="${cl}"></button>`).join('')}<input type="color" data-p="${k}" value="${P[k]}" aria-label="色を選ぶ"></div>`;
let expandedAtelier=false;
V.photo=()=>`<section class="card psticky"><div id="cvw"><canvas id="cv" width="1600" height="1600"></canvas><div id="th" hidden><button class="thb" data-act="xMenu" data-h="tl" aria-label="編集">•••</button><button class="thb" data-act="xDelNow" data-h="tr" aria-label="削除">✕</button><button class="thb" data-act="xDup" data-h="bl" aria-label="複製">+1</button><button class="thb" id="throt" data-h="br" aria-label="回転・拡大">⟳</button></div></div><div class="row" style="margin-top:6px;flex-wrap:nowrap"><small id="pstat" style="flex:1;min-width:0"></small><button id="atelierExpand" type="button" aria-pressed="${expandedAtelier}" aria-label="写真の表示を拡大">${expandedAtelier?'戻す':'拡大'}</button><div class="photo-history">
 <button type="button" data-act="pClearCanvas" aria-label="キャンバスを全消去" title="キャンバスを全消去"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg></button>
 <button type="button" id="pUndo" data-act="pUndo" aria-label="戻る" disabled><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m8 5-5 5 5 5M3 10h11a5 5 0 0 1 0 10h-3"/></svg></button>
 <button type="button" id="pRedo" data-act="pRedo" aria-label="やり直す" disabled><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m16 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10h3"/></svg></button>
 </div><button class="pri" id="pSave" data-act="pSave" style="flex:none;min-height:40px">保存 ♡</button></div><div class="ptabs"><button data-act="pTab" data-id="ph" class="${PT==='ph'?'on':''}">写真</button><button data-act="pTab" data-id="lay" class="${PT==='lay'?'on':''}">レイアウト</button><button data-act="pTab" data-id="des" class="${PT==='des'?'on':''}">デザイン</button><button data-act="pTab" data-id="adj" class="${PT==='adj'?'on':''}">フィルター</button><button data-act="pTab" data-id="num" class="${PT==='num'?'on':''}">番号</button><button data-act="pTab" data-id="tx" class="${PT==='tx'?'on':''}">文字</button><button data-act="pTab" data-id="stamps" class="${PT==='stamps'?'on':''}">スタンプ</button><button data-act="pTab" data-id="frames" class="${PT==='frames'?'on':''}">フレーム</button><button data-act="pTab" data-id="erase" class="${PT==='erase'?'on':''}">消しゴム</button></div></section>
<div id="drawerSlot"><div id="photoDrawer"><button type="button" id="photoDrawerToggle" aria-expanded="false" aria-controls="photoSettings" aria-label="設定欄を広げる"></button><div id="photoSettings" role="region" aria-label="写真の編集設定"><div id="pout" class="card" hidden><p class="mute">うまく保存できない時は、下の画像を長押し →「"写真"に保存」</p><img id="poutimg" alt="完成したコラージュ"></div>
<section class="card" data-tab="ph" ${PT==='ph'?'':'hidden'}><div class="photo-actions"><div class="row"><label class="pick"><span id="photoImportStatus" role="status">＋ 写真を追加</span><input type="file" id="pfiles" accept="image/*" multiple hidden></label>${PH.length?'<button class="ghost" style="flex:0 0 auto" data-act="pClear">全部外す</button>':''}</div><button class="wide ghost" data-act="projects">My Projects ♡</button><button class="wide ghost" data-act="presets">My Presets ♡</button></div><div class="pthumbs" id="pthumbs"></div><small>最大12枚。← で順番を入れ替え、× で外します。</small><div id="psel" class="fxp"></div><small>タップ：写真を選ぶ（回転・サイズ・入れ替え）／ ドラッグ：位置調整 ／ 長押し→ドラッグ：入れ替え ／ 2本指：拡大縮小 ／ 空き枠タップ：写真を追加</small></section>
<section class="card" data-tab="lay" ${PT==='lay'?'':'hidden'}><h2>比率</h2><div class="chips" id="pratio">${RATIOS.map(r=>{const[a,b]=r.split(':').map(Number),k=22/Math.max(a,b);return `<button class="chip ${P.ratio===r?'on':''}" data-act="pRatio" data-id="${r}"><i style="width:${Math.round(a*k)}px;height:${Math.round(b*k)}px"></i>${r}</button>`}).join('')}</div><div class="row"><h2 style="margin:10px 0 0">レイアウト</h2><select id="p_cells" data-p="cells" style="flex:0 0 auto;width:auto" aria-label="枠の数"><option value="auto">枠：写真の枚数</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${String(P.cells)===String(i+1)?'selected':''}>枠：${i+1}</option>`).join('')}</select></div><div class="tg" id="ptg"></div></section>
<section class="card" data-tab="adj" ${PT==='adj'?'':'hidden'}><h2>フィルター</h2><div id="lookShelf" style="display:flex;overflow-x:auto;gap:6px">${photoLooks.map(([name],i)=>`<button class="chip" data-act="photoLook" data-id="${i}" style="display:grid;flex:none;justify-items:center"><canvas width="80" height="52" style="width:66px;border-radius:7px"></canvas>${name}</button>`).join('')}</div>${rng('mix','フィルターの強さ',0,100,1)}<h2>写真の調整</h2><small>iPhoneの写真編集のように、全部の写真にまとめて反映されます</small>${rng('exp','露出',-100,100,1,'')}${rng('bri','明るさ',-100,100,1,'')}${rng('con','コントラスト',-100,100,1,'')}${rng('hil','ハイライト',-100,100,1,'')}${rng('sha','シャドウ',-100,100,1,'')}${rng('sat','彩度',-100,100,1,'')}${rng('warm','暖かみ',-100,100,1,'')}<button class="ghost wide" data-act="adjReset" style="margin-top:12px">調整をリセット</button></section>
<section class="card" data-tab="erase" ${PT==='erase'?'':'hidden'}><h2>消しゴム</h2><small>上の写真をタップすると補修画面が開きます。そこで消したい部分をなぞって「適用」を押してください。</small><div id="eraseList" class="pthumbs"></div></section>
<section class="card" data-tab="tx" ${PT==='tx'?'':'hidden'}><div id="ptext"></div></section>
<section class="card" data-tab="stamps" ${PT==='stamps'?'':'hidden'}><div id="stampGroup" role="group" aria-label="スタンプのシリーズ">${stampSeries.map(([name],i)=>`<button type="button" data-series="${i}" aria-pressed="${i===stampGroup}">${esc(name)}</button>`).join('')}</div><div id="stampTools"></div><div id="stampGrid" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;"></div></section><section class="card" data-tab="num" ${PT==='num'?'':'hidden'}><h2>番号</h2><label class="inl"><input type="checkbox" data-p="nums" ${P.nums?'checked':''}> 左上に番号をつける</label><div class="g2"><div><label for="p_start">開始番号</label><input type="number" id="p_start" data-p="start" min="0" max="999" value="${P.start}" inputmode="numeric"></div><div><label for="p_nstyle">スタイル</label><select id="p_nstyle" data-p="nstyle"><option value="cute" ${P.nstyle==='cute'?'selected':''}>手書き風・二重縁</option><option value="circle" ${P.nstyle==='circle'?'selected':''}>まる</option><option value="plain" ${P.nstyle==='plain'?'selected':''}>シンプル</option></select></div></div><label>番号の色</label>${swatch('ncol',NCOLS)}${rng('nsize','番号の大きさ',8,34,1)}</section>
<section class="card" data-tab="frames" ${PT==='frames'?'':'hidden'}><div id="photoFrames" role="group" aria-label="写真フレーム">${Object.entries(PhotoFrames.choices).map(([id,name])=>`<button type="button" data-act="photoFrame" aria-label="${name}" data-id="${id}" aria-pressed="${P.frame===id}"><canvas aria-hidden="true"></canvas></button>`).join('')}</div></section><section class="card" data-tab="des" ${PT==='des'?'':'hidden'}><h2>間隔・デザイン</h2>${rng('gap','写真同士の間隔',0,6,.5)}${rng('outer','外側の余白',0,8,.5)}${rng('round','写真の角丸',0,50,1)}<label>背景色</label>${swatch('bg',BGS)}<div class="g2"><div><label for="p_fit">写真の収め方</label><select id="p_fit" data-p="fit"><option value="cover" ${P.fit==='cover'?'selected':''}>枠いっぱい</option><option value="contain" ${P.fit==='contain'?'selected':''}>全体を残す</option></select></div><div><label for="p_size">出力サイズ</label><select id="p_size" data-p="size">${[1200,1600,2000,800].map(s=>`<option ${+P.size===s?'selected':''}>${s}</option>`).join('')}</select></div></div><label for="p_logo">ショップ名・ロゴ（任意）</label><input id="p_logo" data-p="logo" maxlength="40" value="${esc(P.logo)}" placeholder="ショップ名"><label for="p_fmt">形式</label><select id="p_fmt" data-p="fmt"><option value="image/jpeg" ${P.fmt==='image/jpeg'?'selected':''}>JPEG</option><option value="image/png" ${P.fmt==='image/png'?'selected':''}>PNG</option></select><button class="ghost wide" data-act="pReset" style="margin-top:12px">デザインを初期設定に戻す</button></section></div></div></div>`;
function setDrawerExpanded(open,visibleHeight=0){
 if(sideTools.matches)open=false;
 const drawer=$('photoDrawer'),toggle=$('photoDrawerToggle');
 if(!drawer)return;
 const view=$('view').getBoundingClientRect(),slot=$('drawerSlot').getBoundingClientRect();
 const photo=$('cv').getBoundingClientRect();
 const previewTools=['lay','des','adj','num','tx'].includes(PT);
 const sheetTop=visibleHeight?Math.max(view.top,slot.bottom-visibleHeight):previewTools?photo.bottom-photo.height*.1:photo.top+photo.height/2;
 drawer.style.setProperty('--sheet-top',Math.min(0,sheetTop-slot.top)+'px');
 drawer.style.setProperty('--sheet-left',Math.min(0,(previewTools?photo.right-photo.width*.1:view.left+(slot.left-view.left)*.25)-slot.left)+'px');
 if(!open&&PT==='ph'&&$('pout').hidden)$('photoSettings').scrollTop=0;
 drawer.dataset.open=String(open);
 toggle.setAttribute('aria-expanded',String(open));
 toggle.setAttribute('aria-label',open?'設定欄を戻す':'設定欄を広げる');
}
// Safari can pan the visual viewport independently while the software keyboard animates.
function syncTextViewport(){
 const root=document.documentElement,v=window.visualViewport;
 const typing=root.classList.contains('photo-studio')&&document.activeElement?.id==='xtext';
 const keyboard=Boolean(typing&&v&&Math.abs(v.scale-1)<.05&&window.innerHeight-v.height>90);
 root.classList.toggle('text-keyboard',keyboard);
 if(keyboard){
  root.style.setProperty('--typing-height',v.height+'px');
  root.style.setProperty('--typing-top',v.offsetTop+'px');
 }else{
  root.style.removeProperty('--typing-height');
  root.style.removeProperty('--typing-top');
 }
}
window.visualViewport?.addEventListener('resize',syncTextViewport);
window.visualViewport?.addEventListener('scroll',syncTextViewport);
document.addEventListener('focusin',syncTextViewport);
document.addEventListener('focusout',e=>{
 if(e.target.id==='xtext')requestAnimationFrame(()=>{
  syncTextViewport();
  if(appState.page==='photo'&&document.activeElement?.id!=='xtext')window.scrollTo(0,0);
 });
});
// Move the existing buttons so selection and handlers survive rotation.
const sideTools=matchMedia('(pointer:coarse) and (min-width:650px) and (max-width:1100px) and (min-height:480px) and (orientation:landscape)');
function placePhotoTools(){
 const tabs=document.querySelector('#view .ptabs');
 if(!tabs)return;
 if(sideTools.matches)$('drawerSlot').prepend(tabs);
 else document.querySelector('#view .psticky').append(tabs);
 revealPhotoTab();
}
function revealPhotoTab(){
 const tabs=document.querySelector('#view .ptabs');
 if(!tabs)return;
 // Keep the current tool visible after moving the strip without scrolling the page.
 const active=tabs.querySelector('.on');
 if(active){
  const bar=tabs.getBoundingClientRect(),item=active.getBoundingClientRect();
  if(item.left<bar.left)tabs.scrollLeft+=item.left-bar.left;
  else if(item.right>bar.right)tabs.scrollLeft+=item.right-bar.right;
 }
}
window.addEventListener('resize',revealPhotoTab);
sideTools.addEventListener('change',()=>{placePhotoTools();setDrawerExpanded(false)});
function bindPhotoDrawer(){
 const expand=$('atelierExpand');
 expand.onclick=()=>{
  expandedAtelier=!expandedAtelier;
  expand.setAttribute('aria-pressed',String(expandedAtelier));
  expand.textContent=expandedAtelier?'戻す':'拡大';
  requestAnimationFrame(()=>{if(expand.isConnected){posHandles();revealPhotoTab();if($('photoDrawer')?.dataset.open==='true')setDrawerExpanded(true)}})
 };
 placePhotoTools();
 const drawer=$('photoDrawer'),panel=$('photoSettings'),handle=$('photoDrawerToggle');
 const opened=()=>drawer.dataset.open==='true';
 handle.onclick=()=>setDrawerExpanded(!opened());
 let start=null,consumed=false;
 drawer.addEventListener('touchstart',e=>{
  start=null;consumed=false;
  if(sideTools.matches)return;
  if(e.touches.length!==1||e.target.closest('input,textarea,select'))return;
  const finger=e.touches[0];
  start={x:finger.clientX,y:finger.clientY,atTop:panel.scrollTop<=1,handle:handle.contains(e.target)};
 },{passive:true});
 drawer.addEventListener('touchmove',e=>{
  if(!start||e.touches.length!==1)return;
  if(consumed){if(e.cancelable)e.preventDefault();return}
  const dx=e.touches[0].clientX-start.x,dy=e.touches[0].clientY-start.y;
  if(Math.abs(dx)>10&&Math.abs(dx)>Math.abs(dy)){start=null;return}
  if(Math.abs(dy)<12)return;
  if((!opened()&&dy<0)||(opened()&&dy>0&&(start.handle||start.atTop))){
   if(e.cancelable)e.preventDefault();
   consumed=true;setDrawerExpanded(dy<0);
  }
 },{passive:false});
 drawer.addEventListener('wheel',e=>{
  if(!sideTools.matches&&!opened()&&e.deltaY>3&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&!e.ctrlKey){
   e.preventDefault();setDrawerExpanded(true);
  }
 },{passive:false});
}
addEventListener('resize',()=>{if($('photoDrawer')?.dataset.open==='true')setDrawerExpanded(true)});
let PT='ph';ACT.pTab=t=>{setDrawerExpanded(false);PT=t;$('photoSettings').scrollTop=0;document.querySelectorAll('[data-tab]').forEach(e=>e.hidden=e.dataset.tab!==t);document.querySelectorAll('.ptabs button').forEach(b=>b.classList.toggle('on',b.dataset.id===t));if(t==='erase'&&PH.length===1)ACT.erasePhoto(0);if(t==='frames')draw();if(t==='stamps')paintStampShelf();if(t==='adj')paintLookShelf();if(t==='tx')paintTx();posHandles();trimStampAtlases()};
const goTab=t=>{if(PT!==t)ACT.pTab(t)};
ACT.erasePhoto=i=>{
 const photo=PH[i];if(!photo)return;
 openM('<h2>消しゴム</h2><small>1本指でなぞって補修・2本指で拡大と移動</small><div id="repairStage"><canvas id="repair"></canvas></div><label>ブラシの直径<input id="brush" type="range" min="3" max="72" value="18"></label><div class="acts"><button id="backStroke" disabled>元に戻す</button><button id="cancelRepair">キャンセル</button><button id="keepRepair" disabled>適用</button></div>');
 const c=$('repair'),x=c.getContext('2d',{willReadFrequently:true}),scale=Math.min(1,Math.max(1600,+P.size||0)/Math.max(photo.im.width,photo.im.height));
 c.width=Math.max(1,Math.round(photo.im.width*scale));c.height=Math.max(1,Math.round(photo.im.height*scale));x.drawImage(photo.im,0,0,c.width,c.height);
 const stage=$('repairStage'),history=[],pointers=new Map();let zoom,ox,oy,gesture=null,path=null,before=null,dirty=null;
 const fit=Math.min(stage.clientWidth/c.width,stage.clientHeight/c.height);
 function position(z,x0,y0){zoom=Math.min(fit*16,Math.max(fit,z));const w=c.width*zoom,h=c.height*zoom;
 ox=w<=stage.clientWidth?(stage.clientWidth-w)/2:Math.max(stage.clientWidth-w,Math.min(0,x0));
 oy=h<=stage.clientHeight?(stage.clientHeight-h)/2:Math.max(stage.clientHeight-h,Math.min(0,y0));
 c.style.width=c.width+'px';c.style.height=c.height+'px';c.style.transform='translate('+ox+'px,'+oy+'px) scale('+zoom+')'}
 position(fit,0,0);
 const local=e=>{const r=stage.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
 const pixel=q=>[(q[0]-ox)/zoom,(q[1]-oy)/zoom];
 function mark(q){
 const [px,py]=pixel(q),r=+$('brush').value/(2*zoom);const prev=path.at(-1)||[px,py];path.push([px,py]);
 dirty=dirty?[Math.min(dirty[0],px-r),Math.min(dirty[1],py-r),Math.max(dirty[2],px+r),Math.max(dirty[3],py+r)]:[px-r,py-r,px+r,py+r];
 x.save();x.strokeStyle=x.fillStyle='#ef759dc0';x.lineWidth=r*2;x.lineCap='round';x.beginPath();x.moveTo(...prev);x.lineTo(px,py);x.stroke();x.beginPath();x.arc(px,py,r,0,Math.PI*2);x.fill();x.restore()
 }
 function heal(){
 // Fill the painted region inward from its intact boundary, using all nearby directions.
 const ax=Math.max(0,Math.floor(dirty[0])-3),ay=Math.max(0,Math.floor(dirty[1])-3),w=Math.min(c.width,Math.ceil(dirty[2])+3)-ax,h=Math.min(c.height,Math.ceil(dirty[3])+3)-ay;
 if(w<1||h<1)return false;
 const mask=document.createElement('canvas');mask.width=w;mask.height=h;const m=mask.getContext('2d');m.translate(-ax,-ay);const r=+$('brush').value/(2*zoom);m.lineWidth=r*2;m.lineCap=m.lineJoin='round';m.beginPath();m.moveTo(...path[0]);for(const q of path)m.lineTo(...q);m.stroke();m.beginPath();m.arc(...path[0],r,0,Math.PI*2);m.fill();
 const alpha=m.getImageData(0,0,w,h).data,out=x.getImageData(ax,ay,w,h),arr=out.data,state=new Uint8Array(w*h),queue=new Int32Array(w*h);let end=0;
 for(let i=0;i<state.length;i++)state[i]=alpha[i*4+3]>0?1:0;
 const around=(i,fn)=>{const col=i%w;if(col)fn(i-1);if(col+1<w)fn(i+1);if(i>=w)fn(i-w);if(i+w<w*h)fn(i+w)};
 for(let i=0;i<state.length;i++)if(state[i]===1)around(i,j=>{if(!state[j]&&state[i]===1){state[i]=2;queue[end++]=i}});
 if(!end)return false;
 // Find an intact nearby patch whose border texture matches this stroke.
 const src=before.data,iw=c.width,ih=c.height,samples=[];
 for(let n=0;n<end;n+=Math.max(1,Math.ceil(end/96))){
  const q=queue[n];around(q,j=>{if(!state[j])samples.push([ax+j%w,ay+Math.floor(j/w)])})
 }
 let donor=null,best=Infinity;
 for(const distance of [1,1.5,2.2,3.2])for(let angle=0;angle<24;angle++){
  const u=Math.cos(angle*Math.PI/12),v=Math.sin(angle*Math.PI/12);
  const len=distance*Math.min((w+1)/Math.max(.001,Math.abs(u)),(h+1)/Math.max(.001,Math.abs(v)));
  const dx=Math.round(u*len),dy=Math.round(v*len);
  if(ax+dx<0||ay+dy<0||ax+w+dx>iw||ay+h+dy>ih)continue;
  let error=0;const sum=[0,0,0];
  for(const [px,py] of samples){const t=(py*iw+px)*4,d=t+(dy*iw+dx)*4;
   for(let ch=0;ch<3;ch++){const delta=src[t+ch]-src[d+ch];sum[ch]+=delta;error+=delta*delta}
  }
  error=(error-.7*sum.reduce((total,k)=>total+k*k,0)/samples.length)/samples.length+.04*len;
  if(error<best){best=error;donor=(dy*iw+dx)*4}
 }
 // Smoothly interpolate intact surroundings at multiple scales. A bilinear
 // reconstruction avoids propagating individual edge pixels along grid axes.
 const levels=[];
 let level={w,h,data:new Float32Array(w*h*4)};
 for(let j=0;j<w*h;j++)if(!state[j]){
  const t=((ay+Math.floor(j/w))*iw+ax+j%w)*4;
  for(let ch=0;ch<3;ch++)level.data[j*4+ch]=src[t+ch]-(donor===null?0:src[t+donor+ch]);
  level.data[j*4+3]=1
 }
 levels.push(level);
 while(level.w>1||level.h>1){
  const nw=Math.ceil(level.w/2),nh=Math.ceil(level.h/2),data=new Float32Array(nw*nh*4);
  for(let yy=0;yy<level.h;yy++)for(let xx=0;xx<level.w;xx++){
   const k=(yy*level.w+xx)*4,j=((yy>>1)*nw+(xx>>1))*4;
   for(let ch=0;ch<4;ch++)data[j+ch]+=level.data[k+ch]*.25
  }
  level={w:nw,h:nh,data};levels.push(level)
 }
 for(let n=levels.length-1;n>=0;n--){
  level=levels[n];const parent=levels[n+1];
  for(let yy=0;yy<level.h;yy++)for(let xx=0;xx<level.w;xx++){
   const k=(yy*level.w+xx)*4,weight=level.data[k+3];
   if(weight>=.999)continue;
   const fx=Math.max(0,(xx-.5)/2),fy=Math.max(0,(yy-.5)/2),ix=Math.floor(fx),iy=Math.floor(fy);
   for(let ch=0;ch<3;ch++){
    if(!parent){level.data[k+ch]/=weight||1;continue}
    let smooth=0;
    for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
     const j=(Math.min(parent.h-1,iy+dy)*parent.w+Math.min(parent.w-1,ix+dx))*4;
     smooth+=parent.data[j+ch]*(dx?fx-ix:1-fx+ix)*(dy?fy-iy:1-fy+iy)
    }
    level.data[k+ch]+=(1-weight)*smooth
   }
  }
 }
 for(let j=0;j<w*h;j++)if(state[j]){
  const t=((ay+Math.floor(j/w))*iw+ax+j%w)*4;
  for(let ch=0;ch<3;ch++)arr[j*4+ch]=level.data[j*4+ch]+(donor===null?0:src[t+donor+ch])
 }
 for(let i=0;i<state.length;i++){const a=alpha[i*4+3]/255;if(a>0&&a<1){const k=((ay+Math.floor(i/w))*c.width+ax+i%w)*4;for(let ch=0;ch<3;ch++)arr[i*4+ch]=a*arr[i*4+ch]+(1-a)*before.data[k+ch]}}
 x.putImageData(out,ax,ay);return true
 }
 const pair=()=>{const [a,b]=pointers.values();return {mid:[(a[0]+b[0])/2,(a[1]+b[1])/2],dist:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))}};
 stage.onpointerdown=e=>{e.preventDefault();stage.setPointerCapture(e.pointerId);const q=local(e);pointers.set(e.pointerId,q);
 if(pointers.size===2){if(before)x.putImageData(before,0,0);before=path=null;const g=pair();gesture={anchor:pixel(g.mid),dist:g.dist,z:zoom};return}
 const [px,py]=pixel(q);if(pointers.size===1&&!gesture&&px>=0&&py>=0&&px<c.width&&py<c.height){before=x.getImageData(0,0,c.width,c.height);path=[];dirty=null;mark(q)}};
 stage.onpointermove=e=>{if(!pointers.has(e.pointerId))return;const q=local(e);pointers.set(e.pointerId,q);if(gesture&&pointers.size===2){const g=pair(),z=Math.max(fit,Math.min(fit*16,gesture.z*g.dist/gesture.dist));position(z,g.mid[0]-gesture.anchor[0]*z,g.mid[1]-gesture.anchor[1]*z)}else if(path)mark(q)};
 stage.onpointerup=stage.onpointercancel=e=>{if(!pointers.delete(e.pointerId))return;if(before){x.putImageData(before,0,0);if(e.type==='pointerup'&&heal()){history.push(before);if(history.length>4)history.shift();$('backStroke').disabled=false;$('keepRepair').disabled=false}before=path=null}if(!pointers.size)gesture=null};
 $('backStroke').onclick=()=>{const prev=history.pop();if(prev)x.putImageData(prev,0,0);$('backStroke').disabled=!history.length};
 $('cancelRepair').onclick=closeM;
 $('keepRepair').onclick=()=>{c.toBlob(async blob=>{if(!blob)return;const url=URL.createObjectURL(blob),im=new Image();im.src=url;try{await im.decode();if(!PH.includes(photo)){URL.revokeObjectURL(url);return}Object.assign(photo,{im,url,ak:null,ac:null});closeM();paintPhoto();recordPhotoEdit()}catch{URL.revokeObjectURL(url);toast('写真に適用できませんでした')}},'image/png')}
};
function paintThumbs(){$('eraseList').innerHTML=PH.map((p,i)=>`<button data-act="erasePhoto" data-id="${i}"><img src="${p.url}" width="66" height="66" style="object-fit:cover" alt="写真${i+1}を補修"></button>`).join('')||'写真を追加するとここに表示されます';$('pthumbs').innerHTML=PH.map((p,i)=>`<div class="pt"><img src="${p.url}" alt="写真${i+1}"><b>${(+P.start||0)+i}</b><div class="row">${i?`<button data-act="pLeft" data-id="${i}" aria-label="前へ">←</button>`:''}<button data-act="pDel" data-id="${i}" aria-label="外す">×</button></div></div>`).join('')}
function paintTpl(){const l=fixTpl();$('ptg').innerHTML=l.map(t=>`<button class="${t===P.tpl?'on':''}" data-act="pTpl" data-id="${t}" aria-label="レイアウト ${t}">${tplSvg(t)}</button>`).join('')}
function paintPhoto(){scheduleDraft();if(appState.page!=='photo')return;if(SEL!=null&&!PH[SEL])SEL=null;paintThumbs();paintTpl();paintSel();paintTx();if(PT==='adj')paintLookShelf();draw()}
function paintSel(){const el=$('psel');if(!el)return;const p=PH[SEL];if(!p){el.innerHTML='<small>写真をタップすると、回転・サイズ変更・入れ替えができます ♡</small>';return}el.innerHTML=`<div class="row" style="justify-content:space-between"><b style="flex:1">写真 ${(+P.start||0)+SEL} を編集</b><button class="pri" style="flex:none;min-height:38px" data-act="sNone">完了</button></div><div class="g2" style="margin-top:8px"><button data-act="sRot" data-id="-90">↺ 左に回転</button><button data-act="sRot" data-id="90">↻ 右に回転</button><button data-act="sMove" data-id="-1" ${SEL?'':'disabled'}>← 前と入れ替え</button><button data-act="sMove" data-id="1" ${SEL<PH.length-1?'':'disabled'}>次と入れ替え →</button></div><label class="rv" for="szr">写真のサイズ<span id="szv" data-for="szr" class="numtap">${Math.round(p.z*100)}%</span></label><input type="range" id="szr" min="50" max="300" step="1" value="${Math.round(p.z*100)}"><button class="ghost wide" data-act="sReset" style="margin-top:8px">位置・サイズ・回転を元に戻す</button>`;$('szr').oninput=e=>{p.z=e.target.value/100;$('szv').textContent=e.target.value+'%';draw()}}
ACT.sRot=d=>{const p=PH[SEL];if(!p)return;p.rot=((p.rot||0)+(+d)+360)%360;p.x=p.y=0;draw()};
ACT.sMove=d=>{const j=SEL+(+d);if(!PH[SEL]||!PH[j])return;[PH[SEL],PH[j]]=[PH[j],PH[SEL]];SEL=j;paintThumbs();paintSel();draw()};
ACT.sReset=()=>{const p=PH[SEL];if(!p)return;Object.assign(p,{z:1,x:0,y:0,rot:0});paintSel();draw()};
ACT.sNone=()=>{SEL=null;paintSel();draw()};
AFTER.photo=()=>{
 bindPhotoDrawer();
 if(PT==='stamps')paintStampShelf();restoreFonts();loadFonts();$('pfiles').onchange=async e=>{await addPhotos(e.target.files);e.target.value=''};const sec=$('view');sec.oninput=sec.onchange=e=>{const t=e.target,k=t.dataset.p;if(!k)return;let v=t.type==='checkbox'?t.checked:t.value;if(t.type==='range'||k==='start'||k==='size')v=Number(v);P[k]=v;if(t.type==='range')$('pv_'+k).textContent=v+(t.dataset.u||'');if(e.type==='input')recordPhotoEdit(t);else{recordPhotoEdit(t);photoHistory.group=null}if(ADJ.includes(k)||k==='mix'){adjLut=null;clearTimeout(adjT);adjT=setTimeout(draw,80);savePT();return}if(k==='cells'){paintTpl()}if(k==='start')paintThumbs();if(t.type==='color')t.parentNode.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.style.background&&b.dataset.id===k+'|'+v.toLowerCase()));draw();savePT()};sec.addEventListener('input',e=>{if(e.target.matches('#szr,#xs,#xr'))recordPhotoEdit(e.target)});
 sec.addEventListener('change',e=>{if(photoHistory.group===e.target)photoHistory.group=null});
 sec.addEventListener('focusout',e=>{if(photoHistory.group===e.target)photoHistory.group=null});
 syncPhotoImport();bindPhotoDrop();bindCanvas();paintPhoto();if(!photoHistory.current)photoHistory.current=capturePhotoEdit();photoHistoryButtons()};
function bindPhotoDrop(){
 const preview=$('cv').closest('.psticky');
 preview.ondragover=e=>{
  const transfer=e.dataTransfer;
  if(!transfer?.types.includes('Files')&&!Array.from(transfer?.items||[]).some(item=>item.kind==='file'))return;
  e.preventDefault();
  transfer.dropEffect='copy';
 };
 preview.ondrop=e=>{
  const transfer=e.dataTransfer;
  if(!transfer)return;
  const dropped=Array.from(transfer.files);
  if(!dropped.length){
   for(const item of Array.from(transfer.items||[])){
    const file=item.kind==='file'?item.getAsFile():null;
    if(file)dropped.push(file);
   }
  }
  if(!dropped.length&&!transfer.types.includes('Files'))return;
  e.preventDefault();
  const files=dropped.filter(file=>!file.type||file.type.startsWith('image/'));
  if(!files.length)return toast('画像ファイルをドロップしてね');
  if(PH.length>=12)return toast('最大12枚までです');
  void addPhotos(files);
 };
}
// Canvas can draw a loaded JPEG directly. Keep the original for export and
// let previewPhotoSource handle the preview without a separate decode() barrier.
async function loadPickedPhoto(file,url){
 const im=new Image();
 if(file.type==='image/jpeg'){
  await new Promise((resolve,reject)=>{
   im.onload=resolve;
   im.onerror=reject;
   im.src=url;
  });
  im.onload=im.onerror=null;
  if(!im.naturalWidth||!im.naturalHeight)throw new Error('Empty JPEG');
 }else{
  im.src=url;
  await im.decode();
 }
 return im;
}
// Load at most two originals at once. Commit once in picker order for undo.
let pendingImport=null;
function syncPhotoImport(){
 const job=pendingImport?.session===photoHistory.session?pendingImport:null;
 const status=$('photoImportStatus');
 if(!status)return;
 status.textContent=job?'読み込み中 '+job.done+'/'+job.total:'＋ 写真を追加';
 $('pfiles').disabled=!!job;
}
async function addPhotos(files){
 const session=photoHistory.session;
 if(pendingImport?.session===session)return toast('写真を読み込んでいます');
 const batch=Array.from(files).slice(0,12-PH.length);
 if(!batch.length)return toast('最大12枚までです');
 const job=pendingImport={session,done:0,total:batch.length};
 syncPhotoImport();
 const results=[];
 let next=0,failed=false;
 async function loadNext(){
  while(session===photoHistory.session&&next<batch.length){
   const i=next++;
   let url;
   try{
    url=URL.createObjectURL(batch[i]);
    const im=await loadPickedPhoto(batch[i],url);
    results[i]={url,im,z:1,x:0,y:0,rot:0};
   }catch{
    if(url)URL.revokeObjectURL(url);
    failed=true;
   }
   job.done++;
   if(pendingImport===job)syncPhotoImport();
  }
 }
 try{
  await Promise.all([loadNext(),loadNext()]);
  const added=results.filter(Boolean);
  const accepted=session===photoHistory.session?added.splice(0,12-PH.length):[];
  for(const photo of added)URL.revokeObjectURL(photo.url);
  if(session!==photoHistory.session)return;
  if(accepted.length){PH.push(...accepted);paintPhoto();recordPhotoEdit()}
  if(failed)toast('読み込めない写真がありました');
  else if(files.length>batch.length)toast('最大12枚までです');
 }finally{
  if(pendingImport===job){pendingImport=null;syncPhotoImport()}
 }
}
ACT.pDel=i=>{SEL=null;PH.splice(+i,1);paintPhoto()};
ACT.pLeft=i=>{i=+i;SEL=null;[PH[i-1],PH[i]]=[PH[i],PH[i-1]];paintPhoto()};
ACT.pClear=async()=>{const session=photoHistory.session;if(await ask('写真をすべて外しますか？','外す')&&session===photoHistory.session){PH=[];SEL=null;show('photo');recordPhotoEdit()}};
ACT.pRatio=r=>{P.ratio=r;document.querySelectorAll('#pratio .chip').forEach(b=>b.classList.toggle('on',b.dataset.id===r));paintTpl();draw();if($('photoDrawer')?.dataset.open==='true')setDrawerExpanded(true);savePT()};
ACT.pTpl=t=>{P.tpl=t;paintTpl();draw();savePT()};
ACT.pSw=s=>{const[k,v]=s.split('|');P[k]=v;show('photo');savePT()};
ACT.pReset=async()=>{const session=photoHistory.session;if(await ask('デザインを初期設定に戻しますか？','戻す')&&session===photoHistory.session){P={...PD};adjLut=null;savePT();show('photo');recordPhotoEdit()}};
function showPhotoForIOS(url,name){
 openM(`<h2>完成した写真 ♡</h2>
 <div class="row"><button class="pri" type="button" id="sharePhotoFile" hidden>共有</button><button type="button" id="returnToPhoto">編集に戻る</button></div>
 <p class="mute" id="photoSaveHint" role="status">下の画像を長押しして「写真に保存」を選んでね。</p>
 <img id="photoSavePreview" alt="保存用の完成画像" style="display:block;width:100%;height:auto;max-height:54dvh;object-fit:contain;border-radius:10px;-webkit-touch-callout:default">`);
 const preview=$('photoSavePreview'),share=$('sharePhotoFile'),hint=$('photoSaveHint');
 $('returnToPhoto').onclick=closeM;
 preview.onerror=()=>{hint.textContent='画像を表示できませんでした。編集に戻って出力サイズを小さくしてね。'};
 preview.src=url;
 if(!navigator.share||!navigator.canShare)return;
 let payload;
 try{
  const blob=d2b(url);
  payload={files:[new File([blob],name,{type:blob.type})]};
  if(!navigator.canShare(payload))return;
 }catch{return}
 share.hidden=false;
 hint.textContent='「共有」→「画像を保存」を選んでね。下の画像を長押ししても保存できるよ。';
 share.onclick=async()=>{
  if(share.disabled)return;
  share.disabled=true;
  try{await navigator.share(payload)}
  catch(error){if(error?.name!=='AbortError')hint.textContent='共有を開けませんでした。下の画像を長押しして保存してね。'}
  finally{share.disabled=false}
 };
}
ACT.pSave=async()=>{
 const cv=$('cv'),button=$('pSave');
 if(!PH.length)return toast('写真を追加してね');
 if(!cv||!button||button.disabled)return;
 button.disabled=true;
 try{
  if(P.frame==='feather'){try{await PhotoFrames.plume.decode()}catch{return toast('羽根を読み込めませんでした。もう一度試してね')}}try{await Promise.all(TX.filter(t=>t.stamp).map(t=>atlasFor(t.stamp[0]).ready))}catch{return toast('スタンプを読み込めませんでした。再度保存してください')}
 await loadStickerFonts(TX);
  if($('cv')!==cv||!PH.length)return;
  let url;
  try{
   EXP=true;draw();url=cv.toDataURL(P.fmt,.94);
   if(!url.startsWith('data:image/')||!url.split(',')[1])throw Error('Empty image');
  }finally{EXP=false;draw()}
  const name='felix-photo-'+Date.now()+(P.fmt==='image/png'?'.png':'.jpg');
  if(/iPhone|iPad|iPod/i.test(navigator.userAgent)||(/Mac/i.test(navigator.platform)&&navigator.maxTouchPoints>1)){
   showPhotoForIOS(url,name);
   return;
  }
  $('poutimg').src=url;$('pout').hidden=false;
  const ok=await saveFile(name,d2b(url));
  if(!ok){$('photoSettings').scrollTop=0;toast('下の画像を長押しして保存してね ♡')}
 }catch{toast('画像を作れませんでした。出力サイズを小さくしてね')}
 finally{button.disabled=false}
};
/* ---------- text stickers ---------- */
const FONTS={maru:'"Zen Maru Gothic"',pop:'"Mochiy Pop One"',hand:'"Yusei Magic"',deco:'"Kaisei Decol"',bold:'"Dela Gothic One"',cute:'"Hachi Maru Pop"',rock:'"RocknRoll One"',brush:'"Zen Kurenaido"',klee:'"Klee One"',pac:'Pacifico',cav:'Caveat',dance:'"Dancing Script"',yomogi:'Yomogi',kiwi:'"Kiwi Maru"',poppins:'Poppins',playfair:'"Playfair Display"',fredoka:'Fredoka',allura:'Allura',zenold:'"Zen Old Mincho"',mplus:'"M PLUS Rounded 1c"',dynapuff:'DynaPuff',baloo:'"Baloo 2"',lilita:'"Lilita One"',oleo:'"Oleo Script"',notosc:'"Noto Sans SC"',mashan:'"Ma Shan Zheng"',xiaowei:'"ZCOOL XiaoWei"',greatvibes:'"Great Vibes"',lobster:'Lobster',kuaile:'"ZCOOL KuaiLe"',youyuan:'YouYuan,"Yuanti SC","Chiron GoRound TC","PingFang SC"',fangsong:'FangSong,STFangsong,"Zhuque Fangsong","Songti SC"'};
const TS=[
{n:'ナンバー風',f:'maru',w:900,fill:'#ed8e9e',st:[['#ed8e9e',.26],['#fff',.14]]},
{n:'Lucky',f:'bold',w:400,fill:'#2b2220',st:[['#fff',.16]],bg:{t:'paper',c:'#d8b38b'},deco:'spark'},
{n:'Abc',f:'pop',w:400,fill:'#f07a9a',st:[['#f6c3d1',.36],['#fff',.2]]},
{n:'Limited',f:'bold',w:400,g:['#ffe066','#ff8a1c'],st:[['#b5400f',.2],['#fff',.09]]},
{n:'びっくり',f:'pop',w:400,fill:'#e2312f',st:[['#2b1b1b',.34],['#fff',.22]]},
{n:'Best',f:'rock',w:800,i:1,fill:'#e8537a',bg:{t:'band',c:'#fff07a'}},
{n:'Birthday',f:'klee',w:600,fill:'#5a4346',bg:{t:'tape',c:'#f9cfe0cc'}},
{n:'おはよう',f:'pop',w:400,fill:'#4a3328',st:[['#fff',.14]],bg:{t:'cloud',c:'#bfe3fb'},deco:'spark'},
{n:'VIBES',f:'maru',w:900,fill:'#fff',bg:{t:'pill',c:'#b89482'}},
{n:'誕生日',f:'klee',w:600,fill:'#6b5848',bg:{t:'tape',c:'#fff6cfcc'}},
{n:'Tokyo',f:'maru',w:900,fill:'#fff',sh:['#0006',0,.04,.18]},
{n:'秋が来た',f:'deco',w:700,fill:'#f3dcae',st:[['#7a4e2b',.22]]},
{n:'幸運の訪れ',f:'klee',w:600,fill:'#5c5050',bg:{t:'box',c:'#fff',b:'#9e9696'}},
{n:'高評価',f:'pop',w:400,fill:'#fff',st:[['#e9761f',.12]],bg:{t:'blob',c:'#f5922e'}},
{n:'Attention',f:'bold',w:400,fill:'#ffe14a',st:[['#2a2018',.22]],deco:'spark'},
{n:'LOVE',f:'pop',w:400,fill:'#fff',bg:{t:'chars',s:'heart',c:'#f59ab5'}},
{n:'Good Day',f:'cav',w:700,fill:'#3d3330',bg:{t:'paper',c:'#f1ece2'}},
{n:'Winter',f:'dance',w:700,fill:'#fff',sh:['#7fb2ff',0,0,.35]},
{n:'Savor',f:'klee',w:600,fill:'#3b3333',bg:{t:'tape',c:'#ffffffd9'}},
{n:'Wrap',f:'maru',w:700,fill:'#fff',bg:{t:'pill',c:'#9b9b9b'}},
{n:'ふきだし',f:'maru',w:900,fill:'#e8708f',bg:{t:'bubble',c:'#fff',b:'#f2a7bc'}},
{n:'ミント',f:'maru',w:900,fill:'#fff',st:[['#5fae8b',.2]],bg:{t:'pill',c:'#d6f1e2'}},
{n:'リボン',f:'maru',w:900,fill:'#fff',bg:{t:'banner',c:'#b9a0e0'}},
{n:'いちご',f:'pop',w:400,fill:'#fff',bg:{t:'chars',s:'circle',c:'#ef5a6f'}},
{n:'Neon',f:'pac',w:400,fill:'#fff',st:[['#ff5fa2',.1]],sh:['#ff5fa2',0,0,.45]},
{n:'黒板',f:'hand',w:400,fill:'#f4f1e6',bg:{t:'box',c:'#3f5a48',b:'#8a6a4b'}},
{n:'チョコ',f:'rock',w:800,fill:'#6b3e26',st:[['#fff3de',.22]],sh:['#6b3e26',.06,.06,0]},
{n:'ミルクティー',f:'deco',w:700,g:['#c9a07c','#8a5d43'],st:[['#fff',.18]]},
{n:'さくら',f:'cute',w:400,fill:'#f48fb1',st:[['#fff',.24]],deco:'sakura'},
{n:'レトロ',f:'bold',w:400,fill:'#fff3d6',st:[['#e2463c',.16]],sh:['#24305e',.07,.07,0]},
{n:'てがき',f:'cav',w:700,fill:'#7a5546'},
{n:'ステッカー',f:'pop',w:400,fill:'#6b4743',st:[['#fff',.42]],sh:['#0003',0,.05,.12]},
{n:'アイス',f:'maru',w:900,g:['#e8f6ff','#8fc8ef'],st:[['#4f8fc0',.18],['#fff',.08]]},
{n:'ハート',f:'cute',w:400,fill:'#ef7d9f',st:[['#fff',.22]],deco:'heart'},
{n:'ドット',f:'pop',w:400,fill:'#6b4743',bg:{t:'chars',s:'square',c:'#ffe27a'}},
{n:'クッキー',f:'pop',w:400,fill:'#7a4a2b',st:[['#f6d7a8',.3],['#7a4a2b',.1]]},
{n:'墨',f:'brush',w:700,fill:'#222',st:[['#fff',.12]]},
{n:'ゴールド',f:'deco',w:700,g:['#fff2b0','#c9952c'],st:[['#6b4a12',.12]],deco:'spark'}];
let TX=[],TSEL=null,GUIDE={on:false,x:false,y:false,lvl:false};
function photoHandlePosition(x,y,bounds,radius){
 return {x:Math.max(bounds.left+radius,Math.min(bounds.right-radius,x)),y:Math.max(bounds.top+radius,Math.min(bounds.bottom-radius,y))};
}
function posHandles(){
 const th=$('th'),cv=$('cv'),T=curTx();if(!th||!cv)return;
 syncStampSliders(T);
 syncLayerSliderProgress($('xs'));
 syncLayerSliderProgress($('xr'));
 if(!T||!T._b||EXP){th.hidden=true;return}th.hidden=false;
 const menu=th.querySelector('[data-h=tl]');menu.textContent=T.stamp?'⇋':'•••';menu.setAttribute('aria-label',T.stamp?'左右反転':'編集');
 const wrap=$('cvw'),card=wrap.closest('.psticky'),cr=cv.getBoundingClientRect(),wr=wrap.getBoundingClientRect(),pr=card.getBoundingClientRect(),view=$('view').getBoundingClientRect();
 const sx=cr.width/cv.width,sy=cr.height/cv.height,a=(T.rot||0)*Math.PI/180,cx=T.x*cv.width,cy=T.y*cv.height,w=T._b.w/2,h=T._b.h/2,pos={tl:[-w,-h],tr:[w,-h],bl:[-w,h],br:[w,h]};
 const bounds={left:Math.max(pr.left,view.left,4)-wr.left,right:Math.min(pr.right,view.right,window.innerWidth-4)-wr.left,top:Math.max(pr.top,view.top)-wr.top,bottom:Math.min(cr.bottom+16,pr.bottom,view.bottom)-wr.top};
 th.querySelectorAll('.thb').forEach(btn=>{
  const [x,y]=pos[btn.dataset.h],r=btn.offsetWidth/2+2;
  const p=photoHandlePosition(cr.left-wr.left+(cx+x*Math.cos(a)-y*Math.sin(a))*sx,cr.top-wr.top+(cy+x*Math.sin(a)+y*Math.cos(a))*sy,bounds,r);
  btn.style.left=p.x+'px';btn.style.top=p.y+'px';
 });
}
function hitTxAll(q,W,H){const out=[];for(let i=TX.length-1;i>=0;i--){const T=TX[i];if(!T._b)continue;const a=-(T.rot||0)*Math.PI/180,dx=q.x-T.x*W,dy=q.y-T.y*H,lx=dx*Math.cos(a)-dy*Math.sin(a),ly=dx*Math.sin(a)+dy*Math.cos(a);if(Math.abs(lx)<=T._b.w/2+W*.01&&Math.abs(ly)<=T._b.h/2+W*.01)out.push(T)}return out}
const saveTX=()=>{scheduleDraft();clearTimeout(saveTX.t);saveTX.t=setTimeout(()=>put('ptext',TX.map(({_b,...t})=>t)).catch(()=>{}),400)};
TS.push({n:'いちごハート',jelly:true,f:'maru',w:900,fill:'#fff',bg:{t:'chars',s:'heart',c:'#ef86a9',colors:['#f6a3be','#ec82a5','#f899b8','#de7198']}});
// Append new designs so existing projects keep their original style IDs.
const firstPlainTextStyle=TS.length;
TS.push(
 {n:'Yomogi',f:'yomogi',w:400,fill:'#513830',web:'original'},
 {n:'Klee One',f:'klee',w:600,fill:'#513830'},
 {n:'Yusei Magic',f:'hand',w:400,fill:'#513830'},
 {n:'Kiwi Maru',f:'kiwi',w:500,fill:'#513830',web:'original'},
 {n:'Poppins',f:'poppins',w:600,fill:'#513830',web:'latin'},
 {n:'Playfair Display',f:'playfair',w:600,fill:'#513830',web:'latin'},
 {n:'Fredoka',f:'fredoka',w:600,fill:'#513830',web:'latin'},
 {n:'Allura',f:'allura',w:400,fill:'#513830',web:'latin'},
 {n:'Zen Old Mincho',f:'zenold',w:500,fill:'#513830',web:'japanese'},
 {n:'M PLUS Rounded 1c',f:'mplus',w:500,fill:'#513830',web:'japanese'},
 {n:'DynaPuff',f:'dynapuff',w:600,fill:'#513830',web:'latin'},
 {n:'Baloo 2',f:'baloo',w:700,fill:'#513830',web:'latin'},
 {n:'Lilita One',f:'lilita',w:400,fill:'#513830',web:'latin'},
 {n:'Oleo Script',f:'oleo',w:400,fill:'#513830',web:'latin'},
 {n:'Noto Sans SC Black',f:'notosc',w:900,fill:'#513830',web:'chinese'},
 {n:'Ma Shan Zheng',f:'mashan',w:400,fill:'#513830',web:'chinese'},
 {n:'ZCOOL XiaoWei',f:'xiaowei',w:400,fill:'#513830',web:'chinese'},
 {n:'Great Vibes',f:'greatvibes',w:400,fill:'#513830',web:'latin'},
 {n:'Lobster',f:'lobster',w:400,fill:'#513830',web:'latin'},
 {n:'站酷快乐体',f:'kuaile',w:400,fill:'#513830',web:'chinese'},
 {n:'幼圆',f:'youyuan',w:400,fill:'#513830',web:'chinese'},
 {n:'仿宋',f:'fangsong',w:400,fill:'#513830',web:'fangsong'},
);
// The picker order is independent of the IDs used by saved text.
const selectableTextStyles=[
 38,                             // decorated
 39,40,41,42,48,47,              // Japanese faces
 43,45,50,49,51,44,46,56,52,57,  // Latin faces
 53,58,59,54,55,60,              // Chinese faces
];
const defaultTextStyle=39; // Yomogi
const personalFonts=new Map();
let fontStartup;
function restoreFonts(){
 return fontStartup||=(async()=>{
  for(const row of await get('studioFontList')||[]){
   try{const face=new FontFace(row.key,await get('studioFont:'+row.key));await face.load();document.fonts.add(face);personalFonts.set(row.key,row.name)}catch{}
  }
  photoAssetsChanged();txPreviews()
 })()
}
const textFontFallback='"Hiragino Sans","PingFang TC",sans-serif';
const txFont=(st,size)=>`${st.i?'italic ':''}${st.w||700} ${size}px ${FONTS[st.f]},"Zen Maru Gothic",${textFontFallback}`;
const stickerFont=(T,size)=>T.family&&personalFonts.has(T.family)
 ? `${size}px ${T.family},${textFontFallback}`
 : txFont(TS[T.st]||TS[0],size);
// Self-hosted font stylesheets. The CSP intentionally blocks third-party fonts.
const textFontSheets={
 base:'atelier-fonts/base.css',
 original:'atelier-fonts/original.css',
 latin:'atelier-fonts/latin.css',
 chinese:'atelier-fonts/chinese.css',
 japanese:'atelier-fonts/japanese.css',
 fangsong:'atelier-fonts/fangsong/zhuque-fangsong.css',
};
const textFontSheetRequests=new Map();
function loadTextFontSheet(group='base'){
 if(!textFontSheets[group])return Promise.resolve(false);
 if(!textFontSheetRequests.has(group)){
  const ready=new Promise(resolve=>{
   const link=document.createElement('link');
   link.rel='stylesheet';
   link.href=textFontSheets[group];
   link.onload=()=>{resolve(true);photoAssetsChanged();txPreviews()};
   link.onerror=()=>{link.remove();textFontSheetRequests.delete(group);resolve(false)};
   document.head.append(link);
  });
  textFontSheetRequests.set(group,ready);
 }
 return textFontSheetRequests.get(group);
}
function loadStickerFonts(rows){
 return Promise.allSettled(rows.filter(t=>!t.stamp&&t.text?.trim()).map(async t=>{
  await Promise.all([loadTextFontSheet('base'),loadTextFontSheet(TS[t.st]?.web||'base')]);
  await document.fonts.load(stickerFont(t,40),t.text);
 }));
}
const stickerTextColor=T=>typeof T.color==='string'&&/^#[0-9a-f]{6}$/i.test(T.color)?T.color:null;
const textEffectControls={
 outline:{label:'縁取り',color:'#ffffff',ranges:[['opacity','濃さ',0,100,100],['width','太さ',1,35,12]]},
 shadow:{label:'影',color:'#37232a',ranges:[['opacity','濃さ',0,100,60],['blur','ぼかし',0,70,18],['angle','角度',-180,180,45],['distance','距離',0,65,14]]},
 glow:{label:'外光',color:'#ff7aad',ranges:[['opacity','濃さ',0,100,85],['width','広がり',0,35,10],['blur','ぼかし',0,80,30]]},
};
function textEffect(T,key){
 const spec=textEffectControls[key],saved=T.effects?.[key];
 const color=stickerTextColor(saved||{})||spec.color;
 const ranges=spec.ranges.map(([name,,min,max,fallback])=>[
  name,Number.isFinite(saved?.[name])?Math.max(min,Math.min(max,saved[name])):fallback,
 ]);
 return {enabled:saved?.enabled===true,color,...Object.fromEntries(ranges)};
}
function drawGlyphEffects(c,effects,text,x,y,size,maxWidth){
 if(!effects)return;
 const {outline,shadow,glow}=effects;
 const transform=c.getTransform(),scale=Math.hypot(transform.a,transform.b);
 const ink=effect=>effect.color+Math.round(effect.opacity*2.55).toString(16).padStart(2,'0');
 // Move the source glyph off the image, then bring only its shadow back.
 const shade=(effect,dx,dy,spread)=>{
  if(!effect.enabled||!effect.opacity)return;
  const shift=c.canvas.width+Math.abs(transform.e)+scale*(Math.abs(x)+Math.abs(y)+(maxWidth||c.measureText(text).width)+size);
  c.save();
  c.setTransform(transform.a,transform.b,transform.c,transform.d,transform.e-shift,transform.f);
  c.shadowColor=ink(effect);
  c.shadowOffsetX=shift+dx*size*scale;c.shadowOffsetY=dy*size*scale;
  c.shadowBlur=effect.blur*size*scale/100;
  c.fillStyle=c.strokeStyle='#fff';
  if(spread){c.lineWidth=spread*size/100;c.strokeText(text,x,y,maxWidth)}
  else c.fillText(text,x,y,maxWidth);
  c.restore();
 };
 const angle=shadow.angle*Math.PI/180;
 shade(shadow,Math.cos(angle)*shadow.distance/100,Math.sin(angle)*shadow.distance/100,0);
 shade(glow,0,0,glow.width);
 if(outline.enabled&&outline.opacity){
  c.save();c.strokeStyle=ink(outline);c.lineWidth=outline.width*size/100;
  c.strokeText(text,x,y,maxWidth);c.restore()
 }
}
function heartPath(c,x,y,r){c.beginPath();c.moveTo(x,y+r*.9);c.bezierCurveTo(x-r*1.6,y-r*.1,x-r*.75,y-r*1.25,x,y-r*.45);c.bezierCurveTo(x+r*.75,y-r*1.25,x+r*1.6,y-r*.1,x,y+r*.9);c.closePath()}
function star(c,x,y,r,col){c.save();c.fillStyle=col;c.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4,rr2=i%2?r*.28:r;c.lineTo(x+Math.cos(a)*rr2,y+Math.sin(a)*rr2)}c.closePath();c.fill();c.restore()}
function drawBg(c,b,bw,bh,size,tw){const x=-bw/2,y=-bh/2;c.save();c.fillStyle=b.c;if(b.t==='pill'){rr(c,x,y,bw,bh,bh/2);c.fill()}else if(b.t==='box'){rr(c,x,y,bw,bh,size*.12);c.fill();c.strokeStyle=b.b;c.lineWidth=size*.07;c.stroke()}else if(b.t==='tape'){c.rotate(-.03);c.beginPath();const z=size*.12;c.moveTo(x,y);c.lineTo(x+bw,y);for(let k=0;k<=6;k++)c.lineTo(x+bw+(k%2?z:0),y+bh*k/6);c.lineTo(x,y+bh);for(let k=6;k>=0;k--)c.lineTo(x-(k%2?z:0),y+bh*k/6);c.fill()}else if(b.t==='paper'){c.shadowColor='#0003';c.shadowOffsetY=size*.06;c.shadowBlur=size*.15;c.beginPath();const n=14,j=k=>((k*37)%7)/7*size*.12;for(let k=0;k<=n;k++)c.lineTo(x+bw*k/n,y-j(k));for(let k=0;k<=4;k++)c.lineTo(x+bw+j(k+3),y+bh*k/4);for(let k=n;k>=0;k--)c.lineTo(x+bw*k/n,y+bh+j(k+5));for(let k=4;k>=0;k--)c.lineTo(x-j(k+1),y+bh*k/4);c.fill()}else if(b.t==='band'){c.transform(1,0,-.15,1,0,0);c.fillRect(-tw/2-size*.25,size*.02,tw+size*.5,size*.5)}else if(b.t==='cloud'){const rx=bw/2,ry=bh/2;for(let k=0;k<10;k++){const a=k/10*Math.PI*2;c.beginPath();c.ellipse(Math.cos(a)*rx*.82,Math.sin(a)*ry*.75,ry*.62,ry*.62,0,0,Math.PI*2);c.fill()}c.beginPath();c.ellipse(0,0,rx*.9,ry*.85,0,0,Math.PI*2);c.fill()}else if(b.t==='blob'){c.beginPath();for(let k=0;k<=24;k++){const a=k/24*Math.PI*2,w=1+.06*Math.sin(a*5);c.lineTo(Math.cos(a)*bw*.56*w,Math.sin(a)*bh*.62*w)}c.fill()}else if(b.t==='bubble'){rr(c,x,y,bw,bh,size*.45);c.fill();c.beginPath();c.moveTo(x+bw*.25,y+bh-1);c.lineTo(x+bw*.18,y+bh+size*.45);c.lineTo(x+bw*.4,y+bh-1);c.fill();c.strokeStyle=b.b;c.lineWidth=size*.08;rr(c,x,y,bw,bh,size*.45);c.stroke()}else if(b.t==='banner'){const n=size*.45;c.beginPath();c.moveTo(x-n,y);c.lineTo(x+bw+n,y);c.lineTo(x+bw+n*.4,y+bh/2);c.lineTo(x+bw+n,y+bh);c.lineTo(x-n,y+bh);c.lineTo(x-n*.4,y+bh/2);c.closePath();c.fill()}c.restore()}
const heartUnits=line=>line.match(/[0-9]+|[^0-9]/gu)||[];
function jellyRow(c,line,y,size,fill,effects){
 const chars=heartUnits(line),step=1.28,offset=(chars.length-1)*step/2;
 c.save();c.translate(0,y);c.scale(size,size);
 function shape(){
  c.beginPath();c.moveTo(0,-.48);
  c.bezierCurveTo(-.39,-.95,-.81,-.63,-.81,-.19);
  c.bezierCurveTo(-.83,.18,-.43,.52,-.09,.72);
  c.quadraticCurveTo(0,.78,.09,.72);
  c.bezierCurveTo(.45,.52,.83,.18,.81,-.19);
  c.bezierCurveTo(.81,-.65,.38,-.94,0,-.48);c.closePath()
 }
 // One continuous sticker border behind all the overlapping candy shapes.
 for(const pass of ['border','candy','letter'])chars.forEach((ch,i)=>{
  c.save();c.translate(i*step-offset,0);shape();
  if(pass==='border'){c.strokeStyle='#fff';c.lineWidth=.15;c.stroke();c.fillStyle='#fff';c.fill()}
  if(pass==='candy'){
   const g=c.createRadialGradient(-.42,-.47,.03,.05,.1,1.04);
   g.addColorStop(0,'#ffd6e5');g.addColorStop(.43,i%2?'#ff9abb':'#ffb0cc');g.addColorStop(.82,i%2?'#f67fa7':'#fc93b9');g.addColorStop(1,'#ed759c');
   c.fillStyle=g;c.fill();c.strokeStyle='#e87ca255';c.lineWidth=.012;c.stroke();
   c.beginPath();c.moveTo(-.55,-.42);c.quadraticCurveTo(-.50,-.51,-.40,-.54);c.lineCap='round';c.lineWidth=.075;c.strokeStyle='#fff9';c.stroke();
   c.beginPath();c.arc(-.3,-.56,.03,0,Math.PI*2);c.fillStyle='#fffd';c.fill()
  }
  if(pass==='letter'){c.scale(1/size,1/size);c.lineJoin='round';c.strokeStyle=c.fillStyle=fill;c.lineWidth=size*.045;drawGlyphEffects(c,effects,ch,0,size*.06,size,size*.96);if(!effects?.outline.enabled)c.strokeText(ch,0,size*.06,size*.96);c.fillText(ch,0,size*.06,size*.96)}
  c.restore()
 });c.restore();return Math.max(0,(chars.length-1)*step+1.78)*size
}
const stampSets=[["カップル絵文字",[[6,6,180,250],[330,6,274,178],[654,6,231,235],[978,6,239,237],[6,330,272,236],[330,330,306,294],[654,330,267,237],[978,330,253,237],[6,654,180,239],[330,654,232,241],[654,654,206,243],[978,654,244,239],[6,978,268,230],[330,978,256,238],[654,978,283,151],[978,978,260,238]]],["ラブリーバレンタイン",[[4,4,133,204],[265,4,253,145],[526,4,204,157],[787,4,153,174],[4,248,177,169],[265,248,196,183],[526,248,217,159],[787,248,219,222],[4,492,193,141],[265,492,221,236],[526,492,142,217],[787,492,153,188],[4,736,206,177],[265,736,180,180],[526,736,169,157],[787,736,212,188],[4,980,224,197],[265,980,183,192],[526,980,222,211],[787,980,151,176],[4,1224,171,122],[265,1224,217,159],[526,1224,177,171],[787,1224,185,166]]],["顔隠し",[[0,0,214,143],[224,0,190,174],[448,0,159,180],[672,0,178,148],[0,305,188,177],[224,305,206,161],[448,305,193,89],[672,305,157,71],[0,610,176,151],[224,610,165,154],[448,610,173,76],[672,610,188,183],[0,915,173,153],[224,915,180,156],[448,915,162,68],[672,915,189,183],[0,1220,181,305],[224,1220,159,138],[448,1220,150,283],[672,1220,224,158],[0,1525,213,162],[224,1525,218,155],[448,1525,145,157],[672,1525,189,164]]],["ハートネコちゃん",[[0,0,261,156],[261,0,251,171],[522,0,249,206],[783,0,225,174],[0,251,251,220],[261,251,197,233],[522,251,216,215],[783,251,123,229],[0,502,233,208],[261,502,182,251],[522,502,229,197],[783,502,204,231],[0,753,246,215],[261,753,246,123],[522,753,245,147],[783,753,162,238],[0,1004,237,134],[261,1004,219,235],[522,1004,235,193],[783,1004,241,229],[0,1255,245,187],[261,1255,253,204],[522,1255,240,234],[783,1255,211,242],[0,1506,251,130],[261,1506,207,233],[522,1506,225,229],[783,1506,251,193]]],["爽やかキュート",[[0,0,154,101],[157,0,152,120],[314,0,153,140],[471,0,156,88],[0,156,157,61],[157,156,157,99],[314,156,149,156],[471,156,152,155],[0,312,155,143],[157,312,113,154],[314,312,121,155],[471,312,116,155],[0,468,155,155],[157,468,154,108],[314,468,152,95],[471,468,153,152],[0,624,133,155],[157,624,148,154],[314,624,157,137],[471,624,156,117],[0,780,155,126],[157,780,120,151],[314,780,125,153],[471,780,124,156],[0,936,151,155],[157,936,156,140],[314,936,120,156],[471,936,150,153]]],["ピクセル",[[0,0,213,206],[213,0,205,183],[426,0,194,192],[639,0,189,188],[0,219,146,219],[213,219,137,204],[426,219,127,197],[639,219,195,191],[0,438,170,210],[213,438,169,211],[426,438,141,203],[639,438,181,182],[0,657,140,179],[213,657,105,186],[426,657,109,174],[639,657,110,182]]],["ファンクラブ",[[0,0,242,181],[262,0,244,203],[524,0,226,213],[786,0,209,250],[0,261,241,144],[262,261,237,174],[524,261,234,222],[786,261,227,201],[0,522,206,211],[262,522,233,175],[524,522,239,197],[786,522,147,240],[0,783,190,198],[262,783,251,88],[524,783,257,99],[786,783,250,242],[0,1044,227,219],[262,1044,129,261],[524,1044,238,243],[786,1044,262,135],[0,1305,198,255],[262,1305,255,237],[524,1305,232,245],[786,1305,225,200],[0,1566,158,231],[262,1566,213,211],[524,1566,250,88],[786,1566,222,225]]],["moumousou & sweets",[[0,0,143,151],[153,0,128,147],[306,0,148,148],[459,0,120,150],[0,153,142,134],[153,153,130,116],[306,153,128,129],[459,153,131,150],[0,306,153,142],[153,306,133,152],[306,306,99,126],[459,306,118,129],[0,459,152,153],[153,459,132,118],[306,459,149,128],[459,459,131,151],[0,612,134,125],[153,612,147,113],[306,612,134,148],[459,612,104,149],[0,765,143,148],[153,765,150,48],[306,765,152,47],[459,765,151,73]]],["タピオカ大好き熊",[[0,0,130,110],[132,0,126,103],[264,0,115,133],[396,0,123,122],[0,140,107,132],[132,140,72,140],[264,140,126,108],[396,140,99,137],[0,280,121,123],[132,280,110,123],[264,280,131,120],[396,280,132,129]]],["ブログバブル",[[0,0,165,175],[246,0,234,162],[492,0,237,81],[738,0,224,51],[0,239,225,124],[246,239,228,26],[492,239,233,115],[738,239,222,44],[0,478,225,67],[246,478,223,18],[492,478,195,159],[738,478,213,183],[0,717,216,167],[246,717,203,234],[492,717,231,29],[738,717,224,223],[0,956,210,84],[246,956,230,231],[492,956,235,161],[738,956,224,161],[0,1195,168,207],[246,1195,166,227],[492,1195,177,239],[738,1195,237,41],[0,1434,217,203],[246,1434,202,132],[492,1434,246,45],[738,1434,232,113]]],["ドゥードル",[[0,0,112,106],[228,0,132,118],[456,0,113,147],[684,0,150,120],[0,216,103,113],[228,216,119,133],[456,216,101,122],[684,216,220,74],[0,432,168,103],[228,432,173,123],[456,432,176,151],[684,432,190,199],[0,648,176,152],[228,648,157,197],[456,648,217,155],[684,648,214,216],[0,864,199,203],[228,864,133,155],[456,864,205,199],[684,864,228,200],[0,1080,163,189],[228,1080,207,184],[456,1080,140,178],[684,1080,138,165],[0,1296,147,111],[228,1296,148,143],[456,1296,146,147],[684,1296,167,159]]],["ふわふわ雲",[[6,6,306,285],[330,6,235,234],[654,6,256,225],[978,6,251,215],[6,330,257,179],[330,330,221,231],[654,330,251,223],[978,330,180,235],[6,654,205,237],[330,654,244,234],[654,654,265,244],[978,654,251,234],[6,978,250,236],[330,978,252,247],[654,978,141,239],[978,978,199,246]]],["ドーパミンムード",[[6,6,298,281],[330,6,261,278],[654,6,311,265],[978,6,266,277],[6,330,306,292],[330,330,239,274],[654,330,311,243],[978,330,295,275],[6,654,262,306],[330,654,295,271],[654,654,311,226],[978,654,274,283]]],["マイライフ emoji",[[6,6,189,245],[330,6,239,240],[654,6,263,220],[978,6,211,240],[6,330,229,227],[330,330,242,222],[654,330,241,232],[978,330,306,274],[6,654,233,227],[330,654,312,294],[654,654,312,292],[978,654,250,226],[6,978,227,241],[330,978,188,236],[654,978,227,233],[978,978,306,305]]],["フレーム",[[2,2,330,163],[336,2,277,153],[670,2,256,164],[1004,2,303,170],[2,205,306,146],[336,205,276,154],[670,205,258,143],[1004,205,328,143],[2,408,306,147],[336,408,259,150],[670,408,273,170],[1004,408,297,153],[2,611,310,197],[336,611,296,196],[670,611,280,199],[1004,611,295,183],[2,814,300,176],[336,814,291,173],[670,814,310,172],[1004,814,307,173],[2,1017,310,195],[336,1017,296,188],[670,1017,293,160],[1004,1017,294,162],[2,1220,273,85],[336,1220,301,164],[670,1220,293,123],[1004,1220,287,121],[2,1423,314,81]]],["ステマ",[[2,2,290,105],[302,2,289,103],[602,2,286,102],[902,2,288,107],[2,118,288,105],[302,118,294,106],[602,118,296,105],[902,118,290,105],[2,234,294,108],[302,234,288,105],[602,234,295,111],[902,234,286,105],[2,350,288,106],[302,350,286,105],[602,350,291,106],[902,350,288,96],[2,466,289,99],[302,466,290,97],[602,466,288,94],[902,466,291,101],[2,582,294,89],[302,582,277,92],[602,582,291,95],[902,582,286,88],[2,698,292,93],[302,698,290,93],[602,698,292,105],[902,698,286,91],[2,814,281,101],[302,814,290,93],[602,814,291,101],[902,814,285,107],[2,930,293,95],[302,930,280,101],[602,930,293,112],[902,930,287,105],[2,1046,281,106],[302,1046,289,108],[602,1046,289,107],[902,1046,289,107]]],["ワンポイント",[[2,2,66,60],[103,2,85,58],[204,2,74,56],[305,2,58,52],[2,97,60,57],[103,97,60,57],[204,97,57,73],[305,97,52,52],[2,192,62,58],[103,192,69,55],[204,192,55,61],[305,192,65,64],[2,287,97,76],[103,287,91,91]]],["ワンポイント",[[2,2,140,105],[166,2,145,111],[330,2,114,98],[494,2,119,103],[658,2,122,104],[822,2,120,144],[986,2,116,132],[1150,2,130,125],[2,152,140,128],[166,152,121,113],[330,152,119,128],[494,152,135,125],[658,152,106,134],[822,152,101,117],[986,152,119,124],[1150,152,153,93],[2,302,102,146],[166,302,116,135],[330,302,126,132],[494,302,143,96],[658,302,143,98],[822,302,125,116],[986,302,116,115],[1150,302,119,109],[2,452,130,98],[166,452,151,91],[330,452,124,117],[494,452,160,125],[658,452,127,101],[822,452,109,88],[986,452,142,108],[1150,452,117,98],[2,602,122,110],[166,602,137,99],[330,602,133,118],[494,602,76,83],[658,602,75,75],[822,602,101,60],[986,602,90,24],[1150,602,93,100],[2,752,124,87],[166,752,87,99],[330,752,135,116],[494,752,78,91],[658,752,75,89],[822,752,83,78],[986,752,70,76],[1150,752,86,70]]],
 ["キュートな日記帳",[
  [3,3,174,66],[259,3,83,164],[515,3,174,83],[771,3,234,185],
  [3,259,228,148],[259,259,232,89],[515,259,231,42],[771,259,225,125],
  [3,515,197,56],[259,515,211,90],[515,515,201,215],[771,515,130,152],
  [3,771,214,67],[259,771,223,175],[515,771,225,144],[771,771,35,222],
  [3,1027,190,205],[259,1027,235,64],[515,1027,178,218],[771,1027,53,205],
  [3,1283,97,46],[259,1283,195,241],[515,1283,58,238],[771,1283,227,185],
  [3,1539,164,228],[259,1539,140,215],[515,1539,148,218],[771,1539,201,212]
 ]]];
const stampSeries=[
 ['フレーム',[14]],['キュートな日記帳',[18]],['ステマ',[15]],['ワンポイント',[16,17]],
 ['ブログバブル',[9]],['ドゥードル',[10]],['絵文字',[11,12,0,13]],
 ['ピクセル',[5]],['ハートネコちゃん',[3]],['ファンクラブ',[6]],
 ['爽やかキュート',[4]],['moumousou&sweets',[7]],['タピオカ大好き熊',[8]]
];
let stampGroup=0,shelfVersion=0;const atlases=new Map();
let atlasClock=0,atlasBatch=0;
function trimStampAtlases(){
 if(atlasBatch||EXP)return;
 const keep=new Set(TX.filter(t=>t.stamp).map(t=>t.stamp[0]));
 if(appState.page==='photo'&&PT==='stamps')for(const g of stampSeries[stampGroup]?.[1]||[])keep.add(g);
 const unused=[...atlases].filter(([g,a])=>!keep.has(g)&&a.loaded).sort((a,b)=>b[1].used-a[1].used);
 for(const [g] of unused.slice(2))atlases.delete(g);
}
function atlasFor(group){
 if(!atlases.has(group)){
  const directory=[0,11,12,13].includes(group)?'stickers-emoji':group===1?'stickers-v3':'stickers-v2';
  const version={0:'dog-face',11:'teddy-bow',12:'flower-bee',13:'teddy-boba'}[group];
  const image=new Image();image.src=directory+'/'+group+'.webp'+(version?'?v='+version:'');
  const entry={image,ready:null,loaded:false,used:++atlasClock};
  const ready=image.decode().then(()=>{entry.loaded=true;photoAssetsChanged();trimStampAtlases();return image}).catch(err=>{if(atlases.get(group)===entry)atlases.delete(group);throw err});
  entry.ready=ready;ready.catch(()=>{});atlases.set(group,entry)
 }
 const entry=atlases.get(group);entry.used=++atlasClock;return entry
}
function renderStamp(c,T,W,H,clean=false){
 const [group,index]=T.stamp,[sx,sy,sw,sh]=stampSets[group][1][index],k=T.s*Math.min(W,H)/100/Math.max(sw,sh),w=sw*k,h=sh*k;
 const image=atlasFor(group).image;c.save();c.translate(T.x*W,T.y*H);c.rotate((T.rot||0)*Math.PI/180);if(T.flip)c.scale(-1,1);
 if(image.complete&&image.naturalWidth)c.drawImage(image,sx,sy,sw,sh,-w/2,-h/2,w,h);
 if(!clean&&!EXP&&T.id===TSEL){c.strokeStyle='#cc7793';c.lineWidth=W*.003;c.setLineDash([W*.009,W*.006]);c.strokeRect(-w/2,-h/2,w,h)}
 c.restore();return {w,h}
}
function syncStampSliders(stamp){
 if(!stamp?.stamp)return;
 const size=$('stampSize'),angle=$('stampAngle');
 if(!size||!angle)return;
 const rotation=((stamp.rot||0)%360+360)%360;
 size.value=stamp.s;
 angle.value=rotation>180||stamp.rot===-180?rotation-360:rotation;
 size.nextElementSibling.value=Math.round(stamp.s)+'%';
 angle.nextElementSibling.value=angle.value+'°';
 syncLayerSliderProgress(size);
 syncLayerSliderProgress(angle);
}
function syncLayerSliderProgress(input){
 if(!input)return;
 const progress=(input.valueAsNumber-Number(input.min))/(Number(input.max)-Number(input.min));
 input.style.setProperty('--layer-progress',100*progress+'%');
}
function stampControls(){
 const el=$('stampTools');if(!el)return;
 const stamp=curTx();
 el.innerHTML=stamp?.stamp?`<div class="photo-layer-adjust">
  <div><label for="stampSize">大きさ</label><input type="range" id="stampSize" min="2" max="${STAMP_SCALE_MAX}" step="1"><output for="stampSize"></output></div>
  <div><label for="stampAngle">傾き</label><input type="range" id="stampAngle" min="-180" max="180" step="1"><output for="stampAngle"></output></div>
 </div>`:'';
 if(!stamp?.stamp)return;
 syncStampSliders(stamp);
 for(const [id,key] of [['stampSize','s'],['stampAngle','rot']]){
  const input=$(id);
  input.oninput=()=>{
   stamp[key]=input.valueAsNumber;
   syncStampSliders(stamp);
   queuePhotoDraw();saveTX();recordPhotoEdit(input);
  };
  input.onchange=()=>{photoHistory.group=null};
 }
}
function revealStampControls(){
 if(PT!=='stamps')return;
 const panel=$('photoSettings'),tools=$('stampTools');
 if(!tools?.firstElementChild)return;
 const section=tools.closest('[data-tab]');
 const top=section.getBoundingClientRect().top;
 const bottom=tools.getBoundingClientRect().bottom;
 panel.scrollTop+=top-panel.getBoundingClientRect().top;
 const needed=Math.ceil(bottom-top)+$('photoDrawerToggle').offsetHeight+4;
 setDrawerExpanded(needed>$('drawerSlot').clientHeight,needed);
}
function stampSwipeDirection(dx,dy){return Math.abs(dx)>=48&&Math.abs(dx)>Math.abs(dy)*1.5?(dx<0?1:-1):0}
function selectStampSeries(index){
 if(index<0||index>=stampSeries.length||index===stampGroup)return false;
 stampGroup=index;$('photoSettings').scrollTop=0;paintStampShelf();return true;
}
function bindStampSwipe(grid){
 if(grid.dataset.swipeBound)return;grid.dataset.swipeBound='1';
 let start=null,blockClickUntil=0;
 grid.addEventListener('touchstart',e=>{blockClickUntil=0;start=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY,id:e.touches[0].identifier,vertical:false}:null},{passive:true});
 grid.addEventListener('touchmove',e=>{
  if(!start||e.touches.length!==1){start=null;return}
  const t=e.touches[0],dx=t.clientX-start.x,dy=t.clientY-start.y;
  if(t.identifier!==start.id){start=null;return}
  if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx))start.vertical=true;
  if(!start.vertical&&Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)*1.5&&e.cancelable)e.preventDefault();
 },{passive:false});
 grid.addEventListener('touchend',e=>{
  const origin=start;start=null;if(!origin||origin.vertical||e.touches.length)return;
  const t=Array.from(e.changedTouches).find(t=>t.identifier===origin.id);if(!t)return;
  const direction=stampSwipeDirection(t.clientX-origin.x,t.clientY-origin.y);if(!direction)return;
  blockClickUntil=Date.now()+450;if(e.cancelable)e.preventDefault();
  selectStampSeries(stampGroup+direction);
 },{passive:false});
 grid.addEventListener('touchcancel',()=>{start=null},{passive:true});
 grid.addEventListener('click',e=>{if(Date.now()<blockClickUntil){e.preventDefault();e.stopImmediatePropagation()}},true);
}
async function paintStampShelf(){
 const strip=$('stampGroup'),grid=$('stampGrid');if(!grid)return;
 bindStampSwipe(grid);
 strip.onclick=e=>{const b=e.target.closest('button[data-series]');if(b)selectStampSeries(+b.dataset.series)};
 for(const b of strip.children)b.setAttribute('aria-pressed',String(+b.dataset.series===stampGroup));
 const selected=strip.children[stampGroup],bounds=strip.getBoundingClientRect(),item=selected.getBoundingClientRect();
 if(item.left<bounds.left)strip.scrollLeft+=item.left-bounds.left;else if(item.right>bounds.right)strip.scrollLeft+=item.right-bounds.right;
 stampControls();
 const version=++shelfVersion,[name,groups]=stampSeries[stampGroup];grid.replaceChildren();grid.scrollTop=0;
 let images;
 try{images=await Promise.all(groups.map(group=>atlasFor(group).ready))}
 catch{if(version===shelfVersion)grid.textContent='シリーズを読み込めませんでした';return}
 if(version!==shelfVersion||!grid.isConnected){trimStampAtlases();return}
 let number=0;
 groups.forEach((group,sheet)=>{
 const image=images[sheet];
 stampSets[group][1].forEach(([sx,sy,w,h],i)=>{
  const b=document.createElement('button'),cv=document.createElement('canvas');b.type='button';b.style.cssText='padding:4px;background:'+(group===9||group===10?'#8c8890':'#fff9f5');b.setAttribute('aria-label',name+' '+(++number));
  cv.width=cv.height=144;cv.style.cssText='display:block;width:100%;height:auto';let k=136/Math.max(w,h);cv.getContext('2d').drawImage(image,sx,sy,w,h,(144-w*k)/2,(144-h*k)/2,w*k,h*k);
  b.onclick=()=>{const obj={id:uid(),stamp:[group,i],x:.5,y:.5,s:23,rot:0};TX.push(obj);TSEL=obj.id;SEL=null;paintTx();revealStampControls();draw();saveTX();recordPhotoEdit()};b.append(cv);grid.append(b)
 })
 });trimStampAtlases();
}
ACT.stampFlip=()=>{const T=curTx();if(T?.stamp){T.flip=!T.flip;draw();saveTX()}};
const STAMP_SCALE_MAX=100;
function drawText(c,T,W,H,fixed,clean=false){if(T.stamp)return renderStamp(c,T,W,H,clean);if(!T.text?.trim())return null;const st=TS[T.st]||TS[0],color=stickerTextColor(T),fill=color||st.fill,effects=T.effects?{outline:textEffect(T,'outline'),shadow:textEffect(T,'shadow'),glow:textEffect(T,'glow')}:null,size=fixed||T.s*Math.min(W,H)/100,lines=String(T.text||' ').split('\n');loadTextFontSheet(st.web||'base');c.save();c.translate(T.x*W,T.y*H);c.rotate((T.rot||0)*Math.PI/180);c.font=stickerFont(T,size);c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';c.lineCap='round';const lh=size*1.2;let tw=Math.max(...lines.map(l=>c.measureText(l).width)),th=lh*lines.length,bw,bh;
const estimatedWidth=st.jelly?(Math.max(...lines.map(l=>heartUnits(l).length))*1.28+.5)*size:st.bg?.t==='chars'?Math.max(...lines.map(l=>Array.from(l).length))*size*1.44:tw+size*1.6;
const fit=fixed?1:Math.min(1,W*.94/Math.max(1,estimatedWidth+size*.4),H*.94/((lines.length*(st.jelly?1.68:1.44)+.6)*size));
c.scale(fit,fit);
if(st.jelly){bw=0;bh=lines.length*size*1.68;lines.forEach((line,i)=>{bw=Math.max(bw,jellyRow(c,line,(i-(lines.length-1)/2)*size*1.68,size,fill,effects))})}
else if(st.bg?.t==='chars'){const cs=size*1.32,gap=size*.12;let mw=0;lines.forEach((l,i)=>{const ch=st.bg.s==='heart'?heartUnits(l):[...l],w=ch.length*cs+(ch.length-1)*gap;mw=Math.max(mw,w);const yy=(i-(lines.length-1)/2)*(cs+gap);ch.forEach((t,k)=>{const xx=-w/2+cs/2+k*(cs+gap);c.save();c.fillStyle=st.bg.colors?.[k%st.bg.colors.length]||st.bg.c;c.shadowColor='#0002';c.shadowOffsetY=size*.04;c.shadowBlur=size*.08;if(st.bg.s==='heart')heartPath(c,xx,yy,cs*.55);else if(st.bg.s==='circle'){c.beginPath();c.arc(xx,yy,cs/2,0,Math.PI*2)}else rr(c,xx-cs/2,yy-cs/2,cs,cs,cs*.18);c.fill();c.restore();drawGlyphEffects(c,effects,t,xx,yy+size*.03,size,cs*.86);c.fillStyle=fill;c.fillText(t,xx,yy+size*.03,cs*.86)})});bw=mw;bh=lines.length*(cs+gap)}
else{const pad=st.bg?size*.42:size*.15;bw=tw+pad*2;bh=th+(st.bg?size*.45:size*.2);if(st.bg)drawBg(c,st.bg,bw,bh,size,tw);
if(st.deco==='spark'){star(c,-bw/2-size*.05,-bh/2+size*.1,size*.32,'#ffd84d');star(c,bw/2+size*.08,bh/2-size*.15,size*.22,'#ffd84d')}if(st.deco==='heart'||st.deco==='sakura'){c.save();c.font=`${size*.75}px sans-serif`;c.fillStyle=st.fill;const s=st.deco==='heart'?'♥':'❀';c.fillText(s,-bw/2-size*.25,0);c.fillText(s,bw/2+size*.25,0);c.restore()}
lines.forEach((l,i)=>{const y=(i-(lines.length-1)/2)*lh;drawGlyphEffects(c,effects,l,0,y,size);const strokes=effects?.outline.enabled?[]:[...(st.st||[])].sort((a,b)=>b[1]-a[1]);let first=true;const shadow=()=>{if(st.sh&&first&&!effects?.shadow.enabled){c.shadowColor=st.sh[0];c.shadowOffsetX=st.sh[1]*size;c.shadowOffsetY=st.sh[2]*size;c.shadowBlur=st.sh[3]*size}};for(const[col,w]of strokes){c.save();shadow();first=false;c.strokeStyle=col;c.lineWidth=w*size;c.strokeText(l,0,y);c.restore()}c.save();shadow();if(st.g&&!color){const gr=c.createLinearGradient(0,y-size/2,0,y+size/2);gr.addColorStop(0,st.g[0]);gr.addColorStop(1,st.g[1]);c.fillStyle=gr}else c.fillStyle=fill;c.fillText(l,0,y);c.restore()})}
if(!clean&&!fixed&&!EXP&&T.id===TSEL){c.save();c.strokeStyle='#e0567f';c.lineWidth=Math.max(3,W*.004);c.setLineDash([W*.012,W*.008]);c.strokeRect(-bw/2-size*.2,-bh/2-size*.2,bw+size*.4,bh+size*.4);c.restore()}c.restore();return{w:(bw+size*.4)*fit,h:(bh+size*.4)*fit}}
function hitTx(q,W,H){for(let i=TX.length-1;i>=0;i--){const T=TX[i];if(!T._b)continue;const a=-(T.rot||0)*Math.PI/180,dx=q.x-T.x*W,dy=q.y-T.y*H,lx=dx*Math.cos(a)-dy*Math.sin(a),ly=dx*Math.sin(a)+dy*Math.cos(a);if(Math.abs(lx)<=T._b.w/2+W*.01&&Math.abs(ly)<=T._b.h/2+W*.01)return T}return null}
const curTx=()=>TX.find(t=>t.id===TSEL);
let textPreviewVersion=0;
function txPreviews(){
 if(appState.page!=='photo'||PT!=='tx')return;
 const target=textPanelTarget(),box=$('xgrid');
 if(!box)return;
 const version=++textPreviewVersion;
 const sample=[...target.text.split('\n')[0].trim()].slice(0,6).join('');
 const chineseSample=/\p{Script=Han}/u.test(sample)&&!/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(sample)?sample:'捏捏上新';
 box.querySelectorAll('canvas').forEach(cv=>{
  const style=Number(cv.dataset.i),plain=style>=firstPlainTextStyle,group=TS[style].web;
  let text=sample||(plain?'ふわもち':'Abc');
  if(group==='latin'&&!/[a-z]/i.test(sample))text='Soft';
  if(group==='chinese'||group==='fangsong')text=chineseSample;
  const sticker={family:plain?'':target.family,color:'#000000',text,st:style,x:.5,y:.5,rot:0};
  const c=cv.getContext('2d'),W=cv.width,H=cv.height;
  const paint=()=>{
   const background=()=>{c.fillStyle='#eadfe2';c.fillRect(0,0,W,H)};
   background();
   const {w,h}=drawText(c,sticker,W,H,40);
   const scale=Math.min(W*.92/w,H*.9/h);
   if(scale<1){background();drawText(c,sticker,W,H,40*scale)}
  };
  paint();
  // Canvas can draw fallback glyphs without starting the webfont request.
  loadStickerFonts([sticker]).then(()=>{
   if(version===textPreviewVersion&&cv.isConnected&&appState.page==='photo'&&PT==='tx')paint();
  });
 });
}

let textDraft={text:'',st:defaultTextStyle,x:.5,y:.5,s:12,rot:0,family:''};
function textPanelTarget(){const t=curTx();return t&&!t.stamp?t:textDraft}
function textPickerColor(T){
 const st=TS[T.st]||TS[0];
 return stickerTextColor(T)||st.fill||st.g?.[0]||'#513830';
}
function textStyleButton(i,selected){
 const name=esc(TS[i].n);
 return `<button type="button" data-act="xSt" data-id="${i}" aria-label="${name}" aria-pressed="${i===selected}" style="padding:0;min-height:0;border:2px solid ${i===selected?'var(--berry)':'transparent'};border-radius:10px;overflow:hidden;background:#fff"><canvas data-i="${i}" width="210" height="110" style="width:100%;display:block"></canvas></button>`;
}
let textEffectsOpen=false,activeTextEffect='outline';
function effectValueLabel(name,value){
 return name==='opacity'?`${value}%`:name==='angle'?`${value}°`:String(value);
}
function textEffectsPanel(T){
 const tabs=[],sections=[];
 for(const [key,spec] of Object.entries(textEffectControls)){
  const effect=textEffect(T,key),selected=key===activeTextEffect;
  tabs.push(`<button type="button" data-effect-tab="${key}" aria-controls="xe-${key}" aria-pressed="${selected}" data-enabled="${effect.enabled}">${spec.label}</button>`);
  sections.push(`<div id="xe-${key}" data-effect="${key}" ${selected?'':'hidden'}>
   <div class="effect-header">
    <label class="effect-toggle"><input type="checkbox" role="switch" data-effect-value="enabled" ${effect.enabled?'checked':''}>${spec.label}を使う</label>
    <label class="effect-color" for="xe-${key}-color" ${effect.enabled?'':'hidden'}><span>色</span><input type="color" id="xe-${key}-color" aria-label="${spec.label}の色" data-effect-value="color" value="${effect.color}"></label>
   </div>
   <fieldset ${effect.enabled?'':'hidden disabled'}>
    ${spec.ranges.map(([name,label,min,max])=>`<div class="effect-slider">
     <label for="xe-${key}-${name}">${label}</label><input id="xe-${key}-${name}" aria-label="${spec.label}の${label}" type="range" data-effect-value="${name}" min="${min}" max="${max}" value="${effect[name]}"><output for="xe-${key}-${name}">${effectValueLabel(name,effect[name])}</output>
    </div>`).join('')}
   </fieldset></div>`);
 }
 return `<details id="textEffects" ${textEffectsOpen?'open':''}>
  <summary>文字の効果</summary>
  <div class="effect-tabs" role="group" aria-label="文字の効果の種類">${tabs.join('')}</div>${sections.join('')}
 </details>`;
}
function bindTextEffects(){
 const panel=$('textEffects');
 panel.ontoggle=()=>{textEffectsOpen=panel.open};
 panel.onclick=e=>{
  if(e.target.closest('summary')&&!panel.open){
   setDrawerExpanded(true);
   requestAnimationFrame(()=>{
    if(!panel.isConnected||!panel.open)return;
    const settings=$('photoSettings');
    settings.scrollTop+=panel.getBoundingClientRect().top-settings.getBoundingClientRect().top-4;
   });
   return;
  }
  const tab=e.target.closest('[data-effect-tab]');
  if(!tab)return;
  activeTextEffect=tab.dataset.effectTab;
  panel.querySelectorAll('[data-effect-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b===tab)));
  panel.querySelectorAll('[data-effect]').forEach(section=>{section.hidden=section.dataset.effect!==activeTextEffect});
 };
 panel.oninput=panel.onchange=e=>{
  const input=e.target, section=input.closest('[data-effect]'),key=section?.dataset.effect,name=input.dataset.effectValue;
  if(!key||!name)return;
  const target=textPanelTarget(),previous=textEffect(target,key);
  const value=input.type==='checkbox'?input.checked:input.type==='range'?input.valueAsNumber:input.value;
  if(previous[name]===value)return;
  // Replace nested settings so undo snapshots and duplicated layers retain their values.
  target.effects={...target.effects,[key]:{...previous,[name]:value}};
  if(name==='enabled'){
   const fields=section.querySelector('fieldset');
   fields.hidden=fields.disabled=!value;
   section.querySelector('.effect-color').hidden=!value;
   panel.querySelector(`[data-effect-tab="${key}"]`).dataset.enabled=String(value);
  }
  if(input.type==='range')input.nextElementSibling.value=effectValueLabel(name,value);
  queuePhotoDraw();
  if(target!==textDraft){saveTX();recordPhotoEdit(input.type==='checkbox'?null:input)}
 };
}
function paintTx(){const el=$('ptext');if(!el)return;const T=textPanelTarget(),draft=T===textDraft;stampControls();
el.innerHTML=`${draft?'':'<div class="row"><b style="flex:1">文字を編集</b><button class="pri" style="flex:none;min-height:38px" data-act="xDone">完了</button></div>'}<label for="xtext">テキスト</label><textarea id="xtext" placeholder="文字を入力" style="min-height:64px">${esc(T.text)}</textarea><div class="row" style="gap:8px;margin:8px 0">
 <label for="xcolor" style="margin:0">文字色</label><input type="color" id="xcolor" value="${textPickerColor(T)}">
 <button type="button" id="xcolorReset" class="ghost" ${stickerTextColor(T)?'':'disabled'}>元の色に戻す</button>
 </div>${textEffectsPanel(T)}
 <label>デザイン（${selectableTextStyles.length}種類）</label>
 <div id="xgrid" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">${selectableTextStyles.map(i=>textStyleButton(i,T.st)).join('')}</div><div class="photo-layer-adjust">
  <div><label for="xs">文字の大きさ</label><input type="range" id="xs" min="3" max="40" step=".5" value="${T.s}"><span id="xsv" data-for="xs" class="numtap">${Math.round(T.s)}</span></div>
  <div><label for="xr">傾き</label><input type="range" id="xr" min="-180" max="180" step="1" value="${T.rot||0}"><span id="xrv" data-for="xr" class="numtap">${T.rot||0}°</span></div>
 </div><div class="acts" style="margin-top:10px"><button data-act="xCenter" ${draft?'disabled':''}>真ん中へ</button><button data-act="xDup" ${draft?'disabled':''}>複製</button><button class="ghost" data-act="xDel" ${draft?'disabled':''}>削除</button></div><small>ドラッグ：移動 ／ ⟳をドラッグ：回転・拡大 ／ ✕：削除 ／ +1：複製 ／ 重なった文字はもう一度タップすると下の文字を選べます</small>`;
syncLayerSliderProgress($('xs'));
syncLayerSliderProgress($('xr'));
bindTextEffects();
const picker=$('xcolor'),reset=$('xcolorReset');
picker.oninput=picker.onchange=()=>{
 const target=textPanelTarget(), color=picker.value;
 if(stickerTextColor(target)===color)return;
 target.color=color;reset.disabled=false;queuePhotoDraw();
 if(target!==textDraft){saveTX();recordPhotoEdit(picker)}
};
reset.onclick=()=>{
 const target=textPanelTarget();
 delete target.color;picker.value=textPickerColor(target);reset.disabled=true;draw();
 if(target!==textDraft){saveTX();recordPhotoEdit()}
};
const input=$('xtext');
const editText=()=>{
 let target=textPanelTarget();const value=input.value;
 if(target===textDraft){
  if(!value.trim()){target.text=value;return}
  if(!photoHistory.current)photoHistory.current=capturePhotoEdit();
  target={...textDraft,id:uid(),text:value};TX.push(target);TSEL=target.id;SEL=null;textDraft={text:'',st:selectableTextStyles.includes(target.st)?target.st:defaultTextStyle,x:.5,y:.5,s:target.s,rot:target.rot,family:target.family||''};
  // Do not replace the textarea while typing; keep keyboard and IME focus.
  const actions=el.querySelectorAll('[data-act="xCenter"],[data-act="xDup"],[data-act="xDel"]');actions.forEach(b=>b.disabled=false);
  if(!el.querySelector('[data-act="xDone"]')){const row=document.createElement('div');row.className='row';row.innerHTML='<b style="flex:1">文字を編集</b><button class="pri" style="flex:none;min-height:38px" data-act="xDone">完了</button>';el.prepend(row)}
  paintSel();
 }else{
  if(target.text===value)return;
  target.text=value;
 }
 recordPhotoEdit(input);draw();saveTX();clearTimeout(paintTx.t);paintTx.t=setTimeout(txPreviews,250);
};
input.oninput=editText;input.oncompositionend=editText;input.onchange=editText;
$('xs').oninput=e=>{const target=textPanelTarget();target.s=+e.target.value;$('xsv').textContent=Math.round(target.s);draw();if(target!==textDraft)saveTX()};
$('xr').oninput=e=>{const target=textPanelTarget();let v=+e.target.value;if(Math.abs(v)<3)v=0;target.rot=v;e.target.value=v;$('xrv').textContent=target.rot+'°';draw();if(target!==textDraft)saveTX()};
txPreviews()}
const loadFonts=()=>{try{loadTextFontSheet('base').then(()=>Promise.allSettled(selectableTextStyles.filter(i=>!TS[i].web).map(i=>document.fonts.load(txFont(TS[i],40),'Abcあ')))).then(()=>{photoAssetsChanged();txPreviews()}).catch(()=>{})}catch(e){}};
ACT.xAdd=()=>{goTab('tx');const T={id:uid(),text:'',st:defaultTextStyle,x:.5,y:.5,s:12,rot:0};TX.push(T);TSEL=T.id;SEL=null;paintSel();paintTx();draw();saveTX();loadFonts()};
ACT.xSt=i=>{
 const T=textPanelTarget();T.st=+i;
 if(T.st>=firstPlainTextStyle)delete T.family;
 document.querySelectorAll('#xgrid button').forEach(b=>{
  const selected=b.dataset.id===i;b.style.borderColor=selected?'var(--berry)':'transparent';b.setAttribute('aria-pressed',String(selected))
 });
 $('xcolor').value=textPickerColor(T);
 loadStickerFonts([T]).then(draw);
 txPreviews();draw();if(T!==textDraft)saveTX()
};
ACT.xDelNow=()=>{const T=curTx();if(!T)return;TX=TX.filter(t=>t!==T);TSEL=null;paintTx();draw();saveTX()};
ACT.xMenu=()=>{if(curTx()?.stamp){ACT.stampFlip();return}goTab('tx');$('photoSettings').scrollTop=0};
ACT.xDone=()=>{const t=curTx();if(t&&!t.stamp&&!t.text?.trim()){ACT.xDelNow();return}TSEL=null;paintTx();draw()};
ACT.xDup=()=>{const T=curTx();if(!T)return;const n={...T,id:uid(),x:Math.min(.95,T.x+.05),y:Math.min(.95,T.y+.05)};delete n._b;TX.push(n);TSEL=n.id;paintTx();draw();saveTX()};
ACT.xCenter=()=>{const T=curTx();if(!T)return;T.x=.5;T.y=.5;draw();saveTX()};
ACT.xDel=async()=>{const T=curTx();if(!T)return;if(await ask('この文字を削除しますか？','削除する')&&TX.includes(T)){TX=TX.filter(t=>t!==T);TSEL=null;paintTx();draw();saveTX();recordPhotoEdit()}};

function bindCanvas(){const cv=$('cv');cv.addEventListener('pointerdown',e=>{
 if(PT!=='erase')return;e.preventDefault();e.stopImmediatePropagation();
 const idx=hitAt(pt(e));if(PH[idx])ACT.erasePhoto(idx);else toast('写真のある枠をタップしてください')
},{capture:true});const pp=new Map();let G=null;const curPageChanged=()=>appState.page!=='photo'||$('cv')!==cv;const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),pt=e=>{const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)*cv.width/r.width,y:(e.clientY-r.top)*cv.height/r.height}},photoPoint=q=>new DOMPoint(q.x,q.y).matrixTransform(PhotoFrames.pose(P.frame,cv.width,cv.height).inverse()),hitAt=point=>{const q=photoPoint(point);return hit.findIndex(([x,y,w,h])=>q.x>=x&&q.x<=x+w&&q.y>=y&&q.y<=y+h)},dist=()=>{const[a,b]=[...pp.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
cv.onpointerdown=e=>{e.preventDefault();const q=pt(e);pp.set(e.pointerId,q);cv.setPointerCapture(e.pointerId);if(pp.size===2&&G&&G.tx){clearTimeout(G.timer);G.mode='tpinch';G.d=Math.max(1,dist());G.s0=G.tx.s;return}if(pp.size===2&&G&&G.p){clearTimeout(G.timer);G.mode='pinch';G.d=Math.max(1,dist());G.z=G.p.z;return}if(pp.size!==1)return;const hits=hitTxAll(q,cv.width,cv.height);if(hits.length){const cur=hits.find(t=>t.id===TSEL),T=cur||hits[0];if(TSEL!==T.id){TSEL=T.id;SEL=null;paintSel();paintTx()}goTab(T.stamp?'stamps':'tx');if(T.stamp)revealStampControls();G={tx:T,s:q,mode:'tpend',ox:T.x,oy:T.y,hits,was:!!cur};const held=G;held.timer=setTimeout(()=>{if(G!==held||held.mode!=='tpend'||pp.size!==1||curPageChanged())return;const i=TX.indexOf(T);if(i<0)return;held.mode='tfront';if(i!==TX.length-1){TX.splice(i,1);TX.push(T);saveTX();draw()}},500);draw();return}if(TSEL!=null){const selected=curTx();if(selected&&!selected.stamp&&!selected.text?.trim()){TX=TX.filter(t=>t!==selected);saveTX()}TSEL=null;SEL=null;GUIDE={on:false,x:false,y:false,lvl:false};paintTx();paintSel();draw();G={mode:'dismiss',s:q};return}const i=hitAt(q),p=PH[i];G={i,p,s:q,mode:'pending',x:p?.x||0,y:p?.y||0};if(p)G.timer=setTimeout(()=>{if(G&&G.mode==='pending'){G.mode='swap';cv.style.outline='3px solid #c78399';$('pstat').textContent='入れ替えたい枠までドラッグしてね'}},450)};
cv.onpointermove=e=>{if(curPageChanged()||!pp.has(e.pointerId)||!G)return;e.preventDefault();const q=pt(e);pp.set(e.pointerId,q);const t=G;if(t.tx){if(t.mode==='tpinch'&&pp.size===2){t.tx.s=clamp(t.s0*dist()/t.d,2,t.tx.stamp?STAMP_SCALE_MAX:60);if($('xs')){$('xs').value=t.tx.s;$('xsv').textContent=Math.round(t.tx.s)}queuePhotoDraw()}else if(t.mode!=='tpinch'){if((t.mode==='tpend'||t.mode==='tfront')&&Math.hypot(q.x-t.s.x,q.y-t.s.y)<cv.width*.012)return;clearTimeout(t.timer);t.mode='tdrag';const bw=(t.tx._b?.w||0)/2,bh=(t.tx._b?.h||0)/2,ang=(t.tx.rot||0)*Math.PI/180;
 const ex=Math.abs(Math.cos(ang))*bw+Math.abs(Math.sin(ang))*bh,ey=Math.abs(Math.sin(ang))*bw+Math.abs(Math.cos(ang))*bh;
 const mx=Math.min(.15,ex/cv.width*.35),my=Math.min(.15,ey/cv.height*.35);
 let nx=clamp(t.ox+(q.x-t.s.x)/cv.width,-mx,1+mx),ny=clamp(t.oy+(q.y-t.s.y)/cv.height,-my,1+my);GUIDE.on=true;GUIDE.x=Math.abs(nx-.5)<.018;GUIDE.y=Math.abs(ny-.5)<.018;if(GUIDE.x)nx=.5;if(GUIDE.y)ny=.5;GUIDE.lvl=!(t.tx.rot||0);t.tx.x=nx;t.tx.y=ny;queuePhotoDraw()}return}if(!t.p)return;if(t.mode==='pinch'&&pp.size===2){t.p.z=clamp(t.z*dist()/t.d,.5,3);if(SEL===t.i&&$('szr')){$('szr').value=Math.round(t.p.z*100);$('szv').textContent=Math.round(t.p.z*100)+'%'}queuePhotoDraw();return}if(t.mode==='pinch'||t.mode==='swap')return;const dx=q.x-t.s.x,dy=q.y-t.s.y;if(t.mode==='pending'&&Math.hypot(dx,dy)>cv.width*.012){clearTimeout(t.timer);t.mode='pan'}if(t.mode==='pan'){const r=hit[t.i],start=photoPoint(t.s),now=photoPoint(q);t.p.x=clamp(t.x+(now.x-start.x)/r[2]*100,-100,100);t.p.y=clamp(t.y+(now.y-start.y)/r[3]*100,-100,100);queuePhotoDraw()}};
const fin=(e,cancel)=>{if(!pp.has(e.pointerId))return;pp.delete(e.pointerId);if(!G)return;const t=G;clearTimeout(t.timer);if(pp.size)return;G=null;cv.style.outline='';if(t.tx){if(GUIDE.on){GUIDE={on:false,x:false,y:false,lvl:false};draw()}if(!cancel&&t.mode==='tpend'&&t.was&&t.hits.length>1){const i=t.hits.indexOf(t.tx),n=t.hits[(i+1)%t.hits.length];TSEL=n.id;goTab(n.stamp?'stamps':'tx');paintTx();if(n.stamp)revealStampControls();draw();toast('選択を切り替えました')}saveTX();return}if(cancel)return draw();if(t.mode==='swap'){const j=hitAt(pt(e));if(j>=0&&j<PH.length&&j!==t.i){[PH[t.i],PH[j]]=[PH[j],PH[t.i]];SEL=j;paintThumbs();paintSel()}draw()}else if(t.mode==='pending'&&t.p){SEL=SEL===t.i?null:t.i;if(SEL!=null)goTab('ph');paintSel();draw()}else if(t.mode==='pan'&&SEL!==t.i){SEL=t.i;paintSel();draw()}else if(t.mode==='pending'&&!t.p&&t.i>=0)$('pfiles').click()};
{const rb=$('throt');let R0=null;rb.onpointerdown=e=>{e.preventDefault();e.stopPropagation();const T=curTx();if(!T)return;rb.setPointerCapture(e.pointerId);const b=cv.getBoundingClientRect(),cx=b.left+T.x*b.width,cy=b.top+T.y*b.height;R0={T,cx,cy,a0:Math.atan2(e.clientY-cy,e.clientX-cx),d0:Math.max(1,Math.hypot(e.clientX-cx,e.clientY-cy)),r0:T.rot||0,s0:T.s}};rb.onpointermove=e=>{if(!R0||curPageChanged())return;const{T,cx,cy}=R0,a=Math.atan2(e.clientY-cy,e.clientX-cx),d=Math.hypot(e.clientX-cx,e.clientY-cy);let r=R0.r0+(a-R0.a0)*180/Math.PI;r=((r+180)%360+360)%360-180;GUIDE.on=true;GUIDE.x=GUIDE.y=false;GUIDE.lvl=false;for(const sn of[0,90,-90,180,-180])if(Math.abs(r-sn)<5){r=sn;GUIDE.lvl=sn===0}T.rot=Math.round(r);T.s=clamp(R0.s0*d/R0.d0,2,T.stamp?STAMP_SCALE_MAX:60);if($('xs')){$('xs').value=T.s;$('xsv').textContent=Math.round(T.s);$('xr').value=T.rot;$('xrv').textContent=T.rot+'°'}queuePhotoDraw()};rb.onpointerup=rb.onpointercancel=()=>{if(R0){R0=null;GUIDE={on:false,x:false,y:false,lvl:false};draw();saveTX();if(!curPageChanged())recordPhotoEdit()}};rb.onlostpointercapture=rb.onpointercancel}
const finish=(e,cancel)=>{const editing=pp.has(e.pointerId)&&!curPageChanged();fin(e,cancel);if(editing&&!pp.size)recordPhotoEdit()};
 cv.onpointerup=e=>finish(e,false);cv.onpointercancel=e=>finish(e,true);cv.onlostpointercapture=e=>finish(e,true);cv.oncontextmenu=e=>e.preventDefault()}

for(const action of ['pDel','pLeft','pRatio','pTpl','pSw','sRot','sMove','sReset',
 'photoFrame','photoLook','adjReset','stampFlip','xAdd','xSt','xDelNow','xDup','xCenter']){
 const edit=ACT[action];
 ACT[action]=(...args)=>{edit(...args);recordPhotoEdit()};
}

function capturePhotoBackup(){
  return {photo:P,ptext:TX.map(({_b,...t})=>t),presets};
}

function currentPhotos(){return PH}

// Keep original blobs with their transform. Never encode a canvas preview.
const draftKey='atelierDraft43',draftSources=new WeakMap();
let draftVersion=0,draftQueue=Promise.resolve(),draftTimer,draftDirty=false;
async function draftRows(photos){
 return Promise.all(photos.map(async({url,im,x,y,z,rot})=>{
  let blob=draftSources.get(im);
  if(!blob){
   if(!/^(blob:|data:image\/)/.test(url))throw Error('invalid draft');
   const response=await fetch(url);
   if(!response.ok)throw Error('photo');
   blob=await response.blob();
   draftSources.set(im,blob)
  }
  return {blob,x,y,z,rot}
 }))
}
function scheduleDraft(){
 if(!appState.database)return;
 draftDirty=true;clearTimeout(draftTimer);
 draftTimer=setTimeout(flushDraft,320)
}
function flushDraft(){
 clearTimeout(draftTimer);
 if(!draftDirty)return draftQueue;
 draftDirty=false;
 const version=++draftVersion,settings=structuredClone(P),text=structuredClone(TX.map(({_b,...t})=>t));
 const task=draftRows(PH);
 draftQueue=task.then(rows=>{
  if(version===draftVersion)return sharedWrite([[draftKey,rows],['photo',settings],['ptext',text]])
 }).catch(()=>{
  if(version===draftVersion){draftDirty=true;toast('編集中の写真を保存できません。空き容量を確認してください')}
 });
 return draftQueue
}
function cancelDraft(){
 clearTimeout(draftTimer);draftDirty=false;draftVersion++
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushDraft()});
window.addEventListener('pagehide',flushDraft);
async function reopenDraft(){
 const rows=await get(draftKey);if(!rows?.length)return;
 const loaded=[];
 try{
  for(const {blob,x,y,z,rot} of rows){
   const url=URL.createObjectURL(blob),im=new Image();
   loaded.push({im,url,x,y,z,rot});draftSources.set(im,blob);im.src=url;await im.decode()
  }
  PH=loaded;resetPhotoHistory([])
 }catch(e){for(const p of loaded)URL.revokeObjectURL(p.url);throw e}
}

async function loadPhotoDraft(){
 try{await reopenDraft()}catch{toast("編集中の写真を開けませんでした")}
  try{
    P={...PD,...(await get('photo')||{})};
    if(!Object.hasOwn(PhotoFrames.choices,P.frame))P.frame='none';
  }catch(e){}
  try{const t=await get('ptext');TX=Array.isArray(t)?t:[]}catch(e){}
}

async function loadPhotoLibrary(){
  try{await projectInit()}catch(e){console.warn('Project migration retained original data',e)}
  try{const saved=await get('presetsV1');presets=Array.isArray(saved)?saved.filter(presetShape):[]}catch{}
}

async function applyPhotoBackup(x,settings,photos,faces,entries,applyRecords){
  const nextTX=x.ptext.map(({_b,...t})=>t);
  const projectPrepared=x.projects===undefined?null:await projectPrepareAll(x.projects);
  cancelDraft();clearTimeout(savePT.t);clearTimeout(saveTX.t);
  const draft=await draftRows(photos);
  await projectWrite([[draftKey,draft],...entries,['photo',settings],['ptext',nextTX],...(x.presets===undefined?[]:[['presetsV1',x.presets]]),...(projectPrepared?projectPrepared.entries:[]),['studioFontList',faces.map(({key,name})=>({key,name}))],...faces.map(f=>['studioFont:'+f.key,f.bytes])],projectPrepared?['projects',...projects.filter(p=>!projectPrepared.index.some(v=>v.id===p.id)).map(p=>projectKey(p.id)),...projectUnused(projects,projectPrepared.index)]:[]);
  const previousPhotos=PH;
  PH=photos;
  resetPhotoHistory(previousPhotos);
  activeProject=null;
  if(x.presets!==undefined)presets=x.presets;
  if(projectPrepared){projects=projectPrepared.index;projectStorageReady=true}
  SEL=null;
  TSEL=null;
  applyRecords();
  P=settings;
  TX=nextTX;
  for(const face of document.fonts)if(personalFonts.has(face.family))document.fonts.delete(face);
  personalFonts.clear();for(const f of faces){document.fonts.add(f.face);personalFonts.set(f.key,f.name)}fontStartup=Promise.resolve();
  adjLut=null;photoBaseKey='';photoFrameKey='';photoAssetVersion++;
}

  return {
    addPhotos, PD, presetShape, projectExport, projectShape, RATIOS, releasePhotoRenderCaches,
    syncTextViewport, stampSets, flushDraft, capturePhotoBackup, currentPhotos, loadPhotoDraft,
    loadPhotoLibrary, applyPhotoBackup
  };
}
