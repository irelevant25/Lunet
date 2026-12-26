# Hardware: the dmxboxes

A dmxbox takes what the Lunet desk sends over USB to the DMX512 cable of the lights. The computer sees a USB
network adapter with the box behind it, so the desk, or any Art-Net program, talks to it over UDP and finds it by
itself. Each box has one isolated DMX output on a 3-pin XLR, RDM, and an 8-key switch for its number.

**Status:** two designs, box 0 and box 5, are drawn and pass KiCad's checks (both show one ERC warning per MAX485E
since KiCad 10.0.8: the library symbol changed; see DEV.md); neither is built. Only the first box 0, a Raspberry Pi
Pico on a perfboard, exists: it only sends DMX (no number switch, no RDM), and it works with the desk and a real light.
RDM and the number switch have met simulators only (the review's D3: the README says so in one line). Boxes 1 to 4
are archived (2026-12-23).

## The boxes

| Box | Chip | Board | USB | Extras |
|---|---|---|---|---|
| 0 | Raspberry Pi Pico in socket strips | through-hole, 100 × 62 mm, you solder | the Pico's micro-USB | |
| 5 | Waveshare RP2040-Plus in socket strips, FE1.1s hub | through-hole where there is one, 130 × 90 mm, you solder | IN, OUT to the next box, POWER: USB-C panel sockets on cables | chain, DMX IN |

* Box 0 is for development and showing the desk; box 5 is for the stage, "most likely the final" design (the
  owner, 2026-12-22). JLCPCB makes both boards bare.
* Both: RDM, the number switch (box n is 10.1.n.1 and plays Art-Net universe n), three LEDs, no push buttons on the
  box, a black printed case, one firmware (`firmware/rp2040`).
* Box 5 keeps box 4's names for the parts that do what box 4's did (Q1 to Q4, U2, U5 to U12 ...) and box 0's
  through-hole values on its DMX side. Six kinds of part have no through-hole form and are SMD: the FE1.1s
  (SSOP-28), the THVD2410 (SOIC-8), PSM712 and AO3401A (SOT-23), the USBLC6-2SC6 (SOT-23-6).
* Box 5's USB-C sockets are panel sockets on cables with 6-pin JST PH plugs (J1 IN, J2 OUT, J3 POWER; pins 5 V, GND,
  D−, D+, CC1, CC2). The common kind has 5.1 kΩ from CC to ground inside: right for IN and POWER, wrong for OUT,
  whose 33 kΩ pull-ups on the board must see the next box's own 5.1 kΩ. OUT needs a cable with plain CC wires.
* Box 5's module is reached by its own USB-C: a short cable with a USB-C plug to J5 (4-pin JST PH: 5 V, GND, D−,
  D+); the RP2040-Plus's USB is not on its pins. The board stands 24 mm behind the case's front wall for that plug.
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
| `boxes/archive/` | Boxes 1 to 4 as they were on 2026-12-23 (their scripts still run there), box 1's perfboard design, the Ethernet designs (until 2026-11-12); none built |
| `firmware/rp2040/` | The firmware of boxes 0 and 5 |
| `firmware/common/` | Code it shares with the simulator (`firmware/sim/`) and the tests (`firmware/test/`), and `config.h` |
| `firmware/archive/` | The first firmware of box 0 (`pico/`) and of the PIC32 box (`pic32/`), and box 1's PIC32 firmware with its line test (`pic32-box1/`) |

## How a box is made

Nothing in KiCad is drawn by hand. `scripts/circuit.py` lists every part (with its LCSC number where JLCPCB fits it)
and every net; each script says at its top how to run it:

