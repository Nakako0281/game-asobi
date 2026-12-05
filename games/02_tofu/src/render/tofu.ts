// 豆腐と相手の絵。すべてコードで描く（手描き風のペン）
import { INK, Pen } from './pen';

export type Face = 'calm' | 'brace' | 'ouch' | 'shine' | 'tired' | 'crumble';

export interface TofuLook {
  /** 豆腐の下の真ん中 */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 縦の伸び縮み（1 がふつう。0.8 でつぶれる） */
  sy: number;
  /** 硬さの見た目 0〜1（0：やわらかい白、1：金属のような光） */
  hard: number;
  /** ひびの数 0〜5 */
  cracks: number;
  face: Face;
  t: number;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
function mix(c1: [number, number, number], c2: [number, number, number], k: number) {
  return `rgb(${Math.round(lerp(c1[0], c2[0], k))},${Math.round(lerp(c1[1], c2[1], k))},${Math.round(lerp(c1[2], c2[2], k))})`;
}

// ひびの形（毎回同じになるように決めておく）
const CRACKS = [
  [0.1, 0.0, 0.18, 0.25, 0.12, 0.42],
  [0.72, 0.0, 0.66, 0.2, 0.75, 0.38, 0.7, 0.5],
  [0.0, 0.62, 0.2, 0.58, 0.28, 0.72],
  [1.0, 0.7, 0.85, 0.66, 0.8, 0.85],
  [0.45, 1.0, 0.5, 0.8, 0.42, 0.68, 0.52, 0.55],
];

export function drawTofu(p: Pen, o: TofuLook) {
  const c = p.ctx;
  const w = o.w * (1 + (1 - o.sy) * 0.5); // つぶれると横に広がる
  const h = o.h * o.sy;
  const top = o.h * 0.22 * o.sy; // 上の面の奥行き
  const x0 = o.x - w / 2;
  const y0 = o.y - h;
  // 色：やわらかい白 → 灰色がかる → 金属の光
  const k = Math.min(1, o.hard);
  const front = k < 0.6 ? mix([251, 248, 236], [214, 216, 214], k / 0.6) : mix([214, 216, 214], [176, 188, 204], (k - 0.6) / 0.4);
  const upper = k < 0.6 ? mix([255, 254, 248], [232, 234, 232], k / 0.6) : mix([232, 234, 232], [220, 230, 244], (k - 0.6) / 0.4);
  // 影
  p.ellipse(o.x, o.y + 2, w * 0.58, 8, { fill: 'rgba(43,47,58,0.18)', stroke: 'none' });
  // 上の面
  p.poly([x0, y0, x0 + w, y0, x0 + w - 14, y0 - top, x0 + 14, y0 - top], { fill: upper, lw: 2.5 });
  // 前の面
  p.rect(x0, y0, w, h, { fill: front, lw: 2.5 }, 6);
  // 硬くなるほど、光の筋が増える
  if (k > 0.35) {
    c.save();
    c.globalAlpha = Math.min(0.8, (k - 0.35) * 1.5);
    const shift = ((o.t * 0.35) % 1.6) - 0.3;
    p.line(x0 + w * shift, y0 + 6, x0 + w * (shift + 0.18), y0 + h - 6, { stroke: '#ffffff', lw: 4 });
    if (k > 0.7) p.line(x0 + w * (shift + 0.12), y0 + 6, x0 + w * (shift + 0.22), y0 + h * 0.6, { stroke: '#ffffff', lw: 2 });
    c.restore();
  }
  // ひび
  for (let i = 0; i < Math.min(5, o.cracks); i++) {
    const cr = CRACKS[i];
    const pts: number[] = [];
    for (let j = 0; j < cr.length; j += 2) pts.push(x0 + cr[j] * w, y0 + cr[j + 1] * h);
    p.poly(pts, { stroke: '#8a8478', lw: 1.6 }, false);
  }
  // 顔
  const fx = o.x;
  const fy = y0 + h * 0.48;
  const ew = Math.min(18, w * 0.16);
  switch (o.face) {
    case 'brace':
      // ＞＜
      p.poly([fx - ew - 6, fy - 5, fx - ew + 2, fy, fx - ew - 6, fy + 5], { lw: 2.4 }, false);
      p.poly([fx + ew + 6, fy - 5, fx + ew - 2, fy, fx + ew + 6, fy + 5], { lw: 2.4 }, false);
      p.line(fx - 6, fy + 10, fx + 6, fy + 10, { lw: 2.4 });
      break;
    case 'ouch':
      p.circle(fx - ew, fy, 4, { lw: 2 });
      p.circle(fx + ew, fy, 4, { lw: 2 });
      p.ellipse(fx, fy + 12, 5, 4, { fill: '#c86a5a', lw: 2 });
      break;
    case 'shine':
      star(p, fx - ew, fy, 6);
      star(p, fx + ew, fy, 6);
      p.ellipse(fx, fy + 9, 7, 4, { fill: '#c86a5a', lw: 2 }, 0, 0, Math.PI);
      break;
    case 'tired':
    case 'crumble':
      p.line(fx - ew - 5, fy, fx - ew + 5, fy + 1, { lw: 2.2 });
      p.line(fx + ew - 5, fy + 1, fx + ew + 5, fy, { lw: 2.2 });
      p.poly([fx - 7, fy + 12, fx, fy + 9, fx + 7, fy + 12], { lw: 2 }, false);
      break;
    default:
      p.dot(fx - ew, fy, 3.2);
      p.dot(fx + ew, fy, 3.2);
      p.ellipse(fx, fy + 8, 5, 3, { lw: 2 }, 0, 0.15, Math.PI - 0.15);
  }
}

function star(p: Pen, x: number, y: number, r: number) {
  const pts: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.4 : r;
    pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  p.poly(pts, { fill: '#ffd34a', lw: 1.6 });
}

/** 相手を描く。x, y は「当たる面」の位置（slam/chop は下端、bump は左端、poke は先端） */
export function drawFoe(p: Pen, id: string, x: number, y: number, t: number, rot = 0) {
  const c = p.ctx;
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  switch (id) {
    // ---- 食卓
    case 'spoon': {
      // スプーン（ふくらんだ背で叩く）
      p.poly([10, -30, 120, -150, 128, -142, 18, -22], { fill: '#d8dde3', lw: 2.2 });
      p.ellipse(0, -16, 22, 16, { fill: '#e4e8ec', lw: 2.5 });
      p.ellipse(-6, -20, 8, 4, { fill: '#ffffff', stroke: 'none' });
      eyes(p, 2, -14);
      break;
    }
    case 'fork': {
      // フォーク（先で突く。先端が原点、右上にのびる）
      p.poly([22, -30, 140, -130, 146, -123, 30, -22], { fill: '#d8dde3', lw: 2.2 });
      p.poly([4, -10, 30, -40, 38, -30, 12, -2], { fill: '#d8dde3', lw: 2.2 });
      for (let k = 0; k < 4; k++) {
        const o = k * 5 - 7;
        p.line(4 + o * 0.7, -10 + o * 0.7 + 4, -10 + o * 0.7, 4 + o * 0.7 + 4, { stroke: '#2b2f3a', lw: 2.2 });
      }
      break;
    }
    case 'hashi': {
      // お箸2本（先端が原点、右上にのびる）
      for (const d of [-6, 6]) p.poly([0 + d * 0.2, d, 150, -120 + d * 1.6, 154, -114 + d * 1.6, 4 + d * 0.2, 6 + d], { fill: '#c0563a', lw: 2.2 });
      break;
    }
    case 'shamoji': {
      // しゃもじ（平らな面で叩く。ごはん粒つき）
      p.rect(-7, -130, 14, 80, { fill: '#e8d3ad', lw: 2.2 }, 5);
      p.ellipse(0, -28, 30, 30, { fill: '#f1e2c2', lw: 2.5 });
      for (const [gx, gy] of [[-12, -14], [8, -10], [14, -30]]) p.ellipse(gx, gy, 4, 2.6, { fill: '#ffffff', lw: 1.2 });
      eyes(p, 0, -34);
      break;
    }
    case 'koppu': {
      // 逆さのコップ（口で叩く）
      p.poly([-40, 0, -30, -70, 30, -70, 40, 0], { fill: 'rgba(200,230,245,0.75)', lw: 2.5 });
      p.line(-22, -60, -26, -10, { stroke: '#ffffff', lw: 3 });
      break;
    }
    // ---- 台所
    case 'otama': {
      // おたま（丸い先で突く）
      p.ellipse(0, -16, 24, 18, { fill: '#d8dde3', lw: 2.5 });
      p.poly([16, -28, 140, -120, 146, -112, 22, -20], { fill: '#d8dde3', lw: 2.2 });
      break;
    }
    case 'menbo': {
      // めん棒（テーブルの上を転がってくる。左が当たる面）
      const a = -t * 9;
      p.rect(0, -30, 130, 28, { fill: '#e2c18e', lw: 2.5 }, 13);
      for (let k = 0; k < 4; k++) {
        const x = 20 + ((((a / (Math.PI * 2)) * 30 + k * 30) % 120) + 120) % 120;
        p.line(x, -26, x - 4, -6, { stroke: '#c9a06a', lw: 1.6 });
      }
      p.rect(130, -22, 30, 12, { fill: '#c9a06a', lw: 2 }, 5);
      eyes(p, 40, -16);
      break;
    }
    case 'surikogi': {
      // すりこぎ（丸い先で上から）
      p.rect(-15, -150, 30, 146, { fill: '#d9b27c', lw: 2.5 }, 14);
      p.line(-6, -140, -6, -20, { stroke: '#e8cfa0', lw: 3 });
      break;
    }
    case 'nabe': {
      // 逆さにした鍋（底で叩く）
      p.rect(-58, -52, 116, 52, { fill: '#c9cfd6', lw: 2.5 }, 6);
      p.rect(-70, -40, 14, 8, { fill: '#2b2f3a', lw: 2 }, 3);
      p.rect(56, -40, 14, 8, { fill: '#2b2f3a', lw: 2 }, 3);
      p.line(-50, -12, 50, -12, { stroke: '#e9eef3', lw: 3 });
      break;
    }
    case 'nikutataki': {
      // 肉たたき（ぎざぎざの面で叩く）
      const teeth: number[] = [-38, -10];
      for (let k = 0; k < 8; k++) teeth.push(-38 + k * 9.5 + 4.75, 0, -38 + (k + 1) * 9.5, -10);
      teeth.push(38, -46, -38, -46);
      p.poly(teeth, { fill: '#b8bfc7', lw: 2.4 });
      p.rect(-7, -150, 14, 106, { fill: '#5a3d2a', lw: 2.2 }, 5);
      break;
    }
    // ---- 豆腐工場
    case 'tekkyu': {
      // 鉄球（くさりで横から ぶつかる。左が当たる面）
      p.line(40, -40, 150, -260, { stroke: '#5d6570', lw: 4 });
      p.circle(40, -40, 40, { fill: '#4a4f58', lw: 2.6 });
      p.ellipse(28, -54, 12, 7, { fill: '#7a808a', stroke: 'none' });
      eyes(p, 40, -36, '#e8e8e8');
      break;
    }
    case 'drill': {
      // ドリル（回る先で突く。先端が原点、右上にのびる）
      p.poly([0, 0, 44, -24, 26, -46], { fill: '#c9cfd6', lw: 2.4 });
      for (let k = 0; k < 3; k++) {
        const q = ((t * 3 + k / 3) % 1) * 0.8 + 0.1;
        p.line(44 * q, -24 * q, 26 * q, -46 * q, { stroke: '#7d8590', lw: 2 });
      }
      p.poly([30, -30, 120, -110, 140, -90, 50, -10], { fill: '#e0a43a', lw: 2.5 });
      p.rect(118, -128, 50, 40, { fill: '#3a3f48', lw: 2.4 }, 6);
      break;
    }
    case 'hammer': {
      // ハンマー（上から）
      p.rect(-8, -190, 16, 150, { fill: '#5a3d2a', lw: 2.4 }, 5);
      p.rect(-46, -48, 92, 48, { fill: '#4a4f58', lw: 2.6 }, 4);
      p.line(-40, -40, 40, -40, { stroke: '#7a808a', lw: 3 });
      eyes(p, 0, -22, '#e8e8e8');
      break;
    }
    case 'press': {
      // プレス機（上から押しつぶす）
      p.rect(-70, -40, 140, 40, { fill: '#7d8590', lw: 2.6 }, 4);
      p.rect(-20, -220, 40, 182, { fill: '#a9b1ba', lw: 2.4 });
      p.rect(-80, -60, 160, 22, { fill: '#5d6570', lw: 2.4 }, 3);
      textC(c, 'PRESS', 0, -20, '#e8e8e8', 13);
      break;
    }
    case 'cutter': {
      // ダイヤモンドカッター（回る刃。下の端で切る）
      const a = t * 12;
      p.ellipse(0, -70, 70, 70, { fill: '#d6dde4', lw: 2.6 });
      for (let k = 0; k < 16; k++) {
        const q = a + (k / 16) * Math.PI * 2;
        p.line(Math.cos(q) * 62, -70 + Math.sin(q) * 62, Math.cos(q) * 74, -70 + Math.sin(q) * 74, { stroke: '#8fd6f0', lw: 4 });
      }
      p.circle(0, -70, 14, { fill: '#5d6570', lw: 2.2 });
      break;
    }
  }
  c.restore();
}

function eyes(p: Pen, x: number, y: number, col = INK) {
  // まじめな顔（目だけ。眉はまっすぐ）
  p.dot(x - 9, y, 2.6, col);
  p.dot(x + 9, y, 2.6, col);
  p.line(x - 14, y - 7, x - 4, y - 6, { stroke: col, lw: 1.8 });
  p.line(x + 4, y - 6, x + 14, y - 7, { stroke: col, lw: 1.8 });
}

function textC(c: CanvasRenderingContext2D, s: string, x: number, y: number, col: string, size: number) {
  c.font = `600 ${size}px "Klee One", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = col;
  c.fillText(s, x, y);
}

/** 相手の攻撃の形（当たる面の向き） */

/** 薬味の絵（降ってくるとき・豆腐の上） */
/**
 * 豆腐の上に積む1段。y はその段の下の面。段の高さを返す
 * しょうゆは、びんではなく「かかった」しょうゆ（たれて流れる）
 */
export function drawStackPiece(p: Pen, kind: string, x: number, y: number, i: number): number {
  const w = 50 + Math.sin(i * 1.7) * 6;
  if (kind === 'negi') {
    for (let j = 0; j < 4; j++) {
      const dx = (j - 1.5) * (w / 4.2) + Math.sin(i * 3 + j) * 2;
      p.ellipse(x + dx, y - 5, 6.5, 4.5, { fill: '#9fd36a', lw: 1.6 });
      p.ellipse(x + dx, y - 5, 2.5, 1.6, { fill: '#e8f5c8', stroke: 'none' });
    }
    return 9;
  }
  if (kind === 'shoga') {
    p.ellipse(x, y - 6, w * 0.36, 7, { fill: '#f2d36b', lw: 2 });
    p.ellipse(x - 6, y - 8, 5, 2.5, { fill: '#fbe9a8', stroke: 'none' });
    return 11;
  }
  // しょうゆ：上にかかって、両はしから たれる
  p.ellipse(x, y - 2.5, w * 0.48, 4, { fill: '#5a3424', lw: 1.6 });
  p.line(x - w * 0.4, y - 1, x - w * 0.42, y + 9, { stroke: '#5a3424', lw: 3 });
  p.line(x + w * 0.3, y - 1, x + w * 0.31, y + 6, { stroke: '#5a3424', lw: 3 });
  return 5;
}

export function drawTopping(p: Pen, kind: string, x: number, y: number, sc = 1) {
  const c = p.ctx;
  c.save();
  c.translate(x, y);
  c.scale(sc, sc);
  if (kind === 'negi') {
    for (const [dx, dy] of [[-8, 2], [6, -2], [0, 8], [10, 8], [-10, -8]]) p.circle(dx, dy, 6, { fill: '#9fd36a', lw: 1.8 });
  } else if (kind === 'shoga') {
    p.ellipse(0, 2, 14, 10, { fill: '#f2d36b', lw: 2 });
    p.ellipse(-4, -2, 5, 3, { fill: '#fbe9a8', stroke: 'none' });
  } else {
    // しょうゆ（小さなさし）
    p.rect(-9, -12, 18, 24, { fill: '#5a3424', lw: 2 }, 5);
    p.rect(-5, -18, 10, 7, { fill: '#c0563a', lw: 1.8 }, 2);
  }
  c.restore();
}
