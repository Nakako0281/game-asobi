// バランスの数値と数式は、すべてこのファイルに置く。
// ゲーム本体（logic.ts）と自動プレイBot（tools/bot.ts）の両方がここを使う。
// M0：1朝の芯だけの版。雪原のマスを「刺す（タップ）」「掘る（長押し）」で、埋もれた店を探して開店する。
// M0.1：雪原は小さく始めて広げる。営業は 6:00〜翌1:00。1日の終わりに売上と始末書（奥さん 2026-12-11）
// M1：お給料（基本給＋早開け手当）で、ホームセンターの道具を買う（自腹）
// M2：業績がよいと社員が来て、悪いと減る。冬の評価が S・A なら大きい店へ栄転（雪原が広くなる）

export type Snow = 'light' | 'normal' | 'heavy';

export const BAL = {
  // 雪原の広さ（マス）。店は 2×2。これまでに遊んだ朝の数 upto まで、この広さ（M0.1：はじめは小さく）
  //   M0.2：4×5 は簡単すぎた（奥さん 2026-12-13）。縦横1つずつ増やした
  //   M2：最初の冬（慣れるまで）だけ この広さ。そのあとは店の格（ranks）で決まる
  fields: [
    { upto: 2, w: 5, h: 6 },
    { upto: 6, w: 6, h: 7 },
  ],
  // 店の格（M2：栄転）。大きい店ほど雪原が広く、埋まっている物も多い。売上とお給料も増える
  //   冬の評価が S・A なら1つ上へ（栄転）、クビになると1つ下へ（小さい店に再就職）
  //   画面に入るのは 9×14 まで。それより上の店は、雪が深い（depth 倍。歩く・刺す・掘るのが遅い）町にある
  //   A 評価での栄転は promoteA の格まで。それより上は S 評価のときだけ
  ranks: [
    { name: '小さな店', w: 6, h: 8, depth: 1 },
    { name: 'ふつうの店', w: 7, h: 10, depth: 1 },
    { name: '国道沿いの店', w: 8, h: 11, depth: 1 },
    { name: '駅前の大型店', w: 9, h: 12, depth: 1.1 },
    { name: '旗艦店', w: 9, h: 14, depth: 1.25 },
    { name: '空港の店', w: 9, h: 14, depth: 1.45 },
    { name: '豪雪地帯の本店', w: 9, h: 14, depth: 1.7 },
  ],
  promoteA: 2,
  // 1格ごとに いつもの日の売上が この割合ずつ増える
  rankSales: 0.3,

  // お給料（M1。円）：1朝ごとに 基本給（base ＋ perRank × 店の格）＋ 早開け手当（6:00 より早く見つけた1分ごとに perEarlyMin）
  //   報酬は時間ではなく腕前で出す（docs/lessons.md）。遅れても基本給は出る（失うものはない）
  //   M2.1：1冬が 6朝になったので、1朝の額を 2倍にした（道具が揃う年は そのまま）
  //   M2.3：昇給（奥さん「昇給制度ほしい」）。冬の評価ごとに 1朝の基本給が raise[評価] ずつ上がる（たまっていく）
  //     クビで 別の会社に移ると、たまった昇給は 半分になる
  pay: { base: 12000, perRank: 4000, perEarlyMin: 300, raise: { S: 500, A: 400, B: 250, C: 150, D: 0 } as Record<'S' | 'A' | 'B' | 'C' | 'D', number> },

  // 社員（M2）
  //   max：最大の人数。来る：業績が arrive 以上で、時間内の朝が streak 回続き、前に人が来て（減って）から gap 朝たったら
  //     （最初は firstAt 朝目から）。履歴書 3枚から1人選ぶ
  //   減る：業績が cut より下になると、いちばん最近来た人から（cutGap 朝あける）。だれを減らすかは選ばせない
  //   辞める：1人1朝ごとに quit × 種類の倍率（来て noQuitFirst 朝のあいだは辞めない）
  //   クビのとき：followAfter 朝いっしょに働いた人は follow の割合で ついてくる。ほかは前の店に残る
  //   empty：道具を持っていない人の掘る速さ（スコップの何倍）
  //   M2.1：1冬が 6朝になったので、朝の数で決めていたものを半分にした。辞めるときは「来月で辞めます」と先に言う
  staff: {
    max: 3,
    arrive: 95,
    streak: 2,
    gap: 3,
    firstAt: 4,
    cut: 50,
    cutGap: 2,
    quit: 0.025,
    noQuitFirst: 2,
    followAfter: 12,
    follow: 0.5,
    empty: 0.5,
    // パートさん（M2.3：奥さん「パートさんは 雪かきに 来たり来なかったり」）が その朝に来る割合
    partCome: 0.55,
  },
  // アルバイト（M2.1：奥さん「バイトは雪かきに参加せず、雇うと売上が少し上がる。高校生から大学生で、卒業したらいなくなる」）
  //   max：最大の人数。1人いると いつもの日の売上が salesUp 増える（2月は試験で来ないので増えない）
  //   履歴書の1枚が バイトの割合 share。春に学年が上がり、高校3年の次は toUni の割合で地元の大学へ（ほかは卒業していなくなる）。大学4年の次は卒業
  //   地元の子なので、店が変わる（栄転・クビ）と 前の店に残る
  //   M2.3：売上の増え方は 高校生 6%、大学生 8%（奥さん「差をつけてほしい」）
  baito: { max: 2, salesUp: { koko: 0.06, daigaku: 0.08 }, share: 0.35, toUni: 0.5 },
  // 埋まっている物の数（店と軽トラのほか）＝ マスの数 × density（少なくとも min）
  objects: { density: 0.13, min: 3 },

  // 時計（分。0時からの分）。start に雪原へ出て、open が開店時刻、close（翌1:00）までに開けられなければ臨時休業
  //   営業時間は 6:00〜翌1:00（奥さん 2026-12-11）
  clock: { start: 4 * 60, open: 6 * 60, close: 25 * 60 },
  // 4:00 → 6:00 の2時間を、実時間の何秒で進めるか（遅れてからも同じ速さで進む。1時間 = 20秒）
  morningSecs: 40,
  // 朝の最初に、時計が止まっている秒（「よーい」）
  readySecs: 1.2,

  // 雪夫が雪をこいで歩く速さ（マス/秒）は base ÷ (1 + perM × 雪の深さ)。遠くを行ったり来たりすると時間がかかる
  walk: { base: 4.2, perM: 0.45 },
  // ゾンデ棒を刺す：かかる秒は base + perM × 雪の深さ（このあいだは ほかのことができない）
  probe: { base: 0.3, perM: 0.2 },
  // 民家のうち、平らな屋根（無落雪屋根。北海道に多い）の割合。平らな手触りが「店かも」でしかなくなる
  flatHouse: 0.5,
  // 掘る：雪 1m を掘るのにかかる秒（いちばん速いとき）。押しはじめは slow 倍の速さで、ramp 秒で いちばん速くなる
  dig: { secsPerM: 1.6, slow: 0.5, ramp: 1.0 },

  // 雪の量。depth：深さ（m）、flags：雪の上に出ている自分の店ののぼり旗の数、pole：看板のポールが見えるか
  //   rivalFlag：よその店ののぼりが見えるか
  snow: {
    light: { depth: 0.9, flags: 1, pole: true, rivalFlag: true },
    normal: { depth: 1.6, flags: 0, pole: false, rivalFlag: true },
    heavy: { depth: 2.6, flags: 0, pole: false, rivalFlag: false },
  } as Record<Snow, { depth: number; flags: number; pole: boolean; rivalFlag: boolean }>,
  // 最初の この朝数は、必ず雪が少なく、のぼり旗も1本多く見える（奥さん：最初は必ず少量。M0.1：最初は簡単に）
  easyFirst: 2,
  // それより後の雪の量の出やすさ
  snowOdds: { light: 0.3, normal: 0.45, heavy: 0.25 } as Record<Snow, number>,

  // 売上（円）。いつもの1日（6:00〜翌1:00 全部開いていた日）の売上は base × 雪の倍率 × (1 ± spread)
  //   時間帯ごとの客の多さ hours[0] が 6時台、…、hours[18] が 0時台。朝の通勤・昼・夕方が多い
  //   開店が遅れると、開いていなかった時間の分だけ売上が減る
  sales: {
    base: 480000,
    spread: 0.08,
    snow: { light: 1.0, normal: 0.95, heavy: 0.86 } as Record<Snow, number>,
    hours: [0.8, 1.6, 1.5, 0.9, 0.8, 1.2, 1.6, 1.0, 0.7, 0.7, 0.9, 1.3, 1.4, 1.2, 1.0, 0.8, 0.6, 0.5, 0.4],
  },

  // 業績（本部の評価）。100 から始まり、0 になるとクビ
  //   遅れた朝は「減った売上の割合 × perLost」下がる（いちばん多くて maxLoss。臨時休業はこれ）
  //   時間内に開けた朝は ontime 戻る（max まで）
  //   M2.1：1冬が 6朝になったので、時間内の戻りを 5 → 3 にした（戻りが早いと クビが半分に減った）
  gyoseki: { start: 100, max: 100, perLost: 4.5, maxLoss: 45, ontime: 3, rehire: 80 },

  // 期間：40歳から60歳の定年まで（奥さん。あとで変えるかもしれない）
  //   1冬は 6朝（M2.1：奥さん「12月・1月・2月の中で、ひと月に2日 ランダムな日付で。1年が6ターン」）
  career: { startAge: 40, endAge: 60, weeks: 6 },
  months: [
    { name: '12月', days: 31 },
    { name: '1月', days: 31 },
    { name: '2月', days: 28 },
  ],
  perMonth: 2,
};

