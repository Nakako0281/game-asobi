// バランス探索の部品：つまみ（P）、目標（TARGET）、測り方（measure）、損失（loss）。tools/tune.ts と tools/probe.ts で使う
// 目標の根拠は docs/01_research.md §3（M3）
import { BAL, buildStrata } from '../src/balance';
import { type BotReport, NORMAL_PRESS, itemsPerMin, median, runBot } from './bot';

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
  tierMult: number;
  pochiDps: number;
  pochiCost0: number;
  pochiR: number;
  unlock: number;
  bBase: number;
  bPer: number;
  bCost0: number;
  bR: number;
  boss1: number;
  boss2: number;
  boss3: number;
  gYield: number;
  gCost: number;
  gR: number;
}

export const RANGE: Record<keyof P, [number, number, boolean]> = {
  h0: [0.5, 3000, true],
  F: [1.2, 60, true],
  F2: [1.2, 60, true],
  F3: [1.2, 60, true],
  gamma: [0.3, 1.4, false],
  J1: [1.5, 200, true],
  J2: [1.5, 200, true],
  K1: [1, 200, true],
  K2: [1, 200, true],
  toolCost0: [2, 2000, true],
  toolR: [1.07, 1.8, false],
  tierMult: [2, 4, false],
  pochiDps: [0.2, 200, true],
  pochiCost0: [20, 100000, true],
  pochiR: [1.07, 1.8, false],
  unlock: [2, 29, false],
  bBase: [15, 30, false],
  bPer: [1, 6, false],
  bCost0: [5, 5000, true],
  bR: [1.1, 2.5, false],
  boss1: [0.05, 200, true],
  boss2: [0.05, 200, true],
  boss3: [0.05, 200, true],
  gYield: [0.02, 20, true],
  gCost: [0.2, 200, true],
  gR: [1.2, 3, false],
};

// 目標（押している時間が半分の、ふつうのプレイヤー。考えて買う）
export const TARGET = {
  day1: 20, // 1日目の長さ（秒）
  reach1: 200, // はじめて岩盤1に着くまでの時間（秒、縁側の時間をふくむ）
  clear: 1320, // クリアまでの時間（秒）
  runMed: 55, // 1日の長さ（まん中の値）
  record: 0.8, // 最高記録を更新できた日の割合（85%ルールの類推）
  pochiDay: 4,
};

export function apply(p: P) {
  BAL.curve.h0 = p.h0;
  BAL.curve.F = [p.F, p.F2, p.F3];
  BAL.curve.G = [p.F ** p.gamma, p.F2 ** p.gamma, p.F3 ** p.gamma];
  BAL.curve.J = [p.J1, p.J2, p.J2];
  BAL.curve.K = [p.K1, p.K2, p.K2];
  buildStrata();
  BAL.tool.cost0 = p.toolCost0;
  BAL.tool.costR = p.toolR;
  BAL.tool.tierMult = p.tierMult;
  BAL.pochi.tierMult = p.tierMult;
  BAL.pochi.dps0 = p.pochiDps;
  BAL.pochi.cost0 = p.pochiCost0;
  BAL.pochi.costR = p.pochiR;
  BAL.pochi.unlockDepth = p.unlock;
  BAL.bottle.base = p.bBase;
  BAL.bottle.perLv = p.bPer;
  BAL.bottle.cost0 = p.bCost0;
  BAL.bottle.costR = p.bR;
  BAL.strata[0].bossMeters = p.boss1;
  BAL.strata[1].bossMeters = p.boss2;
  BAL.strata[2].bossMeters = p.boss3;
  BAL.garden.yieldMeters = p.gYield;
  BAL.garden.costMeters = p.gCost;
  BAL.garden.costR = p.gR;
}

