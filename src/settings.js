// Settings: everyday options, the animation gallery ("Try an animation"), quiet hours, media
// and device packs, label signing, updates and about. Reads the app's state (slot://state) and
// changes it with set_settings patches.

import { renderMedia, DIMS } from './shared/media.js';
import { SAMPLES } from './samples.js';

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const main = document.getElementById('main');
const nav = document.getElementById('nav');
let S = null;
let section = new URLSearchParams(location.search).get('section') || 'general';
const updateState = { checking: false, result: null, error: null, notes: null, installing: false, progress: null };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const set = (patch) => invoke('set_settings', { patch });

const SECTIONS = [
  ['general', 'General'],
  ['animations', 'Try an animation'],
  ['quiet', 'Focus and presenting'],
  ['openwith', 'Open with'],
  ['media', 'Media and packs'],
  ['labels', 'Labels and signing'],
  ['updates', 'Updates'],
  ['about', 'About'],
];

const DEMO_INFO = {
  starfall: ['Starfall', 'Floppy · launches a game, signed'],
  neon: ['Neon Drive', 'CD · game and soundtrack'],
  workbench: ['Workbench', 'USB · dev tools, unsigned'],
  lumen: ['Lumen Racer', 'PSP UMD · Play in PPSSPP'],
  blank: ['Untitled disk', 'Floppy · label, no launch'],
  holiday: ['Camera card', 'SD card · photos'],
  backup97: ['Backup 97', 'Zip disk · files'],
  cinema: ['Summer Reels', 'DVD · home movies'],
  pocket: ['Music player', 'Cabled into the hub'],
  phone: ['Phone', 'iPhone or Android, over USB'],
  ereader: ['E-reader', 'Cabled into the hub'],
  passport: ['Portable drive', 'Hard drive or SSD, cabled into the hub'],
  devices: ['USB devices', 'Mic, webcam, stream deck, wheel, pedals, controller: the hub grows'],
};

/** A piece of media drawn to fit a box. */
function art(kind, label, box) {
  const d = DIMS[kind] || DIMS.usb;
  const scale = Math.min(box / d.w, box / d.h);
  const m = renderMedia(DIMS[kind] ? kind : 'usb', label || {}, { led: true }).el;
  m.style.transform = `scale(${scale})`;
  m.style.margin = `${-(d.h * (1 - scale)) / 2}px ${-(d.w * (1 - scale)) / 2}px`;
  return m;
}

function sw(key, on) {
  return `<button class="sw" role="switch" aria-checked="${!!on}" data-key="${key}"></button>`;
}
function row(key, title, sub) {
  return `<div class="row"><div class="lbl"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</div>${sw(key, S.settings[key])}</div>`;
}

