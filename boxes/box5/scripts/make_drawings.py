"""Writes the drawings of dmxbox 5 (boxes/scripts/drawings.py): ../dmxbox5_schematic.pdf, ../dmxbox5_assembly.pdf
(where every part goes) and ../dmxbox5_copper.pdf (the two copper layers).

Run with any Python 3 once KiCad is installed:  python make_drawings.py
"""
import sys

import box  # noqa: F401  (boxes/scripts on the path)
import drawings

if __name__ == "__main__":
    # 1.2 : 1, not 1.5 : 1 as for box 0: at 1.5 the 130 x 90 mm board runs into the title block of the A4 sheet
    sys.exit(drawings.main(scale="1.2"))
