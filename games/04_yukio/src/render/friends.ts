// 前の作品の人たち（はにわ・堀田さん・ポチ）の絵。games/03_haniwa/src/render/chars.ts を写したもの（形と色は そのまま）
// 雪の下から掘りあてたときの ふきだしに出す。
// --- ここから下は はにわの元のコメント ---
// はにわと見張りの絵（すべてコードで描く）
// はにわは いつも正面を向いている（無表情。穴が3つ）。見張りは横向きで、前（+x）を向いて描き、ふり向きは左右反転で表す
/** はにわの見張りの名前（元のファイルの型をそのまま置く） */
export type WatcherId = 'keibi' | 'seiso' | 'gakugei' | 'omawari' | 'karasu' | 'obaachan' | 'sato' | 'pochi' | 'horita' | 'tanuki' | 'toshiko';
import { INK, type Pen } from './pen';

export const CLAY = '#c67b4e';
const CLAY_D = '#93532f';
const HOLE = '#3a2016';

/**
 * はにわの格好（M0.1）。腕は「肩からの角度」と「ひじの曲がり」で決める
 *   la/ra：左腕・右腕の角度（真下が 0、外へ開くほど大きい。π で真上、それより大きいと頭の向こうへ）
 *   le/re：ひじの曲がり（前腕が上腕からさらに回る角度）
 *   tilt：体の傾き / hop：はねている高さ
 */
export interface Flail {
  la: number;
  le: number;
  ra: number;
  re: number;
  tilt: number;
  hop: number;
}

/**
 * じたばた歩き。ph：歩きの位相（歩いた距離で進む）、amp：じたばたの大きさ（0〜1。速いほど大きい）
 * 腕・ひじ・傾き・はねは、それぞれ周期をずらして動く。だから同じ格好はめったに出ない（部品の組み合わせ）
 * 指をはなした瞬間の ph と amp で格好が止まり、その格好のまま固まる
 */
export function flailAt(ph: number, amp: number): Flail {
  const t = ph * Math.PI * 2;
  return {
    la: 0.3 + amp * (1.25 + 1.2 * Math.sin(t)),
    le: amp * 1.4 * Math.sin(1.7 * t + 1),
    ra: 0.3 + amp * (1.25 + 1.2 * Math.sin(1.31 * t + 2.1)),
    re: amp * 1.4 * Math.sin(2.3 * t + 0.5),
    tilt: amp * 0.22 * Math.sin(0.83 * t + 0.7),
    hop: amp * 9 * Math.abs(Math.sin(1.9 * t)),
  };
}

/** 決まった格好（タイトルの なかま・結果の印）：片手を上げた「踊るはにわ」 */
export const ODORI: Flail = { la: 1.3, le: 0.7, ra: 2.5, re: -0.7, tilt: 0, hop: 0 };

const UPPER = 17;
const FORE = 17;

/** 腕の点（肩・ひじ・手）。side：-1 = 左、1 = 右 */
function armPts(side: number, a: number, e: number): number[] {
  const sx = side * 20;
  const sy = -54;
  const ex = sx + side * Math.sin(a) * UPPER;
  const ey = sy + Math.cos(a) * UPPER;
  const hx = ex + side * Math.sin(a + e) * FORE;
  const hy = ey + Math.cos(a + e) * FORE;
  return [sx, sy, ex, ey, hx, hy];
}

/**
 * はにわ。(x, y) は足もと。rot は体の傾き（ラジアン。じたばたの傾きに足す）。sweat：汗（見つかったとき）
 */
