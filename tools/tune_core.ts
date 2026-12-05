// バランス探索の部品：つまみ（P）、目標（TARGET）、測り方（measure）、損失（loss）。tools/tune.ts と tools/probe.ts で使う
import { BAL, buildStrata, metersFor, toolPower } from '../src/balance';
import { NORMAL_PRESS, dugGrowth, itemsPerMin, meanBuyInterval, pochiShare, runBot } from './bot';

export interface P {
  h0: number;
  F: number;
  F2: number;
  F3: number;
  gamma: number;
  J1: number;
  J2: number;
  K1: number;
  K2: number;
  toolCost0: number;
  toolR: number;
  pochiDps: number;
  pochiCost0: number;
  pochiR: number;
  unlock: number;
  tierMult: number;
}

export const RANGE: Record<keyof P, [number, number, boolean]> = {
  h0: [1, 3000, true],
  F: [1.2, 40, true],
  F2: [1.2, 8, true],
  F3: [1.2, 8, true],
  gamma: [0.3, 1.2, false],
  J1: [2, 200, true],
  J2: [3, 200, true],
  K1: [1, 200, true],
  K2: [1, 200, true],
  toolCost0: [2, 2000, true],
  toolR: [1.07, 1.7, false],
  pochiDps: [0.5, 100, true],
  pochiCost0: [500, 100000, true],
  pochiR: [1.07, 1.5, false],
  unlock: [6, 29, false],
  tierMult: [2, 4, false],
};

// 目標（押している時間が半分の、ふつうのプレイヤー）
export const TARGET = { T1: 180, T2: 480, T3: 1000, i0: 4, i1: 8, i2: 15, share5: 0.35, share10: 0.5, pochi1: 70, grow: 8, zak: 4, ipm: 12, mps: 0.006 };

export function apply(p: P) {
  BAL.curve.h0 = p.h0;
  BAL.curve.F = [p.F, p.F2, p.F3];
  BAL.curve.G = [p.F ** p.gamma, p.F2 ** p.gamma, p.F3 ** p.gamma];
  BAL.curve.J = [p.J1, p.J2, p.J2];
  BAL.curve.K = [p.K1, p.K2, p.K2];
  buildStrata();
  BAL.tool.cost0 = p.toolCost0;
  BAL.tool.costR = p.toolR;
  BAL.pochi.dps0 = p.pochiDps;
  BAL.pochi.cost0 = p.pochiCost0;
  BAL.pochi.costR = p.pochiR;
  BAL.pochi.unlockDepth = p.unlock;
  BAL.tool.tierMult = p.tierMult;
  BAL.pochi.tierMult = p.tierMult;
}

export function measure(p: P) {
  apply(p);
  for (const st of BAL.strata) st.bossMeters = 0.001; // 到着時刻だけを見るため、ボスはすぐ倒れるようにする
  // 運の影響を減らすため、tests/fun.test.ts と同じ3通りの乱数で測って「まん中の値」をとる
  const ms = [1, 2, 3].map((seed) => measureOne(seed));
  const out = {} as Record<keyof (typeof ms)[0], number>;
  for (const key of Object.keys(ms[0]) as (keyof (typeof ms)[0])[]) out[key] = ms.map((x) => x[key]).sort((x, y) => x - y)[1];
  // まったく押さない人（強化は買う）が地層2に着く時刻
  const idle = runBot({ press: 0, duration: 900 });
  return { ...out, idle: idle.strata[1] ?? 3000 };
}

function measureOne(seed: number) {
  const r = runBot({ press: NORMAL_PRESS, duration: 1800, seed });
  const arrive = (k: number) => r.bosses.find((b) => b.k === k)?.t ?? 3000;
  const pochiBuy = r.buys.find((b) => b.kind === 'pochi')?.t ?? 3000;
  // 地層の中で、掘る速さが何倍になったか（いちばん伸びなかった地層）
  const grows = r.speeds.filter((x) => x.k < 3).map((x) => (x.boss > 0 ? x.boss / x.enter : 1));
  return {
    // 軍手（タダの強化）のあと、1振りで進む深さ（最初から「掘れてる」感じがするように）
    mps: metersFor(BAL.start.depth, 0, toolPower(2)),
    T1: arrive(0),
    T2: arrive(1),
    T3: arrive(2),
    i0: meanBuyInterval(r, 0, 60),
    i1: meanBuyInterval(r, 60, 300),
    i2: meanBuyInterval(r, 300, 900),
    share5: Math.max(0.01, pochiShare(r, 300, NORMAL_PRESS)),
    share10: Math.max(0.01, pochiShare(r, 600, NORMAL_PRESS)),
    pochi1: pochiBuy,
    pochiWait: pochiBuy - (r.unlocks.pochi ?? 0),
    grow: Math.max(1.01, Math.min(...grows)),
    // 岩盤の前の1分は、入ってすぐの1分より何倍掘れたか（＝出土品が何倍出るか）。いちばん伸びなかった地層
    // 1〜10分の、1分あたりの出土品の数
    ipm: Math.max(0.5, itemsPerMin(r, 60, 600)),
    zak: Math.max(0.05, Math.min(...[0, 1, 2].map((k) => dugGrowth(r, k) || 0.05))),
  };
}

export function loss(m: ReturnType<typeof measure>) {
  const l = (a: number, b: number) => {
    const v = Math.log(Math.min(a, 1e4) / b);
    return v * v;
  };
  // テストの範囲から外れたら大きな罰（範囲の中なら0）
  const out = (v: number, lo: number, hi: number) => (v < lo ? l(v, lo) : v > hi ? l(v, hi) : 0);
  const hard =
    out(m.i0, 3, 5.7) +
    out(m.i1, 4.2, 11.5) +
    out(m.i2, 8.5, 38) +
    out(m.T1, 160, 290) +
    out(m.T3, 850, 1500) +
    out(m.pochi1 - m.pochiWait, 32, 170) +
    out(m.pochiWait, 0, 28) +
    out(m.grow, 5.5, 1e9) +
    out(m.zak, 3.3, 1e9) +
    out(m.ipm, 11, 1e9) +
    out(m.share5, 0.22, 0.57) +
    out(m.share10, 0.32, 0.66) +
    out(m.idle, 0, 850);
  return (
    20 * hard +
    3 * l(m.T1, TARGET.T1) +
    l(m.T2, TARGET.T2) +
    l(m.T3, TARGET.T3) +
    2 * l(m.i0, TARGET.i0) +
    l(m.i1, TARGET.i1) +
    l(m.i2, TARGET.i2) +
    0.5 * l(m.share5, TARGET.share5) +
    0.5 * l(m.share10, TARGET.share10) +
    l(m.pochi1, TARGET.pochi1) +
    l(Math.max(m.pochiWait, 15), 15) +
    2 * l(Math.min(m.grow, TARGET.grow), TARGET.grow) +
    2 * l(Math.min(m.zak, TARGET.zak), TARGET.zak) +
    l(Math.min(m.ipm, TARGET.ipm), TARGET.ipm) +
    l(Math.min(m.mps, TARGET.mps), TARGET.mps)
  );
}
