# Tournament — Nonogram Solver (make.fun nonogram-solver-01-run-20261202)

Judge brief, in weight order: **(1) score** — 1,000 × mean points over 10
instances, a reward needing every instance answered in format and a score
strictly above the house baseline (line-guess 1.0.0, practice 200,000);
**(2) determinism** — two executions byte-identical; **(3) wall-time safety**
— slowest execution well inside 60 s (aim ≤20 s on practice, the final set
is drawn fresh and can be harder); **(4) repo size** — smaller wins ties.

## Candidates (16 genuinely different approaches)

All share the same exact DP line solver (fuzz-verified against brute force on
20,000 random lines) and differ in search / probing / branching:

| # | Candidate | Idea |
|---|---|---|
| C01 | dfs-first-filled | DFS, branch first unknown cell, filled first, no probe |
| C02 | dfs-fewest-filled | DFS, branch first unknown of the fewest-unknown line, filled first |
| C03 | dfs-fewest-empty | C02 with empty first |
| C04 | dfs-minplace-filled | DFS, branch a cell of the min-placement line, filled first |
| C05 | dfs-minplace-majority | C04 with majority value first (from placement counts) |
| C06 | dfs-fewest-probe-root | C02 + probing at the root only |
| C07 | dfs-fewest-probe-always | C02 + probing at every node |
| C08 | dfs-fewest-probe-d3 | C02 + probing to depth ≤3 |
| C09 | line-branch | Branch on a whole line's placements, no probe |
| C10 | line-branch-probe-root | C09 + probing at the root |
| C11 | dfs-minplace-probe-root | C04 + probing at the root |
| C12 | dfs-fewest-density | C02, value order by overall puzzle density |
| C13 | dfs-minplace-probe-d3 | C04 + probing to depth ≤3 |
| C14 | line-branch-probe-d3 | C09 + probing to depth ≤3 |
| C15 | hybrid | Line-branch when the min-placement line has ≤128 placements, else cell-branch on that line (majority first), else fewest-line cell |
| C16 | min-conflicts | Local search: valid row placements + column-cost descent, seeded RNG |

Also tested: **adaptive probing** (a capped root probe decides probe vs
plain DFS) and the kit's own reference `search(..., probing=true)` for
comparison (used only as a benchmark, never copied into the entry).

## Test sets

- **practice** — the kit's practice set (10 instances).
- **extra11 / extra22 / extra33** — three fresh 10-instance sets drawn with
  the kit's own generator (`program/generator/subject/generate.mjs`) under
  seeded RNGs, same tiers as the real draw.

## Results (per-puzzle work budget 150,000 line solves unless noted)

Practice, budget 30,000 (screening):
- C02 5/10, C04 5/10, C09 4/10 (line-branching dies: every line has >512
  placements at the root), C06/C07 5/10 (root probing alone burns the whole
  budget in one node — full probe passes are expensive), C15 5/10.
- The kit's probing search solves i005 in 76k work / 1.7 s, but cannot solve
  i007 even at 5,000,000 work — probing is necessary but not sufficient.

Practice + extra sets, budget 150,000 (finalists):
- **C15 + probe-always: practice 6/10 in 19.2 s; extra11 5/10 in 20.8 s;
  extra22 6/10 in 19.5 s (incl. a 65×61 monster solved in 109k work);
  extra33 6/10 in 17.8 s.** Total 23/40.
- C15 + probe-depth3: practice 6/10 but 28 s (plain DFS explodes below
  depth 3) — loses on time.
- Adaptive probing: practice 6/10, extra22 5/10 — the root-probe yield test
  misclassifies extra22-i008 as a monster (low root yield, yet probing at
  deeper nodes solves it), so it loses a real solve. Loses on score.
- C16 min-conflicts: i007 cost stuck ~2,300 after 20,000 moves — local
  minima, abandoned.

Diagnosis of the four unsolved practice instances (i007–i010, 60–70 a side):
line solving settles ~2 of ~4,000 cells and probing ~1 more per node, so a
cell-by-cell tree would need ~1,000 nodes at ~20k work each — hopeless
inside any budget. They are near-unconstrained random grids; only a
line-placement search or a much stronger propagation could crack them, and
neither fit the wall budget. The entry therefore caps them and moves on.

## Pairwise tournament (weight order: score, then time, then size)

- C15+probe-always vs C02: 6/10 vs 5/10 practice → C15+probe-always.
- C15+probe-always vs C09: 6/10 vs 4/10 → C15+probe-always.
- C15+probe-always vs C15+probe-depth3: same score, 19 s vs 28 s → C15+probe-always.
- C15+probe-always vs adaptive: extra22 6/10 vs 5/10 → C15+probe-always.
- C15+probe-always vs C16: 6/10 vs 0/1 on i007 → C15+probe-always.

## Champion

**C15 hybrid branching + probing at every node**, per-puzzle budget 150,000
line solves, set-wide cap 800,000, small puzzles first. Practice 600,000
(6/10) vs baseline 200,000 (2/10); ~19 s slowest run on this machine.
The entry in `main.ts` is this champion only — no dead config, no test
hooks, no clock reads, no randomness.