/** 1人ぶんの数字。クリアできなかったら大きな値 */
export function stats(r: BotReport) {
  const NO = 1e5;
  const upTo = r.clearDay ?? r.days.length;
  const ds = r.days.slice(0, upTo);
  // 第1章（M3）の範囲：クリアした日は、クリアした瞬間まで（その先は M4 の縄文の層で、M4 のテストが測る）
  const secs = ds.map((d) => (r.clearDay === d.day && r.clearT != null ? Math.min(d.secs, r.clearT - d.playT) : d.secs)).sort((a, b) => a - b);
  const reach1 = r.reachDay[0] != null ? r.days[r.reachDay[0] - 1].playT + r.days[r.reachDay[0] - 1].secs : NO;
  // 岩盤を割るのに何日かかったか（着いた日から数えて、1 = その日のうちに割れた）
  const tries = [0, 1, 2].map((k) => (r.breakDay[k] != null && r.reachDay[k] != null ? r.breakDay[k] - r.reachDay[k] + 1 : 99));
  const clearDayRec = r.clearDay ? r.days[r.clearDay - 1] : null;
  return {
    day1: r.days[0].secs,
    buys1: r.days[0].buys.length,
    reach1,
    clear: r.clearT ?? NO,
    clearDays: r.clearDay ?? 999,
    runMed: secs[Math.floor(secs.length / 2)],
    runMax: secs[secs.length - 1],
    record: ds.slice(1).filter((d) => d.newBest).length / Math.max(1, ds.length - 1),
    buyDays: ds.filter((d) => d.buys.length > 0).length / Math.max(1, ds.length),
    pochiDay: r.pochiDay ?? 99,
    tryMax: Math.max(...tries),
    // 割れた岩盤のうち、着いた日に割れた数（壁らしさ。全部その日に割れると「できなかった！」がない）
    firstTry: tries.filter((x) => x === 1).length,
    // クリアした日に、庭の土（地層1）を何秒で抜けたか（強くなった実感）
    pass1: clearDayRec?.enter[1] ?? NO,
    ipm: itemsPerMin(r, upTo),
    // 最初の大物（井戸）を掘り当てた時刻
    found1: r.foundDay.well != null ? r.days[r.foundDay.well - 1].playT + r.days[r.foundDay.well - 1].secs : NO,
    // クリアまでのお金のうち、庭の設備から入った割合（庭が「もう1本の柱」になっているか）
    gardenShare: ds.reduce((a, d) => a + d.garden, 0) / Math.max(1, ds.reduce((a, d) => a + d.garden + d.earned, 0)),
    // クリアまでに建てた設備の数
    built: Object.values(r.final.garden).filter((lv) => lv > 0).length,
  };
}

export type Stats = ReturnType<typeof stats>;

export function measure(p: P) {
  apply(p);
  const seeds = [1, 2, 3];
  const all = seeds.map((seed) => stats(runBot({ press: NORMAL_PRESS, seed, stopAtClear: true, maxDays: 60 })));
  const out = {} as Record<keyof Stats, number>;
  for (const key of Object.keys(all[0]) as (keyof Stats)[]) out[key] = median(all, (x) => x[key]);
  // 作戦の差：道具だけ買う人、いちばん安い物から買う人、まったく押さない人
  const other = (o: Parameters<typeof runBot>[0]) => median(seeds, (seed) => runBot({ ...o, seed, stopAtClear: true, maxDays: 90 }).clearT ?? 1e5);
  return {
    ...out,
    toolOnly: other({ press: NORMAL_PRESS, policy: 'toolOnly' }),
    holeOnly: other({ press: NORMAL_PRESS, policy: 'holeOnly' }),
    cheapest: other({ press: NORMAL_PRESS, policy: 'cheapest' }),
    idle: other({ press: 0 }),
  };
}

export type Measure = ReturnType<typeof measure>;

