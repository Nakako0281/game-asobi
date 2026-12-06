// バランスの確認レポート: npm run bot
// 腕前ごとの点数（崩れたときの硬さ）と称号、1回の長さ。乱数を変えた30回ずつ
// M2：豆腐ですらなくなった割合（脱豆腐）と、ダイヤモンドカッターまで折った割合（クリア）も出す
import { FIRST_NOT_TOFU, TITLES, titleAt, titleIdx } from '../src/data/world';
import { hvText } from '../src/format';
import { type Catch, type Skill, median, runBot } from './bot';

const N = 30;
const pctOf = (n: number) => `${Math.round((n / N) * 100)}%`.padStart(5);
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];

console.log(`腕前ごとの点数（${N}回）。まん中の値と、上位1割の値`);
console.log('腕前      | 薬味   | 長さ(秒) | 点数まん中             | 上位1割                | 最大コンボ | ジャスト率 | 脱豆腐 | クリア');
const rows: [Skill, Catch][] = [
  ['expert', 'safe'],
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
    `${sk.padEnd(9)} | ${c.padEnd(6)} | ${median(runs, (x) => x.secs).toFixed(0).padStart(8)} | ${(hvText(m) + ' ' + titleAt(m).name).padEnd(20)} | ${(hvText(top) + ' ' + titleAt(top).name).padEnd(20)} | ${String(median(runs, (x) => x.maxCombo)).padStart(10)} | ${(just * 100).toFixed(0).padStart(6)}%   | ${pctOf(runs.filter((x) => titleIdx(x.hv) >= FIRST_NOT_TOFU).length)} | ${pctOf(runs.filter((x) => x.cleared).length)}`,
  );
}

console.log(`\n称号の段（${TITLES.length}）：` + TITLES.map((t) => t.name).join(' → '));
