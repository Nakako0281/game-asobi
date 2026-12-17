// 効果音はすべて Web Audio で合成する（音声ファイルは使わない）

export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private cicada: { g: GainNode } | null = null;
  muted = false;
  private lastDig = 0;
  private lastItem = 0;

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
    this.startCicada();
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

  /** ザクッ。vol は音量の倍率 */
  dig(vol = 1) {
    const c = this.ctx;
    if (!c || c.currentTime - this.lastDig < 0.045) return;
    this.lastDig = c.currentTime;
    this.burst(700 + Math.random() * 500, 1.2, 0.09, 0.5 * vol);
    this.tone(110 + Math.random() * 30, 0.06, 'triangle', 0.25 * vol);
  }

  /** チャリン（出土品）。レアほど音が増える */
  item(rarity: number, vol = 1) {
    const c = this.ctx;
    if (!c) return;
    // ふつうの出土品が続けて出たときは、音を重ねすぎない
    if (rarity === 0 && vol < 1 && c.currentTime - this.lastItem < 0.12) return;
    this.lastItem = c.currentTime;
    const base = [880, 988, 1175, 1319][rarity];
    const n = 2 + rarity * 2;
    for (let i = 0; i < n; i++) this.tone(base * Math.pow(1.26, i % 4) * (i >= 4 ? 2 : 1), 0.18, 'square', 0.07 * vol, i * 0.07);
    if (rarity >= 2) for (let i = 0; i < 6; i++) this.tone(2600 + Math.random() * 1600, 0.12, 'sine', 0.05, 0.3 + i * 0.06);
  }

  /** キラッ（光る何かが出た） */
  sparkle() {
    for (let i = 0; i < 5; i++) this.tone(2000 + i * 400, 0.15, 'sine', 0.06, i * 0.05);
  }

  /** 強化。続けて買うと音が半音ずつ上がる（連続で買う気持ちよさ） */
  buy(streak = 0) {
    const k = Math.pow(2, Math.min(streak, 12) / 12);
    this.tone(523 * k, 0.08, 'square', 0.08);
    this.tone(784 * k, 0.12, 'square', 0.08, 0.06);
    this.tone(1047 * k, 0.1, 'sine', 0.05, 0.11);
  }

  /** 庭に設備が建った（トントン、カーン） */
  build() {
    [0, 0.11, 0.22].forEach((d) => this.burst(500, 2, 0.06, 0.4, d));
    [659, 880, 1319].forEach((f, i) => this.tone(f, 0.25, 'square', 0.08, 0.36 + i * 0.08));
  }

  /** 大物を掘り当てた（ドーン → きらきら） */
  discover() {
    this.tone(70, 0.6, 'sawtooth', 0.18, 0, 140);
    this.burst(300, 0.8, 0.5, 0.5);
    [784, 988, 1175, 1568, 1976].forEach((f, i) => this.tone(f, 0.3, 'square', 0.07, 0.45 + i * 0.08));
  }

  /** 1mごとの小さな「コッ」 */
  tick() {
    this.tone(1500, 0.03, 'sine', 0.04);
  }

  tier() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'square', 0.08, i * 0.09));
  }

  bossIntro() {
    this.tone(90, 0.5, 'sawtooth', 0.15, 0, 60);
    this.burst(200, 0.8, 0.4, 0.4);
  }

  bossHit() {
    const c = this.ctx;
    if (!c || c.currentTime - this.lastDig < 0.045) return;
    this.lastDig = c.currentTime;
    this.burst(1800 + Math.random() * 800, 3, 0.07, 0.35);
    this.tone(220 + Math.random() * 60, 0.05, 'square', 0.06);
  }

  win() {
    [392, 523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.25, 'square', 0.08, i * 0.1));
  }

  lose() {
    [392, 370, 349, 330].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.12, i * 0.22));
  }

  /** M6：エンディングの小さな曲（オルゴールのような三角波。5音音階で、作った短いもの） */
  ending() {
    const notes = [523, 587, 659, 784, 659, 587, 523, 440, 523, 587, 659, 587, 523];
    const lens = [1, 1, 1, 2, 1, 1, 2, 2, 1, 1, 1, 1, 3];
    let t = 0;
    notes.forEach((f, i) => {
      this.tone(f, 0.28 * lens[i] + 0.15, 'triangle', 0.09, t);
      this.tone(f / 2, 0.28 * lens[i] + 0.1, 'sine', 0.05, t);
      t += 0.26 * lens[i];
    });
  }

  /** M6：カメラ（記念写真）の音 */
  shutter() {
    this.burst(3000, 6, 0.04, 0.2);
    this.tone(1800, 0.04, 'square', 0.05, 0.06);
  }

  blip() {
    this.tone(1200 + Math.random() * 200, 0.03, 'square', 0.025);
  }

  /** セミの声（ノイズに細かいゆれをかける） */
  private startCicada() {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 5200;
    f.Q.value = 6;
    const am = c.createGain();
    am.gain.value = 0.5;
    const lfo = c.createOscillator();
    lfo.frequency.value = 38;
    const lfoG = c.createGain();
    lfoG.gain.value = 0.5;
    lfo.connect(lfoG).connect(am.gain);
    const swell = c.createOscillator();
    swell.frequency.value = 0.13;
    const swellG = c.createGain();
    swellG.gain.value = 0.012;
    const g = c.createGain();
    g.gain.value = 0.016;
    swell.connect(swellG).connect(g.gain);
    s.connect(f).connect(am).connect(g).connect(this.master);
    s.start();
    lfo.start();
    swell.start();
    this.cicada = { g };
  }

  /** 深く掘るほどセミが遠くなる */
  setDepth(depth: number) {
    if (!this.cicada || !this.ctx) return;
    const v = 0.016 * Math.max(0, 1 - depth / 40);
    this.cicada.g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.5);
  }
}
