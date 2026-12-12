# Kunundrum — Architecture, Data Interfaces, and Formats

**Components** (paths relative to the Kunundrum app directory):

| Location | Component | Entry points |
| --- | --- | --- |
| App directory | Browser Replay Lab, editor, catalog, K4 codec | `index.html`, `app.js`, `editor.js`, `engine.js`, `codec.js`, `catalog.js`, `levels.js` |
| `parser.js`, `parser_data.js` | Definitive screenshot parser (browser and Node), lazy-loaded by the app; generated template data is tracked | `KunParser` |
| `Solver/` | Native exact optimal solver | `solver.cpp`, `Makefile`, `tests/*.js` |

**Source-of-truth policy:** `engine.js` defines gameplay; `codec.js` defines the browser's K4 implementation; `solver.cpp` independently implements transitions and K4 text I/O; `parser.js` is the **definitive** screenshot parser and supplies candidate board data requiring human review (the historical Python parser is not tracked here). `engine.js` and `codec.js` exist **once**, in the app directory; solver tests load them from there, so there is no copy to keep in sync.

## 1. Overall data flow

```text
Screenshot --> parser.js + parser_data.js --> board JSON + review/warnings
                                                     |
Existing JSON / K4 --> Codec.decodeBoard --> Core.validateBoard
                                                     |
                       +-----------------------------+---------------------+
                       |                             |                     |
                Play / editor / replay      Codec.encodeBoard       Generator
                       |                             |                     |
                       |                    Native or WASM solver <--------+
                       |                             |
                       +<------ verified route <-- Core.applyMove
```

No server or framework is required. The C++ solver is a command-line program and is also available through `Solver/wasm/` as a single tracked bundle with embedded WASM. `solver-client.js` runs it in a fresh Blob worker so it works offline from file:// and over HTTP(S); `solver-ui.js` owns the Solver dialog. Solver results are verified using the input K4 board and returned route in `Core.applyMove`. See [Solver/README.md](Solver/README.md) for algorithms and the JSON API. The old Python parser is not part of this checkout.

## 2. Browser modules and responsibilities

| File | Responsibility | Important exposed interface |
| --- | --- | --- |
| `engine.js` | Board normalization, validation, immutable state and move simulation, notation parsing | global `Core` |
| `codec.js` | K4 board encoding/decoding; compact routes; replay URLs | global `Codec` |
| `levels.js` | Editable newline catalog data (`id = K4.<board code><route>`: the saved solution follows the board code directly as a compact base-62 route), held as a template-string assignment | `window.KUNUNDRUM_LEVEL_CODES` |
| `catalog.js` | Parse and validate catalog entries and IDs | global `Collection.entries` |
| `app.js` | Render SVG board, play/move controls, replay history, import/export, URL and localStorage state | `window.KunundrumHost` for editor integration |
| `generator.js` | Random board generator: engine-validated forward construction, solver-based decision-density selection, replay-verified saved routes; current parameters and research in [GENERATOR.md](GENERATOR.md) | `Generator` |
| `solver-client.js`, `solver-ui.js`, `kunsolve-bundle.js` | Browser solver worker client, dialog, generated payload | `window.KunSolver` |
| `editor.js` | In-place board editing, object properties, drag/drop, undo/redo, validation, K4 export | `window.KunEditor` |
| `styles.css` | Browser presentation, responsive layout | CSS |
| `music.js` | Five-track music playlist; autoplays on load, or on the first user gesture if the browser blocks it; a manual pause is not stored | DOM audio controls and `Music/*.mp3` |
| `favicon.svg` | Icon | static asset |

Logical script dependencies: `engine.js` precedes `codec.js`; `levels.js` precedes `catalog.js`; `engine.js`/`codec.js`/`catalog.js` precede `app.js`; `app.js` creates `KunundrumHost` used by the editor. `music.js` is independent of the game mechanics. `index.html` loads, in order: `levels.js`, `engine.js`, `catalog.js`, `codec.js`, `generator.js`, `app.js`, `editor.js`, `solver-ui.js`, `music.js` (all `defer`); the solver client/bundle and screenshot parser are loaded as needed.

### Public engine API

