---
name: guide-pictures
description: Remake the pictures of Lunet's guides (the ? in the corner, or H) and the README's screenshots on the test desk, with private details masked, and check each by eye. Use after a view's layout, texts or controls changed.
---

# The guides' pictures and the screenshots

Every view has a guide: a picture of the view with numbered arrows, and a list beside it. Each tab of Settings has
its own, and every guide window has a second tab, Top bar. They live in `frontend/src/app/guide/guides.ts`
(`GUIDES`, `TOP_BAR_GUIDE`): an item names its target by selector (several: one frame round all), and may set a
side, distance or shift for its number, a `frame`, a title and text, or `parts` (sub-items under one number). A
guide's setup says how to get the view ready: `example`, hub `calls`, `open`, `clicks`, `presses` (pointer down
and up, for lights on a plan), `height`, `texts` (what a field shows), `words` (replaced in the whole page).

## Remake

1. The test desk with a fresh page build (the test-desk skill). The script refuses port 5080.
2. In `frontend/`: `node scripts/guide-pictures.mjs --desk http://localhost:5081 <view ...>`, for example
   `main console patch settings-sound stage-3d` (`stage-3d`: the Stage's guide in 3D). Pictures go to `frontend/public/guide/<view>.webp`.
3. Numbers are placed by the script (`measure()`: off text and controls, shortest arrow). Where none fits well,
   set the item's side or shift by hand and run again.
4. Levels carry over between pictures on one desk: views that show levels (Main, Memories) each get a freshly
   started test desk.
5. Outputs and RDM need the simulated box and Art-Net node running (`sim.cmd dmxbox --lights 5`,
   `sim.cmd artnet --port 6457`, both with `--folder <scratch>/desk/Simulators`; the test copy sends Art-Net to 6457);
   MIDI needs two simulated controllers (`sim.cmd apc-mini-mk2 --no-browser` and `sim.cmd x-touch-compact
   --no-browser`, the same folder: without --no-browser their pages open on the owner's screen); every other picture is made without them,
   or the top bar's count of outputs shows them.

## Mask, then look

- The LAN tab shows the PC's real address, adapter and network name: the guide shows 192.168.1.20, adapter
  "R4T8W" and network "Home" (set in the guide's `texts`). The Backup tab shows a folder with the Windows user name:
  give it a made-up one. Never let a project path, a device name of the PC or a person's name through.
- Open every picture you made and look at all of it, numbers and arrows too, before saying it is done.

## The README's screenshots

`docs/screenshots/*.png`, 1600×900 (the phone's picture 390×844 with twice the pixels), from the test desk with
the richest example for each view (the README names them; Main and Stack with example 8 live on cue 5.0). Take them with `.claude/scripts/cdp.mjs` (`shot`), and look at
each the same way. The manual uses the same files.
