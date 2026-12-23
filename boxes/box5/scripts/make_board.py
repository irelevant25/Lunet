"""Places the parts of dmxbox 5 on its board (../dmxbox5.kicad_pcb), from KiCad's own net list of the schematic.
The placing itself is boxes/scripts/board.py; this file says where every part goes.

Run with KiCad's Python (it has pcbnew):  python make_board.py NETLIST
The net list comes from:  kicad-cli sch export netlist --format kicadsexpr -o NETLIST dmxbox5.kicad_sch
route.py routes the result; make_jlcpcb.py writes the Gerbers (the board comes bare: you solder it).

The board: 130 x 90 mm, two layers, every part soldered by hand. The left edge faces the box's front wall, with the
three USB panel sockets: their cables plug into J1 (IN), J3 (POWER) and J2 (OUT) along that edge, and J5 takes the
short cable to the module's own USB-C, which looks out of the same edge (bottom left, the module in two socket
strips). Top edge: the box-number switch, its keys at the edge. Middle: where the 5 V comes from, the OUT switch, the
hub. Right: the DMX side, isolated by a 2.5 mm gap that no track, via or copper pour crosses; only the optocouplers,
the DC-DC module and the 1 MOhm resistor between the grounds bridge it. Right edge (the back wall): the pin headers
of the DMX OUT and DMX IN sockets (the sockets sit in the wall, on cables).
"""
import sys

import box  # noqa: F401  (boxes/scripts on the path)
import board
import pcbnew
import footprintlib

W, H = 130.0, 90.0
GAP_X1, GAP_X2 = 88.06, 90.56        # the isolation gap: logic left, isolated right

# ref -> (x, y, rotation in degrees, counter-clockwise). Millimetres from the board's top left corner. A
# through-hole footprint's place is its pin 1, a surface-mount one's its middle.
PLACE = {
    # the module, turned so that its USB-C looks out of the left edge: pins 1 to 20 along y 86.5, pins 40 to 21
    # along y 68.72
    "U1": (2.66, 86.5, 90),
    # the panel sockets' cables (JST PH, pin 1 at the top) along the left edge, and the module's
    "J1": (4.0, 6.0, 270), "J3": (4.0, 23.0, 270), "J2": (4.0, 40.0, 270), "J5": (4.0, 57.0, 270),
    # where the 5 V comes from: IN through Q1, POWER through D1
    "C1": (9.5, 4.0, 0), "Q1": (12.0, 9.0, 0), "R9": (9.5, 13.5, 0), "R10": (9.5, 17.5, 0),
    "C2": (9.5, 21.5, 0), "D1": (9.5, 27.0, 0),
    "C3": (22.5, 8.5, 0), "C4": (20.0, 15.0, 0),
    # the OUT switch beside J2: Q2 and Q3 back to back, softly on through R42 and C37
    "Q2": (11.5, 36.5, 0), "Q3": (11.5, 42.0, 0), "R11": (16.0, 36.0, 0), "R42": (16.0, 40.0, 0),
    "C37": (16.0, 44.0, 0), "Q4": (17.0, 49.0, 0), "R12": (24.0, 53.0, 0), "R13": (9.0, 57.5, 0),
    "C5": (9.0, 53.5, 0),
    # CC of OUT: pull-ups and the lines to the module
    "R5": (29.0, 38.5, 90), "R6": (32.0, 38.5, 90), "R7": (29.0, 48.5, 90), "R8": (32.0, 48.5, 90),
    # the hub, its crystal, its regulators' capacitors and its pull-ups
    "U2": (42.0, 28.0, 0), "Y2": (29.0, 19.5, 0),
    "C9": (48.0, 26.0, 90), "C10": (51.0, 26.0, 90), "C11": (35.5, 37.0, 90), "C38": (54.0, 26.0, 90),
    "C39": (57.0, 26.0, 90),
    "R43": (35.0, 42.5, 0), "R44": (48.0, 30.5, 0), "R45": (48.0, 34.0, 0),
    "R46": (48.0, 37.5, 0), "R47": (48.0, 41.0, 0), "R48": (48.0, 44.5, 0), "R49": (48.0, 48.0, 0),
    # box number: piano switch at the top edge, keys out; pin 1 at the right
    "SW1": (60.0, 3.75, 270),
    # LEDs under 3 mm light pipes in the case's top; their resistors below them
    "D4": (60.0, 18.0, 0), "D5": (65.5, 18.0, 0), "D6": (71.0, 18.0, 0),
    "R21": (61.27, 22.0, 270), "R22": (66.77, 22.0, 270), "R23": (72.27, 22.0, 270),
    # the service pins
    "J7": (58.0, 58.0, 90),
    # DMX: the logic side of the optocouplers, which stand across the gap (U8 and U12 turned: their LED is on the DMX
    # side); box 0's places, 24 mm further right
    "R24": (74.5, 7.04, 0), "R26": (74.5, 33.04, 0), "R29": (74.5, 37.04, 0), "C32": (76.0, 41.3, 0),
    "U6": (85.5, 4.5, 0), "U7": (85.5, 18.5, 0), "U8": (93.12, 40.12, 180),
    "U5": (82.96, 48.5, 0), "C26": (73.5, 51.5, 0),
    "R38": (74.5, 58.0, 0), "C36": (76.0, 62.0, 0), "U12": (93.12, 66.0, 180),
    # the 1 MOhm between the grounds, across the gap
    "R50": (80.0, 78.0, 0),
    # DMX OUT: the isolated side
    "C30": (96.0, 5.0, 0), "R25": (96.0, 9.58, 0), "C31": (96.0, 19.0, 0), "R27": (96.0, 23.58, 0),
    "R28": (96.0, 37.58, 0),
    "U9": (111.0, 14.0, 0), "C33": (106.0, 6.0, 0),
    "R32": (105.5, 27.0, 270), "R30": (109.5, 27.0, 270), "R31": (113.5, 27.0, 270),
    "D2": (110.0, 38.0, 0),
    "C29": (104.0, 52.5, 0), "R33": (111.0, 49.0, 270),
    "J4": (127.0, 22.0, 0),
    # DMX IN: the isolated side
    "R37": (96.5, 61.5, 0), "U11": (111.0, 66.0, 0), "C35": (107.0, 60.0, 0),
    "R39": (104.5, 72.5, 270), "R40": (108.5, 72.5, 270), "R41": (112.5, 72.5, 270),
    "D7": (110.0, 85.0, 0),
    "J8": (127.0, 62.0, 0),
    # holes
    "H1": (33.0, 5.0, 0), "H2": (126.0, 4.5, 0), "H3": (62.0, 84.5, 0), "H4": (126.0, 85.5, 0),
}

