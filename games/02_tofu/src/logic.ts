// ルール本体。画面にも音にも依存しない（Bot からも動く）
// 1回の挑戦 = 豆腐1丁。相手に叩かれるたびに水が抜けて固くなる。受けそこねると「かたち」が減り、0 で崩れる
// 崩れても失うものはない（大豆と台所の強化、最高記録は残る）
import { BAL, type Foe, type UpgradeKind, UPGRADE_KINDS, hardenG, shapeMax, startHv, upgradeCost } from './balance';
import { MATERIALS, MATERIAL_BY_ID, crumbleDish } from './data/materials';

export const SAVE_VERSION = 1;

export type Phase = 'fight' | 'over';
export type FoePhase = 'enter' | 'rest' | 'windup' | 'impact' | 'recover' | 'broken';
export type Quality = 'just' | 'good' | 'miss';

export interface RunResult {
  hv: number;
  prevBest: number;
  newBest: boolean;
  cleared: boolean;
  dish: string;
  beans: number;
  secs: number;
  /** 折った相手の数 */
  broke: number;
  counts: Record<Quality, number>;
}

export type GameEvent =
  | { t: 'enter'; idx: number }
  | { t: 'windup'; idx: number; dur: number }
  | { t: 'strike'; idx: number }
  | { t: 'brace'; ok: boolean }
  | { t: 'hit'; q: Quality; mult: number; dmg: number; beans: number }
  | { t: 'pass'; id: string }
  | { t: 'break'; idx: number; reward: number }
  | { t: 'over'; r: RunResult }
  | { t: 'buy'; kind: UpgradeKind; lv: number };

export interface State {
  v: number;
  seed: number;
  // ずっと残るもの
  beans: number;
  lv: Record<UpgradeKind, number>;
  best: number;
  runs: number;
  /** これまでに折ったことのある、いちばん先の相手 */
  farthest: number;
  cleared: boolean;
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
  /** 2連続の攻撃の、残りの回数 */
  strikesLeft: number;
  impactAt: number;
  runT: number;
  runBeans: number;
  runBroke: number;
  counts: Record<Quality, number>;
  /** 最後に「効いた」押し（ふんばり）の時刻 */
  lastPress: number;
  /** 最後に押した時刻（効かなかった押しもふくむ） */
  lastTry: number;
  events: GameEvent[];
}

const zeroLv = (): Record<UpgradeKind, number> => Object.fromEntries(UPGRADE_KINDS.map((k) => [k, 0])) as Record<UpgradeKind, number>;

export function newState(seed = 1): State {
  const s: State = {
    v: SAVE_VERSION,
    seed: seed >>> 0 || 1,
    beans: 0,
    lv: zeroLv(),
    best: 0,
    runs: 0,
    farthest: -1,
    cleared: false,
    last: null,
    phase: 'over',
    hv: BAL.startHv,
    shape: 0,
    shapeMax: 0,
    foeIdx: 0,
    foePhase: 'enter',
    foeT: 0,
    foeDur: 0,
    strikesLeft: 0,
    impactAt: -9,
    runT: 0,
    runBeans: 0,
    runBroke: 0,
    counts: { just: 0, good: 0, miss: 0 },
    lastPress: -9,
    lastTry: -9,
    events: [],
  };
  startRun(s);
  return s;
}

/** セーブから戻す（版が違えば捨てる） */
export function migrate(raw: unknown): State | null {
  const o = raw as Partial<State> | null;
  if (!o || o.v !== SAVE_VERSION) return null;
  const s = { ...newState(o.seed ?? 1), ...o, events: [] } as State;
  s.lv = { ...zeroLv(), ...(o.lv ?? {}) };
  if (s.phase === 'fight') startRun(s); // 途中で閉じた挑戦は、最初からやり直し（何も失わない）
  return s;
}

