// ゲームのルール本体。画面にも音にも依存しない（自動プレイBotからそのまま動かせる）
//
// M4：地層を7つに（縄文に岩盤、恐竜・地底湖・地底人の町）。出土品は先の10個まで見え、中身の格（めずらしさ）も先に決まっている。
//     通りすぎた地層では出土品がまばら。縁側の札に「あした どこまで掘れそうか」を出す（predictDay）
//
// M3：1日 = 1回の挑戦（docs/02_concept_horita.md「M3」）
//   朝、地表から掘りはじめる → 体力（水筒）が毎秒減る → 0になったら その日はおしまい
//   → 縁側で強化を買う（お金・強化・図鑑・最高記録は残る）→ 次の日、また地表から（穴は町内会が埋め戻す）
//   決まった深さに「大物」が埋まっていて、掘り当てると庭に設備を建てられる（毎晩お金が入る。家も増築される）
import {
  BAL,
  FACILITY_IDS,
  type FacilityId,
  BOSS_COUNT,
  CHAPTER_BOSSES,
  LAST_BOSS,
  type UpgradeKind,
  emptyGarden,
  facilityCost,
  facilityIncome,
  facilityTier,
  bossHp,
  bottleSecs,
  bottleTier,
  hardness,
  itemSpacingMean,
  metersFor,
  moneyBetween,
  moneyPerMeter,
  pochiDps,
  pochiTier,
  stratumSpan,
  toolPower,
  toolTier,
  upgradeCost,
  evoMult,
  evoPrice,
  kakeraDepth,
  kakeraStratum,
  MOON_IDS,
  type MoonId,
  emptyMoon,
  moonCost,
  moonIncome,
} from './balance';
import { STRATA } from './data/strata';

/** dig: 掘っている / bossIntro: 岩盤に当たった（体力は減らない） / boss: 岩盤を割っている / rest: その日はおしまい（縁側） */
export type Phase = 'dig' | 'bossIntro' | 'boss' | 'rest';
export type ShinyKind = 'onigiri' | 'money' | 'map';

/** その日の結果 */
export interface DayResult {
  day: number;
  depth: number;
  /** 岩盤の前で終わったとき、その地層の番号と、削った割合（0〜1） */
  bossK: number | null;
  bossFrac: number;
  /** 最高記録を更新したか（深さ、または同じ岩盤をきのうより多く削った） */
  newBest: boolean;
  /** その日の前の最高記録 */
  prevBest: number;
  prevBossFrac: number;
  earned: number;
  items: number;
  fresh: number; // 図鑑に初めて載った数
  broke: number[]; // その日に割った岩盤
  secs: number; // その日、掘っていた時間
  garden: number; // その夜、庭の設備から入ったお金
  moon?: number; // M6.1：その夜、月の設備から入ったお金
  /** その日に岩盤を割った時刻と、はじめて割った日の時刻（強くなった実感：「はじめて 58秒 → 今日 3秒」） */
  laps: { k: number; now: number; first: number }[];
  /** その日に振った回数（あしたの予想に、その人の押し方を使う） */
  swings: number;
}

/** 地中で待っている出土品：掘った距離 at に着くと出る。r は中身の格（0 ふつう 〜 3 でんせつ）。先に決まっていて、画面に見える */
export interface Buried {
  at: number;
  r: number;
}

/** 画面・音・Botに伝えるできごと */
export type GameEvent =
  | { t: 'swing'; boost: boolean }
  | { t: 'dig'; meters: number; money: number; src: 'hero' | 'pochi' }
  | { t: 'item'; id: string; name: string; rarity: number; value: number; note: string; first: boolean }
  | { t: 'buy'; kind: UpgradeKind; lv: number; free: boolean }
  | { t: 'tier'; kind: UpgradeKind; tier: number }
  | { t: 'unlock'; kind: UpgradeKind }
  | { t: 'bossIntro'; k: number; first: boolean }
  | { t: 'bossStart'; k: number }
  | { t: 'bossHit'; dmg: number; src: 'hero' | 'pochi' }
  | { t: 'bossWin'; k: number; reward: number; first: boolean }
  | { t: 'stratum'; k: number; first: boolean }
  | { t: 'passBest' } // 最高記録を越えた（その日の中で1回）
  | { t: 'tired' } // 体力が残り少ない
  | { t: 'dayEnd'; r: DayResult }
  | { t: 'dayStart'; day: number }
  | { t: 'shiny' }
  | { t: 'shinyGone' }
  | { t: 'shinyGot'; kind: ShinyKind; value: number }
  | { t: 'set'; k: number }
  | { t: 'discover'; id: FacilityId } // 大物を掘り当てた（はじめて）
  | { t: 'build'; id: FacilityId; lv: number }
  | { t: 'clear'; k: number } // 区切りの岩盤（CHAPTER_BOSSES）を はじめて割った
  | { t: 'moon' } // さいごの岩盤（月の地面）を その周で はじめて割った。エンディング（M6）
  | { t: 'moonAgain' } // 月に着いたあと 続けていて、また月に着いた。その日は ここまで（M6.1）
  | { t: 'moonBuild'; id: MoonId; lv: number } // 月の設備を建てた・大きくした（M6.1）
  | { t: 'moonTown' } // 月の設備が ぜんぶ いちばん上の段になった（月に 町が できた）
  | { t: 'kakera'; n: number; k: number } // 光るかけらを見つけた（n = 手もちの数、k = 地層）
  | { t: 'evo'; evo: number }; // 堀田さんが進化した

