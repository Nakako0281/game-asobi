// ルール本体。画面にも音にも依存しない（Bot からも動く）
// 1回の挑戦 = 豆腐1丁。毎回同じ豆腐・同じ条件で始まる（強化なし。結果は腕前だけで決まる）
// 相手に叩かれるたびに水が抜けて固くなる。当たる瞬間にふんばる（ジャスト）と大きく固くなり、続けるとコンボで伸びる
// 受けそこねると「かたち」が減り、0 で崩れる。ときどき降ってくる薬味を取ると回復する（取るのも「押す」なので危険もある）
import { BAL, type Foe, type Pattern, type StageId, type ToppingKind, TOPPING_KINDS, foeAt, hardenMult } from './balance';
import { STAGES, TITLES } from './data/world';

export const SAVE_VERSION = 3; // M2：相手の並びが変わった（最高記録だけ引きつぐ）

export type Phase = 'fight' | 'over';
export type FoePhase = 'enter' | 'rest' | 'windup' | 'feint' | 'impact' | 'recover' | 'broken';
export type Quality = 'just' | 'good' | 'miss';

export interface RunResult {
  hv: number;
  prevBest: number;
  newBest: boolean;
  /** ダイヤモンドカッターを折ったか（M2.2 からは、折っても続く） */
  cleared: boolean;
  dish: string;
  secs: number;
  /** 折った相手の数 */
  broke: number;
  counts: Record<Quality, number>;
  maxCombo: number;
  /** のせた薬味（取った順、重なりなし） */
  toppings: ToppingKind[];
}

export interface Topping {
  id: number;
  kind: ToppingKind;
  /** 横の位置（0〜1） */
  x: number;
  /** 落ちはじめてからの秒数 */
  t: number;
  /** 落ちきるまでの秒数 */
  fall: number;
}

interface Segment {
  dur: number;
  feint: boolean;
}

export type GameEvent =
  | { t: 'enter'; idx: number }
  | { t: 'attack'; pattern: Pattern }
  | { t: 'windup'; idx: number; dur: number; follow: boolean }
  | { t: 'feint' }
  | { t: 'strike'; idx: number }
  | { t: 'brace'; ok: boolean }
  | { t: 'whiff' }
  | { t: 'hit'; q: Quality; mult: number; dmg: number; combo: number }
  | { t: 'comboBreak'; combo: number }
  | { t: 'title'; idx: number; first: boolean } // 称号が上がった（first：これまでの最高より上）
  | { t: 'stage'; stage: StageId } // 場所が変わった
  | { t: 'endless' } // ダイヤモンドカッターを折った（ここからエンドレス）
  | { t: 'break'; idx: number }
  | { t: 'toppingSpawn'; id: number }
  | { t: 'topping'; kind: ToppingKind; heal: number }
  | { t: 'over'; r: RunResult };

export interface State {
  v: number;
  seed: number;
  // ずっと残るもの
  best: number;
  bestCombo: number;
  runs: number;
  last: RunResult | null;
  // 1回の挑戦のあいだだけのもの
  phase: Phase;
  hv: number;
  shape: number;
  shapeMax: number;
  foeIdx: number;
  foePhase: FoePhase;
  foeT: number;
  foeDur: number;
  /** いまの攻撃の型（見た目用） */
  pattern: Pattern;
  /** このあとに続く攻撃（連続・フェイントのあとの本当の攻撃） */
  queue: Segment[];
  /** いまのふりかぶりが、連続攻撃の2発目以降か */
  follow: boolean;
  impactAt: number;
  runT: number;
  runBroke: number;
  runCleared: boolean;
  counts: Record<Quality, number>;
  combo: number;
  maxCombo: number;
  /** 最後に「効いた」押し（ふんばり）の時刻 */
  lastPress: number;
  /** この時刻まではふらついていて、押しても効かない（空振り・薬味を取った直後） */
  tiredUntil: number;
  toppings: Topping[];
  toppingTimer: number;
  nextToppingId: number;
  got: ToppingKind[];
  events: GameEvent[];
}

