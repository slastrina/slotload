// Media drawing: a floppy, CD, USB stick or UMD with its label, from a label design
// { body, labelBg, lined, items: [...] } (the shape Label Studio writes). A port of the design's
// Media component, plus named parts (the floppy's shutter, the USB LED) the animations move.

export const DIMS = {
  floppy: { w: 240, h: 250, lb: { l: 11, t: 44, w: 78, h: 50, r: '3px', shadow: 'inset 0 0 0 1px rgba(0,0,0,0.08)' } },
  cd: { w: 300, h: 300, lb: { l: 2, t: 2, w: 96, h: 96, r: '50%', shadow: 'none' } },
  usb: { w: 120, h: 286, lb: { l: 12, t: 17, w: 76, h: 50, r: '6px', shadow: '0 1px 1px rgba(0,0,0,0.2)' } },
  umd: { w: 220, h: 222, lb: { l: 6.36, t: 2.25, w: 87.27, h: 86.49, r: '50%', shadow: 'none' } },
  zip: { w: 230, h: 236, lb: { l: 10, t: 22, w: 80, h: 40, r: '3px', shadow: 'inset 0 0 0 1px rgba(0,0,0,0.08)' } },
  sd: { w: 128, h: 168, lb: { l: 9, t: 7, w: 82, h: 58, r: '4px', shadow: 'none' } },
  // Devices that come with a cable: a music player, an e-reader and a phone (no branding)
  player: { w: 150, h: 250, lb: { l: 10, t: 6, w: 80, h: 42, r: '6px', shadow: 'inset 0 0 0 1px rgba(0,0,0,0.25)' } },
  reader: { w: 170, h: 240, lb: { l: 9, t: 7, w: 82, h: 76, r: '3px', shadow: 'inset 0 1px 3px rgba(0,0,0,0.25)' } },
  phone: { w: 140, h: 284, lb: { l: 5, t: 3, w: 90, h: 94, r: '18px', shadow: 'none' } },
};

/** A UMD's outline in its 220 x 222 box (see the drawing in renderMedia). */
export const UMD_PATH = 'M 3 150 L 3 143 Q 3 137 10.6 136 A 105.5 105.5 0 1 1 209.4 136 Q 217 137 217 143 L 217 199 Q 217 213 204 215.5 Q 110 228 16 215.5 Q 3 213 3 199 Z';

/** Kinds that sit on the desk with a cable into the hub, rather than going into a slot. */
export const TETHERED = new Set(['player', 'reader', 'phone']);
// DVDs and Blu-rays are drawn like CDs, with their own disc surface
DIMS.dvd = DIMS.cd;
DIMS.bd = DIMS.cd;

/** Which drive a kind plays in: DVDs and Blu-rays use the CD drive. */
export function driveOf(kind) {
  return kind === 'dvd' || kind === 'bd' ? 'cd' : kind;
}

const FONTS = {
  marker: "'Permanent Marker', cursive",
  grotesk: "'Space Grotesk', sans-serif",
  mono: "'JetBrains Mono', monospace",
  sans: 'Inter, sans-serif',
};

export const ART_NAMES = { rocket: 'Rocket', sun: 'Sunset', joystick: 'Joystick', terminal: 'Terminal', note: 'Music note', star: 'Star', camera: 'Camera', chip: 'Chip', book: 'Book', berry: 'Berry', play: 'Play', disc: 'Disc' };

