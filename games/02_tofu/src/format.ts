// 数字の表示

/** 硬さ（HV）：0.0023 / 0.123 / 12.3 / 1,234 */
export function hvText(n: number): string {
  if (n < 0.01) return n.toFixed(4);
  if (n < 1) return n.toPrecision(3);
  if (n < 1000) return n.toPrecision(3);
  return Math.round(n).toLocaleString('ja-JP');
}

/** 倍率：×1.35 */
export function times(x: number): string {
  return '×' + (x >= 10 ? x.toFixed(0) : x.toFixed(2));
}

export function num(n: number): string {
  return Math.floor(n).toLocaleString('ja-JP');
}
