
(function () {
  "use strict";

  const defaults = Object.freeze({
    width: 5, height: 5, seats: Object.freeze(["C2", "B3", "D3", "C4"])
  });
  const directions = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
  const directionNames = Object.keys(directions);
  const opposite = { N: "S", E: "W", S: "N", W: "E" };

  function cellAt(x, y) {
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 ||
        x === Number.MAX_SAFE_INTEGER || y === Number.MAX_SAFE_INTEGER) return null;
    let column = "";
    for (let i = x + 1; i > 0; i = Math.floor((i - 1) / 26))
      column = String.fromCharCode(65 + (i - 1) % 26) + column;
    return column + (y + 1);
  }

  function coordinates(cell) {
    if (typeof cell !== "string") return null;
    const match = /^([A-Z]+)([1-9][0-9]*)$/.exec(cell);
    if (!match) return null;
    let column = 0;
    for (const letter of match[1]) column = 26 * column + letter.charCodeAt(0) - 64;
    const row = Number(match[2]);
    return Number.isSafeInteger(column) && Number.isSafeInteger(row) ? { x: column - 1, y: row - 1 } : null;
  }

  function layout(level) {
    return {
      width: level.width ?? defaults.width, height: level.height ?? defaults.height,
      seats: (level.seats ?? defaults.seats).slice()
    };
  }

  function startingTileIssue(level) {
    const {width, height, seats} = layout(level);
    const layers = {
      flag:seats, penguin:level.penguins, rock:level.rocks, snow:level.snow,
      switch:[level.plate], gate:[level.gate], crack:level.cracks, gust:[level.wind?.cell],
      crate:[level.crate], shoal:level.shoals, tunnel:level.tunnels, grooves:Object.keys(level.ridges || {})
    };
    const occupied = new Map();
    for (const [kind, squares] of Object.entries(layers)) {
      for (const square of squares || []) {
        if (square == null) continue;
        const point = coordinates(square);
        if (!point || point.x >= width || point.y >= height) return square + " is outside the board.";
        if (occupied.has(square)) return square + " starts with both " + occupied.get(square) + " and " + kind + ".";
        occupied.set(square,kind);
      }
    }
    return null;
  }

  const grids = new Map();
  function gridFor(width, height) {
    const key = width + "x" + height;
    if (grids.has(key)) return grids.get(key);
    const runs = new Map();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const paths = {};
        for (const [direction, [dx, dy]] of Object.entries(directions)) {
          const path = [];
          for (let col = x + dx, row = y + dy;
            col >= 0 && col < width && row >= 0 && row < height; col += dx, row += dy)
            path.push(cellAt(col, row));
          paths[direction] = path;
        }
        runs.set(cellAt(x, y), paths);
      }
    }
    grids.set(key, runs);
    return runs;
  }

  const boards = new WeakMap();
  function sameCells(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function sameRidges(a, b) {
    if (!a || !b) return a === b;
    const cells = Object.keys(a);
    return cells.length === Object.keys(b).length && cells.every(cell => a[cell] === b[cell]);
  }

  function separation(a, b, width) {
    return Math.abs(a % width - b % width) + Math.abs(Math.floor(a / width) - Math.floor(b / width));
  }

  function boardFor(level) {
    if (!level || !Array.isArray(level.rocks)) return null;
    const width = level.width ?? defaults.width, height = level.height ?? defaults.height;
    const seats = level.seats ?? defaults.seats;
    const rocks = level.rocks, snow = level.snow ?? [];
    const cracks = level.cracks ?? [], plate = level.plate ?? null, gate = level.gate ?? null;
    if (!Array.isArray(seats) || !Array.isArray(snow) || !Array.isArray(cracks) ||
        (plate === null) !== (gate === null)) return null;
    const wind = level.wind ?? null, crate = level.crate ?? null;
    const mirror = level.mirror === true, shoals = level.shoals ?? [], startTide = level.startTide ?? null;
    const tunnels = level.tunnels ?? null, rope = level.rope ?? null, ridges = level.ridges ?? null;
    const familyCount = Number(tunnels !== null) + Number(rope !== null) + Number(ridges !== null);
    if (!Array.isArray(shoals) || (mirror && (!Array.isArray(level.penguins) || level.penguins.length < 2)) ||
        (shoals.length ? !["high","low"].includes(startTide) : startTide !== null) ||
        ((shoals.length || mirror) && (wind || crate || gate || cracks.length || (shoals.length && mirror)))) return null;
    if ((wind && !directionNames.includes(wind.dir)) ||
        ((wind || crate) && (gate || cracks.length || (wind && crate)))) return null;
    if (familyCount > 1 || (familyCount && (wind || crate || gate || cracks.length || mirror || shoals.length))) return null;
    if (tunnels !== null && (!Array.isArray(tunnels) || tunnels.length !== 2 || tunnels[0] === tunnels[1])) return null;
    if (rope !== null && (!Number.isSafeInteger(rope) || rope < 1 || !Array.isArray(level.penguins) || level.penguins.length < 2)) return null;
    if (ridges !== null && (typeof ridges !== "object" || Array.isArray(ridges) || !Object.keys(ridges).length)) return null;
    const cached = boards.get(level);
    if (cached && width === cached.width && height === cached.height &&
        (wind?.cell ?? null) === cached.windCell && (wind?.dir ?? null) === cached.windDir &&
        mirror === cached.mirror && startTide === cached.startTide && sameCells(shoals, cached.shoals) &&
        rope === cached.rope && (tunnels ? cached.tunnels && sameCells(tunnels, cached.tunnels) : !cached.tunnels) &&
        sameRidges(ridges, cached.ridges) &&
        crate === cached.crate && plate === cached.plate && gate === cached.gate && sameCells(cracks, cached.cracks) &&
        sameCells(seats, cached.seats) && sameCells(rocks, cached.rocks) && sameCells(snow, cached.snow))
      return cached;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
        seats.length === 0 || new Set(seats).size !== seats.length) return null;
    const runs = gridFor(width, height);
    if (![...seats, ...rocks, ...snow, ...cracks].every(p => runs.has(p)) ||
        new Set(cracks).size !== cracks.length || cracks.some(p => rocks.includes(p)) ||
        (gate !== null && (!runs.has(plate) || !runs.has(gate) || gate === plate ||
          rocks.includes(plate) || rocks.includes(gate)))) return null;
    if (wind && (!runs.has(wind.cell) || rocks.includes(wind.cell) || snow.includes(wind.cell))) return null;
    if (crate !== null && (!runs.has(crate) || rocks.includes(crate) || level.penguins?.includes(crate))) return null;
    if (new Set(shoals).size !== shoals.length ||
        shoals.some(p => !runs.has(p) || rocks.includes(p) || snow.includes(p) || seats.includes(p))) return null;
    if (tunnels && tunnels.some(cell => !runs.has(cell) || rocks.includes(cell) || snow.includes(cell))) return null;
    if (ridges && Object.entries(ridges).some(([cell, axis]) =>
      !runs.has(cell) || rocks.includes(cell) || snow.includes(cell) || (axis !== "H" && axis !== "V"))) return null;
    const board = {
      width, height, mirror, shoals: shoals.slice(), startTide, seats: seats.slice(), rocks: rocks.slice(), snow: snow.slice(), runs,
      tunnels: tunnels && tunnels.slice(), rope, ridges: ridges && {...ridges},
      windCell: wind?.cell ?? null, windDir: wind?.dir ?? null, crate, plate, gate, cracks: cracks.slice(), fragile: new Set(cracks),
      targets: new Set(seats), barriers: new Set(rocks), powder: new Set(snow), searches: new Map()
    };
    board.terrain = familyCount || mirror || shoals.length || gate !== null || cracks.length || wind || crate ? terrainFor(board) : null;
    board.blockedTarget = seats.some(p => board.barriers.has(p));
    boards.set(level, board);
    return board;
  }

  // Existing boards retain their original array snapshots, including old saves.
  // Fragile boards persist both ordered penguins and the holes they left behind.
  function create(level) {
    const pieces = level.penguins.slice();
    if (level.shoals?.length) return {birds: pieces, broken: [], tide: level.startTide};
    if (level.crate != null) return {birds: pieces, broken: [], crate: level.crate};
    return level.cracks?.length ? {birds: pieces, broken: []} : pieces;
  }

  const intact = Object.freeze([]);
  const crateAt = snapshot => snapshot?.crate ?? null;
  const tideAt = snapshot => snapshot?.tide ?? null;
  const birds = snapshot => Array.isArray(snapshot) ? snapshot : snapshot?.birds;
  const broken = snapshot => Array.isArray(snapshot) ? intact : snapshot?.broken;

  function validPositions(level, board, snapshot) {
    const positions = birds(snapshot), holes = broken(snapshot);
    if (!board || !Array.isArray(positions) || positions.length !== (level.penguins?.length ?? board.seats.length) ||
        new Set(positions).size !== positions.length || !Array.isArray(holes) ||
        (!board.cracks.length && !board.crate && !board.shoals.length && !Array.isArray(snapshot)) || new Set(holes).size !== holes.length) return false;
    const phase = tideAt(snapshot);
    if (board.shoals.length ? (phase !== "high" && phase !== "low") : phase !== null) return false;
    const crate = crateAt(snapshot);
    if (board.crate ? (!board.runs.has(crate) || board.barriers.has(crate) || positions.includes(crate)) : crate !== null)
      return false;
    for (const cell of holes) if (!board.fragile.has(cell) || positions.includes(cell)) return false;
    for (const cell of positions) if (!board.runs.has(cell) || board.barriers.has(cell)) return false;
    if (board.rope && separation(board.terrain.index.get(positions[0]), board.terrain.index.get(positions[1]), board.width) > board.rope) return false;
    return true;
  }

  function joined(level, snapshot) {
    const board = boardFor(level);
    return validPositions(level, board, snapshot) ? birds(snapshot).filter(p => board.targets.has(p)).length : 0;
  }

  function full(board, positions) {
    return board.seats.every(p => positions.includes(p));
  }

  function isWon(level, positions) {
    const board = boardFor(level);
    return validPositions(level, board, positions) && full(board, birds(positions));
  }

  function destination(board, positions, from, direction) {
    let end = null;
    for (const cell of board.runs.get(from)[direction]) {
      if (board.barriers.has(cell) || positions.includes(cell)) break;
      end = cell;
      if (board.powder.has(cell)) break;
    }
    return end;
  }

  // Indexed slide paths are shared by input, history validation and the solver.
  function terrainFor(board) {
    const cells = [...board.runs.keys()];
    const index = new Map(cells.map((cell, i) => [cell, i]));
    const rays = cells.map(cell => directionNames.map(direction => {
      const path = [];
      for (const square of board.runs.get(cell)[direction]) {
        if (board.barriers.has(square)) break;
        path.push(index.get(square));
        const ridge = board.ridges?.[square];
        if (board.powder.has(square) || (ridge === "H" && (direction === "N" || direction === "S")) ||
            (ridge === "V" && (direction === "E" || direction === "W"))) break;
        if (square === board.windCell) {
          // Only entering the vane redirects a bird. From the vane it continues
          // in one fixed direction, so even an opposing gust cannot create a loop.
          for (const exit of board.runs.get(square)[board.windDir]) {
            if (board.barriers.has(exit)) break;
            path.push(index.get(exit));
            if (board.powder.has(exit)) break;
          }
          break;
        }
      }
      return path;
    }));
    // A box on snow can still be pushed beyond the snow. Use physical neighbours
    // rather than the remaining ice ray (which ends at the snow).
    const neighbours = (board.crate || board.mirror) && cells.map(cell => directionNames.map(direction => {
      const next = board.runs.get(cell)[direction][0];
      return next && !board.barriers.has(next) ? index.get(next) : -1;
    }));
    const wide = board.cracks.length > 30;
    const zero = wide ? 0n : 0;
    const crackBits = cells.map(() => zero);
    board.cracks.forEach((cell, i) => {
      crackBits[index.get(cell)] = wide ? 1n << BigInt(i) : 1 << i;
    });
    let tunnelRuns = null, exits = null;
    if (board.tunnels) {
      const [a, b] = board.tunnels.map(cell => index.get(cell));
      exits = new Map([[a,b], [b,a]]);
      tunnelRuns = cells.map(start => directionNames.map(direction => {
        let at = index.get(start);
        const seen = new Set(), steps = [];
        while (!seen.has(at)) {
          seen.add(at);
          const ahead = board.runs.get(cells[at])[direction][0];
          if (!ahead || board.barriers.has(ahead)) return {steps, loop:false};
          const entry = index.get(ahead);
          steps.push(entry);
          at = exits.get(entry) ?? entry;
          if (board.powder.has(cells[at])) return {steps, loop:false};
        }
        return {steps, loop:true};
      }));
    }
    return {
      width: board.width, rope: board.rope, exits, tunnelRuns,
      cells, index, rays, neighbours, pushTo: board.crate && neighbours, crackBits, zero, wide, cracks: board.cracks,
      mirror: board.mirror, snow: new Set([...board.powder].map(p => index.get(p))),
      shoals: board.shoals.length ? new Set(board.shoals.map(p => index.get(p))) : null,
      goals: board.seats.map(s => index.get(s)), plate: index.get(board.plate) ?? -1,
      gate: index.get(board.gate) ?? -1, distancesByCount: new Map()
    };
  }

  function tunnelSlide(terrain, pieces, from, dir, path, warps) {
    let end = from;
    let blocked = false;
    const ray = terrain.tunnelRuns[from][dir];
    for (const entry of ray.steps) {
      const exit = terrain.exits.get(entry);
      if ((entry !== from && pieces.includes(entry)) ||
          (exit !== undefined && exit !== from && pieces.includes(exit))) {
        blocked = true;
        break;
      }
      if (path) {
        path.push(terrain.cells[entry]);
        if (exit !== undefined) {
          if (warps) warps.push({from:terrain.cells[entry], to:terrain.cells[exit], pathIndex:path.length - 1});
          path.push(terrain.cells[exit]);
        }
      }
      end = exit ?? entry;
    }
    if (end === from || (ray.loop && !blocked)) return null;
    return {end, holes:terrain.zero, box:-1, high:false};
  }

  function maskFor(terrain, holes) {
    let mask = terrain.zero;
    for (const cell of holes) mask |= terrain.crackBits[terrain.index.get(cell)];
    return mask;
  }

  function indexed(terrain, snapshot) {
    return {
      pieces: birds(snapshot).map(cell => terrain.index.get(cell)),
      holes: maskFor(terrain, broken(snapshot)),
      box: terrain.index.get(crateAt(snapshot)) ?? -1,
      high: tideAt(snapshot) === "high"
    };
  }

  const reflected = {N:"N", E:"W", S:"S", W:"E"};
  const mirrorDirection = directionNames.map(name => directionNames.indexOf(reflected[name]));

  // Resolve both proposals before committing the tick. A follower can enter a
  // square its partner leaves on this tick, but they cannot cross or overlap.
  function mirrorSlide(terrain, pieces, primaryIndex, dir, primaryPath, partnerPath) {
    const partnerIndex = 1 - primaryIndex, otherDir = mirrorDirection[dir];
    const start = pieces[primaryIndex], partnerStart = pieces[partnerIndex];
    let a = start, b = partnerStart, movingA = true, movingB = !terrain.goals.includes(b);
    while (movingA || movingB) {
      let nextA = movingA ? terrain.neighbours[a][dir] : -1;
      let nextB = movingB ? terrain.neighbours[b][otherDir] : -1;
      // Any unlinked penguins remain stationary throughout this gesture.
      if (pieces.indexOf(nextA, 2) >= 0) nextA = -1;
      if (pieces.indexOf(nextB, 2) >= 0) nextB = -1;
      if (nextA >= 0 && nextB >= 0 && (nextA === nextB || (nextA === b && nextB === a))) break;
      if (nextA === b && nextB < 0) nextA = -1;
      if (nextB === a && nextA < 0) nextB = -1;
      // Moving only the partner is not a valid gesture for this primary.
      if (nextA < 0 && a === start) return null;
      if (nextA >= 0) {
        a = nextA;
        if (primaryPath) primaryPath.push(terrain.cells[a]);
      }
      if (nextB >= 0) {
        b = nextB;
        if (partnerPath) partnerPath.push(terrain.cells[b]);
      }
      movingA = nextA >= 0 && !terrain.snow.has(a);
      movingB = nextB >= 0 && !terrain.snow.has(b);
    }
    return a === start ? null : {end:a, partnerIndex, partnerEnd:b, holes:terrain.zero, box:-1, high:false};
  }

  function terrainSlide(terrain, pieces, holes, box, high, from, directionIndex, trace, partnerTrace, warps) {
    if (terrain.tunnelRuns) return tunnelSlide(terrain, pieces, from, directionIndex, trace, warps);
    const primaryIndex = terrain.mirror || terrain.rope ? pieces.indexOf(from) : -1;
    if (terrain.mirror && (primaryIndex === 0 || primaryIndex === 1))
      return mirrorSlide(terrain, pieces, primaryIndex, directionIndex, trace, partnerTrace);
    const ropeAnchor = terrain.rope && primaryIndex >= 0 && primaryIndex < 2 ? pieces[1 - primaryIndex] : -1;
    const gateShut = terrain.gate >= 0 && (from === terrain.plate || !pieces.includes(terrain.plate));
    let end = from;
    let changed = holes;
    for (const cell of terrain.rays[from][directionIndex]) {
      if ((gateShut && cell === terrain.gate) || (high && terrain.shoals.has(cell)) ||
          (holes & terrain.crackBits[cell]) ||
          (cell !== from && pieces.includes(cell))) break;
      if (ropeAnchor >= 0 && separation(cell, ropeAnchor, terrain.width) > terrain.rope) break;
      if (cell === box) {
        const next = terrain.pushTo[box][directionIndex];
        if (next >= 0 && !pieces.includes(next)) {
          end = cell;
          box = next;
          if (trace) trace.push(terrain.cells[cell]);
        }
        break;
      }
      // A cracked tile supports a resting penguin until it actually leaves.
      changed |= terrain.crackBits[end];
      end = cell;
      if (trace) trace.push(terrain.cells[cell]);
    }
    return end === from ? null : {end, holes: changed, box, high: terrain.shoals ? !high : false};
  }

  function changes(level, snapshot, from, direction, trace, partnerTrace, warps) {
    const board = boardFor(level);
    if (!validPositions(level, board, snapshot)) return null;
    const pieces = birds(snapshot), directionIndex = directionNames.indexOf(direction);
    if (!pieces.includes(from) || board.targets.has(from) || directionIndex < 0 || full(board, pieces)) return null;
    if (!board.terrain) {
      const end = destination(board, pieces, from, direction);
      if (!end) return null;
      if (trace) {
        for (const cell of board.runs.get(from)[direction]) {
          trace.push(cell);
          if (cell === end) break;
        }
      }
      return {end};
    }
    const t = board.terrain, state = indexed(t, snapshot);
    const m = terrainSlide(t, state.pieces, state.holes, state.box, state.high, t.index.get(from), directionIndex, trace, partnerTrace, warps);
    if (!m) return null;
    return {...m, end: t.cells[m.end], partnerEnd:t.cells[m.partnerEnd]};
  }

  function slide(level, snapshot, from, direction) {
    return changes(level, snapshot, from, direction)?.end ?? null;
  }

  function trace(level, snapshot, from, direction) {
    const cells = [];
    return changes(level, snapshot, from, direction, cells) ? cells : [];
  }

  function motion(level, snapshot, from, direction) {
    const path = [], otherPath = [], warps = [];
    const move = changes(level, snapshot, from, direction, path, otherPath, warps);
    if (!move) return [];
    const output = [{start:from,end:move.end,direction,path}];
    if (warps.length) output[0].warps = warps;
    if (otherPath.length) output.push({start:birds(snapshot)[move.partnerIndex],
      end:move.partnerEnd, direction:reflected[direction], path:otherPath});
    return output;
  }

  function advance(level, snapshot, from, direction) {
    const move = changes(level, snapshot, from, direction);
    if (!move) return null;
    const pieces = birds(snapshot).map(cell => cell === from ? move.end : cell);
    if (move.partnerIndex != null) pieces[move.partnerIndex] = move.partnerEnd;
    const t = boardFor(level).terrain;
    if (t?.shoals) return {birds:pieces, broken:[], tide:move.high ? "high" : "low"};
    if (t?.pushTo) return {birds: pieces, broken: [], crate: t.cells[move.box]};
    if (!t || !t.cracks.length) return pieces;
    const holes = t.cracks.filter(cell => Boolean(move.holes & t.crackBits[t.index.get(cell)]));
    return {birds: pieces, broken: holes};
  }

  function keyFunction(terrain, count) {
    const size = terrain.cells.length;
    const fields = count + (terrain.pushTo ? 1 : 0);
    if (!terrain.wide && Number.isSafeInteger(size ** fields * 2 ** (terrain.cracks.length + (terrain.shoals ? 1 : 0)))) {
      return (pieces, holes, box, high) => {
        let key = terrain.shoals ? Number(high) : terrain.pushTo ? box : holes;
        for (const p of pieces) key = key * size + p;
        return key;
      };
    }
    return (pieces, holes, box, high) => holes.toString() + ":" + box + ":" + Number(high) + ":" + pieces.join(",");
  }

  // The same piece positions with different holes can have entirely different
  // continuations. Find exact distances over the legal forward graph, then share
  // them across swipes, hints, retries and restored games on this board.
  function canonical(terrain, pieces) {
    if (!terrain.mirror && !terrain.rope) return pieces.slice().sort((a,b) => a-b);
    // Either linked bird can initiate a reflected swipe. Only the linked pair
    // are interchangeable; a third bird at either coordinate changes the puzzle.
    const [a,b] = pieces;
    return [Math.min(a,b), Math.max(a,b), ...pieces.slice(2).sort((a,b) => a-b)];
  }

  function movedPieces(pieces, index, move) {
    const next = pieces.slice();
    next[index] = move.end;
    if (move.partnerIndex != null) next[move.partnerIndex] = move.partnerEnd;
    return next;
  }

  function terrainDistances(terrain, state) {
    const keyOf = keyFunction(terrain, state.pieces.length);
    const first = canonical(terrain, state.pieces);
    const key = keyOf(first, state.holes, state.box, state.high);
    let distances = terrain.distancesByCount.get(first.length);
    if (!distances) {
      distances = new Map();
      terrain.distancesByCount.set(first.length, distances);
    }
    if (!distances.has(key)) {
      const nodes = [{pieces: first, holes: state.holes, box: state.box, high: state.high, key, parents: [], distance: -1}];
      const ids = new Map([[key, 0]]);
      const reverse = [];
      for (let cursor = 0; cursor < nodes.length; cursor++) {
        const node = nodes[cursor];
        if (terrain.goals.every(p => node.pieces.includes(p))) {
          node.distance = 0; reverse.push(cursor);
          continue;
        }
        for (let b = 0; b < node.pieces.length; b++) {
          const from = node.pieces[b];
          if (terrain.goals.includes(from)) continue;
          for (let d = 0; d < directionNames.length; d++) {
            const move = terrainSlide(terrain, node.pieces, node.holes, node.box, node.high, from, d);
            if (!move) continue;
            const next = canonical(terrain, movedPieces(node.pieces, b, move));
            const k = keyOf(next, move.holes, move.box, move.high);
            let id = ids.get(k);
            if (id === undefined) {
              id = nodes.length;
              ids.set(k, id);
              nodes.push({pieces: next, holes: move.holes, box: move.box, high: move.high, key: k, parents: [], distance: -1});
            }
            nodes[id].parents.push(cursor);
          }
        }
      }
      for (let head = 0; head < reverse.length; head++) {
        const node = nodes[reverse[head]];
        for (const id of node.parents) {
          if (nodes[id].distance >= 0) continue;
          nodes[id].distance = node.distance + 1;
          reverse.push(id);
        }
      }
      for (const node of nodes) distances.set(node.key, node.distance);
    }
    return {distance: distances.get(key), keyOf, distances};
  }

  function terrainHint(terrain, snapshot) {
    const state = indexed(terrain, snapshot);
    const {distance, keyOf, distances} = terrainDistances(terrain, state);
    if (distance <= 0) return null;
    for (let i = 0; i < state.pieces.length; i++) {
      const from = state.pieces[i];
      if (terrain.goals.includes(from)) continue;
      for (let d = 0; d < directionNames.length; d++) {
        const move = terrainSlide(terrain, state.pieces, state.holes, state.box, state.high, from, d);
        if (!move) continue;
        const pieces = canonical(terrain, movedPieces(state.pieces, i, move));
        if (distances.get(keyOf(pieces, move.holes, move.box, move.high)) === distance - 1)
          return {start: terrain.cells[from], end: terrain.cells[move.end], direction: directionNames[d]};
      }
    }
    return null;
  }

  function maskOf(search, cells) {
    let mask = search.zero;
    for (const cell of cells) mask |= search.bits.get(cell) ?? search.zero;
    return mask;
  }

  // Any surplus birds may occupy any remaining free squares in a winning layout.
  function seedGoals(queue, extras, start, count, mask) {
    if (count === 0) {
      queue.push(mask);
      return;
    }
    for (let i = start; i <= extras.length - count; i++)
      seedGoals(queue, extras, i + 1, count - 1, mask | extras[i]);
  }

  function hintSearch(level, board, positions) {
    // Initially joined birds remain immovable in every reachable snapshot. An
    // arbitrary snapshot only shares the fixed birds that are actually present.
    const fixed = board.seats.filter(p => level.penguins?.includes(p) && positions.includes(p));
    const key = positions.length + ":" + fixed.join(",");
    if (board.searches.has(key)) return board.searches.get(key);
    const barriers = new Set([...board.barriers, ...fixed]);
    const open = [...board.runs.keys()].filter(p => !barriers.has(p));
    // Compress out static blockers so most boards use fast native integer masks.
    // BigInt preserves all squares when the playable area exceeds 31 bits.
    const wide = open.length > 31;
    const zero = wide ? 0n : 0;
    const bits = new Map(open.map((p, i) => [p, wide ? 1n << BigInt(i) : 1 << i]));
    const moves = [];
    for (const end of open) {
      const landing = bits.get(end), paths = board.runs.get(end);
      for (const direction of directionNames) {
        const beyond = bits.get(paths[direction][0]) ?? zero;
        const blocker = board.powder.has(end) ? zero : beyond;
        let path = zero;
        for (const from of paths[opposite[direction]]) {
          if (barriers.has(from)) break;
          const takeoff = bits.get(from);
          path |= takeoff;
          if (!board.targets.has(from)) moves.push({ landing, takeoff, path, blocker });
          if (board.powder.has(from)) break;
        }
      }
    }
    const search = { bits, zero, moves, queue: [], cursor: 0, distances: new Map() };
    const surplus = positions.length - board.seats.length;
    const extras = surplus ? open.filter(p => !board.targets.has(p)).map(p => bits.get(p)) : [];
    seedGoals(search.queue, extras, 0, surplus, maskOf(search, board.seats));
    for (const goal of search.queue) search.distances.set(goal, 0);
    board.searches.set(key, search);
    return search;
  }

  // Reverse breadth-first search serves both reachability checks and hints.
  // All nodes in a layer have the same distance to a completed board.
  function distancesToGoal(search, current) {
    const { queue, distances, moves } = search;
    while (!distances.has(current) && search.cursor < queue.length) {
      const state = queue[search.cursor++];
      const previousDistance = distances.get(state) + 1;
      for (const { landing, takeoff, path, blocker } of moves) {
        if (!(state & landing) || (state & path) || (blocker && !(state & blocker))) continue;
        const previous = state ^ landing ^ takeoff;
        if (distances.has(previous)) continue;
        distances.set(previous, previousDistance);
        queue.push(previous);
      }
    }
    return distances;
  }

  function canFinish(level, snapshot) {
    const board = boardFor(level);
    if (!validPositions(level, board, snapshot)) return false;
    const positions = birds(snapshot);
    if (board.blockedTarget || positions.length < board.seats.length) return false;
    if (full(board, positions)) return true;
    if (board.terrain) return terrainDistances(board.terrain, indexed(board.terrain, snapshot)).distance >= 0;
    const search = hintSearch(level, board, positions), current = maskOf(search, positions);
    return distancesToGoal(search, current).has(current);
  }

  function findHint(level, snapshot) {
    const board = boardFor(level);
    if (!validPositions(level, board, snapshot)) return null;
    const positions = birds(snapshot);
    if (board.blockedTarget || positions.length < board.seats.length || full(board, positions)) return null;
    if (board.terrain) return terrainHint(board.terrain, snapshot);
    const search = hintSearch(level, board, positions), current = maskOf(search, positions);
    const distances = distancesToGoal(search, current);
    const distance = distances.get(current);
    if (distance === undefined) return null;
    for (const start of positions) {
      if (board.targets.has(start)) continue;
      for (const direction of directionNames) {
        const end = destination(board, positions, start, direction);
        if (end && distances.get(current ^ search.bits.get(start) ^ search.bits.get(end)) === distance - 1)
          return { start, direction, end };
      }
    }
    return null;
  }

  function validHistory(level, history) {
    if (!Array.isArray(history) || history.length === 0) return false;
    const board = boardFor(level);
    let previous = history[0];
    if (!validPositions(level, board, previous) || !Array.isArray(level.penguins) ||
        !sameCells(level.penguins, birds(previous)) || broken(previous).length ||
        crateAt(previous) !== board.crate || tideAt(previous) !== board.startTide) return false;
    for (let step = 1; step < history.length; step++) {
      const next = history[step];
      if (!validPositions(level, board, next)) return false;
      const oldPieces = birds(previous), newPieces = birds(next);
      const changes = oldPieces.map((p, i) => p !== newPieces[i] ? i : -1).filter(i => i >= 0);
      if (!changes.length || changes.length > (board.mirror ? 2 : 1)) return false;
      const match = changes.some(i => directionNames.some(direction => {
        const expected = advance(level, previous, oldPieces[i], direction);
        if (!expected || !sameCells(birds(expected), newPieces) || crateAt(expected) !== crateAt(next) ||
            tideAt(expected) !== tideAt(next)) return false;
        const expectedHoles = broken(expected), actualHoles = broken(next);
        return expectedHoles.length === actualHoles.length && actualHoles.every(cell => expectedHoles.includes(cell));
      }));
      if (!match) return false;
      previous = next;
    }
    return true;
  }

  const api = Object.freeze({ layout, startingTileIssue, cellAt, coordinates, create, birds, broken, crateAt, tideAt, motion, trace, slide, advance, isWon, joined, canFinish, findHint, validHistory });
  globalThis.HuddleEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();

