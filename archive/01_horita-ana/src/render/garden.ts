// 庭（家と設備）の絵。すべてコードで描く。gy は地面の高さ、画面の幅は 390
// 設備は奥（小さめ）に、家は左手前に。設備の Lv が上がると、5Lvごとに見た目が大きくなる
import type { FacilityId } from '../balance';
import { C } from './chars';
import { INK, Pen } from './pen';

export interface GardenLook {
  house: number; // 家の段階 0〜5
  garden: Record<FacilityId, number>; // 設備の Lv
  t: number;
  /** 建てた直後に揺れる設備 */
  bump?: Partial<Record<FacilityId, number>>;
}

const tierOf = (lv: number) => Math.min(3, Math.floor(lv / 5));

/** 設備の位置（家とたて坑をよけた、奥のほう） */
export const FACILITY_X: Record<FacilityId, number> = { onsen: 150, museum: 250, oil: 352, well: 352 };

export function drawGarden(p: Pen, gy: number, o: GardenLook) {
  const c = p.ctx;
  const g = o.garden;
  const bump = (id: FacilityId) => {
    const b = o.bump?.[id] ?? 0;
    return b > 0 ? Math.sin(b * 30) * b * 4 : 0;
  };
  // ---- 奥：石油のやぐら（いちばん背が高い）
  if (g.oil > 0) {
    const tr = tierOf(g.oil);
    const x = FACILITY_X.oil + bump('oil');
    const h = 120 + tr * 25;
    c.save();
    c.globalAlpha = 0.95;
    p.poly([x - 22, gy - 6, x, gy - h, x + 22, gy - 6], { stroke: '#5a5a5a', lw: 2.4 }, false);
    for (let i = 1; i < 6; i++) {
      const yy = gy - 6 - ((h - 6) * i) / 6;
      const w = 22 * (1 - i / 6);
      p.line(x - w, yy, x + w, yy, { stroke: '#5a5a5a', lw: 1.6 });
    }
    p.circle(x, gy - h, 4, { fill: C.red, lw: 1.5 });
    // ポンプ（うなずく）
    const a = Math.sin(o.t * 2.4) * 0.25;
    const px = x - 34;
    p.rect(px - 3, gy - 24, 6, 20, { fill: '#7a7a7a', lw: 1.6 });
    c.save();
    c.translate(px, gy - 26);
    c.rotate(a);
    p.rect(-20, -4, 40, 7, { fill: tr >= 2 ? '#e9c46a' : '#c9583e', lw: 1.8 }, 2);
    p.ellipse(-22, 0, 5, 7, { fill: '#5a5a5a', lw: 1.6 });
    c.restore();
    if (tr >= 1) p.rect(x - 52, gy - h * 0.55, 44, 12, { fill: '#fff8e8', lw: 1.6 }, 2);
    c.restore();
    if (tr >= 1) textTiny(c, '堀田石油', x - 30, gy - h * 0.55 + 6);
  }
  // ---- 奥：資料館
  if (g.museum > 0) {
    const tr = tierOf(g.museum);
    const x = FACILITY_X.museum + bump('museum');
    const w = 70 + tr * 12;
    const h = 44 + tr * 10;
    p.poly([x - w / 2 - 6, gy - h, x, gy - h - 22, x + w / 2 + 6, gy - h], { fill: '#e8e0cc', lw: 2 });
    p.rect(x - w / 2, gy - h, w, h - 4, { fill: '#f3ecda', lw: 2 });
    for (let i = 0; i < 4 + tr; i++) {
      const cx = x - w / 2 + 8 + (i * (w - 16)) / (3 + tr);
      p.line(cx, gy - h + 4, cx, gy - 6, { stroke: '#b8ad94', lw: 3 });
    }
    textTiny(c, '資料館', x, gy - h - 8);
  }
  // ---- 奥：温泉（瓦屋根の湯屋＋湯気）。段階が上がると2階、さらに大きな屋根
  if (g.onsen > 0) {
    const tr = tierOf(g.onsen);
    const x = FACILITY_X.onsen + bump('onsen');
    const w = 60 + tr * 12;
    const h = 30 + tr * 6;
    const floors = tr >= 2 ? 2 : 1;
    const top = gy - 4 - h * floors;
    for (let f = 0; f < floors; f++) {
      const yy = gy - 4 - h * (f + 1);
      const ww = w - f * 10;
      p.rect(x - ww / 2, yy, ww, h, { fill: '#e8d2a8', lw: 2 });
      // 窓（格子）
      for (let i = 0; i < 3; i++) p.rect(x - ww / 2 + 6 + i * ((ww - 12) / 3), yy + 6, (ww - 12) / 3 - 4, 9, { fill: '#cfeaf5', lw: 1.2 }, 1);
      if (f < floors - 1) p.poly([x - ww / 2 - 6, yy, x + ww / 2 + 6, yy, x + ww / 2, yy - 6, x - ww / 2, yy - 6], { fill: '#5a4a3a', lw: 1.8 });
    }
    // 瓦屋根（反りのある三角）
    const rw = w - (floors - 1) * 10;
    p.poly([x - rw / 2 - 10, top, x - rw / 2 + 4, top - 12, x, top - 20 - tr * 3, x + rw / 2 - 4, top - 12, x + rw / 2 + 10, top], { fill: '#5a4a3a', lw: 2 });
    // のれん「ゆ」
    p.rect(x - 13, gy - 4 - h + 14, 26, 14, { fill: '#3f6fb0', lw: 1.6 }, 2);
    textTiny(c, 'ゆ', x, gy - 4 - h + 21, '#fff');
    // 湯気（屋根の上に、もくもく）
    for (let i = 0; i < 3 + tr; i++) {
      const sx = x - 16 + (i % 3) * 16;
      const ph = (o.t * 0.5 + i * 0.27) % 1;
      c.globalAlpha = 0.75 * (1 - ph);
      p.ellipse(sx + Math.sin(ph * 6 + i) * 5, top - 22 - ph * 50, 7 + ph * 9, 6 + ph * 6, { fill: '#ffffff', stroke: 'none' });
      c.globalAlpha = 1;
    }
    textTiny(c, '♨', x + rw / 2 - 2, top - 10, '#c0563a');
  }
  // ---- 家（左手前）。段階で増築される
  drawHouse(p, gy, o.house);
  // ---- 手前：井戸（またはスイカ屋）
  if (g.well > 0) {
    const tr = tierOf(g.well);
    const x = FACILITY_X.well + bump('well');
    p.rect(x - 16, gy - 22, 32, 18, { fill: '#b9b3a6', lw: 2 }, 3);
    p.line(x - 13, gy - 22, x - 13, gy - 44, { stroke: C.woodDark, lw: 3 });
    p.line(x + 13, gy - 22, x + 13, gy - 44, { stroke: C.woodDark, lw: 3 });
    p.poly([x - 20, gy - 42, x, gy - 54, x + 20, gy - 42], { fill: C.wood, lw: 2 });
    if (tr >= 1) {
      // スイカ
      for (let i = 0; i < 1 + tr; i++) {
        const sx = x - 30 - i * 13;
        p.circle(sx, gy - 9, 7, { fill: '#5aa36b', lw: 1.8 });
        p.line(sx - 4, gy - 13, sx - 2, gy - 5, { stroke: '#2f6a3a', lw: 1.4 });
      }
    }
  } else {
    // 塀（佐藤さんちとの境）
    for (let i = 0; i < 6; i++) p.rect(316 + i * 13, gy - 48, 11, 44, { fill: C.wood, lw: 1.8 }, 1);
  }
}

