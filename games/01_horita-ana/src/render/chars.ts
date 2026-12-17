// キャラクターと道具の絵（すべてコードで描く）
import { INK, Pen } from './pen';

export const C = {
  skin: '#f4c9a0',
  skinShade: '#e3ad82',
  shirt: '#fdfaf2',
  pants: '#8c8a5a',
  hat: '#e9c46a',
  hatBand: '#d9534a',
  towel: '#ffffff',
  towelLine: '#6aa6d8',
  hairGrey: '#c9c4bd',
  cardigan: '#9b8ac4',
  polo: '#7cb87a',
  wood: '#c08a55',
  woodDark: '#9a6a3c',
  dog: '#d9a05b',
  dogLight: '#fbefdc',
  metal: '#b8c0c8',
  red: '#e25b45',
  yellow: '#f2c94c',
  blue: '#4f86c6',
};

/** 堀田さん。(x, y) は足元。swing: 1=振りおろした瞬間 → 0=構え */
/** 堀田さん。evo は進化の回数（M4.1）：はちまき → 作業着 → ヘルメット → ヘッドライト → 長ぐつ → 光る → 腕章。顔はいつも真顔 */
/** space：宇宙のヘルメット（M6。金魚鉢みたいな まるいもの。本人は真顔のまま） */
export function drawHorita(p: Pen, x: number, y: number, o: { tier: number; swing: number; t: number; squash: number; evo?: number; space?: boolean }) {
  const c = p.ctx;
  c.save();
  c.translate(x, y);
  // 掘った瞬間に少し縮んで、戻る（スクワッシュ＆ストレッチ）
  const sq = 1 - o.squash * 0.08;
  c.scale(1 + o.squash * 0.06, sq);
  const bob = Math.sin(o.t * 2.2) * 0.8;
  const evo = o.evo ?? 0;

  // 6回目から：うっすら光る（ゆっくり明るさが変わるだけ。点滅はしない）
  if (evo >= 6) {
    const a = 0.16 + 0.06 * Math.sin(o.t * 1.6) + Math.min(0.12, (evo - 6) * 0.03);
    p.circle(0, -38, 46, { fill: `rgba(255,226,120,${a})`, stroke: 'none' });
  }

  // 11回目から：マント（マントル温泉の売店で買った。風がなくても すこし ゆれる）
  if (evo >= 11) {
    const fl = Math.sin(o.t * 1.8) * 2;
    p.poly([-14, -46 + bob, 14, -46 + bob, 20 + fl, -6, -20 + fl, -6], { fill: '#b83a3a', lw: 2 });
  }

  // 足
  p.rect(-12, -20, 9, 20, { fill: C.pants }, 2);
  p.rect(3, -20, 9, 20, { fill: C.pants }, 2);
  if (evo >= 5) {
    // 長ぐつ
    p.rect(-13, -10, 11, 11, { fill: '#e8c23a', lw: 2 }, 2);
    p.rect(2, -10, 11, 11, { fill: '#e8c23a', lw: 2 }, 2);
  } else {
    p.ellipse(-8, -1, 7, 3.5, { fill: '#5a4a3a' });
    p.ellipse(8, -1, 7, 3.5, { fill: '#5a4a3a' });
  }

  // 体（ランニングシャツ）
  if (evo >= 2) {
    // 作業着（紺）
    p.rect(-15, -48 + bob, 30, 30, { fill: '#4a5f86' }, 8);
    p.line(0, -46 + bob, 0, -20 + bob, { lw: 1.4 });
    p.rect(3, -40 + bob, 8, 6, { fill: '#5d74a0', lw: 1.4 }, 1);
  } else {
    p.rect(-15, -48 + bob, 30, 30, { fill: C.shirt }, 8);
    p.line(-8, -46 + bob, -6, -38 + bob, { lw: 1.6 });
    p.line(8, -46 + bob, 6, -38 + bob, { lw: 1.6 });
  }
  if (evo >= 7) {
    // 町内会の腕章
    p.rect(-19, -40 + bob, 8, 6, { fill: '#d9534a', lw: 1.4 }, 1);
  }
  if (evo >= 13) {
    // たすき（地球代表）
    p.line(-13, -46 + bob, 13, -22 + bob, { stroke: '#ffffff', lw: 5 });
    p.line(-13, -46 + bob, 13, -22 + bob, { stroke: '#d9534a', lw: 1.4 });
  }

  // 腕と道具（右手側）
  const ang = -1.05 + 1.65 * o.swing; // 構え → 振りおろし
  const sx = 13;
  const sy = -42 + bob;
  const gx = sx + Math.cos(ang) * 20;
  const gy = sy + Math.sin(ang) * 20;
  p.line(-13, -42 + bob, -18, -28 + bob, { lw: 6, stroke: C.skin });
  p.line(-13, -42 + bob, -18, -28 + bob, { lw: 2, stroke: INK });
  p.line(sx, sy, gx, gy, { lw: 7, stroke: C.skin });
  c.save();
  c.translate(gx, gy);
  c.rotate(ang + 0.35);
  drawTool(p, o.tier, 0, 0, 1);
  c.restore();
  p.circle(gx, gy, 4.5, { fill: C.skin, lw: 2 });

  // 首のタオル
  p.ellipse(0, -48 + bob, 13, 5, { fill: C.towel, lw: 2 });
  p.line(-9, -47 + bob, 9, -47 + bob, { stroke: C.towelLine, lw: 1.5, amp: 0.6 });

  // 頭
  const hy = -62 + bob;
  p.circle(-13, hy + 1, 3.5, { fill: C.skin, lw: 2 });
  p.circle(13, hy + 1, 3.5, { fill: C.skin, lw: 2 });
  p.circle(0, hy, 13, { fill: C.skin, lw: 2.5 });
  // 耳の上の白髪
  p.ellipse(-11, hy - 2, 3, 5, { fill: C.hairGrey, stroke: 'none' });
  p.ellipse(11, hy - 2, 3, 5, { fill: C.hairGrey, stroke: 'none' });
  // 目と口ひげ（いつも真顔）
  p.dot(-4.5, hy + 1, 1.7);
  p.dot(4.5, hy + 1, 1.7);
  p.line(-5, hy + 6.5, 5, hy + 6.5, { stroke: '#8a8580', lw: 2.6, amp: 0.5 });
  if (evo >= 1 && evo < 3) {
    // はちまき（帽子の下。結び目のはしが少しゆれる）
    p.rect(-13, hy - 6, 26, 4, { fill: '#ffffff', lw: 1.6 }, 1);
    p.circle(0, hy - 4, 1.6, { fill: '#d9534a', stroke: 'none' });
    const fl = Math.sin(o.t * 5) * 2;
    p.line(13, hy - 4, 20, hy - 1 + fl, { stroke: '#ffffff', lw: 2.4 });
    p.line(13, hy - 4, 19, hy + 3 + fl, { stroke: '#ffffff', lw: 2.4 });
  }
  if (evo >= 3) {
    // ヘルメット（麦わら帽子のかわりに）
    p.ellipse(0, hy - 6, 17, 4, { fill: '#f2c94c', lw: 2.2 });
    p.ellipse(0, hy - 8, 13, 11, { fill: '#f2c94c', lw: 2.2 }, 0, Math.PI, Math.PI * 2);
    p.line(0, hy - 18, 0, hy - 8, { stroke: '#d9a92c', lw: 2 });
    if (evo >= 4) {
      // ヘッドライト
      p.circle(0, hy - 11, 9, { fill: 'rgba(255,245,190,0.4)', stroke: 'none' });
      p.circle(0, hy - 11, 3.4, { fill: '#fff8d0', lw: 1.6 });
    }
  } else {
    // 麦わら帽子
    p.ellipse(0, hy - 8, 21, 5, { fill: C.hat, lw: 2.2 });
    p.ellipse(0, hy - 13, 11, 8, { fill: C.hat, lw: 2.2 }, 0, Math.PI, Math.PI * 2);
    p.rect(-11, hy - 12, 22, 4, { fill: C.hatBand, lw: 1.5 });
  }
  if (o.space) spaceBowl(p, 0, hy - 4, 24, o.t);
  c.restore();
}

