// The built-in drives: a 3.5" floppy drive, a slot-loading CD drive, a USB hub and a handheld
// with a UMD door. Drawn in the design's 1280x800 stage coordinates, with the flight paths
// (insert and eject keyframes) taken from the design so the motion matches it exactly.

import { renderMedia, TETHERED } from './shared/media.js';
import { Led } from './shared/motion.js';

function el(tag, style, html) {
  const e = document.createElement(tag);
  if (style) e.style.cssText = style;
  if (html != null) e.innerHTML = html;
  return e;
}

const MONO = "'JetBrains Mono', monospace";
const T = (y, extra = '') => `translate(-50%,-50%) translateY(${y}px) ${extra}`.trim();
const P = (y, rx, s, r) => `translate(-50%,-50%) translateY(${y}px) perspective(700px) rotateX(${rx}deg) scale(${s}) rotate(${r}deg)`;

/**
 * Per kind: how long the slot clips the flying media (its top edge is the slot), the flight
 * in/out keyframes, and where the media rests once seated.
 */
/** Puts a flight transform `dx` px to the side (the stage's media transforms all start with
 *  translate(-50%,-50%)). */
export function shift(tf, dx) {
  return dx ? tf.replace('translate(-50%,-50%)', `translate(-50%,-50%) translateX(${dx}px)`) : tf;
}

/** Hub geometry for `n` sticks: at least four ports, 86px apart, centred on the stage. */
export function hubLayout(n) {
  const ports = Math.max(4, n);
  const width = ports * 86 + 36;
  const left = 640 - width / 2;
  return { ports, width, left, center: (i) => left + 61 + i * 86 };
}

/**
 * The USB flight for a stick headed to `port`: the same path as the design's, drifting over to
 * the port in the first half (while it lines up) and straight in from there.
 */
export function usbFlight(hub) {
  if (hub?.port == null) return FLIGHT.usb;
  const n = Math.max(hub.port, ...(hub.others || []).map((o) => o.port)) + 1;
  const dx = hubLayout(n).center(hub.port) - 640;
  const f = FLIGHT.usb;
  const ease = (t) => t * t * (3 - 2 * t);
  return {
    ...f,
    in: { ...f.in, frames: f.in.frames.map((k) => ({ ...k, transform: shift(k.transform, Math.round(dx * ease(Math.min(1, k.offset / 0.5)))) })) },
    out: { ...f.out, frames: f.out.frames.map((k) => ({ ...k, transform: shift(k.transform, dx) })) },
    seated: shift(f.seated, dx),
  };
}

/** A cable's USB plug, its metal end down in a hub port at `cx` (clipped by the port). */
export function plug(cx) {
  const p = el('div', `position:absolute;left:${cx - 17}px;top:654px;width:34px;height:62px`);
  p.appendChild(el('div', 'position:absolute;left:3px;top:0;width:28px;height:36px;border-radius:7px 7px 4px 4px;background:linear-gradient(90deg, #2f3238, #4a4e56 45%, #2a2d33);box-shadow:inset 0 0 0 1px rgba(255,255,255,0.06)'));
  p.appendChild(el('div', 'position:absolute;left:6px;top:34px;width:22px;height:28px;border-radius:2px;background:linear-gradient(90deg, #9ea4ab, #e3e6ea 45%, #b3b9c0)'));
  p.appendChild(el('div', 'position:absolute;left:14px;top:-40px;width:6px;height:42px;border-radius:3px;background:#2a2c31'));
  return p;
}

/** The cable of a device plugged in earlier, curling off towards the left of the desk. */
function cableStub(cx) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '1280');
  svg.setAttribute('height', '800');
  svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible';
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', `M ${cx} 616 C ${cx} 560, ${cx - 60} 540, ${cx - 140} 548`);
  path.setAttribute('stroke', '#2a2c31');
  path.setAttribute('stroke-width', '6');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke-linecap', 'round');
  svg.appendChild(path);
  return svg;
}

