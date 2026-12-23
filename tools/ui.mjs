// Clicks, swipes and slides through the main page with made-up sets, on an emulated phone. Fails on the first thing that is wrong.
// Needs playwright: node tools/ui.mjs [screenshots-dir]
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {makeSettings} from '../squat.js';
import {STORE, emptyStore} from '../records.js';

const shots = process.argv[2], root = new URL('..', import.meta.url).pathname;
const types = {html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json'};
const server = createServer(async (req, res) => {
  const path = req.url === '/' ? '/index.html' : req.url;
  try { const body = await readFile(root + path); res.setHeader('content-type', types[path.split('.').at(-1)] ?? 'application/octet-stream').end(body); } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
if (shots) await mkdir(shots, {recursive: true});
const {chromium, devices} = createRequire(import.meta.url)('playwright');
const {defaultBrowserType, ...phone} = devices['iPhone 14'];
const browser = await chromium.launch(), errors = [];

const START = Date.parse('2026-12-22T20:15:00'), DAY = 864e5;
const rep = (n, flags = [], more = {}) => flags.includes('unclear') ? {n, clear: false, flags}
  : {n, clear: true, depthDeg: 0, kneeDeg: 66, trunkLeanDeg: 36, heelLiftPct: 1, balancePct: 50, balanceFarPct: 60, hipsFirstDeg: 1, downSec: 1.5, upSec: 1.2, flags, ...more};
const reps = (count, flagsOf = () => []) => Array.from({length: count}, (_, i) => rep(i + 1, flagsOf(i + 1)));
const set = (list, daysAgo = 0) => ({id: START - daysAgo * DAY, sec: 40, reason: '離開畫面', model: 'full', settings: makeSettings(), pictures: 900, clearPictures: 890, trace: [88], reps: list});
async function open(sets, options = {}) {
  const context = await browser.newContext({...phone, permissions: ['clipboard-read', 'clipboard-write'], ...options}), page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  if (sets) await page.addInitScript(([key, text]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, text); }, [STORE, typeof sets === 'string' ? sets : JSON.stringify({...emptyStore(), sets})]);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page scrolls sideways');
  return page;
}
const shot = (page, name) => shots && page.screenshot({path: `${shots}/${name}.png`, fullPage: true});
const chosen = async page => Number((await page.textContent('#verdict')).match(/第 (\d+) 下/)[1]);
const checks = {
  async 'a problem rep shows the numbers that were judged'() {
    const page = await open([set([rep(1), rep(2, ['unclear']), rep(3, ['heel', 'balance', 'hips-first'], {heelLiftPct: 22, balancePct: 48, balanceFarPct: 92, hipsFirstDeg: 14}), rep(4)])]);
    assert.equal(await chosen(page), 3); // opens on the first problem
    assert.deepEqual(await page.locator('#numbers .flags').allTextContents(), ['腳跟抬高22%', '起身多前傾14°', '重心最偏92%']);
    await shot(page, 'faults');
    await page.tap('#before'); assert.equal(await chosen(page), 2); assert.equal(await page.isVisible('#body'), false);
    await page.focus('#chart'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); assert.equal(await chosen(page), 1);
    assert.equal(await page.getAttribute('#chart', 'aria-valuetext'), '第 1 下，沒有明顯問題，大約水平');
  },
  async 'tapping and sliding pick a rep, scrolling past does not'() {
    const page = await open([set(reps(10, n => n === 2 ? ['shallow'] : []))]), touch = await page.context().newCDPSession(page);
    const send = (type, ...points) => touch.send('Input.dispatchTouchEvent', {type, touchPoints: points.map(([x, y], id) => ({x, y, id}))});
    const spots = async () => { await page.evaluate(() => document.querySelector('#chart').scrollIntoView({block: 'center'})); await page.waitForTimeout(200); const b = await page.locator('#chart').boundingBox(); return n => [b.x + b.width * (n - .5) / 10, b.y + 50]; };
    let at = await spots(); const before = await page.evaluate(() => scrollY), [x, y] = at(8);
    await send('touchStart', [x, y]); for (let i = 1; i <= 10; i++) await send('touchMove', [x, y - i * 15]); await send('touchEnd'); await page.waitForTimeout(400);
    assert.ok(await page.evaluate(() => scrollY) > before + 50); assert.equal(await chosen(page), 2);
    at = await spots(); await send('touchStart', at(1)); for (let n = 2; n <= 10; n++) await send('touchMove', at(n)); await send('touchEnd'); assert.equal(await chosen(page), 10);
    await send('touchStart', at(4)); await send('touchMove', at(5)); await send('touchStart', at(5), at(9)); await send('touchMove', at(5), at(8)); assert.equal(await chosen(page), 5); await send('touchEnd');
    await page.touchscreen.tap(...at(7)); assert.equal(await chosen(page), 7);
    await page.click('#learn'); assert.equal(await chosen(page), 7); assert.match(await page.textContent('#baseline'), /前傾超過/);
    await page.click('#forget'); assert.equal(await chosen(page), 7); assert.match(await page.textContent('#baseline'), /還沒有/);
  },
  async 'past sets can be opened, copied and deleted'() {
    const page = await open(Array.from({length: 14}, (_, i) => set(reps(i === 2 ? 20 : 10), i)));
    assert.equal(await page.locator('#sets li').count(), 10); await page.click('#more'); assert.equal(await page.locator('#sets li').count(), 14);
    await page.locator('#sets button').nth(2).click(); assert.match(await page.textContent('#headline'), /^20 下，/);
    await page.click('#claude'); await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('已複製'));
    const sent = JSON.parse((await page.evaluate(() => navigator.clipboard.readText())).split('\n').at(-1)); assert.deepEqual([sent.sets.length, sent.sets[0].reps.length], [10, 20]);
    page.once('dialog', d => d.dismiss()); await page.click('#remove'); assert.equal(await page.locator('#sets li').count(), 14);
    page.once('dialog', d => d.accept()); await page.click('#remove'); assert.equal(await page.locator('#sets li').count(), 13);
    await shot(page, 'history');
  },
  async 'unusual sets fit the page'() {
    for (const [name, list] of [['none', []], ['one', reps(1)], ['long', reps(60, n => n % 9 ? [] : ['shallow'])], ['unclear', reps(3, () => ['unclear'])]])
      for (const width of [320, 430]) await shot(await open([set(list)], {viewport: {width, height: 700}}), `${name}-${width}`);
    const page = await open([set([rep(1, ['shallow'], {depthDeg: 55, kneeDeg: 120, trunkLeanDeg: 20})])]);
    assert.match(await page.textContent('#headline'), /每下都有問題/);
    assert.ok(await page.evaluate(() => document.querySelector('#figure .head').getBoundingClientRect().top > document.querySelector('#rep').getBoundingClientRect().bottom), 'the head covers the text');
    await shot(await open([set(reps(10))], {colorScheme: 'dark'}), 'dark'); await shot(await open([set(reps(10))], {viewport: {width: 750, height: 340}}), 'landscape');
  },
  async 'damaged or blocked storage still gives a working page'() {
    let page = await open('{broken'); assert.equal(await page.isVisible('#result'), false); assert.equal(await page.isEnabled('#start'), true);
    const context = await browser.newContext(phone); page = await context.newPage(); page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('no', 'SecurityError'); }}));
    await page.goto(`http://127.0.0.1:${server.address().port}/`); assert.equal(await page.isEnabled('#start'), true); await page.selectOption('#depth', '0');
  },
};
try { for (const [name, run] of Object.entries(checks)) { await run(); console.log('ok', name); } assert.deepEqual(errors, []); } finally { await browser.close(); server.close(); }
