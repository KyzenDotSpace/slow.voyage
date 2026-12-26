import sys
from pathlib import Path

import numpy as np
from PIL import Image

import asphalt
import ground_detail
import lamp_lens
import rock
from tiling import encode_colour, encode_normal

ROOT = Path(__file__).resolve().parents[3]
ASSETS = ROOT / 'src' / 'assets'
SURFACES = ROOT / '.review' / 'surfaces'


def grey_image(tone):
    return Image.fromarray(encode_colour(np.repeat(tone[..., None], 3, axis=2)), 'RGB')


def write_rock(folder):
    colour, normal = rock.surface()
    Image.fromarray(encode_colour(colour), 'RGB').save(folder / 'rock-albedo.png')
    Image.fromarray(encode_normal(normal), 'RGB').save(folder / 'rock-normal.png')


def write_asphalt(folder, finished):
    tone, normal, orm = asphalt.surface()
    grey_image(tone).save(folder / 'asphalt-albedo.png')
    Image.fromarray(encode_normal(normal), 'RGB').save(folder / 'asphalt-normal.png')
    Image.fromarray(encode_colour(orm), 'RGB').save(finished / 'asphalt-orm.webp', quality=70, method=6)


def write_lamp_lens(folder):
    Image.fromarray(encode_normal(lamp_lens.surface()), 'RGB').save(folder / 'lamp-lens.png')


def write_ground_detail(folder):
    grey_image(ground_detail.surface()).save(folder / 'ground-detail.png')


def main():
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else SURFACES
    finished = folder if len(sys.argv) > 1 else ASSETS
    folder.mkdir(parents=True, exist_ok=True)
    write_rock(folder)
    write_asphalt(folder, finished)
    write_ground_detail(folder)
    write_lamp_lens(folder)
    for name in (
        'rock-albedo.png',
        'rock-normal.png',
        'asphalt-albedo.png',
        'asphalt-normal.png',
        'ground-detail.png',
        'lamp-lens.png',
    ):
        print(name, (folder / name).stat().st_size)
    print('asphalt-orm.webp', (finished / 'asphalt-orm.webp').stat().st_size)


if __name__ == '__main__':
    main()
