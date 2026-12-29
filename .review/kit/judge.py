import collections
import json
import math
import os
import sys

OUT = 'out'
TREES = {
    'before': '9822b8e27b92c04187aa285f53243dba52efc56f',
    'after': '3852a8785b7532743cab9c1293c9259735cc5638',
}
MOUTHS = ('alpine', 'canyon', 'fjord', 'jungle', 'forest')
LANDS = ('alpine', 'canyon', 'desert', 'fjord', 'forest', 'highlands', 'jungle')
WALLS = ('canyon_42', 'canyon_7', 'canyon_99', 'jungle_42', 'alpine_42')
SHIFTS = ('0', '0.1', '-0.2', '0.3')
SEEDS = ('7', '42', '99')
SIDES = ('before', 'after')
results = []


def done(name):
    return os.path.exists(f'{OUT}/{name}.done')


def read(name, kind='json'):
    with open(f'{OUT}/{name}.{kind}') as file:
        return json.load(file)


def rule(good, name, text):
    results.append(good)
    print('PASS' if good else 'FAIL', name + ':', text)


def missing(name):
    results.append(None)
    print('OPEN', name + ':', 'not all parts are done')


def both(kind, keys):
    names = {side: [f'{kind}_{side}_{key}' for key in keys] for side in SIDES}
    if not all(done(name) for side in SIDES for name in names[side]):
        return None
    return {side: [read(name) for name in names[side]] for side in SIDES}


def versions():
    seen = collections.defaultdict(set)
    for file in os.listdir(OUT):
        if file.endswith('.version'):
            with open(f'{OUT}/{file}') as text:
                seen[file.split('_')[1]].add(text.read().strip())
    good = all(seen[side] == {TREES[side]} for side in SIDES)
    rule(good, 'versions', f"before {sorted(seen['before'])}, after {sorted(seen['after'])}")


def mouths():
    for land in MOUTHS:
        pair = both('mouths', [land])
        if not pair:
            missing(f'mouths {land}')
            continue
        old, new = pair['before'][0], pair['after'][0]
        rule(
            old['runs'] == new['runs'] and new['up'] <= old['up'] and new['through'] == 0,
            f'mouths {land}',
            f"starts {old['runs']} and {new['runs']}, thrown {old['up']} -> {new['up']}, "
            f"through the wall {old['through']} -> {new['through']}",
        )


def depth():
    pair = both('depth', SEEDS)
    if not pair:
        return missing('depth')
    over = {side: [sum(d > 0.2 for d in part) for part in pair[side]] for side in SIDES}
    most = {side: max(max(part) for part in pair[side]) for side in SIDES}
    same = [len(p) for p in pair['before']] == [len(p) for p in pair['after']]
    rule(
        same and sum(over['after']) <= sum(over['before']),
        'depth, deeper than 0.2 m',
        f"seeds {', '.join(SEEDS)}: {over['before']} -> {over['after']}",
    )
    rule(
        most['after'] <= most['before'] and most['after'] <= 0.3,
        'depth, deepest not above before and not above 0.3 m',
        f"{most['before']:.3f} -> {most['after']:.3f} m",
    )


def across():
    pair = both('across', SHIFTS)
    if not pair:
        return missing('drives across the tunnel')
    rows = {side: [row for part in pair[side] for row in part] for side in SIDES}

    def figures(side):
        r = rows[side]
        return (
            sum(x[6] > 3 or x[10] > 0.45 or x[11] > 0.2 for x in r),
            sum(x[8] >= 10 for x in r),
            sum(x[9] >= 5 and x[4] == 'chase' for x in r),
            sum(x[9] >= 5 and x[4] == 'cockpit' for x in r),
        )

    old, new = figures('before'), figures('after')
    count = len(rows['before']), len(rows['after'])
    rule(count == (2592, 2592), 'across, drives', f'{count[0]} and {count[1]}')
    rule(new[0] <= old[0] / 2, 'across, bad drives at most half', f'{old[0]} -> {new[0]}')
    rule(new[1] <= old[1], 'across, car inside the ground 10 frames or more', f'{old[1]} -> {new[1]}')
    for index, name in ((2, 'chase'), (3, 'cockpit')):
        rule(
            new[index] <= old[index] + 3,
            f'across, {name} camera in the ground 5 frames or more, at most 3 more',
            f'{old[index]} -> {new[index]}',
        )