export const FLIGHT = {
  floppy: {
    clipH: 676,
    in: { duration: 1100, easing: 'cubic-bezier(.5,0,.4,1)', frames: [
      { offset: 0, transform: P(0, 0, 1, 0) },
      { offset: 0.5, transform: P(251, 0, 0.76, 180) },
      { offset: 0.62, transform: P(251, 0, 0.76, 180) },
      { offset: 1, transform: P(470, -30, 0.76, 180) },
    ] },
    out: { duration: 1100, easing: 'cubic-bezier(.3,.6,.3,1)', frames: [
      { offset: 0, transform: P(470, -30, 0.76, 180), opacity: 1 },
      { offset: 0.4, transform: P(251, 0, 0.76, 180), opacity: 1 },
      { offset: 0.62, transform: P(215, 0, 0.8, 240), opacity: 1 },
      { offset: 1, transform: P(90, 0, 0.86, 360), opacity: 0 },
    ] },
    // When the shutter starts sliding open, as a fraction of the insert
    shutterAt: 0.55,
    soundAt: 820,
  },
  cd: {
    clipH: 658,
    in: { duration: 1000, easing: 'cubic-bezier(.45,0,.35,1)', frames: [
      { offset: 0, transform: P(0, 0, 1, 0) },
      { offset: 0.5, transform: P(214, 0, 0.76, -40) },
      { offset: 0.62, transform: P(214, 0, 0.76, -40) },
      { offset: 1, transform: P(450, -30, 0.76, -40) },
    ] },
    out: { duration: 1100, easing: 'cubic-bezier(.3,.6,.3,1)', frames: [
      { offset: 0, transform: P(450, -30, 0.76, -40), opacity: 1 },
      { offset: 0.4, transform: P(214, 0, 0.76, -40), opacity: 1 },
      { offset: 0.62, transform: P(180, 0, 0.8, -60), opacity: 1 },
      { offset: 1, transform: P(80, 0, 0.86, -100), opacity: 0 },
    ] },
    soundAt: 620,
  },
  usb: {
    clipH: 708,
    in: { duration: 1000, easing: 'cubic-bezier(.5,0,.4,1)', frames: [
      { offset: 0, transform: T(0, 'scale(1)') },
      { offset: 0.5, transform: T(289, 'scale(.62)') },
      // a small search for the port: nudge, miss, line up, push home
      { offset: 0.62, transform: T(289, 'translateX(3px) scale(.62)') },
      { offset: 0.7, transform: T(291, 'translateX(-2px) scale(.62)') },
      { offset: 0.78, transform: T(289, 'translateX(0px) scale(.62)') },
      { offset: 0.92, transform: T(328, 'scale(.62)') },
      { offset: 1, transform: T(324, 'scale(.62)') },
    ] },
    out: { duration: 1000, easing: 'cubic-bezier(.3,.6,.3,1)', frames: [
      { offset: 0, transform: T(324, 'scale(.62)'), opacity: 1 },
      { offset: 0.35, transform: T(289, 'scale(.62)'), opacity: 1 },
      { offset: 1, transform: T(120, 'scale(.7)'), opacity: 0 },
    ] },
    seated: T(324, 'scale(0.62)'),
    soundAt: 860,
  },
  umd: {
    clipH: 800,
    in: { duration: 1000, easing: 'cubic-bezier(.45,0,.35,1)', frames: [
      { offset: 0, transform: T(0, 'scale(1)') },
      { offset: 0.7, transform: T(345, 'scale(.62)') },
      { offset: 1, transform: T(361, 'scale(.6)') },
    ] },
    out: { duration: 1000, delay: 300, easing: 'cubic-bezier(.3,.6,.3,1)', frames: [
      { offset: 0, transform: T(361, 'scale(.6)'), opacity: 1 },
      { offset: 1, transform: T(120, 'scale(.75)'), opacity: 0 },
    ] },
    seated: T(361, 'scale(0.6)'),
    soundAt: 720,
  },
  // A Zip cartridge goes in door first like a floppy, into a slightly lower, wider slot
  zip: {
    clipH: 672,
    in: { duration: 1100, easing: 'cubic-bezier(.5,0,.4,1)', frames: [
      { offset: 0, transform: P(0, 0, 1, 0) },
      { offset: 0.5, transform: P(250, 0, 0.78, 180) },
      { offset: 0.62, transform: P(250, 0, 0.78, 180) },
      { offset: 1, transform: P(462, -30, 0.78, 180) },
    ] },
    out: { duration: 1100, easing: 'cubic-bezier(.3,.6,.3,1)', frames: [
      { offset: 0, transform: P(462, -30, 0.78, 180), opacity: 1 },
      { offset: 0.4, transform: P(250, 0, 0.78, 180), opacity: 1 },
      { offset: 0.62, transform: P(214, 0, 0.82, 220), opacity: 1 },
      { offset: 1, transform: P(90, 0, 0.88, 360), opacity: 0 },
    ] },
    shutterAt: 0.55,
    soundAt: 840,
  },
  // An SD card drops contacts first into the reader and clicks home, a third left showing
  sd: {
    clipH: 716,
    in: { duration: 950, easing: 'cubic-bezier(.5,0,.4,1)', frames: [
      { offset: 0, transform: T(0, 'scale(1)') },
      { offset: 0.55, transform: T(326, 'scale(.7)') },
      { offset: 0.68, transform: T(326, 'scale(.7)') },
      // pushed past the latch, then springs back to rest
      { offset: 0.9, transform: T(420, 'scale(.7)') },
      { offset: 1, transform: T(410, 'scale(.7)') },
    ] },
    out: { duration: 900, easing: 'cubic-bezier(.3,.6,.3,1)', frames: [
      { offset: 0, transform: T(410, 'scale(.7)'), opacity: 1 },
      { offset: 0.12, transform: T(420, 'scale(.7)'), opacity: 1 },
      { offset: 0.42, transform: T(326, 'scale(.7)'), opacity: 1 },
      { offset: 1, transform: T(150, 'scale(.78)'), opacity: 0 },
    ] },
    seated: T(410, 'scale(0.7)'),
    soundAt: 820,
  },
};

