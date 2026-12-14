// 面白さの回帰テスト：自動プレイBotで確かめる。目標と根拠は docs/concept.md「タイミング目標」
//   芯（M0）：時間内に開けられるかが腕前と雪で分かれるか、探す：掘る が 7：3 か、手がかりが効くか
//     → 道具・社員・栄転なし（core）で測る。栄転があると上手な人ほど大きい店へ行き、間に合う割合の差が縮むため
//   20年（M1・M2）：道具と社員で強くなっても、栄転で「時間内にできるか」が どの時期にも残るか
import { describe, expect, it, vi } from 'vitest';
import { BAL, MIN_PER_SEC, TOOLS, fieldOf, payOf, paperOf, salesShare, stampsOf } from '../src/balance';
import { KINDS } from '../src/data/world';
import {
  type MorningResult,
  type State,
  buy,
  centerOf,
  drain,
  equipStaff,
  hire,
  monthOf,
  newState,
  newStaff,
  nextWeek,
  planDates,
  startMorning,
  step,
} from '../src/logic';

/** 20年の朝の数（1冬 6朝 × 20） */
const CAREER = BAL.career.weeks * (BAL.career.endAge - BAL.career.startAge);
import { type SkillId, median, runBot } from '../tools/bot';

// 20年ぶんを何度も遊ぶので、1つのテストに時間がかかる（最初に呼んだテストが Bot を回す）
vi.setConfig({ testTimeout: 180_000 });

const SEEDS = 5; // 3回では 聞き込みの差（7ポイントほど）が ゆらぎで3を切ることがあった（M0.2）
type Play = { results: MorningResult[]; kubi: number[]; finals: State[] };
const cache = new Map<string, Play>();
function run(sk: SkillId, core: boolean): Play {
  const key = sk + (core ? ':core' : ':career');
  if (!cache.has(key)) {
    const p: Play = { results: [], kubi: [], finals: [] };
    for (let i = 1; i <= SEEDS; i++) {
      const rep = runBot({ skill: sk, seed: i, core });
      p.results.push(...rep.results);
      p.kubi.push(rep.final.kubi);
      p.finals.push(rep.final);
    }
    cache.set(key, p);
  }
  return cache.get(key)!;
}
/** 芯だけ（道具・社員・栄転なし） */
const play = (sk: SkillId) => run(sk, true);
/** 20年（道具・社員・栄転あり） */
const career = (sk: SkillId) => run(sk, false);
const onTime = (rs: MorningResult[]) => rs.filter((r) => r.late === 0).length / rs.length;
const onTimeSnow = (rs: MorningResult[], snow: string) => onTime(rs.filter((r) => r.snow === snow));

describe('雪原と手がかり', () => {
  it('証言の扇形の中に、かならず店がある（証言はうそをつかない）', () => {
    const s = newState(7);
    for (let n = 0; n < 200; n++) {
      startMorning(s);
      const m = s.m!;
      const sc = centerOf(m.objs[m.store]);
      for (const o of m.objs) {
        const cl = KINDS[o.kind].clue;
        if (cl.t !== 'dir') continue;
        const c = centerOf(o);
        const a = (Math.atan2(sc.y - c.y, sc.x - c.x) * 180) / Math.PI;
        expect(Math.abs(((a - o.ang + 540) % 360) - 180)).toBeLessThan(0.01);
      }
      // 軽トラは店のとなり（駐車場）
      const t = m.objs.find((o) => o.kind === 'truck');
      if (t) {
        const st = m.objs[m.store];
        expect(t.x >= st.x - 1 && t.x <= st.x + 2 && t.y >= st.y - 1 && t.y <= st.y + 2).toBe(true);
      }
      // 自分ののぼりと看板は店のとなり
      m.cells.forEach((cell, i) => {
        if (cell.poke !== 'flag' && cell.poke !== 'pole') return;
        const st = m.objs[m.store];
        const x = i % m.gw;
        const y = Math.floor(i / m.gw);
        expect(x >= st.x - 1 && x <= st.x + 2 && y >= st.y - 1 && y <= st.y + 2).toBe(true);
      });
      s.phase = 'result';
      s.last = { fired: false } as MorningResult;
      nextWeek(s);
      drain(s);
    }
  });

  it('最初の数朝は、かならず雪が少ない（奥さん）', () => {
    const rs = play('normal').results;
    for (let i = 0; i < SEEDS; i++) {
      const career = rs.slice(i * CAREER, i * CAREER + BAL.easyFirst);
      for (const r of career) expect(r.snow).toBe('light');
    }
  });
});

