// 効果音はすべて Web Audio で合成する（音声ファイルは使わない）
// 1本目（archive/01_horita-ana/src/audio.ts）の土台を使い回し、豆腐用の音を足した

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

  /** BGM（music.ts）が同じ音の出口を使うため。全体の「音 OFF」で BGM も止まる */
  get context(): AudioContext | null {
    return this.ctx;
  }
  get out(): GainNode | null {
    return this.ctx ? this.master : null;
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

  /** ぎゅっ（ふんばる）。効かなかった押しは、力の抜けた音 */
  brace(ok: boolean) {
    if (ok) {
      this.tone(180, 0.09, 'sine', 0.22, 0, 120);
      this.burst(400, 2, 0.06, 0.12);
    } else this.tone(150, 0.12, 'triangle', 0.08, 0, 90);
  }

  /** ふりかぶった（ヒュッ） */
  whoosh(dur: number) {
    this.burst(1800, 0.8, Math.min(0.5, dur * 0.6), 0.06);
  }

  /** 当たった。just は高く澄んだ音、miss はつぶれた音。水しぶきも */
  hit(q: 'just' | 'good' | 'miss', pitch = 1) {
    if (q === 'just') {
      this.tone(1568 * pitch, 0.18, 'triangle', 0.16);
      this.tone(2349 * pitch, 0.22, 'sine', 0.08, 0.03);
      this.burst(3000, 1.5, 0.12, 0.18);
      this.tone(90, 0.12, 'sine', 0.3, 0, 60);
    } else if (q === 'good') {
      this.tone(880 * pitch, 0.12, 'triangle', 0.1);
      this.burst(1500, 1.2, 0.1, 0.22);
      this.tone(100, 0.1, 'sine', 0.25, 0, 70);
    } else {
      this.burst(500, 0.7, 0.18, 0.4);
      this.tone(140, 0.2, 'sawtooth', 0.08, 0, 60);
    }
  }

  /** ポキッ（相手が折れた） */
  snap() {
    this.burst(2500, 3, 0.05, 0.5);
    this.burst(1200, 2, 0.08, 0.35, 0.04);
    this.tone(220, 0.08, 'square', 0.08, 0.02, 110);
    for (let i = 0; i < 4; i++) this.tone(1047 * Math.pow(1.26, i), 0.12, 'square', 0.06, 0.12 + i * 0.06);
  }

  /** 硬度表の物を越えた（キラン） */
  pass() {
    for (let i = 0; i < 3; i++) this.tone(1760 * Math.pow(1.335, i), 0.14, 'sine', 0.07, i * 0.05);
  }

  /** 崩れた（くしゃっ、と下がっていく） */
  crumble() {
    this.burst(600, 0.6, 0.4, 0.4);
    this.tone(330, 0.6, 'triangle', 0.12, 0.05, 110);
  }

  /** 硬度計の針が上がっていく音（目盛りごと） */
  tick(i: number) {
    this.tone(600 * Math.pow(1.06, i), 0.04, 'square', 0.05);
  }

  /** 結果が出た（チャン） */
  result(good: boolean) {
    const notes = good ? [523, 659, 784, 1047] : [523, 659, 784];
    notes.forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.1, i * 0.08));
  }

  /** 強化。続けて買うと音が半音ずつ上がる */
  buy(streak = 0) {
    const k = Math.pow(2, Math.min(streak, 12) / 12);
    this.tone(523 * k, 0.08, 'square', 0.08);
    this.tone(784 * k, 0.12, 'square', 0.08, 0.06);
    this.tone(1047 * k, 0.1, 'sine', 0.05, 0.11);
  }

  deny() {
    this.tone(200, 0.12, 'square', 0.06);
  }
}
