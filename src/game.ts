// 画面・入力・演出。ルールは logic.ts、数値は balance.ts にある
import { BAL, GIFT_IDS, NOTE_IDS, UpgradeKind, nextPointDepth, noteCost, pochiTier, satoMult, toolTier } from './balance';
import { Sfx } from './audio';
import { GIFTS, POCHI_NAMES, RARITY_COLORS, RARITY_NAMES, STRATA, TOOL_NAMES } from './data/strata';
import { NEWS, NEWS_POCHI, POCHI_TIER_LINES, SATO, TIER_LINES, TOSHIKO } from './data/lines';
import { GIFT_INFO, GIFT_PROMPT, NOTE_INFO, STUDY } from './data/study';
import { clock, meters, smallMeters, yen } from './format';
import {
  AwayResult,
  GameEvent,
  State,
  StudyPoints,
  buy,
  buyNote,
  canSubmit,
  isSetComplete,
  mods,
  pickGift,
  studyPoints,
  submit,
  canBuy,
  challenge,
  collectShiny,
  costOf,
  digSpeed,
  isUnlocked,
  levelOf,
  metersPerSecPochi,
  metersPerSwing,
  newState,
  press,
  simulateAway,
  step,
  zukanCount,
} from './logic';
import { C, drawBoss, drawGift, drawHorita, drawPochi, drawSato, drawTool, drawToshiko } from './render/chars';
import { INK, Pen, paperPattern } from './render/pen';
import { clearSave, load, loadPref, save, savePref } from './save';

const W = 390;
const FONT = '"Klee One", "Hiragino Maru Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
const PAPER = '#fbf3e0';
const AMBER = '#f2b544';
const PPM = 30; // 1m を何px で描くか

interface Btn {
  x: number;
  y: number;
  w: number;
  h: number;
  fn: () => void;
}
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
interface Popup {
  x: number;
  y: number;
  text: string;
  life: number;
  max: number;
  col: string;
  size: number;
}
type ItemEv = Extract<GameEvent, { t: 'item' }>;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];
const hash = (i: number) => {
  const x = Math.sin(i * 91.345 + 17.17) * 43758.5453;
  return x - Math.floor(x);
};

export class Game {
  private ctx: CanvasRenderingContext2D;
  private pen: Pen;
  private dpr = 1;
  private scale = 1;
  private H = 760;
  private paper: CanvasPattern | null;
  private s: State;
  private sfx = new Sfx();
  private screen: 'title' | 'play' = 'title';
  private hasSave: boolean;
  private time = 0;
  private btns: Btn[] = [];

  // 演出の状態
  private swing = 0;
  private squash = 0;
  private shake = 0;
  private bossHitFx = 0;
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private cards: ItemEv[] = [];
  private card: { ev: ItemEv; life: number; max: number } | null = null;
  private banners: { title: string; sub: string; col: string }[] = [];
  private banner: { title: string; sub: string; col: string; life: number } | null = null;
  private talk: { who: 'toshiko' | 'sato'; text: string; shown: number; life: number } | null = null;
  private talkQueue: { who: 'toshiko' | 'sato'; text: string }[] = [];
  private heroSay: { text: string; life: number } | null = null;
  private pochiMoney = 0;
  private tapMoney = 0;
  private tapPopT = 0;
  private pochiPopT = 0;
  private news = { text: '', x: 0, w: 0 };
  private lastTap = 0;
  private idleSaid = false;
  private chatterT = 50;
  private affordSince = -1;
  private hintSaidT = -999;
  private freeHintSaid = false;
  private pressed = false; // 一度でも長押ししたか
  private pointerDown = false;
  private shinyPos = { x: 0, y: 0 };
  private away: AwayResult | null = null;
  private hiddenAt = 0;
  private endCard = false;
  private menu = false;
  private confirmReset = 0;
  private saveT = 0;
  private sideSaid = false;
  private rowFlash: Partial<Record<UpgradeKind, number>> = {};
  // M2：図鑑・自由研究・ノート・差し入れの画面
  private modal: null | 'gift' | 'zukan' | 'submit' | 'note' = null;
  private giftDelay = 0;
  private lastSubmit: { points: StudyPoints; comment: string; runs: number } | null = null;

  constructor(private cv: HTMLCanvasElement) {
    this.ctx = cv.getContext('2d')!;
    this.pen = new Pen(this.ctx);
    this.paper = paperPattern(this.ctx);
    const saved = load();
    this.hasSave = !!saved;
    this.s = saved ?? newState((Math.random() * 1e9) | 0);
    this.sfx.muted = loadPref('muted') === '1';
    this.resize();
    window.addEventListener('resize', () => this.resize());
    cv.addEventListener('pointerdown', (e) => this.onPointer(e));
    const up = () => this.release();
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', up);
    document.addEventListener('visibilitychange', () => {
      if (this.screen !== 'play') return;
      if (document.hidden) {
        this.release();
        this.hiddenAt = Date.now();
        this.saveNow();
      } else if (this.hiddenAt) {
        // スマホでアプリを切り替えて戻ってきたときも、留守のあいだの分を進める
        this.comeBack((Date.now() - this.hiddenAt) / 1000);
        this.hiddenAt = 0;
      }
    });
    this.nextNews();
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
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

  private get L() {
    const H = this.H;
    const rowH = 60;
    const stripH = 34;
    const panelH = stripH + 6 + rowH * 3 + 6 * 2 + 14;
    const sceneY = 98;
    const panelY = H - panelH;
    const sceneH = panelY - 6 - sceneY;
    const heroY = sceneY + Math.round(sceneH * 0.6);
    return { H, rowH, stripH, panelY, sceneY, sceneH, sceneB: sceneY + sceneH, heroX: 188, heroY };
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
    if (this.screen !== 'play' || this.menu || this.endCard || this.modal || this.away) return;
    const L = this.L;
    if (y >= L.sceneY && y <= L.sceneB) {
      // 押している間は「ふんばり」（速く掘る）
      this.pointerDown = true;
      this.pressed = true;
      press(this.s, true);
      this.lastTap = this.time;
      this.idleSaid = false;
      for (let i = 0; i < 3; i++) this.particles.push({ x, y, vx: rnd(-40, 40), vy: rnd(-60, -10), life: 0.4, max: 0.4, col: 'rgba(255,255,255,0.7)', r: rnd(1.5, 3) });
    }
  }

  private release() {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    press(this.s, false);
  }

  private saveNow() {
    this.s.savedAt = Date.now();
    save(this.s);
  }

  /** 留守のあいだの分を進めて、カードで見せる */
  private comeBack(secs: number) {
    const r = simulateAway(this.s, secs);
    if (!r) return;
    this.away = r;
    this.say('toshiko', pick(TOSHIKO.away), true);
    this.saveNow();
  }

  private startPlay() {
    this.screen = 'play';
    this.sfx.unlock();
    if (this.hasSave) {
      const secs = this.s.savedAt ? (Date.now() - this.s.savedAt) / 1000 : 0;
      this.comeBack(secs);
      if (!this.away) this.say('toshiko', TOSHIKO.welcomeBack);
    } else {
      this.say('toshiko', TOSHIKO.start);
      this.heroSay = { text: TOSHIKO.startHero, life: 5.5 };
    }
    this.lastTap = this.time;
  }

  // ---------------------------------------------------------------- 更新

  private update(dt: number) {
    this.time += dt;
    this.pen.begin(Math.floor(this.time * 4));
    this.swing = Math.max(0, this.swing - dt * 7);
    this.squash = Math.max(0, this.squash - dt * 9);
    this.shake = Math.max(0, this.shake - dt * 3);
    this.bossHitFx = Math.max(0, this.bossHitFx - dt * 6);
    this.updateFx(dt);
    this.news.x -= dt * 48;
    if (this.news.x < -this.news.w - 20) this.nextNews();
    if (this.screen !== 'play') return;
    // 計画ノートを開いているあいだは、夏休みは始まっていない（時間を止める）
    if (this.modal === 'note') return;

    // ルールを進める（細かく刻む）
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(0.05, left);
      step(this.s, h);
      left -= h;
    }
    for (const e of this.s.events) this.onEvent(e);
    this.s.events = [];
    this.sfx.setDepth(this.s.depth);

    // 差し入れ：岩盤の演出が終わってから、3つから選んでもらう
    this.giftDelay -= dt;
    if (this.s.offer && !this.modal && this.giftDelay <= 0 && !this.endCard && !this.away) {
      this.modal = 'gift';
      this.release();
      this.say('toshiko', GIFT_PROMPT, true);
    }

    this.director(dt);
    this.saveT += dt;
    if (this.saveT > 5) {
      this.saveT = 0;
      this.saveNow();
    }
  }

  private updateFx(dt: number) {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 220) this.particles.splice(0, this.particles.length - 220);
    for (const p of this.popups) {
      p.life -= dt;
      p.y -= dt * 38;
    }
    this.popups = this.popups.filter((p) => p.life > 0);
    if (this.popups.length > 30) this.popups.splice(0, this.popups.length - 30);

