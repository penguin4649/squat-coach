// Saved sets, and the text made from them. No page and no storage here.
// A set: {id: start time in ms, exercise, sec, reason, model, settings, pictures, clearPictures, reps, trace}. reps and settings come from the exercise.
// Sets saved before there was more than one exercise have no `exercise`: they are bodyweight squats.
import {exerciseById, isExercise} from './exercises.js';

export const STORE = 'squat-coach-v2'; // the name it is saved under
const VERSION = 'v2', MAX_SETS = 200, SETS_FOR_CLAUDE = 10;
const one = (x, digits = 0) => (Math.round(x * 10 ** digits) / 10 ** digits || 0).toFixed(digits); // || 0 turns -0 into 0
const mean = a => a.reduce((sum, x) => sum + x, 0) / a.length;
export const exerciseOf = set => exerciseById(set?.exercise ?? 'squat');
// What one entry of a set adds to its count: a rep is one, a part of a hold is as many as its seconds.
const size = reps => reps.reduce((sum, r) => sum + (r.sec ?? 1), 0);
const labels = (r, ex) => r.flags.map(id => ex.rule(id).label).join('、');

export const emptyStore = () => ({sets: [], baselines: {}, exercise: 'squat', facing: 'user', depth: '10', model: 'full'});
// Whatever is in the phone's storage: ours, nothing, or damaged.
export function parseStore(text) {
  try {
    const s = JSON.parse(text);
    if (!Array.isArray(s.sets)) return emptyStore();
    const {baseline, ...rest} = s; // from when squats were the only exercise
    const readable = x => Array.isArray(x?.reps) && Array.isArray(x.trace) && !!x.settings && isExercise(x.exercise ?? 'squat') && x.reps.every(r => r?.flags?.every?.(id => exerciseOf(x).rule(id))); // one damaged set must not hide the others
    const all = [...s.sets, ...s.unread ?? []], unread = all.filter(x => x && !readable(x)); // kept, in case a later version can read them
    return {...emptyStore(), ...rest, sets: all.filter(readable), ...unread.length && {unread}, exercise: exerciseById(s.exercise).id, baselines: {...baseline && {squat: baseline}, ...s.baselines}};
  } catch { return emptyStore(); }
}
// Newest first. Saving the same set again replaces it, so it can be saved after every rep.
export const withSet = (store, set) => ({...store, sets: [set, ...store.sets.filter(s => s.id !== set.id)].sort((a, b) => b.id - a.id).slice(0, MAX_SETS)});
export const withoutSet = (store, id) => ({...store, sets: store.sets.filter(s => s.id !== id)});
// null when the set has too few good reps to learn from.
export function baselineFrom(set) {
  const b = exerciseOf(set).baseline(set.reps);
  return b && {...b, id: set.id, model: set.model};
}
// Each model is off by its own amount, so a baseline only fits sets measured with the same one.
export const activeBaseline = (store, exercise) => store.baselines[exercise]?.model === store.model ? store.baselines[exercise] : null;
export const modelText = {full: '標準', heavy: '精準'};

export const dateText = id => new Date(id).toLocaleString('zh-TW', {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false});
export const depthText = d => Math.abs(d) < 3 ? '大約水平' : d > 0 ? `高於水平 ${one(d)}°` : `低於水平 ${one(-d)}°`;
const UNSEEN = '畫面中斷或身體沒看清楚，這下只計次';
export const repText = (r, ex) => r.clear ? wordsFor(ex).rep(r) : UNSEEN;
export const verdictText = (r, ex) => labels(r, ex) || '沒有明顯問題';
export const isGood = r => r.clear && !r.flags.length;

export function summarize(set) {
  const {reps} = set, ex = exerciseOf(set), tally = new Map(), clear = reps.filter(r => r.clear);
  for (const r of reps) for (const id of r.flags) tally.set(id, (tally.get(id) ?? 0) + 1);
  return {
    count: size(reps), good: size(reps.filter(isGood)), per: ex.per, each: ex.hold ? '段' : ex.per, // a hold only knows in which parts something went wrong, not for how long
    problems: [...tally].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({id, label: ex.rule(id).label, n})),
    average: clear.length ? wordsFor(ex).average(clear) : '',
  };
}
// "0 下沒有明顯問題" is easily misread as praise.
export const goodText = ({count, good, problems, per}) => {
  if (good) return `${good} ${per}沒有明顯問題`;
  if (per === '秒') return '每一段都有問題';
  const unclear = problems.find(p => p.id === 'unclear')?.n ?? 0;
  return unclear === count ? '都看不清楚' : unclear ? '每下都有問題或看不清楚' : '每下都有問題';
};