function textTiny(c: CanvasRenderingContext2D, s: string, x: number, y: number, col = INK) {
  c.font = '600 10px "Klee One", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = col;
  c.fillText(s, x, y);
}

/** 家。0: 平屋 / 1: 物置 / 2: 2階 / 3: のれん（旅館） / 4: 金の屋根 / 5: 塔 */
export function drawHouse(p: Pen, gy: number, stage: number) {
  const roof = stage >= 4 ? '#e2b13c' : '#6f7f8f';
  if (stage >= 5) {
    // 塔（家の上に、なぜか）
    p.rect(4, gy - 330, 48, 110, { fill: '#efe2c6', lw: 2.4 });
    for (let i = 0; i < 4; i++) p.rect(14, gy - 320 + i * 26, 28, 14, { fill: '#cfeaf5', lw: 1.6 }, 2);
    p.poly([0, gy - 330, 28, gy - 372, 56, gy - 330], { fill: roof, lw: 2.4 });
    p.line(28, gy - 372, 28, gy - 396, { lw: 2 });
    p.circle(28, gy - 398, 3, { fill: C.red, lw: 1.4 });
  }
  if (stage >= 2) {
    // 2階
    p.rect(-14, gy - 222, 88, 64, { fill: '#efe2c6', lw: 2.5 });
    p.rect(8, gy - 208, 44, 34, { fill: '#cfeaf5', lw: 2 }, 2);
    p.poly([-24, gy - 220, 90, gy - 220, 66, gy - 250, -24, gy - 250], { fill: roof, lw: 2.5 });
  }
  if (stage >= 1) {
    // 物置（家の右うしろ）
    p.rect(66, gy - 46, 34, 40, { fill: '#c9b48a', lw: 2 }, 2);
    p.poly([62, gy - 44, 83, gy - 60, 104, gy - 44], { fill: '#8a6a4a', lw: 2 });
  }
  p.rect(-20, gy - 130, 100, 124, { fill: '#efe2c6', lw: 2.5 });
  p.poly([-30, gy - 128, 96, gy - 128, 70, gy - 160, -30, gy - 160], { fill: roof, lw: 2.5 });
  p.rect(4, gy - 100, 60, 52, { fill: '#cfeaf5', lw: 2 }, 2);
  p.line(34, gy - 100, 34, gy - 48, { lw: 1.6 });
  if (stage >= 3) {
    // のれんと ちょうちん
    p.rect(8, gy - 104, 52, 18, { fill: '#3f6fb0', lw: 1.8 }, 2);
    p.ellipse(-8, gy - 92, 7, 10, { fill: C.red, lw: 1.6 });
    p.ellipse(74, gy - 92, 7, 10, { fill: C.red, lw: 1.6 });
  }
  // 縁側
  p.rect(-20, gy - 24, 104, 12, { fill: C.wood, lw: 2.2 });
  p.line(-10, gy - 12, -10, gy, { lw: 2 });
  p.line(74, gy - 12, 74, gy, { lw: 2 });
}