export function drawHaniwa(pen: Pen, x: number, y: number, o: { fl: Flail; rot?: number; scale?: number; sweat?: number }) {
  const c = pen.ctx;
  const fl = o.fl;
  c.save();
  c.translate(x, y);
  const k = o.scale ?? 1;
  c.scale(k, k);
  // 影（はねても地面に残る）
  c.fillStyle = 'rgba(0,0,0,0.25)';
  c.beginPath();
  c.ellipse(0, 2, 26 - fl.hop * 0.6, 5, 0, 0, Math.PI * 2);
  c.fill();
  c.translate(0, -fl.hop);
  c.rotate((o.rot ?? 0) + fl.tilt);
  const L = armPts(-1, fl.la, fl.le);
  const R = armPts(1, fl.ra, fl.re);
  // すそ（台）と体
  pen.poly([-24, 0, 24, 0, 21, -16, -21, -16], { fill: CLAY_D, lw: 2.5 });
  pen.rect(-20, -98, 40, 84, { fill: CLAY, lw: 2.5 }, 19);
  // みずら（耳の横の髪の輪）
  pen.ellipse(-23, -72, 5, 9, { fill: CLAY, lw: 2.2 });
  pen.ellipse(23, -72, 5, 9, { fill: CLAY, lw: 2.2 });
  // 帯と、すそのすじ
  pen.line(-19, -42, 19, -42, { stroke: CLAY_D, lw: 2 });
  pen.line(-18, -8, 18, -8, { stroke: INK, lw: 1.5 });
  // 顔：穴が3つ（いつも同じ。無表情）
  pen.ellipse(-8, -79, 4.2, 5.8, { fill: HOLE, lw: 1.5 });
  pen.ellipse(8, -79, 4.2, 5.8, { fill: HOLE, lw: 1.5 });
  pen.ellipse(0, -63, 5, 4, { fill: HOLE, lw: 1.5 });
  // 腕（ふちを先に、中を後に。体の前に描く）
  for (const a of [L, R]) {
    pen.poly(a, { stroke: INK, lw: 12 }, false);
    pen.poly(a, { stroke: CLAY, lw: 7.5, amp: 0.6 }, false);
  }
  // 汗
  if (o.sweat && o.sweat > 0) {
    c.globalAlpha = Math.min(1, o.sweat * 2);
    const dy = (1 - o.sweat) * 10;
    pen.poly([27, -92 + dy, 23, -82 + dy, 27, -78 + dy, 31, -82 + dy], { fill: '#bfe3ff', lw: 1.5 });
    c.globalAlpha = 1;
  }
  c.restore();
}

/** 見張りの目の高さ（足もとから。見ている光の出どころ） */
export function eyeY(id: WatcherId): number {
  switch (id) {
    case 'pochi':
      return -22 * POCHI_K;
    case 'karasu':
      return -72;
    case 'tanuki':
      return -64;
    case 'obaachan':
      return -90;
    case 'horita':
    case 'toshiko':
    case 'sato':
      return -61 * FOLK_K;
    default:
      return -106;
  }
}

/** 見張りのおおよその高さ（ふきだしの位置） */
export function topY(id: WatcherId): number {
  return eyeY(id) - 26;
}

interface Human {
  body: string;
  hat?: 'cap' | 'police' | 'bandana' | 'bun';
  item?: 'light' | 'mop' | 'cane' | 'board';
  glasses?: boolean;
  short?: boolean;
}
const HUMANS: Partial<Record<WatcherId, Human>> = {
  keibi: { body: '#2b3a67', hat: 'cap', item: 'light' },
  seiso: { body: '#4f7d5c', hat: 'bandana', item: 'mop' },
  omawari: { body: '#30508e', hat: 'police', item: 'light' },
  obaachan: { body: '#b86a58', hat: 'bun', item: 'cane', short: true }, // トシ子さん（むらさきのカーディガン）と見分けがつく色
  gakugei: { body: '#8a6a4a', item: 'board', glasses: true },
};

/**
 * 見張り。(x, y) は足もと。face：1 = 前（右）を向いている、-1 = はにわ（左）を向いている。途中の値はふり向いている途中
 * walk：歩きのゆれ（0〜1 の位相）
 */
export function drawWatcher(pen: Pen, id: WatcherId, x: number, y: number, face: number, walk: number) {
  const c = pen.ctx;
  c.save();
  c.translate(x, y);
  // 影
  c.fillStyle = 'rgba(0,0,0,0.25)';
  c.beginPath();
  c.ellipse(0, 2, id === 'pochi' ? 30 : 20, 5, 0, 0, Math.PI * 2);
  c.fill();
  // ふり向き：横につぶして反転する（0 のとき真横から見て細くなる）
  const f = Math.abs(face) < 0.12 ? 0.12 * Math.sign(face || 1) : face;
  c.scale(f, 1);
  const sw = Math.sin(walk * Math.PI * 2);
  const h = HUMANS[id];
  if (h) drawHuman(pen, h, sw);
  else if (id === 'pochi') drawPochi(pen, sw);
  else if (id === 'horita' || id === 'toshiko' || id === 'sato') drawFolk(pen, id, sw);
  else if (id === 'karasu') drawCrow(pen);
  else drawTanuki(pen, sw);
  c.restore();
}

