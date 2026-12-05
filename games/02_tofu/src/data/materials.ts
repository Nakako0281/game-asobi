// 硬度表（豆腐の結果をくらべる物差し）と、相手の名前・ひとこと
// 硬さはビッカース硬さ（HV）の目安。金属・鉱物は一般的な値の範囲から丸めた。
// 食べ物・木・消しゴムは HV で測る物ではないので、ゲーム用に「この順番になる」ように置いた値（docs/concept.md）

export interface Material {
  id: string;
  name: string;
  hv: number;
  /** その相手がいる場所 */
  stage: string;
}

export const MATERIALS: Material[] = [
  { id: 'kinu', name: '絹ごし豆腐', hv: 0.002, stage: '食卓' },
  { id: 'pudding', name: 'プリン', hv: 0.004, stage: '食卓' },
  { id: 'konnyaku', name: 'こんにゃく', hv: 0.012, stage: '食卓' },
  { id: 'kamaboko', name: 'かまぼこ', hv: 0.035, stage: '食卓' },
  { id: 'eraser', name: '消しゴム', hv: 0.1, stage: '食卓' },
  { id: 'cheese', name: 'パルメザンチーズ', hv: 0.3, stage: '食卓' },
  { id: 'hashi', name: '割り箸', hv: 1.5, stage: '食卓' },
  { id: 'omori', name: '鉛のおもり', hv: 5, stage: '台所' },
  { id: 'nabe', name: 'アルミ鍋', hv: 20, stage: '台所' },
  { id: 'jyuen', name: '10円玉', hv: 60, stage: '台所' },
  { id: 'pan', name: '鉄のフライパン', hv: 120, stage: '台所' },
  { id: 'otama', name: 'ステンレスのおたま', hv: 200, stage: '台所' },
  { id: 'hocho', name: '包丁', hv: 600, stage: '台所' },
  // ここから先は M0 では相手として出てこない（硬度表で「この先」として見せる）
  { id: 'tooth', name: '歯', hv: 350, stage: '？' },
  { id: 'glass', name: 'ガラス', hv: 550, stage: '？' },
  { id: 'quartz', name: '水晶', hv: 1100, stage: '？' },
  { id: 'carbide', name: '超硬合金', hv: 1800, stage: '豆腐工場' },
  { id: 'sapphire', name: 'サファイア', hv: 2200, stage: '？' },
  { id: 'diamond', name: 'ダイヤモンド', hv: 10000, stage: '？' },
].sort((a, b) => a.hv - b.hv);

export const MATERIAL_BY_ID: Record<string, Material> = Object.fromEntries(MATERIALS.map((m) => [m.id, m]));

/** hv 以下でいちばん固い物（「○○くらい固い」） */
export function materialAtOrBelow(hv: number): Material {
  let out = MATERIALS[0];
  for (const m of MATERIALS) if (m.hv <= hv * 1.0000001) out = m;
  return out;
}

/** hv より固い、次の物 */
export function nextMaterial(hv: number): Material | null {
  return MATERIALS.find((m) => m.hv > hv * 1.0000001) ?? null;
}

/** 崩れたときの料理（どこで崩れたかで変わる）。説明文は出さず、この1行だけ */
export function crumbleDish(stage: string): string {
  return stage === '食卓' ? '冷奴に なりました' : '麻婆豆腐の 具に なりました';
}

/** 強化の名前と、短い説明（札に出す。数字は別に出す） */
export const UPGRADE_INFO = {
  nigari: { name: 'にがり', what: 'はじめの硬さ' },
  omoshi: { name: '重し', what: '1回で固くなる' },
  size: { name: '大きさ', what: 'かたち' },
} as const;
