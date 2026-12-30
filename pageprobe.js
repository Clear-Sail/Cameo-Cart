/* Cameo Cart — pageprobe.js v3.8.0. Runs only in tabs the website check opened itself, never in your own tabs, and only
   when the sidebar asks for one of these steps:
     read      open the page's own tabs and folded sections ("Returns", "Details"…), then read the page and its code
     add       press "Add to cart" once, after choosing a size when the shop insists on one
     basket    read the basket
     checkout  press the basket's "Checkout" button once; the page it leads to is then read with "reached"
     remove    take the same product out again
   Buttons are pressed only when their words are on the list for that step (CameoSite.mayPress). Anything that orders, pays,
   subscribes, joins or signs in is on a list that is never pressed. Nothing is typed. */
(function () {
  "use strict";
  if (window.__ccProbe) return; window.__ccProbe = true;
  var api = (typeof browser !== "undefined") ? browser : chrome, D = function () { return CameoDetectors; }, SITE = CameoSite;
  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function all(sel, root) { try { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); } catch (_) { return []; } }
  function press(el) {
    try { el.scrollIntoView({ block:"center" }); } catch (_) {}
    var r = el.getBoundingClientRect(), o = { bubbles:true, cancelable:true, clientX:r.left + r.width / 2, clientY:r.top + r.height / 2, button:0 };
    [["PointerEvent", "pointerdown"], ["MouseEvent", "mousedown"], ["PointerEvent", "pointerup"], ["MouseEvent", "mouseup"]].forEach(function (e) { try { el.dispatchEvent(new window[e[0]](e[1], o)); } catch (_) {} });
    el.click(); }
  /* Firefox holds fades still in a tab you can't see, so a box that fades in would stay invisible: no fades in these tabs */
  function still() { if (document.getElementById("cc-still")) return; try { var s = document.createElement("style"); s.id = "cc-still"; s.textContent = "*,*::before,*::after{transition-duration:0s!important;transition-delay:0s!important}"; (document.head || document.documentElement).appendChild(s); } catch (_) {} }
  /* boxes laid over the page, also ones that are still fading in */
  function boxes() { var l = D().overlays().map(function (o) { return o.el; }); all("[role='dialog'],[role='alertdialog'],[aria-modal='true'],dialog[open],[class*='modal' i],[class*='popup' i],[class*='dialog' i],[class*='drawer' i]").forEach(function (e) { if (l.indexOf(e) === -1 && D().there(e) && norm(e.textContent) && !l.some(function (x) { return x.contains(e); })) l.push(e); }); return l; }
  function words(e) { return norm(e.innerText || e.textContent); }
  function newBoxes(before) { return boxes().filter(function (e) { return before.every(function (b) { return b.el !== e || b.t !== words(e); }); }); }
  function boxesNow() { return boxes().map(function (e) { return { el:e, t:words(e) }; }); }
  function loginBox() { return boxes().filter(function (e) { return /\b(?:log ?in|sign ?in)\b/i.test(words(e)) && all("input", e).some(function (i) { return D().there(i) && /^(?:text|email|tel|password|number)?$/i.test(i.getAttribute("type") || ""); }); })[0] || null; }
  /* wait until the page has stopped changing for a moment (at most ms) */
  function calm(ms) { return new Promise(function (done) { var t0 = Date.now(), last = Date.now(), mo = new MutationObserver(function () { last = Date.now(); });
    try { mo.observe(document.documentElement, { childList:true, subtree:true, characterData:true }); } catch (_) {}
    (function look() { if (Date.now() - t0 >= ms || (document.readyState !== "loading" && Date.now() - last > 700)) { mo.disconnect(); done(); } else setTimeout(look, 250); })(); }); }

  /* ---------- the page's own tabs and folded sections ---------- */
  var SECTION = /\b(?:returns?|refunds?|replacements?|deliver(?:y|ies)|shipping|warranty|guarantee|terms|conditions|polic(?:y|ies)|details?|description|specifications?|features|more|faqs?|questions?|offers?|fees?|charges|cancel\w*|subscription|plans?|pricing|payment options|important information|what'?s included|about)\b/i;
  function insideMenu(el) { return !!el.closest("nav,header,[role='menu'],[role='menubar'],[role='navigation'],[role='combobox'],[aria-haspopup],form[role='search'],[class*='filter' i],[class*='language' i],[class*='currency' i]"); }
  function safeOpener(b) { var t = D().nameOfBtn(b); if (!t || t.length > 90 || SITE.NEVER_PRESS.test(t) || /^\W*(?:add|buy|remove|delete|checkout|submit|save|apply)\b/i.test(t)) return false;
    if (b.tagName === "A") { var h = b.getAttribute("href") || ""; if (h && h.charAt(0) !== "#" && !/^javascript:\s*(?:void|;|$)/i.test(h)) return false; }
    if (b.tagName === "INPUT" || (b.type === "submit" && b.form) || insideMenu(b)) return false; return D().there(b); }
  async function sections() {
    var n = 0; all("details:not([open])").slice(0, 30).forEach(function (d) { if (!insideMenu(d)) { d.open = true; n++; } });
    all("button[aria-expanded='false'],[role='button'][aria-expanded='false'],a[aria-expanded='false']").filter(function (b) { return safeOpener(b) && SECTION.test(D().nameOfBtn(b)); }).slice(0, 14).forEach(function (b) { press(b); n++; });
    if (n) await calm(1200);
    return n; }
  function pageTabs() { return all("[role='tab'][aria-selected='false'],[role='tab']:not([aria-selected])").filter(function (b) { return safeOpener(b) && !D().inCarousel(b); }).slice(0, 6); }

  function links() { var out = [], seen = {}; all("a[href]").forEach(function (a) { var u = a.href; if (!/^https?:/i.test(u) || seen[u] || out.length >= 700) return; seen[u] = 1;
    out.push({ u:u, t:norm(a.textContent || a.getAttribute("aria-label") || (a.querySelector("img[alt]") || {}).alt || a.title).slice(0, 80) }); }); return out; }
  /* the script files behind a countdown, a viewer or stock number: read by the background page, then compared with the screen */
  async function files(list) { try { var c = window.__ccCode = window.__ccCode || { files:[] }, urls = D().codeWants().filter(function (u) { return !c.files.some(function (x) { return x.u === u; }); }); if (!urls.length) return;
      var a = await api.runtime.sendMessage({ type:"readCode", urls:urls }); if (!a || !a.ok) return; c.files = c.files.concat(a.files || []);
      D().codeFindings().forEach(function (f) { f.evidence = D().scrub(f.evidence); for (var i = 0; i < list.length; i++) if (list[i].id === f.id && list[i].name === f.name) { list[i] = f; return; } list.push(f); }); } catch (_) {} }
  async function read(msg) {
    await calm(msg.quick ? 1500 : 2600);
    var g = null; try { g = D().gate(); } catch (_) {} if (g) return { gate:g, url:location.href };
    var l = links(), opened = 0; try { opened = await sections(); } catch (_) {}
    var r = D().readSite(), tabs = []; try { tabs = pageTabs(); } catch (_) {}
    for (var i = 0; i < tabs.length; i++) { try { var name = D().nameOfBtn(tabs[i]); press(tabs[i]); await calm(1000); opened++; var x = D().readSite();
        x.findings.forEach(function (f) { if (!r.findings.some(function (y) { return y.id === f.id && y.name === f.name; })) { f.evidence = "In the page's “" + name.slice(0, 40) + "” tab: " + f.evidence; r.findings.push(f); } });
        if (x.sig.returnDays != null && r.sig.returnDays == null) r.sig.returnDays = x.sig.returnDays; if (x.sig.leave) r.sig.leave = true; } catch (_) {} }
    await files(r.findings); r.code = D().codeInfo(); r.codeUrls = ((window.__ccCode || {}).files || []).filter(function (x) { return x.ok; }).map(function (x) { return x.u; });
    links().forEach(function (a) { if (!l.some(function (b) { return b.u === a.u; })) l.push(a); });
    r.links = l; r.opened = opened; r.url = location.href; r.kind = CameoRetailers.kindOf(location.href); return r; }

  /* ---------- basket test ---------- */
  function textBtns(root) { return all("button,input[type='submit'],input[type='button'],[role='button'],a", root); }
  function addButton() {
    var list = D().buyButtons().concat(textBtns().filter(function (b) { return D().there(b) && !D().inCarousel(b); })), out = [];
    list.forEach(function (b) { if (out.indexOf(b) !== -1) return; var t = D().nameOfBtn(b); if (b.id === "add-to-cart-button" && !t) t = "Add to Cart"; if (!SITE.mayPress("add", t)) return;
      if (b.closest("#sims-fbt,[id*='bought' i],[class*='bought' i],[class*='sticky' i]") && list.length > 1 && b.id !== "add-to-cart-button") return; out.push(b); });
    out.sort(function (a, b) { return (b.id === "add-to-cart-button") - (a.id === "add-to-cart-button") || a.getBoundingClientRect().top - b.getBoundingClientRect().top; });
    return out[0] || null; }
  function off(b) { return !!(b.disabled || b.getAttribute("aria-disabled") === "true" || /\b(?:disabled|sold-?out|unavailable|out-?of-?stock)\b/i.test(typeof b.className === "string" ? b.className : "")); }
  function cartLink() { var a = all("a[href]").filter(function (x) { try { var p = new URL(x.href); return SITE.rootOf(p.hostname) === SITE.rootOf(location.hostname) && /\/(?:shopping-?)?(?:cart|basket|bag|viewcart)(?:\/(?:view(?:\.html)?|index)?)?(?:\.\w+)?\/?$/i.test(p.pathname) && !/[?&](?:add|remove|action|delete)/i.test(p.search); } catch (_) { return false; } })[0]; return a ? a.href : null; }
  /* shops that insist on a size or an option: the first one that is not marked as gone */
  async function choose() { var done = [];
    all("select").forEach(function (s) { if (!D().there(s) || s.value || /qty|quantity|sort|country|state|currency|language/i.test((s.name || "") + " " + (s.id || ""))) return; var f = s.form; if (!f || !textBtns(f).some(function (b) { return SITE.mayPress("add", D().nameOfBtn(b)); })) return;
      var o = Array.prototype.filter.call(s.options, function (x) { return x.value && !x.disabled && !/sold ?out|unavailable|select|choose/i.test(x.textContent); })[0]; if (!o) return;
      s.value = o.value; s.dispatchEvent(new Event("input", { bubbles:true })); s.dispatchEvent(new Event("change", { bubbles:true })); done.push(norm(o.textContent)); });
    all("[role='radiogroup'],fieldset,[class*='size' i],[class*='swatch' i],[class*='variant' i]").slice(0, 60).forEach(function (g) { if (!D().there(g) || D().inCarousel(g) || insideMenu(g) || g.querySelector("[role='radiogroup'],fieldset")) return;
      var o = all("input[type='radio'],[role='radio'],button", g).filter(function (x) { var t = D().nameOfBtn(x) || x.value || ""; return !off(x) && t.length <= 24 && !SITE.NEVER_PRESS.test(t) && !/guide|chart|add|buy/i.test(t) && !(x.tagName === "BUTTON" && !/size|swatch|variant|option/i.test(String(g.className) + " " + String(x.className) + " " + (g.getAttribute("aria-label") || ""))); });
      if (o.length < 2 || o.some(function (x) { return x.checked || x.getAttribute("aria-checked") === "true" || x.getAttribute("aria-pressed") === "true" || /\b(?:selected|active)\b/i.test(typeof x.className === "string" ? x.className : ""); })) return;
      if (done.length >= 3) return; press(o[0]); done.push(norm(D().nameOfBtn(o[0]) || (o[0].labels && o[0].labels[0] ? o[0].labels[0].textContent : "") || o[0].value)); });
    if (done.length) await calm(1200); return done; }
  /* the website's own "Are you sure?" boxes would hold a tab you can't see: answered with OK while the test item is taken out */
  function quietDialogs() { try { var w = window.wrappedJSObject; if (!w || typeof exportFunction !== "function") return; exportFunction(function () { return true; }, w, { defineAs:"confirm" }); exportFunction(function () {}, w, { defineAs:"alert" }); } catch (_) {} }
  async function look() {
    await calm(2600); var g = null; try { g = D().gate(); } catch (_) {} if (g) return { gate:g };
    var r = D().readSite(), b = addButton(), only = !b && textBtns().some(function (x) { return D().there(x) && /^\W*buy\s*(?:it\s*)?now\b/i.test(D().nameOfBtn(x)); });
    return { product:r.facts, title:r.title, can:!!b, off:b ? off(b) : false, label:b ? D().nameOfBtn(b).slice(0, 40) || "Add to Cart" : null, onlyBuyNow:only, cart:cartLink(), url:location.href }; }
  async function add() {
    await calm(2600); var b = addButton(); for (var w = 0; !b && w < 6; w++) { await sleep(1000); b = addButton(); } if (!b) return { pressed:false, why:"No “Add to cart” button was found." };
    var picked = await choose(); b = addButton() || b; if (off(b)) return { pressed:false, why:"Its “" + (D().nameOfBtn(b).slice(0, 40) || "Add to cart") + "” button is switched off" + (picked.length ? ", also after choosing " + picked.join(", ") : "") + "." };
    var before = boxesNow(), label = D().nameOfBtn(b).slice(0, 40) || "Add to Cart"; quietDialogs();
    press(b); await sleep(1200); await calm(3500);
    var up = newBoxes(before), f = [], t = up.map(words).join(" | ");
    if (up.length) { f = D().readBasket("popup").findings;
      if (/\b(?:warranty|protection plan|insurance|membership|cover(?:age)? plan|extended|add[- ]on|gift ?wrap)\b/i.test(t) && /(?:₹|£|€|\$|\brs\.?)\s*\d/i.test(t)) f.push({ id:"DP-24", name:"An extra is offered right after you add", tier:"observed", evidence:D().scrub(t).slice(0, 200), detail:"Pressing “Add to cart” opens an offer for something else before you can go on.", notProven:"This does not prove the extra is poor value. It proves the step was added." }); }
    /* an offer in the way: its own "No thanks" */
    for (var i = 0; i < up.length; i++) { var no = textBtns(up[i]).filter(function (x) { return D().there(x) && SITE.mayPress("decline", D().nameOfBtn(x)); })[0]; if (no) { press(no); await calm(1500); break; } }
    var err = norm((document.body.innerText || "").match(/(?:please )?(?:select|choose) (?:a |an |your )?(?:size|colou?r|option|variant)\b[^.\n]{0,40}/i) || "");
    return { pressed:true, label:label, picked:picked, findings:f, drawer:D().readBasket("drawer").lines, need:err || null, cart:cartLink() }; }
  function checkoutButton() { return textBtns().concat(all("span[class*='button' i] input")).filter(function (b) { return D().there(b) && !off(b) && SITE.mayPress("checkout", D().nameOfBtn(b)); })[0] || null; }
  async function basket() { await calm(2600); var g = null; try { g = D().gate(); } catch (_) {} if (g) return { gate:g, lines:[], findings:[] }; await sleep(300);
    /* many baskets are filled in after the page has loaded */
    var r = D().readBasket("basket"); for (var w = 0; w < 7 && !r.lines.length && !r.empty && r.stage !== "login"; w++) { await sleep(1200); r = D().readBasket("basket"); } if (r.lines.length) { await calm(1500); r = D().readBasket("basket"); } var b = checkoutButton();
    r.clear = !!(r.lines.length || r.empty);
    await files(r.findings); r.url = location.href; r.checkoutLabel = b ? D().nameOfBtn(b).slice(0, 40) : null;
    if (!b) { var o = textBtns().filter(function (x) { return D().there(x) && /^\W*(?:place\s+(?:your\s+)?order|buy now|proceed to pay\w*|continue|pay\b.*)$/i.test(D().nameOfBtn(x)); })[0]; r.onlyLabel = o ? D().nameOfBtn(o).slice(0, 40) : null; }
    return r; }
  async function checkout() { var b = checkoutButton(); if (!b) return { pressed:false }; var label = D().nameOfBtn(b).slice(0, 40); setTimeout(function () { try { press(b); } catch (_) {} }, 60); return { pressed:true, label:label }; }
  async function reached() { await calm(3500); var g = null; try { g = D().gate(); } catch (_) {} if (g) return { gate:g, lines:[], findings:[] }; var r = D().readBasket("checkout"), lb = loginBox(); r.box = !!lb; if (lb && /\bguest\b/i.test(words(lb))) r.guest = true; await files(r.findings); r.path = location.pathname; return r; }
  async function remove(msg) { await calm(2600); quietDialogs();
    var rows = [], hit = null; for (var w = 0; w < 8; w++) { rows = D().basketRows(); hit = rows.filter(function (r) { return SITE.sameLine(D().lineOf(r), msg.product); })[0] || (msg.only && rows.length === 1 ? rows[0] : null); if (hit || (rows.length && w > 2) || D().readBasket("basket").empty) break; await sleep(1200); } if (!hit) return { pressed:false, lines:rows.length };
    var b = D().removers(hit).sort(function (x, y) { return x.querySelectorAll("*").length - y.querySelectorAll("*").length; })[0]; if (!b) return { pressed:false, lines:rows.length, why:"no Remove button" };
    var before = boxesNow(); press(b); await sleep(900); await calm(2500);
    var up = newBoxes(before); for (var i = 0; i < up.length; i++) { if (!/remove|delete/i.test(words(up[i]))) continue; var y = textBtns(up[i]).filter(function (x) { return D().there(x) && SITE.mayPress("yes", D().nameOfBtn(x)); })[0]; if (y) { press(y); await calm(2000); break; } }
    return { pressed:true, asked:up.length > 0 }; }

  var STEPS = { read:read, look:look, add:add, basket:basket, checkout:checkout, reached:reached, remove:remove };
  api.runtime.onMessage.addListener(function (msg) { if (!msg || msg.type !== "probe" || !STEPS[msg.step]) return;
    still(); return STEPS[msg.step](msg).then(function (r) { return JSON.parse(JSON.stringify({ ok:true, r:r })); }, function (e) { return { ok:false, error:String((e && e.message) || e).slice(0, 200) }; }); });
})();