/** 宇宙のヘルメット（金魚鉢）。中は見える。ふちは波形（金魚鉢なので）。光が ゆっくり すべる */
export function spaceBowl(p: Pen, cx: number, cy: number, r: number, t: number) {
  const c = p.ctx;
  p.circle(cx, cy, r, { fill: 'rgba(200,235,255,0.22)', stroke: '#e8f6ff', lw: 2.4 });
  c.save();
  c.globalAlpha = 0.8;
  const a = -2.3 + Math.sin(t * 0.7) * 0.15;
  p.ellipse(cx, cy, r * 0.78, r * 0.78, { stroke: '#ffffff', lw: 2.6 }, 0, a, a + 0.7);
  c.restore();
  // ふち（首のところ）
  const pts: number[] = [];
  for (let i = 0; i <= 8; i++) pts.push(cx - r * 0.72 + (r * 1.44 * i) / 8, cy + r * 0.72 + (i % 2 ? 2.5 : -1));
  p.poly(pts, { stroke: '#e8f6ff', lw: 3 }, false);
}

/** 道具の絵。(x, y) はにぎる位置、+x 方向が先端 */
export function drawTool(p: Pen, tier: number, x: number, y: number, s: number) {
  const c = p.ctx;
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  switch (Math.min(tier, 15)) {
    case 0: // 素手（軍手）
      p.circle(4, 0, 5.5, { fill: '#f4f1e8', lw: 2 });
      break;
    case 1: // 移植ごて
      p.rect(-4, -2.5, 14, 5, { fill: C.wood }, 2);
      p.poly([10, -5, 24, -4, 28, 0, 24, 4, 10, 5], { fill: C.metal });
      break;
    case 2: // スコップ
      p.rect(-6, -2.5, 30, 5, { fill: C.wood }, 2);
      p.poly([24, -8, 40, -7, 46, 0, 40, 7, 24, 8], { fill: C.metal });
      break;
    case 3: // ツルハシ
      p.rect(-6, -2.5, 34, 5, { fill: C.wood }, 2);
      p.poly([30, -2, 24, -18, 30, -20, 36, -4, 36, 4, 30, 20, 24, 18, 30, 2], { fill: C.metal });
      break;
    case 4: // 電動ドリル
      p.rect(-4, -7, 20, 14, { fill: C.yellow }, 4);
      p.rect(0, 5, 8, 10, { fill: '#555' }, 2);
      p.poly([16, -3, 34, -1, 38, 0, 34, 1, 16, 3], { fill: C.metal });
      p.line(20, -3, 24, 3, { lw: 1.2 });
      p.line(26, -2, 30, 2, { lw: 1.2 });
      break;
    case 5: // 削岩機
      p.rect(-6, -10, 30, 20, { fill: C.red }, 5);
      p.rect(-10, -14, 6, 28, { fill: '#555' }, 2);
      p.rect(24, -3, 22, 6, { fill: C.metal }, 1);
      p.poly([46, -4, 54, 0, 46, 4], { fill: C.metal });
      break;
    case 6: // 重機（手持ち）
      p.rect(-4, -6, 44, 12, { fill: C.yellow }, 3);
      p.rect(38, -6, 8, 12, { fill: '#555' }, 2);
      p.poly([44, -16, 66, -12, 64, 16, 46, 18, 50, 2], { fill: C.yellow });
      p.line(54, 16, 54, 22, { lw: 2 });
      p.line(60, 15, 60, 21, { lw: 2 });
      break;
    case 7: // よくわからない機械
      p.rect(-4, -8, 36, 16, { fill: '#d8d2f2' }, 8);
      p.circle(16, 0, 4, { fill: '#7ee0d0' });
      p.line(10, -8, 6, -20, { lw: 1.5 });
      p.dot(6, -21, 2.5, C.red);
      p.poly([32, -6, 52, 0, 32, 6], { fill: '#9be8ff' });
      break;
    case 8: // シールドマシン（手持ち）：丸い刃の板
      p.rect(-6, -6, 34, 12, { fill: C.yellow }, 3);
      p.circle(44, 0, 18, { fill: '#9aa3a3' });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        p.line(44, 0, 44 + Math.cos(a) * 16, Math.sin(a) * 16, { lw: 1.4 });
      }
      p.circle(44, 0, 4, { fill: C.red });
      break;
    case 9: // ロケット（下向き）
      p.rect(-6, -7, 40, 14, { fill: '#f6f2e8' }, 6);
      p.poly([34, -7, 52, 0, 34, 7], { fill: C.red });
      p.poly([-6, -7, -16, -14, -6, -2], { fill: C.blue });
      p.poly([-6, 7, -16, 14, -6, 2], { fill: C.blue });
      p.circle(14, 0, 3.5, { fill: '#9be8ff' });
      p.poly([-8, -4, -22, 0, -8, 4], { fill: '#ffb347', stroke: 'none' });
      break;
    case 11: // マントル用おたま
      p.rect(-6, -2.5, 36, 5, { fill: '#c9ccd0' }, 2);
      p.ellipse(42, 0, 11, 9, { fill: '#c9ccd0' });
      p.ellipse(43, 1, 7, 5, { fill: '#e0602a', stroke: 'none' });
      break;
    case 12: // ドリル（地球用）
      p.rect(-6, -6, 22, 12, { fill: C.blue }, 3);
      p.poly([16, -10, 58, 0, 16, 10], { fill: '#d8dde2' });
      for (let i = 0; i < 4; i++) p.line(22 + i * 8, -8 + i * 1.8, 26 + i * 8, 8 - i * 1.8, { lw: 1.4 });
      break;
    case 13: // なにか（とがっている）
      p.rect(-6, -2.5, 20, 5, { fill: '#5a4a6a' }, 2);
      p.circle(36, 0, 14, { fill: 'rgba(200,170,255,0.35)', stroke: 'none' });
      p.poly([14, -6, 54, 0, 14, 6], { fill: '#b89ae8' });
      p.line(20, -2, 44, 0, { stroke: '#ffffff', lw: 1.4 });
      break;
    case 14: // 雲かき（雪かきの 雲用）：大きな 青いへら。先に 雲が のっている
      p.rect(-6, -2.5, 34, 5, { fill: '#e8e2d6' }, 2);
      p.poly([28, -14, 46, -12, 48, 12, 28, 14], { fill: '#7cb4d8' });
      p.circle(44, -12, 6, { fill: '#ffffff', stroke: 'none' });
      p.circle(50, -9, 5, { fill: '#ffffff', stroke: 'none' });
      break;
    case 15: // スコップ（宇宙用）：ふつうのスコップに、しま模様と アンテナ
      p.rect(-6, -2.5, 34, 5, { fill: '#f4f4f4' }, 2);
      p.line(4, -2.5, 4, 2.5, { stroke: C.red, lw: 2 });
      p.line(14, -2.5, 14, 2.5, { stroke: C.red, lw: 2 });
      p.poly([28, -9, 46, -8, 53, 0, 46, 8, 28, 9], { fill: '#d8dde2' });
      p.line(22, -2, 20, -14, { lw: 1.4 });
      p.dot(20, -15, 2.4, C.red);
      break;
    case 10:
    default: // 金のスコップ（結局 スコップ）
      p.rect(-6, -2.5, 34, 5, { fill: '#e2b13c' }, 2);
      p.poly([28, -9, 46, -8, 53, 0, 46, 8, 28, 9], { fill: '#f2c94c' });
      p.line(32, -5, 44, -4, { stroke: '#fff8d0', lw: 1.6 });
      break;
  }
  c.restore();
}

