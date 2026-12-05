// 自動プレイBot。ゲーム本体と同じ logic.ts と balance.ts を動かして、体験のタイミングを測る
import { type GiftId, type NoteId, type UpgradeKind, BAL, NOTE_IDS, noteCost, pochiDps, toolPower } from '../src/balance';
import {
  type Meta,
  type State,
  type StudyPoints,
  buy,
  buyNote,
  canBuy,
  challenge,
  collectShiny,
  costOf,
  digSpeed,
  drain,
  feverMult,
  isUnlocked,
  newMeta,
  newState,
  pickGift,
  press,
  step,
  submit,
} from '../src/logic';

export interface BotOptions {
  /** 画面を押している時間の割合（0 = 完全放置、1 = ずっと長押し） */
  press: number;
  /** 何秒まで遊ぶか */
  duration: number;
  seed?: number;
  /** 買えるかを確かめる間隔（人の反応の遅れ） */
  reaction?: number;
  /** 光る何かに気づいて拾う確率 */
  shinyCatch?: number;
  /** 強化を買うか（false = 完全放置で何も買わない） */
  buys?: boolean;
  dt?: number;
  /** ずっと残るもの（2回目以降の夏休みを試すとき） */
  meta?: Meta;
  /** 3体目の岩盤を越えたら終わる */
  stopAtClear?: boolean;
  /** 差し入れの選び方（なければ、押す割合に合ったものを選ぶ） */
  pickGift?: (ids: GiftId[]) => GiftId;
}

/** 押す人は麦茶、押さない人は応援とおやつ、が好き（ふつうの人の選び方のまね） */
export function defaultGiftPick(pressFrac: number): (ids: GiftId[]) => GiftId {
  const pref: GiftId[] =
    pressFrac >= 0.5
      ? ['mugicha', 'oyatsu', 'monosashi', 'mushimegane', 'gunte', 'katori', 'uchiwa', 'ouen']
      : ['ouen', 'oyatsu', 'monosashi', 'mushimegane', 'gunte', 'katori', 'uchiwa', 'mugicha'];
  return (ids) => [...ids].sort((a, b) => pref.indexOf(a) - pref.indexOf(b))[0];
}

export interface BotReport {
  buys: { t: number; kind: UpgradeKind }[];
  unlocks: Partial<Record<UpgradeKind, number>>;
  bosses: { k: number; t: number; win: boolean; attempt: number }[];
  /** 地層 k に入った時刻 */
  strata: number[];
  clearT: number | null;
  endDepth: number;
  items: { t: number; rarity: number }[];
  /** 60秒ごとの強化レベル */
  levels: { t: number; tool: number; pochi: number; sato: number; depth: number }[];
  /** 地層ごとの掘る速さ：入った直後と、岩盤に着いたとき（m/秒） */
  speeds: { k: number; enter: number; boss: number; enterT: number; bossT: number }[];
  shinies: number;
  /** 1秒ごとの「掘った距離の合計」（出土品はこの距離ごとに出る） */
  dug: number[];
  gifts: { t: number; id: GiftId }[];
  /** 終わったときの状態（自由研究を出すのに使う） */
  final: State;
}

const KINDS: UpgradeKind[] = ['tool', 'pochi', 'sato'];

export function runBot(o: BotOptions): BotReport {
  const dt = o.dt ?? 0.05;
  const reaction = o.reaction ?? 0.5;
  const s = newState(o.seed ?? 1, o.meta ?? newMeta());
  const giftPick = o.pickGift ?? defaultGiftPick(o.press);
  const rep: BotReport = { buys: [], unlocks: {}, bosses: [], strata: [0], clearT: null, endDepth: 0, items: [], levels: [], speeds: [], shinies: 0, dug: [], gifts: [], final: null as unknown as State };
  let nextSnap = 0;
  let buyTimer = 0;
  let loseT = 0;
  let buysSinceLose = 0;
  let attempt = 0;
  let shinyRoll = -1;
  // Bot 自身の乱数（テストの結果が毎回同じになるように）
  let bseed = (o.seed ?? 1) * 9301 + 49297;
  const brand = () => ((bseed = (bseed * 233280 + 49297) % 2147483647) / 2147483647);
  // 押している割合で平均した速さ。おにぎり（フィーバー）の分は除く
  const speedAt = () => (digSpeed(s, false) * (1 - o.press) + digSpeed(s, true) * o.press) / feverMult(s);
  rep.speeds.push({ k: 0, enter: speedAt(), boss: 0, enterT: 0, bossT: 0 });

  while (s.t < o.duration && !(o.stopAtClear && rep.clearT != null)) {
    // 10秒のうち press の割合だけ押している
    const want = (s.t % 10) / 10 < o.press;
    if (want !== s.pressing) press(s, want);
    step(s, dt);
    while (rep.dug.length <= s.t) rep.dug.push(s.dug);
    if (s.t >= nextSnap) {
      rep.levels.push({ t: nextSnap, tool: s.toolLv, pochi: s.pochiLv, sato: s.satoLv, depth: s.depth });
      nextSnap += 60;
    }

    buyTimer -= dt;
    if (buyTimer <= 0 && o.buys !== false) {
      buyTimer = reaction;
      // いちばん安く買えるものから買う（人は「買える」が光ったら押す）
      for (let n = 0; n < 50; n++) {
        const opts = KINDS.filter((k) => isUnlocked(s, k) && canBuy(s, k)).sort((a, b) => costOf(s, a) - costOf(s, b));
        if (opts.length === 0) break;
        buy(s, opts[0]);
      }
    }

    if (s.phase === 'side' && (buysSinceLose >= 3 || s.t - loseT >= 40)) challenge(s);

    for (const e of drain(s)) {
      switch (e.t) {
        case 'buy':
          rep.buys.push({ t: s.t, kind: e.kind });
          buysSinceLose++;
          break;
        case 'unlock':
          rep.unlocks[e.kind] = s.t;
          break;
        case 'bossIntro':
          if (s.bossTries === 0) {
            const sp = rep.speeds.find((x) => x.k === e.k);
            if (sp) {
              sp.boss = speedAt();
              sp.bossT = s.t;
            }
          }
          break;
        case 'bossStart':
          attempt++;
          break;
        case 'bossWin':
          rep.bosses.push({ k: e.k, t: s.t, win: true, attempt });
          attempt = 0;
          break;
        case 'bossLose':
          rep.bosses.push({ k: e.k, t: s.t, win: false, attempt });
          loseT = s.t;
          buysSinceLose = 0;
          break;
        case 'stratum':
          rep.strata[e.k] = s.t;
          rep.speeds.push({ k: e.k, enter: speedAt(), boss: 0, enterT: s.t, bossT: 0 });
          break;
        case 'clearM0':
          rep.clearT = s.t;
          break;
        case 'offer': {
          const id = giftPick(e.ids);
          pickGift(s, id);
          rep.gifts.push({ t: s.t, id });
          break;
        }
        case 'item':
          rep.items.push({ t: s.t, rarity: e.rarity });
          break;
        case 'shiny':
          // 気づくまで1〜3秒。気づかないこともある
          shinyRoll = brand() < (o.shinyCatch ?? 0.7) ? s.t + 1 + brand() * 2 : -1;
          break;
      }
    }
    if (shinyRoll > 0 && s.t >= shinyRoll && s.shinyLife > 0) {
      collectShiny(s);
      rep.shinies++;
      shinyRoll = -1;
    }
  }
  rep.endDepth = s.depth;
  rep.final = s;
  return rep;
}

