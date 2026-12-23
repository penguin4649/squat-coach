// Run: node --test. Each exercise's own example poses stand in for a person doing it right.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EXERCISES, exerciseById, example} from './exercises.js';
import {ASPECT, FPS, points, rep, still, times} from './tools/person.mjs';

const calm = {brightness: 120, rollDeg: 0, pitchDeg: 0};
const CYCLES = EXERCISES.filter(e => e.kind === 'cycle');
function begin(ex, view = {}, settings = ex.settings(10, null)) {
  const see = pose => pose ? ex.look(points(ex, pose, view), ASPECT, 'left') : {seen: false}, stance = ex.stance(still(ex, 1.5).map(see));
  return {see, stance, counter: ex.counter(stance, settings)};
}
// After the last pose the person holds still, where a rep was left or at the start position.
function run(ex, poses, {settings = ex.settings(10, null), ...view} = {}) {
  const {see, stance, counter} = begin(ex, view, settings);
  return [...poses, ...Array(120).fill(poses.at(-1) ?? example(ex, 0))].map((p, i) => { const m = see(p); return counter.push(m.seen && ex.inPlace(m, stance) ? {t: i / FPS, ...m} : {t: i / FPS, seen: false}); }).filter(Boolean);
}
const flags = reps => reps.map(r => r.flags);
const turnUpper = (p, by) => { // tips the trunk, with head and arms, about the hip
  const c = Math.cos(by * Math.PI / 180), s = Math.sin(by * Math.PI / 180), [hx, hy] = p.hip;
  return {...p, ...Object.fromEntries(['shoulder', 'elbow', 'wrist'].map(n => [n, [hx + (p[n][0] - hx) * c - (p[n][1] - hy) * s, hy + (p[n][0] - hx) * s + (p[n][1] - hy) * c]]))};
};
const shifted = (p, by) => Object.fromEntries(Object.entries(p).map(([n, [x, y]]) => [n, [x + by, y]]));
const lift = (p, name, by) => ({...p, [name]: [p[name][0], p[name][1] + by]});
// How to get each thing wrong. A joint that stops 8 degrees short of the limit: on the way out, or on the way back.
const HALF = {far: 0.4};
function shortOf(ex, id) {
  const rule = ex.rule(id), limit = rule.over === undefined ? rule.under - 8 : rule.over + 8, {see, stance} = begin(ex, {noise: 0});
  const signal = k => { const m = see(example(ex, k)); return ex.signal === 'dropPct' ? (1 - m.legHeight / stance.legHeight) * 100 : m[ex.signal]; };
  const ks = Array.from({length: 101}, (_, i) => i / 100), k = ks.reduce((a, b) => Math.abs(signal(b) - limit) < Math.abs(signal(a) - limit) ? b : a);
  return (signal(0) < limit) === (rule.over === undefined) ? {far: k} : {near: k};
}
const FAULTS = {
  shallow: ex => shortOf(ex, 'shallow'), short: ex => shortOf(ex, 'short'),
  fast: () => ({out: 0.4, back: 0.4}), sway: () => ({change: (p, k) => turnUpper(p, 28 * k)}), sag: () => ({change: p => lift(p, 'hip', -22)}), pike: () => ({change: p => lift(p, 'hip', 35)}),
  'knees-in': () => ({change: (p, k) => ({...p, knee: [p.knee[0] * (1 - 0.6 * k), p.knee[1]], knee2: [p.knee2[0] * (1 - 0.6 * k), p.knee2[1]]})}),
  uneven: () => ({change: (p, k) => lift(p, 'wrist', -25 * k)}), knees: () => ({change: (p, k) => ({...p, knee: [p.knee[0] + 55 * k, p.knee[1]]})}),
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
    const away = ex.stays.trunkDeg ? p => turnUpper(p, 65) : p => shifted(p, 220);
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
  for (const ex of CYCLES.filter(e => e.view === 'side')) {
    const {see, counter} = begin(ex), poses = [...times(4, () => rep(ex)), ...still(ex)];
    const guess = {kneeDeg: 5, hipDeg: 5, elbowDeg: 5}; // three pictures in a row, halfway out and halfway back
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
  for (const id of ['lat-pulldown', 'seated-row', 'chest-press', 'shoulder-press']) {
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
