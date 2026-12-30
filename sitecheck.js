"use strict";
/* Cameo Cart — sitecheck.js v3.8.0. The website check: opens many pages of a website in a few background tabs, reads each one
   and its code, tests the basket and the checkout page if you ticked that, and puts together what the pages show.
   Used by "Check this whole website" (This page) and, for every shop a research opened, by the research itself.
   cc.site: the check that is running (written only by the console that runs it) · cc.siteStop: its id once you press Stop
   cc.siteBeat: which console runs it, renewed every 2 s; another one takes over only when that stops
   cc.siteTabs: its tabs, so nothing they load is saved as a page you visited · cc.siteChecks: the last result per website */
var SC={ run:null, wait:{}, gone:{}, saving:null };
var SITE_FILES=["retailers.js","code-reader.js","detectors.js","site-core.js","content.js","pageprobe.js"];
var CT={ load:20000, probe:30000, nav:14000, research:170000 };
async function getSite(){ var r=await read("cc.site"); return r["cc.site"]||null; }
async function getChecks(){ var r=await read("cc.siteChecks"); return r["cc.siteChecks"]||{}; }
function rootHost(h){ return CameoSite.rootOf(String(h||"").replace(/^www\./,"")); }
function siteRunning(){ return !!(S.site&&S.site.state==="running"); }

/* ---------- saving ---------- */
function slim(J){ var o=Object.assign({},J); o.sites=J.sites.map(function(s){ var c=Object.assign({},s); delete c.seen; delete c.busy; return c; }); return o; }
async function siteSave(J,now){
  if(!now){ if(SC.saving) return; SC.saving=setTimeout(function(){ SC.saving=null; if(SC.run===J.id) siteSave(J,true); },900); return; }
  if(SC.saving){ clearTimeout(SC.saving); SC.saving=null; }
  S.site=J; await write({"cc.site":slim(J)}); renderSites(); }
async function siteTabs(J){ await write({"cc.siteTabs":J.tabs}); }

/* ---------- tabs ---------- */
try{ api.tabs.onUpdated.addListener(function(id,info,tab){ if(/^about:blank/.test(info.url||(tab&&tab.url)||"")) return;   /* the empty tab itself has loaded, not the page */
    var g=SC.gone[id]; if(g){ if(info.status==="loading") g.left=g.left||Date.now(); if(info.status==="complete"&&g.left) g.done(); }
    var w=SC.wait[id]; if(!w) return; if(info.status==="loading"||info.url) w.began=true; if(info.status==="complete"&&w.began){ delete SC.wait[id]; w.done("complete"); } }); }catch(_){}
/* opens an address in a tab and waits until it can be read. Slow pictures and adverts are not waited for */
function arrive(tabId,start,ms){ return new Promise(function(res){
  var over=false, t0=Date.now(), done=function(x){ if(over) return; over=true; clearInterval(iv); delete SC.wait[tabId]; res(x); };
  SC.wait[tabId]={began:false,done:done};
  var iv=setInterval(async function(){ if(over) return; if(Date.now()-t0>ms) return done("timeout"); var w=SC.wait[tabId]; if(!w||!w.began||Date.now()-t0<3500) return;
    try{ var r=await api.scripting.executeScript({target:{tabId:tabId},func:function(){ return document.readyState!=="loading"&&location.protocol.indexOf("http")===0; }}); if(r&&r[0]&&r[0].result) done("ready"); }catch(_){} },700);
  start().catch(function(){ done("closed"); }); }); }
function goTo(tabId,url){ return arrive(tabId,function(){ return api.tabs.update(tabId,{url:url}); },CT.load); }
async function siteTab(J){ var t=await openTab(J,"about:blank"); J.tabs.push(t.id); await siteTabs(J); return t.id; }
async function shutTab(J,id){ if(id==null) return; J.tabs=J.tabs.filter(function(x){ return x!==id; }); await closeOne(J,id); await siteTabs(J); }
async function closeOne(J,id){
  try{ var t=await api.tabs.get(id); if(J.windowId!=null&&t.windowId===J.windowId){ var all=await api.tabs.query({windowId:t.windowId}); if(all.length===1) await api.tabs.create({windowId:t.windowId}); if(t.active&&J.homeTab!=null&&J.homeTab!==id) await api.tabs.update(J.homeTab,{active:true}).catch(function(){}); } await api.tabs.remove(id); }catch(_){} }
async function probe(tabId,step,more){ return tell(tabId,step,Object.assign({type:"probe",step:step},more||{})); }
/* your location on that website, in the tab of the basket test: its own location button or pincode box, as on product pages. The
   website remembers it, so the basket's delivery cost is the one for your address */
async function sitePlace(J,tab){
  if(!J.loc) return null; var m={type:"setPlace",pin:J.loc.pin,geo:J.loc.geo}, r=await tell(tab,"place",m);
  if(r&&r.moved) r=await tell(tab,"placeread",Object.assign({},m,{mode:"read"}));   /* it reloaded itself with the new location */
  var v=r&&!r.lost?r:null; return v?{status:v.status,text:v.text||"",why:v.why||null,shows:v.shows||null,pin:v.pin||J.loc.pin||null,method:v.method||null}:{status:"unchecked",text:"",why:"The page did not answer.",pin:J.loc.pin||null}; }
