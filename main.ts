// Nonogram solver — entry for make.fun nonogram-solver-01-run-20261202.
//
// Approach (tournament champion, see TOURNAMENT.md): exact DP line solving to
// a fixpoint, full probing at every search node, and hybrid branching —
// branch on a whole line's placements when the most constrained line has few
// of them, else branch on one cell of that line (majority value first).
// The search is budgeted by counted work (line solves), never by the clock,
// so two executions write byte-identical outputs. A puzzle that exhausts its
// budget is answered with its partial grid (valid format, zero points) and
// the solver moves on, so one hard instance can never time out the set.
//
// A grid is an Int8Array of width x height cells, row-major: 0 unknown,
// 1 filled, 2 empty. Clues are one array of block lengths per row (top to
// bottom) and per column (left to right); an empty line's clue is [].
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// One puzzle's work budget (counted line solves) and the whole set's.
const PER_PUZZLE_WORK = 150000;
const GLOBAL_WORK = 800000;

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return { width, height, rows, cols };
}

function gridText(p, grid) {
  const out = [];
  for (let y = 0; y < p.height; y++) {
    let row = '';
    for (let x = 0; x < p.width; x++) row += grid[y * p.width + x] === FILLED ? '#' : '.';
    out.push(row);
  }
  return out.join('\n') + '\n';
}

function verify(p, grid) {
  const clueOf = (cells) => {
    const out = [];
    let run = 0;
    for (const c of cells) {
      if (c === FILLED) run++;
      else if (run > 0) { out.push(run); run = 0; }
    }
    if (run > 0) out.push(run);
    return out;
  };
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < p.height; y++)
    if (!same(clueOf(grid.subarray(y * p.width, (y + 1) * p.width)), p.rows[y])) return false;
  for (let x = 0; x < p.width; x++) {
    const col = new Array(p.height);
    for (let y = 0; y < p.height; y++) col[y] = grid[y * p.width + x];
    if (!same(clueOf(col), p.cols[x])) return false;
  }
  return true;
}

// --- line solver -----------------------------------------------------------
// out[i] gets the value forced on cell i (UNKNOWN when both are possible).
// Returns false on contradiction. DP over blocks: pre[j][i] means the first
// j blocks fit in the first i cells, suf[j][i] means blocks j..k-1 fit in
// cells i..n-1. Scratch buffers are reused across calls (max line 70, max
// 35 blocks), so a line solve allocates nothing.
const MAXN = 72;
const MAXK = 36;
const _pre = new Uint8Array(MAXK * (MAXN + 1));
const _suf = new Uint8Array(MAXK * (MAXN + 2));
const _ePre = new Int32Array(MAXN + 1);
const _fPre = new Int32Array(MAXN + 1);
const _fillMark = new Int32Array(MAXN + 1);
const _canEmpty = new Uint8Array(MAXN);

