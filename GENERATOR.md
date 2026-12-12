# Kunundrum random generator — tuned construction (4.22.0)

## Production configuration

The generator uses the original 4.17.6 forward-walk/goal-selection algorithm (experiment B), with the 4.21.0 decision-based selection loop and the validated tuned70 construction mixture. See `generator.js` for the implementation. Neither the codec nor solver changed. The tracked WASM bundle is v0.30.

- Draw wall family **once per generation request**: rooms 70%, clumps 30%. Four distinct colors, catalog size distribution and nominal mechanic rates (arrows 30%, teleports 40%, tunnels 15%, gates 30%) remain unchanged. Gate cap remains five.
- Draw one quota range per request; draw a uniform integer within it for each construction walk, not a target optimum. Actual witness length can exceed the quota (cap 70).
- On rooms, draw partition count, second-opening probability and gate strategy once per request. A mechanic profile is drawn per candidate, with a retry after 120 wall attempts; up to 12 walks per layout. Explicit small/flat boards use the original clumps and four-draw quota for feasibility.
- The walk weights stoppers and unused elements as in B, prohibits repeated stops including switches, and uses the latest viable goal snapshot after the shared quota is reached. No distance-gain weighting or distance/stopper snapshot score. Atomic teleport families, per-gate counterfactual usage and deadlines are retained.
- Accept the first qualifying board **after** the usual unused-element pruning/re-solve comparison. Aim for OPT ≥12, decision density ≥2.0 and minimum groups. The 4.5 s total and 1 s per-candidate budgets, final group/graph retry, conservative density-estimate compatibility and best-certified fallback are unchanged. A budget fallback can be short; these thresholds are targets, not an unconditional guarantee. No upper bound/length band, heuristic prefilter or unused-floor penalty.

| Quota | Distribution | Mean | Clumps weight | Rooms weight |
|---|---|---:|---:|---:|
| Q1 | Sum of four independent uniform 4–7 draws | 22 | small-board fallback only | — |
| Q2 | Uniform 16–28 | 22 | 0% | 15% |
| Q3 | Uniform 12–32 | 22 | 0% | 0% |
| Q4 | Uniform 20–32 | 26 | 20% | 45% |
| Q5 | Uniform 24–40 | 32 | 55% | 0% |
| Q6 | Uniform 32–48 | 40 | 25% | 40% |

Room geometry: choose 1/2/3 attempted partitions with probabilities 30/45/25%; split at random eligible positions. Choose the probability of requesting a second opening as 0.30 (30% of requests) or 0.60 (70%). An additional draw can coincide with the first opening, and small regions may not admit another split. Protect openings and adjacent cells, add local wall bars toward 24–43% wall density, reject disconnected ordinary floor. Clumps retain the original 18–40% density target.

Gate strategies on rooms: G1 60%, G3 15%, G5 25%. G1 gives ordinary doorways a 70% placement preference. G3/G5 select from eligible recorded partition openings with 85% probability if available, otherwise use G1. In G5, a multi-gate group initially all in the same phase has a 50% chance to flip the last gate to the opposite phase (naturally mixed groups unchanged). These are preferences, not structural guarantees. Clumps use G1. No extra gate-containing profile requirement.

## Selection, difficulty and compatibility

The construction witness is a replay-verified upper bound on OPT; the drawn quota is not. The solver minimizes moves and then groups (maximal runs by the same physical ball) on supported boards. Reject uncertified move results or results whose saved route loses an entire mechanic kind. Compare the pruned variant when available, retaining the better verified candidate.

