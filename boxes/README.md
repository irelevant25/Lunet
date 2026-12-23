# The dmxboxes

Two boxes that bring the Lunet desk to DMX. Each is a USB network adapter for the computer with one DMX output on a
3-pin XLR socket, and the desk finds it by itself. Box 5 is the box for the stage: it also takes a console on a DMX
input and can be chained, computer → box → box. Box 0 is for development and for presenting the desk.

| Box | Chip | Board | What it has | Where it stands |
|---|---|---|---|---|
| [Box 0](box0/README.md) | Raspberry Pi Pico | through hole, a JLCPCB board you solder | the Pico's micro-USB | board and case drawn, not built yet; the first box 0, on a perfboard, works |
| [Box 5](box5/README.md) | Waveshare RP2040-Plus and a USB hub | through hole where there is such a part, a JLCPCB board you solder | USB-C panel sockets: IN, OUT for the next box, POWER; DMX IN | board and printed case drawn, not built yet |

Both get RDM (the desk sets the address, mode and name of a light) and the 8-key switch for the box number: the
box with the number n answers at 10.1.n.1 and plays universe n. Both run one firmware, built for each with its
settings. Boxes 1 to 4 were drawn before box 5 and none was built: a PIC32 box, and three RP2040 boxes that JLCPCB
would solder (box 4 with MIDI IN and OUT). Since 2026-12-23 they are in [archive/](archive/README.md). Until
2026-11-29 boxes 0 to 2 were called boxes 1 to 3.

## What is where

| Folder | What |
|---|---|
| `boxN/` | One box: its board design, JLCPCB files, drawings, 3D pictures, case and parts list, and in `firmware/` its settings for the shared firmware with `build.cmd` and `flash.cmd` |
| `datasheets/` | Datasheets and models of the parts of the boxes, the makers' own; where each came from: [datasheets/README.md](datasheets/README.md) |
| `scripts/` | The code the boxes' scripts share: the schematic, the board, the routing, the checks, the JLCPCB files, the drawings, the printed case and the pictures; and `eagle.py`, which writes the EAGLE files of the perfboard designs |
| `archive/` | Boxes 1 to 4 (until 2026-12-23), and the designs with an Ethernet port (until 2026-11-12) |

The firmware is in `firmware/` at the top of the repository: `rp2040/` is one program for both boxes, built for a
box with its settings (`build.cmd 5`), and `common/` is the code and the settings (`config.h`) the boxes, the
simulator and the tests share. The first firmware of boxes 0 and 1, and box 1's PIC32 firmware, are in
`firmware/archive/`.
