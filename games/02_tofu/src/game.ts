// 画面・入力・演出。ルールは logic.ts、数値は balance.ts
// 手応え（ぷるん、ぎゅっ、ポキッ、音、揺れ、ヒットストップ）は最初の版から入れる（docs/lessons.md）
import { Sfx } from './audio';
import { BAL, type UpgradeKind, UPGRADE_KINDS, hardenG, shapeMax, startHv, upgradeCost } from './balance';
import { MATERIALS, MATERIAL_BY_ID, UPGRADE_INFO, materialAtOrBelow } from './data/materials';
import { hvText, num, times } from './format';
import { type GameEvent, type State, buy, canBuy, drain, foeOf, newState, press, startRun, step } from './logic';
import { INK, Pen, paperPattern } from './render/pen';
import { FOE_SIZE, type Face, drawFoe, drawTofu } from './render/tofu';
import { clearSave, load, loadPref, save, savePref } from './save';

const W = 390;
const FONT = '"Klee One", "Hiragino Maru Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
const AMBER = '#f2b544';
const CREAM = '#fbf6e9';
const WALL = '#dfeee6';
const TABLE = '#c99a62';
const LOG_MIN = Math.log10(0.001);
const LOG_MAX = Math.log10(20000);

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const ease = (k: number) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  col: string;
  r: number;
  g?: number;
}
interface Pop {
  x: number;
  y: number;
  text: string;
  col: string;
  size: number;
  life: number;
  max: number;
}
interface Btn {
  x: number;
  y: number;
  w: number;
  h: number;
  fn: () => void;
}

type Screen = 'title' | 'fight' | 'result' | 'kitchen';

export class Game {
  private ctx: CanvasRenderingContext2D;
  private pen: Pen;
  private paper: CanvasPattern | null;
  private sfx = new Sfx();
  private s: State;
  private hasSave: boolean;
  private screen: Screen = 'title';
  private dpr = 1;
  private scale = 1;
  private H = 760;
  private time = 0;
  private btns: Btn[] = [];

  // 演出
  private particles: Particle[] = [];
  private pops: Pop[] = [];
  private banner: { title: string; sub: string; col: string; life: number } | null = null;
  private shake = 0;
  private flash = 0;
  private stop = 0; // ヒットストップ（当たった瞬間に一瞬止める）
  private sy = 1; // 豆腐の縦の伸び縮み（ばね）
  private syV = 0;
  private braceT = 0; // ぎゅっ、の残り時間
  private faceT = 0;
  private face: Face = 'calm';
  private hvShown = BAL.startHv; // 表示用の硬さ（追いかけて増える）
  private hvPop = 0;
  private foeBreak: { id: string; x: number; y: number; t: number } | null = null;
  private crumbleT = 0; // 崩れてから結果が出るまで
  private resultT = 0;
  private lastTick = -1;
  private buyStreak = 0;
  private lastBuyT = -9;
  private cardBump: Partial<Record<UpgradeKind, number>> = {};
  private kitchenLine = '';

