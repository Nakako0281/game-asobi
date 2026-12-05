// バランスの確認レポート: npm run bot
import { MATERIALS } from '../src/data/materials';
import { type Policy, type Skill, runBot } from './bot';

const mmss = (x: number | null) => (x == null ? '  -  ' : `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`);
const name = (hv: number) => [...MATERIALS].reverse().find((m) => m.hv <= hv)?.name ?? '';

const r = runBot({ skill: 'normal', seed: 1 });
console.log('ふつうの人（考えずに安い物から買う）の毎回');
console.log(' 回 | 始めた時刻 | 長さ | 折った | ジャスト/うけた/くらった | 硬さ        | くらい         | 大豆 | 買ったもの');
for (const [i, d] of r.runs.entries()) {
  if (i > 25 && i < r.runs.length - 3) continue;
  console.log(
    `${String(i + 1).padStart(3)} | ${mmss(d.playT).padStart(10)} | ${d.secs.toFixed(0).padStart(4)} | ${String(d.broke).padStart(6)} | ${`${d.counts.just}/${d.counts.good}/${d.counts.miss}`.padStart(24)} | ${d.hv.toPrecision(3).padStart(11)} | ${name(d.hv).padEnd(14)} | ${String(d.beans).padStart(4)} | ${d.buys.join(',')}`,
  );
}
console.log(`割り箸を折った ${mmss(r.tableT)}  クリア（包丁） ${mmss(r.clearT)}（${r.clearRun ?? '-'}回目）`);

console.log('\n腕前 × 買い方：割り箸 / クリア の時刻');
const pols: Policy[] = ['balanced', 'nigariOnly', 'omoshiOnly', 'sizeOnly'];
console.log('腕前    | ' + pols.map((p) => p.padEnd(15)).join(' | '));
for (const sk of ['sharp', 'normal', 'rough', 'mash', 'none'] as Skill[]) {
  const cells = pols.map((p) => {
    const x = runBot({ skill: sk, policy: p, seed: 1 });
    return `${mmss(x.tableT)} / ${mmss(x.clearT)}`.padEnd(15);
  });
  console.log(`${sk.padEnd(7)} | ${cells.join(' | ')}`);
}
