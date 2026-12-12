# Kunundrum — Current State and Next Work

*Living document: keep current state and actionable work here. Git records chronological changes; component documents explain implementation and research.*

**Last updated:** 2026-12-12 · **App** 4.22.6 (`APP_VERSION` in `app.js`) · **Solver** v0.30 (native source and tracked WASM bundle) · **Parser** v0.13.17-js.1.

## 1. Where the project stands

- **Catalog complete:** 300 levels, each with an embedded solution; all 300 replay to completion (checked 2026-11-22, also covered by the current integrity suite).
- **Web app:** all mechanics, editor, K4 import/export, replay and browser solver implemented. See [RULES.md](RULES.md), [K4.md](K4.md) and [ARCHITECTURE.md](ARCHITECTURE.md).
- **Generator:** tuned construction (70% rooms, 30% clumps); first qualifying replay-verified optimal route after pruning, targeting OPT ≥12 and decision density ≥2.0, with a best-certified fallback under a 4.5 s search budget. Parameters and experiments: [GENERATOR.md](GENERATOR.md).
- **Solver:** exact forward/bidirectional search, beam search, depth and score bounds, native split/disk search, minimum-group optimization and decision density on supported boards. Native binaries are local build artifacts. See [Solver/README.md](Solver/README.md) and [Solver/RESEARCH.md](Solver/RESEARCH.md).
- **Parser:** definitive JS parser and tracked template data, with human review and editor correction. Historical Python parser is not tracked; no further parser work is planned.

## 2. Catalog statistics (embedded solutions, 2026-12-08)

| | Total | Average | Median | Min | Max |
| --- | --- | --- | --- | --- | --- |
| Moves | 4,953 | 16.51 | 15 | 1 | 98 |
| Score | 4,788 | 15.96 | 15 | −2 | 98 |

- 16 levels have score ≠ moves because of hexagons (total saving 165): 1.7, 1.8, 2.2, 4.9, 5.4, 5.7, 5.8, 7.2, 7.3, 7.8, 8.4, 8.5, 9.8, 12.5, 25.8, 27.9. Lowest scores: 27.9 (−2), 9.8 (0), 1.1 and 7.3 (1).
- Highest scores: 10.10 (98), 15.4 (53), 6.9, 9.9 and 16.5 (38). Chapter 10 is the hardest (average score 33.8), then chapter 15 (27.4); chapter 1 is the easiest (5.9).

## 3. Optimality of the embedded solutions

**299 of the 300 embedded solutions have been proven optimal** (certified lowest score). Only 10.10 is not proven; its embedded route is the best known upper bound.

| Level | Moves | Score | Known lower bound / notes |
| --- | --- | --- | --- |
| 10.10 | 98 | 98 | proved ≥ 87 (raised from 68, 2026-12-08; computer-assisted certificate from the project owner's package `Kunundrum_10_10_validate87`, reproduced from scratch but conditional on its hand-argued coverage and admissibility lemmas); route lowered 113 → 107 by a windowed optimizer (route windows with ≤ 5 free balls) outside the repo, then to 106 (2026-12-01), then to 98 by the project owner (2026-12-08) |

Certification arguments for the other difficult boards and the history of 10.10 are in [Solver/RESEARCH.md](Solver/RESEARCH.md#difficult-catalog-boards).

## 4. Outstanding work

- **10.10:** improve the upper or lower bound. Board-specific relaxation and local route optimization are promising; remaining general solver ideas are in [Solver/README.md](Solver/README.md#optional-solver-improvements).
- **Generator:** benchmark tuned construction in a real browser with WASM v0.30 and continue playtesting. Meaningful mechanic pruning and refinements to the difficulty metric are optional; no length-band filter or learned prefilter is planned.

## 5. Verification and release checklist

- Every app change bumps `APP_VERSION` in `app.js` and updates the app version at the top of this document: cosmetic/minor fix → patch; functional change → minor (reset patch); major change such as new codec → major (reset minor/patch). Documentation-only changes do not bump the app version. Solver and parser versions change only with their respective components.
- Commit directly to `main` in one verified commit per related change. No branches or PRs unless requested.
- Test relevant app behavior from `index.html` and affected regression fixtures; see [Solver/README.md](Solver/README.md#tests) and [GENERATOR.md](GENERATOR.md#implementation-verification-and-reproduction).
- Rebuild native solver and tracked WASM bundle after C++ changes; verify versions match. Keep native executables untracked.
- Preserve the full catalog. After bulk catalog changes run `node Solver/tests/integrity.js` for all 300 K4 route round trips/replays. Check compact replay links and rejection of K3 codes when changing the codec.
- Record optimality only with a valid certificate or documented board-specific proof and independent engine replay; see [Solver/README.md](Solver/README.md) for certification criteria.
- Maintain the relevant component documentation; rely on Git for release history.