/** 実時間1秒で進む時計の分 */
export const MIN_PER_SEC = (BAL.clock.open - BAL.clock.start) / BAL.morningSecs;

/** これまでに遊んだ朝の数 n と店の格 rank での、雪原の広さ（最初の冬は小さく始める） */
export function fieldOf(n: number, rank = 0): { w: number; h: number } {
  const f = BAL.fields.find((x) => n < x.upto);
  const r = BAL.ranks[Math.max(0, Math.min(BAL.ranks.length - 1, rank))];
  if (f && f.w * f.h < r.w * r.h) return { w: f.w, h: f.h };
  return { w: r.w, h: r.h };
}

// ---------------------------------------------------------------- 道具（M1）

/**
 * 道具。雪夫は「探す道具」と「掘る道具」を1つずつ、社員は1人1つ持つ（持っている道具で 探す係・掘る係が決まる）
 *   probe：刺すのにかかる秒の倍率（小さいほど速い）、dig：掘る速さの倍率
 *   detect：刺したマスの まわり2マスに店があるかが分かる（金属探知機）
 *   fan：雪夫が掘りあてた人の証言の扇形の太さの倍率（聞き込み手帳）
 *   heavy：重機（元除雪車の運転手が持つと速い）
 * 自腹で買うので自分の物。クビになっても持っていける。辞めた人の道具は倉庫に残る
 */
