// 面白さの回帰テスト（M1）：点数が腕前で決まるか、を自動プレイBotで確かめる
// 目標と根拠は docs/concept.md「M1 のタイミング目標」
import { describe, expect, it } from 'vitest';
import { judge } from '../src/logic';
import { type Catch, type Skill, median, runBot } from '../tools/bot';

const N = 30;
const runsOf = (skill: Skill, c: Catch = 'safe') => runBot({ skill, catch: c, seed: 1, runs: N }).runs;
const scoreOf = (skill: Skill, c: Catch = 'safe') => median(runsOf(skill, c), (r) => r.hv);
const normal = runsOf('normal');

describe('受け方', () => {
  it('当たる直前に押すとジャスト、早すぎると「うけた」、もっと早いと「くらった」', () => {
    expect(judge(0.05)).toBe('just');
    expect(judge(-0.03)).toBe('just');
    expect(judge(0.25)).toBe('good');
    expect(judge(0.6)).toBe('miss');
    expect(judge(-0.2)).toBe('miss');
  });
});

describe('点数は腕前で決まる（強化はない）', () => {
  it('上手な人 ＞ ふつうの人 ＞ 雑な人', () => {
    const sharp = scoreOf('sharp');
    const norm = median(normal, (r) => r.hv);
    const rough = scoreOf('rough');
    expect(sharp).toBeGreaterThan(norm * 10);
    expect(norm).toBeGreaterThan(rough * 3);
  });

  it('連打する人は、ほとんど固くならない（プリンまで）', () => {
    expect(scoreOf('mash', 'never')).toBeLessThan(0.012);
  });

  it('一定の間隔で押す人も、ほとんど固くならない（攻撃のリズムが毎回ちがう）', () => {
    expect(scoreOf('metronome', 'never')).toBeLessThan(0.012);
  });

  it('上手な人の上位1割は、包丁より先まで行ける（めざす先がある）', () => {
    const hv = runsOf('sharp').map((r) => r.hv).sort((a, b) => a - b);
    expect(hv[Math.floor(N * 0.9)]).toBeGreaterThan(600);
  });
});

describe('1回の挑戦（ふつうの人）', () => {
  it('1回の長さは まん中で25〜90秒', () => {
    const v = median(normal, (r) => r.secs);
    expect(v).toBeGreaterThanOrEqual(25);
    expect(v).toBeLessThanOrEqual(90);
  });

  it('ふつうの人の点数は、まん中で消しゴム〜鉛のおもり（0.1〜5）', () => {
    const v = median(normal, (r) => r.hv);
    expect(v).toBeGreaterThanOrEqual(0.1);
    expect(v).toBeLessThanOrEqual(5);
  });
});

describe('薬味（取るか取らないか）', () => {
  it('攻撃の合間に薬味を取ると、取らないより点数が上がる', () => {
    expect(median(normal, (r) => r.hv)).toBeGreaterThan(scoreOf('normal', 'never') * 3);
  });
});
