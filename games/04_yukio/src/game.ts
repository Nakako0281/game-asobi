// 画面・入力・演出。ルールは logic.ts、数値は balance.ts、書類の文は paper.ts
// M0：前の晩（パートさんの天気）→ 朝（刺す・掘る・聞き込み）→ 書類 → 次の週。クビなら再就職、冬が終われば春、60歳で定年
// 手応え（刺す音、ざくざく、雪しぶき、判子）は最初の版から入れる（docs/lessons.md）
import { Sfx } from './audio';
import { BAL, MIN_PER_SEC, STAMPERS, type Snow } from './balance';
import { CHAINS, FEEL_NAME, KINDS, type ObjKind, TOWNS } from './data/world';
import {
  type GameEvent,
  type State,
  ageOf,
  cellXY,
  centerOf,
  clockText,
  dig,
  diggable,
  drain,
  newState,
  nextWeek,
  probe,
  startMorning,
  step,
  weekName,
} from './logic';
import { careerLine, lateText, writePaper, yen } from './paper';
import {
  SNOW,
  SNOW_D,
  drawDigging,
  drawEmptyPit,
  drawFeel,
  drawObj,
  drawPart,
  drawPoke,
  drawPortrait,
  drawSnowGround,
  drawStoreFront,
  drawYukio,
  text,
  wrap,
} from './render/field';
import { INK, Pen } from './render/pen';
import { clearSave, load, loadPref, save, savePref } from './save';

const W = 390;
const HEAD = 84;
const RED = '#d9443a';
const CREAM = '#fbf6e9';
const HOLD = 0.18; // これより長く押したら「掘る」、短ければ「刺す」
const SNOW_NAME: Record<Snow, string> = { light: '少し', normal: 'ふつう', heavy: '大雪' };

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  col: string;
  r: number;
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

type Screen = 'title' | 'night' | 'morning' | 'result' | 'kubi' | 'spring' | 'retired';

export class Game {
  private ctx: CanvasRenderingContext2D;
  private pen: Pen;
  private sfx = new Sfx();
  private s: State;
  private screen: Screen = 'title';
  private queue: Screen[] = [];
  private dpr = 1;
  private scale = 1;
  private H = 760;
  private time = 0;
  private screenT = 0;
  private btns: Btn[] = [];

  // 朝の演出
  private particles: Particle[] = [];
  private flakes: { x: number; y: number; v: number; r: number }[] = [];
  private pops: Pop[] = [];
  private banner: { title: string; sub: string; col: string; life: number; max: number } | null = null;
  private bubble: { kind: ObjKind; line: string; t: number } | null = null;
  private shake = 0;
  private press: { cell: number; t: number; digging: boolean } | null = null;
  private digSnd = 0;
  private walkPh = 0;
  private probePh = 0;
  private doneT = -1; // 朝が終わってからの秒
  private lastLateMin = -1;
  private usedProbe = false;
  private usedDig = false;

  constructor(private cv: HTMLCanvasElement) {
    this.ctx = cv.getContext('2d')!;
    this.pen = new Pen(this.ctx);
    this.s = load() ?? newState((Math.random() * 1e9) | 0);
    this.sfx.muted = loadPref('muted') === '1';
    for (let i = 0; i < 70; i++) this.flakes.push({ x: Math.random() * W, y: Math.random() * 900, v: 0.5 + Math.random(), r: 1 + Math.random() * 2.2 });
    this.resize();
    window.addEventListener('resize', () => this.resize());
    cv.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointerup', () => this.onUp());
    window.addEventListener('pointercancel', () => this.onUp());
    window.addEventListener('blur', () => this.onUp());
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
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

  /** マスの大きさと雪原の左上 */
  private get grid() {
    const gw = this.s.m?.gw ?? 7;
    const gh = this.s.m?.gh ?? 10;
    const cs = Math.max(34, Math.min(84, Math.floor((this.H - HEAD - 150) / gh), Math.floor((W - 24) / gw)));
    return { cs, gw, gh, x0: Math.round((W - gw * cs) / 2), y0: HEAD + 10 };
  }

  private go(sc: Screen) {
    this.screen = sc;
    this.screenT = 0;
    this.btns = [];
    this.stamped = false;
    this.stampN = 0;
    if (sc === 'night') {
      this.sfx.night();
      save(this.s);
    }
    if (sc === 'kubi') this.sfx.kubi();
    if (sc === 'spring') this.sfx.spring();
  }

  /** いまのセーブの場面から、画面を選ぶ */
  private resume() {
    const ph = this.s.phase;
    if (ph === 'retired') this.go('retired');
    else if (ph === 'result') this.go('result');
    else this.go('night');
  }

  // ---------------------------------------------------------------- 入力

  private toLocal(e: PointerEvent) {
    const r = this.cv.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * this.H };
  }

