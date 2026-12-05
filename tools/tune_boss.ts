// 岩盤ボスの耐久（bossMeters）を、初挑戦の勝率が目標になるように二分探索する: npx tsx tools/tune_boss.ts
// 目標: プレイヤー層（押す割合 0.1〜1）のうち、ボスまで来た人の8割が初挑戦で勝つ（85%ルール / Juul 2009 → 70〜85%）
import { BAL } from '../src/balance';
import { PLAYER_PRESS, firstTryWin, runBot } from './bot';

const TARGET = 0.8;
const DURATION = 2700;

function winRate(k: number): { rate: number; n: number } {
  let w = 0;
  let n = 0;
  for (const p of PLAYER_PRESS) {
    const r = firstTryWin(runBot({ press: p, duration: DURATION }), k);
    if (r == null) continue;
    n++;
    if (r) w++;
  }
  return { rate: n ? w / n : 0, n };
}

for (const st of BAL.strata) if (isFinite(st.bottom)) st.bossMeters = 0.001;
for (let k = 0; k < BAL.strata.length; k++) {
  if (!isFinite(BAL.strata[k].bottom)) continue;
  let lo = 0.01;
  let hi = 1000;
  for (let i = 0; i < 30; i++) {
    const mid = Math.sqrt(lo * hi);
    BAL.strata[k].bossMeters = mid;
    if (winRate(k).rate >= TARGET) lo = mid;
    else hi = mid;
  }
  // 勝率が目標を満たす、いちばん強い値
  BAL.strata[k].bossMeters = lo;
  const r = winRate(k);
  console.log(`地層${k + 1}: bossMeters = ${lo.toFixed(3)}  勝ち ${(r.rate * 100).toFixed(0)}%（ボスまで来た ${r.n}人中）`);
}
