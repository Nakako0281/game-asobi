// 宣伝用の画像（Xのカード画像、タブとホーム画面のアイコン）を、ゲームと同じ描画コードで描く
// tools/images.cjs がこのページを開き、window.__promo から PNG を受け取って site/assets/haniwa/ に書き出す
// （画像ファイルは使わず、すべてコードで描く。書き出した PNG は、この描画の結果）
// 手で見たいときは npm run dev で promo.html#show を開く
import { ODORI, drawHaniwa, drawWatcher, eyeY, flailAt } from './render/chars';
import { INK, Pen } from './render/pen';
import { drawWorld } from './render/scene';

const FONT = '"Klee One", "Hiragino Maru Gothic ProN", sans-serif';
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

/** Xのカード画像（1200×630）。夜の展示室で、警備員にライトを当てられて 歩いている途中の格好で固まったはにわ */
function card(): string {
  const W = 1200;
  const H = 630;
  const { cv, ctx, pen: p } = canvas(W, H);
  p.begin(2);
  // ゲームの絵を S 倍で描く（線の太さもいっしょに太くなる）
  const S = 2.6;
  const w = W / S;
  const h = H / S;
  const gy = h - 30;
  const hx = 270;
  const wx = 405;
  ctx.save();
  ctx.scale(S, S);
  drawWorld(p, { dist: 0, W: w, H: h, gy, hx, px: 10, best: 0, time: 0 });
  // 見ている光（警備員の目から はにわへ）
  const ey = gy + eyeY('keibi');
  const g = ctx.createLinearGradient(wx, 0, hx - 40, 0);
  g.addColorStop(0, 'rgba(255,240,170,0.5)');
  g.addColorStop(1, 'rgba(255,240,170,0.12)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(wx - 12, ey);
  ctx.lineTo(hx - 56, gy - 150);
  ctx.lineTo(hx - 56, gy + 10);
  ctx.closePath();
  ctx.fill();
  drawWatcher(p, 'keibi', wx, gy, -1, 0);
  // 歩いている途中の格好で固まったはにわ（汗）
  drawHaniwa(p, hx, gy, { fl: { ...flailAt(0.37, 1), hop: 0 }, rot: -0.1, sweat: 1 });
  // 「！？」のふきだし
  const by = gy + eyeY('keibi') - 52;
  p.circle(wx + 6, by, 22, { fill: CREAM, lw: 2.5 });
  p.poly([wx - 2, by + 18, wx + 6, by + 30, wx + 10, by + 18], { fill: CREAM, lw: 2.5 });
  ctx.restore();
  ctx.font = `600 44px ${FONT}`;
  text(ctx, '！？', (wx + 6) * S - ctx.measureText('！？').width / 2, by * S + 2, 44, INK, CREAM);
  // タイトル
  text(ctx, 'はにわ、', 48, 86, 92);
  text(ctx, '古墳へ帰る', 70, 192, 100);
  text(ctx, '見られている間は、', 56, 286, 38, '#f2d9a0');
  text(ctx, 'はにわのふり。', 56, 336, 38, '#f2d9a0');
  return cv.toDataURL('image/png');
}

/** タブとホーム画面のアイコン（正方形）。夜空とはにわ。小さくしても分かるように、顔を大きく */
function icon(size: number): string {
  // 512 で描いて縮める（小さいほど線がつぶれないように、半分ずつ縮める）
  const big = canvas(512, 512);
  const { ctx, pen: p } = big;
  p.begin(1);
  ctx.fillStyle = '#1c2a4a';
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, 512, 96);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, 512, 96);
  ctx.clip();
  p.circle(400, 110, 52, { fill: '#f4ecc8', lw: 6 });
  ctx.fillStyle = '#2f4a33';
  ctx.fillRect(0, 440, 512, 72);
  drawHaniwa(p, 256, 560, { fl: ODORI, scale: 3.3 });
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

const ready = document.fonts.load(`600 96px ${FONT}`, 'はにわ、古墳へ帰る見られている間は、のふり。！？').then(() => true);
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