function solveLine(line, clue, out) {
  const n = line.length;
  const k = clue.length;
  const pre = _pre;
  const suf = _suf;
  const ePre = _ePre;
  const fPre = _fPre;
  for (let i = 0; i < n; i++) {
    ePre[i + 1] = ePre[i] + (line[i] === EMPTY ? 1 : 0);
    fPre[i + 1] = fPre[i] + (line[i] === FILLED ? 1 : 0);
  }
  const noEmpty = (a, b) => ePre[b] - ePre[a] === 0;
  const noFilled = (a, b) => fPre[b] - fPre[a] === 0;
  const W1 = MAXN + 1;
  const W2 = MAXN + 2;
  for (let i = 0; i <= n; i++) pre[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) pre[j * W1] = 0; // no block fits in 0 cells
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const row = j * W1;
    const prev = (j - 1) * W1;
    for (let i = 1; i <= n; i++) {
      let ok = 0;
      if (line[i - 1] !== FILLED && pre[row + i - 1]) ok = 1;
      else {
        const s = i - len;
        if (s >= 0 && noEmpty(s, i)) {
          if (j === 1) ok = pre[s] ? 1 : 0;
          else if (s >= 1 && line[s - 1] !== FILLED && pre[prev + s - 1]) ok = 1;
        }
      }
      pre[row + i] = ok;
    }
  }
  if (!pre[k * W1 + n]) return false;
  for (let i = 0; i <= n; i++) suf[k * W2 + i] = noFilled(i, n) ? 1 : 0;
  for (let j = 0; j < k; j++) suf[j * W2 + n] = 0; // blocks remain, no cells left
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    const row = j * W2;
    const next = (j + 1) * W2;
    for (let i = n - 1; i >= 0; i--) {
      let ok = 0;
      if (line[i] !== FILLED && suf[row + i + 1]) ok = 1;
      else {
        const e = i + len;
        if (e <= n && noEmpty(i, e)) {
          if (j === k - 1) ok = suf[k * W2 + e] ? 1 : 0;
          else if (e < n && line[e] !== FILLED && suf[next + e + 1]) ok = 1;
        }
      }
      suf[row + i] = ok;
    }
  }
  // canEmpty[c]: some j with pre[j][c] and suf[j][c+1].
  for (let c = 0; c < n; c++) {
    if (line[c] !== UNKNOWN) { _canEmpty[c] = line[c] === EMPTY ? 1 : 0; continue; }
    let ce = 0;
    for (let j = 0; j <= k; j++) {
      if (pre[j * W1 + c] && suf[j * W2 + c + 1]) { ce = 1; break; }
    }
    _canEmpty[c] = ce;
  }
  // canFill, via a difference array over the valid starts of each block.
  _fillMark.fill(0, 0, n + 1);
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    for (let s = 0; s + len <= n; s++) {
      if (!noEmpty(s, s + len)) continue;
      const left = j === 0 ? !!pre[s] : (s >= 1 && line[s - 1] !== FILLED && !!pre[j * W1 + s - 1]);
      if (!left) continue;
      const e = s + len;
      const right = j === k - 1 ? !!suf[k * W2 + e]
        : (e < n && line[e] !== FILLED && !!suf[(j + 1) * W2 + e + 1]);
      if (!right) continue;
      _fillMark[s]++;
      _fillMark[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < n; c++) {
    run += _fillMark[c]; // accumulate for every cell: marks span known cells too
    if (line[c] === FILLED) { out[c] = FILLED; continue; }
    if (line[c] === EMPTY) { out[c] = EMPTY; continue; }
    const canF = run > 0;
    const canE = _canEmpty[c] === 1;
    if (!canE && !canF) return false;
    out[c] = canF && canE ? UNKNOWN : canF ? FILLED : EMPTY;
  }
  return true;
}

// Number of placements of a line consistent with its known cells, capped.
const _dpA = new Float64Array(MAXN + 1);
const _dpB = new Float64Array(MAXN + 1);
function countPlacements(line, clue, cap) {
  const n = line.length;
  const k = clue.length;
  const ePre = _ePre;
  for (let i = 0; i < n; i++) ePre[i + 1] = ePre[i] + (line[i] === EMPTY ? 1 : 0);
  const noEmpty = (a, b) => ePre[b] - ePre[a] === 0;
  let dp = _dpA;
  let ndp = _dpB;
  let run = 1;
  for (let i = 0; i <= n; i++) {
    if (i > 0 && line[i - 1] === FILLED) run = 0;
    dp[i] = run;
  }
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    for (let i = 0; i <= n; i++) {
      let v = 0;
      if (i > 0 && line[i - 1] !== FILLED) v += ndp[i - 1]; // cell i-1 empty
      const s = i - len;
      if (s >= 0 && noEmpty(s, i)) {
        if (j === 1) v += dp[s];
        else if (s >= 1 && line[s - 1] !== FILLED) v += dp[s - 1];
      }
      ndp[i] = v > cap ? cap + 1 : v;
    }
    const t = dp;
    dp = ndp;
    ndp = t;
  }
  return dp[n];
}

