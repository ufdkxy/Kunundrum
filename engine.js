/* Kunundrum game rules: no DOM dependencies. */
'use strict';
const Core = (() => {
/** Kunundrum's deterministic, immutable game model. Coordinates are Cartesian, 1-based. */

const COLORS          = ["R", "G", "B", "Y"];
const DIRECTIONS              = ["u", "d", "l", "r"];
const COLOR_NAMES                        = { R: "Red", G: "Green", B: "Blue", Y: "Yellow" };
const DIRECTION_NAMES                            = { u: "up", d: "down", l: "left", r: "right" };
const DELTAS                         = {
  u: { x: 0, y: 1 }, d: { x: 0, y: -1 }, l: { x: -1, y: 0 }, r: { x: 1, y: 0 },
};
const OPPOSITE = { u: "d", d: "u", l: "r", r: "l" };
const ARROW_TYPES = ["cw", "ccw", "flip"];
const HEX_VALUES = [-20, -15, -10, -5, 5, 10, 15, 20]; // the only hexagon values (K4 board code)
const CLOCKWISE = ["u", "r", "d", "l"];
/** Direction a rotating arrow shows at shared clock phase 0-3. The board stores each arrow as displayed at phase 0.
 * cw / ccw turn a quarter turn per tick (period 4); flip alternates between its direction and the opposite (period 2). */
function arrowOrientation(arrow, phase) {
  const type = arrow.type ?? "cw";
  if (type === "flip") return phase % 2 ? OPPOSITE[arrow.direction] : arrow.direction;
  return CLOCKWISE[(CLOCKWISE.indexOf(arrow.direction) + (type === "cw" ? phase : 4 - phase)) % 4];
}
const posKey = (p     )         => `${p.x},${p.y}`;
const samePos = (a     , b     )          => a.x === b.x && a.y === b.y;
const rowOrder = (a     , b     )         => a.y - b.y || a.x - b.x;

function object(value         , label        )                          {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object.`);
  return value                           ;
}
function integer(value         , label        , min        , max        )         {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label} must be an integer from ${min} to ${max}.`);
  }
  return value;
}
function string(value         , label        , max        , fallback         )         {
  const candidate = value === undefined ? fallback : value;
  if (typeof candidate !== "string" || !candidate.trim() || candidate.length > max) {
    throw new Error(`${label} must be a nonempty string of at most ${max} characters.`);
  }
  return candidate.trim();
}
function identifier(value         , label        , fallback         )         {
  const id = string(value, label, 64, fallback);
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(id) || ["constructor", "prototype", "__proto__"].includes(id)) {
    throw new Error(`${label} may contain only letters, numbers, underscores, dots, and hyphens.`);
  }
  return id;
}
function boolean(value         , label        , fallback         )          {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") throw new Error(`${label} must be true or false.`);
  return value;
}
function entries(source                         , key        )            {
  const values = source[key];
  if (values === undefined) return [];
  if (!Array.isArray(values) || values.length > 4096) throw new Error(`${key} must be an array of at most 4096 entries.`);
  return values;
}
function uniqueIds                          (values     , label        , fail        )       {
  const ids = new Set        ();
  for (const value of values) {
    if (ids.has(value.id)) fail(`Duplicate ${label} ID: ${value.id}.`);
    ids.add(value.id);
  }
}

