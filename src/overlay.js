// The overlay controller: plays the insert / read / eject sequences from the design for each
// event the Rust side sends, one at a time, and shows the card that follows (Run?, files, UMD
// details). The window is click-through except while a card is up.

import { driveOf, renderMedia, DIMS, TETHERED, TETHERED_DRIVES } from './shared/media.js';
import { Synth } from './shared/sound.js';
import { play, springFrames, sleep, Token, Spinner, Jitter, lerp, reduced } from './shared/motion.js';
import { buildDevice, FLIGHT, usbFlight } from './devices.js';
import { SAMPLES } from './samples.js';
import { runPack } from './packs.js';

const tauri = window.__TAURI__;
const invoke = (cmd, args) => (tauri ? tauri.core.invoke(cmd, args) : Promise.resolve());
const synth = new Synth();
const stage = document.getElementById('stage');
const dim = document.getElementById('dim');

const el = (tag, style, html) => {
  const e = document.createElement(tag);
  if (style) e.style.cssText = style;
  if (html != null) e.innerHTML = html;
  return e;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------------ layout

function fit() {
  const s = Math.max(0.55, Math.min(1.35, Math.min(innerWidth / 1280, innerHeight / 800)));
  stage.style.transform = `translateX(-50%) scale(${s})`;
}
addEventListener('resize', fit);
fit();

let dimAnim = null;
function dimTo(opacity, duration = 450) {
  const from = getComputedStyle(dim).opacity;
  dimAnim?.cancel();
  dimAnim = dim.animate([{ opacity: from }, { opacity }], { duration, easing: 'ease', fill: 'forwards' });
  return dimAnim.finished.catch(() => {});
}

// Device entrance and exit: a sprung rise with a little overshoot; a weighted drop.
function riseDevice(layers) {
  const [frames, duration] = springFrames((p) => ({ transform: `translateY(${lerp(240, 0, p)}px)`, opacity: Math.min(1, p * 2.2) }), { stiffness: 210, damping: 19 });
  return Promise.all(layers.map((l) => play(l, frames, { duration })));
}
function dropDevice(layers, delay = 0) {
  const frames = [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(260px)', opacity: 0 }];
  return Promise.all(layers.map((l) => play(l, frames, { duration: 600, delay, easing: 'cubic-bezier(.55,0,.75,.4)' })));
}

function pill(cls, html, top) {
  const p = el('div', null, html);
  p.className = `pill ${cls}`;
  if (top) p.style.top = top + 'px';
  stage.appendChild(p);
  play(p, [{ opacity: 0, transform: 'translate(-50%,10px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
  return {
    el: p,
    remove: () => play(p, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).then(() => p.remove()),
  };
}

// --------------------------------------------------------------- the scene

/** One media's visit: its drive, its flying copy and its seated parts. */
class Scene {
  constructor(media, hub = null) {
    this.media = media;
    // The drive it plays in (a DVD or Blu-ray uses the CD drive) and what it is
    this.variant = media.kind;
    this.kind = driveOf(media.kind);
    // A stick with no port of its own (a demo, a pack preview) takes port 1, not the gap
    // between ports 2 and 3
    if (this.kind === 'usb' && hub?.port == null) hub = { port: 0, others: [] };
    // A USB stick flies to its own port in the hub
    this.cfg = this.kind === 'usb' ? usbFlight(hub) : FLIGHT[this.kind];
    this.token = new Token();
    this.dev = buildDevice(this.kind, media, hub);
    // The handheld's door sits above the flying disc, which slides in behind it
    const doorOnTop = this.kind === 'umd';
    this.back = el('div', 'position:absolute;inset:0;z-index:12;pointer-events:none');
    this.front = el('div', `position:absolute;inset:0;z-index:${doorOnTop ? 15 : 13};pointer-events:none`);
    this.back.appendChild(this.dev.back);
    this.front.appendChild(this.dev.front);
    this.clip = el('div', `position:absolute;left:0;top:0;width:1280px;height:${this.cfg.clipH}px;overflow:hidden;z-index:14;pointer-events:none`);
    this.flightBox = el('div');
    this.flightBox.className = 'flight';
    this.drawn = renderMedia(this.variant, { ...media.label, capacity: media.capacity });
    this.flightBox.appendChild(this.drawn.el);
    this.clip.appendChild(this.flightBox);
    stage.append(this.back, this.front, this.clip);
    this.flightBox.style.opacity = '0';
    const p = this.dev.parts;
    // Everything that turns: the CD in its well, the UMD's spindle and the disc inside its shell
    const spins = [p.spin, p.discSpin].filter(Boolean).map((e) => new Spinner(e));
    this.spinner = spins.length ? { set: (t, a) => spins.forEach((s) => s.set(t, a)), stop: () => spins.forEach((s) => s.stop()) } : null;
    this.jitter = p.body ? new Jitter(p.body) : null;
    this.dropped = false;
  }

  sleep(ms) { return sleep(ms, this.token); }

  /** Shadow under the flying media: big while it's held up, tight as it reaches the slot. */
  shadow(duration, delay = 0, inward = true) {
    const hi = 'drop-shadow(0 26px 32px rgba(0,0,0,0.55))', lo = 'drop-shadow(0 6px 6px rgba(0,0,0,0.45))';
    return play(this.flightBox, inward ? [{ filter: hi }, { filter: hi, offset: 0.45 }, { filter: lo }] : [{ filter: lo }, { filter: hi, offset: 0.4 }, { filter: hi }], { duration, delay, easing: 'ease-in-out' });
  }

  async present() {
    const box = this.flightBox;
    box.style.opacity = '1';
    dimTo(0.62);
    riseDevice([this.back, this.front]);
    synth.pop();
    const [frames, duration] = springFrames((p) => ({
      transform: `translate(-50%,-50%) scale(${lerp(0.2, 1, p)}) rotate(${lerp(-10, 0, Math.min(1.15, p))}deg)`,
      opacity: Math.min(1, p * 1.8),
      filter: 'drop-shadow(0 26px 32px rgba(0,0,0,0.55))',
    }), { stiffness: 170, damping: 13 });
    play(box, frames, { duration });
    // A gentle hover while it waits, like it's being held up to the drive
    await this.sleep(350);
    const m = this.media;
    this.caption = pill('caption', `<span class="dot" style="background:${esc(m.accent)}"></span><span style="font-size:13px;font-weight:600">${esc(m.kindLabel)} inserted</span><span style="font-size:12.5px;color:#a3a8b1">${esc(m.caption)}</span>`);
    return this.sleep(800);
  }

  async insert() {
    const c = this.cfg;
    this.caption?.remove();
    if (this.kind === 'umd') this.door(true);
    const fly = play(this.flightBox, c.in.frames, { duration: c.in.duration, easing: c.in.easing });
    this.shadow(c.in.duration);
    const k = this.kind;
    setTimeout(() => {
      if (this.token.cancelled) return;
      if (k === 'floppy') synth.floppyInsert();
      if (k === 'usb') synth.usbIn();
      if (k === 'cd') synth.cdPull();
      if (k === 'umd') synth.umdIn();
      if (k === 'zip') synth.zipInsert();
      if (k === 'sd') synth.cardIn();
    }, c.soundAt);
    if ((k === 'floppy' || k === 'zip') && this.drawn.parts.shutter) {
      play(this.drawn.parts.shutter, [{ transform: 'translateX(0)' }, { transform: 'translateX(-30px)' }], { duration: 260, delay: c.in.duration * c.shutterAt, easing: 'cubic-bezier(.3,.7,.2,1)' });
    }
    await fly;
    this.seat();
    return this.sleep(Math.max(0, 1150 - c.in.duration));
  }

  /** Swap the flying copy for the drive's own seated parts. */
  seat() {
    const p = this.dev.parts;
    // A UMD starts turning as soon as it's in
    if (this.kind === 'umd') this.spinner?.set(120, 2.5);
    if (p.seat) p.seat.style.opacity = '1';
    if (p.seated) p.seated.style.opacity = '1';
    if (p.spindleBox) p.spindleBox.style.opacity = '1';
    if (p.wellDisc) play(p.wellDisc, [{ opacity: 0 }, { opacity: 0.85 }], { duration: 300 });
    // The flying copy hands over to the drive's own seated copy. Hide it at the clip, since the
    // flight animations hold their last frame (opacity included) on the box itself.
    if (['usb', 'umd', 'sd', 'floppy', 'zip'].includes(this.kind)) this.clip.style.visibility = 'hidden';
  }

  unseat() {
    const p = this.dev.parts;
    if (p.seat) p.seat.style.opacity = '0';
    if (p.seated) p.seated.style.opacity = '0';
    if (p.wellDisc) p.wellDisc.style.opacity = '0';
    this.clip.style.visibility = '';
    this.flightBox.style.opacity = '1';
  }

  /** The handheld's UMD door: the latch slides up and the door drops open on its bottom
   *  hinge, or it swings shut with a little bounce and the latch snaps back. */
  async door(open) {
    const p = this.dev.parts;
    const d = p.door;
    if (!d) return;
    if (open) {
      if (this.doorOpen) return;
      this.doorOpen = true;
      await play(p.latch, [{ transform: 'translateY(0)' }, { transform: 'translateY(-5px)' }], { duration: 140, easing: 'ease-out' });
      synth.latch();
      // It only tips open at the top, enough to slide a disc in
      await play(d, [{ transform: 'perspective(800px) rotateX(0deg)' }, { transform: 'perspective(800px) rotateX(-40deg)', offset: 0.75 }, { transform: 'perspective(800px) rotateX(-35deg)' }], { duration: 380, easing: 'cubic-bezier(.3,.6,.3,1)' });
      return;
    }
    if (!this.doorOpen) return;
    this.doorOpen = false;
    const [frames, duration] = springFrames((q) => ({ transform: `perspective(800px) rotateX(${lerp(-35, 0, q)}deg)` }), { stiffness: 300, damping: 22 });
    await play(d, frames, { duration });
    play(p.latch, [{ transform: 'translateY(-5px)' }, { transform: 'translateY(0)' }], { duration: 120, easing: 'ease-in' });
  }

  /** Turns the handheld round: from its back (door) to its front (screen), or back again. */
  async flip(toFront) {
    const p = this.dev.parts;
    if (!p.frontFace || !!this.flipped === toFront) return;
    const layers = [this.dev.back, this.dev.front];
    const origin = '640px 680px';
    layers.forEach((l) => { l.style.transformOrigin = origin; });
    const half = (from, to, dur, ease) => Promise.all(layers.map((l) => play(l, [{ transform: `perspective(1600px) rotateY(${from}deg)` }, { transform: `perspective(1600px) rotateY(${to}deg)` }], { duration: dur, easing: ease })));
    await half(0, toFront ? 90 : -90, 260, 'cubic-bezier(.5,0,.9,.5)');
    p.backFace.style.display = toFront ? 'none' : '';
    p.doorFace.style.display = toFront ? 'none' : '';
    p.frontFace.style.display = toFront ? '' : 'none';
    this.flipped = toFront;
    const [frames, duration] = springFrames((q) => ({ transform: `perspective(1600px) rotateY(${lerp(toFront ? -90 : 90, 0, q)}deg)` }), { stiffness: 200, damping: 17 });
    await Promise.all(layers.map((l) => play(l, frames, { duration })));
  }

  async read(status) {
    const m = this.media, p = this.dev.parts, k = this.kind;
    const readout = status.el.querySelector('.readout');
    const say = (t) => { readout.textContent = t; };
    let dur = 2400;
    const timers = [];
    const later = (ms, fn) => timers.push(setTimeout(() => !this.token.cancelled && fn(), ms));
    if (k === 'floppy') {
      synth.floppySeek(2.4);
      p.led.activity(0.85);
      this.jitter.start(0.7);
      let trk = 0;
      const iv = setInterval(() => {
        trk = Math.max(0, Math.min(79, trk + Math.round((Math.random() - 0.35) * 14)));
        say(`TRK ${String(trk).padStart(2, '0')} · reading ${m.vol}`);
      }, 85);
      timers.push(iv);
    } else if (k === 'cd') {
      // Each format spins up to its own top speed and reads its own table of contents
      const fmt = { cd: ['8x', '24x', '52x', 'table of contents'], dvd: ['2x', '8x', '16x', 'disc structure'], bd: ['2x', '6x', '12x', 'BDMV index'] }[this.variant] || ['8x', '24x', '52x', 'table of contents'];
      dur = 2600;
      synth.cdClamp();
      later(250, () => synth.cdSpin(2.3));
      this.spinner.set(225, 2.5);
      p.lcd.textContent = fmt[0];
      say(`Spinning up · ${fmt[0]}`);
      p.led.activity(0.5);
      later(900, () => { this.spinner.set(720, 2); p.lcd.textContent = fmt[1]; say(`Spinning up · ${fmt[1]}`); });
      later(1700, () => { this.spinner.set(2571, 1.8); p.lcd.textContent = fmt[2]; say(`${fmt[2]} · reading ${fmt[3]}`); this.jitter.start(0.5); p.led.activity(0.9); });
    } else if (k === 'zip') {
      dur = 2000;
      synth.floppySeek(1.6);
      p.led.activity(0.8);
      this.jitter.start(0.4);
      say(`Spinning up · ${m.vol}`);
      later(700, () => say(`Reading ${m.vol} · ${m.size > 150 * 1024 * 1024 ? 'Zip 250' : 'Zip 100'}`));
    } else if (k === 'sd') {
      dur = 1400;
      say(`Mounting ${m.vol}${m.fs ? ' · ' + m.fs : ''}`);
      p.led.activity(0.9);
    } else if (k === 'umd') {
      // Door shut, turn it round, and the screen wakes on the game while the disc spins up
      dur = 2300;
      synth.umdDoor();
      say('Closing the door');
      await this.door(false);
      await this.sleep(120);
      await this.flip(true);
      p.led.steady(true);
      play(p.screen, [{ opacity: 0.05 }, { opacity: 1 }], { duration: 650, easing: 'ease-out' });
      synth.umdSpin(2.5);
      this.spinner.set(225, 2.5);
      say('Spinning up UMD');
      const id = m.umd?.discId || m.vol;
      const st = (t) => { if (p.screenStatus) p.screenStatus.textContent = t; };
      st('READING UMD');
      later(600, () => { this.spinner.set(720, 2); say(`Reading UMD_DATA.BIN · ${id}`); st(id); });
      later(1300, () => { this.spinner.set(1440, 1.8); say('Parsing PARAM.SFO, ICON0, PIC1'); });
      later(1900, () => { say('Mounting as USB mass storage'); st('USB MODE'); });
    } else {
      dur = 1500;
      say(`Mounting ${m.vol}${m.fs ? ' · ' + m.fs : ''}`);
      let on = false;
      const iv = setInterval(() => { on = !on; p.stickLed.set(on); }, 110);
      timers.push(iv);
      p.hubLed.steady(true);
    }
    await this.sleep(dur);
    timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    this.jitter?.stop();
    p.led?.steady(false);
    p.stickLed?.steady(true);
    p.portLed?.steady(true);
    if (this.spinner) this.spinner.set(225, 1.2);
    if (p.lcd) p.lcd.textContent = 'READY';
  }

  async ejectOut() {
    const c = this.cfg, k = this.kind;
    synth.eject(k);
    this.dev.parts.led?.activity(0.7);
    if (this.spinner) this.spinner.set(0, 3);
    this.dev.parts.stickLed?.steady(false);
    this.dev.parts.portLed?.steady(false);
    // The hub stays lit while other sticks are still plugged in
    if (!this.dev.parts.others) this.dev.parts.hubLed?.steady(false);
    if (k === 'umd') {
      // Back round to the door, which opens to let the disc out
      if (this.spinner) this.spinner.set(0, 6);
      await this.flip(false);
      await this.door(true);
    }
    this.unseat();
    await play(this.flightBox, c.out.frames, { duration: c.out.duration, delay: k === 'umd' ? 0 : c.out.delay || 0, easing: c.out.easing });
    this.dev.parts.led?.steady(false);
  }

  async drop(delay = 0) {
    if (this.dropped) return;
    this.dropped = true;
    await dropDevice([this.back, this.front], delay);
  }

  async rise() {
    if (!this.dropped) return;
    this.dropped = false;
    await riseDevice([this.back, this.front]);
  }

  dispose() {
    this.token.cancel();
    this.spinner?.stop();
    this.jitter?.stop();
    Object.values(this.dev.parts).forEach((p) => p?.stopActivity?.());
    this.back.remove();
    this.front.remove();
    this.clip.remove();
  }
}

// ------------------------------------------------------------------- cards

let cardOpen = 0;
function interactive(on) {
  cardOpen += on ? 1 : -1;
  invoke('overlay_interactive', { on: cardOpen > 0 });
}

/** Shows a card; resolves with the action chosen ('close' on Esc / timeout). */
function showCard(card, { timeout = 0 } = {}) {
  stage.appendChild(card);
  interactive(true);
  play(card, [{ opacity: 0, transform: 'scale(.94) translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.9,.25,1)' });
  // The main action takes focus (Enter runs it), not the close button that comes first
  (card.querySelector('[data-act].primary') || card.querySelector('.footer [data-act], .btn[data-act]'))?.focus({ preventScroll: true });
  let resolve;
  const done = new Promise((r) => (resolve = r));
  let timer = null, hovering = false;
  const arm = () => { if (timeout && !hovering) { clearTimeout(timer); timer = setTimeout(() => resolve('close'), timeout); } };
  card.addEventListener('mouseenter', () => { hovering = true; clearTimeout(timer); });
  card.addEventListener('mouseleave', () => { hovering = false; arm(); });
  card.addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (a) resolve(a.dataset.act); });
  const onKey = (e) => { if (e.key === 'Escape') resolve('close'); };
  addEventListener('keydown', onKey);
  arm();
  const close = async () => {
    clearTimeout(timer);
    removeEventListener('keydown', onKey);
    await play(card, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97) translateY(6px)' }], { duration: 220, easing: 'ease-in' });
    card.remove();
    interactive(false);
  };
  return { done, close, resolve };
}

const CLOSE_X = '<button class="x" data-act="close" aria-label="Close" title="Close (Esc)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';

function titlebar(title, badge = '') {
  return `<div class="titlebar"><div class="lights"><button data-act="close" aria-label="Close"></button><span></span><span></span></div><span class="title">${esc(title)}</span>${badge}${CLOSE_X}</div>`;
}

/** "Don't show for this drive": only for a real drive Slotload can recognise again. */
function hideButton(media) {
  return media.deviceId && media.mount && !media.demo ? '<button class="btn ghost hide-dev" data-act="hide" title="Its animations stop; it still shows in the menu. Settings can bring it back.">Don\'t show for this drive</button>' : '';
}

function mediaThumb(media, size, scale) {
  const box = el('div', `width:${size}px;height:${size}px;flex-shrink:0;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:12px;background:#15171b`);
  const inner = el('div', `flex-shrink:0;transform:scale(${scale})`);
  inner.appendChild(renderMedia(media.kind, media.label).el);
  box.appendChild(inner);
  return box;
}

const DLG = { floppy: 0.2, cd: 0.17, dvd: 0.17, bd: 0.17, usb: 0.19, umd: 0.25, zip: 0.2, sd: 0.3 };

function askCard(media) {
  const c = el('div', 'left:420px;top:140px;width:440px;box-sizing:border-box;padding:22px;display:flex;flex-direction:column;gap:16px');
  c.className = 'card';
  c.insertAdjacentHTML('beforeend', `<div style="position:absolute;right:12px;top:12px">${CLOSE_X}</div>`);
  c.setAttribute('role', 'dialog');
  c.setAttribute('aria-label', `Run ${media.app}?`);
  const head = el('div', 'display:flex;align-items:center;gap:14px');
  head.appendChild(mediaThumb(media, 60, DLG[media.kind] || 0.2));
  head.appendChild(el('div', 'display:flex;flex-direction:column;gap:3px', `<span class="grotesk" style="font-size:20px;font-weight:700">Run ${esc(media.app || media.vol)}?</span><span class="muted" style="font-size:12.5px">${esc(media.kindLabel)} · ${esc(media.vol)}</span>`));
  c.appendChild(head);
  c.appendChild(el('p', 'margin:0;font-size:13px;line-height:1.5;color:#c9cdd4', media.openFile
    ? 'This label opens something on the drive:'
    : 'This label runs a command line. Slotload will run it in a shell from the drive\'s folder.'));
  const code = el('code');
  code.className = 'cmd';
  code.textContent = media.openFile ? media.openFile : `$ ${media.run}`;
  c.appendChild(code);
  // What the signature says (see signing.rs): signed by you or a key you trust, signed by a
  // stranger, changed after signing, or not signed at all.
  const SHIELD = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>';
  const WARN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17h.01"/></svg>';
  const sig = media.signature || (media.signed ? 'trusted' : 'none');
  const line = (color, icon, text) => el('div', `display:flex;align-items:center;gap:8px;font-size:12px;color:${color}`, `${icon}<span>${esc(text)}</span>`);
  c.appendChild(
    sig === 'trusted' ? line('#9fd8b4', SHIELD, media.signer === 'you' || !media.signer ? 'Signed with your Slotload key' : `Signed by ${media.signer}`)
    : sig === 'invalid' ? line('#ff8a80', WARN, 'This label was changed after it was signed. Don\'t run it unless you know why.')
    : sig === 'unknown' ? line('#ffb547', WARN, 'Signed by a key you don\'t trust. Only run it if you trust this media.')
    : line('#ffb547', WARN, 'Unsigned label. Only run it if you trust this media.'));
  c.appendChild(el('div', 'display:flex;justify-content:flex-end;gap:10px', `<button class="btn ghost" data-act="close">Do nothing</button><button class="btn" data-act="files">Just open files</button><button class="btn primary" data-act="run">${media.openFile ? 'Open' : 'Run'}</button>`));
  const hide = hideButton(media);
  if (hide) c.appendChild(el('div', 'display:flex;justify-content:flex-start;margin-top:-6px', hide));
  return c;
}

function sizeText(n) {
  if (n === Number.MAX_SAFE_INTEGER || n > 1e18) return 'folder';
  if (n >= 1e9) return (n / 1e9).toFixed(1) + ' GB';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + ' MB';
  if (n >= 1e3) return Math.round(n / 1e3) + ' KB';
  return n + ' B';
}

function filesCard(media) {
  const c = el('div', 'left:310px;top:130px;width:660px');
  c.className = 'card win';
  const files = media.files || [];
  const note = media.run
    ? 'Opened the files instead of running the label\'s launch command.'
    : 'No launch manifest on this disk, so nothing ran. The label still shows, and the files open instead.';
  const rows = files.map(([name, size], i) => `<div role="listitem" style="display:flex;align-items:center;gap:12px;padding:10px 6px;${i < files.length - 1 ? 'border-bottom:1px solid rgba(255,255,255,0.06);' : ''}font-size:13px">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#a3a8b1" stroke-width="1.8" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6"/></svg>
      <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(name)}</span><span class="muted" style="font-size:12px">${sizeText(size)}</span></div>`).join('');
  c.innerHTML = `${titlebar(media.vol)}
    <div style="padding:18px 20px;display:flex;flex-direction:column;gap:12px">
      <div style="display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border-radius:10px;background:#1f2229;font-size:13px;line-height:1.45;color:#c9cdd4">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9fb0ff" stroke-width="2" stroke-linecap="round" style="flex-shrink:0;margin-top:1px"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h0.01"/></svg>
        <span>${esc(note)}</span></div>
      <div role="list" style="display:flex;flex-direction:column">${rows || '<span class="muted" style="font-size:13px;padding:6px">Empty</span>'}</div>
    </div>
    <div class="footer"><div class="footer-left">${hideButton(media)}${media.mount && !media.hasManifest && !media.demo ? '<button class="btn ghost" data-act="label">Make a label…</button>' : ''}</div><button class="btn ghost" data-act="close">Do nothing</button><button class="btn ghost" data-act="open">Open in ${navigator.platform.startsWith('Mac') ? 'Finder' : 'file manager'}</button><button class="btn solid" data-act="eject">Eject ${esc(media.vol)}</button>${media.openWith ? `<button class="btn primary" data-act="openwith">${esc(openVerb(media))}</button>` : ''}</div>`;
  return c;
}

/** "Play in Music", "Watch in VLC", "Open in Photos". */
function openVerb(m) {
  const verb = m.content === 'audio-cd' ? 'Play in' : m.content === 'dvd-video' || m.content === 'bd-video' ? 'Watch in' : 'Open in';
  return `${verb} ${m.openWith}`;
}

function umdCard(media) {
  const u = media.umd || {};
  const c = el('div', 'left:290px;top:92px;width:700px');
  c.className = 'card win';
  const field = (k, v, mono) => `<div style="display:flex;flex-direction:column;gap:4px"><span class="muted" style="font-size:11.5px">${k}</span><span style="font-size:13px;font-weight:500${mono ? ";font-family:'JetBrains Mono',monospace" : ''}">${esc(v || '—')}</span></div>`;
  const icon = u.iconUrl
    ? `<img src="${u.iconUrl}" alt="" style="width:144px;height:80px;border-radius:8px;border:1px solid rgba(255,255,255,0.18);box-shadow:0 10px 24px rgba(0,0,0,0.45);object-fit:cover">`
    : `<div style="width:144px;height:80px;box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:0 12px;border-radius:8px;background:#13263b;border:1px solid rgba(255,255,255,0.18);box-shadow:0 10px 24px rgba(0,0,0,0.45);color:#ffd166"><svg width="38" height="38" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><rect x="12" y="40" width="40" height="14" rx="4"/><path d="M32 40L28 20"/><circle cx="27" cy="14" r="6"/><circle cx="44" cy="47" r="2.5"/></svg><span class="grotesk" style="font-size:15px;font-weight:700;line-height:1;color:#e8f4ff">${esc((u.title || media.vol).split(' ').slice(0, 2).join('\n'))}</span></div>`;
  const hero = u.backgroundUrl
    ? `background-image:linear-gradient(180deg, rgba(13,27,42,0.25), rgba(13,27,42,0.85)), url(${u.backgroundUrl});background-size:cover;background-position:center`
    : 'background-color:#0d1b2a;background-image:repeating-linear-gradient(115deg, rgba(255,209,102,0.07) 0 2px, transparent 2px 22px)';
  c.innerHTML = `${titlebar(media.vol, '<span style="padding:3px 8px;border-radius:6px;background:#22303f;font:500 10.5px/1.3 \'JetBrains Mono\',monospace;color:#9fd0ff">USB MASS STORAGE</span>')}
    <div style="display:flex;align-items:flex-end;gap:18px;height:128px;box-sizing:border-box;padding:0 22px 18px;${hero}">
      <div style="flex-shrink:0">${icon}</div>
      <div style="display:flex;flex-direction:column;gap:6px;min-width:0"><span class="mono" style="font-size:10.5px;font-weight:600;letter-spacing:0.14em;color:#ffd166">${esc(u.category || 'UMD GAME')}</span><span class="grotesk" style="font-size:28px;font-weight:700;line-height:1.05;color:#fff">${esc(u.title || media.app || media.vol)}</span></div>
    </div>
    <div style="padding:18px 22px;display:flex;flex-direction:column;gap:16px">
      <div style="display:grid;grid-template-columns:repeat(3, minmax(0, 1fr));gap:14px 18px">
        ${field('Disc ID', u.discId, true)}${field('Region', u.region)}${field('Size', u.size)}
        ${field('Disc version', u.discVersion, true)}${field('Needs firmware', u.firmware, true)}${field('Parental level', u.parental)}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${(u.files || []).map((f) => `<span class="chip">${esc(f)}</span>`).join('')}</div>
      <span class="mono muted" style="font-size:11.5px">Read-only · ${esc(media.mount || '')} · ${media.emulator ? `${esc(media.emulator)} streams it straight from the disc` : 'open UMD9660.ISO in PPSSPP to play'}</span>
    </div>
    <div class="footer"><div class="footer-left">${hideButton(media)}</div><button class="btn ghost" data-act="close">Do nothing</button><button class="btn ghost" data-act="open">Open volume</button><button class="btn solid" data-act="eject">Eject</button>${media.emulator ? `<button class="btn primary" data-act="emulate">Play in ${esc(media.emulator)}</button>` : ''}</div>`;
  return c;
}

// ---------------------------------------------------------- cabled devices

/**
 * A device that comes with a cable (a music player, an e-reader, a phone): it pops up, settles
 * on the desk beside the hub, the cable runs across and its plug clicks into a port. Same
 * interface as Scene, so the cards and the eject sequences work with either.
 */
class TetherScene {
  constructor(media, hub = null) {
    this.media = media;
    this.kind = media.kind;
    if (hub?.port == null) hub = { port: 0, others: [] };
    this.token = new Token();
    this.dev = buildDevice('usb', media, hub);
    this.back = el('div', 'position:absolute;inset:0;z-index:12;pointer-events:none');
    this.front = el('div', 'position:absolute;inset:0;z-index:13;pointer-events:none');
    const p = this.dev.parts;
    // Where it rests: on the desk to the left of the hub, its bottom level with the hub's top
    const d = DIMS[this.kind];
    // About as tall as a phone on the desk; wide things (a wheel, pedals) a little smaller
    this.scale = Math.min(0.6, 160 / d.h, 175 / d.w);
    const L = p.layout;
    this.rest = { x: Math.max(110, L.left - 120), y: 700 - (d.h * this.scale) / 2 - 6 };
    // The cable: from the device's connector, drooping behind the hub, up into the plug
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '1280');
    svg.setAttribute('height', '800');
    svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible';
    // The cable: out of the device's side, up over the hub and straight down into its plug
    const half = (d.w * this.scale) / 2;
    const x0 = this.rest.x + half - 4, y0 = this.rest.y + (d.h * this.scale) * 0.2, x1 = p.portX, y1 = 614;
    const lift = Math.max(90, Math.min(170, (x1 - x0) * 0.35));
    const dPath = `M ${x0} ${y0} C ${x0 + 60} ${y0}, ${x1} ${y1 - lift}, ${x1} ${y1}`;
    this.cable = document.createElementNS(ns, 'path');
    this.cable.setAttribute('d', dPath);
    this.cable.setAttribute('stroke', '#2a2c31');
    this.cable.setAttribute('stroke-width', '6');
    this.cable.setAttribute('fill', 'none');
    this.cable.setAttribute('stroke-linecap', 'round');
    svg.appendChild(this.cable);
    this.back.appendChild(svg);
    this.back.appendChild(this.dev.back);
    this.front.appendChild(this.dev.front);
    this.len = 0;
    // The device itself, over the hub
    this.box = el('div', 'position:absolute;left:640px;top:330px;opacity:0;will-change:transform;filter:drop-shadow(0 22px 28px rgba(0,0,0,0.5))');
    this.drawn = renderMedia(this.kind, media.label);
    this.box.appendChild(this.drawn.el);
    this.front.appendChild(this.box);
    stage.append(this.back, this.front);
    this.len = this.cable.getTotalLength();
    this.cable.style.strokeDasharray = `${this.len}`;
    this.cable.style.strokeDashoffset = `${this.len}`;
    this.dropped = false;
    this.spinner = null;
  }

  sleep(ms) { return sleep(ms, this.token); }
  restTransform() { return `translate(-50%,-50%) translate(${this.rest.x - 640}px, ${this.rest.y - 330}px) scale(${this.scale})`; }

  async present() {
    dimTo(0.62);
    riseDevice([this.back, this.front]);
    synth.pop();
    this.box.style.opacity = '1';
    const [frames, duration] = springFrames((p) => ({ transform: `translate(-50%,-50%) scale(${lerp(0.2, 1, p)}) rotate(${lerp(-8, 0, Math.min(1.15, p))}deg)`, opacity: Math.min(1, p * 1.8) }), { stiffness: 170, damping: 13 });
    play(this.box, frames, { duration });
    await this.sleep(350);
    const m = this.media;
    this.caption = pill('caption', `<span class="dot" style="background:${esc(m.accent)}"></span><span style="font-size:13px;font-weight:600">${esc(m.kindLabel)} plugged in</span><span style="font-size:12.5px;color:#a3a8b1">${esc(m.caption)}</span>`);
    return this.sleep(800);
  }

  async insert() {
    this.caption?.remove();
    // Down onto the desk beside the hub
    await play(this.box, [{ transform: 'translate(-50%,-50%) scale(1)' }, { transform: this.restTransform() }], { duration: 750, easing: 'cubic-bezier(.45,0,.3,1)' });
    // The cable runs to the hub, and the plug clicks in
    await play(this.cable, [{ strokeDashoffset: this.len }, { strokeDashoffset: 0 }], { duration: 650, easing: 'cubic-bezier(.4,0,.2,1)' });
    const p = this.dev.parts;
    p.plug.style.opacity = '1';
    setTimeout(() => !this.token.cancelled && synth.usbIn(), 120);
    await play(p.plug, [{ transform: 'translateY(-18px)' }, { transform: 'translateY(2px)', offset: 0.8 }, { transform: 'translateY(0)' }], { duration: 260, easing: 'cubic-bezier(.5,0,.6,1)' });
    p.portLed?.steady(true);
    p.hubLed?.steady(true);
    // The screen wakes
    play(this.drawn.parts.label, [{ filter: 'brightness(0.35)' }, { filter: 'brightness(1)' }], { duration: 500, easing: 'ease-out' });
    return this.sleep(250);
  }

  seat() {
    this.box.style.opacity = '1';
    this.box.animate([{ transform: this.restTransform() }], { duration: 0, fill: 'forwards' });
    this.cable.style.strokeDashoffset = '0';
    this.dev.parts.plug.style.opacity = '1';
    this.dev.parts.portLed?.steady(true);
    this.dev.parts.hubLed?.steady(true);
  }

  async read(status) {
    const readout = status.el.querySelector('.readout');
    const m = this.media;
    readout.textContent = `Connecting to ${m.vol}`;
    const led = this.dev.parts.portLed;
    let on = false;
    const iv = setInterval(() => { on = !on; led?.set(on); }, 120);
    await this.sleep(700);
    readout.textContent = TETHERED_DRIVES.has(this.kind) ? `Mounting ${m.vol}${m.fs ? ' · ' + m.fs : ''}` : `Connected · ${m.vol}`;
    await this.sleep(800);
    clearInterval(iv);
    led?.steady(true);
  }

  async ejectOut() {
    synth.eject('usb');
    const p = this.dev.parts;
    p.portLed?.steady(false);
    if (!p.others) p.hubLed?.steady(false);
    await play(p.plug, [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-20px)', opacity: 1 }], { duration: 220, easing: 'ease-out' });
    p.plug.style.opacity = '0';
    play(this.cable, [{ strokeDashoffset: 0 }, { strokeDashoffset: this.len }], { duration: 500, easing: 'cubic-bezier(.4,0,.6,1)' });
    await play(this.box, [{ transform: this.restTransform(), opacity: 1 }, { transform: `translate(-50%,-50%) translate(${this.rest.x - 640}px, ${this.rest.y - 330 - 140}px) scale(${this.scale * 1.08})`, opacity: 0 }], { duration: 700, delay: 250, easing: 'cubic-bezier(.3,.6,.3,1)' });
  }

  async drop(delay = 0) {
    if (this.dropped) return;
    this.dropped = true;
    await dropDevice([this.back, this.front], delay);
  }

  async rise() {
    if (!this.dropped) return;
    this.dropped = false;
    await riseDevice([this.back, this.front]);
  }

  dispose() {
    this.token.cancel();
    this.back.remove();
    this.front.remove();
    this.caption?.remove();
  }
}

async function tetherInsertSeq(media, opts, hub) {
  const s = new TetherScene(media, hub);
  scene = s;
  await s.present();
  if (s.token.cancelled) return;
  await s.insert();
  if (s.token.cancelled) return;
  if (s.gone) return removed(s);
  const status = pill('status', '<span class="dot blink" style="width:7px;height:7px;background:#7dffb0"></span><span class="readout"></span>');
  await s.read(status);
  status.remove();
  if (s.gone) return removed(s);
  // A phone, a microphone, a wheel...: no drive to open, so it says hello and steps aside
  if (!TETHERED_DRIVES.has(media.kind)) {
    const p = pill('caption', `<span class="dot" style="background:${esc(media.accent)}"></span><span style="font-size:13px;font-weight:600">${esc(media.vol)}</span><span style="font-size:12.5px;color:#a3a8b1">${esc(media.kindLabel)} connected</span>`, 470);
    dimTo(0.4);
    await s.sleep(1600);
    p.remove();
    return finish(s);
  }
  await after(s, opts);
}

async function tetherEjectSeq(media, hub) {
  if (media.mount && ejecting.delete(media.mount)) return;
  const s = new TetherScene(media, hub);
  scene = s;
  s.seat();
  dimTo(0.62);
  await riseDevice([s.back, s.front]);
  await s.sleep(250);
  await s.ejectOut();
  await s.drop();
  await finish(s, true);
}

// ------------------------------------------------------------- sequences

let scene = null;          // the visit on screen
let cardCtl = null;        // its card, if one is up
const ejecting = new Set(); // mounts we're ejecting ourselves (their removal event is expected)

async function insertSeq(media, opts, hub) {
  if (TETHERED.has(media.kind)) return tetherInsertSeq(media, opts, hub);
  const s = new Scene(media, hub);
  scene = s;
  await s.present();
  if (s.token.cancelled) return;
  await s.insert();
  if (s.token.cancelled) return;
  if (s.gone) return removed(s);
  const status = pill('status', '<span class="dot blink" style="width:7px;height:7px;background:#ffb547"></span><span class="readout"></span>');
  await s.read(status);
  status.remove();
  if (s.token.cancelled) return;
  if (s.gone) return removed(s);
  await after(s, opts);
}

/** The media was ejected or unplugged outside Slotload while it was on screen. */
async function removed(s) {
  dimTo(0.62);
  await s.rise();
  await s.sleep(150);
  await s.ejectOut();
  await s.drop();
  return finish(s, true);
}

/** The card after reading, and what the user picks on it. */
async function after(s, opts) {
  const m = s.media;
  let action;
  if (opts.quick) { await s.sleep(500); return finish(s); }
  const launches = m.run || m.openFile;
  if (launches && opts.askBeforeLaunch) {
    cardCtl = showCard(askCard(m));
    action = await cardCtl.done;
    await cardCtl.close();
    cardCtl = null;
    if (action === 'eject-external') return removed(s);
    if (action === 'hide') { hideDevice(m); return finish(s); }
    if (action === 'run') return launched(s, opts);
    if (action === 'close') return finish(s);
  } else if (launches) {
    return launched(s, opts);
  }
  // "Open automatically" for this kind of content (Settings → Open with): straight to the app
  if (m.openWith && m.autoOpen && !opts.demo) return openWith(s, opts);
  // Files (or the UMD's details): the drive steps aside while the card is up.
  dimTo(0.4);
  s.drop(1400);
  cardCtl = showCard(m.kind === 'umd' ? umdCard(m) : filesCard(m), { timeout: 12000 });
  action = await cardCtl.done;
  await cardCtl.close();
  cardCtl = null;
  // "Open in Finder" opens the drive's window and the card goes away
  if (action === 'open' && m.mount) invoke('open_volume', { mount: m.mount });
  if (action === 'eject') return ejectNow(s, opts);
  if (action === 'eject-external') return removed(s);
  if (action === 'emulate') return emulate(s, opts);
  if (action === 'hide') hideDevice(m);
  if (action === 'openwith') return openWith(s, opts, true);
  // "Make a label…": Label Studio opens on this drive. Nothing is written until the user
  // presses Write there and confirms.
  if (action === 'label') invoke('open_window', { view: 'studio', query: `mount=${encodeURIComponent(m.mount)}` });
  return finish(s);
}

/** Opens the disc or card in its app (see openwith.rs); the media stays in. */
async function openWith(s, opts, dropped = false) {
  const m = s.media;
  if (!opts.demo && m.mount) {
    try { await invoke('open_media', { mount: m.mount }); }
    catch (e) { const p = pill('caption', `<span class="dot" style="background:#ff6b6b"></span><span style="font-size:13px">Couldn't open it: ${esc(e)}</span>`, 470); await s.sleep(2600); p.remove(); return finish(s, dropped); }
  }
  const p = pill('caption', `<span class="dot" style="background:${esc(m.accent)}"></span><span style="font-size:13px;font-weight:600">${esc(openVerb(m).replace(' in ', 'ing in '))}</span><span style="font-size:12.5px;color:#a3a8b1">${esc(m.vol)}</span>`, 470);
  dimTo(0.4);
  await s.sleep(1500);
  p.remove();
  return finish(s, dropped);
}

function hideDevice(m) {
  invoke('hide_device', { id: m.deviceId, name: m.vol, kindLabel: m.kindLabel });
}

/** "Play in PPSSPP": start the emulator on the disc image; the disc stays in. */
async function emulate(s, opts) {
  const m = s.media;
  synth.launch();
  if (!opts.demo && m.mount) {
    try { await invoke('play_in_emulator', { mount: m.mount }); }
    catch (e) { const p = pill('caption', `<span class="dot" style="background:#ff6b6b"></span><span style="font-size:13px">Couldn't start ${esc(m.emulator)}: ${esc(e)}</span>`, 470); await s.sleep(2600); p.remove(); return finish(s, true); }
  }
  const p = pill('caption', `<span class="dot" style="background:${esc(m.accent)}"></span><span style="font-size:13px;font-weight:600">Playing ${esc(m.umd?.title || m.vol)}</span><span style="font-size:12.5px;color:#a3a8b1">in ${esc(m.emulator)}</span>`, 470);
  await s.sleep(1600);
  p.remove();
  return finish(s, true);
}

async function launched(s, opts) {
  const m = s.media;
  synth.launch();
  if (!opts.demo && m.mount) {
    try { await (m.openFile ? invoke('open_on_drive', { mount: m.mount }) : invoke('launch', { mount: m.mount, command: m.run })); }
    catch (e) { const p = pill('caption', `<span class="dot" style="background:#ff6b6b"></span><span style="font-size:13px">Couldn't run it: ${esc(e)}</span>`, 470); await s.sleep(2600); p.remove(); return finish(s); }
  }
  const p = pill('caption', `<span class="dot" style="background:${esc(m.accent)}"></span><span style="font-size:13px;font-weight:600">${m.openFile ? 'Opening' : 'Running'} ${esc(m.app || m.vol)}</span><span style="font-size:12.5px;color:#a3a8b1">from ${esc(m.vol)}</span>`, 470);
  dimTo(0.4);
  await s.sleep(1800);
  p.remove();
  return finish(s);
}

/** Eject from a card: the drive comes back up, the media flies out, the drive leaves. */
async function ejectNow(s, opts) {
  let result = Promise.resolve(null);
  if (s.media.mount && !opts.demo) {
    ejecting.add(s.media.mount);
    result = invoke('eject_volume', { mount: s.media.mount }).then(() => null, (e) => { ejecting.delete(s.media.mount); return String(e); });
  }
  dimTo(0.62);
  await s.rise();
  await s.sleep(200);
  // The OS has to agree first: a busy volume stays put, and so does the media on screen.
  const err = await result;
  if (err) {
    const p = pill('caption', `<span class="dot" style="background:#ff6b6b"></span><span style="font-size:13px;font-weight:600">Couldn't eject ${esc(s.media.vol)}</span><span style="font-size:12.5px;color:#a3a8b1">It may be in use. Close any files on it and try again.</span>`, 470);
    await s.sleep(2800);
    p.remove();
    await s.drop();
    return finish(s, true);
  }
  await s.ejectOut();
  await s.drop();
  return finish(s, true);
}

async function finish(s, alreadyDropped = false) {
  if (!alreadyDropped) s.drop();
  await dimTo(0, 420);
  s.dispose();
  if (scene === s) scene = null;
}

/** A volume left without us ejecting it: show it coming out of its drive. */
async function ejectSeq(media, hub) {
  if (TETHERED.has(media.kind)) return tetherEjectSeq(media, hub);
  if (media.mount && ejecting.delete(media.mount)) return;
  const s = new Scene(media, hub);
  scene = s;
  // Start settled: media seated, drive idle
  const c = s.cfg;
  s.flightBox.style.opacity = '1';
  s.flightBox.animate([{ transform: c.in.frames[c.in.frames.length - 1].transform }], { duration: 0, fill: 'forwards' });
  s.seat();
  if (s.dev.parts.door) s.dev.parts.door.style.transform = 'perspective(800px) rotateX(0deg)';
  if (s.dev.parts.wellDisc) s.dev.parts.wellDisc.style.opacity = '0.85';
  s.dev.parts.stickLed?.steady(true);
  s.dev.parts.hubLed?.steady(true);
  s.dev.parts.portLed?.steady(true);
  if (s.dev.parts.lcd) s.dev.parts.lcd.textContent = 'READY';
  s.spinner?.set(225, 50);
  dimTo(0.62);
  await riseDevice([s.back, s.front]);
  await s.sleep(250);
  await s.ejectOut();
  await s.drop();
  await finish(s, true);
}

// ------------------------------------------------------------------- queue

const queue = [];
let running = false;

async function pump() {
  if (running) return;
  running = true;
  while (queue.length) {
    const job = queue.shift();
    try { await job(); } catch (e) { console.error(e); }
  }
  running = false;
  if (cardOpen > 0) { cardOpen = 0; }
  invoke('overlay_done');
}

function enqueue(job, tag) {
  if (tag) job.tag = tag;
  queue.push(job);
  pump();
}

function configure(opts) {
  synth.enabled = !!opts.sound;
}

/** The kind a play will use: a pack on a built-in drive borrows its base. */
function resolved(media, pack) {
  return pack?.base && (FLIGHT[driveOf(pack.base)] || TETHERED.has(pack.base)) ? { ...media, kind: pack.base } : media;
}

/** Whether it goes into the hub (a stick, or a device on a cable), where bursts happen. */
function hubbed(media, pack) {
  const m = resolved(media, pack);
  if (pack && !pack.base) return false; // a pack that draws its own
  return m.kind === 'usb' || TETHERED.has(m.kind);
}

function onInsert(payload, demo = false) {
  if (hubbed(payload.media, payload.pack)) return gather('in', payload, demo);
  playInsert(payload, demo);
}

function playInsert({ media, pack, hub, sound, askBeforeLaunch }, demo = false) {
  enqueue(async () => {
    configure({ sound: sound && media.insertSound !== false });
    const opts = { askBeforeLaunch, demo };
    // A pack on a built-in drive plays its choreography; any other pack draws its own
    if (pack?.base && (FLIGHT[driveOf(pack.base)] || TETHERED.has(pack.base))) media = { ...media, kind: pack.base };
    else if (pack && !FLIGHT[driveOf(media.kind)] && !TETHERED.has(media.kind)) return runPack({ stage, media, pack, synth, opts, dimTo, showCard, filesCard, invoke });
    return insertSeq(media, opts, hub);
  }, !demo && media.mount ? { insert: media.mount } : null);
}

function onEject(payload) {
  const { media } = payload;
  // The media on screen is being removed (Finder, the drive's own button, pulled out):
  // cut its card short, or end its insert early, and show it coming out.
  if (scene && scene.media.mount && scene.media.mount === media.mount && !ejecting.has(media.mount)) {
    if (cardCtl) cardCtl.resolve('eject-external');
    else scene.gone = true;
    return;
  }
  // Inserted and removed before its turn came: show neither.
  const waiting = queue.findIndex((j) => j.tag?.insert === media.mount);
  if (waiting >= 0 && !ejecting.has(media.mount)) {
    queue.splice(waiting, 1);
    return;
  }
  if (media.mount && dropGathered(media.mount)) return;
  // Pulled out while a burst lists it: its row says so
  if (media.mount && burst?.dir === 'in' && burst.gone(media.mount)) return;
  if (hubbed(media, payload.pack)) return gather('out', payload);
  playEject(payload);
}

function playEject({ media, pack, hub, sound }) {
  enqueue(async () => {
    configure({ sound: sound && media.insertSound !== false });
    // A pack on a built-in drive plays its choreography; any other pack draws its own
    if (pack?.base && (FLIGHT[driveOf(pack.base)] || TETHERED.has(pack.base))) media = { ...media, kind: pack.base };
    else if (pack && !FLIGHT[driveOf(media.kind)] && !TETHERED.has(media.kind)) return runPack({ stage, media, pack, synth, opts: { eject: true }, dimTo, showCard, filesCard, invoke });
    return ejectSeq(media, hub);
  });
}

// ------------------------------------------------------------------ bursts
//
// A hub full of things plugged in at once (or pulled out at once) arrives as a run of events a
// moment apart. Playing each one's own animation would keep the user watching for half a
// minute, so a run of two or more shares one: a panel that lists them, each with its picture.

const BURST_WAIT = 450;      // how long a hub insert waits to see if more follow
const BURST_MAX_WAIT = 2000; // never hold the first one longer than this
const gathering = { in: null, out: null }; // { items, timer, since, demo }
let burst = null;            // the panel on screen, which takes late arrivals in the same direction

function gather(dir, payload, demo = false) {
  if (burst?.dir === dir && burst.open) return burst.add(payload);
  const g = (gathering[dir] ||= { items: [], timer: null, since: performance.now(), demo });
  g.items.push(payload);
  clearTimeout(g.timer);
  const wait = Math.max(0, Math.min(BURST_WAIT, g.since + BURST_MAX_WAIT - performance.now()));
  g.timer = setTimeout(() => flush(dir), wait);
}

function flush(dir) {
  const g = gathering[dir];
  gathering[dir] = null;
  if (!g?.items.length) return;
  if (g.items.length === 1) return dir === 'in' ? playInsert(g.items[0], g.demo) : playEject(g.items[0]);
  enqueue(() => burstSeq(dir, g.items, g.demo));
}

/** An insert or eject still waiting to be gathered: forget it (it came and went unseen). */
function dropGathered(mount) {
  for (const dir of ['in', 'out']) {
    const g = gathering[dir];
    const i = g ? g.items.findIndex((p) => p.media.mount === mount) : -1;
    if (i >= 0) { g.items.splice(i, 1); return true; }
  }
  return false;
}

const plural = (n, kinds) => `${n} ${kinds.every((k) => k === 'usb') ? 'drives' : 'devices'}`;
const opens = (m) => m.mount && !m.demo && (m.kind === 'usb' || TETHERED_DRIVES.has(m.kind));

async function burstSeq(dir, items, demo) {
  const token = new Token();
  const anySound = items.some((p) => p.sound && p.media.insertSound !== false);
  configure({ sound: anySound });
  // Ejects we started ourselves already played their own animation
  if (dir === 'out') items = items.filter((p) => !(p.media.mount && ejecting.delete(p.media.mount)));
  if (!items.length) return;
  if (dir === 'out' && items.length === 1) return ejectSeq(resolved(items[0].media, items[0].pack), items[0].hub);

  const panel = el('div', 'left:640px;top:150px;width:440px;transform:translateX(-50%);display:flex;flex-direction:column');
  panel.className = 'card';
  panel.setAttribute('role', 'status');
  const head = el('div', 'display:flex;align-items:center;gap:12px;padding:18px 20px 12px');
  head.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffb547" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v13"/><path d="M9 6l3-3 3 3"/><path d="M6 10v3a3 3 0 0 0 3 3h3M18 8v4a3 3 0 0 1-3 3h-3"/><circle cx="6" cy="9" r="1.4"/><rect x="16.6" y="6" width="2.8" height="2.8" rx=".4"/><circle cx="12" cy="19" r="2"/></svg><span class="grotesk" style="font-size:18px;font-weight:700;flex:1"></span>`;
  const title = head.querySelector('span');
  const list = el('div', 'display:flex;flex-direction:column;padding:0 12px 14px;max-height:430px;overflow-y:auto');
  list.setAttribute('role', 'list');
  panel.append(head, list);

  const rows = new Map(); // mount -> row
  const shown = [];
  const setTitle = () => { title.textContent = `${plural(shown.length, shown.map((m) => m.kind))} ${dir === 'in' ? 'plugged in' : 'unplugged'}`; };
  const addRow = (payload, delay) => {
    const m = resolved(payload.media, payload.pack);
    shown.push(m);
    setTitle();
    const d = DIMS[m.kind] || DIMS.usb;
    const row = el('div', 'display:flex;align-items:center;gap:12px;padding:8px;border-radius:10px;opacity:0');
    row.setAttribute('role', 'listitem');
    row.appendChild(mediaThumb(m, 46, 40 / Math.max(d.w, d.h)));
    row.appendChild(el('div', 'flex:1;min-width:0;display:flex;flex-direction:column;gap:2px',
      `<span style="font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.vol)}</span><span class="muted" style="font-size:12px">${esc(m.kindLabel)}</span>`));
    if (dir === 'in' && opens(m)) row.insertAdjacentHTML('beforeend', `<button class="btn ghost" data-act="open" data-mount="${esc(m.mount)}">Open</button>`);
    else row.insertAdjacentHTML('beforeend', `<span class="dot" style="background:${esc(m.accent || '#ffb547')}"></span>`);
    list.appendChild(row);
    if (m.mount) rows.set(m.mount, row);
    setTimeout(() => {
      if (token.cancelled) return;
      play(row, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: dir === 'in' ? 1 : 0.75, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'forwards' });
      list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
    }, delay);
    return opens(m);
  };

  // One sound for the lot, not one per device
  dimTo(0.55);
  stage.appendChild(panel);
  play(panel, [{ opacity: 0, transform: 'translateX(-50%) scale(.94) translateY(10px)' }, { opacity: 1, transform: 'translateX(-50%)' }], { duration: 380, easing: 'cubic-bezier(.2,.9,.25,1)' });
  if (dir === 'in') { synth.pop(); setTimeout(() => !token.cancelled && synth.usbIn(), 160); }
  else synth.eject('usb');
  let actionable = false;
  items.forEach((p, i) => { actionable = addRow(p, 120 + i * 90) || actionable; });

  // A drive in the list can be opened from here; otherwise it's a glance, and clicks go through
  let resolve;
  const done = new Promise((r) => (resolve = r));
  let timer = null, hovering = false, interactiveOn = false;
  const holdFor = () => (actionable ? 9000 : Math.min(6000, 2600 + shown.length * 300));
  const arm = () => { clearTimeout(timer); if (!hovering) timer = setTimeout(() => resolve(), holdFor()); };
  const goInteractive = () => {
    if (interactiveOn || !actionable) return;
    interactiveOn = true;
    interactive(true);
    panel.insertAdjacentHTML('afterbegin', `<div style="position:absolute;right:12px;top:12px">${CLOSE_X}</div>`);
  };
  goInteractive();
  panel.addEventListener('mouseenter', () => { hovering = true; clearTimeout(timer); });
  panel.addEventListener('mouseleave', () => { hovering = false; arm(); });
  panel.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'close') return resolve();
    if (a.dataset.act === 'open' && a.dataset.mount) {
      invoke('open_volume', { mount: a.dataset.mount });
      a.textContent = 'Opened';
      a.disabled = true;
    }
  });
  const onKey = (e) => { if (e.key === 'Escape') resolve(); };
  addEventListener('keydown', onKey);
  arm();

  burst = {
    dir,
    open: true,
    // More of the same arriving while it's up: one more row, and a little more time
    add(payload) {
      if (dir === 'out' && payload.media.mount && ejecting.delete(payload.media.mount)) return;
      if (addRow(payload, 0)) { actionable = true; goInteractive(); }
      if (dir === 'in') synth.usbIn(); else synth.eject('usb');
      arm();
    },
    // Unplugged while listed: its row fades and says so
    gone(mount) {
      const row = rows.get(mount);
      if (!row) return false;
      row.querySelector('[data-act]')?.remove();
      row.querySelector('.muted').textContent = 'Unplugged';
      play(row, [{ opacity: 1 }, { opacity: 0.4 }], { duration: 300, fill: 'forwards' });
      return true;
    },
  };

  await done;
  burst.open = false;
  clearTimeout(timer);
  removeEventListener('keydown', onKey);
  await play(panel, [{ opacity: 1, transform: 'translateX(-50%)' }, { opacity: 0, transform: 'translateX(-50%) scale(.97) translateY(6px)' }], { duration: 220, easing: 'ease-in' });
  token.cancel();
  panel.remove();
  if (interactiveOn) interactive(false);
  burst = null;
  await dimTo(0, 420);
}

