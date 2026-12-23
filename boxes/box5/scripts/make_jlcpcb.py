"""Writes what JLCPCB needs to make dmxbox 5's bare board, into ../jlcpcb/ (boxes/scripts/jlcpcb.py): the Gerber
ZIP. Every part is soldered by hand, so there is no BOM or placement file for JLCPCB's assembly.

Run with KiCad's Python:  python make_jlcpcb.py
"""
import sys

import box  # noqa: F401  (boxes/scripts on the path)
import jlcpcb

if __name__ == "__main__":
    sys.exit(jlcpcb.main())
