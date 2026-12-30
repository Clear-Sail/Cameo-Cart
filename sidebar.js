"use strict";
var api = (typeof browser !== "undefined") ? browser : chrome;
var HOSTS = CameoRetailers.SITES.map(function(s){ return s.host; });
var ENG = CameoRetailers.ENGINES, HIST = CameoRetailers.HISTORY;
var S = { items:{}, settings:{}, task:null, history:[], grants:{}, tab:null, host:null, key:null, picked:{}, pickedEng:{},
  inspect:null, readings:null, reports:{}, view:null, nearby:null, anchor:null, lastA:null, lastCtx:null, live:null, open:{}, site:null, checks:{} };
var VERSION = "3.8.0";
var DEF_SET = { showBadge:true, theme:"paper", channel:"any", inspect:true, pagesMax:40, reloadTest:true,
  engines:{google:true, duckduckgo:true}, history:true, cat:"any", currency:"any", pin:"", radius:5, pinCheck:true,
  currencyAuto:true, useLive:false, siteLoc:true, oneOk:true, closeTabs:true,
  siteCheck:true, siteMax:10, basketTest:true, siteMaxOne:25, siteCart:true };
var ALL_SITES = "*://*/*";   /* asked for with the plan, so matching web results can be opened without a second approval */
var T = { readMs:35000, settleMs:9000, reloadAfterMs:65000, retestMs:30000, searchMs:45000, histSettleMs:8000, histEmptyMs:12000, pinMs:35000, nearSettleMs:6000, gateMs:8000, nearLookMs:170000, liveMaxAgeMs:600000 };
var TABS_MAX = 8, SHOP_TABS = 2;   /* product pages open at the same time, in all and per website; a page is closed once it has been read */
var NEAR_MAX = 4;   /* nearest chains whose websites are searched */
/* OpenStreetMap: Nominatim names an area (pincode or live location); Overpass lists the stores in it, with two backup
   servers when the main one is busy. India Post's public pincode directory names a pincode OpenStreetMap doesn't know. */
var OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
var OSM_ORIGINS = ["*://nominatim.openstreetmap.org/*", "*://overpass-api.de/*", "*://overpass.private.coffee/*", "*://overpass.kumi.systems/*", "*://api.postalpincode.in/*"];
/* the currency selector: "Anything", the common ones (as in v8.4.3), then every currency the browser knows */
var CURRENCIES = (function(){
  var l=["INR","USD","GBP","EUR","CAD","AUD","NZD","JPY","CNY","KRW","SGD","HKD","AED","SAR","ZAR","BRL","MXN","CHF","SEK","NOK","DKK","PLN","IDR","MYR","THB","PHP","VND","TRY","PKR","BDT","LKR","NPR","NGN","KES","EGP","ILS","TWD"];
  try{ Intl.supportedValuesOf("currency").forEach(function(c){ if(l.indexOf(c)===-1) l.push(c); }); }catch(_){}
  return l; })();