function drawHuman(pen: Pen, h: Human, sw: number) {
  const c = pen.ctx;
  c.save();
  if (h.short) c.scale(0.85, 0.85);
  const skin = '#e9c6a1';
  // 足
  pen.line(-4, -48, -6 - sw * 6, 0, { stroke: INK, lw: 7 });
  pen.line(4, -48, 6 + sw * 6, 0, { stroke: INK, lw: 7 });
  pen.line(-4, -48, -6 - sw * 6, 0, { stroke: '#2a2a34', lw: 4.5 });
  pen.line(4, -48, 6 + sw * 6, 0, { stroke: '#2a2a34', lw: 4.5 });
  // 道具（体のうしろに来るもの）
  if (h.item === 'mop') {
    pen.line(18, -78, 30, 0, { stroke: '#8a6a3a', lw: 3 });
    pen.rect(20, -6, 22, 8, { fill: '#d8d2c0', lw: 2 }, 3);
  }
  if (h.item === 'cane') pen.line(16, -60, 22, 0, { stroke: '#6a4a2a', lw: 3 });
  // 体
  pen.rect(-14, -94, 28, 50, { fill: h.body, lw: 2.5 }, 9);
  // 頭
  pen.circle(2, -106, 13, { fill: skin, lw: 2.5 });
  pen.dot(9, -107, 1.9);
  if (h.glasses) pen.circle(9, -107, 4.2, { stroke: INK, lw: 1.6 });
  // 帽子・髪
  if (h.hat === 'cap') {
    pen.ellipse(1, -114, 14, 7, { fill: h.body, lw: 2.2 }, 0, Math.PI, Math.PI * 2);
    pen.line(6, -114, 20, -113, { stroke: INK, lw: 3 });
  } else if (h.hat === 'police') {
    pen.rect(-12, -126, 26, 12, { fill: '#23386a', lw: 2.2 }, 3);
    pen.line(4, -114, 20, -113, { stroke: INK, lw: 3 });
    pen.dot(2, -120, 2.2, '#f2c24a');
  } else if (h.hat === 'bandana') {
    pen.ellipse(2, -112, 13, 8, { fill: '#e8e0c8', lw: 2 }, 0, Math.PI, Math.PI * 2);
  } else if (h.hat === 'bun') {
    pen.ellipse(2, -112, 13, 7, { fill: '#e6e6ee', lw: 2 }, 0, Math.PI, Math.PI * 2);
    pen.circle(-10, -116, 6, { fill: '#e6e6ee', lw: 2 });
  } else {
    pen.ellipse(2, -113, 13, 6, { fill: '#4a3a2a', lw: 2 }, 0, Math.PI, Math.PI * 2);
  }
  // 腕と手の道具
  pen.line(2, -86, 14, -64, { stroke: INK, lw: 7 });
  pen.line(2, -86, 14, -64, { stroke: h.body, lw: 4 });
  pen.circle(15, -62, 3.5, { fill: skin, lw: 1.5 });
  if (h.item === 'light') pen.rect(15, -66, 14, 7, { fill: '#c9ccd6', lw: 2 }, 2);
  if (h.item === 'board') pen.rect(12, -78, 13, 18, { fill: '#f0e6cc', lw: 2 }, 2);
  c.restore();
}

/**
 * 堀田さんちのポチ（1本目 games/01_horita-ana/src/render/chars.ts の drawPochi と同じ形・色。赤いバンダナ）
 * 堀田さんでは左を向いて描いていたので、反転して前（+x）を向かせ、見張りの大きさに拡大する
 */
const POCHI_K = 2.3;
function drawPochi(pen: Pen, sw: number) {
  const c = pen.ctx;
  const dog = '#d9a05b';
  const light = '#fbefdc';
  const K = POCHI_K;
  const st = (fill: string, lw: number) => ({ fill, lw: (lw / K) * 1.2, amp: 0.45 });
  c.save();
  c.scale(-K, K);
  const k = sw;
  // しっぽ（歩くとゆれる）
  pen.ellipse(13, -19 - k, 5, 5, st(dog, 2), 0, -Math.PI * 0.2, Math.PI * 1.4);
  // 後ろ足
  pen.rect(5 + k, -7, 5, 7, st(dog, 1.8), 2);
  // 体
  pen.ellipse(2, -12, 14, 8, st(dog, 2.2));
  pen.ellipse(-4, -9, 6, 4, { fill: light, stroke: 'none', amp: 0.4 });
  // 前足（歩く）
  pen.rect(-12, -8 + k * 2, 5, 8 - k * 2, st(dog, 1.8), 2);
  pen.rect(-6, -8 - k * 2, 5, 8 + k * 2, st(dog, 1.8), 2);
  // 頭
  const hx = -14;
  const hy = -21;
  pen.poly([hx - 6, hy - 4, hx - 4, hy - 14, hx + 1, hy - 6], st(dog, 1.8));
  pen.poly([hx + 2, hy - 6, hx + 6, hy - 14, hx + 8, hy - 3], st(dog, 1.8));
  pen.circle(hx, hy, 8.5, st(dog, 2.2));
  pen.ellipse(hx - 5, hy + 3, 5, 4, st(light, 1.6));
  pen.dot(hx - 9, hy + 2, 1.6 / K * 1.4);
  pen.dot(hx - 2, hy - 1, 1.5 / K * 1.4);
  // バンダナ（堀田さんで Lv が上がると巻く、赤いバンダナ）
  pen.poly([hx - 4, hy + 8, hx + 8, hy + 6, hx + 2, hy + 12], st('#e25b45', 1.5));
  c.restore();
}