/**
 * ポチ。(x, y) は足元。左（堀田さん）を向いて掘る。
 * speed: 前足の速さ（1秒あたりの角度。強いほど速い：game.ts の pochiPace）/ over: 目で追える速さを越えたぶん（残像と、うしろの線）
 */
export function drawPochi(p: Pen, x: number, y: number, o: { t: number; digging: boolean; tier: number; speed?: number; over?: number; space?: boolean }) {
  const c = p.ctx;
  c.save();
  c.translate(x, y);
  const sp = o.speed ?? 28;
  const over = o.digging ? (o.over ?? 0) : 0;
  const k = o.digging ? Math.sin(o.t * sp) : 0;
  // 速すぎるときは、体が小きざみにふるえる
  if (over > 0) c.translate(Math.sin(o.t * 53) * Math.min(1.2, over * 0.4), 0);
  // うしろに流れる線（速さ）
  if (over > 0) {
    const n = Math.min(4, 1 + Math.floor(over));
    for (let i = 0; i < n; i++) {
      const yy = -20 + i * 5;
      const len = 8 + ((o.t * 90 + i * 7) % 10);
      p.line(20, yy, 20 + len, yy, { stroke: 'rgba(255,248,232,0.8)', lw: 1.6, amp: 0.2 });
    }
  }
  // オーラ（神話）
  if (o.tier >= 4) p.ellipse(0, -14, 26, 20, { fill: 'rgba(255,230,140,0.35)', stroke: 'none' });
  // しっぽ
  p.ellipse(13, -19, 5, 5, { fill: C.dog, lw: 2 }, 0, -Math.PI * 0.2, Math.PI * 1.4);
  // 後ろ足
  p.rect(5, -7, 5, 7, { fill: C.dog, lw: 1.8 }, 2);
  // 体
  p.ellipse(2, -12, 14, 8, { fill: C.dog, lw: 2.2 });
  p.ellipse(-4, -9, 6, 4, { fill: C.dogLight, stroke: 'none' });
  // 前足（掘る）。速すぎるときは残像
  if (over > 0) {
    c.save();
    c.globalAlpha = Math.min(0.5, 0.2 + over * 0.1);
    const k2 = Math.sin(o.t * sp + 1.6);
    p.rect(-12, -8 + k2 * 3, 5, 8, { fill: C.dog, stroke: 'none' }, 2);
    p.rect(-6, -8 - k2 * 3, 5, 8, { fill: C.dog, stroke: 'none' }, 2);
    c.restore();
  }
  p.rect(-12, -8 + k * 3, 5, 8, { fill: C.dog, lw: 1.8 }, 2);
  p.rect(-6, -8 - k * 3, 5, 8, { fill: C.dog, lw: 1.8 }, 2);
  // 頭
  const hx = -14;
  const hy = -21;
  p.poly([hx - 6, hy - 4, hx - 4, hy - 14, hx + 1, hy - 6], { fill: C.dog, lw: 1.8 });
  p.poly([hx + 2, hy - 6, hx + 6, hy - 14, hx + 8, hy - 3], { fill: C.dog, lw: 1.8 });
  p.circle(hx, hy, 8.5, { fill: C.dog, lw: 2.2 });
  p.ellipse(hx - 5, hy + 3, 5, 4, { fill: C.dogLight, lw: 1.6 });
  p.dot(hx - 9, hy + 2, 1.6);
  p.dot(hx - 2, hy - 1, 1.5);
  if (o.tier >= 1) p.poly([hx - 4, hy + 8, hx + 8, hy + 6, hx + 2, hy + 12], { fill: C.red, lw: 1.5 }); // バンダナ
  if (o.tier >= 2) p.ellipse(hx + 1, hy - 7, 8, 4, { fill: C.yellow, lw: 1.6 }, 0, Math.PI, Math.PI * 2); // ヘルメット
  if (o.tier >= 3) {
    p.rect(hx - 8, hy - 3, 6, 3.5, { fill: INK, lw: 1 }, 1); // サングラス
    p.rect(hx - 1, hy - 3, 6, 3.5, { fill: INK, lw: 1 }, 1);
  }
  if (o.space) spaceBowl(p, hx - 1, hy - 1, 14, o.t);
  c.restore();
}

