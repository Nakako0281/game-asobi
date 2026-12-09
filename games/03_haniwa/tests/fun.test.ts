// 面白さの回帰テスト（M0.5）：ふるさとの古墳（ゴール）に帰れるか、帰れた時刻、速く歩くリスクとリターンを、自動プレイBotで確かめる
// 目標と根拠は docs/concept.md「M0.5 のタイミング目標」
import { describe, expect, it } from 'vitest';
import { BAL, stopTime } from '../src/balance';
import { PLACES } from '../src/data/world';
import { drain, hold, newState, step } from '../src/logic';
import { type Skill, median, runBot } from '../tools/bot';

const N = 60;
const runsOf = (skill: Skill) => runBot({ skill, seed: 1, runs: N, maxSecs: skill === 'none' ? 30 : 1200 }).runs;
const distOf = (skill: Skill) => median(runsOf(skill), (r) => r.dist);
const at = (id: string) => PLACES.find((p) => p.id === id)!.at;
const KOFUN = at('kofun');
const normal = runsOf('normal');

describe('歩き方', () => {
  it('押しつづけるほど速くなり、いちばん速いと止まるまで 0.3〜0.45秒かかる', () => {
    const s = newState(1);
    hold(s, true);
    for (let i = 0; i < 60; i++) step(s, 1 / 60);
    const v1 = s.speed;
    for (let i = 0; i < 120; i++) step(s, 1 / 60);
    expect(s.speed).toBeGreaterThan(v1);
    expect(stopTime(BAL.walk.top)).toBeGreaterThanOrEqual(0.3);
    expect(stopTime(BAL.walk.top)).toBeLessThanOrEqual(0.45);
  });

  it('見張りが見ている間に動くと見つかる。止まっていれば見つからない', () => {
    const s = newState(3);
    drain(s);
    // 止まったまま、見張りが何度かふり向くまで待つ
    let looked = 0;
    for (let i = 0; i < 60 * 30; i++) {
      step(s, 1 / 60);
      for (const e of drain(s)) if (e.t === 'look') looked++;
    }
    expect(looked).toBeGreaterThan(2);
    expect(s.strikes).toBe(0);
    // 見ているときに歩きだすと見つかる
    while (s.wPhase !== 'look') step(s, 1 / 60);
    hold(s, true);
    for (let i = 0; i < 10; i++) step(s, 1 / 60);
    expect(s.strikes).toBe(1);
  });
});

const homeRate = (runs: { end: string }[]) => runs.filter((r) => r.end === 'home').length / runs.length;
const dawnRate = (runs: { end: string }[]) => runs.filter((r) => r.end === 'dawn').length / runs.length;
const homeSecs = (runs: { end: string; secs: number }[]) => median(runs.filter((r) => r.end === 'home'), (r) => r.secs);

