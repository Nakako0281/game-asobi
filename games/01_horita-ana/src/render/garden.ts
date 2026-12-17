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
  /** 家だけをさらに縮める（家が塔になっても、設備は小さくしない：M5.1） */
  houseScale?: number;
}

const tierOf = (lv: number) => Math.min(3, Math.floor(lv / 5));

/** 設備の位置（家とたて坑をよけた、奥のほう） */
export const FACILITY_X: Record<FacilityId, number> = {
  onsen: 150,
  museum: 250,
  oil: 352,
  well: 352,
  // M5.1：深い地層の設備は、穴の壁の中（掘り当てた深さ）に建つ。庭には道しるべの立て札だけ（夜の「+○円」はそこから出る）
  dino: 296,
  water: 296,
  inn: 296,
  manju: 296,
  geo: 296,
  brazil: 296,
  balloon: 296,
  eisei: 296,
};

const DEEP: FacilityId[] = ['dino', 'water', 'inn', 'manju', 'geo', 'brazil', 'balloon', 'eisei'];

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
  if (o.houseScale && o.houseScale < 1) {
    c.save();
    c.translate(0, gy);
    c.scale(o.houseScale, o.houseScale);
    c.translate(0, -gy);
    drawHouse(p, gy, o.house);
    c.restore();
  } else drawHouse(p, gy, o.house);
  // ---- 手前：深い地層への道しるべ（M5.1）
  if (DEEP.some((id) => g[id] > 0)) drawSignpost(p, gy, g, bump);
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

/** 深い地層の設備の名前（立て札・壁の看板に出す、短い呼び名） */
export const DEEP_SHORT: Partial<Record<FacilityId, string>> = {
  dino: 'ザウルスパーク',
  water: '天然水',
  inn: '民宿ほった',
  manju: 'まんじゅう工場',
  geo: '堀田電力',
  brazil: 'ブラジル支店',
  balloon: '遊覧気球',
  eisei: '衛星放送',
};

/**
 * 深い地層の設備の絵（M5.1）。原点が地面。大きさは庭の設備と同じくらいの単位で描くので、呼ぶ側で縮める
 * 設備は、大物を掘り当てた深さ（穴の壁の中）に建つ。毎朝 通りすぎるときに見える（景色が変わらない区間の目印）
 */