/**
 * 堀田さんちの人たち（1本目 games/01_horita-ana/src/render/chars.ts の drawHorita・drawToshiko・drawSato と同じ形・色。M0.3）
 * 1本目では、堀田さんは全身、トシ子さんと佐藤さんは窓や塀から上だけだったので、同じ顔と服で全身にする。
 * 見張りの大きさに FOLK_K 倍する。顔は少し前（+x）に寄せて、どちらを向いているか分かるようにする
 */
const FOLK_K = 1.55;
function drawFolk(pen: Pen, id: 'horita' | 'toshiko' | 'sato', sw: number) {
  const c = pen.ctx;
  const K = FOLK_K;
  const skin = '#f4c9a0';
  const grey = '#c9c4bd';
  const st = (fill: string, lw: number) => ({ fill, lw: (lw / K) * 1.15, amp: 0.5 });
  const ln = (stroke: string, lw: number) => ({ stroke, lw: (lw / K) * 1.15, amp: 0.5 });
  c.save();
  c.scale(K, K);
  const k = sw * 3;
  const hy = -62;
  const fx = 3; // 顔を前に寄せる
  if (id === 'horita') {
    // スコップ（散歩でも持っている）
    pen.line(17, -40, 25, 0, ln('#9a6a3c', 3));
    pen.poly([20, -4, 30, -4, 29, 4, 21, 4], st('#b8c0c8', 1.6));
    // 足（作業ズボン）
    pen.rect(-12 - k, -20, 9, 20, st('#8c8a5a', 2), 2);
    pen.rect(3 + k, -20, 9, 20, st('#8c8a5a', 2), 2);
    pen.ellipse(-8 - k, -1, 7, 3.5, st('#5a4a3a', 2));
    pen.ellipse(8 + k, -1, 7, 3.5, st('#5a4a3a', 2));
    // ランニングシャツ
    pen.rect(-15, -48, 30, 30, st('#fdfaf2', 2.5), 8);
    pen.line(-8, -46, -6, -38, ln(INK, 1.6));
    pen.line(8, -46, 6, -38, ln(INK, 1.6));
    // 腕（スコップを持つ）
    pen.line(13, -42, 17, -32, ln(skin, 6));
    pen.circle(17, -31, 4, st(skin, 1.8));
    // 首のタオル
    pen.ellipse(0, -48, 13, 5, st('#ffffff', 2));
    pen.line(-9, -47, 9, -47, ln('#6aa6d8', 1.5));
    // 頭
    pen.circle(-13 + fx, hy + 1, 3.5, st(skin, 2));
    pen.circle(0 + fx, hy, 13, st(skin, 2.5));
    pen.ellipse(-11 + fx, hy - 2, 3, 5, { fill: grey, stroke: 'none' });
    // 目と口ひげ（いつも真顔）
    pen.dot(-2 + fx, hy + 1, 1.7 / K * 1.3);
    pen.dot(7 + fx, hy + 1, 1.7 / K * 1.3);
    pen.line(-2 + fx, hy + 6.5, 8 + fx, hy + 6.5, ln('#8a8580', 2.6));
    // 麦わら帽子
    pen.ellipse(fx, hy - 8, 21, 5, st('#e9c46a', 2.2));
    pen.ellipse(fx, hy - 13, 11, 8, st('#e9c46a', 2.2), 0, Math.PI, Math.PI * 2);
    pen.rect(-11 + fx, hy - 12, 22, 4, st('#d9534a', 1.5));
  } else if (id === 'toshiko') {
    // 足とスカート
    pen.line(-5, -16, -6 - k, -1, ln(INK, 6));
    pen.line(5, -16, 6 + k, -1, ln(INK, 6));
    pen.line(-5, -16, -6 - k, -1, ln(skin, 3.5));
    pen.line(5, -16, 6 + k, -1, ln(skin, 3.5));
    pen.ellipse(-7 - k, -1, 5, 2.6, st('#5a4a3a', 1.6));
    pen.ellipse(7 + k, -1, 5, 2.6, st('#5a4a3a', 1.6));
    pen.poly([-12, -34, 12, -34, 15, -14, -15, -14], st('#5f6b7a', 2));
    // カーディガン
    pen.rect(-14, -50, 28, 20, st('#9b8ac4', 2.4), 7);
    pen.line(0, -48, 0, -32, ln(INK, 1.2));
    // 湯のみ（夜の田んぼにも持ってきた）
    pen.line(10, -46, 15, -38, ln('#9b8ac4', 5));
    pen.rect(13, -44, 9, 10, st('#7aa86a', 1.8), 2);
    // 頭（おだんご・白髪・めがね）
    pen.circle(-4 + fx, hy - 14, 7, st(grey, 2));
    pen.circle(fx, hy, 13, st(skin, 2.2));
    pen.ellipse(fx, hy - 7, 13.5, 7, st(grey, 2), 0, Math.PI, Math.PI * 2);
    pen.circle(-1 + fx, hy + 1, 4, ln(INK, 1.4));
    pen.circle(8 + fx, hy + 1, 4, ln(INK, 1.4));
    pen.dot(-1 + fx, hy + 1, 1.2 / K * 1.3);
    pen.dot(8 + fx, hy + 1, 1.2 / K * 1.3);
    pen.ellipse(4 + fx, hy + 8, 2.6, 0.8, st('#b5594a', 1.2));
  } else {
    // 佐藤さん：足（スラックス）
    pen.rect(-11 - k, -20, 8, 20, st('#6b6a72', 2), 2);
    pen.rect(3 + k, -20, 8, 20, st('#6b6a72', 2), 2);
    pen.ellipse(-7 - k, -1, 6.5, 3.2, st('#3a3030', 2));
    pen.ellipse(7 + k, -1, 6.5, 3.2, st('#3a3030', 2));
    // ポロシャツ
    pen.rect(-15, -48, 30, 30, st('#7cb87a', 2.5), 8);
    pen.poly([-6, -48, 0, -41, 6, -48], st('#fdfaf2', 1.6));
    // 紙袋（なにか買ってきた）
    pen.line(12, -42, 16, -30, ln('#7cb87a', 5));
    pen.rect(12, -32, 13, 15, st('#c9a46a', 1.8), 1);
    // 頭（うすい髪・にこにこ目）
    pen.circle(fx, hy, 14, st(skin, 2.2));
    for (let i = -2; i <= 2; i++) pen.line(-10 + fx, hy - 9 + i * 2, 10 + fx, hy - 11 + i * 2, ln(INK, 1));
    pen.ellipse(-1 + fx, hy + 1, 3, 2.4, ln(INK, 1.6), 0, Math.PI * 1.1, Math.PI * 1.9);
    pen.ellipse(8 + fx, hy + 1, 3, 2.4, ln(INK, 1.6), 0, Math.PI * 1.1, Math.PI * 1.9);
    pen.ellipse(4 + fx, hy + 8, 4, 1.4, st('#b5594a', 1.4), 0, 0, Math.PI);
  }
  c.restore();
}

