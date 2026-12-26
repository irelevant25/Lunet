# dmxbox 5: parts and how to build it

dmxbox 5 (box 5) has one DMX output with RDM, one DMX input (a console plays the desk) and a USB hub, so boxes can
be chained: computer → first box → second box → … over USB-C cables. Each box is its own USB network adapter on
the computer. A Waveshare RP2040-Plus in socket strips does the work. No MIDI.

Every part is soldered by hand on a bare board from JLCPCB, through-hole where there is such a part. Six kinds
have none and are surface-mount: the hub chip (SSOP-28), the two DMX transceivers (SOIC-8), the protection of the
DMX lines and three transistors (SOT-23), and the protection of two USB sockets (SOT-23-6). The three USB-C sockets
are panel sockets on cables, screwed into the front wall.
Designators (U1, R24, …) match the [schematic](dmxbox5_schematic.pdf) and the
[assembly drawing](dmxbox5_assembly.pdf). Parts that do what box 4's did keep box 4's names, so there are gaps.

The board is 130 × 90 mm, two layers.

## 1. The board from JLCPCB

Upload [jlcpcb/dmxbox5_gerbers.zip](jlcpcb/dmxbox5_gerbers.zip) on the PCB quote page. The defaults fit: 2 layers,
FR-4, 1.6 mm, any color, HASL lead-free, 5 boards. No assembly: you solder the parts.

## 2. What you buy

