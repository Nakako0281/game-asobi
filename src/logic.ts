// ゲームのルール本体。画面にも音にも依存しない（自動プレイBotからそのまま動かせる）
import {
  BAL,
  LAST_BOSS_STRATUM,
  UpgradeKind,
  bossHp,
  hardness,
  metersFor,
  moneyBetween,
  moneyPerMeter,
  pochiDps,
  pochiTier,
  satoMult,
  toolPower,
  toolTier,
  upgradeCost,
} from './balance';
import { STRATA } from './data/strata';

export type Phase = 'dig' | 'bossIntro' | 'boss' | 'side';

/** 画面・音・Botに伝えるできごと */
export type GameEvent =
  | { t: 'dig'; meters: number; money: number; tap: boolean }
  | { t: 'item'; id: string; name: string; rarity: number; value: number; note: string; first: boolean }
  | { t: 'buy'; kind: UpgradeKind; lv: number; free: boolean }
  | { t: 'tier'; kind: UpgradeKind; tier: number }
  | { t: 'unlock'; kind: UpgradeKind }
  | { t: 'bossIntro'; k: number }
  | { t: 'bossStart'; k: number }
  | { t: 'bossHit'; dmg: number; tap: boolean }
  | { t: 'bossWin'; k: number; reward: number }
  | { t: 'bossLose'; k: number }
  | { t: 'stratum'; k: number }
  | { t: 'clearM0' };

export interface State {
  v: number; // セーブの版
  t: number; // 経過時間（秒）
  seed: number; // 乱数の状態
  depth: number;
  money: number;
  totalEarned: number;
  stratum: number;
  phase: Phase;
  phaseTimer: number;
  bossHp: number;
  bossMax: number;
  bossTime: number;
  bossTries: number;
  side: number; // 横穴の長さ
  toolLv: number;
  pochiLv: number;
  satoLv: number;
  freeToolUsed: boolean;
  pochiUnlocked: boolean;
  satoUnlocked: boolean;
  cleared: boolean;
  income: number; // 稼ぎの速さ（円/秒、移動平均）
  earnAcc: number;
  lastDigT: number;
  itemTimer: number;
  found: Record<string, number>;
  taps: number;
  events: GameEvent[];
}

export const SAVE_VERSION = 1;

export function newState(seed = 12345): State {
  return {
    v: SAVE_VERSION,
    t: 0,
    seed,
    depth: BAL.start.depth,
    money: BAL.start.money,
    totalEarned: 0,
    stratum: 0,
    phase: 'dig',
    phaseTimer: 0,
    bossHp: 0,
    bossMax: 0,
    bossTime: 0,
    bossTries: 0,
    side: 0,
    toolLv: 1,
    pochiLv: 0,
    satoLv: 0,
    freeToolUsed: false,
    pochiUnlocked: false,
    satoUnlocked: false,
    cleared: false,
    income: 0,
    earnAcc: 0,
    lastDigT: -99,
    itemTimer: BAL.items.intervalMin,
    found: {},
    taps: 0,
    events: [],
  };
}

// ---- 乱数（mulberry32。状態をセーブに含めるので再現できる）
function rand(s: State): number {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let x = s.seed;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}

function emit(s: State, e: GameEvent) {
  s.events.push(e);
}

function earn(s: State, base: number) {
  const v = base * satoMult(s.satoLv);
  s.money += v;
  s.totalEarned += v;
  s.earnAcc += v;
  return v;
}

