// Plays a video into the page as if it were the phone's camera, with the real model. Fails when the count is not the expected one,
// a good rep is flagged, the page throws, or anything contacts another site.
// Needs playwright: node tools/e2e.mjs camera.mjpeg screenshots-dir expectedGoodReps [stopAfterSec] [full|heavy] [exercise]
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join, normalize} from 'node:path';

const [video, shots, expected, stopAfter = '60', model = 'full', exercise = 'squat'] = process.argv.slice(2);
const root = new URL('..', import.meta.url).pathname;
const types = {html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm'};
const server = createServer(async (req, res) => {
  const path = normalize(req.url.split('?')[0]).replace(/\/$/, '/index.html');
  try { const body = await readFile(join(root, path)); res.setHeader('content-type', types[path.split('.').at(-1)] ?? 'application/octet-stream').end(body); } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
await mkdir(shots, {recursive: true});
const {chromium, devices} = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`]});
const {defaultBrowserType, ...phone} = devices['iPhone 14'];
const page = await browser.newPage({...phone, permissions: ['camera', 'clipboard-read', 'clipboard-write']});
const outside = [], problems = [];
page.on('request', r => { if (!r.url().startsWith(`http://127.0.0.1:${server.address().port}`) && !/^(blob|data):/.test(r.url())) outside.push(r.url()); });
page.on('pageerror', e => problems.push(String(e)));
// Without a graphics card the GPU path manages 4 pictures a second, too few to judge a rep. The CPU path runs the same model faster here.
await page.route('**/model.js', async route => route.fulfill({contentType: 'text/javascript', body: (await readFile(join(root, 'model.js'), 'utf8')).replace("make('GPU')", "make('CPU')")}));
await page.addInitScript(() => {
  window.spoken = [];
  Object.defineProperty(window, 'speechSynthesis', {value: {speak: u => window.spoken.push(u.text), cancel() {}}});
});
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.screenshot({path: join(shots, '1-start.png'), fullPage: true});
await page.selectOption('#model', model); await page.selectOption('#exercise', exercise);
const text = id => page.textContent(id);
async function doSet(name) {
  await page.click('#start');
  const seen = new Set(), began = Date.now();
  for (;;) {
    const state = await page.evaluate(() => document.body.dataset.state), count = await text('#big');
    if (!seen.has(state + count) && !['idle', 'loading'].includes(state)) { seen.add(state + count); await page.screenshot({path: join(shots, `${name}-${String(seen.size).padStart(2, '0')}-${state}.png`)}); }
    if (state === 'idle') break;
    if (Date.now() - began > stopAfter * 1000) { await page.click('#stop'); break; }
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(300);
  await page.screenshot({path: join(shots, `${name}-result.png`), fullPage: true});
  console.log(`${name} spoken:`, (await page.evaluate(() => window.spoken.splice(0))).join('｜'));
  const headline = await text('#headline');
  if (!new RegExp(`^${expected} [下秒]，${expected} [下秒]沒有明顯問題$`).test(headline)) problems.push(`${name}: ${headline}`);
  if (!await page.isVisible('#copy')) return false;
  await page.click('#copy'); await page.waitForFunction(() => document.querySelector('#status').textContent === '已複製');
  console.log(await page.evaluate(() => navigator.clipboard.readText()));
  return true;
}
if (await doSet('set1') && await page.isVisible('#learn')) {
  await page.click('#learn');
  await page.reload();
  console.log('after reload:', await text('#headline'), '/', await text('#baseline'), '/ sets saved:', await page.locator('#sets li').count());
  await doSet('set2');
  await page.click('#claude'); await page.waitForTimeout(100);
  console.log(await page.evaluate(() => navigator.clipboard.readText()));
  console.log('sets saved:', await page.locator('#sets li').count());
}
console.log('error shown:', await page.textContent('#error') || 'none', '\nproblems:', problems, '\nrequests to other sites:', outside);
await browser.close(); server.close();
process.exitCode = problems.length || outside.length ? 1 : 0;
