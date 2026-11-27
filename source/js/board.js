
(function () {
  "use strict";

(() => {
  "use strict";
  const terrain = {
    "plate-idle": "raised pressure switch",
    "plate-active": "pressed pressure switch",
    "gate-closed": "closed gate, passage blocked",
    "gate-open": "open gate",
    crack: "cracked ice",
    hole: "open water, impassable",
    "wind-n": "wind channel, north", "wind-e": "wind channel, east",
    "wind-s": "wind channel, south", "wind-w": "wind channel, west",
    crate: "movable cargo crate",
    "tunnel-mouth": "ice tunnel",
    "grain-h": "horizontal grooves, slide along or stop when crossing",
    "grain-v": "vertical grooves, slide along or stop when crossing",
    "shoal-high": "flooded shoal, blocks sliding",
    "shoal-low": "exposed sandbar, can be crossed"
  };
  function region(level) {
    if (level.revision === 20 && level.theme) return level.theme;
    if (level.tunnels?.length) return "grotto";
    if (level.rope) return "ropeway";
    if (level.ridges) return "timber";
    if (level.mirror) return "mirror";
    if (level.shoals?.length) return "tide";
    if (level.wind) return "wind";
    if (level.crate) return "harbor";
    if (level.plate && level.gate) return "aurora";
    if (level.cracks?.length) return "volcanic";
    return "morning";
  }
  function gateOpen(level, birds, crate) {
    return birds.includes(level.plate) || birds.includes(level.gate) || crate === level.gate;
  }
  function groundAt(level, square, birds, broken, crate, tide) {
    if (level.tunnels?.includes(square)) return "tunnel-mouth";
    if (level.ridges?.[square]) return "grain-" + level.ridges[square].toLowerCase();
    if (level.shoals?.includes(square)) return "shoal-" + (tide || level.startTide || "low");
    if (level.wind?.cell === square) return "wind-" + level.wind.dir.toLowerCase();
    if (square === level.plate) return birds.includes(level.plate) ? "plate-active" : "plate-idle";
    if (square === level.gate) return gateOpen(level,birds,crate) ? "gate-open" : "gate-closed";
    if (level.cracks?.includes(square)) return broken.includes(square) ? "hole" : "crack";
    return "";
  }
  function sprite(name) {
    const node = document.createElement("span");
    node.className = "region-feature";
    node.style.backgroundImage = "var(--region-" + (name.startsWith("wind-") ? "windmark" : name) + ")";
    if (name.startsWith("gate-") || name.startsWith("plate-")) node.dataset.pressureState = name;
    node.setAttribute("aria-hidden","true");
    return node;
  }
  function distance(a, b) {
    const start = HuddleEngine.coordinates(a), end = HuddleEngine.coordinates(b);
    return Math.abs(start.x-end.x) + Math.abs(start.y-end.y);
  }
  function paint(cell, level, square, birds, broken = [], move = null, crate = null, tide = null) {
    const ropeIndex = level.rope ? birds.indexOf(square) : -1;
    const tied = ropeIndex === 0 || ropeIndex === 1;
    cell.toggleAttribute("data-rope-partner", tied);
    const index = level.mirror ? birds.indexOf(square) : -1;
    const linked = index >= 0 && index < 2;
    cell.toggleAttribute("data-mirror-linked", linked);
    if (linked) {
      const clasp = document.createElement("span");
      clasp.className = "mirror-clasp";
      clasp.setAttribute("aria-hidden","true");
      cell.append(clasp);
    }
    // Physics commits a swipe immediately; the displayed tide waits for its landing.
    delete cell.dataset.crateGround;
    cell.toggleAttribute("data-risk-ice", level.revision === 20 && Boolean(level.cracks?.includes(square)));
    const phase = move?.previousTide || tide;
    const holders = move?.previousBirds || birds;
    const ground = groundAt(level,square,holders,broken,move ? move.previousCrate : crate,phase);
    const kind = square === crate ? "crate" : ground;
    if (level.revision === 20 && square === crate) {
      if (ground) {
        const under = sprite(ground);
        under.classList.add("crate-underlay");
        under.dataset.ground = ground;
        cell.dataset.crateGround = ground;
        cell.append(under);
      }
    }
    if (!kind) {
      delete cell.dataset.terrain;
      return linked ? "mirror-linked penguin" : tied ? "roped penguin" : "";
    }
    cell.dataset.terrain = kind;
    const current = sprite(kind);
    cell.append(current);
    if (kind === "crate" && move?.previousCrate && move.previousCrate !== crate && current.animate) {
      const old = HuddleEngine.coordinates(move.previousCrate), next = HuddleEngine.coordinates(crate);
      const steps = Math.max(1, distance(move.start, move.end));
      const duration = Math.min(340, 130 + 44 * steps);
      // Match the sliding penguin: the box travels only as its pusher reaches it.
      const delay = duration * (1 - 1 / Math.sqrt(steps));
      const dx = (old.x - next.x) * 100, dy = (old.y - next.y) * 100;
      current.animate([{transform:"translate("+dx+"%, "+dy+"%)"}, {transform:"translate(0, 0)"}],
        {delay, duration:Math.max(70, duration-delay), easing:"ease-out", fill:"backwards"});
    } else if (kind !== "crate" && !current.dataset.pressureState && !kind.startsWith("wind-") && !kind.startsWith("shoal-") && move?.previousBirds && typeof current.animate === "function") {
      const oldKind = square === move.previousCrate ? "crate" :
        groundAt(level,square,move.previousBirds,move.previousBroken || [],move.previousCrate,move.previousTide);
      if (oldKind && oldKind !== "crate" && oldKind !== kind) {
        const previous = sprite(oldKind);
        cell.append(previous);
        const length = distance(move.start,move.end);
        const duration = Math.min(340,130+44*length);
        // The moving piece eases out. Show the break as it clears the cell.
        const progress = kind === "hole" ? (distance(move.start,square)+.55)/Math.max(1,length) : .13;
        const delay = duration*Math.max(0,Math.min(1,progress))**1.7;
        const effect = {duration:95,delay,fill:"both"};
        current.animate([{opacity:0},{opacity:1}],effect);
        const fading = previous.animate([{opacity:1},{opacity:0}],effect);
        fading.onfinish = () => previous.remove();
      }
    }
    let label = terrain[kind];
    if (cell.dataset.crateGround) label += " on " + terrain[cell.dataset.crateGround];
    if (kind === "tunnel-mouth") label += " to " + level.tunnels.find(other => other !== square);
    return linked ? label + ", mirror-linked penguin" : tied ? label + ", roped penguin" : label;
  }
  function setPressure(cells, level, held, open) {
    const running = [];
    for (const [part, square] of [["plate",level.plate],["gate",level.gate]]) {
      const cell = cells.get(square);
      const surface = cell.querySelector("[data-pressure-state]");
      if (!surface) continue;
      const was = surface.dataset.pressureState;
      const engaged = part === "plate" ? held : open;
      const next = part === "plate" ? (held ? "plate-active" : "plate-idle") : (open ? "gate-open" : "gate-closed");
      if (was === next) continue;
      surface.dataset.pressureState = next;
      if (surface.classList.contains("crate-underlay")) {
        surface.dataset.ground = next;
        cell.dataset.crateGround = next;
      } else cell.dataset.terrain = next;
      for (const key of ["data-description","aria-label"]) {
        const label = cell.getAttribute(key);
        if (label) cell.setAttribute(key,label.replace(terrain[was],terrain[next]));
      }
      const rest = () => {
        surface.style.backgroundImage = "var(--region-" + next + ")";
        surface.style.backgroundSize = "100% 100%";
        surface.style.backgroundPosition = "center";
      };
      if (typeof surface.animate !== "function") { rest(); continue; }
      surface._shutter?.cancel();
      const frames = part === "gate" ? 11 : 7;
      surface.style.backgroundImage = "var(--field-" + part + "-frames)";
      surface.style.backgroundSize = frames * 100 + "% 100%";
      const start = engaged ? "0% 50%" : "100% 50%";
      const end = engaged ? "100% 50%" : "0% 50%";
      surface.style.backgroundPosition = end;
      const film = surface.animate([{backgroundPosition:start},{backgroundPosition:end}], {
        duration:part === "gate" ? 340 : 165, delay:part === "gate" && open ? 60 : 0,
        easing:"steps(" + (frames-1) + ", end)", fill:"backwards"
      });
      surface._shutter = film;
      running.push(new Promise(resolve => {
        film.onfinish = film.oncancel = () => {
          if (surface._shutter === film) { delete surface._shutter; rest(); }
          resolve();
        };
      }));
    }
    return running;
  }
  function syncTide(board, phase, reduceMotion) {
    const newKind = "shoal-" + phase;
    for (const cell of board.querySelectorAll('[data-crate-ground^="shoal-"]')) {
      const before = cell.dataset.crateGround;
      if (before === newKind) continue;
      cell.dataset.crateGround = newKind;
      const under = cell.querySelector(".crate-underlay");
      under.dataset.ground = newKind;
      under.style.backgroundImage = "var(--region-" + newKind + ")";
      for (const key of ["data-description","aria-label"]) {
        if (cell.hasAttribute(key)) cell.setAttribute(key,cell.getAttribute(key).replace(terrain[before],terrain[newKind]));
      }
    }
    for (const cell of board.querySelectorAll('[data-terrain^="shoal-"]')) {
      const oldKind = cell.dataset.terrain;
      if (oldKind === newKind) continue;
      const surface = cell.querySelector(".region-feature");
      if (!surface) continue;
      cell.dataset.terrain = newKind;
      surface.style.backgroundImage = "var(--region-" + newKind + ")";
      for (const attr of ["data-description", "aria-label"]) {
        const text = cell.getAttribute(attr);
        if (text) cell.setAttribute(attr, text.replace(terrain[oldKind], terrain[newKind]));
      }
      if (!reduceMotion && surface.animate) {
        const wash = sprite(oldKind);
        cell.append(wash);
        const ripple = wash.animate([{opacity:1},{opacity:0}], {duration:125,easing:"ease-out",fill:"forwards"});
        ripple.onfinish = () => wash.remove();
      }
    }
  }
  // Draw in grid coordinates so the preview and the live board use the same rope.
  function climbingRope(grid, level, pieces) {
    let cord = grid.querySelector(":scope > .climbing-rope");
    if (!level?.rope || !pieces?.[1]) {
      if (cord) {
        cancelAnimationFrame(cord._ropeFrame);
        cord.remove();
      }
      return;
    }
    if (!cord) {
      cord = document.createElement("canvas");
      cord.className = "climbing-rope";
      cord.setAttribute("aria-hidden","true");
      grid.append(cord);
    }
    cancelAnimationFrame(cord._ropeFrame);
    const unit = 96;
    const {width, height} = HuddleEngine.layout(level);
    cord.width = width * unit;
    cord.height = height * unit;
    const ctx = cord.getContext("2d");
    const ends = pieces.slice(0, 2).map(square => {
      const {x, y} = HuddleEngine.coordinates(square);
      return {x:x + .50, y:y + .63};
    });
    cord.draw = (moving = -1, override = null) => {
      const p = ends.map((at, index) => index === moving && override ? override : at);
      const dx = p[1].x - p[0].x, dy = p[1].y - p[0].y;
      const length = Math.hypot(dx, dy);
      const slack = Math.max(0, level.rope - Math.abs(dx) - Math.abs(dy));
      const taut = slack < .02;
      cord.dataset.tension = taut ? "taut" : "slack";
      ctx.clearRect(0,0,cord.width,cord.height);
      if (length < .05) return;
      const a = {x:p[0].x * unit, y:p[0].y * unit}, b = {x:p[1].x * unit, y:p[1].y * unit};
      // Lay slack gently toward the lower side of the floe, including vertical runs.
      const bow = Math.min(.57, .02 + slack * .26) * unit;
      const side = dx < 0 ? -1 : 1;
      let cx = (a.x + b.x)/2 - side * dy/length * bow;
      let cy = (a.y + b.y)/2 + side * dx/length * bow;
      cx = Math.max(.16*unit, Math.min(cord.width - .16*unit, cx));
      cy = Math.max(.16*unit, Math.min(cord.height - .16*unit, cy));
      ctx.lineCap = "round";
      function stroke(color, width, dashed, down) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y + down);
        ctx.quadraticCurveTo(cx, cy + down, b.x, b.y + down);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(dashed);
        ctx.stroke();
      }
      stroke("#36526368",5.9,[],1.8);
      stroke(taut ? "#653b23" : "#775136",5.1,[],0);
      stroke(taut ? "#f2a44c" : "#dcac68",3.6,[],0);
      stroke("#ffe4a9",1.6,[2,4.6],-.3);
    };
    cord.draw();
    return cord;
  }

  function trackRope(grid, group, pieces) {
    const cord = grid.querySelector(":scope > .climbing-rope");
    const traveler = group.find(item => pieces.slice(0,2).includes(item.destination.dataset.cell));
    if (!cord || !traveler) return;
    cancelAnimationFrame(cord._ropeFrame);
    const {ghost, destination} = traveler;
    const moving = pieces.indexOf(destination.dataset.cell);
    const pump = () => {
      if (!ghost.isConnected || !cord.isConnected) return;
      const g = grid.getBoundingClientRect(), b = ghost.getBoundingClientRect();
      if (g.width && g.height) {
        const x = ((b.left - g.left) + b.width*.50)/g.width * cord.width / 96;
        const y = ((b.top - g.top) + b.height*.63)/g.height * cord.height / 96;
        cord.draw(moving, {x,y});
      }
      cord._ropeFrame = requestAnimationFrame(pump);
    };
    pump();
  }
  function restRope(grid) {
    const cord = grid.querySelector(":scope > .climbing-rope");
    if (cord) {
      cancelAnimationFrame(cord._ropeFrame);
      cord.draw();
    }
  }
  globalThis.PenguinRegions = { region, paint, gateOpen, setPressure, syncTide, climbingRope, trackRope, restRope };
})();

  const compass = {
    N: { dx: 0, dy: -1 },
    E: { dx: 1, dy: 0 },
    S: { dx: 0, dy: 1 },
    W: { dx: -1, dy: 0 }
  };
  const arrowKeys = { ArrowUp: "N", ArrowRight: "E", ArrowDown: "S", ArrowLeft: "W" };
  const engine = globalThis.HuddleEngine;
  function alignment(a, b) {
    if (!a || !b || a === b) return null;
    const from = engine.coordinates(a), to = engine.coordinates(b);
    if (from.x === to.x) return to.y > from.y ? "S" : "N";
    if (from.y === to.y) return to.x > from.x ? "E" : "W";
    return null;
  }

  function make(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  function art(name, className) {
    const img = make("img", className);
    img.alt = "";
    img.draggable = false;
    const url = globalThis.HUDDLE_ART?.[name];
    if (url) img.src = url;
    return img;
  }

  function create(element, hooks) {
    const grid = make("div", "hb-grid");
    const layer = make("div", "hb-motion-layer");
    layer.setAttribute("aria-hidden", "true");
    layer.style.pointerEvents = "none";
    const cells = new Map();
    let level, positions = [], options = {}, selected = null, gesture = null, motion = null;
    let layout, goals, focusSquare;
    let landingFrame = 0, landingRevision = 0, onLanded = null;
    let fracture = null;
    const sizeRoot = element.closest(".game") || element;
    const defaultLayout = engine.layout({});
    const facing = new Map();
    element.classList.add("huddle-board");
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", "Ice board. Use the arrow keys to explore. Press Enter to select a penguin, then an arrow key to slide it. Press Escape to cancel.");
    grid.style.touchAction = "none";
    element.replaceChildren(grid, layer);
    element.dataset.animating = "false";

    function configureGrid(nextLayout) {
      const resize = !layout || layout.width !== nextLayout.width || layout.height !== nextLayout.height;
      layout = nextLayout;
      goals = new Set(layout.seats);
      if (!resize) return;
      sizeRoot.classList.toggle("variable-board", layout.width !== defaultLayout.width || layout.height !== defaultLayout.height);
      sizeRoot.style.setProperty("--board-columns", layout.width);
      sizeRoot.style.setProperty("--board-rows", layout.height);
      sizeRoot.style.setProperty("--board-ratio", layout.width / layout.height);
      const fragment = document.createDocumentFragment();
      cells.clear();
      for (let y = 0; y < layout.height; y++) {
        for (let x = 0; x < layout.width; x++) {
          const square = engine.cellAt(x, y);
          const button = make("button", "hb-cell");
          button.type = "button";
          button.dataset.cell = square;
          button.tabIndex = -1;
          fragment.append(button);
          cells.set(square, button);
        }
      }
      grid.replaceChildren(fragment);
      focusSquare = null;
    }

    function offset(square, dx, dy) {
      const at = engine.coordinates(square);
      const x = at.x + dx, y = at.y + dy;
      if (x < 0 || y < 0 || x >= layout.width || y >= layout.height) return null;
      return engine.cellAt(x, y);
    }

    function free(square) {
      return positions.includes(square) && !goals.has(square);
    }

    function setFocus(square, moveFocus = true) {
      if (!cells.has(square)) return;
      if (focusSquare) cells.get(focusSquare).tabIndex = -1;
      focusSquare = square;
      const next = cells.get(square);
      next.tabIndex = 0;
      if (moveFocus) next.focus({ preventScroll: true });
    }

    function choose(square) {
      if (selected === square) return;
      selected = square;
      paintGuides();
      hooks.select?.(square);
    }

    function clearSelection() {
      releaseGesture();
      selected = null;
      paintGuides();
    }

    function releaseGesture() {
      if (!gesture) return;
      const id = gesture.id;
      gesture = null;
      if (grid.hasPointerCapture?.(id)) grid.releasePointerCapture(id);
    }

    function stopMotion() {
      if (!motion) return;
      const group = motion;
      motion = null;
      if (level.rope) PenguinRegions.restRope(grid);
      for (const {animation, ghost, destination} of group) {
        animation.onfinish = animation.oncancel = null;
        animation.cancel();
        ghost.remove();
        destination.classList.remove("hb-moving-to");
        destination.querySelectorAll(".hb-piece,.hb-settled-mark,.mirror-clasp").forEach(el => { el.style.visibility = ""; });
      }
      element.dataset.animating = (fracture || element.hasAttribute("data-pressure-busy")) ? "true" : "false";
    }

    function cancelLanding() {
      landingRevision++;
      fracture?.cancel();
      fracture = null;
      cancelAnimationFrame(landingFrame);
      landingFrame = 0;
      onLanded = null;
      delete element.dataset.pressureBusy;
      element.dataset.animating = "false";
    }

    function afterLandingPaint(move) {
      if (!onLanded) return;
      const revision = landingRevision;
      function schedule() {
        if (revision !== landingRevision) return;
        // Let the visible resting piece paint before an opaque modal can cover it.
        landingFrame = requestAnimationFrame(() => {
          landingFrame = requestAnimationFrame(() => {
            const callback = onLanded;
            landingFrame = 0;
            onLanded = null;
            callback();
          });
        });
      }
      const restingPiece = cells.get(move?.end)?.querySelector(".hb-piece");
      if (restingPiece?.decode) restingPiece.decode().then(schedule, schedule);
      else schedule();
    }

    function glide(actor, ticks, duration, linked, easing) {
      const from = engine.coordinates(actor.start);
      const squares = [actor.start, ...actor.path];
      const bend = actor.warps?.length ? -1 : squares.findIndex((sq, i) => i > 0 && alignment(squares[i-1], sq) !== actor.direction);
      const destination = cells.get(actor.end);
      const wrapper = linked || bend > 0;
      const ghost = wrapper ? make("div", "hb-motion-piece") : art("friend_slide_" + actor.direction.toLowerCase(), "hb-motion-piece");
      if (bend > 0) {
        const pivot = (bend - 1) / ticks;
        for (const [i, heading] of [actor.direction, actor.landingDirection].entries()) {
          const frame = art("friend_slide_" + heading.toLowerCase(), "hb-turn-frame");
          ghost.append(frame);
          frame.animate([{opacity:1-i}, {offset:pivot, opacity:1-i}, {offset:pivot, opacity:i}, {opacity:i}],
                        {duration, fill:"both"});
        }
      } else if (linked) {
        ghost.toggleAttribute("data-mirror-linked", true);
        const clasp = make("span","mirror-clasp");
        clasp.setAttribute("aria-hidden","true");
        ghost.append(art("friend_slide_" + actor.direction.toLowerCase(), "hb-turn-frame"), clasp);
      }
      Object.assign(ghost.style, {
        left: 100 * from.x / layout.width + "%", top: 100 * from.y / layout.height + "%",
        width: 100 / layout.width + "%", height: 100 / layout.height + "%"
      });
      ghost.dataset.from = actor.start;
      layer.append(ghost);
      destination.classList.add("hb-moving-to");
      destination.querySelectorAll(".hb-piece,.hb-settled-mark,.mirror-clasp").forEach(el => { el.style.visibility = "hidden"; });
      const frameAt = (square, offset, opacity = 1, scale = 1) => {
        const at = engine.coordinates(square);
        return {offset, opacity,
          transform:"translate(" + (at.x-from.x)*100 + "%, " + (at.y-from.y)*100 + "%) scale(" + scale + ")"};
      };
      const frames = [];
      const jumps = new Map((actor.warps || []).map(warp => [warp.pathIndex + 1, warp]));
      for (let i = 0; i < squares.length; i++) {
        if (jumps.has(i)) {
          // Shrink into the mouth, switch location while invisible, then surface at the twin.
          frames.push(frameAt(squares[i], i/ticks, .85, .82));
          const hidden = (i + .5)/ticks;
          frames.push(frameAt(squares[i], hidden, 0, .18),
                      frameAt(squares[i+1], hidden, 0, .18));
        } else {
          frames.push(frameAt(squares[i], i/ticks));
        }
      }
      // The shorter glide stops on its own tick while the partner continues.
      if (actor.path.length < ticks) frames.push({...frames[frames.length-1], offset:1});
      const animation = ghost.animate(frames, {duration, easing, fill:"forwards"});
      return {animation, ghost, destination};
    }

    function animate(move) {
      if (!move || options.reduced || typeof layer.animate !== "function" || !layer.clientWidth) return false;
      const actors = move.actors || [move]; // Tutorial replay supplies one ordinary glide.
      if (!actors.length || actors.some(a => !cells.has(a.start) || !cells.has(a.end) || !a.path.length || !positions.includes(a.end))) return false;
      const ticks = Math.max(...actors.map(a => a.path.length));
      const turns = move.landingDirection !== move.direction;
      const throughTunnel = actors.some(actor => actor.warps?.length);
      const duration = throughTunnel ? Math.min(700, 260 + 68*ticks) :
        Math.min(turns || actors.length > 1 ? 540 : 340, 130 + 44*ticks);
      const easing = throughTunnel || turns || actors.length > 1 ? "linear" : "cubic-bezier(.22,.75,.35,1)";
      const group = actors.map(a => glide(a, ticks, duration,
        Boolean(level.mirror && move.previousBirds?.slice(0,2).includes(a.start)), easing));
      motion = group;
      fracture?.track(group[0].animation,ticks);
      if (level.rope) PenguinRegions.trackRope(grid, group, positions);
      element.dataset.animating = "true";
      const finish = () => {
        if (motion !== group) return;
        stopMotion();
        fracture?.land(true);
        const helper = cells.get(move.helper)?.querySelector(".hb-piece");
        if (helper && !options.reduced) {
          const { dx, dy } = compass[move.landingDirection];
          helper.animate([{translate:"0 0"}, {translate:(dx*6)+"% "+(dy*6)+"%"}, {translate:"0 0"}],
            {duration:260, easing:"ease-out"});
        }
        afterLandingPaint(move);
      };
      let remaining = group.length;
      for (const {animation} of group) {
        animation.onfinish = () => { if (--remaining === 0) finish(); };
        animation.oncancel = finish;
      }
      return true;
    }

    function renderCell(square, button) {
      const rock = level.rocks.includes(square), snow = level.snow?.includes(square);
      const goal = goals.has(square), friend = positions.includes(square), settled = goal && friend;
      button.className = "hb-cell";
      const submerged = options.fallen?.includes(square) && (!options.animation || options.reduced);
      button.classList.toggle("is-submerged", Boolean(submerged));
      for (const [name, yes] of Object.entries({ snow, rock, goal, friend, settled, seat: goal && !settled }))
        button.classList.toggle("is-" + name, Boolean(yes));
      button.replaceChildren(art("ice_plain", "hb-tile"));
      const labels = [square];
      const drawnIce = level.revision === 20 && !options.reduced && options.animation?.previousBroken || options.broken;
      const special = PenguinRegions.paint(button, level, square, positions, drawnIce, options.reduced ? null : options.animation, options.crate, options.tide);
      if (special) labels.push(special);
      if (snow) {
        button.append(art("snow_powder", "hb-snow-patch"));
        labels.push("snow");
      }
      if (goal) {
        const flag = make("span", "hb-flag");
        flag.setAttribute("aria-hidden", "true");
        flag.append(make("span", "hb-flag-base"));
        button.append(flag);
        if (!settled) labels.push("open destination flag");
      }
      let sprite;
      if (rock) {
        sprite = "rock_snow";
        labels.push("rock");
      } else if (friend) {
        sprite = settled ? "friend_cheer" : "friend_idle_" + (facing.get(square) || "s");
        labels.push(submerged ? "penguin fell through the ice" : settled ? "penguin at a destination flag" : "penguin ready to slide");
      } else if (!snow && !goal && !special) labels.push("empty ice");
      if (sprite) button.append(art("contact_shadow", "hb-shadow"), art(sprite, "hb-piece"));
      if (settled) button.append(make("span", "hb-settled-mark", "✓"));
      button.dataset.description = labels.join(", ");
    }

    function paintGuides() {
      if (!level) return;
      const showChoices = Boolean(hooks.falls && free(selected) && !gesture?.direction && !options.won);
      const choices = new Map();
      if (showChoices) {
        for (const dir of Object.keys(compass)) {
          const end = hooks.preview(selected, dir);
          if (!end) continue;
          if (!choices.has(end)) choices.set(end, []);
          choices.get(end).push(dir);
        }
      }
      const preview = gesture?.direction && gesture.end ? gesture : null;
      const hint = options.hint;
      const guide = preview ? { start: preview.from, end: preview.end, direction: preview.direction } : hint;
      const route = guide && cells.has(guide.start) && cells.has(guide.end) ?
        hooks.trace(guide.start, guide.direction) : [];
      const path = new Set(route);
      const partner = level.mirror && guide ? hooks.motion(guide.start,guide.direction)[1] : null;
      const partnerPath = new Set(partner?.path);
      const falling = preview && hooks.falls ? hooks.falls(preview.from, preview.direction) : [];
      for (const [square, button] of cells) {
        const selection = square === selected;
        const directions = choices.get(square);
        const actionable = directions && landingDirection(selected, square, directions);
        const risky = actionable && hooks.falls(selected, actionable).length > 0;
        button.toggleAttribute("data-possible-stop", Boolean(actionable));
        button.toggleAttribute("data-risky-stop", Boolean(risky) || falling.includes(square) ||
          Boolean(preview && square === preview.end && falling.length));
        button.toggleAttribute("data-glide-trace", Boolean(preview) && path.has(square) && square !== guide.end);
        button.toggleAttribute("data-partner-path",partnerPath.has(square));
        button.toggleAttribute("data-partner-end",square === partner?.end);
        button.toggleAttribute("data-wind-path", Boolean(level.wind) && path.has(square));
        const isEnd = path.size > 0 && square === guide.end;
        button.classList.toggle("is-selected", selection);
        button.classList.toggle("is-preview", Boolean(preview) && isEnd);
        button.classList.toggle("is-hint-source", !preview && square === hint?.start);
        button.classList.toggle("is-hint-end", !preview && isEnd);
        const suffix = [selection && "selected", (isEnd || actionable) && "landing spot", (risky || falling.includes(square)) && "a penguin would fall", path.has(square) && "slide path", square === partner?.end && "linked partner landing spot"].filter(Boolean);
        button.setAttribute("aria-label", [button.dataset.description, ...suffix].join(", "));
        if (free(square)) button.setAttribute("aria-pressed", String(selection));
        else button.removeAttribute("aria-pressed");
      }
    }

    function render(nextLevel, nextPositions, nextOptions = {}) {
      const changed = level !== nextLevel;
      const resetBoard = changed || nextOptions.reset;
      const boardHadFocus = resetBoard && grid.contains(document.activeElement);
      const updated = Array.from(nextPositions);
      const changedPositions = changed || updated.length !== positions.length || updated.some((p, i) => p !== positions[i]);
      if (resetBoard || changedPositions) releaseGesture();
      if (resetBoard || (changedPositions && !nextOptions.animation)) facing.clear();
      if (nextOptions.animation && compass[nextOptions.animation.direction]) {
        const actors = nextOptions.animation.actors || [nextOptions.animation];
        for (const actor of actors) facing.delete(actor.start);
        for (const actor of actors) facing.set(actor.end, (actor.landingDirection || actor.direction).toLowerCase());
      }
      cancelLanding();
      stopMotion();
      if (changed) configureGrid(engine.layout(nextLevel));
      level = nextLevel;
      if (element.id === "board") document.body.dataset.region = PenguinRegions.region(level);
      positions = updated;
      options = nextOptions;
      if (options.fallen?.length && (!options.animation || options.reduced)) element.dataset.fallPhase = "submerged";
      else delete element.dataset.fallPhase;
      if (resetBoard) selected = null;
      if (Object.prototype.hasOwnProperty.call(options, "selected")) selected = options.selected;
      if (!free(selected) || options.won) selected = null;
      for (const [square, button] of cells) renderCell(square, button);
      PenguinRegions.climbingRope(grid, level, positions);
      paintGuides();
      if (resetBoard) setFocus(positions.find(free) || positions[0] || cells.keys().next().value, boardHadFocus);
      onLanded = options.onLanded || null;
      if (level.revision === 20 && !options.reduced && options.animation?.previousBroken)
        fracture = PenguinIce.prepare(cells,element,options.animation,options);
      if (fracture) {
        const pending = fracture, done = onLanded, revision = landingRevision;
        element.dataset.animating = "true";
        onLanded = () => {
          onLanded = () => {};
          pending.done.then(() => {
            if (landingRevision !== revision) return;
            fracture = null;
            element.dataset.animating = "false";
            onLanded = null;
            done?.();
          });
        };
      }
      const before = options.animation?.previousBirds;
      if (!options.reduced && level.plate && before) {
        const wasHeld = before.includes(level.plate);
        const released = wasHeld && (options.animation.actors || [options.animation]).some(actor => actor.start === level.plate);
        const held = positions.includes(level.plate);
        const wasOccupied = before.includes(level.gate) || options.animation.previousCrate === level.gate;
        const wasOpen = wasHeld || wasOccupied;
        const open = PenguinRegions.gateOpen(level,positions,options.crate);
        if (wasHeld !== held || released || wasOpen !== open) {
          const revision = landingRevision;
          element.dataset.pressureBusy = "true";
          const departure = PenguinRegions.setPressure(cells,level,wasHeld && !released,wasOccupied || (wasHeld && !released));
          // An occupied doorway stays open until the moving piece is clear.
          // A new weight on the pedal takes effect when the penguin lands.
          const finished = onLanded;
          onLanded = () => {
            const arrival = PenguinRegions.setPressure(cells,level,held,open);
            onLanded = () => {}; // Keep board input paused while the shutters travel.
            Promise.all([...departure, ...arrival]).then(() => {
              if (revision !== landingRevision) return;
              delete element.dataset.pressureBusy;
              element.dataset.animating = fracture ? "true" : "false";
              onLanded = null;
              finished?.();
            });
          };
        }
      }
      if (!animate(options.animation)) {
        fracture?.land(false);
        afterLandingPaint(options.animation);
      }
    }

    function attempt(from, dir) {
      const end = hooks.preview(from, dir);
      if (!end) {
        choose(from);
        hooks.message?.("That way is blocked. Try another direction.");
        return false;
      }
      selected = null;
      paintGuides();
      const moved = hooks.move(from, dir);
      if (!moved && free(from)) { choose(from); return false; }
      if (moved) setFocus(end, grid.contains(document.activeElement));
      return Boolean(moved);
    }

    function landingDirection(from, square, directions) {
      // Adjacent taps always mean a heading, even if a different route ends there.
      const direct = alignment(from,square);
      if (direct && offset(from,compass[direct].dx,compass[direct].dy) === square)
        return directions.includes(direct) ? direct : null;
      if (options.hint?.start === from && options.hint.end === square &&
          directions.includes(options.hint.direction)) return options.hint.direction;
      if (directions.length === 1) return directions[0];
      return direct && directions.includes(direct) ? direct : null;
    }
    function tap(square) {
      if (options.won || motion || onLanded) return;
      if (square === selected) { choose(null); return; }
      if (free(selected)) {
        const direct = alignment(selected, square);
        const step = direct && compass[direct];
        // A neighboring square sets a heading even when a tunnel also lands there.
        if (step && offset(selected, step.dx, step.dy) === square) {
          attempt(selected, direct); return;
        }
        const routes = Object.keys(compass).filter(dir => hooks.preview(selected, dir) === square);
        const landing = landingDirection(selected, square, routes);
        if (landing) { attempt(selected, landing); return; }
        if (direct) { attempt(selected, direct); return; }
      }
      if (free(square)) { choose(square); return; }
      if (!selected && !positions.includes(square) && hooks.inspect?.(square)) return;
      if (selected) {
        hooks.message?.("Tap a square in the same row or column as your penguin.");
      } else if (positions.includes(square)) hooks.message?.("This penguin has reached its flag. Choose another.");
      else if (goals.has(square)) hooks.message?.("Stop a penguin on this flag.");
      else hooks.message?.("Choose a penguin to slide first.");
    }

    function readDrag(e) {
      const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
      const ax = Math.abs(dx), ay = Math.abs(dy);
      if (Math.max(ax, ay) < gesture.threshold) return { drag: false, direction: null };
      if (Math.min(ax, ay) > Math.max(ax, ay) * .91) return { drag: true, direction: null };
      return { drag: true, direction: ax > ay ? (dx > 0 ? "E" : "W") : (dy > 0 ? "S" : "N") };
    }

    grid.addEventListener("pointerdown", e => {
      const button = e.target.closest(".hb-cell");
      if (!button || !level || gesture || motion || onLanded || options.won || e.button !== 0 || e.isPrimary === false) return;
      e.preventDefault();
      const from = button.dataset.cell;
      setFocus(from, e.pointerType !== "touch");
      gesture = {
        id:e.pointerId, from, x:e.clientX, y:e.clientY, threshold:Math.max(9,button.clientWidth*.24),
        dragged:false, direction:null, end:null
      };
      grid.setPointerCapture?.(e.pointerId);
    });

    grid.addEventListener("pointermove", e => {
      if (!gesture || gesture.id !== e.pointerId) return;
      const { drag, direction } = readDrag(e);
      if (drag) gesture.dragged = true;
      const end = direction && free(gesture.from) ? hooks.preview(gesture.from, direction) : null;
      if (gesture.direction === direction && gesture.end === end) return;
      gesture.direction = direction;
      gesture.end = end;
      paintGuides();
    });

    grid.addEventListener("pointerup", e => {
      if (!gesture || gesture.id !== e.pointerId) return;
      const { from, dragged } = gesture;
      const { drag, direction } = readDrag(e);
      releaseGesture();
      paintGuides();
      if (drag || dragged) {
        if (!free(from)) hooks.message?.("Start your swipe on a penguin that can move.");
        else if (direction) attempt(from, direction);
        else hooks.message?.("Swipe up, down, left or right.");
      } else tap(from);
    });

    function cancel(e) {
      if (!gesture || gesture.id !== e.pointerId) return;
      releaseGesture();
      paintGuides();
    }
    grid.addEventListener("pointercancel", cancel);
    grid.addEventListener("lostpointercapture", cancel);

    grid.addEventListener("focusin", e => {
      const square = e.target.closest(".hb-cell")?.dataset.cell;
      if (square) setFocus(square, false);
    });
    grid.addEventListener("click", e => {
      // Pointer gestures are committed exactly once at pointerup. Native button
      // activation from a keyboard or assistive technology produces detail 0.
      const button = e.target.closest(".hb-cell");
      if (button && e.detail === 0) tap(button.dataset.cell);
    });
    grid.addEventListener("keydown", e => {
      if (onLanded) { e.preventDefault(); return; }
      if (e.key === "Escape") { clearSelection(); e.preventDefault(); return; }
      const dir = arrowKeys[e.key];
      if (!dir || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      if (motion || options.won) return;
      if (selected && free(selected)) { if (!e.repeat) attempt(selected, dir); }
      else {
        const { dx, dy } = compass[dir];
        setFocus(offset(focusSquare, dx, dy));
      }
    });
    return Object.freeze({ render, clearSelection });
  }
  globalThis.HuddleBoard = Object.freeze({ create });
})();