/**
 * 月の犬（M6：エンディング）。ポチと同じ形で、色は白っぽい灰色。耳が少し長い（月なので）。(x, y) は足元。左を向く
 * wag：しっぽの ふり（仲良くなると速い）
 */
export function drawMoonDog(p: Pen, x: number, y: number, o: { t: number; wag: number; hop?: number }) {
  const c = p.ctx;
  c.save();
  c.translate(x, y - (o.hop ?? 0));
  const fur = '#e6e4ef';
  const shade = '#c9c6d8';
  const w = Math.sin(o.t * (6 + o.wag * 14)) * (0.3 + o.wag * 0.5);
  c.save();
  c.translate(13, -19);
  c.rotate(w);
  p.ellipse(4, -2, 6, 3.4, { fill: fur, lw: 2 });
  c.restore();
  p.rect(5, -7, 5, 7, { fill: fur, lw: 1.8 }, 2);
  p.ellipse(2, -12, 14, 8, { fill: fur, lw: 2.2 });
  p.ellipse(-2, -10, 5, 3, { fill: shade, stroke: 'none' });
  p.rect(-12, -8, 5, 8, { fill: fur, lw: 1.8 }, 2);
  p.rect(-6, -8, 5, 8, { fill: fur, lw: 1.8 }, 2);
  const hx = -14;
  const hy = -21;
  // 長い耳（うさぎに 少し 似ている）
  p.ellipse(hx - 4, hy - 13, 3, 9, { fill: fur, lw: 1.8 }, -0.25);
  p.ellipse(hx + 4, hy - 13, 3, 9, { fill: fur, lw: 1.8 }, 0.25);
  p.circle(hx, hy, 8.5, { fill: fur, lw: 2.2 });
  p.ellipse(hx - 5, hy + 3, 5, 4, { fill: '#ffffff', lw: 1.6 });
  p.dot(hx - 9, hy + 2, 1.6);
  p.dot(hx - 2, hy - 1, 1.5);
  // クレーターみたいな ぶち
  p.circle(6, -14, 2.6, { fill: shade, stroke: 'none' });
  p.circle(-2, -16, 1.8, { fill: shade, stroke: 'none' });
  c.restore();
}

/** 月のうさぎ（M6：エンディング）。うすで もちを ついている。pound：きねの位置（0 上げた〜1 ついた）。真顔 */
export function drawUsagi(p: Pen, x: number, y: number, o: { t: number; pound: number; look?: number }) {
  const c = p.ctx;
  c.save();
  c.translate(x, y);
  // うす
  p.rect(-46, -26, 40, 26, { fill: '#a87a4a', lw: 2.4 }, 4);
  p.ellipse(-26, -26, 20, 6, { fill: '#c9a070', lw: 2.2 });
  p.ellipse(-26, -28, 13, 4, { fill: '#ffffff', lw: 1.6 });
  // うさぎ
  const look = o.look ?? 0;
  p.ellipse(18, -18, 15, 17, { fill: '#ffffff', lw: 2.4 });
  p.circle(31, -6, 5, { fill: '#ffffff', lw: 1.8 });
  p.circle(14 - look * 3, -42, 12, { fill: '#ffffff', lw: 2.4 });
  p.ellipse(8 - look * 3, -64, 3.6, 12, { fill: '#ffffff', lw: 2 }, -0.15);
  p.ellipse(19 - look * 3, -65, 3.6, 12, { fill: '#ffffff', lw: 2 }, 0.2);
  p.ellipse(8 - look * 3, -63, 1.6, 7, { fill: '#f4c0c8', stroke: 'none' }, -0.15);
  p.ellipse(19 - look * 3, -64, 1.6, 7, { fill: '#f4c0c8', stroke: 'none' }, 0.2);
  // 目（真顔。赤い点）と 口
  p.dot(9 - look * 5, -43, 1.7, '#c0563a');
  p.dot(17 - look * 5, -43, 1.7, '#c0563a');
  p.line(11 - look * 5, -36, 15 - look * 5, -36, { lw: 1.4 });
  // きね（腕で持つ）
  const a = -1.9 + o.pound * 1.1;
  const hx = 6;
  const hy = -24;
  const ex = hx + Math.cos(a) * 34;
  const ey = hy + Math.sin(a) * 34;
  p.line(hx, hy, ex, ey, { stroke: '#c08a55', lw: 4 });
  c.save();
  c.translate(ex, ey);
  c.rotate(a + Math.PI / 2);
  p.rect(-10, -6, 20, 12, { fill: '#c08a55', lw: 2 }, 3);
  c.restore();
  p.circle(hx, hy, 4, { fill: '#ffffff', lw: 1.8 });
  c.restore();
}