describe('はじめは簡単（M0.1：奥さん「初回から枠が多すぎて難しい」）', () => {
  it('雪原は小さく始めて（5×6 → 6×7）、そのあとは店の格で決まる（小さな店 6×8、ふつうの店 7×10…）', () => {
    expect(fieldOf(0)).toEqual({ w: 5, h: 6 });
    expect(fieldOf(5)).toEqual({ w: 6, h: 7 });
    expect(fieldOf(15, 0)).toEqual({ w: 6, h: 8 });
    expect(fieldOf(30, 1)).toEqual({ w: 7, h: 10 });
    expect(fieldOf(5, 3)).toEqual({ w: 6, h: 7 }); // 最初の冬は、格が上でも小さく
  });
  it('最初の冬は、雑な人でも 9割以上 間に合う。ふつうの人は 95%以上', () => {
    const first = (k: SkillId) => career(k).results.filter((_, i) => i % CAREER < BAL.career.weeks);
    expect(onTime(first('normal'))).toBeGreaterThanOrEqual(0.95);
    expect(onTime(first('rough'))).toBeGreaterThanOrEqual(0.9);
  });
});

describe('1朝（時間内にできるかが肝）', () => {
  it('ふつうの人は 7〜9割 時間内。とても上手な人は 9割近く、雑な人は 4分の3 まで', () => {
    const n = onTime(play('normal').results);
    expect(n).toBeGreaterThanOrEqual(0.7);
    expect(n).toBeLessThanOrEqual(0.9);
    expect(onTime(play('expert').results)).toBeGreaterThanOrEqual(0.88);
    expect(onTime(play('rough').results)).toBeLessThanOrEqual(0.75);
  });

  it('上手なほど時間内に開けられる（とても上手 > 上手 > ふつう > 雑）', () => {
    const r = (['expert', 'sharp', 'normal', 'rough'] as SkillId[]).map((k) => onTime(play(k).results));
    for (let i = 1; i < r.length; i++) expect(r[i - 1]).toBeGreaterThan(r[i]);
  });

  it('雪が多い朝ほどむずかしい。少ない朝は ふつうの人なら ほぼ間に合う', () => {
    const rs = play('normal').results;
    expect(onTimeSnow(rs, 'light')).toBeGreaterThanOrEqual(0.95);
    expect(onTimeSnow(rs, 'light')).toBeGreaterThan(onTimeSnow(rs, 'normal'));
    expect(onTimeSnow(rs, 'normal')).toBeGreaterThan(onTimeSnow(rs, 'heavy'));
    expect(onTimeSnow(rs, 'heavy')).toBeGreaterThanOrEqual(0.4);
  });

  it('探す：掘る が だいたい 7：3（ふつうの人の掘っている時間が 2〜4割）', () => {
    const rs = play('normal').results;
    const share = rs.reduce((a, r) => a + r.digT, 0) / rs.reduce((a, r) => a + r.digT + r.searchT, 0);
    expect(share).toBeGreaterThanOrEqual(0.2);
    expect(share).toBeLessThanOrEqual(0.4);
  });

  it('1朝は短い：ふつうの人が開店するまで、まん中で 15〜35秒', () => {
    const secs = median(play('normal').results, (r) => BAL.readySecs + (r.openAt - BAL.clock.start) / MIN_PER_SEC);
    expect(secs).toBeGreaterThanOrEqual(15);
    expect(secs).toBeLessThanOrEqual(35);
  });
});

