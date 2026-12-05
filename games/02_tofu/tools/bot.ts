// 自動プレイBot：豆腐を1丁ずつ「崩れるまで受ける」をくり返す（M1 から強化はない。腕前だけ）
// 腕前（押すタイミングのずれ、フェイントにだまされる割合）と、薬味の取り方を変えて、いろんなプレイヤーを再現する
import { BAL } from '../src/balance';
import { type RunResult, type State, catchTopping, drain, newState, press, startRun, step, timeToImpact } from '../src/logic';

/**
 * 腕前。当たる何秒前に押すか（mean）と、そのばらつき（sd）、フェイントにだまされる割合（trick）
 * 目安：ジャストの幅は 0.18秒（当たる0.12秒前〜0.06秒後）
 */
export const SKILLS = {
  sharp: { mean: 0.04, sd: 0.04, trick: 0.1 }, // 上手な人
  normal: { mean: 0.05, sd: 0.08, trick: 0.3 }, // ふつうの人
  rough: { mean: 0.08, sd: 0.14, trick: 0.5 }, // 雑な人
  mash: { mean: 0, sd: 0, trick: 0 }, // 連打する人（0.15秒ごとに押す）
  metronome: { mean: 0, sd: 0, trick: 0 }, // 一定の間隔で押す人（0.9秒ごと）
  none: { mean: 0, sd: 0, trick: 0 }, // 押さない人
} as const;
export type Skill = keyof typeof SKILLS;

/** 薬味の取り方。safe：攻撃が来ていないときだけ取る / greedy：見えたら取る / never：取らない */
export type Catch = 'safe' | 'greedy' | 'never';

export interface BotReport {
  runs: RunResult[];
  final: State;
}

function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
}

export function runBot(o: { skill: Skill; catch?: Catch; seed?: number; runs?: number; dt?: number }): BotReport {
  const dt = o.dt ?? 1 / 60;
  const s = newState(o.seed ?? 1);
  const rep: BotReport = { runs: [], final: s };
  let bseed = ((o.seed ?? 1) * 7919 + 13) % 2147483647;
  const r = () => (bseed = (bseed * 48271) % 2147483647) / 2147483647;
  const sk = SKILLS[o.skill];
  const policy = o.catch ?? 'safe';
  for (let run = 0; run < (o.runs ?? 10); run++) {
    if (run > 0) startRun(s);
    drain(s);
    let planned: number | null = null;
    let fooled = false;
    let lastAuto = -9;
    while (s.phase === 'fight' && s.runT < 1200) {
      const tti = timeToImpact(s);
      if (o.skill === 'mash' || o.skill === 'metronome') {
        const every = o.skill === 'mash' ? 0.15 : 0.9;
        if (s.runT - lastAuto >= every) {
          press(s);
          lastAuto = s.runT;
        }
      } else if (o.skill !== 'none') {
        // フェイント：だまされると、引っこむ瞬間に押してしまう
        if (s.foePhase === 'feint') {
          if (s.foeT === 0 || !fooled) fooled = fooled || r() < sk.trick;
          if (fooled && s.foeDur - s.foeT <= 0.05) {
            press(s);
            fooled = false;
            planned = null;
          }
        }
        if (tti != null && planned == null) planned = sk.mean + sk.sd * gauss(r);
        if (tti != null && planned != null && tti <= planned) {
          press(s);
          planned = -99; // この攻撃ではもう押さない
        }
        if (tti == null && s.foePhase !== 'impact') planned = null;
      }
      // 薬味：気づくまで 0.5秒。安全な人は、攻撃が来ていないときだけ取る
      if (policy !== 'never' && o.skill !== 'none')
        for (const tp of [...s.toppings]) {
          if (tp.t < 0.5 || tp.fall - tp.t < 0.15) continue;
          const calm = s.foePhase === 'rest' || s.foePhase === 'enter' || s.foePhase === 'recover' || s.foePhase === 'broken';
          const quiet = calm && (s.foePhase !== 'rest' || s.foeDur - s.foeT > 0.4);
          if (policy === 'greedy' || quiet) catchTopping(s, tp.id);
        }
      step(s, dt);
      for (const e of drain(s)) if (e.t === 'windup') planned = null; // 連続攻撃の2発目以降も、1発ずつ押す
    }
    rep.runs.push(s.last!);
  }
  return rep;
}

export function median<T>(xs: T[], f: (x: T) => number): number {
  const v = xs.map(f).sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

export { BAL };
