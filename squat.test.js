// Run: node --test
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measure, nearSide, checkSetup, makeBaseline, createCounter, pickCue, DEFAULT_SETTINGS} from './squat.js';

const ASPECT = 16 / 9, FPS = 30, rad = d => d * Math.PI / 180;
const calm = {brightness: 120, rollDeg: 0, pitchDeg: 0};

// Draws a stick person from the side, feet fixed, facing right, arms held forward.
// Proportions come from a real squat video, so a pose that would topple over measures as off balance.
function person({thigh = 86, shin = 86, lean = 4, heelUp = 0, width = 0.02, visibility = 0.95, shift = 0, facing = 1} = {}) {
  const S = 0.2, T = 0.2, B = 0.25, foot = 0.105;
  const toe = {x: 0.95 + shift, y: 0.9}, heel = {x: toe.x - foot * facing, y: 0.9 - heelUp * S};
  const ankle = {x: heel.x + 0.02 * facing, y: heel.y - 0.03};
  const knee = {x: ankle.x + S * Math.cos(rad(shin)) * facing, y: ankle.y - S * Math.sin(rad(shin))};
  const hip = {x: knee.x - T * Math.cos(rad(thigh)) * facing, y: knee.y - T * Math.sin(rad(thigh))};
  const shoulder = {x: hip.x + B * Math.sin(rad(lean)) * facing, y: hip.y - B * Math.cos(rad(lean))};
  const ear = {x: shoulder.x + 0.03 * facing, y: shoulder.y - 0.08}, elbow = {x: shoulder.x + 0.1 * facing, y: shoulder.y + 0.02}, wrist = {x: elbow.x + 0.1 * facing, y: elbow.y};
  const pts = Array.from({length: 33}, () => ({x: ear.x / ASPECT, y: ear.y, z: 0, visibility}));
  const put = (i, p, dx, v) => pts[i] = {x: (p.x + dx) / ASPECT, y: p.y, z: 0, visibility: v};
  [[7, ear], [11, shoulder], [13, elbow], [15, wrist], [23, hip], [25, knee], [27, ankle], [29, heel], [31, toe]].forEach(([i, p]) => { put(i, p, 0, visibility); put(i + 1, p, width, visibility * 0.6); });
  return pts;
}

// bottom: the pose at the lowest point. Joint angles ease between standing and bottom.
// The knees travel forward first: in the same video the shin's share of its tilt is the square root of the thigh's.
const GOOD = {thigh: 0, shin: 60, lean: 44};
function rep({bottom = GOOD, down = 1.5, up = 1.2, pause = 0.2, rest = 0.6, during = () => ({})} = {}) {
  const top = {thigh: 86, shin: 86, lean: 4}, out = [], total = rest + down + pause + up;
  for (let i = 0; i < Math.round(total * FPS); i++) {
    const t = i / FPS - rest;
    const k = t < 0 ? 0 : t < down ? (1 - Math.cos(Math.PI * t / down)) / 2 : t < down + pause ? 1 : (1 + Math.cos(Math.PI * (t - down - pause) / up)) / 2;
    const pose = Object.fromEntries(Object.keys(top).map(a => [a, top[a] + ((bottom[a] ?? GOOD[a]) - top[a]) * (a === 'shin' ? Math.sqrt(k) : k)]));
    out.push({...pose, ...during({k, t, rising: (t - down - pause) / up})});
  }
  return out;
}
let seed = 1; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
const shake = (pts, size) => pts.map(p => ({...p, x: p.x + rand() * size, y: p.y + rand() * size}));

function run(poses, {settings = DEFAULT_SETTINGS, noise = 0.004, facing = 1} = {}) {
  const still = Array.from({length: 45}, () => measure(shake(person({facing}), noise), ASPECT, 'left'));
  const counter = createCounter(makeBaseline(still), settings);
  return [...poses, ...rep().slice(0, 15)].map((p, i) => {
    if (!p) return counter.push({t: i / FPS, seen: false});
    return counter.push({t: i / FPS, ...measure(shake(person({...p, facing}), noise), ASPECT, 'left')});
  }).filter(Boolean);
}
const times = (n, make) => Array.from({length: n}, make).flat();
const flagged = (reps, id) => reps.filter(r => r.flags.includes(id)).length;

