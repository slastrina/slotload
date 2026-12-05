# Slotload

**Insert media, watch it load.** A tray app for macOS, Windows and Linux. When you plug in a
drive, card or disc, Slotload plays it into a drive on screen: it pops up, flies into its slot,
the drive spins up and reads, then Slotload shows what's on it. Drive sounds are synthesised
live; there are no audio files.

<p align="center"><img src="docs/media/starfall.gif" width="720" alt="A blue floppy labelled STARFALL pops up, flips and slides into a floppy drive; the busy light flickers while it reads, then a card asks whether to run Starfall"></p>

| | |
|---|---|
| <img src="docs/media/hub.gif" alt="Four USB sticks plug into numbered hub ports one by one, each with its own label, then come out one at a time"> | <img src="docs/media/lumen.gif" alt="A UMD turns over and slides round end first behind the door on the back of a handheld; the door snaps shut, the handheld turns round and its screen wakes on the game while the disc spins up, then the game's details appear with Play in PPSSPP"> |
| **USB hub.** Every stick gets its own port and label, and comes out of its own port. | **PSP UMDs.** In through the door on the back, then the handheld turns round to the game on its screen; it plays in PPSSPP. |
| <img src="docs/media/neon.gif" alt="A CD slides into a slot-loading drive and spins up through 8x, 24x and 52x"> | <img src="docs/media/holiday.gif" alt="An SD card with a camera label clicks into a card reader"> |
| **CDs, DVDs and Blu-rays** spin up to their own speeds. | **SD cards** click into the reader; camera cards are recognised. |
| <img src="docs/media/backup97.gif" alt="A Zip disk slides door first into a blue Zip drive"> | <img src="docs/media/workbench.gif" alt="An orange USB stick finds the port and clicks in; an unsigned launch command asks first"> |
| **Zip disks** go in door first. | **Launch commands** always ask, and say whether the label is signed. |

- **Media out of the box:** 3.5" floppies, Zip disks, CDs, DVDs, Blu-rays, SD cards (card
  readers and the Mac's SD slot), USB drives (into a hub with a numbered port per stick) and PSP
  UMDs.
- **Recognises what's on a drive:** bundled packs spot camera cards, GoPro footage,
  Raspberry Pi boot cards, Switch, 3DS and Analogue Pocket SD cards, UF2 bootloaders, Kindles,
  iPods in disk mode, Ventoy drives and macOS installers, and label them to suit. A drive with
  nothing special shows its own name.
- **Labels:** design one in **Label Studio** (text, pictures, artwork, colours, a launch
  command) and write it to the drive as `SLOTLOAD.JSON`. Nothing is written until you pick the
  drive, press Write and confirm. Labels can be signed with your key, so the "Run this?" card
  can tell a launch command you wrote from one that turned up on a stranger's drive.
- **PSP UMDs:** discs shared by [psp-umd-streamer](https://github.com/slastrina/psp-umd-streamer)
  slot into a handheld, spin up, and show the game's real icon, background and disc details,
  with **Play in PPSSPP** when PPSSPP is installed.
- **Stays out of the way:** while you're focused, on a call or presenting (Keynote, PowerPoint,
  Windows presentation mode, Do Not Disturb), animations are skipped or play silently; you
  choose in Settings. Detection comes from [Rattleboard](https://github.com/slastrina/rattleboard).
- **Device packs:** add your own media, drives, animations and sounds per state. See
  [docs/PACKS.md](docs/PACKS.md).

## Install

- **macOS:** `brew tap slastrina/tap`, `brew trust --tap slastrina/tap`, then
  `brew install --cask slotload`. Or download the `.dmg` from
  [Releases](https://github.com/slastrina/slotload/releases/latest).
- **Windows and Linux:** installers on [Releases](https://github.com/slastrina/slotload/releases/latest).

Slotload checks GitHub for new releases once a day (Settings → Updates can turn that off) and
updates in place when you say so. A Homebrew install updates with `brew upgrade --cask slotload`.

## Using it

- **Menu bar / tray:** what's in the drives (click one to replay it, or eject it), recent
  media, Label Studio, the everyday switches, Settings, updates, and the iokig.com and Ko-fi
  links. On Windows a right-click opens the native menu; on Linux the tray opens a native menu.
- **Settings:** sounds, launching, focus and presenting, **Try an animation** (every built-in
  drive, played exactly as a real one), device packs, signing keys and updates.

## Development

```sh
npm install
npm run dev        # the tray app with the overlay
npm run build      # installers for this platform
cd src-tauri && cargo test
```

Debug builds:

- `SLOTLOAD_FAKE_FOCUS=on|off|call` (or a file path holding one of those) fakes Focus/call
  state.
- `SLOTLOAD_UPDATE_FAKE_LATEST=9.9.9` pretends GitHub has a newer release.

Releases: push a `v*` tag. `.github/workflows/release.yml` builds every platform, signs the
bundles with the updater key and publishes `latest.json`. The repository needs the
`TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` secrets, plus the
Developer ID secrets to sign and notarize for macOS. The Homebrew cask template is in
`packaging/homebrew/`.

## How it fits together

| Piece | What |
|---|---|
| `src-tauri/src/volumes.rs` | Mounted-volume watcher: arrivals and departures, disk images and internal disks left out |
| `src-tauri/src/media.rs` | What a volume is: kind, label, launch command, PSP UMD details |
| `src-tauri/src/packs.rs` | Loads and matches device packs |
| `src-tauri/src/signing.rs` | Label signatures (Ed25519) |
| `src-tauri/src/updates.rs` | Update checks and installs from GitHub releases |
| `src-tauri/src/emulator.rs` | Finds PPSSPP and starts it on a UMD's disc image |
| `src-tauri/src/focus.rs`, `calls.rs` | Focus, Do Not Disturb, calls and slideshows (from Rattleboard) |
| `src/overlay.js` | The transparent, click-through overlay that plays the sequences |
| `src/devices.js` | The built-in drives and their flight paths |
| `src/tray.js`, `settings.js`, `studio.js` | The tray popover, Settings and Label Studio |
| `src/shared/motion.js` | Springs, the disc spinner, seek vibration, activity LEDs |
| `src/shared/sound.js` | The drive-sound synthesiser |

An [IOKIG](https://www.iokig.com) project. MIT licensed.
