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

const STANDING_MARGIN = 15; // thigh within this of its standing angle counts as standing again
const REP_THIGH = 60;       // thigh must drop below this for a dip to count as a rep
const MIN_VISIBILITY = 0.5;

const deg = rad => rad * 180 / Math.PI;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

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
  return {
    seen: KEY_JOINTS.every(n => j[n].v >= MIN_VISIBILITY && j[n].y < 1 && j[n].x > 0 && j[n].x < aspect),
    thighDeg: deg(Math.atan2(j.knee.y - j.hip.y, Math.abs(j.knee.x - j.hip.x))), // 90 standing, 0 parallel, negative below
    leanDeg: deg(Math.atan2((j.shoulder.x - j.hip.x) * facing, j.hip.y - j.shoulder.y)),
    heelRise: (j.toe.y - j.heel.y) / shank,
    balancePct: (com.x - j.heel.x) / (j.toe.x - j.heel.x) * 100, // 0 heel, 100 toe
    heelX: j.heel.x, shank, com, joints: j,
  };
}

// ---- Setup ----

// First failing check is the one to fix first. env: {brightness 0-255, rollDeg, pitchDeg}; null when unknown.
export const SETUP_CHECKS = [
  {id: 'light', label: '光線夠', say: '光線太暗，請開燈', ok: ({env}) => env.brightness === null || env.brightness > 45},
  {id: 'level', label: '手機沒歪', say: '手機歪了，請擺正', ok: ({env}) => env.rollDeg === null || (Math.abs(env.rollDeg) <= 4 && Math.abs(env.pitchDeg) <= 20)},
  {id: 'body', label: '全身入鏡', say: '請退後，讓全身都入鏡', ok: ({points, m}) => !!m && m.seen && points[0].y > 0.02 && m.joints.toe.y < 0.99 && m.joints.heel.y < 0.99},
  {id: 'near', label: '距離剛好', say: '請靠近一點', ok: ({m}) => !!m && m.joints.heel.y - m.joints.ear.y > 0.35},
  {id: 'side', label: '側面對鏡頭', say: '請轉成側面', ok: ({m, widthRatio}) => !!m && widthRatio < 0.35 && Math.abs(m.joints.toe.x - m.joints.heel.x) / m.shank > 0.25},
  {id: 'upright', label: '站直', say: '請先站直', ok: ({m}) => !!m && m.thighDeg > 72 && Math.abs(m.leanDeg) < 20},
];

export function checkSetup(points, aspect, env) {
  let m = null, widthRatio = null;
  if (points) {
    m = measure(points, aspect, nearSide(points));
    // Shoulders and hips look wide from the front and narrow from the side.
    const width = (Math.abs(points[11].x - points[12].x) + Math.abs(points[23].x - points[24].x)) / 2 * aspect;
    widthRatio = width / dist(m.joints.shoulder, m.joints.hip);
  }
  return SETUP_CHECKS.map(c => ({...c, ok: c.ok({points, m, widthRatio, env})}));
}

export const makeBaseline = frames => ({thighDeg: median(frames.map(f => f.thighDeg)), heelRise: median(frames.map(f => f.heelRise))});

// ---- Judging ----

// Starting values from PLAN.md section 5, to be tuned in phase 2. Order is priority: only the first new one is spoken.
// A real, steady squat already read 31% at one point, so the plan's 30-70 would raise false alarms.
export const BALANCE_OK = [20, 80];
export const DEFAULT_SETTINGS = {depthLimitDeg: 10, leanLimitDeg: 50};
export const RULES = [
  {id: 'heel', label: '腳跟離地', say: '腳跟踩穩', broken: r => r.heelLiftPct > 5},
  {id: 'balance', label: '重心偏掉', say: '重心回到腳掌中間', broken: r => r.balancePct < BALANCE_OK[0] || r.balancePct > BALANCE_OK[1]},
  {id: 'hips-first', label: '屁股先翹', say: '髖和胸一起起來', broken: r => r.hipsFirstDeg > 10},
  {id: 'forward', label: '前傾太多', say: '胸口抬高', broken: (r, s) => r.trunkLeanDeg > s.leanLimitDeg},
  {id: 'shallow', label: '蹲不夠深', say: '再蹲低一點', broken: (r, s) => r.depthDeg > s.depthLimitDeg},
  {id: 'fast', label: '下蹲太快', say: '慢慢下去', broken: r => r.downSec < 0.8},
];
const UNCLEAR = {id: 'unclear', label: '無法判斷', say: '這下看不清楚'};
export const ruleById = id => [...RULES, UNCLEAR].find(r => r.id === id);

