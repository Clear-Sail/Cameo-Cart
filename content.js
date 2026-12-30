/* Cameo Cart — content.js v3.8.0. Reads only. Never fetches. Never clicks for you, with one exception you approve:
   setting your location on product pages a research task opened — it clicks the website's own "Use my current location"
   button (and answers that website's location request with your live location, in that tab only), or types your pincode
   into the website's own pincode box and presses its Check button.
   Search pages -> result cards (price, was-price, rating, offers).
   Google / DuckDuckGo results and price-history pages -> read only in tabs a research task opened
   (the background injects this file there; there is no static content script for those sites).
   Product pages (every supported shop) -> detectors. Basket pages -> basket detectors.
   Also watches, passively: pop-ups that appear after load, exit-intent pop-ups, history padding,
   and your own add-to-basket clicks (to compare with the basket). */
(function () {
  "use strict";
  /* injected again by a research task into a page that already has it: keep one copy */
  if (window.__ccLoaded) return;
  window.__ccLoaded = true;
  var api = (typeof browser !== "undefined") ? browser : chrome;
  var R = CameoRetailers, site = R.byHost(location.hostname), amazon = R.isAmazon(location.hostname);
  var KEY = null, lastScan = 0, sentSearch = false;

  /* a research task can tell an injected tab what it is: "engine" | "product" | "history" */
  function kind(){ return window.__ccKind || R.kindOf(location.href); }
  function isSearch(){ return kind() === "search"; }
  function txt(el){ var w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,null), p=[], n;
    while((n=w.nextNode())){ var t=n.nodeValue.trim(); if(t) p.push(t); } return p.join(" "); }
  function clean(s){ return String(s||"").replace(/\s+/g," ").trim(); }

  function amounts(text){
    var out=[], re=/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/gi, m;
    while ((m = re.exec(text))) {
      var before=text.slice(Math.max(0,m.index-24),m.index), after=text.slice(re.lastIndex,re.lastIndex+10);
      if (/\/\s*(mo|month)|per month/i.test(after) || /\bemi\b(?!\s+(?:available|options?))[^₹\d]{0,14}$|from\s*$/i.test(before)) continue;
      /* "Extra Rs.3000 Bank Discount", "Save ₹1,916", "₹500 off": what an offer takes off, not what the product costs */
      if (/(?:extra|save|saving|flat|up\s?to|(?:offers?|cashback|discount|bonus|exchange|voucher|benefits?|rewards?)(?:\s+(?:of|worth|up\s?to|upto))?|worth)\s*:?\s*$|^[^\d]*(?:cashback|discount)\s*$/i.test(before) || /^\s*(?:off\b|bank\b|instant|cashback|discount|coupon)/i.test(after)) continue;
      var n=parseFloat(m[1].replace(/,/g,"")); if (n>0) out.push(n);
    }
    return out;
  }
  function num(s){ s=String(s).replace(/,/g,""); var k=/k$/i.test(s)?1000:/m$/i.test(s)?1e6:1, n=parseFloat(s);
    return isFinite(n)?Math.round(n*k):null; }
  function ratingOf(card,text){
    var m=text.match(/\b([1-5](?:\.\d)?)\s*(?:★|⭐|out of 5)/i), r=m?parseFloat(m[1]):null;
    if (r==null){
      var el=card.querySelector("[aria-label*='out of 5' i],[aria-label*='stars' i],img[alt*='out of 5' i]");
      if (el){ var mm=(el.getAttribute("aria-label")||el.getAttribute("alt")||"").match(/([1-5](?:\.\d)?)/); if(mm) r=parseFloat(mm[1]); }
    }
    if (r==null && /rating|review|★/i.test(text)){
      var leaves=card.querySelectorAll("div,span");
      for (var i=0;i<leaves.length;i++){
        if (leaves[i].children.length>2) continue;
        var t=(leaves[i].textContent||"").trim();
        if (/^[1-5]\.\d$/.test(t)){ r=parseFloat(t); break; }
      }
    }
    if (r==null) return {rating:null,reviews:null};
    var mc=text.match(/([\d,]+(?:\.\d)?[KkMm]?)\s*(?:global\s+)?(?:ratings?|reviews?)\b/i) || text.match(/\(\s*([\d,]+(?:\.\d)?[KkMm]?)\s*\)/);
    return {rating:r,reviews:mc?num(mc[1]):null};
  }
  function offerOf(text){
    var m=text.match(/(save [^.]{0,12}with coupon|[^.]{0,30}coupon[^.]{0,20}|bank offer[^.]{0,40}|no[- ]cost emi[^.]{0,20}|exchange (?:offer|bonus)[^.]{0,30}|instant discount[^.]{0,40}|cashback[^.]{0,40})/i);
    return m?clean(m[1]).slice(0,90):null;
  }

  function extractAmazon(){
    var out=[], cards=document.querySelectorAll(
      "div[data-component-type='s-search-result'], div.s-result-item[data-asin], div[data-asin][data-component-type]");
    Array.prototype.forEach.call(cards, function (c) {
      var asin=c.getAttribute("data-asin")||""; if(!asin) return;
      var hs=c.querySelectorAll("h2");
      var title=clean(Array.prototype.map.call(hs,function(h){return h.textContent||"";}).join(" "));
      if(!title) return;
      var pe=c.querySelector(".a-price:not(.a-text-price) .a-offscreen")||c.querySelector(".a-price .a-offscreen");
      var we=c.querySelector(".a-price.a-text-price .a-offscreen");
      var pt=pe?clean(pe.textContent):null, text=clean(txt(c)), ri=ratingOf(c,text);
      /* no regular price on the card, only other sellers' offers: that price is not the listing's price to pay */
      var row=pe?(pe.closest(".a-row")||pe.parentElement):null, rowText=row?clean(row.textContent):"";
      var offersOnly=/no featured offers available|currently unavailable/i.test(text)||/\(\s*\d+\s+[^)]{0,30}offers?\s*\)|buying choices|other sellers/i.test(rowText);
      var sponsored=!!c.querySelector(".s-sponsored-label-text,[aria-label*='Sponsored' i],[data-component-type='s-sponsored-label-info-icon']")
        || /\bsponsored\b/i.test(text.slice(0,80));
      var a=c.querySelector("h2 a")||c.querySelector("a.a-link-normal[href*='/dp/']");
      out.push({asin:asin,title:title,priceText:pt,price:CameoDetectors.parsePrice(pt),
        mrp:we?CameoDetectors.parsePrice(clean(we.textContent)):null,currency:CameoDetectors.currencyOf(pt),
        image:(c.querySelector("img.s-image")||c.querySelector("img[alt]"))?.currentSrc||(c.querySelector("img.s-image")||c.querySelector("img[alt]"))?.src||null,
        rating:ri.rating,reviews:ri.reviews,offer:offerOf(text),sponsored:sponsored,offersOnly:offersOnly||undefined,
        host:location.hostname,store:site.label,channel:site.channel,
        url:a?a.href:("https://"+location.host+"/dp/"+asin)});
    });
    return out;
  }

  /* Other shops: class names are hashed and change, so start from product links and climb to the card. */
  function cardOf(a){
    var n=a;
    for (var d=0; d<8 && n.parentElement; d++){
      n=n.parentElement;
      if (amounts(txt(n).slice(0,1500)).length){
        var seen={}, cnt=0, ls=n.querySelectorAll("a[href]");
        for (var i=0;i<ls.length;i++)
          if (site.productRe.test(ls[i].pathname+ls[i].search) && !seen[ls[i].pathname]){ seen[ls[i].pathname]=1; cnt++; }
        return cnt<=1?n:null;
      }
    }
    return null;
  }
  function titleOf(a,card){
    var h=card.querySelector("h2,h3,h4,[class*='title' i],[class*='name' i]"), img=a.querySelector("img[alt]")||card.querySelector("img[alt]");
    /* labels such as "Extra Bank Discount" can sit in the heading, after the link that holds the name */
    var ha=h&&h.querySelector("a[href]"), hn=ha&&site.productRe&&site.productRe.test(ha.pathname+ha.search)&&clean(ha.textContent).length>=8?ha:h;
    if (hn){ var own=clean(Array.prototype.filter.call(hn.childNodes,function(n){ return n.nodeType===3; }).map(function(n){ return n.nodeValue; }).join(" ")); if(own.length>=15&&hn.children.length&&hn.textContent.trim().indexOf(own)===0) hn={textContent:own}; }
    var c=[a.getAttribute("title"), hn&&hn.textContent, img&&img.alt, clean(a.textContent).split(/₹|Rs\.?/)[0]];
    for (var i=0;i<c.length;i++){ var t=clean(c[i]); if (t.length>=8 && !/^(₹|rs)/i.test(t)) return wholeTitle(t,a.pathname).slice(0,240); }
    return null;
  }
  /* "LG 7 kg … Semi Automatic Top Load W..." : the shop cut the name off; the product's own address has the rest */
  function wholeTitle(t,path){
    if(!/(?:\.\.\.|…)$/.test(t)) return t;
    var base=t.replace(/\s*\S*(?:\.\.\.|…)$/,""), slug=slugOf(path), w=base.toLowerCase().match(/[a-z0-9]+/g)||[];
    for(var i=w.length-1;i>=Math.max(0,w.length-4);i--){ var k=slug.lastIndexOf(w[i]); if(w[i].length>2&&k!==-1&&k<slug.length-1){
      var rest=slug.slice(k+1), said=w.slice(i+1); while(said.length&&rest[0]===said[0]){ rest.shift(); said.shift(); }
      return base+" "+rest.join(" "); } }
    return t; }
  function slugOf(path){ var s=""; try{ s=decodeURIComponent(path); }catch(_){ s=path; }
    s=s.split("/").sort(function(x,y){ return y.split("-").length-x.split("-").length; })[0]||""; return s.toLowerCase().split("-").filter(Boolean); }
  function extractGeneric(){
    var out=[], cards=[], ids={}, links=document.querySelectorAll("a[href]");
    if (!site.productRe) return out;
    for (var i=0;i<links.length;i++){
      var a=links[i]; if (!site.productRe.test(a.pathname+a.search)) continue;
      var card=cardOf(a); if (!card || cards.indexOf(card)!==-1) continue; cards.push(card);
      var text=clean(txt(card)), am=amounts(text); if(!am.length) continue;
      /* the price stands on its own on the card; "Extra Bank Offer of Rs. 15000" is a sentence, wherever it comes in the code */
      var tags=[]; try{ tags=CameoDetectors.priceTags(card); }catch(_){}
      var price=tags.length?tags[0]:am[0], mrp=null;
      for (var k=0;k<am.length;k++) if (am[k]>price && am[k]<=price*5){ mrp=am[k]; break; }
      var title=titleOf(a,card); if(!title) continue;
      var u; try{ u=new URL(a.href); }catch(e){ continue; }
      var id=R.idOf(u.href);
      if (!id || ids[id]) continue; ids[id]=1;
      var ri=ratingOf(card,text);
      var image=card.querySelector("img[alt]");
      out.push({asin:id,title:title,priceText:"₹"+price,price:price,sure:tags.length>0,mrp:mrp,currency:"INR",
        image:image?image.currentSrc||image.src||null:null,
        rating:ri.rating,reviews:ri.reviews,offer:offerOf(text),
        sponsored:/\bsponsored\b/i.test(text)||/^Ad\b/.test(text),
        host:location.hostname,store:site.label,channel:site.channel,url:u.href});
    }
    return out;
  }

  /* ---------- search engines (only in tabs a research task opened) ---------- */
  /* the text of the largest ancestor that still holds only this one result */
  function snippetOf(a, title){
    var n = a, best = null;
    for (var i = 0; i < 8 && n.parentElement; i++){
      n = n.parentElement;
      if (n.querySelectorAll("h3, a.result__a").length > 1) break;
      best = n;
    }
    return best ? clean(best.textContent).replace(title, "").trim().slice(0, 300) : "";
  }
  function extractEngine(){
    var out = [], seen = {}, host = location.hostname;
    function push(a, titleEl, sponsored, eng){
      var u = R.engineTarget(a.getAttribute("href") ? a.href : ""); if (!u) return;
      var h; try { h = new URL(u).hostname; } catch (_) { return; }
      if (/(^|\.)(google\.[a-z.]+|duckduckgo\.com)$/.test(h)) return;
      var key = u.split("#")[0]; if (seen[key]) return; seen[key] = 1;
      var title = clean(titleEl.textContent); if (!title) return;
      out.push({ engine:eng, rank:out.length + 1, url:u, host:h, title:title.slice(0, 200), snippet:snippetOf(a, title), sponsored:!!sponsored });
      return true;
    }
    if (/(^|\.)google\./.test(host)) {
      Array.prototype.forEach.call(document.querySelectorAll("#search h3, #rso h3, #botstuff h3, #tads h3, #tadsb h3, #bottomads h3, #center_col h3"), function(h3){
        var a = h3.closest("a"); if (!a) return;
        var ad = !!h3.closest("#tads,#tadsb,#bottomads,[data-text-ad]") || /^\s*sponsored\b/i.test(clean((a.closest("[data-hveid]") || a).textContent).slice(0, 40));
        push(a, h3, ad, "Google");
      });
    } else {
      Array.prototype.forEach.call(document.querySelectorAll(".result, article[data-testid='result'], li[data-layout='organic']"), function(r){
        var a = r.querySelector("a.result__a, a[data-testid='result-title-a'], h2 a"); if (!a) return;
        var ad = r.classList.contains("result--ad") || !!r.querySelector(".badge--ad, .result__badge--ad") || /\bresult--ad\b/.test(r.className);
        var sn = r.querySelector(".result__snippet, [data-result='snippet']");
        if (push(a, a, ad, "DuckDuckGo") && sn) out[out.length - 1].snippet = clean(sn.textContent).slice(0, 300);
      });
    }
    return out;
  }
  var sentEngine = false;
  function sendEngine(reason){
    if (sentEngine && reason === "load") return;
    sentEngine = true;
    var results = [];
    try { results = extractEngine(); } catch (e) {}
    var wall = /unusual traffic|not a robot|captcha|before you continue|consent\./i.test(clean(document.body ? document.body.innerText || "" : "").slice(0, 2000) + " " + location.hostname);
    api.runtime.sendMessage({ type:"engineResults", results:results, url:location.href, reason:reason, loadedAt:loadedAt,
      blocked: results.length === 0, wall: wall && results.length === 0, none: !results.length && !wall && saysNone() }).catch(function(){});
  }

  /* ---------- price-history pages (only in tabs a research task opened) ---------- */
  function sendHistory(reason){
    var f = null;
    try { f = CameoDetectors.readHistory(); } catch (e) { f = { ok:false, error:String((e && e.message) || e), url:location.href }; }
    api.runtime.sendMessage({ type:"scan", kind:"history", reason:reason || "load", key:"history:" + location.href.split("#")[0],
      facts:f, findings:[], next:null }).catch(function(){});
  }

  /* "No results found for …": the shop was read, and says it has nothing */
  var NONE = /\b(?:no|0|zero)\s+(?:search\s+)?(?:results?|products?|items?|matches|matching (?:products?|items?|results?))\b|\bdid(?:\s?n[o'’]?t| not) match any\b|\b(?:could\s?n[o'’]?t|could not|unable to|can(?:no|['’])t) find\b|\bnothing (?:was )?(?:found|matched|matches)\b|\bsorry,? (?:we )?(?:no|have no|don['’]t have)\b|\bno more results\b/i;
  function saysNone(){ var t = clean(document.body ? document.body.innerText || "" : ""); var m = t.slice(0, 6000).match(NONE); return !!m && document.readyState !== "loading"; }
  function sendSearch(reason){
    if (sentSearch && reason === "load") return;
    sentSearch = true;
    var results = [], gt = null;
    try { results = amazon ? extractAmazon() : extractGeneric(); } catch (e) {}
    try { gt = results.length ? null : CameoDetectors.gate(); } catch (e) {}
    api.runtime.sendMessage({ type:"searchResults", results:results, url:location.href, loadedAt:loadedAt,
      reason:reason, blocked: results.length === 0, wall: !!gt, gate: gt, none: !results.length && !gt && saysNone() }).catch(function(){});
  }

  /* ---------- live signals (Layer 3, passive) ---------- */
  var LIVE = { modalShows:0, exitIntent:false, historyAdded:0, userActs:0 };
  var loadedAt = Date.now(), histStart = history.length, lastLeave = 0, lastAct = 0;
  var ovState = new WeakMap(), shown = [];
  var NAG = /\b(sign ?up|subscribe|newsletter|app\b|offer|discount|coupon|% off|deal|join|prime|membership|log ?in|register|win|spin|reward)/i;
  var CONSENT = /\b(cookies?|consent|gdpr|your privacy)\b/i;
  function watchOverlays(){
    var cur;
    try { cur = CameoDetectors.overlays(); } catch(e) { return; }
    var els = cur.map(function(o){ return o.el; });
    shown = shown.filter(function(el){ if (els.indexOf(el) === -1) { ovState.set(el, "hidden"); return false; } return true; });
    cur.forEach(function(o){
      if (ovState.get(o.el) === "shown") return;
      ovState.set(o.el, "shown"); shown.push(o.el);
      var now = Date.now();
      if (now - loadedAt < 1500 || now - lastAct < 1500) return;   /* present at load, or opened by you */
      if (!NAG.test(o.t) || CONSENT.test(o.t.slice(0, 400))) return;
      LIVE.modalShows++;
      if (now - lastLeave < 2000) LIVE.exitIntent = true;
    });
  }
  document.addEventListener("mouseout", function(e){
    if (!e.relatedTarget && e.clientY <= 8) { lastLeave = Date.now(); setTimeout(watchOverlays, 700); setTimeout(watchOverlays, 1800); }
  }, true);
  function acted(e){ if (e.isTrusted) { LIVE.userActs++; lastAct = Date.now(); } }
  document.addEventListener("keydown", acted, true);

  /* your own add-to-basket clicks, so the basket can be compared with what you added */
  document.addEventListener("click", function(e){
    acted(e);
    var b = e.target && e.target.closest && e.target.closest("#add-to-cart-button,input[name='submit.add-to-cart'],button,[role='button'],input[type='submit'],a");
    if (!b || kind() !== "product") return;
    var t = clean(b.textContent || b.value || b.getAttribute("aria-label") || "");
    if (!/\badd to (cart|basket|bag)\b|^add$/i.test(t) && b.id !== "add-to-cart-button" && b.name !== "submit.add-to-cart") return;
    var f = {}; try { f = CameoDetectors.readFacts(); } catch(_) {}
    api.runtime.sendMessage({ type:"added", item:{ host:location.hostname, asin:f.asin, title:f.title, price:f.price, at:Date.now() } }).catch(function(){});
  }, true);

  /* ---------- product & basket scans ---------- */
  function scan(reason){
    var now = Date.now();
    if (now - lastScan < (reason === "dom-change" ? 5000 : 700)) return;
    lastScan = now;
    watchOverlays();
    LIVE.historyAdded = Math.max(0, history.length - histStart);
    var k = kind(), gt = null; try { gt = CameoDetectors.gate(); } catch(_) {}
    if (gt) { api.runtime.sendMessage({ type:"gate", text:gt, url:location.href.split("#")[0] }).catch(function(){}); return; }
    try { KEY = k === "cart" ? location.hostname + ":cart" : CameoDetectors.keyHere(); } catch(e) { KEY = location.href; }
    var ask = k === "cart" ? {type:"getAdded", host:location.hostname} : {type:"getPrior", key:KEY};
    api.runtime.sendMessage(ask)
      .then(function(r){ finish((r && r.prior) || {}, (r && r.added) || [], reason, k); })
      .catch(function(){ finish({}, [], reason, k); });
  }
  function finish(prior, added, reason, k){
    var res;
    try { res = CameoDetectors.runAll(prior, { kind:k, live:LIVE, added:added }); }
    catch(e){
      api.runtime.sendMessage({type:"scanFailed",message:String((e&&e.message)||e),url:location.href}).catch(function(){});
      return;
    }
    if (LIVE.pinCheck && res.facts) res.facts.pinCheck = LIVE.pinCheck;
    api.runtime.sendMessage({ type:"scan", kind:k, reason:reason||"load", key:KEY,
      facts:res.facts, findings:res.findings, next:res.next }).catch(function(){});
    if (k === "product") readFiles();
  }
  /* the code behind a page is mostly in script files. The background page reads those, once, but only for a tab a research opened,
     the page you asked to verify, or the one you are showing ("This page"). Then this page is checked again with what the code says */
  var asked = {};
  function readFiles(){
    var urls = []; try { urls = CameoDetectors.codeWants().filter(function(u){ return !asked[u]; }); } catch (_) {}
    if (!urls.length) return; urls.forEach(function(u){ asked[u] = 1; });
    api.runtime.sendMessage({ type:"readCode", urls:urls }).then(function(r){
      if (!r || !r.ok) { urls.forEach(function(u){ delete asked[u]; }); return; } var c = window.__ccCode = window.__ccCode || { files:[] }; c.files = c.files.concat(r.files || []); lastScan = 0; scan("code");
    }).catch(function(){});
  }

  /* ---------- your location on the store's website: only when the sidebar asks, i.e. in a tab this research opened,
     after you approved and set a pincode or turned on live location. In order:
       1. the page already shows your pincode: nothing is clicked;
       2. live location on: the website's own "Use my current location" / "Detect my location" button is clicked, and the
          website's location request is answered with your live location (in this tab only, while this page is open);
       3. otherwise your pincode is typed into the website's own pincode box and its Check / Apply button pressed.
     Then what the page says about delivery or availability is quoted word for word. It never claims stock. ---------- */
  var PIN_RE = /pin\s*-?\s*code|pincode|postal|post\s*code|zip|delivery\s*location|enter\s+(?:your\s+)?(?:area|locality)/i;
  var AVAIL_NO = /(not\s+(?:deliverable|available|serviceable|in stock|delivered|shippable)|unavailable|cannot be (?:delivered|shipped)|can(?:'|’)?t be (?:delivered|shipped)|(?:does|do)\s*n(?:o|'|’)?t (?:deliver|ship)|doesn’t (?:deliver|ship)|no delivery|out of stock|sold out|undeliverable|no longer available|not serviceable)/i;
  var AVAIL_YES = /(deliver(?:y|ed|s)?\s+(?:by|in|on|within|available|tomorrow|today)|available\s+(?:at|for|in|near)|in stock|pick\s*-?\s*up\s+(?:today|from|available|at)|store pick\s*-?\s*up|get it by|expected delivery|(?:free|fast|standard|express)\s+delivery\s+(?:by|on|in|tomorrow|today|\w+day)|usually (?:dispatched|ships)|ships (?:in|within|by))/i;
  var LOC_BTN = /\b(use\s+(?:my\s+)?(?:current|live|present|precise)\s+location|detect\s+(?:my\s+)?(?:current\s+)?location|locate\s+me|use\s+my\s+location|current\s+location|auto[\s-]?detect(?:\s+(?:my\s+)?location)?|share\s+(?:my\s+)?location|allow\s+location(?:\s+access)?|use\s+gps|enable\s+location|find\s+my\s+location|get\s+(?:my\s+)?(?:current\s+)?location)\b/i;
  var LOC_OPEN = /^(?:deliver(?:ing)?\s+to\b.{0,48}|(?:select|choose|set|enter|change|update|add|check)\s+(?:your\s+|a\s+)?(?:delivery\s+)?(?:location|address|pin\s*-?\s*code|pincode|area|city)\b.{0,24}|location|your\s+location|delivery\s+location|update\s+location|(?:check|enter)\s+(?:delivery|availability)\b.{0,24})$/i;
  var SUBMIT_RE = /^(check|apply|submit|go|verify|change|update|ok|done|confirm|save|continue|proceed|search|check availability|check delivery|check pincode|check pin code|set location|confirm location|deliver here|use this pincode|apply pincode)$/i;
  var CONFIRM_RE = /^(confirm(?:\s+(?:location|address|&\s*continue|and\s+continue|&\s*proceed))?|save(?:\s+(?:address|location))?|proceed|continue|done|apply|set\s+(?:delivery\s+)?location|use\s+this\s+location|deliver\s+here|ok|yes)$/i;
  var CAROUSEL = "[class*='carousel' i],[class*='recommend' i],[class*='similar' i],[id*='sims' i],[class*='related' i],[id*='related' i],[class*='swiper' i],[class*='slick' i]";
  var answerTo = null;   /* the basket test waits for the answer itself */
  var pinBusy = false, GEO = null, geoShared = false;
  function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  function onScreen(el){ var r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity || "1") > 0.05; }
  function inCarousel(el){ try { return !!el.closest(CAROUSEL); } catch (_) { return false; } }
  function topOf(el){ try { return el.getBoundingClientRect().top + (window.scrollY || 0); } catch (_) { return 1e9; } }
  function nameOf(el){
    var t = [el.name, el.id, el.placeholder, el.getAttribute("aria-label"), el.getAttribute("autocomplete"), el.title].join(" ");
    if (el.id) { var l = null; try { l = document.querySelector('label[for="' + String(el.id).replace(/["\\]/g, "\\$&") + '"]'); } catch (_) {} if (l) t += " " + l.textContent; }
    var p = el.closest("label"); if (p) t += " " + p.textContent;
    var lb = el.getAttribute("aria-labelledby"); if (lb) lb.split(/\s+/).forEach(function(id){ var e = document.getElementById(id); if (e) t += " " + e.textContent; });
    return t; }
  function btnText(x){
    var t = clean(x.textContent || x.value || x.getAttribute("aria-label") || x.title || "");
    if (!t) { var lb = x.getAttribute("aria-labelledby"); if (lb) t = clean(lb.split(/\s+/).map(function(id){ var e = document.getElementById(id); return e ? e.textContent : ""; }).join(" ")); }
    return t; }
  function findPinInput(){
    return [].slice.call(document.querySelectorAll("input")).filter(function(el){
      return /^(text|tel|number|search)$/i.test(el.type || "text") && !el.disabled && !el.readOnly && onScreen(el) && PIN_RE.test(nameOf(el)); })[0] || null; }
  /* the smallest visible element whose own words match, then the nearest clickable thing around it */
  function byText(re, maxLen, avoid){
    var best = null;
    [].slice.call(document.querySelectorAll("button,a,[role=button],[role=link],[role=menuitem],[role=option],li,div,span,p,label,input[type=button],input[type=submit]")).forEach(function(el){
      if (el.childElementCount > 6 || (avoid && avoid.indexOf(el) !== -1)) return;
      var t = btnText(el); if (!t || t.length > (maxLen || 60) || !re.test(t)) return;
      if (!onScreen(el) || inCarousel(el)) return;
      /* same words in a wrapper and in the button inside it: take the button (a click on the wrapper never reaches it) */
      if (!best || t.length < best.t.length || (t.length === best.t.length && best.el.contains(el))) best = { el:el, t:t }; });
    if (!best) return null;
    var c = best.el, n = c;
    for (var i = 0; i < 3 && n; i++, n = n.parentElement) if (n.matches && n.matches("button,a,[role=button],[onclick],label,input")) { c = n; break; }
    /* never follow a link to another page (a store locator, a sign-in page) */
    if (c.tagName === "A" && !c.getAttribute("role")) { var h = c.getAttribute("href") || ""; if (h && h.charAt(0) !== "#" && !/^javascript:/i.test(h)) return null; }
    return { el:c, t:best.t }; }
  function press(el){
    try { el.scrollIntoView({ block:"center" }); } catch (_) {}
    var r = el.getBoundingClientRect(), o = { bubbles:true, cancelable:true, clientX:r.left + r.width / 2, clientY:r.top + r.height / 2, button:0 };
    try { el.dispatchEvent(new PointerEvent("pointerdown", o)); } catch (_) {}
    try { el.dispatchEvent(new MouseEvent("mousedown", o)); } catch (_) {}
    try { el.dispatchEvent(new PointerEvent("pointerup", o)); } catch (_) {}
    try { el.dispatchEvent(new MouseEvent("mouseup", o)); } catch (_) {}
    el.click(); }
  function submitFor(el){
    var box = el;
    for (var i = 0; i < 5 && box.parentElement; i++) {
      box = box.parentElement;
      var b = [].slice.call(box.querySelectorAll("button,input[type=submit],input[type=button],[role=button],a,span.a-button")).filter(function(x){
        return x !== el && onScreen(x) && SUBMIT_RE.test(btnText(x)); })[0];
      if (b) return b.querySelector && b.querySelector("input[type=submit]") || b; }
    return null; }
  /* the smallest element whose own words say it: that sentence is quoted, nothing around it */
  function smallest(root, re, strict){
    var best = null;
    [].slice.call(root.querySelectorAll("*")).forEach(function(el){
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION|SELECT)$/.test(el.tagName)) return;
      var t = clean(el.textContent || ""); if (!t || t.length > 220 || !re.test(t)) return;
      if (strict && (!onScreen(el) || inCarousel(el) || CameoDetectors.inOther(el) || topOf(el) > 2600)) return;
      if (re === isNo && CameoDetectors.aboutElse(el, t)) return;   /* "Exchange offer: not available at this pincode" */
      if (!best || t.length < best.length) best = t; });
    return best; }
  /* what the page now shows as your delivery location ("Deliver to Hyderabad 500081", "Delivering to Madhapur") */
  function shownLocation(pin){
    var best = null;
    [].slice.call(document.querySelectorAll("body *")).forEach(function(el){
      if (el.childElementCount > 5 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION|INPUT)$/.test(el.tagName)) return;
      var t = clean(el.textContent || ""); if (!t || t.length > 110) return;
      var words = /\b(deliver(?:ing|y)?\s+to|delivery\s+location|your\s+location|location\s*:|ship(?:ping)?\s+to)\b/i.test(t);
      var hasPin = pin && new RegExp("(^|\\D)" + pin + "(\\D|$)").test(t) && (words || topOf(el) < 1800);   /* not an office address in the footer */
      if (!hasPin && !words) return;
      if (!onScreen(el) || inCarousel(el)) return;
      var score = (hasPin ? 0 : 1000) + t.length;
      if (!best || score < best.s) best = { s:score, t:t, pin:hasPin }; });
    return best; }
  /* "Cash on Delivery not available" or "Express delivery not available" is not "not available" */
  var OTHER_SERVICE = /\b(cash\s+on\s+delivery|cod|pay\s+on\s+delivery|exchange|installation|emi|gift|(?:express|same[- ]?day|next[- ]?day|free|fast(?:er|est)?|scheduled)\s+(?:delivery|shipping))\b/i;
  var isNo = { test:function(t){ return !!CameoDetectors.noDelivery(t) || (AVAIL_NO.test(t) && !OTHER_SERVICE.test(t)); } };
  function verdict(anchor, pin, method){
    var no = null, yes = null, scope = "box";
    /* every stock and delivery box is read: "In stock" in one does not outweigh "cannot be shipped to your location" in another */
    [].slice.call(document.querySelectorAll("#deliveryBlockMessage, #ddmDeliveryMessage, #mir-layout-DELIVERY_BLOCK, #availability, #outOfStock")).forEach(function(buy){
      if (no || !onScreen(buy)) return;
      var bt = clean(buy.textContent);
      if (isNo.test(bt)) no = CameoDetectors.noDelivery(bt) || smallest(buy, isNo) || bt.slice(0, 170);
      else if (!yes && AVAIL_YES.test(bt)) yes = smallest(buy, AVAIL_YES) || bt.slice(0, 170); });
    var box = anchor;
    for (var i = 0; i < 7 && box && box.parentElement && !no && !yes; i++) { box = box.parentElement; no = smallest(box, isNo, true); yes = smallest(box, AVAIL_YES, true); }
    if (!no && !yes) { scope = "page"; no = smallest(document.body, isNo, true); yes = smallest(document.body, AVAIL_YES, true); }
    var where = shownLocation(pin);
    return { status: no ? "unavailable" : yes ? "available" : "unclear", text: String(no || yes || "").slice(0, 170), scope: scope, pin: pin || null,
      method: method, shows: where ? where.t.slice(0, 110) : null, input: method === "pincode", geoAnswered: LIVE.geoAnswered || 0, at: Date.now() }; }
  /* the website's own location request, answered with your live location (this tab only, this page only).
     Firefox would otherwise ask you about each website in a background tab where you can't see it. */
  function shareLocation(g){
    if (!g || !isFinite(g.lat) || !isFinite(g.lon)) return false;
    GEO = g; if (geoShared) return true;
    try {
      var pw = window.wrappedJSObject, pnav = pw && pw.navigator, pgeo = pnav && pnav.geolocation;
      if (!pgeo || typeof exportFunction !== "function" || typeof cloneInto !== "function") return false;
      var answer = function(ok){
        LIVE.geoAnswered = (LIVE.geoAnswered || 0) + 1;
        var pos = cloneInto({ coords:{ latitude:GEO.lat, longitude:GEO.lon, accuracy:GEO.acc || 30, altitude:null, altitudeAccuracy:null, heading:null, speed:null }, timestamp:Date.now() }, window);
        setTimeout(function(){ try { ok(pos); } catch (_) {} }, 150); };
      exportFunction(function(ok){ if (typeof ok === "function") answer(ok); }, pgeo, { defineAs:"getCurrentPosition" });
      var n = 0;
      exportFunction(function(ok){ if (typeof ok === "function") answer(ok); return ++n; }, pgeo, { defineAs:"watchPosition" });
      exportFunction(function(){}, pgeo, { defineAs:"clearWatch" });
      var pperm = pnav.permissions;
      if (pperm && pperm.query) {
        var orig = pperm.query;
        exportFunction(function(desc){
          try { if (desc && String(desc.name) === "geolocation")
            return pw.Promise.resolve(cloneInto({ state:"granted", name:"geolocation", onchange:null, addEventListener:function(){}, removeEventListener:function(){} }, window, { cloneFunctions:true })); } catch (_) {}
          return orig.call(pperm, desc); }, pperm, { defineAs:"query" });
      }
      geoShared = true; return true;
    } catch (e) { LIVE.geoErr = String((e && e.message) || e).slice(0, 120); return false; }
  }
  /* wait until the page shows something new about your location or delivery */
  async function settle(pin, before, ms){
    var t0 = Date.now();
    while (Date.now() - t0 < ms) {
      await sleep(500);
      var w = shownLocation(pin), now = w ? w.t : "";
      if (w && w.pin) return true;
      if (now && now !== before) { await sleep(900); return true; }
    }
    return false; }
  async function locate(msg){
    var pin = /^[1-9]\d{5}$/.test(String(msg.pin || "")) ? String(msg.pin) : null, geo = msg.geo || null;
    if (pinBusy) return;
    pinBusy = true; lastAct = Date.now();   /* a pop-up this causes is not the page's doing */
    var done = function(v){ LIVE.pinCheck = v; pinBusy = false; if (answerTo) { var a = answerTo; answerTo = null; a({ ok:true, v:v }); return; } lastScan = 0; scan("pincode"); };
    try {
      if (geo) shareLocation(geo);
      if (msg.mode === "read") { await sleep(2500); done(verdict(null, pin, "after-reload")); return; }
      var w0 = shownLocation(pin), before = w0 ? w0.t : "";
      if (w0 && w0.pin) { await sleep(600); done(verdict(null, pin, "already")); return; }
      var opened = false, btn = geo ? byText(LOC_BTN, 60) : null;
      if (!btn && !findPinInput()) {
        var op = byText(LOC_OPEN, 60);
        if (op) { press(op.el); opened = true; lastAct = Date.now(); await sleep(1500); btn = geo ? byText(LOC_BTN, 60) : null; }
      }
      if (btn) {
        var confirmsBefore = [].slice.call(document.querySelectorAll("button,[role=button],input[type=submit],input[type=button],a")).filter(function(x){ return onScreen(x) && CONFIRM_RE.test(btnText(x)); });
        press(btn.el); lastAct = Date.now();
        var moved = await settle(pin, before, 6000);
        if (!moved) {   /* a map or address step: confirm it, once */
          var cf = byText(CONFIRM_RE, 40, confirmsBefore);
          if (cf) { press(cf.el); lastAct = Date.now(); moved = await settle(pin, before, 5000); }
        }
        if (moved) { await sleep(1200); done(verdict(btn.el, pin, "live")); return; }
        if (!pin) { done({ status:"unchecked", text:"", why:"The website's “" + btn.t + "” did not change its delivery location" + (LIVE.geoAnswered ? "" : " (it did not ask for your location)") + ".", method:"live", pin:null, input:false, geoAnswered:LIVE.geoAnswered || 0, at:Date.now() }); return; }
      }
      if (!pin) { done({ status:"unchecked", text:"", why: geo ? "No “Use my current location” button or pincode box was found on this page." : "No pincode to type, and live location is off.", method:null, pin:null, input:false, at:Date.now() }); return; }
      var el = findPinInput();
      if (!el && !opened) { var op2 = byText(LOC_OPEN, 60); if (op2) { press(op2.el); lastAct = Date.now(); await sleep(1500); el = findPinInput(); } }
      if (!el) { done({ status:"unchecked", text:"", why:"No pincode box was found on this page.", method:"pincode", pin:pin, input:false, at:Date.now() }); return; }
      try { el.scrollIntoView({ block:"center" }); } catch (_) {}
      el.focus();
      try { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, pin); } catch (_) { el.value = pin; }
      el.dispatchEvent(new Event("input", { bubbles:true })); el.dispatchEvent(new Event("change", { bubbles:true }));
      var b = submitFor(el);
      if (b) press(b);
      else ["keydown","keypress","keyup"].forEach(function(t){ el.dispatchEvent(new KeyboardEvent(t, { key:"Enter", code:"Enter", keyCode:13, which:13, bubbles:true })); });
      lastAct = Date.now();
      await settle(pin, before, 4500); await sleep(1200);
      lastAct = Date.now();
      done(verdict(document.contains(el) ? el : null, pin, "pincode"));
    } catch (e) {
      done({ status:"unchecked", text:"", why:"The location step failed on this page (" + String((e && e.message) || e).slice(0, 80) + ").", pin:pin, input:false, at:Date.now() });
    }
  }
  var lastSoft = 0;
  function dispatch(reason){
    var k = kind();
    if ((k === "engine" || k === "history") && (reason === "dom-change" || reason === "settle")) {
      var now = Date.now(); if (now - lastSoft < 3500) return; lastSoft = now;
    }
    if (k === "engine") sendEngine(reason);
    else if (k === "history") sendHistory(reason);
    else if (k === "search") sendSearch(reason);
    else if (k === "product" || k === "cart") scan(reason);
  }

  api.runtime.onMessage.addListener(function (msg) {
    if (!msg) return;
    if (msg.type === "ping") return Promise.resolve({ok:true, url:location.href, search:isSearch(), kind:kind()});
    if (msg.type === "rescan") { lastScan = 0; sentSearch = false; sentEngine = false; dispatch("manual"); return Promise.resolve({ok:true}); }
    if (msg.type === "setPlace") { if (kind() !== "site" || pinBusy) return Promise.resolve({ok:false}); return new Promise(function(done){ answerTo = done; locate(msg); }); }
    if (msg.type === "pinCheck") { if (kind() !== "product") return Promise.resolve({ok:false}); locate(msg); return Promise.resolve({ok:true}); }
  });

  var mo = new MutationObserver(function () {
    clearTimeout(mo._t);
    mo._t = setTimeout(function(){ watchOverlays(); dispatch("dom-change"); }, 1200);
  });
  dispatch("load");
  [2200, 6000, 10000].forEach(function(ms){ setTimeout(function(){ dispatch("settle"); }, ms); });
  try { mo.observe(document.body, {childList:true, subtree:true}); } catch(e) {}
})();