/**
 * The hub demo: four unlabelled sticks (so each shows its own volume name) fill the ports one
 * by one, then come out in a different order, each from its own port.
 */
const HUB_STICKS = ['SANDISK', 'BACKUPS', 'PHOTOS_2024', 'KINGSTON'];
const STICK_COLOURS = ['#3a6df0', '#f06a2a', '#2fbf71', '#7c4dff'];
function demoStick(vol, i) {
  const size = Math.floor(Math.max(8, Math.min(15, 84 / (vol.length * 0.62))));
  return {
    kind: 'usb', vol, kindLabel: 'USB drive', app: '', run: '', accent: '#ffb547', mount: '', files: [], fs: 'exfat',
    caption: 'No label, showing its volume name',
    label: { body: STICK_COLOURS[i], labelBg: '#ffffff', lined: false, items: [{ id: 't1', type: 'text', text: vol, font: 'grotesk', weight: 700, size, color: '#16181c', x: 4, y: 40, w: 92, align: 'center' }] },
  };
}
function hubDemo({ sound }) {
  const sticks = HUB_STICKS.map(demoStick);
  const hubOf = (port, plugged) => ({ port, others: plugged.filter((p) => p !== port).map((p) => ({ port: p, vol: sticks[p].vol, label: sticks[p].label })) });
  const plugged = [];
  for (let i = 0; i < sticks.length; i++) {
    const hub = hubOf(i, [...plugged, i]);
    plugged.push(i);
    enqueue(async () => { configure({ sound }); return insertSeq(sticks[i], { demo: true, quick: true }, hub); });
  }
  for (const i of [1, 3, 0, 2]) {
    const hub = hubOf(i, plugged.slice());
    plugged.splice(plugged.indexOf(i), 1);
    enqueue(async () => { configure({ sound }); return ejectSeq(sticks[i], hub); });
  }
}

