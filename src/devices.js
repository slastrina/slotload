// The built-in drives: a 3.5" floppy drive, a slot-loading CD drive, a USB hub and a handheld
// with a UMD door. Drawn in the design's 1280x800 stage coordinates, with the flight paths
// (insert and eject keyframes) taken from the design so the motion matches it exactly.

import { renderMedia, TETHERED, UMD_PATH } from './shared/media.js';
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

/** The edge of a disk left showing in its drive's slot once it's in: a copy of the disk at its
 *  seated position, clipped at the slot, carried by the drive (so it leaves with it). */
function seatedEdge(kind, media, cfg) {
  const seat = el('div', `position:absolute;left:0;top:0;width:1280px;height:${cfg.clipH}px;overflow:hidden;opacity:0`);
  const holder = el('div', `position:absolute;left:640px;top:330px;transform:${cfg.seated};filter:drop-shadow(0 4px 4px rgba(0,0,0,0.45))`);
  holder.appendChild(renderMedia(kind, media.label).el);
  seat.appendChild(holder);
  return seat;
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
      { offset: 1, transform: P(424, -30, 0.76, 180) },
    ] },
    out: { duration: 1100, easing: 'cubic-bezier(.3,.6,.3,1)', frames: [
      { offset: 0, transform: P(424, -30, 0.76, 180), opacity: 1 },
      { offset: 0.4, transform: P(251, 0, 0.76, 180), opacity: 1 },
      { offset: 0.62, transform: P(215, 0, 0.8, 240), opacity: 1 },
      { offset: 1, transform: P(90, 0, 0.86, 360), opacity: 0 },
    ] },
    // Fully in, its top edge still shows in the slot, as on a real drive
    seated: P(424, -30, 0.76, 180),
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
  // A UMD turns over as it comes down, round end first, and slides into the gap behind the
  // handheld's door (which tips open at the top), out of sight once it's in
  umd: {
    clipH: 800,
    in: { duration: 1150, easing: 'cubic-bezier(.45,0,.35,1)', frames: [
      { offset: 0, transform: P(0, 0, 1, 0) },
      { offset: 0.42, transform: P(110, -8, 0.74, 140) },
      { offset: 0.62, transform: P(150, -18, 0.68, 180) },
      { offset: 1, transform: P(333, -18, 0.66, 180) },
    ] },
    out: { duration: 1000, easing: 'cubic-bezier(.3,.6,.3,1)', frames: [
      { offset: 0, transform: P(333, -18, 0.66, 180), opacity: 1 },
      { offset: 0.45, transform: P(150, -18, 0.68, 180), opacity: 1 },
      { offset: 1, transform: P(30, 0, 0.8, 330), opacity: 0 },
    ] },
    seated: P(333, -18, 0.66, 180),
    soundAt: 900,
  },

  // A Zip cartridge goes in door first like a floppy, into a slightly lower, wider slot
  zip: {
    clipH: 672,
    in: { duration: 1100, easing: 'cubic-bezier(.5,0,.4,1)', frames: [
      { offset: 0, transform: P(0, 0, 1, 0) },
      { offset: 0.5, transform: P(250, 0, 0.78, 180) },
      { offset: 0.62, transform: P(250, 0, 0.78, 180) },
      { offset: 1, transform: P(414, -30, 0.78, 180) },
    ] },
    out: { duration: 1100, easing: 'cubic-bezier(.3,.6,.3,1)', frames: [
      { offset: 0, transform: P(414, -30, 0.78, 180), opacity: 1 },
      { offset: 0.4, transform: P(250, 0, 0.78, 180), opacity: 1 },
      { offset: 0.62, transform: P(214, 0, 0.82, 220), opacity: 1 },
      { offset: 1, transform: P(90, 0, 0.88, 360), opacity: 0 },
    ] },
    seated: P(414, -30, 0.78, 180),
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
    const seat = seatedEdge('floppy', media, FLIGHT.floppy);
    back.appendChild(seat);
    Object.assign(parts, { body: d, led: new Led(led), button, seat });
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
    const seat = seatedEdge('zip', media, FLIGHT.zip);
    back.appendChild(seat);
    Object.assign(parts, { body: d, led: new Led(led, { on: '#7dffb0', off: '#1b2a24', glow: 'rgba(125,255,176,0.9)', size: 10 }), button, seat });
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
    // A handheld, seen from the back first: rounded ends, shoulder buttons, a battery cover and
    // the UMD door (hinged at the bottom, latch on top). It flips round to show its screen.
    const BODY = 'position:absolute;left:330px;top:545px;width:620px;height:270px;border-radius:135px';
    const SHELL = 'background:linear-gradient(180deg, #2a2c32 0%, #18191d 45%, #101114 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,0.12), inset 0 -18px 34px rgba(0,0,0,0.45), 0 26px 50px rgba(0,0,0,0.55)';
    const backFace = el('div', 'position:absolute;inset:0');
    // shoulder buttons along the top edge
    backFace.appendChild(el('div', 'position:absolute;left:372px;top:536px;width:150px;height:24px;border-radius:14px 30px 4px 4px;background:linear-gradient(180deg, #3a3d44, #24262b)'));
    backFace.appendChild(el('div', 'position:absolute;left:758px;top:536px;width:150px;height:24px;border-radius:30px 14px 4px 4px;background:linear-gradient(180deg, #3a3d44, #24262b)'));
    const body = el('div', `${BODY};${SHELL}`);
    // battery cover, vents and the screw recesses
    body.appendChild(el('div', 'position:absolute;left:402px;top:58px;width:118px;height:150px;border-radius:16px;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.07), inset 0 0 0 2px rgba(0,0,0,0.35)'));
    body.appendChild(el('div', 'position:absolute;left:452px;top:196px;width:18px;height:6px;border-radius:3px;background:rgba(255,255,255,0.08)'));
    body.appendChild(el('div', 'position:absolute;left:88px;top:72px;width:96px;height:120px;background:repeating-linear-gradient(90deg, rgba(0,0,0,0.5) 0 3px, rgba(255,255,255,0.04) 3px 4px, transparent 4px 10px);border-radius:8px;opacity:0.8'));
    for (const [x, y] of [[60, 48], [60, 214], [556, 48], [556, 214]]) body.appendChild(el('div', `position:absolute;left:${x}px;top:${y}px;width:8px;height:8px;border-radius:50%;background:#0a0b0d;box-shadow:0 1px 0 rgba(255,255,255,0.08)`));
    backFace.appendChild(body);
    // the recess behind the door: a UMD-shaped well, round end down
    const cavity = el('div', 'position:absolute;left:556px;top:574px;width:168px;height:172px', `<svg viewBox="0 0 220 222" width="168" height="172" preserveAspectRatio="none" style="display:block;transform:rotate(180deg)"><path d="${UMD_PATH}" fill="#08090b"/></svg>`);
    backFace.appendChild(cavity);
    // the disc once it's in
    const seated = el('div', `position:absolute;left:640px;top:330px;transform:${FLIGHT.umd.seated};opacity:0`);
    const seatedUmd = renderMedia('umd', media.label);
    seated.appendChild(seatedUmd.el);
    backFace.appendChild(seated);
    // the latch above the door: it slides up to let the door go
    const latch = el('div', 'position:absolute;left:612px;top:556px;width:56px;height:12px;border-radius:6px;background:linear-gradient(180deg, #3d4047, #26282d);box-shadow:inset 0 1px 0 rgba(255,255,255,0.1)');
    latch.appendChild(el('div', `position:absolute;left:0;right:0;top:-1px;text-align:center;font:600 7px/12px ${MONO};letter-spacing:0.12em;color:#8a9099`, 'OPEN'));
    backFace.appendChild(latch);
    back.appendChild(backFace);
    // the door, hinged along its bottom edge, over the disc
    const doorFace = el('div', 'position:absolute;inset:0');
    // The door is the UMD's own shape turned over (round end down), hinged along its bottom
    const door = el('div', 'position:absolute;left:556px;top:574px;width:168px;height:172px;transform-origin:50% 100%;transform:perspective(800px) rotateX(0deg);backface-visibility:visible', `<svg viewBox="0 0 220 222" width="168" height="172" preserveAspectRatio="none" style="display:block;overflow:visible;transform:rotate(180deg)"><defs><linearGradient id="umdDoor" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2e3036"/><stop offset="1" stop-color="#18191d"/></linearGradient>
        <linearGradient id="umdGlass" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="0.45" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <mask id="umdWindow"><rect x="-10" y="-10" width="240" height="242" fill="#fff"/><circle cx="110" cy="101" r="52" fill="#000"/></mask></defs>
      <path d="${UMD_PATH}" fill="url(#umdDoor)" stroke="#0b0c0e" stroke-width="5" mask="url(#umdWindow)"/>
      <path d="${UMD_PATH}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.5"/>
      <circle cx="110" cy="101" r="78" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="2"/>
      <circle cx="110" cy="101" r="52" fill="rgba(18,20,26,0.38)"/>
      <circle cx="110" cy="101" r="52" fill="url(#umdGlass)"/>
      <circle cx="110" cy="101" r="53.5" fill="none" stroke="#0b0c0e" stroke-width="3"/>
      <circle cx="110" cy="101" r="51" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1"/></svg>`);
    door.appendChild(el('div', 'position:absolute;left:66px;top:12px;width:36px;height:4px;border-radius:2px;background:rgba(255,255,255,0.08)'));
    doorFace.appendChild(door);
    front.appendChild(doorFace);
    // The front: the screen in the middle, a direction pad and a nub on the left, four plain
    // buttons on the right, the small keys under the screen, and the power light
    const frontFace = el('div', 'position:absolute;inset:0;display:none');
    frontFace.appendChild(el('div', 'position:absolute;left:372px;top:536px;width:150px;height:24px;border-radius:14px 30px 4px 4px;background:linear-gradient(180deg, #3a3d44, #24262b)'));
    frontFace.appendChild(el('div', 'position:absolute;left:758px;top:536px;width:150px;height:24px;border-radius:30px 14px 4px 4px;background:linear-gradient(180deg, #3a3d44, #24262b)'));
    const fbody = el('div', `${BODY};${SHELL}`);
    // screen glass and the picture behind it
    const glass = el('div', 'position:absolute;left:132px;top:28px;width:356px;height:208px;border-radius:6px;background:#050506;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.06)');
    const screen = el('div', 'position:absolute;left:10px;top:9px;width:336px;height:190px;border-radius:2px;overflow:hidden;background:#000;opacity:0.05');
    glass.appendChild(screen);
    glass.appendChild(el('div', 'position:absolute;inset:0;border-radius:6px;background:linear-gradient(125deg, rgba(255,255,255,0.10), rgba(255,255,255,0) 40%);pointer-events:none'));
    fbody.appendChild(glass);
    // direction pad, the analogue nub
    const pad = el('div', 'position:absolute;left:52px;top:62px;width:66px;height:66px');
    pad.appendChild(el('div', 'position:absolute;left:22px;top:0;width:22px;height:66px;border-radius:5px;background:linear-gradient(90deg, #2b2d33, #3a3d44, #2b2d33);box-shadow:0 2px 0 #0b0c0e'));
    pad.appendChild(el('div', 'position:absolute;left:0;top:22px;width:66px;height:22px;border-radius:5px;background:linear-gradient(180deg, #3a3d44, #2b2d33);box-shadow:0 2px 0 #0b0c0e'));
    fbody.appendChild(pad);
    fbody.appendChild(el('div', 'position:absolute;left:70px;top:160px;width:32px;height:32px;border-radius:50%;background:radial-gradient(circle at 45% 40%, #4a4d55, #24262b);box-shadow:0 0 0 4px #0d0e10, 0 2px 0 #0b0c0e'));
    // four plain face buttons
    for (const [x, y] of [[528, 52], [500, 80], [556, 80], [528, 108]]) fbody.appendChild(el('div', `position:absolute;left:${x}px;top:${y}px;width:26px;height:26px;border-radius:50%;background:radial-gradient(circle at 45% 38%, #44474f, #26282d);box-shadow:0 2px 0 #0b0c0e, inset 0 0 0 1px rgba(255,255,255,0.05)`));
    // keys under the screen and the speaker
    for (const x of [176, 236, 352, 412]) fbody.appendChild(el('div', `position:absolute;left:${x}px;top:246px;width:34px;height:9px;border-radius:5px;background:#2a2c31;box-shadow:0 1px 0 #0b0c0e`));
    fbody.appendChild(el('div', 'position:absolute;left:520px;top:168px;width:44px;height:30px;background:radial-gradient(circle, rgba(0,0,0,0.7) 1.2px, transparent 1.6px) 0 0 / 7px 7px;opacity:0.9'));
    const ledEl = el('div', 'position:absolute;left:98px;top:30px;width:7px;height:7px;border-radius:50%');
    fbody.appendChild(ledEl);
    frontFace.appendChild(fbody);
    front.appendChild(frontFace);
    // What the screen shows while it reads the disc: the game's own background and icon, its
    // title, and a spinning disc in the corner
    const u = media.umd || {};
    if (u.backgroundUrl) screen.appendChild(Object.assign(el('img', 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.85'), { src: u.backgroundUrl, alt: '' }));
    else screen.appendChild(el('div', `position:absolute;inset:0;background:radial-gradient(120% 90% at 30% 20%, ${media.accent || '#ffd166'}55, transparent 60%), linear-gradient(160deg, #13263b, #050a12)`));
    const info = el('div', 'position:absolute;left:14px;top:14px;right:14px;display:flex;align-items:center;gap:10px');
    if (u.iconUrl) info.appendChild(Object.assign(el('img', 'width:96px;height:53px;border-radius:3px;object-fit:cover;box-shadow:0 4px 10px rgba(0,0,0,0.5)'), { src: u.iconUrl, alt: '' }));
    const title = el('div', `font:700 13px/1.2 'Space Grotesk',sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,0.8)`);
    title.textContent = u.title || media.app || media.vol || '';
    info.appendChild(title);
    screen.appendChild(info);
    const spinBox = el('div', 'position:absolute;right:12px;bottom:10px;width:22px;height:22px');
    const screenSpin = el('div', 'width:22px;height:22px;border-radius:50%;background:conic-gradient(from 0deg, #cfd4da, #f7f8fa, #9aa3ad, #eceff2, #c3c9d1, #f7f8fa, #cfd4da);box-shadow:inset 0 0 0 7px rgba(0,0,0,0) ;-webkit-mask-image:radial-gradient(circle, transparent 0 3px, #000 3.5px);mask-image:radial-gradient(circle, transparent 0 3px, #000 3.5px)');
    spinBox.appendChild(screenSpin);
    screen.appendChild(spinBox);
    const status = el('div', `position:absolute;left:14px;bottom:13px;font:500 9px/1 ${MONO};letter-spacing:0.08em;color:rgba(255,255,255,0.85)`);
    status.textContent = 'READING UMD';
    screen.appendChild(status);
    Object.assign(parts, { body, backFace, frontFace, doorFace, door, latch, cavity, seated, screen, screenStatus: status, spin: screenSpin, discSpin: seatedUmd.parts.disc, led: new Led(ledEl, { on: '#7dffb0', off: '#1f3a2b', glow: 'rgba(125,255,176,0.9)', size: 8 }) });
  }

  return { back, front, parts };
}