def walls():
    for kind in ('walls', 'walls-bus'):
        for place in WALLS:
            pair = both(kind, [place])
            name = f"wall top {place.replace('_', ' ')}, {'bus' if kind == 'walls-bus' else 'car and motorcycle'}"
            if not pair:
                missing(name)
                continue
            old, new = pair['before'][0], pair['after'][0]
            keys = ('drives', 'met', 'inside', 'insideNoWay', 'cannotMove', 'atWall')
            rule(
                old['drives'] == new['drives']
                and new['met'] > 0
                and new['insideNoWay'] == 0
                and new['cannotMove'] <= old['cannotMove'],
                name,
                ', '.join(f'{key} {old[key]} -> {new[key]}' for key in keys),
            )


def open_starts():
    pair = both('open-starts', LANDS)
    if not pair:
        return missing('open starts')
    old, new = ({k: v for part in pair[side] for k, v in part.items()} for side in SIDES)
    rule(old.keys() == new.keys(), 'open starts, same starts', f'{len(old)} and {len(new)}')
    kinds = (
        ('stuck', lambda r: r[4] < 2),
        ('overturned', lambda r: r[3]),
        ('thrown over 1 m in a frame', lambda r: r[2] > 1),
        ('deeper than 0.2 m', lambda r: r[1] > 0.2),
        ('deeper than 0.3 m', lambda r: r[1] > 0.3),
    )
    for name, hit in kinds:
        worse = [k for k in old if k in new and hit(new[k]) and not hit(old[k])]
        better = [k for k in old if k in new and hit(old[k]) and not hit(new[k])]
        chance = 2 * math.sqrt(len(worse) + len(better))
        rule(
            len(worse) - len(better) <= chance,
            f'open starts, {name}, within chance',
            f'{sum(map(bool, map(hit, old.values())))} -> {sum(map(bool, map(hit, new.values())))}, '
            f'worse {len(worse)}, better {len(better)}, chance alone up to {chance:.1f}. {"; ".join(worse[:6])}',
        )


def same_drives():
    pair = both('same-drives', LANDS)
    if not pair:
        return missing('road drives')
    old, new = ({k: v for part in pair[side] for k, v in part.items()} for side in SIDES)
    for kind in ('road', 'open'):
        names = [name for name in old if name.startswith(kind)]
        changed = [name for name in names if old[name] != new[name]]
        unexplained = []
        lines = []
        for name in changed:
            a, b = old[name], new[name]
            first = next(i for i in range(len(a)) if a[i] != b[i])
            apart = max(math.dist(p[:3], q[:3]) for p, q in zip(a, b))
            off = kind == 'road' and any(p[5] for path in (a, b) for p in path[max(0, first - 12) : first + 2])
            if kind == 'road' and not off:
                unexplained.append(name)
            lines.append((apart, name, first / 60, 'off the road there' if off else 'on the road there'))
        if kind == 'road':
            rule(
                len(names) == 21 and not unexplained,
                'road drives, identical or first different where a wheel is off the road',
                f'{len(names)} drives, {len(names) - len(changed)} identical, unexplained {len(unexplained)}',
            )
            for apart, name, at, where in sorted(lines, reverse=True):
                print(f'     {name}: first different at {at:.2f} s, {where}, up to {apart:.3f} m apart')
        else:
            print(f'INFO open ground drives: {len(names)}, identical {len(names) - len(changed)}, differences are allowed')


def drops():
    pair = both('drops', ['all'])
    if not pair:
        return missing('drops')
    text = []
    for side in SIDES:
        rows = list(pair[side][0].values())
        text.append(
            f'{side} {len(rows)} drops, rebound over its limit {sum(r[1] > r[2] for r in rows)}, '
            f'most energy gained {max(r[0] for r in rows):.1f}'
        )
    print('INFO drops:', '; '.join(text))


