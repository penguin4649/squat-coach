// Run: node --test. Each exercise's own example poses stand in for a person doing it right.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EXERCISES, exerciseById, example} from './exercises.js';
import {signalOf} from './cycle.js';
import {ASPECT, FPS, points, rep, still, times} from './tools/person.mjs';

const calm = {brightness: 120, rollDeg: 0, pitchDeg: 0};
const CYCLES = EXERCISES.filter(e => e.kind === 'cycle' && !e.hold), PLANK = exerciseById('plank');
function begin(ex, view = {}, settings = ex.settings(10, null)) {
  const see = pose => pose ? ex.look(points(ex, pose, view), ASPECT, 'left') : {seen: false}, stance = ex.stance(still(ex, 1.5).map(see));
  return {see, stance, counter: ex.counter(stance, settings)};
}
// After the last pose the person holds still, where a rep was left or at the start position.
function run(ex, poses, {settings = ex.settings(10, null), ...view} = {}) {
  const {see, stance, counter} = begin(ex, view, settings);
  return [...poses, ...Array(180).fill(poses.at(-1) ?? example(ex, 0))].map((p, i) => { const m = see(p); return counter.push(m.seen && ex.inPlace(m, stance) ? {t: i / FPS, ...m} : {t: i / FPS, seen: false}); }).filter(Boolean);
}
const flags = reps => reps.map(r => r.flags);
const turnUpper = (p, by) => { // tips the trunk, with head and arms, about the hip
  const c = Math.cos(by * Math.PI / 180), s = Math.sin(by * Math.PI / 180), [hx, hy] = p.hip;
  return {...p, ...Object.fromEntries(['shoulder', 'elbow', 'wrist'].map(n => [n, [hx + (p[n][0] - hx) * c - (p[n][1] - hy) * s, hy + (p[n][0] - hx) * s + (p[n][1] - hy) * c]]))};
};
const shifted = (p, by) => Object.fromEntries(Object.entries(p).map(([n, [x, y]]) => [n, [x + by, y]]));
const lift = (p, name, by) => ({...p, [name]: [p[name][0], p[name][1] + by]});
// How to get each thing wrong. A joint that stops a little short of the limit: on the way out, or on the way back.
const HALF = {far: 0.4};
function shortOf(ex, id) {
  const rule = ex.rule(id), by = Math.min(8, ex.swing / 4), limit = rule.over === undefined ? rule.under - by : rule.over + by, {see, stance} = begin(ex, {noise: 0});
  const signal = k => signalOf(ex, stance)(see(example(ex, k)));
  const ks = Array.from({length: 101}, (_, i) => i / 100), k = ks.reduce((a, b) => Math.abs(signal(b) - limit) < Math.abs(signal(a) - limit) ? b : a);
  return (signal(0) < limit) === (rule.over === undefined) ? {far: k} : {near: k};
}
const FAULTS = {
  shallow: ex => shortOf(ex, 'shallow'), short: ex => shortOf(ex, 'short'),
  fast: () => ({out: 0.4, back: 0.4}), sway: ex => ({change: (p, k) => turnUpper(p, Math.max(28, ex.rule('sway').over + 6) * k)}), forward: () => ({change: (p, k) => turnUpper(p, -42 * k)}), high: () => ({far: 2.2}),
  drift: ex => ({change: (p, k) => { const c = Math.cos(k), s = Math.sin(k), [x, y] = p.shoulder; return {...p, ...Object.fromEntries(['elbow', 'wrist'].map(n => [n, [x + (p[n][0] - x) * c - (p[n][1] - y) * s, y + (p[n][0] - x) * s + (p[n][1] - y) * c]]))}; }}), sag: () => ({change: p => lift(p, 'hip', -22)}), pike: () => ({change: p => lift(p, 'hip', 35)}),
  'knees-in': () => ({change: (p, k) => ({...p, knee: [p.knee[0] * (1 - 0.6 * k), p.knee[1]], knee2: [p.knee2[0] * (1 - 0.6 * k), p.knee2[1]]})}),
  uneven: ex => ({change: (p, k) => lift(p, 'wrist', -(ex.rule('uneven').over * 0.68 + 5) * k)}), knees: () => ({change: (p, k) => ({...p, knee: [p.knee[0] + 55 * k, p.knee[1]]})}),
  'hips-first': () => ({change: (p, k) => turnUpper({...p, hip: [p.hip[0] + 15 * Math.sin(Math.PI * k), p.hip[1] + 25 * Math.sin(Math.PI * k)], shoulder: [p.shoulder[0] + 15 * Math.sin(Math.PI * k), p.shoulder[1] + 25 * Math.sin(Math.PI * k)]}, -50 * Math.sin(Math.PI * k))}),
};
const clean = n => Array.from({length: n}, () => []);

