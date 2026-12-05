// バランスの数値と数式は、すべてこのファイルに置く。
// ゲーム本体（logic.ts）と自動プレイBot（tools/bot.ts）の両方がここを使う。
// 数値を変えたら `npm test`（面白さの回帰テスト）と `npm run bot` で確認すること。
// 根拠と目標値: docs/01_research.md

export const BAL = {
  // M3：1日 = 1回の挑戦。毎朝、穴は町内会に埋め戻されていて、地表（0m）から掘る
  start: { depth: 0, money: 0 },

  // 体力（水筒）：掘っているあいだ毎秒1減る。0になったら その日はおしまい（ゲームオーバー。お金と強化は残る）
  // 体力 = base + perLv × Lv。強化の値段 = cost0 × costR^Lv。tierEvery Lv ごとに入れ物が大きくなる（見た目だけ）
  bottle: { base: 20, perLv: 3, cost0: 30, costR: 1.5, tierEvery: 5 },

  // 地層（ステージ）の硬さ H と土代 M のカーブを決めるつまみ。
  //   地層の中では、上端→下端で H が F 倍、M が G 倍になる
  //   強化（10Lvごとの大きな倍率）が F を十分に上回るようにして、岩盤の前では入ったときの8倍以上の速さで掘れるようにする（tests/fun.test.ts）
  //   次の地層に入ると H が J 倍、M が K 倍に一気に上がる（ノコギリ型：境目でまた硬くなる）
  //   M0 の反省：F を大きくして力の伸びに硬さを合わせると、何度強化しても「1振り数cm」のままで、強くなった実感がなかった
  //   値は tools/tune.ts の探索結果を丸めたもの（2026-12-05 M2：差し入れ込みで探し直し）
  curve: { h0: 505, m0: 100, F: [2.007, 1.2, 1.59], G: [1.616, 1.134, 1.377], J: [12.9, 3.83, 3.83], K: [23.1, 7.01, 7.01], gInf: 1.004, qInf: 1.002 },

  // 地層の深さ。bottom に着くと岩盤ボス。bossMeters は「下端の硬さで何m ぶん」の耐久か
  // 硬さのカーブは地層の長さで割ってあるので、深さの数字は見た目だけを決める（1タップで数cm 進むくらい）
  // h0, h1, m0, m1 は curve から buildStrata() で計算する
  strata: [
    { top: 0, bottom: 30, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 4.25 },
    { top: 30, bottom: 100, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 6.4 },
    { top: 100, bottom: 250, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 12.5 },
    { top: 250, bottom: Infinity, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 0 },
  ] as Stratum[],

  // 掘り方。堀田さんは放っておいても掘る（autoSwing 回/秒）。画面を押している間は「ふんばり」で boostSwing 回/秒
  // M0 の反省：タップでしか進まないと指が疲れて、1分で飽きた（努力のコストは報酬の価値を下げる）
  dig: { autoSwing: 2, boostSwing: 4.5, tapGrace: 0.35 },

  // 道具（1振りの力）。cost = cost0 × costR^(Lv-1)、最初の1回はタダ（進捗付与効果）
  // 力 = power0 × Lv × tierMult^(Lv÷10 の切り捨て)。10Lv ごとに道具が変わって力が tierMult 倍（マイルストーン倍率）
  tool: { cost0: 8.4, costR: 1.427, power0: 1, tierEvery: 10, tierMult: 2.86 },

  // ポチ（いっしょに掘る）。押さなくても効く強化軸。最高記録が unlockDepth を越えると縁側で買えるようになる
  pochi: { unlockDepth: 9.2, cost0: 500, costR: 1.225, dps0: 5.25, tierEvery: 10, tierMult: 2.86 },

  // 佐藤さんへの手みやげ（売値の倍率）。岩盤を unlockStratum 枚割ると買える。先行投資（すぐには深くならないが、あとの稼ぎが増える）
  sato: { unlockStratum: 1, cost0: 40000, costR: 3.2, bonus: 0.3 },

  // 岩盤ボス。制限時間はない（その日の体力がそのまま制限時間）。割るまでのあいだ体力は減る
  // introTime のあいだ（「なにか かたいものに当たった！」）は体力が減らない
  // はじめて割ったときだけ、ほうび（下端の土代の rewardMeters m ぶん）
  boss: { introTime: 1.2, rewardMeters: 8 },

  // 出土品（ランダム報酬）。「掘った距離」で出る → 速く掘れるほどザクザク出る
  // M0 の反省：時間で出していたので、強くなっても出る数が増えなかった
  // spacing: 次の出土品までの距離（地層の長さに対する割合。最後の地層は 200m として計算）
  // value: 価値 = その深さの土代 × 平均間隔 × 倍率（中身はばらつかせる：報酬予測誤差）
  //   平均すると、出土品の稼ぎは土代と同じくらい。運で進み方が大きく変わらないように、伝説でも土代12回ぶんまで
  //   M1：最初の出土品は 8cm（すぐ1個目が出る）。間隔は地層の長さの 0.4〜1%（地層1なら 12〜30cm）
  items: {
    first: 0.08,
    spacing: [0.004, 0.01],
    jitter: 0.25,
    rarities: [
      { weight: 70, value: 0.6 }, // ふつう
      { weight: 22, value: 1.5 }, // めずらしい
      { weight: 7, value: 4 }, // レア
      { weight: 1, value: 12 }, // 伝説
    ],
  },

  // 光る何か：掘っているあいだ、ときどき壁に出る。押すと中身が出る（何が出るかわからない＝不確実性）
  // 中身：おにぎり（体力が回復＝今日もう少し掘れる） / へそくり（お金） / 宝の地図（次の出土品がめずらしい以上）
  // 見逃しても何も失わない。押す一手間で「今日の挑戦」が少し伸びる（ちょっとした腕前の要素）
  shiny: {
    first: [6, 12],
    intervalMin: 18,
    intervalMax: 30,
    life: 6,
    onigiri: 0.2, // 体力の最大値に対する回復の割合
    moneyMeters: 4, // へそくり＝いまの深さの土代の何mぶんか
    mapItems: 3,
    weights: [45, 35, 20], // おにぎり / へそくり / 宝の地図
  },

  // 稼ぎの速さの移動平均（秒）。表示用
  incomeTau: 8,

  // 図鑑：1つの地層の出土品が全部そろうと、土代がずっと ×setBonus（そろった地層の数だけ重なる）
  zukan: { setBonus: 1.25 },
};

