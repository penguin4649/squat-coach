// Counts and judges any exercise in which one joint goes out and comes back: presses, rows, curls, extensions, deadlifts.
// What differs per exercise is a row in exercises.js. No camera and no page here. Squats seen from the side have their own rules in squat.js.
import {held, median, seenEnough} from './squat.js';

const SIDES = {
  left: {ear: 7, shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31},
  right: {ear: 8, shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32},
};
const MIN_VISIBILITY = 0.5, HOLD = 0.1, KEPT = 0.4; // seconds a reading must last
const deg = rad => rad * 180 / Math.PI;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
const turn = d => ((d + 540) % 360) - 180; // to -180..180
const angle = (a, b, c) => Math.abs(turn(deg(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x))));

function jointsOf(points, aspect, side) {
  return Object.fromEntries(Object.entries(SIDES[side]).map(([name, i]) => [name, {x: points[i].x * aspect, y: points[i].y, v: points[i].visibility}]));
}
const visible = (j, needs, aspect) => needs.every(n => j[n].v >= MIN_VISIBILITY && j[n].y > 0 && j[n].y < 1 && j[n].x > 0 && j[n].x < aspect);

// The side with the best view of the joints this exercise is judged by.
export function clearerSide(points, needs) {
  const seen = side => needs.reduce((sum, n) => sum + points[SIDES[side][n]].visibility, 0);
  return seen('left') >= seen('right') ? 'left' : 'right';
}

// One picture. Lengths are in picture heights. From the side only the near half of the body is used, from the front both halves.
export function look(points, aspect, side, {needs, view, half}) {
  const joints = jointsOf(points, aspect, side), j = joints;
  const others = jointsOf(points, aspect, side === 'left' ? 'right' : 'left'), o = others;
  const trunk = dist(j.shoulder, j.hip);
  const common = {
    joints, trunk, hip: j.hip,
    kneeDeg: angle(j.hip, j.knee, j.ankle), hipDeg: angle(j.shoulder, j.hip, j.knee),
    trunkDeg: deg(Math.atan2(j.hip.y - j.shoulder.y, j.shoulder.x - j.hip.x)), // 90 upright, 0 or 180 lying
    footDeg: angle(j.knee, j.ankle, j.toe), // about 120 on a flat foot, more on tiptoe
    riseDeg: deg(Math.atan2(j.hip.y - j.ear.y, (j.hip.x - j.ear.x) * Math.sign(j.knee.x - j.hip.x || 1))), // 0 lying on the back, 90 sitting up
    breadth: (dist(j.shoulder, o.shoulder) + dist(j.hip, o.hip)) / 2 / trunk, // small from the side, large from the front
  };
  if (view === 'side' || half) {
    // How far the hip sits above (+) or below (-) the line from shoulder to ankle, as the bend it makes there.
    const along = (j.hip.x - j.shoulder.x) / ((j.ankle.x - j.shoulder.x) || 1e-6);
    const above = j.shoulder.y + (j.ankle.y - j.shoulder.y) * along > j.hip.y;
    return {
      ...common, seen: visible(j, needs, aspect), elbowDeg: angle(j.shoulder, j.elbow, j.wrist), armDeg: angle(j.hip, j.shoulder, j.elbow),
      shoulderY: j.shoulder.y, proppedPct: (j.elbow.y - j.shoulder.y) / trunk * 100, // how high the upper arms hold the chest
      knelt: common.kneeDeg < 168 && j.ankle.y - j.knee.y < 0.03 * trunk, // face down: on tiptoe the knees are higher than the ankles
      ...half && {far: o},
      lineDeg: (180 - angle(j.shoulder, j.hip, j.ankle)) * (above ? 1 : -1),
      leanDeg: Math.abs(90 - Math.abs(common.trunkDeg)), // 0 upright, 90 level
    };
  }
  const feet = mid(j.ankle, o.ankle), hips = mid(j.hip, o.hip), shoulders = dist(j.shoulder, o.shoulder);
  return {
    ...common, others, seen: visible(j, needs, aspect) && visible(o, needs, aspect), hip: hips,
    elbowDeg: (angle(j.shoulder, j.elbow, j.wrist) + angle(o.shoulder, o.elbow, o.wrist)) / 2,
    armDeg: (angle(j.hip, j.shoulder, j.elbow) + angle(o.hip, o.shoulder, o.elbow)) / 2,
    shoulderY: mid(j.shoulder, o.shoulder).y, handGap: dist(j.wrist, o.wrist) / shoulders, spreadPct: dist(j.knee, o.knee) / shoulders * 100,
    legHeight: feet.y - hips.y, thighShare: (mid(j.knee, o.knee).y - hips.y) / ((feet.y - hips.y) || 1e-6),
    kneeGapPct: dist(j.knee, o.knee) / dist(j.ankle, o.ankle) * 100,
    handsPct: Math.abs(j.wrist.y - o.wrist.y) / shoulders * 100,
  };
}

