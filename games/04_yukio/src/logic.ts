// ルール本体。画面にも音にも依存しない（Bot からも動く）
// 1朝 = 4:00 に雪原へ出て、埋もれた自分の店を探し、入口を掘って開店するまで。6:00 を過ぎた分だけ遅れ、売上が減る
// 遅れても翌1:00 までに開ければ営業できる。1:00 を過ぎたら臨時休業（M0.1：奥さん 2026-12-11）
// 探す（7割）：刺す（タップ）で手触りが分かる。外れの家や人を掘ると、店の方角を教えてくれる（扇形）
// 掘る（3割）：押している間だけ掘れる。押しつづけるほど速い
// 遅れた分だけ業績が下がり、0 でクビ → 別のチェーンに再就職して続ける。40歳から60歳の定年まで（1冬12朝）
// M1：お給料（基本給＋早開け手当）で道具を買う。M2：社員が自分で動く（探す係は刺す、掘る係は雪夫が掘りはじめたマスを掘る）。栄転
import {
  BAL,
  JIICHAN_FAN,
  MIN_PER_SEC,
  type Paper,
  PLOW_HEAVY,
  STAFF_TYPES,
  type Snow,
  type StaffType,
  TOOLS,
  type ToolId,
  digSecs,
  digSpeed,
  fieldOf,
  objCount,
  paperOf,
  payOf,
  baitoUp,
  probeSecs,
  salesShare,
  walkSpeed,
} from './balance';
import { CHAINS, CHAT_ODDS, CHATTER, FORECAST, KINDS, LINES, PART_ABSENT, QUIT_WHY, type Feel, type ObjKind, SURNAMES, TOWNS, dirName } from './data/world';

export const SAVE_VERSION = 5; // M2.3：昇給・パートさん（M2.1：1冬6朝（日付）・アルバイト・辞める予告。2〜4 のセーブは migrate で引きつぐ）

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
  /** 証言の扇形の半分の角度（度）。掘りあてたときに決まる（聞き込み手帳・地元のおじいちゃんで細くなる） */
  half: number;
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
  /** 金属探知機で刺したとき：まわり2マスに店があるか（探知機なしなら null） */
  near: boolean | null;
}

/** 社員（M2） */
export interface Staff {
  id: number;
  name: string;
  type: StaffType;
  tool: ToolId | null;
  /** 来た朝（s.mornings）と、いっしょに働いた朝の数 */
  since: number;
  worked: number;
  /** 来た年（s.year）。「工藤（3年目）」の表記に使う */
  year: number;
  /** アルバイト（type 'baito'）の学校と学年（高校1〜3年、大学1〜4年） */
  school?: 'koko' | 'daigaku';
  nen?: number;
  /** 「来月で辞めます」と言った人：この月（BAL.months の番号。3 は春）になったら辞める */
  leaving?: { month: number; why: string };
}
/** 辞めた（去った）社員。歴代の社員名簿 */
export interface Alumnus {
  name: string;
  type: StaffType;
  worked: number;
  why: string;
}
/** 前の晩に出す知らせ（社員が来た・辞めた・減らされた・ついてきた、栄転） */
export interface Notice {
  /** announce：辞めると言われた、bye：最後の出勤、graduate：バイトの卒業、spy：謎の新人が来なくなった（この4つは場面を出す） */
  kind: 'quit' | 'cut' | 'follow' | 'stay' | 'hired' | 'announce' | 'bye' | 'graduate' | 'spy' | 'info';
  text: string;
  who?: string;
  /** 場面で出す 本人の言葉と、絵のための種類・「○年目」 */
  say?: string;
  type?: StaffType;
  years?: number;
}

