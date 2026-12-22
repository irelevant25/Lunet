# Hardware: the dmxboxes

A dmxbox takes what the Lunet desk sends over USB to the DMX512 cable of the lights. The computer sees a USB
network adapter with the box behind it, so the desk, or any Art-Net program, talks to it over UDP and finds it by
itself. Each box has one isolated DMX output on a 3-pin XLR, RDM, and an 8-key switch for its number.

**Status:** the five designs are drawn and pass KiCad's checks (boxes 0 and 1 show one ERC warning since KiCad
10.0.8: the library symbol of the MAX485E changed; see DEV.md); none is built. Only the first box 0, a Raspberry Pi
Pico on a perfboard, exists: it only sends DMX (no number switch, no RDM), and it works with the desk and a real light.
RDM and the number switch have met simulators only (the review's D3: the README says so in one line).

## The five boxes

| Box | Chip | Board | USB | Extras |
|---|---|---|---|---|
| 0 | Raspberry Pi Pico in socket strips | through-hole, 100 × 62 mm, you solder | the Pico's micro-USB | |
| 1 | PIC32MX270F256B-I/SP (DIP-28) | through-hole, 100 × 62 mm, you solder | USB-C (GCT USB4085) | |
| 2 | RP2040 | SMD, 86 × 66 mm, JLCPCB solders | USB-C | |
| 3 | RP2040, CH334F hub | SMD, 86 × 74.5 mm, JLCPCB solders | IN, OUT to the next box, POWER | chain |
| 4 | RP2040, CH334F hub | SMD, 86 × 82 mm, JLCPCB solders | IN, OUT, POWER | chain, DMX IN, MIDI IN and OUT |

* Box 0 is for development and showing the desk; boxes 1 to 4 are for the stage. JLCPCB makes every board.
* All five: RDM, the number switch (box n is 10.1.n.1 and plays Art-Net universe n), three LEDs, no push buttons,
  a black case.
* Box 3 is box 4 without DMX IN and MIDI, box 2 is box 3 without the hub; their parts keep box 4's names and
  places. Box 1's DMX side is box 0's, part for part.
* Box 4 was "dmxbox 3" until 2026-11-28; boxes 0 to 2 were boxes 1 to 3 until 2026-11-29.
* The first box 0 (`boxes/box0/perfboard/`, 2026-11-19) only sends, has no switch, has blackout and preset
  buttons, and keeps its first firmware (`firmware/archive/pico`) at 192.168.7.1.

## Where the files are

| Path | What |
|---|---|
| `boxes/boxN/` | One box: KiCad files, PDFs, `jlcpcb/`, `case_print/`, `3d/`, `BOM.md` |
| `boxes/boxN/scripts/` | The box's own scripts, `circuit.py` first |
| `boxes/boxN/firmware/` | `box.h` (model, name, MIDI, chain, DMX IN, pins), the SDK board file, `build.cmd`, `flash.cmd` |
| `boxes/scripts/` | The scripts' shared code: schematic, board, routing, checks, JLCPCB files, drawings, cases, renders |
| `boxes/box4/case/` | JLCMC's aluminium case K119-12063-H7-L130 with its holes |
| `boxes/box1/perfboard/`, `boxes/archive/` | The PIC32 box drawn for a perfboard (2026-11-23), the Ethernet designs (until 2026-11-12); none built |
| `firmware/rp2040/`, `firmware/pic32/` | The firmware of boxes 0, 2, 3, 4, and of box 1 |
| `firmware/common/` | Code both share with the simulator (`firmware/sim/`) and the tests (`firmware/test/`), and `config.h` |

## How a box is made

Nothing in KiCad is drawn by hand. `scripts/circuit.py` lists every part (with its LCSC number) and every net;
each script says at its top how to run it:

1. `make_schematic.py` writes the schematic; `kicad-cli` exports the net list and runs ERC; `check.py` compares.
2. `make_board.py` (KiCad's Python) places the parts, the outline, the isolation gap and the silkscreen.
3. `route.py` routes with the FreeRouting CLI, pours GND and GND_ISO and adds stitching vias; then DRC with
   `--schematic-parity`.
4. `make_jlcpcb.py` (Gerbers, BOM, placement), `make_drawings.py` (PDFs), `check_parts.py` (stock at JLCPCB).
5. `make_print_case.py` and, for box 4, `make_case.py`: the cases, with CadQuery through `uv`.
6. `make_3d.py`: the pictures, `blender --background --python make_3d.py -- GLB`, from `kicad-cli pcb export glb`.

The pictures use KiCad's real 3D models where one exists (the owner wants real models, not shapes made by hand);
only the DC-DC module, the piano switch, the panel sockets and the light pipes are shaped by hand.

## Firmware

* **Boxes 0, 2, 3, 4:** `boxes\boxN\firmware\build.cmd` runs `firmware\rp2040\build.cmd N` (Pico SDK 2.3.1, Arm
  GNU Toolchain 14.2.Rel1) and leaves `dmxboxN.uf2` beside `flash.cmd`.
* **Flashing:** a new board starts its USB boot loader (drive RPI-RP2) by itself; `flash.cmd` asks a running box
  to restart into it (DX `BOOTLOADER`), after checking its model with PING. By hand: BOOT to GND on J7 while
  plugging in (box 0: BOOTSEL).
* **Box 1:** `firmware/pic32`, XC32 v6.00 with the Pico SDK's TinyUSB; no USB boot loader, so a programmer
  (MPLAB Snap, PICkit 4 or 5) writes `dmxbox1.hex` through J2.
* `firmware/common/config.h` holds what all boxes share, `box.h` what one has; firmware 3.3.
* **Since 3.3:** the presets in two copies written in turn with a save count (a power cut in a save leaves the
  other copy), settings of the box's own (what it does when the desk is quiet, the RDM search at power-up; DX
  SETTINGS, the Outputs tab's Box), a watchdog, the USB serial number and the Ethernet addresses from the chip (two
  boxes at one number are two USB devices; the IP addresses still come from the switch; box 1, the PIC32, has no
  number of its own in the chip and keeps them from the switch), Art-Net answered to port 6454, the RDM search finding
  an answer behind a spoiled byte and keeping its list in the order of the IDs, RDM answers matched to their request,
  fades that end marked as over (no repeat after 49.7 days), MIDI OUT driven at 12 mA. The first box 0's firmware
  (`firmware/archive/pico`) gets the same fade fix and a mark after break of 17 µs, built only: flashing it is the
  owner's.
* `firmware\test\build.cmd` runs the PC tests, also in the release workflow; `sim.cmd dmxbox` gives the desk a
  simulated box 4 with RDM lights. The firmware is C, commented generously (the owner reads it with effort);
  everything that runs on the PC is .NET.

## How the desk talks to a box

* **USB:** a CDC-NCM network adapter (box 4: and a USB MIDI port), with the drivers of Windows 11, macOS and Linux;
  Windows 10 needs "UsbNcm Host Device" picked once. Tried on Windows 11 only.
* **Addresses:** the box's DHCP gives the computer 10.1.n.2; the box is 10.1.n.1. Each box is a network of its
  own, so boxes on one computer need different numbers. The desk never sends Art-Net to a box's address.
* **Protocols:** the DX protocol (UDP 7000, reliable: sessions, sequence numbers, ACKs; fades run on the box) and
  Art-Net (UDP 6454) with RDM, so QLC+ works too. The messages: DEV.md, section 5.
* **The desk:** `BoxNetwork` keeps a `BoxLink` per box (`Box:Host`, the project's boxes, 10.1.n.1 behind every
  10.1.n.x adapter). A link sends 512 levels per output when the desk's output changed, and pings 10 times a
  second; PING gives the firmware, the model ("dmxbox 0" to "dmxbox 4"), the number, the supply voltage and what
  the box can do.
* The desk does master and blackout in its levels and keeps the box's master at 255: the box's own would send pan
  and tilt to 0 as well. The box's own button is the desk's blackout.
* **RDM** (`RdmService`, the RDM tab of Settings) goes through a client of its own per box; the box is the RDM
  controller of its line, its ID starts with 7FF0, kept by E1.20 for prototypes.
* **DMX IN** (box 4) is a MIDI device "DMX IN (switch n)" to the desk, read with `GET_INPUT`.
* Without a computer the box keeps sending the last look.

## Decisions and their dates

| Date | The owner's choice | Why, or what followed |
|---|---|---|
| 2026-11-11 | Through-hole parts, many-pin chips in sockets, 3-pin XLR | Parts can be replaced; boxes 0 and 1 still are |
| 2026-11-12 | USB only, no Ethernet | Most notebooks and tablets have no RJ45, and USB powers the box; Ethernet designs archived |
| 2026-11-23 | A PIC32 box (now box 1) | A bare through-hole chip with a USB socket of the box's own, instead of the Pico's micro-USB |
| 2026-11-26 | The final box (now box 4): one universe, RDM, no buttons, a hub in each box for a chain, POWER, MIDI IN and OUT | More universes: more boxes on one USB port |
| 2026-11-27 | All SMD, soldered by JLCPCB on the top side; J7 a female strip; a printed PETG case, an aluminium one as the other way | The RP2040 is QFN only, and no USB hub chip is through-hole |
| 2026-11-28 | A folder per box, one RP2040 firmware; RDM and the switch on every box; boxes 0 and 1 boards you solder; DMX IN on box 4 as a male XLR of its own | One shared isolated supply: a second DC-DC would cost 25 to 30 mA more |
| 2026-11-29 | Boxes 0 to 4, a new box 3; every DMX socket a 3-pin XLR | Pins 4 and 5 were never wired |
| 2026-11-30 | THVD2410DR on boxes 2 to 4, PSM712 kept | ±70 V on the line: 48 V phantom power does no harm. Boxes 0 and 1 keep MAX485 or SN75176 with P6KE6.8CA |
| 2026-12-07 | Black boxes: black PETG with white labels, the aluminium case black anodized | The desk became Lunet; the boxes stay dmxbox |

The address 10.1.n.1 gives each box a network of its own, with the number in the third place, away from what home
networks use (192.168.0.x, 192.168.1.x, 10.0.x.x).

## Lessons learned

**With a multimeter only** (DC volts, the average of the DMX signal):

* XLR pin 3 against pin 2: about +4.3 V resting, −2.5 V with all channels at 0, +3.5 V at full. Signs reversed:
  Data + and Data − swapped. Steady +4.3 V while sending: no data reaches the transceiver; steady −4.3 V: its
  input is stuck low.
* Stage by stage (all full / all 0): GP0 at the 6N137's pin 3 about 3 V / 0.9 V, its pin 6 about 4.5 V / 1 V.
* Faults so far: a Pico pin without contact in the breadboard; two open tracks on the perfboard, found by
  continuity checks.

**Traps:**

* **Windows and NCM:** code 10, because TinyUSB up to 0.18 answers GET_NTB_PARAMETERS with divisors of 1 and
  Windows wants 4 or more since September 2026 (KB5124008). `usb_net.c` answers that request itself.
* **UF2:** a copy the instant RPI-RP2 appeared was once ignored; after 2 s it always took.
* **Pin tables:** the Recom RKK-0505S/H has its input pins the other way round from the B0505S: footprints only
  from datasheets.
* **JLCPCB rotations** come from JLCPCB's placement preview (`boxes/scripts/jlcpcb.py`), not the JLCKicadTools
  list, whose SOT-23 and RP2040 values were wrong; check the preview on every order.
* **SW1:** kangshen's and JLCPCB's drawings count the keys from opposite ends; go by the board labels (key k from
  the left adds 2^(k−1)).
* **FreeRouting:** `route.py` prints only at the end; its own log (`%LOCALAPPDATA%\freerouting\logs\freerouting.log`)
  names what it could not route. Box 3 took box 4's tracks after two failed runs at the RP2040. Without stitching
  vias the bottom GND_ISO pour floated.
* **pcbnew:** swap a footprint on a routed board in place (same pads), never by routing again; keep removed items
  referenced in Python, or SWIG frees them.
* **Cases:** a brass standoff touching two XLR cups would join Data + and Data −, so box 4's printed case keeps
  4.7 mm; flat-topped holes print without supports. The aluminium case conducts: XLR housings off pin 1, nylon
  screws through the board.
* **MIDI IN** needs an H11L1: 3.3 V MIDI senders give too little current for a 6N137.
* **PIC32MX1xx have no USB;** the MX2xx do.
* **Beside a running desk:** a box blackout the desk did not send counts as the button, so leave `dmxbox blackout`
  alone, use channels the desk leaves at 0, and set the master back to 255.
* **Two boxes with the first firmware** both make themselves 192.168.7.1 and hand the PC 192.168.7.2: Windows takes
  the address once, gives the second box's adapter one of its own making (169.254.x.x), and that box cannot be
  reached (2026-12-15, the perfboard box 0 and a breadboard Pico). Since then the first firmware reads a number
  from the Pico's pins GP4 to GP11 wired to GND, as the later boxes read their switch: with a number n it is
  10.1.n.1, which the desk finds by itself; without wires 192.168.7.1, as before. The perfboard has no wires, the
  breadboard gets jumper wires. The pins and the addresses they give: `firmware/archive/pico/README.md`. A Pico not
  pressed fully into the breadboard read as no wire.

## Still open

* Nothing of boxes 0 to 4 is built: the hub chain, OUT's 5 V, RDM with real lights, the line's timing, MIDI and
  the DMX IN receiver wait for the first boards.
* Box 1's `flash.cmd` has never run; TinyUSB lists its PIC32MX driver as untested.
* Phantom power on a built box: 48 V through 6.8 kΩ on pins 2 and 3 for a few minutes, then DMX and RDM.
* The THVD2410DR's placement rotation has not been seen in JLCPCB's preview yet: check it on the first order.
* The male socket XLR-3W-C is named after the female XLR-3G-C, its cut-out assumed the same.
* Every test on real hardware is asked for first: the owner decides when.

More: [DEV.md](../../DEV.md#1-hardware), [boxes/README.md](../../boxes/README.md), each box's `BOM.md`.