/** 掘る力を加える（タップでもポチでも同じ） */
function applyPower(s: State, power: number, tap: boolean) {
  if (power <= 0) return;
  const k = s.stratum;
  if (s.phase === 'boss') {
    s.bossHp -= power;
    emit(s, { t: 'bossHit', dmg: power, tap });
    if (s.bossHp <= 0) winBoss(s);
    return;
  }
  if (s.phase === 'bossIntro') return;
  if (s.phase === 'side') {
    // 横穴：深さは進まないが、岩盤の手前の土代で稼げる
    const bottom = BAL.strata[k].bottom;
    const m = power / hardness(bottom, k);
    s.side += m;
    const money = earn(s, m * moneyPerMeter(bottom, k));
    s.lastDigT = s.t;
    emit(s, { t: 'dig', meters: m, money, tap });
    return;
  }
  const bottom = BAL.strata[k].bottom;
  let m = metersFor(s.depth, k, power);
  let hitBottom = false;
  if (s.depth + m >= bottom) {
    m = bottom - s.depth;
    hitBottom = true;
  }
  const money = earn(s, moneyBetween(s.depth, k, m));
  s.depth += m;
  s.lastDigT = s.t;
  emit(s, { t: 'dig', meters: m, money, tap });
  if (hitBottom) startBossIntro(s, BAL.boss.introTime);
}

function startBossIntro(s: State, time: number) {
  s.depth = BAL.strata[s.stratum].bottom;
  s.phase = 'bossIntro';
  s.phaseTimer = time;
  emit(s, { t: 'bossIntro', k: s.stratum });
}

function winBoss(s: State) {
  const k = s.stratum;
  const reward = earnFlat(s, Math.max(s.income * BAL.boss.rewardSecs, moneyPerMeter(s.depth, k) * satoMult(s.satoLv) * 5));
  emit(s, { t: 'bossWin', k, reward });
  // 勝ったら必ず「めずらしい」以上の出土品
  spawnItem(s, 1);
  s.stratum++;
  s.phase = 'dig';
  s.side = 0;
  s.bossTries = 0;
  emit(s, { t: 'stratum', k: s.stratum });
  if (k === LAST_BOSS_STRATUM && !s.cleared) {
    s.cleared = true;
    emit(s, { t: 'clearM0' });
  }
}

/** 稼ぎの平均に入れないお金（出土品・ボス報酬）。出土品の価値が雪だるま式に増えないようにする */
function earnFlat(s: State, v: number) {
  s.money += v;
  s.totalEarned += v;
  return v;
}

function spawnItem(s: State, minRarity = 0) {
  const rs = BAL.items.rarities;
  let total = 0;
  for (let i = minRarity; i < rs.length; i++) total += rs[i].weight;
  let r = rand(s) * total;
  let rarity = minRarity;
  for (let i = minRarity; i < rs.length; i++) {
    r -= rs[i].weight;
    if (r <= 0) {
      rarity = i;
      break;
    }
  }
  const list = STRATA[Math.min(s.stratum, STRATA.length - 1)].items;
  let pool = list.filter((it) => it.rarity === rarity);
  while (pool.length === 0 && rarity > 0) {
    rarity--;
    pool = list.filter((it) => it.rarity === rarity);
  }
  const item = pool[Math.floor(rand(s) * pool.length)];
  const k = s.stratum;
  const floor = moneyPerMeter(s.depth, Math.min(k, BAL.strata.length - 1)) * satoMult(s.satoLv) * 0.5;
  const jitter = 1 + BAL.items.jitter * (rand(s) * 2 - 1);
  const value = earnFlat(s, Math.max(s.income, floor) * rs[rarity].secs * jitter);
  const first = !s.found[item.id];
  s.found[item.id] = (s.found[item.id] ?? 0) + 1;
  emit(s, { t: 'item', id: item.id, name: item.name, rarity, value, note: item.note, first });
}

// ---- 公開する操作

/** タップで1回掘る */
export function tap(s: State) {
  s.taps++;
  applyPower(s, toolPower(s.toolLv), true);
}

export function levelOf(s: State, kind: UpgradeKind): number {
  return kind === 'tool' ? s.toolLv : kind === 'pochi' ? s.pochiLv : s.satoLv;
}

export function isUnlocked(s: State, kind: UpgradeKind): boolean {
  return kind === 'tool' || (kind === 'pochi' ? s.pochiUnlocked : s.satoUnlocked);
}

export function costOf(s: State, kind: UpgradeKind): number {
  if (kind === 'tool' && !s.freeToolUsed) return 0;
  return upgradeCost(kind, levelOf(s, kind));
}

