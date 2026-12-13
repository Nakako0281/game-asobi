// バランスの数値と数式は、すべてこのファイルに置く。
// ゲーム本体（logic.ts）と自動プレイBot（tools/bot.ts）の両方がここを使う。
// M0：1朝の芯だけの版。雪原のマスを「刺す（タップ）」「掘る（長押し）」で、埋もれた店を探して開店する。
// M0.1：雪原は小さく始めて広げる。営業は 6:00〜翌1:00。1日の終わりに売上と始末書（奥さん 2026-12-11）
// 道具・社員・栄転はまだない（企画 docs/concept.md）

export type Snow = 'light' | 'normal' | 'heavy';

export const BAL = {
  // 雪原の広さ（マス）。店は 2×2。これまでに遊んだ朝の数 upto まで、この広さ（M0.1：はじめは小さく）
  //   M2 の栄転（大きい店ほど雪原が広い）で、この順番を置きかえる予定
  //   M0.2：4×5 は簡単すぎた（奥さん 2026-12-13）。縦横1つずつ増やした
  fields: [
    { upto: 4, w: 5, h: 6 },
    { upto: 12, w: 6, h: 7 },
    { upto: 24, w: 6, h: 8 },
    { upto: Infinity, w: 7, h: 10 },
  ],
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
  easyFirst: 3,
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
  gyoseki: { start: 100, max: 100, perLost: 4.5, maxLoss: 45, ontime: 5, rehire: 80 },

  // 期間：40歳から60歳の定年まで（奥さん。あとで変えるかもしれない）。1冬は12朝（12月〜2月、1か月4週）
  career: { startAge: 40, endAge: 60, weeks: 12 },
};

/** 実時間1秒で進む時計の分 */
export const MIN_PER_SEC = (BAL.clock.open - BAL.clock.start) / BAL.morningSecs;

/** これまでに遊んだ朝の数 n での、雪原の広さ */
export function fieldOf(n: number): { w: number; h: number } {
  const f = BAL.fields.find((x) => n < x.upto)!;
  return { w: f.w, h: f.h };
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
