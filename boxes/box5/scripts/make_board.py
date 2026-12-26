"""Places the parts of dmxbox 5 on its board (../dmxbox5.kicad_pcb), from KiCad's own net list of the schematic.
The placing itself is boxes/scripts/board.py; this file says where every part goes.

Run with KiCad's Python (it has pcbnew):  python make_board.py NETLIST
The net list comes from:  kicad-cli sch export netlist --format kicadsexpr -o NETLIST dmxbox5.kicad_sch
route.py routes the result; make_jlcpcb.py writes the Gerbers (the board comes bare: you solder it).

The board: 130 x 90 mm, two layers, every part soldered by hand. The left edge faces the box's front wall, with the
three USB panel sockets: their cables plug into J1 (IN), J3 (POWER) and J2 (OUT) along that edge, and J5 takes the
short cable to the module's own USB-C, which looks out of the same edge (bottom left, the module in two socket
strips). Top edge: the box-number switch, its keys at the edge. Right: the DMX side, isolated by a 2.5 mm gap that no
track, via or copper pour crosses; only the optocouplers, the DC-DC module and the 1 MOhm resistor between the
grounds bridge it. Right edge (the back wall): the pin headers of the DMX OUT and DMX IN sockets (the sockets sit in
the wall, on cables).

The hub stands level with the middle between IN and OUT, turned a quarter, so that both fast USB pairs (480 Mbit/s)
run straight to it on the top layer and end at their pins from underneath the chip, between its two rows: laid by
hand (TRACKS below), side by side, without a via, over ground that nothing cuts. J1 to J3 stand with pin 1 at the
bottom, because only so D+ and D- arrive in the order of the hub's pins. Between the two pairs: where the 5 V comes
from; below them, beside J2: the OUT switch.
"""
import sys

import box  # noqa: F401  (boxes/scripts on the path)
import board
import pcbnew
import footprintlib
from pairs import beside

W, H = 130.0, 90.0
GAP_X1, GAP_X2 = 88.06, 90.56        # the isolation gap: logic left, isolated right

# ref -> (x, y, rotation in degrees, counter-clockwise). Millimetres from the board's top left corner. A
# through-hole footprint's place is its pin 1, a surface-mount one's its middle.
PLACE = {
    # the module, turned so that its USB-C looks out of the left edge: pins 1 to 20 along y 86.5, pins 40 to 21
    # along y 68.72
    "U1": (2.66, 86.5, 90),
    # the panel sockets' cables (JST PH, pin 1 at the bottom) along the left edge, and the module's (pin 1 at the top)
    "J1": (4.0, 16.0, 90), "J3": (4.0, 33.0, 90), "J2": (4.0, 50.0, 90), "J5": (4.0, 57.0, 270),
    # static at IN and OUT ends right behind their headers, on the way to the hub
    "D8": (10.0, 11.0, 0), "D9": (10.0, 45.0, 0),
    # where the 5 V comes from, between the two pairs: IN's through Q1, POWER's through D1
    "C1": (9.0, 14.5, 0), "R10": (11.3, 18.0, 0), "Q1": (9.8, 21.6, 180), "R9": (13.2, 21.4, 0),
    "R51": (13.0, 24.8, 0), "D1": (25.2, 29.6, 180), "D10": (9.5, 35.0, 0), "C2": (9.0, 39.4, 0),
    "C3": (25.2, 43.0, 0), "C4": (25.2, 48.5, 0),
    # the OUT switch beside J2: Q3 and Q2 back to back, softly on through R42 and C37
    "Q3": (9.8, 50.2, 180), "Q2": (15.0, 50.2, 0), "C5": (9.0, 54.2, 0), "R11": (18.5, 54.2, 0),
    "C37": (9.0, 58.5, 0), "R13": (18.5, 58.5, 0), "R42": (9.0, 62.8, 0), "Q4": (19.4, 63.0, 0),
    "R12": (26.5, 62.8, 0),
    # CC of OUT: pull-ups and the lines to the module
    "R5": (36.6, 51.7, 0), "R6": (36.6, 55.6, 0), "R7": (36.6, 59.5, 0), "R8": (36.6, 63.4, 0),
    # the hub: above it its regulators' capacitors, each at its pin, on the right its pull-ups, below its crystal
    "U2": (36.0, 28.0, 90), "Y2": (33.0, 40.1, 90),
    "C39": (31.3, 21.2, 90), "C11": (34.9, 21.2, 90), "C10": (38.5, 21.2, 90), "C9": (42.1, 21.2, 90),
    "C38": (39.5, 37.0, 0), "R45": (28.0, 10.2, 0),
    "R48": (54.0, 17.9, 180), "R46": (54.0, 22.6, 180), "R47": (46.38, 26.2, 0), "R44": (54.0, 29.8, 180),
    "R43": (43.5, 33.7, 0),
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
    ("IN", 3.4, 2.4, 0.8), ("POWER", 2.9, 19.5, 0.8), ("OUT", 3.2, 36.5, 0.8), ("MODULE", 3.4, 53.5, 0.8),
    ("JST pins: 1 5V red, 2 GND black, 3 D- white,", 56.5, 46.4, 0.8),
    ("4 D+ blue, 5 CC1 green, 6 CC2 yellow", 56.5, 48.0, 0.8),
    ("A", 9.96, 27.2, 0.9),                          # D1's anode: the K below it belongs to D10
    ("USB", 61.27, 31.4, 0.8), ("DMX", 66.77, 31.4, 0.8), ("RDM", 72.27, 31.4, 0.8),
    ("DMX OUT", 123.6, 19.4, 1.0), ("1 COM", 123.4, 22.0, 0.8), ("2 D-", 123.6, 24.54, 0.8),
    ("3 D+", 123.6, 27.08, 0.8),
    ("DMX IN", 123.6, 59.4, 1.0), ("1 COM", 123.4, 62.0, 0.8), ("2 D-", 123.6, 64.54, 0.8), ("3 D+", 123.6, 67.08, 0.8),
    ("GND", 58.0, 60.4, 0.8), ("RUN", 60.54, 60.4, 0.8), ("LOG", 63.08, 60.4, 0.8),
    ("ISOLATED", 100.0, 88.6, 1.2), ("dmxbox 5", 74.0, 88.6, 1.6), ("Lunet", 84.0, 88.6, 1.0),
] + [  # the box number: under each key of SW1 what it adds, from the left
    (str(2 ** k), 42.22 + 2.54 * k, 14.6, 0.8) for k in range(8)
]
DATE = "2026-12-24"   # in the drawings' title block
TIDY_REFS = True   # a part name that touches other silkscreen moves beside its part (board.tidy_refs)
REF_AT = {  # part names away from their footprint's own place, where that is taken: x, y
    "U1": (27.0, 66.4),
    "J1": (6.4, 2.4, 0), "J3": (6.4, 19.5, 0), "J2": (6.4, 36.5, 0),
    "C39": (31.3, 13.3, 90), "C11": (34.9, 13.3, 90), "C10": (38.5, 13.3, 90), "C9": (44.5, 18.7, 90),
    "Q4": (24.45, 63.0, 90), "Q3": (9.8, 47.6, 0),
}

