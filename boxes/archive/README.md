# Archive

Nothing in here is needed for the boxes of [boxes/](../README.md): box 0 and box 5.

## Boxes 1 to 4 (until 2026-12-23)

Drawn from 2026-11-12 to 2026-12-22, none was built. On 2026-12-22 the owner chose box 5 instead: a Waveshare
RP2040-Plus, soldered by hand, DMX IN and the chain of boxes, one firmware, no MIDI. Each folder is as it was on
2026-12-23: its README and BOM.md, its board, drawings, cases and pictures. Their texts still name the folders of
before (`boxes/box4/` and the like); their scripts run from here (each `box.py` finds `boxes/scripts`), and box 1's
firmware is in `firmware/archive/pic32-box1` ([its README](../../firmware/archive/pic32-box1/README.md)).

| Box | What it was |
|---|---|
| [box1](box1/README.md) | A PIC32MX270F256B in a DIP-28 socket on box 0's board, its own USB-C socket, its own firmware written into it with a programmer. Its first design, for a perfboard (then called dmxbox 2), is in `box1/perfboard/`. |
| [box2](box2/README.md) | The small RP2040 box, soldered by JLCPCB: one USB-C socket, DMX with RDM. |
| [box3](box3/README.md) | Box 2 with a USB hub (a WCH CH334F): IN, OUT for the next box, POWER. |
| [box4](box4/README.md) | Box 3 with DMX IN and MIDI IN and OUT, in a printed case or in JLCMC's aluminium one. |

## The designs with an Ethernet port (until 2026-11-12)

The dmxbox had an Ethernet (RJ45) port until 2026-11-12. Three designs were drawn, none was built.

| Design | Model | What it was |
|---|---|---|
| First | `ethernet/3d/dmxbox.blend` | Pico, W5500 module, ISO1410, 5-pin XLR. `dmxbox_schematic.*`, `dmxbox.zip` (firmware source with the W5500 driver) and `dmxbox.uf2` (its build) belong to it. |
| Through-hole | `ethernet/3d/dmxbox_tht.blend` | Pico, ENC28J60 module on a ribbon cable, 6N137, MAX485, 3-pin XLR, DC jack. |
| W5500-EVB-Pico | `ethernet/3d/dmxbox_w5500evb.blend` | One WIZnet W5500-EVB-Pico instead of Pico and Ethernet module. |

`README.md` and `BOM.md` in `ethernet/` are the project's documents as they were on the day of the change:
they describe the through-hole design and, as a variant, the W5500-EVB-Pico one. `ethernet/firmware/` holds the
ENC28J60 driver and its PC test.
