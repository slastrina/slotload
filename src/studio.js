// Label Studio: design a label for a drive (text, pictures, the built-in artwork, shell and
// paper colours), set what it launches, preview the insert, and write SLOTLOAD.JSON to the
// drive. Writing only ever happens from the Write button, after the user picked the drive and
// confirmed in a dialog that names it.

import { renderMedia, DIMS, ART_NAMES, artSvg } from './shared/media.js';

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const KINDS = [['floppy', 'Floppy'], ['zip', 'Zip'], ['cd', 'CD'], ['dvd', 'DVD'], ['usb', 'USB'], ['sd', 'SD'], ['umd', 'UMD']];
const KIND_LABEL = { floppy: '3.5" floppy', zip: 'Zip disk', cd: 'CD-ROM', dvd: 'DVD', usb: 'USB drive', sd: 'SD card', umd: 'UMD' };
const FONTS = [['marker', 'Marker', "'Permanent Marker', cursive"], ['grotesk', 'Grotesk', "'Space Grotesk', sans-serif"], ['mono', 'Mono', "'JetBrains Mono', monospace"]];
const INKS = ['#1f2a44', '#16181c', '#b3261e', '#2d6a4f', '#5b3fd1', '#ff5fa2', '#7fe3ff', '#ffffff'];
const SHELLS = {
  floppy: ['#2d4fb3', '#2b2c30', '#d8d2c4', '#c2372f', '#2f8f6b', '#f0b429'],
  zip: ['#2a3550', '#1f2329', '#3a6df0', '#d8d2c4', '#2f8f6b'],
  usb: ['#f06a2a', '#1f2329', '#3a6df0', '#e8e8e4', '#7c4dff', '#2fbf71'],
  sd: ['#1d1f24', '#2f6fed', '#e9483b', '#f0b429', '#e8e8e4'],
  umd: ['#e6e7ea', '#2a2c31', '#cfe0f5', '#f3d3dc', '#d5ecdf'],
  cd: [], dvd: [],
};
const PAPERS = {
  floppy: ['#fbf8ef', '#ffffff', '#fff3b0', '#d9ecff'],
  zip: ['#f4f1e8', '#ffffff', '#fff3b0', '#d9ecff'],
  cd: ['#1a0d33', '#fbf8ef', '#0f2a2a', '#f04e3e'],
  dvd: ['#1c1530', '#fbf8ef', '#0f2a2a', '#f04e3e'],
  usb: ['#ffffff', '#fff3b0', '#16181c', '#d9ecff'],
  sd: ['#2f6fed', '#e9483b', '#ffffff', '#16181c'],
  umd: ['#0d1b2a', '#fbf8ef', '#ffffff', '#1a0d33'],
};
const SCALE = { floppy: 1.7, zip: 1.7, cd: 1.45, dvd: 1.45, usb: 1.75, sd: 2.3, umd: 1.85 };

/** A fresh label for a kind, named `vol`. */
function fresh(kind, vol = 'UNTITLED') {
  const dark = ['cd', 'dvd', 'umd', 'sd'].includes(kind);
  const ink = dark ? '#f4f1ff' : '#1f2a44';
  const base = { kind, body: SHELLS[kind][0] || '', labelBg: PAPERS[kind][0], lined: kind === 'floppy', vol, app: '', mode: 'none', open: '', run: '', perPlatform: false, mac: '', win: '', linux: '', askFirst: true, sign: true, sound: true };
  const centred = { floppy: false, zip: false }[kind] === undefined;
  base.items = [centred
    ? { id: 't1', type: 'text', text: vol, font: 'grotesk', weight: 700, size: kind === 'sd' || kind === 'usb' ? 14 : 20, color: ink, x: 6, y: kind === 'cd' || kind === 'dvd' || kind === 'umd' ? 68 : 40, w: 88, align: 'center', rot: 0 }
    : { id: 't1', type: 'text', text: vol, font: 'marker', size: 24, color: ink, x: 8, y: 16, rot: -3 }];
  return base;
}

