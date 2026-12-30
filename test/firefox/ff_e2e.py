"""Cameo Cart · end-to-end test in real Firefox, against the stand-in sites of fake_sites.py.

  1. pip install selenium mitmproxy          (Firefox must be installed; Selenium finds geckodriver)
  2. terminal A:  mitmdump --listen-host 127.0.0.1 -p 8899 --set connection_strategy=lazy -s test/firefox/fake_sites.py
  3. terminal B:  python test/firefox/ff_e2e.py            add --show to watch Firefox do it

--only=4 or --only=5,6 runs some scenarios (6 needs 5). To run parts side by side, give each its own folder
and proxy port (mitmdump -p 8901, PROXY_PORT=8901).

Twenty-four scenarios in one run:
  1. "Dell XPS 13 16GB RAM": shops + Google + DuckDuckGo + price history; unrelated laptops set aside.
  2. "Aashirvaad atta 5kg" as Groceries & staples, in INR, at pincode 500081: shops left out by type,
     unit prices for 1 / 5 / 10 kg packs, stores near the pincode from (stand-in) OpenStreetMap, and the
     pincode typed into each store website's own pincode box.
  3. "Verify this price" on a TechDeals product page.
  4. "Samsung Z Fold 6" with live location (Firefox's location service, pointed at a stand-in): the case,
     renewed, Fold5 and "No featured offers ₹34,999" listings must not win; websites' own "Use my current
     location" buttons answered with the position rounded to ~100 m; Amazon's pincode pop-up and reload; the
     main Overpass server busy (429) so a backup is used; findings stay open through redraws.
  5. "LG 7 kg front load washing machine": no ₹/kg unit price for an appliance; live location switched off.
     Amazon's listings are drawn 5 s after its page loads and must still be waited for.
  6. The same search with a Croma tab that never loads: it is given up on after 45 s; Finish early shows
     what was read, marked as partial.
  7. "Macbook Air M4 16GB RAM", no location given: comparison and news sites (Gadgets 360, Digit, 91mobiles, a shop's
     blog, and two unknown comparison pages) are never treated as shops and get no delivery finding; an Amazon page
     that says it cannot ship to the selected location is quoted and not recommended.
  8. The same with pincode 500081: the Amazon listing that ships there is now the best deal, the other is not.
  9. "Verify this price" on a comparison page, and on an Amazon page that does not ship to you.
  10. "Verify this price" on a Corsair 5200MHz memory module: only that exact module is accepted, never the 6000MHz, DDR4,
     2x16GB, white or 5600MHz ones; shops that find nothing for the full name are searched once more with a short one.
  11. Your window: refusing the wide access, Stop, Reset, a research tab in view at the end, tabs kept open, a restart.
  12. Financial helper: the sample table of the Smart Shopping guide, deal decoder, unit price, budget, and the currency
     converter with its first service down, all services down, and nothing saved.
  13. A shop shows a check page ("Click the button below to continue shopping") instead of the product or its search results.
  14. Pages built like Flipkart's and Croma's real ones: other products' prices, badges and stock lines are never this product's.
  15. Loose typing: the closest products when nothing is exactly what was typed, and typing mistakes.
  16. A brand's own website: its tab title leaves the brand out and its only prices are a late-loading box of other shops.
  17. Settings without API keys, page capture, order page, photos, both layouts, currency from your location.
  18. "Check this whole website": a shop full of tricks, an honest one that must come out clean, one that wants a size and a
     sign-in, one with only "Buy now"; basket and checkout page, and Stop while the product is in the basket.
  19. The same inside a research, for every shop found.
  20. One 32GB stick when everyone else sells two 16GB sticks: "Not found anywhere else".
  21. The code behind viewer numbers and countdowns, also in script files on another website; an honest look-alike stays clean.
  22. "Macbook": every model gets its own best deal, 40 pages, 8 at a time; "Macbook Air 16GB RAM": the M4 and M5 Airs only.
  23. Your pincode is set before the basket test, so the basket's delivery cost is yours.
  24. A product nobody sells, typed; and one that only the shown page has.
In scenarios 1-10 research must stay in one window behind the page in view and close every tab it opened, and no other.
In every scenario the moment the results first appear is recorded together with the research state at that
moment: nothing may be recommended while a tab, a web result, price history or a store is still being read.
Uses a fresh temporary Firefox profile (your own profile, history and logins are not touched).
Exit code 0 = every check passed. Screenshots and a log go to ./cameo-test-output/."""
import json, os, re, sys, time
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select

HERE = os.path.dirname(os.path.abspath(__file__))
EXT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.abspath("cameo-test-output"); os.makedirs(OUT, exist_ok=True)
REQLOG = os.path.join(OUT, "requests.log")
SHOW = "--show" in sys.argv
PORT = int(os.environ.get("PROXY_PORT", "8899"))
ONLY = [int(x) for a in sys.argv if a.startswith("--only=") for x in a[7:].split(",")]
if 6 in ONLY: ONLY = set(ONLY) | {5}   # 6 goes on from what 5 found
def want(n): return not ONLY or n in ONLY
UUID = "6a1f7c3e-0000-4000-8000-cafecafe0001"

o = Options()
if os.environ.get("FIREFOX"): o.binary_location = os.environ["FIREFOX"]
if not SHOW: o.add_argument("-headless")
o.add_argument("--width=760"); o.add_argument("--height=2400")
o.accept_insecure_certs = True            # the stand-in proxy's certificates
for k, v in {
    "network.proxy.type": 1, "network.proxy.http": "127.0.0.1", "network.proxy.http_port": PORT,
    "network.proxy.ssl": "127.0.0.1", "network.proxy.ssl_port": PORT, "network.proxy.no_proxies_on": "",
    "network.proxy.allow_hijacking_localhost": True, "network.trr.mode": 5, "network.http.http3.enable": False,
    "extensions.webextensions.uuids": json.dumps({"cameo-cart@cameocart.local": UUID}),
    "extensions.webextOptionalPermissionPrompts": False,   # accept the site-access prompt (the click is still real)
    "browser.shell.checkDefaultBrowser": False, "datareporting.policy.dataSubmissionEnabled": False,
    "app.normandy.enabled": False, "network.captive-portal-service.enabled": False, "layout.css.devPixelsPerPx": "2.0",
    "browser.safebrowsing.malware.enabled": False, "browser.safebrowsing.phishing.enabled": False,
    # Firefox's location service answers from a stand-in (17.44812, 78.39176); web pages' own prompts are NOT auto-answered
    "geo.enabled": True, "geo.provider.testing": True, "geo.provider.network.url": "https://location.example/v1/geolocate",
    "geo.provider.use_geoclue": False, "geo.provider.use_gpsd": False, "geo.provider.use_corelocation": False,
    "geo.provider.ms-windows-location": False, "geo.provider.network.scan": False, "geo.wifi.scan": False,
    "geo.provider.network.timeToWaitBeforeSending": 0, "geo.prompt.testing": False,
}.items():
    o.set_preference(k, v)
svc = Service(os.environ["GECKODRIVER"], service_args=["--allow-system-access"]) if os.environ.get("GECKODRIVER") else Service(service_args=["--allow-system-access"])
d = webdriver.Firefox(options=o, service=svc)
log = open(os.path.join(OUT, "run.log"), "w", encoding="utf-8")
fails = []
def say(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); log.write(s + "\n"); log.flush()
def check(ok, what):
    say(("PASS  " if ok else "FAIL  ") + what)
    if not ok: fails.append(what)
def txt(sel):
    try: return d.find_element(By.CSS_SELECTOR, sel).text
    except Exception: return ""
def visible(sel):
    try: return d.find_element(By.CSS_SELECTOR, sel).is_displayed()
    except Exception: return False
def shot(name):
    p = os.path.join(OUT, name); d.get_full_page_screenshot_as_file(p); say("screenshot", p)
def storage():
    return d.execute_async_script("var cb=arguments[arguments.length-1]; browser.storage.local.get().then(cb, function(e){ cb({error:String(e)}); });")
def pick(sel_id, value):
    Select(d.find_element(By.ID, sel_id)).select_by_value(value); time.sleep(0.3)
def typed(el_id, value):
    e = d.find_element(By.ID, el_id)
    d.execute_script("arguments[0].value=''; arguments[0].dispatchEvent(new Event('input',{bubbles:true}));", e)   # clear() fires no input event
    if value: e.send_keys(value)
    time.sleep(0.3)
def reqlog_size():
    return os.path.getsize(REQLOG) if os.path.exists(REQLOG) else 0
def reqlog_since(n):
    if not os.path.exists(REQLOG): return ""
    with open(REQLOG, encoding="utf-8") as f:
        f.seek(n); return f.read()
def norm(s):   # en-IN and en-US group digits differently
    return s.replace(",", "")
def wait_for(fn, secs=30):
    t0 = time.time()
    while time.time() - t0 < secs:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.5)
    return False
def chip(kind, key, on):
    el = d.find_element(By.CSS_SELECTOR, '.chip[data-%s="%s"]' % (kind, key))
    if ("sel" in (el.get_attribute("class") or "").split()) != on: el.click(); time.sleep(0.3)
def ticked(el_id, on):
    el = d.find_element(By.ID, el_id)
    if el.is_selected() != on: el.click(); time.sleep(0.3)
def is_open(dk):
    return d.execute_script("var k=arguments[0], x=[].slice.call(document.querySelectorAll('details[data-dk]')).filter(function(e){ return e.getAttribute('data-dk')===k; })[0]; return !!(x&&x.open);", dk)
def watch_results():
    """Record, whenever results or a page verdict become visible, what was still unread at that moment."""
    d.execute_script("""
      window.__seen=[]; if(window.__obs) window.__obs.disconnect();
      var box=document.getElementById('resBox'), pv=document.getElementById('pageVerdict'), was=!box.classList.contains('hidden');
      window.__was=was;
      function look(){
        var now=!box.classList.contains('hidden'), v=/lowest price found|cheaper elsewhere/i.test(pv.textContent||'');
        if((now&&!window.__was)||v){ browser.storage.local.get(['cc.task','cc.inspect']).then(function(r){
          var t=r['cc.task']||{}, i=r['cc.inspect']||{};
          if(window.__seen.length<40) window.__seen.push({status:t.status, tabs:(t.tabIds||[]).length, done:(t.done||[]).length, phase:i.taskId===t.id?i.phase:null,
            engine:i.engine&&i.engine.state, unread:(i.entries||[]).filter(function(e){ return e.state!=='done'&&e.state!=='failed'; }).length}); }); }
        window.__was=now; }
      window.__obs=new MutationObserver(look);
      window.__obs.observe(box,{attributes:true,attributeFilter:['class']}); window.__obs.observe(pv,{childList:true,subtree:true});""")
def check_first_shown(label):
    seen = d.execute_script("return window.__seen"); say("results first shown at:", seen[:1])
    check(visible("#resBox") and len(seen) > 0 and all(s["status"] in ("ready", "complete") and s["phase"] == "done" and s["unread"] == 0 and s["done"] >= s["tabs"]
          and s["engine"] not in ("pending", "approved", "opening") for s in seen), label + ": results appear only after every page was read")
def js(code, *args):
    """Run an async expression in the console page and return its value."""
    return d.execute_async_script("var cb=arguments[arguments.length-1], a=arguments; (async function(){ %s })().then(cb, function(e){ cb('ERR '+e); });" % code, *args)
def windows():
    """{window id: [tab ids]} and the active tab of each window, as Firefox reports them."""
    w = js("return (await browser.windows.getAll({populate:true})).map(function(w){ return {id:w.id, tabs:w.tabs.map(function(t){ return t.id; }), active:(w.tabs.filter(function(t){ return t.active; })[0]||{}).id}; });")
    return {x["id"]: x["tabs"] for x in w}, {x["id"]: x["active"] for x in w}
def one_ok(on):
    """'Approve once' on or off; off also takes back the access to all websites, so the second approval is really needed."""
    ticked("oneOkChk", on)
    if not on: js("return await browser.permissions.remove({origins:['*://*/*']});"); d.refresh(); time.sleep(2.5)
def picked_pages():
    """The result pages chosen from the web search, and the ones not opened with the reasons."""
    e = ((storage().get("cc.inspect") or {}).get("engine") or {})
    return " ".join(r["url"] + " " + r["title"] for r in e.get("list", [])), "\n".join("%s %s — %s" % (r["url"], r["title"], r["why"]) for r in e.get("skipped", []))
def run(label, budget=420, second=False):
    """Approve the plan and wait for 'Research complete'. second=True: the web-result pages need their own approval.
    Checks on the way that everything happens in this window, behind the page in view, and that all of it is closed after."""
    watch_results()
    tabs0, act0 = windows(); most = 0
    d.find_element(By.ID, "approveBtn").click()
    t0 = time.time(); asked = False; last = ""; moved = []
    while time.time() - t0 < budget:
        time.sleep(2)
        st = txt("#statusTitle") + " — " + txt("#statusBody")
        if st != last: say("[%s %3ds] %s" % (label, time.time() - t0, st)); last = st
        tb, ac = windows()
        if set(tb) != set(tabs0) or ac != act0: moved.append((sorted(tb), ac))
        most = max(most, sum(len(x) for x in tb.values()) - sum(len(x) for x in tabs0.values()))
        if visible("#engBox") and not asked:
            check(not visible("#resBox") and txt("#recBox") == "", label + ": no recommendation while web results wait for approval")
            yield "engBox"
            d.find_element(By.ID, "engApprove").click(); asked = True
        if txt("#statusTitle") in ("Research complete", "Something went wrong"): break
    check(txt("#statusTitle") == "Research complete", label + ": research completes by itself")
    time.sleep(2)
    check_first_shown(label)
    check(asked == second, label + (": asked a second time, as set" if second else ": approved once, never asked again"))
    check(not moved, label + ": same Firefox window throughout, your page stays in view" + (" " + str(moved[:2]) if moved else ""))
    tb, ac = windows()
    check(most > 0 and tb == tabs0 and ac == act0, label + ": at most %d research tabs at once, all closed, your own %d kept" % (most, sum(len(x) for x in tabs0.values())))
    check(most <= 26, label + ": never a flood of tabs")
    check("closed" in txt("#statusBody") and (storage().get("cc.inject") == {}), label + ": says so, and reads no tab any more")
    d.execute_script("document.querySelectorAll('details').forEach(function(x){ x.open=true; })")

