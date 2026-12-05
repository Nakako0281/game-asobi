// 面白さの回帰テスト：docs/01_research.md §3 のタイミング目標を、自動プレイBotで確かめる。
// バランスを変えてここが落ちたら、体験のテンポが崩れているということ。
import { describe, expect, it } from 'vitest';
import { NORMAL_PRESS, PLAYER_PRESS, dugGrowth, firstTryWin, itemsPerMin, meanBuyInterval, pochiShare, runBot } from '../tools/bot';

// ふつうのプレイヤー：画面を押している時間が半分くらい
// 出土品の中身や光る何かは運で決まるので、乱数を変えた3人の「まん中の値」で判定する（1人だけだと運でぶれる）
const normals = [1, 2, 3].map((seed) => runBot({ press: NORMAL_PRESS, duration: 1800, seed }));
const med = (f: (r: (typeof normals)[0]) => number) => {
  const v = normals.map(f).sort((x, y) => x - y);
  return v[1];
};

describe('ふつうのプレイヤー（半分くらい長押し）のテンポ', () => {
  it('最初の強化は10秒以内（進捗付与効果：軍手はタダ）', () => {
    expect(med((r) => r.buys[0].t)).toBeLessThanOrEqual(10);
  });

  it('最初の1分は、強化の間隔が平均3〜6秒', () => {
    const v = med((r) => meanBuyInterval(r, 0, 60));
    expect(v).toBeGreaterThanOrEqual(3);
    expect(v).toBeLessThanOrEqual(6);
  });

  it('1〜5分は、強化の間隔が平均4〜12秒', () => {
    const v = med((r) => meanBuyInterval(r, 60, 300));
    expect(v).toBeGreaterThanOrEqual(4);
    expect(v).toBeLessThanOrEqual(12);
  });

  it('5〜15分は、強化の間隔が平均8〜40秒', () => {
    const v = med((r) => meanBuyInterval(r, 300, 900));
    expect(v).toBeGreaterThanOrEqual(8);
    expect(v).toBeLessThanOrEqual(40);
  });

  it('2本目の強化軸（ポチ）は30秒〜3分で解放され、解放から30秒以内に買える', () => {
    const unlock = med((r) => r.unlocks.pochi ?? Infinity);
    expect(unlock).toBeGreaterThanOrEqual(30);
    expect(unlock).toBeLessThanOrEqual(180);
    const wait = med((r) => (r.buys.find((b) => b.kind === 'pochi')?.t ?? Infinity) - (r.unlocks.pochi ?? 0));
    expect(wait).toBeLessThanOrEqual(30);
  });

  it('初ボス（岩盤に着く）は2.5〜5分', () => {
    const t = med((r) => r.speeds.find((x) => x.k === 0)?.bossT ?? Infinity);
    expect(t).toBeGreaterThanOrEqual(150);
    expect(t).toBeLessThanOrEqual(300);
  });

  it('M0 の終わり（3体目のボス）まで15〜28分', () => {
    const t = med((r) => r.clearT ?? Infinity);
    expect(t).toBeGreaterThanOrEqual(900);
    expect(t).toBeLessThanOrEqual(1680);
  });

  // M0 のプレイテスト：「レベルが上がっても、ガッツリ掘れるようにならない」への対策
  it('強くなったのが目に見える：どの地層でも、入ったときより岩盤の前で5倍以上速く掘れる', () => {
    for (const k of [0, 1, 2]) {
      expect(med((r) => {
        const sp = r.speeds.find((x) => x.k === k);
        return sp && sp.boss > 0 ? sp.boss / sp.enter : 0;
      })).toBeGreaterThanOrEqual(5);
    }
  });

  // M0 のプレイテスト：「お宝がザクザク出てこない」への対策
  // 出土品は掘った距離ごとに出るので、出る数の期待値は「1分に掘れた距離」に比例する
  it('お宝がザクザク：どの地層でも、岩盤の前の1分は入ってすぐの1分より3倍以上掘れる（＝出土品が3倍以上出る）', () => {
    for (const k of [0, 1, 2]) expect(med((r) => dugGrowth(r, k))).toBeGreaterThanOrEqual(3);
  });

  it('お宝がザクザク：1〜10分のあいだ、平均して1分に10個以上出る', () => {
    expect(med((r) => itemsPerMin(r, 60, 600))).toBeGreaterThanOrEqual(10);
  });

  it('ポチ（放置）が強すぎない：5分で2〜6割、10分で3〜7割', () => {
    const s5 = med((r) => pochiShare(r, 300, NORMAL_PRESS));
    const s10 = med((r) => pochiShare(r, 600, NORMAL_PRESS));
    expect(s5).toBeGreaterThanOrEqual(0.2);
    expect(s5).toBeLessThanOrEqual(0.6);
    expect(s10).toBeGreaterThanOrEqual(0.3);
    expect(s10).toBeLessThanOrEqual(0.7);
  });

  it('光る何かは30分で10〜40回（気づいて拾えるのは7割くらい）', () => {
    const n = med((r) => r.shinies);
    expect(n).toBeGreaterThanOrEqual(7);
    expect(n).toBeLessThanOrEqual(40);
  });
});

describe('プレイヤー層（ほぼ放置〜ずっと長押し）', () => {
  const reports = PLAYER_PRESS.map((p) => runBot({ press: p, duration: 1800 }));

  for (const k of [0, 1, 2]) {
    it(`ボス${k + 1}に初挑戦で勝てる人は 65〜90%（85%ルール：目標70〜85%）`, () => {
      const results = reports.map((r) => firstTryWin(r, k)).filter((x): x is boolean => x != null);
      const rate = results.filter(Boolean).length / results.length;
      expect(results.length).toBeGreaterThanOrEqual(8);
      expect(rate).toBeGreaterThanOrEqual(0.65);
      expect(rate).toBeLessThanOrEqual(0.9);
    });
  }

  // M0 のプレイテスト：「タップするのも指が疲れる」への対策
  it('指が疲れない：まったく押さない人（強化は買う）でも、15分で地層2まで行ける', () => {
    const idle = runBot({ press: 0, duration: 900 });
    expect(idle.strata[1]).toBeDefined();
  });

  it('押すと速いが、押さなくても半分以上の速さで進む（M0クリアまでの時間）', () => {
    const always = runBot({ press: 1, duration: 3600 });
    const never = runBot({ press: 0, duration: 3600 });
    expect(always.clearT).not.toBeNull();
    expect(never.clearT).not.toBeNull();
    expect(always.clearT! / never.clearT!).toBeGreaterThanOrEqual(0.5);
  });
});
