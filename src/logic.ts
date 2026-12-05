// ゲームのルール本体。画面にも音にも依存しない（自動プレイBotからそのまま動かせる）
import {
  BAL,
  LAST_BOSS_STRATUM,
  UpgradeKind,
  bossHp,
  hardness,
  itemSpacingMean,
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
export type ShinyKind = 'money' | 'fever' | 'map';

/** 画面・音・Botに伝えるできごと */
export type GameEvent =
  | { t: 'swing'; boost: boolean }
  | { t: 'dig'; meters: number; money: number; src: 'hero' | 'pochi' }
  | { t: 'item'; id: string; name: string; rarity: number; value: number; note: string; first: boolean }
  | { t: 'buy'; kind: UpgradeKind; lv: number; free: boolean }
  | { t: 'tier'; kind: UpgradeKind; tier: number }
  | { t: 'unlock'; kind: UpgradeKind }
  | { t: 'bossIntro'; k: number }
  | { t: 'bossStart'; k: number }
  | { t: 'bossHit'; dmg: number; src: 'hero' | 'pochi' }
  | { t: 'bossWin'; k: number; reward: number }
  | { t: 'bossLose'; k: number }
  | { t: 'stratum'; k: number }
  | { t: 'shiny' }
  | { t: 'shinyGone' }
  | { t: 'shinyGot'; kind: ShinyKind; value: number }
  | { t: 'feverEnd' }
  | { t: 'clearM0' };

export interface State {
  v: number; // セーブの版
  t: number; // 経過時間（秒）
  seed: number; // 乱数の状態
  depth: number;
  dug: number; // これまでに掘った距離の合計（横穴も含む）。出土品はこれで出る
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
  pressing: boolean; // 画面を押している（ふんばり）
  boostUntil: number;
  swingAcc: number;
  lastSwing: number;
  nextItems: number[]; // 次の出土品が出る dug の値（近い順に3つ。画面に「埋まっている何か」として見せる）
  mapItems: number; // 宝の地図：あと何個「めずらしい」以上が確定か
  shinyTimer: number;
  shinyLife: number; // >0 のとき光る何かが出ている
  feverT: number;
  found: Record<string, number>;
  swings: number;
  savedAt: number; // セーブした時刻（ミリ秒）。留守の計算に使う
  events: GameEvent[];
}

export const SAVE_VERSION = 2;

export function newState(seed = 12345): State {
  const s: State = {
    v: SAVE_VERSION,
    t: 0,
    seed,
    depth: BAL.start.depth,
    dug: 0,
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
    pressing: false,
    boostUntil: 0,
    swingAcc: 0,
    lastSwing: -99,
    nextItems: [],
    mapItems: 0,
    shinyTimer: BAL.shiny.intervalMin,
    shinyLife: 0,
    feverT: 0,
    found: {},
    swings: 0,
    savedAt: 0,
    events: [],
  };
  // 最初の出土品はすぐ近くに（進捗付与効果：始めてすぐ、何かが見えている）
  s.nextItems = [BAL.items.first];
  fillItems(s);
  return s;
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

function fillItems(s: State) {
  const k = Math.min(s.stratum, BAL.strata.length - 1);
  const st = BAL.strata[k];
  const span = isFinite(st.bottom) ? st.bottom - st.top : 200;
  const [a, b] = BAL.items.spacing;
  while (s.nextItems.length < 3) {
    const last = s.nextItems.length ? s.nextItems[s.nextItems.length - 1] : s.dug;
    s.nextItems.push(last + span * (a + rand(s) * (b - a)));
  }
}

function earn(s: State, base: number) {
  const v = base * satoMult(s.satoLv);
  s.money += v;
  s.totalEarned += v;
  s.earnAcc += v;
  return v;
}

/** 稼ぎの平均に入れないお金（出土品・ボス報酬・へそくり） */
function earnFlat(s: State, v: number) {
  s.money += v;
  s.totalEarned += v;
  return v;
}

export function feverMult(s: State) {
  return s.feverT > 0 ? BAL.shiny.feverMult : 1;
}

/** 掘る力を加える（堀田さんでもポチでも同じ） */
function applyPower(s: State, power: number, src: 'hero' | 'pochi') {
  if (power <= 0) return;
  power *= feverMult(s);
  const k = s.stratum;
  if (s.phase === 'boss') {
    s.bossHp -= power;
    emit(s, { t: 'bossHit', dmg: power, src });
    if (s.bossHp <= 0) winBoss(s);
    return;
  }
  if (s.phase === 'bossIntro') return;
  const bottom = BAL.strata[k].bottom;
  if (s.phase === 'side') {
    // 横穴：深さは進まないが、岩盤の手前の土代と出土品で稼げる
    const m = power / hardness(bottom, k);
    s.side += m;
    const money = earn(s, m * moneyPerMeter(bottom, k));
    emit(s, { t: 'dig', meters: m, money, src });
    advanceDug(s, m);
    return;
  }
  let m = metersFor(s.depth, k, power);
  let hitBottom = false;
  if (s.depth + m >= bottom) {
    m = bottom - s.depth;
    hitBottom = true;
  }
  const money = earn(s, moneyBetween(s.depth, k, m));
  s.depth += m;
  emit(s, { t: 'dig', meters: m, money, src });
  advanceDug(s, m);
  if (hitBottom) startBossIntro(s, BAL.boss.introTime);
}

function advanceDug(s: State, m: number) {
  s.dug += m;
  let n = 0;
  while (s.nextItems.length && s.dug >= s.nextItems[0]) {
    s.nextItems.shift();
    spawnItem(s, s.mapItems > 0 ? 1 : 0);
    if (s.mapItems > 0) s.mapItems--;
    // 一度に出るのは最大3個（それ以上の分は飛ばす。画面があふれないように）
    if (++n >= 3) {
      s.nextItems = [];
      fillItems(s);
      break;
    }
    fillItems(s);
  }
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
  s.bossHp = 0;
  // 次の地層の出土品の間隔にそろえ直す
  s.nextItems = [s.dug + 0.3];
  fillItems(s);
  emit(s, { t: 'stratum', k: s.stratum });
  if (k === LAST_BOSS_STRATUM && !s.cleared) {
    s.cleared = true;
    emit(s, { t: 'clearM0' });
  }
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
  const k = Math.min(s.stratum, STRATA.length - 1);
  const list = STRATA[k].items;
  let pool = list.filter((it) => it.rarity === rarity);
  while (pool.length === 0 && rarity > 0) {
    rarity--;
    pool = list.filter((it) => it.rarity === rarity);
  }
  const item = pool[Math.floor(rand(s) * pool.length)];
  const jitter = 1 + BAL.items.jitter * (rand(s) * 2 - 1);
  const base = moneyPerMeter(s.depth, Math.min(s.stratum, BAL.strata.length - 1)) * itemSpacingMean(k) * satoMult(s.satoLv);
  const value = earnFlat(s, base * rs[rarity].value * jitter);
  const first = !s.found[item.id];
  s.found[item.id] = (s.found[item.id] ?? 0) + 1;
  emit(s, { t: 'item', id: item.id, name: item.name, rarity, value, note: item.note, first });
}

function swing(s: State, boost: boolean) {
  s.swings++;
  s.lastSwing = s.t;
  emit(s, { t: 'swing', boost });
  applyPower(s, toolPower(s.toolLv), 'hero');
}

// ---- 公開する操作

/** 押しはじめ / はなした。押している間は「ふんばり」で速く掘る */
export function press(s: State, on: boolean) {
  s.pressing = on;
  if (on) {
    s.boostUntil = s.t + BAL.dig.tapGrace;
    // 押した瞬間にすぐ1振り（ただし、ふんばりの速さを超えない）
    if (s.t - s.lastSwing >= 1 / BAL.dig.boostSwing) {
      swing(s, true);
      s.swingAcc = 0;
    }
  }
}

/** 軽くタップ（押してすぐ離す） */
export function tap(s: State) {
  press(s, true);
  press(s, false);
}

/** いま1秒に何回振るか */
export function swingRate(s: State): number {
  return s.pressing || s.t < s.boostUntil ? BAL.dig.boostSwing : BAL.dig.autoSwing;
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
  const c = costOf(s, kind);
  return isUnlocked(s, kind) && isFinite(c) && s.money >= c;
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

/** 光る何かを拾う。中身はひらくまでわからない */
export function collectShiny(s: State): ShinyKind | null {
  if (s.shinyLife <= 0) return null;
  s.shinyLife = 0;
  const w = BAL.shiny.weights;
  let r = rand(s) * (w[0] + w[1] + w[2]);
  let kind: ShinyKind = 'money';
  if ((r -= w[0]) > 0) kind = (r -= w[1]) > 0 ? 'map' : 'fever';
  let value = 0;
  if (kind === 'money') {
    const k = Math.min(s.stratum, BAL.strata.length - 1);
    const floor = moneyPerMeter(s.depth, k) * itemSpacingMean(k) * satoMult(s.satoLv) * 5;
    value = earnFlat(s, Math.max(s.income * BAL.shiny.moneySecs, floor));
  } else if (kind === 'fever') {
    s.feverT = BAL.shiny.feverTime;
    value = BAL.shiny.feverTime;
  } else {
    s.mapItems += BAL.shiny.mapItems;
    value = BAL.shiny.mapItems;
  }
  emit(s, { t: 'shinyGot', kind, value });
  return kind;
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
      // 再挑戦では、前に削った分（ヒビ）が残っている。負けても進んでいる（失敗しても何も失わない、さらに一歩進む）
      if (s.bossTries === 0 || s.bossHp <= 0) {
        s.bossMax = bossHp(s.stratum);
        s.bossHp = s.bossMax;
      }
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

  // 堀田さん：放っておいても掘る。押している間は速い
  s.swingAcc += swingRate(s) * dt;
  while (s.swingAcc >= 1) {
    s.swingAcc -= 1;
    swing(s, swingRate(s) > BAL.dig.autoSwing);
  }

  // ポチ
  if (s.pochiLv > 0) applyPower(s, pochiDps(s.pochiLv) * dt, 'pochi');

  // フィーバー（おにぎり）
  if (s.feverT > 0) {
    s.feverT -= dt;
    if (s.feverT <= 0) emit(s, { t: 'feverEnd' });
  }

  // 光る何か
  if (s.shinyLife > 0) {
    s.shinyLife -= dt;
    if (s.shinyLife <= 0) emit(s, { t: 'shinyGone' });
  } else if (s.phase === 'dig' || s.phase === 'side') {
    s.shinyTimer -= dt;
    if (s.shinyTimer <= 0) {
      s.shinyLife = BAL.shiny.life;
      s.shinyTimer = BAL.shiny.intervalMin + rand(s) * (BAL.shiny.intervalMax - BAL.shiny.intervalMin);
      emit(s, { t: 'shiny' });
    }
  }

  // 稼ぎの速さ（移動平均）
  const a = 1 - Math.exp(-dt / BAL.incomeTau);
  s.income += (s.earnAcc / dt - s.income) * a;
  s.earnAcc = 0;
}

export interface AwayResult {
  secs: number;
  meters: number;
  money: number;
  items: number;
  rare: number;
}

/** 留守のあいだの進み（押していない状態で、まとめて進める） */
export function simulateAway(s: State, secs: number): AwayResult | null {
  secs = Math.min(secs, BAL.away.maxSecs);
  if (secs < BAL.away.minSecs) return null;
  const r: AwayResult = { secs, meters: 0, money: 0, items: 0, rare: 0 };
  const money0 = s.money;
  const depth0 = s.depth;
  s.pressing = false;
  s.boostUntil = 0;
  const dt = secs > 3600 ? 2 : 1;
  for (let t = 0; t < secs; t += dt) {
    step(s, dt);
    s.shinyLife = 0; // 留守のあいだは拾えない
    for (const e of s.events) {
      if (e.t === 'item') {
        r.items++;
        if (e.rarity >= 2) r.rare++;
      }
    }
    s.events = [];
  }
  r.money = s.money - money0;
  r.meters = s.depth - depth0; // 横穴の分は深さに入れない
  return r;
}

/** いまの掘る速さ（m/秒）。boost=true で「押しているとき」 */
export function digSpeed(s: State, boost = s.pressing): number {
  const h = hardness(s.depth, s.stratum);
  const rate = boost ? BAL.dig.boostSwing : BAL.dig.autoSwing;
  return ((rate * toolPower(s.toolLv) + pochiDps(s.pochiLv)) * feverMult(s)) / h;
}

/** 1振りで進む深さ（表示用） */
export function metersPerSwing(s: State): number {
  return toolPower(s.toolLv) / hardness(s.depth, s.stratum);
}

/** ポチが毎秒進む深さ（表示用） */
export function metersPerSecPochi(s: State, lv = s.pochiLv): number {
  return pochiDps(lv) / hardness(s.depth, s.stratum);
}

/** 自動プレイBotなどで、溜まったできごとを取り出す */
export function drain(s: State): GameEvent[] {
  const ev = s.events;
  s.events = [];
  return ev;
}
