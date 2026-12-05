// 自動プレイBot。ゲーム本体と同じ logic.ts と balance.ts を動かして、体験のタイミングを測る
// M3：1日ずつ「掘る（体力が尽きるまで）→ 縁側で買う → 次の日」をくり返す
import { BAL, type UpgradeKind, UPGRADE_KINDS, bottleSecs, pochiDps, satoMult, toolPower } from '../src/balance';
import { type DayResult, type State, buy, canBuy, collectShiny, costOf, digSpeed, drain, isUnlocked, newState, press, startDay, step } from '../src/logic';

/**
 * 縁側での買い方
 * - smart: 「1円あたり、どれがいちばん深さにつながるか」を考えて買う（考えるプレイヤーのまね）
 * - cheapest: いちばん安いものから買う（何も考えないプレイヤー）
 * - toolOnly: 道具だけ買う（1本だけ伸ばすプレイヤー）
 */
export type Policy = 'smart' | 'cheapest' | 'toolOnly';

export interface BotOptions {
  /** 画面を押している時間の割合（0 = 完全放置、1 = ずっと長押し） */
  press: number;
  policy?: Policy;
  /** 何日まで遊ぶか */
  maxDays?: number;
  seed?: number;
  /** 光る何かに気づいて拾う確率 */
  shinyCatch?: number;
  /** 3体目の岩盤をはじめて割ったら終わる */
  stopAtClear?: boolean;
  dt?: number;
}

export interface DayRec extends DayResult {
  /** その日の朝までに遊んだ時間（掘っていた時間＋縁側の時間） */
  playT: number;
  /** 縁側で買ったもの */
  buys: UpgradeKind[];
  /** その日、地層 k に入った時刻（その日の中の秒） */
  enter: number[];
  shinies: number;
}

export interface BotReport {
  days: DayRec[];
  /** はじめて地層 k の岩盤に着いた日 / 割った日 */
  reachDay: number[];
  breakDay: number[];
  clearDay: number | null;
  /** クリアまでに遊んだ時間（秒。縁側の時間をふくむ） */
  clearT: number | null;
  pochiDay: number | null;
  final: State;
}

/** 縁側で1日にかける時間（秒）。人が結果を見て、強化を選ぶ時間 */
export const SHOP_SECS = 10;

/** 押している割合での、1秒あたりの力（堀田さん＋ポチ） */
function powerRate(tool: number, pochi: number, pressFrac: number) {
  const rate = BAL.dig.autoSwing * (1 - pressFrac) + BAL.dig.boostSwing * pressFrac;
  return toolPower(tool) * rate + pochiDps(pochi);
}

/**
 * 1円あたりの「良さ」。深さはおよそ log(力 × 体力) で決まる（硬さが指数的に増えるため）ので、
 * 力と体力は「何倍になるか」の log で比べる。手みやげ（売値）は深さには直接効かないので少し割り引く
 */
export function upgradeValue(s: State, kind: UpgradeKind, pressFrac: number): number {
  const P = powerRate(s.toolLv, s.pochiLv, pressFrac);
  switch (kind) {
    case 'tool':
      return Math.log(powerRate(s.toolLv + 1, s.pochiLv, pressFrac) / P);
    case 'pochi':
      return Math.log(powerRate(s.toolLv, s.pochiLv + 1, pressFrac) / P);
    case 'bottle':
      return Math.log(bottleSecs(s.bottleLv + 1) / bottleSecs(s.bottleLv));
    case 'sato':
      return 0.5 * Math.log(satoMult(s.satoLv + 1) / satoMult(s.satoLv));
  }
}

/** 縁側で買う。買ったものを返す */
export function shop(s: State, policy: Policy, pressFrac: number): UpgradeKind[] {
  const out: UpgradeKind[] = [];
  for (let n = 0; n < 200; n++) {
    let opts = UPGRADE_KINDS.filter((k) => canBuy(s, k));
    if (policy === 'toolOnly') opts = opts.filter((k) => k === 'tool');
    if (opts.length === 0) break;
    let pick: UpgradeKind;
    if (policy === 'smart') {
      const score = (k: UpgradeKind) => {
        const c = costOf(s, k);
        return c === 0 ? Infinity : upgradeValue(s, k, pressFrac) / c;
      };
      pick = opts.sort((a, b) => score(b) - score(a))[0];
    } else pick = opts.sort((a, b) => costOf(s, a) - costOf(s, b))[0];
    buy(s, pick);
    out.push(pick);
  }
  return out;
}

export function runBot(o: BotOptions): BotReport {
  const dt = o.dt ?? 0.05;
  const policy = o.policy ?? 'smart';
  const maxDays = o.maxDays ?? 80;
  const s = newState(o.seed ?? 1);
  const rep: BotReport = { days: [], reachDay: [], breakDay: [], clearDay: null, clearT: null, pochiDay: null, final: s };
  // Bot 自身の乱数（テストの結果が毎回同じになるように）
  let bseed = (o.seed ?? 1) * 9301 + 49297;
  const brand = () => (bseed = (bseed * 233280 + 49297) % 2147483647) / 2147483647;
  let playT = 0;

  while (s.day <= maxDays) {
    const enter = [0];
    let shinies = 0;
    let shinyAt = -1;
    while (s.phase !== 'rest') {
      // 10秒のうち press の割合だけ押している
      const want = (s.dayT % 10) / 10 < o.press;
      if (want !== s.pressing) press(s, want);
      step(s, dt);
      for (const e of drain(s)) {
        if (e.t === 'bossIntro' && e.first && rep.reachDay[e.k] == null) rep.reachDay[e.k] = s.day;
        if (e.t === 'bossWin' && e.first) rep.breakDay[e.k] = s.day;
        if (e.t === 'stratum') enter[e.k] = s.dayT;
        if (e.t === 'clear') {
          rep.clearDay = s.day;
          rep.clearT = playT + s.dayT;
        }
        if (e.t === 'shiny') shinyAt = brand() < (o.shinyCatch ?? 0.7) ? s.dayT + 1 + brand() * 2 : -1;
        if (e.t === 'unlock' && e.kind === 'pochi') rep.pochiDay = s.day + 1;
        if (e.t === 'dayEnd') {
          playT += e.r.secs;
          rep.days.push({ ...e.r, playT: playT - e.r.secs, buys: [], enter, shinies });
        }
      }
      if (shinyAt > 0 && s.dayT >= shinyAt && s.shinyLife > 0) {
        collectShiny(s);
        shinies++;
        shinyAt = -1;
      }
    }
    const today = rep.days[rep.days.length - 1];
    today.shinies = shinies;
    today.buys = shop(s, policy, o.press);
    drain(s);
    playT += SHOP_SECS;
    if (o.stopAtClear && rep.clearDay != null) break;
    startDay(s);
    drain(s);
  }
  return rep;
}

/** 掘っているあいだの出土品の数（1分あたり）。最初の n 日 */
export function itemsPerMin(rep: BotReport, n = rep.days.length): number {
  const ds = rep.days.slice(0, n);
  const secs = ds.reduce((a, d) => a + d.secs, 0);
  return (ds.reduce((a, d) => a + d.items, 0) / secs) * 60;
}

/** プレイヤー層（押している時間の割合のばらつき）。ほぼ放置〜ずっと押す */
export const PLAYER_PRESS = [0, 0.2, 0.4, 0.6, 0.8, 1];
/** ふつうのプレイヤー */
export const NORMAL_PRESS = 0.5;

/** 3つの値のまん中 */
export function median<T>(xs: T[], f: (x: T) => number): number {
  const v = xs.map(f).sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

export { digSpeed, isUnlocked };
