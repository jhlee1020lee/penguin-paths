
(() => {
  "use strict";

  const cards = {
    hello: "I’m Pip! See that flag across the ice? That’s where my friends are meeting me.",
    flag: "I slide until something stops me. Tap me to see where I can land, or swipe me straight toward the flag."
  };
  const directions = { N: ["up", "above"], E: ["right", "to the right of"], S: ["down", "below"], W: ["left", "to the left of"] };

  function create({ first, savedPhase, setPhase, enter, redrawGuide, caption, reduced }) {
    const byId = id => document.getElementById(id);
    const welcome = byId("welcome");
    const start = byId("welcome-start");
    const replayStart = byId("welcome-replay");
    const update = byId("welcome-updates");
    const game = document.querySelector(".game");
    const dialog = byId("tutorial-dialog");
    const practice = byId("tutorial-practice");
    const next = byId("tutorial-next");
    const skip = byId("tutorial-skip");
    const exit = byId("tutorial-exit");
    const line = byId("tutorial-line");
    const engine = globalThis.HuddleEngine;
    let replayReturn = null;
    let scratch = null;

    function showWelcome(returning) {
      game.hidden = true;
      game.inert = true;
      welcome.hidden = false;
      delete document.body.dataset.firstSlide;
      start.querySelector("span").textContent = returning ? "Continue" : "Start";
      const saved = byId("welcome-resume");
      saved.hidden = !returning;
      replayStart.hidden = !returning;
      saved.textContent = returning ? caption() : "";
      if (returning) start.setAttribute("aria-describedby", saved.id);
      else start.removeAttribute("aria-describedby");
      byId("welcome-title").focus({preventScroll: true});
    }

    function hint(level, positions) {
      return level === first && savedPhase() === "slide" ? engine.findHint(level, positions) : null;
    }

    function prompt(level, positions) {
      const action = hint(level, positions);
      if (!action) return "";
      if (engine.layout(level).seats.includes(action.end)) return "Swipe Pip " + directions[action.direction][0] + " to the flag. Or tap Pip, then the flag.";
      return "Slide " + directions[action.direction][0] + ". Or tap Pip, then a square " +
        directions[action.direction][1] + " Pip.";
    }

    function closeTutorial() {
      if (dialog.open) dialog.close();
      // Release the replay board, including its cells, after leaving the lesson.
      scratch = null;
      practice.replaceChildren();
      practice.hidden = true;
      welcome.classList.remove("previewing-lesson");
      game.inert = game.hidden;
    }

    function closeReplay() {
      const back = replayReturn;
      replayReturn = null;
      closeTutorial();
      back?.();
    }

    function showCard(step) {
      if (!replayReturn && savedPhase() !== step) setPhase(step);
      dialog.dataset.step = step;
      practice.hidden = true;
      skip.hidden = false;
      exit.hidden = true;
      next.hidden = false;
      next.querySelector("span").textContent = step === "hello" ? "Next" : "Try it";
      line.textContent = cards[step];
      game.inert = true;
      if (!dialog.open) dialog.showModal();
      next.focus({preventScroll: true});
      dialog.scrollTop = 0;
    }

    function startReplayBoard() {
      dialog.dataset.step = "practice";
      line.textContent = "Your turn! Swipe me right, or tap me and then the flag.";
      skip.hidden = true;
      exit.hidden = false;
      next.hidden = true;
      practice.hidden = false;
      const element = document.createElement("div");
      element.className = "board";
      practice.replaceChildren(element);
      let pieces = engine.create(first);
      const view = globalThis.HuddleBoard.create(element, {
        trace: (from, direction) => engine.trace(first, pieces, from, direction),
        preview: (from, direction) => engine.slide(first, pieces, from, direction),
        falls: () => [],
        message: text => { line.textContent = text; },
        move(from, direction) {
          const end = engine.slide(first, pieces, from, direction);
          if (!end) return false;
          const path = engine.trace(first, pieces, from, direction);
          pieces = engine.advance(first, pieces, from, direction);
          const finished = engine.isWon(first, pieces);
          if (!finished) {
            const action = engine.findHint(first, pieces);
            line.textContent = "Now slide " + directions[action.direction][0] + " toward the flag.";
          }
          view.render(first, engine.birds(pieces), {
            reduced: reduced(), won: finished, hint: finished ? null : engine.findHint(first, pieces),
            animation: { start: from, end, direction, landingDirection: direction, path },
            onLanded: finished ? () => {
              if (scratch !== view || !dialog.open) return;
              dialog.dataset.step = "complete";
              line.textContent = "You got me to the flag! Your own puzzle is right where you left it.";
              next.querySelector("span").textContent = welcome.hidden ? "Back to game" : "Back to title";
              exit.hidden = true;
              next.hidden = false;
              next.focus({preventScroll:true});
            } : null
          });
          return true;
        }
      });
      scratch = view;
      view.render(first, engine.birds(pieces), { reduced: reduced(), hint: engine.findHint(first, pieces) });
      element.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
      dialog.scrollTop = 0;
    }

    function leaveLesson(phase) {
      if (replayReturn) { closeReplay(); return; }
      setPhase(phase);
      closeTutorial();
      redrawGuide();
    }

    function advance() {
      switch (dialog.dataset.step) {
        case "hello": showCard("flag"); break;
        case "flag":
          if (replayReturn) startReplayBoard();
          else leaveLesson("slide");
          break;
        case "complete": closeReplay(); break;
      }
    }

    function back() {
      if (dialog.open) {
        if (dialog.dataset.step === "flag") showCard("hello");
        else if (replayReturn) closeReplay();
        else { closeTutorial(); showWelcome(true); }
        return true;
      }
      if (welcome.hidden && document.body.hasAttribute("data-first-slide") && !byId("sheet").open) {
        setPhase("done");
        redrawGuide();
        return true;
      }
      return false;
    }

    start.addEventListener("click", () => {
      welcome.hidden = true;
      game.hidden = false;
      game.inert = false;
      enter();
      const phase = savedPhase();
      if (phase === "hello" || phase === "flag") showCard(phase);
      else if (!byId("sheet").open) game.querySelector('.hb-cell[tabindex="0"]')?.focus({preventScroll:true});
    });
    function replay(backToGame) {
      replayReturn = backToGame;
      welcome.classList.toggle("previewing-lesson", !welcome.hidden);
      exit.textContent = welcome.hidden ? "Back to game" : "Back to title";
      showCard("hello");
    }
    replayStart.addEventListener("click", () => replay(() => {
      showWelcome(true);
      replayStart.focus({preventScroll:true});
    }));
    update.hidden = !navigator.userAgent.includes("PenguinPathsAndroid/");
    update.addEventListener("click", () => location.assign("https://penguin-paths.invalid/app-updates"));
    skip.addEventListener("click", () => leaveLesson("done"));
    exit.addEventListener("click", closeReplay);
    next.addEventListener("click", advance);
    dialog.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      back();
    }, true);
    dialog.addEventListener("cancel", event => { event.preventDefault(); back(); });
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) back();
    });

    return { welcome: showWelcome, hint, prompt, back, replay };
  }

  globalThis.PenguinOnboarding = { create };
})();