export function loss(m: Measure) {
  const l = (a: number, b: number) => {
    const v = Math.log(Math.max(1e-3, Math.min(a, 1e6)) / b);
    return v * v;
  };
  // テストの範囲から外れたら大きな罰（範囲の中なら0）
  const out = (v: number, lo: number, hi: number) => (v < lo ? l(v, lo) + 0.05 : v > hi ? l(v, hi) + 0.05 : 0);
  const hard =
    out(m.day1, 15, 30) +
    out(m.buys1, 2, 99) +
    out(m.reach1, 150, 330) +
    out(m.clear, 900, 1800) +
    out(m.runMed, 30, 90) +
    out(m.runMax, 0, 150) +
    out(m.record, 0.65, 0.95) +
    out(m.buyDays, 0.9, 1) +
    out(m.pochiDay, 2, 6) +
    out(m.tryMax, 1, 3) +
    out(m.firstTry, 0, 2) +
    out(m.pass1, 0, 10) +
    out(m.ipm, 15, 1e9) +
    out(m.toolOnly / m.clear, 1.15, 1e9) +
    out(m.holeOnly / m.clear, 1.1, 1e9) +
    out(m.found1, 60, 240) +
    out(m.gardenShare, 0.15, 0.6) +
    out(m.built, 3, 9) +
    out(m.cheapest / m.clear, 0, 1.6) +
    out(m.idle / m.clear, 0, 2);
  return (
    20 * hard +
    l(m.day1, TARGET.day1) +
    2 * l(m.reach1, TARGET.reach1) +
    2 * l(m.clear, TARGET.clear) +
    l(m.runMed, TARGET.runMed) +
    2 * l(m.record, TARGET.record) +
    0.5 * l(m.pochiDay, TARGET.pochiDay) +
    0.5 * l(Math.max(m.toolOnly / m.clear, 1.15), 1.4) +
    0.5 * l(Math.max(m.holeOnly / m.clear, 1.1), 1.25) +
    0.5 * l(m.gardenShare, 0.3)
  );
}

// ---- M4：縄文・恐竜・地底湖（4〜6枚目の岩盤）の探索。最初の3つの地層（M3 のつまみ）は動かさない
// 目標の根拠は docs/01_research.md §3（M4）

export interface P4 {
  F4: number;
  F5: number;
  F6: number;
  J3: number;
  J4: number;
  J5: number;
  K3: number;
  K4: number;
  K5: number;
  boss4: number;
  boss5: number;
  boss6: number;
  bMax: number;
  /** 進化の値段（最高記録の深さの土代の何m ぶんか） */
  price: number;
}

export const RANGE4: Record<keyof P4, [number, number, boolean]> = {
  F4: [1.5, 80, true],
  F5: [1.5, 80, true],
  F6: [1.5, 80, true],
  J3: [1.2, 50, true],
  J4: [1.2, 50, true],
  J5: [1.2, 50, true],
  K3: [1, 300, true],
  K4: [1, 300, true],
  K5: [1, 300, true],
  boss4: [0.05, 500, true],
  boss5: [0.05, 500, true],
  boss6: [0.05, 500, true],
  // 水筒の打ち止めは28で決め打ち：M3 の人が第1章クリアまでに買うのが26〜27。これより下げると、最初の30分が変わってしまう
  bMax: [28, 28, false],
  price: [1, 3000, true],
};

export const TARGET4 = {
  seg: 900, // 新しい岩盤1枚ぶん（前の岩盤を割ってから、次を割るまで）の時間（秒）。10〜20分の真ん中
  // 1日の長さ：水筒は第1章クリアのころ（約100秒）で止まる。M3 の目標（まん中90秒・最長150秒）は第1章まで。
  // その先は「のびつづけない」ことが目標（M3 のクリア後は400秒）。いちばん長い日は、おにぎりを何度も取った日
  runMed: 120,
  runMax: 220,
  evoGap: 3.5, // 進化の間隔（日）。プレイテスト「3日くらい掘ったら1回」、地層1つで2回くらい
};

const GAMMA = Math.log(BAL.curve.G[0]) / Math.log(BAL.curve.F[0]);

export function apply4(p: P4) {
  BAL.curve.F = [...BAL.curve.F.slice(0, 3), p.F4, p.F5, p.F6];
  BAL.curve.G = BAL.curve.F.map((f) => f ** GAMMA);
  BAL.curve.J = [...BAL.curve.J.slice(0, 2), p.J3, p.J4, p.J5, p.J5];
  BAL.curve.K = [...BAL.curve.K.slice(0, 2), p.K3, p.K4, p.K5, p.K5];
  buildStrata();
  BAL.strata[3].bossMeters = p.boss4;
  BAL.strata[4].bossMeters = p.boss5;
  BAL.strata[5].bossMeters = p.boss6;
  BAL.bottle.maxLv = Math.round(p.bMax);
  BAL.evo.priceMeters = p.price;
}