async function tell(tabId,step,msg){
  var last="";
  for(var i=0;i<2;i++){
    try{
      await api.scripting.executeScript({target:{tabId:tabId},func:function(){ window.__ccKind="site"; }});
      await api.scripting.executeScript({target:{tabId:tabId},files:SITE_FILES});
      /* a pressed button can lead to another page before the answer comes back: that is an answer, too */
      var acts=step==="add"||step==="remove"||step==="place", away=acts?new Promise(function(done){ var g=SC.gone[tabId]={left:0,done:function(){ setTimeout(function(){ done({moved:true}); },250); }}; g.iv=setInterval(function(){ if(g.left&&Date.now()-g.left>7000) done({moved:true}); },800); }):new Promise(function(){});
      var r; try{ r=await Promise.race([api.tabs.sendMessage(tabId,msg).catch(function(e){ if(acts&&SC.gone[tabId]&&SC.gone[tabId].left) return away; throw e; }), away, sleep(step==="place"?34000:acts?25000:CT.probe).then(function(){ return {ok:false,error:"no answer"}; })]); }
      finally{ if(SC.gone[tabId]){ clearInterval(SC.gone[tabId].iv); delete SC.gone[tabId]; } }
      if(r&&r.moved) return {lost:true,moved:true}; if(r&&r.ok) return r.r||r.v; last=(r&&r.error)||"no answer"; if(step!=="read"&&step!=="basket"&&step!=="reached"&&step!=="look") break;
    }catch(e){ last=String((e&&e.message)||e); if(step==="add"||step==="remove"||step==="checkout"||step==="place") break; await sleep(900); } }
  return {lost:true, error:last}; }
function whyLost(e){ e=String(e||""); return /permission|host/i.test(e)?"Firefox didn't give access to this address":/no answer/.test(e)?"the page did not answer in time":/closed|Invalid tab/i.test(e)?"its tab was closed":"the page could not be read"; }

/* ---------- starting ---------- */
/* spec: [{host, url, label, product, key, mine:[urls]}] */
async function siteBegin(spec,o){
  var home=null; try{ home=(await api.tabs.query({active:true,currentWindow:true}))[0]||null; }catch(_){}
  var J={ id:Date.now().toString(36)+Math.random().toString(36).slice(2,5), taskId:o.taskId||null, sess:await sessId(), windowId:o.windowId!=null?o.windowId:home?home.windowId:null, homeTab:o.homeTab!=null?o.homeTab:home?home.id:null,
    state:"running", startedAt:Date.now(), max:o.max, cart:!!o.cart, loc:o.loc&&(o.loc.pin||o.loc.geo)?{pin:o.loc.pin||null,geo:o.loc.geo||null}:null, tabs:[], sites:[] };
  for(var i=0;i<spec.length;i++){ var x=spec[i], origin=null; try{ origin=new URL(x.url).origin; }catch(_){ continue; }
    var s={ host:x.host, root:rootHost(x.host), label:x.label||hostBase(x.host), key:x.key||null, origin:origin, pages:[], seen:{}, left:0, state:"running", product:x.product?{url:x.product}:null, cart:{state:o.cart?"wait":"off"} };
    var ok=false; try{ ok=await api.permissions.contains({origins:["*://*."+s.root+"/*"]}); }catch(_){} if(!ok) s.state="noaccess";
    CameoSite.addLinks(s,[{u:origin+"/",t:"Home"}].concat(x.product?[{u:x.product,t:""}]:[]),CameoRetailers); CameoSite.addLinks(s,(x.mine||[]).map(function(u){ return {u:u,t:""}; }),CameoRetailers,"tabs");
    J.sites.push(s); }
  await write({"cc.siteStop":null,"cc.siteBeat":{id:J.id,who:ME,at:Date.now()}}); await siteSave(J,true); siteRun(J.id); return J; }

/* ---------- running ---------- */
async function siteRun(id){
  if(SC.run) return; SC.run=id;
  var J=null, beat=null;
  try{
    J=await getSite(); if(!J||J.id!==id||J.state!=="running") return;
    J.sites.forEach(function(s){ s.seen={}; s.busy=0; s.pages.forEach(function(p){ s.seen[p.u.replace(/^https?:\/\/(?:www\.)?/,"")]=1; if(p.state==="open") p.state="new"; }); });
    /* tabs left by a console that was closed half-way */
    var old=J.tabs.slice(); J.tabs=[]; for(var i=0;i<old.length;i++) await closeOne(J,old[i]); await siteTabs(J);
    S.site=J; J.stopped=false; var last=0;
    beat=setInterval(async function(){ try{ if(Date.now()-last>1900){ last=Date.now(); await write({"cc.siteBeat":{id:J.id,who:ME,at:last}}); }
      var st=(await read("cc.siteStop"))["cc.siteStop"]; if(st===J.id&&!J.stopped){ J.stopped=true; siteSave(J); } if(J.taskId&&!J.stopped&&Date.now()-J.startedAt>CT.research) J.late=true; }catch(_){} },700);
    var live=J.sites.filter(function(s){ return s.state==="running"; }), n=Math.min(6,live.length===1?5:2*live.length), jobs=[];
    for(var w=0;w<n;w++) jobs.push(siteWorker(J));
    if(J.cart) for(var c=0;c<Math.min(3,live.length);c++) jobs.push(cartLane(J));
    await Promise.all(jobs);
    await siteFinish(J);
  }catch(e){ if(J){ J.error=String((e&&e.message)||e).slice(0,200); await siteFinish(J).catch(function(){}); } else fail((e&&e.message)||e); }
  finally{ clearInterval(beat); SC.run=null; } }
function siteOver(J){ return J.stopped||J.late; }
function tried(s){ return s.pages.filter(function(p){ return p.state!=="new"&&p.state!=="dup"; }).length; }
function siteJob(J){
  var one=J.sites.length===1, best=null;
  J.sites.forEach(function(s){ if(s.state!=="running"||s.busy>=(one?5:3)||tried(s)>=J.max) return; if(!CameoSite.next(s)) return; if(!best||s.busy+tried(s)/50<best.busy+tried(best)/50) best=s; });
  if(!best) return null; var p=CameoSite.next(best); p.state="open"; best.busy++; return {s:best,p:p}; }
