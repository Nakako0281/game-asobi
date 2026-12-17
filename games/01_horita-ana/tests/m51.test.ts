// M5.1 の回帰テスト：プレイテスト 2026-12-08 への対応（docs/playtest_log.md）
// Ⓐ 深い地層の設備、Ⓑ 割った直後の「何も起きない時間」（出土品の底）、Ⓒ セリフ・回覧板・立て札
import { describe, expect, it } from 'vitest';
import { BAL, FACILITY_IDS, emptyGarden, facilityDepth, stratumAt } from '../src/balance';
import { FACILITY_INFO } from '../src/data/garden';
import { SATO, TOSHIKO } from '../src/data/lines';
import { NEWS, newsCtx } from '../src/data/news';
import { SIGNS, SIGN_AT } from '../src/data/signs';
import { STRATA } from '../src/data/strata';
import { SAVE_VERSION, type State, drain, migrate, newState, press, step } from '../src/logic';
import { NORMAL_PRESS, type Policy, median, runBot } from '../tools/bot';
import { M5_LAST } from '../tools/tune_core';

const seeds = [1, 2, 3];
const DEEP = FACILITY_IDS.filter((id) => BAL.garden.facilities.find((f) => f.id === id)!.deep);

/** 縄文から先（M4・M5）の稼ぎのうち、庭の割合 */
function gardenShare(policy: Policy, seed: number) {
  const r = runBot({ press: NORMAL_PRESS, seed, policy, stopAtBoss: M5_LAST, maxDays: 400 });
  const ds = r.days.filter((d) => d.day > (r.breakDay[3] ?? 99));
  return { share: ds.reduce((a, d) => a + d.garden, 0) / ds.reduce((a, d) => a + d.garden + d.earned, 0), end: r.breakT[M5_LAST] ?? Infinity };
}

describe('M5.1 Ⓐ：深い地層にも 庭の設備', () => {
  // M6：空（遊覧気球）と宇宙（衛星放送）にも1つずつ
  it('恐竜の層から宇宙まで、地層ごとに1つ。地層に入って すぐ（地層の長さの15%まで）に見つかる', () => {
    expect(DEEP.length).toBe(8);
    const ks = DEEP.map((id) => stratumAt(facilityDepth(id)));
    expect(ks).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
    for (const id of DEEP) {
      const st = BAL.strata[stratumAt(facilityDepth(id))];
      expect((facilityDepth(id) - st.top) / (st.bottom - st.top), id).toBeLessThanOrEqual(0.15);
    }
    // オーナーの例「1000km 地点とかで何か掘り当てて」
    expect(DEEP.some((id) => facilityDepth(id) === 1000000)).toBe(true);
  });

  it('縄文から先の稼ぎのうち、庭は 5〜40%（M5 では 0.8% で、札があっても効かなかった）', () => {
    const sh = median(seeds, (seed) => gardenShare('smart', seed).share);
    expect(sh).toBeGreaterThanOrEqual(0.05);
    expect(sh).toBeLessThanOrEqual(0.4);
  });

  // お金が増えても深さは対数でしか伸びないので、庭に使っても穴に使っても 貫通までの時間は ほぼ同じ（Bot：0.98〜1.06倍）
  // どちらかが得になりすぎない＝好みで選べる。庭は「建てたものが世界を変える」楽しみ（名前・壁の設備・立て札・回覧板）のほうが大きい
  it('庭に投資しても しなくても、貫通までの時間は ±10%（どちらも損をしない）。いちばん安い物から買っても 1.3倍まで', () => {
    const smart = median(seeds, (seed) => gardenShare('smart', seed).end);
    const hole = median(seeds, (seed) => gardenShare('holeOnly', seed).end);
    const cheap = median(seeds, (seed) => gardenShare('cheapest', seed).end);
    expect(Math.abs(hole / smart - 1)).toBeLessThanOrEqual(0.1);
    expect(cheap / smart).toBeLessThanOrEqual(1.3);
  });

  it('どの設備にも 名前（4段）・掘り当てたときと建てたときのセリフ・ヒントがある', () => {
    for (const id of FACILITY_IDS) {
      const f = FACILITY_INFO[id];
      expect(f.names.length, id).toBe(4);
      expect(f.find && f.findLine && f.buildLine && f.hint, id).toBeTruthy();
      expect(TOSHIKO.chatterGarden[id], id).toBeTruthy();
    }
  });
});