/** 朝の雪原にいる社員 */
export interface Crew {
  sid: number;
  name: string;
  type: StaffType;
  role: 'search' | 'dig';
  tool: ToolId | null;
  speed: number;
  x: number;
  y: number;
  act: 'idle' | 'walk' | 'probe' | 'dig';
  target: number;
  left: number;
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
  /** 店の格（M2） */
  rank?: number;
  /** この冬の評価で 上がった1朝のお給料（M2.3） */
  raise?: number;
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
  /** 社員（M2）と、掘る係が集まるマス（雪夫が最後に掘りはじめたマス。-1 で なし）、社員が刺した回数 */
  crew: Crew[];
  helpCell: number;
  crewProbes: number;
  /** 雪夫の道具（その朝の） */
  search: ToolId;
  digTool: ToolId;
  /** 来なかったパートさん（M2.3）と その理由 */
  absent: { name: string; why: string }[];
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
  /** 日付（月×100＋日。12月8日 は 8、1月28日 は 128）と、来ていたバイトの数と 売上の上がり分（割合） */
  date: number;
  baito: number;
  salesUp: number;
  /** お給料（M1）：基本給・早開け手当（円）と、早く見つけた分 */
  payBase: number;
  payBonus: number;
  early: number;
  /** その朝 来ていた社員の数と、店の格 */
  crew: number;
  rank: number;
}

export type Phase = 'night' | 'morning' | 'result' | 'retired';

export type GameEvent =
  | { t: 'probe'; cell: number; feel: Feel; by?: number }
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
  /** M1：お金（円）、雪夫の道具（探す・掘る）、倉庫の道具 */
  money: number;
  gear: { search: ToolId; dig: ToolId };
  storage: ToolId[];
  /** M2：店の格・栄転の回数・社員・歴代の社員・時間内の朝の連続・前に人が来た（減った）朝・履歴書・知らせ */
  rank: number;
  promos: number;
  staff: Staff[];
  alumni: Alumnus[];
  streak: number;
  staffAt: number;
  nextId: number;
  offer: Staff[] | null;
  notices: Notice[];
  /** 栄転したとき（評価書のあとに辞令を出す。見たら null） */
  promo: { from: number; to: number } | null;
  /** M2.1：この冬の6朝の日付（月×100＋日）、アルバイト、パートさんが「手伝いに行こうか」と言ったか */
  dates: number[];
  baito: Staff[];
  partHelp: boolean;
  /** M2.3：昇給でたまった 1朝のお給料の上乗せ（円） */
  raise: number;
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
    money: 0,
    gear: { search: 'take', dig: 'scoop' },
    storage: [],
    rank: 0,
    promos: 0,
    staff: [],
    alumni: [],
    streak: 0,
    staffAt: 0,
    nextId: 1,
    offer: null,
    notices: [],
    promo: null,
    dates: [],
    baito: [],
    partHelp: false,
    raise: 0,
    nextSnow: 'light',
    forecast: '',
    phase: 'night',
    m: null,
    last: null,
    events: [],
  };
  s.town = ri(s, TOWNS.length);
  s.part = pickOf(s, SURNAMES);
  s.dates = planDates(s);
  planNight(s);
  return s;
}

/** この冬の日付：12月・1月・2月から 2日ずつ、ばらばらに選んで並べる（M2.1：奥さん） */
export function planDates(s: State): number[] {
  const out: number[] = [];
  BAL.months.forEach((mo, i) => {
    const days = new Set<number>();
    while (days.size < BAL.perMonth) days.add(1 + ri(s, mo.days));
    [...days].sort((a, b) => a - b).forEach((d) => out.push(i * 100 + d));
  });
  return out;
}

/** 日付の名前（12月8日） */
export function dayName(code: number): string {
  return `${BAL.months[Math.floor(code / 100)].name}${code % 100}日`;
}

/** いまの朝の月（0：12月、1：1月、2：2月） */
export const monthOf = (s: State, week = s.week) => Math.floor((s.dates[Math.min(week, s.dates.length - 1)] ?? 0) / 100);

/** 社員・バイトの「○年目」 */
export const yearsOf = (s: State, st: Staff) => s.year - (st.year ?? s.year) + 1;

/** 学年の名前（高校2年） */
export const nenName = (st: Staff) => (st.school === 'daigaku' ? `大学${st.nen}年` : `高校${st.nen}年`);