async function siteWorker(J){
  var tab=null;
  while(!siteOver(J)){
    var j=siteJob(J);
    if(!j){ if(J.sites.some(function(s){ return s.busy>0; })){ await sleep(350); continue; } j=siteAgain(J); if(!j) break;
      try{ if(tab==null) tab=await siteTab(J); await sitePageAgain(J,j,tab); }catch(_){} siteSave(J); continue; }
    try{ if(tab==null) tab=await siteTab(J); await sitePage(J,j.s,j.p,tab); }
    catch(e){ j.p.state="failed"; j.p.why="the page could not be read"; try{ await api.tabs.get(tab); }catch(_){ tab=null; } }
    j.s.busy--; siteSave(J); }
  await shutTab(J,tab); }
/* a page with a countdown is opened a second time, at least 12 s later: a timer that is back at its start says so itself */
function siteAgain(J){ for(var i=0;i<J.sites.length;i++){ var s=J.sites[i]; if(s.again||s.state!=="running") continue; var p=s.pages.filter(function(x){ return x.state==="read"&&x.sig&&x.sig.timer; }).sort(function(a,b){ return a.sig.timer.at-b.sig.timer.at; })[0]; s.again=true; if(p) return p; } return null; }
async function sitePageAgain(J,p,tab){
  var a=p.sig.timer, w=12000-(Date.now()-a.at); while(w>0&&!siteOver(J)){ await sleep(Math.min(w,700)); w=12000-(Date.now()-a.at); } if(siteOver(J)) return;
  await goTo(tab,p.u); var r=await probe(tab,"read",{quick:true}), b=r&&r.sig&&r.sig.timer; if(!b||Math.abs(b.start-a.start)>2) return;
  p.findings=(p.findings||[]).concat([{id:"DP-01",name:"Countdown starts over when the page is opened again",tier:"observed",evidence:"Opened twice, "+Math.round((b.at-a.at)/1000)+" s apart. Both times the countdown began at about "+Math.floor(b.start/60)+" min"+(b.start%60?" "+Math.round(b.start%60)+" s":"")+".",
    detail:"A countdown to a real end time would show less time on the second visit.",notProven:"This does not prove that the offer never ends. It proves the timer counts from the moment the page is opened."}]); }
async function sitePage(J,s,p,tab){
  p.at=Date.now(); var how=await goTo(tab,p.u); if(how==="closed"){ p.state="failed"; p.why="its tab was closed"; throw new Error("closed"); }
  var r=await probe(tab,"read",{quick:J.max>25||!!J.taskId});
  if(r.lost&&!p.tries&&!siteOver(J)){ p.tries=1; p.state="new"; await sleep(700); return; }   /* once more, later */
  if(r.lost){ p.state="failed"; p.why=how==="timeout"?"it did not load in time":whyLost(r.error); p.err=String(r.error||"").slice(0,160); return; }
  if(r.gate){ p.state="failed"; p.why="a check or error page (“"+r.gate+"”)"; s.gates=(s.gates||0)+1; if(s.gates>=2&&!CameoSite.count(s,["read"])){ s.state="gated"; s.gate=r.gate; } return; }
  p.title=r.title; CameoSite.addLinks(s,r.links,CameoRetailers);
  if(/\b(?:404|page not found|page (?:can.?t|cannot|could not) be found|not found)\b/i.test(r.title)&&!r.product){ p.state="gone"; return; }
  var fin=CameoSite.tidy(r.url,CameoRetailers), key=fin&&fin.replace(/^https?:\/\/(?:www\.)?/,"");
  if(fin&&fin!==p.u){ if(CameoSite.rootOf(hostOf(fin))!==s.root){ p.state="failed"; p.why="it leads to another website"; return; }
    if(s.pages.some(function(x){ return x!==p&&x.state==="read"&&x.u===fin; })){ p.state="dup"; return; } s.seen[key]=1; p.u=fin; }
  if(r.product&&p.type!=="product"&&p.type!=="home") p.type="product"; else if(p.type==="product"&&!r.product) p.type=r.kind==="product"?"product":"category";
  if(!r.sells) s.refers=true;
  p.findings=r.findings.map(function(f){ return {id:f.id,name:f.name,tier:f.tier,evidence:f.evidence,detail:f.detail,notProven:f.notProven}; }); p.sig=r.sig; p.opened=r.opened||0; if(r.code){ s.scripts=(s.scripts||0)+(r.code.scripts||0); (r.codeUrls||[]).forEach(function(u){ s.files=s.files||[]; if(s.files.length<200&&s.files.indexOf(u)===-1) s.files.push(u); }); } p.state="read"; p.ms=Date.now()-p.at;
  if(r.product&&r.facts&&(!s.product||!s.product.url)) s.product={url:fin||p.u}; }

