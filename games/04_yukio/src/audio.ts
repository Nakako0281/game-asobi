// 効果音と BGM は、すべて Web Audio で合成する（音声ファイルは使わない）
// BGM（M0.2：奥さん 2026-12-13「BGM ちょっとほしい」）：場面ごとに曲を変える。遅れても曲は急かさない（損失の追い回しはしない）
// はにわ（games/03_haniwa/src/audio.ts）の土台を使い回し、雪とコンビニの音を足した

export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  muted = false;

  /** タップの中で呼ぶ（ブラウザは操作なしでは音を出させない） */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 画面が見えないあいだは音を止める（スマホでほかのアプリに切りかえたとき）
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend().catch(() => {});
      else this.ctx.resume().catch(() => {});
    });
    window.setInterval(() => this.schedule(), 90);
    this.music(this.want);
  }

  // ---------------------------------------------------------------- BGM

  private want: SongId | null = null;
  private song: SongId | null = null;
  private songGain: GainNode | null = null;
  private nextT = 0;
  private stepN = 0;

  /** 曲を変える（null で止める）。同じ曲なら何もしない */
  music(id: SongId | null) {
    this.want = id;
    const c = this.ctx;
    if (!c || id === this.song) return;
    if (this.songGain) {
      const g = this.songGain;
      g.gain.setTargetAtTime(0.0001, c.currentTime, 0.25);
      window.setTimeout(() => g.disconnect(), 1500);
    }
    this.song = id;
    this.songGain = null;
    if (!id) return;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.setTargetAtTime(SONGS[id].vol, c.currentTime + 0.1, 0.4);
    g.connect(this.master);
    this.songGain = g;
    this.nextT = c.currentTime + 0.15;
    this.stepN = 0;
  }

  /** 少し先まで音符を並べる（先読み） */
  private schedule() {
    const c = this.ctx;
    if (!c || !this.song || !this.songGain || c.state !== 'running') return;
    const sg = SONGS[this.song];
    const dt = 60 / sg.bpm / 2; // 8分音符
    while (this.nextT < c.currentTime + 0.35) {
      const i = this.stepN % sg.mel.length;
      const m = sg.mel[i];
      if (m !== null) this.note(m, this.nextT, dt * sg.melLen, sg.melType, 0.55);
      const b = sg.bass[i % sg.bass.length];
      if (b !== null) this.note(b, this.nextT, dt * 3.5, 'sine', 0.7);
      if (sg.tick && i % 2 === 1) this.hat(this.nextT);
      this.nextT += dt;
      this.stepN++;
    }
  }

  private note(midi: number, t: number, dur: number, type: OscillatorType, vol: number) {
    const c = this.ctx!;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.songGain!);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private hat(t: number) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = c.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    s.connect(f).connect(g).connect(this.songGain!);
    s.start(t, Math.random() * 0.5, 0.06);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, when = 0, slideTo?: number) {
    if (vol <= 0.0001) return;
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private burst(freq: number, q: number, dur: number, vol: number, when = 0) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 0.5, dur + 0.05);
  }

  /** ゾンデ棒を刺す（すっ）。手触りで音が変わる：何もない＝ずぼっ、屋根＝こつん、鉄＝かんっ、動物＝もふっ */
  probe(feel: string) {
    this.burst(2200, 1.2, 0.08, 0.06);
    if (feel === 'none') this.burst(500, 0.7, 0.18, 0.14, 0.05);
    else if (feel === 'metal') {
      this.tone(1760, 0.18, 'triangle', 0.08, 0.05);
      this.tone(2637, 0.12, 'sine', 0.04, 0.05);
    } else if (feel === 'soft') this.tone(180, 0.16, 'sine', 0.1, 0.05, 140);
    else if (feel === 'clay') this.tone(700, 0.07, 'triangle', 0.1, 0.05, 520);
    else {
      this.tone(330, 0.08, 'triangle', 0.12, 0.05, 260);
      this.burst(1200, 2, 0.04, 0.08, 0.05);
    }
  }

  /** ざくっ（掘る1かき）。k：速さ（0〜1） */
  dig(k: number) {
    const p = 1 + (Math.random() - 0.5) * 0.2;
    this.burst(700 * p, 0.8, 0.09 + k * 0.03, 0.1 + k * 0.05);
    this.burst(2600 * p, 1.5, 0.04, 0.05);
  }

  /** ぽん（何かを掘りあてた） */
  found(good: boolean) {
    this.tone(523, 0.1, 'triangle', 0.1);
    this.tone(good ? 784 : 659, 0.16, 'triangle', 0.1, 0.07);
  }

  /** なにもなかった */
  nothing() {
    this.tone(330, 0.15, 'sine', 0.06, 0, 262);
  }

  /** 自分の店を掘りあてた（架空のチャイム。実在の入店音は使わない） */
  store() {
    [659, 523, 784, 659, 1047].forEach((f, i) => this.tone(f, 0.28, 'sine', 0.09, i * 0.11));
  }

  /** 開店（シャッターが上がる → 明るい和音） */
  open() {
    for (let i = 0; i < 8; i++) this.burst(1800 + i * 120, 2, 0.05, 0.06, i * 0.045);
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.09, 0.42 + i * 0.06));
  }

  /** 6:00 を過ぎた（目覚まし） */
  late() {
    for (let i = 0; i < 6; i++) this.tone(i % 2 ? 1568 : 1319, 0.07, 'square', 0.05, i * 0.09);
  }

  /** 時計の秒（遅れているあいだ） */
  tick() {
    this.tone(1900, 0.02, 'square', 0.025);
  }

  /** 判子（どん） */
  stamp() {
    this.tone(90, 0.25, 'sine', 0.22, 0, 60);
    this.burst(400, 0.6, 0.12, 0.2);
  }

  /** 前の晩（やわらかい2音） */
  night() {
    this.tone(392, 0.4, 'sine', 0.06);
    this.tone(523, 0.6, 'sine', 0.05, 0.2);
  }

  /** クビ（下がっていく） */
  kubi() {
    [392, 349, 311, 262].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.08, i * 0.22));
  }

  /** 春（のぼっていく） */
  spring() {
    [523, 587, 659, 784, 880, 1047].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.08, i * 0.09));
  }

  click() {
    this.tone(660, 0.05, 'square', 0.05);
  }

  /** ちゃりん（道具を買った・お給料） */
  coin() {
    this.tone(1319, 0.08, 'square', 0.035);
    this.tone(1976, 0.25, 'triangle', 0.06, 0.07);
  }

  /** 社員が来た（ぱっ） */
  hello() {
    [523, 659, 784].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.08, i * 0.07));
  }
}

