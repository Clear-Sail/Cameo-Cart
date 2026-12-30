/* Cameo Cart — background.js v3.8.0 (Firefox event page).
   Only merges what content scripts report. The sidebar owns planning, tab opening,
   the inspection phases and the reload test, so the primary flow never depends on this waking.
   Write ownership (avoids lost updates): cc.items, cc.readings, cc.added are written here;
   cc.task is written here only to merge search and search-engine results; cc.inspect, cc.inject and cc.reports
   are written by the sidebar.
   Injection: Google, DuckDuckGo, price-history sites and search-engine result pages get no static content
   script. They are read only in tabs a research task opened and listed in cc.inject, injected on each load. */
var api = (typeof browser !== "undefined") ? browser : chrome;
var CAPS = { items:1000, prices:90, scarcity:10, history:50, reviews:30, terms:10, readings:14, added:60 };
var DEFAULTS = { showBadge:true, theme:"paper" };

var queue = Promise.resolve();
function serial(fn){ var p = queue.then(fn); queue = p.catch(function(){}); return p; }
/* one history sample per value per 30 minutes, so page redraws don't flood it */
function thin(list, field){
  var out = [];
  (list||[]).forEach(function(x){
    var l = out[out.length-1];
    if (!l || l[field] !== x[field] || (x.ctx && l.ctx !== x.ctx) || x.at - l.at > 1800000) out.push(x);
  });
  return out;
}
function get(k){ return api.storage.local.get(k); }
function set(o){ return api.storage.local.set(o); }

async function items(){ var r = await get("cc.items"); return r["cc.items"] || {}; }
async function task(){ var r = await get("cc.task"); return r["cc.task"] || null; }
async function settings(){ var r = await get("cc.settings"); return Object.assign({}, DEFAULTS, r["cc.settings"]||{}); }

/* ---------- injection into task tabs ---------- */
var FILES = ["retailers.js","code-reader.js","detectors.js","content.js"];
async function injectTab(tabId, kind){
  try{
    await api.scripting.executeScript({ target:{tabId:tabId}, func:function(k){ window.__ccKind = k; }, args:[kind] });
    await api.scripting.executeScript({ target:{tabId:tabId}, files:FILES });
    try { await api.tabs.sendMessage(tabId, {type:"rescan"}); } catch(_) {}
    return {ok:true};
  }catch(e){ return {ok:false, error:String((e&&e.message)||e)}; }
}
try{
  api.tabs.onUpdated.addListener(function(id, info){
    if (info.status !== "complete") return;
    get("cc.inject").then(function(r){ var k = (r["cc.inject"]||{})[id]; if (k) injectTab(id, k); });
  });
}catch(_){}

