// 宣伝用の画像（Xのカード画像、タブのアイコン）を、ゲームと同じ描画コードで描く
// tools/images.cjs がこのページを開き、window.__promo から PNG を受け取って site/assets/horita/ に書き出す
// （画像ファイルは使わず、すべてコードで描く。書き出した PNG は、この描画の結果）
// 豆腐（games/02_tofu/src/promo.ts）と同じ作り
import { emptyGarden } from './balance';
import { STRATA } from './data/strata';
import { drawHorita, drawPochi } from './render/chars';
import { drawGarden } from './render/garden';
import { INK, Pen, paperPattern } from './render/pen';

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

/** 決まった値を返す 0〜1（埋まっている物の位置） */
const hash = (i: number) => {
  const x = Math.sin(i * 91.7 + 13.3) * 43758.5453;
  return x - Math.floor(x);
};

/** 地層に埋まっている物（ゲームの drawDecor と同じ絵。カードでは少し大きめ） */
function decor(p: Pen, kind: string, x: number, y: number, v: number) {
  switch (kind) {
    case 'garden':
      if (v < 0.4) p.ellipse(x, y, 7, 4.5, { fill: '#b9b3a6', lw: 1.8 });
      else if (v < 0.75) p.poly([x - 12, y - 4, x - 4, y + 2, x + 4, y - 3, x + 12, y + 4], { stroke: '#5c3b22', lw: 2 }, false);
      else p.poly([x - 8, y, x - 3, y - 4, x + 2, y, x + 7, y - 4], { stroke: '#e48aa0', lw: 3 }, false);
      break;
    case 'showa':
      if (v < 0.35) p.circle(x, y, 6, { fill: '#e8c860', lw: 1.6 });
      else if (v < 0.7) {
        p.rect(x - 9, y - 5, 18, 10, { fill: '#e7e2d6', lw: 1.6 }, 2);
        p.circle(x - 4, y, 2, { lw: 1 });
        p.circle(x + 4, y, 2, { lw: 1 });
      } else p.circle(x, y, 4, { fill: '#7ec8e3', lw: 1.4 });
      break;
    case 'edo':
      if (v < 0.4) {
        p.circle(x, y, 6, { fill: '#c8a050', lw: 1.6 });
        p.rect(x - 2, y - 2, 4, 4, { fill: STRATA[2].color, lw: 1 });
      } else if (v < 0.75) p.poly([x - 10, y + 4, x - 6, y - 5, x + 8, y - 6, x + 10, y + 3], { fill: '#6f7f8f', lw: 1.6 });
      else p.ellipse(x, y, 7, 4, { fill: '#f0d070', lw: 1.6 });
      break;
    default:
      if (v < 0.5) p.ellipse(x, y, 7, 5, { fill: '#f1e4d0', lw: 1.6 }, 0, Math.PI, Math.PI * 2);
      else p.poly([x - 9, y - 3, x + 8, y - 6, x + 6, y + 5, x - 7, y + 4], { fill: '#b8754a', lw: 1.6 });
  }
}

/** 空と太陽と雲（ゲームのタイトル画面と同じ） */
function sky(p: Pen, w: number, gy: number) {
  const c = p.ctx;
  const g = c.createLinearGradient(0, 0, 0, gy);
  g.addColorStop(0, '#8fd3f4');
  g.addColorStop(1, '#d7f1fb');
  c.fillStyle = g;
  c.fillRect(0, 0, w, gy);
}

function sun(p: Pen, x: number, y: number) {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    p.line(x + Math.cos(a) * 30, y + Math.sin(a) * 30, x + Math.cos(a) * 40, y + Math.sin(a) * 40, { stroke: '#e8a93a', lw: 2.5 });
  }
  p.circle(x, y, 24, { fill: '#ffd35c', stroke: '#e8a93a', lw: 2.5 });
}

function cloud(p: Pen, x: number, y: number, s: number) {
  p.ellipse(x, y, 34 * s, 14 * s, { fill: '#ffffff', stroke: '#c9dfe8', lw: 2 });
  p.ellipse(x - 14 * s, y - 8 * s, 16 * s, 12 * s, { fill: '#ffffff', stroke: 'none' });
  p.ellipse(x + 10 * s, y - 10 * s, 18 * s, 14 * s, { fill: '#ffffff', stroke: 'none' });
}

