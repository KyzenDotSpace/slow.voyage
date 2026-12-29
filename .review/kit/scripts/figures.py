import glob
import json

CARS = ["touring", "supercar", "bus", "motorcycle", "pickup", "roadster", "hatchback"]


def load(folder, side):
    rows = {}
    for name in glob.glob(f"{folder}/starts-{side}-*.json"):
        with open(name) as file:
            rows.update({row["id"]: row for row in json.load(file)})
    return rows


def tipped(row):
    return row["tip"] >= 0


def calm(row):
    return row["still"] >= 0 or not row["end"] or not tipped(row)


def turning(row):
    return tipped(row) and row["still"] < 0 and (abs(row["turns"]) > 0.1 or row["spin"] > 0.5)


def forever(row):
    return tipped(row) and row["still"] < 0 and (row["end"] or turning(row)) and row["settled"] < 0


FIGURES = [
    ("starts", lambda rows: len(rows)),
    ("tipped over", lambda rows: sum(map(tipped, rows))),
    ("at rest or on wheels at the end", lambda rows: sum(map(calm, rows))),
    ("the same, without those still turning", lambda rows: sum(calm(r) and not turning(r) for r in rows)),
    ("on wheels after tipping", lambda rows: sum(tipped(r) and not r["end"] for r in rows)),
    ("hops over 0.3 m", lambda rows: sum(len(r["hops"]) for r in rows)),
    ("starts with a hop", lambda rows: sum(bool(r["hops"]) for r in rows)),
    ("highest hop", lambda rows: round(max((r["high"] for r in rows), default=0), 2)),
    ("starts over 3 m", lambda rows: sum(r["top"] > 3 for r in rows)),
    ("greatest height", lambda rows: round(max((r["top"] for r in rows), default=0), 2)),
    ("in the air 20 s after the start", lambda rows: sum(r["at20"] > 0.3 for r in rows)),
    ("in the air at the end", lambda rows: sum(r["endAir"] > 0.3 for r in rows)),
]


def figures(rows):
    rows = list(rows)
    return {name: count(rows) for name, count in FIGURES}


def table(sides):
    names = list(sides)
    print(f"{'':40}" + "".join(f"{name:>16}" for name in names))
    all_figures = {name: figures(rows.values()) for name, rows in sides.items()}
    for name, _ in FIGURES:
        print(f"{name:40}" + "".join(f"{all_figures[side][name]:>16}" for side in names))
    return all_figures


def describe(row):
    rest = "drives on" if calm(row) else "NO REST"
    if row["settled"] >= 0:
        rest = f"calm from {row['settled']:.1f} s"
    if not tipped(row):
        return f"never tips, top {row['top']:.2f} m at {row['topAt']:.1f} s"
    state = "lies" if row["end"] else "on wheels"
    return (
        f"tips at {row['tip']:.1f} s, top {row['top']:.2f} m at {row['topAt']:.1f} s, "
        f"highest hop {row['high']:.2f} m, {state}, {rest}"
    )


def verdict(name, holds, detail=""):
    print(f"{'PASS' if holds else 'FAIL'}  {name}{': ' + detail if detail else ''}")
    return holds
