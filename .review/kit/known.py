import json
import os
import sys

name = sys.argv[1]
if not os.path.exists(f'out/{name}.done'):
    sys.exit(f'{name} did not finish')


def read(folder, kind):
    with open(f'{folder}/{name}.{kind}') as file:
        return json.load(file)


ours, cloud = read('known', 'json'), read('out', 'json')
ours_lift, cloud_lift = read('known', 'lift'), read('out', 'lift')
agree = True


def compare(text, a, b):
    global agree
    agree = agree and a == b
    print('SAME  ' if a == b else 'OTHER ', f'{text}: known {a}, here {b}')


compare('starts', len(ours), len(cloud))
compare('starts recorded for height', len(ours_lift), len(cloud_lift))
for limit in (0.2, 0.3, 0.45):
    compare(f'starts deeper than {limit} m', [i for i, d in enumerate(ours) if d > limit], [i for i, d in enumerate(cloud) if d > limit])
for text, hit in (
    ('over 3 m above the ground', lambda r: r[0] > 3),
    ('still in the air at the end', lambda r: r[3] == 1),
    ('rise over 3 m', lambda r: r[5] > 3),
):
    a, b = ([i for i, r in enumerate(rows) if hit(r)] for rows in (ours_lift, cloud_lift))
    compare(text, len(a), len(b))
    if a != b:
        agree = False
        print('OTHER ', f'{text}, starts only in one of the two: {sorted(set(a) ^ set(b))}')
apart = [abs(a - b) for a, b in zip(ours, cloud)]
high = [abs(a[0] - b[0]) for a, b in zip(ours_lift, cloud_lift)]
print(f'depth: {sum(d == 0 for d in apart)} of {len(apart)} exactly the same, largest difference {max(apart):.2e} m')
print(f'height: {sum(d == 0 for d in high)} of {len(high)} the same to 1 cm, largest difference {max(high):.2f} m')
print('KNOWN PART', 'AGREES' if agree else 'DOES NOT AGREE')
sys.exit(0 if agree else 1)