/* ---------- the basket and the checkout page ---------- */
async function cartLane(J){
  for(;;){ var s=J.sites.filter(function(x){ return x.cart.state==="wait"; }).sort(function(a,b){ return (b.product?1:0)-(a.product?1:0); })[0]; if(!s) return;
    if(s.state!=="running"){ s.cart={state:"skipped",why:s.state==="noaccess"?"no access to this website":"the website shows a check page"}; continue; }
    if(siteOver(J)){ s.cart={state:"skipped",why:J.stopped?"you stopped the check":"the time limit was reached"}; continue; }
    if(!s.product||!s.product.url){ if(s.busy>0||(tried(s)<J.max&&CameoSite.next(s))){ await sleep(600); continue; } s.cart={state:"skipped",why:"no product page with an “Add to cart” button was found"}; continue; }
    s.cart={state:"running",step:"product page",url:s.product.url}; siteSave(J);
    var tab=null; try{ tab=await siteTab(J); await cartTest(J,s,tab); }catch(e){ s.cart.state=s.cart.state==="running"?"failed":s.cart.state; s.cart.why=s.cart.why||"the test could not be finished"; }
    delete s.cart.step; await shutTab(J,tab); await siteSave(J,true); } }
function cartAddress(s,seen){ if(seen) return seen; var h=hostBase(s.host);
  if(CameoRetailers.isAmazon(s.host)) return s.origin+"/gp/cart/view.html"; if(/flipkart\.com$/.test(h)) return s.origin+"/viewcart"; return s.origin+"/cart"; }
function bare(b){ return b?{lines:(b.lines||[]).slice(0,30),subtotal:b.subtotal,total:b.total,delivery:b.delivery,fees:b.fees||[],stage:b.stage,guest:b.guest}:null; }
async function cartTest(J,s,tab){
  var C=s.cart, step=function(x){ C.step=x; return siteSave(J); }, take=function(l,where,u){ (l||[]).forEach(function(f){ f.where=where; C.found=(C.found||[]).concat([{u:u||"",title:where,findings:[f]}]); }); };
  await goTo(tab,s.product.url); var L=await probe(tab,"look");
  if(L.lost||L.gate){ C.state="skipped"; C.why=L.gate?"the product page shows a check page (“"+L.gate+"”)":whyLost(L.error); return; }
  C.product=L.product||{title:L.title,price:null,currency:null,id:null}; C.pageFees=C.product.fees||[];
  if(!L.can){ C.state="skipped"; C.why=L.onlyBuyNow?"its only button is “Buy now”, which can order at once, so it is never pressed":"no “Add to cart” button was found on the product page"; return; }
  C.cartUrl=cartAddress(s,L.cart);
  if(J.loc){ step("setting your location"); C.place=await sitePlace(J,tab); if(C.place.status!=="unchecked"){ var L2=await probe(tab,"look"); if(!L2.lost&&!L2.gate&&L2.product){ C.product=L2.product; C.pageFees=L2.product.fees||[]; } } }   /* the price can depend on it */
  step("your basket, before"); await goTo(tab,C.cartUrl); var b0=await probe(tab,"basket");
  if(b0.gate){ C.state="skipped"; C.why="the basket page shows a check page (“"+b0.gate+"”)"; return; }
  if(b0.stage==="login"){ C.state="login"; C.why="the basket itself asks you to sign in"; return; }
  if(b0.lost||!b0.clear){ C.state="skipped"; C.why="its basket page could not be read, so nothing was put in it"; return; }   /* what can't be read could not be taken out again either */
  C.before=bare(b0); C.had=b0.lines.some(function(l){ return CameoSite.sameLine(l,C.product); });
  if(J.stopped){ C.state="skipped"; C.why="you stopped the check"; return; }
  var a={pressed:false};
  if(!C.had){
    step("adding it once"); await goTo(tab,s.product.url);
    C.added="maybe"; await siteSave(J,true);   /* written down first: if this console is closed now, the next one takes it out again */
    a=await probe(tab,"add");
    if(a.lost){ /* the website moved on to another page at once */ if(!a.moved) await arrive(tab,function(){ return Promise.resolve(); },4000); a={pressed:true,moved:true,label:L.label}; var mid=await probe(tab,"reached"); if(!mid.lost&&!mid.gate) take(mid.findings.filter(function(f){ return !/^Fee added at/.test(f.name); }),"After “Add to cart”"); }
    if(!a.pressed){ C.added=false; C.state="skipped"; C.why=a.why||"the button could not be pressed"; return; }
    C.label=a.label; C.picked=a.picked||[]; take(a.findings,"After “Add to cart”"); if(a.cart) C.cartUrl=a.cart; }
  try{
    step("the basket"); await goTo(tab,C.cartUrl);
    if(J.loc&&C.place&&C.place.status==="unchecked"){ var pl=await sitePlace(J,tab); if(pl.status!=="unchecked"){ C.place=pl; C.place.inBasket=true; await goTo(tab,C.cartUrl); } }   /* some shops ask only there */
    var b1=await probe(tab,"basket"); if(b1.lost) b1={lines:[],findings:[]};
    if(!(b1.lines||[]).length&&(a.drawer||[]).length) b1.lines=a.drawer;
    C.after=bare(b1); var got=C.had||b1.lines.some(function(l){ return CameoSite.sameLine(l,C.product); })||b1.lines.length>b0.lines.length;
    if(!got){ C.added=b1.lines.length||b1.empty?false:"maybe"; C.state="skipped"; C.why=a.need?"the website first wants a choice (“"+a.need+"”)":b1.gate?"the basket page shows a check page":"the product did not appear in the basket"; return; }
    if(!C.had) C.added=true;
    if(b1.checkoutLabel&&!J.stopped){
      step("the checkout page"); C.checkoutLabel=b1.checkoutLabel; var from=b1.url, k=null;
      var how=await arrive(tab,async function(){ k=await probe(tab,"checkout"); },CT.nav), now=null; try{ now=await api.tabs.get(tab); }catch(_){}
      if(k&&k.pressed===false){ C.stop="the Checkout button could not be pressed"; }
      else { var ck=await probe(tab,"reached"), moved=now&&String(now.url||"").split("#")[0]!==String(from||"").split("#")[0];
        if(ck.lost) C.stop=/permission|host/i.test(ck.error)?"its checkout is on another website, which you didn't allow, so it was not read":"the checkout page could not be read";
        else if(ck.gate) C.stop="the checkout page shows a check page (“"+ck.gate+"”)";
        else if(!moved&&ck.box){ C.checkout=bare(ck); C.checkout.stage="login"; C.checkout.box=true; }
        else if(!moved&&ck.stage!=="login") C.stop="“"+C.checkoutLabel+"” did not lead to a new page";
        else { C.checkout=bare(ck); take(ck.findings.filter(function(f){ return !/^Fee added at/.test(f.name)&&f.name!=="Extra in your basket"; }),ck.stage==="login"?"Sign-in page before checkout":"Checkout page"); } } }
    else if(!b1.checkoutLabel) C.stop=b1.onlyLabel?"the only way on is “"+b1.onlyLabel+"”, which is never pressed":"no Checkout button was found in the basket";
    var res=CameoSite.basketFindings({product:C.product,before:C.before,after:C.after,checkout:C.checkout||null,had:C.had,label:C.label,checkoutLabel:C.checkoutLabel,pageFees:C.pageFees,cartUrl:C.cartUrl},money);
    take((b1.findings||[]).filter(function(f){ return f.name!=="Extra in your basket"; }),"Basket",C.cartUrl);   /* what came along uninvited is worked out from before and after */
    C.extra=res.findings; C.costs=CameoSite.basketCosts(C); C.state="done";
  } finally { if(C.added&&!C.had) await cartUndo(J,s,tab); } }
