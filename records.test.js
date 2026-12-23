import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeSettings} from './squat.js';
import {parseStore, emptyStore, withSet, withoutSet, baselineFrom, summarize, goodText, activeBaseline, report, repText, claudePrompt, wordsFor, whichText} from './records.js';
import {EXERCISES, exerciseById} from './exercises.js';

const rep = (n, more = {}) => ({n, clear: true, depthDeg: 2, kneeDeg: 70, trunkLeanDeg: 40, heelLiftPct: 3, balancePct: 55, balanceFarPct: 60, hipsFirstDeg: 0, downSec: 1.5, upSec: 1.2, flags: [], ...more});
const numbers = r => wordsFor(exerciseById('squat')).numbers(r);
const unclear = n => ({n, clear: false, flags: ['unclear']});
const set = (id, reps) => ({id, sec: 30, reason: '手動結束', model: 'full', settings: makeSettings(), pictures: 900, clearPictures: 810, reps, trace: [87, 40, 'x']});
const five = [1, 2, 3, 4, 5].map(n => rep(n));

test('storage that is missing, damaged or from another version reads as empty', () => {
  for (const text of [null, '', '{', 'null', '[]', '{"set":{"reps":[]}}']) assert.deepEqual(parseStore(text), emptyStore());
});
test('a saved store reads back the same', () => {
  const store = {...withSet(emptyStore(), set(1, five)), baselines: {squat: baselineFrom(set(1, five))}, exercise: 'leg-press', facing: 'environment', depth: '30'};
  assert.deepEqual(parseStore(JSON.stringify(store)), store);
});
test('what was saved when squats were the only exercise still opens, baseline included', () => {
  const baseline = baselineFrom(set(1, five)), store = parseStore(JSON.stringify({sets: [set(1, five)], baseline, facing: 'user', depth: '10', model: 'full'}));
  assert.deepEqual(store, {...emptyStore(), sets: [set(1, five)], baselines: {squat: baseline}});
  assert.equal(activeBaseline(store, 'squat').id, 1);
});
test('saving a set again after another rep replaces it, and sets stay newest first', () => {
  let store = withSet(withSet(emptyStore(), set(2, [rep(1)])), set(1, [rep(1)]));
  store = withSet(store, set(1, [rep(1), rep(2)]));
  assert.deepEqual(store.sets.map(s => [s.id, s.reps.length]), [[2, 1], [1, 2]]);
  const left = withoutSet({...store, baselines: {squat: {id: 2}}}, 2);
  assert.deepEqual([left.sets.map(s => s.id), left.baselines], [[1], {squat: {id: 2}}]);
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
  const store = {...emptyStore(), baselines: {squat: baselineFrom(set(1, five))}};
  assert.equal(activeBaseline(store, 'squat'), store.baselines.squat);
  assert.equal(activeBaseline({...store, model: 'heavy'}, 'squat'), null);
  assert.equal(activeBaseline(store, 'leg-press'), null);
  assert.equal(activeBaseline(emptyStore(), 'squat'), null);
});
test('a summary counts good reps, ranks problems, and averages only what was seen clearly', () => {
  const s = summarize(set(1, [rep(1), rep(2, {depthDeg: 20, flags: ['shallow']}), rep(3, {depthDeg: 14, flags: ['forward', 'shallow']}), unclear(4)]));
  assert.deepEqual([s.count, s.good], [4, 1]);
  assert.deepEqual(s.problems[0], {id: 'shallow', label: '蹲不夠深', n: 2});
  assert.equal(s.average, '平均高於水平 12°，前傾 40°');
  assert.equal(summarize(set(1, [unclear(1)])).average, '');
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
test('a set without a good rep never sounds like praise', () => {
  const bad = n => rep(n, {flags: ['heel']}), text = reps => goodText(summarize({reps}));
  assert.equal(text([rep(1), bad(2)]), '1 下沒有明顯問題');
  assert.equal(text([bad(1), bad(2)]), '每下都有問題');
  assert.equal(text([unclear(1)]), '都看不清楚');
  assert.equal(text([bad(1), unclear(2)]), '每下都有問題或看不清楚');
});
test('each flag marks the number that was judged, and nothing else', () => {
  const marked = (flags, more) => numbers(rep(1, {flags, ...more})).filter(r => r.bad).map(r => `${r.name} ${r.value}`);
  assert.deepEqual(marked([]), []);
  assert.deepEqual(marked(['balance'], {balancePct: 48, balanceFarPct: 92}), ['重心最偏 92%']);
  assert.deepEqual(marked(['hips-first'], {hipsFirstDeg: 14}), ['起身多前傾 14°']);
  assert.deepEqual(marked(['heel'], {heelLiftPct: 22}), ['腳跟抬高 22%']);
  assert.deepEqual(marked(['shallow'], {depthDeg: 1.4}), ['深度 高於水平 1.4°']); // the target can be level itself
  assert.deepEqual(marked(['forward', 'shallow', 'fast'], {trunkLeanDeg: 62, depthDeg: 18, downSec: 0.6}), ['深度 高於水平 18°', '前傾 62°', '下蹲 0.6 秒']);
});

// A plausible clear rep of any exercise: every number the rules or the screen use.
const anyRep = (ex, n, more = {}) => ex.kind === 'squat' ? rep(n, more) : {...unclear(n), clear: true, flags: [], downSec: 1.5, upSec: 1.2, ...Object.fromEntries([...ex.rules.map(r => r.key), ...Object.keys(ex.numbers)].filter(k => !k.endsWith('Sec')).map(k => [k, 90])), ...ex.hold && {sec: 10}, ...more};
const anySet = (ex, id, reps) => ({...set(id, reps), exercise: ex.id, settings: ex.settings(10, null)});
test('every exercise can be put into words, with nothing missing', () => {
  for (const ex of EXERCISES) {
    const reps = [anyRep(ex, 1), ...ex.rules.map((r, i) => anyRep(ex, i + 2, {flags: [r.id]})), ...ex.hold ? [] : [unclear(20)]], s = anySet(ex, 1e12, reps), w = wordsFor(ex);
    const texts = [summarize(s).average || '計時沒有平均', report(s), claudePrompt([s]), w.baseline(ex.baseline(five.map((_, i) => anyRep(ex, i)))), w.legend, w.spoken(reps[0]), ...reps.map(r => repText(r, ex)), JSON.stringify(reps.slice(0, -1).map(w.numbers))];
    for (const text of texts) { assert.ok(text.length > 3, ex.id); assert.doesNotMatch(text, /undefined|NaN|null|\[object/, ex.id); }
    for (const r of ex.rules) assert.equal(w.numbers(anyRep(ex, 1, {flags: [r.id]})).filter(x => x.bad).length, 1, `${ex.id} ${r.id}`);
    for (const v of [w.bar(reps[0]), w.target(s.settings) ?? 50]) assert.ok(v >= 8 && v <= 100, ex.id);
  }
});
test('a set that cannot be read is left out, the others stay', () => {
  const press = exerciseById('leg-press'), good = [set(3, five), anySet(press, 2, [anyRep(press, 1)])];
  const sets = [good[0], null, {id: 9}, {...set(8, five), exercise: 'gone'}, set(7, [rep(1, {flags: ['gone']})]), set(6, [null]), good[1]];
  assert.deepEqual(parseStore(JSON.stringify({sets, exercise: 'gone'})), {...emptyStore(), sets: good, unread: [sets[2], sets[3], sets[4], sets[5]]});
});
test('Claude gets every number a rule was judged by', () => {
  for (const ex of EXERCISES.filter(e => e.kind === 'cycle')) {
    const [r] = JSON.parse(claudePrompt([anySet(ex, 1e12, [anyRep(ex, 1)])]).split('\n').at(-1)).sets[0].reps;
    for (const {key} of ex.rules) assert.ok(key in r, `${ex.id} ${key}`);
  }
});
test('Claude only gets earlier sets of the same exercise', () => {
  const press = exerciseById('leg-press'), text = claudePrompt([anySet(press, 3e12, [anyRep(press, 1)]), set(2e12, five), anySet(press, 1e12, [anyRep(press, 1)])]);
  const data = JSON.parse(text.split('\n').at(-1));
  assert.deepEqual([data.exercise, data.sets.length], ['leg-press', 2]);
  assert.match(text, /^我在練腿推/); assert.doesNotMatch(text, /深蹲/);
});
test('a plank is reported in seconds', () => {
  const ex = exerciseById('plank'), s = anySet(ex, 1e12, [anyRep(ex, 1), anyRep(ex, 2, {flags: ['sag']}), anyRep(ex, 3, {sec: 7})]), sum = summarize(s);
  assert.deepEqual([sum.count, sum.good, sum.per, goodText(sum)], [27, 17, '秒', '17 秒沒有明顯問題']); assert.deepEqual(sum.problems, [{id: 'sag', label: '腰往下掉', n: 10}]);
  assert.equal(whichText(s.reps[2], ex), '第 21 到 27 秒');
  assert.doesNotMatch(report(s) + claudePrompt([s]), /downSec|undefined|NaN/);
});