/** Validate imported data and return only the supported, normalized fields. */
const tunnelEndOrder = (a     , b     )         => a.y - b.y || a.x - b.x || DIRECTIONS.indexOf(a.side) - DIRECTIONS.indexOf(b.side);
function validateBoard(raw         , problems         , notes         )        {
  // With a `problems` array, semantic problems (as opposed to unreadable data) are
  // collected instead of thrown, so a damaged board can still be opened for repair.
  const fail = (message        ) => { if (problems) problems.push(message); else throw new Error(message); };
  const source = object(raw, "Board");
  const width = integer(source.width, "Board width", 1, 15);
  const height = integer(source.height, "Board height", 1, 15);
  const point = (value         , label        )      => {
    const item = object(value, label);
    return { x: integer(item.x, `${label} x`, 1, width), y: integer(item.y, `${label} y`, 1, height) };
  };
  const color = (value         , label        )        => {
    if (!COLORS.includes(value         )) throw new Error(`${label} must be R, G, B, or Y.`);
    return value         ;
  };
  const teleportColor = (value         , label        )                => {
    if (value !== "*" && !COLORS.includes(value         )) throw new Error(`${label} must be R, G, B, Y, or * (any ball color).`);
    return value                 ;
  };
  const direction = (value         , label        )            => {
    if (!DIRECTIONS.includes(value             )) throw new Error(`${label} must be u, d, l, or r.`);
    return value             ;
  };
  const ids = (value         , label        )           => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > 1024) throw new Error(`${label} must be an array of IDs.`);
    const values = value.map((id, i) => identifier(id, `${label} ${i + 1}`));
    if (new Set(values).size !== values.length) throw new Error(`${label} contains a duplicate ID.`);
    return values.sort();
  };
  const walls = entries(source, "walls").map((v, i) => point(v, `Wall ${i + 1}`)).sort(rowOrder);
  const unnumbered = entries(source, "balls").map((value, i) => {
    const item = object(value, `Ball ${i + 1}`);
    return { ...point(item, `Ball ${i + 1}`), color: color(item.color, `Ball ${i + 1} color`) };
  });
  if (!unnumbered.length || unnumbered.length > 61) throw new Error("A board needs from 1 to 61 balls.");
  const balls = COLORS.flatMap(c => {
    const group = unnumbered.filter(b => b.color === c).sort(rowOrder);
    return group.map((b, i) => ({ ...b, id: group.length === 1 ? c : `${c}${i + 1}` }));
  });
  const goals = entries(source, "goals").map((value, i) => {
    const item = object(value, `Goal ${i + 1}`);
    return { ...point(item, `Goal ${i + 1}`), color: color(item.color, `Goal ${i + 1} color`) };
  }).sort(rowOrder);
  const arrows = entries(source, "arrows").map((value, i) => {
    const item = object(value, `Arrow ${i + 1}`);
    const rotating = boolean(item.rotating, `Arrow ${i + 1} rotating`, false);
    // Rotating arrows have a type: cw (clockwise, the default and never stored), ccw or flip. A fixed arrow has none.
    const type = item.type === undefined ? "cw" : item.type;
    if (!ARROW_TYPES.includes(type)) throw new Error(`Arrow ${i + 1} type must be cw, ccw or flip.`);
    return { ...point(item, `Arrow ${i + 1}`), direction: direction(item.direction, `Arrow ${i + 1} direction`), ...(rotating ? { rotating: true, ...(type !== "cw" ? { type } : {}) } : {}) };
  }).sort(rowOrder);
  const gates = entries(source, "gates").map((value, i) => {
    const item = object(value, `Gate ${i + 1}`);
    const id = identifier(item.id, `Gate ${i + 1} ID`, `gate${i + 1}`);
    return { ...point(item, `Gate ${i + 1}`), id, active: boolean(item.active, `Gate ${i + 1} active`, true) };
  }).sort(rowOrder);
  const switches = entries(source, "switches").map((value, i) => {
    const item = object(value, `Switch ${i + 1}`);
    // The indicator `on` is never input: it is derived below from the controlled elements.
    return { ...point(item, `Switch ${i + 1}`), id: identifier(item.id, `Switch ${i + 1} ID`, `switch${i + 1}`), controls: ids(item.controls, `Switch ${i + 1} controls`) };
  }).sort(rowOrder);
  const teleports = entries(source, "teleports").map((value, i)           => {
    // One entry per endpoint: its own cell, color (R, G, B, Y or * = universal) and on/off state. Partners are derived (see teleportExit).
    const item = object(value, `Teleport ${i + 1}`);
    return { id: identifier(item.id, `Teleport ${i + 1} ID`, `teleport${i + 1}`), color: teleportColor(item.color, `Teleport ${i + 1} color`), ...point(item, `Teleport ${i + 1}`), active: boolean(item.active, `Teleport ${i + 1} active`, true) };
  }).sort(rowOrder); // K4 teleport IDs and switch mappings follow lexicographic (y, x) cell order.
  const hexes = entries(source, "hexes").map((value, i) => {
    const item = object(value, `Hexagon ${i + 1}`);
    const valueNumber = integer(item.value, `Hexagon ${i + 1} value`, -20, 20);
    if (!HEX_VALUES.includes(valueNumber)) throw new Error(`Hexagon ${i + 1} value must be one of ${HEX_VALUES.join(", ")}.`);
    return { ...point(item, `Hexagon ${i + 1}`), id: identifier(item.id, `Hexagon ${i + 1} ID`, `hex${i + 1}`), value: valueNumber };
  }).sort(rowOrder);

  // Tunnels: bidirectional pairs of openings in a cell side. `side` is the direction a ball must travel to enter the opening;
  // it leaves the partner opening heading the other way (inward). Pairings are stored (they cannot be derived).
  const tunnelEnd = (value         , label        ) => ({ ...point(value, label), side: direction(object(value, label).side, `${label} side`) });
  const tunnels = entries(source, "tunnels").map((value, i) => {
    const item = object(value, `Tunnel ${i + 1}`);
    const ends = [tunnelEnd(item.a, `Tunnel ${i + 1} end A`), tunnelEnd(item.b, `Tunnel ${i + 1} end B`)];
    ends.sort(tunnelEndOrder);
    return { a: ends[0], b: ends[1] };
  }).sort((p, q) => tunnelEndOrder(p.a, q.a));
  const openings = new Set        ();
  for (const t of tunnels) for (const e of [t.a, t.b]) {
    const key = `${e.x},${e.y},${e.side}`;
    if (openings.has(key)) fail(`Two tunnel openings share the ${DIRECTION_NAMES[e.side]} side of (${e.x},${e.y}).`);
    openings.add(key);
    if (walls.some(w => samePos(w, e))) fail(`A tunnel opening at (${e.x},${e.y}) lies in a fixed wall.`);
  }
  if (tunnels.length > 31) fail("There can be at most 31 tunnel pairs.");
  const gapCells = new Set        ();
  for (const t of tunnels) for (const e of [t.a, t.b]) {
    // An opening faces a wall cell (the gap) or the board edge, never ordinary floor; a wall cell carries at most one opening.
    const nx = e.x + DELTAS[e.side].x, ny = e.y + DELTAS[e.side].y;
    if (nx < 1 || nx > width || ny < 1 || ny > height) continue;
    if (!walls.some(w => w.x === nx && w.y === ny)) fail(`The tunnel opening at (${e.x},${e.y}) must face a wall cell or the board edge.`);
    else if (gapCells.has(`${nx},${ny}`)) fail(`The wall cell (${nx},${ny}) carries more than one tunnel opening.`);
    gapCells.add(`${nx},${ny}`);
  }
  for (const t of tunnels) if (t.a.x === t.b.x && t.a.y === t.b.y && t.a.side === t.b.side) fail(`A tunnel connects the ${DIRECTION_NAMES[t.a.side]} side of (${t.a.x},${t.a.y}) to itself.`);
  uniqueIds(gates, "gate", fail); uniqueIds(switches, "switch", fail); uniqueIds(teleports, "teleport", fail); uniqueIds(hexes, "hexagon", fail);
  // The switch indicator is derived display state: a switch starts on exactly when every gate and teleport it controls
  // starts active (so switches with the same list always agree). A switch controlling nothing starts off.
  const startsActive = new Map([...gates, ...teleports].map(e => [e.id, e.active]));
  for (const sw of switches) if (sw.controls.length && sw.controls.every(id => startsActive.get(id))) sw.on = true;
  checkTeleports(teleports, fail);
  const switchable = new Set(gates.map(g => g.id));
  for (const t of teleports) { if (switchable.has(t.id)) fail(`Gate and teleport share the ID ${t.id}; a switch could not tell them apart.`); switchable.add(t.id); }
  for (const sw of switches) {
    for (const id of sw.controls) if (!switchable.has(id)) fail(`Switch ${sw.id} controls unknown gate or teleport ${id}.`);
  }
  // Switch control lists are identical or disjoint; every switch controls something; every gate and inactive teleport is controlled (K4 board code).
  const controlled = new Map();
  const lists = new Set();
  for (const sw of switches) {
    if (!sw.controls.length) { fail(`Switch ${sw.id} controls nothing.`); continue; }
    const key = sw.controls.join(",");
    if (lists.has(key)) continue;
    lists.add(key);
    for (const id of sw.controls) { if (controlled.has(id)) fail(`Switch control lists must be identical or disjoint (${id} is in two different lists).`); controlled.set(id, key); }
  }
  if (lists.size > 61) fail("There can be at most 61 different switch control lists.");
  for (const g of gates) if (!controlled.has(g.id)) fail(`Gate ${g.id} is not controlled by any switch.`);
  for (const t of teleports) if (!t.active && !controlled.has(t.id)) fail(`Inactive teleport ${t.id} is not controlled by any switch.`);
  const tileKinds = new Map                ();
  const occupy = (p     , name        )       => {
    const key = posKey(p), previous = tileKinds.get(key);
    if (previous) { fail(`${name} overlaps ${previous} at (${p.x},${p.y}); each cell may contain one floor feature.`); return; }
    tileKinds.set(key, name);
  };
  for (const p of walls) occupy(p, "a fixed wall");
  for (const p of goals) occupy(p, "a goal");
  for (const p of arrows) occupy(p, "an arrow");
  for (const p of gates) occupy(p, "a switchable wall");
  for (const p of switches) occupy(p, "a switch");
  for (const p of hexes) occupy(p, "a hexagon");
  for (const teleport of teleports) occupy(teleport, "a teleport");
  const occupiedBalls = new Set        ();
  for (const b of balls) {
    const key = posKey(b);
    if (occupiedBalls.has(key)) fail(`Two balls start at (${b.x},${b.y}).`);
    if (walls.some(w => samePos(w, b))) fail(`Ball ${b.id} starts inside a fixed wall.`);
    if (gates.some(g => g.active && samePos(g, b))) fail(`Ball ${b.id} starts inside an active switchable wall.`);
    occupiedBalls.add(key);
  }
  for (const c of COLORS) {
    if (goals.filter(g => g.color === c).length !== balls.filter(b => b.color === c).length) {
      fail(`There must be exactly one ${COLOR_NAMES[c].toLowerCase()} goal per ${COLOR_NAMES[c].toLowerCase()} ball.`);
    }
  }
  const board        = {
    id: string(source.id, "Board ID", 80, "custom"),
    title: string(source.title, "Board title", 100, "Custom"),
    width, height, walls, balls, goals, arrows, gates, switches, teleports, hexes,
  };
  if (tunnels.length) board.tunnels = tunnels;
  if (source.description !== undefined) {
    if (typeof source.description !== "string" || source.description.length > 2000) throw new Error("Board description must be at most 2000 characters.");
    board.description = source.description;
  }
  if (source.wallColor !== undefined) {
    // Cosmetic only: the neon wall (and floor grid) color. Blue is the default and is left out.
    const wallColor = color(source.wallColor, "Wall color");
    if (wallColor !== "B") board.wallColor = wallColor;
  }
  if (source.solution !== undefined) {
    if (typeof source.solution !== "string" || source.solution.length > 10000) throw new Error("Solution must be a string of at most 10000 characters.");
    parseSolution(source.solution);
    board.solution = source.solution;
    // The saved route is proven optimal (generator, catalog, or a flagged imported route). Meaningless without a route.
    if (source.optimal === true) board.optimal = true;
  }
  return board;
}

