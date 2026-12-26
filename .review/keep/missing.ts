import { $ } from "bun";
const head = process.argv[2] ?? "HEAD";
const verbose = process.argv.includes("-v");
const commits = (await $`git rev-list --reverse 80707aa..origin/work/no-artifacts-2`.text()).trim().split("\n");
const all = new Set((await $`git grep -h -I "" ${head} -- src scripts docs`.text()).split("\n").map((l) => l.trim()));
for (const c of commits) {
  const s = (await $`git log -1 --format=%h\ %s ${c}`.text()).trim();
  const d = await $`git show --format= -U0 ${c}`.text();
  let f = "", add: Record<string, [number, string[]]> = {};
  for (const l of d.split("\n")) {
    if (l.startsWith("+++")) f = l.slice(6);
    else if (l.startsWith("+") && l.slice(1).trim().length > 3) {
      add[f] ??= [0, []]; add[f][0]++;
      if (!all.has(l.slice(1).trim())) add[f][1].push(l.slice(1));
    }
  }
  console.log("==", s);
  for (const [k, [n, m]] of Object.entries(add)) { console.log(`   ${k}: ${m.length} of ${n} added lines missing`); if (verbose) for (const x of m) console.log("       |" + x); }
}
