import type { PaletteId } from './palettes';
import type { ViewId } from './scene/Stage';

export const PALETTE_BPM: Record<PaletteId, number> = { cobalt: 108, jade: 96, acid: 118 };

const VIEW_CUTOFF: Record<ViewId, number> = { watch: 18000, works: 5600, about: 420 };
const COBALT_CHORDS = [[146.83, 220, 261.63, 329.63], [116.54, 174.61, 220, 293.66], [130.81, 196, 220, 293.66], [110, 164.81, 196, 261.63]];
const COBALT_BELL = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
const JADE_CHORDS = [[92.5, 185, 220, 277.18], [73.42, 146.83, 220, 277.18], [123.47, 185, 246.94, 293.66], [69.3, 138.59, 207.65, 246.94]];
const JADE_BELL = [369.99, 554.37, 659.25, 739.99, 880, 1108.73];
const ACID_BASS = [82.41, 82.41, 87.31, 82.41, 98, 82.41, 110, 87.31, 82.41, 123.47, 110, 98, 87.31, 82.41, 130.81, 110];
const ACID_ARP = [329.63, 349.23, 392, 440, 493.88, 523.25, 659.25];
const ARM_SCALE = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
const PALETTE_CHORD: Record<PaletteId, number[]> = { cobalt: [587.33, 880, 1318.51], jade: [369.99, 554.37, 880], acid: [329.63, 493.88, 698.46] };