/** Teleport pairing is derived from colors alone (no stored pairs): same-color endpoints pair up, two universals (*) pair with
 * each other, and a lone universal is a hub paired with the single endpoint of every other color. */
function teleportCounts(teleports) {
  const n = { R: 0, G: 0, B: 0, Y: 0, "*": 0 };
  for (const t of teleports) n[t.color]++;
  return n;
}
function checkTeleports(teleports, fail) {
  const n = teleportCounts(teleports);
  for (const c of COLORS) if (n[c] > 2) fail(`There are ${n[c]} ${COLOR_NAMES[c].toLowerCase()} teleports; at most 2 of a color are allowed.`);
  if (n["*"] > 2) fail(`There are ${n["*"]} universal teleports; at most 2 are allowed.`);
  for (const c of COLORS) if (n[c] === 1 && n["*"] !== 1) fail(`The ${COLOR_NAMES[c].toLowerCase()} teleport has no partner (a single teleport needs exactly one universal teleport).`);
  if (n["*"] === 1 && !COLORS.some(c => n[c] === 1)) fail("The universal teleport has no partner.");
}
/** The endpoint a ball of this color is sent to when it enters `entrance`, or null when there is none (the ball then stops on
 * the entrance). Callers check beforehand that the entrance is on and accepts the ball's color. */
