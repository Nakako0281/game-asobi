// 世界のことば：称号（豆腐が何になったか）、相手の名前、場所、薬味
// M2：称号と相手を分けた（オーナー 2026-12-05。docs/playtest_log.md）
//   称号 … 自分の豆腐の段。はじめは「○○豆腐」、高野豆腐の次から豆腐ですらなくなる（割り箸 → … → ダイヤモンド）
//   相手 … その場所にいて、叩いてくる物（食卓 → 台所 → 豆腐工場）
import type { StageId } from '../balance';

export interface Title {
  id: string;
  name: string;
  /** この硬さ（HV の目安）になったら、この称号 */
  hv: number;
  /** 豆腐の段か（false = 豆腐ですらない） */
  tofu: boolean;
  /** 硬さの数字がゲーム用に置いた値か（結果の表に数字を出さない）。豆腐の段もそう */
  placed?: boolean;
}

/**
 * 称号（やわらかい順）。
 * 豆腐の段の数字は、本物の硬さではなく ゲーム用に置いた値（段の間がだいたい同じ ×2.5〜3 になるように）。
 * 割り箸から先は、ビッカース硬さの一般的な値を丸めた目安（割り箸だけは木なので、順番に合わせて置いた）。
 */
export const TITLES: Title[] = [
  { id: 'yowa', name: 'よわよわ豆腐', hv: 0, tofu: true },
  { id: 'minarai', name: '見習い豆腐', hv: 0.006, tofu: true },
  { id: 'ichinin', name: '一人前豆腐', hv: 0.018, tofu: true },
  { id: 'momen', name: '木綿豆腐', hv: 0.05, tofu: true },
  { id: 'yaki', name: '焼き豆腐', hv: 0.14, tofu: true },
  { id: 'atsuage', name: '厚揚げ', hv: 0.4, tofu: true },
  { id: 'koya', name: '高野豆腐', hv: 1.2, tofu: true },
  { id: 'hashi', name: '割り箸', hv: 4, tofu: false, placed: true },
  { id: 'jyuen', name: '10円玉', hv: 60, tofu: false },
  { id: 'pan', name: '鉄のフライパン', hv: 120, tofu: false },
  { id: 'ireba', name: '入れ歯', hv: 350, tofu: false },
  { id: 'hocho', name: '包丁', hv: 600, tofu: false },
  { id: 'quartz', name: '水晶', hv: 1100, tofu: false },
  { id: 'sapphire', name: 'サファイア', hv: 2200, tofu: false },
  { id: 'diamond', name: 'ダイヤモンド', hv: 10000, tofu: false },
  // エンドレスの先の目標（M2.2）。宇宙でいちばん固いと言われる物。数字はゲーム用に置いた値
  { id: 'neutron', name: '中性子星', hv: 1e6, tofu: false, placed: true },
];

/** 豆腐ですらなくなる、最初の称号の番号 */
export const FIRST_NOT_TOFU = TITLES.findIndex((t) => !t.tofu);

/** hv のときの称号の番号 */
export function titleIdx(hv: number): number {
  let out = 0;
  for (let i = 0; i < TITLES.length; i++) if (TITLES[i].hv <= hv * 1.0000001) out = i;
  return out;
}

export function titleAt(hv: number): Title {
  return TITLES[titleIdx(hv)];
}

/** 称号の言い方。豆腐の段は名前だけ、豆腐でなくなったら「○○くらい」 */
export function titleWord(t: Title): string {
  return t.tofu ? t.name : `${t.name}くらい`;
}

/** 相手の名前 */
export const FOE_NAME: Record<string, string> = {
  spoon: 'スプーン',
  fork: 'フォーク',
  hashi: 'お箸',
  shamoji: 'しゃもじ',
  koppu: 'コップ',
  otama: 'おたま',
  menbo: 'めん棒',
  surikogi: 'すりこぎ',
  nabe: '鍋',
  nikutataki: '肉たたき',
  tekkyu: '鉄球',
  drill: 'ドリル',
  hammer: 'ハンマー',
  press: 'プレス機',
  cutter: 'ダイヤモンドカッター',
};

/** 相手の名前。エンドレスの相手は「改」「改二」…がつく */
export function foeName(f: { id: string; loop?: number }): string {
  const n = f.loop ?? 0;
  if (!n) return FOE_NAME[f.id];
  const k = ['', '', '二', '三', '四', '五', '六', '七', '八', '九'];
  return `${FOE_NAME[f.id]}・改${n < k.length ? k[n] : n}`;
}

/** 場所。dish は、そこで崩れたときの1行（説明文は出さず、この1行だけ） */
export const STAGES: Record<StageId, { name: string; dish: string; sub: string }> = {
  table: { name: '食卓', dish: '冷奴に なりました', sub: '' },
  kitchen: { name: '台所', dish: '麻婆豆腐の 具に なりました', sub: '道具が 本気に なる' },
  factory: { name: '豆腐工場', dish: '工場で 製品に なりました', sub: '機械が 相手' },
};

/** 薬味の名前（豆腐にのる） */
export const TOPPING_NAME = { negi: 'ネギ', shoga: 'しょうが', shoyu: 'しょうゆ' } as const;

/** 取った薬味の1行（例：薬味5段（ネギ×3・しょうが×2））。なければ空 */
export function toppingLine(got: readonly (keyof typeof TOPPING_NAME)[]): string {
  if (!got.length) return '';
  const parts = (Object.keys(TOPPING_NAME) as (keyof typeof TOPPING_NAME)[])
    .map((k) => [k, got.filter((g) => g === k).length] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => (n > 1 ? `${TOPPING_NAME[k]}×${n}` : TOPPING_NAME[k]));
  return `薬味${got.length}段（${parts.join('・')}）`;
}
