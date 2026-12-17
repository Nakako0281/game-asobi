// M6 の回帰テスト：月まで（プレイテスト 2026-12-17「終わりがわかりづらくて 空を掘りつづけちゃう」「月をゴールに」）
// 11枚目（空：かみなり様）と12枚目（宇宙：月の地面）の岩盤、月に着いたら おしまい、M5.1 のセーブの引きつぎ
// M6.1：月のあと「このまま 続ける」「はじめから（2周目）」
import { describe, expect, it } from 'vitest';
import { BAL, BOSS_COUNT, LAST_BOSS, MOON_IDS, emptyGarden, kakeraDepth, kakeraStratum, moonCost } from '../src/balance';
import { ENDING } from '../src/data/day';
import { KAKERA_NAMES } from '../src/data/lines';
import { NEWS, newsCtx } from '../src/data/news';
import { POCHI_NAMES, STRATA, TOOL_NAMES } from '../src/data/strata';
import { SAVE_VERSION, type State, buildMoon, canBuildMoon, drain, isDone, isMoonTown, isResting, keepGoing, migrate, moonCostOf, moonIncomeOf, newRound, newState, predictDay, press, startDay, step, zukanCount } from '../src/logic';
import { MOON_INFO } from '../src/data/moon';
import { NORMAL_PRESS, median, runBot } from '../tools/bot';
import { num, yen } from '../src/format';
import { M5_LAST, M6_LAST, TARGET4, TARGET5, stats6 } from '../tools/tune_core';

const seeds = [1, 2, 3];
const runs = seeds.map((seed) => runBot({ press: NORMAL_PRESS, seed, stopAtBoss: M6_LAST, maxDays: 500 }));
const st = runs.map(stats6);
const med = (f: (x: (typeof st)[0]) => number) => median(st, f);
const total = med((x) => x.total);
const totalOf = (o: Parameters<typeof runBot>[0]) => median(seeds, (seed) => runBot({ ...o, seed, stopAtBoss: M6_LAST, maxDays: 800 }).breakT[M6_LAST] ?? Infinity);

describe('M6：月まで', () => {
  it('さいごの岩盤は 月の地面。空にも 岩盤（かみなり様）があり、底なしの地層は もうない', () => {
    expect(LAST_BOSS).toBe(M6_LAST);
    expect(BOSS_COUNT).toBe(STRATA.length);
    expect(STRATA[LAST_BOSS].name).toBe('宇宙');
    expect(STRATA[LAST_BOSS].boss?.name).toBe('月の地面');
    expect(STRATA[M5_LAST + 1].boss?.name).toContain('かみなり様');
    for (const s of BAL.strata) expect(Number.isFinite(s.bottom)).toBe(true);
    // 距離は本物に合わせる（地球の直径 12,742km ＋ 大気 100km、月まで 約37.6万km）
    expect(BAL.strata[M5_LAST + 1].bottom - BAL.strata[M5_LAST + 1].top).toBe(100000);
    expect(BAL.strata[LAST_BOSS].bottom).toBe(12742000 + 376292000);
  });

  // 空は 100km の短い地層なので、目標（10〜20分）を わずかに切ることがある（Bot：9.8分）
  it('新しい岩盤1枚ぶんは 9〜20分（空は短い地層）、月まで ぜんぶで 2〜3時間', () => {
    expect(med((x) => x.seg11)).toBeGreaterThanOrEqual(540);
    expect(med((x) => x.seg11)).toBeLessThanOrEqual(1200);
    expect(med((x) => x.seg12)).toBeGreaterThanOrEqual(600);
    expect(med((x) => x.seg12)).toBeLessThanOrEqual(1200);
    expect(total).toBeGreaterThanOrEqual(2 * 3600);
    expect(total).toBeLessThanOrEqual(3 * 3600);
  });

  it('1日の長さは まん中で140秒まで、いちばん長い日でも220秒まで', () => {
    expect(med((x) => x.runMed)).toBeLessThanOrEqual(TARGET5.runMed);
    expect(med((x) => x.runMax)).toBeLessThanOrEqual(TARGET4.runMax);
  });

  it('最高記録を更新できる日は65%以上、9割以上の日で何か買える、出土品は1分に15〜45個', () => {
    expect(med((x) => x.record)).toBeGreaterThanOrEqual(0.65);
    expect(med((x) => x.buyDays)).toBeGreaterThanOrEqual(0.9);
    expect(med((x) => x.ipm)).toBeGreaterThanOrEqual(15);
    expect(med((x) => x.ipm)).toBeLessThanOrEqual(45);
  });

  it('岩盤は6秒以上 向き合い、どれも3日以内に割れる。月は2日以内（終わりの前で長く待たせない：ピーク・エンド）', () => {
    expect(med((x) => x.bossMin)).toBeGreaterThanOrEqual(6);
    expect(med((x) => x.tryMax)).toBeLessThanOrEqual(3);
    for (const x of st) expect(x.tryMoon).toBeLessThanOrEqual(2);
  });

  it('進化は 5日に1回より多い、かけらがそろってから待つのは1晩まで', () => {
    expect(med((x) => x.evoGap)).toBeLessThanOrEqual(5);
    expect(med((x) => x.evoWait)).toBeLessThanOrEqual(1);
  });
});

