// Saved sets, and the text made from them. No page and no storage here.
// A set: {id: start time in ms, sec, reason, model, settings, pictures, clearPictures, reps, trace}. reps and settings come from squat.js.
import {ruleById, makeBaseline} from './squat.js';

export const STORE = 'squat-coach-v2'; // the name it is saved under
const VERSION = 'v2', MAX_SETS = 200, SETS_FOR_CLAUDE = 10;
const one = (x, digits = 0) => (Math.round(x * 10 ** digits) / 10 ** digits || 0).toFixed(digits); // || 0 turns -0 into 0
const mean = a => a.reduce((sum, x) => sum + x, 0) / a.length;
const labels = r => r.flags.map(id => ruleById(id).label).join('、');

export const emptyStore = () => ({sets: [], baseline: null, facing: 'user', depth: '10', model: 'full'});
// Whatever is in the phone's storage: ours, nothing, or damaged.
export function parseStore(text) {
  try {
    const s = JSON.parse(text);
    return Array.isArray(s.sets) ? {...emptyStore(), ...s} : emptyStore();
  } catch { return emptyStore(); }
}
// Newest first. Saving the same set again replaces it, so it can be saved after every rep.
export const withSet = (store, set) => ({...store, sets: [set, ...store.sets.filter(s => s.id !== set.id)].sort((a, b) => b.id - a.id).slice(0, MAX_SETS)});
export const withoutSet = (store, id) => ({...store, sets: store.sets.filter(s => s.id !== id)});
// null when the set has too few good reps to learn from.
export function baselineFrom(set) {
  const b = makeBaseline(set.reps);
  return b && {...b, id: set.id, model: set.model};
}
// Each model is off by its own amount, so a baseline only fits sets measured with the same one.
export const activeBaseline = store => store.baseline?.model === store.model ? store.baseline : null;
export const modelText = {full: '標準', heavy: '精準'};

export const dateText = id => new Date(id).toLocaleString('zh-TW', {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false});
export const depthText = d => Math.abs(d) < 3 ? '大約水平' : d > 0 ? `高於水平 ${one(d)}°` : `低於水平 ${one(-d)}°`;
export const repText = r => r.clear
  ? `${depthText(r.depthDeg)}，前傾 ${one(r.trunkLeanDeg)}°，重心 ${one(r.balancePct)}%，下 ${one(r.downSec, 1)} 秒、上 ${one(r.upSec, 1)} 秒` : '畫面中斷或身體沒看清楚，這下只計次';
export const verdictText = r => labels(r) || '沒有明顯問題';
export const isGood = r => r.clear && !r.flags.length;

export function summarize({reps}) {
  const tally = new Map(), clear = reps.filter(r => r.clear);
  for (const id of reps.flatMap(r => r.flags)) tally.set(id, (tally.get(id) ?? 0) + 1);
  return {
    count: reps.length, good: reps.filter(isGood).length,
    problems: [...tally].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({id, label: ruleById(id).label, n})),
    depthDeg: clear.length ? mean(clear.map(r => r.depthDeg)) : null, trunkLeanDeg: clear.length ? mean(clear.map(r => r.trunkLeanDeg)) : null,
  };
}
// "0 下沒有明顯問題" is easily misread as praise.
export const goodText = ({count, good, problems}) => {
  if (good) return `${good} 下沒有明顯問題`;
  const unclear = problems.find(p => p.id === 'unclear')?.n ?? 0;
  return unclear === count ? '都看不清楚' : unclear ? '每下都有問題或看不清楚' : '每下都有問題';
};
// The numbers to show for a clear rep. Each flag marks the very number that was judged.
export function numbers(r) {
  const has = id => r.flags.includes(id), row = (name, value, bad = false) => ({name, value, bad});
  return [
    ...has('heel') ? [row('腳跟抬高', `${one(r.heelLiftPct)}%`, true)] : [],
    row('深度', has('shallow') ? `高於水平 ${one(r.depthDeg, r.depthDeg < 3 ? 1 : 0)}°` : depthText(r.depthDeg), has('shallow')), row('前傾', `${one(r.trunkLeanDeg)}°`, has('forward')),
    ...has('hips-first') ? [row('起身多前傾', `${one(r.hipsFirstDeg)}°`, true)] : [],
    has('balance') ? row('重心最偏', `${one(r.balanceFarPct)}%`, true) : row('重心', `${one(r.balancePct)}%`),
    row('下蹲', `${one(r.downSec, 1)} 秒`, has('fast')), row('起身', `${one(r.upSec, 1)} 秒`),
  ];
}
export const averageText = s => s.depthDeg === null ? '' : `平均${depthText(s.depthDeg)}，前傾 ${one(s.trunkLeanDeg)}°`;