/** セーブから戻す（2 の版は 道具と社員なしで引きつぐ。ほかの版なら最初から） */
export function migrate(raw: unknown): State | null {
  const o = raw as Partial<State> | null;
  if (!o || (o.v !== SAVE_VERSION && o.v !== 2 && o.v !== 3 && o.v !== 4)) return null;
  const s = newState(o.seed ?? 1);
  const v = o.v;
  Object.assign(s, o);
  if (v === 2) {
    // M0.2 までは 3冬目から 7×10（ふつうの店）だった
    s.rank = s.mornings >= 24 ? 1 : 0;
  }
  if (v === 2 || v === 3) {
    // M2.1：1冬が 12週 → 6朝（日付）。大学生バイトは アルバイトへ
    s.dates = planDates(s);
    s.week = Math.min(BAL.career.weeks - 1, Math.floor(s.week / 2));
    s.baito = [];
    s.partHelp = false;
    for (const st of s.staff.slice()) {
      st.year ??= s.year - Math.floor(st.worked / BAL.career.weeks);
      if ((st.type as string) === 'student') {
        s.staff = s.staff.filter((x) => x !== st);
        if (st.tool) s.storage.push(st.tool);
        s.baito.push({ ...st, type: 'baito', tool: null, school: 'daigaku', nen: 2 });
      }
    }
    if (s.offer) s.offer = s.offer.filter((x) => (x.type as string) !== 'student').map((x) => ({ ...x, year: s.year }));
    if (s.offer && !s.offer.length) s.offer = null;
  }
  // M2.3：昇給は 0 から（newState の値のまま）
  s.raise ??= 0;
  s.v = SAVE_VERSION;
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
  if (rand(s) < CHAT_ODDS[s.nextSnow]) {
    s.forecast = pickOf(s, CHATTER);
    s.partHelp = false;
  } else {
    const f = pickOf(s, FORECAST[s.nextSnow]);
    s.forecast = f.t;
    s.partHelp = !!f.help;
  }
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
  const o: Obj = { kind, x: pos.x, y: pos.y, w: k.w, h: k.h, found: false, ang: 0, line: '', name: '', feel: k.feel, half: 0 };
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
  const { w: gw, h: gh } = fieldOf(s.mornings, s.rank);
  const m: Morning = {
    gw,
    gh,
    snow,
    depth: BAL.snow[snow].depth * BAL.ranks[Math.min(s.rank, BAL.ranks.length - 1)].depth,
    cells: Array.from({ length: gw * gh }, () => ({ obj: -1, feel: null, dug: 0, poke: null, near: null })),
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
    crew: [],
    helpCell: -1,
    crewProbes: 0,
    search: s.gear.search,
    digTool: s.gear.dig,
    absent: [],
  };
  // 社員（バイトは雪かきをしない）。パートさんは 来たり来なかったり（M2.3）
  const here = s.staff.filter((st) => {
    if (st.type !== 'part' || rand(s) < BAL.staff.partCome) return true;
    m.absent.push({ name: st.name, why: pickOf(s, PART_ABSENT) });
    return false;
  });
  here.forEach((st, i) => {
    const role = st.tool && TOOLS[st.tool].slot === 'search' ? 'search' : 'dig';
    m.crew.push({
      sid: st.id,
      name: st.name,
      type: st.type,
      role,
      tool: st.tool,
      speed: speedOf(st),
      x: gw / 2 + (i % 2 ? 1 : -1) * (0.8 + Math.floor(i / 2) * 0.8),
      y: gh + 0.4,
      act: 'idle',
      target: -1,
      left: 0,
    });
  });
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
  // 掘る係の社員は、雪夫が掘りはじめたマスに集まる（手を離しても、掘りきるまで掘ってくれる）
  m.helpCell = c;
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
  stepCrew(s, dt);
  if (s.phase !== 'morning') return;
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
      if (m.walk.then === 'probe') m.probing = { cell: m.walk.cell, left: probeSecs(m.depth) * TOOLS[m.search].probe };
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
      if (m.cells[c].feel === null) {
        const f = feelOf(m, c);
        m.cells[c].feel = f;
        if (TOOLS[m.search].detect) m.cells[c].near = storeNear(m, c);
        s.events.push({ t: 'probe', cell: c, feel: f });
      }
    }
    return;
  }
  if (m.holding && m.digCell >= 0 && diggable(m, m.digCell)) {
    m.digT += dt;
    m.held += dt;
    const cell = m.cells[m.digCell];
    cell.dug = Math.min(1, cell.dug + (dt * digSpeed(m.held) * TOOLS[m.digTool].dig) / digSecs(m.depth));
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
  if (m.digCell === c) {
    m.holding = false;
    m.held = 0;
    m.digCell = -1;
  }
  if (m.helpCell === c) m.helpCell = -1;
  cell.feel = feelOf(m, c);
  s.events.push({ t: 'dug', cell: c, obj: cell.obj });
  if (cell.obj < 0) return;
  const o = m.objs[cell.obj];
  if (!o.found) {
    o.found = true;
    o.half = halfOf(s, m, o.kind);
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
  // バイトがいると売上が上がる（2月は試験で来ない）
  const baitoHere = monthOf(s) === 2 ? 0 : s.baito.length;
  const up = monthOf(s) === 2 ? 0 : s.baito.reduce((a, b) => a + baitoUp(b.school), 0);
  const full =
    Math.round((BAL.sales.base * (1 + BAL.rankSales * s.rank) * (1 + up) * BAL.sales.snow[m.snow] * (1 + (rand(s) * 2 - 1) * BAL.sales.spread)) / 10) *
    10;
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
  // お給料（遅れても基本給は出る。早く見つけた分だけ手当）
  const early = late > 0 ? 0 : Math.max(0, BAL.clock.open - openAt);
  const pay = payOf(s.rank, early, s.raise);
  s.money += pay.base + pay.bonus;
  s.streak = late > 0 ? 0 : s.streak + 1;
  for (const st of s.staff) if (m.crew.some((c) => c.sid === st.id)) st.worked++;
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
    date: s.dates[s.week] ?? 0,
    baito: baitoHere,
    salesUp: up,
    payBase: pay.base,
    payBonus: pay.bonus,
    early: Math.floor(early),
    crew: m.crew.length,
    rank: s.rank,
  };
  s.last = r;
  s.mornings++;
  s.phase = 'result';
  s.events.push({ t: 'result', r });
}

