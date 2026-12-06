// BGM。場所（食卓・台所・豆腐工場）ごとに1曲。音声ファイルは使わず、Web Audio で演奏する
// 決めごと（docs/playtest_log.md 2026-12-06）：
//   ・拍をはっきりさせない（打楽器なし、音の置き場所をずらす）。人は拍に手を合わせてしまうので、
//     不規則な攻撃のタイミングとけんかしないように（Repp 2005 感覚運動同期）
//   ・効果音（ヒュッ、当たる音）が聞こえるように小さく鳴らす
//   ・場所が変わったら、前の曲を下げながら次の曲を始める
import type { StageId } from './balance';
import type { Sfx } from './audio';

type Voice = 'pad' | 'bass' | 'box' | 'marimba' | 'bell' | 'steam';
interface Ev {
  /** 何拍目に鳴らすか（曲の頭が 0） */
  b: number;
  v: Voice;
  /** MIDI の音の高さ（60 = ド） */
  m: number;
  /** 長さ（拍） */
  d: number;
}
interface Song {
  bpm: number;
  beats: number;
  events: Ev[];
  /** 工場のうなり（ずっと鳴っている低い音） */
  hum?: number;
}

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** 和音を1小節ずつ並べる（ベース＋パッド） */
function chords(list: number[][], bassVol = true): Ev[] {
  const out: Ev[] = [];
  list.forEach((ch, i) => {
    if (bassVol) out.push({ b: i * 4, v: 'bass', m: ch[0], d: 4 });
    for (const m of ch.slice(1)) out.push({ b: i * 4, v: 'pad', m, d: 4 });
  });
  return out;
}

// 食卓：ハ長調、ゆっくり。オルゴールが、ところどころでぽつぽつ鳴る
const TABLE_CH = [
  [48, 60, 64, 67],
  [45, 57, 60, 64],
  [41, 57, 60, 65],
  [43, 59, 62, 67],
  [48, 60, 64, 67],
  [40, 59, 64, 67],
  [41, 60, 65, 69],
  [43, 59, 62, 65],
];
const TABLE_MEL: [number, number, number][] = [
  [1, 76, 1], [2.5, 79, 1.5], [4.5, 81, 1], [6, 76, 2], [8.5, 81, 1], [10, 84, 1.5], [12.5, 86, 1], [14, 83, 2],
  [17, 76, 1], [18.5, 74, 0.5], [19, 72, 1], [21, 79, 2], [22.5, 76, 1], [24.5, 81, 1], [26, 84, 1], [27, 81, 1],
  [28.5, 79, 1.5], [30, 74, 2],
];

// 台所：ヘ長調、少しせわしない。木琴の分散和音（3+3+2 のずれたリズムで、拍を立てない）
const KITCHEN_CH = [
  [41, 57, 60, 65],
  [38, 57, 62, 65],
  [46, 58, 62, 65],
  [48, 55, 60, 64],
  [41, 57, 60, 65],
  [45, 57, 60, 64],
  [46, 58, 62, 65],
  [48, 58, 60, 64],
];
function kitchenFigure(): Ev[] {
  const out: Ev[] = [];
  KITCHEN_CH.forEach((ch, i) => {
    const at = i % 2 ? [0.5, 1.25, 2, 3, 3.5] : [0, 0.75, 1.5, 2.5, 3];
    const idx = i % 2 ? [3, 2, 1, 2, 3] : [1, 2, 3, 2, 1];
    at.forEach((b, k) => out.push({ b: i * 4 + b, v: 'marimba', m: ch[idx[k]] + 12, d: 0.5 }));
  });
  return out;
}

// 豆腐工場：ニ短調、いちばん遅い。うなりと、金属の鐘、ときどき蒸気
const FACTORY_CH = [
  [38, 50, 53, 57],
  [34, 50, 53, 58],
  [36, 52, 55, 60],
  [33, 52, 57, 60],
  [38, 50, 53, 57],
  [34, 50, 53, 58],
  [31, 50, 55, 58],
  [33, 49, 52, 57],
];
const FACTORY_BELL: [number, number][] = [
  [2, 81], [7, 77], [11.5, 76], [14, 74], [18, 81], [21.5, 84], [25, 82], [29, 73],
];
const FACTORY_STEAM = [5.5, 13, 22.75, 30.25];

const SONGS: Record<StageId, Song> = {
  table: {
    bpm: 72,
    beats: 32,
    events: [...chords(TABLE_CH), ...TABLE_MEL.map(([b, m, d]) => ({ b, v: 'box' as Voice, m, d }))],
  },
  kitchen: { bpm: 88, beats: 32, events: [...chords(KITCHEN_CH), ...kitchenFigure()] },
  factory: {
    bpm: 60,
    beats: 32,
    hum: 38,
    events: [
      ...chords(FACTORY_CH, false),
      ...FACTORY_BELL.map(([b, m]) => ({ b, v: 'bell' as Voice, m, d: 3 })),
      ...FACTORY_STEAM.map((b) => ({ b, v: 'steam' as Voice, m: 0, d: 1.5 })),
    ],
  },
};
for (const s of Object.values(SONGS)) s.events.sort((a, b) => a.b - b.b);

