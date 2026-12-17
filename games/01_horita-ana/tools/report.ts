// バランスの確認レポート: npm run bot
// M3：1日ずつの記録（ふつうのプレイヤー）と、プレイヤー層・買い方ごとのクリア時間
// M4：縄文・恐竜・地底湖（4〜6枚目の岩盤）の数字と、買い方ごとの6枚目までの時間（M4.1：進化しない人も）
import { NORMAL_PRESS, PLAYER_PRESS, type Policy, median, runBot } from './bot';
import { M5_LAST, M6_LAST, stats, stats4, stats5, stats6 } from './tune_core';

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

console.log('\nM4：6枚目の岩盤まで（ふつうのプレイヤー、3人のまん中）');
const seeds = [1, 2, 3];
const m4 = seeds.map((seed) => stats4(runBot({ press: NORMAL_PRESS, seed, stopAtBoss: 5, maxDays: 200 })));
const keys = Object.keys(m4[0]) as (keyof (typeof m4)[0])[];
console.log(Object.fromEntries(keys.map((k) => [k, Number(median(m4, (x) => x[k]).toPrecision(4))])));
const total = median(m4, (x) => x.total);
console.log('買い方ごとの6枚目までの時間（ふつうの押し方）');
for (const [name, o] of [
  ['考えて買う', { policy: 'smart' as Policy }],
  ['札の予想だけ見る', { policy: 'forecast' as Policy }],
  ['いちばん安い物から', { policy: 'cheapest' as Policy }],
  ['道具だけ', { policy: 'toolOnly' as Policy }],
  ['体力から', { policy: 'bottleFirst' as Policy }],
  ['進化しない', { policy: 'noEvo' as Policy }],
] as const) {
  const t = median(seeds, (seed) => runBot({ press: NORMAL_PRESS, seed, stopAtBoss: 5, maxDays: 300, ...o }).breakT[5] ?? Infinity);
  console.log(`  ${name.padEnd(10, '　')} ${mmss(t)}  (${(t / total).toFixed(2)}倍)`);
}
const idle = median(seeds, (seed) => runBot({ press: 0, seed, stopAtBoss: 5, maxDays: 300 }).breakT[5] ?? Infinity);
console.log(`  ${'まったく押さない'.padEnd(10, '　')} ${mmss(idle)}  (${(idle / total).toFixed(2)}倍)`);

console.log('\nM5：10枚目の岩盤（地球の裏側に貫通）まで（ふつうのプレイヤー、3人のまん中。6枚目のあとの日だけ）');
const m5 = seeds.map((seed) => stats5(runBot({ press: NORMAL_PRESS, seed, stopAtBoss: M5_LAST, maxDays: 400 })));
const keys5 = Object.keys(m5[0]) as (keyof (typeof m5)[0])[];
console.log(Object.fromEntries(keys5.map((k) => [k, Number(median(m5, (x) => x[k]).toPrecision(4))])));
const total5 = median(m5, (x) => x.total);
console.log('買い方ごとの10枚目までの時間（ふつうの押し方）');
for (const [name, o] of [
  ['考えて買う', { policy: 'smart' as Policy }],
  ['札の予想だけ見る', { policy: 'forecast' as Policy }],
  ['いちばん安い物から', { policy: 'cheapest' as Policy }],
  ['道具だけ', { policy: 'toolOnly' as Policy }],
  ['進化しない', { policy: 'noEvo' as Policy }],
] as const) {
  const t = median(seeds, (seed) => runBot({ press: NORMAL_PRESS, seed, stopAtBoss: M5_LAST, maxDays: 600, ...o }).breakT[M5_LAST] ?? Infinity);
  console.log(`  ${name.padEnd(10, '　')} ${mmss(t)}  (${(t / total5).toFixed(2)}倍)`);
}
const idle5 = median(seeds, (seed) => runBot({ press: 0, seed, stopAtBoss: M5_LAST, maxDays: 600 }).breakT[M5_LAST] ?? Infinity);
console.log(`  ${'まったく押さない'.padEnd(10, '　')} ${mmss(idle5)}  (${(idle5 / total5).toFixed(2)}倍)`);

console.log('\nM6：12枚目の岩盤（月の地面）まで（ふつうのプレイヤー、3人のまん中。10枚目のあとの日だけ）');
const m6 = seeds.map((seed) => stats6(runBot({ press: NORMAL_PRESS, seed, stopAtBoss: M6_LAST, maxDays: 500 })));
const keys6 = Object.keys(m6[0]) as (keyof (typeof m6)[0])[];
console.log(Object.fromEntries(keys6.map((k) => [k, Number(median(m6, (x) => x[k]).toPrecision(4))])));
const moon = median(seeds, (seed) => runBot({ press: NORMAL_PRESS, seed, stopAtBoss: M6_LAST, maxDays: 600 }).breakT[M6_LAST] ?? Infinity);
console.log(`月に着くまで（はじめから） ${mmss(moon)}`);
console.log('買い方ごとの月までの時間（ふつうの押し方）');
for (const [name, o] of [
  ['考えて買う', { policy: 'smart' as Policy }],
  ['札の予想だけ見る', { policy: 'forecast' as Policy }],
  ['いちばん安い物から', { policy: 'cheapest' as Policy }],
  ['道具だけ', { policy: 'toolOnly' as Policy }],
] as const) {
  const t = median(seeds, (seed) => runBot({ press: NORMAL_PRESS, seed, stopAtBoss: M6_LAST, maxDays: 800, ...o }).breakT[M6_LAST] ?? Infinity);
  console.log(`  ${name.padEnd(10, '　')} ${mmss(t)}  (${(t / moon).toFixed(2)}倍)`);
}
const idle6 = median(seeds, (seed) => runBot({ press: 0, seed, stopAtBoss: M6_LAST, maxDays: 800 }).breakT[M6_LAST] ?? Infinity);
console.log(`  ${'まったく押さない'.padEnd(10, '　')} ${mmss(idle6)}  (${(idle6 / moon).toFixed(2)}倍)`);