Exact decision density D is the expected mean of log2(a/b), where a is the number of distinct legal successors and b the number of distinct successors on optimal-length routes, choosing uniformly among optimal successors at each step. This is not uniform sampling of full routes. Solver v0.30 computes it using backward DP over the optimal-route graph; see [Solver/README.md](Solver/README.md#minimum-group-routes-v028). D is a proxy, not a validated measure of human difficulty; obviously pointless alternatives count just like credible distractions.

Replay-derived statistics:

- L: summed minimum slides for each ball independently with arbitrary stops along engine traces, all gates open, no other balls. Interaction ratio I = (OPT − L)/OPT; the gap includes stop feasibility and gates, not only ball cooperation.
- P: mobile-stopper density, fraction of route moves whose endpoint or legality changes after removing all other undocked balls.
- A: mean distinct legal successor count; H: groups/OPT.

The tracked WASM bundle is v0.30. With older v0.29 bundles the client omits the unsupported flag. When exact density is unavailable the estimate is max(0, 0.698 + 0.144 A + 0.384 P + 0.287 I + 0.443 H). It was fitted to 157 eligible nonrotating four-ball catalog levels (five-fold CV MAE ≈0.147 bits; held-out 30 selected older puzzles ≈0.160). The estimate is not a bound; subtract 0.12 for selection and display ≈ in the editor.

Effective density d is exact D or estimated D minus 0.12. Rank fallback candidates by (d + 0.20 I + 0.20 P) × sqrt(OPT) × min(1, d/2)^2 (clamp d to nonnegative for ranking; omit penalty if the target is zero). Prefer qualifying candidates, then those meeting the move target, then those without an explicitly uncertified group count, then higher rank. A candidate qualifies with OPT ≥12 and effective density ≥2.0 provided the solver does not explicitly report an uncertified group count (older bundles lack that field). Stop after the first qualifying candidate's normal pruning check. Reserve up to 0.9 s of the 4.5 s budget for a retry when group/graph certification is missing; retain the verified move-optimal fallback if retry fails.

### Construction details

After the quota, weight a move from a non-clean cell to a clean goal candidate ×10, and moving an already clean ball ×0.2. Every ball must make at least two moves. No repeated stops by the same ball (including on switches and its starting cell); crossing a cell again and other balls visiting it are allowed. The solver does not impose this construction restriction.

Mechanic usage is counterfactual: the same move would end elsewhere or fail without an element. A gate group needs a successful press and at least one relevant gate; gates are accounted for individually. Pruning allows some unused gates (at most as many as used gates where possible). Strip unused whole families, rejecting candidates losing an entire mechanic kind. Teleport families are placed and pruned atomically: colored pairs, universal pairs, or hubs of singleton colored endpoints and a universal. Five endpoints can form either a full hub or a partial hub with a colored pair. The latter is legal but does not occur in the catalog, and is intentionally retained for now. Hub usage is family-wide, not per endpoint. Rotating arrows, switchable teleports and hexes are not generated.

## Research method (December 10, 2026)

Previous A–D tests (48 full requests each) compared original construction and selection (A), original construction/new selection (B), 4.21.0 construction/clumps (C), and 4.21.0 construction/mixed walls (D). B achieved 48/48 joint targets, mean OPT 14.54, D 2.210, mobile-stopper density 20.0%, 6.48 candidates and 0.795 s; C/D reached 47/48, and A only 16/48 joint targets. All 16 qualifying A puzzles were retained unchanged by B. A subsequent 100-request-per-family B comparison found clumps OPT 13.95/D 2.227/0.581 s and rooms OPT 15.22/D 2.171/0.839 s, with 0% versus 11% OPT≥20. Targeting length bands added rejections, especially for 20–24; the tuned approach instead changes construction without additional acceptance criteria.

Parameter screening used 100 individual candidate-generation requests for each of 28 configurations (1,200 quota, 1,000 geometry, 600 gate; 2,800 total), all with the original B walk plus two correctness fixes and bounded construction. The screen used a 650 ms construction budget and 1 s per solve; a candidate counted as qualifying only when replay-verified OPT≥12, exact D≥2.0 and minimum groups certified, after usual mechanic-usage checks and pruning comparison. Counts include construction failures (four total) and solver/graph failures. Throughput includes construction, solving and pruning under concurrent workers, and is not browser latency. Geometry and gate screens used Q4; gate screen requested gates on every profile, not ordinary production frequencies.

The experimental reference source hashes were 0197960e577713522d73640dc4fb3e1a364dad28 (4.17.6), 491219931f6791277b5a561fa69968aba6770ab8 (4.21.0), 1845e95e9b093fc1f7be70cd27960432854b4729 (native solver v0.30), 2e5474d6cdcedccb851b284d7cc69787bef148fc (engine) and 5b5c65a7bbdff76d953b7642f17ebddc8201b66a (codec).

## Quota screening

All OPT counts and maxima below concern qualifying candidates, not all solved candidates. Each row has 100 requests.

| Family | Quota | Qualifying | OPT≥16 | OPT≥20 | Max OPT | Qualifiers/s |
|---|---|---:|---:|---:|---:|---:|
| Clumps | Q1 | 17 | 3 | 0 | 17 | 0.85 |
| Clumps | Q2 | 17 | 4 | 0 | 16 | 1.18 |
| Clumps | Q3 | 14 | 5 | 0 | 17 | 1.17 |
| Clumps | Q4 | 19 | 5 | 0 | 17 | 1.22 |
| Clumps | Q5 | 27 | 2 | 0 | 18 | 1.60 |
| Clumps | Q6 | 23 | 7 | 1 | 20 | 1.24 |
| Rooms | Q1 | 11 | 1 | 0 | 17 | 1.05 |
| Rooms | Q2 | 11 | 3 | 2 | 23 | 1.01 |
| Rooms | Q3 | 10 | 4 | 2 | 23 | 0.86 |
| Rooms | Q4 | 20 | 4 | 2 | 23 | 1.27 |
| Rooms | Q5 | 21 | 6 | 1 | 23 | 1.13 |
| Rooms | Q6 | 28 | 14 | 3 | 29 | 1.19 |

Widening the quota at fixed mean did not clearly improve overall yield. Longer quotas helped rooms, but Q4→Q6 raised mean witness length from 30.7 to 41.0 and mean qualifying OPT only 14.75→16.25, with walks per candidate rising 3.72→13.47. Keep a mixture, not maximum-length walks.

## Geometry screening

| Room configuration | Qualifying | OPT≥16 | OPT≥20 | Max OPT | Qualifiers/s |
|---|---:|---:|---:|---:|---:|
| Existing (1–3 partitions, 30% second opening, 24–43% density) | 15 | 9 | 2 | 22 | 0.89 |
| 1 partition | 18 | 6 | 1 | 20 | 1.30 |
| 2 partitions | 20 | 9 | 1 | 22 | 1.50 |
| 3 partitions | 14 | 4 | 2 | 28 | 0.88 |
| 0% second opening | 18 | 9 | 1 | 22 | 1.16 |
| 60% second opening | 24 | 15 | 2 | 23 | 1.40 |
| 20–30% density target | 16 | 4 | 0 | 19 | 1.04 |
| 30–40% density target | 11 | 6 | 0 | 19 | 0.87 |
| 40–50% density target | 13 | 4 | 0 | 19 | 1.33 |
| Off-center split preference | 16 | 5 | 0 | 18 | 1.12 |

Favor two partitions and more opportunities for alternate entrances, without changing the density target. Three partitions occasionally yield longer optima, not necessarily better throughput.

## Gate screening

| Gate strategy | Qualifying | OPT≥16 | OPT≥20 | Max OPT | Qualifiers/s |
|---|---:|---:|---:|---:|---:|
| G1 ordinary doorway preference | 20 | 6 | 0 | 19 | 0.75 |
| G2 articulation-point preference | 12 | 5 | 2 | 22 | 0.56 |
| G3 partition-opening preference | 17 | 5 | 1 | 27 | 0.73 |
| G4 G3 with remote switches | 17 | 7 | 0 | 18 | 0.68 |
| G5 G3 with occasional mixed-phase groups | 16 | 8 | 2 | 27 | 0.79 |
| G1 with switch revisits / exact-state cycle checks | 11 | 3 | 1 | 24 | 0.39 |

G2 considers articulation points of the orthogonal floor graph, ignoring special shortcuts. G4 prefers a switch in another leaf region and at least three Manhattan cells away when possible. Neither is adopted; repeat visits were also not productive. G3/G5 have provisional weights because long qualifiers are rare.

## Full-generation validation

Baseline70 uses B, 70/30 rooms/clumps, Q1 throughout, uniform 1–3 partitions, 30% second-opening request and G1. Tuned70 uses the production probabilities above. Main validation used 200 requests per variant with matched sizes and pseudorandom streams (harness only), alternating order and disjoint seeds from screening. Four single-threaded native workers shared a four-CPU quota. An additional 20 fresh matched requests per variant ran serially. Changed parameter draws naturally cause streams to diverge. All 440 returned boards were independently re-solved with a 10-second budget, matched minimum moves/groups, replayed and round-tripped K4; independent verification was excluded from timings.

| Metric (all returned boards) | Baseline70 | Tuned70 |
|---|---:|---:|
| Returned | 200/200 | 200/200 |
| Joint target met | 192/200 | 195/200 |
| Mean OPT | 14.625 | 15.255 |
| SD OPT (population) | 2.564 | 2.746 |
| Max OPT | 27 | 26 |
| Mean D | 2.187436 | 2.187335 |
| Mean D × sqrt(OPT) | 8.337 | 8.505 |
| Interaction ratio | 30.19% | 30.97% |
| Mobile-stopper density | 18.21% | 17.79% |
| Mean wall layouts | 25.47 | 18.81 |
| Mean walks | 22.62 | 31.33 |
| Mean valid candidates | 8.18 | 4.97 |
| Mean solver calls | 9.185 | 5.880 |
| Mean time (s) | 0.999 | 0.876 |
| Median time (s) | 0.686 | 0.576 |
| P90 time (s) | 2.397 | 2.060 |
| Accepted first candidate | 26/200 | 37/200 |

| OPT | Baseline count | Tuned count |
|---:|---:|---:|
| 12 | 48 | 29 |
| 13 | 30 | 34 |
| 14 | 37 | 29 |
| 15 | 23 | 32 |
| 16 | 26 | 20 |
| 17 | 11 | 19 |
| 18 | 11 | 11 |
| 19 | 3 | 13 |
| 20 | 4 | 3 |
| 21 | 4 | 3 |
| 22 | 1 | 2 |
| 23 | 0 | 2 |
| 24 | 0 | 2 |
| 25 | 1 | 0 |
| 26 | 0 | 1 |
| 27 | 1 | 0 |

OPT≥16 increased from 31% to 38%, OPT≥20 from 5.5% to 6.5%; exactly 12 fell from 24% to 14.5%. Of 64 tuned room/Q6 returns, seven reached OPT≥20, mean OPT 15.95 and all met both targets. Mean solver calls fell 36%, while construction walks increased. Paired bootstrap 95% intervals for tuned-minus-baseline differences: mean OPT +0.630 [0.110, 1.145]; candidates −3.210 [−4.330, −2.090]; solver calls −3.305 [−4.480, −2.135]; latency −123 ms [−286, +40]; exact D −0.00010 [−0.03342, +0.03278]. Timing improvement is not conclusive.

| Serial check (20 each) | Baseline | Tuned |
|---|---:|---:|
| Mean time (s) | 0.625 | 0.572 |
| Mean OPT | 14.55 | 15.20 |
| Mean D | 2.220 | 2.211 |
| Joint target | 20/20 | 20/20 |

## Prefilter experiment (not adopted)

Models trained on construction/board features only; split by matched trial index (55/15/30 train/calibration/test). Held-out sample 837, including 149 qualifiers. At a calibration recall target of 98%:

| Model | Skipped | Lost qualifiers | Estimated solver time saved |
|---|---:|---:|---:|
| Simple construction statistics (logistic) | 3.2% | 6 | 2.3% |
| Replay-derived statistics (logistic) | 12.4% | 11 | 7.6% |
| Gradient-boosted model | 6.2% | 2 | 4.1% |

No model provides compelling savings after feature cost and lost qualifiers. Improving the construction yield is preferred over heuristic rejection.

## Implementation verification and reproduction

The production constructor was matched against the archived tuned70 experiment on 100 fresh seeded cases (34 clumps, 66 rooms, all three gate strategies): board-only K4, witness route, witness length and number of wall attempts matched in every case; every witness replayed. Another 24 full native generation requests produced 24 boards, range OPT 12–25, mean OPT 16.833, mean exact D 2.208, 23/24 joint targets (one 18-move board with D=1.990805), mean 3.917 candidates, 4.625 solver calls and 0.819 s. All 24 independently re-solved with a 10-second budget, matched certified group counts and round-tripped K4. Seven seeded construction fixtures in `Solver/tests/generator-construction.js` cover both wall families and multiple quota/gate strategies; production remains unseeded.

Run from the app directory:

```sh
node Solver/tests/generator-construction.js
make -C Solver
node Solver/tests/generator.js 100
```

The project research archive `Kunundrum_parameter_experiments.zip` (not committed) contains the exact reference sources, `bench_parameters.cjs`, `final_configs.json`, `README_parameters.md` reproduction instructions, raw JSONL, summaries, prefilter scripts and playtest codes. The earlier A–D and B-vs-rooms archives are also in the project research files.

Limitations: results are native, not browser timings. Screening parameters were not fully crossed; finalists were chosen exploratorily. Long-puzzle counts are small; the human difficulty metric is a proxy. No claim of a guaranteed length range or of a measured WASM speedup. The tested production parameter probabilities are provisional.

## Earlier construction and selection research (superseded)

These historical configurations and measurements are preserved for comparison and to avoid repeating unsuccessful experiments. They are not instructions for the current generator; the B and tuned70 experiments above supersede the length-only objective.

**Historical baseline (4.11.8):** Walls are clumpy (density 0.18-0.40, 30% mirrored), always 4 balls of different colors. **Board size** is drawn once per click like the catalog's (the 230 levels with area 48-100 and height >= 6: 10x6 about half, then 10x8, 9x6, 10x7, 12x8, ...), the editor's current size is not used. **Mechanics:** fixed arrows, teleports (coloured pairs, a universal pair, a hub with singles), tunnels and switch-controlled gates (groups with disjoint control lists, 1 or 2 switch cells per group) are drawn at the catalog's rates (levels with arrows 30%, teleports 40%, tunnels 15%, gates 30%; counts from the catalog's distributions, arrows/gates/tunnels scaled by board area / 65; gates capped at 5, at most 3 switch groups, no two gates side by side; tables in the header of `generator.js`, measured on the 300 levels 2026-11-29). Not generated: rotating arrows, switchable (inactive) teleports, hexes. **Method (forward construction, since 4.10.0; end-docking since 4.11.0):** the walls and elements are placed, the four balls start on random cells and the walk makes random legal forward moves, each simulated by `Core.applyMove` (no rule is re-implemented). A ball never stops twice on one cell. No ball is docked during the walk: all balls dock at the end, so balls can step aside and come back as stoppers for each other. The walk draws one shared move quota (the sum of four draws from 4-7) and ends at the first step where the quota is met, every ball has made at least 2 moves, every element has been used (or the cap of 70 moves is near) and every ball stands on a cell without an element; those four cells become the goals. After the quota a closing phase weights moves of balls not yet on a possible goal x10 when they end on one, and moves of balls already on one x0.2. If the walk gets stuck or reaches the cap it falls back to the last earlier position that qualified as a final one (otherwise the walk fails and the next one is drawn). Moves are weighted towards ending against another ball (counterfactual run without that ball) and towards using a not-yet-used element. An element counts as used by a move if the same move ends elsewhere without it (counterfactual engine runs; a gate group must be pressed and each of its gates is counted separately); elements nothing uses are dropped, and a board that would lose a whole mechanic kind is rejected so the drawn rates survive (300 boards: arrows 27%, teleports 42%, gates 29%, tunnels 16%). The walk itself is the route. **Speed and quality** (300 boards, 150 solved optimally, same machine and harness for both): about 0.011 s per candidate, optimum 11.8 moves on average, 51% of boards at 12 moves or more and 9% at 16 or more (4.10.0, which docked each ball after its own 4-7 moves: 0.013 s, 11.3, 43%, 5%). **Variants tried and not adopted** (scratch harness, 100-300 boards each): replacing "never stops twice on one cell" by "never repeat an exact position of all balls" (which allows a ball to step aside and return) gave no longer optimal routes (11.8 vs 12.4 moves in the same run) and more failed walks, and optimal routes with a ball stopping twice on one cell were about as rare (5-10%) with either rule, so the walk's rule hardly changes that; a per-ball quota instead of the shared one, or no quota at all (every ball moves at least once), gave lower success or much shorter routes (9.1 moves). The earlier 12-move target and 30 s budget are superseded. Rotating arrows, switchable teleports and hexes remain ungenerated.

