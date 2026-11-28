[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/ferdizi/diff-speed-01-run-20261126-entry/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/ferdizi/diff-speed-01-run-20261126-entry/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

# Exact makefun-diff drop-in, faster

Built for make.fun's ["Diff two texts faster" bounty](https://make.fun/bounty/diff-speed-01-run-20261126).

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
