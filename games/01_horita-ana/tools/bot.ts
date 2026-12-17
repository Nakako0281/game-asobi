// 自動プレイBot。ゲーム本体と同じ logic.ts と balance.ts を動かして、体験のタイミングを測る
// M3：1日ずつ「掘る（体力が尽きるまで）→ 縁側で買う → 次の日」をくり返す
import { BAL, CHAPTER_BOSSES, FACILITY_IDS, type FacilityId, type UpgradeKind, UPGRADE_KINDS, bottleSecs, facilityIncome, pochiDps, stratumSpan, toolPower } from '../src/balance';
import { type DayResult, type Forecast, type State, build, buy, canBuild, canBuy, collectShiny, costOf, evolve, digSpeed, drain, isDone, facilityCostOf, isUnlocked, newState, predictDay, press, startDay, step } from '../src/logic';

/**
 * 縁側での買い方
 * - smart: 庭の設備は「何晩で元が取れるか」で、穴の強化は「1円あたり、どれがいちばん深さにつながるか」で選ぶ（考えるプレイヤーのまね）
 * - cheapest: 穴も庭も、いちばん安いものから買う（何も考えないプレイヤー）
 * - holeOnly: smart と同じだが、庭には投資しない
 * - toolOnly: 道具だけ買う（1本だけ伸ばすプレイヤー）
 * - bottleFirst: 体力から買う（M3 のプレイテスト①でつらかった買い方）
 * - forecast: 札に出ている「あした 約○m」だけを見て、1円あたりいちばん深くなる札を買う（M4：札の情報だけで選べるか）
 */
// noEvo：考えて買うが、堀田さんの進化だけはしない人（M4.1。進化に意味があるかを測る）
export type Policy = 'smart' | 'cheapest' | 'holeOnly' | 'toolOnly' | 'bottleFirst' | 'forecast' | 'noEvo';
export type Purchase = UpgradeKind | FacilityId | 'evo';
/** smart が庭に投資する条件：この晩数以内に元が取れる */
export const PAYBACK_NIGHTS = 4;

export interface BotOptions {
  /** M6.1：はじめから（2周目）のとき、のこっている図鑑 */
  zukan?: Record<string, number>;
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
  /** 岩盤 k をはじめて割ったら終わる（M4：5 = 6枚目） */
  stopAtBoss?: number;
  dt?: number;
}

export interface DayRec extends DayResult {
  /** その日の朝までに遊んだ時間（掘っていた時間＋縁側の時間） */
  playT: number;
  /** 縁側で買ったもの */
  buys: Purchase[];
  /** その日、地層 k に入った時刻（その日の中の秒） */
  enter: number[];
  shinies: number;
  /** 前の晩に縁側で出ていた「あした 約○m」（はじめての日は null） */
  pred: Forecast | null;
}

export interface BotReport {
  days: DayRec[];
  /** はじめて地層 k の岩盤に着いた日 / 割った日 */
  reachDay: number[];
  breakDay: number[];
  clearDay: number | null;
  /** クリアまでに遊んだ時間（秒。縁側の時間をふくむ） */
  clearT: number | null;
  /** 岩盤 k をはじめて割った時刻（秒。縁側の時間をふくむ） */
  breakT: number[];
  /** はじめて割った日に、岩盤の前に着いてから割るまでの秒数（登場の演出を含む） */
  bossSecs: number[];
  /** 進化した日（M4.1） */
  evoDays: number[];
  /** かけらがそろってから進化するまで待った晩の数（0 = その晩に進化できた） */
  evoWait: number[];
  pochiDay: number | null;
  /** 大物 id を掘り当てた日 */
  foundDay: Partial<Record<FacilityId, number>>;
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
 * 力と体力は「何倍になるか」の log で比べる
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
  }
}

/** 予想を「どれだけ進むか」の1つの数にする（岩盤の前で止まるなら、削れる割合を地層の長さの1割ぶんの深さとして数える） */
export function progressOf(f: Forecast): number {
  return f.depth + (f.bossK != null ? f.frac * stratumSpan(f.bossK) * 0.1 : 0);
}

/** 設備を1つ強くしたとき、何晩で元が取れるか */
export function payback(s: State, id: FacilityId): number {
  const gain = facilityIncome(id, s.garden[id] + 1) - facilityIncome(id, s.garden[id]);
  return facilityCostOf(s, id) / gain;
}

