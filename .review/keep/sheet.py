import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
a, b, out, *names = sys.argv[1:]
gain = 8
rows = []
font = ImageFont.load_default(size=16)
for name in names:
    x = Image.open(f'{a}/{name}.png').convert('RGB'); y = Image.open(f'{b}/{name}.png').convert('RGB')
    p = np.asarray(x, np.int16); q = np.asarray(y, np.int16)
    d = np.abs(p - q); mean = d.mean()
    w, h = x.size
    row = Image.new('RGB', (w * 3, h + 24), (24, 24, 24)); draw = ImageDraw.Draw(row)
    for i, (im, text) in enumerate([(x, f'{name}, before'), (y, f'{name}, after'), (Image.fromarray(np.clip(d * gain, 0, 255).astype(np.uint8)), f'difference times {gain}, mean {mean:.3f} of 255')]):
        row.paste(im, (w * i, 24)); draw.text((w * i + 6, 3), text, fill=(230, 230, 230), font=font)
    rows.append(row); print(f'{name} mean {mean:.3f} over24 {int((d.mean(2) > 24).sum())}')
sheet = Image.new('RGB', (max(r.width for r in rows), sum(r.height for r in rows)))
at = 0
for r in rows: sheet.paste(r, (0, at)); at += r.height
sheet.save(out, quality=86)
