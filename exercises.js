// Every exercise the page knows, one row each. Adding one means adding a row here: what to look at, where it starts, what counts as wrong, what it looks like.
// The numbers in the rules are starting values, not medical or coaching standards. No camera and no page here.
import * as squat from './squat.js';
import * as cycle from './cycle.js';

// ---- Example poses ----
// Drawn on the first screen, and used in the tests as a person who does the exercise right.
// Units: trunk 100. Side view faces right, y is up. Angles: 0 points right, 90 up.
const THIGH = 86, SHANK = 84, UPPER = 60, FORE = 52, FOOT = 40;
const go = ([x, y], deg, length) => [x + length * Math.cos(deg * Math.PI / 180), y + length * Math.sin(deg * Math.PI / 180)];
// The joint between a and c, on the left (1) or right (-1) of the way from a to c.
function between(a, c, first, second, bend) {
  const d = Math.min(Math.hypot(c[0] - a[0], c[1] - a[1]), first + second - 0.01), way = Math.atan2(c[1] - a[1], c[0] - a[0]) * 180 / Math.PI;
  return go(a, way + bend * Math.acos((first ** 2 + d ** 2 - second ** 2) / (2 * first * d)) * 180 / Math.PI, first);
}
// The leg is given by its foot (ankle, bend) or by angles (thigh, shank). The arm by where the hand is: wrist, or hand from the shoulder. rear: where the other foot stands, when the two legs do different things.
function sidePose({hip = [0, 0], trunk, ankle, thigh, shank, knee = 1, wrist, hand, elbow = -1, toe = 0, rear}) {
  const shoulder = go(hip, trunk, 100), k = ankle ? between(hip, ankle, THIGH, SHANK, knee) : go(hip, thigh, THIGH), a = ankle ?? go(k, shank, SHANK);
  const w = wrist ?? [shoulder[0] + hand[0], shoulder[1] + hand[1]];
  return {shoulder, elbow: between(shoulder, w, UPPER, FORE, elbow), wrist: w, hip, knee: k, ankle: a, toe: go(a, toe, FOOT), ...rear && {knee2: between(hip, rear, THIGH, SHANK, 1), ankle2: rear}};
}
// Joints of the right half, mirrored for the left.
function frontPose(half) {
  return Object.fromEntries(Object.entries({...half, toe: [half.ankle[0] * 1.3, half.ankle[1] - 10]}).flatMap(([name, [x, y]]) => [[name, [x, y]], [name + '2', [-x, y]]]));
}
const mix = (a, b, k) => typeof a === 'number' ? a + (b - a) * k : Array.isArray(a) ? a.map((v, i) => mix(v, b[i], k)) : Object.fromEntries(Object.keys(a).map(key => [key, mix(a[key], b[key], k)]));
// k: 0 at the start of the rep, 1 at the far end.
export const example = (ex, k) => (ex.view === 'front' ? frontPose : sidePose)(mix({...ex.demo.both, ...ex.demo.start}, {...ex.demo.both, ...ex.demo.end}, k));

// ---- Rules shared by several exercises ----
// over / under: the starting limit. margin: how far from the person's own good set is too far. fixed: the same for everybody.
const tooFast = say => ({id: 'fast', label: '放太快', short: '慢慢放', say, key: 'downSec', under: 0.7, fixed: true}); // real people at a normal pace read 0.8 to 1.4
const sway = (over, label, short, say) => ({id: 'sway', label, short, say, key: 'swayDeg', over, margin: 10});