export function newState(seed = 1): State {
  const s: State = {
    v: SAVE_VERSION,
    seed: seed >>> 0 || 1,
    best: 0,
    bestCombo: 0,
    runs: 0,
    last: null,
    phase: 'over',
    hv: BAL.startHv,
    shape: 0,
    shapeMax: BAL.shapeMax,
    foeIdx: 0,
    foePhase: 'enter',
    foeT: 0,
    foeDur: 0,
    pattern: 'normal',
    queue: [],
    follow: false,
    impactAt: -9,
    runT: 0,
    runBroke: 0,
    runCleared: false,
    counts: { just: 0, good: 0, miss: 0 },
    combo: 0,
    maxCombo: 0,
    lastPress: -9,
    tiredUntil: -9,
    toppings: [],
    toppingTimer: 0,
    nextToppingId: 1,
    got: [],
    events: [],
  };
  startRun(s);
  return s;
}

/** セーブから戻す（版が違えば、最高記録だけ引きつぐ） */
export function migrate(raw: unknown): State | null {
  const o = raw as Partial<State> | null;
  if (!o) return null;
  const s = newState(o.seed ?? 1);
  if (o.v !== SAVE_VERSION) {
    s.best = typeof o.best === 'number' ? o.best : 0;
    return s;
  }
  s.best = o.best ?? 0;
  s.bestCombo = o.bestCombo ?? 0;
  s.runs = o.runs ?? 0;
  s.last = o.last ?? null;
  return s;
}

