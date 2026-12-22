// Runs the page's own pose model over a video and saves what it saw, for the tests and for tuning.
// Needs ffmpeg and playwright: node tools/trace.mjs video.mp4 out.json [fromSec] [toSec] [heavy]
// Output: {fps, aspect, points: [landmark numbers], frames: [[x, y, visibility, x, y, ...] times 10000, or null when nobody is seen]}
import {createServer} from 'node:http';
import {readFile, writeFile, mkdtemp, readdir, rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join, normalize} from 'node:path';

const FPS = 30, POINTS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]; // the ones squat.js reads
const [video, out, from = '0', to = '9999', modelName = 'full'] = process.argv.slice(2);
const root = new URL('..', import.meta.url).pathname;
const frames = await mkdtemp(join(tmpdir(), 'trace-'));
try {
  execFileSync('ffmpeg', ['-v', 'error', '-ss', from, '-to', to, '-i', video, '-vf', `fps=${FPS},scale='min(1280,iw)':-2`, '-q:v', '2', join(frames, '%05d.jpg')]);
  const names = (await readdir(frames)).sort();
  const types = {html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', jpg: 'image/jpeg'};
  const server = createServer(async (req, res) => {
    const path = normalize(req.url);
    if (path === '/') return res.setHeader('content-type', 'text/html').end('<!DOCTYPE html>');
    try {
      const body = await readFile(path.startsWith('/frames/') ? join(frames, path.slice(8)) : join(root, path));
      res.setHeader('content-type', types[path.split('.').at(-1)] ?? 'application/octet-stream').end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const browser = await createRequire(import.meta.url)('playwright').chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const result = await page.evaluate(async ({names, fps, wanted, modelName}) => {
    const {PoseLandmarker} = await import('/lib/vision_bundle.mjs');
    const model = new Uint8Array(await (await fetch(`/lib/pose_${modelName}.task`)).arrayBuffer());
    const landmarker = await PoseLandmarker.createFromOptions({wasmLoaderPath: '/lib/vision_wasm_internal.js', wasmBinaryPath: '/lib/vision_wasm_internal.wasm'},
      {baseOptions: {modelAssetBuffer: model, delegate: 'CPU'}, runningMode: 'VIDEO', numPoses: 1});
    let aspect; const frames = [];
    for (const [i, name] of names.entries()) {
      const image = await createImageBitmap(await (await fetch(`/frames/${name}`)).blob());
      aspect = image.width / image.height;
      const points = landmarker.detectForVideo(image, i * 1000 / fps).landmarks[0];
      frames.push(points ? wanted.flatMap(i => [points[i].x, points[i].y, points[i].visibility].map(v => Math.round(v * 1e4))) : null);
      image.close();
    }
    return {fps, aspect, points: wanted, frames};
  }, {names, fps: FPS, wanted: POINTS, modelName});
  await browser.close(); server.close();
  await writeFile(out, JSON.stringify(result));
  console.log(`${out}: ${result.frames.length} pictures, person in ${result.frames.filter(Boolean).length}`);
} finally { await rm(frames, {recursive: true}); }
