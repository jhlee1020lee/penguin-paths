(() => {
  "use strict";
  const materials = {
    glacier:"Glacial flutes", basalt:"Banded basalt", shell:"Razor shells", steel:"Station steel"
  };
  const root = document.documentElement;
  function choose(key) {
    if (materials[key]) root.dataset.surface = key;
    else delete root.dataset.surface;
  }
  function makeChoices(change) {
    const group = document.createElement("div");
    group.className = "surface-choices";
    group.setAttribute("role","group");
    group.setAttribute("aria-label","Directional surface");
    for (const [key,label] of Object.entries(materials)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.sample = key;
      const swatch = document.createElement("span");
      swatch.className = "surface-swatch";
      swatch.setAttribute("aria-hidden","true");
      const name = document.createElement("span");
      name.textContent = label;
      button.append(swatch,name);
      button.setAttribute("aria-pressed",String(key === root.dataset.surface));
      button.onclick = () => {
        choose(key);
        group.querySelectorAll("button").forEach(item => item.setAttribute("aria-pressed",String(item === button)));
        change(key);
      };
      group.append(button);
    }
    return group;
  }
  function open({dialog,button,close}) {
    const choices = makeChoices(() => close());
    dialog("Try a surface", [choices], [
      button("Original surface",() => { choose(null); close(); }),
      button("Back",close,true)
    ]);
  }
  function mount() {
    if (!document.getElementById("surface-board")) return;
    const E = globalThis.HuddleEngine;
    const level = {width:4,height:4,penguins:["A2"],seats:["C4"],rocks:["D1","A4"],snow:[],
      revision:20, theme:"timber", ridges:{B2:"H",C2:"V",C3:"V"}};
    let state = E.create(level);
    const field = document.getElementById("surface-board");
    const step = document.getElementById("demo-slide");
    const note = document.getElementById("surface-note");
    const initialNote = "Slide along the grooves. Cross them to stop.";
    const board = HuddleBoard.create(field, {
      move, trace:(c,d)=>E.trace(level,state,c,d), motion:(c,d)=>E.motion(level,state,c,d),
      preview:(c,d)=>E.slide(level,state,c,d), falls:()=>[]
    });
    function render(animation,reset) {
      step.disabled = Boolean(animation);
      board.render(level,state.birds, {reduced:matchMedia("(prefers-reduced-motion: reduce)").matches,
        won:E.isWon(level,state),animation,reset, onLanded:animation ? () => { step.disabled=false; } : null});
      step.textContent = E.isWon(level,state) ? "Replay" : "Show next slide";
    }
    function reset() { state=E.create(level);note.textContent=initialNote;render(null,true); }
    function move(start,direction) {
      const old=state,actors=E.motion(level,state,start,direction);
      if (!actors.length) return false;
      state=E.advance(level,state,start,direction);
      const main=actors[0];
      note.textContent=E.isWon(level,state) ? "The penguin reached the flag." :
        main.end==="C2" && direction==="E" ? "It crossed the vertical grooves and stopped." :
        "Swipe the penguin, or watch its next slide.";
      render({...main,actors,landingDirection:direction,previousBirds:old.birds,previousBroken:old.broken},false);
      return true;
    }
    choose("glacier");
    const choices=makeChoices(()=>{});
    document.getElementById("surface-options").append(choices);
    step.onclick=()=>{
      if(E.isWon(level,state)) { reset(); return; }
      const hint=E.findHint(level,state);
      if(hint) move(hint.start,hint.direction); else reset();
    };
    document.getElementById("demo-reset").onclick=reset;
    reset();
  }
  globalThis.PenguinMaterialStudy={open};
  mount();
})();