// ---------------------------------------------------------------- 曲（MIDI の音の高さ。null は休み。1つが8分音符）

export type SongId = 'night' | 'morning' | 'spring';
interface Song {
  bpm: number;
  vol: number;
  /** メロディ（オルゴールのような音）と、その長さ（8分音符いくつ分） */
  mel: (number | null)[];
  melType: OscillatorType;
  melLen: number;
  /** ベース（長さは mel と同じか、その約数） */
  bass: (number | null)[];
  /** 裏拍の小さなシャカ */
  tick: boolean;
}
const _ = null;
const SONGS: Record<SongId, Song> = {
  // 夜とタイトル：しんしんと降る雪。ゆっくりのオルゴール（ラ・ド・レ・ミ・ソ）
  night: {
    bpm: 76,
    vol: 0.09,
    melType: 'triangle',
    melLen: 2.2,
    mel: [
      76, _, 72, _, 74, _, _, _, 76, _, 79, _, 76, _, _, _,
      74, _, 72, _, 69, _, _, _, 72, _, 74, _, 72, _, _, _,
      76, _, 72, _, 74, _, _, _, 79, _, 81, _, 79, _, 76, _,
      74, _, 76, _, 72, _, _, _, 69, _, _, _, _, _, _, _,
    ],
    bass: [45, _, _, _, 52, _, _, _, 41, _, _, _, 48, _, _, _, 48, _, _, _, 43, _, _, _, 45, _, _, _, 52, _, _, _],
    tick: false,
  },
  // 朝：雪をこいで店を探す。少し前に進む感じ（急かしすぎない）
  morning: {
    bpm: 128,
    vol: 0.07,
    melType: 'triangle',
    melLen: 1.4,
    mel: [
      69, _, 72, 74, 76, _, 74, _, 72, _, 69, _, 72, _, _, _,
      67, _, 69, 72, 74, _, 72, _, 69, _, 67, _, 69, _, _, _,
      69, _, 72, 74, 76, _, 79, _, 81, _, 79, _, 76, _, 74, _,
      72, _, 74, _, 76, _, 72, _, 69, _, _, _, _, _, _, _,
    ],
    bass: [45, _, 57, _, 45, _, 57, _, 41, _, 53, _, 41, _, 53, _, 43, _, 55, _, 43, _, 55, _, 45, _, 57, _, 45, _, 57, _],
    tick: true,
  },
  // 春：桜。明るい長調（ド・レ・ミ・ソ・ラ）
  spring: {
    bpm: 96,
    vol: 0.09,
    melType: 'sine',
    melLen: 2,
    mel: [
      72, _, 76, _, 79, _, 81, _, 79, _, 76, _, 74, _, _, _,
      72, _, 74, _, 76, _, 79, _, 76, _, 74, _, 72, _, _, _,
      81, _, 79, _, 76, _, 79, _, 84, _, 81, _, 79, _, 76, _,
      74, _, 76, _, 74, _, 72, _, 72, _, _, _, _, _, _, _,
    ],
    bass: [48, _, _, _, 55, _, _, _, 53, _, _, _, 48, _, _, _, 45, _, _, _, 52, _, _, _, 43, _, _, _, 55, _, _, _],
    tick: false,
  },
};