// ---- How each kind of exercise puts its numbers into words ----
// numbers(rep): rows to show, where a flag marks the very number that was judged. rep(rep), average(reps): one line.
// bar(rep), target(settings): how long a bar on the chart is and where its limit lies, in percent.
// limits(settings), line(rep): for the copied report. claude: what Claude is told about the numbers.
const row = (name, value, bad = false) => ({name, value, bad});
// Which entry of the set this is.
export const whichText = (r, ex) => ex.hold ? `第 ${(r.n - 1) * 10 + 1} 到 ${(r.n - 1) * 10 + r.sec} 秒` : `第 ${r.n} 下`;
const cut = x => Math.min(100, Math.max(8, x));
const round = (x, digits = 0) => Number(one(x, digits));

const squatWords = ex => ({
  numbers(r) {
    const has = id => r.flags.includes(id);
    return [
      ...has('heel') ? [row('腳跟抬高', `${one(r.heelLiftPct)}%`, true)] : [],
      row('深度', has('shallow') ? `高於水平 ${one(r.depthDeg, r.depthDeg < 3 ? 1 : 0)}°` : depthText(r.depthDeg), has('shallow')), row('前傾', `${one(r.trunkLeanDeg)}°`, has('forward')),
      ...has('hips-first') ? [row('起身多前傾', `${one(r.hipsFirstDeg)}°`, true)] : [],
      ...!ex.balance ? [] : [has('balance') ? row('重心最偏', `${one(r.balanceFarPct)}%`, true) : row('重心', `${one(r.balancePct)}%`)],
      row('下蹲', `${one(r.downSec, 1)} 秒`, has('fast')), row('起身', `${one(r.upSec, 1)} 秒`),
    ];
  },
  rep: r => `${depthText(r.depthDeg)}，前傾 ${one(r.trunkLeanDeg)}°，${ex.balance ? `重心 ${one(r.balancePct)}%，` : ''}下 ${one(r.downSec, 1)} 秒、上 ${one(r.upSec, 1)} 秒`,
  average: reps => `平均${depthText(mean(reps.map(r => r.depthDeg)))}，前傾 ${one(mean(reps.map(r => r.trunkLeanDeg)))}°`,
  chart: {text: '每一下蹲多深', longer: '蹲得越深', limit: '深度目標'},
  spoken: r => depthText(r.depthDeg),
  // Bars hang down from standing, so a longer bar is a deeper squat.
  bar: r => cut((45 - r.depthDeg) / 70 * 100), target: s => cut((45 - s.depthLimitDeg) / 70 * 100),
  legend: ex.balance ? '小人是照這一下量到的角度畫的。虛線是水平，直線是重心。重心 0% 是腳跟，100% 是腳尖，誤差大。' : '小人是照這一下量到的角度畫的。虛線是水平。扛著重量時算不準重心，所以不判斷。',
  limits: s => `深度 ${s.depthLimitDeg}°，前傾 ${one(s.leanLimitDeg)}°，腳跟 ${one(s.heelLimitPct, 1)}%${s.balanceRef === null ? '，沒有個人基準' : '，用個人基準'}`,
  line: r => `膝角 ${one(r.kneeDeg)}°，腳跟 ${one(r.heelLiftPct, 1)}%，起身多前傾 ${one(r.hipsFirstDeg)}°${ex.balance ? `，重心最偏 ${one(r.balanceFarPct)}%` : ''}`,
  trace: '大腿角度',
  baseline: b => `前傾超過 ${Math.round(ex.settings(0, b).leanLimitDeg)}° 或腳跟比那組多抬小腿長的 5% 才提醒。`,
  claude: {
    exercise: ex.id === 'squat' ? 'bodyweight-squat' : ex.id,
    advice: '\n- 膝蓋超過腳尖不算錯。',
    columns: `- depthDeg：最低點大腿和水平線的夾角，正值是高於水平，負值是低於水平。超過 depthTargetDeg 算不夠深。
- trunkLeanDeg：上半身前傾角度，超過 leanLimitDeg 算太多。${ex.balance ? '\n- balancePct：蹲低時估算的重心位置，0 是腳跟，100 是腳尖，誤差很大。' : ''}
- downSec、upSec：下蹲和起身的秒數。`,
    settings: s => ({depthTargetDeg: s.depthLimitDeg, leanLimitDeg: round(s.leanLimitDeg)}),
    rep: r => ({depthDeg: round(r.depthDeg), trunkLeanDeg: round(r.trunkLeanDeg), ...ex.balance && {balancePct: round(r.balancePct)}}),
  },
});

