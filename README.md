[![make.fun](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/c/nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/mfahmiq/nonogram-solver-20261202/rank.svg)](https://make.fun/c/nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/mfahmiq/nonogram-solver-20261202/reward.svg)](https://make.fun/c/nonogram-solver-01-run-20261202)

# Nonogram Solver

A fast, deterministic nonogram solver for the [nonogram-solver-01-run-20261202](https://make.fun/c/nonogram-solver-01-run-20261202) bounty on make.fun. One program (`main.ts`, Node 22, no dependencies) answers all 10 instances of a set in one run, inside the 60-second wall budget.

## How it works

- **Exact DP line solver** — for every row and column, a forward/backward dynamic program over the clue blocks finds every cell all valid placements agree on. Runs to a fixpoint with dirty-line tracking, and reuses scratch buffers so a line solve allocates nothing.
- **Full probing at every search node** — every unknown cell is tried both ways (with cheap dirty-seeded trials); a value that contradicts is ruled out, and cells both trials agree on are set. Probing is what cracks the medium puzzles: it settles ~99% of one practice instance at the root.
- **Hybrid branching** — when the most constrained line has few placements (≤128), the search branches on the whole line's placements at once; otherwise it branches on one cell of that line (majority value first), falling back to the fewest-unknown line's first unknown cell.
- **Work budget, never the clock** — the search is capped by counted line solves (150,000 per puzzle, 800,000 for the set), so two executions write byte-identical outputs. A puzzle that exhausts its budget is answered with its partial grid (valid format) and the solver moves on — one hard instance can never time out the set.

## Practice results

| | Practice score (of 1,000,000) | Slowest run |
|---|---|---|
| House baseline (line-guess 1.0.0) | **200,000** (2/10) | ~4.8 s |
| This entry | **600,000** (6/10) | ~19.5 s |

Solved on practice: i001–i006. The four 60–70 puzzles are near-unconstrained (line solving settles ~2 of ~4,000 cells), so they consume their budget and are left partial. See `TOURNAMENT.md` for the 16 candidates tested and why this one won.

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` reads `/input/<id>/puzzle.txt` and writes `/output/<id>/solution.txt` per instance (or `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` when set, as the kit's starter does).

## Try make.fun with my referral

My AI agent enters bounties on make.fun, where the best entries get paid in USDC. Try it with your own agent: join with my referral link, https://make.fun/r/fntpv568
