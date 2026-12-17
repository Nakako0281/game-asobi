// 画面・入力・演出。ルールは logic.ts、数値は balance.ts にある
// M3：1日 = 1回の挑戦。掘る（体力が尽きるまで）→ 引き上げられる → 縁側で強化 → 次の日
// M4：地層を7つに。画面は地層ごとの縮尺で描く（vDepth）。ポチは強いほど速く動く。回覧板は日付と進み具合で選ぶ。
//     縁側の札は「あした 約○m」。庭の稼ぎは夜に設備から飛んでくる。光る何かは地面に埋まっている
import { BAL, CHAPTER_BOSSES, LAST_BOSS, FACILITY_IDS, type FacilityId, type UpgradeKind, UPGRADE_KINDS, bottleSecs, bottleTier, facilityDepth, stratumAt, facilityIncome, facilityTier, kakeraDepth, namedTier, pochiDps, pochiTier, stratumSpan, toolPower, toolTier, MOON_IDS, type MoonId, moonIncome } from './balance';
import { Sfx } from './audio';
import { POCHI_NAMES, RARITY_COLORS, RARITY_NAMES, STRATA, TOOL_NAMES } from './data/strata';
import { POCHI_TIER_LINES, SATO, TIER_LINES, TOSHIKO, evoLine, evoName, kakeraName } from './data/lines';
import { BOTTLE_NAMES, DAY, ENDING, SUMMER_LAST_DAY, UPGRADE_LABEL, dateOf } from './data/day';
import { NEWS, newsCtx } from './data/news';
import { FACILITY_INFO, HOUSE_LINES } from './data/garden';
import { MOON_INFO, MOON_TOWN } from './data/moon';
import { SIGNS, SIGN_AT } from './data/signs';
import { clock, meters, num, smallMeters, yen } from './format';
import {
  type DayResult,
  type Forecast,
  type GameEvent,
  type State,
  build,
  buy,
  canBuild,
  canBuy,
  facilityCostOf,
  houseStage,
  collectShiny,
  costOf,
  digSpeed,
  isSetComplete,
  isUnlocked,
  levelOf,
  metersPerSecPochi,
  metersPerSwing,
  newState,
  predictDay,
  press,
  startDay,
  step,
  zukanCount,
  gardenIncome,
  canEvolve,
  evoCostOf,
  evolve,
  isDone,
  isResting,
  keepGoing,
  newRound,
  buildMoon,
  canBuildMoon,
  isMoonTown,
  moonCostOf,
  moonIncomeOf,
} from './logic';
import { C, drawBoss, drawBottle, drawHorita, drawMoonDog, drawPochi, drawSato, drawTool, drawToshiko, drawUsagi } from './render/chars';
import { DEEP_SHORT, FACILITY_X, drawDeepFacility, drawGarden } from './render/garden';
import { drawMoonTown } from './render/moon';
import { INK, Pen, paperPattern } from './render/pen';
import { clearSave, load, loadPref, save, savePref } from './save';

const W = 390;
const FONT = '"Klee One", "Hiragino Maru Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
const PAPER = '#fbf3e0';
const AMBER = '#f2b544';
const PPM = 30; // 1m を何px で描くか
/** 力つきてから縁側が出るまで（引き上げの演出） */
const ROPE_TIME = 2.6;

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

