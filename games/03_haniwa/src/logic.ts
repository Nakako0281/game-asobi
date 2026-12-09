// ルール本体。画面にも音にも依存しない（Bot からも動く）
// 1回の挑戦 = 博物館から歩きだして、ふるさとの古墳に着く（クリア）か、夜が明けるか、3回見つかるまで。
// 毎回同じ条件で始まる（強化なし。結果は腕前だけで決まる）
// 押している間だけ歩く（押しつづけるほど速い）。はなすと止まるが、速いほど止まるまで長い
// 見張りは前ぶれ（ふきだし）のあとでふり向く。見ている間に動いていたら見つかる
import { BAL, type Pattern, hardAt } from './balance';
import { PLACES, WATCHERS, type WatcherId, placeAt, placeIdx, nextPlaceAt } from './data/world';

export const SAVE_VERSION = 2; // M0.3：古墳がゴールになり、帰れた時刻を残す

export type Phase = 'walk' | 'over';
/**
 * 見張りの動き
 *   enter：出てきたところ（背中を向けている） / away：背中を向けて歩いている / cue：ふり向く前ぶれ
 *   turn：ふり向いている途中（まだ見えていない） / look：見ている / caught：見つけて、じっと見ている
 *   back：前に向きなおる途中 / sus：前を向いたが「？」が残っている（2度見の前）
 */
export type WatchPhase = 'enter' | 'away' | 'cue' | 'turn' | 'look' | 'caught' | 'back' | 'sus';

export interface RunResult {
  /** 終わり方：home = 古墳に着いた（M0.3） / caught = 3回見つかった / dawn = 夜が明けた（M0.2） */
  end: 'home' | 'caught' | 'dawn';
  dist: number;
  prevBest: number;
  newBest: boolean;
  /** 古墳に着いた回：これまでいちばん早く帰れた秒（なければ null）と、それより早かったか */
  prevBestTime: number | null;
  newBestTime: boolean;
  /** 終わった場所の番号 */
  place: number;
  /** 最後に見つけた見張り */
  by: WatcherId;
  secs: number;
  /** ふり向く直前に止まれた回数 */
  pitas: number;
}

export type GameEvent =
  | { t: 'watcher'; id: WatcherId; first: boolean } // 新しい見張りが出てきた（first：走りだしの最初の見張り）
  | { t: 'place'; idx: number; first: boolean } // 新しい場所に入った（first：これまでの最高より先）
  | { t: 'cue'; pattern: Pattern; dur: number }
  | { t: 'feint' }
  | { t: 'turn' }
  | { t: 'look' }
  | { t: 'back' }
  | { t: 'sus' }
  | { t: 'go' } // 歩きだした
  | { t: 'stop' } // 止まりきった
  | { t: 'pita' }
  | { t: 'caught'; n: number; by: WatcherId }
  | { t: 'over'; r: RunResult };

export interface State {
  v: number;
  seed: number;
  // ずっと残るもの
  best: number;
  /** いちばん早く古墳に帰れた秒（まだなら null） */
  bestTime: number | null;
  runs: number;
  last: RunResult | null;
  // 1回の挑戦のあいだだけのもの
  phase: Phase;
  dist: number;
  speed: number;
  holding: boolean;
  /** 止まりきった時刻（ぴたっ の判定用） */
  stoppedAt: number;
  strikes: number;
  runT: number;
  place: number;
  /** 場所が変わったが、前の見張りがまだ前を向いていないので、入れかわりを待っている */
  swapPending: boolean;
  watcher: WatcherId;
  wPhase: WatchPhase;
  wT: number;
  wDur: number;
  pattern: Pattern;
  /** 2度見で、もう一度ふり向く予定がある */
  doubleLeft: boolean;
  pitas: number;
  events: GameEvent[];
}

