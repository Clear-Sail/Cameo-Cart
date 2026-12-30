/* Cameo Cart — helper.js v3.8.0 (the "Financial helper" tab)
   Everything here is worked out in this sidebar from what you type. The only thing it downloads is a table of currency
   rates (every currency against the US dollar): your amounts, and which currencies you look at, never leave this device. */
var CameoHelper = (function(){
  "use strict";
  /* "₹1,299.50", "1,00,000", "10 %" -> a number; empty -> null; anything else ("1,50", "abc", "-5") -> NaN */
  function num(s){
    var t=String(s==null?"":s).replace(/rs\.?|inr|[₹$£€%\s\u00a0\u202f]/gi,""); if(!t) return null;
    if(t.indexOf(",")!==-1){ if(!/^\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$|^\d{1,3},\d{3}(\.\d+)?$/.test(t)) return NaN; t=t.replace(/,/g,""); }
    return /^\d*\.?\d+$|^\d+\.$/.test(t)?parseFloat(t):NaN; }
  function r2(n){ return Math.round((n+Number.EPSILON*Math.max(1,Math.abs(n)))*100)/100; }
  function pct(n){ return (Math.round(n*10)/10)+"%"; }
  function badNum(v){ return v!=null&&!(v>=0&&isFinite(v)); }

  /* ---------- best deal finder: the table in the Smart Shopping guide ----------
     Offline Final = Offline Price × (1 − Offline Discount), Online Final = Online Price × (1 − Online Discount) (+ delivery),
     Difference = Offline Final − Online Final: positive = online is cheaper, negative = offline is cheaper. */
  function deal(x){
    var o={}, p=[["offP","offline price"],["onP","online price"],["offD","offline discount"],["onD","online discount"],["deliv","delivery charge"]], v={};
    for(var i=0;i<p.length;i++){ v[p[i][0]]=num(x[p[i][0]]); if(badNum(v[p[i][0]])) return {err:"The "+p[i][1]+" is not a number."}; }
    if((v.offD||0)>100||(v.onD||0)>100) return {err:"A discount can't be more than 100%."};
    o.offFinal=v.offP==null?null:r2(v.offP*(1-(v.offD||0)/100));
    o.onItem=v.onP==null?null:r2(v.onP*(1-(v.onD||0)/100));
    o.deliv=v.deliv||0; o.onFinal=o.onItem==null?null:r2(o.onItem+o.deliv); o.v=v;
    if(o.offFinal==null||o.onFinal==null) return o;
    o.diff=r2(o.offFinal-o.onFinal);
    o.go=o.offFinal<o.onFinal?"offline":o.onFinal<o.offFinal?"online":"equal";
    o.text=o.go==="offline"?"Go Offline!":o.go==="online"?"Go Online!":"Prices are Equal";
    o.best=Math.min(o.offFinal,o.onFinal); return o; }
  function totals(list){
    var t={best:0,off:0,on:0,n:0};
    (list||[]).forEach(function(x){ var d=deal(x); if(d.err||d.best==null) return; t.n++; t.best+=d.best; t.off+=d.offFinal; t.on+=d.onFinal; });
    t.best=r2(t.best); t.off=r2(t.off); t.on=r2(t.on); return t; }

  /* ---------- deal decoder ---------- */
  function decodeMrp(x){
    var mrp=num(x.mrp), now=num(x.now), cl=num(x.claim), other=num(x.other);
    if([mrp,now,cl,other].some(badNum)) return {err:"One of these is not a number."};
    if(!(mrp>0)||now==null) return null;
    var o={save:r2(mrp-now), real:(mrp-now)/mrp*100, lines:[], tone:"good"};
    if(now>mrp) return {save:o.save, real:o.real, tone:"warn", head:"Not a discount", lines:["The price now is higher than the MRP / “was” price."]};
    o.head="Real discount: "+pct(o.real);
    if(cl!=null){ if(cl>100) return {err:"A discount can't be more than 100%."};
      if(cl-o.real>1){ o.tone="warn"; o.lines.push("The shop says "+pct(cl)+" off, but these two prices give "+pct(o.real)+"."); }
      else if(o.real-cl>1) o.lines.push("You get a little more than the "+pct(cl)+" the shop says.");
      else o.lines.push("The "+pct(cl)+" the shop says matches its two prices."); }
    if(other!=null&&other>0){
      if(now>=other){ o.tone="warn"; o.head=now>other?"Dearer than other shops":"No real saving"; o.vs=r2(other-now); o.elsewhere=true;
        o.lines.push("“"+pct(o.real)+" off” is measured from the MRP. Other shops sell it for less or the same, so against them you save nothing. A high MRP that is always “slashed” makes a normal price look like a deal."); }
      else { o.vs=r2(other-now); o.elsewhere=true; o.lines.push("Against the price in other shops the saving is "+pct((other-now)/other*100)+". That is the number to trust, not the % off the MRP."); } }
    else o.lines.push("To see if it is a real deal, add the price other shops ask. The MRP alone can be set high.");
    return o; }
  function decodeFree(x){
    var p=num(x.price), b=num(x.buy), g=num(x.free); if([p,b,g].some(badNum)) return {err:"One of these is not a number."};
    if(!(p>0)||!(b>=1)||!(g>=1)) return null;
    if(b%1||g%1) return {err:"Use whole numbers for how many you buy and get free."};
    return {tone:"good", head:"Really "+pct(g/(b+g)*100)+" off", each:r2(p*b/(b+g)), pay:r2(p*b), n:b+g,
      lines:["You pay for "+b+" and take home "+(b+g)+". It saves money only if you will use all "+(b+g)+" before they expire."]}; }
  function decodeCombo(x){
    var c=num(x.combo), raw=String(x.parts||"").trim(); if(badNum(c)) return {err:"The combo price is not a number."};
    if(!(c>0)||!raw) return null;
    var l=raw.split(/\s*[+;\n]\s*/).filter(Boolean).map(num); if(l.some(function(n){ return n==null||badNum(n); })) return {err:"Write the separate prices with + between them, for example 120 + 80 + 60."};
    var sum=r2(l.reduce(function(a,b){ return a+b; },0)), s=r2(sum-c); if(!(sum>0)) return null;
    if(s>0) return {tone:"good", head:"The combo saves "+pct(s/sum*100), sum:sum, save:s, n:l.length, lines:["Only if you need all "+l.length+" items. Leave out the ones you don't need from the list above and check again."]};
    return {tone:"warn", head:s===0?"The combo saves nothing":"The combo costs more", sum:sum, save:s, n:l.length, lines:["Buying the items one by one costs "+(s===0?"the same":"less")+"."]}; }

  /* ---------- unit price ---------- */
  var UNITS={g:["w",1],kg:["w",1000],ml:["v",1],l:["v",1000],pcs:["c",1],dozen:["c",12]};
  function unitRow(x){
    var p=num(x.price), q=num(x.qty), k=num(x.packs), u=UNITS[x.unit]; if(k==null) k=1;
    if([p,q,k].some(badNum)) return {err:"not a number"};
    if(!(p>0)||!(q>0)||!(k>0)||!u) return null;
    var base=p/(q*k*u[1]);   /* per g, per ml, per piece */
    return {dim:u[0], base:base, big:u[0]==="c"?base:base*1000, small:u[0]==="c"?null:base*100,
      bigUnit:{w:"kg",v:"L",c:"piece"}[u[0]], smallUnit:{w:"100 g",v:"100 ml",c:null}[u[0]]}; }
  function unitCompare(rows){
    var r=(rows||[]).map(unitRow), ok=r.map(function(x,i){ return x&&!x.err?{i:i,x:x}:null; }).filter(Boolean), dims={};
    ok.forEach(function(o){ dims[o.x.dim]=1; });
    var out={rows:r, mixed:Object.keys(dims).length>1, best:null, worst:null};
    if(ok.length<2||out.mixed) return out;
    ok.sort(function(a,b){ return a.x.base-b.x.base; });
    var a=ok[0], b=ok[ok.length-1];
    if((b.x.base-a.x.base)/b.x.base<0.0005) out.equal=true;
    else { out.best=a.i; out.worst=b.i; out.less=(b.x.base-a.x.base)/b.x.base*100; }
    return out; }

  /* ---------- budget ---------- */
  function budget(b,list){
    var amt=num(b.amount), t=totals(list), spent=b.useList!==false?t.best:0, bad=false;
    (b.lines||[]).forEach(function(l){ var v=num(l.amt); if(badNum(v)) bad=true; else spent+=v||0; });
    spent=r2(spent); if(badNum(amt)) return {err:"The budget is not a number."};
    return {amount:amt, spent:spent, left:amt==null?null:r2(amt-spent), used:amt>0?spent/amt*100:null, bad:bad, list:t}; }

  /* ---------- currency ----------
     The first service that answers with a sound table is used; the next ones are only tried when it doesn't. */
  var ISO="AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG".split(" ");
  function table(o){
    var out={}, n=0; ISO.forEach(function(c){ var v=o&&(o[c]!=null?o[c]:o[c.toLowerCase()]); v=typeof v==="number"?v:NaN; if(v>0&&isFinite(v)){ out[c]=v; n++; } });
    out.USD=1; if(n<15) throw new Error("no usable rate table in the answer"); return out; }
  /* this table still carries the old Syrian pound (100 old = 1 new since 2026): no rate is better than one 100 times off */
  var FAWAZ=function(j){ if(!j||!j.usd) throw new Error("no usable rate table in the answer"); return {rates:table(Object.assign({},j.usd,{syp:null})), day:String(j.date||"").slice(0,10)||null}; };
  var SOURCES=[
    {id:"er-api", name:"ExchangeRate-API", home:"https://www.exchangerate-api.com", url:"https://open.er-api.com/v6/latest/USD",
      read:function(j){ if(!j||j.result!=="success"||j.base_code!=="USD") throw new Error(j&&j["error-type"]?String(j["error-type"]):"no usable rate table in the answer");
        return {rates:table(j.rates), day:j.time_last_update_unix?new Date(j.time_last_update_unix*1000).toISOString().slice(0,10):null}; }},
    {id:"currency-api", name:"currency-api (jsDelivr)", home:"https://github.com/fawazahmed0/exchange-api", url:"https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json", read:FAWAZ},
    {id:"currency-api-2", name:"currency-api (Cloudflare)", home:"https://github.com/fawazahmed0/exchange-api", url:"https://latest.currency-api.pages.dev/v1/currencies/usd.min.json", read:FAWAZ},
    {id:"frankfurter", name:"Frankfurter (European Central Bank)", home:"https://frankfurter.dev", url:"https://api.frankfurter.dev/v1/latest?base=USD",
      read:function(j){ if(!j||j.base!=="USD") throw new Error("no usable rate table in the answer"); return {rates:table(j.rates), day:j.date||null}; }}];
  async function getRates(fetchJson, errText, progress){
    var tried=[];
    for(var i=0;i<SOURCES.length;i++){ var s=SOURCES[i];
      if(progress) progress(s);
      try{ var a=s.read(await fetchJson(s.url,null,12000)); return {ok:true, rates:a.rates, day:a.day, at:Date.now(), id:s.id, tried:tried}; }
      catch(e){ var w=errText(e); tried.push(s.name+" ("+(/NetworkError|Failed to fetch/i.test(w)?"could not be reached":w)+")"); } }
    return {ok:false, tried:tried}; }
  function convert(amount,from,to,rates){
    var a=rates&&rates[from], b=rates&&rates[to]; if(!(a>0)||!(b>0)||amount==null||!isFinite(amount)) return null;
    return {rate:b/a, back:a/b, value:amount*(b/a)}; }

  return {num:num, r2:r2, pct:pct, deal:deal, totals:totals, decodeMrp:decodeMrp, decodeFree:decodeFree, decodeCombo:decodeCombo,
    unitRow:unitRow, unitCompare:unitCompare, budget:budget, SOURCES:SOURCES, table:table, getRates:getRates, convert:convert, ISO:ISO};
})();
if(typeof module!=="undefined") module.exports=CameoHelper;

