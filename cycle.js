// Counts and judges any exercise in which one joint goes out and comes back: presses, rows, curls, extensions, deadlifts.
// What differs per exercise is a row in exercises.js. No camera and no page here. Squats seen from the side have their own rules in squat.js.
import {held, median, seenEnough} from './squat.js';

const SIDES = {
  left: {ear: 7, shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31},
  right: {ear: 8, shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32},
};
const MIN_VISIBILITY = 0.5, HOLD = 0.1;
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
export function look(points, aspect, side, {needs, view}) {
  const joints = jointsOf(points, aspect, side), j = joints;
  const others = jointsOf(points, aspect, side === 'left' ? 'right' : 'left'), o = others;
  const trunk = dist(j.shoulder, j.hip);
  const common = {
    joints, trunk, hip: j.hip,
    kneeDeg: angle(j.hip, j.knee, j.ankle), hipDeg: angle(j.shoulder, j.hip, j.knee),
    trunkDeg: deg(Math.atan2(j.hip.y - j.shoulder.y, j.shoulder.x - j.hip.x)), // 90 upright, 0 or 180 lying
    breadth: (dist(j.shoulder, o.shoulder) + dist(j.hip, o.hip)) / 2 / trunk, // small from the side, large from the front
  };
  if (view === 'side') {
    // How far the hip sits above (+) or below (-) the line from shoulder to ankle, as the bend it makes there.
    const along = (j.hip.x - j.shoulder.x) / ((j.ankle.x - j.shoulder.x) || 1e-6);
    const above = j.shoulder.y + (j.ankle.y - j.shoulder.y) * along > j.hip.y;
    return {
      ...common, seen: visible(j, needs, aspect), elbowDeg: angle(j.shoulder, j.elbow, j.wrist),
      lineDeg: (180 - angle(j.shoulder, j.hip, j.ankle)) * (above ? 1 : -1),
      leanDeg: Math.abs(90 - Math.abs(common.trunkDeg)), // 0 upright, 90 level
    };
  }
  const feet = mid(j.ankle, o.ankle), hips = mid(j.hip, o.hip);
  return {
    ...common, others, seen: visible(j, needs, aspect) && visible(o, needs, aspect), hip: hips,
    elbowDeg: (angle(j.shoulder, j.elbow, j.wrist) + angle(o.shoulder, o.elbow, o.wrist)) / 2,
    legHeight: feet.y - hips.y, thighShare: (mid(j.knee, o.knee).y - hips.y) / ((feet.y - hips.y) || 1e-6),
    kneeGapPct: dist(j.knee, o.knee) / dist(j.ankle, o.ankle) * 100,
    handsPct: Math.abs(j.wrist.y - o.wrist.y) / dist(j.shoulder, o.shoulder) * 100,
  };
}

// How the person measures while holding the start position.
export function makeStance(frames) {
  const of = get => median(frames.map(get));
  return {...Object.fromEntries(['kneeDeg', 'hipDeg', 'elbowDeg', 'trunkDeg', 'leanDeg', 'trunk', 'legHeight'].map(k => [k, of(f => f[k] ?? 0)])), hip: {x: of(f => f.hip.x), y: of(f => f.hip.y)}};
}

// Got up, or let go and moved away. Machines keep the body in one place, so a set can end while the person is still in the picture.
export function inPlace(f, stance, {stays = {}}) {
  if (stays.trunkDeg && Math.abs(turn(f.trunkDeg - stance.trunkDeg)) > stays.trunkDeg) return false;
  return !stays.hipPct || dist(f.hip, stance.hip) / stance.trunk * 100 <= stays.hipPct;
}

