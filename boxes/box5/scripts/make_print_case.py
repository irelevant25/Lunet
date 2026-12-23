"""Makes the 3D-printed case of dmxbox 5 (PETG): a base and a lid, ready for the slicer, in ../case_print/
(boxes/scripts/printcase.py makes them; case_layout.Printed has the sizes).

Run with CadQuery, for example through uv:
    uv run --no-project --python 3.13 --with cadquery python make_print_case.py

Three round holes in the front wall for the USB-C panel sockets (IN, POWER, OUT), a slot in the side wall in front
of SW1's keys, DMX OUT and DMX IN in the back wall behind the board, three light pipes in the lid over the LEDs.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import box  # noqa: E402,F401  (boxes/scripts on the path)
import case_layout as cl  # noqa: E402
import printcase  # noqa: E402
from case_layout import Printed as P  # noqa: E402

_, _, PLACE = cl.board_layout()

SPEC = {
    # the panel sockets are not on the board: each as the point of the board's USB edge that lies at its x
    "usb": [(name, (0.0, P.EDGE_X - x)) for name, x in cl.PANEL_XS.items()],
    "usb_d": cl.PANEL_D,
    "usb_height": cl.PANEL_Y - P.BOARD_TOP,
    "key_xs": [PLACE["SW1"][0] - 17.78 + 2.54 * k for k in range(8)],   # the keys from the left: pin 8's first
    "key_height": cl.KEY_HEIGHT,
    "leds": [("USB", cl.LEDS["D4"]), ("DMX", cl.LEDS["D5"]), ("RDM", cl.LEDS["D6"])],
    "back": [("xlr", P.XLR_X, "DMX OUT"), ("xlr_male", P.XLR_IN_X, "DMX IN")],
    "name": (-10.0, 125.0),
}

if __name__ == "__main__":
    printcase.main(SPEC)
