// 面白さの回帰テスト（M0.1）：時間内に開けられるかが腕前と雪で分かれるか、探す：掘る が 7：3 か、手がかりが効くかを、自動プレイBotで確かめる
// 目標と根拠は docs/concept.md「M0 のタイミング目標」
import { describe, expect, it } from 'vitest';
import { BAL, MIN_PER_SEC, fieldOf, paperOf, salesShare, stampsOf } from '../src/balance';
import { KINDS } from '../src/data/world';
import { type MorningResult, centerOf, drain, newState, nextWeek, startMorning, step } from '../src/logic';
import { type SkillId, median, runBot } from '../tools/bot';

const SEEDS = 5; // 3回では 聞き込みの差（7ポイントほど）が ゆらぎで3を切ることがあった（M0.2）
const cache = new Map<SkillId, { results: MorningResult[]; kubi: number[] }>();
function play(sk: SkillId) {
  if (!cache.has(sk)) {
    const results: MorningResult[] = [];
    const kubi: number[] = [];
    for (let i = 1; i <= SEEDS; i++) {
      const rep = runBot({ skill: sk, seed: i });
      results.push(...rep.results);
      kubi.push(rep.final.kubi);
    }
    cache.set(sk, { results, kubi });
  }
  return cache.get(sk)!;
}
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
      const career = rs.slice(i * 240, i * 240 + BAL.easyFirst);
      for (const r of career) expect(r.snow).toBe('light');
    }
  });
});

describe('はじめは簡単（M0.1：奥さん「初回から枠が多すぎて難しい」）', () => {
  it('雪原は小さく始めて、だんだん広がる（5×6 → 6×7 → 6×8 → 7×10）', () => {
    expect(fieldOf(0)).toEqual({ w: 5, h: 6 });
    expect(fieldOf(5)).toEqual({ w: 6, h: 7 });
    expect(fieldOf(15)).toEqual({ w: 6, h: 8 });
    expect(fieldOf(30)).toEqual({ w: 7, h: 10 });
  });
  it('最初の冬は、雑な人でも 9割以上 間に合う。ふつうの人は 95%以上', () => {
    const first = (k: SkillId) => play(k).results.filter((_, i) => i % 240 < BAL.career.weeks);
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
    expect(median(play('normal').kubi, (k) => k)).toBeLessThanOrEqual(2);
    expect(median(play('rough').kubi, (k) => k)).toBeGreaterThanOrEqual(3);
  });

  it('40歳から60歳まで、1冬12朝で 240朝 遊んで定年になる', () => {
    const rep = runBot({ skill: 'expert', seed: 5 });
    expect(rep.results.length).toBe(240);
    expect(rep.results[0].age).toBe(40);
    expect(rep.results[239].age).toBe(59);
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