const PHONE_SIDE = '手機放在身體側面，約坐著時胸口的高度，離 2 到 3 公尺。', NOT_BEHIND = '可以稍微偏前面，不要偏後面，不然身體會擋住手。';
// ---- Exercises judged by cycle.js ----
// signal: the joint that goes out and back. start: whether it starts straight or bent. swing: the least movement that counts.
// lift: 1 when lifting the weight makes the signal grow, -1 when it shrinks. needs: joints that must be in view.
// faces: from the first to the second joint is forward. stays: how far the body may move before it counts as having got up. footPct only where no plate covers the feet. proppedPct: the chest must stay this high above the elbows. hanging: the hands stay above where the shoulders hung. offKnees: the knees stay off the floor. hipDeg: straighter than this is standing.
// needs of an exercise that hangs or leans on fixed hands leave the hands out: they are only looked at in the start position.
// grip: the joint that holds or stands on the weight, which must be back where it was for a rep to count. Only where the machine or rack fixes that place. pace: time the rep by the height of this joint.
// words: what the two halves of a rep are called, when 放下 and 出力 do not fit.
// anyAngle: may be filmed at a slant. from: where it is filmed from, in words. half: filmed from the front, but judged by the clearer half alone.
// countdown: false where holding the start position is tiring.
// early: standing next to it can pass for the start position, so leaving it before the first rep means waiting for it again.
// hold: nothing goes out and back, the person holds still and the time counts.
// notes: what a number means, when its name does not say it.
// bar: what a longer bar on the chart means, and the values at no bar and at a full one.
const FLOOR = '把手機橫著立在地上或矮凳上，在身體側面，離 2 到 3 公尺。';
const LEGS = ['shoulder', 'hip', 'knee', 'ankle'], ARMS = ['shoulder', 'elbow', 'wrist', 'hip'];
const SEATED = m => m.joints.knee.y - m.joints.hip.y < 0.65 * m.trunk; // from the front: standing, the knees are much lower
const SITTING = {trunkDeg: 50, hipPct: 60}; // well past the sway that is only flagged
const CYCLES = [
  {
    id: 'squat-front', name: '深蹲（正面看膝蓋）', group: '腿', view: 'front', needs: ['shoulder', 'hip', 'knee', 'ankle'], faces: ['hip', 'knee'],
    signal: 'dropPct', start: 'bent', swing: 22, lift: -1, words: ['下蹲', '起身'],
    place: '手機放在正前方，約膝蓋到髖部高，離 2.5 到 3 公尺。', ready: {short: '請站直', say: '面對鏡頭站直', ok: m => m.thighShare > 0.36 && m.kneeDeg > 150},
    rules: [
      {id: 'knees-in', label: '膝蓋內夾', short: '膝蓋往外', say: '膝蓋往外推，對準腳尖', key: 'kneeGapPct', under: 90, fixed: true},
      {id: 'shallow', label: '蹲不夠深', short: '再蹲低一點', say: '再蹲低一點', key: 'dropPct', under: 40, margin: 10},
      {...tooFast('慢慢下去'), label: '下蹲太快', short: '慢慢下去'},
    ],
    numbers: {kneeGapPct: '兩膝距離', dropPct: '髖部下降'}, bar: {key: 'dropPct', text: '每一下蹲多深', longer: '蹲得越深', from: 0, to: 75},
    notes: {kneeGapPct: '兩膝距離是跟兩腳腳踝的距離比。低於 90% 算內夾。', dropPct: '髖部下降是跟站直時的腿長比。'},
    demo: {both: {}, start: {hip: [17, 168], shoulder: [34, 268], elbow: [46, 215], wrist: [10, 226], knee: [22, 86], ankle: [26, 0]}, end: {hip: [17, 74], shoulder: [34, 150], elbow: [47, 100], wrist: [10, 116], knee: [40, 80], ankle: [26, 0]}},
  },
  {
    id: 'hack-squat', name: '哈克深蹲', group: '腿', view: 'side', needs: LEGS, faces: ['ankle', 'toe'],
    signal: 'kneeDeg', start: 'straight', swing: 35, lift: 1, stays: {trunkDeg: 30, hipPct: 150, footPct: 60}, words: ['下去', '起來'],
    place: '手機放在身體側面，約髖部高，離 2 到 3 公尺。', ready: {short: '腿先伸直', say: '背靠好，腿先伸直', ok: m => m.kneeDeg > 140},
    rules: [
      {id: 'shallow', label: '蹲不夠深', short: '再低一點', say: '再下去一點', key: 'bentDeg', over: 100, margin: 12},
      {id: 'short', label: '沒站直', short: '腿再伸直', say: '起來時腿再伸直一點', key: 'straightDeg', under: 135, margin: 15},
      tooFast('慢慢下去'),
    ],
    numbers: {bentDeg: '膝蓋最彎', straightDeg: '膝蓋最直'}, bar: {key: 'bentDeg', text: '每一下蹲多深', longer: '蹲得越深', from: 165, to: 45},
    demo: {both: {trunk: 115, ankle: [0, 0], hand: [14, 14], elbow: 1, toe: 25}, start: {hip: [-70, 151]}, end: {hip: [-38, 83]}},
    pads: [[-120, 262, -30, 69], [-30, -22, 52, 16]],
  },
  {
    id: 'leg-press', name: '腿推', group: '腿', view: 'side', needs: ['hip', 'knee', 'ankle', 'shoulder'], faces: ['hip', 'knee'],
    signal: 'kneeDeg', start: 'either', swing: 25, lift: 1, stays: {...SITTING, hipPct: 150, hipDeg: 155}, grip: 'ankle', // on some machines the seat slides, not the plate
    place: PHONE_SIDE + '腳踏板和頭都要拍得到。可以稍微偏腳那邊，不要偏椅背那邊。', ready: {short: '坐好踩穩', say: '坐好，腳踩在踏板上', ok: m => m.hipDeg < 140},
    rules: [
      {id: 'shallow', label: '放不夠低', short: '再放低一點', say: '再放低一點', key: 'bentDeg', over: 105, margin: 12},
      {id: 'short', label: '沒推到底', short: '再推遠一點', say: '再推遠一點，膝蓋別鎖死', key: 'straightDeg', under: 120, margin: 12},
      tooFast('慢慢放下來'),
    ],
    numbers: {bentDeg: '膝蓋最彎', straightDeg: '膝蓋最直'}, bar: {key: 'bentDeg', text: '每一下放多低', longer: '放得越低', from: 165, to: 55},
    demo: {both: {trunk: 142, wrist: [6, -10], elbow: 1, toe: 118}, start: {ankle: [132, 100]}, end: {ankle: [78, 60]}},
    pads: [[-100, 58, -8, -14], [-8, -14, 34, -8]],
  },
  {
    id: 'leg-extension', name: '腿伸屈', group: '腿', view: 'side', needs: LEGS, faces: ['hip', 'knee'],
    signal: 'kneeDeg', start: 'bent', swing: 30, lift: 1, stays: SITTING,
    place: PHONE_SIDE, ready: {short: '坐好放下腳', say: '坐好，小腿放到底', ok: m => m.kneeDeg < 125 && m.hipDeg < 145},
    rules: [
      {id: 'short', label: '沒伸直', short: '再伸直一點', say: '膝蓋再伸直一點', key: 'straightDeg', under: 145, margin: 12},
      {id: 'shallow', label: '沒放到底', short: '放到底', say: '放回去再低一點', key: 'bentDeg', over: 115, margin: 12},
      sway(20, '身體晃動', '身體別晃', '背靠好，身體別晃'),
      tooFast('慢慢放下來'),
    ],
    numbers: {straightDeg: '膝蓋最直', bentDeg: '膝蓋最彎'}, bar: {key: 'straightDeg', text: '每一下伸多直', longer: '伸得越直', from: 90, to: 180},
    demo: {both: {trunk: 104, thigh: 2, hand: [22, -92], elbow: 1}, start: {shank: -88, toe: 5}, end: {shank: -14, toe: 70}},
    pads: [[-22, -14, 62, -12], [-22, -14, -46, 88]],
  },
  {
    id: 'leg-curl', name: '腿後勾（坐或趴）', group: '腿', view: 'side', needs: LEGS, faces: ['hip', 'knee'],
    signal: 'kneeDeg', start: 'straight', swing: 30, lift: -1, stays: SITTING,
    place: PHONE_SIDE, ready: {short: '腿先伸直', say: '坐好或趴好，腿先伸直', ok: m => m.kneeDeg > 135},
    rules: [
      {id: 'shallow', label: '沒勾到底', short: '再勾多一點', say: '再勾多一點', key: 'bentDeg', over: 105, margin: 12},
      {id: 'short', label: '沒放直', short: '腿放直一點', say: '放回去時腿再伸直一點', key: 'straightDeg', under: 140, margin: 12},
      sway(20, '身體晃動', '身體別晃', '身體貼好墊子，別晃'),
      tooFast('慢慢放回去'),
    ],
    numbers: {bentDeg: '膝蓋最彎', straightDeg: '膝蓋最直'}, bar: {key: 'bentDeg', text: '每一下勾多深', longer: '勾得越深', from: 170, to: 50},
    demo: {both: {trunk: 108, thigh: 6, hand: [70, -64], elbow: -1}, start: {shank: -8, toe: 75}, end: {shank: -108, toe: -10}},
    pads: [[-22, -14, 60, -8], [-22, -14, -52, 86]],
  },
  {
    id: 'split-squat', name: '分腿蹲（弓步蹲）', group: '腿', view: 'side', needs: LEGS, faces: ['heel', 'toe'],
    signal: 'kneeDeg', start: 'straight', swing: 35, lift: 1, stays: {trunkDeg: 50, hipPct: 150}, words: ['下去', '起來'],
    place: '手機放在身體側面，約髖部高，離 2.5 到 3 公尺。前腳靠近鏡頭那一側。', ready: {short: '腿先伸直', say: '兩腳前後站好，腿先伸直', ok: m => m.kneeDeg > 140 && m.leanDeg < 35},
    after: '後腳踩椅子的保加利亞分腿蹲也用這個。換腳時按結束，另外做一組。',
    rules: [
      {id: 'shallow', label: '蹲不夠低', short: '再低一點', say: '再下去一點', key: 'bentDeg', over: 110, margin: 12},
      {id: 'forward', label: '身體太前傾', short: '胸挺起來', say: '胸挺起來', key: 'leanDeg', over: 35, margin: 10},
      {id: 'short', label: '沒站直', short: '腿再伸直', say: '起來時腿再伸直一點', key: 'straightDeg', under: 140, margin: 12},
      {...tooFast('慢慢下去'), label: '下去太快', short: '慢慢下去'},
    ],
    numbers: {bentDeg: '膝蓋最彎', straightDeg: '膝蓋最直', leanDeg: '前傾'}, bar: {key: 'bentDeg', text: '每一下蹲多低', longer: '蹲得越低', from: 170, to: 55},
    demo: {both: {ankle: [40, 0], hand: [12, -108]}, start: {hip: [-14, 158], trunk: 90, rear: [-92, 14]}, end: {hip: [-44, 88], trunk: 86, rear: [-92, 14]}},
  },
  {
    id: 'hip-thrust', name: '臀推、臀橋', group: '腿', view: 'side', needs: ['shoulder', 'hip', 'knee', 'ankle'], faces: ['hip', 'knee'],
    signal: 'hipDeg', start: 'bent', swing: 20, lift: 1, stays: {trunkDeg: 80, hipPct: 110},
    anyAngle: true, from: '側面或斜前方',
    place: '手機放在身體側面，約椅子高，離 2 到 3 公尺。有槓片時，往腳那一側移到斜前方，槓片才不會擋住髖部。', ready: {short: '屁股先放低', say: '背靠好，腳踩穩，屁股先放低', ok: m => m.hipDeg < 150 && m.kneeDeg < 130 && m.leanDeg > 25},
    rules: [
      {id: 'short', label: '沒推到頂', short: '髖再推高', say: '髖再往上推，身體推平', key: 'straightDeg', under: 158, margin: 8},
      tooFast('慢慢放下來'),
    ],
    numbers: {straightDeg: '髖最直', bentDeg: '髖最彎'}, bar: {key: 'straightDeg', text: '每一下推多高', longer: '推得越高', from: 100, to: 180},
    demo: {both: {ankle: [91, -44]}, start: {hip: [-8, -10], trunk: 150, wrist: [2, 6]}, end: {hip: [5, 40], trunk: 180, wrist: [8, 54]}},
    pads: [[-130, 26, -80, 26], [-105, 26, -105, -44]], plate: true,
  },
  {
    id: 'hip-abduction', name: '腿外展機（往外打開）', group: '腿', view: 'front', needs: ['shoulder', 'hip', 'knee'], faces: ['hip', 'knee'],
    signal: 'spreadPct', start: 'bent', swing: 50, lift: 1, stays: {trunkDeg: 50, hipPct: 60}, words: ['合回', '打開'],
    place: '手機放在正前方，約膝蓋到胸口高，離 2 到 3 公尺。', ready: {short: '腿先併攏', say: '面對鏡頭坐好，腿先併攏', ok: m => m.spreadPct < 130 && SEATED(m)},
    rules: [
      {id: 'short', label: '沒打開到底', short: '再打開一點', say: '再打開一點', key: 'widePct', under: 150, margin: 25},
      {id: 'shallow', label: '沒合回來', short: '再合回一點', say: '回來時再併攏一點', key: 'narrowPct', over: 120, margin: 25},
      {...tooFast('慢慢合回來'), label: '合太快', short: '慢慢合回'},
    ],
    numbers: {widePct: '兩膝最開', narrowPct: '兩膝最近'}, bar: {key: 'widePct', text: '每一下打開多少', longer: '打開越多', from: 40, to: 260},
    notes: {widePct: '兩膝距離是跟肩膀寬度比。'},
    demo: {both: {hip: [17, 0], shoulder: [34, 100], elbow: [50, 46], wrist: [36, 0]}, start: {knee: [16, -18], ankle: [16, -100]}, end: {knee: [74, -10], ankle: [74, -90]}},
    pads: [[-44, -14, 44, -14]],
  },
  {
    id: 'hip-adduction', name: '腿內收機（往內夾）', group: '腿', view: 'front', needs: ['shoulder', 'hip', 'knee'], faces: ['hip', 'knee'],
    signal: 'spreadPct', start: 'straight', swing: 50, lift: -1, drift: 30, stays: {trunkDeg: 50, hipPct: 60}, words: ['打開', '夾'],
    place: '手機放在正前方，約膝蓋到胸口高，離 2 到 3 公尺。', ready: {short: '腿先打開', say: '面對鏡頭坐好，腿先打開', ok: m => m.spreadPct > 120 && SEATED(m)},
    rules: [
      {id: 'shallow', label: '沒夾到底', short: '再夾緊一點', say: '再夾緊一點', key: 'narrowPct', over: 100, margin: 25},
      {id: 'short', label: '沒打開到底', short: '再打開一點', say: '回去時再打開一點', key: 'widePct', under: 140, margin: 25},
      {...tooFast('慢慢打開'), label: '打開太快', short: '慢慢打開'},
    ],
    numbers: {narrowPct: '兩膝最近', widePct: '兩膝最開'}, bar: {key: 'narrowPct', text: '每一下夾多緊', longer: '夾得越緊', from: 220, to: 20},
    notes: {narrowPct: '兩膝距離是跟肩膀寬度比。'},
    demo: {both: {hip: [17, 0], shoulder: [34, 100], elbow: [50, 46], wrist: [36, 0]}, start: {knee: [74, -10], ankle: [74, -90]}, end: {knee: [16, -18], ankle: [16, -100]}},
    pads: [[-44, -14, 44, -14]],
  },
  {
    id: 'calf-raise', name: '站姿提踵', group: '腿', view: 'side', needs: ['hip', 'knee', 'ankle', 'toe'], faces: ['ankle', 'toe'],
    signal: 'footDeg', start: 'bent', swing: 14, lift: 1, stays: {hipPct: 70}, early: true,
    place: '手機放在身體側面，約膝蓋高，離 1.5 到 2.5 公尺。從髖到腳尖都要拍得到，腳不能被擋住。', ready: {short: '腳跟先放低', say: '腳跟先放低', ok: m => m.footDeg < 135 && m.kneeDeg > 145 && m.joints.knee.y - m.joints.hip.y > 0.7 * Math.hypot(m.joints.ankle.x - m.joints.knee.x, m.joints.ankle.y - m.joints.knee.y)},
    rules: [
      {id: 'short', label: '踮不夠高', short: '再踮高一點', say: '再踮高一點', key: 'straightDeg', under: 138, margin: 8},
      {id: 'shallow', label: '腳跟沒放低', short: '腳跟再低', say: '腳跟再放低一點', key: 'bentDeg', over: 128, margin: 8},
      tooFast('慢慢放下來'),
    ],
    numbers: {straightDeg: '腳踝最直', bentDeg: '腳踝最彎'}, bar: {key: 'straightDeg', text: '每一下踮多高', longer: '踮得越高', from: 105, to: 165},
    notes: {straightDeg: '腳踝角度是小腿和腳掌的夾角，腳平放大約 120°，踮腳會變大。'},
    demo: {both: {trunk: 90, hand: [12, -108]}, start: {hip: [0, 168], ankle: [0, 0], toe: -28}, end: {hip: [19, 186], ankle: [19, 18], toe: -66}},
  },
  {
    id: 'deadlift', name: '硬舉', group: '背和髖', view: 'side', needs: LEGS, faces: ['ankle', 'toe'],
    signal: 'hipDeg', start: 'bent', swing: 50, lift: 1, countdown: false, stays: {hipPct: 200},
    place: '手機放在身體側面，約膝蓋到髖部高，離 2.5 到 3 公尺。槓片可能擋住腳，稍微偏前面一點拍。', ready: {short: '彎腰握好槓', say: '彎腰握好槓，停一下', ok: m => m.hipDeg < 125 && m.leanDeg > 25},
    after: '每一下都要放回地上才算。做完最後一下，直接站起來走開就好。',
    rules: [
      {id: 'hips-first', label: '屁股先翹', short: '胸跟著起', say: '胸和髖一起起來', key: 'hipsFirstDeg', over: 15, margin: 10},
      {id: 'short', label: '沒站直', short: '髖推到底', say: '站直，髖往前推到底', key: 'straightDeg', under: 155, margin: 12},
    ],
    numbers: {straightDeg: '髖最直', bentDeg: '髖最彎', hipsFirstDeg: '起身多前傾'}, bar: {key: 'straightDeg', text: '每一下站多直', longer: '站得越直', from: 40, to: 180},
    demo: {both: {ankle: [0, 0]}, start: {hip: [-50, 100], trunk: 32, wrist: [24, 44]}, end: {hip: [0, 168], trunk: 91, wrist: [12, 158]}},
    plate: true,
  },
  {
    id: 'romanian-deadlift', name: '羅馬尼亞硬舉', group: '背和髖', view: 'side', needs: LEGS, faces: ['ankle', 'toe'],
    signal: 'hipDeg', start: 'straight', swing: 40, lift: 1, stays: {hipPct: 200},
    place: '手機放在身體側面，約髖部高，離 2.5 到 3 公尺。', ready: {short: '請站直', say: '拿好重量，先站直', ok: m => m.hipDeg > 150 && m.leanDeg < 25},
    after: '從架上拿起和放回最準。如果最後放回地上，可能會多算 1 下。',
    rules: [
      {id: 'shallow', label: '髖推不夠後', short: '屁股往後', say: '屁股再往後推', key: 'bentDeg', over: 110, margin: 12},
      {id: 'knees', label: '膝蓋太彎', short: '膝蓋少彎', say: '膝蓋少彎一點，用髖往後', key: 'kneeDeg', under: 115, margin: 15},
      {id: 'short', label: '沒站直', short: '髖推到底', say: '站直，髖往前推到底', key: 'straightDeg', under: 150, margin: 12},
      tooFast('慢慢放下去'),
    ],
    numbers: {bentDeg: '髖最彎', kneeDeg: '膝蓋最彎', straightDeg: '髖最直'}, bar: {key: 'bentDeg', text: '每一下彎多深', longer: '彎得越深', from: 170, to: 25},
    demo: {both: {ankle: [0, 0]}, start: {hip: [0, 168], trunk: 90, wrist: [14, 158]}, end: {hip: [-40, 157], trunk: 14, wrist: [28, 72]}},
    plate: true,
  },
  {
    id: 'seated-row', name: '坐姿划船', group: '背和髖', view: 'side', needs: ARMS, faces: ['hip', 'knee'],
    signal: 'elbowDeg', start: 'straight', swing: 35, lift: -1, stays: SITTING, grip: 'wrist', words: ['放回', '拉'],
    place: PHONE_SIDE + NOT_BEHIND, ready: {short: '手先伸直', say: '握好把手，手先伸直', ok: m => m.elbowDeg > 135 && m.hipDeg < 145},
    rules: [
      {id: 'sway', label: '身體晃動', short: '身體別晃', say: '身體別晃，用背拉', key: 'swayDeg', over: 25, margin: 12},
      {id: 'shallow', label: '沒拉到底', short: '再往後拉', say: '手肘再往後拉', key: 'bentDeg', over: 105, margin: 12},
      {id: 'short', label: '手沒伸直', short: '手放直一點', say: '放回去時手再伸直一點', key: 'straightDeg', under: 140, margin: 12},
      tooFast('慢慢放回去'),
    ],
    numbers: {bentDeg: '手肘最彎', straightDeg: '手肘最直', swayDeg: '身體晃動'}, bar: {key: 'bentDeg', text: '每一下拉多深', longer: '拉得越深', from: 170, to: 40},
    demo: {both: {ankle: [146, -14], toe: 80, elbow: -1}, start: {trunk: 88, hand: [102, -42]}, end: {trunk: 97, hand: [42, -58]}},
    pads: [[-40, -14, 60, -14]],
  },
  {
    id: 'lat-pulldown', name: '滑輪下拉', group: '背和髖', view: 'side', needs: ARMS, faces: ['hip', 'knee'],
    signal: 'elbowDeg', start: 'straight', swing: 35, lift: -1, stays: SITTING, grip: 'wrist', pace: 'wrist', words: ['放回', '拉'],
    place: PHONE_SIDE + '手舉高時也要拍得到。' + NOT_BEHIND, ready: {short: '手先伸直', say: '坐好握住把手，手先伸直', ok: m => m.elbowDeg > 130 && m.joints.wrist.y < m.joints.shoulder.y},
    rules: [
      {id: 'sway', label: '身體晃動', short: '身體別晃', say: '身體別往後倒', key: 'swayDeg', over: 25, margin: 12},
      {id: 'shallow', label: '沒拉到底', short: '再拉低一點', say: '再往下拉一點', key: 'bentDeg', over: 105, margin: 12},
      {id: 'short', label: '手沒伸直', short: '手放直一點', say: '放回去時手再伸直一點', key: 'straightDeg', under: 135, margin: 12},
      tooFast('慢慢放回去'),
    ],
    numbers: {bentDeg: '手肘最彎', straightDeg: '手肘最直', swayDeg: '身體晃動'}, bar: {key: 'bentDeg', text: '每一下拉多低', longer: '拉得越低', from: 170, to: 40},
    demo: {both: {thigh: 0, shank: -90, elbow: -1}, start: {trunk: 92, hand: [30, 105]}, end: {trunk: 100, hand: [36, 14]}},
    pads: [[-30, -14, 34, -14], [44, 16, 74, 16]],
  },
  {
    id: 'pull-up', name: '引體向上', group: '背和髖', view: 'front', half: true, from: '正面或背面', needs: ['shoulder', 'hip'], faces: ['shoulder', 'elbow'],
    signal: 'toHandsPct', start: 'bent', swing: 35, lift: 1, countdown: false, early: true, stays: {hanging: true, hipPct: 200}, grip: 'wrist', words: ['放下', '拉'],
    anyAngle: true,
    place: '手機放在正前方或正後方，約胸口高，離 2.5 到 3 公尺。手和槓都要拍得到。', after: '上槓吊好，聽到「開始」再拉。', ready: {short: '先吊好', say: '握住槓吊好，手伸直', ok: m => m.joints.wrist.v > 0.5 && m.elbowDeg > 135 && m.joints.wrist.y < m.joints.shoulder.y - 0.5 * m.trunk},
    rules: [
      {id: 'shallow', label: '沒拉到頂', short: '再拉高一點', say: '再拉高一點，下巴過槓', key: 'toHandsPct', under: 65, margin: 10},
      {id: 'short', label: '手沒放直', short: '手放直一點', say: '下來時手再放直一點', key: 'leftPct', over: 18, fixed: true},
      tooFast('慢慢放下來'),
    ],
    numbers: {toHandsPct: '拉高', leftPct: '離吊直還差'}, bar: {key: 'toHandsPct', text: '每一下拉多高', longer: '拉得越高', from: 0, to: 100},
    notes: {toHandsPct: '拉高 0% 是吊直，100% 是肩膀到手的高度。'},
    demo: {both: {wrist: [58, 207]}, start: {hip: [17, 0], shoulder: [34, 100], elbow: [50, 155], knee: [18, -85], ankle: [16, -168]}, end: {hip: [17, 95], shoulder: [34, 195], elbow: [84, 152], knee: [18, 10], ankle: [16, -73]}},
    pads: [[-90, 210, 90, 210]],
  },
  {
    id: 'bent-row', name: '俯身划船（啞鈴、槓鈴）', group: '背和髖', view: 'side', needs: ARMS, faces: ['hip', 'shoulder'],
    signal: 'elbowDeg', start: 'straight', swing: 35, lift: -1, stays: {trunkDeg: 45, hipPct: 70}, countdown: false, early: true, words: ['放下', '拉'],
    place: '手機放在身體側面，約髖部高，離 2 到 3 公尺。單手划船時，放在拿啞鈴的那一側。', ready: {short: '彎腰手伸直', say: '彎腰拿好重量，手先伸直', ok: m => m.elbowDeg > 130 && m.leanDeg > 30 && m.joints.wrist.y > m.joints.shoulder.y},
    rules: [
      {id: 'sway', label: '身體晃動', short: '身體別晃', say: '身體別晃，用背拉', key: 'swayDeg', over: 35, margin: 12},
      {id: 'shallow', label: '沒拉到底', short: '手肘再拉高', say: '手肘再往上拉', key: 'bentDeg', over: 105, margin: 12},
      {id: 'short', label: '手沒伸直', short: '手放直一點', say: '放下時手再伸直一點', key: 'straightDeg', under: 132, margin: 12},
      tooFast('慢慢放下來'),
    ],
    numbers: {bentDeg: '手肘最彎', straightDeg: '手肘最直', swayDeg: '身體晃動'}, bar: {key: 'bentDeg', text: '每一下拉多高', longer: '拉得越高', from: 170, to: 40},
    demo: {both: {ankle: [6, 0], hip: [-46, 150], elbow: -1}, start: {trunk: 14, hand: [0, -110]}, end: {trunk: 17, hand: [-28, -36]}},
    plate: true,
  },
  {
    id: 'chest-press', name: '坐姿胸推', group: '胸和肩', view: 'side', needs: ARMS, faces: ['hip', 'knee'],
    signal: 'elbowDeg', start: 'bent', swing: 30, lift: 1, stays: SITTING, grip: 'wrist', words: ['收回', '推出'],
    place: PHONE_SIDE + NOT_BEHIND, ready: {short: '手先收回', say: '握好把手，先收在胸前', ok: m => m.elbowDeg < 135 && m.hipDeg < 145},
    rules: [
      {id: 'short', label: '沒推到底', short: '再推遠一點', say: '再推遠一點', key: 'straightDeg', under: 140, margin: 12},
      {id: 'shallow', label: '沒收回來', short: '收回多一點', say: '收回來再深一點', key: 'bentDeg', over: 115, margin: 12},
      sway(15, '背離開墊子', '背貼好墊子', '背貼好墊子'),
      {...tooFast('慢慢收回來'), label: '收太快', short: '慢慢收回'},
    ],
    numbers: {straightDeg: '手肘最直', bentDeg: '手肘最彎'}, bar: {key: 'straightDeg', text: '每一下推多遠', longer: '推得越遠', from: 50, to: 180},
    demo: {both: {trunk: 98, thigh: -2, shank: -92, elbow: -1}, start: {hand: [26, -22]}, end: {hand: [108, -18]}},
    pads: [[-24, -14, 54, -14], [-24, -14, -38, 100]],
  },
  {
    id: 'bench-press', name: '臥推', group: '胸和肩', view: 'side', needs: ARMS, faces: ['shoulder', 'hip'],
    signal: 'elbowDeg', start: 'straight', swing: 35, lift: 1, stays: {trunkDeg: 30, hipPct: 60}, grip: 'wrist', pace: 'wrist',
    anyAngle: true, from: '斜前方',
    place: '手機放在腳那一側的斜前方，約 45 度，比椅子高一點，離 2 到 3 公尺。從正側面拍，槓片會擋住手，數不準。', ready: {short: '手先伸直', say: '躺好，把槓撐起來，手伸直', ok: m => m.elbowDeg > 135 && m.leanDeg > 25},
    rules: [
      {id: 'shallow', label: '放不夠低', short: '再放低一點', say: '再放低一點', key: 'bentDeg', over: 100, margin: 12},
      {id: 'short', label: '沒推到底', short: '手推直', say: '推到手伸直', key: 'straightDeg', under: 135, margin: 12},
      tooFast('慢慢放下來'),
    ],
    numbers: {bentDeg: '手肘最彎', straightDeg: '手肘最直'}, bar: {key: 'bentDeg', text: '每一下放多低', longer: '放得越低', from: 170, to: 15},
    demo: {both: {trunk: 180, ankle: [82, -78], elbow: -1}, start: {hand: [6, 110]}, end: {hand: [24, 24]}},
    pads: [[-140, -14, 26, -14]], plate: true,
  },
  {
    id: 'push-up', name: '伏地挺身', group: '胸和肩', view: 'side', needs: ['shoulder', 'elbow', 'wrist', 'hip', 'ankle'], faces: ['ankle', 'shoulder'],
    signal: 'elbowDeg', start: 'straight', swing: 35, lift: 1, stays: {trunkDeg: 45}, words: ['下去', '起來'],
    place: '把手機橫著立在地上或矮凳上，在身體側面，離 2 到 3 公尺。從頭到腳都要拍得到。', ready: {short: '撐好手伸直', say: '撐好，手伸直，身體拉平', ok: m => m.elbowDeg > 140 && m.leanDeg > 45},
    rules: [
      {id: 'sag', label: '腰往下掉', short: '肚子收緊', say: '肚子收緊，腰別往下掉', key: 'sagDeg', over: 10, margin: 7},
      {id: 'pike', label: '屁股翹太高', short: '屁股放低', say: '屁股放低，身體拉平', key: 'pikeDeg', over: 18, margin: 10},
      {id: 'shallow', label: '下去不夠低', short: '再低一點', say: '再低一點', key: 'bentDeg', over: 100, margin: 12},
      {id: 'short', label: '手沒推直', short: '手推直', say: '推到手伸直', key: 'straightDeg', under: 145, margin: 12},
      {...tooFast('慢慢下去'), label: '下去太快', short: '慢慢下去'},
    ],
    numbers: {bentDeg: '手肘最彎', straightDeg: '手肘最直', sagDeg: '腰往下掉', pikeDeg: '屁股翹高'}, bar: {key: 'bentDeg', text: '每一下下去多低', longer: '下去越低', from: 170, to: 50},
    demo: {both: {ankle: [-247, 12], wrist: [0, 0], elbow: 1, toe: -65}, start: {hip: [-88, 74], trunk: 21}, end: {hip: [-78, 23], trunk: 4}},
  },
  {
    id: 'dip', name: '雙槓撐體', group: '胸和肩', view: 'side', needs: ['shoulder', 'hip'], faces: ['hip', 'knee'],
    signal: 'toHandsPct', start: 'bent', swing: 22, lift: -1, stays: {trunkDeg: 60, handPct: 60}, grip: 'wrist', countdown: false, early: true, words: ['下去', '撐起'], from: '側面或斜前方',
    anyAngle: true,
    place: '手機放在身體側面，約胸口高，離 2 到 3 公尺。可以稍微偏前面。手和肩膀都要拍得到。', after: '先撐上去停好，聽到「開始」再做。', ready: {short: '手先撐直', say: '撐好，手先伸直', ok: m => m.joints.wrist.v > 0.5 && m.elbowDeg > 125 && m.joints.wrist.y > m.joints.shoulder.y + 0.5 * m.trunk},
    rules: [
      {id: 'shallow', label: '下去不夠低', short: '再低一點', say: '再下去一點', key: 'toHandsPct', under: 35, margin: 8},
      {id: 'short', label: '手沒撐直', short: '手撐直', say: '起來時手撐直', key: 'leftPct', over: 12, fixed: true},
      {...tooFast('慢慢下去'), label: '下去太快', short: '慢慢下去'},
    ],
    numbers: {toHandsPct: '下降幅度', leftPct: '離撐直還差'}, bar: {key: 'toHandsPct', text: '每次下降多少', longer: '下降越多', from: 0, to: 80},
    notes: {toHandsPct: '下降幅度是肩膀往手靠近的比例，手撐直是 0%。'},
    demo: {both: {wrist: [0, 0], elbow: 1, thigh: -84, shank: -140}, start: {hip: [-17, 9], trunk: 80}, end: {hip: [-28, -39], trunk: 65}},
    pads: [[-70, -5, 70, -5]],
  },
  {
    id: 'chest-fly', name: '蝴蝶機夾胸', group: '胸和肩', view: 'front', needs: ['shoulder', 'elbow', 'wrist', 'hip'], faces: ['hip', 'knee'],
    signal: 'closePct', start: 'bent', swing: 40, lift: 1, drift: 40, stays: {trunkDeg: 40, hipPct: 60}, grip: 'wrist', words: ['打開', '夾'],
    place: '手機放在正前方，約胸口高，離 2 到 3 公尺。手完全打開時也要拍得到。', ready: {short: '手先打開', say: '面對鏡頭坐好，手先打開', ok: m => m.handGap > 2},
    rules: [
      {id: 'shallow', label: '沒夾到底', short: '再夾緊一點', say: '兩手再靠近一點', key: 'closePct', under: 62, margin: 12},
      {id: 'short', label: '沒打開到底', short: '再打開一點', say: '回去時再打開一點', key: 'leftPct', over: 25, fixed: true},
      {...tooFast('慢慢打開'), label: '打開太快', short: '慢慢打開'},
    ],
    numbers: {closePct: '兩手靠近', leftPct: '離打開還差'}, bar: {key: 'closePct', text: '每一下夾多緊', longer: '夾得越緊', from: 0, to: 100},
    notes: {closePct: '兩手靠近 0% 是剛開始打開的位置，100% 是兩手碰在一起。'},
    demo: {both: {hip: [17, 0], shoulder: [34, 100], knee: [30, -22], ankle: [30, -104]}, start: {elbow: [92, 96], wrist: [140, 94]}, end: {elbow: [58, 82], wrist: [10, 88]}},
    pads: [[-44, -14, 44, -14]],
  },
  {
    id: 'lateral-raise', name: '側平舉（正面）', group: '胸和肩', view: 'front', needs: ['shoulder', 'elbow', 'wrist', 'hip'], faces: ['hip', 'knee'],
    signal: 'armDeg', start: 'bent', swing: 35, lift: 1, stays: {trunkDeg: 40, hipPct: 60},
    place: '手機放在正前方，約胸口高，離 2 到 3 公尺。手舉平時兩手都要拍得到。', ready: {short: '手先放下', say: '面對鏡頭，手先垂在身旁', ok: m => m.armDeg < 55 && m.trunkDeg > 60 && m.trunkDeg < 120},
    rules: [
      {id: 'uneven', label: '兩手不一樣高', short: '兩手一樣高', say: '兩手舉一樣高', key: 'handsPct', over: 45, fixed: true},
      {id: 'short', label: '沒舉到肩膀高', short: '再舉高一點', say: '再舉高一點，到肩膀高', key: 'straightDeg', under: 75, margin: 12},
      {id: 'high', label: '舉太高', short: '到肩高就好', say: '舉到肩膀高就好', key: 'straightDeg', over: 125, margin: 15},
      {id: 'shallow', label: '沒放到底', short: '再放低一點', say: '再放低一點', key: 'bentDeg', over: 55, margin: 12},
      tooFast('慢慢放下來'),
    ],
    numbers: {straightDeg: '手臂最高', bentDeg: '手臂最低', handsPct: '兩手高低差'}, bar: {key: 'straightDeg', text: '每一下舉多高', longer: '舉得越高', from: 20, to: 130},
    notes: {straightDeg: '手臂角度 0° 是垂在身旁，90° 是跟肩膀一樣高。', handsPct: '兩手高低差是跟肩膀寬度比。'},
    demo: {both: {hip: [17, 0], shoulder: [34, 100], knee: [20, -86], ankle: [22, -168]}, start: {elbow: [44, 41], wrist: [48, -10]}, end: {elbow: [93, 98], wrist: [144, 98]}},
  },
  {
    id: 'shoulder-press', name: '肩推（正面）', group: '胸和肩', view: 'front', needs: ARMS, faces: ['hip', 'knee'],
    signal: 'elbowDeg', start: 'bent', swing: 45, lift: 1, stays: {hipPct: 70}, grip: 'wrist', pace: 'wrist',
    place: '手機放在正前方，約胸口高，離 2 到 3 公尺。手舉高時也要拍得到。', ready: {short: '手先放肩旁', say: '面對鏡頭，手先放在肩膀旁', ok: m => m.elbowDeg < 115 && m.trunkDeg > 60 && m.trunkDeg < 120},
    rules: [
      {id: 'uneven', label: '兩手不一樣高', short: '兩手一樣高', say: '兩手推一樣高', key: 'handsPct', over: 30, fixed: true},
      {id: 'short', label: '沒推到頂', short: '再推高一點', say: '再推高一點', key: 'straightDeg', under: 145, margin: 12},
      {id: 'shallow', label: '沒放到底', short: '再放低一點', say: '再放低一點', key: 'bentDeg', over: 95, margin: 15},
      tooFast('慢慢放下來'),
    ],
    numbers: {straightDeg: '手肘最直', bentDeg: '手肘最彎', handsPct: '兩手高低差'}, bar: {key: 'straightDeg', text: '每一下推多高', longer: '推得越高', from: 40, to: 180},
    notes: {handsPct: '兩手高低差是跟肩膀寬度比。'},
    demo: {both: {hip: [17, 0], shoulder: [34, 100], knee: [30, -22], ankle: [30, -104]}, start: {elbow: [66, 56], wrist: [56, 106]}, end: {elbow: [48, 156], wrist: [36, 206]}},
    pads: [[-44, -14, 44, -14]],
  },
  {
    id: 'biceps-curl', name: '二頭彎舉', group: '手臂', view: 'side', needs: ARMS, faces: ['heel', 'toe'],
    signal: 'elbowDeg', start: 'straight', swing: 40, lift: -1, stays: {trunkDeg: 55, hipPct: 60}, words: ['放下', '彎起'],
    place: PHONE_SIDE + NOT_BEHIND, ready: {short: '手先放直', say: '拿好重量，手先放直', ok: m => m.elbowDeg > 135 && m.joints.wrist.y > m.joints.elbow.y},
    after: '兩手一起彎。左右輪流時，只數靠近鏡頭的那隻手。',
    rules: [
      {id: 'sway', label: '身體晃動', short: '身體別晃', say: '身體別往後甩', key: 'swayDeg', over: 15, margin: 8},
      {id: 'drift', label: '手肘往前跑', short: '手肘別動', say: '手肘貼著身體，別往前跑', key: 'driftDeg', over: 50, margin: 15},
      {id: 'shallow', label: '沒彎到底', short: '再彎高一點', say: '再彎高一點', key: 'bentDeg', over: 85, margin: 12},
      {id: 'short', label: '手沒放直', short: '手放直一點', say: '放下時手再伸直一點', key: 'straightDeg', under: 135, margin: 12},
      tooFast('慢慢放下來'),
    ],
    numbers: {bentDeg: '手肘最彎', straightDeg: '手肘最直', swayDeg: '身體晃動', driftDeg: '上臂擺動'}, bar: {key: 'bentDeg', text: '每一下彎多高', longer: '彎得越高', from: 170, to: 30},
    demo: {both: {hip: [0, 168], ankle: [0, 0], trunk: 90, elbow: -1}, start: {hand: [12, -109]}, end: {hand: [44, -14]}},
    plate: true,
  },
  {
    id: 'triceps-pushdown', name: '三頭下壓', group: '手臂', view: 'side', needs: ARMS, faces: ['heel', 'toe'],
    signal: 'elbowDeg', start: 'bent', swing: 30, lift: 1, stays: {trunkDeg: 40, hipPct: 60}, grip: 'wrist', words: ['放回', '下壓'],
    place: PHONE_SIDE + NOT_BEHIND, ready: {short: '手肘先彎', say: '握好把手，手肘先彎起來', ok: m => m.elbowDeg < 120 && m.joints.elbow.y > m.joints.shoulder.y && m.leanDeg < 55},
    rules: [
      {id: 'sway', label: '身體晃動', short: '身體別晃', say: '身體別晃，用手壓', key: 'swayDeg', over: 15, margin: 8},
      {id: 'drift', label: '手肘跑掉', short: '手肘別動', say: '手肘夾緊，別跟著動', key: 'driftDeg', over: 40, margin: 15},
      {id: 'short', label: '沒壓到底', short: '手再壓直', say: '壓到手伸直', key: 'straightDeg', under: 142, margin: 12},
      {id: 'shallow', label: '沒彎回來', short: '再彎回多點', say: '回來時手肘再彎一點', key: 'bentDeg', over: 112, margin: 12},
      tooFast('慢慢放回來'),
    ],
    numbers: {straightDeg: '手肘最直', bentDeg: '手肘最彎', swayDeg: '身體晃動', driftDeg: '上臂擺動'}, bar: {key: 'straightDeg', text: '每一下壓多直', longer: '壓得越直', from: 50, to: 180},
    demo: {both: {hip: [0, 168], ankle: [0, 0], trunk: 82, elbow: -1}, start: {hand: [46, -20]}, end: {hand: [16, -108]}},
    pads: [[96, 0, 96, 300]],
  },
  {
    id: 'crunch', name: '捲腹', group: '核心', view: 'side', needs: ['ear', 'shoulder', 'hip', 'knee'], faces: ['hip', 'knee'],
    signal: 'riseDeg', start: 'bent', swing: 10, lift: 1, stays: {trunkDeg: 55, hipPct: 50}, words: ['躺回', '捲起'],
    place: FLOOR + '從頭到膝蓋都要拍得到。', ready: {short: '先躺平', say: '膝蓋彎起來，先躺平', ok: m => Math.abs(m.riseDeg) < 25 && m.leanDeg > 60},
    rules: [
      {id: 'short', label: '捲不夠高', short: '再捲高一點', say: '肩膀再離地高一點', key: 'straightDeg', under: 20, margin: 5},
      {...tooFast('慢慢躺回去'), label: '躺回太快', short: '慢慢躺回'},
    ],
    numbers: {straightDeg: '捲起角度'}, bar: {key: 'straightDeg', text: '每一下捲多高', longer: '捲得越高', from: 0, to: 50},
    notes: {straightDeg: '角度是髖到頭的連線和地面的夾角，躺平是 0°。'},
    demo: {both: {hip: [0, 0], ankle: [92, -8]}, start: {trunk: 178, hand: [26, 34]}, end: {trunk: 154, hand: [34, 28]}},
    pads: [[-140, -16, 140, -16]],
  },
  {
    id: 'sit-up', name: '仰臥起坐', group: '核心', view: 'side', needs: ['ear', 'shoulder', 'hip', 'knee'], faces: ['hip', 'knee'],
    signal: 'riseDeg', start: 'bent', swing: 30, lift: 1, stays: {hipPct: 60}, words: ['躺回', '起來'],
    place: FLOOR + '從頭到膝蓋都要拍得到，坐起來時頭也要在畫面裡。', after: '最後一下也要躺回去才算。', ready: {short: '先躺平', say: '膝蓋彎起來，先躺平', ok: m => Math.abs(m.riseDeg) < 40 && m.leanDeg > 45},
    rules: [
      {id: 'short', label: '沒坐起來', short: '再坐高一點', say: '再坐起來一點', key: 'straightDeg', under: 60, margin: 12},
      {id: 'shallow', label: '沒躺回去', short: '再躺低一點', say: '再躺回去一點', key: 'bentDeg', over: 40, margin: 12},
      {...tooFast('慢慢躺回去'), label: '躺回太快', short: '慢慢躺回'},
    ],
    numbers: {straightDeg: '坐起角度', bentDeg: '躺回角度'}, bar: {key: 'straightDeg', text: '每一下坐多高', longer: '坐得越高', from: 0, to: 110},
    notes: {straightDeg: '角度是髖到頭的連線和地面的夾角，躺平是 0°，坐直是 90°。'},
    demo: {both: {hip: [0, 0], ankle: [92, -8]}, start: {trunk: 176, hand: [26, 34]}, end: {trunk: 84, hand: [36, -14]}},
    pads: [[-140, -16, 140, -16]],
  },
  {
    id: 'plank', name: '棒式', group: '核心', view: 'side', needs: ['shoulder', 'hip', 'knee', 'ankle'], faces: ['ankle', 'shoulder'], hold: true,
    signal: 'hipDeg', stays: {trunkDeg: 35, hipPct: 70, kneeDeg: 148, proppedPct: 25, offKnees: true}, early: true, countdown: false,
    place: FLOOR + '從頭到腳都要拍得到。', ready: {short: '撐好身體', say: '撐好，身體拉平', ok: m => m.leanDeg > 50 && m.kneeDeg > 152 && Math.abs(m.lineDeg) < 30 && m.proppedPct > 30 && !m.knelt},
    after: '計時，不計次。每 10 秒看一次姿勢。膝蓋著地會停止計時，沒停就按「結束」。',
    rules: [
      {id: 'sag', label: '腰往下掉', short: '肚子收緊', say: '肚子收緊，腰別往下掉', key: 'sagDeg', over: 10, margin: 7},
      {id: 'pike', label: '屁股翹太高', short: '屁股放低', say: '屁股放低，身體拉平', key: 'pikeDeg', over: 28, margin: 10},
    ],
    numbers: {sagDeg: '腰往下掉', pikeDeg: '屁股翹高'}, notes: {sagDeg: '角度是髖部偏離肩膀到腳踝那條直線多少。'}, bar: {key: 'sec', text: '每一段撐多久', longer: '撐得越久', from: 0, to: 10},
    demo: {both: {ankle: [-267, 22], hip: [-99, 46], trunk: 8, wrist: [52, 0], elbow: -1, toe: -65}, start: {}, end: {}},
  },
];