    if (this.card) {
      this.card.life -= dt;
      if (this.card.life <= 0) this.card = null;
    }
    if (!this.card && this.cards.length) {
      const ev = this.cards.shift()!;
      const max = [1.9, 2.4, 3, 4][ev.rarity];
      this.card = { ev, life: max, max };
    }
    if (this.banner) {
      this.banner.life -= dt;
      if (this.banner.life <= 0) this.banner = null;
    }
    if (!this.banner && this.banners.length) this.banner = { ...this.banners.shift()!, life: 2.1 };

    if (this.talk) {
      const before = Math.floor(this.talk.shown);
      this.talk.shown += dt * 22;
      if (Math.floor(this.talk.shown) > before && this.talk.shown < this.talk.text.length) this.sfx.blip();
      if (this.talk.shown >= this.talk.text.length) this.talk.life -= dt;
      if (this.talk.life <= 0) this.talk = null;
    }
    if (!this.talk && this.talkQueue.length) {
      const n = this.talkQueue.shift()!;
      this.talk = { ...n, shown: 0, life: 3 };
    }
    if (this.heroSay) {
      this.heroSay.life -= dt;
      if (this.heroSay.life <= 0) this.heroSay = null;
    }
  }

  /** 時間で起きるひとこと（ヒント・放置・雑談） */
  private director(dt: number) {
    const s = this.s;
    // 軍手はタダ（進捗付与効果）。押してもらえるまで声をかける
    if (!s.freeToolUsed && !this.freeHintSaid && this.time > 6) {
      this.freeHintSaid = true;
      this.say('toshiko', TOSHIKO.freeTool);
    }
    // 買えるのに買っていないとき
    const affordable = (['tool', 'pochi', 'sato'] as UpgradeKind[]).some((k) => isUnlocked(s, k) && canBuy(s, k));
    if (affordable) {
      if (this.affordSince < 0) this.affordSince = this.time;
      if (this.time - this.affordSince > 9 && this.time - this.hintSaidT > 60 && !this.talk) {
        this.hintSaidT = this.time;
        this.say('toshiko', TOSHIKO.buyHint);
      }
    } else this.affordSince = -1;
    // 放置
    if (!this.idleSaid && this.time - this.lastTap > 25 && s.phase !== 'boss') {
      this.idleSaid = true;
      this.say('toshiko', s.pochiLv > 0 ? TOSHIKO.idlePochi : pick(TOSHIKO.idle));
    }
    // 雑談
    this.chatterT -= dt;
    if (this.chatterT <= 0) {
      this.chatterT = rnd(40, 70);
      if (!this.talk && s.phase === 'dig') this.say('toshiko', this.fill(pick(TOSHIKO.chatter)));
    }
    // タップの稼ぎは少しまとめて出す（連打で数字が重ならないように）
    this.tapPopT -= dt;
    if (this.tapPopT <= 0 && this.tapMoney >= 1) {
      this.tapPopT = 0.16;
      const L = this.L;
      this.popups.push({ x: L.heroX + rnd(-10, 70), y: L.heroY - 72 + rnd(-10, 10), text: '+' + yen(this.tapMoney), life: 0.8, max: 0.8, col: '#b07a2a', size: 15 });
      this.tapMoney = 0;
    }
    // ポチの稼ぎは1秒ごとにまとめて出す
    this.pochiPopT -= dt;
    if (this.pochiPopT <= 0 && this.pochiMoney > 0) {
      this.pochiPopT = 1.2;
      const L = this.L;
      this.popups.push({ x: L.heroX - 62, y: L.heroY - 40, text: '+' + yen(this.pochiMoney), life: 1, max: 1, col: '#b07a2a', size: 13 });
      this.pochiMoney = 0;
    }
  }

  private fill(t: string): string {
    const s = this.s;
    return t
      .replace('{depth}', meters(s.depth))
      .replace('{stratum}', STRATA[s.stratum].name)
      .replace('{pochi}', smallMeters(metersPerSecPochi(s)));
  }

  private say(who: 'toshiko' | 'sato', text: string, urgent = false) {
    if (!text) return;
    if (urgent || !this.talk) {
      this.talk = { who, text, shown: 0, life: 3 };
      if (urgent) this.talkQueue = [];
    } else if (this.talkQueue.length < 2) this.talkQueue.push({ who, text });
  }

  private onEvent(e: GameEvent) {
    const L = this.L;
    const s = this.s;
    switch (e.t) {
      case 'swing': {
        this.swing = 1;
        this.squash = 1;
        if (s.phase !== 'boss') this.sfx.dig(e.boost ? 1 : 0.55);
        // 1振りで進む深さが大きいほど、土ぼこりも派手に（強くなったのが目に見えるように）
        const power = Math.min(14, 3 + Math.log2(1 + metersPerSwing(s) * 40) * 2);
        const px = L.heroX + 30;
        for (let i = 0; i < power; i++) {
          const col = pick([STRATA[s.stratum].color, STRATA[s.stratum].dark, '#c9a27a']);
          this.particles.push({ x: px + rnd(-8, 8), y: L.heroY - 2, vx: rnd(-90, 120) * (1 + power / 14), vy: rnd(-220, -90) * (1 + power / 20), life: rnd(0.4, 0.7), max: 0.7, col, r: rnd(2, 4.5) });
        }
        break;
      }
      case 'dig':
        if (e.src === 'hero') this.tapMoney += e.money;
        else this.pochiMoney += e.money;
        if (e.src === 'hero' && s.phase === 'side' && !this.sideSaid) {
          this.sideSaid = true;
          this.say('toshiko', TOSHIKO.sideFirst);
        }
        break;
      case 'item': {
        // はじめて見る物と、レア以上はカードで。ふつうの物は小さく出してテンポよく（ザクザク感）
        const big = e.first || e.rarity >= 2;
        if (big && this.cards.length < 3) {
          this.cards.push(e);
          const lines = e.rarity === 3 ? SATO.legend : e.rarity === 2 ? SATO.rare : SATO.normal;
          this.say('sato', pick(lines).replace('{item}', e.name), e.rarity >= 2);
        } else {
          this.popups.push({ x: L.heroX + rnd(-40, 60), y: L.heroY - 96 + rnd(-14, 14), text: `${e.name} +${yen(e.value)}`, life: 1.3, max: 1.3, col: RARITY_COLORS[e.rarity] === '#a89a86' ? '#7a5a3a' : RARITY_COLORS[e.rarity], size: 14 });
        }
        this.sfx.item(e.rarity, big ? 1 : 0.5);
        for (let i = 0; i < 6 + e.rarity * 6; i++)
          this.particles.push({ x: L.heroX + 30, y: L.heroY, vx: rnd(-160, 160), vy: rnd(-300, -120), life: 0.7, max: 0.7, col: pick([AMBER, '#fff3b0', RARITY_COLORS[e.rarity]]), r: rnd(1.5, 3) });
        if (e.rarity >= 2) this.shake = 0.5;
        break;
      }
      case 'shiny': {
        // 壁のどこかが光る（左右の壁）
        const left = Math.random() < 0.5;
        this.shinyPos = { x: left ? rnd(28, 92) : rnd(306, 366), y: rnd(L.sceneY + 110, L.heroY - 10) };
        this.sfx.sparkle();
        if (!this.talk) this.say('toshiko', pick(TOSHIKO.shinyAppear));
        break;
      }
      case 'shinyGone':
        this.say('toshiko', TOSHIKO.shinyMissed);
        break;
      case 'shinyGot':
        this.sfx.item(2);
        this.shake = 0.6;
        for (let i = 0; i < 30; i++)
          this.particles.push({ x: this.shinyPos.x, y: this.shinyPos.y, vx: rnd(-200, 200), vy: rnd(-300, 50), life: 0.9, max: 0.9, col: pick([AMBER, '#fff3b0', '#ffffff']), r: rnd(2, 4) });
        if (e.kind === 'money') {
          this.banners.unshift({ title: 'へそくりだ！', sub: `+${yen(e.value)}`, col: '#d9a23a' });
          this.say('toshiko', TOSHIKO.shinyMoney, true);
        } else if (e.kind === 'fever') {
          this.banners.unshift({ title: 'トシ子さんの おにぎり！', sub: `${e.value}秒間 掘る速さ ×${BAL.shiny.feverMult}`, col: '#e07a5f' });
          this.say('toshiko', TOSHIKO.shinyFever, true);
        } else {
          this.banners.unshift({ title: '宝の地図だ！', sub: `次の${e.value}個は「めずらしい」以上`, col: '#4f86c6' });
          this.say('toshiko', TOSHIKO.shinyMap, true);
        }
        break;
      case 'buy':
        this.sfx.buy();
        this.rowFlash[e.kind] = 0.4;
        if (e.free) this.say('toshiko', TOSHIKO.freeToolDone, true);
        if (e.kind === 'pochi' && e.lv === 1) this.say('toshiko', TOSHIKO.pochiFirst, true);
        if (e.kind === 'sato') this.say('sato', pick(SATO.gift).replace('{gift}', GIFTS[Math.min(e.lv - 1, GIFTS.length - 1)]), true);
        break;
      case 'tier':
        this.sfx.tier();
        if (e.kind === 'tool') {
          this.banners.push({ title: `道具が「${toolName(e.tier)}」になった！`, sub: `掘る力 ×${fmtMult(BAL.tool.tierMult)}`, col: AMBER });
          this.say('toshiko', TIER_LINES[Math.min(e.tier, 7)] ?? '', true);
        } else if (e.kind === 'pochi') {
          this.banners.push({ title: `${pochiName(e.tier)}！`, sub: `ポチの力 ×${fmtMult(BAL.pochi.tierMult)}`, col: AMBER });
          this.say('toshiko', POCHI_TIER_LINES[Math.min(e.tier, 5)] ?? '', true);
        }
        break;
      case 'unlock':
        this.rowFlash[e.kind] = 2;
        this.say('toshiko', e.kind === 'pochi' ? TOSHIKO.pochiUnlock : TOSHIKO.satoUnlock, true);
        break;
      case 'bossIntro': {
        const b = STRATA[e.k].boss!;
        this.sfx.bossIntro();
        this.shake = 1;
        if (s.bossTries === 0) {
          this.banners.unshift({ title: 'なにか かたいものに 当たった！', sub: `${b.name}（${BAL.boss.time + mods(s).bossTime}秒で 掘りぬけ）`, col: '#d9534a' });
          this.say('toshiko', b.intro, true);
        } else this.banners.unshift({ title: `${b.name}に もう一回！`, sub: `${BAL.boss.time + mods(s).bossTime}秒で 掘りぬけ`, col: '#d9534a' });
        break;
      }
      case 'bossHit':
        if (e.src === 'hero') {
          this.sfx.bossHit();
          this.bossHitFx = 1;
          for (let i = 0; i < 4; i++)
            this.particles.push({ x: L.heroX + 30 + rnd(-10, 10), y: L.heroY, vx: rnd(-140, 140), vy: rnd(-260, -80), life: 0.4, max: 0.4, col: pick(['#ffffff', '#cfd6d6', '#9aa3a3']), r: rnd(1.5, 3.5) });
        }
        break;
      case 'bossWin': {
        const b = STRATA[e.k].boss!;
        this.sfx.win();
        this.shake = 1.4;
        this.banners.unshift({ title: `${b.name}を 掘りぬけた！`, sub: `ほうび +${yen(e.reward)}`, col: '#5aa36b' });
        this.say('toshiko', b.win, true);
        for (let i = 0; i < 40; i++)
          this.particles.push({ x: L.heroX + rnd(-60, 60), y: L.heroY + rnd(0, 30), vx: rnd(-200, 200), vy: rnd(-380, -120), life: rnd(0.6, 1.1), max: 1.1, col: pick(['#9aa3a3', AMBER, '#ffffff', STRATA[e.k].color]), r: rnd(2, 5) });
        break;
      }
      case 'bossLose':
        this.sfx.lose();
        this.banners.unshift({
          title: '時間切れ……',
          sub: `ヒビは残った（あと ${Math.max(1, Math.ceil((this.s.bossHp / this.s.bossMax) * 100))}%）。横穴で稼いで もう一回`,
          col: '#8a7a6a',
        });
        this.say('toshiko', pick(TOSHIKO.bossLose), true);
        this.sideSaid = false;
        break;
      case 'stratum':
        if (e.k > 0) {
          const st = STRATA[Math.min(e.k, STRATA.length - 1)];
          this.banners.push({ title: st.name, sub: st.sub, col: st.color });
          if (st.enter) this.say('toshiko', st.enter);
        }
        break;
      case 'clearM0':
        this.say('toshiko', TOSHIKO.clear);
        setTimeout(() => (this.endCard = true), 3500);
        break;
      case 'offer':
        this.giftDelay = 2.6;
        break;
      case 'gift': {
        const g = GIFT_INFO[e.id];
        this.sfx.tier();
        this.banners.unshift({ title: `差し入れ：${g.name}${e.n > 1 ? ` ×${e.n}` : ''}`, sub: g.effect(), col: '#7a9a5a' });
        this.say('toshiko', g.line, true);
        break;
      }
      case 'set': {
        this.sfx.win();
        this.shake = 1;
        this.banners.unshift({ title: `図鑑：${STRATA[e.k].name}が そろった！`, sub: `土代 ×${BAL.zukan.setBonus}（ずっと）`, col: '#4f86c6' });
        this.say('toshiko', STUDY.setDone, true);
        break;
      }
      case 'submit':
        this.sfx.win();
        this.lastSubmit = { points: e.points, comment: pick(STUDY.teacher).replace('{depth}', meters(this.s.meta.bestDepth)), runs: e.runs };
        this.particles = [];
        this.popups = [];
        this.cards = [];
        this.card = null;
        this.banners = [];
        this.banner = null;
        this.talk = null;
        this.talkQueue = [];
        this.modal = 'note';
        break;
    }
  }

  private nextNews() {
    const s = this.s;
    let t = pick(NEWS);
    if (s && s.pochiLv > 0 && Math.random() < 0.2) t = NEWS_POCHI;
    this.news.text = s ? this.fill(t) : t;
    this.ctx.font = `600 13px ${FONT}`;
    this.news.w = this.ctx.measureText(this.news.text).width;
    this.news.x = 240;
  }

  // ---------------------------------------------------------------- 描画

  private draw() {
    const c = this.ctx;
    c.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
    this.btns = [];
    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, this.H);

    if (this.screen === 'title') {
      this.drawTitle();
    } else {
      this.drawScene();
      this.drawHud();
      this.drawPanel();
      if (this.endCard) this.drawEndCard();
      if (this.away) this.drawAwayCard();
      if (this.modal === 'gift') this.drawGiftModal();
      if (this.modal === 'zukan') this.drawZukanModal();
      if (this.modal === 'submit') this.drawSubmitModal();
      if (this.modal === 'note') this.drawNoteModal();
      if (this.menu) this.drawMenu();
    }
    if (this.paper) {
      c.fillStyle = this.paper;
      c.fillRect(0, 0, W, this.H);
    }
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

  /** 折り返したテキストの行 */
  private wrap(str: string, size: number, maxW: number): string[] {
    const c = this.ctx;
    c.font = `600 ${size}px ${FONT}`;
    const lines: string[] = [];
    let cur = '';
    for (const ch of str) {
      if (c.measureText(cur + ch).width > maxW && cur) {
        lines.push(cur);
        cur = ch;
      } else cur += ch;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  private button(x: number, y: number, w: number, h: number, label: string, fn: () => void, col = AMBER, size = 17) {
    const p = this.pen;
    p.rect(x + 2, y + 4, w, h, { fill: 'rgba(59,42,32,0.25)', stroke: 'none' }, 12);
    p.rect(x, y, w, h, { fill: col, lw: 2.5 }, 12);
    this.text(label, x + w / 2, y + h / 2 + 1, size, INK, 'center');
    this.btns.push({ x, y, w, h, fn });
  }

  // ---- タイトル
  private drawTitle() {
    const H = this.H;
    const p = this.pen;
    const c = this.ctx;
    // 空と庭
    const g = c.createLinearGradient(0, 0, 0, H * 0.6);
    g.addColorStop(0, '#8fd3f4');
    g.addColorStop(1, '#d7f1fb');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H * 0.62);
    this.drawSun(320, 90);
    this.drawCloud(80 + ((this.time * 6) % 480) - 60, 120, 1);
    this.drawCloud(250 + ((this.time * 4) % 480) - 60, 70, 0.7);
    const gy = H * 0.62;
    c.fillStyle = STRATA[0].color;
    c.fillRect(0, gy, W, H - gy);
    p.rect(-10, gy - 8, W + 20, 14, { fill: '#7cc46a', lw: 2.5 }, 4);
    this.drawHouse(gy);
    // 穴
    p.ellipse(205, gy + 4, 46, 10, { fill: '#4a3324', lw: 2.5 });
    drawHorita(p, 150, gy - 2, { tier: 2, swing: 0, t: this.time, squash: 0 });
    drawPochi(p, 268, gy - 2, { t: this.time, digging: false, tier: 0 });

    // タイトル
    this.pen.rect(30, H * 0.16, W - 60, 120, { fill: 'rgba(251,243,224,0.92)', lw: 3 }, 16);
    this.text('堀田さんちの穴', W / 2, H * 0.16 + 52, 40, INK, 'center');
    this.text('〜 定年おじさん、地球をほる 〜', W / 2, H * 0.16 + 94, 15, '#7a5a40', 'center');

    const by = gy + 60;
    this.button(W / 2 - 110, by, 220, 58, this.hasSave ? 'つづきから' : 'はじめる', () => this.startPlay(), AMBER, 22);
    if (this.hasSave)
      this.button(W / 2 - 100, by + 76, 200, 40, this.time < this.confirmReset ? 'もう一回押すと 消えます' : 'はじめから', () => this.reset(), '#e6dccb', 14);
    if (this.s.meta.runs > 0) this.text(`${this.s.meta.runs + 1}回目の夏休み　はなまる ${this.s.meta.totalHanamaru}`, W / 2, by - 22, 14, '#fff8e8', 'center', 'rgba(40,24,14,0.6)');
    this.text('M2 試作版　・　音が出ます', W / 2, H - 24, 12, '#f4e6d0', 'center');
  }

  private reset() {
    if (this.time > this.confirmReset) {
      this.confirmReset = this.time + 3;
      return;
    }
    clearSave();
    location.reload();
  }

  private drawSun(x: number, y: number) {
    const p = this.pen;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + this.time * 0.2;
      p.line(x + Math.cos(a) * 30, y + Math.sin(a) * 30, x + Math.cos(a) * 40, y + Math.sin(a) * 40, { stroke: '#e8a93a', lw: 2.5 });
    }
    p.circle(x, y, 24, { fill: '#ffd35c', stroke: '#e8a93a', lw: 2.5 });
  }

  private drawCloud(x: number, y: number, s: number) {
    const p = this.pen;
    p.ellipse(x, y, 34 * s, 14 * s, { fill: '#ffffff', stroke: '#c9dfe8', lw: 2 });
    p.ellipse(x - 14 * s, y - 8 * s, 16 * s, 12 * s, { fill: '#ffffff', stroke: 'none' });
    p.ellipse(x + 10 * s, y - 10 * s, 18 * s, 14 * s, { fill: '#ffffff', stroke: 'none' });
  }

  private drawHouse(gy: number) {
    const p = this.pen;
    // 家（左端）と縁側
    p.rect(-20, gy - 130, 100, 124, { fill: '#efe2c6', lw: 2.5 });
    p.poly([-30, gy - 128, 96, gy - 128, 70, gy - 160, -30, gy - 160], { fill: '#6f7f8f', lw: 2.5 });
    p.rect(4, gy - 100, 60, 52, { fill: '#cfeaf5', lw: 2 }, 2);
    p.line(34, gy - 100, 34, gy - 48, { lw: 1.6 });
    p.rect(-20, gy - 24, 104, 12, { fill: C.wood, lw: 2.2 });
    p.line(-10, gy - 12, -10, gy, { lw: 2 });
    p.line(74, gy - 12, 74, gy, { lw: 2 });
    // 塀（佐藤さんちとの境）
    for (let i = 0; i < 6; i++) p.rect(316 + i * 13, gy - 48, 11, 44, { fill: C.wood, lw: 1.8 }, 1);
  }

  // ---- 地層の断面
  private drawScene() {
    const c = this.ctx;
    const p = this.pen;
    const L = this.L;
    const s = this.s;
    c.save();
    c.beginPath();
    c.rect(0, L.sceneY, W, L.sceneH);
    c.clip();
    if (this.shake > 0) c.translate(rnd(-1, 1) * this.shake * 4, rnd(-1, 1) * this.shake * 4);

    const yOf = (d: number) => L.heroY + (d - s.depth) * PPM;
    const surfaceY = yOf(0);
    const top = L.sceneY - 10;
    const bot = L.sceneB + 10;

    // 空
    if (surfaceY > top) {
      const g = c.createLinearGradient(0, surfaceY - 300, 0, surfaceY);
      g.addColorStop(0, '#8fd3f4');
      g.addColorStop(1, '#d7f1fb');
      c.fillStyle = g;
      c.fillRect(0, top, W, surfaceY - top);
      this.drawSun(330, surfaceY - 190);
      this.drawCloud(((this.time * 6) % 520) - 60, surfaceY - 150, 0.9);
    }
    // 地層
    for (let k = 0; k < STRATA.length; k++) {
      const st = BAL.strata[k];
      const y0 = Math.max(top, yOf(st.top));
      const y1 = Math.min(bot, isFinite(st.bottom) ? yOf(st.bottom) : bot);
      if (y1 <= y0) continue;
      c.fillStyle = STRATA[k].color;
      c.fillRect(0, y0, W, y1 - y0);
      // 地層のすじ
      const step = 0.8;
      const d0 = Math.ceil((s.depth + (y0 - L.heroY) / PPM) / step);
      const d1 = Math.floor((s.depth + (y1 - L.heroY) / PPM) / step);
      for (let i = d0; i <= d1; i++) {
        const y = yOf(i * step);
        p.poly([0, y, 130, y + 3 * Math.sin(i), 260, y - 2, W, y + 2 * Math.cos(i)], { stroke: STRATA[k].line, lw: 1.4, amp: 1.6 }, false);
      }
      // 埋まっているもの
      const dd0 = Math.floor((s.depth + (y0 - L.heroY) / PPM) / 1.1);
      const dd1 = Math.ceil((s.depth + (y1 - L.heroY) / PPM) / 1.1);
      for (let i = dd0; i <= dd1; i++) {
        const d = i * 1.1;
        if (d < st.top || d > st.bottom) continue;
        const hx = hash(i);
        const x = hx < 0.5 ? 10 + hx * 170 : 300 + (hx - 0.5) * 160;
        this.drawDecor(STRATA[k].decor, x, yOf(d), hash(i + 7));
      }
      // 境目の線
      if (isFinite(st.bottom)) {
        const by = yOf(st.bottom);
        if (by > top && by < bot) p.poly([0, by, 200, by + 4, W, by - 2], { stroke: INK, lw: 3, amp: 2 }, false);
      }
    }
    // 地上
    if (surfaceY > top) {
      p.rect(-10, surfaceY - 8, W + 20, 14, { fill: '#7cc46a', lw: 2.5 }, 4);
      this.drawHouse(surfaceY);
      // 掘った土の山（深いほど大きい）
      const mh = Math.min(70, 8 + s.depth * 3);
      p.ellipse(276, surfaceY - 2, 34 + mh * 0.3, mh, { fill: STRATA[0].dark, lw: 2.2 }, 0, Math.PI, Math.PI * 2);
    }
    // 穴（たて坑）
    const shL = 108;
    const shR = 290;
    const shTop = Math.max(top, surfaceY);
    if (L.heroY > shTop) {
      c.fillStyle = 'rgba(40,24,14,0.55)';
      c.fillRect(shL, shTop, shR - shL, L.heroY - shTop + 2);
      p.line(shL, shTop, shL, L.heroY, { lw: 3, amp: 1.8 });
      p.line(shR, shTop, shR, L.heroY, { lw: 3, amp: 1.8 });
      // なわばしご
      const ladX = shL + 12;
      p.line(ladX, shTop, ladX, L.heroY - 4, { stroke: '#d8b98a', lw: 2.2 });
      p.line(ladX + 16, shTop, ladX + 16, L.heroY - 4, { stroke: '#d8b98a', lw: 2.2 });
      const r0 = Math.ceil((shTop - surfaceY) / 20);
      for (let i = r0; surfaceY + i * 20 < L.heroY - 4; i++) {
        const ry = surfaceY + i * 20;
        p.line(ladX, ry, ladX + 16, ry, { stroke: '#d8b98a', lw: 2 });
      }
    }
    // 底
    p.poly([shL, L.heroY, (shL + shR) / 2, L.heroY + 6, shR, L.heroY], { lw: 2.5, amp: 1.2 }, false);

    // 地中に埋まっている「何か」（掘り進むと近づいてくる。中身はわからない＝期待）
    if (s.phase === 'dig') {
      for (const thr of s.nextItems) {
        const y = yOf(s.depth + (thr - s.dug)) + 10;
        if (y > L.sceneB + 20 || y < L.heroY + 4) continue;
        const x = 150 + hash(Math.floor(thr * 97)) * 90;
        const glow = s.mapItems > 0;
        const tw = 0.5 + 0.5 * Math.sin(this.time * 4 + thr * 13);
        if (glow) p.circle(x, y, 18, { fill: 'rgba(120,180,255,0.35)', stroke: 'none' });
        p.ellipse(x, y, 13, 9, { fill: '#6b4a32', lw: 2 }, hash(Math.floor(thr * 31)) - 0.5);
        this.text('？', x, y + 1, 12, '#f8ecd4', 'center');
        const sx = x + 10;
        const sy = y - 8;
        this.ctx.globalAlpha = tw;
        p.line(sx - 4, sy, sx + 4, sy, { stroke: '#fff3b0', lw: 2, amp: 0.3 });
        p.line(sx, sy - 4, sx, sy + 4, { stroke: '#fff3b0', lw: 2, amp: 0.3 });
        this.ctx.globalAlpha = 1;
      }
    }

    // ボス
    const boss = s.phase === 'boss' || s.phase === 'bossIntro' || s.phase === 'side';
    if (boss && STRATA[s.stratum].boss) {
      // 負けたあとも、削った分のヒビは見えたまま（再挑戦で残りから始まる）
      const hp = s.bossTries > 0 && s.bossMax > 0 && s.bossHp > 0 ? s.bossHp / s.bossMax : 1;
      drawBoss(p, s.stratum, 199, L.heroY, { hp, hit: this.bossHitFx, t: this.time });
    }

    // ポチ（左側。右＝堀田さんの方を向く）
    if (s.pochiLv > 0) {
      c.save();
      c.translate(L.heroX - 58, L.heroY);
      c.scale(-1, 1);
      drawPochi(p, 0, 0, { t: this.time, digging: s.phase !== 'bossIntro', tier: pochiTier(s.pochiLv) });
      c.restore();
    }
    drawHorita(p, L.heroX, L.heroY, { tier: toolTier(s.toolLv), swing: this.swing, t: this.time, squash: this.squash });

    // 土ぼこり
    for (const q of this.particles) {
      c.globalAlpha = Math.min(1, q.life / q.max + 0.2);
      c.fillStyle = q.col;
      c.beginPath();
      c.arc(q.x, q.y, q.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    for (const q of this.popups) {
      c.globalAlpha = Math.min(1, (q.life / q.max) * 2);
      this.text(q.text, q.x, q.y, q.size, q.col, 'center', '#fffaf0');
    }
    c.globalAlpha = 1;

    // 光る何か（押すと中身が出る）
    if (s.shinyLife > 0) {
      const { x, y } = this.shinyPos;
      const blink = s.shinyLife < 2 ? (Math.sin(this.time * 20) > 0 ? 1 : 0.3) : 1;
      const pulse = 1 + 0.15 * Math.sin(this.time * 8);
      c.globalAlpha = blink;
      p.circle(x, y, 26 * pulse, { fill: 'rgba(255,236,150,0.45)', stroke: 'none' });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + this.time * 2;
        const r1 = i % 2 ? 14 : 20;
        p.line(x + Math.cos(a) * 8, y + Math.sin(a) * 8, x + Math.cos(a) * r1 * pulse, y + Math.sin(a) * r1 * pulse, { stroke: '#f2c94c', lw: 3, amp: 0.5 });
      }
      p.circle(x, y, 9, { fill: '#fff3b0', stroke: '#e8a93a', lw: 2 });
      this.text('！', x, y + 1, 13, '#b07a2a', 'center');
      c.globalAlpha = 1;
      this.btns.push({ x: x - 34, y: y - 34, w: 68, h: 68, fn: () => collectShiny(s) });
    }
    if (s.feverT > 0) {
      c.fillStyle = `rgba(255,170,80,${0.1 + 0.05 * Math.sin(this.time * 10)})`;
      c.fillRect(0, L.sceneY, W, L.sceneH);
    }

    if (this.heroSay) this.drawBubble(L.heroX - 70, L.heroY - 140, 200, this.heroSay.text, 14, L.heroX - 6, L.heroY - 84);
    c.restore();

    this.drawFloorUi();
    this.drawTalk();
    if (this.banner) this.drawBanner();
  }

  private drawDecor(kind: string, x: number, y: number, r: number) {
    const p = this.pen;
    if (r < 0.35) return;
    const v = (r - 0.35) / 0.65;
    switch (kind) {
      case 'garden':
        if (v < 0.4) p.ellipse(x, y, 7, 4.5, { fill: '#b9b3a6', lw: 1.8 });
        else if (v < 0.75) p.poly([x - 12, y - 4, x - 4, y + 2, x + 4, y - 3, x + 12, y + 4], { stroke: '#5c3b22', lw: 2 }, false);
        else p.poly([x - 8, y, x - 3, y - 4, x + 2, y, x + 7, y - 4], { stroke: '#e48aa0', lw: 3 }, false);
        break;
      case 'showa':
        if (v < 0.35) {
          p.circle(x, y, 6, { fill: '#e8c860', lw: 1.6 });
        } else if (v < 0.7) {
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

  /** 地面の下の帯（出土品カード、ボスのバー、横穴、ヒント） */
  private drawFloorUi() {
    const L = this.L;
    const s = this.s;
    const p = this.pen;
    const fy = L.heroY + 18;
    const fh = L.sceneB - fy - 6;

    if (s.phase === 'boss' && STRATA[s.stratum].boss) {
      const b = STRATA[s.stratum].boss!;
      const y = L.sceneB - 54;
      p.rect(12, y - 4, W - 24, 52, { fill: 'rgba(251,243,224,0.92)', lw: 2.2 }, 10);
      this.text(b.name, 24, y + 9, 15, INK);
      this.text(`のこり ${Math.ceil(s.bossTime)}秒`, W - 24, y + 9, 15, s.bossTime < 8 ? '#d9534a' : INK, 'right');
      const fr = Math.max(0, s.bossHp / s.bossMax);
      p.rect(24, y + 22, W - 48, 14, { fill: '#e6dccb', lw: 2 }, 6);
      if (fr > 0) p.rect(24, y + 22, (W - 48) * fr, 14, { fill: '#d9534a', lw: 2 }, 6);
      this.text(b.hpLabel, 30, y + 29, 10, '#fff');
      // 時間バー
      const tf = Math.max(0, s.bossTime / (BAL.boss.time + mods(s).bossTime));
      this.ctx.fillStyle = 'rgba(59,42,32,0.5)';
      this.ctx.fillRect(24, y + 40, (W - 48) * tf, 3);
    } else if (s.phase === 'side' && STRATA[s.stratum].boss) {
      const y = L.sceneB - 60;
      this.text(`横穴 ${smallMeters(s.side)}　（土代はかせげる）`, W / 2, y - 12, 13, '#fff8e8', 'center', 'rgba(40,24,14,0.6)');
      this.button(W / 2 - 110, y + 2, 220, 48, `${STRATA[s.stratum].boss!.name}に もう一回いどむ`, () => challenge(s), '#f08a6a', 15);
    } else if (!this.pressed) {
      const a = 0.6 + 0.4 * Math.sin(this.time * 5);
      this.ctx.globalAlpha = a;
      this.text('堀田さんは 勝手に掘ります', W / 2, L.heroY + 40, 15, '#fff8e8', 'center', 'rgba(40,24,14,0.7)');
      this.text('長押しで ふんばる（速く掘る）', W / 2, L.heroY + 66, 19, '#fff8e8', 'center', 'rgba(40,24,14,0.7)');
      this.ctx.globalAlpha = 1;
    }
    // いま効いている差し入れ（自分で選んだ作戦が見えるように）
    const gifts = GIFT_IDS.filter((id) => s.gifts[id]).map((id) => `${GIFT_INFO[id].name}${s.gifts[id]! > 1 ? '×' + s.gifts[id] : ''}`);
    if (gifts.length && s.phase === 'dig' && !this.card && s.feverT <= 0 && this.pressed) {
      this.text(`差し入れ：${gifts.join('・')}`, 14, L.sceneB - 14, 11, '#fff8e8', 'left', 'rgba(40,24,14,0.6)');
    }
    if (s.feverT > 0 && !this.card) {
      this.text(`おにぎりパワー ×${BAL.shiny.feverMult}　のこり${Math.ceil(s.feverT)}秒`, W / 2, L.sceneB - 16, 15, '#fff8e8', 'center', '#c0563a');
    }

    // 出土品カード
    if (this.card) {
      const { ev, life, max } = this.card;
      const t = max - life;
      const pop = Math.min(1, t * 6);
      const fade = Math.min(1, life * 3);
      const cw = W - 40;
      const ch = Math.min(96, Math.max(80, fh));
      const cy = Math.min(fy + 4, L.sceneB - ch - 6);
      const c = this.ctx;
      c.save();
      c.globalAlpha = fade;
      c.translate(W / 2, cy + ch / 2);
      c.scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
      c.translate(-W / 2, -(cy + ch / 2));
      const rc = RARITY_COLORS[ev.rarity];
      if (ev.rarity >= 2) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + this.time * 1.5;
          p.line(W / 2 + Math.cos(a) * 60, cy + ch / 2 + Math.sin(a) * 40, W / 2 + Math.cos(a) * 200, cy + ch / 2 + Math.sin(a) * 90, { stroke: rc, lw: 4 });
        }
      }
      p.rect(20, cy, cw, ch, { fill: '#fffaf0', lw: 3 }, 12);
      p.rect(20, cy, 12, ch, { fill: rc, lw: 3 }, 6);
      this.text(`出土！ ${RARITY_NAMES[ev.rarity]}`, 44, cy + 16, 12, rc);
      if (ev.first) this.text(STUDY.newFind, cw + 8, cy + 16, 12, '#d9534a', 'right');
      this.text(ev.name, 44, cy + 38, 20, INK);
      this.text('+' + yen(ev.value), cw + 8, cy + 38, 16, '#b07a2a', 'right');
      const lines = this.wrap(ev.note, 12, cw - 40);
      lines.slice(0, 2).forEach((ln, i) => this.text(ln, 44, cy + 60 + i * 16, 12, '#6a5444'));
      c.restore();
    }
  }

  private drawBubble(x: number, y: number, w: number, str: string, size: number, tx: number, ty: number) {
    const lines = this.wrap(str, size, w - 20);
    const h = lines.length * (size + 5) + 14;
    const p = this.pen;
    p.poly([tx - 8, y + h - 2, tx, ty, tx + 8, y + h - 2], { fill: '#fffaf0', lw: 2 });
    p.rect(x, y, w, h, { fill: '#fffaf0', lw: 2.2 }, 10);
    lines.forEach((ln, i) => this.text(ln, x + 10, y + 7 + (size + 5) * i + size / 2 + 2, size));
  }

  /** トシ子さん（または佐藤さん）の窓とふきだし */
  private drawTalk() {
    const L = this.L;
    const p = this.pen;
    const who = this.talk?.who ?? 'toshiko';
    const x = 10;
    const y = L.sceneY + 8;
    const w = 84;
    const h = 72;
    p.rect(x + 2, y + 3, w, h, { fill: 'rgba(59,42,32,0.25)', stroke: 'none' }, 8);
    const c = this.ctx;
    c.save();
    p.rect(x, y, w, h, { fill: who === 'sato' ? '#cfe8c0' : '#d7f1fb', lw: 2.5 }, 8);
    c.beginPath();
    c.rect(x + 2, y + 2, w - 4, h - 4);
    c.clip();
    if (who === 'sato') {
      for (let i = 0; i < 4; i++) p.circle(x + 10 + i * 22, y + 16, 14, { fill: '#8cc47a', stroke: 'none' });
      drawSato(p, x + w / 2, y + 50, { t: this.time, talking: !!this.talk && this.talk.shown < this.talk.text.length });
    } else {
      p.rect(x, y + h - 18, w, 18, { fill: C.wood, lw: 1.8 });
      drawToshiko(p, x + w / 2, y + 42, { t: this.time, talking: !!this.talk && this.talk.shown < this.talk.text.length });
    }
    c.restore();
    p.rect(x, y, w, h, { lw: 2.5 }, 8);
    this.text(who === 'sato' ? 'おとなり・佐藤さん' : '縁側・トシ子さん', x + 2, y + h + 10, 10, '#fff8e8', 'left', 'rgba(40,24,14,0.6)');

    if (this.talk) {
      const str = this.talk.text.slice(0, Math.floor(this.talk.shown));
      const bx = x + w + 12;
      const bw = W - bx - 10;
      const lines = this.wrap(this.talk.text, 15, bw - 20);
      const bh = lines.length * 20 + 14;
      p.poly([bx + 2, y + 18, bx - 10, y + 26, bx + 2, y + 32], { fill: '#fffaf0', lw: 2 });
      p.rect(bx, y + 4, bw, bh, { fill: '#fffaf0', lw: 2.2 }, 10);
      const shown = this.wrap(str, 15, bw - 20);
      shown.forEach((ln, i) => this.text(ln, bx + 10, y + 4 + 7 + 20 * i + 9, 15));
    }
  }

  private drawBanner() {
    const b = this.banner!;
    const L = this.L;
    const t = 2.1 - b.life;
    const k = Math.min(1, t * 5) * Math.min(1, b.life * 4);
    const y = L.sceneY + L.sceneH * 0.36;
    const c = this.ctx;
    c.save();
    c.globalAlpha = Math.min(1, k * 1.5);
    c.translate(W / 2, y);
    c.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k);
    c.rotate(-0.03);
    this.pen.rect(-W / 2 + 14, -34, W - 28, 68, { fill: b.col, lw: 3 }, 10);
    const size = Math.max(16, Math.min(24, ((W - 60) / Math.max(1, b.title.length)) * 1.6));
    this.text(b.title, 0, -8, size, '#fffaf0', 'center', INK);
    this.text(b.sub, 0, 20, 13, '#fffaf0', 'center', 'rgba(59,42,32,0.7)');
    c.restore();
  }

  // ---- 上の帯（町内ニュース、お金、深さ）
  private drawHud() {
    const c = this.ctx;
    const p = this.pen;
    const s = this.s;
    // ニュース
    c.fillStyle = '#3b2a20';
    c.fillRect(0, 0, W, 24);
    c.save();
    c.beginPath();
    c.rect(80, 0, 238, 24);
    c.clip();
    this.text(this.news.text, 80 + this.news.x, 12, 13, '#f8ecd4');
    c.restore();
    p.rect(4, 3, 72, 18, { fill: '#e8c860', stroke: 'none' }, 4);
    this.text('町内ニュース', 40, 12.5, 11, INK, 'center');
    // 音・メニュー
    this.text(this.sfx.muted ? '音 OFF' : '音 ON', 352, 12, 12, '#f8ecd4', 'center');
    this.btns.push({ x: 328, y: 0, w: 48, h: 30, fn: () => this.toggleMute() });
    this.text('≡', 382, 11, 18, '#f8ecd4', 'center');
    this.btns.push({ x: 376, y: 0, w: 30, h: 30, fn: () => (this.menu = true) });

    // お金と深さ
    this.text(yen(s.money), 14, 46, 28, INK);
    // 掘る速さ（強くなったのが数字でもわかるように）
    const boosting = this.pointerDown;
    this.text(`毎秒 ${smallMeters(digSpeed(s, boosting))} 掘ってる${boosting ? '！' : ''}`, 14, 70, 13, boosting ? '#c0563a' : '#7a4a2a');
    this.text(`+${yen(s.income)}/秒`, 14, 87, 11, '#8a6a4a');
    this.text('深さ', 230, 42, 12, '#8a6a4a', 'right');
    this.text(meters(s.depth), 376, 44, 24, INK, 'right');
    // 地層の進み（ゴール勾配：次の区切りまでを常に見せる）
    const st = BAL.strata[s.stratum];
    const name = STRATA[s.stratum].name;
    if (isFinite(st.bottom)) {
      const fr = (s.depth - st.top) / (st.bottom - st.top);
      const rest = st.bottom - s.depth;
      this.text(rest > 0 ? `${name}　あと${smallMeters(rest)}で 岩盤` : `${name}　岩盤！`, 376, 66, 12, '#6a5444', 'right');
      p.rect(150, 77, 226, 10, { fill: '#e6dccb', lw: 1.8 }, 5);
      if (fr > 0) p.rect(150, 77, 226 * fr, 10, { fill: STRATA[s.stratum].color, lw: 1.8 }, 5);
    } else {
      this.text(`${name}`, 376, 66, 12, '#6a5444', 'right');
    }
  }

  private toggleMute() {
    this.sfx.setMuted(!this.sfx.muted);
    savePref('muted', this.sfx.muted ? '1' : '0');
  }

  // ---- 下のパネル（強化）
  private drawPanel() {
    const L = this.L;
    const p = this.pen;
    const c = this.ctx;
    c.fillStyle = '#efe0c2';
    c.fillRect(0, L.panelY - 4, W, L.H - L.panelY + 4);
    p.line(0, L.panelY - 4, W, L.panelY - 4, { lw: 3 });
    this.drawStrip(8, L.panelY + 4, W - 16, L.stripH);
    const top = L.panelY + 4 + L.stripH + 6;
    const kinds: UpgradeKind[] = ['tool', 'pochi', 'sato'];
    kinds.forEach((k, i) => this.drawRow(k, 8, top + i * (L.rowH + 6), W - 16, L.rowH));
  }

  private drawRow(kind: UpgradeKind, x: number, y: number, w: number, h: number) {
    const s = this.s;
    const p = this.pen;
    const unlocked = isUnlocked(s, kind);
    const flash = this.rowFlash[kind] ?? 0;
    if (flash > 0) this.rowFlash[kind] = flash - 1 / 60;
    p.rect(x, y, w, h, { fill: unlocked ? (flash > 0 && Math.sin(this.time * 20) > 0 ? '#fff1c4' : '#fffaf0') : '#e2d6c0', lw: 2.2 }, 10);

    if (!unlocked) {
      this.text('？？？', x + 30, y + h / 2, 18, '#9a8a7a', 'center');
      const cond = kind === 'pochi' ? `深さ ${BAL.pochi.unlockDepth}m で 解放` : '昭和の層で 解放';
      this.text(cond, x + 62, y + h / 2, 14, '#8a7a6a');
      return;
    }
    const lv = levelOf(s, kind);
    // アイコン
    const ix = x + 30;
    const iy = y + h / 2;
    p.circle(ix, iy, 22, { fill: '#f3e6cc', lw: 2 });
    let title = '';
    let sub = '';
    if (kind === 'tool') {
      const t = toolTier(lv);
      drawTool(p, t, ix - 14, iy + 6, t >= 5 ? 0.45 : 0.6);
      title = `道具：${toolName(t)}`;
      sub = `1振りで ${smallMeters(metersPerSwing(s))}`;
      // ゴール勾配：次の道具が近いときは「あと何Lv」を見せる
      const rest = BAL.tool.tierEvery - (lv % BAL.tool.tierEvery);
      if (rest <= 3) sub = `あと${rest}Lvで ${toolName(t + 1)}（力×${fmtMult(BAL.tool.tierMult)}）`;
    } else if (kind === 'pochi') {
      const c = this.ctx;
      c.save();
      c.translate(ix + 4, iy + 12);
      c.scale(-0.9, 0.9);
      drawPochi(p, 0, 0, { t: this.time, digging: lv > 0, tier: pochiTier(lv) });
      c.restore();
      title = lv === 0 ? 'ポチ（見てるだけ）' : pochiName(pochiTier(lv));
      sub = lv === 0 ? 'いっしょに掘ってもらう' : `毎秒 ${smallMeters(metersPerSecPochi(s))}`;
      const rest = BAL.pochi.tierEvery - (lv % BAL.pochi.tierEvery);
      if (lv > 0 && rest <= 3) sub = `あと${rest}Lvで ${pochiName(pochiTier(lv) + 1)}`;
    } else {
      drawGift(p, ix, iy + 2);
      title = '佐藤さんに 手みやげ';
      sub = `売値 ×${satoMult(lv).toFixed(1)}　次は「${GIFTS[Math.min(lv, GIFTS.length - 1)]}」`;
    }
    this.text(title, x + 62, y + 20, 16, INK);
    if (lv > 0 || kind === 'tool') this.text(`Lv${lv}`, x + 62 + this.measure(title, 16) + 6, y + 21, 12, '#8a6a4a');
    this.text(sub, x + 62, y + 43, 12, '#6a5444');

    // 買うボタン
    const cost = costOf(s, kind);
    const can = canBuy(s, kind);
    const bw = 96;
    const bx = x + w - bw - 6;
    const bounce = can ? Math.abs(Math.sin(this.time * 6)) * 2 : 0;
    const by = y + 7 - bounce;
    const bh = h - 14;
    p.rect(bx + 2, y + 10, bw, bh, { fill: 'rgba(59,42,32,0.2)', stroke: 'none' }, 10);
    p.rect(bx, by, bw, bh, { fill: can ? AMBER : '#ece3d2', lw: 2.2 }, 10);
    if (!can) {
      const fr = Math.min(1, s.money / cost);
      if (fr > 0.02) p.rect(bx, by, bw * fr, bh, { fill: '#f7dca0', stroke: 'none' }, 10);
      p.rect(bx, by, bw, bh, { lw: 2.2 }, 10);
    }
    this.text(cost === 0 ? 'タダ' : yen(cost), bx + bw / 2, by + bh / 2 - (cost === 0 ? 0 : 6), cost === 0 ? 18 : 14, can ? INK : '#8a7a6a', 'center');
    if (cost > 0) this.text(can ? '強化する' : 'たりない', bx + bw / 2, by + bh / 2 + 11, 10, can ? '#6a4a2a' : '#a89a86', 'center');
    if (cost === 0 && Math.sin(this.time * 6) > 0) this.text('← おす', bx - 34, by + bh / 2, 14, '#d9534a', 'center');
    this.btns.push({ x, y, w, h, fn: () => buy(s, kind) });
  }

  private measure(str: string, size: number) {
    this.ctx.font = `600 ${size}px ${FONT}`;
    return this.ctx.measureText(str).width;
  }

  // ---- 3つ目の岩盤を越えたとき（自由研究を出すか、もっと掘るか）
  private drawEndCard() {
    const s = this.s;
    const p = this.pen;
    const c = this.ctx;
    c.fillStyle = 'rgba(40,24,14,0.55)';
    c.fillRect(0, 0, W, this.H);
    this.btns.push({ x: 0, y: 0, w: W, h: this.H, fn: () => {} });
    const y = this.H * 0.16;
    p.rect(24, y, W - 48, 400, { fill: PAPER, lw: 3 }, 16);
    this.text('3つ目の岩盤を 越えた！', W / 2, y + 40, 26, INK, 'center');
    this.text(`${s.meta.runs + 1}回目の夏休み`, W / 2, y + 72, 14, '#6a5444', 'center');
    const z = zukanCount(s.meta);
    const pts = studyPoints(s);
    const rows = [
      ['この夏の時間', clock(s.t)],
      ['深さ', meters(s.depth)],
      ['図鑑', `${z.found} / ${z.total} 種類`],
      ['いま出すと', `はなまる ${pts.total}`],
    ];
    rows.forEach(([k, v], i) => {
      this.text(k, 56, y + 108 + i * 30, 15, '#6a5444');
      this.text(v, W - 56, y + 108 + i * 30, 16, INK, 'right');
    });
    const lines = this.wrap('ここで自由研究を出してもいいし、縄文の層を もっと掘ってもいい（深いほど はなまるが増える）。', 13, W - 96);
    lines.forEach((ln, i) => this.text(ln, W / 2, y + 240 + i * 18, 13, '#6a5444', 'center'));
    this.button(W / 2 - 120, y + 284, 240, 46, '自由研究を出す', () => {
      this.endCard = false;
      this.modal = 'submit';
    }, AMBER, 17);
    this.button(W / 2 - 120, y + 340, 240, 40, 'まだ掘る', () => (this.endCard = false), '#e6dccb', 15);
  }

  // ---- パネルの上の帯：図鑑と自由研究（中くらいの目標と、長い目標をいつも見せる）
  private drawStrip(x: number, y: number, w: number, h: number) {
    const s = this.s;
    const p = this.pen;
    const z = zukanCount(s.meta);
    // 図鑑
    const zw = 128;
    p.rect(x, y, zw, h, { fill: '#fffaf0', lw: 2 }, 8);
    this.text('図鑑', x + 10, y + h / 2 + 1, 14, INK);
    this.text(`${z.found}/${z.total}`, x + zw - 10, y + h / 2 + 1, 14, '#4f86c6', 'right');
    this.btns.push({ x, y, w: zw, h, fn: () => (this.modal = 'zukan') });
    // 自由研究
    const sx = x + zw + 8;
    const sw = w - zw - 8;
    if (canSubmit(s)) {
      const pts = studyPoints(s);
      const rest = nextPointDepth(s.depth) - s.depth;
      p.rect(sx, y, sw, h, { fill: '#ffe7a8', lw: 2 }, 8);
      this.text('自由研究を出す', sx + 10, y + 11, 13, INK);
      this.text(`あと${smallMeters(rest)}で +1`, sx + 10, y + 25, 10, '#8a6a4a');
      this.text(`はなまる ${pts.total}`, sx + sw - 10, y + h / 2 + 1, 15, '#d9534a', 'right');
      this.btns.push({ x: sx, y, w: sw, h, fn: () => (this.modal = 'submit') });
    } else {
      p.rect(sx, y, sw, h, { fill: '#e2d6c0', lw: 2 }, 8);
      this.text('自由研究', sx + 10, y + h / 2 + 1, 13, '#8a7a6a');
      this.text(STUDY.locked, sx + sw - 10, y + h / 2 + 1, 11, '#8a7a6a', 'right');
    }
  }

  /** 画面を暗くして、どこを押しても下に通さない */
  private dim(close?: () => void) {
    const c = this.ctx;
    c.fillStyle = 'rgba(40,24,14,0.6)';
    c.fillRect(0, 0, W, this.H);
    this.btns.push({ x: 0, y: 0, w: W, h: this.H, fn: close ?? (() => {}) });
  }

  // ---- トシ子さんの差し入れ（3つから1つ）
  private drawGiftModal() {
    const s = this.s;
    if (!s.offer) {
      this.modal = null;
      return;
    }
    const p = this.pen;
    this.dim();
    const y0 = Math.max(110, this.H * 0.17);
    this.text('トシ子さんの差し入れ', W / 2, y0, 24, '#fffaf0', 'center', INK);
    this.text('どれか1つ（この夏休みのあいだ ずっと効く）', W / 2, y0 + 30, 13, '#fffaf0', 'center', 'rgba(40,24,14,0.8)');
    s.offer.forEach((id, i) => {
      const g = GIFT_INFO[id];
      const y = y0 + 54 + i * 116;
      const have = s.gifts[id] ?? 0;
      p.rect(22, y + 4, W - 44, 104, { fill: 'rgba(59,42,32,0.3)', stroke: 'none' }, 12);
      p.rect(20, y, W - 44, 104, { fill: '#fffaf0', lw: 3 }, 12);
      this.text(g.name, 36, y + 24, 20, INK);
      if (have > 0) this.text(`持ってる ×${have}（重ねがけ）`, W - 36, y + 24, 11, '#7a9a5a', 'right');
      this.text(g.effect(), 36, y + 52, 14, '#c0563a');
      this.wrap(g.flavor, 12, W - 80)
        .slice(0, 2)
        .forEach((ln, j) => this.text(ln, 36, y + 76 + j * 15, 12, '#6a5444'));
      this.btns.push({
        x: 20,
        y,
        w: W - 44,
        h: 104,
        fn: () => {
          pickGift(s, id);
          this.modal = null;
        },
      });
    });
  }

  // ---- 図鑑（ユウタの標本箱）
  private drawZukanModal() {
    const s = this.s;
    const p = this.pen;
    this.dim(() => (this.modal = null));
    const top = 34;
    const bottom = this.H - 20;
    p.rect(14, top, W - 28, bottom - top, { fill: PAPER, lw: 3 }, 14);
    const z = zukanCount(s.meta);
    this.text('ユウタの標本箱（図鑑）', W / 2, top + 26, 20, INK, 'center');
    this.text(`${z.found} / ${z.total} 種類　はじめて見つけると 自由研究 +1点`, W / 2, top + 50, 11, '#6a5444', 'center');
    let y = top + 72;
    STRATA.forEach((st, k) => {
      const done = isSetComplete(s.meta, k);
      const n = st.items.filter((it) => s.meta.zukan[it.id]).length;
      p.rect(26, y, W - 52, 20, { fill: st.color, lw: 1.8 }, 6);
      this.text(`${st.name}　${n}/${st.items.length}`, 34, y + 10, 13, '#fffaf0', 'left', 'rgba(40,24,14,0.6)');
      this.text(done ? `そろった！ 土代×${BAL.zukan.setBonus}` : `そろうと 土代×${BAL.zukan.setBonus}（ずっと）`, W - 34, y + 10, 11, '#fffaf0', 'right', 'rgba(40,24,14,0.6)');
      y += 28;
      st.items.forEach((it, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const tx = 34 + col * ((W - 68) / 2);
        const ty = y + row * 17;
        const got = s.meta.zukan[it.id];
        this.text(got ? it.name : '？？？', tx, ty, 12, got ? (it.rarity === 0 ? INK : RARITY_COLORS[it.rarity]) : '#b0a290');
        if (got && got > 1) this.text(`×${got}`, tx + (W - 68) / 2 - 10, ty, 10, '#a89a86', 'right');
      });
      y += Math.ceil(st.items.length / 2) * 17 + 8;
    });
    this.button(W / 2 - 70, bottom - 54, 140, 40, 'とじる', () => (this.modal = null), AMBER, 15);
  }

  // ---- 自由研究を出す？
  private drawSubmitModal() {
    const s = this.s;
    const p = this.pen;
    this.dim(() => (this.modal = null));
    const y = this.H * 0.14;
    p.rect(22, y, W - 44, 430, { fill: PAPER, lw: 3 }, 16);
    this.text(STUDY.title, W / 2, y + 34, 18, INK, 'center');
    const pts = studyPoints(s);
    const rows: [string, string][] = [
      [`深さ ${meters(s.depth)}`, `${pts.depth}`],
      [`新発見 ${s.runNew}種類`, `${pts.fresh}`],
    ];
    rows.forEach(([k, v], i) => {
      this.text(k, 50, y + 76 + i * 30, 15, '#6a5444');
      this.text(`はなまる ${v}`, W - 50, y + 76 + i * 30, 15, INK, 'right');
    });
    p.line(50, y + 128, W - 50, y + 128, { lw: 1.5 });
    this.text('もらえる はなまる', 50, y + 150, 16, INK);
    this.text(`${pts.total}`, W - 50, y + 150, 26, '#d9534a', 'right');
    const rest = nextPointDepth(s.depth) - s.depth;
    this.text(`あと ${smallMeters(rest)} 掘ると、はなまる +1`, W / 2, y + 184, 13, '#8a6a4a', 'center');
    this.wrap(STUDY.confirm, 12, W - 90).forEach((ln, i) => this.text(ln, W / 2, y + 214 + i * 17, 12, '#6a5444', 'center'));
    this.button(W / 2 - 110, y + 300, 220, 50, '出す', () => {
      this.modal = null;
      this.release();
      submit(s);
    }, AMBER, 19);
    this.button(W / 2 - 110, y + 364, 220, 42, 'まだ掘る', () => (this.modal = null), '#e6dccb', 15);
  }

  // ---- 夏休みの計画ノート（はなまるの使い道。ここで頭を使う）
  private drawNoteModal() {
    const s = this.s;
    const p = this.pen;
    this.dim();
    const top = 30;
    const bottom = this.H - 16;
    p.rect(12, top, W - 24, bottom - top, { fill: PAPER, lw: 3 }, 14);
    let y = top + 28;
    const ls = this.lastSubmit;
    if (ls) {
      this.text(`${ls.runs}回目の夏休み、おしまい`, W / 2, y, 20, INK, 'center');
      this.text(`はなまる +${ls.points.total}（深さ ${ls.points.depth} ＋ 新発見 ${ls.points.fresh}）`, W / 2, y + 26, 13, '#d9534a', 'center');
      this.wrap(`先生より：「${ls.comment}」`, 12, W - 70).slice(0, 2).forEach((ln, i) => this.text(ln, W / 2, y + 48 + i * 16, 12, '#6a5444', 'center'));
      y += 84;
    }
    p.line(28, y, W - 28, y, { lw: 1.5 });
    this.text('夏休みの計画ノート', 30, y + 22, 18, INK);
    this.text(`はなまる ${s.meta.hanamaru}`, W - 30, y + 22, 18, '#d9534a', 'right');
    this.text('どれを伸ばすかは 自由。ずっと残ります', 30, y + 44, 11, '#8a6a4a');
    y += 58;
    const rowH = Math.min(78, (bottom - 70 - y) / NOTE_IDS.length - 6);
    NOTE_IDS.forEach((id, i) => {
      const info = NOTE_INFO[id];
      const lv = s.meta.note[id];
      const cost = noteCost(lv);
      const can = s.meta.hanamaru >= cost;
      const ry = y + i * (rowH + 6);
      p.rect(24, ry, W - 48, rowH, { fill: '#fffaf0', lw: 2 }, 10);
      this.text(`${info.name}`, 36, ry + 16, 16, INK);
      this.text(`${lv}段`, 36 + this.measure(info.name, 16) + 8, ry + 17, 12, '#8a6a4a');
      this.text(info.who, 36, ry + 35, 10, '#8a6a4a');
      this.text(`いま：${lv > 0 ? info.effect(lv) : 'なし'}`, 36, ry + 51, 10.5, '#8a7a6a');
      this.text(`次　：${info.effect(lv + 1)}`, 36, ry + 65, 10.5, '#c0563a');
      const bw = 92;
      const bx = W - 30 - bw;
      p.rect(bx, ry + 10, bw, rowH - 20, { fill: can ? AMBER : '#ece3d2', lw: 2 }, 10);
      this.text(`はなまる ${cost}`, bx + bw / 2, ry + rowH / 2 - 6, 13, can ? INK : '#a89a86', 'center');
      this.text(can ? '書きこむ' : 'たりない', bx + bw / 2, ry + rowH / 2 + 11, 10, can ? '#6a4a2a' : '#a89a86', 'center');
      this.btns.push({
        x: bx,
        y: ry,
        w: bw,
        h: rowH,
        fn: () => {
          if (buyNote(s, id)) this.sfx.buy();
        },
      });
    });
    this.button(W / 2 - 130, bottom - 60, 260, 46, `${s.meta.runs + 1}回目の夏休みを はじめる`, () => this.startSummer(), AMBER, 16);
  }

  private startSummer() {
    this.modal = null;
    this.lastSubmit = null;
    this.say('toshiko', pick(STUDY.newSummer), true);
    this.heroSay = { text: STUDY.heroNewSummer, life: 4 };
    this.saveNow();
  }

  /** 留守のあいだに進んだ分（戻ってきたくなる理由） */
  private drawAwayCard() {
    const a = this.away!;
    const p = this.pen;
    const c = this.ctx;
    c.fillStyle = 'rgba(40,24,14,0.55)';
    c.fillRect(0, 0, W, this.H);
    this.btns.push({ x: 0, y: 0, w: W, h: this.H, fn: () => {} });
    const y = this.H * 0.2;
    p.rect(24, y, W - 48, 300, { fill: PAPER, lw: 3 }, 16);
    const h = Math.floor(a.secs / 3600);
    const m = Math.floor((a.secs % 3600) / 60);
    this.text('留守のあいだに', W / 2, y + 36, 24, INK, 'center');
    this.text(`${h > 0 ? h + '時間' : ''}${m}分、堀田さんは 掘り続けていた`, W / 2, y + 66, 13, '#6a5444', 'center');
    const rows = [
      ['掘った深さ', '+' + smallMeters(a.meters)],
      ['かせいだお金', '+' + yen(a.money)],
      ['出土品', `${a.items} 個${a.rare ? `（レア以上 ${a.rare}）` : ''}`],
    ];
    rows.forEach(([k, v], i) => {
      this.text(k, 56, y + 108 + i * 34, 15, '#6a5444');
      this.text(v, W - 56, y + 108 + i * 34, 17, INK, 'right');
    });
    if (this.s.phase === 'side') this.text('岩盤の前で、横に掘って待ってる', W / 2, y + 206, 13, '#a05a3a', 'center');
    this.button(W / 2 - 90, y + 226, 180, 52, 'よしよし', () => (this.away = null), AMBER, 18);
  }

  private drawMenu() {
    const p = this.pen;
    const c = this.ctx;
    c.fillStyle = 'rgba(40,24,14,0.55)';
    c.fillRect(0, 0, W, this.H);
    this.btns.push({ x: 0, y: 0, w: W, h: this.H, fn: () => (this.menu = false) });
    const y = this.H * 0.25;
    p.rect(40, y, W - 80, 250, { fill: PAPER, lw: 3 }, 16);
    this.text('メニュー', W / 2, y + 32, 20, INK, 'center');
    this.button(70, y + 58, W - 140, 46, this.sfx.muted ? '音を出す' : '音を消す', () => this.toggleMute(), '#e6dccb', 16);
    const confirming = this.time < this.confirmReset;
    this.button(70, y + 116, W - 140, 46, confirming ? 'もう一回押すと 消えます' : 'はじめから', () => this.reset(), confirming ? '#f08a6a' : '#e6dccb', 16);
    this.button(70, y + 180, W - 140, 46, 'とじる', () => (this.menu = false), AMBER, 16);
  }
}

function fmtMult(m: number): string {
  return Number.isInteger(m) ? String(m) : m.toFixed(1);
}

function toolName(tier: number): string {
  return tier < TOOL_NAMES.length ? TOOL_NAMES[tier] : `${TOOL_NAMES[TOOL_NAMES.length - 1]} 改${tier - TOOL_NAMES.length + 2}`;
}

function pochiName(tier: number): string {
  return tier < POCHI_NAMES.length ? POCHI_NAMES[tier] : `${POCHI_NAMES[POCHI_NAMES.length - 1]}+${tier - POCHI_NAMES.length + 1}`;
}