let doc = fresh('floppy', 'STARFALL');
let sel = null;
let S = null;
let target = '';
let dirty = false;
let existing = false; // the target already has a SLOTLOAD.JSON

function ink() {
  const h = (doc.labelBg || '#ffffff').replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.5 ? '#f4f1ff' : '#1f2a44';
}
const design = () => ({ body: doc.body || undefined, labelBg: doc.labelBg, lined: doc.lined, items: doc.items });
const selected = () => doc.items.find((i) => i.id === sel) || null;
function touch() { dirty = true; }

// ----------------------------------------------------------------- manifest

function manifest(forPreview = false) {
  const m = { slotload: 1, media: doc.kind, volume: doc.vol };
  if (doc.app) m.app = doc.app;
  const items = doc.items.map((it) => (forPreview && it.src?.startsWith('data:') ? { ...it, src: `slotload-art/picture (${Math.round(it.src.length * 0.75 / 1024)} KB)` } : it));
  m.label = { ...(doc.kind === 'cd' || doc.kind === 'dvd' ? {} : { body: doc.body }), labelBg: doc.labelBg, lined: doc.lined, items };
  if (doc.kind !== 'umd' && doc.mode === 'open' && doc.open) m.open = doc.open;
  if (doc.kind !== 'umd' && doc.mode === 'command' && doc.run) {
    m.launch = { default: doc.run };
    if (doc.perPlatform) {
      if (doc.mac) m.launch.macos = doc.mac;
      if (doc.win) m.launch.windows = doc.win;
      if (doc.linux) m.launch.linux = doc.linux;
    }
  }
  m.askBeforeLaunch = doc.askFirst;
  m.insertSound = doc.sound;
  if (forPreview && doc.sign) m.signature = `ed25519:${S?.key?.fingerprint || 'your key'}… (added when written)`;
  return m;
}

function fromManifest(man, fallbackKind) {
  const kind = KINDS.some(([k]) => k === man.media) ? man.media : fallbackKind || 'floppy';
  const l = man.label || {};
  const launch = man.launch || {};
  doc = {
    kind, body: l.body || SHELLS[kind][0] || '', labelBg: l.labelBg || l.paper || PAPERS[kind][0], lined: !!l.lined,
    items: (l.items || []).map((it, i) => ({ id: it.id || `i${i}`, ...it })),
    vol: man.volume || 'UNTITLED', app: man.app || '', open: man.open || '', run: launch.default || '', mac: launch.macos || '', win: launch.windows || '', linux: launch.linux || '',
    mode: man.open ? 'open' : launch.default ? 'command' : 'none', perPlatform: !!(launch.macos || launch.windows || launch.linux),
    askFirst: man.askBeforeLaunch !== false, sign: true, sound: man.insertSound !== false,
  };
}

// -------------------------------------------------------------------- render

function renderHeader() {
  $('filename').textContent = `${(doc.vol || 'untitled').toLowerCase()} · SLOTLOAD.JSON`;
  $('kinds').innerHTML = KINDS.map(([k, n]) => `<button data-kind="${k}" aria-pressed="${doc.kind === k}">${n}</button>`).join('');
  const cur = S?.current || [];
  if (target && !cur.some((m) => m.mount === target)) target = '';
  if (!target && cur.length === 1) target = cur[0].mount;
  $('target').innerHTML = cur.length
    ? `<option value="">Choose a drive…</option>${cur.map((m) => `<option value="${esc(m.mount)}" ${m.mount === target ? 'selected' : ''}>${esc(m.vol)} · ${esc(m.kindLabel)}</option>`).join('')}`
    : '<option value="">No drive plugged in</option>';
  $('target').disabled = !cur.length;
  $('write').disabled = !target;
}