describe('手がかりが効く（意味のある選択）', () => {
  it('聞き込む（外れの家を掘る）ほうが、刺すだけより間に合う', () => {
    expect(onTime(play('normal').results) - onTime(play('noinfo').results)).toBeGreaterThanOrEqual(0.03);
  });
  it('刺して確かめるほうが、やみくもに掘るより間に合う', () => {
    expect(onTime(play('normal').results) - onTime(play('digger').results)).toBeGreaterThanOrEqual(0.05);
  });
  it('証言を読む人は、読まずに刺していく人より間に合う', () => {
    expect(onTime(play('normal').results) - onTime(play('rough').results)).toBeGreaterThanOrEqual(0.1);
  });
});

describe('営業時間と売上（M0.1：6:00〜翌1:00）', () => {
  it('来る客の割合：6:00 に開ければ全部、翌1:00 なら 0。遅れるほど減り、朝の通勤の時間は減り方が大きい', () => {
    expect(salesShare(BAL.clock.open)).toBeCloseTo(1, 6);
    expect(salesShare(BAL.clock.close)).toBeCloseTo(0, 6);
    expect(salesShare(7 * 60)).toBeLessThan(salesShare(6 * 60 + 30));
    const morning = salesShare(7 * 60) - salesShare(8 * 60);
    const afternoon = salesShare(15 * 60) - salesShare(16 * 60);
    expect(morning).toBeGreaterThan(afternoon * 1.8);
  });
  it('9:00 を過ぎても開けられる。何もしなければ 翌1:00 で臨時休業になり、売上は 0', () => {
    const s = newState(11);
    startMorning(s);
    let n = 0;
    while (s.phase === 'morning' && n++ < 200000) step(s, 1 / 30);
    expect(s.last!.closed).toBe(true);
    expect(s.last!.paper).toBe('kyugyo');
    expect(s.last!.sales).toBe(0);
    expect(s.last!.late).toBe(BAL.clock.close - BAL.clock.open);
  });
  it('間に合った日は売上が減らず、始末書なし', () => {
    for (const r of play('normal').results.filter((x) => x.late === 0).slice(0, 50)) {
      expect(r.lost).toBe(0);
      expect(r.paper).toBe('none');
    }
  });
});

describe('業績・クビ・定年', () => {
  it('ふつうの人は20年でクビ 2回まで。雑な人は 3回以上クビになって、いろんな店を渡り歩く', () => {
    expect(median(career('normal').kubi, (k) => k)).toBeLessThanOrEqual(2);
    expect(median(career('rough').kubi, (k) => k)).toBeGreaterThanOrEqual(3);
  });

  it('40歳から60歳まで、1冬6朝で 120朝 遊んで定年になる', () => {
    const rep = runBot({ skill: 'expert', seed: 5 });
    expect(rep.results.length).toBe(CAREER);
    expect(rep.results[0].age).toBe(40);
    expect(rep.results[CAREER - 1].age).toBe(59);
    expect(rep.final.phase).toBe('retired');
  });

  it('遅れで始末書が重くなり、確認の判子が増える（間に合えば始末書なし）', () => {
    expect(paperOf(0, false)).toBe('none');
    const ps = [5, 25, 45, 100, 600].map((m) => paperOf(m, false));
    expect(ps).toEqual(['s1', 's2', 's3', 's4', 's5']);
    expect(ps.map(stampsOf)).toEqual([1, 2, 3, 4, 5]);
    expect(paperOf(1140, true)).toBe('kyugyo');
  });
});

// ---------------------------------------------------------------- M1・M2

const seg = (rs: MorningResult[], y0: number, y1: number) => rs.filter((r) => r.year >= y0 && r.year < y1);
const avg = (rs: MorningResult[], f: (r: MorningResult) => number) => rs.reduce((a, r) => a + f(r), 0) / rs.length;

