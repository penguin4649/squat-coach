// Run: node --test
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measure, nearSide, checkSetup, makeStance, createCounter, pickCue, makeSettings, makeBaseline, RULES, ruleById} from './squat.js';

const ASPECT = 16 / 9, FPS = 30, rad = d => d * Math.PI / 180;
const calm = {brightness: 120, rollDeg: 0, pitchDeg: 0};

// Draws a stick person from the side, feet fixed, facing right, arms held forward.
// Proportions come from a real squat video, so a pose that would topple over measures as off balance.
function person({thigh = 86, shin = 86, lean = 4, heelUp = 0, heelDrift = 0, balanceShift = 0, width = 0.02, visibility = 0.95, shift = 0, facing = 1} = {}) {
  const S = 0.2, T = 0.2, B = 0.25, foot = 0.105;
  const toe = {x: 0.95 + shift, y: 0.9}, heel = {x: toe.x - foot * facing, y: 0.9 - heelUp * S};
  const ankle = {x: heel.x + 0.02 * facing, y: heel.y - 0.03};
  const knee = {x: ankle.x + S * Math.cos(rad(shin)) * facing, y: ankle.y - S * Math.sin(rad(shin))};
  const hip = {x: knee.x - T * Math.cos(rad(thigh)) * facing, y: knee.y - T * Math.sin(rad(thigh))};
  const shoulder = {x: hip.x + B * Math.sin(rad(lean)) * facing, y: hip.y - B * Math.cos(rad(lean))};
  const ear = {x: shoulder.x + 0.03 * facing, y: shoulder.y - 0.08}, elbow = {x: shoulder.x + 0.1 * facing, y: shoulder.y + 0.02}, wrist = {x: elbow.x + 0.1 * facing, y: elbow.y};
  heel.y -= heelDrift * S;
  for (const p of [ear, elbow, wrist]) p.x += balanceShift * foot * facing / (0.069 + 0.054 * 0.58 + 0.044); // moves the centre of mass, not the trunk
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

function run(poses, {settings = makeSettings(), noise = 0.004, facing = 1, always = {}} = {}) {
  const still = Array.from({length: 45}, () => measure(shake(person({facing, ...always}), noise), ASPECT, 'left'));
  const counter = createCounter(makeStance(still), settings);
  return [...poses, ...rep().slice(0, 15)].map((p, i) => {
    if (!p) return counter.push({t: i / FPS, seen: false});
    return counter.push({t: i / FPS, ...measure(shake(person({...p, ...always, facing}), noise), ASPECT, 'left')});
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
  heel: {during: ({k}) => ({heelUp: k > 0.5 ? 0.2 : 0})},
  'hips-first': {during: ({rising}) => rising > 0 && rising < 0.5 ? {lean: 44 + 90 * Math.min(rising, 0.2)} : {}},
  fast: {down: 0.5},
  balance: {bottom: {thigh: 0, shin: 72, lean: 32}}, // upright over near-vertical shins: weight falls behind the heel
};
for (const [id, change] of Object.entries(faults)) test(`catches "${id}" on every one of 10 reps`, () => {
  const reps = run(times(10, () => rep(change)));
  assert.equal(reps.length, 10);
  assert.equal(flagged(reps, id), 10, JSON.stringify(reps[0]));
});

test('the balance reading shown does not depend on having a baseline', () => {
  const plain = run(times(5, () => rep())), based = run(times(5, () => rep()), {settings: makeSettings(10, makeBaseline(plain))});
  based.forEach((r, i) => assert.ok(Math.abs(r.balancePct - plain[i].balancePct) < 3, `${plain[i].balancePct} became ${r.balancePct}`));
});
test('depth target can be changed', () => {
  const half = () => run(rep({bottom: {thigh: 25, shin: 63, lean: 38}}), {settings: makeSettings(30)});
  assert.equal(flagged(half(), 'shallow'), 0);
  assert.equal(flagged(run(rep({bottom: {thigh: 25, shin: 63, lean: 38}})), 'shallow'), 1);
});
test('one wild picture does not flag a good rep', () => {
  const poses = rep(); poses[60] = {thigh: -40, shin: 40, lean: 85, heelUp: 0.5};
  assert.deepEqual(run(poses).map(r => r.flags), [[]]);
});
test('a glitch while standing is not a rep', () => {
  const poses = [...rep().slice(0, 15), ...times(4, () => [{thigh: 40, shin: 70, lean: 30}]), ...rep()];
  assert.equal(run(poses).length, 1);
});
// On real people the model's heel point drifts up in a squat while the shoe stays flat, by an amount that differs per person.
test('a drifting heel point is not a heel lift, and a baseline finds a real lift on top of it', () => {
  const flat = {during: ({k}) => ({heelDrift: k * 0.1})}, lifted = {during: ({k}) => ({heelDrift: k * 0.1, heelUp: k * 0.08})};
  const good = run(times(5, () => rep(flat)));
  assert.equal(flagged(good, 'heel'), 0);
  const settings = makeSettings(10, makeBaseline(good));
  assert.equal(flagged(run(times(5, () => rep(flat)), {settings}), 'heel'), 0);
  assert.equal(flagged(run(times(5, () => rep(lifted)), {settings}), 'heel'), 5);
});
test('a baseline moves the lean limit to 10 degrees past the person own lean', () => {
  const leaning = lean => times(5, () => rep({bottom: {thigh: 0, shin: 60, lean}}));
  const settings = makeSettings(10, makeBaseline(run(leaning(44))));
  assert.ok(Math.abs(settings.leanLimitDeg - 54) < 2, `limit ${settings.leanLimitDeg}`);
  assert.equal(flagged(run(leaning(48), {settings}), 'forward'), 0);
  assert.equal(flagged(run(leaning(60), {settings}), 'forward'), 5);
});
test('a baseline needs 5 reps that were deep enough and clear', () => {
  assert.equal(makeBaseline(run(times(4, () => rep()))), null);
  assert.equal(makeBaseline(run([...times(4, () => rep()), ...rep(faults.shallow)])), null);
  assert.equal(makeBaseline(run([...times(4, () => rep()), ...rep(faults.fast)])), null);
  assert.ok(makeBaseline(run(times(5, () => rep()))));
  assert.ok(makeBaseline(run(times(5, () => rep(faults.forward)))), 'lean is what a baseline is for');
});
test('a camera angle that shifts every balance reading does not flag good reps', () => {
  assert.equal(flagged(run(times(5, () => rep()), {always: {balanceShift: 0.35}}), 'balance'), 0);
});
test('a small dip and a bounce at the bottom do not add reps', () => {
  assert.equal(run([...rep({bottom: {thigh: 70, shin: 82, lean: 10}}), ...rep()]).length, 1);
  assert.equal(run([...rep({up: 1}).slice(0, 80), ...rep({rest: 0}).slice(25)]).length, 1);
});
test('a rep with the leg hidden counts but is not judged', () => {
  const reps = run([...rep({during: ({k}) => k > 0.6 ? {visibility: 0.2} : {}}), ...rep()]);
  assert.deepEqual(reps.map(r => [r.n, r.clear, r.flags]), [[1, false, ['unclear']], [2, true, []]]);
});
test('a rep is not judged when pictures stop for over 0.3 s, or when over a fifth of them are unclear', () => {
  const poses = rep(), hide = keep => poses.map((p, i) => keep(i) ? p : {...p, visibility: 0.2});
  assert.equal(run(hide(i => i < 40 || i > 50))[0].clear, false);
  assert.equal(run(hide(i => i % 3))[0].clear, false);
  assert.equal(run(hide(i => i % 8))[0].clear, true);
});
test('without a baseline, lean is allowed to 50 degrees and the heel reading to 15%', () => {
  const lean = deg => run(rep({bottom: {thigh: 0, shin: 60, lean: deg}}))[0].flags.includes('forward');
  assert.deepEqual([lean(47), lean(53)], [false, true]);
  const heel = up => run(rep({during: ({k}) => ({heelDrift: k * up})}))[0].flags.includes('heel');
  assert.deepEqual([heel(0.12), heel(0.18)], [false, true]);
});
test('holding a quarter squat with a slightly bent stance does not run up reps', () => {
  const bent = {thigh: 73, shin: 80, lean: 6}, frame = (pose, t) => ({t, ...measure(person(pose), ASPECT, 'left')});
  const counter = createCounter(makeStance([frame(bent, 0)]));
  const reps = Array.from({length: 90}, (_, i) => counter.push(frame({...bent, thigh: 59}, i / FPS))).filter(Boolean);
  assert.equal(reps.length, 0);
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
  assert.deepEqual(failing(person(), {...calm, pitchDeg: 30}), ['level']);
  assert.deepEqual(failing(person(), {brightness: null, rollDeg: null, pitchDeg: null}), []);
  assert.equal(failing(null)[0], 'body');
});
test('setup says when the phone angle was never measured', () => {
  const level = env => checkSetup(person(), ASPECT, env).find(c => c.id === 'level');
  assert.equal(level(calm).measured, true);
  assert.equal(level({...calm, rollDeg: null, pitchDeg: null}).measured, false);
});
test('picks the side nearer the camera', () => assert.equal(nearSide(person()), 'left'));
test('every line shown during a set is short enough to be large', () => {
  const lines = [...RULES, ruleById('unclear'), ...checkSetup(person(), ASPECT, calm)].map(x => x.short);
  assert.ok(lines.every(s => s && s.length <= 5), lines.join());
});