  private onDown(e: PointerEvent) {
    e.preventDefault();
    this.sfx.unlock();
    const { x, y } = this.toLocal(e);
    for (let i = this.btns.length - 1; i >= 0; i--) {
      const b = this.btns[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        this.sfx.click();
        b.fn();
        return;
      }
    }
    if (this.screen !== 'morning' || !this.s.m) return;
    const { cs, gw, gh, x0, y0 } = this.grid;
    const gx = Math.floor((x - x0) / cs);
    const gy = Math.floor((y - y0) / cs);
    if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) return;
    this.press = { cell: gy * gw + gx, t: 0, digging: false };
  }

  private onUp() {
    const p = this.press;
    this.press = null;
    if (!p || this.screen !== 'morning') return;
    const s = this.s;
    const m = s.m!;
    if (p.digging) {
      dig(s, p.cell, false);
      return;
    }
    // 短く押した：刺す。掘りあてた物なら、もう一度話を聞く
    const cell = m.cells[p.cell];
    if (cell.obj >= 0 && m.objs[cell.obj].found) {
      const o = m.objs[cell.obj];
      if (cell.obj === m.store) {
        if (!m.opened) this.popAt(p.cell, '入口を長押しで掘る', '#a8471c', 13);
      } else this.bubble = { kind: o.kind, line: o.line, t: 0 };
      return;
    }
    if (cell.feel !== null) {
      if (diggable(m, p.cell)) this.popAt(p.cell, '長押しで掘る', '#33507a', 13);
      return;
    }
    if (probe(s, p.cell)) this.usedProbe = true;
  }

  // ---------------------------------------------------------------- 更新

  private update(dt: number) {
    this.time += dt;
    this.screenT += dt;
    for (const f of this.flakes) {
      f.y += f.v * dt * 40 * (this.screen === 'night' ? 1 + snowAmt(this.s.nextSnow) : 1);
      f.x += Math.sin(this.time + f.y * 0.02) * dt * 8;
      if (f.y > this.H) {
        f.y = -5;
        f.x = Math.random() * W;
      }
    }
    if (this.screen === 'morning') this.updateMorning(dt);
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const p of this.pops) {
      p.life -= dt;
      p.y -= 22 * dt;
    }
    this.pops = this.pops.filter((p) => p.life > 0);
    if (this.banner) {
      this.banner.life -= dt;
      if (this.banner.life <= 0) this.banner = null;
    }
    this.shake = Math.max(0, this.shake - dt * 3);
  }

  private updateMorning(dt: number) {
    const s = this.s;
    const m = s.m!;
    // 長押し：一定の時間を超えたら掘りはじめる
    if (this.press && !this.press.digging) {
      this.press.t += dt;
      if (this.press.t >= HOLD) {
        const c = this.press.cell;
        if (diggable(m, c)) {
          this.press.digging = true;
          dig(s, c, true);
          this.usedDig = true;
        }
      }
    }
    if (m.probing) this.probePh = Math.min(1, this.probePh + dt * 3);
    else this.probePh = 0;
    if (m.walk) this.walkPh += dt * 3;
    step(s, dt);
    // ざくざく（掘っている間）
    if (m.holding && !m.walk && m.digCell >= 0 && !m.opened && !m.closed) {
      this.digSnd -= dt;
      if (this.digSnd <= 0) {
        const k = Math.min(1, m.held / BAL.dig.ramp);
        this.digSnd = 0.26 - k * 0.1;
        this.sfx.dig(k);
        const { x, y } = this.cellCenter(m.digCell);
        for (let i = 0; i < 5; i++)
          this.particles.push({ x: x + rnd(-8, 8), y: y + rnd(-6, 6), vx: rnd(-90, 90), vy: rnd(-200, -90), life: 0.5, max: 0.5, col: '#ffffff', r: rnd(2, 4) });
      }
    }
    // 遅れの秒を刻む
    if (m.late && !m.opened && !m.closed) {
      const lm = Math.floor(m.clock - BAL.clock.open);
      if (lm !== this.lastLateMin && lm % 5 === 0) this.sfx.tick();
      this.lastLateMin = lm;
    }
    for (const e of drain(s)) this.onEvent(e);
    if (this.bubble) this.bubble.t += dt;
    if (this.doneT >= 0) {
      this.doneT += dt;
      if (this.doneT > 2.2) this.go('result');
    }
  }

  private onEvent(e: GameEvent) {
    const s = this.s;
    const m = s.m!;
    switch (e.t) {
      case 'probe':
        this.sfx.probe(e.feel);
        this.popAt(e.cell, FEEL_NAME[e.feel], e.feel === 'flat' ? '#a8471c' : '#33507a', 15);
        break;
      case 'dug': {
        if (e.obj < 0) {
          this.sfx.nothing();
          this.popAt(e.cell, 'なにもない…', '#6a7a8a', 14);
        }
        const { x, y } = this.cellCenter(e.cell);
        for (let i = 0; i < 14; i++)
          this.particles.push({ x, y, vx: rnd(-160, 160), vy: rnd(-260, -80), life: 0.7, max: 0.7, col: '#ffffff', r: rnd(2, 5) });
        break;
      }
      case 'found': {
        const o = m.objs[e.obj];
        if (e.obj !== m.store) {
          this.sfx.found(KINDS[o.kind].clue.t !== 'none');
          this.bubble = { kind: o.kind, line: o.line, t: 0 };
        }
        this.shake = 0.3;
        break;
      }
      case 'store':
        this.sfx.store();
        this.banner = { title: 'あった！', sub: '入口を掘って 開店だ', col: CHAINS[s.chain].col, life: 1.8, max: 1.8 };
        this.bubble = null;
        break;
      case 'open':
        this.sfx.open();
        this.banner = {
          title: '開店！',
          sub: m.late ? `${clockText(m.clock)}（${lateText(Math.ceil(m.clock - BAL.clock.open))} 遅れ）` : `${clockText(m.clock)}　間に合った！ 始末書なし`,
          col: m.late ? RED : '#3f9a5a',
          life: 2.2,
          max: 2.2,
        };
        this.doneT = 0;
        break;
      case 'late':
        this.sfx.late();
        this.banner = { title: '6:00 を過ぎた', sub: '遅れた分だけ 売上が減り、始末書が重くなる', col: RED, life: 1.8, max: 1.8 };
        this.shake = 0.5;
        break;
      case 'closed':
        this.sfx.kubi();
        this.banner = { title: '臨時休業…', sub: '翌1:00 までに 開けられなかった', col: RED, life: 2.2, max: 2.2 };
        this.doneT = 0;
        break;
      case 'result':
        save(s);
        break;
    }
  }

  private cellCenter(c: number) {
    const { cs, x0, y0 } = this.grid;
    const { x, y } = cellXY(this.s.m!, c);
    return { x: x0 + (x + 0.5) * cs, y: y0 + (y + 0.5) * cs };
  }

  private popAt(c: number, t: string, col: string, size: number) {
    const { x, y } = this.cellCenter(c);
    this.pops.push({ x, y: y - 20, text: t, col, size, life: 1.1, max: 1.1 });
  }

  private startMorning() {
    startMorning(this.s);
    drain(this.s);
    this.particles = [];
    this.pops = [];
    this.banner = { title: 'さがせ！', sub: '開店 6:00 まで', col: '#33507a', life: 1.2, max: 1.2 };
    this.bubble = null;
    this.press = null;
    this.doneT = -1;
    this.lastLateMin = -1;
    this.go('morning');
  }

  /** 書類を読んだあと */
  private next() {
    const s = this.s;
    const fired = !!s.last?.fired;
    nextWeek(s);
    save(s);
    this.queue = [];
    if (fired) this.queue.push('kubi');
    if (s.spring) this.queue.push('spring');
    this.queue.push(s.phase === 'retired' ? 'retired' : 'night');
    this.go(this.queue.shift()!);
  }

  private advanceQueue() {
    if (this.screen === 'spring') {
      this.s.spring = false;
      save(this.s);
    }
    this.go(this.queue.shift() ?? 'night');
  }

  // ---------------------------------------------------------------- 描画

  private draw() {
    const c = this.ctx;
    c.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
    this.pen.begin(Math.floor(this.time * 4));
    this.btns = [];
    c.save();
    if (this.shake > 0) c.translate(rnd(-1, 1) * this.shake * 8, rnd(-1, 1) * this.shake * 6);
    switch (this.screen) {
      case 'title':
        this.drawTitle();
        break;
      case 'night':
        this.drawNight();
        break;
      case 'morning':
        this.drawMorning();
        break;
      case 'result':
        this.drawResult();
        break;
      case 'kubi':
        this.drawKubi();
        break;
      case 'spring':
        this.drawSpring();
        break;
      case 'retired':
        this.drawRetired();
        break;
    }
    c.restore();
  }

  private sky(top: string, bottom: string) {
    const c = this.ctx;
    const g = c.createLinearGradient(0, 0, 0, this.H);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    c.fillStyle = g;
    c.fillRect(-20, -20, W + 40, this.H + 40);
  }

  private snowfall(alpha: number) {
    const c = this.ctx;
    c.fillStyle = `rgba(255,255,255,${alpha})`;
    for (const f of this.flakes) {
      c.beginPath();
      c.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      c.fill();
    }
  }

  private button(label: string, x: number, y: number, w: number, h: number, fn: () => void, col = '#33507a', size = 20) {
    this.pen.rect(x, y, w, h, { fill: col, lw: 2.5 }, 12);
    text(this.ctx, label, x + w / 2, y + h / 2 + 1, size, '#fff');
    this.btns.push({ x, y, w, h, fn });
  }

  private muteButton() {
    const x = W - 46;
    const y = 10;
    this.pen.rect(x, y, 36, 30, { fill: 'rgba(255,255,255,0.85)', lw: 2 }, 8);
    text(this.ctx, this.sfx.muted ? '音×' : '音', x + 18, y + 16, 13);
    this.btns.push({
      x,
      y,
      w: 36,
      h: 30,
      fn: () => {
        this.sfx.setMuted(!this.sfx.muted);
        savePref('muted', this.sfx.muted ? '1' : '0');
      },
    });
  }

  // ---- タイトル

  private drawTitle() {
    const c = this.ctx;
    const H = this.H;
    this.sky('#3a4a6a', '#9fb4cc');
    this.snowfall(0.8);
    // 雪に埋もれた店（看板だけ出ている）
    drawStoreFront(this.pen, W / 2 - 90, H * 0.66, 180, 0, 1, true);
    this.pen.ellipse(W / 2, H * 0.68 + 60, W * 0.75, 110, { fill: SNOW, lw: 2.5 }, 0, Math.PI, Math.PI * 2);
    c.fillStyle = SNOW;
    c.fillRect(-20, H * 0.68 + 58, W + 40, H);
    drawYukio(this.pen, W / 2 + 96, H * 0.68 + 10, 1.3, { walk: 0, pose: 'dig', ph: this.time * 1.5 });
    text(c, 'コンビニは', W / 2, H * 0.17, 40, '#fff', 'center', INK);
    text(c, '雪に埋もれました。', W / 2, H * 0.17 + 52, 36, '#fff', 'center', INK);
    text(c, '店長・冬野雪夫、40歳。開店は 6:00。', W / 2, H * 0.17 + 104, 15, '#fff', 'center', 'rgba(30,40,60,0.8)');
    const has = this.s.mornings > 0 && this.s.phase !== 'retired';
    this.button(has ? 'つづきから' : 'はじめる', W / 2 - 110, H - 130, 220, 56, () => this.resume(), '#d9534a', 22);
    if (has) {
      text(c, `${this.s.year + 1}年目 ${weekName(this.s.week)}・雪夫 ${ageOf(this.s)}歳`, W / 2, H - 56, 14, INK);
    }
    this.muteButton();
  }

  // ---- 前の晩

  private drawNight() {
    const s = this.s;
    const c = this.ctx;
    const H = this.H;
    this.sky('#141c33', '#34466a');
    this.snowfall(0.85);
    // 見出し
    text(c, `${s.year + 1}年目　${weekName(s.week)}`, 20, 30, 20, '#fff', 'left');
    text(c, `雪夫 ${ageOf(s)}歳`, 20, 58, 15, '#cfe0f0', 'left');
    text(c, `${CHAINS[s.chain].name} ${TOWNS[s.town]}店`, 20, 82, 15, '#cfe0f0', 'left');
    this.gyosekiBar(20, 100, 220, s.gyoseki, '#cfe0f0');
    this.muteButton();
    // 店とパートさん
    const gy = H * 0.7;
    c.fillStyle = '#e8eef5';
    c.fillRect(-20, gy, W + 40, H);
    drawStoreFront(this.pen, W / 2 - 40, gy, 170, s.chain, 0.4, true);
    drawPart(this.pen, 80, gy + 4, 1.5, s.chain, Math.abs(Math.sin(this.time * 9)) * (this.screenT < 2 ? 1 : 0));
    drawYukio(this.pen, 132, gy + 4, 1.4, { walk: 0, pose: 'stand', ph: 0 });
    // ふきだし（天気）
    const bx = 24;
    const by = H * 0.3;
    const bw = W - 48;
    const lines = wrap(c, s.forecast, bw - 110, 17);
    const bh = Math.max(96, 44 + lines.length * 24);
    this.pen.rect(bx, by, bw, bh, { fill: CREAM, lw: 2.5 }, 14);
    this.pen.poly([bx + 50, by + bh - 1, bx + 66, by + bh + 22, bx + 78, by + bh - 1], { fill: CREAM, lw: 2.5 });
    c.fillStyle = CREAM;
    c.fillRect(bx + 50, by + bh - 4, 28, 5);
    text(c, `パートの ${s.part}さん`, bx + 16, by + 20, 13, '#7a6a5a', 'left');
    lines.forEach((l, i) => text(c, l, bx + 16, by + 46 + i * 24, 17, INK, 'left'));
    // 雪の量のアイコン
    const n = s.nextSnow === 'light' ? 1 : s.nextSnow === 'normal' ? 2 : 3;
    for (let i = 0; i < n; i++) flake(this.pen, bx + bw - 76 + i * 22 - (n - 1) * 6, by + 40, 9);
    text(c, `あしたの雪：${SNOW_NAME[s.nextSnow]}`, bx + bw - 56, by + 70, 12, '#33507a');
    this.button('朝へ（4:00）', W / 2 - 110, H - 96, 220, 58, () => this.startMorning(), '#d9534a', 21);
  }

  private gyosekiBar(x: number, y: number, w: number, g: number, labelCol: string) {
    const c = this.ctx;
    text(c, '本部の評価', x, y + 8, 12, labelCol, 'left');
    const bx = x + 74;
    const bw = w - 74;
    this.pen.rect(bx, y, bw, 16, { fill: '#3a4258', lw: 2 }, 8);
    const k = Math.max(0, Math.min(1, g / BAL.gyoseki.max));
    if (k > 0.02) this.pen.rect(bx, y, bw * k, 16, { fill: k < 0.3 ? RED : k < 0.6 ? '#f2b544' : '#5cb06a', lw: 2 }, 8);
    text(c, String(Math.round(g)), bx + bw + 8, y + 8, 13, labelCol, 'left');
  }

  // ---- 朝

  private drawMorning() {
    const s = this.s;
    const m = s.m!;
    const c = this.ctx;
    const { cs, gw, gh, x0, y0 } = this.grid;
    // 空は時計とともに明るくなる
    const k = Math.min(1, (m.clock - BAL.clock.start) / (BAL.clock.open - BAL.clock.start));
    this.sky(mix('#1d2742', '#8fb3d8', k), mix('#3a4a6c', '#dfe9f4', k));
    drawSnowGround(this.pen, x0, y0, cs, gw, gh, s.mornings * 17 + s.seed % 97);
    // 証言の扇形（掘りあてた人が教えてくれた、店のある方角）
    c.save();
    c.beginPath();
    c.rect(x0, y0, gw * cs, gh * cs);
    c.clip();
    for (const o of m.objs) {
      if (!o.found || o.kind === 'store') continue;
      const cl = KINDS[o.kind].clue;
      const oc = centerOf(o);
      const ox = x0 + oc.x * cs;
      const oy = y0 + oc.y * cs;
      if (cl.t === 'dir') {
        const a = (o.ang * Math.PI) / 180;
        const h = (cl.half * Math.PI) / 180;
        const R = cs * 14;
        c.fillStyle = 'rgba(255,190,60,0.2)';
        c.beginPath();
        c.moveTo(ox, oy);
        c.arc(ox, oy, R, a - h, a + h);
        c.closePath();
        c.fill();
        c.strokeStyle = 'rgba(220,140,30,0.75)';
        c.lineWidth = 2;
        c.setLineDash([6, 5]);
        c.beginPath();
        c.moveTo(ox + Math.cos(a - h) * R, oy + Math.sin(a - h) * R);
        c.lineTo(ox, oy);
        c.lineTo(ox + Math.cos(a + h) * R, oy + Math.sin(a + h) * R);
        c.stroke();
        c.setLineDash([]);
      } else if (cl.t === 'near') {
        c.strokeStyle = 'rgba(220,140,30,0.85)';
        c.fillStyle = 'rgba(255,190,60,0.14)';
        c.lineWidth = 2;
        c.setLineDash([6, 5]);
        c.beginPath();
        c.roundRect(ox - cs * 1.5, oy - cs * 1.5, cs * 3, cs * 3, 12);
        c.fill();
        c.stroke();
        c.setLineDash([]);
      }
    }
    c.restore();
    // マス
    for (let i = 0; i < m.cells.length; i++) {
      const cell = m.cells[i];
      const { x, y } = cellXY(this.s.m!, i);
      const px = x0 + x * cs;
      const py = y0 + y * cs;
      if (cell.obj >= 0 && m.objs[cell.obj].found) continue;
      if (cell.dug >= 1) drawEmptyPit(this.pen, px, py, cs);
      else if (cell.dug > 0) drawDigging(this.pen, px, py, cs, cell.dug);
      if (cell.poke && cell.dug < 1) drawPoke(this.pen, cell.poke, px + cs / 2, py + cs / 2, s.chain, this.time);
      if (cell.feel !== null && cell.dug < 1) drawFeel(this.pen, cell.feel, px + cs / 2, py + cs / 2 + (cell.poke ? 10 : 0));
    }
    // 掘りあてた物
    m.objs.forEach((o, i) => {
      if (!o.found) return;
      drawObj(this.pen, o, x0 + o.x * cs, y0 + o.y * cs, cs, { chain: s.chain, time: this.time, opened: m.opened, idx: i });
    });
    // 店を掘りあてたら、入口（まだ雪がある）
    if (m.found && !m.opened) {
      const { x, y } = cellXY(this.s.m!, m.entrance);
      const px = x0 + x * cs;
      const py = y0 + y * cs;
      this.pen.rect(px + 3, py + 3, cs - 6, cs - 6, { fill: SNOW, stroke: SNOW_D, lw: 2 }, 8);
      if (m.cells[m.entrance].dug > 0) drawDigging(this.pen, px, py, cs, m.cells[m.entrance].dug);
      const b = Math.sin(this.time * 6) * 4;
      this.pen.poly([px + cs / 2 - 9, py - 16 + b, px + cs / 2 + 9, py - 16 + b, px + cs / 2, py - 4 + b], { fill: '#f2b544', lw: 2 });
      text(c, '入口', px + cs / 2, py + cs / 2, 13, '#a8471c', 'center', '#fff');
    }
    // 雪夫
    const pose = m.probing ? 'probe' : m.holding && !m.walk && m.digCell >= 0 ? 'dig' : 'stand';
    drawYukio(this.pen, x0 + m.px * cs, y0 + m.py * cs + cs * 0.32, cs / 48, {
      walk: m.walk ? this.walkPh : 0,
      pose,
      ph: pose === 'dig' ? this.time * 3 : this.probePh,
    });
    // 雪しぶき
    for (const p of this.particles) {
      c.globalAlpha = Math.max(0, p.life / p.max);
      c.fillStyle = p.col;
      c.strokeStyle = 'rgba(120,150,185,0.6)';
      c.lineWidth = 1;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.globalAlpha = 1;
    for (const p of this.pops) {
      c.globalAlpha = Math.min(1, p.life / p.max * 2);
      text(c, p.text, p.x, p.y, p.size, p.col, 'center', '#fff');
    }
    c.globalAlpha = 1;
    this.drawHeader();
    this.drawPanel(y0 + gh * cs + 12);
    this.drawBanner();
  }

  private drawHeader() {
    const s = this.s;
    const m = s.m!;
    const c = this.ctx;
    this.pen.rect(8, 6, W - 16, HEAD - 8, { fill: 'rgba(251,246,233,0.95)', lw: 2.5 }, 12);
    const late = m.clock > BAL.clock.open;
    text(c, clockText(m.clock), 26, 42, clockText(m.clock).length > 5 ? 30 : 40, late ? RED : INK, 'left');
    if (late) text(c, `+${lateText(Math.ceil(m.clock - BAL.clock.open))} 遅れ`, 132, 30, 16, RED, 'left');
    else text(c, `開店 6:00 まで あと ${Math.ceil((BAL.clock.open - m.clock) / MIN_PER_SEC)}秒`, 132, 30, 13, '#33507a', 'left');
    // 開店までの残り（バー）
    const k = Math.min(1, (m.clock - BAL.clock.start) / (BAL.clock.open - BAL.clock.start));
    this.pen.rect(132, 46, 120, 12, { fill: '#dfe6ee', lw: 1.8 }, 6);
    if (k > 0.02) this.pen.rect(132, 46, 120 * k, 12, { fill: late ? RED : k > 0.75 ? '#f2b544' : '#6aa6d8', lw: 1.8 }, 6);
    text(c, weekName(s.week), W - 26, 26, 13, INK, 'right');
    text(c, `雪：${SNOW_NAME[m.snow]}`, W - 26, 48, 13, '#33507a', 'right');
    text(c, `評価 ${Math.round(s.gyoseki)}`, W - 26, 68, 12, s.gyoseki < 30 ? RED : '#7a6a5a', 'right');
  }

  /** 下の欄：掘りあてた人の一言（顔と1行）。はじめのうちは操作の説明 */
  private drawPanel(y: number) {
    const s = this.s;
    const m = s.m!;
    const c = this.ctx;
    const h = Math.min(110, this.H - y - 8);
    if (h < 40) return;
    this.pen.rect(10, y, W - 20, h, { fill: 'rgba(251,246,233,0.95)', lw: 2.5 }, 12);
    if (this.bubble) {
      const pop = Math.min(1, this.bubble.t * 6);
      c.save();
      c.translate(52, y + h / 2);
      c.scale(pop, pop);
      drawPortrait(this.pen, this.bubble.kind, 0, 0, s.chain);
      c.restore();
      const lines = wrap(c, this.bubble.line, W - 130, 16);
      lines.slice(0, 3).forEach((l, i) => text(c, l, 96, y + h / 2 - ((Math.min(3, lines.length) - 1) * 22) / 2 + i * 22, 16, INK, 'left'));
      return;
    }
    let hint: string[];
    if (m.found && !m.opened) hint = ['店が見つかった！', '「入口」を長押しで掘って 開店'];
    else if (s.mornings < 3 && (!this.usedProbe || !this.usedDig))
      hint = ['タップ：ゾンデ棒で刺す（下に何があるか）', '長押し：掘る（押しつづけるほど速い）', '店は ひらたい屋根で 2×2 マス'];
    else if (s.mornings < 3) hint = ['外れの家を掘ると、店の方角を教えてくれる', 'のぼり旗の色にも注意（よその店かも）'];
    else hint = ['店は ひらたい屋根で 2×2 マス'];
    hint.forEach((l, i) => text(c, l, W / 2, y + h / 2 - ((hint.length - 1) * 22) / 2 + i * 22, 14, '#33507a'));
  }

  private drawBanner() {
    const b = this.banner;
    if (!b) return;
    const c = this.ctx;
    const t = 1 - b.life / b.max;
    const a = t < 0.15 ? t / 0.15 : b.life < 0.3 ? b.life / 0.3 : 1;
    c.globalAlpha = a;
    const y = this.H * 0.42;
    this.pen.rect(20, y - 44, W - 40, 88, { fill: b.col, lw: 3 }, 14);
    text(c, b.title, W / 2, y - 12, 34, '#fff');
    text(c, b.sub, W / 2, y + 24, 15, '#fff');
    c.globalAlpha = 1;
  }

  // ---- 1日の終わり（売上と始末書）

  private drawResult() {
    const s = this.s;
    const r = s.last!;
    const c = this.ctx;
    const H = this.H;
    this.sky('#cbb994', '#a8946c');
    const doc = writePaper(r, s.part);
    // 本日の売上
    this.pen.rect(16, 14, W - 32, 82, { fill: CREAM, lw: 2.2 }, 10);
    text(c, '本日の売上（6:00〜翌1:00）', 30, 32, 12, '#7a6a5a', 'left');
    text(c, yen(r.sales), W / 2, 58, 30, r.lost > 0 ? INK : '#3f9a5a');
    text(c, r.lost > 0 ? `いつもの日 ${yen(r.full)} → 遅れで −${yen(r.lost)}` : 'いつもどおりの売上', W / 2, 84, 12, r.lost > 0 ? RED : '#3f9a5a');
    // 紙
    const px = 18;
    const pw = W - 36;
    const py = 110;
    const bodyLines = doc.body.flatMap((l) => wrap(c, l, pw - 40, 15));
    const none = doc.kind === 'none';
    const ph = Math.min(H - py - 160, (none ? 150 : 176) + bodyLines.length * 23);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(px + 6, py + 8, pw, ph);
    this.pen.rect(px, py, pw, ph, { fill: '#fffdf6', lw: 2.2, amp: 0.6 }, 2);
    if (none) {
      text(c, doc.title, W / 2, py + 40, 28, '#3f9a5a');
      doc.head.forEach((l, i) => text(c, l, W / 2, py + 72 + i * 18, 12, '#5a4a3a'));
      bodyLines.forEach((l, i) => text(c, l, px + 20, py + 124 + i * 23, 15, INK, 'left'));
      // 書かずに済んだ（はなまる）
      if (this.screenT > 0.4) {
        if (!this.stamped) {
          this.stamped = true;
          this.sfx.spring();
        }
        const k = Math.min(1, (this.screenT - 0.4) * 5);
        c.save();
        c.translate(px + pw - 46, py + 40);
        c.scale(k, k);
        this.pen.circle(0, 0, 24, { stroke: '#e8743b', lw: 3 });
        this.pen.circle(0, 0, 16, { stroke: '#e8743b', lw: 2.4 });
        c.restore();
      }
    } else {
      text(c, doc.title, px + 22, py + 34, r.closed ? 22 : 28, RED, 'left');
      doc.head.forEach((l, i) => text(c, l, px + 22, py + 66 + i * 17, 11, '#5a4a3a', 'left'));
      // 確認の判子の欄（重いほど上の人まで押される）
      const bw = 34;
      const bx0 = px + pw - 12 - bw * STAMPERS.length;
      const by = py + 54;
      STAMPERS.forEach((name, i) => {
        const bx = bx0 + i * bw;
        this.pen.rect(bx, by, bw, 46, { fill: '#fffdf6', lw: 1.4, amp: 0.3 }, 0);
        this.pen.line(bx, by + 14, bx + bw, by + 14, { lw: 1.2, amp: 0.3 });
        text(c, name, bx + bw / 2, by + 7.5, name.length > 2 ? 8 : 9, '#5a4a3a');
        if (i >= doc.stamps) return;
        const at = 0.5 + i * 0.32;
        const st = this.screenT - at;
        if (st < 0) return;
        if (this.stampN <= i) {
          this.stampN = i + 1;
          this.sfx.stamp();
          this.shake = 0.18 + i * 0.05;
        }
        const k = st < 0.1 ? 1.7 - st * 7 : 1;
        c.save();
        c.translate(bx + bw / 2, by + 30);
        c.scale(k, k);
        c.rotate(-0.15 + i * 0.07);
        this.pen.circle(0, 0, 12, { stroke: RED, lw: 2 });
        text(c, i === 0 ? '冬野' : name.slice(0, 2), 0, 1, 8, RED);
        c.restore();
      });
      bodyLines.forEach((l, i) => text(c, l, px + 20, py + 124 + i * 23, 15, INK, 'left'));
      text(c, '店長　冬野 雪夫', px + pw - 20, py + ph - 22, 14, INK, 'right');
    }
    // 業績
    const gy = py + ph + 18;
    this.gyosekiBar(26, gy, 230, r.gyoseki, INK);
    const d = Math.round(r.delta * 10) / 10;
    text(c, d >= 0 ? `+${d}` : String(d), W - 26, gy + 8, 16, d >= 0 ? '#3f9a5a' : RED, 'right');
    if (r.fired) text(c, '評価が 0 になってしまった…', W / 2, gy + 36, 16, RED);
    // 雪夫
    c.save();
    c.translate(58, H - 100);
    c.rotate(none ? 0 : 0.12);
    drawYukio(this.pen, 0, 0, 1.4, { walk: 0, pose: 'stand', ph: 0 });
    c.restore();
    text(c, none ? 'よかった…' : r.fired ? '…' : '申し訳ありません', 92, H - 138, 14, '#5a4a3a', 'left');
    const ready = 0.8 + doc.stamps * 0.32;
    if (this.screenT > ready) {
      this.button('つぎへ', W / 2 - 50, H - 76, 170, 54, () => this.next(), r.fired ? RED : '#33507a', 21);
      if (!none) this.button('Xで見せる', W - 124, H - 132, 106, 38, () => this.share(doc.title + '\n' + doc.body.join('\n')), '#3a3f47', 14);
    }
  }
  private stamped = false;
  private stampN = 0;

  private share(body: string) {
    // 公開先（GitHub Pages）で遊んでいるときだけ、ゲームのリンクを入れる
    const hosted = /^https?:$/.test(location.protocol) && !/claude|anthropic|usercontent|localhost/.test(location.hostname);
    const url = hosted ? `\n${location.origin}${location.pathname}` : '';
    const b = body.length > 100 ? body.slice(0, 99) + '…' : body;
    const t = `${b}\n店長 冬野雪夫\n#コンビニは雪に埋もれました${url}`;
    window.open('https://x.com/intent/post?text=' + encodeURIComponent(t), '_blank', 'noopener');
  }

  // ---- クビ → 再就職

  private drawKubi() {
    const s = this.s;
    const r = s.last!;
    const c = this.ctx;
    const H = this.H;
    this.sky('#2a2f3a', '#4a5262');
    this.snowfall(0.5);
    this.pen.rect(24, 30, W - 48, 210, { fill: '#fffdf6', lw: 2.2 }, 2);
    text(c, '解雇通知', W / 2, 70, 28, RED);
    text(c, '冬野 雪夫 殿', 48, 116, 16, INK, 'left');
    text(c, `${CHAINS[r.chain].name} ${TOWNS[r.town]}店`, 48, 150, 15, INK, 'left');
    text(c, '店長の任を解く。', 48, 176, 15, INK, 'left');
    text(c, '本部', W - 52, 214, 15, INK, 'right');
    if (this.screenT > 1.0) {
      text(c, '…でも、北海道のコンビニは', W / 2, 282, 16, '#fff');
      text(c, 'いつも店長を募集している。', W / 2, 306, 16, '#fff');
    }
    if (this.screenT > 2.0) {
      const gy = H - 150;
      c.fillStyle = '#e8eef5';
      c.fillRect(-20, gy, W + 40, H);
      drawStoreFront(this.pen, W / 2 - 80, gy, 160, s.chain, 0.3, true);
      drawYukio(this.pen, W / 2 + 110, gy + 4, 1.4, { walk: 0, pose: 'stand', ph: 0 });
      text(c, '再就職', W / 2, 360, 26, '#f2b544', 'center', INK);
      text(c, `${CHAINS[s.chain].name} ${TOWNS[s.town]}店 の店長になった`, W / 2, 398, 15, '#fff');
      text(c, `パートの ${s.part}さん「よろしくね、店長」`, W / 2, 426, 14, '#cfe0f0');
      this.button('つぎへ', W / 2 - 90, H - 80, 180, 52, () => this.advanceQueue(), '#d9534a', 20);
    }
  }

  // ---- 春

  private drawSpring() {
    const s = this.s;
    const w = s.lastWinter!;
    const c = this.ctx;
    const H = this.H;
    this.sky('#9fc8e8', '#e8f2d8');
    text(c, '春になった。', W / 2, 80, 34, INK);
    text(c, `雪夫 ${w.age}歳の冬のまとめ`, W / 2, 124, 16, '#5a4a3a');
    const sheets = w.papers.s1 + w.papers.s2 + w.papers.s3 + w.papers.s4 + w.papers.s5 + w.papers.kyugyo;
    const heavy = w.papers.s4 + w.papers.s5 + w.papers.kyugyo;
    const rows: [string, string, string][] = [
      ['始末書なしの日', `${w.papers.none}日`, '#3f9a5a'],
      ['書いた始末書', `${sheets}枚`, sheets ? RED : '#9a8a7a'],
      ['うち 社長まで判子が回った', `${heavy}枚`, heavy ? RED : '#9a8a7a'],
      ['うち 臨時休業', `${w.papers.kyugyo}日`, w.papers.kyugyo ? RED : '#9a8a7a'],
      ['この冬の売上', yen(w.sales), INK],
    ];
    rows.forEach(([name, v, col], i) => {
      const y = 176 + i * 40;
      this.pen.rect(30, y - 17, W - 60, 34, { fill: '#fffdf6', lw: 1.8 }, 8);
      text(c, name, 44, y, 14, INK, 'left');
      text(c, v, W - 44, y, 15, col, 'right');
    });
    this.gyosekiBar(48, 176 + 5 * 40 + 6, W - 130, w.gyoseki, INK);
    text(c, `${ageOf(s)}歳の冬へ。定年まで あと ${BAL.career.endAge - ageOf(s)}年`, W / 2, H - 120, 15, '#33507a');
    this.button('つぎの冬へ', W / 2 - 100, H - 88, 200, 56, () => this.advanceQueue(), '#3f9a5a', 21);
  }

  // ---- 定年

  private drawRetired() {
    const s = this.s;
    const c = this.ctx;
    const H = this.H;
    this.sky('#f2c98a', '#f7e7c8');
    text(c, '定年。', W / 2, 90, 44, INK);
    const line = careerLine(s);
    wrap(c, line, W - 60, 17).forEach((l, i) => text(c, l, W / 2, 160 + i * 28, 17, INK));
    const stats: [string, string][] = [
      ['働いた店', `${s.stores}店`],
      ['クビ', `${s.kubi}回`],
      ['始末書なしの日', `${s.papers.none}日`],
      ['遅れた時間', lateText(s.lateTotal)],
      ['20年の売上', yen(s.salesTotal)],
      ['掘りあてた物', `${s.seen.length}種類`],
    ];
    stats.forEach(([k, v], i) => {
      const y = 280 + i * 34;
      text(c, k, 60, y, 15, '#5a4a3a', 'left');
      text(c, v, W - 60, y, 16, INK, 'right');
    });
    drawYukio(this.pen, W / 2, H - 170, 1.6, { walk: 0, pose: 'stand', ph: 0 });
    this.button('Xで見せる', W / 2 - 150, H - 96, 140, 52, () => this.share(line), '#3a3f47', 17);
    this.button('40歳から もう一度', W / 2 + 10, H - 96, 150, 52, () => {
      clearSave();
      this.s = newState((Math.random() * 1e9) | 0);
      this.go('night');
    }, '#d9534a', 15);
  }
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const snowAmt = (s: Snow) => (s === 'light' ? 0 : s === 'normal' ? 1 : 2.5);

function mix(a: string, b: string, k: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = p(a);
  const y = p(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`;
}

function flake(pen: Pen, x: number, y: number, r: number) {
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    pen.line(x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r, { stroke: '#6aa6d8', lw: 2.2 });
  }
}

