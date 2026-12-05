// バランスの確認レポート: npm run bot
// M3：1日ずつの記録（ふつうのプレイヤー）と、プレイヤー層・買い方ごとのクリア時間
import { NORMAL_PRESS, PLAYER_PRESS, type Policy, runBot } from './bot';
import { stats } from './tune_core';

const f = (x: number | null | undefined, w = 5) => (x == null || !isFinite(x) ? '-'.padStart(w) : x.toFixed(0).padStart(w));
const mmss = (x: number | null) => (x == null ? '  -  ' : `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`);

const r = runBot({ press: NORMAL_PRESS, seed: 1, stopAtClear: true, maxDays: 60 });
console.log(`ふつうのプレイヤー（押す ${NORMAL_PRESS}、考えて買う）の毎日`);
console.log(' 日 | 遊んだ時間 | 長さ | 深さ     | 岩盤      | 記録 | 稼ぎ        | 出土品 | 光 | 庭の稼ぎ    | 地層1を抜けた | 買ったもの');
for (const d of r.days) {
  const boss = d.bossK != null ? `${d.bossK + 1}枚目 ${Math.round(d.bossFrac * 100)}%`.padEnd(9) : d.broke.length ? `割った${d.broke.map((k) => k + 1).join(',')}`.padEnd(9) : ''.padEnd(9);
  console.log(
    `${f(d.day, 3)} | ${mmss(d.playT).padStart(10)} | ${f(d.secs, 4)} | ${d.depth.toFixed(2).padStart(8)} | ${boss} | ${d.newBest ? ' ○  ' : '    '} | ${Math.round(d.earned).toLocaleString().padStart(11)} | ${f(d.items, 6)} | ${f(d.shinies, 2)} | ${Math.round(d.garden).toLocaleString().padStart(11)} | ${d.enter[1] != null ? d.enter[1].toFixed(1).padStart(12) + '秒' : ''.padStart(13)} | ${d.buys.join(',')}`,
  );
}
console.log('数字', stats(r));

console.log('\nプレイヤー層 × 買い方：クリアまでの時間（分:秒、縁側の時間をふくむ）と日数');
const pols: Policy[] = ['smart', 'cheapest', 'holeOnly', 'toolOnly'];
console.log('押す割合 | ' + pols.map((p) => p.padEnd(14)).join(' | '));
for (const p of PLAYER_PRESS) {
  const cells = pols.map((pol) => {
    const x = runBot({ press: p, policy: pol, seed: 1, stopAtClear: true, maxDays: 90 });
    return `${mmss(x.clearT)} ${f(x.clearDay, 3)}日`.padEnd(14);
  });
  console.log(`${p.toFixed(1).padStart(7)} | ${cells.join(' | ')}`);
}
