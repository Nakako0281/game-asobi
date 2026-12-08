// M4 の回帰テスト：docs/01_research.md §3（M4）の目標を、自動プレイBotで確かめる
// 4〜6枚目の岩盤（縄文・恐竜・地底湖）、出土品の数、縁側の「あした 約○m」、回覧板、M3 のセーブの引きつぎ
import { describe, expect, it } from 'vitest';
import { BAL, FACILITY_IDS, bottleSecs, facilityCost, upgradeCost } from '../src/balance';
import { NEWS, newsCtx } from '../src/data/news';
import { SAVE_VERSION, migrate, newState } from '../src/logic';
import { NORMAL_PRESS, median, runBot } from '../tools/bot';
import { TARGET4, stats, stats4 } from '../tools/tune_core';

const seeds = [1, 2, 3];
const runs = seeds.map((seed) => runBot({ press: NORMAL_PRESS, seed, stopAtBoss: 5, maxDays: 200 }));
const st = runs.map(stats4);
const med = (f: (x: (typeof st)[0]) => number) => median(st, f);
const total = med((x) => x.total);
const totalOf = (o: Parameters<typeof runBot>[0]) => median(seeds, (seed) => runBot({ ...o, seed, stopAtBoss: 5, maxDays: 300 }).breakT[5] ?? Infinity);

describe('M4：新しい地層（縄文・恐竜・地底湖）', () => {
  it('新しい岩盤1枚ぶんは 10〜20分（前の岩盤を割ってから、次を割るまで）', () => {
    for (const key of ['seg4', 'seg5', 'seg6'] as const) {
      const v = med((x) => x[key]);
      expect(v, key).toBeGreaterThanOrEqual(600);
      expect(v, key).toBeLessThanOrEqual(1200);
    }
  });

  it('6枚目まで、1日の長さは まん中で120秒まで、いちばん長い日でも220秒まで（のびつづけない。M3 のクリア後は400秒になっていた）', () => {
    expect(med((x) => x.runMed)).toBeGreaterThanOrEqual(30);
    expect(med((x) => x.runMed)).toBeLessThanOrEqual(TARGET4.runMed);
    expect(med((x) => x.runMax)).toBeLessThanOrEqual(TARGET4.runMax);
  });

  it('6枚目まで、最高記録を更新できる日は65%以上、9割以上の日で何か買える', () => {
    // M5：上限（95%）は外した。M4.1 の進化で毎日きのうより強いので、毎日更新できる。「できなかった」は岩盤（2日以上かかる岩盤）が受けもつ
    expect(med((x) => x.record)).toBeGreaterThanOrEqual(0.65);
    expect(med((x) => x.buyDays)).toBeGreaterThanOrEqual(0.9);
  });

  it('新しい岩盤は、割る日に6秒以上 向き合う（一瞬で割れると、岩盤だと気づかない）', () => {
    expect(med((x) => x.bossMin)).toBeGreaterThanOrEqual(6);
  });

  it('新しい岩盤も、着いた日に割れるのは3枚のうち2枚まで。どれも3日以内に割れる', () => {
    expect(med((x) => x.firstTry)).toBeLessThanOrEqual(2);
    expect(med((x) => x.tryMax)).toBeLessThanOrEqual(3);
  });
});

describe('M4：出土品は 多すぎず、先が見える', () => {
  it('掘っているあいだの出土品は 1分に15〜45個（M3 は111個で、1つ1つがうれしくなかった）', () => {
    expect(med((x) => x.ipm)).toBeGreaterThanOrEqual(15);
    expect(med((x) => x.ipm)).toBeLessThanOrEqual(45);
    const first = seeds.map((seed) => stats(runBot({ press: NORMAL_PRESS, seed, stopAtClear: true, maxDays: 60 })));
    expect(median(first, (x) => x.ipm)).toBeLessThanOrEqual(45);
  });

  it('先に見えている出土品は10個', () => {
    const s = newState(5);
    expect(s.nextItems.length).toBe(BAL.items.ahead);
    expect(BAL.items.ahead).toBe(10);
  });
});

