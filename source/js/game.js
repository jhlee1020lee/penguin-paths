
(() => {
  "use strict";
  const stages = globalThis.HUDDLE_LEVELS;
  const engine = globalThis.HuddleEngine;
  const $ = (id) => document.getElementById(id);
  const sheet = $("sheet");
  const openStagesForTesting = globalThis.PENGUIN_STAGE_TEST === true || !globalThis.PenguinStore.isRelease();
  const key = "penguin-ui-study:day:progress:v1";
  const stageIndices = new Map(stages.map((level, index) => [level.id, index]));
  // Current and earlier layouts share a stage number, but keep their own runs and bests.
  const layoutsById = new Map([...stages, ...globalThis.HUDDLE_PREVIOUS_LAYOUTS].map(level => [level.id, level]));
  const retired = new Set(globalThis.HUDDLE_PREVIOUS_LAYOUTS.filter(level =>
    level.mirror || level.shoals?.length || level.rope || engine.startingTileIssue(level)).map(level => level.id));
  function earlierLayouts(level) {
    const earlier = [];
    for (let id = level.previousId; id != null; ) {
      const prior = layoutsById.get(id);
      if (!prior) break;
      earlier.push(prior);
      id = prior.previousId;
    }
    return earlier;
  }
  for (const level of stages) {
    for (const prior of earlierLayouts(level)) stageIndices.set(prior.id, stageIndices.get(level.id));
  }
  // Follow stable layout IDs across releases. Several old themes share a successor.
  const removedSuccessors = new Map();
  for (const [id, successor] of Object.entries(globalThis.HUDDLE_REMOVED_SUCCESSORS)) {
    const removed = layoutsById.get(Number(id));
    for (const layout of [removed, ...earlierLayouts(removed)])
      removedSuccessors.set(layout.id, successor);
  }
  const currentLayout = level => stages[stageIndices.get(level.id)];
  const stageNumber = level => String(stageIndices.get(level.id) + 1).padStart(2, "0");
  const levelLabel = level => "Stage " + stageNumber(level) +
    (currentLayout(level) === level ? "" : " (previous layout)");
  const firstLevel = stages[0];
  const directions = { N: "up", E: "right", S: "down", W: "left" };
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const progress = { level: firstLevel.id, histories: {}, cleared: [], best: {}, sound: true, reduce: null, onboarding: "hello" };
  let returning = false;
  let storageFailed = false;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved && [1, 2, 3].includes(saved.version)) {
      returning = true;
      // Saves made before Pip's introduction go straight back to the player's board.
      progress.onboarding = ["hello", "flag", "slide"].includes(saved.onboarding) ? saved.onboarding : "done";
      if (Array.isArray(saved.cleared))
        progress.cleared = [...new Set(saved.cleared.filter(id => layoutsById.has(id)))];
      if (typeof saved.sound === "boolean") progress.sound = saved.sound;
      if (typeof saved.reduce === "boolean") progress.reduce = saved.reduce;
      for (const l of layoutsById.values()) {
        const snapshots = saved.histories?.[l.id];
        if (engine.validHistory(l, snapshots)) {
          progress.histories[l.id] = snapshots;
          if (engine.isWon(l, snapshots[snapshots.length - 1]) && !progress.cleared.includes(l.id))
            progress.cleared.push(l.id);
        }
        const best = saved.best?.[l.id];
        if (progress.cleared.includes(l.id) && Number.isSafeInteger(best) && best >= (l.par || 1))
          progress.best[l.id] = best;
        // Older practice boards had no recorded best, but may still have a completed run.
        if (progress.cleared.includes(l.id) && progress.histories[l.id] &&
            engine.isWon(l, snapshots[snapshots.length - 1])) {
          progress.best[l.id] = Math.min(progress.best[l.id] ?? Infinity, snapshots.length - 1);
        }
      }
      if (saved.version === 3 && Number.isSafeInteger(saved.level)) {
        const resume = layoutsById.get(saved.level) || stages.find(l => l.replaces === saved.level);
        if (resume && removedSuccessors.has(resume.id)) {
          const successor = layoutsById.get(removedSuccessors.get(resume.id));
          const complete = completedStageIds();
          const remaining = stages.slice(stageIndices.get(successor.id));
          const next = remaining.find(level => !complete.has(level.id)) ||
            stages.find(level => !complete.has(level.id)) || successor;
          progress.level = next.id;
        } else if (resume && stageIndices.has(resume.id)) {
          const played = (progress.histories[resume.id]?.length || 0) > 1;
          const wasStandard = globalThis.HUDDLE_SAVE_LAYOUTS[saved.layoutRevision]?.includes(resume.id);
          const revisedInThisUpdate = retired.has(resume.id) ||
            (currentLayout(resume) !== resume && wasStandard);
          const resumeExact = !revisedInThisUpdate && (saved.layoutRevision >= 20 || played || progress.cleared.includes(resume.id));
          progress.level = resumeExact ? resume.id : currentLayout(resume).id;
          if (revisedInThisUpdate && progress.cleared.includes(resume.id)) {
            const completed = completedStageIds();
            progress.level = (stages.find(level => !completed.has(level.id)) || currentLayout(resume)).id;
          }
          const previousCampaign = saved.layoutRevision === 16 ? globalThis.HUDDLE_LAST_CAMPAIGN :
            saved.layoutRevision === 17 ? globalThis.HUDDLE_V17_CAMPAIGN :
            [18,19].includes(saved.layoutRevision) ? globalThis.HUDDLE_V19_CAMPAIGN : null;
          if (previousCampaign?.every(id => progress.cleared.includes(id))) {
            const snapshots = progress.histories[resume.id];
            if (snapshots && engine.isWon(resume,snapshots[snapshots.length-1])) {
              const complete = completedStageIds();
              const firstNew = stages.find(level => !complete.has(level.id));
              if (firstNew) progress.level = firstNew.id;
            }
          }
        }
      }
      // The previous release saved the untouched first board merely by opening the app.
      const oldFirstLaunch = saved.version === 3 && !("onboarding" in saved) && saved.level === firstLevel.id &&
        progress.cleared.length === 0 && Object.keys(saved.best || {}).length === 0 &&
        Object.keys(saved.histories || {}).length === 1 && progress.histories[firstLevel.id]?.length === 1;
      if (oldFirstLaunch) { returning = false; progress.onboarding = "hello"; }
    }
  } catch { /* Blocked storage or malformed JSON leaves a fresh local session. */ }

  // Older saves can contain genuine clears and runs beyond a gap in the sequence.
  // Keep those records and reveal them again when the earlier stages are complete.
  function completedStageIds() {
    return new Set(progress.cleared.filter(id => stageIndices.has(id)).map(id => stages[stageIndices.get(id)].id));
  }
  function findPlayableLimit() {
    const cleared = completedStageIds();
    const gap = stages.findIndex(level => !cleared.has(level.id));
    return gap < 0 ? stages.length - 1 : gap;
  }
  let playableLimit = findPlayableLimit();
  const frontierStage = () => stages[playableLimit];
  const canPlayStage = level => stageIndices.has(level?.id) && !retired.has(level.id) &&
    (openStagesForTesting || stageIndices.get(level.id) <= playableLimit);
  const stage = () => layoutsById.get(progress.level);
  const campaignComplete = () => completedStageIds().size === stages.length;
  if (!canPlayStage(stage())) progress.level = frontierStage().id;
  const history = () => progress.histories[progress.level] ||= [engine.create(stage())];
  const currentState = () => history()[history().length - 1];
  const reduced = () => progress.reduce ?? prefersReduced.matches;
  const won = () => engine.isWon(stage(), currentState());
  const stranded = () => !engine.canFinish(stage(), currentState());
  function moveCount(count) {
    return count + (count === 1 ? " move" : " moves");
  }
  function starScore(par, moves) {
    if (!Number.isSafeInteger(moves) || moves < 1 || !par) return 0;
    return moves <= par ? 3 : moves <= par + 2 ? 2 : 1;
  }
  function starStrip(count) {
    const svgNS = "http://www.w3.org/2000/svg";
    const strip = document.createElementNS(svgNS,"svg");
    strip.setAttribute("class","stage-stars");
    strip.setAttribute("role","img");
    strip.setAttribute("aria-label",count + " of 3 stars");
    strip.setAttribute("focusable","false");
    strip.setAttribute("viewBox","0 0 76 22");
    strip.setAttribute("data-stars",String(count));
    for (let i = 0; i < 3; i++) {
      const star = document.createElementNS(svgNS,"path");
      star.setAttribute("d","M11 1.8 13.9 7.65 20.4 8.6 15.7 13.15 16.8 19.6 11 16.55 5.2 19.6 6.3 13.15 1.6 8.6 8.1 7.65Z");
      star.setAttribute("transform","translate(" + i * 27 + ")");
      if (i < count) star.setAttribute("data-earned","");
      strip.appendChild(star);
    }
    return strip;
  }
  function winMessage() {
    if (campaignComplete()) return "Every stage cleared!";
    const level = stage(), moves = history().length - 1;
    const count = starScore(level.par,moves);
    if (count === 3) return "Perfect route!";
    if (progress.best[level.id] < moves) return "Your best is " + moveCount(progress.best[level.id]) + ".";
    if (count === 2) return "Three stars in " + moveCount(level.par) + ".";
    if (count === 1) return "Two stars in " + moveCount(level.par + 2) + " or fewer.";
    return "Every flag has a penguin!";
  }
  function nextStage() {
    if (openStagesForTesting) {
      const current = stageIndices.get(progress.level);
      const cleared = completedStageIds();
      return stages.find((level, i) => i > current && !cleared.has(level.id)) || null;
    }
    return campaignComplete() ? null : frontierStage();
  }
  function resumeStage() {
    if (!won() || campaignComplete()) return stage();
    return nextStage() || frontierStage();
  }
  let hinted = null;
  let hintAction = "clue";
  let soundContext;
  let pendingLanding = null;
  const game = document.querySelector(".game");
  const intro = globalThis.PenguinOnboarding.create({
    first: firstLevel, savedPhase: () => progress.onboarding,
    setPhase: phase => { progress.onboarding = phase; save(); },
    caption: () => {
      const resume = resumeStage();
      return levelLabel(resume) + ": " + resume.name;
    }, reduced,
    enter: () => go(resumeStage().id),
    redrawGuide() {
      render(); say(introduction());
      game.querySelector('.hb-cell[tabindex="0"]')?.focus({preventScroll:true});
    }
  });
  globalThis.PenguinPathsIntro = { back: intro.back };
  // A stage keeps its ad protection when its layout ID changes.
  const adStageId = id => {
    const index = stageIndices.get(id);
    return Number.isInteger(index) && index >= 5 && !stages[index].noAdBreak ? stages[index].id : null;
  };
  const commerce = globalThis.PenguinStore.isRelease() ? globalThis.PenguinStore : globalThis.PenguinAdPreview;
  const adPreview = commerce.create({dialog, button, paragraph, adStageId});
  const openAdPreview = back => adPreview.open(back);
  const previewLabel = () => adPreview.label();

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ version: 3, layoutRevision: 24, ...progress }));
      storageFailed = false;
    } catch { storageFailed = true; }
  }
  function sound(kind) {
    if (!progress.sound) return;
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      soundContext ||= new Context();
      if (soundContext.state === "suspended") soundContext.resume().catch(() => {});
      const notes = kind === "fall" ? [263,155,103] : kind === "win" ? [523,659,784] : (kind === "join" ? [440,587] : [330]);
      notes.forEach((hz, i) => {
        const t = soundContext.currentTime + i * .095;
        const osc = soundContext.createOscillator();
        const gain = soundContext.createGain();
        osc.type = "sine"; osc.frequency.value = hz;
        gain.gain.setValueAtTime(.0001,t);
        gain.gain.exponentialRampToValueAtTime(.055, t+.015);
        gain.gain.exponentialRampToValueAtTime(.0001, t+.18);
        osc.connect(gain); gain.connect(soundContext.destination);
        osc.start(t); osc.stop(t+.19);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      });
    } catch { /* Audio is optional when unavailable on the current device. */ }
  }
  function say(text) {
    const message = $("message");
    message.textContent = text;
    if (document.body.classList.contains("won") && stage().par)
      message.prepend(starStrip(starScore(stage().par,history().length - 1)));
  }
  function clearHint() { hinted = null; hintAction = "clue"; }
  function boardFeedback(text) {
    if (intro.hint(stage(), currentState())) say(text);
    else $("board-feedback").textContent = text;
  }
  const board = globalThis.HuddleBoard.create($("board"), {
    motion: (from, direction) => engine.motion(stage(), currentState(), from, direction),
    trace: (from, direction) => engine.trace(stage(), currentState(), from, direction),
    preview: (from, direction) => engine.slide(stage(), currentState(), from, direction),
    falls: (from, direction) => engine.fallen(engine.advance(stage(), currentState(), from, direction)),
    inspect: square => {
      if (stage().revision !== 20 || pendingLanding) return false;
      const key = PenguinLessons.at(stage(), square, currentState());
      if (key) openLesson(key);
      return Boolean(key);
    },
    move, message: boardFeedback, select: (from) => {
      if (from && intro.hint(stage(), currentState()))
        say("Tap the highlighted landing spot to slide Pip there.");
    }
  });
  function openLesson(key = PenguinLessons.main(stage())) {
    if (pendingLanding || won() || stage().revision !== 20) return;
    PenguinLessons.open(key, {dialog, button, reduced, done: () => {
      sheet.close();
      if (!$("terrain-help").hidden && !$("message").textContent) $("terrain-help").focus({preventScroll:true});
      else $("board").querySelector('[tabindex="0"]')?.focus({preventScroll:true});
    }});
  }
  const regionNames = {
    morning:"Morning Glacier", aurora:"Aurora Bay", volcanic:"Volcanic Shore", wind:"Windcut Pass",
    harbor:"Driftwood Harbor", mirror:"Mirror Lake", tide:"Tide Caves",
    grotto:"Blue Grotto", ropeway:"Ropeway Ridge", timber:"South Pass"
  };
  function regionName(level) { return regionNames[PenguinRegions.region(level)]; }
  function phaseLabel(tide) {
    return tide === "high" ? "High tide" : "Low tide";
  }
  function distanceBetween(a,b) {
    const first = engine.coordinates(a), second = engine.coordinates(b);
    return Math.abs(first.x-second.x) + Math.abs(first.y-second.y);
  }
  function paintRope(level,pieces) {
    const label = $("rope-status");
    label.hidden = !level.rope;
    if (!level.rope) return;
    const used = distanceBetween(pieces[0],pieces[1]);
    label.textContent = "Rope " + used + "/" + level.rope;
    label.setAttribute("aria-label","Rope stretched " + used + " of " + level.rope + " squares");
    label.dataset.taut = String(used === level.rope);
  }
  const mechanics = {
    morning:"Ice slides", aurora:"Pressure gates", volcanic:"Cracked ice", wind:"Wind channels",
    harbor:"Cargo crates", mirror:"Mirror partners", tide:"Tides", grotto:"Twin tunnels",
    ropeway:"Climbing rope", timber:"Directional grooves"
  };
  function returningMechanics(level) {
    const used = [
      ["Snow", level.snow?.length], [mechanics.aurora, level.plate], [mechanics.volcanic, level.cracks?.length],
      [mechanics.wind, level.wind], [mechanics.harbor, level.crate], [mechanics.mirror, level.mirror],
      [mechanics.tide, level.shoals?.length], [mechanics.grotto, level.tunnels], [mechanics.ropeway, level.rope],
      [mechanics.timber, level.ridges]
    ];
    return used.filter(([name, present]) => present && name !== mechanics[level.theme]).map(([name]) => name);
  }
  function paintTide(tide) {
    const status = $("tide-status");
    status.hidden = !tide;
    if (tide) {
      status.dataset.phase = tide;
      status.textContent = phaseLabel(tide);
      PenguinRegions.syncTide($("board"), tide, reduced());
    }
  }
  function render(animation = null, reset = false, onLanded = null) {
    const l = stage(), p = currentState(), finished = won();
    const waitForBoard = finished && animation && !reduced();
    document.body.classList.toggle("motion-off", reduced());
    $("level-label").textContent = levelLabel(l);
    $("level-name").textContent = l.name;
    function showResult(complete) {
      document.body.classList.toggle("won", complete);
      const visible = waitForBoard && !complete ? history()[history().length-2] : p;
      $("goal").textContent = (complete ? "All flags reached! " : "Flags: ") + engine.joined(l,visible) + " / " + engine.layout(l).seats.length;
      $("par").hidden = !l.par || !complete;
      $("par").textContent = l.par ? "Par: " + l.par : "";
      $("hint").hidden = finished;
      $("next").hidden = !complete || pendingLanding?.kind === "break";
      if (complete) say(animation?.finishText || winMessage());
    }
    showResult(finished && !waitForBoard);
    $("moves").textContent = "Moves: " + (history().length - 1);
    $("restart").disabled = history().length < 2;
    $("hint-label").textContent = hintAction === "move" ? "Show move" : "Hint";
    if (finished) {
      const next = nextStage();
      $("next-label").textContent = !next ? "All stages" : next === currentLayout(l) ? "Play new layout" : "Next stage";
    }
    const fallen = engine.fallen(p);
    const guide = intro.hint(l, p);
    $("terrain-help").hidden = l.revision !== 20 || finished || Boolean(guide) || Boolean(pendingLanding);
    if (!$("terrain-help").hidden) PenguinLessons.decorate($("terrain-help"), PenguinLessons.main(l));
    document.body.toggleAttribute("data-first-slide", Boolean(guide));
    const tide = engine.tideAt(p);
    const changingTide = tide && animation?.previousTide && !reduced();
    paintTide(changingTide ? animation.previousTide : tide);
    const birds = engine.birds(p);
    $("next").disabled = Boolean(waitForBoard);
    const changingRope = l.rope && animation?.previousBirds && !reduced();
    paintRope(l, changingRope ? animation.previousBirds : birds);
    const landed = changingTide || changingRope || waitForBoard ? () => {
      if (changingTide) paintTide(tide);
      if (changingRope) paintRope(l,birds);
      if (waitForBoard) {
        showResult(true);
        $("next").disabled = false;
        sound("win");
      }
      onLanded?.();
    } : onLanded;
    board.render(l, engine.birds(p), { fallen,
      broken: engine.broken(p), onFall: () => sound("fall"), crate: engine.crateAt(p), tide, reduced: reduced(), won: finished, hint: hinted || guide, animation, reset, onLanded: landed });
  }
  function introduction() {
    if (won()) return winMessage();
    return intro.prompt(stage(), currentState());
  }
  function afterSquare(square, direction) {
    const [dx, dy] = { N:[0,-1], E:[1,0], S:[0,1], W:[-1,0] }[direction];
    const {x, y} = engine.coordinates(square);
    const {width, height} = engine.layout(stage());
    return x+dx >= 0 && x+dx < width && y+dy >= 0 && y+dy < height ? engine.cellAt(x+dx, y+dy) : null;
  }
  function lastHeading(level, path, initial) {
    if (level.wind && path.includes(level.wind.cell) && path[path.length-1] !== level.wind.cell)
      return level.wind.dir;
    return initial;
  }
  function move(from, direction) {
    if (sheet.open || pendingLanding || won()) return false;
    const l = stage(), p = currentState();
    const actors = engine.motion(l, p, from, direction);
    if (!actors.length) { boardFeedback("That way is blocked."); return false; }
    for (const actor of actors) actor.landingDirection ||= lastHeading(l, actor.path, actor.direction);
    const {end:to, path, landingDirection} = actors[0];
    const beyond = afterSquare(to, landingDirection);
    const helper = to !== engine.crateAt(p) && !l.snow.includes(to) && engine.birds(p).includes(beyond) &&
      !actors.some(actor => actor.start === beyond) ? beyond : null;
    const next = engine.advance(l, p, from, direction);
    history().push(next);
    const arrived = engine.joined(l, next) > engine.joined(l, p);
    const finished = won();
    const firstFlag = finished && progress.onboarding === "slide" && l === firstLevel;
    if (firstFlag) progress.onboarding = "done";
    const firstClear = finished && !progress.cleared.includes(l.id);
    const adId = adStageId(l.id);
    const firstAdClear = firstClear && adId != null && !l.noAdBreak &&
      !progress.cleared.some(id => adStageId(id) === adId);
    if (finished) {
      if (firstClear) {
        progress.cleared.push(l.id);
        playableLimit = findPlayableLimit();
      }
      progress.best[l.id] = Math.min(progress.best[l.id] ?? Infinity, history().length - 1);
    }
    const noRoute = !finished && !engine.canFinish(l, next);
    clearHint(); save();
    const showAd = firstAdClear && adPreview.recordClear({id:adId});
    const losses = engine.fallen(next);
    const gate = noRoute || showAd ? {kind:losses.length ? "fall" : noRoute ? "retry" : "break"} : null;
    if (gate) { pendingLanding = gate; game.inert = true; }
    const finishText = finished ? (firstFlag ? "You got Pip to the flag!" : winMessage()) : "";
    render({ start: from, end: to, direction, landingDirection, path, actors, helper, finishText, previousTide:engine.tideAt(p), previousCrate: engine.crateAt(p), previousBirds: engine.birds(p), previousBroken: engine.broken(p) }, false, gate ? () => {
      // The slide has landed and painted. Leave its outcome visible before opening a sheet.
      if (gate.kind === "fall") playFall(gate);
      else window.setTimeout(() => afterSettledMove(gate), gate.kind === "retry" ? 160 : 450);
    } : null);
    if (!finished || !reduced()) say(finished ? "" : introduction());
    $("board-feedback").textContent = finished || intro.hint(l, next) ? "" :
      actors.map(a => a.start + " to " + a.end).join(", ") + (arrived ? ". Flag reached." : ".") +
      (l.shoals ? " " + phaseLabel(engine.tideAt(next)) + "." : "");
    sound(finished ? (reduced() ? "win" : "slide") : arrived ? "join" : "slide");
    return true;
  }
  async function playFall(gate) {
    if (pendingLanding !== gate) return;
    if (reduced()) sound("fall");
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (pendingLanding !== gate) return;
    pendingLanding = null; game.inert = false;
    openRetry();
  }

  function endPreviewBreak(gate, focusNext = false) {
    if (pendingLanding !== gate) return;
    pendingLanding = null;
    game.inert = false;
    $("next").hidden = false;
    if (focusNext && !document.hidden && !sheet.open) $("next").focus({preventScroll:true});
  }
  function afterSettledMove(gate) {
    if (pendingLanding !== gate) return;
    if (gate.kind === "retry") {
      pendingLanding = null; game.inert = false;
      openRetry();
    } else if (document.hidden) {
      endPreviewBreak(gate);
    } else {
      adPreview.showBreak(() => endPreviewBreak(gate, true));
    }
  }
  function hint() {
    if (sheet.open || won()) return;
    board.clearSelection();
    const level = stage(), state = currentState();
    const opening = history().length === 1 && level.openingHint;
    const best = opening
      ? {...opening, end:engine.slide(level,state,opening.start,opening.direction)}
      : engine.findHint(level,state);
    if (!best) { openRetry(); return; }
    if (hintAction === "move") {
      hinted = best; render();
      say("Slide the marked penguin " + directions[best.direction] + ".");
      const squares = document.createElement("span");
      squares.className = "sr-only"; squares.textContent = " From " + best.start + " to " + best.end + ".";
      $("message").append(squares);
    } else {
      hintAction = "move";
      const clue = history().length === 1 ? stage().clue : clueForMove(best);
      render(); say(clue);
    }
  }
  function clueForMove(action) {
    const level = stage(), state = currentState(), pieces = engine.birds(state);
    const {width, height, seats: goals} = engine.layout(level);
    const {x, y} = engine.coordinates(action.start);
    const free = pieces.filter(cell => !goals.includes(cell)).map(engine.coordinates);
    function birdName() {
      if (free.length === 1) return "the last free penguin";
      for (const [axis, sign, label] of [["y",1,"topmost"],["y",-1,"bottommost"],
                                         ["x",1,"leftmost"],["x",-1,"rightmost"]]) {
        const near = sign * (axis === "y" ? y : x);
        if (free.filter(point => sign * point[axis] <= near).length === 1)
          return "the " + label + " free penguin";
      }
      const row = free.filter(point => point.y === y).sort((a,b) => a.x - b.x);
      const rank = row.findIndex(point => point.x === x);
      const which = row.length === 1 ? "" : rank === 0 ? "leftmost " :
        rank === row.length - 1 ? "rightmost " : "";
      if (row.length > 2 && !which) return "the penguin in row " + (y+1) + ", column " + (x+1);
      return "the " + which + "free penguin in row " + (y+1);
    }
    const who = birdName(), direction = directions[action.direction];
    const path = engine.trace(level, state, action.start, action.direction);
    const heading = lastHeading(level, path, action.direction);
    const beyond = afterSquare(action.end, heading);
    const destination = engine.coordinates(action.end);
    if (level.wind?.cell === action.end && action.direction !== level.wind.dir && engine.crateAt(state) !== action.end) {
      const exit = afterSquare(action.end, level.wind.dir);
      const reason = pieces.includes(exit) ? " Its friend blocks the turn." : "";
      return "Slide " + who + " " + direction + " onto the gust." + reason;
    }
    const vertical = destination.y === 0 ? "top" : destination.y === height-1 ? "bottom" : "";
    const horizontal = destination.x === 0 ? "left" : destination.x === width-1 ? "right" : "";
    let clue;
    if (level.tunnels) {
      const [actor] = engine.motion(level,state,action.start,action.direction);
      if (actor?.warps?.length) return "Slide " + who + " " + direction + " through the tunnel. It keeps that heading at the other opening.";
      if (level.tunnels.includes(beyond) && pieces.includes(level.tunnels.find(cell => cell !== beyond)))
        return "Slide " + who + " " + direction + ". Its friend is blocking the far tunnel opening.";
    }
    if (level.rope && pieces.slice(0,2).includes(action.start)) {
      const partner = pieces[pieces[0] === action.start ? 1 : 0];
      if (beyond && distanceBetween(beyond,partner) > level.rope)
        return "Slide " + who + " " + direction + ". Its partner will hold the rope tight at the landing.";
    }
    if (level.ridges) {
      const along = ["E","W"].includes(action.direction) ? "H" : "V";
      if (level.ridges[action.end] && level.ridges[action.end] !== along)
        return "Slide " + who + " " + direction + " across the grooves to stop there.";
      if (path.some(cell => level.ridges[cell] === along))
        return "Slide " + who + " " + direction + " along the grooves to glide through.";
    }
    if (level.mirror && pieces.slice(0,2).includes(action.start)) {
      const partner = engine.motion(level,state,action.start,action.direction)[1];
      const travel = "Slide " + who + " " + direction + ". ";
      if (!partner) return travel + "Its partner stays in place on this move.";
      if (goals.includes(partner.end)) return travel + "Its partner will land on a flag.";
      return travel + "Its partner will slide " + directions[partner.direction] + " at the same time.";
    }
    if (level.shoals && engine.tideAt(state) === "high" && level.shoals.includes(beyond))
      return "Slide " + who + " " + direction + ". The high water will stop it before the shoal.";
    if (level.shoals && engine.tideAt(state) === "low" && path.some(cell => level.shoals.includes(cell)))
      return "Slide " + who + " " + direction + " along the exposed shoal before the water rises.";
    if (action.end === engine.crateAt(state)) clue = "Slide " + who + " " + direction + " to push the crate one square.";
    else if (level.wind && heading !== action.direction) clue = "Send " + who + " " + direction + " into the wind. It will turn " + directions[heading] + ".";
    else if (beyond && beyond === engine.crateAt(state)) clue = "The blocked crate can stop " + who + " as it slides " + direction + ".";
    else if (goals.includes(action.end)) clue = "Slide " + who + " " + direction + " onto a flag.";
    else if (action.end === level.plate) clue = "Bring " + who + " onto the light plate to hold the gate open.";
    else if (engine.broken(state).includes(beyond)) clue = "The gap can stop " + who + " just before the water.";
    else if (beyond === level.gate && !pieces.some(cell => cell === level.plate && cell !== action.start)) clue = "Use the closed gate to stop " + who + ".";
    else if (level.snow.includes(action.end)) clue = "Let the snow stop " + who + " as it slides " + direction + ".";
    else if (pieces.includes(beyond)) clue = "A friend can stop " + who + " as it slides " + direction + ".";
    else if (level.rocks.includes(beyond)) clue = "Let a rock stop " + who + " as it slides " + direction + ".";
    else {
      if (vertical && horizontal) {
        clue = "Bring " + who + " to the " + vertical + "-" + horizontal + " corner.";
      } else if (vertical || horizontal) {
        clue = "Bring " + who + " to the " + (vertical || horizontal) + " edge.";
      } else {
        clue = "Slide " + who + " " + direction + ".";
      }
    }
    if (level.shoals) return clue + (engine.tideAt(state) === "high" ? " The shoals will open." : " The shoals will flood.");
    let nextState = engine.advance(level, state, action.start, action.direction);
    for (let step = 0; step < 3; step++) {
      const next = engine.findHint(level, nextState);
      if (!next) break;
      if (next.start === action.end) {
        if (goals.includes(next.end)) return clue + (step === 0 ? " From there it can reach a flag." : " Leave it there for a later slide onto a flag.");
        if (next.direction !== action.direction) return clue + (step === 0 ? " Then turn " : " Later it can head ") + directions[next.direction] + ".";
        break;
      }
      const futurePath = engine.trace(level, nextState, next.start, next.direction);
      const futureHeading = lastHeading(level, futurePath, next.direction);
      if (next.end !== engine.crateAt(nextState) && !level.snow.includes(next.end) && afterSquare(next.end, futureHeading) === action.end)
        return clue + " It can catch a friend there.";
      nextState = engine.advance(level, nextState, next.start, next.direction);
    }
    return clue;
  }
  function go(id, reset = false) {
    if (!canPlayStage(layoutsById.get(id))) return;
    if (!$("welcome").hidden) {
      $("welcome").hidden = true; game.hidden = false; game.inert = false;
      progress.onboarding = "done";
    }
    pendingLanding = null; game.inert = false;
    if (id !== firstLevel.id || (id === progress.level && engine.isWon(stage(),currentState()))) progress.onboarding = "done";
    if (sheet.open) sheet.close();
    board.clearSelection(); clearHint();
    $("board-feedback").textContent = "";
    progress.level = id; history(); save(); render(null, reset); say(introduction());
    if (stranded()) openRetry();
  }
  function button(label, fn, primary = false) {
    const item = document.createElement("button");
    item.type = "button"; item.className = "dialog-btn" + (primary ? " primary" : "");
    item.textContent = label; control(item, fn); return item;
  }
  function paragraph(t) { const p = document.createElement("p"); p.textContent = t; return p; }
  function dialog(title, content, actions, describeBody = false) {
    board.clearSelection(); $("sheet-title").textContent = title;
    $("sheet-body").replaceChildren(...content); $("sheet-actions").replaceChildren(...actions);
    if (describeBody) sheet.setAttribute("aria-describedby", "sheet-body");
    else sheet.removeAttribute("aria-describedby");
    if (!sheet.open) sheet.showModal();
    const initialFocus = $("sheet-body").querySelector("#level-continue") ||
      $("sheet-body").querySelector(".level-item") ||
      $("sheet-actions").querySelector(".primary") || $("sheet-actions").lastElementChild;
    initialFocus?.focus({ preventScroll:true });
    sheet.scrollTop = 0;
    $("sheet-body").scrollTop = 0;
  }
  const catalogBoardImages = new Set([136,217,218,139,220,221,222,223,309,310,311,312,313,229,315,231,232,233,234,235,236,237,238,239,160,241,242,243,244,245,246,247,168,249,250,251,252,253,254,255,192,273,274,275,276,462,278,464,208,289,290,291,292,293,479,480]);
  let indexLastLevel = null;
  sheet.addEventListener("close", () => { if (!sheet.open) indexLastLevel = null; });

  function openStages(requestedId = null, showAll = false) {
    const current = stage();
    const cleared = completedStageIds();
    const resume = resumeStage();
    const recommended = resume && canPlayStage(resume) ? currentLayout(resume) : frontierStage();
    const previous = sheet.open && stages.find(level => level.id === indexLastLevel);
    const requested = stages.find(level => level.id === requestedId);
    let selected = [requested,previous,recommended].find(level => level && canPlayStage(level)) || frontierStage();

    function el(tag, name, text) {
      const node = document.createElement(tag);
      if (name) node.className = name;
      if (text) node.textContent = text;
      return node;
    }
    function iconButton(label, action, name) {
      const node = button("", action);
      node.className = name;
      node.setAttribute("aria-label", label);
      return node;
    }
    const catalogMemory = {theme:null, searching:false, query:"", selectedId:null, focusId:null, offsets:new Map()};
    const page = el("div","xi-page dock-index");
    const header = el("header","xi-header");
    const back = iconButton("Back", () => page.dataset.fromCatalog ? openLibrary() : dismissSheet(), "xi-back");
    back.id = "xi-back";
    const all = button("All stages", openLibrary);
    all.id = "xi-all-levels";
    header.append(back,all);

    const hero = el("section","xi-hero");
    const caption = el("div","xi-caption");
    const number = el("span","xi-no");
    number.setAttribute("aria-hidden","true");
    const name = el("h3","xi-name");
    name.id = "xi-stage-name";
    name.setAttribute("aria-live","polite");
    const record = el("p","xi-record");
    caption.append(number,name,record);
    const scene = el("div","dock-scene");
    const figure = el("figure","xi-preview");
    figure.id = "dock-preview";
    figure.tabIndex = 0;
    figure.setAttribute("role","group");
    figure.setAttribute("aria-describedby","dock-preview-help");
    figure.setAttribute("aria-keyshortcuts","ArrowLeft ArrowRight Home End");
    const help = el("p","dock-sr");
    help.id = "dock-preview-help";
    const prev = iconButton("Previous stage", () => step(-1), "dock-direction");
    const next = iconButton("Next stage", () => step(1), "dock-direction");
    prev.id = "dock-prev"; next.id = "dock-next";
    prev.setAttribute("aria-controls",figure.id);
    next.setAttribute("aria-controls",figure.id);
    scene.append(figure,prev,next,help);
    hero.append(caption,scene);

    const bottom = el("div","xi-bottom");
    const notice = el("p","dock-notice");
    notice.id = "dock-notice";
    notice.setAttribute("role","status");
    notice.setAttribute("aria-atomic","true");
    const actions = el("div","xi-actions");
    const play = button("",startSelected);
    play.id = "xi-play";
    play.className = "xi-play";
    const shortcut = button("", () => { selectLevel(recommended); showIndex(play); });
    shortcut.className = "xi-shortcut";
    const playAction = el("span","xi-play-action");
    const playTarget = el("span","xi-play-target");
    play.append(playAction,playTarget);
    actions.append(play);
    const secondary = el("div","xi-secondary");
    bottom.append(notice,actions,secondary);
    page.append(header,hero,bottom);

    let resetSelected = false;
    function tileSprite(key, name) {
      const sprite = el("img",name);
      sprite.alt = ""; sprite.draggable = false;
      sprite.src = globalThis.HUDDLE_ART[key];
      return sprite;
    }
    let previousModel = "";
    let previousIndex = -1;
    let gesture = null;

    function releasePreview() {
      gesture = null;
      figure.removeAttribute("data-pressed");
      figure.style.removeProperty("--xi-tilt-x");
      figure.style.removeProperty("--xi-tilt-y");
    }
    function tiltPreview(event) {
      if (!figure.hasAttribute("data-pressed")) return;
      const box = figure.getBoundingClientRect();
      const horizontal = Math.max(-1,Math.min(1,2 * (event.clientX - box.left) / box.width - 1));
      const vertical = Math.max(-1,Math.min(1,2 * (event.clientY - box.top) / box.height - 1));
      figure.style.setProperty("--xi-tilt-y",(horizontal * 3.5).toFixed(1) + "deg");
      figure.style.setProperty("--xi-tilt-x",(-vertical * 2.5).toFixed(1) + "deg");
    }
    // A second finger anywhere on the picker gives the entire gesture back to the browser.
    page.addEventListener("pointerdown", event => {
      if (event.pointerType === "touch" && !event.isPrimary) releasePreview();
    },true);
    figure.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      gesture = {id:event.pointerId, x:event.clientX, y:event.clientY};
      figure.setPointerCapture(event.pointerId);
      if (!reduced() && !prefersReduced.matches) {
        figure.dataset.pressed = "";
        tiltPreview(event);
      }
    });
    figure.addEventListener("pointermove", event => {
      if (event.pointerId !== gesture?.id) return;
      const dx = Math.abs(event.clientX - gesture.x), dy = Math.abs(event.clientY - gesture.y);
      if (dy > 12 && dy > dx * 1.2) { releasePreview(); return; }
      tiltPreview(event);
    });
    figure.addEventListener("pointerup", event => {
      if (event.pointerId !== gesture?.id) return;
      const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
      releasePreview();
      if (Math.abs(dx) < 30 || Math.abs(dx) < 1.45 * Math.abs(dy)) return;
      event.preventDefault();
      if (event.pointerType === "touch")
        consumedTouch = {time:performance.now(), x:event.clientX, y:event.clientY};
      step(dx < 0 ? 1 : -1);
    });
    for (const type of ["pointercancel","lostpointercapture"]) {
      figure.addEventListener(type,event => { if (event.pointerId === gesture?.id) releasePreview(); });
    }

    function drawBoard(level, pieces, broken = [], crate = null, tide = null) {
      const model = level.id + ":" + pieces.join(",") + ":" + broken.join(",") + ":" + (crate || "") + ":" + (tide || "");
      page.dataset.region = PenguinRegions.region(level);
      figure.dataset.previewMotion = progress.reduce === true ? "static" : "on";
      if (model === previousModel) return;
      previousModel = model;
      releasePreview();
      const ordinal = stages.indexOf(level);
      const approach = ordinal < previousIndex ? -1 : 1;
      previousIndex = ordinal;
      figure.dataset.previewLevel = String(level.id);
      figure.style.setProperty("--xi-approach", (approach * 21) + "px");
      figure.style.setProperty("--xi-roll", (approach * 2.6) + "deg");
      figure.style.setProperty("--xi-ratio", String(engine.layout(level).width / engine.layout(level).height));
      const wake = el("span","xi-wake");
      figure.replaceChildren(wake, makeFloe(level, pieces, broken, crate, tide));
    }
    function makeFloe(level, pieces, broken = [], crate = null, tide = null) {
      const layout = engine.layout(level);
      const breezeFlag = layout.seats.find(cell => !pieces.includes(cell)) || layout.seats[0];
      const floe = el("div","xi-floe");
      floe.style.setProperty("--cols",layout.width);
      floe.style.setProperty("--rows",layout.height);
      const grid = el("div","xi-grid");
      for (let y = 0; y < layout.height; y++) for (let x = 0; x < layout.width; x++) {
        const coord = engine.cellAt(x,y);
        const cell = el("span","xi-cell");
        cell.dataset.previewCell = coord;
        PenguinRegions.paint(cell, level, coord, pieces, broken, null, crate, tide);
        cell.toggleAttribute("data-rock",level.rocks.includes(coord));
        const goal = layout.seats.includes(coord);
        if (level.snow.includes(coord)) cell.append(tileSprite("snow_powder","xi-sprite xi-snow"));
        if (goal) {
          const flag = el("i",coord === breezeFlag ? "hb-flag xi-breeze" : "hb-flag");
          flag.append(el("i","hb-flag-base")); cell.append(flag);
        }
        if (level.rocks.includes(coord)) cell.append(tileSprite("rock_snow","xi-sprite"));
        if (pieces.includes(coord)) {
          cell.append(tileSprite(goal ? "friend_cheer" : x < layout.width / 2 ? "friend_idle_e" : "friend_idle_w","xi-sprite"));
          if (goal) cell.classList.add("xi-settled");
        }
        grid.append(cell);
      }
      if (level.rope) PenguinRegions.climbingRope(grid, level, pieces);
      floe.append(grid);
      floe.setAttribute("aria-hidden", "true");
      return floe;
    }
    const snapshots = new Map();
    function snapshot(level) {
      if (snapshots.has(level)) return snapshots.get(level);
      const history = progress.histories[level.id];
      const moves = history ? history.length - 1 : 0;
      const state = history ? history[moves] : engine.create(level);
      const complete = engine.isWon(level,state);
      const retry = moves > 0 && !complete && !engine.canFinish(level,state);
      const result = { moves, complete, retry, view: complete || retry ? engine.create(level) : state };
      snapshots.set(level,result);
      return result;
    }
    function bestStars(level) {
      // A previous layout can unlock this stage without providing a score for this board.
      if (!level.par || (cleared.has(level.id) && !progress.best[level.id])) return null;
      return starScore(level.par,progress.best[level.id]);
    }
    function accessibleName(level) {
      return levelLabel(level) + ", " + level.name + (cleared.has(level.id) ? ", complete" : "") +
        (progress.best[level.id] ? ", best " + moveCount(progress.best[level.id]) + ", " +
          starScore(level.par,progress.best[level.id]) + " of 3 stars" : "");
    }
    function selectLevel(level, focus = false) {
      if (!level || !canPlayStage(level)) { lockedNotice(); return; }
      selected = level;
      indexLastLevel = selected.id;
      notice.textContent = "";
      const {moves,complete,retry,view} = snapshot(selected);
      resetSelected = retry || complete;
      const verb = retry ? "Retry" : complete || (!moves && cleared.has(selected.id)) ? "Replay" :
        moves ? "Resume" : selected === recommended && selected !== current ? "Continue to" : "Play";
      const region = regionName(selected);
      number.textContent = levelLabel(selected) + " / " + region;
      name.textContent = selected.name;
      const facts = [];
      if (selected.revision === 20) {
        const extra = returningMechanics(selected);
        if (extra.length) facts.push("Also: " + extra.join(", "));
      }
      const tide = engine.tideAt(view);
      if (tide) facts.push(phaseLabel(tide));
      if (progress.best[selected.id]) facts.push("Best: "+moveCount(progress.best[selected.id]));
      if (moves && !complete && !retry) facts.push(moveCount(moves)+" played");
      if (!facts.length && cleared.has(selected.id)) facts.push("Complete");
      if (retry) facts.push("Start fresh");
      const rating = bestStars(selected);
      const target = selected.par && !progress.best[selected.id] ? "3 stars in " + moveCount(selected.par) : "";
      if (target) facts.push(target);
      record.textContent = facts.join(" · ");
      if (rating !== null) record.prepend(starStrip(rating));
      record.hidden = !facts.length && rating === null;
      const index = stages.indexOf(selected);
      prev.disabled = index === 0 || !canPlayStage(stages[index-1]);
      next.disabled = index + 1 === stages.length || !canPlayStage(stages[index+1]);
      figure.setAttribute("aria-label",accessibleName(selected));
      help.textContent = prev.disabled && next.disabled ? "" : "Swipe or use the left and right arrow keys to browse stages.";
      if (focus) figure.focus({preventScroll:true});
      drawBoard(selected, engine.birds(view), engine.broken(view), engine.crateAt(view), engine.tideAt(view));
      playAction.textContent = verb === "Continue to" ? "Continue" : verb;
      playTarget.hidden = true;
      play.setAttribute("aria-label",verb + " " + levelLabel(selected) + ", " + selected.name);
      const saved = progress.histories[recommended.id];
      shortcut.hidden = selected === recommended || !(saved?.length > 1 || recommended !== current);
      shortcut.textContent = (recommended === current ? "Return to " : "Continue to ")+levelLabel(recommended);
    }
    function startSelected() {
      if (!canPlayStage(selected)) { selectLevel(frontierStage()); lockedNotice(); return; }
      if (resetSelected) progress.histories[selected.id] = [engine.create(selected)];
      go(selected.id,resetSelected);
    }
    function lockedNotice() {
      const frontier = frontierStage();
      const locked = stages[stages.indexOf(frontier) + 1];
      if (locked) notice.textContent = "Clear " + levelLabel(frontier) + " to unlock " + levelLabel(locked) + ".";
    }
    function step(offset) {
      const dest = stages[stages.indexOf(selected) + offset];
      if (dest) selectLevel(dest,true);
    }
    figure.addEventListener("keydown",event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      switch (event.key) {
        case "ArrowLeft": event.preventDefault(); step(-1); break;
        case "ArrowRight": event.preventDefault(); step(1); break;
        case "Home": event.preventDefault(); selectLevel(stages[0],true); break;
        case "End": event.preventDefault(); selectLevel(openStagesForTesting ? stages[stages.length - 1] : frontierStage(),true); break;
      }
    });

    function showIndex(focusOn) {
      const oldBanner = bottom.querySelector("[data-ad-banner]");
      if (oldBanner) oldBanner.remove();
      const banner = adPreview.banner();
      if (banner) bottom.insertBefore(banner,secondary);
      dialog("Choose a stage",[page],[]);
      const target = focusOn === back && (requested || previous) ? figure : focusOn;
      target?.focus({preventScroll:true});
    }
    function openLibrary() {
      const groups = new Map();
      for (const level of stages) {
        const key = PenguinRegions.region(level);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(level);
      }
      const themeRules = {
        morning: "Slide until an edge, a rock or another penguin stops you. Stop on each flag.",
        aurora: "Hold the light plate to open the gate for a friend.",
        volcanic: "Cross in one slide. Stop on cracked ice and your penguin falls in.",
        wind: "Ride the gust to turn in the middle of a slide.",
        harbor: "Push a crate into place to change where a slide ends.",
        mirror: "The marked pair slides together and mirrors sideways moves.",
        tide: "Cross the shoals at low tide. The water rises or falls after each slide.",
        grotto: "Enter one tunnel and glide out of its twin in the same direction.",
        ropeway: "Leave a friend in position so the rope stops your slide.",
        timber: "Glide along the grooves. Crossing them stops your slide."
      };
      const library = el("section", "tcatalog");
      library.setAttribute("aria-labelledby", "dock-library-heading");
      const bar = el("header", "tc-bar");
      const exit = iconButton("Back", navigateBack, "tc-back");
      exit.id = "dock-library-back";
      const heading = el("h3", "tc-title", "All stages");
      heading.id = "dock-library-heading";
      const toggle = iconButton("Search all stages", () => searching ? closeSearch() : openSearch(), "tc-search-toggle");
      toggle.id = "dock-library-search-toggle";
      toggle.setAttribute("aria-controls", "dock-library-search-panel");
      bar.append(exit, heading, toggle);

      const searchPanel = el("div", "tc-search");
      searchPanel.id = "dock-library-search-panel";
      const input = el("input");
      input.id = "dock-library-search";
      input.type = "search";
      input.placeholder = "Stage number, title or theme";
      input.setAttribute("aria-label", "Search by stage number, title or theme");
      input.setAttribute("aria-controls", "dock-library-results");
      input.autocomplete = "off";
      input.spellcheck = false;
      input.enterKeyHint = "search";
      const clear = button("Clear", () => { input.value = ""; updateSearch(); input.focus(); });
      clear.id = "dock-library-clear";
      searchPanel.append(input, clear);

      const scroll = el("div", "tc-scroll");
      scroll.id = "dock-library-results";
      const status = el("p", "sr-only");
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      library.append(bar, searchPanel, scroll, status);

      let theme = catalogMemory.theme;
      let searching = catalogMemory.searching;
      if (catalogMemory.selectedId !== null && catalogMemory.selectedId !== selected.id) {
        if (theme || searching) theme = PenguinRegions.region(selected);
        searching = false;
      }
      input.value = searching ? catalogMemory.query : "";
      let found = [];
      function keyForView() {
        return searching ? "search:" + input.value.trim().toLowerCase() : theme || "themes";
      }
      function keepPlace() {
        catalogMemory.offsets.set(keyForView(), scroll.scrollTop);
      }
      function remember() {
        keepPlace();
        Object.assign(catalogMemory, {theme, searching, query:input.value, selectedId:selected.id});
      }
      function rangeText(list) {
        if (list.length === 1) return levelLabel(list[0]);
        const first = list[0], last = list[list.length - 1];
        if (stageIndices.get(last.id) - stageIndices.get(first.id) + 1 !== list.length)
          return list.length + " stages";
        return "Stages " + stageNumber(first) + "–" + stageNumber(last);
      }
      function prerequisite(level) {
        const previousStage = stages[stageIndices.get(level.id)-1];
        return previousStage && !cleared.has(previousStage.id) ? previousStage : frontierStage();
      }
      function goToPreview(level) {
        if (!canPlayStage(level)) {
          status.textContent = "Clear " + levelLabel(prerequisite(level)) + " first.";
          return;
        }
        selectLevel(level);
        remember();
        catalogMemory.focusId = level.id;
        page.dataset.fromCatalog = "true";
        showIndex(figure);
      }
      function stageRow(level) {
        const row = button("", () => goToPreview(level));
        const saved = snapshot(level);
        const state = !canPlayStage(level) ? "locked" : saved.retry ? "retry" :
          saved.moves && !saved.complete ? "progress" : cleared.has(level.id) ? "complete" :
          level === recommended ? "current" : "available";
        row.className = "tc-stage";
        row.dataset.stageNumber = String(stageIndices.get(level.id) + 1);
        row.dataset.pickLevel = String(level.id);
        row.dataset.theme = PenguinRegions.region(level);
        row.dataset.state = state;
        if (state === "locked") row.setAttribute("aria-disabled", "true");
        if (level === selected) row.setAttribute("aria-current", "true");
        const seq = el("span", "tc-stage-number", stageNumber(level));
        const copy = el("span", "tc-stage-copy");
        copy.append(el("span", "tc-stage-name", level.name));
        let meta = "";
        if (state === "progress") meta = moveCount(saved.moves) + " played";
        if (state === "complete") meta = progress.best[level.id] ? "Best: " + moveCount(progress.best[level.id]) : "Complete";
        if (state === "current") meta = "Up next";
        if (state === "retry") meta = "Retry";
        if (state === "locked") meta = "Clear " + levelLabel(prerequisite(level)) + " first";
        const rating = state === "locked" ? null : bestStars(level);
        if (rating !== null || meta) {
          const detail = el("span","tc-stage-meta",meta);
          if (rating !== null) detail.prepend(starStrip(rating));
          copy.append(detail);
        }
        const thumb = el("span", "tc-thumb");
        thumb.setAttribute("aria-hidden", "true");
        if (catalogBoardImages.has(level.id) && !(level.ridges && document.documentElement.hasAttribute("data-surface"))) {
          thumb.dataset.boardId = String(level.id);
        } else {
          // A newly added puzzle can appear before the next sprite sheet is baked.
          const initial = engine.create(level);
          const mini = makeFloe(level, engine.birds(initial), engine.broken(initial),
                                engine.crateAt(initial), engine.tideAt(initial));
          thumb.classList.add("tc-live-thumb");
          thumb.append(mini);
        }
        const mark = el("span", "tc-stage-state");
        mark.setAttribute("aria-hidden", "true");
        row.append(seq, copy, thumb, mark);
        row.setAttribute("aria-label", [levelLabel(level), level.name, state === "complete" ? "Complete" : "",
          rating !== null ? rating + " of 3 stars" : "", meta === "Complete" ? "" : meta].filter(Boolean).join(", "));
        return row;
      }
      function stageList(levels) {
        const list = el("div", "tc-stages");
        list.append(...levels.map(stageRow));
        return list;
      }
      function covers() {
        const fragment = document.createDocumentFragment();
        const saved = progress.histories[resume.id];
        if (saved?.length > 1 && !engine.isWon(resume,saved[saved.length-1]) && engine.canFinish(resume,saved[saved.length-1])) {
          const jump = button("", () => go(resume.id));
          jump.className = "tc-resume"; jump.id = "dock-library-feature";
          jump.dataset.theme = PenguinRegions.region(resume);
          const copy = el("span", "tc-resume-copy");
          copy.append(el("span", "tc-resume-action", "Resume " + levelLabel(resume)),
                      el("span", "tc-resume-title", resume.name));
          jump.append(copy);
          fragment.append(jump);
        }
        const list = el("div", "tc-covers");
        for (const [key, levels] of groups) {
          const card = button("", () => {
            keepPlace(); theme = key; searching = false; catalogMemory.focusId = null;
            draw(); restoreScroll(); exit.focus({preventScroll:true});
          });
          card.dataset.theme = key; card.className = "tc-cover";
          const copy = el("span", "tc-cover-copy");
          copy.append(el("span", "tc-cover-range", rangeText(levels)),
                      el("span", "tc-cover-name", regionName(levels[0])));
          const accent = el("span", "tc-accent");
          accent.setAttribute("aria-hidden", "true");
          card.append(copy, accent);
          list.append(card);
        }
        fragment.append(list);
        return fragment;
      }
      function detail(key) {
        const levels = groups.get(key);
        const hero = el("header", "tc-hero");
        hero.dataset.theme = key;
        hero.append(el("span", "tc-hero-range", rangeText(levels)),
                    el("h4", "tc-hero-title", regionName(levels[0])));
        if (themeRules[key]) {
          const rule = el("p", "tc-hero-rule");
          rule.append(el("strong","tc-main-rule","Main mechanic: " + mechanics[key] + ". "), document.createTextNode(themeRules[key]));
          hero.append(rule);
        }
        return [hero, stageList(levels)];
      }
      function matches(query) {
        const numeric = query.match(/^(?:stage\s*#?\s*|#)?(\d+)$/);
        if (numeric) return stages[Number(numeric[1])-1] ? [stages[Number(numeric[1])-1]] : [];
        return stages.filter(level => (regionName(level) + " " + level.name).toLowerCase().includes(query));
      }
      function searchResults(query) {
        found = matches(query);
        if (!found.length) return [el("p", "tc-empty", "No stages found.")];
        const ids = new Set(found.map(level => level.id));
        const sections = [];
        for (const [key, levels] of groups) {
          const filtered = levels.filter(level => ids.has(level.id));
          if (!filtered.length) continue;
          const section = el("section", "tc-result-group");
          section.dataset.theme = key;
          section.append(el("h4", "tc-group-name", regionName(levels[0])), stageList(filtered));
          sections.push(section);
        }
        return sections;
      }
      function draw() {
        const query = input.value.trim().toLowerCase();
        const results = Boolean(searching && query);
        library.dataset.view = searching ? "search" : theme ? "stages" : "themes";
        if (!results && theme) library.dataset.theme = theme;
        else delete library.dataset.theme;
        searchPanel.hidden = !searching;
        toggle.setAttribute("aria-expanded", String(searching));
        toggle.setAttribute("aria-label", searching ? "Close search" : "Search all stages");
        clear.hidden = !query;
        found = [];
        scroll.replaceChildren(...(results ? searchResults(query) : theme ? detail(theme) : [covers()]));
        status.textContent = results ? found.length + (found.length === 1 ? " stage found." : " stages found.") :
          theme ? regionName(groups.get(theme)[0]) + ", " + rangeText(groups.get(theme)) + "." : "";
      }
      function restoreScroll() { scroll.scrollTop = catalogMemory.offsets.get(keyForView()) || 0; }
      function updateSearch() { draw(); scroll.scrollTop = 0; }
      function openSearch() {
        keepPlace(); searching = true; input.value = ""; draw(); scroll.scrollTop = 0;
        input.focus({preventScroll:true});
      }
      function closeSearch() {
        searching = false; input.value = ""; draw(); restoreScroll();
        toggle.focus({preventScroll:true});
      }
      function navigateBack() {
        if (searching) { closeSearch(); return; }
        if (theme) {
          keepPlace();
          const previousTheme = theme;
          theme = null; catalogMemory.focusId = null; draw(); restoreScroll();
          scroll.querySelector('.tc-cover[data-theme="' + previousTheme + '"]')?.focus({preventScroll:true});
          return;
        }
        remember();
        catalogMemory.focusId = null;
        delete page.dataset.fromCatalog;
        showIndex(all);
      }
      input.addEventListener("input", updateSearch);
      input.addEventListener("keydown", event => {
        if (event.isComposing) return;
        if (event.key === "Escape") {
          event.preventDefault(); event.stopPropagation();
          if (input.value) { input.value = ""; updateSearch(); } else closeSearch();
        } else if (event.key === "Enter" && found.length) {
          event.preventDefault();
          const row = scroll.querySelector(".tc-stage");
          if (found.length === 1) row.click(); else row.focus();
        }
      });
      draw();
      dialog("All stages", [library], []);
      restoreScroll();
      const priorRow = catalogMemory.selectedId === selected.id && catalogMemory.focusId != null ?
        scroll.querySelector('[data-pick-level="' + catalogMemory.focusId + '"]') : null;
      (priorRow || exit).focus({preventScroll:true});
    }

    selectLevel(selected);
    if (showAll) openLibrary();
    else showIndex(back);
  }

  function restart() {
    progress.histories[progress.level] = [engine.create(stage())]; go(progress.level, true);
  }
  function openRetry() {
    const lost = engine.fallen(currentState());
    if (lost.length) {
      dialog("Game over", [paragraph(lost.length > 1 ? "The ice broke under your penguins. Cross cracked ice without stopping." :
        "The ice broke under your penguin. Cross cracked ice without stopping.")],
        [button("Choose a stage", openStages), button("Retry", restart, true)], true);
      return;
    }
    const explanation = paragraph("The penguins can’t reach every flag from here.");
    dialog("No route left", [explanation], [
      button("Choose a stage", openStages), button("Retry", restart, true)
    ], true);
  }
  function catalogBackButton() {
    return $("dock-library-back") || sheet.querySelector(".dock-index[data-from-catalog] #xi-back");
  }
  function dismissSheet() {
    const libraryBack = catalogBackButton();
    if (libraryBack) { libraryBack.click(); return; }
    if ($("welcome").hidden && stranded()) openRetry();
    else sheet.close();
  }
  function instructions() {
    const replayIntro = button("Replay tutorial", () => {
      sheet.close();
      intro.replay(() => { if (stranded()) openRetry(); else $("pause").focus({preventScroll:true}); });
    });
    replayIntro.id = "replay-intro";
    dialog("How to play", [
      paragraph("Swipe a penguin up, down, left, or right. On ice, it slides to the edge or stops just before a rock or another penguin. Put a friend in its path to make it stop where you need it."),
      paragraph("Stop a penguin on each flag. Any penguin can reach any flag. Once it stops there, it stays. If it slides past a flag, the flag is still open."),
      ...(stage().tunnels ? [paragraph("Slide into a blue tunnel to emerge from its twin, still heading the same way. A penguin at the far opening blocks the passage.")] : []),
      ...(stage().rope ? [paragraph("The two penguins on the rope move one at a time. Count the squares across and down between them. When that total reaches " + stage().rope + ", the rope stops them from moving farther apart. Rocks stop the penguins but let the rope pass. A penguin on a flag still holds on.")] : []),
      ...(stage().ridges ? [paragraph("Glide along the grooves to keep moving. Cross the grooves to stop on that tile. Your next slide can go in any direction.")] : []),
      ...(stage().mirror ? [paragraph("The two marked penguins glide together. Swipe sideways and they move in opposite directions. Swipe up or down and they move the same way. A rock, another penguin or a flag can hold one partner in place.")] : []),
      ...(stage().shoals ? [paragraph("The tide changes after each slide. At low tide you can cross the exposed shoals. At high tide the water stops you. A penguin caught on a shoal can still slide off.")] : []),
      ...(stage().wind ? [paragraph("Slide onto a wind tile and follow its direction without stopping. If the next square is blocked, the penguin rests on the wind tile.")] : []),
      ...(stage().crate ? [paragraph("Slide into a crate to push it one square and stop where it stood. If the crate has nowhere to go, your penguin stops in front of it. A crate on a flag keeps the flag open.")] : []),
      ...(stage().plate ? [paragraph("Stand on the brass switch to open the gate. Step off and it closes once the doorway is clear.")] : []),
      ...(stage().cracks?.length ? [paragraph(stage().revision === 20 ? "Glide across cracked ice without stopping. Ice you cross breaks behind you, and its gap stops later slides. If any penguin ends a move on cracked ice, it falls in and the game ends." :
        "Cracked ice falls away as a penguin slides off it. The next penguin stops just before the gap.")] : []),
      paragraph("Restart begins this level again. If the remaining flags are out of reach, choose Retry to try a new route."),
      paragraph("Snow stops a slide. On your next move you can slide off it in any direction."),
      paragraph("Finish in the fewest moves to earn three stars. One or two extra moves earn two stars. Every longer solution earns one. Your best result stays saved."),
      paragraph("Tap a penguin to see its landing spots. Tap a ring to slide there. A cross means a penguin would fall. You can also tap the square beside a penguin to choose a direction."),
      paragraph("Tap a special tile before selecting a penguin to see how it works. On a keyboard, find a penguin with the arrow keys, press Enter, then press an arrow to slide.")
    ], [replayIntro, button("Back", openPause,true)]);
  }
  function openPause() {
    const audio = button("Sound: " + (progress.sound ? "on" : "off"), () => {
      progress.sound = !progress.sound; save(); if (progress.sound) sound("join"); openPause();
    });
    audio.setAttribute("aria-pressed", String(progress.sound));
    const motion = button("Reduce motion: " + (reduced() ? "on" : "off"), () => {
      progress.reduce = !reduced(); save(); render(); openPause();
    });
    motion.setAttribute("aria-pressed", String(reduced()));
    const reset = button("Restart stage", () => dialog("Restart this stage?", [paragraph("The penguins will return to their starting spots.")],
      [button("Cancel", openPause), button("Restart", restart,true)]));
    const active = stage(), updated = currentLayout(active);
    const versions = [];
    if (active !== updated) versions.push(button("Play current layout", () => go(updated.id)));
    earlierLayouts(updated).forEach((prior, index) => {
      if (retired.has(prior.id)) return;
      if (prior === active || !(progress.histories[prior.id]?.length || progress.cleared.includes(prior.id))) return;
      const label = index === 0 ? "Previous layout" : "Earlier layout";
      versions.push(button(label, () => go(prior.id)));
    });
    const settings = document.createElement("div");
    settings.className = "pause-options";
    if (stage().ridges && globalThis.PenguinMaterialStudy) {
      settings.append(button("Try a surface", () => PenguinMaterialStudy.open({dialog,button,close:() => sheet.close()})));
    }
    settings.append(...versions, audio, motion, button("How to play", instructions), reset, ...(previewLabel() ? [button(previewLabel(), () => openAdPreview(openPause))] : []),
        ...(navigator.userAgent.includes("PenguinPathsAndroid/") ?
          [button("App updates", () => location.assign("https://penguin-paths.invalid/app-updates"))] : []));
    dialog("Paused", [paragraph(levelLabel(stage()) + "  " + stage().name),
      ...(stage().revision === 20 ? [paragraph("Main mechanic: " + mechanics[stage().theme] +
        (returningMechanics(stage()).length ? ". Also: " + returningMechanics(stage()).join(", ") + "." : "."))] : []),
      ...(progress.best[stage().id] ? [paragraph("Personal best: " + moveCount(progress.best[stage().id]) + ".")] : []),
      ...(storageFailed ? [paragraph("Your browser can’t save progress here. Keep this page open to keep playing.")] : []), settings],
      [button("Resume", () => sheet.close(),true)]);
  }
  const icon = (paths) => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+paths+'</svg>';
  const glyphs = {
    menu: '<g fill="currentColor" stroke="none"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></g>',
    pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>', restart: '<path d="M20 8a8 8 0 1 0 .3 7M20 3v5h-5"/>',
    hint: '<path d="M9 17c0-3-3-3-3-7a6 6 0 0 1 12 0c0 4-3 4-3 7zM10 20h4"/>', next: '<path d="m9 5 7 7-7 7"/>'
  };
  for (const [id,paths] of Object.entries(glyphs)) $(id).querySelector(".glyph").innerHTML = icon(paths);
  let consumedTouch = null;
  document.addEventListener("pointerdown", () => { consumedTouch = null; }, true);
  $("board").addEventListener("pointerup", e => {
    if ((sheet.open || pendingLanding) && e.isPrimary && e.pointerType === "touch")
      consumedTouch = {time:performance.now(), x:e.clientX, y:e.clientY};
  });
  document.addEventListener("click", e => {
    const touch = consumedTouch;
    if (!touch || (e.detail === 0 && e.pointerType !== "touch")) return;
    if (performance.now()-touch.time < 650 && Math.hypot(e.clientX-touch.x,e.clientY-touch.y) < 24) {
      // The dialog or a different button can now be under the lifted finger.
      consumedTouch = null; e.preventDefault(); e.stopImmediatePropagation();
    }
  }, true);
  function control(button, action) {
    const activate = () => {
      if ((!pendingLanding || sheet.open) && button.isConnected && button.closest("dialog") === (sheet.open ? sheet : null))
        action();
    };
    let press = null;
    button.addEventListener("pointerdown", e => {
      if (e.pointerType === "touch" && e.isPrimary) {
        // A compatibility mousedown after closing a dialog could focus the tile beneath it.
        e.preventDefault();
        press = {id:e.pointerId, x:e.clientX, y:e.clientY};
      }
    });
    button.addEventListener("pointercancel", () => { press = null; });
    button.addEventListener("pointerup", e => {
      if (press?.id !== e.pointerId) return;
      const start = press; press = null;
      const rect = button.getBoundingClientRect();
      if (button.disabled || Math.hypot(e.clientX-start.x, e.clientY-start.y) > 12 ||
          e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
      // Mobile browsers can suppress the synthesized click directly after a swipe.
      consumedTouch = {time:performance.now(), x:e.clientX, y:e.clientY};
      e.preventDefault();
      activate();
    });
    button.addEventListener("click", activate);
  }
  control($("menu"), openStages); control($("pause"), openPause);
  control($("terrain-help"), () => openLesson());
  control($("restart"), restart); control($("hint"), hint);
  control($("next"), () => {
    if (!won()) return;
    const next = nextStage();
    if (next) go(next.id);
    else openStages(null,true);
  });
  sheet.addEventListener("click", e => {
    if (e.target !== sheet) return;
    const b=sheet.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dismissSheet();
  });
  sheet.addEventListener("cancel", e => {
    const libraryBack = catalogBackButton();
    if (libraryBack) { e.preventDefault(); libraryBack.click(); return; }
    if ($("welcome").hidden && stranded()) { e.preventDefault(); openRetry(); }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && pendingLanding?.kind === "break" && !sheet.open) endPreviewBreak(pendingLanding);
  });
  prefersReduced.addEventListener?.("change", () => { if (!pendingLanding) render(); });
  $("title-chapters").addEventListener("click", () => openStages());
  window.studyBack = () => {
    if (!$("studio-splash").hidden) { dismissStudio(); return true; }
    if ($("tutorial-dialog").open) return intro.back();
    if (sheet.open) {
      if (sheet.dispatchEvent(new Event("cancel",{cancelable:true}))) sheet.close();
      if (!$("welcome").hidden && !sheet.open) $("title-chapters").focus({preventScroll:true});
      return true;
    }
    if ($("welcome").hidden) {
      if (!pendingLanding) intro.welcome(true);
      return true;
    }
    return false;
  };
  const splash = $("studio-splash");
  const titleScreen = $("welcome");
  const themeColor = document.querySelector('meta[name="theme-color"]');
  let splashTimer;
  let splashLeaving = false;

  function dismissStudio() {
    if (splashLeaving || splash.hidden) return;
    splashLeaving = true;
    clearTimeout(splashTimer);
    titleScreen.hidden = false;
    splash.classList.add("studio-leaving");
    function finish() {
      splash.hidden = true;
      titleScreen.inert = false;
      themeColor.content = "#086a77";
      document.removeEventListener("keydown", splashKey, true);
      intro.welcome(returning);
    }
    if (reduced()) finish();
    else setTimeout(finish, 160);
  }
  function splashKey(event) {
    if (!["Escape", "Enter", " "].includes(event.key)) return;
    // Let the focused button use the browser's native click for Space and Enter.
    if (event.target === splash && event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) dismissStudio();
  }
  splash.addEventListener("click", event => {
    event.preventDefault();
    dismissStudio();
  }, {once: true});
  document.addEventListener("keydown", splashKey, true);
  if (!reduced()) splash.dataset.motion = "";
  splashTimer = setTimeout(dismissStudio, reduced() ? 700 : 1450);
})();

