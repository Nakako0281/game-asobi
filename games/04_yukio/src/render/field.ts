// 雪原（上から見下ろし）と、雪の下の物、雪夫、パートさん、店の正面の絵。すべてコードで描く
import { CHAINS, type Feel, KINDS, type ObjKind, RIVAL } from '../data/world';
import type { Obj, Poke } from '../logic';
import { drawHaniwa, drawWatcher, ODORI } from './friends';
import { INK, type Pen } from './pen';

export const FONT = '"Klee One", "Hiragino Maru Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
export const SNOW = '#f4f8fc';
export const SNOW_S = '#d7e3ef';
export const SNOW_D = '#b9cadc';

const hash = (n: number) => {
  const x = Math.sin(n * 91.7 + 13.1) * 43758.5453;
  return x - Math.floor(x);
};

export function text(
  c: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  size: number,
  col = INK,
  align: CanvasTextAlign = 'center',
  outline?: string,
) {
  c.font = `600 ${size}px ${FONT}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  if (outline) {
    c.lineWidth = Math.max(3, size / 5);
    c.strokeStyle = outline;
    c.lineJoin = 'round';
    c.strokeText(s, x, y);
  }
  c.fillStyle = col;
  c.fillText(s, x, y);
}

/** 長い文を幅 w で折り返す（日本語なので1文字ずつ。数字や英字のつながりは切らない） */
export function wrap(c: CanvasRenderingContext2D, s: string, w: number, size: number, font = `600 ${size}px ${FONT}`): string[] {
  c.font = font;
  const out: string[] = [];
  let line = '';
  for (const ch of s.match(/[0-9A-Za-z:,.+%]+|./gu) ?? []) {
    if (c.measureText(line + ch).width > w && line) {
      // 句読点や閉じかっこは行の頭に来ないようにする
      if ('、。）」'.includes(ch)) {
        line += ch;
        continue;
      }
      out.push(line);
      line = ch;
    } else line += ch;
  }
  if (line) out.push(line);
  return out;
}

/** 雪原の地面（マスごとに少し凸凹）。seed で毎朝ちがう凸凹 */
export function drawSnowGround(pen: Pen, x0: number, y0: number, cs: number, gw: number, gh: number, seed: number) {
  const c = pen.ctx;
  c.fillStyle = SNOW;
  c.fillRect(x0 - 6, y0 - 6, gw * cs + 12, gh * cs + 12);
  // 吹きだまりの影
  for (let i = 0; i < gw * gh; i++) {
    const x = x0 + (i % gw) * cs;
    const y = y0 + Math.floor(i / gw) * cs;
    const h = hash(seed + i * 7.3);
    c.fillStyle = `rgba(150,175,205,${0.06 + h * 0.08})`;
    c.beginPath();
    c.ellipse(x + cs * (0.3 + h * 0.4), y + cs * (0.35 + hash(seed + i) * 0.3), cs * (0.3 + h * 0.2), cs * 0.16, h * 0.6, 0, Math.PI * 2);
    c.fill();
  }
  // マスの目印（うすい点線）
  c.strokeStyle = 'rgba(120,150,185,0.22)';
  c.lineWidth = 1;
  c.setLineDash([3, 5]);
  for (let i = 1; i < gw; i++) {
    c.beginPath();
    c.moveTo(x0 + i * cs, y0);
    c.lineTo(x0 + i * cs, y0 + gh * cs);
    c.stroke();
  }
  for (let j = 1; j < gh; j++) {
    c.beginPath();
    c.moveTo(x0, y0 + j * cs);
    c.lineTo(x0 + gw * cs, y0 + j * cs);
    c.stroke();
  }
  c.setLineDash([]);
}

/** 掘りかけのマス（掘った量 k：0〜1）。穴が深く・広くなっていく */
export function drawDigging(pen: Pen, x: number, y: number, cs: number, k: number) {
  const r = cs * (0.18 + 0.27 * k);
  pen.ellipse(x + cs / 2, y + cs / 2 + 2, r * 1.15, r * 0.95, { fill: SNOW_S, stroke: SNOW_D, lw: 1.5, amp: 0.6 });
  pen.ellipse(x + cs / 2, y + cs / 2 + 3, r * 0.75, r * 0.55, { fill: SNOW_D, stroke: 'none', amp: 0.5 });
}

/** 掘りきった空のマス（穴の底は土） */
export function drawEmptyPit(pen: Pen, x: number, y: number, cs: number) {
  pen.rect(x + 4, y + 4, cs - 8, cs - 8, { fill: '#a7b8c9', stroke: SNOW_D, lw: 1.5, amp: 0.7 }, 6);
  pen.rect(x + 10, y + 10, cs - 20, cs - 20, { fill: '#8d7a66', stroke: 'none', amp: 0.6 }, 4);
}

/** 掘りあてた物のまわりの穴 */
export function drawPit(pen: Pen, x: number, y: number, w: number, h: number) {
  pen.rect(x + 2, y + 2, w - 4, h - 4, { fill: '#9fb2c6', stroke: SNOW_D, lw: 2, amp: 0.8 }, 8);
}

const HOUSE_COLS = ['#c0504d', '#4f6fa8', '#5c8a5a', '#8a5a3c', '#7a6aa8', '#3f8a8a'];

/** 雪の下の物（上から見た形）。x, y は左上、cs はマスの大きさ */
export function drawObj(pen: Pen, o: Obj, x: number, y: number, cs: number, o2: { chain: number; time: number; opened: boolean; idx: number }) {
  const c = pen.ctx;
  const w = o.w * cs;
  const h = o.h * cs;
  const cx = x + w / 2;
  const cy = y + h / 2;
  drawPit(pen, x, y, w, h);
  const m = 7;
  switch (o.kind) {
    case 'store':
    case 'rival': {
      const ch = o.kind === 'store' ? CHAINS[o2.chain] : RIVAL;
      pen.rect(x + m, y + m, w - m * 2, h - m * 2, { fill: '#d4d8de', lw: 2.4 }, 4);
      // 屋上の室外機
      pen.rect(x + m + 8, y + m + 8, 14, 10, { fill: '#eef0f2', lw: 1.5 }, 2);
      pen.rect(x + m + 26, y + m + 8, 14, 10, { fill: '#eef0f2', lw: 1.5 }, 2);
      // 看板の帯（チェーンの色）
      pen.rect(x + m, y + h - m - 18, w - m * 2, 18, { fill: ch.col, lw: 2 }, 3);
      const nm = ch.name.length > 8 ? ch.name.slice(-6) : ch.name;
      text(c, nm, cx, y + h - m - 9, Math.min(11, ((w - m * 2 - 6) / nm.length) * 0.95), '#fff');
      if (o.kind === 'store' && o2.opened) {
        c.fillStyle = `rgba(255,230,140,${0.25 + 0.1 * Math.sin(o2.time * 4)})`;
        c.fillRect(x + m, y + m, w - m * 2, h - m * 2 - 18);
        text(c, '営業中', cx, cy - 6, 14, '#a8471c');
      }
      break;
    }
    case 'house':
    case 'horita': {
      const col = o.kind === 'horita' ? '#8a5a3c' : HOUSE_COLS[Math.floor(hash(o.x * 13 + o.y * 7 + o2.idx) * HOUSE_COLS.length)];
      if (o.feel === 'flat') {
        // 無落雪屋根（平らで、まん中がくぼんでいる）
        pen.rect(x + m, y + m, w - m * 2, h - m * 2, { fill: col, lw: 2.2 }, 3);
        pen.rect(x + m + 6, y + m + 6, w - m * 2 - 12, h - m * 2 - 12, { fill: 'rgba(255,255,255,0.25)', lw: 1.2 }, 2);
      } else {
        pen.poly([x + m, y + m, x + w - m, y + m, x + w - m, cy, x + m, cy], { fill: col, lw: 2.2 });
        pen.poly([x + m, cy, x + w - m, cy, x + w - m, y + h - m, x + m, y + h - m], { fill: shade(col), lw: 2.2 });
        pen.line(x + m, cy, x + w - m, cy, { lw: 2.6 });
      }
      if (o.kind === 'horita') {
        pen.rect(cx - 13, y + h - 16, 26, 12, { fill: '#fdfaf2', lw: 1.4 }, 2);
        text(c, '堀田', cx, y + h - 10, 9);
      }
      break;
    }
    case 'post':
      pen.rect(x + m, y + m, w - m * 2, h - m * 2, { fill: '#e9e2d6', lw: 2.2 }, 3);
      pen.rect(x + m, y + h - m - 10, w - m * 2, 10, { fill: '#d9443a', lw: 1.6 }, 2);
      text(c, '〒', cx, cy - 4, 18, '#d9443a');
      break;
    case 'tofu': {
      pen.rect(x + m, y + m, w - m * 2, h - m * 2, { fill: '#cfd6dc', lw: 2.2 }, 3);
      // のこぎり屋根
      const n = 5;
      for (let i = 0; i < n; i++) {
        const a = x + m + ((w - m * 2) * i) / n;
        const b = x + m + ((w - m * 2) * (i + 1)) / n;
        pen.poly([a, y + h - m, b, y + m, b, y + h - m], { fill: i % 2 ? '#b9c3cc' : '#dfe5ea', lw: 1.4 });
      }
      text(c, 'とうふ', cx, cy, 12, INK, 'center', '#fff');
      break;
    }
    case 'truck':
      pen.rect(cx - 11, y + 8, 22, 14, { fill: '#f4f4f0', lw: 2 }, 4);
      pen.rect(cx - 11, y + 24, 22, h - 32, { fill: '#e2e2dc', lw: 2 }, 2);
      pen.rect(cx - 8, y + 10, 16, 6, { fill: '#8fb3d1', lw: 1.2 }, 2);
      break;
    case 'vending':
      pen.rect(cx - 12, cy - 15, 24, 30, { fill: '#d9443a', lw: 2 }, 3);
      pen.rect(cx - 8, cy - 11, 16, 10, { fill: '#fff', lw: 1.2 }, 1);
      break;
    case 'plow':
      pen.rect(cx - 12, y + 12, 24, h - 20, { fill: '#f2b544', lw: 2 }, 4);
      pen.rect(cx - 17, y + 6, 34, 7, { fill: '#8a8f96', lw: 1.8 }, 2);
      pen.rect(cx - 8, y + 18, 16, 9, { fill: '#8fb3d1', lw: 1.2 }, 2);
      break;
    case 'deer':
      pen.ellipse(cx + 3, cy + 3, 14, 9, { fill: '#a8754a', lw: 2 });
      pen.circle(cx - 12, cy - 4, 6, { fill: '#a8754a', lw: 1.8 });
      pen.line(cx - 14, cy - 9, cx - 19, cy - 17, { lw: 2 });
      pen.line(cx - 10, cy - 9, cx - 7, cy - 17, { lw: 2 });
      text(c, 'z', cx + 12, cy - 12, 10, '#6a7a8a');
      break;
    case 'fox':
      pen.ellipse(cx, cy + 4, 11, 8, { fill: '#e08a3c', lw: 2 });
      pen.ellipse(cx + 12, cy + 8, 9, 4, { fill: '#e08a3c', lw: 1.6 }, 0.5);
      pen.poly([cx - 9, cy - 4, cx - 6, cy - 14, cx - 2, cy - 5], { fill: '#e08a3c', lw: 1.6 });
      pen.poly([cx + 2, cy - 5, cx + 6, cy - 14, cx + 9, cy - 4], { fill: '#e08a3c', lw: 1.6 });
      pen.dot(cx - 4, cy, 1.6);
      pen.dot(cx + 4, cy, 1.6);
      break;
    case 'bear':
      pen.circle(cx, cy + 2, 15, { fill: '#5a3e2b', lw: 2.2 });
      pen.circle(cx - 10, cy - 10, 4, { fill: '#5a3e2b', lw: 1.6 });
      pen.circle(cx + 10, cy - 10, 4, { fill: '#5a3e2b', lw: 1.6 });
      text(c, 'zzz', cx + 14, cy - 16, 10, '#6a7a8a');
      break;
    case 'haniwa':
      drawHaniwa(pen, cx, y + h - 6, { fl: ODORI, scale: 0.36 });
      break;
  }
}

function shade(col: string): string {
  const n = parseInt(col.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.round(v * 0.78));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** 刺した手触りのアイコン（小さな穴＋しるし） */
export function drawFeel(pen: Pen, f: Feel, cx: number, cy: number) {
  const c = pen.ctx;
  c.fillStyle = 'rgba(80,100,125,0.35)';
  c.beginPath();
  c.ellipse(cx, cy + 9, 5, 2.5, 0, 0, Math.PI * 2);
  c.fill();
  const st = { lw: 1.8, amp: 0.4 };
  switch (f) {
    case 'none':
      pen.line(cx - 6, cy - 6, cx + 6, cy + 2, { ...st, stroke: '#8aa0b8' });
      pen.line(cx + 6, cy - 6, cx - 6, cy + 2, { ...st, stroke: '#8aa0b8' });
      break;
    case 'flat':
      pen.rect(cx - 11, cy - 7, 22, 9, { ...st, fill: '#d4d8de' }, 2);
      break;
    case 'gable':
      pen.poly([cx - 12, cy + 2, cx, cy - 10, cx + 12, cy + 2], { ...st, fill: '#c0504d' });
      break;
    case 'saw':
      pen.poly([cx - 12, cy + 2, cx - 12, cy - 4, cx - 4, cy + 2, cx - 4, cy - 8, cx + 4, cy + 2, cx + 4, cy - 8, cx + 12, cy + 2], { ...st, fill: '#b9c3cc' });
      break;
    case 'metal':
      pen.rect(cx - 8, cy - 9, 16, 11, { ...st, fill: '#9aa4ae' }, 2);
      pen.dot(cx - 4, cy - 4, 1.3, '#eef');
      pen.dot(cx + 4, cy - 4, 1.3, '#eef');
      break;
    case 'soft':
      pen.ellipse(cx, cy - 3, 10, 7, { ...st, fill: '#b08a64' });
      pen.line(cx - 4, cy - 8, cx - 2, cy - 4, { lw: 1.2 });
      pen.line(cx + 3, cy - 8, cx + 4, cy - 4, { lw: 1.2 });
      break;
    case 'clay':
      pen.ellipse(cx, cy - 3, 7, 9, { ...st, fill: '#c67b4e' });
      pen.dot(cx - 2.5, cy - 6, 1.4, '#3a2016');
      pen.dot(cx + 2.5, cy - 6, 1.4, '#3a2016');
      break;
  }
}

/** 雪の上に出ている物：のぼり旗の先（自分の店・よその店）と、看板のポール */
export function drawPoke(pen: Pen, p: Poke, cx: number, cy: number, chain: number, time: number) {
  const col = p === 'rflag' ? RIVAL.col : CHAINS[chain].col;
  const c = pen.ctx;
  c.fillStyle = 'rgba(120,150,185,0.35)';
  c.beginPath();
  c.ellipse(cx, cy + 12, 8, 3, 0, 0, Math.PI * 2);
  c.fill();
  if (p === 'pole') {
    pen.line(cx, cy + 12, cx, cy - 4, { stroke: '#7a828c', lw: 3 });
    pen.rect(cx - 12, cy - 18, 24, 15, { fill: col, lw: 2 }, 3);
    pen.dot(cx - 5, cy - 11, 2, '#fff');
    pen.dot(cx + 5, cy - 11, 2, '#fff');
    return;
  }
  const wv = Math.sin(time * 5 + cx) * 2;
  pen.line(cx - 6, cy + 12, cx - 6, cy - 16, { stroke: '#7a828c', lw: 2 });
  pen.poly([cx - 6, cy - 16, cx + 9, cy - 14 + wv, cx + 9, cy - 1 + wv, cx - 6, cy - 3], { fill: col, lw: 1.8 });
}

/** 雪夫（前から見た小さな姿）。(x, y) は足もと。pose：probe = ゾンデ棒を刺す、dig = スコップで掘る */
/** 服の色（社員は種類ごとに変える。M2） */
export interface Look {
  hat: string;
  coat: string;
  scarf: string;
  /** 顔の特徴：めがね（謎の新人はサングラス）・ひげ（地元のおじいちゃん）・ヘルメット（元除雪車の運転手） */
  face?: 'shades' | 'beard' | 'helmet' | 'glasses';
  /** 帽子の形（M2.3）：ぼんぼり付きニット・ぼんぼりなし・耳あて付き・耳あて（帽子なし）・ハンチング・ほっかむり */
  hatStyle?: HatStyle;
}
export type HatStyle = 'pom' | 'plain' | 'earflap' | 'band' | 'cap' | 'hood';
export const YUKIO_LOOK: Look = { hat: '#d9534a', coat: '#33507a', scarf: '#f2b544' };

/** 雪夫（と社員）。tool：掘るときの道具（ママさんダンプは 大きな板） */
export function drawYukio(
  pen: Pen,
  x: number,
  y: number,
  k: number,
  o: { walk: number; pose: 'stand' | 'probe' | 'dig'; ph: number; look?: Look; tool?: 'scoop' | 'dump'; pole?: string },
) {
  const L = o.look ?? YUKIO_LOOK;
  const c = pen.ctx;
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.fillStyle = 'rgba(70,90,120,0.25)';
  c.beginPath();
  c.ellipse(0, 1, 14, 4, 0, 0, Math.PI * 2);
  c.fill();
  const bob = Math.abs(Math.sin(o.walk * Math.PI)) * 2;
  c.translate(0, -bob);
  // 道具（後ろ側）
  if (o.pose === 'probe') {
    const d = Math.max(0, Math.sin(o.ph * Math.PI)) * 10;
    pen.line(13, -40, 13, 4 + d, { stroke: o.pole ?? '#6b7480', lw: 2.6 });
  }
  // 長ぐつ
  pen.rect(-10, -9, 8, 9, { fill: '#2f3a48', lw: 1.6 }, 2);
  pen.rect(2, -9, 8, 9, { fill: '#2f3a48', lw: 1.6 }, 2);
  // ダウンジャケット
  pen.rect(-13, -32, 26, 25, { fill: L.coat, lw: 2 }, 9);
  pen.line(0, -30, 0, -9, { stroke: 'rgba(0,0,0,0.3)', lw: 1.4 });
  // 制服のエプロン（チェーンの色は描き手が上から塗る）
  // 顔
  pen.circle(0, -41, 10, { fill: '#f4c9a0', lw: 2 });
  pen.dot(-3.5, -41, 1.4);
  pen.dot(3.5, -41, 1.4);
  pen.line(-3, -36.5, 3, -36.5, { lw: 1.3 });
  // ほっぺ（寒い）
  c.fillStyle = 'rgba(230,110,100,0.45)';
  c.beginPath();
  c.arc(-6.5, -38, 2.2, 0, Math.PI * 2);
  c.arc(6.5, -38, 2.2, 0, Math.PI * 2);
  c.fill();
  if (L.face === 'shades') {
    pen.rect(-8, -44, 7, 4, { fill: '#1a1a1a', lw: 1 }, 1.5);
    pen.rect(1, -44, 7, 4, { fill: '#1a1a1a', lw: 1 }, 1.5);
  } else if (L.face === 'glasses') {
    pen.circle(-3.6, -41.5, 3, { stroke: '#3b2a20', lw: 1.1 });
    pen.circle(3.6, -41.5, 3, { stroke: '#3b2a20', lw: 1.1 });
  } else if (L.face === 'beard') {
    pen.ellipse(0, -34.5, 6.5, 3.6, { fill: '#eeeeee', lw: 1.2 });
  }
  if (L.face === 'helmet') {
    // 安全ヘルメット
    pen.ellipse(0, -46, 11.5, 9, { fill: L.hat, lw: 1.8 }, 0, Math.PI, Math.PI * 2);
    pen.rect(-13, -47, 26, 3, { fill: L.hat, lw: 1.4 }, 1.5);
  } else if (L.hatStyle === 'band') {
    // 耳あて（帽子なし。髪が見える）
    pen.ellipse(0, -47, 10.2, 6, { fill: '#4a3a30', lw: 1.6 }, 0, Math.PI, Math.PI * 2);
    c.strokeStyle = '#2a2a2a';
    c.lineWidth = 2.4;
    c.beginPath();
    c.arc(0, -42, 11, Math.PI * 1.05, Math.PI * 1.95);
    c.stroke();
    pen.circle(-10.5, -40, 3.8, { fill: L.hat, lw: 1.4 });
    pen.circle(10.5, -40, 3.8, { fill: L.hat, lw: 1.4 });
  } else if (L.hatStyle === 'cap') {
    // ハンチング（つば付き）
    pen.ellipse(0, -47, 11, 6.5, { fill: L.hat, lw: 1.8 }, 0, Math.PI, Math.PI * 2);
    pen.ellipse(3, -47, 12, 2.6, { fill: L.hat, lw: 1.4 });
  } else if (L.hatStyle === 'hood') {
    // ほっかむり（手ぬぐいを かぶって あごの下で結ぶ）
    pen.ellipse(0, -46, 11.5, 8.5, { fill: L.hat, lw: 1.8 }, 0, Math.PI, Math.PI * 2);
    pen.rect(-11.5, -47, 3.5, 13, { fill: L.hat, lw: 1.3 }, 1.5);
    pen.rect(8, -47, 3.5, 13, { fill: L.hat, lw: 1.3 }, 1.5);
    pen.circle(0, -31.5, 2.4, { fill: L.hat, lw: 1.2 });
    for (let i = 0; i < 3; i++) pen.dot(-5 + i * 5, -50 + (i % 2) * 2, 1.1, 'rgba(255,255,255,0.8)');
  } else {
    // ニット帽（earflap は 耳あて付き、plain は ぼんぼりなし）
    if (L.hatStyle === 'earflap') {
      pen.rect(-12, -46, 5, 11, { fill: L.hat, lw: 1.4 }, 2.5);
      pen.rect(7, -46, 5, 11, { fill: L.hat, lw: 1.4 }, 2.5);
    }
    pen.ellipse(0, -47, 10.5, 7, { fill: L.hat, lw: 1.8 }, 0, Math.PI, Math.PI * 2);
    pen.rect(-10.5, -48, 21, 4, { fill: L.hatStyle === 'earflap' ? L.hat : '#f2ede4', lw: 1.4 }, 2);
    if (L.hatStyle !== 'plain') pen.circle(0, -56, 3.2, { fill: '#f2ede4', lw: 1.3 });
  }
  // マフラー
  pen.rect(-9, -33, 18, 4, { fill: L.scarf, lw: 1.3 }, 2);
  // 手と道具（前側）
  if (o.pose === 'dig') {
    const a = Math.sin(o.ph * Math.PI * 2);
    const hx = 12;
    const hy = -22 + a * 4;
    if (o.tool === 'dump') {
      // ママさんダンプ（大きな板で 雪を押す）
      pen.line(hx, hy, hx + 8 + a * 3, hy + 18, { stroke: '#9a6a3c', lw: 2.4 });
      pen.poly([hx + 2 + a * 3, hy + 16, hx + 22 + a * 3, hy + 16, hx + 24 + a * 3, hy + 30, hx + 4 + a * 3, hy + 30], { fill: '#3a7fc4', lw: 1.6 });
    } else {
      pen.line(hx, hy, hx + 6 + a * 3, hy + 22, { stroke: '#9a6a3c', lw: 2.6 });
      pen.poly([hx + 2 + a * 3, hy + 21, hx + 12 + a * 3, hy + 21, hx + 11 + a * 3, hy + 30, hx + 3 + a * 3, hy + 30], { fill: '#b8c0c8', lw: 1.6 });
    }
    pen.circle(hx, hy, 3.4, { fill: L.coat, lw: 1.4 });
  } else if (o.pose === 'probe') {
    pen.circle(13, -30, 3.4, { fill: L.coat, lw: 1.4 });
  }
  c.restore();
}

/** パートさん（前から。エプロンはチェーンの色） */
export function drawPart(pen: Pen, x: number, y: number, k: number, chain: number, talk: number) {
  const c = pen.ctx;
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  pen.rect(-9, -10, 7, 10, { fill: '#5a4a3a', lw: 1.5 }, 2);
  pen.rect(2, -10, 7, 10, { fill: '#5a4a3a', lw: 1.5 }, 2);
  pen.rect(-14, -36, 28, 28, { fill: '#c98a5a', lw: 2 }, 9);
  pen.rect(-10, -32, 20, 24, { fill: CHAINS[chain].col, lw: 1.6 }, 4);
  pen.circle(0, -45, 10, { fill: '#f4c9a0', lw: 2 });
  // パーマ
  for (let i = -2; i <= 2; i++) pen.circle(i * 4.5, -54 + Math.abs(i) * 1.5, 4, { fill: '#5a4a44', lw: 1.2 });
  pen.dot(-3.5, -45, 1.4);
  pen.dot(3.5, -45, 1.4);
  pen.ellipse(0, -39.5, 2.6, 1 + talk * 1.5, { fill: '#b5594a', lw: 1 });
  c.restore();
}

/** 店の正面（夜とタイトル）。snow：屋根と足もとの雪の量（0〜1）。lit：明かりがついている */
export function drawStoreFront(pen: Pen, x: number, y: number, w: number, chain: number, snow: number, lit: boolean) {
  const c = pen.ctx;
  const ch = CHAINS[chain];
  const h = w * 0.5;
  pen.rect(x, y - h, w, h, { fill: '#e9e6df', lw: 2.5 }, 3);
  pen.rect(x - 4, y - h - 18, w + 8, 22, { fill: ch.col, lw: 2.5 }, 3);
  text(c, ch.name, x + w / 2, y - h - 7, Math.min(16, (w / ch.name.length) * 0.9), '#fff');
  // ガラス
  const gx = x + 10;
  const gw = w - 20;
  pen.rect(gx, y - h + 10, gw, h - 12, { fill: lit ? '#ffe9a8' : '#6a7c94', lw: 2 }, 2);
  if (lit) {
    c.fillStyle = 'rgba(255,233,168,0.18)';
    c.beginPath();
    c.ellipse(x + w / 2, y + 10, w * 0.7, 26, 0, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 1; i < 4; i++) pen.line(gx + (gw * i) / 4, y - h + 10, gx + (gw * i) / 4, y - 2, { lw: 1.4 });
  // 屋根と足もとの雪
  if (snow > 0) {
    pen.ellipse(x + w / 2, y - h - 18, w / 2 + 10, 8 + snow * 16, { fill: SNOW, lw: 2 }, 0, Math.PI, Math.PI * 2);
    pen.ellipse(x + w / 2, y + 2, w / 2 + 30, 6 + snow * 30, { fill: SNOW, lw: 2 }, 0, Math.PI, Math.PI * 2);
  }
}

/** 掘りあてたときの ふきだしの顔。前の作品の人たちは その絵で出す */
export function drawPortrait(pen: Pen, kind: ObjKind, x: number, y: number, chain: number) {
  const c = pen.ctx;
  c.save();
  c.beginPath();
  c.arc(x, y, 30, 0, Math.PI * 2);
  c.fillStyle = '#e8f0f8';
  c.fill();
  c.clip();
  switch (kind) {
    case 'horita':
      drawWatcher(pen, 'horita', x - 2, y + 92, 1, 0);
      break;
    case 'haniwa':
      drawHaniwa(pen, x, y + 78, { fl: ODORI, scale: 0.85 });
      break;
    case 'truck':
    case 'vending':
      drawObj(pen, { kind, x: 0, y: 0, w: 1, h: 1, found: true, ang: 0, line: '', name: '', feel: KINDS[kind].feel, half: 0 }, x - 26, y - 26, 52, { chain, time: 0, opened: false, idx: 0 });
      break;
    case 'deer':
    case 'fox':
    case 'bear':
      drawObj(pen, { kind, x: 0, y: 0, w: 1, h: 1, found: true, ang: 0, line: '', name: '', feel: 'soft', half: 0 }, x - 30, y - 28, 60, { chain, time: 0, opened: false, idx: 0 });
      break;
    default: {
      // 町の人（帽子で見分ける）
      const hat = kind === 'post' ? '#3a5a8a' : kind === 'tofu' ? '#f4f4f0' : kind === 'plow' ? '#f2b544' : kind === 'rival' ? RIVAL.col : '#7a6aa8';
      pen.rect(x - 20, y + 12, 40, 30, { fill: kind === 'rival' ? RIVAL.col : '#8a8f96', lw: 2 }, 10);
      pen.circle(x, y + 2, 15, { fill: '#f4c9a0', lw: 2 });
      pen.dot(x - 5, y + 1, 1.8);
      pen.dot(x + 5, y + 1, 1.8);
      pen.line(x - 4, y + 9, x + 4, y + 9, { lw: 1.5 });
      pen.ellipse(x, y - 9, 16, 9, { fill: hat, lw: 2 }, 0, Math.PI, Math.PI * 2);
      if (kind === 'post') text(c, '〒', x, y - 12, 10, '#fff');
    }
  }
  c.restore();
  pen.circle(x, y, 30, { stroke: INK, lw: 2.4 });
  if (kind === 'horita') {
    // ポチもいっしょに
    c.save();
    c.translate(x + 30, y + 28);
    c.scale(0.45, 0.45);
    drawWatcher(pen, 'pochi', 0, 0, -1, 0);
    c.restore();
  }
}