/* takes the test product out again, and looks whether it is gone */
async function cartUndo(J,s,tab){
  var C=s.cart; C.step="taking it out again"; siteSave(J);
  for(var i=0;i<2;i++){
    await goTo(tab,C.cartUrl); var r=await probe(tab,"remove",{product:C.product,only:!((C.before||{}).lines||[]).length});
    if(r.lost&&!r.moved) await arrive(tab,function(){ return Promise.resolve(); },4000);
    await goTo(tab,C.cartUrl); var b=await probe(tab,"basket"); if(b.lost||b.gate) continue;
    if(!b.lines.some(function(l){ return CameoSite.sameLine(l,C.product); })&&b.lines.length<=((C.before||{}).lines||[]).length&&(b.empty||b.lines.length||r.pressed||C.added==="maybe")){ C.removed=true; break; } }
  if(C.added==="maybe"&&C.removed) C.added=true;
  if(!C.removed) C.removed=false; }

/* ---------- the end ---------- */
async function siteFinish(J){
  /* a basket test cut short by a closed console: take the product out first */
  for(var i=0;i<J.sites.length;i++){ var s=J.sites[i], C=s.cart; if(C&&C.added&&!C.had&&C.removed==null&&C.cartUrl&&C.product){ var tb=null; try{ tb=await siteTab(J); await cartUndo(J,s,tb); }catch(_){ C.removed=false; } if(tb!=null) await shutTab(J,tb); if(C.state==="running"){ C.state="skipped"; C.why="it was cut short"; } } }
  var ck=await getChecks(), out=[];
  J.sites.forEach(function(s){ var r=siteSummary(J,s); ck[s.root]=r; out.push(s.root); });
  var ks=Object.keys(ck).sort(function(a,b){ return ck[b].at-ck[a].at; }); ks.slice(30).forEach(function(k){ delete ck[k]; });
  for(var t=0;t<J.tabs.length;t++) await closeOne(J,J.tabs[t]);
  S.checks=ck; await write({"cc.siteChecks":ck,"cc.siteTabs":[]});
  var end={id:J.id,taskId:J.taskId,state:J.stopped?"stopped":"done",startedAt:J.startedAt,endedAt:Date.now(),max:J.max,cart:J.cart,roots:out,error:J.error||null,tabs:[],
    sites:J.sites.map(function(s){ return {host:s.host,root:s.root,label:s.label,state:s.state,done:CameoSite.count(s,["read"])}; })};
  S.site=end; if(SC.saving){ clearTimeout(SC.saving); SC.saving=null; } await write({"cc.site":end}); renderSites(); render(); }
function siteSummary(J,s){
  var rd=s.pages.filter(function(p){ return p.state==="read"; }), by={}, C=s.cart||{state:"off"}; rd.forEach(function(p){ by[p.type]=(by[p.type]||0)+1; });
  var f=CameoSite.group(rd.concat(C.found||[]),CameoSite.across(rd).concat(C.extra||[]));
  return {root:s.root, host:s.host, label:s.label, at:Date.now(), taskId:J.taskId, key:s.key, state:s.state, gate:s.gate||null, refers:!!s.refers, max:J.max, stopped:!!J.stopped, late:!!J.late,
    read:rd.length, scripts:s.scripts||0, files:(s.files||[]).length, inside:rd.reduce(function(a,p){ return a+(p.opened||0); },0), types:by, found:s.pages.filter(function(p){ return p.state!=="dup"; }).length, left:s.left||0, secs:Math.round((Date.now()-J.startedAt)/1000),
    failed:s.pages.filter(function(p){ return p.state==="failed"; }).slice(0,12).map(function(p){ return {u:p.u,why:p.why,err:p.err||null}; }),
    pages:rd.slice(0,120).map(function(p){ return {u:p.u,t:(p.title||p.t||p.u).slice(0,90),type:p.type,n:(p.findings||[]).filter(function(x){ return CameoAnalysis.isFlag(x); }).length}; }),
    findings:f.slice(0,40).map(function(x){ return {id:x.id,name:x.name,tier:x.tier,evidence:x.evidence,detail:x.detail,notProven:x.notProven,n:x.n||0,pages:x.pages||[],also:x.also||[]}; }),
    cart:{state:C.state,why:C.why||null,stop:C.stop||null,added:!!C.added,had:!!C.had,removed:C.removed,label:C.label||null,picked:C.picked||[],place:C.place||null,product:C.product?{title:C.product.title,price:C.product.price,currency:C.product.currency}:null,url:C.cartUrl||null,
      basket:C.after?(C.after.total||C.after.subtotal||null):null,checkout:C.checkout?{stage:C.checkout.stage,box:!!C.checkout.box,total:C.checkout.stage==="login"?null:C.checkout.total||null}:null,costs:C.costs||null}}; }