/** 6枚目の岩盤まで遊んだ1人ぶんの数字（M4）。届かなかったら大きな値 */
export function stats4(r: BotReport) {
  const NO = 1e5;
  const last = 5;
  const upTo = r.breakDay[last] ?? r.days.length;
  const ds = r.days.slice(0, upTo);
  const secs = ds.map((d) => d.secs).sort((a, b) => a - b);
  const seg = (k: number) => (r.breakT[k] != null && r.breakT[k - 1] != null ? r.breakT[k] - r.breakT[k - 1] : NO);
  const tries = [3, 4, 5].map((k) => (r.breakDay[k] != null && r.reachDay[k] != null ? r.breakDay[k] - r.reachDay[k] + 1 : 99));
  return {
    seg4: seg(3),
    seg5: seg(4),
    seg6: seg(5),
    total: r.breakT[last] ?? NO,
    days: r.breakDay[last] ?? 999,
    runMed: secs[Math.floor(secs.length / 2)],
    runMax: secs[secs.length - 1],
    record: ds.slice(1).filter((d) => d.newBest).length / Math.max(1, ds.length - 1),
    buyDays: ds.filter((d) => d.buys.length > 0).length / Math.max(1, ds.length),
    tryMax: Math.max(...tries),
    firstTry: tries.filter((x) => x === 1).length,
    ipm: itemsPerMin(r, upTo),
    // 新しい岩盤の手ごたえ：はじめて割った日に、岩盤の前で過ごした秒数のうち いちばん短いもの（一瞬で割れると岩盤だと気づかない）
    bossMin: Math.min(...[3, 4, 5].map((k) => r.bossSecs[k] ?? 0)),
    // 進化（M4.1）：6枚目までの回数、間隔（日）のまん中、かけらがそろってから待った晩のいちばん長い数
    evoN: r.evoDays.filter((d) => d <= upTo).length,
    evoGap: r.evoDays.length >= 2 ? median(r.evoDays.slice(1).map((d, i) => d - r.evoDays[i]), (x) => x) : NO,
    evoWait: r.evoWait.length ? Math.max(...r.evoWait) : 0,
    gardenShare: ds.reduce((a, d) => a + d.garden, 0) / Math.max(1, ds.reduce((a, d) => a + d.garden + d.earned, 0)),
  };
}

export type Stats4 = ReturnType<typeof stats4>;

export function measure4(p: P4, others = true) {
  apply4(p);
  const seeds = [1, 2, 3];
  const all = seeds.map((seed) => stats4(runBot({ press: NORMAL_PRESS, seed, stopAtBoss: 5, maxDays: 200 })));
  const out = {} as Record<keyof Stats4, number>;
  for (const key of Object.keys(all[0]) as (keyof Stats4)[]) out[key] = median(all, (x) => x[key]);
  const other = (o: Parameters<typeof runBot>[0]) => median(seeds, (seed) => runBot({ ...o, seed, stopAtBoss: 5, maxDays: 300 }).breakT[5] ?? 1e5);
  return {
    ...out,
    toolOnly: others ? other({ press: NORMAL_PRESS, policy: 'toolOnly' }) : 0,
    cheapest: others ? other({ press: NORMAL_PRESS, policy: 'cheapest' }) : 0,
    forecast: others ? other({ press: NORMAL_PRESS, policy: 'forecast' }) : 0,
    idle: others ? other({ press: 0 }) : 0,
    noEvo: others ? other({ press: NORMAL_PRESS, policy: 'noEvo' }) : 0,
  };
}

export type Measure4 = ReturnType<typeof measure4>;

