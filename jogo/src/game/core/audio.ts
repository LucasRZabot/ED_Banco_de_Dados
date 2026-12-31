import type { WeaponType } from "../classes/types";

const MASTER_GAIN = 0.22;
const MAX_VOICES = 8;
const NOISE_SECONDS = 0.28;

type WindowWithWebkit = Window & { webkitAudioContext?: typeof AudioContext };

/**
 * Procedural SFX via the Web Audio API. No files, one shared noise buffer, and a hard cap on
 * simultaneous voices so phones stay cheap. The context is created only after a user gesture.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted = false;
  private voices = 0;

  /** Resume or create the AudioContext. Must run inside a click/touch/key gesture the first time. */
  unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, this.ctx.currentTime, 0.02);
    }
  }

  attack(weaponType: WeaponType) {
    this.unlock();
    if (!this.ready()) return;
    if (weaponType === "bow") this.playBow();
    else if (weaponType === "staff") this.playStaff();
    else this.playMelee(weaponType);
  }

  hit(isCrit: boolean) {
    this.unlock();
    if (!this.ready()) return;
    const t = this.now();
    this.noiseBurst(t, 0.055, 0.55, 900, 280, "lowpass");
    this.tone(t, 0.07, 140, 70, "sine", 0.45);
    if (isCrit) {
      this.tone(t, 0.11, 1760, 2100, "triangle", 0.28);
      this.tone(t + 0.02, 0.09, 2640, 3200, "sine", 0.16);
    }
  }

  jump() {
    this.unlock();
    if (!this.ready()) return;
    const t = this.now();
    this.noiseBurst(t, 0.1, 0.38, 700, 1600, "bandpass");
    this.tone(t, 0.09, 220, 340, "sine", 0.18);
  }

  roll() {
    this.unlock();
    if (!this.ready()) return;
    const t = this.now();
    this.noiseBurst(t, 0.14, 0.42, 520, 180, "bandpass");
    this.tone(t, 0.12, 160, 90, "triangle", 0.16);
  }

  coin() {
    this.unlock();
    if (!this.ready()) return;
    const t = this.now();
    this.tone(t, 0.07, 2093, 2093, "sine", 0.22);
    this.tone(t + 0.035, 0.09, 2637, 2790, "sine", 0.18);
    this.tone(t + 0.07, 0.08, 3136, 3320, "triangle", 0.1);
  }

  potion() {
    this.unlock();
    if (!this.ready()) return;
    const t = this.now();
    this.tone(t, 0.08, 280, 420, "sine", 0.22);
    this.tone(t + 0.07, 0.08, 360, 540, "sine", 0.2);
    this.tone(t + 0.14, 0.1, 480, 720, "triangle", 0.16);
  }

  levelUp() {
    this.arpeggio([523.25, 659.25, 783.99, 1046.5], 0.085, 0.2);
  }

  questComplete() {
    this.arpeggio([392.0, 523.25, 659.25, 783.99], 0.09, 0.18);
  }

  playerHurt() {
    this.unlock();
    if (!this.ready()) return;
    const t = this.now();
    this.tone(t, 0.14, 118, 72, "sine", 0.5);
    this.tone(t, 0.1, 90, 60, "triangle", 0.22);
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === "undefined") return null;
    const Ctor = window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : MASTER_GAIN;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    this.noise = this.makeNoise(ctx);
    return ctx;
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * NOISE_SECONDS);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private ready(): boolean {
    if (this.muted) return false;
    const ctx = this.ctx;
    return ctx !== null && ctx.state === "running" && this.voices < MAX_VOICES;
  }

  private now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private playMelee(weaponType: WeaponType) {
    const t = this.now();
    const bright = weaponType === "daggers" || weaponType === "fists";
    this.noiseBurst(t, bright ? 0.09 : 0.12, 0.4, bright ? 2400 : 1800, bright ? 900 : 500, "bandpass");
    this.tone(t, bright ? 0.06 : 0.08, bright ? 2480 : 1960, bright ? 1800 : 1200, "triangle", 0.14);
  }

  private playBow() {
    const t = this.now();
    this.tone(t, 0.1, 440, 180, "triangle", 0.32);
    this.noiseBurst(t, 0.03, 0.22, 1800, 900, "highpass");
  }

  private playStaff() {
    const t = this.now();
    this.tone(t, 0.16, 320, 640, "sine", 0.28);
    this.tone(t + 0.02, 0.14, 640, 960, "sine", 0.12);
    this.noiseBurst(t, 0.12, 0.12, 1200, 2400, "bandpass");
  }

  private arpeggio(freqs: number[], step: number, peak: number) {
    this.unlock();
    if (!this.ready()) return;
    const t = this.now();
    for (let i = 0; i < freqs.length; i++) {
      this.tone(t + i * step, 0.16, freqs[i], freqs[i], "triangle", peak);
    }
  }

  private tone(start: number, dur: number, freq: number, freqEnd: number, type: OscillatorType, peak: number) {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    if (this.voices >= MAX_VOICES) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + dur);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(master);
    this.track(osc);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  private noiseBurst(
    start: number,
    dur: number,
    peak: number,
    freq: number,
    freqEnd: number,
    type: BiquadFilterType,
  ) {
    const ctx = this.ctx;
    const master = this.master;
    const noise = this.noise;
    if (!ctx || !master || !noise) return;
    if (this.voices >= MAX_VOICES) return;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = noise;
    filter.type = type;
    filter.frequency.setValueAtTime(freq, start);
    if (freqEnd !== freq) filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + dur);
    filter.Q.value = type === "bandpass" ? 1.4 : 0.7;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    this.track(src);
    src.start(start);
    src.stop(start + dur + 0.02);
  }

  private track(node: AudioScheduledSourceNode) {
    this.voices++;
    node.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
      node.disconnect();
    };
  }
}