describe('M6：月に着いたら おしまい', () => {
  const r = runs[0];
  const s = r.final as State;

  it('月の地面を割ると、その日は そこで おしまい。次の日は来ない（掘るのは おしまい）', () => {
    expect(isDone(s)).toBe(true);
    expect(s.phase).toBe('rest');
    expect(s.best).toBe(BAL.strata[LAST_BOSS].bottom);
    const day = s.day;
    expect(startDay(s)).toBe(false);
    expect(s.day).toBe(day);
    step(s, 1);
    expect(s.phase).toBe('rest');
  });

  it('月に着いた日に「moon」の できごとが 1回だけ出る', () => {
    const seed = 1;
    const days = r.breakDay[LAST_BOSS]!;
    const before = runBot({ press: NORMAL_PRESS, seed, maxDays: days - 1 }).final as State;
    drain(before);
    startDay(before);
    let moons = 0;
    for (let i = 0; i < 20000 && before.phase !== 'rest'; i++) {
      step(before, 0.05);
      for (const e of drain(before)) if (e.t === 'moon') moons++;
    }
    expect(moons).toBe(1);
    expect(isDone(before)).toBe(true);
  });

  it('月の岩盤の中には 光るかけらがない（割ったら おしまいなので）。その先は Infinity', () => {
    const ks: number[] = [];
    for (let i = 0; i < 200 && Number.isFinite(kakeraDepth(i)); i++) ks.push(kakeraDepth(i));
    const last = ks.length - 1;
    expect(kakeraStratum(last)).toBe(LAST_BOSS);
    expect(ks[last]).toBeLessThan(BAL.strata[LAST_BOSS].bottom);
    expect(kakeraDepth(ks.length)).toBe(Infinity);
  });

  it('あしたの予想は、月を割れるほど強くても こわれない', () => {
    const t = newState(5);
    Object.assign(t, { toolLv: 2000, pochiLv: 400, evo: 40, bottleLv: 28, phase: 'rest' });
    const f = predictDay(t);
    expect(f.depth).toBe(BAL.strata[LAST_BOSS].bottom);
    expect(f.bossK).toBeNull();
  });

  it('エンディングは 6場面（さいごは おしまい）。ポチの友だち（月の犬）と 糸電話がある', () => {
    expect(ENDING.scenes.length).toBe(6);
    expect(ENDING.scenes[ENDING.scenes.length - 1].caption).toBe('おしまい');
    expect(ENDING.scenes.some((x) => x.caption.includes('月の犬'))).toBe(true);
    expect(ENDING.scenes.some((x) => x.caption.includes('糸電話'))).toBe(true);
    expect(ENDING.after.length).toBeGreaterThanOrEqual(5);
  });

  it('月に着いたあとも、回覧板に流せる記事が10本以上あり、月の記事が出る', () => {
    const c = newsCtx({ broken: 12, best: BAL.strata[LAST_BOSS].bottom, pochiLv: 80, found: [], garden: emptyGarden(), zukan: 90, zukanTotal: 107, evo: 17, day: 70 });
    const texts = NEWS.filter((n) => n.when(c)).map((n) => n.text);
    expect(texts.length).toBeGreaterThanOrEqual(10);
    expect(texts.filter((t) => t.includes('月')).length).toBeGreaterThanOrEqual(5);
  });
});

