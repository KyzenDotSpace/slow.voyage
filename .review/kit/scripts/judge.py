import glob
import json
import os
import sys

from figures import CARS, calm, describe, forever, load, table, tipped, turning, verdict

folder = sys.argv[1]


def rows_of(kind, side):
    rows = {}
    for name in glob.glob(f"{folder}/{kind}-{side}-[0-9rg]*.json"):
        with open(name) as file:
            rows.update({row["id"]: row for row in json.load(file)})
    return rows


def text(name):
    with open(f"{folder}/{name}.json", "rb") as file:
        return file.read()


missing = []
with open(f"{folder}/parts.txt") as file:
    for line in file:
        name = "-".join(line.split())
        if not os.path.exists(f"{folder}/{name}.json"):
            missing.append(name)
if missing:
    print(f"not complete, {len(missing)} parts are missing:", *missing[:20], sep="\n  ")
    failed = [name for name in missing if name.startswith("tests-")]
    sys.exit("A missing tests part means that a test failed. See its log." if failed else 1)

main, banks, walls = (load(folder, side) for side in ("main", "banks", "walls"))
thrown_main, thrown = rows_of("walls", "main"), rows_of("walls", "walls")
gentle_main, gentle = rows_of("gentle", "main"), rows_of("gentle", "walls")
plain, repaired = rows_of("mouths", "tunnel"), rows_of("mouths", "tunnel-walls")
sizes = [len(main), len(banks), len(walls), len(thrown_main), len(thrown), len(gentle_main), len(gentle)]
if sizes != [3528, 3528, 3528, 2592, 2592, 864, 864]:
    sys.exit(f"wrong number of starts: {sizes}")

print("ALL STARTS")
a, _, b = table({"main": main, "banks": banks, "walls": walls}).values()
print("\nAT REST OR ON WHEELS, PER VEHICLE: main, banks, walls")
for car in CARS:
    sides = [[r for r in rows.values() if r["id"].split()[2] == car] for rows in (main, banks, walls)]
    print(f"  {car:12}" + "  ".join(f"{sum(map(calm, s))} of {len(s)} ({sum(map(tipped, s))} tipped)" for s in sides))

free = lambda rows: [i for i in rows if rows[i]["gain"] > 0.3]
restless = lambda rows: [i for i in rows if rows[i]["shape"] == "wall" and rows[i]["still"] < 0]
print("\nWALLS AND FACES, 2,592 starts: main > walls")
print(f"  over 0.3 m of free energy  {len(free(thrown_main))} > {len(free(thrown))}")
print(f"  most free energy           {max(r['gain'] for r in thrown_main.values()):.2f} m > {max(r['gain'] for r in thrown.values()):.2f} m")
print(f"  highest at the wall        {max(r['highest'] for r in thrown_main.values()):.1f} m > {max(r['highest'] for r in thrown.values()):.1f} m")
print(f"  not at rest after 20 s     {len(restless(thrown_main))} > {len(restless(thrown))}")
print("\nGENTLE SLOPE 0.3, 864 starts, for information: main > walls")
print(f"  never at rest in 20 s      {sum(r['still'] < 0 for r in gentle_main.values())} > {sum(r['still'] < 0 for r in gentle.values())}")
print(f"\nTUNNEL MOUTHS, {len(plain)} starts, for information: without > with the wall repair")
for title, count in [
    ("tipped over", lambda rows: sum(map(tipped, rows))),
    ("over 0.3 m of energy in one step", lambda rows: sum(r["gain"] > 0.3 for r in rows)),
    ("over 1 m of energy in one step", lambda rows: sum(r["gain"] > 1 for r in rows)),
    ("most energy in one step", lambda rows: round(max(r["gain"] for r in rows), 2)),
    ("over 3 m high", lambda rows: sum(r["top"] > 3 for r in rows)),
    ("greatest height", lambda rows: round(max(r["top"] for r in rows), 2)),
    ("rolls on forever", lambda rows: sum(tipped(r) and r["end"] and r["settled"] < 0 for r in rows)),
]:
    print(f"  {title:34}{count(plain.values())} > {count(repaired.values())}")