function teleportExit(teleports, entrance, ballColor) {
  const others = teleports.filter(t => t !== entrance && t.id !== entrance.id);
  if (entrance.color !== "*") {
    const mate = others.filter(t => t.color === entrance.color);
    if (mate.length === 1) return mate[0];
    const universal = others.filter(t => t.color === "*");
    return universal.length === 1 ? universal[0] : null;
  }
  const universal = others.filter(t => t.color === "*");
  if (universal.length === 1) return universal[0];
  const spokes = teleports.filter(t => t.color === ballColor);
  return spokes.length === 1 ? spokes[0] : null;
}

function createInitialState(board       )            {
  return {
    balls: board.balls.map(b => ({ ...b, locked: board.goals.some(g => g.color === b.color && samePos(g, b)) })),
    gateActive: Object.fromEntries(board.gates.map(g => [g.id, g.active])),
    teleportActive: Object.fromEntries(board.teleports.map(t => [t.id, t.active])),
    switchOn: Object.fromEntries(board.switches.map(s => [s.id, s.on ?? false])),
    consumedHexIds: [], moves: 0, score: 0,
  };
}
function isComplete(state           )          { return state.balls.length > 0 && state.balls.every(b => b.locked); }

/** A move either returns a complete new snapshot, or leaves the input untouched. */
/** Unlocked balls in the canonical order: color (R, G, B, Y), then y, then x. Labels and the route codec are relative to this order. */
function unlockedBalls(state           )               {
  return state.balls.filter(b => !b.locked).sort((a, b) => COLORS.indexOf(a.color) - COLORS.indexOf(b.color) || a.y - b.y || a.x - b.x);
}
/** Display label of every unlocked ball, relative to the current position: the color letter alone when it is the only unlocked ball of its color, otherwise the letter plus its 1-based rank among them (by y, then x). Docked balls have no label. */
function ballLabels(state           )                         {
  const list = unlockedBalls(state), labels                         = {}, seen                         = {};
  for (const b of list) {
    const rank = (seen[b.color] = (seen[b.color] || 0) + 1);
    labels[b.id] = list.filter(o => o.color === b.color).length === 1 ? b.color : `${b.color}${rank}`;
  }
  return labels;
}