/** トシ子さん（縁側の窓に映るバストアップ）。(cx, cy) は首元 */
export function drawToshiko(p: Pen, cx: number, cy: number, o: { t: number; talking: boolean }) {
  // カーディガン
  p.ellipse(cx, cy + 18, 24, 18, { fill: C.cardigan, lw: 2.2 }, 0, Math.PI, Math.PI * 2);
  // 頭
  p.circle(cx, cy - 15, 7, { fill: C.hairGrey, lw: 2 }); // おだんご
  p.circle(cx, cy - 2, 14, { fill: C.skin, lw: 2.2 });
  p.ellipse(cx, cy - 10, 14, 7, { fill: C.hairGrey, lw: 2 }, 0, Math.PI, Math.PI * 2);
  // めがね
  p.circle(cx - 5.5, cy - 1, 4.2, { lw: 1.4 });
  p.circle(cx + 5.5, cy - 1, 4.2, { lw: 1.4 });
  p.dot(cx - 5.5, cy - 1, 1.2);
  p.dot(cx + 5.5, cy - 1, 1.2);
  // 口
  const open = o.talking ? Math.abs(Math.sin(o.t * 14)) * 2.4 : 0;
  p.ellipse(cx, cy + 7, 3, 0.6 + open, { fill: '#b5594a', lw: 1.4 });
  // 湯のみ
  p.rect(cx + 10, cy + 10, 10, 11, { fill: '#7aa86a', lw: 1.8 }, 2);
}

/** 佐藤さん（塀の向こうから顔を出す）。(cx, cy) は首元 */
export function drawSato(p: Pen, cx: number, cy: number, o: { t: number; talking: boolean }) {
  p.ellipse(cx, cy + 18, 24, 18, { fill: C.polo, lw: 2.2 }, 0, Math.PI, Math.PI * 2);
  p.poly([cx - 6, cy + 2, cx, cy + 9, cx + 6, cy + 2], { fill: '#fdfaf2', lw: 1.6 });
  p.circle(cx, cy - 4, 15, { fill: C.skin, lw: 2.2 });
  // うすい髪（バーコード）
  for (let i = -2; i <= 2; i++) p.line(cx - 10, cy - 14 + i * 2, cx + 10, cy - 16 + i * 2, { lw: 1, amp: 0.5 });
  // にこにこ目
  p.ellipse(cx - 5.5, cy - 3, 3, 2.4, { lw: 1.6 }, 0, Math.PI * 1.1, Math.PI * 1.9);
  p.ellipse(cx + 5.5, cy - 3, 3, 2.4, { lw: 1.6 }, 0, Math.PI * 1.1, Math.PI * 1.9);
  const open = o.talking ? Math.abs(Math.sin(o.t * 12)) * 2.4 : 0;
  p.ellipse(cx, cy + 5, 4, 1 + open, { fill: '#b5594a', lw: 1.4 }, 0, 0, Math.PI);
  // 塀
  for (let i = -3; i <= 3; i++) p.rect(cx + i * 9 - 4, cy + 12, 8, 24, { fill: C.wood, lw: 1.6 }, 1);
}

