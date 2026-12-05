// バランスの自動探索: npx tsx tools/tune.ts [回数] [前回の結果.json]
// docs/01_research.md §3（M3）のタイミング目標に近づくように、balance.ts のつまみをランダム探索＋山登りで探す。
// 結果は表示するだけ。採用する値は人（とAI）が balance.ts に書き写す。
import { readFileSync } from 'node:fs';
import { type P, RANGE, loss, measure } from './tune_core';

let seed = Number(process.env.TUNE_SEED ?? 7);
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};

function sample(): P {
  const p = {} as P;
  for (const k of Object.keys(RANGE) as (keyof P)[]) {
    const [a, b, log] = RANGE[k];
    p[k] = log ? Math.exp(Math.log(a) + rnd() * (Math.log(b) - Math.log(a))) : a + rnd() * (b - a);
  }
  return p;
}

function mutate(p: P, scale: number): P {
  const q = { ...p };
  for (const k of Object.keys(RANGE) as (keyof P)[]) {
    if (rnd() < 0.4) {
      const [a, b, log] = RANGE[k];
      if (log) q[k] = Math.min(b, Math.max(a, q[k] * Math.exp((rnd() - 0.5) * scale)));
      else q[k] = Math.min(b, Math.max(a, q[k] + (rnd() - 0.5) * scale * (b - a) * 0.3));
    }
  }
  return q;
}

// 2つめの引数に、前回の結果（JSON）のファイルを渡すと、そこから山登りだけをする
const startFile = process.argv[3];
let best: P = startFile ? JSON.parse(readFileSync(startFile, 'utf8')) : sample();
let bestL = loss(measure(best));
const N = Number(process.argv[2] ?? 600);
for (let i = 0; i < (startFile ? 0 : N); i++) {
  const p = sample();
  const l = loss(measure(p));
  if (l < bestL) {
    best = p;
    bestL = l;
  }
}
for (let i = 0; i < N; i++) {
  const p = mutate(best, i < N / 2 ? 1 : 0.4);
  const l = loss(measure(p));
  if (l < bestL) {
    best = p;
    bestL = l;
  }
}
const m = measure(best);
console.log('loss', bestL.toFixed(4));
console.log(JSON.stringify(best, (_, v) => (typeof v === 'number' ? Number(v.toPrecision(4)) : v), 1));
console.log(m);