/** 区間 [a, b) の強化の平均間隔（秒）。区間内の強化が2回未満なら Infinity */
export function meanBuyInterval(rep: BotReport, a: number, b: number): number {
  const ts = rep.buys.map((x) => x.t).filter((t) => t >= a && t < b);
  if (ts.length < 2) return Infinity;
  return (ts[ts.length - 1] - ts[0]) / (ts.length - 1);
}

/** 区間 [a, b) の出土品の数（1分あたり） */
export function itemsPerMin(rep: BotReport, a: number, b: number): number {
  return (rep.items.filter((x) => x.t >= a && x.t < b).length / (b - a)) * 60;
}

/** 地層 k の岩盤ボスに、最初の挑戦で勝ったか */
export function firstTryWin(rep: BotReport, k: number): boolean | null {
  const first = rep.bosses.find((b) => b.k === k);
  return first ? first.win && first.attempt === 1 : null;
}

/** 時刻 t（60秒刻み）での、全体の力に占めるポチの割合 */
export function pochiShare(rep: BotReport, t: number, pressFrac: number): number {
  const snap = rep.levels.find((x) => x.t === t);
  if (!snap) return 0;
  const p = pochiDps(snap.pochi);
  const rate = BAL.dig.autoSwing * (1 - pressFrac) + BAL.dig.boostSwing * pressFrac;
  return p / (p + toolPower(snap.tool) * rate);
}

/** プレイヤー層（押している時間の割合のばらつき）。ほぼ放置〜ずっと押す */
export const PLAYER_PRESS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
/** ふつうのプレイヤー */
export const NORMAL_PRESS = 0.5;

/** 地層 k で、岩盤の前の1分に掘れた距離 ÷ 入ってすぐの1分に掘れた距離（出土品の数はこれに比例する） */
export function dugGrowth(r: BotReport, k: number): number {
  const sp = r.speeds.find((x) => x.k === k);
  if (!sp || !sp.bossT) return 0;
  const at = (t: number) => r.dug[Math.min(r.dug.length - 1, Math.max(0, Math.floor(t)))] ?? 0;
  const early = at(sp.enterT + 60) - at(sp.enterT);
  const late = at(sp.bossT) - at(sp.bossT - 60);
  return early > 0 ? late / early : 0;
}

/** 計画ノートの買い方：いちばん安い段から。同じ値段なら好みの順 */
export function spendNotes(s: State, pref: NoteId[]) {
  for (let n = 0; n < 100; n++) {
    const opts = [...NOTE_IDS].sort((a, b) => noteCost(s.meta.note[a]) - noteCost(s.meta.note[b]) || pref.indexOf(a) - pref.indexOf(b));
    if (!buyNote(s, opts[0])) break;
  }
}

export interface CampaignRun {
  report: BotReport;
  points: StudyPoints | null;
}

/** 何回かの夏休み：3体目の岩盤を越えたら自由研究を出して、はなまるでノートを買って、次の夏へ */
export function runCampaign(o: { press: number; runs: number; seed?: number; duration?: number }): CampaignRun[] {
  const meta = newMeta();
  const out: CampaignRun[] = [];
  const pref: NoteId[] = o.press >= 0.5 ? ['arm', 'eye', 'plan', 'lazy'] : ['lazy', 'eye', 'plan', 'arm'];
  for (let i = 0; i < o.runs; i++) {
    const report = runBot({ press: o.press, duration: o.duration ?? 3600, seed: (o.seed ?? 1) + i * 101, meta, stopAtClear: true });
    const points = submit(report.final);
    spendNotes(report.final, pref);
    out.push({ report, points });
  }
  return out;
}