/* ================= the tab itself (uses sidebar.js's $, esc, money, read, write, toast, fetchJson, errText, setHTML) ================= */
if(typeof document!=="undefined"&&document.getElementById("pane-helper")) (function(){
  "use strict";
  var M=CameoHelper, H={}, R=null, busy=false, saveT=null, edit=null, sec="compare";
  var BLANK=function(){ return {v:1, cur:null, list:[], form:{}, deal:{kind:"mrp"}, unit:[{unit:"g"},{unit:"g"}], budget:{amount:"",useList:true,lines:[]}, conv:{amount:"1",from:"USD",to:"INR"}}; };
  function all(s,root){ return Array.prototype.slice.call((root||document).querySelectorAll(s)); }
  function save(){ clearTimeout(saveT); saveT=setTimeout(function(){ saveT=null; write({"cc.helper":H}); },250); }
  function saveNow(){ clearTimeout(saveT); saveT=null; return write({"cc.helper":H}); }
  function cur(){ return H.cur||(S.settings.currency&&S.settings.currency!=="any"?S.settings.currency:"INR"); }
  function m(n){ return money(n,cur()); }
  function kv(k,v,cls){ return '<div class="kv"><span class="k">'+esc(k)+'</span><span class="v'+(cls?" "+cls:"")+'">'+v+'</span></div>'; }
  function vals(root,names){ var o={}; names.forEach(function(n){ var e=root.querySelector('[data-f="'+n+'"]'); if(e) o[n]=e.value; }); return o; }
  function fill(root,o){ all("[data-f]",root).forEach(function(e){ if(document.activeElement===e) return; var v=o[e.dataset.f]; e.value=v==null?(e.tagName==="SELECT"?(e.options[0]||{}).value||"":""):v; }); }
  function names(){ try{ return new Intl.DisplayNames(undefined,{type:"currency"}); }catch(_){ return null; } }

  /* ---------- which section is open ---------- */
  function show(id){ sec=id;
    all("#hChips .chip").forEach(function(c){ var on=c.dataset.hs===id; c.classList.toggle("sel",on); c.setAttribute("aria-pressed",on?"true":"false"); });
    all(".hsec").forEach(function(x){ x.classList.toggle("hidden",x.id!=="h-"+id); });
    if(id==="currency") freshRates(false);
    if(id==="budget") drawBudget(); }
  $("#hChips").addEventListener("click",function(e){ var c=e.target.closest("[data-hs]"); if(c) show(c.dataset.hs); });

  /* ---------- 1. price comparison ---------- */
  var F=["item","offP","offD","onP","onD","deliv"];
  function dealBox(d,where){
    var lo=d.go==="offline", ln=d.go==="online";
    return kv("Offline final price",esc(m(d.offFinal)),lo?"best":"")+kv("Online final price"+(d.deliv?" (with "+m(d.deliv)+" delivery)":""),esc(m(d.onFinal)),ln?"best":"")+
      kv("Difference (offline − online)",esc((d.diff<0?"−":"")+m(Math.abs(d.diff))))+
      '<div class="go '+d.go+'"'+(where?' id="'+where+'"':'')+'>'+esc(d.text)+(d.go==="equal"?"":" <span>"+esc("You save "+m(Math.abs(d.diff)))+"</span>")+'</div>'; }
  function drawForm(){
    var d=M.deal(H.form), box=$("#hDeal");
    if(d.err) setHTML(box,'<p class="skipnote">'+esc(d.err)+'</p>');
    else if(d.go) setHTML(box,dealBox(d,"hGo"));
    else setHTML(box,'<p class="fine">Enter the offline and the online price. Leave a discount empty if there is none.</p>');
    $("#hAdd").disabled=!d.go; $("#hAdd").textContent=edit?"Save changes":"Add to my list"; }
  function drawList(){
    var t=M.totals(H.list);
    $("#hCount").textContent=String(H.list.length);
    setHTML($("#hList"),H.list.map(function(x){ var d=M.deal(x); if(d.err||!d.go) return "";
      var line=function(lbl,p,di,f,best,extra){ return '<div class="hl'+(best?' best':'')+'"><span>'+lbl+'</span><span>'+esc(m(p))+(di?' − '+esc(M.pct(di)):'')+(extra||'')+'</span><b>'+esc(m(f))+'</b></div>'; };
      return '<div class="hitem"><div class="st">'+esc(x.item||"Item")+'</div>'+line("Offline",d.v.offP,d.v.offD,d.offFinal,d.go==="offline")+line("Online",d.v.onP,d.v.onD,d.onFinal,d.go==="online",d.deliv?" + "+esc(m(d.deliv))+" delivery":"")+
        '<div class="hfoot"><span class="go '+d.go+'">'+esc(d.text)+'</span><span class="fine">Difference '+esc((d.diff<0?"−":"")+m(Math.abs(d.diff)))+'</span>'+
        '<button class="mini" type="button" data-hedit="'+esc(x.id)+'">Edit</button><button class="mini" type="button" data-hdel="'+esc(x.id)+'">Delete</button></div></div>'; }).join("")+
      (t.n>1?'<div class="card tight">'+kv("Each item where it is cheapest",esc(m(t.best)),"best")+kv("Everything offline",esc(m(t.off)))+kv("Everything online",esc(m(t.on)))+'</div>':""));
    $("#hEmpty").classList.toggle("hidden",H.list.length>0); }
  $("#hForm").addEventListener("input",function(){ H.form=vals($("#hForm"),F); drawForm(); save(); });
  $("#hForm").addEventListener("keydown",function(e){ if(e.key==="Enter"&&!$("#hAdd").disabled){ e.preventDefault(); $("#hAdd").click(); } });
  $("#hAdd").addEventListener("click",function(){
    H.form=vals($("#hForm"),F); if(!M.deal(H.form).go) return;
    var x=Object.assign({},H.form), i=edit?H.list.findIndex(function(y){ return y.id===edit; }):-1;
    x.item=String(x.item||"").trim().slice(0,120)||"Item "+(i>=0?i+1:H.list.length+1);
    x.id=i>=0?edit:Date.now().toString(36)+Math.random().toString(36).slice(2,5);
    if(i>=0) H.list[i]=x; else H.list.push(x);
    edit=null; H.form={}; $("#hAdd").blur(); all("[data-f]",$("#hForm")).forEach(function(e){ e.value=""; }); drawForm(); drawList(); drawBudget(); saveNow(); toast(i>=0?"Changed.":"Added to your list."); });
  $("#hClear").addEventListener("click",function(){ edit=null; H.form={}; all("[data-f]",$("#hForm")).forEach(function(e){ e.value=""; }); drawForm(); save(); });
  $("#hList").addEventListener("click",function(e){
    var ed=e.target.closest("[data-hedit]"), dl=e.target.closest("[data-hdel]");
    if(ed){ var x=H.list.filter(function(y){ return y.id===ed.dataset.hedit; })[0]; if(!x) return; edit=x.id; H.form={}; F.forEach(function(k){ H.form[k]=x[k]; }); fill($("#hForm"),H.form); drawForm(); $("#hForm").scrollIntoView({behavior:"smooth",block:"center"}); }
    if(dl){ H.list=H.list.filter(function(y){ return y.id!==dl.dataset.hdel; }); if(edit===dl.dataset.hdel) edit=null; drawForm(); drawList(); drawBudget(); saveNow(); toast("Deleted."); } });

  /* ---------- 2. deal decoder ---------- */
  var DF={mrp:["mrp","now","claim","other"], free:["price","buy","free"], combo:["combo","parts"]};
  function drawDecoder(){
    var k=H.deal.kind||"mrp"; all("[data-dk2]").forEach(function(x){ x.classList.toggle("hidden",x.dataset.dk2!==k); });
    var v=H.deal[k]||{}, o=k==="mrp"?M.decodeMrp(v):k==="free"?M.decodeFree(v):M.decodeCombo(v), h="";
    if(!o) h='<p class="fine">Fill in the boxes to see what the offer is really worth.</p>';
    else if(o.err) h='<p class="skipnote">'+esc(o.err)+'</p>';
    else { h='<h3>'+esc(o.head)+'</h3>';
      if(k==="mrp"){ h+=kv("Off the MRP / “was” price",esc(o.save<0?"none":m(o.save)+" ("+M.pct(o.real)+")")); if(o.elsewhere) h+=kv("Against other shops",esc(o.vs>0?"saves "+m(o.vs):o.vs<0?"costs "+m(-o.vs)+" more":"same price")); }
      if(k==="free") h+=kv("You pay",esc(m(o.pay)+" for "+o.n))+kv("Real price of one",esc(m(o.each)));
      if(k==="combo") h+=kv("Bought separately ("+o.n+" items)",esc(m(o.sum)))+kv(o.save>=0?"Combo saves":"Combo costs more by",esc(m(Math.abs(o.save))));
      h+=o.lines.map(function(x){ return '<p>'+esc(x)+'</p>'; }).join(""); }
    var box=$("#hDecode"); box.className="verdict "+(o&&!o.err?(o.tone==="warn"?"warn":"good"):"neutral"); setHTML(box,h); }
  $("#h-decoder").addEventListener("input",function(e){
    if(e.target.id==="hKind") H.deal.kind=e.target.value;
    else { var k=H.deal.kind||"mrp"; H.deal[k]=vals(document.querySelector('[data-dk2="'+k+'"]'),DF[k]); }
    drawDecoder(); save(); });

  /* ---------- 3. unit price ---------- */
  function rowHtml(x,i){
    var u=[["g","g"],["kg","kg"],["ml","ml"],["l","L"],["pcs","pieces"],["dozen","dozen"]];
    return '<div class="hrowu" data-u="'+i+'"><div class="lbl">Pack '+(i+1)+(H.unit.length>2?' <button class="mini" type="button" data-udel="'+i+'" aria-label="Remove pack '+(i+1)+'">Remove</button>':'')+'</div>'+
      '<div class="row"><label>Price<input type="text" inputmode="decimal" data-f="price" value="'+esc(x.price||"")+'"></label><label>Size of one pack<input type="text" inputmode="decimal" data-f="qty" value="'+esc(x.qty||"")+'"></label></div>'+
      '<div class="row"><label>Unit<select data-f="unit">'+u.map(function(y){ return '<option value="'+y[0]+'"'+(x.unit===y[0]?" selected":"")+'>'+y[1]+'</option>'; }).join("")+'</select></label><label>Packs you get<input type="text" inputmode="decimal" data-f="packs" placeholder="1" value="'+esc(x.packs||"")+'"></label></div>'+
      '<div class="ures"></div></div>'; }
  function drawUnitRows(){ $("#hUnits").innerHTML=H.unit.map(rowHtml).join(""); $("#hUAdd").disabled=H.unit.length>=6; drawUnit(); }
  function drawUnit(){
    var c=M.unitCompare(H.unit);
    all(".hrowu").forEach(function(el,i){ var x=c.rows[i], b=el.querySelector(".ures"); el.classList.toggle("best",c.best===i);
      b.textContent=!x?"":x.err?"One of these is not a number.":unitMoney(x.big)+" per "+x.bigUnit+(x.small!=null?" · "+unitMoney(x.small)+" per "+x.smallUnit:"")+(c.best===i?" · cheapest":""); });
    var box=$("#hUnitOut"), t="", n=c.rows.filter(function(x){ return x&&!x.err; }).length;
    if(c.mixed) t='<p class="skipnote">These packs can\'t be compared: use weight (g, kg) for all of them, or volume (ml, L), or pieces.</p>';
    else if(c.best!=null) t='<h3>Pack '+(c.best+1)+' has the lowest unit price</h3><p>'+esc(M.pct(c.less))+' less per '+esc(c.rows[c.best].bigUnit)+' than pack '+(c.worst+1)+'. A bigger pack saves money only if you finish it within its shelf life.</p>';
    else if(c.equal) t='<h3>Same unit price</h3><p>Choose by quality, shelf life and how much you need.</p>';
    else t='<p class="fine">Enter the price and size of '+(n?"one more pack":"two packs")+' to compare them.</p>';
    box.className="verdict "+(c.best!=null?"good":"neutral"); setHTML(box,t); }
  function unitMoney(n){ try{ return new Intl.NumberFormat(undefined,{style:"currency",currency:cur(),maximumFractionDigits:n<1?4:2}).format(n); }catch(_){ return String(M.r2(n)); } }
  $("#hUnits").addEventListener("input",function(e){ var el=e.target.closest("[data-u]"); if(!el) return; H.unit[+el.dataset.u]=vals(el,["price","qty","unit","packs"]); drawUnit(); save(); });
  $("#hUnits").addEventListener("click",function(e){ var x=e.target.closest("[data-udel]"); if(x){ H.unit.splice(+x.dataset.udel,1); drawUnitRows(); save(); } });
  $("#hUAdd").addEventListener("click",function(){ if(H.unit.length<6){ H.unit.push({unit:(H.unit[H.unit.length-1]||{}).unit||"g"}); drawUnitRows(); save(); } });
  $("#hUReset").addEventListener("click",function(){ H.unit=BLANK().unit; drawUnitRows(); save(); });

  /* ---------- 4. budget ---------- */
  function drawBudget(){
    var b=H.budget, o=M.budget(b,H.list), h="";
    if(document.activeElement!==$("#hBudget")) $("#hBudget").value=b.amount||"";
    $("#hUseList").checked=b.useList!==false;
    $("#hUseTxt").textContent="Count the best prices from my price comparison list ("+o_n(o)+")";
    setHTML($("#hLines"),(b.lines||[]).map(function(l,i){ return '<div class="hl"><span>'+esc(l.name)+'</span><span></span><b>'+esc(m(M.num(l.amt)))+'</b><button class="mini" type="button" data-bdel="'+i+'" aria-label="Remove '+esc(l.name)+'">✕</button></div>'; }).join(""));
    if(o.err) h='<p class="skipnote">'+esc(o.err)+'</p>';
    else { h=kv("Planned spending",esc(m(o.spent)));
      if(o.amount!=null){ var over=o.left<0; h+=kv("Budget",esc(m(o.amount)))+kv(over?"Over budget by":"Left",esc(m(Math.abs(o.left))),over?"nd2":"best")+
        '<div class="meter'+(over?" over":"")+'"><i style="width:'+Math.min(100,Math.round(o.used||(o.spent>0?100:0)))+'%"></i></div>'+(o.used!=null?'<p class="fine">'+esc(M.pct(o.used))+' of the budget used.</p>':""); }
      else h+='<p class="fine">Enter your budget to see what is left.</p>';
      if(b.useList!==false&&o.list.n){ var dear=M.r2(Math.max(o.list.off,o.list.on)-o.list.best); if(dear>0) h+='<p class="fine">Buying each listed item where it is cheapest saves '+esc(m(dear))+' against buying them all '+(o.list.off>=o.list.on?"offline":"online")+'.</p>'; } }
    setHTML($("#hBudOut"),h); }
  function o_n(o){ var n=o.list?o.list.n:0; return n+" item"+(n===1?"":"s")+(n?", "+m(o.list.best):""); }
  $("#hBudget").addEventListener("input",function(e){ H.budget.amount=e.target.value; drawBudget(); save(); });
  $("#hUseList").addEventListener("change",function(e){ H.budget.useList=e.target.checked; drawBudget(); save(); });
  function addLine(){ var n=$("#hLineName").value.trim().slice(0,80), a=M.num($("#hLineAmt").value); if(!(a>0)){ toast("Enter an amount."); return; }
    H.budget.lines=(H.budget.lines||[]).concat([{name:n||"Other spending",amt:String(a)}]); $("#hLineName").value=""; $("#hLineAmt").value=""; drawBudget(); saveNow(); }
  $("#hLineAdd").addEventListener("click",addLine);
  $("#hLineAmt").addEventListener("keydown",function(e){ if(e.key==="Enter"){ e.preventDefault(); addLine(); } });
  $("#hLines").addEventListener("click",function(e){ var x=e.target.closest("[data-bdel]"); if(x){ H.budget.lines.splice(+x.dataset.bdel,1); drawBudget(); saveNow(); } });

  /* ---------- 5. currency converter ---------- */
  function fmtCur(n,c){ try{ var o={style:"currency",currency:c}; if(n!==0&&Math.abs(n)<1) o.maximumSignificantDigits=4; return new Intl.NumberFormat(undefined,o).format(n); }catch(_){ return M.r2(n)+" "+c; } }
  function drawOptions(){
    var dn=names(), have=R?Object.keys(R.rates).sort():["INR","USD"], first=["INR","USD","EUR","GBP","AED","SAR","SGD","AUD","CAD","JPY"].filter(function(c){ return have.indexOf(c)!==-1; });
    var list=first.concat(have.filter(function(c){ return first.indexOf(c)===-1; }));
    ["cFrom","cTo"].forEach(function(id){ var el=$("#"+id), want=H.conv[id==="cFrom"?"from":"to"];
      el.innerHTML=list.map(function(c){ var n=""; try{ n=dn?dn.of(c):""; }catch(_){} return '<option value="'+c+'">'+c+(n&&n!==c?" — "+esc(n):"")+'</option>'; }).join("");
      el.value=list.indexOf(want)!==-1?want:(id==="cFrom"?"USD":"INR"); }); }
  function drawConv(){
    if(document.activeElement!==$("#cAmt")) $("#cAmt").value=H.conv.amount==null?"":H.conv.amount;
    var f=$("#cFrom").value, t=$("#cTo").value, a=M.num($("#cAmt").value), out=$("#cOut"), h="";
    if(!R) h='<p class="fine">'+(busy?"Getting today's rates…":"No rates yet. Press “Update rates”.")+'</p>';
    else if(a==null) h='<p class="fine">Enter an amount.</p>';
    else if(isNaN(a)) h='<p class="skipnote">The amount is not a number.</p>';
    else { var c=M.convert(a,f,t,R.rates);
      if(!c) h='<p class="skipnote">'+esc(R&&!(R.rates[f]>0)?f:t)+' has no rate in this table.</p>';
      else h='<div class="cbig">'+esc(fmtCur(c.value,t))+'</div><p>'+esc(fmtCur(a,f))+' at 1 '+f+' = '+esc(sig(c.rate))+' '+t+' (1 '+t+' = '+esc(sig(c.back))+' '+f+')</p>'; }
    out.className="verdict "+(R&&a!=null&&!isNaN(a)?"good":"neutral"); setHTML(out,h); drawSource(); }
  function sig(n){ return new Intl.NumberFormat(undefined,{maximumSignificantDigits:n>=1000?7:6}).format(n); }
  function drawSource(){
    var el=$("#cSrc"), h="";
    if(R){ var s=M.SOURCES.filter(function(x){ return x.id===R.id; })[0]||{name:R.id,home:"#"};
      h='Rates of <b>'+esc(R.day?new Date(R.day+"T00:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"unknown date")+'</b> from <a target="_blank" rel="noopener noreferrer" href="'+esc(s.home)+'">'+esc(s.name)+'</a> · '+Object.keys(R.rates).length+' currencies · downloaded '+esc(ago(R.at))+'. '; }
    if(R&&R.failed) h+='<span class="skipnote">Could not update just now, so these saved rates are used. Tried: '+esc(R.failed.join(", "))+'.</span> ';
    if(!R&&conv.failed) h+='<span class="skipnote">No rate service answered. Tried: '+esc(conv.failed.join(", "))+'. Check your internet connection, or allow access below and try again.</span> ';
    h+='A guide only: your bank, card or money changer uses its own rate and may add a fee.';
    setHTML(el,h);
    $("#cAllow").classList.toggle("hidden",!(conv.failed||(R&&R.failed))); $("#cUpdate").disabled=busy; $("#cUpdate").textContent=busy?"Updating…":"Update rates"; }
  var conv={failed:null};
  async function freshRates(force){
    if(busy||(!force&&R&&!R.failed&&Date.now()-R.at<12*36e5)) return;
    if(!force&&conv.at&&Date.now()-conv.at<60000) return;   /* just tried */
    busy=true; conv.at=Date.now(); drawConv();
    var x; try{ x=await M.getRates(fetchJson,errText,function(s){ $("#cUpdate").textContent="Asking "+s.name+"…"; }); }catch(e){ x={ok:false,tried:[errText(e)]}; }
    busy=false;
    if(x.ok){ conv.failed=null; R={rates:x.rates,day:x.day,at:x.at,id:x.id}; await write({"cc.rates":R}); drawOptions(); if(force) toast("Rates updated."); }
    else { conv.failed=x.tried; if(R) R=Object.assign({},R,{failed:x.tried}); }
    drawConv(); }
  $("#cUpdate").addEventListener("click",function(){ freshRates(true); });
  /* only offered when no service answered: Firefox's prompt must be the first call in the click */
  $("#cAllow").addEventListener("click",function(){
    var asked=api.permissions.request({origins:M.SOURCES.map(function(s){ return "*://"+hostOf(s.url)+"/*"; })});
    asked.then(function(ok){ if(ok) freshRates(true); else toast("Access not granted."); }).catch(function(e){ toast(errText(e)); }); });
  $("#h-currency").addEventListener("input",function(e){ if(!/^c(Amt|From|To)$/.test(e.target.id)) return;
    H.conv={amount:$("#cAmt").value, from:$("#cFrom").value, to:$("#cTo").value}; drawConv(); save(); });
  $("#cSwap").addEventListener("click",function(){ H.conv={amount:$("#cAmt").value, from:$("#cTo").value, to:$("#cFrom").value}; $("#cFrom").value=H.conv.from; $("#cTo").value=H.conv.to; drawConv(); save(); });

  /* ---------- the currency amounts are shown in (nothing is converted) ---------- */
  function drawCur(){ var u=$("#hCur"); if(!u.options.length) CURRENCIES.forEach(function(c){ var o=document.createElement("option"); o.value=c; o.textContent=c; u.appendChild(o); }); u.value=cur(); }
  $("#hCur").addEventListener("change",function(e){ H.cur=e.target.value; drawAll(); save(); });

  function drawAll(){ drawCur(); fill($("#hForm"),H.form||{}); drawForm(); drawList(); $("#hKind").value=H.deal.kind||"mrp"; ["mrp","free","combo"].forEach(function(k){ fill(document.querySelector('[data-dk2="'+k+'"]'),H.deal[k]||{}); }); drawDecoder(); drawUnitRows(); drawBudget(); drawConv(); }
  async function load(){
    var r=await read(["cc.helper","cc.rates"]); H=Object.assign(BLANK(),r["cc.helper"]||{}); R=r["cc.rates"]&&r["cc.rates"].rates?r["cc.rates"]:null;
    drawOptions(); drawAll(); show(sec); }
  document.querySelector('.tb[data-tab="helper"]').addEventListener("click",function(){ drawAll(); show(sec); });
  /* changed elsewhere (another console, an import, "Delete all data") */
  api.storage.onChanged.addListener(function(ch,area){
    if(area!=="local"||saveT) return;
    if(ch["cc.helper"]&&JSON.stringify(ch["cc.helper"].newValue||null)!==JSON.stringify(H)){ H=Object.assign(BLANK(),ch["cc.helper"].newValue||{}); edit=null; if(!ch["cc.helper"].newValue||!$("#pane-helper").contains(document.activeElement)) drawAll(); }
    if(ch["cc.rates"]){ R=ch["cc.rates"].newValue||null; drawOptions(); drawConv(); } });
  /* sidebar.js loads the settings first (the default currency comes from there) */
  (function wait(n){ if(S.settings&&S.settings.theme||n>40) load().catch(function(e){ fail(errText(e)); }); else setTimeout(function(){ wait(n+1); },100); })(0);
  $("#pane-helper").dataset.ready="1";
})();
