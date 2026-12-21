 const fakeFiles=[],sessions=new Map(),bodies=new Map();
 let seq=0,fail='',writes=0;
 function make(props){
  const f={id:'file'+(++seq),createdTime:new Date(Date.now()+seq*100).toISOString(),trashed:false,...props};
  fakeFiles.unshift(f);return f
 }
 const fetch=async(input,opt={})=>{
  const u=new URL(input),id=u.pathname.split('/').pop(),method=opt.method||'GET';
  if(u.hostname!=='www.googleapis.com')throw Error('mock origin');
  const f=fakeFiles.find(x=>x.id===id);
  if(method==='POST'){
   const props=JSON.parse(opt.body);
   if(fail===props.appProperties.felixSmart1)throw Error('mock offline');
   if(props.mimeType===folderMime)return Response.json(make(props));
   const session='session'+(++seq);sessions.set(session,props);
   return new Response(null,{headers:{Location:'https://www.googleapis.com/'+session}})
  }
  if(method==='PUT'){
   writes++;const blob=opt.body;const item=make({...sessions.get(id),size:String(blob.size),sha256Checksum:await sha(blob)});
   bodies.set(item.id,blob);return Response.json(item)
  }
  if(method==='PATCH'){Object.assign(f,JSON.parse(opt.body));return Response.json(f)}
  if(id==='files'){
   const q=u.searchParams.get('q'),p=q.match(/'([^']+)' in parents/)?.[1],kind=[...q.matchAll(/value='([^']+)'/g)].at(-1)?.[1];
   return Response.json({files:fakeFiles.filter(x=>!x.trashed&&(q.includes('felixBase1')?x.appProperties?.felixBase1===q.match(/value='([^']+)'/)?.[1]:(!p||x.parents?.includes(p)))&&(kind==='1'?x.appProperties?.felixBackup==='1':smartKind(x)===kind))})
  }
  if(id==='root')return Response.json({id:'driveRoot'});
  if(!f)return new Response('',{status:404});
  return u.searchParams.has('alt')?new Response(bodies.get(id)):Response.json(f)
 };
 cloudToken='local-mock';cloudUntil=Date.now()+600000;
 window.fake={smartRun,readSmart,smartRecord,inlineBackup,readBackupFile,smartKind,fakeFiles,bodies,make,get writes(){return writes},set fail(x){fail=x},set mockTime(v){cloudToken='local-mock';cloudUntil=v}};