// Signals that say how much of a distance is gone, in percent of what it was at the start of the set.
// dropPct: hips to feet. closePct: from hand to hand. toHandsPct, below: from the shoulders up or down to the hands.
const SHRINKS = {dropPct: 'legHeight', closePct: 'handGap'};
// Where the hands or feet are: the near one from the side, the middle of both from the front.
const gripOf = (f, name) => f.others ? mid(f.joints[name], f.others[name]) : f.joints[name];
// How the person measures while holding the start position.
export function makeStance(frames) {
  const of = get => median(frames.map(get));
  return {...Object.fromEntries(['kneeDeg', 'hipDeg', 'elbowDeg', 'trunkDeg', 'leanDeg', 'trunk', 'shoulderY', ...Object.values(SHRINKS)].map(k => [k, of(f => f[k] ?? 0)])), ...Object.fromEntries([['hip', f => f.hip], ...['wrist', 'ankle'].map(n => [n, f => gripOf(f, n)])].map(([n, get]) => [n, {x: of(f => get(f).x), y: of(f => get(f).y)}]))};
}

// Got up, or let go and moved away. Machines keep the body in one place, so a set can end while the person is still in the picture.
export function inPlace(f, stance, {stays = {}}) {
  if (stays.trunkDeg && Math.abs(turn(f.trunkDeg - stance.trunkDeg)) > stays.trunkDeg) return false;
  if (f.hipDeg > stays.hipDeg || f.kneeDeg < stays.kneeDeg || (stays.offKnees && f.knelt)) return false;
  if (f.joints.elbow.v >= MIN_VISIBILITY && f.proppedPct < stays.proppedPct) return false;
  // At the top the model guesses the covered hands, but never as low as the shoulders were while hanging.
  if (stays.hanging && f.joints.wrist.v >= MIN_VISIBILITY && f.joints.wrist.y > stance.shoulderY) return false;
  const far = (a, b) => dist(a, b) / stance.trunk * 100;
  return !(far(f.hip, stance.hip) > stays.hipPct) && !(stays.handPct && f.joints.wrist.v >= MIN_VISIBILITY && far(gripOf(f, 'wrist'), stance.wrist) > stays.handPct) && !(stays.footPct && far(gripOf(f, 'ankle'), stance.ankle) > stays.footPct);
}

// The body as whole numbers for drawing: facing right, y up, trunk 100 long, the hip of the first pose at 0. Joints that were not seen are left out.
function poseOf(f, from, spec) {
  const clear = j => j.v >= MIN_VISIBILITY, [back, front] = [spec.faces, ['hip', 'knee'], ['shoulder', 'wrist']].find(pair => pair.every(n => clear(from.joints[n]))) ?? spec.faces;
  const flip = spec.view === 'side' && from.joints[front].x < from.joints[back].x ? -1 : 1;
  const at = p => [Math.round((p.x - from.hip.x) / from.trunk * 100 * flip), Math.round((from.hip.y - p.y) / from.trunk * 100)];
  const names = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'toe'];
  const half = (joints, mark) => names.filter(n => clear(joints[n])).map(n => [n + mark, at(joints[n])]);
  return Object.fromEntries([...half(f.joints, ''), ...f.others ?? f.far ? half(f.others ?? f.far, '2') : []]);
}