try:
    say("Firefox", d.capabilities.get("browserVersion"))
    d.install_addon(EXT, temporary=True)
    with d.context(d.CONTEXT_CHROME):   # Marionette may not navigate to moz-extension:// itself
        d.execute_script("gBrowser.selectedTab = gBrowser.addTab(arguments[0], {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});",
                         "moz-extension://%s/sidebar.html" % UUID)
    time.sleep(2)
    for h in d.window_handles:
        d.switch_to.window(h)
        if d.current_url.startswith("moz-extension://"): break
    CONSOLE = d.current_window_handle
    time.sleep(1.5)
    if d.find_element(By.ID, "reloadChk").is_selected(): d.find_element(By.ID, "reloadChk").click()   # keeps the run short
    check(d.find_element(By.ID, "siteChk").is_selected() and d.find_element(By.ID, "cartChk").is_selected() and Select(d.find_element(By.ID, "pagesMax")).first_selected_option.text == "40", "by default: up to 40 pages, whole websites and the basket test")
    ticked("cartChk", False)
    if not os.environ.get("WHOLE_SITES"): ticked("siteChk", False)   # scenarios 1-17 test the research itself; 18-20 the whole websites

    # ---------- 1. Dell XPS 13 16GB RAM ----------
    if want(1):
        say("\n== 1. Dell XPS 13 16GB RAM")
        check(Select(d.find_element(By.ID, "catSel")).first_selected_option.text == "Anything", "product type defaults to Anything")
        check(Select(d.find_element(By.ID, "curSel")).first_selected_option.text == "Anything", "currency defaults to Anything")
        row = d.find_element(By.CSS_SELECTOR, ".searchrow")
        check(row.find_element(By.ID, "catSel").location["y"] == row.find_element(By.ID, "planBtn").location["y"], "type selector sits beside the search button")
        check(d.find_element(By.ID, "oneOkChk").is_selected() and d.find_element(By.ID, "closeChk").is_selected(), "'Approve once' and 'Close the tabs' are on by default")
        one_ok(False)
        typed("q", "Dell XPS 13 16GB RAM")
        d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        check("before opening them i will show you the list" in txt("#planInspect").lower() and "all websites" not in txt("#grantNote"), "'Approve once' off: the plan says a second approval will come")
        check("google.com/search" in txt("#planBox") and "duckduckgo" in txt("#planBox"), "plan lists Google and DuckDuckGo searches")
        check("OpenStreetMap" not in txt("#planBox"), "no pincode: nothing is sent to OpenStreetMap")
        shot("1-plan.png")
        for ev in run("xps", second=True):
            box = txt("#engBox")
            check("techdeals.example" in box and "laptopkart.example" in box and "megamart.example" in box, "offers the 3 matching shop pages from the web results")
            check("Samsung India" not in box.split("Not opened")[0] and "GadgetZone" not in box.split("Not opened")[0], "does not offer Galaxy Book4 / Dell 15 / XPS Plus results")
            shot("2-web-approval.png")
        rec, unrel = txt("#recBox"), txt("#unrelBox")
        check("TechDeals" in txt("#recBox .rec .rt") or "Core Ultra 7, 16GB, 512GB SSD" in txt("#recBox .rec .rt"), "best deal is the TechDeals listing (₹1,18,000 genuine)")
        check("118000" in norm(rec), "genuine price includes the ₹1,500 delivery")
        check(all(s in unrel for s in ["Galaxy Book4", "Dell 15", "Plus 9320", "32GB", "Sleeve"]), "unrelated listings are set aside, not ranked")
        check("PriceHistory.app" in rec and "PriceBefore" in rec, "price history from 2 tracker sites")
        check("'Was' price is above the highest price on record" in txt("#resList") and "finding" in rec, "fake 'was' price flagged from price history (third-party)")
        check("120998" in norm(txt("#resList")), "LaptopKart's ₹5,999 convenience fee is added")
        check("/pc" not in txt("#resList") and "pack size not stated" not in txt("#resList"), "no guessed unit price for laptops")
        shot("3-results.png")
        st = storage(); h = (st.get("cc.history") or [{}])[0]
        check(st.get("cc.inject") == {}, "finishing stops script injection into research tabs")
        check(len(h.get("extra", [])) == 3 and len(h.get("hist", [])) == 2, "history keeps web listings and price history")
        check("cc.audit" not in st and not visible("#auditIdle"), "the click counter is gone")

    # ---------- 2. Groceries, INR, pincode 500081 ----------
    if want(2):
        one_ok(True)
        say("\n== 2. Aashirvaad atta 5kg · Groceries & staples · INR · pincode 500081")
        mark = reqlog_size()
        pick("catSel", "grocery"); pick("curSel", "INR"); typed("pinIn", "500081"); pick("radiusSel", "5")
        offs = " ".join(e.text for e in d.find_elements(By.CSS_SELECTOR, ".chip.off"))
        check("Croma" in offs and "Reliance Digital" in offs and "Flipkart" not in offs, "electronics-only shops are dimmed for Groceries")
        typed("q", "Aashirvaad atta 5kg")
        d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        plan = txt("#planBox")
        check("amazon.in/s?k=Aashirvaad%20atta%205kg&i=grocery" in plan, "Amazon is searched in its grocery department")
        check("Left out" in plan and "Croma" in plan and "croma.com/searchB" not in plan, "Croma / Reliance Digital are left out for Groceries")
        check("gl=in" in plan and "kl=in-en" in plan, "INR steers Google and DuckDuckGo to India")
        check("500081" in plan and "OpenStreetMap" in plan and "pincode box" in plan, "plan discloses the pincode lookup and typing")
        shot("4-grocery-plan.png")
        check("all websites" in txt("#grantNote") and "without asking again" in plan, "the plan explains the one approval: access to all websites, and why")
        for ev in run("atta"): pass
        chosen, _ = picked_pages()
        check("groceryhub.example" in chosen and "GadgetZone" not in chosen, "web results: GroceryHub opened, the kneader machine is not")
        rec, near, res = txt("#recBox"), txt("#nearBox"), txt("#resList")
        first = txt("#recBox .rec")
        check("D-Mart" in first and "49.80/kg" in first, "best deal: D-Mart near you at ₹49.80/kg")
        check("Pack sizes differ" in rec, "pack sizes differ, so listings are ranked by unit price")
        check("54.00/kg" in res and "57.80/kg" in res and "56.00/kg" in res, "unit prices per kg shown for Flipkart 10 kg, Amazon 5 kg and 10 kg")
        check("STORES NEAR 500081" in near.upper() and "MADHAPUR" in near.upper(), "nearby stores for the pincode")
        check("Available at your nearest DMart store" in near, "D-Mart's website answer at 500081 is quoted")
        check("not deliverable to 500081" in near, "JioMart's website answer at 500081 is quoted")
        check("Ratnadeep" in near and "Croma" not in near and "Apollo" not in near, "only grocery chains listed (Croma, Apollo left out)")
        check("not available at your pincode" in rec, "JioMart is not recommended: its website says not deliverable")
        log2 = reqlog_since(mark)
        check("nominatim.openstreetmap.org/search?format=jsonv2" in log2 and "postalcode=500081" in log2, "pincode sent to Nominatim (as disclosed)")
        ov = [l for l in log2.splitlines() if "overpass-query" in l]
        check(ov and "around:5000,17.44800,78.39200" in ov[0] and "500081" not in ov[0], "Overpass gets coordinates only, rounded to ~100 m")
        check("site:dmart.in" in log2.replace("%3A", ":").replace("%20", " ").replace("+", " "), "D-Mart's own site searched via DuckDuckGo")
        shot("5-grocery-results.png")
        pick("filterKind", "offline"); time.sleep(0.8)
        off = txt("#resList")
        check("D-Mart" in off and "Amazon" not in off, "filter Offline shows the stores, not Amazon")
        pick("filterKind", "all"); pick("sortBy", "rating"); time.sleep(0.8)
        check(txt("#resList .res .rt") != "", "sort by rating works")
        pick("sortBy", "unit")
        d.find_element(By.CSS_SELECTOR, "[data-addprice]").click(); time.sleep(1)
        check(d.find_element(By.ID, "qStore").get_attribute("value") != "" and d.find_element(By.ID, "qQty").get_attribute("value") == "5", "Add price fills the store and the 5 kg pack")

    # ---------- 3. Verify this price on a TechDeals page ----------
    if want(3):
        say("\n== 3. Verify this price")
        pick("catSel", "any"); pick("curSel", "any"); typed("pinIn", ""); one_ok(True)
        mark = reqlog_size()
        d.switch_to.new_window("tab")
        d.get("https://www.techdeals.example/laptops/dell-xps-13-9340-16gb-512gb")
        time.sleep(2)
        d.switch_to.window(CONSOLE); d.refresh(); time.sleep(2.5)
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8)
        check(visible("#verifyBtn2"), "This page offers 'Verify this price' on a shop it doesn't support")
        d.find_element(By.ID, "verifyBtn2").click(); time.sleep(1.2)
        plan = txt("#planBox")
        check("Verify this price" in plan and "Dell XPS 13 9340 (Core Ultra 7, 16GB, 512GB SSD) Laptop" in plan and "Exact product only" in plan, "plan: the page's exact product name is searched")
        check("OpenStreetMap" not in plan, "pincode cleared: no nearby lookup")
        shot("6-verify-plan.png")
        for ev in run("verify"): pass
        check("techdeals.example" not in picked_pages()[0], "the page being verified is not opened again")
        v = txt("#verdictBox")
        check("VERIFY THIS PRICE" in v.upper() and "TECHDEALS.EXAMPLE" in v.upper(), "verdict card for the page")
        check(("Lowest price found" in v or "About the lowest price found" in v) and "118000" in norm(v), "verdict: TechDeals ₹1,18,000 is the lowest found")
        check("Discount check" in v and "42%" in v, "verdict: its 42% off is called out")
        check("does not prove" in v, "verdict states what it does not prove")
        log3 = reqlog_since(mark)
        check(log3.count("techdeals.example/laptops/dell-xps-13-9340") == 1, "your tab is read, not reloaded or reopened")
        shot("7-verify-results.png")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8)
        check("Lowest price found" in txt("#pageVerdict") or "About the lowest price found" in txt("#pageVerdict"), "the verdict also shows under This page")
        shot("8-verify-this-page.png")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.5)

    # ---------- 4. Samsung Z Fold 6 · live location ----------
    if want(4):
        say("\n== 4. Samsung Z Fold 6 · Anything · INR · live location")
        pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", "")
        ticked("pinChk", True)
        check(d.find_element(By.ID, "siteLocChk").is_selected(), "'Set my location on every product page' is on by default")
        mark = reqlog_size()
        d.find_element(By.ID, "liveBtn").click()
        wait_for(lambda: "Live location" in txt("#liveNote") or txt("#statusTitle") == "Could not use your location", 40)
        note = txt("#liveNote"); say("live note:", note, "|", txt("#statusTitle"), txt("#statusBody"))
        check("Madhapur" in note and "500081" in note, "live location found and named (Madhapur · 500081)")
        check(d.find_element(By.ID, "pinIn").get_attribute("value") == "500081", "pincode box filled from the live location")
        st = storage(); live = st.get("cc.live") or {}
        check(abs((live.get("lat") or 0) - 17.44812) < 1e-6 and abs((live.get("lon") or 0) - 78.39176) < 1e-6, "exact position kept only in this browser (cc.live)")
        perm = d.execute_async_script("var cb=arguments[arguments.length-1]; browser.permissions.contains({permissions:['geolocation']}).then(cb, function(e){ cb('ERR '+e); });")
        check(perm is True, "Firefox's location permission granted as an optional permission")
        log4 = reqlog_since(mark)
        check("nominatim.openstreetmap.org/reverse" in log4 and "lat=17.448&lon=78.392" in log4, "OpenStreetMap gets the position rounded to ~100 m to name the area")
        typed("q", "Samsung Z Fold 6")
        d.find_element(By.ID, "planBtn").click(); time.sleep(1.5)
        plan = txt("#planBox")
        check("live location (rounded to about 100 m)" in plan and "Use my current location" in plan, "plan discloses live location for nearby stores and websites")
        check("samsung.com" in plan and "sangeethamobiles.com" in plan, "plan includes Samsung's own stores and electronics chains")
        check("apple.com" not in plan and "dmart.in" not in plan, "other brands' stores and grocery chains are left out")
        shot("9-fold-plan.png")
        for ev in run("fold", 480): pass
        box, _ = picked_pages()
        check("phonehub.example" in box and "samsung.com" in box, "web results: PhoneHub and Samsung India opened")
        check("casekart" not in box, "web results: the Fold 6 case shop is not opened")
        rec, res, near, unrel = txt("#recBox"), txt("#resList"), txt("#nearBox"), txt("#unrelBox")
        best = txt("#recBox .rec .rt"); say("best:", best)
        check("Fold6" in best and "Case" not in best and "Cover" not in best, "best deal is a Fold6 phone, not a case")
        check("139999" in norm(txt("#recBox .rec")), "best deal: Flipkart ₹1,39,999")
        cards = [e.text for e in d.find_elements(By.CSS_SELECTOR, "#recBox .rec")]
        lone = re.compile(r"₹\s?34,?999(?![\d,])")   # ₹34,999 itself, not ₹1,34,999
        check(cards and not any(lone.search(c) for c in cards), "the ₹34,999 'other sellers' figure is in no recommendation")
        check("shows no price" in rec or "other sellers' offers" in rec, "the 'No featured offers' listing is explained as not recommended")
        fk = [e.text for e in d.find_elements(By.CSS_SELECTOR, "#resList .res") if "Flipkart" in e.text and "Fold6" in e.text]
        check(bool(fk) and "not disclosed: delivery" not in fk[0] and "Delivery cost not disclosed" not in fk[0], "Flipkart's 'Delivery by … | Free' counts as free delivery; no stale 'not disclosed' finding")
        check(bool(fk) and "Where you are (500081), set with the website’s own “Use my current location”" in fk[0], "Flipkart's location was set with its own location button")
        check(all(x in unrel for x in ["Case", "Renewed", "Fold5", "Back Cover"]), "case, back cover, renewed and Fold5 listings are set aside")
        check("/kg" not in res and "/g " not in res and "pack size not stated" not in res, "no unit price on phones (239 g is the phone's weight)")
        rows = [e.text for e in d.find_elements(By.CSS_SELECTOR, "#resList .res")]
        nf = [r for r in rows if "512GB" in r]
        check(bool(nf) and ("no price on its page" in nf[0] or "offers only" in nf[0]) and not lone.search(nf[0].split("search page said")[0]),
              "the 'No featured offers' listing shows no price of its own")
        allt = rec + res + near
        check("Hyderabad 500081" in allt, "Amazon: pincode typed into its pop-up, page reloaded, 'Deliver to Hyderabad 500081' quoted")
        check("Delivery by 25 Dec" in allt, "Flipkart: its 'Use my current location' answered; its delivery promise quoted")
        check("Out of stock at 500081" in allt, "Reliance Digital: its pincode answer quoted")
        check("Delivering to Madhapur, 500081" in allt and "Samsung Smart Plaza" in near, "Samsung: its location button answered; the store is listed")
        check("In stock at Sangeetha Mobiles" in allt, "Sangeetha: its 'Detect my location' answered")
        check("Service Centre" not in near and "DMart" not in near, "service centre and grocery stores are not listed")
        check("Bajaj" in near and "only the 4 nearest" in near, "the 5th chain is listed but its website is not searched")
        check("overpass-api.de failed (HTTP 429)" in near and "overpass.private.coffee" in near, "busy Overpass server: the backup server is used and said so")
        log4 = reqlog_since(mark)
        check("/in/api/geo?lat=17.448&lon=78.392" in log4 and "/api/geo2pin?lat=17.448&lon=78.392" in log4, "websites asking for your location get it rounded to ~100 m")
        check("17.4481" not in log4 and "78.3917" not in log4, "the exact position never leaves the browser")
        ov = [l for l in log4.splitlines() if "overpass-query" in l]
        check(len(ov) >= 2 and all("around:5000,17.44800,78.39200" in l for l in ov), "Overpass gets the rounded position only")
        check("samsung.com/us/" not in log4 and "casekart.example" not in log4, "Samsung US page and the case shop are never opened")
        check(bool(os.environ.get('WHOLE_SITES')) or ("/dp/B0FOLD6CS1" not in log4 and "itmFOLDCVRFK" not in log4 and "/dp/B0FOLD6RN1" not in log4), "case and renewed product pages are never opened")
        shot("10-fold-results.png")
        # bug 4: the findings opened with the small arrow stay open through redraws
        d.execute_script("document.querySelectorAll('#resList details[data-dk]').forEach(function(x){ x.open=false; })"); time.sleep(0.8)
        dets = d.find_elements(By.CSS_SELECTOR, "#resList details[data-dk]")
        check(len(dets) > 0, "listings have expandable findings")
        if dets:
            dk = dets[0].get_attribute("data-dk")
            dets[0].find_element(By.TAG_NAME, "summary").click(); time.sleep(0.6)
            check(is_open(dk), "clicking the arrow opens the findings")
            d.execute_script("window.__mut=0; new MutationObserver(function(){ window.__mut++; }).observe(document.getElementById('resList'), {childList:true, subtree:true});")
            d.execute_async_script("var cb=arguments[arguments.length-1]; browser.storage.local.get('cc.nearby').then(function(r){ var n=r['cc.nearby']; n.at=Date.now(); return browser.storage.local.set({'cc.nearby':n}); }).then(function(){ cb(true); }, function(e){ cb(String(e)); });")
            pick("sortBy", "rating"); pick("sortBy", "total"); time.sleep(8)
            say("redraws seen:", d.execute_script("return window.__mut"))
            check(d.execute_script("return window.__mut") > 0 and is_open(dk), "findings stay open through redraws and a re-sort (8 s later)")
            shot("11-findings-stay-open.png")
        st = storage(); hist = json.dumps(st.get("cc.history") or [])
        check("17.448" not in hist and "78.39" not in hist, "history keeps no coordinates")
        check("17.448" not in json.dumps(st.get("cc.task") or {}) and "17.448" not in json.dumps(st.get("cc.nearby") or {}) and "17.448" not in json.dumps(st.get("cc.inspect") or {}),
              "the finished task, store list and inspection keep no coordinates")
        d.find_element(By.ID, "liveStop").click(); time.sleep(1.5)
        st = storage()
        perm = d.execute_async_script("var cb=arguments[arguments.length-1]; browser.permissions.contains({permissions:['geolocation']}).then(cb, function(e){ cb('ERR '+e); });")
        check("cc.live" not in st and perm is False and not visible("#liveNote"), "'Stop using it' deletes the position and gives back the permission")

    # ---------- 5. Washing machine · no unit price · live location off ----------
    if want(5):
        say("\n== 5. LG 7 kg front load washing machine")
        pick("catSel", "any"); typed("pinIn", ""); pick("curSel", "any"); pick("sortBy", "unit")
        for h in ["flipkart.com", "reliancedigital.in", "croma.com"]: chip("host", h, False)
        for e in ["google", "duckduckgo"]: chip("eng", e, False)
        ticked("histChk", False)
        typed("q", "LG 7 kg front load washing machine")
        d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        plan = txt("#planBox")
        check("OpenStreetMap" not in plan and "Use my current location" not in plan, "no location: nothing about you is sent")
        for ev in run("washer", 240):
            pass
        rec, res = txt("#recBox"), txt("#resList")
        check("LG 7 Kg" in txt("#recBox .rec .rt"), "best deal is the LG 7 kg machine")
        check("/kg" not in rec + res and "pack size not stated" not in res, "no ₹/kg unit price for a washing machine")
        check("Whirlpool" in txt("#unrelBox"), "the other brand is set aside")
        shot("12-washer-results.png")

    # ---------- 6. A tab that never loads · Finish early ----------
    if want(6):
        say("\n== 6. A search tab that never loads, then Finish early")
        chip("host", "croma.com", True)
        typed("q", "LG 7 kg front load washing machine")
        d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        watch_results(); d.find_element(By.ID, "approveBtn").click(); t0 = time.time()
        time.sleep(25)
        check(txt("#statusTitle") == "Reading search tabs…" and txt("#runProg") == "1 / 2", "one tab still loading: research waits for it")
        check(not visible("#resBox") and visible("#holdNote") and txt("#finishBtn") == "Finish early", "nothing recommended meanwhile; the sidebar says why")
        shot("13-holding.png")
        check(wait_for(lambda: txt("#statusTitle") == "Inspecting pages…", 40) and time.time() - t0 > 40, "after 45 s it goes on without the tab")
        check("1 tab(s) gave no reading" in txt("#runState"), "the tab that gave no reading is reported")
        check(not visible("#resBox") and d.execute_script("return window.__seen.length") == 0, "still nothing recommended while product pages are read")
        d.find_element(By.ID, "finishBtn").click(); time.sleep(2.5)
        check(visible("#resBox") and "LG 7 Kg" in txt("#recBox") and "partial reading" in txt("#partNote"), "Finish early shows what was read, marked as partial")
        d.find_element(By.CSS_SELECTOR, '[data-hview="1"]').click(); time.sleep(1)
        say("history view:", txt("#resTitle"), "| partial note:", txt("#partNote"))
        check("HISTORY" in txt("#resTitle").upper() and visible("#recBox") and not visible("#partNote"), "a finished research opens from History, without the partial note")
        d.find_element(By.CSS_SELECTOR, '[data-hview="0"]').click(); time.sleep(1)
        check("partial reading" in txt("#partNote"), "the one ended early keeps its partial note in History")
        for h in ["flipkart.com", "reliancedigital.in", "croma.com"]: chip("host", h, True)
        for e in ["google", "duckduckgo"]: chip("eng", e, True)

    # ---------- 7. MacBook Air M4 · comparison sites · not deliverable ----------
    def row_of(*words):
        return next((e.text for e in d.find_elements(By.CSS_SELECTOR, "#resList .res") if all(w in e.text for w in words)), "")
    def aside():
        return next((e.text for e in d.find_elements(By.CSS_SELECTOR, "#unrelBox details") if "Compare prices" in e.text), "")
    NOT_DISCLOSED = "Delivery cost not disclosed"
    if want(7):
        say("\n== 7. Macbook Air M4 16GB RAM · no location given")
        d.switch_to.new_window("tab"); d.get("https://www.amazon.in/reset-location"); time.sleep(1); d.close(); d.switch_to.window(CONSOLE)
        pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", "")
        one_ok(False)
        mark = reqlog_size()
        typed("q", "Macbook Air M4 16GB RAM")
        d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("mac", second=True):
            d.execute_script("document.querySelectorAll('#engBox details').forEach(function(x){ x.open=true; })")
            offered, _, notop = txt("#engBox").partition("Not opened")
            check(not any(x in offered for x in ["gadgets360", "digit.in", "91mobiles", "telecomtalk", "croma.com"]), "Gadgets 360, Digit, 91mobiles, news and Croma's blog are not offered as shops")
            check(notop.count("sells and delivers nothing itself") == 3 and "news or review site" in notop and "news, blog or help page" in notop, "each is listed with the reason")
            check(all(x in offered for x in ["macstore.example", "istoreplus.example", "laptopbarn.example"]), "real shops are offered")
            shot("14-mac-approval.png")
        rec, res, a = txt("#recBox"), txt("#resList"), aside()
        best = txt("#recBox .rec"); say("best:", best[:160].replace("\n", " | "))
        check("Flipkart" in best and "91990" in norm(best), "best deal: Flipkart ₹91,990, which delivers")
        amz = row_of("Amazon", "Sky Blue")
        check("Not delivered to your location" in amz and "This item cannot be shipped to your selected delivery location." in amz, "Amazon: its own words are quoted — it cannot be shipped to your location")
        check("Mumbai 400001" in amz, "Amazon: the delivery location set there is shown")
        check(NOT_DISCLOSED not in amz and "not disclosed: delivery" not in amz.lower() and "HR-02" not in amz, "Amazon: no 'delivery not disclosed' claim")
        mid = row_of("Amazon", "Midnight")
        check("Not delivered to your location" in mid and NOT_DISCLOSED not in mid, "Amazon page without a price: same, and the location is the reason given")
        cro = row_of("Croma")
        check("Not available for your pincode" in cro and NOT_DISCLOSED not in cro and "HR-02" not in cro, "Croma: 'Not available for your pincode' is quoted, not called undisclosed")
        fk = row_of("Flipkart")
        check(bool(fk) and "Not delivered" not in fk, "'Cash on Delivery / Express delivery not available' does not mean 'not delivered'")
        check("pricewala.example" in a and "laptoplinks.example" in a and "Amazon" in a and "Flipkart" in a and "Reliance Digital" in a, "unknown comparison pages are recognised by where their buy buttons lead")
        check("pricewala" not in (res + rec).lower() and "laptoplinks" not in (res + rec).lower(), "comparison pages are not ranked")
        check(NOT_DISCLOSED not in a and "HR-02" not in a, "no delivery finding on comparison pages")
        urls = [b.get_attribute("data-openurl") for b in d.find_elements(By.CSS_SELECTOR, "#unrelBox [data-openurl]")]
        say("shop links:", urls)
        check("https://www.amazon.in/dp/B0MACM4SB1" in urls and not any("tag=" in (u or "") for u in urls), "the shop link is offered without the affiliate tag")
        sp = row_of("specsheet") or row_of("₹79,990")
        check("may not sell this itself" in rec and "79990" not in norm(best) and NOT_DISCLOSED not in sp, "a page with a price but nothing to buy is not recommended or blamed")
        ms = row_of("macstore")
        check(bool(ms) and "free" in d.execute_script("return JSON.stringify(document.querySelector('#recBox').textContent)").lower() and "Not delivered" not in ms and "may not sell" not in ms, "a real shop that mentions Amazon Pay and Amazon stays a shop")
        ip = row_of("istoreplus")
        check("shown only after you enter your location" in ip and NOT_DISCLOSED not in ip, "a shop that asks for a pincode first: said so, not called undisclosed")
        lb = row_of("laptopbarn")
        check(NOT_DISCLOSED in lb, "a shop that says nothing about delivery is still reported")
        log7 = reqlog_since(mark)
        check(not any(x in log7 for x in ["gadgets360.com/", "digit.in/", "91mobiles.com/", "telecomtalk.info/", "croma.com/unboxed"]), "none of those sites was opened")
        shot("15-mac-results.png")
        d.find_element(By.CSS_SELECTOR, '[data-hview="0"]').click(); time.sleep(1)
        check("pricewala.example" in txt("#unrelBox") and "Not delivered to your location" in txt("#resList"), "History shows the same")
        d.execute_script("document.getElementById('viewClose').click()"); time.sleep(0.5)

    # ---------- 8. the same at pincode 500081 ----------
    if want(8):
        one_ok(True)
        say("\n== 8. Macbook Air M4 16GB RAM · pincode 500081")
        pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", "500081"); ticked("siteLocChk", True)
        typed("q", "Macbook Air M4 16GB RAM")
        d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("mac-pin", 480): pass
        rec, best = txt("#recBox"), txt("#recBox .rec"); say("best:", best[:160].replace("\n", " | "))
        check("Amazon" in best and "84990" in norm(best), "at 500081 Amazon ships the Sky Blue one: best deal ₹84,990")
        sb, mid, ip = row_of("Amazon", "Sky Blue"), row_of("Amazon", "Midnight"), row_of("istoreplus")
        check("Not delivered" not in sb and "cannot be shipped" not in sb and NOT_DISCLOSED not in sb, "no stale 'cannot be shipped' from before the location was set")
        check("Not delivered to your location" in mid and "Hyderabad 500081" in mid, "the Midnight one still cannot be shipped, now to Hyderabad 500081")
        check("99" in norm(ip) and "shown only after" not in ip and NOT_DISCLOSED not in ip, "iStorePlus: its ₹99 delivery is read once the pincode is set")
        check("93999" in norm(ip), "iStorePlus: genuine price includes the ₹99")
        shot("16-mac-pin.png")

    # ---------- 9. Verify on a comparison page, and on a page that does not ship to you ----------
    if want(9):
        say("\n== 9. Verify this price: comparison page, undeliverable page")
        d.switch_to.new_window("tab"); d.get("https://www.amazon.in/reset-location"); time.sleep(1); d.close(); d.switch_to.window(CONSOLE)
        pick("catSel", "any"); pick("curSel", "any"); typed("pinIn", "")
        def verify(url, label):
            d.switch_to.new_window("tab"); d.get(url); time.sleep(2)
            d.switch_to.window(CONSOLE); d.refresh(); time.sleep(2.5)
            d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8)
            d.find_element(By.ID, "verifyBtn2" if visible("#verifyBtn2") else "verifyBtn").click(); time.sleep(1.2)
            for ev in run(label): pass
            return txt("#verdictBox")
        v = verify("https://www.gadgets360.com/apple-macbook-air-m4-price-in-india", "verify-g360"); say(v.replace("\n", " | "))
        check("doesn't sell it" in v and "takes no orders and delivers nothing" in v, "verdict: Gadgets 360 doesn't sell or deliver")
        check("Amazon" in v and "84990" in norm(v) and "Best shop listing" in v, "verdict: names the shops its links lead to, and the best shop listing")
        check("Lowest price found" not in v and "Not disclosed" not in v and "deceptive" not in v, "verdict: no price or deceptive-design claim about it")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(1)
        check("doesn't sell it" in txt("#pageVerdict"), "the same verdict shows under This page")
        shot("17-verify-g360.png")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.5)
        v = verify("https://www.amazon.in/dp/B0MACM4MN1", "verify-amz"); say(v.replace("\n", " | "))
        check("Not delivered to your location" in v and "cannot be shipped" in v and "Best shop listing" in v, "verdict: an Amazon page with no price that does not ship to you")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(1)
        say("this page:", txt("#pDeliv"), "|", txt("#pGen"))
        check("Not available to your location" in txt("#pDeliv") and "cannot be shipped" in txt("#pDeliv"), "This page: delivery 'Not available to your location', quoted")
        check(NOT_DISCLOSED not in txt("#findList"), "This page: no 'delivery not disclosed' finding")
        shot("18-verify-amz.png")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.5)
        v = verify("https://www.amazon.in/dp/B0MACM4SB1", "verify-amz2"); say(v.replace("\n", " | "))
        check("Not delivered to your location" in v and "84990" in norm(v) and "Lowest price found" not in v and "Not disclosed" not in v and "Open the best shop listing" in v, "verdict: the cheapest page is not called a good price when it does not ship to you")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(1)
        check("Not available to your location" in txt("#pDeliv") and "not disclosed" not in txt("#pGen"), "This page: price shown, delivery not available to you, nothing 'not disclosed'")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.5)
    # ---------- 10. The exact product: Corsair Vengeance 32GB 5200MHz ----------
    def console_tab():
        d.switch_to.window(CONSOLE); d.refresh(); time.sleep(2.5)
    if want(10):
        say("\n== 10. Verify this price: CORSAIR Vengeance 32GB RAM (1x32GB) DDR5 5200MHz")
        name = "CORSAIR Vengeance 32GB RAM (1x32GB) DDR5 DRAM 5200MHz Memory Kit Black CMK32GX5M1B5200C40"
        pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", ""); one_ok(True)
        d.switch_to.new_window("tab"); d.get("https://www.amazon.in/dp/B0CORS5201"); time.sleep(2.5); console_tab()
        mark = reqlog_size()
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8)
        d.find_element(By.ID, "verifyBtn2" if visible("#verifyBtn2") else "verifyBtn").click(); time.sleep(1.2)
        plan = txt("#planBox")
        check("“" + name + "”" in plan and "s?k=CORSAIR%20Vengeance%2032GB%20RAM%20(1x32GB)%20DDR5%20DRAM%205200MHz%20Memory%20Kit%20Black%20CMK32GX5M1B5200C40" in plan, "the full product name is searched, not a shortened one")
        check("Exact product only" in plan and "searched once more for “CORSAIR Vengeance 32GB RAM DDR5 5200MHz CMK32GX5M1B5200C40”" in plan, "plan: exact product only, and the shorter name used where the full one finds nothing")
        shot("20-corsair-plan.png")
        for ev in run("corsair"): pass
        rec, res, unrel, v = txt("#recBox"), txt("#resList"), txt("#unrelBox"), txt("#verdictBox")
        cards = [e.text for e in d.find_elements(By.CSS_SELECTOR, "#recBox .rec")]
        for i, c in enumerate(cards): say("deal %d:" % (i + 1), c[:130].replace("\n", " | "))
        check("8799" in norm(cards[0]) and "Flipkart" in cards[0], "best deal: Flipkart's 5200MHz module, ₹8,799")
        nxt = next((c for c in cards if c.upper().startswith("NEXT BEST")), "")
        check("9290" in norm(nxt) and "Croma" in nxt, "second best: Croma's, whose page states the same model number (one stick)")
        rs = next((e.text for e in d.find_elements(By.CSS_SELECTOR, "#resList .res") if "8849" in norm(e.text)), ""); check("whether it is one 32GB stick" in rs + rec, "RamStore's ₹8,849 one doesn't say one stick or two: ranked after those that do, and it says so")
        check("6000" not in rec + v and "6000" not in res, "no 6000MHz module is recommended, ranked or named as second best")
        check(not any(x in res + rec for x in ["2x16GB", "DDR4", "White", "5600"]), "nor the 2x16GB kit, DDR4, white or 5600MHz ones")
        check("CMK32GX5M1E6000C36, not CMK32GX5M1B5200C40" in unrel, "the 6000MHz one is set aside, with the reason")
        check("Different speed: it says 5600MHz" in unrel or "CMK32GX5M1B5600C40" in unrel, "a card without a speed is opened and its page's 5600MHz sets it aside")
        cr = next((e.text for e in d.find_elements(By.CSS_SELECTOR, "#resList .res") if "Croma" in e.text), "")
        check("9290" in norm(cr), "Croma's vague title is accepted: its page states the same model number")
        check("PriceHistory.app" in rec + v and "8299" in norm(rec + v + res), "price history of the 5200MHz module")
        log10 = reqlog_since(mark)
        fk = [l for l in log10.splitlines() if "flipkart.com/search" in l]
        check(len(fk) == 2 and "Memory%20Kit" in fk[0] and "Memory" not in fk[1], "Flipkart: full name first, then once more with the short name")
        check(len([l for l in log10.splitlines() if "amazon.in/s?" in l]) == 1, "Amazon found it at once: not searched again")
        check(not any(x in log10 for x in ["B0CORS6001", "B0CORSKIT2", "B0CORSLPX1", "B0CORSWHT1", "CORS6000FK", "ramhub.example", "6000mhz-amazon"]), "no page of another version was opened")
        check(log10.count("/dp/B0CORS5201") == 0, "your own Amazon tab is read, not reloaded or opened again")
        shot("21-corsair-results.png")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8)
        check("Cheaper elsewhere" in txt("#pageVerdict") and "8799" in norm(txt("#pageVerdict")), "This page: cheaper elsewhere, ₹8,799")
        shot("22-corsair-this-page.png")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.5)
        # the short, typed search from the same product
        typed("q", "Corsair Vengeance 32GB DDR5 5200MHz")
        d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("corsair-typed"): pass
        rec, res = txt("#recBox"), txt("#resList")
        check("6000" not in rec + res and "DDR4" not in rec + res and "5200" in rec, "typed search: only 5200MHz modules, too")

    # ---------- 11. Your window and your tabs ----------
    if want(11):
        say("\n== 11. One window: refusing, stopping, keeping tabs, looking at a research tab, restart")
        pick("catSel", "any"); pick("curSel", "any"); typed("pinIn", "")
        for h in ["flipkart.com", "reliancedigital.in", "croma.com"]: chip("host", h, False)
        chip("eng", "duckduckgo", False); ticked("histChk", False)
        d.switch_to.new_window("tab"); d.get("https://www.techdeals.example/laptops/dell-xps-13-9340-16gb-512gb"); time.sleep(1.5); console_tab()
        for h in ["flipkart.com", "reliancedigital.in", "croma.com"]: chip("host", h, False)
        chip("eng", "duckduckgo", False)
        def plan(q):
            typed("q", q); d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        def go():
            d.find_element(By.ID, "approveBtn").click(); return wait_for(lambda: txt("#statusTitle") in ("Reading search tabs…", "Inspecting pages…"), 15)
        # refusing the wide access
        ticked("oneOkChk", True); time.sleep(0.5)
        # shops an earlier research was allowed to open are unknown again
        js("var p=await browser.permissions.getAll(); await browser.permissions.remove({origins:p.origins.filter(function(o){ return o==='*://*/*'||o.indexOf('.example/')!==-1; })}); return 1;")
        plan("Dell XPS 13 16GB RAM"); tabs0, act0 = windows()
        d.execute_script("window.__asked=[]; window.__req=browser.permissions.request; browser.permissions.request=function(p){ window.__asked.push(p.origins); return Promise.resolve(false); };")
        d.find_element(By.ID, "approveBtn").click(); time.sleep(1.5)
        asked = d.execute_script("return window.__asked")
        check(len(asked) == 1 and "*://*/*" in asked[0] and txt("#statusTitle") == "Access not granted" and windows()[0] == tabs0, "refused: nothing opens, and it says how to allow only the named sites (%d request(s), “%s”, tabs %s → %s)" % (len(asked), txt("#statusTitle"), tabs0, windows()[0]))
        check("all websites" not in txt("#grantNote"), "the plan then asks for the named sites only")
        d.find_element(By.ID, "approveBtn").click(); time.sleep(1.5)
        asked = d.execute_script("var a=window.__asked; browser.permissions.request=window.__req; return a")
        check(len(asked) == 2 and "*://*/*" not in asked[1], "the second time only the named sites are requested")
        js("return await browser.permissions.remove({origins:['*://*/*']});")
        for ev in run("named-sites", second=True): pass
        # "Approve once" off: the list is shown first, also when Firefox has already allowed the sites on it
        ticked("oneOkChk", False); time.sleep(0.5)
        check(js("return (await browser.permissions.contains({origins:['https://www.techdeals.example/*']}));") is True, "access to the found shops was given before")
        plan("Dell XPS 13 16GB RAM"); check("ask you once more" in txt("#planInspect"), "the plan says that it will ask again")
        for ev in run("approve-once-off", second=True): pass
        ticked("oneOkChk", True); time.sleep(0.5)
        # Stop
        plan("Dell XPS 13 16GB RAM"); tabs0, act0 = windows(); check(go(), "research started")
        time.sleep(3); tb, ac = windows()
        check(set(tb) == set(tabs0) and sum(map(len, tb.values())) > sum(map(len, tabs0.values())) and ac == act0, "its tabs open in this window, behind your page")
        d.find_element(By.ID, "stopBtn").click(); time.sleep(3)
        check(windows()[0] == tabs0 and txt("#statusTitle") == "Stopped", "Stop closes the research tabs only: your window and tabs stay")
        # looking at a research tab when it ends
        plan("LG 7 kg front load washing machine"); chip_eng = None
        tabs0, act0 = windows(); check(go(), "research started")
        js("var t=(await browser.storage.local.get('cc.task'))['cc.task']; await browser.tabs.update(t.tabIds[0],{active:true}); return 1;")
        ok = wait_for(lambda: js("var t=(await browser.storage.local.get('cc.task'))['cc.task']; return t.status;") == "complete", 120); time.sleep(3)
        check(ok and windows() == (tabs0, act0), "you were looking at a research tab: back on your own page afterwards")
        # tabs kept when closing is off
        ticked("closeChk", False); plan("LG 7 kg front load washing machine"); tabs0, act0 = windows(); check(go(), "research started")
        wait_for(lambda: txt("#statusTitle") == "Research complete", 120); time.sleep(1)
        tb, ac = windows(); extra = [t for w in tb for t in tb[w] if t not in tabs0.get(w, [])]
        check(len(extra) > 0 and ac == act0 and "still open" in txt("#statusBody"), "'Close the tabs' off: they stay open, and it says so")
        js("await browser.tabs.remove(a[0]); return 1;", extra); ticked("closeChk", True)
        # Firefox restarted meanwhile: tab numbers are not trusted
        plan("Dell XPS 13 16GB RAM"); tabs0, act0 = windows(); check(go(), "research started")
        js("await browser.storage.session.set({'cc.sess':'another-session'}); return 1;"); wait_for(lambda: txt("#statusTitle") == "Research ended", 20)
        tb, ac = windows(); extra = [t for w in tb for t in tb[w] if t not in tabs0.get(w, [])]
        check(txt("#statusTitle") == "Research ended" and len(extra) > 0, "after a restart the old research ends and no tab is closed by its old number")
        js("await browser.tabs.remove(a[0]); return 1;", extra)
        # a window must never be closed with its last tab
        left = js("""var w=await browser.windows.create({url:['about:blank','about:blank']}), t=(await browser.windows.get(w.id,{populate:true})).tabs.map(function(x){ return x.id; });
          await closeTabs({id:'x', sess:await sessId(), windowId:w.id, homeTab:null, tabIds:t});
          var now=(await browser.windows.getAll({populate:true})).filter(function(x){ return x.id===w.id; })[0], r=now?now.tabs.filter(function(x){ return t.indexOf(x.id)===-1; }).length+'/'+now.tabs.length:'closed'; if(now) await browser.windows.remove(w.id); return r;""")
        check(left == "1/1", "if only research tabs are left in the window, an empty tab keeps it open (%s)" % left)
        # Reset task while running
        plan("Dell XPS 13 16GB RAM"); tabs0, act0 = windows(); check(go(), "research started")
        d.find_element(By.ID, "resetBtn").click(); time.sleep(3)
        check(windows()[0] == tabs0, "Reset task closes the research tabs, too")

    # ---------- 13. Check pages ----------
    if want(13):
        say("\n== 13. A shop shows a check page instead of the product")
        def gate_mode(m): open(os.path.join(OUT, "gate-mode.txt"), "w").write(m)
        gate_mode("on"); pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", ""); ticked("histChk", False)
        for h in ["flipkart.com", "croma.com"]: chip("host", h, True)
        kept = lambda: {k: v for k, v in (storage().get("cc.items") or {}).items() if k.startswith("www.amazon.in")}
        before = kept(); d.switch_to.new_window("tab"); GT = d.current_window_handle
        d.get("https://www.amazon.in/dp/B0CORS5201"); time.sleep(3); console_tab()
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8)
        check("Click the button below to continue shopping" in txt("#pTitle") and "not the product" in txt("#pTitle"), "This page: it says that the shop shows a check page, and quotes it")
        check(txt("#findList") == "" and txt("#pPrice") == "—" and not visible("#findEmpty"), "nothing is concluded from it")
        check(kept() == before, "it is not kept as a product, and changes nothing kept earlier (%d)" % len(before))
        shot("40-check-page.png")
        d.find_element(By.ID, "verifyBtn").click(); time.sleep(1)
        check(not visible("#planBox") and "check or error page" in txt("#toast") and "press Verify this price again" in txt("#toast"), "Verify this price asks you to complete it first; “Amazon.in” is not searched")
        d.switch_to.window(GT); d.find_element(By.ID, "go").click(); time.sleep(3); console_tab()
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8)
        check("CMK32GX5M1B5200C40" in txt("#pTitle") and "9499" in norm(txt("#pPrice")), "after you press its button, the product is read by itself")
        d.find_element(By.ID, "verifyBtn").click(); time.sleep(1.2)
        check("CMK32GX5M1B5200C40" in txt("#planQ"), "and Verify this price searches its exact name")
        for ev in run("check-page"): pass
        rec, res, unrel = txt("#recBox"), txt("#resList"), txt("#unrelBox")
        check("8799" in norm(rec) and "Amazon" in res, "the shops that answered are compared")
        check("search tab showed a check or error page" in txt("#statusBody") and "Croma (its page said “Pardon" in txt("#gapNote") and not any(x in txt("#gapNote") for x in ["Reliance Digital", "DuckDuckGo", "Google", "Flipkart", "Amazon"]), "Croma's check page is quoted; a shop that says it has no such product was read, and is not named")
        check("check or error page (“Click the button below" in txt("#inspList"), "a product page behind a check page says so, not 'no price'")
        check("Delivery cost not disclosed" not in res + rec or "CORS5200FK" in res, "no finding is made up from a check page")
        shot("41-check-page-results.png"); gate_mode("off")
        d.switch_to.window(GT); d.close(); d.switch_to.window(CONSOLE)

    # ---------- 14. Pages built like the real ones ----------
    if want(14):
        say("\n== 14. Product pages built like Flipkart's and Croma's real ones")
        def look(url, name):
            d.switch_to.new_window("tab"); d.get(url); time.sleep(3); console_tab()
            d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8); shot(name)
            r = {k: norm(txt("#p" + k)) for k in ("Title", "Price", "Was", "Deliv", "Gen")}; r["Deliv"] = norm(d.execute_script("return document.getElementById('pDeliv').textContent"));   # the line is shown only when a page can't deliver
            r["f"] = txt("#findList"); say({k: v for k, v in r.items() if k != "f"})
            for h in d.window_handles:
                if h != CONSOLE:
                    d.switch_to.window(h)
                    if d.current_url.split("?")[0] == url.split("?")[0]: d.close(); break
            d.switch_to.window(CONSOLE); return r
        FKR = "https://www.flipkart.com/sonora-wh-900/p/itmREAL%s?pid=REAL%s"
        r = look(FKR % ("OK", "OK"), "42-real-layout.png")
        check("23499" in r["Price"] and "34990" in r["Was"], "the struck price of this product is its 'was' price, not a similar product's ₹24,990")
        read = "23499" in r["Price"]; check(read and "does not match" not in r["f"] and "Very large" not in r["f"], "33% off fits ₹34,990 → ₹23,499: no false finding")
        check("23648" in r["Gen"] and "149" in r["f"] and "Extra fee" in r["f"], "the + ₹149 fee beside the price is quoted and added: ₹23,648")
        check("Tuesday 29 Dec" in r["Deliv"] and "Not " not in r["Deliv"] and "Seller" not in r["Deliv"], "“Not available at this Pincode” about the exchange offer is not taken for delivery")
        check(read and "ut of stock" not in " ".join(r.values()), "another colour's “Out of stock” is not this product's")
        check(read and "Trending" not in r["f"], "a similar product's badge is not this product's")
        check("from 989 ratings" in r["f"] and "Ad label is hard to read" in r["f"], "989 ratings, not its 49 reviews; the faint AD labels are still found")
        r = look(FKR % ("FAR", "FAR"), "43-real-not-delivered.png")
        check("Not deliverable at your location" in r["Deliv"], "a real “Not deliverable at your location” is still quoted")
        r = look(FKR % ("PCT", "PCT"), "44-real-wrong-percent.png")
        check("does not match" in r["f"] and "57%" in r["f"], "a % off that really is wrong (57% shown, 33% true) is still found")
        r = look(FKR % ("GONE", "GONE"), "45-real-out-of-stock.png")
        check("Out of stock" in " ".join(r.values()), "a product that really is out of stock is still called so")
        r = look("https://www.croma.com/sonora-wh-900/p/400001", "46-real-croma.png")
        check("22999" in r["Price"] and "24915" in r["Was"] and "does not match" not in r["f"], "Croma: “7.69% off” is 7.69%, not 69%: no false finding")
        check("28 December" in r["Deliv"] and "from 6 ratings" in r["f"], "Croma: the delivery date is quoted, and the rating is read although its data has line breaks in it")

        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.5)
        pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", ""); ticked("histChk", False); one_ok(True)
        for h in ["amazon.in", "flipkart.com", "reliancedigital.in", "croma.com"]: chip("host", h, h != "amazon.in")
        for e in ["google", "duckduckgo"]: chip("eng", e, False)
        typed("q", "Sonora 7 kg washing machine"); d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("real-cards"): pass
        rec, res, unrel = txt("#recBox"), txt("#resList"), txt("#unrelBox"); shot("47-real-cards.png")
        check("washing machine grey white" in rec.lower() and "13116" in norm(rec), "Flipkart's cut-off name is completed from its address, and it is the best deal: ₹12,990 + ₹126")
        check("not available" not in rec.lower() and "ot available at this Pincode" not in res, "a “Buy now” bar standing still in a background tab doesn't make it unavailable")
        check("36990" in norm(res) and "₹3000" not in norm(res + rec) and "Extra Rs" not in res, "Croma: ₹36,990, not the “Extra Rs.3000 Bank Discount” in its heading")
        check("SFB1207ZMA" in res and "31990" in norm(res), "Reliance Digital: found, although its name leaves out “washing machine”")
        check("per kg" not in res + rec and "/kg" not in res + rec and "unit price" not in (res + rec).lower().replace("unit price: ", ""), "no price per kg for a washing machine, also when its name doesn't say it is one")
        check("3 of 3 product pages read" in txt("#statusBody"), "all three product pages were read")
        check("12/7 kg" in unrel and "12kg" in unrel and "12/7" not in res, "a 12/7 kg washer dryer is not a 7 kg one")
        check("hurry" not in res and "Auto-renew" not in res and "does not match" not in res, "“in a hurry”, “industrial” and the struck offer price raise no finding")
        chip("host", "amazon.in", True); ticked("histChk", True)
        for e in ["google", "duckduckgo"]: chip("eng", e, True)

    # ---------- 15. Loose typing, and the closest products when nothing matches ----------
    if want(15):
        say("\n== 15. mac book air m4 16gb · only the M5 is sold")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.5)
        pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", ""); ticked("histChk", False); one_ok(True)
        for h in ["amazon.in", "flipkart.com", "reliancedigital.in", "croma.com"]: chip("host", h, h != "amazon.in")
        for e in ["google", "duckduckgo"]: chip("eng", e, False)
        typed("q", "best mac book air m4 16gb for students"); d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        check("closest products are shown" in txt("#planInspect") and "mac book air m4 16gb" in txt("#planInspect") and "Exact product only" not in txt("#planInspect"), "plan: says that the closest products will be shown, and which shorter search follows")
        for ev in run("closest"): pass
        rec, res, unrel = txt("#recBox"), txt("#resList"), txt("#unrelBox"); shot("48-closest.png")
        check("Nothing read is exactly" in rec and "closest match" in rec.lower() and "best deal\n" not in rec.lower(), "no M4 anywhere: closest products, clearly not called the best deal")
        check("M5, not M4" in rec and "136490" in norm(rec) and "Sky Blue" in rec, "the closest match is the cheapest M5 with 16GB, and says “M5, not M4”")
        check("2 of 2 product pages read" in txt("#statusBody"), "the closest products' pages were opened and read")
        first = rec.split("Closest match", 1)[-1].split("CLOSEST MATCH", 1)[-1].split("BEST WITH")[0].split("NEXT CLOSEST")[0]
        check("Sky Blue" in first and "136490" in norm(first), "the first card is Croma's, ₹1,500 cheaper than Flipkart's")
        check("Search result price differs" not in rec + res and "148490" not in norm(rec + res), "Croma: the price beside “NCEMI Available” is read, not the struck one")
        check("₹10000" not in norm(rec + res), "Croma: “Instant Discount of Rs. 10000” is not the price")
        check("24GB, not 16GB" in unrel and "Close, but different (1)" in unrel and "24GB" not in res, "the M5 with 24GB is listed apart: it differs twice")
        check(all(x not in rec + res for x in ["Case", "Galaxy Book4", "HP 15", "MacBook Pro", "Refurbished"]) and all(x in unrel for x in ["Hard Shell Case", "Galaxy Book4", "HP 15", "MacBook Pro", "Refurbished"]), "no case, Galaxy Book, HP, MacBook Pro or refurbished one among the closest")
        typed("q", "sonra 7kg washng machine under 40000"); d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("typos"): pass
        rec, res, unrel = txt("#recBox"), txt("#resList"), txt("#unrelBox"); shot("49-typos.png")
        check("best deal" in rec.lower() and "Nothing read is exactly" not in rec and "SONORA 7 kg" in rec and "13116" in norm(rec), "typing mistakes and “under 40000”: the real product is still the best deal")
        check("36990" in norm(res) and "31990" in norm(res) and "12/7 kg" not in res, "all three shops' 7 kg machines match, the 12/7 kg one doesn't")
        chip("host", "amazon.in", True); ticked("histChk", True)
        for e in ["google", "duckduckgo"]: chip("eng", e, True)

    # ---------- 16. A brand's own website with a box of shops and prices ----------
    if want(16):
        say("\n== 16. Verify on a brand's own website · the prices are other shops'")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.5)
        pick("catSel", "any"); pick("curSel", "any"); typed("pinIn", ""); one_ok(True)
        d.switch_to.new_window("tab"); d.get("https://www.tinyshop.example/p/oatveda-lotion"); time.sleep(1.5); console_tab()
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8)
        check(visible("#readBtn") and visible("#verifyBtn2") and not visible("#pageBody"), "a website outside the list: nothing is read before you press a button")
        check("tinyshop.example" not in json.dumps(storage().get("cc.items") or {}), "and nothing about it is stored")
        d.find_element(By.ID, "readBtn").click(); wait_for(lambda: visible("#pageBody"), 10); time.sleep(0.5)
        check(visible("#pageBody") and "1249.50" in norm(txt("#pPrice")) and "1499" in norm(txt("#pWas")) and "1289.50" in norm(txt("#pGen")), "Read this page: ₹1,249 with a small raised 50 is ₹1,249.50, MRP ₹1,499, ₹1,289.50 with delivery (%s · %s · %s)" % (txt("#pPrice"), txt("#pWas"), txt("#pGen")))
        shot("50-read-this-page.png")
        d.switch_to.new_window("tab"); d.get("https://www.oatveda.example/products/daily-moisturizing-lotion"); time.sleep(1); console_tab()
        mark = reqlog_size()
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8)
        d.find_element(By.ID, "verifyBtn2").click(); wait_for(lambda: visible("#planBox"), 12); time.sleep(0.8)
        plan = txt("#planBox"); q = d.find_element(By.ID, "q").get_attribute("value"); say("query:", q)
        check(q == "Oatveda Daily Moisturizing Body Lotion, Fragrance Free, 18 Fl. Oz", "the search has the brand and the size, which the tab's title leaves out")
        check("with the brand (Oatveda)" in plan and "“Oatveda Daily Moisturizing Body Lotion 18 fl oz”" in plan, "plan: names the brand, in the shorter search too")
        shot("51-brand-plan.png")
        for ev in run("brand"): pass
        rec, res, unrel, v = txt("#recBox"), txt("#resList"), txt("#unrelBox"), txt("#verdictBox"); say(v.replace("\n", " | "))
        searches = [l for l in reqlog_since(mark).splitlines() if re.search(r"/s\?k=|/search\?|/searchB|/products\?|[?&]q=", l)]
        check(len(searches) >= 6 and all("oatveda" in l.lower() for l in searches), "every one of the %d searches (shops, web, price history) names the brand" % len(searches))
        check("Amazon ₹900" in v.replace("Amazon.in", "Amazon") or "899.50" in norm(v), "the box is read: Amazon ₹899.50")
        check("879.50" in norm(v) and "Flipkart" in v and "JioMart" in v and "Out of Stock" in v, "and Flipkart ₹879.50 and JioMart, quoted as out of stock")
        check("doesn't sell it itself" in v and "Delivery cost is not disclosed there" in v, "the prices are the shops', not the brand website's")
        check("Cheaper elsewhere" in v and "845" in norm(v) and "34.50" in norm(v), "Amazon's ₹845 bottle of 532 ml is the same 18 fl oz: ₹34.50 less than the lowest price in the box")
        check("845" in norm(rec) and "Nivora" not in rec + res and "Skin Relief" not in rec + res and "Nivora" in unrel, "another brand's lotion and another Oatveda lotion are set aside")
        check("354" in res, "the smaller Oatveda bottle is compared by unit price")
        shot("52-brand-results.png")
        check(d.find_elements(By.CSS_SELECTOR, ".find .fn") and not re.search(r"\b(?:DP|HR|PH)-\d\d|\bv\d+\.\d", d.execute_script("return document.body.textContent.replace(/Diagnostics[\\s\\S]*/,'')")), "findings are named without codes, and the header shows no version")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8)
        t = norm(txt("#pPrice")); check("899.50 at Amazon" in t and "879.50 at Flipkart" in t, "This page shows each shop's price: %s" % txt("#pPrice"))
        check("Not sold here" in txt("#pGen") and "Oatveda Daily Moisturizing Body Lotion" in txt("#pTitle"), "no genuine price is made up for the brand's website")
        check(not any("Delivery" in e.text for e in d.find_elements(By.CSS_SELECTOR, "#findList article")), "no delivery finding is made about a website that delivers nothing")
        shot("53-brand-this-page.png")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.5)

    # ---------- 17. Settings without API keys, page capture, order page, photos, layouts, currency from your location ----------
    if want(17):
        say("\n== 17. No API keys, capture, orders, layouts")
        one_ok(True)
        tab = lambda n: (d.execute_script("document.querySelector('.tb[data-tab=\"'+arguments[0]+'\"]').click()", n), time.sleep(0.6))
        js("await browser.storage.local.set({'cc.apiConfig':{serpKey:'OLD-SECRET',rapidUrl:'https://rapid.example/search',rapidKey:'OLD-SECRET'}}); return 1;"); d.refresh(); time.sleep(2.5); tab("settings")
        check("API" not in txt("#pane-settings") and not d.find_elements(By.CSS_SELECTOR, "#pane-settings input[type=password]"), "Settings: no API keys any more")
        check("cc.apiConfig" not in storage() and "OLD-SECRET" not in json.dumps(storage()), "keys saved by an older version are deleted")
        tab("research"); pick("catSel", "any"); pick("curSel", "INR"); typed("q", "Dell XPS 13 16GB RAM"); mark = reqlog_size()
        d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("no-apis"): pass
        t = txt("#resBox"); log17 = reqlog_since(mark)
        check("serpapi" not in log17 and "rainforest" not in log17 and "rapid" not in log17, "no search service is contacted")
        check("118000" in norm(t) and "120998" in norm(t), "the research works as before")
        d.execute_script("document.querySelectorAll('img.product-thumb').forEach(x=>{ x.loading='eager'; })"); time.sleep(1.5)
        check(d.execute_script("return [...document.querySelectorAll('img.product-thumb')].some(x=>/photo.svg/.test(x.src)&&x.naturalWidth>0)"), "product photos are shown")
        check("gave no reading" not in txt("#runState"), "the tab count is right")
        ps2 = d.execute_script("return [...document.querySelectorAll('#resBox .find')].filter(x=>/pre-selected/.test(x.textContent)).map(x=>x.textContent)"); say("pre-selected:", len(ps2), ps2[:1])
        check(ps2 and all("extended protection" in x for x in ps2), "ticked 'bought together' products are not called pre-selected extras; a really pre-ticked protection plan still is")
        shot("50-research.png")
        d.switch_to.new_window("tab"); d.get("https://www.openshop.example/p/xps-13-9340"); time.sleep(1.5); shoptab = d.current_window_handle; d.switch_to.window(CONSOLE)
        act = lambda u: d.execute_async_script("var c=arguments[1];browser.tabs.query({}).then(t=>browser.tabs.update(t.find(x=>x.url.includes(arguments[0])).id,{active:true})).then(()=>setTimeout(c,600))", u)
        act("openshop.example/p/xps"); d.execute_script("document.getElementById('conCapture').click()"); time.sleep(2)
        c = (storage().get("cc.conveniencePrices") or [{}])[0]; say(c)
        check(c.get("price") == 119490 and c.get("currency") == "INR", "Capture active page saves the price")
        d.switch_to.window(shoptab); d.get("https://www.openshop.example/orders/40312"); time.sleep(1.5); d.switch_to.window(CONSOLE); act("/orders/40312")
        d.execute_script("document.getElementById('orderSave').click()"); time.sleep(2); o1 = (storage().get("cc.orders") or [{}])[0]; say(o1)
        check(re.search("out for delivery|placed", o1.get("status", ""), re.I) and "28 December" in o1.get("eta", ""), "the order page is saved with its status and date")
        d.switch_to.window(shoptab); d.close(); d.switch_to.window(CONSOLE)
        lay = lambda: d.execute_script("return [document.documentElement.dataset.layout||'blue', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()]")
        a = lay(); d.execute_script("document.getElementById('layoutBtn').click()"); time.sleep(0.5); b = lay(); d.refresh(); time.sleep(2); c2 = lay()
        check(a == ["blue", "#F1FAFC"] and b == ["cream", "#F5EEDF"] and c2 == b, "the layout switch works and is remembered"); shot("51-cream.png")
        d.execute_script("document.getElementById('layoutBtn').click()"); time.sleep(0.3)
        pick("curSel", "any"); js("var r=await browser.storage.local.get('cc.settings'); r['cc.settings'].currencyAuto=true; await browser.storage.local.set(r); return 1;"); d.refresh(); time.sleep(2)
        tab("research"); d.find_element(By.ID, "liveBtn").click(); wait_for(lambda: "Hyderabad" in txt("#liveNote") or "Madhapur" in txt("#liveNote"), 15); time.sleep(0.5)
        check(Select(d.find_element(By.ID, "curSel")).first_selected_option.get_attribute("value") == "INR", "live location in India sets the currency to INR"); say(txt("#liveNote"))
        pick("curSel", "USD"); time.sleep(0.5); d.refresh(); time.sleep(2); check(storage()["cc.settings"]["currency"] == "USD" and storage()["cc.settings"]["currencyAuto"] is False and "Use location currency" in txt("#liveNote"), "a currency you pick yourself wins, with a link back to the location's")
        d.execute_script("document.getElementById('liveStop').click()"); time.sleep(0.5); pick("curSel", "any")

    # ---------- 18. Check this whole website, with the basket and the checkout page ----------
    def site_check(url, pages="25", cart=True, stop_at=None, secs=170):
        """Open url, press 'Check this whole website' on This page, wait. Returns (saved result, card text, request log)."""
        d.switch_to.new_window("tab"); d.get(url); time.sleep(1.5); own = d.current_window_handle
        d.switch_to.window(CONSOLE); d.refresh(); time.sleep(2.5); mark = reqlog_size(); tabs0, act0 = windows()
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.5)
        Select(d.find_element(By.ID, "siteMaxOne")).select_by_value(pages); ticked("siteCartOne", cart)
        t0 = time.time(); d.find_element(By.ID, "siteBtn").click(); most = 0; moved = False; stopped = False
        wait_for(lambda: (storage().get("cc.site") or {}).get("state") == "running", 10)
        while time.time() - t0 < secs:
            time.sleep(1); tb, ac = windows(); most = max(most, sum(map(len, tb.values())) - sum(map(len, tabs0.values()))); moved = moved or ac != act0 or set(tb) != set(tabs0)
            j = storage().get("cc.site") or {}
            if stop_at and not stopped and stop_at(j): d.find_element(By.ID, "siteStop").click(); stopped = True
            if j.get("state") in ("done", "stopped"): break
        time.sleep(1); say("[%s] %.0f s, up to %d tabs" % (url, time.time() - t0, most)); tb, ac = windows()
        check(tb == tabs0 and ac == act0 and not moved, "the check's tabs are closed, yours are kept, your page stayed in view")
        st = storage(); check(not st.get("cc.siteTabs") and not [k for k in (st.get("cc.items") or {}) if "mart.example" in k and k.count("/") > 3], "its pages are not saved as pages you visited")
        host = re.sub(r"^www\.", "", url.split("/")[2]); r = (st.get("cc.siteChecks") or {}).get(host) or {}
        d.execute_script("document.querySelectorAll('#siteOut details').forEach(function(x){ x.open=true; })"); card = txt("#siteCard")
        d.switch_to.window(own); d.close(); d.switch_to.window(CONSOLE)
        return r, card, reqlog_since(mark)
    def flags(r): return {f["name"]: f for f in r.get("findings", []) if f["tier"] in ("observed", "history-backed") and f["id"] not in ("HR-03",)}
    if want(18):
        say("\n== 18. Check this whole website")
        r, card, log18 = site_check("https://www.trickmart.example/products/headphones"); F = {f["name"]: f for f in r["findings"]}; say(r["read"], "of", r["found"], r["types"], r["secs"], "s"); say(sorted(F)); say(r["cart"]); say(r["failed"])
        shot("60-trickmart.png")
        check(r["read"] >= 14 and all(r["types"].get(k) for k in ("home", "product", "returns", "terms", "offers", "membership", "signup", "privacy")), "every kind of page was read")
        check(not re.search(r"/logout|/account|/cart/clear|unsubscribe|guide\.pdf|partner\.example", log18), "log out, orders, empty cart, unsubscribe, files and other websites were never opened")
        check("ORDERED" not in log18 and "POST https://www.trickmart.example/signup" not in log18, "nothing was ordered, no form was sent")
        check("Number of people is a random number" in F and "Math.random" in F["Number of people is a random number"]["evidence"], "page code: the viewer count is random")
        check("Countdown is set when you open the page" in F, "page code: the countdown starts at your visit")
        check("Countdown starts over when the page is opened again" in F, "the page opened a second time: the countdown starts over"); check(r["secs"] < 45, "16 pages, basket and checkout in under 45 s (%s s)" % r["secs"])
        check("Same low-stock number on different products" in F and "Everything read is “on sale” by the same percentage" in F, "across pages: same stock number, everything 50% off")
        check("Product pages promise longer returns than the policy" in F and "“Free delivery” on one page, a charge on another" in F, "across pages: returns and free delivery contradict")
        x = F.get("Extra is pre-selected", {}); check("“Returns” tab" in x.get("evidence", "") and "return insurance" in x.get("evidence", ""), "a pre-ticked extra inside the page's own Returns tab is found")
        x = F.get("Costly terms are printed so they are hard to read", {}); check(x.get("n", 0) >= 1 and re.search("restocking|renews", x.get("evidence", "")), "costly terms in 7px or white print are found, also in a folded section")
        check("Marketing is already ticked" in F and "Hidden form field switches an extra on" in F, "sign-up page: ticked marketing and a hidden field")
        x = F.get("Something you didn't ask for was put in the basket", {}); check("TrickCare protection plan" in x.get("evidence", ""), "basket: the sneaked-in plan is named")
        check("Fee appears only at checkout" in F and "49" in F["Fee appears only at checkout"]["evidence"], "checkout: the platform fee that shows up last")
        check("Donate" in json.dumps(r["findings"]) and "Donate" in card, "checkout: the ticked donation")
        c = r["cart"]; check(c["state"] == "done" and c["checkout"]["stage"] == "checkout" and c["removed"] is True, "basket tested, checkout read, product taken out again")
        check(log18.count("POST https://www.trickmart.example/cart/add/") == 1 and "POST https://www.trickmart.example/cart/remove/p" in log18, "added once, removed once")
        allt = json.dumps(storage()); check("98765" not in allt and "someone@mail" not in allt and "Test Street" not in allt, "nothing personal from the checkout page is kept")
        check("Taken out of the basket again" in card and "TrickCare" in card and "Seen on" in card, "the card tells it all")
        # an honest shop comes out clean; something of your own in its basket stays there
        r, card, log18 = site_check("https://www.fairshop.example/products/mug?own=1"); say(r["read"], r["types"], [(f["name"], f["evidence"][:90]) for f in r["findings"]]); say(r["cart"]); shot("61-fairshop.png")
        check(not flags(r), "an honest shop: no pattern")
        check(r["cart"]["state"] == "done" and r["cart"]["removed"] and log18.count("/cart/remove/") == 1 and "/cart/remove/mug" in log18 and "/cart/remove/9" not in log18, "your own item in the basket is left alone")
        # a size has to be chosen; the shop's own 'Are you sure?' box; sign-in before checkout
        r, card, log18 = site_check("https://www.sizeshop.example/p/tee-navy"); say(r["read"], [(f["name"], f["evidence"][:90]) for f in r["findings"]]); say(r["cart"]); shot("62-sizeshop.png")
        c = r["cart"]; F = flags(r); check(c["state"] == "done" and c["picked"] == ["M"] and c["removed"] is True, "a size is chosen (the first available), added, and taken out again")
        check("Checkout asks for an account first" in F and "/login" in log18 and "POST" not in log18, "sign-in before checkout is reported; nothing is typed or sent")
        check("An extra is offered right after you add" in F, "the offer that pops up after adding")
        # built like a big real shop: late basket, price in its own column, fading confirm box, sign-in box instead of a page
        r, card, log18 = site_check("https://www.fadeshop.example/p/cable-1", pages="10"); say(r["cart"], [f["name"] for f in r["findings"]]); c = r["cart"]
        check(c["state"] == "done" and c["removed"] is True and c["basket"] == 149, "a confirm box that fades in is answered: taken out again")
        check("Price goes up in the basket" not in json.dumps(r["findings"]), "“Save ₹351” is not taken for a price"); check(c["checkout"] == {"stage": "login", "box": True, "total": None} and "sign-in box" in card, "the sign-in box at checkout is recognised")
        # only 'Buy now'
        r, card, log18 = site_check("https://www.nowshop.example/p/lamp-1", pages="10"); say(r["cart"])
        check(r["cart"]["state"] == "skipped" and "Buy now" in r["cart"]["why"] and "ORDERED" not in log18, "'Buy now' is never pressed, and it says so")
        # Stop while the product is in the basket: it still comes out
        r, card, log18 = site_check("https://www.trickmart.example/products/mouse", pages="100", stop_at=lambda j: ((j.get("sites") or [{}])[0].get("cart") or {}).get("added")); say(r["cart"], r["stopped"], r["read"])
        check(r["stopped"] and r["cart"]["added"] and r["cart"]["removed"] is True and "/cart/remove/p" in log18, "Stop: the product is taken out of the basket first")
        r, card, log18 = site_check("https://www.trickmart.example/", pages="10", cart=False); check(r["read"] == 10 and r["cart"]["state"] == "off" and "/cart/add" not in log18, "basket test off, 10 pages: exactly that")

    # ---------- 19. The same inside a research ----------
    if want(19):
        say("\n== 19. Research with whole websites and the basket test"); one_ok(True); pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", "")
        ticked("siteChk", True); pick("siteMax", "5"); ticked("cartChk", True); typed("q", "Dell XPS 13 16GB RAM"); mark = reqlog_size()
        d.find_element(By.ID, "planBtn").click(); time.sleep(1); plan = txt("#planBox"); check("Whole websites" in plan and "Basket and checkout test" in plan and "I never order, pay, sign in or type anything" in plan, "the plan says it all before you approve"); shot("63-plan.png")
        for ev in run("sites"): pass
        st = storage(); h = st["cc.history"][0]; t19 = txt("#resBox"); say({k: (v["read"], v["state"], v["cart"]["state"], v["cart"].get("why")) for k, v in h["sites"].items()})
        check(len(h["sites"]) >= 5 and all(v["read"] >= 1 for v in h["sites"].values()), "each shop's website was read")
        check("Whole website:" in t19 and "Website check of" in t19, "shown under each listing, and with the best deal")
        check("118000" in norm(txt("#recBox")), "the genuine prices are still right")
        check((st.get("cc.inspect") or {}).get("site", {}).get("state") == "done" and "ORDERED" not in reqlog_since(mark), "results waited for the website check"); shot("64-research-sites.png")
        typed("q", "Sonora Glide Wireless Mouse"); mark = reqlog_size(); d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("sites-basket"): pass
        h = storage()["cc.history"][0]; c = h["sites"]["trickmart.example"]["cart"]; log19 = reqlog_since(mark); say(c); t19 = txt("#recBox")
        check(c["state"] == "done" and c["removed"] is True and log19.count("/cart/add/mouse") == 1 and "ORDERED" not in log19, "a research tests the basket of the shop it found, and empties it again")
        check("TrickCare protection plan" in t19 and "Taken out of the basket again" in t19, "and shows it under that shop's listing"); shot("67-research-basket.png")
        d.find_element(By.CSS_SELECTOR, "[data-hview='0']").click(); time.sleep(1); d.execute_script("document.querySelectorAll('details').forEach(function(x){ x.open=true; })"); check("TrickCare" in txt("#recBox"), "History keeps it, too"); d.find_element(By.ID, "viewClose").click(); time.sleep(0.5)
        # the panel is closed while the product is in the basket: the other open panel takes it out
        d.switch_to.new_window("tab"); d.get("https://www.trickmart.example/products/keyboard"); time.sleep(1.5); d.switch_to.window(CONSOLE); d.refresh(); time.sleep(2.5); mark = reqlog_size()
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.5); ticked("siteCartOne", True); d.find_element(By.ID, "siteBtn").click()
        got = wait_for(lambda: ((storage().get("cc.site") or {}).get("sites") or [{}])[0].get("cart", {}).get("added") is True, 40); d.refresh(); time.sleep(2)
        check(got and wait_for(lambda: (storage().get("cc.site") or {}).get("state") == "done", 90), "the panel closed half-way: the check is finished all the same")
        r = storage()["cc.siteChecks"]["trickmart.example"]; log19 = reqlog_since(mark); say(r["cart"], r["read"]); check(r["cart"]["removed"] is True and "/cart/remove/p" in log19 and log19.count("/cart/add/") == 1, "and the product is taken out of the basket")
        check(not storage().get("cc.siteTabs") and js("return (await browser.tabs.query({url:'*://*.trickmart.example/*'})).length;") == 1, "no tab of it is left open, only yours")
        ticked("siteChk", False); ticked("cartChk", False)

    # ---------- 20. The exact product is sold nowhere else ----------
    if want(20):
        say("\n== 20. One 32GB stick, and only two-stick kits elsewhere"); one_ok(True); pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", "")
        d.switch_to.new_window("tab"); d.get("https://www.amazon.in/dp/B0VOLTRA1S"); time.sleep(2); d.switch_to.window(CONSOLE); d.refresh(); time.sleep(2.5)
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.8); d.find_element(By.ID, "verifyBtn").click(); time.sleep(1.2)
        check("(1x32GB)" in txt("#planBox"), "the page's details say one stick: the search says so, too")
        for ev in run("ram-nowhere"): pass
        rec, v = txt("#recBox"), txt("#verdictBox"); say(rec[:900].replace("\n", " | ")); say(v.replace("\n", " | "))
        check("isn’t available anywhere else I checked" in rec and "isn’t available anywhere else I checked" in v, "it says plainly that the exact product isn't available anywhere else")
        check("two 16GB sticks (2x16GB), not one 32GB stick" in rec and "similar, but not the same product" in rec.lower(), "the two-stick kits are shown as something else, with the difference")
        best = txt("#recBox .rec"); check("Best deal" not in best and "BEST DEAL" not in best and "8199" not in norm(best) and "7999" not in norm(best), "no kit is called the best deal")
        check("Looked at: " in rec and "Flipkart" in rec and "does not prove that nobody sells it" in rec, "with where was looked, and what that does not prove"); shot("65-ram-verify.png")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.5); typed("q", "Voltra Surge ddr5 32 gb ram 6000 mhz"); d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("ram-typed"): pass
        rec = txt("#recBox"); best = txt("#recBox .rec"); say(rec[:700].replace("\n", " | "))
        check("8999" in norm(best) and "2x16GB" not in best and "16GB x 2" not in best, "typed '32 gb': the single stick wins, not the cheaper two-stick kits")
        check("read as one 32GB stick" in rec and "2x16GB" in rec, "and it says how the search was read"); shot("66-ram-typed.png")

    # ---------- 21. The code behind the numbers, in a plain research ----------
    if want(21):
        say("\n== 21. A research reads the code, also in script files"); one_ok(True); ticked("siteChk", False); ticked("cartChk", False); pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", "")
        typed("q", "Brewmate Steel Kettle"); mark = reqlog_size(); d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        check("the page and its code" in txt("#planInspect") and "without cookies" in txt("#planInspect"), "the plan says that the code is read, and how")
        for ev in run("code"): pass
        log21 = reqlog_since(mark); rows = {k: next((e.text for e in d.find_elements(By.CSS_SELECTOR, "#resList .res") if k in e.text.lower()), "") for k in ("scriptshop", "calmshop", "plainshop")}
        for k, v in rows.items(): say(k, "|", " | ".join(x for x in v.split("\n") if "Code read" in x or "random" in x or "Countdown" in x or "script file" in x)[:700])
        check("Number of people is a random number" in rows["scriptshop"] and "pdp.8fa1.min.js" in rows["scriptshop"], "tricks in a script file on another website are found: random viewers")
        x = rows["scriptshop"]; i = x.find("Countdown is set when you open the page"); check(i > -1 and "observed" in x[i:i + 60].lower(), "and the countdown, tied to the one on the screen by its length")
        check("Code read" in rows["calmshop"] and "random" not in rows["calmshop"].split("Code read", 1)[1] and "Countdown is set" not in rows["calmshop"], "an honest shop with a real counter, a real end time and look-alike code: nothing")
        check("1 script file" in rows["plainshop"] and "Number of people" not in rows["plainshop"], "a page without such numbers: its file is read as well, and nothing is claimed about it")
        S = [l.split("script ")[1] for l in log21.splitlines() if "200 script " in l]; say(S)
        check(all(sum(f in l and "by=empty" in l for l in S) == 1 for f in ("pdp.8fa1", "calm.77c0", "plain.js")) and not any("jquery" in l and "by=empty" in l for l in S), "the script files of every page opened are read, once each; well-known libraries are not")
        check(all("cookie=no" in l for l in S if "by=empty" in l), "and without cookies"); shot("70-code.png")
        # your own tabs: only the one you show under "This page"
        mark = reqlog_size(); d.switch_to.new_window("tab"); d.get("https://www.scriptshop.example/p/kettle"); time.sleep(1.5); d.switch_to.window(CONSOLE); d.refresh(); time.sleep(4)
        check("by=empty" not in reqlog_since(mark), "a tab of your own is left alone while you are on the Research tab")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.5); d.find_element(By.ID, "readBtn" if visible("#readBtn") else "rescanBtn").click(); wait_for(lambda: "script file" in txt("#pCode"), 15)
        check("Number of people is a random number" in txt("#findList") and "pdp.8fa1" in txt("#findList") and "1 script file" in txt("#pCode"), "the page you show: its script files are read and the trick is reported"); shot("71-shown-page.png")
        d.switch_to.window([h for h in d.window_handles if h != CONSOLE][-1]); d.close(); d.switch_to.window(CONSOLE); d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.3)
        # the shop full of tricks has them inside the page
        typed("q", "Sonora Glide Wireless Mouse"); d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("code-inline"): pass
        rec = txt("#recBox"); check("Number of people is a random number" in rec and "Countdown is set when you open the page" in rec and "in the page's code" in rec, "tricks written into the page itself are found with whole websites switched off")

    # ---------- 22. A wide search: every model that fits ----------
    if want(22):
        say("\n== 22. Macbook, and Macbook Air 16GB RAM"); one_ok(True); ticked("siteChk", False); ticked("cartChk", False); pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", "")
        typed("q", "Macbook"); mark = reqlog_size(); d.find_element(By.ID, "planBtn").click(); time.sleep(1); check("up to 40 product pages" in txt("#planInspect") and "8 at a time" in txt("#planInspect"), "the plan says how many pages, and how many at once")
        for ev in run("macbook"): pass
        heads = [e.text.replace("\n", " ") for e in d.find_elements(By.CSS_SELECTOR, "#recBox .mh")]; say(heads); st = storage(); ins = st["cc.inspect"]; pg = [e for e in ins["entries"] if e["role"] in ("shop", "engine")]
        check(len(pg) == 40 and all(e["state"] == "done" for e in pg), "40 product pages opened and read (%d)" % len(pg)); hosts = {}
        for e in pg: hosts[e["host"]] = hosts.get(e["host"], 0) + 1
        say(hosts, txt("#fitNote")); check(len(hosts) == 6 and max(hosts.values()) <= 14, "spread over all six shops")
        check(all(any(w in h for h in heads) for w in ("Neo", "Air M4", "Air M5", "Air M3", "Pro M5", "Pro M4 Pro", "Pro M4 Max")) and len(heads) == 11, "every model has its own card: Neo, Air, Pro, each chip, memory and storage")
        first = txt("#recBox .model"); check("Neo" in first and "67900" in norm(txt("#recBox .model .rec")) and "The same model elsewhere" in first, "the first: MacBook Neo, best deal at BookNook, with the other shops' prices")
        body = " ".join(e.text for e in d.find_elements(By.CSS_SELECTOR, "#recBox .model")); check("Case Cover" not in body and "Renewed" not in body, "no case and no renewed one"); check("found on the first results page" in txt("#fitNote") and "40 product pages were read" in txt("#fitNote"), "it says how many were found and how many were read")
        check(all((k.get("facts") or {}).get("code", {}).get("scripts", 0) >= 1 for k in st["cc.history"][0]["insp"].values()), "the scripts of every opened page were read"); shot("72-macbook.png")
        typed("q", "Macbook Air 16GB RAM"); pick("pagesMax", "20"); d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("macbook-air"): pass
        heads = [e.text.replace("\n", " ") for e in d.find_elements(By.CSS_SELECTOR, "#recBox .mh")]; say(heads)
        check(len(heads) == 4 and all("Air" in h and "16GB" in h for h in heads) and any("M4" in h for h in heads) and any("M5" in h for h in heads), "“Macbook Air 16GB RAM”: the M4 and M5 Airs with 16GB, and nothing else"); check(len([e for e in storage()["cc.inspect"]["entries"] if e["role"] in ("shop", "engine")]) == 20, "the number of pages is yours to set"); pick("pagesMax", "40"); shot("73-macbook-air.png")

    # ---------- 23. Your location, in the research and in the basket test ----------
    if want(23):
        say("\n== 23. Location in the basket test"); one_ok(True); ticked("siteChk", False); ticked("cartChk", True); ticked("siteLocChk", True); ticked("pinChk", False); pick("catSel", "any"); pick("curSel", "INR"); typed("pinIn", "500081")
        typed("q", "Tealight Copper Bottle"); mark = reqlog_size(); d.find_element(By.ID, "planBtn").click(); time.sleep(1); check("I set your location as above, press “Add to cart” once" in txt("#planInspect"), "the plan says that the location is set there, too")
        for ev in run("place"): pass
        h = storage()["cc.history"][0]; c = h["sites"]["placeshop.example"]["cart"]; say(c); rec = txt("#recBox"); log23 = reqlog_since(mark)
        check(c["state"] == "done" and c["place"]["status"] == "available" and "500081" in (c["place"].get("shows") or "") and c["removed"] is True, "the pincode is set before the product goes into the basket, and the product comes out again")
        check(c["basket"] == 1019 and "1019" in norm(rec) and "ORDERED" not in log23, "the basket shows the delivery cost for 500081 (₹120, not ₹250), and the genuine price has it"); check("Your location was set" in rec, "the result says so"); shot("74-location-basket.png")
        # the same from "Check this whole website"
        d.delete_all_cookies(); r, card, log23 = site_check("https://www.placeshop.example/products/bottle", pages="10"); say(r["cart"]["place"], r["cart"]["basket"]); check(r["cart"]["place"]["status"] == "available" and r["cart"]["basket"] == 1019 and r["cart"]["removed"] is True, "also in “Check this whole website”")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click(); time.sleep(0.4); typed("pinIn", ""); ticked("cartChk", False); ticked("pinChk", True)

    # ---------- 24. A product that is sold nowhere, or nowhere else ----------
    if want(24):
        say("\n== 24. Not available anywhere"); one_ok(True); ticked("siteChk", False); ticked("cartChk", False); pick("catSel", "any"); pick("curSel", "any"); typed("pinIn", "")
        typed("q", "Zorblax Quantum Kettle 9000"); d.find_element(By.ID, "planBtn").click(); time.sleep(1)
        for ev in run("nowhere"): pass
        rec = txt("#recBox"); say(rec.replace("\n", " | ")[:500]); check("This exact product isn’t available anywhere I checked" in rec and "Zorblax Quantum Kettle 9000" in rec, "typed: it says that the exact product isn't available")
        check("Looked at: Amazon India, Flipkart" in rec and "DuckDuckGo" in rec and "BEST DEAL" not in rec.upper(), "with every shop that answered “no results” named, and no best deal"); shot("75-nowhere-typed.png")
        d.switch_to.new_window("tab"); d.get("https://www.oddshop.example/p/zorblax"); time.sleep(1.5); own = d.current_window_handle; d.switch_to.window(CONSOLE); d.refresh(); time.sleep(2.5); d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(0.5)
        d.find_element(By.ID, "verifyBtn2" if visible("#verifyBtn2") else "verifyBtn").click(); wait_for(lambda: visible("#planBox"), 15)
        for ev in run("nowhere-shown"): pass
        rec, v = txt("#recBox"), txt("#verdictBox"); say(v.replace("\n", " | ")[:500]); check("This exact product isn’t available anywhere else I checked" in rec and "isn’t available anywhere else" in v, "shown on a random shop's page: the exact product isn't available anywhere else")
        check("Number of people is a random number" in rec and "pdp.8fa1.min.js" in rec, "and the scripts of the shown page were read: the random viewers are reported"); shot("76-nowhere-shown.png")
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="page"]').click(); time.sleep(1); check("isn’t available anywhere else" in txt("#pageVerdict") and "Number of people is a random number" in txt("#findList"), "the same under This page"); d.switch_to.window(own); d.close(); d.switch_to.window(CONSOLE); d.find_element(By.CSS_SELECTOR, '.tb[data-tab="research"]').click()

    # ---------- 12. Financial helper ----------
    if want(12):
        say("\n== 12. Financial helper")
        def rates_mode(m): open(os.path.join(OUT, "rates-mode.txt"), "w").write(m)
        def sect(name): d.find_element(By.CSS_SELECTOR, '#hChips [data-hs="%s"]' % name).click(); time.sleep(0.6)
        def put(root, f, v):
            el = d.find_element(By.CSS_SELECTOR, '%s [data-f="%s"]' % (root, f))
            if el.tag_name == "select": Select(el).select_by_value(v); return
            el.clear(); el.send_keys(v)
        def add(item, a, b, c, e, deliv=""):
            for f, v in (("item", item), ("offP", a), ("offD", b), ("onP", c), ("onD", e), ("deliv", deliv)): put("#hForm", f, v)
            time.sleep(0.3); t = txt("#hDeal"); d.find_element(By.ID, "hAdd").click(); time.sleep(0.5); return norm(t)
        rates_mode("first-down"); mark = reqlog_size()
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="helper"]').click(); time.sleep(0.8)
        check(visible("#h-compare") and not d.find_element(By.ID, "hAdd").is_enabled(), "opens on Price comparison; nothing to add yet")
        # the three sample rows of the Smart Shopping guide
        a = add("Item 1", "110", "10", "110", "12"); say(a.replace("\n", " | "))
        check("₹99.00" in a and "₹96.80" in a and "₹2.20" in a and "Go Online!" in a, "guide, item 1: ₹99 offline, ₹96.80 online → Go Online!")
        a = add("Item 2", "250", "20%", "220", "5%"); say(a.replace("\n", " | "))
        check("₹200.00" in a and "₹209.00" in a and "−₹9.00" in a and "Go Offline!" in a, "guide, item 2: ₹200 offline, ₹209 online → Go Offline!")
        a = add("Item 3", "₹400", "15", "₹350", "15"); say(a.replace("\n", " | "))
        check("₹340.00" in a and "₹297.50" in a and "₹42.50" in a and "Go Online!" in a, "guide, item 3: ₹340 offline, ₹297.50 online → Go Online!")
        a = add("Same", "100", "", "100", ""); check("Prices are Equal" in a, "equal prices are called equal")
        a = add("Lamp", "500", "0", "480", "0", "40"); check("₹520.00" in a and "Go Offline!" in a, "a delivery charge tips it: Go Offline!")
        check(txt("#hCount") == "5" and len(d.find_elements(By.CSS_SELECTOR, "#hList .hl.best")) == 4, "5 items in the list; the cheaper side of 4 is highlighted")
        put("#hForm", "offP", "12abc"); time.sleep(0.3); check("not a number" in txt("#hDeal") and not d.find_element(By.ID, "hAdd").is_enabled(), "text in a price box is refused")
        d.find_element(By.ID, "hClear").click(); time.sleep(0.3)
        d.find_elements(By.CSS_SELECTOR, "#hList [data-hdel]")[3].click(); time.sleep(0.5)
        d.find_elements(By.CSS_SELECTOR, "#hList [data-hedit]")[3].click(); time.sleep(0.5)
        put("#hForm", "deliv", "10"); d.find_element(By.ID, "hAdd").click(); time.sleep(0.5)
        check(txt("#hCount") == "4" and "Go Online!" in d.find_elements(By.CSS_SELECTOR, "#hList .hitem")[3].text, "delete and edit work: the lamp is cheaper online with ₹10 delivery")
        check("1084.30" in norm(txt("#hList")), "total with each item where it is cheapest: ₹1,084.30")
        shot("30-helper-compare.png")
        sect("decoder")
        for f, v in (("mrp", "9,999"), ("now", "5,799"), ("claim", "60"), ("other", "5,499")): put('[data-dk2="mrp"]', f, v)
        time.sleep(0.4); t = txt("#hDecode"); say(t.replace("\n", " | "))
        check("Dearer than other shops" in t and "42%" in t and "60%" in t and "₹300.00 more" in norm(t), "deal decoder: '60% off' is 42%, and dearer than other shops")
        pick("hKind", "free")
        for f, v in (("price", "60"), ("buy", "2"), ("free", "1")): put('[data-dk2="free"]', f, v)
        time.sleep(0.4); check("33.3% off" in txt("#hDecode") and "₹40.00" in txt("#hDecode") and not visible('[data-dk2="mrp"]'), "buy 2 get 1 free: 33.3% off, ₹40 each")
        pick("hKind", "combo"); put('[data-dk2="combo"]', "combo", "220"); put('[data-dk2="combo"]', "parts", "120 + 80 + 60"); time.sleep(0.4)
        check("₹260.00" in txt("#hDecode") and "₹40.00" in txt("#hDecode"), "combo of ₹220 against ₹260 bought separately")
        shot("31-helper-decoder.png")
        sect("unit")
        for i, (p, n, u) in enumerate((("90", "500", "g"), ("160", "1", "kg"))):
            for f, v in (("price", p), ("qty", n), ("unit", u)): put('#hUnits [data-u="%d"]' % i, f, v)
        time.sleep(0.4); t = txt("#hUnits"); check("₹180.00 per kg" in t and "₹18.00 per 100 g" in t and "₹160.00 per kg" in t and "Pack 2 has the lowest" in txt("#hUnitOut"), "unit price: ₹180/kg against ₹160/kg")
        d.find_element(By.ID, "hUAdd").click(); time.sleep(0.3)
        for f, v in (("price", "70"), ("qty", "1"), ("unit", "l")): put('#hUnits [data-u="2"]', f, v)
        time.sleep(0.4); check("can't be compared" in txt("#hUnitOut"), "weight and volume are not compared")
        d.find_element(By.CSS_SELECTOR, '[data-udel="2"]').click(); time.sleep(0.4); check("Pack 2 has the lowest" in txt("#hUnitOut"), "removing the third pack brings the comparison back")
        shot("32-helper-unit.png")
        sect("budget")
        el = d.find_element(By.ID, "hBudget"); el.send_keys("1,500"); d.find_element(By.ID, "hLineName").send_keys("Bus fare"); d.find_element(By.ID, "hLineAmt").send_keys("50"); d.find_element(By.ID, "hLineAdd").click(); time.sleep(0.5)
        t = norm(txt("#hBudOut")); say(t.replace("\n", " | ")); check("₹1134.30" in t and "₹365.70" in t, "budget ₹1,500: ₹1,084.30 + ₹50 planned, ₹365.70 left")
        el.clear(); el.send_keys("1000"); time.sleep(0.4); check("Over budget by" in txt("#hBudOut") and "134.30" in txt("#hBudOut"), "budget ₹1,000: over by ₹134.30")
        shot("33-helper-budget.png")
        log12 = reqlog_since(mark)
        check(not any(h in log12 for h in ("er-api", "jsdelivr", "pages.dev", "frankfurter")), "no rates are downloaded before the converter is opened")
        sect("currency")
        check(wait_for(lambda: visible("#cOut .cbig"), 20), "the converter shows a result without another click")
        amt = d.find_element(By.ID, "cAmt"); amt.clear(); amt.send_keys("100"); time.sleep(0.5)
        t = norm(txt("#cOut")); say(t.replace("\n", " | "), "|", txt("#cSrc").replace("\n", " "))
        got = float(re.search(r"₹\s?([\d.]+)", t).group(1)); r = (storage().get("cc.rates") or {})
        check(abs(got - 100 * r["rates"]["INR"]) < 0.01 and "1 USD =" in t, "100 USD in rupees at the downloaded rate")
        check(r["id"] == "currency-api" and "BTC" not in r["rates"], "the first service was down (503): the second one answered; no crypto in the list")
        log12 = reqlog_since(mark)
        check("503 GET https://open.er-api.com/v6/latest/USD" in log12 and "200 GET https://cdn.jsdelivr.net/" in log12 and "INR" not in log12 and "amount" not in log12, "only the whole table is requested: no amount, no currencies")
        pick("cFrom", "AED"); time.sleep(0.4); t = norm(txt("#cOut")); got = float(re.search(r"₹\s?([\d.]+)", t).group(1))
        check(abs(got - 100 * r["rates"]["INR"] / r["rates"]["AED"]) < 0.01, "100 AED (dirham) works too: %s" % t.split("\n")[0])
        d.find_element(By.ID, "cSwap").click(); time.sleep(0.4); t = txt("#cOut"); check("AED" in t.split("\n")[0] and d.find_element(By.ID, "cFrom").get_attribute("value") == "INR", "Swap turns it round: %s" % t.split("\n")[0])
        shot("34-helper-currency.png")
        rates_mode("ok"); d.find_element(By.ID, "cUpdate").click(); time.sleep(2)
        src = txt("#cSrc"); check("ExchangeRate-API" in src and "2026" in src and (storage()["cc.rates"]["id"] == "er-api"), "Update rates: the first service again, with its date and a link to it")
        rates_mode("all-down"); d.find_element(By.ID, "cUpdate").click(); time.sleep(3)
        src = txt("#cSrc"); check("Could not update just now" in src and "HTTP 503" in src and visible("#cOut .cbig") and visible("#cAllow"), "every service down: the saved rates are used, and it says so")
        shot("35-helper-offline.png")
        js("await browser.storage.local.remove('cc.rates'); return 1;"); d.refresh(); time.sleep(3)
        d.find_element(By.CSS_SELECTOR, '.tb[data-tab="helper"]').click(); time.sleep(0.5)
        check(txt("#hCount") == "4" and "Item 1" in txt("#hList"), "the list is still there after a reload")
        sect("currency"); time.sleep(3)
        check("No rate service answered" in txt("#cSrc") and not visible("#cOut .cbig"), "no rates at all: an explanation, not a wrong number")
        rates_mode("ok"); d.find_element(By.ID, "cAllow").click(); check(wait_for(lambda: visible("#cOut .cbig"), 15), "'Allow access … and try again' gets them")
        check(d.find_element(By.ID, "cFrom").get_attribute("value") == "INR" and d.find_element(By.ID, "cTo").get_attribute("value") == "AED", "your chosen currencies are kept")
        sect("rules"); check("MRP slashing" in txt("#h-rules") and "Return policy" in txt("#h-rules"), "shopping rules and words to know")
        shot("36-helper-rules.png")
        d.execute_script("document.querySelector('.tb[data-tab=\"settings\"]').click()"); time.sleep(0.5)
        w = d.find_element(By.ID, "wipeBtn"); w.click(); time.sleep(0.4); w.click(); time.sleep(2)
        check("cc.helper" not in storage() or not storage()["cc.helper"].get("list"), "Delete all data clears the helper, too")
finally:
    d.quit()
say("\n%d check(s) failed" % len(fails) if fails else "\nALL CHECKS PASSED")
sys.exit(1 if fails else 0)
