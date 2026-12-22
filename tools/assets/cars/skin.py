import math

import bmesh
import numpy
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

from carkit import slot

SCALE = (0.18, 0.11)
FLIP = numpy.array((1.0, -1.0, 1.0))


def basis(f):
    return numpy.stack(
        ((1 - f) ** 3 / 6, (3 * f**3 - 6 * f**2 + 4) / 6, (-3 * f**3 + 3 * f**2 + 3 * f + 1) / 6, f**3 / 6), -1
    )


def slope(f):
    return numpy.stack(
        (-((1 - f) ** 2) / 2, (9 * f**2 - 12 * f) / 6, (-9 * f**2 + 6 * f + 3) / 6, f**2 / 2), -1
    )


def unit(values):
    return values / numpy.maximum(numpy.linalg.norm(values, axis=-1, keepdims=True), 1e-9)


class Skin:
    def __init__(self, lines, stations):
        grid = numpy.array([[tuple(line.point(station)) for station in stations] for line in lines])
        grid[:, 0, 1] = grid[:, -1, 1] = 0.0
        wide = numpy.concatenate((grid[:, 1:2] * FLIP, grid, grid[:, -2:-1] * FLIP), axis=1)
        self.control = numpy.concatenate((2 * wide[:1] - wide[1:2], wide, 2 * wide[-1:] - wide[-2:-1]), axis=0)
        self.levels = len(lines) - 1
        self.stations = len(stations) - 1
        s, t = numpy.meshgrid(
            numpy.linspace(0, self.stations, self.stations * 10 + 1),
            numpy.linspace(0, self.levels, self.levels * 10 + 1),
        )
        self.table = numpy.stack((s.ravel(), t.ravel()), -1)
        self.points, self.normals = self.at(self.table)

    def weights(self, value, limit):
        cell = numpy.clip(numpy.floor(value).astype(int), 0, limit - 1)
        return cell, value - cell

    def blend(self, i, j, across, along):
        total = numpy.zeros((len(i), 3))
        for a in range(4):
            for b in range(4):
                total += self.control[j + a, i + b] * (along[:, a] * across[:, b])[:, None]
        return total

    def at(self, params):
        params = numpy.atleast_2d(params)
        i, f = self.weights(params[:, 0], self.stations)
        j, g = self.weights(params[:, 1], self.levels)
        point = self.blend(i, j, basis(f), basis(g))
        ds = self.blend(i, j, slope(f), basis(g))
        dt = self.blend(i, j, basis(f), slope(g))
        return point, unit(numpy.cross(ds, dt))

    def gradient(self, param):
        params = numpy.array([param])
        i, f = self.weights(params[:, 0], self.stations)
        j, g = self.weights(params[:, 1], self.levels)
        return (
            self.blend(i, j, basis(f), basis(g))[0],
            self.blend(i, j, slope(f), basis(g))[0],
            self.blend(i, j, basis(f), slope(g))[0],
        )

    def locate(self, view, a, b, near=None):
        axes, facing = {
            "side": ((0, 2), self.normals[:, 1] > 0.1),
            "front": ((1, 2), self.normals[:, 0] > 0.12),
            "rear": ((1, 2), self.normals[:, 0] < -0.12),
            "top": ((0, 1), self.normals[:, 2] > 0.2),
        }[view]
        target = numpy.array((a, b))
        gap = numpy.sum((self.points[:, axes] - target) ** 2, axis=1)
        gap = numpy.where(facing, gap, 1e9)
        if near is not None:
            low, high = near
            gap = numpy.where((self.table[:, 1] >= low) & (self.table[:, 1] <= high), gap, 1e9)
        param = self.table[int(numpy.argmin(gap))].copy()
        for _ in range(12):
            point, ds, dt = self.gradient(param)
            matrix = numpy.array(((ds[axes[0]], dt[axes[0]]), (ds[axes[1]], dt[axes[1]])))
            if abs(numpy.linalg.det(matrix)) < 1e-9:
                break
            step = numpy.linalg.solve(matrix, target - point[list(axes)])
            param += numpy.clip(step, -0.6, 0.6)
            param[0] = min(self.stations, max(0, param[0]))
            param[1] = min(self.levels, max(0, param[1]))
        return param

    def trace(self, view, outline, spacing=0.034, close=False, near=None):
        points = list(outline) + ([outline[0]] if close else [])
        params = []
        for (a0, b0), (a1, b1) in zip(points, points[1:]):
            count = max(1, math.ceil(math.hypot(a1 - a0, b1 - b0) / spacing))
            for n in range(count):
                params.append(self.locate(view, a0 + (a1 - a0) * n / count, b0 + (b1 - b0) * n / count, near))
        params.append(self.locate(view, *points[-1], near))
        return numpy.array(params)

    def straight(self, start, end, spacing=0.04):
        start, end = numpy.array(start, float), numpy.array(end, float)
        a, b = self.at(numpy.array((start, end)))[0]
        rough = self.at(start + (end - start) * numpy.linspace(0, 1, 40)[:, None])[0]
        count = max(1, math.ceil(numpy.linalg.norm(numpy.diff(rough, axis=0), axis=1).sum() / spacing))
        return start + (end - start) * numpy.linspace(0, 1, count + 1)[:, None]


