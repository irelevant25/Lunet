"""Writes the KiCad schematic of dmxbox 5 from circuit.py: a title sheet (../dmxbox5.kicad_sch) and four A3 sheets
(USB, power and hub; the module with the LEDs, the box number and the service pins; DMX OUT; DMX IN). The drawing
itself is boxes/scripts/schematic.py; this file places the parts: the power and the hub where box 4's schematic has
them, the module and DMX OUT where box 0's has them, DMX IN where box 4's has it.

Run it with any Python 3.10 or later:  python make_schematic.py
"""
import sys

import box  # noqa: F401  (boxes/scripts on the path)
import schematic

ROOT_UUID = "3e9b7a52-1c4d-4f0e-8b6a-9d2f5e7c1a05"
DATE = "2026-12-24"
ROOT_TITLE = "dmxbox 5: RP2040-Plus, DMX OUT and IN, USB hub"
ROOT_LINES = [
    "dmxbox 5: a USB network adapter for the Lunet desk (and any Art-Net program) with one DMX output with RDM, one",
    "DMX input, and a USB hub so that boxes can be chained: computer -> box 1 -> box 2 -> ... Every part is soldered",
    "by hand, through-hole where there is one.",
    "",
    "The Waveshare RP2040-Plus sits in two socket strips and takes a short cable with a USB-C plug from J5. The USB",
    "sockets IN, OUT and POWER are panel sockets in the box wall on cables to J1, J2 and J3; you make the cables",
    "from J4 and J8 to the XLR sockets.",
]

SHEETS = [  # key, title, file, page
    ("power", "USB, power and hub", "dmxbox5_power.kicad_sch", "2"),
    ("module", "RP2040-Plus, LEDs, box number", "dmxbox5_module.kicad_sch", "3"),
    ("dmx", "DMX OUT with RDM", "dmxbox5_dmx.kicad_sch", "4"),
    ("input", "DMX IN", "dmxbox5_dmx_in.kicad_sch", "5"),
]