export type ToolId = 'take' | 'alumi' | 'carbon' | 'techo' | 'detector' | 'scoop' | 'dump' | 'kogata' | 'josetsu' | 'shovel' | 'rotary';
export interface Tool {
  name: string;
  slot: 'search' | 'dig';
  price: number;
  probe: number;
  dig: number;
  detect: boolean;
  fan: number;
  heavy: boolean;
}
const tool = (name: string, slot: 'search' | 'dig', price: number, o: Partial<Tool> = {}): Tool => ({
  name,
  slot,
  price,
  probe: 1,
  dig: 1,
  detect: false,
  fan: 1,
  heavy: false,
  ...o,
});
// 掘る道具の倍率は ゆるやかに（重機で掘る時間がなくなると、探す7：掘る3 の芯がくずれる。M2 の Bot で ロータリー 6.5 倍だと掘る時間が1割を切った）
export const TOOLS: Record<ToolId, Tool> = {
  take: tool('竹のゾンデ棒', 'search', 3000),
  alumi: tool('アルミのゾンデ棒', 'search', 30000, { probe: 0.7 }),
  techo: tool('聞き込み手帳', 'search', 80000, { fan: 0.55 }),
  carbon: tool('カーボンのゾンデ棒', 'search', 120000, { probe: 0.45 }),
  detector: tool('金属探知機', 'search', 250000, { probe: 0.8, detect: true }),
  scoop: tool('スコップ', 'dig', 2000),
  dump: tool('ママさんダンプ', 'dig', 40000, { dig: 1.4 }),
  kogata: tool('小型除雪機', 'dig', 150000, { dig: 1.8 }),
  josetsu: tool('除雪機', 'dig', 400000, { dig: 2.3, heavy: true }),
  shovel: tool('ショベルカー', 'dig', 900000, { dig: 2.8, heavy: true }),
  rotary: tool('ロータリー除雪車', 'dig', 2000000, { dig: 3.4, heavy: true }),
};
/** ホームセンターの並び（安い順） */
export const SHOP: ToolId[] = ['scoop', 'take', 'dump', 'alumi', 'techo', 'carbon', 'kogata', 'detector', 'josetsu', 'shovel', 'rotary'];