export function drawDeepFacility(p: Pen, id: FacilityId, tr: number, t: number) {
  const c = p.ctx;
  switch (id) {
    // 堀田電力：冷却塔（湯気）と鉄塔。段階で塔が増える
    case 'geo': {
      for (let i = 0; i <= Math.min(2, tr); i++) {
        const x = -26 + i * 30;
        p.poly([x - 18, 0, x - 12, -40, x - 14, -70, x + 14, -70, x + 12, -40, x + 18, 0], { fill: '#e6e2da', lw: 2.4 });
        const ph = (t * 0.4 + i * 0.3) % 1;
        c.globalAlpha = 0.7 * (1 - ph);
        p.ellipse(x + Math.sin(ph * 5) * 4, -80 - ph * 40, 12 + ph * 12, 8 + ph * 6, { fill: '#ffffff', stroke: 'none' });
        c.globalAlpha = 1;
      }
      p.rect(-50, -97, 64, 16, { fill: '#fff8e8', lw: 1.8 }, 2);
      textTiny(c, '堀田電力', -18, -89, INK, 15);
      break;
    }
    // ザウルスパーク：首の長い恐竜（像）。段階で小さい恐竜が増え、看板がつく
    case 'dino': {
      const dino = (x: number, s: number) => {
        c.save();
        c.translate(x, 0);
        c.scale(s, s);
        p.ellipse(0, -22, 30, 16, { fill: '#7fb56a', lw: 2.4 });
        p.poly([18, -30, 34, -70, 40, -96, 52, -98, 54, -90, 44, -86, 32, -40, 26, -24], { fill: '#7fb56a', lw: 2.4 });
        p.poly([-26, -20, -60, -10, -28, -10], { fill: '#7fb56a', lw: 2.2 });
        for (const lx of [-16, -4, 10, 20]) p.rect(lx - 4, -12, 8, 12, { fill: '#6aa357', lw: 2 }, 2);
        p.circle(48, -93, 1.8, { fill: '#2a2a2a', stroke: 'none' });
        c.restore();
      };
      dino(0, 1);
      if (tr >= 1) dino(-50, 0.55);
      if (tr >= 3) dino(54, 0.5);
      if (tr >= 2) {
        p.rect(-54, -65, 68, 16, { fill: '#fff8e8', lw: 1.8 }, 2);
        textTiny(c, 'ザウルス', -20, -57, INK, 15);
      }
      break;
    }
    // 天然水：水のタンク（段階で数が増える）
    case 'water': {
      for (let i = 0; i <= Math.min(2, tr); i++) {
        const x = -i * 22;
        p.rect(x - 13, -52, 26, 50, { fill: '#cfeaf5', lw: 2.2 }, 6);
        p.ellipse(x, -52, 13, 4, { fill: '#e8f6fb', lw: 2 });
        p.line(x - 13, -30, x + 13, -30, { stroke: '#6aa6d8', lw: 2 });
      }
      textTiny(c, '天然水', 0, -40, '#3f6fb0', 15);
      break;
    }
    // 民宿ほった：地底人むけ（入口が低い）。のれんは紫
    case 'inn': {
      const w = 50 + tr * 8;
      p.rect(-w / 2, -34, w, 32, { fill: '#e7dcf0', lw: 2.2 });
      p.poly([-w / 2 - 6, -34, 0, -56 - tr * 3, w / 2 + 6, -34], { fill: '#6a5a8a', lw: 2.2 });
      p.rect(-9, -22, 18, 20, { fill: '#8a6ab0', lw: 1.8 }, 2);
      p.rect(-40, -75 - tr * 3, 80, 16, { fill: '#fff8e8', lw: 1.8 }, 2);
      textTiny(c, '民宿ほった', 0, -67 - tr * 3, INK, 15);
      break;
    }
    // まんじゅう工場：のこぎり屋根と煙突（湯気が出る）
    case 'manju': {
      const n = 2 + Math.min(2, tr);
      for (let i = 0; i < n; i++) p.poly([-30 + i * 18, -30, -30 + i * 18, -46, -12 + i * 18, -30], { fill: '#d9c9b0', lw: 2 });
      p.rect(-32, -30, 18 * n + 4, 28, { fill: '#efe4cf', lw: 2.2 });
      p.rect(-38, -70, 10, 66, { fill: '#b9b3a6', lw: 2 });
      const ph = (t * 0.5) % 1;
      c.globalAlpha = 0.75 * (1 - ph);
      p.ellipse(-33, -78 - ph * 34, 8 + ph * 10, 6 + ph * 6, { fill: '#ffffff', stroke: 'none' });
      c.globalAlpha = 1;
      p.circle(-4 + 9 * n, -16, 7, { fill: '#f3e3c2', lw: 1.8 });
      textTiny(c, 'まんじゅう', -14 + 9 * n, -38, INK, 15);
      break;
    }
    // ブラジル支店：小さな事務所とヤシの木
    case 'brazil': {
      const h = 34 + tr * 10;
      p.rect(-18, -h, 30, h - 2, { fill: '#f6efe0', lw: 2.2 });
      for (let i = 0; i < 1 + tr; i++) p.rect(-12, -h + 6 + i * 10, 18, 6, { fill: '#cfeaf5', lw: 1.2 }, 1);
      p.line(22, -2, 26, -54, { stroke: '#9a6a3c', lw: 4 });
      for (const a of [-2.6, -1.9, -1.2, -0.5]) p.line(26, -54, 26 + Math.cos(a) * 22, -54 + Math.sin(a) * 10 + 8, { stroke: '#5aa36b', lw: 4 });
      p.rect(-50, -h - 17, 94, 16, { fill: '#5aa36b', lw: 1.8 }, 2);
      textTiny(c, 'ブラジル支店', -3, -h - 9, '#fff8a0', 15);
      break;
    }
    // 遊覧気球（M6）：しま模様の気球が ゆっくり上下する。段階で数が増える
    case 'balloon': {
      const cols = ['#e25b45', '#f2c94c', '#4f86c6'];
      for (let i = 0; i <= Math.min(2, tr); i++) {
        const x = -i * 34 + (i ? 10 : 0);
        const y = -58 + Math.sin(t * 1.2 + i * 2) * 4 - i * 6;
        const s = i ? 0.7 : 1;
        p.ellipse(x, y, 22 * s, 26 * s, { fill: cols[i], lw: 2.2 });
        p.line(x, y - 26 * s, x, y + 26 * s, { stroke: '#fff8e8', lw: 3 * s });
        p.line(x - 12 * s, y + 20 * s, x - 6 * s, y + 38 * s, { lw: 1.4 });
        p.line(x + 12 * s, y + 20 * s, x + 6 * s, y + 38 * s, { lw: 1.4 });
        p.rect(x - 8 * s, y + 36 * s, 16 * s, 10 * s, { fill: '#c08a55', lw: 1.8 }, 2);
      }
      textTiny(c, '遊覧気球', 0, -4, INK, 15);
      break;
    }
    // 衛星放送（M6）：パネルを広げた人工衛星と、パラボラ。段階でパネルが長くなる
    case 'eisei': {
      const y = -48 + Math.sin(t * 0.8) * 2;
      const w = 22 + tr * 8;
      p.rect(-w - 14, y - 7, w, 14, { fill: '#3f6fb0', lw: 2 }, 1);
      p.rect(14, y - 7, w, 14, { fill: '#3f6fb0', lw: 2 }, 1);
      for (let i = 1; i < 4; i++) {
        p.line(-w - 14 + (w * i) / 4, y - 7, -w - 14 + (w * i) / 4, y + 7, { stroke: '#9fc4ee', lw: 1 });
        p.line(14 + (w * i) / 4, y - 7, 14 + (w * i) / 4, y + 7, { stroke: '#9fc4ee', lw: 1 });
      }
      p.rect(-14, y - 14, 28, 28, { fill: '#e8c860', lw: 2.2 }, 3);
      p.ellipse(0, y + 22, 12, 5, { fill: '#f4f4f4', lw: 1.8 });
      p.line(0, y + 14, 0, y + 22, { lw: 1.6 });
      p.circle(0, y, 4, { fill: '#d9534a', stroke: 'none' });
      textTiny(c, 'BSほった', 0, -6, '#fff8e8', 13);
      break;
    }
  }
}

/** 庭の立て札：深い地層の設備への道しるべ（建てた設備の数だけ板が増える。上から浅い順） */
function drawSignpost(p: Pen, gy: number, g: Record<FacilityId, number>, bump: (id: FacilityId) => number) {
  const c = p.ctx;
  const built = DEEP.filter((id) => g[id] > 0);
  const x = FACILITY_X.dino;
  const topY = gy - 30 - built.length * 17;
  p.line(x, gy - 4, x, topY - 6, { stroke: C.woodDark, lw: 3.5 });
  built.forEach((id, i) => {
    const y = topY + 8 + i * 17 + bump(id);
    p.poly([x - 44, y - 7, x + 38, y - 7, x + 46, y, x + 38, y + 7, x - 44, y + 7], { fill: '#f6ead0', lw: 1.8 });
    textTiny(c, `↓ ${DEEP_SHORT[id]}`, x, y + 0.5, INK, 9.5);
  });
}

function textTiny(c: CanvasRenderingContext2D, s: string, x: number, y: number, col = INK, size = 10) {
  c.font = `600 ${size}px "Klee One", sans-serif`;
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
