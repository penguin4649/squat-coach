// A made-up person for the tests: an exercise's own example poses, as the pose model would report them.
import {example} from '../exercises.js';

export const ASPECT = 16 / 9, FPS = 30;
let seed = 1; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;

// A pose as the model would report it. size: the trunk as a share of the picture's height.
const NUMBERS = {shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28], ear: [7, 8], heel: [29, 30], toe: [31, 32]};
export function points(ex, pose, {size = 0.2, noise = 0.003, facing = 1, hidden = [], shift = [0, 0]} = {}) {
  const pts = Array.from({length: 33}, () => ({x: 0.5, y: 0.5, z: 0, visibility: 0.9})), full = {...pose, heel: [pose.ankle[0] - 14, pose.ankle[1]], ear: pose.shoulder, ...pose.shoulder2 && {heel2: pose.ankle2, ear2: pose.shoulder2}};
  for (const [name, ids] of Object.entries(NUMBERS)) for (const half of [0, 1]) {
    const guess = hidden.includes(name) ? size * 0.9 : 0; // a covered joint is guessed, and wrong
    const [x, y] = pose.shoulder2 ? full[name + (half ? '2' : '')] : [full[name][0] + half * 4, full[name][1]];
    pts[ids[half]] = {x: 0.5 + ((x + shift[0]) * facing / 100 * size + rand() * noise + guess / 2) / ASPECT, y: 0.5 - (y + shift[1] - 60) / 100 * size + rand() * noise + guess, z: 0, visibility: hidden.includes(name) ? 0.1 : 0.9 - half * 0.2};
  }
  return pts;
}
// Seconds out, at the far end, back, and at the start. far, near: how much of the example's movement is done.
export const rep = (ex, {out = 1.5, hold = 0.2, back = 1.5, rest = 0.5, far = 1, near = 0, change = p => p} = {}) => Array.from({length: Math.round((rest + out + hold + back) * FPS)}, (_, i) => {
  const t = i / FPS - rest, ease = x => (1 - Math.cos(Math.PI * x)) / 2;
  const k = t < 0 ? 0 : t < out ? ease(t / out) : t < out + hold ? 1 : 1 - ease((t - out - hold) / back);
  return change(example(ex, near + (far - near) * k), k);
});
export const still = (ex, sec = 0.7) => Array.from({length: Math.round(sec * FPS)}, () => example(ex, 0));
export const times = (n, make) => Array.from({length: n}, make).flat();