EP_VIAS = []

SILK = [  # (text, x, y, size): labels on the board
    ("IN", 4.0, 2.2, 0.9), ("POWER", 4.0, 19.4, 0.8), ("OUT", 4.0, 36.4, 0.8), ("MODULE", 4.6, 53.4, 0.8),
    ("JST pins: 1 5V red, 2 GND black, 3 D- white,", 31.0, 61.6, 0.8),
    ("4 D+ blue, 5 CC1 green, 6 CC2 yellow", 31.0, 63.2, 0.8),
    ("USB", 61.27, 31.4, 0.8), ("DMX", 66.77, 31.4, 0.8), ("RDM", 72.27, 31.4, 0.8),
    ("DMX OUT", 123.6, 19.4, 1.0), ("1 COM", 123.4, 22.0, 0.8), ("2 D-", 123.6, 24.54, 0.8),
    ("3 D+", 123.6, 27.08, 0.8),
    ("DMX IN", 123.6, 59.4, 1.0), ("1 COM", 123.4, 62.0, 0.8), ("2 D-", 123.6, 64.54, 0.8), ("3 D+", 123.6, 67.08, 0.8),
    ("GND", 58.0, 60.4, 0.8), ("RUN", 60.54, 60.4, 0.8), ("LOG", 63.08, 60.4, 0.8),
    ("ISOLATED", 100.0, 88.6, 1.2), ("dmxbox 5", 74.0, 88.6, 1.6), ("Lunet", 84.0, 88.6, 1.0),
] + [  # the box number: under each key of SW1 what it adds, from the left
    (str(2 ** k), 42.22 + 2.54 * k, 14.6, 0.8) for k in range(8)
]
DATE = "2026-12-23"   # in the drawings' title block
TIDY_REFS = True   # a part name that touches other silkscreen moves beside its part (board.tidy_refs)
REF_AT = {  # part names away from their footprint's own place, where that is taken: x, y
    "U1": (27.0, 66.4),
}

POWER_NETS = ("+5V", "+5V_ISO", "*/+5V_ISO", "VBUS_IN", "*/VBUS_IN", "VBUS_PWR", "*/VBUS_PWR", "VBUS_OUT",
              "*/VBUS_OUT", "OUT_S", "*/OUT_S")
SUPPLY_NETS = ("GND", "GND_ISO", "*/GND_ISO", "+3V3")
FOOTPRINTS = [footprintlib.RKK]


def named(ref):
    """Whether the board prints the part's name: every part, as you solder them by hand (not the holes)."""
    return not ref.startswith("H")


def set_models(fp, ref):
    """3D models for the pictures: the two 8.5 mm socket strips (KiCad's first model of the Pico's footprint) and
    the module with its soldered pin headers (the second) standing on them; KiCad shows the Pico H otherwise."""
    if ref == "U1":
        models = fp.Models()
        for i in range(len(models)):
            models[i].m_Show = i in (0, 1)
        offset = models[1].m_Offset
        models[1].m_Offset = pcbnew.VECTOR3D(offset.x, offset.y, 8.5)


if __name__ == "__main__":
    sys.exit(board.main(sys.modules[__name__], sys.argv[1]))
