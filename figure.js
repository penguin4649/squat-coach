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

// ---- Any exercise, from joint positions (exercises.js examples, or a rep's own pose) ----
const SMALLEST = 230; // a narrow pose is not blown up beyond this width
const LIMBS = [['shoulder', 'elbow', 'wrist'], ['shoulder', 'hip', 'knee', 'ankle', 'toe']];
const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
// Every stroke of a body seen from the side or, when it has a second half, from the front. The head sits on the neck, in line with the trunk. A limb ends where its joints were not seen.
function strokes(p) {
  const two = !!p.shoulder2 && !!p.hip2, limb = (names, mark = '') => { const points = names.map(n => p[n + mark]), gone = points.indexOf(undefined); return gone < 0 ? points : points.slice(0, gone); };
  const neck = two ? middle(p.shoulder, p.shoulder2) : p.shoulder, hips = two ? middle(p.hip, p.hip2) : p.hip;
  const long = Math.hypot(neck[0] - hips[0], neck[1] - hips[1]) || 1, reach = 20 + HEAD * 0.9;
  const lines = LIMBS.map(names => limb(names));
  return {
    lines: two ? [...lines, ...LIMBS.map(names => limb(names, '2')), [p.shoulder, p.shoulder2], [p.hip, p.hip2]] : p.knee2 ? [...lines, [p.hip, p.knee2, p.ankle2]] : lines,
    head: [neck[0] + (neck[0] - hips[0]) / long * reach, neck[1] + (neck[1] - hips[1]) / long * reach],
  };
}
// The inside of an <svg>, and the viewBox that fits every pose in `fit`. ghost: a second pose drawn faintly behind. pads: the machine, as lines [x1, y1, x2, y2].
export function body(p, {ghost = null, pads = [], plate = false, fit = [p, ghost]} = {}) {
  const at = ([x, y]) => `${x.toFixed(1)} ${(-y).toFixed(1)}`, path = (name, points) => `<path class="${name}" d="M${points.map(at).join('L')}"/>`;
  const dot = (name, [x, y], r) => `<circle class="${name}" cx="${x.toFixed(1)}" cy="${(-y).toFixed(1)}" r="${r}"/>`;
  const one = (pose, name) => { const s = strokes(pose); return s.lines.map(l => path(name, l)).join('') + dot(`head ${name}`, s.head, HEAD * 0.9); };
  const all = [...fit.filter(Boolean).flatMap(pose => { const s = strokes(pose); return [...s.lines.flat(), [s.head[0] - HEAD, s.head[1] - HEAD], [s.head[0] + HEAD, s.head[1] + HEAD]]; }), ...pads.flatMap(([a, b, c, d]) => [[a, b], [c, d]])];
  const xs = all.map(q => q[0]), ys = all.map(q => -q[1]), left = Math.min(...xs) - 14, top = Math.min(...ys) - 14, wide = Math.max(...xs) + 14 - left, high = Math.max(...ys) + 14 - top;
  return {
    viewBox: [left - Math.max(0, SMALLEST - wide) / 2, top, Math.max(SMALLEST, wide), high].map(v => v.toFixed(0)).join(' '),
    inside: pads.map(([a, b, c, d]) => path('pad', [[a, b], [c, d]])).join('') + (ghost ? `<g class="ghost">${one(ghost, 'body')}</g>` : '') + (plate ? dot('plate', p.wrist, 34) : '') + one(p, 'body'),
  };
}
