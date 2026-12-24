import math

import numpy as np

import blend
import sculpt
from meshkit import UP, Mesh, along, grow, inset, random_perpendicular, rotate, spherical, unit
from noise import tile_fbm
from paint import Canvas, colour
from plants import EDGE, TEXTURE_SIZE, paint_bark, paint_sprig, plan, sprite_grid, vary


def dot(canvas, centre, radius, tint):
    centre = np.asarray(centre, dtype=np.float64)
    canvas.stroke(centre, centre + np.array([0.0, radius * 0.02]), radius, radius, tint)


def rayed(canvas, rng, centre, radius, petals, tint, heart, slim, belly=0.55, point=0.7):
    start = rng.uniform(0, math.tau)
    for index in range(petals):
        angle = start + math.tau * (index + rng.uniform(-0.12, 0.12)) / petals
        direction = np.array([math.cos(angle), math.sin(angle)])
        canvas.leaf(
            centre + direction * radius * 0.1,
            centre + direction * radius * rng.uniform(0.9, 1.0),
            radius * slim,
            vary(rng, tint, 0.06),
            belly=belly,
            point=point,
            veins=0,
            vein_strength=0,
            rib=np.clip(tint * 1.06, 0, 1),
        )
    if heart is not None:
        dot(canvas, centre, radius * 0.27, heart)


def bloom(canvas, rect, rng, petals, tint, heart, slim, belly=0.55, point=0.7, ground=None):
    u0, v0, u1, v1 = rect
    centre = np.array([(u0 + u1) / 2, (v0 + v1) / 2])
    radius = (u1 - u0) * 0.47
    if ground is not None:
        dot(canvas, centre, radius * 0.62, ground)
    rayed(canvas, rng, centre, radius, petals, tint, heart, slim, belly=belly, point=point)


def cluster(canvas, rect, rng, tint, count, size):
    u0, v0, u1, v1 = rect
    centre = np.array([(u0 + u1) / 2, (v0 + v1) / 2])
    radius = (u1 - u0) * 0.47
    dot(canvas, centre, radius * 0.5, tint * 0.86)
    for _ in range(count):
        angle = rng.uniform(0, math.tau)
        reach = radius * (1 - size) * math.sqrt(rng.uniform(0, 1))
        spot = centre + np.array([math.cos(angle), math.sin(angle)]) * reach
        dot(canvas, spot, radius * size * rng.uniform(0.8, 1.1), vary(rng, tint, 0.08))


BLOOMS = [
    lambda canvas, rect, rng: bloom(canvas, rect, rng, 5, colour(252, 212, 30), colour(232, 160, 22), 0.46, belly=0.62, point=0.5, ground=colour(250, 204, 26)),
    lambda canvas, rect, rng: bloom(canvas, rect, rng, 13, colour(248, 184, 26), colour(176, 104, 22), 0.16, ground=colour(244, 176, 24)),
    lambda canvas, rect, rng: bloom(canvas, rect, rng, 16, colour(248, 248, 240), colour(240, 194, 36), 0.13, ground=colour(244, 244, 236)),
    lambda canvas, rect, rng: cluster(canvas, rect, rng, colour(242, 242, 230), 22, 0.2),
    lambda canvas, rect, rng: bloom(canvas, rect, rng, 5, colour(142, 116, 226), colour(226, 214, 246), 0.4, belly=0.5, point=0.6, ground=colour(136, 110, 220)),
    lambda canvas, rect, rng: bloom(canvas, rect, rng, 5, colour(48, 84, 214), colour(214, 226, 252), 0.38, belly=0.6, point=0.5, ground=colour(46, 80, 208)),
    lambda canvas, rect, rng: bloom(canvas, rect, rng, 5, colour(232, 112, 158), colour(250, 214, 224), 0.36, belly=0.66, point=0.45, ground=colour(228, 106, 152)),
    lambda canvas, rect, rng: cluster(canvas, rect, rng, colour(206, 80, 138), 20, 0.22),
]
GOLD = [7, 3, 4, 2, 1, 0, 1, 1]
VIOLET = [1, 0, 2, 2, 5, 3, 3, 4]
PATCHES = {
    "meadow_gold": (GOLD, 128, (0.024, 0.04), (0.045, 0.11)),
    "meadow_violet": (VIOLET, 128, (0.024, 0.04), (0.045, 0.11)),
    "sprig_gold": (GOLD, 56, (0.055, 0.08), (0.1, 0.18)),
    "sprig_violet": (VIOLET, 56, (0.055, 0.08), (0.1, 0.18)),
}