// The highest value kept up for `sec` seconds, so one bad picture cannot set it.
function held(frames, value, sec) {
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

function judge(all, base, settings, n) {
  const f = all.filter(x => x.seen);
  const gap = Math.max(...f.slice(1).map((x, i) => x.t - f[i].t));
  if (f.length < all.length * 0.8 || gap > 0.3) return {n, clear: false, flags: ['unclear']};

  const depthDeg = -held(f, x => -x.thighDeg, 0.1);
  // How far down, 0 standing to 1 at the bottom.
  const down = x => (base.thighDeg - x.thighDeg) / (base.thighDeg - depthDeg);
  // Time the 20%-80% stretch, where the thigh moves clearly, then scale up: for a smooth move that stretch is 41% of the time.
  const low = f.findIndex(x => down(x) >= 0.8), left = f.slice(0, low).findLastIndex(x => down(x) <= 0.2);
  const rise = f.findLastIndex(x => down(x) >= 0.8), top = f.findIndex((x, i) => i > rise && down(x) <= 0.2);
  const end = f[top < 0 ? f.length - 1 : top];
  const downSec = (f[low].t - f[Math.max(left, 0)].t) / 0.41, upSec = (end.t - f[rise].t) / 0.41;

  // The trunk should not tip further forward during the first third of the way up. Compare with its angle at the very bottom.
  const bottom = f.filter(x => down(x) >= 0.97), leave = bottom.at(-1).t;
  const bottomLean = median(bottom.map(x => x.leanDeg));
  const firstThird = f.filter(x => x.t >= leave && x.t <= leave + (f.at(-1).t - leave) / 3 + 0.1);
  const forward = held(f, x => x.balancePct, 0.2), back = -held(f, x => -x.balancePct, 0.2);
  const rep = {
    n, clear: true, depthDeg, downSec, upSec,
    trunkLeanDeg: held(f, x => x.leanDeg, 0.2),
    hipsFirstDeg: Math.max(0, held(firstThird, x => x.leanDeg, 0.1) - bottomLean),
    heelLiftPct: Math.max(0, held(f, x => (x.heelRise - base.heelRise) * 100, 0.2)),
    balancePct: forward - 50 > 50 - back ? forward : back,
  };
  rep.flags = RULES.filter(r => r.broken(rep, settings)).map(r => r.id);
  return rep;
}

// push({t, seen, ...measure()}) for every picture; returns the finished rep, or null.
export function createCounter(base, settings = DEFAULT_SETTINGS) {
  let frames = [], dipped = false, count = 0, lastSeen = null;
  const reset = () => { frames = []; dipped = false; };
  return {
    push(f) {
      if (f.seen) lastSeen = f.t;
      else if (lastSeen === null || f.t - lastSeen > 2) { reset(); return null; } // walked off
      frames.push(f);
      if (!f.seen) return null;
      if (f.thighDeg < REP_THIGH) dipped = true;
      if (f.thighDeg < base.thighDeg - STANDING_MARGIN) return null;
      const done = dipped ? frames : null;
      frames = done ? [f] : frames.filter(x => x.t > f.t - 0.3);
      dipped = false;
      if (!done) return null;
      const start = done.find(x => x.seen);
      if (Math.abs(f.heelX - start.heelX) > 0.4 * f.shank) return null; // the foot moved: a step, not a squat
      return judge(done, base, settings, ++count);
    },
  };
}

// One thing to say, never the same one on two reps in a row.
export const pickCue = (rep, lastId) => rep.flags.map(ruleById).find(r => r.id !== lastId) ?? null;
