// バランスの確認レポート: npm run bot
import { NORMAL_PRESS, PLAYER_PRESS, firstTryWin, itemsPerMin, meanBuyInterval, pochiShare, runBot } from './bot';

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