**4.18.0 experiments (unseeded, small in-memory samples; scratch exact bidirectional JS search using engine-derived movement traces, not deployed WASM):** original 35 candidates: 29 certified, mean OPT 12.2, 2/35 at least 20; corridor/longer-walk variant 35 candidates: 34 certified, mean 15.0, 3/35 at least 20; corridor + distance weighting 29 candidates: 24 certified, mean 18.2, 8/29 at least 20 (all retained mechanic kinds), maximum 26. Ten full calls with a 4.5 s total budget and 1 s per solve: optima 18,20,20,21,20,20,21,20,19,21; 8/10 reached target, mean 20.0 moves, mean elapsed 1.82 s, max 4.50 s. All routes replayed. Browser/WASM timing and larger-sample success rate were not measured; the results do not establish a guaranteed 20-move minimum.

**4.19.0 historical configuration:** the editor and New random target a certified optimum of at least 20 moves, with 4.5 s total and 1 s per exact solve; return the best certified board if the target is not reached. Four distinct balls, same board-size and mechanic-profile draws. Wall families are drawn once per generation call, not per candidate, to prevent difficulty selection from collapsing visual diversity: original clumps (25%), irregular room partitions with narrow openings (25%), organic corridor networks grown directly on the cell grid with occasional room widening (40%), and two-cell-lattice mazes (10%). Small/flat explicit dimensions use clumps. The shared construction quota is four draws from 6-10 (24-40, mean 32), with viable snapshots starting at 24 moves (smaller explicit boards retain the old quota). Each walk favors moves that increase wall-only relaxed slide distance from the starting position (factor 2 per move of distance gain, clamped to ±2); choose the eligible goal snapshot maximizing summed distance + 0.1 × route length. This distance is a construction heuristic, not a bound in the presence of special mechanics. Repeated successful switch presses are permitted, exact configuration repeats rejected; ordinary cells are still not revisited. Teleport families are placed atomically, relevant gates checked individually, meaningful groups suffice for walk termination. Candidate construction respects the deadline; candidates whose witness length cannot beat the best certified optimum are skipped. Only improved candidates get the element-usage/pruning pass; accept a replay-verified pruned optimum if unchanged or larger and all retained mechanic kinds remain meaningful. Candidate evaluation skips minimum-group optimization, then the selected certified board (including a short fallback) is re-solved with group optimization enabled. Reserve up to 1.4 s within the 4.5 s overall budget for this final pass; accept a replay-verified same-optimum route only if its group count is no worse. The solver may return its plain optimal route if its group pass hits the time or graph cap. K4 canonicalization and engine replay checks remain in place.

