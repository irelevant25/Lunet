"""Builds the 3D model of dmxbox 5 in Blender and renders its pictures into ../3d/: the board, and the board in its
printed case once make_print_case.py has made it. What all boxes share is boxes/scripts/render3d.py.

Run inside Blender (5.x), for example from Blender's text editor or with
    blender --background --python make_3d.py -- GLB
where GLB is the board exported by KiCad:
    kicad-cli pcb export glb --subst-models --include-tracks --include-pads --include-zones
                             --include-silkscreen --include-soldermask -o dmxbox5_board.glb dmxbox5.kicad_pcb

KiCad's models: the Raspberry Pi Pico on its socket strips stands in for the RP2040-Plus (the same size and pins;
the RP2040-Plus has a USB-C socket where the Pico has its micro-USB), the switch, the sockets of the chips (the
chips are not drawn) and the rest. Made by hand: the DC-DC module, the USB-C panel sockets of the front wall and
the plug of the module's short cable. The cables are left out.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)                     # box.py, case_layout.py
import box  # noqa: E402,F401  (boxes/scripts on the path)
import render3d as r  # noqa: E402
from placement import board_layout  # noqa: E402
from render3d import S, TOP, collection  # noqa: E402

W_MM, H_MM, PLACE = board_layout()
r.use(W_MM, H_MM)
W, H, CENTER = r.W, r.H, r.CENTER

VIEWS = {  # file name -> (camera location, target, orthographic scale or None)
    "dmxbox5_angle": ((0.21, -0.25, 0.155), CENTER, None),
    "dmxbox5_top": ((W / 2, -H / 2, 0.3), (W / 2, -H / 2, 0.0), 0.166),
    "dmxbox5_usb_side": ((-0.16, -0.10, 0.10), (0.03, -0.048, 0.008), None),
    "dmxbox5_dmx_side": ((0.34, -0.025, 0.10), (0.10, -0.045, 0.006), None),
}
PRINT_VIEWS = {  # file name -> (camera location, target)
    "dmxbox5_print_front": ((-0.19, 0.15, 0.19), (0.07, -0.045, 0.003)),
    "dmxbox5_print_back": ((0.37, -0.27, 0.13), (0.10, -0.050, 0.008)),
    "dmxbox5_print_open": ((-0.07, 0.13, 0.24), (0.085, -0.047, 0.000)),
}


def module_plug(coll, cl):
    """The USB-C plug of J5's short cable in the module's socket: an overmould 12 x 6.5 mm, 16 mm long, before the
    module's edge (the RP2040-Plus's USB-C ends about 0.5 mm from the board's edge)."""
    dark = r.material("Cable plug", (0.02, 0.02, 0.022), 0.0, 0.45)
    x0, y = 0.5, PLACE["U1"][1] - 17.78 / 2
    z = TOP + cl.MODULE_USB_HEIGHT * S
    r.box(coll, "Module USB plug", (x0 - 16.0) * S, x0 * S, -(y + 6.0) * S, -(y - 6.0) * S, z - 3.25 * S,
          z + 3.25 * S, dark)


def panel_sockets(coll, cl, P):
    """The three USB-C panel sockets of the front wall (no drawing of them: a 14 mm collar outside with the socket's
    mouth in it; inside the threaded body and the hexagonal nut)."""
    nickel = r.material("Nickel", (0.75, 0.75, 0.73), 1.0, 0.28)
    dark = r.material("Socket insert", (0.03, 0.03, 0.03), 0.0, 0.5)
    m = r.print_matrix(P)

    def at(x, y, z):
        return tuple(m @ r.Vector((x, y, z)))

    outside, inside = at(0, 0, -P.WALL)[0], at(0, 0, 0)[0]
    for name, cx in cl.PANEL_XS.items():
        _, sy, sz = at(cx, cl.PANEL_Y, 0)
        r.cylinder(coll, f"{name} collar", sy, sz, outside - 2.0 * S, outside, 7.0 * S, nickel, axis="X")
        r.box(coll, f"{name} mouth", outside - 2.05 * S, outside - 0.8 * S, sy - 4.2 * S, sy + 4.2 * S,
              sz - 1.3 * S, sz + 1.3 * S, dark)
        r.cylinder(coll, f"{name} body", sy, sz, inside, inside + 12.0 * S, 6.0 * S, nickel, axis="X")
        r.cylinder(coll, f"{name} nut", sy, sz, inside, inside + 2.5 * S, 8.0 * S, nickel, axis="X", vertices=6)


def main(glb, save=True):
    import case_layout as cl
    P = cl.Printed
    r.import_board(glb)
    hand = collection("Hand-made parts")
    r.rkk_module(hand, "U5", *PLACE["U5"][:2])
    module_plug(hand, cl)
    cam = r.stage()
    r.render(cam, VIEWS)
    if os.path.exists(os.path.join(r.PRINT_WORK, "base.stl")):
        r.render_print_case(cam, P, PLACE, [("xlr", P.XLR_X), ("xlr_male", P.XLR_IN_X)], {}, leds=cl.LEDS,
                            pipe_start=cl.LED_TOP + 0.4)
        panel_sockets(collection("Printed case"), cl, P)
        for name, (loc, target) in PRINT_VIEWS.items():
            for o in bpy_lid():
                o.hide_render = name.endswith("_open")
            r.shoot(cam, name, loc, target)
    if save:
        r.save()


def bpy_lid():
    """The lid and its labels, hidden for the open view."""
    import bpy
    return [o for o in bpy.data.objects if o.name.startswith(("Printed lid", "Printed lid labels"))]


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if args:
        main(args[0])
