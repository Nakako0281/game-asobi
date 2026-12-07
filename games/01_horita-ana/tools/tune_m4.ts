// M4 のバランス探索: npx tsx tools/tune_m4.ts [回数] [前回の結果.json]
// 縄文・恐竜・地底湖（4〜6枚目の岩盤）のつまみだけを、ランダム探索＋山登りで探す。最初の3つの地層は M3 のまま
// 速さのため、探索の途中は「ふつうのプレイヤー」だけで測り、最後に いろんなプレイヤーで測る
import { readFileSync } from 'node:fs';
import { type P4, RANGE4, loss4, measure4 } from './tune_core';

let seed = Number(process.env.TUNE_SEED ?? 7);
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const keys = Object.keys(RANGE4) as (keyof P4)[];
function sample(): P4 {
  const p = {} as P4;
  for (const k of keys) {
    const [a, b, log] = RANGE4[k];
    p[k] = log ? Math.exp(Math.log(a) + rnd() * (Math.log(b) - Math.log(a))) : a + rnd() * (b - a);
  }
  return p;
}
function mutate(p: P4, scale: number): P4 {
  const q = { ...p };
  for (const k of keys)
    if (rnd() < 0.4) {
      const [a, b, log] = RANGE4[k];
      if (log) q[k] = Math.min(b, Math.max(a, q[k] * Math.exp((rnd() - 0.5) * scale)));
      else q[k] = Math.min(b, Math.max(a, q[k] + (rnd() - 0.5) * scale * (b - a) * 0.3));
    }
  return q;
}
const startFile = process.argv[3];
const N = Number(process.argv[2] ?? 300);
const L = (p: P4) => loss4(measure4(p, false), false);
let best: P4 = startFile ? JSON.parse(readFileSync(startFile, 'utf8')) : sample();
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
const m = measure4(best);
console.log('loss', loss4(m).toFixed(4));
console.log(JSON.stringify(best, (_, v) => (typeof v === 'number' ? Number(v.toPrecision(4)) : v), 1));
console.log(m);