def flowers():
    canvas = Canvas(TEXTURE_SIZE, 601)
    painter = np.random.default_rng(602)
    cells = sprite_grid(4, 2, 0.5)
    for cell, paint_bloom in zip(cells, BLOOMS):
        box = inset(cell, EDGE)
        canvas.clip = box
        paint_bloom(canvas, box, painter)
    sprites = [inset(cell, EDGE / 2) for cell in cells]
    meshes = []
    for slot, (name, (weights, count, sizes, heights)) in enumerate(PATCHES.items()):
        rng = np.random.default_rng(611 + slot * 7)
        mesh = Mesh(name, (slot * 1.4, 0.0, 0.0))
        share = np.array(weights, dtype=np.float64)
        share /= share.sum()
        for index in range(count):
            ring = math.sqrt((index + 0.5) / count)
            azimuth = index * 2.399963 + rng.uniform(-0.5, 0.5)
            reach = 0.5 * ring * rng.uniform(0.82, 1.0)
            size = rng.uniform(*sizes)
            height = rng.uniform(*heights) * (1 - 0.45 * ring)
            turn = rng.uniform(0, math.tau)
            heading = spherical(turn, math.radians(rng.uniform(-34, 34)))
            centre = np.array([math.cos(azimuth) * reach, math.sin(azimuth) * reach, height])
            mesh.card(
                "flowers",
                rng,
                centre - heading * size / 2,
                heading,
                size,
                size,
                sprites[int(rng.choice(len(sprites), p=share))],
                roll=rng.uniform(-0.6, 0.6),
                droop=0.0,
                rows=1,
            )
        mesh.card("flowers", rng, (0.0, 0.0, 0.0), spherical(0.0, 0.0), 0.02, 0.02, sprites[0], droop=0.0, rows=1)
        meshes.append(mesh)
    return plan(meshes, canvas, 1.25, {"flowers"})


def alpenrose():
    canvas = Canvas(TEXTURE_SIZE, 701)
    painter = np.random.default_rng(702)
    cells = sprite_grid(3, 2, 0.0)
    tones = [colour(58, 106, 52), colour(72, 120, 56), colour(50, 94, 50)]
    wood = colour(104, 80, 60)
    pink = colour(214, 58, 104)
    for index, cell in enumerate(cells):
        box = inset(cell, EDGE)
        paint_sprig(canvas, box, painter, tones[index % 3], wood, int(painter.integers(9, 12)), 0.1, 0.3, belly=0.5, point=0.7, veins=0, shoots=2)
        if index < 3:
            u0, v0, u1, v1 = box
            width, height = u1 - u0, v1 - v0
            for _ in range(int(painter.integers(7, 10))):
                spot = np.array([u0 + width * painter.uniform(0.2, 0.8), v0 + height * painter.uniform(0.6, 0.93)])
                rayed(canvas, painter, spot, width * painter.uniform(0.085, 0.115), 5, vary(painter, pink, 0.1), colour(250, 190, 200), 0.4, belly=0.6, point=0.5)
    sprites = [inset(cell, EDGE / 2) for cell in cells]
    meshes = []
    for slot, (name, first) in enumerate((("alpenrose_bloom", 0), ("alpenrose_green", 3))):
        rng = np.random.default_rng(711 + slot)
        mesh = Mesh(name, (slot * 1.4, 0.0, 0.0))
        count = 66
        for index in range(count):
            ring = math.sqrt((index + 0.5) / count)
            azimuth = index * 2.399963 + rng.uniform(-0.3, 0.3)
            reach = 0.36 * ring
            base = np.array([math.cos(azimuth) * reach, math.sin(azimuth) * reach, 0.2 * (1 - ring * ring)])
            direction = spherical(azimuth + rng.uniform(-0.4, 0.4), math.radians(84 - 58 * ring + rng.uniform(-8, 8)))
            size = rng.uniform(0.2, 0.28)
            mesh.card(
                "shrub",
                rng,
                base,
                direction,
                size,
                size * 0.82,
                sprites[first + int(rng.integers(3))],
                roll=rng.uniform(-0.45, 0.45),
                droop=rng.uniform(0.1, 0.5),
                rows=2,
            )
        meshes.append(mesh)
    return plan(meshes, canvas, 1.5, {"shrub"})


