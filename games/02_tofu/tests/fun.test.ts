// 面白さの回帰テスト（M2）：点数が腕前で決まるか、称号がどこまで上がるかを、自動プレイBotで確かめる
// 目標と根拠は docs/concept.md「M2 のタイミング目標」
import { describe, expect, it } from 'vitest';
import { FIRST_NOT_TOFU, titleIdx } from '../src/data/world';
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

  it('連打する人は、一人前豆腐にもなれない', () => {
    expect(scoreOf('mash', 'never')).toBeLessThan(0.018);
  });

  it('一定の間隔で押す人も、一人前豆腐にもなれない（攻撃のリズムが毎回ちがう）', () => {
    expect(scoreOf('metronome', 'never')).toBeLessThan(0.018);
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

  it('ふつうの人の称号は、まん中で木綿豆腐〜高野豆腐（豆腐の段の後半）', () => {
    const v = median(normal, (r) => r.hv);
    expect(v).toBeGreaterThanOrEqual(0.05);
    expect(v).toBeLessThan(4);
  });
});

describe('豆腐ですらなくなる（称号の後半）', () => {
  const rate = (runs: { hv: number }[]) => runs.filter((r) => titleIdx(r.hv) >= FIRST_NOT_TOFU).length / runs.length;
  it('上手な人は半分以上、ふつうの人は一部（4割まで）、雑な人はほとんどいない', () => {
    expect(rate(runsOf('sharp'))).toBeGreaterThanOrEqual(0.5);
    const n = rate(normal);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(0.4);
    expect(rate(runsOf('rough'))).toBeLessThanOrEqual(0.1);
  });

  it('ダイヤモンドカッターまで折るのは、上手な人で1〜4割（M2.2：ここで終わらず、エンドレスに続く）', () => {
    const c = runsOf('sharp').filter((r) => r.cleared).length / N;
    expect(c).toBeGreaterThanOrEqual(0.1);
    expect(c).toBeLessThanOrEqual(0.4);
  });
});

describe('エンドレス（M2.2）', () => {
  const expert = runsOf('expert');
  it('とても上手な人でも、かならず崩れる（いちばん長くて3分まで）', () => {
    expect(Math.max(...expert.map((r) => r.secs))).toBeLessThan(180);
  });

  it('カッターの先でも、どこまで行けたかで差がつく（とても上手な人の上位1割は、まん中より相手1.5体ぶん＝20倍以上 固い）', () => {
    const hv = expert.filter((r) => r.cleared).map((r) => r.hv).sort((a, b) => a - b);
    expect(hv.length).toBeGreaterThanOrEqual(5);
    expect(hv[Math.floor(hv.length * 0.9)]).toBeGreaterThan(hv[Math.floor(hv.length / 2)] * 20);
  });
});

describe('薬味（取るか取らないか）', () => {
  it('攻撃の合間に薬味を取ると、取らないより点数が上がる', () => {
    expect(median(normal, (r) => r.hv)).toBeGreaterThan(scoreOf('normal', 'never') * 3);
  });
});
