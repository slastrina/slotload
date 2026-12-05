// Motion toolkit for the overlay: physically-based springs sampled into Web Animations
// keyframes, a disc spinner with angular momentum and speed-dependent blur, seek-head
// vibration, and activity LEDs. Everything honours prefers-reduced-motion.

export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Cancellable sleep: resolves false if the token was cancelled. */
export function sleep(ms, token) {
  return new Promise((res) => {
    const id = setTimeout(() => res(!token?.cancelled), ms);
    token?.onCancel(() => { clearTimeout(id); res(false); });
  });
}

export class Token {
  constructor() { this.cancelled = false; this.fns = []; }
  onCancel(fn) { this.fns.push(fn); }
  cancel() { if (!this.cancelled) { this.cancelled = true; this.fns.forEach((f) => f()); } }
}

/** Runs a Web Animation and resolves when it finishes (or is cancelled). */
export function play(el, keyframes, opts) {
  if (!el) return Promise.resolve();
  const a = el.animate(keyframes, { fill: 'both', ...opts, duration: reduced() ? Math.min(opts.duration || 0, 1) : opts.duration });
  return a.finished.then(() => a, () => a);
}

/**
 * Samples a damped spring from 0 to 1 (with overshoot) and returns the progress values and
 * the time it takes to settle. stiffness/damping/mass as in common spring APIs.
 */
export function springCurve({ stiffness = 180, damping = 16, mass = 1, velocity = 0 } = {}) {
  const dt = 1 / 120;
  let x = 0, v = velocity;
  const xs = [0];
  let t = 0, still = 0;
  while (t < 4) {
    const a = (-stiffness * (x - 1) - damping * v) / mass;
    v += a * dt;
    x += v * dt;
    t += dt;
    xs.push(x);
    still = Math.abs(x - 1) < 0.0015 && Math.abs(v) < 0.01 ? still + 1 : 0;
    if (still > 12) break;
  }
  xs[xs.length - 1] = 1;
  return { xs, duration: Math.round(t * 1000) };
}

/**
 * Spring keyframes for a transform built by fn(progress) -> CSS transform string (and
 * optionally opacity). Returns [keyframes, duration].
 */
export function springFrames(fn, spring) {
  const { xs, duration } = springCurve(spring);
  const step = Math.max(1, Math.floor(xs.length / 60));
  const frames = [];
  for (let i = 0; i < xs.length; i += step) frames.push({ offset: i / (xs.length - 1), ...fn(xs[i]) });
  if (frames[frames.length - 1].offset !== 1) frames.push({ offset: 1, ...fn(1) });
  return [frames, duration];
}

export const lerp = (a, b, t) => a + (b - a) * t;

/**
 * A disc that spins with momentum: set a target speed (degrees per second) and it eases
 * towards it; blur grows with speed, as a real spinning disc smears.
 */
export class Spinner {
  constructor(el, { blur = true } = {}) {
    this.el = el;
    this.angle = Math.random() * 360;
    this.speed = 0;
    this.target = 0;
    this.accel = 1.6; // per second, for the exponential approach
    this.blur = blur;
    this.raf = null;
    this.last = 0;
  }
  set(target, accel = 1.6) {
    this.target = reduced() ? Math.min(target, 90) : target;
    this.accel = accel;
    if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame((t) => this.tick(t)); }
  }
  tick(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.speed += (this.target - this.speed) * (1 - Math.exp(-this.accel * dt));
    this.angle = (this.angle + this.speed * dt) % 360;
    const b = this.blur ? Math.min(1.4, Math.max(0, (this.speed - 900) / 1300)) : 0;
    this.el.style.transform = `rotate(${this.angle}deg)`;
    this.el.style.filter = b > 0.05 ? `blur(${b.toFixed(2)}px)` : '';
    if (this.target === 0 && Math.abs(this.speed) < 1) { this.speed = 0; this.raf = null; return; }
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }
  stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = null; this.speed = 0; this.target = 0; }
}

/** Small random vibration of a drive while its head seeks. */
export class Jitter {
  constructor(el) { this.el = el; this.on = false; this.raf = null; this.amount = 0.7; }
  start(amount = 0.7) {
    if (reduced()) return;
    this.amount = amount;
    if (this.on) return;
    this.on = true;
    let last = 0;
    const tick = (t) => {
      if (!this.on) return;
      if (t - last > 40) {
        last = t;
        const a = this.amount;
        this.el.style.translate = `${((Math.random() - 0.5) * a * 2).toFixed(2)}px ${((Math.random() - 0.5) * a).toFixed(2)}px`;
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  stop() { this.on = false; if (this.raf) cancelAnimationFrame(this.raf); this.el.style.translate = ''; }
}

/** An activity LED: off, steady on, or flickering like real disk activity. */
export class Led {
  constructor(el, { on = '#ffb547', off = '#3d3322', glow = 'rgba(255,181,71,0.9)', size = 12 } = {}) {
    Object.assign(this, { el, onColor: on, offColor: off, glow, size, timer: null });
    this.set(false);
  }
  set(on) {
    this.el.style.background = on ? this.onColor : this.offColor;
    this.el.style.boxShadow = on ? `0 0 ${this.size}px ${this.glow}` : 'none';
  }
  steady(on) { this.stopActivity(); this.set(on); }
  activity(busy = 0.8) {
    this.stopActivity();
    const step = () => {
      const on = Math.random() < busy;
      this.set(on);
      this.timer = setTimeout(step, on ? 30 + Math.random() * 120 : 20 + Math.random() * 60);
    };
    step();
  }
  stopActivity() { if (this.timer) clearTimeout(this.timer); this.timer = null; }
}