describe('M5.1 Ⓑ：割った直後も 何かが起きる', () => {
  it('はじめて割った次の日、いちばん下の地層でも 出土品は1分に10個以上（M5 は3個）', () => {
    const r = runBot({ press: NORMAL_PRESS, seed: 1, stopAtBoss: M5_LAST, maxDays: 400 });
    const rates: number[] = [];
    for (const k of [3, 4, 5, 6, 7, 8]) {
      const s = runBot({ press: NORMAL_PRESS, seed: 1, maxDays: r.breakDay[k] }).final as State;
      drain(s);
      let t = 0;
      let n = 0;
      while (s.phase !== 'rest') {
        const want = (s.dayT % 10) / 10 < NORMAL_PRESS;
        if (want !== s.pressing) press(s, want);
        step(s, 0.05);
        const front = s.stratum >= s.broken;
        if (front) t += 0.05;
        for (const e of drain(s)) if (e.t === 'item' && front) n++;
      }
      if (t > 20) rates.push((n / t) * 60);
    }
    expect(rates.length).toBeGreaterThanOrEqual(4);
    expect(Math.min(...rates)).toBeGreaterThanOrEqual(10);
  });

  it('第1章（最初の約30分）は 出土品の底を使わない', () => {
    expect(BAL.items.floor.from).toBe(3);
  });
});

describe('M5.1 Ⓒ：セリフ・回覧板・立て札', () => {
  it('どの地層にも、トシ子さんのつぶやき3つ以上・佐藤さん1つ以上・立て札4枚', () => {
    for (let k = 0; k < STRATA.length; k++) {
      expect(TOSHIKO.chatterBy[k]?.length ?? 0, `toshiko ${k}`).toBeGreaterThanOrEqual(3);
      expect(SATO.by[k]?.length ?? 0, `sato ${k}`).toBeGreaterThanOrEqual(1);
      expect(SIGNS[k]?.length ?? 0, `signs ${k}`).toBe(SIGN_AT.length);
      for (const s of SIGNS[k]) for (const ln of s.split('\n')) expect(ln.length, s).toBeLessThanOrEqual(9);
    }
    for (const l of [...Object.values(SATO.by).flat(), ...SATO.first]) expect(l).toContain('{item}');
  });

  it('岩盤を割るたびに、回覧板の記事が2本以上 増える（割った岩盤の「その後」）', () => {
    const base = { day: 40, best: 0, pochiLv: 0, found: [], garden: emptyGarden(), zukan: 0, zukanTotal: 90, evo: 0 };
    const count = (broken: number) => NEWS.filter((n) => n.when(newsCtx({ ...base, broken }))).length;
    for (let b = 1; b <= 12; b++) expect(count(b) - count(b - 1), `broken ${b}`).toBeGreaterThanOrEqual(2);
  });

  it('深い設備は、建てて大きくするほど 記事が進む（Lv1・10・20）', () => {
    for (const id of DEEP) {
      const base = { day: 40, broken: 10, best: 12742000, pochiLv: 0, found: [id], zukan: 0, zukanTotal: 90, evo: 0 };
      const at = (lv: number) => NEWS.filter((n) => n.when(newsCtx({ ...base, garden: { ...emptyGarden(), [id]: lv } }))).length;
      expect(at(1), id).toBeGreaterThan(at(0) - 1);
      expect(at(10), id).toBeGreaterThan(at(1));
      expect(at(20), id).toBeGreaterThan(at(10));
    }
  });

  it('回覧板の記事は 重ならない', () => {
    const texts = NEWS.map((n) => n.text);
    expect(new Set(texts).size).toBe(texts.length);
  });
});

describe('M5.1：M5 のセーブを引きつぐ', () => {
  it('深い設備は Lv0 で足す。お金・強化・庭はそのまま', () => {
    const old = newState(3) as unknown as Record<string, unknown>;
    const garden = { well: 25, onsen: 25, oil: 20, museum: 25 };
    Object.assign(old, { v: 7, money: 1e30, toolLv: 400, garden, best: 5e6, broken: 8 });
    delete old.itemT;
    delete old.itemDug;
    const s = migrate(JSON.parse(JSON.stringify(old)))!;
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.money).toBe(1e30);
    expect(s.garden).toEqual({ ...emptyGarden(), ...garden });
    expect(Number.isFinite(s.itemT) && Number.isFinite(s.itemDug)).toBe(true);
  });
});