describe('M4：作戦（縁側で何を買うか）', () => {
  it('札の「あした 約○m」だけを見て買っても、考えて買う人の1.2倍以内で6枚目まで行ける（札の情報で選べる）', () => {
    expect(totalOf({ press: NORMAL_PRESS, policy: 'forecast' })).toBeLessThanOrEqual(total * 1.2);
  });

  it('道具だけ買うと、考えて買うより15%以上 おそい（買い方に意味がある）', () => {
    expect(totalOf({ press: NORMAL_PRESS, policy: 'toolOnly' })).toBeGreaterThanOrEqual(total * 1.15);
  });

  it('いちばん安い物から買っても1.6倍以内、まったく押さなくても2倍以内（罠はない、指が疲れない）', () => {
    expect(totalOf({ press: NORMAL_PRESS, policy: 'cheapest' })).toBeLessThanOrEqual(total * 1.6);
    expect(totalOf({ press: 0 })).toBeLessThanOrEqual(total * 2);
  });

  it('縁側の「あした 約○m」は当たる（岩盤の前で終わらない日の深さが、まん中で±10%以内。予想より1割以上 浅い日は1割未満）', () => {
    // 予想は出土品・光る何かの運を入れないので、実際は少し深くなるのはよい。約束より浅いのはよくない
    const ratio: number[] = [];
    for (const r of runs) for (const d of r.days) if (d.pred && d.bossK == null && d.pred.bossK == null) ratio.push(d.depth / d.pred.depth);
    expect(ratio.length).toBeGreaterThan(60);
    expect(median(ratio, (x) => Math.abs(Math.log(x)))).toBeLessThanOrEqual(Math.log(1.1));
    expect(ratio.filter((x) => x < 0.9).length / ratio.length).toBeLessThan(0.1);
  });
});

describe('M4：打ち止め（レベル上限）', () => {
  it('水筒（体力）と庭の設備は打ち止めがあり、札は「これ以上」と出せる（値段が Infinity）', () => {
    expect(bottleSecs(BAL.bottle.maxLv + 10)).toBe(bottleSecs(BAL.bottle.maxLv));
    expect(upgradeCost('bottle', BAL.bottle.maxLv)).toBe(Infinity);
    for (const id of FACILITY_IDS) expect(facilityCost(id, BAL.garden.maxLv)).toBe(Infinity);
  });
});

describe('M4：回覧板（日付と、自分の進み具合で選ぶ）', () => {
  const base = { broken: 0, best: 0, pochiLv: 0, found: [], garden: { well: 0, onsen: 0, oil: 0, museum: 0 }, zukan: 0, zukanTotal: 57 } as const;
  it('どの日も、流せる記事が10本以上ある', () => {
    for (let day = 1; day <= 200; day++) {
      const c = newsCtx({ ...base, found: [], garden: { ...base.garden }, day });
      expect(NEWS.filter((n) => n.when(c)).length, `${day}日目`).toBeGreaterThanOrEqual(10);
    }
  });

  it('夏休みの「あと○日」は8月31日まで、お盆の記事はお盆に出る', () => {
    const at = (day: number) => NEWS.filter((n) => n.when(newsCtx({ ...base, found: [], garden: { ...base.garden }, day }))).map((n) => n.text);
    expect(at(30).some((t) => t.includes('{left}'))).toBe(true);
    expect(at(43).some((t) => t.includes('{left}'))).toBe(false);
    expect(at(24).some((t) => t.includes('迎え火'))).toBe(true); // 8月13日
  });

  it('記事の差しこみは、画面が知っているものだけ', () => {
    const known = ['{depth}', '{best}', '{stratum}', '{pochi}', '{left}', '{n}', '{day}', '{zukan}'];
    for (const n of NEWS) for (const m of n.text.match(/\{\w+\}/g) ?? []) expect(known, n.text).toContain(m);
  });
});

describe('M4：M3 のセーブを引きつぐ', () => {
  it('お金・強化・図鑑はそのまま。400m より深い最高記録は 400m（新しい土偶の岩盤）にそろえる', () => {
    const old = newState(9) as unknown as Record<string, unknown>;
    Object.assign(old, { v: 4, money: 123456, toolLv: 150, best: 2300, broken: 3, zukan: { doki: 3 }, nextItems: [1, 2, 3], phase: 'dig', depth: 2100, stratum: 3 });
    delete old.todaySwings;
    const s = migrate(JSON.parse(JSON.stringify(old)))!;
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.money).toBe(123456);
    expect(s.toolLv).toBe(150);
    expect(s.zukan.doki).toBe(3);
    expect(s.best).toBe(400);
    expect(s.phase).toBe('rest');
    expect(s.nextItems).toEqual([]);
  });
});
