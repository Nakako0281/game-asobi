// 自動プレイBot。ゲーム本体と同じ logic.ts と balance.ts を動かして、体験のタイミングを測る
import { type UpgradeKind, pochiDps, toolPower } from '../src/balance';
import { buy, canBuy, challenge, costOf, drain, isUnlocked, newState, step, tap } from '../src/logic';

export interface BotOptions {
  /** 1秒あたりのタップ回数 */
  tapRate: number;
  /** 何秒まで遊ぶか */
  duration: number;
  seed?: number;
  /** 買えるかを確かめる間隔（人の反応の遅れ） */
  reaction?: number;
  dt?: number;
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
  /** 時刻ごとの強化レベル（60秒ごと） */
  levels: { t: number; tool: number; pochi: number; sato: number; depth: number }[];
}

const KINDS: UpgradeKind[] = ['tool', 'pochi', 'sato'];

export function runBot(o: BotOptions): BotReport {
  const dt = o.dt ?? 0.05;
  const reaction = o.reaction ?? 0.5;
  const s = newState(o.seed ?? 1);
  const rep: BotReport = { buys: [], unlocks: {}, bosses: [], strata: [0], clearT: null, endDepth: 0, items: [], levels: [] };
  let nextSnap = 0;
  let tapAcc = 0;
  let buyTimer = 0;
  let loseT = 0;
  let buysSinceLose = 0;
  let attempt = 0;

  while (s.t < o.duration) {
    tapAcc += o.tapRate * dt;
    while (tapAcc >= 1) {
      tap(s);
      tapAcc -= 1;
    }
    step(s, dt);
    if (s.t >= nextSnap) {
      rep.levels.push({ t: nextSnap, tool: s.toolLv, pochi: s.pochiLv, sato: s.satoLv, depth: s.depth });
      nextSnap += 60;
    }

    buyTimer -= dt;
    if (buyTimer <= 0) {
      buyTimer = reaction;
      // いちばん安く買えるものから買う（人は「買える」が光ったら押す）
      for (;;) {
        const opts = KINDS.filter((k) => isUnlocked(s, k) && canBuy(s, k)).sort((a, b) => costOf(s, a) - costOf(s, b));
        if (opts.length === 0) break;
        buy(s, opts[0]);
      }
    }

    if (s.phase === 'side' && (buysSinceLose >= 3 || s.t - loseT >= 40)) {
      challenge(s);
    }

    for (const e of drain(s)) {
      switch (e.t) {
        case 'buy':
          rep.buys.push({ t: s.t, kind: e.kind });
          buysSinceLose++;
          break;
        case 'unlock':
          rep.unlocks[e.kind] = s.t;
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
          break;
        case 'clearM0':
          rep.clearT = s.t;
          break;
        case 'item':
          rep.items.push({ t: s.t, rarity: e.rarity });
          break;
      }
    }
  }
  rep.endDepth = s.depth;
  return rep;
}

/** 区間 [a, b) の強化の平均間隔（秒）。区間内の強化が2回未満なら Infinity */
export function meanBuyInterval(rep: BotReport, a: number, b: number): number {
  const ts = rep.buys.map((x) => x.t).filter((t) => t >= a && t < b);
  if (ts.length < 2) return Infinity;
  return (ts[ts.length - 1] - ts[0]) / (ts.length - 1);
}

/** 地層 k の岩盤ボスに、最初の挑戦で勝ったか */
export function firstTryWin(rep: BotReport, k: number): boolean | null {
  const first = rep.bosses.find((b) => b.k === k);
  return first ? first.win && first.attempt === 1 : null;
}

/** 時刻 t（60秒刻み）での、全体の力に占めるポチの割合 */
export function pochiShare(rep: BotReport, t: number, tapRate: number): number {
  const snap = rep.levels.find((x) => x.t === t);
  if (!snap) return 0;
  const p = pochiDps(snap.pochi);
  return p / (p + toolPower(snap.tool) * tapRate);
}

/** プレイヤー層（タップの速さのばらつき）。1秒に2.5〜7回 */
export const PLAYER_TAP_RATES = [2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7];
