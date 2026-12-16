import numpy as np

SIZE = 256
CELLS = 2
RINGS = 5
RIB_COUNT = 16
CUP_TILT = 0.55
RIB_TILT = 0.35


def reflector_cups(size, cells, rings):
    grid = (np.arange(size) + 0.5) / size * cells
    u = grid[None, :] * np.ones((size, 1))
    v = grid[:, None] * np.ones((1, size))
    local_u = u - np.floor(u) - 0.5
    local_v = v - np.floor(v) - 0.5
    reach = np.hypot(local_u, local_v) / 0.5
    stepped = np.floor(np.clip(reach, 0, 0.999) * rings) / rings + 0.5 / rings
    slope = np.where(reach < 1, stepped, 1.0) * CUP_TILT
    facet = np.cos(np.clip(reach, 0, 1) * rings * np.pi) * 0.08
    angle = np.arctan2(local_v, local_u)
    inside = reach < 1
    tilt_u = np.where(inside, -np.cos(angle) * (slope + facet), 0.0)
    tilt_v = np.where(inside, -np.sin(angle) * (slope + facet), 0.0)
    corner = ~inside
    corner_u = np.sign(local_u) * np.abs(local_u) * 0.6
    corner_v = np.sign(local_v) * np.abs(local_v) * 0.6
    tilt_u = np.where(corner, corner_u, tilt_u)
    tilt_v = np.where(corner, corner_v, tilt_v)
    return tilt_u, tilt_v


def ribs(size, count):
    u = (np.arange(size) + 0.5) / size * count
    local = u - np.floor(u) - 0.5
    flute = np.sin(local * np.pi) * RIB_TILT
    return np.broadcast_to(flute[None, :], (size, size))


def surface():
    cup_u, cup_v = reflector_cups(SIZE, CELLS, RINGS)
    rib = ribs(SIZE, RIB_COUNT)
    tilt_u = cup_u * 0.8 + rib * 0.45
    tilt_v = cup_v * 0.8
    normal = np.stack([tilt_u, tilt_v, np.ones_like(tilt_u)], axis=2)
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    return normal