def rounded(points, radius, steps=5):
    result = []
    count = len(points)
    for i in range(count):
        corner = numpy.array(points[i], float)
        before = numpy.array(points[i - 1], float)
        after = numpy.array(points[(i + 1) % count], float)
        size = radius[i] if isinstance(radius, (list, tuple)) else radius
        back, forth = before - corner, after - corner
        reach = min(size, numpy.linalg.norm(back) * 0.48, numpy.linalg.norm(forth) * 0.48)
        start = corner + back / numpy.linalg.norm(back) * reach
        end = corner + forth / numpy.linalg.norm(forth) * reach
        for step in range(steps + 1):
            t = step / steps
            result.append(tuple(start * (1 - t) ** 2 + corner * 2 * t * (1 - t) + end * t * t))
    return result


class Cutting:
    def __init__(self, skin, density=(2, 2)):
        self.skin = skin
        self.verts = []
        self.edges = []
        self.density = density

    def curve(self, params, close=False):
        first = len(self.verts)
        self.verts.extend(tuple(p) for p in params)
        for n in range(len(params) - 1):
            self.edges.append((first + n, first + n + 1))
        if close:
            self.edges.append((first + len(params) - 1, first))

    def frame(self):
        s, t = self.skin.stations, self.skin.levels
        dense = 5
        for start, end in (((0, 0), (s, 0)), ((s, 0), (s, t)), ((s, t), (0, t)), ((0, t), (0, 0))):
            count = dense * max(1, round(abs(end[0] - start[0]) / 2 + abs(end[1] - start[1]) / 2))
            self.curve(numpy.array(start, float) + (numpy.array(end, float) - start) * numpy.linspace(0, 1, count + 1)[:, None])

    def solve(self):
        self.frame()
        scale = numpy.array(SCALE)
        fixed = numpy.array(self.verts) * scale
        s = numpy.linspace(0, self.skin.stations, self.skin.stations * self.density[0] + 1)[1:-1]
        t = numpy.linspace(0, self.skin.levels, self.skin.levels * self.density[1] + 1)[1:-1]
        fill = numpy.stack(numpy.meshgrid(s, t), -1).reshape(-1, 2) * scale
        keep = numpy.ones(len(fill), bool)
        for start in range(0, len(fill), 400):
            chunk = fill[start : start + 400]
            keep[start : start + 400] = (((chunk[:, None] - fixed[None]) ** 2).sum(-1).min(1)) > 0.011**2
        every = [Vector(p) for p in fixed] + [Vector(p) for p in fill[keep]]
        verts, edges, faces, _, origin, _ = delaunay_2d_cdt(every, self.edges, [], 0, 1e-6)
        walls = {tuple(sorted(edge)) for edge, source in zip(edges, origin) if source}
        self.params = numpy.array([tuple(v) for v in verts]) / scale
        self.params[:, 0] = numpy.clip(self.params[:, 0], 0, self.skin.stations)
        self.params[:, 1] = numpy.clip(self.params[:, 1], 0, self.skin.levels)
        self.faces = [tuple(face) for face in faces]
        owner = {}
        for index, face in enumerate(self.faces):
            for a, b in zip(face, face[1:] + face[:1]):
                owner.setdefault(tuple(sorted((a, b))), []).append(index)
        self.region = [-1] * len(self.faces)
        regions = 0
        for seed in range(len(self.faces)):
            if self.region[seed] >= 0:
                continue
            stack = [seed]
            self.region[seed] = regions
            while stack:
                face = self.faces[stack.pop()]
                for a, b in zip(face, face[1:] + face[:1]):
                    key = tuple(sorted((a, b)))
                    if key in walls:
                        continue
                    for other in owner[key]:
                        if self.region[other] < 0:
                            self.region[other] = regions
                            stack.append(other)
            regions += 1
        self.members = {}
        for index, region in enumerate(self.region):
            self.members.setdefault(region, []).append(index)
        self.spots, self.facing = self.skin.at(self.params)
        return self

    def find(self, param):
        corners = self.params[numpy.array(self.faces)]
        a, b, c = corners[:, 0], corners[:, 1], corners[:, 2]
        p = numpy.array(param, float)
        cross = lambda u, v: u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
        area = cross(b - a, c - a)
        area = numpy.where(numpy.abs(area) < 1e-12, 1e-12, area)
        u, v = cross(b - p, c - p) / area, cross(c - p, a - p) / area
        hits = numpy.nonzero((u >= -1e-9) & (v >= -1e-9) & (1 - u - v >= -1e-9))[0]
        if not len(hits):
            raise ValueError(f"no panel at {param}")
        return self.region[int(hits[0])]

    def area(self, region):
        total = 0.0
        for index in self.members[region]:
            a, b, c = (self.spots[v] for v in self.faces[index])
            total += numpy.linalg.norm(numpy.cross(b - a, c - a)) / 2
        return total

    def loops(self, region):
        count = {}
        for index in self.members[region]:
            face = self.faces[index]
            for a, b in zip(face, face[1:] + face[:1]):
                count[(a, b)] = True
        rim = {}
        for a, b in count:
            if (b, a) not in count:
                rim.setdefault(a, []).append(b)
        loops = []
        while rim:
            start = next(iter(rim))
            loop = [start]
            here = rim[start].pop()
            if not rim[start]:
                del rim[start]
            while here != start:
                loop.append(here)
                following = rim[here].pop()
                if not rim[here]:
                    del rim[here]
                here = following
            loops.append(loop)
        return loops

    def panel(self, region, material, gap=0.0045, roll=0.0035, depth=0.012, lift=0.0, edge=None):
        edge = edge or material
        spots = self.spots.copy()
        facing = self.facing
        rings = []
        for loop in self.loops(region):
            points = self.spots[loop]
            normals = facing[loop]
            seam = numpy.abs(points[:, 1]) < 1e-5
            count = len(loop)
            inward = numpy.zeros((count, 3))
            for n in range(count):
                before, after = n - 1, (n + 1) % count
                sides = []
                for a, b in ((before, n), (n, after)):
                    if seam[a] and seam[b]:
                        continue
                    along = points[b] - points[a]
                    size = numpy.linalg.norm(along)
                    if size > 1e-7:
                        sides.append(numpy.cross(normals[n], along / size))
                if not sides:
                    continue
                direction = unit(sum(sides))
                reach = max(0.45, float(direction @ sides[0]))
                direction = direction / reach
                if seam[n]:
                    direction[1] = 0
                inward[n] = direction
            spots[loop] = points + inward * (gap / 2 + roll)
            rings.append((loop, points, normals, inward, seam))
        bm = bmesh.new()
        layer = bm.verts.layers.float_vector.new("shade")
        rim = bm.verts.layers.float.new("rim")
        made = {}

        def vert(point, normal):
            item = bm.verts.new(point + normal * lift if lift else point)
            item[layer] = Vector(normal)
            return item

        for index in self.members[region]:
            corners = []
            for v in self.faces[index]:
                if v not in made:
                    made[v] = vert(spots[v], facing[v])
                corners.append(made[v])
            face = bm.faces.new(corners)
            face.material_index = slot(material)
            face.smooth = True
        for loop, points, normals, inward, seam in rings:
            rows = [[made[v] for v in loop]]
            for item in rows[0]:
                item[rim] = 1.0
            for share, drop, tilt in ((0.29, 0.29, 0.7), (0.0, 1.0, 1.4), (0.0, None, 1.5)):
                row = []
                for n in range(len(loop)):
                    sink = depth if drop is None else roll * drop
                    side = unit(inward[n]) if numpy.any(inward[n]) else inward[n]
                    normal = unit(normals[n] * math.cos(tilt) - side * math.sin(tilt))
                    row.append(vert(points[n] + inward[n] * (gap / 2 + roll * share) - normals[n] * sink, normal))
                rows.append(row)
            count = len(loop)
            for level, (upper, lower) in enumerate(zip(rows, rows[1:])):
                for n in range(count):
                    m = (n + 1) % count
                    if seam[n] and seam[m]:
                        continue
                    face = bm.faces.new((upper[m], upper[n], lower[n], lower[m]))
                    face.material_index = slot(edge if level == 2 else material)
                    face.smooth = True
        return bm

    def backing(self, regions, sink=0.011, material="seam"):
        bm = bmesh.new()
        made = {}
        rim = {v for region in regions for loop in self.loops(region) for v in loop}
        for region in regions:
            for index in self.members[region]:
                if not rim.intersection(self.faces[index]):
                    continue
                corners = []
                for v in self.faces[index]:
                    if v not in made:
                        made[v] = bm.verts.new(self.spots[v] - self.facing[v] * sink)
                    corners.append(made[v])
                bm.faces.new(corners).material_index = slot(material)
        return bm

    def well(self, region, depth, wall="trim_black", floor="grille", shrink=0.0):
        bm = bmesh.new()
        layer = bm.verts.layers.float_vector.new("shade")
        made = {}
        inward = {}
        for loop in self.loops(region):
            points, normals = self.spots[loop], self.facing[loop]
            for n, v in enumerate(loop):
                along = unit(points[(n + 1) % len(loop)] - points[n - 1])
                inward[v] = numpy.cross(normals[n], along)
        for index in self.members[region]:
            corners = []
            for v in self.faces[index]:
                if v not in made:
                    spot = self.spots[v] - self.facing[v] * depth + inward.get(v, numpy.zeros(3)) * shrink
                    if abs(self.spots[v][1]) < 1e-5:
                        spot[1] = 0
                    made[v] = bm.verts.new(spot)
                    made[v][layer] = Vector(self.facing[v])
                corners.append(made[v])
            bm.faces.new(corners).material_index = slot(floor)
        for loop in self.loops(region):
            tops, feet = [], []
            for v in loop:
                normal = Vector(inward[v])
                for row, spot in ((tops, self.spots[v] - self.facing[v] * 0.004), (feet, made[v].co)):
                    item = bm.verts.new(spot)
                    item[layer] = normal
                    row.append(item)
            for n in range(len(loop)):
                m = (n + 1) % len(loop)
                if abs(self.spots[loop[n]][1]) < 1e-5 and abs(self.spots[loop[m]][1]) < 1e-5:
                    continue
                bm.faces.new((tops[n], tops[m], feet[m], feet[n])).material_index = slot(wall)
        return bm