# ref -> (sheet, x, y, rotation): millimetres on an A3 sheet, y down, rotation counter-clockwise
PLACE = {
    # ---- USB panel sockets, power and hub
    "J1": ("power", 35.56, 58.42, 270), "C1": ("power", 63.5, 58.42, 0),
    "J2": ("power", 109.22, 58.42, 270), "R5": ("power", 139.7, 45.72, 0), "R6": ("power", 149.86, 45.72, 0),
    "R7": ("power", 139.7, 73.66, 0), "R8": ("power", 149.86, 73.66, 0), "C5": ("power", 165.1, 58.42, 0),
    "J3": ("power", 193.04, 58.42, 270), "C2": ("power", 220.98, 58.42, 0),
    "Q1": ("power", 50.8, 124.46, 90), "R9": ("power", 33.02, 142.24, 90), "R10": ("power", 66.04, 142.24, 0),
    "R51": ("power", 91.44, 142.24, 0),
    "D1": ("power", 91.44, 121.92, 180), "C3": ("power", 109.22, 129.54, 0), "C4": ("power", 119.38, 129.54, 0),
    "Q2": ("power", 142.24, 124.46, 90), "Q3": ("power", 175.26, 119.38, 270), "R11": ("power", 160.02, 139.7, 0),
    "R42": ("power", 160.02, 162.56, 0), "Q4": ("power", 149.86, 177.8, 0), "R12": ("power", 129.54, 182.88, 0),
    "R13": ("power", 195.58, 139.7, 0), "C37": ("power", 213.36, 139.7, 0),
    "U2": ("power", 327.66, 96.52, 0), "Y2": ("power", 276.86, 132.08, 0),
    "C9": ("power", 358.14, 40.64, 0), "C10": ("power", 368.3, 40.64, 0), "C11": ("power", 378.46, 40.64, 0),
    "C38": ("power", 388.62, 40.64, 0), "C39": ("power", 398.78, 40.64, 0),
    "R43": ("power", 274.32, 157.48, 0), "R44": ("power", 261.62, 45.72, 0), "R45": ("power", 271.78, 45.72, 0),
    "R46": ("power", 355.6, 147.32, 0), "R47": ("power", 368.3, 162.56, 0),
    "R48": ("power", 381.0, 147.32, 0),
    # against static: the sockets' data and 5 V
    "D8": ("power", 55.88, 246.38, 0), "D9": ("power", 124.46, 246.38, 0), "D10": ("power", 198.12, 246.38, 0),
    # ---- the module, LEDs, box number, service pins (box 0's places)
    "U1": ("module", 190.5, 142.24, 0),
    "J5": ("module", 86.36, 175.26, 0),
    "J7": ("module", 86.36, 218.44, 180),
    "R21": ("module", 289.56, 172.72, 90), "D4": ("module", 299.72, 172.72, 180),
    "R22": ("module", 289.56, 185.42, 90), "D5": ("module", 299.72, 185.42, 180),
    "R23": ("module", 289.56, 198.12, 90), "D6": ("module", 299.72, 198.12, 180),
    "SW1": ("module", 309.88, 116.84, 0),
    # ---- DMX OUT with RDM (box 0's places; box 4's protection)
    "U5": ("dmx", 71.12, 55.88, 0), "C26": ("dmx", 40.64, 68.58, 0),
    "C29": ("dmx", 106.68, 68.58, 0), "R33": ("dmx", 116.84, 68.58, 0),
    "R50": ("dmx", 71.12, 116.84, 90),
    "U6": ("dmx", 172.72, 50.8, 0), "R24": ("dmx", 152.4, 48.26, 90), "R25": ("dmx", 213.36, 43.18, 0),
    "C30": ("dmx", 190.5, 29.21, 0),
    "U7": ("dmx", 172.72, 99.06, 0), "R26": ("dmx", 152.4, 96.52, 90), "R27": ("dmx", 213.36, 91.44, 0),
    "C31": ("dmx", 190.5, 76.2, 0),
    "U8": ("dmx", 172.72, 147.32, 0), "R28": ("dmx", 152.4, 144.78, 90), "R29": ("dmx", 213.36, 139.7, 0),
    "C32": ("dmx", 190.5, 124.46, 0),
    "U9": ("dmx", 269.24, 93.98, 0), "C33": ("dmx", 292.1, 73.66, 0),
    "R30": ("dmx", 309.88, 78.74, 0), "R31": ("dmx", 322.58, 101.6, 0), "R32": ("dmx", 335.28, 124.46, 0),
    "D2": ("dmx", 320.04, 147.32, 0), "J4": ("dmx", 388.62, 101.6, 0),
    "H1": ("dmx", 330.2, 220.98, 0), "H2": ("dmx", 342.9, 220.98, 0), "H3": ("dmx", 355.6, 220.98, 0),
    "H4": ("dmx", 368.3, 220.98, 0),
    # ---- DMX IN (box 4's places)
    "U12": ("input", 172.72, 101.6, 0), "R37": ("input", 152.4, 99.06, 90), "R38": ("input", 203.2, 93.98, 0),
    "C36": ("input", 190.5, 78.74, 0),
    "U11": ("input", 269.24, 101.6, 0), "C35": ("input", 294.64, 81.28, 0),
    "R39": ("input", 309.88, 86.36, 0), "R40": ("input", 322.58, 109.22, 0), "R41": ("input", 335.28, 132.08, 0),
    "D7": ("input", 320.04, 154.94, 0), "J8": ("input", 388.62, 109.22, 0),
}

# The DC-DC module's pins on its symbol (x, y with y up, angle): input left, output right
DCDC_AT = {"1": (-15.24, 5.08, 0), "2": (-15.24, -5.08, 0), "7": (15.24, 5.08, 180), "5": (15.24, -5.08, 180)}

BLOCKS = {
    "power": [("Panel sockets on cables: IN (computer or box before), OUT (next box), POWER (optional charger)",
               15.24, 22.86, 236.22, 96.52),
              ("Where the 5 V comes from: POWER before IN; OUT switched on by the RP2040, softly", 15.24, 101.6,
               236.22, 195.58),
              ("USB hub (FE1.1s): port 1 OUT, port 2 the module, ports 3 and 4 free", 241.3, 22.86, 406.4, 182.88),
              ("Power flags", 241.3, 187.96, 406.4, 215.9),
              ("Against static: IN's data and 5 V, OUT's data and 5 V, POWER's 5 V", 15.24, 223.52, 236.22, 269.24)],
    "module": [("Waveshare RP2040-Plus (in two socket strips)", 124.46, 86.36, 271.78, 200.66),
               ("USB to the module: a short cable with a USB-C plug", 50.8, 152.4, 121.92, 198.12),
               ("Service pins", 50.8, 200.66, 121.92, 238.76),
               ("LEDs", 274.32, 160.02, 330.2, 210.82),
               ("Box number", 274.32, 91.44, 345.44, 152.4)],
    "dmx": [("Isolated 5 V", 15.24, 27.94, 129.54, 88.9),
            ("Between the grounds: 1 MOhm, high voltage", 15.24, 99.06, 129.54, 134.62),
            ("Optocouplers: send, direction, receive", 132.08, 12.7, 228.6, 165.1),
            ("RS-485 driver, RDM line bias, protection; DMX OUT (XLR in the wall: pad n = XLR pin n)", 231.14, 50.8,
             406.4, 165.1),
            ("Holes for M3 screws", 320.04, 205.74, 375.92, 233.68),
            ("Power flag", 22.86, 144.78, 124.46, 167.64)],
    "input": [("Optocoupler: DMX IN to the RP2040 (GPIO 16)", 127.0, 58.42, 228.6, 129.54),
              ("RS-485 receiver, line bias and end, protection; DMX IN (XLR male in the wall: pad n = XLR pin n)",
               231.14, 58.42, 406.4, 172.72)],
}

