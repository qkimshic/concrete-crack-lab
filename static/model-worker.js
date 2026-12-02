importScripts('vendor/ort.wasm.min.js');

const side = 800;
const channels = 64;
const stride = 8;
const grid = side / stride;
const cells = grid * grid;
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.wasm.wasmPaths = new URL('vendor/', self.location.href).href;
let session;

function loadModel() {
 if (!session) session = ort.InferenceSession.create(
  new URL('../models/xfeat.onnx', self.location.href).href,
  {executionProviders: ['wasm']}
 ).catch(error => { session = null; throw error; });
 return session;
}

function interpolate(data, offset, x, y) {
 const cx = Math.max(0, Math.min(grid - 1, (x + .5) / stride - .5));
 const cy = Math.max(0, Math.min(grid - 1, (y + .5) / stride - .5));
 const x0 = Math.floor(cx), y0 = Math.floor(cy);
 const x1 = Math.min(grid - 1, x0 + 1), y1 = Math.min(grid - 1, y0 + 1);
 const ax = cx - x0, ay = cy - y0;
 const row = yy => (1 - ax) * data[offset + yy * grid + x0] + ax * data[offset + yy * grid + x1];
 return (1 - ay) * row(y0) + ay * row(y1);
}

function describeOutputs(outputs, width, height) {
 const {feats, keypoints, heatmaps} = outputs;
 const scores = keypoints.data, reliability = heatmaps.data, features = feats.data;
 if (features.length !== cells * channels || scores.length !== cells * (channels + 1) || reliability.length !== cells) {
  throw Error('XFeat output shape mismatch');
 }
 const candidates = [];
 for (let cy = 0; cy < Math.ceil(height / stride); cy++) {
  for (let cx = 0; cx < Math.ceil(width / stride); cx++) {
   const cell = cy * grid + cx;
   let top = 0;
   for (let k = 1; k <= channels; k++) if (scores[k * cells + cell] > scores[top * cells + cell]) top = k;
   if (top === channels) continue;
   const x = cx * stride + (top % stride), y = cy * stride + Math.floor(top / stride);
   if (x < 12 || y < 12 || x >= width - 12 || y >= height - 12) continue;
   const peak = scores[top * cells + cell];
   let sum = 0;
   for (let k = 0; k <= channels; k++) sum += Math.exp(scores[k * cells + cell] - peak);
   const probability = 1 / sum;
   if (probability < .045) continue;
   const score = probability * interpolate(reliability, 0, x, y);
   if (score > 0) candidates.push({x,y,score});
  }
 }
 candidates.sort((a,b) => b.score - a.score);
 const points = [];
 for (const p of candidates) {
  if (points.length === 512) break;
  if (points.every(q => Math.abs(p.x - q.x) > 4 || Math.abs(p.y - q.y) > 4)) points.push(p);
 }
 const xy = new Float32Array(points.length * 2);
 const descriptors = new Float32Array(points.length * channels);
 for (const [i,p] of points.entries()) {
  xy.set([p.x,p.y], i * 2);
  let norm = 0;
  for (let k = 0; k < channels; k++) {
   const value = interpolate(features, k * cells, p.x, p.y);
   descriptors[i * channels + k] = value;
   norm += value * value;
  }
  norm = Math.sqrt(norm) || 1;
  for (let k = 0; k < channels; k++) descriptors[i * channels + k] /= norm;
 }
 return {xy, descriptors, width, height};
}

self.onmessage = async ({data:{id,gray,width,height}}) => {
 let input, outputs;
 try {
  const model = await loadModel();
  input = new ort.Tensor('float32', Float32Array.from(gray, value => value / 255), [1,1,side,side]);
  outputs = await model.run({images: input});
  const features = describeOutputs(outputs, width, height);
  self.postMessage({id,features}, [features.xy.buffer,features.descriptors.buffer]);
 } catch {
  self.postMessage({id,error:true});
 } finally {
  input?.dispose();
  if (outputs) Object.values(outputs).forEach(tensor => tensor.dispose());
 }
};