/* what History keeps of it: names and counts */
function checkSlim(r){ return r&&{root:r.root,label:r.label,at:r.at,read:r.read,state:r.state,types:r.types,slim:true,key:r.key,cart:{state:r.cart.state,why:r.cart.why,stop:r.cart.stop,added:r.cart.added,had:r.cart.had,removed:r.cart.removed,url:r.cart.url,basket:r.cart.basket,checkout:r.cart.checkout,costs:r.cart.costs,place:r.cart.place,product:r.cart.product},
  findings:r.findings.filter(function(f){ return CameoAnalysis.isFlag(f); }).slice(0,10).map(function(f){ return {id:f.id,name:f.name,tier:f.tier,evidence:f.evidence,detail:f.detail,notProven:f.notProven,n:f.n,pages:f.pages.slice(0,2)}; })}; }

/* Stop: no new page is opened; a product put in a basket is taken out first (that is why it can take some seconds) */
async function siteStop(wait){
  var J=await getSite(); if(!J||J.state!=="running") return; await write({"cc.siteStop":J.id}); if(!SC.run) siteKick();
  for(var i=0;wait&&i<100;i++){ await sleep(500); J=await getSite(); if(!J||J.state!=="running") return; } }
/* called every 2 s by the console that drives: goes on with a check whose console was closed */
async function siteKick(){
  if(SC.run||SC.kick) return; SC.kick=true;
  try{ var J=await getSite(); if(!J||J.state!=="running") return;
    var b=(await read("cc.siteBeat"))["cc.siteBeat"]; if(b&&b.id===J.id&&b.who!==ME&&Date.now()-b.at<9000) return;   /* another console is at it */
    await write({"cc.siteBeat":{id:J.id,who:ME,at:Date.now()}});
    if(J.sess!==await sessId()){   /* Firefox was restarted: its tabs are gone. A test product may still be in a basket, and that is said */
      J.sites.forEach(function(s){ s.seen=s.seen||{}; if(s.cart&&s.cart.added&&!s.cart.had&&s.cart.removed==null) s.cart.removed=false; if(s.cart&&(s.cart.state==="running"||s.cart.state==="wait")){ s.cart.state="skipped"; s.cart.why="Firefox was restarted"; } }); J.tabs=[]; J.stopped=true; await siteFinish(J); return; }
    siteRun(J.id);
  }finally{ SC.kick=false; } }

/* ---------- for a research: which websites ---------- */
function siteSpec(t,ins,rd){
  var out=[], seen={};
  ins.entries.forEach(function(e){
    if(["shop","engine","near","anchor"].indexOf(e.role)===-1||e.state==="failed"||e.state==="open"||e.state==="queued") return;
    var a=merged(splitReadings(e,rd).first); if(!a||!a.facts||(a.facts.seller&&a.facts.seller.kind!=="shop")) return;
    var root=rootHost(e.host); if(seen[root]||out.length>=8) return; seen[root]=1;
    out.push({host:e.host,url:e.url,label:e.role==="anchor"?hostBase(e.host):e.store,product:e.url,key:e.key}); });
  return out; }

/* ---------- on screen ---------- */
function siteTypes(r){ return Object.keys(CameoSite.TYPES).filter(function(k){ return r.types[k]; }).map(function(k){ return CameoSite.TYPES[k]+(r.types[k]>1?" ×"+r.types[k]:""); }).join(" · "); }
function siteFlags(r){ return (r.findings||[]).filter(function(f){ return CameoAnalysis.isFlag(f); }); }
function siteFind(x){ var p=(x.pages||[]).filter(function(q){ return q.t||q.u; }), seen=x.n>0?'<div class="seenon">'+(x.n>1?"Seen on "+x.n+" pages: ":"Seen on: ")+p.map(function(q){ return q.u?'<button class="lk" type="button" data-openurl="'+esc(q.u)+'">'+esc(String(q.t||q.u).slice(0,60))+'</button>':'<span>'+esc(q.t)+'</span>'; }).join(", ")+(x.n>p.length?" and "+(x.n-p.length)+" more":"")+'</div>':"";
  var also=(x.also||[]).map(function(a){ return '<div class="fe">'+(a.t?esc(a.t)+": ":"")+esc(a.e)+'</div>'; }).join("");
  return findHtml(x).replace('<div class="fnp">',also+'<div class="fnp">').replace("</article>",seen+"</article>"); }