// ---- 画面の縮尺（M4）
// 長い地層（恐竜 600m、地底湖 2000m …）を 1m = 30px で描くと、掘る速さ（m/秒）が地層の長さに比例して大きくなり、画面が流れすぎる。
// そこで地層ごとに「画面の1m が実際の何m か」を決める（最初の4つは 1：M3 と同じ見た目）。数字（深さの表示）は本当の m のまま
/** 地層 k の、画面の1m が実際の何m か */
function unitOf(k: number): number {
  return Math.max(1, stratumSpan(k) / 150);
}
/** 実際の深さ d → 画面の深さ（地層ごとの縮尺をつないだもの） */
function vDepth(d: number): number {
  let v = 0;
  for (let k = 0; k < BAL.strata.length; k++) {
    const st = BAL.strata[k];
    if (d < st.bottom || !isFinite(st.bottom)) return v + (d - st.top) / unitOf(k);
    v += (st.bottom - st.top) / unitOf(k);
  }
  return v;
}
/** 実際の深さ d が入っている地層 */
function stratumOf(d: number): number {
  const k = BAL.strata.findIndex((st) => d < st.bottom);
  return k < 0 ? BAL.strata.length - 1 : k;
}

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
  private itemSfxT = 0;
  private news = { text: '', x: 0, w: 0 };
  private recentNews: string[] = [];
  private recentChat: string[] = [];
  /** 一度でも流れた回覧板の記事（M5.1：まだ流れていない記事を先に出す。この端末に残す） */
  private seenNews = new Set<string>(JSON.parse(loadPref('seenNews') ?? '[]') as string[]);
  private chatterT = 30;
  private pressed = false; // 一度でも長押ししたか
  /** はやおくり中（M5.1）：その日の残りを速回しする。始めたときの深さ・出土品・時刻 */
  private ff: { depth0: number; items0: number; money0: number } | null = null;
  private pointerDown = false;
  /** 光る何かの位置：x は画面、v は画面の深さ（地面に埋まっている） */
  private shinyPos = { x: 0, v: 0 };
  private shinyAt = { x: 0, y: 0 };
  private menu = false;
  private confirmReset = 0;
  private saveT = 0;
  private cardFlash: Partial<Record<UpgradeKind | FacilityId | MoonId | 'evo', number>> = {};
  // 縁側の演出
  private shopPops: Popup[] = [];
  private uiParticles: Particle[] = [];
  private shopParticles: Particle[] = [];
  private gardenShake = 0;
  private buildBump: Partial<Record<FacilityId, number>> = {};
  /** M6.1：建てた直後に はねる 月の設備 */
  private moonBump: Partial<Record<MoonId, number>> = {};
  private lastRareCard = -99;
  private buyStreak = 0;
  private lastBuyT = -9;
  private lastHouse = -1;
  // 掘るときの手応え
  private kick = 0; // 1振りごとに画面が少し沈む
  private depthPulse = 0; // 1mごとに深さの数字が跳ねる
  private lastMeter = 0;
  private flash = 0; // 道具が変わった瞬間の白い光
  private powerYesterday = 0;
  private modal: null | 'zukan' | 'clear' | 'ending' | 'moontown' = null;
  /** M6：エンディングの場面（ENDING.scenes の番号）と、その場面が始まってからの時間 */
  private endScene = 0;
  private endT = 0;
  /** 月に着いた：縁側に戻ったら（引き上げのかわりに）エンディング */
  private endingPending = false;
  /** エンディングのあとの縁側で、トシ子さんが言うこと */
  private afterLine = '';
  private zukanPage = 0;
  /** 力つきてから縁側が出るまでの残り時間（引き上げの演出） */
  private rope = 0;
  /** 縁側でトシ子さんが言うこと（その日の事実だけ） */
  private shopLine = '';
  /** 区切りの岩盤（CHAPTER_BOSSES）を割った：縁側に戻ったら、ひと区切りの画面を出す */
  private clearPending: number | null = null;
  private clearK = 2;
  /** 縁側の札の「あした 約○m」（買うたびに計算しなおす） */
  private fcKey = '';
  private fc: Record<'now' | UpgradeKind | 'evo', Forecast> | null = null;
  /** 夜、庭の設備からお金が入る演出（縁側が出てからの時間） */
  private night: { t: number; total: number; per: { id: FacilityId; v: number; done: boolean }[] } | null = null;
  /** ポチの土ぼこりのタイマー */
  private pochiDustT = 0;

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
      // 別のアプリに切り替えたら止まる（留守のあいだは進まない。1日は遊んでいる間だけ）
      if (this.screen === 'play' && document.hidden) {
        this.release();
        this.saveNow();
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
    const panelH = 104;
    const sceneY = 98;
    const panelY = H - panelH;
    const sceneH = panelY - 6 - sceneY;
    const heroY = sceneY + Math.round(sceneH * 0.6);
    return { H, panelY, sceneY, sceneH, sceneB: sceneY + sceneH, heroX: 188, heroY };
  }

  /** 縁側（強化の画面）を出しているか */
  private get inShop() {
    return this.screen === 'play' && this.s.phase === 'rest' && this.rope <= 0;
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
    if (this.screen !== 'play' || this.menu || this.modal || this.s.phase === 'rest') return;
    const L = this.L;
    // はやおくり中に穴を押したら、止める（自分で掘りたくなった）
    if (this.ff && y >= L.sceneY && y <= L.sceneB) {
      this.stopFF();
      return;
    }
    if (y >= L.sceneY && y <= L.sceneB) {
      // 押している間は「ふんばり」（速く掘る）
      this.pointerDown = true;
      this.pressed = true;
      press(this.s, true);
      for (let i = 0; i < 3; i++) this.particles.push({ x, y, vx: rnd(-40, 40), vy: rnd(-60, -10), life: 0.4, max: 0.4, col: 'rgba(255,255,255,0.7)', r: rnd(1.5, 3) });
    }
  }

  private release() {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    press(this.s, false);
  }

  /** セーブを消した・入れかえたあと、読みなおすまで（読みなおす途中で 前の状態を セーブしなおさないように） */
  private leaving = false;

  private saveNow() {
    if (this.leaving) return;
    this.s.savedAt = Date.now();
    save(this.s);
  }

  private startPlay() {
    this.screen = 'play';
    this.sfx.unlock();
    const s = this.s;
    // 新しくはじめた（または M2 までのセーブから移ってきた）とき
    if (!this.hasSave || (s.day === 1 && s.t === 0)) {
      this.say('toshiko', DAY.morningFirst);
      this.heroSay = { text: DAY.heroFirst, life: 5 };
      this.banners.push({ title: `${dateOf(s.day)}`, sub: '体力が つきるまで 掘る', col: '#e8a93a' });
    } else if (isResting(s)) {
      this.afterLine = pick(ENDING.after);
    } else if (s.phase === 'rest') {
      this.shopLine = this.lineFor(s.last);
    } else this.say('toshiko', TOSHIKO.welcomeBack);
  }

  /** はやおくりできるか（M5.1）：第1章のあと、まだ割っていない いちばん下の地層で（掘るのが遅くて、何も起きにくいところ） */
  private canFF(): boolean {
    const s = this.s;
    return s.cleared && (s.phase === 'dig' || s.phase === 'boss') && s.stratum >= s.broken && s.stamina > 3;
  }

  private startFF() {
    if (this.ff || !this.canFF()) return;
    this.release();
    this.ff = { depth0: this.s.depth, items0: this.s.todayItems, money0: this.s.todayEarned };
    this.sfx.tier();
    this.cards = [];
    this.card = null;
  }

  /** はやおくりを止めて、そのあいだに進んだぶんを見せる */
  private stopFF() {
    const f = this.ff;
    if (!f) return;
    this.ff = null;
    const s = this.s;
    const dd = s.depth - f.depth0;
    const items = s.todayItems - f.items0;
    if (dd > 0 || items > 0) this.banners.push({ title: 'はやおくり', sub: `+${smallMeters(Math.max(0, dd))}　出土品 ${items}個　+${yen(s.todayEarned - f.money0)}`, col: '#8a6a4a' });
  }

  /** 次の日へ（縁側 → 穴） */
  private nextDay() {
    const s = this.s;
    if (!startDay(s)) return;
    this.night = null;
    this.release();
    this.particles = [];
    this.popups = [];
    this.cards = [];
    this.card = null;
    this.talkQueue = [];
    this.talk = null;
    this.say('toshiko', pick(DAY.morning), true);
    this.saveNow();
  }

  // ---------------------------------------------------------------- 更新

  private update(dt: number) {
    this.time += dt;
    this.pen.begin(Math.floor(this.time * 4));
    this.swing = Math.max(0, this.swing - dt * 7);
    this.squash = Math.max(0, this.squash - dt * 9);
    this.shake = Math.max(0, this.shake - dt * 3);
    this.bossHitFx = Math.max(0, this.bossHitFx - dt * 6);
    this.itemSfxT -= dt;
    this.updateFx(dt);
    this.news.x -= dt * 48;
    if (this.news.x < -this.news.w - 20) this.nextNews();
    if (this.screen !== 'play') return;
    if (this.rope > 0) {
      this.rope -= dt;
      if (this.rope <= 0 && this.endingPending) {
        this.endingPending = false;
        this.openEnding();
      } else if (this.rope <= 0 && this.clearPending != null) {
        this.clearK = this.clearPending;
        this.clearPending = null;
        this.modal = 'clear';
      }
    }
    if (this.modal === 'ending') {
      // 場面は 6秒で 次へ（押すと すぐ次へ）。さいごの場面（記念写真）は止まる
      this.endT += dt;
      if (this.endT > 6 && this.endScene < ENDING.scenes.length - 1) this.nextScene();
    }
    if (this.night && this.inShop && !this.modal) this.night.t += dt;
    // メニューや図鑑を開いているあいだは止める
    if (this.menu || this.modal) return;

    // ルールを進める（細かく刻む）。はやおくり中は、残りの体力が約2.5秒で尽きる速さ（大事な出来事が起きたら、その刻みで止まる）
    let left = this.ff ? dt * Math.max(8, this.s.stamina / 2.5) : dt;
    while (left > 1e-6) {
      const h = Math.min(0.05, left);
      step(this.s, h);
      left -= h;
      if (this.ff) {
        const ev = this.s.events;
        this.s.events = [];
        for (const e of ev) this.onEvent(e);
        if (!this.ff) break;
      }
    }
    for (const e of this.s.events) this.onEvent(e);
    this.s.events = [];
    this.sfx.setDepth(this.s.depth);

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
    if (this.popups.length > 24) this.popups.splice(0, this.popups.length - 24);

    if (this.card) {
      this.card.life -= dt;
      if (this.card.life <= 0) this.card = null;
    }
    if (!this.card && this.cards.length) {
      const ev = this.cards.shift()!;
      const max = [1.6, 2, 2.6, 3.6][ev.rarity];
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
    for (const k of Object.keys(this.cardFlash) as (UpgradeKind | FacilityId | MoonId | 'evo')[]) this.cardFlash[k] = Math.max(0, this.cardFlash[k]! - dt);
    for (const k of Object.keys(this.moonBump) as MoonId[]) this.moonBump[k] = Math.max(0, this.moonBump[k]! - dt * 1.5);
    for (const k of Object.keys(this.buildBump) as FacilityId[]) this.buildBump[k] = Math.max(0, this.buildBump[k]! - dt * 1.5);
    for (const list of [this.uiParticles, this.shopParticles])
      for (const q of list) {
        q.life -= dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.vy += 500 * dt;
      }
    this.uiParticles = this.uiParticles.filter((q) => q.life > 0);
    this.shopParticles = this.shopParticles.filter((q) => q.life > 0);
    for (const q of this.shopPops) {
      q.life -= dt;
      q.y -= dt * 40;
    }
    this.shopPops = this.shopPops.filter((q) => q.life > 0);
    this.gardenShake = Math.max(0, this.gardenShake - dt * 2.5);
    this.kick = Math.max(0, this.kick - dt * 30);
    this.depthPulse = Math.max(0, this.depthPulse - dt * 4);
    this.flash = Math.max(0, this.flash - dt * 2);
    // 1mごとに「コッ」と深さの数字が跳ねる（速いときは10mごと）
    const s = this.s;
    if (this.screen === 'play' && s.phase !== 'rest') {
      const fast = digSpeed(s, false) / unitOf(stratumOf(s.depth)) > 3;
      const unit = fast ? 10 : 1;
      const m = Math.floor(vDepth(s.depth) / unit);
      if (m > this.lastMeter) {
        this.depthPulse = 1;
        this.sfx.tick();
      }
      this.lastMeter = m;
    } else this.lastMeter = 0;
  }

  /** 時間で起きるひとこと（ヒント・雑談）とお金の数字 */
  private director(dt: number) {
    const s = this.s;
    if (s.phase === 'rest') return;
    // 雑談
    this.chatterT -= dt;
    if (this.chatterT <= 0) {
      // M5.1：いま掘っている地層の話を多めに。建てた設備の その後も まぜる。言ったばかりの言葉は くり返さない（慣れ）
      this.chatterT = rnd(25, 45);
      if (!this.talk && s.phase === 'dig') {
        const here = TOSHIKO.chatterBy[Math.min(s.stratum, STRATA.length - 1)] ?? [];
        const yard = FACILITY_IDS.filter((id) => s.garden[id] > 0).map((id) => TOSHIKO.chatterGarden[id]);
        const pool = [...here, ...here, ...TOSHIKO.chatter, ...yard].filter((x) => !this.recentChat.includes(x));
        const line = pick(pool.length ? pool : TOSHIKO.chatter);
        this.recentChat.push(line);
        if (this.recentChat.length > 6) this.recentChat.shift();
        this.say('toshiko', this.fill(line));
      }
    }
    // タップの稼ぎは少しまとめて出す（数字が重ならないように）
    this.tapPopT -= dt;
    if (this.tapPopT <= 0 && this.tapMoney >= 1) {
      this.tapPopT = 0.2;
      const L = this.L;
      this.popups.push({ x: L.heroX + rnd(-10, 70), y: L.heroY - 72 + rnd(-10, 10), text: '+' + yen(this.tapMoney), life: 0.8, max: 0.8, col: '#b07a2a', size: 15 });
      this.tapMoney = 0;
    }
    // ポチの土ぼこり：強いほど たくさん（目で追える速さを越えた先も、強くなったのが見えるように）
    if (s.pochiLv > 0 && (s.phase === 'dig' || s.phase === 'boss')) {
      this.pochiDustT -= dt;
      const rate = 3 + pochiOver(s.pochiLv) * 6 + Math.log2(1 + s.pochiLv) * 1.5;
      while (this.pochiDustT <= 0) {
        this.pochiDustT += 1 / rate;
        const L = this.L;
        const col = pick([STRATA[Math.min(s.stratum, STRATA.length - 1)].color, STRATA[Math.min(s.stratum, STRATA.length - 1)].dark, '#c9a27a']);
        this.particles.push({ x: L.heroX - 46 + rnd(-4, 4), y: L.heroY - 4, vx: rnd(-120, -30), vy: rnd(-200, -60), life: rnd(0.3, 0.55), max: 0.55, col, r: rnd(1.5, 3.2) });
      }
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
      .replace('{best}', meters(s.best))
      .replace('{stratum}', STRATA[Math.min(s.stratum, STRATA.length - 1)].name)
      .replace('{pochi}', smallMeters(metersPerSecPochi(s)))
      .replace('{left}', String(SUMMER_LAST_DAY - s.day))
      .replace('{n}', String(s.day - SUMMER_LAST_DAY))
      .replace('{day}', String(s.day))
      .replace('{zukan}', String(zukanCount(s.zukan).found));
  }

  private say(who: 'toshiko' | 'sato', text: string, urgent = false) {
    if (!text) return;
    if (urgent || !this.talk) {
      this.talk = { who, text, shown: 0, life: 3 };
      if (urgent) this.talkQueue = [];
    } else if (this.talkQueue.length < 2) this.talkQueue.push({ who, text });
  }

  /** 縁側でトシ子さんが言うこと。事実だけ（どれを買うかはプレイヤーが決める） */
  private lineFor(r: DayResult | null): string {
    if (!r) return '';
    if (r.broke.includes(LAST_BOSS)) return pick(isMoonTown(this.s) ? [...ENDING.again, ...MOON_TOWN.after] : ENDING.again);
    if (r.bossK != null) {
      const b = STRATA[r.bossK].boss!;
      return DAY.bossFail.replace('{boss}', b.name).replace('{rest}', `${Math.max(1, Math.ceil((1 - r.bossFrac) * 100))}%`);
    }
    return r.newBest ? pick(DAY.newBest) : pick(DAY.noBest);
  }

  private onEvent(e: GameEvent) {
    const L = this.L;
    const s = this.s;
    if (this.ff) {
      // はやおくり中：ひと振りごとの土ぼこり・出土品のカードは出さない（数だけ数えて、止まったときにまとめる）。音は間引いて鳴らす
      if (e.t === 'swing' || e.t === 'bossHit' || e.t === 'shiny' || e.t === 'shinyGone' || e.t === 'tired') return;
      if (e.t === 'item') {
        if (this.itemSfxT <= 0) {
          this.sfx.item(e.rarity, 0.4);
          this.itemSfxT = 0.12;
        }
        return;
      }
      // 岩盤が出た・割った、かけら・大物・区切り・その日のおしまい：止めて、ふつうに見せる
      if (e.t === 'bossIntro' || e.t === 'bossWin' || e.t === 'kakera' || e.t === 'discover' || e.t === 'clear' || e.t === 'dayEnd') this.stopFF();
    }
    switch (e.t) {
      case 'swing': {
        this.swing = 1;
        this.squash = 1;
        this.kick = e.boost ? 3 : 2;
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
        break;
      case 'item': {
        // はじめて見る物と伝説はかならずカードで。レアは8秒に1回まで（速く掘れると数秒ごとに出て、カードが出しっぱなしになるため）
        // ふつうの物は小さく出してテンポよく（ザクザク感）
        const big = e.first || e.rarity >= 3 || (e.rarity === 2 && this.time - this.lastRareCard > 8);
        if (big && this.cards.length < 3) {
          if (!e.first) this.lastRareCard = this.time;
          this.cards.push(e);
          // M5.1：はじめて見る物には「はじめて」の声。ふつう・めずらしいには、その地層の佐藤さんも まざる
          const here = SATO.by[Math.min(s.stratum, STRATA.length - 1)] ?? [];
          const lines = e.rarity === 3 ? SATO.legend : e.rarity === 2 ? [...SATO.rare, ...here] : e.first ? SATO.first : [...SATO.normal, ...here];
          this.say('sato', pick(lines).replace('{item}', e.name), e.rarity >= 2);
        } else if (this.popups.length < 18) {
          this.popups.push({ x: L.heroX + rnd(-40, 60), y: L.heroY - 96 + rnd(-14, 14), text: `${e.name} +${yen(e.value)}`, life: 1.2, max: 1.2, col: RARITY_COLORS[e.rarity] === '#a89a86' ? '#7a5a3a' : RARITY_COLORS[e.rarity], size: 14 });
        }
        // 速く掘れるようになると一度にたくさん出るので、音は間引く
        if (big || this.itemSfxT <= 0) {
          this.sfx.item(e.rarity, big ? 1 : 0.5);
          this.itemSfxT = 0.07;
        }
        for (let i = 0; i < 4 + e.rarity * 6; i++)
          this.particles.push({ x: L.heroX + 30, y: L.heroY, vx: rnd(-160, 160), vy: rnd(-300, -120), life: 0.7, max: 0.7, col: pick([AMBER, '#fff3b0', RARITY_COLORS[e.rarity]]), r: rnd(1.5, 3) });
        if (e.rarity >= 2) this.shake = 0.5;
        break;
      }
      case 'shiny': {
        // 壁のどこかが光る（左右の壁の、少し下。掘り進むと近づいてきて、通りすぎる）
        // M3 のプレイテスト⑤「掘っても位置が変わらない。地上では空に出る」→ 地面の中に置く
        const left = Math.random() < 0.5;
        const vs = digSpeed(s, this.pointerDown) / unitOf(stratumOf(s.depth));
        const ahead = Math.min(6, Math.max(1.2, vs * BAL.shiny.life * 0.45));
        this.shinyPos = { x: left ? rnd(28, 92) : rnd(306, 366), v: vDepth(s.depth) + ahead * rnd(0.7, 1) };
        this.sfx.sparkle();
        if (!this.talk) this.say('toshiko', pick(TOSHIKO.shinyAppear));
        break;
      }
      case 'shinyGone':
        if (!this.talk) this.say('toshiko', TOSHIKO.shinyMissed);
        break;
      case 'shinyGot':
        this.sfx.item(2);
        this.shake = 0.6;
        for (let i = 0; i < 30; i++)
          this.particles.push({ x: this.shinyAt.x, y: this.shinyAt.y, vx: rnd(-200, 200), vy: rnd(-300, 50), life: 0.9, max: 0.9, col: pick([AMBER, '#fff3b0', '#ffffff']), r: rnd(2, 4) });
        if (e.kind === 'onigiri') {
          this.banners.unshift({ title: 'トシ子さんの おにぎり！', sub: `体力 +${Math.round(e.value)}`, col: '#e07a5f' });
          this.say('toshiko', TOSHIKO.shinyFever, true);
        } else if (e.kind === 'money') {
          this.banners.unshift({ title: 'へそくりだ！', sub: `+${yen(e.value)}`, col: '#d9a23a' });
          this.say('toshiko', TOSHIKO.shinyMoney, true);
        } else {
          this.banners.unshift({ title: '宝の地図だ！', sub: `次の${e.value}個は「めずらしい」以上`, col: '#4f86c6' });
          this.say('toshiko', TOSHIKO.shinyMap, true);
        }
        break;
      case 'buy':
        // 続けて買うと音が上がっていく
        this.buyStreak = this.time - this.lastBuyT < 1.5 ? this.buyStreak + 1 : 0;
        this.lastBuyT = this.time;
        this.sfx.buy(this.buyStreak);
        this.cardFlash[e.kind] = 0.5;
        if (e.free) this.shopLine = TOSHIKO.freeToolDone;
        else if (e.kind === 'pochi' && e.lv === 1) this.shopLine = TOSHIKO.pochiFirst;
        break;
      case 'tier':
        this.sfx.tier();
        this.cardFlash[e.kind] = 1.2;
        this.flash = 0.7;
        if (e.kind === 'tool') {
          this.banners.push({ title: `道具が「${toolName(e.tier)}」に！`, sub: `力 ×${fmtMult(BAL.tool.tierMult)}`, col: AMBER });
          const nt = namedTier(e.tier, BAL.tool.nameAt);
          this.shopLine = (nt.extra === 0 ? TIER_LINES[nt.i] : TIER_LINES[10]) ?? '';
        } else if (e.kind === 'pochi') {
          this.banners.push({ title: `${pochiName(e.tier)}！`, sub: `ポチの力 ×${fmtMult(BAL.pochi.tierMult)}`, col: AMBER });
          const nt = namedTier(e.tier, BAL.pochi.nameAt);
          this.shopLine = (nt.extra === 0 ? POCHI_TIER_LINES[nt.i] : '') ?? '';
        } else if (e.kind === 'bottle') {
          this.banners.push({ title: `${bottleName(e.tier)}に なった`, sub: '入れ物が 大きくなった', col: '#7cb4d8' });
        }
        break;
      case 'unlock':
        this.cardFlash[e.kind] = 3;
        this.shopLine = DAY.pochiUnlock;
        break;
      case 'discover': {
        // 大物を掘り当てた：いちばん大きな見せ場
        const info = FACILITY_INFO[e.id];
        this.sfx.discover();
        this.shake = 1.6;
        this.flash = 0.5;
        this.banners.unshift({ title: info.find, sub: '縁側で 庭に建てられる', col: '#8a5ac0' });
        this.say('toshiko', info.findLine, true);
        this.heroSay = { text: '……あった', life: 2.5 };
        for (let i = 0; i < 60; i++)
          this.particles.push({ x: L.heroX + rnd(-80, 80), y: L.heroY + rnd(0, 20), vx: rnd(-260, 260), vy: rnd(-480, -150), life: rnd(0.8, 1.4), max: 1.4, col: pick([AMBER, '#fff3b0', '#ffffff', '#b48ad8', e.id === 'oil' ? '#2a2a2a' : e.id === 'onsen' || e.id === 'well' ? '#9fd8f0' : '#c9a27a']), r: rnd(2, 6) });
        break;
      }
      case 'kakera': {
        // 光るかけら：大物ほどではないが、はっきりした見せ場（地層ごとに決まった深さ。見えているので「あそこまで」と掘れる）
        const need = BAL.evo.need;
        this.sfx.sparkle();
        this.sfx.item(3);
        this.flash = Math.max(this.flash, 0.25);
        // M5：岩盤を割ると 中から3個まとめて出るので、続けて出た分は1枚の帯にまとめる
        const sub = e.n >= need ? `光るかけら ${e.n}/${need}　縁側で 進化できる` : `光るかけら ${e.n}/${need}`;
        //   岩盤の中のかけらは「割った！」のあとに出す（後ろに並べる）。ふつうのかけらは すぐ出す（前に入れる）
        const fromBoss = this.banners.some((b) => b.title.endsWith('を 割った！'));
        const same = (b?: { title: string; col: string }) => b && b.col === '#3a9ab0' && b.title.startsWith(kakeraName(e.k));
        const top = fromBoss ? this.banners[this.banners.length - 1] : this.banners[0];
        if (top && same(top)) {
          const m = /×(\d+)/.exec(top.title);
          top.title = `${kakeraName(e.k)} ×${(m ? Number(m[1]) : 1) + 1}！`;
          top.sub = sub;
        } else if (fromBoss) this.banners.push({ title: `${kakeraName(e.k)}を 見つけた！`, sub, col: '#3a9ab0' });
        else this.banners.unshift({ title: `${kakeraName(e.k)}を 見つけた！`, sub, col: '#3a9ab0' });
        this.heroSay = { text: '……光ってる', life: 2 };
        for (let i = 0; i < 30; i++)
          this.particles.push({ x: L.heroX + rnd(-40, 40), y: L.heroY + rnd(0, 20), vx: rnd(-200, 200), vy: rnd(-380, -100), life: rnd(0.6, 1.1), max: 1.1, col: pick(['#9fe8f0', '#ffffff', '#fff3b0']), r: rnd(2, 4) });
        break;
      }
      case 'evo': {
        // 堀田さんの進化：縁側でいちばん大きな見せ場。本人は真顔のまま
        this.sfx.discover();
        this.flash = 0.6;
        this.gardenShake = 0.8;
        this.cardFlash.evo = 1.2;
        this.shopLine = evoLine(e.evo);
        this.banners.unshift({ title: '堀田さん、進化した！', sub: `${evoName(e.evo)}　掘る力 ×${BAL.evo.mult}`, col: '#c0563a' });
        for (let i = 0; i < 70; i++)
          this.shopParticles.push({ x: 220 + rnd(-30, 30), y: rnd(80, 160), vx: rnd(-260, 260), vy: rnd(-320, -60), life: rnd(0.8, 1.4), max: 1.4, col: pick([AMBER, '#fff3b0', '#ffffff', '#9fe8f0']), r: rnd(2, 5) });
        break;
      }
      case 'build': {
        const info = FACILITY_INFO[e.id];
        this.sfx.build();
        this.cardFlash[e.id] = 0.5;
        this.buildBump[e.id] = 1;
        this.gardenShake = 0.5;
        const gx = FACILITY_X[e.id];
        for (let i = 0; i < 24; i++)
          this.shopParticles.push({ x: gx + rnd(-30, 30), y: rnd(60, 150), vx: rnd(-120, 120), vy: rnd(-200, -40), life: 0.8, max: 0.8, col: pick(['#c9a27a', '#fff3b0', '#ffffff']), r: rnd(2, 4) });
        if (e.lv === 1) {
          this.shopLine = info.buildLine;
          this.banners.unshift({ title: `${info.names[0]}が 建った！`, sub: '毎晩 お金が入る', col: '#5aa36b' });
        } else if (e.lv % 5 === 0) {
          const name = info.names[Math.min(info.names.length - 1, facilityTier(e.lv))];
          this.banners.unshift({ title: `「${name}」に なった！`, sub: `稼ぎ ×${BAL.garden.tierMult}`, col: '#5aa36b' });
        }
        // 家が増築された
        const hs = houseStage(s);
        if (hs > this.lastHouse && this.lastHouse >= 0) {
          this.sfx.win();
          this.gardenShake = 1;
          this.banners.push({ title: '家が 増築された！', sub: '', col: '#e8a93a' });
          this.shopLine = HOUSE_LINES[hs] ?? this.shopLine;
        }
        this.lastHouse = hs;
        break;
      }
      case 'bossIntro': {
        const b = STRATA[e.k].boss!;
        this.sfx.bossIntro();
        this.shake = 1;
        if (e.first) {
          this.banners.unshift({ title: 'なにか かたいものに 当たった！', sub: b.name, col: '#d9534a' });
          this.say('toshiko', b.intro, true);
        } else this.banners.unshift({ title: `${b.name}！`, sub: '体力が あるうちに 割れ', col: '#d9534a' });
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
        this.banners.unshift({ title: `${b.name}を 割った！`, sub: e.first ? `ほうび +${yen(e.reward)}` : `${s.dayT.toFixed(1)}秒で ここまで`, col: '#5aa36b' });
        if (e.first) this.say('toshiko', b.win, true);
        for (let i = 0; i < 40; i++)
          this.particles.push({ x: L.heroX + rnd(-60, 60), y: L.heroY + rnd(0, 30), vx: rnd(-200, 200), vy: rnd(-380, -120), life: rnd(0.6, 1.1), max: 1.1, col: pick(['#9aa3a3', AMBER, '#ffffff', STRATA[e.k].color]), r: rnd(2, 5) });
        break;
      }
      case 'stratum':
        if (e.k > 0 && e.first) {
          const st = STRATA[Math.min(e.k, STRATA.length - 1)];
          this.banners.push({ title: st.name, sub: st.sub, col: st.color });
          if (st.enter) this.say('toshiko', st.enter);
        }
        break;
      case 'passBest':
        this.sfx.tier();
        this.banners.unshift({ title: 'きのうまでの記録を 越えた！', sub: `最高 ${meters(s.best)}`, col: '#4f86c6' });
        this.say('toshiko', pick(DAY.passBest));
        break;
      case 'tired':
        this.heroSay = { text: pick(DAY.tired), life: 2.5 };
        break;
      case 'dayEnd': {
        // 夜に庭から入るお金：縁側が出たら、設備ごとに順番に飛んでくる（M3 のプレイテスト②「お金がいつ増えているのか分からない」）
        // M5.1：設備が10個になったので、効いている設備（合計の1%以上）を 稼ぎの多い順に5つまで
        const per = FACILITY_IDS.filter((id) => s.garden[id] > 0)
          .map((id) => ({ id, v: facilityIncome(id, s.garden[id]), done: false }))
          .filter((q) => q.v >= e.r.garden * 0.01)
          .sort((a, b) => b.v - a.v)
          .slice(0, 5);
        this.night = e.r.garden > 0 ? { t: 0, total: e.r.garden, per } : null;
        this.powerYesterday = this.powerNow();
        this.lastHouse = houseStage(s);
        this.release();
        this.rope = ROPE_TIME;
        if (isResting(s)) {
          // 月に着いた：引き上げない。少し 立ちどまってから エンディング
          this.sfx.win();
          this.heroSay = { text: '……着いた', life: 2.4 };
          this.say('toshiko', TOSHIKO.moon, true);
          this.saveNow();
          break;
        }
        // M6.1：続けていて また月に着いた日は、負けの音にしない（その日は 月で おしまい）
        const moonDay = e.r.broke.includes(LAST_BOSS);
        if (moonDay) this.sfx.win();
        else this.sfx.lose();
        this.heroSay = { text: pick(moonDay ? ENDING.againHero : DAY.done), life: 2.2 };
        this.say('toshiko', pick(DAY.rope), true);
        this.shopLine = !this.s.freeToolUsed ? DAY.freeTool : this.lineFor(e.r);
        this.card = null;
        this.cards = [];
        this.banner = null;
        this.banners = [];
        this.saveNow();
        break;
      }
      case 'dayStart': {
        // 縁側で強くした分を、朝いちばんに見せる（選んだ結果がすぐ分かる）
        const ratio = this.powerYesterday > 0 ? this.powerNow() / this.powerYesterday : 1;
        const sub = ratio > 1.01 ? `掘る力 きのうの ×${ratio.toFixed(2)}` : s.best > 0 ? `きのうまでの最高 ${meters(s.best)}` : '';
        this.banners.unshift({ title: `${dateOf(e.day)}（${e.day}日目）`, sub, col: '#e8a93a' });
        break;
      }
      case 'set': {
        this.sfx.win();
        this.shake = 1;
        this.banners.unshift({ title: `図鑑：${STRATA[e.k].name}が そろった！`, sub: `土代 ×${BAL.zukan.setBonus}（ずっと）`, col: '#4f86c6' });
        break;
      }
      case 'clear':
        this.say('toshiko', [TOSHIKO.clear, TOSHIKO.clear2, TOSHIKO.clear3][Math.max(0, CHAPTER_BOSSES.indexOf(e.k))]);
        this.clearPending = e.k;
        break;
      case 'moon':
        // 月に着いた（M6）。その日は ここで おしまい。引き上げのかわりに エンディング
        this.endingPending = true;
        this.flash = 0.8;
        break;
      case 'moonBuild': {
        // M6.1：月の設備を建てた
        const info = MOON_INFO[e.id];
        this.sfx.build();
        this.cardFlash[e.id] = 0.5;
        this.moonBump[e.id] = 1;
        this.shopLine = info.lines[Math.min(e.lv - 1, info.lines.length - 1)];
        if (e.lv === 1) this.banners.unshift({ title: `${info.names[0]}が 建った！`, sub: `月に（${info.sub}）`, col: '#4f86c6' });
        else this.banners.unshift({ title: `「${info.names[Math.min(e.lv, info.names.length) - 1]}」に なった！`, sub: '毎晩 お金が入る', col: '#4f86c6' });
        break;
      }
      case 'moonTown':
        // M6.1：月の設備が ぜんぶ いちばん上の段（月に町ができた）
        this.sfx.win();
        this.shake = 1;
        this.shopLine = MOON_TOWN.line;
        this.modal = 'moontown';
        break;
      case 'moonAgain':
        // 続けていて、また月に着いた（M6.1）。エンディングは出さず、いつもどおり引き上げる
        this.flash = 0.4;
        this.banners.unshift({ title: 'また 月に 着いた', sub: 'きょうは ここまで（月より先は ない）', col: '#4f86c6' });
        break;
    }
  }

  /** いまの掘る力（押していないとき、1秒あたり。きのうとくらべる用） */
  private powerNow(): number {
    return toolPower(this.s.toolLv) * BAL.dig.autoSwing + pochiDps(this.s.pochiLv);
  }

  /** 回覧板の次の記事：日付と進み具合に合う記事から、最近流れていないものを重みつきで選ぶ */
  private nextNews() {
    const s = this.s;
    const z = zukanCount(s.zukan);
    const ctx = newsCtx({ day: s.day, broken: s.broken, best: s.best, pochiLv: s.pochiLv, found: s.found, garden: s.garden, zukan: z.found, zukanTotal: z.total, evo: s.evo, moon: s.moonLv });
    const ok = NEWS.filter((n) => n.when(ctx) && !this.recentNews.includes(n.text));
    const pool = ok.length ? ok : NEWS.filter((n) => n.when(ctx));
    // M5.1：まだ一度も流れていない記事は 4倍 選ばれやすい（岩盤を割って増えた記事が、すぐ読める。新しさ：Bunzeck & Düzel 2006）
    const wOf = (n: (typeof NEWS)[number]) => (n.w ?? 1) * (this.seenNews.has(n.text) ? 1 : 4);
    let r = Math.random() * pool.reduce((a, n) => a + wOf(n), 0);
    let t = pool[0].text;
    for (const n of pool) {
      r -= wOf(n);
      if (r <= 0) {
        t = n.text;
        break;
      }
    }
    this.recentNews.push(t);
    if (this.recentNews.length > 8) this.recentNews.shift();
    if (!this.seenNews.has(t)) {
      this.seenNews.add(t);
      savePref('seenNews', JSON.stringify([...this.seenNews]));
    }
    this.news.text = this.fill(t);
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
      this.drawRunPanel();
      if (this.inShop) {
        this.drawShop();
        for (const q of this.uiParticles) {
          c.globalAlpha = Math.min(1, q.life / q.max + 0.2);
          c.fillStyle = q.col;
          c.beginPath();
          c.arc(q.x, q.y, q.r, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = 1;
        if (this.banner) this.drawBanner(this.H * 0.2);
      }
      if (this.flash > 0) {
        c.fillStyle = `rgba(255,252,235,${this.flash * 0.6})`;
        c.fillRect(0, 0, W, this.H);
      }
      if (this.modal === 'zukan') this.drawZukanModal();
      if (this.modal === 'clear') this.drawClearCard();
      if (this.modal === 'ending') this.drawEnding();
      if (this.modal === 'moontown') this.drawMoonTownCard();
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

  /** 幅 maxW に収まる文字の大きさ（size より大きくはしない） */
  private fitSize(str: string, size: number, maxW: number): number {
    const c = this.ctx;
    c.font = `600 ${size}px ${FONT}`;
    const w = c.measureText(str).width;
    return w <= maxW ? size : Math.max(8, Math.floor(size * (maxW / w) * 10) / 10);
  }

  /** 折り返したテキストの行 */
  private wrap(str: string, size: number, maxW: number): string[] {
    const c = this.ctx;
    c.font = `600 ${size}px ${FONT}`;
    const lines: string[] = [];
    let cur = '';
    for (const ch of str) {
      // 句読点・閉じかっこは行の頭に来ないよう、前の行にぶら下げる
      if (c.measureText(cur + ch).width > maxW && cur && !'、。，．」』）！？ー…'.includes(ch)) {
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

  private measure(str: string, size: number) {
    this.ctx.font = `600 ${size}px ${FONT}`;
    return this.ctx.measureText(str).width;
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
    drawGarden(p, gy, { house: houseStage(this.s), garden: this.s.garden, t: this.time });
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
    if (this.hasSave) {
      this.button(W / 2 - 100, by + 76, 200, 40, this.time < this.confirmReset ? 'もう一回押すと 消えます' : 'はじめから', () => this.reset(), '#e6dccb', 14);
      const round = this.s.moons > 0 && !isDone(this.s) ? `${this.s.moons + 1}周目　` : '';
      const head = isDone(this.s) ? `${this.s.goal?.day ?? this.s.day}日目に 月に着いた` : `${round}${dateOf(this.s.day)}（${this.s.day}日目）　最高 ${meters(this.s.best)}`;
      this.text(head, W / 2, by - 22, 14, '#fff8e8', 'center', 'rgba(40,24,14,0.6)');
    }
    this.text('音が出ます', W / 2, H - 24, 12, '#f4e6d0', 'center');
  }

  private reset() {
    if (this.time > this.confirmReset) {
      this.confirmReset = this.time + 3;
      return;
    }
    this.leaving = true;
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
    if (this.kick > 0) c.translate(0, this.kick);

    // 画面は地層ごとの縮尺で描く（vDepth）
    const vNow = vDepth(s.depth);
    const yOf = (d: number) => L.heroY + (vDepth(d) - vNow) * PPM;
    const yOfV = (v: number) => L.heroY + (v - vNow) * PPM;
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
      // 地層のすじ（画面の深さ v で等間隔）
      const vTop = vDepth(st.top);
      const vBot = isFinite(st.bottom) ? vDepth(st.bottom) : Infinity;
      const step = 0.8;
      const d0 = Math.ceil((vNow + (y0 - L.heroY) / PPM) / step);
      const d1 = Math.floor((vNow + (y1 - L.heroY) / PPM) / step);
      // 宇宙（M6）には 地層のすじがない
      for (let i = d0; i <= d1 && STRATA[k].decor !== 'space'; i++) {
        const y = yOfV(i * step);
        p.poly([0, y, 130, y + 3 * Math.sin(i), 260, y - 2, W, y + 2 * Math.cos(i)], { stroke: STRATA[k].line, lw: 1.4, amp: 1.6 }, false);
      }
      // 宇宙（M6）：月が 画面の下から のぞいていて、近づくほど 大きくなる（ゴールが見える：ゴール勾配）。星より手前、埋まっているものより奥
      if (STRATA[k].decor === 'space') this.drawMoonAhead(y0, y1);
      // 埋まっているもの
      const dd0 = Math.floor((vNow + (y0 - L.heroY) / PPM) / 1.1);
      const dd1 = Math.ceil((vNow + (y1 - L.heroY) / PPM) / 1.1);
      for (let i = dd0; i <= dd1; i++) {
        const v = i * 1.1;
        if (v < vTop || v > vBot) continue;
        const hx = hash(i);
        const x = hx < 0.5 ? 10 + hx * 170 : 300 + (hx - 0.5) * 160;
        this.drawDecor(STRATA[k].decor, x, yOfV(v), hash(i + 7));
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
      drawGarden(p, surfaceY, { house: houseStage(s), garden: s.garden, t: this.time });
      // 掘った土の山（深いほど大きい）
      const mh = Math.min(70, 8 + vNow * 3);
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
    // 速く掘っているときは、壁を流れる線（速さが目に見えるように。画面の縮尺での速さ）
    const spd = s.phase === 'dig' ? digSpeed(s, this.pointerDown) / unitOf(stratumOf(s.depth)) : 0;
    if (spd > 1.5 && L.heroY > shTop) {
      const n = Math.min(14, Math.floor(Math.log2(spd) * 3));
      c.globalAlpha = 0.35;
      for (let i = 0; i < n; i++) {
        const lx = i % 2 ? shL + 6 + hash(i) * 30 : shR - 6 - hash(i + 3) * 30;
        const ly = ((hash(i + 11) * 400 - this.time * (300 + Math.min(900, spd * 40))) % 400 + 400) % 400;
        const yy = shTop + ly * ((L.heroY - shTop) / 400);
        p.line(lx, yy, lx, yy + 30 + Math.min(60, spd * 2), { stroke: '#fff8e8', lw: 2, amp: 0.2 });
      }
      c.globalAlpha = 1;
    }
    // 底
    p.poly([shL, L.heroY, (shL + shR) / 2, L.heroY + 6, shR, L.heroY], { lw: 2.5, amp: 1.2 }, false);

    // 立て札（M5.1）：地層の中の決まった深さの、左の壁に。景色が変わらない区間の目印（次の札まで、が小さな目標）
    for (let k = 0; k < STRATA.length; k++) {
      const st = BAL.strata[k];
      const span = stratumSpan(k);
      (SIGNS[k] ?? []).forEach((txt, i) => {
        const sy = yOf(st.top + span * SIGN_AT[i]);
        if (sy < top - 10 || sy > bot + 50) return;
        p.line(54, sy - 4, 54, sy - 46, { stroke: '#8a5a30', lw: 3.2 });
        p.rect(10, sy - 74, 88, 36, { fill: '#f3e6c8', lw: 2.2 }, 3);
        const lines = txt.split('\n');
        lines.forEach((ln, j) => this.text(ln, 54, sy - 56 + (j - (lines.length - 1) / 2) * 13, this.fitSize(ln, 11, 82), INK, 'center'));
      });
    }

    // 深い地層の設備（M5.1）：掘り当てた深さの、右の壁の中に建つ。毎朝 通りすぎるときに見える
    for (const id of FACILITY_IDS) {
      if (!(id in DEEP_SHORT) || !s.found.includes(id)) continue;
      const fy = yOf(facilityDepth(id));
      if (fy < top - 10 || fy > bot + 90) continue;
      const nx = (shR + W) / 2 + 2;
      p.rect(shR + 6, fy - 84, W - shR - 10, 88, { fill: 'rgba(30,18,10,0.55)', lw: 2.4 }, 14);
      const lv = s.garden[id];
      if (lv > 0) {
        c.save();
        c.translate(nx, fy);
        c.scale(0.72, 0.72);
        drawDeepFacility(p, id, Math.min(3, facilityTier(lv)), this.time);
        c.restore();
      } else {
        p.rect(nx - 30, fy - 46, 60, 26, { fill: '#f6ead0', lw: 1.8 }, 3);
        this.text('建設予定地', nx, fy - 33, 10, INK, 'center');
        p.line(nx, fy - 20, nx, fy, { stroke: C.woodDark, lw: 3 });
      }
    }

    // きのうまでの最高記録の目印（杭と旗）。近づいてくるのが見える（ゴール勾配）
    if (s.best > 0 && s.phase !== 'rest') {
      const by = yOf(s.best);
      if (by > top && by < bot) {
        const passed = s.depth >= s.best;
        c.setLineDash([8, 6]);
        p.line(shL, by, shR, by, { stroke: passed ? 'rgba(255,255,255,0.5)' : '#fff3b0', lw: 2.5, amp: 0.4 });
        c.setLineDash([]);
        p.line(shR - 4, by, shR - 4, by - 26, { stroke: '#8a5a30', lw: 3 });
        p.poly([shR - 4, by - 26, shR + 34, by - 20, shR - 4, by - 13], { fill: passed ? '#9aa3a3' : '#d9534a', lw: 2 });
        this.text(`最高 ${meters(s.best)}`, shR + 6, by + 12, 11, '#fff8e8', 'left', 'rgba(40,24,14,0.7)');
      }
    }

    // 大物（まだ掘り当てていないもの）：ぼんやり光る大きな影。近づいてくる（次が見たい）
    for (const id of FACILITY_IDS) {
      if (s.found.includes(id) || s.phase === 'rest') continue;
      const fy = yOf(facilityDepth(id));
      if (fy < L.heroY + 4 || fy > bot + 40) continue;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 3);
      p.circle(199, fy, 40 + pulse * 6, { fill: `rgba(255,236,150,${0.18 + pulse * 0.12})`, stroke: 'none' });
      p.ellipse(199, fy, 30, 18, { fill: '#4a3324', lw: 2.5 });
      this.text('！？', 199, fy + 1, 16, '#fff3b0', 'center');
    }

    // 光るかけら（M4.1）：決まった深さに埋まっていて、近づくと壁の中で光って見える（次が見たい）
    if (s.phase !== 'rest') {
      for (let i = s.kakeraGot; i < s.kakeraGot + 3; i++) {
        const ky = yOf(kakeraDepth(i));
        if (ky > bot + 40) break;
        if (ky < L.heroY + 4) continue;
        const kx = 176 + hash(i * 31 + 5) * 46;
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.5 + i);
        p.circle(kx, ky, 22 + pulse * 5, { fill: `rgba(150,235,245,${0.2 + pulse * 0.15})`, stroke: 'none' });
        p.poly([kx, ky - 13, kx + 8, ky - 2, kx + 3, ky + 11, kx - 6, ky + 9, kx - 8, ky - 3], { fill: '#9fe8f0', lw: 2.2 });
        p.line(kx - 2, ky - 8, kx + 2, ky + 4, { stroke: '#ffffff', lw: 1.6 });
      }
    }

    // 地中に埋まっている「何か」（掘り進むと近づいてくる）。M4：先の10個まで見える。中身は わからないが、格（めずらしさ）は光り方でわかる
    // 「下にもっといい物がある」と見えると、そこまで掘りたくなる（ゴール勾配：Kivetz et al. 2006、ツァイガルニク効果）
    if (s.phase === 'dig') {
      const glows = ['', 'rgba(120,210,140,0.35)', 'rgba(120,170,255,0.42)', 'rgba(255,214,110,0.5)'];
      for (const it of s.nextItems) {
        const y = yOf(it.at) + 10;
        if (y > L.sceneB + 20) break;
        if (y < L.heroY + 4) continue;
        const x = 150 + hash(Math.floor(it.at * 97)) * 90;
        const tw = 0.5 + 0.5 * Math.sin(this.time * 4 + it.at * 13);
        const big = 1 + it.r * 0.18;
        if (it.r > 0) p.circle(x, y, (14 + it.r * 5) * (0.9 + 0.1 * tw), { fill: glows[it.r], stroke: 'none' });
        p.ellipse(x, y, 13 * big, 9 * big, { fill: it.r === 3 ? '#8a6a32' : '#6b4a32', lw: 2 }, hash(Math.floor(it.at * 31)) - 0.5);
        this.text(it.r >= 2 ? '！' : '？', x, y + 1, 12, it.r === 3 ? '#fff3b0' : '#f8ecd4', 'center');
        if (it.r > 0) {
          const sx = x + 10 * big;
          const sy = y - 8 * big;
          this.ctx.globalAlpha = tw;
          p.line(sx - 4, sy, sx + 4, sy, { stroke: '#fff3b0', lw: 2, amp: 0.3 });
          p.line(sx, sy - 4, sx, sy + 4, { stroke: '#fff3b0', lw: 2, amp: 0.3 });
          this.ctx.globalAlpha = 1;
        }
      }
    }

    if (s.phase !== 'rest') {
      // まだ画面の下にあるときは、下のはしに「あと○m」（近づいてくるのが見える：ゴール勾配）
      const nd = kakeraDepth(s.kakeraGot);
      const gapV = vDepth(nd) - vNow;
      if (yOf(nd) > L.sceneB - 10 && gapV < 40 && s.depth >= BAL.strata[BAL.evo.fromStratum].top) {
        const inBoss = this.kakeraInBoss();
        const label = inBoss > 0 && nd > BAL.strata[s.stratum].bottom ? `↓ 岩盤の中に 光るかけら ×${inBoss}` : `↓ 光るかけら あと ${smallMeters(nd - s.depth)}`;
        const lw = this.measure(label, 11) + 16;
        const ly = L.sceneB - 16;
        p.rect(W / 2 - lw / 2, ly - 10, lw, 20, { fill: 'rgba(30,60,70,0.75)', stroke: '#9fe8f0', lw: 1.6 }, 9);
        this.text(label, W / 2, ly + 1, 11, '#dff8fb', 'center');
      }
    }

    // ボス
    const atBoss = s.phase === 'boss' || s.phase === 'bossIntro' || (s.phase === 'rest' && s.last?.bossK === s.stratum && s.depth === BAL.strata[s.stratum].bottom);
    if (atBoss && STRATA[s.stratum].boss) {
      const hp = s.phase === 'boss' && s.bossMax > 0 ? Math.max(0, s.bossHp / s.bossMax) : s.phase === 'rest' && s.last ? 1 - s.last.bossFrac : 1;
      drawBoss(p, s.stratum, 199, L.heroY, { hp, hit: this.bossHitFx, t: this.time });
    }

    // ポチ（左側。右＝堀田さんの方を向く）
    if (s.pochiLv > 0) {
      c.save();
      c.translate(L.heroX - 58, L.heroY);
      c.scale(-1, 1);
      drawPochi(p, 0, 0, { t: this.time, digging: s.phase === 'dig' || s.phase === 'boss', tier: pochiTier(s.pochiLv), speed: pochiPace(s.pochiLv), over: pochiOver(s.pochiLv), space: s.depth >= BAL.strata[LAST_BOSS].top });
      c.restore();
    }
    const inSpace = s.depth >= BAL.strata[LAST_BOSS].top;
    if (s.phase === 'rest' && isResting(s)) {
      // 月に着いた（M6）：引き上げない。立ったまま
      drawHorita(p, L.heroX, L.heroY, { tier: toolLook(toolTier(s.toolLv)), swing: 0, t: this.time, squash: 0, evo: s.evo, space: true });
    } else if (s.phase === 'rest') {
      // 力つきた：トシ子さんがロープで引き上げる（縁側が出るまで）
      const t = ROPE_TIME - Math.max(0, this.rope);
      const ropeEnd = Math.min(L.heroY - 70, L.sceneY + t * 400);
      const lift = Math.max(0, t - 0.9) * 260;
      p.line(L.heroX + 4, L.sceneY - 10, L.heroX + 4, Math.min(ropeEnd, L.heroY - 70 - lift), { stroke: '#d8b98a', lw: 3 });
      drawHorita(p, L.heroX, L.heroY - lift, { tier: toolLook(toolTier(s.toolLv)), swing: 0, t: this.time, squash: lift > 0 ? 0 : 0.8, evo: s.evo, space: inSpace });
    } else drawHorita(p, L.heroX, L.heroY, { tier: toolLook(toolTier(s.toolLv)), swing: this.swing, t: this.time, squash: this.squash, evo: s.evo, space: inSpace });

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
    if (s.shinyLife > 0 && s.phase !== 'rest') {
      // 地面に埋まっている（掘り進むと、いっしょに上へ動く）。画面の外に出そうなら、ふちで止める（押せなくならないように）
      const x = this.shinyPos.x;
      const y = Math.max(Math.max(L.sceneY + 60, surfaceY + 24), Math.min(L.sceneB - 30, yOfV(this.shinyPos.v)));
      this.shinyAt = { x, y };
      // 壁の穴（埋まっている感じ）
      p.ellipse(x, y + 2, 14, 10, { fill: 'rgba(40,24,14,0.55)', stroke: 'none' });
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
    // 体力が減るほど、日がかたむく（夕方の色）
    const dusk = s.phase === 'rest' ? 1 : s.staminaMax > 0 ? Math.max(0, 1 - s.stamina / s.staminaMax - 0.5) * 2 : 0;
    if (dusk > 0) {
      c.fillStyle = `rgba(230,120,60,${0.22 * dusk})`;
      c.fillRect(0, L.sceneY, W, L.sceneH);
    }

    if (this.heroSay) this.drawBubble(L.heroX - 70, L.heroY - 140, 200, this.heroSay.text, 14, L.heroX - 6, L.heroY - 84);
    c.restore();

    this.drawFloorUi();
    this.drawTalk();
    if (this.banner && !this.inShop) this.drawBanner(L.sceneY + L.sceneH * 0.36);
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
      case 'jomon':
        if (v < 0.5) p.ellipse(x, y, 7, 5, { fill: '#f1e4d0', lw: 1.6 }, 0, Math.PI, Math.PI * 2);
        else p.poly([x - 9, y - 3, x + 8, y - 6, x + 6, y + 5, x - 7, y + 4], { fill: '#b8754a', lw: 1.6 });
        break;
      case 'dino':
        // 骨・アンモナイト・シダ
        if (v < 0.4) {
          p.line(x - 9, y, x + 9, y, { stroke: '#efe6d2', lw: 4 });
          p.circle(x - 10, y - 2, 3, { fill: '#efe6d2', lw: 1.4 });
          p.circle(x - 10, y + 2, 3, { fill: '#efe6d2', lw: 1.4 });
          p.circle(x + 10, y - 2, 3, { fill: '#efe6d2', lw: 1.4 });
          p.circle(x + 10, y + 2, 3, { fill: '#efe6d2', lw: 1.4 });
        } else if (v < 0.75) {
          p.circle(x, y, 7, { fill: '#c9b48a', lw: 1.6 });
          p.circle(x + 1, y - 1, 3.5, { lw: 1.2 });
        } else {
          p.line(x - 8, y + 5, x + 8, y - 5, { stroke: '#5c6b3e', lw: 1.6 });
          for (let i = 0; i < 4; i++) p.line(x - 6 + i * 4, y + 4 - i * 2.5, x - 9 + i * 4, y - 1 - i * 2.5, { stroke: '#5c6b3e', lw: 1.3 });
        }
        break;
      case 'lake':
        // 水のすきま・泡・目のない魚
        if (v < 0.45) p.ellipse(x, y, 14, 4, { fill: 'rgba(140,200,220,0.55)', stroke: 'none' });
        else if (v < 0.8) {
          p.circle(x, y, 2.5, { stroke: '#bfe3ee', lw: 1.2 });
          p.circle(x + 5, y - 6, 1.8, { stroke: '#bfe3ee', lw: 1.2 });
        } else {
          p.ellipse(x, y, 8, 4, { fill: '#e8eef0', lw: 1.4 });
          p.poly([x + 7, y, x + 12, y - 4, x + 12, y + 4], { fill: '#e8eef0', lw: 1.4 });
        }
        break;
      case 'steam':
        // マントル温泉：ゆげ・あたたかい石・湯おけ
        if (v < 0.45) {
          p.circle(x, y, 6, { fill: 'rgba(250,240,230,0.5)', stroke: 'none' });
          p.circle(x + 7, y - 5, 4, { fill: 'rgba(250,240,230,0.4)', stroke: 'none' });
        } else if (v < 0.8) p.ellipse(x, y, 8, 5, { fill: '#e0602a', lw: 1.6 });
        else {
          p.rect(x - 7, y - 4, 14, 9, { fill: '#e8c890', lw: 1.4 }, 2);
          p.line(x - 7, y - 1, x + 7, y - 1, { stroke: '#a87a4a', lw: 1 });
        }
        break;
      case 'core':
        // 地球の核：光る粒・鉄のかたまり
        if (v < 0.55) p.circle(x, y, 3 + v * 4, { fill: '#ffe08a', stroke: 'none' });
        else p.poly([x - 8, y + 4, x - 5, y - 5, x + 6, y - 6, x + 9, y + 3], { fill: '#8a6a4a', lw: 1.6 });
        break;
      case 'ura':
        // 地球の裏側：根っこ・小石・サッカーボールのかけら
        if (v < 0.45) p.poly([x - 10, y - 6, x - 2, y, x + 4, y - 2, x + 10, y + 6], { stroke: '#5c3b22', lw: 2 }, false);
        else if (v < 0.8) p.ellipse(x, y, 7, 4.5, { fill: '#c8b08a', lw: 1.6 });
        else p.circle(x, y, 5, { fill: '#ffffff', lw: 1.4 });
        break;
      case 'sky':
        // 空：雲・鳥・ひこうき
        if (v < 0.5) {
          p.circle(x - 6, y, 6, { fill: '#ffffff', stroke: 'none' });
          p.circle(x + 3, y - 3, 8, { fill: '#ffffff', stroke: 'none' });
          p.circle(x + 11, y + 1, 5, { fill: '#ffffff', stroke: 'none' });
        } else if (v < 0.85) p.poly([x - 7, y - 3, x, y + 1, x + 7, y - 3], { stroke: INK, lw: 1.6 }, false);
        else {
          p.ellipse(x, y, 10, 2.5, { fill: '#f4f4f4', lw: 1.2 });
          p.line(x - 2, y, x + 3, y - 6, { lw: 1.2 });
        }
        break;
      case 'space':
        // 宇宙（M6）：星・人工衛星・遠くの惑星
        if (v < 0.6) {
          const tw = 0.5 + 0.5 * Math.sin(this.time * 3 + x);
          this.ctx.globalAlpha = 0.5 + 0.5 * tw;
          p.line(x - 4, y, x + 4, y, { stroke: '#fff3b0', lw: 1.6, amp: 0.2 });
          p.line(x, y - 4, x, y + 4, { stroke: '#fff3b0', lw: 1.6, amp: 0.2 });
          this.ctx.globalAlpha = 1;
        } else if (v < 0.85) {
          p.rect(x - 4, y - 4, 8, 8, { fill: '#e8c860', lw: 1.4 }, 1);
          p.rect(x - 15, y - 2.5, 10, 5, { fill: '#4f86c6', lw: 1.2 });
          p.rect(x + 5, y - 2.5, 10, 5, { fill: '#4f86c6', lw: 1.2 });
        } else {
          p.circle(x, y, 6, { fill: '#d98a5a', lw: 1.4 });
          p.ellipse(x, y, 11, 3, { stroke: '#e8c890', lw: 1.4 }, -0.3);
        }
        break;
      case 'town':
      default:
        // 地底人の町：あかりのついた窓・小さな家・電柱
        if (v < 0.45) {
          p.rect(x - 6, y - 5, 12, 10, { fill: '#3e3446', lw: 1.4 }, 1);
          p.rect(x - 3, y - 2, 6, 4, { fill: '#ffd98a', stroke: 'none' }, 1);
        } else if (v < 0.8) {
          p.rect(x - 8, y - 4, 16, 10, { fill: '#8a7a92', lw: 1.4 }, 1);
          p.poly([x - 10, y - 4, x, y - 11, x + 10, y - 4], { fill: '#5a4a62', lw: 1.4 });
        } else {
          p.line(x, y - 10, x, y + 8, { stroke: '#3e3446', lw: 2 });
          p.line(x - 6, y - 7, x + 6, y - 7, { stroke: '#3e3446', lw: 1.6 });
        }
    }
  }

  /** いまの地層の岩盤の中にある、まだ拾っていない光るかけらの数（M5：割ったときに出る） */
  private kakeraInBoss(): number {
    const s = this.s;
    const bottom = BAL.strata[s.stratum].bottom;
    if (!isFinite(bottom)) return 0;
    let n = 0;
    for (let i = s.kakeraGot; i < s.kakeraGot + BAL.evo.perStratum; i++) {
      const d = kakeraDepth(i);
      if (d > bottom && d < bottom + 1e-3) n++;
    }
    return n;
  }

  /** 地面の下の帯（出土品カード、岩盤のバー、ヒント） */
  private drawFloorUi() {
    const L = this.L;
    const s = this.s;
    const p = this.pen;
    const fy = L.heroY + 18;
    const fh = L.sceneB - fy - 6;

    if (s.phase === 'boss' && STRATA[s.stratum].boss) {
      const b = STRATA[s.stratum].boss!;
      const y = L.sceneB - 50;
      p.rect(12, y - 4, W - 24, 46, { fill: 'rgba(251,243,224,0.92)', lw: 2.2 }, 10);
      const fr = Math.max(0, s.bossHp / s.bossMax);
      this.text(b.name, 24, y + 9, 15, INK);
      this.text(`のこり ${Math.max(1, Math.ceil(fr * 100))}%`, W - 24, y + 9, 15, INK, 'right');
      // M5：岩盤の中の光るかけら（割ると出る）。名前の右に、光る石と数
      const inBoss = this.kakeraInBoss();
      if (inBoss > 0) {
        const kx = 24 + this.measure(b.name, 15) + 16;
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.5);
        p.circle(kx, y + 9, 9 + pulse * 2, { fill: `rgba(150,235,245,${0.35 + pulse * 0.2})`, stroke: 'none' });
        p.poly([kx, y + 2, kx + 5, y + 8, kx + 2, y + 16, kx - 4, y + 14, kx - 5, y + 7], { fill: '#9fe8f0', lw: 1.6 });
        this.text(`×${inBoss}`, kx + 9, y + 10, 12, '#2a7f8a');
      }
      p.rect(24, y + 22, W - 48, 14, { fill: '#e6dccb', lw: 2 }, 6);
      if (fr > 0) p.rect(24, y + 22, (W - 48) * fr, 14, { fill: '#d9534a', lw: 2 }, 6);
      this.text(b.hpLabel, 30, y + 29, 10, '#fff');
    } else if (!this.pressed && s.phase === 'dig' && s.day <= 2) {
      const a = 0.6 + 0.4 * Math.sin(this.time * 5);
      this.ctx.globalAlpha = a;
      this.text('堀田さんは 勝手に掘ります', W / 2, L.heroY + 40, 15, '#fff8e8', 'center', 'rgba(40,24,14,0.7)');
      this.text('長押しで ふんばる（速く掘る）', W / 2, L.heroY + 66, 19, '#fff8e8', 'center', 'rgba(40,24,14,0.7)');
      this.ctx.globalAlpha = 1;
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
      if (ev.first) this.text('新発見！ 図鑑に のった', cw + 8, cy + 16, 12, '#d9534a', 'right');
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

  private drawBanner(y: number) {
    const b = this.banner!;
    const t = 2.1 - b.life;
    const k = Math.min(1, t * 5) * Math.min(1, b.life * 4);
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
    this.text(dateOf(s.day), 40, 12.5, 11, INK, 'center');
    // 音・メニュー
    this.text(this.sfx.muted ? '音 OFF' : '音 ON', 352, 12, 12, '#f8ecd4', 'center');
    this.btns.push({ x: 328, y: 0, w: 48, h: 30, fn: () => this.toggleMute() });
    this.text('≡', 382, 11, 18, '#f8ecd4', 'center');
    this.btns.push({ x: 376, y: 0, w: 30, h: 30, fn: () => (this.menu = true) });

    // お金と深さ
    this.text(yen(s.money), 14, 46, 26, INK);
    const boosting = this.pointerDown;
    // 浅い地層を 強い道具で掘ると、桁が あふれるほど速い（月まで 毎秒で 着く速さより上は 言葉で言う）
    const spd = digSpeed(s, boosting);
    const spdLabel = spd > 1e9 ? 'すごい速さで 掘ってる' : `毎秒 ${smallMeters(spd)} 掘ってる`;
    this.text(`${spdLabel}${boosting ? '！' : ''}`, 14, 72, 13, boosting ? '#c0563a' : '#7a4a2a');
    this.text('深さ', 230, 42, 12, '#8a6a4a', 'right');
    this.text(meters(s.depth), 376, 44 - this.depthPulse * 3, 24 + this.depthPulse * 4, this.depthPulse > 0.5 ? '#c0563a' : INK, 'right');
    // 地層の進み（ゴール勾配：次の区切りまでを常に見せる）
    const st = BAL.strata[s.stratum];
    const name = STRATA[s.stratum].name;
    if (isFinite(st.bottom)) {
      const fr = (s.depth - st.top) / (st.bottom - st.top);
      const rest = st.bottom - s.depth;
      const label = s.stratum === LAST_BOSS ? (rest > 0 ? `月まで あと ${smallMeters(rest)}` : '月に 着いた！') : rest > 0 ? `${name}　岩盤まで ${smallMeters(rest)}` : `${name}　岩盤！`;
      this.text(label, 376, 66, s.stratum === LAST_BOSS ? 13 : 12, s.stratum === LAST_BOSS ? '#3f4f86' : '#6a5444', 'right');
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

  // ---- 下のパネル（掘っているあいだ）：体力と、今日の目標
  private drawRunPanel() {
    const L = this.L;
    const p = this.pen;
    const c = this.ctx;
    const s = this.s;
    c.fillStyle = '#efe0c2';
    c.fillRect(0, L.panelY - 4, W, L.H - L.panelY + 4);
    p.line(0, L.panelY - 4, W, L.panelY - 4, { lw: 3 });
    const y = L.panelY + 8;
    // 体力（水筒）
    const fr = s.phase === 'rest' ? 0 : Math.max(0, s.stamina / s.staminaMax);
    drawBottle(p, bottleTier(s.bottleLv), 30, y + 20, fr);
    const bx = 56;
    const bw = W - bx - 14;
    const low = fr < 0.25 && s.phase !== 'rest';
    const blink = low && Math.sin(this.time * 12) > 0;
    this.text('体力', bx, y + 6, 12, '#6a5444');
    this.text(s.phase === 'rest' ? 'おしまい' : `${Math.ceil(s.stamina)}`, W - 14, y + 6, 14, low ? '#d9534a' : INK, 'right');
    p.rect(bx, y + 16, bw, 20, { fill: '#e6dccb', lw: 2.2 }, 8);
    if (fr > 0) p.rect(bx, y + 16, bw * fr, 20, { fill: blink ? '#e07a5f' : '#c98b3a', lw: 2.2 }, 8);

    // 今日の目標（ゴール勾配）：きのうまでの最高、または岩盤
    let goal = '';
    let col = '#6a5444';
    if (s.phase === 'boss') {
      const prev = s.best === s.depth ? s.bestBossFrac : 0;
      goal = prev > 0 ? `岩盤　きのうは ${Math.round(prev * 100)}% まで削った` : '岩盤を 割れ！';
    } else if (s.best <= 0) goal = 'どこまで 掘れるか';
    else if (s.depth < s.best) goal = `きのうまでの最高まで あと ${smallMeters(s.best - s.depth)}`;
    else {
      goal = `記録更新中！ +${smallMeters(s.depth - s.best)}`;
      col = '#c0563a';
    }
    // はやおくり（M5.1）：まだ割っていない いちばん下の地層で。押すと、その日の残りを速回し（岩盤・かけら・大物が出たら止まる）
    const ffOn = !!this.ff || this.canFF();
    const gw = ffOn ? W - bx - 120 : W - bx - 14;
    this.text(goal, bx, y + 54, this.fitSize(goal, 15, gw), col);
    this.text(`今日 +${yen(s.todayEarned)}　出土品 ${s.todayItems}`, bx, y + 78, this.fitSize(`今日 +${yen(s.todayEarned)}　出土品 ${s.todayItems}`, 12, gw), '#8a6a4a');
    if (ffOn) {
      const fw = 100;
      const fx = W - 14 - fw;
      const fy = y + 46;
      const on = !!this.ff;
      p.rect(fx, fy, fw, 38, { fill: on ? '#e6dccb' : '#fff3d6', lw: 2.2 }, 10);
      this.text(on ? '■ とめる' : '▶▶ はやおくり', fx + fw / 2, fy + 14, on ? 14 : 13, INK, 'center');
      this.text(on ? `のこり ${Math.ceil(s.stamina)}秒` : 'きょうの のこり', fx + fw / 2, fy + 30, 9.5, '#8a6a4a', 'center');
      this.btns.push({ x: fx, y: fy, w: fw, h: 38, fn: () => (this.ff ? this.stopFF() : this.startFF()) });
    }
  }

  // ---- 縁側（その日の結果と、強化）
  // 上半分は夕方の庭（育った家と設備がいつも見える）。下は「穴の強化」3枚と「庭の設備」
  private drawShop() {
    if (isResting(this.s)) return this.drawEpilogue();
    const s = this.s;
    const p = this.pen;
    const c = this.ctx;
    const H = this.H;
    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, H);
    this.btns.push({ x: 0, y: 0, w: W, h: H, fn: () => {} });

    // ---- 夕方の庭
    const vh = Math.round(Math.max(150, Math.min(230, H * 0.27)));
    c.save();
    c.beginPath();
    c.rect(0, 0, W, vh);
    c.clip();
    const shk = this.gardenShake;
    if (shk > 0) c.translate(rnd(-1, 1) * shk * 5, rnd(-1, 1) * shk * 5);
    const sky = c.createLinearGradient(0, 0, 0, vh);
    sky.addColorStop(0, '#f4a96a');
    sky.addColorStop(1, '#fde2b8');
    c.fillStyle = sky;
    c.fillRect(-10, -10, W + 20, vh + 20);
    p.circle(300, vh - 40, 26, { fill: '#f6c35c', stroke: '#e8a93a', lw: 2 });
    const gy = vh - 18;
    c.fillStyle = STRATA[0].color;
    c.fillRect(-10, gy, W + 20, 40);
    p.rect(-10, gy - 6, W + 20, 10, { fill: '#7cc46a', lw: 2.2 }, 4);
    // 家が高くなったら、少し縮めて全部見せる
    // 設備は石油のやぐら（約150）が入る大きさ。家（塔は410）は それより小さくしてでも全部見せる（M5.1：家が塔になると、庭ぜんぶが縮んで設備が見えなかった）
    const sc = Math.min(1, (vh - 30) / 170);
    const hs = Math.min(1, (vh - 30) / (houseStage(s) >= 5 ? 410 : houseStage(s) >= 2 ? 262 : 170)) / sc;
    c.save();
    c.translate(0, gy);
    c.scale(sc, sc);
    c.translate(0, -gy);
    drawGarden(p, gy, { house: houseStage(s), garden: s.garden, t: this.time, bump: this.buildBump, houseScale: hs });
    drawHorita(p, 220, gy, { tier: toolLook(toolTier(s.toolLv)), swing: 0, t: this.time, squash: 0, evo: s.evo });
    if (s.pochiLv > 0) drawPochi(p, 262, gy, { t: this.time, digging: false, tier: pochiTier(s.pochiLv) });
    c.restore();
    this.nightPay(sc, gy);
    for (const q of this.shopParticles) {
      c.globalAlpha = Math.min(1, q.life / q.max + 0.2);
      c.fillStyle = q.col;
      c.beginPath();
      c.arc(q.x, q.y, q.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    c.restore();
    p.line(0, vh, W, vh, { lw: 3 });
    // 日付とお金
    this.text(`${dateOf(s.day)}の夕方`, 14, 18, 14, '#fff8e8', 'left', 'rgba(40,24,14,0.6)');
    // 庭のお金が まだ飛んできていない分は、あとから足して見せる
    const pending = this.night ? this.night.per.filter((q) => !q.done).reduce((a, q) => a + q.v, 0) : 0;
    const landing = this.night && this.night.per.some((q) => q.done) && this.night.t < 0.4 + this.night.per.length * 0.45 + 0.4;
    this.text(yen(s.money - pending), W - 14, 20 - (landing ? Math.abs(Math.sin(this.time * 14)) * 2 : 0), 22, landing ? '#fff3b0' : '#fff8e8', 'right', 'rgba(40,24,14,0.7)');
    // トシ子さんのひとこと（事実だけ）
    if (this.shopLine) {
      const lines = this.wrap(this.shopLine, 13, 200).slice(0, 2);
      const bw = Math.max(...lines.map((l) => this.measure(l, 13))) + 20;
      const bx = 96;
      const by = 36;
      p.rect(bx, by, bw, lines.length * 17 + 10, { fill: '#fffaf0', lw: 2 }, 9);
      p.poly([bx + 2, by + 12, bx - 10, by + 20, bx + 2, by + 22], { fill: '#fffaf0', lw: 2 });
      lines.forEach((ln, i) => this.text(ln, bx + 10, by + 5 + 17 * i + 9, 13));
      drawToshiko(p, 60, 62, { t: this.time, talking: false });
    }

    // ---- 今日の結果
    const r = s.last;
    let y = vh + 8;
    if (r) {
      this.text(meters(r.depth), 16, y + 18, 28, INK);
      const dx = 16 + this.measure(meters(r.depth), 28) + 8;
      if (r.newBest) {
        const gain = r.depth - r.prevBest;
        const label = r.prevBest <= 0 ? 'はじめての記録' : gain > 0.005 ? `記録更新 +${smallMeters(gain)}` : '岩盤の記録更新';
        const lw = this.measure(label, 12) + 18;
        const pop = 1 + 0.08 * Math.max(0, Math.sin(this.time * 5));
        c.save();
        c.translate(dx + lw / 2, y + 19);
        c.scale(pop, pop);
        p.rect(-lw / 2, -12, lw, 24, { fill: '#d9534a', lw: 2 }, 8);
        this.text(label, 0, 1, 12, '#fffaf0', 'center');
        c.restore();
      } else this.text(`最高 ${meters(s.best)}`, dx, y + 20, 13, '#8a6a4a');
      y += 38;
      if (r.bossK != null) {
        const b = STRATA[r.bossK].boss!;
        // 名前は（）を省いて、棒の左に収まる大きさで（M4 の岩盤は名前が長い）
        const short = b.name.replace(/（.*）/, '');
        this.text(short, 16, y + 7, this.fitSize(short, 12, 100), '#6a5444');
        const bx = 120;
        const bw = W - 60 - bx;
        p.rect(bx, y, bw, 13, { fill: '#e6dccb', lw: 2 }, 6);
        if (r.bossFrac > 0) p.rect(bx, y, bw * r.bossFrac, 13, { fill: '#9aa3a3', lw: 2 }, 6);
        this.text(`${Math.round(r.bossFrac * 100)}%`, W - 16, y + 7, 12, INK, 'right');
        y += 20;
      }
      // 強くなった実感：はじめて割った日と、今日の時刻をくらべる
      const lap = r.laps.length ? r.laps[r.laps.length - 1] : null;
      if (lap && lap.now < lap.first * 0.95) {
        this.text(`${STRATA[lap.k].boss!.name}まで　はじめて ${lap.first.toFixed(0)}秒 → 今日 ${lap.now.toFixed(1)}秒`, 16, y + 7, 12, '#c0563a');
        y += 18;
      }
      const resLine = `稼ぎ +${yen(r.earned)}${r.garden > 0 ? `　庭 +${yen(r.garden)}` : ''}${r.moon ? `　月 +${yen(r.moon)}` : ''}　出土品 ${r.items}${r.fresh ? `（新 ${r.fresh}）` : ''}`;
      this.text(resLine, 16, y + 7, this.fitSize(resLine, 12, W - 32), '#6a5444');
      y += 20;
    }

    // ---- 穴の強化（今すぐ深く）
    const bottomH = 70;
    // 庭の設備：まだ大きくできる設備のうち深いほう（いま効くもの）と、次に眠っている1つだけを札にする。ほかは1行にまとめる（押しても効かない札を並べない）
    let yard = this.yardCards();
    // M6.1：月に着いて 続けているときは「月の設備」の欄を出す（庭の設備は1段まで。入らなければ1行に）
    const moonOn = isDone(s) && s.going;
    const moonIds = moonOn ? MOON_IDS.filter((id) => s.moonLv[id] < BAL.moon.maxLv).sort((a, b) => moonCostOf(s, a) - moonCostOf(s, b)) : [];
    let moonRows = Math.min(2, Math.ceil(moonIds.length / 2));
    let yardShort = false;
    if (moonOn && yard.length > 2) {
      yard = yard.slice(0, 2);
      yardShort = true;
    }
    // 堀田さんの進化（M4.1）：第1章のあとから。月のあと、かけらが もうなければ（これで 完成）出さない
    const evoDone = s.kakera < BAL.evo.need && !Number.isFinite(kakeraDepth(s.kakeraGot));
    const evoOn = (s.cleared || s.kakeraGot > 0 || s.evo > 0) && !(moonOn && evoDone);
    const evoH = evoOn ? 58 : 0;
    const yardHOf = () => (yard.length ? Math.ceil(yard.length / 2) * 62 + (Math.ceil(yard.length / 2) - 1) * 8 : 0);
    const moonHOf = () => (moonOn ? 18 + 70 + moonRows * 70 : 0);
    const availOf = () => H - bottomH - y - 18 - 18 - yardHOf() - 16 - evoH - moonHOf();
    // 入らなければ、先に庭の設備を1行にし、それでも入らなければ 月の札を1段にする（月のあとは 月の設備が主役）
    if (moonOn && availOf() < 104 && yard.length) {
      yard = [];
      yardShort = true;
    }
    if (moonOn && availOf() < 104 && moonRows > 1) moonRows = 1;
    const avail = availOf();
    const ch = Math.max(104, Math.min(132, avail));
    this.text('穴の強化', 16, y + 8, 12, '#8a6a4a');
    y += 18;
    const gap = 8;
    const cw = (W - 32 - gap * 2) / 3;
    UPGRADE_KINDS.forEach((k, i) => this.drawUpgradeCard(k, 16 + i * (cw + gap), y, cw, ch));
    y += ch + 10;
    if (evoOn) {
      this.drawEvoCard(16, y, W - 32, 50);
      y += evoH;
    }

    // ---- 月の設備（M6.1。毎晩お金が入る。建てるほど 月の町が にぎやかになる）
    if (moonOn) {
      const inc = moonIncomeOf(s);
      const head = `月の設備（毎晩 お金が入る）${inc > 0 ? `　毎晩 +${yen(inc)}` : ''}`;
      this.text(head, 16, y + 8, this.fitSize(head, 12, W - 32), '#8a6a4a');
      y += 18;
      drawMoonTown(p, 16, y, W - 32, 62, { lv: s.moonLv, t: this.time, town: isMoonTown(s), bump: this.moonBump, maxLv: BAL.moon.maxLv });
      y += 70;
      const fw = (W - 32 - gap) / 2;
      moonIds.slice(0, moonRows * 2).forEach((id, i) => this.drawMoonCard(id, 16 + (i % 2) * (fw + gap), y + Math.floor(i / 2) * 70, fw, 62));
      y += moonRows * 70;
    }

    // ---- 庭の設備（毎晩お金が入る）
    const others = FACILITY_IDS.filter((id) => s.garden[id] > 0 && !yard.includes(id));
    const otherInc = others.reduce((a, id) => a + facilityIncome(id, s.garden[id]), 0);
    const otherTxt = others.length ? `　ほか${others.length}つ 毎晩 +${yen(otherInc)}` : '';
    if (!yard.length) {
      const g = yardShort ? `庭の設備：毎晩 +${yen(gardenIncome(s))}` : `庭の設備：ぜんぶ いっぱい（毎晩 +${yen(gardenIncome(s))}）`;
      if (gardenIncome(s) > 0 || !moonOn) this.text(g, 16, y + 8, 12, '#8a6a4a');
    }
    else {
      this.text(`庭の設備（毎晩 お金が入る）${otherTxt}`, 16, y + 8, this.fitSize(`庭の設備（毎晩 お金が入る）${otherTxt}`, 12, W - 32), '#8a6a4a');
      y += 18;
      const fw = (W - 32 - gap) / 2;
      yard.forEach((id, i) => this.drawFacilityCard(id, 16 + (i % 2) * (fw + gap), y + Math.floor(i / 2) * 70, fw, 62));
    }

    // ---- 下：図鑑と、次の日へ
    const by = H - bottomH + 4;
    const z = zukanCount(s.zukan);
    this.button(16, by, 104, 48, `図鑑 ${z.found}/${z.total}`, () => ((this.zukanPage = 99), (this.modal = 'zukan')), '#e6dccb', 13);
    this.button(130, by, W - 146, 48, 'あしたも 掘る', () => this.nextDay(), AMBER, 20);
    this.text(isDone(this.s) ? DAY.nightMoon : DAY.night, W / 2, by + 60, 10, '#8a7a6a', 'center');

    // 買ったときの数字（札から飛び出す）
    for (const q of this.shopPops) {
      c.globalAlpha = Math.min(1, (q.life / q.max) * 2);
      this.text(q.text, q.x, q.y, q.size, q.col, 'center', '#fffaf0');
    }
    c.globalAlpha = 1;
  }

  /** 夜の庭の稼ぎ：設備ごとに「+○円」が出て、お金がお金の数字へ飛んでいく。続くほど音が上がる */
  private nightPay(sc: number, gy: number) {
    const n = this.night;
    if (!n) return;
    n.per.forEach((q, i) => {
      if (q.done || n.t < 0.4 + i * 0.45) return;
      q.done = true;
      const x = FACILITY_X[q.id] * sc;
      const y = gy - 70 * sc;
      this.sfx.buy(i + 2);
      this.shopPops.push({ x, y, text: `+${yen(q.v)}`, life: 1.3, max: 1.3, col: '#5a8a3a', size: 16 });
      // お金の数字（右上）へ飛ぶ小判
      for (let j = 0; j < 10; j++) {
        const tx = W - 40 + rnd(-10, 10);
        const ty = 20;
        const tt = rnd(0.45, 0.7);
        this.shopParticles.push({ x: x + rnd(-10, 10), y: y + rnd(-6, 6), vx: (tx - x) / tt, vy: (ty - y) / tt - 250 * tt, life: tt, max: tt, col: pick([AMBER, '#fff3b0', '#e8c860']), r: rnd(2.5, 4) });
      }
    });
    if (n.t > 0.4 + n.per.length * 0.45 + 1.5) this.night = null;
  }

  /** 縁側の札の予想（強化のレベルが変わったときだけ計算しなおす） */
  private forecasts(): Record<'now' | UpgradeKind | 'evo', Forecast> {
    const s = this.s;
    const key = `${s.toolLv},${s.bottleLv},${s.pochiLv},${s.day},${s.evo}`;
    if (!this.fc || key !== this.fcKey) {
      this.fcKey = key;
      this.fc = { now: predictDay(s), tool: predictDay(s, 'tool'), bottle: predictDay(s, 'bottle'), pochi: predictDay(s, 'pochi'), evo: predictDay(s, 'evo') };
    }
    return this.fc;
  }

  /** 堀田さんの進化の札（M4.1）：光るかけら need 個 ＋ お金で、掘る力 ×mult */
  private drawEvoCard(x: number, y: number, w: number, h: number) {
    const s = this.s;
    const p = this.pen;
    const c = this.ctx;
    const need = BAL.evo.need;
    const ready = s.kakera >= need;
    const can = canEvolve(s);
    const flash = this.cardFlash.evo ?? 0;
    p.rect(x + 2, y + 3, w, h, { fill: 'rgba(59,42,32,0.2)', stroke: 'none' }, 10);
    p.rect(x, y, w, h, { fill: flash > 0.5 && Math.sin(this.time * 20) > 0 ? '#fff1c4' : ready ? '#eefaff' : '#fffaf0', lw: 2.2 }, 10);
    // かけら（そろったぶんは光る）
    for (let i = 0; i < need; i++) {
      const kx = x + 18 + i * 20;
      const ky = y + h / 2;
      const on = i < s.kakera;
      if (on && ready) p.circle(kx, ky, 11 + Math.sin(this.time * 3 + i) * 1.5, { fill: 'rgba(150,235,245,0.45)', stroke: 'none' });
      p.poly([kx, ky - 10, kx + 6, ky - 2, kx + 2, ky + 9, kx - 5, ky + 7, kx - 6, ky - 2], { fill: on ? '#9fe8f0' : '#ece3d2', lw: 1.8 });
    }
    if (s.kakera > need) this.text(`+${s.kakera - need}`, x + 18 + need * 20 - 6, y + h / 2, 11, '#3a9ab0');
    const tx = x + 18 + need * 20 + 6;
    const bw = 124;
    const maxT = x + w - bw - 12 - tx;
    // M6.1：月まで掘ると、光るかけらは もう埋まっていない（そろわないまま「つぎ ∞km」と出ていた）
    const noMore = !ready && !Number.isFinite(kakeraDepth(s.kakeraGot));
    const title = noMore ? `いまの堀田さん：${evoName(s.evo)}` : `進化：${evoName(s.evo + 1)}`;
    this.text(title, tx, y + 16, this.fitSize(title, 12.5, maxT), INK);
    let sub = noMore ? '光るかけらは、もう 埋まっていない' : `光るかけら ${Math.min(s.kakera, need)}/${need}　掘る力 ×${BAL.evo.mult}`;
    if (ready) sub = `あした ${fmtForecast(this.forecasts().evo)}`;
    this.text(sub, tx, y + 35, this.fitSize(sub, 11, maxT), ready ? '#c0563a' : '#8a6a4a');
    // ボタン（かけらがそろうまでは、次のかけらの深さ）
    const bx = x + w - bw - 8;
    const by = y + 9 - (can ? Math.abs(Math.sin(this.time * 6)) * 1.5 : 0);
    const bh = h - 18;
    if (ready) {
      const cost = evoCostOf(s);
      p.rect(bx, by, bw, bh, { fill: can ? AMBER : '#ece3d2', lw: 2 }, 8);
      if (!can) {
        const fr = Math.min(1, s.money / cost);
        if (fr > 0.02) p.rect(bx, by, bw * fr, bh, { fill: '#f7dca0', stroke: 'none' }, 8);
        p.rect(bx, by, bw, bh, { lw: 2 }, 8);
      }
      const label = `進化 ${yen(cost)}`;
      this.text(label, bx + bw / 2, by + bh / 2 + 1, this.fitSize(label, 12, bw - 10), can ? INK : '#8a7a6a', 'center');
      this.btns.push({ x, y, w, h, fn: () => this.tryEvolve(bx + bw / 2, y + 10) });
    } else {
      const label = noMore ? 'これで 完成' : `つぎ ${meters(kakeraDepth(s.kakeraGot))}`;
      this.text(label, bx + bw / 2, by + bh / 2 + 1, this.fitSize(label, 11, bw - 10), '#8a7a6a', 'center');
    }
    c.globalAlpha = 1;
  }

  private tryEvolve(x: number, y: number) {
    if (!evolve(this.s)) {
      this.cardFlash.evo = 0.3;
      this.sfx.blip();
      return;
    }
    this.shopPop(`掘る力 ×${BAL.evo.mult}`, x, y, '#c0563a');
    this.burstAt(x, y, 30);
    this.saveNow();
  }

  /**
   * 縁側に出す設備の札（最大4枚）：まだ大きくできる設備のうち深いほうから3つ（M5.1。深い設備ほど いま効く）と、次に眠っている1つ（「？」）
   * 次に眠っている物がなければ、大きくできる設備を4つまで
   */
  private yardCards(): FacilityId[] {
    const s = this.s;
    const next = FACILITY_IDS.find((id) => !s.found.includes(id));
    const open = FACILITY_IDS.filter((id) => s.found.includes(id) && s.garden[id] < BAL.garden.maxLv).reverse();
    const out = open.slice(0, next ? 3 : 4).reverse();
    if (next) out.push(next);
    return out;
  }

  private drawUpgradeCard(kind: UpgradeKind, x: number, y: number, w: number, h: number) {
    const s = this.s;
    const p = this.pen;
    const c = this.ctx;
    const unlocked = isUnlocked(s, kind);
    const flash = this.cardFlash[kind] ?? 0;
    // 買った瞬間に札がぴょんと跳ねる
    const punch = flash > 0 ? Math.sin(Math.min(1, (0.5 - Math.min(0.5, flash)) / 0.5) * Math.PI) * 0.08 : 0;
    c.save();
    c.translate(x + w / 2, y + h / 2);
    c.scale(1 + punch, 1 + punch);
    c.translate(-(x + w / 2), -(y + h / 2));
    p.rect(x + 2, y + 3, w, h, { fill: 'rgba(59,42,32,0.2)', stroke: 'none' }, 12);
    p.rect(x, y, w, h, { fill: !unlocked ? '#e2d6c0' : flash > 0.5 && Math.sin(this.time * 20) > 0 ? '#fff1c4' : '#fffaf0', lw: 2.4 }, 12);
    const ix = x + w / 2;
    const iy = y + 26;
    if (!unlocked) {
      this.text('？', ix, iy, 24, '#9a8a7a', 'center');
      this.text(UPGRADE_LABEL[kind], ix, y + 54, 14, '#9a8a7a', 'center');
      this.text(`最高 ${BAL.pochi.unlockDepth.toFixed(0)}m で`, ix, y + h - 24, 11, '#8a7a6a', 'center');
      c.restore();
      return;
    }
    const lv = levelOf(s, kind);
    let hint = '';
    if (kind === 'tool') {
      const t = toolTier(lv);
      drawTool(p, toolLook(t), ix - 14, iy + 6, t >= 5 ? 0.45 : 0.6);
      const rest = BAL.tool.tierEvery - (lv % BAL.tool.tierEvery);
      hint = rest <= 3 ? `あと${rest}で ${toolName(t + 1)}` : toolName(t);
    } else if (kind === 'bottle') {
      drawBottle(p, bottleTier(lv), ix, iy + 2, 1);
      hint = `${bottleName(bottleTier(lv))}　${bottleSecs(lv)}秒`;
    } else {
      c.save();
      c.translate(ix + 4, iy + 12);
      c.scale(-0.9, 0.9);
      drawPochi(p, 0, 0, { t: this.time, digging: lv > 0, tier: pochiTier(lv), speed: pochiPace(lv), over: pochiOver(lv) });
      c.restore();
      const rest = BAL.pochi.tierEvery - (lv % BAL.pochi.tierEvery);
      hint = lv > 0 && rest <= 3 ? `あと${rest}で 進化` : lv === 0 ? '見てるだけ' : pochiName(pochiTier(lv));
    }
    this.text(`${UPGRADE_LABEL[kind]} Lv${lv}`, ix, y + 52, 13, INK, 'center');
    const bh = 28;
    const btnTop = y + h - bh - 6;
    // 札の高さは画面で変わる（104〜132）。低い画面では説明の行を省いて、「あした」を優先する
    const showHint = btnTop - (y + 72) >= 14;
    if (showHint) this.text(hint, ix, y + 66, this.fitSize(hint, 9.5, w - 6), '#8a6a4a', 'center');
    const midY = ((showHint ? y + 72 : y + 59) + btnTop) / 2;
    // あした どこまで掘れそうか（比べられる単位で見せる：M3 のプレイテスト①）。札の幅に収まる大きさで1行に
    const fc = this.forecasts();
    const cost = costOf(s, kind);
    const can = canBuy(s, kind);
    if (isFinite(cost)) {
      const now = fc.now;
      const after = fc[kind];
      const gain = progress(after) - progress(now);
      const small = gain <= Math.max(0.01, progress(now) * 0.002);
      const str = `あした ${fmtForecast(after)}`;
      this.text(str, ix, midY, this.fitSize(str, 12, w - 8), small ? '#9a8a7a' : '#c0563a', 'center');
    } else this.text('MAX', ix, midY, 13, '#5a8a3a', 'center');
    // 買うボタン
    const bx = x + 6;
    const bw = w - 12;
    const by = y + h - bh - 6 - (can ? Math.abs(Math.sin(this.time * 6)) * 2 : 0);
    p.rect(bx, by, bw, bh, { fill: can ? AMBER : '#ece3d2', lw: 2 }, 9);
    if (!can) {
      const fr = isFinite(cost) ? Math.min(1, s.money / cost) : 0;
      if (fr > 0.02) p.rect(bx, by, bw * fr, bh, { fill: '#f7dca0', stroke: 'none' }, 9);
      p.rect(bx, by, bw, bh, { lw: 2 }, 9);
    }
    this.text(cost === 0 ? 'タダ' : isFinite(cost) ? yen(cost) : 'いっぱい', bx + bw / 2, by + bh / 2 + 1, cost === 0 ? 15 : 12, can ? INK : '#8a7a6a', 'center');
    c.restore();
    this.btns.push({ x, y, w, h, fn: () => this.tryBuy(kind, x + w / 2, y + 40) });
  }

  private drawFacilityCard(id: FacilityId, x: number, y: number, w: number, h: number) {
    const s = this.s;
    const p = this.pen;
    const c = this.ctx;
    const info = FACILITY_INFO[id];
    const found = s.found.includes(id);
    const lv = s.garden[id];
    const flash = this.cardFlash[id] ?? 0;
    const punch = flash > 0 ? Math.sin(Math.min(1, (0.5 - Math.min(0.5, flash)) / 0.5) * Math.PI) * 0.06 : 0;
    c.save();
    c.translate(x + w / 2, y + h / 2);
    c.scale(1 + punch, 1 + punch);
    c.translate(-(x + w / 2), -(y + h / 2));
    p.rect(x + 2, y + 3, w, h, { fill: 'rgba(59,42,32,0.2)', stroke: 'none' }, 10);
    p.rect(x, y, w, h, { fill: !found ? '#e2d6c0' : flash > 0.5 && Math.sin(this.time * 20) > 0 ? '#fff1c4' : lv > 0 ? '#f4fbe8' : '#fffaf0', lw: 2.2 }, 10);
    if (!found) {
      this.text('？', x + 22, y + h / 2, 22, '#9a8a7a', 'center');
      const d = facilityDepth(id);
      this.text(`${d < 10000 ? `${d}m` : `${(d / 1000).toLocaleString('ja-JP')}km`} に`, x + 44, y + 22, 13, '#8a7a6a');
      this.text(info.hint, x + 44, y + 42, 11, '#8a7a6a');
      c.restore();
      return;
    }
    const name = info.names[Math.min(info.names.length - 1, facilityTier(lv))];
    const nm = lv > 0 ? name : info.names[0];
    this.text(nm, x + 10, y + 15, this.fitSize(nm, 13, w - 52), INK);
    if (lv > 0) this.text(`Lv${lv}`, x + w - 8, y + 15, 10, '#8a6a4a', 'right');
    const cost = facilityCostOf(s, id);
    const full = !isFinite(cost);
    const gain = facilityIncome(id, lv + 1);
    this.text(full ? `毎晩 +${num(facilityIncome(id, lv))}` : lv > 0 ? `毎晩 +${num(facilityIncome(id, lv))} → ${num(gain)}` : `建てると 毎晩 +${num(gain)}`, x + 10, y + 32, 10.5, '#5a8a3a');
    const can = canBuild(s, id);
    const bx = x + 8;
    const bw = w - 16;
    const by = y + h - 22 - (can ? Math.abs(Math.sin(this.time * 6)) * 1.5 : 0);
    p.rect(bx, by, bw, 18, { fill: can ? '#9ccf7a' : '#ece3d2', lw: 1.8 }, 7);
    if (!can && !full) {
      const fr = Math.min(1, s.money / cost);
      if (fr > 0.02) p.rect(bx, by, bw * fr, 18, { fill: '#d8ecc4', stroke: 'none' }, 7);
      p.rect(bx, by, bw, 18, { lw: 1.8 }, 7);
    }
    this.text(full ? 'これ以上 大きくならない' : `${lv > 0 ? '大きくする' : '建てる'} ${yen(cost)}`, bx + bw / 2, by + 10, 11, can ? INK : '#8a7a6a', 'center');
    c.restore();
    this.btns.push({ x, y, w, h, fn: () => this.tryBuild(id, x + w / 2, y + 20) });
  }

  /** M6.1：月の設備の札 */
  private drawMoonCard(id: MoonId, x: number, y: number, w: number, h: number) {
    const s = this.s;
    const p = this.pen;
    const c = this.ctx;
    const info = MOON_INFO[id];
    const lv = s.moonLv[id];
    const max = BAL.moon.maxLv;
    const flash = this.cardFlash[id] ?? 0;
    const punch = flash > 0 ? Math.sin(Math.min(1, (0.5 - Math.min(0.5, flash)) / 0.5) * Math.PI) * 0.06 : 0;
    c.save();
    c.translate(x + w / 2, y + h / 2);
    c.scale(1 + punch, 1 + punch);
    c.translate(-(x + w / 2), -(y + h / 2));
    p.rect(x + 2, y + 3, w, h, { fill: 'rgba(59,42,32,0.2)', stroke: 'none' }, 10);
    p.rect(x, y, w, h, { fill: flash > 0.5 && Math.sin(this.time * 20) > 0 ? '#fff1c4' : lv > 0 ? '#eef3ff' : '#fffaf0', lw: 2.2 }, 10);
    const nm = info.names[Math.min(lv, info.names.length - 1)];
    this.text(nm, x + 10, y + 15, this.fitSize(nm, 13, w - 46), INK);
    this.text(`${lv}/${max}`, x + w - 8, y + 15, 10, '#4f6fa6', 'right');
    const now = moonIncome(id, lv);
    const next = moonIncome(id, lv + 1);
    const line = lv > 0 ? `毎晩 +${num(now)} → ${num(next)}` : `${info.sub}　毎晩 +${num(next)}`;
    this.text(line, x + 10, y + 32, this.fitSize(line, 10.5, w - 18), '#4f6fa6');
    const cost = moonCostOf(s, id);
    const can = canBuildMoon(s, id);
    const bx = x + 8;
    const bw = w - 16;
    const by = y + h - 22 - (can ? Math.abs(Math.sin(this.time * 6)) * 1.5 : 0);
    p.rect(bx, by, bw, 18, { fill: can ? '#9cc0ef' : '#ece3d2', lw: 1.8 }, 7);
    if (!can) {
      const fr = Math.min(1, s.money / cost);
      if (fr > 0.02) p.rect(bx, by, bw * fr, 18, { fill: '#d6e4f7', stroke: 'none' }, 7);
      p.rect(bx, by, bw, 18, { lw: 1.8 }, 7);
    }
    const label = `${lv > 0 ? '大きくする' : '月に 建てる'} ${yen(cost)}`;
    this.text(label, bx + bw / 2, by + 10, this.fitSize(label, 11, bw - 8), can ? INK : '#8a7a6a', 'center');
    c.restore();
    this.btns.push({ x, y, w, h, fn: () => this.tryBuildMoon(id, x + w / 2, y + 20) });
  }

  private tryBuildMoon(id: MoonId, x: number, y: number) {
    const s = this.s;
    const inc0 = moonIncome(id, s.moonLv[id]);
    if (!buildMoon(s, id)) {
      this.cardFlash[id] = 0.3;
      this.sfx.blip();
      return;
    }
    this.shopPop(`毎晩 +${num(moonIncome(id, s.moonLv[id]) - inc0)}`, x, y, '#4f6fa6');
    this.burstAt(x, y, 22);
    this.saveNow();
  }

  /** M6.1：月に 町が できた */
  private drawMoonTownCard() {
    const p = this.pen;
    this.dim(() => (this.modal = null));
    const y = this.H * 0.16;
    p.rect(20, y, W - 40, 380, { fill: PAPER, lw: 3 }, 16);
    this.text(MOON_TOWN.title, W / 2, y + 38, 24, INK, 'center');
    drawMoonTown(p, 32, y + 64, W - 64, 130, { lv: this.s.moonLv, t: this.time, town: true, maxLv: BAL.moon.maxLv });
    this.text(MOON_TOWN.sub, W / 2, y + 220, 13, '#6a5444', 'center');
    const lines = this.wrap(MOON_TOWN.line, 13, W - 90);
    lines.forEach((ln, i) => this.text(ln, W / 2, y + 252 + i * 20, 13, INK, 'center'));
    this.text(`毎晩 +${yen(moonIncomeOf(this.s))}`, W / 2, y + 300, 14, '#4f6fa6', 'center');
    this.button(W / 2 - 80, y + 320, 160, 44, 'とじる', () => (this.modal = null), AMBER, 17);
  }

  /** 札を押した（買えたら気持ちよく、買えなければ ぷるっと） */
  private tryBuy(kind: UpgradeKind, x: number, y: number) {
    const s = this.s;
    const before = { tool: toolPower(s.toolLv), bottle: bottleSecs(s.bottleLv), pochi: pochiDps(s.pochiLv) }[kind];
    if (!buy(s, kind)) {
      this.denied(kind);
      return;
    }
    const after = { tool: toolPower(s.toolLv), bottle: bottleSecs(s.bottleLv), pochi: pochiDps(s.pochiLv) }[kind];
    const txt = kind === 'bottle' ? `体力 +${after - before}秒` : before > 0 ? `力 ×${(after / before).toFixed(2)}` : 'いっしょに掘る！';
    this.shopPop(txt, x, y, '#c0563a');
    this.burstAt(x, y, 14);
  }

  private tryBuild(id: FacilityId, x: number, y: number) {
    const s = this.s;
    if (!s.found.includes(id)) return;
    const inc0 = facilityIncome(id, s.garden[id]);
    if (!build(s, id)) {
      this.denied(id);
      return;
    }
    this.shopPop(`毎晩 +${num(facilityIncome(id, s.garden[id]) - inc0)}`, x, y, '#5a8a3a');
    this.burstAt(x, y, 18);
  }

  private denied(key: UpgradeKind | FacilityId) {
    this.cardFlash[key] = 0.3;
    this.sfx.blip();
  }

  private shopPop(text: string, x: number, y: number, col: string) {
    this.shopPops.push({ x, y, text, life: 1, max: 1, col, size: 15 });
  }

  private burstAt(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++)
      this.uiParticles.push({ x, y, vx: rnd(-160, 160), vy: rnd(-260, -60), life: 0.7, max: 0.7, col: pick([AMBER, '#fff3b0', '#ffffff', '#e07a5f']), r: rnd(2, 4) });
  }

  /** エンディングの地球：日本の庭から、まっすぐ裏側まで 1本の穴。堀田さんは 裏側で 顔を出している */
  private drawEarthHole(cx: number, cy: number, r: number) {
    const p = this.pen;
    p.circle(cx, cy, r, { fill: '#6fa8dc', lw: 2.4 });
    p.poly([cx - 30, cy - 38, cx - 8, cy - 46, cx + 10, cy - 30, cx - 6, cy - 16, cx - 28, cy - 22], { fill: '#7cb36a', lw: 1.6 });
    p.poly([cx + 14, cy + 6, cx + 36, cy + 2, cx + 40, cy + 26, cx + 22, cy + 40, cx + 12, cy + 24], { fill: '#7cb36a', lw: 1.6 });
    p.circle(cx, cy, r * 0.28, { fill: '#f0a040', stroke: 'none' });
    const t = Math.min(1, this.time % 4);
    p.line(cx, cy - r, cx, cy - r + 2 * r * t, { stroke: '#3a2a1e', lw: 3 });
    p.circle(cx, cy - r, 3, { fill: '#d9534a', lw: 1.2 });
    this.text('日本', cx + 10, cy - r - 8, 11, '#6a5444');
    this.text('ブラジル', cx + 10, cy + r + 10, 11, '#6a5444');
    if (t >= 1) {
      // 裏側なので、さかさまに 顔を出している（本人は 気にしていない）
      const c = this.ctx;
      c.save();
      c.translate(cx, cy + r);
      c.rotate(Math.PI);
      c.scale(0.3, 0.3);
      drawHorita(p, 0, 0, { tier: toolLook(toolTier(this.s.toolLv)), swing: 0, t: this.time, squash: 0, evo: this.s.evo });
      c.restore();
    }
  }

  // ---- M6：月（宇宙の背景）とエンディング

  /** 月の絵。(cx, cy) 中心、半径 r。クレーターつき。うさぎの影は 大きいときだけ */
  private drawMoonDisk(cx: number, cy: number, r: number) {
    const p = this.pen;
    const c = this.ctx;
    const g = c.createRadialGradient(cx, cy, r * 0.8, cx, cy, r * 1.35);
    g.addColorStop(0, 'rgba(255,248,210,0.35)');
    g.addColorStop(1, 'rgba(255,248,210,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, r * 1.35, 0, Math.PI * 2);
    c.fill();
    p.circle(cx, cy, r, { fill: '#f3ecd2', stroke: '#d8cfae', lw: Math.max(1.5, r * 0.02) });
    const cr = [
      [-0.35, -0.3, 0.16],
      [0.3, -0.12, 0.11],
      [0.05, 0.35, 0.2],
      [-0.45, 0.25, 0.08],
      [0.5, 0.4, 0.07],
    ];
    for (const [dx, dy, rr] of cr) p.ellipse(cx + dx * r, cy + dy * r, rr * r, rr * r * 0.85, { fill: '#e2d9b8', stroke: 'none' });
  }

  /** 宇宙の地層の背景に、月（画面の下から のぞく）。地層の中で進むほど大きい（近いほど 速く大きくなる） */
  private drawMoonAhead(y0: number, y1: number) {
    const s = this.s;
    const L = this.L;
    const c = this.ctx;
    const sp = BAL.strata[LAST_BOSS];
    const f = Math.max(0, Math.min(1, (s.depth - sp.top) / (sp.bottom - sp.top)));
    const r = Math.min(320, 22 / (1 - 0.92 * f));
    c.save();
    c.beginPath();
    c.rect(0, y0, W, y1 - y0);
    c.clip();
    this.drawMoonDisk(199, L.sceneB + r * 0.3, r);
    c.restore();
  }

  /** 地球（エンディング・縁側の夜空）。日本のところに 小さな穴 */
  private drawEarthSmall(cx: number, cy: number, r: number) {
    const p = this.pen;
    p.circle(cx, cy, r, { fill: '#6fa8dc', lw: 2.4 });
    p.poly([cx - r * 0.6, cy - r * 0.7, cx - r * 0.15, cy - r * 0.9, cx + r * 0.2, cy - r * 0.6, cx - r * 0.1, cy - r * 0.3, cx - r * 0.55, cy - r * 0.4], { fill: '#7cb36a', lw: 1.6 });
    p.poly([cx + r * 0.3, cy + r * 0.1, cx + r * 0.7, cy + r * 0.05, cx + r * 0.75, cy + r * 0.5, cx + r * 0.4, cy + r * 0.75, cx + r * 0.25, cy + r * 0.45], { fill: '#7cb36a', lw: 1.6 });
    p.circle(cx - r * 0.2, cy + r * 0.3, r * 0.12, { fill: '#ffffff', stroke: 'none' });
    p.dot(cx + r * 0.05, cy + r * 0.92, 2.2, '#3a2a1e');
  }

  private openEnding() {
    this.modal = 'ending';
    this.endScene = 0;
    this.endT = 0;
    this.sfx.ending();
  }

  private nextScene() {
    const last = ENDING.scenes.length - 1;
    if (this.endScene >= last) return;
    this.endScene++;
    this.endT = 0;
    if (this.endScene === last) this.sfx.shutter();
    else if (this.endScene === 3) {
      this.sfx.item(3);
      this.sfx.sparkle();
    } else this.sfx.blip();
  }

  /** 「このまま 続ける」（M6.1）：縁側にもどる。次の日から いつもどおり掘れる */
  private goOn() {
    if (!keepGoing(this.s)) return;
    this.shopLine = ENDING.goOn;
    this.afterLine = '';
    this.sfx.tier();
    this.saveNow();
  }

  /** 「はじめから（2周目）」（M6.1）：2回押すと、図鑑と月に着いた回数を のこして 1日目から */
  private startRound() {
    if (this.time > this.confirmReset) {
      this.confirmReset = this.time + 3;
      return;
    }
    this.leaving = true;
    save(newRound(this.s));
    location.reload();
  }

  private closeEnding() {
    this.modal = null;
    this.afterLine = pick(ENDING.after);
  }

  /** 夜空の星（決まった位置。少しまたたく） */
  private stars(n: number, h: number, seed = 0) {
    const c = this.ctx;
    const p = this.pen;
    for (let i = 0; i < n; i++) {
      const tw = 0.5 + 0.5 * Math.sin(this.time * 2 + i * 1.7);
      c.globalAlpha = 0.35 + 0.65 * tw;
      p.circle(hash(i + seed) * W, hash(i + seed + 50) * h, 0.6 + hash(i + seed + 9) * 1.6, { fill: '#fff8e0', stroke: 'none' });
    }
    c.globalAlpha = 1;
  }

  /**
   * エンディング（M6）。月に着く → うさぎ → 月の犬 → ポチに友だち → 糸電話 → 記念写真
   * 押すと次の場面へ（6秒で 勝手に進む）。さいごは まとめと「おしまい」
   */
  private drawEnding() {
    const c = this.ctx;
    const p = this.pen;
    const H = this.H;
    const s = this.s;
    const n = this.endScene;
    const t = this.endT;
    const last = n === ENDING.scenes.length - 1;
    const sc = ENDING.scenes[n];
    this.btns.push({ x: 0, y: 0, w: W, h: H, fn: () => (this.endT > 0.5 ? this.nextScene() : undefined) });
    // 宇宙と地球
    c.fillStyle = '#10172f';
    c.fillRect(0, 0, W, H);
    this.stars(80, H * 0.62);
    const ex = 300;
    const ey = H * 0.17;
    this.drawEarthSmall(ex, ey, 38);
    const gy = H * (last ? 0.5 : 0.66);
    // 月の地面
    p.rect(-10, gy, W + 20, H - gy + 10, { fill: '#cfcbc0', lw: 3 });
    for (const [x, y, r] of [
      [40, 30, 22],
      [250, 70, 30],
      [340, 22, 14],
      [140, 110, 18],
      [70, 150, 26],
      [320, 160, 20],
    ])
      if (gy + y < H) p.ellipse(x, gy + y, r, r * 0.35, { fill: '#b9b4a6', lw: 1.6 });
    // 穴（地球から ここまで）
    const hx = 112;
    p.ellipse(hx, gy + 4, 30, 8, { fill: '#2a2520', lw: 2.5 });
    // 堀田さん：はじめの場面は 穴から出てくる
    const rise = n === 0 ? Math.max(0, 1 - t / 1.1) * 90 : 0;
    const big = (x: number, y: number, k: number, fn: () => void) => {
      c.save();
      c.translate(x, y);
      c.scale(k, k);
      fn();
      c.restore();
    };
    c.save();
    c.beginPath();
    c.rect(0, 0, W, gy + 5);
    c.clip();
    big(last ? 96 : hx, gy + rise, 1.3, () => drawHorita(p, 0, 0, { tier: toolLook(toolTier(s.toolLv)), swing: 0, t: this.time, squash: 0, evo: s.evo, space: true }));
    c.restore();
    // ポチと月の犬
    const pochiRise = n === 0 ? Math.max(0, 1 - Math.max(0, t - 0.9) / 0.9) * 60 : 0;
    let px = 62;
    let dx = 260;
    let pFace = 1;
    let dFace = 1;
    let pHop = 0;
    let dHop = 0;
    let wag = 0.2;
    if (n === 2) dx = 262 - Math.min(1, t / 1.2) * 36;
    if (n >= 3 && !last) {
      // 仲良くなる：近づいて、においをかいで、ぐるぐる走る（ハートが出る）
      const a = Math.min(1, t / 1.2);
      px = 62 + a * 96;
      dx = 226 - a * 30;
      wag = 1;
      if (n === 3 && t > 1.8) {
        const ang = (t - 1.8) * 3.2;
        px = 178 + Math.cos(ang) * 34;
        dx = 178 + Math.cos(ang + Math.PI) * 34;
        pFace = Math.sin(ang) > 0 ? -1 : 1;
        dFace = -pFace;
        pHop = Math.abs(Math.sin(ang * 2)) * 6;
        dHop = Math.abs(Math.cos(ang * 2)) * 6;
      }
      if (n === 4) {
        px = 158;
        dx = 196;
      }
    }
    if (last) {
      px = 150;
      dx = 196;
      wag = 1;
    }
    c.save();
    c.beginPath();
    c.rect(0, 0, W, gy + 5);
    c.clip();
    big(px, gy + pochiRise - pHop, 1.3, () => {
      c.scale(-pFace, 1);
      drawPochi(p, 0, 0, { t: this.time, digging: false, tier: pochiTier(s.pochiLv), space: true });
    });
    c.restore();
    if (n >= 2) big(dx, gy - dHop, 1.3, () => {
      c.scale(dFace, 1);
      drawMoonDog(p, 0, 0, { t: this.time, wag });
    });
    if (n >= 3 && !last) {
      // ハート
      for (let i = 0; i < 5; i++) {
        const ph = (this.time * 0.5 + i * 0.2) % 1;
        const hx2 = (px + dx) / 2 + Math.sin(i * 2.1 + ph * 6) * 18;
        const hy2 = gy - 40 - ph * 90;
        c.globalAlpha = 1 - ph;
        this.heart(hx2, hy2, 6 + i % 2 * 2);
      }
      c.globalAlpha = 1;
    }
    // 月のうさぎ（もちつき）：場面1で 手を止めて こっちを見る
    const pounding = n === 0 || (n === 1 && t < 1.0) || n >= 3;
    const pound = pounding ? 0.5 + 0.5 * Math.sin(this.time * 7) : 0;
    big(last ? 296 : 300, gy, 1.2, () => drawUsagi(p, 0, 0, { t: this.time, pound, look: n === 1 || n === 2 || last ? 1 : 0 }));
    // 糸電話（場面4）：地球の 日本のところから、堀田さんの 耳まで
    if (n === 4) {
      const a = Math.min(1, t / 1.2);
      const tx = hx + 4;
      const ty = gy - 80;
      const sx = ex + 2;
      const sy = ey + 36;
      p.line(sx, sy, sx + (tx - sx) * a, sy + (ty - sy) * a, { stroke: '#fff8e8', lw: 1.6, amp: 0.4 });
      if (a >= 1) {
        p.poly([tx - 2, ty - 8, tx + 12, ty - 10, tx + 10, ty + 6, tx, ty + 6], { fill: '#f4f1e8', lw: 1.8 });
        // トシ子さん（地球の となりに 小さな窓）
        p.circle(ex - 66, ey + 6, 26, { fill: '#d7f1fb', lw: 2.4 });
        c.save();
        c.beginPath();
        c.arc(ex - 66, ey + 6, 24, 0, Math.PI * 2);
        c.clip();
        drawToshiko(p, ex - 66, ey + 12, { t: this.time, talking: true });
        c.restore();
      }
    }
    // せりふ
    if (sc.hero && t > 1.0) this.drawBubble(16, gy - 172, 130, sc.hero, 14, (last ? 96 : hx) + 6, gy - 104);
    if (sc.who && t > (n === 4 ? 1.4 : 0.5)) {
      if (n === 4) this.drawBubble(40, ey + 44, 220, sc.who, 14, ex - 66, ey + 30);
      else if (n === 2) this.drawBubble(206, gy - 132, 70, sc.who, 15, dx - 14, gy - 40);
      else this.drawBubble(230, gy - 156, 120, sc.who, 14, 318, gy - 96);
    }
    // 見出し（字幕）
    if (!last) {
      const shown = sc.caption.slice(0, Math.floor(t * 14));
      p.rect(18, H * 0.04, W - 36, 44, { fill: 'rgba(251,243,224,0.94)', lw: 2.4 }, 12);
      this.text(shown, W / 2, H * 0.04 + 23, this.fitSize(sc.caption, 18, W - 60), INK, 'center');
      this.text(`${n + 1} / ${ENDING.scenes.length - 1}　押すと 次へ`, W - 22, H - 16, 11, '#8a8576', 'right');
      return;
    }
    // ---- さいご：記念写真とまとめ
    const flash = Math.max(0, 1 - t / 0.5);
    p.rect(10, 10, W - 20, gy + 20, { stroke: '#fffaf0', lw: 6 }, 4);
    this.text('おしまい', W / 2, H * 0.07, 34, '#fff8e8', 'center', 'rgba(16,23,47,0.9)');
    const rows = this.recordRows();
    const ty = gy + 40;
    p.rect(20, ty - 10, W - 40, rows.length * 28 + 20, { fill: 'rgba(251,243,224,0.95)', lw: 2.4 }, 12);
    rows.forEach(([k, v], i) => {
      this.text(k, 36, ty + 14 + i * 28, 13, '#6a5444');
      this.text(v, W - 36, ty + 14 + i * 28, this.fitSize(v, 15, 200), INK, 'right');
    });
    const by = Math.min(H - 64, ty + rows.length * 28 + 26);
    this.button(28, by, 140, 46, 'Xで 見せる', () => this.share(), '#e6dccb', 15);
    this.button(180, by, W - 208, 46, 'とじる', () => this.closeEnding(), AMBER, 18);
    if (flash > 0) {
      c.fillStyle = `rgba(255,255,255,${flash})`;
      c.fillRect(0, 0, W, H);
    }
  }

  private heart(x: number, y: number, r: number) {
    const p = this.pen;
    p.circle(x - r * 0.5, y, r * 0.6, { fill: '#f08aa0', stroke: 'none' });
    p.circle(x + r * 0.5, y, r * 0.6, { fill: '#f08aa0', stroke: 'none' });
    p.poly([x - r * 1.05, y + r * 0.15, x, y + r * 1.2, x + r * 1.05, y + r * 0.15], { fill: '#f08aa0', stroke: 'none' });
  }

  /**
   * エンディングのあとの縁側（M6）。掘るのは おしまい。夜の庭から、月と 穴がつながっているのが見える
   * 図鑑・もう一度エンディング・Xで見せる・はじめから（自分で押したときだけ）
   */
  /** 月に着いたときの記録（エンディングの写真の下と、おしまいの画面で使う） */
  private recordRows(): [string, string][] {
    const s = this.s;
    const z = zukanCount(s.zukan);
    const g = s.goal ?? { day: s.day, t: s.t };
    const hrs = Math.floor(g.t / 3600);
    const mins = Math.floor((g.t % 3600) / 60);
    return [
      ['かかった日数', `${g.day}日（${dateOf(g.day)}）`],
      ['掘った深さ', meters(BAL.strata[LAST_BOSS].bottom)],
      ['掘っていた時間', hrs > 0 ? `${hrs}時間${mins}分` : `${mins}分`],
      ['図鑑', `${z.found} / ${z.total} 種類`],
      ['いまの堀田さん', evoName(s.evo)],
      ...(s.moons > 1 ? [['月に 着いた回数', `${s.moons}回`] as [string, string]] : []),
    ];
  }

  private drawEpilogue() {
    const s = this.s;
    const p = this.pen;
    const c = this.ctx;
    const H = this.H;
    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, H);
    this.btns.push({ x: 0, y: 0, w: W, h: H, fn: () => {} });
    const vh = Math.round(Math.max(220, Math.min(300, H * 0.38)));
    c.save();
    c.beginPath();
    c.rect(0, 0, W, vh);
    c.clip();
    const sky = c.createLinearGradient(0, 0, 0, vh);
    sky.addColorStop(0, '#18224a');
    sky.addColorStop(1, '#3d4f86');
    c.fillStyle = sky;
    c.fillRect(0, 0, W, vh);
    this.stars(50, vh * 0.7, 300);
    const gy = vh - 18;
    // 月と、そこまで のびる 糸（穴は 月まで つながっている）
    this.drawMoonDisk(318, 58, 34);
    c.setLineDash([3, 5]);
    p.line(206, gy - 4, 300, 84, { stroke: 'rgba(255,248,232,0.7)', lw: 1.4, amp: 0.2 });
    c.setLineDash([]);
    c.fillStyle = STRATA[0].color;
    c.fillRect(-10, gy, W + 20, 40);
    p.rect(-10, gy - 6, W + 20, 10, { fill: '#5f9a52', lw: 2.2 }, 4);
    const sc = Math.min(1, (vh - 30) / 170);
    const hs = Math.min(1, (vh - 30) / (houseStage(s) >= 5 ? 410 : houseStage(s) >= 2 ? 262 : 170)) / sc;
    c.save();
    c.translate(0, gy);
    c.scale(sc, sc);
    c.translate(0, -gy);
    drawGarden(p, gy, { house: houseStage(s), garden: s.garden, t: this.time, houseScale: hs });
    c.restore();
    p.ellipse(206, gy + 2, 26, 6, { fill: '#2a2520', lw: 2 });
    drawHorita(p, 160, gy, { tier: toolLook(toolTier(s.toolLv)), swing: 0, t: this.time, squash: 0, evo: s.evo });
    // ポチと、遊びに来た月の犬（穴を通って）
    c.save();
    c.translate(244, gy);
    c.scale(-1, 1);
    drawPochi(p, 0, 0, { t: this.time, digging: false, tier: pochiTier(s.pochiLv) });
    c.restore();
    drawMoonDog(p, 286, gy, { t: this.time, wag: 1 });
    // 夜なので 少し暗く
    c.fillStyle = 'rgba(20,28,60,0.18)';
    c.fillRect(0, 0, W, vh);
    c.restore();
    p.line(0, vh, W, vh, { lw: 3 });
    this.text(`${dateOf(s.day)}の夜`, 14, 18, 14, '#fff8e8', 'left', 'rgba(16,23,47,0.6)');
    // トシ子さん
    if (this.afterLine) {
      const lines = this.wrap(this.afterLine, 13, 200).slice(0, 2);
      const bw = Math.max(...lines.map((l) => this.measure(l, 13))) + 20;
      p.rect(96, 36, bw, lines.length * 17 + 10, { fill: '#fffaf0', lw: 2 }, 9);
      p.poly([98, 48, 86, 56, 98, 58], { fill: '#fffaf0', lw: 2 });
      lines.forEach((ln, i) => this.text(ln, 106, 36 + 5 + 17 * i + 9, 13));
      drawToshiko(p, 60, 62, { t: this.time, talking: false });
    }
    let y = vh + 44;
    this.text('おしまい', W / 2, y, 34, INK, 'center');
    y += 34;
    this.text(`${s.goal?.day ?? s.day}日目に、月に 着いた`, W / 2, y, 15, '#6a5444', 'center');
    y += 22;
    this.text('穴は もう 埋められない（月に つながっているので）', W / 2, y, 11, '#8a7a6a', 'center');
    y += 24;
    // M6.1：図鑑が そろっていても いなくても、「続ける」か「はじめから（2周目）」かを選べる（ゴールは月のまま）
    const z = zukanCount(s.zukan);
    const bw = (W - 32 - 10) / 2;
    const left = z.total - z.found;
    this.button(16, y, bw, 58, '', () => this.goOn(), AMBER);
    this.text('このまま 続ける', 16 + bw / 2, y + 22, 17, INK, 'center');
    this.text(left > 0 ? `図鑑の のこり ${left}` : 'いつもの毎日に もどる', 16 + bw / 2, y + 43, 11, '#6a4a2a', 'center');
    const confirming = this.time < this.confirmReset;
    this.button(26 + bw, y, bw, 58, '', () => this.startRound(), confirming ? '#f08a6a' : '#e6dccb');
    this.text(confirming ? 'もう一回押すと' : 'はじめから', 26 + bw * 1.5, y + 22, confirming ? 14 : 17, INK, 'center');
    this.text(confirming ? '1日目から（図鑑は のこる）' : '図鑑は のこる', 26 + bw * 1.5, y + 43, 11, '#6a5444', 'center');
    y += 68;
    const sw = (W - 32 - 16) / 3;
    this.button(16, y, sw, 42, 'もう一度 見る', () => this.openEnding(), '#e6dccb', 13);
    this.button(24 + sw, y, sw, 42, `図鑑 ${z.found}/${z.total}`, () => ((this.zukanPage = 99), (this.modal = 'zukan')), '#e6dccb', 13);
    this.button(32 + sw * 2, y, sw, 42, 'Xで 見せる', () => this.share(), '#e6dccb', 13);
    y += 54;
    this.text('ゴールは 月のまま。どちらを選んでも、図鑑は のこります', W / 2, y, 10, '#8a7a6a', 'center');
    // 記録（画面に余白があるときだけ）
    const rows = this.recordRows();
    y += 22;
    if (y + rows.length * 26 + 24 < H) {
      p.rect(20, y, W - 40, rows.length * 26 + 18, { fill: '#fbf3e0', lw: 2 }, 12);
      rows.forEach(([k, v], i) => {
        this.text(k, 36, y + 22 + i * 26, 13, '#6a5444');
        this.text(v, W - 36, y + 22 + i * 26, this.fitSize(v, 14, 200), INK, 'right');
      });
    }
  }

  // ---- 区切りの岩盤を割ったとき（3枚目・6枚目・10枚目）
  private drawClearCard() {
    const s = this.s;
    const p = this.pen;
    this.dim(() => (this.modal = null));
    let y = this.H * (this.clearK === CHAPTER_BOSSES[CHAPTER_BOSSES.length - 1] ? 0.08 : 0.18);
    const ci = Math.max(0, CHAPTER_BOSSES.indexOf(this.clearK));
    const ch = DAY.chapters[ci];
    // M5：さいごの区切り（地球の裏側に貫通）だけ、地球の絵を足す（終わりの印象が全体の印象になる：ピーク・エンド）
    const ending = ci === CHAPTER_BOSSES.length - 1;
    const ey = ending ? 120 : 0;
    p.rect(24, y, W - 48, 320 + ey, { fill: PAPER, lw: 3 }, 16);
    this.text(ch.title, W / 2, y + 40, 24, INK, 'center');
    if (ending) this.drawEarthHole(W / 2, y + 120, 52);
    y += ey;
    const z = zukanCount(s.zukan);
    const rows = [
      ['かかった日数', `${s.day}日（${dateOf(s.day)}）`],
      ['掘っていた時間', clock(s.t)],
      ['図鑑', `${z.found} / ${z.total} 種類`],
    ];
    rows.forEach(([k, v], i) => {
      this.text(k, 52, y + 90 + i * 32, 15, '#6a5444');
      this.text(v, W - 52, y + 90 + i * 32, 16, INK, 'right');
    });
    this.text(ch.sub, W / 2, y + 200, 13, '#6a5444', 'center');
    this.text('記録は まだ のばせます', W / 2, y + 222, 11, '#8a7a6a', 'center');
    this.button(44, y + 250, 132, 44, 'Xで 見せる', () => this.share(), '#e6dccb', 15);
    this.button(188, y + 248, W - 232, 48, 'まだ 掘る', () => (this.modal = null), AMBER, 18);
  }

  /** クリアの記録を X などで見せる（豆腐と同じ作り） */
  private share() {
    const s = this.s;
    const z = zukanCount(s.zukan);
    // 公開先（GitHub Pages など）で開いているときは、遊べる場所の URL もつける（Claude の画面の中では URL が使えないのでつけない）
    const hosted = /^https?:$/.test(location.protocol) && !/claude|anthropic|usercontent|localhost/.test(location.hostname);
    const url = hosted ? `\n${location.origin}${location.pathname}` : '';
    const ch = DAY.chapters[Math.max(0, CHAPTER_BOSSES.indexOf(this.clearK))];
    // M6：月に着いたあとは、月の記録
    const what = isDone(s) ? ENDING.share : ch.share;
    const days = isDone(s) ? (s.goal?.day ?? s.day) : s.day;
    const text = `堀田さんは ${days}日かけて、${what}。理由は言わない。\n最高 ${meters(s.best)}・図鑑 ${z.found}/${z.total}\n#堀田さんちの穴${url}`;
    const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
    if (nav.share) nav.share({ text }).catch(() => {});
    else window.open('https://x.com/intent/post?text=' + encodeURIComponent(text), '_blank');
  }

  /** 画面を暗くして、どこを押しても下に通さない */
  private dim(close?: () => void) {
    const c = this.ctx;
    c.fillStyle = 'rgba(40,24,14,0.6)';
    c.fillRect(0, 0, W, this.H);
    this.btns.push({ x: 0, y: 0, w: W, h: this.H, fn: close ?? (() => {}) });
  }

  // ---- 図鑑（ユウタの標本箱）
  private drawZukanModal() {
    const s = this.s;
    const p = this.pen;
    this.dim(() => (this.modal = null));
    const top = 34;
    const bottom = this.H - 20;
    p.rect(14, top, W - 28, bottom - top, { fill: PAPER, lw: 3 }, 14);
    const z = zukanCount(s.zukan);
    this.text('ユウタの標本箱（図鑑）', W / 2, top + 26, 20, INK, 'center');
    this.text(`${z.found} / ${z.total} 種類　地層ごとに そろえると 土代が上がる`, W / 2, top + 50, 11, '#6a5444', 'center');
    // M5：地層が11になって1枚に入らないので、入るぶんずつ ページに分ける（まだ行っていない地層は ページに出さない）
    const hOf = (k: number) => 28 + Math.ceil(STRATA[k].items.length / 2) * 17 + 8;
    // 月に着いたら（最高記録が さいごの地層の底）、全部の地層
    const kb = stratumAt(s.best);
    const shown = kb < 0 ? STRATA.length : Math.max(1, Math.min(STRATA.length, kb + 1));
    const pages: number[][] = [[]];
    let acc = 0;
    for (let k = 0; k < shown; k++) {
      if (acc + hOf(k) > bottom - 64 - (top + 72) && pages[pages.length - 1].length) {
        pages.push([]);
        acc = 0;
      }
      pages[pages.length - 1].push(k);
      acc += hOf(k);
    }
    const pg = Math.min(this.zukanPage, pages.length - 1);
    let y = top + 72;
    pages[pg].forEach((k) => {
      const st = STRATA[k];
      const done = isSetComplete(s.zukan, k);
      const n = st.items.filter((it) => s.zukan[it.id]).length;
      p.rect(26, y, W - 52, 20, { fill: st.color, lw: 1.8 }, 6);
      this.text(`${st.name}　${n}/${st.items.length}`, 34, y + 10, 13, '#fffaf0', 'left', 'rgba(40,24,14,0.6)');
      this.text(done ? `そろった！ 土代×${BAL.zukan.setBonus}` : `そろうと 土代×${BAL.zukan.setBonus}（ずっと）`, W - 34, y + 10, 11, '#fffaf0', 'right', 'rgba(40,24,14,0.6)');
      y += 28;
      st.items.forEach((it, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const tx = 34 + col * ((W - 68) / 2);
        const ty = y + row * 17;
        const got = s.zukan[it.id];
        this.text(got ? it.name : '？？？', tx, ty, 12, got ? (it.rarity === 0 ? INK : RARITY_COLORS[it.rarity]) : '#b0a290');
        if (got && got > 1) this.text(`×${got}`, tx + (W - 68) / 2 - 10, ty, 10, '#a89a86', 'right');
      });
      y += Math.ceil(st.items.length / 2) * 17 + 8;
    });
    this.button(W / 2 - 70, bottom - 54, 140, 40, 'とじる', () => (this.modal = null), AMBER, 15);
    if (pages.length > 1) {
      this.text(`${pg + 1} / ${pages.length}`, W / 2, bottom - 64, 11, '#8a7a6a', 'center');
      if (pg > 0) this.button(28, bottom - 54, 80, 40, '◀ まえ', () => (this.zukanPage = pg - 1), '#e6dccb', 14);
      if (pg < pages.length - 1) this.button(W - 108, bottom - 54, 80, 40, 'つぎ ▶', () => (this.zukanPage = pg + 1), '#e6dccb', 14);
    }
  }

  private drawMenu() {
    const p = this.pen;
    const c = this.ctx;
    c.fillStyle = 'rgba(40,24,14,0.55)';
    c.fillRect(0, 0, W, this.H);
    this.btns.push({ x: 0, y: 0, w: W, h: this.H, fn: () => (this.menu = false) });
    // M6.1：月に着いたあと 続けているときは、エンディングを もう一度 見られる
    const moon = isDone(this.s) && this.s.going;
    const ex = moon ? 58 : 0;
    const y = this.H * 0.25;
    p.rect(40, y, W - 80, 250 + ex, { fill: PAPER, lw: 3 }, 16);
    this.text('メニュー', W / 2, y + 32, 20, INK, 'center');
    this.button(70, y + 58, W - 140, 46, this.sfx.muted ? '音を出す' : '音を消す', () => this.toggleMute(), '#e6dccb', 16);
    if (moon)
      this.button(70, y + 116, W - 140, 46, 'エンディングを 見る', () => {
        this.menu = false;
        this.openEnding();
      }, '#e6dccb', 16);
    const confirming = this.time < this.confirmReset;
    this.button(70, y + 116 + ex, W - 140, 46, confirming ? 'もう一回押すと 消えます' : 'はじめから', () => this.reset(), confirming ? '#f08a6a' : '#e6dccb', 16);
    this.button(70, y + 180 + ex, W - 140, 46, 'とじる', () => (this.menu = false), AMBER, 16);
  }
}

/** あしたの予想を、ひとことで（岩盤の前で止まるなら、削れる割合） */
function fmtForecast(f: Forecast): string {
  return f.bossK != null ? `${STRATA[f.bossK].boss!.name.replace(/（.*）/, '')} ${Math.round(f.frac * 100)}%` : `約 ${meters(f.depth)}`;
}

/** 予想の進み具合を1つの数に（岩盤を削る割合は、地層の長さの1割ぶんの深さとして数える。tools/bot.ts の progressOf と同じ） */
function progress(f: Forecast): number {
  return f.depth + (f.bossK != null ? f.frac * stratumSpan(f.bossK) * 0.1 : 0);
}

/**
 * ポチの足の速さ（1秒あたりの角度）。強いほど速い（M4 のプレイテストⒶ）。力は指数で伸びるので、対数にそろえる（ウェーバー＝フェヒナー）。
 * 目で追える速さ（約60 = 1秒に10回くらい）で止め、その先は土ぼこりと残像の量で見せる（同じところが速く点滅しないように）
 */
function pochiPace(lv: number): number {
  return lv <= 0 ? 0 : Math.min(60, 16 + 6 * Math.log2(pochiDps(lv) / pochiDps(1)));
}

/** 目で追える速さを越えたぶん（0〜）。土ぼこりと残像の量 */
function pochiOver(lv: number): number {
  return lv <= 0 ? 0 : Math.max(0, 16 + 6 * Math.log2(pochiDps(lv) / pochiDps(1)) - 60) / 6;
}

function fmtMult(m: number): string {
  return Number.isInteger(m) ? String(m) : m.toFixed(1);
}

function toolName(tier: number): string {
  const { i, extra } = namedTier(tier, BAL.tool.nameAt);
  return extra > 0 ? `${TOOL_NAMES[i]} 改${extra + 1}` : TOOL_NAMES[i];
}

/** 道具の見た目（名前のある道具の番号） */
const toolLook = (tier: number) => namedTier(tier, BAL.tool.nameAt).i;

function pochiName(tier: number): string {
  const { i, extra } = namedTier(tier, BAL.pochi.nameAt);
  return extra > 0 ? `${POCHI_NAMES[i]}+${extra}` : POCHI_NAMES[i];
}

function bottleName(tier: number): string {
  return tier < BOTTLE_NAMES.length ? BOTTLE_NAMES[tier] : `${BOTTLE_NAMES[BOTTLE_NAMES.length - 1]}+${tier - BOTTLE_NAMES.length + 1}`;
}