function renderStage() {
  const stage = $('stage');
  const d = DIMS[doc.kind];
  const sc = SCALE[doc.kind];
  stage.style.width = `${Math.round(d.w * sc)}px`;
  stage.style.height = `${Math.round(d.h * sc)}px`;
  const drawn = renderMedia(doc.kind, design());
  drawn.el.style.transform = `scale(${sc})`;
  const kids = [...drawn.parts.label.children];
  doc.items.forEach((it, i) => {
    const node = kids[i];
    if (!node) return;
    node.dataset.item = it.id;
    if (it.id === sel) node.classList.add('sel-outline');
    node.addEventListener('pointerdown', (e) => startDrag(e, it.id, drawn.parts.label));
  });
  stage.replaceChildren(drawn.el);
}

function renderLayers() {
  const box = $('layers');
  if (!doc.items.length) { box.innerHTML = '<p class="muted" style="margin:0;font-size:12.5px">The label is empty. Add text, an image or artwork above.</p>'; return; }
  box.innerHTML = doc.items.slice().reverse().map((it) => {
    const name = it.type === 'text' ? String(it.text).replace(/\n/g, ' ') : it.type === 'art' ? ART_NAMES[it.art] || it.art : (it.alt || 'Image');
    const badge = it.type === 'text' ? 'Aa' : it.type === 'art' ? 'ART' : 'IMG';
    return `<div class="layer ${it.id === sel ? 'on' : ''}">
      <button class="pick" data-sel="${esc(it.id)}"><span class="badge">${badge}</span><span class="name">${esc(name)}</span></button>
      <button class="ic" data-up="${esc(it.id)}" aria-label="Bring ${esc(name)} forward"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg></button>
      <button class="ic" data-down="${esc(it.id)}" aria-label="Send ${esc(name)} backward"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
      <button class="ic" data-del="${esc(it.id)}" aria-label="Delete ${esc(name)}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
    </div>`;
  }).join('');
}

function renderSwatches() {
  const k = doc.kind;
  const dots = (list, key, sq) => `<div class="dots ${sq ? 'sq' : ''}">${list.map((c) => `<button data-${key}="${c}" aria-label="${key} ${c}" aria-pressed="${doc[key === 'shell' ? 'body' : 'labelBg'] === c}" style="background:${c}"></button>`).join('')}</div>`;
  $('swatches').innerHTML = `
    ${SHELLS[k].length ? `<div class="grp"><span>${k === 'usb' ? 'Stick colour' : k === 'sd' ? 'Card colour' : 'Shell colour'}</span>${dots(SHELLS[k], 'shell')}</div>` : ''}
    <div class="grp"><span>${k === 'cd' || k === 'dvd' ? 'Print background' : 'Label paper'}</span>${dots(PAPERS[k], 'paper', true)}</div>
    ${k === 'floppy' || k === 'zip' ? `<label class="chk" style="align-self:flex-end;gap:8px;min-height:28px"><input type="checkbox" id="lined" ${doc.lined ? 'checked' : ''}>Ruled lines</label>` : ''}`;
}

