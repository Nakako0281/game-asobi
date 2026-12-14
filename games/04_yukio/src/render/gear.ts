// 道具と重機と社員の見た目（M1・M2）。アセットは使わず、すべてコードで描く
import type { StaffType, ToolId } from '../balance';
import { type HatStyle, type Look, YUKIO_LOOK } from './field';
import type { Pen } from './pen';

/** 社員の服（種類ごと。遠くからでも見分けられる色） */
export const STAFF_LOOK: Record<StaffType, Look> = {
  shinsotsu: { hat: '#5cb06a', coat: '#4a8a5a', scarf: '#f2ede4', face: 'glasses' },
  veteran: { hat: '#5a4a3a', coat: '#8a5a32', scarf: '#c8a26a' },
  plow: { hat: '#f2b544', coat: '#e09a2a', scarf: '#5a5a5a', face: 'helmet' },
  jiichan: { hat: '#7a3a2a', coat: '#6a6a78', scarf: '#a83a3a', face: 'beard' },
  nazo: { hat: '#22252b', coat: '#22252b', scarf: '#5a5f68', face: 'shades' },
  part: { hat: '#e8a0b4', coat: '#9a5a8a', scarf: '#f2d24a', hatStyle: 'hood' },
  baito: { hat: '#4a7fc1', coat: '#e89ab0', scarf: '#ffffff' },
};

// ---- 一人ずつの見た目（M2.3：奥さん「スタッフの見た目に もう少しバリエーションがほしい。色違いとか帽子違い」）
//   種類の服の色（遠くからの見分け）は だいたい残して、帽子の形・帽子とマフラーの色・服の濃さを 名前から決める

const HAT_COLS = ['#d9534a', '#4a7fc1', '#5cb06a', '#f2b544', '#8a5ab0', '#e07a3a', '#3a3f47', '#c94a7a', '#2f8f8a', '#f2ede4'];
const SCARF_COLS = ['#f2b544', '#f2ede4', '#d9534a', '#4a7fc1', '#5cb06a', '#e89ab0', '#8a5ab0', '#c8a26a'];
const BAITO_COATS = ['#e89ab0', '#7ab8e0', '#f2c45a', '#9ad08a', '#c8a0e0', '#f29a6a'];
const HAT_STYLES: Record<StaffType, HatStyle[]> = {
  shinsotsu: ['pom', 'plain', 'earflap', 'pom'],
  veteran: ['cap', 'band', 'plain'],
  plow: ['pom'], // ヘルメット（face）なので 形は使わない
  jiichan: ['cap', 'earflap', 'band'],
  nazo: ['plain'],
  part: ['hood', 'hood', 'pom', 'plain'],
  baito: ['pom', 'plain', 'earflap', 'band'],
};

function hashOf(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return h >>> 0;
}