/** 縁側で買う。買ったものを返す */
export function shop(s: State, policy: Policy, pressFrac: number): Purchase[] {
  const out: Purchase[] = [];
  // 進化は掘る力が2倍なので、できる晩は まず進化（どの買い方の人も。noEvo だけはしない）
  if (policy !== 'noEvo') while (evolve(s)) out.push('evo');
  for (let n = 0; n < 300; n++) {
    let pick: Purchase | undefined;
    const hole = UPGRADE_KINDS.filter((k) => canBuy(s, k) && (policy !== 'toolOnly' || k === 'tool'));
    const yard = FACILITY_IDS.filter((id) => canBuild(s, id) && (policy === 'smart' || policy === 'noEvo' || policy === 'cheapest' || policy === 'forecast'));
    if (policy === 'cheapest') {
      const all: { p: Purchase; c: number }[] = [...hole.map((k) => ({ p: k as Purchase, c: costOf(s, k) })), ...yard.map((id) => ({ p: id as Purchase, c: facilityCostOf(s, id) }))];
      pick = all.sort((a, b) => a.c - b.c)[0]?.p;
    } else if (policy === 'bottleFirst') {
      // 体力が買えるなら体力、買えなければ道具（体力が打ち止めになるまで）
      pick = hole.includes('bottle') ? 'bottle' : hole.find((k) => k === 'tool') ?? hole[0];
    } else if (policy === 'forecast') {
      // 札の「あした 約○m」だけを見る人：1円あたり いちばん深くなる札。庭は「毎晩 +○円」で元が取れるなら
      const good = yard.filter((id) => payback(s, id) <= PAYBACK_NIGHTS).sort((a, b) => payback(s, a) - payback(s, b));
      if (good.length) pick = good[0];
      else if (hole.length) {
        const now = progressOf(predictDay(s));
        const score = (k: UpgradeKind) => {
          const c = costOf(s, k);
          return c === 0 ? Infinity : (progressOf(predictDay(s, k)) - now) / c;
        };
        pick = hole.sort((a, b) => score(b) - score(a))[0];
      }
    } else {
      // 早く元が取れる設備があれば先に（先行投資）。なければ穴の強化を「1円あたりの良さ」で
      const good = yard.filter((id) => payback(s, id) <= PAYBACK_NIGHTS).sort((a, b) => payback(s, a) - payback(s, b));
      if (good.length) pick = good[0];
      else if (hole.length) {
        const score = (k: UpgradeKind) => {
          const c = costOf(s, k);
          return c === 0 ? Infinity : upgradeValue(s, k, pressFrac) / c;
        };
        pick = hole.sort((a, b) => score(b) - score(a))[0];
      }
    }
    if (pick == null) break;
    if ((UPGRADE_KINDS as string[]).includes(pick)) buy(s, pick as UpgradeKind);
    else build(s, pick as FacilityId);
    out.push(pick);
  }
  return out;
}

export function runBot(o: BotOptions): BotReport {
  const dt = o.dt ?? 0.05;
  const policy = o.policy ?? 'smart';
  const maxDays = o.maxDays ?? 80;
  const s = newState(o.seed ?? 1);
  if (o.zukan) s.zukan = { ...o.zukan };
  const rep: BotReport = { days: [], reachDay: [], breakDay: [], clearDay: null, clearT: null, breakT: [], bossSecs: [], evoDays: [], evoWait: [], pochiDay: null, foundDay: {}, final: s };
  let readySince: number | null = null;
  // Bot 自身の乱数（テストの結果が毎回同じになるように）
  let bseed = (o.seed ?? 1) * 9301 + 49297;
  const brand = () => (bseed = (bseed * 233280 + 49297) % 2147483647) / 2147483647;
  let playT = 0;
  let pred: Forecast | null = null;

  while (s.day <= maxDays) {
    const enter = [0];
    let shinies = 0;
    let shinyAt = -1;
    let introT = 0;
    while (s.phase !== 'rest') {
      // 10秒のうち press の割合だけ押している
      const want = (s.dayT % 10) / 10 < o.press;
      if (want !== s.pressing) press(s, want);
      step(s, dt);
      for (const e of drain(s)) {
        if (e.t === 'bossIntro') introT = s.dayT;
        if (e.t === 'bossIntro' && e.first && rep.reachDay[e.k] == null) rep.reachDay[e.k] = s.day;
        if (e.t === 'bossWin' && e.first) {
          rep.breakDay[e.k] = s.day;
          rep.breakT[e.k] = playT + s.dayT;
          rep.bossSecs[e.k] = s.dayT - introT;
        }
        if (e.t === 'stratum') enter[e.k] = s.dayT;
        if (e.t === 'clear' && e.k === CHAPTER_BOSSES[0]) {
          rep.clearDay = s.day;
          rep.clearT = playT + s.dayT;
        }
        if (e.t === 'shiny') shinyAt = brand() < (o.shinyCatch ?? 0.7) ? s.dayT + 1 + brand() * 2 : -1;
        if (e.t === 'unlock' && e.kind === 'pochi') rep.pochiDay = s.day + 1;
        if (e.t === 'discover') rep.foundDay[e.id] = s.day;
        if (e.t === 'dayEnd') {
          playT += e.r.secs;
          rep.days.push({ ...e.r, playT: playT - e.r.secs, buys: [], enter, shinies, pred });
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
    if (readySince == null && s.kakera >= BAL.evo.need) readySince = s.day;
    today.buys = shop(s, policy, o.press);
    if (today.buys.includes('evo')) {
      rep.evoDays.push(s.day);
      if (readySince != null) rep.evoWait.push(s.day - readySince);
      readySince = s.kakera >= BAL.evo.need ? s.day : null;
    }
    pred = predictDay(s);
    drain(s);
    playT += SHOP_SECS;
    if (o.stopAtClear && rep.clearDay != null) break;
    if (o.stopAtBoss != null && rep.breakDay[o.stopAtBoss] != null) break;
    // 月に着いたら おしまい（M6：次の日は来ない）
    if (isDone(s)) break;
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
