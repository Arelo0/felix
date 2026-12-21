const scanSites=(()=>{
 const defaults={wd:'https://weidian.com/',zt:'https://www.ztjbexp.com/Home/index'};
 const key='felix-preview-links-v1';
 function valid(k,s){
  try{
   const u=new URL(s);
   const domain=k==='wd'?'weidian.com':k==='zt'?'ztjbexp.com':null;
   if(!domain||u.protocol!=='https:'||u.username||u.password||u.port||!(u.hostname===domain||u.hostname.endsWith('.'+domain))||u.href.length>1200||/token|password|session|ticket|oauth|authorization|[?&](code|sign|key)=/i.test(decodeURIComponent(u.href)))return null;
   return u.href
  }catch{return null}
 }
 function link(k){
  if(!Object.hasOwn(defaults,k))return null;
  try{return valid(k,JSON.parse(localStorage.getItem(key)||'{}')[k])||defaults[k]}catch{return defaults[k]}
 }
 function save(o){
  const next={};
  for(const k of ['wd','zt']){
   const url=o[k].trim();
   if(url&&!valid(k,url))throw Error((k==='wd'?'微店':'中台')+' の一覧ページの https リンクを確認してください');
   if(url)next[k]=valid(k,url)
  }
  localStorage.setItem(key,JSON.stringify(next))
 }
 return {link,save}
})();

const parcelShop=v=>String(v||'').normalize('NFKC').trim();
function parcelShops(k,rows){
 const linked=new Map();for(const i of k.items||[])if(i.lensId)linked.set(i.lensId,rows.find(r=>r.id===i.lensId)?.shop);
 return new Set([k.shop,...(k.items||[]).map(i=>linked.get(i.lensId)||i.shop)].map(parcelShop).filter(Boolean))
}
function parcelFits(k,r,rows){
 const stores=parcelShops(k,rows);
 return stores.size===1&&stores.has(parcelShop(r.shop))
}
