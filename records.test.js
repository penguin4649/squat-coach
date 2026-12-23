import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeSettings} from './squat.js';
import {parseStore, emptyStore, withSet, withoutSet, baselineFrom, summarize, averageText, activeBaseline, report, claudePrompt} from './records.js';

const rep = (n, more = {}) => ({n, clear: true, depthDeg: 2, kneeDeg: 70, trunkLeanDeg: 40, heelLiftPct: 3, balancePct: 55, balanceFarPct: 60, hipsFirstDeg: 0, downSec: 1.5, upSec: 1.2, flags: [], ...more});
const unclear = n => ({n, clear: false, flags: ['unclear']});
const set = (id, reps) => ({id, sec: 30, reason: '手動結束', model: 'full', settings: makeSettings(), pictures: 900, clearPictures: 810, reps, trace: [87, 40, 'x']});
const five = [1, 2, 3, 4, 5].map(n => rep(n));

test('storage that is missing, damaged or from another version reads as empty', () => {
  for (const text of [null, '', '{', 'null', '[]', '{"set":{"reps":[]}}']) assert.deepEqual(parseStore(text), emptyStore());
});
test('a saved store reads back the same', () => {
  const store = {...withSet(emptyStore(), set(1, five)), baseline: baselineFrom(set(1, five)), facing: 'environment', depth: '30'};
  assert.deepEqual(parseStore(JSON.stringify(store)), store);
});
test('saving a set again after another rep replaces it, and sets stay newest first', () => {
  let store = withSet(withSet(emptyStore(), set(2, [rep(1)])), set(1, [rep(1)]));
  store = withSet(store, set(1, [rep(1), rep(2)]));
  assert.deepEqual(store.sets.map(s => [s.id, s.reps.length]), [[2, 1], [1, 2]]);
  const left = withoutSet({...store, baseline: {id: 2}}, 2);
  assert.deepEqual([left.sets.map(s => s.id), left.baseline], [[1], {id: 2}]);
});
test('only the newest 200 sets are kept', () => {
  let store = emptyStore();
  for (let id = 1; id <= 201; id++) store = withSet(store, set(id, [rep(1)]));
  assert.deepEqual([store.sets.length, store.sets[0].id, store.sets.at(-1).id], [200, 201, 2]);
});
test('a baseline takes the typical rep of a set with 5 good ones, and remembers which set', () => {
  assert.equal(baselineFrom(set(1, five.slice(1))), null);
  const b = baselineFrom(set(7, [...five, rep(6, {trunkLeanDeg: 70})]));
  assert.deepEqual([b.id, b.trunkLeanDeg], [7, 40]);
});
test('a baseline is not used with another model', () => {
  const store = {...emptyStore(), baseline: baselineFrom(set(1, five))};
  assert.equal(activeBaseline(store), store.baseline);
  assert.equal(activeBaseline({...store, model: 'heavy'}), null);
  assert.equal(activeBaseline(emptyStore()), null);
});
test('a summary counts good reps, ranks problems, and averages only what was seen clearly', () => {
  const s = summarize(set(1, [rep(1), rep(2, {depthDeg: 20, flags: ['shallow']}), rep(3, {depthDeg: 14, flags: ['forward', 'shallow']}), unclear(4)]));
  assert.deepEqual([s.count, s.good], [4, 1]);
  assert.deepEqual(s.problems[0], {id: 'shallow', label: '蹲不夠深', n: 2});
  assert.equal(averageText(s), '平均高於水平 12°，前傾 40°');
  assert.equal(averageText(summarize(set(1, [unclear(1)]))), '');
});
test('the report has a line per rep and the thigh trace', () => {
  const lines = report(set(1, [rep(1), unclear(2)])).split('\n');
  assert.match(lines.find(l => l.startsWith('1. ')), /OK.*膝角 70°.*腳跟 3\.0%/);
  assert.equal(lines.find(l => l.startsWith('2. ')), '2. 無法判斷｜');
  assert.match(lines.at(-1), /87 40 x$/);
  assert.match(lines[2], /沒有個人基準/);
  assert.match(report({...set(1, [rep(1)]), settings: makeSettings(10, baselineFrom(set(1, five)))}).split('\n')[2], /用個人基準/);
});
test('the text for Claude carries the 10 newest sets as numbers and forbids guessing', () => {
  const sets = Array.from({length: 12}, (_, i) => set(1e12 - i * 1e8, [rep(1, {depthDeg: 14.26, flags: ['shallow']}), unclear(2)]));
  const text = claudePrompt([set(2e12, []), ...sets]);
  assert.match(text, /不要推測哪塊肌肉/);
  const data = JSON.parse(text.split('\n').at(-1));
  assert.equal(data.sets.length, 10);
  assert.deepEqual(data.sets[0].reps, [{n: 1, depthDeg: 14, trunkLeanDeg: 40, balancePct: 55, downSec: 1.5, upSec: 1.2, flags: ['shallow']}, {n: 2, flags: ['unclear']}]);
});
