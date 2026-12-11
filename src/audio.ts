export class ShrineAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private nodes: AudioScheduledSourceNode[] = [];
  private enabled = false;
  private underwater = false;

  enable() {
    if (!this.ctx && window.AudioContext) {
      const ctx = new window.AudioContext();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = this.underwater ? 420 : 16000;
      lp.Q.value = 0.8;
      lp.connect(master);
      master.connect(ctx.destination);
      this.master = master;
      this.lowpass = lp;
      for (const [f, gn, type] of [[55, 0.22, 'sawtooth'], [55.4, 0.18, 'sawtooth'], [82.4, 0.1, 'triangle'], [220, 0.025, 'sine']] as [number, number, OscillatorType][]) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = gn;
        osc.connect(g).connect(lp);
        osc.start();
        this.nodes.push(osc);
      }
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i += 1) d[i] = (Math.random() * 2 - 1) * 0.5;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const ng = ctx.createGain();
      ng.gain.value = 0.05;
      noise.connect(ng).connect(lp);
      noise.start();
      this.nodes.push(noise);
    }
    void this.ctx?.resume();
    this.enabled = true;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(0.07, this.ctx.currentTime, 0.4);
  }

  disable() {
    this.enabled = false;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
  }

  setUnderwater(on: boolean) {
    this.underwater = on;
    if (this.lowpass && this.ctx) this.lowpass.frequency.setTargetAtTime(on ? 420 : 16000, this.ctx.currentTime, 0.12);
  }

  click(index: number) {
    if (!this.enabled || !this.ctx || !this.lowpass) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.frequency.value = 330 * [1, 1.25, 1.5, 1.875, 2, 2.5][index % 6];
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(g).connect(this.lowpass);
    osc.start(t);
    osc.stop(t + 0.35);
  }

  dispose() {
    this.nodes.forEach((n) => { try { n.stop(); } catch { /* ignore */ } });
    this.nodes = [];
    void this.ctx?.close();
    this.ctx = null;
  }
}
