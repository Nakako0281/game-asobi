// 効果音はすべて Web Audio で合成する（音声ファイルは使わない）
// 豆腐（games/02_tofu/src/audio.ts）の土台を使い回し、はにわ用の音を足した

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

  /** ことっ（はにわの1歩。土の器を床に置いたような音） */
  step(k: number) {
    const p = 1 + (Math.random() - 0.5) * 0.15;
    this.tone(420 * p, 0.05, 'triangle', 0.07 + k * 0.03, 0, 300 * p);
    this.burst(1600 * p, 3, 0.03, 0.08);
  }

  /** ずざっ（速いところから止まった） */
  skid(k: number) {
    this.burst(900, 0.6, 0.12 + k * 0.12, 0.12 + k * 0.12);
  }

  /** 「ん？」（ふり向く前ぶれ）。人の声のような、上がる2音 */
  cue(quick: boolean) {
    const v = quick ? 0.16 : 0.12;
    this.tone(196, 0.12, 'sawtooth', v * 0.35, 0, 185);
    this.tone(196, 0.1, 'sine', v);
    this.tone(262, 0.18, 'sine', v, 0.11, 294);
  }

  /** 2度見の2回目（「！？」） */
  cue2() {
    this.tone(330, 0.08, 'square', 0.06);
    this.tone(494, 0.12, 'square', 0.06, 0.07);
  }

  /** …気のせいか（前ぶれだけで、ふり向かなかった） */
  feint() {
    this.tone(262, 0.2, 'sine', 0.07, 0, 196);
  }

  /** くるっ（ふり向く） */
  turn() {
    this.burst(1400, 0.9, 0.14, 0.08);
  }

  /** カチッ（懐中電灯の光が当たる） */
  look() {
    this.tone(2400, 0.02, 'square', 0.05);
    this.tone(110, 0.25, 'sine', 0.05);
  }

  /** ぴたっ（ふり向く直前に止まれた） */
  pita(n: number) {
    const k = Math.pow(2, Math.min(n, 8) / 12);
    this.tone(1319 * k, 0.1, 'triangle', 0.09);
    this.tone(1976 * k, 0.16, 'sine', 0.06, 0.05);
  }

  /** ！（見つかった）。last：3回目 */
  caught(last: boolean) {
    this.tone(880, 0.1, 'square', 0.12);
    this.tone(1175, 0.18, 'square', 0.1, 0.06);
    this.burst(2500, 1, 0.1, 0.25);
    if (last) {
      this.tone(392, 0.3, 'sawtooth', 0.08, 0.25, 196);
      this.tone(330, 0.4, 'sawtooth', 0.08, 0.5, 147);
    }
  }

  /** 目をこする「…気のせいか」 */
  doubt() {
    this.tone(220, 0.25, 'sine', 0.06, 0, 247);
    this.tone(247, 0.3, 'sine', 0.05, 0.25, 196);
  }

  /** 新しい場所に出た（チャラン） */
  place(first: boolean) {
    const notes = first ? [523, 659, 784, 1047] : [523, 659, 784];
    notes.forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.08, i * 0.07));
  }

  /** 結果の道のりで、印が進む音 */
  tick(i: number) {
    this.tone(600 * Math.pow(1.06, i), 0.04, 'square', 0.05);
  }

  /** 結果が出た */
  result(good: boolean) {
    const notes = good ? [523, 659, 784, 1047] : [523, 659, 784];
    notes.forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.1, i * 0.08));
  }

  /** ふるさとの古墳に着いた（のぼっていく和音） */
  home() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.1, i * 0.1));
    [262, 392].forEach((f) => this.tone(f, 1.2, 'sine', 0.06, 0.5));
  }

  /** 夜が明けた（上がっていく、やわらかい音） */
  dawn() {
    [392, 494, 587, 784, 988].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.08, i * 0.12));
  }

  click() {
    this.tone(660, 0.05, 'square', 0.05);
  }
}