export interface State {
  v: number; // セーブの版
  t: number; // 掘っていた時間の合計（秒）
  seed: number; // 乱数の状態

  // ---- ずっと残るもの
  day: number; // 何日目か（1から）
  money: number;
  totalEarned: number;
  toolLv: number;
  bottleLv: number;
  pochiLv: number;
  freeToolUsed: boolean;
  pochiUnlocked: boolean;
  garden: Record<FacilityId, number>; // 庭の設備の Lv（0 = まだ建てていない）
  found: FacilityId[]; // 掘り当てた大物
  passRecord: number[]; // 岩盤 k をはじめて割った日の、その日の時刻
  broken: number; // これまでに割ったことのある岩盤の数（地層 0..broken-1 の岩盤）
  cleared: boolean;
  best: number; // 最高記録（深さ）
  bestBossFrac: number; // 最高記録が岩盤の前のとき、削った割合
  zukan: Record<string, number>; // 図鑑（出土品の id → 見つけた数）
  last: DayResult | null; // きのう（いちばん最近の日）の結果
  evo: number; // 堀田さんの進化の回数（M4.1）
  kakera: number; // 手もちの光るかけら
  kakeraGot: number; // これまでに見つけた光るかけらの数（次は kakeraDepth(kakeraGot) にある）
  going: boolean; // M6.1：月に着いたあと「このまま 続ける」を選んだ（いつもの1日にもどる）
  moons: number; // M6.1：月に着いた回数（周ごとに1回。「はじめから」でも のこる）
  goal: { day: number; t: number } | null; // M6.1：この周で月に着いた日と、そのときの掘っていた時間（続けても 記録は かわらない）
  moonLv: Record<MoonId, number>; // M6.1：月の設備の段（月に建っているので「はじめから」でも のこる）

  // ---- その日だけのもの
  phase: Phase;
  phaseTimer: number;
  depth: number;
  stratum: number;
  stamina: number;
  staminaMax: number;
  bossHp: number;
  bossMax: number;
  dug: number; // その日に掘った距離の合計。出土品はこれで出る
  todayEarned: number;
  todayItems: number;
  todayFresh: number;
  todayBroke: number[];
  todayLaps: { k: number; now: number; first: number }[];
  dayT: number; // その日に掘っている時間
  passedBest: boolean;
  tiredSaid: boolean;
  income: number; // 稼ぎの速さ（円/秒、移動平均。表示用）
  earnAcc: number;
  pressing: boolean; // 画面を押している（ふんばり）
  boostUntil: number;
  swingAcc: number;
  lastSwing: number;
  /** M5.1：前の出土品が出た時刻（その日の秒）と、出土品の価値として払いおわった距離（いちばん下の地層。出土品の底に使う） */
  itemT: number;
  itemDug: number;
  nextItems: Buried[]; // 次の出土品（近い順に BAL.items.ahead 個。画面に「埋まっている何か」として見せる）
  mapItems: number; // M3 の名残（使わない。M4 から宝の地図は、先に見えている出土品の格を上げる）
  todaySwings: number;
  shinyTimer: number;
  shinyLife: number; // >0 のとき光る何かが出ている
  swings: number;
  savedAt: number;
  events: GameEvent[];
}

export const SAVE_VERSION = 11;

export function newState(seed = 12345): State {
  const s: State = {
    v: SAVE_VERSION,
    t: 0,
    seed,
    day: 0,
    money: BAL.start.money,
    totalEarned: 0,
    toolLv: 1,
    bottleLv: 0,
    pochiLv: 0,
    freeToolUsed: false,
    pochiUnlocked: false,
    garden: emptyGarden(),
    found: [],
    passRecord: [],
    broken: 0,
    cleared: false,
    best: 0,
    bestBossFrac: 0,
    zukan: {},
    last: null,
    evo: 0,
    kakera: 0,
    kakeraGot: 0,
    going: false,
    moons: 0,
    goal: null,
    moonLv: emptyMoon(),
    phase: 'rest',
    phaseTimer: 0,
    depth: 0,
    stratum: 0,
    stamina: 0,
    staminaMax: 0,
    bossHp: 0,
    bossMax: 0,
    dug: 0,
    todayEarned: 0,
    todayItems: 0,
    todayFresh: 0,
    todayBroke: [],
    todayLaps: [],
    dayT: 0,
    passedBest: false,
    tiredSaid: false,
    income: 0,
    earnAcc: 0,
    pressing: false,
    boostUntil: 0,
    swingAcc: 0,
    lastSwing: -99,
    itemT: 0,
    itemDug: 0,
    nextItems: [],
    mapItems: 0,
    todaySwings: 0,
    shinyTimer: 0,
    shinyLife: 0,
    swings: 0,
    savedAt: 0,
    events: [],
  };
  startDay(s);
  return s;
}