// Every placement of a line consistent with its known cells (full line
// values), capped at cap placements.
function enumPlacements(line, clue, cap) {
  const n = line.length;
  const k = clue.length;
  const out = [];
  const cur = new Int8Array(n).fill(EMPTY);
  const need = new Int32Array(k + 1);
  for (let j = k - 1; j >= 0; j--) need[j] = need[j + 1] + clue[j] + (j + 1 < k ? 1 : 0);
  const rec = (j, pos) => {
    if (out.length >= cap) return;
    if (j === k) {
      // every cell from the last block's separator on must be unfilled
      for (let i = Math.max(pos - 1, 0); i < n; i++) if (line[i] === FILLED) return;
      out.push(cur.slice());
      return;
    }
    const len = clue[j];
    for (let s = pos; s + len <= n && s + need[j] <= n; s++) {
      if (s > pos && line[s - 1] === FILLED) break;
      let ok = true;
      for (let t = s; t < s + len; t++) if (line[t] === EMPTY) { ok = false; break; }
      if (!ok) { if (line[s] === FILLED) break; continue; }
      if (s > 0 && line[s - 1] === FILLED) continue; // separator before the block
      if (j < k - 1 && s + len < n && line[s + len] === FILLED) continue; // separator after
      for (let t = pos; t < s; t++) if (line[t] === FILLED) { ok = false; break; }
      if (!ok) continue;
      for (let t = s; t < s + len; t++) cur[t] = FILLED;
      rec(j + 1, s + len + 1);
      for (let t = s; t < s + len; t++) cur[t] = EMPTY;
      if (line[s] === FILLED) break;
      if (out.length >= cap) return;
    }
  };
  rec(0, 0);
  return out;
}

