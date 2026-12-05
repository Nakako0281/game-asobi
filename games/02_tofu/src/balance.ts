// バランスの数値と数式は、すべてこのファイルに置く。
// ゲーム本体（logic.ts）と自動プレイBot（tools/bot.ts）の両方がここを使う。
// M1：腕前だけで決まる版。毎回同じ豆腐・同じ条件で始まる（強化なし）。結果の硬さ = その回の腕前の点数
// M2：相手を「その場所にいて叩いてくる物」にした（称号＝硬度表とは別。data/world.ts）

/** 攻撃のしかた（見た目と、当たる面の向きが変わる） */
export type Style = 'bump' | 'poke' | 'slam' | 'chop';

/**
 * 攻撃の型（リズム）。毎回この中からランダムに選ぶので、一定の間隔で押しても受けられない
 *   normal：ふつう / quick：速い / slow：ためてから打つ / double：2連続 / triple：3連続（間がばらばら）
 *   feint：途中まで来て引っこむ（そのあとで本当に打つ）
 */
export type Pattern = 'normal' | 'quick' | 'slow' | 'double' | 'triple' | 'feint';

/** 場所（食卓 → 台所 → 豆腐工場） */
export type StageId = 'table' | 'kitchen' | 'factory';

export interface Foe {
  /** data/world.ts の FOE_NAME と、render/tofu.ts の絵の id */
  id: string;
  /** いる場所 */
  stage: StageId;
  /** 相手の強さ（硬さの目安）。豆腐がこれ以上固くなると、次に受けたときに相手が折れる */
  hv: number;
  style: Style;
  /** 1回の攻撃で豆腐の「かたち」が減る量（くらったとき） */
  dmg: number;
  /** ふつうの攻撃で、ふりかぶってから当たるまでの秒数 */
  windup: number;
  /** 出てくる攻撃の型と、その重み */
  patterns: Partial<Record<Pattern, number>>;
}