def needles(canvas, rect, rng, tones, young, wood):
    canvas.clip = rect
    u0, v0, u1, v1 = rect
    width, height = u1 - u0, v1 - v0
    lean = rng.uniform(-0.08, 0.08)

    def shoot(origin, angle, length, count, reach):
        heading = np.array([math.sin(angle), math.cos(angle)])
        canvas.stroke(origin, origin + heading * length, width * 0.022, width * 0.012, wood)
        for index in range(count):
            share = (index + 0.5) / count
            spot = origin + heading * length * (0.12 + 0.88 * share)
            side = 1 if index % 2 else -1
            turn = angle + side * rng.uniform(0.35, 1.05) * (1 - 0.5 * share)
            tip = spot + reach * rng.uniform(0.7, 1.1) * np.array([math.sin(turn), math.cos(turn)])
            canvas.leaf(spot, tip, width * 0.016, vary(rng, tones[int(rng.integers(len(tones)))], 0.12), belly=0.5, point=0.6, veins=0, vein_strength=0)
        for _ in range(9):
            turn = angle + rng.uniform(-0.5, 0.5)
            tip = origin + heading * length + reach * rng.uniform(0.7, 1.0) * np.array([math.sin(turn), math.cos(turn)])
            canvas.leaf(origin + heading * length, tip, width * 0.016, vary(rng, young, 0.1), belly=0.5, point=0.6, veins=0, vein_strength=0)

    base = np.array([u0 + width * 0.5, v0 + height * 0.01])
    reach = width * 0.24
    shoot(base, lean, height * 0.7, 60, reach)
    for side in (-1, 1):
        origin = base + height * rng.uniform(0.12, 0.3) * np.array([math.sin(lean), math.cos(lean)])
        shoot(origin, lean + side * rng.uniform(0.45, 0.7), height * rng.uniform(0.4, 0.52), 36, reach * 0.9)


def arve():
    canvas = Canvas(TEXTURE_SIZE, 801)
    painter = np.random.default_rng(802)
    paint_bark(canvas, (0.0, 0.0, 1.0, 0.125), colour(122, 104, 88), colour(62, 52, 46), cells=(4, 14), cracks=0.25)
    cells = sprite_grid(3, 2, 0.125)
    tones = [colour(56, 90, 46), colour(68, 104, 52), colour(47, 77, 42)]
    young = colour(74, 110, 84)
    for cell in cells:
        needles(canvas, inset(cell, EDGE), painter, tones, young, colour(84, 66, 52))
    sprites = [inset(cell, EDGE / 2) for cell in cells]
    band = (EDGE, 0.125 - EDGE)
    rng = np.random.default_rng(811)
    mesh = Mesh("arve")
    trunk = grow(rng, (0.0, 0.0, 0.0), UP, 0.9, 7, wander=0.02)
    mesh.tube("tree", trunk, [0.03, 0.026, 0.023, 0.02, 0.017, 0.013, 0.009, 0.005], 6, band)

    def tuft(base, direction, size):
        mesh.card("tree", rng, base, direction, size, size * 0.78, sprites[int(rng.integers(len(sprites)))], roll=rng.uniform(-0.7, 0.7), droop=rng.uniform(-0.3, 0.2), rows=1)

    levels = 9
    for level in range(levels):
        rise = (level + 0.5) / levels
        height = 0.2 + 0.68 * rise
        girth = math.sin(math.pi * (0.16 + 0.8 * rise)) ** 0.8
        boughs = 4 if level < 6 else 3
        turn = rng.uniform(0, math.tau)
        for bough in range(boughs):
            azimuth = turn + math.tau * bough / boughs + rng.uniform(-0.35, 0.35)
            length = 0.2 * girth * rng.uniform(0.8, 1.15) + 0.03
            origin = along(trunk, height / 0.9 * rng.uniform(0.96, 1.0))
            points = grow(rng, origin, spherical(azimuth, math.radians(rng.uniform(-6, 18))), length, 3, pull=UP, pull_strength=1.1, wander=0.05)
            mesh.tube("tree", points, np.linspace(0.009, 0.004, 4), 3, band, closed_tip=False)
            heading = unit(points[-1] - points[-2])
            for _ in range(3):
                spot = along(points, rng.uniform(0.3, 1.0))
                side = rotate(heading, random_perpendicular(rng, heading), rng.uniform(0.5, 1.1))
                tuft(spot, unit(side + UP * 0.5), rng.uniform(0.15, 0.2))
            tuft(points[-1], unit(heading + UP * 0.7), rng.uniform(0.17, 0.22))
    for _ in range(4):
        tuft(trunk[-1] - UP * 0.04, unit(UP + rng.normal(size=3) * 0.35), rng.uniform(0.15, 0.19))
    return plan([mesh], canvas, 1.5, {"tree"})