| Qty | Ref | Part | Notes |
|---|---|---|---|
| 1 | U1 | Waveshare RP2040-Plus, 4 MB or 16 MB | The RP2040-Plus-M has its pin headers on. |
| 2 | U1 | pin header, male, 1 × 20, 2.54 mm | Only for the module without headers: solder them to it, pins down. |
| 2 | U1 | socket strip, female, 1 × 20, 2.54 mm, 8.5 mm high | On the board; the module plugs in. |
| 1 | U2 | Terminus FE1.1s, USB 2.0 hub, SSOP-28 | The finest part: pins 0.635 mm apart. |
| 1 | Y2 | crystal 12 MHz, HC-49/S, load capacitance 12 to 20 pF | The hub's clock; the hub has the load capacitors inside. |
| 2 | U9, U11 | TI THVD2410DR, RS-485, SOIC-8 | DMX OUT, DMX IN. Takes up to 70 V on the DMX lines, so a mixer's 48 V phantom power does no harm. |
| 2 | D2, D7 | PSM712, SOT-23 | Protection of the DMX lines. |
| 2 | D8, D9 | USBLC6-2SC6, SOT-23-6 | Protection of IN and OUT against static. |
| 1 | D10 | SA5.0A, suppressor diode 5 V, one way (not SA5.0CA), DO-15 | Protection of POWER. |
| 3 | Q1, Q2, Q3 | AO3401A, P-channel MOSFET, SOT-23 | The 5 V from IN, the switch of OUT. |
| 1 | Q4 | 2N7000, N-channel MOSFET, TO-92 | Turns OUT's switch on. |
| 1 | D1 | 1N5822, Schottky diode 3 A, DO-201AD | The 5 V from POWER. |
| 4 | U6, U7, U8, U12 | 6N137, optocoupler, DIP-8 | DMX send, direction, receive; DMX IN. |
| 4 | U6 to U8, U12 | IC socket DIP-8, 7.62 mm | |
| 1 | U5 | Recom RKK-0505S/H, isolated DC-DC 5 V to 5 V, 1 W | SIP7 with 4 pins: it fits one way only. |
| 1 | SW1 | piano DIP switch, 8 keys, through-hole, rows 7.62 mm apart (for example ONPOW DPL08RGT) | The keys at the board edge. |
| 1 each | D4, D5, D6 | LED 3 mm: green, yellow, red | |
| 1 | R50 | 1 MΩ, high voltage (1.6 kV or more, for example Vishay VR25 or VR37), axial, legs bent to 15.24 mm | Between the box's ground and the DMX side's: static drains away instead of jumping the gap. |
| 1 | R43 | 2.7 kΩ, 1 % | The hub's reference. Resistors: 0.25 W, axial (0207), legs bent to 7.62 mm. |
| 4 | R10, R11, R12, R47 | 100 kΩ | |
| 1 | R13 | 47 kΩ | |
| 2 | R5, R6 | 33 kΩ | |
| 1 | R42 | 22 kΩ | |
| 4 | R44, R45, R46, R48 | 10 kΩ | |
| 8 | R7, R8, R9, R25, R27, R29, R38, R51 | 1 kΩ | |
| 4 | R30, R32, R39, R41 | 470 Ω | |
| 2 | R28, R37 | 390 Ω | |
| 2 | R22, R23 | 330 Ω | |
| 1 | R33 | 270 Ω | |
| 2 | R24, R26 | 180 Ω | |
| 2 | R31, R40 | 120 Ω | |
| 1 | R21 | 100 Ω | |
| 12 | C4, C9, C11, C26, C30 to C33, C35 to C37, C39 | 100 nF, ceramic, 5 mm lead spacing | |
| 2 | C10, C38 | 10 µF, ceramic, 10 V or more, 5 mm lead spacing | The hub's own 3.3 V and 1.8 V. |
| 3 | C1, C2, C5 | 4.7 µF, ceramic, 10 V or more, 5 mm lead spacing | |
| 1 | C3 | 47 µF, electrolytic, 10 V or more, 6.3 mm wide, 2.5 mm lead spacing | Mind its "−" stripe. |
| 1 | C29 | 10 µF, electrolytic, 16 V or more, 5 mm wide, 2 mm lead spacing | Mind its "−" stripe. |
| 3 | J1, J2, J3 | JST PH header, 6 pins, vertical (B6B-PH-K) | IN, OUT, POWER. |
| 1 | J5 | JST PH header, 4 pins, vertical (B4B-PH-K) | The module's cable. |
| 3 | J4, J7, J8 | pin header, male, 1 × 3, 2.54 mm | DMX OUT, the service pins, DMX IN. |
| 2 | IN, POWER | USB-C panel socket with a nut, for a hole of 11 to 13.5 mm, on a cable with a 6-pin JST PH plug; its CC wires with 5.1 kΩ to ground inside | Into J1 and J3. |
| 1 | OUT | the same, but with plain CC wires: no resistors inside | Into J2. See [section 4](#4-the-cables). |
| 1 | J5 | USB-C plug on a short cable (about 10 cm) with a 4-pin JST PH plug: 5 V, GND, D−, D+ | Into the module and J5. |
| 1 | DMX OUT | XLR 3-pin **female** panel socket XLR-3G-C | In the back wall. |
| 1 | DMX IN | XLR 3-pin **male** panel socket XLR-3W-C | In the back wall, beside DMX OUT. |
| 2 | J4, J8 | 3 wires with a 1 × 3 female housing, 2.54 mm (Dupont) | From the pin headers on the board to the XLRs. |
| | | the printed case | See [section 5](#5-the-case): about 120 g of black PETG, a little white for the labels. |
| 4 | | M3 heat-set inserts, 5.7 mm long, 4.6 mm wide (for example Ruthex M3 × 5.7) | In the case's four posts. |
| 4 | H1 to H4 | M3 hex standoffs, male-female, 25 mm | Through the board into the inserts; the lid sits on them. |
| 4 | | M3 countersunk screws, 6 mm (ISO 10642) | The lid, into the standoffs. |
| 4 | | M3 screws, 10 mm, and nuts | The two XLRs. |
| 3 | D4, D5, D6 | round light pipes, 3 mm, about 19 mm below their head, for a 3.2 mm hole | The LEDs stand 8.3 mm high: a 25.4 mm pipe cut to 19 mm. |
| 4 | | rubber feet | If you like. |
| 1 | | USB-C cable, for data (not charge-only) | From the computer to IN; one more for each box after it, OUT to IN. |

## 3. Soldering

The surface-mount parts first, while the board is still flat and bare, with flux and a fine tip:

1. U2, the hub (pin 1 at the board's pin-1 mark): flux on the pads, one corner pin soldered, the chip set straight
   on all its pads, the opposite corner soldered, then each row drawn over with a drop of solder on the tip
   (drag soldering). Look at every gap with a magnifier; solder wick takes a bridge away.
2. U9 and U11, then D8 and D9 (pin 1 of each at the mark), then Q1, Q2, Q3, D2 and D7.

Then the through-hole parts, low ones first: the resistors (R50 is the long one), D1 and D10 (their bands as on the board),
the ceramic capacitors, Y2, the four IC sockets (their notch as on the board), Q4 (its flat side as on the
board), the JST headers J1, J2, J3 and J5, the pin headers J4, J7 and J8, the two socket strips of the module, the
LEDs (the flat side of the rim, the cathode, as on the board; their tops about 8 mm above the board, where the
light pipes end), SW1 (its keys at the board edge), U5 (its pin 1 at the square pad), and C3 and C29 (their stripe
away from the "+" on the board). Then the chips into their sockets: the four 6N137, each with its notch to the
notch of the socket.

Test before the case: the module in its sockets, its cable in J5 and in the module, IN's cable in J1, IN to a
computer. The computer finds a USB hub, and on it the module (a new one as the drive RPI-RP2). About 5 V between
U5's pins 7 and 5 (the isolated side: 4.6 to 5.5 V). Nothing in POWER: less than 0.3 V between J3's pins 1 and 2, also
when the board is warm; more than 2 V there would come from a D1 that leaks, or from an R51 without contact.

## 4. The cables

The board's JST headers take the plugs' wires in this order, printed on the board too:

| Pin | J1, J2, J3 | J5 |
|---|---|---|
| 1 | 5 V (red) | 5 V |
| 2 | GND (black) | GND |
| 3 | D− (white) | D− |
| 4 | D+ (blue) | D+ |
| 5 | CC1 (green) | |
| 6 | CC2 (yellow) | |

Pin 1 is at the mark on the board: on J1, J2 and J3 at the end towards the module, on J5 at the end away from it.
Check each plug against this before it goes in: the cables come with their own order. A contact comes out of its
housing when its small latch is lifted with a needle, and goes into its right place.

* IN and POWER: the panel sockets whose CC wires have 5.1 kΩ to ground inside. They tell a computer or a charger
  that the box takes 5 V.
* OUT: a panel socket whose CC wires are plain (a meter finds no connection between CC1 and GND). The board's own
  resistors sit on them: the box sees whether a box is plugged into OUT, and gives it 5 V only then. With the
  resistors inside, OUT would always have 5 V, even towards a charger plugged in there by mistake.
* The module's cable: its USB-C plug into the module, its JST plug into J5.
* The XLRs: pin n of J4 and J8 is the socket's pin n (pin 1 is "1 COM" on the board): 1 common, 2 Data −,
  3 Data +. J4 and J8 are on the isolated side: pin 1 is the DMX common, not the box's ground.

## 5. The case

A base and a lid printed in black PETG, the labels in white, 95 × 194 × 36 mm closed:
[case_print/dmxbox5_base.stl](case_print/dmxbox5_base.stl) and [case_print/dmxbox5_lid.stl](case_print/dmxbox5_lid.stl),
each already turned as it prints (the base standing on its floor, the lid on its top). Pictures:
[from the front](3d/dmxbox5_print_front.png), [from the back](3d/dmxbox5_print_back.png),
[opened](3d/dmxbox5_print_open.png). `scripts/make_print_case.py` makes them from the board's layout;
`case_print/dmxbox5_case_print.step` has both parts for changes in a CAD program.

The front wall has the three panel sockets (seen from the front: IN/PC, POWER, OUT; IN/PC is IN, where the computer
or the box before goes), the back wall DMX IN and DMX OUT.
The board stands 24 mm behind the front wall: there the module's cable plug and the sockets' backs have room.

Printing (Bambu Lab P1S, 0.4 mm nozzle, Bambu Studio; the plate must take 195 mm):

* Filament: black PETG, with your PETG profile. Plate: textured PEI; on a smooth one, glue stick first (PETG
  holds too hard).
* Layer height 0.2 mm, 5 walls, 5 top and 5 bottom layers, 20 % gyroid infill. No supports and no brim: the
  round holes in the walls have a flat top that bridges.
* The labels are 0.6 mm deep. For them in white, as in the pictures (AMS): load `dmxbox5_base.stl` together
  with `dmxbox5_base_text.stl`, answer "Yes" to loading them as one object of several parts, and give the text
  part white PETG. The same for the lid. Without an AMS they stay black, cut into the surface.

The holes come out a little small when printed; they are drawn 0.1 to 0.3 mm larger. If a socket or a light
pipe is still tight, a drill or a small file by hand is enough.

The case does not conduct, so the DMX side's isolation cannot be bridged through it, and any screws will do.

## 6. Putting it together

1. Press the four heat-set inserts into the posts of the base: a soldering iron at about 240 °C, straight down
   until each one is flush, then let it cool.
2. Solder the cables to the XLR sockets (pin n to pin n) and screw the sockets into the back wall, the nuts
   inside. Screw the three panel sockets into the front wall (by the labels above them), the nuts inside.
3. Set the board on the posts, SW1 towards the slot in the side. Screw the four standoffs through its holes into
   the inserts. Plug in the cables: IN to J1, POWER to J3, OUT to J2, the module's cable to J5 and into the
   module, DMX OUT to J4, DMX IN to J8.
4. Push the three light pipes into the lid from above, put the lid on (its lip goes inside the walls) and screw
   it to the standoffs.
5. Set the box number with SW1, through the slot with a pen tip: a key pressed down adds the number printed
   next to it (1, 2, 4 … 128; go by these, not by any numbers on the switch itself). With the number n the box
   has the address 10.1.n.1 and Art-Net universe n; every box on one computer needs its own number.
6. Plug IN into a computer. A drive called RPI-RP2 appears; if not (a module may come with a program on it), hold
   the module's BOOT button (the lid off) while you plug IN in. Run `firmware\build.cmd` once (see
   DEV.md), then `firmware\flash.cmd`: it copies the firmware onto it. Later updates go the same way; flash.cmd
   then asks the box to restart into its boot loader by itself.

## 7. The service pins (J7)

Normally nothing is plugged in here (the case has to come apart for it). The names are on the board, above
the pins:

| Pin | Name | What it is for |
|---|---|---|
| 1 | GND | ground, for the pins next to it |
| 2 | RUN | joined to GND for a moment: the box restarts |
| 3 | LOG | what the firmware reports, as text: to the RX of a 3.3 V USB-serial adapter (its GND to pin 1), 250000 baud |

The USB boot loader: the module's BOOT button while you plug IN in; its RESET button restarts it.

## Power

One USB 2.0 port gives 500 mA, enough for about two boxes. A 5 V charger on POWER feeds that box and the boxes
after it, and the box then takes nothing from IN. OUT gets 5 V only while a box is plugged in there, and its 5 V
rises over a few milliseconds, so the next box does not pull this one's 5 V down for a moment. USB allows five
hubs in a row: at most five boxes in one chain, fewer if the computer's port already sits behind a hub of its own.

Each box's hub tells the computer that it has a supply of its own, with a charger or without: a hub that says it lives
off the cable may not hang behind another one, and Windows would refuse the second box. So the computer does not count
what the boxes take, and it does not warn: a third box without a charger may start and drop out again. Give a chain of
three or more a charger, on the first box.

## Not built yet

This is the first revision: nothing of it has been built or measured. The board passes KiCad's electrical and
design rule checks, and its nets match the schematic. Two things only a built box will tell: USB 2.0 runs at its
high speed (480 Mbit/s) between the computer and the hubs, here over the panel cables' loose wires, which is
outside what USB asks of a cable; if a box drops off the computer now and then, shorter cables or the D+ and
D− wires twisted together help. (On the board itself D+ and D− of IN and of OUT run side by side, about 90 Ω, over
whole ground.) And the panel cables' plugs: their order of wires is checked by hand (section 4). To try with the first
boxes too: two and three in a row without a charger, on Windows and on a Raspberry Pi.
