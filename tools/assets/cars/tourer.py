import math
import os
import sys

import bmesh
import numpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from carkit import FORWARD, Car, End, Line, bar, box, bump, curve, cylinder, lathe, slot
from skin import Cutting, Skin, ribbon, rounded, unit

AXLE = 1.375
RADIUS = 0.342665
ARCH = RADIUS + 0.03
FASCIA = 5
CORNER = 4
SIDES = (3, 3, 3, 3, 3)
KEYS = (1.6, 1.25, 0.6, -0.35, -1.3, -1.74)
FRONT_S = FASCIA + CORNER
REAR_S = FRONT_S + sum(SIDES)
LAST_S = REAR_S + CORNER + FASCIA


def stations():
    made = [("front", i / FASCIA) for i in range(FASCIA)]
    made += [("front_corner", math.pi / 2 * i / CORNER) for i in range(CORNER)]
    for k, pieces in enumerate(SIDES):
        made += [("side", k, i / pieces) for i in range(pieces)]
    made += [("rear_corner", math.pi / 2 * (1 - i / CORNER)) for i in range(CORNER + 1)]
    made += [("rear", 1 - i / FASCIA) for i in range(1, FASCIA + 1)]
    return made


class Convex(Line):
    def __init__(self, *parts):
        super().__init__(*parts)
        edge = [Line.point(self, station) for station in stations() if station[0].startswith("front")]
        edge.append(Line.point(self, ("side", 0, 0)))
        self.outline = []
        for point in edge:
            while len(self.outline) > 1 and self.dents(*self.outline[-2:], point):
                self.outline.pop()
            self.outline.append(point)

    @staticmethod
    def dents(a, b, c):
        return (b.y - a.y) * (c.x - a.x) >= (b.x - a.x) * (c.y - a.y)

    def point(self, station):
        spot = super().point(station)
        if station[0].startswith("front"):
            spot.x = numpy.interp(spot.y, [p.y for p in self.outline], [p.x for p in self.outline])
            spot.z = self.height(spot.x, spot.y)
        return spot


def line(width, height, front, rear, keys=KEYS):
    wide = width if callable(width) else curve(width)
    tall = height if callable(height) else curve(height)
    return Convex(wide, lambda x, y: tall(x), list(keys), End(*front), End(*rear))


def haunch(front, rear):
    return lambda x: front * bump(x, AXLE, 0.72) + rear * bump(x, -AXLE + 0.02, 0.98)


def swell(points, front, rear):
    base = curve(points)
    muscle = haunch(front, rear)
    return lambda x: base(x) + muscle(x)


ridge = curve([(-1.25, 1.142), (-0.95, 1.212), (-0.6, 1.256), (-0.32, 1.262), (0.0, 1.236), (0.16, 1.202)])


def roof(x, y):
    return ridge(x) - 0.05 * (abs(y) / 0.55) ** 2.5


