// The tray popover (the design's tray menu): what's in the drives, recent media, Label Studio,
// the everyday toggles, Settings, updates and the links. Every action goes to the app as a
// command; the app answers with a fresh slot://state and the menu redraws.

import { renderMedia, DIMS } from './shared/media.js';

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const menu = document.getElementById('menu');
let S = null;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mod = () => (S?.platform === 'mac' ? '⌘' : 'Ctrl+');

function ago(secs) {
  const d = Date.now() / 1000 - secs;
  if (d < 90) return 'just now';
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  const days = Math.round(d / 86400);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 14) return 'last week';
  return `${Math.round(days / 7)} weeks ago`;
}

/** The media itself, drawn small: the real label on the real shape. */
function thumb(m, size = 28) {
  const box = document.createElement('div');
  box.className = 'thumb';
  box.style.width = box.style.height = `${size}px`;
  const kind = m.look || m.kind;
  const d = DIMS[kind] || DIMS[m.kind] || DIMS.usb;
  const k = DIMS[kind] ? kind : (DIMS[m.kind] ? m.kind : 'usb');
  const drawn = renderMedia(k, m.label || {}).el;
  const scale = size / Math.max(d.w, d.h);
  drawn.style.transform = `scale(${scale})`;
  drawn.style.transformOrigin = 'center';
  drawn.style.margin = `${-(d.h - d.h * scale) / 2}px ${-(d.w - d.w * scale) / 2}px`;
  box.appendChild(drawn);
  return box;
}

function kindLine(m) {
  if ((S.settings.hiddenDevices || []).some((d) => d.id === m.deviceId)) return `${m.kindLabel} · animations hidden`;
  const what = m.app || m.caption;
  return `${m.kindLabel}${what ? ` · ${what}` : ''}`;
}

const act = (id) => invoke('tray_action', { id });
const hide = () => window.__TAURI__.window.getCurrentWindow().hide();

function render() {
  if (!S) return;
  document.documentElement.className = S.platform;
  const s = S.settings;
  const statusClass = s.paused ? 'paused' : S.status.startsWith('Quiet') ? 'quiet' : '';
  const statusText = s.paused ? 'Paused' : S.status;
  const recent = (s.recent || []).filter((r) => !S.current.some((c) => c.vol === r.vol)).slice(0, 3);
  menu.innerHTML = `
    ${S.update.available ? `<button class="item update" data-act="update"><span class="grow">Update available: v${esc(S.update.available)}…</span></button><div class="sep"></div>` : ''}
    <div class="head">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7b93ff" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M4 3h13l3 3v15H4z"/><path d="M8 3v5h7V3"/><rect x="7" y="13" width="10" height="8" rx="1"/></svg>
      <b>Slotload</b>
      <span class="status ${statusClass}"><i></i>${esc(statusText)}</span>
    </div>
    <div class="sec first">IN DRIVE</div>
    <div id="drives">${S.current.length ? '' : '<div class="empty">Nothing inserted. Plug in a drive, card or disc.</div>'}</div>
    ${recent.length ? `<div class="sec">RECENT</div>${recent.map((r) => `<div class="item recent"><span class="grow">${esc(r.vol)}</span><span class="meta">${esc(r.kindLabel)} · ${ago(r.at)}</span></div>`).join('')}` : ''}
    <div class="sep"></div>
    <button class="item" data-act="new-label"><span class="grow">New label…</span><span class="key">${mod()}N</span></button>
    <button class="item" data-act="studio"><span class="grow">Open Label Studio</span></button>
    <div class="sep"></div>
    <div class="toggle" data-toggle="sound">Insert sounds<span class="sw ${s.sound ? 'on' : ''}"></span></div>
    <div class="toggle" data-toggle="askBeforeLaunch">Ask before launching<span class="sw ${s.askBeforeLaunch ? 'on' : ''}"></span></div>
    <div class="toggle" data-toggle="paused">Pause animations<span class="sw ${s.paused ? 'on' : ''}"></span></div>
    <div class="sep"></div>
    <button class="item" data-act="settings"><span class="grow">Settings…</span><span class="key">${mod()},</span></button>
    <button class="item" data-act="check_updates"><span class="grow">Check for updates…</span></button>
    <button class="item" data-act="site"><span class="grow">Slotload v${esc(S.version)} on iokig.com</span></button>
    <button class="item kofi" data-act="kofi"><span class="grow">Support Slotload on Ko-fi</span></button>
    <div class="sep"></div>
    <button class="item" data-act="quit"><span class="grow">Quit Slotload</span><span class="key">${mod()}Q</span></button>`;
  const drives = menu.querySelector('#drives');
  for (const m of S.current) {
    const row = document.createElement('div');
    row.className = 'drive';
    const t = thumb(m);
    t.title = 'Play its animation again';
    t.addEventListener('click', () => { invoke('replay', { mount: m.mount }); hide(); });
    row.appendChild(t);
    const txt = document.createElement('div');
    txt.className = 'txt';
    txt.innerHTML = `<b>${esc(m.vol)}</b><span>${esc(kindLine(m))}</span>`;
    row.appendChild(txt);
    // A phone isn't a drive: there's nothing to eject, you just unplug it
    if (!m.mount.startsWith('usb:')) {
      const b = document.createElement('button');
      b.className = 'eject';
      b.textContent = 'Eject';
      b.addEventListener('click', () => { b.disabled = true; b.textContent = 'Ejecting…'; act(`eject:${m.mount}`); });
      row.appendChild(b);
    }
    drives.appendChild(row);
  }
  // fade whichever edge has more devices beyond it
  const edges = () => {
    drives.classList.toggle('more-above', drives.scrollTop > 2);
    drives.classList.toggle('more-below', drives.scrollTop + drives.clientHeight < drives.scrollHeight - 2);
  };
  drives.addEventListener('scroll', edges, { passive: true });
  edges();
  fit();
}

let lastH = 0;
function fit() {
  const h = Math.ceil(menu.getBoundingClientRect().height);
  if (h && h !== lastH) { lastH = h; invoke('tray_resize', { height: h }); }
}

const ACTIONS = {
  'new-label': () => invoke('open_window', { view: 'studio', query: 'new=1' }),
  studio: () => invoke('open_window', { view: 'studio' }),
  settings: () => invoke('open_window', { view: 'settings' }),
  update: () => invoke('open_window', { view: 'settings/updates' }),
  check_updates: () => invoke('open_window', { view: 'settings/updates' }),
  site: () => { invoke('open_link', { which: 'site' }); hide(); },
  kofi: () => { invoke('open_link', { which: 'kofi' }); hide(); },
  quit: () => invoke('quit'),
};

menu.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]');
  if (a && ACTIONS[a.dataset.act]) return ACTIONS[a.dataset.act]();
  const t = e.target.closest('[data-toggle]');
  if (t) {
    const k = t.dataset.toggle;
    invoke('set_settings', { patch: { [k]: !S.settings[k] } });
  }
});

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return hide();
  if (!(e.metaKey || e.ctrlKey)) return;
  const k = e.key.toLowerCase();
  if (k === 'n') { e.preventDefault(); ACTIONS['new-label'](); }
  if (k === ',') { e.preventDefault(); ACTIONS.settings(); }
  if (k === 'q') { e.preventDefault(); ACTIONS.quit(); }
});

listen('slot://state', (e) => { S = e.payload; render(); });
invoke('app_state').then((s) => { S = s; render(); });