export const BAL = {
  // 豆腐のはじめの硬さ（絹ごし豆腐）。毎回同じ
  startHv: 0.002,

  // 受け方。当たる瞬間を基準に、押したのがどれだけ前か（秒）
  //   ジャスト：当たる 0.12秒前〜0.06秒後 / うけた：0.32秒前まで / それ以外：くらった
  //   空振り：押してから goodBefore 秒たっても何も当たらなかったら、tired 秒ふらついて、押しても効かない
  //   （連打・一定間隔の押し・フェイントにだまされた押しは空振りになる。連続攻撃は、1発ずつ押せば受けられる）
  timing: { justBefore: 0.12, justAfter: 0.06, goodBefore: 0.32, tired: 0.4 },

  // 受けた結果。gain：固くなる量の割合 / dmg：かたちが減る割合
  hit: {
    just: { gain: 1, dmg: 0.05 },
    good: { gain: 0.45, dmg: 0.35 },
    miss: { gain: 0.15, dmg: 1 },
  },

  // 固くなり方：1回受けるたびに 硬さ × exp(g × gain × コンボ倍率)
  // コンボ：ジャストが続くと増える（ジャスト以外で 0 にもどる）。倍率 = 1 + comboStep × min(コンボ, comboCap)
  // 人は量を対数で感じる（ウェーバー＝フェヒナー）ので、1回ごとに「×1.3」くらいから「×2」くらいまで
  harden: { g: 0.36, comboStep: 0.18, comboCap: 10 },

  // 豆腐の「かたち」（体力）。0 になると崩れる。毎回同じ
  shapeMax: 100,

  // 間合い：攻撃のあと、次にふりかぶるまでの秒数（この範囲でランダム）
  rest: [0.35, 1.1] as [number, number],
  enterTime: 0.6,
  // 場所が変わるときは、豆腐が運ばれていく演出のぶん長く待つ
  stageEnterTime: 1.8,
  breakTime: 0.8,
  // 攻撃の型ごとの、ふりかぶる時間の倍率と、連続攻撃の間（秒）
  pattern: {
    quick: 0.6,
    slow: 1.7,
    doubleGap: [0.28, 0.45] as [number, number],
    tripleGap: [0.22, 0.5] as [number, number],
    feintTime: 0.5, // 途中まで来て引っこむまで
  },

  // 薬味（ときどき降ってくる）。押して取ると かたちが回復する。取るか取らないかは自分で決める
  //   ただし、取るのも手を使うので、取ってから busy 秒はふんばれない（危険と得のつり合い）
  //   fall：落ちてくるまでの秒数（短いほど速くて取りにくい）
  topping: {
    first: 5,
    busy: 0.35,
    interval: [6, 11] as [number, number],
    kinds: {
      negi: { heal: 15, fall: 2.8, weight: 50 },
      shoga: { heal: 25, fall: 2.1, weight: 32 },
      shoyu: { heal: 40, fall: 1.5, weight: 18 },
    },
  },

  // 相手の並び（弱い順）。進むほど速く、攻撃の型も増える（相手ごとにクセがある）
  // 場所の切れ目は称号に合わせた：食卓＝豆腐の前半、台所＝豆腐の後半、豆腐工場＝豆腐ですらない段
  foes: [
    // 食卓：ゆっくり。リズムをおぼえる
    { id: 'spoon', stage: 'table', hv: 0.004, style: 'slam', dmg: 18, windup: 1.0, patterns: { normal: 3, slow: 1 } },
    { id: 'fork', stage: 'table', hv: 0.009, style: 'poke', dmg: 20, windup: 0.95, patterns: { normal: 3, slow: 1, quick: 1 } },
    { id: 'hashi', stage: 'table', hv: 0.018, style: 'poke', dmg: 20, windup: 0.9, patterns: { normal: 2, quick: 1, double: 1 } },
    { id: 'shamoji', stage: 'table', hv: 0.035, style: 'slam', dmg: 22, windup: 0.85, patterns: { normal: 2, slow: 1, double: 1 } },
    { id: 'koppu', stage: 'table', hv: 0.07, style: 'slam', dmg: 22, windup: 0.8, patterns: { normal: 2, quick: 1, double: 1, feint: 1 } },
    // 台所：フェイントと連続が増える
    { id: 'otama', stage: 'kitchen', hv: 0.13, style: 'poke', dmg: 24, windup: 0.8, patterns: { normal: 1, double: 2, quick: 1 } },
    { id: 'menbo', stage: 'kitchen', hv: 0.25, style: 'bump', dmg: 24, windup: 0.85, patterns: { slow: 2, normal: 1, feint: 1 } },
    { id: 'surikogi', stage: 'kitchen', hv: 0.5, style: 'slam', dmg: 26, windup: 0.8, patterns: { normal: 1, double: 1, feint: 1, slow: 1 } },
    { id: 'nabe', stage: 'kitchen', hv: 1.0, style: 'slam', dmg: 26, windup: 0.75, patterns: { normal: 1, quick: 1, double: 1, triple: 1 } },
    { id: 'nikutataki', stage: 'kitchen', hv: 2.5, style: 'slam', dmg: 28, windup: 0.7, patterns: { normal: 1, slow: 1, feint: 1, double: 1 } },
    // 豆腐工場：機械。いちばん速い
    { id: 'tekkyu', stage: 'factory', hv: 15, style: 'bump', dmg: 30, windup: 0.7, patterns: { normal: 1, double: 1, slow: 1 } },
    { id: 'drill', stage: 'factory', hv: 80, style: 'poke', dmg: 34, windup: 0.55, patterns: { triple: 2, quick: 1, double: 1 } },
    { id: 'hammer', stage: 'factory', hv: 400, style: 'slam', dmg: 36, windup: 0.55, patterns: { feint: 2, slow: 1, double: 1, quick: 1 } },
    { id: 'press', stage: 'factory', hv: 1800, style: 'slam', dmg: 40, windup: 0.6, patterns: { slow: 2, feint: 1, double: 1, triple: 1 } },
    { id: 'cutter', stage: 'factory', hv: 10000, style: 'chop', dmg: 45, windup: 0.45, patterns: { triple: 2, feint: 2, quick: 1, slow: 1 } },
  ] as Foe[],
};

export type ToppingKind = keyof typeof BAL.topping.kinds;
export const TOPPING_KINDS = Object.keys(BAL.topping.kinds) as ToppingKind[];

/** 1回で固くなる倍率（ジャストのコンボこみ） */
export function hardenMult(gain: number, combo: number): number {
  const h = BAL.harden;
  return Math.exp(h.g * gain * (1 + h.comboStep * Math.min(combo, h.comboCap)));
}
