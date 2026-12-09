// 場所の背景（すべてコードで描く）。横に流れる世界を、距離（m）で描く
// 場所の切れ目では、背景がそこで切りかわり、立て札が立っている
import { type PlaceId, placeAt, placeIdx } from '../data/world';
import { drawHaniwa, flailAt } from './chars';
import { INK, type Pen } from './pen';

export interface View {
  /** はにわのいる距離（m） */
  dist: number;
  /** 画面の幅・高さ */
  W: number;
  H: number;
  /** 地面の高さ */
  gy: number;
  /** はにわの画面上の x */
  hx: number;
  /** 1m あたりの px */
  px: number;
  /** 最高記録（旗を立てる） */
  best: number;
  /** まだ来たことのない場所の立て札は「？？？」にしない（来たら見える）。ここまでの場所番号は名前を出す */
  time: number;
}

const hash = (n: number) => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const INDOOR: PlaceId[] = ['tenji', 'roka'];

export function drawWorld(pen: Pen, v: View) {
  const c = pen.ctx;
  const left = v.dist - v.hx / v.px;
  const right = v.dist + (v.W - v.hx) / v.px;
  const sx = (wx: number) => v.hx + (wx - v.dist) * v.px;
  const i0 = placeIdx(Math.max(0, left));
  const i1 = placeIdx(Math.max(0, right));
  for (let i = i0; i <= i1; i++) {
    const p = placeAt(i);
    const next = placeAt(i + 1).at;
    const a = i === 0 ? -1e9 : p.at;
    const x0 = Math.max(0, sx(a));
    const x1 = Math.min(v.W, sx(next));
    if (x1 <= x0) continue;
    c.save();
    c.beginPath();
    c.rect(x0, 0, x1 - x0, v.H);
    c.clip();
    drawPlace(pen, p.id, i, v, sx, Math.max(left, a), Math.min(right, next));
    c.restore();
  }
  // 場所の切れ目の立て札
  for (let i = Math.max(1, i0); i <= i1 + 1; i++) {
    const p = placeAt(i);
    const x = sx(p.at);
    if (x < -60 || x > v.W + 60) continue;
    signPost(pen, x, v.gy, p.name);
  }
  // 最高記録の旗（きのうの自分と比べる目印）
  if (v.best > 1) {
    const x = sx(v.best);
    if (x > -20 && x < v.W + 20) {
      pen.line(x, v.gy, x, v.gy - 70, { stroke: INK, lw: 2.5 });
      const wave = Math.sin(v.time * 4) * 3;
      pen.poly([x, v.gy - 70, x + 34, v.gy - 63 + wave, x, v.gy - 54], { fill: '#e8584a', lw: 2 });
      label(c, 'さいこう', x + 2, v.gy - 80, 11);
    }
  }
}

function label(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, col = '#fbf6e9') {
  c.font = `600 ${size}px "Klee One", "Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 3;
  c.strokeStyle = INK;
  c.strokeText(s, x, y);
  c.fillStyle = col;
  c.fillText(s, x, y);
}

function signPost(pen: Pen, x: number, gy: number, name: string) {
  const c = pen.ctx;
  pen.line(x, gy, x, gy - 58, { stroke: INK, lw: 5 });
  pen.line(x, gy, x, gy - 58, { stroke: '#8a6a3a', lw: 2.5 });
  c.font = `600 13px "Klee One", "Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif`;
  const w = Math.max(56, c.measureText(name).width + 18);
  pen.rect(x - w / 2, gy - 86, w, 28, { fill: '#f1e4c4', lw: 2.2 }, 4);
  c.fillStyle = INK;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(name, x, gy - 71);
}

// ---------------------------------------------------------------- 空・遠く

function sky(pen: Pen, v: View, top = '#141a33', bottom = '#2a3358') {
  const c = pen.ctx;
  const g = c.createLinearGradient(0, 0, 0, v.gy);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  c.fillStyle = g;
  c.fillRect(0, 0, v.W, v.gy);
  // 星（画面に止まっている）
  c.fillStyle = 'rgba(255,250,230,0.7)';
  for (let i = 0; i < 40; i++) {
    const x = hash(i) * v.W;
    const y = hash(i + 99) * v.gy * 0.55;
    const tw = 0.6 + 0.4 * Math.sin(v.time * 2 + i);
    c.globalAlpha = tw * 0.7;
    c.fillRect(x, y, 1.6, 1.6);
  }
  c.globalAlpha = 1;
}