/** 古いセーブを今の形にする。M3（v4）はそのまま引き継ぐ。M1・M2 は図鑑だけ（遊び方が変わったので、強化は最初から）。読めなければ null */
export function migrate(raw: Record<string, unknown>): State | null {
  if (raw.v === SAVE_VERSION) return raw as unknown as State;
  if (raw.v === 10) return fromM61(raw as unknown as State);
  if (raw.v === 9) return fromM61(fromM6(raw as unknown as State));
  if (raw.v === 8) return fromM61(fromM6(fromM51(raw as unknown as State)));
  if (raw.v === 7) return fromM61(fromM6(fromM51(fromM5(raw as unknown as State))));
  if (raw.v === 6) return fromM61(fromM6(fromM51(fromM5(fromM41(raw as unknown as State)))));
  if (raw.v === 5) return fromM61(fromM6(fromM51(fromM5(fromM41(fromM4(raw as unknown as State))))));
  if (raw.v === 4) return fromM61(fromM6(fromM51(fromM5(fromM41(fromM4(fromM3(raw as unknown as State)))))));
  let zukan: Record<string, number> | undefined;
  if (raw.v === 3) zukan = (raw.meta as { zukan?: Record<string, number> } | undefined)?.zukan;
  else if (raw.v === 2) zukan = raw.found as Record<string, number> | undefined;
  else return null;
  const s = newState((raw.seed as number) ?? 12345);
  s.zukan = { ...(zukan ?? {}) };
  return s;
}

/**
 * M3（v4）のセーブ → M4。お金・強化・庭・図鑑・日付は全部そのまま。
 * M3 では縄文の層に底がなかったので、400m（新しい岩盤）より深い最高記録は 400m にそろえる（あしたは土偶の岩盤から）
 */
function fromM3(s: State): State {
  s.v = SAVE_VERSION;
  s.todaySwings = 0;
  s.mapItems = 0;
  if (s.last && s.last.swings == null) s.last.swings = 0;
  const jomon = BAL.strata[3];
  if (s.best > jomon.bottom) {
    s.best = jomon.bottom;
    s.bestBossFrac = 0;
  }
  if (s.phase !== 'rest') {
    // 掘っている途中のセーブは、その日をおしまいにして縁側から（地層の形が変わったため）
    s.phase = 'rest';
    s.stamina = 0;
    s.depth = Math.min(s.depth, s.best);
    s.stratum = 0;
  }
  s.nextItems = [];
  s.events = [];
  return s;
}

/** M4（v5）→ M4.1：進化はまだ0回。かけらは、次に通ったときに拾える（上から順に、通りすぎた分をまとめて） */
function fromM4(s: State): State {
  s.v = SAVE_VERSION;
  s.evo = 0;
  s.kakera = 0;
  s.kakeraGot = 0;
  return s;
}

/**
 * M4.1（v6）→ M5。M4 では地底人の町に底がなかったので、10km（町内会の会議）より深い最高記録は 10km にそろえる。
 * かけらの位置は 10km までは同じ。10km より先で拾ったぶんは、持っているかけらは そのまま、拾った印だけ 10km までに戻す
 */
function fromM41(s: State): State {
  s.v = SAVE_VERSION;
  const town = BAL.strata[6];
  if (s.best > town.bottom) {
    s.best = town.bottom;
    s.bestBossFrac = 0;
  }
  let got = 0;
  while (kakeraDepth(got) <= s.best) got++;
  s.kakeraGot = Math.min(s.kakeraGot, got);
  if (s.phase !== 'rest' && s.depth > town.bottom) {
    s.phase = 'rest';
    s.stamina = 0;
    s.depth = s.best;
    s.stratum = 0;
    s.nextItems = [];
    s.events = [];
  }
  return s;
}

// ---- 図鑑

/** 図鑑で、全部そろった地層の数 */
export function completedSets(zukan: Record<string, number>): number {
  let n = 0;
  for (let k = 0; k < STRATA.length; k++) if (isSetComplete(zukan, k)) n++;
  return n;
}

export function isSetComplete(zukan: Record<string, number>, k: number): boolean {
  const items = STRATA[k].items;
  return items.length > 0 && items.every((it) => zukan[it.id]);
}

export function zukanCount(zukan: Record<string, number>): { found: number; total: number } {
  let found = 0;
  let total = 0;
  for (const st of STRATA)
    for (const it of st.items) {
      total++;
      if (zukan[it.id]) found++;
    }
  return { found, total };
}