export type UpgradeKind = 'tool' | 'bottle' | 'pochi' | 'sato';
export const UPGRADE_KINDS: UpgradeKind[] = ['tool', 'bottle', 'pochi', 'sato'];

/** 地層の数 */
export const STRATA_COUNT = BAL.strata.length;
/** 岩盤ボスがいる最後の地層（ここを越えると M0 クリア） */
export const LAST_BOSS_STRATUM = 2;

export interface Stratum {
  top: number;
  bottom: number;
  h0: number;
  h1: number;
  m0: number;
  m1: number;
  bossMeters: number;
}

/** 地層 k の、1m あたりの硬さと土代の伸び率（対数） */
function growth(k: number): { lnG: number; lnQ: number } {
  const st = BAL.strata[k];
  if (!isFinite(st.bottom)) return { lnG: Math.log(BAL.curve.gInf), lnQ: Math.log(BAL.curve.qInf) };
  const span = st.bottom - st.top;
  return { lnG: Math.log(st.h1 / st.h0) / span, lnQ: Math.log(st.m1 / st.m0) / span };
}

/** 深さ d（地層 k）の硬さ：1m 掘るのに必要な力 */
export function hardness(d: number, k: number): number {
  const st = BAL.strata[k];
  return st.h0 * Math.exp(growth(k).lnG * (d - st.top));
}