def lines():
    made = [
        line([(-2.1, 0.5), (-1.5, 0.64), (0, 0.72), (2.1, 0.62)], [(-2.2, 0.36), (-1.95, 0.36), (-1.84, 0.4), (-1.72, 0.37), (-1.2, 0.17), (0, 0.15), (1.8, 0.16), (2.2, 0.18)], (2.04, 0.12, 0.56, 2.1), (-1.96, 0.16, 0.55, 2.3)),
        line([(-2.1, 0.6), (-1.4, 0.8), (0, 0.79), (1.4, 0.8), (2.1, 0.7)], [(-2.2, 0.385), (-2.06, 0.385), (-1.9, 0.43), (-1.72, 0.4), (-1.2, 0.19), (0, 0.165), (1.8, 0.165), (2.2, 0.185)], (2.19, 0.14, 0.54, 2.1), (-2.08, 0.18, 0.57, 2.3)),
        line(swell([(-2.1, 0.735), (0, 0.798), (2.1, 0.72)], 0.032, 0.05), [(-2.2, 0.46), (-2.12, 0.46), (-1.95, 0.49), (-1.72, 0.455), (-1.3, 0.33), (0, 0.262), (1.6, 0.275), (2.2, 0.285)], (2.25, 0.15, 0.52, 2.1), (-2.16, 0.18, 0.6, 2.3)),
        line(swell([(-2.1, 0.75), (0, 0.772), (2.1, 0.72)], 0.038, 0.082), [(-2.2, 0.55), (-1.95, 0.565), (-1.72, 0.54), (-1.3, 0.465), (0, 0.405), (1.5, 0.395), (2.2, 0.385)], (2.28, 0.155, 0.5, 2.1), (-2.2, 0.16, 0.64, 2.3)),
        line(swell([(-2.1, 0.752), (0, 0.79), (2.1, 0.705)], 0.04, 0.092), [(-2.2, 0.66), (-1.4, 0.605), (0, 0.56), (1.5, 0.535), (2.2, 0.485)], (2.27, 0.16, 0.48, 2.1), (-2.18, 0.15, 0.66, 2.3)),
        line(swell([(-2.1, 0.74), (0, 0.802), (2.1, 0.67)], 0.034, 0.082), [(-2.2, 0.76), (-1.4, 0.735), (0, 0.69), (1.4, 0.665), (2.2, 0.565)], (2.21, 0.17, 0.47, 2.1), (-2.165, 0.15, 0.66, 2.3)),
        line(swell([(-2.1, 0.7), (-1.375, 0.735), (0, 0.772), (1.4, 0.725), (2.1, 0.6)], 0.012, 0.06), [(-2.2, 0.862), (-1.4, 0.848), (-0.4, 0.782), (0.5, 0.768), (1.375, 0.772), (1.8, 0.71), (2.2, 0.618)], (2.1, 0.17, 0.47, 2.1), (-2.215, 0.14, 0.66, 2.3)),
        line([(-2.1, 0.62), (-1.375, 0.7), (0, 0.732), (1.0, 0.69), (1.6, 0.6), (2.1, 0.5)], [(-2.2, 0.908), (-1.9, 0.897), (-1.4, 0.89), (-0.4, 0.832), (0.5, 0.815), (1.3, 0.808), (1.7, 0.752), (2.1, 0.655)], (1.93, 0.16, 0.5, 2.1), (-2.225, 0.13, 0.68, 2.3)),
        line([(-1.9, 0.58), (-1.0, 0.672), (0, 0.708), (0.9, 0.645), (1.5, 0.5)], [(-2.1, 0.9), (-1.7, 0.902), (-1.2, 0.902), (-0.3, 0.866), (0.6, 0.85), (1.3, 0.806), (1.75, 0.748)], (1.66, 0.2, 0.7, 2.1), (-2.07, 0.12, 0.76, 2.3), (1.35, 1.08, 0.52, -0.38, -1.25, -1.72)),
        line([(-1.7, 0.53), (-1.0, 0.648), (0, 0.685), (0.75, 0.64), (1.1, 0.58)], [(-1.95, 0.915), (-1.6, 0.925), (-1.0, 0.912), (-0.3, 0.888), (0.55, 0.872), (1.1, 0.862), (1.25, 0.85)], (1.2, 0.2, 0.74, 2.1), (-1.93, 0.12, 0.76, 2.3), (0.92, 0.7, 0.4, -0.4, -1.12, -1.58)),
        line([(-1.6, 0.5), (-1.0, 0.63), (-0.3, 0.668), (0.45, 0.65), (0.7, 0.62)], [(-1.85, 0.935), (-1.5, 0.955), (-1.0, 0.937), (-0.3, 0.912), (0.45, 0.9), (0.85, 0.908)], (0.84, 0.23, 0.78, 2.15), (-1.83, 0.12, 0.78, 2.3), (0.52, 0.4, 0.2, -0.42, -1.0, -1.44)),
        line([(-1.45, 0.45), (-0.9, 0.578), (-0.3, 0.615), (0.3, 0.595)], [(-1.55, 1.03), (-1.2, 1.045), (-0.7, 1.055), (-0.2, 1.052), (0.3, 1.045), (0.5, 1.052)], (0.49, 0.2, 0.8, 2.15), (-1.5, 0.11, 0.78, 2.3), (0.21, 0.12, 0.0, -0.44, -0.86, -1.17)),
    ]
    rail = line([(-1.2, 0.41), (-0.8, 0.505), (-0.3, 0.545), (0.0, 0.53)], ridge, (0.13, 0.16, 0.8, 2.15), (-1.17, 0.1, 0.78, 2.3), (-0.1, -0.16, -0.22, -0.46, -0.72, -0.92))
    rail.height = roof
    made.append(rail)
    return made


def arch(skin, centre, foot=None):
    last = math.pi if foot is None else math.pi - math.asin((foot - RADIUS) / ARCH)
    points = [(centre + ARCH, 0.12), (centre + ARCH, 0.24)]
    points += [(centre + ARCH * math.cos(a), RADIUS + ARCH * math.sin(a)) for a in [last * n / 30 for n in range(31)]]
    if foot is None:
        points += [(centre - ARCH, 0.24), (centre - ARCH, 0.12)]
    params = skin.trace("side", points, near=(0, 8))
    params[0][1] = 0.0
    if foot is None:
        params[-1][1] = 0.0
        return params
    return numpy.concatenate((params[:-1], skin.straight(params[-1], (params[-1][0], 0.0))))


def param_path(skin, points, close=False, spacing=0.04):
    points = [numpy.array(p, float) for p in points]
    if close:
        points.append(points[0])
    pieces = [skin.straight(a, b, spacing)[:-1] for a, b in zip(points, points[1:])]
    return numpy.concatenate([*pieces, [points[-1]]])


LAMP = [(4.7, 5.32), (7.7, 5.62), (9.7, 6.12), (8.2, 6.3), (4.9, 5.92)]
TAIL = [(30.6, 5.02), (30.9, 6.05), (24.4, 6.16), (25.1, 5.14)]
SLOT = [(0, 0.512), (0.42, 0.505), (0.49, 0.487), (0.43, 0.468), (0, 0.472)]
MOUTH = [(0, 0.432), (0.38, 0.43), (0.49, 0.29), (0.44, 0.258), (0, 0.258)]
VERTICAL = [(7.15, 1.95), (8.15, 1.95), (8.35, 3.5), (7.55, 3.9)]
OUTLET = [(25.6, 3.1), (26.7, 3.1), (26.5, 4.35), (25.4, 4.35)]


