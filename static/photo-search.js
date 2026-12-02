// Image retrieval uses local ORB descriptors and geometric verification,
// following opencv/samples/python/find_obj.py (OpenCV). All coordinates use the resized image.
const PhotoSearch = (() => {
 const stores=['records','features','originals'];
 let opened;
 function database(){
  if(!opened)opened=new Promise((resolve,reject)=>{
   const req=indexedDB.open('concrete-crack-inspections',1);
   req.onupgradeneeded=()=>stores.forEach(name=>req.result.createObjectStore(name));
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(req.error);
  }).catch(error=>{opened=null;throw error;});
  return opened;
 }
 async function get(store,id){
  const db=await database();
  return new Promise((resolve,reject)=>{
   const table=db.transaction(store).objectStore(store);
   const req=id===undefined?table.getAll():table.get(id);
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
 }
 async function write(id,values){
  const db=await database();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,'readwrite');
   for(const name of stores){
    const table=tx.objectStore(name);
    if(values)table.put(values[name],id);else table.delete(id);
   }
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
 }
 function withMats(run){
  const pool=[];
  try{return run(value=>{pool.push(value);return value;});}
  finally{for(const value of pool.reverse())value.delete();}
 }
 function signature(bytes){
  const bins=new Uint16Array(4*256);
  for(let i=0;i<bytes.length;i+=32){
   for(let j=0;j<4;j++){
    let bin=0;for(let bit=0;bit<8;bit++)bin|=((bytes[i+j*8+bit]>>bit)&1)<<bit;
    bins[j*256+bin]++;
   }
  }
  return bins;
 }
 async function describe(file){
  if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>10485760)throw Error('10MB 이하의 JPG, PNG, WEBP 사진을 선택하세요.');
  if(!window.cv?.Mat)throw Error('분석 엔진을 불러오는 중입니다. 잠시 후 다시 시도하세요.');
  const [image,digest]=await Promise.all([decodePhoto(file),file.arrayBuffer().then(b=>crypto.subtle.digest('SHA-256',b))]);
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,800/Math.max(image.naturalWidth,image.naturalHeight));
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return withMats(own=>{
   const src=own(cv.imread(canvas)),gray=own(new cv.Mat());
   cv.cvtColor(src,gray,cv.COLOR_RGBA2GRAY);
   const enhanced=own(new cv.Mat());cv.equalizeHist(gray,enhanced);
   const orb=own(new cv.ORB());orb.setMaxFeatures(750);orb.setFastThreshold(9);
   const keys=own(new cv.KeyPointVector()),desc=own(new cv.Mat()),mask=own(new cv.Mat());
   orb.detectAndCompute(enhanced,mask,keys,desc);
   const xy=new Float32Array(keys.size()*2);
   for(let i=0;i<keys.size();i++){const pt=keys.get(i).pt;xy[i*2]=pt.x;xy[i*2+1]=pt.y;}
   const bytes=Uint8Array.from(desc.data);
   return {xy,bytes,bins:signature(bytes),digest:Array.from(new Uint8Array(digest)).join('.'),width:canvas.width,height:canvas.height};
  });
 }
 function affinity(a,b){
  if(a.digest===b.digest)return 2;
  let dot=0,aa=0,bb=0;
  for(let i=0;i<a.bins.length;i++){dot+=a.bins[i]*b.bins[i];aa+=a.bins[i]**2;bb+=b.bins[i]**2;}
  return dot/(Math.sqrt(aa*bb)||1);
 }
 function verify(a,b){
  if(a.digest===b.digest)return 10000;
  if(Math.min(a.xy.length,b.xy.length)<16)return 0;
  return withMats(own=>{
   const mat=f=>own(cv.matFromArray(f.xy.length/2,32,cv.CV_8U,f.bytes));
   const da=mat(a),db=mat(b),bf=own(new cv.BFMatcher(cv.NORM_HAMMING,false)),pairs=own(new cv.DMatchVectorVector());
   bf.knnMatch(da,db,pairs,2);
   const unique=new Map();
   for(let i=0;i<pairs.size();i++){
    const v=pairs.get(i);
    if(v.size()===2){
     const m=v.get(0),n=v.get(1);
     if(m.distance<.78*n.distance&&m.distance<72&&(!unique.has(m.trainIdx)||m.distance<unique.get(m.trainIdx).distance))unique.set(m.trainIdx,m);
    }
    v.delete();
   }
   const src=[],dst=[];
   for(const m of unique.values()){
    src.push(a.xy[m.queryIdx*2],a.xy[m.queryIdx*2+1]);dst.push(b.xy[m.trainIdx*2],b.xy[m.trainIdx*2+1]);
   }
   return geometry(a,b,src,dst,8,.35,.004,own);
  });
 }
 function geometry(a,b,src,dst,minimum,ratio,area,own){
  const count=src.length/2;
  if(count<minimum)return 0;
  const coords=values=>own(cv.matFromArray(values.length/2,1,cv.CV_32FC2,values));
  const mask=own(new cv.Mat());
  const H=own(cv.findHomography(coords(src),coords(dst),cv.RANSAC,4,mask));
  if(H.empty())return 0;
  const hits=mask.data.reduce((sum,v)=>sum+(v?1:0),0);
  if(hits<minimum||hits/count<ratio)return 0;
  function spread(points,image){
   const pts=points.filter((_,i)=>mask.data[i>>1]);
   const hull=own(new cv.Mat());
   cv.convexHull(coords(pts),hull);
   return cv.contourArea(hull)/(image.width*image.height);
  }
  return Math.min(spread(src,a),spread(dst,b))>=area?hits:0;
 }
 function modelMatches(a,b) {
  const rows=a.xy.length/2, cols=b.xy.length/2;
  if(Math.min(rows,cols)<12)return 0;
  const left=new Int32Array(rows).fill(-1), right=new Int32Array(cols).fill(-1);
  const rightScore=new Float32Array(cols).fill(-Infinity);
  for(let i=0;i<rows;i++){
   let top=-Infinity,second=-Infinity,index=-1;
   for(let j=0;j<cols;j++){
    let score=0;
    for(let k=0;k<64;k++)score+=a.descriptors[i*64+k]*b.descriptors[j*64+k];
    if(score>rightScore[j]){
     rightScore[j]=score;
     right[j]=i;
    }
    if(score>top){second=top;top=score;index=j;}
    else if(score>second)second=score;
   }
   if(top>=.72&&top-second>=.035)left[i]=index;
  }
  const src=[],dst=[];
  for(let i=0;i<rows;i++){
   const j=left[i];
   if(j<0||right[j]!==i)continue;
   src.push(a.xy[i*2],a.xy[i*2+1]);dst.push(b.xy[j*2],b.xy[j*2+1]);
  }
  return withMats(own=>geometry(a,b,src,dst,12,.45,.006,own));
 }
 const modelCache=new Map();
 function learned(cacheKey,file) {
  if(modelCache.has(cacheKey))return modelCache.get(cacheKey);
  const pending=decodePhoto(file).then(image=>CrackPhotoModel.describe(image));
  modelCache.set(cacheKey,pending);
  if(modelCache.size>20)modelCache.delete(modelCache.keys().next().value);
  pending.catch(()=>modelCache.delete(cacheKey));
  return pending;
 }
 async function save(record,files){
  const ref=await describe(files.reference);
  const cur=files.current===files.reference?ref:await describe(files.current);
  await write(record.id,{records:{...record,visual:[ref,cur].map(({bins,digest})=>({bins,digest}))},
   features:[ref,cur],originals:{reference:files.reference,current:files.current}});
 }
 async function rank(file,records,current){
  const query=await describe(file);
  const shortlist=records.filter(r=>r.visual).map(r=>({id:r.id,score:Math.max(...r.visual.map(v=>affinity(query,v)))})).sort((a,b)=>b.score-a.score);
  const hits=new Map();
  let queryFeatures;
  for(const item of shortlist.filter((v,i)=>i<32||v.score===2)){
   if(!current())break;
   if(item.score===2){hits.set(item.id,10000);continue;}
   const pair=await get('features',item.id);
   if(!pair||!current())continue;
   const orbMatches=pair.map(f=>verify(query,f));
   if(Math.max(...orbMatches)<10)continue;
   const originals=await get('originals',item.id);
   if(!originals||!current())continue;
   if(!queryFeatures)queryFeatures=await CrackPhotoModel.describe(await decodePhoto(file));
   const candidates=originals.current?[originals.reference,originals.current]:[null,originals];
   let best=0;
   for(const [index,photo] of candidates.entries()){
    if(!photo||!current())continue;
    const previous=await learned(item.id+':'+index,photo);
    if(current())best=Math.max(best,modelMatches(queryFeatures,previous));
   }
   if(best&&current())hits.set(item.id,best);
  }
  return hits;
 }
 function lastPhoto(id){return get('originals',id).then(value=>value?.current||value);}
 return {get,save,rank,lastPhoto,remove:id=>write(id,null)};
})();