describe('20年たっても「時間内にできるか」が残る（M2：栄転で雪原が広がる）', () => {
  it('ふつうの人は、どの5年でも 75〜97% 時間内（ずっと楽勝にも、ずっと無理にもならない）', () => {
    for (let y = 0; y < 20; y += 5) {
      const v = onTime(seg(career('normal').results, y, y + 5));
      expect(v).toBeGreaterThanOrEqual(0.75);
      expect(v).toBeLessThanOrEqual(0.97);
    }
  });
  it('腕のある人ほど大きい店にいる（後半10年の店の格：ふつう・とても上手 > 雑・道具を買わない人）', () => {
    // M2.1：1冬 6朝だと ふつうの人も いちばん上の店に届く（そこでも 8割ほどしか間に合わない）。とても上手 と ふつう は 同じくらい
    const r = (k: SkillId) => avg(seg(career(k).results, 10, 20), (x) => x.rank);
    for (const top of ['expert', 'normal'] as SkillId[]) {
      expect(r(top)).toBeGreaterThan(r('rough') + 1);
      expect(r(top)).toBeGreaterThan(r('noshop') + 1);
    }
  });
  it('ふつうの人は20年で3回以上 栄転する', () => {
    expect(median(career('normal').finals, (s) => s.promos)).toBeGreaterThanOrEqual(3);
  });
});

describe('道具とお給料（M1）', () => {
  it('道具を買う人は、買わない人より 5ポイント以上 間に合う', () => {
    expect(onTime(career('normal').results) - onTime(career('noshop').results)).toBeGreaterThanOrEqual(0.05);
  });
  it('最初の冬のうちに1つ目の道具が買え、ロータリー除雪車は 10〜18年目に届く（20年かけて揃う）', () => {
    for (let i = 1; i <= 3; i++) {
      const n = BAL.career.weeks;
      expect(runBot({ skill: 'normal', seed: i, mornings: n }).final.gear.dig).not.toBe('scoop');
      expect(runBot({ skill: 'normal', seed: i, mornings: 9 * n }).final.gear.dig).not.toBe('rotary');
      expect(runBot({ skill: 'normal', seed: i, mornings: 18 * n }).final.gear.dig).toBe('rotary');
    }
  });
  it('お給料：遅れても基本給は出る（失うものはない）。早く見つけた分だけ手当が増え、大きい店ほど基本給が高い', () => {
    expect(payOf(0, 0).base).toBeGreaterThan(0);
    expect(payOf(0, 30).bonus).toBeGreaterThan(payOf(0, 10).bonus);
    expect(payOf(3, 0).base).toBeGreaterThan(payOf(0, 0).base);
    for (const r of career('normal').results.slice(0, 200)) {
      expect(r.payBase).toBeGreaterThan(0);
      if (r.late > 0) expect(r.payBonus).toBe(0);
    }
  });
  it('買った道具は、雪夫の道具より強ければ持ちかえる（前の道具は倉庫へ）', () => {
    const s = newState(3);
    s.money = 1e6;
    expect(buy(s, 'dump')).toBe(true);
    expect(s.gear.dig).toBe('dump');
    expect(s.storage).toContain('scoop');
    expect(s.money).toBe(1e6 - TOOLS.dump.price);
    s.money = 0;
    expect(buy(s, 'kogata')).toBe(false);
  });
});

