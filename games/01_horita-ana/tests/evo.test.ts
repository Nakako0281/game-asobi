// M4.1 の回帰テスト：堀田さんの進化（プレイテスト 2026-12-07「深くなると スコップとポチだけで つまらない」）
// 目標の根拠は docs/01_research.md §3（M4.1）
import { describe, expect, it } from 'vitest';
import { BAL, evoMult, kakeraDepth, stratumSpan } from '../src/balance';
import { SAVE_VERSION, canEvolve, evolve, migrate, newState, predictDay } from '../src/logic';
import { NORMAL_PRESS, median, runBot } from '../tools/bot';
import { stats4 } from '../tools/tune_core';

const seeds = [1, 2, 3];
const runs = seeds.map((seed) => runBot({ press: NORMAL_PRESS, seed, stopAtBoss: 5, maxDays: 200 }));
const st = runs.map(stats4);
const med = (f: (x: (typeof st)[0]) => number) => median(st, f);

describe('M4.1：堀田さんの進化', () => {
  it('進化は 2.5〜5日に1回（プレイテスト「3日くらい掘ったら1回」）。6枚目の岩盤までに4回以上', () => {
    expect(med((x) => x.evoGap)).toBeGreaterThanOrEqual(2.5);
    expect(med((x) => x.evoGap)).toBeLessThanOrEqual(5);
    expect(med((x) => x.evoN)).toBeGreaterThanOrEqual(4);
  });

  it('かけらがそろったら、たいていその晩に進化できる（お金で待たされても1晩まで）', () => {
    expect(med((x) => x.evoWait)).toBeLessThanOrEqual(1);
  });

  it('進化しない人は、する人より3割以上おそい（進化に意味がある）', () => {
    const total = med((x) => x.total);
    const noEvo = median(seeds, (seed) => runBot({ press: NORMAL_PRESS, policy: 'noEvo', seed, stopAtBoss: 5, maxDays: 120 }).breakT[5] ?? Infinity);
    expect(noEvo).toBeGreaterThanOrEqual(total * 1.3);
  });

  it('第1章（最初の約30分）では進化しない（かけらは縄文の層から）', () => {
    for (const r of runs) for (const d of r.evoDays) expect(d).toBeGreaterThan(r.clearDay!);
    expect(kakeraDepth(0)).toBeGreaterThan(BAL.strata[BAL.evo.fromStratum].top);
  });

  it('かけらは地層ごとに決まった数、深い順に並ぶ。M5：前半に3個、のこりは岩盤の中（割ったときに出る）', () => {
    for (let i = 1; i < 40; i++) expect(kakeraDepth(i)).toBeGreaterThan(kakeraDepth(i - 1));
    const k = BAL.evo.fromStratum;
    const st = BAL.strata[k];
    const all = [...Array(40).keys()].map(kakeraDepth);
    const inK = all.filter((d) => d >= st.top && d < st.bottom);
    const inBoss = all.filter((d) => d > st.bottom && d < st.bottom + 1e-3);
    expect(inK.length + inBoss.length).toBe(BAL.evo.perStratum);
    expect(inK.length).toBe(BAL.evo.need);
    expect(Math.max(...inK)).toBeLessThan(st.top + stratumSpan(k) / 2);
  });

  it('進化：かけらとお金が減り、掘る力が mult 倍。あしたの予想も深くなる', () => {
    const s = newState(3);
    s.phase = 'rest';
    s.best = 300;
    s.kakera = BAL.evo.need;
    s.money = 1e30;
    const before = predictDay(s).depth;
    expect(predictDay(s, 'evo').depth).toBeGreaterThan(before);
    expect(canEvolve(s)).toBe(true);
    expect(evolve(s)).toBe(true);
    expect(s.evo).toBe(1);
    expect(s.kakera).toBe(0);
    expect(evoMult(s.evo)).toBe(BAL.evo.mult);
    expect(canEvolve(s)).toBe(false);
  });

  it('M4（v5）のセーブは、進化0回・かけら0個で引きつぐ（かけらは、次に通ったときに拾える）', () => {
    const old = newState(9) as unknown as Record<string, unknown>;
    Object.assign(old, { v: 5, money: 999, toolLv: 200, best: 1500 });
    delete old.evo;
    delete old.kakera;
    delete old.kakeraGot;
    const s = migrate(JSON.parse(JSON.stringify(old)))!;
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.toolLv).toBe(200);
    expect(s.best).toBe(1500);
    expect([s.evo, s.kakera, s.kakeraGot]).toEqual([0, 0, 0]);
  });
});