function rand(s: State): number {
  // mulberry32
  let t = (s.seed = (s.seed + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function foeOf(s: State): Foe {
  return BAL.foes[Math.min(s.foeIdx, BAL.foes.length - 1)];
}

export function startRun(s: State) {
  s.phase = 'fight';
  s.hv = startHv(s.lv.nigari);
  s.shapeMax = shapeMax(s.lv.size);
  s.shape = s.shapeMax;
  s.foeIdx = 0;
  s.runT = 0;
  s.runBeans = 0;
  s.runBroke = 0;
  s.counts = { just: 0, good: 0, miss: 0 };
  s.lastPress = -9;
  s.lastTry = -9;
  s.impactAt = -9;
  enterFoe(s);
}

function enterFoe(s: State) {
  s.foePhase = 'enter';
  s.foeT = 0;
  s.foeDur = BAL.enterTime;
  s.events.push({ t: 'enter', idx: s.foeIdx });
}

function setPhase(s: State, p: FoePhase, dur: number) {
  s.foePhase = p;
  s.foeT = 0;
  s.foeDur = dur;
}

/** ふりかぶる時間。もう豆腐のほうが固い相手は、おびえて速く来る（強くなった実感：一撃でどんどん折れる） */
function windupOf(s: State, f: Foe): number {
  return s.hv >= f.hv ? f.windup * 0.55 : f.windup;
}

/** 画面を押した（ふんばる）。前に押してから cooldown 秒たっていないと効かず、待ち時間もやり直し（連打では受けられない） */
export function press(s: State) {
  if (s.phase !== 'fight') return;
  const ok = s.runT - s.lastTry >= BAL.timing.cooldown;
  s.lastTry = s.runT;
  if (ok) s.lastPress = s.runT;
  s.events.push({ t: 'brace', ok });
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
  const q = judge(s.impactAt - s.lastPress);
  const h = BAL.hit[q];
  const before = s.hv;
  const mult = Math.exp(hardenG(s.lv.omoshi) * h.gain);
  s.hv *= mult;
  const dmg = f.dmg * h.dmg;
  s.shape = Math.max(0, s.shape - dmg);
  const beans = Math.round(f.reward * h.beans);
  s.beans += beans;
  s.runBeans += beans;
  s.counts[q]++;
  s.events.push({ t: 'hit', q, mult, dmg, beans });
  // 硬度表の物を越えた
  for (const m of MATERIALS) if (m.hv > before && m.hv <= s.hv) s.events.push({ t: 'pass', id: m.id });
  // 相手より固くなっていたら、相手が折れる
  if (s.hv >= f.hv) {
    s.beans += f.reward;
    s.runBeans += f.reward;
    s.runBroke++;
    s.farthest = Math.max(s.farthest, s.foeIdx);
    s.events.push({ t: 'break', idx: s.foeIdx, reward: f.reward });
    setPhase(s, 'broken', BAL.breakTime);
    if (s.foeIdx === BAL.foes.length - 1) {
      s.cleared = true;
      endRun(s, true);
    }
    return;
  }
  if (s.shape <= 0) {
    endRun(s, false);
    return;
  }
  if (s.strikesLeft > 0) {
    s.strikesLeft--;
    setPhase(s, 'windup', 0.35);
    s.events.push({ t: 'windup', idx: s.foeIdx, dur: 0.35 });
  } else setPhase(s, 'recover', 0.25);
}

function endRun(s: State, cleared: boolean) {
  const stage = MATERIAL_BY_ID[foeOf(s).id]?.stage ?? '食卓';
  const r: RunResult = {
    hv: s.hv,
    prevBest: s.best,
    newBest: s.hv > s.best,
    cleared,
    dish: cleared ? '包丁より 固く なりました' : crumbleDish(stage),
    beans: s.runBeans,
    secs: s.runT,
    broke: s.runBroke,
    counts: { ...s.counts },
  };
  s.best = Math.max(s.best, s.hv);
  s.runs++;
  s.last = r;
  s.phase = 'over';
  s.events.push({ t: 'over', r });
}

export function step(s: State, dt: number) {
  if (s.phase !== 'fight') return;
  s.runT += dt;
  s.foeT += dt;
  if (s.foeT < s.foeDur) return;
  const f = foeOf(s);
  switch (s.foePhase) {
    case 'enter':
    case 'recover': {
      const [a, b] = BAL.rest;
      setPhase(s, 'rest', s.hv >= f.hv ? a * 0.5 : a + (b - a) * rand(s));
      break;
    }
    case 'rest': {
      const w = windupOf(s, f);
      s.strikesLeft = f.double ? 1 : 0;
      setPhase(s, 'windup', w);
      s.events.push({ t: 'windup', idx: s.foeIdx, dur: w });
      break;
    }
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

export function canBuy(s: State, kind: UpgradeKind): boolean {
  return s.phase === 'over' && s.beans >= upgradeCost(kind, s.lv[kind]);
}

export function buy(s: State, kind: UpgradeKind): boolean {
  if (!canBuy(s, kind)) return false;
  s.beans -= upgradeCost(kind, s.lv[kind]);
  s.lv[kind]++;
  s.events.push({ t: 'buy', kind, lv: s.lv[kind] });
  return true;
}

export function drain(s: State): GameEvent[] {
  const e = s.events;
  s.events = [];
  return e;
}