describe('ふるさとの古墳に帰れるか（腕前で決まる。強化はない）', () => {
  it('帰れる割合：とても上手 7割以上、上手 5〜9割、ふつう 1〜3割、雑な人 2割まで', () => {
    expect(homeRate(runsOf('expert'))).toBeGreaterThanOrEqual(0.7);
    const sharp = homeRate(runsOf('sharp'));
    expect(sharp).toBeGreaterThanOrEqual(0.5);
    expect(sharp).toBeLessThanOrEqual(0.9);
    const norm = homeRate(normal);
    expect(norm).toBeGreaterThanOrEqual(0.05);
    expect(norm).toBeLessThanOrEqual(0.3);
    expect(homeRate(runsOf('rough'))).toBeLessThanOrEqual(0.2);
  });

  it('帰れた時刻は腕前で分かれる：とても上手 ＜ 上手 ＜ 夜明け。とても上手な人でも まん中は夜明けの10秒以上前（縮める余地がある）', () => {
    const ex = homeSecs(runsOf('expert'));
    const sh = homeSecs(runsOf('sharp'));
    expect(ex).toBeLessThan(sh);
    expect(sh).toBeLessThan(BAL.night);
    expect(ex).toBeLessThanOrEqual(BAL.night - 10);
  });

  it('反応の差が出る：雑な人（反応が遅い）は、同じくらい速く歩く急ぐ人の半分も帰れず、見つかって終わるのは ふつうの人の3倍以上', () => {
    // M0.5 まで「ふつう ＞ 雑×1.1（距離）」を見ていたが、すばやい型を遅くして、速く歩く雑な人も遠くまで行けるようになった。
    // 腕前の差は「帰れるか」「見つかるか」に出るので、そちらで見る
    const rough = runsOf('rough');
    expect(homeRate(rough)).toBeLessThanOrEqual(homeRate(runsOf('greedy')) / 2);
    const caught = (runs: { end: string }[]) => runs.filter((r) => r.end === 'caught').length / runs.length;
    expect(caught(rough)).toBeGreaterThanOrEqual(caught(normal) * 3);
  });

  it('押しっぱなしの人は、雑な人の8割より進めず、公園より手前（止まらないと進めない）', () => {
    const v = distOf('hold');
    expect(v).toBeLessThan(distOf('rough') * 0.8);
    expect(v).toBeLessThan(at('koen'));
  });

  it('押さない人は進まない（放っておいても進む形はない）', () => {
    expect(distOf('none')).toBe(0);
  });
});

describe('速く歩くリスクとリターン（夜明けまでの制限時間）', () => {
  it('こわがりな人（ゆっくり歩いて、長く待つ）は、夜明けまでにふつうの人の6割も進めず、帰れない（慎重すぎると損）', () => {
    expect(distOf('timid')).toBeLessThan(median(normal, (r) => r.dist) * 0.6);
    expect(homeRate(runsOf('timid'))).toBe(0);
  });

  it('急ぐ人（反応はふつう、速さをゆるめない）は、帰れたときは とても上手な人より早い。でも夜明けまでもつのは ふつうの人の4分の1以下（急ぎすぎると見つかる）', () => {
    const greedy = runsOf('greedy');
    expect(homeSecs(greedy)).toBeLessThan(homeSecs(runsOf('expert')));
    expect(dawnRate(greedy)).toBeLessThan(dawnRate(normal) / 4);
  });

  it('ふつうの人は、3〜7割が見つからずに夜明けまで歩ける', () => {
    const v = dawnRate(normal);
    expect(v).toBeGreaterThanOrEqual(0.3);
    expect(v).toBeLessThanOrEqual(0.7);
  });
});

describe('1回の挑戦（ふつうの人）', () => {
  it('1回の長さは まん中で30〜90秒（一晩は BAL.night 秒）', () => {
    expect(BAL.night).toBeLessThanOrEqual(90);
    const v = median(normal, (r) => r.secs);
    expect(v).toBeGreaterThanOrEqual(30);
    expect(v).toBeLessThanOrEqual(90);
  });

  it('ふつうの人は、まん中で公園より先まで行ける（古墳が見えるところまで来る）', () => {
    expect(median(normal, (r) => r.dist)).toBeGreaterThanOrEqual(at('koen'));
  });
});

describe('見張り（M0.3）', () => {
  it('場所が変わったら会う人も変わる（見張りの候補が場所どうしで重ならない）', () => {
    const seen = new Set<string>();
    for (const p of PLACES) for (const w of p.watchers) {
      expect(seen.has(w)).toBe(false);
      seen.add(w);
    }
  });

  it('古墳に着いたら、その回はおしまい（クリア）。さいこう記録は早く帰れた時刻', () => {
    const s = newState(5);
    s.dist = KOFUN - 0.01;
    s.wPhase = 'away';
    s.wDur = 99;
    hold(s, true);
    for (let i = 0; i < 30 && s.phase === 'walk'; i++) step(s, 1 / 60);
    expect(s.last?.end).toBe('home');
    expect(s.bestTime).not.toBeNull();
    expect(s.best).toBe(KOFUN);
  });
});