// --- propagation -----------------------------------------------------------
// Line solving to a fixpoint. dr/dc optionally seed the dirty lines: when
// the grid is already propagated except for one changed cell, only that
// cell's row and column need re-solving, which makes trials cheap.
// work counts the line solves; the run stops at `limit` with 'stuck'.
function propagate(p, grid, limit, work, dr = null, dc = null) {
  const { width: W, height: H } = p;
  const rowDirty = dr ?? new Uint8Array(H).fill(1);
  const colDirty = dc ?? new Uint8Array(W).fill(1);
  const rBuf = new Int8Array(W);
  const rOut = new Int8Array(W);
  const cBuf = new Int8Array(H);
  const cOut = new Int8Array(H);
  let changed = true;
  while (changed) {
    changed = false;
    for (let y = 0; y < H; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unk = 0;
      for (let x = 0; x < W; x++) { rBuf[x] = grid[y * W + x]; if (rBuf[x] === UNKNOWN) unk++; }
      if (unk === 0) continue;
      if (++work.n > limit) return 'stuck';
      if (!solveLine(rBuf, p.rows[y], rOut)) return 'contradiction';
      for (let x = 0; x < W; x++) if (rOut[x] !== rBuf[x]) {
        grid[y * W + x] = rOut[x];
        colDirty[x] = 1;
        changed = true;
      }
    }
    for (let x = 0; x < W; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unk = 0;
      for (let y = 0; y < H; y++) { cBuf[y] = grid[y * W + x]; if (cBuf[y] === UNKNOWN) unk++; }
      if (unk === 0) continue;
      if (++work.n > limit) return 'stuck';
      if (!solveLine(cBuf, p.cols[x], cOut)) return 'contradiction';
      for (let y = 0; y < H; y++) if (cOut[y] !== cBuf[y]) {
        grid[y * W + x] = cOut[y];
        rowDirty[y] = 1;
        changed = true;
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return verify(p, grid) ? 'solved' : 'contradiction';
}

// Probing: try every unknown cell both ways with line-solve-only trials.
// A value that contradicts is ruled out (the other is set); cells both
// trials agree on are set. Each trial starts from the propagated grid with
// only the trial cell's row and column dirty, so a trial is cheap.
function probeOnce(p, grid, limit, work) {
  const W = p.width;
  let moved = false;
  for (let cell = 0; cell < grid.length; cell++) {
    if (grid[cell] !== UNKNOWN) continue;
    const results = [];
    let contradictions = 0;
    for (const v of [FILLED, EMPTY]) {
      const g = grid.slice();
      g[cell] = v;
      const dr = new Uint8Array(p.height);
      dr[(cell / W) | 0] = 1;
      const dc = new Uint8Array(W);
      dc[cell % W] = 1;
      const st = propagate(p, g, limit, work, dr, dc);
      if (st === 'contradiction') { contradictions++; results.push(null); }
      else if (st === 'solved') { grid.set(g); return 'solved'; }
      else results.push(g);
      if (work.n > limit) return 'stuck';
    }
    if (contradictions === 2) return 'contradiction';
    if (results[0] === null) grid.set(results[1]);
    else if (results[1] === null) grid.set(results[0]);
    else {
      const dr = new Uint8Array(p.height);
      const dc = new Uint8Array(W);
      let ch = false;
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === UNKNOWN && results[0][i] !== UNKNOWN && results[0][i] === results[1][i]) {
          grid[i] = results[0][i];
          dr[(i / W) | 0] = 1;
          dc[i % W] = 1;
          ch = true;
        }
      }
      if (ch) {
        const st = propagate(p, grid, limit, work, dr, dc);
        if (st !== 'stuck') return st;
        moved = true;
      }
      continue;
    }
    moved = true;
    if (work.n > limit) return 'stuck';
  }
  return moved ? 'moved' : 'stuck';
}

function probe(p, grid, limit, work, dr = null, dc = null) {
  const st = propagate(p, grid, limit, work, dr, dc);
  if (st !== 'stuck') return st;
  for (;;) {
    const r = probeOnce(p, grid, limit, work);
    if (r === 'moved') continue;
    return r === 'stuck' ? 'stuck' : r;
  }
}

// --- branching -------------------------------------------------------------
// The first unknown cell of the line with the fewest unknown cells.
function pickFewestCell(p, grid) {
  const { width: W, height: H } = p;
  let best = -1;
  let bestN = Infinity;
  for (let y = 0; y < H; y++) {
    let n = 0;
    let first = -1;
    for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) { n++; if (first < 0) first = y * W + x; }
    if (n > 0 && n < bestN) { bestN = n; best = first; }
  }
  for (let x = 0; x < W; x++) {
    let n = 0;
    let first = -1;
    for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) { n++; if (first < 0) first = y * W + x; }
    if (n > 0 && n < bestN) { bestN = n; best = first; }
  }
  return best;
}

// The line (row or column) with the fewest placements. Only lines with few
// unknown cells can have few placements, so counting is restricted to those.
const MAX_UNK_FOR_COUNT = 24;
function pickLine(p, grid) {
  const { width: W, height: H } = p;
  let best = null;
  let bestCount = Infinity;
  const line = new Int8Array(Math.max(W, H));
  for (let y = 0; y < H; y++) {
    let unk = 0;
    for (let x = 0; x < W; x++) { line[x] = grid[y * W + x]; if (line[x] === UNKNOWN) unk++; }
    if (unk === 0 || unk > MAX_UNK_FOR_COUNT) continue;
    const c = countPlacements(line.subarray(0, W), p.rows[y], 512);
    if (c < bestCount) { bestCount = c; best = { isRow: true, idx: y, count: c }; }
  }
  for (let x = 0; x < W; x++) {
    let unk = 0;
    for (let y = 0; y < H; y++) { line[y] = grid[y * W + x]; if (line[y] === UNKNOWN) unk++; }
    if (unk === 0 || unk > MAX_UNK_FOR_COUNT) continue;
    const c = countPlacements(line.subarray(0, H), p.cols[x], 512);
    if (c < bestCount) { bestCount = c; best = { isRow: false, idx: x, count: c }; }
  }
  return best;
}