const unit = key => key.endsWith('Pct') ? '%' : '°';
function cycleWords(ex) {
  const [down, up] = ex.words, bends = ['kneeDeg', 'hipDeg', 'elbowDeg'].includes(ex.signal) && !ex.hold, names = Object.entries(ex.numbers), judged = ex.rules.filter(x => x.key !== 'downSec' && !(x.key in ex.numbers)), {key, from, to} = ex.bar, share = v => cut((v - from) / (to - from) * 100), limiting = ex.rules.find(x => x.key === key);
  const show = (r, k) => `${one(r[k])}${unit(k)}`;
  return {
    numbers: r => [...judged.filter(x => r.flags.includes(x.id)).map(x => row(x.label, show(r, x.key), true)),
      ...names.map(([k, name]) => row(name, show(r, k), r.flags.some(id => ex.rule(id).key === k))).filter(x => x.bad || !x.value.match(/^0\D/)),
      ...ex.hold ? [row('撐住', `${r.sec} 秒`)] : [row(down, `${one(r.downSec, 1)} 秒`, r.flags.includes('fast')), row(up, `${one(r.upSec, 1)} 秒`)]],
    rep: r => `${names.map(([k, name]) => `${name} ${show(r, k)}`).join('，')}，${ex.hold ? `撐住 ${r.sec} 秒` : `${down} ${one(r.downSec, 1)} 秒、${up} ${one(r.upSec, 1)} 秒`}`,
    average: reps => ex.hold ? '' : `平均${ex.numbers[key]} ${one(mean(reps.map(r => r[key])))}${unit(key)}`,
    chart: {text: ex.bar.text, longer: ex.bar.longer, limit: limiting ? '提醒界線' : ''},
    spoken: r => ex.hold ? `撐住 ${r.sec} 秒` : `${ex.numbers[key]} ${show(r, key)}`,
    bar: r => share(r[key]), target: s => limiting ? share(s.limits[limiting.id]) : null,
    legend: [ex.hold ? '小人是照這一段量到的位置畫的。淡的是剛開始，清楚的是歪最多的時候。' : '小人是照這一下量到的位置畫的。淡的是起點，清楚的是另一頭。', ...bends ? ['角度 180° 是完全伸直，越小越彎。'] : [], ...Object.values(ex.notes ?? {})].join(''),
    limits: s => [...ex.rules.map(r => `${r.label} ${one(s.limits[r.id], r.key === 'downSec' ? 1 : 0)}${r.key === 'downSec' ? ' 秒' : unit(r.key)}`), s.baseline ? '用個人基準' : '沒有個人基準'].join('，'),
    line: r => judged.map(x => `${x.label} ${show(r, x.key)}`).join('，'),
    trace: {dropPct: '大腿長度比例', kneeDeg: '膝角', hipDeg: '髖角', elbowDeg: '肘角', footDeg: '腳踝角度', armDeg: '手臂角度', riseDeg: '抬起角度', spreadPct: '兩膝距離', closePct: '兩手距離', toHandsPct: '肩膀高度'}[ex.signal],
    baseline: () => `${ex.rules.filter(r => !r.fixed).map(r => ex.numbers[r.key] ?? r.label).filter((x, i, a) => a.indexOf(x) === i).join('、')}跟那組差太多才提醒。`,
    claude: {
      exercise: ex.id, advice: names.some(([k]) => unit(k) === '%') ? '\n- 單位是 % 的數字，差 5 以內當作沒有變化。' : '',
      columns: [...[...names, ...judged.map(x => [x.key, x.label])].map(([k, name]) => `- ${k}：${name}，單位 ${unit(k)}。${ex.notes?.[k] ?? ''}`), ...bends ? ['- 關節角度 180° 是完全伸直，越小越彎。'] : [], ex.hold ? '- 一組依時間切成連續的段，每段最多 10 秒。sec 是那一段撐了幾秒。' : `- downSec、upSec：${down}和${up}的秒數。`, '- limits：每種問題的提醒界線，用問題的代號對照。'].join('\n'),
      settings: s => ({limits: Object.fromEntries(Object.entries(s.limits).map(([id, v]) => [id, round(v, 1)]))}),
      rep: r => Object.fromEntries([...names.map(([k]) => k), ...judged.map(x => x.key)].map(k => [k, round(r[k])])),
    },
  };
}
const words = new Map();
export function wordsFor(ex) {
  if (!words.has(ex)) words.set(ex, ex.kind === 'squat' ? squatWords(ex) : cycleWords(ex));
  return words.get(ex);
}