**4.19.0 diversity experiment:** 47/48 raw candidates across clumps, rooms and maze styles replayed successfully; one maze attempt reached its 0.5 s construction cutoff. All 22 organic candidates replayed and were solved by the scratch exact search (mean OPT 17.4, 6/22 ≥20). Three full 10×6 generation calls per family (same scratch solver, 4.5 s budget): clumps 13/15/15, mean 3.27 s; rooms 19/18/17, 3.46 s; organic 23/24/20, 1.72 s; maze 19/22/21, 1.98 s. All 12 returned replay-verified routes, and each called its solver exactly once with groups enabled on the final board. Group minimization itself was not exercised by the scratch solver; actual native/WASM timing and group optimization were not measured in that experiment. The samples are too small to establish population rates; greater visual variety is intentionally prioritized over consistently hitting 20 moves.

**4.20–4.21 historical configuration:** four distinct balls, unchanged sizes and mechanic draws. Clumps/rooms/organic corridors/lattice maze proportions 40/35/20/5%, drawn once per puzzle. Construction quota four draws from 4–8 (mean 24), minimum eligible walk length 16; distance multiplier 1.25 instead of 2.0, endpoint score 0.5 × wall-only slide distance + 0.7 × stopper-dependent walk moves + 0.10 × walk length. The actual replay-derived interaction gap is OPT minus relaxed individual-ball distance (engine traces, arbitrary stops, all gates open); mobile stopper density removes undocked supporting balls only.

