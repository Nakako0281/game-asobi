// 画面・入力・演出。ルールは logic.ts、数値は balance.ts
// M0：押している間だけ歩き、はなすと止まる。見張りがふり向いている間に動くと見つかる
// 手応え（ことこと、ずざっ、ぴたっ、揺れ、光）は最初の版から入れる（docs/lessons.md）
import { Sfx } from './audio';
import { BAL } from './balance';
import { PLACES, WATCHERS, type WatcherId, placeAt, placeIdx } from './data/world';
import { type GameEvent, KOFUN, type State, drain, hold, newState, startRun, step } from './logic';
import { ODORI, drawHaniwa, drawWatcher, eyeY, flailAt, topY } from './render/chars';
import { INK, Pen } from './render/pen';
import { drawWorld } from './render/scene';
import { load, loadPref, save, savePref } from './save';

const W = 390;
const HX = 112; // はにわの画面上の x
const WX = 292; // 見張りの画面上の x
const PX = 10; // 1m あたりの px
const FONT = '"Klee One", "Hiragino Maru Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
const AMBER = '#f2b544';
const CREAM = '#fbf6e9';
const RED = '#e8584a';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** 走りだしてからの秒を、夜の時計（午前0時 → 5時）にする */
const clockText = (t: number) => {
  const mins = Math.floor((Math.min(t, BAL.night) / BAL.night) * 300);
  return `午前${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
};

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

type Screen = 'title' | 'walk' | 'result';

export class Game {
  private ctx: CanvasRenderingContext2D;
  private pen: Pen;
  private sfx = new Sfx();
  private s: State;
  private screen: Screen = 'title';
  private dpr = 1;
  private scale = 1;
  private H = 760;
  private time = 0;
  private btns: Btn[] = [];
  private pointers = new Set<number>();

  // 演出
  private particles: Particle[] = [];
  private pops: Pop[] = [];
  private banner: { title: string; sub: string; col: string; life: number; max: number } | null = null;
  private shake = 0;
  private redFlash = 0;
  // じたばた歩き（M0.1）：押している間だけ進む。はなした瞬間の格好で止まる
  private walkPh = 0; // 歩きの位相（歩いた距離で進む）
  private amp = 0; // じたばたの大きさ（速いほど大きい。はなすと そのまま止まる）
  private hopK = 1; // はね（押している間 1。はなすと 0 へ。空中では止まらず、地面に着く）
  private wasHolding = false;
  private titlePh = Math.random() * 20; // タイトルのはにわの格好（来るたびにちがう）
  private rot = 0; // はにわの傾き
  private sweat = 0;
  private wWalk = 0; // 見張りの歩きの位相
  private curWatcher: WatcherId = 'keibi';
  private leaving: { id: WatcherId; t: number } | null = null; // 入れかわりで去っていく見張り
  private feintT = 0; // 「…」のふきだし
  private secondCue = false; // いまの前ぶれが、2度見の2回目か（「！？」）
  private doubt: { text: string; t: number } | null = null; // 「…気のせいか」
  private overT = 0; // 見つかってから結果が出るまで
  private resultT = 0;
  private lastTick = -1;
  private lastSecLeft = 99; // 夜明けまでの残り秒（残り10秒から、1秒ごとに音）

  constructor(private cv: HTMLCanvasElement) {
    this.ctx = cv.getContext('2d')!;
    this.pen = new Pen(this.ctx);
    this.s = load() ?? newState((Math.random() * 1e9) | 0);
    this.sfx.muted = loadPref('muted') === '1';
    this.resize();
    window.addEventListener('resize', () => this.resize());
    cv.addEventListener('pointerdown', (e) => this.onDown(e));
    const up = (e: PointerEvent) => this.onUp(e.pointerId);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', () => this.release());
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || e.repeat) return;
      e.preventDefault();
      this.sfx.unlock();
      if (this.screen === 'walk') hold(this.s, true);
      else if (this.screen === 'title' || (this.screen === 'result' && this.resultT > 1)) this.startWalk();
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.release();
    });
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

  private get gy() {
    return Math.round(this.H * 0.6);
  }

  // ---------------------------------------------------------------- 入力

  private onDown(e: PointerEvent) {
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
    if (this.screen === 'walk') {
      this.pointers.add(e.pointerId);
      hold(this.s, true);
    }
  }

  private onUp(id: number) {
    this.pointers.delete(id);
    if (this.pointers.size === 0) hold(this.s, false);
  }

  private release() {
    this.pointers.clear();
    hold(this.s, false);
  }

  // ---------------------------------------------------------------- 更新

  private update(dt: number) {
    this.time += dt;
    const s = this.s;
    if (this.screen === 'walk') {
      if (s.phase === 'walk') step(s, dt);
      for (const e of drain(s)) this.onEvent(e);
      // じたばた歩き：押して進んでいる間だけ動く。はなした瞬間に格好が止まり、そのまま滑る
      const moving = s.holding && s.speed > 0 && s.phase === 'walk';
      if (moving) {
        const before = Math.floor(this.walkPh * 2);
        this.walkPh += s.speed * dt * 0.3;
        if (Math.floor(this.walkPh * 2) !== before) this.sfx.step(s.speed / BAL.walk.top);
        const target = 0.35 + 0.65 * (s.speed / BAL.walk.top);
        this.amp += (target - this.amp) * Math.min(1, dt * 6);
      }
      this.hopK += ((moving ? 1 : 0) - this.hopK) * Math.min(1, dt * 18);
      // はなした瞬間（速いと ずざっ）
      if (this.wasHolding && !s.holding && s.speed > 2.5 && s.wPhase !== 'caught') {
        this.sfx.skid(s.speed / BAL.walk.top);
        this.dust(HX + 10, this.gy, 6, s.speed / BAL.walk.top);
      }
      this.wasHolding = s.holding;
      // 傾き：歩くと前に、滑っている間は後ろに
      const target = s.speed > 0 ? (s.holding ? s.speed * 0.012 : -0.1 * Math.min(1, s.speed / 5)) : 0;
      this.rot += (target - this.rot) * Math.min(1, dt * 12);
      if (s.speed > 6 && Math.random() < dt * 20) this.dust(HX - 20, this.gy, 1, 0.5);
      if (!s.holding && s.speed > 1 && Math.random() < dt * 30) this.dust(HX, this.gy, 1, 0.2);
      if (s.wPhase === 'enter' || s.wPhase === 'away' || s.wPhase === 'sus') this.wWalk += dt * 1.6;
      if (s.phase === 'over') {
        this.overT -= dt;
        if (this.overT <= 0) {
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
    const gy = this.gy;
    switch (e.t) {
      case 'watcher':
        if (!e.first) this.leaving = { id: this.curWatcher, t: 0 };
        this.curWatcher = e.id;
        this.pops.push({ x: WX, y: gy + 30, text: WATCHERS[e.id].name, col: CREAM, size: 15, life: 1.6, max: 1.6 });
        break;
      case 'place': {
        const p = placeAt(e.idx);
        if (p.id === 'kofun') break; // 古墳に着いたときは、すぐ 'over'（home）が来る
        this.showBanner(`${p.name}に 出た`, e.first ? 'はじめて 来た' : '', '#5a6aa8');
        this.sfx.place(e.first);
        break;
      }
      case 'cue':
        this.secondCue = e.pattern === 'double';
        if (e.pattern === 'double') this.sfx.cue2();
        else this.sfx.cue(e.pattern === 'quick');
        break;
      case 'feint':
        this.feintT = 0.9;
        this.sfx.feint();
        break;
      case 'turn':
        this.sfx.turn();
        break;
      case 'look':
        this.sfx.look();
        break;
      case 'pita':
        this.pops.push({ x: HX, y: gy - 130, text: 'ぴたっ', col: AMBER, size: 24, life: 0.9, max: 0.9 });
        this.sfx.pita(s.pitas);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          this.particles.push({ x: HX, y: gy - 60, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, life: 0.4, max: 0.4, col: AMBER, r: 2.5, g: 0 });
        }
        break;
      case 'caught': {
        const last = e.n >= BAL.strikes;
        this.shake = last ? 1.2 : 0.8;
        this.redFlash = 1;
        this.sweat = 1; // 格好は変えない（固まった格好のまま、汗だけ）
        this.sfx.caught(last);
        this.pops.push({ x: WX, y: gy + topY(e.by) - 40, text: '！', col: RED, size: 46, life: 0.9, max: 0.9 });
        if (!last) this.doubt = { text: WATCHERS[e.by].doubt, t: -0.55 };
        break;
      }
      case 'over':
        if (e.r.end === 'home') {
          this.showBanner('ふるさとの古墳に 着いた！', `${clockText(e.r.secs)}に 帰れた`, '#3f8a5a');
          this.sfx.home();
        } else if (e.r.end === 'dawn') {
          this.showBanner('夜が 明けた', 'はにわは、はにわに もどった', '#d8894a');
          this.sfx.dawn();
        } else this.showBanner('はにわが 歩いてる！', `${WATCHERS[e.r.by].name}に 見つかった`, RED);
        this.overT = 2.2;
        break;
    }
  }

  private showBanner(title: string, sub: string, col: string) {
    this.banner = { title, sub, col, life: 1.8, max: 1.8 };
  }

  private dust(x: number, y: number, n: number, k: number) {
    for (let i = 0; i < n; i++)
      this.particles.push({ x: x + rnd(-8, 8), y: y - rnd(0, 6), vx: rnd(-40, 90) * (0.5 + k), vy: rnd(-90, -20), life: 0.5, max: 0.5, col: 'rgba(200,180,150,0.7)', r: rnd(2, 4.5), g: 300 });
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
      q.y -= 24 * dt;
    }
    this.pops = this.pops.filter((q) => q.life > 0);
    if (this.banner && (this.banner.life -= dt) <= 0) this.banner = null;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.redFlash = Math.max(0, this.redFlash - dt * 2.5);
    this.sweat = Math.max(0, this.sweat - dt * 0.7);
    this.feintT = Math.max(0, this.feintT - dt);
    if (this.leaving && (this.leaving.t += dt) > 1.2) this.leaving = null;
    if (this.doubt) {
      const before = this.doubt.t;
      this.doubt.t += dt;
      if (before < 0 && this.doubt.t >= 0) this.sfx.doubt();
      if (this.doubt.t > 1.4) this.doubt = null;
    }
  }

  // ---------------------------------------------------------------- 画面の切りかえ

  private startWalk() {
    if (this.s.phase !== 'walk') startRun(this.s);
    drain(this.s);
    this.release();
    this.screen = 'walk';
    this.walkPh = 0;
    this.lastSecLeft = 99;
    this.amp = 0;
    this.hopK = 0;
    this.wasHolding = false;
    this.rot = 0;
    this.sweat = 0;
    this.leaving = null;
    this.doubt = null;
    this.feintT = 0;
    this.banner = null;
    this.particles = [];
    this.pops = [];
    this.curWatcher = this.s.watcher;
    this.pops.push({ x: WX, y: this.gy + 30, text: WATCHERS[this.s.watcher].name, col: CREAM, size: 15, life: 1.6, max: 1.6 });
  }

  private share() {
    const r = this.s.last;
    if (!r) return;
    const p = placeAt(r.place);
    const hosted = /^https?:$/.test(location.protocol) && !/claude|anthropic|usercontent|localhost/.test(location.hostname);
    const url = hosted ? `\n${location.origin}${location.pathname}` : '';
    const head =
      r.end === 'home'
        ? `はにわは ${clockText(r.secs)}に ふるさとの古墳へ 帰れた！`
        : r.end === 'dawn'
          ? `はにわは ${p.where}で 朝をむかえた。博物館から ${Math.floor(r.dist)}m。`
          : `はにわは ${p.where}で ${WATCHERS[r.by].name}に 見つかった。博物館から ${Math.floor(r.dist)}m。`;
    const text = `${head}\n#はにわ古墳へ帰る${url}`;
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
    if (this.shake > 0) c.translate(rnd(-1, 1) * this.shake * 9, rnd(-1, 1) * this.shake * 9);
    this.drawScene();
    c.restore();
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
      this.text(q.text, q.x, q.y, q.size * sc, q.col, 'center', INK);
    }
    c.globalAlpha = 1;
    if (this.redFlash > 0) {
      c.fillStyle = `rgba(232,88,74,${this.redFlash * 0.35})`;
      c.fillRect(0, 0, W, H);
    }
    if (this.screen === 'walk') this.drawHud();
    else if (this.screen === 'title') this.drawTitle();
    else this.drawResult();
    if (this.banner) this.drawBanner();
    this.smallButton(W - 64, 10, 54, 26, this.sfx.muted ? '音 OFF' : '音 ON', () => {
      this.sfx.setMuted(!this.sfx.muted);
      savePref('muted', this.sfx.muted ? '1' : '0');
    });
  }

  /** 世界・見張り・はにわ */
  private drawScene() {
    const s = this.s;
    const gy = this.gy;
    const p = this.pen;
    const c = this.ctx;
    const walking = this.screen !== 'title';
    const dist = walking ? s.dist : 0;
    drawWorld(p, { dist, W, H: this.H, gy, hx: HX, px: PX, best: s.best, time: this.time });
    if (walking) this.drawDawn(s.runT);
    if (this.screen === 'title') {
      drawHaniwa(p, W / 2, gy + 6, { fl: { ...flailAt(this.titlePh, 1), hop: 0 }, scale: 1.5 });
      return;
    }
    // 見張り
    const id = s.watcher;
    const face = this.faceOf();
    let wx = WX;
    if (s.wPhase === 'enter') wx += (1 - clamp(s.wT / 0.9, 0, 1)) * 150;
    if (this.leaving) drawWatcher(p, this.leaving.id, WX + this.leaving.t * 220, gy, 1, this.leaving.t * 2);
    // 見ている光（見張りの目から はにわへ）
    const seeing = s.wPhase === 'look' || s.wPhase === 'caught';
    if (seeing) {
      const ey = gy + eyeY(id);
      const caught = s.wPhase === 'caught';
      const g = c.createLinearGradient(wx, 0, HX - 40, 0);
      g.addColorStop(0, caught ? 'rgba(255,140,120,0.5)' : 'rgba(255,240,170,0.45)');
      g.addColorStop(1, caught ? 'rgba(255,140,120,0.12)' : 'rgba(255,240,170,0.1)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(wx - 12, ey);
      c.lineTo(HX - 50, gy - 140);
      c.lineTo(HX - 50, gy + 10);
      c.closePath();
      c.fill();
    }
    drawWatcher(p, id, wx, gy, face, this.wWalk);
    // はにわ
    const fl = flailAt(this.walkPh, this.amp);
    fl.hop *= this.hopK;
    drawHaniwa(p, HX, gy, { fl, rot: this.rot, sweat: this.sweat });
    // 速い：うしろに線
    if (s.speed > 5) {
      c.globalAlpha = clamp((s.speed - 5) / 4, 0, 0.7);
      for (let i = 0; i < 3; i++) p.line(HX - 40 - i * 6, gy - 30 - i * 28, HX - 64 - i * 6 - s.speed * 2, gy - 30 - i * 28, { stroke: CREAM, lw: 2 });
      c.globalAlpha = 1;
    }
    this.drawBubbles(wx);
  }

  /** 夜明けが近づくと空が明るくなる（残り25秒から。夜が明けたら朝の色） */
  private drawDawn(runT: number) {
    const k = clamp((runT - (BAL.night - 25)) / 25, 0, 1);
    if (k <= 0) return;
    const c = this.ctx;
    const g = c.createLinearGradient(0, 0, 0, this.gy);
    g.addColorStop(0, `rgba(110,140,210,${k * 0.45})`);
    g.addColorStop(0.7, `rgba(230,150,140,${k * 0.4})`);
    g.addColorStop(1, `rgba(255,190,120,${k * 0.55})`);
    c.fillStyle = g;
    c.fillRect(0, 0, W, this.gy);
    c.fillStyle = `rgba(255,220,170,${k * 0.15})`;
    c.fillRect(0, this.gy, W, this.H - this.gy);
  }

  /** 見張りの向き：1 = 前（はにわに背中）、-1 = はにわの方 */
  private faceOf(): number {
    const s = this.s;
    const k = clamp(s.wT / Math.max(0.01, s.wDur), 0, 1);
    switch (s.wPhase) {
      case 'turn':
        return 1 - 2 * k;
      case 'look':
      case 'caught':
        return -1;
      case 'back':
        return -1 + 2 * k;
      case 'cue':
        // 前ぶれの終わりぎわに、肩がぴくっとする
        return 1 - (k > 0.75 ? (k - 0.75) * 0.6 : 0);
      default:
        return 1;
    }
  }

  /** 見張りの頭の上のふきだし（前ぶれ・？・…・！） */
  private drawBubbles(wx: number) {
    const s = this.s;
    const by = this.gy + topY(s.watcher) - 34;
    const p = this.pen;
    const c = this.ctx;
    if (s.wPhase === 'cue') {
      // ふきだし＋満ちていく円（満ちたらふり向く）
      const k = clamp(s.wT / s.wDur, 0, 1);
      const second = this.secondCue;
      const animal = s.watcher === 'pochi' || s.watcher === 'karasu' || s.watcher === 'tanuki';
      p.circle(wx, by, 26, { fill: CREAM, lw: 2.5 });
      p.poly([wx - 8, by + 22, wx + 2, by + 34, wx + 6, by + 22], { fill: CREAM, lw: 2.5 });
      c.beginPath();
      c.arc(wx, by, 26, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
      c.strokeStyle = k > 0.7 ? RED : AMBER;
      c.lineWidth = 6;
      c.stroke();
      this.text(second ? '！？' : animal ? '…？' : 'ん？', wx, by + 1, 17, INK, 'center');
    } else if (s.wPhase === 'sus' || ((s.wPhase === 'look' || s.wPhase === 'back') && s.doubleLeft)) {
      // 2度見の前：「？」が残っている
      const wob = Math.sin(this.time * 10) * 2;
      this.text('？', wx + wob, by, 30, AMBER, 'center', INK);
    }
    if (this.feintT > 0) {
      c.globalAlpha = clamp(this.feintT * 2, 0, 1);
      this.text('…', wx, by - (0.9 - this.feintT) * 20, 24, CREAM, 'center', INK);
      c.globalAlpha = 1;
    }
    if (this.doubt && this.doubt.t >= 0) {
      c.globalAlpha = clamp((1.4 - this.doubt.t) * 3, 0, 1);
      const w = this.measure(this.doubt.text, 15) + 24;
      p.rect(wx - w / 2 - 20, by - 18, w, 34, { fill: CREAM, lw: 2.2 }, 12);
      this.text(this.doubt.text, wx - 20, by, 15, INK, 'center');
      c.globalAlpha = 1;
    }
  }

  private drawHud() {
    const s = this.s;
    const H = this.H;
    const c = this.ctx;
    // 距離と場所
    this.text(`${Math.floor(s.dist)}`, 16, 34, 34, CREAM, 'left', INK);
    const dw = this.measure(`${Math.floor(s.dist)}`, 34);
    this.text('m', 20 + dw, 40, 18, CREAM, 'left', INK);
    const pl = placeAt(s.place);
    this.text(pl.name, 16, 66, 15, CREAM, 'left', INK);
    // 次の場所まで（ゴールが近いと頑張れる：Kivetz et al. 2006）
    const nx = placeAt(s.place + 1);
    const known = s.place + 1 <= placeIdx(s.best);
    const goal = pl.id === 'kofun'; // 着いた（終わりの演出のあいだ）
    const k = goal ? 1 : clamp((s.dist - pl.at) / (nx.at - pl.at), 0, 1);
    const bx = 16;
    const by = 82;
    const bw = 170;
    this.pen.rect(bx, by, bw, 10, { fill: 'rgba(20,24,40,0.6)', lw: 2 }, 5);
    c.fillStyle = AMBER;
    c.fillRect(bx + 2, by + 2, (bw - 4) * k, 6);
    const next = goal ? 'ゴール！' : `つぎ：${known || nx.id === 'kofun' ? nx.name : '？？？'}  あと ${Math.ceil(nx.at - s.dist)}m`;
    this.text(next, 16, by + 24, 12, CREAM, 'left', INK);
    // 見つかってよい回数（はにわの顔。見つかった分は「！」）
    for (let i = 0; i < BAL.strikes; i++) {
      const x = W - 150 + i * 30;
      const y = 26;
      const used = i < s.strikes;
      this.pen.circle(x, y, 11, { fill: used ? '#6a5a50' : '#c67b4e', lw: 2 });
      this.pen.dot(x - 4, y - 2, 1.8, '#3a2016');
      this.pen.dot(x + 4, y - 2, 1.8, '#3a2016');
      this.pen.dot(x, y + 5, 1.8, '#3a2016');
      if (used) this.text('！', x + 9, y - 9, 14, RED, 'center', INK);
    }
    // 時計と、夜明けまでの残り（午前0時 → 5時）
    const left = Math.max(0, BAL.night - s.runT);
    const clock = clockText(s.runT);
    const hurry = left <= 10;
    this.text(clock, W - 16, 60, 16, CREAM, 'right', INK);
    const pulse = hurry ? 1 + 0.15 * Math.max(0, Math.sin(this.time * 8)) : 1;
    this.text(`夜明けまで ${Math.ceil(left)}秒`, W - 16, 82, 13 * pulse, hurry ? '#ffb08a' : '#d8d0c0', 'right', INK);
    const sec = Math.ceil(left);
    if (sec !== this.lastSecLeft) {
      if (sec <= 10 && sec > 0 && s.phase === 'walk') this.sfx.tick(10 - sec);
      if (sec === 10 && this.lastSecLeft > 10) this.showBanner('もうすぐ 夜明け', 'あと 10秒', '#d8894a');
      this.lastSecLeft = sec;
    }
    // 説明（はじめのうちだけ）
    if (s.runs < 3 || s.runT < 5) {
      this.text('おしている間 あるく ／ はなすと 止まる', W / 2, H - 70, 15, CREAM, 'center', INK);
      this.text('ふり向いている間に 動くと 見つかる', W / 2, H - 44, 13, '#d8d0c0', 'center', INK);
    }
  }

  private drawTitle() {
    const H = this.H;
    const s = this.s;
    const c = this.ctx;
    c.fillStyle = 'rgba(16,18,30,0.35)';
    c.fillRect(0, 0, W, H);
    this.text('はにわ、', W / 2 - 40, 110, 38, CREAM, 'center', INK);
    this.text('古墳へ帰る', W / 2 + 20, 160, 44, CREAM, 'center', INK);
    this.text('見られている間は、はにわのふり。', W / 2, 206, 15, '#e8dcc0', 'center', INK);
    this.text('夜が明けるまでに、ふるさとの古墳へ。', W / 2, 230, 15, '#e8dcc0', 'center', INK);
    const gy = this.gy;
    this.button(W / 2 - 100, gy + 50, 200, 58, 'あるきだす', () => this.startWalk(), AMBER, 22);
    if (s.bestTime !== null) this.text(`さいこう ${clockText(s.bestTime)}に 帰れた`, W / 2, gy + 136, 15, CREAM, 'center', INK);
    else if (s.best > 0) this.text(`さいこう ${Math.floor(s.best)}m（${placeAt(placeIdx(s.best)).name}）`, W / 2, gy + 136, 15, CREAM, 'center', INK);
    else this.text(`ふるさとの古墳まで ${PLACES[PLACES.length - 1].at}m`, W / 2, gy + 136, 15, CREAM, 'center', INK);
  }

  private drawResult() {
    const r = this.s.last;
    if (!r) return;
    const H = this.H;
    const c = this.ctx;
    const t = this.resultT;
    // 下半分に結果の紙
    const top = this.gy + 28;
    c.fillStyle = 'rgba(16,18,30,0.4)';
    c.fillRect(0, 0, W, H);
    this.pen.rect(14, top - 250, W - 28, 96, { fill: CREAM, lw: 2.5 }, 12);
    if (r.end === 'home') {
      this.text('はにわは ふるさとの古墳に', W / 2, top - 224, 18, INK, 'center');
      this.text('帰れた！', W / 2, top - 196, 20, '#3f8a5a', 'center');
      this.text(`${clockText(r.secs)}に 到着（夜明けまで あと${Math.ceil(BAL.night - r.secs)}秒）`, W / 2, top - 168, 15, '#6a4a3a', 'center');
    } else {
      this.text(`はにわは ${placeAt(r.place).where}で`, W / 2, top - 224, 18, INK, 'center');
      this.text(r.end === 'dawn' ? '朝をむかえた。' : `${WATCHERS[r.by].name}に 見つかった。`, W / 2, top - 196, 18, INK, 'center');
      this.text(`博物館から ${Math.floor(r.dist)}m（古墳まで あと${Math.ceil(KOFUN - r.dist)}m）`, W / 2, top - 168, 15, '#6a4a3a', 'center');
    }
    // さいこう：帰れた回は時刻、帰れなかった回は距離（まだ一度も帰れていないときだけ）
    const record = r.end === 'home' ? r.newBestTime : r.newBest && r.prevBestTime === null;
    if (record && t > 0.8) this.text('さいこう 更新！', W - 70, top - 262, 18, RED, 'center', CREAM);
    // 道のり（まだ着いたことのない場所は ？？？。古墳はいつも見えている）
    const known = placeIdx(this.s.best);
    const rows = PLACES.length;
    const rowH = Math.min(30, (H - top - 120) / rows);
    const shown = Math.min(r.place, Math.floor(t * 5));
    if (shown !== this.lastTick && shown >= 0) {
      this.lastTick = shown;
      if (shown < r.place) this.sfx.tick(shown);
      else this.sfx.result(record);
    }
    for (let i = 0; i < rows; i++) {
      const y = top + 10 + i * rowH;
      const p = placeAt(i);
      const name = i <= known || p.id === 'kofun' ? p.name : '？？？';
      const here = shown === i;
      const passed = i <= shown;
      c.fillStyle = here ? 'rgba(242,181,68,0.35)' : 'rgba(251,246,233,0.12)';
      c.fillRect(40, y - rowH / 2 + 2, W - 80, rowH - 4);
      this.text(`${p.at}m`, 60, y, 12, '#d8d0c0', 'left');
      this.text(name, 110, y, 15, passed ? CREAM : '#a8a090', 'left', INK);
      if (here) drawHaniwa(this.pen, W - 70, y + rowH * 0.4, { fl: ODORI, scale: rowH / 120 });
    }
    // ボタン
    const yb = H - 74;
    this.button(W / 2 - 10, yb, 170, 54, 'もう一回', () => this.startWalk(), AMBER, 20);
    this.smallButton(20, yb + 8, 150, 40, 'Xで 見せる', () => this.share());
    this.text(`ぴたっ ${r.pitas}回・${Math.round(r.secs)}秒`, W / 2, yb - 22, 13, '#d8d0c0', 'center', INK);
  }

  private drawBanner() {
    const b = this.banner!;
    const k = b.life / b.max;
    const c = this.ctx;
    const y = this.H * 0.22;
    const sc = k > 0.88 ? 1 + (k - 0.88) * 2 : 1;
    c.save();
    c.globalAlpha = clamp(k * 3, 0, 1);
    c.translate(W / 2, y);
    c.scale(sc, sc);
    this.pen.rect(-160, -30, 320, b.sub ? 64 : 48, { fill: b.col, lw: 3 }, 10);
    this.text(b.title, 0, -7, 22, '#fff', 'center', INK);
    if (b.sub) this.text(b.sub, 0, 21, 14, '#fff', 'center');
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
    p.rect(x + 2, y + 4, w, h, { fill: 'rgba(0,0,0,0.3)', stroke: 'none' }, 12);
    p.rect(x, y, w, h, { fill: col, lw: 2.5 }, 12);
    this.text(label, x + w / 2, y + h / 2 + 1, size, INK, 'center');
    this.btns.push({ x, y, w, h, fn: () => (this.sfx.click(), fn()) });
  }

  private smallButton(x: number, y: number, w: number, h: number, label: string, fn: () => void) {
    this.pen.rect(x, y, w, h, { fill: '#f6f3ea', lw: 2 }, 8);
    this.text(label, x + w / 2, y + h / 2 + 1, 12, INK, 'center');
    this.btns.push({ x, y, w, h, fn });
  }
}