/** 深さ d（地層 k）の土代：1m あたりの円（手みやげの倍率をかける前） */
export function moneyPerMeter(d: number, k: number): number {
  const st = BAL.strata[k];
  return st.m0 * Math.exp(growth(k).lnQ * (d - st.top));
}

/**
 * 深さ d から力 power で掘ったときに進む深さ。
 * 硬さが指数的に増えるので、∫H = power を解いた厳密な式を使う（dt に依存しない）。
 */
export function metersFor(d: number, k: number, power: number): number {
  const { lnG } = growth(k);
  if (lnG === 0) return power / hardness(d, k);
  return Math.log(1 + (power * lnG) / hardness(d, k)) / lnG;
}

/** d から d+Δ まで掘ったときの土代（手みやげ倍率の前） */
export function moneyBetween(d: number, k: number, delta: number): number {
  const { lnQ } = growth(k);
  if (lnQ === 0) return moneyPerMeter(d, k) * delta;
  return (moneyPerMeter(d, k) * Math.expm1(lnQ * delta)) / lnQ;
}

/**
 * 地層の数値を、少ないつまみから組み立てる。
 * F: 1つの地層の中で硬さが何倍になるか / G: 土代が何倍になるか / J: 次の地層に入ったときの硬さの段差
 */
export function buildStrata(p: { h0: number; m0: number; F: number[]; G: number[]; J: number[]; K: number[] } = BAL.curve) {
  let h = p.h0;
  let m = p.m0;
  for (let k = 0; k < BAL.strata.length; k++) {
    const st = BAL.strata[k];
    st.h0 = h;
    st.m0 = m;
    if (isFinite(st.bottom)) {
      st.h1 = h * p.F[k];
      st.m1 = m * p.G[k];
      h = st.h1 * p.J[k];
      m = st.m1 * p.K[k];
    }
  }
}

buildStrata();

export function toolTier(lv: number): number {
  return Math.floor(lv / BAL.tool.tierEvery);
}

export function pochiTier(lv: number): number {
  return Math.floor(lv / BAL.pochi.tierEvery);
}

/** タップ1回の力 */
export function toolPower(lv: number): number {
  return BAL.tool.power0 * lv * Math.pow(BAL.tool.tierMult, toolTier(lv));
}

/** ポチの毎秒の力 */
export function pochiDps(lv: number): number {
  return BAL.pochi.dps0 * lv * Math.pow(BAL.pochi.tierMult, pochiTier(lv));
}

/** 水筒の体力（秒） */
export function bottleSecs(lv: number): number {
  return BAL.bottle.base + BAL.bottle.perLv * lv;
}

export function bottleTier(lv: number): number {
  return Math.floor(lv / BAL.bottle.tierEvery);
}

/** 売値の倍率 */
export function satoMult(lv: number): number {
  return 1 + BAL.sato.bonus * lv;
}

/** 次のレベルにする費用。lv は今のレベル */
export function upgradeCost(kind: UpgradeKind, lv: number): number {
  switch (kind) {
    case 'tool':
      return BAL.tool.cost0 * Math.pow(BAL.tool.costR, lv - 1);
    case 'bottle':
      return BAL.bottle.cost0 * Math.pow(BAL.bottle.costR, lv);
    case 'pochi':
      return BAL.pochi.cost0 * Math.pow(BAL.pochi.costR, lv);
    case 'sato':
      return BAL.sato.cost0 * Math.pow(BAL.sato.costR, lv);
  }
}

/** 地層 k の岩盤ボスの耐久 */
export function bossHp(k: number): number {
  const s = BAL.strata[k];
  return hardness(s.bottom, k) * s.bossMeters;
}

/** 地層 k の出土品の平均間隔（m） */
export function itemSpacingMean(k: number): number {
  const st = BAL.strata[k];
  const span = isFinite(st.bottom) ? st.bottom - st.top : 200;
  return (span * (BAL.items.spacing[0] + BAL.items.spacing[1])) / 2;
}
