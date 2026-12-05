// 岩盤ボスの耐久（bossMeters）を、初挑戦の勝率が目標になるように二分探索する: npx tsx tools/tune_boss.ts
// 目標: プレイヤー層（タップ2.5〜7回/秒）のうち 8割が初挑戦で勝つ（85%ルール / Juul 2009 → 70〜85%）
import { BAL } from '../src/balance';
import { PLAYER_TAP_RATES, firstTryWin, runBot } from './bot';

const TARGET_WINS = 8; // 10人中

function wins(k: number): number {
  let w = 0;
  for (const rate of PLAYER_TAP_RATES) if (firstTryWin(runBot({ tapRate: rate, duration: 1800 }), k)) w++;
  return w;
}

for (const st of BAL.strata) if (isFinite(st.bottom)) st.bossMeters = 0.001;
for (let k = 0; k < BAL.strata.length; k++) {
  if (!isFinite(BAL.strata[k].bottom)) continue;
  let lo = 0.01;
  let hi = 50;
  for (let i = 0; i < 30; i++) {
    const mid = Math.sqrt(lo * hi);
    BAL.strata[k].bossMeters = mid;
    if (wins(k) >= TARGET_WINS) lo = mid;
    else hi = mid;
  }
  // 「8人が勝てる」いちばん強い値
  BAL.strata[k].bossMeters = lo;
  console.log(`地層${k + 1}: bossMeters = ${BAL.strata[k].bossMeters.toFixed(3)}  勝ち ${wins(k)}/${PLAYER_TAP_RATES.length}`);
}
