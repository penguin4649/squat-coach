// Real people, as the real pose model saw them. Where each file in test-data/ comes from: test-data/README.md
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {measure, checkSetup, makeStance, createCounter, makeSettings, makeBaseline} from './squat.js';

function load(name, side) {
  const {fps, aspect, points, frames} = JSON.parse(readFileSync(new URL(`test-data/${name}.json`, import.meta.url)));
  const pictures = frames.map(f => {
    const all = Array.from({length: 33}, () => ({x: 0, y: 0, visibility: 0}));
    points.forEach((p, i) => { all[p] = {x: f[i * 3] / 1e4, y: f[i * 3 + 1] / 1e4, visibility: f[i * 3 + 2] / 1e4}; });
    return all;
  });
  const frame = pictures.map(p => measure(p, aspect, side));
  const firstDip = frame.findIndex(m => m.thighDeg < 60);
  return {fps, aspect, pictures, frames: frame, standing: frame.slice(0, firstDip).filter(m => m.thighDeg > 80)};
}
// A camera angle moves every balance reading of a person by about the same amount.
const shifted = (person, by) => ({...person, frames: person.frames.map(m => ({...m, balancePct: m.balancePct + by})), standing: person.standing.map(m => ({...m, balancePct: m.balancePct + by}))});
function run({fps, frames, standing}, settings = makeSettings()) {
  const counter = createCounter(makeStance(standing), settings);
  return frames.map((m, i) => counter.push({t: i / fps, ...m})).filter(Boolean);
}
const flags = reps => reps.map(r => r.flags.join());

const livingRoom = load('living-room-7-reps', 'left');
const people = [['living room', livingRoom, 7], ['studio', load('studio-4-reps', 'left'), 4], ['gym, upright phone', load('gym-upright-phone-2-reps', 'right'), 2]];
for (const [name, person, count] of people) test(`${name}: counts ${count} good reps and flags none`, () => {
  assert.deepEqual(flags(run(person)), Array(count).fill(''));
});
test('setup accepts each of them while they stand sideways', () => {
  for (const [name, {pictures, frames, aspect}] of people) {
    const standing = pictures.filter((_, i) => frames[i].thighDeg > 80);
    const passed = standing.filter(p => checkSetup(p, aspect, {brightness: null, rollDeg: null, pitchDeg: null}).every(c => c.ok));
    assert.ok(passed.length > standing.length * 0.95, `${name}: ${passed.length} of ${standing.length}`);
  }
});

test('own baseline never flags the same good reps, whatever the camera angle does to the balance reading', () => {
  for (const by of [-14, -8, 0, 15, 25]) {
    const person = shifted(livingRoom, by);
    assert.deepEqual(flags(run(person, makeSettings(10, makeBaseline(run(person))))), Array(7).fill(''), `shift ${by}`);
  }
});
test('one picture that looks like standing at the bottom does not split a rep', () => {
  const lowest = livingRoom.frames.findIndex(m => m.thighDeg < 0), frames = [...livingRoom.frames];
  frames[lowest] = {...frames[lowest], thighDeg: 86};
  assert.equal(run({...livingRoom, frames}).length, 7);
});
test('one wild heel point as a rep ends does not drop the rep', () => {
  const bottom = livingRoom.frames.findIndex(m => m.thighDeg < 0), end = livingRoom.frames.findIndex((m, i) => i > bottom && m.thighDeg > 75);
  for (const i of [end, end + 1]) {
    const frames = [...livingRoom.frames];
    frames[i] = {...frames[i], heelX: frames[i].heelX + frames[i].shank};
    assert.equal(run({...livingRoom, frames}).length, 7);
  }
});

// Each descent is played down to a chosen thigh angle, then backwards, so every picture is a real one.
function cutShort(person, thighDeg) {
  const frames = []; let armed = true;
  for (const [i, m] of person.frames.entries()) {
    if (m.thighDeg > 80) armed = true;
    if (!armed) continue;
    frames.push(m);
    if (m.thighDeg > thighDeg) continue;
    const top = person.frames.slice(0, i).findLastIndex(x => x.thighDeg > 80);
    frames.push(...person.frames.slice(top, i).reverse()); armed = false;
  }
  return {...person, frames};
}
test('real descents stopped halfway are all counted and called shallow', () => {
  const reps = run(cutShort(livingRoom, 35));
  assert.equal(reps.length, 7);
  assert.ok(reps.every(r => r.flags.includes('shallow')), String(flags(reps))); // the cut has no slowing down, so "fast" may show too
});
test('real descents played three times as fast are called too fast', () => {
  const frames = livingRoom.frames.filter((m, i, all) => i % 3 === 0 || all[Math.min(i + 3, all.length - 1)].thighDeg > m.thighDeg);
  const reps = run({...livingRoom, frames});
  assert.equal(reps.length, 7);
  assert.ok(reps.every(r => r.flags.includes('fast')), String(flags(reps)));
});
test('with a baseline, raised heels are caught and the same person flat-footed is not', () => {
  const settings = makeSettings(10, makeBaseline(run(livingRoom)));
  assert.deepEqual(flags(run(livingRoom, settings)), Array(7).fill(''));
  const lifted = run(load('living-room-heels-raised-2-reps', 'left'), settings);
  assert.equal(lifted.length, 2);
  assert.ok(lifted.every(r => r.flags.includes('heel')), String(flags(lifted)));
});
