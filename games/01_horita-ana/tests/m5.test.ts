// M5 の回帰テスト：docs/01_research.md §3（M5）の目標を、自動プレイBotで確かめる
// 7〜10枚目の岩盤（地底人の町・マントル温泉・地球の核・地球の裏側）、貫通（第3章のおわり）、そのあとの空、M4.1 のセーブの引きつぎ
import { describe, expect, it } from 'vitest';
import { BAL, CHAPTER_BOSSES, emptyGarden, kakeraDepth } from '../src/balance';
import { DAY } from '../src/data/day';
import { NEWS, newsCtx } from '../src/data/news';
import { STRATA } from '../src/data/strata';
import { meters } from '../src/format';
import { SAVE_VERSION, migrate, newState } from '../src/logic';
import { NORMAL_PRESS, median, runBot } from '../tools/bot';
import { M5_LAST, TARGET4, TARGET5, stats5 } from '../tools/tune_core';

const seeds = [1, 2, 3];
const runs = seeds.map((seed) => runBot({ press: NORMAL_PRESS, seed, stopAtBoss: M5_LAST, maxDays: 400 }));
const st = runs.map(stats5);
const med = (f: (x: (typeof st)[0]) => number) => median(st, f);
const total = med((x) => x.total);
const totalOf = (o: Parameters<typeof runBot>[0]) => median(seeds, (seed) => runBot({ ...o, seed, stopAtBoss: M5_LAST, maxDays: 600 }).breakT[M5_LAST] ?? Infinity);

describe('M5：地球の裏側まで', () => {
  it('新しい岩盤1枚ぶんは 10〜20分（前の岩盤を割ってから、次を割るまで）', () => {
    for (const key of ['seg7', 'seg8', 'seg9', 'seg10'] as const) {
      const v = med((x) => x[key]);
      expect(v, key).toBeGreaterThanOrEqual(600);
      expect(v, key).toBeLessThanOrEqual(1200);
    }
  });

  it('6枚目のあと、1日の長さは まん中で140秒まで、いちばん長い日でも220秒まで（水筒の打ち止め＋おにぎりで止まり、のびつづけない）', () => {
    expect(med((x) => x.runMed)).toBeGreaterThanOrEqual(30);
    expect(med((x) => x.runMed)).toBeLessThanOrEqual(TARGET5.runMed);
    expect(med((x) => x.runMax)).toBeLessThanOrEqual(TARGET4.runMax);
  });

  it('最高記録を更新できる日は65%以上（進化で毎日強いので上限はない。「できなかった」は岩盤が受けもつ）、9割以上の日で何か買える', () => {
    expect(med((x) => x.record)).toBeGreaterThanOrEqual(0.65);
    expect(med((x) => x.buyDays)).toBeGreaterThanOrEqual(0.9);
  });

  it('岩盤は、割る日に6秒以上 向き合い、着いた日に割れるのは4枚のうち2枚まで（2枚以上は「きょうは割れなかった」がある）、どれも3日以内に割れる', () => {
    expect(med((x) => x.bossMin)).toBeGreaterThanOrEqual(6);
    expect(med((x) => x.firstTry)).toBeLessThanOrEqual(2);
    expect(med((x) => x.tryMax)).toBeLessThanOrEqual(3);
  });

  it('進化は 2.5〜5日に1回、かけらがそろってから待つのは1晩まで', () => {
    expect(med((x) => x.evoGap)).toBeGreaterThanOrEqual(2.5);
    expect(med((x) => x.evoGap)).toBeLessThanOrEqual(5);
    expect(med((x) => x.evoWait)).toBeLessThanOrEqual(1);
  });

  it('出土品は 1分に15〜45個', () => {
    expect(med((x) => x.ipm)).toBeGreaterThanOrEqual(15);
    expect(med((x) => x.ipm)).toBeLessThanOrEqual(45);
  });

  it('10枚目（地球の裏側）を割ると、さいごの区切りの画面になる', () => {
    expect(CHAPTER_BOSSES[CHAPTER_BOSSES.length - 1]).toBe(M5_LAST);
    expect(DAY.chapters.length).toBe(CHAPTER_BOSSES.length);
    expect(STRATA[M5_LAST].boss).not.toBeNull();
    // M6：その先の空にも岩盤（かみなり様）があり、さいごは 月
    expect(STRATA[M5_LAST + 1].boss).not.toBeNull();
    for (const r of runs) expect(r.breakDay[M5_LAST]).not.toBeUndefined();
  });

  it('さいごの岩盤（地球の裏側）は、2日以内に割れる（終わりの前で 長く待たせない。ピーク・エンド）', () => {
    for (const r of runs) expect(r.breakDay[M5_LAST]! - r.reachDay[M5_LAST]! + 1).toBeLessThanOrEqual(2);
  });

  it('貫通したあとも、空（ブラジル側）を掘りつづけられる（記録がのびる。M6 から その先は 月まで）', () => {
    const r = runBot({ press: NORMAL_PRESS, seed: 1, maxDays: (runs[0].breakDay[M5_LAST] ?? 0) + 8 });
    const after = r.days.slice((runs[0].breakDay[M5_LAST] ?? 0) + 1);
    expect(after.length).toBeGreaterThanOrEqual(5);
    expect(after.filter((d) => d.newBest).length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...after.map((d) => d.depth))).toBeGreaterThan(BAL.strata[M5_LAST].bottom);
  });
});