def half_loop(skin, view, points, radii, near=None):
    outline = rounded(points, radii, 5)
    params = skin.trace(view, outline[5:-5], near=near)
    edge = 0.0 if view == "front" else float(skin.stations)
    params[0][0] = params[-1][0] = edge
    return params


def skirt_height(skin):
    return float(skin.locate("rear", 0.3, 0.468, (0, 6))[1])


def cuts(skin):
    cut = Cutting(skin)
    side = lambda x, z, near=None: skin.locate("side", x, z, near)
    cut.curve(arch(skin, AXLE))
    cut.curve(arch(skin, -AXLE, 0.46))
    top = 10.0
    front_top = side(0.46, 0.9, (9, 11))[0]
    rear_top = side(-0.745, 0.93, (9, 11))[0]
    door = [(0.468, 0.893), (0.525, 0.6), (0.505, 0.345), (-0.71, 0.345), (-0.747, 0.915)]
    path = rounded(door, [0.01, 0.2, 0.06, 0.05, 0.01])[5:-5]
    params = skin.trace("side", path, near=(0, 10))
    cut.curve(numpy.concatenate((skin.straight((front_top, top), params[0])[:-1], params, skin.straight(params[-1], (rear_top, top))[1:])))
    window = param_path(skin, rounded([(9.9, 10.1), (22.6, 10.22), (20.9, 11.84), (9.75, 11.84)], [0.25, 0.9, 0.7, 0.35], 6), close=True)
    cut.curve(window)
    cut.curve(param_path(skin, [(rear_top, top), (rear_top + 0.05, 11.84)]))
    cut.curve(param_path(skin, [(front_top, top), (rear_top, top)]))
    cut.curve(param_path(skin, [(front_top, top), (8.9, 9.62)]))
    screen = rounded([(0, 10.02), (8.45, 10.02), (8.45, 11.86), (0, 11.86)], [0.01, 0.6, 0.6, 0.01], 6)
    cut.curve(param_path(skin, [(0, 10.02), *screen[8:-8], (0, 11.86)]))
    back = rounded([(33, 10.08), (25.4, 10.08), (25.4, 11.86), (33, 11.86)], [0.01, 0.7, 0.7, 0.01], 6)
    cut.curve(param_path(skin, [(33, 10.08), *back[8:-8], (33, 11.86)]))
    lead = skin.trace("top", [(1.965, 0.0), (1.955, 0.14), (1.925, 0.27), (1.875, 0.38), (1.8, 0.47), (1.68, 0.535), (1.5, 0.575), (1.2, 0.603), (0.9, 0.618)], near=(5.5, 9))
    lead[0][0] = 0.0
    cut.curve(numpy.concatenate((lead, param_path(skin, [(9.9, 9.35), (9.55, 9.62), (0, 9.62)]))))
    deck = rounded([(33, 7.3), (26.2, 7.3), (25.7, 9.55), (33, 9.55)], [0.01, 0.5, 0.4, 0.01], 6)
    cut.curve(param_path(skin, [(33, 7.3), *deck[8:-8], (33, 9.55)]))
    tail = skirt_height(skin)
    skirt = [(0, 1.5), (8.5, 1.5), (12.6, 2.35), (20.4, 2.35), (25.5, tail * 0.75), (28.5, tail), (33, tail)]
    cut.curve(param_path(skin, skirt))
    cut.curve(param_path(skin, rounded(LAMP, [0.25, 0.8, 0.12, 0.8, 0.3], 6), close=True))
    cut.curve(param_path(skin, rounded(TAIL, [0.22, 0.22, 0.3, 0.3], 6), close=True))
    cut.curve(half_loop(skin, "front", SLOT, [0.01, 0.03, 0.02, 0.03, 0.01], (2, 6)))
    cut.curve(half_loop(skin, "front", MOUTH, [0.01, 0.05, 0.05, 0.04, 0.01], (1.55, 6)))
    cut.curve(param_path(skin, rounded(VERTICAL, 0.25, 5), close=True))
    cut.curve(param_path(skin, rounded(OUTLET, 0.25, 5), close=True))
    cut.curve(param_path(skin, [(9.7, 6.12), tuple(side(AXLE + ARCH * 0.62, RADIUS + ARCH * 0.785, (3, 7)))]))
    cut.curve(param_path(skin, [(24.78, 5.6), tuple(side(-AXLE - ARCH * 0.72, RADIUS + ARCH * 0.694, (3, 7)))]))
    cut.curve(half_loop(skin, "rear", [(0, 0.475), (0.29, 0.475), (0.27, 0.635), (0, 0.635)], [0.01, 0.03, 0.03, 0.01], (2.8, 6)))
    cut.curve(skin.trace("side", rounded([(-0.5, 0.726), (-0.66, 0.735), (-0.66, 0.765), (-0.5, 0.757)], 0.012, 4), spacing=0.012, close=True, near=(4, 7)))
    return cut.solve()


