// 画面・入力・演出。ルールは logic.ts、数値は balance.ts、書類の文は paper.ts
// M0：前の晩（パートさんの天気）→ 朝（刺す・掘る・聞き込み）→ 書類 → 次の週。クビなら再就職、冬が終われば春、60歳で定年
// M1：前の晩にホームセンター（道具を買う）。M2：バックヤード（道具を持たせる）、履歴書、朝の社員、辞令（栄転）
// 手応え（刺す音、ざくざく、雪しぶき、判子）は最初の版から入れる（docs/lessons.md）
import { Sfx, type SongId } from './audio';
import { BAL, MIN_PER_SEC, baitoUp, SHOP, STAFF_TYPES, STAMPERS, type Snow, type StaffType, TOOLS, type ToolId } from './balance';
import { CHAINS, EXAM_TALK, FEEL_NAME, KINDS, LEAVING_TALK, type ObjKind, STAFF_PR, STAFF_TALK, THANKS_PART, THANKS_TALK, TOWNS } from './data/world';
import {
  type GameEvent,
  type Notice,
  type Poke,
  type Staff,
  type State,
  ageOf,
  buy,
  cellXY,
  centerOf,
  clockText,
  dayName,
  dig,
  diggable,
  drain,
  equipStaff,
  equipYukio,
  hire,
  monthOf,
  nenName,
  newState,
  nextWeek,
  probe,
  sell,
  speedOf,
  startMorning,
  step,
  toolRank,
  yearsOf,
} from './logic';
import { careerLine, lateText, writePaper, writeReview, yen } from './paper';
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
import { YUKIO_LOOK, drawMachine, lookOf, drawToolIcon, isMachine, poleColor } from './render/gear';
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

type Screen =
  | 'title'
  | 'intro'
  | 'night'
  | 'morning'
  | 'result'
  | 'kubi'
  | 'spring'
  | 'review'
  | 'retired'
  | 'shop'
  | 'yard'
  | 'offer'
  | 'jirei'
  | 'farewell'
  | 'thanks';
