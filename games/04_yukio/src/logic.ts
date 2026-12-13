// ルール本体。画面にも音にも依存しない（Bot からも動く）
// 1朝 = 4:00 に雪原へ出て、埋もれた自分の店を探し、入口を掘って開店するまで。6:00 を過ぎた分だけ遅れ、売上が減る
// 遅れても翌1:00 までに開ければ営業できる。1:00 を過ぎたら臨時休業（M0.1：奥さん 2026-12-11）
// 探す（7割）：刺す（タップ）で手触りが分かる。外れの家や人を掘ると、店の方角を教えてくれる（扇形）
// 掘る（3割）：押している間だけ掘れる。押しつづけるほど速い
// 遅れた分だけ業績が下がり、0 でクビ → 別のチェーンに再就職して続ける。40歳から60歳の定年まで（1冬12朝）
import { BAL, MIN_PER_SEC, type Paper, type Snow, digSecs, digSpeed, fieldOf, objCount, paperOf, probeSecs, salesShare, walkSpeed } from './balance';
import { CHAINS, CHAT_ODDS, CHATTER, FORECAST, KINDS, LINES, type Feel, type ObjKind, SURNAMES, TOWNS, dirName } from './data/world';

export const SAVE_VERSION = 2; // M0.1：雪原の広さが変わる・売上・始末書の段階

export interface Obj {
  kind: ObjKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 掘りあてたか */
  found: boolean;
  /** 店の方角（度。atan2 の向き：右が 0、下が 90）。dir の手がかりを持つ物だけ使う */
  ang: number;
  /** 掘りあてたときの一言（方角は入れてある） */
  line: string;
  /** 民家の名字 */
  name: string;
  /** 刺したときの手触り（民家は北海道に多い 平らな屋根（無落雪屋根）のことがある） */
  feel: Feel;
}

/** 雪の上に出ている物：自分の店ののぼり旗 / 看板のポール / よその店ののぼり旗 */
export type Poke = 'flag' | 'pole' | 'rflag';

export interface Cell {
  /** 下に埋まっている物（objs の番号。なければ -1） */
  obj: number;
  /** 刺して分かった手触り（まだなら null） */
  feel: Feel | null;
  /** 掘った量（0〜1。1 で掘りきった） */
  dug: number;
  poke: Poke | null;
}

/** 冬が終わったときの まとめ（春の画面と、年度末の評価書に出す） */
export interface Winter {
  age: number;
  papers: Record<Paper, number>;
  gyoseki: number;
  sales: number;
  /** 何年目の冬か（0から）・その冬の終わりの店・遅れた時間の合計（分）・クビの回数（M0.2 から） */
  year?: number;
  chain?: number;
  town?: number;
  late?: number;
  kubi?: number;
}

export interface Morning {
  /** 雪原の広さ（マス）。はじめは小さく、だんだん広がる（M0.1） */
  gw: number;
  gh: number;
  snow: Snow;
  depth: number;
  cells: Cell[];
  objs: Obj[];
  /** 自分の店（objs の番号）と入口のマス */
  store: number;
  entrance: number;
  /** 朝が始まってからの実時間（秒）と時計（分） */
  t: number;
  clock: number;
  /** ゾンデ棒を刺している途中 */
  probing: { cell: number; left: number } | null;
  /** 雪夫の位置（マスの単位。マス (x, y) のまん中は x+0.5, y+0.5）と、歩いている先（着いたら then をする） */
  px: number;
  py: number;
  walk: { cell: number; then: 'probe' | 'dig' } | null;
  /** 掘っているマス（-1 で なし）、押しているか、押しつづけた秒 */
  digCell: number;
  holding: boolean;
  held: number;
  found: boolean;
  opened: boolean;
  closed: boolean;
  /** 6:00 を過ぎた（遅れが始まった） */
  late: boolean;
  probes: number;
  digs: number;
  /** 掘りあてた外れの物（順番どおり。始末書の原因になる） */
  wrong: { kind: ObjKind; name: string }[];
  /** 時間の使い方（秒）：掘っていた / それ以外（刺す・考える・歩く） */
  digT: number;
  searchT: number;
}