async function ungate(tabId){ var r = await get("cc.gate"), g = r["cc.gate"]; if (g && tabId != null && g[tabId]) { delete g[tabId]; await set({"cc.gate": g}); } }
async function saveScan(msg, tabId){
  if (msg.kind === "history") { await saveReading(msg, tabId); return; }
  var it = await items(), f = msg.facts, k = msg.key;
  var p = it[k] || { key:k, url:f.url, asin:f.asin, host:f.host, title:f.title,
    firstSeen:new Date().toISOString(), visits:0, prices:[], scarcity:[], countdown:null };
  p.kind = msg.kind || "product";
  p.url=f.url; p.title=(p.kind==="cart"?"Basket on "+f.host:(f.title||p.title)); p.currency=f.currency||p.currency;
  p.lastSeen=new Date().toISOString(); p.lastPrice=f.price; p.lastWas=f.was;
  p.lastDelivery=f.delivery; p.lastDeliveryFee=f.deliveryFee; p.lastFees=f.fees||[]; p.lastFindings=msg.findings;
  p.lastBlocked=f.deliveryBlocked||null; p.lastSeller=f.seller||null; p.brand=f.brand||null; p.kit=f.kit||null; p.mpn=f.mpn||null; p.lastCode=f.code||null; p.lastUnavailable=f.unavailable||null;
  if(msg.reason==="load") p.visits=(p.visits||0)+1;
  if(msg.next && p.kind!=="cart"){
    p.prices=thin(msg.next.prices,"price").slice(-CAPS.prices);
    p.scarcity=thin(msg.next.scarcity,"count").slice(-CAPS.scarcity);
    p.countdown=msg.next.countdown||null;
    p.urgency=msg.next.urgency||null;
    p.reviewHist=thin(msg.next.reviewHist,"count").slice(-CAPS.reviews);
    p.terms=(msg.next.terms||[]).slice(-CAPS.terms);
  }
  it[k]=p;
  var keys=Object.keys(it);
  if(keys.length>CAPS.items){
    keys.sort(function(a,b){ return new Date(it[a].lastSeen||0)-new Date(it[b].lastSeen||0); });
    keys.slice(0,keys.length-CAPS.items).forEach(function(x){ delete it[x]; });
  }
  await set({"cc.items":it});
  await set({"cc.lastTab":{tabId:tabId,key:k,at:Date.now()}});
  await saveReading(msg, tabId);
  var s=await settings();
  if(s.showBadge && tabId!=null){
    var n=msg.findings.length;
    try{
      await api.action.setBadgeText({tabId:tabId,text:n?String(n):""});
      await api.action.setBadgeBackgroundColor({tabId:tabId,color:n?"#D9481C":"#1F8A4C"});
    }catch(e){}
  }
}

/* product pages opened by a research task: keep every reading, so the sidebar can compare
   the first load with the reload test. Only tabs listed in cc.inspect are recorded. */
async function saveReading(msg, tabId){
  if (tabId == null) return;
  var r = await get(["cc.inspect","cc.readings"]), ins = r["cc.inspect"];
  if (!ins || !ins.entries || !ins.entries.some(function(e){ return e.tabId === tabId; })) return;
  var rd = r["cc.readings"];
  if (!rd || rd.taskId !== ins.taskId) rd = { taskId:ins.taskId, tabs:{} };
  var list = rd.tabs[tabId] || [];
  /* the same reading again (a page redraws itself all the time) is not kept: with 40 pages that would be megabytes */
  var last = list[list.length-1], sig = function(x){ return JSON.stringify([x.facts && Object.assign({}, x.facts, {at:0}), (x.findings||[]).map(function(f){ return f.id + f.name + f.evidence; }), (x.results||[]).length]); };
  if (last && msg.reason !== "load" && last.reason !== "load" && !(msg.facts && msg.facts.pinCheck) && sig(last) === sig(msg)) return;
  list.push({ at:Date.now(), reason:msg.reason, kind:msg.kind||"product", url:msg.facts && msg.facts.url, facts:msg.facts, findings:msg.findings, results:msg.results, wall:msg.wall });
  rd.tabs[tabId] = list.slice(-CAPS.readings);
  await set({"cc.readings":rd});
}

/* a shop is searched a second time with a shorter name in the same tab: ignore what the first results page still sends */
function oldPage(t, tabId, msg){ return !!(t.retry && (t.retry.tabs||[]).indexOf(tabId) !== -1 && !((msg.loadedAt||0) >= t.retry.at)); }
/* a search tab without listings counts as read only once it has had time to load them */
function emptyCounts(t, msg){ return msg.reason !== "load" && Date.now() - (t.startedAt || 0) > 10000; }

/* ---------- script files ----------
   For every page a research or a website check opened, the page being verified, and the page you show ("This page" is open): the
   script files that page has loaded are fetched once more, without cookies, and read as text by code-reader.js. Nothing of them is run or kept, only what was found. The same file is read once for all pages. */