const most = (f, value) => held(f, value, HOLD), least = (f, value) => -held(f, x => -value(x), HOLD);
// Everything an exercise can be judged by. f: the pictures of one rep. low and top: the pictures at its two ends. moving: without the rest before the rep. lead: from a moment before the rep to its far end.
// The start side is read on the way back: how a rep began is how the one before it ended.
const signalMost = ({f, spec, stance, top, sign}) => most(sign < 0 ? f.filter(x => x.t >= top.t) : f, signalOf(spec, stance)), signalLeast = ({f, spec, stance, top, sign}) => least(sign > 0 ? f.filter(x => x.t >= top.t) : f, signalOf(spec, stance));
const MEASURES = {
  bentDeg: signalLeast, straightDeg: signalMost, // how far the signal goes at each end
  narrowPct: signalLeast, widePct: signalMost, leftPct: x => Math.max(0, signalLeast(x)), // further back than the start is simply back
  dropPct: signalMost, closePct: signalMost, toHandsPct: signalMost,
  leanDeg: ({f}) => most(f, x => x.leanDeg),
  driftDeg: ({moving}) => most(moving, x => x.armDeg) - least(moving, x => x.armDeg), // how much the upper arm swings along
  swayDeg: ({moving, low}) => { const from = low.trunkDeg; return most(moving, x => turn(x.trunkDeg - from)) - least(moving, x => turn(x.trunkDeg - from)); },
  sagDeg: ({moving}) => Math.max(0, held(moving, x => -x.lineDeg, KEPT)),
  pikeDeg: ({moving}) => Math.max(0, held(moving, x => x.lineDeg, KEPT)),
  kneeDeg: ({f}) => least(f, x => x.kneeDeg),
  // Only while the hips are down: standing, narrow and wide feet read very differently.
  kneeGapPct: ({f, stance}) => least(f.filter(x => 1 - x.legHeight / stance.legHeight > 0.15), x => x.kneeGapPct),
  handsPct: ({f, top}) => median(f.filter(x => Math.abs(x.t - top.t) <= 0.15).map(x => x.handsPct)),
  // Hips shooting up first: the trunk tips further over than it was when the hips were lowest. Only for lifts that start at the bottom.
  hipsFirstDeg: ({lead}) => {
    const from = lead.reduce((a, x) => x.hip.y > a.hip.y ? x : a), lean = median(lead.filter(x => Math.abs(x.t - from.t) <= 0.1).map(x => x.leanDeg));
    return Math.max(0, most(lead.filter(x => x.t >= from.t), x => x.leanDeg) - lean);
  },
};

// The limit of a rule: a distance from the person's own good set, or the starting value when there is none.
// It stays at least halfway to the starting value, because the same rep reads differently once the phone has moved a little.
export function limitOf(rule, baseline) {
  const start = rule.over ?? rule.under; if (!baseline) return start;
  const own = baseline[rule.key], half = (own + start) / 2;
  return rule.over === undefined ? Math.min(own - rule.margin, half) : Math.max(own + rule.margin, half);
}
export const makeSettings = (spec, baseline = null) => ({limits: Object.fromEntries(spec.rules.map(r => [r.id, r.fixed ? r.over ?? r.under : limitOf(r, baseline)])), baseline: !!baseline});
const broken = (rule, rep, limit) => rule.over === undefined ? rep[rule.key] < limit : rep[rule.key] > limit;

export const BASELINE_MIN_REPS = 5;
export function makeBaseline(spec, reps) {
  const good = reps.filter(r => r.clear && !r.flags.some(id => spec.rules.find(x => x.id === id)?.fixed));
  if (good.length < BASELINE_MIN_REPS) return null;
  return Object.fromEntries(spec.rules.map(r => [r.key, median(good.map(x => x[r.key]))]));
}