**4.19–4.20 actual solver benchmarks (small unseeded samples; equal counts of all four wall families, random catalog sizes; elapsed includes candidate generation and final solve, excludes independent verification):** 4.19.0 native length-only baseline 16/16 boards, mean OPT 21.56, exact D 1.543, 0/16 reach the new joint target, mean 1.30 s. Final 4.20.0 native v0.30 16/16 boards, mean OPT 15.13, D 2.166, 15/16 joint target, mean 1.22 s (max 3.62); all 16 saved minimum-group counts independently confirmed. Headless Chromium with actual v0.29 WASM: baseline 12/12 boards, OPT 20.17, D 1.752, 2/12 joint target, 2.21 s; 4.20.0 estimated-density path 16/16 boards, OPT 17.81, independently measured D 1.926, 7/16 joint target, 2.81 s (max 3.91), all 16 group counts independently confirmed. Exact browser v0.30 timing has not been measured in these benchmarks. Native tests: two comparison boards agree between forward and bidirectional D, all 30 saved old-generator samples reproduce previous exact metrics, group cap/no-groups return null metrics, existing group/integrity/mechanics regressions pass. Correct 28-move comparison has four consecutive a1s, OPT 28, D 1.210150, 7 groups, L=24. These metrics are proxies for human difficulty, not validated human ratings.

**4.21.0 latency check:** ten paired generation calls using identical pseudorandom streams (test harness only) and the actual native v0.30 solver, random catalog sizes/families, alternating test order: 4.20.0 mean 1.895 s, median 1.875 s, 9/10 targets; 4.21.0 mean 1.608 s, median 1.533 s, 8/10 targets (one near-deadline difference), all 20 routes replay-verified and group-certified. Small sample, timings vary; at that stage production randomness, thresholds, layout mix, pruning and final certification were unchanged.
