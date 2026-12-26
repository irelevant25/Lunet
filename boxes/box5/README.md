# Box 5: dmxbox 5, the box for the stage

One DMX output with RDM, one DMX input (a console plays the desk), a USB hub with IN, OUT for the next box and
POWER, and the box-number switch. A Waveshare RP2040-Plus in socket strips does the work; no MIDI. Every part is
soldered by hand on a bare board from JLCPCB, and the three USB-C sockets are panel sockets on cables in the front
wall of a printed case. Drawn 2026-12-23, changed 2026-12-24, not built yet. It takes over from boxes 1 to 4 (now in
[../archive/](../archive/README.md)).

| File or folder | What |
|---|---|
| [BOM.md](BOM.md) | What to order and buy, soldering, the cables, the case and putting the box together |
| `jlcpcb/` | The Gerber ZIP for JLCPCB (the board only) |
| `dmxbox5_schematic.pdf`, `dmxbox5_assembly.pdf`, `dmxbox5_copper.pdf` | The drawings |
| `case_print/` | The case printed in black PETG: STL files for the slicer, and a STEP file of both parts |
| `3d/` | The Blender model and the pictures |
| `firmware/` | `box.h` and `dmxbox5.h` make the shared RP2040 firmware box 5's; `build.cmd` builds `dmxbox5.uf2`, `flash.cmd` puts it onto a box |
| `dmxbox5.kicad_*`, `dmxbox5.pretty/` | The KiCad project, made by the scripts |
| `scripts/` | Make the board, the drawings, the pictures and the case from `circuit.py`, with the scripts all boxes share (`boxes/scripts`) |