describe('社員（M2）', () => {
  it('ふつうの人のところには、5年目からあとは だいたい1〜3人いて、20年で何人も入れかわる', () => {
    const c = avg(seg(career('normal').results, 5, 20), (r) => r.crew);
    expect(c).toBeGreaterThanOrEqual(1);
    expect(c).toBeLessThanOrEqual(3);
    expect(median(career('normal').finals, (s) => s.alumni.length)).toBeGreaterThanOrEqual(4);
  });
  it('辞めても道具は倉庫に残る。だれを減らすかは選ばせない（いちばん最近来た人から）', () => {
    const s = newState(5);
    s.offer = [{ ...newStaff(s), type: 'veteran' }];
    hire(s, 0);
    s.offer = [{ ...newStaff(s), type: 'shinsotsu' }];
    hire(s, 0);
    s.storage.push('dump');
    equipStaff(s, s.staff[1].id, 'dump');
    const last = s.staff[1].name;
    s.gyoseki = BAL.staff.cut - 10;
    s.mornings = 100;
    s.phase = 'result';
    s.last = { fired: false } as MorningResult;
    s.staff.forEach((x) => (x.since = 99)); // 来たばかり（辞めない）
    nextWeek(s);
    expect(s.staff.map((x) => x.name)).not.toContain(last);
    expect(s.staff.length).toBe(1);
    expect(s.storage).toContain('dump');
    expect(s.alumni.map((a) => a.name)).toContain(last);
  });
  it('バイトは雪かきをしない（朝の雪原に出ない）。いると売上が上がり、2月は試験で上がらない', () => {
    const s = newState(9);
    s.offer = [{ ...newStaff(s), type: 'baito', school: 'koko', nen: 1 }];
    hire(s, 0);
    expect(s.baito.length).toBe(1);
    expect(s.staff.length).toBe(0);
    s.week = 0;
    startMorning(s);
    expect(s.m!.crew.length).toBe(0);
    while (s.phase === 'morning') step(s, 1 / 10);
    expect(s.last!.salesUp).toBeCloseTo(BAL.baito.salesUp.koko, 6);
    s.phase = 'night';
    s.week = 5; // 2月
    startMorning(s);
    while ((s.phase as string) === 'morning') step(s, 1 / 10);
    expect(s.last!.salesUp).toBe(0);
  });
  it('社員がいると、同じ腕前でも早く開けられる（探す係は刺してくれ、掘る係は いっしょに掘る）', () => {
    const open = (withStaff: boolean) => {
      let sum = 0;
      for (let i = 0; i < 40; i++) {
        const s = newState(100 + i);
        s.mornings = 30;
        s.rank = 1;
        s.nextSnow = 'normal';
        if (withStaff) {
          for (let k = 0; k < 3; k++) {
            s.offer = [{ ...newStaff(s), type: 'veteran' }];
            hire(s, 0);
          }
          s.storage.push('alumi', 'dump', 'dump');
          equipStaff(s, s.staff[0].id, 'alumi');
          equipStaff(s, s.staff[1].id, 'dump');
          equipStaff(s, s.staff[2].id, 'dump');
        }
        // 雪夫は何もしない（入口を掘るだけの Bot は使わず、社員の分だけを測る）：探す係が刺したマスの数
        startMorning(s);
        for (let t = 0; t < 30 * 30; t++) step(s, 1 / 30);
        sum += s.m!.crewProbes;
      }
      return sum / 40;
    };
    expect(open(false)).toBe(0);
    expect(open(true)).toBeGreaterThan(5);
  });
});

describe('M2.1（奥さんの感想 2026-12-13）', () => {
  it('1冬は 6朝。12月・1月・2月に 2日ずつ、ばらばらの日付で、順番に並ぶ', () => {
    const s = newState(21);
    for (let k = 0; k < 50; k++) {
      const d = planDates(s);
      expect(d.length).toBe(6);
      expect(d.map((x) => Math.floor(x / 100))).toEqual([0, 0, 1, 1, 2, 2]);
      for (let i = 1; i < 6; i++) expect(d[i]).toBeGreaterThan(d[i - 1]);
      for (const x of d) {
        expect(x % 100).toBeGreaterThanOrEqual(1);
        expect(x % 100).toBeLessThanOrEqual(BAL.months[Math.floor(x / 100)].days);
      }
    }
  });
  it('社員は「来月で辞めます」と先に言い、来月いっぱい働いてから辞める', () => {
    const s = newState(33);
    s.offer = [{ ...newStaff(s), type: 'veteran' }];
    hire(s, 0);
    const st = s.staff[0];
    st.leaving = { month: 2, why: '実家の牧場を継ぐ' }; // 12月に言われた → 1月いっぱい
    const run = () => {
      s.phase = 'result';
      s.last = { fired: false } as MorningResult;
      st.since = s.mornings; // ほかの理由で辞めないように
      nextWeek(s);
    };
    s.week = 1;
    run(); // → 1月
    expect(monthOf(s)).toBe(1);
    expect(s.staff).toContain(st);
    run(); // → 1月の2日目
    expect(s.staff).toContain(st);
    run(); // → 2月
    expect(s.staff).not.toContain(st);
    expect(s.notices.some((n) => n.kind === 'bye')).toBe(true);
  });
  it('バイトは学年が上がり、大学4年の次の春に 卒業していなくなる。店が変わると前の店に残る', () => {
    const s = newState(44);
    s.offer = [{ ...newStaff(s), type: 'baito', school: 'daigaku', nen: 4 }];
    hire(s, 0);
    s.week = BAL.career.weeks - 1;
    s.phase = 'result';
    s.last = { fired: false } as MorningResult;
    s.winter.none = 3; // 評価 C（栄転しない）
    nextWeek(s);
    expect(s.baito.length).toBe(0);
    expect(s.notices.some((n) => n.kind === 'graduate')).toBe(true);
    // クビで店が変わると、バイトは残る
    const t = newState(45);
    t.offer = [{ ...newStaff(t), type: 'baito', school: 'koko', nen: 1 }];
    hire(t, 0);
    t.phase = 'result';
    t.last = { fired: true } as MorningResult;
    nextWeek(t);
    expect(t.baito.length).toBe(0);
  });
  it('履歴書には バイトの子も まじる（社員がいっぱいなら バイトだけ）', () => {
    const s = newState(55);
    const types = Array.from({ length: 300 }, () => newStaff(s).type);
    const b = types.filter((t) => t === 'baito').length / types.length;
    expect(b).toBeGreaterThan(0.2);
    expect(b).toBeLessThan(0.5);
    for (let k = 0; k < 3; k++) {
      s.offer = [{ ...newStaff(s), type: 'veteran' }];
      hire(s, 0);
    }
    for (let k = 0; k < 30; k++) expect(newStaff(s).type).toBe('baito');
  });
});

