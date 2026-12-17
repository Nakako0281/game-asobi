// M6.1：月の町（月の設備）の絵。すべてコードで描く
// 縁側の「月の設備」の上に、月の地面の細長い景色として出す。建てるほど にぎやかになる（お金を使った結果が 目に見える）
// 段（1〜4）が上がると、少し大きくなり、物が増える。4段目は旗が立つ
import { MOON_IDS, type MoonId } from '../balance';
import { drawMoonDog, drawToshiko, drawUsagi } from './chars';
import { INK, Pen } from './pen';

export interface MoonTownLook {
  lv: Record<MoonId, number>;
  t: number;
  /** ぜんぶ いちばん上の段（月に町ができた）：トシ子さんが 遊びに来ている */
  town: boolean;
  /** 建てた直後に はねる設備 */
  bump?: Partial<Record<MoonId, number>>;
  maxLv: number;
}

/** 設備ごとの横の位置（景色の幅 0〜1） */
const SLOT: Record<MoonId, number> = { inugoya: 0.09, mochi: 0.25, yu: 0.42, miharashi: 0.58, denwa: 0.74, bessou: 0.9 };

function textTiny(c: CanvasRenderingContext2D, s: string, x: number, y: number, col = INK, size = 9) {
  c.font = `600 ${size}px "Klee One", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = col;
  c.fillText(s, x, y);
}

/** 月の町の景色（x, y, w, h の四角の中） */
export function drawMoonTown(p: Pen, x: number, y: number, w: number, h: number, o: MoonTownLook) {
  const c = p.ctx;
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  const sky = c.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#141b3a');
  sky.addColorStop(1, '#2b3766');
  c.fillStyle = sky;
  c.fillRect(x, y, w, h);
  // 星
  for (let i = 0; i < 26; i++) {
    const sx = x + ((i * 97.3) % w);
    const sy = y + ((i * 41.7) % (h * 0.6));
    c.globalAlpha = 0.4 + 0.5 * (0.5 + 0.5 * Math.sin(o.t * 2 + i));
    c.fillStyle = '#fff8e0';
    c.fillRect(sx, sy, 1.4, 1.4);
  }
  c.globalAlpha = 1;
  // 地球（右上）。糸電話の糸は ここまで
  const ex = x + w - 22;
  const ey = y + 16;
  p.circle(ex, ey, 10, { fill: '#5aa0e0', lw: 1.6 });
  p.poly([ex - 6, ey - 4, ex - 1, ey - 7, ex + 2, ey - 2, ex - 3, ey + 1], { fill: '#7cb36a', stroke: 'none' });
  p.poly([ex + 3, ey + 2, ex + 7, ey + 1, ex + 6, ey + 6, ex + 2, ey + 6], { fill: '#7cb36a', stroke: 'none' });
  // 月の地面
  const gy = y + h - 16;
  c.fillStyle = '#cfcbc0';
  c.fillRect(x, gy, w, h);
  p.line(x, gy, x + w, gy, { lw: 2 });
  for (let i = 0; i < 7; i++) p.ellipse(x + 20 + i * (w / 7), gy + 8 + (i % 2) * 3, 9 - (i % 3) * 2, 2.6, { fill: '#b8b3a6', lw: 1.2 });

  const denwaLv = o.lv.denwa;
  for (const id of MOON_IDS) {
    const lv = o.lv[id];
    const fx = x + w * SLOT[id];
    const b = o.bump?.[id] ?? 0;
    const hop = b > 0 ? Math.sin(Math.min(1, b) * Math.PI) * 5 : 0;
    if (lv <= 0) {
      // まだ：予定地の杭と縄
      c.setLineDash([2, 3]);
      p.rect(fx - 13, gy - 8, 26, 8, { stroke: '#8a8478', lw: 1.2 });
      c.setLineDash([]);
      textTiny(c, '予定地', fx, gy - 14, '#c9c3b5', 8);
      continue;
    }
    const sc = 0.72 + 0.1 * Math.min(lv, o.maxLv);
    c.save();
    c.translate(fx, gy - hop);
    c.scale(sc, sc);
    drawFacility(p, id, lv, o.t);
    if (lv >= o.maxLv) {
      // 旗（いちばん上の段）
      p.line(14, -44, 14, -60, { lw: 1.6 });
      p.poly([14, -60, 25, -56, 14, -52], { fill: '#e8a93a', lw: 1.4 });
    }
    c.restore();
    if (id === 'denwa' && denwaLv > 0) {
      // 糸電話の糸：地球まで
      c.globalAlpha = 0.7;
      p.line(fx + 6 * sc, gy - 26 * sc, ex - 8, ey + 6, { stroke: '#fff8e8', lw: 1, amp: 0.3 });
      c.globalAlpha = 1;
    }
  }
  // 月に町ができた：トシ子さんが 別荘の縁側に遊びに来ている
  if (o.town) {
    c.save();
    c.translate(x + w * SLOT.bessou - 16, gy - 20);
    c.scale(0.32, 0.32);
    drawToshiko(p, 0, 0, { t: o.t, talking: false });
    c.restore();
  }
  c.restore();
  p.rect(x, y, w, h, { lw: 2.2 }, 8);
}

/** 設備ひとつ（足元が 0,0。幅 およそ ±18、高さ 40） */
function drawFacility(p: Pen, id: MoonId, lv: number, t: number) {
  const c = p.ctx;
  switch (id) {
    case 'inugoya': {
      // 月の犬小屋（ポチの別荘）。2段目から2階、3段目から ほねの看板
      if (lv >= 2) {
        p.rect(-11, -34, 22, 14, { fill: '#e2b57a', lw: 1.6 });
        p.poly([-14, -34, 0, -44, 14, -34], { fill: '#c0563a', lw: 1.6 });
      }
      p.rect(-15, -20, 30, 20, { fill: '#e2b57a', lw: 1.8 });
      p.poly([-18, -20, 0, -32, 18, -20], { fill: '#c0563a', lw: 1.8 });
      p.ellipse(0, -6, 6, 7, { fill: '#3b2a20', stroke: 'none' }, 0, Math.PI, Math.PI * 2);
      p.rect(-6, -6, 12, 6, { fill: '#3b2a20', stroke: 'none' });
      if (lv >= 3) {
        p.rect(-24, -14, 8, 4, { fill: '#fff8e8', lw: 1.2 }, 2);
      }
      // 月の犬が のぞいている
      c.save();
      c.translate(2, 2);
      c.scale(0.45, 0.45);
      drawMoonDog(p, 0, 0, { t, wag: 1 });
      c.restore();
      break;
    }
    case 'mochi': {
      // うさぎのもち屋。のれん「もち」、うすと うさぎ
      p.line(-16, 0, -16, -28, { lw: 1.8 });
      p.line(16, 0, 16, -28, { lw: 1.8 });
      p.rect(-19, -34, 38, 8, { fill: lv >= 3 ? '#e8a93a' : '#d8cfbd', lw: 1.6 }, 2);
      p.rect(-14, -26, 28, 9, { fill: '#5a6fb0', lw: 1.4 });
      textTiny(c, lv >= 2 ? '堀田もち' : 'もち', 0, -21.5, '#fff8e8', lv >= 2 ? 6.5 : 8);
      p.rect(-14, -10, 28, 10, { fill: '#c99a64', lw: 1.6 });
      c.save();
      c.translate(8, 0);
      c.scale(0.38, 0.38);
      drawUsagi(p, 0, 0, { t, pound: 0.5 + 0.5 * Math.sin(t * 5) });
      c.restore();
      break;
    }
    case 'yu': {
      // クレーターの湯。湯けむり。3段目から 屋根
      p.ellipse(0, -4, 20, 6, { fill: '#9fd8e8', lw: 1.8 });
      p.ellipse(0, -5, 13, 3, { fill: '#c6ecf4', stroke: 'none' });
      for (let i = 0; i < 3; i++) {
        const sx = -8 + i * 8;
        const ph = t * 1.5 + i;
        c.globalAlpha = 0.6;
        p.line(sx, -10, sx + Math.sin(ph) * 3, -22 - (i % 2) * 4, { stroke: '#ffffff', lw: 1.6 });
        c.globalAlpha = 1;
      }
      textTiny(c, '♨', 18, -16, '#c0563a', 11);
      if (lv >= 3) {
        p.line(-18, -4, -18, -30, { lw: 1.6 });
        p.line(18, -4, 18, -30, { lw: 1.6 });
        p.poly([-22, -30, 0, -40, 22, -30], { fill: '#8a6a4a', lw: 1.6 });
      }
      break;
    }
    case 'miharashi': {
      // 地球見台。ベンチと望遠鏡。2段目から台、3段目から塔
      const top = lv >= 3 ? -28 : lv >= 2 ? -12 : 0;
      if (lv >= 2) {
        p.line(-12, 0, -12, top, { lw: 1.8 });
        p.line(12, 0, 12, top, { lw: 1.8 });
        if (lv >= 3) p.line(-12, top / 2, 12, top / 2, { lw: 1.4 });
        p.rect(-16, top - 3, 32, 4, { fill: '#c99a64', lw: 1.6 });
      }
      p.rect(-14, top - 9, 14, 3, { fill: '#c99a64', lw: 1.4 });
      p.line(-12, top - 6, -12, top - 3, { lw: 1.4 });
      p.line(-2, top - 6, -2, top - 3, { lw: 1.4 });
      p.line(8, top - 3, 6, top - 12, { lw: 1.6 });
      p.rect(2, top - 20, 14, 5, { fill: '#e6dccb', lw: 1.6 }, 2);
      break;
    }
    case 'denwa': {
      // 糸電話ボックス。窓の中に 紙コップ
      p.rect(-10, -28, 20, 28, { fill: lv >= 3 ? '#9ccf7a' : '#e6dccb', lw: 1.8 }, 2);
      p.rect(-6, -24, 12, 12, { fill: '#c6ecf4', lw: 1.4 });
      p.poly([4, -20, 8, -20, 7, -16, 5, -16], { fill: '#fff8e8', lw: 1.1 });
      textTiny(c, lv >= 2 ? '糸電話局' : '糸電話', 0, -33, '#fff8e8', 7);
      break;
    }
    case 'bessou': {
      // 堀田さんちの別荘。縁側つき。3段目から2階
      if (lv >= 3) {
        p.rect(-12, -42, 24, 14, { fill: '#f1e3c4', lw: 1.6 });
        p.rect(-6, -38, 6, 6, { fill: '#c6ecf4', lw: 1.2 });
      }
      p.rect(-17, -26, 34, 26, { fill: '#f1e3c4', lw: 1.8 });
      p.poly([-21, -26, 0, lv >= 3 ? -30 : -38, 21, -26], { fill: '#8a6a4a', lw: 1.8 });
      p.rect(-12, -20, 9, 9, { fill: '#c6ecf4', lw: 1.3 });
      p.rect(3, -14, 8, 14, { fill: '#8a6a4a', lw: 1.3 });
      p.rect(-20, -5, 40, 4, { fill: '#c99a64', lw: 1.4 });
      if (lv >= 2) textTiny(c, '堀田', 0, -30.5, INK, 6.5);
      break;
    }
  }
}
