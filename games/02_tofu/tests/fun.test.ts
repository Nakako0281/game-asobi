// 面白さの回帰テスト（M0）：芯のテンポがくずれていないかを、自動プレイBotで確かめる
// 目標と根拠は docs/concept.md「M0 のタイミング目標」。M0 は芯を確かめる版なので、範囲は広めにとる
import { describe, expect, it } from 'vitest';
import { judge } from '../src/logic';
import { median, runBot } from '../tools/bot';

const seeds = [1, 2, 3];
const normals = seeds.map((seed) => runBot({ skill: 'normal', seed }));
const med = (f: (r: (typeof normals)[0]) => number) => median(normals, f);

describe('受け方', () => {
  it('当たる直前に押すとジャスト、早すぎると「うけた」、もっと早いと「くらった」', () => {
    expect(judge(0.05)).toBe('just');
    expect(judge(-0.03)).toBe('just');
    expect(judge(0.25)).toBe('good');
    expect(judge(0.6)).toBe('miss');
    expect(judge(-0.2)).toBe('miss');
  });
});

describe('1回の挑戦（ふつうの人）', () => {
  it('1回目は15〜40秒で崩れる（最初の失敗は早く、軽く：Juul 2009）', () => {
    const v = med((r) => r.runs[0].secs);
    expect(v).toBeGreaterThanOrEqual(15);
    expect(v).toBeLessThanOrEqual(40);
  });

  it('1回目のあと、台所で2つ以上買える', () => {
    expect(med((r) => r.runs[0].buys.length)).toBeGreaterThanOrEqual(2);
  });

  it('1回の長さは まん中で20〜60秒', () => {
    const v = med((r) => median(r.runs, (x) => x.secs));
    expect(v).toBeGreaterThanOrEqual(20);
    expect(v).toBeLessThanOrEqual(60);
  });

  it('割り箸（食卓のボス）は 2〜7分で折れる', () => {
    const v = med((r) => r.tableT ?? 1e9);
    expect(v).toBeGreaterThanOrEqual(120);
    expect(v).toBeLessThanOrEqual(420);
  });

  it('包丁（M0 のクリア）は 8〜25分', () => {
    const v = med((r) => r.clearT ?? 1e9);
    expect(v).toBeGreaterThanOrEqual(480);
    expect(v).toBeLessThanOrEqual(1500);
  });
});

describe('うまく押すと得をする', () => {
  it('上手な人は、ふつうの人より早く包丁を折る', () => {
    const sharp = median(seeds, (seed) => runBot({ skill: 'sharp', seed }).clearT ?? 1e9);
    expect(sharp).toBeLessThan(med((r) => r.clearT ?? 1e9));
  });

  it('連打では受けられない（連打する人は、ふつうの人より割り箸が遅い）', () => {
    const mash = median(seeds, (seed) => runBot({ skill: 'mash', seed, maxT: 900 }).tableT ?? 1e9);
    expect(mash).toBeGreaterThan(med((r) => r.tableT ?? 1e9));
  });
});
