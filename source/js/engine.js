(function () {
  "use strict";
  const legacy = globalThis.HuddleEngine;
  const headings = ["N", "E", "S", "W"];
  const reflected = [0, 3, 2, 1];
  const compiled = new WeakMap();
  const empty = Object.freeze([]);
  const fallen = state => state?.fallen ?? empty;

  function distance(a, b, width) {
    return Math.abs(a % width - b % width) + Math.abs(Math.floor(a / width) - Math.floor(b / width));
  }
  function boardFor(level) {
    if (compiled.has(level)) return compiled.get(level);
    const {width, height, seats} = legacy.layout(level);
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
        !Array.isArray(level.penguins) || !Array.isArray(level.rocks) || !seats.length) return null;
    const size = width * height;
    const cells = Array.from({length:size}, (_, p) => legacy.cellAt(p % width, Math.floor(p / width)));
    const index = new Map(cells.map((c, i) => [c, i]));
    const idx = c => index.get(c) ?? -1;
    const cracks = level.cracks || [], shoals = level.shoals || [], tunnels = level.tunnels || [];
    const ridges = level.ridges || {}, snow = level.snow || [];
    const landmarks = [level.plate, level.gate, level.wind?.cell, level.crate].filter(c => c != null);
    if (![seats, level.penguins, level.rocks, snow, cracks, shoals, tunnels].every(Array.isArray) ||
        [seats,level.penguins,cracks,shoals].some(group => new Set(group).size !== group.length) ||
        [...seats,...level.penguins,...level.rocks,...snow,...cracks,...tunnels,...shoals,...landmarks,...Object.keys(ridges)].some(c => !index.has(c)) ||
        [...level.penguins,...landmarks,...cracks,...shoals,...tunnels,...Object.keys(ridges)].some(c => level.rocks.includes(c)) ||
        ((level.plate == null) !== (level.gate == null)) || (level.plate && level.plate === level.gate) ||
        (level.wind && !headings.includes(level.wind.dir)) || (level.crate && level.penguins.includes(level.crate)) ||
        (tunnels.length && (tunnels.length !== 2 || tunnels[0] === tunnels[1])) ||
        (level.rope != null && (!Number.isSafeInteger(level.rope) || level.rope < 1)) ||
        ((level.mirror || level.rope) && level.penguins.length < 2) ||
        (level.mirror && (level.rope || level.crate || level.wind || tunnels.length)) ||
        (tunnels.length && (level.wind || level.crate)) ||
        (shoals.length ? !["high","low"].includes(level.startTide) : level.startTide != null) ||
        Object.values(ridges).some(axis => axis !== "H" && axis !== "V")) return null;

    const rocks = new Set(level.rocks.map(idx)), goals = seats.map(idx);
    const crackIndices = cracks.map(idx);
    const wide = cracks.length > 30;
    const zero = wide ? 0n : 0;
    const bits = cells.map(() => zero);
    crackIndices.forEach((p,i) => { bits[p] = wide ? (1n << BigInt(i)) : (1 << i); });
    const exits = new Map();
    if (tunnels.length) {
      const [a,b] = tunnels.map(idx);
      exits.set(a,b); exits.set(b,a);
    }
    const steps = cells.map((_,p) => {
      const x = p % width, y = Math.floor(p / width);
      return [y ? p-width : -1, x+1<width ? p+1 : -1, y+1<height ? p+width : -1, x ? p-1 : -1]
        .map(v => rocks.has(v) ? -1 : v);
    });
    const stops = cells.map(c => headings.map((_, d) =>
      snow.includes(c) || (ridges[c] === "H" && !(d%2)) || (ridges[c] === "V" && Boolean(d%2))));
    const windCell = idx(level.wind?.cell), windDir = headings.indexOf(level.wind?.dir);
    const rays = cells.map((_, start) => headings.map((_, dir) => {
      const seen = new Set(), route = [];
      let p = start, heading = dir, turned = false;
      while (true) {
        const key = (p*4 + heading)*2 + Number(turned);
        if (seen.has(key)) return {route,loop:true};
        seen.add(key);
        const entry = steps[p][heading];
        if (entry < 0) break;
        const cell = exits.get(entry) ?? entry;
        route.push({entry, cell, heading});
        p = cell;
        if (stops[p][heading]) break;
        if (!turned && p === windCell) { heading = windDir; turned = true; }
      }
      return {route,loop:false};
    }));
    const fields = {
      width, size, cells, index, goals, rocks, bits, wide, zero, cracks, crackIndices, steps, stops, rays,
      plate:idx(level.plate), gate:idx(level.gate), shoals:new Set(shoals.map(idx)), hasTide:Boolean(shoals.length),
      box:idx(level.crate), mirror:Boolean(level.mirror), rope:level.rope || 0, count:level.penguins.length,
      distances:new Map()
    };
    compiled.set(level, fields);
    return fields;
  }

  function create(level) {
    const state = {birds:level.penguins.slice(), broken:[], fallen:[]};
    if (level.crate != null) state.crate = level.crate;
    if (level.shoals?.length) state.tide = level.startTide;
    return state;
  }
  function valid(b, s) {
    if (!b || !s || !Array.isArray(s.birds) || s.birds.length !== b.count ||
        !Array.isArray(s.broken) || !Array.isArray(s.fallen)) return false;
    const {birds,broken,fallen:lost} = s;
    if ([birds,broken,lost].some(a => new Set(a).size !== a.length) ||
        birds.some(c => !b.index.has(c) || b.rocks.has(b.index.get(c))) ||
        broken.some(c => !b.cracks.includes(c)) ||
        lost.some(c => !birds.includes(c) || !broken.includes(c)) ||
        birds.some(c => broken.includes(c) !== lost.includes(c))) return false;
    if (b.hasTide ? !["high","low"].includes(s.tide) : s.tide != null) return false;
    if (b.box >= 0 ? !b.index.has(s.crate) || b.rocks.has(b.index.get(s.crate)) || birds.includes(s.crate) : s.crate != null) return false;
    return !b.rope || distance(b.index.get(birds[0]), b.index.get(birds[1]), b.width) <= b.rope;
  }
  function numeric(b, s) {
    let holes = b.zero;
    for (const c of s.broken) holes |= b.bits[b.index.get(c)];
    return {pieces:s.birds.map(c => b.index.get(c)), holes, box:b.index.get(s.crate) ?? -1, high:s.tide === "high"};
  }
  function finished(b, pieces) { return b.goals.every(p => pieces.includes(p)); }
  function sealed(b, s, p, gateClosed) {
    return Boolean(s.holes & b.bits[p]) || (p === b.gate && gateClosed) || (s.high && b.shoals.has(p));
  }
  function result(b, s, i, end, partner, changed, box) {
    const pieces = s.pieces.slice();
    pieces[i] = end;
    if (partner !== null) pieces[1-i] = partner;
    // Collapse only after all travellers have finished: a second bird can use the
    // same intact ice within this swipe. A resting bird on any crack falls.
    let dead = false;
    if (b.cracks.length) {
      for (const p of pieces) {
        if (!b.bits[p]) continue;
        changed |= b.bits[p];
        dead = true;
      }
    }
    return {pieces, holes:changed, box, high:b.hasTide && !s.high, dead};
  }

  function mirrorMove(b, s, i, d, log) {
    const pieces = s.pieces, mate = 1-i, bd = reflected[d];
    const origin = pieces[i];
    let a = origin, c = pieces[mate];
    let mobileA = true, mobileB = !b.goals.includes(c);
    const gateClosed = b.gate >= 0 && !pieces.includes(b.gate) &&
      !pieces.some((p,j) => p === b.plate && j !== i && (j !== mate || !mobileB));
    let changed = s.holes;
    while (mobileA || mobileB) {
      let nextA = mobileA ? b.steps[a][d] : -1;
      let nextB = mobileB ? b.steps[c][bd] : -1;
      if (nextA >= 0 && (pieces.indexOf(nextA, 2)>=0 || sealed(b,s,nextA,gateClosed))) nextA = -1;
      if (nextB >= 0 && (pieces.indexOf(nextB, 2)>=0 || sealed(b,s,nextB,gateClosed))) nextB = -1;
      if (nextA >= 0 && nextB >= 0 && (nextA === nextB || (nextA === c && nextB === a))) break;
      if (nextA === c && nextB < 0) nextA = -1;
      if (nextB === a && nextA < 0) nextB = -1;
      if (nextA < 0 && a === origin) return null;
      if (nextA >= 0) {
        changed |= b.bits[a]; a = nextA;
        if (log) log.path.push(b.cells[a]);
      }
      if (nextB >= 0) {
        changed |= b.bits[c]; c = nextB;
        if (log) log.partner.push(b.cells[c]);
      }
      mobileA = nextA >= 0 && !b.stops[a][d];
      mobileB = nextB >= 0 && !b.stops[c][bd];
    }
    return a === origin ? null : result(b,s,i,a,c,changed,s.box);
  }
  function transition(b, s, i, d, log) {
    const pieces = s.pieces, origin = pieces[i];
    if (b.goals.includes(origin)) return null;
    if (b.mirror && i<2) return mirrorMove(b,s,i,d,log);
    const gateClosed = b.gate >= 0 && !pieces.includes(b.gate) && s.box !== b.gate &&
      (origin === b.plate || !pieces.includes(b.plate));
    const anchor = b.rope && i<2 ? pieces[1-i] : -1;
    const ray = b.rays[origin][d];
    let end = origin, changed = s.holes, box = s.box, interrupted = false;
    for (const {entry,cell,heading} of ray.route) {
      if (sealed(b,s,entry,gateClosed) || (entry !== origin && pieces.includes(entry)) ||
          (anchor >= 0 && distance(entry,anchor,b.width)>b.rope) ||
          (entry !== cell && (sealed(b,s,cell,gateClosed) || (cell !== origin && pieces.includes(cell)) ||
            (anchor >= 0 && distance(cell,anchor,b.width)>b.rope)))) {
        interrupted = true; break;
      }
      if (entry === box) {
        const beyond = b.steps[box][heading];
        if (beyond >= 0 && !sealed(b,s,beyond,gateClosed) && (beyond === origin || !pieces.includes(beyond))) {
          box = beyond; changed |= b.bits[end]; end = entry;
          if (log) { log.path.push(b.cells[end]); log.heading = heading; }
        }
        interrupted = true; break;
      }
      changed |= b.bits[end];
      end = cell;
      if (entry !== cell) changed |= b.bits[entry];
      if (log) {
        log.heading = heading;
        log.path.push(b.cells[entry]);
        if (cell !== entry) {
          log.warps.push({from:b.cells[entry],to:b.cells[cell],pathIndex:log.path.length-1});
          log.path.push(b.cells[cell]);
        }
      }
    }
    if (end === origin || (ray.loop && !interrupted)) return null;
    return result(b,s,i,end,null,changed,box);
  }
  function moveFor(level, snapshot, from, dir, log) {
    const b = boardFor(level);
    if (!valid(b,snapshot) || snapshot.fallen.length) return null;
    const s = numeric(b,snapshot), i = snapshot.birds.indexOf(from), d = headings.indexOf(dir);
    if (i<0 || d<0 || finished(b,s.pieces)) return null;
    const next = transition(b,s,i,d,log);
    return next && {b,next,i,d};
  }
  function motion(level,s,from,dir) {
    const log = {path:[],partner:[],warps:[]};
    const m = moveFor(level,s,from,dir,log);
    if (!m) return [];
    const {b,next,i,d} = m;
    const primary = {start:from,end:b.cells[next.pieces[i]],direction:dir,path:log.path};
    if (level.wind) primary.landingDirection = headings[log.heading ?? d];
    if (log.warps.length) primary.warps = log.warps;
    const actors = [primary];
    if (log.partner.length) actors.push({start:s.birds[1-i],end:b.cells[next.pieces[1-i]],direction:headings[reflected[d]],path:log.partner});
    return actors;
  }
  function advance(level,s,from,dir) {
    const m=moveFor(level,s,from,dir);
    if (!m) return null;
    const {b,next} = m;
    const birds=next.pieces.map(p => b.cells[p]);
    const broken=b.cracks.filter((_,i) => Boolean(next.holes & b.bits[b.crackIndices[i]]));
    const state={birds,broken,fallen:next.dead ? birds.filter(c => b.cracks.includes(c)) : []};
    if (b.box>=0) state.crate=b.cells[next.box];
    if (b.hasTide) state.tide=next.high ? "high" : "low";
    return state;
  }
  function canonical(b, pieces) {
    const sorted=pieces.slice();
    if (b.rope || b.mirror) {
      if (sorted[0]>sorted[1]) [sorted[0],sorted[1]]=[sorted[1],sorted[0]];
      return sorted.length<4 ? sorted : sorted.slice(0,2).concat(sorted.slice(2).sort((a,c)=>a-c));
    }
    return sorted.sort((a,c)=>a-c);
  }
  function stateKey(b,s) {
    const sorted=canonical(b,s.pieces);
    if (!b.wide && Number.isSafeInteger(b.size**(b.count+Number(b.box>=0)) * 2**(b.cracks.length+Number(b.hasTide)))) {
      let key=s.holes;
      if (b.box>=0) key=key*b.size+s.box;
      if (b.hasTide) key=key*2+Number(s.high);
      for (const p of sorted) key=key*b.size+p;
      return key;
    }
    return [s.holes,s.box,Number(s.high),...sorted].join(":");
  }
  function distancesFrom(b,start) {
    const firstKey=stateKey(b,start);
    if (b.distances.has(firstKey)) return b.distances.get(firstKey);
    const nodes=[{state:start,key:firstKey,parents:[],distance:-1}], ids=new Map([[firstKey,0]]), goals=[];
    for (let at=0;at<nodes.length;at++) {
      const node=nodes[at],s=node.state;
      if (finished(b,s.pieces)) { node.distance=0;goals.push(at);continue; }
      for (let i=0;i<s.pieces.length;i++) {
        if (b.goals.includes(s.pieces[i])) continue;
        for (let d=0;d<4;d++) {
          const next=transition(b,s,i,d);
          if (!next || next.dead) continue;
          const key=stateKey(b,next);
          let id=ids.get(key);
          if (id===undefined) { id=nodes.length;ids.set(key,id);nodes.push({state:next,key,parents:[],distance:-1}); }
          nodes[id].parents.push(at);
        }
      }
    }
    for(let at=0;at<goals.length;at++) {
      const node=nodes[goals[at]];
      for(const parent of node.parents) if(nodes[parent].distance<0) {
        nodes[parent].distance=node.distance+1;
        goals.push(parent);
      }
    }
    for(const node of nodes) b.distances.set(node.key,node.distance);
    return b.distances.get(firstKey);
  }
  function isWon(level,s) {
    const b=boardFor(level);
    return valid(b,s) && !s.fallen.length && b.goals.every(p=>s.birds.includes(b.cells[p]));
  }
  function joined(level,s) {
    const b=boardFor(level);
    return valid(b,s) ? b.goals.filter(p=>s.birds.includes(b.cells[p]) && !s.fallen.includes(b.cells[p])).length : 0;
  }
  function canFinish(level,s) {
    const b=boardFor(level);
    return valid(b,s) && !s.fallen.length && distancesFrom(b,numeric(b,s))>=0;
  }
  function findHint(level,s) {
    const b=boardFor(level);
    if (!valid(b,s) || s.fallen.length) return null;
    const state=numeric(b,s),dist=distancesFrom(b,state);
    if (dist<=0) return null;
    for(let i=0;i<state.pieces.length;i++) for(let d=0;d<4;d++) {
      const next=transition(b,state,i,d);
      if(next && !next.dead && b.distances.get(stateKey(b,next))===dist-1)
        return {start:s.birds[i],direction:headings[d],end:b.cells[next.pieces[i]]};
    }
    return null;
  }
  function same(a,b) { return a.length===b.length && a.every((v,i)=>v===b[i]); }
  function equal(a,b) {
    return same(a.birds,b.birds) && a.broken.length===b.broken.length && a.broken.every(c=>b.broken.includes(c)) &&
      a.fallen.length===b.fallen.length && a.fallen.every(c=>b.fallen.includes(c)) &&
      (a.crate??null)===(b.crate??null) && (a.tide??null)===(b.tide??null);
  }
  function validHistory(level,history) {
    if (!Array.isArray(history) || !history.length) return false;
    const b=boardFor(level);
    if (!valid(b,history[0]) || !equal(create(level),history[0])) return false;
    for(let k=1;k<history.length;k++) {
      const old=history[k-1],next=history[k];
      if (!valid(b,next)) return false;
      const matched=old.birds.some((from,i)=>from!==next.birds[i] && headings.some(dir=>{
        const expected=advance(level,old,from,dir);
        return expected && equal(expected,next);
      }));
      if (!matched) return false;
    }
    return true;
  }
  const revised={create,motion,trace:(l,s,c,d)=>motion(l,s,c,d)[0]?.path || [],
    slide:(l,s,c,d)=>{const m=moveFor(l,s,c,d);return m ? m.b.cells[m.next.pieces[m.i]] : null;},
    advance,isWon,joined,canFinish,findHint,validHistory};
  const api={...legacy,fallen};
  for(const [name,fn] of Object.entries(revised))
    api[name]=(level,...args)=>level?.revision===20 ? fn(level,...args) : legacy[name](level,...args);
  globalThis.HuddleEngine=Object.freeze(api);
  if (typeof module!=="undefined" && module.exports) module.exports=globalThis.HuddleEngine;
})();