for (const ex of CYCLES) {
  test(`${ex.name}: counts 12 good reps, facing either way, and flags none`, () => {
    for (const facing of [1, -1]) assert.deepEqual(flags(run(ex, times(12, () => rep(ex)), {facing})), clean(12));
  });
  test(`${ex.name}: counts at 9 pictures per second and with shaky points`, () => {
    const every = (a, n) => a.filter((_, i) => i % n === 0), {see, counter} = begin(ex, {noise: 0.008});
    assert.equal(every([...times(8, () => rep(ex)), ...still(ex, 1.5)], 3).map((p, i) => counter.push({t: i * 3 / FPS, ...see(p)})).filter(Boolean).length, 8);
  });
  for (const {id, label} of ex.rules) test(`${ex.name}: ${label} is caught`, () => {
    const reps = run(ex, times(3, () => rep(ex, FAULTS[id](ex))));
    assert.equal(reps.length, 3);
    for (const r of reps) assert.ok(r.flags.includes(id), JSON.stringify(r));
  });
  test(`${ex.name}: 5 good reps make a baseline that the same reps pass and that catches a change`, () => {
    const baseline = ex.baseline(run(ex, times(5, () => rep(ex)))), settings = ex.settings(10, baseline);
    assert.equal(ex.baseline(run(ex, times(4, () => rep(ex)))), null);
    assert.deepEqual(flags(run(ex, times(5, () => rep(ex)), {settings})), clean(5));
    assert.ok(run(ex, times(2, () => rep(ex, HALF)), {settings}).every(r => r.flags.length));
  });
  if (ex.stays) test(`${ex.name}: getting up ends the set, moving normally does not`, () => {
    const {see, stance} = begin(ex), poses = rep(ex);
    assert.ok(poses.every(p => ex.inPlace(see(p), stance)));
    const away = ex.stays.trunkDeg ? p => turnUpper(p, Math.max(65, ex.stays.trunkDeg + 15)) : p => shifted(p, 220);
    assert.equal(ex.inPlace(see(away(poses[0])), stance), false);
  });
  test(`${ex.name}: the start position passes the setup check, the wrong view does not`, () => {
    const bad = (p, env = calm) => ex.check(p, ASPECT, env).filter(c => !c.ok).map(c => c.id);
    assert.deepEqual(bad(points(ex, example(ex, 0))), []);
    assert.ok(bad(null).includes('body'));
    assert.ok(bad(points(ex, example(ex, 0), {size: 0.07})).includes('near'));
    assert.ok(bad(points(ex, example(ex, 0), {hidden: [ex.needs[1]]})).includes('body'));
    assert.deepEqual(bad(points(ex, example(ex, 0)), {brightness: 20, rollDeg: 0, pitchDeg: 0}), ['light']);
  });
  test(`${ex.name}: small movements are not reps, hidden joints make a rep unclear`, () => {
    assert.equal(run(ex, times(5, () => rep(ex, {far: 0.05}))).length, 0);
    const poses = rep(ex); for (let i = 40; i < 70; i++) poses[i] = null;
    assert.deepEqual(flags(run(ex, poses)), [['unclear']]);
  });
  test(`${ex.name}: every rule has a short line that fits the screen`, () => {
    for (const r of [...ex.rules, ex.rule('unclear'), {short: ex.check(null, ASPECT, calm).at(-1).short}]) assert.ok(r.short.length <= 5, `${r.short} is ${r.short.length} long`);
  });
}