// ---------------------------------------------------------------- 社員（M2）

export type StaffType = 'shinsotsu' | 'veteran' | 'plow' | 'jiichan' | 'nazo' | 'part' | 'baito';
/**
 * 社員の種類。speed：速さ（歩く・刺す・掘る）、grow：1朝ごとに育つ分（maxSpeed まで）、quit：辞めやすさの倍率
 *   smart：探す係のとき、手がかり（扇形・旗）の中を刺す（でなければ あちこち）、weight：履歴書に来やすさ
 */
export const STAFF_TYPES: Record<
  StaffType,
  { name: string; speed: number; grow: number; maxSpeed: number; quit: number; smart: boolean; weight: number; note: string }
> = {
  shinsotsu: { name: '新卒', speed: 0.6, grow: 0.04, maxSpeed: 1.3, quit: 2, smart: false, weight: 3, note: '朝ごとに育つ' },
  veteran: { name: 'ベテラン', speed: 1.0, grow: 0, maxSpeed: 1.0, quit: 0.4, smart: true, weight: 2, note: '辞めにくい' },
  plow: { name: '元除雪車の運転手', speed: 0.9, grow: 0, maxSpeed: 0.9, quit: 0.8, smart: false, weight: 1.5, note: '重機を持つと速い' },
  jiichan: { name: '地元のおじいちゃん', speed: 0.7, grow: 0, maxSpeed: 0.7, quit: 0.6, smart: true, weight: 1.5, note: '証言の扇形が細くなる' },
  nazo: { name: '謎の新人', speed: 1.4, grow: 0, maxSpeed: 1.4, quit: 1.5, smart: true, weight: 0.7, note: '何でもできる' },
  // パートさん（M2.3）：雪かきに 来たり来なかったり（BAL.staff.partCome）。来れば ベテランより速い
  part: { name: 'パート', speed: 1.1, grow: 0, maxSpeed: 1.1, quit: 0.5, smart: false, weight: 1.5, note: '来れば ベテランより速い。来ない朝もある' },
  // アルバイト（M2.1）：雪かきはしない。いると売上が上がる。種類の重みは使わない（BAL.baito.share で選ぶ）
  baito: { name: 'アルバイト', speed: 0, grow: 0, maxSpeed: 0, quit: 0, smart: false, weight: 0, note: 'レジと品出し' },
};
/** 元除雪車の運転手が重機を持ったときの速さの倍率、地元のおじいちゃんがいるときの扇形の倍率 */
export const PLOW_HEAVY = 1.7;
export const JIICHAN_FAN = 0.7;