  constructor(private cv: HTMLCanvasElement) {
    this.ctx = cv.getContext('2d')!;
    this.pen = new Pen(this.ctx);
    this.paper = paperPattern(this.ctx);
    const saved = load();
    this.hasSave = !!saved && saved.runs > 0;
    this.s = saved ?? newState((Math.random() * 1e9) | 0);
    this.sfx.muted = loadPref('muted') === '1';
    this.resize();
    window.addEventListener('resize', () => this.resize());
    cv.addEventListener('pointerdown', (e) => this.onPointer(e));
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.update(dt);
      this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------- レイアウト

  private resize() {
    const cssW = Math.min(window.innerWidth, 480);
    const cssH = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.cv.style.width = cssW + 'px';
    this.cv.style.height = cssH + 'px';
    this.cv.width = Math.round(cssW * this.dpr);
    this.cv.height = Math.round(cssH * this.dpr);
    this.scale = cssW / W;
    this.H = cssH / this.scale;
  }

  /** 豆腐の位置と大きさ（大きさの強化で、本当に大きくなる） */
  private get T() {
    const tableY = Math.round(this.H * 0.66);
    const lv = this.s.lv.size;
    const w = Math.min(150, 104 + lv * 5);
    const h = Math.min(104, 72 + lv * 3.5);
    return { x: 222, y: tableY - 6, w, h, tableY };
  }

  // ---------------------------------------------------------------- 入力

  private onPointer(e: PointerEvent) {
    e.preventDefault();
    this.sfx.unlock();
    const r = this.cv.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * this.H;
    for (let i = this.btns.length - 1; i >= 0; i--) {
      const b = this.btns[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        b.fn();
        return;
      }
    }
    if (this.screen === 'fight' && this.s.phase === 'fight') press(this.s);
  }

  // ---------------------------------------------------------------- 更新

  private update(dt: number) {
    this.time += dt;
    const s = this.s;
    if (this.stop > 0) {
      this.stop -= dt;
      return;
    }
    if (this.screen === 'fight') {
      if (s.phase === 'fight') step(s, dt);
      for (const e of drain(s)) this.onEvent(e);
      if (s.phase === 'over') {
        this.crumbleT -= dt;
        if (this.crumbleT <= 0) {
          this.screen = 'result';
          this.resultT = 0;
          this.lastTick = -1;
          save(s);
        }
      }
    } else for (const e of drain(s)) if (e.t === 'buy') this.onEvent(e);
    if (this.screen === 'result') this.resultT += dt;
    this.updateFx(dt);
  }

  private onEvent(e: GameEvent) {
    const s = this.s;
    const T = this.T;
    switch (e.t) {
      case 'enter': {
        const m = MATERIAL_BY_ID[foeOf(s).id];
        if (e.idx === 6 && s.farthest < 6) this.showBanner('台所に 来た', '相手が 金属に なる', '#7aa6c2');
        this.pops.push({ x: 230, y: T.tableY - 250, text: `VS ${m.name}`, col: INK, size: 20, life: 1.2, max: 1.2 });
        break;
      }
      case 'windup':
        this.sfx.whoosh(e.dur);
        break;
      case 'strike':
        break;
      case 'brace':
        if (e.ok) {
          this.braceT = 0.2;
          this.sfx.brace(true);
        } else {
          this.sfx.brace(false);
          this.pops.push({ x: T.x, y: T.y - T.h - 40, text: 'ふらっ', col: '#8a8478', size: 14, life: 0.5, max: 0.5 });
        }
        break;
      case 'hit': {
        this.sfx.hit(e.q, 1 + Math.min(0.5, Math.log10(s.hv / BAL.startHv) * 0.05));
        const top = T.y - T.h;
        if (e.q === 'just') {
          this.stop = 0.07;
          this.shake = 0.35;
          this.flash = 0.25;
          this.syV -= 9;
          this.setFace('shine', 0.5);
          this.pops.push({ x: T.x, y: top - 50, text: 'ジャスト！', col: '#e0702c', size: 28, life: 0.9, max: 0.9 });
        } else if (e.q === 'good') {
          this.shake = 0.2;
          this.syV -= 6;
          this.setFace('brace', 0.3);
          this.pops.push({ x: T.x, y: top - 46, text: 'うけた', col: '#4a7a9a', size: 20, life: 0.8, max: 0.8 });
        } else {
          this.shake = 0.5;
          this.syV -= 12;
          this.setFace('ouch', 0.5);
          this.pops.push({ x: T.x, y: top - 46, text: 'くらった', col: '#a04a3a', size: 20, life: 0.8, max: 0.8 });
        }
        this.pops.push({ x: T.x + 70, y: top - 16, text: `硬さ ${times(e.mult)}`, col: '#3b6b4a', size: e.q === 'just' ? 18 : 15, life: 1, max: 1 });
        this.hvPop = 1;
        // 水しぶき（固くなった分だけ、水が抜ける）
        const n = e.q === 'just' ? 26 : e.q === 'good' ? 16 : 10;
        for (let i = 0; i < n; i++)
          this.particles.push({ x: T.x + rnd(-T.w / 2, T.w / 2), y: top + rnd(0, T.h * 0.6), vx: rnd(-220, 220), vy: rnd(-380, -80), life: rnd(0.5, 0.9), max: 0.9, col: pickArr(['#bfe3f5', '#e6f6ff', '#9ccfe8']), r: rnd(2, 4.5), g: 900 });
        break;
      }
      case 'pass': {
        const m = MATERIAL_BY_ID[e.id];
        if (m && m.id !== foeOf(s).id) {
          this.sfx.pass();
          this.pops.push({ x: 200, y: T.tableY - 300, text: `${m.name}より 固くなった`, col: '#3b6b4a', size: 16, life: 1.4, max: 1.4 });
        }
        break;
      }
      case 'break': {
        const f = BAL.foes[e.idx];
        const pos = this.foePos(true);
        this.foeBreak = { id: f.id, x: pos.x, y: pos.y, t: 0 };
        this.sfx.snap();
        this.shake = 0.6;
        this.flash = 0.35;
        this.stop = 0.09;
        this.setFace('shine', 0.8);
        const m = MATERIAL_BY_ID[f.id];
        this.showBanner(`${m.name}が 折れた！`, `大豆 +${e.reward}`, '#e0702c');
        for (let i = 0; i < 30; i++)
          this.particles.push({ x: pos.x + rnd(-30, 30), y: pos.y + rnd(-30, 10), vx: rnd(-300, 300), vy: rnd(-420, -60), life: rnd(0.6, 1.1), max: 1.1, col: pickArr(['#fff3b0', AMBER, '#ffffff']), r: rnd(2, 4), g: 700 });
        break;
      }
      case 'over':
        this.crumbleT = e.r.cleared ? 1.4 : 1.6;
        if (!e.r.cleared) {
          this.sfx.crumble();
          this.setFace('crumble', 9);
          this.shake = 0.6;
          for (let i = 0; i < 40; i++)
            this.particles.push({ x: T.x + rnd(-T.w / 2, T.w / 2), y: T.y - rnd(0, T.h), vx: rnd(-160, 160), vy: rnd(-260, -40), life: rnd(0.8, 1.4), max: 1.4, col: pickArr([CREAM, '#e8e2d2', '#ffffff']), r: rnd(3, 7), g: 800 });
        }
        break;
      case 'buy': {
        this.buyStreak = this.time - this.lastBuyT < 1.5 ? this.buyStreak + 1 : 0;
        this.lastBuyT = this.time;
        this.sfx.buy(this.buyStreak);
        this.cardBump[e.kind] = 1;
        break;
      }
    }
  }

  private setFace(f: Face, t: number) {
    this.face = f;
    this.faceT = t;
  }

  private showBanner(title: string, sub: string, col: string) {
    this.banner = { title, sub, col, life: 1.6 };
  }

  private updateFx(dt: number) {
    for (const q of this.particles) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += (q.g ?? 600) * dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const q of this.pops) {
      q.life -= dt;
      q.y -= 30 * dt;
    }
    this.pops = this.pops.filter((q) => q.life > 0);
    if (this.banner && (this.banner.life -= dt) <= 0) this.banner = null;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.hvPop = Math.max(0, this.hvPop - dt * 3);
    this.braceT = Math.max(0, this.braceT - dt);
    if ((this.faceT -= dt) <= 0 && this.face !== 'crumble') this.face = 'calm';
    // 豆腐のばね（ぷるん）。ふんばっている間はつぶれた形をめざす
    const target = this.braceT > 0 ? 0.84 : 1;
    const k = 260;
    const damp = 9;
    this.syV += (target - this.sy) * k * dt - this.syV * damp * dt;
    this.sy = clamp(this.sy + this.syV * dt, 0.6, 1.3);
    // 硬さの数字は追いかけて増える
    this.hvShown += (this.s.hv - this.hvShown) * Math.min(1, dt * 8);
    if (this.foeBreak) {
      this.foeBreak.t += dt;
      if (this.foeBreak.t > 1) this.foeBreak = null;
    }
    for (const k2 of UPGRADE_KINDS) if (this.cardBump[k2]) this.cardBump[k2] = Math.max(0, this.cardBump[k2]! - dt * 3);
  }

