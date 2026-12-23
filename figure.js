// Draws a rep as a side-view stick figure, posed from the rep's own measured angles.
const SHIN = 100, THIGH = 100, TRUNK = 118, HEAD = 25, FOOT = {heel: 20, toe: 52, ankle: 16}; // drawing units, floor at y = 0, up is negative
const go = (from, deg, length) => ({x: from.x + length * Math.cos(deg * Math.PI / 180), y: from.y - length * Math.sin(deg * Math.PI / 180)});

export const STANDING = {depthDeg: 86, kneeDeg: 174, trunkLeanDeg: 5, heelLiftPct: 0, balancePct: 45};
export const PARALLEL = {depthDeg: 0, kneeDeg: 66, trunkLeanDeg: 36, heelLiftPct: 0, balancePct: 50};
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

// Styled by the page: .body .force .level .joint. dots marks hip, knee and ankle.
export function drawFigure(svg, rep, {dots = false} = {}) {
  const j = pose(rep), at = p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`, path = (name, ...points) => `<path class="${name}" d="M${points.map(at).join('L')}"/>`;
  svg.innerHTML = path('level', {x: -120, y: j.knee.y}, {x: 170, y: j.knee.y}) + path('body', j.shoulder, j.hand) + path('body', j.shoulder, j.hip, j.knee, j.ankle) + path('body', j.heel, j.toe)
    + `<circle class="head" cx="${j.head.x.toFixed(1)}" cy="${j.head.y.toFixed(1)}" r="${HEAD}"/>`
    + (dots ? [j.hip, j.knee, j.ankle].map(p => `<circle class="joint" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="13"/>`).join('')
      : path('force', j.balance, {x: j.balance.x, y: 0}) + `<circle class="force-top" cx="${j.balance.x.toFixed(1)}" cy="${j.balance.y.toFixed(1)}" r="13"/>`);
}
