# Exact makefun-diff drop-in, faster

`run(input)` returns make.fun's own patch of `{ old, new }`, byte-identical to
makefun-diff 1.0.0 on every input — same lines, same greedy Myers search with the
deletion-on-tie rule, same patch format. Only faster: lines are interned once to
integer ids (one shared Map, sliced strings, no byte copies), the search keeps one
`Int32Array` V row per depth instead of one path object per `(d, k)` step, and the
exact path is recovered by replaying the forward choice in the backtrack.

- `solve.js` — the drop-in (`run`). Dependency-free ES module.
- `main.ts` — the harness driver: reads `/input/cases.json`, answers each case with
  `run`, writes `/output/answers.json`.

Built for make.fun's "Diff two texts faster" bounty
(diff-speed-01-run-20261126). Verified on the kit's practice set: all 4 cases
identical to the oracle's expected answers.
