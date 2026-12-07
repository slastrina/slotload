// The design's sample media, in the same shape the Rust side sends for real volumes. Used by
// the tray's "Try an animation" menu, and handy when designing a pack.

export const SAMPLES = {
  dev_keyboard: {
    kind: 'keyboard', vol: 'Keychron K8 Max', kindLabel: 'Keyboard', app: '', run: '', accent: '#9fb0ff',
    caption: 'Connected over USB',
    label: { body: '#2a2d33', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: 'K8', font: 'grotesk', weight: 700, size: 10, color: '#e8eaee', x: 4, y: 14, w: 92, align: 'center' }] },
  },
  dev_mouse: {
    kind: 'mouse', vol: 'Gaming Mouse', kindLabel: 'Mouse', app: '', run: '', accent: '#5ad1c4',
    caption: 'Connected over USB',
    label: { body: '#2a2d33', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: 'M1', font: 'grotesk', weight: 700, size: 9, color: '#e8eaee', x: 4, y: 10, w: 92, align: 'center' }] },
  },
  dev_mic: {
    kind: 'mic', vol: 'Yeti Stereo Microphone', kindLabel: 'Microphone', app: '', run: '', accent: '#ff8a65',
    caption: 'Connected over USB',
    label: { body: '#2b2e35', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: 'YETI', font: 'grotesk', weight: 700, size: 11, color: '#e8eaee', x: 4, y: 18, w: 92, align: 'center' }] },
  },
  dev_cam: {
    kind: 'cam', vol: 'BRIO 4K', kindLabel: 'Webcam', app: '', run: '', accent: '#5ad1c4',
    caption: 'Connected over USB',
    label: { body: '#1d1f24', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: '4K CAM', font: 'grotesk', weight: 700, size: 10, color: '#e8eaee', x: 4, y: 18, w: 92, align: 'center' }] },
  },
  dev_deck: {
    kind: 'deck', vol: 'Stream Deck', kindLabel: 'Stream controller', app: '', run: '', accent: '#7b93ff',
    caption: 'Connected over USB',
    label: { body: '#1b1c20', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: 'DECK', font: 'grotesk', weight: 700, size: 11, color: '#e8eaee', x: 4, y: 18, w: 92, align: 'center' }] },
  },
  dev_wheel: {
    kind: 'wheel', vol: 'CSL DD Wheel Base', kindLabel: 'Racing wheel', app: '', run: '', accent: '#ff5f6d',
    caption: 'Connected over USB',
    label: { body: '#22252b', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: 'DD', font: 'grotesk', weight: 700, size: 22, color: '#e8eaee', x: 4, y: 18, w: 92, align: 'center' }] },
  },
  dev_pedals: {
    kind: 'pedals', vol: 'Clubsport Pedals', kindLabel: 'Pedals', app: '', run: '', accent: '#ff9f43',
    caption: 'Connected over USB',
    label: { body: '#3a3e46', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: 'PEDALS', font: 'grotesk', weight: 700, size: 10, color: '#e8eaee', x: 4, y: 18, w: 92, align: 'center' }] },
  },
  dev_stick: {
    kind: 'stick', vol: 'Flight Stick', kindLabel: 'Flight stick', app: '', run: '', accent: '#c58cff',
    caption: 'Connected over USB',
    label: { body: '#2a2d33', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: 'HOTAS', font: 'grotesk', weight: 700, size: 11, color: '#e8eaee', x: 4, y: 18, w: 92, align: 'center' }] },
  },
  dev_pad: {
    kind: 'pad', vol: 'Wireless Controller', kindLabel: 'Controller', app: '', run: '', accent: '#7fe3ff',
    caption: 'Connected over USB',
    label: { body: '#2a2d33', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: 'P1', font: 'grotesk', weight: 700, size: 11, color: '#e8eaee', x: 4, y: 18, w: 92, align: 'center' }] },
  },
  dev_audio: {
    kind: 'audio', vol: '2i2 Audio Interface', kindLabel: 'Audio interface', app: '', run: '', accent: '#ffd166',
    caption: 'Connected over USB',
    label: { body: '#8f2a2a', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: '2i2', font: 'grotesk', weight: 700, size: 14, color: '#e8eaee', x: 4, y: 18, w: 92, align: 'center' }] },
  },
  dev_gadget: {
    kind: 'gadget', vol: 'USB Receiver', kindLabel: 'Wireless receiver', app: '', run: '', accent: '#a8b3c7',
    caption: 'Connected over USB',
    label: { body: '#3a3f48', labelBg: '#16181c', lined: false, items: [{ id: 't1', type: 'text', text: 'RECEIVER', font: 'grotesk', weight: 700, size: 10, color: '#e8eaee', x: 4, y: 18, w: 92, align: 'center' }] },
  },
  passport: {
    kind: 'hdd', vol: 'BACKUP_2TB', kindLabel: 'Portable drive', app: '', run: '', accent: '#8fb4ff', fs: 'exfat',
    caption: 'Portable drive', files: [['Photos', 0], ['Projects', 0], ['Time Machine', 0], ['notes.txt', 2000]],
    label: { body: '#2a2d33', labelBg: '#3a3f48', lined: false, items: [
      { id: 't1', type: 'text', text: 'BACKUP', font: 'grotesk', weight: 700, size: 18, color: '#e8eaee', x: 6, y: 22, w: 88, align: 'center' },
      { id: 't2', type: 'text', text: '2 TB', font: 'mono', size: 9, color: '#9fb0ff', x: 6, y: 62, w: 88, align: 'center', ls: '0.14em' },
    ] },
  },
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
  holiday: {
    kind: 'sd', vol: 'EOS_DIGITAL', kindLabel: 'Camera card', app: '', run: '', accent: '#7fe3ff', capacity: '64GB',
    caption: 'Photos found (DCIM)', fs: 'exfat',
    files: [['DCIM', 0], ['IMG_0412.JPG', 6400000], ['IMG_0413.JPG', 6100000], ['MVI_0414.MP4', 182000000]],
    label: { body: '#1d1f24', labelBg: '#e9483b', lined: false, items: [
      { id: 'a1', type: 'art', art: 'camera', x: 36, y: 8, w: 28, color: '#ffffff' },
      { id: 't1', type: 'text', text: 'EOS_DIGITAL', font: 'grotesk', weight: 700, size: 12, color: '#ffffff', x: 4, y: 62, w: 92, align: 'center' },
    ] },
  },
  backup97: {
    kind: 'zip', vol: 'BACKUP_97', kindLabel: 'Zip disk', app: '', run: '', accent: '#5ad1c4', size: 100431872,
    caption: 'Label found, no launch manifest',
    files: [['THESIS.DOC', 2400000], ['PHOTOS', 0], ['MIXTAPE.MP3', 4800000]],
    label: { body: '#2a3550', labelBg: '#f4f1e8', lined: true, items: [
      { id: 't1', type: 'text', text: 'Backup', font: 'marker', size: 24, color: '#1f2a44', x: 8, y: 12, rot: -3 },
      { id: 't2', type: 'text', text: 'March 1997 · do not erase', font: 'marker', size: 11, color: '#b3261e', x: 9, y: 58, rot: -2 },
    ] },
  },
  cinema: {
    kind: 'dvd', vol: 'SUMMER_REELS', kindLabel: 'DVD', app: '', run: '', accent: '#c58cff',
    caption: 'Video disc (VIDEO_TS)',
    files: [['VIDEO_TS', 0], ['AUDIO_TS', 0]],
    label: { body: '#d9c7a2', labelBg: '#1c1530', lined: false, items: [
      { id: 'a1', type: 'art', art: 'star', x: 40, y: 8, w: 20, color: '#c58cff' },
      { id: 't1', type: 'text', text: 'SUMMER REELS', font: 'grotesk', weight: 700, size: 20, color: '#f4f1ff', x: 10, y: 70, w: 80, align: 'center', ls: '0.06em' },
      { id: 't2', type: 'text', text: 'HOME MOVIES · 2009', font: 'mono', size: 9, color: '#c58cff', x: 10, y: 81, w: 80, align: 'center', ls: '0.14em' },
    ] },
  },
  pocket: {
    kind: 'player', vol: 'MUSIC_BOX', kindLabel: 'Music player', app: '', run: '', accent: '#d6d9df', fs: 'msdos',
    caption: 'Music library (disk mode)', files: [['Music', 0], ['Playlists', 0], ['Notes', 0]],
    label: { body: '#e8e8e4', labelBg: '#dfe6ee', lined: false, items: [
      { id: 'a1', type: 'art', art: 'note', x: 38, y: 8, w: 24, color: '#16181c' },
      { id: 't1', type: 'text', text: 'MUSIC_BOX', font: 'grotesk', weight: 700, size: 15, color: '#16181c', x: 4, y: 54, w: 92, align: 'center' },
      { id: 't2', type: 'text', text: 'DISK MODE', font: 'mono', size: 8, color: '#4d525b', x: 4, y: 76, w: 92, align: 'center', ls: '0.12em' },
    ] },
  },
  phone: {
    kind: 'phone', vol: "Sam's phone", kindLabel: 'Phone', app: '', run: '', accent: '#9fb0ff',
    caption: 'Connected over USB',
    label: { body: '#1d1f24', labelBg: '#2a3b6b', lined: false, items: [
      { id: 't0', type: 'text', text: '12:30', font: 'grotesk', weight: 700, size: 34, color: '#ffffff', x: 6, y: 14, w: 88, align: 'center' },
      { id: 't1', type: 'text', text: "Sam's phone", font: 'grotesk', weight: 500, size: 12, color: '#c9d4ee', x: 6, y: 30, w: 88, align: 'center' },
      { id: 't2', type: 'text', text: 'USB CONNECTED', font: 'mono', size: 8, color: '#9fb0ff', x: 6, y: 84, w: 88, align: 'center', ls: '0.14em' },
    ] },
  },
  ereader: {
    kind: 'reader', vol: 'READER', kindLabel: 'E-reader', app: '', run: '', accent: '#ffb547', fs: 'msdos',
    caption: 'E-reader library', files: [['documents', 0], ['Moby Dick.epub', 1300000], ['notes.txt', 2000]],
    label: { body: '#2b2c30', labelBg: '#e9e6dc', lined: false, items: [
      { id: 'a1', type: 'art', art: 'book', x: 34, y: 18, w: 32, color: '#2b2b2b' },
      { id: 't1', type: 'text', text: 'READER', font: 'grotesk', weight: 700, size: 18, color: '#2b2b2b', x: 6, y: 50, w: 88, align: 'center' },
      { id: 't2', type: 'text', text: 'LIBRARY', font: 'mono', size: 8, color: '#5d5a52', x: 6, y: 64, w: 88, align: 'center', ls: '0.14em' },
    ] },
  },
};
