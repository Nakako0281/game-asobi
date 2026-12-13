// 効果音はすべて Web Audio で合成する（音声ファイルは使わない）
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
}
