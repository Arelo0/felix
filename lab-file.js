const LabFile=(()=>{
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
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
return {direct}
})();
