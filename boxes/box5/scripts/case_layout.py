"""Where dmxbox 5's board sits in its printed case, shared by make_print_case.py (the case) and make_3d.py (the
pictures). Plain Python, so Blender can use it too.

The board (130 x 90 mm) lies along the case: its USB edge (x = 0: the JST headers of the panel sockets, the
module's USB-C) toward the front wall, DMX OUT and DMX IN in the back wall behind it. The three USB-C sockets are
panel sockets on cables, so they sit in the front wall where they fit, each before its header; between the front
wall and the board there is room for the plug of the module's short cable and for the sockets' backs.
"""
import box  # noqa: F401  (boxes/scripts on the path)
from placement import board_layout  # noqa: F401  (W, H and PLACE of make_board.py)

FRONT_ROOM = 24.0                  # from the front wall to the board's USB edge: a straight USB-C plug in the
                                   # module (about 18 mm before its socket) and the bend of its cable
MODULE_USB_HEIGHT = 13.6           # the middle of the module's USB-C above the board: 8.5 mm socket strips, 2.5 mm
                                   # of its pin headers' plastic, its 1 mm board, half of the 3.2 mm socket
KEY_HEIGHT = 9.3                   # the middle of SW1's keys above the board (box 0's switch, placed as there)
LED_TOP = 8.3                      # the 3 mm LEDs' tops above the board: the light pipes start above them
LEDS = {"D4": (61.27, 18.0), "D5": (66.77, 18.0), "D6": (72.27, 18.0)}   # the LEDs' middles on the board (their
                                                                       # places are their first legs)
PANEL_D = 12.4                     # the panel sockets' holes: 11 to 13.5 mm (printed holes come out a little small)
PANEL_Y = 16.0                     # their middles above the floor: the nuts (about 14 mm) inside stay off the floor
PANEL_XS = {"IN/PC": 33.0, "POWER": 14.0, "OUT": -5.0}   # the label over each socket, and where it is across the
                                                          # front wall (+x the SW1 side), each before its header:
                                                          # the middle of J1 at x 34, J3's at 17, J2's at 0. IN/PC:
                                                          # the computer goes there (the owner's word, 2026-12-23)


class Printed:
    """The case printed in PETG: a base, open at the top, and a lid. x across (+x the SW1 side), y up, z along the
    box; y = 0 is the base's inner floor and z = 0 the front wall's inner face. The board stands on four posts of
    the floor (M3 heat-set inserts in them) and is held by four M3 standoffs (male-female, 25 mm) through its
    holes, on which the lid is screwed. The XLR sockets of the back wall sit behind the board."""
    INNER_W, INNER_L, INNER_H = 91.0, 189.0, 31.6     # inside the base; the lid's underside at INNER_H
    WALL, BACK_WALL, FLOOR_T, LID_T = 2.2, 3.0, 2.0, 2.4
    CORNER_R = 3.0                     # the outer vertical edges
    POST_H, POST_D, INSERT_D, INSERT_DEPTH = 5.0, 8.0, 4.0, 6.0   # M3 x 5.7 heat-set inserts (4.6 mm wide)
    STANDOFF = 25.0                    # from the board's top to the lid's underside
    EDGE_X = INNER_W / 2 - 0.4         # the board's SW1 edge, 0.4 mm from the side wall
    EDGE_Z = FRONT_ROOM                # its USB edge
    BOARD_BOTTOM = POST_H
    BOARD_TOP = POST_H + 1.6
    # the back wall, 35 mm behind the board as on boxes 0 and 4: DMX OUT behind J4 (board y 22), DMX IN behind J8
    # (board y 62), so that their wires are short
    SOCKET_Y = 14.8
    XLR_X = EDGE_X - 22.0
    XLR_IN_X = EDGE_X - 62.0


def to_case(xb, yb):
    """A point of the board (mm from its top left corner, as in make_board.py) in the case: (x, z)."""
    return Printed.EDGE_X - yb, Printed.EDGE_Z + xb