function cartLines(r){
  var c=r.cart||{}, l=[], cur=c.product&&c.product.currency, m=function(n){ return money(n,cur); };
  if(c.state==="off") return ""; 
  if(c.state==="skipped"||c.state==="failed"||c.state==="login") l.push(["un","Basket and checkout not tested: "+(c.why||"unknown reason")+"."]);
  if(c.place&&(c.state==="done"||c.place.status!=="unchecked")) l.push(c.place.status==="unchecked"?["un","Your location could not be set there: "+(c.place.why||"no location box was found")+(/[.!?]$/.test(c.place.why||"")?"":".")+" Delivery costs may be for another place."]:
    [c.place.status==="unavailable"?"no":"ok","Your location was set"+(c.place.inBasket?" in the basket":"")+(c.place.shows?": the website now shows “"+c.place.shows+"”":c.place.pin?" ("+c.place.pin+")":"")+"."+(c.place.text?" It says: “"+c.place.text+"”":"")]);
  if(c.state==="done"){
    l.push(["ok",c.had?"This product was already in your basket, so nothing was added.":"Added once: “"+String(c.product.title||"").slice(0,70)+"”"+(c.picked&&c.picked.length?" ("+c.picked.join(", ")+")":"")+"."]);
    if(c.product&&c.product.price) l.push(["ok","Product page "+m(c.product.price)+(c.basket?" → basket "+m(c.basket):"")+(c.checkout&&c.checkout.total?" → checkout "+m(c.checkout.total):"")+"."]);
    if(c.checkout) l.push(["ok",c.checkout.stage==="login"?"Checkout: a sign-in "+(c.checkout.box?"box":"page")+" came first. Nothing was typed, so later pages were not seen.":"Checkout page read. Nothing was typed or ordered."]);
    else if(c.stop) l.push(["un","Checkout page not read: "+c.stop+"."]); }
  if(c.added&&!c.had) l.push(c.removed?["ok","Taken out of the basket again."]:["no","It may still be in your basket. Please take it out yourself."]);
  return '<div class="cartlog"><div class="lbl">Basket &amp; checkout</div>'+l.map(function(x){ return '<div class="ws '+x[0]+'">'+esc(x[1])+'</div>'; }).join("")+(c.added&&!c.had&&!c.removed&&c.url?'<button class="mini" type="button" data-openurl="'+esc(c.url)+'">Open the basket</button>':"")+'</div>'; }
function siteBody(r,where){
  var fl=siteFlags(r), weak=(r.findings||[]).filter(function(f){ return fl.indexOf(f)===-1; }), h="";
  if(r.state==="noaccess") return '<p class="fine">Not checked: Firefox was not given access to this website.</p>';
  if(r.state==="gated") return '<p class="skipnote">Not checked: the website shows a check page (“'+esc(r.gate)+'”) instead of its pages. Open it yourself, do what it asks, then try again.</p>';
  h+='<p class="fine" style="margin:0 0 7px">'+(r.slim?"Read "+r.read+" page(s): "+esc(siteTypes(r))+".":"Read "+r.read+" of the "+r.found+" page"+(r.found===1?"":"s")+" found"+(r.secs?" in "+(r.secs<90?r.secs+" s":Math.round(r.secs/60)+" min"):"")+": "+esc(siteTypes(r))+"."+(r.inside?" Opened "+r.inside+" tab"+(r.inside===1?"":"s")+" and folded section"+(r.inside===1?"":"s")+" inside them.":"")+(r.scripts||r.files?" Read their code: "+r.scripts+" script"+(r.scripts===1?"":"s")+" inside the pages"+(r.files?" and "+r.files+" script file"+(r.files===1?"":"s"):"")+".":"")+(r.stopped?" You stopped it early.":r.late?" The time limit for a research was reached.":""))+'</p>';
  h+=cartLines(r)+fl.map(siteFind).join("");
  if(!fl.length&&r.read) h+='<p class="fine">No listed pattern was seen on the pages read. That is not the same as the website being honest.</p>';
  if(weak.length) h+='<details class="sk"'+dk("siteweak:"+where+r.root)+'><summary>Weaker signs and notes ('+weak.length+')</summary>'+weak.map(siteFind).join("")+'</details>';
  if((r.pages||[]).length) h+='<details class="sk"'+dk("sitepages:"+where+r.root)+'><summary>Pages read ('+r.read+')'+((r.failed||[]).length?" · not read ("+r.failed.length+")":"")+'</summary>'+r.pages.map(function(p){ return '<div class="fine"><button class="lk" type="button" data-openurl="'+esc(p.u)+'">'+esc(p.t)+'</button>'+(p.n?" · "+p.n+" finding"+(p.n===1?"":"s"):"")+'</div>'; }).join("")+(r.failed||[]).map(function(p){ return '<div class="fine">Not read: '+esc(p.u.slice(0,90))+' — '+esc(p.why)+'</div>'; }).join("")+'</details>';
  return h; }
function siteHead(r){ var n=siteFlags(r).length; return r.state!=="running"?"website not checked":(n?n+" pattern"+(n===1?"":"s"):"no listed pattern")+" on "+r.read+" page"+(r.read===1?"":"s")+(r.cart.state==="done"?r.cart.checkout?", basket and checkout tested":", basket tested":""); }
/* under a listing: what the rest of that shop's website showed */
function siteDetails(x,where){ var r=x.site;
  /* the research set your location or saw the basket, and knows the delivery cost: the check, which set none, has nothing to add */
  if(r&&x.cost&&x.cost.inspected&&!(x.cost.unknown||[]).some(function(u){ return /^delivery/.test(u); })) r=Object.assign({},r,{findings:(r.findings||[]).filter(function(f){ return !(f.id==="HR-02"&&/^Delivery (?:cost|mentioned)/.test(f.name)); })});
  return r?'<details class="dets"'+dk("site:"+(where||"row")+":"+x.host+":"+x.asin)+'><summary>Whole website: '+esc(siteHead(r))+'</summary>'+siteBody(r,"l")+'</details>':""; }
