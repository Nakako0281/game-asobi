// 自動プレイBot：はにわを「3回見つかるまで歩く」をくり返す（強化はない。腕前だけ）
// 腕前（前ぶれに気づいてはなすまでの時間、見落とし、出す速さの上限、2度見を読めるか）を変えて、いろんなプレイヤーを再現する
import { type RunResult, type State, drain, hold, newState, startRun, step } from '../src/logic';

/**
 * 腕前
 *   react：前ぶれが出てから指をはなすまでの秒数（平均）、sd：そのばらつき
 *   lapse：前ぶれを見落とす割合（見落とすと、ふり向いてから気づく）
 *   cap：この速さを超えたら いったんはなす（速さの管理。上手な人ほど、止まれる速さで歩く）
 *   resume：見張りが前を向いてから、また歩きだすまでの秒数
 *   susRead：2度見の「？」を見て、待てる割合
 *   wait：前を向いてから、さらに待つ秒数（こわがりな人）
 */
export const SKILLS = {
  expert: { react: 0.22, sd: 0.04, lapse: 0, cap: 8.5, resume: 0.22, susRead: 0.95, wait: 0 }, // とても上手な人
  sharp: { react: 0.25, sd: 0.05, lapse: 0.01, cap: 7.5, resume: 0.28, susRead: 0.85, wait: 0 }, // 上手な人
  normal: { react: 0.3, sd: 0.08, lapse: 0.04, cap: 6.5, resume: 0.35, susRead: 0.6, wait: 0 }, // ふつうの人
  rough: { react: 0.38, sd: 0.12, lapse: 0.1, cap: 9.5, resume: 0.4, susRead: 0.3, wait: 0 }, // 雑な人
  greedy: { react: 0.3, sd: 0.08, lapse: 0.04, cap: 99, resume: 0.2, susRead: 0.3, wait: 0 }, // 急ぐ人（反応はふつう。速さをゆるめず、前を向いたらすぐ歩く）
  timid: { react: 0.3, sd: 0.08, lapse: 0.04, cap: 4, resume: 0.35, susRead: 0.9, wait: 1.0 }, // こわがりな人
  hold: { react: 99, sd: 0, lapse: 1, cap: 99, resume: 0, susRead: 0, wait: 0 }, // 押しっぱなしの人
  none: { react: 0, sd: 0, lapse: 0, cap: 0, resume: 0, susRead: 0, wait: 0 }, // 押さない人
} as const;
export type Skill = keyof typeof SKILLS;

export interface BotReport {
  runs: RunResult[];
  final: State;
}

function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
}

export function runBot(o: { skill: Skill; seed?: number; runs?: number; dt?: number; maxSecs?: number }): BotReport {
  const dt = o.dt ?? 1 / 60;
  const s = newState(o.seed ?? 1);
  const rep: BotReport = { runs: [], final: s };
  let bseed = ((o.seed ?? 1) * 7919 + 13) % 2147483647;
  const r = () => (bseed = (bseed * 48271) % 2147483647) / 2147483647;
  const sk = SKILLS[o.skill];
  for (let run = 0; run < (o.runs ?? 10); run++) {
    if (run > 0) startRun(s);
    drain(s);
    let walking = o.skill !== 'none'; // 歩くつもりか
    let stopAt: number | null = null; // この時刻に はなす
    let goAt: number | null = null; // この時刻に また歩きだす
    let noticed = false; // いまの前ぶれに気づいたか
    let braking = false; // 速さの上限を超えたので、いったんはなしている
    while (s.phase === 'walk' && s.runT < (o.maxSecs ?? 1200)) {
      if (o.skill === 'hold') hold(s, true);
      else if (o.skill !== 'none') {
        if (stopAt != null && s.runT >= stopAt) {
          walking = false;
          stopAt = null;
        }
        if (goAt != null && s.runT >= goAt) {
          walking = true;
          goAt = null;
        }
        if (s.speed > sk.cap) braking = true;
        if (s.speed < sk.cap - 1.5) braking = false;
        hold(s, walking && !braking);
      }
      step(s, dt);
      if (o.skill === 'hold' || o.skill === 'none') {
        drain(s);
        continue;
      }
      for (const e of drain(s)) {
        if (e.t === 'cue') {
          noticed = r() >= sk.lapse;
          // 2度見の2回目は、気づいていれば止まっている。気づいていたら、反応してはなす
          if (noticed) stopAt = s.runT + Math.max(0.12, sk.react + sk.sd * gauss(r));
          goAt = null;
        } else if (e.t === 'turn' && !noticed) {
          stopAt = s.runT + Math.max(0.12, sk.react + sk.sd * gauss(r));
        } else if (e.t === 'feint' || (e.t === 'back' && !s.doubleLeft)) {
          goAt = s.runT + sk.resume + sk.wait;
          stopAt = null;
        } else if (e.t === 'back' && s.doubleLeft) {
          // 「？」が残っている：読めたら待つ。読めなかったら歩きだしてしまう
          if (r() < sk.susRead) goAt = null;
          else goAt = s.runT + sk.resume;
          stopAt = null;
        } else if (e.t === 'watcher' && !e.first) {
          // 見張りが入れかわった（背中を向けて出てくる）
          if (!walking && goAt == null) goAt = s.runT + sk.resume;
        }
      }
    }
    rep.runs.push(s.last ?? { end: 'dawn', dist: s.dist, prevBest: 0, newBest: false, prevBestTime: null, newBestTime: false, place: s.place, by: s.watcher, secs: s.runT, pitas: s.pitas });
  }
  return rep;
}

export function median<T>(xs: T[], f: (x: T) => number): number {
  const v = xs.map(f).sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}
