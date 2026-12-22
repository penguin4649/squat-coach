import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kneeAngle, cropRect, createFinder, summarise, report} from './check.js';

const near = (a, b, within = 0.01) => assert.ok(Math.abs(a - b) <= within, `${a} is not ${b}`);
const p = (x, y) => ({x, y});

test('knee angle: straight, right angle, folded, and the same facing either way', () => {
  near(kneeAngle(p(100, 100), p(100, 200), p(100, 300)), 180);
  near(kneeAngle(p(0, 200), p(100, 200), p(100, 300)), 90);
  near(kneeAngle(p(200, 200), p(100, 200), p(100, 300)), 90);
  near(kneeAngle(p(0, 300), p(100, 200), p(100, 300)), 45);
  near(kneeAngle(p(0, 100), p(100, 200), p(0, 300)), 90); // the two directions sit either side of 180
});

test('crop: margin of 0.45 of the long side, widened to the view, centred', () => {
  // 100 by 200 box, margin 90: 280 by 380. A square view needs 380 by 380, around the middle (450, 400).
  assert.deepEqual(cropRect([p(400, 300), p(500, 500)], 1000, 1000, 1), {x: 260, y: 210, w: 380, h: 380});
});
test('crop slides back inside the picture at a corner', () => {
  assert.deepEqual(cropRect([p(0, 800), p(100, 1000)], 1000, 1000, 1), {x: 0, y: 620, w: 380, h: 380});
});
test('crop is never larger than the picture', () => {
  assert.deepEqual(cropRect([p(10, 10), p(90, 190)], 100, 200, 2), {x: 0, y: 0, w: 100, h: 200});
});

const pairs = list => list.map(([manual, program]) => ({manual, program}));
test('summary: size of the miss, which way it leans, and a pass', () => {
  // Misses -4, +6, -8, -2, -12: sizes add to 32, signed to -20.
  const s = summarise(pairs([[64, 60], [60, 66], [70, 62], [61, 59], [72, 60]]));
  assert.deepEqual(s.rows.map(r => r.diff), [-4, 6, -8, -2, -12]);
  assert.deepEqual([s.meanAbs, s.meanSigned, s.verdict], [6.4, -4, 'pass']);
});
test('misses in opposite directions do not cancel out into a pass', () => {
  const s = summarise(pairs([[60, 80], [80, 60], [60, 80], [80, 60], [60, 80], [80, 60]]));
  assert.deepEqual([s.meanAbs, s.meanSigned, s.verdict], [20, 0, 'fail']);
});
test('exactly 10 passes, just above does not, and 4 reps decide nothing', () => {
  assert.equal(summarise(pairs(Array(5).fill([60, 70]))).verdict, 'pass');
  assert.equal(summarise(pairs([...Array(4).fill([60, 70]), [60, 71]])).verdict, 'fail');
  assert.equal(summarise(pairs(Array(4).fill([60, 60]))).verdict, 'too-few');
});
test('report', () => {
  const summary = summarise(pairs([[64, 60], [60, 66], [70, 62], [61, 59], [72, 60]]));
  assert.equal(report({at: '2026/12/22', sec: 13.6, model: 'heavy', summary}), `深蹲教練 角度比對 v1
時間：2026/12/22，影片 14 秒，精準模型，5 下
最低點膝角平均差 6.4°，程式平均量得偏彎 4.0°
結果：過關，標準是平均差 10° 以內
1. 手動 64°，程式 60°，差 −4°
2. 手動 60°，程式 66°，差 +6°
3. 手動 70°，程式 62°，差 −8°
4. 手動 61°，程式 59°，差 −2°
5. 手動 72°，程式 60°，差 −12°`);
});

// Real people, see test-data/README.md.
function load(name) {
  const {fps, aspect, points, frames} = JSON.parse(readFileSync(new URL(`test-data/${name}.json`, import.meta.url)));
  return {fps, aspect, pictures: frames.map(f => {
    const all = Array.from({length: 33}, () => ({x: 0, y: 0, visibility: 0}));
    points.forEach((n, i) => { all[n] = {x: f[i * 3] / 1e4, y: f[i * 3 + 1] / 1e4, visibility: f[i * 3 + 2] / 1e4}; });
    return all;
  })};
}
// Does what the page does with 'keep' and 'rep', keeping the picture's number instead of a copy.
function find({fps, aspect, pictures}) {
  const finder = createFinder(aspect), kept = [];
  let copy = null, stopped = false;
  pictures.forEach((points, i) => {
    if (stopped) return;
    const act = finder.push(i / fps, points);
    if (act === 'stop') stopped = true;
    if (act === 'keep') copy = i;
    if (act === 'rep') kept.push(copy);
  });
  return {finder, kept, stopped};
}
const waiting = (video, sec) => ({...video, pictures: [...Array(Math.round(sec * video.fps)).fill(video.pictures[0]), ...video.pictures]});
const livingRoom = load('living-room-7-reps');
const hipHeight = points => points[23].y; // y grows downwards

test('living room: 7 reps, each keeping a picture where the hip is at its lowest', () => {
  const video = waiting(livingRoom, 1), {finder, kept} = find(video);
  assert.equal(finder.problem(), null);
  assert.equal(finder.reps.length, 7);
  assert.equal(new Set(kept).size, 7);
  for (const i of kept) {
    const around = video.pictures.slice(Math.max(0, i - video.fps / 2), i + video.fps / 2).map(hipHeight);
    near(hipHeight(video.pictures[i]), Math.max(...around), 0.02);
  }
  finder.reps.forEach((r, n) => near(r.t, kept[n] / video.fps));
});
test('a dip that is not deep enough to be a rep is dropped and does not lend its picture to the next rep', () => {
  const video = waiting(livingRoom, 1), first = find(video).kept[0];
  const thighFlat = points => Math.abs(points[25].y - points[23].y) / Math.hypot((points[25].x - points[23].x) * video.aspect, points[25].y - points[23].y);
  const stop = video.pictures.findIndex((points, i) => i > video.fps && thighFlat(points) < 0.91); // sin 65 degrees
  assert.ok(stop > 0 && stop < first);
  const down = video.pictures.slice(video.fps, stop), dip = [...down, ...down.toReversed()];
  const {finder, kept} = find({...video, pictures: [...video.pictures.slice(0, video.fps), ...dip, ...video.pictures.slice(video.fps)]});
  assert.equal(finder.reps.length, 7);
  assert.equal(kept[0], first + dip.length);
});
test('says why there is nothing to compare', () => {
  const video = waiting(livingRoom, 1), bottom = video.pictures[find(video).kept[0]];
  assert.equal(find({...video, pictures: Array(60).fill(null)}).finder.problem(), 'nobody');
  assert.equal(find({...video, pictures: Array(60).fill(bottom)}).finder.problem(), 'no-stance');
  assert.equal(find({...video, pictures: Array(60).fill(video.pictures[0])}).finder.problem(), 'no-reps');
});
test('squatting with almost no standing first stops the video, even though there are pauses between reps', () => {
  const {finder, stopped} = find({...livingRoom, pictures: livingRoom.pictures.slice(8)});
  assert.equal(stopped, true);
  assert.equal(finder.problem(), 'no-stance');
});
test('an empty room before the person walks in is fine', () => {
  const video = waiting(livingRoom, 1);
  assert.equal(find({...video, pictures: [...Array(30).fill(null), ...video.pictures]}).finder.reps.length, 7);
});