export function rand(s: State): number {
  // mulberry32
  let t = (s.seed = (s.seed + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const between = (s: State, [a, b]: [number, number]) => a + (b - a) * rand(s);

function pickWeighted<K extends string>(s: State, w: Partial<Record<K, number>>): K {
  const keys = Object.keys(w) as K[];
  let r = rand(s) * keys.reduce((a, k) => a + (w[k] ?? 0), 0);
  for (const k of keys) if ((r -= w[k] ?? 0) <= 0) return k;
  return keys[keys.length - 1];
}

export function foeOf(s: State): Foe {
  return foeAt(s.foeIdx);
}

export function startRun(s: State) {
  s.phase = 'fight';
  s.hv = BAL.startHv;
  s.shapeMax = BAL.shapeMax;
  s.shape = s.shapeMax;
  s.foeIdx = 0;
  s.runT = 0;
  s.runBroke = 0;
  s.runCleared = false;
  s.counts = { just: 0, good: 0, miss: 0 };
  s.combo = 0;
  s.maxCombo = 0;
  s.lastPress = -9;
  s.tiredUntil = -9;
  s.impactAt = -9;
  s.queue = [];
  s.toppings = [];
  s.toppingTimer = BAL.topping.first;
  s.got = [];
  enterFoe(s);
}

function enterFoe(s: State) {
  const prev = s.foeIdx > 0 ? foeAt(s.foeIdx - 1).stage : null;
  const stage = foeOf(s).stage;
  if (prev && prev !== stage) {
    setPhase(s, 'enter', BAL.stageEnterTime);
    s.events.push({ t: 'stage', stage });
  } else setPhase(s, 'enter', BAL.enterTime);
  s.events.push({ t: 'enter', idx: s.foeIdx });
}

function setPhase(s: State, p: FoePhase, dur: number) {
  s.foePhase = p;
  s.foeT = 0;
  s.foeDur = dur;
}

/** 攻撃の型から、ふりかぶりの並びを作る */
function buildAttack(s: State, f: Foe): Segment[] {
  const P = BAL.pattern;
  // もう豆腐のほうが固い相手は、おびえて ふつうに1回だけ打つ（強くなった実感：一撃でどんどん折れる）
  if (s.hv >= f.hv) {
    s.pattern = 'normal';
    return [{ dur: f.windup * 0.7, feint: false }];
  }
  const pat = pickWeighted(s, f.patterns);
  s.pattern = pat;
  const w = f.windup;
  switch (pat) {
    case 'quick':
      return [{ dur: w * P.quick, feint: false }];
    case 'slow':
      return [{ dur: w * P.slow, feint: false }];
    case 'double':
      return [
        { dur: w, feint: false },
        { dur: between(s, P.doubleGap), feint: false },
      ];
    case 'triple':
      return [
        { dur: w, feint: false },
        { dur: between(s, P.tripleGap), feint: false },
        { dur: between(s, P.tripleGap), feint: false },
      ];
    case 'feint':
      return [
        { dur: P.feintTime, feint: true },
        { dur: w * (0.6 + 0.5 * rand(s)), feint: false },
      ];
    default:
      return [{ dur: w, feint: false }];
  }
}

function nextSegment(s: State) {
  const seg = s.queue.shift();
  if (!seg) {
    setPhase(s, 'recover', 0.25);
    return;
  }
  if (seg.feint) {
    setPhase(s, 'feint', seg.dur);
    s.events.push({ t: 'feint' });
  } else {
    setPhase(s, 'windup', seg.dur);
    s.events.push({ t: 'windup', idx: s.foeIdx, dur: seg.dur, follow: s.follow });
  }
}

/**
 * 画面を押した（ふんばる）。ふらついている間は効かない
 * まだ何も当たっていないのにもう一度押すと、前の押しは空振りになって ふらつく（連打では受けられない）
 */
export function press(s: State) {
  if (s.phase !== 'fight') return;
  if (s.lastPress >= 0 && s.runT >= s.tiredUntil) {
    whiff(s);
    s.events.push({ t: 'brace', ok: false });
    return;
  }
  const ok = s.runT >= s.tiredUntil;
  if (ok) s.lastPress = s.runT;
  s.events.push({ t: 'brace', ok });
}

function whiff(s: State) {
  s.lastPress = -9;
  s.tiredUntil = s.runT + BAL.timing.tired;
  s.events.push({ t: 'whiff' });
}

/** 押したのに、何も当たらないまま時間がたった（空振り）→ ふらつく */
function checkWhiff(s: State) {
  if (s.lastPress < 0 || s.runT - s.lastPress <= BAL.timing.goodBefore + BAL.timing.justAfter) return;
  whiff(s);
}

/** 薬味を取る。取ると回復するが、これも「押す」なので、しばらくふんばれない */
export function catchTopping(s: State, id: number): boolean {
  if (s.phase !== 'fight') return false;
  const i = s.toppings.findIndex((x) => x.id === id);
  if (i < 0) return false;
  const tp = s.toppings[i];
  s.toppings.splice(i, 1);
  const heal = BAL.topping.kinds[tp.kind].heal;
  s.shape = Math.min(s.shapeMax, s.shape + heal);
  s.tiredUntil = Math.max(s.tiredUntil, s.runT + BAL.topping.busy);
  s.got.push(tp.kind); // 取った順に、豆腐の上に積み重なる
  s.events.push({ t: 'topping', kind: tp.kind, heal });
  return true;
}

/** 当たった瞬間から見て、押したのがどれだけ前だったかで受け方が決まる */
export function judge(dt: number): Quality {
  const tm = BAL.timing;
  if (dt >= -tm.justAfter && dt <= tm.justBefore) return 'just';
  if (dt > tm.justBefore && dt <= tm.goodBefore) return 'good';
  return 'miss';
}

function resolveHit(s: State) {
  const f = foeOf(s);
  const q = s.lastPress < 0 ? 'miss' : judge(s.impactAt - s.lastPress);
  s.lastPress = -9; // 1回の押しで受けられるのは1発だけ
  const h = BAL.hit[q];
  if (q === 'just') {
    s.combo++;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
  } else {
    if (s.combo >= 3) s.events.push({ t: 'comboBreak', combo: s.combo });
    s.combo = 0;
  }
  const before = s.hv;
  const mult = hardenMult(h.gain, s.combo);
  s.hv *= mult;
  const dmg = f.dmg * h.dmg;
  s.shape = Math.max(0, s.shape - dmg);
  s.counts[q]++;
  s.events.push({ t: 'hit', q, mult, dmg, combo: s.combo });
  // 称号が上がった（1回で2つ上がったら、上のほうだけ知らせる）
  let up = -1;
  for (let i = 0; i < TITLES.length; i++) if (TITLES[i].hv > before && TITLES[i].hv <= s.hv) up = i;
  if (up >= 0) s.events.push({ t: 'title', idx: up, first: TITLES[up].hv > s.best });
  // 相手より固くなっていたら、相手が折れる
  if (s.hv >= f.hv) {
    s.runBroke++;
    s.queue = [];
    s.events.push({ t: 'break', idx: s.foeIdx });
    setPhase(s, 'broken', BAL.breakTime);
    // ダイヤモンドカッター（ふつうの並びの最後）を折った。M2.2 から終わらずに、エンドレスへ続く
    if (s.foeIdx === BAL.foes.length - 1) {
      s.runCleared = true;
      s.events.push({ t: 'endless' });
    }
    return;
  }
  if (s.shape <= 0) {
    endRun(s);
    return;
  }
  s.follow = true;
  nextSegment(s);
}

function endRun(s: State) {
  const cleared = s.runCleared;
  const stage = foeOf(s).stage;
  const r: RunResult = {
    hv: s.hv,
    prevBest: s.best,
    newBest: s.hv > s.best,
    cleared,
    dish: STAGES[stage].dish,
    secs: s.runT,
    broke: s.runBroke,
    counts: { ...s.counts },
    maxCombo: s.maxCombo,
    toppings: [...s.got],
  };
  s.best = Math.max(s.best, s.hv);
  s.bestCombo = Math.max(s.bestCombo, s.maxCombo);
  s.runs++;
  s.last = r;
  s.phase = 'over';
  s.toppings = [];
  s.events.push({ t: 'over', r });
}

function stepToppings(s: State, dt: number) {
  for (const tp of s.toppings) tp.t += dt;
  s.toppings = s.toppings.filter((tp) => tp.t < tp.fall); // 落ちきったら、そのまま消える（失うものはない）
  if ((s.toppingTimer -= dt) <= 0) {
    s.toppingTimer = between(s, BAL.topping.interval);
    const kind = pickWeighted(s, Object.fromEntries(TOPPING_KINDS.map((k) => [k, BAL.topping.kinds[k].weight])) as Record<ToppingKind, number>);
    const id = s.nextToppingId++;
    s.toppings.push({ id, kind, x: 0.15 + 0.7 * rand(s), t: 0, fall: BAL.topping.kinds[kind].fall });
    s.events.push({ t: 'toppingSpawn', id });
  }
}

export function step(s: State, dt: number) {
  if (s.phase !== 'fight') return;
  s.runT += dt;
  s.foeT += dt;
  stepToppings(s, dt);
  if (s.foePhase !== 'impact') checkWhiff(s);
  if (s.foeT < s.foeDur) return;
  const f = foeOf(s);
  switch (s.foePhase) {
    case 'enter':
    case 'recover':
      setPhase(s, 'rest', s.hv >= f.hv ? BAL.rest[0] * 0.5 : between(s, BAL.rest));
      break;
    case 'rest':
      s.queue = buildAttack(s, f);
      s.follow = false;
      s.events.push({ t: 'attack', pattern: s.pattern });
      nextSegment(s);
      break;
    case 'feint':
      nextSegment(s);
      break;
    case 'windup':
      s.impactAt = s.runT - (s.foeT - s.foeDur);
      s.events.push({ t: 'strike', idx: s.foeIdx });
      setPhase(s, 'impact', BAL.timing.justAfter);
      break;
    case 'impact':
      resolveHit(s);
      break;
    case 'broken':
      s.foeIdx++;
      enterFoe(s);
      break;
  }
}

/** 次に当たるまでの秒数（ふりかぶっている間だけ。Bot と画面の目安用） */
export function timeToImpact(s: State): number | null {
  return s.phase === 'fight' && s.foePhase === 'windup' ? s.foeDur - s.foeT : null;
}

export function drain(s: State): GameEvent[] {
  const e = s.events;
  s.events = [];
  return e;
}
