// 数字の表示

// M4：深い地層ではお金が京を超えるので、日本の数の単位を澗まで足す
// M6.1：月に着いたあとも続けると澗（10の36乗）を超え、「1.56e+4澗」と出ていた（プレイテスト 2026-12-17「バグって見える」）
//   日本の数の単位を、いちばん大きい 無量大数（10の68乗）まで足す。その先は「万無量大数」のように重ねる（e+ は出さない）
const UNITS = [
  { v: 1e68, s: '無量大数' },
  { v: 1e64, s: '不可思議' },
  { v: 1e60, s: '那由他' },
  { v: 1e56, s: '阿僧祇' },
  { v: 1e52, s: '恒河沙' },
  { v: 1e48, s: '極' },
  { v: 1e44, s: '載' },
  { v: 1e40, s: '正' },
  { v: 1e36, s: '澗' },
  { v: 1e32, s: '溝' },
  { v: 1e28, s: '穣' },
  { v: 1e24, s: '秭' },
  { v: 1e20, s: '垓' },
  { v: 1e16, s: '京' },
  { v: 1e12, s: '兆' },
  { v: 1e8, s: '億' },
  { v: 1e4, s: '万' },
];

/** お金：1,234円 / 12.3万円 / 4.56億円 */
export function yen(n: number): string {
  return num(n) + '円';
}

export function num(n: number): string {
  if (!Number.isFinite(n)) return '∞';
  n = Math.floor(n);
  for (const u of UNITS) {
    if (n >= u.v) {
      const x = n / u.v;
      // 無量大数より大きいときは、無量大数の前に もう一度 単位をつける（例：1.2万無量大数）
      if (x >= 1e4) return num(x) + u.s;
      return (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)) + u.s;
    }
  }
  return n.toLocaleString('ja-JP');
}

/** 深さ：12.34m / 123.4m / 1,234m / 12.34km / 1,234km（M5：地球の裏側は 12,742km） */
export function meters(m: number): string {
  if (m < 100) return m.toFixed(2) + 'm';
  if (m < 1000) return m.toFixed(1) + 'm';
  if (m < 10000) return Math.floor(m).toLocaleString('ja-JP') + 'm';
  return km(m);
}

function km(m: number): string {
  const k = m / 1000;
  if (k < 100) return (Math.floor(k * 100) / 100).toFixed(2) + 'km';
  if (k < 1000) return (Math.floor(k * 10) / 10).toFixed(1) + 'km';
  return Math.floor(k).toLocaleString('ja-JP') + 'km';
}

/** 1タップや毎秒の進み：3.2cm / 1.25m */
export function smallMeters(m: number): string {
  if (m < 0.01) return (m * 100).toFixed(2) + 'cm';
  if (m < 1) return (m * 100).toFixed(1) + 'cm';
  if (m < 100) return m.toFixed(2) + 'm';
  if (m < 10000) return Math.floor(m).toLocaleString('ja-JP') + 'm';
  return km(m);
}

export function clock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}分${String(s).padStart(2, '0')}秒`;
}
