'use strict';
// Random board generator: walls, balls, goals and (since 4.9.0) fixed arrows, teleports, tunnels and switch-controlled gates.
// Rotating arrows, switchable teleports and hexes are not generated yet.
// Strategy ("forward construction"): draw construction parameters once per request, build clumpy or partitioned-room walls,
// place the static elements, put the four balls on random cells and walk FORWARDS with random
// legal moves, every one simulated by the game engine itself (Core.applyMove, so no rule is re-implemented here). All balls dock at the end: the walk
// stops once a shared move quota is met, every ball has moved at least twice, every element has been used and every ball stands on a cell without an
// element; those cells become the goals (a ball never stops twice on one cell, so a goal is never one of its earlier stops). No ball is docked before
// the end, so balls can step aside and come back to serve as stoppers for each other. The walk prefers moves that end against another ball and moves
// that use an element no earlier move used (an element is "used" by a move if the same move ends differently without it: a counterfactual engine run).
// Once the quota is met a closing phase steers balls that are not on a possible goal towards one and leaves the others alone; if the walk gets no
// further it falls back to the last position where every ball was on a possible goal. Elements nothing uses are dropped. The walk itself is the route.
// Generator.generate({width, height, solve, seconds, minMoves, minDensity}) -> Promise<{board, route, moves, ...} | {failed} | null> (see generate()).   Requires engine.js (Core) and codec.js (Codec).
// (Until 4.10.0 the walk ran backwards from a solved board; the forward walk is about twice as fast per candidate and gives longer optimal routes.
// 4.10.0 docked each ball as soon as it had made its own quota of moves, which often left one ball alone among three frozen ones; since 4.11.0 all balls dock at the end.)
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

  // Randomly partition the board into rectangular regions, protect their doorways,
  // then add short bars for local stoppers. The ordinary floor must remain connected.
  function makeRoomWalls(w, h, config) {
    const walls = new Set(), keep = new Set(), rooms = [{ x1: 1, y1: 1, x2: w, y2: h }];
    const splits = config.splits, openings = new Set();
    for (let i = 0; i < splits; i++) {
      const choices = [];
      for (const r of rooms) {
        for (let x = r.x1 + 2; x <= r.x2 - 2; x++) if (r.y2 > r.y1) choices.push({ r, v: true, at: x });
        for (let y = r.y1 + 2; y <= r.y2 - 2; y++) if (r.x2 > r.x1) choices.push({ r, v: false, at: y });
      }
      if (!choices.length) break;
      const { r, v, at } = pick(choices), lo = v ? r.y1 : r.x1, hi = v ? r.y2 : r.x2;
      const holes = new Set([lo + rnd(hi - lo + 1)]);
      if (hi - lo >= 3 && Math.random() < config.secondOpening) holes.add(lo + rnd(hi - lo + 1));
      for (let p = lo; p <= hi; p++) {
        const x = v ? at : p, y = v ? p : at, k = key(x, y);
        if (holes.has(p) || keep.has(k)) {
          keep.add(k); openings.add(k);
          // Protect the cells on either side of a doorway from later wall bars.
          keep.add(key(x + (v ? 1 : 0), y + (v ? 0 : 1)));
          keep.add(key(x - (v ? 1 : 0), y - (v ? 0 : 1)));
        } else walls.add(k);
      }
      rooms.splice(rooms.indexOf(r), 1);
      if (v) rooms.push({ ...r, x2: at - 1 }, { ...r, x1: at + 1 });
      else rooms.push({ ...r, y2: at - 1 }, { ...r, y1: at + 1 });
    }
    const target = Math.round((0.24 + Math.random() * 0.19) * w * h);
    for (let guard = 0; walls.size < target && guard < 200; guard++) {
      let x = 1 + rnd(w), y = 1 + rnd(h);
      const d = pick(DIRS), length = 1 + rnd(4);
      for (let i = 0; i < length && walls.size < target; i++, x += DX[d], y += DY[d]) {
        if (x < 1 || x > w || y < 1 || y > h || keep.has(key(x, y))) break;
        walls.add(key(x, y));
      }
    }
    walls.partitionOpenings = openings;
    return walls;
  }

  // Tuned mixture (see GENERATOR.md). Draw the family and parameter distribution
  // once per request, rather than letting fast-to-build styles crowd out others.
  // Each construction walk draws one integer quota from its selected range.
  const QUOTA_RANGES = { Q2: [16, 28], Q4: [20, 32], Q5: [24, 40], Q6: [32, 48] };
  function constructionProfile(w, h, wallStyle) {
    // Preserve the original shorter walk on explicitly requested small/flat boards.
    if (w < 6 || h < 6 || w * h < 48) return { style: 'clumps', range: null, gateMode: 'G1' };
    const style = wallStyle === 'clumps' || wallStyle === 'rooms' ? wallStyle : Math.random() < 0.7 ? 'rooms' : 'clumps';
    const quota = weighted(style === 'rooms' ? { Q2: 15, Q4: 45, Q6: 40 } : { Q4: 20, Q5: 55, Q6: 25 });
    const range = QUOTA_RANGES[quota];
    if (style === 'clumps') return { style, range, gateMode: 'G1' };
    return { style, range, gateMode: weighted({ G1: 60, G3: 15, G5: 25 }),
      secondOpening: Number(weighted({ '0.3': 30, '0.6': 70 })), splits: Number(weighted({ 1: 30, 2: 45, 3: 25 })) };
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
  const MOVES_PER_BALL = [4, 7], MIN_MOVES = 2, STOPPER_BIAS = 8; // the shared move quota is one draw from this range per ball; moves every ball makes at least; weight of a move that ends against another ball

  /** Static elements on distinct free floor cells (a profile that does not fit is cut down). Goals and balls come later on cells without elements. */
  function place(w, h, walls, floor, profile, config) {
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
      // Place whole teleport families or none, never an unpaired endpoint.
      if (floor.length - taken.size - members.length < 3 * BALLS + 2) continue;
      const cells = [];
      for (const e of members) {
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
        const doors = apart.filter(door);
        // G3/G5 prefer protected openings in partition walls; ordinary doorway
        // placement is the fallback (and the only strategy for clumpy walls).
        const preferred = config.gateMode === 'G1' ? [] : apart.filter(c => walls.partitionOpenings?.has(key(c.x, c.y)));
        const c = grab(preferred.length && Math.random() < 0.85 ? preferred : Math.random() < 0.7 && doors.length ? doors : apart);
        const id = `G${out.gates.length + 1}`; ids.push(id);
        out.gates.push({ id, x: c.x, y: c.y, active: Math.random() < 0.5 });
      }
      if (!ids.length) continue;
      // G5 sometimes makes a same-phase multi-gate group alternate instead.
      // Mixed groups already drawn naturally are left unchanged.
      const groupGates = out.gates.filter(g => ids.includes(g.id));
      if (config.gateMode === 'G5' && ids.length >= 2 && Math.random() < 0.5 && groupGates.every(g => g.active === groupGates[0].active)) {
        groupGates.at(-1).active = !groupGates[0].active;
      }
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

  const endOf = (result, id) => { const b = result.state.balls.find(o => o.id === id); return `${b.x},${b.y}`; }; // where the ball ended (not whether it docked: the goals of a variant board may differ)

  /** Keys of the elements the move (ball `id`, direction `d`, from state `pre`, giving `result`) uses: running the same move without the element ends elsewhere. */
  function usedBy(pre, board, id, d, result, elements) {
    const used = new Set(), expected = endOf(result, id);
    for (const el of elements) {
      for (const v of el.alt(pre, board)) {
        const r = move(v.pre, v.board, id, d);
        if (r.kind !== 'ok' || endOf(r, id) !== expected) { used.add(v.mark || el.mark); if (!v.mark) break; }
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

  // One wall layout, several tries at elements, starting cells and walks.
  function attempt(w, h, profile, until, config) {
    const walls = config.style === 'rooms' ? makeRoomWalls(w, h, config) : makeWalls(w, h), floor = floorCells(w, h, walls);
    if (floor.length < 3 * BALLS + 4 || !connected(floor, walls)) return null;
    for (let tries = 0; tries < 12 && Date.now() < until; tries++) { const result = walk(w, h, walls, floor, profile, until, config); if (result) return result; }
    return null;
  }

  /**
   * Forward construction. The balls start on random cells; the walk makes random forward moves (always legal, judged by the engine) and ends, once a shared
   * move quota is met, when every ball stands on a cell without an element and every element has been used (every ball has made at least MIN_MOVES moves).
   * Those cells become the goals: all balls dock at the end, and a ball never stops twice on one cell, so no goal is an earlier stop of its ball. Moves are
   * weighted towards ending against another ball (counterfactual engine run without that ball) and towards using a not-yet-used element; after the quota a
   * closing phase steers balls that are not on a possible goal towards one. If the walk gets stuck or hits the cap it falls back to the last position where
   * every ball was on a possible goal. The walk itself is the route.
   */
  function walk(w, h, walls, floor, profile, until, config) {
    const n = BALLS, placed = place(w, h, walls, floor, profile, config);
    const free = shuffled(floor.filter(c => !placed.taken.has(key(c.x, c.y))));
    if (free.length < 2 * n) return null;
    const colors = shuffled(COLORS).slice(0, n), starts = free.slice(0, n), dummy = free.slice(n, 2 * n); // dummy goals only make the board valid; the real goals appear as balls dock
    const features = { arrows: placed.arrows, gates: placed.gates, switches: placed.switches, teleports: placed.teleports, tunnels: placed.tunnels, hexes: [] };
    const valid = Core.validateBoard({ width: w, height: h, walls: wallList(walls), balls: colors.map((color, i) => ({ color, ...starts[i] })), goals: colors.map((color, i) => ({ color, ...dummy[i] })), ...features });
    const elements = elementsOf(valid), required = elements.flatMap(el => el.keys), used = new Set();
    const switchCells = new Set(valid.switches.map(sw => key(sw.x, sw.y))), openings = new Set((placed.tunnels || []).flatMap(t => [t.a, t.b].map(o => key(o.x, o.y))));
    let board = { ...valid, goals: [] }, state = Core.createInitialState(valid);
    const ids = state.balls.map(b => b.id), stops = Object.fromEntries(state.balls.map(b => [b.id, new Set([key(b.x, b.y)])]));
    const made = Object.fromEntries(ids.map(id => [id, 0])), route = [], cap = 70;
    let total = 0; // one shared quota; use the old four-draw distribution on small boards
    if (config.range) total = config.range[0] + rnd(config.range[1] - config.range[0] + 1);
    else for (let i = 0; i < n; i++) total += MOVES_PER_BALL[0] + rnd(MOVES_PER_BALL[1] - MOVES_PER_BALL[0] + 1);
    // Goals never sit on cells with elements. A ball never stops twice on one cell, so a clean cell is also one the ball has not stopped on before (the real game would have docked it there).
    const clean = b => !placed.taken.has(key(b.x, b.y)) && !openings.has(key(b.x, b.y));
    const quotaMet = () => route.length >= total && state.balls.every(b => made[b.id] >= MIN_MOVES);
    let snap = null, finished = false; // snap: the last position that could be the final one (the fallback when the walk gets no further)
    for (let k = 0; k < cap && Date.now() < until; k++) {
      if (quotaMet() && state.balls.every(clean)) { // every ball stands on a possible goal
        snap = { len: route.length, state, used: new Set(used) };
        if (!required.some(r => !used.has(r)) || k >= cap - 15) { finished = true; break; } // otherwise keep walking until every element has been used (or the cap is near)
      }
      let cands = [];
      for (const ball of state.balls) {
        for (const d of DIRS) {
          const r = move(state, board, ball.id, d);
          if (r.kind !== 'ok') continue;
          const e = r.state.balls.find(b => b.id === ball.id);
          if (stops[ball.id].has(key(e.x, e.y))) continue; // a ball never stops twice on one cell
          cands.push({ id: ball.id, d, result: r, end: e });
        }
      }
      if (!cands.length) break;
      const young = cands.filter(c => made[c.id] < MIN_MOVES); // every ball makes at least MIN_MOVES moves before the others carry on
      if (young.length) cands = young;
      const unused = required.filter(r => !used.has(r));
      const weights = cands.map(c => {
        let stoppers = 0;
        for (const o of state.balls) if (o.id !== c.id) { // would the move end elsewhere without ball o?
          const alone = move({ ...state, balls: state.balls.filter(b => b.id !== o.id) }, board, c.id, c.d);
          if (alone.kind !== 'ok' || endOf(alone, c.id) !== `${c.end.x},${c.end.y}`) stoppers++;
        }
        c.stoppers = stoppers;
        c.uses = unused.length ? usedBy(state, board, c.id, c.d, c.result, elements) : new Set();
        const fresh = [...c.uses].filter(u => !used.has(u)).length;
        return 1 + STOPPER_BIAS * stoppers + 8 * fresh + (switchCells.has(key(c.end.x, c.end.y)) && unused.some(u => u[0] === 'P') ? 3 : 0);
      });
      if (quotaMet()) cands.forEach((c, i) => { weights[i] *= clean(state.balls.find(o => o.id === c.id)) ? 0.2 : clean(c.end) ? 10 : 1; }); // closing phase: leave balls on possible goals alone, steer the others onto one
      let r = Math.random() * weights.reduce((a, b) => a + b, 0), at = weights.findIndex(v => (r -= v) < 0);
      const step = cands[at < 0 ? cands.length - 1 : at];
      for (const u of step.uses) used.add(u); // (only computed while something is unused; afterwards there is nothing left to learn)
      state = step.result.state; route.push({ id: step.id, d: step.d });
      stops[step.id].add(key(step.end.x, step.end.y)); made[step.id]++;
    }
    if (!finished && snap) { route.length = snap.len; state = snap.state; used.clear(); for (const u of snap.used) used.add(u); finished = true; } // fall back to the last viable final position
    if (!finished) return null;
    const goals = state.balls.map(b => ({ color: b.color, x: b.x, y: b.y })); // every ball docks where it ends
    if (lostKind(elements, used)) return null;
    const start = valid.balls.map(b => ({ color: b.color, x: b.x, y: b.y }));
    const wallColor = [undefined, 'R', 'G'][Math.floor(Math.random() * 3)];
    let draft = { id: 'generated', title: 'Random', ...(wallColor ? { wallColor } : {}), width: w, height: h, walls: wallList(walls), balls: start, goals, arrows: valid.arrows.map(a => ({ ...a })), gates: valid.gates.map(g => ({ id: g.id, x: g.x, y: g.y, active: g.active })), switches: valid.switches.map(sw => ({ id: sw.id, x: sw.x, y: sw.y, controls: sw.controls.slice() })), teleports: valid.teleports.map(t => ({ id: t.id, color: t.color, x: t.x, y: t.y, active: t.active })), tunnels: (valid.tunnels || []).map(t => ({ a: { ...t.a }, b: { ...t.b } })), hexes: [] };
    draft = prune(draft, elements, used);
    let final;
    try { final = Core.validateBoard(draft); } catch { return null; }
    let replay = Core.createInitialState(final);
    if (replay.balls.some(b => b.locked)) return null;
    const records = [];
    for (const m of route) {
      const r = Core.applyMove(replay, final, m.id, m.d);
      if (r.kind !== 'ok') return null;
      replay = r.state; records.push(r.record);
    }
    if (!Core.isComplete(replay)) return null;
    return { board: draft, route: Core.formatSolution(records), moves: route.length };
  }

  // The walk's own route is only one valid route. With a solver the board is kept only if the solver proves a route optimal and that route
  // is at least `minMoves` long; the proven route is what the board carries.
  /** The board with canonical ids (G1.., S1.., T1.. in cell order, as a K4 round trip gives them): placement order and pruning leave shuffled ids and gaps. */
  const canonical = board => {
    const { id, title, wallColor } = board, again = Codec.decodeBoard(Codec.encodeBoard(Core.validateBoard(board)));
    return { ...again, id, title, ...(wallColor ? { wallColor } : {}) };
  };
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
  function candidate(width, height, until = Infinity, wallStyle = null, config = constructionProfile(width, height, wallStyle)) {
    let profile = makeProfile(width, height); // drawn once per 120 attempts: boards that are hard to build must not be dropped in favour of plain ones, or the mechanic rates drift
    for (let attempts = 1; attempts <= 1000 && Date.now() < until; attempts++) {
      if (attempts % 120 === 0) profile = makeProfile(width, height);
      const result = attempt(width, height, profile, until, config);
      if (result) return { ...result, attempts, wallStyle: config.style };
    }
    return null;
  }

  /** Mechanics present on a board, e.g. ['arrows', 'gates'] (for statistics). */
  const kindsOf = board => [['arrows', 'arrows'], ['teleports', 'teleports'], ['tunnels', 'tunnels'], ['gates', 'gates']].filter(([k]) => (board[k] || []).length).map(([, name]) => name);

  /** Replay features for generated boards (four distinct colors, static arrows/teleports, no hexes).
   * Relax each ball to arbitrary stops along its engine traces, with open gates and no other balls.
   * The gap to OPT includes stop feasibility, switches and ball interactions, not just cooperation.
   */
  function difficulty(board, route, exactDensity = null) {
    const b = Core.validateBoard(board), initial = Core.createInitialState(b), relaxed = { ...b, goals: [] };
    const gateActive = Object.fromEntries(b.gates.map(g => [g.id, false]));
    let lower = 0;
    for (const ball of initial.balls) {
      const goal = b.goals.find(g => g.color === ball.color), target = key(goal.x, goal.y);
      const queue = [ball], dist = new Map([[key(ball.x, ball.y), 0]]);
      for (let i = 0; i < queue.length && !dist.has(target); i++) {
        const p = queue[i], n = dist.get(key(p.x, p.y)) + 1;
        for (const d of DIRS) {
          const r = move({ ...initial, balls: [{ ...ball, x: p.x, y: p.y, locked: false }], gateActive }, relaxed, ball.id, d);
          for (const q of (r.path || []).slice(1)) {
            const k = key(q.x, q.y);
            if (!dist.has(k)) { dist.set(k, n); queue.push(q); }
          }
        }
      }
      if (!dist.has(target)) throw Error('Generated goal unreachable in relaxation');
      lower += dist.get(target);
    }
    const tokens = Core.parseSolution(route), resolve = Core.createResolver(), M = tokens.length;
    let state = initial, legal = 0, mobile = 0, groups = 0, last = null;
    const signature = s => s.balls.map(p => key(p.x, p.y)).join(';') + '|' + Object.values(s.gateActive).map(Number).join('');
    for (const t of tokens) {
      const id = resolve(state, t), actual = move(state, b, id, t.direction);
      if (actual.kind !== 'ok') throw Error('Difficulty route does not replay');
      const next = new Set();
      for (const p of state.balls) if (!p.locked) for (const d of DIRS) {
        const r = move(state, b, p.id, d);
        if (r.kind === 'ok') next.add(signature(r.state));
      }
      legal += next.size;
      const alone = move({ ...state, balls: state.balls.filter(p => p.id === id || p.locked) }, b, id, t.direction);
      if (alone.kind !== 'ok' || endOf(alone, id) !== endOf(actual, id)) mobile++;
      if (id !== last) groups++;
      last = id; state = actual.state;
    }
    if (!Core.isComplete(state) || !M || lower > M) throw Error('Invalid generated difficulty route');
    const interaction = (M - lower) / M, mobileDensity = mobile / M, meanLegal = legal / M, groupDensity = groups / M;
    // Compatibility estimate fitted on 157 standard-sized four-ball, nonrotating catalog puzzles.
    // The exact optimal-route graph value, when available, always takes precedence.
    const estimated = Math.max(0, 0.698 + 0.144 * meanLegal + 0.384 * mobileDensity + 0.287 * interaction + 0.443 * groupDensity);
    const exact = Number.isFinite(exactDensity) && exactDensity >= 0;
    const density = exact ? exactDensity : estimated;
    return { density, exact, estimated, relaxed: lower, interaction, mobileDensity, meanLegal, groups, groupDensity,
      score: density * Math.sqrt(M) };
  }

  /**
   * A random board. `width`/`height` omitted: the size is drawn like the catalog's (SIZES); given sizes below 3 x 3 resolve to null.
   * Without `solve`: the first walk-built candidate, carrying the walk's route (not necessarily shortest).
   * With `solve(code, {seconds}) -> Promise<solver result>` (the app passes KunSolver.solve): candidates are solved one after another until one has
   * a replay-verified OPTIMAL route meeting the minimum length and decision-density targets, or the time budget runs out. Rank by density * sqrt(moves)
   * with a small interaction preference. Re-solve after pruning and keep the better candidate. If the target is missed, return the best certified fallback
   * (short: true). Group optimization is enabled throughout; retry on the selected board if its minimum group count was not certified.
   * If no board is certified, return {failed: true}; report solverError when every solve throws.
   */
  async function generate({ width = null, height = null, solve = null, seconds = 4.5, minMoves = 12, minDensity = 2, perSolve = 1, now = () => Date.now(), wallStyle = null } = {}) {
    if (width == null || height == null) ({ width, height } = randomSize()); // one size per call, drawn like the catalog's (area 48-100, height >= 6)
    if (width < 3 || height < 3) return null;
    // Keep one construction profile for all candidate attempts of this request.
    const config = constructionProfile(width, height, wallStyle);
    wallStyle = config.style;
    await pause();
    if (!solve) { const c = candidate(width, height, Infinity, wallStyle, config); return c && { ...c, board: canonical(c.board) }; }
    const deadline = now() + seconds * 1000;
    const searchDeadline = deadline - Math.min(900, seconds * 1000 / 4);
    let best = null, tried = 0, solverError = null, solved = 0;
    const run = async (board, final = false) => {
      const code = Codec.encodeBoard(Core.validateBoard(board));
      const remaining = ((final ? deadline : searchDeadline) - now()) / 1000;
      if (remaining <= 0.05) return null; // solver interprets zero seconds as unlimited
      const r = await solve(code, { seconds: final ? remaining : Math.min(perSolve, remaining), difficulty: true });
      return r && r.hasSolution && r.status === 'OPTIMAL' && replays(board, r.solution) && Core.parseSolution(r.solution).length === r.moves ? r : null;
    };
    // Be conservative when the old bundle or a capped graph supplies only an estimate.
    const effectiveDensity = c => c.metrics.density - (c.metrics.exact ? 0 : 0.12);
    const qualifies = c => !c.groupUncertified && c.moves >= minMoves && effectiveDensity(c) >= minDensity;
    // Below the density target, penalize low-density traversal instead of letting
    // sheer length win the fallback ranking. Above target use the balanced score.
    const rank = c => {
      const d = Math.max(0, effectiveDensity(c)), penalty = minDensity > 0 ? Math.min(1, d / minDensity) ** 2 : 1;
      return (d + 0.20 * c.metrics.interaction + 0.20 * c.metrics.mobileDensity) * Math.sqrt(c.moves) * penalty;
    };
    const better = (a, b) => !b || (qualifies(a) !== qualifies(b) ? qualifies(a) :
      (a.moves >= minMoves) !== (b.moves >= minMoves) ? a.moves >= minMoves :
      a.groupUncertified !== b.groupUncertified ? !a.groupUncertified : rank(a) > rank(b));
    const assess = (board, r) => {
      const used = routeUsage(board, r.solution), elements = elementsOf(Core.validateBoard(board));
      if (!used || lostKind(elements, used)) return null;
      return { board, route: r.solution, moves: r.moves, metrics: difficulty(board, r.solution, r.decisionDensity),
        groupsOptimal: r.groupsOptimal === true, groupUncertified: r.groupsOptimal === false, used, elements };
    };
    while (now() < searchDeadline - 150) {
      const cand = candidate(width, height, Date.now() + Math.max(0, searchDeadline - now() - 100), wallStyle, config);
      if (!cand) break;
      tried++;
      // Construction length is an upper bound on OPT, but not on difficulty.
      if (best && best.moves >= minMoves && cand.moves < minMoves) { await pause(); continue; }
      try {
        const r = await run(cand.board); solved++;
        let c = r && assess(cand.board, r);
        if (!c || !better(c, best)) { await pause(); continue; }
        const slim = prune(c.board, c.elements, c.used);
        if (JSON.stringify(slim) !== JSON.stringify(c.board) && now() < searchDeadline - 150) {
          try {
            const r2 = await run(slim), c2 = r2 && assess(slim, r2);
            if (c2 && !better(c, c2)) c = c2;
          } catch { /* keep the verified unpruned board */ }
        }
        best = c; solverError = null;
        // Accept the first qualifying candidate after the normal pruning check.
        // Interaction preferences still rank fallback candidates, but never delay acceptance.
        if (qualifies(best)) break;
      } catch (e) { solverError = e; }
      await pause();
    }
    if (best) {
      best.board = canonical(best.board);
      // A full graph certifies minimum groups too. Older bundles and capped graph
      // passes may only return a move-optimal route; retry with remaining time.
      if (!best.groupsOptimal || !best.metrics.exact) try {
        const r = await run(best.board, true), c = r && assess(best.board, r);
        if (c && c.moves === best.moves && c.metrics.groups <= best.metrics.groups) best = c;
      } catch { /* retain the certified move-optimal route */ }
      const { board, route, moves, metrics, groupsOptimal } = best;
      return { board: { ...board, solution: route, optimal: true }, route, moves, metrics, groupsOptimal, tried, wallStyle,
        ...(!qualifies(best) ? { short: true } : {}) };
    }
    return { failed: true, tried, wallStyle, solverError: solved === 0 ? solverError : null };
  }

  return { generate, candidate, kindsOf, randomSize, routeUsage, elementsOf, difficulty };
})();
if (typeof module !== 'undefined') module.exports = Generator;