// --- search ----------------------------------------------------------------
// Depth-first search with probing at every node and hybrid branching. work
// is the set-wide counter; limit is this puzzle's absolute work cap.
function solvePuzzle(p, work, limit) {
  const grid = new Int8Array(p.width * p.height);
  const dfs = (g, dr = null, dc = null) => {
    if (work.n > limit) return null;
    const st = probe(p, g, limit, work, dr, dc);
    if (st === 'solved') return g;
    if (st !== 'stuck' || work.n > limit) return null;
    // Hybrid branch: a line with few placements is branched on whole; else
    // one cell of that line, majority value first; else the fewest-unknown
    // line's first unknown cell, filled first.
    const pick = pickLine(p, g);
    if (pick) {
      const { isRow, idx, count } = pick;
      const len = isRow ? p.width : p.height;
      const ln = new Int8Array(len);
      for (let i = 0; i < len; i++) ln[i] = isRow ? g[idx * p.width + i] : g[i * p.width + idx];
      if (count <= 128) {
        const pls = enumPlacements(ln, isRow ? p.rows[idx] : p.cols[idx], 512);
        if (pls.length > 0 && pls.length < 512) {
          const dr2 = new Uint8Array(p.height);
          const dc2 = new Uint8Array(p.width);
          if (isRow) { dr2[idx] = 1; dc2.fill(1); } else { dc2[idx] = 1; dr2.fill(1); }
          for (const pl of pls) {
            const h = g.slice();
            for (let i = 0; i < len; i++) {
              const cell = isRow ? idx * p.width + i : i * p.width + idx;
              if (h[cell] === UNKNOWN) h[cell] = pl[i];
            }
            const r = dfs(h, dr2, dc2);
            if (r) return r;
            if (work.n > limit) return null;
          }
          return null;
        }
      }
      let cell = -1;
      for (let i = 0; i < len; i++) if (ln[i] === UNKNOWN) {
        cell = isRow ? idx * p.width + i : i * p.width + idx;
        break;
      }
      if (cell >= 0) {
        const pls = enumPlacements(ln, isRow ? p.rows[idx] : p.cols[idx], 512);
        const at = isRow ? cell % p.width : (cell / p.width) | 0;
        let f = 0;
        for (const pl of pls) if (pl[at] === FILLED) f++;
        const values = pls.length > 0 && f * 2 < pls.length ? [EMPTY, FILLED] : [FILLED, EMPTY];
        const dr2 = new Uint8Array(p.height);
        const dc2 = new Uint8Array(p.width);
        dr2[(cell / p.width) | 0] = 1;
        dc2[cell % p.width] = 1;
        for (const v of values) {
          const h = g.slice();
          h[cell] = v;
          const r = dfs(h, dr2, dc2);
          if (r) return r;
          if (work.n > limit) return null;
        }
        return null;
      }
    }
    const cell = pickFewestCell(p, g);
    if (cell < 0) return null;
    const dr2 = new Uint8Array(p.height);
    const dc2 = new Uint8Array(p.width);
    dr2[(cell / p.width) | 0] = 1;
    dc2[cell % p.width] = 1;
    for (const v of [FILLED, EMPTY]) {
      const h = g.slice();
      h[cell] = v;
      const r = dfs(h, dr2, dc2);
      if (r) return r;
      if (work.n > limit) return null;
    }
    return null;
  };
  const solved = dfs(grid);
  return { grid: solved ?? grid, solved: !!solved };
}

// --- driver ----------------------------------------------------------------
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const ids = readdirSync(I).sort();
const puzzles = ids.map((id) => ({
  id,
  p: parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8')),
}));
// Small puzzles first: they bank points cheaply, and the big ones share
// whatever work is left.
puzzles.sort((a, b) => (a.p.width * a.p.height) - (b.p.width * b.p.height));
const work = { n: 0 };
for (const { id, p } of puzzles) {
  let grid;
  if (work.n >= GLOBAL_WORK) {
    grid = new Int8Array(p.width * p.height); // budget spent: valid empty grid
  } else {
    const limit = Math.min(work.n + PER_PUZZLE_WORK, GLOBAL_WORK);
    grid = solvePuzzle(p, work, limit).grid;
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(p, grid));
}