/** The devices demo: a microphone, webcam, stream controller, wheel, pedals and a controller
 * plug in one after another, so the hub grows past its four ports, then leave. */
const DEVICE_DEMO = ['keyboard', 'mic', 'cam', 'deck', 'wheel', 'pedals'];
function devicesDemo({ sound }) {
  const devs = DEVICE_DEMO.map((id, i) => ({ files: [], mount: `usb:demo-${i}`, demo: true, ...SAMPLES['dev_' + id] }));
  const hubOf = (port, plugged) => ({ port, others: plugged.filter((p) => p !== port).map((p) => ({ port: p, vol: devs[p].vol, label: devs[p].label, kind: devs[p].kind })) });
  const plugged = [];
  devs.forEach((m, i) => {
    const hub = hubOf(i, [...plugged, i]);
    plugged.push(i);
    enqueue(async () => { configure({ sound }); return insertSeq(m, { demo: true, quick: true }, hub); });
  });
  for (const i of [2, 5, 0, 4, 1, 3]) { // out in a different order
    const hub = hubOf(i, plugged.slice());
    plugged.splice(plugged.indexOf(i), 1);
    enqueue(async () => { configure({ sound }); return ejectSeq(devs[i], hub); });
  }
}

/** The burst demo: a hub with four things on it goes in, then comes out, all at once. */
function burstDemo({ sound }) {
  const devs = ['dev_keyboard', 'dev_mic', 'dev_cam'].map((id, i) => ({ files: [], mount: `usb:burst-${i}`, demo: true, ...SAMPLES[id] }));
  const all = [...devs, { ...demoStick('BACKUPS', 1), mount: 'burst-stick', demo: true }];
  all.forEach((media, i) => setTimeout(() => onInsert({ media, sound }, true), i * 60));
  setTimeout(() => all.forEach((media) => onEject({ media, sound })), 9000);
}

