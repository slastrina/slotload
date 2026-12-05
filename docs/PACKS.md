# Device packs

A device pack teaches Slotload a new kind of media: what it looks like, which drive it goes
into, how it animates and what it sounds like. Packs live in folders, one per pack, each
holding a `pack.json` and its images and sounds.

| Where | What |
|---|---|
| `packs/` in this repo | Packs bundled with the app (copied into the app's resources) |
| `<app data>/packs/` | Your own packs. Settings → Media and packs → **Open my packs folder** opens it. A pack here replaces a bundled one with the same `id`. |

After editing a pack, use **Reload packs** in Settings → Media and packs. There's no need to restart.

There are three ways to build one, from least to most work.

## 1. Reuse a built-in drive (`base`)

Your media keeps a built-in drive and its choreography, but gets your own matching rules and
accent colour:

```json
{
  "id": "ps1-disc",
  "name": "PlayStation disc",
  "base": "cd",
  "accent": "#3a6df0",
  "match": { "files": ["SYSTEM.CNF"], "fs": ["cd9660", "udf"] }
}
```

`base` is one of `floppy`, `cd`, `dvd`, `bd`, `zip`, `sd`, `usb` or `umd`. A base pack can also
give a caption and a label template, which every matching drive gets unless it carries its own
`SLOTLOAD.JSON`:

```json
{
  "id": "camera-card",
  "name": "Camera card",
  "base": "sd",
  "priority": 0,
  "caption": "Photos found (DCIM)",
  "match": { "files": ["DCIM"] },
  "label": { "body": "#1d1f24", "labelBg": "#e9483b", "items": [
    { "type": "art", "art": "camera", "x": 34, "y": 6, "w": 32, "color": "#ffffff" },
    { "type": "text", "text": "{vol}", "size": 13, "fitWidth": 96, "font": "grotesk", "x": 4, "y": 60, "w": 92, "align": "center" }
  ] }
}
```

- `{vol}` in any label text becomes the volume name.
- `fitWidth` shrinks that text item from `size` until it fits in that many pixels.
- `priority` decides between packs that both match: higher wins, so `gopro` (`DCIM/100GOPRO`,
  priority 10) beats `camera-card` (`DCIM`, priority 0). The default is 0.
- Label art: `rocket`, `sun`, `joystick`, `terminal`, `note`, `star`, `camera`, `chip`, `book`,
  `berry`, `play`, `disc`.

The bundled packs in [`packs/`](../packs) are all of this kind and make good starting points:
camera cards, GoPro, Raspberry Pi boot cards, Switch, 3DS and Analogue Pocket SD cards, UF2
bootloaders, Kindles, iPods in disk mode, Ventoy drives and macOS installers.

## 2. Declare your own drive and animations

Give images for the media and the drive, and keyframes for each state. See
[`packs/cartridge`](../packs/cartridge/pack.json) for a complete example.

```json
{
  "id": "cartridge",
  "name": "Game cartridge",
  "accent": "#ff5fa2",
  "match": { "files": ["cartridge.json"] },
  "media":  { "image": "media.png",  "width": 200, "height": 230, "seatedScale": 0.62 },
  "device": { "image": "device.png", "width": 480, "height": 150, "slotX": 640, "slotY": 664,
              "led": { "x": 418, "y": 72, "w": 14, "h": 6, "color": "#ff5f6b" } },
  "states": {
    "present": { "keyframes": [ ... ], "duration": 900 },
    "insert":  { "keyframes": [ ... ], "duration": 1100, "easing": "cubic-bezier(.5,0,.4,1)", "soundAt": 900 },
    "read":    { "duration": 1800, "readout": ["Checking header", "Reading save RAM"] },
    "eject":   { "keyframes": [ ... ], "duration": 1000 }
  },
  "sounds": { "present": "pop.wav", "insert": "click.wav", "eject": "release.wav" }
}
```

### Coordinates

Everything is laid out on a **1280 × 800 stage**, scaled to the display and anchored to the
bottom centre of the screen.

- **The media:** starts centred at (640, 330). Keyframe transforms are applied to it, so start
  each one with `translate(-50%,-50%)`.
- **The drive:** sits at `device.x`/`device.y`, or at the bottom centre if those are omitted.
- **`slotY`:** the slot's top edge. Media is clipped above it, so it disappears into the slot.

### States

| State | When | Defaults if omitted |
|---|---|---|
| `present` | The media pops up in front of the drive | Spring pop from 20% to 100% |
| `insert` | It goes into the drive | Straight move to the slot, shrinking to `seatedScale` |
| `read` | The drive works | LED activity and the `readout` lines, over `duration` |
| `eject` | It comes back out | Rises out of the slot and fades |

Keyframes are [Web Animations](https://developer.mozilla.org/docs/Web/API/Web_Animations_API/Keyframe_Formats)
keyframes: `offset`, `transform`, `opacity`, `filter` and so on.

### Matching

Every rule you give must hold. A pack with no rules never matches on its own.

| Rule | Example | Matches |
|---|---|---|
| `volumeName` | `"^CART_"` | Regex against the volume label |
| `mediaName` | `"PSP UMD Bridge"` | Regex against the device's name (macOS) |
| `files` | `["rom/game.bin"]` | Paths that must exist, ignoring case |
| `fs` | `["udf", "cd9660"]` | Filesystem type |
| `minSize`, `maxSize` | `1474560` | Volume size in bytes |

A pack's match is checked before Slotload's own guess: an optical disc is a CD, DVD or Blu-ray
by size, 3 MB or less is a floppy, an Iomega drive or a 96 MB disk is a Zip, the Mac's SD slot or a
card reader is an SD card, a disc with the PSP streamer's metadata is a UMD, and anything else
plugged in is a USB drive.

## 3. A script that draws everything

For animation the keyframes can't express (particles, canvas, WebGL), add `"script": "pack.js"`.
It runs in a **sandboxed frame** covering the stage. The frame has no access to Slotload, its
settings, your files or the network beyond what a plain sandboxed page gets.

```js
// pack.js
slotload.on('present', async ({ media, stage }) => {
  // draw into `stage` (a 1280x800 div); resolve when the animation is done
});
slotload.on('insert', async ({ media, stage }) => { /* ... */ });
slotload.on('read',   async ({ media, stage }) => { /* ... */ });
slotload.on('ready',  async ({ media, stage }) => { /* the files card is up */ });
slotload.on('eject',  async ({ media, stage }) => { /* ... */ });
```

`media` holds `kind`, `vol`, `kindLabel`, `app`, `accent`, `label` and `umd` (when it's a UMD).
Each handler gets up to 10 seconds before Slotload moves on.

## Assets

Any string in `pack.json` ending in `.png`, `.jpg`, `.webp`, `.gif`, `.svg`, `.wav`, `.ogg` or
`.mp3` is read from the pack folder and handed to the overlay inline. Paths can't leave the pack
folder. Keep images under 2 MB each.

## Labels on the media itself

Packs describe the *kind* of media. A specific disk or stick can also carry its own label: put a
`SLOTLOAD.JSON` (or any `*.slotload` file) at its root.

```json
{
  "slotload": 1,
  "media": "floppy",
  "volume": "STARFALL",
  "label": { "items": [ { "type": "text", "text": "STARFALL", "font": "marker", "size": 26, "x": 7, "y": 12 } ], "paper": "#fbf8ef" },
  "launch": { "default": "./starfall", "macos": "open Starfall.app", "windows": "starfall.exe" },
  "askBeforeLaunch": true
}
```

Launch commands only run after you press **Run**. A label can't skip that question:
`askBeforeLaunch: false` only applies when you've also turned off "Ask before launching" in the
tray.
