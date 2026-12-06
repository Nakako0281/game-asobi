// 自動プレイBot：豆腐を1丁ずつ「崩れるまで受ける」をくり返す（M1 から強化はない。腕前だけ）
// 腕前（押すタイミングのずれ、フェイントにだまされる割合）と、薬味の取り方を変えて、いろんなプレイヤーを再現する
import { BAL } from '../src/balance';
import { type RunResult, type State, catchTopping, drain, newState, press, startRun, step, timeToImpact } from '../src/logic';

/**
 * 腕前。当たる何秒前に押すか（mean）と、そのばらつき（sd）、フェイントにだまされる割合（trick）
 * 目安：ジャストの幅は 0.15秒（当たる0.09秒前〜0.06秒後）
 * M2.2：当たったあとに押す（mean+ずれ が 0 より小さい）こともできるようにした。前は押せずに「くらった」になっていた
 *       人は、攻撃が始まってから REACT 秒は押せない（見てから動くまでの時間）。続けて来る2発目以降は枠が先に見えるので待たない
 */
export const REACT = 0.2;
export const SKILLS = {
  expert: { mean: 0.02, sd: 0.03, trick: 0.05 }, // とても上手な人（オーナーくらい。M2.2 で追加）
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
    let canPressAt = 0; // この時刻より前は、反応が間に合わず押せない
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
        // 当たるまでの秒数。当たった直後（impact）は負の値になる
        const left = tti ?? (s.foePhase === 'impact' ? s.impactAt - s.runT : null);
        if (left != null && planned != null && planned > -90 && left <= planned && s.runT >= canPressAt) {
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
      for (const e of drain(s))
        if (e.t === 'windup') {
          planned = null; // 連続攻撃の2発目以降も、1発ずつ押す
          if (!e.follow) canPressAt = s.runT + REACT;
        }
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