function siteProgress(J,s){ var c=s.cart||{}, rd=CameoSite.count(s,["read"]), all=Math.min(J.max,tried(s)+CameoSite.count(s,["new"])); return (s.state==="noaccess"?"no access":s.state==="gated"?"shows a check page":rd+" of up to "+all+" pages read")+(c.state==="running"?" · basket test: "+(c.step||"…"):c.state==="wait"?" · basket test next":c.state==="done"?" · basket tested":""); }
/* rows in the research's inspection list */
function siteRows(t){ var J=S.site; if(!t||!J||J.taskId!==t.id) return ""; if(J.state!=="running") return '<div class="ins done"><span class="dot"></span><span class="is"><span class="role">websites</span>'+J.sites.length+' checked</span><span class="it">'+J.sites.reduce(function(a,s){ return a+(s.done||0); },0)+' pages read</span><span class="ist">done</span></div>';
  return J.sites.map(function(s){ return '<div class="ins open"><span class="dot"></span><span class="is"><span class="role">website</span>'+esc(s.label)+'</span><span class="it">'+esc(siteProgress(J,s))+'</span><span class="ist"></span></div>'; }).join(""); }

function siteCurrent(){ var u=S.tab&&S.tab.url; return u&&/^https?:/i.test(u)?rootHost(hostOf(u)):null; }
function renderSites(){
  var root=siteCurrent(), box=$("#siteCard"); if(!box) return; box.classList.toggle("hidden",!root); if(!root) return;
  var J=S.site, run=siteRunning(), mine=run&&!J.taskId&&J.sites[0]&&J.sites[0].root===root, r=(S.checks||{})[root];
  $("#siteHost").textContent=root; $("#siteBtn").disabled=run; $("#siteOpts").classList.toggle("hidden",!!mine); $("#siteRun").classList.toggle("hidden",!mine);
  $("#siteBtn").textContent=run&&!mine?"Another check is running…":r?"Check it again":"Check this whole website";
  if(mine){ var s=J.sites[0], t=Math.max(1,Math.min(J.max,tried(s)+CameoSite.count(s,["new"]))), d=CameoSite.count(s,["read","failed","gone"]);
    $("#siteProg").textContent=J.stopped?"Stopping…"+(s.cart.step?" ("+s.cart.step+")":""):siteProgress(J,s); $("#siteMeter").style.width=Math.min(100,Math.round(d/t*100))+"%"; $("#siteStop").disabled=!!J.stopped; }
  setHTML($("#siteOut"),mine||!r?"":'<div class="sitehd"><b>'+esc(siteHead(r).replace(/^./,function(c){ return c.toUpperCase(); }))+'</b><span class="fine"> · '+esc(ago(r.at))+'</span></div>'+siteBody(r,"p")); }
/* "Check this whole website": the click is the approval; Firefox asks for the website itself when it has not been allowed yet */
async function siteClick(){
  var tab=S.tab, root=siteCurrent(); if(!root||siteRunning()) return;
  if(CameoRetailers.byHost(hostOf(tab.url)).engine){ toast("Open a shop's website first."); return; }
  if(S.task&&(S.task.status==="running"||S.task.status==="ready")){ toast("Finish or stop the current research first."); return; }
  var asked=api.permissions.request({origins:["*://*."+root+"/*"]});   /* first: Firefox drops the click after any await */
  if(!(await asked.catch(function(){ return false; }))){ toast("Not allowed. Nothing was opened."); return; }
  $("#siteBtn").disabled=true;
  /* the pages of this website you have open now are read too (in tabs of the check, never in yours) */
  var mine=[]; try{ mine=(await api.tabs.query({url:["*://"+root+"/*","*://*."+root+"/*"]})).map(function(x){ return x.url; }); }catch(_){}
  var u=tab.url.split("#")[0], it=S.key?S.items[S.key]:null, prod=CameoRetailers.kindOf(u)==="product"||(it&&it.kind!=="cart"&&it.lastPrice>0&&String(it.url||"").split("#")[0]===u)||CameoSite.typeOf(u,"",CameoRetailers)==="product";
  await siteBegin([{host:hostOf(u),url:u,label:hostBase(hostOf(u)),product:prod?u:null,mine:mine.concat([u])}],{max:S.settings.siteMaxOne||25,cart:S.settings.siteCart!==false,loc:S.settings.siteLoc!==false&&whereNow()?{pin:whereNow().pin,geo:siteGeo(whereNow().geo)}:null,windowId:tab.windowId,homeTab:tab.id}); }
on("#siteBtn",siteClick);
on("#siteStop",function(){ siteStop(false); $("#siteStop").disabled=true; });
$("#siteMaxOne").addEventListener("change",function(e){ S.settings.siteMaxOne=parseInt(e.target.value,10)||25; saveSettings(); });
$("#siteCartOne").addEventListener("change",function(e){ S.settings.siteCart=e.target.checked; saveSettings(); });
$("#siteChk").addEventListener("change",function(e){ S.settings.siteCheck=e.target.checked; saveSettings(); });
$("#siteMax").addEventListener("change",function(e){ S.settings.siteMax=parseInt(e.target.value,10)||10; saveSettings(); });
$("#cartChk").addEventListener("change",function(e){ S.settings.basketTest=e.target.checked; saveSettings(); });
api.storage.onChanged.addListener(function(ch,area){ if(area!=="local") return;
  if(ch["cc.siteChecks"]){ S.checks=ch["cc.siteChecks"].newValue||{}; }
  if(ch["cc.site"]&&!(SC.run&&S.site&&S.site.id===SC.run)) S.site=ch["cc.site"].newValue||null;
  if(ch["cc.site"]||ch["cc.siteChecks"]){ renderSites(); if(S.task) renderInspect(S.task); } });
renderSites();