function renderInspector() {
  const it = selected();
  const box = $('inspector');
  if (!it) {
    box.innerHTML = '<div style="display:flex;justify-content:space-between"><p class="eyebrow">Selected</p></div><p class="muted" style="margin:0;font-size:12.5px">Select something on the label to edit it.</p>';
    return;
  }
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center"><p class="eyebrow">Selected</p><span class="mono muted" style="font-size:11px" id="pos">X ${Math.round(it.x)}%  Y ${Math.round(it.y)}%</span></div>
    ${it.type === 'text' ? `
      <label class="lbl" for="i-text">Text</label>
      <textarea class="field" id="i-text" rows="2">${esc(it.text)}</textarea>
      <span class="lbl">Font</span>
      <div class="seg">${FONTS.map(([id, n, css]) => `<button data-font="${id}" aria-pressed="${it.font === id}" style="font-family:${css}">${n}</button>`).join('')}</div>
      <label class="lbl" for="i-size">Size<span>${it.size || 16} px</span></label>
      <input type="range" id="i-size" min="7" max="48" value="${it.size || 16}">` : `
      <label class="lbl" for="i-w">Size<span>${it.w || 30}% of label</span></label>
      <input type="range" id="i-w" min="8" max="100" value="${it.w || 30}">`}
    <label class="lbl" for="i-rot">Rotation<span>${it.rot || 0}°</span></label>
    <input type="range" id="i-rot" min="-25" max="25" value="${it.rot || 0}">
    ${it.type !== 'image' ? `<span class="lbl">Ink</span><div class="dots">${INKS.map((c) => `<button data-ink="${c}" aria-label="Ink ${c}" aria-pressed="${it.color === c}" style="background:${c}"></button>`).join('')}</div>` : ''}
    <button class="btn danger small" style="align-self:flex-start" data-del="${esc(it.id)}">Remove from label</button>`;
}

function renderAutorun() {
  const umd = doc.kind === 'umd';
  const mode = doc.mode;
  const picked = !!target;
  $('autorun').innerHTML = `
    <p class="eyebrow">When it's inserted</p>
    <label class="lbl" for="a-vol">Name shown</label>
    <input class="field mono" id="a-vol" value="${esc(doc.vol)}" maxlength="32">
    ${umd ? '<p class="muted" style="margin:0;font-size:12.5px">A UMD plays in PPSSPP from its own card, so there\'s nothing to set here.</p>' : `
    <div class="seg" role="group" aria-label="When it's inserted">
      <button data-mode="none" aria-pressed="${mode === 'none'}">Label only</button>
      <button data-mode="open" aria-pressed="${mode === 'open'}">Open a file</button>
      <button data-mode="command" aria-pressed="${mode === 'command'}">Command line</button>
    </div>
    ${mode === 'none' ? '<p class="muted" style="margin:0;font-size:12.5px">The label shows and the drive\'s files are offered. Nothing runs.</p>' : ''}
    ${mode === 'open' ? `
      <p class="muted" style="margin:0;font-size:12.5px">Opens a file or app that's on the drive, the way double-clicking it would. It goes wherever the drive goes.</p>
      <div style="display:flex;gap:8px">
        <input class="field mono" id="a-open" value="${esc(doc.open)}" placeholder="Starfall.app or docs/readme.pdf" style="flex:1">
        <button class="btn" id="a-browse" ${picked ? '' : 'disabled title="Choose the drive at the top first"'}>Browse…</button>
      </div>
      ${picked ? '' : '<p class="muted" style="margin:0;font-size:12px">Choose the drive at the top to browse it.</p>'}` : ''}
    ${mode === 'command' ? `
      <p class="muted" style="margin:0;font-size:12.5px">A command line, run in a shell (sh on macOS and Linux, cmd on Windows) from the drive's folder.</p>
      <input class="field mono" id="a-run" value="${esc(doc.run)}" placeholder="./start.sh --fullscreen">
      <label class="chk">A different command per platform<input type="checkbox" id="a-per" ${doc.perPlatform ? 'checked' : ''}></label>
      ${doc.perPlatform ? `<div class="plat">
        <label for="a-mac">macOS</label><input class="field mono" id="a-mac" value="${esc(doc.mac)}" placeholder="Uses the command above">
        <label for="a-win">Windows</label><input class="field mono" id="a-win" value="${esc(doc.win)}" placeholder="Uses the command above">
        <label for="a-linux">Linux</label><input class="field mono" id="a-linux" value="${esc(doc.linux)}" placeholder="Uses the command above">
      </div>` : ''}` : ''}
    ${mode !== 'none' ? `
      <label class="lbl" for="a-app">Name on the Run card</label>
      <input class="field" id="a-app" value="${esc(doc.app)}" placeholder="${esc(mode === 'open' && doc.open ? doc.open.split('/').pop().replace(/\.[^.]+$/, '') : 'Starfall')}">
      <label class="chk">Ask before opening<input type="checkbox" id="a-ask" ${doc.askFirst ? 'checked' : ''}></label>` : ''}`}
    <label class="chk">Sign with my Slotload key<input type="checkbox" id="a-sign" ${doc.sign ? 'checked' : ''}></label>
    <label class="chk">Insert sound<input type="checkbox" id="a-sound" ${doc.sound ? 'checked' : ''}></label>`;
}

function renderJson() {
  $('json').textContent = JSON.stringify(manifest(true), null, 2);
  $('filename').textContent = `${(doc.vol || 'untitled').toLowerCase()} · SLOTLOAD.JSON`;
}

/** Everything: after loading, switching kinds, adding or removing things. */
function renderAll() {
  renderHeader();
  renderStage();
  renderLayers();
  renderSwatches();
  renderInspector();
  renderAutorun();
  renderJson();
}
/** The label changed but the panels' structure didn't (typing, dragging, a slider). */
function renderLight() {
  renderStage();
  renderLayers();
  renderJson();
}

// --------------------------------------------------------------------- edits

function addItem(it) {
  doc.items.push(it);
  sel = it.id;
  touch();
  renderStage(); renderLayers(); renderInspector(); renderJson();
}
function updItem(id, patch, light = true) {
  doc.items = doc.items.map((i) => (i.id === id ? { ...i, ...patch } : i));
  touch();
  if (light) renderLight();
}
function removeItem(id) {
  doc.items = doc.items.filter((i) => i.id !== id);
  if (sel === id) sel = null;
  touch();
  renderStage(); renderLayers(); renderInspector(); renderJson();
}
function moveItem(id, dir) {
  const a = doc.items.slice();
  const i = a.findIndex((x) => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= a.length) return;
  [a[i], a[j]] = [a[j], a[i]];
  doc.items = a;
  touch();
  renderLight();
}

let drag = null;
function startDrag(e, id, labelEl) {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const it = doc.items.find((x) => x.id === id);
  const r = labelEl.getBoundingClientRect();
  drag = { id, sx: e.clientX, sy: e.clientY, ox: it.x || 0, oy: it.y || 0, w: r.width || 1, h: r.height || 1 };
  if (sel !== id) { sel = id; renderInspector(); renderLayers(); }
  addEventListener('pointermove', onDrag);
  addEventListener('pointerup', endDrag, { once: true });
}
function onDrag(e) {
  if (!drag) return;
  const x = Math.max(-20, Math.min(100, Math.round((drag.ox + (e.clientX - drag.sx) / drag.w * 100) * 10) / 10));
  const y = Math.max(-20, Math.min(100, Math.round((drag.oy + (e.clientY - drag.sy) / drag.h * 100) * 10) / 10));
  updItem(drag.id, { x, y });
  const p = $('pos');
  if (p) p.textContent = `X ${Math.round(x)}%  Y ${Math.round(y)}%`;
}
function endDrag() {
  removeEventListener('pointermove', onDrag);
  setTimeout(() => { drag = null; }, 0);
}

// ------------------------------------------------------------------- events

$('arts').innerHTML = Object.entries(ART_NAMES).map(([id, n]) => `<button class="tool" data-art="${id}" aria-label="Add ${n}" title="${n}"><span>${artSvg(id)}</span></button>`).join('');

document.addEventListener('click', (e) => {
  const t = e.target;
  const k = t.closest('[data-kind]');
  if (k) {
    const kind = k.dataset.kind;
    if (kind === doc.kind) return;
    doc.kind = kind;
    if (!SHELLS[kind].includes(doc.body)) doc.body = SHELLS[kind][0] || '';
    if (!PAPERS[kind].includes(doc.labelBg)) doc.labelBg = PAPERS[kind][0];
    doc.lined = doc.lined && kind === 'floppy';
    sel = null; touch(); renderAll();
    return;
  }
  const a = t.closest('[data-art]');
  if (a) return addItem({ id: `a${Date.now()}`, type: 'art', art: a.dataset.art, x: 36, y: 22, w: 28, color: ink(), rot: 0 });
  const s = t.closest('[data-sel]');
  if (s) { sel = s.dataset.sel; renderStage(); renderLayers(); renderInspector(); return; }
  const up = t.closest('[data-up]'); if (up) return moveItem(up.dataset.up, 1);
  const dn = t.closest('[data-down]'); if (dn) return moveItem(dn.dataset.down, -1);
  const del = t.closest('[data-del]'); if (del) return removeItem(del.dataset.del);
  const sh = t.closest('[data-shell]'); if (sh) { doc.body = sh.dataset.shell; touch(); renderLight(); renderSwatches(); return; }
  const pa = t.closest('[data-paper]'); if (pa) { doc.labelBg = pa.dataset.paper; touch(); renderLight(); renderSwatches(); return; }
  const f = t.closest('[data-font]'); if (f && sel) { updItem(sel, { font: f.dataset.font }); renderInspector(); return; }
  const md = t.closest('[data-mode]'); if (md) { doc.mode = md.dataset.mode; touch(); renderAutorun(); renderJson(); return; }
  if (t.closest('#a-browse')) { browse(); return; }
  const i = t.closest('[data-ink]'); if (i && sel) { updItem(sel, { color: i.dataset.ink }); renderInspector(); return; }
});

$('canvas').addEventListener('pointerdown', (e) => {
  if (drag || e.target.closest('[data-item]') || e.target.closest('.swatches')) return;
  if (sel) { sel = null; renderStage(); renderLayers(); renderInspector(); }
});

$('add-text').addEventListener('click', () => addItem({ id: `t${Date.now()}`, type: 'text', text: 'New text', font: 'marker', size: 18, color: ink(), x: 14, y: 34, rot: 0 }));
$('add-image').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > 2 * 1024 * 1024) { toast('Pictures need to be under 2 MB.'); return; }
  const rd = new FileReader();
  rd.onload = () => addItem({ id: `i${Date.now()}`, type: 'image', src: rd.result, alt: f.name, x: 20, y: 15, w: 40, rot: 0 });
  rd.readAsDataURL(f);
});

document.addEventListener('input', (e) => {
  const t = e.target, it = selected();
  const v = t.value;
  switch (t.id) {
    case 'i-text': if (it) updItem(it.id, { text: v }); break;
    case 'i-size': if (it) { updItem(it.id, { size: Number(v) }); t.previousElementSibling.querySelector('span').textContent = `${v} px`; } break;
    case 'i-w': if (it) { updItem(it.id, { w: Number(v) }); t.previousElementSibling.querySelector('span').textContent = `${v}% of label`; } break;
    case 'i-rot': if (it) { updItem(it.id, { rot: Number(v) }); t.previousElementSibling.querySelector('span').textContent = `${v}°`; } break;
    case 'a-vol': doc.vol = v; touch(); renderJson(); break;
    case 'a-app': doc.app = v; touch(); renderJson(); break;
    case 'a-run': doc.run = v; touch(); renderJson(); break;
    case 'a-open': doc.open = v.replace(/\\/g, '/').replace(/^\/+/, ''); touch(); renderJson(); break;
    case 'a-mac': doc.mac = v; touch(); renderJson(); break;
    case 'a-win': doc.win = v; touch(); renderJson(); break;
    case 'a-linux': doc.linux = v; touch(); renderJson(); break;
    default: break;
  }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'lined') { doc.lined = t.checked; touch(); renderLight(); }
  if (t.id === 'a-ask') { doc.askFirst = t.checked; touch(); renderJson(); }
  if (t.id === 'a-per') { doc.perPlatform = t.checked; touch(); renderAutorun(); renderJson(); }
  if (t.id === 'a-sign') { doc.sign = t.checked; touch(); renderJson(); }
  if (t.id === 'a-sound') { doc.sound = t.checked; touch(); renderJson(); }
  if (t.id === 'target') { target = t.value; $('write').disabled = !target; checkExisting(); renderAutorun(); }
});

addEventListener('keydown', (e) => {
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  const it = selected();
  if (typing || !it) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeItem(it.id); }
  const step = e.shiftKey ? 5 : 1;
  const nudge = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (nudge) { e.preventDefault(); updItem(it.id, { x: (it.x || 0) + nudge[0], y: (it.y || 0) + nudge[1] }); }
});

// ------------------------------------------------------------------ printing

/** Each kind's sticker at its real size (mm), its shape, and how many fit a page. */
const STICKER = {
  floppy: { w: 69, h: 46, copies: 8, name: '3.5" floppy label' },
  zip: { w: 64, h: 32, copies: 10, name: 'Zip disk label' },
  cd: { w: 116, h: 116, round: true, hole: 41, copies: 2, name: 'CD label' },
  dvd: { w: 116, h: 116, round: true, hole: 41, copies: 2, name: 'DVD label' },
  usb: { w: 22, h: 34, copies: 24, name: 'USB stick label' },
  sd: { w: 22, h: 20, copies: 30, name: 'SD card label' },
  umd: { w: 56, h: 47, radius: '48% 48% 5% 5% / 58% 58% 5% 5%', copies: 8, name: 'UMD label' },
};
const MM = 96 / 25.4;

/** Lays out copies of the label at the sticker's real size and opens the print dialog. */
async function printLabel() {
  const k = doc.kind, st = STICKER[k], d = DIMS[k];
  const lw = d.w * d.lb.w / 100, lh = d.h * d.lb.h / 100;
  const sheet = $('print-sheet');
  sheet.innerHTML = `<h1>${esc(doc.vol)} · ${esc(st.name)}</h1><p>${st.w} × ${st.h} mm. Print at 100% (no scaling), then cut along the dashed lines.</p><div class="grid"></div>`;
  const grid = sheet.querySelector('.grid');
  for (let i = 0; i < st.copies; i++) {
    const cut = document.createElement('div');
    cut.className = 'cut';
    cut.style.width = `${st.w}mm`;
    cut.style.height = `${st.h}mm`;
    if (st.round) cut.style.borderRadius = '50%';
    else if (st.radius) cut.style.borderRadius = st.radius;
    const label = renderMedia(k, design()).parts.label;
    label.style.cssText += `;position:absolute;left:0;top:0;width:${lw}px;height:${lh}px;box-shadow:none;transform-origin:0 0;transform:scale(${(st.w * MM) / lw}, ${(st.h * MM) / lh})`;
    const box = document.createElement('div');
    box.appendChild(label);
    cut.appendChild(box);
    if (st.hole) {
      const h = document.createElement('div');
      h.className = 'hole';
      Object.assign(h.style, { width: `${st.hole}mm`, height: `${st.hole}mm`, left: `${(st.w - st.hole) / 2}mm`, top: `${(st.h - st.hole) / 2}mm` });
      cut.appendChild(h);
    }
    grid.appendChild(cut);
  }
  // Let pictures and fonts settle before the print dialog takes its snapshot
  await document.fonts.ready;
  await new Promise((r) => setTimeout(r, 150));
  invoke('print_studio').catch(() => window.print());
}
$('print').addEventListener('click', printLabel);

/** Browse the chosen drive for the file or app to open. */
async function browse() {
  if (!target) return;
  try {
    const rel = await invoke('choose_on_drive', { mount: target });
    if (rel) {
      doc.open = rel;
      if (!doc.app) doc.app = rel.split('/').pop().replace(/\.[^.]+$/, '');
      touch(); renderAutorun(); renderJson();
    }
  } catch (e) { toast(String(e)); }
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), 3200);
}

// ------------------------------------------------------- preview and write

$('try').addEventListener('click', () => {
  invoke('try_demo', {
    id: 'studio',
    media: {
      kind: doc.kind, vol: doc.vol, kindLabel: KIND_LABEL[doc.kind], app: doc.app || (doc.open ? doc.open.split('/').pop().replace(/\.[^.]+$/, '') : ''),
      run: doc.kind !== 'umd' && doc.mode === 'command' ? doc.run : '', openFile: doc.kind !== 'umd' && doc.mode === 'open' ? doc.open : undefined,
      accent: '#7b93ff', caption: 'Label Studio preview', label: design(),
      signature: doc.sign ? 'trusted' : 'none', signer: 'you', signed: doc.sign, insertSound: doc.sound,
      umd: doc.kind === 'umd' ? { title: doc.vol, files: ['UMD9660.ISO'] } : undefined,
    },
  });
});

async function checkExisting() {
  existing = false;
  if (!target) return;
  const m = S?.current.find((c) => c.mount === target);
  existing = !!m?.hasManifest;
}

/** The only path to writing: pick a drive, press Write, confirm in a dialog that names it. */
$('write').addEventListener('click', () => {
  const m = S?.current.find((c) => c.mount === target);
  if (!m) return;
  const pictures = doc.items.filter((i) => i.src?.startsWith('data:')).length;
  const dlg = $('confirm');
  dlg.innerHTML = `
    <h2>Write this label to ${esc(m.vol)}?</h2>
    <p>Slotload will write <b>SLOTLOAD.JSON</b>${pictures ? ` and ${pictures} picture${pictures > 1 ? 's' : ''} (in <b>slotload-art/</b>)` : ''} to the top of <span class="mono">${esc(m.mount)}</span>. Nothing else on the drive changes.</p>
    ${m.hasManifest ? '<p style="color:#ffb547">It already has a Slotload label. This replaces it.</p>' : ''}
    ${doc.kind !== 'umd' && doc.mode === 'command' && doc.run ? `<p>When it goes in, Slotload will offer to run the command line <span class="mono">${esc(doc.run)}</span>${doc.askFirst ? ', asking first' : ''}.</p>` : ''}
    ${doc.kind !== 'umd' && doc.mode === 'open' && doc.open ? `<p>When it goes in, Slotload will offer to open <span class="mono">${esc(doc.open)}</span> from the drive${doc.askFirst ? ', asking first' : ''}.</p>` : ''}
    <div class="btns"><button class="btn" value="cancel" id="c-no">Cancel</button><button class="btn primary" id="c-yes">Write label</button></div>`;
  dlg.showModal();
  $('c-no').onclick = () => dlg.close();
  $('c-yes').onclick = async () => {
    dlg.close();
    try {
      await invoke('label_write', { mount: m.mount, manifest: manifest(false), sign: doc.sign });
      dirty = false;
      toast(`Label written to ${m.vol}${doc.sign ? ', signed with your key' : ''}.`);
    } catch (err) {
      toast(`Couldn't write it: ${err}`);
    }
  };
});

