import test from 'node:test';
import assert from 'node:assert/strict';
import {pose, STANDING, PARALLEL} from './figure.js';
import {kneeAngle} from './check.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);
const deg = (from, to) => Math.atan2(from.y - to.y, to.x - from.x) * 180 / Math.PI; // 0 to the right, 90 straight up

test('the figure is drawn at the measured angles', () => {
  for (const rep of [STANDING, PARALLEL, {depthDeg: 18, kneeDeg: 82, trunkLeanDeg: 47, heelLiftPct: 18, balancePct: 80}, {...PARALLEL, depthDeg: -15, kneeDeg: 45}]) {
    const j = pose(rep);
    near(180 - deg(j.knee, j.hip) - rep.depthDeg - (deg(j.knee, j.hip) < 0 ? 360 : 0), 0);
    near(kneeAngle(j.hip, j.knee, j.ankle), rep.kneeDeg);
    near(90 - deg(j.hip, j.shoulder), rep.trunkLeanDeg);
    near((j.balance.x - j.heel.x) / (j.toe.x - j.heel.x) * 100, rep.balancePct);
  }
});
test('only a lifted heel leaves the floor', () => {
  near(pose(PARALLEL).heel.y, 0); near(pose({...PARALLEL, heelLiftPct: -3}).heel.y, 0);
  near(pose({...PARALLEL, heelLiftPct: 18}).heel.y, -18); near(pose({...PARALLEL, heelLiftPct: 18}).toe.y, 0);
});
