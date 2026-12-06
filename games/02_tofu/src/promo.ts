// 宣伝用の画像（Xのカード画像、タブのアイコン）を、ゲームと同じ描画コードで描く
// tools/images.cjs がこのページを開き、window.__promo から PNG を受け取って site/assets/tofu/ に書き出す
// （画像ファイルは使わず、すべてコードで描く。書き出した PNG は、この描画の結果）
import { INK, Pen, paperPattern } from './render/pen';
import { drawFoe, drawTofu } from './render/tofu';

const FONT = '"Klee One", "Hiragino Maru Gothic ProN", sans-serif';

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  return { cv, ctx, pen: new Pen(ctx) };
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, col = INK, outline?: string) {
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (outline) {
    ctx.lineWidth = size * 0.2;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = outline;
    ctx.strokeText(s, x, y);
  }
  ctx.fillStyle = col;
  ctx.fillText(s, x, y);
}

/** Xのカード画像（1200×630）。ハンマーが振り下ろされる直前の豆腐と、タイトル */
function card(): string {
  const W = 1200;
  const H = 630;
  const { cv, ctx, pen: p } = canvas(W, H);
  p.begin(3);
  // 食卓の壁紙と、木のテーブル
  ctx.fillStyle = '#f3e7d3';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(200,150,100,0.13)';
  for (let x = 0; x < W; x += 60) ctx.fillRect(x, 0, 24, H);
  const ty = 520;
  ctx.fillStyle = '#c99a62';
  ctx.fillRect(0, ty, W, H - ty);
  ctx.strokeStyle = 'rgba(90,60,30,0.2)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(0, ty + 30 + i * 36);
    ctx.bezierCurveTo(400, ty + 20 + i * 36, 800, ty + 44 + i * 36, W, ty + 30 + i * 36);
    ctx.stroke();
  }
  const pp = paperPattern(ctx);
  if (pp) {
    ctx.fillStyle = pp;
    ctx.fillRect(0, 0, W, H);
  }
  // ゲームの絵を 2.6倍で描く（線の太さもいっしょに太くなる）
  const S = 2.6;
  p.line(-10, ty, W + 10, ty, { lw: 4 });
  ctx.save();
  ctx.translate(840, ty);
  ctx.scale(S, S);
  // まな板と豆腐（ふんばっている顔）
  p.rect(-70, -6, 140, 12, { fill: '#e8d3ad', lw: 2.4 }, 4);
  drawTofu(p, { x: 0, y: -6, w: 112, h: 78, sy: 0.92, hard: 0.15, cracks: 1, face: 'brace', t: 0 });
  // 当たるタイミングのわく（ゲームの目印）
  const gw = 128;
  const gh = 78 * 1.22 + 16;
  const gy = -6 - gh / 2 + 8;
  p.rect(-gw / 2, gy - gh / 2, gw, gh, { stroke: '#e0702c', lw: 2 }, 10);
  ctx.globalAlpha = 0.7;
  p.rect(-gw * 0.6, gy - gh * 0.6, gw * 1.2, gh * 1.2, { stroke: '#e0702c', lw: 3 }, 10);
  ctx.globalAlpha = 1;
  // 振り下ろされるハンマー
  drawFoe(p, 'hammer', 0, -118, 0, 0);
  for (const [x0, y0, x1, y1] of [
    [-62, -150, -62, -190],
    [62, -150, 62, -190],
    [-74, -128, -74, -160],
    [74, -128, 74, -160],
  ])
    p.line(x0, y0, x1, y1, { stroke: '#8a8478', lw: 2.4 });
  // 水しぶき
  ctx.fillStyle = '#9ccfe8';
  for (const [x, y, r] of [
    [-78, -40, 3],
    [-90, -62, 2.2],
    [80, -36, 3],
    [94, -58, 2.2],
    [-66, -76, 1.8],
    [70, -80, 1.8],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // タイトル
  text(ctx, '豆腐、', 70, 150, 96, INK, '#fbf6e9');
  text(ctx, '最強をめざす', 70, 262, 96, INK, '#fbf6e9');
  text(ctx, '叩かれるほど 固くなる', 76, 368, 38, '#5a4a3a', '#fbf6e9');
  // 称号の段（この先は ？？？）
  ctx.fillStyle = '#fbf6e9';
  p.rect(66, 418, 430, 62, { fill: '#fbf6e9', lw: 3 }, 12);
  text(ctx, 'よわよわ豆腐 → … → ？？？', 88, 450, 30, '#3b6b4a');
  return cv.toDataURL('image/png');
}

/** タブとホーム画面のアイコン（正方形）。豆腐の顔だけ。小さくしても分かるように、背景は濃い色 */
function icon(size: number): string {
  // 512 で描いて縮める（小さいほど線がつぶれないように、半分ずつ縮める）
  const big = canvas(512, 512);
  const { ctx, pen: p } = big;
  p.begin(1);
  ctx.fillStyle = '#f2b544';
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, 512, 96);
  ctx.fill();
  ctx.save();
  ctx.translate(256, 410);
  ctx.scale(3.6, 3.6);
  drawTofu(p, { x: 0, y: 0, w: 112, h: 78, sy: 1, hard: 0, cracks: 0, face: 'calm', t: 0 });
  ctx.restore();
  let src: HTMLCanvasElement = big.cv;
  let s = 512;
  while (s / 2 >= size) {
    s = Math.round(s / 2);
    const c2 = canvas(s, s);
    c2.ctx.imageSmoothingQuality = 'high';
    c2.ctx.drawImage(src, 0, 0, s, s);
    src = c2.cv;
  }
  if (s !== size) {
    const c3 = canvas(size, size);
    c3.ctx.imageSmoothingQuality = 'high';
    c3.ctx.drawImage(src, 0, 0, size, size);
    src = c3.cv;
  }
  return src.toDataURL('image/png');
}

(window as unknown as { __promo: unknown }).__promo = {
  // Google Fonts は文字ごとに分けて届くので、使う文字を全部先に読みこむ
  ready: document.fonts.load(`600 96px ${FONT}`, '豆腐、最強をめざす叩かれるほど固くなるよわよわ→…？').then(() => true),
  card,
  icon,
};