function moon(pen: Pen, v: View, big = false) {
  const c = pen.ctx;
  const x = v.W - 78;
  const y = 120;
  const r = big ? 38 : 24;
  const g = c.createRadialGradient(x, y, r * 0.5, x, y, r * 3);
  g.addColorStop(0, 'rgba(255,246,200,0.35)');
  g.addColorStop(1, 'rgba(255,246,200,0)');
  c.fillStyle = g;
  c.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
  pen.circle(x, y, r, { fill: '#fbf1c8', lw: 2 });
}

/** 遠くの影（ゆっくり流れる）。kind ごとに形がちがう */
function far(pen: Pen, v: View, kind: 'city' | 'trees' | 'hills', col: string) {
  const c = pen.ctx;
  const off = v.dist * v.px * 0.25;
  const base = v.gy - 30;
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(0, v.gy);
  const step = kind === 'city' ? 34 : 22;
  const k0 = Math.floor(off / step) - 1;
  for (let k = k0; k < k0 + v.W / step + 3; k++) {
    const x = k * step - off;
    const r = hash(k * 3.1 + (kind === 'city' ? 1 : kind === 'trees' ? 2 : 3));
    if (kind === 'city') {
      const h = 50 + r * 120;
      c.lineTo(x, base - h);
      c.lineTo(x + step - 4, base - h);
    } else if (kind === 'trees') c.lineTo(x + step / 2, base - 30 - r * 50);
    else c.lineTo(x + step / 2, base - 20 - (Math.sin(k * 0.35) * 0.5 + 0.5) * 80 - r * 10);
  }
  c.lineTo(v.W, v.gy);
  c.closePath();
  c.fill();
  if (kind === 'city') {
    // 窓のあかり
    c.fillStyle = 'rgba(255,220,140,0.5)';
    for (let k = k0; k < k0 + v.W / step + 3; k++) {
      const x = k * step - off;
      const h = 50 + hash(k * 3.1 + 1) * 120;
      for (let j = 0; j < 5; j++) if (hash(k * 7 + j) > 0.6) c.fillRect(x + 6 + (j % 2) * 12, base - h + 14 + j * 18, 6, 7);
    }
  }
}

function ground(pen: Pen, v: View, col: string, line?: string) {
  const c = pen.ctx;
  c.fillStyle = col;
  c.fillRect(0, v.gy, v.W, v.H - v.gy);
  if (line) pen.line(-10, v.gy, v.W + 10, v.gy, { stroke: line, lw: 2.5 });
}

// ---------------------------------------------------------------- 場所ごと

