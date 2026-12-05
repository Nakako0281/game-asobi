// バランスの数値と数式は、すべてこのファイルに置く。
// ゲーム本体（logic.ts）と自動プレイBot（tools/bot.ts）の両方がここを使う。
// 数値を変えたら `npm test`（面白さの回帰テスト）と `npm run bot` で確認すること。
// 根拠と目標値: docs/01_research.md

export const BAL = {
  // 進捗付与効果（Nunes & Drèze 2006）：「きのうの夜から掘っていた」ので5m（最初の地層の約2割）から始まる
  start: { depth: 5, money: 0 },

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

  // ポチ（放置で掘る）。2本目の強化軸。1〜3分で解放（docs/01 §3）
  pochi: { unlockDepth: 9.2, cost0: 500, costR: 1.225, dps0: 5.25, tierEvery: 10, tierMult: 2.86 },

  // 佐藤さんへの手みやげ（売値の倍率）。3本目の強化軸
  sato: { unlockStratum: 1, cost0: 40000, costR: 3.2, bonus: 0.3 },

  // 岩盤ボス。初挑戦の勝率は 70〜85% を狙う（85%ルール / Juul 2009）
  boss: { time: 30, introTime: 1.8, retryIntro: 0.8, rewardSecs: 40 },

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

  // 光る何か：ときどき壁に出る。押すと中身が出る（何が出るかわからない＝不確実性）
  // 見るだけで取れるので、指は疲れない。出る間隔もばらつかせる（変動間隔スケジュール）
  shiny: {
    intervalMin: 25,
    intervalMax: 55,
    life: 7,
    feverTime: 12,
    feverMult: 3,
    moneySecs: 40,
    mapItems: 3,
    // 中身の出やすさ：へそくり（お金） / おにぎり（フィーバー） / 宝の地図（次の出土品がめずらしい以上）
    weights: [45, 35, 20],
  },

  // 留守のあいだも掘っている（最大8時間ぶん）。戻ってきたくなる理由
  away: { maxSecs: 8 * 3600, minSecs: 60 },

  // 稼ぎの速さの移動平均（秒）
  incomeTau: 8,

  // ---- M2：考える・もう1回（docs/02_concept_horita.md「M2」）

  // トシ子さんの差し入れ：岩盤を越えるたびに3つから1つ選ぶ（この夏休みのあいだだけ効く。重ねがけできる）
  // 「どれを選ぶか」で頭を使う（自己決定理論：自律性）。プレイの仕方や計画ノートと組み合わせると強い
  // 指数的に伸びるゲームでは ×1.4 くらいの倍率は誤差になる（選んでも差が出ない）。選ぶ意味があるように ×2〜3 にする
  gifts: {
    offer: 3,
    mugicha: { boost: 2.3 }, // 冷えた麦茶：ふんばり（長押し）の力
    ouen: { auto: 2.3 }, // ユウタの応援：押していないときの力
    oyatsu: { pochi: 2.5 }, // ポチのおやつ：ポチの力
    mushimegane: { itemValue: 3, rare: 2 }, // 虫めがね：出土品の値段とレアの出やすさ
    monosashi: { soil: 2 }, // 佐藤さんのものさし：土代
    gunte: { toolCost: 0.4 }, // 新しい軍手：道具の強化が安い
    uchiwa: { bossTime: 15 }, // うちわ：岩盤の制限時間（秒）
    katori: { shiny: 0.4, fever: 2 }, // 蚊取り線香：光る何かの間隔、おにぎりの時間
  },

  // 夏休みの自由研究（周回）。岩盤1を越えると出せる。出すと穴は埋め戻され、最初から（図鑑とノートは残る）
  // はなまる = 深さの点 + 新発見の点。深さの点 = floor(a × (深さ ÷ d0)^p)（逓減させる：docs/01 §2）
  study: { unlockStratum: 1, a: 3, d0: 30, p: 0.75, perNew: 1 },

  // 夏休みの計画ノート（はなまるで買う。ずっと残る）。段 n → n+1 の値段 = cost0 × (n+1)
  // 4つの方針から選ぶ：長押し派 / 放置派 / お宝派 / 段取り派
  note: {
    cost0: 4,
    arm: { boost: 1.4 }, // 腕っぷし：ふんばりの力（1段ごと）
    lazy: { auto: 1.3, pochi: 1.4 }, // ほったらかし：押していないときの力とポチ
    eye: { itemValue: 1.5, rare: 1.2 }, // 鑑定眼：出土品の値段とレアの出やすさ
    plan: { startTool: 3, soil: 1.2 }, // 段取り：はじめから道具が Lv+5、土代
  },

  // 図鑑：1つの地層の出土品が全部そろうと、土代がずっと ×setBonus（そろった地層の数だけ重なる）
  zukan: { setBonus: 1.25 },
};

export type GiftId = 'mugicha' | 'ouen' | 'oyatsu' | 'mushimegane' | 'monosashi' | 'gunte' | 'uchiwa' | 'katori';
export const GIFT_IDS: GiftId[] = ['mugicha', 'ouen', 'oyatsu', 'mushimegane', 'monosashi', 'gunte', 'uchiwa', 'katori'];
export type NoteId = 'arm' | 'lazy' | 'eye' | 'plan';
export const NOTE_IDS: NoteId[] = ['arm', 'lazy', 'eye', 'plan'];

/** ノートの段を1つ上げる値段（いまの段 lv） */
export function noteCost(lv: number): number {
  return BAL.note.cost0 * (lv + 1);
}

/** 深さ d まで掘ったときの「深さの点」 */
export function depthPoints(d: number): number {
  const st = BAL.study;
  return Math.floor(st.a * Math.pow(Math.max(0, d) / st.d0, st.p));
}

/** 深さの点が次に1増える深さ */
export function nextPointDepth(d: number): number {
  const st = BAL.study;
  const n = depthPoints(d) + 1;
  return st.d0 * Math.pow(n / st.a, 1 / st.p);
}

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

/** 地層 k の出土品の平均間隔（m） */
export function itemSpacingMean(k: number): number {
  const st = BAL.strata[k];
  const span = isFinite(st.bottom) ? st.bottom - st.top : 200;
  return (span * (BAL.items.spacing[0] + BAL.items.spacing[1])) / 2;
}