export function newState(seed = 1): State {
  const s: State = {
    v: SAVE_VERSION,
    seed: seed >>> 0 || 1,
    best: 0,
    bestTime: null,
    runs: 0,
    last: null,
    phase: 'over',
    dist: 0,
    speed: 0,
    holding: false,
    stoppedAt: -9,
    strikes: 0,
    runT: 0,
    place: 0,
    swapPending: false,
    watcher: 'keibi',
    wPhase: 'enter',
    wT: 0,
    wDur: 0,
    pattern: 'normal',
    doubleLeft: false,
    pitas: 0,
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
  s.best = typeof o.best === 'number' ? Math.min(o.best, KOFUN) : 0;
  if (o.v !== SAVE_VERSION) return s;
  s.bestTime = typeof o.bestTime === 'number' ? o.bestTime : null;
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

/** ゴール（ふるさとの古墳）の距離 */
export const KOFUN = PLACES[PLACES.length - 1].at;

const between = (s: State, [a, b]: [number, number]) => a + (b - a) * rand(s);

function pickWeighted<K extends string>(s: State, w: Partial<Record<K, number>>): K {
  const keys = Object.keys(w) as K[];
  let r = rand(s) * keys.reduce((a, k) => a + (w[k] ?? 0), 0);
  for (const k of keys) if ((r -= w[k] ?? 0) <= 0) return k;
  return keys[keys.length - 1];
}

export function startRun(s: State) {
  s.phase = 'walk';
  s.dist = 0;
  s.speed = 0;
  s.holding = false;
  s.stoppedAt = -9;
  s.strikes = 0;
  s.runT = 0;
  s.place = 0;
  s.swapPending = false;
  s.pitas = 0;
  s.doubleLeft = false;
  newWatcher(s, true);
}

function newWatcher(s: State, first = false) {
  const list = placeAt(s.place).watchers;
  s.watcher = list[Math.floor(rand(s) * list.length)];
  s.doubleLeft = false;
  setW(s, 'enter', BAL.watch.enter);
  s.events.push({ t: 'watcher', id: s.watcher, first });
}

function setW(s: State, p: WatchPhase, dur: number) {
  s.wPhase = p;
  s.wT = 0;
  s.wDur = dur;
}

/** 押した・はなした */
export function hold(s: State, down: boolean) {
  if (s.phase !== 'walk') return;
  s.holding = down;
}

/** 見張りが見ているか（ふり向き終わってから、前に向きなおるまで） */
export function seeing(s: State): boolean {
  return s.wPhase === 'look' || s.wPhase === 'caught';
}

/** ふり向く前ぶれの残り秒数（前ぶれの間だけ。Bot と画面の目安用） */
export function cueLeft(s: State): number | null {
  return s.wPhase === 'cue' ? s.wDur - s.wT : null;
}

function startCue(s: State) {
  const W = BAL.watch;
  const P = BAL.pattern;
  const h = hardAt(s.place);
  const pat = pickWeighted(s, WATCHERS[s.watcher].patterns);
  s.pattern = pat;
  s.doubleLeft = pat === 'double';
  const k = pat === 'quick' ? P.quick.cue : pat === 'slow' ? P.slow.cue : 1;
  const dur = pat === 'quick' ? Math.max(P.quick.min, W.cue * k * h.cue) : W.cue * k * h.cue;
  setW(s, 'cue', dur);
  s.events.push({ t: 'cue', pattern: pat, dur });
}

function lookTime(s: State): number {
  const P = BAL.pattern;
  const base = between(s, BAL.watch.look);
  if (s.pattern === 'stare') return base * P.stare.look;
  if (s.pattern === 'glance') return P.glance.look;
  return base;
}

function awayTime(s: State, k = 1): number {
  return between(s, BAL.watch.away) * hardAt(s.place).away * k;
}

function stepWatcher(s: State) {
  const W = BAL.watch;
  if (s.wT < s.wDur) return;
  switch (s.wPhase) {
    case 'enter':
      setW(s, 'away', awayTime(s, 0.6));
      break;
    case 'away':
      if (s.swapPending) {
        s.swapPending = false;
        newWatcher(s);
        break;
      }
      startCue(s);
      break;
    case 'cue':
      if (s.pattern === 'feint') {
        s.events.push({ t: 'feint' });
        setW(s, 'away', awayTime(s, 0.6));
      } else {
        setW(s, 'turn', W.turn);
        s.events.push({ t: 'turn' });
      }
      break;
    case 'turn':
      setW(s, 'look', lookTime(s));
      s.events.push({ t: 'look' });
      // ふり向く直前に止まれた（止まっていて、止まったのが少し前）
      if (s.speed === 0 && s.runT - s.stoppedAt <= BAL.pitaWindow + W.turn) {
        s.pitas++;
        s.events.push({ t: 'pita' });
      }
      break;
    case 'look':
    case 'caught':
      setW(s, 'back', W.turn);
      s.events.push({ t: 'back' });
      break;
    case 'back':
      if (s.doubleLeft) {
        setW(s, 'sus', W.susTime);
        s.events.push({ t: 'sus' });
      } else setW(s, 'away', awayTime(s));
      break;
    case 'sus': {
      // 2度見：もう一度、短い前ぶれでふり向く
      s.doubleLeft = false;
      s.pattern = 'normal';
      const dur = W.doubleCue * hardAt(s.place).cue;
      setW(s, 'cue', dur);
      s.events.push({ t: 'cue', pattern: 'double', dur });
      break;
    }
  }
}

function moveHaniwa(s: State, dt: number) {
  const M = BAL.walk;
  const before = s.speed;
  if (s.wPhase === 'caught') {
    // 見つかった直後は、驚いて固まっている
    s.speed = 0;
  } else if (s.holding) {
    if (s.speed < M.start) s.speed = M.start;
    s.speed += (M.top - s.speed) * Math.min(1, dt / M.tau);
  } else s.speed = Math.max(0, s.speed - M.brake * dt);
  if (before === 0 && s.speed > 0) s.events.push({ t: 'go' });
  if (before > 0 && s.speed === 0) {
    s.stoppedAt = s.runT;
    s.events.push({ t: 'stop' });
  }
  s.dist += s.speed * dt;
  // 場所が変わる（古墳に着いたら step で終わる）
  while (s.place < PLACES.length - 1 && s.dist >= nextPlaceAt(s.place)) {
    s.place++;
    s.events.push({ t: 'place', idx: s.place, first: s.place > placeIdx(s.best) });
    if (s.place === PLACES.length - 1) break;
    // 見張りは、前を向いて歩いているときに入れかわる（ふり向く途中で消えたりしない）
    if (s.wPhase === 'away' || s.wPhase === 'enter') newWatcher(s);
    else s.swapPending = true;
  }
}

function checkSeen(s: State) {
  if (s.wPhase !== 'look' || s.speed <= BAL.seenSpeed) return;
  s.strikes++;
  s.speed = 0;
  s.stoppedAt = s.runT;
  s.events.push({ t: 'caught', n: s.strikes, by: s.watcher });
  if (s.strikes >= BAL.strikes) {
    endRun(s, 'caught');
    return;
  }
  setW(s, 'caught', BAL.watch.caughtLook);
}

function endRun(s: State, end: RunResult['end']) {
  const r: RunResult = {
    end,
    dist: s.dist,
    prevBest: s.best,
    newBest: s.dist > s.best,
    prevBestTime: s.bestTime,
    newBestTime: end === 'home' && (s.bestTime === null || s.runT < s.bestTime),
    place: s.place,
    by: s.watcher,
    secs: s.runT,
    pitas: s.pitas,
  };
  s.best = Math.max(s.best, s.dist);
  if (r.newBestTime) s.bestTime = s.runT;
  s.runs++;
  s.last = r;
  s.phase = 'over';
  s.holding = false;
  s.events.push({ t: 'over', r });
}

export function step(s: State, dt: number) {
  if (s.phase !== 'walk') return;
  s.runT += dt;
  s.wT += dt;
  // 夜明け：その場で はにわに戻る
  if (s.runT >= BAL.night) {
    s.runT = BAL.night;
    s.speed = 0;
    endRun(s, 'dawn');
    return;
  }
  moveHaniwa(s, dt);
  // ふるさとの古墳に着いた（クリア）
  if (s.dist >= KOFUN) {
    s.dist = KOFUN;
    s.speed = 0;
    endRun(s, 'home');
    return;
  }
  checkSeen(s);
  if (s.phase !== 'walk') return;
  stepWatcher(s);
}

export function drain(s: State): GameEvent[] {
  const e = s.events;
  s.events = [];
  return e;
}
