// Drive sounds, synthesised live with Web Audio: no audio files. A port of the design's
// synthesiser (clicks of filtered noise, pitched thumps, motor hums, stepper buzz), with a
// little randomness so repeated inserts don't sound identical.

export class Synth {
  constructor() {
    this.enabled = true;
    this.ac = null;
  }

  ctx() {
    if (!this.enabled) return null;
    try {
      if (!this.ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ac = new AC();
        this.master = this.ac.createGain();
        this.master.gain.value = 0.7;
        // A gentle compressor keeps stacked clicks from clipping.
        const comp = this.ac.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        this.master.connect(comp);
        comp.connect(this.ac.destination);
      }
      if (this.ac.state === 'suspended') this.ac.resume();
      return this.ac;
    } catch (e) {
      return null;
    }
  }

  noiseBuf() {
    if (!this.nb) {
      const len = this.ac.sampleRate;
      const b = this.ac.createBuffer(1, len, this.ac.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.nb = b;
    }
    return this.nb;
  }

  click(t, freq, dur, gain) {
    const ac = this.ac;
    const s = ac.createBufferSource();
    s.buffer = this.noiseBuf();
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq * (0.94 + Math.random() * 0.12);
    f.Q.value = 1.2;
    const g = ac.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 0.5, dur + 0.03);
  }

