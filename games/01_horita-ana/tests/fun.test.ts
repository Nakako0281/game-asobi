// 面白さの回帰テスト：docs/01_research.md §3（M3）のタイミング目標を、自動プレイBotで確かめる。
// バランスを変えてここが落ちたら、体験のテンポが崩れているということ。
// 範囲は tools/tune_core.ts の loss() の「範囲」と同じ。
import { describe, expect, it } from 'vitest';
import { NORMAL_PRESS, PLAYER_PRESS, median, runBot } from '../tools/bot';
import { stats } from '../tools/tune_core';

// ふつうのプレイヤー：画面を押している時間が半分くらい、縁側では考えて買う
// 出土品の中身や光る何かは運で決まるので、乱数を変えた3人の「まん中の値」で判定する（1人だけだと運でぶれる）
const seeds = [1, 2, 3];
const normals = seeds.map((seed) => runBot({ press: NORMAL_PRESS, seed, stopAtClear: true, maxDays: 60 }));
const st = normals.map(stats);
const med = (f: (x: (typeof st)[0]) => number) => median(st, f);
const clearOf = (o: Parameters<typeof runBot>[0]) => median(seeds, (seed) => runBot({ ...o, seed, stopAtClear: true, maxDays: 90 }).clearT ?? Infinity);
const clear = med((x) => x.clear);

describe('1日 = 1回の挑戦のテンポ（ふつうのプレイヤー）', () => {
  it('1日目は15〜30秒で体力がつきる（最初の「失敗」は早く、軽く：Juul 2009）', () => {
    const v = med((x) => x.day1);
    expect(v).toBeGreaterThanOrEqual(15);
    expect(v).toBeLessThanOrEqual(30);
  });

  it('1日目の縁側で2つ以上買える（軍手はタダ：進捗付与効果）', () => {
    expect(med((x) => x.buys1)).toBeGreaterThanOrEqual(2);
  });

  it('1日の長さは まん中で30〜90秒、いちばん長い日でも150秒まで', () => {
    expect(med((x) => x.runMed)).toBeGreaterThanOrEqual(30);
    expect(med((x) => x.runMed)).toBeLessThanOrEqual(90);
    expect(med((x) => x.runMax)).toBeLessThanOrEqual(150);
  });

  it('9割以上の日で、縁側で何か買える（毎日ちょっと良いことがある）', () => {
    expect(med((x) => x.buyDays)).toBeGreaterThanOrEqual(0.9);
  });

  it('最高記録を更新できる日は65〜95%（85%ルールの類推：たいてい勝てるが、毎回ではない）', () => {
    const v = med((x) => x.record);
    expect(v).toBeGreaterThanOrEqual(0.65);
    expect(v).toBeLessThanOrEqual(0.95);
  });

  it('ポチは2〜6日目に買えるようになる（2本目の軸）', () => {
    const v = med((x) => x.pochiDay);
    expect(v).toBeGreaterThanOrEqual(2);
    expect(v).toBeLessThanOrEqual(6);
  });

  it('はじめて岩盤に着くのは 2.5〜5.5分（縁側の時間もふくむ）', () => {
    const v = med((x) => x.reach1);
    expect(v).toBeGreaterThanOrEqual(150);
    expect(v).toBeLessThanOrEqual(330);
  });

  it('3つ目の岩盤を割る（クリア）のは 15〜30分', () => {
    expect(clear).toBeGreaterThanOrEqual(900);
    expect(clear).toBeLessThanOrEqual(1800);
  });
});

describe('壁と、もう1回', () => {
  it('岩盤は着いた日に割れないことがある（3枚のうち、着いた日に割れるのは2枚まで）', () => {
    expect(med((x) => x.firstTry)).toBeLessThanOrEqual(2);
  });

  it('でも、どの岩盤も着いてから3日以内に割れる（詰まらない）', () => {
    expect(med((x) => x.tryMax)).toBeLessThanOrEqual(3);
  });
});

describe('強くなった実感', () => {
  it('クリアの日には、庭の土（地層1）を10秒以内に掘りぬける', () => {
    expect(med((x) => x.pass1)).toBeLessThanOrEqual(10);
  });

  it('掘っているあいだ、出土品が1分に15個以上（ザクザク）', () => {
    expect(med((x) => x.ipm)).toBeGreaterThanOrEqual(15);
  });
});

describe('作戦（縁側で何を買うか）に意味がある', () => {
  it('考えて買うと、道具だけ買うより15%以上早くクリアできる', () => {
    expect(clearOf({ press: NORMAL_PRESS, policy: 'toolOnly' })).toBeGreaterThanOrEqual(clear * 1.15);
  });

  it('庭の設備も買うと、穴だけ強くするより10%以上早くクリアできる（先行投資に意味がある）', () => {
    expect(clearOf({ press: NORMAL_PRESS, policy: 'holeOnly' })).toBeGreaterThanOrEqual(clear * 1.1);
  });

  it('いちばん安い物から買っても、1.6倍以内の時間でクリアできる（罠はない）', () => {
    expect(clearOf({ press: NORMAL_PRESS, policy: 'cheapest' })).toBeLessThanOrEqual(clear * 1.6);
  });
});

describe('庭が育つ（レベルアップの実感：Norton et al. 2012 の IKEA効果）', () => {
  it('最初の大物（水脈）は 1〜4分で掘り当てる', () => {
    const v = med((x) => x.found1);
    expect(v).toBeGreaterThanOrEqual(60);
    expect(v).toBeLessThanOrEqual(240);
  });

  it('クリアまでのお金のうち、庭から入るのは15〜60%（もう1本の柱だが、主役は穴）', () => {
    const v = med((x) => x.gardenShare);
    expect(v).toBeGreaterThanOrEqual(0.15);
    expect(v).toBeLessThanOrEqual(0.6);
  });

  it('クリアまでに設備を3つ建てている（庭がにぎやかになる）', () => {
    expect(med((x) => x.built)).toBeGreaterThanOrEqual(3);
  });
});

describe('いろんなプレイヤー', () => {
  it('まったく押さない人も、2倍以内の時間でクリアできる（指が疲れない）', () => {
    expect(clearOf({ press: 0 })).toBeLessThanOrEqual(clear * 2);
  });

  it('押す割合がどうでも、60日以内にクリアできる', () => {
    for (const p of PLAYER_PRESS) expect(runBot({ press: p, seed: 1, stopAtClear: true, maxDays: 60 }).clearDay).not.toBeNull();
  });
});