function drawPlace(pen: Pen, id: PlaceId, idx: number, v: View, sx: (wx: number) => number, wl: number, wr: number) {
  const c = pen.ctx;
  const each = (spacing: number, salt: number, fn: (x: number, r: number, k: number) => void) => {
    for (let k = Math.floor((wl - 12) / spacing); k <= Math.ceil((wr + 12) / spacing); k++) {
      const r = hash(k * 1.7 + salt);
      fn(sx(k * spacing + r * spacing * 0.4), r, k);
    }
  };
  const gy = v.gy;
  if (INDOOR.includes(id)) {
    const wall = id === 'tenji' ? '#3b3352' : '#2c3646';
    c.fillStyle = wall;
    c.fillRect(0, 0, v.W, gy);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(0, gy - 40, v.W, 40);
    ground(pen, v, id === 'tenji' ? '#6b4f3a' : '#4a5560', INK);
    if (id === 'tenji') {
      // 床板
      each(2.5, 3, (x) => pen.line(x, gy + 4, x - 30, v.H, { stroke: 'rgba(40,25,15,0.35)', lw: 1.5 }));
      // 展示ケース・掛け軸
      each(9, 11, (x, r) => {
        if (r < 0.65) showcase(pen, x, gy, r);
        else {
          pen.rect(x - 18, gy - 230, 36, 110, { fill: '#e9e0c8', lw: 2 }, 2);
          pen.line(x - 22, gy - 230, x + 22, gy - 230, { stroke: '#5a3a22', lw: 4 });
          pen.circle(x, gy - 180, 9, { stroke: '#7a5a3a', lw: 1.5 });
        }
      });
    } else {
      each(7, 21, (x, r) => {
        if (r < 0.45) {
          pen.rect(x - 24, gy - 118, 48, 118, { fill: '#3e4a5c', lw: 2.2 }, 3);
          pen.dot(x + 15, gy - 58, 2.5, '#c8c8c8');
        } else if (r < 0.7) {
          // 非常口（みどりに光る）
          c.fillStyle = 'rgba(80,220,120,0.18)';
          c.fillRect(x - 40, gy - 230, 80, 50);
          pen.rect(x - 26, gy - 220, 52, 22, { fill: '#3fb86a', lw: 2 }, 2);
          pen.rect(x - 22, gy - 216, 12, 14, { fill: '#e9f5ea', stroke: 'none' });
        } else {
          pen.rect(x - 7, gy - 46, 14, 40, { fill: '#c8423a', lw: 2 }, 5);
          pen.line(x, gy - 46, x + 6, gy - 54, { stroke: INK, lw: 2 });
        }
      });
    }
    return;
  }
  // 外
  if (id === 'chusha') {
    sky(pen, v);
    moon(pen, v);
    far(pen, v, 'city', '#1e2440');
    ground(pen, v, '#34373f', INK);
    each(3, 31, (x) => pen.line(x, gy + 10, x - 24, gy + 60, { stroke: 'rgba(240,240,230,0.55)', lw: 3 }));
    each(10, 33, (x, r) => (r < 0.6 ? car(pen, x, gy, r) : lamp(pen, x, gy)));
  } else if (id === 'shoten') {
    sky(pen, v);
    moon(pen, v);
    far(pen, v, 'city', '#1e2440');
    ground(pen, v, '#4a4a52', INK);
    each(6, 41, (x, r, k) => shop(pen, x, gy, r, k));
  } else if (id === 'koen') {
    sky(pen, v, '#131b30', '#263650');
    moon(pen, v);
    far(pen, v, 'trees', '#18263a');
    ground(pen, v, '#2c4532', INK);
    c.fillStyle = '#5a4c3c';
    c.fillRect(0, gy, v.W, 26);
    each(8, 51, (x, r) => {
      if (r < 0.4) tree(pen, x, gy, r);
      else if (r < 0.6) bench(pen, x, gy);
      else if (r < 0.8) lamp(pen, x, gy);
      else swing(pen, x, gy);
    });
  } else if (id === 'tanbo') {
    sky(pen, v, '#121a30', '#2a3a58');
    moon(pen, v, true);
    far(pen, v, 'hills', '#1a2a3a');
    ground(pen, v, '#28384a', INK);
    c.fillStyle = '#6a5840';
    c.fillRect(0, gy, v.W, 22);
    // 稲の列
    each(1.2, 61, (x) => {
      for (let j = 0; j < 3; j++) pen.line(x - j * 14, gy + 34 + j * 26, x - j * 14 + 3, gy + 18 + j * 26, { stroke: '#4f7a3a', lw: 2.5, amp: 0.6 });
    });
    each(11, 63, (x, r) => (r < 0.55 ? pole(pen, x, gy) : scarecrow(pen, x, gy)));
  } else {
    // ふるさとの古墳・となりの古墳
    sky(pen, v, '#141a32', '#2e3a5a');
    moon(pen, v, true);
    far(pen, v, 'hills', '#1c2c3c');
    ground(pen, v, '#2f4a33', INK);
    c.fillStyle = '#5c5038';
    c.fillRect(0, gy, v.W, 22);
    const p = placeAt(idx);
    kofun(pen, sx(p.at + 14), gy, v.time);
    each(9, 71 + idx, (x, r) => {
      if (Math.abs(x - sx(p.at + 14)) < 170) return;
      if (r < 0.6) tree(pen, x, gy, r);
      else lamp(pen, x, gy);
    });
  }
}

function showcase(pen: Pen, x: number, gy: number, r: number) {
  const c = pen.ctx;
  // スポットライト
  const g = c.createLinearGradient(x, gy - 260, x, gy - 60);
  g.addColorStop(0, 'rgba(255,240,200,0.18)');
  g.addColorStop(1, 'rgba(255,240,200,0)');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(x - 8, gy - 260);
  c.lineTo(x + 8, gy - 260);
  c.lineTo(x + 50, gy - 60);
  c.lineTo(x - 50, gy - 60);
  c.fill();
  pen.rect(x - 28, gy - 64, 56, 64, { fill: '#2a2236', lw: 2.2 }, 2);
  // 中の展示品：土器・銅鏡・はにわの台座（からっぽ）
  if (r < 0.25) pen.poly([x - 12, gy - 112, x + 12, gy - 112, x + 16, gy - 90, x + 8, gy - 68, x - 8, gy - 68, x - 16, gy - 90], { fill: '#a86a40', lw: 2 });
  else if (r < 0.45) pen.circle(x, gy - 92, 16, { fill: '#6a8a7a', lw: 2 });
  else {
    // からっぽの台座（ここにいたはにわは、いま歩いている）
    pen.rect(x - 14, gy - 72, 28, 6, { fill: '#8a7a6a', lw: 1.5 }, 2);
    label(c, '？', x, gy - 94, 14, '#e8e0c8');
  }
  c.fillStyle = 'rgba(200,230,255,0.12)';
  c.fillRect(x - 28, gy - 128, 56, 64);
  pen.rect(x - 28, gy - 128, 56, 64, { stroke: 'rgba(220,235,255,0.6)', lw: 1.5 });
}

