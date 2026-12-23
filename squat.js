// Side-view squat analysis: measure a pose, check the setup, count reps, judge each rep.
// No camera and no page here. Times are seconds, angles are degrees.

const JOINTS = {
  left: {ear: 7, shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31},
  right: {ear: 8, shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32},
};
const KEY_JOINTS = ['shoulder', 'hip', 'knee', 'ankle', 'heel', 'toe'];

// Share of body weight per segment, and how far along it (from the first joint) its centre sits. After de Leva 1996.
const SEGMENTS = [
  ['ear', 'ear', 0.069, 0], ['shoulder', 'hip', 0.435, 0.45],
  ['shoulder', 'elbow', 0.054, 0.58], ['elbow', 'wrist', 0.044, 0.6],
  ['hip', 'knee', 0.284, 0.41], ['knee', 'ankle', 0.086, 0.44], ['heel', 'toe', 0.028, 0.44],
];

export const REP_THIGH = 60;      // thigh must stay below this for HOLD seconds for a dip to count as a rep
export const HOLD = 0.2;
export const standingAt = stance => Math.max(stance.thighDeg - 15, REP_THIGH + 5); // thigh above this counts as standing again
const MIN_VISIBILITY = 0.5;

const deg = rad => rad * 180 / Math.PI;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

export function nearSide(points) {
  const seen = side => KEY_JOINTS.reduce((sum, j) => sum + points[JOINTS[side][j]].visibility, 0);
  return seen('left') >= seen('right') ? 'left' : 'right';
}

// points: MediaPipe's 33 landmarks, 0 to 1 across the picture. aspect: picture width / height.
export function measure(points, aspect, side) {
  const j = {};
  for (const [name, i] of Object.entries(JOINTS[side])) j[name] = {x: points[i].x * aspect, y: points[i].y, v: points[i].visibility};
  const facing = Math.sign(j.toe.x - j.heel.x) || 1;
  const shank = dist(j.knee, j.ankle);
  const com = {x: 0, y: 0};
  for (const [a, b, weight, along] of SEGMENTS) {
    com.x += weight * (j[a].x + (j[b].x - j[a].x) * along);
    com.y += weight * (j[a].y + (j[b].y - j[a].y) * along);
  }
  const thigh = Math.atan2(j.hip.y - j.knee.y, j.hip.x - j.knee.x), shin = Math.atan2(j.ankle.y - j.knee.y, j.ankle.x - j.knee.x);
  const knee = Math.abs(deg(thigh - shin));
  return {
    seen: KEY_JOINTS.every(n => j[n].v >= MIN_VISIBILITY && j[n].y < 1 && j[n].x > 0 && j[n].x < aspect),
    thighDeg: deg(Math.atan2(j.knee.y - j.hip.y, Math.abs(j.knee.x - j.hip.x))), // 90 standing, 0 parallel, negative below
    kneeDeg: Math.min(knee, 360 - knee), // 180 straight
    leanDeg: deg(Math.atan2((j.shoulder.x - j.hip.x) * facing, j.hip.y - j.shoulder.y)),
    heelRise: (j.toe.y - j.heel.y) / shank,
    balancePct: (com.x - j.heel.x) / (j.toe.x - j.heel.x) * 100, // 0 heel, 100 toe
    heelX: j.heel.x, shank, com, joints: j,
  };
}

// ---- Setup ----

// First failing check is the one to fix first. env: {brightness 0-255, rollDeg, pitchDeg}; null when unknown.
export const SETUP_CHECKS = [
  {id: 'light', label: '光線夠', short: '請開燈', say: '光線太暗，請開燈', ok: ({env}) => env.brightness === null || env.brightness > 45},
  {id: 'level', label: '手機沒歪', short: '手機擺正', say: '手機歪了，請擺正', measured: ({env}) => env.rollDeg !== null, ok: ({env}) => env.rollDeg === null || (Math.abs(env.rollDeg) <= 4 && Math.abs(env.pitchDeg) <= 20)},
  {id: 'body', label: '全身入鏡', short: '請退後', say: '請退後，讓全身都入鏡', ok: ({points, m}) => !!m && m.seen && points[0].y > 0.02 && m.joints.toe.y < 0.99 && m.joints.heel.y < 0.99},
  {id: 'near', label: '距離剛好', short: '請靠近', say: '請靠近一點', ok: ({m}) => !!m && m.joints.heel.y - m.joints.ear.y > 0.35},
  {id: 'side', label: '側面對鏡頭', short: '請轉側面', say: '請轉成側面', ok: ({m, widthRatio}) => !!m && widthRatio < 0.35 && Math.abs(m.joints.toe.x - m.joints.heel.x) / m.shank > 0.25},
  {id: 'upright', label: '站直', short: '請站直', say: '請先站直', ok: ({m}) => !!m && m.thighDeg > 72 && Math.abs(m.leanDeg) < 20},
];

