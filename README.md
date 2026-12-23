# Lunet

A lighting desk in the browser, in the old style with faders, and **dmxbox**: a small box that takes what the
desk sends over USB to the DMX512 cable of the lights.

![Lunet at a glance: the Main view with the stack live, the Stack view, a page of the console and the stage plan with a wall of LED bars in fire](docs/screenshots/overview.png)

## Contents

<!-- contents: made from the headings by node .github/contents.mjs -->
- [What it does](#what-it-does)
- [At a glance](#at-a-glance)
- [Download](#download)
- [Installation](#installation)
  - [Windows](#windows)
  - [Raspberry Pi and Linux](#raspberry-pi-and-linux)
  - [From the sources](#from-the-sources)
- [A look at the desk](#a-look-at-the-desk)
  - [Main](#main)
  - [Console](#console)
  - [Memories](#memories)
  - [Sequences](#sequences)
  - [Stack](#stack)
  - [Patch](#patch)
  - [Stage](#stage)
  - [Fixtures](#fixtures)
  - [Effects](#effects)
  - [Sounds](#sounds)
- [What it runs on](#what-it-runs-on)
- [More](#more)
<!-- /contents -->

## What it does

* **Faders for 1 to 16 universes** of 512 channels, a page at a time, and **512 memories**: looks stored from the
  faders, each with a fader of its own (each device shows as many as you choose, 128 at first). Keys under the faders, independents at the side, a master, blackout,
  solo up and down, and a rate for everything that runs.
* **Several boxes at once**, each output playing a universe: by themselves, or as the project says. Besides
  the box, **Art-Net** nodes, **sACN** and DMX USB interfaces, the **Enttec DMX USB Pro** and the cheap
  **Open DMX USB** cables, play the universes as well. A house desk or a guest's console can send its light in by
  Art-Net or sACN, mixed with the desk's own, the higher level winning.
* **A console for playing live:** pages of buttons, button matrices, sliders, knobs, a pad for moving heads
  and clocks, laid out by yourself on a grid of the size each page needs. Looks one at a time in a group, colors for the groups at a touch,
  flashes while held, the tempo, a clock of the song; on a tablet too. A **Stage** on a page chooses lights, and
  **presets** give only the chosen ones a color, a position or an effect, live.
* **Sequences**, made by hand or from a template (chase, wave, strobe, fire, storm), on a timeline whose
  steps Learn times by hand, and a **stack**: the cues
  of a show with their fades, waits and a time for the heads to move, played one after the other with GO, at moments of the music, or at times of a timecode (MIDI or Art-Net);
  a cue sheet to print.
* **Effects** worked out live from a shape: circles and swings of moving heads, chases and pulses, rainbows
  and color chases, and patterns over the cells of LED bars by where they are on the stage. Each has a key and
  a fader, live speed, size and spread, up to four layers, and a preview on the stage plan with a map of where
  the heads point; on Main and in the stack too.
* **Sounds:** music and other sounds from files, mixed by the desk program and played on a sound device of the
  PC, each with a key and a fader, its own level in decibels (Match makes it as loud as the others), fades, pan,
  speed, pitch, echo and reverb; a volume for all with a meter and CLIP, MUTE and LISTEN on a second device; in
  the stack and in sequences, where a sound can play on through the steps after it until its end or a release.
* **Sound to light:** music on a microphone or line in of the PC, or what the PC plays on one of its outputs
  (the desk's own sounds too), sets the tempo of the sequences and effects, and buttons of the console flash
  their lights on its beats; a control of the console hears it and shows what it hears.
* **Patch:** lights put on their channels by dragging them onto a map of the universe, where no light can cover
  another; the lists of the Open Fixture Library (653 lights) and of QLC+ (1,782) are built in, no internet needed,
  with Lunet's own list for lights neither has.
* **Fixtures:** lights by their kind, played by intensity and color, moving heads by pan and tilt too; groups with
  one fader for all their lights.
* **Stage:** a plan of the rig with every light in its live color, a strobe flashing too; a light can stand at
  several places, like two pars on one dimmer. The same stage in 3D, with trusses, heights and beams in the air.
* **Projects** in one file each, a ZIP with a JSON for every part and the show's sounds, with notes for the show,
  undo and redo, an autosave, and backups into a folder that Google Drive, OneDrive or Dropbox syncs.
* **A show that stops** (a crash, the PC switched off) starts again by itself, and continues where it stood:
  the stack at its cue, the faders, the effects and the sounds; the lights keep their look meanwhile. Work in
  the background that fails never stops the desk: every page says what failed, a log of the last week is kept,
  and Settings packs it into a report to send.
* **Import and export:** Lunet's own files: Export puts the project with its sounds, or some of its parts (the
  console, the effects, the patch and stage ...), the settings, the shortcuts and the MIDI into one ZIP, and
  Import takes them back, here or on another device, also from a backup or a saved project: a part of another
  show goes into the open one in place of its own. Import also takes the shows of theatre consoles in USITT ASCII (`.asc`), as ETC Eos,
  Ion and Express, the ETC (AVAB) SmartFade and Strand consoles write them: their patch, cues, sequences,
  submasters and groups become the project. And it takes workspaces of QLC+ (`.qxw`): their fixtures with
  their kinds from QLC+'s library, scenes, chasers, EFX, RGB matrices, cue list and virtual console (see the
  [manual](MANUAL.md#what-is-on-the-page)).
* **Phones and tablets** in the same network can use the desk as well, with a password.
* **MIDI controllers** play the desk: their keys press its keys, their faders and knobs move its faders, and
  the desk lights their keys and moves their motorized faders. Learn maps a control in two presses; the Akai
  APC mini mk2, Korg nanoKONTROL2 and Behringer X-Touch Mini and Compact have ready-made mappings. Other
  programs such as QLab and TouchOSC work the same keys and faders with **OSC**.
* A keyboard shortcut for every key, the usual ones from the start, and settings for how each device shows
  the desk, with a setup by the kind of show on the first start.
* **Nine example shows** to start from, each with a line in Load on what it shows: from a few looks and cues,
  through chases, the patch, moving heads, effects, sounds and cues on the music, to a whole theatre show on
  the stack and a concert played live on the console.

The desk also works without the box, on other DMX hardware or none. The box speaks Art-Net too, so other
lighting software such as QLC+ can use it.

## At a glance

**The desk**

* **Runs on:** Windows, Linux, Raspberry Pi
* **Used from:** a web browser; phones, tablets and other computers in the same network too, with a password
* **Sends DMX through:** dmxbox, Art-Net, sACN, Enttec DMX USB Pro, Open DMX USB
* **Takes in:** Art-Net and sACN from other consoles, the higher level winning
* **Size:** up to 16 universes (8,192 channels), 512 memories, 512 effects and 512 sounds
* **Controllers:** MIDI (ready for Akai APC mini mk2, Korg nanoKONTROL2, Behringer X-Touch Mini and Compact),
  OSC (QLab, TouchOSC)
* **Timecode:** cues at times of MIDI timecode or Art-Net timecode
* **Sound:** music and sound files, also as cues
* **After a crash:** starts again by itself, and the show continues where it stood; a log of the last week
  and a report to send
* **Stage:** a plan from above and a 3D view with trusses, the lights at their heights and their beams, live
* **Busking:** presets of colors, positions and effects for the lights chosen on the console, their keys lit for
  the lights that have them; PULSE flashes on the hits of the music, and its beats keep the effects on the beat; pan and tilt held between limits of each head, which rests at a home of its own
* **Opens shows from:** ETC, Strand and AVAB consoles (USITT ASCII), QLC+
* **Lights to choose from:** 653 in the Open Fixture Library, 1,782 in the QLC+ library, and Lunet's own list,
  built in

**dmxbox**

* **Works with:** Lunet, and other lighting programs over Art-Net, such as QLC+
* **Computers:** Windows 11, macOS and Linux, with no driver to install (Windows 10: pick its built-in driver once)
* **DMX:** one universe (512 channels) per box; more boxes for more universes
* **Safety:** the DMX output is electrically isolated from the computer
* **RDM:** sets up the lights from the desk
* **Connections:** USB-C (box 0: micro-USB), DMX on 3-pin XLR, power over USB
* **Box 4 also has:** DMX IN, MIDI IN and OUT, USB OUT to the next box
* **Status:** built so far is one hand-made box, a Pico on a perfboard, which only sends DMX; RDM, the number switch
  and boxes 1 to 4 are designs, tried on simulators

**System requirements**

* **Windows:** 10 or 11, 64-bit
* **Linux:** a 64-bit PC
* **Raspberry Pi:** 3, 4 or 5 with Raspberry Pi OS 64-bit (not tried on a real Pi yet)
* **Disk:** about 70 MB, plus your shows and sounds
* **Browser:** a current Chrome or Edge (others not tried yet)
* **Screen:** 1366 × 768 or larger on a computer; phones from 360 pixels wide
* **Phones and tablets:** in the same network as the computer
* **Sound:** any sound output of the computer
* **dmxbox:** a USB port, which also powers it

## Download

Every release on the [Releases](../../releases) page has the files; take those of the newest one:

| Computer | File |
|---|---|
| Windows 10 or 11, 64-bit | `Lunet.exe`: the whole desk in one file |
| Raspberry Pi 3, 4 or 5 with Raspberry Pi OS 64-bit | `lunet-linux-arm64.tar.gz` |
| A 64-bit Linux PC with systemd | `lunet-linux-x64.tar.gz` |

* **The sources:** this repository, to run the desk from its code and change it (see
  [From the sources](#from-the-sources)).
* **A box:** what to order and what to buy and fit yourself is in each box's BOM.md, for example
  [box 4's](boxes/box4/BOM.md); the schematics, the boards and the firmware are in [DEV.md](DEV.md#1-hardware), and
  all five boxes in [boxes/](boxes/README.md).

## Installation

### Windows

Nothing to install: `Lunet.exe` is the desk program, the page and the examples in one file.

1. Put `Lunet.exe` in a folder of your own, such as Documents (not Program Files, where an update cannot
   put the new version in its place).
2. Start it. Windows may say that it does not know the program, as it is not signed: **More info**, then
   **Run anyway**.
3. The first time LAN is switched on (or an output on the network is added), the firewall asks whether Lunet may
   be reached from the network: allow it, so that phones and tablets can use the desk. Missed it? Settings, LAN
   shows how it stands, with **Allow**.
4. The page opens in the browser (http://localhost:5080) and asks what kind of shows you run.
5. Plug in the dmxbox, or set up another output in Settings, Outputs.
6. [First light in ten minutes](MANUAL.md#first-light-in-ten-minutes) takes it from there to a light that answers
   and a first show; [Nothing lights up?](MANUAL.md#nothing-lights-up) is the list to go through when it does not,
   and [Words](MANUAL.md#words) says what a universe, a patch, a memory and a cue are.

Lunet then sits in the notification area of the taskbar (Windows 11 may hide it under ^): a click on its icon
opens the page again, and its menu has Open Lunet, Show the log and Exit. **Updates:** Settings, About says
when a newer version is out and puts it in place at a press. More in the [manual](MANUAL.md#lunetexe).

### Raspberry Pi and Linux

The desk runs as a service from the start of the computer, and phones, tablets and PCs in the network use it in
their browser.

1. Get the file for the computer onto it: `lunet-linux-arm64.tar.gz` for a Raspberry Pi,
   `lunet-linux-x64.tar.gz` for a PC (in a browser on it, or copied there from another computer).
2. Unpack it and go into its folder:

   ```sh
   tar -xzf lunet-linux-arm64.tar.gz    # on a PC: lunet-linux-x64.tar.gz
   cd lunet
   ```

3. Install it; the desk starts at once, and from then on with the computer:

   ```sh
   sudo ./install.sh
   ```

   With `sudo ./install.sh --screen` the desk also shows full screen on a screen of the computer.
4. At its end the script says the desk's address (`http://<address>:5080`) and the LAN password. Open the address
   in a browser on a phone, tablet or PC in the same network, and give the password.

**Updates:** unpack the newer release and run `sudo ./install.sh` in it again; the shows and the settings stay.
`sudo ./install.sh --remove` takes Lunet away, and `journalctl -u lunet` shows its log. More in the
[manual](MANUAL.md#lunet-on-a-raspberry-pi-or-linux).

### From the sources

1. Install the .NET 10 SDK and Node.js 22.
2. Get this repository: clone it, or Download ZIP under Code.
3. Start `run.cmd` in its folder: it builds and starts the desk program and the page.
4. Open http://localhost:4200. Ctrl+C in its console stops both.

`sim.cmd` starts a simulated box, Art-Net node, sACN receiver or USB interface for the desk to play on, or a MIDI
controller to play it with, without the hardware (see [DEV.md](DEV.md#simulated-devices-simcmd)).

## A look at the desk

Every view of the top bar but Settings, each with the example that has the most of it.

### Main

![The Main view: example 8, A theatre show, live on cue 5.0: the channel faders, the memories, the stack, the master, general, pulse and sound sections, and the independents](docs/screenshots/main.png)

The desk itself: the faders of the channels, a page at a time, and under them the memories, each with its key.
At the side the stack with its cues, the master, the rate, PULSE (it flashes on the hits of the music), the
volume of the sounds and the independents.

### Console

![The Console view: the page Busk of example 9, with colors for the groups, looks, effects, flashes, the tempo and clocks](docs/screenshots/console.png)

Pages of your own for playing live, laid out on a grid (16 by 10 squares, or the size you give a page):
buttons, button matrices for colors, sliders, knobs, a pad for moving heads and clocks. Looks in a group are on one at a time; on a tablet too.
A Stage on the console chooses lights (a click adds one, a click beside them clears, a frame, a group; the same by
touch), and presets give only the
chosen ones a color, a position or an effect, live: the heads at the left red and circling, the ones at the right
blue and sweeping. What is given last counts: a position stops the movement of the heads it goes to, a color the
color effect.

### Memories

![The Memories view: the levels of memory 1, Warm, of example 9 for every channel](docs/screenshots/memories.png)

What is stored: the keys along the top choose a memory, and the table under them shows the level it holds for
every channel of a universe, with each channel's name.

### Sequences

![The Sequences view: Party medium of example 9, five steps (a mood, a position and three effects), step 5 running](docs/screenshots/sequences.png)

A memory can hold a sequence instead of a look: steps of channels, memories, fixtures, groups, effects and
sounds, each with its up, wait and down times, played once, in a loop or at random while its fader is up.
The view has the faders of the memories at its top, as the Effects view has its effects, and under them the
memory chosen: its name, the stack's Back, GO, Pause and Next with its timeline (where it is, and Learn: GO on
each change times the steps by hand), and its steps, numbered, moved and played from as the cues of the stack.

### Stack

![The Stack view, live on cue 5.0 of example 8: the previous, the current and the next cue over the table of its 14 cues](docs/screenshots/stack.png)

The cues of a show, played with GO: the previous, current and next cue over the table of all of them, with what
each plays, its value, its times, the moment of a sound it may wait for, and what it is called on (a text of its
own, which a cue sheet prints for whoever calls the cues). A cue can go with the cue before on one GO, be copied,
share a time with other chosen cues, and Update stores what the hand changed on stage into its memory in a
run-through; Go to cue takes a number from the keyboard.

### Patch

![The Patch view: example 3 with its lights on the channels of U1, Par 2 chosen, and the faders of the universe in the colors of their lights](docs/screenshots/patch.png)

The lights of the rig on their channels: dragged from the built-in lists onto a map of the universe, each a block
in its color over the channels it covers, and never over another light. Under it are the channel faders of the
universe, as on Main, each under the color of its light with a mark of what it does (a circle of its color, a
square with a picture of a pan, a tilt, a dimmer, a strobe ...), and Clear as on Main. A press on a mark gives the
channel's choices next to it: a color picker, the colors of a wheel, a pad for pan and tilt, or what the channel does
at its values. Three keys show only the chosen light's faders, each light's colors on one fader with a color picker,
or the keys numbered in their light. The list, the map and the faders grow
with the window. A moving head can have limits of its pan and tilt, which nothing moves it past: its beam stays out
of the eyes of the audience; its pan or tilt can be turned round, or the two swapped, so that heads hanging facing
each other move alike. A channel can switch (a fan, a relay) or keep a filament lamp warm.

### Stage

![The Stage view: example 5 with fire on its wall of LED bars, the side bars, the moving heads with their beams and the PARs in warm white](docs/screenshots/stage.png)

The plan of the rig, every light in the color it gives right now, with the beams of the moving heads. The stack
runs from here too, and a light chosen on the plan shows at the side as on Fixtures: its color to pick, where a
moving head points, its settings and its faders. Several lights chosen with a frame or Ctrl and a click take one
color together, and in Edit one shape, size and turn, a copy each, or a move.

![The Stage view in 3D: example 3 with its trusses, the heads and pars on the back truss and the LED bars on a truss on the floor](docs/screenshots/stage-3d.png)

The key 3D shows the same stage in 3D: the trusses (on chains, on towers, on the floor or upright on the stage), every
light at its height in its live color, its beam in the air as haze shows it, its light on the floor; Ambient puts a soft
light over the room, to see the rig in the dark. A drag turns the view; in Edit a chosen light or truss has handles, as in a 3D program: rings to turn it and point it up or down, and
red, green and blue arrows to move it one way only (a light off its truss's line too, held there by a pipe), with a
slider to make them bigger.

### Fixtures

![The Fixtures view: a fader for every light and group of example 5, and Spot 1 with its colors, where it points and its settings](docs/screenshots/fixtures.png)

A fader for every light of the plan and every group, and Clear as on Main. A light chosen shows its colors, where a
moving head points and all its channels on the faders of Main, with the wheels and settings of the fixture library.

### Effects

![The Effects view: example 5 with three effects running; effect 2, Fire, with its three layers at the left, the fire on the wall in the preview, and the fields of layer 1 at the right](docs/screenshots/effects.png)

Effects worked out live, each with a key and a fader: movements of the moving heads, chases, pulses, rainbows
and patterns over the cells of LED bars, in up to four layers that can be disabled and put in another order.
The editor has keys with a picture of each shape, faders and knobs. The preview shows the whole effect, or one
layer, on the stage plan, and beside it a map of where the heads point: a press there moves the center of a
movement, and pan and tilt can be written from the edge (0 to 100 %) or from the middle (±50 %). Speed, size
and spread change while they run. A bar on the key of a running effect shows where it is in its cycle, and PULSE flashes on the
hits of the music, whenever they rise above the level of its fader.

### Sounds

![The Sounds view: two sounds of example 6 playing, and sound 1 with its wave, its level and its settings](docs/screenshots/sounds.png)

Music and sound effects from files, played on a sound device of the PC, each with a key and a fader, its level
in decibels (Match makes it as loud as the others), fades, pan, speed, pitch, echo and reverb. They play in the
stack too, as cues. A bar on the key of a playing sound shows how far it has come, and a meter under the volume
what goes out.

## What it runs on

**The desk** runs on Windows 10 and 11 (64-bit), on Linux and on a Raspberry Pi, and its page in a current browser. With LAN switched on in
the page, phones and tablets in the same network can use it too: they get the same page, laid out for their
screen, and get in with a password.

<img src="docs/screenshots/main-phone.png" alt="The Main view of Lunet on a phone, used through LAN" width="260">

**The boxes:** five dmxboxes bring the desk to DMX. Each is a USB network adapter for the computer, which
Windows, macOS and Linux take without a driver, and the desk finds it by itself. One USB cable powers it and
carries the data.

| | <a href="boxes/box0/README.md"><img src="boxes/box0/3d/dmxbox0_print_front.png" alt="Box 0 in its printed case" width="120"></a><br>[**Box 0**](boxes/box0/README.md)<br>Pico, dev and demo | <a href="boxes/box1/README.md"><img src="boxes/box1/3d/dmxbox1_print_front.png" alt="Box 1 in its printed case" width="120"></a><br>[**Box 1**](boxes/box1/README.md)<br>PIC32 | <a href="boxes/box2/README.md"><img src="boxes/box2/3d/dmxbox2_print_front.png" alt="Box 2 in its printed case" width="120"></a><br>[**Box 2**](boxes/box2/README.md)<br>RP2040 | <a href="boxes/box3/README.md"><img src="boxes/box3/3d/dmxbox3_print_front.png" alt="Box 3 in its printed case" width="120"></a><br>[**Box 3**](boxes/box3/README.md)<br>RP2040 | <a href="boxes/box4/README.md"><img src="boxes/box4/3d/dmxbox4_print_front.png" alt="Box 4 in its printed case" width="120"></a><br>[**Box 4**](boxes/box4/README.md)<br>RP2040 |
|---|:---:|:---:|:---:|:---:|:---:|
| Isolated DMX output | ✅ | ✅ | ✅ | ✅ | ✅ |
| RDM: sets up the lights | ✅ | ✅ | ✅ | ✅ | ✅ |
| Number switch, for several boxes | ✅ | ✅ | ✅ | ✅ | ✅ |
| USB-C | ❌ | ✅ | ✅ | ✅ | ✅ |
| DMX IN: a console plays the desk | ❌ | ❌ | ❌ | ❌ | ✅ |
| MIDI IN and OUT | ❌ | ❌ | ❌ | ❌ | ✅ |
| USB OUT to the next box | ❌ | ❌ | ❌ | ✅ | ✅ |
| POWER socket for a charger | ❌ | ❌ | ❌ | ✅ | ✅ |
| Update firmware over USB | ✅ | ❌ | ✅ | ✅ | ✅ |
| Assembly | THT | THT | SMD | SMD | SMD |
| Soldered by external company | ❌ | ❌ | ✅ | ✅ | ✅ |
| Case (black) | 3D printed | 3D printed | 3D printed | 3D printed | Aluminium or 3D printed |

Box 0 is for development and for presenting the desk; boxes 1 to 4 are for the stage. The table and the pictures are
of the designs, renders: built so far is one hand-made box, a Raspberry Pi Pico on a perfboard, which only sends DMX
(no number switch, no RDM) and works with the desk and a real light. RDM, the number switch and boxes 1 to 4 have been
tried on simulators only.

## More

* [MANUAL.md](MANUAL.md): every view, key and setting of the desk.
* [DEV.md](DEV.md): the box's hardware and firmware, the PC side, how the desk is built and tested, the DX
  protocol, and what has been tried so far.
* [LICENSE](LICENSE): all rights are kept; Lunet is not free to copy, change, pass on or sell.
* [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt): the licenses of what Lunet is made with (.NET, NAudio, NLayer,
  DryWetMIDI, the Open Fixture Library, the fixtures of QLC+); Lunet.exe and Lunet for Linux carry them, with those of
  the page, and Settings, About links to them.