/** The static lookup tables of a board that `applyMove` needs (walls, arrows, hexes, teleports, tunnel hops). Optional: pass the result as the last
 * argument of `applyMove` to avoid rebuilding them for every move (the generator makes hundreds of thousands of moves on one board). The board must not change afterwards. */
function prepare(board) {
  const tunnelHops = new Map();
  for (const t of board.tunnels ?? []) { tunnelHops.set(`${t.a.x},${t.a.y},${t.a.side}`, t.b); tunnelHops.set(`${t.b.x},${t.b.y},${t.b.side}`, t.a); }
  return { fixed: new Set(board.walls.map(posKey)), arrows: new Map(board.arrows.map(a => [posKey(a), a])), hexes: new Map(board.hexes.map(h => [posKey(h), h])), teleportCells: new Map(board.teleports.map(t => [posKey(t), t])), tunnelHops, light: false };
}
function applyMove(state           , board       , ballId        , direction           , choices              = [], prepared = null)             {
  const ball = state.balls.find(b => b.id === ballId);
  const fail = (kind                              , message        , path              = [])             => ({ kind, message, path });
  if (!ball) return fail("error", `There is no ball named ${ballId}.`);
  if (ball.locked) return fail("blocked", `That ${COLOR_NAMES[ball.color].toLowerCase()} ball is docked and cannot move.`);
  const light = !!(prepared && prepared.light); // light: the caller wants only kind, state and path (the generator's search); no label or notation is built
  const label = light ? "" : ballLabels(state)[ballId];
  if (!DIRECTIONS.includes(direction) || choices.some(c => !DIRECTIONS.includes(c))) return fail("error", "Directions must be u, d, l, or r.");
  if (choices.length > 2) return fail("error", "A move takes at most two rotating-arrow orientations.");
  const path              = [{ x: ball.x, y: ball.y }];
  const others = state.balls.filter(b => b.id !== ballId);
  const occupied = new Set(others.map(posKey));
  const activeGates = new Set(board.gates.filter(g => state.gateActive[g.id]).map(posKey));
  const { fixed, arrows, hexes, teleportCells, tunnelHops } = prepared || prepare(board);
  const consumed = new Set(state.consumedHexIds);
  const visited = new Set        ();
  const events           = [];
  // The shared arrow clock is frozen during a move, and waiting is free, so the player picks its phase before the move. `phase` (0-3) and
  // `parity` (phase mod 2) are what the supplied orientations have fixed so far: the first rotating arrow's orientation is chosen
  // (a flip arrow fixes only the parity), then the first period-4 arrow met after a flip arrow fixes the rest.
  let x = ball.x, y = ball.y, heading = direction, choicesUsed = 0, scoreDelta = 1;
  let phase = null, parity = null, phases = [0, 1, 2, 3]; // `phases`: clock phases still consistent with the supplied orientations
  let entered = false, steps = 0;
  while (true) {
    if (++steps > 65536) return fail("loop", "This move is too long to resolve safely. Nothing was changed.", path);
    const signature = `${x},${y},${heading},${choicesUsed}`;
    if (visited.has(signature)) return fail("loop", "This move loops forever. Nothing was changed; choose another direction.", path);
    visited.add(signature);
    // A tunnel opening on the side the ball is heading for takes precedence over whatever lies beyond that side (edge or wall).
    const hop = tunnelHops.get(`${x},${y},${heading}`), delta = DELTAS[heading];
    const next = hop ? { x: hop.x, y: hop.y } : { x: x + delta.x, y: y + delta.y }, key = posKey(next);
    if (!hop && (next.x < 1 || next.x > board.width || next.y < 1 || next.y > board.height)) break;
    if (fixed.has(key) || activeGates.has(key) || occupied.has(key)) { if (hop) events.push("The tunnel exit is blocked; stopped at its entrance."); break; }
    entered = true; x = next.x; y = next.y; path.push(hop ? { x, y, tunnel: true, via: heading, out: hop.side } : { x, y }); // via = side entered, out = side left through
    if (hop) { heading = OPPOSITE[hop.side]; events.push("Passed through a tunnel."); }
    const hex = hexes.get(key);
    if (hex && !consumed.has(hex.id)) {
      consumed.add(hex.id); scoreDelta += hex.value;
      events.push(`${hex.value > 0 ? "+" : ""}${hex.value} hexagon consumed.`);
    }
    const arrow = arrows.get(key);
    if (arrow) {
      if (arrow.rotating) {
        const flip = arrow.type === "flip";
        if (phase !== null || (parity !== null && flip)) heading = arrowOrientation(arrow, phase ?? parity);
        else {
          const candidates = parity === null ? [0, 1, 2, 3] : [parity, parity + 2];
          const options = [...new Set(candidates.map(p => arrowOrientation(arrow, p)))];
          if (choicesUsed >= choices.length) return { kind: "choose-direction", position: { x, y }, choicesUsed, options, path, message: `Choose the rotating arrow's orientation at (${x},${y}).` };
          const chosen = choices[choicesUsed++];
          if (!options.includes(chosen)) return fail("error", `The rotating arrow at (${x},${y}) cannot show ${DIRECTION_NAMES[chosen]} in this move; use ${options.map(o => DIRECTION_NAMES[o]).join(" or ")}.`, path);
          const matching = candidates.filter(p => arrowOrientation(arrow, p) === chosen);
          if (flip) parity = matching[0] % 2; else phase = matching[0];
          phases = phases.filter(p => arrowOrientation(arrow, p) === chosen);
          heading = chosen;
        }
      } else heading = arrow.direction;
    }
    const endpoint = teleportCells.get(key);
    if (endpoint && state.teleportActive[endpoint.id] && (endpoint.color === "*" || endpoint.color === ball.color)) {
      const exit = teleportExit(board.teleports, endpoint, ball.color);
      if (!exit || !state.teleportActive[exit.id]) { events.push("The teleport has no active exit; stopped at its entrance."); break; }
      if (occupied.has(posKey(exit))) { events.push("The teleport exit is occupied; stopped at its entrance."); break; }
      x = exit.x; y = exit.y;
      path.push({ x, y, teleport: true });
      events.push(`${COLOR_NAMES[ball.color]} teleported.`);
    }
  }
  if (!entered) return fail("blocked", `${label} cannot move ${DIRECTION_NAMES[direction]} from here.`, path);
  if (choicesUsed !== choices.length) return fail("error", `This move needs ${choicesUsed} rotating-arrow ${choicesUsed === 1 ? "orientation" : "orientations"}, but ${choices.length} ${choices.length === 1 ? "was" : "were"} supplied.`, path);
  const end = { x, y };
  const locked = board.goals.some(g => g.color === ball.color && samePos(g, end));
  const nextState            = {
    balls: state.balls.map(b => b.id === ballId ? { ...b, x, y, locked } : { ...b }),
    gateActive: { ...state.gateActive }, teleportActive: { ...state.teleportActive },
    switchOn: { ...state.switchOn },
    consumedHexIds: [...consumed], moves: state.moves + 1, score: state.score + scoreDelta,
  };
  if (locked) events.push(`${label} docked.`);
  const sw = board.switches.find(s => samePos(s, end));
  if (sw) {
    const allOccupied = new Set(nextState.balls.map(posKey));
    const gates = board.gates.filter(g => sw.controls.includes(g.id));
    if (gates.some(g => !state.gateActive[g.id] && allOccupied.has(posKey(g)))) {
      // A gate that cannot close blocks the whole switch: nothing it controls toggles, and the switch itself stays put.
      events.push(`Switch ${sw.id} did not change because a closing gate is occupied.`);
    } else {
      const nowOn = !(state.switchOn[sw.id] ?? sw.on ?? false), key = sw.controls.join(",");
      for (const twin of board.switches) if (twin.id === sw.id || (key && twin.controls.join(",") === key)) nextState.switchOn[twin.id] = nowOn;
      for (const gate of gates) nextState.gateActive[gate.id] = !nextState.gateActive[gate.id];
      for (const id of sw.controls) if (id in nextState.teleportActive) {
        nextState.teleportActive[id] = !nextState.teleportActive[id];
        events.push(`Teleport ${id} ${nextState.teleportActive[id] ? "activated" : "deactivated"}.`);
      }
      events.push(`Switch ${sw.id} toggled.`);
    }
  }
  const record             = {
    ballId, label, direction, choices: choices.slice(), scoreDelta,
    from: { x: ball.x, y: ball.y }, to: end, notation: "",
  };
  if (!light) record.notation = formatMove(record);
  return { kind: "ok", state: nextState, path, record, events, phases };
}