describe('M6：作戦', () => {
  it('札の予想だけで買っても1.2倍以内、道具だけは15%以上おそい、安い物からでも1.6倍以内、押さなくても2倍以内', () => {
    expect(totalOf({ press: NORMAL_PRESS, policy: 'forecast' })).toBeLessThanOrEqual(total * 1.2);
    expect(totalOf({ press: NORMAL_PRESS, policy: 'toolOnly' })).toBeGreaterThanOrEqual(total * 1.15);
    expect(totalOf({ press: NORMAL_PRESS, policy: 'cheapest' })).toBeLessThanOrEqual(total * 1.6);
    expect(totalOf({ press: 0 })).toBeLessThanOrEqual(total * 2);
  });
});

describe('M6：名前と見た目', () => {
  it('道具・ポチの名前は 段の数だけある。空と宇宙の 光るかけらにも 名前がある', () => {
    expect(TOOL_NAMES.length).toBe(BAL.tool.nameAt.length);
    expect(POCHI_NAMES.length).toBe(BAL.pochi.nameAt.length);
    expect(KAKERA_NAMES[10]).toBeTruthy();
    expect(KAKERA_NAMES[11]).toBeTruthy();
  });
});

describe('M6：M5.1 のセーブを引きつぐ', () => {
  it('空の 100km より上の最高記録は 100km（かみなり様）にそろえる。お金・強化・進化・庭は そのまま', () => {
    const old = newState(4) as unknown as Record<string, unknown>;
    const got = 70;
    const garden = { ...emptyGarden(), brazil: 12 } as Record<string, number>;
    delete garden.balloon;
    delete garden.eisei;
    Object.assign(old, { v: 8, money: 1e60, toolLv: 600, evo: 19, kakera: 1, kakeraGot: got, best: 40000000, broken: 10, phase: 'dig', depth: 30000000, stratum: 10, garden });
    const s = migrate(JSON.parse(JSON.stringify(old)))!;
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.money).toBe(1e60);
    expect(s.toolLv).toBe(600);
    expect(s.evo).toBe(19);
    expect(s.kakera).toBe(1);
    expect(s.best).toBe(BAL.strata[M5_LAST + 1].bottom);
    expect(s.phase).toBe('rest');
    expect(s.garden.brazil).toBe(12);
    expect(s.garden.balloon).toBe(0);
    expect(s.garden.eisei).toBe(0);
    expect(kakeraDepth(s.kakeraGot - 1)).toBeLessThanOrEqual(s.best);
    expect(isDone(s)).toBe(false);
    expect(startDay(s)).toBe(true);
  });

  it('まだ空に出ていない人は、なにも変わらない', () => {
    const old = newState(6) as unknown as Record<string, unknown>;
    Object.assign(old, { v: 8, money: 5e20, best: 2000000, broken: 8, kakeraGot: 30 });
    const s = migrate(JSON.parse(JSON.stringify(old)))!;
    expect(s.best).toBe(2000000);
    expect(s.kakeraGot).toBe(30);
  });
});