def assemble(car):
    skin = Skin(lines(), stations())
    cut = cuts(skin)
    kinds = {region: "body" for region in cut.members}
    side = lambda x, z: skin.locate("side", x, z, (0, 8))
    front = lambda y, z: skin.locate("front", y, z, (1.6, 6))
    for param in ((3, 11), (12, 11), (20.4, 10.8), (30, 11)):
        kinds[cut.find(param)] = "glass"
    for param in ((3, 0.6), (17, 0.6), (30, skirt_height(skin) * 0.4)):
        kinds[cut.find(param)] = "trim_black"
    wells = {
        "lamp": (cut.find((7.2, 5.85)), 0.085, "trim_black", "grille", 0.012),
        "tail": (cut.find((28, 5.7)), 0.034, "trim_black", "grille", 0.002),
        "slot": (cut.find(front(0.1, 0.49)), 0.05, "trim_black", "grille", 0.0),
        "mouth": (cut.find(front(0.1, 0.35)), 0.09, "trim_black", "grille", 0.0),
        "plate": (cut.find(skin.locate("rear", 0.1, 0.55, (2.8, 6))), 0.022, "body", "body", 0.012),
        "corner": (cut.find((7.8, 2.6)), 0.06, "trim_black", "grille", 0.0),
        "outlet": (cut.find((26.05, 3.7)), 0.05, "trim_black", "grille", 0.0),
        "handle": (cut.find(skin.locate("side", -0.58, 0.746, (4, 7))), 0.02, "body", "body", 0.004),
    }
    for region, *_ in wells.values():
        kinds[region] = None
    for centre in (AXLE, -AXLE):
        kinds[cut.find(side(centre, 0.45))] = None
        kinds[cut.find((side(centre, 0.3)[0], 0.7))] = None
    for index, material in kinds.items():
        if cut.area(index) < 2e-4:
            print("sliver", index, material, round(cut.area(index), 6), skin.at(cut.params[cut.faces[cut.members[index][0]][0]])[0].round(2))
    for name, (region, depth, wall, floor, shrink) in wells.items():
        print("well", name, "area", round(cut.area(region), 4))
        car.panels.append(cut.well(region, depth, wall, floor, shrink))
    cabin = []
    for region, material in kinds.items():
        if material is None:
            continue
        if material == "glass":
            car.panels.append(cut.panel(region, "glass", gap=0.004, roll=0.002, depth=0.01, edge="trim_black"))
        else:
            car.panels.append(cut.panel(region, material, depth=0.016))
            cabin.append(region)
    car.panels.append(cut.backing(cabin))
    car.panels.append(lining(cut, cabin))
    car.cover = cut.panel(wells["lamp"][0], "cover", gap=0.005, roll=0.002, depth=0.008, edge="trim_black")
    car.tail_cover = cut.panel(wells["tail"][0], "cover", gap=0.005, roll=0.002, depth=0.008, edge="trim_black")
    print("skirt", round(skirt_height(skin), 2), "regions", len(kinds), {m: sum(1 for v in kinds.values() if v == m) for m in set(kinds.values())})
    return skin, cut


def lining(cut, regions, sink=0.022, above=9.3):
    bm = bmesh.new()
    made = {}
    for region in regions:
        for index in cut.members[region]:
            face = cut.faces[index]
            if cut.params[list(face), 1].min() < above:
                continue
            corners = []
            for v in face:
                if v not in made:
                    made[v] = bm.verts.new(cut.spots[v] - cut.facing[v] * sink)
                corners.append(made[v])
            bm.faces.new(corners[::-1]).material_index = slot("interior")
    return bm


def liners(car, skin):
    for centre in (AXLE, -AXLE):
        bm = bmesh.new()
        rows = []
        for n in range(25):
            angle = -0.35 + (math.pi + 0.7) * n / 24
            x, z = centre + (ARCH + 0.004) * math.cos(angle), RADIUS + (ARCH + 0.004) * math.sin(angle)
            outer = skin.at(numpy.array([skin.locate("side", x, max(0.3, z), (1.5, 8))]))[0][0][1] - 0.016
            rows.append([bm.verts.new((x, y, max(0.16, z))) for y in (0.47, 0.66, outer)])
        for a, b in zip(rows, rows[1:]):
            for k in range(2):
                bm.faces.new((a[k], b[k], b[k + 1], a[k + 1])).material_index = slot("underbody")
        bm.faces.new([row[0] for row in rows]).material_index = slot("underbody")
        bm.normal_update()
        for face in bm.faces:
            middle_point = face.calc_center_median()
            inside = Vector((centre, 0.7, RADIUS)) - middle_point
            if face.normal.dot(inside) < 0:
                face.normal_flip()
        car.panels.append(bm)


def along(skin, params, sink=0.0):
    points, normals = skin.at(params)
    return points - normals * sink, normals