/** Parse notation without resolving ball IDs; resolution happens against each replay snapshot. */
/** Applies a move made while the shared arrow clock shows `phase` (0-3): the orientations a notation would need are derived from the phase,
 * so the result (and its `record.choices`) is the same as for the equivalent explicit `(->xy)` annotation. */
function applyMoveAtPhase(state, board, ballId, direction, phase) {
  const choices = [];
  for (;;) {
    const result = applyMove(state, board, ballId, direction, choices);
    if (result.kind !== "choose-direction") return result;
    const arrow = board.arrows.find(a => a.x === result.position.x && a.y === result.position.y);
    choices.push(arrowOrientation(arrow, phase));
  }
}
function parseSolution(text        )              {
  if (typeof text !== "string") throw new Error("A solution must be text.");
  if (text.length > 100000) throw new Error("The solution is too long (100,000 character maximum).");
  // Notation: ball label + directions, groups written back to back (a new group starts at a capital letter or digit); commas and spaces are ignored. Every move of a group is made by the same physical ball; its label is relative to the position before the group.
  const compact = text.replace(/[\s,]+/g, "");
  if (!compact) return [];
  const tokens              = [];
  let index = 0, groupIndex = 0;
  while (index < compact.length) {
    groupIndex++;
    const match = /^([RGBY](?:[1-9]\d*)?|[1-9]\d*)/.exec(compact.slice(index));
    if (!match) throw new Error(`Group ${groupIndex} must start with a ball ID, such as R, G3, or an unambiguous number; found '${compact[index]}'.`);
    const identifier = match[1];
    index += identifier.length;
    let moveCount = 0;
    while (index < compact.length && DIRECTIONS.includes(compact[index])) {
      const direction = compact[index] ;
      index++; moveCount++;
      const choices              = [];
      if (compact[index] === "(") {
        // One annotation per move: (->u), or two letters (->ur) = first arrow's orientation, then the first period-4 arrow's after a flip arrow.
        const choice = /^\((?:->|→)([udlr]{1,2})\)/.exec(compact.slice(index));
        if (!choice) throw new Error(`Invalid rotating-arrow annotation in group ${groupIndex}; use (->u), or (->ur) with two letters.`);
        choices.push(...choice[1].split("")); index += choice[0].length;
        if (compact[index] === "(") throw new Error(`Group ${groupIndex} has two annotations on one move; write the letters together, e.g. (->ur).`);
      }
      tokens.push({ identifier, direction, choices, group: groupIndex });
      if (tokens.length > 10000) throw new Error("A replay can contain at most 10,000 moves.");
    }
    if (!moveCount) throw new Error(`Ball ${identifier} needs at least one direction in group ${groupIndex}${index < compact.length ? `; found '${compact[index]}'` : ""}.`);
  }
  return tokens;
}