const near = {id: 'near', label: '距離剛好', short: '請靠近', say: '請靠近一點', ok: ({m}) => !!m && m.trunk > 0.1};
const partsOf = needs => {
  const has = n => needs.includes(n), from = has('ear') ? '頭' : has('shoulder') ? '肩膀' : '髖部', to = has('toe') ? '腳尖' : has('ankle') ? '腳' : has('knee') ? '膝蓋' : '';
  return to ? `從${from}到${to}` : '肩膀、手和髖部';
};
const checksOf = spec => [
  ...squat.SETUP_CHECKS.filter(c => c.id === 'light' || c.id === 'level'),
  {id: 'body', label: '該看的部位入鏡', short: '請退後', say: `請退後，${partsOf(spec.needs)}都要入鏡`, ok: ({m}) => !!m?.seen},
  near,
  ...spec.anyAngle ? [] : [spec.view === 'side' ? {id: 'side', label: '側面對鏡頭', short: '請轉側面', say: '請讓身體側面對著鏡頭', ok: ({m}) => !!m && m.breadth < 0.45}
    : {id: 'side', label: '正面對鏡頭', short: '請轉正面', say: '請面對鏡頭', ok: ({m}) => !!m && m.breadth > 0.42}],
  {id: 'ready', label: '起始姿勢', short: spec.ready.short, say: spec.ready.say, ok: ({m}) => !!m && spec.ready.ok(m)},
];

