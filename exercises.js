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
// The leg is given by its foot (ankle, bend) or by angles (thigh, shank). The arm by where the hand is: wrist, or hand from the shoulder.
function sidePose({hip = [0, 0], trunk, ankle, thigh, shank, knee = 1, wrist, hand, elbow = -1, toe = 0}) {
  const shoulder = go(hip, trunk, 100), k = ankle ? between(hip, ankle, THIGH, SHANK, knee) : go(hip, thigh, THIGH), a = ankle ?? go(k, shank, SHANK);
  const w = wrist ?? [shoulder[0] + hand[0], shoulder[1] + hand[1]];
  return {shoulder, elbow: between(shoulder, w, UPPER, FORE, elbow), wrist: w, hip, knee: k, ankle: a, toe: go(a, toe, FOOT)};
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
// faces: from the first to the second joint is forward. stays: how far the body may move before it counts as having got up. footPct only where no plate covers the feet. hipDeg: straighter than this is standing.
// grip: the joint that holds or stands on the weight, which must be back where it was for a rep to count. Only where the machine or rack fixes that place. pace: time the rep by the height of this joint.
// words: what the two halves of a rep are called, when 放下 and 出力 do not fit.
// anyAngle: may be filmed at a slant.
// bar: what a longer bar on the chart means, and the values at no bar and at a full one.
const LEGS = ['shoulder', 'hip', 'knee', 'ankle'], ARMS = ['shoulder', 'elbow', 'wrist', 'hip'];
const SITTING = {trunkDeg: 50, hipPct: 60}; // well past the sway that is only flagged
const CYCLES = [
  {
    id: 'squat-front', name: '深蹲（正面看膝蓋）', group: '腿', view: 'front', needs: ['shoulder', 'hip', 'knee', 'ankle'], faces: ['hip', 'knee'],
    signal: 'dropPct', start: 'bent', swing: 22, lift: -1, unit: '%', words: ['下蹲', '起身'],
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
    signal: 'kneeDeg', start: 'straight', swing: 35, lift: 1, unit: '°', stays: {trunkDeg: 30, hipPct: 150, footPct: 60}, words: ['下去', '起來'],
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
    signal: 'kneeDeg', start: 'either', swing: 25, lift: 1, unit: '°', stays: {...SITTING, hipPct: 150, hipDeg: 155}, grip: 'ankle', // on some machines the seat slides, not the plate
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
    signal: 'kneeDeg', start: 'bent', swing: 30, lift: 1, unit: '°', stays: SITTING,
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
    signal: 'kneeDeg', start: 'straight', swing: 30, lift: -1, unit: '°', stays: SITTING,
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
    id: 'deadlift', name: '硬舉', group: '背和髖', view: 'side', needs: LEGS, faces: ['ankle', 'toe'],
    signal: 'hipDeg', start: 'bent', swing: 50, lift: 1, unit: '°', countdown: false, stays: {hipPct: 200},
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
    signal: 'hipDeg', start: 'straight', swing: 40, lift: 1, unit: '°', stays: {hipPct: 200},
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
    signal: 'elbowDeg', start: 'straight', swing: 35, lift: -1, unit: '°', stays: SITTING, grip: 'wrist', words: ['放回', '拉'],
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
    signal: 'elbowDeg', start: 'straight', swing: 35, lift: -1, unit: '°', stays: SITTING, grip: 'wrist', pace: 'wrist', words: ['放回', '拉'],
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
    id: 'chest-press', name: '坐姿胸推', group: '胸和肩', view: 'side', needs: ARMS, faces: ['hip', 'knee'],
    signal: 'elbowDeg', start: 'bent', swing: 30, lift: 1, unit: '°', stays: SITTING, grip: 'wrist', words: ['收回', '推出'],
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
    signal: 'elbowDeg', start: 'straight', swing: 35, lift: 1, unit: '°', stays: {trunkDeg: 30, hipPct: 60}, grip: 'wrist', pace: 'wrist',
    anyAngle: true,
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
    signal: 'elbowDeg', start: 'straight', swing: 35, lift: 1, unit: '°', stays: {trunkDeg: 45}, words: ['下去', '起來'],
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
    id: 'shoulder-press', name: '肩推（正面）', group: '胸和肩', view: 'front', needs: ARMS, faces: ['hip', 'knee'],
    signal: 'elbowDeg', start: 'bent', swing: 45, lift: 1, unit: '°', stays: {hipPct: 70}, grip: 'wrist', pace: 'wrist',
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
];

const near = {id: 'near', label: '距離剛好', short: '請靠近', say: '請靠近一點', ok: ({m}) => !!m && m.trunk > 0.1};
const checksOf = spec => [
  ...squat.SETUP_CHECKS.filter(c => c.id === 'light' || c.id === 'level'),
  {id: 'body', label: '該看的部位入鏡', short: '請退後', say: `請退後，${spec.needs.includes('ankle') ? '從肩膀到腳' : '肩膀、手和髖部'}都要入鏡`, ok: ({m}) => !!m?.seen},
  near,
  ...spec.anyAngle ? [] : [spec.view === 'side' ? {id: 'side', label: '側面對鏡頭', short: '請轉側面', say: '請讓身體側面對著鏡頭', ok: ({m}) => !!m && m.breadth < 0.45}
    : {id: 'side', label: '正面對鏡頭', short: '請轉正面', say: '請面對鏡頭', ok: ({m}) => !!m && m.breadth > 0.42}],
  {id: 'ready', label: '起始姿勢', short: spec.ready.short, say: spec.ready.say, ok: ({m}) => !!m && spec.ready.ok(m)},
];

// ---- What the page uses ----
// Every exercise has: id, name, group, view, place, rules, rule(id), demo, joint (the one that does the work), side(points), look(points, aspect, side),
// check(points, aspect, env), ready(m), number(m), drift, countdown, inPlace(m, stance), settings(depth, baseline), baseline(reps), stance(frames), counter(stance, settings).
const JOINT = {kneeDeg: 'knee', hipDeg: 'hip', elbowDeg: 'elbow', dropPct: 'knee'};
const withRules = ex => ({pads: [], ...ex, rule: id => [...ex.rules, squat.UNCLEAR].find(r => r.id === id)});

function cycleExercise(spec) {
  const checks = checksOf(spec);
  return withRules({
    countdown: true, words: ['放下', '出力'], ...spec, kind: 'cycle', joint: JOINT[spec.signal],
    drift: 15, // moving this much while waiting means not ready yet
    side: points => cycle.clearerSide(points, spec.needs),
    look: (points, aspect, side) => cycle.look(points, aspect, side, spec),
    check(points, aspect, env) {
      const m = points && cycle.look(points, aspect, cycle.clearerSide(points, spec.needs), spec);
      return checks.map(c => ({...c, ok: c.ok({m, env}), measured: c.measured?.({m, env}) ?? true}));
    },
    ready: m => m.seen && spec.ready.ok(m), number: m => spec.signal === 'dropPct' ? m.thighShare * 100 : m[spec.signal],
    inPlace: (m, stance) => cycle.inPlace(m, stance, spec),
    settings: (_, baseline) => cycle.makeSettings(spec, baseline), baseline: reps => cycle.makeBaseline(spec, reps),
    stance: cycle.makeStance, counter: (stance, settings) => cycle.createCounter(spec, stance, settings),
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