// ---- Copied text ----

// For finding out why a set was counted or judged the way it was.
export function report(s) {
  const ex = exerciseOf(s), w = wordsFor(ex);
  return [...ex.id === 'squat' ? [`深蹲教練 ${VERSION}`] : [`動作教練 ${VERSION}`, `動作：${ex.name}`], `時間：${dateText(s.id)}，${Math.round(s.sec)} 秒，結束原因：${s.reason}，${modelText[s.model]}模型`, `門檻：${w.limits(s.settings)}`,
    `速度：${one(s.pictures / Math.max(s.sec, 1), 1)} 張／秒，看得清楚 ${one(s.clearPictures / Math.max(s.pictures, 1) * 100)}%`,
    ...s.reps.map(r => `${ex.hold ? whichText(r, ex) : `${r.n}.`} ${labels(r, ex) || 'OK'}｜${r.clear ? [w.rep(r), w.line(r)].filter(Boolean).join('，') : ''}`),
    `${w.trace}（每 0.2 秒）：${s.trace.join(' ')}`].join('\n');
}

const forClaude = (s, {claude}) => ({
  date: new Date(s.id).toLocaleDateString('sv-SE'), ...claude.settings(s.settings),
  reps: s.reps.map(r => r.clear ? {n: r.n, ...claude.rep(r), ...r.sec ? {sec: r.sec} : {downSec: round(r.downSec, 1), upSec: round(r.upSec, 1)}, flags: r.flags} : {n: r.n, flags: r.flags}),
});
// Numbers only. Newest set first, and only sets of the same exercise as the first one.
export function claudePrompt(sets) {
  const ex = exerciseOf(sets[0]), w = wordsFor(ex), same = sets.filter(s => s.reps.length && exerciseOf(s) === ex).slice(0, SETS_FOR_CLAUDE);
  return `我在練${ex.name}，用手機從${ex.from ?? (ex.view === 'front' ? '正面' : '側面')}拍，程式量出下面的數字。請用繁體中文幫我總結，不超過 200 字：
1. 最新一組做得怎樣，最需要改的一件事是什麼。
2. 跟前幾組比有沒有變化。只有一組就不用比。
3. 同一組裡，後面${ex.hold ? '幾段' : '幾下'}有沒有走樣。

請遵守：
- 只解釋這些數字，不要推測哪塊肌肉有沒有出力，也不要推測傷勢。
- 量測誤差約 5 到 10 度，差 5 度以內當作沒有變化。${w.claude.advice}

欄位說明：
${w.claude.columns}
- flags：程式判斷的問題。${[...ex.rules, ex.rule('unclear')].map(r => `${r.id} 是${r.label}`).join('，')}。

數據，最新的在最前面：
${JSON.stringify({exercise: w.claude.exercise, view: ex.view, sets: same.map(s => forClaude(s, w))})}`;
}
