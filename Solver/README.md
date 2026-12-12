# Kunundrum native C++ solver (`SOLVER_VERSION` in `solver.cpp`, `kunsolve --version`; independent of the web app)

A dependency-free C++17 exact search engine for the **K4 Kunundrum board code** (see [../K4.md](../K4.md)). The solver accepts a board code (or a file containing one), searches for the **lowest-score** solution (score = moves plus one-time hex bonuses and penalties; fewest moves among equal scores), checks the resulting path against its simulator, and prints the solution in text notation, score, move/group count and search statistics. It does not echo the input K4 code.

**The native solver is independent of the JavaScript game engine, but is integrated into the Replay Lab through WebAssembly.** The solver core is `solveBoard()` (board code + limits in, structured `Outcome` out, progress lines to a log stream); `main()` is a thin CLI wrapper. `make wasm` builds a single-file Emscripten module, and `wasm/bundle.js` builds the browser worker payload consumed by `solver-client.js` and `solver-ui.js`. Changes to `solver.cpp` require rebuilding native binaries and the browser bundle.

Current source and tracked WASM bundle: v0.30. See [RESEARCH.md](RESEARCH.md) for historical benchmarks and difficult-board proofs.

## Build

Linux/macOS with g++ or clang++:

```sh
make
# or: g++ -O3 -std=c++17 -pthread -DNDEBUG solver.cpp -o kunsolve
```

Windows with Microsoft Visual C++ (Developer Command Prompt):

```bat
cl /O2 /EHsc /std:c++17 solver.cpp /Fe:kunsolve.exe
```

Windows with MinGW-w64:

```bat
g++ -O3 -std=c++17 -DNDEBUG solver.cpp -o kunsolve.exe
```

Native executables are **not committed**. Run `make` to build the development executable `kunsolve`; `make release` optionally builds `kunsolve-linux-x86_64`, a statically linked, stripped Linux x86-64 executable (useful for standalone distribution). Both are generated locally and ignored by Git. Run `make clean` to remove them. The browser uses the separately tracked `../kunsolve-bundle.js` WebAssembly bundle, not either native executable.

## Run (from `Solver/`)

```sh
./kunsolve --level 8.1 --catalog ../levels.js
./kunsolve --level 7.6 --catalog ../levels.js --seconds 60 --max-states 2000000
./kunsolve --level 8.1 --catalog ../levels.js --max-depth 17          # prove there is no solution of 17 moves or fewer
./kunsolve 'K4.YOUR_CODE' --seconds 120 --max-states 3000000
./kunsolve board-code.txt --algorithm forward
cat board-code.txt | ./kunsolve -
```

The solver reads `levels.js` from the current directory by default. In this repository the catalog and the shared `engine.js`/`codec.js` live in the app directory (not in `Solver/`); pass `--catalog ../levels.js` when running from `Solver/`.

Options:

