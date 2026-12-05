// 手描き風のペン。すべての線に小さなゆらぎを入れ、毎秒4回描き直して「線がふるえる」ようにする（ボイリング）

export const INK = '#3b2a20';

export interface Style {
  fill?: string | CanvasGradient | CanvasPattern;
  stroke?: string;
  lw?: number;
  /** ゆらぎの大きさ（px） */
  amp?: number;
}

export class Pen {
  frame = 0;
  private seed = 0;
  constructor(public ctx: CanvasRenderingContext2D) {}

  /** 毎フレームの最初に呼ぶ。boil は 4回/秒で変わる番号 */
  begin(boil: number) {
    this.frame = boil;
    this.seed = 0;
  }

  /** 決まった値を返すノイズ（-1〜1） */
  private n(i: number): number {
    const x = Math.sin(i * 127.1 + this.seed * 311.7 + this.frame * 74.7) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  }

  private jitter(pts: number[], amp: number): number[] {
    this.seed++;
    const out = new Array(pts.length);
    for (let i = 0; i < pts.length; i += 2) {
      out[i] = pts[i] + this.n(i) * amp;
      out[i + 1] = pts[i + 1] + this.n(i + 1) * amp;
    }
    return out;
  }

  private trace(pts: number[], closed: boolean) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    if (closed) c.closePath();
  }

  private paint(st: Style, closed: boolean) {
    const c = this.ctx;
    if (st.fill && closed) {
      c.fillStyle = st.fill;
      c.fill();
    }
    if (st.stroke !== 'none') {
      c.strokeStyle = st.stroke ?? INK;
      c.lineWidth = st.lw ?? 2.5;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.stroke();
    }
  }

  /** 点列で多角形を描く */
  poly(pts: number[], st: Style, closed = true) {
    const j = this.jitter(subdivide(pts, closed, 10), st.amp ?? 1.1);
    this.trace(j, closed);
    this.paint(st, closed);
  }

  line(x1: number, y1: number, x2: number, y2: number, st: Style = {}) {
    this.poly([x1, y1, x2, y2], st, false);
  }

  rect(x: number, y: number, w: number, h: number, st: Style, r = 0) {
    this.poly(roundRectPts(x, y, w, h, r), st);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, st: Style, rot = 0, a0 = 0, a1 = Math.PI * 2) {
    const full = a1 - a0 >= Math.PI * 2 - 1e-6;
    const per = Math.max(rx, ry) * Math.abs(a1 - a0);
    const n = Math.max(10, Math.min(64, Math.round(per / 7)));
    const pts: number[] = [];
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    for (let i = 0; i <= (full ? n - 1 : n); i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry;
      pts.push(cx + x * cr - y * sr, cy + x * sr + y * cr);
    }
    // 一部だけの弧も、塗りがあれば閉じて塗る（帽子や土の山など）
    const closed = full || !!st.fill;
    const j = this.jitter(pts, st.amp ?? 1.1);
    this.trace(j, closed);
    this.paint(st, closed);
  }

  circle(cx: number, cy: number, r: number, st: Style) {
    this.ellipse(cx, cy, r, r, st);
  }

  /** 点（目など）。ゆらぎは小さく */
  dot(x: number, y: number, r: number, color = INK) {
    const c = this.ctx;
    c.beginPath();
    c.arc(x + this.n(1) * 0.4, y + this.n(2) * 0.4, r, 0, Math.PI * 2);
    this.seed++;
    c.fillStyle = color;
    c.fill();
  }
}

/** 長い辺を細かく分ける（ゆらぎを自然にするため） */
function subdivide(pts: number[], closed: boolean, step: number): number[] {
  const out: number[] = [];
  const n = pts.length / 2;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const x1 = pts[i * 2];
    const y1 = pts[i * 2 + 1];
    const x2 = pts[((i + 1) % n) * 2];
    const y2 = pts[((i + 1) % n) * 2 + 1];
    const len = Math.hypot(x2 - x1, y2 - y1);
    const k = Math.max(1, Math.round(len / step));
    for (let j = 0; j < k; j++) out.push(x1 + ((x2 - x1) * j) / k, y1 + ((y2 - y1) * j) / k);
  }
  if (!closed) out.push(pts[pts.length - 2], pts[pts.length - 1]);
  return out;
}

function roundRectPts(x: number, y: number, w: number, h: number, r: number): number[] {
  r = Math.min(r, w / 2, h / 2);
  if (r <= 0) return [x, y, x + w, y, x + w, y + h, x, y + h];
  const pts: number[] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 4; i++) {
      const a = a0 + (Math.PI / 2) * (i / 4);
      pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
  };
  corner(x + w - r, y + r, -Math.PI / 2);
  corner(x + w - r, y + h - r, 0);
  corner(x + r, y + h - r, Math.PI / 2);
  corner(x + r, y + r, Math.PI);
  return pts;
}

/** 画用紙の質感（うっすらしたノイズ）のパターンを作る */
export function paperPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const g = c.getContext('2d')!;
  let s = 99;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1400; i++) {
    const a = r() * 0.5;
    g.fillStyle = r() < 0.5 ? `rgba(90,60,30,${a * 0.25})` : `rgba(255,255,255,${a * 0.5})`;
    g.fillRect(r() * 160, r() * 160, 1 + r() * 1.5, 1 + r() * 1.5);
  }
  return ctx.createPattern(c, 'repeat');
}