function drawCrow(pen: Pen) {
  // 杭の上にとまっている
  pen.rect(-5, -54, 10, 54, { fill: '#7a5a3a', lw: 2 }, 2);
  pen.poly([-16, -60, -4, -70, 10, -66, 6, -56], { fill: '#1c1c24', lw: 2 });
  pen.circle(10, -72, 8, { fill: '#1c1c24', lw: 2 });
  pen.poly([16, -75, 25, -72, 16, -69], { fill: '#3a3a44', lw: 1.5 });
  pen.dot(12, -74, 1.6, '#f4f0e0');
}

function drawTanuki(pen: Pen, sw: number) {
  const col = '#8a7560';
  pen.ellipse(-18, -26 - sw * 2, 9, 16, { fill: '#6a5848', lw: 2 }, -0.6);
  pen.line(-4, -12, -6, 0, { stroke: INK, lw: 5 });
  pen.line(6, -12, 8, 0, { stroke: INK, lw: 5 });
  pen.ellipse(0, -30, 18, 22, { fill: col, lw: 2.5 });
  pen.ellipse(3, -26, 10, 14, { fill: '#d8c8a8', lw: 1.5 });
  pen.circle(3, -62, 14, { fill: col, lw: 2.5 });
  pen.ellipse(8, -63, 8, 5, { fill: '#3a2c22', lw: 1 });
  pen.dot(10, -64, 1.8, '#f4f0e0');
  pen.poly([-8, -72, -6, -80, 0, -74], { fill: col, lw: 2 });
}
