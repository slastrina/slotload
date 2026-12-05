// Device pack runner. A pack (pack.json, see docs/PACKS.md) either:
// - "base": reuses a built-in drive and its choreography with its own media art (handled in
//   overlay.js), or
// - declares its own drive and media images and per-state keyframes (runDeclarative), or
// - ships a script that draws everything itself, run in a sandboxed frame with no access to
//   the app (runScript).
//
// States, in order: present, insert, read, ready (the card), eject. Every state is optional;
// sensible defaults fill the gaps.

import { play, sleep, springFrames, lerp, Led } from './shared/motion.js';

const el = (tag, style, html) => {
  const e = document.createElement(tag);
  if (style) e.style.cssText = style;
  if (html != null) e.innerHTML = html;
  return e;
};

export async function runPack(ctx) {
  if (ctx.pack.scriptSource) return runScript(ctx);
  return runDeclarative(ctx);
}

function sound(ctx, state) {
  const url = ctx.pack.sounds?.[state];
  if (url) ctx.synth.file(url);
  else if (state === 'present') ctx.synth.pop();
  else if (state === 'insert') ctx.synth.usbIn();
  else if (state === 'eject') ctx.synth.eject('usb');
}

async function runDeclarative(ctx) {
  const { stage, media, pack, opts } = ctx;
  const dev = pack.device || {};
  const med = pack.media || {};
  const dw = dev.width || 460, dh = dev.height || 140;
  const dx = dev.x ?? (640 - dw / 2), dy = dev.y ?? (800 - dh - 10);
  const slotY = dev.slotY ?? dy + 12;
  const mw = med.width || 200, mh = med.height || 200;
  const st = pack.states || {};

  const back = el('div', 'position:absolute;inset:0;z-index:12;pointer-events:none');
  const drive = el('div', `position:absolute;left:${dx}px;top:${dy}px;width:${dw}px;height:${dh}px`);
  if (dev.image) drive.appendChild(el('img', 'width:100%;height:100%;display:block'));
  if (dev.image) drive.firstChild.src = dev.image;
  else drive.style.cssText += ';border-radius:12px;background:#25272c;box-shadow:0 24px 50px rgba(0,0,0,0.5)';
  let led = null;
  if (dev.led) {
    const l = el('div', `position:absolute;left:${dev.led.x}px;top:${dev.led.y}px;width:${dev.led.w || 16}px;height:${dev.led.h || 6}px;border-radius:2px`);
    drive.appendChild(l);
    led = new Led(l, { on: dev.led.color || '#7dffb0', glow: dev.led.glow || 'rgba(125,255,176,0.9)' });
  }
  back.appendChild(drive);
  const clip = el('div', `position:absolute;left:0;top:0;width:1280px;height:${slotY}px;overflow:hidden;z-index:14;pointer-events:none`);
  const box = el('div', `position:absolute;left:640px;top:330px;width:${mw}px;height:${mh}px;filter:drop-shadow(0 26px 32px rgba(0,0,0,0.55))`);
  if (med.image) { const img = el('img', 'width:100%;height:100%;display:block'); img.src = med.image; box.appendChild(img); }
  else box.appendChild(el('div', `width:100%;height:100%;border-radius:12px;background:${media.accent || '#7b93ff'}`));
  clip.appendChild(box);
  stage.append(back, clip);

  const slotX = dev.slotX ?? dx + dw / 2;
  const seatedY = slotY + mh * 0.6 - 330;
  const seated = `translate(-50%,-50%) translate(${slotX - 640}px, ${seatedY}px) scale(${med.seatedScale ?? 0.6})`;
  const frames = (s, dflt) => (s?.keyframes?.length ? s.keyframes : dflt);
  const opt = (s, d, e) => ({ duration: s?.duration || d, easing: s?.easing || e });

  const rise = springFrames((p) => ({ transform: `translateY(${lerp(240, 0, p)}px)`, opacity: Math.min(1, p * 2.2) }), { stiffness: 210, damping: 19 });

  if (opts.eject) {
    box.animate([{ transform: seated }], { duration: 0, fill: 'forwards' });
    ctx.dimTo(0.62);
    await play(back, rise[0], { duration: rise[1] });
    await sleep(250);
    sound(ctx, 'eject');
    led?.activity(0.7);
    await play(box, frames(st.eject, [{ transform: seated, opacity: 1 }, { transform: 'translate(-50%,-50%) translateY(-200px) scale(.8)', opacity: 0 }]), opt(st.eject, 1000, 'cubic-bezier(.3,.6,.3,1)'));
    led?.steady(false);
  } else {
    ctx.dimTo(0.62);
    play(back, rise[0], { duration: rise[1] });
    sound(ctx, 'present');
    const pop = springFrames((p) => ({ transform: `translate(-50%,-50%) scale(${lerp(0.2, 1, p)}) rotate(${lerp(-10, 0, p)}deg)`, opacity: Math.min(1, p * 1.8) }), { stiffness: 170, damping: 13 });
    await play(box, frames(st.present, pop[0]), { duration: st.present?.duration || pop[1] });
    await sleep(500);
    setTimeout(() => sound(ctx, 'insert'), (st.insert?.soundAt ?? 700));
    await play(box, frames(st.insert, [{ transform: 'translate(-50%,-50%) scale(1)' }, { transform: seated }]), opt(st.insert, 1000, 'cubic-bezier(.45,0,.35,1)'));
    const readMs = st.read?.duration ?? 2000;
    led?.activity(0.85);
    const lines = st.read?.readout || [`Reading ${media.vol}`];
    const status = el('div', 'position:absolute;left:640px;top:526px;transform:translateX(-50%);z-index:18;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:rgba(14,15,19,0.92);border:1px solid rgba(255,255,255,0.1);font:500 12px/1 "JetBrains Mono",monospace;white-space:nowrap');
    stage.appendChild(status);
    for (let i = 0; i < lines.length; i++) {
      status.textContent = lines[i];
      await sleep(readMs / lines.length);
    }
    status.remove();
    led?.steady(false);
    ctx.dimTo(0.4);
    const ctl = ctx.showCard(ctx.filesCard(media), { timeout: 10000 });
    const act = await ctl.done;
    await ctl.close();
    if (act === 'open' && media.mount) ctx.invoke('open_volume', { mount: media.mount });
    if (act === 'eject' && media.mount) ctx.invoke('eject_volume', { mount: media.mount });
  }
  await play(back, [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(260px)', opacity: 0 }], { duration: 600, easing: 'cubic-bezier(.55,0,.75,.4)' });
  await ctx.dimTo(0, 420);
  back.remove();
  clip.remove();
}

/**
 * Script packs draw into their own sandboxed frame (no same-origin, so no access to the app,
 * its IPC or the user's files). The frame gets { type: 'state', state, media } messages and
 * answers { type: 'done', state } when each state's animation is over.
 */
async function runScript(ctx) {
  const { stage, media, pack, opts } = ctx;
  const frame = el('iframe', 'position:absolute;inset:0;width:1280px;height:800px;border:0;background:transparent;z-index:15;pointer-events:none');
  frame.setAttribute('sandbox', 'allow-scripts');
  const host = `
    window.slotload = { handlers: {}, on(state, fn) { this.handlers[state] = fn; } };
    addEventListener('message', async (e) => {
      const m = e.data || {};
      if (m.type !== 'state') return;
      const fn = window.slotload.handlers[m.state];
      try { if (fn) await fn({ media: m.media, stage: document.getElementById('stage') }); } catch (err) { console.error(err); }
      parent.postMessage({ type: 'done', state: m.state }, '*');
    });`;
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}#stage{position:absolute;inset:0}</style></head><body><div id="stage"></div><script>${host}<\/script><script>${pack.scriptSource.replace(/<\/script>/gi, '<\\/script>')}<\/script></body></html>`;
  stage.appendChild(frame);
  await new Promise((r) => frame.addEventListener('load', r, { once: true }));

  const run = (state, timeout = 10000) => new Promise((resolve) => {
    const t = setTimeout(resolve, timeout);
    const on = (e) => { if (e.source === frame.contentWindow && e.data?.type === 'done' && e.data.state === state) { clearTimeout(t); removeEventListener('message', on); resolve(); } };
    addEventListener('message', on);
    const safe = { kind: media.kind, vol: media.vol, kindLabel: media.kindLabel, app: media.app, accent: media.accent, label: media.label, umd: media.umd };
    frame.contentWindow.postMessage({ type: 'state', state, media: safe }, '*');
  });

  ctx.dimTo(0.62);
  const states = opts.eject ? ['eject'] : ['present', 'insert', 'read'];
  for (const s of states) {
    if (s === 'insert') sound(ctx, 'insert');
    if (s === 'eject') sound(ctx, 'eject');
    await run(s);
  }
  if (!opts.eject) {
    ctx.dimTo(0.4);
    const ctl = ctx.showCard(ctx.filesCard(media), { timeout: 10000 });
    await run('ready', 200);
    const act = await ctl.done;
    await ctl.close();
    if (act === 'open' && media.mount) ctx.invoke('open_volume', { mount: media.mount });
  }
  await ctx.dimTo(0, 420);
  frame.remove();
}
