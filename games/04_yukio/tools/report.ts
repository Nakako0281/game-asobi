// バランスの確認レポート: npm run bot
// 腕前ごとに、時間内に開けられた割合、遅れ、雪の量ごとの差、探す：掘るの時間の割合、20年でクビになった回数
import { BAL } from '../src/balance';
import type { MorningResult } from '../src/logic';
import { type SkillId, median, runBot } from './bot';

const SEEDS = Number(process.env.N ?? 8); // 20年（240朝）を何回ずつ
const pct = (k: number, n: number) => `${String(Math.round((k / Math.max(1, n)) * 100)).padStart(3)}%`;

console.log(`腕前ごとの結果（20年 × ${SEEDS}回。1朝 ${BAL.morningSecs}秒で 4:00 → 6:00。営業は翌1:00 まで）`);
console.log('腕前    | 時間内 | 少し/ふつう/大雪 の時間内 | 遅れまん中(遅れた朝) | 休業 | 開店まん中 | 掘る割合 | 聞き込み/朝 | 刺す/朝 | クビ(20年)');
const rows: SkillId[] = ['expert', 'sharp', 'normal', 'slow', 'noinfo', 'digger', 'rough'];
for (const sk of rows) {
  const all: MorningResult[] = [];
  const kubis: number[] = [];
  for (let i = 1; i <= SEEDS; i++) {
    const rep = runBot({ skill: sk, seed: i });
    all.push(...rep.results);
    kubis.push(rep.final.kubi);
  }
  const on = all.filter((r) => r.late === 0);
  const bySnow = (k: string) => {
    const xs = all.filter((r) => r.snow === k);
    return pct(xs.filter((r) => r.late === 0).length, xs.length);
  };
  const lates = all.filter((r) => r.late > 0);
  const open = median(all, (r) => r.openAt - BAL.clock.open);
  const digShare = all.reduce((a, r) => a + r.digT, 0) / all.reduce((a, r) => a + r.digT + r.searchT, 0);
  const info = all.reduce((a, r) => a + r.wrong.length, 0) / all.length;
  const probes = all.reduce((a, r) => a + r.probes, 0) / all.length;
  console.log(
    `${sk.padEnd(7)} | ${pct(on.length, all.length)}   | ${bySnow('light')} / ${bySnow('normal')} / ${bySnow('heavy')}          | ${String(median(lates, (r) => r.late)).padStart(4)}分               | ${pct(all.filter((r) => r.closed).length, all.length)} | ${(open >= 0 ? '+' : '') + open.toFixed(0)}分`.padEnd(105) +
      ` | ${pct(digShare * 100, 100)}     | ${info.toFixed(1).padStart(4)}        | ${probes.toFixed(1).padStart(4)}    | ${kubis.join(',')}`,
  );
}
