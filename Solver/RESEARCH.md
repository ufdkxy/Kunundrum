# Kunundrum solver research

Board-specific certification arguments, historical performance measurements and experimental findings. Current algorithms, commands and limitations are in [README.md](README.md); current catalog totals and 10.10 bounds are in [../STATUS.md](../STATUS.md). Measurements are historical and machine-dependent. External proofs and prototypes are summarized from the former STATUS.md, not reproduced here; a replay alone verifies an upper bound, not a lower-bound proof.

## Difficult catalog boards

### 10.10 — open

As of 2026-12-08, the best saved solution has 98 moves (score 98), and the documented lower bound is 87 (raised from 68). The project owner's external package `Kunundrum_10_10_validate87` supplies a computer-assisted certificate, reproduced from scratch but conditional on hand-argued coverage and admissibility lemmas. This summary does not substitute for those arguments.

A windowed optimizer outside the repo reduced 113 to 107 moves (windows with at most five free balls); further work reduced this to 106 on 2026-12-01, then the project owner found 98 on 2026-12-08. Either improving the upper bound or raising the lower bound is useful.

### Closed boards

**What closed 7.3 and 30.4:** `--max-score N` (N = best known score − 1) with forward BFS prunes hexagon boards drastically; 30.4 certifies score ≥ 27 in 59 s (9.6M states, 248 MB). Use it first on any hexagon board before trying other ideas.