rolling = [i for i in walls if forever(walls[i])]
moving = [i for i in restless(thrown) if thrown[i]["settled"] < 0]
untipped = [i for i in banks if not tipped(banks[i])]
changed = [i for i in untipped if banks[i] != walls[i]]
print("\nRULES")
results = [
    verdict("no wall or face start over 0.3 m of free energy", not free(thrown), f"{len(free(thrown))} of 2592"),
    verdict("no car at the wall rolls on forever", not moving, f"{len(moving)} starts"),
    verdict("in the lands nobody rolls on forever", not rolling, f"{len(rolling)} starts"),
]
for name in ("at rest or on wheels at the end", "the same, without those still turning"):
    results.append(verdict(f"{name}, not below main", b[name] >= a[name], f"{a[name]} > {b[name]}"))
for name in (
    "hops over 0.3 m",
    "starts with a hop",
    "highest hop",
    "starts over 3 m",
    "greatest height",
    "in the air 20 s after the start",
    "in the air at the end",
):
    results.append(verdict(f"{name}, not above main", b[name] <= a[name], f"{a[name]} > {b[name]}"))
results.append(verdict("cars that never tip drive the same as on banks, to the last digit", not changed, f"{len(untipped) - len(changed)} of {len(untipped)}"))
for script in ("spots", "more", "power"):
    same = text(f"feel-main-{script}") == text(f"feel-banks-{script}") == text(f"feel-walls-{script}")
    results.append(verdict(f"driving feel, {script}, the same on main, banks and walls", same))
results.append(verdict("rollover, suspension and pilot tests", True, "all pass"))


def thrown_list(title, ids, rows, other, names):
    print(f"\n{title}: {len(ids)}")
    for i in ids:
        for name, row in ((names[0], other[i]), (names[1], rows[i])):
            rest = f"calm from {row['settled']:.1f} s" if row["settled"] >= 0 else "not calm in time"
            print(f"  {i if name == names[0] else ''}\n    {name:13} free energy {row['gain']:.2f} m at {row['gainAt']:.2f} s, {rest}")


def listing(title, ids):
    print(f"\n{title}: {len(ids)}")
    for i in ids:
        print(f"  {i}\n    main   {describe(main[i])}\n    banks  {describe(banks[i])}\n    walls  {describe(walls[i])}")


by_gain = lambda rows: lambda i: -rows[i]["gain"]
thrown_list("FREE ENERGY AT A WALL OR FACE", sorted(free(thrown), key=by_gain(thrown)), thrown, thrown_main, ("main", "walls"))
thrown_list("NOT AT REST AT THE WALL AFTER 20 S", restless(thrown), thrown, thrown_main, ("main", "walls"))
listing("ROLLS ON FOREVER", rolling)
listing("NEWLY NOT AT REST OR STILL TURNING", [i for i in walls if (not calm(walls[i]) or turning(walls[i])) and calm(main[i]) and not turning(main[i])])
listing("NEWLY OVER 3 M", [i for i in walls if walls[i]["top"] > 3 >= main[i]["top"]])
listing("OVER 0.3 M HIGHER THAN ON MAIN", sorted((i for i in walls if max(walls[i]["top"] - main[i]["top"], walls[i]["high"] - main[i]["high"]) > 0.3), key=lambda i: main[i]["top"] - walls[i]["top"]))
listing("MORE HOPS THAN ON MAIN", [i for i in walls if len(walls[i]["hops"]) > len(main[i]["hops"])])
listing("NEVER TIPS, BUT DRIVES DIFFERENTLY THAN ON BANKS", changed)
worst = sorted((i for i in repaired if repaired[i]["gain"] > 0.3), key=by_gain(repaired))
thrown_list("TUNNEL MOUTHS, WORST STARTS WITH THE WALL REPAIR", worst[:20], repaired, plain, ("tunnel", "tunnel-walls"))
print(f"\nVERDICT: {'PASS' if all(results) else 'FAIL'}")
sys.exit(0 if all(results) else 1)
