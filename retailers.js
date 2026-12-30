/* Cameo Cart — retailers.js v3.8.0. Shop list shared by sidebar and content script.
   channel: "online" | "both" (online + physical shops). Edit URLs/patterns here if a shop changes.
   productRe: a product page path. cartRe: a basket/cart page path.
   cur: the currency the shop prices in. cats: the product types it sells (see CATS); "*" = all. */
var CameoRetailers = (function () {
  /* product types, as in the selector beside the search button */
  var CATS = [
    { id:"any", label:"Anything" }, { id:"fv", label:"Fruits & vegetables" }, { id:"grocery", label:"Groceries & staples" },
    { id:"household", label:"Household & cleaning" }, { id:"dairy", label:"Dairy & bakery" }, { id:"fashion", label:"Fashion & footwear" },
    { id:"electronics", label:"Electronics" }, { id:"pharmacy", label:"Pharmacy & health" }, { id:"home", label:"Home & kitchen" } ];
  /* Amazon India / US department for a product type, so the shop search follows the type you picked */
  var AMZ_DEPT = { electronics:"electronics", fv:"grocery", grocery:"grocery", dairy:"grocery", fashion:"fashion", pharmacy:"hpc" };
  var S = [];
  [["amazon.in","Amazon India",1,"INR"],["amazon.com","Amazon US",0,"USD"],["amazon.co.uk","Amazon UK",0,"GBP"],["amazon.de","Amazon DE",0,"EUR"],
   ["amazon.fr","Amazon FR",0,"EUR"],["amazon.it","Amazon IT",0,"EUR"],["amazon.es","Amazon ES",0,"EUR"]].forEach(function (a) {
    S.push({ host:a[0], label:a[1], channel:"online", dflt:!!a[2], amazon:true, cur:a[3], cats:["*"],
      productRe:/\/(?:dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}/i,
      cartRe:/\/(?:gp\/cart|cart)(?:\/|$|\?)|\/gp\/aw\/c\b/i,
      search:function (q, cat) { var d = (a[0] === "amazon.in" || a[0] === "amazon.com") && AMZ_DEPT[cat];
        return "https://www."+a[0]+"/s?k="+q+(d ? "&i="+d : ""); } });
  });
  S.push({ host:"flipkart.com", label:"Flipkart", channel:"online", dflt:true, cur:"INR", cats:["*"],
    productRe:/\/p\/itm|[?&]pid=/i, cartRe:/\/viewcart|\/checkout\/cart/i,
    search:function (q) { return "https://www.flipkart.com/search?q="+q; } });
  S.push({ host:"reliancedigital.in", label:"Reliance Digital", channel:"both", dflt:true, cur:"INR", cats:["electronics","home"],
    productRe:/\/product\/|\/p\/\d+/i, cartRe:/\/cart(?:\/|$|\?)/i,
    search:function (q) { return "https://www.reliancedigital.in/products?q="+q; } });
  S.push({ host:"croma.com", label:"Croma", channel:"both", dflt:true, cur:"INR", cats:["electronics","home"],
    productRe:/\/p\/\d+/i, cartRe:/\/cart(?:\/|$|\?)/i,
    search:function (q) { return "https://www.croma.com/searchB?q="+q+"%3Arelevance&text="+q; } });
  S.push({ host:"vijaysales.com", label:"Vijay Sales", channel:"both", dflt:false, cur:"INR", cats:["electronics","home"],
    productRe:/\/p\/\d+/i, cartRe:/\/cart(?:\/|$|\?)/i,
    search:function (q) { return "https://www.vijaysales.com/search/"+q; } });
  /* search engines: read only in tabs a research task opened (scripts are injected, never static) */
  var ENGINES = [
    { id:"google", host:"google.com", label:"Google", engine:true, origins:["*://www.google.com/*"],
      url:function (q, rg) { return "https://www.google.com/search?q="+q+"&num=20&hl=en"+(rg?"&gl="+rg.gl:""); } },
    { id:"duckduckgo", host:"duckduckgo.com", label:"DuckDuckGo", engine:true, origins:["*://html.duckduckgo.com/*","*://duckduckgo.com/*"],
      url:function (q, rg) { return "https://html.duckduckgo.com/html/?q="+q+(rg?"&kl="+rg.kl:""); } }
  ];
  /* third-party price-history sites: read only in tabs a research task opened */
  var HISTORY = [
    { host:"pricehistory.app", label:"PriceHistory.app" }, { host:"pricebefore.com", label:"PriceBefore" },
    { host:"buyhatke.com", label:"BuyHatke" }, { host:"smartprix.com", label:"Smartprix" },
    { host:"camelcamelcamel.com", label:"camelcamelcamel" }, { host:"pricespy.co.uk", label:"PriceSpy" }
  ].map(function (h) { h.history = true; h.origins = ["*://*."+h.host+"/*"]; return h; });
  var CAMEL = { "amazon.com":"camelcamelcamel.com", "amazon.co.uk":"uk.camelcamelcamel.com", "amazon.de":"de.camelcamelcamel.com",
    "amazon.fr":"fr.camelcamelcamel.com", "amazon.it":"it.camelcamelcamel.com", "amazon.es":"es.camelcamelcamel.com" };
  /* results that are never shop listings */
  var NOT_SHOP = /(^|\.)(youtube\.com|youtu\.be|wikipedia\.org|reddit\.com|quora\.com|facebook\.com|instagram\.com|x\.com|twitter\.com|linkedin\.com|pinterest\.|tiktok\.com|google\.[a-z.]+|duckduckgo\.com|bing\.com)$/i;
  /* sites that show prices or write about products but take no orders and deliver nothing themselves: never treated as
     a shop. The page check in detectors.js recognises others by how their buy buttons lead to other shops. */
  var COMPARE = /(^|\.)(gadgets360\.com|gadgets\.ndtv\.com|hotdeals360\.com|91mobiles\.com|mysmartprice\.com|pricebaba\.com|digit\.in|compareraja\.in|bajajfinserv\.in|gsmarena\.com|kimovil\.com|nanoreview\.net|versus\.com|devicespecifications\.com|idealo\.[a-z.]+|pricerunner\.[a-z.]+|kelkoo\.[a-z.]+|geizhals\.[a-z]+|skinflint\.co\.uk|shopping\.com|shopzilla\.com|bizrate\.com|pricegrabber\.com|desidime\.com|grabon\.in|cashkaro\.com|coupondunia\.in|slickdeals\.net|hotukdeals\.com)$/i;
  var NEWS = /(^|\.)(ndtv\.com|indiatvnews\.com|indiatoday\.in|hindustantimes\.com|indianexpress\.com|indiatimes\.com|news18\.com|livemint\.com|moneycontrol\.com|business-standard\.com|financialexpress\.com|deccanherald\.com|deccanchronicle\.com|thehindu\.com|firstpost\.com|india\.com|jagran\.com|telecomtalk\.info|gizmochina\.com|techlusive\.in|bgr\.in|beebom\.com|fonearena\.com|techradar\.com|tomsguide\.com|tomshardware\.com|theverge\.com|cnet\.com|pcmag\.com|engadget\.com|macrumors\.com|9to5mac\.com|appleinsider\.com|notebookcheck\.net|rtings\.com|laptopmag\.com|wired\.com|zdnet\.com|androidauthority\.com|androidcentral\.com|gizmodo\.com|trustedreviews\.com|medium\.com)$/i;
  var ARTICLE_PATH = /\/(?:news|newsroom|blogs?|articles?|story|stories|unboxed|magazine|press|how-to|buying-guides?|guides?|support|help|faqs?)(?:\/|$)/i;
  var ARTICLE_TITLE = /\b(?:launch(?:es|ed) in\b|prices? (?:drops?|falls?|slashed|dropped)\b(?! alert)|gets? (?:a |its )?(?:big|huge|massive|biggest)?\s*(?:price (?:cut|drop)|discount)|how to (?:get|grab|buy)\b|should you buy|hands[- ]on\b|first impressions|check (?:the )?best deals?\b)|\breview\s*[:|–—]|:\s*[^:]*\breview$/i;
  /* why a web result is not a shop's product page, or null */
  function notShopWhy(u, title) {
    var h, p; try { h = new URL(u).hostname; p = new URL(u).pathname; } catch (_) { return null; }
    if (NOT_SHOP.test(h)) return "not a shop (video, forum, social or encyclopedia)";
    if (COMPARE.test(h)) return "compares prices or lists specs, but sells and delivers nothing itself — its buy links lead to other shops";
    if (NEWS.test(h)) return "a news or review site, not a shop";
    if (kindOf(u) !== "product" && ARTICLE_PATH.test(p)) return "a news, blog or help page, not a product page";
    if (kindOf(u) !== "product" && ARTICLE_TITLE.test(String(title || ""))) return "a news article or guide by its title, not a product page";
    return null; }
  /* shops named on, or linked from, a comparison page. "t" is the name as text: left out where it is also a brand or an everyday word */
  var SHOPS = [ ["Amazon", /(^|\.)(amazon\.[a-z.]+|amzn\.(to|in|eu|com))$/i, /\bamazon\b(?!\s*pay)/i], ["Flipkart", /(^|\.)(flipkart\.com|fkrt\.(it|cc|co))$/i, /\bflipkart\b(?!\s*(?:axis|sbi|pay))/i],
    ["Croma", /(^|\.)croma\.com$/i, /\bcroma\b/i], ["Reliance Digital", /(^|\.)reliancedigital\.in$/i, /\breliance\s*digital\b/i], ["Vijay Sales", /(^|\.)vijaysales\.com$/i, /\bvijay\s*sales\b/i],
    ["Tata CLiQ", /(^|\.)tatacliq\.com$/i, /\btata\s*cliq\b/i], ["JioMart", /(^|\.)jiomart\.com$/i, /\bjio\s*mart\b/i], ["Snapdeal", /(^|\.)snapdeal\.com$/i, /\bsnapdeal\b/i], ["Myntra", /(^|\.)myntra\.com$/i, /\bmyntra\b/i],
    ["AJIO", /(^|\.)ajio\.com$/i, /\bajio\b/i], ["Nykaa", /(^|\.)nykaa\.com$/i, /\bnykaa\b/i], ["Meesho", /(^|\.)meesho\.com$/i, /\bmeesho\b/i], ["BigBasket", /(^|\.)bigbasket\.com$/i, /\bbig\s?basket\b/i], ["Blinkit", /(^|\.)blinkit\.com$/i, /\bblinkit\b/i],
    ["Paytm Mall", /(^|\.)paytmmall\.com$/i, /\bpaytm\s*mall\b/i], ["ShopClues", /(^|\.)shopclues\.com$/i, /\bshopclues\b/i], ["Poorvika", /(^|\.)poorvika\.com$/i, /\bpoorvika\b/i], ["Sangeetha Mobiles", /(^|\.)sangeethamobiles\.com$/i, /\bsangeetha\b/i],
    ["Bajaj Electronics", /(^|\.)bajajelectronics\.com$/i, /\bbajaj\s*electronics\b/i], ["Apple Store", /(^|\.)apple\.com$/i, null], ["Samsung", /(^|\.)samsung\.com$/i, null], ["OnePlus", /(^|\.)oneplus\.(in|com)$/i, null], ["Xiaomi", /(^|\.)mi\.com$/i, null],
    ["Walmart", /(^|\.)walmart\.(com|ca)$/i, /\bwalmart\b/i], ["Best Buy", /(^|\.)bestbuy\.(com|ca)$/i, /\bBest ?Buy\b(?!\s*(?:price|deal|option))/], ["Target", /(^|\.)target\.com$/i, null], ["eBay", /(^|\.)ebay\.[a-z.]+$/i, /\bebay\b/i], ["Newegg", /(^|\.)newegg\.com$/i, /\bnewegg\b/i],
    ["Costco", /(^|\.)costco\.[a-z.]+$/i, /\bcostco\b/i], ["Currys", /(^|\.)currys\.co\.uk$/i, /\bcurrys\b/i], ["Argos", /(^|\.)argos\.co\.uk$/i, /\bargos\b/i], ["John Lewis", /(^|\.)johnlewis\.com$/i, /\bjohn lewis\b/i], ["MediaMarkt", /(^|\.)mediamarkt\.[a-z]+$/i, /\bmedia\s?markt\b/i],
    ["AliExpress", /(^|\.)aliexpress\.[a-z]+$/i, /\baliexpress\b/i], ["Shopee", /(^|\.)shopee\.[a-z.]+$/i, /\bshopee\b/i], ["Lazada", /(^|\.)lazada\.[a-z.]+$/i, /\blazada\b/i], ["Noon", /(^|\.)noon\.com$/i, null],
    ["CVS", /(^|\.)cvs\.com$/i, null], ["Walgreens", /(^|\.)walgreens\.com$/i, null], ["Kroger", /(^|\.)kroger\.com$/i, null], ["Sam's Club", /(^|\.)samsclub\.com$/i, null], ["Rite Aid", /(^|\.)riteaid\.com$/i, null], ["Ulta Beauty", /(^|\.)ulta\.com$/i, null], ["Sephora", /(^|\.)sephora\.[a-z.]+$/i, null],
    ["Home Depot", /(^|\.)homedepot\.(com|ca)$/i, null], ["Lowe's", /(^|\.)lowes\.(com|ca)$/i, null], ["Boots", /(^|\.)boots\.com$/i, null], ["Superdrug", /(^|\.)superdrug\.com$/i, null], ["Tesco", /(^|\.)tesco\.com$/i, null], ["Sainsbury's", /(^|\.)sainsburys\.co\.uk$/i, null], ["Asda", /(^|\.)asda\.com$/i, null],
    ["1mg", /(^|\.)1mg\.com$/i, null], ["PharmEasy", /(^|\.)pharmeasy\.in$/i, null], ["Apollo Pharmacy", /(^|\.)apollopharmacy\.in$/i, null], ["Netmeds", /(^|\.)netmeds\.com$/i, null], ["Purplle", /(^|\.)purplle\.com$/i, null], ["Zepto", /(^|\.)zepto(?:now)?\.com$/i, null], ["Tira", /(^|\.)tirabeauty\.com$/i, null] ];
  /* another shop's name in a short text, or the shop behind a host; "own" is the page's own host and never counts */
  /* Firefox content scripts cannot iterate URLSearchParams (keys(), values()); forEach works everywhere */
  function params(u) { var a = []; u.searchParams.forEach(function (v, k) { a.push([k, v]); }); return a; }
  /* a label that is nothing but a shop's name: "Amazon.com", "Target logo", "Buy at Walmart" */
  function shopNamed(t) { t = String(t || "").replace(/\s+/g, " ").trim(); if (!t || t.length > 60) return null;
    var f = function (x) { return x.toLowerCase().replace(/\.(?:com|in|co\.uk|ca|co)\b/g, "").replace(/['’®™.&]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); };
    var k = f(t).replace(/^(?:(?:buy|shop|view|see|available|go|visit)\s+(?:now\s+)?(?:it\s+)?(?:at|on|from|to)\s+)?(?:the\s+)?/, "").replace(/\s+(?:logo|icon|website|store|usa?|india|uk|pharmacy)$/, "").replace(/\s+(?:logo|website)$/, "");
    for (var i = 0; i < SHOPS.length; i++) { var n = f(SHOPS[i][0]); if (k === n || k === n.replace(/ (?:pharmacy|beauty)$/, "") || k.replace(/ /g, "") === n.replace(/ /g, "")) return SHOPS[i][0]; }
    return null; }
  /* shops in the list above that are a brand's own */
  function brandShop(name) { return ({ "Apple Store":"Apple", "Samsung":"Samsung", "OnePlus":"OnePlus", "Xiaomi":"Xiaomi" })[name] || null; }
  function shopInText(t, own) { t = String(t || ""); for (var i = 0; i < SHOPS.length; i++) if (SHOPS[i][2] && SHOPS[i][2].test(t) && !SHOPS[i][1].test(own || "")) return SHOPS[i][0]; return null; }
  function shopOfHost(h, own) { h = String(h || ""); for (var i = 0; i < SHOPS.length; i++) if (SHOPS[i][1].test(h) && !SHOPS[i][1].test(own || "")) return SHOPS[i][0]; return null; }
  /* a product link without the affiliate tags, so opening it from the sidebar credits nobody */
  function plainUrl(u) { try { var x = new URL(u), m = x.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
      if (/(^|\.)amazon\./i.test(x.hostname) && m) return "https://" + x.hostname + "/dp/" + m[1].toUpperCase();
      params(x).forEach(function (kv) { var k = kv[0]; if (/^(utm_|aff|tag$|ascsubtag|linkcode|cmpid|subid|clickid|gclid|irclickid|ref_?$)/i.test(k)) x.searchParams.delete(k); });
      return x.href; } catch (_) { return u; } }
  /* the shop a link leads to: directly, or inside a redirect such as /out?url=https%3A%2F%2Fwww.amazon.in%2F… */
  function shopLink(href, own) {
    var u; try { u = new URL(href); } catch (_) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    var s = shopOfHost(u.hostname, own); if (s) return { shop:s, url:plainUrl(u.href) };
    var found = null;
    params(u).map(function (kv) { return kv[1]; }).concat([u.pathname]).forEach(function (v) {
      for (var i = 0; i < 3 && !found; i++) {
        var m = String(v).match(/https?:\/\/[^\s"'<>]+/i);
        if (m) { try { var t = new URL(m[0]), n = shopOfHost(t.hostname, own); if (n) found = { shop:n, url:plainUrl(t.href) }; } catch (_) {} }
        var d; try { d = decodeURIComponent(v); } catch (_) { break; } if (d === v) break; v = d; } });
    return found; }
  function byHost(h) {
    h = String(h || "").replace(/^www\./, "");
    var all = S.concat(ENGINES, HISTORY);
    for (var i = 0; i < all.length; i++) if (h === all[i].host || h.endsWith("." + all[i].host)) return all[i];
    return { host:h, label:h, channel:"online" };
  }
  /* a search-engine result link -> the real destination URL */
  function engineTarget(href) {
    var u; try { u = new URL(href, location.href); } catch (_) { return null; }
    if (/(^|\.)google\./.test(u.hostname) && u.pathname === "/url") return u.searchParams.get("q") || u.searchParams.get("url");
    if (/duckduckgo\.com$/.test(u.hostname) && /^\/l\/?$/.test(u.pathname)) return u.searchParams.get("uddg");
    if (/duckduckgo\.com$/.test(u.hostname) && /^\/y\.js/.test(u.pathname)) return null;   /* ad click-through */
    if (!/^https?:$/.test(u.protocol)) return null;
    return u.href;
  }
  /* "product" | "cart" | "search" | "other". Product is tested first: product links often carry ?q= too. */
  function kindOf(u) {
    var url; try { url = new URL(u); } catch (_) { return "other"; }
    var s = byHost(url.hostname), path = url.pathname + url.search;
    if (s.engine) return "engine";
    if (s.history) return "history";
    if (s.productRe && s.productRe.test(path)) return "product";
    if (s.cartRe && s.cartRe.test(url.pathname)) return "cart";
    if (s.amazon) return (url.pathname === "/s" || /\/s\/?$/.test(url.pathname) || /[?&](k|field-keywords)=/.test(url.search)) ? "search" : "other";
    if (/[?&](q|k|query|text|search|keyword)=/i.test(url.search) || /\/search/i.test(url.pathname)) return "search";
    return "other";
  }
  /* The id a listing is known by, same rule on search cards and product pages. */
  function idOf(u) {
    var url; try { url = new URL(u); } catch (_) { return null; }
    var m = url.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
    if (m) return m[1].toUpperCase();
    return url.searchParams.get("pid") || url.pathname.split("/").filter(Boolean).pop() || null;
  }
  /* the currency you pick steers the web search to that country (amounts are never converted) */
  var REGION = { INR:{gl:"in",kl:"in-en"}, USD:{gl:"us",kl:"us-en"}, GBP:{gl:"uk",kl:"uk-en"}, AUD:{gl:"au",kl:"au-en"},
    CAD:{gl:"ca",kl:"ca-en"}, SGD:{gl:"sg",kl:"sg-en"}, NZD:{gl:"nz",kl:"nz-en"}, AED:{gl:"ae",kl:"xa-en"}, ZAR:{gl:"za",kl:"za-en"},
    MYR:{gl:"my",kl:"my-en"}, PHP:{gl:"ph",kl:"ph-en"}, PKR:{gl:"pk",kl:"pk-en"}, IDR:{gl:"id",kl:"id-en"}, JPY:{gl:"jp",kl:"jp-jp"} };
  /* Chains with a website AND physical stores in India. "osm" recognises their branches on OpenStreetMap
     (name or brand tag; plain POSIX regex, because Overpass reads it too); "not" drops names such as service
     centres; "q" is the name searched for when Overpass is down; "only" limits a brand's own stores to searches
     for that brand; "path" keeps a global site to its India pages. Their products are found on their own site
     with a DuckDuckGo "site:" search, unless the chain is also a shop above (then its own search page is read). */
  var G = ["fv","grocery","household","dairy"];
  var CHAINS = [
    { id:"dmart", label:"D-Mart", domain:"dmart.in", osm:"(^|[^a-z])d[- ]?mart([^a-z]|$)|avenue supermarts", not:"ready", q:"DMart", cats:G.concat(["home"]) },
    { id:"reliancesmart", label:"Reliance Smart / JioMart", domain:"jiomart.com", osm:"reliance (smart|fresh|market)|smart bazaa?r|smart point|jiomart", q:"Reliance Smart", cats:G.concat(["home"]) },
    { id:"more", label:"More", domain:"moreretail.in", osm:"^more( (super|hyper) ?market| megastore| retail)?$", q:"More Supermarket", cats:G },
    { id:"vishal", label:"Vishal Mega Mart", domain:"vishalmegamart.com", osm:"vishal mega ?mart", q:"Vishal Mega Mart", cats:G.concat(["fashion","home"]) },
    { id:"spar", label:"SPAR", domain:"sparindia.com", osm:"^spar( (super|hyper) ?market)?$", q:"SPAR Hypermarket", cats:G.concat(["home"]) },
    { id:"lulu", label:"Lulu", domain:"luluhypermarket.in", osm:"^lulu( hypermarket| daily| connect| fashion)?$|lulu (hypermarket|daily|connect)", q:"Lulu Hypermarket", cats:G.concat(["electronics","home","fashion"]) },
    { id:"spencers", label:"Spencer's", domain:"spencers.in", osm:"spencer'?s", q:"Spencer's", cats:G },
    { id:"ratnadeep", label:"Ratnadeep", domain:"ratnadeep.com", osm:"ratnadeep", cats:G },
    { id:"vijetha", label:"Vijetha", domain:"vijetha.in", osm:"vijetha", cats:G },
    { id:"naturesbasket", label:"Nature's Basket", domain:"naturesbasket.co.in", osm:"nature'?s basket", q:"Nature's Basket", cats:["fv","grocery","dairy"] },
    { id:"reliancedigital", label:"Reliance Digital", domain:"reliancedigital.in", shop:"reliancedigital.in", osm:"reliance digital|resdigital|jio ?store|my ?jio", q:"Reliance Digital", cats:["electronics","home"] },
    { id:"croma", label:"Croma", domain:"croma.com", shop:"croma.com", osm:"(^|[^a-z])croma([^a-z]|$)", cats:["electronics","home"] },
    { id:"vijaysales", label:"Vijay Sales", domain:"vijaysales.com", shop:"vijaysales.com", osm:"vijay sales", cats:["electronics","home"] },
    { id:"samsung", label:"Samsung", domain:"samsung.com", path:"/in/", osm:"samsung", only:"samsung|galaxy", q:"Samsung", cats:["electronics","home"] },
    { id:"apple", label:"Apple", domain:"apple.com", path:"/in/", osm:"^apple( store| bkc| saket| hebbal| koregaon park| borivali| noida)?$", only:"apple|iphone|ipad|macbook|imac|airpods|apple watch", q:"Apple Store", cats:["electronics"] },
    { id:"oneplus", label:"OnePlus", domain:"oneplus.in", osm:"one ?plus", only:"one ?plus|nord", q:"OnePlus", cats:["electronics"] },
    { id:"xiaomi", label:"Xiaomi", domain:"mi.com", path:"/in/", osm:"xiaomi|redmi|^mi (home|store|studio|preferred)", only:"xiaomi|redmi|poco|(^|[^a-z])mi( |$)", q:"Xiaomi", cats:["electronics","home"] },
    { id:"poorvika", label:"Poorvika", domain:"poorvika.com", osm:"poorvika", cats:["electronics"] },
    { id:"sangeetha", label:"Sangeetha Mobiles", domain:"sangeethamobiles.com", osm:"sangeetha mobiles?", q:"Sangeetha Mobiles", cats:["electronics"] },
    { id:"bajaj", label:"Bajaj Electronics", domain:"bajajelectronics.com", osm:"bajaj electronics", q:"Bajaj Electronics", cats:["electronics","home"] },
    { id:"lot", label:"LOT Mobiles", domain:"lotmobiles.com", osm:"lot mobiles?", q:"LOT Mobiles", cats:["electronics"] },
    { id:"bigc", label:"Big C", domain:"bigc.co.in", osm:"^big ?c( mobiles?)?$|big ?c mobiles?", q:"Big C Mobiles", cats:["electronics"] },
    { id:"pai", label:"Pai International", domain:"paiinternational.in", osm:"pai international", q:"Pai International", cats:["electronics","home"] },
    { id:"girias", label:"Girias", domain:"giriasindia.com", osm:"girias", cats:["electronics","home"] },
    { id:"apollo", label:"Apollo Pharmacy", domain:"apollopharmacy.in", osm:"apollo pharmacy", q:"Apollo Pharmacy", cats:["pharmacy"] },
    { id:"medplus", label:"MedPlus", domain:"medplusmart.com", osm:"med ?plus", q:"MedPlus", cats:["pharmacy"] },
    { id:"wellness", label:"Wellness Forever", domain:"wellnessforever.com", osm:"wellness forever", cats:["pharmacy"] },
    { id:"frankross", label:"Frank Ross", domain:"frankross.in", osm:"frank ?ross", q:"Frank Ross Pharmacy", cats:["pharmacy"] },
    { id:"westside", label:"Westside", domain:"westside.com", osm:"westside", cats:["fashion"] },
    { id:"pantaloons", label:"Pantaloons", domain:"pantaloons.com", osm:"pantaloons", cats:["fashion"] },
    { id:"maxfashion", label:"Max", domain:"maxfashion.in", osm:"^max$|max fashion", q:"Max Fashion", cats:["fashion"] },
    { id:"lifestyle", label:"Lifestyle", domain:"lifestylestores.com", osm:"^lifestyle( stores?)?$", q:"Lifestyle store", cats:["fashion","home"] },
    { id:"shoppersstop", label:"Shoppers Stop", domain:"shoppersstop.com", osm:"shoppers'? ?stop", q:"Shoppers Stop", cats:["fashion","home"] },
    { id:"decathlon", label:"Decathlon", domain:"decathlon.in", osm:"decathlon", cats:["fashion","home"] },
    { id:"ikea", label:"IKEA", domain:"ikea.com", path:"/in/", osm:"^ikea", q:"IKEA", cats:["home","household"] },
    { id:"homecentre", label:"Home Centre", domain:"homecentre.in", osm:"home ?centre", q:"Home Centre", cats:["home"] },
    { id:"hometown", label:"HomeTown", domain:"hometown.in", osm:"^home ?town$", q:"HomeTown", cats:["home"] },
    { id:"pepperfry", label:"Pepperfry", domain:"pepperfry.com", osm:"pepperfry", cats:["home"] },
    { id:"urbanladder", label:"Urban Ladder", domain:"urbanladder.com", osm:"urban ?ladder", q:"Urban Ladder", cats:["home"] }
  ].map(function (c) { c.re = new RegExp(c.osm, "i"); c.notRe = c.not ? new RegExp(c.not, "i") : null; c.onlyRe = c.only ? new RegExp(c.only, "i") : null;
    c.origins = ["*://*."+c.domain+"/*"]; return c; });
  /* names that are never a shop of the chain, whatever the chain */
  var NOT_STORE = /service (centre|center|point)|care (centre|center)|repair|warehouse|godown|distribution|(head|corporate|regional) office|pick ?up point/i;
  /* the chains for a product type; with a search, a brand's own stores only when the search names that brand */
  function chainsFor(cat, query) { return CHAINS.filter(function (c) { return (!cat || cat === "any" || c.cats.indexOf(cat) !== -1) &&
    (query == null || !c.onlyRe || c.onlyRe.test(String(query))); }); }
  /* the chain an OpenStreetMap shop belongs to (by its brand tag, else its name), among the chains given */
  function chainOfName(name, brand, list) {
    var n = String(name||""), b = String(brand||""), L = list || CHAINS;
    if (NOT_STORE.test(n)) return null;
    for (var i = 0; i < L.length; i++) { var c = L[i];
      if ((b && c.re.test(b)) || c.re.test(n)) { if (c.notRe && (c.notRe.test(n) || c.notRe.test(b))) continue; return c; } }
    return null; }
  function chainOfHost(h) { h = String(h||"").replace(/^www\./,""); for (var i = 0; i < CHAINS.length; i++) if (h === CHAINS[i].domain || h.endsWith("."+CHAINS[i].domain)) return CHAINS[i]; return null; }
  function sells(site, cat) { return !cat || cat === "any" || (site.cats||["*"]).indexOf("*") !== -1 || site.cats.indexOf(cat) !== -1; }
  function camelUrl(host, asin) { var c = CAMEL[String(host||"").replace(/^www\./,"")]; return c && asin ? "https://"+c+"/product/"+asin : null; }
  function originOf(u) { try { return "*://"+new URL(u).hostname+"/*"; } catch (_) { return null; } }
  return { SITES:S, ENGINES:ENGINES, HISTORY:HISTORY, NOT_SHOP:NOT_SHOP, COMPARE:COMPARE, NEWS:NEWS, notShopWhy:notShopWhy, shopNamed:shopNamed, brandShop:brandShop, shopOfHost:shopOfHost, shopInText:shopInText, shopLink:shopLink, CATS:CATS, CHAINS:CHAINS, REGION:REGION,
    chainsFor:chainsFor, chainOfName:chainOfName, chainOfHost:chainOfHost, sells:sells, byHost:byHost, kindOf:kindOf, idOf:idOf,
    engineTarget:engineTarget, camelUrl:camelUrl, originOf:originOf, isAmazon:function (h) { return !!byHost(h).amazon; },
    searchUrl:function (h, q, cat) { return byHost(h).search ? byHost(h).search(encodeURIComponent(q), cat) : null; } };
})();
if (typeof module!=="undefined"&&module.exports) module.exports=CameoRetailers;