- `--algorithm auto|forward|bidirectional|beam` — `bidirectional` is the [bidirectional search](#bidirectional-search); `auto` chooses it when there are no hexes and the terminal-state enumeration fits the seed limit, otherwise forward. The old `balanced` option is no longer accepted.
- `--max-states N` — maximum combined stored states (forward + reverse), default 3,000,000; `0` = unlimited.
- `--threads N` — worker threads for forward and bidirectional search (default 0 = all cores; beam search and the WASM build are single-threaded). Completed searches merge candidates deterministically; thread count affects speed, and wall-time cutoffs may change incomplete results.
- `--max-memory MB` — search-storage budget in MB (default none; not a hard process-memory limit). A stored state costs its packed key (about 8 bytes for 8 balls) plus a 4-byte index-table slot at load 0.25–0.5. Routes are rebuilt rather than stored per state.
- `--seconds S` — wall-clock search limit, default 60; `0` = unlimited.

- `--beam-heuristic static|dynamic` — beam ranking (default `static`); see [Beam search](#beam-search-heuristic-certifies-in-special-cases).
- `--beam-width N` — states kept per layer by `--algorithm beam` (default 200,000); `--seed N` — its tie-break seed (default 1).
- `--split-depth P` / `--reverse-depth R` — bidirectional search only (v0.24). Builds the reverse set once (to depth R; without `--reverse-depth` it grows until it would use about 40% of `--max-states`/`--max-memory`, so one of the three is required), then runs a separate forward search from every distinct state at depth P against it, freeing each run's forward states afterwards. The memory peak is the reverse set plus ONE root's forward states, so it trades time for memory: roots overlap (moves of different balls commute), so total work grows with P. Prefer the smallest P that fits, typically 1 or 2. Use `--max-depth` for lower-bound proofs. Too small an R makes every root's forward search deep and slow.
- `--disk-dir DIR` / `--disk-buckets N` — bidirectional search only (v0.25; native build). The reverse set is built in RAM exactly as for `--split-depth` (`--reverse-depth R`, or a `--max-states`/`--max-memory` budget; 40% of it is used), while the FORWARD layers live on disk in `N` hash buckets (default 256): each layer is expanded by reading its bucket files and writing every successor to the candidate file of its bucket (meeting the reverse set on the way), then each bucket is deduplicated against all its earlier layers, one bucket table per thread. Only sequential file access, every state is expanded once (no overlap, unlike `--split-depth`). RAM = reverse set + `--threads` bucket tables (raise `N` if those get large); disk = about one packed key per forward state plus one layer of candidates (roughly 5-8 candidates per new state). The files are deleted afterwards. Use `--max-depth` for lower-bound proofs; a found route is rebuilt from the layer files. Cannot be combined with `--split-depth`.
- `--max-depth N` — only consider solutions of at most N moves (N >= 1, default unlimited); see [Depth limit](#depth-limit-certifying-a-known-solution).
- `--max-score N` — only consider routes with score at most N (default: no bound); see [Score limit](#score-limit).
- `--no-groups` / `--group-cap N` — minimum-group routes (v0.28), see [below](#minimum-group-routes-v028). `--no-groups` prints the plain route instead; `--group-cap N` (default 10,000,000; 0 = unlimited) is the most states on optimal routes the pass handles before it gives up and prints the plain route.
- `--difficulty` (v0.30) — compute exact decision density on the complete optimal-route graph of a hex-free board, when the minimum-group graph pass completes. At each state, count distinct legal successors a and distinct successors b on an optimal route, then take log2(a/b); backward DP averages this quantity over uniformly chosen optimal successors and divides by the optimum length. Does not count notation or phase aliases multiple times. The result is a difficulty proxy, not a guarantee of human difficulty. `--json` and the WASM API return `decisionDensity` (null when unavailable, including `--no-groups`, graph cap, timeout, unsupported search or trivial optimum). They also return `groupsOptimal`, true only for a certified minimum group count (or a certified route with at most one move). The density pass is optional and leaves ordinary search unchanged. A time or allocation limit in the density pass retains the already certified route. The tracked WASM v0.30 bundle supports this flag; the generator supports older bundles via a marked approximation.
- `--json` — print the result as one JSON object (`exit`, `status`, `hasSolution`, `score`, `moves`, `groups`, `groupsOptimal`, `decisionDensity`, `solution`, `lowerMoves`, `hasLowerScore`, `lowerScore`, `algorithm`, `states`, `transitions`, `memoryMB`, `elapsed`, `error`) instead of text; the WebAssembly export returns the same object.
- `--quiet` — hide per-depth progress; statistics and results still print.

Outcomes/exit codes:

- **OPTIMAL** (exit 0): accepted solution with the lowest possible score (fewest moves among equal scores), proved by exhaustive exploration. The output lists `Score:`, `Moves:` and `Groups:` (see [Minimum-group routes](#minimum-group-routes-v028)). The solution is printed separately from the K4 board code.
- **UNSOLVABLE** (exit 3): entire reachable-state search exhausted without an accepted completion.
- **INCONCLUSIVE** (exit 2): time, state or memory budget was exceeded; no optimality claim.
- **SOLUTION FOUND (optimality not certified)** (exit 2): solution verified, but incomplete layers prevent an optimality guarantee.
- **NO SOLUTION WITHIN N MOVES** (exit 4, only with `--max-depth N`): every sequence of at most N moves was covered and none is accepted, so the optimum is at least N+1 moves (or the board is unsolvable).
- **NO SOLUTION WITH SCORE <= N** (exit 4, only with `--max-score N`): every route that could score N or less was covered and none finishes the board, so the optimal score is at least N+1 (or the board is unsolvable). It is never reported as UNSOLVABLE, because pruned states mean the whole space was not covered.
- Beam search is primarily heuristic; on hex-free boards it may certify an optimum if its search layers have not dropped states (see the beam section).
- Invalid input or unsupported forced algorithm: exit 1.

## Depth limit: certifying a known solution

`--max-depth N` restricts the search to solutions of at most N moves. Its main use is to certify a solution you already have. **This certifies the move count, which equals the score only on boards without hexes.** On boards with hexes, longer routes can have lower scores: certify with `--max-score S-1` without a depth cutoff or an unrestricted `OPTIMAL` result. If a hex-free level has a replay-verified solution of L moves:

```sh
./kunsolve --level 8.1 --catalog ../levels.js --max-depth 17     # L = 18
```

- **exit 4** (`NO SOLUTION WITHIN 17 MOVES`): nothing shorter exists, so the known L-move solution is optimal.
- **exit 0** (`OPTIMAL`): a shorter solution exists; it is printed and replay-verified.
- **exit 2** (`INCONCLUSIVE`): time or state budget ran out; no claim.

With hexes, `--max-depth N` returns the lowest score among routes of at most N moves; `OPTIMAL` is printed only when no longer route can score lower (a route of more than N moves scores at least N+1 plus the sum of all negative hex values).

## Score limit

`--max-score N` starts the search with the bound "score at most N": every state whose lower bound (`score so far + unlocked balls + unconsumed negative hex values`) exceeds N is discarded from the start, instead of only after a route has been found. To certify a saved route that scores S, run with `--max-score S-1` and expect exit 4; with `--max-score S` the solver returns the optimal route (score S, `OPTIMAL`). It works on hex boards, where `--max-depth` does not certify the score. Without hexes the score is the move count, so `--max-score N` is turned into `--max-depth N` and the bidirectional search can be used.

```
./kunsolve --level 1.8 --catalog ../levels.js --max-score 4   # exit 4: no route scores 4 or less
./kunsolve --level 1.8 --catalog ../levels.js --max-score 5   # OPTIMAL, score 5 (10 moves)
```

The bound can be weak with many large negative hexes; see [RESEARCH.md](RESEARCH.md#difficult-catalog-boards) for successful tight-score proofs and earlier inconclusive runs. Do not combine score and depth limits when claiming a global score bound: a certificate with both limits covers only the restricted space.

Searching with `--max-depth L` instead also certifies (it returns `OPTIMAL` with L moves), but `L-1` is cheaper because the last layer is never expanded.

How it is applied: forward BFS stops expanding at the limit, and on the final layer only tests whether a generated state is accepted without storing it, which saves the largest layer's memory. Bidirectional search ignores meeting points longer than N and certifies once the complete forward and reverse depths together reach N. A bound is only reported when no state, time or rotating-arrow choice budget was exceeded. The limit gives a bound on length; it does not by itself make BFS faster, but it is the natural cut-off for a future A*/IDA* search.

## Algorithms

### Forward breadth-first search

All game features use the same transition semantics as `engine.js`: all four ball directions; fixed and rotating arrows (shared clock, see below); tunnels; colored/universal teleports; consumable hexes and score; toggle switches/walls/teleports; permanent goal locking. **Rotating arrows:** the clock phase is not search state; the player picks it before every move, so each (ball, direction) is simulated for each distinct phase (4 if some arrow is clockwise/counterclockwise, 2 if only flip arrows, none when the move meets no rotating arrow) and phases giving the same trajectory are one move. The route output uses the `(->xy)` notation of RULES.md §5 (`xy`: orientation of the first rotating arrow, plus that of the first period-4 arrow after a flip arrow). **Tunnels** replace the step across an opening: the ball enters the partner cell heading inward (that cell is processed like any entered cell); a blocked exit stops the ball at the entrance.

States are quotiented by permutations of same-colored balls; route reconstruction assigns them back to the original G1/G2/... IDs. The state key contains all mutable gate, switch, teleport and consumed-hex flags. The score is not part of the key: for one geometry and one set of consumed hexes the score (moves + consumed hex values) only grows with the move count, and breadth-first order reaches every such state with the fewest moves first, so the first arrival is the best one.

**Objective.** Without hexes, the score equals the move count, so the first complete state is optimal. With hexes a longer route can score lower. The search continues past the first solution found and discards every state whose lower bound cannot beat the best score found: `score so far + (unlocked balls, one move each) + (sum of unconsumed negative hex values)`. Breadth-first order means equal scores are found fewest moves first. `OPTIMAL` is only printed once the whole bounded space is covered. The bound can be weak with large negative hexes; use a tight incumbent score when available.

### Switch-aware bidirectional breadth-first search

The reverse search enumerates **genuine predecessor transitions** for static walls, fixed arrows, teleports, and **switches controlling gates and teleports**, including the game's blocked-closing rule. As before, a backward edge is accepted only if the corresponding forward move reproduces its successor state; the final reported path is also independently replayed from the original initial board.

The starting reverse frontier includes **all possible terminal gate configurations**, using one bit per gate *group* (gates controlled by exactly the same switches), not one bit per individual wall. This works because all gates in a group always flip together. Controlled teleports are similarly enumerated, while uncontrolled teleports retain their initial state. States differing only in the switch's visual on/off indicator are safely merged: the indicator never affects move legality or switch behavior, only the actual gate/teleport flags do.

- Boards always have exactly one goal per ball of the same color (the parser rejects anything else).
- **Switches are supported**, including simultaneous toggling of multiple gates and dynamic teleports.
- **Consumable hexagons** still need forward search (or beam). Fixed/rotating arrows, tunnels, active and inactive teleports are supported by the bidirectional search too (the reverse search treats each clock phase as a static arrow layout and tunnels as extra edges).
- If enumerating terminal configurations exceeds a conservative limit (16 bits or one quarter of the state budget), auto mode falls back to forward BFS.
- Reverse expansion ray-casts backward from each ball's destination over the same move rules as the forward search (stoppers, fixed arrows, teleports), so its cost follows the number of real predecessors, not cells x 4. There is no fixed reverse depth cap; the state/byte/time budget and `--max-depth` bound it.
- A reverse layer cut short by the time/state budget is discarded, and the solver issues an optimality certificate only after complete reverse and forward search layers cover all shorter candidate paths.

This is an **exact**, not heuristic, algorithm when it terminates successfully. Reaching resource limits remains inconclusive. Runtime and state count need not always improve relative to forward BFS; on easy switch boards, bidirectional reverse enumeration can have extra overhead.

## Bidirectional search

The exact bidirectional search uses a shared budget (`--max-states`, `--max-memory`) and alternates layers of the side with the smaller frontier. New states are looked up in the other store. The first valid meeting in a new layer can certify optimality when complete layers exclude shorter routes. `rebuildForwardFast` enumerates predecessors via `forEachPred` and looks them up in the forward store; reverse route reconstruction follows successors in the reverse store.

- Certification: with the forward side complete to depth `fd` and the reverse side to depth `rd`, every route of at most `fd + rd` moves has been found, so the best candidate is optimal once `fd + rd >= best - 1`.
- When a resource limit is reached, completed layers give `Lower bound: at least N moves` with `N = fd + rd + 1` when available. Forward and beam modes have their own bound-reporting conditions. An inconclusive result never establishes unsolvability.
- Native parallel expansion uses read-only stores in workers (batches of up to 32 tasks × 1024 parents); candidate records are merged in task order. The hash table is rebuilt using parallel CAS slot claims. WASM remains single-threaded.
- `--split-depth` and `--disk-dir` retain a shared reverse set and use separate forward subsearches or disk buckets respectively (see options above). Historical performance and proofs: [RESEARCH.md](RESEARCH.md).

## Minimum-group routes (v0.28)

A **group** is a maximal run of consecutive moves by the same physical ball, the unit of the solution notation, so fewer groups means a shorter, more natural string. Among the routes of the optimal length the solver prints one with the **fewest groups** (`Groups:` in the output, `groups` in `--json`). It does this after the search, so the search itself is unchanged (no extra memory per state):

1. The search certifies the optimal length D. The states that lie on some route of D moves form the *optimal-route graph*, layered by move count. Bidirectional search: every optimal route crosses from forward layer `fd` to reverse layer `rd` by one move; those bridges are enumerated and the graph is collected from them (backwards by predecessors, forwards by moves). Forward search: the finished positions are re-derived from the last complete layer and every layer is marked backwards, which costs one more expansion of the searched layers.
2. On that graph a backward DP stores per node `h` (fewest groups of any remaining route, its first group counted whole) and a mask of the balls that can make the first move of such a route. Continuing with the ball that moved last is free and any other ball costs one group, so the groups still to pay after a move by ball `m` are `h - [m in mask]`; nothing else is needed. A forward walk then realizes the minimum. The optional `--difficulty` pass computes the mean log2(distinct legal successors / optimal successors) by another backward DP on the same optimal-route graph. It does not change the route. See [../GENERATOR.md](../GENERATOR.md#selection-difficulty-and-compatibility) for the generator's use of this metric.

Applies to the in-RAM forward and bidirectional searches on boards without hexes (and up to 32 balls). Not applied to `--split-depth`, `--disk-dir`, beam search or boards with hexes; they print the plain route. If the optimal-route graph exceeds `--group-cap` states, or the time limit hits, the plain route is printed (a note goes to the log). `KUN_VERIFY_GROUPS=1` (tests) re-checks the DP against an exact computation over every (state, last mover) pair.

## Beam search (heuristic; certifies in special cases)

`--algorithm beam` is for boards where the exact searches cannot finish (see [RESEARCH.md](RESEARCH.md#beam-search-experiments) for level 9.9 comparisons). It is meant to **lower the upper bound**; the route is re-simulated by the solver before printing. **Certification:** on boards without hexes the score is the move count, so as long as the beam width has never dropped a state the beam is a plain BFS; a route found in layer D is then proved optimal (`OPTIMAL`, exit 0) if no state was dropped while building layers 1..D-1 (state dedup uses a 64-bit hash, a collision probability of about 1e-6 at 10 million states). Otherwise the output is `SOLUTION FOUND (optimality not certified)` (exit 2), with `Lower bound: at least N moves` for the complete layers before the first drop. If the whole reachable space is enumerated without drops and no route exists, the result is `UNSOLVABLE`; with `--max-depth` and no drops the result is `NO SOLUTION WITHIN N MOVES`. Boards with hexes are never certified.

- One layer per move; only the `--beam-width` best new states of each layer are kept (states already kept in earlier layers are dropped). Memory is roughly `3 x width x (state bytes + 20)` for the candidates of a layer plus the kept layers (needed to rebuild the route); `--max-memory` and `--seconds` stop the search (then `INCONCLUSIVE`).
- Ranking: sum over unlocked balls of the moves a *lone* ball needs to reach a free goal of its color (walls, gates, fixed arrows, teleports as initially set; other balls ignored), minimised over the ball-to-goal assignment (exact for up to 4 balls per color, greedy beyond), plus the hex score collected so far, plus a small random tie-break (`--seed`). The heuristic is inadmissible (other balls can act as stoppers) which is fine for an upper bound.
- Boards without switches (tunnels, rotating arrows and hexes included) use an allocation-free move generator; boards with switches use the generic `successors()` and are much slower. Hexes are supported: the search continues past the first route while a lower score is still possible.
- `--beam-heuristic dynamic` (boards without switches and rotating arrows) replaces each lone-ball distance by `min(static, distance with the other balls fixed where they stand now)`, so moving a ball into a spot where it stops another ball is rewarded immediately. It is slower per state but can improve results at small widths. Try `dynamic` for smaller widths (5,000–50,000) and `static` with a very wide beam when time allows; see [RESEARCH.md](RESEARCH.md#beam-search-experiments).

- Tip: wider beams and different `--seed` values give different routes; the best route found can be passed to the exact search as `--max-depth (length - 1)` once it is affordable.

## Tests

Node.js (optional, for independent cross-validation) is needed only for tests; the C++ solver itself has no Node dependency:

```sh
node tests/integrity.js
node tests/verify.js
node tests/mechanics.js
node tests/split.js
node tests/groups.js
node tests/difficulty.js
```

`tests/verify.js` runs several real catalog levels and simple feature fixtures, decodes the input K4 codes with the app's JavaScript codec, and replays every solution using the *original* JS `engine.js`.

`tests/verify.js` also runs beam search on 1.7, 1.8, 2.2 (known optimal scores 3, 5, 9), 7.3 and 8.1 plus basic, rotating-arrow and switch fixtures: each route must replay in the JavaScript engine; on hexed levels and on 8.1 at width 20,000 the output must say "optimality not certified", while 6.6 at width 2,000,000 and the tiny fixtures must be certified `OPTIMAL`. `tests/mechanics.js` (called by `verify.js`) checks tunnels and rotating arrows on small hand-made boards against a brute-force BFS built on the JS engine (`Core.applyMoveAtPhase` over every phase): forward, bidirectional and beam must all return its optimum, and the routes must replay.

`tests/difficulty.js` checks the exact density on the 13- and 28-move comparison boards (forward and bidirectional, group cap/no-groups and JS replay metrics). `tests/groups.js` checks the minimum-group routes (known minima on eight levels, forward against bidirectional search, the exact self-check `KUN_VERIFY_GROUPS=1`, `--no-groups`, `--group-cap` fallback).

`tests/split.js` checks the v0.24 predecessor fixes (24.1 and 8.6) and `--split-depth` against the plain bidirectional search on 10.8.

The integrity suite checks representative invalid K4 inputs in JS and native builds, round-trips all 300 catalog routes in JS and replays them to completion. It skips native validation without a current local executable. Generator construction fixtures and benchmarks are described in [../GENERATOR.md](../GENERATOR.md).

## WebAssembly integration

The tracked `../kunsolve-bundle.js` is generated by Emscripten and the bundler. `../solver-client.js` runs each solve in a fresh Blob worker with its own heap; progress and structured JSON results are reported to the caller, and completion/cancellation terminates the worker. `../solver-ui.js` owns the Solver dialog. Routes are independently verified against the JavaScript engine. This works from file:// and HTTP(S).

The WASM build is single-threaded; its maximum heap is 2 GB, and the app's solver memory setting is capped at 1500 MB. Native disk search is unavailable in WASM. WASM threads are not planned: SharedArrayBuffer/cross-origin isolation would conflict with offline file:// operation.

From Solver/ (Emscripten on PATH; Playwright/Chromium for browser tests):

```sh
node wasm/build.js
make
node wasm/api-test.js
node wasm/browser-test.js
node wasm/ui-test.js
```

See [wasm/README.md](wasm/README.md) for setup. The API test compares WASM JSON results with the native solver and replays routes; the browser test exercises the client on file:// and HTTP, and the UI test exercises the Solver dialog.

## Known limits

- The app's K4 **board codes** are supported (`--catalog` reads `levels.js` lines `id = K4.<board code><route>`; a route after the board code is ignored by the solver, which also accepts exported codes that include one; solutions are printed without commas). Legacy K1/K3 and arbitrary JSON board files are not directly accepted; import/export JSON through Replay Lab first.

- Memory usage is dominated by the graph of visited states. `--max-states` is a count, **not** a strict memory budget.
- Native `parseCode` rejects incorrect goal counts, overlapping ball positions, balls inside walls/active gates, tunnel openings in walls and a lone universal teleport without a partner. K4 prevents overlapping floor-feature tokens and regenerates IDs by cell order. Validate custom boards with `Core.validateBoard` before invoking the solver (SOLVER-003).
- Boards with many hexes still have a large search space, since every subset of consumed hexes is a distinct state, and the score bound is weak with large negative hexes (7.3 is inconclusive at small budgets; the project owner has since proven it optimal with a tight `--max-score`).
- Forward and bidirectional search are multi-threaded (v0.19, `--threads`); beam search is not. The WASM build (`wasm/`) is single-threaded.

### Existing solutions as test inputs

Solutions supplied by a user are useful as **upper bounds** for branch-and-bound/heuristic search, and especially as 300 realistic regression fixtures to test move generation, switches, and output validity. A plain forward BFS already explores by increasing depth, so an incumbent doesn't automatically speed it up, but it can constrain depth in A*/IDA* or meet-in-the-middle variants. A supplied solution's length can be used with `--max-depth` (see above); the solver ignores any compact saved route appended to a K4 board code.

## Optional solver improvements

These ideas are optional, not committed feature plans. See [RESEARCH.md](RESEARCH.md) for historical results.

- **SOLVER-020 — local optimizer:** optimize part of a saved route or a subset of balls by exact search; port the windowed prototype when a rough long route warrants it.
- **SOLVER-006 — forward and beam move generation:** reduce allocation overhead of the generic simulator, investigating the fast stamp-array move generator where applicable. States are already packed, so the older full-State-node proposal is obsolete.
- **SOLVER-008 / SOLVER-012 — A* / IDA*:** admissible bounds and a depth/score cutoff; remaining unlocked-ball count is admissible, naive lone-ball sliding distance is not (other balls and gates can be stoppers). IDA* can use little memory.
- **SOLVER-013 — resumable search:** save the frontier/store and resume from a completed depth.
- **SOLVER-016 — beam quality:** exact reverse region, small endgame databases, automatic width/seed iteration, incumbent feedback into exact search.
- **Storage and disk:** reduce layer-candidate writes with better deduplication; investigate one-byte hash tags at higher load (~0.75), inline keys (cost: insertion order and growth peaks), floor-only key packing and same-color combination ranking. See the storage and disk experiments in [RESEARCH.md](RESEARCH.md).
