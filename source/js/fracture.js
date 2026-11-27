(() => {
  "use strict";

  function finished(effect) {
    if (effect.finished) return effect.finished.catch(() => {});
    return new Promise(resolve => { effect.onfinish = effect.oncancel = resolve; });
  }

  function setHole(cell) {
    const underCrate = cell.querySelector('.crate-underlay[data-ground="crack"]');
    const surface = underCrate || cell.querySelector(".region-feature");
    if (!surface) return null;
    if (underCrate) underCrate.dataset.ground = cell.dataset.crateGround = "hole";
    else cell.dataset.terrain = "hole";
    surface.style.backgroundImage = "var(--region-hole)";
    for (const key of ["data-description", "aria-label"]) {
      if (cell.hasAttribute(key)) cell.setAttribute(key,
        cell.getAttribute(key).replace("cracked ice", "open water, impassable"));
    }
    return surface;
  }

  function sink(cell, effects) {
    const bird = cell.querySelector(".hb-piece");
    if (!bird) return;
    cell.classList.add("is-falling");
    const mask = document.createElement("span");
    mask.className = "ice-waterline";
    mask.setAttribute("aria-hidden", "true");
    bird.before(mask);
    mask.append(bird);
    // The waterline stays on the board. The penguin slips behind it, feet first.
    effects.push(bird.animate([
      {offset:0, transform:"translate(0,0) rotate(0)"},
      {offset:.18, transform:"translate(0,2%) rotate(-2deg)"},
      {offset:.33, transform:"translate(1%,8%) rotate(3deg)"},
      {offset:.55, transform:"translate(2%,27%) rotate(6deg)"},
      {offset:.78, transform:"translate(3%,58%) rotate(8deg)"},
      {transform:"translate(3%,83%) rotate(8deg)"}
    ], {duration:610, easing:"linear", fill:"both"}));
    const ripple = document.createElement("span");
    ripple.className = "ice-impact-ripple";
    ripple.setAttribute("aria-hidden","true");
    cell.append(ripple);
    effects.push(ripple.animate([
      {opacity:0,transform:"scale(.47)"}, {offset:.22,opacity:.76},
      {opacity:0,transform:"scale(1.18)"}
    ], {delay:360,duration:350,easing:"ease-out",fill:"both"}));
  }

  // Read the actual glide animation's eased position. A crack crossed twice
  // within one swipe remains intact until the last traveller has cleared it.
  function prepare(cells, board, move, options) {
    const removed = (options.broken || []).filter(c => !move.previousBroken.includes(c));
    if (!removed.length) return null;
    const lost = options.fallen || [];
    const actors = move.actors || [move];
    const waits = new Map();
    for (const square of removed) {
      let last = -1;
      for (const actor of actors) {
        const index = [actor.start, ...actor.path].lastIndexOf(square);
        if (index >= 0) last = Math.max(index,last);
      }
      waits.set(square,lost.includes(square) ? Infinity : last + .62);
    }
    const effects = [], tasks = [];
    let frame = 0, cancelled = false, resolveDone;
    const done = new Promise(resolve => { resolveDone = resolve; });

    function breakTile(square, animated) {
      waits.delete(square);
      const cell = cells.get(square);
      const surface = setHole(cell);
      if (!surface) return;
      const falling = lost.includes(square);
      if (falling) {
        if (board.dataset.fallPhase !== "breaking") options.onFall?.();
        board.dataset.fallPhase = "breaking";
        cell.setAttribute("aria-label", cell.dataset.description = square + ", open water, penguin fell through the ice");
      }
      const local = [];
      if (animated) {
        surface.style.backgroundImage = "var(--field-fracture-frames)";
        surface.style.backgroundSize = "1500% 100%";
        surface.style.backgroundPosition = "100% 50%";
        local.push(surface.animate([{backgroundPosition:"0% 50%"},{backgroundPosition:"100% 50%"}],
          {duration:falling ? 550 : 400,easing:"steps(14, end)",fill:"both"}));
        if (falling) sink(cell,local);
      }
      effects.push(...local);
      tasks.push(Promise.all(local.map(finished)).then(() => {
        if (cancelled) return;
        surface.style.backgroundImage = "var(--region-hole)";
        surface.style.backgroundSize = surface.style.backgroundPosition = "";
        if (falling) {
          cell.classList.add("is-submerged");
          cell.classList.remove("is-falling");
          const mask = cell.querySelector(".ice-waterline");
          if (mask) mask.replaceWith(...mask.childNodes);
          cell.querySelector(".ice-impact-ripple")?.remove();
        }
        for (const effect of local) effect.cancel();
      }));
    }

    function track(glide, ticks) {
      if (typeof glide.effect?.getComputedTiming !== "function") return;
      function advance() {
        if (cancelled || !waits.size) return;
        const progress = glide.effect.getComputedTiming().progress || 0;
        for (const [square, threshold] of waits)
          if (progress * ticks >= threshold) breakTile(square,true);
        if ([...waits.values()].some(Number.isFinite)) frame = requestAnimationFrame(advance);
      }
      advance();
    }
    function land(animated) {
      cancelAnimationFrame(frame);
      for (const square of waits.keys()) breakTile(square,animated);
      Promise.all(tasks).then(() => {
        if (!cancelled && lost.length) board.dataset.fallPhase = "submerged";
        resolveDone();
      });
    }
    function cancel() {
      cancelled = true;
      cancelAnimationFrame(frame);
      for (const effect of effects) effect.cancel();
      resolveDone();
    }
    return {track,land,cancel,done};
  }
  globalThis.PenguinIce = {prepare};
})();