**What closed 9.9:** `--disk-dir` (v0.25) with the reverse set in RAM and the forward layers on disk found an **optimal 38-move route** (the beam search's 42 was not optimal), now embedded in `levels.js`.

**What closed 15.8:** not brute force (that proved only ≥ 22 moves: v0.25 `--disk-dir` on the project owner's machine, 2026-11-26, reverse depth 9 in RAM with 278M states in 321 s, forward depth 12 on disk with 1.9B states; each further layer needs 3 to 4 times the disk and time, and the scratch disk filled up) but a **board-reasoning proof that the embedded 29-move route is optimal** (2026-11-29, full write-up originally recorded at `Solver/lb158/15.8.md`, not tracked in the current repository). Hand-proved lemmas bound the moves of the two switch pressers (both switches must be pressed, a presser making k presses needs ≥ 2k+3 moves, so at least 24 moves from the press count alone), and an exact search of a relaxed two-wing game (historical external `Solver/lb158/two11.cpp`; hall and shaft moves generated mechanically from `engine.js`, exact shaft arrangement, 4 to 5 presses at most) finds no solution of 28 moves or fewer while still admitting the saved 29-move route move by move. The lemmas' board facts are machine-checked (`lemmas.js`), the model's moves are validated against `engine.js` (hundreds of thousands of random moves), and the search code was reviewed. A windowed optimizer also finds no shorter route (up to 8 free balls). **Independently confirmed (2026-12-01)** by a separate relaxed-arrow A* with per-colour pattern databases (a record supplied by the project owner, outside the repo): it reaches smallest open f = 29 (44.7M states), i.e. no solution of 28 moves or fewer, and a rerun here reproduced its counts exactly; its model was checked against `engine.js` (130,948 real moves, 0 mismatches) and its heuristic never exceeded the true remaining cost (the 29-move route, and 90 off-route states solved exactly). Its activation-count lemma (at least 3 successful switch activations) is hand-argued, as in the proof above.

Earlier `--max-score 0` runs on 7.3 were inconclusive at 2M states (10 s) and 8M states (54 s); the tight-score certification above is the later result.

## Exact-search performance and correctness

### Earlier bidirectional-search comparison

Benchmark (single run in this environment; timings are not portable):

| Board | Algorithm | States | Result | Time |
|---|---|---:|---|---:|
| 6.6 | Switch-aware bidirectional | 30,078 | Optimal 18 | 0.28s |
| 7.4 | Switch-aware bidirectional | 261,652 | Optimal 27 | 1.63s |
| 7.4 | Forward BFS | 1,500,000 | Inconclusive | 9.86s |
| 8.1 | Bidirectional | 730,064 | Optimal 18 | 9.66s |

Earlier benchmark records for the now-consolidated search modes: the balanced mode solved 10.8 (28 moves) with 812k states vs 1.2M in the old bidirectional mode; 10.9 (28 moves) used 2.7M states in 6 s vs 2.8M. These modes were consolidated into the present bidirectional search.

### Packed-state storage (v0.18)

`Store` nodes now hold only the packed state (parent u32, depth u16 and move 3 bytes removed, 9 of ~17 bytes for 8 balls); depth comes from layer bounds (`Store::bounds`/`depthOf`) and the route is rebuilt after a successful search (`rebuildForward`: first node of the previous layer with the wanted successor; `rebuildReverse`: a successor stored one layer lower in the reverse store). Checked on 10.9, 10.8, 5.7, 1.7: identical states, transitions, score and speed; memory 66 to 42 MB on 10.9 (about 1.55x, less than first estimated because the 4-byte index table, 8-11 bytes per state at load 0.25-0.5, was left alone). Bidirectional routes can differ from v0.17 in the reverse half (same length). Further storage ideas belong in the solver README backlog.

### Parallel layer expansion (v0.19)

Implemented with `--threads N` (default 0 = all cores; WASM always 1). Per batch of 32 tasks x 1024 parents the workers only read the stores and emit candidate records (key, hash, and for bidirectional the index of the same state in the opposite store); the main thread merges them in task order with prefetching, so routes, state and transition counts are identical for every thread count and, for bidirectional, identical to v0.18 (checked on 10.8, 10.9, 5.7, 1.7 with 1, 2 and 8 threads; `verify.js` and `mechanics.js` pass). The hash table is rebuilt in parallel (CAS slot claim). Measured only on a 2-core sandbox: 10.9 9.5 s to 6.2 s with 2 threads (1.5x); the serial merge was 25% of the run before moving hashing and the meeting check into the workers, so expect roughly 4-5x on 8 cores (to be measured on the real machine).
WASM threads are not planned: they would need `SharedArrayBuffer` (cross-origin isolation, impossible from `file://`) and the 2 GB wasm32 heap limit remains.

### Route reconstruction and early certification (v0.22)

After the search certified, `rebuildForward` scanned the previous layer (single-threaded, with the allocation-heavy move simulator) for a parent at every depth; on a run with 69M states (search done at 24.6 s, total 73.7 s; the user did not say which level) this added about 49 s before the solution was printed. Bidirectional search now reconstructs the forward half with `rebuildForwardFast`: it enumerates the predecessors of the current state (the same `forEachPred` the reverse search uses) and looks them up in the forward store, so the cost per step is a handful of lookups (0.3 ms in total on 10.9). `--verbose` output shows `rebuilding route` / `route rebuilt` timestamps. Same state/transition counts; routes may differ from v0.21 in the forward half (same length). `forwardBFS` (hex boards) still uses the old scan. Checked on 10.8, 10.9, `verify.js`, `mechanics.js`. **Early certification (also v0.22):** the first candidate found in a layer in progress is already optimal (completed layers prove no route of at most fd+rd moves, and the candidate has at most fd+rd+1), so the merge stops at once instead of finishing the layer (10.9: 2.72M to 2.16M states, 6.2 s to 4.6 s; identical output for 1 and 2 threads).

### Split search and predecessor completeness (v0.24)

Split search keeps one reverse set in RAM and runs the forward search per depth-P root (memory for time; see Solver/README.md). Testing it exposed two gaps in the predecessor enumeration (`forEachPred`/`backReach`) used by the reverse search and route rebuild: (1) the start cell's gate was tested against the post-move gates, wrongly rejecting a ball that leaves a gate cell closed by its own switch; (2) a move that loops back over its own start cell and ends there was dropped. v0.23 therefore could certify a non-optimal result (24.1: OPTIMAL 14, true optimum 13, which is the saved route) or fail route reconstruction (8.6). After the fix a predecessor-completeness check passes on all 300 levels, and the project owner re-ran the levels that need long runs (2026-11-26): all certify optimal again, except 9.9, 15.8 and 10.10, which were skipped (9.9 was later closed with v0.25). Regression tests: `Solver/tests/split.js`.

### Disk-based forward layers (v0.25)

Reverse set in RAM (as for `--split-depth`, `--reverse-depth R`), forward layers as hash-bucketed files with per-bucket deduplication against all earlier layers (sequential I/O only, every state expanded once; routes are rebuilt from the layer files; the files are deleted afterwards, except when the process is killed). **Closed 9.9 (optimal 38, 2026-11-26).** On 15.8 it reached forward 12 + reverse 9 (bound 22, no progress) before the scratch disk filled up. Limits: the candidates of a whole layer are written before they are deduplicated (only a 1M-entry per-thread cache removes repeats), so peak disk is about the stored forward states plus roughly 8 candidates per new state of the layer being built (times the key size); the last layer is the problem. Native build only (WASM refuses it). Tests: `Solver/tests/split.js` on 10.8, 24.1 and 8.6.

### Minimum-group catalog pass

`levels.js` (app 4.17.3, 4.17.4 for 9.10, 10.1, 10.3, 18.1 from the project owner's longer runs): 130 routes replaced by minimum-group routes with the same move count. Kept as they were: 9.9, 10.10, 15.8, the levels that hit the solver's limits (7.3, 9.8, 18.10, 28.2, 30.4) and boards with hexes (no group minimization there; routes already at or below the solver's count stay).

## Beam-search experiments

- Level 9.9 (true optimum 38), static: widths 5,000 / 20,000 / 100,000 / 300,000 / 600,000 / 1,000,000 gave 63 / 59 / 53 / 42 / 42 / 42 moves. Width 300,000 took about 45 s and width 20,000 about 3 s.
- Dynamic: widths 5,000 / 20,000 / 50,000 / 120,000 / 300,000 gave 56 / 51 / 50 / 49 / 48 moves. About 5× slower per state, but better at small widths; static won at large widths on this example.

## Route-window optimization

**Local optimizer** (SOLVER-020): take a stored route, free a window of consecutive moves (or a subset of balls) and search exactly for a cheaper replacement; iterate. Prototype outside the repo cut 10.10 from 113 to 107; a full-mechanics scratch copy (2026-11-22) found no improvement on 15.8, so it is not yet worth adding to `solver.cpp` (port it only if a rough long route turns up that exact search cannot finish).

## Regression evidence and historical timings

Versions before v0.4 minimized moves even on hex boards, incorrectly certifying 1.7 and 1.8; the present score-aware objective is described in the solver README. The v0.24 predecessor regressions above are another reason to keep replay and certification checks separate.

Latest full runs: solver and codec 2026-11-11/12 (`make`, then `node tests/verify.js` 10 cases, `random-compare.js` 50/50, `random-switch.js` 100/100; both random suites were later removed together with `--no-code`); later solver versions re-ran `verify.js` (13+ cases incl. 10.8 optimal 28, hub/off-exit teleports, wall color, beam) and `tests/mechanics.js` (all algorithms vs a brute-force oracle on tunnel/rotating-arrow boards). Certified optimal scores in `verify.js`: 6.6 → 18, 7.1 → 15, 7.4 → 27, 7.6 → 20, 7.10 → 27, 8.1 → 18, 10.8 → 28; with hexes 1.7 → 3 (13 moves), 1.8 → 5 (10 moves), 2.2 → 9 (14 moves). The 2026-11-22 catalog check (all 300 embedded routes replay and finish) is summarized in [../STATUS.md](../STATUS.md).

Tested on the following supplied catalog levels (times vary by machine):

| Level | Optimal moves | Algorithm | Typical environment time |
|---|---:|---|---:|
| 6.6 | 18 | Bidirectional BFS | < 1 s |
| 7.1 | 15 | Bidirectional BFS | ~ 5 s |
| 7.4 | 27 | Bidirectional BFS | ~ 2 s |
| 7.6 | 20 | Bidirectional BFS | < 1 s |
| 7.10 | 27 | Bidirectional BFS | < 1 s |
| 8.1 | 18 | Bidirectional BFS | ~ 10 s |
| 10.8 | 28 | Bidirectional BFS (`--max-depth 27`) | ~ 25 s |

Earlier default-budget runs were inconclusive on 7.3 and 10.9; later runs certified both. For current test commands see [README.md](README.md).