describe('M6.1：月のあと、続ける か はじめから', () => {
  const arrived = () => JSON.parse(JSON.stringify(runs[1].final)) as State;

  /** 1日 押しっぱなしで掘って、出たできごとを返す */
  const playDay = (s: State) => {
    drain(s);
    expect(startDay(s)).toBe(true);
    press(s, true);
    const ev: string[] = [];
    for (let i = 0; i < 40000 && s.phase !== 'rest'; i++) {
      step(s, 0.05);
      for (const e of drain(s)) ev.push(e.t);
    }
    return ev;
  };

  it('月に着いたら、選ぶまでは掘れない。図鑑が そろっていなくても「続ける」を選べる', () => {
    const s = arrived();
    expect(isResting(s)).toBe(true);
    expect(s.moons).toBe(1);
    expect(s.goal?.day).toBe(s.day);
    // 図鑑を1つ 消しても（そろっていなくても）続けられる
    delete s.zukan[Object.keys(s.zukan)[0]];
    expect(zukanCount(s.zukan).found).toBeLessThan(zukanCount(s.zukan).total);
    expect(keepGoing(s)).toBe(true);
    expect(keepGoing(s)).toBe(false);
    expect(isResting(s)).toBe(false);
  });

  it('続けると いつもの1日：また月に着いたら もう一度割って その日は おしまい。エンディング（moon）は もう出ない', () => {
    const s = arrived();
    const goal = { ...s.goal! };
    keepGoing(s);
    let again = 0;
    let items = 0;
    for (let d = 0; d < 4; d++) {
      const ev = playDay(s);
      expect(ev).not.toContain('moon');
      if (ev.includes('moonAgain')) {
        again++;
        expect(s.last!.broke).toContain(LAST_BOSS);
        // 割った時間が「はじめて → 今日」で出る
        expect(s.last!.laps.some((l) => l.k === LAST_BOSS)).toBe(true);
      }
      items += s.last!.items;
      expect(s.depth).toBeLessThanOrEqual(BAL.strata[LAST_BOSS].bottom);
      expect(s.best).toBe(BAL.strata[LAST_BOSS].bottom);
    }
    expect(again).toBeGreaterThanOrEqual(1);
    expect(items).toBeGreaterThan(0);
    expect(s.moons).toBe(1);
    expect(s.goal).toEqual(goal);
    expect(isDone(s)).toBe(true);
  });

  it('はじめから（2周目）：図鑑と 月に着いた回数は のこり、あとは1日目から。月に着くと また エンディング', () => {
    const s = arrived();
    const z = zukanCount(s.zukan).found;
    const n = newRound(s);
    expect(n.day).toBe(1);
    expect(n.best).toBe(0);
    expect(n.broken).toBe(0);
    expect(n.toolLv).toBe(1);
    expect(n.evo).toBe(0);
    expect(n.going).toBe(false);
    expect(n.goal).toBeNull();
    expect(n.moons).toBe(1);
    expect(zukanCount(n.zukan).found).toBe(z);
    expect(isDone(n)).toBe(false);
    expect(n.phase).toBe('dig');
  });

  it('M6（v9）のセーブ：月に着いていれば 1回と数え、おしまいの画面から（まだ 選んでいない）', () => {
    const old = JSON.parse(JSON.stringify(runs[2].final)) as Record<string, unknown>;
    delete old.going;
    delete old.moons;
    delete old.goal;
    old.v = 9;
    const s = migrate(old)!;
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.moons).toBe(1);
    expect(s.going).toBe(false);
    expect(s.goal?.day).toBe(s.day);
    expect(isResting(s)).toBe(true);
    const young = newState(3) as unknown as Record<string, unknown>;
    delete young.going;
    delete young.moons;
    delete young.goal;
    young.v = 9;
    const y = migrate(young)!;
    expect(y.moons).toBe(0);
    expect(y.goal).toBeNull();
  });
});

describe('M6.1：2周目の速さ', () => {
  it('図鑑を のこして はじめからにすると速くなるが、半分より速くはならない（2周目も 遊べる長さ）', () => {
    const t1 = median(runs, (r) => r.breakT[LAST_BOSS] ?? Infinity);
    const t2 = median(seeds, (seed) => runBot({ press: NORMAL_PRESS, seed: seed + 10, stopAtBoss: LAST_BOSS, maxDays: 500, zukan: runs[seed - 1].final.zukan }).breakT[LAST_BOSS] ?? Infinity);
    expect(t2 / t1).toBeLessThan(0.95);
    expect(t2 / t1).toBeGreaterThan(0.5);
  });
});