function car(pen: Pen, x: number, gy: number, r: number) {
  const col = ['#8a4a4a', '#4a6a8a', '#d8d4c8', '#3a3a44'][Math.floor(r * 4) % 4];
  pen.rect(x - 52, gy - 40, 104, 30, { fill: col, lw: 2.2 }, 10);
  pen.rect(x - 32, gy - 62, 62, 26, { fill: col, lw: 2.2 }, 10);
  pen.rect(x - 26, gy - 57, 24, 17, { fill: '#38465c', lw: 1.5 }, 4);
  pen.rect(x + 2, gy - 57, 22, 17, { fill: '#38465c', lw: 1.5 }, 4);
  pen.circle(x - 30, gy - 10, 10, { fill: '#1c1c22', lw: 2 });
  pen.circle(x + 30, gy - 10, 10, { fill: '#1c1c22', lw: 2 });
}

function lamp(pen: Pen, x: number, gy: number) {
  const c = pen.ctx;
  const g = c.createRadialGradient(x, gy - 150, 4, x, gy - 80, 120);
  g.addColorStop(0, 'rgba(255,236,170,0.32)');
  g.addColorStop(1, 'rgba(255,236,170,0)');
  c.fillStyle = g;
  c.fillRect(x - 120, gy - 200, 240, 210);
  pen.line(x, gy, x, gy - 150, { stroke: '#2a2e3a', lw: 5 });
  pen.line(x, gy - 150, x + 16, gy - 152, { stroke: '#2a2e3a', lw: 4 });
  pen.circle(x + 18, gy - 148, 6, { fill: '#fff3c0', lw: 1.5 });
}

const SHOP_SIGNS = ['とうふ', 'やおや', 'くすり', 'パン', 'たばこ', 'しゃしん', 'でんき', 'こめ'];

