// M6 のバランス探索: npx tsx tools/tune_m6.ts [回数] [前回の結果.json]
// 空と宇宙（11・12枚目の岩盤）のつまみだけを、ランダム探索＋山登りで探す。10枚目までは M5 のまま
// 速さのため、探索の途中は「ふつうのプレイヤー」だけで測り、最後に いろんなプレイヤーで測る
import { readFileSync } from 'node:fs';
import { type P6, RANGE6, loss6, measure6 } from './tune_core';

let seed = Number(process.env.TUNE_SEED ?? 7);
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const keys = Object.keys(RANGE6) as (keyof P6)[];
function sample(): P6 {
  const p = {} as P6;
  for (const k of keys) {
    const [a, b, log] = RANGE6[k];
    p[k] = log ? Math.exp(Math.log(a) + rnd() * (Math.log(b) - Math.log(a))) : a + rnd() * (b - a);
  }
  return p;
}
function mutate(p: P6, scale: number): P6 {
  const q = { ...p };
  for (const k of keys)
    if (rnd() < 0.4) {
      const [a, b, log] = RANGE6[k];
      if (log) q[k] = Math.min(b, Math.max(a, q[k] * Math.exp((rnd() - 0.5) * scale)));
      else q[k] = Math.min(b, Math.max(a, q[k] + (rnd() - 0.5) * scale * (b - a) * 0.3));
    }
  return q;
}
const startFile = process.argv[3];
const N = Number(process.argv[2] ?? 300);
const L = (p: P6) => loss6(measure6(p, false), false);
let best: P6 = startFile ? JSON.parse(readFileSync(startFile, 'utf8')) : sample();
let bestL = L(best);
for (let i = 0; i < (startFile ? 0 : N); i++) {
  const p = sample();
  const l = L(p);
  if (l < bestL) [best, bestL] = [p, l];
}
for (let i = 0; i < N; i++) {
  const p = mutate(best, i < N / 2 ? 1 : 0.4);
  const l = L(p);
  if (l < bestL) [best, bestL] = [p, l];
  if (i % 50 === 0) console.error(i, bestL.toFixed(3));
}
const m = measure6(best);
console.log('loss', loss6(m).toFixed(4));
console.log(JSON.stringify(best, (_, v) => (typeof v === 'number' ? Number(v.toPrecision(4)) : v), 1));
console.log(m);