  thump(t, f0, f1, dur, gain) {
    const ac = this.ac;
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  tone(t, freq, dur, gain, type) {
    const ac = this.ac;
    const o = ac.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  hum(t, dur, f0, f1, gain, type, lp, ramp) {
    const ac = this.ac;
    const o = ac.createOscillator();
    o.type = type || 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + (ramp || dur));
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lp || 400;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.12);
    g.gain.setValueAtTime(gain, t + dur - 0.25);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // ---- named sounds -------------------------------------------------------
  pop() { const ac = this.ctx(); if (!ac) return; const t = ac.currentTime; this.tone(t, 420, 0.14, 0.07, 'triangle'); this.tone(t + 0.07, 640, 0.18, 0.06, 'triangle'); }
  floppyInsert() { const ac = this.ctx(); if (!ac) return; const t = ac.currentTime; this.click(t, 900, 0.05, 0.5); this.thump(t + 0.01, 160, 60, 0.14, 0.7); this.click(t + 0.18, 2400, 0.015, 0.35); this.thump(t + 0.18, 300, 120, 0.05, 0.25); }
  floppySeek(dur) {
    const ac = this.ctx(); if (!ac) return;
    const t0 = ac.currentTime;
    this.hum(t0, dur, 46, 50, 0.045, 'sawtooth', 220);
    let t = t0 + 0.05;
    this.tone(t, 250, 0.24, 0.025, 'square');
    for (let i = 0; i < 60; i++) { this.click(t, 1600, 0.006, 0.16); t += 0.004; }
    t += 0.18;
    while (t < t0 + dur - 0.1) {
      const n = 4 + Math.floor(Math.random() * 30);
      const iv = 0.004 + Math.random() * 0.006;
      this.tone(t, 1 / iv, n * iv, 0.025, 'square');
      for (let i = 0; i < n; i++) { this.click(t, 1400 + Math.random() * 600, 0.006, 0.14); t += iv; }
      t += 0.08 + Math.random() * 0.25;
    }
  }
  cdPull() { const ac = this.ctx(); if (!ac) return; const t = ac.currentTime; this.click(t, 2200, 0.015, 0.3); this.hum(t + 0.05, 0.55, 90, 150, 0.06, 'square', 900, 0.5); this.thump(t + 0.6, 200, 90, 0.07, 0.35); }
  cdClamp() { const ac = this.ctx(); if (!ac) return; const t = ac.currentTime; this.click(t, 1800, 0.02, 0.4); this.thump(t, 220, 90, 0.08, 0.4); }
  cdSpin(dur) {
    const ac = this.ctx(); if (!ac) return;
    const t = ac.currentTime;
    this.hum(t, dur, 30, 210, 0.07, 'sawtooth', 700, 1.8);
    this.hum(t, dur, 500, 2600, 0.018, 'sine', 8000, 1.8);
    this.click(t + 0.4, 3000, 0.01, 0.2); this.click(t + 1.1, 3000, 0.01, 0.2); this.click(t + 1.9, 3200, 0.01, 0.2);
  }
  usbIn() { const ac = this.ctx(); if (!ac) return; const t = ac.currentTime; this.click(t, 3200, 0.01, 0.45); this.click(t + 0.04, 2000, 0.02, 0.55); this.thump(t + 0.04, 260, 120, 0.05, 0.3); this.tone(t + 0.35, 659.25, 0.22, 0.12); this.tone(t + 0.5, 987.77, 0.35, 0.12); }
  launch() { const ac = this.ctx(); if (!ac) return; const t = ac.currentTime; [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(t + i * 0.07, f, 0.4, 0.07, 'triangle')); }
  umdIn() { const ac = this.ctx(); if (!ac) return; const t = ac.currentTime; this.click(t, 2600, 0.012, 0.4); this.thump(t, 240, 110, 0.06, 0.3); }
  umdDoor() { const ac = this.ctx(); if (!ac) return; const t = ac.currentTime; this.click(t, 3000, 0.01, 0.45); this.click(t + 0.03, 1600, 0.02, 0.4); this.thump(t + 0.03, 260, 120, 0.05, 0.3); }
  umdSpin(dur) {
    const ac = this.ctx(); if (!ac) return;
    const t = ac.currentTime;
    this.hum(t, dur, 60, 380, 0.05, 'sawtooth', 1200, 1.2);
    this.hum(t, dur, 1000, 4200, 0.012, 'sine', 9000, 1.2);
    for (let k = 0; k < 12; k++) this.click(t + 0.3 + k * 0.16 + Math.random() * 0.05, 3500, 0.006, 0.18);
  }
  eject(kind) {
    const ac = this.ctx(); if (!ac) return;
    const t = ac.currentTime;
    if (kind === 'floppy') { this.thump(t, 110, 50, 0.12, 0.5); this.click(t, 900, 0.04, 0.45); this.click(t + 0.1, 2200, 0.02, 0.3); }
    if (kind === 'cd') { this.hum(t, 0.9, 210, 30, 0.05, 'sawtooth', 600, 0.9); this.click(t + 0.2, 1800, 0.02, 0.35); this.hum(t + 0.25, 0.6, 150, 90, 0.06, 'square', 900, 0.5); }
    if (kind === 'usb') { this.tone(t, 987.77, 0.18, 0.1); this.tone(t + 0.15, 659.25, 0.3, 0.1); }
    if (kind === 'zip') { this.thump(t, 90, 45, 0.14, 0.55); this.hum(t + 0.05, 0.35, 160, 80, 0.04, 'sawtooth', 500, 0.5); this.click(t + 0.32, 1200, 0.03, 0.4); }
    if (kind === 'sd') { this.click(t, 3200, 0.012, 0.35); this.click(t + 0.09, 2400, 0.015, 0.3); }
    if (kind === 'umd') { this.hum(t, 0.7, 380, 60, 0.04, 'sawtooth', 1000, 0.7); this.click(t + 0.2, 2800, 0.012, 0.4); this.thump(t + 0.2, 300, 140, 0.05, 0.25); }
  }

  /** The handheld's door latch letting go. */
  latch() {
    const ac = this.ctx(); if (!ac) return;
    const t = ac.currentTime;
    this.click(t, 2600, 0.012, 0.28);
    this.click(t + 0.05, 1500, 0.02, 0.2);
  }

  /** An SD card pushed past the latch: a firm click, then a lighter one as it settles. */
  cardIn() {
    const ac = this.ctx(); if (!ac) return;
    const t = ac.currentTime;
    this.click(t, 2600, 0.014, 0.45);
    this.click(t + 0.11, 3400, 0.01, 0.3);
  }

  /** A Zip drive taking a cartridge: a soft thunk and the motor pulling it in. */
  zipInsert() {
    const ac = this.ctx(); if (!ac) return;
    const t = ac.currentTime;
    this.thump(t, 120, 55, 0.12, 0.5);
    this.hum(t + 0.08, 0.5, 120, 180, 0.04, 'sawtooth', 600, 0.45);
    this.click(t + 0.55, 1500, 0.02, 0.3);
  }

  /** A pack's own sound file (data URL). */
  file(url, gain = 0.8) {
    const ac = this.ctx(); if (!ac || !url) return;
    fetch(url).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buf) => {
      const s = ac.createBufferSource();
      s.buffer = buf;
      const g = ac.createGain();
      g.gain.value = gain;
      s.connect(g); g.connect(this.master);
      s.start();
    }).catch(() => {});
  }
}
