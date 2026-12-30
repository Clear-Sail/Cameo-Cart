(function(){
  if(window.__cameoConvenienceRead)return;window.__cameoConvenienceRead=true;
  var product=null;
  function walk(v){if(!v||typeof v!=="object")return;if([].concat(v["@type"]||[]).includes("Product")){var o=[].concat(v.offers||[])[0];if(o&&Number(o.price||o.lowPrice)>0)product={title:v.name||document.title,price:Number(o.price||o.lowPrice),currency:o.priceCurrency||null,image:Array.isArray(v.image)?v.image[0]:v.image||null};}Object.keys(v).forEach(function(k){if(v[k]&&typeof v[k]==="object")walk(v[k]);});}
  document.querySelectorAll('script[type="application/ld+json"]').forEach(function(s){try{walk(JSON.parse(s.textContent));}catch(_){}});
  if(product)browser.runtime.sendMessage({type:"convenienceAutoRead",item:Object.assign(product,{url:location.href,host:location.hostname,at:Date.now()})}).catch(function(){});
})();
