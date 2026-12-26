"""Lines for tracks laid by hand: two tracks that run side by side, as the D+ and D- of a fast USB link must. Plain
Python; a box's make_board.py uses it for its TRACKS (board.lay_by_hand)."""
import math


def beside(points, by):
    """The line that runs BY mm beside the line through POINTS [(x, y)]: above it when it goes to the right, below it
    when BY is negative. Its corners sit where the distance stays BY on both sides of the bend."""
    ends = list(zip(points, points[1:]))
    sides = []                                   # each piece of the line: its direction, and which way is "above"
    for (x1, y1), (x2, y2) in ends:
        long = math.hypot(x2 - x1, y2 - y1)
        dx, dy = (x2 - x1) / long, (y2 - y1) / long
        sides.append((dy, -dx))
    out = []
    for i, (x, y) in enumerate(points):
        a, b = sides[max(0, i - 1)], sides[min(i, len(sides) - 1)]
        nx, ny = a[0] + b[0], a[1] + b[1]        # half way between the two pieces' sides
        scale = by * 2 / (nx * nx + ny * ny)
        out.append((round(x + nx * scale, 4), round(y + ny * scale, 4)))
    return out


def length(points):
    return sum(math.dist(a, b) for a, b in zip(points, points[1:]))
