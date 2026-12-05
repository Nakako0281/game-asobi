// バランスの確認レポート: npm run bot
import { PLAYER_TAP_RATES, firstTryWin, meanBuyInterval, runBot } from './bot';

const f = (x: number | null | undefined) => (x == null || !isFinite(x) ? '  -  ' : x.toFixed(0).padStart(5));
const f1 = (x: number) => (isFinite(x) ? x.toFixed(1).padStart(5) : '  -  ');

console.log('タップ/秒 | ポチ解放 | ボス1 | 地層2 | 地層3 | M0クリア | 強化間隔 0-1分 1-5分 5-15分 | 初挑戦勝ち(1,2,3) | 出土品数');
for (const rate of [0, 1, ...PLAYER_TAP_RATES]) {
  const r = runBot({ tapRate: rate, duration: 1800 });
  const b1 = r.bosses.find((b) => b.k === 0)?.t;
  const wins = [0, 1, 2].map((k) => {
    const w = firstTryWin(r, k);
    return w == null ? '-' : w ? '○' : '×';
  });
  console.log(
    `${rate.toFixed(1).padStart(8)} | ${f(r.unlocks.pochi)} | ${f(b1)} | ${f(r.strata[1])} | ${f(r.strata[2])} | ${f(r.clearT)} | ${f1(
      meanBuyInterval(r, 0, 60),
    )} ${f1(meanBuyInterval(r, 60, 300))} ${f1(meanBuyInterval(r, 300, 900))} | ${wins.join(' ')} | ${r.items.length}`,
  );
}

for (const k of [0, 1, 2]) {
  let win = 0;
  let n = 0;
  for (const rate of PLAYER_TAP_RATES) {
    const w = firstTryWin(runBot({ tapRate: rate, duration: 1800 }), k);
    if (w != null) {
      n++;
      if (w) win++;
    }
  }
  console.log(`ボス${k + 1} 初挑戦の勝率: ${win}/${n}`);
}