/** 岩盤ボス。(cx, y) は堀田さんの足元。hp: 残り割合 */
export function drawBoss(p: Pen, k: number, cx: number, y: number, o: { hp: number; hit: number; t: number }) {
  const c = p.ctx;
  c.save();
  c.translate(cx + (o.hit > 0 ? Math.sin(o.t * 90) * 3 * o.hit : 0), y);
  const dmg = 1 - o.hp;
  if (k === 0) {
    // 漬物石（寝ている）
    p.ellipse(0, 26, 62, 30, { fill: '#9aa3a3', lw: 3 });
    p.ellipse(-20, 14, 18, 6, { fill: 'rgba(255,255,255,0.35)', stroke: 'none' }, -0.2);
    p.ellipse(-12, 30, 4, 1.5, { lw: 1.8 }, 0, 0, Math.PI);
    p.ellipse(12, 30, 4, 1.5, { lw: 1.8 }, 0, 0, Math.PI);
    p.line(-2, 38, 2, 38, { lw: 1.6 });
    cracks(p, dmg, 0, 26, 50, 22, 7);
  } else if (k === 1) {
    // むかしの冷蔵庫（横だおし）
    p.rect(-74, 4, 148, 56, { fill: '#a8dccb', lw: 3 }, 10);
    p.line(-10, 6, -10, 58, { lw: 2.2 });
    p.rect(-24, 18, 5, 26, { fill: C.metal, lw: 1.6 }, 2);
    p.rect(2, 18, 5, 26, { fill: C.metal, lw: 1.6 }, 2);
    p.circle(42, 22, 6, { fill: C.red, lw: 1.6 }); // マグネット
    p.rect(-66, 48, 30, 6, { fill: '#e9f6f0', lw: 1.2 }, 2); // メーカーのプレート（無地）
    cracks(p, dmg, 0, 32, 66, 22, 9);
  } else if (k === 3) {
    // 大きな土偶（横を向いて 寝そべっている。目だけ こっちを見ている）
    p.ellipse(0, 30, 80, 28, { fill: '#c08a5a', lw: 3 });
    p.circle(-62, 20, 22, { fill: '#c08a5a', lw: 3 });
    p.ellipse(-68, 18, 9, 5, { fill: '#f1e4d0', lw: 2 });
    p.ellipse(-54, 18, 9, 5, { fill: '#f1e4d0', lw: 2 });
    p.line(-77, 18, -59, 18, { lw: 1.6 });
    p.line(-63, 18, -45, 18, { lw: 1.6 });
    for (let i = 0; i < 5; i++) p.poly([-40 + i * 22, 14, -30 + i * 22, 24, -40 + i * 22, 34], { stroke: '#8a5a32', lw: 1.6 }, false);
    cracks(p, dmg, 0, 30, 70, 22, 9);
  } else if (k === 4) {
    // 恐竜の骨（組み立て中）：背骨とあばら。削るほど、骨がそろっていく
    const n = 6 + Math.floor(dmg * 6);
    p.line(-100, 20, 90, 14, { stroke: '#efe6d2', lw: 7 });
    p.line(-100, 20, 90, 14, { lw: 1.6 });
    for (let i = 0; i < n; i++) {
      const bx = -80 + i * 14;
      p.poly([bx, 18, bx - 6, 40, bx + 2, 50], { stroke: '#efe6d2', lw: 4.5 }, false);
      p.poly([bx, 18, bx - 6, 40, bx + 2, 50], { lw: 1.2 }, false);
    }
    // 頭（大きい）
    p.poly([90, 4, 126, -4, 134, 14, 118, 30, 92, 26], { fill: '#efe6d2', lw: 2.6 });
    p.circle(112, 6, 4, { fill: INK, stroke: 'none' });
    for (let i = 0; i < 4; i++) p.line(100 + i * 7, 26, 102 + i * 7, 32, { lw: 1.6 });
    // しっぽの骨は まだ箱の中
    p.rect(-128, 30, 26, 18, { fill: '#c9b48a', lw: 2 }, 2);
  } else if (k === 5) {
    // 地底ワニ（寝ているだけ）。削るほど 少しずつ 横にずれて 道があく
    const sx = dmg * 40;
    p.ellipse(sx, 30, 96, 20, { fill: '#5f8a5a', lw: 3 });
    p.poly([sx + 80, 22, sx + 150, 30, sx + 80, 40], { fill: '#5f8a5a', lw: 2.6 });
    p.ellipse(sx - 100, 28, 30, 14, { fill: '#6f9a6a', lw: 2.6 });
    for (let i = 0; i < 6; i++) p.poly([sx - 60 + i * 24, 12, sx - 52 + i * 24, 4, sx - 44 + i * 24, 12], { fill: '#4f7a4a', lw: 1.6 });
    // 寝ている目と、Zzz
    p.ellipse(sx - 108, 22, 5, 1.6, { lw: 1.8 }, 0, 0, Math.PI);
    const zt = (o.t * 0.6) % 1;
    c.globalAlpha = 1 - zt;
    c.font = '600 14px "Klee One", sans-serif';
    c.fillStyle = '#e8f2f4';
    c.fillText('Z', sx - 112 - zt * 6, 4 - zt * 24);
    c.globalAlpha = 1;
  } else if (k === 6) {
    // 町内会の会議（長い）：長机と 地底人が3人。議題は 削るほど 線で消えていく
    p.rect(-120, 22, 170, 10, { fill: '#c9b48a', lw: 2.4 }, 2);
    p.line(-110, 32, -110, 50, { lw: 2.4 });
    p.line(40, 32, 40, 50, { lw: 2.4 });
    for (let i = 0; i < 3; i++) {
      const hx = -92 + i * 50;
      const nod = o.hit > 0 && i === 1 ? 2 : Math.sin(o.t * 0.8 + i) * 0.8;
      p.rect(hx - 12, -2, 24, 26, { fill: '#7a6a8a', lw: 2 }, 6);
      p.circle(hx, -14 + nod, 12, { fill: '#b8a8c8', lw: 2.2 });
      p.ellipse(hx - 4, -15 + nod, 2.4, 3.2, { fill: INK, stroke: 'none' });
      p.ellipse(hx + 4, -15 + nod, 2.4, 3.2, { fill: INK, stroke: 'none' });
      p.rect(hx - 6, 16, 12, 6, { fill: '#ffffff', lw: 1.2 }, 1);
    }
    // ホワイトボード（議題）
    p.rect(64, -46, 72, 66, { fill: '#f6f6f2', lw: 2.4 }, 3);
    p.line(76, 20, 70, 50, { lw: 2 });
    p.line(124, 20, 130, 50, { lw: 2 });
    const done = Math.floor(dmg * 6);
    for (let i = 0; i < 6; i++) {
      const ly = -36 + i * 9;
      p.line(72, ly, 72 + 40 + (i % 3) * 8, ly, { stroke: '#6b8fbf', lw: 1.6 });
      if (i < done) p.line(70, ly, 74 + 40 + (i % 3) * 8, ly - 1, { stroke: '#d9534a', lw: 1.4 });
    }
  } else if (k === 7) {
    // のぼせ：大きな湯船と、ゆげの壁。削るほど ゆげが うすくなる
    p.rect(-120, 10, 240, 40, { fill: '#a87a4a', lw: 3 }, 4);
    for (let i = 0; i < 6; i++) p.line(-120 + i * 48, 10, -120 + i * 48, 50, { stroke: '#8a5f36', lw: 1.6 });
    p.rect(-114, 4, 228, 10, { fill: '#e0602a', stroke: 'none' }, 3);
    c.globalAlpha = Math.max(0.15, 0.9 - dmg * 0.75);
    for (let i = 0; i < 7; i++) {
      const sx = -110 + i * 36;
      const sy = -20 - Math.sin(o.t * 0.7 + i * 1.3) * 6;
      p.circle(sx, sy, 22 + (i % 2) * 6, { fill: '#f4f0ea', stroke: 'none' });
      p.circle(sx + 14, sy - 22, 16, { fill: '#f4f0ea', stroke: 'none' });
    }
    c.globalAlpha = 1;
    // 立て札
    p.line(132, -10, 132, 50, { lw: 2.4 });
    p.rect(112, -34, 42, 26, { fill: '#e8d6a8', lw: 2 }, 2);
    c.font = '600 11px "Klee One", sans-serif';
    c.fillStyle = INK;
    c.textAlign = 'center';
    c.fillText('のぼせ', 133, -24);
    c.fillText('注意', 133, -12);
    c.textAlign = 'left';
  } else if (k === 8) {
    // 地球の大家さん：光る核の前で、座布団に正座。お茶を飲みながら話す
    const g = c.createRadialGradient(0, 30, 10, 0, 30, 150);
    g.addColorStop(0, 'rgba(255,214,120,0.9)');
    g.addColorStop(1, 'rgba(255,170,60,0)');
    c.fillStyle = g;
    c.fillRect(-150, -120, 300, 180);
    p.ellipse(-40, 46, 40, 8, { fill: '#7a3a5a', lw: 2.2 });
    const nod = o.hit > 0 ? 2 : 0;
    p.ellipse(-40, 28, 30, 20, { fill: '#5a6a7a', lw: 2.4 });
    p.rect(-62, -10, 44, 36, { fill: '#6a7a8a', lw: 2.4 }, 10);
    p.circle(-40, -24 + nod, 15, { fill: C.skin, lw: 2.2 });
    p.ellipse(-40, -36 + nod, 13, 6, { fill: '#e8e8e8', lw: 1.6 }, 0, Math.PI, Math.PI * 2);
    p.ellipse(-46, -24 + nod, 3, 1.2, { lw: 1.6 }, 0, 0, Math.PI);
    p.ellipse(-34, -24 + nod, 3, 1.2, { lw: 1.6 }, 0, 0, Math.PI);
    p.line(-44, -16 + nod, -36, -16 + nod, { lw: 1.6 });
    // 湯のみ
    p.rect(-20, 4, 12, 14, { fill: '#7a9a7a', lw: 1.8 }, 2);
    // ちゃぶ台と 契約書（話が終わると ハンコ）
    p.ellipse(40, 30, 50, 10, { fill: '#a87a4a', lw: 2.4 });
    p.line(10, 34, 10, 50, { lw: 2.4 });
    p.line(70, 34, 70, 50, { lw: 2.4 });
    p.rect(24, 12, 30, 20, { fill: '#fffaf0', lw: 1.6 }, 1);
    for (let i = 0; i < 3; i++) p.line(28, 17 + i * 5, 48, 17 + i * 5, { lw: 1 });
    if (dmg > 0.85) p.circle(48, 27, 4, { stroke: '#d9534a', lw: 1.8 });
  } else if (k === 9) {
    // さいごの地面（ブラジル側）：ひびから 向こうの 空の光が もれる。上に サッカーボール
    p.rect(-140, 4, 280, 46, { fill: '#9a7a4a', lw: 3 }, 6);
    p.rect(-140, -2, 280, 10, { fill: '#5f9a4a', lw: 2.4 }, 4);
    const n = Math.floor(dmg * 9);
    for (let i = 0; i < n; i++) {
      const x = -120 + ((i * 67) % 240);
      p.poly([x, 50, x + 6, 36, x - 4, 24, x + 4, 10], { stroke: '#bfe6ff', lw: 3 }, false);
      p.poly([x, 50, x + 6, 36, x - 4, 24, x + 4, 10], { lw: 1 }, false);
    }
    p.circle(60, -14, 11, { fill: '#ffffff', lw: 2 });
    p.poly([56, -18, 64, -18, 66, -11, 60, -7, 54, -11], { fill: INK, stroke: 'none' });
  } else if (k === 10) {
    // かみなり様（おへそを 見ている）：雲に のって、太鼓を背おう。削るほど ごきげんが なおり、太鼓が 1つずつ 外れる
    const bob = Math.sin(o.t * 1.4) * 3;
    // 堀田さんの右どなりに すわっている（下半分は 雲の中）
    c.save();
    c.translate(76, -14);
    // 太鼓の輪
    const left = 8 - Math.floor(dmg * 6);
    p.ellipse(-10, -30 + bob, 60, 46, { stroke: '#c08a55', lw: 4 }, 0, Math.PI * 1.05, Math.PI * 1.95);
    for (let i = 0; i < left; i++) {
      const a = Math.PI * 1.1 + (i / 7) * Math.PI * 0.8;
      p.circle(-10 + Math.cos(a) * 60, -30 + bob + Math.sin(a) * 46, 9, { fill: '#e25b45', lw: 1.8 });
      p.circle(-10 + Math.cos(a) * 60, -30 + bob + Math.sin(a) * 46, 3, { fill: '#f2c94c', stroke: 'none' });
    }
    // 体（とら柄のパンツ）
    p.ellipse(-10, 8 + bob, 26, 22, { fill: '#7cc46a', lw: 2.4 });
    p.rect(-30, 14 + bob, 40, 16, { fill: '#f2c94c', lw: 2 }, 4);
    for (let i = 0; i < 4; i++) p.line(-24 + i * 10, 15 + bob, -20 + i * 10, 29 + bob, { stroke: INK, lw: 2 });
    p.circle(-10, -22 + bob, 18, { fill: '#7cc46a', lw: 2.4 });
    p.poly([-20, -38 + bob, -16, -50 + bob, -12, -38 + bob], { fill: '#f2c94c', lw: 1.6 });
    p.poly([-8, -38 + bob, -4, -50 + bob, 0, -38 + bob], { fill: '#f2c94c', lw: 1.6 });
    // 目は 下（堀田さんの おなか）を見ている。ごきげんが なおると にっこり
    if (dmg < 0.8) {
      p.dot(-16, -20 + bob, 2);
      p.dot(-4, -20 + bob, 2);
      p.line(-14, -12 + bob, -6, -12 + bob, { lw: 1.8 });
    } else {
      p.ellipse(-16, -21 + bob, 3, 2, { lw: 1.6 }, 0, Math.PI * 1.1, Math.PI * 1.9);
      p.ellipse(-4, -21 + bob, 3, 2, { lw: 1.6 }, 0, Math.PI * 1.1, Math.PI * 1.9);
      p.ellipse(-10, -13 + bob, 4, 2, { lw: 1.6 }, 0, 0, Math.PI);
    }
    // バチ
    p.line(14, 0 + bob, 30, -16 + bob, { stroke: '#c08a55', lw: 4 });
    // いなずま（ときどき）
    if (Math.sin(o.t * 2.3) > 0.92) p.poly([50, -80, 38, -50, 52, -50, 40, -20], { stroke: '#f2c94c', lw: 3 }, false);
    c.restore();
    // 足もとの雲（岩盤のかわり）
    for (let i = 0; i < 8; i++) p.circle(-126 + i * 36, 30 + (i % 2) * 6, 24, { fill: '#f4f6f8', stroke: '#c9d6e0', lw: 2 });
    p.rect(-140, 28, 280, 26, { fill: '#f4f6f8', stroke: 'none' });
  } else if (k === 11) {
    // 月の地面：灰色で クレーターのある地面。ひびから 白い光（向こうが 月の表面）。上に もちが ひとつ
    p.rect(-150, 4, 300, 50, { fill: '#c9c6bd', lw: 3 }, 6);
    for (const [cx2, cy2, r2] of [[-90, 24, 14], [-30, 34, 9], [40, 22, 18], [104, 36, 10]] as const) {
      p.ellipse(cx2, cy2, r2, r2 * 0.45, { fill: '#b3afa4', lw: 1.6 });
      p.ellipse(cx2, cy2 - 1, r2 * 0.7, r2 * 0.25, { fill: '#a39f93', stroke: 'none' });
    }
    const n = Math.floor(dmg * 9);
    for (let i = 0; i < n; i++) {
      const x = -130 + ((i * 71) % 260);
      p.poly([x, 54, x + 6, 40, x - 4, 26, x + 4, 8], { stroke: '#fffbe6', lw: 3 }, false);
      p.poly([x, 54, x + 6, 40, x - 4, 26, x + 4, 8], { lw: 1 }, false);
    }
    p.ellipse(70, -4, 12, 7, { fill: '#ffffff', lw: 2 });
  } else {
    // 水道局の人と水道管
    p.rect(-110, 22, 220, 22, { fill: '#7f9fbf', lw: 2.6 }, 6);
    p.rect(-24, 18, 12, 30, { fill: '#6d8aa8', lw: 2 }, 2);
    // 人（右側に立っている）
    const px = 62;
    const nod = o.hit > 0 ? 2 : 0;
    p.rect(px - 11, -20, 9, 20, { fill: '#3e5f8a' }, 2);
    p.rect(px + 2, -20, 9, 20, { fill: '#3e5f8a' }, 2);
    p.rect(px - 14, -48, 28, 30, { fill: '#4f74a6' }, 7);
    p.circle(px, -60 + nod, 12, { fill: C.skin, lw: 2.2 });
    p.ellipse(px, -67 + nod, 14, 9, { fill: '#ffffff', lw: 2 }, 0, Math.PI, Math.PI * 2);
    p.line(px - 13, -67 + nod, px + 13, -67 + nod, { stroke: C.blue, lw: 2 });
    p.dot(px - 6, -59 + nod, 1.5);
    p.dot(px + 2, -59 + nod, 1.5);
    p.line(px - 4, -53 + nod, px + 1, -53 + nod, { lw: 1.6 });
    // クリップボード
    p.rect(px - 30, -46, 16, 20, { fill: '#e8d6a8', lw: 1.8 }, 2);
    p.line(px - 27, -40, px - 17, -40, { lw: 1 });
    p.line(px - 27, -35, px - 17, -35, { lw: 1 });
    // 汗（説得されている）
    if (dmg > 0.3) p.ellipse(px + 12, -64 + nod, 2.2, 3.4, { fill: '#9fd3f2', lw: 1.2 });
    if (dmg > 0.65) p.ellipse(px - 13, -58 + nod, 2.2, 3.4, { fill: '#9fd3f2', lw: 1.2 });
  }
  c.restore();
}