NOTES = {
    "power": [(17.78, 200.66, "IN's and POWER's panel cables have 5.1k on CC1 and CC2 inside: the box asks for 5 V. "
                              "OUT's cable has plain CC wires: R5 and R6 offer 5 V,"),
              (17.78, 205.74, "and the RP2040 switches OUT on only when it sees a box on CC1 or CC2 (R7, R8). Q1 lets "
                              "IN's 5 V through unless a charger is on POWER; D1 lets POWER's through; R51 takes what leaks back."),
              (17.78, 210.82, "Q2 and Q3 back to back: no current comes back from OUT. R42 and C37 switch OUT on "
                              "softly: its 5 V rises in about 3 ms."),
              (17.78, 215.9, "The hub has its own 3.3 V and 1.8 V regulators, its crystal's load capacitors and "
                             "its pull-ups. VBUSM tells it a computer is there; BUSJ is high: it says it has "
                             "its own power.")],
    "module": [(17.78, 248.92, "SW1: switch k down adds 2^(k-1) to the box number n. Box n is 10.1.n.1 and Art-Net "
                               "universe n."),
               (17.78, 254.0, "The module's BOOT button while plugging in starts its USB boot loader; J7 RUN to GND "
                              "restarts it. The module measures VSYS itself (GPIO 29).")],
    "dmx": [(134.62, 172.72, "GND_ISO and +5V_ISO are the isolated side: no copper joins them to GND or +5V, but "
                             "R50 (1 MOhm): static drains instead of jumping the gap."),
            (134.62, 177.8, "U5: Recom RKK-0505S/H; pins 3, 4 and 6 do not exist. R33 keeps its output near 5 V "
                            "while the lines rest.")],
    "input": [(129.54, 185.42, "DMX IN shares the isolated side of DMX OUT: GND_ISO and +5V_ISO (U5 on the DMX "
                               "sheet)."),
              (129.54, 190.5, "U11 only listens: its DE and /RE are low. R39 to R41 bias and end the console's "
                              "line, so an open socket reads as a resting line.")],
}

# GND needs none: the module's GND pins drive it (the Pico symbol's are power outputs)
FLAGS = {"power": [("+5V", 332.74, 203.2)], "dmx": [("GND_ISO", 50.8, 154.94)]}

# Reference and value texts placed by hand: ref -> ((dx, dy, justify), (dx, dy, justify))
TEXT_AT = {"U6": ((-4.06, -8.89, None), (3.81, 8.89, "left")), "U7": ((-4.06, -8.89, None), (3.81, 8.89, "left")),
           # the JST headers, turned: their names beside them, clear of the pins above and below
           "J1": ((5.08, 0.0, "left"), (5.08, 2.54, "left")), "J2": ((5.08, 0.0, "left"), (5.08, 2.54, "left")),
           "J3": ((5.08, 0.0, "left"), (5.08, 2.54, "left")),
           "U8": ((-4.06, -8.89, None), (3.81, 8.89, "left")),
           "U12": ((-4.06, -8.89, None), (3.81, 8.89, "left"))}

# Longer wires where a flag (a global label) would cover the name on the pin below it: pin -> length, mm
STUBS = {"U1.1": 12.7, "U6.7": 10.16, "U7.7": 15.24, "J4.1": 10.16, "J8.1": 12.7}

# Pins joined by one straight wire instead of names (each chain lies on one line, in order)
DIRECT = [
    ("R21.2", "D4.2"), ("R22.2", "D5.2"), ("R23.2", "D6.2"),
    ("R24.2", "U6.2"), ("R26.2", "U7.2"), ("R28.2", "U8.2"), ("R37.2", "U12.2"),
]


if __name__ == "__main__":
    sys.exit(schematic.main(sys.modules[__name__]))
