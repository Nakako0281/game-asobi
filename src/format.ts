// 数字の表示

const UNITS = [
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
  n = Math.floor(n);
  for (const u of UNITS) {
    if (n >= u.v) {
      const x = n / u.v;
      return (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)) + u.s;
    }
  }
  return n.toLocaleString('ja-JP');
}

/** 深さ：12.34m / 123.4m / 1,234m */
export function meters(m: number): string {
  if (m < 100) return m.toFixed(2) + 'm';
  if (m < 1000) return m.toFixed(1) + 'm';
  return Math.floor(m).toLocaleString('ja-JP') + 'm';
}

/** 1タップや毎秒の進み：3.2cm / 1.25m */
export function smallMeters(m: number): string {
  if (m < 0.01) return (m * 100).toFixed(2) + 'cm';
  if (m < 1) return (m * 100).toFixed(1) + 'cm';
  if (m < 100) return m.toFixed(2) + 'm';
  return Math.floor(m).toLocaleString('ja-JP') + 'm';
}

export function clock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}分${String(s).padStart(2, '0')}秒`;
}