def lamps(car, skin):
    group = car.model
    spine = numpy.array([(5.25, 5.56), (6.3, 5.68), (7.2, 5.86)])
    spots, normals = along(skin, spine, 0.05)
    for n, radius in ((0, 0.036), (1, 0.034)):
        origin = Vector(spots[n])
        axis = Vector((1, 0.1 + 0.1 * n, 0.0)).normalized()
        group.add(lathe([(0, -0.05), (radius + 0.012, -0.05), (radius + 0.015, 0.012), (radius + 0.007, 0.016), (radius, 0.004), (0, -0.012)], ["trim_black", "chrome", "chrome", "chrome", "trim_black", "trim_black"], origin=origin, axis=axis, segments=28))
        dome = [(radius * math.sin(a), -0.004 + radius * 0.55 * math.cos(a)) for a in [math.pi / 2 * k / 5 for k in range(5, -1, -1)]]
        group.add(lathe([(0, -0.006), *dome], "lens_head", origin=origin, axis=axis, segments=24), "Headlights")
    path = skin.straight((5.0, 5.86), (8.9, 6.2), 0.035)
    points, normals = along(skin, path, 0.022)
    car.soft("Headlights", ribbon(points, normals, 0.011, 0.008, "lens_clear", taper=lambda t: 1 - 0.5 * t))
    path = skin.straight((7.0, 5.72), (8.75, 6.06), 0.02)
    points, normals = along(skin, path, 0.04)
    car.soft("Body", ribbon(points, normals, 0.022, 0.006, "lens_amber", taper=lambda t: 1 - 0.6 * t))
    car.soft("Body", car.cover)

    hook = rounded([(30.4, 5.8), (25.1, 5.93), (25.3, 5.33), (27.9, 5.29)], [0.01, 0.24, 0.24, 0.01], 4)[4:-4]
    points, normals = along(skin, param_path(skin, hook, spacing=0.03), 0.024)
    car.soft("Taillights", ribbon(points, normals, 0.02, 0.016, "lens_blade", sides=2))
    car.soft("Body", ribbon(points - normals * 0.006, normals, 0.042, 0.012, "lens_smoke", sides=2))
    car.soft("Body", car.tail_cover)
    path = skin.straight((30.35, 5.545), (28.2, 5.58), 0.03)
    points, normals = along(skin, path, 0.028)
    car.soft("Body", ribbon(points, normals, 0.016, 0.014, "lens_clear"))
    path = skin.straight((27.9, 5.585), (25.3, 5.64), 0.03)
    points, normals = along(skin, path, 0.028)
    car.soft("Body", ribbon(points, normals, 0.016, 0.014, "lens_amber"))


def across(skin, height, reach, sink, near, count=12):
    params = numpy.array([skin.locate("front", y, height, near) for y in numpy.linspace(0, reach, count)])
    params[0][0] = 0
    points, normals = along(skin, params, sink)
    flip = (1, -1, 1)
    return numpy.concatenate((points[:0:-1] * flip, points)), numpy.concatenate((normals[:0:-1] * flip, normals))


def surround(car, skin, outline, radii, near, width, height, material):
    points, normals = skin.at(half_loop(skin, "front", outline, radii, near))
    flip = (1, -1, 1)
    points = numpy.concatenate((points, points[-2:0:-1] * flip))
    normals = numpy.concatenate((normals, normals[-2:0:-1] * flip))
    car.soft("Body", ribbon(points, normals, width, height, material, sink=0.001, closed=True), False)


def grille(car, skin):
    points, normals = across(skin, 0.4895, 0.445, 0.02, (2, 6), 14)
    car.soft("Body", ribbon(points, normals, 0.013, 0.016, "chrome"), False)
    for n in range(7):
        z = 0.278 + n * 0.0225
        reach = 0.475 - max(0.0, z - 0.29) * 0.72
        points, normals = across(skin, z, reach, 0.045 - 0.002 * n, (1.55, 6), 9)
        car.soft("Body", ribbon(points, normals, 0.007, 0.02, "trim_black", sides=2), False)
    surround(car, skin, MOUTH, [0.01, 0.05, 0.05, 0.04, 0.01], (1.55, 6), 0.012, 0.004, "trim_black")
    spot, normal = skin.at(numpy.array([skin.locate("front", 0.0, 0.572, (3, 7))]))
    badge(car, spot[0], normal[0], 0.026)


def badge(car, spot, normal, radius):
    axis = Vector(normal)
    origin = Vector(spot)
    lateral = Vector((0, 1, 0))
    rise = lateral.cross(axis).normalized()
    if rise.z < 0:
        rise = -rise
    outline = rounded([(-1.7, 0.8), (1.7, 0.8), (1.35, -0.8), (-1.35, -0.8)], 0.35, 4)
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new(origin + axis * 0.003 + (lateral * a + rise * b) * radius) for a, b in outline])
    face.material_index = slot("trim_black")
    bm.normal_update()
    if face.normal.dot(axis) < 0:
        face.normal_flip()
    car.model.absorb(bm)
    rim = [tuple(origin + axis * 0.002 + (lateral * a + rise * b) * radius) for a, b in outline]
    car.soft("Body", ribbon(rim, [tuple(axis)] * len(rim), radius * 0.16, 0.003, "chrome", closed=True), False)
    for low, high in ((-0.95, -0.28), (0.95, 0.28), (0.0, 0.0)):
        path = [tuple(origin + axis * 0.003 + (lateral * (low + (high - low) * t) + rise * (-0.6 + 1.2 * t)) * radius) for t in (0, 0.5, 1)]
        car.soft("Body", ribbon(path, [tuple(axis)] * 3, radius * (0.2 if low else 0.1), 0.002, "chrome", sides=2), False)