export function loss4(m: Measure4, others = true) {
  const l = (a: number, b: number) => {
    const v = Math.log(Math.max(1e-3, Math.min(a, 1e6)) / b);
    return v * v;
  };
  const out = (v: number, lo: number, hi: number) => (v < lo ? l(v, lo) + 0.05 : v > hi ? l(v, hi) + 0.05 : 0);
  let hard =
    out(m.seg4, 600, 1200) +
    out(m.seg5, 600, 1200) +
    out(m.seg6, 600, 1200) +
    out(m.runMed, 30, TARGET4.runMed) +
    out(m.runMax, 0, TARGET4.runMax) +
    out(m.record, 0.65, 0.95) +
    out(m.buyDays, 0.9, 1) +
    out(m.tryMax, 1, 3) +
    out(m.firstTry, 0, 2) +
    out(m.ipm, 15, 45) +
    out(m.bossMin, 6, 1e9) +
    out(m.evoGap, 2.5, 5) +
    out(m.evoWait, 0, 1);
  if (others)
    hard +=
      out(m.toolOnly / m.total, 1.15, 1e9) + out(m.cheapest / m.total, 0, 1.6) + out(m.forecast / m.total, 0, 1.2) + out(m.idle / m.total, 0, 2) + out(m.noEvo / m.total, 1.3, 1e9);
  return 20 * hard + l(m.seg4, TARGET4.seg) + l(m.seg5, TARGET4.seg) + l(m.seg6, TARGET4.seg) + 2 * l(m.record, 0.8) + l(m.runMed, 90) + l(m.evoGap, TARGET4.evoGap);
}

// ---- M5：地底人の町・マントル温泉・地球の核・地球の裏側（7〜10枚目の岩盤）の探索。6枚目まで（M4.1 のつまみ）は動かさない
// 目標の根拠は docs/01_research.md §3（M5）。M4 と同じ「岩盤1枚 10〜20分」「1日の長さが のびつづけない」「進化は3日くらいに1回」

export interface P5 {
  F7: number;
  F8: number;
  F9: number;
  F10: number;
  J6: number;
  J7: number;
  J8: number;
  J9: number;
  K6: number;
  K7: number;
  K8: number;
  K9: number;
  boss7: number;
  boss8: number;
  boss9: number;
  boss10: number;
}

export const RANGE5: Record<keyof P5, [number, number, boolean]> = {
  F7: [1.5, 200, true],
  F8: [1.5, 200, true],
  F9: [1.5, 200, true],
  F10: [1.5, 200, true],
  J6: [1.2, 50, true],
  J7: [1.2, 50, true],
  J8: [1.2, 50, true],
  J9: [1.2, 50, true],
  K6: [1, 300, true],
  K7: [1, 300, true],
  K8: [1, 300, true],
  K9: [1, 300, true],
  boss7: [1, 1e6, true],
  boss8: [1, 1e7, true],
  boss9: [1, 1e8, true],
  boss10: [1, 1e8, true],
};

// M5 の目標で M4 と変えたもの（docs/01_research.md §3 M5）：
//   1日の長さのまん中は140秒まで。M5 の日はどれも水筒が打ち止め（103秒）＋おにぎりで、約130秒で止まっている（M4 のまん中は第1章の短い日をふくむ）
//   記録更新の上限（95%）は外す。進化で毎日きのうより強いので、毎日更新できる。「できなかった」は岩盤（4枚のうち2枚以上は2日以上）が受けもつ
export const TARGET5 = { runMed: 140 };
export const M5_BOSSES = [6, 7, 8, 9];
export const M5_LAST = 9;

export function apply5(p: P5) {
  BAL.curve.F = [...BAL.curve.F.slice(0, 6), p.F7, p.F8, p.F9, p.F10];
  BAL.curve.G = BAL.curve.F.map((f) => f ** GAMMA);
  BAL.curve.J = [...BAL.curve.J.slice(0, 6), p.J6, p.J7, p.J8, p.J9];
  BAL.curve.K = [...BAL.curve.K.slice(0, 6), p.K6, p.K7, p.K8, p.K9];
  buildStrata();
  BAL.strata[6].bossMeters = p.boss7;
  BAL.strata[7].bossMeters = p.boss8;
  BAL.strata[8].bossMeters = p.boss9;
  BAL.strata[9].bossMeters = p.boss10;
}

