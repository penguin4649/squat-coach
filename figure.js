// Draws a rep as a side-view stick figure, posed from the rep's own measured angles.
const SHIN = 100, THIGH = 100, TRUNK = 118, HEAD = 25, FOOT = {heel: 20, toe: 52, ankle: 16}; // drawing units, floor at y = 0, up is negative
const go = (from, deg, length) => ({x: from.x + length * Math.cos(deg * Math.PI / 180), y: from.y - length * Math.sin(deg * Math.PI / 180)});

export const STANDING = {depthDeg: 86, kneeDeg: 174, trunkLeanDeg: 5, heelLiftPct: 0, balancePct: 45};
export const PARALLEL = {depthDeg: 0, kneeDeg: 66, trunkLeanDeg: 36, heelLiftPct: 0, balancePct: 50};
// What to draw for a judged rep. Flat feet read as slightly lifted, so the heel only leaves the floor when that was flagged.
export const drawn = r => ({...r, heelLiftPct: r.flags.includes('heel') ? r.heelLiftPct : 0, balancePct: r.flags.includes('balance') ? r.balanceFarPct : r.balancePct});
export const between = (a, b, k) => Object.fromEntries(Object.keys(a).map(key => [key, a[key] + (b[key] - a[key]) * k]));

// Joint positions, facing right, toe planted.
export function pose({depthDeg, kneeDeg, trunkLeanDeg, heelLiftPct, balancePct}) {
  const toe = {x: FOOT.toe, y: 0}, up = Math.max(0, heelLiftPct) / 100 * SHIN, length = FOOT.toe + FOOT.heel;
  const tilt = Math.asin(Math.min(1, up / length)) * 180 / Math.PI;
  const heel = go(toe, 180 - tilt, length), ankle = go(go(toe, 180 - tilt, FOOT.toe), 90 - tilt, FOOT.ankle);
  const thigh = 180 - depthDeg, knee = go(ankle, thigh + kneeDeg - 180, SHIN), hip = go(knee, thigh, THIGH);
  const shoulder = go(hip, 90 - trunkLeanDeg, TRUNK), head = go(shoulder, 90 - trunkLeanDeg * 0.6, 20 + HEAD);
  const hand = go(shoulder, -12, 88);
  const balance = {x: heel.x + (toe.x - heel.x) * balancePct / 100, y: (hip.y + shoulder.y) / 2};
  return {toe, heel, ankle, knee, hip, shoulder, head, hand, balance};
}

// The inside of an <svg>. Styled by the page: .body .head .force .force-top .level .joint. dots marks hip, knee and ankle in place of the balance line.
export function figure(rep, {dots = false} = {}) {
  const j = pose(rep), at = p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`, path = (name, ...points) => `<path class="${name}" d="M${points.map(at).join('L')}"/>`;
  const dot = (name, p, r) => `<circle class="${name}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}"/>`;
  return path('level', {x: -120, y: j.knee.y}, {x: 170, y: j.knee.y}) + path('body', j.shoulder, j.hand) + path('body', j.shoulder, j.hip, j.knee, j.ankle) + path('body', j.heel, j.toe) + dot('head', j.head, HEAD)
    + (dots ? [j.hip, j.knee, j.ankle].map(p => dot('joint', p, 13)).join('') : path('force', j.balance, {x: j.balance.x, y: 0}) + dot('force-top', j.balance, 13));
}
