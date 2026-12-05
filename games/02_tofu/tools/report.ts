// バランスの確認レポート: npm run bot
// M1：腕前ごとの点数（崩れたときの硬さ）と、1回の長さ。乱数を変えた30回ずつ
import { materialAtOrBelow } from '../src/data/materials';
import { hvText } from '../src/format';
import { type Catch, type Skill, median, runBot } from './bot';

const N = 30;
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];

console.log(`腕前ごとの点数（${N}回）。まん中の値と、上位1割の値`);
console.log('腕前      | 薬味   | 長さ(秒) | 点数まん中             | 上位1割                | 最大コンボ | ジャスト率');
const rows: [Skill, Catch][] = [
  ['sharp', 'safe'],
  ['normal', 'safe'],
  ['normal', 'never'],
  ['normal', 'greedy'],
  ['rough', 'safe'],
  ['metronome', 'never'],
  ['mash', 'never'],
  ['none', 'never'],
];
for (const [sk, c] of rows) {
  const runs = runBot({ skill: sk, catch: c, seed: 1, runs: N }).runs;
  const hv = runs.map((x) => x.hv);
  const m = pct(hv, 0.5);
  const top = pct(hv, 0.9);
  const just = runs.reduce((a, x) => a + x.counts.just, 0) / Math.max(1, runs.reduce((a, x) => a + x.counts.just + x.counts.good + x.counts.miss, 0));
  console.log(
    `${sk.padEnd(9)} | ${c.padEnd(6)} | ${median(runs, (x) => x.secs).toFixed(0).padStart(8)} | ${(hvText(m) + ' ' + materialAtOrBelow(m).name).padEnd(20)} | ${(hvText(top) + ' ' + materialAtOrBelow(top).name).padEnd(20)} | ${String(median(runs, (x) => x.maxCombo)).padStart(10)} | ${(just * 100).toFixed(0).padStart(6)}%`,
  );
}