// --------------------------------------------------------------------- load

async function load(params) {
  const mount = params.get('mount');
  sel = null;
  if (mount) {
    target = mount;
    const man = await invoke('label_read', { mount }).catch(() => null);
    const m = S?.current.find((c) => c.mount === mount);
    if (man) fromManifest(man, m?.kind);
    else if (m) {
      // No label yet: start from what Slotload shows for it now (its name, or its pack's label)
      const kind = KINDS.some(([k]) => k === (m.look || m.kind)) ? (m.look || m.kind) : 'usb';
      doc = fresh(kind, m.vol);
      if (m.label?.items?.length) Object.assign(doc, { body: m.label.body || doc.body, labelBg: m.label.labelBg || doc.labelBg, lined: !!m.label.lined, items: m.label.items.map((it, i) => ({ id: it.id || `i${i}`, ...it })) });
    }
  } else if (params.get('new')) {
    doc = fresh('floppy', 'UNTITLED');
  }
  dirty = false;
  renderAll();
  checkExisting();
}

listen('slot://state', (e) => { S = e.payload; renderHeader(); });
listen('slot://navigate', (e) => {
  const params = new URL(e.payload.url, location.href).searchParams;
  if (!dirty) return load(params);
  const dlg = $('confirm');
  dlg.innerHTML = `<h2>Start a different label?</h2><p>The label you're working on hasn't been written to a drive. Starting another one discards it.</p>
    <div class="btns"><button class="btn" id="c-no">Keep working</button><button class="btn primary" id="c-yes">Discard it</button></div>`;
  dlg.showModal();
  $('c-no').onclick = () => dlg.close();
  $('c-yes').onclick = () => { dlg.close(); load(params); };
});
invoke('app_state').then((s) => { S = s; load(new URLSearchParams(location.search)); });