def stern(car, skin):
    for y in (0.13, 0.26):
        car.model.add(box((-1.91, y, 0.365), (0.16, 0.012, 0.045), "trim_black", bevel=0.004))
    for y in (0.37, 0.475):
        spot, _ = skin.at(numpy.array([skin.locate("rear", y, 0.4, (0, 4))]))
        origin = Vector((min(spot[0][0] - 0.012, -1.93), y, 0.4))
        car.model.add(lathe([(0.036, 0.1), (0.0385, 0.0), (0.043, -0.005), (0.048, 0.0), (0.048, 0.16), (0.036, 0.16)], ["steel", "chrome", "chrome", "chrome", "steel", "steel"], origin=origin, axis=(1, 0, 0), segments=28))
        car.model.add(cylinder(origin + FORWARD * 0.09, origin + FORWARD * 0.2, 0.0365, "seam", segments=16))
    spot, normal = skin.at(numpy.array([skin.locate("rear", 0.0, 0.555, (2.8, 6))]))
    centre = Vector(spot[0]) - Vector(normal[0]) * 0.008
    car.model.absorb(box(centre, (0.006, 0.5, 0.112), "plate", bevel=0.0015), "PlateRear")
    spot, normal = skin.at(numpy.array([skin.locate("rear", 0.0, 0.79, (5, 7.2))]))
    badge(car, spot[0], normal[0], 0.03)


def calipers(car):
    for name, centre, sign in (("Caliper_FL", AXLE, 1), ("Caliper_FR", AXLE, -1), ("Caliper_RL", -AXLE, 1), ("Caliper_RR", -AXLE, -1)):
        middle_angle = math.radians(168 if centre > 0 else 12)
        bm = bmesh.new()
        rings = []
        for n in range(9):
            angle = middle_angle + math.radians(-27 + 54 * n / 8)
            ease = 1 - 0.12 * abs(n - 4) ** 2 / 16
            profile = [(0.128, -0.066), (0.2 * ease, -0.066), (0.207 * ease, -0.05), (0.207 * ease, -0.006), (0.198 * ease, 0.006), (0.128, 0.006)]
            rings.append([bm.verts.new((centre + r * math.cos(angle), sign * (0.68 + y), RADIUS + r * math.sin(angle))) for r, y in profile])
        for a, b in zip(rings, rings[1:]):
            for k in range(6):
                bm.faces.new((a[k], a[(k + 1) % 6], b[(k + 1) % 6], b[k])).material_index = slot("caliper_brass")
        for ring in (rings[0], rings[-1]):
            bm.faces.new(ring).material_index = slot("caliper_brass")
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        car.model.absorb(bm, name)


def trim(car, skin):
    window = param_path(skin, rounded([(9.9, 10.1), (22.6, 10.22), (20.9, 11.84), (9.75, 11.84)], [0.25, 0.9, 0.7, 0.35], 6), close=True)
    points, normals = skin.at(window[:-1])
    car.soft("Body", ribbon(points, normals, 0.012, 0.004, "chrome", sink=0.001, closed=True))
    path = skin.straight((18.05, 10.12), (18.1, 11.82), 0.03)
    points, normals = skin.at(path)
    car.soft("Body", ribbon(points, normals, 0.03, 0.003, "trim_black"))
    ends = [skin.locate("side", -0.515, 0.7415, (4, 7)), skin.locate("side", -0.645, 0.75, (4, 7))]
    points, normals = along(skin, skin.straight(*ends, 0.02), 0.012)
    car.soft("Body", ribbon(points, normals, 0.02, 0.014, "body"))
    mirror(car, skin)


def mirror(car, skin):
    from kit import loft, superellipse

    foot = skin.at(numpy.array([skin.locate("side", 0.4, 0.875, (8, 10.5))]))[0][0]
    root = Vector(foot)
    head = root + Vector((-0.005, 0.135, 0.078))
    car.model.add(bar(root + Vector((0.0, -0.03, -0.012)), head + Vector((0.03, -0.03, -0.03)), 0.036, 0.014, "body", up=Vector((1, 0, 0)), bevel=0.005))
    sections = []
    for t, wide, tall in ((0.0, 0.03, 0.02), (0.02, 0.062, 0.042), (0.05, 0.085, 0.055), (0.085, 0.096, 0.06), (0.105, 0.097, 0.061)):
        sections.append(superellipse((head.x + 0.075 - t, head.y, head.z), wide, tall, 2.7, 20))
    car.model.add(loft(sections, "body"))
    face = superellipse((head.x - 0.0312, head.y, head.z), 0.086, 0.051, 2.7, 20)
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(q) for q in face]).material_index = slot("mirror")
    bm.normal_update()
    if next(iter(bm.faces)).normal.x > 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    car.model.add(bm)