/** 書類を読んだあと：クビなら再就職し、社員の出入りを決めて、次の朝（冬が終われば次の年）の前の晩へ */
export function nextWeek(s: State) {
  if (s.phase !== 'result') return;
  s.notices = [];
  const S = BAL.staff;
  if (s.last?.fired) {
    s.kubi++;
    s.winterKubi = (s.winterKubi ?? 0) + 1;
    s.stores++;
    s.chain = (s.chain + 1) % CHAINS.length;
    moveTown(s);
    s.gyoseki = BAL.gyoseki.rehire;
    s.rank = Math.max(0, s.rank - 1);
    // 別の会社なので、たまった昇給は 半分に（M2.3）
    if (s.raise > 0) {
      s.raise = Math.floor(s.raise / 2 / 100) * 100;
      s.notices.push({ kind: 'info', text: `新しい会社なので、お給料の上乗せは 半分（1朝 ${s.raise.toLocaleString()}円）に なった` });
    }
    s.streak = 0;
    // 社員は店に残る。長くいっしょに働いた人は ついてくることがある。道具は自腹なので全部持っていく
    for (const st of s.staff.slice()) {
      if (!st.leaving && st.worked >= S.followAfter && rand(s) < S.follow) {
        s.notices.push({ kind: 'follow', who: st.name, text: `${st.name}さん「店長に ついていきます」` });
      } else leave(s, st, '前の店に残った', 'stay');
    }
    baitoStay(s);
    s.staffAt = s.mornings;
  } else {
    // ときどき「来月で辞めます」と言われる（理由つき）。謎の新人は ある日 来なくなる
    for (const st of s.staff.slice()) {
      if (st.leaving || s.mornings - st.since < S.noQuitFirst) continue;
      if (rand(s) >= S.quit * STAFF_TYPES[st.type].quit) continue;
      if (st.type === 'nazo' && rand(s) < 0.6) {
        leave(s, st, 'じつは しばれ堂のスパイだった', 'spy');
        continue;
      }
      const q = pickOf(s, QUIT_WHY);
      const mo = monthOf(s);
      // 来月いっぱいは働く。2月に言われたら この冬いっぱい
      st.leaving = { month: Math.min(BAL.months.length, mo + 2), why: q.why };
      const when = mo >= BAL.months.length - 1 ? 'この冬で' : '来月で';
      s.notices.push({
        kind: 'announce',
        who: st.name,
        type: st.type,
        years: yearsOf(s, st),
        say: `店長、ちょっと いいですか。\n${q.say}\n${when} 辞めます。`,
        text: `${st.name}さんが「${when} 辞めます」（${q.why}）`,
      });
    }
    // 業績が下がると、本部が人を減らす（いちばん最近来た人から。選ばせない）
    if (s.gyoseki < S.cut && s.staff.length && s.mornings - s.staffAt >= S.cutGap) {
      const st = s.staff[s.staff.length - 1];
      leave(s, st, '本部の判断で異動', 'cut');
      s.staffAt = s.mornings;
    }
  }
  s.m = null;
  s.week++;
  const spring = s.week >= BAL.career.weeks;
  // 辞めると言った人は、その月になったら（冬が終わったら）最後の出勤
  for (const st of s.staff.slice()) {
    if (st.leaving && (spring || monthOf(s) >= st.leaving.month)) leave(s, st, st.leaving.why, 'bye');
  }
  if (spring) {
    const w: Winter = {
      age: ageOf(s),
      papers: s.winter,
      gyoseki: s.gyoseki,
      sales: s.winterSales,
      year: s.year,
      chain: s.chain,
      town: s.town,
      late: s.winterLate ?? 0,
      kubi: s.winterKubi ?? 0,
      rank: s.rank,
    };
    // 昇給（M2.3）：冬の評価で 1朝のお給料が上がる
    w.raise = BAL.pay.raise[gradeOf(w)];
    s.raise += w.raise;
    s.lastWinter = w;
    s.winter = zeroPapers();
    s.winterSales = 0;
    s.winterLate = 0;
    s.winterKubi = 0;
    s.spring = true;
    s.week = 0;
    s.year++;
    s.dates = planDates(s);
    if (ageOf(s) >= BAL.career.endAge) {
      s.phase = 'retired';
      return;
    }
    // バイトの学年が上がる。高校3年の次は 地元の大学へ（ほかは卒業）、大学4年の次は卒業
    for (const b of s.baito.slice()) {
      b.nen = (b.nen ?? 1) + 1;
      if (b.school === 'koko' && b.nen > 3) {
        if (rand(s) < BAL.baito.toUni) {
          b.school = 'daigaku';
          b.nen = 1;
          s.notices.push({ kind: 'info', who: b.name, text: `バイトの ${b.name}さんは 地元の大学に 進学。春からも よろしく！` });
        } else graduate(s, b, '高校を 卒業して、\n春から 札幌で 働きます！');
      } else if (b.school === 'daigaku' && b.nen > 4) graduate(s, b, '大学を 卒業して、\n就職が 決まりました！');
    }
    // 栄転：冬の評価が S（大きい店までは A でも）なら、同じチェーンの大きい店へ（社員もいっしょに。バイトは地元に残る）
    const g = gradeOf(w);
    if ((g === 'S' || (g === 'A' && s.rank < BAL.promoteA)) && s.rank < BAL.ranks.length - 1) {
      s.promo = { from: s.rank, to: s.rank + 1 };
      s.rank++;
      s.promos++;
      moveTown(s);
      baitoStay(s);
    }
  }
  // 業績がよい朝が続くと、本部が人を送ってくれる（履歴書3枚から1人選ぶ。バイトの子の履歴書もまじる）
  const room = s.staff.length < S.max || s.baito.length < BAL.baito.max;
  if (!s.offer && room && s.mornings >= S.firstAt && s.gyoseki >= S.arrive && s.streak >= S.streak && s.mornings - s.staffAt >= S.gap) {
    s.offer = [0, 1, 2].map(() => newStaff(s));
  }
  planNight(s);
}