export interface MorningResult {
  year: number;
  week: number;
  age: number;
  snow: Snow;
  /** 遅れ（分） */
  late: number;
  closed: boolean;
  /** 開店した時刻（分）。臨時休業なら close */
  openAt: number;
  paper: Paper;
  /** その日の売上（円）と、いつもの日（全部開いていたら）の売上、遅れで減った分 */
  sales: number;
  full: number;
  lost: number;
  /** 業績の変化と、変化したあと */
  delta: number;
  gyoseki: number;
  fired: boolean;
  wrong: { kind: ObjKind; name: string }[];
  probes: number;
  digs: number;
  digT: number;
  searchT: number;
  chain: number;
  town: number;
  /** 書類の文を選ぶための乱数 */
  pick: number;
}

export type Phase = 'night' | 'morning' | 'result' | 'retired';

export type GameEvent =
  | { t: 'probe'; cell: number; feel: Feel }
  | { t: 'dig'; cell: number } // 掘りはじめた
  | { t: 'dug'; cell: number; obj: number } // 掘りきった（obj：-1 なら何もない）
  | { t: 'found'; obj: number } // 何かを掘りあてた（はじめて）
  | { t: 'store' } // 自分の店を掘りあてた
  | { t: 'open' } // 開店した
  | { t: 'late' } // 6:00 を過ぎた
  | { t: 'closed' } // 翌1:00 を過ぎた（臨時休業）
  | { t: 'result'; r: MorningResult };

export interface State {
  v: number;
  seed: number;
  /** 何冬目か（0から）と、その冬の何朝目か（0〜11） */
  year: number;
  week: number;
  mornings: number;
  gyoseki: number;
  /** いまのチェーンと町と、パートさんの名字 */
  chain: number;
  town: number;
  part: string;
  /** これまでの店の数（再就職のたびに増える）とクビの回数 */
  stores: number;
  kubi: number;
  papers: Record<Paper, number>;
  /** この冬の書類と、冬が終わったときの まとめ（春の画面に出す。見たら spring を false にする） */
  winter: Record<Paper, number>;
  winterSales: number;
  /** この冬に遅れた時間（分）と、クビになった回数（M0.2。前の版のセーブにはないことがある） */
  winterLate?: number;
  winterKubi?: number;
  lastWinter: Winter | null;
  /** これまでの売上の合計（円） */
  salesTotal: number;
  spring: boolean;
  lateTotal: number;
  /** 掘りあてたことのある物（図鑑） */
  seen: ObjKind[];
  /** あしたの雪と、パートさんの一言 */
  nextSnow: Snow;
  forecast: string;
  phase: Phase;
  m: Morning | null;
  last: MorningResult | null;
  events: GameEvent[];
}