// all: every picture of the rep. low, top: when it started and turned. sign: which way the signal moves on the way out.
function judge(spec, stance, settings, sign, {all, low, top, lead}, n) {
  const f = seenEnough(all);
  if (!f) return {n, clear: false, flags: ['unclear']};
  // At a slant an elbow angle changes mostly in one short stretch, so where the hands go up and down their height is timed instead.
  const place = spec.pace ? x => gripOf(x, spec.pace).y : signalOf(spec, stance), done = x => (place(x) - place(low)) / (place(top) - place(low));
  // Time the 20%-80% stretch and scale up, as for squats.
  const reach = f.findIndex(x => done(x) >= 0.8), left = Math.max(0, f.slice(0, reach).findLastIndex(x => done(x) <= 0.2));
  const leave = f.findLastIndex(x => done(x) >= 0.8), home = f.findIndex((x, i) => i > leave && done(x) <= 0.2);
  const outSec = (f[reach].t - f[left].t) / 0.41, end = f.at(home < 0 ? -1 : home), backSec = (end.t - f[leave].t) / (0.41 * Math.min(1, Math.max(0.2, (done(f[leave]) - done(end)) / 0.6)));
  const liftsOut = sign === spec.lift;
  const ctx = {f, moving: f.slice(left), low, top, lead, sign, spec, stance};
  const rep = {n, clear: true, downSec: liftsOut ? backSec : outSec, upSec: liftsOut ? outSec : backSec, pose: [poseOf(low, low, spec), poseOf(top, low, spec)]};
  for (const key of new Set([...spec.rules.map(r => r.key), ...Object.keys(spec.numbers)])) if (MEASURES[key]) rep[key] = MEASURES[key](ctx);
  rep.flags = spec.rules.filter(r => broken(r, rep, settings.limits[r.id])).map(r => r.id);
  return rep;
}

// The one number that goes out and back.
export function signalOf({signal}, stance) {
  // The hands hold on to something that does not move, and the body often covers them. So the place they had at the start is used.
  if (signal === 'toHandsPct') return x => (1 - (x.shoulderY - stance.wrist.y) / (stance.shoulderY - stance.wrist.y)) * 100;
  const length = SHRINKS[signal];
  return length ? x => (1 - x[length] / stance[length]) * 100 : x => x[signal];
}
// Leg presses start with the legs straight on one machine and bent on the next, so that is read from the start position.
const directionOf = (spec, stance) => spec.start === 'straight' ? -1 : spec.start === 'bent' ? 1 : stance[spec.signal] > 115 ? -1 : 1;