function moveTown(s: State) {
  let t = ri(s, TOWNS.length);
  if (t === s.town) t = (t + 1) % TOWNS.length;
  s.town = t;
  s.part = pickOf(s, SURNAMES);
}

/** 店が変わると、バイトの子（地元の高校生・大学生）は 前の店に残る */
function baitoStay(s: State) {
  for (const b of s.baito.slice()) leave(s, b, '地元の子なので 前の店に残った', 'stay');
}

function graduate(s: State, b: Staff, say: string) {
  leave(s, b, '卒業', 'graduate', say);
}

/** 社員・バイトが去る（道具は倉庫に残る） */
function leave(s: State, st: Staff, why: string, kind: Notice['kind'], say?: string) {
  s.staff = s.staff.filter((x) => x !== st);
  s.baito = s.baito.filter((x) => x !== st);
  if (st.tool) s.storage.push(st.tool);
  s.alumni.push({ name: st.name, type: st.type, worked: st.worked, why });
  const years = yearsOf(s, st);
  const text =
    kind === 'cut'
      ? `本部より：${st.name}さんを 他店へ異動とします`
      : kind === 'stay'
        ? `${st.name}さんは ${why === '前の店に残った' ? '前の店に残った' : why}`
        : kind === 'bye'
          ? `${st.name}さんは 今日で 最後の出勤だった（${why}）`
          : kind === 'graduate'
            ? `バイトの ${st.name}さんが 卒業した`
            : kind === 'spy'
              ? `${st.name}さんが 来なくなった`
              : `${st.name}さんが 辞めた（${why}）`;
  const sayText =
    kind === 'bye'
      ? years >= 2
        ? `店長、${years}年間、\nお世話に なりました！`
        : '店長、短い間でしたけど、\nお世話に なりました！'
      : kind === 'spy'
        ? `${st.name}さんの ロッカーに、\n「しばれ堂」の 社員証が 落ちていた…`
        : say;
  s.notices.push({ kind, who: st.name, text, type: st.type, years, say: sayText });
}