// ---- What the page uses ----
// Every exercise has: id, name, group, view, place, per (what a set is counted in), rules, rule(id), demo, joint (the one that does the work), side(points), look(points, aspect, side),
// check(points, aspect, env), ready(m), number(m), drift, countdown, early, inPlace(m, stance), settings(depth, baseline), baseline(reps), stance(frames), counter(stance, settings).
const JOINT = {kneeDeg: 'knee', hipDeg: 'hip', elbowDeg: 'elbow', dropPct: 'knee', footDeg: 'ankle', armDeg: 'shoulder', spreadPct: 'knee', toHandsPct: 'shoulder', closePct: 'wrist', riseDeg: 'shoulder'};
const withRules = ex => ({pads: [], per: ex.hold ? '秒' : '下', ...ex, rule: id => [...ex.rules, squat.UNCLEAR].find(r => r.id === id)});

function cycleExercise(spec) {
  const checks = checksOf(spec);
  return withRules({
    countdown: true, words: ['放下', '出力'], ...spec, kind: 'cycle', joint: JOINT[spec.signal],
    drift: spec.drift ?? 15, // moving this much while waiting means not ready yet
    side: points => cycle.clearerSide(points, spec.needs),
    look: (points, aspect, side) => cycle.look(points, aspect, side, spec),
    check(points, aspect, env) {
      const m = points && cycle.look(points, aspect, cycle.clearerSide(points, spec.needs), spec);
      return checks.map(c => ({...c, ok: c.ok({m, env}), measured: c.measured?.({m, env}) ?? true}));
    },
    ready: m => m.seen && spec.ready.ok(m), number: m => spec.signal === 'dropPct' ? m.thighShare * 100 : spec.signal === 'toHandsPct' ? m.shoulderY * 100 : spec.signal === 'closePct' ? m.handGap * 100 : m[spec.signal],
    inPlace: (m, stance) => cycle.inPlace(m, stance, spec),
    settings: (_, baseline) => cycle.makeSettings(spec, baseline), baseline: reps => cycle.makeBaseline(spec, reps),
    stance: cycle.makeStance, counter: (stance, settings) => (spec.hold ? cycle.createHold : cycle.createCounter)(spec, stance, settings),
  });
}