function cracks(p: Pen, dmg: number, cx: number, cy: number, rx: number, ry: number, max: number) {
  const n = Math.floor(dmg * max);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996;
    const x1 = cx + Math.cos(a) * rx * 0.2;
    const y1 = cy + Math.sin(a) * ry * 0.2;
    const x2 = cx + Math.cos(a) * rx * 0.85;
    const y2 = cy + Math.sin(a) * ry * 0.85;
    const mx = (x1 + x2) / 2 + Math.sin(a * 3) * 6;
    const my = (y1 + y2) / 2 + Math.cos(a * 3) * 4;
    p.poly([x1, y1, mx, my, x2, y2], { lw: 1.8 }, false);
  }
}

/** 手みやげのアイコン */
export function drawGift(p: Pen, cx: number, cy: number) {
  p.rect(cx - 14, cy - 8, 28, 20, { fill: '#f6e7c8', lw: 2 }, 2);
  p.rect(cx - 16, cy - 13, 32, 7, { fill: C.red, lw: 2 }, 2);
  p.line(cx, cy - 13, cx, cy + 12, { stroke: C.red, lw: 3 });
  p.ellipse(cx - 5, cy - 16, 5, 3, { lw: 1.8 }, -0.4);
  p.ellipse(cx + 5, cy - 16, 5, 3, { lw: 1.8 }, 0.4);
}

