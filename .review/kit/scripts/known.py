import json
import sys

from figures import FIGURES, figures, load, tipped, verdict

known, fresh = ({side: load(folder, side) for side in ("old", "main")} for folder in sys.argv[1:3])
results = []
for side in ("old", "main"):
    a, b = known[side], fresh[side]
    if a.keys() != b.keys():
        sys.exit(f"{side}: the starts are not the same")
    ids = [i for i in a if not tipped(a[i]) and not tipped(b[i])]
    exact = sum(all(b[i][key] == value for key, value in a[i].items()) for i in a)
    apart = lambda i: max(abs(p - q) for p, q in zip(a[i]["where"] + [a[i]["top"]], b[i]["where"] + [b[i]["top"]]))
    print(f"\n{side}: {len(a)} starts, the same to the last digit {exact}")
    print(f"  largest distance, never tipped {max(map(apart, ids), default=0):.3g} m, tipped {max((apart(i) for i in a if i not in ids), default=0):.3g} m")
    first, second = figures(a.values()), figures(b.values())
    for name, _ in FIGURES:
        print(f"  {name:40}{first[name]:>12} known {second[name]:>12} here")
    counted = ["tipped over", "at rest or on wheels at the end", "starts over 3 m"]
    results.append(verdict(f"{side}: the same starts tip over", all(tipped(a[i]) == tipped(b[i]) for i in a)))
    results.append(verdict(f"{side}: counts agree", all(first[name] == second[name] for name in counted), ", ".join(counted)))
sides = [[figures(part[side].values()) for side in ("old", "main")] for part in (known, fresh)]
better = lambda pair: pair[1]["hops over 0.3 m"] < pair[0]["hops over 0.3 m"] and pair[1]["at rest or on wheels at the end"] >= pair[0]["at rest or on wheels at the end"]
first, second = (json.load(open(f"{folder}/walls-main-20-wall-bus.json")) for folder in sys.argv[1:3])
print(f"\nbus at the wall on main: {len(first)} starts, the same to the last digit {sum(p == q for p, q in zip(first, second))}")
wall = [
    ("over 0.3 m of free energy", lambda rows: sum(r["gain"] > 0.3 for r in rows)),
    ("most free energy", lambda rows: round(max(r["gain"] for r in rows), 2)),
    ("highest", lambda rows: round(max(r["highest"] for r in rows), 1)),
    ("not at rest after 20 s", lambda rows: sum(r["still"] < 0 for r in rows)),
]
for name, count in wall:
    print(f"  {name:40}{count(first):>12} known {count(second):>12} here")
results.append(verdict("bus at the wall: counts agree", wall[0][1](first) == wall[0][1](second), wall[0][0]))
results.append(verdict("main is calmer than the old main, as known", better(sides[0]) and better(sides[1])))
print(f"\nKNOWN PART: {'AGREES' if all(results) else 'DIFFERS'}")
sys.exit(0 if all(results) else 1)