1. `make_schematic.py` writes the schematic; `kicad-cli` exports the net list and runs ERC; `check.py` compares.
2. `make_board.py` (KiCad's Python) places the parts, the outline, the isolation gap and the silkscreen, and lays the
   tracks the router may not choose (box 5: D+ and D− of IN and OUT, the main way of the 5 V; `TRACKS`, `VIAS`).
   Rules KiCad's own settings have no place for go to `dmxboxN.kicad_dru` (`RULES`).
3. `route.py` routes with the FreeRouting CLI (v2.6.0, downloaded at the owner's word; not installed), pours GND
   and GND_ISO and adds stitching vias; then DRC with `--schematic-parity`.
4. `make_jlcpcb.py` (Gerbers; BOM and placement for a board JLCPCB fits), `make_drawings.py` (PDFs).
5. `make_print_case.py`: the case, with CadQuery through `uv`.
6. `make_3d.py`: the pictures, `blender --background --python make_3d.py -- GLB`, from `kicad-cli pcb export glb`.

The pictures use KiCad's real 3D models where one exists (the owner wants real models, not shapes made by hand);
only the DC-DC module, the piano switch (box 4's SMD one), the panel sockets, the plug of box 5's module cable and the
light pipes are shaped by hand. KiCad has no RP2040-Plus: the Pico's model stands in for it (micro-USB in place of
its USB-C).

## Firmware

* **Boxes 0 and 5:** `boxes\boxN\firmware\build.cmd` runs `firmware\rp2040\build.cmd N` (Pico SDK 2.3.1, Arm
  GNU Toolchain 14.2.Rel1) and leaves `dmxboxN.uf2` beside `flash.cmd`. Box 5's board file is the SDK's
  `waveshare_rp2040_plus_4mb` (the 16 MB module runs it too), the log on GPIO 12.
* **Flashing:** a new board starts its USB boot loader (drive RPI-RP2) by itself; `flash.cmd` asks a running box
  to restart into it (DX `BOOTLOADER`), after checking its model with PING. By hand: the module's BOOT button while
  plugging in (box 5, the lid off; box 0: the Pico's BOOTSEL).
* **Box 1** (archived): its PIC32 firmware is `firmware/archive/pic32-box1`, XC32 v6.00 with the Pico SDK's
  TinyUSB, written with a programmer; it builds on today's `firmware/common`.
* `firmware/common/config.h` holds what all boxes share, `box.h` what one has; firmware 3.4. MIDI stays in the code
  (`BOX_MIDI`) though no box has MIDI sockets now.
* **Since 3.3:** the presets in two copies written in turn with a save count (a power cut in a save leaves the
  other copy), settings of the box's own (what it does when the desk is quiet, the RDM search at power-up; DX
  SETTINGS, the Outputs tab's Box), a watchdog, the USB serial number and the Ethernet addresses from the chip (two
  boxes at one number are two USB devices; the IP addresses still come from the switch), Art-Net answered to port
  6454, the RDM search finding an answer behind a spoiled byte and keeping its list in the order of the IDs, RDM
  answers matched to their request, fades that end marked as over (no repeat after 49.7 days). The first box 0's
  firmware (`firmware/archive/pico`) gets the same fade fix and a mark after break of 17 µs, built only: flashing it
  is the owner's.
* **Since 3.4** (2026-12-24, after the second review): DMX IN measures a break (a level of 0 with a bad stop bit began a
  frame with its levels at the wrong channels) and drops the frame a flash write cut only after the words from before
  it; a box that goes to its preset when the desk is quiet lets go of Art-Net's last look too; the direction pin
  drives its optocoupler with 12 mA, as the data pin does. Not on a real box yet.
* `firmware\test\build.cmd` runs the PC tests (`test_net` as box 5, `test_net0` as box 0, `test_rdm`, and
  `test_dmx_in`, which runs the DMX IN receiver's real PIO program on a drawn line), also in the release workflow; `sim.cmd dmxbox` gives the desk a simulated box 5 with RDM lights. The firmware is C, commented
  generously (the owner reads it with effort); everything that runs on the PC is .NET.

## How the desk talks to a box

* **USB:** a CDC-NCM network adapter (a box with MIDI also a USB MIDI port), with the drivers of Windows 11, macOS
  and Linux; Windows 10 needs "UsbNcm Host Device" picked once. Tried on Windows 11 only.
* **Addresses:** the box's DHCP gives the computer 10.1.n.2; the box is 10.1.n.1. Each box is a network of its
  own, so boxes on one computer need different numbers. The desk never sends Art-Net to a box's address.
* **Protocols:** the DX protocol (UDP 7000, reliable: sessions, sequence numbers, ACKs; fades run on the box) and
  Art-Net (UDP 6454) with RDM, so QLC+ works too. The messages: DEV.md, section 5.
* **The desk:** `BoxNetwork` keeps a `BoxLink` per box (`Box:Host`, the project's boxes, 10.1.n.1 behind every
  10.1.n.x adapter). A link sends 512 levels per output when the desk's output changed, and pings 10 times a
  second; PING gives the firmware, the model ("dmxbox 0" to "dmxbox 5"), the number, the supply voltage and what
  the box can do.
* The desk does master and blackout in its levels and keeps the box's master at 255: the box's own would send pan
  and tilt to 0 as well. The box's own button is the desk's blackout.
* **RDM** (`RdmService`, the RDM tab of Settings) goes through a client of its own per box; the box is the RDM
  controller of its line, its ID starts with 7FF0, kept by E1.20 for prototypes.
* **DMX IN** (box 5) is a MIDI device "DMX IN (switch n)" to the desk, read with `GET_INPUT`.
* Without a computer the box keeps sending the last look.

## Decisions and their dates

| Date | The owner's choice | Why, or what followed |
|---|---|---|
| 2026-11-11 | Through-hole parts, many-pin chips in sockets, 3-pin XLR | Parts can be replaced; boxes 0 and 5 still are |
| 2026-11-12 | USB only, no Ethernet | Most notebooks and tablets have no RJ45, and USB powers the box; Ethernet designs archived |
| 2026-11-23 | A PIC32 box (box 1, archived) | A bare through-hole chip with a USB socket of the box's own, instead of the Pico's micro-USB |
| 2026-11-26 | The final box (then box 4): one universe, RDM, no buttons, a hub in each box for a chain, POWER, MIDI IN and OUT | More universes: more boxes on one USB port |
| 2026-11-27 | All SMD, soldered by JLCPCB on the top side; J7 a female strip; a printed PETG case, an aluminium one as the other way | The RP2040 is QFN only, and no USB hub chip is through-hole |
| 2026-11-28 | A folder per box, one RP2040 firmware; RDM and the switch on every box; boxes 0 and 1 boards you solder; DMX IN on box 4 as a male XLR of its own | One shared isolated supply: a second DC-DC would cost 25 to 30 mA more |
| 2026-11-29 | Boxes 0 to 4, a new box 3; every DMX socket a 3-pin XLR | Pins 4 and 5 were never wired |
| 2026-11-30 | THVD2410DR on boxes 2 to 4, PSM712 kept | ±70 V on the line: 48 V phantom power does no harm. Box 0 keeps MAX485 or SN75176 with P6KE6.8CA |
| 2026-12-07 | Black boxes: black PETG with white labels, the aluminium case black anodized | The desk became Lunet; the boxes stay dmxbox |
| 2026-12-22 | Boxes 1 to 4 obsolete; box 5 next: a Waveshare RP2040-Plus, DMX IN and OUT, USB-C for power, to the PC and to the next box, no MIDI, one firmware | Asked with the review's H1 (soft start on OUT) and H9 (1 MΩ between the grounds), which went into box 5 only |
| 2026-12-23 | Box 5: every part by hand (through-hole where there is one), a printed case only; the module's USB by a short cable inside, a plug on a 4-pin header; USB-C panel sockets on 6-pin JST PH cables, OUT's without CC resistors; the FE1.1s hub (SSOP-28); THVD2410 with PSM712; boxes 1 to 4 archived | No through-hole USB hub exists; the owner had the panel cables in mind and named the FE1.1s |
| 2026-12-24 | "Select what should be done as soon as possible" of the second review, "and you can do it": four of the 60 were box 5's (H10, H14, H15, H16) | R51 across POWER's 5 V, protection against static at the three sockets (D8, D9, D10), D+ and D− laid by hand as pairs, and the hub always says it has its own supply; the details in decisions.md |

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
  vias the bottom GND_ISO pour floated. It sees a round or custom pad as a polygon a hair inside the real one: on
  box 5 one track passed a ground pad of the module 0.002 mm too near at every attempt, so `routing.py` gives it
  0.01 mm more clearance than the rules (`ROUTER_MARGIN`) and tries again when a track is still too near. A net class
  of 0.8 mm wide tracks made it lay the 5 V 0.15 mm wide wherever 0.8 mm did not fit: the class stays at 0.4 mm and
  the main way is laid by hand. It gives a via the size of the wrong class now and then: `routing.py` puts that right
  first and looks at the clearances after. Given the same board it finds the same tracks again, faults and all, so
  each further attempt asks for a hair more clearance (`MARGIN_STEP`). Under a minute a run.
* **USB pairs:** FreeRouting lays D+ and D− as two tracks like any others (on box 5 IN's two were 50 and 60 mm long, with
  two vias each). `boxes/scripts/pairs.py` works out both tracks from the line between them, and an
  area without tracks on the other layer keeps the ground under them whole (`WHOLE_GROUND`).
* **pcbnew:** swap a footprint on a routed board in place (same pads), never by routing again; keep removed items
  referenced in Python, or SWIG frees them.
* **Schematic texts:** `schematic.py` checks its drawing by boxes it works out, not by KiCad: since 2026-12-23 also
  a boxed (global) label as 2.54 mm high and centred on its wire, a plain label's letters 0.15 to 1.6 mm above it,
  letters 1.1 mm wide (measured on KiCad's PDF), each pin with its number, block borders, the frame and the title
  block, and titles of 56 letters at most. A boxed label right above a plain one covers it: the box gets a longer
  wire (`STUBS` in the box's `make_schematic.py`). The owner found the overlaps it missed before in box 5's PDFs.
* **Board drawings:** at 1.5 : 1 on A4 a board larger than about 120 × 80 mm runs into the title block; box 5's
  `make_drawings.py` asks for 1.2 : 1.
* **Silkscreen:** the rules switch KiCad's check of overlapping silkscreen off (footprints' thin lines touch on
  purpose), so names over other parts' outlines went unseen: box 5 had 23. `TIDY_REFS = True` in a box's
  `make_board.py` moves each such name beside its part (`board.tidy_refs`); box 5 has none left. Box 0 still has 10
  (not tidied: its board would be placed and routed again). To count them: KiCad's DRC on a copy of the board whose
  `.kicad_pro` says `"silk_overlap": "error"`.
* **Cases:** a brass standoff touching two XLR cups would join Data + and Data −, so the printed cases keep them
  apart; flat-topped holes print without supports. The aluminium case (box 4's) conducted: XLR housings off pin 1,
  nylon screws through the board.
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

* Nothing of boxes 0 and 5 is built: the hub chain, OUT's 5 V and its soft start, RDM with real lights, the line's
  timing and the DMX IN receiver wait for the first boards.
* Box 5: two and three boxes in a row on Windows and on a Raspberry Pi (the hub says it has its own supply since
  2026-12-24); J3's 5 V pin with IN alone, which must stay under 0.3 V also when the board is warm (R51).
* Box 5: USB 2.0's high speed over the panel cables' loose wires (outside what USB asks of a cable); the FE1.1s with
  its crystal (no load capacitance in its datasheet; 12 to 20 pF named in BOM.md); the cables' order of wires
  (checked by hand); whether an FE1.1s and an OUT cable with plain CC wires can be bought.
* Phantom power on a built box: 48 V through 6.8 kΩ on pins 2 and 3 for a few minutes, then DMX and RDM.
* The male socket XLR-3W-C is named after the female XLR-3G-C, its cut-out assumed the same.
* Every test on real hardware is asked for first: the owner decides when.

More: [DEV.md](../../DEV.md#1-hardware), [boxes/README.md](../../boxes/README.md), each box's `BOM.md`.