// The body as whole numbers for drawing: facing right, y up, trunk 100 long, the hip of the first pose at 0.
function poseOf(f, from, spec) {
  const [back, front] = spec.faces, flip = spec.view === 'side' && from.joints[front].x < from.joints[back].x ? -1 : 1;
  const at = p => [Math.round((p.x - from.hip.x) / from.trunk * 100 * flip), Math.round((from.hip.y - p.y) / from.trunk * 100)];
  const names = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'toe'];
  return Object.fromEntries([...names.map(n => [n, at(f.joints[n])]), ...f.others ? names.map(n => [n + '2', at(f.others[n])]) : []]);
}

const most = (f, value) => held(f, value, HOLD), least = (f, value) => -held(f, x => -value(x), HOLD);
// Everything an exercise can be judged by. f: the pictures of one rep. low and top: the pictures at its two ends.
const MEASURES = {
  bentDeg: ({f, spec}) => least(f, x => x[spec.signal]),
  straightDeg: ({f, spec}) => most(f, x => x[spec.signal]),
  dropPct: ({f, stance}) => most(f, x => (1 - x.legHeight / stance.legHeight) * 100),
  swayDeg: ({f, low}) => { const from = low.trunkDeg; return most(f, x => turn(x.trunkDeg - from)) - least(f, x => turn(x.trunkDeg - from)); },
  sagDeg: ({f}) => Math.max(0, median(f.map(x => -x.lineDeg))),
  pikeDeg: ({f}) => Math.max(0, median(f.map(x => x.lineDeg))),
  kneeDeg: ({f}) => least(f, x => x.kneeDeg),
  // Only while the hips are down: standing, narrow and wide feet read very differently.
  kneeGapPct: ({f, stance}) => least(f.filter(x => 1 - x.legHeight / stance.legHeight > 0.15), x => x.kneeGapPct),
  handsPct: ({f, top}) => median(f.filter(x => Math.abs(x.t - top.t) <= 0.15).map(x => x.handsPct)),
  // Hips shooting up first: on the way up the trunk tips further over than it was with the bar held still. Only for lifts that start at the bottom.
  hipsFirstDeg: ({f, top, stance}) => Math.max(0, most(f.filter(x => x.t <= top.t), x => x.leanDeg) - stance.leanDeg),
};

// The limit of a rule: a distance from the person's own good set, or the starting value when there is none.
export const limitOf = (rule, baseline) => baseline ? baseline[rule.key] + (rule.over === undefined ? -rule.margin : rule.margin) : rule.over ?? rule.under;
export const makeSettings = (spec, baseline = null) => ({limits: Object.fromEntries(spec.rules.map(r => [r.id, r.fixed ? r.over ?? r.under : limitOf(r, baseline)])), baseline: !!baseline});
const broken = (rule, rep, limit) => rule.over === undefined ? rep[rule.key] < limit : rep[rule.key] > limit;

export const BASELINE_MIN_REPS = 5;
export function makeBaseline(spec, reps) {
  const good = reps.filter(r => r.clear && !r.flags.some(id => spec.rules.find(x => x.id === id)?.fixed));
  if (good.length < BASELINE_MIN_REPS) return null;
  return Object.fromEntries(spec.rules.map(r => [r.key, median(good.map(x => x[r.key]))]));
}

// all: every picture of the rep. low, top: when it started and turned. sign: which way the signal moves on the way out.
function judge(spec, stance, settings, sign, {all, low, top}, n) {
  const f = seenEnough(all);
  if (!f) return {n, clear: false, flags: ['unclear']};
  const signal = x => sign * signalOf(spec, stance)(x), span = signal(top) - signal(low), done = x => (signal(x) - signal(low)) / span;
  // Time the 20%-80% stretch and scale up, as for squats.
  const reach = f.findIndex(x => done(x) >= 0.8), left = Math.max(0, f.slice(0, reach).findLastIndex(x => done(x) <= 0.2));
  const leave = f.findLastIndex(x => done(x) >= 0.8), home = f.findIndex((x, i) => i > leave && done(x) <= 0.2);
  const outSec = (f[reach].t - f[left].t) / 0.41, end = f.at(home < 0 ? -1 : home), backSec = (end.t - f[leave].t) / (0.41 * Math.min(1, Math.max(0.2, (done(f[leave]) - done(end)) / 0.6)));
  const liftsOut = sign === spec.lift;
  const ctx = {f, low, top, spec, stance};
  const rep = {n, clear: true, downSec: liftsOut ? backSec : outSec, upSec: liftsOut ? outSec : backSec, pose: [poseOf(low, low, spec), poseOf(top, low, spec)]};
  for (const key of new Set([...spec.rules.map(r => r.key), ...Object.keys(spec.numbers)])) if (MEASURES[key]) rep[key] = MEASURES[key](ctx);
  rep.flags = spec.rules.filter(r => broken(r, rep, settings.limits[r.id])).map(r => r.id);
  return rep;
}

