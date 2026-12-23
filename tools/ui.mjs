// Uses the main page on an emulated phone: made-up past sets, and live sets where a recorded person stands in for the pose model.
// Fails on the first thing that is wrong. tools/e2e.mjs is the one that runs the real model.
// Needs playwright: node tools/ui.mjs [screenshots-dir]
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {makeSettings} from '../squat.js';
import {STORE, emptyStore} from '../records.js';
import {figure, drawn} from '../figure.js';
import {exerciseById} from '../exercises.js';
import * as person from './person.mjs';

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
const browser = await chromium.launch({args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']}), errors = [];

const START = Date.parse('2026-12-22T20:15:00'), DAY = 864e5;
const rep = (n, flags = [], more = {}) => flags.includes('unclear') ? {n, clear: false, flags}
  : {n, clear: true, depthDeg: 0, kneeDeg: 66, trunkLeanDeg: 36, heelLiftPct: 1, balancePct: 50, balanceFarPct: 60, hipsFirstDeg: 1, downSec: 1.5, upSec: 1.2, flags, ...more};
const reps = (count, flagsOf = () => []) => Array.from({length: count}, (_, i) => rep(i + 1, flagsOf(i + 1)));
const set = (list, daysAgo = 0) => ({id: START - daysAgo * DAY, sec: 40, reason: '離開畫面', model: 'full', settings: makeSettings(), pictures: 900, clearPictures: 890, trace: [88], reps: list});
async function open(sets, options = {}) {
  const context = await browser.newContext({...phone, permissions: ['camera', 'clipboard-read', 'clipboard-write'], ...options}), page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  // The pages run side by side and would share one real clipboard.
  await page.addInitScript(() => { let text = ''; Object.defineProperty(navigator, 'clipboard', {value: {writeText: async t => { text = t; }, readText: async () => text}}); });
  if (sets) await page.addInitScript(([key, text]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, text); }, [STORE, typeof sets === 'string' ? sets : JSON.stringify({...emptyStore(), sets})]);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page scrolls sideways');
  return page;
}
// The recording stays on its first picture, standing, until counting begins. The page's clock moves a fixed step per picture,
// so a busy computer cannot change the outcome. speed 3 makes every rep too fast.
const squats = JSON.parse(await readFile(`${root}/test-data/living-room-7-reps.json`));
const FAKE_MODEL = `export async function loadLandmarker() {
  await new Promise(done => setTimeout(done, 300));
  let shown = 0;
  return {close() {}, detectForVideo(cam) {
    const {fps, aspect, points, frames} = window.recording, EVERY = 2;
    if (document.body.dataset.state === 'active') { shown = Math.min(shown + EVERY, frames.length - 1); window.clock += EVERY * 1000 / fps / window.speed; }
    else { if (!window.keep) shown = 0; else if (shown) shown = Math.min(shown + 3, frames.length - 1); window.clock += 100; }
    if (window.nobody) return {landmarks: []};
    const person = Array.from({length: 33}, () => ({x: 0, y: 0, visibility: 0})), at = frames[shown];
    points.forEach((p, i) => person[p] = {x: at[i * 3] / 1e4 * aspect * cam.videoHeight / cam.videoWidth, y: at[i * 3 + 1] / 1e4, visibility: at[i * 3 + 2] / 1e4});
    return {landmarks: [person]};
  }};
}`;
async function openLive(speed, recording = squats, store = []) {
  const page = await open(store);
  await page.route('**/model.js', route => route.fulfill({contentType: 'text/javascript', body: FAKE_MODEL}));
  await page.addInitScript(([recording, speed]) => {
    Object.assign(window, {recording, speed, clock: 0, spoken: [], cameras: 0});
    performance.now = () => window.clock;
    Object.defineProperty(window, 'speechSynthesis', {value: {speak: u => window.spoken.push(u.text), cancel() {}}});
    const media = navigator.mediaDevices, real = media.getUserMedia.bind(media);
    media.getUserMedia = async want => { window.cameras++; if (window.refuse) throw new DOMException('no', 'NotAllowedError'); return real(want); };
  }, [recording, speed]);
  await page.reload();
  return page;
}
// The same kind of recording, made from an exercise's example poses.
function record(id, poses) {
  const ex = exerciseById(id), all = Array.from({length: 33}, (_, i) => i);
  return {fps: person.FPS, aspect: person.ASPECT, points: all, frames: poses(ex).map(p => person.points(ex, p, {size: 0.17, noise: 0.002}).flatMap(q => [q.x, q.y, q.visibility].map(v => Math.round(v * 1e4))))};
}
const state = (page, name) => page.waitForFunction(name => document.body.dataset.state === name, name);
const counted = (page, n) => page.waitForFunction(n => document.querySelector('#big').textContent === String(n), n);
const shot = (page, name) => shots && page.screenshot({path: `${shots}/${name}.png`, fullPage: true});
const chosen = async page => Number((await page.textContent('#verdict')).match(/第 (\d+) 下/)[1]);
const checks = {
  async 'a problem rep shows the numbers that were judged'() {
    const faulty = rep(3, ['heel', 'balance', 'hips-first'], {heelLiftPct: 22, balancePct: 48, balanceFarPct: 92, hipsFirstDeg: 14});
    const page = await open([set([rep(1), rep(2, ['unclear']), faulty, rep(4)])]);
    assert.equal(await chosen(page), 3); // opens on the first problem
    assert.deepEqual(await page.locator('#numbers .flags').allTextContents(), ['腳跟抬高22%', '起身多前傾14°', '重心最偏92%']);
    const drawing = await page.locator('#figure').innerHTML(), [red, line] = await page.evaluate(() => [getComputedStyle(document.querySelector('#numbers .flags dd')).color, getComputedStyle(document.querySelector('#figure .force')).stroke]);
    const plain = html => html.replaceAll('></path>', '/>').replaceAll('></circle>', '/>');
    assert.equal(plain(drawing), figure(drawn(faulty))); assert.equal(line, red);
    await shot(page, 'faults');
    await page.tap('#before'); assert.equal(await chosen(page), 2); assert.equal(await page.isVisible('#body'), false);
    await page.focus('#chart'); await page.keyboard.press('End'); assert.equal(await chosen(page), 4); await page.keyboard.press('Home'); await page.keyboard.press('ArrowLeft'); assert.equal(await chosen(page), 1);
    assert.equal(await page.getAttribute('#chart', 'aria-valuetext'), '第 1 下，沒有明顯問題，大約水平');
  },
  async 'tapping and sliding pick a rep, scrolling past does not'() {
    const page = await open([set(reps(10, n => n === 2 ? ['shallow'] : []))]), touch = await page.context().newCDPSession(page);
    const send = (type, ...points) => touch.send('Input.dispatchTouchEvent', {type, touchPoints: points.map(([x, y], id) => ({x, y, id}))});
    const spots = async () => { await page.evaluate(() => document.querySelector('#chart').scrollIntoView({block: 'center'})); await page.waitForTimeout(200); const b = await page.locator('#chart').boundingBox(); return n => [b.x + b.width * (n - .5) / 10, b.y + 50]; };
    let at = await spots(); const [x, y] = at(8);
    for (const slant of [0, 5, 8]) { // straight up, then leaning sideways
      const before = await page.evaluate(() => scrollY);
      await send('touchStart', [x, y]); for (let i = 1; i <= 10; i++) await send('touchMove', [x - i * slant, y - i * 15]); await send('touchEnd'); await page.waitForTimeout(400);
      assert.ok(await page.evaluate(() => scrollY) > before + 50); assert.equal(await chosen(page), 2); await spots();
    }
    at = await spots(); await send('touchStart', at(1)); for (let n = 2; n <= 10; n++) await send('touchMove', at(n)); await send('touchEnd'); assert.equal(await chosen(page), 10);
    await send('touchStart', at(4)); await send('touchMove', at(5)); await send('touchStart', at(5), at(9)); await send('touchMove', at(5), at(8)); await page.waitForTimeout(100); assert.equal(await chosen(page), 5); await send('touchEnd');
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
  async 'after a good set, another one can be started, also once a baseline is set'() {
    const page = await openLive(1);
    await page.evaluate(() => window.nobody = true); await page.tap('#start'); await state(page, 'setup'); await page.waitForFunction(() => document.querySelector('#say').textContent === '請退後'); // the camera's first pictures are dark, which is asked about first
    assert.deepEqual(await page.locator('#setup li:not(.unknown)').allTextContents(), ['請退後，讓全身都入鏡']);
    await page.evaluate(() => window.nobody = false); await counted(page, 7); await page.tap('#stop'); await state(page, 'idle');
    assert.equal(await page.textContent('#headline'), '7 下，7 下沒有明顯問題');
    await page.click('#learn'); assert.equal(await page.isVisible('#again'), true); await page.click('#forget'); assert.equal(await page.isVisible('#again'), true);
    await page.evaluate(() => window.refuse = true); await page.click('#again'); await page.waitForSelector('#error:not([hidden])'); assert.equal(await page.isEnabled('#again'), true);
    const [before, after] = await page.evaluate(() => { window.refuse = false; const before = window.cameras, again = document.querySelector('#again'); again.click(); again.click(); document.querySelector('#start').click(); return [before, window.cameras]; });
    assert.equal(after - before, 1); assert.equal(await page.isDisabled('#again'), true); await state(page, 'active'); await page.tap('#stop'); await state(page, 'idle');
    await page.locator('#sets button').first().click(); assert.equal(await page.isVisible('#again'), false);
  },
  async 'a set with only bad reps does not sound like a good one'() {
    const page = await openLive(3);
    await page.tap('#start'); await counted(page, 7); assert.deepEqual([await page.textContent('#say'), await page.getAttribute('#say', 'class')], ['慢慢下去', 'flags']);
    await page.tap('#stop'); await state(page, 'idle');
    const heard = await page.evaluate(() => window.spoken.at(-1)), past = await page.getAttribute('#sets button', 'aria-label');
    for (const text of [await page.textContent('#headline'), heard, past]) assert.match(text, /7 下，每下都有問題/);
  },
  async 'every kind of exercise can be picked, done and saved'() {
    await Promise.all([['leg-press', '離開位置'], ['deadlift', '手動結束'], ['shoulder-press', '手動結束'], ['barbell-squat', '手動結束'], ['pull-up', '手動結束'], ['lateral-raise', '手動結束'], ['split-squat', '手動結束'], ['sit-up', '手動結束']].map(async ([id, ending]) => {
      const ex = exerciseById(id), up = {...person.still(ex)[0]}; up.shoulder = [up.hip[0], up.hip[1] + 100]; // got up from the machine
      const page = await openLive(1, record(id, ex => [...person.times(5, () => person.rep(ex)), ...person.still(ex), ...ending === '離開位置' ? Array(200).fill(up) : []]));
      await page.selectOption('#exercise', id); assert.equal(await page.isVisible('#depth'), ex.kind === 'squat');
      await page.tap('#start'); await counted(page, 5); await shot(page, `live-${id}`);
      if (ending === '手動結束') await page.tap('#stop');
      await state(page, 'idle');
      assert.equal(await page.textContent('#headline'), '5 下，5 下沒有明顯問題', id); assert.equal(await page.textContent('#name'), ex.name);
      await page.click('#copy'); assert.match(await page.evaluate(() => navigator.clipboard.readText()), new RegExp(`動作：${ex.name}\\n.*結束原因：${ending}`));
      assert.equal(await page.evaluate(() => window.spoken[window.spoken.indexOf('開始') - 1] === '1'), ex.countdown);
      await page.click('#learn'); assert.match(await page.textContent('#baseline'), /那組。/); await shot(page, `done-${id}`);
      await page.selectOption('#exercise', 'squat'); assert.match(await page.textContent('#baseline'), /還沒有/);
      await page.tap('#again'); await state(page, 'active'); assert.equal(await page.inputValue('#exercise'), id); await page.tap('#stop'); await state(page, 'idle');
      await page.reload(); assert.equal(await page.inputValue('#exercise'), id); assert.match(await page.textContent('#sets'), new RegExp(ex.name)); assert.match(await page.textContent('#baseline'), /那組。/);
    }));
  },
  async 'a plank counts seconds and ends when the knees go down'() {
    const kneel = p => ({...p, hip: [-99, 40], knee: [-179, 8], ankle: [-262, 16]});
    const page = await openLive(1, record('plank', ex => [...person.times(22 * person.FPS, () => person.still(ex)[0]), ...person.times(200, () => kneel(person.still(ex)[0]))]));
    await page.selectOption('#exercise', 'plank'); await page.tap('#start'); await counted(page, 7); await counted(page, 19); await shot(page, 'live-plank'); await state(page, 'idle');
    const headline = await page.textContent('#headline'); assert.match(headline, /^2[2-4] 秒，2[2-4] 秒沒有明顯問題$/);
    const spoken = await page.evaluate(() => window.spoken); assert.ok(spoken.includes('10 秒') && spoken.includes('20 秒'), spoken.join()); assert.match(spoken.at(-1), /^結束，2[2-4] 秒/);
    assert.equal(await page.isVisible('#target'), false); assert.doesNotMatch(await page.textContent('#key'), /界線/);
    await page.tap('#after'); assert.match(await page.textContent('#rep'), /第 11 到 20 秒/); assert.equal(await page.isVisible('#learn'), false); await shot(page, 'done-plank');
  },
  async 'a set that began before the person was in place waits for them'() {
    // Hands hang where the bars of a dip station are, so standing beside it looks like being ready.
    const standing = {...person.still(exerciseById('biceps-curl'))[0]}, ex = exerciseById('dip'), up = person.still(ex)[0], raised = Object.fromEntries(Object.entries(up).map(([n, [x, y]]) => [n, [x + 90, y + 230]]));
    const moved = p => Object.fromEntries(Object.entries(p).map(([n, [x, y]]) => [n, [x + 90, y + 230]]));
    const page = await openLive(1, record('dip', () => [...Array(30).fill(standing), ...Array(120).fill(raised), ...person.times(3, () => person.rep(ex)).map(moved), ...Array(30).fill(raised)]));
    await page.evaluate(() => window.keep = true); await page.selectOption('#exercise', 'dip'); await page.tap('#start'); await counted(page, 3); await page.tap('#stop'); await state(page, 'idle');
    assert.equal(await page.textContent('#headline'), '3 下，3 下沒有明顯問題'); assert.equal((await page.evaluate(() => window.spoken)).filter(t => t === '開始').length, 2);
  },
  async 'moving away before the first rep on a machine does not cost the set'() {
    const ex = exerciseById('lat-pulldown'), p = person.still(ex)[0], away = Object.fromEntries(Object.entries(p).map(([n, [x, y]]) => [n, [x - 90, y]]));
    const page = await openLive(1, record('lat-pulldown', ex => [...Array(30).fill(p), ...Array(75).fill(away), ...person.times(4, () => person.rep(ex)), ...person.still(ex), ...Array(200).fill(away)]));
    await page.selectOption('#exercise', 'lat-pulldown'); await page.tap('#start'); await counted(page, 4); await state(page, 'idle'); assert.equal(await page.textContent('#headline'), '4 下，4 下沒有明顯問題');
    const none = await openLive(1, record('lat-pulldown', () => [...Array(30).fill(p), ...Array(300).fill(away)]));
    await none.selectOption('#exercise', 'lat-pulldown'); await none.tap('#start'); await state(none, 'active'); await state(none, 'idle'); assert.equal(await none.textContent('#headline'), '這組沒有數到動作'); assert.ok(await none.isVisible('#copy'));
  },
  async 'a pull-up with the far hip covered is still drawn'() {
    const covered = record('pull-up', ex => [...person.times(3, () => person.rep(ex)), ...person.still(ex)]), at = covered.points.indexOf(24);
    for (const f of covered.frames) f[at * 3 + 2] = 4000;
    const page = await openLive(1, covered); await page.selectOption('#exercise', 'pull-up'); await page.tap('#start'); await counted(page, 3); await page.tap('#stop'); await state(page, 'idle');
    await page.reload(); assert.match(await page.textContent('#sets'), /引體向上/); assert.ok(await page.locator('#mascot path').count());
  },
  async 'no page can send anything to another site'() {
    for (const path of ['', 'check.html', 'phase0/index.html']) {
      const page = await openLive(1); assert.ok((await page.goto(new URL(path, page.url()).href)).ok(), path);
      const blocked = await page.evaluate(async () => {
        const seen = []; document.addEventListener('securitypolicyviolation', e => seen.push(e.effectiveDirective));
        await fetch('https://example.invalid/').catch(() => {}); await new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = 'https://example.invalid/x.png'; }); await new Promise(r => setTimeout(r, 100));
        return seen.sort();
      });
      assert.deepEqual(blocked, ['connect-src', 'img-src'], path);
    }
  },
  async 'a long plank keeps its number clear of the stop button'() {
    await Promise.all([320, 390].map(async width => {
      const page = await openLive(1, {...record('plank', ex => Array(525).fill(person.still(ex)[0])), fps: 5}); await page.setViewportSize({width, height: 664});
      await page.selectOption('#exercise', 'plank'); await page.tap('#start'); await counted(page, 102);
      const boxes = await page.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('#big')); return [range.getBoundingClientRect().right, document.querySelector('#stop').getBoundingClientRect().left]; });
      assert.ok(boxes[0] < boxes[1], `${boxes} at ${width}`); await shot(page, `live-plank-long-${width}`); await page.tap('#stop'); await state(page, 'idle');
    }));
  },
  async 'the picker is locked while loading, and the first hint stays clear of the stop button'() {
    await Promise.all([320, 390].flatMap(width => ['chest-press', 'leg-press'].map(async id => {
      const page = await openLive(1); await page.setViewportSize({width, height: 664});
      await page.evaluate(() => window.nobody = true); await page.selectOption('#exercise', id); await page.tap('#start');
      assert.equal(await page.isDisabled('#exercise'), true); await state(page, 'setup'); assert.equal(await page.isEnabled('#exercise'), true);
      await page.waitForFunction(() => document.querySelector('#say').textContent === '請退後');
      assert.ok(await page.evaluate(() => document.querySelector('#setup').getBoundingClientRect().right < document.querySelector('#stop').getBoundingClientRect().left), `${id} at ${width}`);
      await shot(page, `hint-${id}-${width}`);
    })));
  },
  async 'sets and the baseline from before other exercises still work'() {
    const {exercise, baselines, ...old} = emptyStore(), good = set(reps(6));
    const page = await open(JSON.stringify({...old, sets: [good], baseline: {trunkLeanDeg: 36, heelLiftPct: 1, balancePct: 50, id: good.id, model: 'full'}}));
    assert.equal(await page.textContent('#name'), '徒手深蹲'); assert.match(await page.textContent('#baseline'), /前傾超過 46°/); assert.equal(await page.isVisible('#learn'), false);
  },
  async 'damaged or blocked storage still gives a working page'() {
    let page = await open('{broken'); assert.equal(await page.isVisible('#result'), false); assert.equal(await page.isEnabled('#start'), true);
    const context = await browser.newContext(phone); page = await context.newPage(); page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('no', 'SecurityError'); }}));
    await page.goto(`http://127.0.0.1:${server.address().port}/`); assert.equal(await page.isEnabled('#start'), true); await page.selectOption('#depth', '0');
  },
};
const waiting = Object.entries(checks); // a few at a time: more pages than that starve each other
const worker = async () => { for (let next; next = waiting.shift();) { const [name, run] = next; try { await run(); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } console.log('ok', name); } };
try { await Promise.all([worker(), worker(), worker()]); assert.deepEqual(errors, []); } finally { await browser.close(); server.close(); }