/** 履歴書1枚（種類は重みつきで選ぶ。バイトの子も まじる。名字は いまの人・パートさんと かぶらない） */
export function newStaff(s: State): Staff {
  const staffRoom = s.staff.length < BAL.staff.max;
  const baitoRoom = s.baito.length < BAL.baito.max;
  let type: StaffType = 'baito';
  if (staffRoom && (!baitoRoom || rand(s) >= BAL.baito.share)) {
    const types = (Object.keys(STAFF_TYPES) as StaffType[]).filter((t) => t !== 'baito');
    let r = rand(s) * types.reduce((a, t) => a + STAFF_TYPES[t].weight, 0);
    type = types[0];
    for (const t of types) {
      r -= STAFF_TYPES[t].weight;
      if (r < 0) {
        type = t;
        break;
      }
    }
  }
  const used = new Set([s.part, ...s.staff.map((x) => x.name), ...s.baito.map((x) => x.name)]);
  let name = pickOf(s, SURNAMES);
  for (let i = 0; i < 10 && used.has(name); i++) name = pickOf(s, SURNAMES);
  const st: Staff = { id: 0, name, type, tool: null, since: 0, worked: 0, year: s.year };
  if (type === 'baito') {
    st.school = rand(s) < 0.55 ? 'koko' : 'daigaku';
    st.nen = 1 + ri(s, st.school === 'koko' ? 2 : 3);
  }
  return st;
}

/** 履歴書から1人雇う（i < 0 なら見送る） */
export function hire(s: State, i: number) {
  const o = s.offer;
  if (!o) return;
  s.offer = null;
  s.staffAt = s.mornings;
  if (i < 0 || !o[i]) return;
  const st = { ...o[i], id: s.nextId++, since: s.mornings, worked: 0, year: s.year };
  if (st.type === 'baito') {
    if (s.baito.length >= BAL.baito.max) return;
    s.baito.push(st);
    s.notices.push({ kind: 'hired', who: st.name, text: `バイトの ${st.name}さん（${nenName(st)}）が来た` });
    return;
  }
  if (s.staff.length >= BAL.staff.max) return;
  s.staff.push(st);
  s.notices.push({ kind: 'hired', who: st.name, text: `${st.name}さん（${STAFF_TYPES[st.type].name}）が来た` });
}

/** 社員の速さ（新卒は育つ） */
export function speedOf(st: Staff): number {
  const t = STAFF_TYPES[st.type];
  return Math.min(t.maxSpeed, t.speed + t.grow * st.worked);
}

// ---------------------------------------------------------------- 道具（M1）

/** ホームセンターで買う。雪夫の今の道具より強ければ持ちかえる（前の道具は倉庫へ） */
export function buy(s: State, id: ToolId): boolean {
  const t = TOOLS[id];
  if (s.money < t.price) return false;
  s.money -= t.price;
  s.storage.push(id);
  const cur = s.gear[t.slot];
  if (toolRank(id) > toolRank(cur)) equipYukio(s, id);
  return true;
}