/**
 * Xのカード画像（1200×630）。庭の断面図：地面の下に4つの地層、たて坑の底で真顔で掘る堀田さんとポチ、
 * その下にぼんやり光る「！？」（次が見たい）。左にタイトル
 */
function card(): string {
  const W = 1200;
  const H = 630;
  const { cv, ctx, pen: p } = canvas(W, H);
  p.begin(5);
  // ゲームの絵を S倍で描く（線の太さもいっしょに太くなる）。ここから先はゲームの単位
  const S = 1.35;
  const UW = W / S;
  const UH = H / S;
  ctx.save();
  ctx.scale(S, S);
  const gy = 176; // 地面
  sky(p, UW, gy);
  sun(p, 448, 52);
  cloud(p, 70, 60, 0.9);
  cloud(p, 400, 40, 0.7);
  // 地層（本当の深さの比ではなく、4つが1枚に入るように縮めて描く）
  const bands = [gy, 246, 318, 392, UH + 10];
  for (let k = 0; k < 4; k++) {
    const y0 = bands[k];
    const y1 = bands[k + 1];
    ctx.fillStyle = STRATA[k].color;
    ctx.fillRect(0, y0, UW, y1 - y0);
    for (let y = y0 + 14, i = 0; y < y1 - 4; y += 15, i++)
      p.poly([0, y, 300, y + 3 * Math.sin(i + k), 600, y - 2, UW, y + 2 * Math.cos(i)], { stroke: STRATA[k].line, lw: 1.4, amp: 1.6 }, false);
    for (let i = 0; i < 22; i++) {
      const h = hash(i + k * 50);
      if (h < 0.3) continue;
      const x = 12 + hash(i * 3 + k) * (UW - 24);
      if (x > 590 && x < 790) continue; // たて坑の中には置かない
      decor(p, STRATA[k].decor, x, y0 + 10 + hash(i * 7 + k) * (y1 - y0 - 20), (h - 0.3) / 0.7);
    }
    if (k < 3) p.poly([0, y1, 400, y1 + 4, UW, y1 - 2], { stroke: INK, lw: 3, amp: 2 }, false);
  }
  // 地上（ゲームの庭の絵を右に寄せて描く。ゲームの幅は 390。家は drawGarden の中で描かれる）
  p.rect(-10, gy - 8, UW + 20, 14, { fill: '#7cc46a', lw: 2.5 }, 4);
  const dx = UW - 390;
  ctx.save();
  ctx.translate(dx, 0);
  drawGarden(p, gy, { house: 1, garden: { ...emptyGarden(), onsen: 6, oil: 11 }, t: 0.4 });
  // 掘った土の山
  p.ellipse(276, gy - 2, 55, 62, { fill: STRATA[0].dark, lw: 2.2 }, 0, Math.PI, Math.PI * 2);
  // たて坑となわばしご
  const shL = 108;
  const shR = 290;
  const heroX = 188;
  const heroY = 412;
  ctx.fillStyle = 'rgba(40,24,14,0.55)';
  ctx.fillRect(shL, gy, shR - shL, heroY - gy + 2);
  p.line(shL, gy, shL, heroY, { lw: 3, amp: 1.8 });
  p.line(shR, gy, shR, heroY, { lw: 3, amp: 1.8 });
  const ladX = shL + 12;
  p.line(ladX, gy, ladX, heroY - 4, { stroke: '#d8b98a', lw: 2.2 });
  p.line(ladX + 16, gy, ladX + 16, heroY - 4, { stroke: '#d8b98a', lw: 2.2 });
  for (let ry = gy + 20; ry < heroY - 4; ry += 20) p.line(ladX, ry, ladX + 16, ry, { stroke: '#d8b98a', lw: 2 });
  p.poly([shL, heroY, (shL + shR) / 2, heroY + 6, shR, heroY], { lw: 2.5, amp: 1.2 }, false);
  // きのうの最高記録の杭と旗（もうすぐ追いこす）
  const by = 300;
  ctx.setLineDash([8, 6]);
  p.line(shL, by, shR, by, { stroke: '#fff3b0', lw: 2.5, amp: 0.4 });
  ctx.setLineDash([]);
  p.line(shR - 4, by, shR - 4, by - 26, { stroke: '#8a5a30', lw: 3 });
  p.poly([shR - 4, by - 26, shR + 34, by - 20, shR - 4, by - 13], { fill: '#d9534a', lw: 2 });
  // 下の大物：ぼんやり光る大きな影（次が見たい）
  const fy = heroY + 34;
  p.circle(199, fy, 44, { fill: 'rgba(255,236,150,0.3)', stroke: 'none' });
  p.ellipse(199, fy, 30, 18, { fill: '#4a3324', lw: 2.5 });
  ctx.font = `600 16px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff3b0';
  ctx.fillText('！？', 199, fy + 1);
  // 壁の中の「？」（掘ると近づいてくる何か）
  for (const [x, y] of [
    [168, 228],
    [258, 262],
  ]) {
    p.circle(x, y, 18, { fill: 'rgba(120,180,255,0.3)', stroke: 'none' });
    p.ellipse(x, y, 13, 9, { fill: '#6b4a32', lw: 2 }, 0.2);
    ctx.font = `600 12px ${FONT}`;
    ctx.fillStyle = '#f8ecd4';
    ctx.fillText('？', x, y + 1);
  }
  // ポチと堀田さん（振りおろした瞬間）。主役なので、ゲームより大きく描く
  ctx.save();
  ctx.translate(heroX, heroY);
  ctx.scale(1.45, 1.45);
  ctx.translate(-heroX, -heroY);
  ctx.save();
  ctx.translate(heroX - 46, heroY);
  ctx.scale(-1, 1);
  drawPochi(p, 0, 0, { t: 0.3, digging: true, tier: 2 });
  ctx.restore();
  drawHorita(p, heroX, heroY, { tier: 3, swing: 0.85, t: 0.2, squash: 0.4 });
  // 土ぼこり
  ctx.fillStyle = STRATA[3].dark;
  for (const [x, y, r] of [
    [230, 400, 4],
    [244, 388, 3],
    [256, 404, 3.5],
    [222, 384, 2.5],
    [262, 392, 2],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
  ctx.restore();
  // 画用紙の質感
  const pp = paperPattern(ctx);
  if (pp) {
    ctx.fillStyle = pp;
    ctx.fillRect(0, 0, W, H);
  }
  // タイトル（左）
  const cream = '#fbf3e0';
  text(ctx, '堀田さんちの', 54, 92, 76, INK, cream);
  text(ctx, '穴', 60, 250, 190, INK, cream);
  text(ctx, '定年おじさん、', 262, 222, 40, '#5a3a24', cream);
  text(ctx, '地球をほる', 262, 278, 40, '#5a3a24', cream);
  // 地層の段（この先は ？？？）
  p.rect(52, 420, 560, 62, { fill: cream, lw: 3 }, 12);
  text(ctx, '庭の土 → 昭和 → 江戸 → ？？？', 74, 452, 32, '#3b6b4a');
  text(ctx, '理由は、言わない。', 60, 548, 38, '#fff8e8', 'rgba(40,24,14,0.75)');
  return cv.toDataURL('image/png');
}

/** タブとホーム画面のアイコン（正方形）。麦わら帽子の堀田さんの顔。小さくしても分かるように、背景は空の色 */
function icon(size: number): string {
  // 512 で描いて縮める（小さいほど線がつぶれないように、半分ずつ縮める）
  const big = canvas(512, 512);
  const { ctx, pen: p } = big;
  p.begin(1);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, 512, 96);
  ctx.clip();
  ctx.fillStyle = '#8fd3f4';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = STRATA[0].color;
  ctx.fillRect(0, 430, 512, 82);
  ctx.save();
  ctx.translate(256, 256);
  ctx.scale(8.4, 8.4);
  // 頭のまん中（足元から 62 上）が画面のまん中に来るように
  drawHorita(p, 0, 62 + 4, { tier: 0, swing: 1, t: 0, squash: 0 });
  ctx.restore();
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
  ready: document.fonts.load(`600 96px ${FONT}`, '堀田さんちの穴定年おじさん、地球をほる庭の土昭和江戸→？！理由は言わない。').then(() => true),
  card,
  icon,
};