def cabin(car):
    from kit import loft, superellipse

    model = car.model
    model.absorb(box((-0.35, 0, 0.3), (1.9, 1.3, 0.04), "interior"))
    for sign in (1, -1):
        model.absorb(box((-0.22, sign * 0.665, 0.54), (1.4, 0.03, 0.56), "interior", bevel=0.01))
        model.absorb(box((-0.12, sign * 0.655, 0.62), (0.62, 0.05, 0.05), "seat", bevel=0.015))
    model.absorb(box((-0.1, 0, 0.44), (1.1, 0.2, 0.24), "interior", bevel=0.03))
    dash = [superellipse((x, 0, z), 0.61, h, 3.4, 24) for x, z, h in ((0.72, 0.8, 0.05), (0.62, 0.79, 0.075), (0.46, 0.775, 0.085), (0.38, 0.755, 0.075), (0.36, 0.75, 0.05))]
    model.absorb(loft(dash, "interior"))
    model.absorb(loft([superellipse((x, 0.33, 0.845), 0.17, h, 2.6, 16) for x, h in ((0.56, 0.012), (0.48, 0.035), (0.4, 0.042), (0.37, 0.036))], "interior"))
    model.absorb(box((0.37, 0, 0.8), (0.012, 0.26, 0.11), "mirror", bevel=0.004))
    for sign in (1, -1):
        y = sign * 0.33
        cushion = [superellipse((x, y, z), w, h, 3.2, 20) for x, z, w, h in ((0.12, 0.45, 0.2, 0.05), (0.08, 0.455, 0.235, 0.075), (-0.15, 0.44, 0.245, 0.08), (-0.38, 0.43, 0.24, 0.08), (-0.44, 0.43, 0.2, 0.06))]
        model.absorb(loft(cushion, "seat"))
        back = []
        for t, wide, deep in ((0.0, 0.2, 0.06), (0.06, 0.245, 0.08), (0.3, 0.25, 0.075), (0.62, 0.235, 0.062), (0.8, 0.2, 0.055), (0.86, 0.16, 0.035)):
            centre = Vector((-0.4 - 0.27 * t, y, 0.44 + 0.58 * t))
            back.append([(centre.x + b * math.cos(0.4), a, centre.z + b * math.sin(0.4)) for _, a, b in [(0, q[1], q[2]) for q in superellipse((0, y, 0), wide, deep, 3.0, 20)]])
        model.absorb(loft(back, "seat"))
        model.absorb(box((-0.665, y, 1.03), (0.075, 0.24, 0.13), "seat", bevel=0.03, taper=0.85))
    model.absorb(box((-1.02, 0, 0.6), (0.12, 1.1, 0.42), "seat", bevel=0.04))
    model.absorb(box((-1.42, 0, 0.845), (0.75, 1.12, 0.03), "interior", bevel=0.01))
    column = Vector((0.17, 0.33, 0.78))
    axis = Vector((-1, 0, 0.42)).normalized()
    model.absorb(cylinder(column + axis * -0.24, column, 0.028, "trim_black", segments=12), "SteeringColumn")
    ring = [(0.172 + 0.0145 * math.cos(a), 0.0145 * math.sin(a)) for a in [2 * math.pi * k / 10 for k in range(10)]]
    model.absorb(lathe(ring, "trim_black", origin=column, axis=axis, segments=36), "SteeringColumn")
    model.absorb(lathe([(0, -0.02), (0.055, -0.02), (0.05, 0.012), (0, 0.018)], "trim_black", origin=column, axis=axis, segments=20), "SteeringColumn")
    across = Vector((0, 1, 0))
    rise = axis.cross(across)
    for spoke in (across, -across, -rise if rise.z > 0 else rise):
        car.model.absorb(cylinder(column + spoke * 0.04, column + spoke * 0.165, 0.012, "steel", segments=8), "SteeringColumn")


def wipers(car, skin):
    for start, end, side in (((4.4, 9.99), (0.3, 10.12), 1), ((0.6, 9.99), (4.6, 10.1), -1)):
        points, normals = (rows * (1, side, 1) for rows in skin.at(skin.straight(start, end, 0.05)))
        bm = ribbon(points + normals * 0.004, normals, 0.014, 0.012, "trim_black", taper=lambda t: 1 - 0.35 * t)
        car.soft("Body", bm, False)


def roof_panel(skin):
    from mathutils.geometry import delaunay_2d_cdt

    rim = skin.at(skin.straight((0, skin.levels), (skin.stations, skin.levels), 0.03))[0]
    outline = [Vector((p[0], p[1])) for p in rim]
    outline += [Vector((p[0], -p[1])) for p in rim[-2:0:-1]]
    count = len(outline)
    fill = []
    for x in numpy.arange(-1.12, 0.12, 0.07):
        for y in numpy.arange(-0.49, 0.5, 0.07):
            near = min((o - Vector((x, y))).length for o in outline)
            if near > 0.03:
                fill.append(Vector((x, y)))
    verts, _, faces, *_ = delaunay_2d_cdt(outline + fill, [], [list(range(count))], 1, 1e-6)
    bm = bmesh.new()
    layer = bm.verts.layers.float_vector.new("shade")
    made = []
    for v in verts:
        item = bm.verts.new((v.x, v.y, roof(v.x, v.y)))
        e = 1e-3
        dx = (roof(v.x + e, v.y) - roof(v.x - e, v.y)) / (2 * e)
        dy = (roof(v.x, v.y + e) - roof(v.x, v.y - e)) / (2 * e)
        item[layer] = Vector((-dx, -dy, 1)).normalized()
        made.append(item)
    for face in faces:
        made_face = bm.faces.new([made[i] for i in face])
        made_face.material_index = slot("body")
        made_face.normal_update()
        if made_face.normal.z < 0:
            made_face.normal_flip()
    return bm