// Squats seen from the side. With a bar the balance estimate is wrong, because it only knows the weight of the body.
function squatExercise({leaves = [], leanLimitDeg, standing, ...ex}) {
  const rules = squat.RULES.filter(r => !leaves.includes(r.id));
  return withRules({
    countdown: true, group: '腿', view: 'side', kind: 'squat', joint: 'hip', drift: Infinity, balance: !leaves.includes('balance'),
    ready: m => m.seen && (standing ? standing(m) : m.thighDeg > 70), number: m => m.thighDeg, ...ex, rules,
    side: squat.nearSide, look: squat.measure,
    check: (points, aspect, env) => squat.checkSetup(points, aspect, env).map(c => c.id === 'upright' && standing && points ? {...c, ok: standing(squat.measure(points, aspect, squat.nearSide(points)))} : c), inPlace: () => true,
    settings: (depth, baseline) => ({...squat.makeSettings(depth, baseline), ...leanLimitDeg && !baseline ? {leanLimitDeg} : {}}), baseline: squat.makeBaseline,
    stance: squat.makeStance, counter: (stance, settings) => squat.createCounter(stance, settings, rules),
  });
}
const SQUAT_PLACE = '手機架在髖部高度，擺正，在身體側面，離 2.5 到 3 公尺。腳要看得到。';
const SQUATS = [
  {id: 'squat', name: '徒手深蹲', place: SQUAT_PLACE, demo: {both: {ankle: [0, 0]}, start: {hip: [6, 168], trunk: 88, hand: [98, -14]}, end: {hip: [-44, 86], trunk: 50, hand: [98, 4]}}},
  {id: 'barbell-squat', name: '槓鈴深蹲', leaves: ['balance'], leanLimitDeg: 55, place: SQUAT_PLACE + '槓片可能擋住肩膀，擋到就稍微往前或往後移。',
    demo: {both: {ankle: [0, 0], elbow: -1}, start: {hip: [0, 168], trunk: 84, hand: [12, 8]}, end: {hip: [-60, 88], trunk: 48, hand: [14, 0]}}, plate: true},
  {id: 'smith-squat', name: '史密斯深蹲', leaves: ['balance'], standing: m => m.kneeDeg > 150 && m.thighDeg > 60 && Math.abs(m.leanDeg) < 25, // the feet stand in front of the bar
    place: SQUAT_PLACE + '避開器材的柱子，別讓它擋在身體前面。',
    demo: {both: {ankle: [22, 0], elbow: -1}, start: {hip: [0, 166], trunk: 88, hand: [12, 8]}, end: {hip: [-38, 82], trunk: 66, hand: [14, 2]}}, plate: true},
];

export const EXERCISES = [...SQUATS.map(squatExercise), ...CYCLES.map(cycleExercise)];
export const exerciseById = id => EXERCISES.find(e => e.id === id) ?? EXERCISES[0];
export const isExercise = id => EXERCISES.some(e => e.id === id);
export const GROUPS = [...new Set(EXERCISES.map(e => e.group))];
