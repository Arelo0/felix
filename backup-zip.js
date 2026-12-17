// Felix ZIP v1: canonical ZIP32, STORE. Blob slices keep media out of the JSON string.
const FelixZip=(()=>{
 const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
 const table=Uint32Array.from({length:256},(_,n)=>{
   for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;
   return n;
 });
 function crc(bytes){
   let n=-1;
   for(let i=0;i<bytes.length;i++)n=table[(n^bytes[i])&255]^(n>>>8);
   return (~n)>>>0;
 }
 async function hash(bytes){
   return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 }
 function check(ok){if(!ok)throw Error('ZIPの形式・容量・整合性を確認してください')}
 function record(size){
   const b=new Uint8Array(size),d=new DataView(b.buffer);
   return {b,w:(i,x)=>d.setUint16(i,x,true),l:(i,x)=>d.setUint32(i,x,true)};
 }
 function headers(name,size,sum,pos){
   const text=enc.encode(name),a=record(30+text.length),c=record(46+text.length);
   a.l(0,0x04034b50);a.w(4,20);a.w(12,33);a.l(14,sum);a.l(18,size);a.l(22,size);
   a.w(26,text.length);a.b.set(text,30);
   c.l(0,0x02014b50);c.w(4,20);c.b.set(a.b.subarray(4,30),6);c.l(42,pos);c.b.set(text,46);
   return [a.b,c.b];
 }
 function end(count,size,pos){
   const e=record(22);
   check(count<65535&&pos+size+22<4294967295);
   e.l(0,0x06054b50);e.w(8,count);e.w(10,count);e.l(12,size);e.l(16,pos);
   return e.b;
 }
 const nameOf=h=>'media/'+h;
 async function pack(data,resolve,progress){
   const parts=[],central=[],files=[],known=new Map(),refs=new Map();
   let pos=0,dirSize=0;
   function append(name,blob,bytes){
     const [local,entry]=headers(name,blob.size,crc(bytes),pos);
     parts.push(local,blob);central.push(entry);
     dirSize+=entry.length;pos+=local.length+blob.size;
     check(pos+dirSize<4294967273);
   }
   const json=JSON.stringify(data,(_,v)=>{
     if(typeof v==='string'&&/^(data:,felix-shared-|data:image\/)/.test(v)){
       if(!refs.has(v))refs.set(v,refs.size);
       return {felixImage:refs.get(v)};
     }
     return v;
   });
   const indices=[];
   for(const key of refs.keys()){
     const blob=await resolve(key);
     check(blob.size>0&&blob.size<=128*1024*1024&&/^image\/[a-z0-9.+-]+$/i.test(blob.type));
     const bytes=new Uint8Array(await blob.arrayBuffer()),h=await hash(bytes);
     if(!known.has(h)){
       append(nameOf(h),blob,bytes);known.set(h,files.length);files.push({h,type:blob.type});
     }
     indices.push(known.get(h));progress(indices.length,refs.size);
   }
   const meta=enc.encode(JSON.stringify({zip:1,files,indices,data:JSON.parse(json)}));
   check(meta.length<=64*1024*1024);
   append('felix.json',new Blob([meta]),meta);
   return new Blob([...parts,...central,end(central.length,dirSize,pos)],{type:'application/zip'});
 }
 async function unpack(file,progress){
   check(file.size>=22&&file.size<4294967295);
   const read=async(i,n)=>new Uint8Array(await file.slice(i,i+n).arrayBuffer());
   const eq=(a,b)=>check(a.length===b.length&&a.every((x,i)=>x===b[i]));
   const footer=await read(file.size-22,22),view=new DataView(footer.buffer);
   const count=view.getUint16(10,true),len=view.getUint32(12,true),offset=view.getUint32(16,true);
   check(count>0&&len<=8*1024*1024&&offset+len+22===file.size);
   eq(footer,end(count,len,offset));
   const dir=await read(offset,len),dv=new DataView(dir.buffer);
   let p=0,pos=0,meta;const blobs=new Map();
   for(let i=0;i<count;i++){
     const size=dv.getUint32(p+20,true),n=dv.getUint16(p+28,true);
     const name=dec.decode(dir.subarray(p+46,p+46+n)),last=i===count-1;
     check(last?name==='felix.json'&&size<=64*1024*1024:/^media\/[a-f0-9]{64}$/.test(name)&&size<=128*1024*1024);
     const start=pos+30+n;check(start+size<=offset);
     const blob=file.slice(start,start+size),bytes=new Uint8Array(await blob.arrayBuffer());
     const [local,entry]=headers(name,size,crc(bytes),pos);
     eq(dir.subarray(p,p+entry.length),entry);eq(await read(pos,local.length),local);
     if(last)meta=JSON.parse(dec.decode(bytes));
     else{
       const h=await hash(bytes);check(name===nameOf(h)&&!blobs.has(h));
       blobs.set(h,new Blob([bytes]));progress(i+1,count-1);
     }
     pos=start+size;p+=entry.length;
   }
   check(p===len&&pos===offset&&meta.zip===1&&meta.data.felix===3&&Array.isArray(meta.files)&&meta.files.length===blobs.size);
   const seen=new Set();
   const media=meta.files.map(({h,type})=>{
     check(blobs.has(h)&&!seen.has(h)&&/^image\/[a-z0-9.+-]+$/i.test(type));seen.add(h);
     const b=blobs.get(h);return {h,blob:b.slice(0,b.size,type)};
   });
   const images=meta.indices.map(i=>{check(Number.isInteger(i)&&media[i]);return media[i]});
   return {data:meta.data,images};
 }
 return {pack,unpack};
})();
