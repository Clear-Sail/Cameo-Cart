/* Cameo Cart — analysis.js v3.8.0. Pure functions: groups listings, checks reviews and discounts,
   works out a genuine price from product-page inspections, and picks a deal.
   Unit price = genuine price ÷ the quantity the title (or your quote) states, shown per kg, per L or per piece.
   When pack sizes differ, listings are ranked by unit price; a listing with no stated pack size is never guessed.
   Genuine price = price on the product page + delivery + fees the page states. Unknown parts are listed,
   never counted as zero. Offers and coupons are never subtracted. Findings never remove a listing:
   they are evidence shown beside it, and only break near-ties. */
var CameoAnalysis = (function () {
  "use strict";
  var NOISE = /^(with|for|and|the|new|latest|pack|of|in|by|from|inch|black|white|blue|grey|gray|silver|red|green|gold|pink|color|colour|edition|buy|online|india)$/;
  /* accessories and parts of any product (a case, a cover, a refill)… */
  var ACC=/^(case|cases|cover|covers|pouch|pouches|sleeve|sleeves|protector|protectors|tempered|screenguard|screenguards|replacement|spare|spares|refill|refills|dummy|decal|decals|sticker|stickers|lanyard|keychain|wallet)$/;
  /* …and, when the product is electronics, chargers, cables, straps, stands… */
  var ACC_TECH=/^(charger|chargers|cable|cables|adapter|adapters|adaptor|adaptors|stand|stands|holder|holders|mount|mounts|strap|straps|skin|skins|guard|guards|stylus|dock|docks|kickstand|bumper|bumpers|armor|armour|wrap|wraps|grip|grips|film|films|tips|cradle)$/;
  /* words after which an accessory is part of the deal ("… with Free Back Cover") */
  var BUNDLE=/^(with|includes|including|incl|plus|free|bundled|bundle|combo|\+)$/;
  /* refurbished, renewed, used or open-box: a different condition from a new product */
  var COND=/\b(refurbished|renewed|pre[- ]?owned|preowned|second[- ]?hand|open[- ]?box|unboxed|recertified)\b|\(\s*used\b|^\s*used\b|\bused\s*[-–]\s*(?:good|very good|acceptable|like new)/i;
  function toks(t){ return qnorm(t).split(/\s+/)
    .filter(function(w){ return w.length>1 && !NOISE.test(w); }); }
  function same(a,b){
    var sa={},sb={},n=0; a.forEach(function(w){sa[w]=1;}); b.forEach(function(w){sb[w]=1;});
    var ka=Object.keys(sa), kb=Object.keys(sb); ka.forEach(function(w){ if(sb[w]) n++; });
    var j=n/((ka.length+kb.length-n)||1);
    var ma=ka.filter(function(w){return /\d/.test(w);}), mb=kb.filter(function(w){return /\d/.test(w);});
    var acc=function(k){ return k.some(function(w){ return ACC.test(w); }); };
    if(acc(ka)!==acc(kb)) return false;
    return j>=0.5 && (ma.every(function(w){return sb[w];}) || mb.every(function(w){return sa[w];})); }
  function med(a){ if(!a.length) return null; a=a.slice().sort(function(x,y){return x-y;});
    var i=a.length>>1; return a.length%2?a[i]:(a[i-1]+a[i])/2; }
  /* cents are shown where they matter: $9.97 is not "$10" */
  function m(n,c){ var d=Math.abs(n%1)>0.004&&c!=="JPY"&&Math.abs(n)<1000?2:0;
    try{ return new Intl.NumberFormat(undefined,{style:"currency",currency:c||"INR",minimumFractionDigits:d,maximumFractionDigits:d}).format(n); }catch(_){ return String(n); } }
  function pct(x){ return Math.round(x*100)+"%"; }
  function adjusted(r){ return r.rating>0 && r.reviews>0 ? (50*4+r.reviews*r.rating)/(50+r.reviews) : null; }
  function stores(g){ var s={}; g.forEach(function(r){ s[r.host]=1; }); return Object.keys(s).length; }
  function base(h){ return String(h||"").replace(/^www\./,""); }

  /* ---------- query matching: does this listing describe the product you typed? ----------
     Brand, model words and model numbers you typed must all appear. A spec you typed (16GB)
     must not be contradicted (32GB). A variant you didn't type (Plus, Pro, Max…) or an
     accessory ("sleeve for Dell XPS 13") does not match. Generic words (laptop, RAM, inch…) are optional. */
  var GENERIC=/^(ram|ssd|hdd|emmc|storage|memory|laptop|laptops|notebook|ultrabook|computer|pc|phone|phones|mobile|smartphone|smart|inch|inches|with|for|and|the|an|new|latest|buy|online|price|prices|best|deal|deals|cheap|offer|offers|sale|india|edition|model|version|wireless|bluetooth|black|white|silver|grey|gray|blue|color|colour|ddr\d?|lpddr\d?x?|core|processor|display|screen|fhd|uhd|oled|touch|touchscreen|windows|win|home|os|gen|generation|series|unlocked|dual|sim|variant|original|genuine|official)$/;
  var VARIANT=/^(pro|max|plus|ultra|mini|lite|fe|air|note|neo|edge|fold|flip|slim|se)$/;
  var SPEC=/^(\d+(?:\.\d+)?)(gb|tb|mb|mp|mah|mhz|hz|w|mm|cm|kg|g|ml|l|floz|oz|lb)$/;
  function qnorm(s){
    return String(s||"").toLowerCase()
      .replace(/(\d)\s*-?\s*(?:fl(?:uid)?\s*\.?\s*-?\s*(?:oz|ounces?)|floz)\b\.?/g,"$1floz").replace(/(\d)\s*-?\s*(?:oz|ounces?)\b\.?/g,"$1oz").replace(/(\d)\s*-?\s*(?:lbs?|pounds?)\b\.?/g,"$1lb")
      .replace(/(\d)\s*(?:millilit(?:re|er)s?|mls)\b/g,"$1ml").replace(/(\d)\s*(?:lit(?:re|er)s?|ltrs?)\b/g,"$1l").replace(/(\d)\s*(?:gms?|grams?)\b/g,"$1g").replace(/(\d)\s*kgs\b/g,"$1kg")
      .replace(/[“”″]|''/g,'"').replace(/(\d)\s*(?:"|-?\s*inch(?:es)?\b|-?\s*in\b)/g,"$1 inch ")
      .replace(/(\d{3,5})\s*(?:mt\s*\/\s*s|mts|mt|megahertz)\b/g,"$1mhz")   /* memory speed: 5200MT/s = 5200MHz */
      .replace(/(\d+(?:\.\d+)?)\s*(?:kg)?\s*\/\s*\d+(?:\.\d+)?\s*kg\b/g,"$1kg")   /* a 12/7 kg washer dryer washes 12 kg */
      .replace(/(\d+(?:\.\d+)?)\s*(gb|tb|mb|mp|mah|mhz|hz|w|mm|cm|kg|g|ml|l)\b/g,"$1$2")
      .replace(/[^a-z0-9.+ ]+/g," ").replace(/(^|\s)\.+|\.+(?=\s|$)/g," ").replace(/\s+/g," ").trim(); }
  /* a pack size in every unit it can mean: 18 fl oz = 532 ml; on a lotion, "18 oz" is the same bottle */
  function sizeOf(w){ var k=String(w).match(SPEC); if(!k) return null; var v=parseFloat(k[1]);
    return {ml:{ml:v},l:{ml:v*1000},floz:{ml:v*29.574},g:{g:v},kg:{g:v*1000},lb:{g:v*453.6},oz:{g:v*28.35,ml:v*29.574}}[k[2]]||null; }
  function sameDim(a,b){ var x=sizeOf(a), y=sizeOf(b); return !!(x&&y&&((x.ml&&y.ml)||(x.g&&y.g))); }
  function sameSize(a,b){ var x=sizeOf(a), y=sizeOf(b); if(!x||!y) return false;
    return ["ml","g"].some(function(d){ return x[d]&&y[d]&&Math.abs(x[d]-y[d])/Math.max(x[d],y[d])<=0.021; }); }
  function qtoks(s){ return qnorm(s).split(" ").filter(function(w){ return w && !(w.length===1&&/[a-z]/.test(w)); }); }
  function tokSet(title){
    var t=qtoks(title), set={};
    t.forEach(function(w){ set[w]=1; (w.match(/[a-z]+|\d+(?:\.\d+)?/g)||[]).forEach(function(p){ set[p]=1; }); });
    return {list:t, set:set, compact:qnorm(title).replace(/[^a-z0-9]/g,"")}; }
  function hasWord(T,w){ return !!(T.set[w]||T.set[w+"s"]||(/s$/.test(w)&&T.set[w.slice(0,-1)])); }
  function hasNum(T,n){ if(T.set[n]) return true; return T.list.some(function(x){ return x.indexOf(n+".")===0&&/^\d+\.\d+$/.test(x); }); }
  /* "exact": the query is a full product name ("Verify this price", or a long name you typed). Left out, it is decided
     from the query itself. {soft:true} = the title only leaves something out; it does not say something different. */
  function relevance(title, query, cat, exact){
    return exact===true||(exact==null&&isFullName(query))?exactRel(title,query,cat):baseRel(title,canon(query,title),cat,null); }

  /* ---------- the way people type ----------
     "mac book air m4", "mackbook air", "iphone16", "samsng galaxy s25", "best macbook air m4 for students under 100000": the
     typed words are read the way this title spells them. Numbers and models are never guessed. */
  var LIMIT=/\b(?:under|below|less\s+than|up\s?to|within|around|budget(?:\s+of)?)\s*(?:rs\.?|₹|inr|\$|usd)?\s*(?:\d[\d,]{2,}|\d+(?:\.\d+)?\s*(?:k|lakhs?|lacs?)\b)(?!\s*(?:gb|tb|kg|g|ml|l|w|mah|mhz|hz|inch|btu)\b)\s*(?:rs\b|rupees|inr)?/gi;
  var ASIDE=/^(?:please|find|search|show|give|me|want|need|looking|to|my|good|great|nice|cheapest|affordable|students?|college|daily|use|gift|reviews?|specs?|specifications?|available|in|of|on|at|is|it|or|rs|rupees|inr|which|what|should)$/;
  var IMPLIED={apple:/\b(?:iphone|macbook|ipad|airpods|imac|mac)/i, samsung:/\bgalaxy\b/i, google:/\bpixel\b/i, sony:/\b(?:playstation|ps[45])\b/i, microsoft:/\b(?:xbox|surface)\b/i, amazon:/\b(?:kindle|echo|fire\s?tv)\b/i, xiaomi:/\b(?:redmi|poco|mi)\b/i};
  var COMMON=["laptop","mobile","smartphone","wireless","bluetooth","computer","notebook"];
  function dist(a,b,max){   /* letters added, left out, changed or swapped */
    if(Math.abs(a.length-b.length)>max) return max+1;
    var p2=null, p=[], c, i, j; for(j=0;j<=b.length;j++) p[j]=j;
    for(i=1;i<=a.length;i++){ c=[i];
      for(j=1;j<=b.length;j++){ c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));
        if(p2&&i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1]) c[j]=Math.min(c[j],p2[j-2]+1); }
      p2=p; p=c; }
    return p[b.length]; }
  function alike(w,x){ if(w===x) return true; if(w.length<5||x.length<4||w[0]!==x[0]||!/^[a-z]+$/.test(w)||!/^[a-z]+$/.test(x)) return false;
    var m=w.length>=8?2:1; return dist(w,x,m)<=m; }
  function spelled(q){ return String(q||"").replace(LIMIT," ").replace(/\bi\s+(phone|pad|mac|pod)(?=s?\b|\d)/gi,"i$1"); }
  /* the typed search without a price limit and words that describe no product */
  function cleanQuery(q){ var s=spelled(q).split(/\s+/).filter(function(w){ var c=w.toLowerCase().replace(/[^a-z0-9]/g,""); return w&&!(ASIDE.test(c)||/^(?:best|for|with|the|a|an|buy|online|price|deal|deals|offer|offers)$/.test(c)); }).join(" "); return s||String(q||""); }
  function canon(query, title){
    var T=tokSet(title), L=T.list, out=[], q=[];
    qtoks(spelled(query)).forEach(function(w){ var k=w.match(/^([a-z]{3,})(\d{1,3}[a-z]{0,2})$/);
      if(k&&!T.set[w]&&!/^(?:lp)?ddr|^usb|^gen$/.test(k[1])){ q.push(k[1],k[2]); } else q.push(w); });
    for(var i=0;i<q.length;i++){ var w=q[i], n=q[i+1], hit=null;
      if(SPEC.test(w)||/^\d+(\.\d+)?$/.test(w)||hasWord(T,w)){ out.push(w); continue; }
      if(n&&/^[a-z]+$/.test(w+n)){ hit=L.filter(function(x){ return x===w+n||(x.length>=6&&alike(w+n,x)); })[0]; if(hit){ out.push(hit); i++; continue; } }
      for(var a=0;a<L.length-1&&!hit;a++) for(var b=2;b<=3&&!hit;b++){ var seg=L.slice(a,a+b); if(seg.length===b&&w.length>=6&&(seg.join("")===w||(w.length>=8&&alike(w,seg.join(""))))) hit=seg; }
      if(hit){ out=out.concat(hit); continue; }
      if(GENERIC.test(w)){ out.push(w); continue; }
      hit=L.filter(function(x){ return alike(w,x); }).sort(function(x,y){ return dist(w,x,2)-dist(w,y,2); })[0]||COMMON.filter(function(x){ return alike(w,x); })[0];
      if(hit){ out.push(hit); continue; }
      if(IMPLIED[w]&&IMPLIED[w].test(title)) continue;
      if(ASIDE.test(w)) continue;
      out.push(w); }
    return out.join(" "); }

  /* ---------- the closest thing, when nothing is what was typed ----------
     The same brand and series, with another generation, size or version: "M5, not M4". Never another product line, an
     accessory or a used item. Returns null, or what differs with a score (fewer and smaller differences first). */
  var SOFTW=/^(?:front|load|loader|loading|door|doors|single|double|wall|table|stand|full|set|pack|type|power|high|size|unit)$/;
  function closeness(title, url, query, cat){
    var Q=canon(query,title), q=qtoks(Q), T=tokSet(title), L=T.list, diffs=[], d=0, id=[], gone=[], vague=[], bad=false, same={}, have={};
    if(!q.length||wrongKind(T,q,Q,title,cat)) return null;
    try{ decodeURIComponent(new URL(url).pathname).toLowerCase().split(/[^a-z0-9]+/).forEach(function(w){ have[w]=1; }); }catch(_){}
    var up=function(x){ return /\d/.test(x)?String(x).toUpperCase():x; };
    var add=function(t,by){ if(diffs.indexOf(t)===-1){ diffs.push(t); d+=Math.min(by,5); } };
    var gap=function(a,b){ a=parseFloat(a); b=parseFloat(b); return Math.max(a,b)>=100?Math.abs(a-b)/Math.max(a,b)*5:Math.abs(a-b); };
    var ids=mpns(query), mc=mpnCompare(title,query), sq=speeds(query), st=speeds(title);
    q.forEach(function(w,i){
      var m=w.match(SPEC), x;
      if(m){ if(T.set[w]||(m[2]==="mhz"&&sq.length)||L.some(function(y){ return sameSize(w,y); })) return; var v=parseFloat(m[1]), band=function(n){ return m[2]==="gb"?(n<=64?"low":"high"):"all"; };
        x=L.filter(function(y){ var k=y.match(SPEC); return k&&(sameDim(w,y)||(k[2]===m[2]&&band(parseFloat(k[1]))===band(v))); })[0];
        if(x) add(specTxt(x)+", not "+specTxt(w),0.5); return; }
      if(GENERIC.test(w)||UNITISH.test(w)||COLOUR1.test(w)) return;
      if(/^\d+(\.\d+)?$/.test(w)){
        if(q[i+1]==="inch"||sq.indexOf(parseFloat(w))!==-1) return;
        if(L.some(function(y){ return y===w||y.indexOf(w+".")===0||(/[a-z]/.test(y)&&!SPEC.test(y)&&!MODEL_SUFFIX.test(y)&&(y.match(/\d+/g)||[]).indexOf(w)!==-1); })) return;
        x=L.filter(function(y){ return y.indexOf(w)===0&&MODEL_SUFFIX.test(y); })[0]; if(x){ same[x]=1; add(up(x)+", not "+w,0.5); return; }
        var p=q[i-1], k=p&&/^[a-z]+$/.test(p)&&(" "+L.join(" ")+" ").match(new RegExp(" "+p+" ?(\\d{1,4})([a-z]{0,2}) "));
        if(k&&!UNITISH.test(k[1]+k[2])&&k[1].length<=w.length+1){ same[k[1]+k[2]]=1; same[p+k[1]+k[2]]=1; add((String(title).match(new RegExp("\\b"+p+"(?=[^a-z]|$)","i"))||[cap1(p)])[0]+" "+up(k[1]+k[2])+", not "+w,gap(k[1],w)); return; }
        bad=true; return; }
      if(/^cl?\d\d$/.test(w)&&sq.length) return;   /* memory latency: a title may leave it out */
      if(/\d/.test(w)){
        var c=w.replace(/[^a-z0-9]/g,""); if(T.set[w]||T.compact.indexOf(c)!==-1) return;
        if(ids.indexOf(c)!==-1){ if(mc&&mc.other) add(mc.other+", not "+mc.want,1); else if(!mc){ if(L.some(function(y){ return /^[a-z]+\d{2,}[a-z]*$/.test(y)&&!UNITISH.test(y)&&!NOT_MPN.test(y); })) bad=true; else add("its title gives no model number",0.2); } return; }
        if(/^(?:lp)?ddr\d/.test(w)) return;
        var sh=w.replace(/\d+/g,"#"); x=L.filter(function(y){ return y.replace(/\d+/g,"#")===sh; })[0]||(/^[a-z]{2,}#$/.test(sh)?L.map(function(y){ return (y.match(new RegExp(w.replace(/\d+/g,"")+"\\d+$"))||[])[0]; }).filter(Boolean)[0]:null);
        if(x){ same[x]=1; var na=w.match(/\d+/g), nb=x.match(/\d+/g); add(up(x)+", not "+up(w),na.reduce(function(s,n,j){ return s+gap(n,nb[j]); },0)); return; }
        if(/^m[1-9]$/.test(w)&&chipOf(query+" macbook")&&!chipOf(title+" macbook")&&!/\ba\d\d\b|\bintel\b/i.test(title)){ add("its title doesn't say "+up(w),0.8); return; }
        bad=true; return; }
      if(hasWord(T,w)||have[w]||have[w+"s"]||Object.keys(have).some(function(x){ return alike(w,x); })){ if(!DESC.test(w)&&!SOFTW.test(w)) id.push(w); return; }
      if(DESC.test(w)||SOFTW.test(w)){ vague.push(w); return; }
      if(VARIANT.test(w)){ bad=true; return; }
      if(!id.length) bad=true; gone.push(w); });
    if(bad||!id.length||gone.length>(id.length>=2?1:0)) return null;
    var a, b;
    if(sq.length&&st.length&&!meet(sq,st)) add(st[0]+"MHz, not "+sq[0]+"MHz",gap(st[0],sq[0]));
    if(sq.length||ddr(query).length){
      a=ddr(query); b=ddr(title); if(a.length&&b.length&&!meet(a,b)) add(b[0].toUpperCase()+", not "+a[0].toUpperCase(),3);
      a=wantKit(query); b=kitOf(title); if(a&&b&&a!==b) add(kitDiff(b,a),0.6);
      if(/\bso-?\s?dimm\b/i.test(title)&&!/\bso-?\s?dimm\b|\blaptop\b/i.test(query)) return null; }
    a=cpuOf(query); b=cpuOf(title); if(a&&b&&a!==b) add(b+", not "+a,1);
    a=inches(query); b=inches(title); if(a.length&&b.length&&!a.some(function(x){ return b.some(function(y){ return Math.abs(x-y)<0.95; }); })) add(b[0]+" inch, not "+a[0]+" inch",0.7);
    a=colours(query); b=colours(title); if(a.length&&b.length&&!meet(a,b)) add(b.map(cap1).join(" / ")+", not "+a.map(cap1).join(" / "),0.1);
    var v2=q.some(function(w){ return /\d/.test(w)&&!SPEC.test(w); })?extraVariant(title,q,same):null; if(v2) add("the title says “"+cap1(v2)+"”",1.5);
    if(diffs.length) vague=vague.filter(function(w){ return !DESC.test(w); });
    vague=vague.concat(gone); if(vague.length) add("its title doesn't say “"+vague.join(" ")+"”",gone.length?1.5:0.4);
    return diffs.length?{diffs:diffs, score:diffs.length*10+d, text:diffs.join("; ")}:null; }
  /* of several close listings, only the closest ones: M5 with 16GB before M5 with 24GB */
  function closest(list){ var min=Math.min.apply(null,list.map(function(x){ return x.close.score; })); return list.filter(function(x){ return x.close.score<=min+0.45; }); }
  /* a listing at a shop: words its title leaves out may stand in its own address ("LG 7 kg Front Load, Direct Drive Motor…"
     at /product/lg-7-kg-…-washing-machine-…). Plain words only, never a number, a size or a model. */
  function relevanceOf(title, url, query, cat, exact){
    var rv=relevance(title,query,cat,exact); if(rv.ok||!rv.soft||!rv.missing||!url) return rv;
    var path=""; try{ path=decodeURIComponent(new URL(url).pathname).toLowerCase(); }catch(_){ return rv; }
    var have={}; path.split(/[^a-z0-9]+/).forEach(function(w){ have[w]=1; });
    var found=rv.missing.map(function(w){ return !/^[a-z]{3,}$/.test(w)?null:have[w]||have[w+"s"]?w:Object.keys(have).filter(function(x){ return exact!==true&&alike(w,x); })[0]||null; });
    if(found.some(function(w){ return !w; })) return rv;
    var r2=relevance(title+" "+found.join(" "),query,cat,exact); return r2.ok?r2:rv; }
  function baseRel(title, query, cat, full){
    var q=qtoks(query); if(!q.length) return {ok:true};
    var T=tokSet(title), missing=[], notes=[], other_model=null, bare=null;
    q.forEach(function(w,i){
      if(SPEC.test(w)||GENERIC.test(w)) return;
      /* a size in inches or a colour the title leaves out is not another product; attrDiff finds one that differs */
      if(!full&&((q[i+1]==="inch"&&/^\d/.test(w)&&!hasNum(T,w))||(COLOUR1.test(w)&&!T.set[w]))){
        if(COLOUR1.test(w)?!colours(title).length:!inches(title).length) notes.push((COLOUR1.test(w)?cap1(w):w+" inch")+" is not stated in the title"); return; }
      if(/^\d+(\.\d+)?$/.test(w)){ if(!hasNum(T,w)) missing.push(w);
        else if(!T.list.some(function(x){ return x===w||x.indexOf(w+".")===0||(/\d/.test(x)&&!MODEL_SUFFIX.test(x)&&x.indexOf(w)!==-1); })) other_model=T.list.filter(function(x){ return x.indexOf(w)===0&&MODEL_SUFFIX.test(x); })[0]||other_model;
        return; }
      if(/\d/.test(w)&&/[a-z]/.test(w)){ if(!T.set[w]&&T.compact.indexOf(w.replace(/[^a-z0-9]/g,""))===-1) missing.push(w); return; }
      if(!hasWord(T,w)){ missing.push(w); return; }
      /* "Macbook Pro": the Pro of an "A18 Pro chip" or "M4 Pro chip" is the chip's, not the computer's */
      if(VARIANT.test(w)&&!/^[am]\d{1,2}$/.test(q[i-1]||"")){ bare=bare||tokSet(noChip(title)); if(!hasWord(bare,w)) missing.push(w); }
    });
    if(full) missing=missing.filter(function(w){ return !DESC.test(w)   /* "headphones" at one shop is "headset" at another */
      &&!(IMPLIED[w]&&IMPLIED[w].test(title))   /* "iPhone 15" is Apple's without saying so */
      &&!(w==="body"&&!/\b(?:face|facial|hands?|foot|feet|hair|scalp|baby|lips?|eyes?)\b/i.test(title)); });   /* "Body Lotion" is sold as "Lotion" too */
    if(missing.length) return {ok:false, soft:true, missing:missing, reason:"Doesn't match your search: no "+missing.join(", ")+" in the title."};
    if(other_model) return {ok:false, reason:"Different model: the title says “"+other_model.toUpperCase()+"”."};
    var conflict=null, dur=!!(DET&&DET.durable&&DET.durable(title));
    q.forEach(function(w){ var m=w.match(SPEC); if(!m||conflict) return;
      if(T.set[w]||T.list.some(function(x){ return sameSize(w,x); })) return;
      var v=parseFloat(m[1]), band=function(x){ return m[2]==="gb"?(x<=64?"low":"high"):"all"; };
      var other=T.list.filter(function(x){ var k=x.match(SPEC); return k&&(sameDim(w,x)||(k[2]===m[2]&&band(parseFloat(k[1]))===band(v))); })[0];
      if(other&&sizeOf(w)&&!dur) notes.push("pack size is "+(/oz|lb/.test(other+w)?specTxt(other):other.toUpperCase())+" (you searched "+(/oz|lb/.test(other+w)?specTxt(w):w.toUpperCase())+"), so it is compared by unit price");
      else if(other) conflict="it says "+specTxt(other)+", "+(full?"not ":"you searched ")+specTxt(w);
      else notes.push((/oz$|lb$/.test(w)?specTxt(w):w.toUpperCase())+" is not stated in the title");
    });
    if(conflict) return {ok:false, reason:"Different configuration: "+conflict+"."};
    var ad=attrDiff(title, full||query, !!full); if(ad) return ad;
    var hasModel=q.some(function(w){ return /\d/.test(w)&&!SPEC.test(w); });
    if(hasModel){
      var v=extraVariant(title,q,null,full);
      if(v) return {ok:false, reason:"Different model: the title says “"+cap1(v)+"”, which you didn't search for."};
    }
    var w2=wrongKind(T, full?qtoks(full):q, full||query, title, cat); if(w2) return w2;
    return {ok:true, notes:notes}; }
  function noChip(t){ return String(t||"").replace(/\b([am]\d{1,2})\s+(?:pro|max|ultra)\b/gi,"$1").replace(/\b(windows|win)\s*\d*\s*(?:pro|home|plus)\b/gi,"$1"); }
  /* Plus, Pro, Ultra… right after the model in the title, not typed. "also": other words of the title that stand for the model */
  function extraVariant(title, q, also, full){
      var clean=qnorm(title).replace(/\b(windows|win)\s*\d*\s*(pro|home|plus)\b/g," ").replace(/\bmax\s*q\b/g," ").replace(/\bmini\s*led\b/g," ").replace(/\boffice\s*\d*\s*(home|pro|plus)?\b/g," ").replace(/\b(pro|plus)\s*(grade|level)\b/g," ");
      clean=clean.replace(/\bcore\s*ultra\b/g," ").replace(/\b(snapdragon|ryzen|intel|amd)\s*(x\s*)?(plus|elite|pro|max)\b/g," ");
      var qs={}; q.concat(full?qtoks(full):[]).forEach(function(w){ qs[w]=1; });
      var cl=clean.split(" "), last=-1;
      var qm={}; q.forEach(function(w){ if(!SPEC.test(w)&&!GENERIC.test(w)) qm[w]=1; }); Object.keys(also||{}).forEach(function(w){ qm[w]=1; });
      cl.forEach(function(w,i){ var parts=w.match(/[a-z]+|\d+(?:\.\d+)?/g)||[]; if(qm[w]||parts.some(function(p){ return qm[p]; })) last=i; });
      return cl.filter(function(w,i){ return VARIANT.test(w)&&!qs[w]&&i===last+1&&!(w==="ultra"&&/^\d$/.test(cl[i+1]||"")); })[0]||null; }
  /* an accessory for the product, or a used / refurbished one */
  function wrongKind(T, q, query, title, cat){
    var ac=accessoryOf(T, q, query, title, cat);
    if(ac) return {ok:false, reason:ac};
    if(COND.test(String(title||""))&&!/\b(refurbished|renewed|used|pre[- ]?owned|second[- ]?hand|open[- ]?box|unboxed)\b/i.test(String(query||""))){
      var cw=(String(title).match(COND)||[""])[0].replace(/[()]/g,"").trim();
      return {ok:false, reason:"Different condition: “"+cw.charAt(0).toUpperCase()+cw.slice(1)+"” (refurbished, used or open-box), which you didn't search for."}; }
    return null; }

  /* ---------- the exact product ----------
     A page title such as "CORSAIR Vengeance 32GB RAM (1x32GB) DDR5 DRAM 5200MHz Memory Kit Black CMK32GX5M1B5200C40"
     names one product. A listing is that product when it carries the same model number, or when brand and series match and
     nothing it states differs: capacity, memory speed, DDR type, kit (1x32GB / 2x16GB), chip, screen size, colour… A listing
     that leaves out the capacity, speed, DDR type or chip can't be confirmed as the same product, so it is set aside too. */
  var DESC=/^(headphones?|headsets?|earphones?|earbuds?|earpods|buds|smartwatch|speakers?|noise|cancell?ing|cancellation|active|bass|cell|led|lcd|qled|tv|television|refrigerator|fridge|washing|washer|machine|fully|semi|automatic|inverter|star|wired|portable|gaming|desktop|kit|module|dram|dimm|udimm|unified|chip|cpu|gpu|audio|premium|digital|camera|tablet|monitor|keyboard|mouse|router|printer|unisex|adults?|mens?|womens?|women|kids|running|walking|sports?|shoes?|pcie|nvme|sata|internal|external|solid|state|by|paperback|hardcover|cl?\d\d)$/;
  /* only sizes, speed or memory type are left out of a title (not the brand, the series or a model): worth opening to check */
  function specOnly(rv){ return !!(rv&&rv.soft&&rv.missing&&rv.missing.length&&rv.missing.every(function(w){ return /^(?:\dx\d+GB$|\d+(?:\.\d+)?\s?(?:gb|tb|mhz|hz|mah|w|mm|kg|g|ml|l|floz|oz|lb)|(?:lp)?ddr\d)$/i.test(w); })); }
  function specTxt(w){ var k=String(w).match(SPEC), U={floz:" fl oz",oz:" oz",lb:" lb",mhz:"MHz",hz:"Hz",mah:"mAh",mm:"mm",cm:"cm",kg:"kg",g:"g",ml:"ml",l:"L"}; return k?k[1]+(U[k[2]]||k[2].toUpperCase()):String(w).toUpperCase(); }
  var MODEL_SUFFIX=/^\d+(?:e|r|t|s|c|x|i|fe|se|pro|plus|lite|ultra|max)$/;
  var UNITISH=/^(?:\d+x)?\d+(?:\.\d+)?(?:gb|tb|mb|mhz|ghz|hz|w|wh|mah|mm|cm|inch|kg|g|ml|l|floz|oz|lb|mp|nits|fps|rpm|mbps|gbps|mts|mt|v|k|p|core|hrs|hours|months?|years?)(?:x\d+)?$/;
  var NOT_MPN=/ddr|^gen\d|^(?:rtx|gtx|rx|arc|mx|uhd|iris)\d|^(?:core)?i[3579]\d|^ultra\d|^ryzen|^\d{4,5}(?:h|hs|hx|u|p|g\d?|x|x3d|v|k|kf|f)$|^pc\d|^usb|^wifi|^bluetooth|^windows|^win\d|^cat\d|^ip\d\d$/;
  /* model numbers in a name: letters and digits together, 6 or more characters, not a size, speed or processor */
  function mpns(s){
    var out=[];
    String(s||"").toLowerCase().split(/[\s,;:()\[\]{}|/+“”"']+/).forEach(function(w){
      var c=w.replace(/[^a-z0-9]/g,"");
      if(c.length<6||(c.match(/[a-z]/g)||[]).length<2||(c.match(/\d/g)||[]).length<2) return;
      if(UNITISH.test(c)||NOT_MPN.test(c)||/^b0[a-z0-9]{8}$/.test(c)) return;
      if(/^(?:[a-z]+\d{1,2}|\d{1,2}[a-z]+)$/.test(c)) return;   /* "fold6", "64bit": a word and a small number */
      if(out.indexOf(c)===-1) out.push(c); });
    return out; }
  function isFullName(q){ return mpns(q).some(function(x){ return x.length>=9; }); }   /* a long description is not a model number */
  function isLong(q){ return qtoks(q).length>=10; }
  /* "same", {other:"…"} for another model number of the same kind, or null when that can't be told */
  function mpnCompare(title, query){
    var a=mpns(query), b=mpns(title); if(!a.length||!b.length) return null;
    if(a.some(function(x){ return b.indexOf(x)!==-1; })) return "same";
    var hit=null;
    a.forEach(function(x){ b.forEach(function(y){ var n=0; while(n<x.length&&x[n]===y[n]) n++;
      if(n===Math.min(x.length,y.length)) return;   /* one is the other plus a colour or region ending */
      if(n>=3||(x.length===y.length&&x.slice(-2)===y.slice(-2))) hit={other:y.toUpperCase(), want:x.toUpperCase()}; }); });
    return hit; }
  function speeds(s){ var t=qnorm(s), o=(t.match(/\b\d{3,5}mhz\b/g)||[]).map(parseFloat); if(o.length) return o;
    var m=t.match(/\bddr\d[a-z]?\s?(\d{4,5})\b/); return m?[parseFloat(m[1])]:[]; }
  function ddr(s){ var m=String(s||"").toLowerCase().match(/\b(?:lp)?ddr\s?\d/g); return m?m.map(function(x){ return x.replace(/\s/g,""); }):[]; }
  function kitOf(s){ var k=DET&&DET.memKit?DET.memKit(s):null; return k&&k.each?k.txt:null; }
  /* the kit that is wanted: the one named, else, for a memory module with one size and no word about a kit, one stick of that
     size: "32GB DDR5 RAM" is one 32GB stick, and two 16GB sticks that add up to 32GB are another product */
  function wantKit(query){ var k=kitOf(query); if(k) return k; if(!DET||!DET.isMemory||!DET.isMemory(query)||DET.memKit(query)||/\b(?:kits?\b(?! black| white)|pair|dual[- ]channel|sticks)\b/i.test(String(query).replace(/\bmemory kit\b/ig,""))) return null;
    var c=caps(query).filter(function(n,i,a){ return n<=256&&a.indexOf(n)===i; }); return c.length===1?"1x"+c[0]+"GB":null; }
  function kitWords(k){ var m=String(k).match(/^(\d)x(\d+)GB$/), W={1:"one",2:"two",4:"four",8:"eight"}; return m?(W[m[1]]||m[1])+" "+m[2]+"GB stick"+(m[1]==="1"?"":"s"):k; }
  function kitDiff(says,want){ return kitWords(says)+" ("+says+"), not "+kitWords(want); }
  function latency(s){ var m=String(s||"").toLowerCase().match(/\bcl?[\s-]?(\d{2})\b/); return m?m[1]:null; }
  function chipOf(s){ var t=String(s||""); if(!/\b(?:apple|macbook|ipad|imac|mac\s?mini|mac\s?studio)\b/i.test(t)) return null;
    var m=t.match(/\b(M[1-9]\d?)(?:\s+(?:chip\s+)?(Pro|Max|Ultra)\b)?/i); return m?(m[1].toUpperCase()+(m[2]?" "+m[2].charAt(0).toUpperCase()+m[2].slice(1).toLowerCase():"")):null; }
  function cpuOf(s){ var t=String(s||"").toLowerCase(), m=t.match(/\b(?:core\s*)?(i[3579])\b/); if(m) return "Core "+m[1];
    m=t.match(/\bcore\s*ultra\s*([3579])\b/); if(m) return "Core Ultra "+m[1]; m=t.match(/\bryzen\s*(?:ai\s*)?([3579])\b/); return m?"Ryzen "+m[1]:null; }
  function inches(s){ return (qnorm(s).match(/\b\d+(?:\.\d+)?(?= inch\b)/g)||[]).map(parseFloat).filter(function(n){ return n>=5&&n<=120; }); }
  function caps(s){ return (String(s||"").toLowerCase().replace(/\b\d\s*[x×*]\s*\d{1,3}\s*gb\b|\b\d{1,3}\s*gb\s*[x×*]\s*\d\b/g,function(k){ var n=k.match(/\d+/g); return (n[0]*n[1])+"gb"; })
    .match(/\b\d+(?:\.\d+)?\s*[gt]b\b/g)||[]).map(function(x){ var n=parseFloat(x); return /t/.test(x)?n*1000:n; }); }
  function capTxt(n){ return n>=1000&&n%1000===0?(n/1000)+"TB":n+"GB"; }
  var COLOURS=/\b(black|white|silver|gr[ea]y|blue|red|green|gold|pink|purple|violet|yellow|orange|beige|brown|midnight|starlight|graphite|lavender|cream|ivory|maroon|navy|teal|mint)\b/g;
  var COLOUR1=/^(?:midnight|starlight|graphite|lavender|navy|purple|violet|pink)$/;
  function colours(s){ var o=[]; (String(s||"").toLowerCase().match(COLOURS)||[]).forEach(function(c){ c=c==="gray"?"grey":c; if(o.indexOf(c)===-1) o.push(c); }); return o; }
  function meet(a,b){ return a.some(function(x){ return b.indexOf(x)!==-1; }); }
  function cap1(s){ return s.charAt(0).toUpperCase()+s.slice(1); }
  function diff(what,says,want){ return {ok:false, reason:"Different "+what+": it says "+says+", not "+want+"."}; }
  function unsaid(x){ return {ok:false, soft:true, missing:[x], reason:"Can't be confirmed as the exact product: its title doesn't say "+x+"."}; }
  /* what the query states and the title contradicts; with a full name, also what the title must state */
  function attrDiff(title, query, full){
    var a, b, kit=null;
    a=speeds(query); b=speeds(title); if(a.length){ if(b.length&&!meet(a,b)) return diff("speed",b[0]+"MHz",a[0]+"MHz"); if(!b.length) return unsaid(a[0]+"MHz"); }
    a=ddr(query); b=ddr(title); if(a.length){ if(b.length&&!meet(a,b)) return diff("memory type",b[0].toUpperCase(),a[0].toUpperCase()); if(!b.length&&full&&speeds(query).length) return unsaid(a[0].toUpperCase()); }
    if(ddr(query).length||speeds(query).length){
      a=wantKit(query); b=kitOf(title); if(a&&b&&a!==b) return {ok:false, reason:"Different kit: "+kitDiff(b,a)+"."};
      if(a&&!b&&full&&DET.isMemory(title)) kit=a;   /* everything else is checked first */
      a=latency(query); b=latency(title); if(a&&b&&a!==b) return diff("memory latency","CL"+b,"CL"+a);
      var so=/\bso-?\s?dimm\b|\b(?:laptop|notebook)\s+(?:memory|ram)\b/i, rgb=/\brgb\b/i;
      if(so.test(title)&&!so.test(query)&&!/\blaptop\b/i.test(query)) return {ok:false, reason:"Different model: it is laptop memory (SODIMM), which you didn't search for."};
      if(full&&rgb.test(title)!==rgb.test(query)) return {ok:false, reason:rgb.test(title)?"Different model: the title says “RGB”, which the exact product doesn't.":"Different model: the exact product is the RGB version; this title doesn't say RGB."}; }
    a=chipOf(query); b=chipOf(title); if(a&&b&&a!==b) return diff("chip",b,a);
    a=cpuOf(query); b=cpuOf(title); if(a&&b&&a!==b) return diff("processor",b,a);
    a=inches(query); b=inches(title); if(a.length&&b.length&&!a.some(function(x){ return b.some(function(y){ return Math.abs(x-y)<0.95; }); })) return diff("screen size",b[0]+" inch",a[0]+" inch");
    a=colours(query); b=colours(title); if(a.length&&b.length&&!meet(a,b)) return diff("colour",b.map(cap1).join(" / "),a.map(cap1).join(" / "));
    if(full){
      a=caps(query); b=caps(title);
      if(a.length){ if(!b.length) return unsaid(capTxt(a[0]));
        var hi=function(n){ return n>=120; }, ah=a.filter(hi), bh=b.filter(hi), al=a.filter(function(n){ return !hi(n); }), bl=b.filter(function(n){ return !hi(n); });
        if(ah.length&&bh.length&&!meet(ah,bh)) return diff("storage",capTxt(bh[0]),capTxt(ah[0]));
        if(al.length&&bl.length&&!meet(al,bl)) return diff("memory size",capTxt(bl[0]),capTxt(al[0])); }
      var L=qtoks(title), Q=qtoks(query), bad=null;
      ["hz","mah","w","mm"].forEach(function(u){ if(bad) return; var of=function(l){ return l.filter(function(x){ var k=x.match(SPEC); return k&&k[2]===u; }); }, x=of(Q), y=of(L);
        if(x.length&&y.length&&!meet(x,y)) bad=diff("specification",specTxt(y[0]),specTxt(x[0])); });
      if(bad) return bad; }
    if(kit){ var u=unsaid(kit); u.kitOnly=kit; u.reason="Can't be confirmed as the exact product: its title doesn't say whether it is "+kitWords(kit)+" or a kit that adds up to the same size."; return u; }
    return null; }
  function exactRel(title, query, cat){
    var mc=mpnCompare(title,query);
    if(mc&&mc.other) return {ok:false, reason:"Different model number: "+mc.other+", not "+mc.want+"."};
    if(mc==="same"){ var ad=attrDiff(title,query,true);   /* one model number can cover several colours or storage sizes */
      return wrongKind(tokSet(title),qtoks(query),query,title,cat)||(ad&&!ad.soft?ad:null)||{ok:true, notes:[], sameModel:true}; }
    return baseRel(title,queryFromTitle(query),cat,query); }
  /* ---------- models: "Macbook" finds the Neo, the Airs and the Pros ----------
     Prices are only compared between listings of the same model: the same name (MacBook Air), chip or processor, memory, storage
     and, for memory modules, kit and speed. The screen size counts when both titles give one. Colours don't make a model. */
  var TIE=0.005;
  var ATTRS=["chip","cpu","ram","storage","kit","speed"];
  function modelOf(title, more){
    var s=String(title||""), m={chip:chipOf(s), cpu:cpuOf(s), ram:null, storage:null, kit:null, speed:null, size:null, id:[], words:{}};
    var c=caps(s.replace(/\b(\d{1,2})\s*\/\s*(\d{3,4})\s*gb\b/gi,"$1GB/$2GB")), mem=!!(DET&&DET.isMemory&&DET.isMemory(s));
    if(mem){ m.kit=kitOf(s); m.speed=speeds(s)[0]||null; m.ram=c[0]||null; } else { m.ram=c.filter(function(n){ return n<120; })[0]||null; m.storage=c.filter(function(n){ return n>=120; })[0]||null; }
    var sz=inches(s)[0]; m.size=sz?Math.floor(sz):null; var mac=/\bmac\s?book\b/i.test(s);
    var head=queryFromTitle(s).replace(/\bmac\s+book\b/gi,"MacBook"), T=qtoks(head), raw={}; head.split(/\s+/).concat(s.split(/[\s,()|\/]+/)).forEach(function(w){ var k=qnorm(w); if(k&&!raw[k]) raw[k]=w.replace(/^[^\w]+|[^\w+]+$/g,""); });
    T.forEach(function(w,i){
      if(T[i+1]==="inch"&&/^\d/.test(w)) return; if(mac&&/^1[1-7](?:\.\d)?$/.test(w)){ m.size=m.size||Math.floor(parseFloat(w)); return; }
      if(SPEC.test(w)||GENERIC.test(w)||DESC.test(w)||COLOUR1.test(w)||/^(?:20[12]\d|gen\d*|cl?\d\d|(?:lp)?ddr\d\w?|chip|liquid|retina|only|combo|pack|thin|light|and|of|new|sealed|dual|channel)$/.test(w)||w.match(COLOURS)&&w.match(COLOURS)[0]===w) return;
      if(mac&&(/^a\d{2}$/.test(w)||(/^(?:pro|max)$/.test(w)&&/^a\d{2}$/.test(T[i-1]||"")))) return;   /* the Neo's chip: some titles name it, some don't */
      if(m.chip&&/^m\d{1,2}$/.test(w)) return; if(m.chip&&/^(?:pro|max|ultra)$/.test(w)&&/^m\d{1,2}$/.test(T[i-1]||"")) return; if(m.speed&&w===m.speed+"mhz") return;
      if(IMPLIED[w]&&IMPLIED[w].test(s)) return; if(m.id.indexOf(w)===-1){ m.id.push(w); m.words[w]=raw[w]||w; } });
    /* the name as the shop writes it: "WH-1000XM5", not "wh 1000xm5" */
    var used={}; m.name=head.split(/\s+/).filter(function(w){ var p=qtoks(w); return p.length&&p.every(function(x){ return m.id.indexOf(x)!==-1; })&&!p.every(function(x){ return used[x]; })&&(p.forEach(function(x){ used[x]=1; }),true); }).map(function(w){ return w.replace(/^[^\w]+|[^\w+]+$/g,""); }).join(" ");
    if(more){ var x=modelOf(more); ATTRS.concat(["size"]).forEach(function(k){ if(m[k]==null) m[k]=x[k]; }); }
    return m; }
  function sameId(a,b){ var f=function(m){ return m.id.join("").replace(/[^a-z0-9]/g,""); }, A1=a.id, B1=b.id; if(!A1.length||!B1.length) return A1.length===B1.length; if(f(a)===f(b)||A1.slice().sort().join()===B1.slice().sort().join()) return true;
    var s=A1.length<B1.length?A1:B1, l=s===A1?B1:A1; if(!s.every(function(w){ return l.indexOf(w)!==-1; })) return false;
    /* one title has more words: the same model only if those say nothing about the model, and what they share pins it down */
    if(l.some(function(w){ return s.indexOf(w)===-1&&(/\d/.test(w)||VARIANT.test(w)); })) return false; return s.some(function(w){ return /\d/.test(w); })||!!(a.chip&&a.chip===b.chip); }
  /* 2 the same, 1 possibly (one of them leaves something out), 0 another model */
  function sameModel(a,b){ if(!sameId(a,b)||(a.size&&b.size&&a.size!==b.size)) return 0; var r=2; ATTRS.forEach(function(k){ if(a[k]===b[k]) return; if(a[k]!=null&&b[k]!=null) r=0; else if(r) r=1; }); return r; }
  function modelLabel(m){ var n=m.name||m.id.map(function(w){ return m.words[w]; }).join(" "); return [n?cap1(n):"", m.chip||"", m.cpu||"", m.size?m.size+"″":"", m.kit?m.kit:m.ram?capTxt(m.ram):"", m.storage?capTxt(m.storage):"", m.speed?m.speed+"MHz":""].filter(Boolean).join(" · ").replace(/ · (?=M\d)/," "); }
  var LEFT_OUT={chip:"chip",cpu:"processor",ram:"memory size",storage:"storage",kit:"number of sticks",speed:"speed"};
  function models(list, insp){
    var G=[], loose=[]; list.forEach(function(r){ var f=((insp||{})[r.host+":"+r.asin]||{}).facts; r.m=modelOf(r.title,f&&f.title); });
    var full=function(m){ return ATTRS.filter(function(k){ return m[k]!=null; }).length; };
    list.slice().sort(function(a,b){ return full(b.m)-full(a.m); }).forEach(function(r){ var g=G.filter(function(x){ return sameModel(x.m,r.m)===2; })[0]; if(g){ g.items.push(r); if(!g.m.size) g.m.size=r.m.size; return; }
      if(G.some(function(x){ return sameModel(x.m,r.m)===1; })) loose.push(r); else G.push({m:Object.assign({},r.m),items:[r]}); });
    /* a title that leaves out the storage or memory: with the only model it can be, marked as unsure; with several, on its own */
    loose.forEach(function(r){ var c=G.filter(function(x){ return !x.own&&sameModel(x.m,r.m)>=1; }), w=G.filter(function(x){ return x.own&&sameModel(x.m,r.m)===2; })[0]; if(w){ w.items.push(r); return; }
      if(c.length===1){ r.vague=ATTRS.filter(function(k){ return c[0].m[k]!=null&&r.m[k]==null; }).map(function(k){ return LEFT_OUT[k]; }); c[0].items.push(r); }
      else G.push({m:Object.assign({},r.m),items:[r],own:true,left:ATTRS.filter(function(k){ return r.m[k]==null&&c.some(function(x){ return x.m[k]!=null; }); }).map(function(k){ return LEFT_OUT[k]; })}); });
    G.forEach(function(g){ g.label=modelLabel(g.m)+(g.left&&g.left.length?" · "+g.left.join(" and ")+" not stated":""); });
    /* two models with the same label differ in something the label doesn't show */
    var n={}; G.forEach(function(g){ n[g.label]=(n[g.label]||0)+1; if(n[g.label]>1) g.label+=" ("+n[g.label]+")"; });
    return G; }

  /* An accessory word you didn't type, anywhere in the title, makes it an accessory ("Galaxy Z Fold 6 Case, Slim Cover",
     "Tempered Glass for …") — unless it comes after "with", "free", "includes"… following the product ("… with Free Back Cover").
     Electronics also gets chargers, cables, straps, stands… ("stand mixer" and "stand fan" are products). "Compatible with …",
     "Designed for …" or "for …" before the product's name also means it is made for the product, not the product. */
  function accessoryOf(T, q, query, title, cat){
    var L=T.list, qs={}; q.forEach(function(w){ qs[w]=1; });
    var isQ=function(w){ if(qs[w]) return true; var p=w.match(/[a-z]+|\d+(?:\.\d+)?/g)||[]; return p.length>1&&p.every(function(x){ return qs[x]; }); };
    var firstQ=L.findIndex(isQ);
    var tech=cat==="electronics"||guessCat(query)==="electronics"||!!catSignals(title).electronics;
    var bundleAt=-1; for(var i=Math.max(firstQ,0)+1;i<L.length;i++) if(BUNDLE.test(L[i])){ bundleAt=i; break; }
    var nt=qnorm(title), spen=tech&&!qs.pen&&!qs.spen&&/(^|\s)(s pen|spen)(\s|$)/.test(nt);
    for(var j=0;j<L.length;j++){
      var w=L[j]; if(qs[w]) continue;
      var hit=ACC.test(w)||(tech&&ACC_TECH.test(w))||(spen&&(w==="pen"||w==="spen"));
      if(!hit) continue;
      if(w==="stand"||w==="stands"){ if(/^(mixers?|fans?)$/.test(L[j+1]||"")) continue; }
      /* a watch's own body: "Aluminium Case", "Stainless Steel Case", "45mm Case" */
      if((w==="case"||w==="cases")&&/^(aluminium|aluminum|steel|titanium|ceramic|resin|gold|silver|carbon|bronze|polycarbonate|\d+mm)$/.test(L[j-1]||"")) continue;
      if(bundleAt>=0&&j>bundleAt) continue;
      return "Looks like an accessory (“"+(w==="pen"||w==="spen"?"S Pen":w)+"”), not the product you searched for."; }
    if(firstQ>0){ var pre=L.slice(0,firstQ).join(" ");
      if(/\b(compatible|designed for|made for|suitable for|for use with|works with|replacement for|fits|fit for|only for)\b/.test(pre)||/(^|\s)for$/.test(pre))
        return "Looks like something made for the product (“"+pre.split(" ").slice(-3).join(" ")+" …”), not the product itself."; }
    return null; }
  /* ---------- product type (the selector beside the search button) ----------
     A listing is set aside only when its title clearly names a different type of product
     (an iPhone when you picked Fruits & vegetables, an apple 1 kg when you picked Electronics). */
  var CAT_LABEL={any:"Anything",fv:"Fruits & vegetables",grocery:"Groceries & staples",household:"Household & cleaning",dairy:"Dairy & bakery",
    fashion:"Fashion & footwear",electronics:"Electronics",pharmacy:"Pharmacy & health",home:"Home & kitchen"};
  var CAT_SIG={
    electronics:/\b(phones?|smartphones?|mobile phones?|iphone|ipad|laptops?|macbook|notebook pc|tablet|tv|television|monitor|headphones?|earbuds|earphones|airpods|speakers?|cameras?|chargers?|power ?bank|smart ?watch|keyboard|mouse|router|ssd|bluetooth|usb|hdmi|refrigerator|washing machine|microwave|air conditioner|ram|processor|\d+\s?(?:gb|tb)|galaxy\s+(?:[samf]\s?\d+|z\s?(?:fold|flip)\s?\d*|tab|book\s?\d*|buds|watch\s?\d*|note\s?\d+|fold\s?\d*|flip\s?\d*)|z\s?fold\s?\d*|z\s?flip\s?\d*|pixel\s?\d+[a-z]?|oneplus|redmi|realme|poco|iqoo|oppo|motorola|moto\s?(?:g|e|edge|razr)\s?\d*|nokia|xps|inspiron|thinkpad|ideapad|vivobook|zenbook|chromebook|playstation|ps5|xbox|nintendo|kindle|gopro|dslr|drone|5g)\b/,
    fv:/\b(fresh|fruits?|vegetables?|veggies|leafy|exotic)\b/,
    grocery:/\b(atta|rice|dal|flour|maida|besan|ghee|sugar|salt|masala|spices?|tea|coffee|biscuits?|cookies|namkeen|noodles|pasta|ketchup|jam|honey|cereal|oats|muesli|poha|jaggery|pulses|millets?|almonds|cashews?|dry fruits)\b/,
    dairy:/\b(milk|curd|paneer|butter|cheese|bread|eggs?|yogh?urt|buns?)\b/,
    fashion:/\b(shirts?|t-?shirts?|tshirts?|jeans|trousers|dress(?:es)?|kurtas?|kurtis?|sarees?|sneakers|shoes|sandals|slippers|jackets?|hoodies?|socks|leggings|innerwear)\b/,
    pharmacy:/\b(tablets|capsules?|syrup|ointment|medicines?|vitamins?|supplements?|paracetamol|antiseptic|bandages?|thermometer|sanitizers?|\d+\s?mg)\b/,
    household:/\b(detergent|cleaner|dishwash|toilet|phenyl|mop|broom|garbage bags?|tissues?|air freshener|insect|repellent|handwash|bleach|scrubber)\b/,
    home:/\b(cookware|kadh?ai|tawa|pressure cooker|utensils?|bedsheets?|pillows?|curtains?|mattress|sofa|chairs?|tables?|lamps?|containers?|lunch box|bottles?|furniture|mixer grinder|kettle)\b/ };
  var CAT_OK={fv:["fv","grocery","dairy"],grocery:["fv","grocery","dairy","pharmacy","household"],dairy:["fv","grocery","dairy"],
    household:["household","home","grocery","pharmacy"],pharmacy:["pharmacy","household","grocery"],fashion:["fashion"],
    electronics:["electronics","home"],home:["home","household","electronics"]};
  function catSignals(title){ var t=String(title||"").toLowerCase(), out={};
    Object.keys(CAT_SIG).forEach(function(c){ var m=t.match(CAT_SIG[c]); if(m) out[c]=m[0]; }); return out; }
  function catMismatch(title, cat){
    if(!cat||cat==="any"||!CAT_OK[cat]) return null;
    var sig=catSignals(title), ks=Object.keys(sig); if(!ks.length) return null;
    if(ks.some(function(c){ return CAT_OK[cat].indexOf(c)!==-1; })) return null;
    return "Different type of product: looks like "+CAT_LABEL[ks[0]]+" (“"+sig[ks[0]]+"”), and you picked "+CAT_LABEL[cat]+".";
  }
  /* "Anything": guess the type from the words you typed, only to choose shops and nearby chains */
  function guessCat(q){ var sig=catSignals(q), ks=Object.keys(sig); return ks.length===1?ks[0]:null; }

  /* ---------- quantity and unit price (as in v8.4.3: per kg, per L, per piece) ----------
     Only for goods sold by quantity (groceries, fruit & vegetables, dairy, household, pharmacy). Never for a device or
     a container, where kg / L is its weight or capacity: a 7 kg washing machine is not "₹2,000/kg". */
  var UNIT_CATS={fv:1,grocery:1,dairy:1,household:1,pharmacy:1};
  function unitAllowed(title, cat, qcat, url, query){
    if(DET&&DET.durable&&(DET.durable(title,url)||(query&&DET.durable(query)))) return false;
    if(cat&&cat!=="any") return !!UNIT_CATS[cat];
    var ks=Object.keys(catSignals(title));
    if(ks.length&&ks.every(function(k){ return !UNIT_CATS[k]; })) return false;
    if(qcat&&!UNIT_CATS[qcat]&&!ks.some(function(k){ return UNIT_CATS[k]; })) return false;
    return true; }
  function baseQty(q,u){ q=parseFloat(q)||0; u=String(u||"pcs").toLowerCase();
    if(/^kg/.test(u)) return {n:q*1000,d:"g"}; if(/^(g|gm|gram)/.test(u)) return {n:q,d:"g"};
    if(/^(l|litre|liter)/.test(u)) return {n:q*1000,d:"ml"}; if(/^ml/.test(u)) return {n:q,d:"ml"};
    if(/^dozen/.test(u)) return {n:q*12,d:"pcs"}; return {n:q||1,d:"pcs"}; }
  function qtyOf(x){
    if(x.qty>0&&x.qtyUnit) return baseQty(x.qty,x.qtyUnit);
    if(DET&&DET.parseQty){ var p=DET.parseQty(x.title); if(p&&p.qty>0) return {n:p.qty,d:p.base==="count"?"pcs":p.base}; }
    return null; }
  function packText(q){ if(!q) return null; var n=q.n;
    if(q.d==="g") return n>=1000?(Math.round(n/10)/100)+" kg":Math.round(n)+" g";
    if(q.d==="ml") return n>=1000?(Math.round(n/10)/100)+" L":Math.round(n)+" ml";
    return n+" pc"+(n===1?"":"s"); }
  function unitOf(cost,q){ if(!q||!(q.n>0)||!(cost>0)) return null; var u=cost/q.n;
    return {per:q.d==="pcs"?u:u*1000, unit:q.d==="g"?"/kg":q.d==="ml"?"/L":"/pc", d:q.d, pack:packText(q)}; }

  /* ---------- "Verify this price": the exact product name from a page's title ----------
     exactName: the whole name, without the shop's own name and "Buy … online at best price".
     queryFromTitle: brand, series, chip, sizes and speed only — used to match other shops' differently worded titles, and as
     a second, shorter search when a shop's search finds nothing for the exact name. */
  function exactName(title, host){
    var s=String(title||"").replace(/[®™©℠]/g,"").replace(/\s+/g," ").trim().replace(/^(?:amazon\.[a-z.]+|flipkart(?:\.com)?)\s*:\s*/i,"").replace(/^(?:buy|shop)\s+/i,"")
      .replace(/\s+(?:online\s+at|at\s+best\s+price|online\s+in\s+india|price\s+in\s+india|at\s+lowest\s+price)\b.*$/i,"").replace(/\s*:\s*(?:amazon|flipkart)\.[a-z.]+\b.*$/i,"");
    var hb=base(host).replace(/[^a-z0-9]/gi,"").toLowerCase();
    var seg=s.split(/\s+[|–—]\s+|\s\|\s?|\s-\s(?=[^-]*$)/);
    var keep=seg.filter(function(x,i){ var c=x.replace(/[^a-z0-9]/gi,"").toLowerCase(); return i===0||!(c.length>=3&&hb&&(hb.indexOf(c)===0||c.indexOf(hb.replace(/(?:com|coin|in|example)$/,""))===0)); });
    if(keep.length<seg.length) s=keep.join(" ");
    s=s.replace(/\s*\|\s*/g," ").replace(/[\s,;:–—-]+$/,"").replace(/\s+online$/i,"").trim();
    var w=s.split(" "), out=""; for(var i=0;i<w.length&&i<30;i++){ if((out+" "+w[i]).length>190) break; out+=(out?" ":"")+w[i]; }
    return out.replace(/[\s,;:(\[–—-]+$/,""); }
  var FLUFF=/^(?:5g|4g|lte|ai|tws|true|in|on|of|the|a|an|new|latest|ear|over|smart|20[12]\d)$/i;
  function queryFromTitle(title){
    var s=String(title||"").replace(/[®™©℠]/g,"").replace(/^\s*(?:amazon\.[a-z.]+|flipkart(?:\.com)?)\s*:\s*/i,"").replace(/^\s*(?:buy|shop)\s+/i,"")
      .replace(/\s+(?:online\s+at|at\s+best\s+price|online\s+in\s+india|price\s+in\s+india)\b.*$/i,"");
    /* ounces and pounds are read as a size, not as words of the name */
    var oz=[]; s=s.replace(/\(?\s*\b(\d+(?:\.\d+)?)\s*-?\s*(?:(fl(?:uid)?\s*\.?\s*-?\s*)?(?:oz|ounces?)|(lbs?|pounds?))\b\.?\s*\)?/gi,function(k,n,f,l){ oz.push(n+(l?" lb":f?" fl oz":" oz")); return " , "; }).replace(/^[\s,]+/,"");
    var head=s.split(/\s*(?:,|\(|\[|\||:|\s[-–—]\s)\s*/)[0], out=[];
    head.split(/\s+/).some(function(w){ if(!w) return false; if(/^(with|for|featuring|intel|amd|core|ryzen|snapdragon|mediatek)$/i.test(w)) return true; if(!FLUFF.test(w)) out.push(w); return out.length>=6; });
    /* Apple titles put the year up front and the chip in brackets ("Apple 2025 MacBook Air (13-inch, Apple M4 chip…"):
       other shops leave the year out, and without the chip an M3 model would match */
    var chip=chipOf(s); if(chip&&!/\bM[1-9]\d?\b/i.test(out.join(" "))) out=out.concat(chip.split(" "));
    var q=out.join(" "), have=qnorm(q);
    var specs=(qnorm(s).match(/\b\d+(?:\.\d+)?(?:gb|tb|kg|g|ml|l)\b/g)||[]).concat(oz.slice(0,1)).filter(function(x,i,a){ return a.indexOf(x)===i&&(" "+have+" ").indexOf(" "+x+" ")===-1&&!(/^[45]g$/.test(x)&&/\b[45]G\b/.test(s)); }).slice(0,3)
      .map(function(x){ return x.replace(/(gb|tb)$/,function(u){ return u.toUpperCase(); }); });
    /* memory: without its type and speed, any kit of the series would match */
    var dt=ddr(s)[0], sp=speeds(s)[0], more=[];
    if(dt&&sp){ if(have.indexOf(dt)===-1) more.push(dt.toUpperCase()); if(have.indexOf(sp+"mhz")===-1) more.push(sp+"MHz"); }
    return (q+" "+specs.concat(more).join(" ")).trim(); }
  /* the shorter search, with the model number when the name has one */
  /* the search always names the brand. A brand's own page often leaves it out of the title ("Daily Moisturizing Lotion |
     Aveeno®"), other shops never do; without it every brand's daily lotion would match. "brand" is what the page's own data
     says. Without that, the website's name in the title is taken as the brand when it carries ® or ™, or when the
     website is not a known shop and its name doesn't sound like one. */
  var NO_BRAND=/^(?:generic|unbranded|no\s?brand|brand|na|n\/a|none|null|undefined|not\s+(?:applicable|available|specified)|others?|unknown|assorted|default|various|multi(?:ple)?\s?brands?)$/i;
  var OWNERS=/^(?:johnson\s*(?:&|and)\s*johnson.*|kenvue.*|procter\s*(?:&|and)\s*gamble.*|p\s?&\s?g|(?:hindustan\s+)?unilever.*|hul|reckitt.*|nestl[eé].*|itc(?:\s+ltd.*)?|mondelez.*|pepsico.*|beiersdorf.*|godrej\s+consumer.*|marico.*|.*\b(?:ltd|limited|inc|llc|gmbh|pvt|corporation)\.?)$/i;
  var SHOPPY=/(?:shop|store|mart|market|bazaar|bazar|deals?|kart|mall|outlet|electronics|mobiles?|digital|pharmacy|pharma|chemist|grocer|retail|online|wala|world|hub|zone|depot|direct|warehouse|supply|price|compare|review|buy|cart)/i;
  function flatName(x){ return String(x||"").toLowerCase().replace(/['’]/g,"").replace(/[^a-z0-9]+/g," ").trim(); }
  function brandFor(title, host, brand){
    var R=RET(), h=base(host), b=String(brand||"").replace(/[®™©℠]/g,"").replace(/\s+/g," ").trim();
    var shop=function(x){ return !!(R&&((R.shopNamed(x)&&!R.brandShop(R.shopNamed(x)))||flatName((R.byHost(h)||{}).label)===flatName(x)&&(R.byHost(h)||{}).productRe)); };
    if(b&&b.length<=40&&!NO_BRAND.test(b)&&!OWNERS.test(b)&&!shop(b)) return b;
    if(b&&OWNERS.test(b)) return null;
    var own=R&&R.brandShop(R.shopOfHost(h,"")); if(own) return own;
    if(R&&(R.byHost(h).productRe||R.chainOfHost(h)||R.COMPARE.test(h)||R.NEWS.test(h))) return null;
    var label=h.replace(/^(?:shop|store|m|in|us|uk|en)\./,"").split(".")[0].replace(/[^a-z0-9]/gi,"").toLowerCase(); if(label.length<3) return null;
    var segs=String(title||"").split(/\s*[|–—]\s*|\s-\s/), hit=null;
    segs.forEach(function(x){ if(!hit&&flatName(x.replace(/[®™©℠]/g,"")).replace(/ /g,"")===label) hit=x; });
    if(!hit||shop(hit.replace(/[®™©℠]/g,""))) return null;
    if(!/[®™]/.test(hit)&&(segs.length<2||SHOPPY.test(hit)||KNOWN.test(segs.filter(function(x){ return x!==hit; }).join(" ")))) return null;
    return hit.replace(/[®™©℠]/g,"").replace(/\s+/g," ").trim(); }
  /* brands sold at many shops: a title that already names one gets no second brand from the shop's own name */
  var KNOWN=/\b(?:apple|iphone|ipad|macbook|airpods|samsung|galaxy|sony|lg|dell|hp|lenovo|asus|acer|msi|xiaomi|redmi|poco|realme|oneplus|oppo|vivo|iqoo|motorola|moto|nokia|google\s+pixel|nothing|bose|jbl|boat|noise|sennheiser|philips|panasonic|whirlpool|bosch|haier|godrej|voltas|daikin|corsair|kingston|crucial|sandisk|seagate|western\s+digital|logitech|canon|nikon|gopro|nike|adidas|puma|reebok|asics|skechers|bata|levis|aveeno|cerave|cetaphil|neutrogena|nivea|dove|olay|vaseline|garnier|loreal|maybelline|himalaya|dettol|surf\s+excel|ariel|tide|colgate|pampers|huggies|nestle|amul|tata|aashirvaad|fortune|prestige|pigeon|hawkins|milton|bajaj|usha|havells|crompton|orient|syska|lego|microsoft|xbox|nintendo|playstation)\b/i;
  /* the name with its brand: put in front when it is missing, or when it stands so far back that the short search would lose it */
  function withBrand(name, brand){
    var b=String(brand||"").trim(), n=String(name||"").trim(); if(!b||!n) return n;
    var fb=flatName(b), has=function(x){ return (" "+flatName(x)+" ").indexOf(" "+fb+" ")!==-1||flatName(x).replace(/ /g,"").indexOf(fb.replace(/ /g,""))===0; };
    if(has(n)&&has(queryFromTitle(n))) return n;
    if(IMPLIED[fb]&&IMPLIED[fb].test(n)&&!has(n)) return cap1(b)+" "+n;
    if(has(n)) n=n.replace(new RegExp("(?:\\s*[-–|,]?\\s*\\b(?:by|from)\\s+)?\\b"+b.replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/\s+/g,"\\s+")+"\\b['’]?s?","i")," ").replace(/\s+/g," ").replace(/\s+,/g,",").replace(/^[\s,–|-]+|[\s,–|-]+$/g,"");
    return (b+" "+n).trim(); }
  function shortQuery(name){ var q=queryFromTitle(name), id=mpns(name).filter(function(x){ return x.length>=8; })[0];
    if(id){ var raw=String(name).split(/[\s,;()\[\]|]+/).filter(function(w){ return w.toLowerCase().replace(/[^a-z0-9]/g,"").indexOf(id)===0; })[0]; if(raw&&q.toLowerCase().indexOf(raw.toLowerCase())===-1) q+=" "+raw; }
    return q; }

  function RET(){ return typeof CameoRetailers!=="undefined"?CameoRetailers:null; }
  var DET=(typeof CameoDetectors!=="undefined")?CameoDetectors:(typeof require==="function"?(function(){ try{ return require("./detectors.js"); }catch(_){ return null; } })():null);
  var NOT_DECEPTIVE={"HR-03":1,"ERR":1,"PH-01":1,"MATCH":1};

  /* ---------- third-party price history ----------
     A history record applies to a listing when it is for the same shop (or names no shop) and its
     title matches the listing. Findings are tier "third-party": attributed to the site, never fact. */
  var SHOPWORD={amazon:/amazon\./,flipkart:/flipkart\./,croma:/croma\./,reliancedigital:/reliancedigital\./,vijaysales:/vijaysales\./,tatacliq:/tatacliq\./,myntra:/myntra\./};
  /* "Price history for Dell XPS 13" must not read as an accessory "for Dell XPS 13" */
  function histTitle(s){ return String(s||"").replace(/\b(?:price\s+(?:history|tracker|chart|drop|alert|graph|comparison|trend)|lowest\s+price|best\s+price|price\s+in\s+india)s?(?:\s+(?:for|of|in|on))?/gi," "); }
  var STORE_NAME={amazon:"Amazon",flipkart:"Flipkart",croma:"Croma",reliancedigital:"Reliance Digital",vijaysales:"Vijay Sales",tatacliq:"Tata CLiQ",myntra:"Myntra"};
  function storeName(s){ return STORE_NAME[s]||s; }
  function historyFor(x, H, query, exact){
    return (H||[]).filter(function(h){
      if(!h||!h.ok) return false;
      if(h.currency&&x.currency&&h.currency!==x.currency) return false;
      if(h.store){ var re=SHOPWORD[h.store]; if(!re||!re.test(base(x.host))) return false; }
      if(x.m&&x.grouped){ var hm=modelOf(histTitle(h.title||"")); if(!h.title||!sameModel(hm,x.m)||(x.m.chip&&hm.chip!==x.m.chip)) return false; }
      if(h.title&&query&&!(x.close?baseRel(histTitle(h.title),queryFromTitle(x.title),null,null):relevance(histTitle(h.title),query,null,exact)).ok) return false;   /* for a close match: the history of that product, not of the one typed */
      return true; }); }
  function historyFindings(x, H, query, cur, exact){
    var out=[], hs=historyFor(x,H,query,exact); if(!hs.length) return out;
    var h=hs[0], who=(h.label||h.site)+(h.store?" ("+storeName(h.store)+")":""), when=" · read "+new Date(h.at||Date.now()).toLocaleDateString();
    var was=(x._facts&&x._facts.was)||x.mrp||null, price=x.genuine!=null?x.cost.parts[0].amount:x.price;
    var np="This comes from "+(h.label||h.site)+"'s own tracking, not from Cameo Cart. It may follow a different seller or variant, or have gaps.";
    var parts=[]; if(h.lowest) parts.push("lowest "+m(h.lowest,cur)); if(h.average) parts.push("average "+m(h.average,cur)); if(h.highest) parts.push("highest "+m(h.highest,cur));
    var vsLow=h.lowest?(price-h.lowest)/h.lowest:null;
    out.push({id:"PH-01",name:"Price history found",tier:"third-party",
      evidence:who+": "+parts.join(" · ")+(h.lowestAt?" (lowest on "+new Date(h.lowestAt).toLocaleDateString()+")":"")+" · this listing "+m(price,cur)+when,
      detail:vsLow==null?"A price-history record was found for this product.":(vsLow<=0.01?"This price is at or below the lowest price on record.":"This price is "+pct(vsLow)+" above the lowest price on record."),
      notProven:np, history:{lowest:h.lowest,average:h.average,highest:h.highest,site:h.label||h.site,url:h.url}});
    if(was&&h.highest&&was>h.highest*1.02) out.push({id:"DP-03",name:"'Was' price is above the highest price on record",tier:"third-party",
      evidence:"Struck-through "+m(was,cur)+" · highest on record "+m(h.highest,cur)+" at "+who+when,
      detail:"The reference price used to show a discount is higher than any price "+(h.label||h.site)+" recorded for this product, so the discount is measured from a price it did not sell at.",
      notProven:np});
    var claims=(was&&was>price*1.03)||(x.findings||[]).some(function(f){ return f.id==="DP-15"; });
    if(claims&&h.average&&price>=h.average*0.98) out.push({id:"DP-03",name:"'Deal' is at or above its usual price",tier:"third-party",
      evidence:(was?"Shown as reduced from "+m(was,cur):"Shown with deal / urgency wording")+" · now "+m(price,cur)+" · average on record "+m(h.average,cur)+" at "+who+when,
      detail:"The page presents a discount or deal, but the price is not below the usual price on record.",
      notProven:np});
    return out; }
  function isFlag(f){ return f && !NOT_DECEPTIVE[f.id] && (f.tier==="observed"||f.tier==="history-backed"); }
  function union(a,b){ var out=[], seen={};
    (a||[]).concat(b||[]).forEach(function(f){ if(!f) return; var k=f.id+"|"+f.name; if(seen[k]!=null){ out[seen[k]]=f; return; } seen[k]=out.length; out.push(f); });
    return out; }
  function F(id,name,tier,evidence,detail,notProven){ return {id:id,name:name,tier:tier,evidence:evidence,detail:detail,notProven:notProven}; }

  /* genuine price for one listing, from its inspection (if any) */
  function costOf(x, ins, cur, cart){
    var c={parts:[], unknown:[], inspected:false, total:x.price, findings:[]};
    if(!ins||ins.failed||!ins.facts){
      c.parts.push({label:"price in search results",amount:x.price});
      c.unknown.push(ins&&ins.gate?"the shop showed a check or error page instead of the product page":ins&&ins.failed?"product page could not be read":"product page not inspected");
      if(x.offersOnly) c.offersOnly=true;
      return c; }
    var f=ins.facts; c.inspected=true; c.state=f.unavailable||null; c.noFeatured=!!f.noFeatured;
    c.blocked=f.deliveryBlocked||null; c.unclearSeller=!!(f.seller&&f.seller.kind==="unclear");
    var page=f.price>0&&(!f.currency||!x.currency||f.currency===x.currency)?f.price:null;
    /* the product page shows no price (unavailable, no featured offer, or none we could find): the search page's
       price is not used as if you could pay it, and the listing is not ranked */
    if(!page){ c.noPrice=true; c.total=null; c.parts.push({label:"price on the product page",amount:null});
      c.unknown.push(f.price>0?"a price in "+(x.currency||"the chosen currency")+" on the product page":"a price on the product page"); return c; }
    if(page&&x.sure!==false&&Math.abs(page-x.price)/x.price>0.02){   /* only a price that stood on its own on the search page can differ */
      c.findings.push(F("DP-12","Search result price differs from product page","observed",
        "Search card: "+m(x.price,cur)+" · Product page: "+m(page,cur)+" ("+(page>x.price?"+":"")+pct((page-x.price)/x.price)+").",
        page>x.price?"The price advertised in the search results is lower than the price on the product page.":"The product page is cheaper than the search result showed.",
        "This does not prove bait pricing; prices and variants can change between pages. It proves the two prices shown differ."));
    }
    c.parts.push({label:"price on product page",amount:page});
    if(typeof f.deliveryFee==="number"){ if(f.deliveryFee>0) c.parts.push({label:"delivery",amount:f.deliveryFee}); else c.freeDelivery=true; }
    else if(c.blocked){ /* the page says it does not deliver to you: nothing is undisclosed */ }
    else if(c.state){ /* it can't be bought there now, so no delivery cost is due either */ }
    else c.unknown.push(f.deliveryThreshold&&page&&page<f.deliveryThreshold?"delivery (below the free-delivery threshold)":"delivery");
    (f.fees||[]).forEach(function(x){ c.parts.push({label:x.label,amount:x.amount}); });
    /* the basket test put this very product, alone, in the shop's basket: costs that only showed up there belong to its price */
    if(cart&&page){ (cart.fees||[]).forEach(function(z){ if(!(f.fees||[]).some(function(y){ return y.label===z.label; })) c.parts.push({label:z.label+" (shown at the "+cart.stage+")",amount:z.amount}); });
      if(cart.delivery!=null&&typeof f.deliveryFee!=="number"&&!c.blocked&&!c.state){ c.unknown=c.unknown.filter(function(y){ return !/^delivery/.test(y); }); if(cart.delivery>0) c.parts.push({label:"delivery (shown at the "+cart.stage+")",amount:cart.delivery}); else c.freeDelivery=true; } }
    if((ins.findings||[]).some(function(z){ return z.costUnknown==="later"; })) c.unknown.push("costs the page says appear at checkout");
    c.traps=(ins.findings||[]).filter(function(z){ return z.trapCost; }).map(function(z){ return {label:z.evidence,amount:z.trapCost}; });
    c.total=c.parts.reduce(function(a,p){ return a+p.amount; },0);
    return c; }

  function analyse(list, o){
    o=o||{};
    var items=(list||[]).filter(function(r){ return r&&r.price>0; }).map(function(r){ return Object.assign({},r); });
    var unpriced=(list||[]).filter(function(r){ return !(r&&r.price>0); });
    /* price-comparison and review pages sell and deliver nothing: they are listed apart, never ranked or compared */
    var refers=function(r){ var i=(o.insp||{})[r.host+":"+r.asin]; return i&&i.facts&&i.facts.seller&&i.facts.seller.kind==="refers"?i.facts.seller:null; };
    var referrers=(list||[]).filter(function(r){ return r&&refers(r); }).map(function(r){ return Object.assign({},r,{refers:refers(r).links||[]}); });
    items=items.filter(function(r){ return !refers(r); }); unpriced=unpriced.filter(function(r){ return !(r&&refers(r)); });
    var cc={}; items.forEach(function(r){ var c=r.currency||"?"; cc[c]=(cc[c]||0)+1; });
    /* the currency you picked, else the one most listings use; amounts are never converted */
    var chosen=o.currency&&o.currency!=="any"?o.currency:null;
    var cur=chosen||Object.keys(cc).sort(function(a,b){return cc[b]-cc[a];})[0]||null;
    var A={currency:cur==="?"?null:cur, pick:null, runnerUp:null, storePick:null, nearPick:null, cleanPick:null, reasons:[], notes:[], ordered:[], skipped:[], others:[], referrers:referrers, verdict:null};
    var insp=o.insp||{}, reports=o.reports||{};
    var pool=items.filter(function(r){ return (r.currency||"?")===cur; });
    var foreign=items.filter(function(r){ return (r.currency||"?")!==cur; });
    if(referrers.length) A.notes.push(referrers.length+" page(s) only compare or review prices and sell nothing themselves; they are listed apart, not ranked.");
    if(foreign.length) A.notes.push(foreign.length+" listing(s) "+(chosen?"not priced in "+chosen+" (or with no currency shown)":"in another currency")+" were not compared. Amounts are never converted.");

    // same product across stores, else similar products
    var real=pool.filter(function(r){ return !r.manual; }), quotes=pool.filter(function(r){ return r.manual; });
    A.unrelated=[]; A.kit=o.query?wantKit(o.query):null; A.kitAsked=!!(A.kit&&kitOf(o.query));
    if(o.model){ quotes.forEach(function(r){ r.relNotes=[]; }); }   /* one model of a wider search: sorted out already */
    else if(o.query||(o.cat&&o.cat!=="any")){
      quotes.forEach(function(r){ r.relNotes=[]; });
      real=real.filter(function(r){
        if(r.anchor){ r.relNotes=[]; return true; }   /* the page you asked to verify is always compared */
        var rv=o.query?relevanceOf(r.title,r.url,o.query,o.cat,o.exact):{ok:true};
        /* the product page's own title and model number are more complete than a search card */
        var pf=o.query&&(insp[r.host+":"+r.asin]||{}).facts, pt=pf&&pf.title?pf.title+(pf.kit&&!kitOf(pf.title)?" ("+pf.kit+")":"")+(pf.mpn?" "+pf.mpn:""):null;
        if(pt){ var rp=relevanceOf(pt,r.url,o.query,o.cat,o.exact);
          if(rp.ok&&!rv.ok&&rv.soft) rv=rp;
          else if(rp.kitOnly&&(rv.ok||rv.kitOnly)&&!rv.sameModel) rv={ok:true, notes:["neither its title nor its page says whether it is "+kitWords(rp.kitOnly)]};
          else if(!rp.ok&&!rp.soft&&(rv.ok?!rv.sameModel:rv.soft)) rv={ok:false, reason:rp.reason.replace(/\.$/,"")+" (on its product page)."}; }
        r.relNotes=rv.notes||[]; r.unsureKit=null;
        if(rv.ok&&A.kit&&!rv.sameModel&&!kitOf(r.title)&&!(pt&&kitOf(pt))){ r.unsureKit=A.kit; if(!r.relNotes.some(function(z){ return /whether it is/.test(z); })) r.relNotes=r.relNotes.concat([(pt?"neither its title nor its page says":"its title doesn't say")+" whether it is "+kitWords(A.kit)]); }
        if(rv.ok){ var cm=catMismatch(r.title,o.cat); if(cm) rv={ok:false,reason:cm}; }
        r.close=null; if(rv.ok) return true; r.unrelated=rv.reason;
        if(o.query&&!catMismatch(r.title,o.cat)){ r.close=closeness(pt||r.title,r.url,o.query,o.cat); if(r.close) r.unrelated="Close, but different: "+r.close.text+"."; } r.unrelSoft=!pt&&specOnly(rv); A.unrelated.push(r); return false; });
      if(o.query) real=outliers(real,A,cur,o.query,insp);
      /* nothing is what was typed: the closest listings take its place, each marked with what differs. Not when a page's price is being verified */
      if(o.query&&!o.strict&&!real.length&&!quotes.length){
        var near=A.unrelated.filter(function(r){ return r.close&&!r.offersOnly; });
        if(near.length){ near=closest(near); A.unrelated=A.unrelated.filter(function(r){ return near.indexOf(r)===-1; });
          real=outliers(near,A,cur,o.query,insp); real.forEach(function(r){ r.unrelated=null; r.unrelSoft=false; r.relNotes=[]; }); A.closest=true; } }
      A.unrelated.forEach(function(r){ if(!/^Close, but/.test(r.unrelated||"")) r.close=null; });
      if(A.unrelated.length) A.notes.push(A.unrelated.length+" listing(s) didn't match "+(o.query?"“"+o.query+"”":"the product type")+" and were set aside (see below).");
      if(!real.length&&!quotes.length){ A.others=A.unrelated.concat(foreign,unpriced); A.ordered=A.others; A.notes.unshift(o.query?"No listing matched “"+o.query+"”."+(A.unrelated.some(function(r){ return r.close; })?" Close matches are listed below with what differs.":" Try fewer or different words."):"No listing matched the product type you picked."); A.verdict=verdictOf(A,null,[],o); return A; }
    }
    /* a search that fits several models: each gets its own comparison and its own best deal */
    if(o.query&&!o.model&&!o.strict&&!o.exact&&!A.closest&&real.length>1&&!real.some(function(r){ return unitAllowed(r.title,o.cat,guessCat(o.query),r.url,o.query)&&qtyOf(r); })){
      var G=models(real,insp); if(G.length>1) return byModel(A,G,quotes,foreign,unpriced,o); real.forEach(function(r){ r.vague=null; }); }
    var groups=[];
    real.forEach(function(r){ r._t=toks(r.title);
      for(var i=0;i<groups.length;i++) if(same(groups[i].t,r._t)){ groups[i].items.push(r); return; }
      groups.push({t:r._t,items:[r]}); });
    groups.sort(function(a,b){ return stores(b.items)-stores(a.items) || b.items.length-a.items.length; });
    var focus, mode;
    /* with a typed search, every listing that matched it is the product you asked for: compare them all,
       and point out specs you didn't type (storage, CPU…) where listings differ */
    if(o.query && real.length){ focus=real; mode=(groups.length===1&&stores(real)>=2)?"same":"query"; }
    else if(groups.length && stores(groups[0].items)>=2){ focus=groups[0].items; mode="same"; }
    else { focus=real; mode="similar"; }
    var rest=real.filter(function(r){ return focus.indexOf(r)===-1; });
    var P=focus.concat(quotes);
    A.others=rest.concat(A.unrelated,foreign,unpriced);
    if(!P.length){ A.notes.unshift("No listing with a readable price was found."); A.verdict=verdictOf(A,null,[],o); return A; }

    /* genuine price first, so "typical price" and discount honesty are judged on what you would pay */
    var qcat=o.query?guessCat(o.query):null;
    P.forEach(function(x){
      var ins=insp[x.host+":"+x.asin]||null; x._ins=ins;
      x.cost=x.manual?{parts:[{label:"shop quote",amount:x.price}],unknown:[],inspected:false,total:x.price,findings:[],quote:true}:costOf(x,ins,cur,(o.carts||{})[x.host+":"+x.asin]);
      x.genuine=x.cost.total;
      x.q=unitAllowed(x.title,o.cat,qcat,x.url,o.query)?qtyOf(x):null;
      x.unitCost=x.q&&x.genuine!=null?x.genuine/x.q.n:null; x.unit=x.genuine!=null?unitOf(x.genuine,x.q):null;
    });
    /* pack sizes differ (1 kg vs 5 kg): compare by unit price, in the unit most listings state */
    var dims={}; P.forEach(function(x){ if(!x.q) return; var d=dims[x.q.d]=dims[x.q.d]||{n:0,sizes:{}}; d.n++; d.sizes[x.q.n]=1; });
    var D=Object.keys(dims).sort(function(a,b){ return dims[b].n-dims[a].n; })[0]||null;
    A.byUnit=!!(D&&dims[D].n>=2&&Object.keys(dims[D].sizes).length>=2); A.unitDim=A.byUnit?D:null;
    function val(y){ return y.genuine==null?null:A.byUnit?(y.q&&y.q.d===D?y.unitCost:null):y.genuine; }
    var cmp=P.filter(function(y){ return val(y)!=null; });
    var prices=cmp.map(val), median=med(prices);
    var mrps=P.filter(function(r){return r.mrp>r.price;}).map(function(r){return r.mrp;}), medMrp=med(mrps);
    var ref=null; focus.forEach(function(r){ r.adj=adjusted(r); if(r.adj!=null&&(!ref||r.reviews>ref.reviews)) ref=r; });
    var refAdj=ref?ref.adj:null;

    P.forEach(function(x){
      x.channel=x.channel||"online"; x.offline=x.channel!=="online";
      x.adj=adjusted(x);
      x.revState=x.manual?"assumed":(x.adj==null?"none":(x.reviews<30?"thin":"ok"));
      x.susp=x.rating>=4.8 && x.reviews>0 && x.reviews<50;
      var ins=x._ins; delete x._ins;
      x.findings=union(ins?union(ins.findings,ins.retestFindings):[],x.cost.findings);
      x.code=(ins&&ins.facts&&ins.facts.code)||null; x._facts=ins&&ins.facts; x.findings=union(x.findings,historyFindings(x,o.history,o.query,cur,o.exact)); delete x._facts;
      x.history=(x.findings.filter(function(f){ return f.id==="PH-01"; })[0]||{}).history||null;
      if(x.relNotes&&x.relNotes.length) x.findings.push({id:"MATCH",name:"Part of your search is not confirmed",tier:"heuristic",
        evidence:x.relNotes.join("; ")+" · title: "+String(x.title||"").slice(0,120),detail:"The listing matches your search, but this detail is not stated in its title.",
        notProven:"This does not prove it is a different configuration. Check the product page."});
      if((x.vague||[]).length) x.findings.push({id:"MATCH",name:"The model is not fully stated",tier:"heuristic",evidence:"Not stated: "+x.vague.join(", ")+" · title: "+String(x.title||"").slice(0,120),
        detail:"It is listed with the only model it fits. Listings that state everything come first.",notProven:"This does not prove that it is another model. Check the product page."});
      if(x.close) x.findings.push({id:"MATCH",name:"Not exactly what you typed",tier:"observed",evidence:x.close.text+" · title: "+String(x.title||"").slice(0,120),
        detail:"Nothing that was read matches your search, so the closest listings are shown.",notProven:"This does not prove that no shop sells the product you typed."});
      x.retested=!!(ins&&ins.retested); x.resets=(ins&&ins.retestFindings||[]).filter(function(z){ return /^DP-0[12]$|^DP-22$/.test(z.id)&&!(ins.findings||[]).some(function(y){ return y.id===z.id&&y.name===z.name; }); });
      x.flags=x.findings.filter(isFlag);
      x.reports=reports[base(x.host)]||[];
      x.save=cmp.length>1&&val(x)!=null?(median-val(x))/median:null;
      var cl=x.mrp>x.price?(x.mrp-x.price)/x.mrp:null; x.claimed=cl;
      x.disc=cl==null?"none":(cl>=0.6||(mrps.length>=2&&x.mrp>1.15*medMrp))?"inflated":
        (cl>=0.05&&x.save!=null&&x.save>=0.02)?(cl>x.save+0.15?"overstated":"genuine"):"unverified";
      /* a nearby store's website, asked about your pincode, is the most specific answer; then what the product page says */
      if(x.near&&x.near.status==="unavailable") x.skip="Its website says it is not available "+(x.near.how==="live"?"where you are":"at your pincode "+x.near.pin)+" (“"+x.near.text+"”).";
      else if(x.cost.blocked&&!(x.near&&x.near.status==="available")) x.skip="Not delivered to your location: its product page says “"+x.cost.blocked.text+"”"+(x.cost.blocked.place?" (delivery location set there: "+x.cost.blocked.place+")":"")+".";
      else if(x.cost.noPrice) x.skip="Its product page shows no price"+(x.cost.state?": it says “"+x.cost.state+"”":"")+". The "+m(x.price,cur)+" on the search page is not used.";
      else if(x.cost.state) x.skip="Its product page says “"+x.cost.state+"”, so it can't be bought there right now.";
      else if(x.cost.offersOnly) x.skip="The search page shows no regular price, only other sellers' offers from "+m(x.price,cur)+" (they can be used or refurbished), and its product page was not read.";
      else if(x.loc&&x.loc.status==="unavailable") x.skip=(x.loc.method==="live"?"Where you are"+(x.loc.pin?" ("+x.loc.pin+")":""):"At pincode "+(x.loc.pin||"—"))+" its website says: “"+x.loc.text+"”.";
      else if(o.channel==="stores" && !x.offline) x.skip="Online-only shop (you asked for shops with a physical store).";
      else if(x.cost.unclearSeller&&x.web&&!x.anchor) x.skip="No Buy or Add to cart button, basket, stock line or delivery terms were found on its page, so it may not sell this itself.";
      else if(x.susp) x.skip="Rating looks too good for so few reviews.";
      else if(x.revState==="none" && refAdj!=null && mode==="similar") x.skip="No review data to compare with "+(ref.store||ref.host)+".";
      else if(mode!=="similar" && ref && x!==ref && x.reviews>=30 && x.rating && ref.rating && x.rating<ref.rating-0.3) x.skip="Clearly weaker rating than the same product at "+(ref.store||ref.host)+" ("+x.rating+"★ vs "+ref.rating+"★).";
      else if(mode==="similar" && x.adj!=null && refAdj!=null && x.adj<refAdj-0.1) x.skip="Reviews weaker than "+(ref.store||ref.host)+" ("+x.adj.toFixed(2)+" vs "+refAdj.toFixed(2)+" adjusted).";
    });

    var ok=P.filter(function(x){return !x.skip;});
    var seen=function(y){ return y.cost.inspected||y.cost.quote; }, anySeen=ok.some(seen);
    /* genuine price first (unit price when pack sizes differ; a listing with no stated pack size goes after);
       inside a band of 0.5% (₹350 on ₹70,000 is not worth a worse shop) prefer fully known costs, then fewer deceptive-pattern findings, then an honest discount, then reviews */
    ok.sort(function(a,b){
      if(!(a.vague||[]).length!==!(b.vague||[]).length) return (a.vague||[]).length?1:-1;
      if(!a.unsureKit!==!b.unsureKit) return a.unsureKit?1:-1;   /* a listing that doesn't say how many sticks goes after those that do */
      if(anySeen&&seen(a)!==seen(b)) return seen(a)?-1:1;
      var va=val(a), vb=val(b);
      if((va==null)!==(vb==null)) return va==null?1:-1;
      if(va==null){ va=a.genuine; vb=b.genuine; }
      var lo=Math.min(va,vb);
      if(Math.abs(va-vb)/lo>=TIE) return va-vb;
      var ka=a.cost.unknown.length?0:1, kb=b.cost.unknown.length?0:1;
      if(ka!==kb) return kb-ka;
      var fa=Math.min(3,a.flags.length), fb=Math.min(3,b.flags.length);
      if(fa!==fb) return fa-fb;
      var sa=(a.disc==="genuine"?2:0)+(a.offer?1:0), sb=(b.disc==="genuine"?2:0)+(b.offer?1:0);
      return (sb-sa) || ((b.adj||0)-(a.adj||0)) || (a.genuine-b.genuine); });
    A.skipped=P.filter(function(x){return x.skip;}).sort(function(a,b){return (a.genuine!=null?a.genuine:a.price)-(b.genuine!=null?b.genuine:b.price);});
    var unseenCheaper=anySeen?ok.filter(function(y){ return !seen(y)&&ok[0]&&seen(ok[0])&&y.genuine<ok[0].genuine; }).length:0;
    if(unseenCheaper) A.notes.push(unseenCheaper+" listing(s) look cheaper on a search page, but their product pages were not read, so they are listed after the ones that were. Open them to check.");
    A.ordered=ok.concat(A.skipped,A.others);
    A.mode=mode; A.median=median; A.ref=ref; A.val=val;
    if(A.byUnit){ var noPack=P.filter(function(y){ return val(y)==null; }).length;
      A.notes.push("Pack sizes differ, so listings are ranked by unit price (genuine price ÷ quantity, per "+(D==="g"?"kg":D==="ml"?"litre":"piece")+")."+(noPack?" "+noPack+" listing(s) don't state a comparable pack size and are ranked after them; their unit price is not guessed.":"")); }
    if(refAdj==null) A.notes.push("No listing had review data, so reviews could not be compared.");
    if(mode==="query"){
      var qs={}; qtoks(o.query).forEach(function(w){ qs[w]=1; });
      ok.forEach(function(y){ y.specs=qtoks(y.title).filter(function(w){ return SPEC.test(w)&&!qs[w]&&!/^[345]g$/.test(w); }).filter(function(w,i,a){ return a.indexOf(w)===i; })
        .map(function(w){ return w.replace(/^([\d.]+)(gb|tb|mb|mp|mah|hz|w)$/,function(_,n,u){ return n+(u==="mah"?"mAh":u==="hz"?"Hz":u.toUpperCase()); }); }); });
      var sig={}; ok.forEach(function(y){ sig[y.specs.slice().sort().join(",")]=1; });
      A.specsDiffer=Object.keys(sig).length>1;
      if(!o.model) A.notes.push("All "+ok.length+" listing(s) "+(A.closest?"closest to":"matching")+" “"+o.query+"” are compared"+(A.specsDiffer?"; details you didn't type (storage, CPU, size…) differ between them — check each title.":"."));
    }
    if(mode==="similar") A.notes.push("No product appeared in two shops, so these are different products ranked on price and reviews.");
    if(!ok.length){ A.notes.unshift("Every priced listing failed a check — see the skipped list."); A.verdict=verdictOf(A,P,[],o); return A; }

    var x=A.pick=ok[0]; A.runnerUp=ok[1]||null;
    if(!x.offline) A.storePick=ok.filter(function(y){return y.offline;})[0]||null;
    /* a shop with a branch near your pincode whose website did not say "not available" there */
    if(!x.near) A.nearPick=ok.filter(function(y){ return y.near&&y.near.status!=="unavailable"; })[0]||null;
    if(A.nearPick&&A.nearPick===A.storePick) A.storePick=null;
    var R=A.reasons;
    if(x.close) R.push("Not exactly what you typed: "+x.close.text+".");
    if(x.unsureKit) R.push("Check before you buy: "+(x.cost.inspected?"neither its title nor its page says":"its title doesn't say")+" whether it is "+kitWords(x.unsureKit)+" or a kit that adds up to the same size.");
    var inspected=ok.filter(function(y){ return y.cost.inspected; }).length;
    if(A.byUnit&&val(x)!=null) R.push("Lowest unit price: "+m2(x.unit.per,cur)+x.unit.unit+" (pack "+x.unit.pack+", genuine price "+m(x.genuine,cur)+")."+
      (A.runnerUp&&val(A.runnerUp)!=null&&val(A.runnerUp)>val(x)?" Saves "+m((val(A.runnerUp)-val(x))*x.q.n,cur)+" on this pack size compared with "+(A.runnerUp.store||A.runnerUp.host)+".":""));
    var low=ok.filter(function(y){ return y!==x&&val(y)!=null&&val(x)!=null&&val(y)<val(x)-0.005&&(!anySeen||seen(y))&&!y.unsureKit&&!(y.vague||[]).length; }).sort(function(a,b){ return val(a)-val(b); })[0];
    if(low&&!A.byUnit) R.push("Costs "+m(x.genuine-low.genuine,cur)+" more than the very lowest ("+m(low.genuine,cur)+" at "+(low.store||low.host)+"), and does better on known costs, findings or reviews.");
    else if(o.model) R.push(ok.length===1?"The only listing of this model that was read and can be recommended"+(inspected?" (its product page was inspected).":"."):"Lowest genuine price among "+ok.length+" listings of this model, leaving out listings with a clearly weaker rating"+(inspected?" ("+inspected+" product page"+(inspected===1?"":"s")+" inspected).":"."));
    else if(ok.length===1&&mode!=="similar") R.push("The only listing "+(A.closest?"close to":"of")+" “"+(o.query||x.title)+"” that was read and can be recommended"+(inspected?" (its product page was inspected).":"."));
    else R.push((mode==="same"?"Lowest genuine price among "+ok.length+" listing(s) of this product":mode==="query"?"Lowest genuine price among "+ok.length+" listing(s) "+(A.closest?"closest to":"matching")+" “"+o.query+"”":"Lowest genuine price among "+ok.length+" similar listing(s)")+(mode==="similar"?" with equal or better reviews":", leaving out listings with a clearly weaker rating")+(inspected?" ("+inspected+" product page"+(inspected===1?"":"s")+" inspected).":"."));
    var cp=x.cost.parts.map(function(p){ return m(p.amount,cur)+" "+p.label; }).join(" + ");
    if(x.cost.quote) R.push("Shop quote you entered: "+m(x.price,cur)+".");
    else if(x.cost.parts.length>1) R.push("Genuine price "+m(x.genuine,cur)+" = "+cp+"."+(x.cost.unknown.length?" Not disclosed: "+x.cost.unknown.join(", ")+".":""));
    else R.push("Genuine price "+(x.cost.unknown.length?"at least ":"")+m(x.genuine,cur)+(x.cost.freeDelivery?" with free delivery":"")+"."+(x.cost.unknown.length?" Not disclosed: "+x.cost.unknown.join(", ")+".":""));
    if(x.cost.inspected){
      if(x.flags.length) R.push("Product page check: "+x.flags.length+" deceptive-pattern finding"+(x.flags.length===1?"":"s")+" ("+x.flags.slice(0,4).map(function(z){ return z.name; }).join("; ")+(x.flags.length>4?"; …":"")+"). Evidence, not an accusation — see below.");
      else R.push("Product page check: no observed deceptive pattern. That is not proof the page is honest.");
      if(x.retested) R.push(x.resets.length?"Reload test: "+x.resets.map(function(z){ return z.name.toLowerCase(); }).join("; ")+".":"Reload test: countdown, stock claim and price held steady on a second load.");
      (x.cost.traps||[]).forEach(function(t){ R.push("Untick before paying: a pre-selected extra adds "+m(t.amount,cur)+"."); });
    }
    if(mode==="query"&&A.specsDiffer) R.push("This listing states: "+(x.specs.length?x.specs.join(", "):"no other specs in its title")+". Other matching listings state different specs, so compare like with like.");
    if(x.unit&&!A.byUnit) R.push("Unit price "+m2(x.unit.per,cur)+x.unit.unit+" (pack "+x.unit.pack+(x.qtyUnit?", as you entered it":", from the title")+").");
    if(x.site&&x.site.state==="running"&&x.site.read){ var sf=(x.site.findings||[]).filter(isFlag); R.push("Website check of "+x.site.root+": "+(sf.length?sf.length+" pattern"+(sf.length===1?"":"s")+" on "+x.site.read+" page(s) ("+sf.slice(0,3).map(function(z){ return z.name; }).join("; ")+(sf.length>3?"; …":"")+").":"no listed pattern on "+x.site.read+" page(s) read.")+(x.site.cart&&x.site.cart.state==="done"?" Its basket"+(x.site.cart.checkout?" and checkout page were":" was")+" tested, too.":"")); }
    if(x.near) R.push(nearText(x.near));
    else if(x.loc&&x.loc.status!=="unchecked") R.push(locText(x.loc));
    if(x.reports.length) R.push("Your own reports for "+(x.store||x.host)+": "+x.reports.length+" (user-reported, shown below).");
    if(x.history){ var hh=x.history, pp=x.cost.parts[0].amount;
      R.push("Price history ("+hh.site+", third-party): "+[hh.lowest?"lowest "+m(hh.lowest,cur):"",hh.average?"average "+m(hh.average,cur):"",hh.highest?"highest "+m(hh.highest,cur):""].filter(Boolean).join(", ")+
        (hh.lowest?" — this price is "+(pp<=hh.lowest*1.01?"at the lowest on record.":pct((pp-hh.lowest)/hh.lowest)+" above the lowest."):"."));
      x.findings.filter(function(f){ return f.id==="DP-03"&&f.tier==="third-party"; }).forEach(function(f){ R.push("Fake-discount warning (third-party history): "+f.name+"."); }); }
    if(x.source) R.push("Found via "+x.source+".");
    if(x.save!=null) R.push(A.byUnit?(x.save>0.005?pct(x.save)+" below the typical unit price ("+m2(A.unitDim==="pcs"?median:median*1000,cur)+(A.unitDim==="g"?"/kg":A.unitDim==="ml"?"/L":"/pc")+") across the listings read.":"About the typical unit price across shops."):
      (x.save>0.005?pct(x.save)+" below the typical genuine price ("+m(median,cur)+") across the listings read.":"About the typical genuine price across shops ("+m(median,cur)+")."));
    if(x.revState==="assumed") R.push("Shop quote: reviews assumed to match the online listings of this product.");
    else if(x.adj!=null) R.push("Reviews: "+x.rating+"★ from "+x.reviews.toLocaleString()+" ratings (adjusted "+x.adj.toFixed(2)+")"+(x.revState==="thin"?" — few reviews, treat with care.":"."));
    else R.push("No review data on this listing.");
    if(x.disc==="genuine") R.push("Discount looks genuine: "+pct(x.claimed)+" off the listed price, and it is below other shops’ prices.");
    else if(x.disc==="overstated") R.push("Cheaper than other shops ("+pct(x.save)+" below the typical genuine price), but the page claims "+pct(x.claimed)+" off: its ‘was’ price overstates the saving.");
    else if(x.disc==="inflated") R.push("Warning: the listed ‘was’ price looks inflated ("+pct(x.claimed)+" off claimed). Judge it on the price paid.");
    else if(x.disc==="unverified") R.push("Claims "+pct(x.claimed)+" off, but other shops’ prices don’t confirm it.");
    else R.push("No discount claimed; the price itself is the deal.");
    if(x.offer) R.push("Offer shown: “"+x.offer+"” — not included in the price, check the terms.");
    R.push(x.channel==="offline"?"Buy in the shop.":x.channel==="both"?"Online, and this shop has physical stores — check pickup or in-store price.":"Online only.");
    if(!x.unsureKit){ var us=ok.filter(function(y){ return y.unsureKit&&y.genuine!=null&&y.genuine<x.genuine; }).sort(function(a,b){ return a.genuine-b.genuine; })[0];
      if(us) A.notes.push((us.store||us.host)+" is cheaper at "+m(us.genuine,cur)+", but it doesn't say whether it is "+kitWords(us.unsureKit)+" or a kit that adds up to the same size. Ask before you buy it."); }
    /* a listing whose page shows no price, or a search card with only other sellers' offers, is not "cheaper": it has no price */
    var cheap=A.skipped.filter(function(y){ return !y.cost.noPrice&&!y.cost.offersOnly; })[0];
    if(cheap&&!A.byUnit){ var c=cheap, cg=c.genuine!=null?c.genuine:c.price; if(cg<x.genuine) A.notes.push("Cheaper but not recommended: "+(c.store||c.host)+" at "+m(cg,cur)+" — "+c.skip); }
    if(x.flags.length>=2){
      var clean=ok.filter(function(y){ return y!==x&&y.cost.inspected&&!y.flags.length&&val(y)!=null&&val(x)!=null&&val(y)<=val(x)*1.03; })[0];
      if(clean) A.cleanPick=clean;
    }
    var lowAd=A.byUnit?[]:P.filter(function(y){ return !y.manual&&y.price<x.price&&y.cost.inspected&&y.genuine!=null&&y.genuine>x.genuine; });
    if(lowAd.length) A.notes.push(lowAd.length+" listing(s) advertised a lower price than the pick, but cost more once the product page was read.");
    A.verdict=verdictOf(A,P,ok,o);
    return A;
  }
  function byModel(A, G, quotes, foreign, unpriced, o){
    var all=[]; A.mode="models"; A.groups=[];
    G.forEach(function(g){ g.items.forEach(function(r){ r.grouped=true; r.group=g.label; r.m=Object.assign({},r.m); });
      var B=analyse(g.items,Object.assign({},o,{model:g.label,history:o.history})); B.ordered.forEach(function(x){ x.group=g.label; });
      A.groups.push({label:g.label, own:!!g.own, n:B.ordered.length, shops:stores(B.ordered), A:B}); all=all.concat(B.ordered); });
    var price=function(g){ return g.A.pick?g.A.pick.genuine:Infinity; }; A.groups.sort(function(a,b){ return price(a)-price(b); });
    all=[]; A.groups.forEach(function(g){ all=all.concat(g.A.ordered); });
    var first=(A.groups[0]||{}).A||{}; A.pick=first.pick||null; A.runnerUp=null; A.reasons=first.reasons||[]; A.val=function(y){ return y.genuine; };
    A.groups.forEach(function(g){ A.skipped=A.skipped.concat(g.A.skipped); });
    if(quotes.length){ var Q=analyse(quotes,Object.assign({},o,{model:"quotes"})); A.quotes=Q.ordered; all=all.concat(Q.ordered); }
    A.others=A.unrelated.concat(foreign,unpriced); A.ordered=all.concat(A.others);
    A.notes.push("“"+o.query+"” fits "+A.groups.length+" models, so each has its own best deal. Prices of different models are not compared with each other.");
    A.verdict=verdictOf(A,all,all.filter(function(x){ return !x.skip; }),o); return A; }

  /* Searching for one model ("Galaxy Z Fold 6"), a listing priced far below every other match is almost always an
     accessory, a part or a used item that slipped past the words: it is set aside (and shown, with the reason).
     Not applied when pack sizes differ (they are compared per kg / L) or to a page you asked to verify. */
  function outliers(real, A, cur, query, insp){
    if(!qtoks(query).some(function(w){ return /\d/.test(w)&&!SPEC.test(w); })) return real;
    insp=insp||{};
    /* the price compared is the product page's when it was read; a listing with no price on its page, or with only
       other sellers' offers, is left to its own clearer reason */
    var pg=function(r){ var i=insp[r.host+":"+r.asin]; return i&&i.facts?(i.facts.price>0?i.facts.price:null):r.price; };
    var cand=real.filter(function(r){ return !r.anchor&&!r.manual&&!r.offersOnly&&pg(r)!=null; });
    if(cand.length<2||cand.filter(function(r){ return qtyOf(r); }).length>=2) return real;
    var drop=[];
    cand.forEach(function(r){
      var others=cand.filter(function(y){ return y!==r; }).map(pg), md=med(others);
      if(md&&pg(r)<md*(others.length>=2?0.3:0.15)) drop.push({r:r,md:md}); });
    if(!drop.length||drop.length>=cand.length) return real;
    drop.forEach(function(d){ d.r.unrelated="Price far below the other listings that match ("+m(pg(d.r),cur)+" against a typical "+m(d.md,cur)+"): most likely an accessory, a part or a used item. Open it to check."; A.unrelated.push(d.r); });
    return real.filter(function(r){ return !drop.some(function(d){ return d.r===r; }); }); }
  /* what a website said once your location was set on it (live location or pincode) */
  function locText(l){
    var how=l.method==="live"?"set with the website’s own “Use my current location”":l.method==="already"?"already set on the website":
      l.method==="after-reload"?"set in the website’s location box":l.method==="pincode"?"typed into its pincode box":"";
    var q="“"+String(l.text||"").trim()+"”"+(/[.!?]$/.test(String(l.text||"").trim())?"":".");
    var lead=(l.method==="live"?"Where you are"+(l.pin?" ("+l.pin+")":""):"At pincode "+(l.pin||"—"))+(how?", "+how+",":"");
    return (l.status==="available"||l.status==="unavailable"?lead+" its website says: "+q:
      l.status==="unclear"?"Your location was set on its website"+(how?" ("+how+")":"")+", but it gave no clear answer about delivery.":
      "Your location was not set on its website"+(l.why?": "+l.why:"."))+" Stock is not verified by Cameo Cart."; }
  function m2(n,c){ try{ return new Intl.NumberFormat(undefined,{style:"currency",currency:c||"INR",maximumFractionDigits:n<100?2:0}).format(n); }catch(_){ return String(Math.round(n*100)/100); } }
  function nearText(n){
    var q="“"+String(n.text||"").trim()+"”"+(/[.!?]$/.test(String(n.text||"").trim())?"":".");   /* no double full stop after a quote */
    var live=n.how==="live", at=live?"where you are":"at your pincode";
    return "Store near "+(live?"you":n.pin)+": "+n.store+(n.km!=null?" ("+n.km.toFixed(1)+" km)":"")+". "+
      (n.status==="available"?"Its website says it is available "+at+": "+q:n.status==="unavailable"?"Its website says it is not available "+at+": "+q:
       n.status==="unclear"?"Its website gave no clear answer for "+(live?"your location":"your pincode")+".":"Availability "+at+" was not checked.")+" Stock is not verified by Cameo Cart.";
  }

  /* ---------- is the exact product sold anywhere else, as far as was read? ----------
     none: no listing of it was read; unsure: only listings that don't say how many sticks; unbuyable: listed, but every page
     says it can't be bought or delivered; found. It is about what was read, never a claim that no shop has it. */
  function availOf(A, P, o){
    if(!o.query) return null;
    var X=A.closest?[]:(P||[]).filter(function(y){ return !y.anchor&&!y.manual&&!y.close; }), hosts=function(l){ var s=[]; l.forEach(function(y){ var n=y.store||base(y.host); if(s.indexOf(n)===-1) s.push(n); }); return s; };
    var can=X.filter(function(y){ return !(y.cost&&(y.cost.state||y.cost.blocked||y.cost.noPrice))&&!(y.near&&y.near.status==="unavailable")&&!(y.loc&&y.loc.status==="unavailable"); });
    var near=(A.closest?(P||[]).filter(function(y){ return y.close; }):[]).concat((A.unrelated||[]).filter(function(y){ return y.close; })).sort(function(a,b){ return a.close.score-b.close.score; });
    var sure=X.filter(function(y){ return !y.unsureKit; });
    return {state:!X.length?(o.blind?"blind":"none"):!can.length?"unbuyable":!sure.length?"unsure":"found", n:X.length, shops:hosts(X), can:hosts(can), kit:A.kit, kitAsked:A.kitAsked, near:near.slice(0,4), anchor:!!((P||[]).concat(A.others||[],A.referrers||[]).filter(function(y){ return y.anchor; })[0])}; }

  /* ---------- verdict for "Verify this price": the page you were on, against what the research found ---------- */
  function verdictOf(A, P, ok, o){
    A.avail=availOf(A,P,o);
    var rf=(A.referrers||[]).filter(function(y){ return y.anchor; })[0];
    if(rf){ var c0=(ok||[]).filter(function(y){ return y.genuine!=null; })[0], V0={anchor:rf, lines:[], tone:"neutral", headline:"This site doesn't sell it"};
      var rs=((((o.insp||{})[rf.host+":"+rf.asin]||{}).facts||{}).seller||{}), bx=(rs.box?rf.refers:[]).filter(function(l){ return l.price>0&&!/out of|sold|unavail/i.test(l.stock||""); }).sort(function(a,b){ return a.price-b.price; }), bcur=(((o.insp||{})[rf.host+":"+rf.asin]||{}).facts||{}).currency||rf.currency||null;
      if(bx.length){
        var low=bx[0], at=bx.filter(function(l){ return l.price===low.price; }).map(function(l){ return l.shop; });
        V0.headline="Lowest price shown on this page: "+m(low.price,bcur||A.currency)+" at "+at.join(" and ");
        V0.lines.push("This website doesn't sell it itself. It shows these shops' prices: "+rf.refers.filter(function(l){ return l.price>0; }).map(function(l){ return l.shop+" "+m(l.price,bcur||A.currency)+(l.stock?" (“"+l.stock+"”)":""); }).join(", ")+". Delivery cost is not disclosed there.");
        var q1=qtyOf({title:rf.title}), q2=c0&&qtyOf(c0), sizes=q1&&q2&&q1.d===q2.d?Math.abs(q1.n-q2.n)/Math.max(q1.n,q2.n)<=0.021:null;
        if(c0&&bcur&&A.currency&&bcur!==A.currency) V0.lines.push("The page's prices are in "+bcur+", the listings found in "+A.currency+". Amounts are never converted, so they are not compared.");
        else if(c0&&sizes===false) V0.lines.push("The best listing found is another pack size ("+packText(q2)+", this page: "+packText(q1)+"). Per unit: "+m2(unitOf(c0.genuine,q2).per,A.currency)+unitOf(c0.genuine,q2).unit+" there, "+m2(unitOf(low.price,q1).per,A.currency)+unitOf(low.price,q1).unit+" at the lowest price on this page (delivery not included).");
        else if(c0&&!q1!==!q2) V0.lines.push("Only one of the two titles states a pack size ("+packText(q1||q2)+"), so the best listing found ("+m(c0.genuine,A.currency)+") is not compared with these prices.");
        else if(c0){ var dd=(low.price-c0.genuine)/low.price, sure=!c0.cost.unknown.length;
          if(dd>0.02&&sure){ V0.tone="warn"; V0.headline="Cheaper elsewhere: "+m(c0.genuine,A.currency)+" at "+(c0.store||c0.host); V0.lines.push("That is "+m(low.price-c0.genuine,A.currency)+" ("+pct(dd)+") less than the lowest price shown on this page."); }
          else if(dd>0.02) V0.lines.push("The best listing found is "+m(low.price-c0.genuine,A.currency)+" less before the costs it doesn't disclose.");
          else if(dd>=-0.02) V0.lines.push("The best listing found costs about the same as the lowest price on this page.");
          else V0.lines.push("Nothing cheaper was found than the lowest price on this page. That price does not include delivery."); }
        else V0.lines.push("No other shop's listing of this product was found to compare with."); }
      else V0.lines.push("It shows prices from other shops or reviews products; it takes no orders and delivers nothing itself. So there is no delivery cost, stock or genuine price to check here.");
      if(!bx.length&&rf.refers.length) V0.lines.push("Its links lead to: "+rf.refers.map(function(l){ return l.shop+(l.price?" ("+m(l.price,rf.currency||A.currency)+" shown)":""); }).join(", ")+". Open the shop's own page and verify the price there.");
      if(c0){ V0.cheapest=c0; V0.openCheapest=true; V0.lines.push("Best shop listing this research found: "+(c0.store||c0.host)+" at "+m(c0.genuine,A.currency)+(c0.cost.unknown.length?" or more (not disclosed: "+c0.cost.unknown.join(", ")+")":"")+"."); }
      V0.limits=(bx.length?"The page's shop prices come from the shops through a widget and can be out of date":"Prices on comparison sites can be out of date")+". Nothing is concluded about them."; return V0; }
    var all=(P||[]).concat(A.others||[]), x=all.filter(function(y){ return y.anchor; })[0];
    if(!x) return null;
    var cur=A.currency, V={anchor:x, lines:[], tone:"neutral", headline:""};
    var xi=(o.insp||{})[x.host+":"+x.asin], xf=xi&&xi.facts||{}, best0=(ok||[]).filter(function(y){ return y!==x&&y.genuine!=null&&y.price>0; })[0];
    if((xf.deliveryBlocked||xf.unavailable)&&(!P||P.indexOf(x)===-1||x.genuine==null)){   /* no price on the page, and it says why */
      V.tone="warn"; V.headline=xf.deliveryBlocked?"Not delivered to your location":"Can't be bought there right now";
      V.lines.push(xf.deliveryBlocked?"The page says: “"+xf.deliveryBlocked.text+"”"+(xf.deliveryBlocked.place?" (delivery location set there: "+xf.deliveryBlocked.place+")":"")+".":"The page says: “"+xf.unavailable+"”.");
      if(!(xf.price>0)) V.lines.push("It shows no price, so there is nothing to compare.");
      if(best0){ V.cheapest=best0; V.openCheapest=true; V.lines.push("Best shop listing this research found: "+(best0.store||best0.host)+" at "+m(best0.genuine,A.currency)+(best0.cost.unknown.length?" or more (not disclosed: "+best0.cost.unknown.join(", ")+")":"")+"."); }
      V.limits="It is the page's own statement at the location set there. It may differ for another address."; return V; }
    if(!P||P.indexOf(x)===-1||x.genuine==null){
      V.headline="This page's price could not be compared";
      V.lines.push(!(x.price>0)?"No price could be read from the page.":(x.currency||"?")!==(cur||"?")?"The page is priced in "+(x.currency||"an unknown currency")+"; the other listings are in "+(cur||"another currency")+". Amounts are never converted.":"The page's listing could not be compared.");
      V.limits="Nothing is concluded about this price."; return V; }
    var val=A.val||function(y){ return y.genuine; }, vx=val(x);
    var others=P.filter(function(y){ return y!==x&&val(y)!=null&&!y.cost.state&&!y.cost.blocked&&!y.cost.unclearSeller&&!y.cost.offersOnly&&!(y.loc&&y.loc.status==="unavailable")&&!(y.near&&y.near.status==="unavailable"); }).sort(function(a,b){ return val(a)-val(b); });
    var unit=A.byUnit?function(v){ return m2(A.unitDim==="pcs"?v:v*1000,cur)+(A.unitDim==="g"?"/kg":A.unitDim==="ml"?"/L":"/pc"); }:function(v){ return m(v,cur); };
    V.lines.push("This page: genuine price "+(x.cost.unknown.length?"at least ":"")+m(x.genuine,cur)+(Math.abs(x.genuine-x.price)>0.5?" (advertised "+m(x.price,cur)+")":"")+(x.unit?" · "+m2(x.unit.per,cur)+x.unit.unit:"")+".");
    if(vx==null){ V.headline="Pack size not stated on this page"; V.lines.push("Other listings are compared by unit price, but this page states no pack size, so its unit price is not guessed."); }
    else if(!others.length){ V.headline=A.avail&&A.avail.state==="blind"?"Could not be compared with other shops":A.avail&&A.avail.state==="unbuyable"?"Listed elsewhere, but not for sale there now":"This exact product isn’t available anywhere else I checked";
      V.lines.push(A.avail&&A.avail.state==="blind"?"No other shop and no web search could be read, so this says nothing about whether others sell it.":A.avail&&A.avail.state==="unbuyable"?"The exact product was found at "+A.avail.shops.join(", ")+", but the pages say it can't be bought or delivered there right now, so this price could not be compared.":"None of the shops and web results read has the exact product on this page, so its price could not be compared."+(A.avail&&A.avail.near.length?" Similar products were found, but they are not the same one: "+A.avail.near[0].close.text+".":"")); }
    else {
      var c=others[0], d=(vx-val(c))/val(c);
      V.cheapest=c; V.diff=d; V.count=others.length+1;
      if(d>0.02){ V.tone="warn"; V.headline="Cheaper elsewhere";
        V.lines.push(pct(d)+" more than "+(c.store||c.host)+" at "+unit(val(c))+(A.byUnit?"":" — "+m(vx-val(c),cur)+" more")+(c.skip?" (that listing is not recommended: "+c.skip+")":"")+"."); }
      else { V.tone="good"; V.headline=d<-0.005?"Lowest price found":"About the lowest price found";
        V.lines.push(d<-0.005?pct(-d)+" below the next cheapest listing ("+(c.store||c.host)+", "+unit(val(c))+").":"Within 2% of the cheapest of "+V.count+" listings read ("+(c.store||c.host)+", "+unit(val(c))+")."); }
      if(A.median&&x.save!=null) V.lines.push(x.save>0.005?pct(x.save)+" below the typical price across the listings read.":x.save<-0.005?pct(-x.save)+" above the typical price across the listings read.":"About the typical price across the listings read.");
    }
    if(x.cost.blocked){ V.tone="warn"; V.headline="Not delivered to your location";
      V.lines.unshift("The page says: “"+x.cost.blocked.text+"”"+(x.cost.blocked.place?" (delivery location set there: "+x.cost.blocked.place+")":"")+". The price only helps you if that changes."); V.openCheapest=!!(others&&others.length); if(V.openCheapest) V.cheapest=others[0]; }
    if(x.history){ var h=x.history, pp=x.cost.parts[0].amount;
      V.lines.push("Price history ("+h.site+", third-party): "+[h.lowest?"lowest "+m(h.lowest,cur):"",h.average?"average "+m(h.average,cur):"",h.highest?"highest "+m(h.highest,cur):""].filter(Boolean).join(", ")+
        (h.lowest?" — this price is "+(pp<=h.lowest*1.01?"at the lowest on record.":pct((pp-h.lowest)/h.lowest)+" above the lowest on record."):".")); }
    else V.lines.push("No price-history record matching this shop and product was read.");
    var dp=(x.findings||[]).filter(function(f){ return f.id==="DP-03"&&f.tier==="third-party"; });
    if(x.disc==="inflated"||x.disc==="overstated"||dp.length){
      /* the price may still be the lowest found: keep that headline, but say the discount claim is the problem (amber, not red) */
      if(V.tone==="good"){ V.tone="neutral"; V.headline+=" — but the discount claim does not hold up"; } else V.tone="warn";
      V.discount=x.disc==="inflated"?"The ‘was’ price looks inflated ("+pct(x.claimed)+" off claimed).":x.disc==="overstated"?"The discount shown ("+pct(x.claimed)+" off) is bigger than the saving against other shops.":dp[0].name+" (third-party history).";
      V.lines.push("Discount check: "+V.discount+dp.slice(x.disc==="inflated"||x.disc==="overstated"?0:1).map(function(f){ return " "+f.name+" (third-party)."; }).join("")); }
    else if(x.disc==="genuine") V.lines.push("Discount check: the "+pct(x.claimed)+" off is backed by other shops’ prices.");
    else if(x.disc==="unverified") V.lines.push("Discount check: claims "+pct(x.claimed)+" off, but other shops’ prices don’t confirm it.");
    if(x.flags&&x.flags.length) V.lines.push(x.flags.length+" deceptive-pattern finding"+(x.flags.length===1?"":"s")+" on the page: "+x.flags.slice(0,3).map(function(f){ return f.name; }).join("; ")+(x.flags.length>3?"; …":"")+".");
    if(x.cost.unknown.length) V.lines.push("Not disclosed: "+x.cost.unknown.join(", ")+".");
    V.limits="Based on "+((others.length||0)+1)+" listing(s) read just now and any third-party price history found. It does not prove what you will pay at checkout, that any shop has stock, or why a price is set as it is.";
    return V;
  }
  return {analyse:analyse, adjusted:adjusted, isFlag:isFlag, union:union, relevance:relevance, relevanceOf:relevanceOf, closeness:closeness, closest:closest, cleanQuery:cleanQuery, isLong:isLong, histTitle:histTitle, storeName:storeName,
    catMismatch:catMismatch, isFullName:isFullName, specOnly:specOnly, brandFor:brandFor, withBrand:withBrand, exactName:exactName, shortQuery:shortQuery, mpns:mpns, guessCat:guessCat, CAT_LABEL:CAT_LABEL, baseQty:baseQty, unitOf:unitOf, packText:packText, queryFromTitle:queryFromTitle, nearText:nearText,
    locText:locText, unitAllowed:unitAllowed, catSignals:catSignals, modelOf:modelOf, sameModel:sameModel, modelLabel:modelLabel, models:models, wantKit:wantKit, kitOf:kitOf, kitWords:kitWords, dominantCurrency:function(l){ var c={}; (l||[]).forEach(function(r){ if(r.currency) c[r.currency]=(c[r.currency]||0)+1; });
    return Object.keys(c).sort(function(a,b){return c[b]-c[a];})[0]||null; }};
})();
if (typeof module!=="undefined"&&module.exports) module.exports=CameoAnalysis;
