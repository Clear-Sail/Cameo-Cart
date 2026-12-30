/* Cameo Cart — layout.js. Switches between the blue layout and the cream and green one. It only sets data-layout on
   <html> and remembers the choice under its own key; research, prices and findings never read it. */
"use strict";
(function(){
  var KEY="cc.layout", root=document.documentElement, store=(typeof browser!=="undefined"?browser:chrome).storage;
  function show(v){
    var cream=v==="cream", b=document.getElementById("layoutBtn"), t="Switch to the "+(cream?"blue":"cream and green")+" layout";
    if(cream) root.setAttribute("data-layout","cream"); else root.removeAttribute("data-layout");
    if(b){ b.title=t; b.setAttribute("aria-label",t); }
  }
  var saved=store.local.get(KEY).then(function(r){ return r[KEY]; }).catch(function(){ return null; });
  saved.then(show);
  document.addEventListener("DOMContentLoaded",function(){
    saved.then(show);
    document.getElementById("layoutBtn").addEventListener("click",function(){
      var v=root.getAttribute("data-layout")==="cream"?"blue":"cream", o={}; show(v); o[KEY]=v;
      store.local.set(o).catch(function(){});
    });
  });
  /* another window's sidebar, or "Delete all data" */
  store.onChanged.addListener(function(ch,area){ if(area==="local"&&ch[KEY]) show(ch[KEY].newValue); });
})();
