// 数字の表示

/** 硬さ（HV）：0.0023 / 0.123 / 12.3 / 1,234 / 1,234万 / 1.23億 / 4,010億 / 1.23兆（エンドレスで大きくなる） */
export function hvText(n: number): string {
  if (n < 0.01) return n.toFixed(4);
  if (n < 1000) return n.toPrecision(3);
  if (n < 1e5) return Math.round(n).toLocaleString('ja-JP');
  if (n < 1e8) return Math.round(n / 1e4).toLocaleString('ja-JP') + '万';
  const units: [number, string][] = [[1e8, '億'], [1e12, '兆'], [1e16, '京'], [1e20, '垓']];
  for (let i = units.length - 1; i >= 0; i--) {
    const [u, name] = units[i];
    if (n < u) continue;
    const x = n / u;
    // 1,000億 のように、3けた目より上は toPrecision だと 4.01e+3 になるので、整数にしてカンマで区切る
    return (x < 1000 ? x.toPrecision(3) : Math.round(x).toLocaleString('ja-JP')) + name;
  }
  return String(n);
}

/** 倍率：×1.35 */
export function times(x: number): string {
  return '×' + (x >= 10 ? x.toFixed(0) : x.toFixed(2));
}

export function num(n: number): string {
  return Math.floor(n).toLocaleString('ja-JP');
}
