// バランスの自動探索: npx tsx tools/tune.ts
// docs/01_research.md §3 のタイミング目標に近づくように、balance.ts のつまみをランダム探索＋山登りで探す。
// 結果は表示するだけ。採用する値は人（とAI）が balance.ts に書き写す。
import { BAL, buildStrata, metersFor, toolPower } from '../src/balance';
import { meanBuyInterval, pochiShare, runBot } from './bot';

interface P {
  h0: number;
  F0: number;
  F1: number;
  F2: number;
  gamma: number;
  J: number;
  K: number;
  toolCost0: number;
  toolR: number;
  pochiDps: number;
  pochiCost0: number;
  pochiR: number;
  unlock: number;
}

const RANGE: Record<keyof P, [number, number, boolean]> = {
  h0: [1, 5000, true],
  F0: [2, 3000, true],
  F1: [2, 300, true],
  F2: [2, 300, true],
  gamma: [0.3, 1.1, false],
  J: [1.1, 4, false],
  K: [1, 4, false],
  toolCost0: [100, 2000, true],
  toolR: [1.07, 1.25, false],
  pochiDps: [0.05, 300, true],
  pochiCost0: [800, 200000, true],
  pochiR: [1.08, 1.25, false],
  unlock: [6, 29, false],
};

// 目標（タップ5回/秒の、ふつうのプレイヤー）
const TARGET = { T1: 210, T2: 480, T3: 1000, i0: 4, i1: 8, i2: 15, mpt: 0.06, share5: 0.35, share10: 0.5, pochi1: 100 };

function apply(p: P) {
  BAL.curve.h0 = p.h0;
  BAL.curve.F = [p.F0, p.F1, p.F2];
  BAL.curve.G = [p.F0 ** p.gamma, p.F1 ** p.gamma, p.F2 ** p.gamma];
  BAL.curve.J = p.J;
  BAL.curve.K = p.K;
  buildStrata();
  BAL.tool.cost0 = p.toolCost0;
  BAL.tool.costR = p.toolR;
  BAL.pochi.dps0 = p.pochiDps;
  BAL.pochi.cost0 = p.pochiCost0;
  BAL.pochi.costR = p.pochiR;
  BAL.pochi.unlockDepth = p.unlock;
}

function measure(p: P) {
  apply(p);
  for (const st of BAL.strata) st.bossMeters = 0.001; // 到着時刻だけを見るため、ボスはすぐ倒れるようにする
  const r = runBot({ tapRate: 5, duration: 1800 });
  const arrive = (k: number) => r.bosses.find((b) => b.k === k)?.t ?? 3000;
  return {
    T1: arrive(0),
    T2: arrive(1),
    T3: arrive(2),
    i0: meanBuyInterval(r, 0, 60),
    i1: meanBuyInterval(r, 60, 300),
    i2: meanBuyInterval(r, 300, 900),
    // 軍手（タダの強化）のあと、1タップで進む深さ
    mpt: metersFor(BAL.start.depth, 0, toolPower(2)),
    // 5分時点でのポチの力の割合（放置が強すぎるとタップの意味がなくなる）
    share5: Math.max(0.01, pochiShare(r, 300, 5)),
    share10: Math.max(0.01, pochiShare(r, 600, 5)),
    // ポチを初めて買えた時刻（2本目の強化軸は1〜3分で。解放から待たせすぎない）
    pochi1: r.buys.find((b) => b.kind === 'pochi')?.t ?? 3000,
    pochiWait: (r.buys.find((b) => b.kind === 'pochi')?.t ?? 3000) - (r.unlocks.pochi ?? 0),
  };
}

function loss(m: ReturnType<typeof measure>) {
  const l = (a: number, b: number) => {
    const v = Math.log(Math.min(a, 1e4) / b);
    return v * v;
  };
  return 3 * l(m.T1, TARGET.T1) + l(m.T2, TARGET.T2) + l(m.T3, TARGET.T3) + 2 * l(m.i0, TARGET.i0) + l(m.i1, TARGET.i1) + l(m.i2, TARGET.i2) + l(m.mpt, TARGET.mpt) + 0.5 * l(m.share5, TARGET.share5) + 0.5 * l(m.share10, TARGET.share10) + l(m.pochi1, TARGET.pochi1) + l(Math.max(m.pochiWait, 15), 15);
}

let seed = 7;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};

function sample(): P {
  const p = {} as P;
  for (const k of Object.keys(RANGE) as (keyof P)[]) {
    const [a, b, log] = RANGE[k];
    p[k] = log ? Math.exp(Math.log(a) + rnd() * (Math.log(b) - Math.log(a))) : a + rnd() * (b - a);
  }
  return p;
}

function mutate(p: P, scale: number): P {
  const q = { ...p };
  for (const k of Object.keys(RANGE) as (keyof P)[]) {
    if (rnd() < 0.4) {
      const [a, b, log] = RANGE[k];
      if (log) q[k] = Math.min(b, Math.max(a, q[k] * Math.exp((rnd() - 0.5) * scale)));
      else q[k] = Math.min(b, Math.max(a, q[k] + (rnd() - 0.5) * scale * (b - a) * 0.3));
    }
  }
  return q;
}

let best = sample();
let bestL = loss(measure(best));
const N = Number(process.argv[2] ?? 600);
for (let i = 0; i < N; i++) {
  const p = sample();
  const l = loss(measure(p));
  if (l < bestL) {
    best = p;
    bestL = l;
  }
}
for (let i = 0; i < N; i++) {
  const p = mutate(best, i < N / 2 ? 1 : 0.4);
  const l = loss(measure(p));
  if (l < bestL) {
    best = p;
    bestL = l;
  }
}
const m = measure(best);
console.log('loss', bestL.toFixed(4));
console.log(JSON.stringify(best, (_, v) => (typeof v === 'number' ? Number(v.toPrecision(4)) : v), 1));
console.log(m);