// The one number that goes out and back.
export const signalOf = (spec, stance) => spec.signal === 'dropPct' ? x => (1 - x.legHeight / stance.legHeight) * 100 : x => x[spec.signal];
// Leg presses start with the legs straight on one machine and bent on the next, so that is read from the start position.
const directionOf = (spec, stance) => spec.start === 'straight' ? -1 : spec.start === 'bent' ? 1 : stance[spec.signal] > 115 ? -1 : 1;

// When something covers a joint the model guesses, and the guess can jump. Nothing real turns this fast, not even an arm pointing at the camera, so such a picture counts as not seen.
const JUMP = {deg: 20, degPerSec: 700, giveUpSec: 0.4}; // after that long the new reading is taken as true
const QUICKEST_REP = 0.6; // seconds. Anything shorter is guessing too, not a rep
const BACK = 0.8, HALF_BACK = 0.4; // share of the way back that ends a rep, and that ends it if the next one starts from there
// push({t, seen, ...look()}) for every picture; returns the finished rep, or null.
export function createCounter(spec, stance, settings = makeSettings(spec)) {
  const sign = directionOf(spec, stance), raw = signalOf(spec, stance);
  let frames, recent, low, top, dip, lastSeen = null, last = null, count = 0;
  const restart = kept => { frames = kept; low = kept.at(-1) ?? null; top = dip = null; };
  restart([]); recent = [];
  return {
    push(f) {
      if (f.seen) {
        const jumped = last && f.t - last.t < JUMP.giveUpSec && Math.abs(raw(f) - raw(last)) > JUMP.deg + JUMP.degPerSec * (f.t - last.t);
        if (jumped) f = {...f, seen: false}; else last = f;
      }
      if (f.seen) lastSeen = f.t;
      else if (lastSeen === null || f.t - lastSeen > 2) { restart([]); recent = []; return null; }
      frames.push(f);
      if (!f.seen) return null;
      recent = [...recent.slice(-2), f];
      // The middle of the last three pictures: one picture can be wrong.
      const here = [...recent].sort((a, b) => raw(a) - raw(b))[recent.length >> 1], value = sign * raw(here), at = x => sign * raw(x);
      if (!low || (!top && value <= at(low))) { low = here; frames = frames.filter(x => x.t > here.t - 0.2); return null; }
      if (!top) { if (value >= at(low) + spec.swing) top = here; return null; }
      if (value > at(top) && !dip) { top = here; return null; }
      const back = (at(top) - value) / (at(top) - at(low));
      if (back >= HALF_BACK && (!dip || value < at(dip))) dip = here;
      const turned = dip && value > at(dip) + spec.swing * 0.4;
      if (back < BACK && !turned) return null;
      const all = turned ? frames.filter(x => x.t <= dip.t) : frames, rep = {all, low, top}, next = turned ? dip : here;
      const real = held(all.filter(x => x.seen), x => at(x) - at(low), 0.2) >= spec.swing * 0.9; // not a twitch
      frames = frames.filter(x => x.t >= next.t - 0.2); low = next; top = dip = null;
      return real && next.t - rep.low.t >= QUICKEST_REP ? judge(spec, stance, settings, sign, rep, ++count) : null;
    },
  };
}