const ART = {
  camera: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M8 22h12l4-6h16l4 6h12v28H8z"/><circle cx="32" cy="35" r="9"/><path d="M48 27h3"/></svg>',
  chip: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="16" y="16" width="32" height="32" rx="3"/><rect x="25" y="25" width="14" height="14" rx="1"/><path d="M24 16V9M32 16V9M40 16V9M24 55v-7M32 55v-7M40 55v-7M16 24H9M16 32H9M16 40H9M55 24h-7M55 32h-7M55 40h-7"/></svg>',
  book: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M32 16c-6-4-14-5-22-4v36c8-1 16 0 22 4 6-4 14-5 22-4V12c-8-1-16 0-22 4z"/><path d="M32 16v36"/></svg>',
  berry: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M32 22c-11 0-18 8-17 18s9 17 17 17 16-7 17-17-6-18-17-18z"/><path d="M24 34h.01M32 30h.01M40 34h.01M28 42h.01M36 42h.01M32 50h.01"/><path d="M32 22c-3-6-9-9-15-8 1 6 6 9 15 8zM32 22c3-6 9-9 15-8-1 6-6 9-15 8z"/></svg>',
  play: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="12" width="48" height="40" rx="6"/><path d="M27 23l13 9-13 9z"/></svg>',
  disc: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="32" cy="32" r="24"/><circle cx="32" cy="32" r="6"/><path d="M32 14a18 18 0 0 1 18 18"/></svg>',
  rocket: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M32 6c9 7 13 17 12 30l-5 7H25l-5-7c-1-13 3-23 12-30z"/><circle cx="32" cy="25" r="5"/><path d="M20 34l-8 11 10-2"/><path d="M44 34l8 11-10-2"/><path d="M28 48l4 10 4-10"/></svg>',
  sun: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="currentColor"><path d="M11.2 22A24 24 0 0 1 52.8 22Z"/><rect x="9" y="25" width="46" height="4" rx="1"/><rect x="8" y="31" width="48" height="3" rx="1"/><rect x="8.6" y="36.5" width="46.8" height="2.2" rx="1"/><rect x="9.8" y="41" width="44.4" height="1.6" rx="0.8"/><g fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.55"><path d="M0 48h64M0 53h64M0 60h64"/><path d="M32 46v18M22 46l-12 18M42 46l12 18M12 46l-20 18M52 46l20 18"/></g></svg>',
  joystick: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="12" y="40" width="40" height="14" rx="4"/><path d="M32 40L28 20"/><circle cx="27" cy="14" r="6"/><circle cx="44" cy="47" r="2.5"/></svg>',
  terminal: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="12" width="50" height="40" rx="5"/><path d="M7 20h50"/><path d="M17 30l7 5-7 5"/><path d="M29 41h14"/></svg>',
  note: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M24 46V15l26-6v31"/><path d="M24 23l26-6"/><circle cx="18" cy="46" r="6"/><circle cx="44" cy="40" r="6"/></svg>',
  star: '<svg viewBox="0 0 64 64" width="100%" style="display:block" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><path d="M32 7l7.6 15.4 17 2.5-12.3 12 2.9 16.9L32 45.8l-15.2 8 2.9-16.9-12.3-12 17-2.5z"/></svg>',
};

const DISC_CONIC = 'conic-gradient(from 30deg, #cfd4da, #f4f6f8, #b8bfc7, #eceff2, #c3c9d1, #f7f8fa, #cfd4da)';
const DISC_DVD = 'conic-gradient(from 30deg, #d9c7a2, #f6ecd6, #c8a978, #f1e4c8, #cdb184, #f8f0de, #d9c7a2)';
const DISC_BD = 'conic-gradient(from 30deg, #b9c3d8, #eef1f8, #8e9bba, #e3e8f3, #a3afcb, #f3f5fa, #b9c3d8)';
const DISC_RAINBOW = 'conic-gradient(from 210deg, rgba(255,60,160,0.16), rgba(60,200,255,0.16), rgba(255,230,60,0.16), rgba(120,255,160,0.12), rgba(255,60,160,0.16))';

function el(tag, style, html) {
  const e = document.createElement(tag);
  if (style) e.style.cssText = style;
  if (html != null) e.innerHTML = html;
  return e;
}

/** A label item (text, image or one of the built-in drawings). */
function item(it) {
  const box = el('div', `position:absolute;left:${it.x ?? 0}%;top:${it.y ?? 0}%;width:${it.w ? it.w + '%' : 'auto'};transform:rotate(${it.rot || 0}deg);color:${it.color || '#1b1c1f'};user-select:none`);
  if (it.type === 'text') {
    const t = el('div', `font-family:${FONTS[it.font] || FONTS.sans};font-size:${it.size || 16}px;font-weight:${it.weight || 400};line-height:1.05;letter-spacing:${it.ls || '0'};white-space:pre;text-align:${it.align || 'left'}`);
    t.textContent = it.text ?? '';
    box.appendChild(t);
  } else if (it.type === 'image' && it.src) {
    const img = el('img', 'display:block;width:100%;height:auto;border-radius:2px');
    img.src = it.src;
    img.alt = it.alt || '';
    img.draggable = false;
    box.appendChild(img);
  } else if (it.type === 'art' && ART[it.art]) {
    box.innerHTML = ART[it.art];
  }
  return box;
}