/** 場面を出す お知らせ（辞めると言われた・最後の出勤・卒業・スパイ） */
const SCENE_KINDS: Notice['kind'][] = ['announce', 'bye', 'graduate', 'spy'];
const MINCHO = '"Noto Serif JP", "Yu Mincho", "YuMincho", "Hiragino Mincho ProN", serif';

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
    this.sfx.music('night');
    // 評価書の明朝体を先に読みこんでおく
    document.fonts?.load('600 13px "Noto Serif JP"', '店長業務評価書本部長所見総合').catch(() => {});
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
    // BGM：場面ごと。1日の終わり（始末書）とクビは しずかに（判子の音を聞かせる）
    const song: Record<Screen, SongId | null> = {
      title: 'night',
      intro: 'night',
      night: 'night',
      morning: 'morning',
      result: null,
      kubi: null,
      spring: 'spring',
      review: 'spring',
      retired: 'spring',
      shop: 'night',
      yard: 'night',
      offer: 'night',
      jirei: 'spring',
      farewell: 'night',
      thanks: 'spring',
    };
    this.sfx.music(song[sc]);
  }

  /** いまのセーブの場面から、画面を選ぶ */
  private resume() {
    const ph = this.s.phase;
    if (ph === 'night' && this.s.mornings === 0 && loadPref('intro') !== '1') {
      this.introPage = 0;
      this.go('intro');
    } else if (ph === 'retired') this.go('retired');
    else if (ph === 'result') this.go('result');
    else if (this.s.offer) this.go('offer');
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
    // ざくざく（掘っている間。社員が掘っていても）
    const me = m.holding && !m.walk && m.digCell >= 0;
    const crewCell = m.crew.find((cr) => cr.act === 'dig')?.target ?? -1;
    if ((me || crewCell >= 0) && !m.opened && !m.closed) {
      this.digSnd -= dt;
      if (this.digSnd <= 0) {
        const k = me ? Math.min(1, m.held / BAL.dig.ramp) : 0.4;
        this.digSnd = 0.26 - k * 0.1;
        this.sfx.dig(k);
        const { x, y } = this.cellCenter(me ? m.digCell : crewCell);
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
    // 社員の ひとこと（掘っている人は ときどき しゃべる）
    for (const [k, v] of this.crewTalk) {
      v.t += dt;
      if (v.t > 2.4) this.crewTalk.delete(k);
    }
    for (const cr of m.crew) if (cr.act === 'dig' && !this.crewTalk.has(cr.sid) && Math.random() < dt / 5) this.crewSay(cr.sid, 'dig');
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
        if (e.by !== undefined && Math.random() < 0.45) this.crewSay(e.by, 'probe');
        this.sfx.probe(e.feel);
        this.popAt(e.cell, FEEL_NAME[e.feel], e.feel === 'flat' ? '#a8471c' : '#33507a', 15);
        // 金属探知機の結果は 言葉で出す（M2.2：奥さん「×の上の ！や○ のマークは意味がわからない」）
        if (m.cells[e.cell].near !== null) {
          const near = m.cells[e.cell].near;
          this.sfx.detect(!!near);
          this.popAt(e.cell, near ? 'ピピッ！ 近くに店がある' : '近くに 店は ない', near ? '#d0611f' : '#6a7a8a', 13, -44, 1.8); // マスの下に出す（上は 手ざわりの言葉）
        }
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
        for (const cr of m.crew) this.crewSay(cr.sid, 'found');
        this.sfx.store();
        this.banner = { title: 'あった！', sub: '入口を掘って 開店だ', col: CHAINS[s.chain].col, life: 1.8, max: 1.8 };
        this.bubble = null;
        break;
      case 'open':
        this.sfx.open();
        this.banner = {
          title: '開店！',
          sub: m.late ? `${clockText(m.clock)}（${lateText(Math.ceil(m.clock - BAL.clock.open))} 遅れ）` : `${clockText(m.clock)}に見つけた。6:00 に開店！`,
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

  private crewTalk = new Map<number, { text: string; t: number }>();

  /** 社員が しゃべる（種類ごとの せりふ。M2.1：奥さん「社員にも個性がほしい」） */
  private crewSay(sid: number, when: 'probe' | 'dig' | 'found') {
    const m = this.s.m;
    const cr = m?.crew.find((x) => x.sid === sid);
    if (!cr) return;
    const T = STAFF_TALK[cr.type];
    const heavy = when === 'dig' && isMachine(cr.tool) && T.heavy;
    const list = heavy ? T.heavy! : T[when];
    if (!list.length) return;
    this.crewTalk.set(sid, { text: list[Math.floor(Math.random() * list.length)], t: 0 });
  }

  /** 小さい吹き出し（x, y は しっぽの先） */
  private talkBubble(str: string, x: number, y: number, alpha = 1, size = 11) {
    const c = this.ctx;
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, alpha));
    const lines = wrap(c, str, 170, size);
    c.font = `600 ${size}px "Klee One", sans-serif`;
    const w = Math.min(184, Math.max(...lines.map((l) => c.measureText(l).width)) + 16);
    const h = lines.length * (size + 4) + 10;
    const bx = Math.max(6, Math.min(W - 6 - w, x - w / 2));
    const by = y - 8 - h;
    this.pen.rect(bx, by, w, h, { fill: '#ffffff', lw: 1.6 }, 8);
    this.pen.poly([x - 5, by + h - 1, x + 5, by + h - 1, x, y], { fill: '#ffffff', lw: 1.6 });
    c.fillStyle = '#ffffff';
    c.fillRect(x - 4, by + h - 3, 8, 3);
    lines.forEach((l, i) => text(c, l, bx + w / 2, by + 5 + (size + 4) * (i + 0.5), size, INK));
    c.restore();
  }

  /** 前の晩：社員とバイトが ならぶ。順番に「お疲れさまでした」（M2.1：奥さん） */
  private drawCrewLine(gy: number) {
    const s = this.s;
    const c = this.ctx;
    const people: Staff[] = [...s.staff, ...s.baito];
    if (!people.length) return;
    const step = Math.min(46, (W - 200) / people.length);
    const xs = people.map((_, i) => 206 + i * step);
    people.forEach((p, i) => {
      drawYukio(this.pen, xs[i], gy + 6, 1.15, { walk: 0, pose: 'stand', ph: 0, look: lookOf(p.type, p.name) });
      text(c, p.name, xs[i], gy + 20, 10, INK);
      text(c, `${yearsOf(s, p)}年目`, xs[i], gy + 33, 9, '#7a6a5a');
    });
    // しゃべる人は 3秒ごとに交代
    const k = Math.floor(this.screenT / 3);
    const i = (k + s.mornings) % people.length;
    const p = people[i];
    const nextMonth = monthOf(s);
    const list = p.leaving ? LEAVING_TALK : p.type === 'baito' && nextMonth === 2 ? EXAM_TALK : STAFF_TALK[p.type].night;
    const line = list[(k + s.mornings * 7 + p.id) % list.length];
    const t = this.screenT % 3;
    this.talkBubble(line, xs[i], gy - 72, Math.min(1, t * 5, (3 - t) * 5));
  }

  // ---- 社員の場面（「来月で辞めます」・最後の出勤・バイトの卒業・スパイ。M2.1：奥さん「辞めるときの演出がほしい」）

  private farewells: Notice[] = [];
  private fwIdx = 0;

  private drawFarewell() {
    const n = this.farewells[this.fwIdx];
    if (!n) {
      this.advanceQueue();
      return;
    }
    const c = this.ctx;
    const H = this.H;
    this.sky('#252a3d', '#4a4f66');
    const head: Record<string, string> = { announce: '話がある', bye: '最後の出勤', graduate: '卒業', spy: 'ある朝' };
    text(c, head[n.kind] ?? '', W / 2, 46, 22, '#fff');
    const gy = H * 0.66;
    c.fillStyle = '#3a3f55';
    c.fillRect(-20, gy, W + 40, H);
    if (n.kind === 'spy') {
      // ロッカーと 落ちていた社員証
      this.pen.rect(W / 2 - 50, gy - 170, 100, 170, { fill: '#8a93a3', lw: 2.5 }, 4);
      this.pen.line(W / 2, gy - 170, W / 2, gy, { lw: 2 });
      for (const dx of [-30, 20]) this.pen.rect(W / 2 + dx, gy - 150, 12, 4, { fill: '#5a6270', lw: 1.2 }, 1);
      c.save();
      c.translate(W / 2 + 70, gy + 26);
      c.rotate(-0.3);
      this.pen.rect(-26, -16, 52, 34, { fill: '#ffffff', lw: 2 }, 4);
      this.pen.rect(-26, -16, 52, 9, { fill: '#5a6270', lw: 1.6 }, 2);
      text(c, 'しばれ堂', 0, 6, 10, INK);
      c.restore();
    } else if (n.type) {
      const sc = 2.6;
      const bob = n.kind === 'graduate' ? Math.abs(Math.sin(this.time * 4)) * 4 : 0;
      drawYukio(this.pen, W / 2, gy + 4 - bob, sc, { walk: 0, pose: 'stand', ph: 0, look: lookOf(n.type ?? 'veteran', n.who ?? '') });
      if (n.kind === 'bye' || n.kind === 'graduate') {
        // 花束
        this.pen.line(W / 2 + 26, gy - 40, W / 2 + 34, gy - 90, { stroke: '#3f7a4a', lw: 3 });
        for (const [dx, dy, col] of [[0, 0, '#e8743b'], [10, 6, '#f2b544'], [-8, 8, '#e89ab0'], [4, 14, '#ffffff']] as [number, number, string][])
          this.pen.circle(W / 2 + 34 + dx, gy - 96 + dy, 7, { fill: col, lw: 1.4 });
      }
    }
    // ことば
    if (n.say && this.screenT > 0.4) {
      const lines = n.say.split('\n').flatMap((l) => wrap(c, l, W - 80, 16));
      const bh = 26 + lines.length * 26;
      const by = Math.min(gy - 190 - bh, H * 0.42 - bh);
      this.pen.rect(24, Math.max(80, by), W - 48, bh, { fill: CREAM, lw: 2.5 }, 14);
      lines.forEach((l, i) => text(c, l, 44, Math.max(80, by) + 22 + i * 26, 16, INK, 'left'));
    }
    const name = n.type === 'baito' ? `バイトの ${n.who}さん（${n.years ?? 1}年目）` : `${n.who}さん（${n.years ?? 1}年目）`;
    if (n.kind !== 'spy') text(c, name, W / 2, gy + 30, 15, '#fff');
    text(c, n.text, W / 2, gy + 58, 12, '#cfd3e0');
    if (this.screenT > 1.2) {
      const label: Record<string, string> = { announce: 'わかった…', bye: 'お疲れさまでした！', graduate: 'がんばってね！', spy: 'え…' };
      this.button(label[n.kind] ?? 'つぎへ', W / 2 - 100, H - 84, 200, 54, () => this.advanceQueue(), n.kind === 'spy' ? '#5a5f68' : '#3f7a8a', 19);
    }
  }

  private cellCenter(c: number) {
    const { cs, x0, y0 } = this.grid;
    const { x, y } = cellXY(this.s.m!, c);
    return { x: x0 + (x + 0.5) * cs, y: y0 + (y + 0.5) * cs };
  }

  private popAt(c: number, t: string, col: string, size: number, up = 0, life = 1.1) {
    const { x, y } = this.cellCenter(c);
    this.pops.push({ x, y: y - 20 - up, text: t, col, size, life, max: life });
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
    if (s.spring) this.queue.push('spring', 'review');
    if (s.promo && s.phase !== 'retired') this.queue.push('jirei');
    // 社員の「来月で辞めます」・最後の出勤・バイトの卒業（M2.1：奥さん「辞めるときの演出がほしい」）
    this.farewells = s.phase === 'retired' ? [] : s.notices.filter((n) => SCENE_KINDS.includes(n.kind));
    this.fwIdx = 0;
    for (let i = 0; i < this.farewells.length; i++) this.queue.push('farewell');
    if (s.offer && s.phase !== 'retired') this.queue.push('offer');
    // 定年の日は、いまの仲間みんなから 花束（M2.3：奥さん）
    this.queue.push(...(s.phase === 'retired' ? (['thanks', 'retired'] as Screen[]) : (['night'] as Screen[])));
    this.go(this.queue.shift()!);
  }

  private advanceQueue() {
    if (this.screen === 'review') {
      this.s.spring = false;
      save(this.s);
    }
    if (this.screen === 'jirei') {
      this.s.promo = null;
      save(this.s);
    }
    if (this.screen === 'farewell') this.fwIdx++;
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
      case 'intro':
        this.drawIntro();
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
      case 'review':
        this.drawReview();
        break;
      case 'retired':
        this.drawRetired();
        break;
      case 'thanks':
        this.drawThanks();
        break;
      case 'shop':
        this.drawShop();
        break;
      case 'yard':
        this.drawYard();
        break;
      case 'offer':
        this.drawOffer();
        break;
      case 'jirei':
        this.drawJirei();
        break;
      case 'farewell':
        this.drawFarewell();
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
      text(c, `${this.s.year + 1}年目 ${dayName(this.s.dates[this.s.week])}・冬野店長`, W / 2, H - 56, 14, INK);
    }
    // 最初の説明を もう一度見る
    this.pen.rect(10, 10, 74, 30, { fill: 'rgba(255,255,255,0.85)', lw: 2 }, 8);
    text(c, 'せつめい', 47, 26, 13);
    this.btns.push({
      x: 10,
      y: 10,
      w: 74,
      h: 30,
      fn: () => {
        this.introPage = 0;
        this.introBack = true;
        this.go('intro');
      },
    });
    this.muteButton();
  }

  // ---- 最初の説明（紙芝居。奥さん 2026-12-13「最初に世界観の説明がほしい」。文字は少なく、1枚に2〜3行）

  private introPage = 0;
  private introBack = false;
  private static INTRO: { lines: string[]; scene: 'store' | 'buried' | 'dig' | 'flags' | 'paper' }[] = [
    // M2.1：はじめの2枚は 奥さんの文
    { lines: ['冬野雪夫（40歳）、', '北の大地で', 'コンビニの店長になる――'], scene: 'store' },
    { lines: ['厳しい冬。コンビニを開店するには、', '雪に埋まった店を 見つけて', '掘り起こすことから 業務は始まる――'], scene: 'buried' },
    { lines: ['朝 6:00 の開店までに、', '自分の店を 探して 掘りあてろ。'], scene: 'dig' },
    { lines: ['目印は、雪の上に出ている', '自分の店の のぼり旗と 看板。', '灰色の旗は よその店。'], scene: 'flags' },
    { lines: ['遅れたら、本部に 始末書。', '60歳の定年まで、', '20回の冬を のりきれ。'], scene: 'paper' },
  ];

  private endIntro() {
    savePref('intro', '1');
    const back = this.introBack;
    this.introBack = false;
    this.go(back ? 'title' : 'night');
  }

  private drawIntro() {
    const c = this.ctx;
    const H = this.H;
    const pages = Game.INTRO;
    const pg = pages[this.introPage];
    this.sky('#2c3a58', '#8ea5c2');
    this.snowfall(pg.scene === 'buried' ? 1 : 0.7);
    const gy = H * 0.5;
    const k = Math.min(1, this.screenT * 3);
    c.save();
    c.globalAlpha = k;
    const ground = (yy: number) => {
      this.pen.ellipse(W / 2, yy + 60, W * 0.8, 90, { fill: SNOW, lw: 2.5 }, 0, Math.PI, Math.PI * 2);
      c.fillStyle = SNOW;
      c.fillRect(-20, yy + 58, W + 40, H);
    };
    if (pg.scene === 'store') {
      drawStoreFront(this.pen, W / 2 - 100, gy + 20, 170, 0, 0.3, true);
      ground(gy + 30);
      drawYukio(this.pen, W / 2 + 108, gy + 56, 1.5, { walk: 0, pose: 'stand', ph: 0 });
    } else if (pg.scene === 'buried') {
      drawStoreFront(this.pen, W / 2 - 90, gy + 40, 180, 0, 1, false);
      // 雪の山が 店を飲みこむ
      const rise = Math.min(1, this.screenT * 0.8);
      // 看板の下まで埋まる（看板だけが雪の上に出る）
      this.pen.ellipse(W / 2, gy + 70 - 35 * rise, W * 0.7, 70 + 10 * rise, { fill: SNOW, lw: 2.5 }, 0, Math.PI, Math.PI * 2);
      c.fillStyle = SNOW;
      c.fillRect(-20, gy + 68 - 35 * rise, W + 40, H);
    } else if (pg.scene === 'dig') {
      drawStoreFront(this.pen, W / 2 - 90, gy + 40, 180, 0, 1, true);
      ground(gy + 10);
      drawYukio(this.pen, W / 2 + 100, gy + 60, 1.5, { walk: 0, pose: 'dig', ph: this.time * 1.5 });
    } else if (pg.scene === 'flags') {
      ground(gy - 30);
      const items: [Poke, string][] = [
        ['flag', 'のぼり旗'],
        ['pole', '看板'],
        ['rflag', 'よその店'],
      ];
      items.forEach(([p, name], i) => {
        const x = W / 2 + (i - 1) * 110;
        c.save();
        c.translate(x, gy + 70);
        c.scale(2.2, 2.2);
        drawPoke(this.pen, p, 0, 0, 0, this.time);
        c.restore();
        text(c, name, x, gy + 130, 15, p === 'rflag' ? '#6a6f78' : '#a8471c');
      });
    } else {
      // 始末書と判子
      const px = W / 2 - 100;
      const py = gy - 70;
      c.save();
      c.translate(W / 2, gy);
      c.rotate(-0.06);
      c.translate(-W / 2, -gy);
      this.pen.rect(px, py, 200, 170, { fill: '#fffdf6', lw: 2.2 }, 2);
      text(c, '始末書', px + 20, py + 30, 26, RED, 'left');
      for (let i = 0; i < 4; i++) this.pen.line(px + 20, py + 70 + i * 22, px + 180, py + 70 + i * 22, { stroke: '#c9c2b2', lw: 1.5 });
      this.pen.circle(px + 160, py + 32, 15, { stroke: RED, lw: 2.2 });
      text(c, '冬野', px + 160, py + 33, 10, RED);
      c.restore();
      drawYukio(this.pen, W / 2 + 118, gy + 110, 1.3, { walk: 0, pose: 'stand', ph: 0 });
    }
    c.restore();
    // 文
    const ty = H * 0.72;
    pg.lines.forEach((l, i) => text(c, l, W / 2, ty + i * 32, 21, INK, 'center'));
    // ページの点
    pages.forEach((_, i) => this.pen.circle(W / 2 + (i - (pages.length - 1) / 2) * 16, H - 112, 4, { fill: i === this.introPage ? INK : 'rgba(43,47,58,0.25)', lw: 0 }));
    const last = this.introPage === pages.length - 1;
    this.button(last ? (this.introBack ? 'もどる' : 'はじめる') : 'つぎへ', W / 2 - 90, H - 92, 180, 54, () => {
      if (last) this.endIntro();
      else {
        this.introPage++;
        this.screenT = 0;
      }
    }, last ? '#d9534a' : '#33507a', 21);
    if (!last) {
      this.pen.rect(W - 84, 10, 74, 30, { fill: 'rgba(255,255,255,0.85)', lw: 2 }, 8);
      text(c, 'とばす', W - 47, 26, 13);
      this.btns.push({ x: W - 84, y: 10, w: 74, h: 30, fn: () => this.endIntro() });
    }
  }

  // ---- 前の晩

  private drawNight() {
    const s = this.s;
    const c = this.ctx;
    const H = this.H;
    this.sky('#141c33', '#34466a');
    this.snowfall(0.85);
    // 見出し
    text(c, `${s.year + 1}年目　${dayName(s.dates[s.week])}の前の晩`, 20, 30, 20, '#fff', 'left');
    text(c, `冬野店長（定年まで あと${BAL.career.endAge - ageOf(s)}年）`, 20, 58, 15, '#cfe0f0', 'left');
    text(c, `${CHAINS[s.chain].name} ${TOWNS[s.town]}店（${BAL.ranks[s.rank].name}）`, 20, 82, 15, '#cfe0f0', 'left');
    this.gyosekiBar(20, 100, 220, s.gyoseki, '#cfe0f0');
    this.muteButton();
    // 所持金（M1）
    text(c, '所持金', W - 20, 58, 12, '#cfe0f0', 'right');
    text(c, yen(s.money), W - 20, 80, 17, '#fff', 'right');
    // 本部からのお知らせ（社員が来た・辞めた・減らされた・ついてきた）
    let ny = 128;
    const notes = s.notices.slice(-3);
    if (notes.length) {
      const nh = 14 + notes.length * 22;
      this.pen.rect(20, ny, W - 40, nh, { fill: 'rgba(251,246,233,0.92)', lw: 2 }, 10);
      notes.forEach((n, i) =>
        text(c, n.text, 32, ny + 18 + i * 22, 13, n.kind === 'hired' || n.kind === 'follow' ? '#3f7a4a' : n.kind === 'cut' ? RED : '#5a4a3a', 'left'),
      );
      ny += nh + 14;
    }
    // 店とパートさん
    const gy = H * 0.7;
    c.fillStyle = '#e8eef5';
    c.fillRect(-20, gy, W + 40, H);
    drawStoreFront(this.pen, W / 2 - 40, gy, 170, s.chain, 0.4, true);
    drawPart(this.pen, 80, gy + 4, 1.5, s.chain, Math.abs(Math.sin(this.time * 9)) * (this.screenT < 2 ? 1 : 0));
    drawYukio(this.pen, 132, gy + 4, 1.4, { walk: 0, pose: 'stand', ph: 0 });
    this.drawCrewLine(gy);
    // ふきだし（天気）
    const bx = 24;
    const by = Math.max(H * 0.3, ny);
    const bw = W - 48;
    const lines = wrap(c, s.forecast, bw - 132, 17);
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
    // ホームセンター（M1）とバックヤード（M2）
    const can = SHOP.some((id) => TOOLS[id].price <= s.money && toolRank(id) > toolRank(s.gear[TOOLS[id].slot]));
    this.button('ホームセンター', 20, H - 164, 168, 50, () => this.go('shop'), '#3f7a8a', 17);
    if (can) {
      // 買える道具がある（赤い丸）
      this.pen.circle(182, H - 162, 9, { fill: RED, lw: 2 });
      text(c, '!', 182, H - 161, 12, '#fff');
    }
    this.button(s.staff.length ? `バックヤード（${s.staff.length}人）` : 'バックヤード', W - 188, H - 164, 168, 50, () => this.go('yard'), '#6a5a8a', 15);
    if (s.offer) {
      const pulse = 1 + Math.sin(this.time * 5) * 0.03;
      c.save();
      c.translate(W / 2, H - 196);
      c.scale(pulse, pulse);
      this.pen.rect(-120, -16, 240, 32, { fill: '#f2b544', lw: 2 }, 10);
      text(c, '履歴書が 届いている', 0, 1, 14, INK);
      c.restore();
      this.btns.push({ x: W / 2 - 120, y: H - 212, w: 240, h: 32, fn: () => this.go('offer') });
    }
    this.button('朝へ（4:00）', W / 2 - 110, H - 96, 220, 58, () => this.startMorning(), '#d9534a', 21);
  }

  // ---- ホームセンター（M1：お給料で 道具を買う。自腹なので クビになっても持っていける）

  private shopMsg: { text: string; t: number } | null = null;

  private drawShop() {
    const s = this.s;
    const c = this.ctx;
    const H = this.H;
    this.sky('#f6eedb', '#e9dcbc');
    // 看板
    this.pen.rect(10, 8, W - 20, 62, { fill: '#e8743b', lw: 2.5 }, 10);
    text(c, 'ホームセンター 雪ん子', 24, 30, 19, '#fff', 'left');
    text(c, '自腹で買う道具は、クビになっても持っていける', 24, 54, 11, '#fff3e0', 'left');
    text(c, '所持金', W - 26, 28, 11, '#fff3e0', 'right');
    text(c, yen(s.money), W - 26, 50, 16, '#fff', 'right');
    const top = 80;
    const gap = 8;
    const cw = (W - 24 - gap) / 2;
    const rows = Math.ceil(SHOP.length / 2);
    const rh = Math.min(98, (H - top - 76) / rows);
    SHOP.forEach((id, i) => {
      const t = TOOLS[id];
      const x = 12 + (i % 2) * (cw + gap);
      const y = top + Math.floor(i / 2) * rh;
      const h = rh - 6;
      const mine = s.gear[t.slot] === id;
      const have = s.storage.filter((x) => x === id).length + (mine ? 1 : 0) + s.staff.filter((st) => st.tool === id).length;
      this.pen.rect(x, y, cw, h, { fill: mine ? '#fff7d6' : '#fffdf6', lw: 2 }, 8);
      drawToolIcon(this.pen, id, x + 24, y + h / 2 - 4, Math.min(40, h * 0.5));
      text(c, t.name, x + 48, y + 14, t.name.length > 7 ? 11 : 12.5, INK, 'left');
      const ef = toolEffect(s.gear[t.slot], id);
      text(c, ef.line, x + 48, y + 32, 10, ef.up ? '#3f7a4a' : '#7a6a5a', 'left');
      if (have) text(c, mine ? '冬野店長が使用中' : `持っている ×${have}`, x + 48, y + 48, 10, '#a8471c', 'left');
      const ok = s.money >= t.price;
      const bw = 70;
      const bx = x + cw - bw - 6;
      const by = y + h - 30;
      this.pen.rect(bx, by, bw, 24, { fill: ok ? '#3f9a5a' : '#c8c2b4', lw: 1.6 }, 7);
      text(c, yen(t.price), bx + bw / 2, by + 12.5, t.price >= 1e6 ? 10 : 11, '#fff');
      this.btns.push({
        x: bx,
        y: by,
        w: bw,
        h: 24,
        fn: () => {
          if (!buy(s, id)) {
            this.shopMsg = { text: `お金が足りない（あと ${yen(t.price - s.money)}）`, t: 1.6 };
            return;
          }
          this.sfx.coin();
          const used = s.gear[t.slot] === id;
          this.shopMsg = { text: used ? `${t.name}を買った！ 冬野店長が使う` : `${t.name}を買った（倉庫へ。バックヤードで持たせる）`, t: 2.2 };
          save(s);
        },
      });
    });
    if (this.shopMsg) {
      this.shopMsg.t -= 1 / 60;
      if (this.shopMsg.t <= 0) this.shopMsg = null;
      else {
        this.pen.rect(20, H - 120, W - 40, 34, { fill: INK, lw: 2 }, 10);
        text(c, this.shopMsg.text, W / 2, H - 103, 13, '#fff');
      }
    }
    this.button('店にもどる', W / 2 - 90, H - 66, 180, 50, () => this.go('night'), '#33507a', 18);
  }

  // ---- バックヤード（M2：倉庫の道具を、雪夫と社員に持たせる。ドラクエの装備のように）

  private yardSel = 0; // 0：雪夫、それ以外：社員の id
  private yardSell = false;

  private drawYard() {
    const s = this.s;
    const c = this.ctx;
    const H = this.H;
    this.sky('#3a3550', '#5a5470');
    text(c, 'バックヤード', 20, 28, 20, '#fff', 'left');
    text(c, '人をえらんで、倉庫の道具をタップすると 持たせる', 20, 52, 11, '#ddd8f0', 'left');
    if (!s.staff.some((x) => x.id === this.yardSel)) this.yardSel = 0;
    // 人
    let y = 68;
    const rowH = 62;
    const people: { id: number; name: string; sub: string; sub2: string; look: typeof YUKIO_LOOK }[] = [
      {
        id: 0,
        name: `冬野店長（${s.year + 1}年目）`,
        sub: `探す：${TOOLS[s.gear.search].name}`,
        sub2: `掘る：${TOOLS[s.gear.dig].name}`,
        look: YUKIO_LOOK,
      },
      ...s.staff.map((st) => {
        const role = !st.tool ? '掘る係（手ぶら・遅い）' : TOOLS[st.tool].slot === 'search' ? '探す係' : '掘る係';
        const T = STAFF_TYPES[st.type];
        return {
          id: st.id,
          name: `${st.name}（${yearsOf(s, st)}年目）${T.name}`,
          sub: st.leaving ? `${st.tool ? TOOLS[st.tool].name : '道具なし'} → ${role}・もうすぐ辞める` : `${st.tool ? TOOLS[st.tool].name : '道具なし'} → ${role}`,
          sub2: `速さ ×${speedOf(st).toFixed(1)}　${T.note}　${st.worked}朝`,
          look: lookOf(st.type, st.name),
        };
      }),
    ];
    for (const p of people) {
      const sel = p.id === this.yardSel;
      this.pen.rect(12, y, W - 24, rowH - 6, { fill: sel ? '#fff7d6' : '#f4f1fa', lw: sel ? 3 : 2 }, 10);
      drawYukio(this.pen, 40, y + rowH - 12, 0.78, { walk: 0, pose: 'stand', ph: 0, look: p.look });
      text(c, p.name, 66, y + 15, 14, INK, 'left');
      text(c, p.sub, 66, y + 33, 11, '#33507a', 'left');
      text(c, p.sub2, 66, y + 47, 10, '#7a6a5a', 'left');
      const id = p.id;
      this.btns.push({ x: 12, y, w: W - 24, h: rowH - 6, fn: () => (this.yardSel = id) });
      if (id !== 0 && s.staff.find((x) => x.id === id)?.tool) {
        this.button('はずす', W - 84, y + 14, 60, 28, () => {
          equipStaff(s, id, null);
          save(s);
        }, '#8a7a6a', 12);
      }
      y += rowH;
    }
    // バイト（雪かきはしない。道具は持たない）
    for (const b of s.baito) {
      this.pen.rect(12, y, W - 24, 44, { fill: '#f7eef2', lw: 2 }, 10);
      drawYukio(this.pen, 40, y + 40, 0.6, { walk: 0, pose: 'stand', ph: 0, look: lookOf('baito', b.name) });
      text(c, `${b.name}（${yearsOf(s, b)}年目）バイト・${nenName(b)}`, 66, y + 14, 13, INK, 'left');
      text(c, `雪かきはしない。いると売上 +${Math.round(baitoUp(b.school) * 100)}%（2月は試験で休み）`, 66, y + 32, 10, '#7a6a5a', 'left');
      y += 50;
    }
    if (!s.staff.length) {
      wrap(c, 'まだ社員はいない。本部の評価が高く、時間内の朝が続くと、本部が履歴書を送ってくれる。', W - 48, 12).forEach((l, i) =>
        text(c, l, 24, y + 8 + i * 18, 12, '#ddd8f0', 'left'),
      );
      y += 44;
    }
    // 倉庫
    y += 6;
    text(c, '倉庫', 20, y + 8, 15, '#fff', 'left');
    this.button(this.yardSell ? '売る：半額（オン）' : '売る', W - 150, y - 6, 130, 28, () => (this.yardSell = !this.yardSell), this.yardSell ? RED : '#6a6488', 12);
    y += 28;
    const ids = [...new Set(s.storage)].sort((a, b) => TOOLS[a].price - TOOLS[b].price) as ToolId[];
    if (!ids.length) text(c, '空っぽ（ホームセンターで買える）', 24, y + 10, 12, '#ddd8f0', 'left');
    const cw = (W - 24 - 16) / 3;
    const ch = 58;
    ids.forEach((id, i) => {
      const x = 12 + (i % 3) * (cw + 8);
      const yy = y + Math.floor(i / 3) * (ch + 8);
      if (yy + ch > H - 76) return;
      const n = s.storage.filter((t) => t === id).length;
      this.pen.rect(x, yy, cw, ch, { fill: this.yardSell ? '#fbe3dc' : '#fffdf6', lw: 2 }, 8);
      drawToolIcon(this.pen, id, x + 20, yy + ch / 2, 30);
      const nm = TOOLS[id].name;
      wrap(c, nm, cw - 44, 10).slice(0, 2).forEach((l, k) => text(c, l, x + 40, yy + 16 + k * 14, 10, INK, 'left'));
      text(c, this.yardSell ? `+${yen(Math.floor(TOOLS[id].price / 2))}` : n > 1 ? `×${n}` : '', x + 40, yy + ch - 10, 10, this.yardSell ? RED : '#7a6a5a', 'left');
      this.btns.push({
        x,
        y: yy,
        w: cw,
        h: ch,
        fn: () => {
          if (this.yardSell) {
            if (sell(s, id)) this.sfx.coin();
          } else if (this.yardSel === 0) equipYukio(s, id);
          else equipStaff(s, this.yardSel, id);
          save(s);
        },
      });
    });
    text(c, `これまでの仲間 ${s.alumni.length}人`, 20, H - 90, 11, '#ddd8f0', 'left');
    this.button('店にもどる', W / 2 - 90, H - 66, 180, 50, () => {
      this.yardSell = false;
      this.go('night');
    }, '#33507a', 18);
  }

  // ---- 履歴書（M2：本部が3人の中から1人送ってくれる）

  private drawOffer() {
    const s = this.s;
    const c = this.ctx;
    const H = this.H;
    const o = s.offer;
    if (!o) {
      this.go('night');
      return;
    }
    c.fillStyle = '#d9d4c8';
    c.fillRect(-20, -20, W + 40, H + 40);
    const ft = (str: string, x: number, y: number, size: number, col = '#1a1a1a', align: CanvasTextAlign = 'left', weight = 500) => {
      c.font = `${weight} ${size}px ${MINCHO}`;
      c.textAlign = align;
      c.textBaseline = 'middle';
      c.fillStyle = col;
      c.fillText(str, x, y);
    };
    ft('本部より', 20, 26, 13, '#5a5244');
    ft('応募が ありました。1名 採用してください。', 20, 48, 13, '#1a1a1a', 'left', 600);
    const top = 66;
    const ch = Math.min(168, (H - top - 90) / 3);
    o.forEach((st, i) => {
      const y = top + i * ch;
      const h = ch - 10;
      const T = STAFF_TYPES[st.type];
      c.fillStyle = 'rgba(0,0,0,0.12)';
      c.fillRect(17, y + 3, W - 28, h);
      c.fillStyle = '#ffffff';
      c.fillRect(14, y, W - 28, h);
      c.strokeStyle = '#1a1a1a';
      c.lineWidth = 1;
      c.strokeRect(14.5, y + 0.5, W - 29, h - 1);
      ft('履 歴 書', 26, y + 15, 11, '#444', 'left', 600);
      // 写真の欄
      c.strokeRect(24.5, y + 28.5, 62, Math.min(76, h - 40));
      c.save();
      c.beginPath();
      c.rect(25, y + 29, 61, Math.min(76, h - 40) - 1);
      c.clip();
      drawYukio(this.pen, 56, y + 28 + Math.min(76, h - 40) + 22, 1.25, { walk: 0, pose: 'stand', ph: 0, look: lookOf(st.type, st.name) });
      c.restore();
      const lx = 100;
      ft(`氏名　${st.name}`, lx, y + 36, 15, '#1a1a1a', 'left', 700);
      const baito = st.type === 'baito';
      ft(baito ? `アルバイト（${nenName(st)}）` : st.type === 'part' ? 'パート（朝の雪かきも OK）' : `社員（${T.name}）`, lx, y + 58, 12, baito ? '#a8476a' : '#33507a', 'left', 600);
      if (baito) {
        // バイトは雪かきをしない。売上が上がる
        ft(`いると 売上 +${Math.round(baitoUp(st.school) * 100)}%（雪かきは しない）`, lx, y + 78, 11, '#444');
      } else {
        // 速さ
        ft('速さ', lx, y + 78, 11, '#444');
        c.fillStyle = '#e8e4da';
        c.fillRect(lx + 30, y + 73, 110, 10);
        c.fillStyle = '#3f7a4a';
        c.fillRect(lx + 30, y + 73, (110 * T.speed) / 1.4, 10);
        ft(T.grow ? `×${T.speed}（育つ）` : `×${T.speed}`, lx + 146, y + 78, 11, '#444');
      }
      ft(`特技：${T.note}`, lx, y + 98, 11, '#444');
      if (h > 130) {
        const pr = wrap(c, `「${STAFF_PR[baito ? st.school ?? 'koko' : st.type]}」`, W - 140, 11);
        pr.slice(0, 2).forEach((l, k) => ft(l, lx, y + 118 + k * 15, 11, '#5a5244'));
      }
      this.button('この人に', W - 106, y + 8, 80, 30, () => {
        hire(s, i);
        this.sfx.hello();
        save(s);
        this.go('night');
      }, '#3f9a5a', 13);
    });
    this.button('今回は見送る', W / 2 - 80, H - 72, 160, 48, () => {
      hire(s, -1);
      save(s);
      this.go('night');
    }, '#8a7a6a', 15);
  }

  // ---- 辞令（M2：冬の評価が よかったので、大きい店へ栄転）

  private drawJirei() {
    const s = this.s;
    const c = this.ctx;
    const H = this.H;
    const pr = s.promo;
    if (!pr) {
      this.advanceQueue();
      return;
    }
    c.fillStyle = '#d9d4c8';
    c.fillRect(-20, -20, W + 40, H + 40);
    const px = 22;
    const pw = W - 44;
    const py = 24;
    const ph = Math.min(420, H - 200);
    c.fillStyle = 'rgba(0,0,0,0.12)';
    c.fillRect(px + 4, py + 5, pw, ph);
    c.fillStyle = '#ffffff';
    c.fillRect(px, py, pw, ph);
    const ft = (str: string, x: number, y: number, size: number, col = '#1a1a1a', align: CanvasTextAlign = 'left', weight = 500) => {
      c.font = `${weight} ${size}px ${MINCHO}`;
      c.textAlign = align;
      c.textBaseline = 'middle';
      c.fillStyle = col;
      c.fillText(str, x, y);
    };
    ft('辞　　令', W / 2, py + 54, 26, '#1a1a1a', 'center', 700);
    ft('冬野　雪夫　殿', px + 30, py + 112, 17, '#1a1a1a', 'left', 600);
    const R = BAL.ranks[pr.to];
    ft(`${s.year + 1}年目　4月1日付をもって`, px + 30, py + 166, 14);
    ft(`${CHAINS[s.chain].name}　${TOWNS[s.town]}店`, px + 30, py + 196, 15, '#1a1a1a', 'left', 600);
    ft(`（${R.name}）店長を命ずる。`, px + 30, py + 224, 15, '#1a1a1a', 'left', 600);
    ft('以上', px + pw - 30, py + 262, 13, '#1a1a1a', 'right');
    ft(`株式会社${CHAINS[s.chain].name}`, px + pw - 70, py + ph - 70, 13, '#1a1a1a', 'right');
    ft('代表取締役社長', px + pw - 70, py + ph - 46, 13, '#1a1a1a', 'right');
    if (this.screenT > 0.8) {
      if (!this.stamped) {
        this.stamped = true;
        this.sfx.stamp();
        this.shake = 0.2;
      }
      const p = this.screenT - 0.8;
      const sc = p < 0.1 ? 1.6 - p * 6 : 1;
      c.save();
      c.translate(px + pw - 40, py + ph - 58);
      c.scale(sc, sc);
      c.globalAlpha = 0.85;
      c.strokeStyle = '#c8322b';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, 20, 0, Math.PI * 2);
      c.stroke();
      ft('社長', 0, -7, 11, '#c8322b', 'center', 700);
      ft('之印', 0, 8, 11, '#c8322b', 'center', 700);
      c.restore();
    }
    if (this.screenT > 1.4) {
      const y = py + ph + 22;
      text(c, '栄転！', W / 2, y, 26, '#a8471c');
      const old = BAL.ranks[pr.from];
      text(c, `雪原が 広くなる（${old.w}×${old.h} → ${R.w}×${R.h}）。お給料も上がる`, W / 2, y + 30, 13, INK);
      let ly = y + 50;
      if (R.depth >= 1.2) {
        text(c, 'この町は 雪が深い。歩く・刺す・掘るのが 少し遅くなる', W / 2, ly, 12, RED);
        ly += 20;
      }
      if (s.staff.length) text(c, `社員の ${s.staff.map((x) => x.name + 'さん').join('・')}も いっしょに来た`, W / 2, ly, 12, '#3f7a4a');
      this.button('つぎの冬へ', W / 2 - 100, H - 76, 200, 54, () => this.advanceQueue(), '#3f9a5a', 20);
    }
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
        const h = ((o.half || cl.half) * Math.PI) / 180;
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
      // 金属探知機：近くに店があったマスは、うすく だいだい色に光る（マークは出さない。M2.2）
      if (cell.near && cell.dug < 1) {
        c.fillStyle = 'rgba(255,170,60,0.22)';
        c.beginPath();
        c.roundRect(px + 3, py + 3, cs - 6, cs - 6, 8);
        c.fill();
      }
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
    // 社員（M2。自分で動く）
    const ck = (cs / 48) * 0.88;
    m.crew.forEach((cr, i) => {
      const look = lookOf(cr.type, cr.name);
      // 掘るときは 雪夫と重ならないように 左右によける
      const side = cr.act === 'dig' ? (i % 2 ? -1 : 1) * cs * 0.42 : 0;
      const qx = x0 + cr.x * cs + side;
      const qy = y0 + cr.y * cs + cs * 0.32 + (cr.act === 'dig' ? cs * 0.1 : 0);
      const t = this.time + cr.sid * 0.37;
      if (cr.act === 'dig' && isMachine(cr.tool)) drawMachine(this.pen, cr.tool!, qx, qy, ck, t, look);
      else
        drawYukio(this.pen, qx, qy, ck, {
          walk: cr.act === 'walk' ? t * 3 : 0,
          pose: cr.act === 'probe' ? 'probe' : cr.act === 'dig' ? 'dig' : 'stand',
          ph: cr.act === 'dig' ? t * 3 : (t * 2) % 1,
          look,
          tool: cr.tool === 'dump' ? 'dump' : 'scoop',
          pole: poleColor(cr.tool),
        });
      text(c, cr.name, qx, qy - cs * 1.3, 10, '#fff', 'center', INK);
      const tk = this.crewTalk.get(cr.sid);
      if (tk) this.talkBubble(tk.text, qx, qy - cs * 1.3 - 10, Math.min(1, tk.t * 6, (2.4 - tk.t) * 4));
    });
    // 雪夫
    const pose = m.probing ? 'probe' : m.holding && !m.walk && m.digCell >= 0 ? 'dig' : 'stand';
    const yx = x0 + m.px * cs;
    const yy = y0 + m.py * cs + cs * 0.32;
    if (pose === 'dig' && isMachine(m.digTool)) drawMachine(this.pen, m.digTool, yx, yy, cs / 48, this.time);
    else
      drawYukio(this.pen, yx, yy, cs / 48, {
        walk: m.walk ? this.walkPh : 0,
        pose,
        ph: pose === 'dig' ? this.time * 3 : this.probePh,
        tool: m.digTool === 'dump' ? 'dump' : 'scoop',
        pole: poleColor(m.search),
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
    text(c, dayName(s.dates[s.week]), W - 26, 26, 13, INK, 'right');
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
    // パートさんは「手伝いに行こうか？」と言ったが…（M2.1：奥さん「実際は来ない」）
    if (s.partHelp && this.screenT < 4.5) {
      drawPart(this.pen, 46, y + h / 2 + 26, 0.95, s.chain, 0);
      text(c, `パートの ${s.part}さん「手伝いに行こうか？」`, 84, y + h / 2 - 12, 14, INK, 'left');
      if (this.screenT > 1.6) text(c, '……来なかった。', 84, y + h / 2 + 14, 15, '#7a6a5a', 'left');
      return;
    }
    // 雇ったパートさんは 来たり来なかったり（M2.3）。来なかった朝は 理由を出す
    const absT0 = s.partHelp ? 4.5 : 0;
    if (m.absent.length && this.screenT >= absT0 && this.screenT < absT0 + 5) {
      const a = m.absent[0];
      drawYukio(this.pen, 46, y + h / 2 + 30, 1.0, { walk: 0, pose: 'stand', ph: 0, look: lookOf('part', a.name) });
      const who = m.absent.map((x) => `${x.name}さん`).join('と ');
      text(c, `パートの ${who}は 今日は 来なかった`, 84, y + h / 2 - 12, 14, INK, 'left');
      text(c, `（${m.absent.map((x) => x.why).join('、')}）`, 84, y + h / 2 + 14, 13, '#7a6a5a', 'left');
      return;
    }
    if (m.found && !m.opened) hint = ['店が見つかった！', '「入口」を長押しで掘って 開店'];
    else if (m.crew.length && s.staff.every((st) => st.worked < 2))
      hint = ['社員は 自分で動いてくれる', '探す係（ゾンデ棒）：あちこち刺す', '掘る係：冬野店長が掘りはじめたマスを 掘りつづける'];
    else if (m.cells.some((x) => x.near !== null) && s.mornings < 40 && m.probes < 3)
      hint = ['金属探知機：刺すと「ピピッ！」で', 'まわり2マスに 店があるか 分かる（だいだい色に光る）'];
    else if (s.mornings < 3 && (!this.usedProbe || !this.usedDig))
      hint = ['タップ：ゾンデ棒で刺す（下に何があるか）', '長押し：掘る（押しつづけるほど速い）', '店は ひらたい屋根で 2×2 マス'];
    else if (s.mornings < 6 && m.cells.some((x) => x.poke)) {
      // 雪の上に出ている物の説明（奥さん 2026-12-13「立ってる旗は何？」）
      const kinds = (['flag', 'pole', 'rflag'] as Poke[]).filter((k) => m.cells.some((x) => x.poke === k));
      const names: Record<Poke, string> = {
        flag: '自分の店の のぼり旗（店のとなり）',
        pole: '自分の店の 看板（店のとなり）',
        rflag: 'よその店（しばれ堂）の のぼり旗',
      };
      const top = y + h / 2 - ((kinds.length - 1) * 34) / 2;
      kinds.forEach((k, i) => {
        drawPoke(this.pen, k, 44, top + i * 34 + 1, s.chain, this.time);
        text(c, names[k], 72, top + i * 34, 14, '#33507a', 'left');
      });
      return;
    } else if (s.mornings < 3) hint = ['外れの家を掘ると、店の方角を教えてくれる', 'のぼり旗の色にも注意（よその店かも）'];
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
    this.pen.rect(16, 14, W - 32, 104, { fill: CREAM, lw: 2.2 }, 10);
    const from = r.closed ? '' : r.late > 0 ? clockText(r.openAt) : '6:00';
    text(c, r.closed ? '本日の売上（臨時休業）' : `本日の売上（${from}〜翌1:00 営業）`, 30, 32, 12, '#7a6a5a', 'left');
    text(c, yen(r.sales), W / 2, 58, 30, r.lost > 0 ? INK : '#3f9a5a');
    const up = r.salesUp > 0 ? `（バイト${r.baito}人で +${Math.round(r.salesUp * 100)}%）` : '';
    text(c, r.lost > 0 ? `いつもの日 ${yen(r.full)}${up} → 遅れで −${yen(r.lost)}` : `いつもどおりの売上${up}`, W / 2, 84, 12, r.lost > 0 ? RED : '#3f9a5a');
    // 雪夫のお給料（M1）。早く見つけた分だけ 手当がつく
    const payTxt = r.payBonus > 0 ? `お給料 ${yen(r.payBase)} ＋ 早開け手当 ${yen(r.payBonus)}（${r.early}分）` : `お給料 ${yen(r.payBase)}`;
    text(c, payTxt, W / 2, 106, 12, '#33507a');
    // 紙
    const px = 18;
    const pw = W - 36;
    const py = 130;
    const bodyLines = doc.body.flatMap((l) => wrap(c, l, pw - 40, 15));
    const none = doc.kind === 'none';
    const ph = Math.min(H - py - 160, (none ? 150 : 176) + bodyLines.length * 23);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(px + 6, py + 8, pw, ph);
    this.pen.rect(px, py, pw, ph, { fill: '#fffdf6', lw: 2.2, amp: 0.6 }, 2);
    if (none) {
      text(c, doc.title, W / 2 - 8, py + 40, 26, '#3f9a5a');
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
        c.translate(px + pw - 30, py + 32);
        c.scale(k, k);
        this.pen.circle(0, 0, 19, { stroke: '#e8743b', lw: 3 });
        this.pen.circle(0, 0, 12, { stroke: '#e8743b', lw: 2.4 });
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

  // ---- 春（M0.2：雪がとけて桜が咲く。「今年もお疲れさまでした」。奥さん 2026-12-13）

  private drawSpring() {
    const s = this.s;
    const w = s.lastWinter!;
    const c = this.ctx;
    const H = this.H;
    const t = this.screenT;
    const k = Math.min(1, t / 2.2); // 雪がとける
    const bloom = Math.max(0, Math.min(1, (t - 1.0) / 1.8)); // 桜が咲く
    // 空：冬の灰色から 春の青へ
    const mix = (a: number[], b: number[]) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, mix([110, 125, 150], [150, 200, 238]));
    g.addColorStop(1, mix([200, 210, 222], [246, 236, 228]));
    c.fillStyle = g;
    c.fillRect(-20, -20, W + 40, H + 40);
    const gy = H * 0.7;
    // 地面：雪が とけて 若草色が出る
    c.fillStyle = '#a9cf7e';
    c.fillRect(-20, gy, W + 40, H);
    this.pen.line(-20, gy, W + 20, gy, { lw: 2.5 });
    for (let i = 0; i < 7; i++) {
      const sx = ((i * 97) % W) + 20;
      const sw = (60 + (i % 3) * 30) * (1 - k);
      if (sw > 2) this.pen.ellipse(sx, gy + 4, sw, 10 * (1 - k) + 2, { fill: SNOW, lw: 2 }, 0, Math.PI, Math.PI * 2);
    }
    // 桜の木（M2.3：奥さん「年々 少しずつ大きくなって、もう少し桜っぽく」）と 店（雪がない）
    const grow = Math.min(1, (w.year ?? 0) / (BAL.career.endAge - BAL.career.startAge - 1));
    drawSakura(this.pen, W - 110 - grow * 28, gy, 0.55 + grow * 0.7, bloom, t);
    drawStoreFront(this.pen, 26, gy, 150, s.chain, 0, true);
    // 雪夫（帽子はそのまま）と パートさん
    drawYukio(this.pen, W / 2 + 10, gy + 50, 1.6, { walk: 0, pose: 'stand', ph: 0 });
    drawPart(this.pen, W / 2 - 40, gy + 50, 1.5, s.chain, 0);
    // 文
    if (t > 0.6) {
      const a = Math.min(1, (t - 0.6) * 2);
      c.save();
      c.globalAlpha = a;
      text(c, '春になった。', W / 2, 74, 36, '#fff', 'center', INK);
      c.restore();
    }
    if (t > 1.8) {
      const a = Math.min(1, (t - 1.8) * 2);
      c.save();
      c.globalAlpha = a;
      text(c, '今年も お疲れさまでした。', W / 2, 124, 22, '#fff', 'center', INK);
      text(c, `冬野店長、${(w.year ?? 0) + 1}年目の冬が 終わった`, W / 2, 158, 14, '#fff', 'center', 'rgba(30,40,60,0.7)');
      text(c, (w.year ?? 0) === 0 ? '店の前の 桜は、まだ 小さい' : '店の前の 桜も、少し 大きくなった', W / 2, 184, 13, '#fff', 'center', 'rgba(30,40,60,0.6)');
      c.restore();
    }
    if (t > 2.6) this.button('1年の 振り返り', W / 2 - 100, H - 88, 200, 56, () => this.advanceQueue(), '#d9708a', 20);
    else this.btns.push({ x: 0, y: 0, w: W, h: H, fn: () => (this.screenT = 2.6) });
  }

  // ---- 年度末の店長業務評価書（明朝体・罫線・社印。手描きの世界と分けて、かたい書類の見た目にする）

  private drawReview() {
    const s = this.s;
    const w = s.lastWinter!;
    const c = this.ctx;
    const H = this.H;
    const rv = writeReview(w, s.part, ((w.year ?? 0) * 7 + w.papers.none * 3 + (w.chain ?? 0)) * 13);
    c.fillStyle = '#d9d4c8';
    c.fillRect(-20, -20, W + 40, H + 40);
    const px = 14;
    const pw = W - 28;
    const py = 14;
    const ph = H - 130;
    c.fillStyle = 'rgba(0,0,0,0.12)';
    c.fillRect(px + 4, py + 5, pw, ph);
    c.fillStyle = '#ffffff';
    c.fillRect(px, py, pw, ph);
    const M = '"Noto Serif JP", "Yu Mincho", "YuMincho", "Hiragino Mincho ProN", serif';
    const ft = (str: string, x: number, y: number, size: number, col = '#1a1a1a', align: CanvasTextAlign = 'left', weight = 500) => {
      c.font = `${weight} ${size}px ${M}`;
      c.textAlign = align;
      c.textBaseline = 'middle';
      c.fillStyle = col;
      c.fillText(str, x, y);
    };
    const hl = (x1: number, y1: number, x2: number, lw = 1) => {
      c.fillStyle = '#1a1a1a';
      c.fillRect(x1, y1, x2 - x1, lw);
    };
    const vl = (x: number, y1: number, y2: number, lw = 1) => {
      c.fillStyle = '#1a1a1a';
      c.fillRect(x, y1, lw, y2 - y1);
    };
    // 右上：社外秘・文書番号
    ft('社外秘', px + pw - 16, py + 22, 11, '#b3261e', 'right', 700);
    c.strokeStyle = '#b3261e';
    c.lineWidth = 1;
    c.strokeRect(px + pw - 62, py + 13, 48, 18);
    ft(`人発第${String(((w.year ?? 0) + 1) * 37 + 104).padStart(4, '0')}号`, px + 16, py + 22, 10, '#444');
    // 題
    ft(rv.title, W / 2, py + 58, 19, '#1a1a1a', 'center', 700);
    hl(px + 40, py + 74, px + pw - 40, 1);
    hl(px + 40, py + 77, px + pw - 40, 1);
    // 表
    const tx = px + 14;
    const tw = pw - 28;
    const lc = 96; // 左の列の幅
    let y = py + 92;
    const rowH = 30;
    const sheets = w.papers.s1 + w.papers.s2 + w.papers.s3 + w.papers.s4 + w.papers.s5 + w.papers.kyugyo;
    const rows: [string, string][] = [
      ['被評価者', `冬野　雪夫　店長（${(w.year ?? 0) + 1}年目）`],
      ['定年まで', `あと ${BAL.career.endAge - w.age - 1}年`],
      ['所　　属', `${CHAINS[w.chain ?? s.chain].name}　${TOWNS[w.town ?? s.town]}店　店長`],
      ['評価期間', '12月〜2月'],
      ['定刻開店', `${w.papers.none}回 ／ ${BAL.career.weeks}回`],
      ['始 末 書', `${sheets}枚（うち臨時休業 ${w.papers.kyugyo}回）`],
      ['遅延時間', w.late !== undefined ? `計 ${lateText(w.late)}` : '—'],
      ['本部評価', `${Math.round(w.gyoseki)}点 ／ 100点`],
      // M2.3：売上合計の欄は やめて（奥さん）、昇給の欄に
      ['昇　　給', w.raise === undefined ? '—' : w.raise > 0 ? `1朝 ＋${w.raise.toLocaleString()}円（来期から）` : 'なし'],
    ];
    // 本部長所見の行（明朝体で はかって折り返す。M2.3：奥さん「文字が被って見えなくなる」）
    const remarkLines = rv.remark.flatMap((l) => wrap(c, l, tw - 30, 13, `500 13px ${M}`));
    const rh = 30 + remarkLines.length * 21 + 8;
    // 書類が画面に入りきらないときは、中身を少し縮める（日付・社印が 所見に重ならないように）
    const need = 92 + rows.length * rowH + 62 + rh + 22 + 64;
    const sc = Math.min(1, ph / need);
    c.save();
    c.translate(W / 2, py);
    c.scale(sc, sc);
    c.translate(-W / 2, -py);
    const top = y;
    hl(tx, y, tx + tw, 1.5);
    rows.forEach(([a, b]) => {
      c.fillStyle = '#f1efe9';
      c.fillRect(tx, y + 1, lc, rowH - 1);
      ft(a, tx + lc / 2, y + rowH / 2 + 1, 12, '#1a1a1a', 'center', 600);
      ft(b, tx + lc + 12, y + rowH / 2 + 1, 13);
      y += rowH;
      hl(tx, y, tx + tw, 1);
    });
    // 総合評価
    const gh = 62;
    c.fillStyle = '#f1efe9';
    c.fillRect(tx, y + 1, lc, gh - 1);
    ft('総合評価', tx + lc / 2, y + gh / 2, 12, '#1a1a1a', 'center', 600);
    const gx = tx + lc + 50;
    ft(rv.grade, gx, y + gh / 2 + 2, 34, '#1a1a1a', 'center', 700);
    // 赤ペンの丸（評価のところ）
    if (this.screenT > 0.5) {
      const p = Math.min(1, (this.screenT - 0.5) * 3);
      c.strokeStyle = '#c8322b';
      c.lineWidth = 2.2;
      c.beginPath();
      c.ellipse(gx, y + gh / 2 + 1, 24, 22, -0.2, -1.2, -1.2 + Math.PI * 2.1 * p);
      c.stroke();
    }
    ft('S・A・B・C・D の5段階', tx + tw - 10, y + gh / 2 + 1, 10, '#666', 'right');
    y += gh;
    hl(tx, y, tx + tw, 1);
    // 本部長所見
    c.fillStyle = '#f1efe9';
    c.fillRect(tx, y + 1, tw, 24);
    ft('本部長所見', tx + 12, y + 13, 12, '#1a1a1a', 'left', 600);
    hl(tx, y + 25, tx + tw, 1);
    remarkLines.forEach((l, i) => ft(l, tx + 12, y + 40 + i * 21, 13));
    y += rh;
    hl(tx, y, tx + tw, 1.5);
    vl(tx, top, y);
    vl(tx + tw, top, y);
    vl(tx + lc, top, y - rh);
    // 日付・会社・本部長・社印
    const fy = y + 22;
    ft(rv.date, tx + tw, fy, 12, '#1a1a1a', 'right');
    ft(rv.company, tx + tw - 52, fy + 22, 12, '#1a1a1a', 'right');
    ft('店舗運営本部長', tx + tw - 52, fy + 42, 12, '#1a1a1a', 'right');
    if (this.screenT > 1.0) {
      if (!this.stamped) {
        this.stamped = true;
        this.sfx.stamp();
        this.shake = 0.2;
      }
      const p = this.screenT - 1.0;
      const sc = p < 0.1 ? 1.6 - p * 6 : 1;
      c.save();
      c.translate(tx + tw - 22, fy + 32);
      c.scale(sc, sc);
      c.rotate(0.05);
      c.globalAlpha = 0.85;
      c.strokeStyle = '#c8322b';
      c.lineWidth = 2;
      c.strokeRect(-19, -19, 38, 38);
      c.strokeRect(-16, -16, 32, 32);
      ft('本部', 0, -7, 11, '#c8322b', 'center', 700);
      ft('之印', 0, 8, 11, '#c8322b', 'center', 700);
      c.restore();
    }
    c.restore();
    const last = s.phase === 'retired';
    this.button(last || s.promo ? 'つぎへ' : 'つぎの冬へ', W / 2 - 100, H - 84, 200, 56, () => this.advanceQueue(), '#3f9a5a', 21);
    if (!last) text(c, `定年まで あと ${BAL.career.endAge - ageOf(s)}年`, W / 2, H - 100, 12, '#5a5244');
  }


  // ---- 定年の日：いまの仲間みんなから 花束（M2.3：奥さん「20年目の冬の終わり、いま務めているスタッフのみんなから お花をもらう展開がほしい」）

  private drawThanks() {
    const s = this.s;
    const c = this.ctx;
    const H = this.H;
    const t = this.screenT;
    this.sky('#f4b8a0', '#fbe6d2');
    const gy = H * 0.66;
    c.fillStyle = '#a9cf7e';
    c.fillRect(-20, gy, W + 40, H);
    this.pen.line(-20, gy, W + 20, gy, { lw: 2.5 });
    drawStoreFront(this.pen, W / 2 - 90, gy - 4, 180, s.chain, 0, true);
    // 舞う 桜の花びら
    c.fillStyle = '#f5b3c6';
    for (let i = 0; i < 26; i++) {
      const sp = 14 + (i % 5) * 6;
      c.save();
      c.translate(((h01(i * 5.3) * W + t * sp * 0.5 + Math.sin(t + i) * 14) % (W + 20)) - 10, (h01(i * 9.1) * H + t * sp) % gy);
      c.rotate(t * 1.4 + i);
      petalPath(c, 4.2);
      c.fill();
      c.restore();
    }
    // 並ぶ人：社員・バイト・パートの（天気の）おばちゃん
    const people: { name: string; type: StaffType | null; say: string }[] = [
      ...s.staff.map((p) => ({ name: p.name, type: p.type, say: THANKS_TALK[p.type] })),
      ...s.baito.map((p) => ({ name: p.name, type: p.type as StaffType, say: THANKS_TALK.baito })),
      { name: s.part, type: null, say: THANKS_PART },
    ];
    const n = people.length;
    const step = Math.min(58, (W - 60) / n);
    const xs = people.map((_, i) => W / 2 - ((n - 1) * step) / 2 + i * step);
    // ひとりずつ 話す（最初の人は みんなを代表して「20年間 お疲れさまでした」。ひとりなら 自分の ひとことも）
    const per = 2.6;
    const talking = Math.floor(Math.max(0, t - 1.2) / per);
    people.forEach((p, i) => {
      const x = xs[i];
      const y = gy + 30;
      const hop = talking === i ? Math.abs(Math.sin(this.time * 5)) * 3 : 0;
      if (p.type) drawYukio(this.pen, x, y - hop, 1.15, { walk: 0, pose: 'stand', ph: 0, look: lookOf(p.type, p.name) });
      else drawPart(this.pen, x, y - hop, 1.1, s.chain, talking === i ? Math.abs(Math.sin(this.time * 9)) : 0);
      // 手に 一輪ずつ
      this.pen.line(x + 12, y - 22, x + 16, y - 44, { stroke: '#3f7a4a', lw: 2 });
      this.pen.circle(x + 16, y - 47, 5, { fill: ['#e89ab0', '#f2b544', '#e8743b', '#ffffff', '#c8a0e0'][i % 5], lw: 1.2 });
      text(c, p.name, x, y + 14, 10, INK);
    });
    // 冬野店長（前に立って、大きな花束を もらう）
    const yy = gy + 178;
    drawYukio(this.pen, W / 2, yy, 1.8, { walk: 0, pose: 'stand', ph: 0 });
    const got = Math.min(1, Math.max(0, (t - 1.2 - n * per) / 0.6));
    if (got > 0) {
      const bx = W / 2 + 26;
      const by = yy - 50;
      c.save();
      c.translate(bx, by);
      c.scale(got, got);
      this.pen.poly([-10, 4, 10, 4, 3, 34, -3, 34], { fill: '#f2ede4', lw: 1.6 });
      const cols = ['#e8743b', '#f2b544', '#e89ab0', '#ffffff', '#c8a0e0', '#f7c6d4', '#e46a8a'];
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        this.pen.circle(Math.cos(a) * 11, -6 + Math.sin(a) * 9, 7, { fill: cols[k % cols.length], lw: 1.3 });
      }
      this.pen.circle(0, -6, 7, { fill: '#e46a8a', lw: 1.3 });
      c.restore();
    }
    // 見出し
    text(c, '定年の日', W / 2, 70, 30, '#fff', 'center', INK);
    text(c, `${CHAINS[s.chain].name}　${TOWNS[s.town]}店`, W / 2, 108, 14, '#fff', 'center', 'rgba(90,60,40,0.6)');
    // ことば
    if (talking < n && t > 1.2) {
      const lt = (t - 1.2) % per;
      const p = people[talking];
      const say = talking === 0 ? `店長、20年間\nお疲れさまでした！${n > 1 ? '' : `\n${p.say}`}` : p.say;
      const lines = say.split('\n').flatMap((l) => wrap(c, l, W - 80, 17));
      const bh = 24 + lines.length * 26;
      const by = gy - 150 - bh;
      c.save();
      c.globalAlpha = Math.min(1, lt * 5, (per - lt) * 5);
      this.pen.rect(24, by, W - 48, bh, { fill: CREAM, lw: 2.5 }, 14);
      this.pen.poly([xs[talking] - 8, by + bh - 1, xs[talking] + 8, by + bh - 1, xs[talking], by + bh + 14], { fill: CREAM, lw: 2.5 });
      c.fillStyle = CREAM;
      c.fillRect(xs[talking] - 7, by + bh - 4, 14, 5);
      lines.forEach((l, i) => text(c, l, W / 2, by + 24 + i * 26, 17, INK));
      c.restore();
    } else if (got >= 1) {
      text(c, 'みんなから、花束を もらった。', W / 2, gy - 200, 19, '#fff', 'center', 'rgba(90,60,40,0.7)');
    }
    if (got >= 1) this.button('ありがとう', W / 2 - 100, H - 84, 200, 56, () => this.advanceQueue(), '#d9708a', 20);
    else this.btns.push({ x: 0, y: 0, w: W, h: H, fn: () => (this.screenT = 1.2 + n * per) });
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
      ['栄転', `${s.promos}回（最後は ${BAL.ranks[s.rank].name}）`],
      ['クビ', `${s.kubi}回`],
      ['いっしょに働いた仲間', `${s.alumni.length + s.staff.length + s.baito.length}人`],
      ['始末書なしの日', `${s.papers.none}日`],
      ['遅れた時間', lateText(s.lateTotal)],
      ['20年の売上', yen(s.salesTotal)],
      ['掘りあてた物', `${s.seen.length}種類`],
    ];
    stats.forEach(([k, v], i) => {
      const y = 262 + i * 31;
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

/** ホームセンターの札：いまの道具 → この道具 で何が変わるか */
function toolEffect(cur: ToolId, id: ToolId): { line: string; up: boolean } {
  const a = TOOLS[cur];
  const b = TOOLS[id];
  if (b.slot === 'dig') return { line: `掘る ×${a.dig} → ×${b.dig}`, up: b.dig > a.dig };
  if (id === 'techo') return { line: '証言の扇形が 細くなる', up: cur !== 'techo' };
  if (id === 'detector') return { line: '近くに店があるか 分かる', up: cur !== 'detector' };
  const sp = (t: typeof a) => (1 / t.probe).toFixed(1);
  return { line: `刺す ×${sp(a)} → ×${sp(b)}`, up: b.probe < a.probe };
}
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

/** 0〜1 の決まった乱数（桜の花の位置を 毎回同じにする） */
const h01 = (n: number) => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

/** 桜の花びら（先が V字に切れこんだ形） */
function petalPath(c: CanvasRenderingContext2D, r: number) {
  c.beginPath();
  c.moveTo(0, -r);
  c.quadraticCurveTo(r * 1.1, -r * 0.4, r * 0.45, r * 0.9);
  c.lineTo(0, r * 0.55);
  c.lineTo(-r * 0.45, r * 0.9);
  c.quadraticCurveTo(-r * 1.1, -r * 0.4, 0, -r);
}

/** 桜の花1つ（花びら5枚と 濃いピンクの まん中） */
function sakuraFlower(c: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.fillStyle = '#fff3f6';
  c.strokeStyle = 'rgba(200,90,120,0.55)';
  c.lineWidth = 0.8;
  for (let k = 0; k < 5; k++) {
    c.save();
    c.rotate((k * Math.PI * 2) / 5);
    c.translate(0, -r * 0.62);
    petalPath(c, r * 0.6);
    c.fill();
    c.stroke();
    c.restore();
  }
  c.fillStyle = '#e46a8a';
  c.beginPath();
  c.arc(0, 0, r * 0.22, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/**
 * 桜の木（x：根もと、gy：地面、k：大きさ。年ごとに 0.55 → 1.3）。bloom：咲きぐあい（0〜1）、t：時間（花びらが散る）
 *   幹と枝 → 花のかたまり（うすいピンク）→ 小さな花（花びら5枚）→ 散る花びら
 */
function drawSakura(pen: Pen, x: number, gy: number, k: number, bloom: number, t: number) {
  const c = pen.ctx;
  const bark = '#5e4234';
  c.save();
  c.translate(x, gy);
  c.scale(k, k);
  // 幹（根もとが太い）と 枝
  pen.poly([-13, 0, -7, -70, -4, -118, 4, -118, 8, -70, 14, 0], { fill: bark, lw: 2.5 });
  const branches: [number, number, number, number, number][] = [
    [-2, -96, -62, -160, 7],
    [2, -104, 56, -170, 7],
    [0, -114, 6, -200, 6],
    [-30, -128, -86, -142, 4],
    [30, -138, 84, -150, 4],
    [-40, -142, -40, -196, 3.5],
    [34, -150, 36, -206, 3.5],
  ];
  for (const [x1, y1, x2, y2, lw] of branches) pen.line(x1, y1, x2, y2, { stroke: bark, lw });
  // 花のかたまり
  const blobs = [
    [-62, -168, 36], [-24, -198, 34], [14, -212, 36], [52, -186, 36], [84, -152, 28], [-88, -142, 28],
    [-40, -146, 30], [20, -162, 34], [-6, -236, 26], [58, -220, 26], [-72, -204, 24], [44, -134, 26],
  ];
  // 線は 木ぜんたいの まわりだけ（先に すこし大きい円を 墨で塗り、上から ピンクを重ねる）
  const size = (i: number, r: number) => {
    const p = Math.max(0, Math.min(1, (bloom - (i / blobs.length) * 0.7) * 3));
    return r * p * (p > 0 && p < 1 ? 1 + Math.sin(p * Math.PI) * 0.15 : 1);
  };
  for (const pass of [0, 1]) {
    blobs.forEach(([dx, dy, r], i) => {
      const rr = size(i, r);
      if (rr <= 0) return;
      c.fillStyle = pass === 0 ? INK : i % 3 === 0 ? '#f7c6d4' : '#f9d5df';
      c.beginPath();
      c.arc(dx, dy, rr + (pass === 0 ? 2 : 0), 0, Math.PI * 2);
      c.fill();
    });
  }
  blobs.forEach(([dx, dy, r], i) => {
    const p = Math.max(0, Math.min(1, (bloom - (i / blobs.length) * 0.7) * 3));
    if (p <= 0) return;
    // ふんわりした明るいところ
    c.fillStyle = 'rgba(255,240,244,0.7)';
    c.beginPath();
    c.arc(dx - r * 0.25, dy - r * 0.3, r * 0.45 * p, 0, Math.PI * 2);
    c.fill();
    // 小さな花
    const n = Math.round(r / 5);
    for (let j = 0; j < n; j++) {
      const a = h01(i * 31 + j * 7) * Math.PI * 2;
      const d = Math.sqrt(h01(i * 17 + j * 13)) * r * 0.82 * p;
      sakuraFlower(c, dx + Math.cos(a) * d, dy + Math.sin(a) * d, (4.2 + h01(i + j * 3) * 1.8) * p, a);
    }
  });
  c.restore();
  // 散る花びら（木が大きいほど 多い）
  if (bloom > 0.3) {
    const n = Math.round(16 + (30 * (k - 0.55)) / 0.7);
    c.fillStyle = '#f5b3c6';
    for (let i = 0; i < n; i++) {
      const sp = 16 + (i % 5) * 7;
      const fx = x - 140 * k + ((h01(i * 3.1) * 260 * k + t * sp * 0.5 + Math.sin(t * 1.3 + i) * 16) % (W + 40)) - 20;
      const fy = gy - 240 * k + ((h01(i * 7.7) * 400 + t * sp) % (240 * k + 300));
      c.save();
      c.translate(fx, fy);
      c.rotate(t * 1.6 + i);
      c.scale(1, 0.6 + 0.4 * Math.sin(t * 3 + i));
      petalPath(c, 4.2);
      c.fill();
      c.restore();
    }
  }
}