describe('M2.3（奥さんの感想 2026-12-14）', () => {
  /** 冬の最後の朝が終わったところ（定刻に開けた回数 none） */
  const endOfWinter = (seed: number, none: number) => {
    const s = newState(seed);
    s.year = 2;
    s.week = BAL.career.weeks - 1;
    s.winter.none = none;
    s.winter.s1 = BAL.career.weeks - none;
    s.phase = 'result';
    s.last = { fired: false } as MorningResult;
    return s;
  };
  it('昇給：冬の評価で 1朝のお給料が上がり、たまっていく（よい評価ほど多い）。クビで 別の会社に移ると半分', () => {
    const a = endOfWinter(3, 6);
    nextWeek(a);
    expect(a.raise).toBe(BAL.pay.raise.S);
    expect(a.lastWinter!.raise).toBe(BAL.pay.raise.S);
    const b = endOfWinter(3, 2);
    nextWeek(b);
    expect(b.raise).toBeLessThan(a.raise);
    expect(payOf(0, 0, a.raise).base).toBe(payOf(0, 0).base + a.raise);
    a.raise = 4000;
    a.phase = 'result';
    a.last = { fired: true } as MorningResult;
    nextWeek(a);
    expect(a.raise).toBe(2000);
  });
  it('バイトの売上：高校生 6%、大学生 8%', () => {
    const up = (school: 'koko' | 'daigaku') => {
      const s = newState(9);
      s.offer = [{ ...newStaff(s), type: 'baito', school, nen: 1 }];
      hire(s, 0);
      s.week = 0;
      startMorning(s);
      while (s.phase === 'morning') step(s, 1 / 10);
      return s.last!.salesUp;
    };
    expect(up('koko')).toBeCloseTo(0.06, 6);
    expect(up('daigaku')).toBeCloseTo(0.08, 6);
  });
  it('パートさんは 雪かきに 来たり来なかったり（来なかった朝は 理由がある）', () => {
    const s = newState(21);
    s.offer = [{ ...newStaff(s), type: 'part' }];
    hire(s, 0);
    let came = 0;
    let absent = 0;
    for (let i = 0; i < 60; i++) {
      s.phase = 'night';
      startMorning(s);
      if (s.m!.crew.some((c) => c.type === 'part')) came++;
      else {
        absent++;
        expect(s.m!.absent[0].why.length).toBeGreaterThan(0);
      }
    }
    expect(came).toBeGreaterThan(15);
    expect(absent).toBeGreaterThan(15);
  });
  it('履歴書に パートさんも まじる', () => {
    const s = newState(56);
    const types = Array.from({ length: 300 }, () => newStaff(s).type);
    expect(types.filter((t) => t === 'part').length).toBeGreaterThan(10);
  });
});