/**
 * Draws a piece of media. Returns { el, parts } where parts holds the elements animations
 * move: shutter (floppy), led (usb), label.
 */
export function renderMedia(kind, design = {}, opts = {}) {
  const variant = DIMS[kind] ? kind : 'floppy';
  const k = driveOf(variant);
  const d = DIMS[variant];
  const body = design.body || { floppy: '#2d4fb3', cd: '#c9ced4', usb: '#f06a2a', umd: '#e6e7ea', zip: '#2a3550', sd: '#1d1f24', player: '#e8e8e4', reader: '#2b2c30', phone: '#1d1f24' }[k];
  const paper = design.labelBg || '#fbf8ef';
  const lined = (design.lined ?? true) && k === 'floppy';
  const root = el('div', `position:relative;width:${d.w}px;height:${d.h}px;font-family:Inter,sans-serif;color:#1b1c1f`);
  if (k === 'cd') root.style.cssText += ';-webkit-mask-image:radial-gradient(circle at center, transparent 0 15px, #000 15.5px);mask-image:radial-gradient(circle at center, transparent 0 15px, #000 15.5px)';
  const parts = {};

  if (k === 'floppy') {
    root.appendChild(el('div', `position:absolute;inset:0;background:${body};border-radius:6px 4px 8px 8px;clip-path:polygon(0 0, 91% 0, 100% 8%, 100% 100%, 0 100%);box-shadow:inset 0 0 0 1px rgba(255,255,255,0.08), inset 0 -10px 18px rgba(0,0,0,0.22), inset 0 8px 14px rgba(255,255,255,0.06)`));
    // The window under the shutter: dark disk surface, visible when the shutter slides open.
    root.appendChild(el('div', 'position:absolute;left:44%;top:6%;width:13%;height:24%;border-radius:2px;background:#4a3a2a;box-shadow:inset 0 1px 3px rgba(0,0,0,0.7)'));
    const shutter = el('div', 'position:absolute;left:24%;top:0;width:54%;height:37%;border-radius:0 0 3px 3px;background:linear-gradient(180deg, #e2e5e9 0%, #b5bac1 100%);box-shadow:inset 0 0 0 1px rgba(0,0,0,0.12), 0 1px 2px rgba(0,0,0,0.25)');
    shutter.appendChild(el('div', 'position:absolute;left:60%;top:16%;width:22%;height:60%;border-radius:2px;background:#2a2c30;box-shadow:inset 0 1px 2px rgba(0,0,0,0.6)'));
    shutter.appendChild(el('div', 'position:absolute;left:0;right:0;bottom:8%;height:1px;background:rgba(0,0,0,0.12)'));
    root.appendChild(shutter);
    parts.shutter = shutter;
    root.appendChild(el('div', 'position:absolute;left:5%;bottom:2.5%;width:11px;height:11px;border-radius:1px;background:rgba(0,0,0,0.5)'));
    root.appendChild(el('div', 'position:absolute;right:5%;bottom:2.5%;width:11px;height:11px;border-radius:1px;background:rgba(0,0,0,0.5)'));
  }
  if (k === 'cd') {
    const surface = variant === 'dvd' ? DISC_DVD : variant === 'bd' ? DISC_BD : DISC_CONIC;
    root.appendChild(el('div', `position:absolute;inset:0;border-radius:50%;background:${surface};box-shadow:inset 0 0 0 1px rgba(0,0,0,0.12)`));
    root.appendChild(el('div', `position:absolute;inset:0;border-radius:50%;background:${DISC_RAINBOW}`));
  }
  if (k === 'zip') {
    // An Iomega-style cartridge: a thick shell, a sliding door on the leading edge, grip ribs
    root.appendChild(el('div', `position:absolute;inset:0;background:${body};border-radius:10px 10px 14px 14px;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.1), inset 0 -12px 20px rgba(0,0,0,0.3), inset 0 10px 16px rgba(255,255,255,0.07)`));
    const door = el('div', 'position:absolute;left:30%;top:0;width:40%;height:15%;border-radius:0 0 4px 4px;background:linear-gradient(180deg, #d9dde2, #9da3ab);box-shadow:inset 0 0 0 1px rgba(0,0,0,0.15)');
    root.appendChild(door);
    parts.shutter = door;
    root.appendChild(el('div', 'position:absolute;left:8%;right:8%;top:66%;height:24%;border-radius:6px;background:repeating-linear-gradient(90deg, rgba(0,0,0,0.22) 0 3px, rgba(255,255,255,0.05) 3px 9px)'));
    root.appendChild(el('div', `position:absolute;left:8%;top:5%;font:700 13px/1 'Space Grotesk',sans-serif;letter-spacing:0.06em;color:rgba(255,255,255,0.75)`, 'Z'));
    root.appendChild(el('div', 'position:absolute;right:7%;top:5%;width:12px;height:12px;border-radius:2px;background:rgba(0,0,0,0.45)'));
  }
  if (k === 'player') {
    // A pocket music player: screen above a round control pad, the connector at the bottom
    root.appendChild(el('div', `position:absolute;inset:0;border-radius:22px;background:linear-gradient(160deg, ${body}, ${body} 55%, rgba(0,0,0,0.12)), ${body};box-shadow:inset 0 0 0 1px rgba(0,0,0,0.12), inset 0 2px 0 rgba(255,255,255,0.5), inset 0 -10px 18px rgba(0,0,0,0.12)`));
    root.appendChild(el('div', 'position:absolute;left:8%;top:4.5%;width:84%;height:45%;border-radius:8px;background:#111;box-shadow:inset 0 0 0 1px rgba(0,0,0,0.3)'));
    const pad = el('div', 'position:absolute;left:50%;top:73%;width:104px;height:104px;margin:-52px 0 0 -52px;border-radius:50%;background:radial-gradient(circle at 50% 35%, rgba(255,255,255,0.9), rgba(0,0,0,0.05) 70%), #f1f1ee;box-shadow:inset 0 0 0 1px rgba(0,0,0,0.12), 0 1px 2px rgba(0,0,0,0.15)');
    pad.appendChild(el('div', 'position:absolute;left:32px;top:32px;width:40px;height:40px;border-radius:50%;background:#e9e9e5;box-shadow:inset 0 1px 2px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.06)'));
    root.appendChild(pad);
    root.appendChild(el('div', 'position:absolute;left:41%;bottom:1.5%;width:18%;height:2.4%;border-radius:2px;background:rgba(0,0,0,0.35)'));
  }
  if (k === 'reader') {
    // An e-reader: a plain bezel round a paper-grey screen
    root.appendChild(el('div', `position:absolute;inset:0;border-radius:14px;background:${body};box-shadow:inset 0 0 0 1px rgba(255,255,255,0.08), inset 0 -8px 14px rgba(0,0,0,0.25)`));
    root.appendChild(el('div', 'position:absolute;left:41%;bottom:1.5%;width:18%;height:2.2%;border-radius:2px;background:rgba(0,0,0,0.5)'));
  }
  if (k === 'phone') {
    // A phone: thin frame, the screen nearly edge to edge, side buttons
    root.appendChild(el('div', 'position:absolute;left:-2px;top:22%;width:3px;height:9%;border-radius:2px;background:#3a3d44'));
    root.appendChild(el('div', 'position:absolute;right:-2px;top:28%;width:3px;height:14%;border-radius:2px;background:#3a3d44'));
    root.appendChild(el('div', `position:absolute;inset:0;border-radius:26px;background:${body};box-shadow:inset 0 0 0 2px #3a3d44, inset 0 0 0 4px #0c0d10`));
  }
  if (k === 'sd') {
    // The label side of a card held to go in: the contact edge (with its clipped corner) at the
    // bottom, since the card drops into the reader bottom first. The contacts themselves are on
    // the back. The lock slider is on the side, nearer the top.
    const shape = 'polygon(0 0, 100% 0, 100% 100%, 20% 100%, 0 87%)';
    root.appendChild(el('div', `position:absolute;inset:0;background:${body};border-radius:6px;clip-path:${shape};box-shadow:inset 0 0 0 1px rgba(255,255,255,0.1), inset 0 8px 12px rgba(255,255,255,0.05), inset 0 -8px 12px rgba(0,0,0,0.3)`));
    root.appendChild(el('div', 'position:absolute;right:-3px;top:22%;width:7px;height:18%;border-radius:2px;background:#e8e9ec;box-shadow:inset 0 0 0 1px rgba(0,0,0,0.25)'));
    root.appendChild(el('div', 'position:absolute;left:12%;right:6%;bottom:4%;height:5%;border-radius:2px;background:repeating-linear-gradient(90deg, rgba(0,0,0,0.25) 0 2px, transparent 2px 10px)'));
    root.appendChild(el('div', `position:absolute;right:9%;bottom:13%;font:700 15px/1 'Space Grotesk',sans-serif;font-style:italic;color:rgba(255,255,255,0.85)`, 'SD'));
    root.appendChild(el('div', `position:absolute;left:12%;bottom:14%;font:600 8px/1 'JetBrains Mono',monospace;letter-spacing:0.08em;color:rgba(255,255,255,0.6)`, design.capacity || ''));
  }
  if (k === 'usb') {
    const plug = el('div', 'position:absolute;left:28px;top:222px;width:64px;height:64px;border-radius:2px 2px 4px 4px;background:linear-gradient(90deg, #9ea4ab 0%, #e3e6ea 45%, #b3b9c0 100%);box-shadow:inset 0 0 0 1px rgba(0,0,0,0.15)');
    plug.appendChild(el('div', 'position:absolute;left:12px;top:16px;width:12px;height:9px;border-radius:1px;background:#2a2c30'));
    plug.appendChild(el('div', 'position:absolute;right:12px;top:16px;width:12px;height:9px;border-radius:1px;background:#2a2c30'));
    root.appendChild(plug);
    root.appendChild(el('div', `position:absolute;left:0;top:0;width:120px;height:230px;border-radius:16px 16px 10px 10px;background:${body};box-shadow:inset 0 0 0 1px rgba(255,255,255,0.12), inset 0 -10px 18px rgba(0,0,0,0.2), inset 0 8px 12px rgba(255,255,255,0.12)`));
    root.appendChild(el('div', 'position:absolute;left:52px;top:9px;width:16px;height:16px;border-radius:50%;background:rgba(0,0,0,0.35);box-shadow:inset 0 1px 2px rgba(0,0,0,0.5)'));
    const led = el('div', 'position:absolute;left:50px;top:32px;width:20px;height:5px;border-radius:3px;background:#2a3b31');
    root.appendChild(led);
    parts.led = led;
  }
  if (k === 'umd') {
    // The shell, traced from a real one: a near-full circle on top, a base block a little wider
    // than the circle (a small step where they meet), rounded corners, a gently bowed bottom
    // edge and two oval holes. Pale plastic; clear over the disc, so the round label you see is
    // the disc itself (it turns when the disc spins).
    root.appendChild(el('div', 'position:absolute;inset:0', `<svg viewBox="0 0 220 222" width="220" height="222" style="display:block;overflow:visible"><defs>
      <linearGradient id="umdShell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.35" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <path d="${UMD_PATH}" fill="${body}"/>
      <path d="${UMD_PATH}" fill="url(#umdShell)"/>
      <path d="${UMD_PATH}" fill="none" stroke="rgba(0,0,0,0.18)" stroke-width="1"/>
      <path d="${UMD_PATH}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2.5" transform="translate(110 111) scale(0.975) translate(-110 -111)"/>
      <circle cx="110" cy="101" r="101.5" fill="rgba(0,0,0,0.05)" stroke="rgba(0,0,0,0.16)" stroke-width="1"/>
      <ellipse cx="40" cy="194" rx="6.5" ry="5" fill="rgba(0,0,0,0.55)" stroke="rgba(255,255,255,0.5)" stroke-width="1"/>
      <ellipse cx="181" cy="194" rx="7.5" ry="5" fill="rgba(0,0,0,0.55)" stroke="rgba(255,255,255,0.5)" stroke-width="1"/>
    </svg>`));
    const disc = el('div', 'position:absolute;inset:0;transform-origin:110px 101px;will-change:transform');
    root.appendChild(disc);
    parts.disc = disc;
  }

  const lb = d.lb;
  const paperCss = lined ? `repeating-linear-gradient(180deg, transparent 0 15px, rgba(70,100,170,0.22) 15px 16px), ${paper}` : paper;
  const label = el('div', `position:absolute;left:${lb.l}%;top:${lb.t}%;width:${lb.w}%;height:${lb.h}%;border-radius:${lb.r};background:${paperCss};overflow:hidden;box-shadow:${lb.shadow}`);
  (design.items || []).forEach((it) => label.appendChild(item(it)));
  (parts.disc || root).appendChild(label);
  parts.label = label;

  if (k === 'phone') {
    // the camera pill and the home bar, over the screen
    root.appendChild(el('div', 'position:absolute;left:38%;top:5%;width:24%;height:3.4%;border-radius:999px;background:#0b0c0e;pointer-events:none'));
    root.appendChild(el('div', 'position:absolute;left:34%;bottom:4%;width:32%;height:1.2%;border-radius:999px;background:rgba(255,255,255,0.75);pointer-events:none'));
  }
  if (k === 'umd') {
    // the clear rim at the label's edge (on the disc), and the case's frosted hub over the middle
    parts.disc.appendChild(el('div', `position:absolute;left:${d.lb.l}%;top:${d.lb.t}%;width:${d.lb.w}%;height:${d.lb.h}%;box-sizing:border-box;border-radius:50%;border:1px solid rgba(0,0,0,0.16);box-shadow:inset 0 0 0 2px rgba(255,255,255,0.2);background:linear-gradient(150deg, rgba(255,255,255,0.18), rgba(255,255,255,0) 45%);pointer-events:none`));
    const hub = el('div', 'position:absolute;left:73px;top:64px;width:74px;height:74px;border-radius:50%;background:radial-gradient(circle at 45% 40%, rgba(255,255,255,0.98), rgba(236,238,241,0.94));box-shadow:inset 0 0 0 1px rgba(0,0,0,0.12), 0 0 0 1px rgba(255,255,255,0.5), 0 1px 3px rgba(0,0,0,0.18);pointer-events:none');
    hub.appendChild(el('div', 'position:absolute;left:13px;top:13px;width:48px;height:48px;box-sizing:border-box;border-radius:50%;border:1.5px solid rgba(0,0,0,0.07)'));
    // the IOKIG wordmark on the hub. The hub is part of the case, so it stays still while the
    // disc (and its label) turns round underneath it
    hub.appendChild(el('div', 'position:absolute;left:0;right:0;top:31px;text-align:center;font:800 9.5px/1 Inter, sans-serif;letter-spacing:0.14em;text-indent:0.14em;color:#211f1c', 'IOKIG'));
    root.appendChild(hub);
  }
  if (k === 'cd') {
    const hub = el('div', 'position:absolute;left:98px;top:98px;width:104px;height:104px;border-radius:50%;background:rgba(226,231,236,0.5);box-shadow:inset 0 0 0 1px rgba(0,0,0,0.14), 0 0 0 1px rgba(255,255,255,0.35);pointer-events:none');
    hub.appendChild(el('div', 'position:absolute;left:20px;top:20px;width:64px;height:64px;box-sizing:border-box;border-radius:50%;border:2px solid rgba(0,0,0,0.1)'));
    root.appendChild(hub);
  }
  if (opts.led && parts.led) setLed(parts.led, true);
  return { el: root, parts };
}

export function setLed(led, on) {
  if (!led) return;
  led.style.background = on ? '#7dffb0' : '#2a3b31';
  led.style.boxShadow = on ? '0 0 8px rgba(125,255,176,0.9)' : 'none';
}

/** The built-in label artwork as SVG markup, by name (Label Studio's palette). */
export function artSvg(name) {
  return ART[name] || '';
}