```text
Core.validateBoard(raw) -> normalizedBoard
Core.createInitialState(board) -> State
Core.applyMove(state, board, ballId, direction, choices=[]) -> MoveResult   // choices: 0-2 orientation letters (replay / notation)
Core.applyMoveAtPhase(state, board, ballId, direction, phase) -> MoveResult // live play: derives the letters from the shared arrow clock phase (0-3)
Core.isComplete(state) -> boolean
Core.parseSolution(text) -> tokens
Core.resolveBallId(state, label) -> stableBallId        // labels are relative to `state` (RULES.md section 4)
Core.createResolver() -> (state, token) -> stableBallId // group-aware: the rest of a notation group is the same ball
Core.ballLabels(state) -> {stableBallId: label}; Core.unlockedBalls(state) -> balls in route-index order
Core.formatMove(record) -> string
Core.formatSolution(records) -> string
```

`applyMove` returns `{kind:'ok', state, path, record, events, phases}` on success (`phases` = the clock phases 0-3 consistent with the orientations used; all four if no rotating arrow was met); `{kind:'choose-direction',position,choicesUsed,options,path,message}` for a missing rotating-arrow orientation (`options` = the valid letters); or `{kind:'blocked'|'loop'|'error',message,path?}` for failure. The input board/state are not mutated. See [RULES.md](RULES.md) for transition details.

### State and replay model

```js
{
  balls: [{ id, color, x, y, locked }, ...],
  gateActive: { [gateId]: boolean },
  teleportActive: { [teleportId]: boolean },
  switchOn: { [switchId]: boolean },
  consumedHexIds: [hexId, ...],
  moves: 0,
  score: 0
}
```

