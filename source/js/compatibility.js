
/* The Android WebView ships independently of the OS. Only install APIs absent from this renderer. */
(function () {
  if (!Object.hasOwn) {
    Object.defineProperty(Object, "hasOwn", { configurable: true, writable: true,
      value: function (object, key) { return Object.prototype.hasOwnProperty.call(object, key); }
    });
  }
  if (!Element.prototype.replaceChildren) {
    Object.defineProperty(Element.prototype, "replaceChildren", { configurable: true, writable: true,
      value: function () {
        var content = document.createDocumentFragment();
        for (var i = 0; i < arguments.length; i++) {
          var item = arguments[i];
          content.appendChild(item instanceof Node ? item : document.createTextNode(String(item)));
        }
        while (this.firstChild) this.removeChild(this.firstChild);
        this.appendChild(content);
      }
    });
  }
  if (!("inert" in HTMLElement.prototype)) {
    Object.defineProperty(HTMLElement.prototype, "inert", { configurable: true,
      get: function () { return this.hasAttribute("inert"); },
      set: function (value) { this.toggleAttribute("inert", Boolean(value)); }
    });
    function blockInert(event) {
      if (event.target instanceof Element && event.target.closest("[inert]")) {
        if (event.type === "focusin" && event.target.blur) event.target.blur();
        event.preventDefault(); event.stopImmediatePropagation();
      }
    }
    ["click", "pointerdown", "keydown", "focusin"].forEach(function (name) {
      document.addEventListener(name, blockInert, true);
    });
  }
})();

(() => {
  if (CSS.supports("aspect-ratio", "1 / 1") && CSS.supports("selector(:has(*))")) return;
  const root = document.documentElement;
  root.classList.add("pp-legacy");

  function fitFloe(node, width, height, columns, rows) {
    if (!columns || !rows || width <= 0 || height <= 0) return;
    const w = Math.floor(Math.min(width, height * columns / rows));
    node.style.width = w + "px";
    node.style.height = Math.round(w * rows / columns) + "px";
  }
  let scheduled = false;
  function layout() {
    scheduled = false;
    const sheet = document.getElementById("sheet");
    const catalog = sheet.querySelector(".tcatalog"), index = sheet.querySelector(".dock-index");
    sheet.classList.toggle("pp-library", Boolean(catalog));
    sheet.classList.toggle("pp-index", Boolean(index));
    sheet.classList.toggle("pp-pause", Boolean(sheet.querySelector(".pause-options")));
    const game = document.querySelector(".game"), board = document.getElementById("board");
    if (!game.hidden && board.classList.contains("huddle-board")) {
      const style = getComputedStyle(board);
      const area = board.parentNode;
      fitFloe(board, Math.min(525, area.clientWidth), area.clientHeight,
        Number(style.getPropertyValue("--board-columns")), Number(style.getPropertyValue("--board-rows")));
    }
    const practice = document.querySelector("#tutorial-practice .huddle-board");
    if (practice && practice.clientWidth >= 0) {
      const style = getComputedStyle(practice);
      fitFloe(practice, practice.parentNode.clientWidth, Math.min(200, innerHeight * .32),
        Number(style.getPropertyValue("--board-columns")), Number(style.getPropertyValue("--board-rows")));
    }
    if (sheet.open) {
      for (const floe of sheet.querySelectorAll(".xi-floe")) {
        const holder = floe.closest(".tc-thumb") || floe.closest(".xi-preview");
        if (!holder) continue;
        const small = holder.classList.contains("tc-thumb");
        const columns = Number(floe.style.getPropertyValue("--cols"));
        const rows = Number(floe.style.getPropertyValue("--rows"));
        fitFloe(floe, small ? 48 : Math.min(404, holder.clientWidth * .82), small ? 37 : holder.clientHeight * .80, columns, rows);
      }
    }
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(layout);
  }
  // Observe layout switches and board rebuilds, never our own size writes.
  new MutationObserver(schedule).observe(document.body, {
    subtree:true, childList:true, attributes:true, attributeFilter:["hidden","open","data-view","data-region"]
  });
  addEventListener("resize", schedule);
  schedule();
})();