def shell_mesh(panels, name="Coachwork"):
    import bpy

    from carkit import SLOTS, material_named

    verts, faces, slots, shades, rims = [], [], [], [], []
    for bm, both in panels:
        layer = bm.verts.layers.float_vector.get("shade")
        rim = bm.verts.layers.float.get("rim")
        for sign in (1, -1) if both else (1,):
            first = len(verts)
            bm.verts.index_update()
            for vert in bm.verts:
                verts.append((vert.co.x, vert.co.y * sign, vert.co.z))
                normal = vert[layer] if layer else Vector()
                shades.append((normal.x, normal.y * sign, normal.z))
                rims.append(vert[rim] if rim else 0.0)
            for face in bm.faces:
                loop = [first + v.index for v in face.verts]
                faces.append(loop if sign > 0 else loop[::-1])
                slots.append(face.material_index)
        bm.free()
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for material in SLOTS:
        mesh.materials.append(material_named(material))
    mesh.polygons.foreach_set("material_index", slots)
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    mesh.normals_split_custom_set_from_vertices(shades)
    mesh.attributes.new("rim", "FLOAT", "POINT").data.foreach_set("value", rims)
    return mesh


class Tourer(Car):
    def __init__(self, *options):
        super().__init__(*options)
        self.panels = []
        self.gentle = {}

    def soft(self, group, bm, both=True):
        self.gentle.setdefault(group, []).append((bm, both))


def forged(include, spec, barrel, face, back):
    metal, shadow = spec["metal"], "rim_dark"
    reach = barrel + 0.004
    half = [(0.03, 0.025), (0.085, 0.021), (0.13, 0.026), (reach, 0.077), (reach + 0.002, 0.05), (0.158, 0.0)]
    outline = half + [(r, -t) for r, t in half[-2::-1]]
    count = len(outline)

    def dish(r):
        return face - 0.016 + 0.026 * (r / barrel) ** 2

    middle = (0.12, 0.0)
    for n in range(5):
        turn = 2 * math.pi * n / 5 + math.pi / 2
        bm = bmesh.new()

        def place(r, t, drop):
            return bm.verts.new((r * math.cos(turn) - t * math.sin(turn), dish(r) - drop, r * math.sin(turn) + t * math.cos(turn)))

        inner = []
        for k in range(count):
            before, here, after = (numpy.array(outline[(k + d) % count]) for d in (-1, 0, 1))
            a, b = unit(here - before), unit(after - here)
            side = numpy.array((a[1] + b[1], -(a[0] + b[0])))
            side = side / max(0.35, float(side @ side) ** 0.5)
            inner.append(here + side * 0.0045 * (1 if k not in (0, count - 1) else 0.4))
        if abs(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(inner, inner[1:] + inner[:1]))) > abs(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(outline, outline[1:] + outline[:1]))):
            inner = [2 * numpy.array(o) - i for o, i in zip(outline, inner)]
        rows = [
            [place(*p, 0.0) for p in inner],
            [place(*p, 0.004) for p in outline],
            [place(*(numpy.array(p) * (1, 0.86)), 0.034) for p in outline],
        ]
        top = bm.faces.new(rows[0])
        top.material_index = slot(metal)
        for level, (upper, lower) in enumerate(zip(rows, rows[1:])):
            for k in range(count):
                m = (k + 1) % count
                bm.faces.new((upper[k], upper[m], lower[m], lower[k])).material_index = slot(metal if level == 0 else shadow)
        bm.faces.new(rows[2][::-1]).material_index = slot(shadow)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        include(bm)
        angle = turn + math.pi / 5
        centre = (0.043 * math.cos(angle), face - 0.024, 0.043 * math.sin(angle))
        include(lathe([(0, 0), (0.0085, 0), (0.0085, 0.014), (0.006, 0.017), (0, 0.017)], shadow, origin=centre, segments=6))
    include(lathe([(0, face - 0.055), (0.062, face - 0.055), (0.062, face - 0.02), (0.056, face - 0.015), (0.031, face - 0.013), (0, face - 0.013)], [shadow, shadow, metal, metal, metal, metal], segments=30))
    include(lathe([(0, face - 0.014), (0.029, face - 0.014), (0.0285, face - 0.004), (0.024, face - 0.001), (0, face - 0.001)], [shadow, metal, metal, shadow, shadow], segments=22))


WHEEL = {
    "style": forged,
    "groove_depth": 0.007,
    "radius": RADIUS,
    "width": 0.235,
    "rim": 0.258,
    "dish": 0.028,
    "metal": "rim_silver",
    "lip": "rim_silver",
    "segments": 44,
}


def tourer():
    sys.path.insert(0, os.path.join(HERE, "bodies"))
    car = Tourer("touring", AXLE * 2, 1.36, WHEEL)
    skin, cut = assemble(car)
    liners(car, skin)
    lamps(car, skin)
    grille(car, skin)
    stern(car, skin)
    trim(car, skin)
    wipers(car, skin)
    cabin(car)
    top = roof_panel(skin)
    under = top.copy()
    for vert in under.verts:
        vert.co.z -= 0.022
    bmesh.ops.reverse_faces(under, faces=under.faces[:])
    for face in under.faces:
        face.material_index = slot("interior")
    layer = under.verts.layers.float_vector.get("shade")
    for vert in under.verts:
        vert[layer] = Vector((0, 0, -1))
    panels = [(bm, True) for bm in car.panels] + [(top, False), (under, False)]
    panels += car.gentle.pop("Body")
    car.model.extra.append(("Coachwork", shell_mesh(panels)))
    for group, parts in car.gentle.items():
        for bm, both in parts:
            car.model.add(bm, group) if both else car.model.absorb(bm, group)
    car.model.absorb(box((0.12, 0, 0.2), (3.3, 1.06, 0.05), "underbody"))
    calipers(car)
    car.place_wheels()
    return car, "#7c1519"
