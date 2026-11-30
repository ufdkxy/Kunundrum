'use strict';
// Random board generator: walls, balls, goals and (since 4.9.0) fixed arrows, teleports, tunnels and switch-controlled gates.
// Rotating arrows, switchable teleports and hexes are not generated yet.
// Strategy ("reverse construction"): build the walls, place the static elements and the goals on random floor cells, start from the solved
// state (all balls docked) and walk BACKWARDS: each step picks a ball and a (start cell, direction) whose forward move, simulated with the
// game engine itself (Core.applyMove), leads exactly to the current state (ball cell, docked flags, gates, teleports, switch indicators).
// The balls' final cells are the starting position, the reversed walk is a valid (not necessarily shortest) route. No rule is re-implemented
// here: every move is judged by engine.js. The walk prefers steps that use elements which no earlier step used (an element is "used" by a
// move if the same move ends differently without it: a counterfactual engine run), and elements nothing uses are dropped.
// Generator.generate({width, height, solve, seconds, minMoves}) -> Promise<{board, route, moves, ...} | {failed} | null> (see generate()).   Requires engine.js (Core) and codec.js (Codec).
const Generator = (() => {
  const DIRS = ['u', 'd', 'l', 'r'], DX = { u: 0, d: 0, l: -1, r: 1 }, DY = { u: 1, d: -1, l: 0, r: 0 }, OPP = { u: 'd', d: 'u', l: 'r', r: 'l' };
  const COLORS = ['R', 'G', 'B', 'Y'];
  const prepared = new WeakMap(); // static engine tables per board object (boards are never changed after creation here)
  const statics = board => { let p = prepared.get(board); if (!p) { p = Core.prepare(board); p.light = true; prepared.set(board, p); } return p; };
  const move = (state, board, id, d) => Core.applyMove(state, board, id, d, [], statics(board));
  const rnd = n => Math.floor(Math.random() * n);
  const pick = list => list[rnd(list.length)];
  const shuffled = list => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const key = (x, y) => `${x},${y}`;
  const weighted = table => { const e = Object.entries(table); let r = Math.random() * e.reduce((a, [, v]) => a + v, 0); for (const [k, v] of e) if ((r -= v) < 0) return k; return e[e.length - 1][0]; };

  // ---- Catalog statistics (300 real levels, 2026-11-29; hexes and rotating arrows left out) ----
  // Share of levels containing the mechanic, and the distribution of its size when present (number of levels).
  const RATES = { arrows: 0.30, teleports: 0.40, tunnels: 0.15, gates: 0.30 };
  const TABLES = {
    arrows: { 1: 8, 2: 17, 3: 6, 4: 14, 5: 11, 6: 8, 7: 3, 8: 8, 9: 3, 10: 4, 11: 3, 12: 3, 16: 1 },
    teleports: { 2: 33, 4: 32, 5: 12, 6: 13, 8: 27, 10: 2 }, // endpoints
    tunnels: { 1: 14, 2: 16, 3: 8, 4: 7, 7: 1 },             // pairs
    gates: { 1: 9, 2: 25, 3: 8, 4: 18, 5: 7, 6: 6, 7: 2, 8: 3, 9: 1, 10: 3, 11: 1, 13: 1, 14: 1, 15: 1, 16: 1 },
    groups: { 1: 47, 2: 19, 3: 21 },                        // switch groups on levels with gates (the catalog's 4+ groups are folded into 3: gates are capped at MAX_GATES)
  };
  const MAX_GATES = 5; // the catalog has up to 20 gates, but gates the optimal route does not need are clutter; fewer, more meaningful gates (user, 2026-11-30)
  // Board sizes of the 230 catalog levels with 48 <= area <= 100 and height >= 6 (number of levels; the catalog's 70 smaller or flatter boards are left out on purpose).
  const SIZES = { '10x6': 114, '10x8': 21, '9x6': 14, '10x7': 12, '12x8': 12, '11x7': 10, '12x7': 6, '8x6': 4, '9x7': 4, '11x6': 4, '7x7': 4, '9x8': 4, '8x7': 4, '8x8': 3, '11x9': 3, '9x9': 2, '10x10': 2, '7x9': 1, '6x8': 1, '13x7': 1, '13x6': 1, '8x9': 1 };
  const randomSize = () => { const [width, height] = weighted(SIZES).split('x').map(Number); return { width, height }; };
  const TUNNEL_GEOMETRY = { opposite: 52, perpendicular: 32, same: 11, aligned: 4 }; // pair relation of the two openings

  /** What a board will contain: element counts drawn like the catalog (arrows, gates and tunnels scale with the board area, 65 cells = 1). */
  function makeProfile(w, h) {
    const scale = Math.min(1.6, Math.max(0.5, w * h / 65)), profile = { arrows: 0, teleports: 0, tunnels: 0, groups: [] };
    if (Math.random() < RATES.arrows) profile.arrows = Math.max(1, Math.round(+weighted(TABLES.arrows) * scale));
    if (Math.random() < RATES.teleports) profile.teleports = +weighted(TABLES.teleports);
    if (Math.random() < RATES.tunnels) profile.tunnels = Math.max(1, Math.round(+weighted(TABLES.tunnels) * scale));
    if (Math.random() < RATES.gates) {
      const total = Math.min(MAX_GATES, Math.max(1, Math.round(+weighted(TABLES.gates) * scale))), count = Math.min(+weighted(TABLES.groups), total);
      const sizes = Array(count).fill(1);
      for (let i = count; i < total; i++) sizes[rnd(count)]++;
      profile.groups = sizes.map(size => ({ size, switches: Math.random() < 0.22 ? 2 : 1 }));
    }
    return profile;
  }

  /** Teleport endpoints of a profile as {color, family}: coloured pairs, a universal pair, or a universal hub with single endpoints (engine pairing is by colour). */
  function teleportPlan(n) {
    const colors = shuffled(COLORS), plan = [];
    const add = (color, family, times) => { for (let i = 0; i < times; i++) plan.push({ color, family }); };
    if (n % 2 === 0) {
      const universal = Math.random() < 0.3, pairs = Math.min(4, (n - (universal ? 2 : 0)) / 2);
      if (universal) add('*', '*', 2);
      for (let i = 0; i < pairs; i++) add(colors[i], colors[i], 2);
    } else {
      const options = [];
      for (let s = 1; s <= 4; s++) for (let p = 0; p <= 3; p++) if (1 + s + 2 * p === n && s + p <= 4) options.push({ s, p });
      const { s, p } = pick(options.length ? options : [{ s: 1, p: 0 }]);
      add('*', 'hub', 1);
      for (let i = 0; i < s; i++) add(colors[i], 'hub', 1);
      for (let i = 0; i < p; i++) add(colors[s + i], colors[s + i], 2);
    }
    return plan;
  }

  // Real levels: median wall density 0.30 (middle half 0.18-0.40), walls mostly in bars and blobs (only 8% isolated cells), about a
  // quarter mirror-symmetric. Bars of 2-5 cells plus a few single cells, optionally mirrored left/right.
  function makeWalls(w, h) {
    const mirror = w >= 4 && Math.random() < 0.25, maxX = mirror ? Math.ceil(w / 2) : w;
    const target = Math.round((0.18 + Math.random() * 0.22) * maxX * h);
    const walls = new Set();
    for (let guard = 0; walls.size < target && guard < 1000; guard++) {
      let x = 1 + rnd(maxX), y = 1 + rnd(h);
      if (Math.random() < 0.3) { walls.add(key(x, y)); continue; }
      const d = pick(DIRS), length = 2 + rnd(4);
      for (let i = 0; i < length && walls.size < target; i++, x += DX[d], y += DY[d]) {
        if (x < 1 || x > maxX || y < 1 || y > h) break;
        walls.add(key(x, y));
      }
    }
    if (mirror) for (const k of [...walls]) { const [x, y] = k.split(',').map(Number); walls.add(key(w + 1 - x, y)); }
    return walls;
  }

  function floorCells(w, h, walls) {
    const cells = [];
    for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) if (!walls.has(key(x, y))) cells.push({ x, y });
    return cells;
  }

  function connected(cells, walls) {
    if (!cells.length) return false;
    const free = new Set(cells.map(c => key(c.x, c.y))), seen = new Set([key(cells[0].x, cells[0].y)]), stack = [cells[0]];
    while (stack.length) {
      const c = stack.pop();
      for (const d of DIRS) { const k = key(c.x + DX[d], c.y + DY[d]); if (free.has(k) && !seen.has(k)) { seen.add(k); stack.push({ x: c.x + DX[d], y: c.y + DY[d] }); } }
    }
    return seen.size === cells.length;
  }

  const wallList = walls => [...walls].map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; });
  const BALLS = 4; // always 4 balls, all of different colors

  /** Static elements on distinct free floor cells (a profile that does not fit is cut down). Goals and balls come later on cells without elements. */
  function place(w, h, walls, floor, profile) {
    const taken = new Set(), out = { arrows: [], teleports: [], tunnels: [], gates: [], switches: [], taken };
    const free = () => floor.filter(c => !taken.has(key(c.x, c.y)));
    const room = () => floor.length - taken.size > 3 * BALLS + 2;
    const blocked = (x, y) => x < 1 || x > w || y < 1 || y > h || walls.has(key(x, y));
    const grab = (cells) => { const c = pick(cells); taken.add(key(c.x, c.y)); return c; };

    // Tunnels: an opening is a floor cell plus the side that faces a wall cell or the board edge (one opening per wall cell).
    const openings = [];
    for (const c of floor) for (const s of DIRS) {
      const nx = c.x + DX[s], ny = c.y + DY[s];
      if (nx < 1 || nx > w || ny < 1 || ny > h) openings.push({ x: c.x, y: c.y, side: s, wall: null });
      else if (walls.has(key(nx, ny))) openings.push({ x: c.x, y: c.y, side: s, wall: key(nx, ny) });
    }
    const gapWalls = new Set(), gapKeys = new Set(), gapKey = o => `${o.x},${o.y},${o.side}`;
    for (let i = 0; i < profile.tunnels; i++) {
      const avail = openings.filter(o => !(o.wall && gapWalls.has(o.wall)) && !gapKeys.has(gapKey(o)));
      if (avail.length < 2) break;
      const a = pick(avail), relation = weighted(TUNNEL_GEOMETRY), horizontal = a.side === 'l' || a.side === 'r';
      const distinct = b => !(b.x === a.x && b.y === a.y) && !(b.wall && b.wall === a.wall);
      const fits = b => relation === 'perpendicular' ? b.side !== a.side && b.side !== OPP[a.side]
        : relation === 'same' ? b.side === a.side
        : b.side === OPP[a.side] && (horizontal ? a.y === b.y : a.x === b.x) === (relation === 'aligned');
      const near = avail.filter(b => distinct(b) && fits(b)), pool = near.length ? near : avail.filter(distinct);
      if (!pool.length) continue;
      const b = pick(pool);
      for (const o of [a, b]) { if (o.wall) gapWalls.add(o.wall); gapKeys.add(gapKey(o)); }
      out.tunnels.push({ a: { x: a.x, y: a.y, side: a.side }, b: { x: b.x, y: b.y, side: b.side } });
    }

    // Teleports: pair endpoints at least 3 cells apart.
    const plan = profile.teleports ? teleportPlan(profile.teleports) : [], byFamily = {};
    for (const e of plan) (byFamily[e.family] = byFamily[e.family] || []).push(e);
    for (const members of Object.values(byFamily)) {
      const cells = [];
      for (const e of members) {
        if (!room()) break;
        const far = free().filter(c => cells.every(o => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) >= 3)), c = grab(far.length ? far : free());
        cells.push(c); out.teleports.push({ id: `T${out.teleports.length + 1}`, color: e.color, x: c.x, y: c.y, active: true });
      }
    }

    // Gates (preferably in doorways) and the switches that control them; each group has its own list, so lists are disjoint.
    const door = c => (blocked(c.x - 1, c.y) && blocked(c.x + 1, c.y)) || (blocked(c.x, c.y - 1) && blocked(c.x, c.y + 1));
    const stops = c => DIRS.some(d => blocked(c.x + DX[d], c.y + DY[d]));
    for (const group of profile.groups) {
      const ids = [];
      for (let i = 0; i < group.size && room(); i++) {
        const apart = free().filter(c => !out.gates.some(g => Math.abs(g.x - c.x) + Math.abs(g.y - c.y) <= 1)); // no two gates side by side (a row of gates in a corridor is one gate)
        if (!apart.length) break;
        const doors = apart.filter(door), c = grab(Math.random() < 0.7 && doors.length ? doors : apart);
        const id = `G${out.gates.length + 1}`; ids.push(id);
        out.gates.push({ id, x: c.x, y: c.y, active: Math.random() < 0.5 });
      }
      if (!ids.length) continue;
      for (let i = 0; i < group.switches && room(); i++) {
        const cells = free(), nooks = cells.filter(stops), c = grab(nooks.length ? nooks : cells);
        out.switches.push({ id: `S${out.switches.length + 1}`, x: c.x, y: c.y, controls: ids.slice() });
      }
      if (!out.switches.some(s => s.controls[0] === ids[0])) out.gates.splice(out.gates.length - ids.length, ids.length); // no switch fitted: no gates either
    }

    // Fixed arrows: never pointing straight into a wall or the edge.
    for (let i = 0; i < profile.arrows && room(); i++) {
      const cells = free(), c = pick(cells), dirs = DIRS.filter(d => !blocked(c.x + DX[d], c.y + DY[d]));
      if (!dirs.length) continue;
      taken.add(key(c.x, c.y)); out.arrows.push({ x: c.x, y: c.y, direction: pick(dirs) });
    }
    return out;
  }

  // ---- Elements, their usage and removal (all judged by engine runs) ----
  const tunnelHasEnd = (t, e) => [t.a, t.b].some(o => o.x === e.x && o.y === e.y && o.side === e.side);
  const groupKey = sw => sw.controls.join(',');

  /** The removable elements of a validated board. `keys`: what must be seen used (gates: the group must be both pressed and relevant);
   *  `mark`: the key a counterfactual difference earns; `alt(pre, board)`: variants of the move's situation without the element; `strip(board)`: the board without it. */
  function elementsOf(board) {
    const list = [], n = { R: 0, G: 0, B: 0, Y: 0, '*': 0 };
    for (const t of board.teleports || []) n[t.color]++;
    const family = t => t.color === '*' ? (n['*'] === 2 ? '*' : 'hub') : n[t.color] === 2 ? t.color : 'hub';
    for (const a of board.arrows || []) {
      const same = o => o.x === a.x && o.y === a.y, k = `A${a.x},${a.y}`;
      const variant = { ...board, arrows: board.arrows.filter(o => !same(o)) };
      list.push({ keys: [k], mark: k, alt: pre => [{ pre, board: variant }], strip: b => ({ ...b, arrows: b.arrows.filter(o => !same(o)) }) });
    }
    for (const t of board.tunnels || []) {
      const k = `N${t.a.x},${t.a.y},${t.a.side}`;
      const variant = { ...board, tunnels: board.tunnels.filter(o => !tunnelHasEnd(o, t.a)) };
      list.push({ keys: [k], mark: k, alt: pre => [{ pre, board: variant }], strip: b => ({ ...b, tunnels: (b.tunnels || []).filter(o => !tunnelHasEnd(o, t.a)) }) });
    }
    const families = {};
    for (const t of board.teleports || []) (families[family(t)] = families[family(t)] || []).push(t);
    for (const [name, ends] of Object.entries(families)) {
      const k = `T${name}`, without = (b, list) => ({ ...b, teleports: b.teleports.filter(o => !list.some(e => e.x === o.x && e.y === o.y)) });
      const variants = ends.map(e => without(board, [e]));
      list.push({ keys: [k], mark: k, alt: pre => variants.map(v => ({ pre, board: v })), strip: b => without({ teleports: [], ...b }, ends) });
    }
    const groups = {};
    for (const sw of board.switches || []) (groups[groupKey(sw)] = groups[groupKey(sw)] || []).push(sw);
    for (const [controls, switches] of Object.entries(groups)) {
      const gates = (board.gates || []).filter(g => switches[0].controls.includes(g.id)).map(g => g.id);
      if (!gates.length) continue;
      const gateKeys = gates.map(id => `G${id}`), pressKey = `P${controls}`;
      list.push({
        keys: [pressKey, ...gateKeys], ok: used => used.has(pressKey) && gateKeys.some(k => used.has(k)), // a group is meaningful if it is pressed and at least one of its gates mattered
        alt: pre => gates.map(id => ({ pre: { ...pre, gateActive: { ...pre.gateActive, [id]: !pre.gateActive[id] } }, board, mark: `G${id}` })),
        strip: b => ({ ...b, gates: b.gates.filter(g => !gates.includes(g.id)), switches: b.switches.filter(s => groupKey(s) !== controls) }),
        trim: (used, budget) => b => { // a meaningful group loses its gates that nothing needed, except a few: unneeded gates may stay as long as they are not the majority
          const gone = shuffled(gates.filter(id => !used.has(`G${id}`))).filter(() => budget.left-- <= 0);
          return gone.length ? { ...b, gates: b.gates.filter(g => !gone.includes(g.id)), switches: b.switches.map(sw => groupKey(sw) === controls ? { ...sw, controls: sw.controls.filter(id => !gone.includes(id)) } : sw) } : b;
        },
      });
    }
    return list;
  }

  const endOf = (result, id) => { const b = result.state.balls.find(o => o.id === id); return `${b.x},${b.y},${b.locked}`; };

  /** Keys of the elements the move (ball `id`, direction `d`, from state `pre`, giving `result`) uses: running the same move without the element ends elsewhere. */
  function usedBy(pre, board, id, d, result, elements) {
    const used = new Set(), expected = endOf(result, id);
    for (const el of elements) {
      for (const v of el.alt(pre, board)) {
        const r = move(v.pre, v.board, id, d);
        if (r.kind !== 'ok' || endOf(r, id) !== expected) { used.add(v.mark || el.mark); break; }
      }
    }
    const ball = result.state.balls.find(b => b.id === id), sw = (board.switches || []).find(s => s.x === ball.x && s.y === ball.y);
    if (sw && (board.gates || []).some(g => result.state.gateActive[g.id] !== pre.gateActive[g.id])) used.add(`P${groupKey(sw)}`);
    return used;
  }

  /** Replays a text route on a board and returns every element key some move used. */
  function routeUsage(board, route) {
    const valid = Core.validateBoard(board), elements = elementsOf(valid), used = new Set(), resolve = Core.createResolver();
    let state = Core.createInitialState(valid);
    for (const t of Core.parseSolution(route)) {
      const id = resolve(state, t), m = Core.applyMove(state, valid, id, t.direction, t.choices);
      if (m.kind !== 'ok') return null;
      for (const k of usedBy(state, valid, id, t.direction, m, elements)) used.add(k);
      state = m.state;
    }
    return used;
  }
  const kindOfKey = k => ({ A: 'arrows', N: 'tunnels', T: 'teleports', G: 'gates', P: 'gates' })[k[0]];
  /** True if a mechanic kind that the board has would vanish altogether: none of its elements is fully used. Such a board is rejected, so the mechanics drawn from the catalog rates are the ones that end up on boards. */
  const lostKind = (elements, used) => {
    const kinds = {};
    for (const el of elements) { const kind = kindOfKey(el.keys[0]); kinds[kind] = kinds[kind] || okOf(el, used); }
    return Object.values(kinds).some(ok => !ok);
  };
  const okOf = (el, used) => el.ok ? el.ok(used) : el.keys.every(k => used.has(k));
  /** The board without the elements the route did not use (a gate group that is used keeps its needed gates and at most as many unneeded ones). */
  const prune = (board, elements, used) => {
    const budget = { left: [...used].filter(k => k[0] === 'G').length }; // unneeded gates that may stay: at most as many as the needed ones
    return elements.reduce((b, el) => okOf(el, used) ? (el.trim ? el.trim(used, budget)(b) : b) : el.strip(b), board);
  };

  // ---- Reverse walk ----
  const same = (a, b) => { const ka = Object.keys(a); return ka.length === Object.keys(b).length && ka.every(k => a[k] === b[k]); };
  function sameState(a, b) {
    for (let i = 0; i < a.balls.length; i++) { const p = a.balls[i], q = b.balls[i]; if (p.x !== q.x || p.y !== q.y || p.locked !== q.locked) return false; }
    return same(a.gateActive, b.gateActive) && same(a.teleportActive, b.teleportActive) && same(a.switchOn, b.switchOn);
  }
  /** The state before a move that ended on switch `sw`: everything the switch controls flipped back (the blocked-closing variant is not generated). */
  function unpressed(state, sw, board) {
    const gateActive = { ...state.gateActive }, teleportActive = { ...state.teleportActive }, switchOn = { ...state.switchOn };
    for (const id of sw.controls) { if (id in gateActive) gateActive[id] = !gateActive[id]; if (id in teleportActive) teleportActive[id] = !teleportActive[id]; }
    for (const twin of board.switches) if (groupKey(twin) === groupKey(sw)) switchOn[twin.id] = !state.switchOn[twin.id];
    return { ...state, gateActive, teleportActive, switchOn };
  }

  // All (start cell, direction) pairs from which ball `id` makes one move that leads to `state`, judged by the engine. `last` = the previous
  // reverse step {id, x, y}: forbids undoing it and two consecutive moves of one ball that one move could replace. `any`: stop at the first hit.
  function predecessors(state, board, floor, id, last, any = false) {
    const ball = state.balls.find(b => b.id === id), occupied = new Set(state.balls.filter(b => b.id !== id).map(b => key(b.x, b.y)));
    const sw = board.switches.find(s => s.x === ball.x && s.y === ball.y), base = sw ? unpressed(state, sw, board) : state;
    const gateCells = new Set(board.gates.filter(g => base.gateActive[g.id]).map(g => key(g.x, g.y)));
    const straight = !board.arrows.length && !board.teleports.length && !(board.tunnels || []).length; // plain slides: the start lies on the ball's row or column
    const candidates = [], tables = statics(board), gateSet = gateCells;
    const open = (x, y, d) => { // can the first step of a move from (x, y) in direction d be taken at all? (cheap pre-filter; the engine decides everything else)
      const hop = tables.tunnelHops.get(`${x},${y},${d}`), nx = hop ? hop.x : x + DX[d], ny = hop ? hop.y : y + DY[d], k = key(nx, ny);
      return nx >= 1 && ny >= 1 && nx <= board.width && ny <= board.height && !tables.fixed.has(`${nx},${ny}`) && !gateSet.has(k) && !occupied.has(k);
    };
    for (const p of floor) {
      if ((p.x === ball.x && p.y === ball.y) || occupied.has(key(p.x, p.y)) || gateCells.has(key(p.x, p.y))) continue;
      if (straight && p.x !== ball.x && p.y !== ball.y) continue;
      if (board.goals.some(g => g.color === ball.color && g.x === p.x && g.y === p.y)) continue; // would start docked
      if (last && last.id === id && last.x === p.x && last.y === p.y) continue;
      const pre = { ...base, balls: base.balls.map(b => b.id === id ? { ...b, x: p.x, y: p.y, locked: false } : b) };
      const toward = p.x === ball.x ? (p.y < ball.y ? 'u' : 'd') : (p.x < ball.x ? 'r' : 'l');
      for (const d of straight ? [toward] : DIRS) {
        if (!straight && !open(p.x, p.y, d)) continue;
        const r = move(pre, board, id, d);
        if (r.kind !== 'ok' || !sameState(r.state, state)) continue;
        if (last && last.id === id && DIRS.some(e => { const q = move(pre, board, id, e), b = q.kind === 'ok' && q.state.balls.find(x => x.id === id); return b && b.x === last.x && b.y === last.y; })) continue;
        candidates.push({ id, pre, d, from: p, to: { x: ball.x, y: ball.y }, result: r });
        if (any) return candidates;
      }
    }
    return candidates;
  }

  // One wall layout, several tries at elements, goals and walks (most failures are goals nothing can stop on, which a new draw fixes cheaply).
  function attempt(w, h, profile) {
    const walls = makeWalls(w, h), floor = floorCells(w, h, walls);
    if (floor.length < 3 * BALLS + 4 || !connected(floor, walls)) return null;
    for (let tries = 0; tries < 12; tries++) { const result = walk(w, h, walls, floor, profile); if (result) return result; }
    return null;
  }

  function walk(w, h, walls, floor, profile) {
    const n = BALLS, placed = place(w, h, walls, floor, profile);
    // Goals: cells without an element; 85% of the boards demand a cell a ball can stop on by itself (a wall, the edge or a gate beside it, no tunnel opening on that side), because most draws of unreachable goals only waste walk attempts
    const gateAt = new Set(placed.gates.map(g => key(g.x, g.y))), gaps = new Set((placed.tunnels || []).flatMap(t => [t.a, t.b].map(o => `${o.x},${o.y},${o.side}`)));
    const stops = c => DIRS.some(d => !gaps.has(`${c.x},${c.y},${d}`) && (walls.has(key(c.x + DX[d], c.y + DY[d])) || gateAt.has(key(c.x + DX[d], c.y + DY[d])) || c.x + DX[d] < 1 || c.x + DX[d] > w || c.y + DY[d] < 1 || c.y + DY[d] > h));
    let goalPool = floor.filter(c => !placed.taken.has(key(c.x, c.y)));
    if (Math.random() < 0.85 && goalPool.filter(stops).length >= n) goalPool = goalPool.filter(stops);
    const colors = shuffled(COLORS).slice(0, n), goalCells = shuffled(goalPool).slice(0, n);
    if (goalCells.length < n) return null;
    const goals = colors.map((color, i) => ({ color, ...goalCells[i] }));
    const features = { arrows: placed.arrows, gates: placed.gates, switches: placed.switches, teleports: placed.teleports, tunnels: placed.tunnels, hexes: [] };
    // Solved state: every ball on the goal of its color (docked); gates start in a random state, the walk flips them with every switch it undoes.
    const board = Core.validateBoard({ width: w, height: h, walls: wallList(walls), balls: goals.map(g => ({ ...g })), goals, ...features });
    const elements = elementsOf(board), required = elements.flatMap(el => el.keys), used = new Set();
    const switchCells = new Set(board.switches.map(s => key(s.x, s.y)));
    let state = Core.createInitialState(board);
    const ids = state.balls.map(b => b.id), count = Object.fromEntries(ids.map(id => [id, 0])), route = [];
    if (ids.some(id => !predecessors(state, board, floor, id, null, true).length)) return null; // a goal no forward move can dock on at the start: redraw the goals now instead of after a doomed walk
    const steps = 12 + rnd(9), perBall = 3; // 12-20 reverse steps, at least 3 per ball
    let last = null; // forbids the walk from simply undoing its previous step (same ball back to the cell it just came from)
    for (let k = 0; k < steps + 30; k++) {
      const unused = required.filter(r => !used.has(r)), short = ids.filter(id => count[id] < perBall), deficit = short.reduce((a, id) => a + perBall - count[id], 0);
      if (k >= steps && !short.length && !unused.length) break;
      const forced = short.length && steps - k <= deficit; // the remaining steps are all needed for balls below their minimum
      const order = shuffled(forced ? short : short.length && Math.random() < 0.5 ? short.concat(ids) : ids);
      // Candidate steps. A step must leave the ball on a cell that has predecessors itself (unless it is the last step), otherwise the walk
      // dead-ends early and the puzzle stays short. While elements are unused, the candidates of two balls compete, weighted towards steps
      // that use a fresh element (counterfactual engine runs); otherwise one ball at a time. If none of the candidates of the balls looked at
      // passes the check, the next balls are tried: the walk is only stuck when no ball can step.
      let step = null;
      const tried = new Set();
      while (!step) {
        const pool = [];
        let balls = 0;
        for (const id of order) {
          if (tried.has(id)) continue;
          tried.add(id);
          const list = predecessors(state, board, floor, id, last);
          if (!list.length) continue;
          pool.push(...list);
          if (!unused.length || ++balls >= 2) break;
        }
        if (!pool.length) break;
        const weights = pool.map(c => {
          if (!unused.length) return 1;
          c.uses = usedBy(c.pre, board, c.id, c.d, c.result, elements);
          const fresh = [...c.uses].filter(u => !used.has(u)).length;
          return 1 + 8 * fresh + (switchCells.has(key(c.from.x, c.from.y)) && unused.some(u => u[0] === 'P') ? 3 : 0);
        });
        for (let tries = 0; tries < 12 && pool.length; tries++) {
          let r = Math.random() * weights.reduce((a, b) => a + b, 0), at = weights.findIndex(v => (r -= v) < 0);
          if (at < 0) at = pool.length - 1;
          const cand = pool[at]; pool.splice(at, 1); weights.splice(at, 1);
          if (k < steps - 1 && !predecessors(cand.pre, board, floor, cand.id, { id: cand.id, x: cand.to.x, y: cand.to.y }, true).length) continue;
          step = cand; break;
        }
      }
      if (!step) break;
      if (!step.uses) step.uses = usedBy(step.pre, board, step.id, step.d, step.result, elements);
      for (const u of step.uses) used.add(u);
      state = step.pre; count[step.id]++; last = { id: step.id, x: step.to.x, y: step.to.y };
      route.unshift({ id: step.id, d: step.d });
    }
    if (ids.some(id => count[id] < perBall) || route.length < steps) return null; // dead-ended walks are discarded: the target length is the point
    if (lostKind(elements, used)) return null;
    // Self-check: the reversed walk must solve the board from the starting position. Elements no step used are dropped first.
    const start = state.balls.map(b => ({ color: b.color, x: b.x, y: b.y }));
    const wallColor = [undefined, 'R', 'G'][Math.floor(Math.random() * 3)]; // cosmetic: blue (absent), red or green walls
    let draft = { id: 'generated', title: 'Random', ...(wallColor ? { wallColor } : {}), width: w, height: h, walls: wallList(walls), balls: start, goals, arrows: board.arrows.map(a => ({ ...a })), gates: board.gates.map(g => ({ id: g.id, x: g.x, y: g.y, active: state.gateActive[g.id] })), switches: board.switches.map(s => ({ id: s.id, x: s.x, y: s.y, controls: s.controls.slice() })), teleports: board.teleports.map(t => ({ id: t.id, color: t.color, x: t.x, y: t.y, active: state.teleportActive[t.id] })), tunnels: (board.tunnels || []).map(t => ({ a: { ...t.a }, b: { ...t.b } })), hexes: [] };
    draft = prune(draft, elements, used);
    let valid;
    try { valid = Core.validateBoard(draft); } catch { return null; }
    let replay = Core.createInitialState(valid);
    if (replay.balls.some(b => b.locked)) return null;
    const records = [];
    for (const m of route) {
      const r = Core.applyMove(replay, valid, m.id, m.d);
      if (r.kind !== 'ok') return null;
      replay = r.state; records.push(r.record);
    }
    if (!Core.isComplete(replay)) return null;
    return { board: draft, route: Core.formatSolution(records), moves: route.length };
  }

  // The walk's own route is only one valid route. With a solver the board is kept only if the solver proves a route optimal and that route
  // is at least `minMoves` long; the proven route is what the board carries.
  const pause = () => new Promise(resolve => setTimeout(resolve, 0)); // lets the page repaint ("Generating...") between heavy steps

  function replays(board, route) {
    try {
      const valid = Core.validateBoard(board);
      let state = Core.createInitialState(valid);
      const resolve = Core.createResolver();
      for (const t of Core.parseSolution(route)) {
        const m = Core.applyMove(state, valid, resolve(state, t), t.direction, t.choices);
        if (m.kind !== 'ok') return false;
        state = m.state;
      }
      return Core.isComplete(state);
    } catch { return false; }
  }

  /** One walk-built candidate of the given size (no solver involved), or null if none was found in 1000 attempts (very small boards) or before
   *  `until` (a Date.now() value). A profile that keeps failing (too many elements for the board) is replaced after 120 wall layouts. */
  function candidate(width, height, until = Infinity) {
    let profile = makeProfile(width, height); // drawn once per 120 attempts: boards that are hard to build must not be dropped in favour of plain ones, or the mechanic rates drift
    for (let attempts = 1; attempts <= 1000 && Date.now() < until; attempts++) {
      if (attempts % 120 === 0) profile = makeProfile(width, height);
      const result = attempt(width, height, profile);
      if (result) return { ...result, attempts };
    }
    return null;
  }

  /** Mechanics present on a board, e.g. ['arrows', 'gates'] (for statistics). */
  const kindsOf = board => [['arrows', 'arrows'], ['teleports', 'teleports'], ['tunnels', 'tunnels'], ['gates', 'gates']].filter(([k]) => (board[k] || []).length).map(([, name]) => name);

  /**
   * A random board. `width`/`height` omitted: the size is drawn like the catalog's (SIZES); given sizes below 3 x 3 resolve to null.
   * Without `solve`: the first walk-built candidate, carrying the walk's route (not necessarily shortest).
   * With `solve(code, {seconds}) -> Promise<solver result>` (the app passes KunSolver.solve): candidates are solved one after another until one has
   * a replay-verified OPTIMAL route of at least `minMoves` moves, or `seconds` (total, default 30) run out. Elements the optimal route does not use are
   * removed and the board re-solved once; the smaller board is kept when its optimum is unchanged. On timeout the best proven-optimal
   * candidate so far is returned (`short: true` if below `minMoves`), or {failed: true} if none was proven. Solver errors on a candidate skip it;
   * the same error on every candidate is reported as `solverError`.
   */
  async function generate({ width = null, height = null, solve = null, seconds = 30, minMoves = 12, perSolve = 5, now = () => Date.now() } = {}) {
    if (width == null || height == null) ({ width, height } = randomSize()); // one size per call, drawn like the catalog's (area 48-100, height >= 6)
    if (width < 3 || height < 3) return null;
    await pause();
    if (!solve) return candidate(width, height);
    const deadline = now() + seconds * 1000;
    let best = null, tried = 0, solverError = null, solved = 0;
    const run = async board => {
      const code = Codec.encodeBoard(Core.validateBoard(board));
      const r = await solve(code, { seconds: Math.min(perSolve, (deadline - now()) / 1000) });
      return r && r.hasSolution && r.status === 'OPTIMAL' && replays(board, r.solution) ? r : null;
    };
    while (now() < deadline - 300) {
      const cand = candidate(width, height, deadline);
      if (!cand) break; // time ran out (or the size is hopeless): best so far or a failure report below
      tried++;
      let r, board = cand.board;
      try {
        r = await run(board);
        solved++;
        if (r) {
          const used = routeUsage(board, r.solution);
          const elements = used ? elementsOf(Core.validateBoard(board)) : [];
          if (used && lostKind(elements, used)) { await pause(); continue; } // the optimal route ignores a whole mechanic: try another board
          const slim = used ? prune(board, elements, used) : board;
          if (JSON.stringify(slim) !== JSON.stringify(board) && now() < deadline - 300) {
            try { const r2 = await run(slim); if (r2 && r2.moves === r.moves) { board = slim; r = r2; } } catch { /* keep the unpruned board */ }
          }
        }
      } catch (e) { solverError = e; await pause(); continue; }
      solverError = null;
      if (r) {
        if (!best || r.moves > best.moves) best = { board: { ...board, solution: r.solution }, route: r.solution, moves: r.moves, tried };
        if (r.moves >= minMoves) return { ...best, tried };
      }
      await pause();
    }
    if (best) return { ...best, tried, short: true };
    return { failed: true, tried, solverError: solved === 0 ? solverError : null };
  }

  return { generate, candidate, kindsOf, predecessors, floorCells, randomSize };
})();
if (typeof module !== 'undefined') module.exports = Generator;
