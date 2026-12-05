// 面白さの回帰テスト：docs/01_research.md §3 のタイミング目標を、自動プレイBotで確かめる。
// バランスを変えてここが落ちたら、体験のテンポが崩れているということ。
import { describe, expect, it } from 'vitest';
import { PLAYER_TAP_RATES, firstTryWin, meanBuyInterval, pochiShare, runBot } from '../tools/bot';

// ふつうのプレイヤー：1秒に5回タップ
const normal = runBot({ tapRate: 5, duration: 1800 });

describe('ふつうのプレイヤー（5タップ/秒）のテンポ', () => {
  it('最初の強化は10秒以内（進捗付与効果：軍手はタダ）', () => {
    expect(normal.buys[0].t).toBeLessThanOrEqual(10);
  });

  it('最初の1分は、強化の間隔が平均3〜5秒', () => {
    const v = meanBuyInterval(normal, 0, 60);
    expect(v).toBeGreaterThanOrEqual(3);
    expect(v).toBeLessThanOrEqual(5);
  });

  it('1〜5分は、強化の間隔が平均4〜12秒', () => {
    const v = meanBuyInterval(normal, 60, 300);
    expect(v).toBeGreaterThanOrEqual(4);
    expect(v).toBeLessThanOrEqual(12);
  });

  it('5〜15分は、強化の間隔が平均10〜40秒', () => {
    const v = meanBuyInterval(normal, 300, 900);
    expect(v).toBeGreaterThanOrEqual(10);
    expect(v).toBeLessThanOrEqual(40);
  });

  it('2本目の強化軸（ポチ）は1〜3分で解放され、解放から30秒以内に買える', () => {
    const unlock = normal.unlocks.pochi ?? Infinity;
    expect(unlock).toBeGreaterThanOrEqual(60);
    expect(unlock).toBeLessThanOrEqual(180);
    const first = normal.buys.find((b) => b.kind === 'pochi')?.t ?? Infinity;
    expect(first - unlock).toBeLessThanOrEqual(30);
  });

  it('初ボスは3〜5分で現れる', () => {
    const t = normal.bosses.find((b) => b.k === 0)?.t ?? Infinity;
    expect(t).toBeGreaterThanOrEqual(150);
    expect(t).toBeLessThanOrEqual(300);
  });

  it('新しい地層が、3〜6分・8〜13分に来る', () => {
    expect(normal.strata[1]).toBeGreaterThanOrEqual(180);
    expect(normal.strata[1]).toBeLessThanOrEqual(360);
    expect(normal.strata[2]).toBeGreaterThanOrEqual(480);
    expect(normal.strata[2]).toBeLessThanOrEqual(780);
  });

  it('M0 の終わり（3体目のボス）まで15〜25分', () => {
    expect(normal.clearT).not.toBeNull();
    expect(normal.clearT!).toBeGreaterThanOrEqual(900);
    expect(normal.clearT!).toBeLessThanOrEqual(1500);
  });

  it('ポチ（放置）が強すぎない：5分で2〜6割、10分で3〜7割', () => {
    const s5 = pochiShare(normal, 300, 5);
    const s10 = pochiShare(normal, 600, 5);
    expect(s5).toBeGreaterThanOrEqual(0.2);
    expect(s5).toBeLessThanOrEqual(0.6);
    expect(s10).toBeGreaterThanOrEqual(0.3);
    expect(s10).toBeLessThanOrEqual(0.7);
  });

  it('出土品は平均5〜15秒に1回', () => {
    const items = normal.items.filter((x) => x.t < 900);
    const avg = 900 / items.length;
    expect(avg).toBeGreaterThanOrEqual(5);
    expect(avg).toBeLessThanOrEqual(15);
  });
});

describe('プレイヤー層（タップ2.5〜7回/秒）', () => {
  const reports = PLAYER_TAP_RATES.map((rate) => runBot({ tapRate: rate, duration: 1800 }));

  for (const k of [0, 1, 2]) {
    it(`ボス${k + 1}に初挑戦で勝てる人は 65〜90%（85%ルール：目標70〜85%）`, () => {
      const results = reports.map((r) => firstTryWin(r, k)).filter((x): x is boolean => x != null);
      const rate = results.filter(Boolean).length / results.length;
      expect(results.length).toBeGreaterThanOrEqual(8);
      expect(rate).toBeGreaterThanOrEqual(0.65);
      expect(rate).toBeLessThanOrEqual(0.9);
    });
  }

  it('タップが遅い人（1回/秒）でも、30分で地層2まで行ける', () => {
    const slow = runBot({ tapRate: 1, duration: 1800 });
    expect(slow.strata[1]).toBeDefined();
  });
});