/** 1曲ぶんの演奏（自分の音量つまみを持つ。止めるときは下げてから切る） */
class Track {
  readonly gain: GainNode;
  private next = 0;
  private loop = 0;
  private hum: { stop(): void } | null = null;
  constructor(
    private ctx: AudioContext,
    out: AudioNode,
    readonly song: Song,
    private noise: AudioBuffer,
    private t0: number,
  ) {
    this.gain = ctx.createGain();
    this.gain.gain.setValueAtTime(0.0001, t0);
    this.gain.gain.exponentialRampToValueAtTime(1, t0 + 1.5);
    this.gain.connect(out);
    if (song.hum) this.hum = this.startHum(song.hum);
  }

  /** いまから ahead 秒先までの音を予約する */
  schedule(ahead: number) {
    const spb = 60 / this.song.bpm;
    const now = this.ctx.currentTime;
    for (;;) {
      const e = this.song.events[this.next];
      const t = this.t0 + (this.loop * this.song.beats + e.b) * spb;
      if (t > now + ahead) break;
      // 裏に回っていた間の音は鳴らさない（戻ったときに一気に鳴らないように）
      if (t >= now - 0.05) this.play(e, t, e.d * spb);
      if (++this.next >= this.song.events.length) {
        this.next = 0;
        this.loop++;
      }
    }
  }

  stop(fade: number) {
    const now = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(Math.max(0.0001, this.gain.gain.value), now);
    this.gain.gain.exponentialRampToValueAtTime(0.0001, now + fade);
    const g = this.gain;
    const h = this.hum;
    setTimeout(() => {
      h?.stop();
      g.disconnect();
    }, fade * 1000 + 100);
  }

  private env(t: number, vol: number, attack: number, dur: number, release: number) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + Math.max(attack, dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
    g.connect(this.gain);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, end: number, to: AudioNode, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(to);
    o.start(t);
    o.stop(end);
  }

  private play(e: Ev, t: number, dur: number) {
    const f = mtof(e.m);
    switch (e.v) {
      case 'pad': {
        // やわらかい和音（ゆっくり立ち上がって、ゆっくり消える）
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1400;
        lp.connect(this.env(t, 0.035, 0.6, dur, 0.9));
        this.osc('triangle', f, t, t + dur + 1, lp, -5);
        this.osc('triangle', f, t, t + dur + 1, lp, 5);
        break;
      }
      case 'bass':
        this.osc('sine', f, t, t + dur + 0.6, this.env(t, 0.08, 0.15, dur, 0.5));
        break;
      case 'box': {
        // オルゴール（はじいて、すっと消える）
        this.osc('sine', f, t, t + 1.6, this.env(t, 0.06, 0.005, 0.01, 1.4));
        this.osc('sine', f * 4, t, t + 0.4, this.env(t, 0.012, 0.005, 0.01, 0.3));
        break;
      }
      case 'marimba':
        this.osc('sine', f, t, t + 0.6, this.env(t, 0.05, 0.004, 0.01, 0.45));
        this.osc('triangle', f * 2, t, t + 0.2, this.env(t, 0.012, 0.004, 0.01, 0.12));
        break;
      case 'bell':
        // 金属の鐘（倍音がずれている）
        this.osc('sine', f, t, t + 3, this.env(t, 0.045, 0.005, 0.01, 2.6));
        this.osc('sine', f * 2.76, t, t + 1.5, this.env(t, 0.015, 0.005, 0.01, 1.2));
        break;
      case 'steam': {
        // 蒸気（シュー）
        const s = this.ctx.createBufferSource();
        s.buffer = this.noise;
        s.loop = true;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 3000;
        s.connect(hp).connect(this.env(t, 0.025, 0.4, dur, 0.8));
        s.start(t);
        s.stop(t + dur + 1);
        break;
      }
    }
  }

  /** 工場のうなり：低いのこぎり波を、ゆっくり開け閉めするフィルターに通す */
  private startHum(m: number) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = mtof(m);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.09;
    const depth = c.createGain();
    depth.gain.value = 120;
    lfo.connect(depth).connect(lp.frequency);
    const g = c.createGain();
    g.gain.value = 0.03;
    o.connect(lp).connect(g).connect(this.gain);
    o.start();
    lfo.start();
    return {
      stop() {
        o.stop();
        lfo.stop();
      },
    };
  }
}

export class Music {
  private track: Track | null = null;
  private stage: StageId | null = null;
  private bus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer = 0;
  muted = false;

  constructor(private sfx: Sfx) {}

  /** その場所の曲にする（null で止める）。同じ曲なら何もしない */
  play(stage: StageId | null) {
    const ctx = this.sfx.context;
    const out = this.sfx.out;
    if (!ctx || !out) return;
    if (stage === this.stage && this.track) return;
    if (!this.bus) {
      this.bus = ctx.createGain();
      this.bus.gain.value = this.muted ? 0 : 0.6;
      this.bus.connect(out);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    this.track?.stop(1.2);
    this.track = null;
    this.stage = stage;
    if (stage) this.track = new Track(ctx, this.bus, SONGS[stage], this.noise!, ctx.currentTime + 0.1);
    if (!this.timer) this.timer = window.setInterval(() => this.track?.schedule(0.5), 120);
    this.track?.schedule(0.5);
  }

  setMuted(m: boolean) {
    this.muted = m;
    const ctx = this.sfx.context;
    if (ctx && this.bus) this.bus.gain.setTargetAtTime(m ? 0 : 0.6, ctx.currentTime, 0.1);
  }
}