/** 道具の強さの順（同じ種類の中で比べる。探す道具は ゾンデ棒の速さ、手帳・探知機は別の良さ） */
export function toolRank(id: ToolId): number {
  const t = TOOLS[id];
  return t.slot === 'dig' ? t.dig : t.price;
}

/** 雪夫が倉庫の道具を持つ（同じ種類の今の道具は倉庫へ） */
export function equipYukio(s: State, id: ToolId) {
  const i = s.storage.indexOf(id);
  if (i < 0) return;
  const slot = TOOLS[id].slot;
  s.storage.splice(i, 1);
  s.storage.push(s.gear[slot]);
  s.gear[slot] = id;
}

/** 社員に倉庫の道具を持たせる（null で 手ぶらに。前の道具は倉庫へ） */
export function equipStaff(s: State, sid: number, id: ToolId | null) {
  const st = s.staff.find((x) => x.id === sid);
  if (!st) return;
  if (id !== null) {
    const i = s.storage.indexOf(id);
    if (i < 0) return;
    s.storage.splice(i, 1);
  }
  if (st.tool) s.storage.push(st.tool);
  st.tool = id;
}

/** 道具を売る（倉庫から。半額） */
export function sell(s: State, id: ToolId): boolean {
  const i = s.storage.indexOf(id);
  if (i < 0) return false;
  s.storage.splice(i, 1);
  s.money += Math.floor(TOOLS[id].price / 2);
  return true;
}

// ---------------------------------------------------------------- 年度末の評価（評価書と栄転）

export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';

/** 総合評価：定刻に開けた回数で決める。臨時休業があれば C まで、クビになった冬は D */
export function gradeOf(w: Winter): Grade {
  const n = BAL.career.weeks;
  const ok = w.papers.none;
  // 6朝のうち：6回 S、5回 A、4回 B、2〜3回 C、それより下 D（M2.1：1冬 6朝）
  let g: Grade = ok >= n ? 'S' : ok >= n - 1 ? 'A' : ok >= n - 2 ? 'B' : ok >= n - 4 ? 'C' : 'D';
  if (w.papers.kyugyo > 0 && (g === 'S' || g === 'A' || g === 'B')) g = 'C';
  if ((w.kubi ?? 0) > 0) g = 'D';
  return g;
}

// ---------------------------------------------------------------- 社員の朝（M2。プレイヤーは頭、社員は手）

/** 証言の扇形の太さ（聞き込み手帳・地元のおじいちゃん で細くなる） */
function halfOf(s: State, m: Morning, kind: ObjKind): number {
  const cl = KINDS[kind].clue;
  if (cl.t !== 'dir') return 0;
  let h = cl.half * TOOLS[m.search].fan;
  if (m.crew.some((c) => c.type === 'jiichan')) h *= JIICHAN_FAN;
  return Math.max(6, h);
}

/** マス c の まわり2マスに店があるか（金属探知機） */
function storeNear(m: Morning, c: number): boolean {
  const { x, y } = cellXY(m, c);
  const st = m.objs[m.store];
  const dx = Math.max(st.x - x, 0, x - (st.x + st.w - 1));
  const dy = Math.max(st.y - y, 0, y - (st.y + st.h - 1));
  return Math.max(dx, dy) <= 2;
}