// When something covers a joint the model guesses, and the guess can jump. Nothing real turns this fast, not even an arm pointing at the camera, so such a picture counts as not seen.
const JUMP = {deg: 20, degPerSec: 700, giveUpSec: 0.4}; // after that long the new reading is taken as true
const QUICKEST_REP = 0.6; // seconds. Anything shorter is guessing too, not a rep
// A rep is over when the way back is over: the joint turns around, or stops getting closer to the start.
const BACK = 0.8, HALF_BACK = 0.4; // share of the way back. From the first one a short stop ends the rep, from the second one a real rest
const STOPPED = {by: 3, sec: 0.3, restSec: 2.5}; // moved less than this in that time
const LEAD = 0.7; // seconds kept from before the rep. Longer, and settling down over the bar looks like part of the lift
// push({t, seen, ...look()}) for every picture; returns the finished rep, or null.
export function createCounter(spec, stance, settings = makeSettings(spec)) {
  const sign = directionOf(spec, stance), raw = signalOf(spec, stance), at = x => sign * raw(x);
  // Hands or feet start and end a rep where they were at the start of the set. Letting go to drink, or standing up, is not a rep.
  const close = (a, b) => dist(a, b) <= 0.8 * stance.trunk, holding = x => !spec.grip || x.joints[spec.grip].v < MIN_VISIBILITY || close(gripOf(x, spec.grip), stance[spec.grip]);
  const tops = [], usual = x => { // and hands go, at the far end, where the reps before it went
    if (spec.grip !== 'wrist' || spec.signal === 'toHandsPct' || tops.length < 3) return true; // where the hands do not move, their place says nothing
    return close(gripOf(x, spec.grip), {x: median(tops.map(p => p.x)), y: median(tops.map(p => p.y))});
  };
  let frames = [], recent = [], low = null, top = null, dip = null, progress = null, last = null, count = 0;
  const startFrom = x => { low = x; top = dip = progress = null; frames = frames.filter(y => y.t >= x.t - LEAD); };
  const back = x => (at(top) - at(x)) / (at(top) - at(low));
  const finishRep = () => {
    const all = frames.filter(x => x.t >= low.t - 0.2 && x.t <= dip.t + 0.15), rep = {all, low, top, lead: frames.filter(x => x.seen && x.t <= top.t)};
    const real = held(all.filter(x => x.seen), x => at(x) - at(low), 0.2) >= spec.swing * 0.9 // not a twitch
      && dip.t - low.t >= QUICKEST_REP && holding(low) && holding(dip) && usual(top);
    if (real && spec.grip) tops.push(gripOf(top, spec.grip));
    startFrom(dip);
    return real ? judge(spec, stance, settings, sign, rep, ++count) : null;
  };
  return {
    push(f) {
      const gap = last ? f.t - last.t : 0;
      if (f.seen) {
        if (last && gap < JUMP.giveUpSec && Math.abs(raw(f) - raw(last)) > JUMP.deg + JUMP.degPerSec * gap) f = {...f, seen: false}; else last = f;
      }
      frames.push(f);
      if (!f.seen) return null;
      // The middle of the last three pictures: one picture can be wrong.
      recent = gap > 0.5 ? [f] : [...recent.slice(-2), f];
      const here = [...recent].sort((a, b) => raw(a) - raw(b))[recent.length >> 1], value = at(here);
      if (!top) {
        const fresh = !low || value <= at(low) || (value < at(low) + spec.swing && (gap > 0.3 || (holding(here) && !holding(low))));
        if (fresh) startFrom(here); else if (value >= at(low) + spec.swing) top = here;
        return null;
      }
      if (value > at(top) && !dip) { top = here; return null; }
      const letGo = dip && back(dip) >= BACK && holding(dip) && !holding(here); // a straighter arm on the way down to the lap is not part of the rep
      if (!letGo && back(here) >= HALF_BACK && (!dip || value < at(dip))) dip = here;
      if (!dip) return null;
      if (!progress || value < progress.value - STOPPED.by) progress = {value, t: here.t};
      const nearly = back(dip) >= BACK;
      const turned = value > at(dip) + spec.swing * (nearly ? 0.25 : 0.4), stopped = here.t - progress.t >= (nearly ? STOPPED.sec : STOPPED.restSec);
      if (!letGo && !turned && !(stopped && holding(dip))) return null;
      // The hands never left the far end: the reading wobbled there.
      if (!holding(dip) && close(gripOf(dip, spec.grip), gripOf(top, spec.grip))) { dip = progress = null; if (value > at(top)) top = here; return null; }
      return finishRep();
    },
    // The set is over: a rep that was back but had not come to rest yet still counts.
    finish: () => dip && back(dip) >= BACK ? finishRep() : null,
  };
}

// Holding still, as in a plank. Every ten seconds are judged and returned like a rep, with sec for how long they lasted. Seconds out of place do not count.
const PART_SEC = 10, WOBBLE_SEC = 1.5; // a hip that dips for less than this is not a fault
export function createHold(spec, stance, settings = makeSettings(spec)) {
  let part = [], sec = 0, before = 0, last = null, count = 0;
  const judgePart = () => {
    const off = side => Math.max(0, held(part, x => side * x.lineDeg, WOBBLE_SEC)), rep = {n: ++count, clear: true, sec: Math.round(sec), sagDeg: off(-1), pikeDeg: off(1)};
    const line = rep.pikeDeg > rep.sagDeg ? rep.pikeDeg : -rep.sagDeg, shown = part.reduce((a, x) => Math.abs(x.lineDeg - line) < Math.abs(a.lineDeg - line) ? x : a);
    rep.pose = [poseOf(part[0], part[0], spec), poseOf(shown, part[0], spec)];
    rep.flags = spec.rules.filter(r => broken(r, rep, settings.limits[r.id])).map(r => r.id);
    before += rep.sec; part = []; sec = 0;
    return rep;
  };
  return {
    push(f) {
      if (f.seen) { if (last?.seen) sec += Math.min(0.5, f.t - last.t); part.push(f); }
      last = f;
      return sec >= PART_SEC ? judgePart() : null;
    },
    finish: () => sec >= WOBBLE_SEC ? judgePart() : null,
    seconds: () => before + Math.floor(sec),
  };
}