POWER_NETS = ("+5V", "+5V_ISO", "*/+5V_ISO", "VBUS_IN", "*/VBUS_IN", "VBUS_PWR", "*/VBUS_PWR", "VBUS_OUT",
              "*/VBUS_OUT", "OUT_S", "*/OUT_S")
SUPPLY_NETS = ("GND", "GND_ISO", "*/GND_ISO", "+3V3")
FOOTPRINTS = [footprintlib.RKK]

# ---- laid by hand, and first the two fast USB pairs, from J1 and J2 through the pads of their protection (D8, D9) to
# the hub. 0.4 mm wide and 0.17 mm apart is about 90 ohm between D+ and D- here (ground 0.25 mm beside them on the
# top layer and 1.6 mm under them; worked out by finite differences). Where D+ and D- leave the protection, the one that would come
# out shorter at the hub takes the longer way, so the two differ by 0.7 mm in all.
PAIR_WIDTH, PAIR_GAP = 0.4, 0.17
PAIR_NETS = ("*USB_IN_D+", "*USB_IN_D-", "*USB_OUT_D+", "*USB_OUT_D-")
IN_MIDDLE = [(14.43, 11.665), (15.615, 11.665), (31.0, 27.05), (39.0, 27.05)]       # between D+ (above) and D-
OUT_MIDDLE = [(14.43, 44.335), (15.615, 44.335), (31.0, 28.95), (37.1, 28.95)]


def _pair(net, middle, plus_from, minus_from, plus_to, minus_to):
    """D+ and D- of a socket: from its header and protection, side by side along MIDDLE, to the hub's pins."""
    half = (PAIR_WIDTH + PAIR_GAP) / 2
    return [(net + "+", "F.Cu", PAIR_WIDTH, plus_from + beside(middle, half) + plus_to),
            (net + "-", "F.Cu", PAIR_WIDTH, minus_from + beside(middle, -half) + minus_to)]


