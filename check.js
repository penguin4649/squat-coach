// Angle check: find the lowest picture of each rep in a video, then compare the knee angle a person taps with the program's.
// No video and no page here. Points are picture pixels unless noted.
import {measure, nearSide, checkSetup, makeStance, createCounter, standingAt, REP_THIGH, HOLD} from './squat.js';
import {modelText} from './records.js';

export const PASS_DEG = 10; // PLAN.md section 7, phase 2
export const MIN_REPS = 5, MAX_REPS = 10;
const STILL_SEC = 0.5, STILL_DEG = 4;
const NO_SENSORS = {brightness: null, rollDeg: null, pitchDeg: null};

const deg = rad => rad * 180 / Math.PI;
const mean = a => a.reduce((sum, x) => sum + x, 0) / a.length;
const tenth = x => Math.round(x * 10) / 10 || 0; // || 0 turns -0 into 0

// Angle inside the knee, 180 straight.
export function kneeAngle(hip, knee, ankle) {
  const between = Math.abs(deg(Math.atan2(hip.y - knee.y, hip.x - knee.x) - Math.atan2(ankle.y - knee.y, ankle.x - knee.x)));
  return Math.min(between, 360 - between);
}

// The part of the picture to show: all the points plus a margin, widened to the shape of the view, kept inside the picture.
export function cropRect(points, width, height, viewAspect) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const margin = 0.45 * Math.max(right - left, bottom - top);
  let w = right - left + 2 * margin, h = bottom - top + 2 * margin;
  if (w / h < viewAspect) w = h * viewAspect; else h = w / viewAspect;
  w = Math.min(w, width); h = Math.min(h, height);
  const inside = (start, room) => Math.min(Math.max(start, 0), room);
  return {x: inside((left + right - w) / 2, width - w), y: inside((top + bottom - h) / 2, height - h), w, h};
}

// Fed every picture of a video in order. The pose points are MediaPipe's, 0 to 1 across the picture; null when nobody is seen.
// push() says what to do with the picture: 'keep' a copy (lowest of this dip so far, replaces the last copy),
// 'rep' (the last copy belongs to the rep just added to reps), 'stop' (squatting began before any standing still), or null.
export function createFinder(aspect) {
  const reps = [];
  let still = [], side, stance = null, counter, lowest = null, anyone = false, squatSince = null, upright = 0;

  function findStance(t, points) {
    const wrong = checkSetup(points, aspect, NO_SENSORS).filter(c => !c.ok && c.id !== 'near').map(c => c.id).join();
    const m = measure(points, aspect, nearSide(points)), first = still[0]?.m;
    squatSince = wrong === 'upright' && m.thighDeg < REP_THIGH ? squatSince ?? t : null;
    if (wrong) { still = []; return squatSince !== null && t - squatSince >= HOLD ? 'stop' : null; }
    if (first && (Math.abs(m.thighDeg - first.thighDeg) > STILL_DEG || Math.abs(m.heelX - first.heelX) > 0.2 * m.shank)) still = [];
    still.push({t, points, m});
    if (t - still[0].t < STILL_SEC) return null;
    side = nearSide(points);
    stance = makeStance(still.map(s => measure(s.points, aspect, side)));
    counter = createCounter(stance);
    return null;
  }

  return {
    reps,
    push(t, points) {
      if (points) anyone = true;
      if (!stance) { if (points) return findStance(t, points); still = []; return null; }
      const m = points && measure(points, aspect, side);
      const rep = counter.push(m ? {t, ...m} : {t, seen: false});
      if (!m?.seen) return null;
      if (m.thighDeg >= standingAt(stance)) {
        const kept = lowest;
        if (++upright >= 2) lowest = null; // the counter also waits for two standing pictures
        if (!rep || !kept) return null;
        reps.push(kept);
        return 'rep';
      }
      upright = 0;
      if (lowest && m.thighDeg >= lowest.thighDeg) return null;
      const {hip, knee, ankle, heel, toe} = m.joints;
      lowest = {t, thighDeg: m.thighDeg, kneeDeg: m.kneeDeg, joints: {hip, knee, ankle, heel, toe}}; // in picture heights, like measure()
      return 'keep';
    },
    // Why there is nothing to compare, or null.
    problem: () => !anyone ? 'nobody' : !stance ? 'no-stance' : !reps.length ? 'no-reps' : null,
  };
}

// pairs: [{manual, program}] in degrees. A difference is program minus manual, so above 0 means the program reads too straight.
// Rounded to whole degrees first, so the numbers on the page add up.
export function summarise(pairs) {
  const rows = pairs.map(p => {
    const manual = Math.round(p.manual), program = Math.round(p.program);
    return {manual, program, diff: program - manual};
  });
  const meanAbs = tenth(mean(rows.map(r => Math.abs(r.diff)))), meanSigned = tenth(mean(rows.map(r => r.diff)));
  return {rows, meanAbs, meanSigned, verdict: rows.length < MIN_REPS ? 'too-few' : meanAbs <= PASS_DEG ? 'pass' : 'fail'};
}

export const signed = d => d > 0 ? `+${d}` : String(d).replace('-', '−');
export const rowText = r => `手動 ${r.manual}°，程式 ${r.program}°，差 ${signed(r.diff)}°`;
export const biasText = ({meanSigned: d}) => Math.abs(d) < 1 ? '程式沒有明顯偏直或偏彎' : `程式平均量得偏${d > 0 ? '直' : '彎'} ${Math.abs(d).toFixed(1)}°`;
export const verdictText = ({verdict, rows}) => ({
  pass: `過關，標準是平均差 ${PASS_DEG}° 以內`,
  fail: `沒過關，標準是平均差 ${PASS_DEG}° 以內`,
  'too-few': `只有 ${rows.length} 下，太少，還不能下結論。至少要 ${MIN_REPS} 下`,
})[verdict];

export const report = ({at, sec, model, summary}) => ['深蹲教練 角度比對 v1', `時間：${at}，影片 ${Math.round(sec)} 秒，${modelText[model]}模型，${summary.rows.length} 下`,
  `最低點膝角平均差 ${summary.meanAbs.toFixed(1)}°，${biasText(summary)}`, `結果：${verdictText(summary)}`,
  ...summary.rows.map((r, i) => `${i + 1}. ${rowText(r)}`)].join('\n');
