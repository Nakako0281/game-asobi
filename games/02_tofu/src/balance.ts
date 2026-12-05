// バランスの数値と数式は、すべてこのファイルに置く。
// ゲーム本体（logic.ts）と自動プレイBot（tools/bot.ts）の両方がここを使う。
// M0：芯（叩かれる → 受ける → 固くなる → 相手が折れる → 崩れたら硬度表）を確かめる版。数値はまだ粗い

/** 攻撃のしかた（見た目と、来るまでの間合いが変わる） */
export type Style = 'bump' | 'poke' | 'slam' | 'chop';

export interface Foe {
  /** data/materials.ts の id */
  id: string;
  /** 硬さ（ビッカース硬さ HV の目安）。豆腐がこれ以上固くなると、次に受けたときに相手が折れる */
  hv: number;
  style: Style;
  /** 1回の攻撃で豆腐の「かたち」が減る量（受けそこねたとき） */
  dmg: number;
  /** ふりかぶってから当たるまでの秒数（短いほど速い） */
  windup: number;
  /** 2連続で来る（2発目は 0.35秒後） */
  double?: boolean;
  /** 折ったときの大豆 */
  reward: number;
}

export const BAL = {
  // 豆腐のはじめの硬さ（絹ごし豆腐）
  startHv: 0.002,

  // 受け方。当たる瞬間を基準に、押したのがどれだけ前か（秒）
  //   ジャスト：当たる 0.14秒前〜0.06秒後 / うけた：0.36秒前まで / それ以外：くらった
  //   押してから 0.35秒のうちにまた押すと、ふんばりが効かず、待ち時間もやり直し（連打では受けられない）
  timing: { justBefore: 0.14, justAfter: 0.06, goodBefore: 0.36, cooldown: 0.35 },

  // 受けた結果。gain：固くなる量の割合 / dmg：かたちが減る割合 / beans：大豆（いまの相手のほうびに対する割合）
  hit: {
    just: { gain: 1, dmg: 0.15, beans: 0.25 },
    good: { gain: 0.6, dmg: 0.5, beans: 0.12 },
    miss: { gain: 0.25, dmg: 1, beans: 0 },
  },

  // 固くなり方：1回受けるたびに 硬さ × exp(g × gain)。g = gBase + gPer × 重しLv
  // 人は量を対数で感じる（ウェーバー＝フェヒナー）ので、1回ごとに「×1.2」くらいずつ増やす
  harden: { gBase: 0.3, gPer: 0.04 },

  // 豆腐の「かたち」（体力）。0 になると崩れる（その回はおしまい。大豆と台所の強化は残る）
  shape: { base: 100, perLv: 20 },

  // 間合い：攻撃のあと、次にふりかぶるまでの秒数（この範囲でランダム）
  rest: [0.45, 0.95] as [number, number],
  enterTime: 0.6,
  breakTime: 0.8,

  // 台所の強化（大豆で買う）。値段 = cost0 × costR^Lv
  //   にがり：はじめの硬さ × nigariMult^Lv（強くなると、序盤の相手が一撃で折れる）
  //   重し：1回で固くなる量（水切り）
  //   大きさ：かたち
  upgrades: {
    nigari: { cost0: 6, costR: 1.65, mult: 1.6 },
    omoshi: { cost0: 8, costR: 1.65 },
    size: { cost0: 5, costR: 1.65 },
  },

  // 相手の並び（やわらかい順）。M0 は 食卓 と 台所 まで
  foes: [
    { id: 'pudding', hv: 0.004, style: 'bump', dmg: 18, windup: 0.9, reward: 3 },
    { id: 'konnyaku', hv: 0.012, style: 'slam', dmg: 20, windup: 0.85, reward: 5 },
    { id: 'kamaboko', hv: 0.035, style: 'bump', dmg: 22, windup: 0.8, reward: 8 },
    { id: 'eraser', hv: 0.1, style: 'slam', dmg: 24, windup: 0.75, reward: 13 },
    { id: 'cheese', hv: 0.3, style: 'bump', dmg: 26, windup: 0.7, reward: 20 },
    { id: 'hashi', hv: 1.5, style: 'poke', dmg: 30, windup: 0.65, double: true, reward: 32 },
    { id: 'omori', hv: 5, style: 'slam', dmg: 32, windup: 0.75, reward: 50 },
    { id: 'nabe', hv: 20, style: 'slam', dmg: 34, windup: 0.7, reward: 80 },
    { id: 'jyuen', hv: 60, style: 'bump', dmg: 36, windup: 0.6, reward: 130 },
    { id: 'pan', hv: 120, style: 'slam', dmg: 40, windup: 0.65, reward: 200 },
    { id: 'otama', hv: 200, style: 'poke', dmg: 44, windup: 0.6, double: true, reward: 320 },
    { id: 'hocho', hv: 600, style: 'chop', dmg: 50, windup: 0.55, double: true, reward: 500 },
  ] as Foe[],
};

export type UpgradeKind = keyof typeof BAL.upgrades;
export const UPGRADE_KINDS = Object.keys(BAL.upgrades) as UpgradeKind[];

export function startHv(nigariLv: number): number {
  return BAL.startHv * Math.pow(BAL.upgrades.nigari.mult, nigariLv);
}

export function hardenG(omoshiLv: number): number {
  return BAL.harden.gBase + BAL.harden.gPer * omoshiLv;
}

export function shapeMax(sizeLv: number): number {
  return BAL.shape.base + BAL.shape.perLv * sizeLv;
}

export function upgradeCost(kind: UpgradeKind, lv: number): number {
  const u = BAL.upgrades[kind];
  return Math.round(u.cost0 * Math.pow(u.costR, lv));
}
