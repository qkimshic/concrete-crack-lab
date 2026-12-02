const CrackPhotoModel = (() => {
 let worker, nextId = 0;
 const pending = new Map();
 const error = () => Error('사진 검색 모델을 실행할 수 없습니다. 잠시 후 다시 시도하세요.');
 function reset() {
  worker?.terminate();
  worker = null;
  for (const job of pending.values()) {
   clearTimeout(job.timer);
   job.reject(error());
  }
  pending.clear();
 }
 function describe(image) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 800;
  const scale = Math.min(800 / image.naturalWidth, 800 / image.naturalHeight);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0,0,width,height).data;
  const gray = new Uint8Array(800 * 800);
  for (let y = 0; y < height; y++) {
   for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    gray[y * 800 + x] = (77 * pixels[i] + 150 * pixels[i + 1] + 29 * pixels[i + 2]) >> 8;
   }
   gray.fill(gray[y * 800 + width - 1], y * 800 + width, (y + 1) * 800);
  }
  for (let y = height; y < 800; y++) gray.copyWithin(y * 800, (height - 1) * 800, height * 800);
  if (!worker) {
   worker = new Worker('static/model-worker.js?v=1');
   worker.onerror = reset;
   worker.onmessage = ({data}) => {
    const job = pending.get(data.id);
    if (!job) return;
    pending.delete(data.id);
    clearTimeout(job.timer);
    if (data.error) job.reject(error()); else job.resolve(data.features);
   };
  }
  return new Promise((resolve,reject) => {
   const id = ++nextId;
   const timer = setTimeout(reset, 45000);
   pending.set(id,{resolve,reject,timer});
   worker.postMessage({id,gray,width,height},[gray.buffer]);
  });
 }
 return {describe};
})();