var codeSeen = {}, codeKeys = [], codeBusy = 0, codeLine = [], codeSpent = { id:null, bytes:0 };   /* at most 100 MB for one research */
async function codeTab(tabId){ if (tabId == null) return false; var r = await get(["cc.siteTabs","cc.inspect","cc.shown"]), ins = r["cc.inspect"], id = (ins && ins.taskId) || "page";
  if (codeSpent.id !== id) codeSpent = { id:id, bytes:0 };
  return (r["cc.shown"]||{}).tabId === tabId || (r["cc.siteTabs"]||[]).indexOf(tabId) !== -1 || !!(ins && ins.phase !== "done" && (ins.entries||[]).some(function(e){ return e.tabId === tabId; })); }
function codeSlot(){ return new Promise(function(go){ if (codeBusy < 5) { codeBusy++; go(); } else codeLine.push(go); }); }
function codeFree(){ var n = codeLine.shift(); if (n) n(); else codeBusy--; }
async function codeFile(u){
  await codeSlot(); var ac = new AbortController(), to = setTimeout(function(){ ac.abort(); }, 9000);
  try {
    var r = await fetch(u, { credentials:"omit", cache:"force-cache", referrerPolicy:"no-referrer", signal:ac.signal });
    if (!r.ok || !/javascript|ecmascript|text\/plain|octet-stream/i.test(r.headers.get("content-type") || "javascript") || +(r.headers.get("content-length") || 0) > 6e6) return { u:u, ok:false };
    var t = await r.text(); codeSpent.bytes += t.length; return { u:u, ok:true, kb:Math.round(t.length/1024), facts:CameoCode.read(t) };
  } catch (_) { return { u:u, ok:false }; } finally { clearTimeout(to); codeFree(); } }
function codeOnce(u){ if (!codeSeen[u]) { if (codeSpent.bytes > 1e8) return Promise.resolve({ u:u, ok:false }); codeSeen[u] = codeFile(u); codeKeys.push(u); if (codeKeys.length > 600) delete codeSeen[codeKeys.shift()]; } return codeSeen[u]; }
async function readCode(urls, tabId){
  if (!(await codeTab(tabId))) return {ok:false};
  var out = {}, all = (urls||[]).filter(function(u){ return /^https?:/i.test(u); }).slice(0, 10);
  await Promise.race([Promise.all(all.map(function(u){ return codeOnce(u).then(function(x){ out[u] = x; }); })), new Promise(function(r){ setTimeout(r, 7500); })]);
  return {ok:true, files:all.map(function(u){ return out[u] || { u:u, ok:false }; })}; }

function scanned(msg, tabId){
  if (msg.type === "scanFailed") return set({"cc.diag":{kind:"scanFailed",message:msg.message,url:msg.url,at:Date.now()}}).then(function(){ return {ok:true}; });
  return serial(function(){ return ungate(tabId).then(function(){ return saveScan(msg, tabId); }); }).then(function(){ return {ok:true}; }); }