def heights():
    kinds = collections.defaultdict(list)
    for file in sorted(os.listdir(OUT)):
        if file.endswith('.lift') and '_before_' in file:
            old = file[:-5]
            new = old.replace('_before_', '_after_')
            if done(old) and done(new) and os.path.exists(f'{OUT}/{new}.lift'):
                kinds[old.split('_')[0]].append((new, read(old, 'lift'), read(new, 'lift')))
    totals = {side: [0, 0, 0, 0] for side in SIDES}
    lost = []
    fresh = []
    rises = [0, 0, 0]
    for kind, parts in kinds.items():
        lines = []
        for index, side in enumerate(SIDES, 1):
            rows = [row for part in parts for row in part[index]]
            row = [len(rows), sum(r[0] > 3 for r in rows), sum(r[3] for r in rows), max((r[4] for r in rows), default=0)]
            lines.append(row)
            total = totals[side]
            totals[side] = [total[0] + row[0], total[1] + row[1], total[2] + row[2], max(total[3], row[3])]
        print(f'INFO heights, {kind}: starts, over 3 m, in the air at the end, most gained in the air: {lines[0]} -> {lines[1]}')
        for new, a, b in parts:
            if len(a) != len(b) or any(x[7:12] != y[7:12] for x, y in zip(a, b)):
                lost.append(new)
                continue
            for number, (x, y) in enumerate(zip(a, b)):
                rises[0] += 1
                rises[1] += x[5] > 3
                rises[2] += y[5] > 3
                if y[5] > 3 and x[5] <= 3:
                    fresh.append((y[5], x[5], new, number, y))
    expected = [n for n in parts_with_heights() if not done(n)]
    if expected or not kinds:
        missing('heights')
        print(f'     {len(expected)} parts open, the figures below are for the finished parts only')
    old, new = totals['before'], totals['after']
    rule(new[1] <= old[1], 'heights, over 3 m above the ground', f'{old[1]} -> {new[1]} of {old[0]} and {new[0]}')
    rule(new[2] <= old[2], 'heights, still in the air at the end', f'{old[2]} -> {new[2]}')
    rule(not lost, 'single starts, both sides have the same starts', ', '.join(lost) or 'yes')
    rule(
        not fresh,
        'single starts, none rises more than 3 m only after',
        f'{rises[0]} starts, before {rises[1]}, after {rises[2]}, only after {len(fresh)}',
    )
    fresh.sort(key=lambda item: -item[0])
    with open(f'{OUT}/single-starts.json', 'w') as file:
        json.dump(fresh, file)
    for rise, was, part, number, y in fresh:
        print(
            f'     {rise:.1f} m (before {was:.1f}) at {y[6]:.1f} s, {part} start {number}, {y[7]} from '
            f'x {y[8]:.1f} s {y[9]:.1f} at {y[11]:.1f} m/s, left the ground at x {y[12]:.1f} s {y[13]:.1f}'
        )


def parts_with_heights():
    kinds = {
        'mouths': MOUTHS,
        'depth': SEEDS,
        'across': SHIFTS,
        'open-starts': LANDS,
        'same-drives': LANDS,
        'walls': WALLS,
        'walls-bus': WALLS,
    }
    return [f'{kind}_{side}_{key}' for kind, keys in kinds.items() for side in SIDES for key in keys]


def same_world():
    names = [f'same-world_after_{land}_3' for land in MOUTHS]
    if not all(done(name) for name in names):
        return missing('same solids in every browser')
    parts = [read(name) for name in names]
    figure = lambda key: sum(part[key] for part in parts)
    differ = {key: sum(part['differ'][key] for part in parts) for key in ('site', 'ground', 'solid')}
    rule(
        not any(differ.values()) and figure('tunnels') >= len(MOUTHS) and figure('touched') > 0,
        'same solids in every browser, ground, mouths, walls and rails',
        f"{figure('tunnels')} tunnels, {figure('ground')} ground numbers, {figure('solid')} solid numbers, "
        f"{figure('touched')} places touching a solid, different {differ}",
    )
    for side, many in (('before', 1), ('after', 3)):
        listed = [f'same-world_{side}_{land}_{many}' for land in MOUTHS]
        if all(done(name) for name in listed):
            total = collections.Counter()
            planted = 0
            for name in listed:
                part = read(name)
                planted += part['planted']
                total.update(part['plantedBy'])
            print(f'INFO trees and fences that differ from Ultra, {side}: {dict(total) or "none"} of {planted}, a known matter with its own repair')


if not os.path.isdir(OUT):
    sys.exit('nothing counted yet')
versions()
mouths()
depth()
across()
walls()
open_starts()
same_drives()
drops()
heights()
same_world()
failed = results.count(False)
still = results.count(None)
print()
print('VERDICT:', 'FAIL' if failed else 'NOT COMPLETE' if still else 'PASS', f'({results.count(True)} pass, {failed} fail, {still} open)')
sys.exit(1 if failed or still else 0)