export class ShrineAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private viewFilter: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private timer: number | null = null;
  private step = 0;
  private nextNoteTime = 0;
  private enabled = false;
  private view: ViewId = 'watch';
  private palette: PaletteId = 'cobalt';

  private ensureGraph(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (!window.AudioContext) return null;
    const ctx = new window.AudioContext();
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    Object.assign(comp.threshold, { value: -14 });
    Object.assign(comp.knee, { value: 18 });
    Object.assign(comp.ratio, { value: 6 });
    comp.attack.value = 0.006;
    comp.release.value = 0.16;
    comp.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(comp);

    const viewFilter = ctx.createBiquadFilter();
    viewFilter.type = 'lowpass';
    viewFilter.frequency.value = VIEW_CUTOFF[this.view];
    viewFilter.Q.value = 0.85;
    viewFilter.connect(master);

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.92;
    sfxBus.connect(master);

    // Stereo ping-pong architectural delay (0.375s L / 0.50s R, warm 3.2kHz damping, fb 0.34)
    const delaySend = ctx.createGain();
    delaySend.gain.value = 0.36;
    const delayL = ctx.createDelay(1), delayR = ctx.createDelay(1);
    delayL.delayTime.value = 0.375;
    delayR.delayTime.value = 0.5;
    const dampL = ctx.createBiquadFilter(), dampR = ctx.createBiquadFilter();
    dampL.type = dampR.type = 'lowpass';
    dampL.frequency.value = dampR.frequency.value = 3200;
    const fbL = ctx.createGain(), fbR = ctx.createGain(), wet = ctx.createGain();
    fbL.gain.value = fbR.gain.value = 0.34;
    wet.gain.value = 0.52;
    const merger = ctx.createChannelMerger(2);
    delaySend.connect(delayL).connect(dampL);
    dampL.connect(merger, 0, 0);
    dampL.connect(fbL).connect(delayR).connect(dampR);
    dampR.connect(merger, 0, 1);
    dampR.connect(fbR).connect(delayL);
    merger.connect(wet).connect(master);
    viewFilter.connect(delaySend);

    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i += 1) ch[i] = Math.random() * 2 - 1;
    Object.assign(this, { master, viewFilter, sfxBus, delaySend, noiseBuf: buf });
    return ctx;
  }

  private panNode(ctx: AudioContext, pan: number, dest: AudioNode): AudioNode {
    if (typeof ctx.createStereoPanner !== 'function') return dest;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    return p.connect(dest), p;
  }

  enable() {
    const ctx = this.ensureGraph();
    if (!ctx || !this.master) return;
    void ctx.resume();
    this.enabled = true;
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0.26, now, 0.32);
    this.nextNoteTime = now + 0.05;
    if (this.timer === null) this.timer = window.setInterval(this.scheduler, 25);
  }

  disable() {
    this.enabled = false;
    if (this.timer !== null) { window.clearInterval(this.timer); this.timer = null; }
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.14);
    }
  }

  setViewMode(view: ViewId) {
    this.view = view;
    if (this.viewFilter && this.ctx) this.viewFilter.frequency.setTargetAtTime(VIEW_CUTOFF[view], this.ctx.currentTime, 0.16);
  }

  setUnderwater(on: boolean) { this.setViewMode(on ? 'about' : 'watch'); }
  setPalette(id: PaletteId) { this.palette = id; }

  private scheduler = () => {
    if (!this.enabled || !this.ctx || !this.viewFilter) return;
    const ahead = this.ctx.currentTime + 0.1;
    if (this.nextNoteTime < this.ctx.currentTime - 0.15) this.nextNoteTime = this.ctx.currentTime + 0.03;
    while (this.nextNoteTime < ahead) {
      this.scheduleStep(this.step, this.nextNoteTime);
      this.nextNoteTime += 60 / PALETTE_BPM[this.palette] / 4;
      this.step = (this.step + 1) % 64;
    }
  };

  private scheduleStep(step: number, t: number) {
    const ctx = this.ctx, bus = this.viewFilter;
    if (!ctx || !bus) return;
    const bar = Math.floor(step / 16) % 4, s = step % 16, stepSec = 60 / PALETTE_BPM[this.palette] / 4;

    if (this.palette === 'cobalt') {
      if (s === 0) this.playPad(ctx, bus, COBALT_CHORDS[bar], t, stepSec * 16.5, 0.085, 1350);
      if (s === 0 || s === 10) this.playKick(ctx, bus, t, s === 0 ? 0.24 : 0.12, 92, 42, 0.19);
      if (s === 0 || s === 3 || s === 6 || s === 10 || s === 12 || s === 14) {
        this.playFmBell(ctx, bus, COBALT_BELL[(bar * 2 + s) % COBALT_BELL.length], s % 4 === 0 ? 2 : 3, t, 1.05, s === 0 ? 0.075 : 0.052, s % 2 === 0 ? -0.34 : 0.38);
      }
      if (s % 2 === 1 || s === 6 || s === 14) this.playMicroTick(ctx, bus, t, 4400 + (s % 5) * 520, s % 4 === 3 ? 0.026 : 0.014, s % 2 === 1 ? 0.25 : -0.25);
    } else if (this.palette === 'jade') {
      if (s === 0) this.playPad(ctx, bus, JADE_CHORDS[bar], t, stepSec * 17.5, 0.095, 920);
      if (s === 0 || s === 6 || s === 11) {
        this.playFmBell(ctx, bus, JADE_BELL[(bar + (s === 0 ? 0 : s === 6 ? 2 : 4)) % JADE_BELL.length], 2.756, t, 2.4, s === 0 ? 0.07 : 0.048, s === 6 ? 0.42 : -0.35);
      }
      if (s === 2 || s === 8 || s === 14) this.playPluck(ctx, bus, JADE_BELL[(bar * 3 + s) % JADE_BELL.length] * 0.5, t, 0.34, 0.075, 'triangle', 1400, 260, 1.4, s === 8 ? 0.28 : -0.24);
      if (s === 4 || s === 12) this.playNoiseBurst(ctx, bus, t, 0.022, 1850, 5.5, 0.045, s === 4 ? -0.2 : 0.2);
    } else {
      if (s === 0) this.playPad(ctx, bus, [82.41, 164.81, 246.94], t, stepSec * 16.2, 0.055, 760);
      const accent = s === 0 || s === 3 || s === 6 || s === 10 || s === 14;
      this.playPluck(ctx, bus, ACID_BASS[(step + bar * 3) % ACID_BASS.length], t, stepSec * (accent ? 1.45 : 0.9), accent ? 0.14 : 0.085, 'sawtooth', accent ? 1950 : 980, 155, 4.2, 0);
      if (s % 4 === 0) this.playKick(ctx, bus, t, s === 0 ? 0.28 : 0.21, 118, 46, 0.15);
      this.playNoiseBurst(ctx, bus, t, s % 4 === 2 ? 0.042 : 0.018, 7600, 1.8, s % 4 === 2 ? 0.042 : 0.018, s % 2 === 0 ? -0.22 : 0.22);
      if (s === 2 || s === 5 || s === 10 || s === 13 || s === 15) {
        this.playPluck(ctx, bus, ACID_ARP[(bar * 2 + s) % ACID_ARP.length], t, 0.18, 0.055, 'square', 2800, 520, 2.2, s % 2 === 0 ? 0.4 : -0.4);
      }
    }
  }

  private playPad(ctx: AudioContext, dest: AudioNode, freqs: number[], t: number, dur: number, vol: number, maxCut: number) {
    const flt = ctx.createBiquadFilter(), g = ctx.createGain();
    flt.type = 'lowpass'; flt.Q.value = 0.7;
    flt.frequency.setValueAtTime(maxCut * 0.42, t);
    flt.frequency.linearRampToValueAtTime(maxCut, t + dur * 0.45);
    flt.frequency.linearRampToValueAtTime(maxCut * 0.48, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.65);
    g.gain.setValueAtTime(vol * 0.85, t + dur - 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    flt.connect(g).connect(dest);
    freqs.forEach((f, i) => {
      for (const det of [-5, 5]) {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, t);
        osc.detune.setValueAtTime(det, t);
        osc.connect(flt);
        osc.start(t); osc.stop(t + dur + 0.05);
      }
    });
  }

  private playFmBell(ctx: AudioContext, dest: AudioNode, freq: number, ratio: number, t: number, dur: number, vol: number, pan: number) {
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), modG = ctx.createGain(), g = ctx.createGain();
    car.frequency.setValueAtTime(freq, t);
    mod.frequency.setValueAtTime(freq * ratio, t);
    modG.gain.setValueAtTime(freq * 1.15, t);
    modG.gain.exponentialRampToValueAtTime(0.01, t + Math.min(0.45, dur * 0.45));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    mod.connect(modG).connect(car.frequency);
    car.connect(g).connect(this.panNode(ctx, pan, dest));
    car.start(t); mod.start(t);
    car.stop(t + dur + 0.04); mod.stop(t + dur + 0.04);
  }

  private playPluck(ctx: AudioContext, dest: AudioNode, freq: number, t: number, dur: number, vol: number, type: OscillatorType, hiCut: number, loCut: number, q: number, pan: number) {
    const osc = ctx.createOscillator(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    flt.type = 'lowpass'; flt.Q.value = q;
    flt.frequency.setValueAtTime(hiCut, t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(60, loCut), t + Math.min(0.14, dur));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(flt).connect(g).connect(this.panNode(ctx, pan, dest));
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  private playKick(ctx: AudioContext, dest: AudioNode, t: number, vol: number, fStart: number, fEnd: number, dur: number) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.frequency.setValueAtTime(fStart, t);
    osc.frequency.exponentialRampToValueAtTime(fEnd, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(dest);
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  private playMicroTick(ctx: AudioContext, dest: AudioNode, t: number, freq: number, vol: number, pan: number) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.013);
    osc.connect(g).connect(this.panNode(ctx, pan, dest));
    osc.start(t); osc.stop(t + 0.018);
  }

  private playNoiseBurst(ctx: AudioContext, dest: AudioNode, t: number, dur: number, freq: number, q: number, vol: number, pan: number, freqEnd?: number) {
    if (!this.noiseBuf) return;
    const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noiseBuf;
    flt.type = 'bandpass'; flt.Q.value = q;
    flt.frequency.setValueAtTime(freq, t);
    if (freqEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.006, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(this.panNode(ctx, pan, dest));
    src.start(t, Math.random() * 1.4, dur + 0.02);
  }

  click(armIndex: number) {
    if (!this.enabled || !this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime, pan = (armIndex % 2 === 0 ? 1 : -1) * (0.24 + (armIndex % 3) * 0.14);
    const freq = ARM_SCALE[Math.abs(armIndex) % ARM_SCALE.length];
    this.playNoiseBurst(this.ctx, this.sfxBus, t, 0.009, 3400, 4.5, 0.16, pan);
    this.playFmBell(this.ctx, this.sfxBus, freq, 2, t, 0.42, 0.14, pan);
    if (this.delaySend) this.playFmBell(this.ctx, this.delaySend, freq, 2, t, 0.35, 0.08, pan);
  }

  screenSlice() {
    if (!this.enabled || !this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime, osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    this.playNoiseBurst(this.ctx, this.sfxBus, t, 0.11, 1400, 2.6, 0.15, 0, 5200);
    osc.frequency.setValueAtTime(1320, t);
    osc.frequency.exponentialRampToValueAtTime(660, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    osc.connect(g).connect(this.sfxBus);
    osc.start(t); osc.stop(t + 0.14);
  }

  camWhoosh() {
    if (!this.enabled || !this.ctx || !this.sfxBus || !this.noiseBuf) return;
    const t = this.ctx.currentTime, src = this.ctx.createBufferSource(), flt = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    src.buffer = this.noiseBuf;
    flt.type = 'bandpass'; flt.Q.value = 1.6;
    flt.frequency.setValueAtTime(80, t);
    flt.frequency.exponentialRampToValueAtTime(480, t + 0.11);
    flt.frequency.exponentialRampToValueAtTime(180, t + 0.28);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.29);
    src.connect(flt).connect(g).connect(this.sfxBus);
    src.start(t, Math.random(), 0.32);
    this.playMicroTick(this.ctx, this.sfxBus, t, 2200, 0.08, 0);
  }

  theaterToggle(open: boolean) {
    if (!this.enabled || !this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    if (open) {
      this.playFmBell(this.ctx, this.sfxBus, 587.33, 2, t, 0.45, 0.12, -0.18);
      this.playFmBell(this.ctx, this.sfxBus, 880, 2, t + 0.085, 0.62, 0.14, 0.18);
      if (this.delaySend) this.playFmBell(this.ctx, this.delaySend, 880, 2, t + 0.085, 0.5, 0.09, 0.2);
    } else {
      this.playPluck(this.ctx, this.sfxBus, 329.63, t, 0.14, 0.11, 'triangle', 950, 280, 1, 0.12);
      this.playPluck(this.ctx, this.sfxBus, 220, t + 0.055, 0.18, 0.12, 'triangle', 760, 200, 1, -0.12);
    }
  }

  paletteShift(id: PaletteId) {
    if (!this.enabled || !this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    PALETTE_CHORD[id].forEach((f, i) => {
      const pan = (i - 1) * 0.34;
      this.playFmBell(this.ctx!, this.sfxBus!, f, id === 'jade' ? 2.756 : 2, t + i * 0.045, 0.65, 0.11, pan);
      if (this.delaySend) this.playFmBell(this.ctx!, this.delaySend, f, 2, t + i * 0.045, 0.5, 0.07, pan);
    });
  }

  uiTick() {
    if (!this.enabled || !this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    this.playNoiseBurst(this.ctx, this.sfxBus, t, 0.014, 2800, 5, 0.12, 0);
    this.playMicroTick(this.ctx, this.sfxBus, t, 1100, 0.07, 0);
  }

  dispose() {
    this.disable();
    void this.ctx?.close();
    this.ctx = this.master = this.viewFilter = this.sfxBus = this.delaySend = this.noiseBuf = null;
  }
}