if (tauri) {
  tauri.event.listen('slot://insert', (e) => onInsert(e.payload));
  tauri.event.listen('slot://eject', (e) => onEject(e.payload));
  tauri.event.listen('slot://demo', (e) => {
    if (e.payload.id === 'hub') return hubDemo(e.payload);
    if (e.payload.id === 'devices') return devicesDemo(e.payload);
    if (e.payload.id === 'burst') return burstDemo(e.payload);
    // Label Studio's "Try the insert": the label being designed, as demo media
    if (e.payload.media) return onInsert({ media: { files: [], mount: '', insertSound: true, demo: true, ...e.payload.media }, pack: e.payload.pack, sound: e.payload.sound, askBeforeLaunch: e.payload.askBeforeLaunch }, true);
    const m = SAMPLES[e.payload.id];
    if (m) onInsert({ media: { files: [], mount: '', insertSound: true, ...m }, sound: e.payload.sound, askBeforeLaunch: e.payload.askBeforeLaunch }, true);
  });
} else {
  // Opened in a plain browser (development): ?demo=starfall plays a sample.
  const id = new URLSearchParams(location.search).get('demo');
  document.body.style.background = '#2a2d33';
  if (id === 'hub') setTimeout(() => hubDemo({ sound: true }), 300);
  else if (id === 'devices') setTimeout(() => devicesDemo({ sound: true }), 300);
  else if (id === 'burst') setTimeout(() => burstDemo({ sound: true }), 300);
  else if (id && SAMPLES[id]) setTimeout(() => onInsert({ media: { files: [], mount: '', ...SAMPLES[id] }, sound: true, askBeforeLaunch: true }, true), 300);
}

window.slotload = { onInsert, onEject, SAMPLES, reduced };