function resolveBallId(state           , identifier        )         {
  // Labels are relative to the current position (see ballLabels): R is the only unlocked red ball, R2 the second of several, a bare number n the n-th ball of the one color that has one.
  const list = unlockedBalls(state);
  const ofColor = (c        ) => list.filter(b => b.color === c);
  if (/^[RGBY]$/.test(identifier)) {
    const matches = ofColor(identifier);
    if (matches.length === 1) return matches[0].id;
    if (!matches.length) throw new Error(`There are no unlocked ${COLOR_NAMES[identifier         ].toLowerCase()} balls.`);
    throw new Error(`${identifier} is ambiguous; use ${matches.map((_, i) => identifier + (i + 1)).join(" or ")}.`);
  }
  if (/^[RGBY][1-9]\d*$/.test(identifier)) {
    const matches = ofColor(identifier[0]), n = Number(identifier.slice(1));
    if (matches.length === 1 && n === 1) return matches[0].id; // a lone ball is normally written R; R1 is accepted
    if (matches.length > 1 && n <= matches.length) return matches[n - 1].id;
    throw new Error(`There is no unlocked ball labelled ${identifier}.`);
  }
  if (/^[1-9]\d*$/.test(identifier)) {
    const n = Number(identifier), colors = COLORS.filter(c => ofColor(c).length >= n);
    if (colors.length === 1) return ofColor(colors[0])[n - 1].id;
    if (!colors.length) throw new Error(`No color has ${n} unlocked balls; include the color.`);
    throw new Error(`Number ${identifier} is ambiguous; use ${colors.map(c => c + n).join(" or ")}.`);
  }
  throw new Error(`Invalid ball label '${identifier}'.`);
}
/** Resolver for the tokens of parseSolution: the first token of a group resolves its label against the current position, the rest of the group is the same ball. */
function createResolver()                                              {
  let group = -1, id = "";
  return (state           , token                                    ) => {
    if (token.group !== group) { id = resolveBallId(state, token.identifier); group = token.group; }
    return id;
  };
}

function formatMove(record                                                      )         {
  return `${record.label ?? record.ballId}${record.direction}${record.choices.length ? `(->${record.choices.join("")})` : ""}`;
}
function formatSolution(records                                                             )         {
  const groups           = [];
  let previousId = "";
  for (const record of records) {
    const directions = `${record.direction}${record.choices.length ? `(->${record.choices.join("")})` : ""}`;
    if (record.ballId === previousId) groups[groups.length - 1] += directions;
    else groups.push(`${record.label ?? record.ballId}${directions}`);
    previousId = record.ballId;
  }
  return groups.join("");
}

return {prepare,validateBoard,HEX_VALUES,arrowOrientation,applyMoveAtPhase,teleportExit,createInitialState,applyMove,isComplete,parseSolution,resolveBallId,createResolver,unlockedBalls,ballLabels,formatMove,formatSolution,COLOR_NAMES,DIRECTION_NAMES};
})();
