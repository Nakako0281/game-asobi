// 宣伝用の画像（Xのカード画像、タブとホーム画面のアイコン）を、ゲームと同じ描画コードで描く
// tools/images.cjs がこのページを開き、window.__promo から PNG を受け取って site/assets/yukio/ に書き出す
// （画像ファイルは使わず、すべてコードで描く。書き出した PNG は、この描画の結果）
// 手で見たいときは npm run dev で promo.html#show を開く
import { FONT, SNOW, drawStoreFront, drawYukio } from './render/field';
import { STAFF_LOOK, drawMachine } from './render/gear';
import { INK, Pen } from './render/pen';

const CREAM = '#fbf6e9';

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  return { cv, ctx, pen: new Pen(ctx) };
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, col = CREAM, outline: string = INK) {
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = size * 0.2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = outline;
  ctx.strokeText(s, x, y);
  ctx.fillStyle = col;
  ctx.fillText(s, x, y);
}

/** 夜明け前の空と、降る雪 */
function sky(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2c3a58');
  g.addColorStop(1, '#8ea5c2');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 90; i++) {
    const a = Math.sin(i * 12.9898 + seed) * 43758.5453;
    const b = Math.sin(i * 78.233 + seed) * 12345.678;
    const x = (a - Math.floor(a)) * w;
    const y = (b - Math.floor(b)) * h;
    ctx.beginPath();
    ctx.arc(x, y, 1.2 + (i % 3) * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Xのカード画像（1200×630）。雪に埋もれて看板だけ出ている店と、スコップで掘る雪夫と、ロータリー除雪車の社員（M2） */
function card(): string {
  const W = 1200;
  const H = 630;
  const { cv, ctx, pen: p } = canvas(W, H);
  p.begin(2);
  sky(ctx, W, H, 3);
  // ゲームの絵を S 倍で描く（線の太さもいっしょに太くなる）
  const S = 2.4;
  const w = W / S;
  const h = H / S;
  const gy = h - 46;
  ctx.save();
  ctx.scale(S, S);
  drawStoreFront(p, w - 250, gy + 10, 170, 0, 1, true);
  p.ellipse(w - 150, gy + 70, 260, 100, { fill: SNOW, lw: 2.5 }, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = SNOW;
  ctx.fillRect(-10, gy + 68, w + 20, h);
  drawYukio(p, w - 92, gy + 22, 1.5, { walk: 0, pose: 'dig', ph: 0.3 });
  drawMachine(p, 'rotary', w - 285, gy - 10, 1.2, 0.35, STAFF_LOOK.plow);
  ctx.restore();
  // タイトル
  text(ctx, 'コンビニは', 50, 92, 84);
  text(ctx, '雪に埋もれました。', 50, 196, 84);
  text(ctx, '開店の 6:00 までに、', 58, 300, 40, '#dfe9f5');
  text(ctx, '自分の店を 掘りあてろ。', 58, 354, 40, '#dfe9f5');
  return cv.toDataURL('image/png');
}

/** タブとホーム画面のアイコン（正方形）。雪の中から出ている雪夫の顔（赤い帽子）。小さくしても分かるように大きく */
function icon(size: number): string {
  // 512 で描いて縮める（小さいほど線がつぶれないように、半分ずつ縮める）
  const big = canvas(512, 512);
  const { ctx, pen: p } = big;
  p.begin(1);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, 512, 96);
  ctx.clip();
  sky(ctx, 512, 512, 7);
  drawYukio(p, 268, 820, 13, { walk: 0, pose: 'stand', ph: 0 });
  // 胸から下は雪の中
  p.ellipse(256, 560, 420, 150, { fill: SNOW, lw: 9 }, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = SNOW;
  ctx.fillRect(0, 558, 512, 60);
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

const ready = document.fonts.load(`600 96px ${FONT}`, 'コンビニは雪に埋もれました。開店の6:00までに、自分の店を掘りあてろほっけマート').then(() => true);
(window as unknown as { __promo: unknown }).__promo = { ready, card, icon };

// promo.html#show で開いたときは、描いた画像をページに並べる（目で確かめる用）
if (location.hash === '#show') {
  ready.then(() => {
    for (const url of [card(), icon(512), icon(180), icon(32)]) {
      const img = document.createElement('img');
      img.src = url;
      img.style.cssText = 'display:block;margin:12px;max-width:100%;border:1px solid #444';
      document.body.appendChild(img);
    }
  });
}
