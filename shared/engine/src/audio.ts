// Tiny synthesized sound effects via WebAudio — no audio files needed.

export interface ToneOpts {
  freq: number;
  to?: number; // slide target frequency
  dur: number;
  type?: OscillatorType;
  vol?: number;
  delay?: number;
}

export class Synth {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  /** Must be called from a user gesture before sound plays. */
  unlock() {
    if (!this.ac) {
      this.ac = new AudioContext();
      this.master = this.ac.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ac.destination);
    }
    if (this.ac.state === 'suspended') void this.ac.resume();
  }

  tone({ freq, to, dur, type = 'square', vol = 0.3, delay = 0 }: ToneOpts) {
    if (!this.ac || !this.master || this.muted) return;
    const t0 = this.ac.currentTime + delay;
    const osc = this.ac.createOscillator();
    const g = this.ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur: number, vol = 0.3, filterFreq = 1200, delay = 0, filterTo?: number) {
    if (!this.ac || !this.master || this.muted) return;
    const t0 = this.ac.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ac.sampleRate * dur));
    const buf = this.ac.createBuffer(1, len, this.ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ac.createBufferSource();
    src.buffer = buf;
    const f = this.ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(filterFreq, t0);
    if (filterTo) f.frequency.exponentialRampToValueAtTime(filterTo, t0 + dur);
    const g = this.ac.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
  }

  /** Play a sequence of notes (frequencies in Hz) evenly spaced. */
  arp(freqs: number[], step: number, opts: Partial<ToneOpts> = {}) {
    freqs.forEach((f, i) => this.tone({ dur: step * 1.2, type: 'square', vol: 0.2, ...opts, freq: f, delay: (opts.delay ?? 0) + i * step }));
  }
}