test('counts 20 good reps and flags none of them', () => {
  const reps = run(times(20, () => rep()));
  assert.deepEqual(reps.map(r => r.n), Array.from({length: 20}, (_, i) => i + 1));
  assert.deepEqual(reps.flatMap(r => r.flags), []);
});
test('facing left gives the same verdicts as facing right', () => {
  assert.deepEqual(run(times(5, () => rep()), {facing: -1}).map(r => r.flags), [[], [], [], [], []]);
});
test('reports depth, lean and tempo close to the real movement', () => {
  const [r] = run(rep({bottom: {thigh: 5, lean: 42}, down: 2, up: 1}));
  assert.ok(Math.abs(r.depthDeg - 5) < 3, `depth ${r.depthDeg}`);
  assert.ok(Math.abs(r.trunkLeanDeg - 42) < 3, `lean ${r.trunkLeanDeg}`);
  assert.ok(Math.abs(r.downSec - 2) < 0.25, `down ${r.downSec}`);
  assert.ok(Math.abs(r.upSec - 1) < 0.25, `up ${r.upSec}`);
});

const faults = {
  shallow: {bottom: {thigh: 35, shin: 66, lean: 38}},
  forward: {bottom: {thigh: 0, shin: 66, lean: 60}},
  heel: {during: ({k}) => ({heelUp: k > 0.5 ? 0.12 : 0})},
  'hips-first': {during: ({rising}) => rising > 0 && rising < 0.5 ? {lean: 44 + 90 * Math.min(rising, 0.2)} : {}},
  fast: {down: 0.5},
  balance: {bottom: {thigh: 0, shin: 72, lean: 32}}, // upright over near-vertical shins: weight falls behind the heel
};
for (const [id, change] of Object.entries(faults)) test(`catches "${id}" on every one of 10 reps`, () => {
  const reps = run(times(10, () => rep(change)));
  assert.equal(reps.length, 10);
  assert.equal(flagged(reps, id), 10, JSON.stringify(reps[0]));
});

test('depth target can be changed', () => {
  const half = () => run(rep({bottom: {thigh: 25, shin: 63, lean: 38}}), {settings: {...DEFAULT_SETTINGS, depthLimitDeg: 30}});
  assert.equal(flagged(half(), 'shallow'), 0);
  assert.equal(flagged(run(rep({bottom: {thigh: 25, shin: 63, lean: 38}})), 'shallow'), 1);
});
test('one wild picture does not flag a good rep', () => {
  const poses = rep(); poses[60] = {thigh: -40, shin: 40, lean: 85, heelUp: 0.5};
  assert.deepEqual(run(poses).map(r => r.flags), [[]]);
});
test('a small dip and a bounce at the bottom do not add reps', () => {
  assert.equal(run([...rep({bottom: {thigh: 70, shin: 82, lean: 10}}), ...rep()]).length, 1);
  assert.equal(run([...rep({up: 1}).slice(0, 80), ...rep({rest: 0}).slice(25)]).length, 1);
});
test('a rep with the leg hidden counts but is not judged', () => {
  const reps = run([...rep({during: ({k}) => k > 0.6 ? {visibility: 0.2} : {}}), ...rep()]);
  assert.deepEqual(reps.map(r => [r.n, r.clear, r.flags]), [[1, false, ['unclear']], [2, true, []]]);
});
test('stepping away is not a rep', () => {
  assert.equal(run(rep({during: ({t}) => ({shift: Math.max(0, t) * -0.12})})).length, 0);
});
test('leaving the picture mid-rep drops it, and counting resumes', () => {
  assert.equal(run([...rep().slice(0, 50), ...Array(75).fill(null), ...rep()]).length, 1);
});

test('the same cue is not repeated on the next rep', () => {
  const both = {flags: ['forward', 'shallow']}, one = {flags: ['forward']};
  assert.equal(pickCue(both, null).id, 'forward');
  assert.equal(pickCue(both, 'forward').id, 'shallow');
  assert.equal(pickCue(one, 'forward'), null);
  assert.equal(pickCue({flags: []}, null), null);
});

const failing = (pts, env = calm) => checkSetup(pts, ASPECT, env).filter(c => !c.ok).map(c => c.id);
test('setup passes for a standing person seen from the side', () => assert.deepEqual(failing(person()), []));
test('setup names what is wrong', () => {
  assert.deepEqual(failing(person({width: 0.18})), ['side']);
  assert.deepEqual(failing(person({thigh: 40, shin: 75, lean: 25})), ['upright']);
  assert.deepEqual(failing(person(), {...calm, rollDeg: 9}), ['level']);
  assert.deepEqual(failing(person(), {...calm, brightness: 20}), ['light']);
  assert.ok(failing(person({visibility: 0.2})).includes('body'));
  assert.deepEqual(failing(person(), {brightness: null, rollDeg: null, pitchDeg: null}), []);
  assert.equal(failing(null)[0], 'body');
});
test('picks the side nearer the camera', () => assert.equal(nearSide(person()), 'left'));