function shade(hex: string, k: number): string {
  const p = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const q = p.map((v) => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k)));
  return `#${q.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** その人の見た目（種類と名前で決まる。同じ人は いつも同じ見た目） */
export function lookOf(type: StaffType, name: string): Look {
  const base = STAFF_LOOK[type];
  if (type === 'nazo') return base; // 謎の新人は いつも 黒ずくめ
  const h = hashOf(`${type}:${name}`);
  const pick = <T>(a: T[], sh: number) => a[(h >>> sh) % a.length];
  const styles = HAT_STYLES[type];
  const coat = type === 'baito' ? pick(BAITO_COATS, 3) : shade(base.coat, [-0.18, 0, 0.16, 0.08][(h >>> 9) % 4]);
  const hat = type === 'plow' ? pick(['#f2b544', '#e8e2d0', '#4a7fc1', '#e07a3a'], 5) : type === 'part' ? pick(['#e8a0b4', '#f2ede4', '#a8c8e8', '#f2d24a', '#c8e0a8'], 5) : pick(HAT_COLS, 5);
  return { ...base, coat, hat, scarf: pick(SCARF_COLS, 13), hatStyle: pick(styles, 17) };
}
export { YUKIO_LOOK };

/** ゾンデ棒の色（竹・アルミ・カーボン） */
export function poleColor(id: ToolId | null): string {
  return id === 'take' ? '#b89a4a' : id === 'alumi' ? '#aeb6c0' : id === 'carbon' ? '#2a2a2a' : id === 'detector' ? '#6b7480' : '#6b7480';
}

/** 重機か（掘るとき 人ではなく機械を描く） */
export function isMachine(id: ToolId | null): boolean {
  return id === 'kogata' || id === 'josetsu' || id === 'shovel' || id === 'rotary';
}

/**
 * 重機（x, y は地面の中心。k は大きさ。ph で動く）。右向き
 * 小型除雪機（手押し）・除雪機（乗る）・ショベルカー・ロータリー除雪車
 */
export function drawMachine(pen: Pen, id: ToolId, x: number, y: number, k: number, ph: number, look: Look = YUKIO_LOOK) {
  const c = pen.ctx;
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.fillStyle = 'rgba(70,90,120,0.25)';
  c.beginPath();
  c.ellipse(0, 1, 24, 5, 0, 0, Math.PI * 2);
  c.fill();
  const shake = Math.sin(ph * 40) * 0.6;
  c.translate(0, shake);
  // 雪を飛ばす（シュートから弧を描いて）
  const spray = (sx: number, sy: number, dir: number) => {
    c.fillStyle = '#ffffff';
    c.strokeStyle = 'rgba(120,150,185,0.6)';
    c.lineWidth = 0.8;
    for (let i = 0; i < 5; i++) {
      const t = (ph * 1.6 + i / 5) % 1;
      const px = sx + dir * t * 26;
      const py = sy - Math.sin(t * Math.PI) * 16 - t * 4;
      c.beginPath();
      c.arc(px, py, 2.4 - t, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  };
  if (id === 'kogata') {
    // 手押しの小型除雪機
    pen.circle(-10, -3, 4, { fill: '#2f3a48', lw: 1.4 });
    pen.rect(-14, -16, 22, 12, { fill: '#d9443a', lw: 1.8 }, 3);
    pen.ellipse(10, -8, 6, 8, { fill: '#b8c0c8', lw: 1.6 });
    pen.line(-12, -16, -22, -32, { lw: 2.2 });
    pen.line(-22, -32, -26, -32, { lw: 2.2 });
    pen.rect(-2, -26, 4, 10, { fill: '#d9443a', lw: 1.4 }, 1);
    spray(0, -27, -1);
  } else if (id === 'josetsu') {
    // 乗る除雪機
    pen.circle(-12, -4, 5, { fill: '#2f3a48', lw: 1.4 });
    pen.circle(6, -4, 5, { fill: '#2f3a48', lw: 1.4 });
    pen.rect(-18, -20, 30, 15, { fill: '#f2b544', lw: 1.8 }, 3);
    pen.ellipse(16, -10, 7, 10, { fill: '#b8c0c8', lw: 1.6 });
    pen.rect(-4, -34, 5, 14, { fill: '#f2b544', lw: 1.4 }, 1);
    // 運転する人
    pen.circle(-10, -32, 6, { fill: '#f4c9a0', lw: 1.5 });
    pen.ellipse(-10, -35, 6.5, 4.5, { fill: look.hat, lw: 1.3 }, 0, Math.PI, Math.PI * 2);
    pen.rect(-15, -26, 10, 7, { fill: look.coat, lw: 1.4 }, 3);
    spray(-2, -35, -1);
  } else if (id === 'shovel') {
    // ショベルカー
    pen.rect(-22, -9, 34, 9, { fill: '#3a3f47', lw: 1.8 }, 4.5);
    pen.rect(-18, -24, 24, 15, { fill: '#f2b544', lw: 1.8 }, 3);
    pen.rect(-16, -36, 12, 12, { fill: '#cfe3f2', lw: 1.6 }, 2);
    pen.circle(-10, -30, 3.5, { fill: '#f4c9a0', lw: 1.2 });
    const a = Math.sin(ph * 5) * 0.35;
    const ex = 6 + Math.cos(-0.9 + a) * 18;
    const ey = -22 + Math.sin(-0.9 + a) * 18;
    pen.line(4, -20, ex, ey, { stroke: '#e0a020', lw: 4 });
    const bx = ex + 10;
    const by = ey + 18 - a * 8;
    pen.line(ex, ey, bx, by, { stroke: '#e0a020', lw: 3.4 });
    pen.poly([bx - 4, by - 2, bx + 6, by - 2, bx + 4, by + 7, bx - 4, by + 5], { fill: '#8a8f96', lw: 1.5 });
  } else if (id === 'rotary') {
    // ロータリー除雪車
    pen.circle(-16, -5, 6, { fill: '#2f3a48', lw: 1.4 });
    pen.circle(6, -5, 6, { fill: '#2f3a48', lw: 1.4 });
    pen.rect(-26, -26, 30, 21, { fill: '#e8743b', lw: 1.8 }, 3);
    pen.rect(-4, -32, 14, 25, { fill: '#e8743b', lw: 1.8 }, 3);
    pen.rect(-1, -29, 9, 8, { fill: '#cfe3f2', lw: 1.4 }, 1.5);
    pen.circle(3.5, -25, 2.6, { fill: '#f4c9a0', lw: 1 });
    // 前の回るドラム
    pen.circle(18, -13, 9, { fill: '#b8c0c8', lw: 1.8 });
    for (let i = 0; i < 4; i++) {
      const a = ph * 12 + (i * Math.PI) / 2;
      pen.line(18, -13, 18 + Math.cos(a) * 8, -13 + Math.sin(a) * 8, { lw: 1.4 });
    }
    pen.rect(-20, -40, 5, 14, { fill: '#e8743b', lw: 1.4 }, 1);
    spray(-18, -41, -1);
  }
  c.restore();
}

/** ホームセンターと倉庫の道具の絵（cx, cy が真ん中、s が大きさ） */
export function drawToolIcon(pen: Pen, id: ToolId, cx: number, cy: number, s: number) {
  const c = pen.ctx;
  c.save();
  c.translate(cx, cy);
  c.scale(s / 48, s / 48);
  switch (id) {
    case 'take':
    case 'alumi':
    case 'carbon': {
      const col = poleColor(id);
      c.rotate(0.5);
      pen.rect(-2.5, -22, 5, 44, { fill: col, lw: 1.6 }, 2);
      if (id === 'take') for (const y of [-12, 0, 12]) pen.line(-3, y, 3, y, { lw: 1.4 });
      if (id === 'carbon') pen.rect(-2.5, -22, 5, 6, { fill: '#d9443a', lw: 1.2 }, 1);
      pen.poly([-2.5, 22, 2.5, 22, 0, 27], { fill: '#8a8f96', lw: 1.2 });
      break;
    }
    case 'techo':
      pen.rect(-14, -18, 26, 34, { fill: '#a83a3a', lw: 1.8 }, 3);
      pen.rect(-10, -14, 18, 26, { fill: '#fffdf6', lw: 1.2 }, 1);
      for (let i = 0; i < 4; i++) pen.line(-7, -9 + i * 6, 5, -9 + i * 6, { stroke: '#9aa4b0', lw: 1 });
      c.rotate(0.6);
      pen.rect(6, -20, 4, 28, { fill: '#f2b544', lw: 1.2 }, 1);
      break;
    case 'detector':
      pen.line(-12, -20, 8, 14, { lw: 2.6 });
      pen.ellipse(12, 18, 11, 5, { fill: '#3a3f47', lw: 1.8 });
      pen.rect(-18, -24, 13, 9, { fill: '#5cb06a', lw: 1.6 }, 2);
      c.strokeStyle = '#e8743b';
      c.lineWidth = 1.6;
      for (const r of [5, 9]) {
        c.beginPath();
        c.arc(-11, -26, r, -2.4, -0.8);
        c.stroke();
      }
      break;
    case 'scoop':
      c.rotate(0.5);
      pen.line(0, -22, 0, 8, { stroke: '#9a6a3c', lw: 3 });
      pen.rect(-5, -26, 10, 5, { fill: '#3a3f47', lw: 1.4 }, 2);
      pen.poly([-8, 8, 8, 8, 6, 24, -6, 24], { fill: '#b8c0c8', lw: 1.6 });
      break;
    case 'dump':
      pen.line(-16, -18, -2, 4, { stroke: '#9a6a3c', lw: 3 });
      pen.line(-20, -18, -12, -18, { lw: 3 });
      pen.poly([-6, 0, 20, 0, 22, 20, -6, 20], { fill: '#3a7fc4', lw: 1.8 });
      break;
    default:
      drawMachine(pen, id, 0, 14, 0.85, 0);
  }
  c.restore();
}