export function checkSetup(points, aspect, env) {
  let m = null, widthRatio = null;
  if (points) {
    m = measure(points, aspect, nearSide(points));
    // Shoulders and hips look wide from the front and narrow from the side.
    const width = (Math.abs(points[11].x - points[12].x) + Math.abs(points[23].x - points[24].x)) / 2 * aspect;
    widthRatio = width / dist(m.joints.shoulder, m.joints.hip);
  }
  const seen = {points, m, widthRatio, env};
  return SETUP_CHECKS.map(c => ({...c, ok: c.ok(seen), measured: c.measured?.(seen) ?? true}));
}

// How this person measures while standing still.
export const makeStance = frames => Object.fromEntries(['thighDeg', 'heelRise', 'balancePct'].map(k => [k, median(frames.map(f => f[k]))]));

// ---- Judging ----

// Starting values from PLAN.md section 5, to be tuned in phase 2.
// The model's points sit a little off in a way that differs per person and camera spot, so where it can,
// a rule compares with the person's own good set (the baseline) instead of one number for everybody.
// Heel: on real people with the shoe flat, the reading still climbed by up to 14%. A real lift adds to whatever that person's reading is.
// Balance: standing still reads anywhere from 15% to 67%, so a reading must also be far from the person's own.
const BALANCE_OK = [20, 80], BALANCE_SHIFT = 25;
export const BASELINE_MIN_REPS = 5;
export const makeSettings = (depthLimitDeg = 10, baseline = null) => ({
  depthLimitDeg,
  leanLimitDeg: baseline ? baseline.trunkLeanDeg + 10 : 50,
  heelLimitPct: baseline ? baseline.heelLiftPct + 5 : 15,
  balanceRef: baseline?.balancePct ?? null, // null: use the reading from standing still
});
export const offBalance = (pct, ref) => (pct < BALANCE_OK[0] || pct > BALANCE_OK[1]) && Math.abs(pct - ref) > BALANCE_SHIFT;

// Order is priority: only the first new one is spoken. short is the same advice in at most 5 characters, to be read from across the room.
export const RULES = [
  {id: 'heel', label: '腳跟離地', short: '腳跟踩穩', say: '腳跟踩穩', broken: (r, s) => r.heelLiftPct > s.heelLimitPct},
  {id: 'balance', label: '重心偏掉', short: '重心回中間', say: '重心回到腳掌中間', broken: (r, s) => offBalance(r.balanceFarPct, s.balanceRef)},
  {id: 'hips-first', label: '屁股先翹', short: '胸跟著起', say: '髖和胸一起起來', broken: r => r.hipsFirstDeg > 10},
  {id: 'forward', label: '前傾太多', short: '胸口抬高', say: '胸口抬高', broken: (r, s) => r.trunkLeanDeg > s.leanLimitDeg},
  {id: 'shallow', label: '蹲不夠深', short: '再蹲低一點', say: '再蹲低一點', broken: (r, s) => r.depthDeg > s.depthLimitDeg},
  {id: 'fast', label: '下蹲太快', short: '慢慢下去', say: '慢慢下去', broken: r => r.downSec < 0.8},
];
export const UNCLEAR = {id: 'unclear', label: '無法判斷', short: '看不清楚', say: '這下看不清楚'};
export const ruleById = id => [...RULES, UNCLEAR].find(r => r.id === id);

// Reps good enough to learn from. Lean, heel and balance are what a baseline corrects, so those flags do not disqualify a rep.
const usable = reps => reps.filter(r => r.clear && !r.flags.some(id => ['hips-first', 'shallow', 'fast'].includes(id)));
// The typical rep of a set the person calls good, or null when it has too few usable reps.
export function makeBaseline(reps) {
  const good = usable(reps);
  if (good.length < BASELINE_MIN_REPS) return null;
  return Object.fromEntries(['depthDeg', 'kneeDeg', 'trunkLeanDeg', 'heelLiftPct', 'balancePct', 'downSec', 'upSec'].map(k => [k, median(good.map(r => r[k]))]));
}

