function initializeInspectionHistory(getResult, download, getFiles, usePair) {
 const storageKey = 'concrete-crack-lab.inspections.v1';
 const form = document.getElementById('inspectionForm');
 const entryId = document.getElementById('inspectionCrackId');
 const action = document.getElementById('inspectionNextAction');
 const saveStatus = document.getElementById('inspectionSaveStatus');
 const search = document.getElementById('inspectionSearch');
 const list = document.getElementById('inspectionList');
 const detail = document.getElementById('inspectionDetail');
 const status = document.getElementById('historyStatus');
 const number = new Intl.NumberFormat(undefined, {maximumFractionDigits: 2});
 let selectedId = '';
 const photoStatus=document.getElementById('photoSearchStatus');
 const photoInput=document.getElementById('historyPhoto');
 let queryFile=null, hits=null, queryVersion=0, renderVersion=0;
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('crack-inspections'):null;
 channel?.addEventListener('message',()=>queryFile?searchPhoto(queryFile):render());
 function clearPhoto(){
  queryVersion++;queryFile=null;hits=null;photoInput.value='';photoStatus.textContent='';
  document.getElementById('queryTools').hidden=true;
 }
 async function allRecords(){
  const old=read();
  const saved=await PhotoSearch.get('records');
  const indexed=new Set(saved.map(r=>r.id));
  return [...old.filter(r=>!indexed.has(r.id)),...saved];
 }
 async function searchPhoto(file){
  const version=++queryVersion;
  queryFile=file||null;
  if(!queryFile){clearPhoto();render();return;}
  selectedId='';hits=new Map();search.value='';render();
  document.getElementById('queryTools').hidden=false;
  const name=file.name;
  photoStatus.textContent=`${name} · 저장된 사진을 대조하는 중…`;
  try{
   const records=await allRecords();
   const n=records.filter(r=>r.visual).length;
   const found=n?await PhotoSearch.rank(queryFile,records,()=>version===queryVersion):new Map();
   if(version!==queryVersion)return;
   hits=found;
   const message=n?(hits.size?`같은 부위 후보 ${hits.size}건`:'일치하는 기록이 없습니다. (0건)'):'사진으로 검색할 수 있는 기록이 없습니다. 분석 결과를 먼저 저장하세요.';
   photoStatus.textContent=`${name} · ${message}`;
   if(n<records.length)photoStatus.textContent+=' 예전 기록은 ID나 위치로 찾아 마지막 촬영 사진을 연결하세요.';
  }catch(error){
   if(version!==queryVersion)return;
   photoStatus.textContent=`${name} · ${error.message||'사진을 검색할 수 없습니다.'}`;
  }
  render();
 }
 photoInput.onchange=()=>searchPhoto(photoInput.files[0]);
 document.getElementById('searchCurrent').onclick=()=>{
  const file=getFiles().current;
  if(!file){photoStatus.textContent='먼저 현재 사진을 입력하거나 검색할 사진을 선택하세요.';return;}
  photoInput.value='';
  searchPhoto(file);
 };
 document.getElementById('clearQuery').onclick=()=>{clearPhoto();render();};
 const statusLabels = {
  withheld: '판단 보류',
  review: '변화 후보 확인 필요',
  none_detected: '허용 범위 밖 변화 후보 없음'
 };

 function read() {
  const records = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (!Array.isArray(records) || records.some(record => !record || typeof record.id !== 'string' ||
   typeof record.crack_id !== 'string' || typeof record.next_action !== 'string' ||
   typeof record.saved_at !== 'string' || !record.analysis?.comparison?.assessment ||
   !record.analysis.metadata || !record.analysis.metrics || !record.analysis.registration)) {
   throw Error('점검 기록 형식을 읽을 수 없습니다.');
  }
  return records;
 }

 function write(records) {
  localStorage.setItem(storageKey, JSON.stringify(records));
 }

 function element(tag, content) {
  const node = document.createElement(tag);
  node.textContent = content;
  return node;
 }

 function measurement(value, unit) {
  return Number.isFinite(value) ? `${number.format(value)} ${unit}` : '—';
 }

 function showDetail(entry) {
  const {metadata, comparison, metrics, registration} = entry.analysis;
  const verification = registration.verification;
  const verificationLabels = {passed:'통과', failed:'미통과', not_set:'미지정'};
  const views = [
   ['위치', metadata.location || '미입력'],
   ['촬영 날짜', `${metadata.reference_date || '미입력'} → ${metadata.current_date || '미입력'}`],
   ['사진 파일', `${metadata.reference_file || '—'} → ${metadata.current_file || '—'}`],
   ['판정', statusLabels[comparison.assessment.status] || '—'],
   ['정렬 확인', `${verificationLabels[verification?.status] || '미지정'} · 최대 오차 ${measurement(verification?.max_error_px, 'px')}`],
   ['후보 면적', `${measurement(metrics.reference_area_px2,'px²')} → ${measurement(metrics.current_area_px2,'px²')}`],
   ['중심선 검출 길이', `${measurement(metrics.reference_length_px,'px')} → ${measurement(metrics.current_length_px,'px')}`],
   ['신규 / 미검출 후보 길이', `${measurement(metrics.new_candidate_length_px,'px')} / ${measurement(metrics.missing_candidate_length_px,'px')}`],
   ['다음 조치', entry.next_action || '미입력'],
   ['기록 저장 시각', new Date(entry.saved_at).toLocaleString('ko-KR')]
  ];
  const fields = document.createElement('dl');
  for (const [label, value] of views) fields.append(element('dt', label), element('dd', value));
  const buttons = document.createElement('div');
  buttons.className = 'manual-buttons';
  const save = element('button', '기록 JSON 저장');
  save.type = 'button';
  save.onclick = () => {
   const {analysis, visual, ...inspection} = entry;
   const data = JSON.stringify({...analysis, inspection}, null, 2);
   download(new Blob([data], {type: 'application/json'}), 'crack-inspection.json');
  };
  const remove = element('button', '기록 삭제');
  remove.type = 'button';
  remove.onclick = async () => {
   if (!window.confirm('선택한 점검 기록을 삭제할까요?')) return;
   try {
    const old=read();
    if(old.some(r=>r.id===entry.id))write(old.filter(r=>r.id!==entry.id));
    if(entry.visual)await PhotoSearch.remove(entry.id);
    channel?.postMessage('changed');
    selectedId = '';
    render();
   } catch {
    status.textContent = '점검 기록을 삭제할 수 없습니다.';
   }
  };
  if(queryFile&&entry.visual){
   const compare=element('button','이 기록과 새 사진 비교');
   compare.onclick=async()=>{
    const file=queryFile;
    try{
     const previous=await PhotoSearch.lastPhoto(entry.id);
     if(queryFile!==file||!hits?.has(entry.id))return;
     if(!previous)throw Error('이 기록의 마지막 사진을 찾을 수 없습니다.');
     await usePair(previous,file,entry);
    }catch(error){photoStatus.textContent=error.message;}
   };
   buttons.append(compare);
  }
  if(!entry.visual){
   const label=element('label','기존 기록에 마지막 촬영 사진 연결');
   const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';
   input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    input.disabled=true;
    try{
     await PhotoSearch.save(entry,{reference:file,current:file});
     channel?.postMessage('changed');
     photoStatus.textContent='기록에 사진을 연결했습니다.';
     render();
    }catch(error){photoStatus.textContent=error.message||'사진을 연결할 수 없습니다.';input.disabled=false;}
   };
   label.append(input);buttons.append(label);
  }
  buttons.append(save, remove);
  detail.replaceChildren(element('h3', entry.crack_id), fields, buttons);
  detail.hidden = false;
  if(queryFile&&entry.visual){
   const compared=document.createElement('div');compared.className='search-previews';detail.prepend(compared);
   const query=queryFile;
   PhotoSearch.lastPhoto(entry.id).then(photo=>{
    if(!compared.isConnected||!photo)return;
    for(const [file,label] of [[photo,'기록의 마지막 사진'],[query,'검색 사진']]){
     const figure=document.createElement('figure'),img=document.createElement('img');
     const url=URL.createObjectURL(file);
     img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.alt=label;img.src=url;
     figure.append(img,element('figcaption',label));compared.append(figure);
    }
   }).catch(()=>{});
  }
 }

 async function render(focusSelected = false) {
  const version=++renderVersion;
  list.replaceChildren();
  detail.hidden = true;
  detail.replaceChildren();
  let records;
  try {
   records = await allRecords();
   if(version!==renderVersion)return;
  } catch {
   status.textContent = '브라우저의 점검 기록을 불러올 수 없습니다.';
   return;
  }
  const query = search.value.trim().toLocaleLowerCase();
  const date = r => r.analysis.metadata.current_date || r.saved_at.slice(0,10);
  const matching = records.filter(record=>!hits||hits.has(record.id)).filter(record => [record.crack_id, record.analysis.metadata.location]
   .some(value => String(value || '').toLocaleLowerCase().includes(query)))
   .sort((a,b) => (hits?(hits.get(b.id)-hits.get(a.id)):0) || date(b).localeCompare(date(a)) || b.saved_at.localeCompare(a.saved_at));

  status.textContent = matching.length ? `${hits?'검색 결과':'기록'} ${matching.length}건` :
   hits ? '' : query ? '검색 결과가 없습니다.' : '저장된 점검 기록이 없습니다.';
  for (const entry of matching) {
   const item = document.createElement('li');
   const button = document.createElement('button');
   button.type = 'button';
   button.append(element('strong', entry.crack_id),
    element('span', entry.analysis.metadata.location || '위치 미입력'),
    element('span', statusLabels[entry.analysis.comparison.assessment.status] || '—'),
    element('span', entry.analysis.metadata.current_date || `저장 ${date(entry)}`));
   button.onclick = () => {
    selectedId = entry.id;
    render(true);
   };
   item.append(button);
   list.append(item);
   if (entry.id === selectedId) {
    button.setAttribute('aria-current', 'true');
    showDetail(entry);
    if (focusSelected) button.focus();
   }
  }
 }

 form.addEventListener('input', () => { saveStatus.textContent = ''; });
 form.onsubmit = async event => {
  event.preventDefault();
  saveStatus.textContent = '';
  const result = getResult();
  const crackId = entryId.value.trim();
  if (!result || !crackId) {
   saveStatus.textContent = result ? '균열 ID를 입력하세요.' : '먼저 분석을 실행하세요.';
   return;
  }
  const saveButton=document.getElementById('saveInspectionButton');
  if(saveButton.disabled)return;
  saveButton.disabled=true;
  saveStatus.textContent='점검 기록을 저장하는 중…';
  const {images, ...analysis} = result;
  const record = {
   id: crypto.randomUUID(),
   crack_id: crackId,
   next_action: action.value.trim(),
   saved_at: new Date().toISOString(),
   analysis
  };
  try {
   await PhotoSearch.save(record,getFiles());
   channel?.postMessage('changed');
  } catch {
   saveStatus.textContent = '브라우저에 저장할 수 없습니다. 분석 기록 JSON을 내려받으세요.';
   return;
  }finally{saveButton.disabled=false;}
  clearPhoto();selectedId = record.id;
  search.value = '';
  render();
  const link = element('a', '점검 이력에서 열기');
  link.href = '#inspectionHistory';
  link.onclick=event=>{event.preventDefault();document.getElementById('inspectionHistory').scrollIntoView();};
  saveStatus.replaceChildren(document.createTextNode('점검 기록을 저장했습니다. '), link);
  action.value = '';
 };

 search.addEventListener('input', () => render());
 window.addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) render();
 });
 render();
 return {searchPhoto};
}