const limitsText = s => `深度 ${s.depthLimitDeg}°，前傾 ${one(s.leanLimitDeg)}°，腳跟 ${one(s.heelLimitPct, 1)}%${s.balanceRef === null ? '，沒有個人基準' : '，用個人基準'}`;
// For finding out why a set was counted or judged the way it was.
export const report = s => [`深蹲教練 ${VERSION}`, `時間：${dateText(s.id)}，${Math.round(s.sec)} 秒，結束原因：${s.reason}，${modelText[s.model]}模型`, `門檻：${limitsText(s.settings)}`,
  `速度：${one(s.pictures / Math.max(s.sec, 1), 1)} 張／秒，看得清楚 ${one(s.clearPictures / Math.max(s.pictures, 1) * 100)}%`,
  ...s.reps.map(r => `${r.n}. ${labels(r) || 'OK'}｜${r.clear ? `${repText(r)}，膝角 ${one(r.kneeDeg)}°，腳跟 ${one(r.heelLiftPct, 1)}%，起身多前傾 ${one(r.hipsFirstDeg)}°，重心最偏 ${one(r.balanceFarPct)}%` : ''}`),
  `大腿角度（每 0.2 秒）：${s.trace.join(' ')}`].join('\n');

const round = (x, digits = 0) => Number(one(x, digits));
const forClaude = s => ({
  date: new Date(s.id).toLocaleDateString('sv-SE'), depthTargetDeg: s.settings.depthLimitDeg, leanLimitDeg: round(s.settings.leanLimitDeg),
  reps: s.reps.map(r => r.clear ? {n: r.n, depthDeg: round(r.depthDeg), trunkLeanDeg: round(r.trunkLeanDeg), balancePct: round(r.balancePct), downSec: round(r.downSec, 1), upSec: round(r.upSec, 1), flags: r.flags} : {n: r.n, flags: r.flags}),
});
// Numbers only. Newest set first.
export const claudePrompt = sets => `我在練徒手深蹲，用手機從側面拍，程式量出下面的數字。請用繁體中文幫我總結，不超過 200 字：
1. 最新一組做得怎樣，最需要改的一件事是什麼。
2. 跟前幾組比有沒有變化。只有一組就不用比。
3. 同一組裡，後面幾下有沒有走樣。

請遵守：
- 只解釋這些數字，不要推測哪塊肌肉有沒有出力，也不要推測傷勢。
- 量測誤差約 5 到 10 度，差 5 度以內當作沒有變化。
- 膝蓋超過腳尖不算錯。

欄位說明：
- depthDeg：最低點大腿和水平線的夾角，正值是高於水平，負值是低於水平。超過 depthTargetDeg 算不夠深。
- trunkLeanDeg：上半身前傾角度，超過 leanLimitDeg 算太多。
- balancePct：蹲低時估算的重心位置，0 是腳跟，100 是腳尖，誤差很大。
- downSec、upSec：下蹲和起身的秒數。
- flags：程式判斷的問題。${['heel', 'balance', 'hips-first', 'forward', 'shallow', 'fast', 'unclear'].map(id => `${id} 是${ruleById(id).label}`).join('，')}。

數據，最新的在最前面：
${JSON.stringify({exercise: 'bodyweight-squat', view: 'side', sets: sets.filter(s => s.reps.length).slice(0, SETS_FOR_CLAUDE).map(forClaude)})}`;