function $(s){ return document.querySelector(s); }
function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){
  return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
function pat(h){ return "*://*."+h.replace(/^www\./,"")+"/*"; }
function hostOf(u){ try{ return new URL(u).hostname; }catch(_){ return null; } }
function supported(h){ return !!h && HOSTS.some(function(x){ return h===x||h.endsWith("."+x); }); }
function searchUrl(h,q,cat){ return CameoRetailers.searchUrl(h,q,cat); }
function fmt(iso){ if(!iso) return "—"; try{ return new Date(iso).toLocaleString(); }catch(_){ return String(iso); } }
function money(n,c){ if(n==null) return "Not disclosed";
  try{ return new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD"}).format(n); }catch(_){ return String(n); } }
function unitTxt(u,c){ return u?money(Math.round(u.per*100)/100,c)+u.unit:""; }
function validPin(p){ return /^[1-9]\d{5}$/.test(String(p||"")); }
var COUNTRY_CURRENCY={IN:"INR",US:"USD",GB:"GBP",UK:"GBP",CA:"CAD",AU:"AUD",NZ:"NZD",JP:"JPY",CN:"CNY",KR:"KRW",SG:"SGD",HK:"HKD",AE:"AED",SA:"SAR",ZA:"ZAR",BR:"BRL",MX:"MXN",CH:"CHF",SE:"SEK",NO:"NOK",DK:"DKK",PL:"PLN",ID:"IDR",MY:"MYR",TH:"THB",PH:"PHP",VN:"VND",TR:"TRY",PK:"PKR",BD:"BDT",LK:"LKR",NP:"NPR",NG:"NGN",KE:"KES",EG:"EGP",IL:"ILS",TW:"TWD",RU:"RUB",UA:"UAH",AR:"ARS",CL:"CLP",CO:"COP",PE:"PEN",UY:"UYU",CR:"CRC",GH:"GHS",TZ:"TZS",UG:"UGX",MA:"MAD",DZ:"DZD",TN:"TND",ET:"ETB",QA:"QAR",KW:"KWD",BH:"BHD",OM:"OMR",IS:"ISK",CZ:"CZK",HU:"HUF",RO:"RON",BG:"BGN",HR:"EUR",CY:"EUR",EE:"EUR",FI:"EUR",FR:"EUR",DE:"EUR",GR:"EUR",IE:"EUR",IT:"EUR",LV:"EUR",LT:"EUR",LU:"EUR",MT:"EUR",NL:"EUR",PT:"EUR",SK:"EUR",SI:"EUR",ES:"EUR",AT:"EUR",BE:"EUR"};
function currencyForCountry(code){ return COUNTRY_CURRENCY[String(code||"").toUpperCase()]||null; }
/* live location: Firefox's own location service, only after you pressed "Use my live location" and allowed it */
function liveOn(){ return !!(S.settings.useLive&&S.live&&isFinite(S.live.lat)&&isFinite(S.live.lon)); }
function liveGeo(){ return liveOn()?{lat:S.live.lat, lon:S.live.lon, acc:S.live.acc||null}:null; }
/* what a website may get when it asks where you are: your position rounded to about 100 m */
function siteGeo(g){ return g&&isFinite(g.lat)&&isFinite(g.lon)?{lat:Math.round(g.lat*1000)/1000, lon:Math.round(g.lon*1000)/1000, acc:Math.max(100,g.acc||0)}:null; }
function ago(t){ var s=Math.max(0,Math.round((Date.now()-t)/1000)); return s<60?"just now":s<3600?Math.round(s/60)+" min ago":Math.round(s/3600)+" h ago"; }
function catLabel(id){ return (CameoRetailers.CATS.filter(function(c){ return c.id===id; })[0]||{label:"Anything"}).label; }
/* the type picked, or for "Anything" the type the search words suggest (used only to choose nearby chains) */
function effCat(q){ var c=S.settings.cat||"any"; return c!=="any"?c:(CameoAnalysis.guessCat(q||"")||"any"); }
function nearOn(){ return !!S.settings.pinCheck&&(validPin(S.settings.pin)||liveOn()); }
/* where you are, for the websites research opens: your live location and / or your pincode */
function whereNow(){ var c=S.settings.currency||"any", pin=validPin(S.settings.pin)&&(c==="any"||c==="INR")?String(S.settings.pin):null, g=liveGeo();
  return (pin||g)?{pin:pin, geo:g, place:(liveOn()&&S.live.place)||null, countryCode:(liveOn()&&S.live.countryCode)||null}:null; }
/* why a shop is left out of the plan: it does not sell the type picked, or prices in another currency */
function siteOff(s){
  var cat=S.settings.cat||"any", cur=S.settings.currency||"any";
  if(cat!=="any"&&!CameoRetailers.sells(s,cat)) return "Doesn't sell "+catLabel(cat);
  if(cur!=="any"&&s.cur&&s.cur!==cur) return "Prices in "+s.cur;
  return null; }
function fillCur(list){ (list||[]).forEach(function(r){ if(r&&!r.currency){ var site=CameoRetailers.byHost(r.host); r.currency=(site&&site.cur)||(CameoRetailers.chainOfHost(r.host)?"INR":null); } }); return list; }
/* Results are redrawn whenever a research tab reports. An expanded section (the findings under a listing, the
   "Not recommended" list…) stays expanded, and an identical redraw is skipped, so nothing collapses under you. */
document.addEventListener("toggle",function(e){ var d=e.target; if(!d||!d.dataset||!d.dataset.dk) return; if(d.open) S.open[d.dataset.dk]=1; else delete S.open[d.dataset.dk]; },true);
function setHTML(el,html){ if(!el||el._h===html) return; el.innerHTML=html; el._h=html;
  Array.prototype.forEach.call(el.querySelectorAll("details[data-dk]"),function(d){ if(S.open[d.dataset.dk]) d.open=true; }); }
function dk(s){ return ' data-dk="'+esc(s)+'"'; }
function toast(m){ var t=$("#toast"); t.textContent=m; t.classList.add("on");
  clearTimeout(toast._t); toast._t=setTimeout(function(){ t.classList.remove("on"); },Math.min(9000,Math.max(2600,String(m).length*60))); }

function status(kind,title,body){
  var el=$("#status");
  el.className="status"+(kind?" "+kind:"");
  $("#statusTitle").textContent=title;
  $("#statusBody").textContent=body||"";
}
function fail(msg){ status("err","Something went wrong",String(msg)); toast(String(msg)); }

window.addEventListener("error",function(e){ fail("Script error: "+(e.message||e)); });
window.addEventListener("unhandledrejection",function(e){ fail("Promise error: "+((e.reason&&e.reason.message)||e.reason)); });

/* ---------- storage helpers (sidebar owns the task) ---------- */
function read(k){ return api.storage.local.get(k); }
/* the settings as saved: the console that does the research may not be the one where they were changed */
async function setNow(){ return Object.assign({},DEF_SET,(await read("cc.settings"))["cc.settings"]||{}); }
function write(o){ return api.storage.local.set(o); }
async function getTask(){ var r=await read("cc.task"); return r["cc.task"]||null; }
async function putTask(t){ await write({"cc.task":t}); }
async function getHist(){ var r=await read("cc.history"); return r["cc.history"]||[]; }
async function getInspect(){ var r=await read("cc.inspect"); return r["cc.inspect"]||null; }
async function putInspect(x){ S.inspect=x; await write({"cc.inspect":x}); }
async function getReadings(){ var r=await read("cc.readings"); return r["cc.readings"]||null; }
function hostBase(h){ return String(h||"").replace(/^www\./,""); }
function uniq(a){ return a.filter(function(x,i){ return x&&a.indexOf(x)===i; }); }
function engById(id){ return ENG.filter(function(e){ return e.id===id; })[0]||null; }
/* one lock for every read-modify-write of cc.inspect made here (the 2 s tick, approvals, stop) */
var lockQ=Promise.resolve();
/* one at a time, also across consoles: a sidebar in each window (or a console tab) shares the same saved research */
function locked(fn){ var p=lockQ.then(function(){ return navigator.locks?navigator.locks.request("cc-research",fn):fn(); }); lockQ=p.catch(function(){}); return p; }
/* cc.inject (sidebar-owned): tabs a research task opened that get scripts injected on every load */
var injQ=Promise.resolve();
function markInject(map, reset){
  injQ=injQ.then(async function(){
    var cur=reset?{}:((await read("cc.inject"))["cc.inject"]||{});
    Object.keys(map).forEach(function(k){ cur[k]=map[k]; });
    await write({"cc.inject":cur});
    Object.keys(map).forEach(function(k){ api.runtime.sendMessage({type:"injectNow",tabId:parseInt(k,10),kind:map[k]}).catch(function(){}); });
  }).catch(function(){});
  return injQ; }
/* research tabs open behind your page, in the window you are using */
async function openTab(t,url){
  try{ return await api.tabs.create(t.windowId!=null?{windowId:t.windowId,url:url,active:false}:{url:url,active:false}); }
  catch(_){ return await api.tabs.create({url:url,active:false}); } }
/* tab numbers are only valid until Firefox (or this add-on) restarts: a task remembers the session it was opened in,
   and tabs are never closed by number in another one */
async function sessId(){
  try{ var r=await api.storage.session.get("cc.sess"); if(r["cc.sess"]) return r["cc.sess"];
    var v=Date.now().toString(36)+Math.random().toString(36).slice(2,8); await api.storage.session.set({"cc.sess":v}); return v; }catch(_){ return "none"; } }
/* close the tabs this research opened, and only those: never your own page, the page being verified, or the window */
async function closeTabs(t){
  if(!t||!t.sess||t.sess!==await sessId()) return 0;
  var ins=await getInspect(), ids=(t.tabIds||[]).slice(), keep=[t.homeTab, t.anchor?t.anchor.tabId:null];
  if(ins&&ins.taskId===t.id) (ins.entries||[]).forEach(function(e){ if(e.role!=="anchor"&&e.tabId!=null) ids.push(e.tabId); });
  ids=ids.filter(function(x,i,a){ return x!=null&&a.indexOf(x)===i&&keep.indexOf(x)===-1; });
  await write({"cc.inject":{}});
  var open=[]; for(var i=0;i<ids.length;i++){ try{ open.push(await api.tabs.get(ids[i])); }catch(_){} }
  if(!open.length) return 0;
  var mine=open.map(function(x){ return x.id; });
  /* Firefox closes a window with its last tab: if you closed your own tabs meanwhile, open an empty one first */
  try{ if(t.windowId!=null){ var all=await api.tabs.query({windowId:t.windowId}); if(all.length&&all.every(function(x){ return mine.indexOf(x.id)!==-1; })) await api.tabs.create({windowId:t.windowId}); } }catch(_){}
  /* looking at a research tab: go back to the page you started from */
  if(open.some(function(x){ return x.active&&x.windowId===t.windowId; })&&t.homeTab!=null){ try{ await api.tabs.update(t.homeTab,{active:true}); }catch(_){} }
  try{ await api.tabs.remove(mine); }catch(_){ for(var j=0;j<mine.length;j++){ try{ await api.tabs.remove(mine[j]); }catch(_e){} } }
  return mine.length; }

/* ---------- tabs ---------- */
Array.prototype.forEach.call(document.querySelectorAll(".tb"),function(b){
  b.addEventListener("click",function(){
    Array.prototype.forEach.call(document.querySelectorAll(".tb"),function(x){ x.classList.remove("on"); });
    Array.prototype.forEach.call(document.querySelectorAll(".pane"),function(x){ x.classList.remove("on"); });
    b.classList.add("on");
    $("#pane-"+b.dataset.tab).classList.add("on");
    markShown();
    if(b.dataset.tab==="saved") renderSaved();
    if(b.dataset.tab==="settings") renderPerms();
  });
});

/* ---------- grants ---------- */
async function loadGrants(){
  try{ S.grants.all=!!(await api.permissions.contains({origins:[ALL_SITES]})); }catch(_){ S.grants.all=false; }
  for(var i=0;i<HOSTS.length;i++){
    var h=HOSTS[i];
    try{ S.grants[h]=!!(await api.permissions.contains({origins:[pat(h)]})); }
    catch(_){ S.grants[h]=false; }
  }
  for(var j=0;j<ENG.length;j++){
    try{ S.grants["eng:"+ENG[j].id]=!!(await api.permissions.contains({origins:ENG[j].origins})); }catch(_){ S.grants["eng:"+ENG[j].id]=false; }
  }
  for(var k=0;k<HIST.length;k++){
    try{ S.grants["hist:"+HIST[k].host]=!!(await api.permissions.contains({origins:HIST[k].origins})); }catch(_){ S.grants["hist:"+HIST[k].host]=false; }
  }
}
function renderChips(){
  var html="";
  CameoRetailers.SITES.forEach(function(s){
    var h=s.host, on=S.picked[h]!==undefined?S.picked[h]:!!s.dflt, off=siteOff(s); S.picked[h]=on;
    html+='<label class="chip'+(on?" sel":"")+(off?" off":"")+(S.grants[h]?" granted":"")+'" data-host="'+esc(h)+'" title="'+
      esc(off?off+" — left out of the search":(s.channel==="online"?"Online only":"Online + physical stores"))+'"><span class="dot"></span>'+esc(s.label)+(s.channel==="online"?"":" 🏬")+'</label>';
  });
  $("#sitePick").innerHTML=html;
  var eh="";
  ENG.forEach(function(e){
    var on=S.pickedEng[e.id]!==undefined?S.pickedEng[e.id]:!!(S.settings.engines||{})[e.id]; S.pickedEng[e.id]=on;
    eh+='<label class="chip'+(on?" sel":"")+(S.grants["eng:"+e.id]?" granted":"")+'" data-eng="'+esc(e.id)+'" title="Search '+esc(e.label)+', then open the shop pages it finds"><span class="dot"></span>'+esc(e.label)+'</label>';
  });
  $("#enginePick").innerHTML=eh;
}
$("#enginePick").addEventListener("click",function(e){
  var c=e.target.closest("[data-eng]"); if(!c) return;
  var id=c.dataset.eng; S.pickedEng[id]=!S.pickedEng[id];
  S.settings.engines=Object.assign({},S.settings.engines||{}); S.settings.engines[id]=S.pickedEng[id]; saveSettings();
  renderChips();
});
$("#sitePick").addEventListener("click",function(e){
  var c=e.target.closest("[data-host]"); if(!c) return;
  var h=c.dataset.host; S.picked[h]=!S.picked[h]; renderChips(); renderPrefNote();
});

/* ---------- PLAN (runs here, no background needed) ---------- */
async function planIt(){
  var q=$("#q").value.trim();
  if(!q){ status("err","Nothing to search","Type a product name first."); $("#q").focus(); return; }
  if(S.settings.useLive&&(!liveOn()||Date.now()-(S.live.at||0)>T.liveMaxAgeMs)){
    try{
      var liveAsked=api.permissions.request({permissions:["geolocation"],origins:["https://nominatim.openstreetmap.org/*"]});
      if(!(await liveAsked)) throw new Error("Firefox did not grant location access.");
      await locateMe(true);
    }catch(e){ toast("Live location unavailable: "+geoErr(e)); }
  }
  var cat=S.settings.cat||"any", cur=S.settings.currency||"any", left=[], hosts=[];
  HOSTS.filter(function(h){ return S.picked[h]; }).forEach(function(h){ var s=CameoRetailers.byHost(h), off=siteOff(s); if(off) left.push(s.label+" ("+off.toLowerCase()+")"); else hosts.push(h); });
  var engines=ENG.filter(function(e){ return S.pickedEng[e.id]; });
  if(!hosts.length&&!engines.length){ status("err","Nothing selected",left.length?"The shops you picked don't fit: "+left.join(", ")+". Pick another shop or a search engine.":"Tap at least one shop or search engine above."); return; }
  var enc=encodeURIComponent(q), rg=cur!=="any"?(CameoRetailers.REGION[cur]||null):null;
  var anchor=S.anchor||null;   /* set by "Verify this price"; cleared when the plan is cancelled or the task ends */
  /* a page being verified, or a typed model number: that very product comes first. A shop that finds nothing for a long
     name, or for one with extra words ("best … for students under 60000"), is searched once more with the short name */
  var clean=anchor?q:CameoAnalysis.cleanQuery(q), exact=!!anchor||CameoAnalysis.isFullName(q), short=exact||CameoAnalysis.isLong(clean)?CameoAnalysis.shortQuery(clean):clean;
  if(short&&short.toLowerCase()===q.toLowerCase()) short=null;
  var where=whereNow();
  /* websites get your live position rounded to about 100 m (enough for their delivery check), never the exact one */
  var siteWhere=where?{pin:where.pin, place:where.place, geo:siteGeo(where.geo)}:null;
  var t={ id:Date.now().toString(36), query:q, exact:exact, short:short, hosts:hosts, engines:engines.map(function(e){ return e.id; }),
    urls:hosts.map(function(h){ return searchUrl(h,q,cat!=="any"?cat:null); }).concat(engines.map(function(e){ return e.url(enc,rg); })),
    roles:hosts.map(function(){ return "shop"; }).concat(engines.map(function(){ return "engine"; })),
    status:"proposed", results:[], engine:[], done:[], blocked:[], walls:[], tabIds:[], windowId:null,
    cat:cat, currency:cur, left:left, anchor:anchor,
    loc:S.settings.siteLoc!==false&&siteWhere?siteWhere:null,
    nearby:nearOn()&&where?{pin:where.pin, geo:where.geo, place:where.place, countryCode:where.countryCode, radius:S.settings.radius||5, cat:effCat(q)}:null,
    options:{ inspect:!!S.settings.inspect, pages:S.settings.pagesMax||40, reloadTest:!!S.settings.reloadTest,
      history:!!S.settings.history||!!anchor,
      site:!!S.settings.siteCheck||!!S.settings.basketTest, siteMax:S.settings.siteCheck?S.settings.siteMax||10:1, cart:!!S.settings.basketTest },
    createdAt:new Date().toISOString() };
  await putTask(t);
  S.task=t; S.view=null;
  S.noAll=false;
  status("ok","Plan ready","Review the tabs below, then Approve & open. You approve once.");
  render();
}

/* ---------- APPROVE: grant, then open visible tabs ---------- */
/* every origin the plan needs, asked for in one Firefox prompt */
function taskOrigins(t){
  var o=(t.hosts||[]).map(pat);
  (t.engines||[]).forEach(function(id){ var e=engById(id); if(e) o=o.concat(e.origins); });
  if(t.options&&t.options.history){ o=o.concat(engById("duckduckgo").origins); HIST.forEach(function(h){ o=o.concat(h.origins); }); }
  if(t.nearby){ o=o.concat(OSM_ORIGINS,engById("duckduckgo").origins); CameoRetailers.chainsFor(t.nearby.cat,t.query).forEach(function(c){ o=o.concat(c.origins); }); }
  if(t.anchor&&t.anchor.host) o.push(pat(t.anchor.host));
  if(askAll(t)) o.push(ALL_SITES);
  return uniq(o); }
/* which shops Google and DuckDuckGo will find is not known yet, so one approval has to cover any site */
function askAll(t){ return !!((t.engines||[]).length&&S.settings.oneOk!==false&&!S.noAll); }
async function approve(){
  var t=S.task;
  if(!t||t.status!=="proposed"){ fail("No plan waiting for approval."); return; }
  if(S.site&&S.site.state==="running"){ toast("A website check is still running (This page). Wait for it or stop it first."); return; }
  // Must be the first async call: Firefox drops the click "gesture" after any await.
  var asked=api.permissions.request({origins:taskOrigins(t)});
  $("#approveBtn").disabled=true;
  status("busy","Asking Firefox for access…","One prompt covers the whole research.");
  try{
    if(!(await asked)){
      $("#approveBtn").disabled=false;
      if(askAll(t)){ S.noAll=true; render();
        status("err","Access not granted","Nothing was opened. To allow only the sites named below, press Approve & open again; I will then ask once more before opening pages the web search finds."); }
      else status("err","Access not granted","Nothing was opened. You can approve again any time.");
      return;
    }
    await loadGrants(); renderChips();

    status("busy","Opening tabs…","In this window, behind the page you are on.");
    var home=null; try{ home=(await api.tabs.query({active:true,currentWindow:true}))[0]||null; }catch(_){}
    t.windowId=home?home.windowId:null; t.homeTab=home?home.id:null; t.sess=await sessId();
    /* empty tabs first, so every tab number is known before the first page answers; then each goes to its address */
    var tabIds=[], slot=[], inject={};
    for(var i=0;i<t.urls.length;i++){
      try{ var tb=await openTab(t,"about:blank"); tabIds.push(tb.id); slot.push(i); if((t.roles||[])[i]==="engine") inject[tb.id]="engine"; }catch(_){}
    }
    if(!tabIds.length){
      $("#approveBtn").disabled=false;
      fail("Firefox refused to open tabs. Try again, or open one manually.");
      return;
    }
    t.tabIds=tabIds; t.slot=slot; t.status="running";
    t.results=[]; t.engine=[]; t.done=[]; t.blocked=[]; t.walls=[]; t.got={}; t.none={}; t.gates={}; t.startedAt=Date.now();
    await putTask(t); S.task=t;
    await putInspect(null);
    await markInject(inject,true);   /* Google / DuckDuckGo tabs: read only because this task opened them */
    for(var k=0;k<tabIds.length;k++){ try{ await api.tabs.update(tabIds[k],{url:t.urls[slot[k]]}); }catch(_){} }
    if(t.nearby) findNearby(t);       /* OpenStreetMap: stores near your pincode (runs while the tabs load) */
    $("#approveBtn").disabled=false;
    status("ok","Tabs open","Reading "+tabIds.length+" tab(s) behind your page. You can keep browsing.");
    render();
    pokeSoon();
  }catch(e){
    $("#approveBtn").disabled=false;
    fail((e&&e.message)||e);
  }
}
/* from 11 s on, a search tab with no listings counts as read */
function pokeSoon(){ [2600,6000,11000].forEach(function(ms){ setTimeout(function(){ pokeTabs(); },ms); }); }

/* the exact name can be too long for a shop's own search: shops (and search engines) where nothing matched it are
   searched once more, in the same tab, with the short name: brand, series, sizes and model number */
async function retryShort(t){
  var tabs=[], labels=[], urls=[], ok=function(r){ var rv=CameoAnalysis.relevanceOf(r.title||"",r.engine?null:r.url,t.query,t.cat,t.exact); return rv.ok||CameoAnalysis.specOnly(rv); };
  var rg=t.currency&&t.currency!=="any"?(CameoRetailers.REGION[t.currency]||null):null;
  (t.tabIds||[]).forEach(function(id,k){
    var i=(t.slot||[])[k]; if(i==null||(t.walls||[]).indexOf(id)!==-1) return;
    if((t.roles||[])[i]==="engine"){ var en=engById((t.engines||[])[i-(t.hosts||[]).length]); if(!en) return;
      if((t.engine||[]).some(function(r){ return r.engine===en.label&&!r.sponsored&&ok(r); })) return;
      tabs.push(id); labels.push(en.label); urls.push(en.url(encodeURIComponent(t.short),rg)); }
    else { var h=t.hosts[i]; if((t.results||[]).some(function(r){ return hostBase(r.host).slice(-h.length)===h&&ok(r); })) return;
      tabs.push(id); labels.push((CameoRetailers.byHost(h)||{}).label||h); urls.push(searchUrl(h,t.short,t.cat!=="any"?t.cat:null)); }
  });
  var r=await api.runtime.sendMessage({type:"retrySearch",taskId:t.id,q:t.short,tabs:tabs,labels:labels});
  if(!r||!r.ok||!tabs.length) return;
  for(var j=0;j<tabs.length;j++){ try{ await api.tabs.update(tabs[j],{url:urls[j]}); }catch(_){} }
  pokeSoon(); }

async function pokeTabs(){
  var t=await getTask();
  if(!t||!t.tabIds) return;
  for(var i=0;i<t.tabIds.length;i++){
    try{ await api.tabs.sendMessage(t.tabIds[i],{type:"rescan"}); }catch(_){}
  }
}

/* the end of a research: save it, close its tabs, show the results. Runs by itself once everything has been read
   (only in the console that drives the research), or when you press Finish early or Stop. */
async function endTask(st,why){
  var t=await getTask(); if(!t||(t.status!=="running"&&t.status!=="ready")||S.ending===t.id) return;
  S.ending=t.id; S.endedHere=t.id;
  try{
    var early=!researchDone(t,await getInspect()), walls=(t.walls||[]).length, sj=await getSite();
    if(sj&&sj.state==="running"&&sj.taskId===t.id){   /* the website check ends too; a product it put in a basket is taken out first */
      if(sj.cart) status("busy","Finishing the website check…","If a test product is in a basket, it is taken out first."); await siteStop(true); }
    await finalize(t,st);
    var shut=st==="stopped"||(await setNow()).closeTabs!==false, n=(shut?await closeTabs(t):0)+(((await getInspect())||{}).shut||0);
    var tail=(n?" "+n+" research tab"+(n===1?"":"s")+" closed.":shut?"":" The research tabs are still open.")+(walls?" "+walls+" search tab"+(walls===1?"":"s")+" showed a check or error page and could not be read; open that site yourself, do what it asks, then search again.":"");
    /* kept with the task, so every open console (the sidebar and a console tab) says the same */
    var msg=why?{kind:"",title:"Research ended",body:why+" What was read is kept below."}
      :st==="stopped"?{kind:"ok",title:"Stopped",body:"What was read is kept below."+tail}
      :early?{kind:"ok",title:"Finished early",body:"Saved to History."+tail}
      :{kind:"ok",title:"Research complete",body:inspSummary2(t)+" Saved to History."+tail};
    var now=await getTask(); if(now&&now.id===t.id){ now.endMsg=msg; await putTask(now); S.task=now; }
    showEnd(msg,st);
  } finally { S.ending=null; }
}
function showEnd(m,st){
  status(m.kind,m.title,m.body);
  if(st==="complete"&&$("#pane-research").classList.contains("on")) setTimeout(function(){ if(!S.view&&!$("#resBox").classList.contains("hidden")) $("#resBox").scrollIntoView({behavior:"smooth",block:"start"}); },350); }
function inspSummary2(t){ var ins=S.inspect&&S.inspect.taskId===t.id?S.inspect:null; return ((t.results||[]).length+" listings"+(ins?" · "+inspSummary(ins):"")).replace(/\.$/,"")+"."; }
function stopTask(){ return endTask("stopped"); }
function finishTask(){ return endTask("complete"); }
/* what the plan promised after the search tabs */
function wantsMore(t){ var o=t.options||{}; return !!(o.inspect||(t.engines||[]).length||o.history||t.nearby||t.anchor); }
/* Recommendations are held back until this is true: every search tab read, every page opened from the
   shops and the web search read (or given up on), price history, nearby stores and reload tests done.
   Finish early and Stop are your own decision to look at what was read so far. */
function researchDone(t,ins){
  if(!t) return false;
  if(t.status==="complete"||t.status==="stopped") return true;
  if(t.status!=="ready"||(t.short&&!t.retry)) return false;
  if(ins&&ins.taskId===t.id) return ins.phase==="done";
  return !wantsMore(t); }
/* shops and search engines that showed nothing at all: "no match" would be wrong to say about them */
function gapsOf(t){
  return (t.tabIds||[]).map(function(id,k){
    var i=(t.slot||[])[k]; if(i==null) return null;
    var eng=(t.roles||[])[i]==="engine", h=t.hosts[i], en=eng?engById((t.engines||[])[i-(t.hosts||[]).length]):null, label=en?en.label:(CameoRetailers.byHost(h)||{}).label||h;
    if(eng&&!en) return null;
    return (t.got||{})[id]||(t.none||{})[id]?null:{label:label, url:(t.urls||[])[i]||null, why:(t.gates||{})[id]||((t.walls||[]).indexOf(id)!==-1?"a check page":null)}; }).filter(Boolean); }
/* where was looked: shown when the exact product was found nowhere else */
function lookedOf(t){ var shops=[], eng=[]; (t.tabIds||[]).forEach(function(id,k){ var i=(t.slot||[])[k]; if(i==null||!((t.got||{})[id]||(t.none||{})[id])) return;
    if((t.roles||[])[i]==="engine"){ var en=engById((t.engines||[])[i-(t.hosts||[]).length]); if(en) eng.push(en.label); } else shops.push((CameoRetailers.byHost(t.hosts[i])||{}).label||t.hosts[i]); });
  return {shops:shops, engines:eng, web:(t.engine||[]).length}; }
/* the website checks this research made, by website */
async function sitesOf(t){ var all=await getChecks(), out={}; Object.keys(all).forEach(function(k){ if(all[k].taskId===t.id) out[k]=all[k]; }); return out; }
function gapHtml(g){
  if(!g||!g.length) return "";
  return 'No listings could be read at '+g.map(function(x){ return '<b>'+esc(x.label)+'</b>'+(x.why?' (its page said “'+esc(x.why)+'”)':''); }).join(", ")+
    '. That does not prove that the product isn’t there. '+g.filter(function(x){ return x.url; }).map(function(x){ return '<button class="mini" type="button" data-openurl="'+esc(x.url)+'">Search '+esc(x.label)+' yourself</button>'; }).join(" "); }
async function finalize(t,st){
  t.partial=!researchDone(t,await getInspect()); t.gaps=gapsOf(t); t.looked=lookedOf(t);
  var cks=await sitesOf(t), hs={}; Object.keys(cks).forEach(function(k){ hs[k]=checkSlim(cks[k]); });
  t.status=st; t.finishedAt=new Date().toISOString();
  var h=await getHist();
  var g=await gather(), N=await getNearby(), res=taskResults(t);
  var Nh=N&&N.taskId===t.id?Object.assign({},N):null; if(Nh){ delete Nh.lat; delete Nh.lon; }   /* history never keeps your coordinates */
  if(t.nearby&&t.nearby.geo){ t.nearby.geo=null; t.nearby.live=true; }   /* nor does the finished task */
  if(t.loc&&t.loc.geo){ t.loc.geo=null; t.loc.live=true; }
  if(Nh) await write({"cc.nearby":Nh});
  h.unshift({id:t.id,query:t.query,when:t.finishedAt,hosts:t.hosts,engines:t.engines||[],cat:t.cat||"any",currency:t.currency||"any",exact:!!t.exact,anchor:t.anchor||null,
    count:res.length+g.extra.length,results:res,extra:g.extra,insp:g.insp,hist:g.hist,near:g.near,loc:g.loc,nearby:Nh,partial:t.partial,gaps:t.gaps,looked:t.looked,sites:hs});
  /* 40 pages with all their findings add up: older searches keep their results and the strong findings */
  h.forEach(function(x,i){ if(i<4||x.slim||!x.insp) return; x.slim=true; Object.keys(x.insp).forEach(function(k){ var v=x.insp[k]; if(v.findings) v.findings=v.findings.filter(function(f){ return CameoAnalysis.isFlag(f)||f.trapCost||f.costUnknown; }).slice(0,8); if(v.retestFacts) v.retestFacts=null; }); });
  h=h.slice(0,50); while(h.length>5&&JSON.stringify(h).length>6e6) h.pop();
  await write({"cc.history":h,"cc.inject":{}});
  S.anchor=null;
  await putTask(t);
  await locked(async function(){ var ins=await getInspect(); if(!ins||ins.taskId!==t.id) return;
    if(ins.phase!=="done"){ ins.phase="done"; ins.stopped=true; if(ins.engine&&ins.engine.state==="pending") ins.engine.state="skipped"; }
    (ins.entries||[]).forEach(function(e){ if(e.geo) e.geo=null; if(e.lgeo) e.lgeo=null; });
    await putInspect(ins); });
  S.task=t; S.history=await getHist(); render();
}

/* ---------- INSPECT: open the best candidates' product pages, read them, reload-test them ---------- */
function candidates(t){
  var A=CameoAnalysis.analyse(fillCur(taskResults(t)),{channel:S.settings.channel||"any",query:t.query,cat:t.cat,currency:t.currency,exact:t.exact,strict:!!t.anchor});
  var pool=A.ordered.filter(function(r){ return A.others.indexOf(r)===-1&&r.price>0&&r.url&&!r.manual; });
  /* a listing whose title only leaves out the size or speed: its own page can settle whether it is the exact product */
  if(t.exact) pool=(A.closest?[]:pool).concat((A.unrelated||[]).filter(function(r){ return r.unrelSoft&&r.price>0&&r.url&&!r.manual; }),A.closest?pool:[]);
  /* spread over the models found and over the shops: the next page is of the model and the shop that had the fewest so far */
  var per={}, mod={}, out=[], max=(t.options&&t.options.pages)||40, left=pool.slice(0,400);
  while(left.length&&out.length<max){ var b=0, bv=1e9; left.forEach(function(r,i){ var v=(mod[r.group||""]||0)+(per[hostBase(r.host)]||0)*0.8+i*0.002+(r.sponsored?0.5:0); if(v<bv){ bv=v; b=i; } });
    var x=left.splice(b,1)[0]; mod[x.group||""]=(mod[x.group||""]||0)+1; per[hostBase(x.host)]=(per[hostBase(x.host)]||0)+1; out.push(x); }
  out.closest=!!A.closest;   /* nothing matched: these are the closest listings */
  return out;
}
/* the task's shop results, without the page being verified (that one is read from your own tab) */
function sameItem(r,a){ return !!a&&hostBase(r.host)===hostBase(a.host)&&String(r.asin||"").toUpperCase()===String(a.id||"").toUpperCase(); }
function taskResults(t){ return (t.results||[]).filter(function(r){ return !sameItem(r,t.anchor); }); }
async function startInspect(t){
  var opt=t.options||{};
  var list=opt.inspect?candidates(t):[];
  var ins={taskId:t.id, query:t.query, phase:"reading", startedAt:Date.now(), reloadTest:!!opt.reloadTest, entries:[]};
  /* "Verify this price": your own tab is read once more (never reloaded, never typed into) */
  if(t.anchor){ var a=t.anchor;
    ins.entries.push({key:a.key, id:a.id, role:"anchor", url:a.url, host:a.host, store:((CameoRetailers.byHost(a.host)||{}).label||hostBase(a.host)), title:a.title, state:"open", openedAt:Date.now(), tabId:a.tabId}); }
  ins.closest=!!list.closest;
  await putInspect(ins);
  if(t.anchor) api.runtime.sendMessage({type:"injectNow",tabId:t.anchor.tabId,kind:"product"}).catch(function(){});
  /* the pages are shared between the shops searched and what Google and DuckDuckGo found */
  var max=opt.pages||40, ec=(t.engines||[]).length?engineCandidates(t,list):{list:[],skipped:[]};
  if(list.length+ec.list.length>max){ var web=Math.min(ec.list.length,Math.max(Math.ceil(max*0.35),max-list.length)); ec.list.slice(web).forEach(function(r){ ec.skipped.push({engine:r.engine,rank:r.rank,url:r.url,title:r.title,why:"over the limit of "+max+" pages"}); }); ec.list=ec.list.slice(0,web); var cl0=list.closest; list=list.slice(0,max-web); list.closest=cl0; }
  list.forEach(function(r){ ins.entries.push(withLoc(t,{key:r.host+":"+r.asin, role:"shop", url:r.url, host:r.host, store:r.store||r.host, price:r.price, title:r.title, state:"queued", tabId:null})); });
  await putInspect(ins);
  /* Google / DuckDuckGo results: shop pages that match the search. Opened straight away when the plan's approval covered
     them; asked for once more only if you allowed the named sites alone */
  if((t.engines||[]).length){
    ins.closest=(list.closest||!list.length)&&(!ec.list.length||!!ec.closest);
    ins.engine={state:ec.list.length?"pending":"none", list:ec.list, skipped:ec.skipped, found:(t.engine||[]).length, walls:(t.walls||[]).length};
    if(ec.list.length){
      var have=false; try{ have=await api.permissions.contains({origins:engineOrigins(ec.list)}); }catch(_){}
      if(have&&(await setNow()).oneOk!==false){ ins.engine.state="approved"; ins.engine.auto=true; await openEngine(t,ins); }
    }
    await putInspect(ins);
  }
  if(opt.history) await startHistory(t,ins,list.length?list:candidates(t));
  if(t.nearby){ var N=await getNearby(); if(N&&N.taskId===t.id&&N.state!=="looking") await startNearby(t,ins,N); }
  if(!ins.entries.length&&!(ins.engine&&ins.engine.state==="pending")&&!t.nearby){ ins.phase="done"; ins.note="Nothing to inspect: no matching listing with a product link and a price."; }
  await openQueued(t,ins);
  await putInspect(ins);
  status("busy","Inspecting pages…","Reading "+ins.entries.length+" page(s) for genuine price, deceptive design and price history.");
}

/* opens waiting pages while there is room: a few at a time, and never more than two of one website at once */
async function openQueued(t,ins){
  var busy=0, per={}; ins.entries.forEach(function(e){ if(e.tabId==null||e.shut||["shop","engine","near"].indexOf(e.role)===-1||!(e.state==="open"||(e.state==="read"&&!e.idle))) return; busy++; var h=rootHost(e.host); per[h]=(per[h]||0)+1; });
  var n=0; for(var i=0;i<ins.entries.length&&busy<TABS_MAX;i++){ var e=ins.entries[i]; if(e.state!=="queued") continue; var h=rootHost(e.host); if((per[h]||0)>=SHOP_TABS) continue;
    e.state="open"; e.openedAt=Date.now(); try{ e.tabId=(await openTab(t,e.url)).id; }catch(_){ e.state="failed"; e.why="Firefox refused to open the tab."; continue; }
    busy++; n++; per[h]=(per[h]||0)+1; await putInspect(ins); if(e.role==="engine"){ var m={}; m[e.tabId]="product"; await markInject(m); } }
  return n; }
/* a page that has been read is closed right away, so that 40 pages never stand open together. Not the one you are looking at */
async function retire(t,ins){
  if((await setNow()).closeTabs===false||(t.sess||null)!==await sessId()) return 0;
  var n=0; for(var i=0;i<ins.entries.length;i++){ var e=ins.entries[i]; if(e.shut||e.tabId==null||e.role==="anchor"||e.tabId===t.homeTab||!(e.state==="done"||(e.state==="failed"&&["shop","engine","near"].indexOf(e.role)!==-1))) continue;
    try{ var tb=await api.tabs.get(e.tabId); if(tb.active) continue; await api.tabs.remove(e.tabId); }catch(_){ } e.shut=true; n++; }
  if(n) ins.shut=(ins.shut||0)+n; return n; }
/* the reload test takes a minute per page: it is kept for the first pages and for those that show a countdown, stock or viewer claim */
function worthReload(ins,e,sp){ if(e.rt!=null) return e.rt; var pg=ins.entries.filter(function(x){ return x.role==="shop"||x.role==="engine"; }), l=sp.first[sp.first.length-1], claim=!!(l&&l.facts&&l.facts.code&&l.facts.code.claim);
  e.rt=pg.filter(function(x){ return x.rt; }).length<10&&(claim||pg.indexOf(e)<6); return e.rt; }

/* ---------- search-engine results: which ones are worth opening ---------- */
/* a product page research opened: set your location on it (live location or pincode), if you asked for that */
function withLoc(t,e){ if(t.loc){ e.loc=true; e.pin=t.loc.pin||null; e.geo=t.loc.geo||null; } return e; }
function normUrl(u){ try{ var x=new URL(u); x.hash=""; ["utm_source","utm_medium","utm_campaign","utm_term","utm_content","gclid","srsltid","ref"].forEach(function(k){ x.searchParams.delete(k); }); return x.href; }catch(_){ return u; } }
function engineCandidates(t, shopList){
  var R=CameoRetailers, q=t.query, max=(t.options&&t.options.pages)||40;
  var have={}; (shopList||[]).forEach(function(r){ if(r.url) have[normUrl(r.url)]=1; });
  var known={}; (t.results||[]).forEach(function(r){ known[hostBase(r.host)+":"+r.asin]=1; });
  var lanes={}, order=[], skipped=[], seen={}, closes=[], usedClose=false;
  (t.engine||[]).forEach(function(r){
    var h=hostOf(r.url), why=null, rv=null; if(!h) return;
    var nu=normUrl(r.url); if(seen[nu]) return; seen[nu]=1;
    var k=R.kindOf(r.url);
    if(r.sponsored) why="sponsored — ads are never opened";
    else if(k==="engine") why="another search page";
    else if(k==="history") why="price-history site — used in the price-history step";
    else if((why=R.notShopWhy(r.url,r.title))){ /* a comparison, review, news or social site: nothing to buy, nothing to deliver */ }
    else if(supported(h)&&k!=="product") why="a shop search page — that shop is searched directly";
    else if(supported(h)&&known[hostBase(h)+":"+R.idOf(r.url)]) why="already in that shop's results";
    else if(have[nu]) why="already being inspected";
    else if(t.anchor&&normUrl(t.anchor.url)===nu) why="the page you are verifying";
    if(!why){
      rv=CameoAnalysis.relevance(r.title||"",q,t.cat,t.exact);
      if(!rv.ok&&r.snippet&&rv.soft){ var rv2=CameoAnalysis.relevance((r.title||"")+" "+r.snippet,q,t.cat,t.exact); if(rv2.ok) rv=rv2; }
      /* search engines cut titles short: when only a size or speed is missing, the page itself decides */
      if(!rv.ok&&t.exact&&CameoAnalysis.specOnly(rv)) rv={ok:true, maybe:true};
      if(!rv.ok){ why=rv.reason||"didn't match your search";
        var cl=t.anchor||CameoAnalysis.catMismatch(r.title||"",t.cat)?null:CameoAnalysis.closeness(r.title||"",r.url,q,t.cat); if(cl){ why="close, but different: "+cl.text; closes.push({close:cl,r:r}); } }
      else { var cm=CameoAnalysis.catMismatch(r.title||"",t.cat); if(cm) why=cm; }
    }
    if(why){ skipped.push({engine:r.engine,rank:r.rank,url:r.url,title:r.title,why:why}); return; }
    if(!lanes[r.engine]){ lanes[r.engine]=[]; order.push(r.engine); }
    lanes[r.engine].push(rv.maybe?Object.assign({maybe:true},r):r);
  });
  /* no result anywhere is what was typed: the closest ones are opened */
  if(!order.length&&closes.length&&(!(shopList||[]).length||shopList.closest)){ usedClose=true;
    CameoAnalysis.closest(closes).forEach(function(c){ var r=c.r; if(!lanes[r.engine]){ lanes[r.engine]=[]; order.push(r.engine); } lanes[r.engine].push(r); skipped=skipped.filter(function(z){ return z.url!==r.url; }); }); }
  order.forEach(function(en){ lanes[en]=lanes[en].filter(function(r){ return !r.maybe; }).concat(lanes[en].filter(function(r){ return r.maybe; })); });
  /* interleave the engines by rank, at most 3 pages per site */
  var out=[], per={}, more=true;
  for(var i=0;more&&out.length<max;i++){
    more=false;
    order.forEach(function(en){ var r=lanes[en][i]; if(!r) return; more=true; if(out.length>=max) return;
      var hb=hostBase(hostOf(r.url)); if((per[hb]||0)>=3){ skipped.push({engine:r.engine,rank:r.rank,url:r.url,title:r.title,why:"already opening 3 pages from this site"}); return; }
      per[hb]=(per[hb]||0)+1; out.push(r); });
  }
  order.forEach(function(en){ lanes[en].forEach(function(r){ if(out.indexOf(r)===-1&&!skipped.some(function(z){ return z.url===r.url; })) skipped.push({engine:r.engine,rank:r.rank,url:r.url,title:r.title,why:"over the limit of "+max+" result pages"}); }); });
  return {list:out, skipped:skipped, closest:usedClose};
}
function engineOrigins(list){ return uniq(list.map(function(r){ return CameoRetailers.originOf(r.url); })); }
async function openEngine(t,ins){
  ins.engine.state="opening"; await putInspect(ins);
  for(var i=0;i<ins.engine.list.length;i++){
    var r=ins.engine.list[i], h=hostOf(r.url), id=CameoRetailers.idOf(r.url)||("r"+r.rank), site=CameoRetailers.byHost(h);
    var e=withLoc(t,{key:h+":"+id, id:id, role:"engine", url:r.url, host:h, store:site.label||hostBase(h), title:r.title, source:r.engine+" #"+r.rank, state:"queued", tabId:null});
    if(ins.entries.some(function(x){ return x.key===e.key; })) continue;
    ins.entries.push(e);
  }
  ins.engine.state="opened"; ins.phase="reading"; await openQueued(t,ins); await putInspect(ins);
}

/* ---------- nearby stores: OpenStreetMap around you, then each chain's own website ----------
   The only requests Cameo Cart makes itself, all after you approved the plan: your pincode (or your live location,
   rounded to about 100 m) to nominatim.openstreetmap.org, India Post's pincode directory if OpenStreetMap doesn't
   know the pincode, and the area's rounded coordinates to an Overpass server (three, one after another) to list stores. */
async function getNearby(){ var r=await read("cc.nearby"); return r["cc.nearby"]||null; }
function haversine(a,b,c,d){ var p=Math.PI/180, x=Math.pow(Math.sin((c-a)*p/2),2)+Math.cos(a*p)*Math.cos(c*p)*Math.pow(Math.sin((d-b)*p/2),2); return 2*6371*Math.asin(Math.sqrt(x)); }
async function fetchJson(url,opt,ms){
  var ac=new AbortController(), to=setTimeout(function(){ ac.abort(); },ms||20000);
  try{ var r=await fetch(url,Object.assign({signal:ac.signal,credentials:"omit",cache:"no-store"},opt||{}));
    if(!r.ok) throw new Error("HTTP "+r.status); return await r.json(); }
  finally{ clearTimeout(to); } }
/* a pincode's area: OpenStreetMap's postcode index, then OpenStreetMap by name, then India Post's public pincode directory
   (it names the post office, which OpenStreetMap then places). Cached for 30 days. */
async function geocodePin(pin,tried){
  var cache=(await read("cc.geo"))["cc.geo"]||{};
  if(cache[pin]&&Date.now()-cache[pin].at<30*864e5){ tried.push("pincode area from this device's 30-day cache"); return cache[pin]; }
  var base="https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&addressdetails=1&", j=null, via="OpenStreetMap postcode";
  try{ j=await fetchJson(base+"postalcode="+encodeURIComponent(pin),null,20000); }catch(e){ tried.push("OpenStreetMap postcode search failed ("+errText(e)+")"); }
  if(!j||!j.length){ via="OpenStreetMap by name"; try{ await sleep(1100); j=await fetchJson(base+"q="+encodeURIComponent(pin+", India"),null,20000); }catch(e){ tried.push("OpenStreetMap search failed ("+errText(e)+")"); } }
  if(j&&j.length&&!(j[0].address&&String(j[0].address.postcode||"").replace(/\s/g,"")===pin)&&!/postcode/.test(String(j[0].type||j[0].addresstype||""))&&via==="OpenStreetMap by name") j=null;   /* a random place that happens to contain the digits */
  if(!j||!j.length){
    try{
      var ip=await fetchJson("https://api.postalpincode.in/pincode/"+encodeURIComponent(pin),null,15000), po=ip&&ip[0]&&ip[0].PostOffice&&ip[0].PostOffice[0];
      if(po){ tried.push("India Post: "+po.Name+", "+po.District+", "+po.State);
        await sleep(1100); via="India Post + OpenStreetMap";
        j=await fetchJson(base+"q="+encodeURIComponent([po.Name,po.District,po.State,"India"].filter(Boolean).join(", ")),null,20000);
        if(!j||!j.length){ await sleep(1100); j=await fetchJson(base+"q="+encodeURIComponent([po.District,po.State,"India"].filter(Boolean).join(", ")),null,20000); } }
      else tried.push("India Post does not list pincode "+pin);
    }catch(e){ tried.push("India Post lookup failed ("+errText(e)+")"); }
  }
  if(!j||!j.length) return null;
  var a=j[0], ad=a.address||{}, g={lat:parseFloat(a.lat), lon:parseFloat(a.lon), at:Date.now(), via:via,
    place:uniq([ad.suburb||ad.neighbourhood||ad.village||ad.town, ad.city||ad.state_district||ad.county, ad.state]).join(", ")||String(a.display_name||"").split(",").slice(0,3).join(",")};
  if(!isFinite(g.lat)||!isFinite(g.lon)) return null;
  tried.push("area found via "+via);
  cache[pin]=g; await write({"cc.geo":cache}); return g; }
function errText(e){ return (e&&e.name==="AbortError")?"timed out":String((e&&e.message)||e).slice(0,80); }
function sleep(ms){ return new Promise(function(r){ setTimeout(r,ms); }); }
/* stores of the chains around a point: Overpass (three servers, one after another), else Nominatim, chain by chain */
async function storesAround(g,radiusM,chains,tried,cat,countryCode){
  var re=chains.map(function(c){ return c.osm; }).join("|").replace(/["\\]/g,"");
  var a="(around:"+Math.round(radiusM)+","+g.lat.toFixed(5)+","+g.lon.toFixed(5)+")";
  var q='[out:json][timeout:25];(nwr'+a+'["shop"]["name"~"'+re+'",i];nwr'+a+'["shop"]["brand"~"'+re+'",i];nwr'+a+'["amenity"="pharmacy"]["name"~"'+re+'",i];nwr'+a+'["amenity"="pharmacy"]["brand"~"'+re+'",i];);out center 400;';
  for(var i=0;i<OVERPASS.length;i++){
    var host=hostOf(OVERPASS[i]);
    try{
      var j=await fetchJson(OVERPASS[i],{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:"data="+encodeURIComponent(q)},30000);
      if(!j||!Array.isArray(j.elements)) throw new Error("no store list in the answer");
      if(!j.elements.length&&j.remark&&/error|timed out|out of memory/i.test(j.remark)) throw new Error(String(j.remark).slice(0,60));
      tried.push("stores listed by "+host);
      return {source:host, list:j.elements.map(function(el){ var tg=el.tags||{};
        return {name:tg.name||"", brand:tg.brand||"", lat:el.lat!=null?el.lat:(el.center||{}).lat, lon:el.lon!=null?el.lon:(el.center||{}).lon,
          osm:"https://www.openstreetmap.org/"+el.type+"/"+el.id,
          addr:uniq([[tg["addr:housenumber"],tg["addr:street"]].filter(Boolean).join(" "),tg["addr:suburb"]||tg["addr:neighbourhood"],tg["addr:city"]]).join(", ")}; })};
    }catch(e){ tried.push(host+" failed ("+errText(e)+")"); }
  }
  /* every Overpass server failed: ask Nominatim for each chain's name inside the area (one request a second, as its rules ask) */
  var dLat=radiusM/111000, dLon=radiusM/(111000*Math.max(0.2,Math.cos(g.lat*Math.PI/180))), out=[], n=0;
  var vb=[(g.lon-dLon).toFixed(4),(g.lat+dLat).toFixed(4),(g.lon+dLon).toFixed(4),(g.lat-dLat).toFixed(4)].join(",");
  /* chains whose main line is the product type go first (only 8 are asked, to stay within Nominatim's rules) */
  var order=chains.slice().sort(function(a,b){ return (cat&&a.cats[0]!==cat?1:0)-(cat&&b.cats[0]!==cat?1:0); });
  for(var k=0;k<order.length&&n<8;k++,n++){
    try{ if(n) await sleep(1100);
      var r=await fetchJson("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&countrycodes="+encodeURIComponent(String(countryCode||"in").toLowerCase())+"&bounded=1&viewbox="+vb+"&q="+encodeURIComponent(order[k].q||order[k].label),null,15000)||[];
      r.forEach(function(x){ if(!/^(shop|amenity|building)$/.test(String(x.category||"shop"))) return;   /* a road or an office named after the chain is not a store */
        var nm=x.name||String(x.display_name||"").split(",")[0];
        out.push({name:nm, brand:"", lat:parseFloat(x.lat), lon:parseFloat(x.lon), osm:"https://www.openstreetmap.org/"+x.osm_type+"/"+x.osm_id, addr:String(x.display_name||"").split(",").slice(1,4).join(",").trim()}); });
    }catch(e){ tried.push("Nominatim search for "+order[k].label+" failed ("+errText(e)+")"); }
  }
  if(!out.length&&tried.every(function(x){ return /failed/.test(x); })) throw new Error("every OpenStreetMap server failed or was busy");
  tried.push("stores found with Nominatim (Overpass was unavailable)");
  return {source:"nominatim.openstreetmap.org", list:out};
}
async function findNearby(t){
  var nb=t.nearby, N={taskId:t.id, pin:nb.pin||null, countryCode:nb.countryCode||"in", radius:nb.radius, cat:nb.cat, how:nb.geo?"live":"pincode", state:"looking", at:Date.now(), chains:[], tried:[]};
  S.nearby=N; await write({"cc.nearby":N});
  try{
    var g=null;
    if(nb.geo){ g={lat:nb.geo.lat, lon:nb.geo.lon, place:nb.place||null}; N.tried.push("your live location"+(nb.geo.acc?" (±"+nb.geo.acc+" m)":"")); }
    else{ g=await geocodePin(N.pin,N.tried);
      if(!g){ N.state="failed"; N.why="Neither OpenStreetMap nor India Post could place pincode "+N.pin+". Check the pincode, or press “Use my live location”."; } }
    if(g){
      N.place=g.place||N.place; N.lat=g.lat; N.lon=g.lon;
      /* rounded to about 100 m before it leaves this device */
      var gr={lat:Math.round(g.lat*1000)/1000, lon:Math.round(g.lon*1000)/1000};
      var chains=CameoRetailers.chainsFor(N.cat,t.query), res=await storesAround(gr,N.radius*1000,chains,N.tried,N.cat,N.countryCode), by={};
      N.source=res.source;
      res.list.forEach(function(el){
        var c=CameoRetailers.chainOfName(el.name,el.brand,chains);
        if(!c||el.lat==null||el.lon==null||!isFinite(el.lat)||!isFinite(el.lon)) return;
        var km=haversine(g.lat,g.lon,el.lat,el.lon); if(km>N.radius*1.05) return;
        var l=(by[c.id]=by[c.id]||[]);
        if(l.some(function(x){ return Math.abs(x.km-km)<0.02&&x.name===(el.name||c.label); })) return;
        l.push({name:el.name||c.label, km:km, osm:el.osm, addr:el.addr}); });
      N.chains=Object.keys(by).map(function(id){ var c=chains.filter(function(x){ return x.id===id; })[0];
        return {id:id, label:c.label, domain:c.domain, path:c.path||null, shop:c.shop||null, count:by[id].length, stores:by[id].sort(function(a,b){ return a.km-b.km; }).slice(0,3)}; })
        .sort(function(a,b){ return a.stores[0].km-b.stores[0].km; });
      N.searched=chains.map(function(c){ return c.label; });
      N.state="found"; }
  }catch(e){ N.state="failed"; N.why="The OpenStreetMap lookup failed: "+errText(e)+". Tried: "+N.tried.join("; ")+". Try again in a minute, or use the map link."; }
  var now=await getNearby(); if(now&&now.taskId!==t.id) return;   /* a newer task took over */
  S.nearby=N; await write({"cc.nearby":N}); render(); }
/* for the nearest chains: the product on their website, then your pincode in that website's pincode box */
async function startNearby(t,ins,N){
  ins.near={state:N.state==="found"?"opened":"none"};
  if(N.state!=="found"){ await putInspect(ins); return; }
  var chains=N.chains.slice(0,NEAR_MAX);
  for(var i=0;i<chains.length;i++){
    var c=chains[i], st=c.stores[0], info={chain:c.id, label:c.label, store:st.name, km:st.km, pin:N.pin, how:N.how};
    var lp=(t.loc&&t.loc.pin)||N.pin||null, lg=(t.loc&&t.loc.geo)||siteGeo(t.nearby&&t.nearby.geo)||null;
    if(c.shop&&(t.hosts||[]).some(function(h){ return hostBase(h)===c.shop; })){
      /* a shop searched above: its cheapest listing that matches your search */
      var mine=taskResults(t).filter(function(r){ return hostBase(r.host).slice(-c.shop.length)===c.shop&&r.price>0&&r.url&&!r.sponsored&&!r.offersOnly&&!CameoAnalysis.catMismatch(r.title||"",t.cat); }), byPrice=function(a,b){ return a.price-b.price; };
      var best=mine.filter(function(r){ return CameoAnalysis.relevanceOf(r.title||"",r.url,t.query,t.cat,t.exact).ok; }).sort(byPrice)[0];
      if(!best&&ins.closest&&!t.anchor){ var nc=mine.map(function(r){ return {r:r,price:r.price,close:CameoAnalysis.closeness(r.title||"",r.url,t.query,t.cat)}; }).filter(function(x){ return x.close; }); if(nc.length) best=CameoAnalysis.closest(nc).sort(byPrice)[0].r; }
      if(!best){ ins.entries.push({key:"nearsearch:"+c.id, role:"nearsearch", chain:c.id, domain:c.domain, store:c.label, title:c.label+" search results", state:"done", found:0, openedAt:Date.now(), tabId:null, near:info, why:"No listing matching “"+t.query+"” in "+c.label+"’s search results."}); continue; }
      var key=best.host+":"+best.asin, ex=ins.entries.filter(function(e){ return e.key===key; })[0];
      if(ex){ ex.near=info; if(ex.role!=="anchor") placeToo(ex,lp,lg); continue; }
      var e={key:key, id:best.asin, role:"near", fromShop:true, url:best.url, host:best.host, store:c.label, title:best.title, state:"open", openedAt:Date.now(), tabId:null, loc:true, pin:lp, geo:lg, near:info};
      try{ e.tabId=(await openTab(t,best.url)).id; }catch(_){ e.state="failed"; e.why="Firefox refused to open the tab."; }
      ins.entries.push(e); await putInspect(ins); continue;
    }
    var site="site:"+c.domain+(c.path||"").replace(/\/$/,"");
    var region=CameoRetailers.REGION[t.currency]||CameoRetailers.REGION.INR;
    var url="https://html.duckduckgo.com/html/?q="+encodeURIComponent(site+" "+(t.short||t.query))+"&kl="+region.kl;
    var se={key:"nearsearch:"+c.id, role:"nearsearch", chain:c.id, domain:c.domain, path:c.path||null, url:url, host:"html.duckduckgo.com", store:c.label, title:"“"+site+" "+(t.short||t.query)+"”", state:"open", openedAt:Date.now(), tabId:null, near:info, lpin:lp, lgeo:lg};
    try{ se.tabId=(await openTab(t,url)).id; }catch(_){ se.state="failed"; se.why="Firefox refused to open the tab."; }
    ins.entries.push(se); await putInspect(ins);
    if(se.tabId!=null){ var m={}; m[se.tabId]="engine"; await markInject(m); }
  }
  await putInspect(ins); }
/* set your location on a page that is in the list already; if it was read and closed without it, it is opened once more */
function placeToo(ex,pin,geo){ if(ex.loc) return; ex.loc=true; ex.pin=pin; ex.geo=geo; if(ex.shut||ex.state==="done"){ ex.state="queued"; if(ex.shut){ ex.tabId=null; ex.shut=false; } else ex.state="read"; ex.firstAt=Date.now(); ex.pinSent=null; ex.pinDone=false; ex.idle=false; } }
async function openNearResult(t,ins,e,readings){
  var res=[]; readings.forEach(function(x){ res=res.concat(x.results||[]); });
  var closes=[], pick=res.filter(function(r){
    if(r.sponsored||!r.url) return false;
    var ch=CameoRetailers.chainOfHost(hostOf(r.url)); if(!ch||ch.id!==e.chain) return false;
    if(CameoRetailers.notShopWhy(r.url,r.title)) return false;   /* the chain's blog or help pages */
    if(ch.path){ try{ if(new URL(r.url).pathname.indexOf(ch.path)!==0) return false; }catch(_){ return false; } }   /* samsung.com/in, not another country */
    var rv=CameoAnalysis.relevance(r.title||"",t.query,t.cat,t.exact); if(!rv.ok&&rv.soft&&r.snippet) rv=CameoAnalysis.relevance((r.title||"")+" "+r.snippet,t.query,t.cat,t.exact);
    if(!rv.ok&&t.exact&&CameoAnalysis.specOnly(rv)) rv={ok:true};
    if(CameoAnalysis.catMismatch(r.title||"",t.cat)) return false;
    if(!rv.ok&&ins.closest&&!t.anchor){ var cl=CameoAnalysis.closeness(r.title||"",r.url,t.query,t.cat); if(cl) closes.push({r:r,close:cl}); }
    return rv.ok; })[0];
  if(!pick&&closes.length) pick=CameoAnalysis.closest(closes)[0].r;
  e.state="done"; e.found=pick?1:0; e.why=pick?null:"No page on "+e.domain+" matching “"+t.query+"” in the results.";
  if(!pick) return;
  var h=hostOf(pick.url), id=CameoRetailers.idOf(pick.url)||("near-"+e.chain);
  var ne={key:h+":"+id, id:id, role:"near", url:pick.url, host:h, store:e.store, title:pick.title, state:"open", openedAt:Date.now(), tabId:null, loc:true, pin:e.lpin||e.near.pin||null, geo:e.lgeo||null, near:e.near};
  var ex=ins.entries.filter(function(x){ return x.key===ne.key; })[0];
  if(ex){ ex.near=e.near; if(ex.role!=="anchor") placeToo(ex,ne.pin,ne.geo); return; }   /* already open (from web results): set your location there */
  try{ ne.tabId=(await openTab(t,pick.url)).id; }catch(_){ ne.state="failed"; ne.why="Firefox refused to open the tab."; }
  ins.entries.push(ne);
  if(ne.tabId!=null){ var m={}; m[ne.tabId]="product"; await markInject(m); } }

/* ---------- price history: a DuckDuckGo search on price-tracker sites, plus camelcamelcamel for Amazon US/EU ---------- */
async function startHistory(t,ins,list){
  /* nothing matched: look up the history of the closest product, not of the one that was typed */
  if(list.closest&&list.length) ins.histQ=CameoAnalysis.queryFromTitle(list[0].title);
  var q=(ins.histQ||t.short||t.query)+" price history", url="https://html.duckduckgo.com/html/?q="+encodeURIComponent(q);
  var e={key:"histsearch", role:"histsearch", url:url, host:"html.duckduckgo.com", store:"DuckDuckGo", title:"“"+q+"”", state:"open", openedAt:Date.now(), tabId:null};
  try{ e.tabId=(await openTab(t,url)).id; }catch(_){ e.state="failed"; e.why="Firefox refused to open the tab."; }
  ins.entries.push(e); await putInspect(ins);
  if(e.tabId!=null){ var m={}; m[e.tabId]="engine"; await markInject(m); }
  var n=0;
  for(var i=0;i<list.length&&n<2;i++){
    var cu=CameoRetailers.camelUrl(list[i].host,list[i].asin); if(!cu) continue;
    await openHistoryPage(t,ins,cu,"camelcamelcamel · "+(list[i].store||list[i].host),list[i].title); n++;
  }
}
async function openHistoryPage(t,ins,url,store,title){
  var e={key:"hist:"+normUrl(url), role:"history", url:url, host:hostOf(url), store:store, title:title||url, state:"open", openedAt:Date.now(), tabId:null};
  if(ins.entries.some(function(x){ return x.key===e.key; })) return;
  try{ e.tabId=(await openTab(t,url)).id; }catch(_){ e.state="failed"; e.why="Firefox refused to open the tab."; }
  ins.entries.push(e); await putInspect(ins);
  if(e.tabId!=null){ var m={}; m[e.tabId]="history"; await markInject(m); }
}
/* "Dell XPS 13 price history for…" must not read as an accessory "for Dell XPS 13" */
function histTitle(s){ return CameoAnalysis.histTitle(s); }
async function openHistoryResults(t,ins,e,readings){
  var res=[]; readings.forEach(function(x){ res=res.concat(x.results||[]); });
  var picks=[], per={};
  res.forEach(function(r){
    if(r.sponsored||picks.length>=3) return;
    var s=CameoRetailers.byHost(hostOf(r.url)); if(!s.history||per[s.host]) return;
    var hq=ins.histQ||t.query, hx=ins.histQ?false:t.exact, rv=CameoAnalysis.relevance(histTitle(r.title),hq,null,hx);
    if(!rv.ok&&rv.soft&&r.snippet) rv=CameoAnalysis.relevance(histTitle(r.title+" "+r.snippet),hq,null,hx);
    if(!rv.ok&&!(t.exact&&CameoAnalysis.specOnly(rv))) return;
    per[s.host]=1; picks.push(r); });
  e.state="done"; e.found=picks.length;
  e.why=picks.length?null:"No matching page on a price-history site in the results.";
  for(var i=0;i<picks.length;i++) await openHistoryPage(t,ins,picks[i].url,CameoRetailers.byHost(hostOf(picks[i].url)).label,picks[i].title);
}
function splitReadings(e, rd){
  var all=(rd&&rd.tabs&&rd.tabs[e.tabId])||[];
  var a=all.filter(function(x){ return !e.reloadAt||x.at<e.reloadAt; }), b=e.reloadAt?all.filter(function(x){ return x.at>=e.reloadAt; }):[];
  return {first:a, retest:b};
}
function merged(list){
  if(!list.length) return null;
  var withPrice=list.filter(function(x){ return x.facts&&x.facts.price>0; });
  /* a page that lists other shops' prices often gets them late: the reading that has them counts */
  var boxed=list.filter(function(x){ return x.facts&&x.facts.seller&&x.facts.seller.box; }), last0=boxed[boxed.length-1]||list[list.length-1];
  var facts=(boxed.length?last0:withPrice[withPrice.length-1]||last0).facts, f=[];
  list.forEach(function(x){ f=CameoAnalysis.union(f,x.findings); });
  /* many shops show delivery only once a location is set: when the latest reading states the delivery cost,
     the earlier "not disclosed" findings no longer hold */
  var last=list[list.length-1].facts;
  /* "cannot be shipped to your location" and "currently unavailable" often come without a price: the latest reading decides */
  if(facts&&last&&last!==facts) facts=Object.assign({},facts,{deliveryBlocked:last.deliveryBlocked||null, unavailable:last.unavailable||(last.price>0?null:facts.unavailable)});
  var sells=!(facts&&facts.seller)||facts.seller.kind==="shop";
  if(facts&&(facts.deliveryFee!=null||facts.deliveryBlocked||facts.unavailable||!sells)) f=f.filter(function(x){ return !(x&&x.id==="HR-02"&&/^Delivery (cost not disclosed|mentioned without a price|cost shown only after you enter your location)$/.test(x.name)); });
  /* once a page turns out to be a comparison page, shop findings from an earlier, half-loaded reading go */
  if(facts&&facts.seller&&facts.seller.kind==="refers"){ f=[]; list.forEach(function(x){ if(x.facts&&x.facts.seller&&x.facts.seller.kind==="refers") f=CameoAnalysis.union(f,x.findings); }); }
  return {facts:facts, findings:f, at:list[0].at, count:list.length};
}
/* everything the open tabs have reported: inspections by listing key, price-history records,
   and listings that came from search-engine results */
async function gather(){
  var ins=await getInspect(), rd=await getReadings(), out={insp:{}, hist:[], extra:[], near:{}, loc:{}, anchor:null};
  if(!ins||!ins.entries) return out;
  if(rd&&rd.taskId!==ins.taskId) rd=null;
  ins.entries.forEach(function(e){
    var sp=splitReadings(e, rd);
    if(e.role==="histsearch"||e.role==="nearsearch") return;
    if(e.role==="history"){
      var hs=sp.first.filter(function(x){ return x.facts; });
      var good=hs.filter(function(x){ return x.facts.ok&&(x.facts.lowest||x.facts.highest||x.facts.average); });
      var best=good[good.length-1]||hs[hs.length-1];
      if(best){ var f=Object.assign({},best.facts); f.url=f.url||e.url; f.label=CameoRetailers.byHost(hostOf(f.url)).label; out.hist.push(f); }
      return;
    }
    var a=merged(sp.first), b=merged(sp.retest);
    if(!a){ if(e.state==="failed") out.insp[e.key]={failed:true, gate:e.gate||null, why:e.why||"No reading from the product page."}; return; }
    out.insp[e.key]={facts:a.facts, findings:a.findings, retested:!!b, retestFindings:b?b.findings:[], retestFacts:b?b.facts:null, state:e.state, url:e.url};
    if(e.near||e.loc){ var pc=null; sp.first.forEach(function(x){ if(x.facts&&x.facts.pinCheck) pc=x.facts.pinCheck; });
      var li={pin:(pc&&pc.pin)||e.pin||(e.near&&e.near.pin)||null, status:pc?pc.status:"unchecked", text:pc?pc.text:"", scope:pc?pc.scope:null, method:pc?pc.method||null:null, shows:pc?pc.shows||null:null,
        why:pc?pc.why||null:(e.pinWhy||(e.loc?(e.state==="done"||e.state==="failed"?"The page gave no answer about your location.":"Setting your location…"):"Not set in your own tab."))};
      if(e.near) out.near[e.key]=Object.assign({}, e.near, li); else out.loc[e.key]=li; }
    var x=a.facts||{}, site=CameoRetailers.byHost(e.host);
    if((x.price>0||(e.role==="anchor"&&a.facts))&&(e.role==="engine"||e.role==="anchor"||(e.role==="near"&&!e.fromShop)))
      out.extra.push({host:e.host, asin:e.id, title:x.title||e.title, price:x.price||null, mrp:x.was>x.price?x.was:null, currency:x.currency||null,
        rating:x.rating||null, reviews:x.reviews||null, url:e.url, store:e.role==="anchor"?(site.label||hostBase(e.host)):e.store,
        channel:e.role==="near"?"both":(site.channel||"online"), source:e.role==="anchor"?"This page":e.role==="near"?"near "+e.near.pin:e.source, web:e.role==="engine", anchor:e.role==="anchor"});
    if(e.role==="anchor") out.anchor={key:e.key, facts:a.facts};
  });
  return out;
}
async function inspMap(){ return (await gather()).insp; }
/* runs every 2 s while the sidebar is open; each step is driven by timestamps, so it resumes after a pause */
/* the sidebar and a console tab can be open at once: only one of them drives the research
   (opens tabs, sends pincode checks); the other only shows it. Whoever beat last within 6 s drives. */
var ME=Math.random().toString(36).slice(2);
async function driving(){
  var r=(await read("cc.driver"))["cc.driver"], now=Date.now();
  if(r&&r.id!==ME&&now-r.at<6000) return false;
  await write({"cc.driver":{id:ME,at:now}});
  r=(await read("cc.driver"))["cc.driver"];
  return !!r&&r.id===ME; }
async function tick(){
  if(tick.busy) return; tick.busy=true;
  try{ if(await driving()){ await siteKick(); await locked(tickBody); await wrapUp(); } }
  catch(e){ fail((e&&e.message)||e); }
  finally{ tick.busy=false; }
}
/* everything read: finish without waiting for a click. A task from before Firefox (or this add-on) restarted is ended too:
   its tabs are gone, and their numbers may belong to other tabs now */
async function wrapUp(){
  var t=await getTask(); if(!t||(t.status!=="running"&&t.status!=="ready")) return;
  if((t.sess||null)!==await sessId()) return endTask("stopped","Firefox or Cameo Cart was restarted while this research was running.");
  if(researchDone(t,await getInspect())) return endTask("complete"); }
async function tickBody(){
    var t=await getTask(); if(!t) return;
    if((t.status==="running"||t.status==="ready")&&(t.sess||null)!==await sessId()) return;
    var ins=await getInspect();
    var mine=ins&&ins.taskId===t.id;
    /* a search tab that never answers (check page, closed tab) must not hold everything up for ever */
    if(t.status==="running"&&Date.now()-(t.startedAt||0)>T.searchMs){ await api.runtime.sendMessage({type:"searchTimeout",taskId:t.id}); return; }
    if(t.status==="ready"&&t.short&&!t.retry&&!mine){ await retryShort(t); return; }
    if(t.status==="ready"&&wantsMore(t)&&!mine){ await startInspect(t); return; }
    if(!mine||ins.phase==="done"||t.status==="stopped"||t.status==="complete") return;
    var rd=await getReadings(), now=Date.now(), changed=false;
    if(rd&&rd.taskId!==ins.taskId) rd=null;
    if(t.nearby&&!ins.near){
      var N=await getNearby();
      if(N&&N.taskId===t.id&&N.state==="looking"&&now-N.at>T.nearLookMs){ N.state="failed"; N.why="The OpenStreetMap lookup did not finish."; await write({"cc.nearby":N}); }
      if(N&&N.taskId===t.id&&N.state!=="looking"){ await startNearby(t,ins,N); changed=true; }
      else if(!N||N.taskId!==t.id){ ins.near={state:"none"}; changed=true; }
    }
    /* approved, but the console that was opening the pages was closed half-way: go on */
    if(ins.engine&&(ins.engine.state==="approved"||ins.engine.state==="opening")){ await openEngine(t,ins); changed=true; }
    var gates=(await read("cc.gate"))["cc.gate"]||{};
    for(var i=0;i<ins.entries.length;i++){
      var e=ins.entries[i], sp=splitReadings(e,rd);
      if(e.state==="queued") continue;
      if(e.role==="histsearch"){
        if(e.state==="open"||(e.state==="failed"&&e.tabId!=null)){
          var withRes=sp.first.filter(function(x){ return (x.results||[]).length; });
          if(withRes.length){ await openHistoryResults(t,ins,e,withRes); changed=true; }
          /* the page loaded and lists nothing: no need to wait for the time-out */
          else if(e.state==="open"&&sp.first.length&&!sp.first.some(function(x){ return x.wall; })&&now-sp.first[0].at>T.histEmptyMs){ e.state="done"; e.found=0; e.why="No price-history results for this product."; changed=true; }
          else if(e.state==="open"&&now-e.openedAt>T.readMs){ e.state="failed"; changed=true;
            e.why=sp.first.some(function(x){ return x.wall; })?"DuckDuckGo showed a check page. Complete it in that tab; the search is read again when it loads.":"No search results within "+Math.round(T.readMs/1000)+" s."; }
        }
        continue;
      }
      if(e.role==="nearsearch"){
        if(e.state==="open"||(e.state==="failed"&&e.tabId!=null)){
          var nr=sp.first.filter(function(x){ return (x.results||[]).length; });
          if(nr.length){ await openNearResult(t,ins,e,nr); changed=true; }
          else if(e.state==="open"&&sp.first.length&&!sp.first.some(function(x){ return x.wall; })&&now-sp.first[0].at>T.nearSettleMs){ e.state="done"; e.found=0; e.why="No page on "+e.domain+" in the results."; changed=true; }
          else if(e.state==="open"&&now-e.openedAt>T.readMs){ e.state="failed"; changed=true;
            e.why=sp.first.some(function(x){ return x.wall; })?"DuckDuckGo showed a check page. Complete it in that tab; the search is read again when it loads.":"No search results within "+Math.round(T.readMs/1000)+" s."; }
        }
        continue;
      }
      if(e.role==="history"){
        if(e.state==="open"){
          if(sp.first.length){ e.state="read"; e.firstAt=sp.first[0].at; changed=true; }
          else if(now-e.openedAt>T.readMs){ e.state="failed"; e.why="No reading within "+Math.round(T.readMs/1000)+" s (check page, login or layout change)."; changed=true; }
        }
        if(e.state==="read"&&now-e.firstAt>T.histSettleMs){ e.state="done"; changed=true; }
        continue;
      }
      if(e.state==="open"){
        if(sp.first.length){ e.state="read"; e.firstAt=sp.first[0].at; changed=true; }
        else if(gates[e.tabId]&&gates[e.tabId].at>=e.openedAt&&now-gates[e.tabId].at>T.gateMs){ e.state="failed"; e.gate=gates[e.tabId].text; e.why="The site showed a check or error page (“"+e.gate+"”), not the product. Open it yourself and do what it asks."; changed=true; }
        else if(now-e.openedAt>T.readMs){ e.state="failed"; e.why="No reading within "+Math.round(T.readMs/1000)+" s (bot wall, login or layout change)."; changed=true; }
      }
      /* your location on the website (live location or pincode), once, after the first reading */
      if(e.loc&&(e.state==="read"||e.state==="done")&&!e.pinSent&&e.tabId!=null){ e.pinSent=now; changed=true;
        try{ await api.tabs.sendMessage(e.tabId,{type:"pinCheck",pin:e.pin||null,geo:e.geo||null}); }catch(err){ e.pinWhy="Could not reach the page to set your location."; e.pinErr=String((err&&err.message)||err).slice(0,160); } }
      /* the website reloaded itself after the location was set (Amazon does): read what it says now */
      if(e.loc&&e.pinSent&&!e.pinDone&&!e.pinReread&&!e.pinWhy&&e.tabId!=null&&sp.first.some(function(x){ return x.reason==="load"&&x.at>e.pinSent+60; })){
        e.pinReread=now; changed=true;
        try{ await api.tabs.sendMessage(e.tabId,{type:"pinCheck",mode:"read",pin:e.pin||null,geo:e.geo||null}); }catch(_){} }
      if(e.loc&&!e.pinDone&&sp.first.some(function(x){ return x.facts&&x.facts.pinCheck; })){ e.pinDone=true; changed=true; }
      var pinWait=pinPending(e,now);
      if(e.state==="read"&&now-e.firstAt>T.settleMs&&!pinWait){
        if(!ins.reloadTest||e.role==="anchor"||e.role==="near"||!worthReload(ins,e,sp)){ e.state="done"; changed=true; }
        else if(now-e.firstAt>=T.reloadAfterMs){
          e.reloadAt=now; e.state="reloading"; changed=true;
          try{ await api.tabs.reload(e.tabId); }catch(_){ e.state="done"; e.why="Tab was closed before the reload test."; }
        }
        else if(!e.idle){ e.idle=true; changed=true; }   /* only waiting for its reload: another page may open meanwhile */
      }
      if(e.state==="reloading"){
        if(sp.retest.length&&now-sp.retest[0].at>T.settleMs){ e.state="done"; e.retested=true; changed=true; }
        else if(now-e.reloadAt>T.retestMs){ e.state="done"; e.why="No reading after the reload."; changed=true; }
      }
    }
    /* every product page has been read once: check the rest of those shops' websites, while the reload test waits */
    if(await retire(t,ins)) changed=true; if(await openQueued(t,ins)) changed=true;
    var so=t.options||{};
    if(so.site&&!ins.site&&!(ins.engine&&/^(?:pending|approved|opening)$/.test(ins.engine.state))&&!(t.nearby&&!ins.near)&&ins.entries.length&&!ins.entries.some(function(e){ return e.state==="open"||e.state==="queued"; })){
      var spec=siteSpec(t,ins,rd), busy=await getSite(); changed=true;
      if(!spec.length||(busy&&busy.state==="running")) ins.site={state:"none"};
      else { ins.site={state:"running"}; await putInspect(ins); await siteBegin(spec,{taskId:t.id,max:so.siteMax||10,cart:!!so.cart,loc:t.loc,windowId:t.windowId,homeTab:t.homeTab}); } }
    else if(ins.site&&ins.site.state==="running"){ var sj=await getSite(); if(!sj||sj.taskId!==t.id||sj.state!=="running"){ ins.site.state="done"; changed=true; } }
    var waiting=(so.site&&ins.entries.length&&(!ins.site||ins.site.state==="running"))||(ins.engine&&(ins.engine.state==="pending"||ins.engine.state==="approved"||ins.engine.state==="opening"))||(t.nearby&&!ins.near);
    if(!waiting&&ins.entries.every(function(e){ return (e.state==="done"||e.state==="failed")&&!pinPending(e,now); })){ ins.phase="done"; ins.doneAt=now; changed=true; }
    if(changed) await putInspect(ins);
}
/* your location still being set on a page (it gets up to T.pinMs to answer) */
function pinPending(e,now){ return !!(e.loc&&!e.pinDone&&!e.pinWhy&&e.state!=="failed"&&e.tabId!=null&&(!e.pinSent||now-e.pinSent<T.pinMs)); }
setInterval(tick,2000);

/* ---------- render ---------- */
function render(){
  var t=S.task;
  var busy = t && (t.status==="proposed"||t.status==="running"||t.status==="ready");
  $("#idleBox").classList.toggle("hidden",!!busy);
  $("#planBox").classList.toggle("hidden",!(t&&t.status==="proposed"));
  $("#runBox").classList.toggle("hidden",!(t&&(t.status==="running"||t.status==="ready")));

  if(t&&t.status==="proposed"){
    $("#planQ").textContent=t.query;
    $("#planUrls").innerHTML=(t.urls||[]).map(function(u){ return '<div class="url">'+esc(u)+'</div>'; }).join("");
    var o=t.options||{};
    var en=(t.engines||[]).map(function(id){ return engById(id).label; });
    var pre=(t.anchor?"<b>Verify this price</b>: the page on "+esc(hostBase(t.anchor.host))+" — “"+esc(String(t.anchor.title).slice(0,140))+"”. I will search for this exact name"+(t.anchor.brand?", with the brand ("+esc(t.anchor.brand)+"),":"")+" and read that tab once more (no reload, no typing) and compare its genuine price with everything found, and with third-party price history. ":"")+
      (t.anchor?"<b>Exact product only</b>: a listing counts when it shows the same model number, or the same brand, series and specifications. Anything that states another size, speed, kit, colour or model is set aside with the reason (other pack sizes of food and the like are compared by unit price). ":"If nothing is exactly what you typed, the closest products are shown, each marked with what differs. ")+(t.short?"A shop that finds nothing for the full name is searched once more for “"+esc(t.short)+"”. ":"")+
      (t.cat&&t.cat!=="any"?"<b>Type</b>: "+esc(catLabel(t.cat))+" — shops that don't sell it are left out, and listings that are clearly another type are set aside. ":"")+
      (t.currency&&t.currency!=="any"?"<b>Currency</b>: "+esc(t.currency)+" — only shops that price in "+esc(t.currency)+", and the web search is set to that country. Amounts are never converted. ":"")+
      ((t.left||[]).length?"<b>Left out</b>: "+esc(t.left.join(", "))+". ":"")+
      (t.nearby?"<b>Nearby stores</b>: "+(t.nearby.geo?"I will send your live location (rounded to about 100 m) to OpenStreetMap":"I will send pincode "+esc(t.nearby.pin)+" to OpenStreetMap (and, if it doesn't know it, to India Post's public pincode directory)")+" to list stores within "+esc(t.nearby.radius)+" km of chains that also sell online"+(t.nearby.cat!=="any"?" ("+esc(catLabel(t.nearby.cat))+")":"")+". For the "+NEAR_MAX+" nearest chains I will find the product on their website (their own search above, or a DuckDuckGo “site:” search) and open it. ":"")+
      (t.loc||t.nearby?"<b>Your location on each website</b>: on "+(t.loc?"every product page I open":"the nearby stores' product pages")+", I will "+((t.loc||t.nearby).geo?"click the website's own “Use my current location” button and answer its location request with your live location rounded to about 100 m (only in those tabs)"+((t.loc||t.nearby).pin?", or, where there is no such button, ":""):"")+((t.loc||t.nearby).pin?"type pincode "+esc((t.loc||t.nearby).pin)+" into its own pincode box":"")+", then quote what the website says about delivery and availability. That is the website's claim, not verified stock, and those websites may remember the location you set. ":"");
    $("#planInspect").innerHTML=pre+(en.length?"<b>Web search</b>: I will read the results "+esc(en.join(" and "))+" shows, skip ads and non-shops, and keep the shop pages that match “"+esc(t.query)+"”. "+(S.settings.oneOk!==false&&(askAll(t)||S.grants.all)?"They open without asking again. ":"Before opening them I will show you the list and ask you once more. "):"")+
      (o.history?"<b>Price history</b>: I will search DuckDuckGo for “"+esc(t.query)+" price history”, open up to 3 matching pages on price-tracker sites (and camelcamelcamel for Amazon US/EU listings) and read their lowest, average and highest prices. Their figures are shown as third-party, never as fact. ":"")+
      (o.inspect?
      "<b>Then</b> I will open up to "+esc(o.pages)+" product pages that fit your search, spread over the shops and models found, "+TABS_MAX+" at a time (at most "+SHOP_TABS+" of one shop at once), in the same window, read their genuine price and check the page and its code for deceptive design. The scripts inside each page and up to 10 of the script files it loads are read (the files are fetched once more, without cookies)."+
      (o.reloadTest?" About a minute later I will <b>reload the first pages and those with a countdown, stock or viewer claim once</b> (up to 10) to see whether countdowns, stock claims or prices reset.":"")+
      (t.loc?" On these pages I click nothing except to set your location.":" On these pages I click nothing."):"Shop product pages from the shop searches will not be opened (inspection is off in the options above).")+
      (o.site&&S.settings.siteCheck!==false&&o.siteMax>1?" <b>Whole websites</b>: for up to 8 of the shops found, I open up to "+esc(o.siteMax)+" more of their pages (home, returns, cancellation, delivery, offers, sign-up, other products…), open the tabs and folded sections inside them, and read the pages and their code. Never your account or orders, and never a link that does something.":"")+
      (o.cart?" <b>Basket and checkout test</b>: at those shops (one product each) I "+(t.loc?"set your location as above, ":"")+"press “Add to cart” once, read the basket, press “Checkout”, read the page it leads to, and take the product out again. If you are signed in there, that is your real basket, and the shop may remember it. I never order, pay, sign in or type anything.":" Nothing is put in a basket (the basket and checkout test is off in the options above).")+
      (S.settings.closeTabs!==false?" <b>When everything has been read</b>, I close the tabs I opened, and only those, and show the results here.":" The tabs stay open when the research is done (closing them is off in the options above).");
    var need=(t.hosts||[]).filter(function(h){ return !S.grants[h]; })
      .concat((t.engines||[]).filter(function(id){ return !S.grants["eng:"+id]; }).map(function(id){ return engById(id).label; }))
      .concat(o.history?(S.grants["eng:duckduckgo"]||(t.engines||[]).indexOf("duckduckgo")!==-1?[]:["DuckDuckGo"]).concat(HIST.filter(function(h){ return !S.grants["hist:"+h.host]; }).map(function(h){ return h.host; })):[])
      .concat(t.nearby?["OpenStreetMap (nominatim.openstreetmap.org, overpass-api.de and two backup Overpass servers)"].concat(t.nearby.geo?[]:["India Post pincode directory (api.postalpincode.in)"]).concat(CameoRetailers.chainsFor(t.nearby.cat,t.query).filter(function(c){ return !c.shop||(t.hosts||[]).indexOf(c.shop)===-1; }).map(function(c){ return c.domain; })):[])
      .concat(t.anchor&&!supported(t.anchor.host)?[hostBase(t.anchor.host)]:[]);
    need=uniq(need);
    var gn=$("#grantNote");
    var wide=askAll(t)&&!S.grants.all;
    gn.classList.toggle("hidden",!need.length&&!wide);
    gn.textContent = wide ? "Firefox will ask once, for access to all websites. That is because the shops Google and DuckDuckGo will find are not known yet; I use it only for the tabs a research opens and for the page you ask me to verify. If you refuse, you can allow only the named sites instead. You can take it back in Settings → Site access."+(need.length?" Sites known already: "+need.join(", ")+".":"")
      : need.length ? "Firefox will ask once for access to: "+need.join(", ") : "";
  }

  renderInspect(t);
  renderEngBox(t);
  $("#inspBtn").classList.toggle("hidden",!(t&&(t.status==="running"||t.status==="ready")&&!(S.inspect&&S.inspect.taskId===t.id)));
  $("#viewClose").classList.toggle("hidden",!S.view);
  $("#resTitle").textContent=S.view?"History · "+S.view.query:"Results";
  if(t&&(t.status==="running"||t.status==="ready")){
    var total=(t.tabIds||[]).length||1, done=(t.done||[]).length;
    $("#runQ").textContent=t.query;
    $("#runProg").textContent=done+" / "+total;
    $("#runState").textContent=(t.status==="ready"?(done<total?(total-done)+" tab(s) gave no reading":"all tabs read"):"reading tabs…")+((t.engine||[]).length?" · "+t.engine.length+" web results":"")+
      ((t.walls||[]).length?" · "+t.walls.length+" search tab(s) show a check or consent page — complete it there, then Re-read":"");
    $("#runMeter").style.width=Math.min(100,Math.round(done/total*100))+"%";
    $("#finishBtn").textContent="Finish early"; $("#finishBtn").disabled=researchDone(t,S.inspect);
    var ins=S.inspect&&S.inspect.taskId===t.id?S.inspect:null;
    if(t.status==="running") status("busy",t.retry?"Searching once more with a shorter name…":"Reading search tabs…",t.retry?"Nothing matched the full name at "+t.retry.labels.join(", ")+". Trying “"+t.retry.q+"” there.":done+" of "+total+" reported.");
    else if(ins&&ins.engine&&ins.engine.state==="pending") status("busy","Your approval is needed","Open "+ins.engine.list.length+" result page(s) from the web search? See the list below.");
    else if(ins&&ins.phase!=="done") status("busy","Inspecting pages…",inspSummary(ins));
    else if(ins) status("busy","Closing the research tabs…",inspSummary(ins));
    else if(wantsMore(t)) status("busy","Search tabs read","Choosing the pages to open next…");
    else status("busy","Search tabs read",t.short&&!t.retry?"Checking which shops found the product…":(t.results||[]).length+" results.");
  }

  if(S.view){ var v=S.view; renderResults(applyLoc(applyNear((v.results||[]).concat(v.extra||[]),v.near),v.loc),[],v.insp||{},v.query,v.hist||[],{cat:v.cat,currency:v.currency,nearby:v.nearby,anchor:v.anchor,query:v.query,exact:v.exact,partial:v.partial,gaps:v.gaps,looked:v.looked,sites:v.sites||{}}); }
  else if(researchDone(t,S.inspect)) renderTaskResults(t);
  else hideResults();
  $("#holdNote").classList.toggle("hidden",!t||researchDone(t,S.inspect));

  $("#histCount").textContent=String(S.history.length);
  $("#histEmpty").classList.toggle("hidden",S.history.length>0);
  $("#histList").innerHTML=S.history.map(function(h,i){
    return '<div class="hist"><span class="q">'+esc(h.query)+'</span>'+
      '<span class="fine">'+esc(h.count)+' · '+esc(fmt(h.when).split(",")[0])+'</span>'+
      '<button class="mini" type="button" data-hview="'+i+'">View</button></div>';
  }).join("");
}

function inspSummary(ins){
  var pg=ins.entries.filter(function(e){ return e.role!=="history"&&e.role!=="histsearch"&&e.role!=="nearsearch"; }), hi=ins.entries.filter(function(e){ return e.role==="history"; });
  var n=pg.length, rd=pg.filter(function(e){ return e.state!=="open"&&e.state!=="failed"&&e.state!=="queued"; }).length,
      rt=pg.filter(function(e){ return e.retested; }).length, fl=pg.filter(function(e){ return e.state==="failed"; }).length,
      web=pg.filter(function(e){ return e.role==="engine"; }).length, hr=hi.filter(function(e){ return e.state==="done"||e.state==="read"; }).length;
  var s=n?(rd+" of "+n+" product pages read"+(web?" ("+web+" from web results)":"")+(ins.reloadTest?", "+rt+" reload-tested":"")+(fl?", "+fl+" unreadable":"")):(ins.note||"No product pages.");
  if(hi.length) s+=" · price history: "+hr+" of "+hi.length+" page(s) read";
  if(ins.engine&&ins.engine.state==="skipped") s+=" · web results skipped";
  var wj=S.site; if(ins.site&&wj&&wj.taskId===ins.taskId) s+=" · websites: "+(wj.sites||[]).reduce(function(a,x){ return a+(x.pages?x.pages.filter(function(p){ return p.state==="read"; }).length:x.done||0); },0)+" pages read at "+(wj.sites||[]).length+" shop"+((wj.sites||[]).length===1?"":"s");
  var nr=pg.filter(function(e){ return e.loc; });
  if(nr.length) s+=" · your location set on "+nr.filter(function(e){ return e.pinDone; }).length+" of "+nr.length+" website(s)";
  return s;
}
function renderEngBox(t){
  var ins=S.inspect, box=$("#engBox");
  var show=!!(t&&ins&&ins.taskId===t.id&&ins.engine&&ins.engine.state==="pending"&&t.status!=="stopped"&&t.status!=="complete"&&!S.view);
  box.classList.toggle("hidden",!show); if(!show) return;
  var E=ins.engine, hosts=uniq(E.list.map(function(r){ return hostOf(r.url); }));
  $("#engText").textContent="The web search returned "+E.found+" result(s). These "+E.list.length+" look like shop pages for “"+t.query+"”. I will open them in this window, read the genuine price and check each for deceptive design"+(ins.reloadTest?", with the same reload test":"")+". Nothing is clicked or bought.";
  setHTML($("#engList"),E.list.map(function(r){ return '<div class="eng"><span class="en">'+esc(r.engine)+' #'+esc(r.rank)+'</span><span class="et">'+esc(r.title)+'</span><span class="eh">'+esc(hostOf(r.url))+'</span></div>'; }).join("")+
    (E.skipped.length?'<details class="sk"'+dk("engsk")+'><summary>Not opened ('+E.skipped.length+')</summary>'+E.skipped.map(function(z){ return '<div class="fine"><b>'+esc(z.engine)+' #'+esc(z.rank)+'</b> '+esc(z.title||z.url)+' — '+esc(z.why)+'</div>'; }).join("")+'</details>':""));
  $("#engGrant").textContent="Firefox will ask once for access to "+hosts.length+" site(s): "+hosts.join(", ")+". Access stays until you revoke it in Settings.";
}
function renderInspect(t){
  var ins=S.inspect, box=$("#inspBox");
  if(!t||!ins||ins.taskId!==t.id||!ins.entries){ box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  var now=Date.now();
  setHTML($("#inspList"),ins.entries.map(function(e){
    var st=e.state==="queued"?"waiting its turn":e.state==="open"?"opening…":e.state==="read"?(ins.reloadTest&&e.idle?"read · reload test in "+Math.max(0,Math.round((e.firstAt+T.reloadAfterMs-now)/1000))+" s":"read")
      :e.state==="reloading"?"reloaded · re-reading…":e.state==="failed"?"could not read":(e.retested?"read · reload-tested":"read");
    var role={engine:"web",history:"history",histsearch:"history search",near:"nearby",nearsearch:"nearby search",anchor:"this page"}[e.role]||(e.near?"nearby":"");
    if(e.role==="histsearch") st=e.state==="open"?"searching…":e.state==="failed"?"could not read":(e.found+" price-history page"+(e.found===1?"":"s")+" found");
    if(e.role==="nearsearch") st=e.state==="open"?"searching its website…":e.state==="failed"?"could not read":(e.found?"product page found":"not found on its website");
    if(e.loc&&e.state!=="failed"&&e.state!=="open"&&e.state!=="queued") st+=e.pinDone?" · location set":e.pinWhy?" · location not set":e.pinSent?" · setting your location…":"";
    if(e.role==="history") st=e.state==="open"?"opening…":e.state==="read"?"reading…":e.state==="failed"?"could not read":"read";
    return '<div class="ins '+esc(e.state)+'"><span class="dot"></span><span class="is">'+(role?'<span class="role">'+esc(role)+'</span>':'')+esc(e.store)+'</span><span class="it">'+esc(e.title||e.url)+'</span><span class="ist">'+esc(st)+'</span>'+
      (e.why?'<div class="fine">'+esc(e.why)+'</div>':'')+'</div>';
  }).join("")+(ins.site?siteRows(t):"")+(ins.note?'<p class="fine">'+esc(ins.note)+'</p>':''));
}
/* nothing is ranked or recommended on screen until the research is finished */
function hideResults(){
  $("#resBox").classList.add("hidden"); S.lastA=null; S.lastCtx=null;
  ["#verdictBox","#recBox","#nearBox","#resList","#unrelBox"].forEach(function(k){ setHTML($(k),""); });
  renderPageVerdict(); }   /* a verdict from an earlier research goes too */
async function renderTaskResults(t){
  var g=await gather(), N=await getNearby(), cks=await sitesOf(t), ins=S.inspect&&S.inspect.taskId===t.id?S.inspect:null;
  if(S.view||!S.task||S.task.id!==t.id||!researchDone(S.task,S.inspect)) return;   /* things moved on while storage was read */
  renderResults(applyLoc(applyNear(taskResults(t).concat(g.extra),g.near),g.loc),t.blocked||[],g.insp,t.query,g.hist,
    {cat:t.cat,currency:t.currency,nearby:t.nearby&&N&&N.taskId===t.id?N:(t.nearby?{pin:t.nearby.pin,radius:t.nearby.radius,state:"looking",chains:[]}:null),anchor:t.anchor,ins:ins,query:t.query,exact:t.exact,live:true,partial:t.partial,gaps:t.gaps||gapsOf(t),looked:t.looked||lookedOf(t),sites:cks});
}
/* listings whose page was checked at your pincode carry what the website said */
function applyNear(list,near){
  near=near||{};
  return (list||[]).map(function(r){ var n=near[r.host+":"+r.asin]; if(!n) return r; r=Object.assign({},r,{near:n}); if(r.channel!=="offline") r.channel="both"; return r; }); }
/* listings whose website was given your location carry what it then said */
function applyLoc(list,loc){
  loc=loc||{};
  return (list||[]).map(function(r){ var l=loc[r.host+":"+r.asin]; return l&&!r.near?Object.assign({},r,{loc:l}):r; }); }
function tierChip(z){ return '<span class="tier '+esc(z.tier)+'">'+esc(z.tier)+'</span>'; }
function findHtml(x){
  return '<article class="find '+esc(x.tier)+'"><div class="fh">'+
    '<span class="fn">'+esc(x.name)+'</span>'+tierChip(x)+'</div>'+
    '<div class="fd">'+esc(x.detail)+'</div><div class="fe">'+esc(x.evidence)+'</div>'+
    '<div class="fnp">'+esc(x.notProven)+'</div></article>';
}
function costHtml(x,cur){
  if(!x.cost) return "";
  var c=x.cost, rows=c.parts.filter(function(p){return !/delivery/i.test(p.label||"");}).map(function(p){ return '<div class="kv"><span class="k">'+esc(p.label)+'</span><span class="v'+(p.amount==null?' nd':'')+'">'+(p.amount==null?"not shown":esc(money(p.amount,cur)))+'</span></div>'; }).join("");
  if(c.blocked) rows+='<div class="kv"><span class="k">delivery</span><span class="v nd">not available to your location</span></div>';
  if(c.noPrice){ c.unknown.filter(function(u){return !/delivery/i.test(u);}).forEach(function(u){ rows+='<div class="kv"><span class="k">'+esc(u)+'</span><span class="v nd">Not disclosed</span></div>'; });
    return '<div class="cost">'+rows+'<div class="kv tot"><span class="k">Genuine price</span><span class="v nd">not shown on its page</span></div></div>'; }
  c.unknown.filter(function(u){return !/delivery/i.test(u);}).forEach(function(u){ rows+='<div class="kv"><span class="k">'+esc(u)+'</span><span class="v nd">Not disclosed</span></div>'; });
  (c.traps||[]).forEach(function(tp){ rows+='<div class="kv trap"><span class="k">pre-ticked extra (untick it)</span><span class="v">+'+esc(money(tp.amount,cur))+'</span></div>'; });
  rows+='<div class="kv tot"><span class="k">Genuine price'+(c.unknown.length?' (at least)':'')+'</span><span class="v">'+esc(money(x.genuine,cur))+'</span></div>';
  return '<div class="cost">'+rows+'</div>';
}
/* your typed reports only (opt-out click counts from older versions are no longer shown) */
function ownReports(all){ var out={}; Object.keys(all||{}).forEach(function(h){ var l=(all[h]||[]).filter(function(x){ return x&&x.source!=="audit"; }); if(l.length) out[h]=l; }); return out; }
function reportFinding(r){
  var id={cancellation:"DP-23",refund:"DP-21",fee:"HR-02",pressure:"DP-15",other:"USER"}[r.kind]||"USER";
  var nm={cancellation:"You reported cancellation friction",refund:"You reported a refund problem",fee:"You reported a hidden fee",pressure:"You reported pressure tactics",other:"Your report"}[r.kind]||"Your report";
  return {id:id,name:nm,tier:"user-reported",evidence:r.text,detail:"Your own account, added "+new Date(r.at).toLocaleDateString()+". Stored only on this device.",
    notProven:"Cameo Cart did not observe this. It is shown exactly as you reported it."};
}
/* how much of the product page's code was read, and why no more */
function codeLine(c){ if(!c) return ""; var n=function(k,w){ return k+" "+w+(k===1?"":"s"); };
  return '<p class="fine codeline">Code read: '+esc(n(c.scripts,"script")+" in the page"+(c.kb?" ("+c.kb+" KB)":"")+(c.files?" and "+n(c.files,"script file")+" ("+c.fkb+" KB)":""))+'.'+(c.missed?' '+esc(n(c.missed,"more script file"))+' could not be read.':'')+'</p>'; }
function listingDetails(x,cur,where){
  var f=(x.findings||[]).slice().sort(function(a,b){ return (CameoAnalysis.isFlag(b)?1:0)-(CameoAnalysis.isFlag(a)?1:0); });
  var rep=(x.reports||[]).map(reportFinding);
  if(!x.cost||(!x.cost.inspected&&!rep.length&&!f.length)) return "";
  var n=x.flags?x.flags.length:0;
  return '<details class="dets"'+dk((where||"row")+":"+x.host+":"+x.asin)+'><summary>'+(x.cost.inspected?'Product page: '+n+' finding'+(n===1?'':'s')+(f.length>n?' + '+(f.length-n)+' weaker':''):'Details')+(rep.length?' · '+rep.length+' of your reports':'')+(x.retested?' · reload-tested':'')+'</summary>'+
    codeLine(x.code)+f.map(findHtml).join("")+rep.map(findHtml).join("")+'</details>';
}
function chanPill(x){
  return x.channel==="offline"?'<span class="pill o">Shop</span>':x.channel==="both"?'<span class="pill g">Online + stores</span>':'<span class="pill o">Online</span>';
}
function revText(x){
  if(x.manual) return "reviews: n/a (shop quote)";
  return x.rating?(x.rating+"★ · "+(x.reviews!=null?x.reviews.toLocaleString():"?")+" ratings"):"no review data";
}
function discText(x){
  if(x.disc==="genuine") return "discount backed by other shops";
  if(x.disc==="overstated") return "cheaper than other shops, but the % off is overstated";
  if(x.disc==="inflated") return "‘was’ price looks inflated";
  if(x.disc==="unverified") return "discount unverified";
  return "";
}
function recCard(label,x,A,why,cls){
  var image="";try{var iu=new URL(x.image||"");if(/^https?:$/.test(iu.protocol))image='<img class="product-thumb" src="'+esc(iu.href)+'" alt="" loading="lazy" referrerpolicy="no-referrer">';}catch(_){}
  return '<div class="rec '+(cls||"")+'">'+image+'<div class="lbl">'+esc(label)+'</div><div class="rt" style="margin-top:4px">'+esc(x.title)+'</div>'+
    '<div class="rm"><span class="price">'+esc(money(x.genuine,A.currency))+'</span>'+(x.unit?'<span class="unit">'+esc(unitTxt(x.unit,A.currency))+'</span>':'')+(Math.abs(x.genuine-x.price)>0.5?'<span class="adv">advertised '+esc(money(x.price,A.currency))+'</span>':'')+
    '<span>'+esc(x.store||x.host)+'</span>'+chanPill(x)+(x.anchor?'<span class="pill">This page</span>':'')+'<span>'+esc(revText(x))+'</span></div>'+
    (x.close?'<div class="differs">Differs: '+esc(x.close.text)+'</div>':'')+costHtml(x,A.currency)+
    (why?'<ul class="why">'+why.map(function(r){ return "<li>"+esc(r)+"</li>"; }).join("")+'</ul>':"")+
    listingDetails(x,A.currency,"rec:"+label)+siteDetails(x,"rec:"+label)+
    (x.url?'<button class="pri mini" type="button" data-openurl="'+esc(x.url)+'">Open this listing</button>':'')+'</div>';
}
/* the exact product was not found anywhere else: said first, with where was looked and how the nearest ones differ */
function availHtml(A,ctx){
  var V=A.avail, k=ctx.looked||{}; if(!V) return ""; var kit=V.kit?CameoAnalysis.kitWords(V.kit):"";
  var note=V.kit&&!V.kitAsked?'<p class="fine" style="margin:5px 0 0">'+(V.anchor?"This page doesn’t say how many sticks it is, so it":"Your search")+' is read as '+esc(kit)+', not as several smaller sticks that add up to it. '+(V.anchor?"":"To look for a kit instead, type it, for example 2x16GB.")+'</p>':'';
  if(V.state==="found") return note?'<div class="closest quiet">'+note+'</div>':"";
  var where=k.shops||[], web=k.web?k.web+' web result'+(k.web===1?"":"s")+((k.engines||[]).length?' from '+k.engines.join(" and "):""):(k.engines||[]).length?k.engines.join(" and ")+' (no results)':"", gaps=(ctx.gaps||[]).map(function(g){ return g.label; });
  var looked=where.length||web?'<p class="fine" style="margin:5px 0 0">Looked at: '+esc(where.concat(web?[web]:[]).join(", "))+'.'+(gaps.length?' Could not be read: '+esc(gaps.join(", "))+'.':'')+' A shop may still have it under another name, so this does not prove that nobody sells it.</p>':'<p class="fine" style="margin:5px 0 0">This does not prove that nobody sells it.</p>';
  var other=V.anchor?"any other shop":"any shop", h='';
  if(V.state==="blind") return '<div class="closest absent"><h3>Could not be checked elsewhere</h3><p>No shop and no web search could be read'+(gaps.length?' ('+esc(gaps.join(", "))+')':'')+', so this says nothing about whether others sell it. Open one of them yourself, do what it asks, then search again.</p></div>';
  if(V.state==="none") h='<h3>'+(V.anchor?'This exact product isn’t available anywhere else I checked':'This exact product isn’t available anywhere I checked')+'</h3><p><b>Nothing read is exactly “'+esc(A.query)+'”'+(kit?' ('+esc(kit)+')':'')+(V.anchor?' at '+other:'')+'.</b>'+(A.closest?' These are the closest products, and each says what differs.':'')+'</p>';
  else if(V.state==="unsure") h='<h3>No shop clearly has this exact one</h3><p>'+esc(V.n)+' listing'+(V.n===1?' matches':'s match')+' the name, but '+(V.n===1?'it doesn’t':'they don’t')+' say whether it is <b>'+esc(kit)+'</b> or a kit that adds up to the same size. Ask the shop before you buy.</p>';
  else h='<h3>Listed elsewhere, but not for sale there now</h3><p>The exact product was found at '+esc(V.shops.join(", "))+', but the pages say it can’t be bought or delivered right now.</p>';
  if(!A.closest&&V.near.length) h+='<div class="lbl" style="margin-top:7px">Similar, but not the same product</div>'+V.near.map(function(r){ return '<div class="simrow"><b>'+esc(money(r.price,r.currency))+'</b> · '+esc(r.store||r.host)+' · '+esc(String(r.title||"").slice(0,90))+'<div class="differs">Differs: '+esc(r.close.text)+'</div>'+(r.url?'<button class="mini" type="button" data-openurl="'+esc(r.url)+'">Open</button>':'')+'</div>'; }).join("");
  return '<div class="closest absent">'+h+looked+note+'</div>'; }
/* one card per model: its best deal, why, and what the other shops ask for the same model */
function groupsHtml(A){
  var one=function(g,i){
    var B=g.A, x=B.pick, rest=B.ordered.filter(function(y){ return y!==x&&!y.skip&&y.genuine!=null; }), head='<div class="mh"><b>'+esc(g.label)+'</b><span>'+g.n+' listing'+(g.n===1?"":"s")+' at '+g.shops+' shop'+(g.shops===1?"":"s")+'</span></div>';
    if(!x) return '<div class="model">'+head+'<p class="skipnote">No listing of this model can be recommended: '+esc((B.skipped[0]||{}).skip||"no price could be read")+'</p></div>';
    return '<div class="model">'+head+recCard("Best deal",x,B,i?null:B.reasons)+(i&&B.reasons.length?'<details class="sk"'+dk("why:"+g.label)+'><summary>Why this one</summary><ul class="why">'+B.reasons.map(function(r){ return "<li>"+esc(r)+"</li>"; }).join("")+'</ul></details>':"")+
      (B.nearPick?'<p class="fine">'+esc(CameoAnalysis.nearText(B.nearPick.near))+' '+esc(moreThan(B.nearPick,B))+'</p>':"")+
      (rest.length?'<details class="sk"'+dk("same:"+g.label)+(i?"":" open")+'><summary>The same model elsewhere ('+rest.length+')</summary>'+rest.slice(0,12).map(function(y){ return '<div class="simrow"><b>'+esc(money(y.genuine,B.currency))+'</b> · '+esc(y.store||y.host)+((y.vague||[]).length?' · <span class="differs">'+esc(y.vague.join(" and "))+' not stated</span>':"")+(function(k){ return k?' · <span class="differs">'+k+' finding'+(k===1?"":"s")+'</span>':""; })((y.findings||[]).filter(function(f){ return CameoAnalysis.isFlag(f)||(f.id==="DP-03"&&f.tier==="third-party"); }).length)+(y.cost&&y.cost.inspected?"":' · page not opened')+(y.url?' <button class="lk" type="button" data-openurl="'+esc(y.url)+'">Open</button>':"")+'</div>'; }).join("")+(rest.length>12?'<p class="fine">and '+(rest.length-12)+' more, listed below.</p>':"")+'</details>':"")+'</div>'; };
  var h=A.groups.slice(0,10).map(one).join(""), more=A.groups.slice(10);
  return h+(more.length?'<details class="sk"'+dk("moremodels")+'><summary>More models ('+more.length+')</summary>'+more.map(function(g,i){ return one(g,i+10); }).join("")+'</details>':""); }
function recHtml(A){
  var h="";
  if(A.groups) h+=groupsHtml(A);
  else if(A.pick){
    h+=recCard(A.closest?"Closest match":A.pick.anchor&&A.avail&&A.avail.state!=="found"&&!(A.runnerUp)?"This page (nothing to compare with)":"Best deal",A.pick,A,A.reasons);
    if(A.cleanPick) h+=recCard("Cleanest option within 3%",A.cleanPick,A,["No observed deceptive pattern on its product page, and its genuine price is within 3% of the best deal ("+money(A.cleanPick.genuine-A.pick.genuine,A.currency)+" more)."],"alt clean");
    if(A.nearPick) h+=recCard(A.nearPick.near.how==="live"?"Best near you":"Best near your pincode "+A.nearPick.near.pin,A.nearPick,A,[CameoAnalysis.nearText(A.nearPick.near),moreThan(A.nearPick,A)],"alt clean");
    if(A.storePick) h+=recCard("Best with a physical shop",A.storePick,A,[(A.storePick.save>0.005?Math.round(A.storePick.save*100)+"% below the typical price. ":"")+moreThan(A.storePick,A)],"alt");
    if(A.runnerUp) h+=recCard(A.closest?"Next closest":"Next best",A.runnerUp,A,null,"alt");
  }
  if(A.notes.length) h+='<p class="skipnote">'+A.notes.map(esc).join(" ")+'</p>';
  if(A.skipped.length) h+='<details class="sk"'+dk("skipped")+'><summary>Not recommended ('+A.skipped.length+')</summary>'+
    A.skipped.map(function(x){ return '<div class="fine"><b>'+esc(x.store||x.host)+'</b> · '+esc(x.cost&&x.cost.noPrice?"no price on its page":x.cost&&x.cost.offersOnly?"other sellers’ offers only":money(x.genuine!=null?x.genuine:x.price,A.currency))+' — '+esc(x.skip)+'</div>'; }).join("")+'</details>';
  h+='<p class="fine" style="margin:0 0 9px">Genuine price uses the product page price and any stated fees. Unstated costs are shown as “Not disclosed”. Findings are evidence, not accusations: each says what it does not prove. Reviews cannot be proven genuine; a discount counts as genuine only if the price is also below other shops’ prices.</p>';
  return h;
}
/* how much more an alternative costs than the best deal (per unit when pack sizes differ) */
function moreThan(y,A){
  var x=A.pick, v=A.val||function(z){ return z.genuine; }, a=v(y), b=v(x);
  if(a==null||b==null) return "Its pack size can't be compared with the best deal's.";
  var d=a-b; if(Math.abs(d)<0.005) return "Same "+(A.byUnit?"unit ":"")+"price as the best deal.";
  return A.byUnit?(d>0?"Costs "+unitTxt({per:A.unitDim==="pcs"?d:d*1000,unit:A.unitDim==="g"?"/kg":A.unitDim==="ml"?"/L":"/pc"},A.currency)+" more than the best deal.":"Cheaper per unit than the best deal."):
    (d>0?"Pays "+money(d,A.currency)+" more than the best deal.":"Cheaper than the best deal."); }
function verdictHtml(V,ctx){
  if(!V){ if(!ctx||!ctx.anchor) return "";
    return '<div class="verdict neutral"><div class="lbl">Verify this price · '+esc(hostBase(ctx.anchor.host))+'</div><h3>'+(ctx.live?"Reading this page and the research…":"This page could not be read")+'</h3><div class="fine" style="margin:0">'+esc(ctx.anchor.title)+'</div></div>'; }
  return '<div class="verdict '+esc(V.tone)+'"><div class="lbl">Verify this price · '+esc(hostBase(V.anchor.host))+'</div><h3>'+esc(V.headline)+'</h3>'+
    '<div class="fine" style="margin:0 0 4px">'+esc(V.anchor.title)+'</div><ul>'+V.lines.map(function(l){ return '<li>'+esc(l)+'</li>'; }).join("")+'</ul>'+
    '<p class="fine" style="margin:0 0 6px">'+esc(V.limits)+'</p>'+(V.cheapest&&V.cheapest.url&&(V.openCheapest||V.tone==="warn"&&V.headline==="Cheaper elsewhere")?'<button class="mini" type="button" data-openurl="'+esc(V.cheapest.url)+'">'+(V.openCheapest?'Open the best shop listing':'Open the cheaper listing')+'</button>':'')+'</div>'; }
function nearHtml(N,A,ctx){
  if(!N) return "";
  var q=ctx.query||"", live=N.how==="live", where=live?"you"+(N.place?" · "+N.place:"")+(N.pin?" ("+N.pin+")":""):N.pin+(N.place?" · "+N.place:"");
  var head='<div class="near"><div class="lbl">Stores near '+esc(where)+' · within '+esc(N.radius)+' km</div>';
  var maps='<button class="mini" type="button" style="margin-top:6px" data-openurl="'+esc("https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(q+" near "+(N.place||N.pin||"me")))+'">Find nearby stores for '+esc(q)+' ↗</button>';
  var tried=(N.tried||[]).length?'<details class="sk"'+dk("neartried")+'><summary>How the stores were found</summary><div class="fine">'+esc(N.tried.join(" · "))+'</div></details>':'';
  var foot='<p class="fine">Store locations © OpenStreetMap contributors'+(N.source?' (via '+esc(N.source)+')':'')+'; distances are straight-line from '+(live?'your live location':'the centre of '+esc(N.pin))+'. What a website says about your location is quoted, not verified — call or visit to confirm stock and the shelf price.</p>';
  if(N.state==="looking") return head+'<p class="fine">Looking up stores on OpenStreetMap…</p></div>';
  if(N.state==="failed") return head+'<p class="skipnote" style="margin-top:6px">'+esc(N.why||"The lookup failed.")+'</p>'+maps+tried+'</div>';
  if(!N.chains.length) return head+'<p class="fine">No store of '+esc((N.searched||[]).join(", ")||"the chains listed")+' is mapped on OpenStreetMap within '+esc(N.radius)+' km. Map data can be incomplete; try a larger distance or the map link.</p>'+maps+tried+foot+'</div>';
  var ents=(ctx.ins&&ctx.ins.entries)||[], rows=(A&&A.ordered)||[];
  return head+N.chains.map(function(c,i){
    var st=c.stores[0], L=rows.filter(function(r){ return r.near&&r.near.chain===c.id; })[0];
    var en=ents.filter(function(e){ return e.chain===c.id||(e.near&&e.near.chain===c.id); });
    var web;
    if(L){ var n=L.near, cls=n.status==="available"?"ok":n.status==="unavailable"?"no":"un";
      web='<div class="ws">Website: <b>'+esc(money(L.genuine!=null?L.genuine:L.price,L.currency))+'</b>'+(L.unit?' · '+esc(unitTxt(L.unit,L.currency)):'')+' · '+esc(String(L.title||"").slice(0,70))+'</div>'+
        '<div class="ws '+cls+'">'+(n.status==="available"||n.status==="unavailable"?(n.method==="live"?'With your live location the website says: “':'At '+esc(n.pin||"your location")+' the website says: “')+esc(n.text)+'”':n.status==="unclear"?'The website gave no clear answer for '+esc(n.method==="live"?"your live location":(n.pin||"your location"))+'.':esc(n.why||"Your location was not set."))+'</div>'+
        (n.shows?'<div class="ws st">The website now shows: “'+esc(n.shows)+'”</div>':''); }
    else if(i>=NEAR_MAX) web='<div class="ws st">Website not searched (only the '+NEAR_MAX+' nearest chains are).</div>';
    else if(en.some(function(e){ return e.state==="queued"||e.state==="open"||e.state==="read"||e.state==="reloading"; })) web='<div class="ws st">Checking its website…</div>';
    else { var w=en.filter(function(e){ return e.why; })[0]; web='<div class="ws st">'+esc(w?w.why:(ctx.live?"Waiting to search its website…":"Not found on its website."))+'</div>'; }
    return '<div class="ch"><div><span class="cn">'+esc(c.label)+'</span> <span class="st">· '+esc(st.name)+' · '+esc(st.km.toFixed(1))+' km'+(c.count>1?' · '+esc(c.count)+' nearby':'')+'</span></div>'+
      (st.addr?'<div class="fine" style="margin:0">'+esc(st.addr)+'</div>':'')+web+
      '<div class="row" style="margin-top:5px;flex-wrap:wrap"><button class="mini" type="button" data-openurl="'+esc(st.osm)+'">Map</button>'+
      '<button class="mini" type="button" data-addprice="'+esc(st.name)+'">Add price</button>'+(L&&L.url?'<button class="mini" type="button" data-openurl="'+esc(L.url)+'">Open listing</button>':'')+'</div></div>';
  }).join("")+foot+maps+tried+'</div>'; }
function histHtml(hist,A){
  if(!hist||!hist.length) return "";
  return '<div class="hcard"><div class="lbl">Price history · third-party</div>'+hist.map(function(h){
    var c=h.currency||A.currency, bits=[];
    if(h.lowest) bits.push('<span>lowest <b>'+esc(money(h.lowest,c))+'</b>'+(h.lowestAt?' ('+esc(new Date(h.lowestAt).toLocaleDateString())+')':'')+'</span>');
    if(h.average) bits.push('<span>average <b>'+esc(money(h.average,c))+'</b></span>');
    if(h.highest) bits.push('<span>highest <b>'+esc(money(h.highest,c))+'</b></span>');
    if(h.current) bits.push('<span>now (per site) '+esc(money(h.current,c))+'</span>');
    return '<div style="margin-top:6px"><div class="hrow"><b>'+esc(h.label||h.site)+'</b>'+(h.store?'<span>for '+esc(CameoAnalysis.storeName(h.store))+'</span>':'')+
      (bits.length&&h.ok?bits.join(""):'<span class="nd">'+esc(h.why||"No figures could be read")+'</span>')+'</div>'+
      (h.title?'<div class="fine">'+esc(String(h.title).slice(0,140))+'</div>':'')+
      '<button class="mini" type="button" data-openurl="'+esc(h.url)+'">Open source</button></div>';
  }).join("")+'<p class="fine" style="margin-top:6px">These figures come from each site’s own tracking, not from Cameo Cart, and may follow a different seller or variant or have gaps. A record is applied to a listing only when its shop and product title match; the warnings it produces are labelled third-party.</p></div>';
}
function renderResults(list,blocked,insp,query,hist,ctx){
  ctx=ctx||{}; ctx.query=ctx.query||query;
  var carts={}, sites=ctx.sites||{}; Object.keys(sites).forEach(function(k){ var r=sites[k]; if(r.key&&r.cart&&r.cart.costs) carts[r.key]=r.cart.costs; });
  list=list.map(function(r){ var w=!r.manual&&sites[rootHost(r.host)]; return w&&!w.refers?Object.assign({},r,{site:w}):r; });
  var A=CameoAnalysis.analyse(fillCur(list),{channel:S.settings.channel||"any",insp:insp||{},reports:S.reports,query:query||null,history:hist||[],cat:ctx.cat,currency:ctx.currency,exact:ctx.exact,strict:!!ctx.anchor,carts:carts,blind:!!(ctx.looked&&!(ctx.looked.shops||[]).length&&!ctx.looked.web&&!(ctx.looked.engines||[]).length)});
  A.query=query||""; S.lastA=A; S.lastCtx=ctx;
  var unrel=A.unrelated||[], closeOnes=unrel.filter(function(r){ return r.close; }).sort(function(a,b){ return a.close.score-b.close.score; }), offOnes=unrel.filter(function(r){ return !r.close; });
  var asideRow=function(r){ return '<div class="res unrel"><div class="rt">'+esc(r.title)+'</div><div class="rm"><span class="price">'+esc(money(r.price,r.currency))+'</span><span>'+esc(r.store||r.host)+'</span>'+(r.source?'<span class="pill">'+esc(r.source)+'</span>':'')+'</div>'+
      '<div class="why">'+esc(r.unrelated)+'</div>'+(r.url?'<button class="mini" type="button" data-openurl="'+esc(r.url)+'">Open</button>':'')+'</div>'; };
  $("#resBox").classList.remove("hidden");
  $("#partNote").classList.toggle("hidden",!ctx.partial);
  setHTML($("#gapNote"),gapHtml(ctx.gaps)); $("#gapNote").classList.toggle("hidden",!(ctx.gaps||[]).length);
  var refs=A.referrers||[], aside=unrel.length+refs.length;
  $("#resCount").textContent=String(list.length-aside)+(aside?" of "+list.length:"");
  setHTML($("#verdictBox"),verdictHtml(A.verdict,ctx));
  setHTML($("#recBox"),availHtml(A,ctx)+histHtml(hist,A)+recHtml(A));
  var fit=A.ordered.filter(function(r){ return !r.unrelated&&!r.manual&&!r.anchor&&A.others.indexOf(r)===-1; }), opened=fit.filter(function(r){ return r.cost&&r.cost.inspected; }).length;
  $("#fitNote").textContent=fit.length?fit.length+" listing"+(fit.length===1?"":"s")+(A.closest?" close to":" that fit")+" your search "+(fit.length===1?"was":"were")+" found on the first results page of each shop and search engine; "+opened+" product page"+(opened===1?" was":"s were")+" read."+(opened<fit.length?" The others are listed with the price from the search page.":""):""; $("#fitNote").classList.toggle("hidden",!fit.length);
  setHTML($("#nearBox"),nearHtml(ctx.nearby,A,ctx));
  renderPageVerdict();
  /* All listings: unit price (the ranking), genuine total or rating; online, offline or both */
  var rows=A.ordered.filter(function(r){ return !r.unrelated; }), fk=$("#filterKind").value, sb=$("#sortBy").value;
  if(fk==="online") rows=rows.filter(function(r){ return (r.channel||"online")!=="offline"; });
  if(fk==="offline") rows=rows.filter(function(r){ return r.channel==="offline"||r.channel==="both"; });
  var tot=function(r){ return r.genuine!=null?r.genuine:(r.cost&&r.cost.noPrice?Infinity:r.price); };
  if(sb==="total") rows=rows.slice().sort(function(a,b){ return a.currency===b.currency?tot(a)-tot(b):0; });
  if(sb==="rating") rows=rows.slice().sort(function(a,b){ return (b.rating||0)-(a.rating||0)||(b.reviews||0)-(a.reviews||0); });
  var packCats={fv:1,grocery:1,household:1,dairy:1,pharmacy:1};
  var askPack=A.byUnit||packCats[ctx.cat]||rows.some(function(r){ return r.unit; });
  var html=rows.map(function(r,i){
    var d=discText(r), noP=r.cost&&r.cost.noPrice;
    var image="";try{var iu=new URL(r.image||"");if(/^https?:$/.test(iu.protocol))image='<img class="product-thumb" src="'+esc(iu.href)+'" alt="" loading="lazy" referrerpolicy="no-referrer">';}catch(_){}
    return '<div class="res'+(r.sponsored?" sp":"")+'">'+image+'<div class="rt">'+esc(r.title)+'</div>'+
      (r.group?'<div class="mtag">'+esc(r.group)+'</div>':'')+
      '<div class="rm"><span class="rank">#'+(i+1)+'</span>'+(noP?'<span class="price nd">no price on its page</span><span class="adv">search page said '+esc(money(r.price,r.currency))+'</span>':'<span class="price">'+esc(money(r.genuine!=null?r.genuine:r.price,r.currency))+'</span>')+
      (r.unit?'<span class="unit">'+esc(unitTxt(r.unit,r.currency))+'</span><span>pack '+esc(r.unit.pack)+'</span>':askPack&&r.genuine!=null&&CameoAnalysis.unitAllowed(r.title,ctx.cat,CameoAnalysis.guessCat(ctx.query||""))?'<span class="nd">unit price: pack size not stated</span>':'')+
      (r.genuine!=null&&Math.abs(r.genuine-r.price)>0.5?'<span class="adv">advertised '+esc(money(r.price,r.currency))+'</span>':'')+
      (r.offersOnly&&!noP?'<span class="pill">other sellers’ offers only</span>':'')+
      '<span>'+esc(r.store||r.host)+'</span>'+chanPill(r)+(r.sponsored?'<span class="pill">Sponsored</span>':'')+(r.source?'<span class="pill">'+esc(r.source)+'</span>':'')+'</div>'+
      (r.close?'<div class="differs">Differs: '+esc(r.close.text)+'</div>':'')+
      (r.near?'<div class="rm"><span>'+esc(CameoAnalysis.nearText(r.near))+'</span></div>':'')+
      (r.loc&&!r.near&&r.loc.status!=="unchecked"?'<div class="rm"><span>'+esc(CameoAnalysis.locText(r.loc))+'</span></div>':'')+
      (r.specs&&r.specs.length&&A.specsDiffer?'<div class="rm"><span>states: '+esc(r.specs.join(", "))+'</span></div>':'')+
      '<div class="rm"><span>'+esc(revText(r))+'</span>'+(d?'<span>· '+esc(d)+'</span>':'')+(r.offer?'<span>· '+esc(r.offer)+'</span>':'')+'</div>'+
      (r.cost?'<div class="rm"><span>'+(r.cost.quote?"shop quote":r.cost.inspected?(r.flags.length?r.flags.length+" deceptive-pattern finding"+(r.flags.length===1?"":"s"):"page checked: nothing observed"):"product page not inspected")+'</span>'+
        (r.cost.unknown.length&&!r.cost.quote?'<span>· not disclosed: '+esc(r.cost.unknown.join(", "))+'</span>':'')+'</div>':'')+
      (r.skip?'<div class="skipnote">'+esc(r.skip)+'</div>':'')+listingDetails(r,r.currency,"row")+siteDetails(r,"row")+
      (r.url?'<button class="mini" type="button" data-openurl="'+esc(r.url)+'">Open product page</button>':'')+'</div>';
  }).join("");
  if(list.length&&!rows.length) html='<p class="fine">'+(fk==="online"||fk==="offline"?'No '+esc(fk)+' listing to show. Change the filter above.':'No matching listing to show.')+'</p>';
  if(!list.length){
    html='<div class="empty"><h3>No result cards were read</h3><p>'+
      (blocked&&blocked.length?"A tab reported an empty page — likely a bot wall, a login prompt or a layout change. ":"")+
      'Press <strong>Re-read tabs</strong>, or open a tab and check it by eye.</p></div>';
  }
  setHTML($("#resList"),html);
  setHTML($("#unrelBox"),(refs.length?'<details class="sk"'+dk("refs")+' open><summary>Compare prices, don’t sell ('+refs.length+')</summary>'+
    '<p class="fine">These pages show other shops’ prices or review products. They take no orders and deliver nothing, so they are not ranked and no delivery or price finding is made about them.</p>'+
    refs.map(function(r){ return '<div class="res unrel"><div class="rt">'+esc(r.title)+'</div><div class="rm"><span>'+esc(r.store||r.host)+'</span>'+(r.source?'<span class="pill">'+esc(r.source)+'</span>':'')+'</div>'+
      (r.refers.length?'<div class="fine">'+(r.refers.some(function(l){ return l.price; })?"Prices it shows for other shops: ":"Its links lead to: ")+r.refers.map(function(l){ return esc(l.shop)+(l.price?' ('+esc(money(l.price,r.currency))+' shown)':''); }).join(", ")+'</div>'+
        r.refers.filter(function(l){ return l.url; }).slice(0,3).map(function(l){ return '<button class="mini" type="button" data-openurl="'+esc(l.url)+'">Open '+esc(l.shop)+'</button> '; }).join(""):'<div class="fine">No link to a shop was read on it.</div>')+'</div>'; }).join("")+'</details>':"")+(closeOnes.length?'<details class="sk"'+dk("close")+'><summary>Close, but different ('+closeOnes.length+')</summary>'+
    '<p class="fine">The same product line with another generation, size or version. Each says what differs. Not ranked.</p>'+closeOnes.map(asideRow).join("")+'</details>':"")+(offOnes.length?'<details class="sk"'+dk("unrel")+'><summary>Didn’t match “'+esc(query)+'”'+(ctx.cat&&ctx.cat!=="any"?' or '+esc(catLabel(ctx.cat)):'')+' ('+offOnes.length+')</summary>'+
    '<p class="fine">Set aside because the title is missing a word or model number you typed, states a different spec, is another variant, is an accessory, a refurbished or used item, priced far below every other match, or clearly another type of product. Not ranked.</p>'+
    offOnes.map(asideRow).join("")+'</details>':""));
}

/* ---------- page pane ---------- */
/* the verdict of a "Verify this price" research, shown on the tab it is about */
function renderPageVerdict(){
  var box=$("#pageVerdict"), t=S.task, a=t&&t.anchor;
  if(!a||!S.tab||a.tabId!==S.tab.id){ setHTML(box,""); return; }
  var mine=researchDone(t,S.inspect)&&S.lastCtx&&S.lastCtx.anchor&&S.lastCtx.anchor.tabId===a.tabId&&S.lastCtx.anchor.key===a.key;
  var running=t.status==="proposed"||t.status==="running"||t.status==="ready";
  var ins=S.inspect&&S.inspect.taskId===t.id?S.inspect:null;
  setHTML(box,(mine?verdictHtml(S.lastA&&S.lastA.verdict,S.lastCtx):verdictHtml(null,{anchor:a,live:true}))+
    (running?'<p class="fine" style="margin:-4px 0 11px">'+esc(t.status==="proposed"?"Waiting for your approval on the Research tab.":"Research is running in the tabs behind this page. The verdict appears here when every page has been read; the tabs then close.")+'</p>':'')); }
/* the page you are showing Cameo Cart: "This page" is open and it is the tab in front. Only then are its script files read, too */
async function markShown(){
  var on=$("#pane-page").classList.contains("on")&&S.tab&&/^https?:/i.test(S.tab.url||"")&&(S.key||supported(S.host)), want=on?S.tab.id+"|"+String(S.tab.url).split("#")[0]:null;
  if(markShown.last===want) return; markShown.last=want; await write({"cc.shown":on?{tabId:S.tab.id,at:Date.now()}:null});
  if(on){ try{ await api.tabs.sendMessage(S.tab.id,{type:"rescan"}); }catch(_){} } }
/* reads the page in one tab, once, because you pressed a button: also on a website that is not in the shop list, after you
   allowed it. Returns what was read, or null */
async function readTab(tab){
  var at=Date.now(), ok=null; try{ ok=await api.runtime.sendMessage({type:"injectNow",tabId:tab.id,kind:"product"}); }catch(_){}
  if(!ok||!ok.ok) return null;
  for(var i=0;i<20;i++){
    var r=await read(["cc.items","cc.lastTab","cc.gate"]), lt=r["cc.lastTab"], g=(r["cc.gate"]||{})[tab.id];
    if(lt&&lt.tabId===tab.id&&lt.at>=at){ S.items=r["cc.items"]||{}; return S.items[lt.key]||null; }
    if(g&&g.url===String(tab.url||"").split("#")[0]) return null;
    await new Promise(function(d){ setTimeout(d,250); }); }
  return null; }
function wantsRead(h){ return supported(h)?Promise.resolve(true):api.permissions.request({origins:[pat(h)]}); }
async function readPage(){
  var tab=S.tab; if(!tab||!/^https?:/i.test(tab.url||"")){ fail("Open a product page in this window first."); return; }
  var asked=wantsRead(hostOf(tab.url));   /* first: Firefox drops the click after any await */
  if(!(await asked.catch(function(){ return false; }))){ toast("Not allowed. Nothing was read."); return; }
  $("#readBtn").disabled=true;
  try{ var it=await readTab(tab); if(!it) toast("Nothing could be read from this page."); await loadAll(); }finally{ $("#readBtn").disabled=false; } }
async function verifyPage(){
  var tab=S.tab;
  if(S.verifying) return;
  if(S.task&&(S.task.status==="proposed"||S.task.status==="running"||S.task.status==="ready")){ toast("Finish or stop the current research first."); return; }
  if(!tab||!/^https?:/i.test(tab.url||"")){ fail("Open a product page in this window first."); return; }
  if(S.gate){ fail(hostBase(S.host)+" shows a check or error page (“"+S.gate+"”), not the product. Do what it asks in that tab, then press Verify this price again."); return; }
  var it=S.key?S.items[S.key]:null, h=hostOf(tab.url), asked=it&&supported(h)?null:wantsRead(h);
  S.verifying=true;
  try{
    /* the product's full name (brand, size) stands on the page; the tab's title is often a shorter one */
    if(asked){ var may=false; try{ may=await asked; }catch(_){} if(may) it=(await readTab(tab))||it; }
    var title=String((it&&it.title)||tab.title||"").trim(), brand=CameoAnalysis.brandFor(title,h,it&&it.brand)||CameoAnalysis.brandFor(tab.title,h,null);
    var q=CameoAnalysis.withBrand(CameoAnalysis.exactName(title,h),brand);
    /* memory: the page's details say whether it is one stick or a kit, its title often doesn't */
    if(it&&CameoDetectors.isMemory(q)&&!CameoAnalysis.kitOf(q)){ if(it.kit&&/^\dx\d+GB$/.test(it.kit)) q+=" ("+it.kit+")"; }
    var flat=function(s){ return String(s||"").toLowerCase().replace(/^www\./,"").replace(/[^a-z0-9]/g,""); }, hb=hostBase(h);
    if(!q||!CameoAnalysis.queryFromTitle(q)||[flat(hb),flat(hb.split(".")[0]),flat((CameoRetailers.byHost(hb)||{}).label)].indexOf(flat(q))!==-1){ fail("This page has no product title to search for."); return; }
    var id=CameoRetailers.idOf(tab.url)||"page";
    if(CameoRetailers.isAmazon(h)) id=String(id).toUpperCase();
    S.anchor={tabId:tab.id, url:tab.url.split("#")[0], host:h, id:id, key:h+":"+id, title:title.slice(0,200), brand:brand||null};
    $("#q").value=q;
    document.querySelector('.tb[data-tab="research"]').click();
    await planIt();
    if(!S.task||S.task.status!=="proposed"||!S.task.anchor) S.anchor=null;
  }finally{ S.verifying=false; }
}
/* "$9.97 at Amazon, $9.97 at Walmart": prices a page shows for other shops */
function linkPrices(links,cur){ return (links||[]).filter(function(l){ return l.price>0; }).map(function(l){ return money(l.price,cur)+" at "+l.shop+(l.stock&&/out of|sold|unavail/i.test(l.stock)?" (“"+l.stock+"”)":""); }).join(", "); }
function renderPage(){
  var it=S.key?S.items[S.key]:null;
  renderReports();
  if(!it||S.gate){
    $("#pTitle").textContent=S.gate?hostBase(S.host)+" shows a check or error page, not the product: “"+S.gate+"”. Do what it asks in that tab, or load it again later; the product page is then read by itself.":"No reading yet for this page. Press Re-read.";
    $("#pGen").textContent="—";
    $("#pPrice").textContent="—";$("#pWas").textContent="—";
    $("#pSeen").textContent="—";
    $("#findList").innerHTML="";$("#findCount").textContent="0";
    $("#findEmpty").classList.add("hidden"); return;
  }
  $("#pTitle").textContent=it.title||"(title not found)";
  var shown=it.lastSeller&&it.lastSeller.box?linkPrices(it.lastSeller.links,it.currency):"";
  $("#pPrice").textContent=shown||money(it.lastPrice,it.currency);
  $("#pWas").textContent=it.lastWas!=null?money(it.lastWas,it.currency):"Not disclosed";
  var notShop=it.lastSeller&&it.lastSeller.kind==="refers", blk=it.lastBlocked;
  /* shown only when the page says it can't reach you or has none */
  $("#pDelivRow").classList.toggle("hidden",!(blk||it.lastUnavailable));
  $("#pDeliv").textContent=blk?"Not available to your location — the page says “"+blk.text+"”":it.lastUnavailable?"None: the page says “"+it.lastUnavailable+"”":it.lastDelivery||"Not disclosed";
  var g=notShop?null:it.lastPrice, unk=[];
  if(g!=null){ if(blk||(it.lastUnavailable&&!it.lastDelivery)){} else if(typeof it.lastDeliveryFee==="number") g+=it.lastDeliveryFee; else unk.push("delivery");
    (it.lastFees||[]).forEach(function(x){ g+=x.amount; }); }
  if((it.lastFindings||[]).some(function(z){ return z.costUnknown==="later"; })) unk.push("checkout costs");
  $("#pGen").textContent=shown?"Not sold here. The shops’ delivery cost is not disclosed on this page":notShop?"Not a shop"+((it.lastSeller.links||[]).length?": its links lead to "+it.lastSeller.links.map(function(l){ return l.shop; }).join(", "):""):g==null?(blk||it.lastUnavailable?"No price shown on the page":"Not disclosed"):money(g,it.currency)+(unk.length?" + "+unk.join(", ")+" not disclosed":"");
  $("#pSeen").textContent=fmt(it.lastSeen); setHTML($("#pCode"),codeLine(it.lastCode));
  var f=it.lastFindings||[];
  $("#findCount").textContent=String(f.length);
  $("#findEmpty").classList.toggle("hidden",f.length>0);
  f=f.slice().sort(function(a,b){ return (CameoAnalysis.isFlag(b)?1:0)-(CameoAnalysis.isFlag(a)?1:0); });
  $("#findList").innerHTML=f.map(findHtml).join("");
}

/* ---------- Layer 5 · your own reports (never presented as observed fact) ---------- */
function renderReports(){
  var h=hostBase(S.host), list=(S.reports[h]||[]);
  $("#repHost").textContent=h||"—";
  $("#repCount").textContent=String(list.length);
  $("#repList").innerHTML=list.map(function(r){ return findHtml(reportFinding(r)).replace("</article>",'<button class="mini" type="button" data-rdel="'+esc(r.id)+'">Delete</button></article>'); }).join("");
}
async function addReport(rec){
  var h=hostBase(S.host); if(!h) return;
  var r=await read("cc.reports"), all=r["cc.reports"]||{};
  rec.id=Date.now().toString(36)+Math.random().toString(36).slice(2,6); rec.at=Date.now();
  all[h]=(all[h]||[]).concat([rec]).slice(-40);
  S.reports=ownReports(all); await write({"cc.reports":all}); renderReports();
}
async function delReport(id){
  var r=await read("cc.reports"), all=r["cc.reports"]||{};
  Object.keys(all).forEach(function(h){ all[h]=all[h].filter(function(x){ return x.id!==id; }); if(!all[h].length) delete all[h]; });
  S.reports=ownReports(all); await write({"cc.reports":all}); renderReports(); toast("Report deleted.");
}
function renderSaved(){
  var q=($("#savedSearch").value||"").toLowerCase().trim();
  var keys=Object.keys(S.items).filter(function(k){
    var it=S.items[k];
    return !q||((it.title||"")+" "+(it.host||"")).toLowerCase().indexOf(q)!==-1;
  }).sort(function(a,b){ return new Date(S.items[b].lastSeen||0)-new Date(S.items[a].lastSeen||0); });
  $("#savedCount").textContent=String(keys.length);
  $("#savedEmpty").classList.toggle("hidden",keys.length>0);
  $("#savedList").innerHTML=keys.map(function(k){
    var it=S.items[k], n=(it.lastFindings||[]).length;
    return '<div class="saved"><div class="st">'+esc(it.title||k)+'</div>'+
      '<div class="sm">'+esc(it.host)+' · '+esc(money(it.lastPrice,it.currency))+' · '+
      (it.visits||0)+' visits · '+esc(fmt(it.lastSeen))+'</div>'+
      '<div class="row"><span class="badge'+(n?"":" zero")+'" style="flex:0 0 auto">'+n+' finding'+(n===1?"":"s")+'</span>'+
      '<button class="mini" type="button" data-sopen="'+esc(k)+'">Open</button>'+
      '<button class="mini" type="button" data-sdel="'+esc(k)+'">Delete</button></div></div>';
  }).join("");
}

function keyOrigins(k){ var p=k.split(":"), x=p[0]==="eng"?engById(p[1]):HIST.filter(function(h){ return h.host===p[1]; })[0]; return x?x.origins:[]; }
function permRow(k,label){ return '<div class="kv"><span class="k">'+esc(label)+'</span><span class="v">'+
  (S.grants[k]?'<button class="mini" type="button" data-orevoke="'+esc(k)+'">Revoke</button>':'<button class="mini" type="button" data-ogrant="'+esc(k)+'">Grant</button>')+'</span></div>'; }
async function renderPerms(){
  await loadGrants();
  $("#permList").innerHTML='<div class="kv"><span class="k">All websites (so web results open with one approval)</span><span class="v">'+
      (S.grants.all?'<button class="mini" type="button" data-allrevoke="1">Revoke</button>':'<span class="fine">asked for with a research</span>')+'</span></div>'+HOSTS.map(function(h){
    return '<div class="kv"><span class="k">'+esc(h)+'</span><span class="v">'+
      (S.grants[h]?'<button class="mini" type="button" data-revoke="'+esc(h)+'">Revoke</button>'
                  :'<button class="mini" type="button" data-grant="'+esc(h)+'">Grant</button>')+
      '</span></div>';
  }).join("")+ENG.map(function(e){ return permRow("eng:"+e.id,e.label+" (search)"); }).join("")+HIST.map(function(h){ return permRow("hist:"+h.host,h.host+" (price history)"); }).join("")+
    '<p class="fine">Sites you allowed for search-engine results stay allowed until you revoke them here or in Firefox’s add-on settings.</p>';
  renderChips();
}

/* ---------- live location ----------
   Firefox's own location service, after you press "Use my live location" and allow it. Your exact position stays in
   this browser (cc.live, local only). To name your area and pincode it is rounded to about 100 m and sent to
   OpenStreetMap. Websites research opens get it only when they ask for your location (see content.js). */
async function getLiveStored(){ var r=await read("cc.live"); return r["cc.live"]||null; }
function geoPos(){ return new Promise(function(res,rej){
  if(!navigator.geolocation){ rej(new Error("This Firefox has no location service.")); return; }
  navigator.geolocation.getCurrentPosition(res,rej,{enableHighAccuracy:true,timeout:25000,maximumAge:60000}); }); }
function geoErr(e){ var c=e&&e.code;
  return c===1?"Firefox did not allow Cameo Cart to use your location.":c===2?"Firefox could not work out where you are (its location service gave no position). Check that location services are on for Firefox in your system settings.":c===3?"Finding your location took too long.":String((e&&e.message)||e); }
async function reverseGeo(lat,lon){
  var j=await fetchJson("https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat="+lat.toFixed(3)+"&lon="+lon.toFixed(3),null,15000), ad=(j&&j.address)||{};
  var pin=String(ad.postcode||"").replace(/\s/g,"");
  return {pin:validPin(pin)?pin:null, place:uniq([ad.suburb||ad.neighbourhood||ad.quarter||ad.village||ad.town, ad.city||ad.state_district||ad.county, ad.state]).join(", ")||null, countryCode:String(ad.country_code||"").toUpperCase()||null}; }
async function locateMe(quiet){
  if(!quiet) status("busy","Finding your location…","Firefox's location service; this can take a few seconds.");
  var p=await geoPos();
  var L={lat:p.coords.latitude, lon:p.coords.longitude, acc:Math.round(p.coords.accuracy||0)||null, at:Date.now()};
  var old=S.live, moved=!old||haversine(old.lat,old.lon,L.lat,L.lon)>0.3;
  if(moved||!old.place||!old.countryCode){ try{ var rv=await reverseGeo(L.lat,L.lon); L.pin=rv.pin; L.place=rv.place; L.countryCode=rv.countryCode; }catch(e){ L.why="OpenStreetMap could not name your area ("+errText(e)+")"; } }
  else { L.pin=old.pin; L.place=old.place; L.countryCode=old.countryCode; }
  L.currency=currencyForCountry(L.countryCode);
  S.live=L; S.settings.useLive=true;
  if(L.currency&&S.settings.currencyAuto!==false){ S.settings.currency=L.currency; $("#curSel").value=L.currency; }
  if(L.pin){ S.settings.pin=L.pin; if(document.activeElement!==$("#pinIn")) $("#pinIn").value=L.pin; }
  setRev++; S.settings.by=ME; await write({"cc.live":L,"cc.settings":S.settings});
  renderLive(); renderPrefNote();
  if(!quiet) status("ok","Using your live location",(L.place||"Location found")+(L.pin?" · pincode "+L.pin:" · no pincode found for this spot — type it if you know it")+(L.acc?" · accurate to about "+L.acc+" m":"")+".");
  return L; }
async function stopLive(){
  S.settings.useLive=false; S.live=null; await api.storage.local.remove("cc.live"); saveSettings();
  try{ await api.permissions.remove({permissions:["geolocation"]}); }catch(_){}
  renderLive(); renderPrefNote(); toast("Live location off. Your position was deleted from this browser."); }
function renderLive(){
  var on=liveOn(), b=$("#liveBtn"), n=$("#liveNote");
  b.textContent=on?"📍 Live location on":"📍 Use my live location"; b.classList.toggle("sel",on);
  n.classList.toggle("hidden",!on);
  if(on) n.innerHTML="Live location: <b>"+esc(S.live.place||"found")+"</b>"+(S.live.pin?" · "+esc(S.live.pin):"")+(S.live.currency?" · "+esc(S.live.currency):"")+(S.live.acc?" · ±"+esc(S.live.acc)+" m":"")+" · "+esc(ago(S.live.at))+
    ' · <a href="#" id="liveRefresh">Update</a>'+(S.settings.currencyAuto===false&&S.live.currency?' · <a href="#" id="liveCurrency">Use location currency</a>':'')+' · <a href="#" id="liveStop">Stop using it</a>'+(S.live.why?'<br>'+esc(S.live.why):''); }

/* ---------- diagnostics ---------- */
async function runDiag(){
  var lines=[];
  try{
    await write({"cc.diagPing":Date.now()});
    var r=await read("cc.diagPing");
    lines.push("storage write/read : "+(r["cc.diagPing"]?"OK":"FAIL"));
  }catch(e){ lines.push("storage : FAIL "+e.message); }
  await loadGrants();
  var g=HOSTS.filter(function(h){ return S.grants[h]; });
  lines.push("granted sites      : "+(g.length?g.join(", "):"none"));
  var tabs=[];
  try{ tabs=await api.tabs.query({}); }catch(_){}
  lines.push("open tabs          : "+tabs.length);
  var t=await getTask();
  lines.push("task               : "+(t?t.status+" ("+(t.done||[]).length+"/"+(t.tabIds||[]).length+" read, "+(t.results||[]).length+" results)":"none"));
  var reached=0;
  if(t&&t.tabIds){
    for(var i=0;i<t.tabIds.length;i++){
      try{ var pr=await api.tabs.sendMessage(t.tabIds[i],{type:"ping"}); if(pr&&pr.ok) reached++; }catch(_){}
    }
    lines.push("content script     : "+reached+"/"+t.tabIds.length+" tabs answered");
  }
  var d=await read("cc.diag");
  if(d["cc.diag"]) lines.push("last page error    : "+d["cc.diag"].message);
  if(t&&t.results){ var by={}; t.results.forEach(function(r){ by[r.store||r.host]=(by[r.store||r.host]||0)+1; });
    lines.push("results by shop    : "+(Object.keys(by).map(function(k){ return k+" "+by[k]; }).join(", ")||"none")); }
  if(t&&(t.engines||[]).length) lines.push("web search         : "+(t.engine||[]).length+" results from "+t.engines.join(", ")+((t.walls||[]).length?" · "+t.walls.length+" tab(s) showing a check page":""));
  var ins=await getInspect();
  lines.push("inspection         : "+(ins?ins.phase+" ("+inspSummary(ins)+")":"none"));
  if(ins&&ins.engine) lines.push("web result pages   : "+ins.engine.state+" · "+ins.engine.list.length+" chosen, "+ins.engine.skipped.length+" not opened");
  var nb=await getNearby();
  if(nb) lines.push("nearby stores      : "+nb.state+(nb.state==="found"?" · "+nb.chains.length+" chain(s) within "+nb.radius+" km of "+(nb.how==="live"?"your live location":nb.pin)+(nb.source?" via "+nb.source:""):"")+(nb.why?" · "+nb.why:""));
  if(nb&&(nb.tried||[]).length) lines.push("nearby lookup      : "+nb.tried.join(" · "));
  var gp=false; try{ gp=await api.permissions.contains({permissions:["geolocation"]}); }catch(_){}
  lines.push("live location      : "+(liveOn()?"on · "+(S.live.place||"?")+" · ±"+(S.live.acc||"?")+" m · "+ago(S.live.at):"off")+" · Firefox permission "+(gp?"granted":"not granted"));
  var ij=(await read("cc.inject"))["cc.inject"]||{};
  lines.push("injected tabs      : "+Object.keys(ij).length);
  lines.push("windows API        : "+(api.windows?"available":"missing"));
  $("#diag").textContent=lines.join("\n");
}

/* ---------- load ---------- */
/* versions before 3.6.1 could save keys for product search services: they are deleted, and access to those services is given back */
function dropKeys(c){
  api.storage.local.remove("cc.apiConfig").catch(function(){});
  var o=["https://serpapi.com/*","https://api.rainforestapi.com/*"]; try{ if(c.rapidUrl) o.push(new URL(c.rapidUrl).origin+"/*"); }catch(_){}
  o.forEach(function(x){ try{ api.permissions.remove({origins:[x]}).catch(function(){}); }catch(_){} }); }
function showSettings(){
  $("#inspChk").checked=!!S.settings.inspect;
  $("#pagesMax").value=String(S.settings.pagesMax||40);
  $("#reloadChk").checked=!!S.settings.reloadTest;
  $("#histChk").checked=!!S.settings.history;
  $("#oneOkChk").checked=S.settings.oneOk!==false; $("#closeChk").checked=S.settings.closeTabs!==false;
  document.documentElement.setAttribute("data-theme",S.settings.theme||"paper");
  $("#badgeChk").checked=S.settings.showBadge!==false;
  $("#chanSel").value=S.settings.channel||"any";
  $("#catSel").value=S.settings.cat||"any";
  $("#curSel").value=S.settings.currency||"any";
  if(document.activeElement!==$("#pinIn")) $("#pinIn").value=S.settings.pin||"";
  $("#radiusSel").value=String(S.settings.radius||5);
  $("#pinChk").checked=S.settings.pinCheck!==false;
  $("#siteLocChk").checked=S.settings.siteLoc!==false;
  $("#siteChk").checked=S.settings.siteCheck!==false; $("#siteMax").value=String(S.settings.siteMax||10); $("#cartChk").checked=S.settings.basketTest!==false;
  $("#siteMaxOne").value=String(S.settings.siteMaxOne||25); $("#siteCartOne").checked=S.settings.siteCart!==false; }
async function loadAll(){
  try{
    var rev=setRev;   /* a box ticked while this is being read must not jump back */
    var r=await api.storage.local.get(["cc.items","cc.settings","cc.task","cc.history","cc.lastTab","cc.inspect","cc.reports","cc.nearby","cc.live","cc.gate","cc.site","cc.siteChecks","cc.siteTabs","cc.apiConfig"]);
    S.items=r["cc.items"]||{};
    if(rev===setRev) S.settings=Object.assign({},DEF_SET,r["cc.settings"]||{});
    S.task=r["cc.task"]||null;
    S.history=r["cc.history"]||[];
    S.inspect=r["cc.inspect"]||null;
    S.reports=ownReports(r["cc.reports"]);
    S.nearby=r["cc.nearby"]||null;
    S.live=r["cc.live"]||null;
    if(!(typeof SC!=="undefined"&&SC.run&&S.site&&S.site.id===SC.run)) S.site=r["cc.site"]||null;
    S.checks=r["cc.siteChecks"]||{};
    fillSelects();
    api.storage.local.remove("cc.audit").catch(function(){});   /* a count left running by an older version */
    if(r["cc.apiConfig"]) dropKeys(r["cc.apiConfig"]);
    showSettings();
    renderLive(); renderPrefNote();

    var tabs=await api.tabs.query({active:true,currentWindow:true});
    var tb=tabs[0]||null;
    /* this console opened as a tab: "This page" means the web page you were on last */
    if(tb&&String(tb.url||"").indexOf(api.runtime.getURL(""))===0){
      try{ var all=await api.tabs.query({currentWindow:true});
        var ot=S.task&&(S.task.status==="running"||S.task.status==="ready")?S.task:null, rt=ot?(ot.tabIds||[]).slice():[];   /* not a tab the research opened */
        if(ot&&S.inspect&&S.inspect.taskId===ot.id) (S.inspect.entries||[]).forEach(function(e){ if(e.role!=="anchor"&&e.tabId!=null) rt.push(e.tabId); });
        rt=rt.concat(r["cc.siteTabs"]||[]);
        var web=all.filter(function(x){ return /^https?:/i.test(x.url||"")&&rt.indexOf(x.id)===-1; }).sort(function(a,b){ return (b.lastAccessed||0)-(a.lastAccessed||0); })[0];
        if(web) tb=web; }catch(_){} }
    await loadGrants();
    /* the tab, its website and its product change together, without a pause in between: a click on Verify or Check during a
       refresh must never meet the panel's own tab, or this tab with the product of the one before */
    S.tab=tb; S.key=null;
    S.host=S.tab?hostOf(S.tab.url):null;
    var gt=S.tab&&(r["cc.gate"]||{})[S.tab.id]; S.gate=gt&&gt.url===String(S.tab.url||"").split("#")[0]?gt.text:null;
    $("#verifyBtn2").classList.toggle("hidden",!(S.tab&&/^https?:/i.test(S.tab.url||"")));
    renderChips(); renderPrefNote();

    /* a website outside the list: shown once you had it read ("Read this page", "Verify this price") or research opened it */
    var here=String(S.tab&&S.tab.url||"").split("#")[0], own=supported(S.host)?null:Object.keys(S.items).filter(function(k){ var x=S.items[k]; return x.kind!=="cart"&&String(x.url||"").split("#")[0]===here; })[0]||null;
    if(own){
      $("#unsupported").classList.add("hidden"); $("#grantBox").classList.add("hidden"); $("#pageBody").classList.remove("hidden");
      S.key=own; renderPage();
    }else if(!supported(S.host)){
      S.key=null; $("#readBtn").classList.toggle("hidden",!(S.tab&&/^https?:/i.test(S.tab.url||"")));
      $("#grantBox").classList.add("hidden");
      $("#pageBody").classList.add("hidden");
      $("#unsupported").classList.remove("hidden");
    }else{
      $("#unsupported").classList.add("hidden");
      var base=S.host.replace(/^www\./,"");
      var root=HOSTS.filter(function(h){ return base===h||base.endsWith("."+h); })[0]||base;
      if(!S.grants[root]){
        $("#grantHost").textContent=S.host;
        $("#grantBox").classList.remove("hidden");
        $("#pageBody").classList.add("hidden");
      }else{
        $("#grantBox").classList.add("hidden");
        $("#pageBody").classList.remove("hidden");
        var key=null, lt=r["cc.lastTab"], kind=CameoRetailers.kindOf(S.tab.url||"");
        if(kind==="cart") key=S.host+":cart";
        else if(kind==="product"){ var pid=CameoRetailers.idOf(S.tab.url||""); if(pid) key=S.host+":"+(CameoRetailers.isAmazon(S.host)?pid.toUpperCase():pid); }
        if(!key&&lt&&S.tab&&lt.tabId===S.tab.id) key=lt.key;
        if(!key){
          var u=(S.tab.url||"").split("?")[0];
          key=Object.keys(S.items).filter(function(k){ return (S.items[k].url||"").split("?")[0]===u; })[0]||null;
        }
        S.key=key; renderPage();
      }
    }
    render();
    renderPageVerdict();
    if(typeof renderSites==="function") renderSites();
    markShown();
  }catch(e){ fail((e&&e.message)||e); }
}
function fillSelects(){
  var c=$("#catSel"), u=$("#curSel");
  if(!c.options.length) CameoRetailers.CATS.forEach(function(x){ var o=document.createElement("option"); o.value=x.id; o.textContent=x.label; c.appendChild(o); });
  if(!u.options.length){ var a=document.createElement("option"); a.value="any"; a.textContent="Anything"; u.appendChild(a);
    CURRENCIES.forEach(function(x){ var o=document.createElement("option"); o.value=x; o.textContent=x; u.appendChild(o); }); } }
function renderPrefNote(){
  var st=S.settings, c=st.currency||"any", b=[];
  if(st.pin&&!validPin(st.pin)) b.push("A pincode has 6 digits and doesn't start with 0.");
  else if((validPin(st.pin)||liveOn())&&st.pinCheck===false) b.push("Nearby stores are off (see the options below).");
  if(liveOn()&&S.settings.currencyAuto!==false&&S.live.currency) b.push("Currency uses your live location: "+S.live.currency+".");
  if(c!=="any") b.push("Only shops that price in "+c+" are searched; amounts are never converted.");
  var off=CameoRetailers.SITES.filter(function(x){ return S.picked[x.host]&&siteOff(x); }).map(function(x){ return x.label; });
  if(off.length) b.push("Left out for this "+((st.cat||"any")!=="any"?"type":"currency")+": "+off.join(", ")+".");
  $("#prefNote").textContent=b.join(" ");
  $("#prefNote").classList.toggle("hidden",!b.length); }

/* ---------- events ---------- */
function on(id,fn){ var el=$(id); if(el) el.addEventListener("click",function(ev){ ev.preventDefault(); try{ fn(ev); }catch(e){ fail((e&&e.message)||e); } }); }

on("#planBtn",function(){ S.anchor=null; planIt(); });
on("#verifyBtn",verifyPage);
on("#verifyBtn2",verifyPage);
on("#readBtn",readPage);
$("#catSel").addEventListener("change",function(e){ S.settings.cat=e.target.value; saveSettings(); renderChips(); renderPrefNote(); });
$("#curSel").addEventListener("change",function(e){ S.settings.currency=e.target.value; S.settings.currencyAuto=false; saveSettings(); renderChips(); renderPrefNote(); });
$("#pinIn").addEventListener("input",function(e){ var v=e.target.value.replace(/\D/g,"").slice(0,6); if(v!==e.target.value) e.target.value=v; S.settings.pin=v; saveSettings(); renderPrefNote(); });
$("#radiusSel").addEventListener("change",function(e){ S.settings.radius=parseInt(e.target.value,10)||5; saveSettings(); });
$("#pinChk").addEventListener("change",function(e){ S.settings.pinCheck=e.target.checked; saveSettings(); renderPrefNote(); });
$("#siteLocChk").addEventListener("change",function(e){ S.settings.siteLoc=e.target.checked; saveSettings(); });
/* the Firefox prompt must be the first call in the click, before any await */
on("#liveBtn",function(){
  if(liveOn()){ toast("Live location is on. Use “Stop using it” below to turn it off."); return; }
  var asked;
  try{ asked=api.permissions.request({permissions:["geolocation"],origins:["https://nominatim.openstreetmap.org/*"]}); }catch(e){ asked=Promise.reject(e); }
  asked.then(function(ok){
    if(!ok){ status("err","Location not allowed","Firefox did not give Cameo Cart your location. You can type your pincode instead."); return; }
    return locateMe(false);
  }).catch(function(e){ status("err","Could not get your location",geoErr(e)+" You can type your pincode instead."); });
});
$("#liveNote").addEventListener("click",function(e){
  var a=e.target.closest("a"); if(!a) return; e.preventDefault();
  if(a.id==="liveStop") stopLive();
  if(a.id==="liveCurrency"&&S.live&&S.live.currency){ S.settings.currencyAuto=true; S.settings.currency=S.live.currency; $("#curSel").value=S.live.currency; saveSettings(); renderChips(); renderPrefNote(); toast("Currency set from your live location."); }
  if(a.id==="liveRefresh") api.permissions.request({permissions:["geolocation"],origins:["https://nominatim.openstreetmap.org/*"]}).then(function(ok){ if(!ok) throw new Error("Firefox did not grant location access."); return locateMe(false); }).catch(function(err){ status("err","Could not update your location",geoErr(err)); }); });
$("#filterKind").addEventListener("change",function(){ render(); });
$("#sortBy").addEventListener("change",function(){ render(); });
$("#chanSel").addEventListener("change",function(e){
  S.settings.channel=e.target.value; saveSettings(); render();
});
on("#qBtn",async function(){
  var shop=$("#qStore").value.trim(), p=parseFloat(String($("#qPrice").value).replace(/,/g,"")), n=parseFloat(String($("#qQty").value).replace(/,/g,"")), u=$("#qUnit").value;
  if(!shop||!(p>0)){ toast("Enter a shop name and a price."); return; }
  var t=await getTask(); if(!t) return;
  t.results=t.results||[];
  t.results.push({asin:"manual-"+Date.now(),title:t.query+(n>0?" ("+n+" "+u+")":"")+" (shop quote)",price:p,
    currency:t.currency&&t.currency!=="any"?t.currency:(CameoAnalysis.dominantCurrency(t.results)||"INR"),
    qty:n>0?n:null,qtyUnit:n>0?u:null,host:shop,store:shop,channel:"offline",manual:true,url:null});
  await putTask(t); S.task=t; $("#qStore").value=""; $("#qPrice").value=""; $("#qQty").value=""; render(); toast("Added.");
});
/* "Add price" on a nearby store: the quote form, filled with the store and the best deal's pack size */
function addPriceFor(store){
  $("#qStore").value=store||"";
  var x=S.lastA&&S.lastA.pick, q=x&&x.q;
  if(q){ var n=q.n, u="pcs"; if(q.d==="g"){ if(n>=1000){ n=n/1000; u="kg"; } else u="g"; } else if(q.d==="ml"){ if(n>=1000){ n=n/1000; u="l"; } else u="ml"; }
    $("#qQty").value=String(Math.round(n*1000)/1000); $("#qUnit").value=u; }
  $("#qStore").scrollIntoView({behavior:"smooth",block:"center"}); setTimeout(function(){ $("#qPrice").focus(); },300); }
on("#approveBtn",approve);
/* a running research is dropped (reset, delete all data): its tabs go too */
async function dropTask(){ await siteStop(true); var t=await getTask(); if(t&&(t.status==="running"||t.status==="ready")) await closeTabs(t); }
on("#denyBtn",async function(){ await write({"cc.task":null,"cc.inspect":null,"cc.inject":{},"cc.nearby":null}); S.task=null; S.inspect=null; S.nearby=null; S.anchor=null; status("","Cancelled","Nothing was opened."); render(); renderPageVerdict(); });
on("#stopBtn",stopTask);
on("#finishBtn",finishTask);
on("#rereadBtn",async function(){ status("busy","Re-reading tabs…",""); await pokeTabs(); setTimeout(loadAll,1500); });
on("#resetBtn",async function(){ await dropTask(); await locked(function(){ return write({"cc.task":null,"cc.inspect":null,"cc.inject":{},"cc.nearby":null}); }); S.task=null; S.inspect=null; S.view=null; S.nearby=null; S.anchor=null; status("","Task reset","Type a new search."); render(); renderPageVerdict(); });
on("#viewClose",function(){ S.view=null; render(); });
on("#inspBtn",function(){ locked(async function(){ var t=await getTask(); var ins=await getInspect(); if(t&&!(ins&&ins.taskId===t.id)){ t.options=t.options||{}; t.options.inspect=true; await startInspect(t); } }); });
/* web-result pages: the Firefox prompt must be the first call in the click, before any await */
on("#engApprove",function(){
  var ins=S.inspect; if(!ins||!ins.engine||ins.engine.state!=="pending") return;
  var asked=api.permissions.request({origins:engineOrigins(ins.engine.list)});
  $("#engApprove").disabled=true;
  asked.then(async function(ok){
    $("#engApprove").disabled=false;
    if(!ok){ status("err","Access not granted","The result pages were not opened. Approve again, or Skip."); return; }
    await locked(async function(){ var t=await getTask(), cur=await getInspect(); if(!t||!cur||!cur.engine||cur.engine.state!=="pending") return; cur.engine.state="approved"; await openEngine(t,cur); });
    loadGrants().then(renderChips);
  }).catch(function(e){ $("#engApprove").disabled=false; fail((e&&e.message)||e); });
});
on("#engSkip",function(){ locked(async function(){ var cur=await getInspect(); if(cur&&cur.engine&&cur.engine.state==="pending"){ cur.engine.state="skipped"; await putInspect(cur); } }).then(render); });
on("#diagBtn",runDiag);

$("#q").addEventListener("keydown",function(e){ if(e.key==="Enter"){ e.preventDefault(); planIt(); } });

document.addEventListener("click",function(e){
  var o=e.target.closest("[data-openurl]");
  if(o){ api.tabs.create({url:o.dataset.openurl}); return; }
  var ap=e.target.closest("[data-addprice]");
  if(ap){ addPriceFor(ap.dataset.addprice); return; }
  var v=e.target.closest("[data-hview]");
  if(v){ var h=S.history[parseInt(v.dataset.hview,10)]; if(h){ S.view=h; render(); $("#resBox").scrollIntoView({behavior:"smooth"}); } return; }
  var rdel=e.target.closest("[data-rdel]");
  if(rdel){ delReport(rdel.dataset.rdel); return; }
  var so=e.target.closest("[data-sopen]");
  if(so){ var it=S.items[so.dataset.sopen]; if(it) api.tabs.create({url:it.url}); return; }
  var sd=e.target.closest("[data-sdel]");
  if(sd){ delete S.items[sd.dataset.sdel]; write({"cc.items":S.items}).then(function(){ toast("Deleted."); renderSaved(); }); return; }
});

$("#permList").addEventListener("click",async function(e){
  var g=e.target.closest("[data-grant]");
  if(g){
    var ok=await api.permissions.request({origins:[pat(g.dataset.grant)]});
    toast(ok?"Access granted.":"Access not granted.");
    renderPerms(); loadAll(); return;
  }
  if(e.target.closest("[data-allrevoke]")){ await api.permissions.remove({origins:[ALL_SITES]}); toast("Access to all websites revoked."); renderPerms(); loadAll(); return; }
  var og=e.target.closest("[data-ogrant]");
  if(og){ var ok2=await api.permissions.request({origins:keyOrigins(og.dataset.ogrant)}); toast(ok2?"Access granted.":"Access not granted."); renderPerms(); return; }
  var orv=e.target.closest("[data-orevoke]");
  if(orv){ await api.permissions.remove({origins:keyOrigins(orv.dataset.orevoke)}); toast("Access revoked."); renderPerms(); return; }
  var r=e.target.closest("[data-revoke]");
  if(r){ await api.permissions.remove({origins:[pat(r.dataset.revoke)]}); toast("Access revoked."); renderPerms(); loadAll(); }
});

on("#grantBtn",async function(){
  if(!S.host) return;
  var ok=await api.permissions.request({origins:[pat(S.host)]});
  if(!ok){ $("#grantMsg").textContent="Not granted. Nothing was read. Try again any time."; return; }
  $("#grantMsg").textContent="";
  toast("Granted. Reloading page…");
  if(S.tab) api.tabs.reload(S.tab.id);
  setTimeout(loadAll,1600);
});
on("#rescanBtn",async function(){
  if(!S.tab){ fail("No active tab."); return; }
  if(!supported(S.host)){ await readPage(); return; }
  try{ await api.tabs.sendMessage(S.tab.id,{type:"rescan"}); toast("Re-reading…"); setTimeout(loadAll,1500); }
  catch(_){ fail("Could not reach this page. Reload it, then Re-read."); }
});
on("#saveBtn",async function(){
  if(!S.tab) return;
  try{ await api.tabs.sendMessage(S.tab.id,{type:"rescan"}); toast("Saved. Prices update only when you visit."); setTimeout(loadAll,1400); }
  catch(_){ fail("Could not reach this page. Reload it first."); }
});
$("#savedSearch").addEventListener("input",renderSaved);
/* another open console (sidebar or console tab) takes the change over at once; by = who wrote it */
var ME=Math.random().toString(36).slice(2), setRev=0;
function saveSettings(){ setRev++; S.settings.by=ME; return write({"cc.settings":S.settings}); }
$("#inspChk").addEventListener("change",function(e){ S.settings.inspect=e.target.checked; saveSettings(); });
$("#pagesMax").addEventListener("change",function(e){ S.settings.pagesMax=parseInt(e.target.value,10)||40; saveSettings(); });
$("#reloadChk").addEventListener("change",function(e){ S.settings.reloadTest=e.target.checked; saveSettings(); });
$("#oneOkChk").addEventListener("change",function(e){ S.settings.oneOk=e.target.checked; saveSettings(); });
$("#closeChk").addEventListener("change",function(e){ S.settings.closeTabs=e.target.checked; saveSettings(); });
$("#histChk").addEventListener("change",function(e){ S.settings.history=e.target.checked; saveSettings(); });
on("#repBtn",function(){
  var t=$("#repText").value.trim(); if(!t){ toast("Describe what happened first."); return; }
  addReport({source:"you",kind:$("#repKind").value,text:t.slice(0,600)}); $("#repText").value=""; toast("Saved as user-reported.");
});
$("#badgeChk").addEventListener("change",function(e){
  S.settings.showBadge=e.target.checked; saveSettings();
});
on("#themeBtn",function(){
  var n=document.documentElement.getAttribute("data-theme")==="ink"?"paper":"ink";
  document.documentElement.setAttribute("data-theme",n);
  S.settings.theme=n; saveSettings();
});
on("#exportBtn",async function(){
  var hp=(await read("cc.helper"))["cc.helper"]||null;
  var payload={app:"cameo-cart",version:VERSION,exportedAt:new Date().toISOString(),
    items:S.items,settings:S.settings,history:S.history,reports:S.reports,helper:hp};
  var b=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  var u=URL.createObjectURL(b), a=document.createElement("a");
  a.href=u; a.download="cameo-cart-export.json"; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(u); },4000); toast("Exported.");
});
on("#importBtn",function(){ $("#importFile").click(); });
$("#importFile").addEventListener("change",function(e){
  var f=e.target.files[0]; if(!f) return;
  var rd=new FileReader();
  rd.onload=function(){
    var d;
    try{ d=JSON.parse(rd.result); }catch(_){ $("#importMsg").textContent="Not valid JSON. Nothing changed."; return; }
    if(!d||d.app!=="cameo-cart"||typeof d.items!=="object"){ $("#importMsg").textContent="Not a Cameo Cart export. Nothing changed."; return; }
    var added=0,merged=0;
    if(d.reports&&typeof d.reports==="object") Object.keys(d.reports).forEach(function(h){
      var have=(S.reports[h]||[]).map(function(x){ return x.id; });
      S.reports[h]=(S.reports[h]||[]).concat((d.reports[h]||[]).filter(function(x){ return x&&x.id&&have.indexOf(x.id)===-1; })).slice(-40); });
    write({"cc.reports":S.reports});
    /* Financial helper list: items you don't have yet are added */
    if(d.helper&&Array.isArray(d.helper.list)) read("cc.helper").then(function(r){ var h=r["cc.helper"]; if(!h) return write({"cc.helper":d.helper});
      var ids=(h.list||[]).map(function(x){ return x.id; }); h.list=(h.list||[]).concat(d.helper.list.filter(function(x){ return x&&x.id&&ids.indexOf(x.id)===-1; })); return write({"cc.helper":h}); });
    Object.keys(d.items).forEach(function(k){
      var n=d.items[k]; if(!n||typeof n!=="object") return;
      if(!S.items[k]){ S.items[k]=n; added++; return; }
      var c=S.items[k];
      var stamp=function(o){ return new Date(o.lastSeen||0).getTime(); };
      if(stamp(n)>stamp(c)){ c.lastSeen=n.lastSeen;c.lastPrice=n.lastPrice;c.lastWas=n.lastWas;c.lastDelivery=n.lastDelivery;c.title=n.title||c.title; }
      var seen={}; (c.prices||[]).forEach(function(p){ seen[p.at]=1; });
      (n.prices||[]).forEach(function(p){ if(!seen[p.at]){ c.prices.push(p); seen[p.at]=1; } });
      c.prices=(c.prices||[]).slice(-90); merged++;
    });
    write({"cc.items":S.items}).then(function(){
      $("#importMsg").textContent="Imported: "+added+" added, "+merged+" merged. Import never deletes.";
      renderSaved();
    });
  };
  rd.readAsText(f); e.target.value="";
});
on("#wipeBtn",async function(){
  var n=Object.keys(S.items).length;
  var btn=$("#wipeBtn");
  if(!btn.dataset.armed){ btn.dataset.armed="1"; btn.textContent="Click again to delete "+n+" item(s) and all history";
    setTimeout(function(){ delete btn.dataset.armed; btn.textContent="Delete all data"; },5000); return; }
  delete btn.dataset.armed; btn.textContent="Delete all data";
  await dropTask();
  await api.storage.local.clear();
  await write({"cc.settings":Object.assign({},DEF_SET)});
  S.items={};S.task=null;S.history=[];S.inspect=null;S.reports={};S.view=null;S.pickedEng={};S.nearby=null;S.anchor=null;S.live=null;S.site=null;S.checks={};
  try{ await api.permissions.remove({permissions:["geolocation"]}); }catch(_){}
  toast("All data deleted."); loadAll(); renderSaved(); renderPerms();
});

api.storage.onChanged.addListener(function(ch,area){
  if(area!=="local") return;
  if(ch["cc.task"]){ var was=ch["cc.task"].oldValue||{}; S.task=ch["cc.task"].newValue||null; render();
    if(S.task&&S.task.endMsg&&!was.endMsg&&was.id===S.task.id&&S.endedHere!==S.task.id) showEnd(S.task.endMsg,S.task.status); }
  if(ch["cc.history"]){ S.history=ch["cc.history"].newValue||[]; render(); }
  if(ch["cc.gate"]) loadAll();
  if(ch["cc.items"]){ S.items=ch["cc.items"].newValue||{}; loadAll(); }
  if(ch["cc.inspect"]){ S.inspect=ch["cc.inspect"].newValue||null; render(); }
  if(ch["cc.readings"]){ clearTimeout(render._rt); render._rt=setTimeout(render,400); }
  if(ch["cc.reports"]){ S.reports=ownReports(ch["cc.reports"].newValue); renderReports(); }
  if(ch["cc.nearby"]){ S.nearby=ch["cc.nearby"].newValue||null; clearTimeout(render._rt); render._rt=setTimeout(render,300); }
  if(ch["cc.live"]){ S.live=ch["cc.live"].newValue||null; renderLive(); }
  if(ch["cc.settings"]&&(ch["cc.settings"].newValue||{}).by!==ME){ setRev++; S.settings=Object.assign({},DEF_SET,ch["cc.settings"].newValue||{}); showSettings(); renderPrefNote(); render(); }
});
try{
  api.tabs.onActivated.addListener(function(){ loadAll(); });
  api.tabs.onUpdated.addListener(function(id,info){ if(info.status==="complete") loadAll(); });
}catch(_){}

loadAll().then(runDiag);
