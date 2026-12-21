/* Portable backup export, inspection and restore. */
function createFelixBackup({
  $, put, get, toast, ask, today, esc, saveFile, openM, closeM,
  d2b, storageFmt, materializeShared, backupDataURL, lazyImageId, readSharedBlob, projectExport, sharedWrite,
  p1Amount, storageEvent=()=>{}, cleanStudioTemplates, captureBackup, currentPhotos, applyFullBackup, restoreLegacy, hasDatabase,
  buildVersion, RATIOS, PD, PhotoFrames, stampSets, presetShape, projectShape
}) {
  const backupActions = {};
  function backupName(compressed=false,date=new Date()){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
    return 'Felix_'+parts.year+'-'+parts.month+'-'+parts.day+'_'+parts.hour+'-'+parts.minute+'-'+parts.second+(compressed?'.json.gz':'.json');
  }

  const zipMedia=new WeakMap();
  function zipProgress(label,id='backupCompressionStatus'){
    return (i,n)=>{if(i===n||i%10===0){const el=$(id);if(el)el.textContent=label+' '+i+' / '+n+' 枚'}};
  }
  async function zipExport(progress){
    const snapshot=await backupSnapshot(false);
    return FelixZip.pack(snapshot,key=>{
      const h=lazyImageId(key);
      if(h)return readSharedBlob(h);
      if(!key.startsWith('data:image/'))throw Error('画像の参照が不正です');
      return d2b(key);
    },progress);
  }
  backupActions.bkZip=async(_,btn)=>{
    if(backupBusy||cloudBusy)return;
    backupBusy=true;btn.disabled=true;
    const status=$('backupCompressionStatus');
    status.textContent='ZIPを準備中…';
    try{
      const blob=await zipExport(zipProgress('画像を保存中'));
      const name=backupName().replace('.json','.zip');
      if(!await saveFile(name,blob)){showBackupDownload(name,blob);status.textContent='ダウンロードしてください';return}
      await recordBackupExport();
      status.textContent='ZIP作成完了 ♡ '+storageFmt(blob.size);
    }catch(e){status.textContent='ZIPを作成できませんでした。'+e.message}
    finally{backupBusy=false;btn.disabled=false}
  };
  async function zipRead(file){
    const {data,images}=await FelixZip.unpack(file,zipProgress('ZIPを検査中'));
    const used=new Set(),media=new Map();
    async function decode(v,shared){
      if(typeof v==='string'&&v.startsWith('data:,felix-shared-'))throw Error('invalid token');
      if(!v||typeof v!=='object')return v;
      if(Object.hasOwn(v,'felixSharedImage'))throw Error('invalid reference');
      if(Object.hasOwn(v,'felixImage')){
        const i=v.felixImage;
        if(Object.keys(v).length!==1||!Number.isInteger(i)||!images[i])throw Error('invalid index');
        const {h,blob}=images[i];used.add(i);
        if(!shared)return backupDataURL(blob);
        media.set('sharedImageV1:'+h,blob);
        return 'data:,felix-shared-'+h;
      }
      for(const k of Object.keys(v))v[k]=await decode(v[k],shared);
      return v;
    }
    for(const k of Object.keys(data))data[k]=await decode(data[k],['studio','lens','pkgs','library44'].includes(k));
    if(used.size!==images.length)throw Error('unused images');
    zipMedia.set(data,media);
    if(inspectBackupStructure(data).errors.length)throw Error('ZIPの記録に異常があります');
    return data;
  }
  function backupIsGzip(bytes){return bytes.length>=2&&bytes[0]===31&&bytes[1]===139}
  async function readBackupFile(file){
   if(!file)throw Error('ファイルが選択されていません');
   const header=new Uint8Array(await file.slice(0,2).arrayBuffer());
   if(header[0]===80&&header[1]===75)return zipRead(file);
   if(!backupIsGzip(header))return JSON.parse(await file.text());
   if(typeof DecompressionStream!=='function')throw Error('このブラウザは圧縮バックアップの読み込みに対応していません。通常版を使用してください');
   const reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader(),decoder=new TextDecoder('utf-8',{fatal:true}),parts=[];
   try{while(true){const {done,value}=await reader.read();if(done)break;parts.push(decoder.decode(value,{stream:true}))}parts.push(decoder.decode());return JSON.parse(parts.join(''))}finally{try{await reader.cancel()}catch{}reader.releaseLock()}
  }
  async function makeCompressedBackup(blob){
   if(typeof CompressionStream!=='function')throw Error('このブラウザは圧縮保存に対応していません');
   return new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  }
  async function recordBackupExport(){
   const time=new Date().toISOString();try{await put('backupLastV1',time);if($('backupLast'))$('backupLast').textContent='前回のファイル保存操作：'+new Date(time).toLocaleString('ja-JP')}catch{}
  }
  backupActions.bkGzip=async(_,btn)=>{
   if(backupBusy)return;
   if(typeof CompressionStream!=='function')return toast('このブラウザでは圧縮保存が使えません。通常版を保存してね');
   backupBusy=true;if(btn)btn.disabled=true;
   const status=$('backupCompressionStatus');if(status)status.textContent='圧縮バックアップを作成中…';
   try{
    const raw=new Blob([await bkText()],{type:'application/json'}),compressed=await makeCompressedBackup(raw);
    const ok=await saveFile(backupName(true),new Blob([compressed],{type:'application/gzip'}));
    if(!ok){if(status)status.textContent='圧縮ファイルはダウンロード画面から保存できます。';showBackupDownload(backupName(true),compressed);return}
    await recordBackupExport();
    const percent=raw.size?Math.round((1-compressed.size/raw.size)*100):0;
    if(status)status.textContent=storageFmt(raw.size)+' → '+storageFmt(compressed.size)+(percent>0?'（約'+percent+'%削減）':'（容量削減なし）')+' · 保存操作完了';
   }catch(e){if(e.emptyBackup){if(status)status.textContent=e.message;return toast(e.message)}if(status)status.textContent='圧縮バックアップを作成できませんでした。通常版は今まで通り使えます。';toast('圧縮保存できませんでした')}finally{backupBusy=false;if(btn)btn.disabled=false}
  };

  let backupReport='',backupInspectBusy=false;
  function inspectBackupStructure(x){
   const errors=[],warnings=[],images=new Map(),counts={},fontRows=[],obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
   const error=(path,reason,id)=>errors.push({path,reason,...(typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id)?{id}:{})});
   const array=(v,path,required=true)=>{if(!Array.isArray(v)){if(required)error(path,'配列がありません');return []}counts[path]=v.length;return v};
   const ids=(rows,path)=>{const seen=new Set();rows.forEach((v,i)=>{if(!obj(v)||typeof v.id!=='string'||!v.id)error(path+'['+i+']','IDがありません');else if(seen.has(v.id))error(path+'['+i+']','IDが重複',v.id);else seen.add(v.id)});return seen};
   const version=x?.felix;
   if(![2,3,4].includes(version)){error('felix','完全バックアップ形式ではありません（旧単体形式は復元のみ対応）');return {errors,warnings,images,counts,fontRows,version:'unknown'}}
   const table=version===4?array(x.imageTable,'imageTable'):[];
   const pattern=/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+={0,2}$/i;
   const addImage=(v,path,id)=>{if(typeof v!=='string'||!pattern.test(v)){error(path,'画像形式が不正',id);return}if(!images.has(v))images.set(v,{path,id})};
   const walk=(v,path,id)=>{
    if(typeof v==='string'&&v.startsWith('data:image/'))addImage(v,path,id);
    else if(Array.isArray(v))v.forEach((a,i)=>walk(a,path+'['+i+']',id));
    else if(obj(v)){
     if(typeof v.id==='string')id=v.id;
     if(Object.hasOwn(v,'felixImage')){if(version!==4||Object.keys(v).length!==1||!Number.isInteger(v.felixImage)||!table[v.felixImage])error(path,'画像の参照切れ',id);else addImage(table[v.felixImage],path,id);return}
     for(const [k,a] of Object.entries(v))if(!['imageTable','fonts'].includes(k))walk(a,path+'.'+k.replace(/[^a-zA-Z0-9_]/g,'_').slice(0,40),id);
    }
   };
   const lens=array(x.lens,'lens'),pkgs=array(x.pkgs,'pkgs'),studio=obj(x.studio)?x.studio:{};
   if(!obj(x.studio))error('studio','記録がありません');
   if(x.library44!==undefined){
     const lib=x.library44,items=array(lib?.items,'library44.items');
     ids(items,'library44.items');
     for(const k of ['favorites','trash'])if(array(lib?.[k],'library44.'+k).some(h=>typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h)))error('library44.'+k,'写真IDが不正です');
     for(const item of items){
       const src=item?.src;
       if(!/^[a-f0-9]{64}$/.test(item?.id)||typeof item?.name!=='string'||typeof item?.date!=='string'||!(
         typeof src==='string'&&(pattern.test(src)||zipMedia.get(x)?.has('sharedImageV1:'+lazyImageId(src)))||
         version===4&&obj(src)&&Number.isInteger(src.felixImage)&&table[src.felixImage]
       ))error('library44.items','写真庫の画像が不正です')
     }
   }
   const purchaseIds=ids(lens,'lens');ids(pkgs,'pkgs');
   lens.forEach((v,i)=>{if(!obj(v)||!v.shop||!v.name)error('lens['+i+']','商品名またはショップ名がありません',v?.id)});
   pkgs.forEach((p,i)=>{if(!obj(p)||!Array.isArray(p.items)){error('pkgs['+i+']','荷物の商品一覧が不正',p?.id);return}p.items.forEach((v,j)=>{if(v?.lensId&&!purchaseIds.has(v.lensId))warnings.push({path:'pkgs['+i+'].items['+j+']',reason:'購入記録にない商品リンク（復元後の整理対象）'})})});
   array(studio.items,'studio.items');array(studio.shipments,'studio.shipments');array(studio.templates,'studio.templates');array(x.gloss,'gloss');
   if(version>=3){
    if(!obj(x.fx))error('fx','為替設定がありません');
    if(!obj(x.photo)||!RATIOS.includes(x.photo.ratio)||![800,1200,1600,2000].includes(+x.photo.size))error('photo','写真設定が不正');
    const decoration=(rows,path)=>array(rows,path).forEach((t,i)=>{if(!obj(t)||typeof t.id!=='string'||![t.x,t.y,t.s].every(Number.isFinite)||t.s<=0||(!t.stamp&&typeof t.text!=='string')||(t.stamp&&(!Array.isArray(t.stamp)||!stampSets[t.stamp[0]]?.[1]?.[t.stamp[1]])))error(path+'['+i+']','文字・スタンプ設定が不正',t?.id)});
    const photos=(rows,path)=>{const a=array(rows,path);if(a.length>12)error(path,'写真が12枚を超えています');a.forEach((p,i)=>{if(!obj(p)||![p.x,p.y,p.z,p.rot].every(Number.isFinite)||p.z<=0||!(typeof p.url==='string'&&pattern.test(p.url)||obj(p.url)&&Object.hasOwn(p.url,'felixImage')))error(path+'['+i+']','写真設定が不正')})};
    decoration(x.ptext,'ptext');photos(x.photos,'photos');
    if(x.projects!==undefined){const rows=array(x.projects,'projects');ids(rows,'projects');rows.forEach((p,i)=>{const path='projects['+i+']';if(!obj(p)||typeof p.name!=='string'||!obj(p.settings)||!RATIOS.includes(p.settings.ratio)||![800,1200,1600,2000].includes(+p.settings.size)){error(path,'作品設定が不正',p?.id);return}decoration(p.text,path+'.text');photos(p.photos,path+'.photos')})}
    if(x.presets!==undefined){const rows=array(x.presets,'presets');ids(rows,'presets');rows.forEach((p,i)=>{if(!presetShape(p))error('presets['+i+']','デザイン設定が不正',p?.id);else decoration(p.text,'presets['+i+'].text')})}
    const fonts=array(x.fonts,'fonts'),seen=new Set();fonts.forEach((f,i)=>{if(!obj(f)||!/^FelixFont[a-f0-9]{32}$/i.test(f.key)||seen.has(f.key)||typeof f.name!=='string'||typeof f.data!=='string'||!/^data:application\/octet-stream;base64,[A-Za-z0-9+/]+={0,2}$/.test(f.data))error('fonts['+i+']','フォント形式が不正');else{seen.add(f.key);fontRows.push({key:f.key,data:f.data,path:'fonts['+i+']'})}});
   }else warnings.push({path:'felix',reason:'旧形式：写真編集・フォント等の完全検査は対象外'});
   walk(x,'backup');table.forEach((v,i)=>addImage(v,'imageTable['+i+']'));
   counts.images=images.size+(zipMedia.get(x)?.size||0);return {errors,warnings,images,counts,fontRows,version};
  }
  async function inspectBackupFile(file,parsed){
   let result;
   try{result=inspectBackupStructure(parsed||await readBackupFile(file))}catch{return {version:'unknown',counts:{},errors:[{path:'JSON',reason:'ファイルを解析できません'}],warnings:[]}}
   for(const [data,where] of result.images){
    let url;try{url=URL.createObjectURL(d2b(data));const im=new Image();im.src=url;await im.decode();if(!im.naturalWidth)throw Error('image')}catch{result.errors.push({path:where.path,reason:'画像を展開できません'})}finally{if(url)URL.revokeObjectURL(url)}
   }
   for(const f of result.fontRows){try{const face=new FontFace(f.key,await d2b(f.data).arrayBuffer());await face.load()}catch{result.errors.push({path:f.path,reason:'フォントを読み込めません'})}}
   return {version:result.version,counts:result.counts,errors:result.errors,warnings:result.warnings};
  }
  async function runBackupInspection(file){
   if(!file||backupInspectBusy)return;const panel=$('backupInspection');if(!panel)return;backupInspectBusy=true;backupReport='';panel.textContent='バックアップを検査中…（データは変更しません）';
   try{
    const result=await inspectBackupFile(file);
    backupReport=JSON.stringify({build:buildVersion(),checked:new Date().toISOString(),format:result.version,bytes:file.size,counts:result.counts,errors:result.errors,warnings:result.warnings},null,2);
    if(!panel.isConnected)return;
    const labels={'lens':'購入商品','pkgs':'荷物','studio.items':'在庫・販売記録','studio.shipments':'送料記録','studio.templates':'定型文','gloss':'用語集','photos':'編集中の写真','projects':'保存作品','presets':'保存デザイン','fonts':'追加フォント','images':'異なる画像データ'};
    panel.innerHTML='<div class="fxp"><b>'+(!result.errors.length?(result.warnings.length?'検査完了・注意事項あり':'検査合格 ♡'):'要確認：'+result.errors.length+'件の異常')+'</b><p class="mute">形式 Ver.'+esc(result.version)+' · '+storageFmt(file.size)+'</p>'+Object.entries(labels).filter(([k])=>Object.hasOwn(result.counts,k)).map(([k,l])=>'<div class="row"><small style="flex:1">'+l+'</small><b>'+result.counts[k]+'</b></div>').join('')+[...result.errors,...result.warnings].slice(0,12).map(v=>'<p class="mute" style="overflow-wrap:anywhere">'+esc(v.path+'：'+v.reason)+'</p>').join('')+'<small>読み取り専用の検査です。実機での復元成功を保証するものではありません。</small></div><button class="wide ghost" data-act="backupReportCopy" style="margin-top:8px">診断結果をコピー</button>';
   }catch{if(panel.isConnected)panel.textContent='検査できませんでした。ファイルと端末の空き容量を確認してね'}finally{backupInspectBusy=false}
  }
  backupActions.backupReportCopy=()=>{if(backupReport)copy(backupReport)};

  /* Full portable backup: explicit allowlist, no credentials. */
  let backupBusy=false;
  async function backupSnapshot(inline,allowEmpty=false){
   const captured=JSON.parse(JSON.stringify(captureBackup()));
   captured.library44=await get('library44')||{items:[],favorites:[],trash:[]};
   const snapshot=inline?await materializeShared(captured):captured;
   const photos=currentPhotos().map(async ({url,z,x,y,rot})=>{
    const response=await fetch(url);if(!response.ok)throw Error('photo');
    return {z,x,y,rot,url:await backupDataURL(await response.blob())};
   });
   [snapshot.projects,snapshot.photos]=await Promise.all([projectExport(),Promise.all(photos)]);
   snapshot.fonts=[];
   for(const row of await get('studioFontList')||[]){
    const bytes=await get('studioFont:'+row.key);if(!(bytes instanceof ArrayBuffer))throw Error('font');
    snapshot.fonts.push({key:row.key,name:row.name,data:await backupDataURL(new Blob([bytes],{type:'application/octet-stream'}))});
   }
   // Settings alone are present even on a fresh install. Check all user content
   // after projects, photos and fonts are collected, before any file or upload.
   const {studio}=snapshot;
   if(!allowEmpty&&![snapshot.lens,snapshot.pkgs,snapshot.privateScan?.w,snapshot.privateScan?.ems,snapshot.gloss,studio?.items,studio?.shipments,studio?.templates,
     snapshot.library44?.items,snapshot.ptext,snapshot.photos,snapshot.presets,snapshot.projects,snapshot.fonts]
     .some(rows=>Array.isArray(rows)&&rows.length)){
     const message='保存する記録が0件のため、バックアップを停止しました。以前のバックアップはそのままです。';
     storageEvent('空のバックアップを停止');
     const notice=$('backupProtection');
     if(notice){notice.hidden=false;notice.textContent=message}
     throw Object.assign(new Error(message),{emptyBackup:true});
   }
   const notice=$('backupProtection');if(notice)notice.hidden=true;
   return snapshot;
  }
  async function bkText(){
   const snapshot=await backupSnapshot(true);
   const imageTable=[],imageIds=new Map();const encode=v=>{if(typeof v==='string'&&/^data:image\/[a-z0-9.+-]+;base64,/i.test(v)){if(!imageIds.has(v)){imageIds.set(v,imageTable.length);imageTable.push(v)}return {felixImage:imageIds.get(v)}}if(Array.isArray(v))return v.map(encode);if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]));return v};const packed=encode(snapshot);packed.felix=4;packed.imageTable=imageTable;return JSON.stringify(packed);
  }
  function showBackupDownload(name,blob){
   openM('<h2>バックアップをダウンロード</h2><p>下のリンクからファイルを保存してね。</p><a id="backupDownload">ファイルをダウンロード</a><button id="closeBackupDownload" class="wide ghost" style="margin-top:12px">閉じる</button>');
   const link=$('backupDownload'),url=URL.createObjectURL(blob);
   $('closeBackupDownload').onclick=closeM;
   link.href=url;link.download=name;
   let clicked=false;
   link.onclick=()=>{clicked=true;recordBackupExport()};
   const observer=new MutationObserver(()=>{
    if(link.isConnected)return;
    observer.disconnect();
    if(clicked)setTimeout(()=>URL.revokeObjectURL(url),60000);else URL.revokeObjectURL(url);
   });
   observer.observe($('mbox'),{childList:true});
  }
  backupActions.bkSave=async(_,btn)=>{if(backupBusy)return;backupBusy=true;if(btn)btn.disabled=true;try{const data=await bkText(),ok=await saveFile(backupName(),new Blob([data],{type:'application/json'}));if(!ok)showBackupDownload(backupName(),new Blob([data],{type:'application/json'}));else await recordBackupExport()}catch(e){if(e.emptyBackup)return toast(e.message);toast('バックアップを作成できませんでした。写真・容量を確認してね')}finally{backupBusy=false;if(btn)btn.disabled=false}};
  async function writeFullBackup(entries){
   if(!hasDatabase())throw Error('IndexedDB required');
   await sharedWrite(entries);
  }
  async function restoreFull(x,checkpoint=[],undo=false,merge=false){
   if(x.presets!==undefined&&(!Array.isArray(x.presets)||!x.presets.every(presetShape)||new Set(x.presets.map(p=>p.id)).size!==x.presets.length))return toast('デザインデータの形式が正しくありません');
   if(x.projects!==undefined&&(!Array.isArray(x.projects)||!x.projects.every(projectShape)||new Set(x.projects.map(p=>p.id)).size!==x.projects.length))return toast('作品データの形式が正しくありません');
   if(backupBusy)return;
   const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
   const list=v=>Array.isArray(v);
   if(!obj(x.studio)||!list(x.studio.items)||!list(x.studio.shipments)||!list(x.studio.templates)||!list(x.lens)||!list(x.gloss)||!list(x.pkgs)||!obj(x.fx)||!obj(x.photo)||!list(x.ptext)||!list(x.photos)||x.photos.length>12||!list(x.fonts)||x.lens.some(r=>!obj(r)||!r.shop||!r.name)||x.ptext.some(t=>!obj(t)||typeof t.id!=='string'||!Number.isFinite(t.x)||!Number.isFinite(t.y)||!Number.isFinite(t.s)||t.s<=0||(!t.stamp&&typeof t.text!=='string')||(t.stamp&&(!Array.isArray(t.stamp)||!stampSets[t.stamp[0]]?.[1]?.[t.stamp[1]]))))return toast('バックアップの形式が正しくありません');
   if(!hasDatabase())return toast('完全復元には通常のSafariなどの保存領域が必要です');
   const incoming=cleanStudioTemplates?await cleanStudioTemplates(x.studio):x.studio;
   const templateNote=undo?'変更前の定型文も復元します。':incoming.templates.length?'定型文 '+incoming.templates.length+'件で現在の定型文を置き換えます。':'現在の定型文はそのまま残します。';
   const ok=merge?await ask('比較画面の優先順で統合します。変更前の控えは直近1回分だけ残ります。','統合する'):undo?await ask('現在のFelixと変更前の控えを入れ替えます。','元に戻す'):await ask('完全バックアップを復元します。現在の購入記録・売上・写真編集などを置き換えます。必要なら先に現在のバックアップを保存してください。\n購入 '+x.lens.length+'件 / 荷物 '+x.pkgs.length+'件 / 編集写真 '+x.photos.length+'枚 / フォント '+x.fonts.length+'個\n'+templateNote+'\nAPIキーと配送サービス接続は変更しません。','復元する');if(!ok||backupBusy)return;
   backupBusy=true;const photos=[],faces=[];
   try{
    const settings={...PD,...x.photo};if(!RATIOS.includes(settings.ratio)||![800,1200,1600,2000].includes(+settings.size))throw Error('settings');if(!Object.hasOwn(PhotoFrames.choices,settings.frame))settings.frame='none';
    for(const p of x.photos){
     if(!obj(p)||!/^data:image\/[a-z0-9.+-]+;base64,/i.test(p.url)||![p.x,p.y,p.z,p.rot].every(Number.isFinite)||p.z<=0)throw Error('photo');
     const blob=d2b(p.url),url=URL.createObjectURL(blob),im=new Image();photos.push({url,im,z:p.z,x:p.x,y:p.y,rot:p.rot});im.src=url;await im.decode();
    }
    const seen=new Set();
    for(const f of x.fonts){
     if(!obj(f)||!/^FelixFont[a-f0-9]{32}$/i.test(f.key)||seen.has(f.key)||typeof f.name!=='string'||!/^data:application\/octet-stream;base64,/.test(f.data))throw Error('font');
     seen.add(f.key);const bytes=await d2b(f.data).arrayBuffer(),face=new FontFace(f.key,bytes);await face.load();faces.push({key:f.key,name:f.name,bytes,face});
    }
    await applyFullBackup(x,settings,photos,faces,checkpoint,undo);return true;
   }catch(e){for(const p of photos)if(!currentPhotos().includes(p))URL.revokeObjectURL(p.url);toast(e?.name==='QuotaExceededError'?'容量不足で復元できませんでした。端末の空きを確認してください。':'復元できませんでした。ファイルと空き容量を確認してね')}finally{backupBusy=false}
  }
  function showBackupCopy(data){
   openM('<h2>バックアップをコピー</h2><p class="mute">ボタンでコピーできない場合は、テキスト欄を長押しして「すべてを選択」→「コピー」を選んでね。</p><textarea id="backupCopyText" aria-label="コピーするバックアップ" readonly></textarea><div class="acts"><button id="backupCopyNow" class="pri">コピー</button><button id="backupCopyFile">ファイルとして保存</button></div>');
   const field=$('backupCopyText');
   field.value=data;
   $('backupCopyNow').onclick=()=>{
    field.focus();
    field.select();
    field.setSelectionRange(0,field.value.length);
    try{if(document.execCommand('copy'))return toast('コピーしました ♡')}catch{}
    toast('選択した内容を長押しして「コピー」を押してね');
   };
   $('backupCopyFile').onclick=async()=>{
    const name=backupName(),blob=new Blob([data],{type:'application/json'});
    if(await saveFile(name,blob)){closeM();await recordBackupExport()}else showBackupDownload(name,blob);
   };
  }
  backupActions.bkCopy=async(_,btn)=>{
   if(backupBusy)return;backupBusy=true;if(btn)btn.disabled=true;
   try{
    const dataPromise=bkText();
    if(typeof ClipboardItem==='function'&&navigator.clipboard?.write){
     try{
      const copyBlob=dataPromise.then(data=>new Blob([data],{type:'text/plain'}));
      copyBlob.catch(()=>{});
      await navigator.clipboard.write([new ClipboardItem({'text/plain':copyBlob})]);
      await dataPromise;
      return toast('コピーしました ♡');
     }catch{}
    }
    const data=await dataPromise;
    if(!btn||btn.isConnected)showBackupCopy(data);
   }catch(e){if(e.emptyBackup)return toast(e.message);toast('バックアップを作成できませんでした。ファイル保存も試してね')}finally{backupBusy=false;if(btn)btn.disabled=false}
  };
  backupActions.rsReadClipboard=async(_,btn)=>{
   const field=$('rsText');if(!field)return;
   if(btn)btn.disabled=true;
   try{
    const text=await navigator.clipboard.readText();
    if(!field.isConnected)return;
    if(!text.trim())return toast('クリップボードにバックアップがありません');
    field.value=text;
    toast('貼り付けました。「貼り付けた内容を読み込む」を押してね');
   }catch{
    if(!field.isConnected)return;
    field.focus();
    toast('入力欄を長押しして「ペースト」を選ぶか、バックアップファイルを選んでね');
   }finally{if(btn)btn.disabled=false}
  };
  backupActions.rsPaste=async(_,btn)=>{
   if(backupBusy)return;const field=$('rsText');if(!field?.value.trim())return toast('バックアップ内容を貼り付けてね');
   if(btn)btn.disabled=true;
   try{const data=JSON.parse(field.value);await restore(data)}catch{toast('バックアップ内容を読み込めません。コピーが途中で切れていないか確認してね')}finally{if(btn)btn.disabled=false}
  };

  const undoKey='p1Undo43';
  let previewBusy=false;
  const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  function mergeBackup(a,b){
    const conflicts=[],z={...a},st=z.studio={...a.studio};
    let same=0;
    function join(label,left=[],right=[],key=v=>v.id){
      const rows=left.slice(),index=new Map(rows.map(r=>[key(r),r]));
      for(const row of right){
        const id=key(row);
        if(!id)throw Error(label+'の識別情報がありません');
        if(index.has(id)){
          if(canonical(index.get(id))!==canonical(row))conflicts.push(label+' '+String(id).slice(-16));
          else same++;
        }else{index.set(id,row);rows.push(row)}
      }
      return rows
    }
    // Different identifiers can describe different units even when the photo matches.
    const purchased=new Map(a.lens.map(p=>[p.id,p]));
    const identity=p=>p.orderId&&canonical([p.orderId,p.shop,p.name,p.texture||'']);
    const known=new Set(a.lens.map(identity).filter(Boolean));
    for(const p of b.lens){
      if(!purchased.has(p.id)&&known.has(identity(p)))throw Error('同じ注文・商品に別のIDがあります。誤統合を防ぐため中止しました');
      const prev=purchased.get(p.id);
      if(prev&&prev.orderId&&p.orderId&&prev.orderId!==p.orderId)throw Error('商品IDと注文番号が一致しません');
    }
    z.lens=join('商品',a.lens,b.lens);
    const trackKey=k=>String(k.track||'').normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'');
    const tracks=new Map();
    for(const k of a.pkgs)if(k.track){const key=trackKey(k);if(!tracks.has(key))tracks.set(key,[]);tracks.get(key).push(k)}
    const packets=new Map(a.pkgs.map(k=>[k.id,k]));
    for(const k of b.pkgs){
      if(k.track&&!packets.has(k.id)&&tracks.get(trackKey(k))?.some(old=>{const x=parcelShops(old,a.lens),y=parcelShops(k,b.lens);return x.size!==1||y.size!==1||x.has([...y][0])}))throw Error('同一パケットに別のIDがあります。箱を確認してください');
      if(packets.has(k.id)&&packets.get(k.id).track!==k.track)throw Error('同じ箱IDに別のパケット番号があります');
    }
    z.pkgs=join('荷物',a.pkgs,b.pkgs).map(k=>({...k}));
    const byBox=new Map(z.pkgs.map(k=>[k.id,k]));
    for(const k of b.pkgs)if(packets.has(k.id)){
      const old=byBox.get(k.id);
      old.items=join('箱内商品',old.items,k.items,i=>i.lensId||i.id||canonical(i))
    }
    for(const k of ['items','shipments'])st[k]=join(k==='items'?'売上・在庫':'送料',a.studio[k],b.studio[k],r=>r.id||canonical(r));
    for(const k of ['boxExtras','boxNumberHistory'])st[k]={...b.studio[k],...a.studio[k]};
    st.templates=join('定型文',a.studio.templates,b.studio.templates,r=>canonical([r.name,r.text,r.category??0]));
    z.gloss=join('用語',a.gloss,b.gloss,r=>r.zh);
    z.fonts=join('フォント',a.fonts,b.fonts,r=>r.key);
    z.presets=join('デザイン',a.presets,b.presets);
    z.projects=join('作品',a.projects,b.projects);
    if(b.photos?.length||b.ptext?.length){
      if(!a.photos.length&&!a.ptext.length)Object.assign(z,{photos:b.photos,ptext:b.ptext,photo:b.photo});
      else if(canonical([a.photo,a.photos,a.ptext])!==canonical([b.photo,b.photos,b.ptext]))conflicts.push('写真の編集中データ')
    }
    if(b.privateScan){
      const l=a.privateScan||{},r=b.privateScan,d=z.privateScan={...l};
      for(const k of ['o','w','s','ems'])d[k]=join('スキャン',l[k],r[k],v=>k==='o'?v.id:k==='ems'?v.codes[0]:v.no);
      for(const k of ['links','owners','watch','manual','confirmed','adjust']){
        for(const key of Object.keys(r[k]||{}))if(Object.hasOwn(l[k]||{},key)&&canonical(l[k][key])!==canonical(r[k][key])){
          if(['links','owners'].includes(k))throw Error('注文の紐付けが異なるため統合できません');
          conflicts.push('注文情報 '+key.slice(-10))
        }
        d[k]={...r[k],...l[k]}
      }
      d.directAt=Math.max(l.directAt||0,r.directAt||0);
      d.rev=Math.max(l.rev||0,r.rev||0)+1;
      if(l.boxes||r.boxes)d.boxes=join('箱',l.boxes,r.boxes);
      delete d.list;delete d.user;
      FelixImport.inspect(d,[])
    }
    if(b.library44){
      const left=a.library44||{},right=b.library44;
      const union=k=>[...new Set([...(left[k]||[]),...(right[k]||[])])];
      z.library44={items:join('写真庫',left.items,right.items),favorites:union('favorites'),trash:union('trash')};
    }
    return {data:z,conflicts,same}
  }
  function figures(x){
    const photos=new Set();
    function walk(v){
      if(typeof v==='string'&&v.startsWith('data:image/'))photos.add(v);
      else if(v&&typeof v==='object')Object.values(v).forEach(walk)
    }
    walk(x);
    const total=p1Amount(x.lens,x.privateScan||{});
    return [x.lens.length,total.pieces,x.pkgs.length,photos.size,x.projects?.length||0,x.photos.length,x.studio.items.filter(r=>r.sold).length,x.studio.templates.length,x.gloss.length,x.fonts.length,(total.cents/100).toFixed(2),total.missing,x.library44?.items.length||0,x.library44?.favorites.length||0]
  }
  function preview(a,b,plan,undo,reason,old,source){
    const current=figures(a),incoming=figures(b),merged=plan&&figures(plan.data);
    const names=['商品','購入点数','荷物','画像（重複除外）','保存作品','編集中の写真','売却記録','定型文','用語','フォント','商品代（元）','単価不明','写真庫への追加','お気に入り'];
    const row=values=>'<tr>'+values.map(v=>'<td>'+esc(String(v))+'</td>').join('')+'</tr>';
    return new Promise(resolve=>{
      openM('<h2>'+(undo?'変更前に戻す':'取り込み前の確認')+'</h2>'+(source?'<p style="overflow-wrap:anywhere">P1 ・ '+esc(source)+'</p><small>Felixだけの記録も残します。現在の件数が違う場合はやめてください。</small>':'')+'<table class="p1Compare">'+row(['項目','現在',undo?'戻した後':'読込元',...(merged?['統合後']:[])])+names.map((n,i)=>row([n,current[i],incoming[i],...(merged?[merged[i]]:[])])).join('')+'</table><small>商品代は返金済み・返金待ちを除く概算。送料は含みません。</small>'+
       (plan?'<p>重複 '+plan.same+'件 ・ 差異 '+plan.conflicts.length+'件</p><small>統合では設定と同じIDの記録は'+(source?'P1':'現在のFelix')+'を優先します。'+esc(plan.conflicts.slice(0,6).join(' ／ '))+'</small><button class="pri wide" data-plan="merge">重複を除いて統合</button>':reason?'<p>'+esc(reason)+'</p>':'')+
       (source?'':old?'<p>旧形式は統合のみ対応します。</p>':(undo?'<p>現在の内容と入れ替えます。</p>':'<p>置き換えると現在の注文や出品情報も読込元の内容になります。変更前の控えは端末に直近1回分だけ残ります。</p>')+
       '<button class="wide" data-plan="replace">'+(undo?'この状態に戻す':'読込元で置き換える')+'</button>')+'<button class="wide ghost" data-plan="cancel">やめる</button>');
      $('m').onclick=e=>{const el=e.target.closest('[data-plan]');if(!el&&e.target!==$('m'))return;closeM();resolve(el?.dataset.plan||'cancel')}
    })
  }
  async function inlineBackup(x){
    function expand(v,lookup){
      const ref=lookup(v);
      if(ref!==undefined)return ref;
      if(Array.isArray(v))return v.map(item=>expand(item,lookup));
      if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([key,item])=>[key,expand(item,lookup)]));
      return v
    }
    const media=zipMedia.get(x);
    if(media){
      const table=new Map();
      for(const [k,v] of media)table.set('data:,felix-shared-'+k.split(':')[1],await backupDataURL(v));
      return expand(x,v=>table.get(v))
    }
    if(x.felix!==4)return x;
    const {imageTable,...body}=x;
    return expand({...body,felix:3},v=>v&&typeof v==='object'&&Object.hasOwn(v,'felixImage')?imageTable[v.felixImage]:undefined)
  }
  async function restore(x,undo=false,source=""){
    if(backupBusy||previewBusy)return;
    previewBusy=true;
    try{
      if(!hasDatabase())throw Error('安全な復元には端末の保存領域が必要です');
      if(!x)throw Error('バックアップがありません');
      const expected=(await get('p1DataRevision43'))??null;
      const a=await backupSnapshot(true,true);
      const old=x.felix===2||Array.isArray(x)||Array.isArray(x.records)||(!x.felix&&x.items&&x.templates);
      if(old){
        const lens=Array.isArray(x)?x:x.records||x.lens||[];
        const studio=x.studio||(!x.felix&&x.items?x:null);
        if(!lens.length&&!studio&&!x.gloss?.length)throw Error('旧形式の内容を確認してください');
        x={felix:3,lens,studio:studio||{items:[],shipments:[],templates:[]},pkgs:x.pkgs||[],gloss:x.gloss||[],fx:{},photo:PD,photos:[],fonts:[],ptext:[]}
      }
      const check=await inspectBackupFile(null,x);
      if(check.errors.length)throw Error('検査で異常が見つかりました。'+check.errors[0].reason);
      const b=await inlineBackup(x);
      if(b.privateScan)FelixImport.inspect(b.privateScan,[]);
      let plan,reason='';
      if(!undo)try{plan=source?mergeBackup(b,a):mergeBackup(a,b)}catch(e){reason='統合不可 ・ '+e.message}
      if((old||source)&&!plan)throw Error(reason);
      const mode=await preview(a,b,plan,undo,reason,old,source);
      if(source&&mode!=="merge")return false;
      if(mode==='cancel')return false;
      const next=mode==='merge'?plan.data:b;
      const verified=await inspectBackupFile(null,next);
      if(verified.errors.length)throw Error(verified.errors[0].reason);
      if(verified.warnings.length&&!await ask('注意 '+verified.warnings.length+'件 ・ '+verified.warnings[0].reason+'。続けますか？','続ける'))return false;
      const snapshot=await FelixZip.pack(a,u=>d2b(u),()=>{});
      await zipRead(snapshot);
      const ok=await restoreFull(next,[[undoKey,{blob:snapshot,at:Date.now(),expected}]],undo,mode==='merge');
      if(!ok)return false;
      return true
    }catch(e){if(source)throw e;toast('変更しませんでした。'+e.message);return false}
    finally{previewBusy=false}
  }
  backupActions.p1Undo=async()=>{
    const saved=await get(undoKey);
    if(!saved)return toast('変更前の控えがありません');
    try{await restore(await readBackupFile(saved.blob),true)}catch{toast('控えを読み込めませんでした')}
  };
  const cloudClientId='838871443449-sprasaharar33l4jjqtnjoi8ba7d0ipj.apps.googleusercontent.com';
  let cloudToken='',cloudUntil=0,cloudBusy=false,cloudClient=null,cloudFiles=new Map(),cloudEver=false,cloudPending=false,cloudTimer=0,cloudLoadPromise=null;
  let cloudHistoryNext = '', recentBackupCount = 0;
  function clearCloudHistory(){
    cloudFiles.clear();
    cloudHistoryNext = '';
    recentBackupCount = 0;
    if($('olderBackupList'))closeM();
    $('cloudList')?.replaceChildren();
  }
  function cloudStatus(message){
    const el=$('olderBackupStatus')||$('cloudStatus');
    if(el)el.textContent=message;
  }
  function cloudValid(){return !!cloudToken&&Date.now()<cloudUntil}
  function cloudPaint(){
    if(cloudToken&&!cloudValid()){cloudToken='';clearSuggestion();clearCloudHistory();cloudStatus('認証期限切れ。Googleに再接続してください')}
    const connected=cloudValid(),expiry=$('cloudExpiry'),connect=document.querySelector('[data-act=cloudConnect]'),disconnect=document.querySelector('[data-act=cloudDisconnect]'),switcher=document.querySelector('[data-act=cloudSwitch]');
    if(expiry){expiry.textContent=connected?'認証期限：'+new Date(cloudUntil).toLocaleString('ja-JP')+'（残り '+Math.ceil((cloudUntil-Date.now())/60000)+'分）':cloudEver?'再接続が必要です':'未接続';}
    if(connect){connect.hidden=connected;connect.disabled=cloudPending||cloudBusy;connect.textContent=cloudEver?'Googleに再接続':'Googleに接続'}
    if(disconnect){disconnect.hidden=!connected;disconnect.disabled=cloudBusy||cloudPending}
    if(switcher){switcher.hidden=!connected;switcher.disabled=cloudBusy||cloudPending}
    for(const btn of document.querySelectorAll('[data-act=cloudSave],[data-act=cloudHistory],[data-act=cloudHistoryMore],[data-act=cloudHistoryNext],[data-act=cloudRestore],[data-act=cloudFolder]'))btn.disabled=cloudBusy||cloudPending;
  }
  function cloudLoad(){
    if(window.google?.accounts?.oauth2)return Promise.resolve();
    if(!cloudLoadPromise)cloudLoadPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=()=>{if(window.google?.accounts?.oauth2)resolve();else reject(Error('Google認証を読み込めません'))};script.onerror=()=>{script.remove();reject(Error('Google認証を読み込めません'))};document.head.append(script)}).catch(e=>{cloudLoadPromise=null;throw e});
    return cloudLoadPromise;
  }
  const emailKey='felixDriveHintV1',mirrorKey='felixDriveFolderMirrorV1';
  function localRead(key){try{return localStorage.getItem(key)}catch{return null}}
  function rememberHint(value){
    try{if(value)localStorage.setItem(emailKey,value);else localStorage.removeItem(emailKey)}
    catch{storageEvent('アドレス設定の保存失敗')}
    paintHint();
  }
  function paintHint(){
    const label=$('cloudHintLabel'),value=localRead(emailKey);
    if(label)label.textContent=value==='off'?'アドレスの記憶はオフです。':value?'次回の接続に保存済みアドレスを使います。':'接続後、次回の入力用にアドレスをこの端末に記憶します。';
    const button=$('cloudHintToggle');
    if(button)button.textContent=value==='off'?'アドレスを記憶する':'記憶をオフにしてアドレスを消す';
  }
  async function learnHint(token){
    if(!token||localRead(emailKey)==='off')return;
    try{
      const response=await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
      if(!response.ok)return;
      const email=(await response.json()).user?.emailAddress;
      if(token===cloudToken&&localRead(emailKey)!=='off'&&typeof email==='string'&&/^[^@\s]+@[^@\s]+$/.test(email))rememberHint(email);
    }catch{} // A failed hint lookup must not interrupt Drive.
  }
  backupActions.cloudHintToggle=()=>{
    if(localRead(emailKey)==='off'){rememberHint(null);learnHint(cloudToken)}
    else rememberHint('off');
  };
  function cloudRefresh(){

    get(undoKey).then(v=>{const b=$('p1Undo');if(b){b.hidden=!v;if(v)b.textContent='変更前に戻す ・ '+new Date(v.at).toLocaleString('ja-JP')}}).catch(()=>{});
    paintHint();refreshFolder();cloudPaint();if(cloudValid())cloudStatus('接続済み ♡');else if(cloudEver)cloudStatus('Googleに再接続してください');}
  document.addEventListener('visibilitychange',cloudPaint);
  window.addEventListener('focus',cloudPaint);
  function cloudSchedule(){clearTimeout(cloudTimer);if(cloudValid())cloudTimer=setTimeout(()=>{cloudPaint();cloudSchedule()},Math.min(30000,Math.max(1,cloudUntil-Date.now())))}
  backupActions.cloudPrepare=async()=>{try{await cloudLoad();cloudStatus('準備完了。「Googleに接続」を押してね')}catch(e){cloudStatus(e.message)}};
  function cloudConnect(force=false){
    if(cloudBusy||cloudPending)return;

    if(!window.google?.accounts?.oauth2){backupActions.cloudPrepare();return}
    cloudPending=true;cloudPaint();
    const fail=message=>{cloudPending=false;cloudPaint();cloudStatus(message)};
    try{
      const hint=localRead(emailKey);
      cloudClient=google.accounts.oauth2.initTokenClient({...(!force&&hint&&hint!=='off'?{login_hint:hint}:{}),client_id:cloudClientId,scope:'https://www.googleapis.com/auth/drive.file',callback:r=>{
        if(r.error||!r.access_token){fail('接続できませんでした。もう一度試してください');return}
        const seconds=Number(r.expires_in);if(!Number.isFinite(seconds)||seconds<=0){fail('認証期限を確認できませんでした');return}
        if(force&&localRead(emailKey)!=='off')rememberHint(null);
        cloudToken=r.access_token;cloudUntil=Date.now()+seconds*1000;cloudEver=true;cloudPending=false;clearCloudHistory();cloudPaint();cloudSchedule();cloudStatus('接続済み ♡');learnHint(cloudToken);refreshFolder();
      },error_callback:()=>fail('認証画面が閉じられたか、開けませんでした')});
      cloudClient.requestAccessToken({prompt:force?'select_account':''});
    }catch(e){fail('接続できませんでした')}
  }
  backupActions.cloudConnect=()=>cloudConnect();
  backupActions.cloudSwitch=()=>cloudConnect(true);
  function cloudReady(){if(!cloudValid()){cloudPaint();throw Error('Googleに接続し直してください（再接続後に保存・履歴を押してください）')}}
  async function cloudFetch(url,options={}){
    cloudReady();const r=await fetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+cloudToken},cache:'no-store'});
    if(r.status===401){cloudToken='';cloudUntil=0;clearSuggestion();clearCloudHistory();cloudPaint();throw Error('認証期限切れ。再接続してください')}
    if(!r.ok)throw Error('Google Drive通信エラー ('+r.status+')');return r;
  }
  const cloudBase='https://www.googleapis.com/drive/v3/files';
  const folderSetting='cloudBackupFolderV1',pickerKeySetting='cloudPickerKeyV1';
  let cloudFolder=null,pickerLoadPromise=null;
  let folderGeneration=0,suggestion=null,mirrorFailed=false;
  const rootChoice={root:true};
  const validFolder=f=>f&&typeof f.id==='string'&&/^[A-Za-z0-9_-]+$/.test(f.id)&&typeof f.name==='string';
  function mirrorFolder(value){
    try{localStorage.setItem(mirrorKey,JSON.stringify(value));mirrorFailed=false}
    catch{mirrorFailed=true;try{localStorage.removeItem(mirrorKey)}catch{}storageEvent('保存先の副本を書き込めません')}
  }
  function clearSuggestion(){
    suggestion=null;
    const el=$('cloudUseSuggestion');if(el){el.hidden=true;el.textContent=''}
  }
  async function setFolder(value){
    ++folderGeneration;clearSuggestion();
    try{await put(folderSetting,value||rootChoice)}
    catch(e){storageEvent('保存先の書き込み失敗');throw Error('保存先を記録できませんでした')}
    mirrorFolder(value||rootChoice);cloudFolder=value;paintCloudFolder();
  }
  async function folderReadAttempt(){
    let timer;
    try{return await Promise.race([get(folderSetting),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),3000)})])}
    finally{clearTimeout(timer)}
  }
  async function readCloudFolder(){
    const generation=folderGeneration;
    let readable=false;
    for(const delay of [0,250,750]){
      if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
      try{
        const value=await folderReadAttempt();
        if(generation!==folderGeneration)throw Error();
        if(validFolder(value)||value?.root===true){
          mirrorFolder(value);
          return value.root?null:value;
        }
        if(value!=null)throw Error();
        if(!localRead(mirrorKey))return null;
        readable=true;
      }catch{if(generation!==folderGeneration)throw Error('保存先を再確認してください');storageEvent('保存先の読み込み失敗')}
    }
    if(generation!==folderGeneration)throw Error('保存先を再確認してください');
    let copy;try{copy=JSON.parse(localRead(mirrorKey))}catch{}
    if(validFolder(copy)||copy?.root===true){
      storageEvent('保存先の副本を使用');
      if(readable)try{await put(folderSetting,copy)}catch{storageEvent('保存先の復旧失敗')}
      return copy.root?null:copy;
    }
    throw Error('保存先を読み込めません。再確認してください');
  }
  function paintCloudFolder(){
    const e=$('cloudFolderName');
    if(e)e.textContent=(cloudFolder?'保存先：'+cloudFolder.name:'保存先：マイドライブ')+(mirrorFailed?'（副本の保存に失敗）':'');
  }
  async function refreshFolder(){
    const seq=++folderGeneration;clearSuggestion();
    const e=$('cloudFolderName');if(e)e.textContent='保存先を確認中…';
    try{
      const value=await readCloudFolder();
      if(seq!==folderGeneration)return;
      cloudFolder=value;paintCloudFolder();
      if(!value&&cloudValid()&&!localRead(mirrorKey))await findPreviousFolder(seq);
    }catch{
      if(seq===folderGeneration&&e)e.textContent='保存先を読み込めません。再確認してください。';
    }
  }
  backupActions.cloudRetryFolder=()=>{if(!cloudBusy&&!cloudPending)return refreshFolder()};
  async function findPreviousFolder(seq,manual=false){
    const token=cloudToken;
    const current=()=>seq===folderGeneration&&cloudValid()&&cloudToken===token;
    try{
      const q=new URLSearchParams({q:"trashed = false and appProperties has { key='felixBackup' and value='1' }",fields:'nextPageToken,files(parents)',orderBy:'createdTime desc',pageSize:'30'});
      const seen=new Set();
      for(let page=0;page<3&&current();page++){
        const data=await(await cloudFetch(cloudBase+'?'+q)).json();
        for(const file of data.files||[]){
          const id=file.parents?.[0];
          if(!current()||seen.size>=6)break;
          if(typeof id!=='string'||!/^[A-Za-z0-9_-]+$/.test(id)||seen.has(id))continue;
          seen.add(id);
          let folder;try{folder=await verifyCloudFolder(id)}catch{continue}
          const el=$('cloudUseSuggestion');if(!current()||!el)return;
          suggestion={folder,token};el.textContent='履歴の保存先「'+folder.name+'」を使う';el.hidden=false;
          if(manual)cloudStatus('保存先の候補が見つかりました');
          return;
        }
        if(!data.nextPageToken||seen.size>=6)break;
        q.set('pageToken',data.nextPageToken);
      }
      if(current()&&manual)cloudStatus('利用できる候補がありません。保存先を変更から選択してください');
    }catch{if(current()&&manual)cloudStatus('履歴を取得できませんでした')}
  }
  backupActions.cloudFindFolder=(_,btn)=>cloudRun(btn,async()=>{
    clearSuggestion();cloudStatus('保存先を検索中…');await findPreviousFolder(folderGeneration,true);
  });
  backupActions.cloudUseFolder=(_,btn)=>cloudRun(btn,async()=>{
    if(!suggestion||suggestion.token!==cloudToken)throw Error('候補を検索し直してください');
    const folder=await verifyCloudFolder(suggestion.folder.id);
    if(!await ask('今後の保存先を「'+folder.name+'」に変更しますか？','変更する'))return;
    await setFolder(folder);cloudStatus('保存先を設定しました ♡');
  });
  async function verifyCloudFolder(id){
    const f=await(await cloudFetch(cloudBase+'/'+encodeURIComponent(id)+'?fields=id,name,mimeType,trashed,capabilities(canAddChildren)')).json();
    if(f.id!==id||f.mimeType!=='application/vnd.google-apps.folder'||f.trashed||f.capabilities?.canAddChildren!==true)throw Error('このフォルダには保存できません');
    return {id:f.id,name:String(f.name||'Google Driveフォルダ')};
  }
  function loadPicker(){
    if(window.google?.picker)return Promise.resolve();
    if(!pickerLoadPromise)pickerLoadPromise=new Promise((resolve,reject)=>{
      const load=()=>window.gapi.load('picker',{callback:resolve,onerror:()=>reject(Error('フォルダ選択を読み込めません')),timeout:15000,ontimeout:()=>reject(Error('フォルダ選択がタイムアウトしました'))});
      if(window.gapi?.load){load();return}
      const script=document.createElement('script');script.src='https://apis.google.com/js/api.js';script.async=true;script.onload=load;script.onerror=()=>{script.remove();reject(Error('Google Pickerを読み込めません'))};document.head.append(script);
    }).catch(e=>{pickerLoadPromise=null;throw e});
    return pickerLoadPromise;
  }
  backupActions.cloudFolder=(_,btn)=>cloudRun(btn,async()=>{
    const existing=await readCloudFolder();
    const choice=await new Promise(resolve=>{
      openM('<h2>バックアップの保存先</h2><p>Google Driveのフォルダを選択できます。</p><label for="cloudFolderInput">フォルダURL（既に許可済みの場合）</label><input id="cloudFolderInput" value="'+esc(existing?'https://drive.google.com/drive/folders/'+existing.id:'')+'" placeholder="https://drive.google.com/drive/folders/…"><button class="wide pri" id="cloudFolderUse">URLのフォルダを使用</button><button class="wide ghost" id="cloudFolderPick">Google Driveから選択</button><button class="wide ghost" id="cloudFolderRoot">マイドライブ直下に戻す</button><button class="wide ghost" id="cloudFolderCancel">やめる</button>');
      const done=v=>{closeM();resolve(v)};
      $('cloudFolderUse').onclick=()=>done({url:$('cloudFolderInput').value.trim()});
      $('cloudFolderPick').onclick=()=>done({picker:true});
      $('cloudFolderRoot').onclick=()=>done({root:true});
      $('cloudFolderCancel').onclick=()=>done(null);
    });
    if(!choice)return;
    if(choice.root){if(!await ask('今後のバックアップをマイドライブ直下に保存しますか？','変更する'))return;await setFolder(null);return}
    let id;
    if(choice.picker){
      let key=await get(pickerKeySetting);
      if(!key){
        key=await new Promise(resolve=>{
          openM('<h2>Google Pickerの初期設定</h2><p>Google Cloudの同じプロジェクトでPicker APIを有効にし、ウェブサイト制限付きのAPIキーを入力してください。Geminiのキーとは別です。</p><input id="cloudPickerKey" type="password" autocomplete="off" placeholder="Picker APIキー"><button class="pri wide" id="cloudPickerOK">続ける</button><button class="ghost wide" id="cloudPickerCancel">やめる</button>');
          $('cloudPickerOK').onclick=()=>{const v=$('cloudPickerKey').value.trim();closeM();resolve(v)};
          $('cloudPickerCancel').onclick=()=>{closeM();resolve('')};
        });
      }
      if(!key)return;
      await loadPicker();cloudReady();
      const p=google.picker;
      id=await new Promise((resolve,reject)=>{
        const view=new p.DocsView(p.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder');
        const picker=new p.PickerBuilder().addView(view).setAppId(cloudClientId.split('-')[0]).setOAuthToken(cloudToken).setDeveloperKey(key).setOrigin(location.origin).setCallback(data=>{
          if(data.action===p.Action.PICKED)resolve(data.docs?.[0]?.id);
          else if(data.action===p.Action.CANCEL)resolve(null);
          else if(data.action==='error')reject(Error('Google Pickerの設定を確認してください'));
        }).build();picker.setVisible(true);
      });
      if(!id)return;
      const folder=await verifyCloudFolder(id);await put(pickerKeySetting,key);await setFolder(folder);cloudStatus('保存先を設定しました ♡');return;
    }else{
      try{const u=new URL(choice.url);if(u.origin!=='https://drive.google.com')throw Error();id=u.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]+)\/?$/)?.[1]}catch{}
      if(!id)throw Error('Google DriveのフォルダURLを確認してください');
      let folder;try{folder=await verifyCloudFolder(id)}catch{throw Error('フォルダにアクセスできません。Google Driveから選択して許可してください')}
      await setFolder(folder);cloudStatus('保存先を設定しました ♡');
    }
  });

  async function cloudRun(btn,fn){if(cloudBusy||backupBusy||cloudPending)return;cloudBusy=true;cloudPaint();if(btn)btn.disabled=true;try{cloudReady();await fn()}catch(e){cloudStatus(e.message||'操作に失敗しました')}finally{cloudBusy=false;if(btn)btn.disabled=false;cloudPaint()}}
  backupActions.cloudDisconnect=()=>{if(cloudBusy||cloudPending)return;if(localRead(emailKey)!=='off')rememberHint(null);clearSuggestion();const token=cloudToken;cloudToken='';cloudUntil=0;cloudEver=false;clearTimeout(cloudTimer);clearCloudHistory();cloudPaint();if(token&&window.google?.accounts?.oauth2)google.accounts.oauth2.revoke(token,()=>{});cloudStatus('未接続')};
  backupActions.cloudSave=(_,btn)=>cloudRun(btn,async()=>{
    const folder=await readCloudFolder();if(folder)await verifyCloudFolder(folder.id);
    if(!folder&&!localRead(mirrorKey)&&!suggestion)await findPreviousFolder(folderGeneration);
    if(!folder&&suggestion?.token===cloudToken)throw Error('履歴の候補を確認するか、保存先を変更してください');
    cloudStatus('ZIPを準備中…');
    const blob=await zipExport(zipProgress('画像を保存中','cloudStatus'));
    const name=backupName().replace('.json','.zip'),mime=blob.type;
    const meta={name,mimeType:mime,appProperties:{felixBackup:'1'},...(folder?{parents:[folder.id]}:{})};
    const session=await cloudFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,parents',{
      method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':mime,'X-Upload-Content-Length':String(blob.size)},body:JSON.stringify(meta)
    });
    const target=session.headers.get('Location');
    if(!target||new URL(target).origin!=='https://www.googleapis.com')throw Error('保存先を確認できません');
    let f=null;
    for(let start=0;start<blob.size;){
      const end=Math.min(start+8*1024*1024,blob.size);
      cloudReady();
      cloudStatus('Google Driveへ保存中… '+Math.floor(100*start/blob.size)+'%');
      const r=await fetch(target,{method:'PUT',redirect:'error',headers:{
        Authorization:'Bearer '+cloudToken,'Content-Type':mime,'Content-Range':'bytes '+start+'-'+(end-1)+'/'+blob.size
      },body:blob.slice(start,end,mime)});
      if(r.status===308){
        const match=/^bytes=0-(\d+)$/.exec(r.headers.get('Range')||'');
        if(!match||Number(match[1])+1!==end)throw Error('転送位置を確認できません');
        start=end;
      }else{
        if(!r.ok||end!==blob.size)throw Error('転送に失敗しました ('+r.status+')');
        f=await r.json();break;
      }
    }
    if(!f)throw Error('保存結果を確認できません');
    if(!f.id||Number(f.size)!==blob.size||(folder&&!f.parents?.includes(folder.id)))throw Error('保存サイズを確認できませんでした。Driveを確認してください');
    const savedAt=new Date().toISOString();await put('cloudBackupLastV1',savedAt).catch(()=>{});const last=$('cloudLast');if(last)last.textContent='前回のクラウド保存：'+new Date(savedAt).toLocaleString('ja-JP');cloudStatus('保存完了 ♡ '+storageFmt(blob.size));toast('Google Driveに保存しました ♡');
  });
  function renderCloudHistory(){
    const list = $('cloudList');
    if(!list)return;
    list.replaceChildren();
    for(const file of cloudFiles.values()){
      const row = document.createElement('div');
      row.className = 'fxp';
      const label = document.createElement('small');
      label.textContent = file.name+' · '+storageFmt(Number(file.size)||0);
      const restore = document.createElement('button');
      restore.className = 'wide ghost';
      restore.textContent = '検査して復元';
      restore.dataset.act = 'cloudRestore';
      restore.dataset.id = file.id;
      row.append(label,restore);
      list.append(row);
    }
    if(cloudHistoryNext){
      const more = document.createElement('button');
      more.className = 'wide ghost';
      more.textContent = '以前のバックアップを見る';
      more.dataset.act = 'cloudHistoryMore';
      list.append(more);
    }
  }
  function appendOlderBackupOptions(){
    const list=$('olderBackupList');
    if(!list)return;
    const older=[...cloudFiles.values()].slice(recentBackupCount);
    for(const file of older.slice(list.childElementCount)){
      const row=document.createElement('label');
      const option=document.createElement('input');
      option.type='radio';
      option.name='olderBackup';
      option.value=file.id;
      const caption=document.createElement('span');
      const name=file.name.match(/^Felix_(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})\.(?:json(?:\.gz)?|zip)$/);
      caption.textContent=(name?name[1].replaceAll('-','/')+' '+name.slice(2).join(':'):file.name)+' · '+storageFmt(Number(file.size)||0);
      row.append(option,caption);
      list.append(row);
    }
    $('olderBackupNext').hidden=!cloudHistoryNext;
  }
  async function loadCloudHistory(pageSize,pageToken=''){
    cloudStatus('履歴を取得中…');
    const query=new URLSearchParams({
      q:"trashed = false and appProperties has { key='felixBackup' and value='1' }",
      fields:'nextPageToken,files(id,name,size,createdTime)',
      orderBy:'createdTime desc',
      pageSize:String(pageSize)
    });
    if(pageToken)query.set('pageToken',pageToken);
    const result=await (await cloudFetch(cloudBase+'?'+query)).json();
    if(!pageToken)cloudFiles.clear();
    for(const file of result.files||[])cloudFiles.set(file.id,file);
    cloudHistoryNext=result.nextPageToken||'';
    if(pageToken){
      appendOlderBackupOptions();
      if($('olderBackupStatus'))cloudStatus(cloudFiles.size-recentBackupCount+' 件を表示');
    }else{
      recentBackupCount=cloudFiles.size;
      renderCloudHistory();
      cloudStatus(recentBackupCount||cloudHistoryNext?'最新 '+recentBackupCount+' 件を表示':'バックアップはありません');
    }
  }
  backupActions.cloudHistory=(_,btn)=>cloudRun(btn,()=>loadCloudHistory(1));
  backupActions.cloudHistoryMore=(_,trigger)=>{
    if(!cloudValid()||cloudBusy||cloudPending)return;
    openM(`<div class="older-backup-picker">
      <h2 id="olderBackupTitle">以前のバックアップ</h2>
      <p id="olderBackupStatus" class="mute" role="status"></p>
      <div id="olderBackupList" role="group" aria-labelledby="olderBackupTitle"></div>
      <button id="olderBackupNext" class="wide ghost" data-act="cloudHistoryNext">さらに古い履歴を表示</button>
      <div class="row">
        <button id="olderBackupClose" class="ghost">閉じる</button>
        <button id="olderBackupRestore" class="pri" disabled>検査して復元</button>
      </div>
    </div>`);
    const list=$('olderBackupList'),restore=$('olderBackupRestore'),close=$('olderBackupClose');
    list.onchange=()=>{restore.disabled=!list.querySelector(':checked')};
    close.onclick=()=>{closeM();trigger.focus({preventScroll:true})};
    $('mbox').querySelector('.older-backup-picker').onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();close.click()}
    };
    restore.onclick=()=>{
      const selected=list.querySelector(':checked');
      if(!selected||cloudBusy||cloudPending)return;
      closeM();
      backupActions.cloudRestore(selected.value,trigger);
    };
    appendOlderBackupOptions();
    close.focus({preventScroll:true});
    cloudStatus(list.childElementCount+' 件を表示');
    if(!list.childElementCount&&cloudHistoryNext)backupActions.cloudHistoryNext(null,$('olderBackupNext'));
  };
  backupActions.cloudHistoryNext=(_,btn)=>{
    if(cloudHistoryNext)return cloudRun(btn,()=>loadCloudHistory(10,cloudHistoryNext));
  };
  function productionNote(t){const n=$('productionNote');if(n)n.textContent=t;else toast(t)}
  let productionBusy=false;
  async function productionImport(file,name){
    if(productionBusy||backupBusy||previewBusy)return;
    productionBusy=true;
    try{
      productionNote('P1のZIPを検査しています…');
      if(!file.size||!(await file.slice(0,2).text()==='PK'))throw Error('P1のZIPを解凍せずに選んでください。');
      const data=await readBackupFile(file);
      if(!data.privateScan&&!data.library44)throw Error('通常のP1で作成した最新の完全ZIPを選んでください。');
      if(!Array.isArray(data.lens)||!data.studio)throw Error('P1の完全バックアップを選んでください。');
      const ok=await restore(data,false,name||'P1のZIP');
      productionNote(ok?'統合しました。購入商品と荷物を確認し、Felixの新しいZIPを保存してください。':'統合していません。');
    }catch(e){productionNote('統合を停止しました。'+e.message)}
    finally{productionBusy=false}
  }
  backupActions.productionZip=f=>productionImport(f,f.name);
  backupActions.productionHistory=(_,btn)=>{
    const list=$('productionList');list.replaceChildren();
    if(!cloudValid())return productionNote('Driveの履歴にはP1と同じGoogle接続設定が必要です。設定なしで進めるには、DriveでP1ZIPをダウンロードし「P1ZIPを選んで比較」を押してください。');
    return cloudRun(btn,async()=>{
      try{
        productionNote('P1のバックアップを検索中…');
        const params=new URLSearchParams({q:"trashed = false and appProperties has { key='felixP1Backup' and value='1' }",fields:'files(id,name,size,createdTime)',orderBy:'createdTime desc',pageSize:'10'});
        const data=await (await cloudFetch(cloudBase+'?'+params)).json();
        if(!list.isConnected)return;
        for(const f of data.files||[]){
          if(!/\.zip$/i.test(f.name)||!Number(f.size))continue;
          const b=document.createElement('button');
          b.type='button';b.className='wide ghost';b.style.cssText='overflow-wrap:anywhere;margin-top:8px;white-space:normal';
          b.textContent=f.name+' ・ '+storageFmt(Number(f.size))+'　比較する';
          b.onclick=()=>cloudRun(b,async()=>{
            try{
              productionNote('P1ZIPを読み込み中…');
              const file=await (await cloudFetch(cloudBase+'/'+encodeURIComponent(f.id)+'?alt=media')).blob();
              if(file.size!==Number(f.size))throw Error('サイズが一致しません。');
              if(list.isConnected)await productionImport(file,f.name)
            }catch(e){productionNote(e.message)}
          });
          list.append(b)
        }
        productionNote(list.childElementCount?'新しい順に最大10件です。ファイル名と日時を確認してください。':'P1ZIPが見つかりません。DriveからダウンロードしたZIPを選んでください。')
      }catch(e){productionNote(e.message)}
    })
  };
  backupActions.cloudRestore=(id,btn)=>cloudRun(btn,async()=>{
    const f=cloudFiles.get(id);if(!f)throw Error('履歴を再取得してください');cloudStatus('ダウンロード・検査中…');const r=await cloudFetch(cloudBase+'/'+encodeURIComponent(id)+'?alt=media');const blob=await r.blob();if(Number(f.size)!==blob.size)throw Error('ファイルサイズが一致しません');const parsed=await readBackupFile(blob);const report=await inspectBackupFile(blob,parsed);if(report.errors.length)throw Error('検査で異常が見つかりました。復元しません');if(report.warnings.length&&!await ask('検査で '+report.warnings.length+' 件の注意事項があります。続けますか？','続ける')){cloudStatus('復元を中止しました');return}if(!await ask('現在のデータは別途バックアップ済みですか？ 復元すると現在の記録が置き換わります。','確認済み')){cloudStatus('復元を中止しました');return}const done=await restore(parsed);cloudStatus(done?'復元しました':'復元は行われませんでした');
  });

  return {actions: backupActions, runBackupInspection, readBackupFile, restore, writeFullBackup,
    cloudRefresh, isBusy: () => backupBusy || cloudBusy};
}