`app.js` holds replay **frames** (`{state,path,record,events}`) and a `cursor`; replay loading re-simulates the route from the initial state. Manual play, SVG animation, keyboard and pointer gestures (view toggles: C coordinates, O outline, T trail; M music in `music.js`), replay navigation, view settings, sharing and best-run recording live in the controller. **Stars** (since 4.3.0): the best known score of a board is the score of its saved `solution` (catalog line or generator route; replayed lazily and cached). A finished board earns 3 stars at score <= best, 2 at <= best + 2, otherwise 1 (unfinished: 0; no known route: plain "Complete"/check mark). Stars replace "Complete" in the bottom bar and the check mark on the puzzle cards; a finished generated board offers **New random** (runs the same generator as the editor's *Generate random board* link, without entering edit mode; the button reads "Generating...") instead of *Next puzzle*; a generated board's route is persisted with the run. Persistence uses localStorage keys `kunundrum.replay.v1` and `kunundrum.best.v1` when available. `window.KunundrumHost` exposes `getBoard()`, `svg(draft)`, `stop()`, and `play(draft)` for `editor.js`. `window.KunEditor` exposes `active`, `render`, and `open()`.

The catalog's geometry is decoded at startup; compact saved routes are decoded and replay-validated on demand when a board is adopted or its best-known score is needed. Maps index catalog entries by ID and canonical board code, and by numeric successor. Best-known scores are cached by board snapshot and solution, not notation alone. Move history retains the DOM buttons for unchanged frames; cursor changes update only the old and new active buttons, and branches/Undo change only the affected suffix.

The puzzle selector keeps all 300 lightweight cards and chapter headings. Missing visible SVG previews are mounted immediately (except during fast flings); speculative loading within a 600 px buffer and ordinary eviction beyond 2,400 px wait for 800 ms without scrolling, including after opening or jumping to a chapter. Native scrollend or an 80 ms fallback ends fast-fling suppression independently of the background timer. Hysteresis retains existing previews; at most 48 can be mounted, with the farthest non-target preview evicted per new mount when the cap is reached, even before settling if needed for visible content. Rendering is limited to three previews per frame with a 4 ms time budget checked between renders; ordinary idle evictions are also batched (up to three per frame within the remaining budget). Geometry is cached until opening/resizing. Closing the dialog cancels pending work, stops preview updates and invalidates geometry, but retains mounted SVGs for reuse; a 96-entry LRU cache retains reusable markup. The chapter highlight updates on chapter change. On touch-only devices (the same primary-input media query as the default move speed, evaluated at page load), catalog previews are static, displaying rotating arrows in their initial orientations. Elsewhere, visible previews rotate continuously on the shared clock, including during scrolling, while the selector is open. The playable/editor board's animation and clock are unchanged. Keyboard navigation uses cached rows. Brief blank thumbnails during a fling are intentional; the continuous list, artwork, chapter navigation and scroll restoration are retained.

In the Replay a solution panel, ordinary Load activates the textarea route. Right-click or a stationary touch/pen hold (500 ms) invokes the same saved-route loader as Shift+S (imported route first, otherwise the board's saved solution); no route means no action. Movement/cancellation cancels the timer and a consumed hold suppresses the follow-up click.

The editor works on an independent draft and validates it before switching back to Play or saving a code. Drawing (teleports are placed one endpoint at a time), object properties, grid resizing, moving objects, and undo/redo are implemented. The editor opens on the position at the replay cursor (`boardAtCursor()` in `app.js`: current ball positions, gate/teleport states, consumed hexagons removed; at move 0 it is the board itself), so Copy board gives the K4 code of any point along a route. A signature (K4 code + title) is taken when the editor opens; if it is unchanged on leaving, the run (board, route, cursor) resumes untouched, otherwise the edited board starts a fresh run and the route is discarded.

## 3. Canonical board JSON and validation

The board object follows the schema illustrated in [RULES.md](RULES.md). All game components consume `Core.validateBoard` output when using the browser implementation. Normalization sorts feature lists; most arrays sort in **lexicographic order** (left-to-right within a row, rows bottom-to-top, i.e. by `y` then `x`), teleports also sort in cell order, balls sort **R/G/B/Y then y/x**, and tunnel openings/pairs use their defined order. The validator also checks references, ID uniqueness, floor-feature overlap, and initial ball placement.

Coordinate and index conventions:

- JSON: `(x,y)` 1-based, origin **bottom-left**.
- Binary cell offset: `index = (y - 1) * width + (x - 1)` (zero-based).
- Screenshot parser: OpenCV uses row-down screen coordinates; output JSON uses bottom-left coordinates.
- Compact-route move index: `4 * indexInCurrentUnlockedBalls + directionIndex`, where direction indices are `u=0, d=1, l=2, r=3`.

**Switch mappings are explicit data**: each switch has one `controls` list of gate and teleport IDs. The numeric/cardinal appearance of a switch is not the mapping. Only the screenshot parser guesses (each unmapped element goes to its nearest switch, Manhattan distance) and reports the guess as a warning; in the editor the mapping is typed into the switch's "Gate/Teleport IDs" field only (gates and teleports show just their ID). The screenshot parser can emit an unresolved mapping warning and an editable, not-yet-authoritative JSON board.

## 4. K4 board code

Codes are `K4.` plus an alphanumeric text payload describing the **board only** (no id, title, description or solution). Full specification, grid alphabet and worked examples: [K4.md](K4.md). A K4 code is **canonical**: one board has exactly one code, `Codec.decodeBoard` and the solver's `parseCode` both re-encode and reject any other spelling. Decoded ids are regenerated in cell order (gates `G1…`, switches `S1…`, teleports `T1…`, hexagons `hex1…`), so ids are not part of a board's identity. Limits (enforced by `Core.validateBoard`): at most 15×15 cells, 61 balls, 31 tunnel pairs, 61 switch groups, hexagon values ±5/10/15/20, tunnel openings face a wall cell or the board edge, every gate and inactive teleport is controlled by a switch, control lists are identical or disjoint. The switch indicator `on` is not stored. The catalog stores `id = K4.<board><route>` per line in `levels.js`.

### Compact route (replay links)

The compact binary move stream and base-62 route suffix are specified in [K4.md](K4.md#7-compact-routes-and-replay-links). The decoder replays the moves, resolving the rank of an unlocked ball in the position before each move.

### Replay URL conventions

- Preset board: `?level=8.1` (example; in URL query).
- Custom board: `#board=K4...` (in URL hash). A replay link appends the compact route directly to the board code (`#board=K4.<board><route>`) with optional `&at=moveIndex`; there are no separate route or moves parameters.
- The URL parser also accepts supported parameters from query or hash, forbids duplicates, and rejects simultaneous board and level.

`Codec` exports `encodeBoard`, `decodeBoard`, `encodeRoute`, `decodeRouteCode`, `readShareUrl` and `makeShareUrl`. `makeShareUrl(baseUrl, {board, moves, optimal, at})` appends the encoded route to the board code; for a preset use `{levelId, at}`. `decodeBoard(input, problems, extra)` can return the compact suffix in `extra.route`; `decodeRouteCode(board, extra.route, info)` reconstructs validated notation and sets `info.optimal`. There is no legacy separate route parameter.

## 5. Screenshot recognition pipeline

`parser.js` (definitive) originated as a JavaScript port of the historical OpenCV/Python pipeline. It is lazy-loaded with `parser_data.js` by the Import dialog, or when a screenshot is dropped into the open Import dialog. The classifier finds the board outline, infers grid geometry, normalizes and classifies cells, infers special-feature data and reports ambiguous results. The app uses `KunParser.parseFile`, validates the result through `Codec.decodeBoard(JSON, problems)`, opens an editable draft with `KunEditor.openDraft` and presents a review image and warnings.

Static screenshots do not unambiguously reveal switch mappings or signed hex values; dim phases of animated arrow chevrons and nonstandard grids can be difficult to identify. The parser guesses some mappings and values; human review remains necessary even with no warnings. Verify against the actual level and correct the draft before encoding. For imported routes use the actual simulator, not the parser.

The original `parse.py`, template-generation and Python comparison tools are historical external artifacts, not commands available in this repository.

## 6. Native and browser optimal solver

`Solver/solver.cpp` independently parses the K4 board and implements the move simulator. It quotients same-color balls for search-state deduplication and reconstructs relative labels. Forward BFS optimizes score (fewest moves among equal scores); bidirectional BFS is exact on eligible hex-free boards; beam search provides upper bounds, with certification possible in special cases. Supported in-RAM exact searches can additionally optimize move groups and compute decision density. Native split/disk search trades time and storage for memory.

The CLI and WASM share `solveBoard()` and the structured result. The solver re-simulates a route before returning it, and the client independently verifies it in the original JS engine. Only a valid `OPTIMAL` result or a corresponding exhaustive lower-bound certificate establishes optimality from the general solver. `INCONCLUSIVE` and a found-but-uncertified route do not. Depth limits alone cannot establish a global score bound on hex boards.

See [Solver/README.md](Solver/README.md) for current flags, exact search guarantees, algorithm internals, build instructions and tests, and [Solver/RESEARCH.md](Solver/RESEARCH.md) for performance and proof history. The browser build remains single-threaded and cancellable via worker termination.

## 7. Regression and compatibility contract

Native tests (`Solver/tests/`):

```sh
make
node tests/integrity.js
node tests/verify.js
```

`verify.js` checks bundled catalog levels and small rotating-arrow/hex/switch fixtures (also with `--algorithm beam`, which must replay and claims optimality only when certified) by decoding the input board via JavaScript `Codec` and replaying it via JavaScript `Core`. The historical randomized comparison suites were intentionally excluded from this repository. Targeted hand-made fixtures in `tests/mechanics.js`, `tests/groups.js`, `tests/split.js` and `tests/integrity.js` cover native/JS consistency, regression cases and K4 validation. `tests/mechanics.js` compares all algorithms with an engine-based brute-force oracle on tunnel and rotating-arrow boards.

For changes to game rules, binary layout, notation, parser, or solver:

1. Add a minimal reproducible board JSON and expected replay/state transition.
2. Validate using `Core.validateBoard` and `Core.applyMove` (gameplay oracle).
3. Check K4 round trips, input validation and native/JS replay parity (`node Solver/tests/integrity.js`, other `Solver/tests` as applicable).
4. Compare solver results with JavaScript replay; require an optimality certificate before recording a score as optimal.
5. Extend parser tests with representative **original screenshot + corrected JSON + review/diagnostics**, especially animated arrows, nonstandard grids, goals occupied by balls, switches and hexes.
6. Update the affected component documentation and [STATUS.md](STATUS.md) at milestones; do not silently reinterpret mechanics or overwrite the full private catalog with the sample catalog.