TRACKS = (
    _pair("USB_IN_D", IN_MIDDLE,
          [(4.0, 10.0), (8.0, 10.0), (8.05, 10.05), (13.1, 10.05)], [(4.0, 12.0), (8.0, 12.0), (8.05, 11.95)],
          [(39.0925, 26.765), (39.4925, 26.365), (39.4925, 25.4)],
          [(39.7275, 27.335), (40.1275, 26.935), (40.1275, 25.4)])
    + _pair("USB_OUT_D", OUT_MIDDLE,
            [(4.0, 44.0), (8.0, 44.0), (8.05, 44.05)], [(4.0, 46.0), (8.0, 46.0), (8.05, 45.95), (13.1, 45.95)],
            [(37.8225, 28.665), (38.2225, 29.065), (38.2225, 30.6)],
            [(37.1875, 29.235), (37.5875, 29.635), (37.5875, 30.6)])
    + [  # the protection's ground, by the shortest way to the ground under it, and its 5 V pin
        ("GND", "F.Cu", 0.5, [(8.8625, 11.0), (7.55, 11.0)]), ("GND", "F.Cu", 0.5, [(8.8625, 45.0), (7.55, 45.0)]),
        ("VBUS_IN", "F.Cu", 0.5, [(11.1375, 11.0), (12.7, 11.0)]),
        ("VBUS_OUT", "F.Cu", 0.5, [(11.1375, 45.0), (12.7, 45.0)]),
        # the way of the 5 V, wide, as a chain of boxes hangs on it: IN's from J1 through Q1 ...
        ("VBUS_IN", "F.Cu", 1.5, [(4.0, 16.0), (8.8625, 20.8625), (8.8625, 21.6)]),
        ("VBUS_IN", "F.Cu", 1.0, [(4.0, 16.0), (6.4, 16.0), (7.9, 14.5), (9.0, 14.5)]),
        ("+5V", "F.Cu", 1.2, [(10.7375, 20.65), (11.6875, 19.7), (21.607, 19.7), (25.2, 23.293), (25.2, 29.6)]),
        # ... POWER's from J3 past its suppressor D10 through D1 ...
        ("VBUS_PWR", "F.Cu", 1.5, [(4.0, 33.0), (7.5, 33.0), (9.5, 35.0), (9.96, 34.54), (9.96, 29.6)]),
        ("VBUS_PWR", "F.Cu", 1.0, [(9.5, 35.0), (9.0, 35.5), (9.0, 39.4)]),
        # ... then once under OUT's pair, on the bottom layer, to C3, and through Q2 and Q3 to J2
        ("+5V", "B.Cu", 1.5, [(25.2, 29.6), (25.2, 43.0)]),
        ("+5V", "F.Cu", 1.5, [(25.2, 43.0), (25.2, 48.5), (23.5, 50.2), (15.9375, 50.2)]),
        ("OUT_S", "F.Cu", 1.0, [(14.0625, 51.15), (13.4, 51.15), (11.5, 49.25), (10.7375, 49.25)]),
        ("OUT_S", "F.Cu", 0.4, [(14.0625, 51.15), (15.0, 52.1), (24.02, 52.1), (26.12, 54.2)]),
        ("VBUS_OUT", "F.Cu", 1.5, [(8.8625, 50.2), (4.2, 50.2), (4.0, 50.0)]),
        ("VBUS_OUT", "F.Cu", 1.0, [(8.8625, 50.2), (8.8625, 54.0625), (9.0, 54.2)]),
        # the hub's 5 V pin and its ground
        ("+5V", "F.Cu", 0.4, [(36.9525, 25.4), (36.9525, 22.95), (41.0, 22.95), (42.1, 21.85), (42.1, 21.2)]),
        ("GND", "F.Cu", 0.3, [(31.8725, 30.6), (31.8725, 31.4), (31.2, 32.0725)]),
    ])
VIAS = [
    ("GND", 7.55, 11.0, 0.6, 0.3), ("GND", 7.55, 45.0, 0.6, 0.3),
    ("VBUS_IN", 12.7, 11.0, 0.8, 0.4), ("VBUS_OUT", 12.7, 45.0, 0.8, 0.4),
    ("GND", 31.2, 32.0725, 0.6, 0.3),
    # the strip of ground between the two pairs under the hub, at its two ends
    ("GND", 27.7, 28.0, 0.6, 0.3), ("GND", 40.1, 28.7, 0.6, 0.3),
]


def _band(middle, left, right):
    """An area 1.5 mm to each side of the line MIDDLE, cut upright at x LEFT and RIGHT."""
    def cut(line):
        out = []
        for (x1, y1), (x2, y2) in zip(line, line[1:]):
            a, b = max(x1, left), min(x2, right)
            if a < b:
                out += [(x, y1 + (y2 - y1) * (x - x1) / (x2 - x1)) for x in (a, b)]
        return [p for i, p in enumerate(out) if i == 0 or p != out[i - 1]]
    return cut(beside(middle, 1.5)) + cut(beside(middle, -1.5))[::-1]


WHOLE_GROUND = [  # nothing cuts the ground of the bottom layer under the pairs, but for the 5 V at x 25.2
    ("whole ground under USB IN", _band(IN_MIDDLE, 14.6, 38.8)),
    ("whole ground under USB OUT, left", _band(OUT_MIDDLE, 14.6, 24.05)),
    ("whole ground under USB OUT, right", _band(OUT_MIDDLE, 26.35, 38.8)),
]
RULES = """(version 1)
# The two fast USB pairs (IN and OUT): KiCad's check of the board watches what make_board.py laid by hand
(rule "USB pairs: on the top layer only"
  (layer "B.Cu")
  (condition "A.hasNetclass('Pair')")
  (constraint disallow track))
(rule "USB pairs: no vias"
  (condition "A.hasNetclass('Pair')")
  (constraint disallow via))
(rule "USB pairs: D+ and D- the same length to 1 mm"
  (condition "A.hasNetclass('Pair')")
  (constraint skew (max 1mm) (within_diff_pairs)))
"""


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
