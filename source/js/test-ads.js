
(() => {
  "use strict";

  const storageKey = "penguin-ui-study:day:ad-preview:v1";
  const sessionKey = "penguin-ui-study:day:ad-preview:session:v1";
  const formats = {
    off: ["Off", "No ad samples appear."],
    banner: ["Level-list banner", "A non-interactive test banner appears in the level list only."],
    break: ["Between-level break", "A test break can appear after a new win, before the next level is available."]
  };
  const limits = { clears: 3, activeMs: 4 * 60 * 1000, perSession: 2, perDay: 3 };

  function localDay() {
    const date = new Date();
    const pad = n => String(n).padStart(2, "0");
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }

  function count(value) {
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  }

  function settings(raw = {}) {
    const status = ["free", "pending", "owned", "unchecked"].includes(raw.status) ? raw.status : "free";
    const day = localDay();
    return {
      mode: Object.hasOwn(formats, raw.mode) ? raw.mode : "off",
      status,
      receipt: raw.receipt === true || status === "owned",
      clears: Array.isArray(raw.clears) ? [...new Set(raw.clears.filter(Number.isSafeInteger))] : [],
      day,
      dayShows: raw.day === day ? count(raw.dayShows) : 0
    };
  }

  function make(tag, className, words) {
    const el = document.createElement(tag);
    el.className = className;
    if (words) el.textContent = words;
    return el;
  }

  function create({ dialog, button, paragraph, adStageId }) {
    const sheet = document.getElementById("sheet");
    const game = document.querySelector(".game");
    let storageAvailable = true;
    function read(area, key) {
      let value;
      try {
        value = window[area].getItem(key);
      } catch {
        storageAvailable = false;
        return null;
      }
      if (!value) return null;
      try {
        const raw = JSON.parse(value);
        return raw && typeof raw === "object" ? raw : null;
      } catch { return null; }
    }
    function write(area, key, data) {
      try { window[area].setItem(key, JSON.stringify(data)); }
      catch { storageAvailable = false; }
    }
    const savedState = read("localStorage", storageKey);
    let participated = savedState !== null;
    let state = settings(savedState || {});
    const savedSession = read("sessionStorage", sessionKey) || {};
    const session = { activeMs: count(savedSession.activeMs), shows: count(savedSession.shows) };
    let timingFrom = null;
    let eligibleClear = false;
    let currentPage = null;
    let returnToHost = () => sheet.close();

    // Ad counters from v20 can contain protected stage IDs and earlier versions of the same stage.
    // Keep only eligible, distinct campaign slots when continuing a preview.
    function eligibleIds(ids) { return [...new Set(ids.map(adStageId).filter(Number.isSafeInteger))]; }
    state.clears = eligibleIds(state.clears);
    function save() {
      participated = true;
      write("localStorage", storageKey, state);
    }
    function saveSession() {
      if (participated) write("sessionStorage", sessionKey, session);
    }
    function refreshSettings() {
      if (!storageAvailable) return;
      const current = read("localStorage", storageKey);
      if (storageAvailable) {
        state = settings(current || {});
        state.clears = eligibleIds(state.clears);
        participated = current !== null;
      }
    }
    function free() { return state.status === "free" && !state.receipt; }
    function runningBreakStudy() { return state.mode === "break" && free() && !document.hidden; }
    function clock() {
      const now = performance.now();
      if (timingFrom !== null) session.activeMs += Math.max(0, now - timingFrom);
      timingFrom = runningBreakStudy() && !sheet.open && !game.inert &&
        !document.body.classList.contains("won") ? now : null;
    }
    function saveClock() {
      clock();
      // performance.now() may contain sub-millisecond fractions.
      session.activeMs = Math.floor(session.activeMs);
      saveSession();
    }
    function newDay() {
      const day = localDay();
      if (state.day !== day) { state.day = day; state.dayShows = 0; }
    }
    function withinLimits() {
      newDay();
      return storageAvailable && runningBreakStudy() && session.activeMs >= limits.activeMs &&
        session.shows < limits.perSession && state.dayShows < limits.perDay;
    }
    function action(id, caption, callback, primary = false) {
      const el = button(caption, callback, primary);
      el.dataset.adAction = id;
      return el;
    }
    function backButton(callback) { return action("back", "Back", callback, true); }

    function present(view, title, content, actions, back) {
      const marker = make("div", "ad-study-panel");
      marker.dataset.adView = view;
      marker.append(...content);
      currentPage = { marker, back, view };
      dialog(title, [marker], actions, true);
      clock();
    }
    function ownsDialog() {
      return sheet.open && currentPage && currentPage.marker.isConnected;
    }
    function backFromDialog() {
      if (!ownsDialog()) return false;
      const previous = currentPage.back;
      currentPage = null;
      previous();
      return true;
    }
    sheet.addEventListener("cancel", event => {
      if (!ownsDialog()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      backFromDialog();
    }, true);
    sheet.addEventListener("click", event => {
      if (!ownsDialog() || event.target !== sheet) return;
      const box = sheet.getBoundingClientRect();
      if (event.clientX >= box.left && event.clientX <= box.right &&
          event.clientY >= box.top && event.clientY <= box.bottom) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      backFromDialog();
    }, true);
    sheet.addEventListener("close", () => {
      if (!sheet.open) {
        const previous = currentPage;
        currentPage = null;
        if (previous?.view === "break" && previous.marker.isConnected) previous.back();
      }
      clock();
    });

    function studyGroup() {
      const choices = make("div", "ad-format-choices");
      choices.setAttribute("role", "group");
      choices.setAttribute("aria-label", "Preview format");
      for (const [mode, [name]] of Object.entries(formats)) {
        const option = button(name, () => {
          saveClock();
          refreshSettings();
          state.mode = mode;
          eligibleClear = false;
          save();
          showSettings();
          sheet.querySelector('[data-ad-mode="' + mode + '"]')?.focus({ preventScroll: true });
        });
        option.dataset.adMode = mode;
        option.setAttribute("aria-pressed", String(mode === state.mode));
        choices.append(option);
      }
      return choices;
    }
    function statusText() {
      if (state.status === "pending") return "Test purchase pending. Ad previews are paused.";
      if (state.status === "unchecked") return "Local ownership is unchecked. Restore your test purchase.";
      if (!free()) return "Ads removed in this preview.";
      return "Free mode. Every level and hint is available.";
    }
    function statusLine(message) {
      const status = paragraph(message || statusText());
      status.classList.add("ad-study-status");
      status.dataset.adStatus = state.status;
      status.setAttribute("role", "status");
      return status;
    }
    function showSettings() {
      const description = free() ? paragraph(formats[state.mode][1]) : statusLine();
      const content = [
        paragraph("Offline study only. These samples use no real ads, store account or payments."),
        studyGroup(), description
      ];
      const controls = make("div", "ad-study-buttons");
      if (state.mode === "break" && free())
        controls.append(action("preview-break", "Preview a break", () => {
          refreshSettings();
          if (runningBreakStudy()) displayBreak(showSettings, true);
          else showSettings();
        }));
      controls.append(action("removal", "Ad removal preview", () => showRemoval()));
      content.push(controls);
      if (state.mode === "break") {
        const details = make("details", "ad-study-limits");
        details.append(make("summary", "", "Study limits"), paragraph(
          "The first five stages are ad-free. Automatic breaks need three new wins on later stages and four minutes of active play. At most two per tab session and three per local day. The manual preview does not count."
        ));
        content.push(details);
      }
      if (!storageAvailable) content.push(paragraph("This browser could not save the study. Changes may last only on this page."));
      present("settings", "Ad preview", content,
        [action("reset", "Reset preview", showReset), backButton(returnToHost)], returnToHost);
    }
    function open(back) {
      returnToHost = typeof back === "function" ? back : () => sheet.close();
      eligibleClear = false;
      refreshSettings();
      showSettings();
    }
    function showReset() {
      present("reset", "Reset this preview?", [
        paragraph("Clears this browser’s test purchase, format and break counts. Your puzzle progress and settings stay saved.")
      ], [action("back", "Cancel", showSettings), action("confirm-reset", "Reset preview", () => {
        state = settings();
        session.activeMs = 0;
        session.shows = 0;
        timingFrom = null;
        eligibleClear = false;
        save(); saveSession();
        showSettings();
      }, true)], showSettings);
    }
    function showRemoval(message) {
      refreshSettings();
      const controls = [];
      if (free()) controls.push(action("start-purchase", "Simulate purchase", showCheckout));
      if (state.status === "pending") controls.push(action("review-pending", "Review pending test", showPending));
      controls.push(action("restore", "Restore test purchase", () => {
        refreshSettings();
        eligibleClear = false;
        if (state.status === "pending") { showPending(); return; }
        state.status = state.receipt ? "owned" : "free";
        save();
        showRemoval(state.receipt ? "Test purchase restored. Ads are removed." : "No test purchase found in this browser.");
      }));
      if (state.status === "owned") controls.push(action("simulate-reinstall", "Simulate reinstall", () => {
        refreshSettings();
        if (state.status !== "owned") { showRemoval(); return; }
        state.status = "unchecked";
        eligibleClear = false;
        save();
        showRemoval("Local ownership is unchecked. Restore the saved test receipt.");
      }));
      controls.push(backButton(showSettings));
      present("removal", "Ad removal preview", [
        paragraph("This tests one-time removal of all in-game ads. All stages and hints stay free. No price or real transaction is involved."),
        statusLine(message)
      ], controls, showSettings);
    }
    function cancelPurchase() {
      refreshSettings();
      if (!free() && state.status !== "pending") { showRemoval(); return; }
      state.status = "free";
      eligibleClear = false;
      save();
      showRemoval("Test purchase canceled. No charge was made.");
    }
    function completePurchase() {
      refreshSettings();
      if (!free() && state.status !== "pending") { showRemoval(); return; }
      state.receipt = true;
      state.status = "owned";
      eligibleClear = false;
      save();
      showRemoval("Test purchase complete. All ad previews are removed.");
    }
    function showPending() {
      present("pending", "Test purchase pending", [
        statusLine(), paragraph("Choose a simulated outcome, or return here later. No real payment is in progress.")
      ], [
        action("cancel-purchase", "Cancel test purchase", cancelPurchase),
        action("complete-purchase", "Complete test purchase", completePurchase),
        backButton(() => showRemoval())
      ], () => showRemoval());
    }
    function showCheckout() {
      present("checkout", "Simulate ad removal", [
        paragraph("Choose a test result. Nothing is purchased and no store account is contacted.")
      ], [
        action("cancel-purchase", "Cancel test purchase", cancelPurchase),
        action("pending-purchase", "Simulate pending", () => {
          refreshSettings();
          if (!free()) { showRemoval(); return; }
          eligibleClear = false;
          state.status = "pending";
          save();
          showPending();
        }),
        action("complete-purchase", "Complete test purchase", completePurchase)
      ], cancelPurchase);
    }
    function banner() {
      refreshSettings();
      if (state.mode !== "banner" || !free() || document.hidden) return null;
      const panel = make("aside", "ad-study-banner");
      panel.dataset.adBanner = "";
      panel.setAttribute("aria-label", "Non-interactive test ad");
      panel.append(make("strong", "", "Test ad"), make("span", "", "Level-list banner preview"));
      return panel;
    }
    function recordClear(level) {
      eligibleClear = false;
      refreshSettings();
      if (state.mode !== "break") return false;
      saveClock();
      if (!runningBreakStudy() || !level || level.noAdBreak === true ||
          !Number.isSafeInteger(level.id) || state.clears.includes(level.id)) return false;
      newDay();
      state.clears.push(level.id);
      save();
      eligibleClear = state.clears.length % limits.clears === 0 && !sheet.open && withinLimits();
      return eligibleClear;
    }
    function displayBreak(back, manual) {
      const creative = make("div", "ad-study-creative");
      creative.append(make("strong", "", "Test ad"), make("span", "", "Between-level break"));
      present("break", "Ad break preview", [
        creative, paragraph(manual ? "Manual offline sample. This does not use a break allowance." :
          "Offline sample. Your completed level is saved.")
      ], [action("close-break", "Close preview", back, true)], back);
    }
    function showBreak(done) {
      refreshSettings();
      const allowed = eligibleClear && !sheet.open && withinLimits();
      eligibleClear = false;
      if (!allowed) { done(); return false; }
      session.activeMs = 0;
      session.shows++;
      timingFrom = null;
      state.dayShows++;
      save(); saveSession();
      let finished = false;
      function finish() {
        if (finished) return;
        finished = true;
        currentPage = null;
        if (sheet.open) sheet.close();
        done();
      }
      displayBreak(finish, false);
      return true;
    }

    const observer = new MutationObserver(clock);
    observer.observe(sheet, { attributes: true, attributeFilter: ["open"] });
    observer.observe(game, { attributes: true, attributeFilter: ["inert"] });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("visibilitychange", () => {
      saveClock();
      if (document.hidden) {
        eligibleClear = false;
        if (currentPage?.view === "break" && ownsDialog()) backFromDialog();
      }
    });
    window.addEventListener("pagehide", saveClock);
    window.addEventListener("pageshow", clock);
    window.addEventListener("storage", event => {
      if (event.key !== storageKey && event.key !== null) return;
      saveClock();
      refreshSettings();
      eligibleClear = false;
      if (!free() || state.mode !== "banner")
        document.querySelectorAll("[data-ad-banner]").forEach(panel => panel.remove());
      if (ownsDialog()) {
        if (currentPage.view === "break" && !runningBreakStudy()) backFromDialog();
        else if (currentPage.view === "settings") showSettings();
        else if (["removal", "pending", "checkout"].includes(currentPage.view)) showRemoval();
      }
      clock();
    });
    clock();
    return { open, banner, recordClear, showBreak, label: () => "Ad preview" };
  }

  globalThis.PenguinAdPreview = { create };
})();