export function canBuy(s: State, kind: UpgradeKind): boolean {
  return isUnlocked(s, kind) && s.money >= costOf(s, kind);
}

export function buy(s: State, kind: UpgradeKind): boolean {
  if (!canBuy(s, kind)) return false;
  const cost = costOf(s, kind);
  const free = cost === 0;
  s.money -= cost;
  if (kind === 'tool') {
    const before = toolTier(s.toolLv);
    s.toolLv++;
    s.freeToolUsed = true;
    emit(s, { t: 'buy', kind, lv: s.toolLv, free });
    const after = toolTier(s.toolLv);
    if (after > before) emit(s, { t: 'tier', kind, tier: after });
  } else if (kind === 'pochi') {
    const before = pochiTier(s.pochiLv);
    s.pochiLv++;
    emit(s, { t: 'buy', kind, lv: s.pochiLv, free });
    const after = pochiTier(s.pochiLv);
    if (after > before) emit(s, { t: 'tier', kind, tier: after });
  } else {
    s.satoLv++;
    emit(s, { t: 'buy', kind, lv: s.satoLv, free });
  }
  return true;
}

/** 横穴から岩盤に再挑戦する */
export function challenge(s: State): boolean {
  if (s.phase !== 'side') return false;
  startBossIntro(s, BAL.boss.retryIntro);
  return true;
}

/** 時間を dt 秒すすめる */
export function step(s: State, dt: number) {
  s.t += dt;

  // 解放
  if (!s.pochiUnlocked && s.depth >= BAL.pochi.unlockDepth) {
    s.pochiUnlocked = true;
    emit(s, { t: 'unlock', kind: 'pochi' });
  }
  if (!s.satoUnlocked && s.stratum >= BAL.sato.unlockStratum) {
    s.satoUnlocked = true;
    emit(s, { t: 'unlock', kind: 'sato' });
  }

  // ボスの進行
  if (s.phase === 'bossIntro') {
    s.phaseTimer -= dt;
    if (s.phaseTimer <= 0) {
      s.phase = 'boss';
      s.bossMax = bossHp(s.stratum);
      s.bossHp = s.bossMax;
      s.bossTime = BAL.boss.time;
      s.bossTries++;
      emit(s, { t: 'bossStart', k: s.stratum });
    }
  } else if (s.phase === 'boss') {
    s.bossTime -= dt;
    if (s.bossTime <= 0 && s.bossHp > 0) {
      s.phase = 'side';
      emit(s, { t: 'bossLose', k: s.stratum });
    }
  }

  // ポチ（放置で掘る）
  if (s.pochiLv > 0) applyPower(s, pochiDps(s.pochiLv) * dt, false);

  // 稼ぎの速さ（移動平均）
  const a = 1 - Math.exp(-dt / BAL.incomeTau);
  s.income += (s.earnAcc / dt - s.income) * a;
  s.earnAcc = 0;

  // 出土品：掘っている間だけ、ばらつきのある間隔で出る
  if ((s.phase === 'dig' || s.phase === 'side') && s.t - s.lastDigT < 1) {
    s.itemTimer -= dt;
    if (s.itemTimer <= 0) {
      spawnItem(s);
      s.itemTimer = BAL.items.intervalMin + rand(s) * (BAL.items.intervalMax - BAL.items.intervalMin);
    }
  }
}

/** 現在の深さで、タップ1回で進む深さ（表示用） */
export function metersPerTap(s: State): number {
  const k = s.stratum;
  return toolPower(s.toolLv) / hardness(s.depth, k);
}

/** 現在の深さで、ポチが毎秒進む深さ（表示用） */
export function metersPerSecPochi(s: State, lv = s.pochiLv): number {
  return pochiDps(lv) / hardness(s.depth, s.stratum);
}

/** 自動プレイBotなどで、溜まったできごとを取り出す */
export function drain(s: State): GameEvent[] {
  const ev = s.events;
  s.events = [];
  return ev;
}
