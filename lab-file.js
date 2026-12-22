const LabFile=(()=>{
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
function photoKey(url){
 // This key affects queue order only. Never look up or assign a picture by it.
 let h=2166136261;
 for(let i=0;i<url.length;i++)h=Math.imul(h^url.charCodeAt(i),16777619);
 return (h>>>0).toString(36);
}
const explanations={
 noUrl:'微店から写真のURLを取得できませんでした',
 blocked:'対応していない画像URLです',
 limitSize:'今回の画像転送の合計容量を超えました',
 singleSize:'写真1枚の転送上限を超えました',
 timeout:'写真の取得がタイムアウトしました',
 limitTime:'一括取得の制限時間内に開始できませんでした',
 redirect:'画像の転送先が変わったため取得を中止しました',
 network:'画像の通信に失敗しました',
 empty:'画像データが空でした',
 format:'画像の形式に対応していません',
 decode:'Felixで画像を読み込めませんでした',
 small:'短辺が40px未満の画像です',
 large:'画像が2,400万画素を超えています',
 missing:'画像データが届きませんでした（原因不明）',
 unknown:'以前の読み取りでは原因の記録がありません'
};
function explain(code){
 if(typeof code==='string'&&/^http[45]\d{2}$/.test(code))return '画像の取得先がエラーを返しました（HTTP '+code.slice(4)+'）';
 return typeof code==='string'&&Object.hasOwn(explanations,code)?explanations[code]:explanations.unknown;
}
async function direct(text){
 check(typeof text==='string'&&text.startsWith('FelixDirect1:')&&text.length<=14000000,'FelixDirect の実行結果がありません');
 const {packet:p,pictures,at,photoReport}=JSON.parse(text.slice(13));
 check(Number.isSafeInteger(at)&&Math.abs(Date.now()-at)<300000,'期限切れです。ショートカットを再実行してください');
 check(p?.v===12&&['O','S','W','I'].includes(p.kind)&&!p.market&&Array.isArray(pictures)&&pictures.length<=100,'微店・中台のみ対応しています');
 const urls=p.kind==='O'?p.lines.map(x=>x[4]):p.kind==='S'?p.pictures||[]:[];
 const images=Object.create(null),issues=new Map();
 const detailed=photoReport?.v===1&&Array.isArray(photoReport.rows)&&photoReport.rows.length===urls.length;
 urls.forEach((u,i)=>{
  const code=detailed?photoReport.rows[i]:null;
  const known=typeof code==='string'&&(Object.hasOwn(explanations,code)||/^http[45]\d{2}$/.test(code));
  issues.set(u,!u?'noUrl':!FelixImport.safeImg(u)?'blocked':known?code:'missing');
 });
 for(const [url,b] of pictures){
  check(urls.includes(url)&&FelixImport.safeImg(url)&&!images[url]&&typeof b==='string'&&b.length<=11184812,'写真と明細が一致しません');
  try{
   const h=atob(b.slice(0,32)),type=h.startsWith('\xff\xd8\xff')?'jpeg':h.startsWith('\x89PNG')?'png':h.slice(8,12)==='WEBP'?'webp':h.slice(4,12)==='ftypavif'?'avif':'';
   if(!type||!/^[A-Za-z0-9+/]+={0,2}$/.test(b)){issues.set(url,'format');continue}
   const im=new Image();im.src='data:image/'+type+';base64,'+b;await im.decode();
   if(im.naturalWidth<40||im.naturalHeight<40)issues.set(url,'small');
   else if(im.naturalWidth*im.naturalHeight>24000000)issues.set(url,'large');
   else {images[url]=im.src;issues.delete(url)}
   im.removeAttribute('src')
  }catch{issues.set(url,'decode')}
 }
 return {packet:p,images,at,report:{issues,detailed,remembered:detailed&&photoReport.remembered===true}}
}
return {direct,photoKey,explain}
})();