api.runtime.onMessage.addListener(function (msg, sender) {
  if (!msg || !msg.type) return;
  if (msg.type === "convenienceAutoRead" && msg.item && msg.item.url) {
    return get("cc.autoConvenience").then(async function (r) {
      if (!r["cc.autoConvenience"]) return {ok:false};
      var d=await get("cc.conveniencePrices"), list=d["cc.conveniencePrices"]||[];
      list=[msg.item].concat(list.filter(function(x){return x.url!==msg.item.url;})).slice(0,100);
      await set({"cc.conveniencePrices":list}); return {ok:true};
    });
  }
  var tabId = sender.tab && sender.tab.id;

  if (msg.type === "readCode") return readCode(msg.urls, tabId);

  if (msg.type === "getPrior") {
    return items().then(function(it){
      var x = msg.key && it[msg.key];
      return { prior: x ? {prices:x.prices||[],scarcity:x.scarcity||[],countdown:x.countdown||null,
        urgency:x.urgency||null,reviewHist:x.reviewHist||[],terms:x.terms||[]} : {} };
    });
  }

  /* a check page instead of the product: remembered per tab until the tab shows something else */
  if (msg.type === "gate") return serial(async function(){
    if (tabId == null) return {ok:false};
    var r = await get("cc.gate"), g = r["cc.gate"] || {}, now = Date.now();
    Object.keys(g).forEach(function(k){ if (now - g[k].at > 86400000) delete g[k]; });
    if (!g[tabId] || g[tabId].url !== msg.url) { g[tabId] = { text:String(msg.text||"").slice(0,160), url:msg.url, at:now }; await set({"cc.gate": g}); }
    return {ok:true};
  });
  /* a tab of the website check: read by the check itself, not saved as a page you visited */
  if (msg.type === "scan" || msg.type === "scanFailed") { var mine = msg; return get("cc.siteTabs").then(function(r){ return (r["cc.siteTabs"]||[]).indexOf(tabId) !== -1 ? {ok:true} : scanned(mine, tabId); }); }
  if (msg.type === "added") {
    return serial(async function(){
      var r = await get("cc.added"), l = (r["cc.added"] || []).filter(function(x){ return Date.now() - x.at < 7*86400000; });
      l.push(msg.item); await set({"cc.added": l.slice(-CAPS.added)}); return {ok:true};
    });
  }
  if (msg.type === "getAdded") {
    return get("cc.added").then(function(r){
      var h = String(msg.host||"").replace(/^www\./,"");
      return { prior:{}, added:(r["cc.added"]||[]).filter(function(x){ return String(x.host).replace(/^www\./,"") === h && Date.now() - x.at < 86400000; }) };
    });
  }

  if (msg.type === "injectNow") return injectTab(msg.tabId, msg.kind);

  /* the sidebar gave up waiting for search tabs that never answered; go on with what was read */
  if (msg.type === "searchTimeout") {
    return serial(async function(){
      var t = await task();
      if (t && t.id === msg.taskId && t.status === "running") { t.status = "ready"; t.updatedAt = Date.now(); await set({"cc.task": t}); }
      return {ok:true};
    });
  }

  /* the exact name found nothing at some shops: the sidebar searches those once more with a shorter name */
  if (msg.type === "retrySearch") {
    return serial(async function(){
      var t = await task();
      if (!t || t.id !== msg.taskId || t.status !== "ready" || t.retry) return {ok:false};
      var ids = msg.tabs || [];
      t.retry = { at:Date.now(), q:msg.q, tabs:ids, labels:msg.labels||[] };
      if (ids.length) {
        t.status = "running"; t.startedAt = Date.now();
        t.done = (t.done||[]).filter(function(x){ return ids.indexOf(x) === -1; });
        t.blocked = (t.blocked||[]).filter(function(x){ return ids.indexOf(x) === -1; });
      }
      t.updatedAt = Date.now(); await set({"cc.task": t});
      return {ok:true};
    });
  }

  if (msg.type === "engineResults") {
    return serial(async function(){
      /* a price-history search tab opened during inspection: keep as a reading */
      var r = await get("cc.inspect"), ins = r["cc.inspect"];
      if (ins && ins.entries && ins.entries.some(function(e){ return e.tabId === tabId; })) {
        await saveReading({ reason:msg.reason, kind:"engine", facts:{url:msg.url}, findings:[], results:msg.results||[], wall:msg.wall }, tabId);
        return {ok:true};
      }
      var t = await task();
      if (!t || (t.status !== "running" && t.status !== "ready")) return {ok:false, reason:"no active task"};
      if (t.tabIds && t.tabIds.indexOf(tabId) === -1) return {ok:false, reason:"not a task tab"};
      if (oldPage(t, tabId, msg)) return {ok:false, reason:"from before the second search"};
      t.engine = t.engine || [];
      var seen = {}; t.engine.forEach(function(x){ seen[x.url] = 1; });
      (msg.results||[]).forEach(function(x){ if (x && x.url && !seen[x.url]) { seen[x.url] = 1; t.engine.push(x); } });
      t.none = t.none || {}; if (msg.none) t.none[tabId] = 1; else if ((msg.results||[]).length) delete t.none[tabId];
      t.blocked = t.blocked || []; t.walls = t.walls || [];
      if (msg.blocked && t.blocked.indexOf(tabId) === -1) t.blocked.push(tabId);
      if (msg.wall && t.walls.indexOf(tabId) === -1) t.walls.push(tabId);
      if ((msg.results||[]).length) { t.blocked = t.blocked.filter(function(x){ return x !== tabId; }); t.walls = t.walls.filter(function(x){ return x !== tabId; }); t.got = t.got || {}; t.got[tabId] = 1; }
      t.done = t.done || [];
      if (((msg.results||[]).length || emptyCounts(t, msg)) && t.done.indexOf(tabId) === -1) t.done.push(tabId);
      if (t.tabIds && t.tabIds.length && t.done.length >= t.tabIds.length) t.status = "ready";
      t.updatedAt = Date.now();
      await set({"cc.task": t});
      return {ok:true, merged:(msg.results||[]).length};
    });
  }

  if (msg.type === "searchResults") {
    return serial(function(){ return task().then(async function(t){
      if (!t || (t.status !== "running" && t.status !== "ready")) return {ok:false, reason:"no active task"};
      if (t.tabIds && t.tabIds.length && t.tabIds.indexOf(tabId) === -1) return {ok:false, reason:"not a task tab"};
      if (oldPage(t, tabId, msg)) return {ok:false, reason:"from before the second search"};
      var seen = {};
      (t.results||[]).forEach(function(r){ seen[r.host+":"+r.asin]=1; });
      (msg.results||[]).forEach(function(r){
        if(!r||!r.asin) return;
        var k=r.host+":"+r.asin;
        if(!seen[k]){ seen[k]=1; t.results.push(r); }
      });
      t.none = t.none || {}; if (tabId != null) { if (msg.none) t.none[tabId] = 1; else if ((msg.results||[]).length) delete t.none[tabId]; }   /* the shop itself says it has nothing */
      t.blocked = t.blocked || [];
      if (msg.blocked && tabId != null && t.blocked.indexOf(tabId) === -1) t.blocked.push(tabId);
      t.done = t.done || []; t.walls = t.walls || [];
      if (msg.wall && tabId != null) { if (t.walls.indexOf(tabId) === -1) t.walls.push(tabId); t.gates = t.gates || {}; t.gates[tabId] = String(msg.gate||"").slice(0,160); }
      if ((msg.results||[]).length) { t.blocked = t.blocked.filter(function(x){ return x !== tabId; }); t.walls = t.walls.filter(function(x){ return x !== tabId; }); t.got = t.got || {}; t.got[tabId] = 1; }
      if (tabId != null && ((msg.results||[]).length || emptyCounts(t, msg)) && t.done.indexOf(tabId) === -1) t.done.push(tabId);
      if (t.tabIds && t.tabIds.length && t.done.length >= t.tabIds.length) t.status = "ready";
      t.updatedAt = Date.now();
      await set({"cc.task": t});
      return {ok:true, merged:(msg.results||[]).length};
    }); });
  }
});

api.action.onClicked.addListener(function () {
  if (api.sidebarAction && api.sidebarAction.open) api.sidebarAction.open().catch(function(){});
});

/* tab numbers start again when Firefox does: never read a tab because an earlier session listed its number */
try{ api.runtime.onStartup.addListener(function(){ set({"cc.inject":{}, "cc.gate":{}}); }); }catch(_){}

api.runtime.onInstalled.addListener(function (d) {
  if (d.reason === "install") set({ "cc.settings": DEFAULTS, "cc.items": {} });
});