test('a joint that jumps somewhere impossible for a moment does not split a rep', () => {
  for (const ex of CYCLES.filter(e => e.view === 'side' || e.half)) {
    const {see, counter} = begin(ex), poses = [...times(4, () => rep(ex)), ...still(ex)];
    const guess = {kneeDeg: 5, hipDeg: 5, elbowDeg: 5, footDeg: 5, riseDeg: 90, shoulderY: 2}; // three pictures in a row, halfway out and halfway back
    const reps = poses.map((p, i) => counter.push({t: i / FPS, ...see(p), ...[40, 41, 42, 85, 86, 87].includes(i % 111) ? guess : {}})).filter(Boolean);
    assert.equal(reps.length, 4, ex.name);
  }
});
test('noise from a covered joint is not counted as quick reps', () => {
  for (const ex of CYCLES) {
    const {see, counter} = begin(ex), flutter = i => see(example(ex, 0.5 - 0.5 * Math.cos(2 * Math.PI * i / 13)));
    assert.equal(Array.from({length: 150}, (_, i) => counter.push({t: i / FPS, ...flutter(i)})).filter(Boolean).length, 0, ex.name);
  }
});
test('a rep that does not come all the way back is itself flagged, not the next one, also when it is the last', () => {
  for (const [id, rule] of [['hack-squat', 'short'], ['leg-extension', 'shallow'], ['leg-curl', 'short'], ['romanian-deadlift', 'short'], ['seated-row', 'short'], ['lat-pulldown', 'short'], ['bench-press', 'short'], ['push-up', 'short']]) {
    const ex = exerciseById(id), {near} = shortOf(ex, rule), whole = rep(ex, {rest: 0}), out = whole.length / 2;
    const half = whole.slice(0, out + 3), back = [...Array(46).keys()].map(i => example(ex, 1 - (1 - near) * (1 - Math.cos(Math.PI * i / 45)) / 2)), bad = [...half, ...back];
    const next = [...Array(45).keys()].map(i => example(ex, near + (1 - near) * (1 - Math.cos(Math.PI * i / 45)) / 2)); // goes out again from where it stopped
    assert.deepEqual(flags(run(ex, [...rep(ex), ...bad, ...next, ...whole.slice(out), ...rep(ex)])), [[], [rule], [], []], ex.name);
    assert.deepEqual(flags(run(ex, [...rep(ex), ...bad])), [[], [rule]], ex.name);
  }
});
test('a joint hidden for longer than two seconds makes the rep unclear, it does not drop it', () => {
  for (const ex of CYCLES) {
    const poses = rep(ex, {hold: 3}); for (let i = 62; i < 137; i++) poses[i] = null;
    assert.deepEqual(flags(run(ex, [...rep(ex), ...poses, ...rep(ex)])), [[], ['unclear'], []], ex.name);
  }
});
test('letting go of the handles to rest is not a rep', () => {
  for (const id of ['lat-pulldown', 'seated-row', 'chest-press', 'shoulder-press', 'chest-fly']) {
    const ex = exerciseById(id), start = example(ex, 0), hand = (dx, dy, ex1, ey1) => Object.fromEntries(Object.entries(start).map(([n, p]) => {
      const side = n.endsWith('2') ? -1 : 1, s = start[n.endsWith('2') ? 'shoulder2' : 'shoulder'];
      return [n, /^wrist/.test(n) ? [s[0] + dx * side, s[1] + dy] : /^elbow/.test(n) ? [s[0] + ex1 * side, s[1] + ey1] : p];
    }));
    const down = hand(8, -110, 4, -58), drink = hand(24, 10, 40, -40), go = (a, b, n = 30) => Array.from({length: n}, (_, i) => Object.fromEntries(Object.keys(a).map(k => [k, a[k].map((v, j) => v + (b[k][j] - v) * i / n)])));
    assert.equal(run(ex, [...times(5, () => rep(ex)), ...go(start, down), ...go(down, drink), ...go(drink, down), ...go(down, drink), ...go(drink, down), ...Array(45).fill(down)]).length, 5, ex.name);
  }
});
test('real reps are never thrown away: shallow ones first, or the body moved half a metre along during a push-up set', () => {
  for (const ex of CYCLES) assert.equal(run(ex, [...times(3, () => rep(ex, {far: 0.6})), ...times(5, () => rep(ex))]).length, 8, ex.name);
  const ex = exerciseById('push-up');
  assert.equal(run(ex, [...times(3, () => rep(ex)), ...Array(40).fill(null), ...times(4, () => rep(ex, {change: p => shifted(p, 90)}))]).length, 7);
});
test('a stop of a second and a half on the way back is still the same good rep', () => {
  for (const ex of CYCLES) {
    const whole = rep(ex, {rest: 0.3}), middle = 9 + 45 + 6 + 23, paused = [...whole.slice(0, middle), ...Array(45).fill(whole[middle]), ...whole.slice(middle)];
    assert.deepEqual(flags(run(ex, times(4, () => paused))), clean(4), ex.name);
  }
});
test('a set stopped right after the last rep still counts it', () => {
  for (const ex of CYCLES) {
    const {see, counter} = begin(ex), reps = times(3, () => rep(ex)).map((p, i) => counter.push({t: i / FPS, ...see(p)})).filter(Boolean);
    assert.equal(reps.length + (counter.finish() ? 1 : 0), 3, ex.name); assert.equal(counter.finish(), null);
  }
});
test('a plank is counted in seconds, and each ten of them are judged', () => {
  const hold = (sec, change = p => p) => Array.from({length: sec * FPS}, () => change(example(PLANK, 0))), low = p => lift(p, 'hip', -30), high = p => lift(p, 'hip', 40);
  const go = poses => { const {see, stance, counter} = begin(PLANK), parts = poses.map((p, i) => { const m = see(p); return counter.push({t: i / FPS, ...m, seen: m.seen && PLANK.inPlace(m, stance)}); }).filter(Boolean), last = counter.finish(); return last ? [...parts, last] : parts; };
  assert.deepEqual(go(hold(37)).map(r => [r.n, r.sec, r.flags.length]), [[1, 10, 0], [2, 10, 0], [3, 10, 0], [4, 7, 0]]);
  assert.deepEqual(flags(go([...hold(10), ...hold(10, low), ...hold(10, high), ...hold(5)])), [[], ['sag'], ['pike'], []]);
  assert.deepEqual(flags(go([...hold(4), ...hold(1, low), ...hold(4)])), [[]]); // a second is not a fault
  assert.equal(go([...hold(10), ...Array(4 * FPS).fill(null), ...hold(5)]).reduce((sum, r) => sum + r.sec, 0), 15); // nobody there: the clock stands still
  assert.deepEqual(go(hold(1.3)), []); // too short to judge
  const baseline = PLANK.baseline(go(hold(50))), {limits} = PLANK.settings(10, baseline);
  assert.ok(limits.sag <= 17 && limits.pike >= 14); assert.equal(PLANK.baseline(go(hold(40))), null);
});
test('a plank ends when the knees go down or the person gets up', () => {
  const {see, stance} = begin(PLANK, {noise: 0}), p = example(PLANK, 0);
  assert.ok(PLANK.inPlace(see(p), stance));
  for (const hip of [28, 34, 40, 46, 52]) for (const [kneeUp, ankleUp] of [[8, 8], [8, 16], [10, 22]]) { // thighs and shanks of the right length
    const knee = [-99 - Math.sqrt(86 ** 2 - (hip - kneeUp) ** 2), kneeUp], kneeling = {...p, hip: [-99, hip], knee, ankle: [knee[0] - Math.sqrt(84 ** 2 - (ankleUp - kneeUp) ** 2), ankleUp]};
    assert.equal(PLANK.inPlace(see(kneeling), stance), false, `${hip} ${ankleUp}`); assert.equal(PLANK.ready(see(kneeling)), false);
  }
  assert.equal(PLANK.inPlace(see(turnUpper(p, 50)), stance), false);
  assert.deepEqual(PLANK.check(points(PLANK, p), ASPECT, calm).filter(c => !c.ok).map(c => c.id), []);
});
// Someone who has not taken the start position yet must not be told to start.
test('the wrong posture does not pass the setup check', () => {
  const of = (id, k = 0) => example(exerciseById(id), k), standing = of('biceps-curl'), sitting = of('leg-extension'), lying = of('crunch'), front = of('lateral-raise');
  const belly = {...of('plank'), shoulder: [0, 14], elbow: [40, 4], wrist: [80, 0], hip: [-99, 12], knee: [-185, 8], ankle: [-267, 10]};
  const refused = {
    'split-squat': [sitting, lying], 'hip-thrust': [standing], 'hip-abduction': [front], 'hip-adduction': [front, of('squat-front')], 'calf-raise': [sitting, lying, of('plank'), of('squat', 1)],
    'pull-up': [front, of('pull-up', 1)], 'bent-row': [standing, sitting, lying], dip: [lying], 'chest-fly': [front, of('chest-fly', 1)], 'lateral-raise': [of('lateral-raise', 1)], 'biceps-curl': [of('biceps-curl', 1)],
    'triceps-pushdown': [standing, lying], crunch: [standing, sitting], 'sit-up': [standing, sitting], plank: [standing, sitting, lying, belly],
  };
  for (const [id, poses] of Object.entries(refused)) poses.forEach((p, i) => assert.ok(exerciseById(id).check(points(exerciseById(id), p), ASPECT, calm).some(c => !c.ok && c.id === 'ready'), `${id} ${i}`));
  const {see, stance} = begin(PLANK); assert.equal(PLANK.inPlace(see(belly), stance), false);
});
test('a start position a little short of the end does not spoil a baseline', () => {
  for (const [id, wait] of [['pull-up', 0.05], ['dip', 0.1], ['chest-fly', 0.2]]) {
    const ex = exerciseById(id), go = (start, near, settings) => { const {see, stance} = begin(ex), at = ex.stance(times(30, () => [example(ex, start)]).map(see)), counter = ex.counter(at, settings); return [...times(6, () => rep(ex, {near})), ...Array(60).fill(example(ex, near))].map((p, i) => counter.push({t: i / FPS, ...see(p)})).filter(Boolean); };
    const first = go(wait, 0, ex.settings(10, null)); assert.ok(first.every(r => r.leftPct >= 0), id);
    assert.deepEqual(flags(go(0, 0.06, ex.settings(10, ex.baseline(first)))), clean(6), id);
  }
});
test('hands that hold on may be covered during the set, not at the start', () => {
  for (const id of ['pull-up', 'dip']) {
    const ex = exerciseById(id), {see, stance, counter} = begin(ex), covered = pose => ex.look(points(ex, pose, {hidden: ['wrist', 'elbow']}), ASPECT, 'left');
    const reps = [...times(4, () => rep(ex)), ...still(ex)].map((p, i) => { const m = covered(p); return counter.push({t: i / FPS, ...m, seen: m.seen && ex.inPlace(m, stance)}); }).filter(Boolean);
    assert.deepEqual(flags(reps), clean(4), ex.name); assert.ok(see(example(ex, 0)).seen);
    assert.ok(ex.check(points(ex, example(ex, 0), {hidden: ['wrist']}), ASPECT, calm).some(c => !c.ok && c.id === 'ready'));
    const letGo = {...example(ex, 0), wrist: example(ex, 0).hip, wrist2: example(ex, 0).hip2}; if (id === 'pull-up') assert.equal(ex.inPlace(see(letGo), stance), false);
    const atHead = {...example(ex, 1), wrist: lift(example(ex, 1), 'shoulder', 20).shoulder}; if (id === 'pull-up') assert.ok(ex.inPlace(see(atHead), stance)); // a wrong guess at the top
  }
});
test('hips that sag only for a part of the push-up are caught', () => {
  const ex = exerciseById('push-up'), low = p => lift(p, 'hip', -26);
  assert.ok(run(ex, times(3, () => rep(ex, {rest: 2, change: (p, k) => k > 0.5 ? low(p) : p}))).every(r => r.flags.includes('sag')));
});
test('a deadlift put down with a flatter back than it was picked up with is not hips first', () => {
  const ex = exerciseById('deadlift'), down = turnUpper(lift(example(ex, 0), 'hip', 14), 14), start = example(ex, 0);
  const move = (a, b, n) => Array.from({length: n}, (_, i) => Object.fromEntries(Object.keys(a).map(k => [k, a[k].map((v, j) => v + (b[k][j] - v) * i / n)])));
  const one = [...move(start, example(ex, 1), 36), ...move(example(ex, 1), down, 40), ...move(down, start, 15), ...Array(12).fill(start)];
  assert.deepEqual(flags(run(ex, [...Array(15).fill(start), ...times(4, () => one)])), clean(4));
});
test('a baseline never flags a reading that is still nearer to it than to the starting limit', () => {
  for (const ex of CYCLES) {
    const baseline = ex.baseline(run(ex, times(5, () => rep(ex)))), {limits} = ex.settings(10, baseline);
    for (const r of ex.rules.filter(r => !r.fixed)) assert.ok(Math.abs(limits[r.id] - baseline[r.key]) >= Math.abs((r.over ?? r.under) - baseline[r.key]) / 2 - 1e-9, `${ex.name} ${r.label}`);
  }
});
test('the Smith squat starts with the feet in front of the bar', () => {
  const ex = exerciseById('smith-squat'), bad = p => ex.check(points(ex, p), ASPECT, calm).filter(c => !c.ok).map(c => c.id);
  for (const forward of [0, 22, 45, 60]) { const p = example(ex, 0); assert.deepEqual(bad({...p, ankle: [forward, 0], toe: [forward + 40, 0], knee: [forward / 2 + 3, 83]}), [], `${forward}`); }
  assert.ok(bad(example(ex, 1)).includes('upright'));
});
test('the picture of a rep leaves out joints the model did not see', () => {
  const ex = exerciseById('chest-press'), reps = run(ex, rep(ex), {hidden: ['knee', 'ankle', 'toe']});
  assert.deepEqual(Object.keys(reps[0].pose[0]).sort(), ['elbow', 'hip', 'shoulder', 'wrist']);
  assert.ok(reps[0].pose[1].wrist[0] > reps[0].pose[1].shoulder[0]); // still facing right
});
for (const ex of EXERCISES.filter(e => e.kind === 'squat')) test(`${ex.name}: counts 12 good reps and flags none`, () => {
  assert.deepEqual(flags(run(ex, times(12, () => rep(ex)))), clean(12));
  const {balance} = ex; assert.equal(ex.rules.some(r => r.id === 'balance'), balance);
});
test('all exercises have their own id, a group and a place for the phone', () => {
  assert.equal(new Set(EXERCISES.map(e => e.id)).size, EXERCISES.length);
  for (const e of EXERCISES) { assert.ok(e.name && e.group && e.place.includes('公尺')); assert.equal(exerciseById(e.id), e); }
  assert.equal(exerciseById('gone').id, 'squat');
});