const VIEWS = {
  general: () => `
    <h1>General</h1>
    <p class="lede">Slotload watches for drives, cards and discs, and plays them into a drive on screen with the label and details it finds on them.</p>
    <div class="panel">
      ${row('launchLogin', 'Start with your computer', 'Slotload opens in the menu bar when you log in.')}
      ${row('sound', 'Insert sounds', 'The drive noises: floppy seeks, CD spin-up, the USB chime.')}
      ${row('askBeforeLaunch', 'Ask before launching', 'A label with a launch command asks before it runs. A label can\'t turn this off.')}
      ${row('usbDevices', 'Show other USB devices', 'Keyboards, mice, receivers and anything Slotload doesn\'t recognise plug into the hub too. Phones, webcams, mics, stream decks and sim gear always show.')}
      ${row('paused', 'Pause animations', 'Drives are still watched and listed in the menu; nothing plays.')}
    </div>`,

  animations: () => `
    <h1>Try an animation</h1>
    <p class="lede">Each of these plays exactly as a real one would, with your sound setting. They're samples: nothing runs and nothing is written.</p>
    <div class="gallery" id="gallery"></div>`,

  quiet: () => {
    const m = S.settings.quietMode;
    return `
    <h1>Focus and presenting</h1>
    <p class="lede">While Focus or Do Not Disturb is on, you're on a call, or something is presenting full screen, Slotload can stay out of the way.</p>
    <div class="panel">
      <div class="row"><div class="lbl"><b>When you're focused or presenting</b><span>Right now: ${esc(S.status)}</span></div>
        <div class="seg" role="group" aria-label="When focused">
          <button data-quiet="hold" aria-pressed="${m === 'hold'}">Skip animations</button>
          <button data-quiet="mute" aria-pressed="${m === 'mute'}">Play silently</button>
          <button data-quiet="ignore" aria-pressed="${m === 'ignore'}">Play as usual</button>
        </div></div>
      ${row('callsCount', 'Calls and slideshows count', 'A call (microphone or camera in use) or a slideshow counts as being focused.')}
    </div>`;
  },

  openwith: () => {
    const ow = S.openWith;
    const rules = S.settings.openWith || {};
    const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
    return `
    <h1>Open with</h1>
    <p class="lede">When a disc or card holds music, a film or photos, its card offers to open it in the app you pick here. Turn on "Open automatically" to skip the card.</p>
    <div class="panel">${ow.kinds.map((k) => {
      const r = rules[k.id] || { app: '', auto: false };
      const known = r.app === '' || ow.installed.some((a) => a.path === r.app);
      return `<div class="row"><div class="lbl"><b>${esc(k.name)}</b><span>${r.auto ? 'Opens automatically' : 'Shown on the card'}</span></div>
        <div style="display:flex;align-items:center;gap:12px">
          <select class="field" data-ow-app="${k.id}" style="width:220px">
            ${opt('', `System default (${k.system})`, r.app)}
            ${ow.installed.map((a) => opt(a.path, a.name, r.app)).join('')}
            ${known ? '' : opt(r.app, r.app.split(/[\\/]/).pop().replace(/\.app$/, ''), r.app)}
            <option value="__choose">Choose an app…</option>
          </select>
          <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#c9cdd4;white-space:nowrap">Open automatically<button class="sw" role="switch" aria-checked="${!!r.auto}" data-ow-auto="${k.id}"></button></label>
        </div></div>`;
    }).join('')}</div>
    <p class="muted" style="font-size:12.5px;margin-top:12px">PSP UMDs open in PPSSPP from their own card when it's installed.</p>`;
  },

  media: () => `
    <h1>Media and packs</h1>
    <p class="lede">Built-in drives cover the common media. Device packs add more: they recognise what's on a drive and give it its own name, label and look.</p>
    <p class="eyebrow">Built in</p><div style="height:10px"></div>
    <div class="kinds" id="kinds"></div>
    <h2 class="eyebrow">Device packs (${S.packs.length})</h2>
    <div class="panel packs" id="packlist">${S.packs.map((p) => `
      <div class="pack"><div class="pack-art" data-pack-art="${esc(p.id)}"></div>
        <div class="txt"><b>${esc(p.name)}</b><span>${esc(p.caption || (p.base ? `Plays in the ${p.base} drive` : 'Its own drive and animation'))}</span></div>
        <span class="chip">${esc(p.base || 'custom')}</span><span class="chip">${esc(p.source)}</span>
        <button class="btn small" data-try-pack="${esc(p.id)}">▶ Play</button></div>`).join('') || '<p class="muted">No packs loaded.</p>'}</div>
    <h2 class="eyebrow">Drives you've hidden</h2>
    <div class="panel packs">${(S.settings.hiddenDevices || []).map((d, i) => `
      <div class="pack"><div class="txt"><b>${esc(d.name)}</b><span>${esc(d.kindLabel)} · no animations, still in the menu</span></div><button class="btn small" data-unhide="${i}">Show again</button></div>`).join('') || '<p class="muted" style="margin:12px 0">None. "Don\'t show for this drive" on a drive\'s card hides its animations.</p>'}</div>
    <div class="actions">
      <button class="btn" data-do="packs-folder">Open my packs folder</button>
      <button class="btn" data-do="packs-reload">Reload packs</button>
      <button class="btn" data-do="packs-guide">How to make a pack</button>
    </div>
    <p class="muted" id="packs-msg" style="font-size:12.5px"></p>`,

  labels: () => `
    <h1>Labels and signing</h1>
    <p class="lede">Label Studio writes a label (SLOTLOAD.JSON) to a drive, and can sign it with your key. A signed label tells you its launch command is one you wrote.</p>
    <div class="panel">
      <div class="row"><div class="lbl"><b>Your signing key</b><span>Kept in Slotload's settings folder, never written to media.</span></div><span class="chip">${esc(S.key.fingerprint)}</span></div>
      <div class="row"><div class="lbl"><b>Your public key</b><span>Give this to friends so they can trust labels you sign.</span></div><button class="btn small" data-do="copy-key">Copy</button></div>
    </div>
    <h2 class="eyebrow">Keys you trust</h2>
    <div class="panel packs">${(S.settings.trustedKeys || []).map((k, i) => `
      <div class="pack"><div class="txt"><b>${esc(k.name)}</b><span class="mono">${esc(k.key.slice(0, 16))}…</span></div><button class="btn small danger" data-untrust="${i}">Remove</button></div>`).join('') || '<p class="muted" style="margin:12px 0">None yet. Labels signed by anyone else show as "signed by a key you don\'t trust".</p>'}</div>
    <div class="actions" style="align-items:center">
      <input class="field" id="tk-name" placeholder="Name (who it belongs to)" style="width:200px">
      <input class="field mono" id="tk-key" placeholder="Their public key" style="flex:1;min-width:220px">
      <button class="btn" data-do="trust">Trust key</button>
    </div>
    <p class="muted" id="tk-msg" style="font-size:12.5px;color:#ffb547"></p>
    <div class="actions"><button class="btn primary" data-do="studio">Open Label Studio</button></div>`,

  updates: () => {
    const u = updateState;
    const how = S.update.how;
    const avail = S.update.available;
    let action = '';
    if (avail || (u.result && u.result.newer)) {
      const v = avail || u.result.latest;
      if (how === 'install') action = u.installing
        ? `<p>Installing v${esc(v)}…</p><div class="progress"><i style="width:${u.progress ? Math.round(100 * u.progress) : 5}%"></i></div>`
        : `<button class="btn primary" data-do="install">Update to v${esc(v)} and restart</button>`;
      else if (how === 'homebrew') action = `<p>Installed with Homebrew. Update with:</p><code class="cmd">brew upgrade --cask slotload</code> <button class="btn small" data-do="copy-brew">Copy</button>`;
      else action = `<button class="btn primary" data-do="release">Download v${esc(v)}</button>`;
    }
    return `
    <h1>Updates</h1>
    <p class="lede">Slotload asks GitHub for new releases about a minute after it starts and then once a day. Nothing downloads or installs until you say so.</p>
    <div class="panel">
      <div class="row"><div class="lbl"><b>This version</b><span>${S.update.homebrew ? 'Installed with Homebrew' : how === 'download' ? 'A development build or a .deb (updates from the release page)' : 'Updates in place'}</span></div><span class="chip">v${esc(S.version)}</span></div>
      ${row('updateCheck', 'Check for updates automatically', 'Once a day. Only GitHub is asked; nothing about you is sent.')}
    </div>
    <div class="actions" style="align-items:center">
      <button class="btn" data-do="check" ${u.checking ? 'disabled' : ''}>${u.checking ? 'Checking…' : 'Check now'}</button>
      <span class="muted">${u.error ? esc(u.error) : u.result ? (u.result.newer ? `v${esc(u.result.latest)} is out.` : `You're up to date (v${esc(u.result.current)}).`) : avail ? `v${esc(avail)} is out.` : ''}</span>
    </div>
    <div style="margin-top:14px">${action}</div>
    ${u.notes && u.notes.length ? `<div class="notes">${u.notes.map((n) => `<article><h3>v${esc(n.version)} <span class="muted" style="font-weight:400">${esc(n.date)}</span></h3><pre>${esc(n.notes || 'No notes.')}</pre></article>`).join('')}</div>` : ''}`;
  },

  about: () => `
    <h1>About</h1>
    <p class="lede">Slotload v${esc(S.version)}. Plug something in and watch it go into a drive on screen: floppies, CDs, DVDs, Blu-rays, Zip disks, SD cards, USB drives and PSP UMDs.</p>
    <div class="links">
      <button class="btn" data-link="site" style="align-self:flex-start">Slotload on iokig.com</button>
      <button class="btn" data-link="kofi" style="align-self:flex-start;color:#ffb4c8">Support Slotload on Ko-fi</button>
      <button class="btn" data-link="repo" style="align-self:flex-start">Source on GitHub</button>
    </div>
    <p class="muted" style="margin-top:20px;font-size:12.5px">MIT licence. Fonts: Inter, JetBrains Mono, Space Grotesk and Permanent Marker (SIL Open Font Licence).</p>`,
};

function renderNav() {
  nav.innerHTML = SECTIONS.map(([id, name]) => `<button data-section="${id}" aria-current="${section === id ? 'page' : 'false'}">${name}${id === 'updates' && S?.update.available ? '<span class="badge" aria-label="update available"></span>' : ''}</button>`).join('');
  document.getElementById('version').textContent = S ? `v${S.version}` : '';
}

function render() {
  if (!S) return;
  renderNav();
  main.innerHTML = (VIEWS[section] || VIEWS.general)();
  if (section === 'animations') {
    const g = document.getElementById('gallery');
    for (const [id, m] of Object.entries(SAMPLES)) {
      const [title, sub] = DEMO_INFO[id] || [m.app || m.vol, m.kindLabel];
      const b = document.createElement('button');
      b.className = 'demo';
      b.innerHTML = `<div class="art"></div><div style="display:flex;flex-direction:column;gap:2px"><b>${esc(title)}</b><span>${esc(sub)}</span></div><span class="play">▶ Play</span>`;
      b.querySelector('.art').appendChild(art(m.kind, m.label, 96));
      b.addEventListener('click', () => invoke('try_demo', { id }));
      g.appendChild(b);
    }
    const hub = document.createElement('button');
    hub.className = 'demo';
    hub.innerHTML = '<div class="art" style="gap:6px"></div><div style="display:flex;flex-direction:column;gap:2px"><b>USB hub</b><span>Four sticks in, then out one by one</span></div><span class="play">▶ Play</span>';
    ['#3a6df0', '#f06a2a', '#2fbf71', '#7c4dff'].forEach((c) => hub.querySelector('.art').appendChild(art('usb', { body: c, labelBg: '#fff', items: [] }, 80)));
    hub.addEventListener('click', () => invoke('try_demo', { id: 'hub' }));
    g.appendChild(hub);
    const devs = document.createElement('button');
    devs.className = 'demo';
    devs.innerHTML = '<div class="art" style="gap:6px"></div><div style="display:flex;flex-direction:column;gap:2px"><b>USB devices</b><span>Six devices in: the hub grows past four ports</span></div><span class="play">▶ Play</span>';
    ['dev_keyboard', 'dev_mic', 'dev_wheel'].forEach((id) => devs.querySelector('.art').appendChild(art(SAMPLES[id].kind, SAMPLES[id].label, 64)));
    devs.addEventListener('click', () => invoke('try_demo', { id: 'devices' }));
    g.appendChild(devs);
    const burst = document.createElement('button');
    burst.className = 'demo';
    burst.innerHTML = '<div class="art" style="gap:6px"></div><div style="display:flex;flex-direction:column;gap:2px"><b>Hub plugged in</b><span>Four things at once: one list, not four animations</span></div><span class="play">▶ Play</span>';
    ['dev_keyboard', 'dev_mic', 'dev_cam'].forEach((id) => burst.querySelector('.art').appendChild(art(SAMPLES[id].kind, SAMPLES[id].label, 64)));
    burst.addEventListener('click', () => invoke('try_demo', { id: 'burst' }));
    g.appendChild(burst);
  }
  if (section === 'media') {
    // Each pack's media as it will look: its label template on its base media, or its own image
    for (const p of S.packs) {
      const box = main.querySelector(`[data-pack-art="${CSS.escape(p.id)}"]`);
      if (!box) continue;
      const pv = p.preview || {};
      if (pv.kind && DIMS[pv.kind]) box.appendChild(art(pv.kind, pv.label, 52));
      else if (pv.image) { const img = document.createElement('img'); img.src = pv.image; img.alt = ''; img.style.cssText = 'max-width:52px;max-height:52px'; box.appendChild(img); }
      else box.innerHTML = `<span class="dot" style="background:${esc(p.accent)}"></span>`;
    }
    const k = document.getElementById('kinds');
    const KINDS = [['floppy', '3.5" floppy', '1.44 MB disks'], ['zip', 'Zip disk', 'Iomega 100 / 250'], ['cd', 'CD-ROM', 'Optical, up to 900 MB'], ['dvd', 'DVD', 'Optical, up to 8.5 GB'], ['bd', 'Blu-ray', 'Optical, bigger'], ['sd', 'SD card', 'Card readers'], ['usb', 'USB drive', 'Into the hub'], ['umd', 'PSP UMD', 'PSP UMD streamer'], ['player', 'Music player', 'Cable into the hub'], ['reader', 'E-reader', 'Cable into the hub'], ['phone', 'Phone or tablet', 'iPhone, iPad, Android'], ['hdd', 'Portable drive', 'Hard drives and SSDs'], ['mic', 'Microphone', 'USB mics'], ['cam', 'Webcam', 'USB cameras'], ['deck', 'Stream controller', 'Button decks'], ['wheel', 'Racing wheel', 'Wheels, shifters, handbrakes'], ['pedals', 'Pedals', 'Racing and rudder pedals'], ['stick', 'Flight stick', 'Joysticks, throttles, yokes'], ['pad', 'Controller', 'Gamepads'], ['audio', 'Audio device', 'Interfaces, headsets, DACs'], ['keyboard', 'Keyboard', 'Any USB keyboard'], ['mouse', 'Mouse', 'Mice and trackballs'], ['gadget', 'USB device', 'Anything else']];
    for (const [kind, name, sub] of KINDS) {
      const d = document.createElement('div');
      d.className = 'kind';
      d.innerHTML = `<div class="art"></div><div><b>${name}</b><span>${sub}</span></div>`;
      d.querySelector('.art').appendChild(art(kind, {}, 38));
      k.appendChild(d);
    }
  }
}

async function checkNow() {
  Object.assign(updateState, { checking: true, error: null });
  render();
  try {
    updateState.result = await invoke('check_for_updates');
    if (updateState.result.newer) updateState.notes = await invoke('update_notes').catch(() => null);
  } catch (e) {
    updateState.error = String(e);
  }
  updateState.checking = false;
  render();
}

const DO = {
  'packs-folder': () => invoke('open_packs_folder'),
  'packs-reload': async () => {
    const errors = await invoke('reload_packs_cmd');
    const msg = document.getElementById('packs-msg');
    if (msg) msg.textContent = errors.length ? `Skipped: ${errors.join('; ')}` : 'Packs reloaded.';
  },
  'packs-guide': () => invoke('open_link', { which: 'packs-guide' }),
  'copy-key': () => navigator.clipboard.writeText(S.key.public),
  'copy-brew': () => navigator.clipboard.writeText('brew upgrade --cask slotload'),
  trust: () => {
    const name = document.getElementById('tk-name').value.trim();
    const key = document.getElementById('tk-key').value.trim();
    if (!name || !/^[A-Za-z0-9+/]{43}=$/.test(key)) {
      document.getElementById('tk-msg').textContent = 'Give it a name and paste their whole public key (44 characters, ending in =).';
      return;
    }
    set({ trustedKeys: [...(S.settings.trustedKeys || []).filter((k) => k.key !== key), { name, key }] });
  },
  studio: () => invoke('open_window', { view: 'studio' }),
  check: checkNow,
  install: async () => {
    Object.assign(updateState, { installing: true, error: null, progress: null });
    render();
    try { await invoke('install_update'); } catch (e) { Object.assign(updateState, { installing: false, error: String(e) }); render(); }
  },
  release: () => invoke('open_update', { url: null }),
};

function setRule(id, patch) {
  const all = { ...(S.settings.openWith || {}) };
  all[id] = { app: '', auto: false, ...(all[id] || {}), ...patch };
  set({ openWith: all });
}

main.addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-ow-app]');
  if (!sel) return;
  const id = sel.dataset.owApp;
  if (sel.value === '__choose') {
    const path = await invoke('choose_app');
    if (path) setRule(id, { app: path });
    else render();
    return;
  }
  setRule(id, { app: sel.value });
});

main.addEventListener('click', (e) => {
  const t = e.target;
  const owa = t.closest('[data-ow-auto]');
  if (owa) { const id = owa.dataset.owAuto; return setRule(id, { auto: !((S.settings.openWith || {})[id]?.auto) }); }
  const swb = t.closest('.sw[data-key]');
  if (swb) return set({ [swb.dataset.key]: !S.settings[swb.dataset.key] });
  const q = t.closest('[data-quiet]');
  if (q) return set({ quietMode: q.dataset.quiet });
  const d = t.closest('[data-do]');
  if (d && DO[d.dataset.do]) return DO[d.dataset.do]();
  const l = t.closest('[data-link]');
  if (l) return invoke('open_link', { which: l.dataset.link });
  const tp = t.closest('[data-try-pack]');
  if (tp) return invoke('try_pack', { id: tp.dataset.tryPack });
  const h = t.closest('[data-unhide]');
  if (h) return set({ hiddenDevices: S.settings.hiddenDevices.filter((_, i) => i !== Number(h.dataset.unhide)) });
  const u = t.closest('[data-untrust]');
  if (u) return set({ trustedKeys: S.settings.trustedKeys.filter((_, i) => i !== Number(u.dataset.untrust)) });
});

nav.addEventListener('click', (e) => {
  const b = e.target.closest('[data-section]');
  if (!b) return;
  section = b.dataset.section;
  render();
  main.focus();
  if (section === 'updates' && !updateState.result && !updateState.checking) checkNow();
});

listen('slot://state', (e) => { S = e.payload; render(); });
listen('slot://navigate', (e) => {
  const s = new URL(e.payload.url, location.href).searchParams.get('section');
  if (s) { section = s; render(); if (s === 'updates' && !updateState.checking) checkNow(); }
});
listen('slot://update-progress', (e) => {
  const p = e.payload;
  if (p.installed) updateState.progress = 1;
  else if (p.total) updateState.progress = p.got / p.total;
  render();
});
invoke('app_state').then((s) => {
  S = s;
  render();
  if (section === 'updates') checkNow();
});
