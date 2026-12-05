// The design's sample media, in the same shape the Rust side sends for real volumes. Used by
// the tray's "Try an animation" menu, and handy when designing a pack.

export const SAMPLES = {
  starfall: {
    kind: 'floppy', vol: 'STARFALL', kindLabel: '3.5" floppy', app: 'Starfall', run: 'starfall --fullscreen', accent: '#7b93ff',
    caption: 'Label and launch manifest found', signed: true,
    label: { body: '#2d4fb3', labelBg: '#fbf8ef', lined: true, items: [
      { id: 't1', type: 'text', text: 'STARFALL', font: 'marker', size: 26, color: '#1f2a44', x: 7, y: 12, rot: -3 },
      { id: 't2', type: 'text', text: 'Disk 1 of 1 · v2.3', font: 'marker', size: 13, color: '#b3261e', x: 9, y: 54, rot: -2 },
      { id: 'a1', type: 'art', art: 'rocket', x: 76, y: 8, w: 18, color: '#1f2a44', rot: 12 },
    ] },
  },
  neon: {
    kind: 'cd', vol: 'NEON_DRIVE', kindLabel: 'CD-ROM', app: 'Neon Drive', run: 'neondrive --with-soundtrack', accent: '#ff5fa2',
    caption: 'Label and launch manifest found', signed: true,
    label: { body: '#c9ced4', labelBg: '#1a0d33', lined: false, items: [
      { id: 'a1', type: 'art', art: 'sun', x: 35, y: 5, w: 30, color: '#ff5fa2' },
      { id: 't1', type: 'text', text: 'NEON DRIVE', font: 'grotesk', weight: 700, size: 24, color: '#f4f1ff', x: 10, y: 70, w: 80, align: 'center', ls: '0.08em' },
      { id: 't2', type: 'text', text: 'GAME + SOUNDTRACK', font: 'mono', size: 10, color: '#7fe3ff', x: 10, y: 81, w: 80, align: 'center', ls: '0.14em' },
    ] },
  },
  workbench: {
    kind: 'usb', vol: 'WORKBENCH', kindLabel: 'USB drive', app: 'Workbench', run: 'workbench/start.sh', accent: '#ffb547',
    caption: 'Label and launch manifest found', signed: false,
    label: { body: '#f06a2a', labelBg: '#ffffff', lined: false, items: [
      { id: 'a1', type: 'art', art: 'terminal', x: 22, y: 6, w: 56, color: '#16181c' },
      { id: 't1', type: 'text', text: 'WORK\nBENCH', font: 'grotesk', weight: 700, size: 18, color: '#16181c', x: 4, y: 46, w: 92, align: 'center' },
      { id: 't2', type: 'text', text: 'dev tools', font: 'mono', size: 10, color: '#4d525b', x: 4, y: 83, w: 92, align: 'center' },
    ] },
  },
  lumen: {
    kind: 'umd', vol: 'LUMEN_RACER', kindLabel: 'UMD', app: 'Lumen Racer', run: '', accent: '#ffd166',
    caption: 'Disc metadata found, mounts as USB storage', mount: '/Volumes/LUMEN_RACER', emulator: 'PPSSPP',
    umd: { title: 'Lumen Racer', discId: 'UMDX-00417', region: 'Europe', size: '1.42 GB', discVersion: '1.02', firmware: '6.20 or later', parental: 'Level 3', category: 'UMD GAME',
      files: ['UMD9660.ISO', 'metadata.json', 'PARAM.SFO', 'ICON0.PNG', 'PIC1.PNG', 'SND0.AT3'] },
    label: { body: '#e6e7ea', labelBg: '#0d1b2a', lined: false, items: [
      { id: 'a1', type: 'art', art: 'joystick', x: 40, y: 8, w: 20, color: '#ffd166' },
      { id: 't1', type: 'text', text: 'LUMEN RACER', font: 'grotesk', weight: 700, size: 17, color: '#e8f4ff', x: 8, y: 70, w: 84, align: 'center', ls: '0.04em' },
      { id: 't2', type: 'text', text: 'UMD · GAME', font: 'mono', size: 8, color: '#9fd0ff', x: 8, y: 82, w: 84, align: 'center', ls: '0.14em' },
    ] },
  },
  blank: {
    kind: 'floppy', vol: 'UNTITLED', kindLabel: '3.5" floppy', app: '', run: '', accent: '#9aa0aa',
    caption: 'Label found, no launch manifest',
    files: [['scan_0412.png', 1100000], ['scan_0413.png', 1000000], ['notes.txt', 3000]],
    label: { body: '#2b2c30', labelBg: '#f1efe8', lined: false, items: [
      { id: 't1', type: 'text', text: 'scans + notes', font: 'marker', size: 17, color: '#2b2b2b', x: 10, y: 24, rot: -4 },
    ] },
  },
};