  // ---------------------------------------------------------------- 画面の切りかえ

  private startFight() {
    if (this.s.phase !== 'fight') startRun(this.s);
    drain(this.s);
    this.screen = 'fight';
    this.hvShown = this.s.hv;
    this.face = 'calm';
    this.foeBreak = null;
    this.particles = [];
    this.pops = [];
    this.sy = 0.7;
    this.syV = 4;
    const m = MATERIAL_BY_ID[foeOf(this.s).id];
    this.pops.push({ x: 230, y: this.T.tableY - 250, text: `VS ${m.name}`, col: INK, size: 20, life: 1.2, max: 1.2 });
  }

  private share() {
    const r = this.s.last;
    if (!r) return;
    const m = materialAtOrBelow(r.hv);
    const text = `豆腐を鍛えたら「${m.name}」くらい固くなった。（硬さ ${hvText(r.hv)} HV）\n#豆腐最強をめざす`;
    const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
    if (nav.share) nav.share({ text }).catch(() => {});
    else window.open('https://x.com/intent/post?text=' + encodeURIComponent(text), '_blank');
  }

  // ---------------------------------------------------------------- 描画

  private draw() {
    const c = this.ctx;
    const H = this.H;
    c.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
    this.pen.begin(Math.floor(this.time * 4));
    this.btns = [];
    c.save();
    if (this.shake > 0) c.translate(rnd(-1, 1) * this.shake * 10, rnd(-1, 1) * this.shake * 10);
    this.drawRoom();
    if (this.screen === 'title') this.drawTitle();
    else if (this.screen === 'fight') this.drawFight();
    else if (this.screen === 'result') this.drawResult();
    else this.drawKitchen();
    c.restore();
    // 粒と文字は揺れの外
    for (const q of this.particles) {
      c.globalAlpha = clamp(q.life / q.max + 0.2, 0, 1);
      c.fillStyle = q.col;
      c.beginPath();
      c.arc(q.x, q.y, q.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    for (const q of this.pops) {
      const k = q.life / q.max;
      c.globalAlpha = clamp(k * 2, 0, 1);
      const sc = 1 + Math.max(0, k - 0.8) * 2;
      this.text(q.text, q.x, q.y, q.size * sc, q.col, 'center', CREAM);
    }
    c.globalAlpha = 1;
    if (this.banner) this.drawBanner();
    if (this.flash > 0) {
      c.fillStyle = `rgba(255,255,245,${this.flash * 0.7})`;
      c.fillRect(0, 0, W, H);
    }
    // 音のボタン
    this.smallButton(W - 64, 10, 54, 26, this.sfx.muted ? '音 OFF' : '音 ON', () => {
      this.sfx.setMuted(!this.sfx.muted);
      savePref('muted', this.sfx.muted ? '1' : '0');
    });
  }

  /** 部屋（壁とテーブル）。どの画面でも後ろに出す */
  private drawRoom() {
    const c = this.ctx;
    const p = this.pen;
    const H = this.H;
    const ty = this.T.tableY;
    c.fillStyle = WALL;
    c.fillRect(0, 0, W, H);
    // 壁のタイル
    c.strokeStyle = 'rgba(43,47,58,0.08)';
    c.lineWidth = 1;
    for (let y = 30; y < ty; y += 36) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(W, y);
      c.stroke();
    }
    for (let x = 18; x < W; x += 36) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, ty);
      c.stroke();
    }
    // テーブル
    c.fillStyle = TABLE;
    c.fillRect(0, ty, W, H - ty);
    p.line(-10, ty, W + 10, ty, { lw: 3 });
    c.strokeStyle = 'rgba(90,60,30,0.18)';
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.moveTo(0, ty + 20 + i * 34);
      c.bezierCurveTo(120, ty + 14 + i * 34, 260, ty + 30 + i * 34, W, ty + 22 + i * 34);
      c.stroke();
    }
    if (this.paper) {
      c.fillStyle = this.paper;
      c.fillRect(0, 0, W, H);
    }
  }

  // ---- タイトル
  private drawTitle() {
    const p = this.pen;
    const T = this.T;
    const H = this.H;
    p.rect(30, 90, W - 60, 120, { fill: CREAM, lw: 3 }, 14);
    this.text('豆腐、最強をめざす', W / 2, 136, 32, INK, 'center');
    this.text('〜 叩かれるほど 固くなる 〜', W / 2, 180, 15, '#6a6a6a', 'center');
    // まな板と豆腐
    p.rect(W / 2 - 90, T.y - 4, 180, 14, { fill: '#e8d3ad', lw: 2.4 }, 4);
    const wob = 1 + Math.sin(this.time * 3) * 0.03;
    drawTofu(p, { x: W / 2, y: T.y - 4, w: T.w, h: T.h, sy: wob * this.sy, hard: hardK(this.s.best || this.s.hv), cracks: 0, face: this.face, t: this.time });
    if (this.s.best > 0) this.text(`最高：${materialAtOrBelow(this.s.best).name}くらい（${hvText(this.s.best)}）`, W / 2, T.tableY + 40, 15, INK, 'center');
    this.button(W / 2 - 110, T.tableY + 70, 220, 60, this.hasSave ? 'つづきから' : 'はじめる', () => {
      this.sfx.unlock();
      this.hasSave = true;
      if (this.s.phase === 'over' && this.s.runs > 0) this.screen = 'kitchen';
      else this.startFight();
    });
    if (this.hasSave)
      this.smallButton(W / 2 - 60, T.tableY + 148, 120, 30, 'はじめから', () => {
        if (!confirm('はじめから やりなおしますか？（記録も消えます）')) return;
        clearSave();
        this.s = newState((Math.random() * 1e9) | 0);
        this.hasSave = false;
      });
    this.text('M0 試作版 ・ 音が出ます', W / 2, H - 24, 12, '#6a5a4a', 'center');
  }

  // ---- 戦い
  /** 相手の当たる面の位置（style と、いまの動きで決まる） */
  private foePos(atImpact = false): { x: number; y: number; rot: number } {
    const s = this.s;
    const T = this.T;
    const f = foeOf(s);
    const top = T.y - T.h - T.h * 0.22 * this.sy;
    const k = s.foeDur > 0 ? s.foeT / s.foeDur : 1;
    // 当たったところから、どれだけ離れているか（0 = 当たっている）
    let d = 150;
    switch (s.foePhase) {
      case 'enter':
        d = 150 + (1 - ease(k)) * 380;
        break;
      case 'rest':
        d = 150 + Math.sin(this.time * 3) * 6;
        break;
      case 'windup':
        // ふりかぶる（ゆっくり離れる）→ 最後の2割で一気に当たる
        d = k < 0.8 ? 150 + 60 * Math.sqrt(k / 0.8) : 210 * (1 - Math.pow((k - 0.8) / 0.2, 2));
        break;
      case 'impact':
        d = 0;
        break;
      case 'recover':
        d = 150 * ease(k);
        break;
      case 'broken':
        d = 0;
        break;
    }
    if (atImpact) d = 0;
    const sz = FOE_SIZE[f.id] ?? { w: 80, h: 50 };
    switch (f.style) {
      case 'bump':
        return { x: T.x + T.w / 2 + 2 + d * 0.55, y: T.y, rot: 0 };
      case 'poke':
        return { x: T.x + T.w / 2 - 14 + d * 0.5, y: T.y - T.h * 0.55 - d * 0.7, rot: 0 };
      case 'chop':
        return { x: T.x - 10, y: top + 4 - d, rot: 0 };
      default:
        return { x: T.x + (f.id === 'pan' ? 0 : 0), y: top + 2 - d, rot: 0 * sz.w };
    }
  }

  private drawFight() {
    const s = this.s;
    const p = this.pen;
    const c = this.ctx;
    const T = this.T;
    const H = this.H;
    // まな板
    p.rect(T.x - 100, T.y - 4, 200, 14, { fill: '#e8d3ad', lw: 2.4 }, 4);
    // 当たるタイミングの目印（ふりかぶっている間、輪がしぼんでいく）
    if (s.phase === 'fight' && s.foePhase === 'windup') {
      const k = clamp(s.foeT / s.foeDur, 0, 1);
      const r = 30 + (1 - k) * 90;
      c.save();
      c.globalAlpha = 0.25 + k * 0.5;
      p.ellipse(T.x, T.y - T.h * 0.5, r * 1.15, r, { stroke: k > 0.8 ? '#e0702c' : '#6a7a8a', lw: 3 });
      c.restore();
    }
    // 豆腐
    const crumble = s.phase === 'over' && !s.last?.cleared;
    const sink = crumble ? clamp(1 - this.crumbleT / 1.6, 0, 1) : 0;
    const cracks = Math.ceil((1 - s.shape / s.shapeMax) * 5 - 0.01);
    drawTofu(p, {
      x: T.x,
      y: T.y - 4,
      w: T.w * (1 + sink * 0.3),
      h: T.h,
      sy: this.sy * (1 - sink * 0.55),
      hard: hardK(this.hvShown),
      cracks: crumble ? 5 : cracks,
      face: this.braceT > 0 && this.face === 'calm' ? 'brace' : this.face,
      t: this.time,
    });
    // 相手
    if (s.phase === 'fight' && s.foePhase !== 'broken') {
      const pos = this.foePos();
      const f = foeOf(s);
      drawFoe(p, f.id, pos.x, pos.y, this.time, pos.rot);
      // 当たる瞬間の線
      if (s.foePhase === 'impact') {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + 0.3;
          p.line(pos.x + Math.cos(a) * 16, pos.y + Math.sin(a) * 16, pos.x + Math.cos(a) * 34, pos.y + Math.sin(a) * 34, { stroke: '#e0702c', lw: 3 });
        }
      }
    }
    if (this.foeBreak) {
      // 2つに割れて飛んでいく
      const b = this.foeBreak;
      const k = b.t;
      for (const side of [-1, 1]) {
        c.save();
        c.globalAlpha = clamp(1.4 - k * 1.4, 0, 1);
        c.beginPath();
        if (side < 0) c.rect(b.x - 300, b.y - 300, 300, 600);
        else c.rect(b.x, b.y - 300, 300, 600);
        c.clip();
        c.translate(side * k * 160, -k * 120 + k * k * 500);
        c.translate(b.x, b.y);
        c.rotate(side * k * 2.2);
        c.translate(-b.x, -b.y);
        drawFoe(p, b.id, b.x, b.y, this.time, 0);
        c.restore();
      }
    }
    // ---- 上：硬さ
    const curM = materialAtOrBelow(this.hvShown);
    p.rect(10, 8, 300, 74, { fill: CREAM, lw: 2.4 }, 10);
    this.text('硬さ', 24, 26, 13, '#6a6a6a');
    const sz = 30 + this.hvPop * 8;
    this.text(hvText(this.hvShown), 62, 46, sz, this.hvPop > 0.3 ? '#e0702c' : INK);
    this.text('HV', 62 + this.measure(hvText(this.hvShown), sz) + 6, 50, 13, '#6a6a6a');
    this.text(`${curM.name}くらい`, 24, 70, 13, '#3b6b4a');
    this.text(`大豆 ${num(s.beans)}`, 296, 70, 13, '#7a5a2a', 'right');
    // ---- 右：硬度計
    this.drawGauge(38, 100, T.tableY - 24, this.hvShown);
    // ---- 相手の名前と、あと何倍か
    if (s.phase === 'fight') {
      const f = foeOf(s);
      const m = MATERIAL_BY_ID[f.id];
      const need = f.hv / s.hv;
      p.rect(W - 206, 92, 196, 50, { fill: 'rgba(251,246,233,0.9)', lw: 2 }, 8);
      this.text(`${m.name}（${hvText(f.hv)}）`, W - 196, 108, 14, INK);
      this.text(need > 1 ? `折るまで あと ${times(need)}` : 'もう 折れる！', W - 196, 128, 13, need > 1 ? '#6a6a6a' : '#e0702c');
    }
    // ---- 下：かたち
    const by = H - 90;
    p.rect(10, by, W - 20, 78, { fill: CREAM, lw: 2.4 }, 10);
    this.text('かたち', 24, by + 20, 14, INK);
    const bw = W - 120;
    p.rect(86, by + 10, bw, 20, { fill: '#e8e2d2', lw: 2 }, 6);
    const k = s.shape / s.shapeMax;
    if (k > 0) p.rect(86, by + 10, Math.max(8, bw * k), 20, { fill: k < 0.3 ? '#e07a5f' : '#a8d5b0', lw: 2 }, 6);
    this.text(s.runs < 3 ? '当たる瞬間に 押して ふんばる（連打は きかない）' : `ジャスト ${s.counts.just} ・ うけた ${s.counts.good} ・ くらった ${s.counts.miss}`, W / 2, by + 52, 13, '#6a6a6a', 'center');
    // 最初の数回は、押す場所をはっきり見せる
    if (s.runs < 2 && s.phase === 'fight' && s.foePhase === 'windup' && s.foeT / s.foeDur > 0.6) this.text('いま！', T.x, T.y - T.h - 70, 22, '#e0702c', 'center', CREAM);
  }

  /** 硬度計（右の縦の目盛り。対数）。いまの硬さと、最高記録の旗 */
  private drawGauge(x: number, y0: number, y1: number, hv: number) {
    const p = this.pen;
    const c = this.ctx;
    const yOf = (v: number) => y1 - ((Math.log10(Math.max(v, 1e-6)) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * (y1 - y0);
    p.rect(x - 10, y0 - 6, 20, y1 - y0 + 12, { fill: '#f6f3ea', lw: 2.2 }, 10);
    const yy = clamp(yOf(hv), y0, y1);
    p.rect(x - 6, yy, 12, Math.max(2, y1 - yy + 2), { fill: '#7ab8d8', stroke: 'none' }, 6);
    // 目盛り（物の名前は、近くの物だけ）
    const cur = Math.log10(hv);
    c.save();
    let lastLabel = 1e9;
    for (const m of MATERIALS) {
      const my = yOf(m.hv);
      const passed = m.hv <= hv;
      p.line(x + 9, my, x + 14, my, { stroke: passed ? '#3b6b4a' : '#9a9a9a', lw: 1.6 });
      const dist = Math.log10(m.hv) - cur;
      if (dist > -0.8 && dist < 1.6 && lastLabel - my >= 13) {
        lastLabel = my;
        c.globalAlpha = dist < 0 ? 0.55 : 1;
        this.text(m.name.length > 7 ? m.name.slice(0, 7) + '…' : m.name, x + 18, my, 10, passed ? '#3b6b4a' : '#4a4a4a', 'left');
        c.globalAlpha = 1;
      }
    }
    c.restore();
    // 最高記録の旗
    if (this.s.best > 0) {
      const fy = clamp(yOf(this.s.best), y0, y1);
      p.line(x - 10, fy, x - 20, fy, { stroke: '#c0563a', lw: 2 });
      p.poly([x - 20, fy, x - 20, fy - 10, x - 30, fy - 5], { fill: '#e07a5f', lw: 1.6 });
    }
    // いまの位置（小さな豆腐）
    p.rect(x - 9, yy - 7, 18, 13, { fill: CREAM, lw: 2 }, 3);
  }

  // ---- 結果（硬度表）
  private drawResult() {
    const s = this.s;
    const r = s.last!;
    const p = this.pen;
    const c = this.ctx;
    const H = this.H;
    c.fillStyle = 'rgba(43,47,58,0.35)';
    c.fillRect(0, 0, W, H);
    p.rect(14, 46, W - 28, H - 66, { fill: CREAM, lw: 3 }, 14);
    const m = materialAtOrBelow(r.hv);
    this.text(r.dish, W / 2, 74, 15, '#6a6a6a', 'center');
    this.text(`${m.name}くらい`, W / 2, 106, 26, INK, 'center');
    this.text('固い豆腐に なった！', W / 2, 138, 20, INK, 'center');
    this.text(`硬さ ${hvText(r.hv)} HV`, W / 2, 166, 14, '#3b6b4a', 'center');
    if (r.newBest && r.prevBest > 0) {
      p.rect(W - 120, 150, 92, 26, { fill: '#e07a5f', lw: 2 }, 6);
      this.text('最高記録！', W - 74, 163, 14, '#fff', 'center');
    }
    // 硬度表：下からやわらかい順。いまの豆腐の位置まで、印が上がっていく
    const list = MATERIALS;
    const top = 190;
    const bottom = H - 170;
    const row = Math.min(24, (bottom - top) / list.length);
    const reach = list.indexOf(m);
    const bestIdx = list.indexOf(materialAtOrBelow(Math.max(s.best, r.hv)));
    const anim = clamp(this.resultT / 1.6, 0, 1);
    const markIdx = Math.round(ease(anim) * reach);
    if (markIdx !== this.lastTick) {
      if (markIdx > this.lastTick && this.lastTick >= 0) this.sfx.tick(markIdx);
      if (markIdx === reach && this.lastTick !== reach) this.sfx.result(r.newBest);
      this.lastTick = markIdx;
    }
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const y = bottom - i * row;
      const hidden = i > bestIdx + 2;
      const here = i === markIdx;
      if (here) p.rect(40, y - row / 2 + 1, W - 80, row - 2, { fill: '#ffe29a', lw: 2 }, 6);
      const col = i <= markIdx ? INK : hidden ? '#b8b0a0' : '#8a8478';
      this.text(hidden ? '？？？' : it.name, 64, y, 13, col);
      this.text(hidden ? '' : hvText(it.hv), W - 60, y, 12, col, 'right');
      if (here) {
        p.rect(44, y - 7, 14, 11, { fill: '#fff', lw: 1.8 }, 2);
      }
    }
    this.text('↑ 固い', 30, top - 4, 11, '#8a8478');
    // ふりかえり（数字だけ）
    this.text(`折った ${r.broke} ・ ジャスト ${r.counts.just} ・ 大豆 +${num(r.beans)}`, W / 2, H - 150, 13, '#6a6a6a', 'center');
    if (anim >= 1) {
      this.smallButton(30, H - 120, 130, 40, 'Xで 見せる', () => this.share());
      this.button(176, H - 124, W - 206, 50, '台所へ', () => {
        this.screen = 'kitchen';
        this.kitchenLine = this.kitchenHint();
      });
    }
  }

  private kitchenHint(): string {
    const r = this.s.last;
    if (!r) return '';
    // 事実だけを言う（どれを買えとは言わない）
    if (r.counts.miss > r.counts.just + r.counts.good) return 'くらった回数が 多かった';
    if (r.broke === 0) return 'ひとりも 折れなかった';
    return `${r.broke}人 折った`;
  }

  // ---- 台所（強化）
  private drawKitchen() {
    const s = this.s;
    const p = this.pen;
    const c = this.ctx;
    const H = this.H;
    c.fillStyle = 'rgba(43,47,58,0.25)';
    c.fillRect(0, 0, W, H);
    p.rect(14, 46, W - 28, H - 66, { fill: CREAM, lw: 3 }, 14);
    this.text('台所', 34, 76, 22, INK);
    this.text(`大豆 ${num(s.beans)}`, W - 40, 76, 20, '#7a5a2a', 'right');
    this.text(`最高：${materialAtOrBelow(s.best).name}くらい（${hvText(s.best)}）`, 34, 106, 14, '#3b6b4a');
    if (this.kitchenLine) this.text(`（${this.kitchenLine}）`, 34, 128, 13, '#6a6a6a');
    const rows: { kind: UpgradeKind; now: string; next: string }[] = [
      { kind: 'nigari', now: hvText(startHv(s.lv.nigari)), next: hvText(startHv(s.lv.nigari + 1)) },
      { kind: 'omoshi', now: times(Math.exp(hardenG(s.lv.omoshi))), next: times(Math.exp(hardenG(s.lv.omoshi + 1))) },
      { kind: 'size', now: String(shapeMax(s.lv.size)), next: String(shapeMax(s.lv.size + 1)) },
    ];
    let y = 150;
    const rh = Math.min(110, (H - 150 - 140) / 3);
    for (const r of rows) {
      const info = UPGRADE_INFO[r.kind];
      const bump = this.cardBump[r.kind] ?? 0;
      const yy = y - Math.sin(bump * Math.PI) * 6;
      p.rect(28, yy, W - 56, rh - 12, { fill: '#ffffff', lw: 2.4 }, 10);
      this.drawUpgradeIcon(r.kind, 64, yy + (rh - 12) / 2);
      this.text(`${info.name}  Lv${s.lv[r.kind]}`, 100, yy + 22, 17, INK);
      this.text(info.what, 100, yy + 44, 12, '#6a6a6a');
      this.text(`${r.now} → ${r.next}`, 100, yy + 66, 16, '#3b6b4a');
      const cost = upgradeCost(r.kind, s.lv[r.kind]);
      const ok = canBuy(s, r.kind);
      this.button(W - 140, yy + (rh - 12) / 2 - 22, 100, 44, `大豆 ${num(cost)}`, () => {
        if (!buy(s, r.kind)) this.sfx.deny();
        else save(s);
      }, ok ? AMBER : '#e8e2d2', 15);
      y += rh;
    }
    this.button(40, H - 120, W - 80, 64, 'もう1丁', () => {
      save(s);
      this.startFight();
    }, AMBER, 22);
  }

  private drawUpgradeIcon(kind: UpgradeKind, x: number, y: number) {
    const p = this.pen;
    if (kind === 'nigari') {
      // にがりの瓶
      p.rect(x - 12, y - 18, 24, 36, { fill: '#cfe8f5', lw: 2.2 }, 6);
      p.rect(x - 6, y - 26, 12, 9, { fill: '#e2c18e', lw: 2 }, 2);
      this.text('にがり', x, y + 4, 9, INK, 'center');
    } else if (kind === 'omoshi') {
      // 重しの石
      p.ellipse(x, y + 4, 24, 16, { fill: '#9a9a96', lw: 2.4 });
      p.ellipse(x - 6, y - 2, 6, 3, { fill: '#c4c4c0', stroke: 'none' });
    } else {
      p.rect(x - 20, y - 12, 40, 28, { fill: CREAM, lw: 2.2 }, 4);
      p.poly([x - 20, y - 12, x + 20, y - 12, x + 14, y - 18, x - 14, y - 18], { fill: '#fffef8', lw: 2 });
    }
  }

  // ---------------------------------------------------------------- 部品

  private drawBanner() {
    const b = this.banner!;
    const k = b.life / 1.6;
    const c = this.ctx;
    const p = this.pen;
    const y = this.H * 0.3;
    const sc = k > 0.85 ? 1 + (k - 0.85) * 2 : 1;
    c.save();
    c.globalAlpha = clamp(k * 3, 0, 1);
    c.translate(W / 2, y);
    c.scale(sc, sc);
    p.rect(-150, -30, 300, b.sub ? 64 : 48, { fill: b.col, lw: 3 }, 10);
    this.text(b.title, 0, -8, 22, '#fff', 'center', INK);
    if (b.sub) this.text(b.sub, 0, 20, 14, '#fff', 'center');
    c.restore();
  }

  private text(str: string, x: number, y: number, size: number, col = INK, align: CanvasTextAlign = 'left', outline?: string) {
    const c = this.ctx;
    c.font = `600 ${size}px ${FONT}`;
    c.textAlign = align;
    c.textBaseline = 'middle';
    if (outline) {
      c.lineWidth = Math.max(3, size * 0.22);
      c.strokeStyle = outline;
      c.lineJoin = 'round';
      c.strokeText(str, x, y);
    }
    c.fillStyle = col;
    c.fillText(str, x, y);
  }

  private measure(str: string, size: number) {
    this.ctx.font = `600 ${size}px ${FONT}`;
    return this.ctx.measureText(str).width;
  }

  private button(x: number, y: number, w: number, h: number, label: string, fn: () => void, col = AMBER, size = 18) {
    const p = this.pen;
    p.rect(x + 2, y + 4, w, h, { fill: 'rgba(43,47,58,0.25)', stroke: 'none' }, 12);
    p.rect(x, y, w, h, { fill: col, lw: 2.5 }, 12);
    this.text(label, x + w / 2, y + h / 2 + 1, size, INK, 'center');
    this.btns.push({ x, y, w, h, fn });
  }

  private smallButton(x: number, y: number, w: number, h: number, label: string, fn: () => void) {
    this.pen.rect(x, y, w, h, { fill: '#f6f3ea', lw: 2 }, 8);
    this.text(label, x + w / 2, y + h / 2 + 1, 12, INK, 'center');
    this.btns.push({ x, y, w, h, fn });
  }
}

/** 硬さの見た目（0〜1）。対数で、包丁（600）くらいで 1 */
function hardK(hv: number): number {
  return clamp((Math.log10(hv) - Math.log10(BAL.startHv)) / (Math.log10(600) - Math.log10(BAL.startHv)), 0, 1);
}

function pickArr<T>(a: T[]): T {
  return a[Math.floor(Math.random() * a.length)];
}