// The highest value kept up for `sec` seconds, so one bad picture cannot set it.
export function held(frames, value, sec) {
  let best = -Infinity;
  for (let i = 0; i < frames.length; i++) {
    let low = Infinity, k = i;
    for (; k < frames.length; k++) {
      low = Math.min(low, value(frames[k]));
      if (frames[k].t - frames[i].t >= sec - 1e-6) break;
    }
    if (k < frames.length) best = Math.max(best, low);
  }
  return best;
}

// Which part of a rep the frames show, or null when too much of it was hidden.
export function seenEnough(all) {
  const f = all.filter(x => x.seen);
  const gap = Math.max(...f.slice(1).map((x, i) => x.t - f[i].t));
  return f.length < all.length * 0.8 || gap > 0.3 ? null : f;
}

function judge(all, stance, settings, n, rules) {
  const f = seenEnough(all);
  if (!f) return {n, clear: false, flags: ['unclear']};

  const depthDeg = -held(f, x => -x.thighDeg, 0.1);
  // How far down, 0 standing to 1 at the bottom.
  const down = x => (stance.thighDeg - x.thighDeg) / (stance.thighDeg - depthDeg);
  // Time the 20%-80% stretch, where the thigh moves clearly, then scale up: for a smooth move that stretch is 41% of the time.
  const reach = f.findIndex(x => down(x) >= 0.8), left = f.slice(0, reach).findLastIndex(x => down(x) <= 0.2);
  const rise = f.findLastIndex(x => down(x) >= 0.8), top = f.findIndex((x, i) => i > rise && down(x) <= 0.2);
  const end = f[top < 0 ? f.length - 1 : top];
  const downSec = (f[reach].t - f[Math.max(left, 0)].t) / 0.41, upSec = (end.t - f[rise].t) / 0.41;

  // The trunk should not tip further forward during the first third of the way up. Compare with its angle at the very bottom.
  const bottom = f.filter(x => down(x) >= 0.97), leave = bottom.at(-1).t;
  const bottomLean = median(bottom.map(x => x.leanDeg));
  const firstThird = f.filter(x => x.t >= leave && x.t <= leave + (f.at(-1).t - leave) / 3 + 0.1);
  // Standing and squatting read differently, so only the low half is compared with a baseline, which is also taken there.
  const low = f.filter(x => down(x) > 0.5);
  const forward = held(low, x => x.balancePct, HOLD), back = -held(low, x => -x.balancePct, HOLD);
  const balanceRef = settings.balanceRef ?? stance.balancePct;
  const rep = {
    n, clear: true, depthDeg, downSec, upSec,
    kneeDeg: -held(f, x => -x.kneeDeg, 0.1),
    trunkLeanDeg: held(f, x => x.leanDeg, HOLD),
    hipsFirstDeg: Math.max(0, held(firstThird, x => x.leanDeg, 0.1) - bottomLean),
    heelLiftPct: held(f, x => (x.heelRise - stance.heelRise) * 100, HOLD),
    balanceFarPct: forward - balanceRef > balanceRef - back ? forward : back, // the reading that strayed furthest
    balancePct: median(low.map(x => x.balancePct)),
  };
  rep.flags = rules.filter(r => r.broken(rep, {...settings, balanceRef})).map(r => r.id);
  return rep;
}

// push({t, seen, ...measure()}) for every picture; returns the finished rep, or null.
export function createCounter(stance, settings = makeSettings(), rules = RULES) {
  let frames = [], count = 0, lastSeen = null, upright = 0;
  return {
    push(f) {
      if (f.seen) lastSeen = f.t;
      else if (lastSeen === null || f.t - lastSeen > 2) { frames = []; return null; } // walked off
      frames.push(f);
      if (!f.seen) return null;
      upright = f.thighDeg < standingAt(stance) ? 0 : upright + 1;
      if (upright < 2) return null; // one picture can be wrong
      const done = held(frames.filter(x => x.seen), x => -x.thighDeg, HOLD) > -REP_THIGH ? frames : null;
      frames = done ? [f] : frames.filter(x => x.t > f.t - 0.3);
      if (!done) return null;
      const clear = done.filter(x => x.seen), heelX = part => median(part.map(x => x.heelX));
      if (Math.abs(heelX(clear.slice(-3)) - heelX(clear.slice(0, 3))) > 0.4 * f.shank) return null; // the foot moved: a step, not a squat
      return judge(done, stance, settings, ++count, rules);
    },
  };
}

// One thing to say, never the same one on two reps in a row.
export const pickCue = (rep, lastId, rule = ruleById) => rep.flags.map(rule).find(r => r.id !== lastId) ?? null;
