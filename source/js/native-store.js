
(() => {
  "use strict";
  const android = () => globalThis.PuhingStore;
  const apple = () => globalThis.webkit?.messageHandlers?.puhingStore;
  const isRelease = () => globalThis.PENGUIN_DISTRIBUTION === "store" ||
    typeof android()?.postMessage === "function" || typeof apple()?.postMessage === "function";
  function create({dialog, button, paragraph, adStageId}) {
    const sheet = document.getElementById("sheet");
    const game = document.querySelector(".game");
    const key = "penguin-paths:store:ad-cadence:v1";
    const sessionKey = key + ":session";
    const pending = new Map();
    let sequence = 0, view = null, back = null, eligible = false, activeFrom = null, showingAd = false;
    let store = {status:"unknown",price:"",adReady:false,privacyRequired:false};
    let activeMs = 0, sessionShows = 0, availableStorage = true;
    function read(k,area) {
      try { return JSON.parse(window[area].getItem(k) || "{}"); }
      catch { availableStorage = false; return {}; }
    }
    function write(k,v,area) {
      try { window[area].setItem(k,JSON.stringify(v)); } catch { availableStorage = false; }
    }
    function localDay() { return new Date().toDateString(); }
    let data = read(key,"localStorage") || {};
    const oldSession = read(sessionKey,"sessionStorage") || {};
    activeMs = Math.max(0,Number(oldSession.activeMs)||0); sessionShows = Math.max(0,Number(oldSession.shows)||0);
    const clears = new Set((Array.isArray(data.clears) ? data.clears : []).map(adStageId).filter(Number.isSafeInteger));
    function userActive() {
      return store.status === "free" && !document.hidden && !sheet.open && !game.inert && !document.querySelector("#welcome:not([hidden])") &&
        !document.body.classList.contains("won") && !showingAd;
    }
    function clock() {
      const now = performance.now();
      if(activeFrom !== null) activeMs += Math.max(0,now-activeFrom);
      activeFrom = userActive() ? now : null;
    }
    function persist() {
      data.clears = [...clears]; write(key,data,"localStorage");
      write(sessionKey,{activeMs:Math.floor(activeMs),shows:sessionShows},"sessionStorage");
    }
    function limit() {
      if (data.day !== localDay()) { data.day = localDay(); data.shows = 0; }
      return availableStorage && !document.hidden && store.status === "free" && store.adReady &&
        activeMs >= 240000 && sessionShows < 2 && (Number(data.shows)||0)<3;
    }
    function accept(raw) {
      if (!raw || raw.v !== 1 || !["unknown","free","owned","pending"].includes(raw.status)) return;
      clock(); store={status:raw.status,price:typeof raw.price==="string"?raw.price:"",adReady:raw.adReady===true,configured:raw.configured===true,privacyRequired:raw.privacyRequired===true};clock();
      const resolve=pending.get(raw.id);
      if (resolve) { pending.delete(raw.id); resolve(raw.outcome||"unavailable"); }
      else if (view && sheet.open && view.isConnected) draw();
    }
    globalThis.PuhingStoreReply = accept;
    function request(action) {
      const ios = apple(), native = android();
      if (!ios?.postMessage && !native?.postMessage) return Promise.resolve("unavailable");
      const msg={v:1,id:String(++sequence),action};
      return new Promise(resolve=>{
        const timer=setTimeout(()=>{pending.delete(msg.id);resolve("unavailable");},["buy","restore","privacy","ad"].includes(action)?180000:8000);
        pending.set(msg.id,result=>{clearTimeout(timer);resolve(result);});
        try { if(ios?.postMessage) ios.postMessage(msg); else native.postMessage(JSON.stringify(msg)); }
        catch { pending.delete(msg.id);clearTimeout(timer);resolve("unavailable"); }
      });
    }
    let busy = false;
    function draw(message) {
      view=paragraph(busy?"Contacting the store…":message || (store.status==="owned"?"Ads are removed.":store.status==="pending"?"Your purchase is pending. Ads are paused.":store.status==="free"?"Remove between-stage ads with one purchase.":"The store is unavailable. You can keep playing."));
      const actions=[];
      const run=async action=>{
        if(busy)return;
        busy=true;draw();
        const result=await request(action);
        busy=false;
        if(!view?.isConnected || !sheet.open)return;
        const message=result==="cancelled"?"Purchase canceled.":result==="unavailable"?"The store couldn’t finish. Try again later.":action==="restore" && store.status==="free"?"No purchase was found on this store account.":undefined;
        draw(message);
      };
      if(!busy && store.status==="free" && store.price) actions.push(button("Remove ads · "+store.price,()=>run("buy"),true));
      if(!busy && store.status!=="owned")actions.push(button("Restore purchases",()=>run("restore")));
      if(!busy && store.privacyRequired)actions.push(button("Privacy choices",()=>run("privacy")));
      actions.push(button("Back",()=>{view=null;back?.();},true));
      dialog("Ad preferences",[view],actions,true);
    }
    const observer=new MutationObserver(clock);
    for(const [node,attr] of [[sheet,"open"],[game,"inert"],[document.body,"class"],[document.querySelector("#welcome"),"hidden"]]){
      if(node)observer.observe(node,{attributes:true,attributeFilter:[attr]});
    }
    document.addEventListener("visibilitychange",()=>{clock();persist();if(!document.hidden && !showingAd && !busy)request("status");});
    window.addEventListener("pagehide",()=>{clock();persist();});
    request("status");
    return {
      label:()=>store.configured || store.status!=="unknown" || store.price || store.adReady || store.privacyRequired ? "Ad preferences" : null, banner:()=>null,
      open(callback){back=callback;draw();const visible=view;request("status").then(()=>{if(visible===view && view?.isConnected && sheet.open)draw();});},
      recordClear(level) {
        eligible=false;clock();
        const id=adStageId(level.id);
        if(id==null || clears.has(id))return false;
        clears.add(id); persist();
        eligible=clears.size%3===0 && limit();
        return eligible;
      },
      showBreak(done) {
        if(!eligible || !limit()) {eligible=false;done();return false;}
        eligible=false;showingAd=true;clock();
        request("ad").then(result=>{
          showingAd=false;
          if(result==="closed"){activeMs=0;sessionShows++;data.shows=(Number(data.shows)||0)+1;persist();}
          done();clock();
        });
        return true;
      }
    };
  }
  globalThis.PenguinStore = {isRelease,create};
})();

