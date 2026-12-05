// バランスの数値と数式は、すべてこのファイルに置く。
// ゲーム本体（logic.ts）と自動プレイBot（tools/bot.ts）の両方がここを使う。
// 数値を変えたら `npm test`（面白さの回帰テスト）と `npm run bot` で確認すること。
// 根拠と目標値: docs/01_research.md

export const BAL = {
  // 進捗付与効果（Nunes & Drèze 2006）：「きのうの夜から掘っていた」ので5m（最初の地層の約2割）から始まる
  start: { depth: 5, money: 0 },

  // 地層（ステージ）の硬さ H と土代 M のカーブを決めるつまみ。
  //   地層の中では、上端→下端で H が F 倍、M が G 倍に指数的に増える
  //   次の地層に入ると H が J 倍、M が K 倍に段差で増える（ノコギリ型の難易度）
  //   M の伸びを H より小さくして、じわじわ強化したくさせる
  curve: { h0: 11.4, m0: 100, F: [760, 2, 2.2], G: [16, 1.34, 1.39], J: 1.13, K: 3.2, gInf: 1.004, qInf: 1.002 },

  // 地層の深さ。bottom に着くと岩盤ボス。bossMeters は「下端の硬さで何m ぶん」の耐久か
  // 硬さのカーブは地層の長さで割ってあるので、深さの数字は見た目だけを決める（1タップで数cm 進むくらい）
  // h0, h1, m0, m1 は curve から buildStrata() で計算する
  strata: [
    { top: 0, bottom: 30, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 1.37 },
    { top: 30, bottom: 100, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 4.6 },
    { top: 100, bottom: 250, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 9.4 },
    { top: 250, bottom: Infinity, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 0 },
  ] as Stratum[],

  // 道具（タップの力）。cost = cost0 × costR^(Lv-1)、最初の1回はタダ（進捗付与効果）
  // 力 = power0 × Lv × 2^(Lv÷10 の切り捨て)。10Lv ごとに道具が変わって力が2倍（マイルストーン倍率）
  tool: { cost0: 220, costR: 1.22, power0: 1, tierEvery: 10 },

  // ポチ（放置で掘る）。2本目の強化軸。1〜3分で解放（docs/01 §3）
  pochi: { unlockDepth: 24, cost0: 4400, costR: 1.1, dps0: 6.75, tierEvery: 10 },

  // 佐藤さんへの手みやげ（売値の倍率）。3本目の強化軸
  sato: { unlockStratum: 1, cost0: 40000, costR: 3.2, bonus: 0.3 },

  // 岩盤ボス。初挑戦の勝率は 70〜85% を狙う（85%ルール / Juul 2009）
  boss: { time: 30, introTime: 1.8, retryIntro: 0.8, rewardSecs: 40 },

  // 出土品（ランダム報酬）。出る間隔も中身もばらつかせる（報酬予測誤差・変動スケジュール）
  // 価値は「今の稼ぎの何秒ぶんか」で決める。どの深さでもうれしさが変わらないようにするため
  items: {
    intervalMin: 5,
    intervalMax: 11,
    jitter: 0.2,
    rarities: [
      { weight: 70, secs: 3 }, // ふつう
      { weight: 22, secs: 10 }, // めずらしい
      { weight: 7, secs: 30 }, // レア
      { weight: 1, secs: 120 }, // 伝説
    ],
  },

  // 稼ぎの速さの移動平均（秒）
  incomeTau: 8,
};

export type UpgradeKind = 'tool' | 'pochi' | 'sato';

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
export function buildStrata(p = BAL.curve) {
  let h = p.h0;
  let m = p.m0;
  for (let k = 0; k < BAL.strata.length; k++) {
    const st = BAL.strata[k];
    st.h0 = h;
    st.m0 = m;
    if (isFinite(st.bottom)) {
      st.h1 = h * p.F[k];
      st.m1 = m * p.G[k];
      h = st.h1 * p.J;
      m = st.m1 * p.K;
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
  return BAL.tool.power0 * lv * Math.pow(2, toolTier(lv));
}

/** ポチの毎秒の力 */
export function pochiDps(lv: number): number {
  return BAL.pochi.dps0 * lv * Math.pow(2, pochiTier(lv));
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