describe('M5：作戦', () => {
  it('札の予想だけで買っても1.2倍以内、道具だけは15%以上おそい、安い物からでも1.6倍以内、押さなくても2倍以内', () => {
    expect(totalOf({ press: NORMAL_PRESS, policy: 'forecast' })).toBeLessThanOrEqual(total * 1.2);
    expect(totalOf({ press: NORMAL_PRESS, policy: 'toolOnly' })).toBeGreaterThanOrEqual(total * 1.15);
    expect(totalOf({ press: NORMAL_PRESS, policy: 'cheapest' })).toBeLessThanOrEqual(total * 1.6);
    expect(totalOf({ press: 0 })).toBeLessThanOrEqual(total * 2);
  });

  it('進化しないと、1.3倍以上おそい（進化に意味がある）', () => {
    expect(totalOf({ press: NORMAL_PRESS, policy: 'noEvo' })).toBeGreaterThanOrEqual(total * 1.3);
  });
});

describe('M5：表示と回覧板', () => {
  it('深い深さは km で出す', () => {
    expect(meters(9999)).toBe('9,999m');
    expect(meters(12345)).toBe('12.34km');
    expect(meters(12742000)).toBe('12,742km');
  });

  it('貫通したあとも、流せる記事が10本以上あり、貫通の記事が出る', () => {
    const c = newsCtx({ broken: 10, best: 13500000, pochiLv: 60, found: [], garden: emptyGarden(), zukan: 50, zukanTotal: 90, evo: 14, day: 120 });
    const texts = NEWS.filter((n) => n.when(c)).map((n) => n.text);
    expect(texts.length).toBeGreaterThanOrEqual(10);
    expect(texts.some((t) => t.includes('貫通'))).toBe(true);
  });

  it('地層ごとの id は重ならない', () => {
    const ids = STRATA.flatMap((st) => st.items.map((it) => it.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('M5：M4.1 のセーブを引きつぐ', () => {
  it('お金・強化・進化はそのまま。10km より深い最高記録は 10km（町内会の会議）にそろえる', () => {
    const old = newState(9) as unknown as Record<string, unknown>;
    const got = 20;
    Object.assign(old, { v: 6, money: 9e20, toolLv: 400, evo: 6, kakera: 2, kakeraGot: got, best: 15000, broken: 6, phase: 'dig', depth: 14000, stratum: 6 });
    const s = migrate(JSON.parse(JSON.stringify(old)))!;
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.money).toBe(9e20);
    expect(s.toolLv).toBe(400);
    expect(s.evo).toBe(6);
    expect(s.kakera).toBe(2);
    expect(s.best).toBe(10000);
    expect(s.phase).toBe('rest');
    expect(kakeraDepth(s.kakeraGot - 1)).toBeLessThanOrEqual(10000);
    expect(s.kakeraGot).toBeLessThanOrEqual(got);
  });
});