const ledBox = (x, y, label, w = 18, h = 7) => {
  const box = el('div', `position:absolute;left:${x}px;top:${y}px;display:flex;flex-direction:column;align-items:flex-start;gap:6px`);
  const led = el('div', `width:${w}px;height:${h}px;border-radius:2px`);
  box.appendChild(led);
  box.appendChild(el('span', `font:600 9px/1 ${MONO};letter-spacing:0.12em;color:#9298a2`, label));
  return { box, led };
};

const slot = (x, w, y = 4, r = 9) => [
  el('div', `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:24px;box-sizing:border-box;border-radius:${r}px;border:1px solid rgba(255,255,255,0.05);background:#25272c`),
  el('div', `position:absolute;left:${x + 9}px;top:${y + 6}px;width:${w - 18}px;height:12px;border-radius:6px;background:#060708;box-shadow:inset 0 2px 3px rgba(0,0,0,0.9), 0 1px 0 rgba(255,255,255,0.06)`),
];

/**
 * Builds a drive. Returns { back, front, parts } where back sits under the flying media and
 * front (the UMD door) over it.
 */
export function buildDevice(kind, media, hub = null) {
  const back = el('div', 'position:absolute;inset:0;pointer-events:none');
  const front = el('div', 'position:absolute;inset:0;pointer-events:none');
  const parts = {};

  if (kind === 'floppy') {
    const d = el('div', 'position:absolute;left:410px;top:660px;width:460px;height:128px;border-radius:10px;background:#2a2c31;box-shadow:inset 0 1px 0 rgba(255,255,255,0.09), inset 0 -2px 0 rgba(0,0,0,0.35), 0 24px 50px rgba(0,0,0,0.5)');
    slot(118, 224).forEach((s) => d.appendChild(s));
    const { box, led } = ledBox(28, 72, 'BUSY');
    d.appendChild(box);
    d.appendChild(el('div', `position:absolute;left:0;right:0;top:84px;text-align:center;font:500 10px/1 ${MONO};letter-spacing:0.16em;color:#9298a2`, 'SLOTLOAD FD-35 · 1.44 MB'));
    const button = el('div', 'position:absolute;right:28px;top:76px;width:54px;height:18px;border-radius:5px;background:#3b3e45;box-shadow:inset 0 1px 0 rgba(255,255,255,0.1), 0 2px 0 #1b1c20');
    d.appendChild(button);
    back.appendChild(d);
    Object.assign(parts, { body: d, led: new Led(led), button });
  }

  if (kind === 'cd') {
    const d = el('div', 'position:absolute;left:370px;top:640px;width:540px;height:150px;border-radius:12px;background:#25272c;box-shadow:inset 0 1px 0 rgba(255,255,255,0.09), inset 0 -2px 0 rgba(0,0,0,0.35), 0 24px 50px rgba(0,0,0,0.5)');
    slot(128, 284, 6, 12).forEach((s) => d.appendChild(s));
    const well = el('div', 'position:absolute;left:140px;top:40px;width:260px;height:94px;border-radius:10px;overflow:hidden;background:#050608;box-shadow:inset 0 2px 8px rgba(0,0,0,0.9), 0 1px 0 rgba(255,255,255,0.06)');
    // The disc seen through the window, spinning once clamped.
    const wellDisc = el('div', 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(0.9);opacity:0');
    const spin = el('div', 'will-change:transform');
    spin.appendChild(renderMedia(media.kind, media.label).el);
    wellDisc.appendChild(spin);
    well.appendChild(wellDisc);
    well.appendChild(el('div', 'position:absolute;inset:0;background:linear-gradient(115deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.03) 38%, rgba(255,255,255,0) 60%);box-shadow:inset 0 0 0 1px rgba(255,255,255,0.06);border-radius:10px'));
    d.appendChild(well);
    const lcd = el('div', `position:absolute;left:26px;top:50px;width:88px;height:40px;border-radius:6px;background:#13201a;box-shadow:inset 0 1px 3px rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;font:600 14px/1 ${MONO};color:#5fae80;text-shadow:0 0 6px rgba(125,255,176,0.35)`, 'OPEN');
    d.appendChild(lcd);
    d.appendChild(el('span', `position:absolute;left:28px;top:104px;font:500 9px/1 ${MONO};letter-spacing:0.14em;color:#9298a2`, 'SL-BD 12X · DVD · CD SLOT'));
    const { box, led } = ledBox(432, 52, 'READ');
    d.appendChild(box);
    d.appendChild(el('div', 'position:absolute;left:432px;top:96px;width:72px;height:20px;border-radius:5px;background:#3b3e45;box-shadow:inset 0 1px 0 rgba(255,255,255,0.1), 0 2px 0 #1b1c20;display:flex;align-items:center;justify-content:center;color:#a3a8b1',
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"><path d="M12 6l6 7H6z"/><path d="M6 18h12"/></svg>'));
    back.appendChild(d);
    Object.assign(parts, { body: d, led: new Led(led), lcd, wellDisc, spin });
  }

  if (kind === 'zip') {
    // A desktop Zip drive: a rounded blue box, the wide slot up top, a round busy light
    const d = el('div', 'position:absolute;left:420px;top:656px;width:440px;height:132px;border-radius:16px 16px 10px 10px;background:linear-gradient(180deg, #34456e 0%, #253352 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,0.14), inset 0 -2px 0 rgba(0,0,0,0.35), 0 24px 50px rgba(0,0,0,0.5)');
    slot(94, 252, 6, 10).forEach((s) => d.appendChild(s));
    const led = el('div', 'position:absolute;left:34px;top:70px;width:10px;height:10px;border-radius:50%');
    d.appendChild(led);
    d.appendChild(el('span', `position:absolute;left:30px;top:90px;font:600 9px/1 ${MONO};letter-spacing:0.12em;color:#9fb0d4`, 'BUSY'));
    d.appendChild(el('div', `position:absolute;left:0;right:0;top:72px;text-align:center;font:700 15px/1 'Space Grotesk',sans-serif;letter-spacing:0.1em;color:#c9d4ee`, 'zip'));
    d.appendChild(el('div', `position:absolute;left:0;right:0;top:96px;text-align:center;font:500 9px/1 ${MONO};letter-spacing:0.16em;color:#8c9abd`, 'SLOTLOAD Z-250 · 100 / 250 MB'));
    const button = el('div', 'position:absolute;right:30px;top:74px;width:44px;height:16px;border-radius:8px;background:#1c2740;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08), 0 2px 0 #141c2e');
    d.appendChild(button);
    back.appendChild(d);
    Object.assign(parts, { body: d, led: new Led(led, { on: '#7dffb0', off: '#1b2a24', glow: 'rgba(125,255,176,0.9)', size: 10 }), button });
  }

  if (kind === 'sd') {
    // A card reader: a small slab with the card slot along its top edge
    const d = el('div', 'position:absolute;left:500px;top:706px;width:280px;height:98px;border-radius:12px 12px 0 0;background:linear-gradient(180deg, #2c2f35 0%, #1d1f23 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,0.1), 0 20px 40px rgba(0,0,0,0.5)');
    d.appendChild(el('div', 'position:absolute;left:84px;top:6px;width:112px;height:10px;border-radius:3px;background:#060708;box-shadow:inset 0 2px 3px rgba(0,0,0,0.9), 0 1px 0 rgba(255,255,255,0.07)'));
    d.appendChild(el('span', `position:absolute;left:22px;top:44px;font:600 9px/1 ${MONO};letter-spacing:0.16em;color:#9298a2`, 'SLOTLOAD CARD READER'));
    d.appendChild(el('span', `position:absolute;left:22px;top:60px;font:500 9px/1 ${MONO};letter-spacing:0.12em;color:#6e747e`, 'SD · SDHC · SDXC'));
    const led = el('div', 'position:absolute;right:24px;top:44px;width:8px;height:8px;border-radius:50%');
    d.appendChild(led);
    back.appendChild(d);
    // The card once seated: above the reader, clipped to the slot
    const seat = el('div', 'position:absolute;left:0;top:0;width:1280px;height:716px;overflow:hidden;opacity:0');
    const holder = el('div', `position:absolute;left:640px;top:330px;transform:${FLIGHT.sd.seated}`);
    holder.appendChild(renderMedia('sd', media.label).el);
    seat.appendChild(holder);
    back.appendChild(seat);
    Object.assign(parts, { body: d, seat, led: new Led(led, { on: '#7fe3ff', off: '#24323a', glow: 'rgba(127,227,255,0.9)', size: 8 }) });
  }

  if (kind === 'usb') {
    // A hub with a numbered port per stick (four, or more if more are plugged in). The other
    // sticks already plugged in sit in their ports with their own labels; this one gets its own.
    const port = hub?.port ?? null;
    const others = hub?.others || [];
    const L = hubLayout(Math.max(port ?? 0, ...others.map((o) => o.port)) + 1);
    const d = el('div', `position:absolute;left:${L.left}px;top:700px;width:${L.width}px;height:104px;border-radius:12px 12px 0 0;background:linear-gradient(180deg, #cdd1d6 0%, #9fa4ab 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,0.4), 0 20px 40px rgba(0,0,0,0.5)`);
    d.appendChild(el('div', 'position:absolute;left:0;right:0;top:0;height:16px;border-radius:12px 12px 0 0;background:#e4e7ea;border-bottom:1px solid #9aa0a7'));
    const portLeds = [];
    for (let i = 0; i < L.ports; i++) {
      const cx = L.center(i) - L.left;
      d.appendChild(el('div', `position:absolute;left:${cx - 24}px;top:4px;width:48px;height:8px;border-radius:2px;background:#141619;overflow:hidden`, '<div style="height:3px;background:#2f6fed"></div>'));
      d.appendChild(el('span', `position:absolute;left:${cx - 12}px;top:22px;font:600 9px/1 ${MONO};color:#4a4f57`, String(i + 1)));
      const pl = el('div', `position:absolute;left:${cx + 2}px;top:23px;width:5px;height:5px;border-radius:50%;background:#56606b`);
      d.appendChild(pl);
      portLeds.push(new Led(pl, { on: '#7dffb0', off: '#56606b', glow: 'rgba(125,255,176,0.8)', size: 6 }));
    }
    d.appendChild(el('span', `position:absolute;left:20px;top:48px;font:600 9px/1 ${MONO};letter-spacing:0.16em;color:#33373e`, 'SLOTLOAD HUB'));
    const hubLed = el('div', 'position:absolute;right:20px;top:48px;width:7px;height:7px;border-radius:50%;background:#56606b');
    d.appendChild(hubLed);
    back.appendChild(d);
    const hubLedC = new Led(hubLed, { on: '#7dffb0', off: '#56606b', glow: 'rgba(125,255,176,0.8)', size: 8 });
    // Sticks are drawn above the hub but clipped to the ports.
    const plugged = el('div', 'position:absolute;left:0;top:0;width:1280px;height:708px;overflow:hidden');
    for (const o of others) {
      if (TETHERED.has(o.kind)) {
        // Another cabled device: its plug in the port, the cable heading off the desk
        const cx = L.center(o.port);
        plugged.appendChild(cableStub(cx));
        plugged.appendChild(plug(cx));
      } else {
        const h = el('div', `position:absolute;left:640px;top:330px;transform:${shift(FLIGHT.usb.seated, L.center(o.port) - 640)}`);
        h.appendChild(renderMedia('usb', o.label, { led: true }).el);
        plugged.appendChild(h);
      }
      portLeds[o.port]?.steady(true);
    }
    back.appendChild(plugged);
    if (others.length) hubLedC.steady(true);
    if (TETHERED.has(media.kind)) {
      // A cabled device: its plug goes into the port (the device and cable are the scene's)
      const cx = L.center(port ?? 0);
      const p = plug(cx);
      p.style.opacity = '0';
      const portClip = el('div', 'position:absolute;left:0;top:0;width:1280px;height:708px;overflow:hidden');
      portClip.appendChild(p);
      back.appendChild(portClip);
      Object.assign(parts, { body: d, hubLed: hubLedC, others: others.length, portLed: port == null ? null : portLeds[port], plug: p, portX: cx, layout: L });
    } else {
      // This stick once seated
      const seat = el('div', 'position:absolute;left:0;top:0;width:1280px;height:708px;overflow:hidden;opacity:0');
      const holder = el('div', `position:absolute;left:640px;top:330px;transform:${shift(FLIGHT.usb.seated, port == null ? 0 : L.center(port) - 640)}`);
      const stick = renderMedia('usb', media.label);
      holder.appendChild(stick.el);
      seat.appendChild(holder);
      back.appendChild(seat);
      Object.assign(parts, { body: d, hubLed: hubLedC, others: others.length, portLed: port == null ? null : portLeds[port], seat, stickLed: new Led(stick.parts.led, { on: '#7dffb0', off: '#2a3b31', glow: 'rgba(125,255,176,0.9)', size: 8 }) });
    }
  }

  if (kind === 'umd') {
    back.appendChild(el('div', 'position:absolute;left:400px;top:594px;width:120px;height:22px;border-radius:11px 11px 0 0;background:#2a2c31'));
    back.appendChild(el('div', 'position:absolute;left:760px;top:594px;width:120px;height:22px;border-radius:11px 11px 0 0;background:#2a2c31'));
    const d = el('div', 'position:absolute;left:340px;top:604px;width:600px;height:230px;border-radius:115px;background:#1f2126;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08), inset 0 -20px 40px rgba(0,0,0,0.35), 0 24px 50px rgba(0,0,0,0.5)');
    const grille = () => '<span style="width:3px;height:96px;border-radius:2px;background:rgba(255,255,255,0.05)"></span>'.repeat(4);
    d.appendChild(el('div', 'position:absolute;left:76px;top:52px;display:flex;gap:7px', grille()));
    d.appendChild(el('div', 'position:absolute;left:494px;top:52px;display:flex;gap:7px', grille()));
    d.appendChild(el('div', 'position:absolute;left:230px;top:14px;width:140px;height:146px;border-radius:70px 70px 18px 18px / 68px 68px 18px 18px;background:#0b0c0e;box-shadow:inset 0 4px 10px rgba(0,0,0,0.85), 0 1px 0 rgba(255,255,255,0.06)'));
    const { box, led } = ledBox(388, 40, 'DISC', 16, 6);
    d.appendChild(box);
    d.appendChild(el('div', 'position:absolute;left:388px;top:82px;width:42px;height:14px;border-radius:7px;background:#34373e;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08)'));
    d.appendChild(el('span', `position:absolute;left:0;right:0;top:172px;text-align:center;font:500 9px/1 ${MONO};letter-spacing:0.16em;color:#9298a2`, 'SLOTLOAD HANDHELD · UMD'));
    back.appendChild(d);
    // Seated disc and the spindle seen through the door's window
    const seated = el('div', `position:absolute;left:640px;top:330px;transform:${FLIGHT.umd.seated};opacity:0`);
    const seatedUmd = renderMedia('umd', media.label);
    seated.appendChild(seatedUmd.el);
    back.appendChild(seated);
    const spindleBox = el('div', 'position:absolute;left:610px;top:657px;width:60px;height:60px;opacity:0');
    const spindle = el('div', 'position:relative;width:60px;height:60px;border-radius:50%;background:conic-gradient(from 0deg, #cfd4da, #f4f6f8, #9aa3ad, #eceff2, #c3c9d1, #f7f8fa, #cfd4da);box-shadow:inset 0 0 0 1px rgba(0,0,0,0.2);will-change:transform');
    spindle.appendChild(el('span', 'position:absolute;left:8px;top:27px;width:12px;height:4px;border-radius:2px;background:rgba(255,90,170,0.55)'));
    spindle.appendChild(el('span', 'position:absolute;left:22px;top:22px;width:16px;height:16px;border-radius:50%;background:#2a2c31'));
    spindleBox.appendChild(spindle);
    back.appendChild(spindleBox);
    // The door, hinged at the top, over the flying disc
    const door = el('div', 'position:absolute;left:566px;top:614px;width:148px;height:154px;border-radius:74px 74px 20px 20px / 72px 72px 20px 20px;background:#2c2f35;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.08), inset 0 2px 0 rgba(255,255,255,0.07);transform-origin:50% 0;transform:perspective(700px) rotateX(105deg);-webkit-mask-image:radial-gradient(circle at 50% 47.4%, transparent 0 46px, #000 47px);mask-image:radial-gradient(circle at 50% 47.4%, transparent 0 46px, #000 47px);backface-visibility:visible');
    door.appendChild(el('div', 'position:absolute;left:30px;right:30px;bottom:16px;height:1px;background:rgba(255,255,255,0.08)'));
    door.appendChild(el('div', 'position:absolute;left:24px;top:23px;width:100px;height:100px;box-sizing:border-box;border-radius:50%;border:3px solid rgba(255,255,255,0.1)'));
    front.appendChild(door);
    Object.assign(parts, { body: d, led: new Led(led), seated, spindleBox, spin: spindle, discSpin: seatedUmd.parts.disc, door });
  }

  return { back, front, parts };
}
