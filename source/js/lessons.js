(() => {
  "use strict";
  // Each example takes its moves from the same board and physics as the campaign.
  const lessons = {
    ice: {title:"Sliding on ice", stage:1, mark:"ice", before:"The edge catches a penguin. It keeps a flag only if it stops on that square.", after:["The edge stops Pip right on the flag."]},
    rock: {title:"Rocks", stage:2, mark:"rock", before:"A penguin stops one square before a rock. From there it can turn.", after:["The rock stops Pip in the flag’s column.", "Now the edge catches Pip on the flag."]},
    snow: {title:"Soft snow", stage:3, mark:"snow", before:"Snow catches a penguin in the middle of a slide.", after:["Pip stopped on the snow. The flag is now one turn away.", "Pip can slide off the snow in a new direction."]},
    team: {title:"Catching a friend", stage:4, mark:"friend", before:"One penguin can stand just beyond a flag to catch a friend.", after:["The waiting penguin stops its friend exactly on the flag."]},
    aurora: {title:"Pressure gate", stage:9, mark:"plate-idle", before:"A penguin’s weight opens the gate. Watch the switch as the penguin lands.", after:["The switch sank and the two halves slid apart.", "Its friend is through. The penguin on the switch is still holding the gate open.", "The penguin left the switch and the gate slid shut."]},
    volcanic: {title:"Cracked ice", stage:17, mark:"crack", before:"The ice breaks behind a sliding penguin. See what happens if it stops on a crack.", after:[]},
    wind: {title:"Wind channel", stage:25, mark:"windmark", before:"A gust turns a penguin mid-slide. Look at the way the wind points.", after:["Pip enters from below and the gust carries it to the right."]},
    harbor: {title:"Cargo crate", stage:33, mark:"crate", before:"A sliding penguin pushes a crate one square if there’s room behind it.", after:["The crate moved one square. Pip stopped where the crate was.", "From the crate’s old square, Pip can reach the flag."]},
    grotto: {title:"Twin tunnels", stage:41, mark:"tunnel-mouth", before:"A penguin entering either opening comes out of its twin, still heading the same way.", after:["Pip entered going down and kept sliding down from the far opening."]},
    timber: {title:"Directional grooves", stage:49, mark:"grain-v", before:"Glide along the grooves. Crossing them stops your slide.", after:["Pip crossed the grooves and stopped on the tile.", "Pip followed the grooves through the next tile."]}
  };
  const cssArt = {ice:"--img-ice_plain",rock:"--img-rock_snow",snow:"--img-snow_powder",friend:"--img-friend_idle_s"};
  function main(level) {
    if (level.theme && level.theme !== "morning") return level.theme;
    if (level.penguins.length > 1) return "team";
    if (level.snow?.length) return "snow";
    return level.par === 1 ? "ice" : "rock";
  }
  function at(level,square,state) {
    if (square === level.plate || square === level.gate) return "aurora";
    if (level.cracks?.includes(square)) return "volcanic";
    if (square === level.wind?.cell) return "wind";
    if (square === state.crate) return "harbor";
    if (level.tunnels?.includes(square)) return "grotto";
    if (level.ridges?.[square]) return "timber";
    if (level.snow?.includes(square)) return "snow";
    if (level.rocks.includes(square)) return "rock";
    return null;
  }
  function decorate(button,key) {
    const info=lessons[key];
    button.querySelector(".rule-label").textContent=info.title;
    const swatch=button.querySelector(".rule-swatch");
    swatch.dataset.mark=info.mark;
    swatch.style.backgroundImage=info.mark==="rope"?"":'var('+(cssArt[info.mark]||"--region-"+info.mark)+')';
    button.setAttribute("aria-label","See how it works: " + info.title);
  }
  function open(key, {dialog,button,reduced,done}) {
    const info=lessons[key], e=globalThis.HuddleEngine;
    const risk = key === "volcanic";
    const level = risk ? { revision:20, theme:"volcanic", width:4, height:3, rocks:[], snow:[],
      penguins:["B2"], seats:["D2"], cracks:["C2","B1"] } : globalThis.HUDDLE_LEVELS[info.stage-1];
    let state=e.create(level), step=0, busy=false;
    const holder=document.createElement("div");
    holder.className="rule-example";
    const ice=document.createElement("div");
    ice.className="rule-board";
    ice.setAttribute("aria-hidden","true");
    ice.inert=true;
    const label=document.createElement("p");
    label.className="rule-caption";label.setAttribute("aria-live","polite");label.textContent=info.before;
    const choices=document.createElement("div");choices.className="rule-choices";
    holder.append(ice,label,choices);
    const board=HuddleBoard.create(ice,{
      trace:(from,dir)=>e.trace(level,state,from,dir), motion:(from,dir)=>e.motion(level,state,from,dir),
      preview:(from,dir)=>e.slide(level,state,from,dir)
    });
    function paint(animation=null,landed=null) {
      board.render(level,state.birds,{broken:state.broken,fallen:state.fallen,crate:state.crate,tide:state.tide,
        reduced:reduced(),won:e.isWon(level,state),animation,onLanded:landed});
      // The board is an illustration. All actions are also available as labelled buttons.
      ice.querySelectorAll("button").forEach(tile=>{tile.tabIndex=-1;tile.disabled=true;});
    }
    function reset() {state=e.create(level);step=0;paint();}
    function play(action,text) {
      if(busy)return;
      const old=state, actors=e.motion(level,old,action.start,action.direction);
      const actor=actors[0];
      if(!actor)return;
      busy=true;
      for(const choice of choices.querySelectorAll("button"))choice.disabled=true;
      const landingDirection=actor.landingDirection||actor.direction;
      state=e.advance(level,old,action.start,action.direction);
      const next=state;
      paint({...actor,actors,landingDirection,previousBroken:old.broken,previousBirds:old.birds,previousTide:old.tide,previousCrate:old.crate},()=>{
        if(!ice.isConnected||state!==next)return;
        label.textContent=text;
        paint();
        busy=false;
        for(const choice of choices.querySelectorAll("button"))choice.disabled=false;
      });
    }
    if(risk){
      const practise=(direction,text)=>{if(busy)return;reset();play({start:"B2",direction},text);};
      choices.append(button("Glide across",()=>practise("E","Pip reached solid ice. The gap behind it will stop the next slide.")),
                     button("Stop on a crack",()=>practise("N","Pip stopped on the cracked square. The ice broke under its feet.")));
    }else{
      const watch=button("Show slide",()=>{
        if(busy)return;
        if(step===info.after.length)reset();
        const action=e.findHint(level,state);
        play(action,info.after[step++]);
        watch.textContent=step===info.after.length?"Replay":"Next slide";
      });
      choices.append(watch);
    }
    dialog(info.title,[holder],[button("Back to puzzle",done,true)],false);
    paint();
  }
  globalThis.PenguinLessons=Object.freeze({main,at,decorate,open});
})();