function shop(pen: Pen, x: number, gy: number, r: number, k: number) {
  const c = pen.ctx;
  const w = 56;
  if (r < 0.2) {
    // 自動販売機（光る）
    c.fillStyle = 'rgba(200,235,255,0.2)';
    c.fillRect(x - 40, gy - 120, 80, 120);
    pen.rect(x - 18, gy - 92, 36, 92, { fill: '#e8eef6', lw: 2.2 }, 3);
    pen.rect(x - 13, gy - 84, 26, 30, { fill: '#9fd0ef', lw: 1.5 }, 2);
    for (let j = 0; j < 3; j++) pen.dot(x - 8 + j * 8, gy - 46, 2.2, '#e8584a');
    return;
  }
  pen.rect(x - w / 2, gy - 140, w, 140, { fill: '#3a3446', lw: 2 }, 2);
  const sign = SHOP_SIGNS[Math.abs(k) % SHOP_SIGNS.length];
  pen.rect(x - w / 2 + 4, gy - 136, w - 8, 22, { fill: '#e6d6b0', lw: 1.8 }, 2);
  c.fillStyle = INK;
  c.font = `600 12px "Klee One", "Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(sign, x, gy - 125);
  if (r < 0.75) {
    // シャッター
    pen.rect(x - w / 2 + 4, gy - 104, w - 8, 104, { fill: '#8c8f98', lw: 1.8 });
    for (let j = 1; j < 8; j++) pen.line(x - w / 2 + 5, gy - 104 + j * 13, x + w / 2 - 5, gy - 104 + j * 13, { stroke: 'rgba(40,40,50,0.5)', lw: 1.2, amp: 0.4 });
  } else {
    // あかりのついた店
    pen.rect(x - w / 2 + 4, gy - 104, w - 8, 104, { fill: '#f5df9a', lw: 1.8 });
    c.fillStyle = 'rgba(255,230,150,0.25)';
    c.fillRect(x - w, gy - 20, w * 2, 60);
  }
}

function tree(pen: Pen, x: number, gy: number, r: number) {
  const h = 120 + r * 80;
  pen.rect(x - 7, gy - h * 0.5, 14, h * 0.5, { fill: '#5a4030', lw: 2 }, 3);
  pen.circle(x, gy - h * 0.62, 34 + r * 12, { fill: '#2e5a3e', lw: 2.2 });
  pen.circle(x - 22, gy - h * 0.5, 24, { fill: '#2a5038', lw: 2.2 });
  pen.circle(x + 22, gy - h * 0.52, 26, { fill: '#2a5038', lw: 2.2 });
}

function bench(pen: Pen, x: number, gy: number) {
  pen.rect(x - 36, gy - 32, 72, 8, { fill: '#8a6a4a', lw: 2 }, 2);
  pen.rect(x - 36, gy - 54, 72, 8, { fill: '#8a6a4a', lw: 2 }, 2);
  pen.line(x - 28, gy - 24, x - 28, gy, { stroke: INK, lw: 3 });
  pen.line(x + 28, gy - 24, x + 28, gy, { stroke: INK, lw: 3 });
}

function swing(pen: Pen, x: number, gy: number) {
  pen.poly([x - 46, gy, x - 36, gy - 110, x + 36, gy - 110, x + 46, gy], { stroke: '#c8503a', lw: 4 }, false);
  pen.line(x - 10, gy - 108, x - 10, gy - 30, { stroke: '#9a9aa8', lw: 1.5 });
  pen.line(x + 10, gy - 108, x + 10, gy - 30, { stroke: '#9a9aa8', lw: 1.5 });
  pen.rect(x - 14, gy - 32, 28, 6, { fill: '#e8c84a', lw: 1.5 });
}

function pole(pen: Pen, x: number, gy: number) {
  pen.rect(x - 5, gy - 210, 10, 210, { fill: '#6a5a4a', lw: 2 });
  pen.line(x - 26, gy - 196, x + 26, gy - 196, { stroke: INK, lw: 4 });
  pen.line(x - 200, gy - 192, x + 200, gy - 192, { stroke: 'rgba(20,20,30,0.7)', lw: 1.2, amp: 2 });
}

function scarecrow(pen: Pen, x: number, gy: number) {
  pen.line(x, gy + 20, x, gy - 100, { stroke: '#7a5a3a', lw: 4 });
  pen.line(x - 34, gy - 72, x + 34, gy - 72, { stroke: '#7a5a3a', lw: 4 });
  pen.poly([x - 20, gy - 80, x + 20, gy - 80, x + 14, gy - 34, x - 14, gy - 34], { fill: '#5a6a9a', lw: 2 });
  pen.circle(x, gy - 94, 13, { fill: '#e8dcc0', lw: 2 });
  pen.ellipse(x, gy - 104, 24, 7, { fill: '#c8a860', lw: 2 });
  pen.line(x - 6, gy - 92, x - 2, gy - 92, { stroke: INK, lw: 2 });
  pen.line(x + 3, gy - 92, x + 7, gy - 92, { stroke: INK, lw: 2 });
}

/** 前方後円墳（横から見た形）と、上に並んでいる なかまのはにわ */
function kofun(pen: Pen, x: number, gy: number, time: number) {
  const c = pen.ctx;
  c.fillStyle = '#29452f';
  c.beginPath();
  c.moveTo(x - 190, gy);
  c.quadraticCurveTo(x - 160, gy - 70, x - 70, gy - 78);
  c.lineTo(x - 20, gy - 84);
  c.quadraticCurveTo(x + 80, gy - 190, x + 180, gy);
  c.closePath();
  c.fill();
  c.lineWidth = 2.5;
  c.strokeStyle = INK;
  c.stroke();
  // 木
  for (let i = 0; i < 6; i++) pen.circle(x - 10 + i * 26, gy - 150 + Math.abs(i - 2.5) * 14, 16, { fill: '#335c3e', lw: 2 });
  // なかまのはにわ（小さく並んで、ゆれている）
  for (let i = 0; i < 5; i++) {
    const hx = x - 150 + i * 26;
    // なかまも、帰ってきたときの格好のまま固まっている
    drawHaniwa(pen, hx, gy - 58 - (i === 0 ? -10 : Math.min(i, 2) * 6), { fl: { ...flailAt(i * 3.7 + 1.3, 0.9), hop: 0 }, scale: 0.32, rot: Math.sin(time * 2 + i) * 0.03 });
  }
}