def quad(mesh, corners, rect, flip=False):
    part = mesh.part("house")
    first = len(part["points"])
    u0, v0, u1, v1 = rect
    if flip:
        u0, u1 = u1, u0
    for corner, coord in zip(corners, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
        part["points"].append(np.asarray(corner, dtype=np.float64))
        part["coords"].append(coord)
    part["faces"].append((first, first + 1, first + 2, first + 3))


def gable(mesh, left, right, peak, rect):
    part = mesh.part("house")
    first = len(part["points"])
    u0, v0, u1, v1 = rect
    for corner, coord in zip((left, right, peak), ((u0, v0), (u1, v0), ((u0 + u1) / 2, v1))):
        part["points"].append(np.asarray(corner, dtype=np.float64))
        part["coords"].append(coord)
    part["faces"].append((first, first + 1, first + 2))


def walls(mesh, half_x, half_y, low, high, front, side, back=None):
    back = back or side
    quad(mesh, [(-half_x, -half_y, low), (half_x, -half_y, low), (half_x, -half_y, high), (-half_x, -half_y, high)], front)
    quad(mesh, [(half_x, half_y, low), (-half_x, half_y, low), (-half_x, half_y, high), (half_x, half_y, high)], back)
    quad(mesh, [(half_x, -half_y, low), (half_x, half_y, low), (half_x, half_y, high), (half_x, -half_y, high)], side)
    quad(mesh, [(-half_x, half_y, low), (-half_x, -half_y, low), (-half_x, -half_y, high), (-half_x, half_y, high)], side)


def roof(mesh, half_x, half_y, eave, ridge, thick, tiles, edge):
    for side in (-1, 1):
        low = (side * half_x, eave)
        quad(mesh, [(low[0], -half_y, low[1]), (low[0], half_y, low[1]), (0.0, half_y, ridge), (0.0, -half_y, ridge)], tiles, flip=side < 0)
        quad(mesh, [(low[0], -half_y, low[1] - thick), (low[0], half_y, low[1] - thick), (low[0], half_y, low[1]), (low[0], -half_y, low[1])], edge)
        for end in (-1, 1):
            quad(mesh, [(low[0], end * half_y, low[1] - thick), (0.0, end * half_y, ridge - thick), (0.0, end * half_y, ridge), (low[0], end * half_y, low[1])], edge)


def box(mesh, low, high, rect, lid=None):
    x0, y0, z0 = low
    x1, y1, z1 = high
    quad(mesh, [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], rect)
    quad(mesh, [(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)], rect)
    quad(mesh, [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], rect)
    quad(mesh, [(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], rect)
    quad(mesh, [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], lid or rect)


def streaks(canvas, shape, cells):
    return tile_fbm(shape[0], shape[1], cells[0], cells[1], 3, canvas.rng)


def paint(canvas, rect, painter):
    canvas.clip = rect
    canvas.fill(rect, painter)


def logs(canvas, rect, rows, light, dark):
    u0, v0, u1, v1 = rect
    tones = canvas.rng.uniform(0.0, 1.0, rows + 1)

    def painter(grid_u, grid_v, grain):
        course = (grid_v - v0) / (v1 - v0) * rows
        row = np.clip(course.astype(int), 0, rows)
        round_ = np.sin(math.pi * (course - row)) ** 0.6
        weather = streaks(canvas, grid_u.shape, (2, 14))
        blend_ = np.clip(tones[row] * 0.6 + weather * 0.6 - 0.1, 0, 1)[..., None]
        tint = dark * (1 - blend_) + light * blend_
        return tint * (0.4 + 0.6 * round_)[..., None] * (0.86 + 0.28 * grain)[..., None]

    paint(canvas, rect, painter)


def planks(canvas, rect, columns, light, dark):
    u0, v0, u1, v1 = rect
    tones = canvas.rng.uniform(0.0, 1.0, columns + 1)

    def painter(grid_u, grid_v, grain):
        course = (grid_u - u0) / (u1 - u0) * columns
        column = np.clip(course.astype(int), 0, columns)
        gap = np.clip(np.minimum(course - column, column + 1 - course) * 9, 0, 1)
        weather = streaks(canvas, grid_u.shape, (12, 3))
        blend_ = np.clip(tones[column] * 0.6 + weather * 0.6 - 0.1, 0, 1)[..., None]
        tint = dark * (1 - blend_) + light * blend_
        return tint * (0.5 + 0.5 * gap)[..., None] * (0.86 + 0.28 * grain)[..., None]

    paint(canvas, rect, painter)


def courses(canvas, rect, rows, columns, light, dark, joint, lap=0.0):
    u0, v0, u1, v1 = rect
    tones = canvas.rng.uniform(0.0, 1.0, (rows + 1, columns + 2))

    def painter(grid_u, grid_v, grain):
        course = (grid_v - v0) / (v1 - v0) * rows
        row = np.clip(course.astype(int), 0, rows)
        across = (grid_u - u0) / (u1 - u0) * columns + (row % 2) * 0.5
        column = np.clip(across.astype(int), 0, columns + 1)
        inside = np.minimum(np.minimum(course - row, row + 1 - course) * rows / columns * 2.2, np.minimum(across - column, column + 1 - across))
        mortar = np.clip(inside * 14, 0, 1)
        blend_ = np.clip(tones[row, column] * 0.75 + grain * 0.4 - 0.05, 0, 1)[..., None]
        tint = dark * (1 - blend_) + light * blend_
        shade = 1 - lap * (1 - (course - row))
        return (tint * mortar[..., None] + joint * (1 - mortar)[..., None]) * shade[..., None] * (0.9 + 0.2 * grain)[..., None]

    paint(canvas, rect, painter)


def plain(canvas, rect, tint, rough=0.12):
    def painter(grid_u, grid_v, grain):
        return np.broadcast_to(tint, grid_u.shape + (3,)) * (1 - rough / 2 + rough * grain)[..., None]

    paint(canvas, rect, painter)


def within(rect, left, bottom, right, top):
    u0, v0, u1, v1 = rect
    return (u0 + (u1 - u0) * left, v0 + (v1 - v0) * bottom, u0 + (u1 - u0) * right, v0 + (v1 - v0) * top)


def window(canvas, rect, shutter, frame=colour(232, 228, 214)):
    plain(canvas, within(rect, -0.42, 0.0, 0.0, 1.0), shutter, 0.2)
    plain(canvas, within(rect, 1.0, 0.0, 1.42, 1.0), shutter, 0.2)
    plain(canvas, rect, frame, 0.06)
    for left in (0.1, 0.55):
        plain(canvas, within(rect, left, 0.1, left + 0.35, 0.9), colour(38, 46, 54), 0.3)


def barn():
    canvas = Canvas(TEXTURE_SIZE, 901)
    light, dark = colour(92, 62, 40), colour(40, 28, 22)
    front = (0.0, 0.5, 0.5, 1.0)
    side = (0.5, 0.5, 1.0, 1.0)
    tiles = (0.0, 0.0, 0.5, 0.5)
    stone = (0.5, 0.25, 1.0, 0.5)
    board = (0.5, 0.0, 1.0, 0.25)
    logs(canvas, front, 11, light, dark)
    logs(canvas, side, 11, light, dark)
    planks(canvas, within(front, 0.36, 0.0, 0.64, 0.74), 4, colour(88, 62, 42), colour(40, 28, 22))
    plain(canvas, within(front, 0.33, 0.74, 0.67, 0.79), colour(34, 24, 20), 0.3)
    courses(canvas, tiles, 9, 7, colour(150, 146, 140), colour(96, 94, 90), colour(52, 50, 50), lap=0.45)
    for _ in range(9):
        spot = np.array([canvas.rng.uniform(0.05, 0.45), canvas.rng.uniform(0.05, 0.45)])
        canvas.clip = inset(tiles, EDGE)
        dot(canvas, spot, canvas.rng.uniform(0.012, 0.02), vary(canvas.rng, colour(166, 164, 156), 0.1))
    courses(canvas, stone, 4, 7, colour(176, 172, 162), colour(118, 114, 106), colour(70, 66, 60))
    planks(canvas, board, 14, colour(96, 68, 46), colour(44, 32, 24))
    half_x, half_y = 2.5, 2.2
    mesh = Mesh("barn")
    walls(mesh, half_x + 0.08, half_y + 0.08, 0.0, 0.55, inset(stone, EDGE), inset(stone, EDGE))
    walls(mesh, half_x, half_y, 0.55, 2.75, inset(front, EDGE), inset(side, EDGE))
    for end in (-1, 1):
        gable(mesh, (-half_x * end, end * half_y, 2.75), (half_x * end, end * half_y, 2.75), (0.0, end * half_y, 3.95), inset(within(board, 0.0, 0.0, 0.5, 1.0), EDGE))
    roof(mesh, half_x + 0.65, half_y + 0.55, 2.52, 4.08, 0.14, inset(tiles, EDGE), inset(within(board, 0.0, 0.0, 0.5, 0.2), EDGE))
    scale(mesh, 1 / (2 * (half_x + 0.65)))
    return plan([mesh], canvas, 1.3, set())


def chalet():
    canvas = Canvas(TEXTURE_SIZE, 951)
    light, dark = colour(112, 74, 44), colour(52, 34, 24)
    red, green = colour(150, 40, 34), colour(52, 92, 58)
    lower_front = (0.0, 0.75, 0.5, 1.0)
    lower_side = (0.5, 0.75, 1.0, 1.0)
    upper_front = (0.0, 0.5, 0.5, 0.75)
    upper_side = (0.5, 0.5, 1.0, 0.75)
    tiles = (0.0, 0.0, 0.5, 0.5)
    peak = (0.5, 0.25, 1.0, 0.5)
    rail = (0.5, 0.12, 1.0, 0.25)
    trim = (0.5, 0.0, 0.66, 0.12)
    flue = (0.66, 0.0, 0.8, 0.12)
    flag = (0.8, 0.0, 0.9, 0.12)
    plain(canvas, flag, colour(214, 38, 30), 0.08)
    plain(canvas, within(flag, 0.4, 0.2, 0.6, 0.8), colour(246, 246, 242), 0.04)
    plain(canvas, within(flag, 0.2, 0.4, 0.8, 0.6), colour(246, 246, 242), 0.04)
    for rect in (lower_front, lower_side):
        plain(canvas, rect, colour(226, 220, 204), 0.1)
        courses(canvas, within(rect, 0.0, 0.0, 1.0, 0.16), 2, 9, colour(170, 166, 156), colour(120, 116, 108), colour(74, 70, 64))
    plain(canvas, within(lower_front, 0.44, 0.0, 0.56, 0.8), colour(70, 46, 30), 0.3)
    for left in (0.14, 0.72):
        window(canvas, within(lower_front, left, 0.36, left + 0.14, 0.8), green)
    for left in (0.16, 0.46, 0.76):
        window(canvas, within(lower_side, left, 0.36, left + 0.1, 0.8), green)
    for rect in (upper_front, upper_side):
        logs(canvas, rect, 9, light, dark)
    for left in (0.1, 0.33, 0.57, 0.8):
        window(canvas, within(upper_front, left, 0.3, left + 0.1, 0.8), red)
    for left in (0.16, 0.46, 0.76):
        window(canvas, within(upper_side, left, 0.3, left + 0.09, 0.8), red)
    planks(canvas, peak, 22, light, dark)
    for left in (0.37, 0.53):
        window(canvas, within(peak, left, 0.14, left + 0.09, 0.48), red)
    courses(canvas, tiles, 13, 10, colour(132, 122, 110), colour(78, 70, 64), colour(44, 40, 38), lap=0.5)
    planks(canvas, rail, 34, colour(120, 82, 50), colour(60, 40, 28))
    box_band = within(rail, 0.0, 0.62, 1.0, 1.0)
    plain(canvas, box_band, colour(60, 96, 48), 0.5)
    canvas.clip = box_band
    for _ in range(150):
        spot = np.array([canvas.rng.uniform(box_band[0], box_band[2]), canvas.rng.uniform(box_band[1], box_band[3])])
        dot(canvas, spot, canvas.rng.uniform(0.004, 0.008), vary(canvas.rng, colour(214, 40, 44), 0.12))
    planks(canvas, trim, 6, colour(84, 56, 36), colour(40, 28, 22))
    courses(canvas, flue, 4, 4, colour(206, 200, 188), colour(150, 146, 136), colour(96, 92, 86))
    half_x, half_y = 4.5, 4.0
    deck = -half_y - 1.0
    mesh = Mesh("chalet")
    walls(mesh, half_x, half_y, 0.0, 2.6, inset(lower_front, EDGE), inset(lower_side, EDGE), inset(lower_side, EDGE))
    walls(mesh, half_x + 0.06, half_y + 0.06, 2.6, 5.0, inset(upper_front, EDGE), inset(upper_side, EDGE), inset(upper_side, EDGE))
    for end in (-1, 1):
        gable(mesh, (-(half_x + 0.06) * end, end * (half_y + 0.06), 5.0), ((half_x + 0.06) * end, end * (half_y + 0.06), 5.0), (0.0, end * (half_y + 0.06), 7.2), inset(peak, EDGE))
    roof(mesh, half_x + 1.3, half_y + 1.25, 4.42, 7.42, 0.2, inset(tiles, EDGE), inset(trim, EDGE))
    box(mesh, (-half_x - 0.2, deck, 2.5), (half_x + 0.2, -half_y, 2.62), inset(trim, EDGE))
    quad(mesh, [(-half_x - 0.2, deck, 2.62), (half_x + 0.2, deck, 2.62), (half_x + 0.2, deck, 3.6), (-half_x - 0.2, deck, 3.6)], inset(rail, EDGE))
    for side in (-1, 1):
        quad(mesh, [(side * (half_x + 0.2), deck, 2.62), (side * (half_x + 0.2), -half_y, 2.62), (side * (half_x + 0.2), -half_y, 3.6), (side * (half_x + 0.2), deck, 3.6)], inset(within(rail, 0.0, 0.0, 0.14, 0.6), EDGE))
    box(mesh, (1.6, 0.6, 6.0), (2.3, 1.3, 7.7), inset(flue, EDGE))
    quad(mesh, [(2.9, deck, 3.75), (2.9, deck - 1.25, 3.75), (2.9, deck - 1.25, 5.0), (2.9, deck, 5.0)], inset(flag, EDGE))
    quad(mesh, [(2.86, deck + 0.3, 5.0), (2.86, deck - 1.4, 5.0), (2.86, deck - 1.4, 5.07), (2.86, deck + 0.3, 5.07)], inset(trim, EDGE))
    scale(mesh, 1 / (2 * (half_x + 1.3)))
    return plan([mesh], canvas, 1.3, set())


def arched(canvas, rect, tint):
    u0, v0, u1, v1 = rect
    plain(canvas, (u0, v0, u1, v1 - (u1 - u0) / 2), tint, 0.2)
    canvas.clip = (u0, v0, u1, v1)
    dot(canvas, ((u0 + u1) / 2, v1 - (u1 - u0) / 2), (u1 - u0) / 2, tint)


def church():
    canvas = Canvas(TEXTURE_SIZE, 981)
    plaster = colour(236, 232, 222)
    glass = colour(48, 56, 66)
    nave = (0.0, 0.5, 0.5, 1.0)
    tower = (0.5, 0.0, 0.75, 1.0)
    end = (0.75, 0.5, 1.0, 1.0)
    tiles = (0.0, 0.0, 0.5, 0.5)
    spire = (0.75, 0.25, 1.0, 0.5)
    trim = (0.75, 0.0, 1.0, 0.25)
    for rect in (nave, tower, end):
        plain(canvas, rect, plaster, 0.08)
        courses(canvas, within(rect, 0.0, 0.0, 1.0, 0.06 if rect is tower else 0.1), 2, 6, colour(176, 172, 162), colour(124, 120, 112), colour(80, 76, 70))
    for left in (0.14, 0.43, 0.72):
        arched(canvas, within(nave, left, 0.3, left + 0.12, 0.82), glass)
    arched(canvas, within(end, 0.4, 0.3, 0.6, 0.62), glass)
    canvas.clip = end
    dot(canvas, within(end, 0.5, 0.78, 0.5, 0.78)[:2], 0.03, glass)
    arched(canvas, within(tower, 0.32, 0.0, 0.68, 0.11), colour(84, 56, 36))
    for low in (0.3, 0.5):
        arched(canvas, within(tower, 0.42, low, 0.58, low + 0.07), glass)
    canvas.clip = tower
    face = np.array(within(tower, 0.5, 0.75, 0.5, 0.75)[:2])
    dot(canvas, face, 0.055, colour(40, 40, 44))
    dot(canvas, face, 0.046, colour(244, 240, 226))
    canvas.stroke(face, face + np.array([0.0, 0.034]), 0.006, 0.004, colour(30, 30, 34))
    canvas.stroke(face, face + np.array([0.024, 0.0]), 0.006, 0.004, colour(30, 30, 34))
    for left in (0.2, 0.6):
        arched(canvas, within(tower, left, 0.86, left + 0.2, 0.97), colour(26, 26, 30))
    courses(canvas, tiles, 14, 10, colour(92, 82, 74), colour(52, 46, 42), colour(30, 28, 26), lap=0.5)
    courses(canvas, spire, 16, 6, colour(84, 92, 92), colour(46, 52, 54), colour(28, 30, 32), lap=0.5)
    planks(canvas, trim, 6, colour(150, 146, 138), colour(100, 96, 90))
    half_x, half_y, eave, ridge = 4.2, 7.0, 7.0, 11.6
    mesh = Mesh("church")
    walls(mesh, half_x, half_y, 0.0, eave, inset(end, EDGE), inset(nave, EDGE))
    for side in (-1, 1):
        gable(mesh, (-half_x * side, side * half_y, eave), (half_x * side, side * half_y, eave), (0.0, side * half_y, ridge), inset(within(end, 0.0, 0.62, 1.0, 1.0), EDGE))
    roof(mesh, half_x + 0.5, half_y + 0.4, eave - 0.3, ridge + 0.2, 0.2, inset(tiles, EDGE), inset(trim, EDGE))
    side_, low, high, apex = 2.3, 0.0, 18.0, 29.0
    centre = -half_y - side_ + 0.4
    walls_tower = [(-side_, centre - side_), (side_, centre - side_), (side_, centre + side_), (-side_, centre + side_)]
    for index in range(4):
        a = walls_tower[index]
        b = walls_tower[(index + 1) % 4]
        quad(mesh, [(a[0], a[1], low), (b[0], b[1], low), (b[0], b[1], high), (a[0], a[1], high)], inset(tower, EDGE))
    rim = [(x * 1.12, centre + (y - centre) * 1.12) for x, y in walls_tower]
    for index in range(4):
        a = rim[index]
        b = rim[(index + 1) % 4]
        gable(mesh, (a[0], a[1], high - 0.2), (b[0], b[1], high - 0.2), (0.0, centre, apex), inset(spire, EDGE))
    scale(mesh, 1 / (2 * (half_y + 0.4) + 2 * side_ - 0.4))
    return plan([mesh], canvas, 1.3, set())


def scale(mesh, amount):
    for part in mesh.parts.values():
        part["points"] = [point * amount for point in part["points"]]


LIMESTONE = {
    "rock-block": {
        "seed": 211,
        "extent": (0.5, 0.4, 0.36),
        "lumps": 0.4,
        "cuts": 13,
        "bias": (1.0, 1.0, 0.45),
        "depth": (0.6, 0.88),
        "strata": 0.04,
        "top": 0.72,
        "triangles": 420,
    },
    "rock-ledge": {
        "seed": 223,
        "extent": (0.5, 0.42, 0.24),
        "lumps": 0.35,
        "cuts": 10,
        "bias": (1.0, 1.0, 0.1),
        "depth": (0.62, 0.9),
        "strata": 0.05,
        "top": 0.6,
        "triangles": 380,
    },
    "rock-erratic": {
        "seed": 239,
        "extent": (0.5, 0.45, 0.5),
        "lumps": 0.6,
        "cuts": 14,
        "bias": (1.0, 1.0, 0.7),
        "depth": (0.58, 0.86),
        "strata": 0.025,
        "top": None,
        "triangles": 640,
    },
    "rock-crag": {
        "seed": 257,
        "extent": (0.5, 0.42, 0.37),
        "lumps": 0.75,
        "cuts": 20,
        "bias": (1.0, 1.0, 0.4),
        "depth": (0.5, 0.84),
        "strata": 0.018,
        "top": None,
        "triangles": 820,
    },
}


def sculpted(name):
    def build(stem):
        spec = LIMESTONE[name]
        directions, faces = sculpt.icosphere(7)
        points = sculpt.rock_surface(directions, spec)
        high = blend.mesh_object("source", points, faces)
        high.data.materials.append(sculpt.rock_material())
        low = sculpt.reduce(points, faces, name, spec["triangles"])
        sculpt.finish(high, low, stem, 1.0, "rock")
        return []

    return build


SCULPTS = {name: sculpted(name) for name in LIMESTONE}

BUILDERS = {
    "flowers": flowers,
    "alpenrose": alpenrose,
    "arve": arve,
    "barn": barn,
    "chalet": chalet,
    "church": church,
}
