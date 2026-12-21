const LabFile=(()=>{
const table16=Array.from({length:256},(_,i)=>{
 for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);
 return i>>>0
});
function crc16(s){
 let c=-1;
 for(let i=0;i<s.length;i++){
  const x=s.charCodeAt(i);
  c=(c>>>8)^table16[(c^x)&255];
  c=(c>>>8)^table16[(c^(x>>>8))&255]
 }
 return ((c^-1)>>>0).toString(16).padStart(8,"0")
}
const check=(ok,msg='FelixLabの書き出しファイルを選んでください')=>{if(!ok)throw Error(msg)};
async function read(files){
 check(files.length&&files.length<=32&&files.reduce((s,f)=>s+f.size,0)<=100*1024*1024,'一度に100 MBまで選択できます');
 const parts=[],images=Object.create(null),batch=[];
 for(const file of files){
  check(file.size<26000000);
  const data=JSON.parse(await file.text());
  if(data.v===12){batch.push(data);continue}
  const p=data.payload;
  check(p&&/^FELIX-LAB(16|17|19)-BACKUP-1$/.test(p.format)&&/^\d{10,16}-\d{6}$/.test(p.id)&&Array.isArray(p.images));
  check(crc16(JSON.stringify(p))===data.crc32,'ファイルが破損しているため中止しました');
  parts.push(p)
 }
 if(!parts.length)return {batch,images};
 parts.sort((a,b)=>a.part-b.part);
 const f=parts[0],d=f.records;
 check(!batch.length&&parts.length===f.parts&&parts.every((p,i)=>p.id===f.id&&p.at===f.at&&p.photos===f.photos&&p.format===f.format&&p.part===i+1&&p.parts===f.parts&&(!i||!p.records)),'同じ書き出しの分割ファイルをすべて選んでください');
 check(d?.app==='SAMPLE16'&&[d.o,d.s,d.w].every(Array.isArray)&&parts.reduce((n,p)=>n+p.images.length,0)===f.photos);
 const skip=new Set(d.o.filter(o=>o.market||o.shop==='闲鱼').map(o=>o.id));
 for(const o of d.o)if(!skip.has(o.id)){
  check(o.kind==='O'&&Array.isArray(o.lines));
  batch.push({...o,v:12,original:o.lines.reduce((t,l)=>t+l[2]*l[3],0)})
 }
 for(const s of d.s)if(!skip.has(s.id)&&!s.conflict){check(s.kind==='S');batch.push({...s,v:12})}
 const latest=new Set(d.lastWarehouse||d.w.map(w=>w.no));
 const rows=d.w.map(w=>w.statusCarried?{...w,state:3}:w);
 for(const a of [rows.filter(w=>!latest.has(w.no)),rows.filter(w=>latest.has(w.no))])
  for(let i=0;i<a.length;i+=500)batch.push({v:12,kind:'W',items:a.slice(i,i+500)});
 for(const b of d.ems||[])if(!d.paused?.includes(b.codes[0]))batch.push({...b,kind:'I',v:12});
 check(batch.length,'対象の微店・中台データがありません');
 for(const p of parts)for(const pic of p.images){
  if(!pic.urls?.some(FelixImport.safeImg))continue;
  const b=pic.raw;
  check(typeof b==='string'&&b.length<=11184812&&b.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(b),'画像形式を確認してください');
  const h=atob(b.slice(0,32)),type=h.startsWith('\xff\xd8\xff')?'jpeg':h.startsWith('\x89PNG')?'png':h.slice(8,12)==='WEBP'?'webp':h.slice(4,12)==='ftypavif'?'avif':'';
  check(type,'写真形式を確認できません');
  const url='data:image/'+type+';base64,'+b;
  const im=new Image();im.src=url;await im.decode();check(im.naturalWidth*im.naturalHeight<=24000000,'画像が大きすぎます');im.removeAttribute('src');
  for(const u of pic.urls.filter(FelixImport.safeImg)){
   check(!images[u]||images[u]===url,'同じ写真URLが競合しています');images[u]=url
  }
 }
 return {batch,images,at:f.at}
}
async function direct(text){
 check(typeof text==='string'&&text.startsWith('FelixDirect1:')&&text.length<=14000000,'FelixDirect の実行結果がありません');
 const {packet:p,pictures,at}=JSON.parse(text.slice(13));
 check(Number.isSafeInteger(at)&&Math.abs(Date.now()-at)<300000,'期限切れです。ショートカットを再実行してください');
 check(p?.v===12&&['O','S','W','I'].includes(p.kind)&&!p.market&&Array.isArray(pictures)&&pictures.length<=100,'微店・中台のみ対応しています');
 const urls=p.kind==='O'?p.lines.map(x=>x[4]):p.kind==='S'?p.pictures||[]:[];
 const images=Object.create(null);
 for(const [url,b] of pictures){
  check(urls.includes(url)&&FelixImport.safeImg(url)&&!images[url]&&typeof b==='string'&&b.length<=11184812,'写真と明細が一致しません');
  try{
   const h=atob(b.slice(0,32)),type=h.startsWith('\xff\xd8\xff')?'jpeg':h.startsWith('\x89PNG')?'png':h.slice(8,12)==='WEBP'?'webp':h.slice(4,12)==='ftypavif'?'avif':'';
   if(!type||!/^[A-Za-z0-9+/]+={0,2}$/.test(b))continue;
   const im=new Image();im.src='data:image/'+type+';base64,'+b;await im.decode();
   if(im.naturalWidth>=40&&im.naturalHeight>=40&&im.naturalWidth*im.naturalHeight<=24000000)images[url]=im.src;
   im.removeAttribute('src')
  }catch{}
 }
 return {packet:p,images,at}
}
return {read,direct}
})();