/** 探す係が次に刺すマス（手がかりを読む人は、扇形・旗・軽トラの近くから） */
function crewPick(s: State, m: Morning, cr: Crew): number {
  const busy = new Set<number>();
  for (const o of m.crew) if (o !== cr && o.target >= 0) busy.add(o.target);
  if (m.probing) busy.add(m.probing.cell);
  if (m.walk) busy.add(m.walk.cell);
  const open: number[] = [];
  for (let c = 0; c < m.cells.length; c++) {
    const cell = m.cells[c];
    if (cell.feel !== null || cell.dug >= 1 || busy.has(c)) continue;
    if (cell.obj >= 0 && m.objs[cell.obj].found) continue;
    open.push(c);
  }
  if (!open.length) return -1;
  let pool = open;
  if (STAFF_TYPES[cr.type].smart) {
    const fit = open.filter((c) => {
      const p = cellXY(m, c);
      for (const o of m.objs) {
        if (!o.found || o.kind === 'store') continue;
        const cl = KINDS[o.kind].clue;
        const oc = centerOf(o);
        if (cl.t === 'dir') {
          const a = (Math.atan2(p.y + 0.5 - oc.y, p.x + 0.5 - oc.x) * 180) / Math.PI;
          const d = Math.abs(((((a - o.ang) % 360) + 540) % 360) - 180);
          if (d > o.half + 12) return false;
        }
        if (cl.t === 'near' && Math.max(Math.abs(p.x - o.x), Math.abs(p.y - o.y)) > 2) return false;
      }
      for (let k = 0; k < m.cells.length; k++) {
        const pk = m.cells[k].poke;
        if (pk !== 'flag' && pk !== 'pole') continue;
        const q = cellXY(m, k);
        if (Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) > 2) return false;
      }
      return true;
    });
    if (fit.length) pool = fit;
  }
  // 近いマスから（歩く時間をむだにしない）。少しばらつかせる
  pool = pool.slice().sort((a, b) => {
    const pa = cellXY(m, a);
    const pb = cellXY(m, b);
    return Math.hypot(pa.x + 0.5 - cr.x, pa.y + 0.5 - cr.y) - Math.hypot(pb.x + 0.5 - cr.x, pb.y + 0.5 - cr.y);
  });
  return pool[Math.min(pool.length - 1, ri(s, 3))];
}

function stepCrew(s: State, dt: number) {
  const m = s.m!;
  for (const cr of m.crew) {
    if (s.phase !== 'morning') return;
    if (cr.act === 'idle') {
      if (cr.role === 'search') cr.target = crewPick(s, m, cr);
      else cr.target = m.helpCell >= 0 && diggable(m, m.helpCell) ? m.helpCell : -1;
      if (cr.target >= 0) cr.act = 'walk';
      continue;
    }
    // 掘る係は、雪夫が別のマスを掘りはじめたら そちらへ
    if (cr.role === 'dig' && cr.target !== m.helpCell) {
      cr.act = 'idle';
      cr.target = -1;
      continue;
    }
    const cell = m.cells[cr.target];
    if (cr.act === 'walk') {
      const { x, y } = cellXY(m, cr.target);
      const dx = x + 0.5 - cr.x;
      const dy = y + 0.5 - cr.y;
      const d = Math.hypot(dx, dy);
      const v = walkSpeed(m.depth) * (0.7 + 0.3 * cr.speed) * dt;
      if (d <= v) {
        cr.x = x + 0.5;
        cr.y = y + 0.5;
        if (cr.role === 'search') {
          cr.act = 'probe';
          cr.left = (probeSecs(m.depth) * TOOLS[cr.tool ?? 'take'].probe) / cr.speed;
        } else cr.act = 'dig';
      } else {
        cr.x += (dx / d) * v;
        cr.y += (dy / d) * v;
      }
      continue;
    }
    if (cr.act === 'probe') {
      cr.left -= dt;
      if (cr.left > 0) continue;
      if (cell.feel === null && cell.dug < 1) {
        const f = feelOf(m, cr.target);
        cell.feel = f;
        if (cr.tool && TOOLS[cr.tool].detect) cell.near = storeNear(m, cr.target);
        m.crewProbes++;
        s.events.push({ t: 'probe', cell: cr.target, feel: f, by: cr.sid });
      }
      cr.act = 'idle';
      cr.target = -1;
      continue;
    }
    // 掘る（雪夫といっしょに。速さは足し算）
    if (!diggable(m, cr.target)) {
      cr.act = 'idle';
      cr.target = -1;
      continue;
    }
    let rate = cr.tool ? TOOLS[cr.tool].dig : BAL.staff.empty;
    if (cr.type === 'plow' && cr.tool && TOOLS[cr.tool].heavy) rate *= PLOW_HEAVY;
    rate *= cr.speed;
    cell.dug = Math.min(1, cell.dug + (dt * rate) / digSecs(m.depth));
    if (cell.dug >= 1) {
      dugOut(s, cr.target);
      cr.act = 'idle';
      cr.target = -1;
    }
  }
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
