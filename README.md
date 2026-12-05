# Slotload

**Insert media, watch it load.** A tray app for macOS, Windows and Linux that notices when you
plug in a USB drive, a floppy, a CD or a PSP UMD, and plays it into a drive on screen: the
disk pops up, flies into its slot, the drive spins up and reads, then Slotload shows what's on
it. Drive sounds are synthesised live; there are no audio files.

- **Labels:** media can carry its own label (`SLOTLOAD.JSON` or `*.slotload`): artwork, a
  volume name and an optional launch command that runs only after you say so.
- **PSP UMDs:** discs shared by [psp-umd-streamer](https://github.com/slastrina/psp-umd-streamer)
  slot into a handheld, with the game's real icon, background and disc details.
- **Stays out of the way:** while you're focused, on a call or presenting (Keynote,
  PowerPoint, Windows presentation mode, Do Not Disturb), animations are skipped or play
  silently. You choose which in the tray. Detection comes from
  [Rattleboard](https://github.com/slastrina/rattleboard).
- **Device packs:** add your own media, drives, animations and sounds per state. See
  [docs/PACKS.md](docs/PACKS.md).

## Running it

```sh
npm install
npm run dev        # tray app with the overlay; try Tray → Try an animation
npm run build      # installers for this platform
cd src-tauri && cargo test
```

Debug builds: `SLOTLOAD_FAKE_FOCUS=on|off|call` (or a file path holding one of those) fakes
Focus/call state so you can try quiet mode without joining a call.

## How it fits together

| Piece | What |
|---|---|
| `src-tauri/src/volumes.rs` | Mounted-volume watcher: arrivals and departures, disk images and internal disks left out |
| `src-tauri/src/media.rs` | What a volume is: kind, label, launch command, PSP UMD details |
| `src-tauri/src/packs.rs` | Loads and matches device packs |
| `src-tauri/src/focus.rs`, `calls.rs` | Focus, Do Not Disturb, calls and slideshows (from Rattleboard) |
| `src/overlay.js` | The transparent, click-through overlay that plays the sequences |
| `src/devices.js` | The built-in drives and their flight paths |
| `src/shared/motion.js` | Springs, the disc spinner, seek vibration, activity LEDs |
| `src/shared/sound.js` | The drive-sound synthesiser |

An [IOKIG](https://iokig.com) project. MIT licensed.
