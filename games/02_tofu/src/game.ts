// 画面・入力・演出。ルールは logic.ts、数値は balance.ts
// M1：強化なし。点数（崩れたときの硬さ）は腕前だけで決まる。コンボ、薬味、攻撃のリズムの変化
// 手応え（ぷるん、ぎゅっ、ポキッ、音、揺れ、ヒットストップ）は最初の版から入れる（docs/lessons.md）
import { Sfx } from './audio';
import { BAL, type ToppingKind } from './balance';
import { MATERIALS, MATERIAL_BY_ID, TOPPING_NAME, materialAtOrBelow, toppingLine } from './data/materials';
import { hvText, times } from './format';
import { type GameEvent, type State, catchTopping, drain, foeOf, newState, press, startRun, step } from './logic';
import { INK, Pen, paperPattern } from './render/pen';
import { type Face, drawFoe, drawStackPiece, drawTofu, drawTopping } from './render/tofu';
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

type Screen = 'title' | 'fight' | 'result';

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
  private comboPulse = 0;
  private sway = 0; // 積んだ薬味の ゆれ（当たると揺れる）
  private flyFrom: { x: number; y: number } | null = null; // 取った薬味が飛んでくる元
  private fly: { kind: ToppingKind; x: number; y: number; t: number } | null = null;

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

  /** 豆腐の位置と大きさ（毎回同じ） */
  private get T() {
    const tableY = Math.round(this.H * 0.66);
    return { x: 222, y: tableY - 6, w: 112, h: 78, tableY };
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
    if (this.screen === 'fight' && this.s.phase === 'fight') {
      // 薬味をねらって押したら取る（取るのも手を使うので、しばらくふんばれない）
      for (const tp of this.s.toppings) {
        const q = this.toppingPos(tp);
        if (Math.hypot(x - q.x, y - q.y) < 36) {
          this.flyFrom = q;
          catchTopping(this.s, tp.id);
          return;
        }
      }
      press(this.s);
    }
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
    } else drain(s);
    if (this.screen === 'result') this.resultT += dt;
    this.updateFx(dt);
  }

  private onEvent(e: GameEvent) {
    const s = this.s;
    const T = this.T;
    switch (e.t) {
      case 'enter': {
        const m = MATERIAL_BY_ID[foeOf(s).id];
        if (e.idx === 6) this.showBanner('台所に 来た', '相手が 金属に なる', '#7aa6c2');
        if (e.idx === 14) this.showBanner('豆腐工場に 来た', 'いちばん 速い', '#8a7ab8');
        this.pops.push({ x: 230, y: T.tableY - 250, text: `VS ${m.name}`, col: INK, size: 20, life: 1.2, max: 1.2 });
        break;
      }
      case 'windup':
        this.sfx.whoosh(e.dur);
        break;
      case 'feint':
        this.sfx.whoosh(0.3);
        break;
      case 'whiff':
        this.sfx.brace(false);
        this.setFace('tired', 0.4);
        this.pops.push({ x: T.x, y: T.y - T.h - 40, text: 'ふらっ', col: '#8a8478', size: 16, life: 0.6, max: 0.6 });
        break;
      case 'comboBreak':
        this.pops.push({ x: 120, y: 120, text: `コンボ ${e.combo} で とぎれた`, col: '#8a8478', size: 14, life: 1.2, max: 1.2 });
        break;
      case 'toppingSpawn':
        this.sfx.pass();
        break;
      case 'topping': {
        this.sfx.buy(0);
        this.syV -= 5;
        // 取った薬味が、豆腐の上（積んだ山のてっぺん）へ飛んでいく
        const from = this.flyFrom ?? { x: T.x, y: T.y - T.h - 60 };
        this.fly = { kind: e.kind, x: from.x, y: from.y, t: 0 };
        this.flyFrom = null;
        this.pops.push({ x: clamp(from.x, 90, W - 90), y: from.y - 30, text: `${TOPPING_NAME[e.kind]}  かたち +${e.heal}`, col: '#3b8a4a', size: 17, life: 1, max: 1 });
        for (let i = 0; i < 14; i++)
          this.particles.push({ x: T.x + rnd(-30, 30), y: T.y - T.h, vx: rnd(-120, 120), vy: rnd(-260, -60), life: 0.6, max: 0.6, col: pickArr(['#9fd36a', '#fff3b0', '#ffffff']), r: rnd(2, 3.5), g: 700 });
        break;
      }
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
        // コンボが続くほど音が上がる
        this.sfx.hit(e.q, e.q === 'just' ? Math.pow(2, Math.min(e.combo - 1, 12) / 12) : 1);
        const top = T.y - T.h;
        this.sway = Math.max(this.sway, e.q === 'just' ? 0.6 : 1);
        if (e.q === 'just') {
          this.stop = 0.07;
          this.shake = 0.35;
          this.flash = 0.25;
          this.syV -= 9;
          this.setFace('shine', 0.5);
          this.pops.push({ x: T.x, y: top - 50, text: e.combo >= 2 ? `ジャスト ×${e.combo}！` : 'ジャスト！', col: '#e0702c', size: 26 + Math.min(10, e.combo), life: 0.9, max: 0.9 });
          this.comboPulse = 1;
          if (e.combo >= 5) this.flash = 0.35;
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
        this.showBanner(`${m.name}が 折れた！`, '', '#e0702c');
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
    this.comboPulse = Math.max(0, this.comboPulse - dt * 3);
    this.sway = Math.max(0, this.sway - dt * 1.6);
    if (this.fly && (this.fly.t += dt) >= 0.28) {
      this.fly = null;
      this.sway = Math.max(this.sway, 0.5); // 乗ったとき、ぽよんと揺れる
      this.sfx.tick(this.s.got.length);
    }
  }

  // ---------------------------------------------------------------- 画面の切りかえ

  private startFight() {
    if (this.s.phase !== 'fight') startRun(this.s);
    drain(this.s);
    this.screen = 'fight';
    this.hvShown = this.s.hv;
    this.face = 'calm';
    this.foeBreak = null;
    this.fly = null;
    this.sway = 0;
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
    const tl = toppingLine(r.toppings);
    const tp = tl ? `（${tl}）` : '';
    const text = `豆腐を鍛えたら「${m.name}」くらい固くなった${tp}。硬さ ${hvText(r.hv)} HV・最大コンボ ${r.maxCombo}\n#豆腐最強をめざす`;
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
    else this.drawResult();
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
    if (this.screen === 'fight') this.drawFalling();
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
    this.button(W / 2 - 110, T.tableY + 70, 220, 60, 'はじめる', () => {
      this.sfx.unlock();
      this.hasSave = true;
      this.startFight();
    });
    if (this.hasSave)
      this.smallButton(W / 2 - 60, T.tableY + 148, 120, 30, '記録を消す', () => {
        if (!confirm('最高記録を 消しますか？')) return;
        clearSave();
        this.s = newState((Math.random() * 1e9) | 0);
        this.hasSave = false;
      });
    this.text('M1 試作版 ・ 音が出ます', W / 2, H - 24, 12, '#6a5a4a', 'center');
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
        if (s.follow) {
          // 連続攻撃の2発目以降：少し離れて、すぐ当たる
          d = 70 * Math.sin(Math.PI * k);
        } else if (s.pattern === 'slow') {
          // ためる：上で ぷるぷる震えてから一気に
          d = k < 0.85 ? 150 + 70 * Math.sqrt(k / 0.85) + Math.sin(this.time * 60) * 3 * k : 220 * (1 - Math.pow((k - 0.85) / 0.15, 2));
        } else {
          // ふりかぶる（ゆっくり離れる）→ 最後の2割で一気に当たる
          d = k < 0.8 ? 150 + 60 * Math.sqrt(k / 0.8) : 210 * (1 - Math.pow((k - 0.8) / 0.2, 2));
          // 2連・3連は、ふりかぶりながら 来る回数だけ ぴょこぴょこ はずむ（オーナー 2026-12-05：ふつうの攻撃と見分けたい）
          const n = s.pattern === 'double' ? 2 : s.pattern === 'triple' ? 3 : 0;
          if (n && k < 0.6) d += 22 * Math.abs(Math.sin((Math.PI * n * k) / 0.6));
        }
        break;
      case 'feint':
        // 途中まで来て、引っこむ
        d = 150 - 100 * Math.sin(Math.PI * k);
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
    switch (f.style) {
      case 'bump':
        return { x: T.x + T.w / 2 + 2 + d * 0.55, y: T.y, rot: 0 };
      case 'poke':
        return { x: T.x + T.w / 2 - 14 + d * 0.5, y: T.y - T.h * 0.55 - d * 0.7, rot: 0 };
      case 'chop':
        return { x: T.x - 10, y: top + 4 - d, rot: 0 };
      default:
        return { x: T.x, y: top + 2 - d, rot: 0 };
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
    // 当たるタイミングの目印：豆腐のまわりの「わく」に、外からしぼんでくる わくが重なった瞬間に当たる
    // （オーナー 2026-12-05：目印が豆腐の裏に隠れて見えなかった。docs/playtest_log.md）
    // わくの大きさは「当たるまでの時間」で決める（どの攻撃でも、同じ速さでしぼむ。音ゲーの定番）
    // 2連・3連は、2発目以降のわくも外に見えている（何発来るか、いつ来るかが見える）
    if (s.phase === 'fight' && (s.foePhase === 'windup' || s.foePhase === 'feint')) {
      const g = this.guideBox();
      const L = 0.8; // この秒数でわくから豆腐まで しぼむ
      const scOf = (t: number) => Math.min(2.3, 1 + (0.9 * t) / L);
      const frame = (sc: number, alpha: number, col: string, lw: number) => {
        c.save();
        c.globalAlpha = alpha;
        p.rect(g.cx - (g.w / 2) * sc, g.cy - (g.h / 2) * sc, g.w * sc, g.h * sc, { stroke: col, lw }, 10);
        c.restore();
      };
      // 止まっているわく（ここに重なったら当たる）
      frame(1, 0.45, '#e0702c', 2);
      if (s.foePhase === 'feint') {
        // フェイントは途中まで来て戻る（わくには届かない）
        const k = clamp(s.foeT / s.foeDur, 0, 1);
        frame(1.9 - 0.5 * Math.sin(Math.PI * k), 0.6, '#6a7a8a', 3);
      } else {
        const tti = s.foeDur - s.foeT;
        // あとに続く攻撃のわく（うすく）
        let t = tti;
        for (const seg of s.queue) {
          if (seg.feint) break;
          t += BAL.timing.justAfter + seg.dur;
          frame(scOf(t), 0.35, '#6a7a8a', 2);
        }
        const near = clamp(1 - tti / L, 0, 1);
        frame(scOf(tti), 0.3 + near * 0.6, tti < 0.16 ? '#e0702c' : '#6a7a8a', 3);
      }
    }
    // のせた薬味
    this.drawStack();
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
    if (s.combo >= 2) {
      const cs = 15 + this.comboPulse * 6;
      this.text(`コンボ ${s.combo}`, 296, 70, cs, s.combo >= 5 ? '#e0702c' : '#7a5a2a', 'right');
    }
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
    this.text(s.runs < 3 ? 'わくが 重なる瞬間に 押す（空振りすると ふらつく）' : `ジャスト ${s.counts.just} ・ うけた ${s.counts.good} ・ くらった ${s.counts.miss}`, W / 2, by + 52, 13, '#6a6a6a', 'center');
    // 最初の数回は、押す場所をはっきり見せる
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
    this.text(`${m.name}くらい`, W / 2, 106, m.name.length > 9 ? 21 : 26, INK, 'center');
    this.text('固い豆腐に なった！', W / 2, 138, 20, INK, 'center');
    const tpl = toppingLine(r.toppings);
    this.text(`硬さ ${hvText(r.hv)} HV${tpl ? ' ・ ' + tpl : ''}`, W / 2, 166, tpl.length > 16 ? 12 : 14, '#3b6b4a', 'center');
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
    this.text(`折った ${r.broke} ・ ジャスト ${r.counts.just} ・ 最大コンボ ${r.maxCombo}`, W / 2, H - 150, 13, '#6a6a6a', 'center');
    if (anim >= 1) {
      this.smallButton(30, H - 120, 130, 40, 'Xで 見せる', () => this.share());
      this.button(176, H - 124, W - 206, 50, 'もう1丁', () => this.startFight());
    }
  }

  /** 降ってくる薬味の画面の位置 */
  private toppingPos(tp: { x: number; t: number; fall: number }) {
    const T = this.T;
    const k = clamp(tp.t / tp.fall, 0, 1);
    return { x: 130 + tp.x * (W - 170), y: 160 + (T.tableY - 190) * k * k };
  }

  // ---------------------------------------------------------------- 部品

  /** 降ってくる薬味（光っている。押すと取れる）。押せるものなので、帯より手前に描く */
  /** 豆腐（上の面まで）を囲む わく。押しているときにつぶれても動かないよう、ふだんの大きさで決める */
  private guideBox() {
    const T = this.T;
    const pad = 8;
    const h = T.h * 1.22; // 前の面＋上の面
    return { cx: T.x, cy: T.y - 4 - h / 2, w: T.w + pad * 2, h: h + pad * 2 };
  }

  /** 積んだ薬味の、i 段目の下の面の位置（ゆれ込み）。n 段目を指すと山のてっぺん */
  private stackAt(i: number) {
    const s = this.s;
    const T = this.T;
    const base = T.y - 4 - T.h * this.sy - T.h * 0.11 * this.sy; // 上の面のまん中あたり
    let y = base;
    const hs = { negi: 9, shoga: 11, shoyu: 5 } as const;
    // 高くなりすぎたら、段を詰める（画面の上の相手に届かないように）
    const total = s.got.reduce((a, k) => a + hs[k], 0);
    const squeeze = total > 140 ? 140 / total : 1;
    for (let j = 0; j < i && j < s.got.length; j++) y -= hs[s.got[j]] * squeeze;
    const lean = this.sway * Math.sin(this.time * 14) * (base - y) * 0.08;
    return { x: T.x + Math.sin(i * 2.3) * 3 + lean, y, squeeze };
  }

  /** 取った薬味は、取るたびに豆腐の上に積み重なる（飛んでいる最中の1つは まだ積まない） */
  private drawStack() {
    const p = this.pen;
    const s = this.s;
    const n = s.got.length - (this.fly ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const q = this.stackAt(i);
      drawStackPiece(p, s.got[i], q.x, q.y, i);
    }
    if (this.fly) {
      const k = clamp(this.fly.t / 0.28, 0, 1);
      const to = this.stackAt(n);
      const x = this.fly.x + (to.x - this.fly.x) * k;
      const y = this.fly.y + (to.y - 6 - this.fly.y) * k - Math.sin(Math.PI * k) * 40;
      drawTopping(p, this.fly.kind, x, y, 1.3 - 0.4 * k);
    }
  }

  private drawFalling() {
    const p = this.pen;
    const c = this.ctx;
    const s = this.s;
    for (const tp of s.toppings) {
      const q = this.toppingPos(tp);
      c.save();
      c.globalAlpha = 0.35 + 0.25 * Math.sin(this.time * 10);
      p.circle(q.x, q.y, 26, { fill: '#fff8c8', stroke: 'none' });
      c.restore();
      drawTopping(p, tp.kind, q.x, q.y, 1.3);
      if (s.runs < 3) this.text('押すと 取れる', q.x, q.y - 34, 11, '#3b8a4a', 'center', CREAM);
    }
  }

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