/** 10枚目（貫通）まで遊んだ1人ぶんの数字（M5）。6枚目を割ったあとの日だけを見る */
export function stats5(r: BotReport) {
  const NO = 1e5;
  const from = r.breakDay[5] ?? r.days.length;
  const upTo = r.breakDay[M5_LAST] ?? r.days.length;
  const ds = r.days.slice(from, upTo);
  const secs = ds.map((d) => d.secs).sort((a, b) => a - b);
  const seg = (k: number) => (r.breakT[k] != null && r.breakT[k - 1] != null ? r.breakT[k] - r.breakT[k - 1] : NO);
  const tries = M5_BOSSES.map((k) => (r.breakDay[k] != null && r.reachDay[k] != null ? r.breakDay[k] - r.reachDay[k] + 1 : 99));
  const evo = r.evoDays.filter((d) => d > from && d <= upTo);
  return {
    seg7: seg(6),
    seg8: seg(7),
    seg9: seg(8),
    seg10: seg(9),
    total: r.breakT[M5_LAST] ?? NO,
    m5: r.breakT[M5_LAST] != null && r.breakT[5] != null ? r.breakT[M5_LAST] - r.breakT[5] : NO,
    days: r.breakDay[M5_LAST] ?? 999,
    runMed: secs.length ? secs[Math.floor(secs.length / 2)] : NO,
    runMax: secs.length ? secs[secs.length - 1] : NO,
    record: ds.filter((d) => d.newBest).length / Math.max(1, ds.length),
    buyDays: ds.filter((d) => d.buys.length > 0).length / Math.max(1, ds.length),
    tryMax: Math.max(...tries),
    firstTry: tries.filter((x) => x === 1).length,
    ipm: itemsPerMin(r, upTo),
    bossMin: Math.min(...M5_BOSSES.map((k) => r.bossSecs[k] ?? 0)),
    evoN: evo.length,
    evoGap: evo.length >= 2 ? median(evo.slice(1).map((d, i) => d - evo[i]), (x) => x) : NO,
    evoWait: r.evoWait.length ? Math.max(...r.evoWait) : 0,
  };
}

export type Stats5 = ReturnType<typeof stats5>;

export function measure5(p: P5, others = true) {
  apply5(p);
  const seeds = [1, 2, 3];
  const all = seeds.map((seed) => stats5(runBot({ press: NORMAL_PRESS, seed, stopAtBoss: M5_LAST, maxDays: 400 })));
  const out = {} as Record<keyof Stats5, number>;
  for (const key of Object.keys(all[0]) as (keyof Stats5)[]) out[key] = median(all, (x) => x[key]);
  const other = (o: Parameters<typeof runBot>[0]) => median(seeds, (seed) => runBot({ ...o, seed, stopAtBoss: M5_LAST, maxDays: 600 }).breakT[M5_LAST] ?? 1e5);
  return {
    ...out,
    toolOnly: others ? other({ press: NORMAL_PRESS, policy: 'toolOnly' }) : 0,
    cheapest: others ? other({ press: NORMAL_PRESS, policy: 'cheapest' }) : 0,
    forecast: others ? other({ press: NORMAL_PRESS, policy: 'forecast' }) : 0,
    idle: others ? other({ press: 0 }) : 0,
    noEvo: others ? other({ press: NORMAL_PRESS, policy: 'noEvo' }) : 0,
  };
}

export type Measure5 = ReturnType<typeof measure5>;

