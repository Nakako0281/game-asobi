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
    case 'pudding': {
      // プリン（左側が当たる面）
      p.poly([0, 0, 10, -54, 62, -54, 72, 0], { fill: '#f7d774', lw: 2.5 });
      p.poly([10, -54, 14, -66, 58, -66, 62, -54], { fill: '#8a4b23', lw: 2.5 });
      p.ellipse(36, 2, 40, 6, { fill: '#e9e2d0', lw: 2 });
      eyes(p, 30, -30);
      break;
    }
    case 'konnyaku': {
      p.rect(-46, -46, 92, 46, { fill: '#8d8a86', lw: 2.5 }, 6);
      for (let i = 0; i < 14; i++) p.dot(-38 + ((i * 37) % 80), -40 + ((i * 23) % 38), 1.6, '#4a4744');
      eyes(p, 0, -24, '#f4f0e6');
      break;
    }
    case 'kamaboko': {
      p.rect(0, -10, 90, 12, { fill: '#d9b27c', lw: 2.4 }, 2);
      p.ellipse(45, -10, 42, 40, { fill: '#f7f2ee', lw: 2.5 }, 0, Math.PI, Math.PI * 2);
      p.ellipse(45, -10, 42, 40, { stroke: '#e58a9a', lw: 6 }, 0, Math.PI * 1.02, Math.PI * 1.98);
      eyes(p, 45, -26);
      break;
    }
    case 'eraser': {
      p.rect(-40, -40, 80, 40, { fill: '#f4f4f2', lw: 2.5 }, 4);
      p.rect(-12, -42, 46, 44, { fill: '#3f74c9', lw: 2.2 }, 2);
      p.ctx.fillStyle = '#fff';
      eyes(p, -26, -20);
      break;
    }
    case 'cheese': {
      p.poly([0, 0, 0, -50, 80, 0], { fill: '#f4cf47', lw: 2.5 });
      p.circle(18, -14, 6, { fill: '#e3b52e', lw: 1.6 });
      p.circle(36, -6, 4, { fill: '#e3b52e', lw: 1.6 });
      eyes(p, 14, -30);
      break;
    }
    case 'hashi': {
      // 割り箸2本（先端が原点、右上にのびる）
      for (const d of [-6, 6]) p.poly([0 + d * 0.2, d, 150, -120 + d * 1.6, 154, -114 + d * 1.6, 4 + d * 0.2, 6 + d], { fill: '#e2c18e', lw: 2.2 });
      break;
    }
    case 'omori': {
      p.poly([-40, 0, -30, -46, 30, -46, 40, 0], { fill: '#6c6f76', lw: 2.5 });
      p.ellipse(0, -54, 14, 10, { lw: 4, stroke: '#6c6f76' });
      p.ellipse(0, -54, 14, 10, { lw: 2 });
      textC(c, '1kg', 0, -22, '#e8e8e8', 14);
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
    case 'jyuen': {
      p.ellipse(30, -30, 30, 30, { fill: '#c58a4a', lw: 2.5 });
      p.ellipse(30, -30, 22, 22, { stroke: '#9c6a34', lw: 1.6 });
      textC(c, '10', 30, -30, '#7a4f24', 18);
      break;
    }
    case 'pan': {
      // フライパンの底（平らな面で叩く）
      p.ellipse(0, -14, 64, 14, { fill: '#2f3238', lw: 2.5 });
      p.rect(60, -24, 90, 12, { fill: '#5a3d2a', lw: 2.2 }, 5);
      p.ellipse(0, -18, 40, 6, { stroke: '#5a5d63', lw: 2 });
      break;
    }
    case 'otama': {
      // おたま（丸い先で突く）
      p.ellipse(0, -16, 24, 18, { fill: '#d8dde3', lw: 2.5 });
      p.poly([16, -28, 140, -120, 146, -112, 22, -20], { fill: '#d8dde3', lw: 2.2 });
      break;
    }
    case 'ireba': {
      // 入れ歯（左が当たる面）
      p.ellipse(40, -22, 40, 24, { fill: '#f2a7b0', lw: 2.5 });
      for (let i = 0; i < 6; i++) p.rect(8 + i * 11, -30, 10, 16, { fill: '#ffffff', lw: 1.6 }, 3);
      p.dot(30, -40, 2.4);
      p.dot(50, -40, 2.4);
      break;
    }
    case 'koppu': {
      // 逆さのガラスのコップ（口で叩く）
      p.poly([-40, 0, -30, -70, 30, -70, 40, 0], { fill: 'rgba(200,230,245,0.75)', lw: 2.5 });
      p.line(-22, -60, -26, -10, { stroke: '#ffffff', lw: 3 });
      break;
    }
    case 'quartz': {
      // 水晶（とがった柱。下の面で叩く）
      p.poly([-26, 0, -26, -60, 0, -86, 26, -60, 26, 0], { fill: '#eadff7', lw: 2.5 });
      p.line(0, -86, 0, 0, { stroke: '#c9b6e6', lw: 1.6 });
      p.line(-26, -60, 26, -60, { stroke: '#c9b6e6', lw: 1.6 });
      eyes(p, 0, -34);
      break;
    }
    case 'carbide': {
      // 超硬合金のプレス機（上から押しつぶす）
      p.rect(-70, -40, 140, 40, { fill: '#7d8590', lw: 2.6 }, 4);
      p.rect(-20, -220, 40, 182, { fill: '#a9b1ba', lw: 2.4 });
      p.rect(-80, -60, 160, 22, { fill: '#5d6570', lw: 2.4 }, 3);
      textC(c, 'PRESS', 0, -20, '#e8e8e8', 13);
      break;
    }
    case 'sapphire': {
      // サファイア（左が当たる面）
      p.poly([0, -30, 20, -60, 60, -60, 80, -30, 40, 0], { fill: '#3f6fd8', lw: 2.5 });
      p.poly([20, -60, 40, -30, 60, -60], { fill: '#6f97ec', lw: 1.6 });
      p.line(0, -30, 80, -30, { stroke: '#a9c3f5', lw: 1.6 });
      eyes(p, 40, -42, '#ffffff');
      break;
    }
    case 'diamond': {
      // ダイヤモンドカッター（回る刃。下の端で切る）
      const a = t * 12;
      p.ellipse(0, -70, 70, 70, { fill: '#d6dde4', lw: 2.6 });
      for (let i = 0; i < 16; i++) {
        const q = a + (i / 16) * Math.PI * 2;
        p.line(Math.cos(q) * 62, -70 + Math.sin(q) * 62, Math.cos(q) * 74, -70 + Math.sin(q) * 74, { stroke: '#8fd6f0', lw: 4 });
      }
      p.circle(0, -70, 14, { fill: '#5d6570', lw: 2.2 });
      break;
    }
    case 'hocho': {
      // 包丁（刃が下）
      p.poly([-70, 0, 60, 0, 70, -10, 70, -46, -60, -46], { fill: '#dfe5ea', lw: 2.5 });
      p.line(-60, -8, 60, -8, { stroke: '#ffffff', lw: 2 });
      p.rect(70, -40, 70, 24, { fill: '#2b2f3a', lw: 2.4 }, 6);
      p.dot(90, -28, 2.5, '#c9cfd6');
      p.dot(120, -28, 2.5, '#c9cfd6');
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
export const FOE_SIZE: Record<string, { w: number; h: number }> = {
  pudding: { w: 72, h: 66 },
  konnyaku: { w: 92, h: 46 },
  kamaboko: { w: 90, h: 50 },
  eraser: { w: 80, h: 42 },
  cheese: { w: 80, h: 50 },
  hashi: { w: 150, h: 120 },
  omori: { w: 80, h: 64 },
  nabe: { w: 140, h: 52 },
  jyuen: { w: 60, h: 60 },
  pan: { w: 150, h: 28 },
  otama: { w: 140, h: 120 },
  hocho: { w: 210, h: 46 },
  ireba: { w: 80, h: 46 },
  koppu: { w: 80, h: 70 },
  quartz: { w: 52, h: 86 },
  carbide: { w: 160, h: 60 },
  sapphire: { w: 80, h: 60 },
  diamond: { w: 148, h: 148 },
};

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