/** 1朝のお給料：基本給 ＋ 早開け手当（6:00 より early 分 早く見つけた） */
export function payOf(rank: number, early: number, raise = 0): { base: number; bonus: number } {
  const p = BAL.pay;
  return { base: p.base + p.perRank * rank + raise, bonus: Math.max(0, Math.floor(early)) * p.perEarlyMin };
}

/** バイト1人で 売上が増える割合（高校生・大学生） */
export function baitoUp(school: 'koko' | 'daigaku' | undefined): number {
  return BAL.baito.salesUp[school ?? 'koko'];
}

/** 雪原の広さから、埋まっている物の数（店と軽トラのほか） */
export function objCount(w: number, h: number): number {
  return Math.max(BAL.objects.min, Math.round(w * h * BAL.objects.density));
}

/** 雪の深さ depth のマスを掘りきるのにかかる秒（いちばん速いとき） */
export function digSecs(depth: number): number {
  return depth * BAL.dig.secsPerM;
}

/** 雪の深さ depth のときの、歩く速さ（マス/秒） */
export function walkSpeed(depth: number): number {
  return BAL.walk.base / (1 + BAL.walk.perM * depth);
}

/** 雪の深さ depth のマスに、ゾンデ棒を刺すのにかかる秒 */
export function probeSecs(depth: number): number {
  return BAL.probe.base + BAL.probe.perM * depth;
}

/** 押しつづけた秒 held での、掘る速さの倍率（0〜1） */
export function digSpeed(held: number): number {
  const d = BAL.dig;
  return d.slow + (1 - d.slow) * Math.min(1, held / d.ramp);
}

/** 時刻 t（分）から翌1:00 までに来る客の割合（0〜1）。6:00 より前は 1 */
export function salesShare(t: number): number {
  const hs = BAL.sales.hours;
  const total = hs.reduce((a, b) => a + b, 0);
  let got = 0;
  for (let i = 0; i < hs.length; i++) {
    const a = BAL.clock.open + i * 60;
    const open = Math.max(0, Math.min(60, a + 60 - Math.max(a, t)));
    got += (hs[i] * open) / 60;
  }
  return got / total;
}

/**
 * 1日の終わりの書類。間に合った日は「始末書なし」（奥さん 2026-12-11：書類は始末書という形。間に合えば書かずに済む）
 * 遅れた分だけ文が重くなり、確認の判子が増える（stamps：STAMPERS の何人目まで押すか）
 */
export type Paper = 'none' | 's1' | 's2' | 's3' | 's4' | 's5' | 'kyugyo';
export const PAPERS: { id: Paper; upto: number; stamps: number }[] = [
  { id: 'none', upto: 0, stamps: 0 },
  { id: 's1', upto: 10, stamps: 1 },
  { id: 's2', upto: 30, stamps: 2 },
  { id: 's3', upto: 60, stamps: 3 },
  { id: 's4', upto: 180, stamps: 4 },
  { id: 's5', upto: Infinity, stamps: 5 },
  { id: 'kyugyo', upto: Infinity, stamps: 5 },
];
/** 確認の判子を押す人（重いほど上の人まで） */
export const STAMPERS = ['店長', 'SV', '部長', '本部長', '社長'];

export function paperOf(lateMin: number, closed: boolean): Paper {
  if (closed) return 'kyugyo';
  return PAPERS.find((p) => lateMin <= p.upto)!.id;
}
export const stampsOf = (p: Paper) => PAPERS.find((x) => x.id === p)!.stamps;