export function loss5(m: Measure5, others = true) {
  const l = (a: number, b: number) => {
    const v = Math.log(Math.max(1e-3, Math.min(a, 1e6)) / b);
    return v * v;
  };
  const out = (v: number, lo: number, hi: number) => (v < lo ? l(v, lo) + 0.05 : v > hi ? l(v, hi) + 0.05 : 0);
  let hard =
    out(m.seg7, 600, 1200) +
    out(m.seg8, 600, 1200) +
    out(m.seg9, 600, 1200) +
    out(m.seg10, 600, 1200) +
    out(m.runMed, 30, TARGET5.runMed) +
    out(m.runMax, 0, TARGET4.runMax) +
    out(m.record, 0.65, 1) +
    out(m.buyDays, 0.9, 1) +
    out(m.tryMax, 1, 3) +
    out(m.firstTry, 0, 2) +
    out(m.ipm, 15, 45) +
    out(m.bossMin, 6, 1e9) +
    out(m.evoGap, 2.5, 5) +
    out(m.evoWait, 0, 1);
  if (others)
    hard +=
      out(m.toolOnly / m.total, 1.15, 1e9) + out(m.cheapest / m.total, 0, 1.6) + out(m.forecast / m.total, 0, 1.2) + out(m.idle / m.total, 0, 2) + out(m.noEvo / m.total, 1.3, 1e9);
  return 20 * hard + l(m.seg7, TARGET4.seg) + l(m.seg8, TARGET4.seg) + l(m.seg9, TARGET4.seg) + l(m.seg10, TARGET4.seg) + l(m.m5, 4 * TARGET4.seg) + l(m.evoGap, TARGET4.evoGap);
}

// ---- M6：空（ブラジル側）と宇宙（月まで）。11枚目（かみなり様）と12枚目（月の地面）の探索。10枚目まで（M5 のつまみ）は動かさない
// 目標の根拠は docs/01_research.md §3（M6）。M5 と同じ「岩盤1枚 10〜20分」「1日の長さが のびつづけない」「進化は3日くらいに1回」
// それに「さいごの岩盤（月）は2日以内に割れる」（終わりの前で長く待たせない：ピーク・エンド）

export interface P6 {
  F11: number;
  F12: number;
  J9: number;
  J10: number;
  K9: number;
  K10: number;
  boss11: number;
  boss12: number;
}

export const RANGE6: Record<keyof P6, [number, number, boolean]> = {
  F11: [1.5, 200, true],
  F12: [1.5, 200, true],
  J9: [1.2, 50, true],
  J10: [1.2, 50, true],
  K9: [1, 300, true],
  K10: [1, 300, true],
  boss11: [1, 1e8, true],
  boss12: [1, 1e9, true],
};

export const M6_BOSSES = [10, 11];
export const M6_LAST = 11;

export function apply6(p: P6) {
  BAL.curve.F = [...BAL.curve.F.slice(0, 10), p.F11, p.F12];
  BAL.curve.G = BAL.curve.F.map((f) => f ** GAMMA);
  BAL.curve.J = [...BAL.curve.J.slice(0, 9), p.J9, p.J10];
  BAL.curve.K = [...BAL.curve.K.slice(0, 9), p.K9, p.K10];
  buildStrata();
  BAL.strata[10].bossMeters = p.boss11;
  BAL.strata[11].bossMeters = p.boss12;
}

