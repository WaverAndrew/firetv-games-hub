// Lightweight zero-asset WebAudio synth for TV and Phone arcade sound effects

export class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  tone(freq, duration = 0.08, type = 'sine', gain = 0.14, slideTo = null) {
    if (this.muted) return;
    try {
      this.unlock();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
      g.gain.setValueAtTime(gain, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    } catch {}
  }

  hit(rally = 1) {
    const base = Math.min(820, 320 + rally * 24);
    this.tone(base, 0.075, 'triangle', 0.16, base * 1.18);
  }

  wall() {
    this.tone(210, 0.045, 'sine', 0.09, 170);
  }

  countdown(sec) {
    this.tone(sec <= 1 ? 660 : 440, 0.09, 'sine', 0.12);
  }

  serve() {
    this.tone(520, 0.12, 'triangle', 0.14, 780);
  }

  powerup() {
    this.tone(523, 0.09, 'triangle', 0.13, 880);
    setTimeout(() => this.tone(880, 0.12, 'sine', 0.11, 1175), 75);
  }

  score() {
    this.tone(330, 0.14, 'sawtooth', 0.11, 220);
    setTimeout(() => this.tone(440, 0.16, 'triangle', 0.13, 554), 100);
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => setTimeout(() => this.tone(n, 0.2, 'triangle', 0.14), i * 95));
  }

  flash() {
    this.tone(920, 0.18, 'triangle', 0.18, 1280);
  }

  buzz() {
    this.tone(140, 0.22, 'sawtooth', 0.14, 95);
  }
}
