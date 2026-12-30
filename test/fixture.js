(function(){
  var now=Date.now();
  /* a billing date two days out, inside a 7-day trial (DP-17) */
  var d=new Date(now+2*86400000), MN=["January","February","March","April","May","June","July","August","September","October","November","December"];
  document.getElementById("trialBill").textContent="7-day free trial, then ₹99/month. Renews automatically. You will be charged on "+d.getDate()+" "+MN[d.getMonth()]+" "+d.getFullYear()+".";

  var G="guest · ? · ?", SI="signed-in · ? · ?";
  /* simulated history from earlier visits (Layer 4) */
  var prior={
    countdown:{text:"Ends in 05:00:00",seconds:18000,at:now-3600000},
    scarcity:[{count:2,text:"Only 2 left",at:now-9*86400000},{count:2,text:"Only 2 left",at:now-5*86400000}],
    prices:[{price:299,at:now-20*86400000,ctx:G},{price:349,at:now-12*86400000,ctx:G},{price:299,at:now-3*86400000,ctx:G},
            {price:349,at:now-5*3600000,ctx:SI},{price:279,at:now-10*60000,ctx:G}],
    urgency:{firstSeen:now-20*86400000,lastSeen:now-86400000,text:"Limited time deal"},
    reviewHist:[{count:60,at:now-2*86400000}],
    terms:[{returnDays:10,warrantyMonths:24,deliveryFee:0,fees:"",at:now-3*86400000}]
  };
  /* live signals content.js would collect (Layer 3, passive) */
  var live={modalShows:2,exitIntent:true,historyAdded:3,userActs:0};
  /* what an in-session reload ~70 s later looks like */
  var reloadPrior={countdown:{text:"Ends in 05:00:00",seconds:18000,at:now-70000},scarcity:[{count:1,text:"Only 1 left",at:now-120000}],prices:[]};

  var EXPECT=[
    ["HR-02","Free delivery is conditional"],["HR-02","Part of the cost appears only later"],["HR-02","Extra fee on top of the price"],
    ["HR-03","Offer comes with conditions"],
    ["DP-01","Countdown appears to reset"],["DP-02","Scarcity claim has not changed"],
    ["DP-03","Claimed % off does not match"],["DP-03","Reference price higher than any price seen"],
    ["DP-04","Extra is pre-selected"],["DP-04","Toggle looks off but is on"],
    ["DP-06","Paid placements in results"],["DP-06","Ad label is hard to read"],
    ["DP-07","Subscription is the default option"],["DP-07","Prime offered without showing its cost"],
    ["DP-08","Declining is worded to shame you"],["DP-09","Choices are not visually equal"],["DP-10","Prime pop-up interrupts the page"],
    ["DP-11","Nudge to spend more"],
    ["DP-12","Selected option's price differs"],
    ["DP-13","Bundle costs more than its items"],
    ["DP-14","No unit price shown"],
    ["DP-15","Urgency or activity claims"],["DP-15","Urgency bar animates on a loop"],["DP-15","running for weeks"],
    ["DP-16","Some reviews are incentivised"],["DP-16","Rating shown without a breakdown"],["DP-16","Badge without stated criteria"],
    ["DP-16","Reviews cluster on one date"],["DP-16","Review count jumped"],
    ["DP-17","Free trial without the price"],["DP-17","'Cancel anytime' without saying how"],["DP-17","First charge falls inside the trial"],["DP-17","first-order only"],
    ["DP-18","No reject button on the first screen"],["DP-18","Consent categories are pre-ticked"],["DP-18","double negatives"],["DP-18","Button also signs you up"],
    ["DP-19","Close button is a link"],["DP-19","Price hidden behind a login"],["DP-19","Pop-ups kept appearing"],["DP-19","Back button history was padded"],
    ["DP-20","Fake system warning"],["DP-20","Download / play button inside an ad"],
    ["DP-21","Key terms are missing"],
    ["DP-22","Price differs by sign-in"],["DP-22","Price changed between loads"],
    ["DP-23","Cancelling needs a call"],
    ["DP-25","Terms got worse"],
    ["DP-01","Countdown appears to reset","reload"],["DP-02","Stock count went up","reload"],
    ["DP-24","Extra in your basket","cart"],["DP-24","Fee added at the basket","cart"],["DP-24","items you did not add","cart"]
  ];
  var runs={
    product:CameoDetectors.runAll(prior,{kind:"product",live:live}),
    reload:CameoDetectors.runAll(reloadPrior,{kind:"product",live:{}}),
    cart:CameoDetectors.runAll({},{kind:"cart",live:{},added:[{asin:"B000TEST01",at:now}]})
  };
  var rows=EXPECT.map(function(e){
    var run=runs[e[2]||"product"], f=run.findings.filter(function(x){ return x.id===e[0]&&x.name.toLowerCase().indexOf(e[1].toLowerCase())!==-1; })[0];
    e.ok=!!f;
    return "<tr><td><code>"+e[0]+"</code></td><td>"+(e[2]||"page")+"</td><td class='"+(f?"pass":"fail")+"'>"+(f?"FIRED":"MISSED")+
      "</td><td>"+(f?f.tier:"—")+"</td><td>"+(f?f.name:"expected: "+e[1])+"</td></tr>";
  }).join("");
  var ids={}; EXPECT.forEach(function(e){ ids[e[0]]=ids[e[0]]||e.ok; });
  var idList=Object.keys(ids), firedIds=idList.filter(function(k){ return ids[k]; }).length;
  var fired=EXPECT.filter(function(e){ return e.ok; }).length;
  var errs=runs.product.findings.concat(runs.reload.findings,runs.cart.findings).filter(function(f){ return f.id==="ERR"; });
  var f=runs.product.facts;
  window.CAMEO_TEST={fired:fired,total:EXPECT.length,detectors:firedIds,detectorTotal:idList.length,errors:errs,facts:f,
    missed:EXPECT.filter(function(e){ return !e.ok; }).map(function(e){ return e[0]+" "+e[1]; })};
  document.getElementById("results").innerHTML=
    "<h2 id='score'>"+firedIds+" / "+idList.length+" detectors fired · "+fired+" / "+EXPECT.length+" checks</h2>"+
    (errs.length?"<p class='fail'>"+errs.length+" detector error(s): "+errs.map(function(x){ return x.evidence; }).join("; ")+"</p>":"")+
    "<p>Facts read: price "+CameoDetectors.money(f.price,f.currency)+" ("+f.priceSource+") · was "+CameoDetectors.money(f.was,f.currency)+
    " · delivery fee "+(f.deliveryFee==null?"Not disclosed":CameoDetectors.money(f.deliveryFee,f.currency))+" · fees "+(f.fees||[]).map(function(x){ return x.label+" "+x.amount; }).join(", ")+
    " · pack "+(f.qty?f.qty.qty+" "+f.qty.base:"—")+"</p>"+
    "<table><thead><tr><th>ID</th><th>Run</th><th>Result</th><th>Tier</th><th>Finding</th></tr></thead><tbody>"+rows+"</tbody></table>"+
    "<p><strong>Note:</strong> history-backed checks (DP-01 cross-visit, DP-02, DP-03, DP-15, DP-16 velocity, DP-22, DP-25) need earlier visits, and the live checks (DP-19 nagging, history padding) need a real visit. This page supplies simulated history and live signals so every check can be tested in one run. The <em>reload</em> run simulates the research reload test about 70 seconds later; the <em>cart</em> run reads the basket section.</p>"+
    "<details><summary>All findings (raw)</summary><pre>"+
    JSON.stringify(runs,null,2).replace(/[<>&]/g,function(c){return{"<":"&lt;",">":"&gt;","&":"&amp;"}[c];})+
    "</pre></details>";
})();