/** 月まで遊んだ1人ぶんの数字（M6）。10枚目（貫通）を割ったあとの日だけを見る */
export function stats6(r: BotReport) {
  const NO = 1e5;
  const from = r.breakDay[M5_LAST] ?? r.days.length;
  const upTo = r.breakDay[M6_LAST] ?? r.days.length;
  const ds = r.days.slice(from, upTo);
  const secs = ds.map((d) => d.secs).sort((a, b) => a - b);
  const seg = (k: number) => (r.breakT[k] != null && r.breakT[k - 1] != null ? r.breakT[k] - r.breakT[k - 1] : NO);
  const tries = M6_BOSSES.map((k) => (r.breakDay[k] != null && r.reachDay[k] != null ? r.breakDay[k] - r.reachDay[k] + 1 : 99));
  const evo = r.evoDays.filter((d) => d > from && d <= upTo);
  return {
    seg11: seg(10),
    seg12: seg(11),
    total: r.breakT[M6_LAST] ?? NO,
    m6: r.breakT[M6_LAST] != null && r.breakT[M5_LAST] != null ? r.breakT[M6_LAST] - r.breakT[M5_LAST] : NO,
    days: r.breakDay[M6_LAST] ?? 999,
    runMed: secs.length ? secs[Math.floor(secs.length / 2)] : NO,
    runMax: secs.length ? secs[secs.length - 1] : NO,
    record: ds.filter((d) => d.newBest).length / Math.max(1, ds.length),
    buyDays: ds.filter((d) => d.buys.length > 0).length / Math.max(1, ds.length),
    tryMax: Math.max(...tries),
    tryMoon: tries[1],
    firstTry: tries.filter((x) => x === 1).length,
    ipm: ds.reduce((a, d) => a + d.items, 0) / Math.max(1, ds.reduce((a, d) => a + d.secs, 0)) * 60,
    bossMin: Math.min(...M6_BOSSES.map((k) => r.bossSecs[k] ?? 0)),
    evoN: evo.length,
    evoGap: evo.length >= 2 ? median(evo.slice(1).map((d, i) => d - evo[i]), (x) => x) : NO,
    evoWait: r.evoWait.length ? Math.max(...r.evoWait) : 0,
  };
}

export type Stats6 = ReturnType<typeof stats6>;

export function measure6(p: P6, others = true) {
  apply6(p);
  const seeds = [1, 2, 3];
  const all = seeds.map((seed) => stats6(runBot({ press: NORMAL_PRESS, seed, stopAtBoss: M6_LAST, maxDays: 500 })));
  const out = {} as Record<keyof Stats6, number>;
  for (const key of Object.keys(all[0]) as (keyof Stats6)[]) out[key] = median(all, (x) => x[key]);
  const other = (o: Parameters<typeof runBot>[0]) => median(seeds, (seed) => runBot({ ...o, seed, stopAtBoss: M6_LAST, maxDays: 700 }).breakT[M6_LAST] ?? 1e5);
  return {
    ...out,
    toolOnly: others ? other({ press: NORMAL_PRESS, policy: 'toolOnly' }) : 0,
    cheapest: others ? other({ press: NORMAL_PRESS, policy: 'cheapest' }) : 0,
    forecast: others ? other({ press: NORMAL_PRESS, policy: 'forecast' }) : 0,
    idle: others ? other({ press: 0 }) : 0,
    noEvo: others ? other({ press: NORMAL_PRESS, policy: 'noEvo' }) : 0,
  };
}

export type Measure6 = ReturnType<typeof measure6>;

export function loss6(m: Measure6, others = true) {
  const l = (a: number, b: number) => {
    const v = Math.log(Math.max(1e-3, Math.min(a, 1e6)) / b);
    return v * v;
  };
  const out = (v: number, lo: number, hi: number) => (v < lo ? l(v, lo) + 0.05 : v > hi ? l(v, hi) + 0.05 : 0);
  let hard =
    out(m.seg11, 600, 1200) +
    out(m.seg12, 600, 1200) +
    out(m.runMed, 30, TARGET5.runMed) +
    out(m.runMax, 0, TARGET4.runMax) +
    out(m.record, 0.65, 1) +
    out(m.buyDays, 0.9, 1) +
    out(m.tryMax, 1, 3) +
    out(m.tryMoon, 1, 2) +
    out(m.firstTry, 0, 1) +
    out(m.ipm, 15, 45) +
    out(m.bossMin, 6, 1e9) +
    out(m.evoGap, 2.5, 5) +
    out(m.evoWait, 0, 1);
  if (others)
    hard +=
      out(m.toolOnly / m.total, 1.15, 1e9) + out(m.cheapest / m.total, 0, 1.6) + out(m.forecast / m.total, 0, 1.2) + out(m.idle / m.total, 0, 2) + out(m.noEvo / m.total, 1.3, 1e9);
  return 20 * hard + l(m.seg11, TARGET4.seg) + l(m.seg12, TARGET4.seg) + l(m.m6, 2 * TARGET4.seg) + l(m.evoGap, TARGET4.evoGap);
}