export function rand(s: { seed: number }): number {
  // mulberry32
  let t = (s.seed = (s.seed + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (s: State, n: number) => Math.floor(rand(s) * n);
const pickOf = <T>(s: State, xs: readonly T[]): T => xs[ri(s, xs.length)];

const zeroPapers = (): Record<Paper, number> => ({ none: 0, s1: 0, s2: 0, s3: 0, s4: 0, s5: 0, kyugyo: 0 });

export function newState(seed = 1): State {
  const s: State = {
    v: SAVE_VERSION,
    seed: seed >>> 0 || 1,
    year: 0,
    week: 0,
    mornings: 0,
    gyoseki: BAL.gyoseki.start,
    chain: 0,
    town: 0,
    part: '',
    stores: 1,
    kubi: 0,
    papers: zeroPapers(),
    winter: zeroPapers(),
    winterSales: 0,
    lastWinter: null,
    salesTotal: 0,
    spring: false,
    lateTotal: 0,
    seen: [],
    nextSnow: 'light',
    forecast: '',
    phase: 'night',
    m: null,
    last: null,
    events: [],
  };
  s.town = ri(s, TOWNS.length);
  s.part = pickOf(s, SURNAMES);
  planNight(s);
  return s;
}

/** セーブから戻す（版が違えば最初から） */
export function migrate(raw: unknown): State | null {
  const o = raw as Partial<State> | null;
  if (!o || o.v !== SAVE_VERSION) return null;
  const s = newState(o.seed ?? 1);
  Object.assign(s, o);
  s.events = [];
  // 朝の途中で閉じたら、その朝の前の晩からやり直す
  if (s.phase === 'morning') {
    s.phase = 'night';
    s.m = null;
  }
  return s;
}

export const ageOf = (s: State) => BAL.career.startAge + s.year;

/** 前の晩：あしたの雪の量を決めて、パートさんが教えてくれる */
export function planNight(s: State) {
  s.phase = 'night';
  if (s.mornings < BAL.easyFirst) s.nextSnow = 'light';
  else {
    let r = rand(s);
    s.nextSnow = 'heavy';
    for (const k of ['light', 'normal', 'heavy'] as Snow[]) {
      r -= BAL.snowOdds[k];
      if (r < 0) {
        s.nextSnow = k;
        break;
      }
    }
  }
  s.forecast = rand(s) < CHAT_ODDS[s.nextSnow] ? pickOf(s, CHATTER) : pickOf(s, FORECAST[s.nextSnow]);
}

// ---------------------------------------------------------------- 雪原を作る

const idx = (m: Morning, x: number, y: number) => y * m.gw + x;
export const cellXY = (m: { gw: number }, c: number) => ({ x: c % m.gw, y: Math.floor(c / m.gw) });

function free(m: Morning, x: number, y: number, w: number, h: number): boolean {
  if (x < 0 || y < 0 || x + w > m.gw || y + h > m.gh) return false;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (m.cells[idx(m, x + i, y + j)].obj >= 0) return false;
  return true;
}

function place(s: State, m: Morning, kind: ObjKind, at?: { x: number; y: number }): boolean {
  const k = KINDS[kind];
  let pos = at;
  if (!pos) {
    const spots: { x: number; y: number }[] = [];
    for (let y = 0; y <= m.gh - k.h; y++) for (let x = 0; x <= m.gw - k.w; x++) if (free(m, x, y, k.w, k.h)) spots.push({ x, y });
    if (!spots.length) return false;
    pos = pickOf(s, spots);
  }
  const o: Obj = { kind, x: pos.x, y: pos.y, w: k.w, h: k.h, found: false, ang: 0, line: '', name: '', feel: k.feel };
  const n = m.objs.push(o) - 1;
  for (let j = 0; j < k.h; j++) for (let i = 0; i < k.w; i++) m.cells[idx(m, pos.x + i, pos.y + j)].obj = n;
  return true;
}

/** 物 o のまわり1マス（中は含まない）で、何も埋まっていないマス */
function ring(m: Morning, o: Obj): number[] {
  const out: number[] = [];
  for (let y = o.y - 1; y <= o.y + o.h; y++)
    for (let x = o.x - 1; x <= o.x + o.w; x++) {
      if (x < 0 || y < 0 || x >= m.gw || y >= m.gh) continue;
      if (x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h) continue;
      if (m.cells[idx(m, x, y)].obj < 0) out.push(idx(m, x, y));
    }
  return out;
}

export const centerOf = (o: { x: number; y: number; w: number; h: number }) => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 });

export function startMorning(s: State) {
  const snow = s.nextSnow;
  const { w: gw, h: gh } = fieldOf(s.mornings);
  const m: Morning = {
    gw,
    gh,
    snow,
    depth: BAL.snow[snow].depth,
    cells: Array.from({ length: gw * gh }, () => ({ obj: -1, feel: null, dug: 0, poke: null })),
    objs: [],
    store: 0,
    entrance: 0,
    t: 0,
    clock: BAL.clock.start,
    probing: null,
    px: gw / 2,
    py: gh + 0.4,
    walk: null,
    digCell: -1,
    holding: false,
    held: 0,
    found: false,
    opened: false,
    closed: false,
    late: false,
    probes: 0,
    digs: 0,
    wrong: [],
    digT: 0,
    searchT: 0,
  };
  // 自分の店（2×2）。入口は4マスのどれか
  place(s, m, 'store');
  const st = m.objs[0];
  m.entrance = idx(m, st.x + ri(s, 2), st.y + ri(s, 2));
  // 自分の軽トラは、店の駐車場（となり）にとめてある
  const r0 = ring(m, st);
  if (r0.length) place(s, m, 'truck', cellXY(m, pickOf(s, r0)));
  // ほかに埋まっている物（部品の組み合わせ。毎朝ちがう）
  const pool: ObjKind[] = [];
  const chance = (p: number, k: ObjKind) => {
    if (rand(s) < p) pool.push(k);
  };
  chance(0.4, 'rival');
  chance(0.4, 'tofu');
  pool.push('house', 'house', 'house');
  chance(0.6, 'house');
  chance(0.5, 'horita');
  chance(0.55, 'post');
  chance(0.5, 'vending');
  chance(0.35, 'plow');
  chance(0.25, 'haniwa');
  pool.push(pickOf(s, ['deer', 'fox', 'bear'] as ObjKind[]));
  chance(0.4, pickOf(s, ['deer', 'fox', 'bear'] as ObjKind[]));
  // 雪原の広さに合わせて数をしぼる（まぜてから先頭の n 個。教えてくれる民家は かならず1軒入れる）
  for (let i = pool.length - 1; i > 0; i--) {
    const j = ri(s, i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  pool.splice(pool.indexOf('house'), 1);
  pool.unshift('house');
  for (const k of pool.slice(0, objCount(gw, gh))) place(s, m, k);
  // 手がかりの向き（物のまん中 → 店のまん中）と一言
  const sc = centerOf(st);
  for (const o of m.objs) {
    const c = centerOf(o);
    o.ang = (Math.atan2(sc.y - c.y, sc.x - c.x) * 180) / Math.PI;
    if (o.kind === 'house') {
      o.name = pickOf(s, SURNAMES);
      if (rand(s) < BAL.flatHouse) o.feel = 'flat';
    }
    o.line = pickOf(s, LINES[o.kind]).replace('{d}', dirName(o.ang)).replace('{n}', o.name);
  }
  // 雪の上に出ている物（雪が多いほど隠れる）
  const sn = BAL.snow[snow];
  const around = ring(m, st);
  const flags = sn.flags + (s.mornings < BAL.easyFirst ? 1 : 0);
  for (let i = 0; i < flags + (sn.pole ? 1 : 0) && around.length; i++) {
    const c = around.splice(ri(s, around.length), 1)[0];
    m.cells[c].poke = i < flags ? 'flag' : 'pole';
  }
  const rv = m.objs.findIndex((o) => o.kind === 'rival');
  if (rv >= 0 && sn.rivalFlag) {
    const rr = ring(m, m.objs[rv]).filter((c) => !m.cells[c].poke);
    if (rr.length) m.cells[pickOf(s, rr)].poke = 'rflag';
  }
  s.m = m;
  s.phase = 'morning';
}

// ---------------------------------------------------------------- 操作

/** いま操作を受けつけるか（よーい の間・刺している途中・開店したあとは受けつけない） */
export function canAct(s: State): boolean {
  const m = s.m;
  return !!m && s.phase === 'morning' && !m.opened && !m.closed && !m.probing && !m.walk && m.t >= BAL.readySecs;
}

/** そのマスを掘れるか（掘りあてた外れの物の上や、店の入口でない所は掘らない） */
export function diggable(m: Morning, c: number): boolean {
  const cell = m.cells[c];
  if (cell.dug >= 1) return false;
  if (cell.obj >= 0 && m.objs[cell.obj].found) return cell.obj === m.store && c === m.entrance;
  return true;
}

/** タップ：ゾンデ棒を刺す */
export function probe(s: State, c: number): boolean {
  const m = s.m;
  if (!m || !canAct(s)) return false;
  const cell = m.cells[c];
  if (cell.feel !== null || cell.dug >= 1) return false;
  if (cell.obj >= 0 && m.objs[cell.obj].found) return false;
  m.walk = { cell: c, then: 'probe' };
  m.holding = false;
  m.digCell = -1;
  m.held = 0;
  return true;
}

/** 長押し：そのマスを掘る（holding=false で手を止める。掘った量は残る） */
export function dig(s: State, c: number, holding: boolean) {
  const m = s.m;
  if (!m) return;
  if (!holding) {
    m.holding = false;
    m.held = 0;
    return;
  }
  if (!canAct(s) || !diggable(m, c)) return;
  if (m.digCell !== c || !m.holding) {
    m.held = 0;
    s.events.push({ t: 'dig', cell: c });
  }
  m.digCell = c;
  m.holding = true;
  const { x, y } = cellXY(m, c);
  if (Math.hypot(m.px - x - 0.5, m.py - y - 0.5) > 0.01) m.walk = { cell: c, then: 'dig' };
}

export function feelOf(m: Morning, c: number): Feel {
  const o = m.cells[c].obj;
  return o < 0 ? 'none' : m.objs[o].feel;
}

// ---------------------------------------------------------------- 時間を進める

export function step(s: State, dt: number) {
  const m = s.m;
  if (!m || s.phase !== 'morning' || m.opened || m.closed) return;
  m.t += dt;
  if (m.t < BAL.readySecs) return;
  m.clock += dt * MIN_PER_SEC;
  if (!m.late && m.clock >= BAL.clock.open) {
    m.late = true;
    s.events.push({ t: 'late' });
  }
  if (m.clock >= BAL.clock.close) {
    m.clock = BAL.clock.close;
    m.closed = true;
    s.events.push({ t: 'closed' });
    finish(s);
    return;
  }
  if (m.walk) {
    // 雪をこいで歩く（雪が深いほど遅い）
    m.searchT += dt;
    const { x, y } = cellXY(m, m.walk.cell);
    const dx = x + 0.5 - m.px;
    const dy = y + 0.5 - m.py;
    const d = Math.hypot(dx, dy);
    const v = walkSpeed(m.depth) * dt;
    if (d <= v) {
      m.px = x + 0.5;
      m.py = y + 0.5;
      if (m.walk.then === 'probe') m.probing = { cell: m.walk.cell, left: probeSecs(m.depth) };
      m.walk = null;
    } else {
      m.px += (dx / d) * v;
      m.py += (dy / d) * v;
    }
    return;
  }
  if (m.probing) {
    m.searchT += dt;
    m.probing.left -= dt;
    if (m.probing.left <= 0) {
      const c = m.probing.cell;
      m.probing = null;
      m.probes++;
      const f = feelOf(m, c);
      m.cells[c].feel = f;
      s.events.push({ t: 'probe', cell: c, feel: f });
    }
    return;
  }
  if (m.holding && m.digCell >= 0 && diggable(m, m.digCell)) {
    m.digT += dt;
    m.held += dt;
    const cell = m.cells[m.digCell];
    cell.dug = Math.min(1, cell.dug + (dt * digSpeed(m.held)) / digSecs(m.depth));
    if (cell.dug >= 1) dugOut(s, m.digCell);
    return;
  }
  m.searchT += dt;
}

/** マスを掘りきった */
function dugOut(s: State, c: number) {
  const m = s.m!;
  const cell = m.cells[c];
  m.digs++;
  m.holding = false;
  m.held = 0;
  m.digCell = -1;
  cell.feel = feelOf(m, c);
  s.events.push({ t: 'dug', cell: c, obj: cell.obj });
  if (cell.obj < 0) return;
  const o = m.objs[cell.obj];
  if (!o.found) {
    o.found = true;
    // 見つけた物のマスは、手触りも分かったことにする
    for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) m.cells[idx(m, o.x + i, o.y + j)].feel = o.feel;
    s.events.push({ t: 'found', obj: cell.obj });
    if (!s.seen.includes(o.kind)) s.seen.push(o.kind);
    if (cell.obj === m.store) {
      m.found = true;
      s.events.push({ t: 'store' });
    } else m.wrong.push({ kind: o.kind, name: o.name });
  }
  if (cell.obj === m.store && c === m.entrance) {
    m.opened = true;
    s.events.push({ t: 'open' });
    finish(s);
  }
}

/** 朝のおわり：遅れから書類と業績を決める */
function finish(s: State) {
  const m = s.m!;
  const g = BAL.gyoseki;
  const openAt = m.closed ? BAL.clock.close : m.clock;
  const late = Math.max(0, Math.ceil(openAt - BAL.clock.open - 1e-9));
  const paper = paperOf(late, m.closed);
  // 売上：いつもの日の売上 × 開いていた時間に来た客の割合
  const full = Math.round((BAL.sales.base * BAL.sales.snow[m.snow] * (1 + (rand(s) * 2 - 1) * BAL.sales.spread)) / 10) * 10;
  const share = late > 0 ? salesShare(openAt) : 1;
  const sales = Math.round((full * share) / 10) * 10;
  const lost = full - sales;
  const delta = late > 0 ? -Math.min(g.maxLoss, (1 - share) * 100 * g.perLost) : g.ontime;
  s.gyoseki = Math.min(g.max, s.gyoseki + delta);
  const fired = s.gyoseki <= 0;
  s.papers[paper]++;
  s.winter[paper]++;
  s.lateTotal += late;
  s.salesTotal += sales;
  s.winterSales += sales;
  s.winterLate = (s.winterLate ?? 0) + late;
  const r: MorningResult = {
    year: s.year,
    week: s.week,
    age: ageOf(s),
    snow: m.snow,
    late,
    closed: m.closed,
    openAt,
    paper,
    sales,
    full,
    lost,
    delta,
    gyoseki: Math.max(0, s.gyoseki),
    fired,
    wrong: m.wrong.slice(),
    probes: m.probes,
    digs: m.digs,
    digT: m.digT,
    searchT: m.searchT,
    chain: s.chain,
    town: s.town,
    pick: (rand(s) * 1e9) | 0,
  };
  s.last = r;
  s.mornings++;
  s.phase = 'result';
  s.events.push({ t: 'result', r });
}

/** 書類を読んだあと：クビなら再就職し、次の週（冬が終われば次の年）の前の晩へ */
export function nextWeek(s: State) {
  if (s.phase !== 'result') return;
  if (s.last?.fired) {
    s.kubi++;
    s.winterKubi = (s.winterKubi ?? 0) + 1;
    s.stores++;
    s.chain = (s.chain + 1) % CHAINS.length;
    let t = ri(s, TOWNS.length);
    if (t === s.town) t = (t + 1) % TOWNS.length;
    s.town = t;
    s.part = pickOf(s, SURNAMES);
    s.gyoseki = BAL.gyoseki.rehire;
  }
  s.m = null;
  s.week++;
  if (s.week >= BAL.career.weeks) {
    s.lastWinter = {
      age: ageOf(s),
      papers: s.winter,
      gyoseki: s.gyoseki,
      sales: s.winterSales,
      year: s.year,
      chain: s.chain,
      town: s.town,
      late: s.winterLate ?? 0,
      kubi: s.winterKubi ?? 0,
    };
    s.winter = zeroPapers();
    s.winterSales = 0;
    s.winterLate = 0;
    s.winterKubi = 0;
    s.spring = true;
    s.week = 0;
    s.year++;
    if (ageOf(s) >= BAL.career.endAge) {
      s.phase = 'retired';
      return;
    }
  }
  planNight(s);
}

/** 冬の週の名前（12月第1週 など） */
export function weekName(week: number): string {
  const months = ['12月', '1月', '2月'];
  return `${months[Math.floor(week / 4)]} 第${(week % 4) + 1}週`;
}

export function drain(s: State): GameEvent[] {
  const e = s.events;
  s.events = [];
  return e;
}

/** 時計の文字（5:07、翌0:30 など） */
export function clockText(min: number): string {
  const m = Math.floor(min);
  const h = Math.floor(m / 60);
  return `${h >= 24 ? '翌' + (h - 24) : h}:${String(m % 60).padStart(2, '0')}`;
}
