// バランスの確認レポート: npm run bot
// 1つ目の表：芯だけ（道具・社員・栄転なし）で、腕前ごとの 時間内の割合・遅れ・雪の量の差・探す：掘る・クビ
// 2つ目の表：20年（M1・M2：道具・社員・栄転あり）の流れ
import { BAL } from '../src/balance';
import type { MorningResult } from '../src/logic';
import { type SkillId, median, runBot } from './bot';

const SEEDS = Number(process.env.N ?? 8); // 20年（240朝）を何回ずつ
const pct = (k: number, n: number) => `${String(Math.round((k / Math.max(1, n)) * 100)).padStart(3)}%`;

console.log(`腕前ごとの結果（芯だけ：道具・社員・栄転なし。20年 × ${SEEDS}回。1朝 ${BAL.morningSecs}秒で 4:00 → 6:00）`);
console.log('腕前    | 時間内 | 少し/ふつう/大雪 の時間内 | 遅れまん中(遅れた朝) | 休業 | 開店まん中 | 掘る割合 | 聞き込み/朝 | 刺す/朝 | クビ(20年)');
const rows: SkillId[] = ['expert', 'sharp', 'normal', 'slow', 'noinfo', 'digger', 'rough'];
for (const sk of rows) {
  const all: MorningResult[] = [];
  const kubis: number[] = [];
  for (let i = 1; i <= SEEDS; i++) {
    const rep = runBot({ skill: sk, seed: i, core: true });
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

// M1・M2：20年の流れ（5年ごと）。道具と社員で強くなっても、栄転で雪原が広がって「時間内にできるか」が残るか
console.log('\n20年の流れ（5年ごと：時間内 / 店の格の平均 / 来ていた社員の平均）と、栄転・クビ・社員・最後の道具');
for (const sk of ['expert', 'normal', 'slow', 'noshop', 'digonly', 'rough'] as SkillId[]) {
  const segs: string[] = [];
  const all: MorningResult[] = [];
  let promos = 0;
  let kubi = 0;
  let alumni = 0;
  const gears: string[] = [];
  for (let i = 1; i <= SEEDS; i++) {
    const rep = runBot({ skill: sk, seed: i });
    all.push(...rep.results);
    promos += rep.final.promos;
    kubi += rep.final.kubi;
    alumni += rep.final.alumni.length;
    if (i <= 2) gears.push(`${rep.final.gear.search}/${rep.final.gear.dig}`);
  }
  for (let y = 0; y < 20; y += 5) {
    const xs = all.filter((r) => r.year >= y && r.year < y + 5);
    const on = xs.filter((r) => r.late === 0).length / xs.length;
    const rank = xs.reduce((a, r) => a + r.rank, 0) / xs.length;
    const crew = xs.reduce((a, r) => a + r.crew, 0) / xs.length;
    const dsh = xs.reduce((a, r) => a + r.digT, 0) / xs.reduce((a, r) => a + r.digT + r.searchT, 0);
    segs.push(`${String(Math.round(on * 100)).padStart(3)}% 格${rank.toFixed(1)} 人${crew.toFixed(1)} 掘${Math.round(dsh * 100)}%`);
  }
  const pay = all.reduce((a, r) => a + r.payBase + r.payBonus, 0) / SEEDS;
  console.log(
    `${sk.padEnd(7)} | ${segs.join(' | ')} | 栄転${(promos / SEEDS).toFixed(1)} クビ${(kubi / SEEDS).toFixed(1)} 見送った${(alumni / SEEDS).toFixed(1)}人 | 給料計${Math.round(pay / 10000)}万 | ${gears.join(' ')}`,
  );
}