// 土代の倍率は、図鑑がそろったときだけ変わる（毎振り数えると重いのでキャッシュする）
const soilCache = new WeakMap<State, number>();
function soilMult(s: State): number {
  let m = soilCache.get(s);
  if (m == null) {
    m = BAL.zukan.setBonus ** completedSets(s.zukan);
    soilCache.set(s, m);
  }
  return m;
}
function dirtySoil(s: State) {
  soilCache.delete(s);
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

/** 岩盤を割って通りすぎた地層か（出土品がまばら） */
function isPassed(s: State, k: number): boolean {
  return k < s.broken;
}

/** 中身の格を決める（minRarity 以上） */
function rollRarity(s: State, minRarity = 0): number {
  const rs = BAL.items.rarities;
  let total = 0;
  for (let i = minRarity; i < rs.length; i++) total += rs[i].weight;
  let r = rand(s) * total;
  for (let i = minRarity; i < rs.length; i++) {
    r -= rs[i].weight;
    if (r <= 0) return i;
  }
  return minRarity;
}

/** 先に見えている出土品を BAL.items.ahead 個まで足す（中身の格も、ここで決まる） */
function fillItems(s: State) {
  const k = Math.min(s.stratum, BAL.strata.length - 1);
  const span = stratumSpan(k) * (isPassed(s, k) ? BAL.items.passed : 1);
  const [a, b] = BAL.items.spacing;
  while (s.nextItems.length < BAL.items.ahead) {
    const last = s.nextItems.length ? s.nextItems[s.nextItems.length - 1].at : s.dug;
    s.nextItems.push({ at: last + span * (a + rand(s) * (b - a)), r: rollRarity(s) });
  }
}

function addMoney(s: State, v: number) {
  s.money += v;
  s.totalEarned += v;
  s.todayEarned += v;
  return v;
}

/** 土代（手みやげ・図鑑の倍率をかける） */
function earn(s: State, base: number) {
  const v = addMoney(s, base * soilMult(s));
  s.earnAcc += v;
  return v;
}

/** 掘る力を加える（堀田さんでもポチでも同じ） */
function applyPower(s: State, power: number, src: 'hero' | 'pochi') {
  if (power <= 0) return;
  const k = s.stratum;
  if (s.phase === 'boss') {
    s.bossHp -= power;
    emit(s, { t: 'bossHit', dmg: power, src });
    if (s.bossHp <= 0) winBoss(s);
    return;
  }
  if (s.phase !== 'dig') return;
  const bottom = BAL.strata[k].bottom;
  let m = metersFor(s.depth, k, power);
  let hitBottom = false;
  if (s.depth + m >= bottom) {
    m = bottom - s.depth;
    hitBottom = true;
  }
  const money = earn(s, moneyBetween(s.depth, k, m));
  const before = s.depth;
  s.depth += m;
  emit(s, { t: 'dig', meters: m, money, src });
  // 光るかけら（決まった深さ。はじめて通ったときだけ）
  while (s.depth >= kakeraDepth(s.kakeraGot)) {
    const kk = kakeraStratum(s.kakeraGot);
    s.kakeraGot++;
    s.kakera++;
    emit(s, { t: 'kakera', n: s.kakera, k: kk });
  }
  // 大物を掘り当てる（決まった深さ。はじめて通ったときだけ）
  for (const f of BAL.garden.facilities)
    if (before < f.depth && s.depth >= f.depth && !s.found.includes(f.id)) {
      s.found.push(f.id);
      emit(s, { t: 'discover', id: f.id });
    }
  advanceDug(s, m);
  if (!s.passedBest && s.best > 0 && s.depth > s.best) {
    s.passedBest = true;
    emit(s, { t: 'passBest' });
  }
  if (hitBottom) {
    s.depth = bottom;
    s.phase = 'bossIntro';
    s.phaseTimer = BAL.boss.introTime;
    emit(s, { t: 'bossIntro', k, first: k >= s.broken });
  }
}

/**
 * M5（v7）→ M5.1：深い地層の設備は Lv0 で足す。もう通りすぎた深さの大物は、次に通ったときに掘り当てる（あしたの朝、つぎつぎに見つかる）
 */
function fromM5(s: State): State {
  s.v = SAVE_VERSION;
  s.garden = { ...emptyGarden(), ...s.garden };
  s.itemT = s.dayT ?? 0;
  s.itemDug = s.dug ?? 0;
  return s;
}

/**
 * M5.1（v8）→ M6。空に底（ブラジル上空100km の かみなり様）ができたので、それより上の最高記録は そこにそろえる（あしたは かみなり様から）。
 * お金・強化・進化は そのまま（手放させない）。空のかけらの位置が変わったので、拾った印だけ 新しい位置にそろえる（持っている かけらは そのまま）
 */
function fromM51(s: State): State {
  s.v = SAVE_VERSION;
  s.garden = { ...emptyGarden(), ...s.garden };
  const sky = BAL.strata[10];
  if (s.best > sky.bottom) {
    s.best = sky.bottom;
    s.bestBossFrac = 0;
  }
  let got = 0;
  while (kakeraDepth(got) <= s.best) got++;
  s.kakeraGot = Math.min(s.kakeraGot, got);
  if (s.phase !== 'rest' && s.depth > sky.top) {
    // 空を掘っている途中のセーブは、その日をおしまいにして縁側から（地層の形が変わったため）
    s.phase = 'rest';
    s.stamina = 0;
    s.depth = s.best;
    s.stratum = 0;
    s.nextItems = [];
    s.events = [];
  }
  return s;
}

/** M6（v9）→ M6.1：月に着いたあと 続けるかどうかは、まだ選んでいない。月に着いていれば1回と数える */
function fromM6(s: State): State {
  s.v = SAVE_VERSION;
  s.going = false;
  s.moons = isDone(s) ? 1 : 0;
  s.goal = isDone(s) ? { day: s.day, t: s.t } : null;
  return s;
}

/** M6.1（v10）→ 月の設備：まだ何も建っていない */
function fromM61(s: State): State {
  s.v = SAVE_VERSION;
  s.moonLv = { ...emptyMoon(), ...(s.moonLv ?? {}) };
  return s;
}

/** 月に着いた（さいごの岩盤を割った）。この周の ゴール（M6） */
export function isDone(s: State): boolean {
  return s.broken >= BOSS_COUNT;
}

/** 月に着いて、まだ「続ける」も「はじめから」も選んでいない（おしまいの画面）。この間は 掘れない（M6.1） */
export function isResting(s: State): boolean {
  return isDone(s) && !s.going;
}

/** 「このまま 続ける」：いつもの1日にもどる。ゴールは月のまま（M6.1） */
export function keepGoing(s: State): boolean {
  if (!isDone(s) || s.going) return false;
  s.going = true;
  return true;
}

/** 「はじめから（2周目）」：図鑑と 月に着いた回数は のこして、あとは最初から（M6.1。損失回避：集めた物は捨てさせない） */
export function newRound(s: State): State {
  const n = newState(s.seed);
  n.zukan = { ...s.zukan };
  n.moons = s.moons;
  n.moonLv = { ...s.moonLv };
  dirtySoil(n);
  return n;
}

/** 出土品の底がある場所：まだ割っていない いちばん下の地層（M5.1。第1章はのぞく） */
function floorZone(s: State): boolean {
  return s.stratum >= BAL.items.floor.from && s.stratum >= s.broken;
}

function advanceDug(s: State, m: number) {
  s.dug += m;
  let n = 0;
  while (s.nextItems.length && s.dug >= s.nextItems[0].at) {
    const it = s.nextItems.shift()!;
    // いちばん下の地層（縄文から）：価値は「前の出土品から この出土品までの距離」。底の出土品と合わせて、1m あたりの稼ぎを保つ
    if (floorZone(s)) {
      const meters = Math.max(0, it.at - s.itemDug);
      s.itemDug = Math.max(s.itemDug, it.at);
      spawnItem(s, it.r, meters);
    } else spawnItem(s, it.r);
    // 一度に出るのは最大3個（それ以上の分は飛ばす。画面があふれないように）
    if (++n >= 3) {
      s.nextItems = [];
      fillItems(s);
      break;
    }
    fillItems(s);
  }
}

function winBoss(s: State) {
  const k = s.stratum;
  const first = k >= s.broken;
  let reward = 0;
  // はじめて割ったときだけ、ほうび（ステージクリアのごほうび）
  if (first) reward = addMoney(s, moneyPerMeter(BAL.strata[k].bottom, k) * soilMult(s) * BAL.boss.rewardMeters);
  emit(s, { t: 'bossWin', k, reward, first });
  s.todayBroke.push(k);
  if (first) s.passRecord[k] = s.dayT;
  else if (s.passRecord[k] != null) s.todayLaps.push({ k, now: s.dayT, first: s.passRecord[k] });
  // 割ったら必ず「めずらしい」以上の出土品
  spawnItem(s, rollRarity(s, 1));
  if (k === LAST_BOSS) {
    // さいごの岩盤（月の地面）：月に着いた。その日は ここで おしまい（月より先はない）
    s.bossHp = 0;
    s.phase = 'dig';
    if (first) {
      // その周で はじめて：エンディング。続けるか はじめからかを選ぶまで、次の日は来ない
      s.broken = BOSS_COUNT;
      s.moons++;
      s.goal = { day: s.day, t: s.t };
      emit(s, { t: 'moon' });
    } else emit(s, { t: 'moonAgain' });
    endDay(s);
    return;
  }
  s.stratum++;
  s.phase = 'dig';
  s.bossHp = 0;
  if (first) s.broken = k + 1;
  // 次の地層の出土品の間隔にそろえ直す
  s.nextItems = [{ at: s.dug + 0.3, r: rollRarity(s) }];
  fillItems(s);
  s.itemDug = s.dug;
  s.itemT = s.dayT;
  emit(s, { t: 'stratum', k: s.stratum, first });
  if (first && CHAPTER_BOSSES.includes(k)) {
    if (k === CHAPTER_BOSSES[0]) s.cleared = true;
    emit(s, { t: 'clear', k });
  }
}

/**
 * 出土品が出る。rarity は先に決まっている中身の格（その格の物がない地層では、1つ下げる）
 * meters：価値を「何m ぶんの間隔か」で決める（ふつうは その地層の平均間隔。底の出土品は、前の出土品から掘った距離）
 */
function spawnItem(s: State, rarity: number, meters?: number) {
  const rs = BAL.items.rarities;
  const k = Math.min(s.stratum, STRATA.length - 1);
  const list = STRATA[k].items;
  let pool = list.filter((it) => it.rarity === rarity);
  while (pool.length === 0 && rarity > 0) {
    rarity--;
    pool = list.filter((it) => it.rarity === rarity);
  }
  const item = pool[Math.floor(rand(s) * pool.length)];
  const jitter = 1 + BAL.items.jitter * (rand(s) * 2 - 1);
  const base = moneyPerMeter(s.depth, Math.min(s.stratum, BAL.strata.length - 1)) * (meters ?? itemSpacingMean(k, isPassed(s, k))) * soilMult(s);
  const value = addMoney(s, base * rs[rarity].value * jitter);
  const first = !s.zukan[item.id];
  s.zukan[item.id] = (s.zukan[item.id] ?? 0) + 1;
  s.todayItems++;
  s.itemT = s.dayT;
  if (first) s.todayFresh++;
  emit(s, { t: 'item', id: item.id, name: item.name, rarity, value, note: item.note, first });
  if (first && isSetComplete(s.zukan, k)) {
    dirtySoil(s);
    emit(s, { t: 'set', k });
  }
}

function swing(s: State, boost: boolean) {
  s.swings++;
  s.todaySwings++;
  s.lastSwing = s.t;
  emit(s, { t: 'swing', boost });
  applyPower(s, toolPower(s.toolLv) * evoMult(s.evo), 'hero');
}

/** その日の記録（深さ、岩盤の前なら削った割合）がきのうまでの最高を越えたか */
function isBetter(depth: number, frac: number, best: number, bestFrac: number): boolean {
  return depth > best + 1e-9 || (Math.abs(depth - best) < 1e-9 && frac > bestFrac + 1e-9);
}

/** 体力が尽きた：その日はおしまい */
function endDay(s: State) {
  const atBoss = s.phase === 'boss' || s.phase === 'bossIntro';
  const bossFrac = atBoss && s.bossMax > 0 ? Math.max(0, 1 - s.bossHp / s.bossMax) : 0;
  const r: DayResult = {
    day: s.day,
    depth: s.depth,
    bossK: atBoss ? s.stratum : null,
    bossFrac,
    newBest: isBetter(s.depth, bossFrac, s.best, s.bestBossFrac),
    prevBest: s.best,
    prevBossFrac: s.bestBossFrac,
    earned: s.todayEarned,
    items: s.todayItems,
    fresh: s.todayFresh,
    broke: [...s.todayBroke],
    secs: s.dayT,
    garden: 0,
    laps: [...s.todayLaps],
    swings: s.todaySwings,
  };
  // 夜：庭の設備から お金が入る（縁側ですぐ使える）
  const night = gardenIncome(s);
  if (night > 0) {
    r.garden = night;
    s.money += night;
    s.totalEarned += night;
  }
  // M6.1：月の設備からも（月に着いている周だけ）
  const moonNight = moonIncomeOf(s);
  if (moonNight > 0) {
    r.moon = moonNight;
    s.money += moonNight;
    s.totalEarned += moonNight;
  }
  if (r.newBest) {
    s.best = s.depth;
    s.bestBossFrac = bossFrac;
  }
  s.last = r;
  s.phase = 'rest';
  s.stamina = 0;
  s.pressing = false;
  s.shinyLife = 0;
  if (!s.pochiUnlocked && s.best >= BAL.pochi.unlockDepth) {
    s.pochiUnlocked = true;
    emit(s, { t: 'unlock', kind: 'pochi' });
  }
  emit(s, { t: 'dayEnd', r });
}

// ---- 公開する操作

/** 次の日をはじめる（縁側から穴へ）。穴は町内会が埋め戻したので、地表から */
export function startDay(s: State): boolean {
  if (s.phase !== 'rest' || isResting(s)) return false;
  s.day++;
  s.phase = 'dig';
  s.phaseTimer = 0;
  s.depth = BAL.start.depth;
  s.stratum = 0;
  s.staminaMax = bottleSecs(s.bottleLv);
  s.stamina = s.staminaMax;
  s.bossHp = 0;
  s.bossMax = 0;
  s.dug = 0;
  s.todayEarned = 0;
  s.todayItems = 0;
  s.todayFresh = 0;
  s.todayBroke = [];
  s.todayLaps = [];
  s.dayT = 0;
  s.passedBest = false;
  s.tiredSaid = false;
  s.income = 0;
  s.earnAcc = 0;
  s.boostUntil = 0;
  s.swingAcc = 0;
  s.mapItems = 0;
  s.todaySwings = 0;
  s.itemT = 0;
  s.itemDug = 0;
  s.shinyLife = 0;
  const [a, b] = BAL.shiny.first;
  s.shinyTimer = a + rand(s) * (b - a);
  // 最初の出土品はすぐ近くに（始めてすぐ、何かが見えている）
  s.nextItems = [{ at: BAL.items.first, r: rollRarity(s) }];
  fillItems(s);
  emit(s, { t: 'dayStart', day: s.day });
  return true;
}

/** 押しはじめ / はなした。押している間は「ふんばり」で速く掘る */
export function press(s: State, on: boolean) {
  if (s.phase === 'rest') on = false;
  s.pressing = on;
  if (on) {
    s.boostUntil = s.t + BAL.dig.tapGrace;
    // 押した瞬間にすぐ1振り（ただし、ふんばりの速さを超えない）
    if (s.t - s.lastSwing >= 1 / BAL.dig.boostSwing && s.phase !== 'bossIntro') {
      swing(s, true);
      s.swingAcc = 0;
    }
  }
}

/** いま1秒に何回振るか */
export function swingRate(s: State): number {
  return s.pressing || s.t < s.boostUntil ? BAL.dig.boostSwing : BAL.dig.autoSwing;
}

export function levelOf(s: State, kind: UpgradeKind): number {
  return kind === 'tool' ? s.toolLv : kind === 'bottle' ? s.bottleLv : s.pochiLv;
}

export function isUnlocked(s: State, kind: UpgradeKind): boolean {
  return kind === 'pochi' ? s.pochiUnlocked : true;
}

export function costOf(s: State, kind: UpgradeKind): number {
  if (kind === 'tool' && !s.freeToolUsed) return 0;
  return upgradeCost(kind, levelOf(s, kind));
}

/** 強化は縁側（その日が終わったあと）でだけ買える */
export function canBuy(s: State, kind: UpgradeKind): boolean {
  const c = costOf(s, kind);
  return s.phase === 'rest' && isUnlocked(s, kind) && isFinite(c) && s.money >= c;
}

const tierOf = (kind: UpgradeKind, lv: number) => (kind === 'tool' ? toolTier(lv) : kind === 'pochi' ? pochiTier(lv) : bottleTier(lv));

export function buy(s: State, kind: UpgradeKind): boolean {
  if (!canBuy(s, kind)) return false;
  const cost = costOf(s, kind);
  const free = cost === 0;
  s.money -= cost;
  const before = tierOf(kind, levelOf(s, kind));
  if (kind === 'tool') {
    s.toolLv++;
    s.freeToolUsed = true;
  } else if (kind === 'bottle') s.bottleLv++;
  else s.pochiLv++;
  const lv = levelOf(s, kind);
  emit(s, { t: 'buy', kind, lv, free });
  const after = tierOf(kind, lv);
  if (after > before) emit(s, { t: 'tier', kind, tier: after });
  return true;
}

// ---- 月の設備（M6.1）

/** 月の設備から 毎晩 入るお金（月に着いている周だけ） */
export function moonIncomeOf(s: State): number {
  if (!isDone(s)) return 0;
  return MOON_IDS.reduce((a, id) => a + moonIncome(id, s.moonLv[id]), 0);
}

export function moonCostOf(s: State, id: MoonId): number {
  return moonCost(id, s.moonLv[id]);
}

/** 月の設備を建てられるか：月に着いて 続けていて（縁側で）、お金がある */
export function canBuildMoon(s: State, id: MoonId): boolean {
  return isDone(s) && s.going && s.phase === 'rest' && s.money >= moonCostOf(s, id);
}

export function isMoonTown(s: State): boolean {
  return MOON_IDS.every((id) => s.moonLv[id] >= BAL.moon.maxLv);
}

export function buildMoon(s: State, id: MoonId): boolean {
  if (!canBuildMoon(s, id)) return false;
  s.money -= moonCostOf(s, id);
  s.moonLv[id]++;
  emit(s, { t: 'moonBuild', id, lv: s.moonLv[id] });
  if (isMoonTown(s)) emit(s, { t: 'moonTown' });
  return true;
}

// ---- 堀田さんの進化（M4.1）

export function evoCostOf(s: State): number {
  return evoPrice(s.best);
}

/** 進化できるか（縁側で、かけらが足りて、お金もある） */
export function canEvolve(s: State): boolean {
  return s.phase === 'rest' && s.kakera >= BAL.evo.need && s.money >= evoCostOf(s);
}

export function evolve(s: State): boolean {
  if (!canEvolve(s)) return false;
  s.money -= evoCostOf(s);
  s.kakera -= BAL.evo.need;
  s.evo++;
  emit(s, { t: 'evo', evo: s.evo });
  return true;
}

// ---- 庭の設備

/** 毎晩、庭の設備から入るお金 */
export function gardenIncome(s: State): number {
  let v = 0;
  for (const id of FACILITY_IDS) v += facilityIncome(id, s.garden[id]);
  return v;
}

export function facilityCostOf(s: State, id: FacilityId): number {
  return facilityCost(id, s.garden[id]);
}

export function canBuild(s: State, id: FacilityId): boolean {
  return s.phase === 'rest' && s.found.includes(id) && s.money >= facilityCostOf(s, id);
}

/** 設備を建てる（Lv0 → 1）・強くする */
export function build(s: State, id: FacilityId): boolean {
  if (!canBuild(s, id)) return false;
  s.money -= facilityCostOf(s, id);
  s.garden[id]++;
  emit(s, { t: 'build', id, lv: s.garden[id] });
  return true;
}

/** 家の大きさ（建てた設備の数と、設備の Lv の合計で増築される）0〜5 */
export function houseStage(s: State): number {
  let built = 0;
  let total = 0;
  for (const id of FACILITY_IDS) {
    if (s.garden[id] > 0) built++;
    total += facilityTier(s.garden[id]);
  }
  return Math.min(5, built + (total >= 4 ? 1 : 0));
}

/** 光る何かを拾う。中身はひらくまでわからない */
export function collectShiny(s: State): ShinyKind | null {
  if (s.shinyLife <= 0 || s.phase === 'rest') return null;
  s.shinyLife = 0;
  const w = BAL.shiny.weights;
  let r = rand(s) * (w[0] + w[1] + w[2]);
  let kind: ShinyKind = 'onigiri';
  if ((r -= w[0]) > 0) kind = r - w[1] > 0 ? 'map' : 'money';
  let value = 0;
  if (kind === 'onigiri') {
    value = s.staminaMax * BAL.shiny.onigiri;
    s.stamina = Math.min(s.staminaMax, s.stamina + value);
  } else if (kind === 'money') {
    const k = Math.min(s.stratum, BAL.strata.length - 1);
    value = addMoney(s, moneyPerMeter(s.depth, k) * soilMult(s) * BAL.shiny.moneyMeters);
  } else {
    // 宝の地図：先に見えている出土品のうち、近い mapItems 個が「めずらしい」以上になる（画面で光り方が変わる）
    let n = 0;
    for (const it of s.nextItems) {
      if (n >= BAL.shiny.mapItems) break;
      if (it.r < 1) it.r = rollRarity(s, 1);
      n++;
    }
    value = BAL.shiny.mapItems;
  }
  emit(s, { t: 'shinyGot', kind, value });
  return kind;
}

/** 時間を dt 秒すすめる（縁側にいるあいだは何も進まない） */
export function step(s: State, dt: number) {
  if (s.phase === 'rest') return;
  s.t += dt;
  s.dayT += dt;

  if (s.phase === 'bossIntro') {
    s.phaseTimer -= dt;
    if (s.phaseTimer <= 0) {
      s.phase = 'boss';
      s.bossMax = bossHp(s.stratum);
      s.bossHp = s.bossMax;
      emit(s, { t: 'bossStart', k: s.stratum });
    }
  } else {
    // 体力：掘っている間（岩盤を割っている間も）毎秒1減る
    s.stamina -= dt;
    if (!s.tiredSaid && s.stamina < 5) {
      s.tiredSaid = true;
      emit(s, { t: 'tired' });
    }
    if (s.stamina <= 0) {
      endDay(s);
      return;
    }
  }

  // 堀田さん：放っておいても掘る。押している間は速い
  if (s.phase !== 'bossIntro') {
    s.swingAcc += swingRate(s) * dt;
    while (s.swingAcc >= 1 && (s.phase as Phase) !== 'rest') {
      s.swingAcc -= 1;
      swing(s, swingRate(s) > BAL.dig.autoSwing);
    }
    // ポチ
    if (s.pochiLv > 0) applyPower(s, pochiDps(s.pochiLv) * evoMult(s.evo) * dt, 'pochi');
    // 出土品の底（M5.1）：まだ割っていない いちばん下の地層で、しばらく何も出ていなければ 1個
    if (s.phase === 'dig' && floorZone(s) && s.dayT - s.itemT >= BAL.items.floor.secs) {
      const meters = Math.max(0, s.dug - s.itemDug);
      s.itemDug = s.dug;
      spawnItem(s, rollRarity(s), meters);
    }
  }

  // 光る何か
  if (s.shinyLife > 0) {
    s.shinyLife -= dt;
    if (s.shinyLife <= 0) emit(s, { t: 'shinyGone' });
  } else {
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

/** いまの掘る速さ（m/秒）。boost=true で「押しているとき」 */
export function digSpeed(s: State, boost = s.pressing): number {
  const h = hardness(s.depth, s.stratum);
  const swing = boost ? BAL.dig.boostSwing : BAL.dig.autoSwing;
  return ((swing * toolPower(s.toolLv) + pochiDps(s.pochiLv)) * evoMult(s.evo)) / h;
}

/** 1振りで進む深さ（表示用） */
export function metersPerSwing(s: State): number {
  return (toolPower(s.toolLv) * evoMult(s.evo)) / hardness(s.depth, s.stratum);
}

/** ポチが毎秒進む深さ（表示用） */
export function metersPerSecPochi(s: State, lv = s.pochiLv): number {
  return (pochiDps(lv) * evoMult(s.evo)) / hardness(s.depth, s.stratum);
}

/** 自動プレイBotなどで、溜まったできごとを取り出す */
export function drain(s: State): GameEvent[] {
  const ev = s.events;
  s.events = [];
  return ev;
}

// ---- あしたの予想（縁側の札に「あした 約○m」と出す）
// M3 のプレイテスト①「道具を上げずに体力を増やすと、全然進まない」：札が「体力 19 → 22秒」としか言わず、結果が予想できなかった
// 選択が面白いのは、選んだ結果を予想できるとき（Sid Meier）。比べられる単位（深さ）で見せる（docs/lessons.md）

export interface Forecast {
  depth: number;
  /** 岩盤の前で終わるなら、その地層と、削れる割合 */
  bossK: number | null;
  frac: number;
}

/** その人の押し方（きのう1秒に何回振ったか）。はじめての日は放っておく速さ */
export function habitRate(s: State): number {
  const r = s.last && s.last.secs > 3 && s.last.swings > 0 ? s.last.swings / s.last.secs : BAL.dig.autoSwing;
  return Math.min(BAL.dig.boostSwing, Math.max(BAL.dig.autoSwing, r));
}

/** 強化 change を1つ買ったら、あした どこまで掘れそうか（出土品・光る何かの運は入れない。押し方はきのうと同じ） */
export function predictDay(s: State, change?: UpgradeKind | 'evo', rate = habitRate(s)): Forecast {
  const tool = s.toolLv + (change === 'tool' ? 1 : 0);
  const pochi = s.pochiLv + (change === 'pochi' ? 1 : 0);
  const bottle = s.bottleLv + (change === 'bottle' ? 1 : 0);
  const P = (toolPower(tool) * rate + pochiDps(pochi)) * evoMult(s.evo + (change === 'evo' ? 1 : 0));
  let stamina = bottleSecs(bottle);
  let d = BAL.start.depth;
  let k = 0;
  const dt = 0.25;
  // 掘る：1つの地層の中は metersFor で正確に進める（硬さが指数的に増えるので、細かく刻まなくてよい）
  while (stamina > 0) {
    const st = BAL.strata[k];
    const m = metersFor(d, k, P * dt);
    if (d + m < st.bottom) {
      d += m;
      stamina -= dt;
      continue;
    }
    // 岩盤に着いた：着くまでの時間を差し引いて、岩盤を削る
    const part = Math.max(0, (st.bottom - d) / Math.max(1e-12, m)) * dt;
    stamina -= part;
    d = st.bottom;
    if (stamina <= 0) break;
    const hp = bossHp(k);
    const need = hp / P;
    if (need >= stamina) return { depth: d, bossK: k, frac: Math.min(1, (stamina * P) / hp) };
    stamina -= need;
    // さいごの岩盤（月）を割れる：そこで おしまい
    if (k >= LAST_BOSS) return { depth: d, bossK: null, frac: 0 };
    k++;
  }
  return { depth: d, bossK: d >= BAL.strata[k].bottom ? k : null, frac: 0 };
}
