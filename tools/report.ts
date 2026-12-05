// バランスの確認レポート: npm run bot
import type { GiftId } from '../src/balance';
import { zukanCount } from '../src/logic';
import { NORMAL_PRESS, PLAYER_PRESS, firstTryWin, itemsPerMin, meanBuyInterval, pochiShare, runBot, runCampaign } from './bot';

const f = (x: number | null | undefined) => (x == null || !isFinite(x) ? '  -  ' : x.toFixed(0).padStart(5));
const f1 = (x: number) => (isFinite(x) ? x.toFixed(1).padStart(5) : '  -  ');

console.log('押す割合 | ポチ解放 | ボス1 | 地層2 | 地層3 | M0クリア | 強化間隔 0-1分 1-5分 5-15分 | 初挑戦(1,2,3) | 出土品/分 0-1 4-5 9-10 | 速さの伸び(地層1,2,3) | 光');
for (const p of [0, ...PLAYER_PRESS]) {
  const r = runBot({ press: p, duration: 1800 });
  const b1 = r.bosses.find((b) => b.k === 0)?.t;
  const wins = [0, 1, 2].map((k) => {
    const w = firstTryWin(r, k);
    return w == null ? '-' : w ? '○' : '×';
  });
  const grow = r.speeds
    .filter((x) => x.k < 3 && x.boss > 0)
    .map((x) => (x.boss / x.enter).toFixed(1))
    .join(' ');
  console.log(
    `${p.toFixed(1).padStart(7)} | ${f(r.unlocks.pochi)} | ${f(b1)} | ${f(r.strata[1])} | ${f(r.strata[2])} | ${f(r.clearT)} | ${f1(meanBuyInterval(r, 0, 60))} ${f1(
      meanBuyInterval(r, 60, 300),
    )} ${f1(meanBuyInterval(r, 300, 900))} | ${wins.join(' ')} | ${f1(itemsPerMin(r, 0, 60))} ${f1(itemsPerMin(r, 240, 300))} ${f1(itemsPerMin(r, 540, 600))} | ${grow} | ${r.shinies}`,
  );
}
const n = runBot({ press: NORMAL_PRESS, duration: 1800 });
console.log(`ふつう(${NORMAL_PRESS}) ポチの割合 5分 ${pochiShare(n, 300, NORMAL_PRESS).toFixed(2)} / 10分 ${pochiShare(n, 600, NORMAL_PRESS).toFixed(2)}`);
const idle = runBot({ press: 0, duration: 1800, buys: false });
console.log(`何も買わない完全放置: 30分で ${idle.endDepth.toFixed(1)}m`);
for (const k of [0, 1, 2]) {
  let win = 0;
  let cnt = 0;
  for (const p of PLAYER_PRESS) {
    const w = firstTryWin(runBot({ press: p, duration: 1800 }), k);
    if (w != null) {
      cnt++;
      if (w) win++;
    }
  }
  console.log(`ボス${k + 1} 初挑戦の勝率: ${win}/${cnt}`);
}

// ---- M2：夏休み（周回）
console.log('\n夏休み（3つ目の岩盤まで → 自由研究を出す → ノート）');
for (const p of [0.1, NORMAL_PRESS, 0.9]) {
  const c = runCampaign({ press: p, runs: 3 });
  const z = zukanCount(c[2].report.final.meta);
  console.log(
    `押す ${p.toFixed(1)}: ` +
      c.map((r, i) => `${i + 1}回目 ${f(r.report.clearT)}秒 はなまる+${r.points?.total}(深さ${r.points?.depth}+新発見${r.points?.fresh})`).join(' / ') +
      ` 図鑑 ${z.found}/${z.total}`,
  );
}
// 選ぶ意味：出てきた3つから、合う物を選ぶ vs 合わない物を選ぶ
const by = (pref: GiftId[]) => (ids: GiftId[]) => [...ids].sort((a, b) => pref.indexOf(a) - pref.indexOf(b))[0];
const med = (press: number, pref: GiftId[]) =>
  [1, 2, 3, 4, 5].map((seed) => runBot({ press, duration: 3600, seed, stopAtClear: true, pickGift: by(pref) }).clearT ?? 3600).sort((a, b) => a - b)[2];
const presser: GiftId[] = ['mugicha', 'oyatsu', 'monosashi', 'mushimegane', 'gunte', 'katori', 'uchiwa', 'ouen'];
const idler: GiftId[] = ['ouen', 'oyatsu', 'monosashi', 'mushimegane', 'gunte', 'katori', 'uchiwa', 'mugicha'];
for (const [p, pref] of [[0.9, presser], [0.1, idler]] as [number, GiftId[]][]) {
  console.log(`差し入れ（押す ${p}）: 合う物を選ぶ ${f(med(p, pref))}秒 / 合わない物 ${f(med(p, [...pref].reverse()))}秒`);
}
