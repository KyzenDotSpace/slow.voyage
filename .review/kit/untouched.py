import pathlib
import re
import sys

kit = pathlib.Path(__file__).resolve().parent
root = kit / 'work' / 'after'
patch = (kit / 'tyre-tracks.patch').read_text()
changed = sorted(set(re.findall(r'^diff --git a/(\S+)', patch, re.M)))
game = root / 'src' / 'game'
starts = ['physics', 'collision', 'suspension', 'tires', 'stability', 'rollover', 'world']
seen = {}
queue = [game / f'{name}.ts' for name in starts]
for path in queue:
    seen[path] = None
while queue:
    path = queue.pop()
    text = path.read_text()
    for kind, name in re.findall(r"^(?:import|export)\s+(type\s+)?[^'\"]*?from\s+['\"](\.[^'\"]+)['\"]", text, re.M):
        if kind:
            continue
        found = (path.parent / name).resolve()
        for option in (found, found.with_suffix('.ts'), found.with_suffix('.tsx')):
            if option.is_file() and option.suffix in ('.ts', '.tsx') and option not in seen:
                seen[option] = path
                queue.append(option)
names = {str(path.relative_to(root)) for path in seen}
shared = [name for name in changed if name in names]
print(len(changed), 'files changed:', ', '.join(changed))
print('files that decide how the car drives and what is solid:', len(names))
print('PASS none of them changed' if not shared else 'FAIL changed: ' + ', '.join(shared))
sys.exit(bool(shared))