describe('M6.1：大きい数の表示', () => {
  it('お金は どれだけ大きくなっても「e+」で出ない。澗の先は 正・載…無量大数、その先は 重ねる', () => {
    for (let e = 0; e <= 300; e++) {
      const t = yen(1.234 * 10 ** e);
      expect(t).not.toMatch(/e[+-]|Infinity|NaN/);
    }
    expect(yen(1.56e40)).toBe('1.56正円');
    expect(yen(1.66e41)).toBe('16.6正円');
    expect(yen(3.6e33)).toBe('36.0溝円');
    expect(num(1.2e72)).toBe('1.20万無量大数');
    expect(num(Infinity)).toBe('∞');
  });
});

describe('M6.1：月の設備', () => {
  const arrived = (i = 0) => JSON.parse(JSON.stringify(runs[i].final)) as State;

  /** 月の設備を 安い順に 建てながら 続ける。そろうまでの日数と、町ができた合図の回数 */
  const buildUp = (s: State, maxDays = 80) => {
    keepGoing(s);
    let town = 0;
    for (let d = 1; d <= maxDays; d++) {
      drain(s);
      startDay(s);
      press(s, true);
      for (let i = 0; i < 40000 && s.phase !== 'rest'; i++) step(s, 0.05);
      for (;;) {
        const id = MOON_IDS.filter((m) => s.moonLv[m] < BAL.moon.maxLv).sort((a, b) => moonCostOf(s, a) - moonCostOf(s, b))[0];
        if (!id || !buildMoon(s, id)) break;
      }
      town += drain(s).filter((e) => e.t === 'moonTown').length;
      if (isMoonTown(s)) return { days: d, town };
    }
    return { days: Infinity, town };
  };

  it('6つ × 4段。値段は 2溝円から、いちばん高くても 1載円くらい（お金の上限には とどかない）。名前は段の数だけある', () => {
    expect(MOON_IDS.length).toBe(6);
    const all = MOON_IDS.flatMap((id) => [0, 1, 2, 3].map((l) => moonCost(id, l)));
    expect(Math.min(...all)).toBe(2e34);
    expect(Math.max(...all)).toBeLessThan(2e44);
    expect(moonCost('inugoya', BAL.moon.maxLv)).toBe(Infinity);
    for (const id of MOON_IDS) expect(MOON_INFO[id].names.length).toBe(BAL.moon.maxLv);
  });

  it('月に着く前、おしまいの画面（まだ選んでいない）では 建てられない。続けると 建てられ、毎晩 お金が入る', () => {
    const s = arrived();
    s.money = 1e40;
    expect(canBuildMoon(s, 'inugoya')).toBe(false);
    keepGoing(s);
    expect(buildMoon(s, 'inugoya')).toBe(true);
    expect(moonIncomeOf(s)).toBeGreaterThan(0);
    const before = s.money;
    drain(s);
    startDay(s);
    for (let i = 0; i < 40000 && s.phase !== 'rest'; i++) step(s, 0.05);
    expect(s.last!.moon).toBe(moonIncomeOf(s));
    expect(s.money).toBeGreaterThan(before);
    const young = newState(2);
    young.money = 1e40;
    expect(canBuildMoon(young, 'inugoya')).toBe(false);
  });

  it('安い順に建てると、ふつうに月に着いた人は 35日以内、手もちが 1.56正円の人は 15日以内に そろう。町ができた合図は1回', () => {
    const a = buildUp(arrived(0));
    expect(a.days).toBeLessThanOrEqual(35);
    expect(a.town).toBe(1);
    const rich = arrived(1);
    rich.money = 1.56e40;
    const b = buildUp(rich);
    expect(b.days).toBeLessThanOrEqual(15);
    expect(Number.isFinite(rich.money)).toBe(true);
  });

  it('M6.1（v10）のセーブは 月の設備 0 から。はじめから（2周目）でも 月の設備は のこる', () => {
    const old = JSON.parse(JSON.stringify(runs[2].final)) as Record<string, unknown>;
    delete old.moonLv;
    old.v = 10;
    old.going = true;
    const s = migrate(old)!;
    expect(s.v).toBe(SAVE_VERSION);
    for (const id of MOON_IDS) expect(s.moonLv[id]).toBe(0);
    s.money = 1e40;
    buildMoon(s, 'mochi');
    expect(newRound(s).moonLv.mochi).toBe(1);
  });
});
