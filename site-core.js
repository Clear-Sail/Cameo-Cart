/* Cameo Cart — site-core.js v3.8.0. Pure functions for the website check: which of a website's pages are worth and safe to
   open, what the pages say together that one page alone can't show, and what the basket test found. No DOM, no network. */
var CameoSite = (function () {
  "use strict";
  var TYPES = { home:"home page", product:"product page", category:"category page", offers:"offers", returns:"returns & refunds", cancel:"cancellation",
    delivery:"delivery", membership:"membership & subscriptions", signup:"sign-up & sign-in", terms:"terms & fees", warranty:"warranty", help:"help & contact", privacy:"privacy & cookies", cart:"basket", other:"other page" };
  /* the order pages are chosen in: weight = how early the first one comes, step = how much later each further one */
  var PRIO = { home:[0,9], product:[0.6,0.75], returns:[1,2.6], cancel:[1.1,2.6], offers:[1.2,1.9], cart:[1.3,9], delivery:[1.4,3], membership:[1.5,2.6], terms:[1.7,2.6], signup:[1.9,4], category:[2,1.4], warranty:[2.3,3], help:[3,2], privacy:[3.4,4], other:[4,0.5] };

  /* never opened: pages that do something when they are opened, private pages, and files. Opening them would change your
     account, basket or order, or show things that are nobody's business. */
  var ACTS = /(?:log-?out|sign-?out|log-?off|sign-?off)|check-?out|\/(?:buy|purchase|pay|place-?order|one-?click)(?:\/|$|-now)|add[-_]?(?:to|item)|\/(?:cart|basket|bag)\/.+|\/(?:add|remove|delete|update|clear|empty|unsubscribe)(?:\/|$|-|_|\.)|\/(?:apply|redeem|claim|activate|vote|like|share|report|compare|download|print|confirm|verify|reset|opt-?out)(?:\/|$|\.)|\/(?:api|ajax|graphql|cdn-cgi|wp-admin|wp-json|wp-login|admin|feed|rss|oauth|sso|callback)(?:\/|$|\.)|\/(?:redirect|redir|out|goto|click|r)(?:\/|$|\?)/i;
  var PRIVATE = /\/(?:my-?)?(?:account|profile|dashboard)s?(?:\/|$|\.)|\/(?:my-?)?orders?(?:\/|$|\.)|order-(?:history|status|details|tracking)|track-?(?:my-?)?order|your-orders|wish-?list|favou?rites?(?:\/|$)|\/(?:address(?:es)?|payments?|wallet|billing|invoices?|messages|inbox|notifications?)(?:\/|$)/i;
  var NEVER_QUERY = /[?&](?:add|add[-_]?to[-_]?cart|addtocart|action|act|cmd|do|op|token|key|sig|signature|logout|remove|delete|cancel|code|coupon|promo|voucher|confirm|email|redirect|redirect_uri|return_?url|next|continue|openid[.\w]*)=/i;
  var NEVER_TEXT = /^\W*(?:log ?out|sign ?out|add to (?:cart|bag|basket|wish ?list|list)|buy now|remove|delete|unsubscribe|cancel (?:my |this |the )?(?:order|subscription|membership|account)|delete (?:my )?account|pay\b|place order|check ?out|redeem|claim|apply|save for later|report abuse|download|print)\b/i;
  var FILE = /\.(?:pdf|zip|rar|7z|exe|dmg|pkg|apk|msi|docx?|xlsx?|pptx?|csv|xml|json|txt|ics|vcf|jpe?g|png|gif|webp|svg|ico|mp[34]|m4[av]|avi|mov|webm|woff2?|css|js)$/i;
  /* the same page in another order, size or language */
  var VARIANT_KEYS = /^(?:sort\w*|order(?:by)?|dir|filter\w*|facet\w*|refine\w*|price\w*|min\w*|max\w*|size|colou?r|view|display|limit|per_?page|page|p|pg|start|offset|lang|locale|currency|country|share|replytocom|variant|swatch\w*|rh|rnid|qid|sr|crid|sprefix|keywords|fm|iid|ppt|ppn|ssid|otracker\w*|lid|marketplace|cmpid|store|spm|scm|pvid|fbclid|gclid|srsltid|ref_?|_encoding|pd_rd_\w+|pf_rd_\w+|content-id|psc|th|smid|linkcode|tag|utm_\w+|mc_\w+|icid|intcid|trk\w*|from|source|src|pos|position|index|idx|position_id|q|query|search)$/i;

  var SECOND = /^(?:co|com|org|net|gov|ac|edu|gen|firm|ind|or|ne|go)$/;
  /* "help.shop.co.uk" → "shop.co.uk": the part all pages of one website share */
  function rootOf(h) { var p = String(h || "").toLowerCase().replace(/\.$/, "").split("."); if (p.length <= 2 || /^[\d.:]+$/.test(h)) return p.join(".");
    return p.slice(p[p.length - 1].length === 2 && SECOND.test(p[p.length - 2]) ? -3 : -2).join("."); }
  function parse(u, base) { try { var x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x : null; } catch (_) { return null; } }
  function keysOf(x) { var a = []; x.searchParams.forEach(function (v, k) { a.push(k); }); return a; }
  /* one address per page: no anchor, no tracking, no sorting; Amazon products by their number */
  function tidy(u, R) {
    var x = parse(u); if (!x) return null; x.hash = "";
    var m = x.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
    if (m && /(^|\.)amazon\./i.test(x.hostname)) return "https://" + x.hostname + "/dp/" + m[1].toUpperCase();
    keysOf(x).forEach(function (k) { if (VARIANT_KEYS.test(k)) x.searchParams.delete(k); });
    if (x.pathname.length > 1) x.pathname = x.pathname.replace(/\/+$/, "");
    return x.href; }
  function words(x) { var s = x.pathname; try { s = decodeURIComponent(s); } catch (_) {} return s.toLowerCase().replace(/\.(?:html?|php|aspx?|jsp)$/, ""); }

  /* may this link be opened by itself? → null, or the reason it is left alone */
  function whyNot(u, text, root) {
    var x = parse(u); if (!x) return "not a web page";
    if (rootOf(x.hostname) !== root) return "another website";
    if (FILE.test(x.pathname)) return "a file";
    var p = words(x);
    var signup = /\/(?:register|sign-?up|create-?account|join|login|log-?in|sign-?in)\/?$/.test(p);
    if (ACTS.test(p)) return "it would do something";
    if (PRIVATE.test(p) && !signup && !/\/(?:help|support|customer-?service|policies|policy|pages|faqs?)\//.test(p)) return "private";   /* a help page about orders is fine, your orders are not */
    if (NEVER_QUERY.test(x.search) && !signup) return "it would do something";
    if (NEVER_TEXT.test(String(text || "").trim()) && !/\bpolic|\bhow\b|\?$/i.test(text)) return "it would do something";
    if (x.href.length > 600) return "too long an address";
    return null; }

  /* what kind of page a link leads to, from its address and its words */
  function typeOf(u, text, R) {
    var x = parse(u); if (!x) return "other";
    var p = words(x), t = String(text || "").toLowerCase().replace(/\s+/g, " ").trim(), s = p.replace(/[-_/+]+/g, " ") + " | " + (t.length <= 60 ? t : "");
    if (p === "/" || p === "" || /^\/(?:index|home|[a-z]{2}(?:-[a-z]{2})?)$/.test(p) && !x.search) return "home";
    var k = R ? R.kindOf(u) : "other"; if (k === "product") return "product"; if (k === "cart" || /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:shopping-?)?(?:cart|basket|bag|viewcart)$/.test(p)) return "cart";
    if (/\/(?:products?|p|dp|pd|item|itm)\/[^/]{3,}/.test(p) && !/\/products?\/(?:category|all|new|search)\b/.test(p)) return "product";
    if (/\bcancel(?:l?ation|l?ing)?\b/.test(s)) return "cancel";
    if (/\b(?:returns?|refunds?|replacements?|exchanges?)\b/.test(s)) return "returns";
    if (/\b(?:shipping|delivery|deliveries|postage)\b/.test(s)) return "delivery";
    if (/\b(?:sign ?up|register|create account|join(?: now| free| us)?|sign ?in|log ?in)\b/.test(s)) return "signup";
    if (/\b(?:prime|membership|members?|subscribe|subscriptions?|premium|plus|pricing|plans?|vip|free trial|pass)\b/.test(s)) return "membership";
    if (/\b(?:warranty|warranties|protection plans?|extended cover|insurance)\b/.test(s)) return "warranty";
    if (/\b(?:privacy|cookies?|gdpr|grievance)\b/.test(s)) return "privacy";
    if (/\b(?:terms|conditions|legal|fees|charges|pricing policy|tos)\b/.test(s)) return "terms";
    if (/\b(?:deals?|offers?|sale|clearance|coupons?|discounts?|flash|bargains?|outlet|today s deals)\b/.test(s)) return "offers";
    if (/\b(?:help|faqs?|support|customer (?:service|care)|contact|contact us)\b/.test(s)) return "help";
    if (/\/(?:c|cat|category|categories|collections?|shop|store|department|dept|browse|b|list)(?:\/|$)/.test(p) || k === "search") return "category";
    return "other"; }

  /* adds the links of one page to a website's list. site = { root, pages:[{u,type,state}], seen:{} } */
  function addLinks(site, links, R, from) {
    var n = 0;
    (links || []).forEach(function (l) {
      var u = tidy(l.u, R); if (!u) return; var id = u.replace(/^https?:\/\/(?:www\.)?/, "");
      if (site.seen[id]) return; site.seen[id] = 1;
      var no = whyNot(u, l.t, site.root); if (no) { if (no !== "another website" && no !== "a file") site.left = (site.left || 0) + 1; return; }
      if (site.pages.length >= 1500) return;
      site.pages.push({ u:u, type:typeOf(u, l.t, R), t:String(l.t || "").slice(0, 80), state:"new", mine:from === "tabs" || undefined }); n++; });
    return n; }
  /* the next page to open: every kind of page gets its turn before a kind is repeated; pages you have open come first */
  function next(site) {
    var c = {}, best = null, bv = 1e9; site.pages.forEach(function (p) { if (p.state !== "new") c[p.type] = (c[p.type] || 0) + 1; });
    site.pages.forEach(function (p, i) { if (p.state !== "new") return; var w = PRIO[p.type] || PRIO.other, v = w[0] + w[1] * (c[p.type] || 0) + i * 0.0005 - (p.mine ? 3 : 0); if (v < bv) { bv = v; best = p; } });
    return best; }
  function count(site, st) { return site.pages.filter(function (p) { return st ? st.indexOf(p.state) !== -1 : true; }).length; }

  /* ---------- what several pages show together ---------- */
  function F(id, name, tier, evidence, detail, notProven, pages) { return { id:id, name:name, tier:tier, evidence:String(evidence).slice(0, 300), detail:detail, notProven:notProven, pages:pages || [] }; }
  function pg(p) { return { u:p.u, t:(p.title || p.t || p.u).slice(0, 90) }; }
  function mode(list) { var c = {}, b = null; list.forEach(function (v) { c[v] = (c[v] || 0) + 1; if (b == null || c[v] > c[b]) b = v; }); return b == null ? null : { v:b, n:c[b] }; }
  function clock(s) { s = Math.max(0, Math.round(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60, z = function (n) { return (n < 10 ? "0" : "") + n; }; return (h ? z(h) + ":" : "") + z(m) + ":" + z(x); }
  function across(pages) {
    var out = [], P = (pages || []).filter(function (p) { return p.state === "read" && p.sig; });
    /* a timer that starts from the same time on every page you open is counting from your visit, not to a deadline */
    var T = P.filter(function (p) { return p.sig.timer && p.sig.timer.start > 0; }), used = {};
    T.forEach(function (a) { if (used[a.u]) return;
      var g = T.filter(function (b) { return Math.abs(b.sig.timer.start - a.sig.timer.start) <= 2; }), at = g.map(function (b) { return b.sig.timer.at; }), span = (Math.max.apply(null, at) - Math.min.apply(null, at)) / 1000;
      if (g.length < 2 || span < 6) return; g.forEach(function (b) { used[b.u] = 1; });
      if (out.some(function (f) { return f.name === "Countdown starts over on every page"; })) return;
      out.push(F("DP-28", "Countdown starts over on every page", "observed", g.length + " pages opened up to " + Math.round(span) + " s apart each started their countdown at about " + clock(a.sig.timer.start) + ".",
        "A countdown to a real end time would show less time on a page opened later. These all start from the same time.", "This does not prove that the offer never ends. It proves the timer counts from the moment a page is opened.", g.map(pg))); });
    var prod = P.filter(function (p) { return p.type === "product" || p.sig.price > 0; });
    var L = prod.filter(function (p) { return p.sig.left > 0; }), ml = mode(L.map(function (p) { return p.sig.left; }));
    if (ml && ml.n >= 3 && ml.n / L.length >= 0.6) out.push(F("DP-28", "Same low-stock number on different products", "heuristic", ml.n + " of " + L.length + " products with a stock warning say “only " + ml.v + " left”.",
      "Different products rarely have exactly the same number left.", "This does not prove the number is made up. A shop may show one threshold for all low stock.", L.filter(function (p) { return String(p.sig.left) === String(ml.v); }).map(pg)));
    var V = prod.filter(function (p) { return p.sig.viewing > 0; }), mv = mode(V.map(function (p) { return p.sig.viewing; }));
    if (mv && mv.n >= 3 && mv.n / V.length >= 0.6) out.push(F("DP-28", "Same “people viewing” number on different products", "heuristic", mv.n + " of " + V.length + " products say " + mv.v + " people are viewing or buying.",
      "Different products rarely have exactly the same number of viewers.", "This does not prove the number is made up. It proves it does not differ between these products.", V.filter(function (p) { return String(p.sig.viewing) === String(mv.v); }).map(pg)));
    var W = prod.filter(function (p) { return p.sig.price > 0; }), D = W.filter(function (p) { return p.sig.was > p.sig.price; }), md = mode(D.map(function (p) { return Math.round((1 - p.sig.price / p.sig.was) * 100); }));
    if (W.length >= 4 && D.length === W.length && md && md.n / W.length >= 0.8 && +md.v >= 10) out.push(F("DP-28", "Everything read is “on sale” by the same percentage", "heuristic", "All " + W.length + " products read are shown as reduced, " + md.n + " of them by " + md.v + "%.",
      "When every product is always reduced, the struck-through price says little about a real saving.", "This does not prove the earlier prices were never charged. A shop-wide sale looks the same.", D.map(pg)));
    /* return terms: what products promise against what the policy says */
    var pol = P.filter(function (p) { return p.type === "returns" && p.sig.returnDays != null; })[0], rp = prod.filter(function (p) { return p.sig.returnDays != null; });
    if (pol) { var more = rp.filter(function (p) { return p.sig.returnDays > pol.sig.returnDays; }); if (more.length) out.push(F("DP-28", "Product pages promise longer returns than the policy", "heuristic", "Product page: " + more[0].sig.returnDays + " days · returns page: " + (pol.sig.returnDays || "no returns") + (pol.sig.returnDays ? " days" : "") + ".",
      "The return time on a product page is longer than the one on the website's own returns page.", "This does not prove a return would be refused. The policy can have different times for different products.", [pg(more[0]), pg(pol)])); }
    /* "free delivery" on one page, a delivery charge without a condition on another */
    var fr = P.filter(function (p) { return p.sig.freeAll; })[0], fee = prod.filter(function (p) { return p.sig.deliveryFee > 0; })[0];
    if (fr && fee) out.push(F("DP-28", "“Free delivery” on one page, a charge on another", "observed", "“" + fr.sig.freeAll + "” · product page: delivery " + (fee.sig.feeText || fee.sig.deliveryFee) + ".",
      "Free delivery is advertised without a condition beside it, and a product on the same website has a delivery charge.", "This does not prove the free offer is never given. A condition may be stated elsewhere.", [pg(fr), pg(fee)]));
    /* easy to join, and no word about leaving */
    var join = P.filter(function (p) { return p.sig.join; })[0], leave = P.some(function (p) { return p.sig.leave; });
    if (join && !leave && P.length >= 6) out.push(F("DP-28", "Easy to join, no word on how to cancel", "heuristic", "“" + join.sig.join + "” · none of the " + P.length + " pages read says how to cancel it.",
      "A paid or renewing sign-up is offered, and no page that was read explains how to end it.", "This does not prove that it can't be cancelled. The answer may stand on a page that was not read.", [pg(join)]));
    return out; }

  var RANK = { observed:0, "history-backed":1, "third-party":2, heuristic:3 };
  /* the same finding on several pages is one finding, with the pages it was seen on */
  function group(pages, extra) {
    var by = {}, order = [];
    (pages || []).forEach(function (p) { (p.findings || []).forEach(function (f) { if (!f || f.id === "ERR" || f.id === "MATCH") return;
      var k = f.id + "|" + f.name, g = by[k]; if (!g) { g = by[k] = Object.assign({}, f, { pages:[], n:0 }); delete g.at; order.push(k); }
      if ((RANK[f.tier] || 0) < (RANK[g.tier] || 0)) { g.tier = f.tier; g.evidence = f.evidence; }
      /* what it said elsewhere, when that is something else (another box, another fee): up to two more, the basket and checkout first */
      else if (f.evidence !== g.evidence && !(g.also || []).some(function (x) { return x.e === f.evidence; }) && String(f.evidence).replace(/\W|\d/g, "") !== String(g.evidence).replace(/\W|\d/g, "")) { g.also = g.also || []; var it = { e:String(f.evidence).slice(0, 180), t:p.findings.length === 1 && f.where ? f.where : (p.title || "").slice(0, 60) }; if (f.where) g.also.unshift(it); else g.also.push(it); g.also = g.also.slice(0, 2); }
      if (!g.pages.some(function (x) { return x.u === p.u && x.t === pg(p).t; })) { g.n++; if (g.pages.length < 5) g.pages.push(pg(p)); } }); });
    var out = order.map(function (k) { return by[k]; });
    (extra || []).forEach(function (f) { var g = Object.assign({}, f); g.n = (f.pages || []).length; g.pages = (f.pages || []).slice(0, 5); out.push(g); });
    var strong = function (f) { return f.tier === "observed" || f.tier === "history-backed" ? 0 : 1; }, soft = /^HR-03$|^DP-14$/;
    return out.sort(function (a, b) { return strong(a) - strong(b) || (b.id === "DP-24" ? 1 : 0) - (a.id === "DP-24" ? 1 : 0) /* what costs you money first */ || (soft.test(a.id) ? 1 : 0) - (soft.test(b.id) ? 1 : 0) || b.n - a.n; }); }

  /* ---------- basket test ---------- */
  /* buttons that are never pressed, whatever step it is */
  var NEVER_PRESS = /\b(?:place|confirm|complete|submit|finali[sz]e|review and place)\s+(?:your\s+|my\s+|the\s+|this\s+)?(?:order|purchase|payment|booking)\b|\bpay(?:ment)?\b|\bbuy\s*(?:it\s*)?now\b|\b(?:1|one)[- ]?click\b|\border now\b|\bsubscribe\b|\bstart\b.{0,20}\btrial\b|\bjoin\b|\bdonate\b|\bsign ?(?:up|in)\b|\blog ?in\b|\bregister\b|\bpaypal\b|\bg(?:oogle)?\s?pay\b|\bapple\s?pay\b|\bshop\s?pay\b|\bamazon\s?pay\b|\bphonepe\b|\bupi\b|\bklarna\b|\bemi\b/i;
  var PRESS = { add:/^\W*add\s+(?:item\s+)?to\s+(?:my\s+|your\s+|shopping\s+)?(?:cart|basket|bag|trolley)\b.{0,24}$/i,
    checkout:/^\W*(?:(?:proceed|go|continue)\s+to\s+(?:the\s+|secure\s+)?(?:check\s?out|buy)|(?:secure\s+)?check\s?out(?:\s+(?:now|securely|as (?:a )?guest))?)\b.{0,24}$/i,
    remove:/^\W*(?:remove|delete)(?:\s+(?:item|product|this|from (?:cart|basket|bag)))*\W*$/i,
    decline:/^\W*(?:no,?\s*thanks?|not now|skip|maybe later|continue without\b.{0,40}|no\s+(?:protection|coverage|warranty|insurance)\b.{0,30}|don['’]?t (?:add|protect)\b.{0,30})\W*$/i,
    yes:/^\W*(?:yes(?:,?\s*(?:remove|delete)(?:\s+it)?)?|remove(?:\s+item)?|delete|ok|confirm)\W*$/i };
  function mayPress(step, text) { var t = String(text || "").replace(/\s+/g, " ").trim(); return !!(t && t.length <= 60 && PRESS[step] && PRESS[step].test(t) && !NEVER_PRESS.test(t.replace(/\bproceed to buy\b/i, "proceed"))); }

  function flat(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(function (w) { return w.length > 1; }); }
  /* is this basket line the product that was added? Baskets shorten names, so most of the shorter one has to be in the other */
  function sameLine(line, prod) {
    if (line.id && prod.id && String(line.id).toUpperCase() === String(prod.id).toUpperCase()) return true;
    var a = flat(line.title), b = flat(prod.title); if (!a.length || !b.length) return false;
    if (/\b(?:warranty|insurance|protection|gift wrap|donation|membership)\b/i.test(line.title) && !/\b(?:warranty|insurance|protection|gift wrap|donation|membership)\b/i.test(prod.title)) return false;
    var s = a.length < b.length ? a : b, l = a.length < b.length ? b : a, n = s.filter(function (w) { return l.indexOf(w) !== -1; }).length; return n / s.length >= 0.7 && n >= Math.min(2, s.length); }
  /* money only: what the basket and the checkout page add to the price on the product page.
     t = { product:{title,price,currency,id}, before, after, checkout } where each reading is { lines, subtotal, total, fees, delivery } */
  function basketFindings(t, money) {
    var out = [], p = t.product || {}, b0 = t.before || { lines:[] }, b1 = t.after || { lines:[] }, ck = t.checkout || null, m = function (n) { return money(n, p.currency); }, at = [{ u:t.cartUrl || t.url || "", t:"Basket" }];
    var was = (b0.lines || []).slice(), rest = (b1.lines || []).filter(function (l) { var i = was.findIndex(function (w) { return (w.id && w.id === l.id) || flat(w.title).join(" ") === flat(l.title).join(" "); }); if (i !== -1) { was.splice(i, 1); return false; } return true; });
    var mine = rest.filter(function (l) { return sameLine(l, p); })[0] || null, others = rest.filter(function (l) { return l !== mine; });
    if (mine && others.length && !t.had) out.push(F("DP-24", "Something you didn't ask for was put in the basket", "observed",
      "Before: " + (b0.lines || []).length + " item(s). Cameo Cart pressed “" + (t.label || "Add to cart") + "” once, for “" + String(p.title).slice(0, 60) + "”. The basket then also held: " + others.slice(0, 3).map(function (l) { return "“" + l.title.slice(0, 60) + "”" + (l.price != null ? " " + m(l.price) : ""); }).join(", ") + ".",
      "One product was added, and something else came with it.", "This does not prove that it costs you anything: a free gift looks the same if no price is shown. It proves it was added without being asked for.", at));
    if (mine && mine.qty > 1 && !t.had) out.push(F("DP-24", "More than one was put in the basket", "observed", "“Add to cart” was pressed once; the basket shows a quantity of " + mine.qty + ".", "The basket holds more than was asked for.", "This does not prove intent. Some products have a minimum quantity.", at));
    /* only when the basket's own sum agrees with the line prices read: a saving or a delivery charge must never pass for the price */
    var sum = (b1.lines || []).reduce(function (a, l) { return a + (l.price || 0) * (l.qty || 1); }, 0), agrees = [b1.subtotal, b1.total].some(function (x) { return x > 0 && (Math.abs(x - sum) / x <= 0.005 || (mine && b1.lines.length === 1 && Math.abs(x - mine.price) / x <= 0.005)); });
    if (mine && agrees && mine.sure !== false && p.price > 0 && (mine.amounts || []).length && !mine.amounts.some(function (n) { return Math.abs(n - p.price) / p.price <= 0.005 || Math.abs(n - p.price * (mine.qty || 1)) / p.price <= 0.005; })) {
      var up = mine.amounts.filter(function (n) { return n > p.price * 0.5; }).sort(function (x, y) { return x - y; })[0];
      if (up > p.price * 1.005) out.push(F("DP-12", "Price goes up in the basket", "observed", "Product page: " + m(p.price) + " · in the basket: " + m(up) + ".", "The same product costs more in the basket than on its own page, seconds later.", "This does not prove bait pricing; another seller or option may have been added. It proves the two prices differ.", at)); }
    if (ck && ck.stage === "checkout") {
      var base = b1.total || b1.subtotal, extra = (ck.fees || []).filter(function (f) { return !(b1.fees || []).some(function (g) { return g.label === f.label; }) && !(t.pageFees || []).some(function (g) { return g.label === f.label; }); });
      if (extra.length) out.push(F("DP-24", "Fee appears only at checkout", "observed", extra.map(function (f) { return f.label + " " + m(f.amount); }).join(" · ") + ".", "This cost was not on the product page or in the basket. It shows up at the last step.", "This does not prove the fee is unfair. It proves it was not shown earlier.", [{ u:"", t:"Checkout page" }]));
      if (base > 0 && ck.total > base * 1.005 && !extra.length) out.push(F("DP-24", "Total grows at checkout", "observed", "Basket: " + m(base) + " · checkout: " + m(ck.total) + " (+" + m(ck.total - base) + ").", "The amount to pay is higher at the last step than it was in the basket.", "This does not prove the extra is unfair; it can be delivery or tax. It proves the basket did not show the full cost.", [{ u:"", t:"Checkout page" }])); }
    if (ck && ck.stage === "login") out.push(F("DP-19", "Checkout asks for an account first", ck.guest ? "heuristic" : "observed", "After “" + (t.checkoutLabel || "Checkout") + "” the website shows a sign-in " + (ck.box ? "box" : "page") + (ck.guest ? ", with a guest option" : " and no guest option was found on it") + ".",
      ck.guest ? "You can go on as a guest, but signing in is asked for first." : "The full cost with delivery and fees can't be seen without signing in or giving your details.", "This does not prove there are extra costs. It proves they can't be checked before you identify yourself.", [{ u:"", t:ck.box ? "Sign-in box" : "Sign-in page" }]));
    return { findings:out, mine:mine, others:others }; }
  /* costs of the added product that only the basket or checkout stated, for its genuine price. Only when nothing else was in the basket */
  function basketCosts(t) {
    var a = t.after, ck = t.checkout && t.checkout.stage === "checkout" ? t.checkout : null, src = ck || a; if (!src || t.had || ((t.before || {}).lines || []).length || !a || a.lines.length !== 1) return null;
    var seen = {}, fees = []; [a, ck].forEach(function (r) { (r && r.fees || []).forEach(function (f) { if (!seen[f.label]) { seen[f.label] = 1; fees.push({ label:f.label, amount:f.amount }); } }); });
    var d = ck && ck.delivery != null ? ck.delivery : a.delivery; return fees.length || d != null ? { fees:fees, delivery:d == null ? null : d, stage:ck ? "checkout" : "basket" } : null; }

  return { TYPES:TYPES, rootOf:rootOf, tidy:tidy, whyNot:whyNot, typeOf:typeOf, addLinks:addLinks, next:next, count:count, across:across, group:group, mayPress:mayPress, NEVER_PRESS:NEVER_PRESS, sameLine:sameLine, basketFindings:basketFindings, basketCosts:basketCosts };
})();
if (typeof module !== "undefined" && module.exports) module.exports = CameoSite;