/** 水筒（体力）のアイコン。tier で入れ物が変わる。fill: 中身の残り（0〜1） */
export function drawBottle(p: Pen, tier: number, cx: number, cy: number, fill = 1) {
  const tea = '#c98b3a';
  const c = p.ctx;
  const body = (x: number, y: number, w: number, h: number, r: number, col: string) => {
    p.rect(x, y, w, h, { fill: col, lw: 2 }, r);
    if (fill > 0) {
      c.save();
      c.beginPath();
      c.rect(x + 2, y + h - (h - 4) * fill - 2, w - 4, (h - 4) * fill);
      c.clip();
      p.rect(x + 2, y + 2, w - 4, h - 4, { fill: tea, stroke: 'none' }, r);
      c.restore();
    }
    p.rect(x, y, w, h, { lw: 2 }, r);
  };
  switch (Math.min(tier, 7)) {
    case 0: // 湯のみ
      body(cx - 10, cy - 8, 20, 18, 4, '#e8eef0');
      p.line(cx - 6, cy - 2, cx + 6, cy - 2, { stroke: '#7aa0b0', lw: 1.4 });
      break;
    case 1: // 水筒
      body(cx - 8, cy - 12, 16, 26, 6, '#7cb4d8');
      p.rect(cx - 6, cy - 17, 12, 6, { fill: '#e9c46a', lw: 2 }, 2);
      p.line(cx - 8, cy - 8, cx + 10, cy + 12, { stroke: '#5a3b22', lw: 1.6 });
      break;
    case 2: // 魔法びん
      body(cx - 9, cy - 12, 18, 26, 5, '#e25b45');
      p.rect(cx - 7, cy - 18, 14, 7, { fill: '#f6f2e8', lw: 2 }, 2);
      p.line(cx - 9, cy, cx + 9, cy, { stroke: '#fff', lw: 1.6 });
      break;
    case 3: // やかん
      body(cx - 13, cy - 6, 26, 18, 9, '#d9dde0');
      p.line(cx + 12, cy - 2, cx + 18, cy - 9, { lw: 2.2 });
      p.ellipse(cx, cy - 10, 9, 6, { lw: 2 }, 0, Math.PI, Math.PI * 2);
      break;
    default: {
      // ポリタンク以上：大きな四角
      const w = 22 + (tier - 4) * 3;
      body(cx - w / 2, cy - 13, w, 26, 3, tier === 4 ? '#3f7fc4' : tier === 5 ? '#b8c0c8' : '#7a9a5a');
      p.rect(cx - w / 2 + 3, cy - 18, 8, 6, { fill: '#e9c46a', lw: 2 }, 2);
    }
  }
}
