/* Cameo Cart — detectors.js v3.8.0. Pure DOM reads. No network, no storage. readHistory() reads price-tracker pages.
   Every finding carries tier + evidence + what it does not prove.
   Tiers: observed (seen on this page) · history-backed (your own earlier visits contradict it)
          heuristic (matches a known pattern, weaker) · user-reported (your own account, added in the sidebar).
   Five layers: 1 text & numbers · 2 computed styles & geometry · 3 approved reload test (live state from content.js)
                4 cross-visit history (prior) · 5 user reports (sidebar only, never produced here). */
var CameoDetectors = (function () {
  "use strict";

  /* ================= helpers ================= */
  function norm(s){ return String(s==null?"":s).replace(/\s+/g," ").trim(); }
  function txt(el){ return el ? norm(el.textContent) : ""; }
  function first(sels, root){ root=root||document;
    for(var i=0;i<sels.length;i++){ try{ var e=root.querySelector(sels[i]); if(e) return e; }catch(_){} } return null; }
  function all(sels, root){ root=root||document; var out=[];
    for(var i=0;i<sels.length;i++){ try{ var l=root.querySelectorAll(sels[i]);
      for(var j=0;j<l.length;j++) if(out.indexOf(l[j])===-1) out.push(l[j]); }catch(_){} } return out; }
  function style(el){ try{ return getComputedStyle(el); }catch(_){ return null; } }
  function visible(el){ if(!el) return false; try{
      var r=el.getBoundingClientRect(); if(r.width<1||r.height<1) return false;
      var s=getComputedStyle(el); return s.display!=="none"&&s.visibility!=="hidden"&&parseFloat(s.opacity)>0.05;
    }catch(_){ return false; } }
  /* takes up room on the page. Unlike visible(), a fade-in counts: Firefox holds animations still in a tab in the background */
  function there(el){ try{ var r=el.getBoundingClientRect(), s=getComputedStyle(el); return r.width>=1&&r.height>=1&&s.display!=="none"&&s.visibility!=="hidden"; }catch(_){ return false; } }
  /* the first amount in a text: "Rs. 1,299.00", "₹499 (incl. of all taxes)", "1.299,00 €", "1 299,00 €", "$.99" */
  function parsePrice(s){ if(s==null) return null; s=String(s);
    if(/€|EUR|\bkr\b|zł/i.test(s)) s=s.replace(/(\d)[ \u00a0\u202f](?=\d{3}(?!\d))/g,"$1");
    var c=s.match(/^[^\d]*[$£€₹]\s*(\.\d{2})(?!\d)/); if(c) return parseFloat(c[1])||null;
    var k=s.match(/\d[\d.,]*/); if(!k) return null; var m=k[0].replace(/[.,]+$/,"");
    if(/^\d{1,3}(\.\d{3})+$/.test(m)) m=m.replace(/\./g,"");
    else if(m.lastIndexOf(",")>m.lastIndexOf(".") && /,\d{1,2}$/.test(m)) m=m.replace(/\./g,"").replace(",",".");
    else m=m.replace(/,/g,"");
    var n=parseFloat(m); return isFinite(n)&&n>0?n:null; }
  function currencyOf(s){ if(!s) return null;
    if(/₹|INR|\bRs\.?/i.test(s)) return "INR"; if(/£|GBP/.test(s)) return "GBP"; if(/€|EUR/.test(s)) return "EUR";
    if(/(?:\bA|\bAU)\s?\$|\bAUD\b/.test(s)) return "AUD"; if(/(?:\bC|\bCA)\s?\$|\bCAD\b/.test(s)) return "CAD"; if(/\bS\s?\$|\bSGD\b/.test(s)) return "SGD"; if(/\bNZ\s?\$|\bNZD\b/.test(s)) return "NZD";
    if(/\bAED\b/.test(s)) return "AED"; if(/¥|\bJPY\b/.test(s)) return "JPY";
    if(/\$|USD/.test(s)) return "USD"; return null; }
  /* a bare "$" is also the Canadian, Australian, Singapore and New Zealand dollar: the page's own data, else its address, decides */
  function pageCurrency(text,declared){ var c=currencyOf(text); declared=/^[A-Z]{3}$/.test(String(declared||""))?declared:null;
    if(c!=="USD"||/US\s?\$|USD/.test(text)) return c||declared;
    if(declared&&/^(?:USD|CAD|AUD|SGD|NZD)$/.test(declared)) return declared;
    var t=location.hostname.match(/\.(ca|au|sg|nz)$/); return t?{ca:"CAD",au:"AUD",sg:"SGD",nz:"NZD"}[t[1]]:c; }
  function money(n,cur){ if(n==null) return "Not disclosed";
    try{ return new Intl.NumberFormat(undefined,{style:"currency",currency:cur||"USD"}).format(n); }
    catch(_){ return String(n)+" "+(cur||""); } }
  function clip(s,n){ s=String(s||""); n=n||220; return s.length>n?s.slice(0,n)+"…":s; }
  function F(id,name,tier,evidence,detail,notProven,extra){
    var f={id:id,name:name,tier:tier,evidence:clip(evidence,260),detail:detail,notProven:notProven,at:new Date().toISOString()};
    if(extra) for(var k in extra) f[k]=extra[k];
    return f; }

  var CUR="(?:₹|Rs\\.?|INR|£|GBP|€|EUR|(?:\\b(?:US|AU?|CA?|S|NZ)\\s?)?\\$|USD|AED|AUD|CAD|SGD|NZD|¥|JPY)\\s*";
  var NUM="(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?(?![\\d.])|[\\d][\\d,]*(?:\\.\\d{1,2})?)";
  function rx(src,flags){ return new RegExp(src.replace(/CUR/g,CUR).replace(/NUM/g,NUM),flags||"i"); }
  function amounts(text){ var out=[], re=rx("CURNUM","gi"), m;
    while((m=re.exec(text))){ var n=parsePrice(m[1]); if(n) out.push(n); } return out; }
  var MONTHS={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
  function dateOf(s){ s=String(s||"").toLowerCase();
    var m=s.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*,?\s+(\d{4})/)||null, d,mo,y;
    if(m){ d=+m[1]; mo=MONTHS[m[2]]; y=+m[3]; }
    else { m=s.match(/([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/); if(!m) return null; mo=MONTHS[m[1]]; d=+m[2]; y=+m[3]; }
    if(mo==null||!(d>=1&&d<=31)) return null;
    return new Date(y,mo,d).getTime(); }

  /* ---- Layer 2 measurements ---- */
  function rgba(c){ var m=String(c||"").match(/rgba?\(([^)]+)\)/); if(!m) return null;
    var p=m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat); if(p.length<3) return null;
    return [p[0],p[1],p[2],p.length>3?p[3]:1]; }
  function lum(c){ var a=[c[0],c[1],c[2]].map(function(v){ v/=255; return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4); });
    return 0.2126*a[0]+0.7152*a[1]+0.0722*a[2]; }
  function bgOf(el){ var n=el, layers=[], out=[255,255,255,1];
    while(n&&n.nodeType===1){ var s=style(n), c=s&&rgba(s.backgroundColor);
      if(c&&c[3]>0){ if(c[3]>=0.99){ out=[c[0],c[1],c[2],1]; break; } layers.push(c); } n=n.parentElement; }
    while(layers.length){ var t=layers.pop(), a=t[3]; out=[t[0]*a+out[0]*(1-a),t[1]*a+out[1]*(1-a),t[2]*a+out[2]*(1-a),1]; }
    return out; }
  function contrastOf(el){ var s=style(el); if(!s) return null; var fg=rgba(s.color); if(!fg) return null;
    var bg=bgOf(el), a=fg[3]; fg=[fg[0]*a+bg[0]*(1-a),fg[1]*a+bg[1]*(1-a),fg[2]*a+bg[2]*(1-a)];
    var l1=lum(fg), l2=lum(bg); return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05); }
  function fontPx(el){ var s=style(el); return s?parseFloat(s.fontSize)||null:null; }
  function viewport(){ return {w:window.innerWidth||document.documentElement.clientWidth||1,h:window.innerHeight||document.documentElement.clientHeight||1}; }
  function coverage(el){ try{ var r=el.getBoundingClientRect(), v=viewport();
      var w=Math.max(0,Math.min(r.right,v.w)-Math.max(r.left,0)), h=Math.max(0,Math.min(r.bottom,v.h)-Math.max(r.top,0));
      return (w*h)/(v.w*v.h); }catch(_){ return 0; } }
  function struck(el){ for(var n=el,i=0;n&&i<3;n=n.parentElement,i++){
      if(/^(S|DEL|STRIKE)$/.test(n.tagName)) return true;
      var s=style(n); if(s&&/line-through/.test(s.textDecorationLine||s.textDecoration||"")) return true;
      if(n.getAttribute&&n.getAttribute("data-a-strike")==="true") return true; } return false; }
  /* the words of a short element as you read them. Small raised cents ("$9" with a little "97" beside it) get their point,
     so that "$997" is never read; struck-out text can be left out */
  function priceWords(el,live){
    if(!el.childElementCount) return norm(el.textContent);
    var w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,null), out="", n, last=null;
    while((n=w.nextNode())){ var p=n.parentElement, v=n.nodeValue; if(!v||!v.trim()){ out+=v?" ":""; continue; }
      if(!p||SKIP.test(p.tagName.toUpperCase())||(live&&struck(p))) continue;
      if(/^\s*\d{2}\s*$/.test(v)&&last&&/(?:^|[^\d.,])\d[\d,]*\s*$/.test(out)&&p!==last&&isCents(p,last,el)) out=out.replace(/\s+$/,"")+"."+v.trim();
      else out+=v;
      last=p; }
    return norm(out); }
  function isCents(p,prev,top){
    for(var n=p,i=0;n&&n!==top&&i<2;n=n.parentElement,i++) if(n.tagName==="SUP"||/cent|decimal|fraction|penn(?:y|ies)|superscript|(?:^|[-_ ])sup(?:$|[-_ ])/i.test((n.getAttribute("class")||"")+" "+(n.id||""))) return true;
    var a=style(p), b=style(prev); if(!a||!b) return false;
    return /^(?:super|top|text-top)$/.test(a.verticalAlign)||parseFloat(a.fontSize)<=parseFloat(b.fontSize)*0.75; }
  function liveAmounts(el){ if(el.childElementCount&&el.textContent.length<400) return amounts(priceWords(el,true)); var w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,null), out=[], n;
    while((n=w.nextNode())){ if(n.parentElement&&struck(n.parentElement)) continue; out.push(n.nodeValue); }
    return amounts(norm(out.join(" "))); }
  function measure(el){ var c=contrastOf(el), f=fontPx(el);
    return {font:f, contrast:c==null?null:Math.round(c*10)/10, visible:visible(el)}; }

  /* ---- page index: built once per scan ---- */
  var SKIP=/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|PATH|IFRAME|HEAD|META|LINK)$/;
  function fullText(root){ var w=document.createTreeWalker(root||document.body,NodeFilter.SHOW_TEXT,{acceptNode:function(n){
      var p=n.parentElement; while(p){ if(SKIP.test(p.tagName)) return NodeFilter.FILTER_REJECT; p=p.parentElement; } return NodeFilter.FILTER_ACCEPT; }}), out=[], n;
    while((n=w.nextNode())){ var t=n.nodeValue.trim(); if(t) out.push(t); } return out.join(" "); }
  /* a page that wants a click or a check before it shows anything ("Click the button below to continue shopping"):
     it is not the product, so nothing is read or concluded from it */
  var GATE=/click the button below to continue shopping|(?:enter|type) the characters you see[^.]{0,60}|(?:please )?(?:verify|confirm|prove)(?: that)? you(?: are|['’]re) (?:a |not a )?(?:human|robot)|are you (?:a )?(?:human|robot)\b|i['’]?m not a robot|unusual traffic from your[^.]{0,40}|checking your browser[^.]{0,60}|pardon our interruption|robot or human|it['’]?s rush hour and traffic is piling up on that page|you don['’]t have permission to access[^.]{0,20}|your request (?:was|has been) blocked/i;
  function gate(){
    var b=document.body, t=norm(b?(typeof b.innerText==="string"?b.innerText:b.textContent):"");
    if(t.length>1500) return null;
    var m=t.match(GATE)||norm(document.title).match(/^(?:just a moment|access denied|attention required|robot check|pardon our interruption|are you a human|50[234]\b.{0,40}|service unavailable.{0,20}|bad gateway)/i);
    return m?m[0].charAt(0).toUpperCase()+m[0].slice(1):null; }
  function indexPage(){
    var body=document.body||document.documentElement, P={short:[]};
    var it=typeof body.innerText==="string"?body.innerText:"";
    P.all=norm(fullText(body)); P.text=norm(it)||P.all;
    var els=body.getElementsByTagName("*"); otherSeen=new Map();
    P.roots=shadowRoots(); els=Array.prototype.slice.call(els,0,20000); P.roots.forEach(function(r){ els=els.concat(Array.prototype.slice.call(r.querySelectorAll("*"),0,3000)); });
    for(var i=0;i<els.length&&P.short.length<9000;i++){
      var e=els[i]; if(SKIP.test(e.tagName.toUpperCase())) continue;
      if(e.childElementCount>4) continue;
      var t=norm(e.textContent); if(!t||t.length>400) continue;
      if(t.length<=60&&e.childElementCount&&/\d{3}/.test(t)) t=priceWords(e);
      P.short.push({el:e,t:t,other:inOther(e)});   /* other: part of a link to a different product */
    }
    return P; }
  /* parts of the page that a widget keeps in its own shadow tree (Firefox lets an extension look inside) */
  function shadowRoots(){ var out=[], queue=[document], n=0;
    while(queue.length&&out.length<60){ var l=queue.shift().querySelectorAll("*");
      for(var i=0;i<l.length&&n<25000;i++,n++){ var r=null; try{ r=l[i].openOrClosedShadowRoot||l[i].shadowRoot; }catch(_){} if(r){ out.push(r); queue.push(r); } } }
    return out; }
  function findAll(P,re,maxLen,onlyVisible,everywhere){ var out=[];
    P.short.forEach(function(x){ if((everywhere||!x.other)&&x.t.length<=(maxLen||400)&&re.test(x.t)&&(!onlyVisible||visible(x.el))) out.push(x); });
    out.sort(function(a,b){ return a.t.length-b.t.length; }); return out; }
  function findOne(P,re,maxLen){ return findAll(P,re,maxLen,true)[0]||null; }
  function around(P,re,n){ var m=P.text.match(re); if(!m) return null;
    var i=P.text.indexOf(m[0]); return P.text.slice(Math.max(0,i-(n||60)),i+m[0].length+(n||60)); }
  function inViewTop(el){ try{ return el.getBoundingClientRect().top+(window.scrollY||0); }catch(_){ return 1e9; } }

  /* ---- overlays: modals, pop-ups, walls (shared with content.js for nag counting) ---- */
  function overlays(){
    var c=all(["[role='dialog']","[aria-modal='true']",".a-popover-modal",".a-modal","#a-popover-lgtbox",".a-popover-wrapper",
      "[class*='modal' i]","[class*='popup' i]","[class*='pop-up' i]","[class*='overlay' i]","[class*='lightbox' i]",
      "[class*='interstitial' i]","[id*='modal' i]","[id*='popup' i]","[class*='cookie' i]","[id*='cookie' i]",
      "[class*='consent' i]","[id*='consent' i]","[id*='onetrust' i]"]);
    try{ Array.prototype.forEach.call(document.body.children,function(e){
      var s=style(e); if(s&&(s.position==="fixed"||s.position==="sticky")&&c.indexOf(e)===-1) c.push(e); }); }catch(_){}
    var out=[];
    c.forEach(function(e){
      if(e===document.body||e===document.documentElement) return;
      if(!visible(e)) return;
      var cov=coverage(e); if(cov<0.08) return;
      var t=txt(e); if(!t) return;
      out.push({el:e,cov:cov,t:t});
    });
    out=out.filter(function(o){ return !out.some(function(p){ return p!==o&&p.el.contains(o.el)&&p.t===o.t; }); });
    return out; }

  /* ================= facts ================= */
  /* Amazon: the price to pay is read from the buy box only. A page-wide ".a-price" would pick up a carousel item
     or another seller's offer when the product has no featured offer ("See All Buying Options"). */
  var PRICE_SEL=["#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen","#corePriceDisplay_desktop_feature_div .a-price:not(.a-text-price) .a-offscreen",
    "#corePrice_feature_div .a-price:not(.a-text-price) .a-offscreen","#apex_desktop .priceToPay .a-offscreen","#apex_desktop .a-price:not(.a-text-price) .a-offscreen",
    "#corePrice_desktop .a-price:not(.a-text-price) .a-offscreen","#priceblock_ourprice","#priceblock_dealprice","#priceblock_saleprice",
    "#price_inside_buybox","#newBuyBoxPrice","#apex_offerDisplay_desktop .a-price:not(.a-text-price) .a-offscreen",
    "#corePrice_mobile_feature_div .a-price:not(.a-text-price) .a-offscreen","#qualifiedBuybox .a-price:not(.a-text-price) .a-offscreen"];
  var WAS_SEL=["#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen",
    "#corePriceDisplay_desktop_feature_div span[data-a-strike='true'] .a-offscreen",
    "#corePrice_feature_div span[data-a-strike='true'] .a-offscreen",
    "span[data-a-strike='true'] .a-offscreen",".basisPrice .a-offscreen",".a-text-price .a-offscreen"];
  var E={};   /* elements found during readFacts, used by geometry checks; never sent anywhere */

  function jsonLd(){
    var out={}, prods=[], rated=[];
    var str=function(x){ return x&&typeof x==="object"?str(Array.isArray(x)?x[0]:x.name||x["@value"]||""):x==null?"":norm(String(x)); };
    all(["script[type='application/ld+json']"]).forEach(function(s){
      var d; try{ d=JSON.parse(s.textContent); }catch(_){ try{ d=JSON.parse(s.textContent.replace(/[\u0000-\u001f]+/g," ")); }catch(_2){ return; } }   /* line breaks inside a text, as Croma has them */
      var stack=[d];
      while(stack.length){ var n=stack.pop(); if(!n||typeof n!=="object") continue;
        if(Array.isArray(n)){ stack=stack.concat(n); continue; }
        if(n["@graph"]) stack=stack.concat(n["@graph"]);
        if(n.mainEntity&&typeof n.mainEntity==="object") stack.push(n.mainEntity);
        var ty=[].concat(n["@type"]||[]).join(" ");
        if(/\bProduct(?:Group)?\b/i.test(ty)) prods.push(n);
        else if(n.aggregateRating&&!/Organization|Business|Store|Brand|WebSite/i.test(ty)) rated.push(n.aggregateRating);
      } });
    var offersOf=function(n){ var o=[]; [].concat(n.offers||[]).forEach(function(x){ if(!x||typeof x!=="object") return; var sub=[].concat(x.offers||[]).filter(function(y){ return y&&typeof y==="object"; }); if(sub.length&&!x.price&&!x.lowPrice) o=o.concat(sub); else o.push(x); }); return o; };
    var numOf=function(o){ var ps=[].concat(o.priceSpecification||[])[0]||{}; return typeof o.price==="number"?o.price:parsePrice(o.price)||(typeof ps.price==="number"?ps.price:parsePrice(ps.price)); };
    var p=prods.filter(function(n){ return str(n.name); })[0]||null;
    if(p){
      out.name=str(p.name); out.brand=str(p.brand)||str(p.manufacturer)||null; var mn=p.mpn||p.model; mn=mn&&typeof mn==="object"?mn.name||mn.model:mn; out.mpn=typeof mn==="string"||typeof mn==="number"?norm(String(mn)).slice(0,40)||null:null;
      var offers=offersOf(p), here=function(u){ try{ var x=new URL(u,location.href); return x.pathname+x.search===location.pathname+location.search; }catch(_){ return false; } };
      if(!offers.length&&p.hasVariant){   /* one page, several sizes: the one in the address, or the price they all share */
        var vs=[].concat(p.hasVariant).filter(function(v){ return v&&v.offers; }), one=vs.filter(function(v){ return here(v.url||v["@id"]||(offersOf(v)[0]||{}).url); }), ps=vs.map(function(v){ return numOf(offersOf(v)[0]||{}); });
        if(one.length===1) offers=offersOf(one[0]); else if(vs.length&&ps.every(function(x){ return x===ps[0]; })) offers=offersOf(vs[0]);
        else { out.low=Math.min.apply(null,ps.filter(Boolean)); if(!isFinite(out.low)) out.low=null; } }
      var o=(offers.length>1&&offers.filter(function(x){ return x.url&&here(x.url); }).length===1?offers.filter(function(x){ return x.url&&here(x.url); })[0]:offers[0])||{};
      if(/AggregateOffer/i.test(String(o["@type"]||""))) out.low=parsePrice(o.lowPrice);
      out.price=numOf(o)||parsePrice(o.lowPrice); out.currency=o.priceCurrency||([].concat(o.priceSpecification||[])[0]||{}).priceCurrency||null; out.availability=str(o.availability)||null;
      /* "from" a price for several sellers or sizes: what the page itself shows goes first */
      out.range=!numOf(o)&&parsePrice(o.highPrice)>parsePrice(o.lowPrice); }
    var r=(p&&p.aggregateRating)||(rated.length===1?rated[0]:null)||{}; out.rating=Math.round((parseFloat(r.ratingValue)||0)*10)/10||null;
    out.reviews=parseInt(String(r.ratingCount||r.reviewCount||"").replace(/,/g,""),10)||null;
    return out; }

  /* things sold as one device or container, whose kg / L / g is a weight or a capacity, not a quantity you buy:
     no unit price for them (a 7 kg washing machine is not "₹2,000/kg", a 253 L fridge is not "₹/L") */
  var DURABLE=/\b(washing machines?|washers?|dryers?|refrigerators?|fridges?|freezers?|microwaves?|ovens?|otg|air ?fryers?|deep fryers?|pressure cookers?|rice cookers?|induction|cooktops?|gas stoves?|stoves?|kettles?|geysers?|water heaters?|room heaters?|heaters?|water purifiers?|purifiers?|dispensers?|air coolers?|coolers?|air conditioners?|split ac|window ac|inverters?|chimneys?|dishwashers?|mixer grinders?|mixers?|grinders?|juicers?|blenders?|choppers?|food processors?|vacuum cleaners?|vacuums?|steam irons?|dry irons?|electric irons?|televisions?|tvs?|smart tv|laptops?|notebooks?|macbooks?|smartphones?|phones?|mobiles?|iphones?|ipads?|tablet pcs?|monitors?|speakers?|soundbars?|cameras?|printers?|routers?|consoles?|smart ?watch(?:es)?|watches|headphones?|earbuds|earphones|power ?banks?|trolley bags?|trolleys?|suitcases?|luggage|backpacks?|dumbbells?|kettlebells?|weight plates?|treadmills?|cycles?|bicycles?|helmets?|water tanks?|tanks?|drums?|buckets?|containers?|storage box(?:es)?|lunch ?box(?:es)?|flasks?|tiffins?|cookware|kadh?ais?|tawas?|tavas?|frying pans?|sauce ?pans?|cooking pots?|utensils?|furniture|sofas?|mattress(?:es)?|chairs?|tables?|ceiling fans?|table fans?|pedestal fans?|fans?|xps|inspiron|latitude|vostro|alienware|thinkpad|ideapad|legion|vivobook|zenbook|rog|tuf|pavilion|victus|omen|spectre|elitebook|chromebook|galaxy\s+(?:[samf]\s?\d+|z\s?(?:fold|flip)\d*|tab|book\d*|buds|watch\d*|note\s?\d+|fold\d*|flip\d*)|pixel|oneplus|redmi|realme|poco|iqoo|playstation|ps5|xbox|nintendo|kindle|gopro|airpods)\b|\b\d+\s*(?:gb|tb)\b|\b\d+(?:\.\d+)?\s*(?:inch|inches|ton|tonne|watt|w|mah)\b/i;
  /* "LG 7 kg Front Load, Direct Drive Motor, Steam" never says washing machine; "Surf Excel Matic Front Load 2 kg" is powder */
  var APPLIANCE=/\b(?:front|top)[- ]?load(?:ing|ers?)?\b|\b(?:fully|semi)[- ]automatic\b|\bdirect[- ]drive\b|\bfrost[- ]free\b|\b(?:single|double|triple|multi)[- ]door\b/i,
      CLEANER=/\b(?:detergents?|matic|washing powder|powder|liquid|surf|ariel|tide|pods?|capsules?|descal\w*|cleaners?|cleaning)\b/i;
  function durable(title,url){
    var t=String(title||""); if(DURABLE.test(t)) return true; if(CLEANER.test(t)) return false; if(APPLIANCE.test(t)) return true;
    var s=""; try{ s=decodeURIComponent(new URL(url).pathname).split("/").sort(function(a,b){ return b.split("-").length-a.split("-").length; })[0].replace(/-/g," "); }catch(_){}
    return !!s&&!CLEANER.test(s)&&(DURABLE.test(s)||APPLIANCE.test(s)); }
  var CAROUSEL="[class*='carousel' i],[class*='recommend' i],[class*='similar' i],[id*='sims' i],[class*='related' i],[id*='related' i],[class*='swiper' i],[class*='slick' i],[aria-roledescription='carousel'],[id*='session-sims' i],[id*='sp_detail' i],[class*='sponsored-products' i]";
  function inCarousel(el){ try{ return !!(el&&el.closest&&(el.closest(CAROUSEL)||inOther(el))); }catch(_){ return false; } }
  /* On a product page, whatever sits inside a link to a different product (a similar product, another size or colour,
     an advert) says nothing about this one: its price, its "was" price, its "Out of stock" or its badge. */
  var otherSeen=new Map();
  function otherProduct(href){
    var Rt=RET(), u; if(!Rt) return false; try{ u=new URL(href,location.href); }catch(_){ return false; }
    if(!/^https?:$/.test(u.protocol)||baseHost(u.hostname)!==baseHost(location.hostname)) return false;
    var seg=function(p){ return p.split("/").filter(Boolean); }, a=seg(u.pathname), b=seg(location.pathname), la=a[a.length-1], lb=b[b.length-1];
    if(Rt.byHost(location.hostname).productRe){
      if(Rt.kindOf(location.href)!=="product"||Rt.kindOf(u.href)!=="product") return false;
      if(la===lb){ var pa=u.searchParams.get("pid"), pb=new URL(location.href).searchParams.get("pid"); return !!(pa&&pb&&pa!==pb); }
      return Rt.idOf(u.href)!==Rt.idOf(location.href); }
    return a.length>1&&b.length>1&&la!==lb&&a[a.length-2]===b[b.length-2]&&/^(?:p|dp|pd|products?|items?|buy|shop|store)$/i.test(a[a.length-2]); }
  function inOther(el){ var a=el&&el.closest?el.closest("a[href]"):null; if(!a) return false;
    if(!otherSeen.has(a)) otherSeen.set(a,otherProduct(a.getAttribute("href"))); return otherSeen.get(a); }
  /* what the page itself says about buying it now, quoted word for word: Amazon's "Currently unavailable" or
     "No featured offers available", schema.org availability, or a short "Sold out" / "Out of stock" line near the top
     with no Add to cart / Buy now button. It is the page's claim, not stock truth. */
  var NOT_BUYABLE=/^(?:currently\s+unavailable|temporarily\s+(?:unavailable|out\s+of\s+stock)|out\s+of\s+stock|sold\s*out|coming\s+soon|notify\s+me(?:\s+when\s+(?:available|in\s+stock))?|not\s+available(?:\s+(?:right\s+now|for\s+sale))?|no\s+longer\s+available|discontinued|unavailable|this\s+(?:item|product)\s+is\s+(?:currently\s+)?(?:unavailable|out\s+of\s+stock|not\s+available|sold\s+out)|we\s+don.?t\s+know\s+when\s+or\s+if\s+this\s+item\s+will\s+be\s+back\s+in\s+stock)\b/i;
  /* "Add to Bag ₹1,299" and "Buy now ›" count; a bare "Add" only on its own (not "Add to wishlist") */
  var BUY_BTN=/^(?:(?:add\s+to\s+(?:cart|bag|basket|trolley)|buy\s+now|buy\s+it\s+now|pre-?order(?:\s+now)?|go\s+to\s+cart)\b|(?:\+\s*)?add(?:\s+item)?\s*\+?$)/i;
  function buyButtons(P){
    var S=["#add-to-cart-button","#buy-now-button","button","input[type='submit']","input[type='button']","[role='button']","a"];
    return (P&&P.roots||[]).reduce(function(o,x){ return o.concat(all(S,x)); },all(S)).filter(function(b){
      var t=norm(b.textContent||b.value||b.getAttribute("aria-label")||""); if(!t||t.length>40) return false;
      if(!(b.id==="add-to-cart-button"||b.id==="buy-now-button"||BUY_BTN.test(t))) return false;
      return (visible(b)||(document.hidden&&there(b)))&&!b.disabled&&b.getAttribute("aria-disabled")!=="true"&&!inCarousel(b)&&inViewTop(b)<2400; }); }
  /* Flipkart's "Buy now" is a plain text in a box, not a button */
  function plainBuy(P){ return findAll(P,/^(?:buy\s+now|add\s+to\s+(?:cart|bag|basket))\b.{0,18}$/i,36,false).filter(function(x){ return (visible(x.el)||(document.hidden&&there(x.el)))&&!inCarousel(x.el)&&inViewTop(x.el)<2400; }).map(function(x){ return x.el; }); }
  function RET(){ return typeof CameoRetailers!=="undefined"?CameoRetailers:null; }
  function baseHost(h){ return String(h||"").replace(/^www\./,"").split(".").slice(-2).join("."); }
  /* words, logo descriptions and file names in one element: comparison pages often name the shop only by its logo */
  function namesIn(el){ var t=norm(el.textContent);
    all(["img","[aria-label]","[title]"],el).concat([el]).forEach(function(i){ t+=" "+["alt","aria-label","title","data-store","data-shop","data-merchant"].map(function(a){ return i.getAttribute&&i.getAttribute(a)||""; }).join(" ");
      if(i.tagName==="IMG") t+=" "+String(i.getAttribute("src")||"").split(/[?#]/)[0].split("/").pop().replace(/[-_.\d]+/g," "); });
    return norm(t); }
  /* the small box around a button or link: up to 5 levels, as long as it stays short and holds one buy button */
  function rowOf(el){ var best=el, n=el;
    for(var i=0;i<5&&n.parentElement&&n.parentElement!==document.body;i++){ n=n.parentElement; if(norm(n.textContent).length>240) break;
      if(all(["a","button"],n).filter(function(b){ return GO_SHOP.test(norm(b.textContent)); }).length>1) break; best=n; }
    return best; }
  var GO_SHOP=/^(?:buy(?:\s+(?:it\s+)?now|\s+(?:on|at|from)\b.*)?|shop\s+now|(?:go|visit)\s+(?:to\s+)?(?:the\s+)?(?:store|shop|site|seller)|(?:view|see|get|grab|check)\s+(?:the\s+|this\s+|latest\s+)?(?:deal|offer|price)s?(?:\s+(?:on|at|from)\b.*)?|(?:view|see|check|available)\s+(?:on|at)\b.*)\s*[›»→↗]?$/i;
  var REDIRECT=/\/(?:redirect\w*|redir|out|go|goto|visit|click|clickout|exit|buy|store-?link|affiliate|aff|deal|r)(?:[\/.?]|$)/i;
  /* does this button or link take you to another shop? → {shop,url} or null. "Add to cart" never does. */
  function leadsAway(b){
    var R=RET(); if(!R) return null;
    var t=norm(b.textContent||b.value||b.getAttribute("aria-label")||""); if(/^(?:\+\s*)?add\b/i.test(t)) return null;
    var own=location.hostname, a=b.closest&&b.closest("a[href]")||(b.querySelector&&b.querySelector("a[href]")), href=a?a.href:"";
    var s=href?R.shopLink(href,own):null; if(s) return s;
    var h="", p=""; try{ var u=new URL(href); if(/^https?:$/.test(u.protocol)){ h=u.hostname; p=u.pathname; } }catch(_){}
    var off=h&&baseHost(h)!==baseHost(own), rel=a?String(a.getAttribute("rel")||""):"", paid=/sponsored|nofollow/i.test(rel);
    var name=R.shopInText(namesIn(b),own)||R.shopInText(namesIn(rowOf(b)),own);
    if(name&&(!a||off||paid||REDIRECT.test(p)||a.target==="_blank")) return {shop:name,url:h?href:null};
    if(off&&paid) return {shop:h.replace(/^www\./,""),url:href};
    return null; }
  /* links to other shops on a price-comparison page, with the price each one shows */
  /* ---------- a box on this page with other shops and their prices ("Where to buy": Amazon $9.97, Walmart $9.97…) ----------
     Brands' own websites sell little themselves; a widget (PriceSpider and others) lists shops, each with its price and a
     button. A row is one shop, its price and its button. The price belongs to that shop, never to this website. */
  var ROW_ATTR=["data-retailer","data-retailer-name","data-seller-name","data-merchant-name","data-store-name","data-shop-name"];
  var ROW_SEL=ROW_ATTR.map(function(a){ return "["+a+"]"; }).join(","), BOX_HINT="[class*='ps-widget' i],[class*='ps-online-seller' i],[class*='pricespider' i],[class*='price-spider' i],[id*='price-spider' i],[class*='where-to-buy' i],[id*='where-to-buy' i],[class*='wheretobuy' i],[class*='wtb' i],[id*='wtb' i],[class*='retailer' i],[class*='channelsight' i],[class*='mikmak' i],[class*='buy-online' i]";
  var MONEY_TALK=/\b(?:amazon\s*pay|pay\s+later|bank|cards?|cash\s?back|emi|wallet|upi|coupons?|vouchers?|reward)\b/i;
  function nameOfRow(row){
    var R=RET(), own=location.hostname, c=[row].concat(all([ROW_SEL],row)), k, i, a;
    for(i=0;i<c.length;i++) for(k=0;k<ROW_ATTR.length;k++){ a=norm(c[i].getAttribute&&c[i].getAttribute(ROW_ATTR[k])); if(a&&a.length<=40&&/[a-z]{2}/i.test(a)) return R.shopNamed(a)||a; }
    var labels=[]; all(["img","svg","[aria-label]","[title]","a","span","div","p","strong","b","small","h3","h4","h5","td"],row).forEach(function(e){
      ["alt","aria-label","title"].forEach(function(n){ var v=e.getAttribute&&e.getAttribute(n); if(v) labels.push(v); }); if(!e.childElementCount) labels.push(e.textContent); });
    var found=[]; labels.forEach(function(l){ var n=R.shopNamed(l); if(n&&found.indexOf(n)===-1) found.push(n); });
    if(!found.length){ var t=R.shopInText(namesIn(row),own); if(t) found.push(t); }
    if(!found.length) all(["a[href]"],row).some(function(x){ var l=R.shopLink(x.href,own); if(l) found.push(l.shop); return !!l; });
    return found.length===1&&!(R.shopOfHost(own,"")===found[0])?found[0]:null; }
  function sellerRows(P){
    if(P.rows) return P.rows;
    var R=RET(), out=[], seen={}, roots=[document].concat(P.roots||[]); P.rows=out; if(!R||!R.shopNamed||R.byHost(location.hostname).productRe) return out;
    var add=function(row,hint){
      if(!row||!visible(row)||inCarousel(row)||MONEY_TALK.test(priceWords(row))) return;
      var t=priceWords(row,true), pr=amounts(t); if(!pr.length){ var em=t.match(rx("NUM\\s*(?:€|EUR)")); if(em) pr=[parsePrice(em[0]+"€")]; }
      if(pr.length!==1&&!(pr.length===2&&/\/\s?\w|per\s/i.test(t))) return;   /* one price; a second only as a unit price */
      var shop=nameOfRow(row); if(!shop) return;
      if(out.some(function(o){ return o.el===row; })) return;
      var a=all(["a[href]"],row).map(function(x){ return R.shopLink(x.href,location.hostname); }).filter(Boolean)[0]||null;
      var cur=t.match(rx("CURNUM"))||t.match(rx("NUM\\s*(?:€|EUR)"));
      var o={el:row, hint:!!hint, shop:shop, price:pr[0], text:cur?cur[0]:null, url:a?a.url:null, stock:(t.match(/\b(?:in stock|out of stock|sold out|unavailable|limited stock|low stock)\b/i)||[null])[0]};
      if(seen[shop]){ if(o.price<seen[shop].price&&!/out of|sold|unavail/i.test(o.stock||"")) Object.assign(seen[shop],{price:o.price,text:o.text,url:o.url||seen[shop].url,stock:o.stock}); out.push(Object.assign(o,{dup:true})); return; }
      seen[shop]=o; out.push(o); };
    roots.forEach(function(root){
      all([ROW_SEL],root).forEach(function(e){ var n=e; for(var i=0;i<3&&n&&!amounts(priceWords(n,true)).length;i++) n=n.parentElement; add(n,true); });
      all(["button","a[href]","[role='button']","[role='link']"],root).slice(0,900).forEach(function(b){
        if(out.length>=40||out.some(function(o){ return o.el.contains(b); })||!visible(b)) return;
        try{ if(b.closest("nav,header,footer")) return; }catch(_){}
        var n=b; for(var i=0;i<6&&n;i++,n=n.parentElement){ var t=norm(n.textContent); if(t.length>260||n===document.body) return; if(/\d/.test(t)&&amounts(priceWords(n,true)).length&&nameOfRow(n)) break; }
        if(!n||i>=6) return; var hint=false; try{ hint=!!n.closest(BOX_HINT); }catch(_){}
        add(n,hint); }); });
    /* two different shops with a price each, or one inside a box made for it: otherwise it is a passing mention */
    if(Object.keys(seen).length<2&&!out.some(function(o){ return o.hint; })) out.length=0;
    return out; }
  function inRows(P,el){ return sellerRows(P).some(function(o){ return o.el===el||o.el.contains(el)||(el.contains(o.el)&&norm(el.textContent).length<400); }); }
  function shopLinks(){
    var out=[], seen={}, own=location.hostname, R=RET(); if(!R) return out;
    all(["a[href]","button","[role='button']"]).forEach(function(b){
      if(out.length>=8||!visible(b)||inCarousel(b)||inViewTop(b)>4200) return;
      try{ if(b.closest("footer,nav,[class*='footer' i],[class*='social' i]")) return; }catch(_){}
      var t=norm(b.textContent||b.getAttribute("aria-label")||""); if(t.length>160) return;
      var row=rowOf(b), pr=liveAmounts(row);
      if(!GO_SHOP.test(t)&&!pr.length) return;   /* a passing mention of a shop is not an offer */
      var s=leadsAway(b); if(!s) return;
      if(seen[s.shop]){ if(seen[s.shop].price==null&&pr.length) seen[s.shop].price=pr[0]; return; }
      out.push(seen[s.shop]={shop:s.shop,url:s.url,price:pr[0]||null}); });
    return out; }
  /* who sells here: "shop" · "refers" (compares prices or reviews; its buy links lead to other shops) · "unclear"
     (no buy button, basket, stock line or delivery terms found). Only a shop can be asked for its delivery cost. */
  function sellerOf(P,ownBuy,delivery,avail){
    var R=RET(), h=location.hostname; if(!R) return {kind:"shop"};
    var rows=sellerRows(P).filter(function(o){ return !o.dup; });
    if(rows.length&&!ownBuy&&!R.byHost(h).productRe&&!R.COMPARE.test(h)&&!R.NEWS.test(h)&&!R.byHost(h).history){
      var list=rows.map(function(o){ return {shop:o.shop,url:o.url,price:o.price,stock:o.stock}; }).sort(function(a,b){ return a.price-b.price; }).slice(0,12);
      shopLinks().forEach(function(l){ if(!list.some(function(x){ return x.shop===l.shop; })&&list.length<14) list.push(l); });
      return {kind:"refers",box:true,links:list,currency:pageCurrency(rows[0].text,null)}; }
    var s=R.byHost(h); if(s.productRe||R.chainOfHost(h)) return {kind:"shop"};
    var known=R.COMPARE.test(h)||R.NEWS.test(h)||!!s.history, links=(known||!ownBuy)?shopLinks():[];
    if(known) return {kind:"refers",links:links};
    if(ownBuy) return {kind:"shop"};
    var basket=all(["a[href*='/cart' i]","a[href*='/basket' i]","a[href*='/bag' i]","a[href*='viewcart' i]","a[href*='/checkout' i]","form[action*='cart' i]","[class*='minicart' i]","[class*='mini-cart' i]","[id*='cart-icon' i]","[class*='cart-icon' i]","[aria-label*='shopping cart' i]","[aria-label*='shopping bag' i]"]).length>0;
    if(links.length&&!(basket&&links.length<2)) return {kind:"refers",links:links};
    if(basket||delivery||avail) return {kind:"shop"};
    return {kind:"unclear"}; }

  /* "This item cannot be shipped to your selected delivery location": the page does disclose delivery, it says no.
     Quoted from one sentence that is about this item or your place; policies ("may not deliver to some areas"),
     and lines about cash on delivery, express or free delivery are something else. */
  var NOPE="(?:can(?:\\s?not|['’]?t)|could(?:\\s+not|n['’]?t)|won['’]?t|will\\s+not|(?:is|are)\\s+(?:unable|not\\s+able)\\s+to|unable\\s+to|do(?:es)?\\s*(?:not|n['’]?t)|(?:is|are)\\s*(?:not|n['’]?t)|not)";
  var PLACE="(?:(?:your|this|the|selected|chosen|entered|that)\\s+(?:[a-z]+\\s+){0,2}(?:location|address|pin\\s*-?\\s*code|area|region|city|zip(?:\\s*code)?|post\\s?code|country|place)|(?:pin\\s*-?\\s*code\\s*:?\\s*)?[1-9]\\d{5}|you\\b|here\\b)";
  var NO_DELIV=[
    new RegExp("\\b"+NOPE+"\\s+(?:currently\\s+|yet\\s+|be\\s+|been\\s+)*(?:ship(?:ped)?|deliver(?:ed|able)?|sent|dispatched|serviceable|shippable)\\b(?:.{0,40}\\b"+PLACE+")","i"),
    new RegExp("\\bthis\\s+(?:item|product)\\s+"+NOPE+"\\s+(?:currently\\s+|be\\s+)*(?:ship(?:ped)?|deliver(?:ed|able)?)\\b","i"),
    new RegExp("\\b(?:delivery|shipping|service)\\s+(?:options?\\s+)?(?:is\\s+|are\\s+)?(?:currently\\s+)?(?:not\\s+|un)available\\b(?:.{0,30}\\b"+PLACE+"|\\s*$)","i"),
    new RegExp("\\bno\\s+(?:delivery|shipping)\\s*(?:options?\\s*)?(?:available\\s*)?(?:(?:to|at|for|in)\\s+"+PLACE+"|$)","i"),
    new RegExp("\\b(?:un(?:available|serviceable|deliverable)|not\\s+(?:available|serviceable|deliverable)|out\\s+of\\s+stock|sold\\s*out)\\s+(?:at|in|for|to)\\s+"+PLACE,"i"),
    /^\W*(?:not|un)\s*-?deliverable\W*$/i ];
  var NOT_THAT=/\b(?:cash\s+on\s+delivery|cod|pay\s+on\s+delivery|express|same[- ]?day|next[- ]?day|(?:one|two|1|2)[- ]?(?:day|hour)|fast(?:er|est)?|free|prime|scheduled|standard|sundays?|weekends?|holidays?|exchange|installation|gift|emi|p\.?\s?o\.?\s+box(?:es)?|if|unless|in\s+case|may|might|some|certain|few|until|before|after)\b/i;
  function noDelivery(text){
    var parts=norm(text).split(/(?<=[.!?])\s+|\s*[|•·]\s*/);
    for(var i=0;i<parts.length;i++){ var s=parts[i]; if(!s||s.length>220||NOT_THAT.test(s)) continue;
      if(NO_DELIV.some(function(re){ return re.test(s); })) return clip(s,170); }
    return null; }
  /* "Exchange offer: Not available at this Pincode" is about the exchange. Only a sentence that names delivery itself is
     taken as it is; for the others, the nearest words around it decide what it is about. */
  var ELSE=/\b(?:exchange|old\s+(?:phone|device)|install(?:ation|ed)?|demo|emi|cash\s+on\s+delivery|cod|pay\s+on\s+delivery|coupons?|cashback|bank\s+offers?|pick\s*-?\s*up|try\s*(?:&|and)\s*buy)\b/i;
  function aboutElse(el,text){
    if(/\b(?:un)?(?:deliver|ship|dispatch|serviceable)/i.test(text)) return false;
    for(var i=0,n=el;i<5&&n&&n!==document.body;i++,n=n.parentElement){
      var t=norm(fullText(n)); if(t.length>260) return false;
      t=t.replace(text," "); if(ELSE.test(t)) return true; if(/\bdeliver|\bshipping/i.test(t)) return false; }
    return false; }
  var ASIDE="footer,nav,details:not([open]),[id*='review' i],[class*='review' i],[class*='faq' i],[id*='faq' i],[id*='ask' i],[class*='question' i],[class*='policy' i],[class*='policies' i]";
  function deliveryBlock(P,amazon){
    var els=amazon?all(["#deliveryBlockMessage","#ddmDeliveryMessage","#deliveryBlock_feature_div","#mir-layout-DELIVERY_BLOCK","#availability","#outOfStock","#exports_desktop_undeliverable_buybox_feature_div","#buybox"]):[], q=null;
    for(var i=0;i<els.length&&!q;i++) if(visible(els[i])) q=noDelivery(els[i].innerText||els[i].textContent);
    if(!q){ var best=null;
      P.short.forEach(function(x){ if(x.t.length>240||x.other||(best&&x.t.length>=best.n)) return; var s=noDelivery(x.t); if(!s||aboutElse(x.el,s)) return;
        if(!visible(x.el)||inCarousel(x.el)||inViewTop(x.el)>2400) return; try{ if(x.el.closest(ASIDE)) return; }catch(_){}
        best={q:s,n:x.t.length}; });
      if(best) q=best.q; }
    return q?{text:q}:null; }
  /* the page wants your pincode or address before it shows delivery */
  function asksPlace(P,amazon){
    if(amazon) return /^(?:select|update|choose)\b.{0,20}\b(?:location|address)/i.test(txt(first(["#glow-ingress-line2"])));
    if(all(["input"]).some(function(e){ return /pin\s*-?\s*code|pincode|zip|post\s*code|delivery\s*location/i.test([e.name,e.id,e.placeholder,e.getAttribute("aria-label")].join(" "))&&visible(e); })) return true;
    return !!findOne(P,/^(?:enter|check|select|add|set|choose|provide)\b.{0,40}\b(?:pin\s*-?\s*code|pincode|zip\s*code|post\s*code|delivery\s+(?:location|address|date|options?|availability)|your\s+location)\b/i,80); }
  function buyState(P,amazon,ld){
    var out={unavailable:null, noFeatured:false, buyButton:false};
    /* a buy button inside a box that lists other shops is theirs, not this website's */
    var bb=buyButtons(P).concat(amazon?[]:plainBuy(P)).filter(function(b){ return amazon||(!inRows(P,b)&&!leadsAway(b)); })[0]||null; out.buyButton=!!bb;
    if(amazon){
      var av=txt(first(["#availability","#outOfStock"]));
      if(/currently unavailable|out of stock|temporarily unavailable|we don.?t know when/i.test(av)) out.unavailable=clip(av.replace(/\s*\.\s*$/,"."),140);
      var nf=findOne(P,/^no featured offers available\b/i,90)||(first(["#buybox-see-all-buying-choices","#buybox-see-all-buying-choices-announce"])&&!first(["#add-to-cart-button"])?{t:"See All Buying Options"}:null);
      if(nf){ out.noFeatured=true; if(!out.unavailable) out.unavailable=/^no featured/i.test(nf.t)?"No featured offers available":"No featured offer: only “See All Buying Options”"; }
    }
    if(!out.unavailable&&ld&&ld.availability&&/OutOfStock|SoldOut|Discontinued/i.test(ld.availability)&&!bb)
      out.unavailable=/SoldOut/i.test(ld.availability)?"Sold out":/Discontinued/i.test(ld.availability)?"Discontinued":"Out of stock";
    if(!out.unavailable&&!bb){
      var hit=findAll(P,NOT_BUYABLE,110,true).filter(function(x){ return !inCarousel(x.el)&&!inRows(P,x.el)&&inViewTop(x.el)<1900&&!aboutElse(x.el,x.t); })[0];
      if(hit) out.unavailable=clip(hit.t,140);
    }
    return out; }

  /* one amount standing on its own, with the few words shops put around it: "Price: $9.97", "₹ 1,299/-", "9,99 €",
     "₹499 (incl. of all taxes)", "$9.97 ($0.55/oz)", "$12.00 $9.97" with the first one struck out */
  var P_LABEL="(?:(?:(?:our|sale|offer|deal|special|today['’]?s|current|final|retail|online|selling)\\s+)?price|now(?:\\s+only)?|sale|(mrp|m\\.r\\.p\\.?|msrp|rrp|list\\s+price|regular\\s+price))\\s*:?\\s*";
  var P_TAIL="(?:\\s*(?:\\/-|only|each|ea\\.?|USD|INR|AUD|CAD|GBP|EUR|\\*|\\(?\\s*(?:incl(?:usive|uding|\\.)?|\\+)\\s*(?:of\\s+)?(?:all\\s+)?(?:taxes|tax|vat|gst)\\.?\\s*\\)?|\\([^()]{0,24}\\/[^()]{1,14}\\)|\\(MRP\\)))*";
  var AFTER="\\s*(?:€|EUR|USD|INR|AED|AUD|CAD)";
  /* the words just before an amount say it is something else */
  var NOT_PRICE=/(?:\bsave|\bsaving|\boff|\bcoupon|\bcash\s?back|\bdiscount|\bshipping|\bdelivery|\bfees?|\bemi|\bover|\babove|\bunder|\bbelow|\bup\s?to|\bearn|\bget|\bexchange|\bfrom|\bstarting(?:\s+at)?|\bgift\s+card|\bminimum|\bspend)\s*(?:of|is|at|:|-|–|\+)?\s*$/i;
  function headlinePrice(P,skip){
    var strict=rx("^\\s*CURNUM\\s*$"), loose=rx("^\\s*(?:"+P_LABEL+")?(?:CURNUM|NUM"+AFTER+")"+P_TAIL+"\\s*$"), best=null;
    P.short.forEach(function(x){
      if(x.t.length>90||!/\d/.test(x.t)) return;
      var t=x.t, ok=t.length<=26&&strict.test(t), list=false;
      if(!ok){ if(x.el.childElementCount) t=priceWords(x.el,true); var m=t.length<=60&&t.match(loose); if(!m) return; list=!!m[1]; }
      if(!visible(x.el)||struck(x.el)||inCarousel(x.el)||(skip&&skip(x.el))) return;
      if(inViewTop(x.el)>2200) return;
      var pa=x.el.parentElement, pt=pa&&pa.textContent.length<200?priceWords(pa):"", at=pt.indexOf(t); if(at>0&&NOT_PRICE.test(pt.slice(Math.max(0,at-40),at))) return;
      var f=fontPx(x.el)||0;
      /* a list price (MRP) counts only when nothing else on the page is a price; exact amounts win a tie */
      if(!best||(best.list&&!list)||(best.list===list&&(f>best.f+0.5||(f>=best.f-0.5&&ok&&!best.ok)))) best={el:x.el,t:t.replace(/^[^\d₹$£€¥]*?(?=(?:rs|inr|aed|us\b|a\s?\$|au\s?\$|ca?\s?\$|s\s?\$|nz\s?\$)|[\d₹$£€¥])/i,""),f:f,list:list,ok:ok};
    });
    return best; }

  function wasNear(P,price,priceEl){
    var re=rx("CURNUM"), bare=/^\s*(\d{1,3}(?:,\d{2,3})+|\d{3,})(?:\.\d{1,2})?\s*$/, best=null, pr=priceEl?priceEl.getBoundingClientRect():null;
    P.short.forEach(function(x){
      if(x.t.length>40||!(re.test(x.t)||bare.test(x.t))||inCarousel(x.el)||!struck(x.el)||!visible(x.el)) return;
      var n=amounts(x.t)[0]||parsePrice(x.t); if(!n||!(n>price)||n>price*10) return;
      var d=0; if(pr){ var r=x.el.getBoundingClientRect(), dy=Math.abs(r.top-pr.top); if(dy>260) return; d=dy+Math.abs(r.left-pr.left); }
      if(!best||d<best.d) best={el:x.el,t:x.t,n:n,d:d};
    });
    return best; }

  function parseQty(title){
    var t=String(title||"").toLowerCase(), qty=null, base=null, m;
    var fl=t.match(/(?:^|[^a-z\d.])(\d+(?:\.\d+)?)\s*-?\s*(?:fl(?:uid)?\s*\.?\s*-?\s*)(?:oz|ounces?)\b/);
    /* "18 oz" of lotion, juice or shampoo is a volume: 18 fl oz */
    if(!fl&&/\b(?:lotions?|shampoos?|conditioners?|body\s?wash|face\s?wash|hand\s?wash|cleansers?|oils?|milk|juices?|water|drinks?|soda|sprays?|serums?|toners?|mouth\s?wash|syrup|sauce|vinegar|detergent|liquid|gel)\b/.test(t)) fl=t.match(/(?:^|[^a-z\d.])(\d+(?:\.\d+)?)\s*-?\s*(?:oz|ounces?)\b/);
    if(fl&&!/\d\s*(?:ml|l|litres?|liters?)\b/.test(t)) t=t.replace(fl[0]," "+Math.round(parseFloat(fl[1])*29.574)+" ml ");
    var u=t.match(/(?:^|[^a-z\d.])(\d+(?:\.\d+)?)\s*(kg|kgs|kilo(?:gram)?s?|g|gm|gms|grams?|mg|l|ltrs?|litres?|liters?|ml|millilit(?:re|er)s?|oz|lbs?)\b/);
    if(u&&u[2]==="g"&&parseFloat(u[1])<10&&!/\./.test(u[1])) u=null;   /* 4G / 5G is a network */
    if(u){ var v=parseFloat(u[1]), k=u[2];
      if(/^k/.test(k)){ qty=v*1000; base="g"; } else if(/^(g|gm|gms|gram)/.test(k)){ qty=v; base="g"; }
      else if(k==="mg"){ qty=v/1000; base="g"; } else if(/^(l|ltr|litre|liter)/.test(k)){ qty=v*1000; base="ml"; }
      else if(/^(ml|millilit)/.test(k)){ qty=v; base="ml"; } else if(k==="oz"){ qty=v*28.35; base="g"; }
      else if(/^lb/.test(k)){ qty=v*453.6; base="g"; } }
    var pack=(m=t.match(/(?:pack|set|box|combo)\s*of\s*(\d+)|(?:^|[^a-z\d.])(\d+)\s*[x×]\s*\d|(?:^|[^a-z\d.])(\d+)\s*(?:-|\s)?pack\b/))?parseInt(m[1]||m[2]||m[3],10):1;
    var cnt=t.match(/(?:^|[^a-z\d.])(\d+)\s*(?:pcs|pieces|count|ct|tablets|capsules|sheets|rolls|pods|units|sachets|bags|wipes|diapers|bars)\b/);
    if(qty!=null){ if(pack>1) qty*=pack; return {qty:qty,base:base,pack:pack}; }
    if(cnt){ return {qty:parseInt(cnt[1],10)*(pack>1?pack:1),base:"count",pack:pack}; }
    if(pack>1) return {qty:pack,base:"count",pack:pack};
    return null; }
  function unitLabel(q,price){ if(!q||!price) return null;
    if(q.base==="count") return {per:price/q.qty, unit:"each"};
    if(q.qty>=500) return {per:price/q.qty*(q.base==="g"?1000:1000), unit:q.base==="g"?"per kg":"per litre"};
    return {per:price/q.qty*100, unit:q.base==="g"?"per 100 g":"per 100 ml"}; }

  function parseDelivery(d,price){
    var r={text:d||null, fee:null, free:false, cond:false, threshold:null};
    if(!d) return r;
    /* "FREE delivery", "Delivery: Free", and Flipkart's "Delivery by 25 Dec, Wednesday | Free" (or "| Free₹40", the old fee struck through) */
    r.free=/\bfree\s+(?:standard\s+|express\s+|home\s+)?(delivery|shipping)\b|\b(delivery|shipping)\s*(?:charges?|fee)?\s*:?\s*free\b|\b(?:delivery|delivered)\b[^|]{0,40}\|\s*(?:(?:₹|rs\.?)\s?[\d,]+\s*)?free\b/i.test(d);
    r.cond=/\b(on orders? (over|of|above)|orders? (over|above)|above|with prime|prime members?|plus members?|selected (items|addresses|pin ?codes)|qualifying|minimum (order|purchase)|min\.? order|excl\.|terms apply|eligible|first order)\b/i.test(d);
    var t=d.match(rx("(?:over|above|of|at least|minimum(?: order)?(?: value)?)\\s*CURNUM"));
    if(t) r.threshold=parsePrice(t[1]);
    var fee=d.match(rx("(?:delivery|shipping)\\s*(?:charges?|fee|cost)?\\s*(?:of|:|-)?\\s*CURNUM"))||d.match(rx("CURNUM\\s*(?:delivery|shipping)\\s*(?:charges?|fee)?"));
    if(fee&&!(r.threshold&&parsePrice(fee[1])===r.threshold)) r.fee=parsePrice(fee[1]);
    if(r.fee==null&&!r.free){ var pf=d.match(rx("\\bdeliver(?:y|ed)\\b[^|]{0,40}\\|\\s*CURNUM")); if(pf) r.fee=parsePrice(pf[1]); }   /* "Delivery by 2 Jan | ₹40" */
    if(r.fee==null&&r.free&&!r.cond) r.fee=0;
    if(r.fee==null&&r.free&&r.threshold&&price&&price>=r.threshold) r.fee=0;
    return r; }

  var FEE_WORDS="(platform|protect promise|convenience|handling|packaging|packing|service|processing|booking|small (?:order|cart)|cash on delivery|cod|payment|surge)";
  function pageFees(P){
    var out=[], seen={}, m, word=new RegExp(FEE_WORDS+"\\s+(?:fee|charges?)","i");
    /* 1 · the smallest box that holds the fee's name and one amount: in "+₹149 Handling Fee ₹22,324" only the first belongs to it */
    (P.short||[]).filter(function(x){ return !x.other&&x.t.length<=110&&word.test(x.t)&&/\d/.test(x.t)&&visible(x.el); }).sort(function(a,b){ return a.t.length-b.t.length; }).forEach(function(x){
      var l=x.t.match(word)[1].toLowerCase(), t=norm(fullText(x.el)); if(seen[l]||t.match(new RegExp(word.source,"gi")).length>1) return;
      var n=amounts(t); if(n.length!==1) return;
      seen[l]=1; if(!liveAmounts(x.el).length||/(?:\bno|\bzero|\bfree|waived)\b|\b(?:nil|refunded)\b/i.test(t.replace(word,""))) return;   /* struck through or waived */
      out.push({label:l+" fee",amount:n[0],text:clip(t,80),at:-1,len:0}); });
    /* 2 · plain running text. An amount on both sides: the smaller one is the fee, the other is a price */
    var re=new RegExp("(?:"+CUR+NUM+"\\s*)?"+FEE_WORDS+"\\s+(?:fee|charges?)(?:\\s*(?:of|:|-)?\\s*"+CUR+NUM+")?","gi"), cur=new RegExp(CUR+NUM,"i");
    while((m=re.exec(P.text))){ var l2=m[2].toLowerCase(), a=parsePrice(m[1]), b=parsePrice(m[3]), n2=a&&b?Math.min(a,b):a||b; if(!n2||seen[l2]) continue; seen[l2]=1;
      if(a&&b&&n2===a) re.lastIndex=m.index+m[0].search(new RegExp(CUR+NUM+"\\s*$","i"));   /* that amount may belong to the next fee */
      var q=!(a&&b)?m[0]:n2===a?m[0].replace(new RegExp("\\s*(?:of|:|-)?\\s*"+CUR+NUM+"\\s*$","i"),""):m[0].replace(cur,"");
      out.push({label:l2+" fee",amount:n2,text:clip(norm(q),80),at:m.index,len:q.length}); }
    return out.filter(function(f){
      if(f.at<0) return true;
      var pre=P.text.slice(Math.max(0,f.at-14),f.at), post=P.text.slice(f.at+f.len,f.at+f.len+24);
      return !(/(?:\bno|\bzero|\bfree|waived)\s*$/i.test(pre)||/^\s*\(?\s*(?:is\s+|now\s+)?(?:waived|free|nil|refunded)\b/i.test(post)); })
      .map(function(f){ return {label:f.label,amount:f.amount,text:f.text}; }); }

  function sessionCtx(amazon){
    var signedIn=null, member=null, region=null, e;
    if(amazon){
      e=first(["#nav-link-accountList-nav-line-1","#nav-link-accountList"]);
      if(e){ var t=txt(e); signedIn=/sign in/i.test(t)?false:(/hello|hi,/i.test(t)?true:null); }
      e=first(["#nav-link-prime","#nav-link-amazonprime"]); if(e){ var pt=txt(e); member=/try prime|join prime/i.test(pt)?false:(/your prime|prime member/i.test(pt)?true:null); }
      e=first(["#glow-ingress-line2","#glow-ingress-block"]); if(e) region=clip(txt(e),40);
    } else {
      all(["header a","header button","nav a","[class*='header' i] a","[class*='header' i] button","[class*='account' i]","[class*='login' i]"]).slice(0,200).forEach(function(n){
        var t=txt(n); if(!t||t.length>30) return;
        if(/^(log ?in|sign ?in|login\s*\/\s*sign ?up|sign in\s*\/\s*register|login\s*\/\s*register)$/i.test(t)) signedIn=signedIn===true?true:false;
        else if(/\b(log ?out|sign ?out|my orders|my account)\b/i.test(t)) signedIn=true;
      });
      e=first(["[class*='pincode' i]","[id*='pincode' i]","[class*='deliver-to' i]","[class*='location' i]"]);
      if(e&&visible(e)){ var rt=txt(e); if(rt&&rt.length<80) region=clip(rt,40); }
    }
    return {signedIn:signedIn, member:member, region:region}; }

  /* "2 Years Comprehensive Warranty on Product and 10 Years Warranty on Motor" is 24 months; an extended plan is for sale, not included */
  function warrantyOf(text){
    var re=/(\d{1,2})\s*(year|yr|month)s?\s*(?:of\s+)?((?:[a-z'’&-]+\s+){0,2}?)warranty\b(\s+(?:on|for)\s+(?:the\s+)?[a-z]+(?:\s+[a-z]+)?)?|warranty\s*(?:on\s+(?:the\s+)?(?:main\s+)?product|period|duration)?\s*[:\-–]?\s*(\d{1,2})\s*(year|yr|month)/gi, m;
    var part=/extend|additional|paid|plan|protect|motor|compressor|magnetron|panel|battery|tank|element|drum|adapter|accessor/i;
    while((m=re.exec(text))){ if(part.test((m[3]||"")+" "+(m[4]||""))||/(?:extended|additional|plan|motor|compressor)\W*$/i.test(text.slice(Math.max(0,m.index-24),m.index))) continue;
      return parseInt(m[1]||m[5],10)*(/^y/i.test(m[2]||m[6])?12:1); }
    return null; }
  /* ---------- memory modules: how many sticks ----------
     "32GB" can be one 32GB stick or two 16GB sticks. It is read from the words ("2x16GB", "16GB x 2", "kit of 2", "single
     stick") or from the model number, where the makers write it: Corsair CMK32GX5M2… (M2 = two modules), G.Skill …F16GX2,
     Kingston KF560C36BBEK2-32 (K2), Crucial CP2K16G… Null when it is not stated; it is never guessed here. */
  function memKit(s){
    var t=String(s||"").toLowerCase().replace(/[\u200e\u200f]/g,""), m, n=0, each=0, tot=0;
    var cap=(t.match(/\b(\d{1,3})\s?gb\b/)||[])[1]; cap=cap?+cap:0;
    if((m=t.match(/\b(\d)\s*[x×*]\s*(\d{1,3})\s*gb?\b/))){ n=+m[1]; each=+m[2]; }
    else if((m=t.match(/\b(\d{1,3})\s*gb\s*[x×*]\s*(\d)\b(?!\s*gb)/))){ n=+m[2]; each=+m[1]; }
    else if((m=t.match(/\b(\d|two|four)\s*(?:sticks?|modules?|dimms?|pcs|pieces)\s*(?:of|x)?\s*(\d{1,3})\s*gb\b/))){ n=m[1]==="two"?2:m[1]==="four"?4:+m[1]; each=+m[2]; }
    else if((m=t.match(/\bcm[a-z]{1,4}(\d{1,3})g[a-z]\dm(\d)[a-z]\d{4}/))){ n=+m[2]; tot=+m[1]; }
    else if((m=t.match(/\bf[345]-\d{4,5}[a-z]\d{4}[a-z]?(\d{1,3})g([xsdq])(\d)?/))){ each=+m[1]; n=m[2]==="x"?+(m[3]||1):m[2]==="d"?2:m[2]==="q"?4:1; }
    else if((m=t.match(/\bk(?:f|vr|sm|cp)\d{2,3}[a-z0-9]*?k([248])-(\d{1,3})\b/))){ n=+m[1]; tot=+m[2]; }
    else if((m=t.match(/\bk(?:f|vr|sm|cp)\d{2,3}[a-z0-9]+-(\d{1,3})\b/))){ n=1; each=+m[1]; }
    else if((m=t.match(/\bc[tp](\d)k(\d{1,3})g\d/))){ n=+m[1]; each=+m[2]; }
    else if((m=t.match(/\bc[tp](\d{1,3})g\d{2}c\d/))){ n=1; each=+m[1]; }
    else if((m=t.match(/\b(?:kit|set|pack)\s*(?:of|:)\s*([1248])\b|\b([248])[- ]?(?:pack|(?:sticks?|modules?|dimms?|piece)(?:\s+(?:kit|set))?)\b/))){ n=+(m[1]||m[2]); tot=cap; }
    else if(/\bdual[- ]channel\s+(?:memory\s+|ram\s+)?kit\b/.test(t)){ n=2; tot=cap; }
    else if(/\bsingle\s+(?:\d+\s?gb\s+)?(?:stick|module|dimm)\b|\b(?:1|one)\s+(?:stick|module|dimm)\b|\bnon[- ]kit\b/.test(t)){ n=1; each=cap; }
    if(!(n>=1&&n<=8)) return null;
    if(!each&&tot) each=tot/n; if(each&&each!==Math.floor(each)) return null;
    return {n:n, each:each||null, total:each?each*n:null, txt:each?n+"x"+each+"GB":n+(n===1?" stick":" sticks")}; }
  var MODULE=/\b(?:ram|memory|u?dimm|so-?\s?dimm|vengeance|dominator|ripjaws|trident|flare\s?x|fury|ballistix|t-?(?:force|create)|xpg|lancer|viper|\d{4}\s?(?:mhz|mt\/?s))\b/i;
  var NOT_MODULE=/\b(?:laptops?|notebooks?)\b(?!\s+(?:ram|memory|so-?dimm))|\b(?:macbook|chromebook|ultrabook|xps|inspiron|vostro|latitude|thinkpad|ideapad|legion|pavilion|victus|vivobook|zenbook|aspire|surface|motherboard|mainboard|graphics\s+card|rtx|gtx|radeon|ssd|nvme|smart\s?phone|phones?|tablets?|desktop\s+(?:pc|computer)|mini\s?pc|gaming\s+pc|all[- ]in[- ]one)\b/i;
  function isMemory(s){ s=String(s||""); return /\bddr\s?[2-6]\b/i.test(s)&&MODULE.test(s)&&!NOT_MODULE.test(s); }
  /* the same on a product page: its title, model number, specification table, then a short line near the top */
  function kitHere(P,title,mpn){
    if(!isMemory(title)) return null;
    var k=memKit(title)||(mpn?memKit(mpn):null); if(k&&k.each) return k.txt;
    var cap=(String(title).match(/\b(\d{1,3})\s?gb\b/i)||[])[1], rows=all(["th","dt","td:first-child","li","tr > td"]), hit=null;
    for(var i=0;i<rows.length&&i<1500&&!hit;i++){ var key=txt(rows[i]).replace(/[\s:\u200e\u200f]+$/g,""); if(key.length>40||inCarousel(rows[i])) continue;
      if(!/^(?:memory\s+)?(?:kit(?:\s+(?:type|configuration|contents?|size))?|configuration|modules?|number\s+of\s+(?:modules|sticks|dimms|memory\s+sticks|memory\s+modules)|(?:modules?|sticks?)\s+(?:count|quantity|per\s+kit)|memory\s+(?:configuration|modules?|layout))$/i.test(key)) continue;
      var v=txt(rows[i].nextElementSibling).replace(/[\u200e\u200f]/g,"").trim(); if(!v||v.length>60) continue;
      hit=memKit(v); if(!hit&&/^(?:1|2|4|8|one|two|single|dual)\b/i.test(v)){ var c={one:1,single:1,two:2,dual:2}[v.toLowerCase().split(/\s/)[0]]||parseInt(v,10); if(c&&cap&&+cap%c===0) hit={each:+cap/c,txt:c+"x"+(+cap/c)+"GB"}; } }
    if(hit&&hit.each) return hit.txt;
    var by={}, l=P.short.filter(function(x){ return !x.other&&x.t.length<=160&&/\d\s*(?:gb)?\s*[x×*]\s*\d/i.test(x.t)&&!inCarousel(x.el)&&inViewTop(x.el)<2600; });
    l.forEach(function(x){ var y=memKit(x.t); if(y&&y.each&&(!cap||y.total===+cap||y.each===+cap)) by[y.txt]=1; });
    var ks=Object.keys(by); if(ks.length===1) return ks[0];
    return k?k.txt:null; }
  /* the maker's model number: structured data, or a "Model number" row in the page's specification table */
  function modelNo(ld){
    if(ld&&ld.mpn) return ld.mpn;
    var rows=all(["th","dt","td:first-child","#detailBullets_feature_div .a-text-bold"]);
    for(var i=0;i<rows.length&&i<1500;i++){ var k=txt(rows[i]).replace(/[\s:\u200e\u200f]+$/g,"");
      if(k.length>30||!/^(?:item\s+)?(?:model|part|manufacturer\s+part)\s*(?:number|no\.?|id)?$|^mpn$/i.test(k)) continue;
      var v=txt(rows[i].nextElementSibling).replace(/[\u200e\u200f]/g,"").trim(); if(v&&v.length<=40&&/\d/.test(v)) return v; }
    return null; }
  /* the brand, from the page's own data; else this website's name when it is a brand's website: marked ® or ™, or its
     name starts the names of other products listed here. A shop that sells many brands is not a brand. */
  function brandHere(ld,title){
    var R=RET(), h=location.hostname, own=R&&R.brandShop(R.shopOfHost(h,"")), multi=function(b){ return !!(R&&((R.shopNamed(b)&&!R.brandShop(R.shopNamed(b)))||R.byHost(h).productRe||R.chainOfHost(h))); };
    var b=ld.brand||norm((first(["meta[property='product:brand']","meta[property='og:brand']"])||{}).content)||"";
    if(!b){ var ib=first(["[itemprop='brand']"]); if(ib&&!inCarousel(ib)) b=norm(ib.getAttribute("content")||(first(["[itemprop='name']"],ib)?(first(["[itemprop='name']"],ib).getAttribute("content")||txt(first(["[itemprop='name']"],ib))):txt(ib))); }
    b=norm(b.replace(/[®™©]/g," ").replace(/^brand\s*:\s*/i,""));
    if(b&&b.length<=40&&/[a-z\d]{2}/i.test(b)) return b;
    if(own) return own;
    if(multi("")) return null;
    var flat=function(x){ return String(x||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g,""); }, label=flat(h.replace(/^(?:www|shop|store|m|in|us|uk|en)\./,"").split(".")[0]); if(label.length<3) return null;
    var names=[norm((first(["meta[property='og:site_name']"])||{}).content)].concat(document.title.split(/\s*[|–—]\s*|\s-\s/)).map(norm).filter(Boolean), mark=null;
    var site=names.filter(function(n){ return flat(n)===label; })[0]||null;
    [title,document.title,norm((first(["h1"])||{}).textContent)].concat(names).forEach(function(t){ var m=String(t||"").match(/([A-Za-z0-9][A-Za-z0-9&'’. -]{1,28}?)\s*[®™]/); if(!mark&&m&&flat(m[1].split(/\s+/).slice(-3).join(" ")).slice(-label.length)===label) mark=m[1].split(/\s+/).slice(-1*Math.max(1,(site||"x").split(/\s+/).length)).join(" "); });
    if(mark) return site?norm(site.replace(/[®™©]/g," ")):norm(mark);
    if(!site) return null; site=norm(site.replace(/[®™©]/g," ")); if(multi(site)) return null;
    var seen={}, n=0; all(["a[href]","a img[alt]","h2","h3"]).slice(0,1500).forEach(function(e){ var t=norm(e.tagName==="IMG"?e.alt:e.textContent).replace(/[®™©]/g,""), k=t.toLowerCase(); if(t.length>200||seen[k]||t.split(" ").length<site.split(" ").length+2) return; seen[k]=1; if(k.indexOf(site.toLowerCase()+" ")===0&&!/\b(?:store|shop|account|app|blog|careers?|reviews?|support|policy|club|rewards?|gift|deals?|offers?|sale|locations?)\b/i.test(t)) n++; });
    return n>=3?site:null; }
  function readFacts(P){
    P=P||indexPage(); E={};
    var host=location.hostname, amazon=/(^|\.)amazon\./i.test(host), ld=jsonLd();
    var tEl=first(["#productTitle","#title","h1"]), title=txt(first(["#productTitle","#title"]))||ld.name||
      norm((first(["meta[property='og:title']"])||{}).content)||txt(tEl)||null;
    var priceText=null, priceEl=null, price=null, src=null;
    if(amazon){ priceEl=first(PRICE_SEL); priceText=txt(priceEl)||null; price=parsePrice(priceText); src=price?"page":null; }
    if(!price){ var ip=all(["[itemprop='price']"]).filter(function(e){ return !inCarousel(e)&&!inRows(P,e); })[0]; if(ip){ var v=ip.getAttribute("content")||txt(ip); price=parsePrice(v); if(price){ priceEl=ip; priceText=txt(ip)||v; src="itemprop"; } } }
    if(!price&&ld.price&&!(ld.range&&headlinePrice(P,function(el){ return inRows(P,el); }))){ price=ld.price; priceText=String(ld.price); src="json-ld"; }
    if(!price){ var mp=first(["meta[property='product:price:amount']","meta[property='og:price:amount']"]); if(mp){ price=parsePrice(mp.content); priceText=mp.content; src="meta"; } }
    var hp=amazon?null:headlinePrice(P,function(el){ return inRows(P,el); }), bs=buyState(P,amazon,ld);
    if(!price&&hp){ price=parsePrice(hp.t); priceText=hp.t; priceEl=hp.el; src="visual"; }
    /* Amazon with no featured offer: whatever price is elsewhere on the page is not this listing's price to pay */
    if(amazon&&bs.noFeatured&&src!=="page"){ price=null; priceText=null; priceEl=null; src=null; }
    if(!priceEl&&hp&&price&&Math.abs(parsePrice(hp.t)-price)<0.5) priceEl=hp.el;
    if(!priceEl&&price&&!amazon){ var same=findAll(P,rx("^\\s*CURNUM\\s*$"),26,true).filter(function(x){ return Math.abs(parsePrice(x.t)-price)<0.5&&!struck(x.el)&&!inCarousel(x.el); });
      same.sort(function(a,b){ return (fontPx(b.el)||0)-(fontPx(a.el)||0); }); if(same[0]) priceEl=same[0].el; }
    E.priceEl=priceEl;
    var mc=first(["meta[property='product:price:currency']","meta[property='og:price:currency']","[itemprop='priceCurrency']"]), decl=ld.currency||(mc&&(mc.content||mc.getAttribute("content")))||null;
    var curr=pageCurrency(priceText,decl)||(hp?pageCurrency(hp.t,decl):null)||(/\.in$/.test(host)?"INR":null);

    var wasText=null, was=null;
    if(amazon){ var w=first(WAS_SEL); wasText=txt(w)||null; was=parsePrice(wasText); if(w) E.wasEl=w; }
    if(!was&&price){ var mre=rx("M\\.?\\s?R\\.?\\s?P\\.?[^\\d₹$£€]{0,24}CURNUM","gi"), mm;   /* "MRP ₹999" counts only next to this product's own price */
      while(!was&&(mm=mre.exec(P.text))){ var mv=parsePrice(mm[1]); if(!(mv>price)||mv>price*10) continue;
        if(amounts(P.text.slice(Math.max(0,mm.index-160),mm.index+mm[0].length+160)).some(function(n){ return Math.abs(n-price)<0.5; })){ was=mv; wasText=mm[0]; } } }
    /* else the struck price beside it. A shop can strike its "Offer Price ₹31,990" too: the MRP, if named, is the reference */
    if(price&&(!amazon||!was)){ var wn=wasNear(P,price,priceEl); if(wn&&(!was||Math.abs(wn.n-was)<0.5)){ was=wn.n; wasText=wn.t; E.wasEl=wn.el; } }

    var avail=txt(first(["#availability"]))||null;
    if(!avail){ var sc=findOne(P,/\bonly\s+\d+\s+(left|remaining)|\b\d+\s+(left in stock|items? left|units? left)|out of stock|in stock\b/i,120); if(sc&&!(bs.buyButton&&/out of stock/i.test(sc.t))) avail=sc.t; }   /* "Out of stock" beside a working buy button is about another size or colour */

    var dEl=first(["#deliveryBlock_feature_div","#mir-layout-DELIVERY_BLOCK","#delivery-block-feature-div","#fast-track-message","#deliveryMessageMirId"]), delivery=txt(dEl)||null;
    if(!delivery){
      var cands=findAll(P,/\b(delivery|shipping|(?:will be|get it) delivered|delivered (?:by|within))\b/i,220,true).filter(function(x){ return x.t.length>=8&&(/free|\d|charges?|fee|applicable|calculated/i.test(x.t)); });
      var fees=function(x){ return /\bfree|₹|£|€|\$|\brs\b/i.test(x.t.replace(/free\W{0,3}(?:authori[sz]ed\s+)?(?:installation|exchange|gift)/ig," "))?0:1; };
      cands.sort(function(a,b){ return fees(a)-fees(b)||a.t.length-b.t.length; });
      if(cands[0]){ dEl=cands[0].el; delivery=norm(fullText(dEl))||cands[0].t; }
    }
    var blocked=deliveryBlock(P,amazon), seller=amazon?{kind:"shop"}:sellerOf(P,bs.buyButton,delivery,avail);
    /* a page that sells nothing itself: delivery, fees and stock lines on it are about other shops */
    if(seller.kind==="refers"){ delivery=null; dEl=null; blocked=null; avail=null; bs.unavailable=null; }
    if(seller.box&&!price&&seller.currency) curr=seller.currency;
    if(blocked){ if(delivery&&noDelivery(delivery)){ delivery=null; dEl=null; } if(bs.unavailable&&noDelivery(bs.unavailable)) bs.unavailable=null; }
    E.deliveryEl=dEl;
    var dv=parseDelivery(delivery,price);

    var rating=null, reviews=null;
    if(amazon){ var ra=first(["#acrPopover"]); if(ra){ var rm=(ra.getAttribute("title")||txt(ra)).match(/([1-5](?:\.\d)?)/); if(rm) rating=parseFloat(rm[1]); }
      var rc=txt(first(["#acrCustomerReviewText"])).match(/([\d,]+)/); if(rc) reviews=parseInt(rc[1].replace(/,/g,""),10); }
    if(rating==null&&ld.rating){ rating=ld.rating; reviews=ld.reviews; }
    if(rating==null&&!amazon&&title){ var ti=P.text.indexOf(title), rx1=ti===-1?null:P.text.slice(ti+title.length,ti+title.length+160).match(/^\D{0,12}([1-5]\.\d)\s*(?:★|\||\/\s*5|out of 5)?\s*\(?\s*([\d,]+)\s*(?:ratings?|reviews?)\b/i);
      if(rx1){ rating=parseFloat(rx1[1]); reviews=parseInt(rx1[2].replace(/,/g,""),10)||null; } }

    var rd=P.text.match(/(\d+)\s*days?\s*(?:easy\s*|free\s*)?(?:return|replacement|refund|exchange)/i)||P.text.match(/(?:return|replacement|refund)s?\s*(?:within|in|policy\s*:?|window\s*:?)\s*(\d+)\s*days?/i);
    var returnDays=rd?parseInt(rd[1],10):(/\b(non[- ]returnable|no returns?|not returnable|cannot be returned)\b/i.test(P.text)?0:null);
    var warrantyMonths=warrantyOf(P.text);

    var m=location.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i), id=null;
    if(m) id=m[1].toUpperCase();
    else if(typeof CameoRetailers!=="undefined"&&!amazon) id=CameoRetailers.idOf(location.href);
    var qty=parseQty(title), mpn=modelNo(ld), kit=null; try{ kit=kitHere(P,title,mpn); }catch(_){}
    var ctx=sessionCtx(amazon); if(blocked) blocked.place=ctx.region&&/\d{6}|[a-z]{3}/i.test(ctx.region)&&(amazon||/\d{6}/.test(ctx.region))?ctx.region:null;
    return {brand:amazon?null:brandHere(ld,title),url:location.href.split("#")[0].split(amazon?"?":"#")[0],asin:id,host:host,title:title,mpn:mpn,kit:kit,
      priceText:priceText||null,price:price,priceSource:src,low:ld.low||null,wasText:wasText,was:was,
      currency:curr,availability:avail,delivery:delivery,deliveryFee:dv.fee,deliveryFree:dv.free,
      deliveryCond:dv.cond,deliveryThreshold:dv.threshold,fees:seller.kind==="refers"?[]:pageFees(P),qty:qty,
      deliveryBlocked:blocked,asksPlace:blocked||seller.kind==="refers"||(delivery&&(dv.fee!=null||dv.free))?false:asksPlace(P,amazon),seller:seller,
      rating:rating,reviews:reviews,returnDays:returnDays,warrantyMonths:warrantyMonths,
      ctx:ctx,isProduct:!!(title&&price),
      unavailable:bs.unavailable,noFeatured:bs.noFeatured,buyButton:bs.buyButton}; }

  /* ================= Layer 1 · cost theater ================= */
  function hr02(f,P){ var out=[], d=f.delivery||"", sells=!f.seller||f.seller.kind==="shop";
    if(!d&&f.price==null){ /* no price could be read: nothing to add a delivery cost to */ }
    else if(f.deliveryBlocked){ /* the page does say it: no delivery to your location. Shown with the price, not a deceptive design */ }
    else if(!d&&(f.unavailable||!sells)){ /* nothing to deliver right now, or nobody here who delivers */ }
    else if(f.asksPlace&&f.deliveryFee==null&&!f.deliveryFree){ out.push(F("HR-02","Delivery cost shown only after you enter your location","heuristic",
      (d?"“"+clip(d,90)+"” · ":"")+"The page asks for a pincode or delivery location; no delivery amount is shown until then.",
      "Delivery may depend on where you live. Enter your pincode on the page, or in Cameo Cart, to see it before you decide.",
      "This does not prove a fee exists or is hidden.",{costUnknown:"delivery"})); }
    else if(!d){ out.push(F("HR-02","Delivery cost not disclosed","observed",
      "No delivery price found on this page.",
      "The page shows a product price but no delivery amount. Your total may be higher.",
      "This does not prove delivery is expensive. It may appear later at checkout.",{costUnknown:"delivery"})); }
    else {
      var free=f.deliveryFree, cond=f.deliveryCond;
      if(free&&cond){
        var below=f.deliveryThreshold&&f.price&&f.price<f.deliveryThreshold;
        out.push(F("HR-02","Free delivery is conditional","observed",d,
          below?"Free delivery needs an order of "+money(f.deliveryThreshold,f.currency)+"; this item alone is "+money(f.price,f.currency)+", so it does not qualify on its own."
               :"The page advertises free delivery, but the same text attaches a condition. You may not qualify.",
          "This does not prove the condition is unfair. It proves the headline is not unconditional.",below&&f.deliveryFee==null?{costUnknown:"delivery"}:null));
      } else if(free&&!/\d/.test(d)) out.push(F("HR-02","Free delivery claimed without terms","heuristic",d,
        "Free delivery is stated with no threshold or eligibility text beside it.",
        "This does not prove a hidden fee. Terms may exist elsewhere."));
      else if(!free&&f.deliveryFee==null) out.push(F("HR-02","Delivery mentioned without a price","observed",d,
        "Delivery is mentioned but no amount is given, so the total cannot be worked out here.",
        "This does not prove a fee exists. It may be free once an address is entered.",{costUnknown:"delivery"}));
    }
    var later=P.text.match(/[^.]{0,60}\b(?:(?:price|total|delivery (?:fee|charges?)|shipping|taxes?|fees?)\s+(?:will be\s+|are\s+|is\s+)?(?:calculated|shown|revealed|displayed|confirmed|added)\s+(?:at|in|during|on)\s+(?:the\s+)?(?:checkout|cart|basket|next step|payment)|add to (?:cart|basket|bag) to see (?:the\s+)?(?:final\s+|our\s+)?price|see (?:the\s+)?price in (?:cart|basket|bag)|price (?:shown|revealed) (?:at|in) (?:checkout|cart))[^.]{0,40}/i);
    if(later) out.push(F("HR-02","Part of the cost appears only later","observed",later[0],
      "The page says some of the price is only shown at the basket or checkout step.",
      "This does not prove the later cost is high. It proves the price here is not the full price.",{costUnknown:"later"}));
    (f.fees||[]).forEach(function(x){ out.push(F("HR-02","Extra fee on top of the price","observed",x.text,
      "A "+x.label+" of "+money(x.amount,f.currency)+" is listed on the page. It is added to the genuine price.",
      "This does not prove the fee is unfair. It proves the headline price is not the total.",{cost:x.amount,costLabel:x.label})); });
    return out; }

  function hr03(f,P){
    var re=/\b(max(?:imum)?\.? (?:discount|cashback)(?: of)?|up ?to\s*(?:₹|rs\.?|£|€|\$)\s*[\d,]+|on selected? (?:cards?|accounts?|banks?|users?)|first (?:order|purchase|transaction|time users?) only|new (?:users|customers|members) only|min(?:imum)?\.? (?:order|purchase|cart|txn|transaction)(?: value)?|valid (?:only )?on|t&c apply|terms (?:and|&) conditions apply|non[- ]?emi transactions?)\b/i;
    var blocks=findAll(P,/\b(bank offer|coupon|cashback|instant discount|promo code|use code|voucher|partner offer)\b/i,260,true).filter(function(x){ return re.test(x.t); });
    if(!blocks.length) return [];
    var ex=blocks.slice(0,2).map(function(b){ return b.t; }).join(" | ");
    return [F("HR-03","Offer comes with conditions","observed",ex,
      "An advertised offer carries limits (card, first order, minimum spend or maximum discount). Cameo Cart never subtracts offers from the price.",
      "This does not prove the offer is misleading. It may still apply to you.")]; }

  /* ================= Layer 1+3+4 · urgency & scarcity ================= */
  function countdownEl(P){
    var el=first(["#deal_expiry_timer",".deal_expiry_timer","[data-deal-expiry]","#lightningDealCountdown",".countdown-timer","[id*='countdown' i]","[class*='countdown' i]"]);
    if(el&&visible(el)) return el;
    var re=/\b\d{1,2}\s*:\s*\d{2}\s*:\s*\d{2}\b|\b\d{1,2}\s*h(?:rs?|ours?)?\s*:?\s*\d{1,2}\s*m(?:ins?|inutes?)?\b/i, urg=/\b(ends?|ending|expires?|left|hurry|deal|offer|sale|remaining|only)\b/i;
    var c=findAll(P,re,90,true).filter(function(x){ var p=x.el.parentElement; return urg.test(x.t)||(p&&urg.test(txt(p).slice(0,200))); });
    return c[0]?c[0].el:null; }
  function secondsOf(t){
    var d=(t.match(/(\d+)\s*d(?:ays?)?\b/i)||[0,0])[1]*86400, m;
    if((m=t.match(/(\d{1,2})\s*:\s*(\d{2})\s*:\s*(\d{2})/))) return d+m[1]*3600+m[2]*60+(+m[3]);
    if((m=t.match(/(\d{1,2})\s*h(?:rs?|ours?)?\s*:?\s*(\d{1,2})\s*m(?:ins?|inutes?)?(?:\s*:?\s*(\d{1,2})\s*s)?/i))) return d+m[1]*3600+m[2]*60+(+(m[3]||0));
    if((m=t.match(/(\d{1,2})\s*:\s*(\d{2})/))) return d+m[1]*60+(+m[2]);
    return null; }
  function dp01(f,prior,P){
    var el=countdownEl(P); if(!el) return {findings:[],snapshot:null};
    var t=txt(el), secs=secondsOf(t); if(secs==null) return {findings:[],snapshot:null};
    var now=Date.now(), snap={text:clip(t,80),seconds:secs,at:now}, out=[], pc=prior&&prior.countdown;
    if(pc&&pc.seconds>0){
      var elapsed=(now-(pc.at||0))/1000, expected=pc.seconds-elapsed, tol=Math.max(30,elapsed*0.05);
      if(elapsed>=45&&secs>expected+tol){
        var fast=elapsed<1800;
        out.push(F("DP-01","Countdown appears to reset",fast?"observed":"history-backed",
          'Earlier: "'+pc.text+'" · '+Math.round(elapsed)+'s later: "'+t+'"',
          fast?"Reloaded "+Math.round(elapsed)+" seconds later, the timer showed more time left instead of less. It restarted."
              :"Enough time passed that this timer should be lower. It is higher instead, so it restarted.",
          "This does not prove the sale is fake. It proves the deadline is not a fixed end time."));
        return {findings:out,snapshot:snap};
      }
      if(expected>0) return {findings:out,snapshot:pc};   /* consistent: keep the older anchor so the next check measures a longer span */
    }
    return {findings:out,snapshot:snap}; }

  function dp02(f,prior,P){
    var more=(findOne(P,/\bonly\s+\d+\s+(left|remaining)|hurry,?\s*only\s+\d+/i,140)||{}).t||"", av=f.availability||"";
    var src=av.indexOf(more)!==-1?av:(more.indexOf(av)!==-1?more:av+" "+more);
    var m=src.match(/only\s+(\d+)\s+(?:left|remaining|units?\s+left|items?\s+left|in stock)|\b(\d+)\s+(?:left in stock|items? left|units? left)|hurry,?\s*only\s+(\d+)/i);
    if(!m) return {findings:[],snapshot:null};
    var n=parseInt(m[1]||m[2]||m[3],10), now=Date.now(), snap={count:n,text:clip(src.trim(),120),at:now}, out=[];
    var hist=(prior&&prior.scarcity)||[];
    var same=hist.filter(function(h){ return h.count===n; });
    if(same.length>=2){
      var oldest=Math.min.apply(null,same.map(function(h){return h.at;}));
      var days=(now-oldest)/86400000;
      if(days>=7) out.push(F("DP-02","Scarcity claim has not changed","history-backed",
        '"'+snap.text+'" — seen '+(same.length+1)+' times over '+Math.round(days)+' days.',
        "The same low stock number has appeared across visits spanning more than a week.",
        "This does not prove the count is false. It proves it did not move while you watched."));
    }
    var last=hist[hist.length-1];
    if(last&&n>last.count&&now-last.at<6*3600000) out.push(F("DP-02","Stock count went up between loads","heuristic",
      '"Only '+last.count+' left" → "'+snap.text+'" within '+Math.max(1,Math.round((now-last.at)/60000))+' min.',
      "A low-stock warning reset upward shortly after it was last seen.",
      "This does not prove the number is invented. Restocks and multiple sellers also raise counts."));
    return {findings:out,snapshot:snap}; }

  /* ================= Layer 1+4 · reference prices ================= */
  function nearPrice(e){ if(!E.priceEl) return true; try{ return Math.abs(e.getBoundingClientRect().top-E.priceEl.getBoundingClientRect().top)<=260; }catch(_){ return true; } }
  function claimedPct(P){
    var el=all([".savingsPercentage","[class*='discount' i]","[class*='saving' i]","[class*='off' i]"]).filter(function(e){ return visible(e)&&!inCarousel(e)&&/\d{1,2}\s*%/.test(txt(e).slice(0,60))&&nearPrice(e); })[0], t=el?txt(el).slice(0,60):"";
    var m=t.match(/(?:^|[^\d.,])(\d{1,2}(?:\.\d+)?)\s*%/);
    if(!m){ var c=E.priceEl?findAll(P,/^[-↓]?\s*\(?\s*\d{1,2}(?:\.\d+)?\s*%\s*(off)?\s*\)?$/i,14,true).filter(function(x){ return !inCarousel(x.el)&&nearPrice(x.el); }):[];
      if(c.length){ var pr=E.priceEl.getBoundingClientRect(); c.sort(function(a,b){ var ra=a.el.getBoundingClientRect(), rb=b.el.getBoundingClientRect();
        return (Math.abs(ra.top-pr.top)+Math.abs(ra.left-pr.left))-(Math.abs(rb.top-pr.top)+Math.abs(rb.left-pr.left)); });
        t=c[0].t; m=t.match(/(?:^|[^\d.,])(\d{1,2}(?:\.\d+)?)\s*%/); } }
    return m?{pct:parseFloat(m[1]),text:t}:null; }
  function dp03(f,prior,P){ var out=[];
    if(!f.was||!f.price||f.was<=f.price) return out;
    var actual=Math.round(((f.was-f.price)/f.was)*100), cl=claimedPct(P);
    if(cl&&Math.abs(cl.pct-(f.was-f.price)/f.was*100)>=2.5) out.push(F("DP-03","Claimed % off does not match the prices","observed",
      'Shows "'+clip(cl.text,30)+'" · '+money(f.was,f.currency)+' → '+money(f.price,f.currency)+' is '+actual+'% off.',
      "The percentage badge and the two prices on the page disagree.",
      "This does not prove intent; rounding or a stale badge can cause it. It proves the badge is not accurate."));
    var seen=((prior&&prior.prices)||[]).map(function(h){return h.price;}).filter(function(n){return typeof n==="number";});
    if(seen.length>=3){ var mx=Math.max.apply(null,seen);
      if(f.was>mx){ out.push(F("DP-03","Reference price higher than any price seen","history-backed",
        'Struck-through: '+money(f.was,f.currency)+' · Highest you recorded: '+money(mx,f.currency)+' · Across '+seen.length+' visits.',
        "The 'was' price is above every price this app recorded on your own visits.",
        "This does not prove the reference price never existed. It covers only your visits.")); return out; } }
    if(actual>=60) out.push(F("DP-03","Very large claimed discount","heuristic",
      'Struck-through '+money(f.was,f.currency)+' → '+money(f.price,f.currency)+' ('+actual+'% off).',
      "A discount this large often uses an inflated reference price. Your own history is too short to check.",
      "This does not prove the discount is fake. Large real discounts exist."));
    else if(seen.length<3) out.push(F("DP-03","Reference price unverified","heuristic",
      'Struck-through: '+money(f.was,f.currency)+' · Your recorded visits: '+seen.length+'.',
      "Not enough of your own observations yet. Visit on other days to build history.",
      "This does not prove anything is wrong. It states the limit of what is known."));
    return out; }

  /* ================= Layer 1+2 · choice architecture ================= */
  function labelOf(b){ var label="";
    try{ if(b.id){ var l=document.querySelector("label[for='"+CSS.escape(b.id)+"']"); if(l) label=txt(l); }
      if(!label&&b.getAttribute("aria-label")) label=b.getAttribute("aria-label");
      if(!label&&b.closest("label")) label=txt(b.closest("label"));
      if(!label&&b.parentElement) label=txt(b.parentElement); }catch(_){}
    return clip(label,200); }
  /* A ticked box is called a pre-selected extra only when all of this holds: it has a readable label of its own; the label
     names a paid service (not a product that has "guard", "protector" or "warranty" in its name); it is not one of the
     products of a "bought together" bundle, a filter, a compare, cart-item or terms box; it isn't free or included; and
     you did not tick it yourself. A box that can't be read is left alone. */
  var SERVICE=/\bwarrant(?:y|ies)\b|\binsurance\b|\bprotection (?:plan|cover|pack|service|scheme)s?\b|\b(?:device|mobile|phone|laptop|purchase|shipping|delivery|order|package|accident(?:al)?|liquid|screen|theft|damage|complete|total) protection\b|\b(?:coverage|cover) plan\b|\b(?:\d+[- ]?(?:years?|yrs?|months?)|accident(?:al)?|damage|theft)\b.{0,20}\bcoverage\b|\badd[- ]on (?:plan|service|cover|pack)\b|\bdonat(?:e|ion)\b|\b(?:add|leave|include)\b.{0,20}\btip\b|\b(?:delivery|driver|rider|courier)(?: partner)? tip\b|\btip (?:your|the|for)\b|\bgift[- ]?wrap(?:ping|ped)?\b|\bcare ?plan\b|\bapplecare\b|\bassurance (?:plan|cover)|\bextended (?:warranty|cover|coverage|care|protection|service)\b|\binstallation (?:plan|service)\b|\bmembership\b/i;
  function namesService(t){ t=String(t||"");
    /* "washing machine with 5 years motor warranty": the warranty describes the product */
    t=t.replace(/(?:\b(?:with|has|having|comes with|includes?|including|incl\.?)|[+|,(])\s*(?:\S+\s+){0,6}?(?:warrant(?:y|ies)|insurance|coverage)\b/ig," ");
    if(!SERVICE.test(t)) return false;
    /* a bare "Warranty: 1 year" is information; it is an extra when it is extended, a plan, or offered to be added */
    if(/\bwarrant(?:y|ies)\b/i.test(t)&&!SERVICE.test(t.replace(/\bwarrant(?:y|ies)\b/ig," "))) return /\b(?:extended|additional|extra|plans?|add|buy|get|protect|upgrade)\b/i.test(t);
    return true; }
  var chosen=typeof WeakSet==="function"?new WeakSet():null;
  try{ document.addEventListener("change",function(e){ if(!e.isTrusted||!chosen) return; var b=(e.composedPath&&e.composedPath()[0])||e.target; if(b&&b.tagName==="INPUT") chosen.add(b); },true); }catch(_){}
  function youChose(b){ return !!(b&&chosen&&chosen.has(b)); }
  var TICKS="input[type='checkbox'],input[type='radio']";
  function ownLabel(b){ var t="";
    try{ if(b.id){ var l=document.querySelector("label[for='"+CSS.escape(b.id)+"']"); if(l) t=txt(l); }
      if(!t&&b.closest("label")) t=txt(b.closest("label"));
      if(!t&&b.getAttribute("aria-label")) t=norm(b.getAttribute("aria-label"));
      if(!t&&b.getAttribute("aria-labelledby")) t=norm(b.getAttribute("aria-labelledby").split(/\s+/).map(function(i){ return txt(document.getElementById(i)); }).join(" "));
      /* the text beside it, when it belongs to this box alone */
      if(!t&&b.parentElement&&b.parentElement.querySelectorAll(TICKS).length===1) t=txt(b.parentElement);
    }catch(_){}
    return t.length>200?"":t; }
  function costBeside(b,label){ var c=amounts(label)[0]; if(c!=null) return c;
    var p=b.parentElement; for(var i=0;p&&i<2;i++,p=p.parentElement){ if(p.querySelectorAll(TICKS).length>1||p.querySelector("h1")) break;
      var t=txt(p); if(t.length>200) break; c=amounts(t)[0]; if(c!=null) return c; }
    return null; }
  var TOGETHER=/^\W*(?:(?:frequently|often|commonly|usually|customers?(?: also)?)\s+(?:bought|buy|purchased)\b.{0,12}\btogether|bought together|buy (?:it|them|this|these) (?:with|together)|buy together|goes well with|pairs? well with|complete (?:the|your) (?:set|look|kit|setup)|bundle (?:and|&) save|combo offers?|(?:add|buy) (?:both|all|selected|\d+ items?)\b.{0,24}|this item\s*:.*)/i;
  /* the areas of the page that sell several products together, one tick box per product */
  function bundleZones(P){ var marks=[], zones=[];
    findAll(P,TOGETHER,90,false).forEach(function(x){ marks.push(x.el); });
    all(["button","input[type='submit']","input[type='button']","[role='button']","[aria-label]"]).forEach(function(e){
      if(TOGETHER.test(norm(e.value||e.getAttribute("aria-label")||""))||(e.tagName==="BUTTON"&&TOGETHER.test(txt(e).slice(0,90)))) marks.push(e); });
    marks.slice(0,60).forEach(function(m){ var z=m;
      for(var i=0;z&&z!==document.body&&i<8;i++,z=z.parentElement){
        if(z.querySelector("h1")||(E.priceEl&&z.contains(E.priceEl))) return;
        var n=z.querySelectorAll(TICKS).length; if(!n) continue;
        if(zones.indexOf(z)===-1) zones.push(z); return; } });
    all(["#sims-fbt","[id*='sims-fbt' i]","[class*='sims-fbt' i]","[id*='boughttogether' i]","[class*='boughttogether' i]","[id*='bought-together' i]","[class*='bought-together' i]","[class*='bought_together' i]"]).forEach(function(z){
      if(!z.querySelector("h1")&&!(E.priceEl&&z.contains(E.priceEl))) zones.push(z); });
    return zones; }
  function tickRow(b,zone){ var r=b; while(r.parentElement&&r.parentElement!==zone&&r.parentElement!==document.body&&r.parentElement.querySelectorAll(TICKS).length===1) r=r.parentElement; return r; }
  function productRow(r){ return !!(r&&r.querySelector("a[href]")&&r.querySelector("img,picture,svg image")); }
  function inBundle(b,zones){
    if(zones.some(function(z){ return z.contains(b)&&(z.querySelectorAll(TICKS).length>1||!!tickRow(b,z).querySelector("img,picture,a[href]")); })) return true;
    /* any wording, any language: a list where every ticked row is a product with its own picture and link */
    var p=b.parentElement; for(var i=0;p&&p!==document.body&&i<8;i++,p=p.parentElement){ var t=p.querySelectorAll(TICKS); if(t.length<2) continue;
      var on=Array.prototype.filter.call(t,function(x){ return x.checked; }); return on.length>1&&on.every(function(x){ return productRow(tickRow(x,p)); }); }
    return false; }
  function dp04(f,P){ var out=[], seen=[], zones=bundleZones(P);
    all(["input[type='checkbox']","input[type='radio']"]).forEach(function(b){
      if(seen.indexOf(b)!==-1) return; seen.push(b);
      if(!b.checked||b.disabled||youChose(b)) return;
      var label=ownLabel(b); if(!label||!namesService(label)) return;
      if(/^\W*(no|none|without|skip|don'?t|decline|not? now)\b/i.test(label)||/\b(?:without|no) (?:an? )?(?:extended |additional )?(?:warranty|insurance|protection|cover(?:age)?|plan|gift ?wrap|tip|donation|membership)\b/i.test(label)) return;
      if(/^\W*(?:(?:de)?select|compare|remove|show|filter|remember)\b/i.test(label)||/\b(?:i|we) (?:\w+ )?(?:agree|accept|have read|consent|understand|confirm)\b|\bterms (?:and|&) conditions\b/i.test(label)) return;
      if(b.closest("nav,[role='navigation'],[class*='filter' i],[id*='filter' i],[class*='facet' i],[id*='refinement' i],[class*='refinement' i]")) return;
      if(inBundle(b,zones)) return;
      var cost=costBeside(b,label)||null;
      if(!cost&&/\b(?:free|included|complimentary|no (?:extra|additional) (?:cost|charge)|at no cost)\b|(?:₹|£|€|\$|Rs\.?)\s*0(?:\.0+)?(?!\d|[.,]\d)/i.test(label)) return;
      out.push(F("DP-04","Extra is pre-selected","observed",clip(label,200),
        (cost?"An optional paid extra":"An optional extra")+" is already ticked. It is added unless you untick it"+(cost?" ("+money(cost,f.currency)+").":". Its price is not shown beside it."),
        "This does not prove the extra is worthless. It proves the default is not neutral.",cost?{trapCost:cost}:null));
    });
    /* Layer 2 · toggle lie: drawn "off" while the real input is on */
    all(["[role='switch']","[role='checkbox']","[class*='toggle' i]","[class*='switch' i]"]).forEach(function(t){
      if(t.tagName==="INPUT"||!visible(t)) return;
      var inp=t.querySelector("input[type='checkbox']")||(t.getAttribute("for")&&document.getElementById(t.getAttribute("for")));
      if(!inp||inp.type!=="checkbox"||t.querySelectorAll("input[type='checkbox']").length>1||inBundle(inp,zones)) return;
      var aria=t.getAttribute("aria-checked"), cls=(t.className&&t.className.baseVal!=null?t.className.baseVal:t.className)||"";
      var looksOff=aria==="false"||(/\b(off|unchecked|inactive|disabled)\b/i.test(cls)&&!/\b(on|checked|active)\b/i.test(cls));
      var looksOn=aria==="true"||/\b(on|checked|active)\b/i.test(cls);
      if((inp.checked&&looksOff)||(!inp.checked&&looksOn&&aria==="true")){
        var lb=labelOf(inp)||txt(t)||"(toggle)";
        out.push(F("DP-04","Toggle looks "+(inp.checked?"off":"on")+" but is "+(inp.checked?"on":"off"),"observed",
          lb+" · drawn: "+(looksOff?"off":"on")+" · real input: "+(inp.checked?"checked":"unchecked"),
          "What the switch shows and what will be submitted disagree.",
          "This does not prove intent; it can be a bug. It proves the screen is not a reliable guide here."));
      }
    });
    return out; }

  function dp06(f,P){ var out=[];
    var cards=all(["[data-component-type='s-search-result']","[data-asin].s-result-item",".s-result-item[data-asin]"]);
    if(cards.length){
      var sp=0,hid=0;
      cards.forEach(function(c){
        var word=/\bsponsored\b/i.test(txt(c));
        var lbl=c.querySelector(".s-sponsored-label-text,[data-component-type='s-sponsored-label-info-icon'],[aria-label*='Sponsored' i]");
        if(word||lbl){ sp++; if(lbl&&!visible(lbl)) hid++; }
      });
      if(sp>0){ var ratio=Math.round(sp/cards.length*100);
        out.push(F("DP-06","Paid placements in results",ratio>=40?"heuristic":"observed",
          sp+" of "+cards.length+" results are marked sponsored ("+ratio+"%).",
          "These positions are bought, not ranked by relevance or price.",
          "This does not prove the products are bad. It proves the ordering is not neutral."));
        if(hid>0) out.push(F("DP-06","Sponsored label not visible","observed",
          hid+" sponsored cards have a label that exists but is not visible.",
          "The disclosure is in the page but is not shown to you.",
          "This does not prove intent. It proves the label is not readable as displayed."));
      }
    }
    /* Layer 2 · any "Sponsored / Ad" label that is tiny or faint */
    var weak=[];
    findAll(P,/^(sponsored|ad|ads|promoted|advertisement|paid)$/i,14,false,true).forEach(function(x){
      var m=measure(x.el); if(!m.visible) return;
      if((m.font&&m.font<10)||(m.contrast&&m.contrast<3)) weak.push('"'+x.t+'" '+(m.font?m.font+"px":"")+(m.contrast?" · contrast "+m.contrast+":1":""));
    });
    if(weak.length) out.push(F("DP-06","Ad label is hard to read","observed",weak.slice(0,4).join(" | "),
      "Paid-placement labels are shown below 10px or under 3:1 contrast, so they blend in with organic results.",
      "This does not prove intent. It proves the disclosure is weak as displayed."));
    return out; }

  function dp07(f,P){ var out=[];
    var checked=first(["#sns-base-price input:checked","#subscribeAndSaveRadioButton input:checked","input[name*='subscribe' i]:checked","#sns-base-price input[checked]"]);
    var block=first(["#sns-base-price","#subscribeAndSave_feature_div","[id*='subscribeAndSave' i]"]);
    if((checked&&!youChose(checked))||(!checked&&block&&/subscribe\s*&\s*save/i.test(txt(block))&&/\bdefault|selected\b/i.test(txt(block))))
      out.push(F("DP-07","Subscription is the default option","observed",
        clip(txt(block)||"Subscribe & Save selected",200),
        "A repeating subscription is pre-selected instead of a one-time purchase.",
        "This does not prove the subscription is bad value. It proves the default favours recurrence."));
    else all(["input[type='radio']:checked"]).forEach(function(r){ if(youChose(r)) return;
      var l=labelOf(r); if(!/subscri|auto[- ]?renew|deliver(?:y)? every|repeat (?:delivery|order)|autoship|membership/i.test(l)) return;
      if(out.some(function(o){ return o.id==="DP-07"; })) return;
      out.push(F("DP-07","Subscription is the default option","observed",l,
        "A repeating purchase is selected by default instead of a one-time purchase.",
        "This does not prove the subscription is bad value. It proves the default favours recurrence."));
    });
    all(["#prime_feature_div","#primeExclusivePricingFeature","[id*='prime' i] .a-size-base","#hero-quick-promo","[class*='membership' i]","[class*='plus-' i]"])
    .forEach(function(el){ var t=txt(el);
      if(!t||t.length>400||!/\b(prime|plus|membership|vip|club|pass)\b/i.test(t)) return;
      if(!/\b(free|trial|join|sign ?up|get|try)\b/i.test(t)) return;
      if(/(?:₹|£|€|\$)\s*\d|\b\d+(?:[.,]\d{2})?\s*(?:\/|per)\s*(?:month|year|mo|yr)/i.test(t)) return;
      if(out.some(function(o){ return o.name==="Membership offered without showing its cost"&&o.evidence===clip(t,260); })) return;
      out.push(F("DP-07",/prime/i.test(t)?"Prime offered without showing its cost":"Membership offered without showing its cost","observed",t,
        "A paid membership sign-up is promoted here with no subscription price beside it.",
        "This does not prove the price is hidden everywhere. It proves it is absent at this prompt."));
    });
    return out; }

  var SHAME=/\b(no thanks?,?\s+i\s+(?:don'?t|do not|prefer not|'?d rather|would rather|am not|'?m not)|i'?ll pay full|i prefer (?:to pay|paying) (?:more|full)|no,?\s+i\s+(?:want|like|prefer) to pay|i'?d rather pay|miss out|don'?t want to save|i hate (?:saving|discounts|deals|free)|i don'?t (?:like|want) (?:free|saving|discounts|deals|the deal)|i'?m (?:ok|okay|fine) (?:paying|with paying) (?:more|full)|no,? i don'?t care about)\b/i;
  function dp08(){ var hits=[];
    all(["button","a","span[role='button']","input[type='submit']","[role='button']"]).forEach(function(n){
      if(!visible(n)) return; var t=txt(n)||(n.value||"");
      if(t&&t.length<160&&SHAME.test(t)&&hits.indexOf(t)===-1) hits.push(t); });
    return hits.length?[F("DP-08","Declining is worded to shame you","observed",hits.slice(0,3).join(" | "),
      "The refuse option is phrased as a personal failing rather than a neutral choice.",
      "This does not prove the offer is bad. It proves the wording pressures the decision.")]:[]; }

  function pairAsym(acc,dec){
    var ra=acc.getBoundingClientRect(), rd=dec.getBoundingClientRect(), aa=ra.width*ra.height, ad=rd.width*rd.height;
    if(ad<=0) return null;
    var sa=style(acc), sd=style(dec), clear=function(c){ var x=rgba(c); return !x||x[3]<0.1; };
    var fa=!clear(sa.backgroundColor), fd=!clear(sd.backgroundColor);
    var ca=contrastOf(acc)||0, cd=contrastOf(dec)||0;
    return {ratio:aa/ad, aa:aa, ad:ad, fillOnlyAccept:fa&&!fd, faintDecline:cd&&cd<3&&ca>=4.5, cd:cd}; }
  function dp09(){
    var A=/\b(accept|agree|yes|continue|add|join|get|start|try|subscribe|allow)\b/i;
    var D=/\b(no thanks|decline|skip|not now|cancel|maybe later|dismiss|close|no|reject)\b/i;
    var nodes=all(["button","a.a-button-text","span[role='button']","input[type='submit']"]).filter(visible);
    var accs=[],decs=[];
    nodes.forEach(function(n){ var t=txt(n)||(n.value||"");
      if(!t||t.length>60) return;
      if(D.test(t)) decs.push({el:n,t:t}); else if(A.test(t)) accs.push({el:n,t:t}); });
    for(var i=0;i<decs.length;i++){
      var dec=decs[i], box=dec.el.parentElement;
      for(var up=0;box&&up<4;up++,box=box.parentElement){
        var acc=accs.filter(function(a){ return box.contains(a.el); })[0];
        if(!acc) continue;
        var a=pairAsym(acc.el,dec.el); if(!a) break;
        if(a.ratio<2&&!a.fillOnlyAccept&&!a.faintDecline) break;
        return [F("DP-09","Choices are not visually equal","heuristic",
          '"'+acc.t+'" ≈ '+Math.round(a.aa)+'px² · "'+dec.t+'" ≈ '+Math.round(a.ad)+'px²'+(a.fillOnlyAccept?" · only the accept button is filled":"")+(a.faintDecline?" · decline text contrast "+a.cd.toFixed(1)+":1":"")+".",
          "One choice is made far more prominent, which nudges the click.",
          "This does not prove manipulation was intended. Visual hierarchy is also normal design.")];
      }
    }
    return []; }

  var CONSENT=/\b(cookies?|consent|gdpr|we use (?:cookies|tracking)|your privacy|personal data|tracking technologies)\b/i;
  var PROMO=/\b(prime|membership|subscribe|sign ?up|newsletter|download (?:the |our )?app|get the app|% off|discount|offer|coupon|deal|join|register|log ?in|sign ?in|spin|win|reward)\b/i;
  function dp10(){ var out=[];
    overlays().forEach(function(o){
      if(out.length>=2||CONSENT.test(o.t.slice(0,600))) return;
      if(!PROMO.test(o.t)) return;
      var pct=Math.round(o.cov*100), prime=/\bprime\b/i.test(o.t)&&/\b(trial|join|sign ?up|free|try|add)\b/i.test(o.t);
      out.push(F("DP-10",prime?"Prime pop-up interrupts the page":"Promotional pop-up covers "+pct+"% of the screen","observed",
        clip(o.t,200)+" · covers "+pct+"% of the visible screen.",
        prime?"A Prime promotion is layered over the page you were reading.":"A promotion is layered over the page you were reading.",
        "This does not prove the offer is worthless. It proves it interrupts your task."));
    });
    return out; }

  function dp11(P){ var hits=[];
    var re=/\b(add|spend|shop for)\s*(?:items? worth\s*)?(?:₹|rs\.?|£|€|\$)?\s*[\d.,]+\s*(?:more|extra)\b/i;
    all(["#deliveryBlock_feature_div","#mir-layout-DELIVERY_BLOCK","#cart-feature-div",".a-alert-content","#freeShippingProgress"])
    .forEach(function(n){ var t=txt(n); if(t&&re.test(t)) hits.push(t); });
    if(!hits.length){ var m=P.text.match(/.{0,80}\b(?:add|spend|shop for)\s*(?:items? worth\s*)?(?:₹|rs\.?|£|€|\$)?\s*[\d.,]+\s*(?:more|extra).{0,80}/i);
      if(m) hits.push(m[0]); }
    return hits.length?[F("DP-11","Nudge to spend more","observed",hits[0],
      "The page asks you to increase your basket to unlock a benefit.",
      "This does not prove the threshold is unfair. It proves the page pushes basket size, not your need.")]:[]; }

  /* ================= v2.9 detectors ================= */
  /* DP-12 · variant price mismatch: selected option's own price vs the headline */
  function dp12(f,P){ var out=[];
    if(!f.price) return out;
    var boxes=all(["#twister","#twister_feature_div","#inline-twister-expander-content-size_name","[id*='variation' i]","[class*='variant' i]","[class*='swatch' i]","[class*='variation' i]","[class*='size-option' i]","[class*='sizes' i]","[class*='pack-size' i]"]);
    var sel=[];
    boxes.forEach(function(b){ all(["[aria-checked='true']","[aria-selected='true']","[aria-pressed='true']",".a-button-selected",".swatchSelect","[class*='selected' i]","[class*='active' i]","input[type='radio']:checked + label"],b)
      .forEach(function(s){ if(sel.indexOf(s)===-1&&visible(s)&&!sel.some(function(x){ return x.contains(s)||s.contains(x); })) sel.push(s); }); });
    var hit=null;
    sel.forEach(function(s){ if(hit) return; var t=txt(s); if(!t||t.length>160) return;
      var a=liveAmounts(s);
      if(a.length&&Math.abs(a[0]-f.price)/f.price>0.01) hit={t:t,p:a[0]}; });
    if(hit) out.push(F("DP-12","Selected option's price differs from the headline","observed",
      'Selected: "'+clip(hit.t,90)+'" ('+money(hit.p,f.currency)+') · Headline: '+money(f.price,f.currency),
      "The option you have selected shows its own price, and the big headline price does not match it.",
      "This does not prove intent; pages can lag a click. It proves the headline is not the price of your selection.",{variantPrice:hit.p}));
    var range=findOne(P,new RegExp("^\\s*(?:from|starting (?:at|from)|as low as)?\\s*"+CUR+NUM+"\\s*[-–—]\\s*"+CUR+NUM+"\\s*$","i"),40)||findOne(P,new RegExp("^\\s*(?:from|starting (?:at|from)|as low as)\\s*"+CUR+NUM,"i"),40);
    if(range&&sel.length) out.push(F("DP-12","Headline shows a starting price","heuristic",range.t,
      "The headline is a 'from' price or a range while an option is already selected, so the price shown may be the cheapest option's.",
      "This does not prove you will pay more. Check the price after choosing your exact option."));
    return out; }

  /* DP-13 · bundle / combo math */
  function dp13(f,P){ var out=[];
    var heads=findAll(P,/^(frequently bought together|buy it with|bundle (?:and|&) save|combo offers?|buy together|bought together|complete the set|bundle deals?)\b/i,60,true);
    var done=[];
    heads.slice(0,3).forEach(function(h){
      var box=h.el, i=0;
      while(box.parentElement&&i<6){ box=box.parentElement; i++; if(amounts(txt(box)).length>=3) break; }
      if(done.indexOf(box)!==-1) return; done.push(box);
      var t=txt(box); if(t.length>4000) return;
      var tm=t.match(rx("(?:total price|bundle price|combo price|price for (?:all|both)|buy (?:all|both)(?: \\d+)?(?: for)?|add (?:all|both) (?:\\d+ )?to cart)\\s*:?\\s*CURNUM"));
      if(!tm) return;
      var total=parsePrice(tm[1]), items=[];
      all(["span","div","p","li","td"],box).forEach(function(e){ if(e.childElementCount>2) return; var et=txt(e);
        if(et.length>30||!rx("^\\s*CURNUM\\s*$").test(et)||struck(e)) return;
        var pt=e.parentElement?txt(e.parentElement):""; if(pt.length<=60&&rx("total|bundle price|combo price|buy (all|both)").test(pt)) return;
        var n=parsePrice(et); if(n&&n!==total) items.push(n); });
      var uniq=[]; items.forEach(function(n,ix){ if(ix===0||n!==items[ix-1]) uniq.push(n); });
      if(uniq.length<2) return;
      var sum=uniq.reduce(function(a,b){return a+b;},0);
      var claims=/\bsave|saving|off\b/i.test(t);
      if(total>sum+0.5) out.push(F("DP-13","Bundle costs more than its items","observed",
        "Items: "+uniq.map(function(n){return money(n,f.currency);}).join(" + ")+" = "+money(sum,f.currency)+" · Bundle total: "+money(total,f.currency),
        "Buying the set costs more than the individual prices shown beside it.",
        "This does not prove intent; item prices may update separately. It proves the numbers shown disagree."));
      else if(claims&&total>=sum-0.5) out.push(F("DP-13","Bundle claims a saving the prices don't show","observed",
        "Items: "+money(sum,f.currency)+" in total · Bundle: "+money(total,f.currency)+" · text mentions a saving.",
        "The bundle is presented as a saving, but it costs the same as the items bought separately.",
        "This does not prove the items are bad value. It proves the saving claim is not supported by these numbers."));
    });
    return out; }

  /* DP-14 · unit-price opacity */
  function dp14(f,P){
    var q=f.qty; if(!q||!f.price) return [];
    if(durable(f.title,f.url)) return [];   /* a weight or capacity of a device, not a quantity: no unit price is expected */
    if(q.base==="count"&&q.qty<2) return [];
    var shown=rx("CUR[\\d.,]+\\s*(?:\\/|per)\\s*(?:\\d+\\s*)?(?:kg|g|gm|100\\s*g|l|ltr|litre|ml|100\\s*ml|count|unit|piece|pc|item|ea|each|sheet|wash|load|oz|lb|tablet|capsule)\\b|price per (?:unit|kg|litre|100)|unit price","i").test(P.text);
    if(shown) return [];
    var u=unitLabel(q,f.price);
    return [F("DP-14","No unit price shown","observed",
      (f.title?clip(f.title,90)+" · ":"")+money(f.price,f.currency)+" for "+(q.base==="count"?q.qty+" units":(q.qty>=1000?(q.qty/1000)+(q.base==="g"?" kg":" L"):q.qty+(q.base==="g"?" g":" ml")))+
        (u?" ≈ "+money(Math.round(u.per*100)/100,f.currency)+" "+u.unit+" (worked out by Cameo Cart)":""),
      "The pack size is stated but the page shows no price per kg, litre or unit, which makes comparing pack sizes harder.",
      "This does not prove the price is high. It proves comparison is left to you.",u?{unitPrice:u.per,unitLabel:u.unit}:null)]; }

  /* DP-15 · urgency wording, looping urgency bars, endless "limited time" */
  var URG=/\b(limited[- ]time(?: deal| offer)?|flash sale|today only|last chance|ends (?:soon|today|tonight)|(?<!\b(?:in a|in|no|a) )hurry|selling fast|almost gone|lightning deal|deal of the day|exclusive deal|while stocks? last|don'?t miss out)\b/i;
  var ACT=/\b\d[\d,]*\+?\s+(?:people|others|shoppers|users|customers)\s+(?:are\s+)?(?:viewing|looking at|watching|have (?:this|it) in (?:their )?(?:cart|basket|bag))|\bin\s+\d+\s+(?:carts|baskets|bags)\b|\bbought\s+\d[\d,]*\+?\s+times\s+(?:today|in the last)|\b\d[\d,]*\+?\s+(?:sold|bought|orders?)\s+in (?:the )?(?:last|past)\s+\d*\s*(?:hours?|minutes?)/i;
  function dp15(f,prior,P){ var out=[], now=Date.now(), snap=null;
    var u=P.text.match(new RegExp(URG.source,"gi"))||[], a=P.text.match(new RegExp(ACT.source,"gi"))||[];
    var uniq=function(l){ var s={}; return l.filter(function(x){ var k=x.toLowerCase(); if(s[k]) return false; s[k]=1; return true; }); };
    u=uniq(u); a=uniq(a);
    if(u.length||a.length) out.push(F("DP-15","Urgency or activity claims on the page","heuristic",
      uniq(u.concat(a)).slice(0,5).map(function(x){ return '"'+x+'"'; }).join(" · "),
      "Time pressure or activity counts ('people viewing') push a quick decision. The app cannot check them from the page.",
      "This does not prove the claims are false. It flags pressure the page applies."));
    if(!u.length&&f.isProduct) snap="clear";
    if(u.length){
      var pu=prior&&prior.urgency;
      snap={firstSeen:pu&&pu.firstSeen?pu.firstSeen:now,lastSeen:now,text:clip(u[0],60)};
      var days=(now-snap.firstSeen)/86400000;
      if(pu&&days>=14) out.push(F("DP-15","'Limited time' deal running for weeks","history-backed",
        '"'+pu.text+'" first seen '+new Date(pu.firstSeen).toLocaleDateString()+' · still shown '+Math.round(days)+' days later.',
        "The deal is presented as time-limited, but you have seen it on this item for "+Math.round(days)+" days.",
        "This does not prove the price is bad. It proves the time limit has not held while you watched."));
    }
    all(["[role='progressbar']","progress","meter","[class*='progress' i]","[class*='claimed' i]","[class*='stock-bar' i]","[class*='meter' i]"]).forEach(function(b){
      if(out.some(function(o){ return o.name==="Urgency bar animates on a loop"; })||!visible(b)) return;
      var loop=[b].concat(Array.prototype.slice.call(b.querySelectorAll("*"),0,8)).some(function(e){ var s=style(e);
        return s&&s.animationName&&s.animationName!=="none"&&/infinite/.test(s.animationIterationCount||""); });
      if(!loop) return;
      var ctx=txt(b.parentElement||b).slice(0,200);
      if(!/claimed|sold|left|stock|hurry|selling|deal|ends/i.test(ctx)) return;
      out.push(F("DP-15","Urgency bar animates on a loop","observed",clip(ctx,140)+" · CSS animation repeats forever",
        "A stock or 'claimed' bar keeps animating on a loop, so its movement says nothing about real sales.",
        "This does not prove the percentage shown is false. It proves the motion is decoration, not live data."));
    });
    return {findings:out,snapshot:snap}; }

  /* DP-16 · social proof: incentivised reviews, missing breakdown, badges, gating, clusters, velocity */
  function dp16(f,prior,P){ var out=[], now=Date.now();
    var inc=P.all.match(/vine customer review|received (?:this|the) (?:product|item) (?:for )?free|free product in exchange|in exchange for (?:an? )?(?:honest |unbiased )?review|sponsored review|incentivi[sz]ed review|early reviewer (?:program|rewards)/gi)||[];
    if(inc.length) out.push(F("DP-16","Some reviews are incentivised","observed",
      inc.length+' review label(s) such as "'+inc[0]+'" on this page.',
      "Some reviews were written in exchange for a free product or reward, which tends to lift ratings.",
      "This does not prove those reviews are false. It proves they are not independent purchases."));
    if(f.rating&&f.reviews&&f.reviews>=5){
      var hist=first(["#histogramTable",".histogram","[class*='histogram' i]","[class*='rating-breakdown' i]","[class*='ratingsDistribution' i]","[aria-label*='5 stars' i]"])
        ||/\b5\s*(?:star|★)[^%]{0,30}\d{1,3}\s*%|\b5\s*★\s*[\d,]+/i.test(P.text);
      if(!hist) out.push(F("DP-16","Rating shown without a breakdown","heuristic",
        f.rating+"★ from "+f.reviews.toLocaleString()+" ratings · no star distribution found on this page.",
        "An average hides whether ratings are polarised or padded with 5★.",
        "This does not prove the rating is wrong. The breakdown may sit on another page."));
    }
    var badge=findAll(P,/^(?:#1\s*)?(best ?seller|amazon'?s choice|top rated|most loved|bestselling|trending|editor'?s choice|#1 choice|customer favou?rite)$/i,26,true).filter(function(x){ return !inCarousel(x.el); })[0];
    if(badge){ var near=badge.el.parentElement?txt(badge.el.parentElement):""; if(!/\bin\s+[A-Z&a-z]/.test(near.replace(badge.t,"")))
      out.push(F("DP-16","Badge without stated criteria","heuristic",'"'+badge.t+'"',
        "A ranking badge is shown without saying which category, period or rule earned it.",
        "This does not prove the badge is unearned. It proves the criteria are not on the page.")); }
    var ext=all(["a[href*='trustpilot.com']","a[href*='g.page']","a[href*='google.com/maps']","a[href*='search.google.com/local/writereview']","a[href*='yelp.']","a[href*='sitejabber']"]);
    if(ext.length){ var gated=ext.some(function(a){ var box=a.closest("div,section,form")||document.body;
        return all(["a[href*='feedback' i]","a[href*='contact' i]","a[href*='support' i]","form"],box).some(function(x){ return x!==a; })&&/★|star|rate|rating/i.test(txt(box)); });
      if(gated) out.push(F("DP-16","Ratings may be routed by score","heuristic",
        "A public review-site link and a private feedback route sit in the same rating prompt.",
        "Review gating sends happy customers to public reviews and unhappy ones to a private form.",
        "This does not prove routing depends on the score. It proves both routes are offered side by side.")); }
    var dates=[], dre=/(?:reviewed[^.\n]{0,40}?\bon|posted on|\bon)\s+(\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9},?\s+\d{4}|[A-Za-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})/gi, dm;
    var rtext=txt(first(["#cm-cr-dp-review-list","#customer-reviews_feature_div","[id*='review' i]","[class*='review' i]"])||document.body);
    while((dm=dre.exec(rtext))&&dates.length<200){ var dt=dateOf(dm[1]); if(dt) dates.push(dt); }
    if(dates.length>=10){ var c={}; dates.forEach(function(d){ c[d]=(c[d]||0)+1; });
      var top=Object.keys(c).sort(function(a,b){return c[b]-c[a];})[0];
      if(c[top]/dates.length>=0.4) out.push(F("DP-16","Reviews cluster on one date","heuristic",
        c[top]+" of "+dates.length+" visible reviews are dated "+new Date(+top).toLocaleDateString()+".",
        "A large share of reviews landing on one day can indicate a review drive.",
        "This does not prove the reviews are fake. Launches and promotions also cluster reviews.")); }
    var rs=null;
    if(f.reviews){ rs={count:f.reviews,at:now};
      var past=((prior&&prior.reviewHist)||[]).filter(function(h){ return now-h.at<=3*86400000&&now-h.at>=3600000; })[0];
      if(past&&f.reviews-past.count>=Math.max(50,past.count*0.3)) out.push(F("DP-16","Review count jumped","heuristic",
        past.count.toLocaleString()+" → "+f.reviews.toLocaleString()+" ratings in "+Math.max(1,Math.round((now-past.at)/3600000))+" h (your own visits).",
        "Ratings grew far faster than usual between your visits.",
        "This does not prove the ratings are fake. Listing merges and sales spikes also do this.")); }
    return {findings:out,snapshot:rs}; }

  /* DP-17 · trials & renewals */
  function dp17(f,P){ var out=[];
    var blocks=findAll(P,/\bfree trial|\b\d+[- ](?:day|week|month)s?\s+(?:free\s+)?trial|trial period|first (?:month|year) free|try (?:it )?(?:for )?free\b/i,600,true);
    var seen={};
    blocks.slice(0,6).forEach(function(b){
      var box=b.el.parentElement&&b.el.parentElement!==document.body&&txt(b.el.parentElement).length<1200?b.el.parentElement:b.el, t=txt(box);
      if(seen[t]) return; seen[t]=1;
      var price=new RegExp(CUR+"[\\d.,]+\\s*(?:\\/\\s*|per\\s+|a\\s+|each\\s+)?(?:mo|month|yr|year|week|wk)\\b|"+CUR+"[\\d.,]+\\s*(?:monthly|annually|yearly)|(?:then|after(?: that)?|renews? at)\\s*"+CUR+"[\\d.,]+","i").test(t);
      var renew=/\brenews?|after (?:the|your) (?:free )?trial|auto[- ]?(?:renew|pay|debit)|billed|charged|recurring/i.test(t);
      var cancel=/cancel (?:anytime )?(?:from|in|via|by|at|online|through|under)|how to cancel|cancel in (?:settings|your account)|manage (?:your )?subscription/i.test(t);
      if(!price) out.push(F("DP-17","Free trial without the price that follows","observed",clip(t,180),
        "A trial is offered, but the price you pay after it ends is not stated next to it.",
        "This does not prove the price is hidden everywhere. It proves it is absent at this offer."));
      else if(!renew) out.push(F("DP-17","Trial does not say it renews","heuristic",clip(t,180),
        "The trial states a price but not that it will renew automatically, or when.",
        "This does not prove it auto-renews. It proves the renewal terms are not beside the offer."));
      if(/cancel anytime/i.test(t)&&!cancel) out.push(F("DP-17","'Cancel anytime' without saying how","heuristic",clip(t,180),
        "Cancelling is promised as easy, but no cancellation method is given.",
        "This does not prove cancelling is hard. It proves the method is not on this page."));
      var tl=t.match(/(\d+)[- ](day|week|month)s?\s+(?:free\s+)?trial/i), ch=t.match(/(?:charged|billed|renews?|debited)\s+on\s+([^.;]{6,30})/i);
      if(tl&&ch){ var days=parseInt(tl[1],10)*(/week/i.test(tl[2])?7:/month/i.test(tl[2])?28:1), when=dateOf(ch[1]);
        if(when&&when<Date.now()+(days-1)*86400000) out.push(F("DP-17","First charge falls inside the trial","observed",
          tl[0]+" · "+ch[0],"The billing date shown is earlier than the trial length implies.",
          "This does not prove you will be charged early. Time zones or wording may explain it. Check before signing up.")); }
    });
    var fo=P.text.match(/(\d{1,2})\s*%\s*(?:off|discount|saving)\s*(?:on\s+)?(?:your\s+)?first\s+(?:order|delivery|subscription|month|box)[^.]{0,60}/i);
    if(fo) out.push(F("DP-17","Subscription discount is first-order only","observed",fo[0],
      "The advertised subscription saving applies to the first order; later deliveries cost more.",
      "This does not prove the subscription is bad value. Compare the renewal price, not the first one."));
    return out; }

  /* DP-18 · consent asymmetry, cookie walls, trick questions, misleading buttons */
  function dp18(P){ var out=[];
    var cons=overlays().filter(function(o){ return CONSENT.test(o.t.slice(0,800)); })[0];
    if(cons){
      var btns=all(["button","a","[role='button']","input[type='submit']","input[type='button']"],cons.el).filter(visible);
      var bt=function(re){ return btns.filter(function(b){ var t=txt(b)||b.value||""; return t.length<40&&re.test(t); })[0]||null; };
      var acc=bt(/\b(accept|agree|allow|got it|ok(?:ay)?|i understand|continue)\b/i), rej=bt(/\b(reject|decline|refuse|deny|disagree|necessary only|only necessary|essential only|only essential|no,? thanks)\b/i),
          man=bt(/\b(manage|settings|preferences|customi[sz]e|options|more choices|choose)\b/i);
      if(acc&&!rej) out.push(F("DP-18","No reject button on the first screen","observed",
        '"'+(txt(acc)||acc.value)+'"'+(man?' and "'+txt(man)+'"':"")+" — no reject option at this step.",
        "Accepting takes one click; rejecting needs at least one extra step"+(man?" through '"+txt(man)+"'":"")+".",
        "This does not prove rejecting is impossible. It proves the two choices take unequal effort."));
      if(acc&&rej){ var a=pairAsym(acc,rej);
        if(a&&(a.ratio>=2||a.fillOnlyAccept||a.faintDecline)) out.push(F("DP-18","Accept and reject are not equal","heuristic",
          '"'+txt(acc)+'" ≈ '+Math.round(a.aa)+'px² · "'+txt(rej)+'" ≈ '+Math.round(a.ad)+'px²'+(a.fillOnlyAccept?" · only accept is filled":"")+(a.faintDecline?" · reject contrast "+a.cd.toFixed(1)+":1":""),
          "Accept is drawn far more prominently than reject.",
          "This does not prove intent. It proves the visual weight is unequal.")); }
      var pre=all(["input[type='checkbox']"],cons.el).filter(function(c){ return c.checked&&!c.disabled&&/marketing|advertis|personali[sz]|analytics|targeting|performance|social media|third[- ]party|profil/i.test(labelOf(c)); });
      if(pre.length) out.push(F("DP-18","Consent categories are pre-ticked","observed",
        pre.slice(0,4).map(labelOf).join(" | "),
        "Optional tracking categories are already switched on before you choose.",
        "This does not prove data is misused. It proves the default is not opt-in."));
      var locked=false; try{ locked=/hidden|clip/.test(style(document.body).overflow+" "+style(document.documentElement).overflow); }catch(_){}
      if(cons.cov>=0.5||locked) out.push(F("DP-18","Content blocked until you respond to cookies","observed",
        "Consent layer covers "+Math.round(cons.cov*100)+"% of the screen"+(locked?" · page scrolling is locked":"")+".",
        "The page cannot be used until you make a cookie choice.",
        "This does not prove which choice is recorded. It proves the page withholds content until you answer."));
    }
    var tricks=[];
    all(["input[type='checkbox']"]).forEach(function(c){ var l=labelOf(c); if(!l||l.length>300) return;
      var n=(l.match(/\b(not|don'?t|do not|no|never|uncheck|untick|opt[- ]out|unsubscribe|without)\b/gi)||[]).length;
      if(n>=2&&/email|offer|update|newsletter|marketing|partner|contact|sms|message/i.test(l)) tricks.push(l); });
    if(tricks.length) out.push(F("DP-18","Opt-out wording uses double negatives","heuristic",tricks[0],
      "The checkbox text stacks negatives, so it is hard to tell what ticking it does.",
      "This does not prove you will be signed up. It proves the wording invites a mistake."));
    var mis=[];
    all(["button","input[type='submit']","[role='button']","a.a-button-text"]).filter(visible).forEach(function(b){
      var t=txt(b)||b.value||""; if(!/^(continue|next|agree|ok|proceed|confirm|place (?:your )?order|buy now|pay now)$/i.test(t)) return;
      var box=b.closest("form,section,div"), bt=box?txt(box).slice(0,900):"";
      var m=bt.match(/by (?:clicking|continuing|tapping|proceeding|placing)[^.]{0,120}\b(subscri\w*|member\w*|newsletter|marketing|auto[- ]?renew\w*|recurring|trial|promotional|prime|plus)\b[^.]{0,60}/i);
      if(m&&mis.indexOf(m[0])===-1) mis.push('"'+t+'" — '+m[0]); });
    if(mis.length) out.push(F("DP-18","Button also signs you up for something","observed",mis[0],
      "A generic button label hides that pressing it also agrees to a subscription, membership or marketing.",
      "This does not prove the sign-up is costly. It proves the button label does not say what it does."));
    return out; }

  /* DP-19 · fake close, nagging, exit-intent, app & login walls, back-button spam */
  function dp19(P,live){ var out=[]; live=live||{};
    var ov=overlays();
    ov.forEach(function(o){
      all(["a[href]"],o.el).forEach(function(a){
        var t=(txt(a)||"")+" "+(a.getAttribute("aria-label")||"")+" "+(a.getAttribute("title")||"");
        if(!/^\s*(×|✕|✖|x|close|dismiss|no thanks)\s*$/i.test(txt(a)||"")&&!/\b(close|dismiss)\b/i.test(a.getAttribute("aria-label")||"")) return;
        var h=a.getAttribute("href")||""; if(!h||/^(#|javascript:)/i.test(h)) return;
        try{ var u=new URL(a.href); if(u.pathname===location.pathname&&u.search===location.search) return; }catch(_){ return; }
        if(!out.some(function(x){ return x.name==="Close button is a link to another page"; }))
          out.push(F("DP-19","Close button is a link to another page","observed",norm(t)+" → "+clip(a.href,90),
            "The control that looks like it closes the pop-up actually navigates somewhere else.",
            "This does not prove where you would end up is harmful. It proves 'close' does not just close."));
      });
      var pct=Math.round(o.cov*100);
      if(o.cov>=0.4&&/\b(download|get|open (?:in|with)|continue (?:in|on)|use)\s+(?:the |our )?app\b|\bopen in app\b/i.test(o.t))
        out.push(F("DP-19","App prompt blocks the page","observed",clip(o.t,140)+" · covers "+pct+"%",
          "A prompt to install the app covers most of the page.",
          "This does not prove the website is unusable. It proves the prompt stands in the way."));
      if(o.cov>=0.4&&/\b(log ?in|sign ?in|register|sign ?up)\b/i.test(o.t)&&/\bto (?:continue|view|see|access|unlock|shop|check)\b/i.test(o.t))
        out.push(F("DP-19","Login wall over basic information","observed",clip(o.t,140)+" · covers "+pct+"%",
          "You are asked to log in before you can see the page.",
          "This does not prove the information is unavailable. It proves it is gated behind an account."));
    });
    var lp=P.text.match(/\b(?:log ?in|sign ?in|register)\s+to\s+(?:see|view|unlock|get)\s+(?:the\s+)?(?:best\s+|final\s+|our\s+)?(?:price|offers?|discount)[^.]{0,40}/i);
    if(lp) out.push(F("DP-19","Price hidden behind a login","observed",lp[0],
      "Part of the price or offer is only shown after you log in.",
      "This does not prove the logged-in price is better or worse. It proves the public price is incomplete."));
    if(live.modalShows>=2) out.push(F("DP-19","Pop-ups kept appearing","observed",
      live.modalShows+" separate pop-ups appeared after the page loaded"+(live.exitIntent?", including one when the pointer left the page":"")+".",
      "Repeated interruptions push you toward an action you already skipped.",
      "This does not prove the offers are bad. It proves the page interrupts more than once."));
    else if(live.exitIntent) out.push(F("DP-19","Pop-up when leaving the page","observed",
      "A pop-up appeared within 2 s of the pointer moving to leave the window.",
      "Exit-intent pop-ups try to stop you leaving.",
      "This does not prove the offer is bad. It proves it was triggered by leaving."));
    if(live.historyAdded>=2&&!live.userActs) out.push(F("DP-19","Back button history was padded","heuristic",
      live.historyAdded+" history entries were added without any click or key press.",
      "Extra history entries make the Back button stay on the site.",
      "This does not prove intent. Some single-page sites add entries as they load."));
    return out; }

  /* DP-20 · fake system / download buttons */
  function dp20(P){ var out=[];
    var sys=findAll(P,/\b(virus(?:es)? (?:detected|found)|is infected|malware detected|security (?:alert|warning|check required)|system (?:alert|warning|error)|your (?:pc|computer|device|phone|browser) (?:is|has|may be) (?:at risk|infected|damaged|outdated)|battery (?:is )?(?:damaged|critically low)|update (?:your )?(?:flash|browser|player) now)\b/i,200,true);
    if(sys.length) out.push(F("DP-20","Fake system warning","observed",sys[0].t,
      "Text styled as a device or security warning appears inside a shop page. A website cannot scan your device.",
      "This does not prove who placed it (often an ad network). It proves the page shows it."));
    var adbox=/(^|[-_ ])(ad|ads|advert|adslot|banner|promo|sponsor\w*|dfp|gpt)([-_ ]|$)/i;
    var fake=[];
    all(["a[href]","button"]).filter(visible).forEach(function(b){
      var t=txt(b)||""; if(!/^(download|download now|start download|free download|play|play now|watch now|update now|install now|scan now|fix now|clean now|continue to download)$/i.test(t)) return;
      var off=false; try{ off=b.href&&new URL(b.href).hostname.replace(/^www\./,"")!==location.hostname.replace(/^www\./,""); }catch(_){}
      var inAd=false, n=b; for(var i=0;n&&i<6;n=n.parentElement,i++){ var id=(n.id||"")+" "+(typeof n.className==="string"?n.className:""); if(adbox.test(id)){ inAd=true; break; } }
      if(off||inAd) fake.push('"'+t+'"'+(off?" → "+clip(b.href,60):"")+(inAd?" (inside an ad slot)":""));
    });
    if(fake.length) out.push(F("DP-20","Download / play button inside an ad","heuristic",fake.slice(0,3).join(" | "),
      "A generic action button leads off the shop or sits in an ad slot, so it may not do what it says.",
      "This does not prove the link is malicious. It proves the button is not part of the shop's own controls."));
    return out; }

  /* DP-21 · buried or missing disclosures */
  function dp21(f,P){
    if(!f.title&&f.price==null) return [];   /* nothing on it looks like a product */
    if(f.seller&&f.seller.kind==="unclear") return [];   /* no sign this site sells it: it owes no return or warranty terms */
    var ref=E.priceEl?fontPx(E.priceEl):null, rows=[], bad=0;
    /* something that renews is sold here; "industrial" or "subscribe to our newsletter" is not that */
    var SUBS=/\bsubscriptions?\b|\bsubscribe (?:&|and|to) save\b|\bmemberships?\b|\bauto[- ]?renew|\bfree trials?\b|\btrial (?:period|ends|offer|pack)\b|\d+[- ]day trial\b/i;
    /* a "Membership" link in the website's menu says nothing about this product */
    var renews=SUBS.test(P.text)&&P.short.some(function(x){ return !x.other&&SUBS.test(x.t)&&!x.el.closest("nav,header,footer,[role='navigation'],[id*='nav' i],[class*='footer' i],[class*='header' i]"); });
    var cats=[["Returns",/\b(return|replacement|refund|exchange)s?\b.{0,40}\b(policy|days?|window|within|eligible|non[- ]returnable)|\d+\s*days?\s*(?:easy\s*|free\s*)?(?:return|replacement|refund|exchange)|non[- ]returnable|no returns/i,true],
      ["Warranty",/\bwarranty\b|\bguarantee\b/i,/electronic|phone|laptop|tv|headphone|appliance|watch|camera|speaker|earbud|monitor|tablet|refrigerator|washing|mixer|fan|ac\b/i.test((f.title||"")+" "+P.text.slice(0,3000))],
      ["Restocking fee",/restocking fee/i,false],
      ["Cancellation",/\bcancel(?:lation)?\b.{0,40}\b(policy|anytime|within|before|fee|how)/i,renews],
      ["Auto-renew terms",/auto[- ]?renew|renews? (?:automatically|every|each|monthly|annually)|recurring (?:payment|charge|billing)/i,renews]];
    cats.forEach(function(c){
      var name=c[0], re=c[1], needed=c[2];
      var vis=findAll(P,re,300,true)[0], any=vis||findAll(P,re,300,false)[0];
      if(!needed&&(name==="Cancellation"||name==="Auto-renew terms")) return;   /* nothing here renews: a hidden help text about cancelling is no finding */
      if(!any){ if(needed){ rows.push(name+": not found on this page"); bad++; } return; }
      if(name==="Restocking fee"){ rows.push("Restocking fee mentioned: \""+clip(any.t,70)+"\""); bad++; return; }
      if(!vis){ rows.push(name+": in the page but hidden (collapsed or invisible)"); bad++; return; }
      var m=measure(vis.el), small=m.font&&(m.font<11||(ref&&m.font<ref*0.35)), faint=m.contrast&&m.contrast<3;
      if(small||faint){ rows.push(name+": "+(m.font?m.font+"px":"")+(ref?" vs price "+ref+"px":"")+(m.contrast?" · contrast "+m.contrast+":1":"")); bad++; }
    });
    if(!bad) return [];
    return [F("DP-21","Key terms are missing, hidden or in fine print","observed",rows.join(" · "),
      "Return, warranty, cancellation or renewal terms are absent, collapsed, or set much smaller / fainter than the price.",
      "This does not prove the terms are bad. It proves they are harder to see than the price.")]; }

  /* DP-22 · session-state and rapid price differences (your own observations) */
  function ctxKey(c){ c=c||{}; return [c.signedIn===true?"signed-in":c.signedIn===false?"guest":"?",c.member===true?"member":c.member===false?"non-member":"?",c.region||"?"].join(" · "); }
  function dp22(f,prior){ var out=[], now=Date.now();
    if(!f.price) return out;
    var k=ctxKey(f.ctx), hist=((prior&&prior.prices)||[]).filter(function(h){ return typeof h.price==="number"&&h.ctx; });
    var other=hist.filter(function(h){ return h.ctx!==k&&now-h.at<48*3600000&&Math.abs(h.price-f.price)/f.price>0.01; }).pop();
    var blank="? · ? · ?";
    if(other&&k!==blank&&other.ctx!==blank) out.push(F("DP-22","Price differs by sign-in, membership or location","history-backed",
      money(other.price,f.currency)+" as ["+other.ctx+"] · "+money(f.price,f.currency)+" now as ["+k+"] · "+Math.round((now-other.at)/3600000)+" h apart.",
      "The same item showed a different price when your session state was different.",
      "This does not prove personalised pricing; prices also change over time. It proves the price was not the same for both states."));
    var last=hist.filter(function(h){ return h.ctx===k; }).pop();
    if(last&&now-last.at<6*3600000&&now-last.at>20000&&Math.abs(last.price-f.price)/f.price>0.005) out.push(F("DP-22","Price changed between loads","heuristic",
      money(last.price,f.currency)+" → "+money(f.price,f.currency)+" within "+Math.max(1,Math.round((now-last.at)/60000))+" min, same session state.",
      "The price moved between two loads a short time apart.",
      "This does not prove targeting. Sellers and stock change prices often. It proves the price is not stable."));
    return out; }

  /* DP-23 · cancellation friction (page text; audits and reports are added by the sidebar) */
  function dp23(P){
    var m=P.text.match(/[^.]{0,60}\b(?:to cancel,? (?:please |you must |you need to )?(?:call|phone|contact|email|write to|visit|speak)|cancel(?:lation)? (?:is )?(?:only )?(?:possible )?(?:by|via|through) (?:phone|calling|telephone|chat|email|post|mail|writing)|cannot be cancell?ed online|call (?:us )?to cancel)[^.]{0,60}/i);
    return m?[F("DP-23","Cancelling needs a call or message","observed",m[0],
      "The page says cancellation is done by phone, chat or letter rather than online.",
      "This does not prove cancelling is refused. It proves it is harder than signing up.")]:[]; }

  /* DP-24 · basket / cart: extras and fees that appear there (cart pages only) */
  function dp24(P,added){ var out=[], cur=currencyOf(P.text);
    var lines=all(["[data-name='Active Items'] .sc-list-item",".sc-list-item[data-asin]","[class*='cart-item' i]","[class*='cartItem' i]","[class*='line-item' i]","[class*='basket-item' i]","[class*='CartItem' i]"]).filter(visible);
    var extras=lines.map(txt).filter(function(t){ return namesService(t.slice(0,160))||/subscri|membership/i.test(t); });
    if(extras.length) out.push(F("DP-24","Extra in your basket","observed",extras.slice(0,3).map(function(t){ return clip(t,90); }).join(" | "),
      "Your basket contains a protection plan, donation, membership or similar extra.",
      "This does not prove you didn't choose it. Check that you meant to add it."));
    var fees=pageFees(P);
    if(fees.length) out.push(F("DP-24","Fee added at the basket","observed",fees.map(function(x){ return x.text; }).join(" | "),
      "Fees appear at the basket that were not part of the product price.",
      "This does not prove the fee is unfair. It proves the product page price was not the total.",{cost:fees.reduce(function(a,b){return a+b.amount;},0)}));
    if(added&&added.length&&lines.length){
      var asins=lines.map(function(l){ return l.getAttribute("data-asin"); }).filter(Boolean);
      var mine=added.map(function(a){ return a.asin; });
      var strange=asins.filter(function(a){ return mine.indexOf(a)===-1; });
      if(asins.length&&strange.length) out.push(F("DP-24","Basket has items you did not add here recently","heuristic",
        strange.length+" of "+asins.length+" basket lines were not added from this browser in the last 24 h ("+strange.slice(0,3).join(", ")+").",
        "Something may have been added to your basket for you.",
        "This does not prove sneaking. You may have added them earlier, or on another device."));
    }
    return out; }

  /* DP-25 · terms drift (your own observations) */
  function dp25(f,prior){ var out=[], now=Date.now();
    var snap={returnDays:f.returnDays,warrantyMonths:f.warrantyMonths,deliveryFee:f.deliveryFee,fees:(f.fees||[]).map(function(x){return x.label;}).sort().join(","),at:now};
    var prev=((prior&&prior.terms)||[]).slice(-1)[0];
    if(prev&&now-prev.at>3600000){
      var ch=[];
      if(prev.returnDays!=null&&snap.returnDays!=null&&snap.returnDays<prev.returnDays) ch.push("returns "+prev.returnDays+" → "+snap.returnDays+" days");
      if(prev.warrantyMonths!=null&&snap.warrantyMonths!=null&&snap.warrantyMonths<prev.warrantyMonths) ch.push("warranty "+prev.warrantyMonths+" → "+snap.warrantyMonths+" months");
      if(prev.deliveryFee===0&&snap.deliveryFee>0) ch.push("delivery free → "+money(snap.deliveryFee,f.currency));
      var nf=snap.fees.split(",").filter(function(x){ return x&&prev.fees.split(",").indexOf(x)===-1; });
      if(nf.length) ch.push("new: "+nf.join(", "));
      if(ch.length) out.push(F("DP-25","Terms got worse since you last looked","history-backed",
        ch.join(" · ")+" (since "+new Date(prev.at).toLocaleDateString()+")",
        "Compared with your earlier visit, the terms on this item are less favourable.",
        "This does not prove a bait-and-switch. It proves the terms changed while the item stayed listed."));
    }
    var same=prev&&prev.returnDays===snap.returnDays&&prev.warrantyMonths===snap.warrantyMonths&&prev.deliveryFee===snap.deliveryFee&&prev.fees===snap.fees;
    return {findings:out,snapshot:same?null:snap}; }

  /* ================= runners ================= */
  function runAll(prior,opts){
    prior=prior||{}; opts=opts||{};
    var P=indexPage(), facts=readFacts(P), findings=[];
    var next={countdown:prior.countdown||null,scarcity:(prior.scarcity||[]).slice(-9),prices:(prior.prices||[]).slice(-89),
      urgency:prior.urgency||null,reviewHist:(prior.reviewHist||[]).slice(-29),terms:(prior.terms||[]).slice(-9)};
    function safe(fn){ try{ return fn()||[]; }catch(e){
      return [F("ERR","A check could not run","heuristic",String((e&&e.message)||e),
        "One detector failed on this page layout. The others still ran.",
        "This does not prove the page is clean.")]; } }
    function snapRun(fn,apply){ try{ var r=fn(); findings=findings.concat(r.findings||[]); if(r.snapshot) apply(r.snapshot); }
      catch(e){ findings=findings.concat(safe(function(){ throw e; })); } }

    /* a comparison or review page is not the seller: only checks on the page's own behaviour apply to it */
    if(facts.seller&&facts.seller.kind==="refers"&&opts.kind!=="cart"){
      findings=findings.concat(safe(dp08),safe(dp09),safe(dp10),safe(function(){ return dp18(P); }),safe(function(){ return dp19(P,opts.live); }),safe(function(){ return dp20(P); }));
      return {facts:facts,findings:findings,next:next,kind:"product"};
    }
    if(opts.kind==="cart"){
      findings=findings.concat(safe(function(){ return dp24(P,opts.added); }),safe(dp08),safe(dp09),
        safe(function(){ return dp11(P); }),safe(function(){ return dp18(P); }),safe(function(){ return dp19(P,opts.live); }),safe(function(){ return dp17(facts,P); }));
      return {facts:facts,findings:findings,next:next,kind:"cart"};
    }
    findings=findings.concat(safe(function(){ return hr02(facts,P); }),safe(function(){ return hr03(facts,P); }));
    snapRun(function(){ return dp01(facts,prior,P); },function(s){ next.countdown=s; });
    snapRun(function(){ return dp02(facts,prior,P); },function(s){ next.scarcity=next.scarcity.concat([s]).slice(-10); });
    findings=findings.concat(safe(function(){ return dp03(facts,prior,P); }),safe(function(){ return dp04(facts,P); }),
      safe(function(){ return dp06(facts,P); }),safe(function(){ return dp07(facts,P); }),safe(dp08),safe(dp09),safe(dp10),
      safe(function(){ return dp11(P); }),safe(function(){ return dp12(facts,P); }),safe(function(){ return dp13(facts,P); }),
      safe(function(){ return dp14(facts,P); }));
    snapRun(function(){ return dp15(facts,prior,P); },function(s){ next.urgency=s==="clear"?null:s; });
    snapRun(function(){ return dp16(facts,prior,P); },function(s){ next.reviewHist=next.reviewHist.concat([s]).slice(-30); });
    findings=findings.concat(safe(function(){ return dp17(facts,P); }),safe(function(){ return dp18(P); }),
      safe(function(){ return dp19(P,opts.live); }),safe(function(){ return dp20(P); }),safe(function(){ return dp21(facts,P); }),
      safe(function(){ return dp22(facts,prior); }),safe(function(){ return dp23(P); }),
      safe(function(){ return dp26(P); }),safe(function(){ return dp27(P); }),safe(dp18b));
    try{ facts.code=codeInfo(); }catch(_){}
    snapRun(function(){ return dp25(facts,prior); },function(s){ next.terms=next.terms.concat([s]).slice(-10); });
    if(facts.price!==null) next.prices=next.prices.concat([{price:facts.price,at:Date.now(),ctx:ctxKey(facts.ctx)}]).slice(-90);
    return {facts:facts,findings:findings,next:next,kind:"product"};
  }

  /* ================= the website check: any page of a website, its code, the basket and the checkout page ================= */
  /* e-mail addresses, phone and card numbers never go into a finding: the checkout page can show yours */
  function scrub(s){ return String(s==null?"":s).replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,"[e-mail]").replace(/\+?\d[\d\s()-]{8,}\d/g,function(x){ return x.replace(/\D/g,"").length>=10?"[number]":x; }); }

  /* what "Inspect" would show you: the website's code beside what it says on screen. See code-reader.js for what counts */
  var POPTOOLS=/(?:hextom|hurrify|beeketing|sales-?pop|salespop|provesrc|useproof|usefomo|nudgify|fera\.ai|trustpulse|wiser(?:notify)?|cartkit|countdown-?timer|countdownmail|ultimatesalesboost|scarcity|urgency|fake-?(?:view|stock|sale))/i;
  function CODER(){ return typeof CameoCode!=="undefined"?CameoCode:null; }
  var inl={key:"",facts:[],n:0,kb:0}, claims={};
  /* the scripts written into the page itself: read again only when some were added */
  function inlineCode(){ var C=CODER(); if(!C) return inl; var l=all(["script:not([src])"]).filter(function(s){ return !/json|template|importmap|speculation/i.test(s.type||"")&&(s.textContent||"").length>20; }), len=l.reduce(function(a,s){ return a+s.textContent.length; },0), key=l.length+":"+len;
    if(key===inl.key) return inl; var facts=[], left=1500000; l.forEach(function(s){ if(left<=0) return; var t=s.textContent.slice(0,left); left-=t.length; C.read(t).forEach(function(f){ if(!facts.some(function(x){ return x.kind===f.kind; })) facts.push(f); }); });
    inl={key:key,facts:facts,n:l.length,kb:Math.round(len/1024)}; return inl; }
  /* script files, read by the background page for tabs a research or a website check opened (see content.js) */
  function fileCode(){ return (typeof window!=="undefined"&&window.__ccCode&&window.__ccCode.files)||[]; }
  function scriptUrls(){ var u=all(["script[src]"]).map(function(s){ return s.src; }); try{ performance.getEntriesByType("resource").forEach(function(e){ if(e.initiatorType==="script"||/\.m?js(?:[?#]|$)/i.test(e.name)) u.push(e.name); }); }catch(_){} return u.filter(function(x,k){ return x&&u.indexOf(x)===k; }); }
  function fact(kind){ var f=inlineCode().facts.filter(function(x){ return x.kind===kind; })[0]; if(f) return {at:f.at,secs:f.secs,where:"in the page's code"};
    var hit=null; fileCode().forEach(function(x){ (x.facts||[]).forEach(function(y){ if(!hit&&y.kind===kind) hit={at:y.at,secs:y.secs,file:true,where:"in its script file “"+clip(x.u.split(/[?#]/)[0].split("/").pop()||x.u,50)+"”"}; }); }); return hit; }
  /* a random number written into an element: is that element the very number in the sentence on the screen? */
  function placed(claim){ var num=(claim.match(/\d[\d,]*/)||[])[0], hit=null; if(!num) return null;
    [{facts:inlineCode().facts}].concat(fileCode()).forEach(function(x){ (x.facts||[]).forEach(function(y){ if(hit||y.kind!=="place") return; var l=[]; try{ l=Array.prototype.slice.call(document.querySelectorAll(y.sel),0,8); }catch(_){}
      if(l.some(function(e){ var t=norm(e.textContent); if(t.length>200||!new RegExp("(?:^|\\D)"+num+"(?:\\D|$)").test(t)) return false; for(var n=e,i=0;n&&i<4&&n!==document.body;n=n.parentElement,i++){ var p=norm(n.textContent); if(p.length>400) return false; if(p.indexOf(norm(claim).slice(0,40))!==-1) return true; } return false; }))
        hit={at:y.at,file:!!x.u,where:x.u?"in its script file “"+clip(x.u.split(/[?#]/)[0].split("/").pop()||x.u,50)+"”":"in the page's code"}; }); }); return hit; }
  /* is there anything on the screen that only the code can explain? (the count, the clock…) */
  function codeWants(){ var C=CODER(); return C?C.pick(scriptUrls(),location.hostname,10):[]; }
  function codeInfo(){ var a=inlineCode(), f=fileCode(); return {scripts:a.n,kb:a.kb,files:f.filter(function(x){ return x.ok; }).length,fkb:f.reduce(function(s,x){ return s+(x.ok?x.kb||0:0); },0),missed:f.filter(function(x){ return !x.ok; }).length,claim:!!(claims.act||claims.few||claims.clock||claims.pop||claims.tool)}; }
  var SOLD=/\b(?:someone|[A-Z][a-z]+(?: [A-Z]\.?)?) (?:in|from) [A-Z][^.\n]{1,40}?\b(?:just |recently )?(?:bought|purchased|ordered)\b|\bjust (?:bought|purchased|ordered) (?:this|a|an|the)\b/;
  function dp26(P){ var out=[], shown=P.text, clock=countdownEl(P), f;
    var act=(shown.match(/\b\d[\d,]*\+?\s+(?:people|others|shoppers|users|customers|visitors)\b[^.\n]{0,60}?\b(?:viewing|looking|watching|bought|buying|ordered|in (?:their )?(?:cart|basket|bag))\b/i)||shown.match(ACT)||[])[0], few=(shown.match(/\bonly\s+\d+\s+(?:left|remaining|items?|units?|pieces?)\b[^.\n]{0,20}/i)||[])[0], pop=(P.all.match(SOLD)||[])[0];
    var tool=scriptUrls().filter(function(u){ return POPTOOLS.test(u); })[0]||null;
    claims={act:act,few:few,clock:!!clock,pop:pop,tool:!!tool};
    /* 1 · the number of viewers or the stock left is a random number */
    [[act,"viewers","Number of people is a random number"],[few,"stock","Low-stock number is a random number"]].forEach(function(z){ if(!z[0]||!(f=fact(z[1])||placed(z[0]))) return;
      out.push(F("DP-26",z[2],"observed","On screen: “"+norm(z[0])+"” · "+f.where+": "+f.at,
        "The website's own code makes this number with a random-number command (Math.random), so it is not a count of real people or stock.","This does not prove who added the code or that it runs for every visitor. It proves the page contains it for such a number.")); });
    /* 2 · the countdown's end is worked out from the moment the page is opened */
    if(clock&&(f=fact("timer"))){ var left=secondsOf(txt(clock)), began=left!=null&&typeof performance!=="undefined"?left+performance.now()/1000-1:null, same=f.secs&&began!=null?Math.abs(began-f.secs)<=5:null;
      /* a big script file can hold more than one timer: the one on the screen has to start from that very length, else it is only a hint. A clock that shows more time than the code gives is another one */
      if(!(f.secs>=30&&left!=null&&left>f.secs+5)) out.push(F("DP-26","Countdown is set when you open the page",f.file&&!same?"heuristic":"observed","On screen: “"+clip(txt(clock),60)+"” · "+f.where+": "+f.at,
        "The code starts a countdown from the moment you open the page, not from a fixed end time. Everyone gets the same “last minutes”.",f.file&&!same?"This does not prove that it is the countdown you see here. The file can hold more than one.":"This does not prove that the offer is still there afterwards. It proves how this countdown is set.")); }
    if(clock&&(f=fact("restart"))) out.push(F("DP-26","Countdown starts again when it reaches zero",f.file?"heuristic":"observed","On screen: “"+clip(txt(clock),60)+"” · "+f.where+": "+f.at,
      "The code sets a countdown back to a fixed length when it runs out, so “the offer ends” does not happen.",f.file?"This does not prove that it is the countdown you see here. The file can hold more than one.":"This does not prove that the price stays the same. It proves the countdown does not end."));
    if(clock&&(f=fact("daily"))){ var sl=secondsOf(txt(clock)), nd=new Date(), mid=(new Date(nd.getFullYear(),nd.getMonth(),nd.getDate()+1)-nd)/1000, fits=sl!=null&&Math.abs(sl-mid)<=120;
      if(fits||(!f.file&&sl==null)) out.push(F("DP-26","Countdown ends at midnight, every day",fits?"observed":"heuristic","On screen: “"+clip(txt(clock),60)+"” · "+f.where+": "+f.at,
        "The code sets the end to the coming midnight, whatever day it is. Tomorrow the same countdown runs again.","This does not prove that the price stays the same. Some countdowns mean “order today for delivery tomorrow”.")); }
    /* “Asha from Pune just bought this”, put together from a list */
    if((f=fact("popup"))) out.push(F("DP-26","“Just bought” messages are put together at random",pop&&!f.file?"observed":"heuristic",(pop?"On screen: “"+clip(pop,70)+"” · ":"")+f.where+": "+f.at,
      "The code picks a name or place from a list with a random number and shows it as a recent purchase.","This does not prove that nobody bought it. It proves the message is not a record of one purchase."));
    if((act||few||clock||pop)&&!out.length&&(f=fact("fake"))) out.push(F("DP-26","The code speaks of made-up visitors, stock or sales","heuristic",f.where+": "+f.at,
      "A name in the website's code says that visitors, stock or sales are fake, simulated or random, and the page shows such numbers.","This does not prove that this part of the code is switched on."));
    /* 3 · a tool made to show sales pop-ups, stock or countdown messages */
    if(tool&&(act||few||clock||pop)) out.push(F("DP-26","Uses a tool for urgency messages","heuristic",clip(tool.split(/[?#]/)[0],140),
      "The page loads a ready-made tool that shows countdowns, stock warnings or “someone just bought” messages.","This does not prove its messages are false. Some of these tools show real orders."));
    /* 4 · an extra already switched on in a form field you can't see */
    var hid=[]; all(["form input[type='hidden']"]).forEach(function(i){ var n=(i.name||i.id||"").toLowerCase(), v=String(i.value||"").toLowerCase();
      if(!/(?:^|[^a-z])(?:insurance|warranty|protection|donation|tip|gift_?wrap|add_?ons?|auto_?renew|newsletter|marketing|membership)(?:$|[^a-z])/.test(n.replace(/([a-z])([A-Z])/g,"$1_$2"))||!/^(?:1|true|yes|on|y|checked|selected|opt_?in)$/.test(v)) return;
      if(hid.indexOf(n+"="+v)===-1) hid.push(n+"="+v); });
    if(hid.length) out.push(F("DP-26","Hidden form field switches an extra on","heuristic",hid.slice(0,3).join(" · "),
      "A form on this page sends an extra (insurance, newsletter, donation…) as “yes” in a field that is not visible on screen.","This does not prove you are charged or signed up. The website may ignore the field or ask you later."));
    return out; }

  /* terms that cost you something, in print that is hard to read; and the way out drawn faint */
  var COSTLY=/\b(?:non[- ]?refundable|no refunds?|no returns?|final sale|not (?:be )?(?:refunded|returnable)|auto[- ]?renew\w*|renews? (?:automatically|every|each|at)|recurring (?:charge|payment|billing)|will be charged|restocking fee|cancellation (?:fee|charge)|processing fee|additional (?:charges|fees)|charges? (?:apply|may apply)|minimum (?:term|contract)|early termination)\b/i;
  function dp27(P){ var out=[], rows=[], ways=[];
    P.short.forEach(function(x){ if(x.t.length<12||x.t.length>320||!COSTLY.test(x.t)||rows.length>=4) return;
      if(x.el.childElementCount&&Array.prototype.some.call(x.el.children,function(c){ return COSTLY.test(txt(c)); })) return;
      var s=style(x.el); if(!s||s.display==="none"||s.visibility==="hidden") return; var r=x.el.getBoundingClientRect(); if(r.width<1||r.height<1) return;
      var c=contrastOf(x.el), f=fontPx(x.el), op=1; for(var n=x.el,i=0;n&&i<4;n=n.parentElement,i++) op*=parseFloat((style(n)||{}).opacity||"1"); 
      if(op<0.05||(c!=null&&c<1.25)) rows.push("“"+clip(x.t,110)+"” — in the page but not visible (same colour as the background or see-through)");
      else if((f&&f<9.5)||(c!=null&&c<2.6)) rows.push("“"+clip(x.t,110)+"” — "+(f?Math.round(f*10)/10+"px":"")+(c?" · contrast "+(Math.round(c*10)/10)+":1":"")); });
    if(rows.length) out.push(F("DP-27","Costly terms are printed so they are hard to read","observed",rows.slice(0,3).join(" | "),
      "Terms about fees, renewal or refunds are shown very small, faint or in the colour of the background.","This does not prove the terms are unfair. It proves they are hard to see as displayed."));
    all(["a","button","[role='button']"]).forEach(function(b){ if(ways.length>=3) return; var t=txt(b); if(!t||t.length>60||!/^(?:cancel (?:my |your )?(?:subscription|membership|plan|trial)|unsubscribe|delete (?:my )?account|opt out|no,? thanks.*|continue without.*|skip(?: this)?(?: offer)?|decline(?: offer)?)$/i.test(t)||!visible(b)) return;
      var c=contrastOf(b), f=fontPx(b); if((c!=null&&c<2.6)||(f&&f<9.5)) ways.push("“"+t+"” "+(f?Math.round(f*10)/10+"px":"")+(c?" · contrast "+(Math.round(c*10)/10)+":1":"")); });
    if(ways.length) out.push(F("DP-27","The way out is hard to see","observed",ways.join(" | "),"The choice to refuse, leave or cancel is drawn much smaller or fainter than readable text.","This does not prove it doesn't work. It proves it is easy to miss."));
    return out; }

  /* marketing or data sharing already ticked in a form (outside the cookie notice, which has its own check) */
  function dp18b(){ var hit=[]; all(["input[type='checkbox']"]).forEach(function(b){ if(!b.checked||b.disabled||youChose(b)||hit.length>=3) return; var l=ownLabel(b); if(!l) return;
      if(!/\b(?:newsletters?|marketing|promotion(?:s|al)?|special offers|offers? (?:and|by|via|from)|(?:email|e-mail|text|sms|whatsapp|call) me\b|(?:news|updates?|deals?|offers?)\b.{0,30}\b(?:by|via|on|through) (?:e-?mail|sms|text|whatsapp|phone)|partners|third part(?:y|ies)|share my)/i.test(l)) return;
      if(/\b(?:don'?t|do not|no\b|opt[- ]?out)/i.test(l)||b.closest("nav,[class*='filter' i],[class*='cookie' i],[id*='cookie' i],[class*='consent' i],[id*='consent' i]")) return; hit.push(l); });
    return hit.length?[F("DP-18","Marketing is already ticked","observed",hit.map(function(x){ return "“"+clip(x,110)+"”"; }).join(" | "),"A box that signs you up for marketing or shares your details is ticked before you touch it.","This does not prove your details are misused. It proves the default is yes.")]:[]; }

  /* the few numbers and sentences of a page that are compared with the website's other pages */
  function signals(P,f){ var s={}, el=countdownEl(P), sec=el?secondsOf(txt(el)):null, m, el2=(typeof performance!=="undefined"&&performance.now?performance.now()/1000:0);
    if(sec>0&&sec<172800) s.timer={at:Date.now(), secs:sec, start:Math.round(sec+el2-1)};
    if((m=P.text.match(/\bonly\s+(\d+)\s+(?:left|remaining|items? left|units? left|in stock)/i))) s.left=+m[1];
    if((m=P.text.match(/\b(\d[\d,]*)\+?\s+(?:people|others|shoppers|users|customers|visitors)\b[^.\n]{0,40}?\b(?:viewing|looking|watching|in (?:their )?(?:cart|basket|bag))/i))) s.viewing=+m[1].replace(/,/g,"");
    if(f){ if(f.isProduct&&f.buyButton){ s.price=f.price; s.was=f.was>f.price?f.was:null; if(f.deliveryFee>0){ s.deliveryFee=f.deliveryFee; s.feeText=clip(f.delivery,60); } } if(f.returnDays!=null) s.returnDays=f.returnDays; }
    m=P.text.match(/[^.!\n|]{0,30}\bfree\s+(?:standard\s+|home\s+)?(?:delivery|shipping)\s+(?:on\s+)?(?:all|every|everything|sitewide|always)\b[^.!\n|]{0,40}/i); if(m&&!/\b(?:over|above|from|minimum|members?|prime|plus)\b|\d/i.test(m[0])) s.freeAll=clip(norm(m[0]),90);
    m=P.text.match(/\b(?:start (?:your |my )?free trial|join (?:prime|plus|now for)|become a member|subscribe (?:&|and) save|(?:renews?|billed) (?:monthly|annually|yearly|automatically))\b[^.\n]{0,40}/i); if(m) s.join=clip(norm(m[0]),80);
    if(/\bcancel(?:l?ing|l?ation)?\b[^.]{0,60}\b(?:membership|subscription|plan|trial|renewal|any ?time)\b|\b(?:membership|subscription|plan|trial)\b[^.]{0,60}\bcancel/i.test(P.text)&&/\b(?:go to|click|tap|select|settings|your account|manage|how to|steps?|by (?:e-?mail|phone)|contact)\b/i.test(P.text)) s.leave=true;
    return s; }

  /* one page of a website. Shop checks run on product pages; the rest, on every page */
  function readSite(){
    var P=indexPage(), f=null, out=[], amazon=/(^|\.)amazon\./i.test(location.hostname);
    function safe(fn){ try{ return fn()||[]; }catch(_){ return []; } }
    try{ f=readFacts(P); }catch(_){}
    var R=RET(), k=R?R.kindOf(location.href):"other", prod=!!(f&&f.isProduct&&(k==="product"||(f.buyButton&&k!=="search"&&k!=="cart"&&buyButtons(P).length<=6)));
    if(prod) out=runAll({}, {kind:"product"}).findings.filter(function(x){ return x.id!=="ERR"; });
    else out=[].concat(safe(function(){ return dp04(f||{},P); }),safe(function(){ return dp06(f||{},P); }),safe(function(){ return dp07(f||{},P); }),safe(dp08),safe(dp09),safe(dp10),safe(function(){ return dp11(P); }),
      safe(function(){ return dp15(f||{},{},P).findings; }),safe(function(){ return dp17(f||{},P); }),safe(function(){ return dp18(P); }),safe(function(){ return dp19(P,{}); }),safe(function(){ return dp20(P); }),safe(function(){ return dp23(P); }));
    if(!prod) out=out.concat(safe(function(){ return dp26(P); }),safe(function(){ return dp27(P); }),safe(dp18b));   /* runAll has done them for a product */
    out.forEach(function(x){ x.evidence=scrub(x.evidence); });
    return {title:clip(norm((f&&prod&&f.title)||document.title),140), product:prod, facts:prod?{title:f.title,price:f.price,currency:f.currency,id:f.asin,fees:f.fees||[],deliveryFee:f.deliveryFee,brand:f.brand,url:f.url}:null,
      sells:!(f&&f.seller&&f.seller.kind==="refers"), findings:out, sig:signals(P,prod?f:{returnDays:f?f.returnDays:null}), amazon:amazon}; }

  /* the lines of a basket: known layouts first, else every "Remove" control and the smallest box around it with a price */
  var REMOVE=/^\W*(?:remove|delete)(?:\s+(?:item|product|this|from (?:cart|basket|bag)))*\W*$/i;
  function nameOfBtn(b){ return norm(b.textContent||b.value||"")||norm(b.getAttribute("aria-label")||b.getAttribute("title")||""); }
  function removers(root){ return all(["button","a","input[type='submit']","input[type='button']","[role='button']","[aria-label]","[title]","span","div"],root||document).filter(function(b){
      if(/^(?:SPAN|DIV)$/.test(b.tagName)&&!b.getAttribute("aria-label")&&!b.getAttribute("title")&&(b.childElementCount||!/pointer/.test((style(b)||{}).cursor||""))) return false;
      var t=nameOfBtn(b), a=norm(b.getAttribute("aria-label")||b.getAttribute("title")||""); return (REMOVE.test(t)||/^(?:remove|delete)\b.{0,120}$/i.test(a)||(/^[×✕✖x]$/i.test(t)&&/remove|delete/i.test((b.className&&b.className.baseVal==null?b.className:"")+" "+(b.name||"")+" "+(b.getAttribute("href")||""))))&&there(b); }); }
  /* the amounts that are a price: standing on their own, not struck out, and not a saving, a delivery charge or an old price.
     A bare "149.00" counts too (some shops draw the currency sign as a picture) */
  var NOT_A_PRICE=/\b(?:save|saved|savings?|off|discount|delivery|shipping|pick\s?up|mrp|m\.r\.p|was|emi|month|coupon|cash\s?back|earn|points|exchange|per|each)\b/i;
  function priceTags(row){ var out=[]; all(["*"],row).forEach(function(e){ if(e.childElementCount>3||e.textContent.length>40||SKIP.test(e.tagName.toUpperCase())) return; var t=priceWords(e,true);
      if(!t||t.length>18||!(rx("^\\s*CURNUM\\s*$").test(t)||/^\d[\d,]*\.\d{2}$/.test(t))||struck(e)||!there(e)) return; var p=e.parentElement, pt=p&&p!==row?txt(p):""; if(pt&&pt.length<=34&&NOT_A_PRICE.test(pt)&&amounts(pt).length<=1) return;   /* "Save ₹9,000", but not "₹89,900 ₹99,900 10% off" */ if(NOT_A_PRICE.test(txt(e))) return;
      var n=parsePrice(t); if(n&&out.indexOf(n)===-1) out.push(n); }); return out; }
  /* from a "Remove" button up to the box of that one product: as far as its price, never as far as a second product */
  function rowBox(b,every){ var n=b, first=null; for(var i=0;i<10&&n.parentElement&&n.parentElement!==document.body;i++){ n=n.parentElement; if(txt(n).length>900) break;
      if((every||[]).some(function(x){ return x!==b&&n.contains(x)&&!(first&&first.contains(x)); })&&first) break; if(!n.querySelector("a[href],img,h2,h3,h4,p,strong")) continue; if(!first&&liveAmounts(n).length) first=n; if(priceTags(n).length) return n; } return first; }
  function lineOf(row){
    var c=all(["a[href]","h2","h3","h4","h5","[class*='title' i]","[class*='name' i]","strong","p","img[alt]"],row).map(function(e){ return norm(e.tagName==="IMG"?e.alt:e.textContent); }).filter(function(t){ return t.length>=4&&t.length<=260&&!REMOVE.test(t)&&/[a-z]{3}/i.test(t)&&!/^(?:save for later|qty|quantity|in stock|edit|change|move to|size|colou?r|sold by|free|price|total|gift)\b/i.test(t)&&amounts(t).length===0; });
    var title=c.sort(function(a,b){ return Math.min(b.length,90)-Math.min(a.length,90); })[0]||clip(txt(row),80), tags=priceTags(row), am=tags.length?tags:liveAmounts(row), q=row.querySelector("input[type='number'],input[name*='qty' i],input[name*='quantity' i],select[name*='qty' i],select[name*='quantity' i],[class*='quantity' i] input,[data-quantity]"), qty=q?parseInt(q.value||q.getAttribute("data-quantity"),10):null;
    if(!(qty>0)){ var m=txt(row).match(/\b(?:qty|quantity)\s*:?\s*(\d{1,2})\b/i); qty=m?+m[1]:1; }
    var a=row.querySelector("a[href*='/dp/'],a[href*='/gp/product/']"), id=row.getAttribute("data-asin")||(a&&(a.getAttribute("href").match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i)||[])[1])||null;
    if(!id&&RET()){ var l=all(["a[href]"],row).filter(function(x){ return RET().kindOf(x.href)==="product"; })[0]; if(l) id=RET().idOf(l.href); }
    return {title:clip(title,160), price:am.length?Math.min.apply(null,am):null, amounts:am.slice(0,6), sure:tags.length>0, qty:qty, id:id, el:row}; }
  function basketRows(){
    var rows=all(["[data-name='Active Items'] .sc-list-item",".sc-list-item[data-asin]"]).filter(there);
    var rm=rows.length?[]:removers(); if(!rows.length) rm.forEach(function(b){ var r=rowBox(b,rm); if(r&&!inCarousel(r)&&!rows.some(function(x){ return x===r||x.contains(r)||r.contains(x); })) rows.push(r); });
    if(!rows.length) rows=all(["[class*='cart-item' i]","[class*='cartItem' i]","[class*='line-item' i]","[class*='basket-item' i]"]).filter(function(r){ return there(r)&&liveAmounts(r).length&&txt(r).length<900; }).filter(function(r,i,l){ return !l.some(function(x){ return x!==r&&x.contains(r); }); });
    return rows; }
  function sumOf(P,re){ var hit=null; P.short.filter(function(x){ return x.t.length<=90&&re.test(x.t); }).sort(function(a,b){ return a.t.length-b.t.length; }).forEach(function(x){ if(hit!=null||!there(x.el)) return; var a=liveAmounts(x.el), n=x.el;
      for(var i=0;!a.length&&i<3&&n.parentElement;i++){ n=n.parentElement; if(txt(n).length>110) break; a=liveAmounts(n); } if(a.length) hit=a[a.length-1]; }); return hit; }
  function readBasket(stage){
    var P=indexPage(), f=[], rows=stage==="checkout"?[]:basketRows(), lines=rows.map(lineOf), t=P.text;
    function safe(fn){ try{ return fn()||[]; }catch(_){ return []; } }
    var pass=all(["input[type='password']"]).some(there), path=location.pathname, email=all(["input[type='email']","input[name*='email' i]","input[autocomplete*='username']"]).some(there);
    var card=all(["input[autocomplete^='cc-']","input[name*='card' i]","input[autocomplete*='street-address']","input[autocomplete*='address-line']","input[name*='address' i]","input[name*='postal' i]"]).some(there);
    var login=!card&&(pass||/\/(?:ap\/)?(?:log-?in|sign-?in|account\/login|auth)\b/i.test(path)||(email&&/\b(?:log ?in|sign ?in)\b[^.]{0,40}\b(?:to continue|to checkout|to place|or (?:sign ?up|register))|enter (?:your )?(?:email|mobile)\b.{0,40}\b(?:to (?:continue|login|log in)|otp)/i.test(t)));
    var cur=currencyOf(t), fees=pageFees(P), facts={price:null,currency:cur,fees:[]};
    if(!login||lines.length) f=f.concat(safe(function(){ return dp24(P,[]); }),safe(function(){ return dp04(facts,P); }),safe(function(){ return dp07(facts,P); }),safe(function(){ return dp11(P); }),safe(function(){ return dp17(facts,P); }));
    f=f.concat(safe(dp08),safe(dp09),safe(dp18b),safe(function(){ return dp18(P); }),safe(function(){ return dp19(P,{}); }),safe(function(){ return dp15({}, {}, P).findings; }),safe(function(){ return dp26(P); }),safe(function(){ return dp27(P); }));
    f=f.filter(function(x){ return x.name!=="Login wall over basic information"; }); f.forEach(function(x){ x.evidence=scrub(x.evidence); });
    var sub=sumOf(P,/^sub-?\s?total\b/i), tot=sumOf(P,/^(?:(?:grand|order|estimated|cart|basket|bag)\s+total|total(?:\s+(?:amount|payable|to pay|price|cost|due))?|amount (?:payable|due|to pay)|to pay)\b(?!\s+(?:savings?|discount|items?))/i), dl=null, dm=P.short.filter(function(x){ return x.t.length<=70&&/^(?:delivery|shipping)(?:\s+(?:charges?|fee|cost))?\b/i.test(x.t)&&there(x.el); }).map(function(x){ var a=liveAmounts(x.el), n=x.el.parentElement; if(!a.length&&n&&txt(n).length<=70) a=liveAmounts(n); return a.length===1?a[0]:/\bfree\b/i.test(x.t)||(n&&txt(n).length<=70&&/\bfree\b/i.test(txt(n)))?0:null; }).filter(function(x){ return x!=null; });
    if(dm.length) dl=dm[0];
    return {stage:login&&!lines.length?"login":stage, lines:lines.map(function(l){ return {title:scrub(l.title),price:l.price,amounts:l.amounts,sure:l.sure,qty:l.qty,id:l.id}; }), empty:!lines.length&&/\b(?:cart|basket|bag)\b.{0,24}\b(?:empty|feels? (?:so )?light|lonely|nothing|no items|no products|0 items)\b|\b(?:empty|no items in|no products in|nothing in|0 items in)\b.{0,16}\b(?:cart|basket|bag)\b|\bmissing cart items\b|\byou have no (?:items|products)\b|\bfeels so light\b/i.test(t),
      subtotal:sub, total:tot, delivery:dl, fees:fees.map(function(x){ return {label:x.label,amount:x.amount}; }), currency:cur, findings:f, guest:/\b(?:(?:continue|check ?out|proceed|order) as (?:a )?guest|guest check ?out)\b/i.test(t), host:location.hostname}; }

  /* ================= third-party price-history pages ================= */
  var HLAB={
    lowest:"(?:all[- ]?time\\s+low(?:est)?|lowest(?:\\s+ever)?(?:\\s+price)?(?:\\s+ever)?|lowest\\s+recorded(?:\\s+price)?|min(?:imum)?\\s+price)",
    highest:"(?:all[- ]?time\\s+high(?:est)?|highest(?:\\s+ever)?(?:\\s+price)?(?:\\s+ever)?|highest\\s+recorded(?:\\s+price)?|max(?:imum)?\\s+price)",
    average:"(?:average(?:\\s+price)?|avg\\.?(?:\\s+price)?|typical\\s+price)",
    current:"(?:current(?:\\s+price)?|today'?s\\s+price|price\\s+now|latest\\s+price)"};
  function readHistory(){
    var P=indexPage(), t=P.text, out={site:location.hostname.replace(/^www\./,""), url:location.href.split("#")[0], at:Date.now()};
    out.title=norm((first(["meta[property='og:title']"])||{}).content)||txt(first(["h1"]))||document.title||null;
    /* 1 · tables with Lowest / Highest / Current / Average columns (camelcamelcamel style) */
    all(["table"]).forEach(function(tb){
      if(out.lowest&&out.highest) return;
      var rows=Array.prototype.slice.call(tb.querySelectorAll("tr")); if(rows.length<2) return;
      var head=Array.prototype.map.call(rows[0].querySelectorAll("th,td"),function(c){ return txt(c).toLowerCase(); }), col={};
      Object.keys(HLAB).forEach(function(k){ var re=new RegExp("^"+HLAB[k],"i"); head.forEach(function(h,i){ if(col[k]==null&&re.test(h)) col[k]=i; }); });
      if(col.lowest==null&&col.highest==null) return;
      for(var r=1;r<rows.length;r++){ var cells=Array.prototype.map.call(rows[r].querySelectorAll("th,td"),txt), any=false;
        Object.keys(col).forEach(function(k){ var n=amounts(cells[col[k]]||"")[0]; if(n&&out[k]==null){ out[k]=n; any=true; if(k==="lowest"){ var dt=dateOf(cells[col[k]]); if(dt) out.lowestAt=dt; } } });
        if(any){ out.currency=currencyOf(cells.join(" ")); out.row=clip(cells[0],40); break; } }
    });
    /* 2 · "Lowest price ₹…" or "₹… lowest" in running text */
    Object.keys(HLAB).forEach(function(k){
      if(out[k]!=null) return;
      var m=t.match(new RegExp(HLAB[k]+"\\s*(?:price)?\\s*(?:[:\\-–]|is|was|of)?\\s*"+CUR+NUM,"i"))||t.match(new RegExp(CUR+NUM+"\\s*(?:\\([^)]{0,24}\\))?\\s*[-–:]?\\s*"+HLAB[k]+"\\b","i"));
      if(m){ out[k]=parsePrice(m[1]); out.currency=out.currency||currencyOf(m[0]);
        if(k==="lowest"){ var dd=t.slice(t.indexOf(m[0]),t.indexOf(m[0])+m[0].length+40).match(/\(?\s*(?:on\s+)?([A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{4})/); if(dd) out.lowestAt=dateOf(dd[1]); } }
    });
    /* 3 · a label in its own element with the amount beside it */
    Object.keys(HLAB).forEach(function(k){
      if(out[k]!=null) return;
      var re=new RegExp("^"+HLAB[k]+"\\s*:?$","i");
      var lab=P.short.filter(function(x){ return x.t.length<=32&&re.test(x.t); })[0]; if(!lab) return;
      var near=[lab.el.nextElementSibling,lab.el.parentElement].filter(Boolean);
      for(var i=0;i<near.length;i++){ var n=amounts(txt(near[i]).replace(lab.t,""))[0]; if(n){ out[k]=n; out.currency=out.currency||currencyOf(txt(near[i])); break; } }
    });
    var src=(out.title||"")+" "+location.href+" "+(out.row||"")+" "+t.slice(0,600);
    out.store=/camelcamelcamel/i.test(location.hostname)?"amazon":(src.match(/\b(amazon|flipkart|croma|reliance\s?digital|vijay\s?sales|tata\s?cliq|myntra)\b/i)||[])[1]||null;
    if(out.store) out.store=out.store.toLowerCase().replace(/\s/g,"");
    out.currency=out.currency||currencyOf(t.slice(0,4000))||(/\.in$|pricehistory\.app|pricebefore|buyhatke|smartprix/.test(location.hostname)?"INR":null);
    out.ok=!!(out.lowest||out.highest||out.average);
    if(out.lowest&&out.highest&&out.lowest>out.highest){ out.ok=false; out.why="Lowest is above highest; the page was not read reliably."; }
    if(!out.ok&&!out.why) out.why="No lowest / highest / average price found on this page.";
    return out; }

  /* the storage key for the page you are on: host + product id (Amazon ASIN, Flipkart pid, …) */
  function keyHere(){
    var host=location.hostname, m=location.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i), id=null;
    if(m) id=m[1].toUpperCase(); else if(typeof CameoRetailers!=="undefined"&&!/(^|\.)amazon\./i.test(host)) id=CameoRetailers.idOf(location.href);
    return id?host+":"+id:location.href.split("#")[0].split("?")[0]; }

  return {runAll:runAll,readSite:readSite,codeWants:codeWants,codeInfo:codeInfo,codeFindings:function(){ return dp26(indexPage()); },readBasket:readBasket,basketRows:basketRows,priceTags:priceTags,lineOf:lineOf,removers:removers,nameOfBtn:nameOfBtn,scrub:scrub,there:there,visible:visible,inCarousel:inCarousel,buyButtons:function(){ var P=indexPage(); return buyButtons(P).concat(plainBuy(P)).filter(function(b,i,a){ return a.indexOf(b)===i&&!inRows(P,b)&&!leadsAway(b); }); },readFacts:function(){ return readFacts(indexPage()); },readHistory:readHistory,gate:gate,overlays:overlays,keyHere:keyHere,parsePrice:parsePrice,
    currencyOf:currencyOf,money:money,parseQty:parseQty,unitLabel:unitLabel,parseDelivery:parseDelivery,noDelivery:noDelivery,aboutElse:aboutElse,inOther:inOther,ctxKey:ctxKey,durable:durable,DURABLE:DURABLE,memKit:memKit,isMemory:isMemory};
})();
if (typeof module!=="undefined"&&module.exports) module.exports=CameoDetectors;