def ribbon(points, normals, width, height, material, sink=0.0, closed=False, taper=None, sides=3):
    points, normals = numpy.asarray(points, float), unit(numpy.asarray(normals, float))
    count = len(points)
    bm = bmesh.new()
    layer = bm.verts.layers.float_vector.new("shade")
    rows = []
    for n in range(count):
        before = points[n - 1] if closed or n else points[0]
        after = points[(n + 1) % count] if closed or n < count - 1 else points[-1]
        along = unit(after - before)
        across = unit(numpy.cross(normals[n], along))
        share = taper(n / (count - 1)) if taper else 1.0
        row = []
        for k in range(sides * 2 + 1):
            angle = math.pi * k / (sides * 2)
            flat, tall = math.cos(angle), math.sin(angle)
            flat = math.copysign(abs(flat) ** 0.55, flat)
            spot = points[n] - normals[n] * sink + across * flat * width / 2 * share + normals[n] * (tall**0.55 * height * share)
            item = bm.verts.new(spot)
            item[layer] = Vector(unit(across * math.cos(angle) * height + normals[n] * math.sin(angle) * width / 2))
            row.append(item)
        rows.append(row)
    pairs = list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if closed else [])
    for a, b in pairs:
        for k in range(sides * 2):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k])).material_index = slot(material)
    if not closed:
        for row, flip in ((rows[0], False), (rows[-1], True)):
            bm.faces.new(row[::-1] if flip else row).material_index = slot(material)
    for face in bm.faces:
        face.smooth = True
    bm.normal_update()
    votes = sum(face.normal.dot(face.verts[0][layer]) * face.calc_area() for face in bm.faces)
    if votes < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    return bm
