// 自動プレイBot：豆腐を1丁ずつ「崩れるまで受ける → 台所で強化 → もう1丁」とくり返す
// 腕前（押すタイミングのずれ）と買い方を変えて、いろんなプレイヤーを再現する
import { BAL, UPGRADE_KINDS, type UpgradeKind, upgradeCost } from '../src/balance';
import { type RunResult, type State, buy, canBuy, drain, newState, press, startRun, step, timeToImpact } from '../src/logic';

/**
 * 腕前。当たる何秒前に押すか（mean）と、そのばらつき（sd）。mash は連打する人
 * 目安：ジャストの幅は 0.2秒（当たる0.14秒前〜0.06秒後）
 */
export const SKILLS = {
  sharp: { mean: 0.05, sd: 0.05 }, // 上手な人
  normal: { mean: 0.07, sd: 0.1 }, // ふつうの人
  rough: { mean: 0.1, sd: 0.18 }, // 雑な人
  mash: { mean: 0, sd: 0 }, // 連打する人（0.15秒ごとに押す）
  none: { mean: 0, sd: 0 }, // 押さない人
} as const;
export type Skill = keyof typeof SKILLS;

/** 買い方。balanced：いちばん安い物 / ひとつだけ：その強化だけ買う（偏った人） */
export type Policy = 'balanced' | 'nigariOnly' | 'omoshiOnly' | 'sizeOnly';

export interface RunRec extends RunResult {
  /** この挑戦を始めた時刻（台所の時間もふくむ、秒） */
  playT: number;
  buys: UpgradeKind[];
}

export interface BotReport {
  runs: RunRec[];
  /** はじめて割り箸（食卓のボス）を折った時刻 */
  tableT: number | null;
  clearT: number | null;
  clearRun: number | null;
  final: State;
}

/** 台所で考える時間（1回あたり、秒） */
export const SHOP_SECS = 8;

export function shop(s: State, policy: Policy): UpgradeKind[] {
  const out: UpgradeKind[] = [];
  for (let n = 0; n < 200; n++) {
    const can = UPGRADE_KINDS.filter((k) => canBuy(s, k) && (policy === 'balanced' || policy === `${k}Only`));
    if (!can.length) break;
    const k = can.sort((a, b) => upgradeCost(a, s.lv[a]) - upgradeCost(b, s.lv[b]))[0];
    buy(s, k);
    out.push(k);
  }
  return out;
}

function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
}

export function runBot(o: { skill: Skill; policy?: Policy; seed?: number; maxRuns?: number; maxT?: number; dt?: number }): BotReport {
  const dt = o.dt ?? 1 / 60;
  const s = newState(o.seed ?? 1);
  const rep: BotReport = { runs: [], tableT: null, clearT: null, clearRun: null, final: s };
  let bseed = ((o.seed ?? 1) * 7919) % 2147483647;
  const r = () => (bseed = (bseed * 48271) % 2147483647) / 2147483647;
  const sk = SKILLS[o.skill];
  let playT = 0;
  for (let run = 0; run < (o.maxRuns ?? 300) && playT < (o.maxT ?? 3600); run++) {
    if (run > 0) startRun(s);
    drain(s);
    let planned: number | null = null;
    let lastMash = -1;
    const start = playT;
    while (s.phase === 'fight') {
      const tti = timeToImpact(s);
      if (o.skill === 'mash') {
        if (s.runT - lastMash >= 0.15) {
          press(s);
          lastMash = s.runT;
        }
      } else if (o.skill !== 'none') {
        if (tti != null && planned == null) planned = sk.mean + sk.sd * gauss(r);
        if (tti != null && planned != null && tti <= planned) {
          press(s);
          planned = -99; // この攻撃ではもう押さない
        }
        if (tti == null && s.foePhase !== 'impact') planned = null;
      }
      step(s, dt);
      for (const e of drain(s)) {
        if (e.t === 'break' && e.idx === 5 && rep.tableT == null) rep.tableT = playT + s.runT;
        if (e.t === 'over' && e.r.cleared && rep.clearT == null) {
          rep.clearT = playT + s.runT;
          rep.clearRun = run + 1;
        }
      }
    }
    playT += s.runT;
    const buys = shop(s, o.policy ?? 'balanced');
    rep.runs.push({ ...s.last!, playT: start, buys });
    playT += SHOP_SECS;
    if (rep.clearT != null) break;
  }
  return rep;
}

export function median<T>(xs: T[], f: (x: T) => number): number {
  const v = xs.map(f).sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

export { BAL };
