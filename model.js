// Loads the pose model from this site's own files.
const FILES = {
  wasm: {path: 'lib/vision_wasm_internal.wasm', size: 14936533, label: '執行檔'},
  model: {path: 'lib/pose_full.task', size: 9398198, label: '模型'},
};

async function download({path, size, label}, onProgress) {
  const res = await fetch(path);
  if (!res.ok) throw Error(`${label}下載失敗（${res.status}）`);
  const reader = res.body.getReader(), parts = []; let got = 0;
  for (;;) {
    const {done, value} = await reader.read(); if (done) break;
    parts.push(value); got += value.length;
    onProgress(`下載${label} ${(got / 1e6).toFixed(1)}／${(size / 1e6).toFixed(1)} MB`);
  }
  return new Blob(parts, {type: 'application/wasm'});
}

// onProgress: called with a short line of text to show. Returns a PoseLandmarker in VIDEO mode, one person.
// onLost: called when the phone takes the graphics memory back, as it can after switching apps.
// From then on the model finds nobody and raises no error, so it has to be loaded again.
export async function loadLandmarker(onProgress, onLost = () => {}) {
  const {PoseLandmarker} = await import('./lib/vision_bundle.mjs');
  const wasmUrl = URL.createObjectURL(await download(FILES.wasm, onProgress));
  const model = new Uint8Array(await (await download(FILES.model, onProgress)).arrayBuffer());
  onProgress('啟動模型，約需幾秒');
  const canvas = document.createElement('canvas');
  canvas.addEventListener('webglcontextlost', onLost);
  const make = delegate => PoseLandmarker.createFromOptions({wasmLoaderPath: 'lib/vision_wasm_internal.js', wasmBinaryPath: wasmUrl},
    {baseOptions: {modelAssetBuffer: model.slice(), delegate}, canvas, runningMode: 'VIDEO', numPoses: 1});
  const landmarker = await make('GPU').catch(() => make('CPU'));
  URL.revokeObjectURL(wasmUrl);
  return landmarker;
}
