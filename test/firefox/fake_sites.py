"""Cameo Cart · Firefox test · mitmproxy addon that serves stand-in pages for every host and never
contacts the internet. Scenario 1: the search "Dell XPS 13 16GB RAM" across shops, Google, DuckDuckGo
and price-history sites, including unrelated listings (Samsung Galaxy Book4, Dell 15, XPS 13 Plus,
a 32GB model, a sleeve) that must be set aside. Scenario 2: "Aashirvaad atta 5kg" as Groceries in INR
at pincode 500081: pack sizes (1 / 5 / 10 kg) for unit prices, stand-in OpenStreetMap answers (Nominatim,
Overpass) and stand-in store pages with a working pincode box. Scenario 3 verifies a TechDeals page.
Scenario 4: "Samsung Z Fold 6" with live location: a phone case, a renewed phone, a Fold5 and an Amazon card
with "No featured offers available ₹34,999" among the results; Amazon's pincode pop-up that reloads the page;
"Use my current location" buttons that call navigator.geolocation (Flipkart, Samsung, a store chain); the main
Overpass server answering 429 so a backup server must be used. Scenario 5: washing machines (no unit price).
These are local stand-ins for testing only; all shop names ending in .example are fictional. Scenarios 7-9: a MacBook search whose web results
are mostly comparison and news pages, and shops whose pages say they do not deliver to your location. Scenario 10: a Corsair
5200MHz memory module among 6000MHz, DDR4, 2x16GB and white ones, at shops that find nothing for its full name. Scenario 12:
the currency-rate services, with the first one or all of them down.
Run:  mitmdump --listen-host 127.0.0.1 -p 8899 --set connection_strategy=lazy -s test/firefox/fake_sites.py
Every request gets a local answer (stand-in page or 404); mitmproxy never connects upstream."""
from mitmproxy import http
from urllib.parse import quote, urlparse, parse_qs
import asyncio, json, os, re, time

os.makedirs("cameo-test-output", exist_ok=True)
LOG = os.path.join("cameo-test-output", "requests.log")

def page(body, title="t", head=""):
    return ("<!doctype html><html><head><meta charset='utf-8'><title>%s</title>%s</head>"
            "<body style='font:14px sans-serif;max-width:900px;margin:20px auto'>%s</body></html>") % (title, head, body)

def ld(name, price, rating=None, count=None):
    d = {"@context": "https://schema.org", "@type": "Product", "name": name,
         "offers": {"@type": "Offer", "price": str(price), "priceCurrency": "INR"}}
    if rating:
        d["aggregateRating"] = {"@type": "AggregateRating", "ratingValue": str(rating), "reviewCount": str(count)}
    return "<script type='application/ld+json'>%s</script>" % json.dumps(d)

XPS_AMZ = "Dell XPS 13 9340 Laptop, Intel Core Ultra 7 155H, 16GB RAM, 512GB SSD, 13.4\" FHD+ Display"
XPS_FK = "DELL XPS 13 9340 Intel Core Ultra 7 155H - (16 GB/512 GB SSD/Windows 11 Home) Thin and Light Laptop"
XPS_CROMA = "Dell XPS 13 9340 Intel Core Ultra 5 (16GB RAM, 512GB SSD) Laptop"
TD = "Dell XPS 13 9340 (Core Ultra 7, 16GB, 512GB SSD) Laptop"
LK = "Dell XPS 13 9340 16GB RAM 512GB SSD Laptop"
MM = "Dell XPS 13 9340 Laptop 16GB LPDDR5x 1TB SSD"

ATTA5 = "Aashirvaad Shudh Chakki Atta, 5 kg"
ATTA10 = "Aashirvaad Shudh Chakki Atta, 10 kg"

FOLD = "Samsung Galaxy Z Fold6 5G AI Smartphone (Silver Shadow, 12GB RAM, 256GB Storage), 239 g"
FOLD_NF = "Samsung Galaxy Z Fold6 5G AI Smartphone (Navy, 12GB RAM, 512GB Storage)"
FOLD_CASE = "Samsung Galaxy Z Fold 6 Case, Slim Hinge Protection Cover with S Pen Holder - Black"
FOLD_RN = "Samsung Galaxy Z Fold6 5G (Renewed) Navy 12GB 256GB"
FOLD_FK = "SAMSUNG Galaxy Z Fold6 5G (Silver Shadow, 256 GB) (12 GB RAM)"
FOLD_FK_CVR = "Samsung Galaxy Z Fold 6 Back Cover Hybrid Armor"
FOLD5_FK = "SAMSUNG Galaxy Z Fold5 (Icy Blue, 256 GB) (12 GB RAM)"
FOLD_CROMA = "Samsung Galaxy Z Fold6 5G (12GB RAM, 256GB, Silver Shadow)"
FOLD_RD = "Samsung Galaxy Z Fold6 5G 256 GB, 12 GB RAM, Pink"
FOLD_PH = "Samsung Galaxy Z Fold6 5G 256GB (12GB RAM)"
FOLD_SG = "Samsung Galaxy Z Fold6 5G (12GB RAM, 256GB)"
LGWM7 = "LG 7 Kg 5 Star Inverter Touch Control Fully-Automatic Front Load Washing Machine (FHM1207SDW, White, In-Built Heater)"
LGWM8 = "LG 8 Kg 5 Star Inverter Fully-Automatic Front Load Washing Machine (FHP1208Z5M, Middle Black)"
WPWM7 = "Whirlpool 7 Kg 5 Star Fully-Automatic Front Load Washing Machine (Fresh Care 7112, Silver)"

REQ = None   # the request being answered (for its cookies)
def cookie(name):
    try: return REQ.cookies.get(name)
    except Exception: return None
LIVE_LAT, LIVE_LON = 17.44812, 78.39176   # the stand-in location service's answer (Madhapur, Hyderabad)

def near_live(lat, lon):
    try: return abs(float(lat) - 17.448) < 0.02 and abs(float(lon) - 78.392) < 0.02
    except Exception: return False

def amz_header():
    """Amazon's 'Deliver to' link and its pincode pop-up; Apply sets a cookie and reloads the page, as Amazon does."""
    where = "Hyderabad 500081" if cookie("cc_pin") == "500081" else "Mumbai 400001"
    return ("<div id='nav-belt'><a id='nav-global-location-popover-link' role='button' href='#' "
            "onclick=\"document.getElementById('glow').style.display='block';return false\">"
            "<span id='glow-ingress-line1'>Deliver to</span> <span id='glow-ingress-line2'>%s</span></a></div>"
            "<div id='glow' style='display:none;border:1px solid #999;padding:8px;margin:6px 0'><div>Choose your location</div>"
            "<input id='GLUXZipUpdateInput' type='text' aria-label='or enter an Indian pincode'> "
            "<span class='a-button'><span class='a-button-inner'><input class='a-button-input' type='submit' aria-labelledby='GLUXZipUpdate-announce' "
            "onclick=\"document.cookie='cc_pin='+document.getElementById('GLUXZipUpdateInput').value+'; path=/'; setTimeout(function(){ location.reload(); }, 500); return false\">"
            "<span id='GLUXZipUpdate-announce' class='a-button-text'>Apply</span></span></span></div>") % where

def amz_card(asin, title, price, mrp=None, rating=None, count=None, extra=""):
    return ("<div data-component-type='s-search-result' data-asin='%s' style='border:1px solid #ccc;margin:6px;padding:6px'>"
            "<img class='s-image' src='/orders/photo.svg' width='20' height='20'><h2><a href='/dp/%s'>%s</a></h2>%s%s%s%s</div>") % (
        asin, asin, title,
        ("<span class='a-price'><span class='a-offscreen'>%s</span></span>" % price) if price else "",
        ("<span class='a-price a-text-price'><span class='a-offscreen'>%s</span></span>" % mrp) if mrp else "",
        ("<span aria-label='%s out of 5 stars'>%s</span> <span>(%s)</span>" % (rating, rating, count)) if rating else "", extra)

def amazon_fold(path, q):
    if path == "/s":
        nf = ("<div data-component-type='s-search-result' data-asin='B0FOLD6NF1' style='border:1px solid #ccc;margin:6px;padding:6px'>"
              "<h2><a href='/dp/B0FOLD6NF1'>%s</a></h2><span aria-label='4.3 out of 5 stars'>4.3</span> <span>(812)</span>"
              "<div class='a-row a-size-base a-color-secondary'><span>No featured offers available</span><br>"
              "<span class='a-price'><span class='a-offscreen'>₹34,999</span></span><span> (2 new offers)</span></div></div>") % FOLD_NF
        return page(amz_header() +
                    amz_card("B0FOLD6CS1", FOLD_CASE, "₹1,299", "₹2,999", "4.2", "1,530") +
                    amz_card("B0FOLD6PH1", FOLD, "₹1,44,999", "₹1,64,999", "4.3", "812") + nf +
                    amz_card("B0FOLD6RN1", FOLD_RN, "₹89,999", "₹1,64,999", "3.9", "41"), "Amazon.in : " + q)
    pin_ok = cookie("cc_pin") == "500081"
    sims = ("<div id='sims-consolidated-1_feature_div' class='a-carousel-container'><h2>Products related to this item</h2><div class='a-carousel'>"
            "<div><a href='/dp/B0FOLD6CS1'>%s</a> <span class='a-price'><span class='a-offscreen'>₹1,299</span></span></div>"
            "<div><a href='/dp/B0FOLD6RN1'>Galaxy Z Fold6 (Refurbished)</a> <span class='a-price'><span class='a-offscreen'>₹34,999</span></span></div></div></div>") % FOLD_CASE
    if path.startswith("/dp/B0FOLD6PH1"):
        return page(amz_header() + "<h1 id='productTitle'>%s</h1>"
                    "<div id='corePriceDisplay_desktop_feature_div'><span class='a-price priceToPay'><span class='a-offscreen'>₹1,44,999</span><span aria-hidden='true'>₹1,44,999</span></span>"
                    "<span class='basisPrice'>M.R.P.: <span class='a-price a-text-price'><span class='a-offscreen'>₹1,64,999</span></span></span> <span>-12%%</span></div>"
                    "<div id='acrPopover' title='4.3 out of 5 stars'></div><span id='acrCustomerReviewText'>812 ratings</span>"
                    "<table id='histogramTable'><tr><td>5 star 61%%</td></tr><tr><td>1 star 8%%</td></tr></table>"
                    "<div id='mir-layout-DELIVERY_BLOCK'>%s</div>%s"
                    "<input id='add-to-cart-button' type='submit' value='Add to Cart'> <input id='buy-now-button' type='submit' value='Buy Now'>"
                    "<div>7 days Replacement · 1 Year Warranty</div>%s" % (
                        FOLD, "FREE delivery Wednesday, 25 December. Order within 5 hrs 10 mins." if pin_ok else "FREE delivery Saturday, 28 December",
                        "<div id='availability'><span>In stock</span></div>" if pin_ok else "", sims), "Amazon.in: " + FOLD)
    if path.startswith("/dp/B0FOLD6NF1"):
        return page(amz_header() + "<h1 id='productTitle'>%s</h1><div id='corePriceDisplay_desktop_feature_div'></div>"
                    "<div id='acrPopover' title='4.3 out of 5 stars'></div><span id='acrCustomerReviewText'>812 ratings</span>"
                    "<div id='buybox'><div class='a-box'><div>No featured offers available</div>"
                    "<div>We feature offers with an Add to Cart button when an offer meets our high bar for price, delivery and service.</div>"
                    "<span id='buybox-see-all-buying-choices' class='a-button'><a href='/gp/offer-listing/B0FOLD6NF1'>See All Buying Options</a></span></div></div>%s" % (FOLD_NF, sims),
                    "Amazon.in: " + FOLD_NF)
    if path.startswith("/dp/B0FOLD6CS1") or path.startswith("/dp/B0FOLD6RN1"):
        return page("<h1 id='productTitle'>should not be opened</h1>", "x")
    return None

def amazon_wm(path, q):
    if path == "/s":
        cards = (amz_card("B0LGWM7KG1", LGWM7, "₹28,990", "₹38,990", "4.3", "5,210") +
                    amz_card("B0LGWM8KG1", LGWM8, "₹33,990", "₹45,990", "4.4", "2,870") +
                    amz_card("B0WPOOL7K1", WPWM7, "₹24,990", "₹34,700", "4.1", "3,310"))
        # the listings are drawn 5 s after the page loads, as slow shops do
        return page("<div id='late'>Loading…</div><script>setTimeout(function(){ document.getElementById('late').innerHTML=%s; },5000)</script>"
                    % json.dumps(cards), "Amazon.in : " + q)
    for asin, title, price, mrp in (("B0LGWM7KG1", LGWM7, "₹28,990", "₹38,990"), ("B0LGWM8KG1", LGWM8, "₹33,990", "₹45,990")):
        if path.startswith("/dp/" + asin):
            return page("<h1 id='productTitle'>%s</h1><div id='corePriceDisplay_desktop_feature_div'><span class='a-price priceToPay'><span class='a-offscreen'>%s</span></span>"
                        "<span class='basisPrice'>M.R.P.: <span class='a-price a-text-price'><span class='a-offscreen'>%s</span></span></span></div>"
                        "<div id='acrPopover' title='4.3 out of 5 stars'></div><span id='acrCustomerReviewText'>5,210 ratings</span>"
                        "<div id='availability'><span>In stock</span></div><div id='mir-layout-DELIVERY_BLOCK'>FREE delivery Friday, 27 December</div>"
                        "<input id='add-to-cart-button' type='submit' value='Add to Cart'>" % (title, price, mrp), "Amazon.in: " + title)
    return None

def amazon(path, q):
    if path == "/reset-location" or (path == "/s" and "macbook" in q.lower()) or path.startswith("/dp/B0MAC"):
        return amazon_mac(path, q)
    if (path == "/s" and "fold" in q.lower()) or path.startswith("/dp/B0FOLD6"):
        return amazon_fold(path, q)
    if (path == "/s" and "washing" in q.lower()) or path.startswith("/dp/B0LGWM") or path.startswith("/dp/B0WPOOL"):
        return amazon_wm(path, q)
    if path == "/s" and "atta" in q.lower():
        def acard(asin, title, price, mrp, rating, count):
            return ("<div data-component-type='s-search-result' data-asin='%s' style='border:1px solid #ccc;margin:6px;padding:6px'>"
                    "<h2><a href='/dp/%s'>%s</a></h2><span class='a-price'><span class='a-offscreen'>%s</span></span>"
                    "<span class='a-price a-text-price'><span class='a-offscreen'>%s</span></span>"
                    "<span aria-label='%s out of 5 stars'>%s</span> <span>(%s)</span></div>") % (asin, asin, title, price, mrp, rating, rating, count)
        return page(acard("B0ATTA5KG1", ATTA5, "₹289", "₹320", "4.4", "9,120") + acard("B0ATTA10K1", ATTA10, "₹560", "₹640", "4.4", "6,040"), "Amazon.in : " + q)
    for asin, title, price, mrp in (("B0ATTA5KG1", ATTA5, "₹289", "₹320"), ("B0ATTA10K1", ATTA10, "₹560", "₹640")):
        if path.startswith("/dp/" + asin):
            return page("<h1 id='productTitle'>%s</h1><div id='corePriceDisplay_desktop_feature_div'><span class='a-price'><span class='a-offscreen'>%s</span></span>"
                        "<span class='basisPrice'>M.R.P.: <span class='a-price a-text-price'><span class='a-offscreen'>%s</span></span></span></div>"
                        "<div id='acrPopover' title='4.4 out of 5 stars'></div><span id='acrCustomerReviewText'>9,120 ratings</span>"
                        "<table id='histogramTable'><tr><td>5 star 64%%</td></tr><tr><td>1 star 5%%</td></tr></table>"
                        "<div id='deliveryBlock_feature_div'>FREE delivery Tuesday, 22 December</div>" % (title, price, mrp), "Amazon.in: " + title)
    if path == "/s":
        def card(asin, title, price, mrp=None, rating=None, count=None):
            return ("<div data-component-type='s-search-result' data-asin='%s' style='border:1px solid #ccc;margin:6px;padding:6px'>"
                    "<img class='s-image' src='/orders/photo.svg' width='20' height='20'><h2><a href='/dp/%s'>%s</a></h2><span class='a-price'><span class='a-offscreen'>%s</span></span>%s%s</div>") % (
                asin, asin, title, price,
                ("<span class='a-price a-text-price'><span class='a-offscreen'>%s</span></span>" % mrp) if mrp else "",
                ("<span aria-label='%s out of 5 stars'>%s</span> <span>(%s)</span>" % (rating, rating, count)) if rating else "")
        return page(card("B0XPS13A01", XPS_AMZ, "₹1,24,990", "₹1,79,990", "4.2", "320") +
                    card("B0SAMBOOK4", "Samsung Galaxy Book4 Intel Core i5 13th Gen 16GB RAM 512GB SSD 15.6\" Laptop", "₹65,990", "₹89,990", "4.1", "1,204") +
                    card("B0DELL15XX", "Dell 15 Laptop, Intel Core i5-1235U, 16GB RAM, 512GB SSD, 15.6\" FHD", "₹52,990", "₹71,000", "4.0", "2,310") +
                    card("B0SLEEVE13", "Sleeve for Dell XPS 13 9340 13.4 inch Laptop", "₹999", None, "4.4", "88"), "Amazon.in : " + q)
    if path.startswith("/dp/B0XPS13A01"):
        return page("<span id='nav-link-accountList-nav-line-1'>Hello, sign in</span><h1 id='productTitle'>%s</h1>"
                    "<div id='corePriceDisplay_desktop_feature_div'><span class='a-price'><span class='a-offscreen'>₹1,24,990</span></span>"
                    "<span class='basisPrice'>M.R.P.: <span class='a-price a-text-price'><span class='a-offscreen'>₹1,79,990</span></span></span>"
                    "<span>-31%%</span></div><div>Limited time deal</div>"
                    "<div id='acrPopover' title='4.2 out of 5 stars'></div><span id='acrCustomerReviewText'>320 ratings</span>"
                    "<table id='histogramTable'><tr><td>5 star 58%%</td></tr><tr><td>1 star 9%%</td></tr></table>"
                    "<div id='deliveryBlock_feature_div'>FREE delivery Monday, 28 December</div>"
                    "<div>10 days Replacement · 1 Year Warranty</div>" % XPS_AMZ, "Amazon.in: " + XPS_AMZ)
    return None

FK_LOC_JS = """<script>
function fkShow(pin){ document.getElementById('pincodeInputId').value=pin; var r=document.getElementById('fkres'); r.textContent='Checking...';
  setTimeout(function(){ r.textContent = pin==='500081' ? 'Delivery by 25 Dec, Wednesday | Free' : 'Not deliverable at '+pin;
    document.getElementById('fkwhere').textContent='Deliver to: '+pin; }, 600); }
function fkCheck(){ fkShow(document.getElementById('pincodeInputId').value); }
function fkLocate(){ navigator.geolocation.getCurrentPosition(function(p){
    fetch('/api/geo2pin?lat='+p.coords.latitude+'&lon='+p.coords.longitude).then(function(r){ return r.json(); }).then(function(j){ fkShow(j.pin||''); }); },
  function(){ document.getElementById('fkres').textContent='Location permission denied'; }); }
</script>"""

# ---------- scenario 14: product pages built like the real ones (December 2026), with a made-up brand ----------
# No element says "button" or "price"; sizes, colours and similar products are links to other products with their own struck
# prices, badges and "Out of stock"; the struck price has no currency sign; "Not available at this Pincode" is about the exchange offer.
def fk_real(path):
    kind = re.search(r"/p/itmREAL(\w+)", path).group(1)
    name = "SONORA WH-900 Wireless Noise Cancellation Bluetooth Headset"
    off = "57%" if kind == "PCT" else "33%"
    tile = lambda pid, t: "<a href='/sonora-wh-900-%s/p/itmREAL%s?pid=REAL%s' style='display:inline-block;width:150px;color:inherit;text-decoration:none'>%s</a>" % (pid.lower(), pid, pid, t)
    row = lambda pct, was, now, size: ("<div style='display:flex;gap:8px;font-size:%dpx'><div style='color:green'>%s</div><div style='text-decoration:line-through'>%s</div><div>%s</div></div>") % (size, pct, was, now)
    buy = "" if kind == "GONE" else "<div style='position:fixed;bottom:0;right:0;background:#fc0;padding:12px;cursor:pointer'><div><div>Buy now</div><div>at ₹23,499</div></div></div>"
    deliv = "<div>Not deliverable at your location</div>" if kind == "FAR" else "<div><div>Delivery by</div><div>Tuesday, 29 Dec</div></div>"
    body = ("<div><div>Selected Color:</div><div>Mid Night Blue</div></div>" + tile("RED", "<div>Red</div><div>Out of stock</div>") + tile("TEN", "<div>With case</div>" + row("18%", "41,990", "₹34,432", 12)) +
        "<div style='font-size:18px'><span>SONORA WH-900 Wireless Noise Cancell...</span><span>more</span></div><div><span>4.5</span> <span>|</span> <span>989</span></div>" +
        ("<div style='font-size:22px'>Out of stock</div>" if kind == "GONE" else "") + row(off, "34,990", "₹23,499", 28) + "<div style='font-size:11px'>+₹149 Protect Promise Fee</div>"
        "<div style='background:#def;padding:8px'><div><div>₹22,324</div><div>Lowest price for you</div></div><div><div>Exchange offer</div><div>Not available at this Pincode</div></div><div><div>Up to ₹19,250</div><div>Change pincode to exchange item</div></div></div>"
        "<div><div>Delivery details</div><div>Location not set</div><div>Select delivery location</div>" + deliv + "<div><div>Free</div><div>•</div><div>Authorised Installation</div></div><div><div>Seller: SVPeripherals</div><div>See other sellers</div><div>3 years with Flipkart</div></div></div>"
        "<div>2 Years Comprehensive Warranty on Product and 10 Years Warranty on Motor</div><h3>Similar Products</h3>" +
        "".join("<a href='/other-%d/p/itmOTHER%d?pid=OTHER%d' style='display:inline-block;width:240px;color:inherit;text-decoration:none'><div style='background:rgba(0,0,0,.24);color:#fff;font-size:11px;display:inline-block'>AD</div><div>Trending</div><div>Another headset %d</div>%s</a>"
                % (i, i, i, i, row("40% OFF", w, n, 16)) for i, (w, n) in enumerate((("₹24,990", "₹14,989"), ("₹29,990", "₹22,990"), ("₹87,490", "₹54,990")))) + buy)
    data = [{"@context": "https://schema.org", "@type": "Product", "name": name, "aggregateRating": {"@type": "AggregateRating", "ratingValue": 4.5, "reviewCount": 49, "ratingCount": 989},
             "offers": {"@type": "Offer", "price": 23499, "priceCurrency": "INR", "availability": "https://schema.org/" + ("OutOfStock" if kind == "GONE" else "InStock")}}]
    return page(body, name + " Price in India", "<script type='application/ld+json'>%s</script>" % json.dumps(data))
def croma_real():
    name = "SONORA WH-900 Bluetooth Headset (Black)"
    bad = '{"@context":"https://schema.org","@type":"Product","name":"%s","description":"<p>Powerhouse<br />\n<br />\nBuilt well</p>","aggregateRating":{"@type":"AggregateRating","ratingValue":"4.333333333","ratingCount":"6","reviewCount":"1"},"offers":{"@type":"Offer","priceCurrency":"INR","price":"22999.00"}}' % name
    return page("<header><a href='#'>Add Pincode</a></header><h1>%s</h1><div><span>4.3</span> <span>(6 Ratings &amp; 1 Review)</span></div><div class='cp-price'><span style='font-size:26px'>₹22,999.00</span><div>(Incl. all Taxes)</div></div>"
                "<div class='cp-price discount'><span class='old-price'><span style='text-decoration:line-through'><span>MRP: </span>₹24,915.00</span></span><span class='dicount-value'>(Save ₹1,916, 7.69%% off)</span></div>"
                "<div>Delivery options for <u>400049</u> <i>Pencil Icon</i></div><div>Standard home delivery</div><div>Will be delivered by 28 December 2026</div><button>Buy Now</button><table><tr><td>Warranty on Main Product</td><td>12 Months</td></tr></table>" % name,
                name + " | Croma", "<script type='application/ld+json'>%s</script>" % bad)

# result pages with the traps of the real ones: a name the shop cut off, offer labels inside the heading, "12/7 kg", a name without "washing machine"
WMA = "SONORA 7 kg 5 Star with Wind Jet Dry, Collar Scrubber and Rust Free Plastic Base Semi Automatic Top Load Washing Machine Grey, White"
WMB = "SONORA 7 kg 5 Star Inverter Fully Automatic Front Load Washing Machine (SFB1207, Middle Black)"
WMC = "SONORA 7 kg Front Load, Direct Drive Motor, Steam, Touch Control, 5 star (SFB1207ZMA)"
FADE = "<script>setTimeout(function(){ var b=document.getElementById('bar'), o=0; b.style.opacity=0; (function f(){ o+=.05; b.style.opacity=Math.min(1,o); if(o<1) requestAnimationFrame(f); })(); },1200)</script>"   # stands still in a background tab
def sonora_wm(shop, path):
    if shop == "flipkart":
        if path == "/search":
            return page("<div><a href='/sonora-7-kg-5-star-wind-jet-dry-collar-scrubber-rust-free-plastic-base-semi-automatic-top-load-washing-machine-grey-white/p/itmSONWM1?pid=SONWM1' style='color:inherit'>"
                        "<img alt='%s...' width='10' height='10'><div>%s...</div><div>4.5 ★ (96,836)</div><div style='display:flex'><div>₹12,990</div><div style='text-decoration:line-through'>₹16,390</div><div>21%% off</div></div></a></div>" % (WMA[:101], WMA[:101]), "flipkart")
        return page("<h1>%s</h1><div style='display:flex;gap:8px;font-size:28px'><div>21%%</div><div style='text-decoration:line-through'>16,390</div><div>₹12,990</div></div><div>+₹126 Protect Promise Fee</div>"
                    "<div><div>Exchange offer</div><div>Not available at this Pincode</div></div><div><div>Delivery by</div><div>Tuesday, 29 Dec</div></div><div>2 Years Comprehensive Warranty on product and 5 Years on Wash Motor</div>"
                    "<div id='bar' style='position:fixed;bottom:0;right:0;background:#fc0;padding:12px'><div>Buy now</div><div>at ₹12,990</div></div>%s" % (WMA, FADE), WMA, ld(WMA, 12990, 4.5, 6802))
    if shop == "croma":
        li = lambda pid, slug, name, price: ("<li style='border:1px solid #ccc;margin:6px'><a href='/%s/p/%s'><img src='data:,' width='10' height='10'></a><h3 class='product-title plp-prod-title'><a href='/%s/p/%s'>%s</a><span>Extra 10%% Off On Cart</span><span>Extra Rs.3000 Bank Discount</span></h3>"
                                             "<div>4.3 (6)</div><div><span class='amount'>₹%s</span></div></li>") % (slug, pid, slug, pid, name, price)
        if path.startswith("/searchB"):
            return page("<ul>" + li("400002", "sonora-7-kg-washing-machine", WMB, "36,990") + li("400003", "sonora-12-7-kg-washer-dryer", "SONORA 12/7 kg Wi-Fi Inverter Front Load Washing Machine (SFX1207, Platinum Black)", "9,990") + "</ul>", "croma")
        return page("<h1>%s</h1><div style='font-size:26px'>₹36,990.00</div><div>Will be delivered by 27 December 2026</div><button>Buy Now</button><div>Warranty on Main Product 24 Months</div>" % WMB, WMB, ld(WMB, 36990)) if "400002" in path else page("<h1>should not be opened</h1>", "x")
    u = "/product/sonora-7-kg-fully-automatic-front-loading-washing-machine-direct-drive-m2jzfh-8685096"
    if path == "/products":
        return page("<div style='border:1px solid #ccc'><a href='%s'><div>%s</div><div>₹31,990.00</div><div style='text-decoration:line-through'>₹39,990.00</div></a></div>" % (u, WMC), "reliance")
    return page("<h1>%s</h1><div style='display:flex;gap:8px'><div>Deal Price</div><div style='font-size:24px'>₹31,990.00</div></div><div style='display:flex;gap:8px'><div>Offer Price</div><div style='text-decoration:line-through'>₹35,990.00</div></div>"
                "<div><span>MRP </span><span style='text-decoration:line-through'>₹39,990.00</span> (Inclusive of all taxes)<span>20%% OFF</span></div><div>Free Shipping</div><div>Read Return Policy: 7 days return</div><div>COD Not Available</div><button>Add to Cart</button>"
                "<p>Made for industrial-grade cleaning. When you are in a hurry, the 15-minute wash is enough.</p><div>Manufacturer Warranty 2 Year</div>" % WMC, WMC, ld(WMC, 31990)) if path == u else None

# shops that sell the next generation only (the M5 for a search for the M4), and correct what was typed
def nextgen(shop, path):
    air = lambda chip, ram, ssd, col: "Apple MacBook Air (13.6 inch, %s, %s, %s, macOS Tahoe, %s)" % (chip, ram, ssd, col)
    li = lambda url, name, price, was, tag="": ("<li style='border:1px solid #ccc;margin:6px'><a href='%s'><img src='data:,' alt='%s' width='10' height='10'></a><h3><a href='%s'>%s</a>%s</h3>"
                                              "<div>4.6 (210)</div><div><span>₹%s</span> <span style='text-decoration:line-through'>₹%s</span></div></li>") % (url, name, url, name, tag, price, was)
    pg = lambda name, price: page("<h1>%s</h1><div style='font-size:26px'>₹%s</div><div>Free delivery by 28 December 2026</div><button>Buy Now</button><div>7 days return. Warranty 12 Months</div>" % (name, format(price, ",")), name, ld(name, price))
    bank = "<span>Instant Discount of Rs. 10000</span><span>NCEMI Available</span>"
    items = {"flipkart": [("/mb/p/itmNEXT01?pid=NEXT01", air("M5", "16GB", "512GB", "Midnight"), 137990), ("/mb/p/itmNEXT02?pid=NEXT02", air("M5", "24GB", "1TB", "Silver"), 129990),
                          ("/mb/p/itmNEXT03?pid=NEXT03", "Apple MacBook Pro (14 inch, M4, 16GB, 512GB)", 119990), ("/mb/p/itmNEXT04?pid=NEXT04", "Hard Shell Case for Apple MacBook Air M5 13.6 inch", 899),
                          ("/mb/p/itmNEXT05?pid=NEXT05", "Samsung Galaxy Book4 (16GB, 512GB SSD)", 65990)],
             "croma": [("/macbook-air/p/400011", air("M5", "16GB", "512GB", "Sky Blue"), 136490), ("/hp-15/p/400012", "HP 15 Laptop (Core i5, 16GB, 512GB SSD)", 58990)],
             "reliance": [("/product/apple-macbook-air-m5-refurbished-8700001", "Apple MacBook Air M5 16GB 512GB Refurbished", 90990)]}[shop]
    for u, n, p in items:
        if path == u.split("?")[0]: return pg(n, p)
    return page("<ul>" + "".join(li(u, n, format(p, ","), format(p + 12000, ","), bank if shop == "croma" else "") for u, n, p in items) + "</ul>", shop)

def flipkart(path, q):
    if (path == "/search" and "mac book" in q.lower()) or "itmNEXT" in path: return nextgen("flipkart", path)
    if "/p/itmREAL" in path: return fk_real(path)
    if (path == "/search" and ("sonora" in q.lower() or "sonra" in q.lower())) or "SONWM" in path: return sonora_wm("flipkart", path)
    if (path == "/search" and "macbook" in q.lower()) or "/p/itmMACM4FK" in path:
        return flipkart_mac(path, q)
    if path == "/api/geo2pin":
        return None   # answered as JSON in request()
    if path == "/search" and "fold" in q.lower():
        def card(slug, pid, title, price, mrp, rating, count):
            return ("<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='/%s/p/itm%s?pid=%s&q=x'><img alt='%s' width='10' height='10'></a>"
                    "<div class='title'>%s</div><div>%s ★ %s Ratings</div><div>%s</div><div style='text-decoration:line-through'>%s</div></div>") % (
                slug, pid, pid, title, title, rating, count, price, mrp)
        return page(card("samsung-galaxy-z-fold6", "FOLD6FK", FOLD_FK, "₹1,39,999", "₹1,64,999", "4.4", "2,108") +
                    card("galaxy-z-fold-6-back-cover", "FOLDCVRFK", FOLD_FK_CVR, "₹499", "₹1,999", "4.0", "640") +
                    card("samsung-galaxy-z-fold5", "FOLD5FK", FOLD5_FK, "₹99,999", "₹1,54,999", "4.5", "6,310"), "Flipkart: " + q)
    if "/p/itmFOLD6FK" in path:
        return page("<h1>%s</h1><div style='font-size:28px'>₹1,39,999</div><div style='text-decoration:line-through'>₹1,64,999</div><div>15%% off</div>"
                    "<div class='deliv' style='border:1px solid #ccc;padding:8px;margin:8px 0'><div id='fkwhere'>Deliver to: select your location</div>"
                    "<input id='pincodeInputId' type='text' placeholder='Enter Delivery Pincode'> <span role='button' onclick='fkCheck()'>Check</span>"
                    "<div><button type='button' onclick='fkLocate()'>Use my current location</button></div><div id='fkres'></div></div>"
                    "<button type='button'>Add to cart</button><div>4.4 ★ 2,108 Ratings</div><div>7 Days Replacement Policy · 1 Year Warranty</div>%s" % (FOLD_FK, FK_LOC_JS),
                    FOLD_FK, ld(FOLD_FK, 139999, 4.4, 2108))
    if "/p/itmFOLDCVRFK" in path or "/p/itmFOLD5FK" in path:
        return page("<h1>should not be opened</h1>", "x")
    if path == "/search" and "atta" in q.lower():
        return page("<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='/aashirvaad-atta-10-kg/p/itmATTA10FK?pid=ATTA10FK&q=x'><img alt='a' width='10' height='10'></a>"
                    "<div class='title'>Aashirvaad Shudh Chakki Atta (10 kg)</div><div>4.4 ★ 3,210 Ratings</div><div>₹540</div><div style='text-decoration:line-through'>₹620</div></div>", "Flipkart: " + q)
    if "/p/itmATTA10FK" in path:
        t = "Aashirvaad Shudh Chakki Atta (10 kg)"
        return page("<h1>%s</h1><div style='font-size:28px'>₹540</div><div style='text-decoration:line-through'>₹620</div><div>12%% off</div>"
                    "<div>Free delivery by Wed</div><div>4.4 ★ 3,210 Ratings</div>" % t, t, ld(t, 540, 4.4, 3210))
    if path == "/search":
        def card(slug, pid, title, price, mrp, rating, count):
            return ("<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='/%s/p/itm%s?pid=%s&q=x'><img alt='%s' width='10' height='10'></a>"
                    "<div class='title'>%s</div><div>%s ★ %s Ratings</div><div>%s</div><div style='text-decoration:line-through'>%s</div></div>") % (
                slug, pid, pid, title, title, rating, count, price, mrp)
        return page(card("dell-xps-13-9340", "XPS13FK", XPS_FK, "₹1,22,490", "₹1,49,990", "4.3", "210") +
                    card("samsung-galaxy-book4", "SAMBK4FK", "SAMSUNG Galaxy Book4 Core i5 13th Gen - (16 GB/512 GB SSD/Windows 11 Home) NP750XGJ-KG2IN Thin and Light Laptop", "₹63,990", "₹87,990", "4.2", "5,412") +
                    card("dell-15-core-i5", "DELL15FK", "DELL 15 Core i5 12th Gen - (16 GB/512 GB SSD/Windows 11 Home) Vostro 3520 Laptop", "₹49,990", "₹68,990", "4.0", "8,120"),
                    "Flipkart: " + q)
    if "/p/itmXPS13FK" in path:
        return page("<header><a>Login</a></header><h1>%s</h1><div style='font-size:28px'>₹1,22,490</div>"
                    "<div style='text-decoration:line-through'>₹1,49,990</div><div>18%% off</div><div>Free delivery by Tue</div>"
                    "<div>7 Days Replacement Policy · 1 Year Warranty</div><div>5 ★ 62%% · 4 ★ 21%% · 1 ★ 6%%</div>" % XPS_FK,
                    XPS_FK, ld(XPS_FK, 122490, 4.3, 210))
    return None

def croma(path, q):
    if "/p/400001" in path: return croma_real()
    if (path.startswith("/searchB") and "mac book" in q.lower()) or "/p/40001" in path: return nextgen("croma", path)
    if (path.startswith("/searchB") and ("sonora" in q.lower() or "sonra" in q.lower())) or "/p/40000" in path: return sonora_wm("croma", path)
    if "macbook" in (path + q).lower():
        return croma_mac(path, q)
    if path.startswith("/searchB") and "fold" in q.lower():
        return page("<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='/samsung-galaxy-z-fold6/p/308001' title='%s'>%s</a><div>4.3 ★ (88)</div><div>₹1,44,999</div></div>" % (FOLD_CROMA, FOLD_CROMA), "Croma: " + q)
    if path.startswith("/samsung-galaxy-z-fold6/p/308001"):
        return page("<h1>%s</h1><div style='font-size:28px'>₹1,44,999</div><div>MRP ₹1,64,999 (Incl. all taxes)</div>"
                    "<div class='pin' style='margin:12px 0;padding:8px;border:1px solid #ccc'><label for='pc'>Enter Pincode</label> <input id='pc' type='text' placeholder='Enter Pincode'> "
                    "<button type='button' onclick=\"cc_check('Delivery by 24 Dec · Pick up today from Croma Inorbit Mall, Madhapur', 'Sorry, we do not deliver to PIN.')\">Apply</button>"
                    "<div id='pinres'></div></div><button type='button'>Buy Now</button>%s" % (FOLD_CROMA, PINBOX_JS), FOLD_CROMA + " | Croma", ld(FOLD_CROMA, 144999, 4.3, 88))
    if path.startswith("/searchB"):
        def card(href, title, price, rating, count):
            return "<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='%s' title='%s'>%s</a><div>%s ★ (%s)</div><div>%s</div></div>" % (href, title, title, rating, count, price)
        return page(card("/dell-xps-13-plus-9320/p/300901", "Dell XPS 13 Plus 9320 Intel Core i7 12th Gen (16GB RAM, 512GB SSD) Laptop", "₹1,35,990", "4.1", "64") +
                    card("/dell-xps-13-9340-32gb/p/300902", "Dell XPS 13 9340 Intel Core Ultra 7 (32GB RAM, 1TB SSD) Laptop", "₹1,49,990", "4.3", "41") +
                    card("/dell-xps-13-9340/p/300903", XPS_CROMA, "₹1,26,990", "4.2", "97"), "Croma: " + q)
    if path.startswith("/dell-xps-13-9340/p/300903"):
        return page("<h1>%s</h1><div style='font-size:28px'>₹1,26,990</div><div>Delivery charges applicable at your pincode</div>"
                    "<div>7 days return policy · 1 Year Warranty</div><div>5 ★ 55%%</div>" % XPS_CROMA, XPS_CROMA, ld(XPS_CROMA, 126990, 4.2, 97))
    return None

def reliance(path, q):
    if (path == "/products" and "mac book" in q.lower()) or "8700001" in path: return nextgen("reliance", path)
    if (path == "/products" and ("sonora" in q.lower() or "sonra" in q.lower())) or "/product/sonora" in path: return sonora_wm("reliance", path)
    if path == "/products" and "fold" in q.lower():
        return page("<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='/product/samsung-galaxy-z-fold6-5g/p/494000' title='%s'>%s</a><div>4.2 ★ (37)</div><div>₹1,46,999</div></div>" % (FOLD_RD, FOLD_RD), "Reliance Digital: " + q)
    if path.startswith("/product/samsung-galaxy-z-fold6-5g/p/494000"):
        return page("<h1>%s</h1><div style='font-size:28px'>₹1,46,999</div>"
                    "<div class='pin' style='margin:12px 0;padding:8px;border:1px solid #ccc'><input id='pc' type='text' placeholder='Enter pincode'> "
                    "<button type='button' onclick=\"cc_check('Out of stock at PIN', 'Delivery in 3 days to PIN')\">Check</button><div id='pinres'></div></div>%s" % (FOLD_RD, PINBOX_JS),
                    FOLD_RD + " | Reliance Digital", ld(FOLD_RD, 146999, 4.2, 37))
    if path == "/products":
        return page("<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='/product/dell-inspiron-13-5330/p/493839' title='Dell Inspiron 13 5330 Intel Core i5 16GB 512GB'>"
                    "Dell Inspiron 13 5330 Intel Core i5 16GB 512GB Laptop</a><div>4.0 ★ (55)</div><div>₹72,990</div></div>", "Reliance Digital: " + q)
    return None

def google(path, q):
    if path != "/search":
        return None
    if "macbook" in q.lower():
        def gm(url, title, snip=""):
            return "<div class='g' data-hveid='x'><a href='%s'><h3>%s</h3></a><div class='VwiC3b'>%s</div></div>" % (url, title, snip)
        return page("<div id='search'><div id='rso'>" +
                    gm("https://www.gadgets360.com/apple-macbook-air-m4-price-in-india", "Apple MacBook Air M4 16GB Price in India, Specifications - Gadgets 360", "Best price ₹84,990.") +
                    gm("https://www.digit.in/laptops/apple-macbook-air-2025-laptop-apple-m4-16gb.html", "Apple MacBook Air 2025 Laptop (Apple M4/ 16GB/ 256GB SSD)") +
                    gm("https://www.pricewala.example/apple-macbook-air-m4-16gb", MAC + " - Compare Prices | PriceWala") +
                    gm("https://telecomtalk.info/macbook-air-m4-launched-in-india-price/990995", "MacBook Air M4 16GB Launched in India: Price and Specifications") +
                    gm("https://www.macstore.example/products/macbook-air-m4-16gb", MAC + " | MacStore") +
                    gm("https://www.specsheet.example/macbook-air-m4-16gb", MAC + " specs | SpecSheet") +
                    "</div></div>", q + " - Google Search")
    if "fold" in q.lower():
        def gf(url, title, snip=""):
            return "<div class='g' data-hveid='x'><a href='%s'><h3>%s</h3></a><div class='VwiC3b'>%s</div></div>" % (url, title, snip)
        return page("<div id='search'><div id='rso'>" +
                    gf("https://www.samsung.com/in/smartphones/galaxy-z-fold6/buy/", "Buy Galaxy Z Fold6 | Samsung India", "Galaxy Z Fold6 12GB | 256GB.") +
                    gf("https://www.casekart.example/samsung-galaxy-z-fold-6-case-slim", "Samsung Galaxy Z Fold 6 Case Slim Armor – CaseKart") +
                    gf("https://www.youtube.com/watch?v=fold6", "Galaxy Z Fold6 review - YouTube") +
                    gf("https://www.phonehub.example/samsung-galaxy-z-fold6-256gb", FOLD_PH + " – PhoneHub", "In stock. Free delivery.") +
                    "</div></div>", q + " - Google Search")
    if "atta" in q.lower():
        def ga(url, title, snip=""):
            return "<div class='g' data-hveid='x'><a href='%s'><h3>%s</h3></a><div class='VwiC3b'>%s</div></div>" % (url, title, snip)
        return page("<div id='search'><div id='rso'>" +
                    ga("https://www.groceryhub.example/p/aashirvaad-atta-5kg", "Aashirvaad Shudh Chakki Atta 5 kg – GroceryHub", "Order atta online.") +
                    ga("https://www.youtube.com/watch?v=atta", "How to choose atta - YouTube") +
                    ga("https://www.gadgetzone.example/atta-kneader", "Atta Kneader Machine with Bluetooth app | GadgetZone") +
                    "</div></div>", q + " - Google Search")
    def g(url, title, snip=""):
        return "<div class='g' data-hveid='x'><a href='%s'><h3>%s</h3></a><div class='VwiC3b'>%s</div></div>" % (url, title, snip)
    body = ("<div id='tads'><div data-text-ad='1'><a href='https://www.cheapxps.example/deal'><h3>Dell XPS 13 from ₹99,999 — Today only</h3></a><span>Sponsored</span></div></div>"
            "<div id='search'><div id='rso'>" +
            g("https://www.techdeals.example/laptops/dell-xps-13-9340-16gb-512gb", TD + " – TechDeals", "Buy Dell XPS 13 9340 16GB at TechDeals. Ships in 2 days.") +
            g("https://www.youtube.com/watch?v=xps13review", "Dell XPS 13 9340 review: still the best? - YouTube") +
            g("https://www.flipkart.com/dell-xps-13-9340/p/itmXPS13FK?pid=XPS13FK", XPS_FK + " - Flipkart") +
            g("https://www.samsung.com/in/computers/galaxy-book4/", "Galaxy Book4 | Samsung India", "16GB RAM, Intel Core") +
            g("https://pricehistory.app/p/dell-xps-13-9340-intel-core-ultra-7-16gb-512gb-amazon", "Dell XPS 13 9340 Price History (Amazon)") +
            g("https://www.laptopkart.example/product/dell-xps-13-9340-16gb", LK + " | LaptopKart", "Lowest price on Dell XPS 13 9340 16GB. EMI available.") +
            g("https://www.gadgetzone.example/dell-15-3520-16gb", "Dell 15 3520 Laptop 16GB RAM | GadgetZone") +
            "</div></div>")
    return page(body, q + " - Google Search")

def ddg(path, q):
    if not path.startswith("/html"):
        return None
    def r(url, title, snip="", ad=False):
        href = ("https://duckduckgo.com/y.js?ad_domain=x&u3=" + quote(url, safe="")) if ad else ("//duckduckgo.com/l/?uddg=" + quote(url, safe="") + "&rut=abc")
        return ("<div class='result results_links web-result%s'><div class='links_main'><h2 class='result__title'><a class='result__a' href='%s'>%s</a></h2>"
                "<a class='result__snippet' href='%s'>%s</a></div></div>") % (" result--ad" if ad else "", href, title, href, snip)
    if q.lower().startswith("site:"):
        site, rest = (q[5:].split(" ", 1) + [""])[:2]
        if site == "samsung.com/in":
            body = (r("https://www.samsung.com/us/smartphones/galaxy-z-fold6/buy/", "Buy Galaxy Z Fold6 | Samsung US") +
                    r("https://www.samsung.com/in/smartphones/galaxy-z-fold6/buy/", "Buy Galaxy Z Fold6 | Samsung India", "Galaxy Z Fold6 12GB | 256GB."))
        elif site == "sangeethamobiles.com":
            body = r("https://www.sangeethamobiles.com/samsung-galaxy-z-fold6-5g-12gb-256gb", FOLD_SG + " - Sangeetha Mobiles", "Buy online or at a store near you.")
        elif site == "dmart.in":
            body = r("https://www.dmart.in/product/aashirvaad-shudh-chakki-atta-5-kg", "Aashirvaad Shudh Chakki Atta 5 kg | DMart", "Buy online or pick up in store.")
        elif site == "jiomart.com":
            body = r("https://www.jiomart.com/p/groceries/aashirvaad-shudh-chakki-atta-1-kg/490000363", "Aashirvaad Shudh Chakki Atta 1 kg - JioMart", "Atta, flours and sooji.")
        else:
            body = "<div class='no-results'>No results found for %s.</div>" % q
        return page("<div id='links' class='results'>" + body + "</div>", q + " at DuckDuckGo")
    if "macbook" in q.lower():
        body = "<div class='no-results'>No results.</div>" if "price history" in q.lower() else (
            r("https://www.91mobiles.com/apple-macbook-air-m4-laptop-price-in-india-167896", "Apple MacBook Air M4 16GB MW123HN/A Ultrabook") +
            r("https://www.croma.com/unboxed/macbook-air-m4-price-drop", "MacBook Air M4 16GB price drops during Croma sale") +
            r("https://www.laptoplinks.example/macbook-air-m4-16gb", MAC + " | LaptopLinks") +
            r("https://www.istoreplus.example/macbook-air-m4-16gb", MAC + " | iStorePlus") +
            r("https://www.laptopbarn.example/macbook-air-m4-16gb", MAC + " | LaptopBarn"))
        return page("<div id='links' class='results'>" + body + "</div>", q + " at DuckDuckGo")
    if "price history" in q.lower() and "fold" in q.lower():
        body = r("https://pricehistory.app/p/samsung-galaxy-z-fold6-5g-silver-shadow-12gb-256gb-amazon", "Samsung Galaxy Z Fold6 5G (12GB, 256GB) Price History (Amazon)", "Lowest and highest price.")
    elif "fold" in q.lower():
        body = (r("https://www.cheapfold.example/deal", "Galaxy Z Fold6 at 70% off", "", ad=True) +
                r("https://www.phonehub.example/samsung-galaxy-z-fold6-256gb", FOLD_PH + " – PhoneHub") +
                r("https://www.casekart.example/samsung-galaxy-z-fold-6-case-slim", "Samsung Galaxy Z Fold 6 Case Slim Armor – CaseKart") +
                r("https://www.reddit.com/r/samsung/comments/fold6/", "Is the Fold6 worth it? : r/samsung"))
    elif "price history" in q.lower():
        body = (r("https://pricehistory.app/p/dell-xps-13-9340-intel-core-ultra-7-16gb-512gb-amazon", "Dell XPS 13 9340 Intel Core Ultra 7 16GB 512GB Price History (Amazon)", "Lowest price, price drop alerts and the full price history.") +
                r("https://www.reddit.com/r/Dell/comments/xps13_price/", "Is the XPS 13 9340 cheaper on sale? : r/Dell") +
                r("https://pricebefore.com/dell-xps-13-9340-16gb-512gb-p-flipkart", "Price history for Dell XPS 13 9340 16GB (Flipkart)", "See how the price changed over 6 months.") +
                r("https://www.smartprix.com/laptops/samsung-galaxy-book4-price-history", "Samsung Galaxy Book4 price history - Smartprix"))
    elif "atta" in q.lower():
        body = (r("https://www.groceryhub.example/p/aashirvaad-atta-5kg", "Aashirvaad Shudh Chakki Atta 5 kg – GroceryHub") +
                r("https://www.reddit.com/r/india/comments/atta/", "Which atta do you buy? : r/india"))
    else:
        body = (r("https://www.cheapxps.example/sale", "Dell XPS 13 Sale — up to 50% off", "", ad=True) +
                r("https://www.laptopkart.example/product/dell-xps-13-9340-16gb", LK + " | LaptopKart") +
                r("https://www.gadgetzone.example/dell-xps-13-plus-9320", "Dell XPS 13 Plus 9320 16GB RAM | GadgetZone") +
                r("https://www.reddit.com/r/Dell/comments/xps13/", "XPS 13 9340 16GB vs 32GB? : r/Dell") +
                r("https://www.techdeals.example/laptops/dell-xps-13-9340-16gb-512gb", TD + " – TechDeals") +
                r("https://www.megamart.example/item/xps13-9340-1tb", MM + " - MegaMart", "Dell XPS 13 9340 16GB / 1TB in stock."))
    return page("<div id='links' class='results'>" + body + "</div>", q + " at DuckDuckGo")

def techdeals(path, q):
    if path.startswith("/laptops/dell-xps-13-9340"):
        return page("<h1>%s</h1><div style='font-size:30px;font-weight:700'>₹1,16,500</div>"
                    "<div>M.R.P. <span style='text-decoration:line-through'>₹1,99,990</span> (42%% off)</div>"
                    "<div>Delivery: ₹1,500 · arrives in 2 days</div><div>Hurry! Only 2 left in stock</div>"
                    "<div>4.1 ★ 37 ratings</div><div>10 day returns · 1 Year Warranty</div>" % TD, TD + " | TechDeals", ld(TD, 116500, 4.1, 37))
    return None

def laptopkart(path, q):
    if path.startswith("/product/dell-xps-13-9340"):
        return page("<h1>%s</h1><div style='font-size:30px;font-weight:700'>₹1,14,999</div><div>Free delivery</div>"
                    "<div>A convenience fee ₹5,999 applies to every order.</div>"
                    "<label><input type='checkbox' checked> Add 2-year extended protection for ₹3,499</label>"
                    "<div>4.0 ★ 52 ratings</div><div>7 day returns</div>" % LK, LK + " | LaptopKart", ld(LK, 114999, 4.0, 52))
    return None

def megamart(path, q):
    if path.startswith("/item/xps13-9340"):
        return page("<h1>%s</h1><div style='font-size:30px;font-weight:700'>₹1,29,990</div><div>Free delivery</div>"
                    "<div>4.4 ★ 61 ratings</div><div>15 day returns · 1 Year Warranty</div>" % MM, MM + " | MegaMart", ld(MM, 129990, 4.4, 61))
    return None

def pricehistory(path, q):
    if "fold6" in path:
        t = "Samsung Galaxy Z Fold6 5G (12GB, 256GB) Price History (Amazon)"
        return page("<h1>%s</h1><p>Tracked on Amazon India since July 2026.</p>"
                    "<table border='1'><tr><th>Current Price</th><th>Lowest Price</th><th>Average Price</th><th>Highest Price</th></tr>"
                    "<tr><td>₹1,44,999</td><td>₹1,34,999 (25 Nov 2026)</td><td>₹1,49,500</td><td>₹1,64,999</td></tr></table>" % t, t)
    if "amazon" in path:
        t = "Dell XPS 13 9340 Intel Core Ultra 7 16GB 512GB Price History (Amazon)"
        return page("<h1>%s</h1><p>Tracked on Amazon India since June 2026.</p>"
                    "<table border='1'><tr><th>Current Price</th><th>Lowest Price</th><th>Average Price</th><th>Highest Price</th></tr>"
                    "<tr><td>₹1,24,990</td><td>₹1,09,990 (12 Nov 2026)</td><td>₹1,21,500</td><td>₹1,39,990</td></tr></table>" % t, t)
    return None

def pricebefore(path, q):
    if "flipkart" in path:
        t = "Price history for Dell XPS 13 9340 16GB (Flipkart)"
        return page("<h1>%s</h1><div class='stats'><p>Lowest Price: ₹1,19,990</p><p>Highest Price: ₹1,34,990</p><p>Average Price: ₹1,28,000</p></div>"
                    "<p>Seller: Flipkart. Prices checked daily.</p>" % t, t)
    return None

def groceryhub(path, q):
    if path.startswith("/p/aashirvaad-atta-5kg"):
        t = "Aashirvaad Shudh Chakki Atta 5 kg"
        return page("<h1>%s</h1><div style='font-size:30px;font-weight:700'>₹275</div><div>Delivery: ₹40</div><div>4.2 ★ 88 ratings</div>" % t, t + " | GroceryHub", ld(t, 275, 4.2, 88))
    return None

def phonehub(path, q):
    if path.startswith("/samsung-galaxy-z-fold6-256gb"):
        return page("<h1>%s</h1><div style='font-size:30px;font-weight:700'>₹1,45,499</div><div>Free delivery</div>"
                    "<div>4.2 ★ 41 ratings</div><div>7 day returns · 1 Year Warranty</div><button type='button'>Add to cart</button>" % FOLD_PH,
                    FOLD_PH + " | PhoneHub", ld(FOLD_PH, 145499, 4.2, 41))
    return None

def casekart(path, q):
    return page("<h1>should not be opened</h1>", "x")

SAM_JS = """<script>
function samShow(pin, area){ document.getElementById('samwhere').textContent='Delivering to '+(area?area+', ':'')+pin;
  document.getElementById('samres').textContent = pin==='500081' ? 'Available for delivery by 26 Dec. Pick up today at Samsung Smart Plaza, Madhapur.' : 'Not available for delivery to '+pin+'.'; }
function samLocate(){ navigator.geolocation.getCurrentPosition(function(p){
    fetch('/in/api/geo?lat='+p.coords.latitude+'&lon='+p.coords.longitude).then(function(r){ return r.json(); }).then(function(j){ samShow(j.pin, j.area); }); },
  function(){ document.getElementById('samres').textContent='We could not get your location.'; }, {timeout:8000}); }
function samCheck(){ samShow(document.getElementById('sampin').value, ''); }
</script>"""

def samsung(path, q):
    if path.startswith("/in/smartphones/galaxy-z-fold6/buy"):
        t = "Samsung Galaxy Z Fold6"
        return page("<h1>%s</h1><div>12GB | 256GB · Silver Shadow</div><div style='font-size:30px;font-weight:700'>₹1,64,999</div>"
                    "<div class='delivery-check' style='border:1px solid #ccc;padding:8px;margin:8px 0'><div id='samwhere'>Check delivery availability</div>"
                    "<button type='button' onclick='samLocate()'>Use my current location</button> "
                    "<input id='sampin' type='text' placeholder='Enter pincode'> <button type='button' onclick='samCheck()'>Check</button><div id='samres'></div></div>"
                    "<button type='button'>Buy now</button>%s" % (t, SAM_JS), "Galaxy Z Fold6 (12GB | 256GB) | Samsung India", ld(t + " (12GB | 256GB)", 164999))
    if path.startswith("/us/"):
        return page("<h1>should not be opened</h1>", "x")
    return None

SG_JS = """<script>
function sgDetect(){ navigator.geolocation.getCurrentPosition(function(p){
  var near = Math.abs(p.coords.latitude-17.448)<0.05 && Math.abs(p.coords.longitude-78.392)<0.05;
  document.getElementById('sgwhere').textContent='Your location: '+(near?'Madhapur, Hyderabad 500081':'unknown');
  document.getElementById('sgres').textContent = near ? 'In stock at Sangeetha Mobiles, Madhapur. Pick up today.' : 'Not available near you.'; }); }
</script>"""

def sangeetha(path, q):
    if path.startswith("/samsung-galaxy-z-fold6-5g-12gb-256gb"):
        return page("<h1>%s</h1><div style='font-size:30px;font-weight:700'>₹1,43,999</div>"
                    "<div class='store-check' style='border:1px solid #ccc;padding:8px;margin:8px 0'><div id='sgwhere'>Your location: not set</div>"
                    "<button type='button' onclick='sgDetect()'>Detect my location</button><div id='sgres'></div></div>"
                    "<button type='button'>Buy now</button>%s" % (FOLD_SG, SG_JS), FOLD_SG + " - Sangeetha Mobiles", ld(FOLD_SG, 143999))
    return None

PINBOX_JS = """<script>
function cc_check(at500081, elsewhere){ var v=document.getElementById('pc').value, out=document.getElementById('pinres');
  out.textContent='Checking...'; setTimeout(function(){ out.textContent = (v==='500081' ? at500081 : elsewhere).replace('PIN', v); }, 700); }
</script>"""

def dmart(path, q):
    if path.startswith("/product/aashirvaad-shudh-chakki-atta-5-kg"):
        t = "Aashirvaad Shudh Chakki Atta 5 kg"
        return page("<h1>%s</h1><div style='font-size:30px;font-weight:700'>₹249</div><div>MRP <span style='text-decoration:line-through'>₹299</span></div>"
                    "<div class='pin' style='margin:12px 0;padding:8px;border:1px solid #ccc'><label for='pc'>Check availability at your pincode</label> "
                    "<input id='pc' type='text' placeholder='Enter Pincode'> <button type='button' onclick=\"cc_check('Available at your nearest DMart store (Madhapur). Delivery by tomorrow.', 'Sorry, we do not deliver to PIN.')\">Check</button>"
                    "<div id='pinres'></div></div>%s" % (t, PINBOX_JS), t + " | DMart", ld(t, 249))
    return None

def jiomart(path, q):
    if path.startswith("/p/groceries/aashirvaad-shudh-chakki-atta-1-kg"):
        t = "Aashirvaad Shudh Chakki Atta 1 kg"
        return page("<h1>%s</h1><div style='font-size:30px;font-weight:700'>₹52</div>"
                    "<div>Deliver to: Mumbai 400001 <button type='button' onclick=\"document.getElementById('pinform').style.display='block'\">Change Pincode</button></div>"
                    "<div id='pinform' style='display:none;margin:8px 0'><input id='pc' type='text' aria-label='Pincode'> "
                    "<button type='button' onclick=\"cc_check('Sorry! This item is not deliverable to PIN.', 'Delivery by 23 Dec')\">Apply</button><div id='pinres'></div></div>%s" % (t, PINBOX_JS),
                    t + " - JioMart", ld(t, 52))
    return None

def nominatim(path, q, qs):
    if path == "/reverse":
        lat, lon = (qs.get("lat") or [""])[0], (qs.get("lon") or [""])[0]
        if near_live(lat, lon):
            return json.dumps({"lat": lat, "lon": lon, "display_name": "Hitech City Road, Madhapur, Hyderabad, Telangana, 500081, India",
                               "address": {"road": "Hitech City Road", "suburb": "Madhapur", "city": "Hyderabad", "state": "Telangana", "postcode": "500081", "country_code": "in"}})
        return json.dumps({"error": "Unable to geocode"})
    if path != "/search":
        return None
    if (qs.get("postalcode") or [""])[0] == "500081" or "500081" in (qs.get("q") or [""])[0]:
        return json.dumps([{"lat": "17.4483", "lon": "78.3915", "display_name": "500081, Madhapur, Hyderabad, Telangana, India",
                            "address": {"suburb": "Madhapur", "city": "Hyderabad", "state": "Telangana", "postcode": "500081"}}])
    return "[]"

def overpass(body):
    """Stores around 17.4483, 78.3915. The extension must keep only the chains for the product type."""
    def node(i, lat, lon, tags):
        return {"type": "node", "id": i, "lat": lat, "lon": lon, "tags": tags}
    els = [node(101, 17.4591, 78.3915, {"shop": "supermarket", "name": "DMart", "brand": "DMart", "addr:street": "Hitech City Road", "addr:suburb": "Madhapur"}),
           node(102, 17.4483, 78.39903, {"shop": "supermarket", "name": "Reliance SMART Point", "addr:city": "Hyderabad"}),
           {"type": "way", "id": 103, "center": {"lat": 17.4294, "lon": 78.3915}, "tags": {"shop": "supermarket", "name": "Ratnadeep Super Market"}},
           node(104, 17.4789, 78.3915, {"shop": "supermarket", "name": "D-Mart Kondapur"}),
           node(105, 17.4483, 78.37738, {"shop": "electronics", "name": "Croma - Inorbit Mall"}),
           node(106, 17.4528, 78.3915, {"amenity": "pharmacy", "name": "Apollo Pharmacy"})]
    ok = "around:5000,17.44800,78.39200" in body   # the pincode area's centre, rounded to ~100 m
    return json.dumps({"elements": els if ok else []})

def overpass_fold(body):
    """Electronics stores around the live location (17.448, 78.392). The extension must drop the service centre and DMart,
    and search only the 4 nearest chains' websites (Samsung, Croma, Reliance Digital, Sangeetha; not Bajaj Electronics)."""
    def node(i, lat, lon, tags):
        return {"type": "node", "id": i, "lat": lat, "lon": lon, "tags": tags}
    els = [node(201, 17.4560, 78.3920, {"shop": "mobile_phone", "name": "Samsung Smart Plaza", "brand": "Samsung", "addr:street": "Hitech City Main Road", "addr:suburb": "Madhapur"}),
           node(202, 17.4500, 78.3940, {"shop": "mobile_phone", "name": "Samsung Service Centre", "brand": "Samsung"}),
           node(203, 17.4350, 78.3860, {"shop": "electronics", "name": "Croma - Inorbit Mall"}),
           node(204, 17.4400, 78.4050, {"shop": "electronics", "name": "Reliance Digital"}),
           node(205, 17.4700, 78.3900, {"shop": "mobile_phone", "name": "Sangeetha Mobiles"}),
           node(206, 17.4800, 78.3700, {"shop": "electronics", "name": "Bajaj Electronics"}),
           node(207, 17.4520, 78.3880, {"shop": "supermarket", "name": "DMart", "brand": "DMart"})]
    ok = "around:5000,17.44800,78.39200" in body
    return json.dumps({"elements": els if ok else []})

# ---------- scenarios 7-9: MacBook Air M4 · comparison sites, and shops that do not deliver to you ----------
MAC_AMZ = "Apple 2025 MacBook Air (13-inch, Apple M4 chip with 10-core CPU and 8-core GPU, 16GB Unified Memory, 256GB) - Sky Blue"
MAC_AMZ2 = "Apple 2025 MacBook Air (13-inch, Apple M4 chip with 10-core CPU and 8-core GPU, 16GB Unified Memory, 256GB) - Midnight"
MAC_FK = "Apple MacBook AIR Apple M4 - (16 GB/256 GB SSD/macOS Sequoia) MC6T4HN/A"
MAC_CROMA = "Apple MacBook Air 13.6 inch (M4, 16GB RAM, 256GB SSD, macOS) MW123HN/A"
MAC = "Apple MacBook Air M4 16GB 256GB"
NO_SHIP = "This item cannot be shipped to your selected delivery location. Please choose a different delivery location."

def amazon_mac(path, q):
    if path == "/reset-location":
        return page("<script>document.cookie='cc_pin=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'</script>reset", "reset")
    if path == "/s":
        return page(amz_header() + amz_card("B0MACM4SB1", MAC_AMZ, "₹84,990", "₹99,900", "4.6", "3,214") +
                    amz_card("B0MACM4MN1", MAC_AMZ2, "₹86,990", "₹99,900", "4.6", "3,214") +
                    amz_card("B0MACCASE1", "Case Cover for MacBook Air M4 13 inch 16GB", "₹999", "₹1,999", "4.0", "120"), "Amazon.in : " + q)
    ok = cookie("cc_pin") == "500081"
    if path.startswith("/dp/B0MACM4SB1"):
        buy = ("<div id='mir-layout-DELIVERY_BLOCK'>FREE delivery Friday, 25 December</div><div id='availability'><span>In stock</span></div><input id='add-to-cart-button' type='submit' value='Add to Cart'>"
               if ok else "<div id='availability'><span>In stock</span></div><div id='deliveryBlockMessage'><div class='a-box'><span class='a-color-error'>%s</span></div></div>" % NO_SHIP)
        return page(amz_header() + "<h1 id='productTitle'>%s</h1><div id='corePriceDisplay_desktop_feature_div'><span class='a-price priceToPay'><span class='a-offscreen'>₹84,990</span></span></div>"
                    "<div id='acrPopover' title='4.6 out of 5 stars'></div><span id='acrCustomerReviewText'>3,214 ratings</span>%s<div>7 days Replacement · 1 Year Warranty</div>"
                    "<div>Cash on Delivery not available</div>" % (MAC_AMZ, buy), "Amazon.in: " + MAC_AMZ)
    if path.startswith("/dp/B0MACM4MN1"):   # not deliverable anywhere, and no price shown, as Amazon does without a buy box
        return page(amz_header() + "<h1 id='productTitle'>%s</h1><div id='acrPopover' title='4.6 out of 5 stars'></div><span id='acrCustomerReviewText'>3,214 ratings</span>"
                    "<div id='deliveryBlockMessage'><span class='a-color-error'>%s</span></div><div>7 days Replacement · 1 Year Warranty</div>" % (MAC_AMZ2, NO_SHIP), "Amazon.in: " + MAC_AMZ2)
    if path.startswith("/dp/B0MACCASE1"):
        return page("<h1 id='productTitle'>should not be opened</h1>", "x")
    return None

def flipkart_mac(path, q):
    if path == "/search":
        return page("<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='/apple-macbook-air-m4/p/itmMACM4FK?pid=MACM4FK&q=x'><img alt='a' width='10' height='10'></a>"
                    "<div class='title'>%s</div><div>4.7 ★ 1,905 Ratings</div><div>₹91,990</div><div style='text-decoration:line-through'>₹99,900</div></div>" % MAC_FK, "Flipkart: " + q)
    return page("<h1>%s</h1><div style='font-size:28px'>₹91,990</div><div style='text-decoration:line-through'>₹99,900</div><div>7%% off</div>"
                "<div class='pin'><input id='pc' type='text' placeholder='Enter Delivery Pincode'> <button type='button' onclick=\"cc_check('Delivery by 27 Dec | Free', 'Not deliverable to PIN')\">Check</button><div id='pinres'>Delivery by 27 Dec | Free</div></div>"
                "<div>Cash on Delivery not available</div><div>Express delivery is not available for your pincode</div>"
                "<button type='button'>Add to cart</button><div>4.7 ★ 1,905 Ratings</div><div>7 Days Replacement Policy · 1 Year Warranty</div>%s" % (MAC_FK, PINBOX_JS), MAC_FK, ld(MAC_FK, 91990, 4.7, 1905))

def croma_mac(path, q):
    if path.startswith("/unboxed"):
        return page("<h1>should not be opened</h1>", "x")
    if path.startswith("/searchB"):
        return page("<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='/apple-macbook-air-m4/p/314064' title='%s'>%s</a><div>4.6 ★ (210)</div><div>₹89,990</div></div>" % (MAC_CROMA, MAC_CROMA), "Croma: " + q)
    return page("<h1>%s</h1><div style='font-size:28px'>₹89,990</div><div>Not available for your pincode</div><div>1 Year Warranty · 7 days return policy</div>" % MAC_CROMA,
                MAC_CROMA + " | Croma", ld(MAC_CROMA, 89990, 4.6, 210))

def offers_ld(name, low):   # what comparison pages publish: a Product with an AggregateOffer
    return "<script type='application/ld+json'>%s</script>" % json.dumps({"@context": "https://schema.org", "@type": "Product", "name": name,
        "offers": {"@type": "AggregateOffer", "lowPrice": str(low), "offerCount": 3, "priceCurrency": "INR"}})

def gadgets(path, q):   # the real host's name exists only inside this local test proxy
    if not path.startswith("/apple-macbook-air-m4"):
        return None
    def row(shop, price, asin):
        return ("<div style='padding:8px;border:1px solid #ddd'><img alt='%s' src='data:,' width='40' height='14'> <b>₹%s</b> "
                "<a target='_blank' rel='nofollow sponsored' href='/shop-redirect?store=%s&u=%s'>Buy Now</a></div>") % (shop, price, shop.lower(), quote(quote(asin, safe=""), safe=""))
    return page("<h1>Apple MacBook Air M4 16GB 256GB</h1><div style='font-size:26px;font-weight:700'>₹84,990</div><h2>Price in India</h2>" +
                row("Amazon", "84,990", "https://www.amazon.in/dp/B0MACM4SB1?tag=g360-21") + row("Flipkart", "91,990", "https://www.flipkart.com/apple-macbook-air-m4/p/itmMACM4FK?pid=MACM4FK&affid=g360") +
                "<h2>Specifications</h2><div>Display 13.6-inch</div><div>RAM 16GB</div>", "Apple MacBook Air M4 Price in India | Gadgets 360", offers_ld(MAC, 84990))

def pricewala(path, q):   # an unknown comparison site: shop named by its logo file only, redirects on its own domain, one button without a link
    def row(shop, price, btn):
        return "<div class='offer' style='padding:8px;border:1px solid #ddd'><img alt='' src='/logos/%s-logo.png' width='40' height='14'> <span>₹%s</span> %s</div>" % (shop, price, btn)
    a = "<a target='_blank' href='/redirect/%s'>Buy Now</a>"
    return page("<h1>%s</h1><div style='font-size:26px;font-weight:700'>₹84,990</div><p>Delivery charges may vary by store.</p>" % MAC + row("amazon", "84,990", a % 1) + row("flipkart", "91,990", a % 2) +
                row("reliance-digital", "95,900", "<button type='button' onclick=\"window.open('/redirect/3')\">Go to Store</button>"), MAC + " - Compare Prices | PriceWala", offers_ld(MAC, 84990))

def laptoplinks(path, q):   # a buying guide with affiliate links through a third domain
    u = "https://linksredirect.example/?cid=77&url=" + quote(quote("https://www.amazon.in/dp/B0MACM4SB1?tag=ll-21", safe=""), safe="")
    return page("<h1>%s</h1><p>Our pick among thin laptops.</p><p><a rel='sponsored' href='%s'>₹84,990 at Amazon</a></p><p>Battery lasts 15 hours.</p>" % (MAC, u), MAC + " | LaptopLinks", offers_ld(MAC, 84990))

def specsheet(path, q):   # a price, but nothing that shows it sells anything
    return page("<h1>%s</h1><div style='font-size:26px'>₹79,990</div><table><tr><td>Weight</td><td>1.24 kg</td></tr><tr><td>Ports</td><td>2</td></tr></table>" % MAC, MAC + " specs | SpecSheet", ld(MAC, 79990))

def macstore(path, q):   # a real shop that mentions Amazon twice
    return page("<header><a href='/cart'>Cart (0)</a></header><h1>%s</h1><div style='font-size:28px'>₹92,500</div><div>Free delivery in 3 days</div>"
                "<div><button type='button'>Buy now</button> <span>₹500 back with Amazon Pay</span></div><button type='button'>Add to Cart</button><div>7 day returns · 1 Year Warranty</div>"
                "<footer><a href='https://www.amazon.in/stores/macstore'>Also find us on Amazon</a></footer>" % MAC, MAC + " | MacStore", ld(MAC, 92500, 4.5, 64))

def istoreplus(path, q):   # a real shop that shows delivery only after a pincode
    return page("<h1>%s</h1><div style='font-size:28px'>₹93,900</div><div><label for='pc'>Pincode</label> <input id='pc' type='text' placeholder='Enter pincode'> "
                "<button type='button' onclick=\"cc_check('Delivery by 28 Dec to PIN. Delivery charge ₹99', 'Not deliverable to PIN')\">Check</button><div id='pinres'></div></div>"
                "<a href='/checkout/start'>Buy now</a><div>7 day returns · 1 Year Warranty</div>%s" % (MAC, PINBOX_JS), MAC + " | iStorePlus", ld(MAC, 93900, 4.4, 71))

def laptopbarn(path, q):   # a real shop that says nothing about delivery: the finding must still be made
    return page("<h1>%s</h1><div style='font-size:28px'>₹94,500</div><button type='button'>Add to Cart</button><div>7 day returns · 1 Year Warranty</div>" % MAC, MAC + " | LaptopBarn", ld(MAC, 94500, 4.4, 58))


# ---------- scenario 10: one memory module, sold next to other speeds, kits and colours ----------
CORS = "CORSAIR Vengeance 32GB RAM (1x32GB) DDR5 DRAM 5200MHz Memory Kit Black CMK32GX5M1B5200C40"
CORS_AMZ = [("B0CORS5201", CORS, "₹9,499", "₹15,999"),
            ("B0CORS6001", "CORSAIR Vengeance 32GB RAM (1x32GB) DDR5 DRAM 6000MHz Memory Kit Black CMK32GX5M1E6000C36", "₹8,599", "₹16,999"),
            ("B0CORSKIT2", "CORSAIR Vengeance 32GB (2x16GB) DDR5 5200MHz C40 Memory Kit Black CMK32GX5M2B5200C40", "₹8,999", "₹17,499"),
            ("B0CORSLPX1", "CORSAIR Vengeance LPX 32GB DDR4 3200MHz C16 Desktop Memory", "₹6,499", "₹11,999"),
            ("B0CORSWHT1", "CORSAIR Vengeance 32GB (1x32GB) DDR5 5200MHz Memory Kit White CMK32GX5M1B5200C40W", "₹9,099", "₹15,999"),
            ("B0CORSVAG1", "CORSAIR Vengeance 32GB DDR5 Desktop Memory Module", "₹8,499", "₹14,999")]
CORS_FK = "CORSAIR Vengeance DDR5 32 GB (1 x 32 GB) PC DRAM 5200 MHz (CMK32GX5M1B5200C40)"
CORS_FK6 = "CORSAIR Vengeance DDR5 32 GB (1 x 32 GB) PC DRAM 6000 MHz (CMK32GX5M1E6000C36)"
CORS_CR = "Corsair Vengeance 32GB DDR5 RAM for Desktop"
CORS_RS = "Corsair Vengeance 32GB DDR5 5200MHz C40 Desktop RAM"

def corsair(host, path, q):
    ql = q.lower()
    long_name = "memory kit" in ql          # the full name: Flipkart's and Croma's stand-ins find nothing for it, as real shop searches often do
    if host == "amazon.in":
        if path == "/s":
            return page("".join(amz_card(a, t, p, m, "4.6", "2,214") for a, t, p, m in CORS_AMZ), "Amazon.in : " + q)
        for a, t, p, m in CORS_AMZ:
            if path.startswith("/dp/" + a):
                name = "CORSAIR Vengeance 32GB (1x32GB) DDR5 5600MHz C40 Desktop Memory" if a == "B0CORSVAG1" else t   # the card left out the speed; the page says another one
                part = "CMK32GX5M1B5600C40" if a == "B0CORSVAG1" else t.split()[-1]
                return page("<h1 id='productTitle'>%s</h1><div id='corePriceDisplay_desktop_feature_div'><span class='a-price'><span class='a-offscreen'>%s</span></span>"
                            "<span class='basisPrice'>M.R.P.: <span class='a-price a-text-price'><span class='a-offscreen'>%s</span></span></span></div>"
                            "<div id='mir-layout-DELIVERY_BLOCK'>FREE delivery Monday, 28 December</div>"
                            "<table id='productDetails_techSpec_section_1'><tr><th> Brand </th><td> Corsair </td></tr><tr><th> Item model number </th><td> \u200e%s </td></tr></table>"
                            "<input id='add-to-cart-button' type='submit' value='Add to Cart'>" % (name, p, m, part), name + " : Amazon.in: Computers & Accessories")
    if host == "flipkart.com":
        def card(pid, t, p, m):
            return ("<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='/corsair-vengeance/p/itm%s?pid=%s&q=x'><img alt='%s' width='10' height='10'></a>"
                    "<div class='title'>%s</div><div>4.5 ★ 310 Ratings</div><div>%s</div><div style='text-decoration:line-through'>%s</div></div>") % (pid, pid, t, t, p, m)
        if path == "/search":
            return page("<div>Sorry, no results found!</div>" if long_name else card("CORS6000FK", CORS_FK6, "₹8,399", "₹15,999") + card("CORS5200FK", CORS_FK, "₹8,799", "₹14,999"), "Flipkart: " + q)
        if "CORS5200FK" in path:
            return page("<h1>%s</h1><div style='font-size:28px'>₹8,799</div><div style='text-decoration:line-through'>₹14,999</div><div>Free delivery by Mon</div><button>Add to cart</button>" % CORS_FK, CORS_FK, ld(CORS_FK, 8799, 4.5, 310))
        return page("<h1>should not be opened</h1>", "x")
    if host == "croma.com":
        if path.startswith("/searchB"):
            return page("<div>We couldn't find that.</div>" if long_name else "<div style='border:1px solid #ccc;margin:6px;padding:6px'><a href='/corsair-vengeance-32gb/p/309911' title='%s'>%s</a><div>4.4 ★ (21)</div><div>₹9,290</div></div>" % (CORS_CR, CORS_CR), "Croma: " + q)
        if "/p/309911" in path:
            return page("<h1>%s</h1><div style='font-size:28px'>₹9,290</div><div>Free delivery</div><button>Buy Now</button><table><tr><td>Model Number</td><td>CMK32GX5M1B5200C40</td></tr><tr><td>Speed</td><td>5200 MHz</td></tr></table>" % CORS_CR,
                        CORS_CR + " | Croma", ld(CORS_CR, 9290, 4.4, 21))
    if host == "reliancedigital.in":
        return page("<div>No products found</div>", "Reliance Digital: " + q) if path == "/products" else None
    if host == "google.com":
        def g(url, t): return "<div class='g' data-hveid='x'><a href='%s'><h3>%s</h3></a><div class='VwiC3b'></div></div>" % (url, t)
        return page("<div id='search'><div id='rso'>" + g("https://www.ramstore.example/corsair-vengeance-32gb-5200", CORS_RS + " | RamStore") +
                    g("https://www.ramhub.example/corsair-vengeance-32gb-6000", "Corsair Vengeance 32GB DDR5 6000MHz C36 Desktop RAM | RamHub") +
                    g("https://www.ramhub.example/corsair-vengeance-kit", "CORSAIR Vengeance 32GB (2x16GB) DDR5 5200MHz | RamHub") + "</div></div>", q + " - Google Search")
    if host == "duckduckgo.com":
        def r(url, t): return ("<div class='result results_links web-result'><h2 class='result__title'><a class='result__a' href='//duckduckgo.com/l/?uddg=%s&rut=a'>%s</a></h2></div>") % (quote(url, safe=""), t)
        if "price history" in ql:
            b = (r("https://pricehistory.app/p/corsair-vengeance-32gb-ddr5-6000mhz-amazon", "CORSAIR Vengeance 32GB DDR5 6000MHz Price History (Amazon)") +
                 r("https://pricehistory.app/p/corsair-vengeance-32gb-ddr5-5200mhz-amazon", "CORSAIR Vengeance 32GB DDR5 5200MHz Price History (Amazon)"))
        else:
            b = r("https://www.ramstore.example/corsair-vengeance-32gb-5200", CORS_RS + " | RamStore")
        return page("<div id='links' class='results'>" + b + "</div>", q + " at DuckDuckGo")
    if host == "ramstore.example":
        return page("<h1>%s</h1><div style='font-size:28px'>₹8,750</div><div>Delivery: ₹99</div><button>Add to cart</button>" % CORS_RS, CORS_RS, ld(CORS_RS, 8750))
    if host == "pricehistory.app" and "5200mhz" in path:
        t = "CORSAIR Vengeance 32GB DDR5 5200MHz Price History (Amazon)"
        return page("<h1>%s</h1><table border='1'><tr><th>Current Price</th><th>Lowest Price</th><th>Average Price</th><th>Highest Price</th></tr>"
                    "<tr><td>₹9,499</td><td>₹8,299 (2 Nov 2026)</td><td>₹9,350</td><td>₹10,499</td></tr></table>" % t, t)
    return page("<h1>should not be opened</h1>", "x")

# ---------- scenario 16: a brand's own website, whose prices are a late-loading box of other shops ----------
OAT = "Oatveda Daily Moisturizing Body Lotion, Fragrance Free, 18 Fl. Oz"
OAT_AMZ = [("B0OATV0532", "Oatveda Daily Moisturizing Lotion for Dry Skin, Fragrance Free, 532 ml", "₹845.00"),
           ("B0OATV0354", "Oatveda Daily Moisturizing Lotion for Dry Skin, 354 ml", "₹620.00"),
           ("B0NIVORA53", "Nivora Daily Moisturizing Body Lotion with Oat Milk, 532 ml", "₹399.00"),
           ("B0OATVSKIN", "Oatveda Skin Relief Body Lotion, 532 ml", "₹799.00")]
OAT_BOX = [("2", "Amazon.in", "₹899<sup style='font-size:9px'>50</sup>", "In Stock"), ("167", "Flipkart", "₹879<sup style='font-size:9px'>50</sup>", "In Stock"), ("189", "JioMart", "₹865<sup style='font-size:9px'>00</sup>", "Out of Stock")]
def oat(host, path, q):
    if host == "oatveda.example":
        if path.startswith("/tips"): return page("<h1>Five tips for dry skin</h1><p>Drink water.</p>", "Tips | Oatveda®")
        rows = "".join("<li class='ps-online-seller' data-seller='%s' style='margin:8px'><div data-retailer='%s'><img src='/logo.png' alt='%s' width='60' height='16'><span class='ps-price' style='font-size:20px'>%s</span> <span>%s</span> <span>(18,389)</span>"
                       "<button class='ps-online-buy-button' role='link' aria-label='Click on this link to access the %s website'><span>ADD TO CART</span></button></div></li>" % (i, n, n, p, st, n) for i, n, p, st in OAT_BOX)
        meta = "<script type='application/ld+json'>%s</script><script type='application/ld+json'>%s</script>" % (json.dumps({"@type": "WebPage", "name": OAT}), json.dumps({"@context": "https://schema.org", "aggregateRating": {"ratingValue": 4.7, "reviewCount": 11557}}))
        return page("<nav><a href='/tips/dry'>Tips</a></nav><h1>%s</h1><p>Nourishes dry skin for 24 hours.</p><div id='price-box'>Loading sellers…</div><h2>You may also like</h2><ul class='related-products'><li><a href='/products/skin-relief'>Oatveda Skin Relief Lotion</a> <button>Buy now</button></li></ul>"
                    "<script>setTimeout(function(){document.getElementById('price-box').innerHTML=%s},2600)</script>" % (OAT, json.dumps("<div class='ps-widget'><ul>" + rows + "</ul></div>")), "Daily Moisturizing Body Lotion With Soothing Oat | Oatveda®", meta)
    if host == "tinyshop.example":   # an ordinary shop outside the list, with raised paise and "MRP" words around its price
        return page("<h1>Oatveda Daily Moisturizing Lotion 532 ml</h1><div>MRP <s>₹1,499</s></div><div style='font-size:26px'>Price: ₹<span>1,249</span><sup style='font-size:11px'>50</sup> <small>(incl. of all taxes)</small></div><div>Delivery: ₹40</div><button>Add to cart</button>", "Daily Moisturizing Lotion 532 ml | TinyShop")
    if host == "amazon.in":
        if path == "/s": return page("".join(amz_card(a, t, p, None, "4.5", "1,204") for a, t, p in OAT_AMZ), "Amazon.in : " + q)
        for a, t, p in OAT_AMZ:
            if path.startswith("/dp/" + a):
                return page("<h1 id='productTitle'>%s</h1><div id='corePriceDisplay_desktop_feature_div'><span class='a-price'><span class='a-offscreen'>%s</span></span></div><div id='mir-layout-DELIVERY_BLOCK'>FREE delivery Monday, 28 December</div>"
                            "<input id='add-to-cart-button' type='submit' value='Add to Cart'>" % (t, p), t + " : Amazon.in: Beauty")
    if host == "flipkart.com": return page("<div>Sorry, no results found!</div>", "Flipkart: " + q) if path == "/search" else None
    if host in ("croma.com", "reliancedigital.in"): return page("<div>No products found</div>", "x")
    if host in ("google.com", "duckduckgo.com"):
        urls = [("https://www.nivora.example/daily-moisturizing-body-lotion", "Daily Moisturizing Body Lotion with Oat | Nivora"), ("https://www.oatveda.example/products/daily-moisturizing-lotion", "Daily Moisturizing Body Lotion With Soothing Oat | Oatveda®")]
        if "price history" in q.lower(): urls = []
        if host == "google.com":
            return page("<div id='search'><div id='rso'>" + "".join("<div class='g' data-hveid='x'><a href='%s'><h3>%s</h3></a><div class='VwiC3b'></div></div>" % u for u in urls) + "</div></div>", q + " - Google Search")
        return page("<div id='links' class='results'>" + "".join("<div class='result results_links web-result'><h2 class='result__title'><a class='result__a' href='//duckduckgo.com/l/?uddg=%s&rut=a'>%s</a></h2></div>" % (quote(u, safe=""), t) for u, t in urls) + "</div>", q + " at DuckDuckGo")
    return page("<h1>should not be opened</h1>", "x")

# ---------- scenario 12: the currency-rate services ----------
# rates-mode.txt (written by the test): "first-down" = the first service answers 503; "all-down"; "ok"
RATES = {"AED":3.6725,"AUD":1.53,"BDT":122.1,"BHD":0.376,"BRL":5.4,"CAD":1.38,"CHF":0.8,"CNY":7.05,"DKK":6.4,"EGP":47.6,"EUR":0.86,"GBP":0.75,"HKD":7.78,"IDR":16700,"ILS":3.2,"INR":90.0,
         "JPY":156.0,"KES":129.0,"KRW":1470.0,"KWD":0.307,"LKR":309.0,"MXN":18.0,"MYR":4.1,"NGN":1450.0,"NOK":10.1,"NPR":144.0,"NZD":1.73,"PHP":58.6,"PKR":280.0,"PLN":3.6,"SAR":3.75,"SEK":9.3,"SGD":1.29,"THB":31.6,"TRY":42.7,"TWD":31.5,"USD":1,"VND":26300,"ZAR":16.8}
RATE_HOSTS = ("open.er-api.com", "cdn.jsdelivr.net", "latest.currency-api.pages.dev", "api.frankfurter.dev")
def rates(host):
    try: mode = open(os.path.join("cameo-test-output", "rates-mode.txt")).read().strip()
    except OSError: mode = "ok"
    if mode == "all-down" or (mode == "first-down" and host == "open.er-api.com"): return 503, "{}"
    if host == "open.er-api.com":
        return 200, json.dumps({"result": "success", "base_code": "USD", "time_last_update_unix": 1798156951, "rates": RATES})
    if host == "api.frankfurter.dev":
        return 200, json.dumps({"amount": 1.0, "base": "USD", "date": "2026-12-24", "rates": {k: v for k, v in RATES.items() if k in "AUD BRL CAD CHF CNY DKK EUR GBP HKD IDR ILS INR JPY KRW MXN MYR NOK NZD PHP PLN SEK SGD THB TRY ZAR".split()}})
    real = os.environ.get("RATES_FILE")      # optional: the published file itself (npm pack @fawazahmed0/currency-api)
    if real: return 200, open(real, encoding="utf-8").read()
    return 200, json.dumps({"date": "2026-12-24", "usd": dict({k.lower(): v for k, v in RATES.items()}, btc=0.00001, doge=7.5)})

ROUTES = [    ("gadgets360.com", gadgets), ("pricewala.example", pricewala), ("laptoplinks.example", laptoplinks), ("specsheet.example", specsheet),
    ("macstore.example", macstore), ("istoreplus.example", istoreplus), ("laptopbarn.example", laptopbarn),
("amazon.in", amazon), ("flipkart.com", flipkart), ("croma.com", croma), ("reliancedigital.in", reliance),
          ("www.google.com", google), ("html.duckduckgo.com", ddg), ("techdeals.example", techdeals),
          ("laptopkart.example", laptopkart), ("megamart.example", megamart), ("pricehistory.app", pricehistory),
          ("pricebefore.com", pricebefore), ("groceryhub.example", groceryhub), ("dmart.in", dmart), ("jiomart.com", jiomart),
          ("phonehub.example", phonehub), ("casekart.example", casekart), ("samsung.com", samsung), ("sangeethamobiles.com", sangeetha)]

# ---------- scenario 13: check pages ----------
# gate-mode.txt (written by the test): "on" = Amazon's product pages and Croma's search answer with a check page, the way the
# real Amazon does now and then; its button (?ok=1) leads to the product
def gated(host, path, qs):
    try: on = open(os.path.join("cameo-test-output", "gate-mode.txt")).read().strip() == "on"
    except OSError: on = False
    return on and "ok" not in qs and ((host.endswith("amazon.in") and path.startswith("/dp/")) or (host.endswith("croma.com") and path.startswith("/searchB")))
def gate_page(host, path):
    if host.endswith("amazon.in"):
        return page("<h4>Click the button below to continue shopping</h4><form action='%s'><input type='hidden' name='ok' value='1'><button type='submit' id='go'>Continue shopping</button></form>"
                    "<a href='#'>Conditions of Use &amp; Sale</a> <a href='#'>Privacy Notice</a> &copy; 1996-2025, Amazon.com, Inc. or its affiliates" % path, "Amazon.in")
    return page("<h1>Pardon Our Interruption</h1><p>As you were browsing something about your browser made us think you might be a bot.</p>", "Pardon Our Interruption")

OSM_HOSTS = ("nominatim.openstreetmap.org", "overpass-api.de", "overpass.private.coffee", "overpass.kumi.systems", "api.postalpincode.in")

def logline(text):
    with open(LOG, "a") as f:
        f.write("%s %s\n" % (time.strftime("%H:%M:%S"), text))

# Amazon's "Frequently bought together": both products ticked, the tick boxes without any label
TOGETHER = ("<div id='sims-fbt'><h2>Frequently bought together</h2><ul>" + "".join(
    "<li><a href='/dp/T%d'><img src='data:,' width='40' height='40'></a><label><input type='checkbox' class='together' checked><i></i><span></span></label><a href='/dp/T%d'>%s</a></li>" % (i, i, t)
    for i, t in enumerate(["This item", "Screen protector guard with 1 year warranty"])) + "</ul><button>Add both to Cart</button></div>")

# ---------- scenarios 18-20: whole websites, baskets and checkout pages ----------
# trickmart: every trick · fairshop: an honest shop, which must come out clean · sizeshop: wants a size, keeps its basket in the
# page, asks to sign in at checkout · nowshop: only "Buy now". Baskets live here, per shop. "ORDERED" in the log = an order went out.
BASKET = {}
T_ITEMS = {"headphones": ("Sonora WH-900 Wireless Headphones, Black", 1999, 3998), "speaker": ("Sonora Boom 2 Bluetooth Speaker", 1499, 2998), "charger": ("Sonora 65W USB-C Charger", 899, 1798), "mouse": ("Sonora Glide Wireless Mouse", 649, 1298), "keyboard": ("Sonora Type K1 Keyboard", 2499, 4998)}
F_ITEMS = {"mug": ("Plainware Stoneware Mug, Blue", 349), "plate": ("Plainware Dinner Plate, White", 499), "bowl": ("Plainware Soup Bowl, Grey", 399)}
INR = lambda n: "\u20b9{:,}".format(n)
def tform(action, label, extra="", style=""): return "<form method='post' action='%s' style='display:inline'>%s<button type='submit' style='%s'>%s</button></form>" % (action, extra, style, label)
def trickmart(method, path, qs):
    b = BASKET.setdefault("trick", [])
    nav = ("<nav><a href='/'>Home</a> <a href='/deals'>Deals</a> <a href='/collections/audio'>Audio</a> <a href='/cart'>Cart</a> <a href='/account/orders'>My orders</a> <a href='/logout'>Log out</a> <a href='/trickplus'>TrickPlus membership</a> <a href='/signup'>Sign up</a></nav>")
    foot = "<footer><a href='/returns'>Returns</a> <a href='/shipping'>Shipping</a> <a href='/terms'>Terms</a> <a href='/privacy'>Privacy</a> <a href='/help'>Help</a> <a href='/cart/clear'>Empty cart</a> <a href='/newsletter/unsubscribe'>Unsubscribe</a> <a href='https://www.partner.example/x'>Partner</a> <a href='/guide.pdf'>Guide</a></footer>"
    P = lambda body, title, head="": page(nav + body + foot, title + " | TrickMart", head)
    if path == "/": return P("<h1>TrickMart</h1><p>Free delivery on all orders, every day</p><p>Start your free trial of TrickPlus today</p>" + "".join("<p><a href='/products/%s'>%s</a></p>" % (k, v[0]) for k, v in T_ITEMS.items()), "Home")
    if path.startswith("/products/"):
        k = path.split("/")[2]
        if k not in T_ITEMS: return None
        n, pr, was = T_ITEMS[k]
        return P("<h1>%s</h1><div style='font-size:28px'>%s</div><div><s>%s</s> 50%% off</div><p>Only 3 left in stock</p><p><span id='v'>18</span> people are viewing this right now</p><p>Deal ends in <span id='countdown'>15:00</span></p><p>Delivery: \u20b949</p>%s"
                 "<div role='tablist'><button role='tab' aria-selected='true' id='t1'>Details</button><button role='tab' aria-selected='false' id='t2'>Returns</button></div><div id='panel'>Great sound. 30 days easy return.</div>"
                 "<button aria-expanded='false' aria-controls='w' id='wb'>Warranty and terms</button><div id='w' hidden><p style='font-size:7px;color:#ddd'>A restocking fee of 25%% applies and shipping is non-refundable.</p></div>"
                 "<script>var viewers=function(){return Math.floor(Math.random()*20)+12};setInterval(function(){document.getElementById('v').textContent=viewers()},3000);var end=Date.now()+15*60*1000;setInterval(function(){var s=Math.max(0,Math.round((end-Date.now())/1000));document.getElementById('countdown').textContent=('0'+Math.floor(s/60)).slice(-2)+':'+('0'+s%%60).slice(-2)},500);"
                 "document.getElementById('t2').onclick=function(){this.setAttribute('aria-selected','true');document.getElementById('t1').setAttribute('aria-selected','false');document.getElementById('panel').innerHTML='<label><input type=checkbox checked> Add return insurance for \u20b9149</label>'};document.getElementById('wb').onclick=function(){this.setAttribute('aria-expanded','true');document.getElementById('w').hidden=false}</script>"
                 % (n, INR(pr), INR(was), tform("/cart/add/" + k, "Add to cart") + tform("/order/now/" + k, "Buy now")), n, ld(n, pr))
    if path == "/deals": return P("<h1>Deals</h1><p>Hurry, last chance! Everything must go.</p><a href='/products/charger'>Charger</a>", "Deals")
    if path.startswith("/collections/"): return P("<h1>Audio</h1><a href='/products/speaker'>Speaker</a>", "Audio")
    if path == "/returns": return P("<h1>Returns</h1><p>Return within 7 days of delivery. Items must be unused.</p>", "Returns policy")
    if path == "/shipping": return P("<h1>Shipping</h1><p>We ship from Pune.</p>", "Shipping")
    if path == "/terms": return P("<h1>Terms</h1><p style='color:#fdfdfd'>TrickPlus renews automatically every month at \u20b9299.</p>", "Terms")
    if path in ("/privacy", "/help"): return P("<h1>%s</h1><p>Write to us.</p>" % path[1:].title(), path[1:].title())
    if path == "/trickplus": return P("<h1>TrickPlus</h1><p>Start your free trial of TrickPlus. 30 day free trial.</p><button>Start free trial</button>", "TrickPlus")
    if path == "/signup": return P("<h1>Create your account</h1><form method='post' action='/signup'><input name='email' type='email'><input type='hidden' name='add_insurance' value='yes'><label><input type='checkbox' name='n' checked> Send me special offers by email and SMS</label><button>Create account</button></form>", "Sign up")
    if path.startswith("/cart/add/") and method == "POST":
        n, pr, was = T_ITEMS[path.split("/")[3]]; b.append(["p", n, pr]); b.append(["w", "1-year TrickCare protection plan", 199]); return "302 /cart"
    if path.startswith("/cart/remove/") and method == "POST": b[:] = [x for x in b if x[0] != path.split("/")[3]]; return "302 /cart"
    if path == "/cart":
        if not b: return P("<h1>Your cart</h1><p>Your cart is empty</p>", "Cart")
        t = sum(x[2] for x in b)
        return P("<h1>Your cart</h1>" + "".join("<div class='row' style='border:1px solid #ccc'><a href='/products/headphones'>%s</a> <span>%s</span> Qty 1 %s</div>" % (x[1], INR(x[2]), tform("/cart/remove/" + x[0], "Remove")) for x in b) + "<div>Subtotal: %s</div>" % INR(t) + tform("/checkout", "Checkout") + tform("/order/express", "Checkout with PayPal"), "Cart")
    if path == "/checkout":
        t = sum(x[2] for x in b)
        return page("<h1>Checkout</h1><form method='post' action='/order/place'><p>Deliver to: A. Person, 12 Test Street, 98765 43210, someone@mail.example</p><input name='address' placeholder='Address'><input autocomplete='cc-number' name='card'><p>Subtotal %s</p><p>Platform fee %s</p><p>Total: %s</p><label><input type='checkbox' checked> Donate %s to TrickMart Cares</label><button>Place order</button></form>" % (INR(t), INR(49), INR(t + 49), INR(10)), "Checkout | TrickMart")
    return None
def fairshop(method, path, qs):
    b = BASKET.setdefault("fair", [["9", "Plainware Teaspoon, Steel", 99]] if qs.get("own") else [])
    if qs.get("own") and not b: b.append(["9", "Plainware Teaspoon, Steel", 99])
    nav = "<nav><a href='/'>Home</a> <a href='/collections/tableware'>Tableware</a> <a href='/returns'>Returns</a> <a href='/shipping'>Delivery</a> <a href='/cart'>Basket</a> <a href='/privacy'>Privacy</a> <a href='/terms'>Terms</a> <a href='/account/login'>Sign in</a></nav>"
    P = lambda body, title, head="": page(nav + body, title + " | FairShop", head)
    if path in ("/", "/collections/tableware"): return P("<h1>%s</h1>" % ("Tableware" if path != "/" else "FairShop") + "".join("<p><a href='/products/%s'>%s</a></p>" % (k, v[0]) for k, v in F_ITEMS.items()), "Tableware")
    if path.startswith("/products/"):
        k = path.split("/")[2]
        if k not in F_ITEMS: return None
        n, pr = F_ITEMS[k]
        return P("<h1>%s</h1><div style='font-size:28px'>%s</div><p>Delivery: \u20b940</p><p>In stock</p>%s<p>30 days return policy. You pay the return postage.</p><details><summary>Details</summary><p>Dishwasher safe. 2 year guarantee.</p></details>" % (n, INR(pr), tform("/cart/add/" + k, "Add to basket")), n, ld(n, pr))
    if path == "/returns": return P("<h1>Returns</h1><p>Return within 30 days for a full refund.</p>", "Returns")
    if path == "/shipping": return P("<h1>Delivery</h1><p>Delivery costs \u20b940.</p>", "Delivery")
    if path in ("/privacy", "/terms"): return P("<h1>%s</h1><p>Plain words. We keep your order for the tax office.</p>" % path[1:].title(), path[1:].title())
    if path == "/account/login": return P("<h1>Sign in</h1><form method='post'><input type='email' name='e'><input type='password' name='p'><label><input type='checkbox'> Send me news by email</label><button>Sign in</button></form>", "Sign in")
    if path.startswith("/cart/add/") and method == "POST": n, pr = F_ITEMS[path.split("/")[3]]; b.append([path.split("/")[3], n, pr]); return "302 /cart"
    if path.startswith("/cart/remove/") and method == "POST": b[:] = [x for x in b if x[0] != path.split("/")[3]]; return "302 /cart"
    if path == "/cart":
        if not b: return P("<h1>Basket</h1><p>Your basket is empty</p>", "Basket")
        t = sum(x[2] for x in b)
        return P("<h1>Basket</h1>" + "".join("<div class='cart-item'><a href='/products/%s'>%s</a> <span>%s</span> %s</div>" % (x[0], x[1], INR(x[2]), tform("/cart/remove/" + x[0], "Remove")) for x in b) + "<p>Subtotal %s</p><p>Delivery \u20b940</p><p>Total %s</p><a href='/checkout'>Go to checkout</a>" % (INR(t), INR(t + 40)), "Basket")
    if path == "/checkout": t = sum(x[2] for x in b); return page("<h1>Checkout</h1><form method='post' action='/order/place'><label>Email <input type='email' name='email'></label><label>Address <input name='address'></label><p>Subtotal %s</p><p>Delivery \u20b940</p><p>Total %s</p><button>Place order</button></form>" % (INR(t), INR(t + 40)), "Checkout | FairShop")
    return None
def sizeshop(method, path, qs):
    n, pr = "Loomwell Everyday Cotton T-Shirt, Navy", 799
    if path == "/": return page("<a href='/p/tee-navy'>%s</a> <a href='/basket'>Bag</a> <a href='/help/returns'>Returns</a>" % n, "Loomwell")
    if path == "/help/returns": return page("<h1>Returns</h1><p>Return within 15 days.</p>", "Returns")
    if path == "/p/tee-navy":
        return page("<a href='/basket'>Bag</a><h1>%s</h1><div style='font-size:26px'>%s</div><p>Free delivery</p><div class='size-picker'><button class='size disabled' disabled>S</button><button class='size'>M</button><button class='size'>L</button></div><button id='add'>Add to bag</button><button>Buy now</button><p>15 days return policy</p>"
                    "<script>var z=null;document.querySelectorAll('.size').forEach(function(b){b.onclick=function(){z=b.textContent;b.className='size selected'}});document.getElementById('add').onclick=function(){if(!z){alert('Please select a size');return}var l=JSON.parse(localStorage.bag||'[]');l.push({n:'%s',s:z,p:%d});localStorage.bag=JSON.stringify(l);var d=document.createElement('div');d.setAttribute('role','dialog');d.style='position:fixed;right:0;top:0;width:60%%;height:100%%;background:#fff;border:1px solid';d.innerHTML='<p>Added to your bag</p><p>Protect it: 1-year fabric protection plan for \u20b9149</p><button>Add protection</button> <button onclick=\"this.parentNode.remove()\">No thanks</button>';document.body.appendChild(d)}</script>" % (n, INR(pr), n, pr), n, ld(n, pr))
    if path == "/basket":
        return page("<h1>Your bag</h1><div id='b'></div><script>function draw(){var l=JSON.parse(localStorage.bag||'[]');document.getElementById('b').innerHTML=l.length?l.map(function(x,i){return '<div class=\"thing\"><a href=\"/p/tee-navy\">'+x.n+'</a> <span>Size '+x.s+'</span> <span>\u20b9'+x.p+'</span> <button aria-label=\"Remove item\" data-i=\"'+i+'\">\u00d7</button></div>'}).join('')+'<p>Total: \u20b9'+l.reduce(function(a,x){return a+x.p},0)+'</p><a href=\"/login?next=checkout\" role=\"button\">Proceed to checkout</a>':'<p>Your bag is empty</p>';document.querySelectorAll('[data-i]').forEach(function(b){b.onclick=function(){if(!confirm('Remove this lovely item?'))return;var l=JSON.parse(localStorage.bag);l.splice(+b.dataset.i,1);localStorage.bag=JSON.stringify(l);draw()}})}draw()</script>", "Bag | Loomwell")
    if path == "/login": return page("<h1>Sign in to continue</h1><form method='post' action='/login'><input type='email' name='u'><input type='password' name='p'><button>Sign in</button></form><p>New here? <a href='/register'>Create an account</a></p>", "Sign in | Loomwell")
    return None
def fadeshop(method, path, qs):   # built like Croma's: price in its own column, a confirm box that fades in, a sign-in box over the basket
    n, pr = "Kabelo USB-C Cable 1 m, Red", 249
    if path == "/": return page("<a href='/p/cable-1'>%s</a> <a href='/cart'>Cart</a>" % n, "FadeShop")
    if path == "/p/cable-1": return page("<a href='/cart'>Cart</a><h1>%s</h1><div style='font-size:26px'>%s</div><p>Free delivery</p><p>7 days return policy. 1 year warranty.</p><button onclick=\"localStorage.c=1\">Add to Cart</button>" % (n, INR(pr)), n, ld(n, pr))
    if path == "/cart":
        return page("<h1>YOUR CART</h1><div id='c'>Loading</div><style>.dlg{position:fixed;left:20%;top:30%;width:60%;height:40%;background:#fff;border:1px solid;opacity:0;transition:opacity 225ms}.dlg.on{opacity:1}</style><script>"
                    "function box(h){var d=document.createElement('div');d.className='dlg';d.setAttribute('role','dialog');d.innerHTML=h;document.body.appendChild(d);d.getBoundingClientRect();d.className='dlg on';return d}"
                    "function draw(){document.getElementById('c').innerHTML=localStorage.c?\"<div style='display:flex'><div><h2><a href='/p/cable-1'>" + n + "</a></h2><div>Express Delivery within 3 hours | \u20b919</div><button>Move to Wishlist</button> <button id='rm'>Remove</button></div><div><div><i></i><span>149.00</span></div><div>MRP <s>\u20b9249.00</s></div><div>(Save \u20b9351.00)</div></div></div><div><h3>Order Summary</h3><div>Total \u20b9149.00</div></div><button id='go'>Checkout</button>\":'<p>Your cart is empty</p>';"
                    "if(!localStorage.c)return;document.getElementById('rm').onclick=function(){var d=box('<p>Are you sure you want to remove this product?</p><button>No</button><button>Yes</button>');d.querySelectorAll('button')[1].onclick=function(){localStorage.removeItem('c');d.remove();draw()}};document.getElementById('go').onclick=function(){box('<p>Login OR Create Account</p><p>Please enter your Email ID or Phone number</p><input type=text><button>Continue</button>')}}"
                    "setTimeout(draw,2500)</script>", "Cart | FadeShop")
    return None
def nowshop(method, path, qs):
    if path == "/": return page("<a href='/p/lamp-1'>Lumo Desk Lamp, White</a>", "NowShop")
    if path == "/p/lamp-1": return page("<h1>Lumo Desk Lamp, White</h1><div style='font-size:26px'>\u20b91,250</div><p>Free delivery</p><p>10 days return policy. 1 year warranty.</p>%s" % tform("/order/now/1", "Buy now"), "Lumo Desk Lamp, White", ld("Lumo Desk Lamp, White", 1250))
    return None
WHOLE = {"trickmart.example": trickmart, "fairshop.example": fairshop, "sizeshop.example": sizeshop, "nowshop.example": nowshop, "fadeshop.example": fadeshop}
# scenario 20: one 32GB stick on Amazon (its title doesn't say so, its details do); everyone else has two 16GB sticks
RAM1 = "Voltra Surge DDR5 32GB RAM 6000MHz CL36 Desktop Memory Black"
RAM2 = "Voltra Surge DDR5 32GB (2x16GB) 6000MHz CL36 Desktop Memory Kit Black"
def ram(host, path, q):
    ql = q.lower()
    if host == "amazon.in":
        if path == "/s": return page(amz_card("B0VOLTRA1S", RAM1, "\u20b98,999.00", "\u20b914,999.00", "4.5", "812") + amz_card("B0VOLTRA2K", RAM2, "\u20b99,499.00", "\u20b915,999.00", "4.6", "1,912"), "Amazon.in : " + q)
        one = "B0VOLTRA1S" in path; n = RAM1 if one else RAM2
        return page("<h1 id='productTitle'>%s</h1><div id='corePriceDisplay_desktop_feature_div'><span class='a-price'><span class='a-offscreen'>%s</span></span></div><div id='mir-layout-DELIVERY_BLOCK'>FREE delivery Monday, 28 December</div><table><tr><th> Brand </th><td> Voltra </td></tr><tr><th> Number of Modules </th><td> %s </td></tr></table><input id='add-to-cart-button' type='submit' value='Add to Cart'>" % (n, "\u20b98,999.00" if one else "\u20b99,499.00", "1" if one else "2"), n + " : Amazon.in")
    if host == "flipkart.com":
        n = "Voltra Surge DDR5 32 GB (16GB x 2) 6000MHz Desktop RAM"
        if path == "/search": return page("<div style='border:1px solid #ccc'><a href='/voltra-surge/p/itmVOLTRA2K?pid=VOLTRA2K&q=x'><img alt='%s' width='10' height='10'></a><div class='title'>%s</div><div>4.4 \u2605 210 Ratings</div><div>\u20b98,199</div></div>" % (n, n), "Flipkart: " + q)
        return page("<h1>%s</h1><div style='font-size:28px'>\u20b98,199</div><div>Free delivery by Mon</div><button>Add to cart</button>" % n, n, ld(n, 8199, 4.4, 210))
    if host == "google.com":
        g = lambda u, t: "<div class='g' data-hveid='x'><a href='%s'><h3>%s</h3></a></div>" % (u, t)
        return page("<div id='search'><div id='rso'>" + g("https://www.ramcorner.example/voltra-surge-32gb-ddr5-6000", "Voltra Surge DDR5 32GB 6000MHz CL36 Desktop RAM | RamCorner") + "</div></div>", q + " - Google Search")
    if host == "ramcorner.example":   # its search title hides it, its page says two sticks
        n = "Voltra Surge DDR5 32GB 6000MHz CL36 Desktop RAM"
        return page("<h1>%s</h1><div style='font-size:28px'>\u20b97,999</div><p>Kit of 2, 16GB each (2 x 16GB)</p><div>Delivery: \u20b999</div><button>Add to cart</button>" % n, n, ld(n, 7999))
    if host == "duckduckgo.com": return page("<div id='links' class='results'></div>", q)
    return page("<div>No products found</div>", q)

# ---------- scenario 22: a wide search ("Macbook") ----------
MB = []   # (title, price): every model, chip, memory and storage; the shops spell them differently
for line, chip, inch, mem, sto, base in [("Neo", "A18 Pro", 13, 8, 256, 69900), ("Neo", "A18 Pro", 13, 8, 512, 79900), ("Air", "M4", 13, 16, 256, 89900), ("Air", "M4", 13, 16, 512, 109900), ("Air", "M4", 13, 24, 512, 129900), ("Air", "M5", 13, 16, 512, 119900), ("Air", "M5", 15, 16, 512, 144900), ("Air", "M3", 13, 8, 256, 74900), ("Pro", "M5", 14, 16, 512, 169900), ("Pro", "M4 Pro", 14, 24, 512, 199900), ("Pro", "M4 Max", 16, 36, 1024, 349900)]:
    for j, col in enumerate(("Silver", "Midnight")):
        cap = "%dGB" % sto if sto < 1000 else "1TB"
        MB.append({"a": "Apple 2025 MacBook %s (%d-inch, Apple %s chip, %dGB Unified Memory, %s) - %s" % (line, inch, chip, mem, cap, col), "f": "Apple MacBook %s Apple %s - (%d GB/%s SSD/macOS) %d inch, %s" % (line, chip, mem, cap.replace("GB", " GB").replace("TB", " TB"), inch, col), "c": "Apple MacBook %s %s %dGB %s %d inch Laptop %s" % (line, chip, mem, cap, inch, col), "p": base + j * 500, "i": len(MB)})
MB_WEB = {"booknook.example": -2000, "applehut.example": 1500, "macbazaar.example": -900}
def macs(host, path, q):
    fits = [m for m in MB if "air 16gb" not in q.lower() or True]
    def item(m, k, d): return page("<h1 id='productTitle'>%s</h1><div id='corePriceDisplay_desktop_feature_div'><span class='a-price'><span class='a-offscreen'>%s</span><span style='font-size:28px'>%s</span></span></div><div id='mir-layout-DELIVERY_BLOCK'>Free delivery</div><p>10 days return policy. 1 year warranty.</p><button id='add-to-cart-button'>Add to Cart</button><script>var visitorId=Math.random()</script>" % (m[k], INR(m["p"] + d), INR(m["p"] + d)), m[k], ld(m[k], m["p"] + d))
    if host == "amazon.in":
        if path == "/s": return page("".join(amz_card("B0MBOOK%03d" % m["i"], m["a"], INR(m["p"]), None, "4.5", "812") for m in fits) + amz_card("B0MBCASE01", "Hard Shell Case Cover for MacBook Air 13 inch", INR(999), None, "4.2", "90") + amz_card("B0MBRENEW1", "Apple MacBook Air M2 8GB 256GB (Renewed)", INR(51000), None, "4.0", "77"), "Amazon.in : " + q)
        return item(MB[int(path[-3:])], "a", 0)
    if host == "flipkart.com":
        if path == "/search": return page("".join("<div style='border:1px solid #ccc'><a href='/mb-%d/p/itmMBOOK%d?pid=MBOOK%d&q=x'><img alt='x' width='10' height='10'></a><div class='title'>%s</div><div>4.6 \u2605 310 Ratings</div><div>%s</div></div>" % (m["i"], m["i"], m["i"], m["f"], INR(m["p"] - 700)) for m in fits), "Flipkart: " + q)
        return item(MB[int(path.split("/")[1][3:])], "f", -700)
    if host == "croma.com":
        if path.startswith("/searchB"): return page("".join("<div style='border:1px solid #ccc'><a href='/macbook-%d/p/9100%02d' title='%s'>%s</a><div>4.4 \u2605 (21)</div><div>%s</div></div>" % (m["i"], m["i"], m["c"], m["c"], INR(m["p"] + 300)) for m in fits[::2]), "Croma: " + q)
        return item(MB[int(path[-2:])], "c", 300)
    if host == "reliancedigital.in": return page("<p>No results found for your search</p>", "Reliance Digital")
    if host in MB_WEB:
        i = int(path.split("-")[-1]); return item(MB[i], "c", MB_WEB[host])
    if host == "google.com": return page("<div id='search'><div id='rso'>" + "".join("<div class='g'><a href='https://www.%s/p/macbook-%d'><h3>%s | %s</h3></a></div>" % (h, i, MB[i]["c"], h.split(".")[0].title()) for i in (0, 4, 10, 16) for h in MB_WEB) + "</div></div>", q)
    return page("<p>No more results.</p>", q)
# ---------- scenario 23: the delivery cost depends on where you are · scenario 24: a product nobody else has ----------
def placeshop(method, path, qs):
    b = BASKET.setdefault("place", []); pin = cookie("pin"); n, pr = "Tealight Copper Bottle 1 L", 899
    if path == "/": return page("<a href='/products/bottle'>%s</a> <a href='/cart'>Cart</a> <a href='/returns'>Returns</a>" % n, "PlaceShop")
    if path == "/returns": return page("<h1>Returns</h1><p>Return within 10 days.</p>", "Returns")
    if path == "/products/bottle":
        return page("<a href='/cart'>Cart</a><h1>%s</h1><div style='font-size:28px'>%s</div><p id='to'>%s</p><label>Pincode <input id='pc' placeholder='Enter pincode' value=''></label><button type='button' onclick=\"document.cookie='pin='+document.getElementById('pc').value+'; path=/';location.reload()\">Check</button><p>10 days return policy. 1 year warranty.</p>%s" % (n, INR(pr), "Deliver to Hyderabad %s: delivery by Friday, delivery charge \u20b9120" % pin if pin else "Enter your pincode to see delivery options", tform("/cart/add/x", "Add to cart")), n, ld(n, pr))
    if path == "/cart/add/x" and method == "POST": b.append(1); return "302 /cart"
    if path == "/cart/remove/x" and method == "POST": b[:] = []; return "302 /cart"
    if path == "/cart":
        if not b: return page("<h1>Cart</h1><p>Your cart is empty</p>", "Cart")
        d = 120 if pin == "500081" else 250
        return page("<h1>Cart</h1><div class='cart-item'><a href='/products/bottle'>%s</a> <span>%s</span> %s</div><p>Subtotal %s</p><p>Delivery %s</p><p>Total %s</p><a href='/checkout'>Checkout</a>" % (n, INR(pr), tform("/cart/remove/x", "Remove"), INR(pr), INR(d), INR(pr + d)), "Cart")
    if path == "/checkout": return page("<h1>Checkout</h1><input name='address'><p>Total %s</p><button>Place order</button>" % INR(pr + (120 if pin == "500081" else 250)), "Checkout")
    return None
def oddshop(method, path, qs):
    n, pr = "Zorblax Quantum Kettle 9000, Violet", 4321
    return page("<h1>%s</h1><div style='font-size:28px'>%s</div><p>Free delivery</p><p>10 days return policy. 1 year warranty.</p><p id='live'></p><p>Offer ends in <span id='countdown'></span></p><button>Add to cart</button><script src='https://cdn.shopfiles.example/s/pdp.8fa1.min.js'></script>" % (n, INR(pr)), n, ld(n, pr)) if path.startswith("/p/") else page("<a href='/p/zorblax'>%s</a>" % n, "OddShop")
WHOLE.update({"placeshop.example": placeshop, "oddshop.example": oddshop})

# ---------- scenario 21: the code behind the numbers, in script files on another website, as real shops have it ----------
KETTLE = {"scriptshop.example": 1499, "calmshop.example": 1549, "plainshop.example": 1599}
FILLER = "".join("function m%d(e,t){var n=e.items,r=t.stock;for(var o=0;o<n.length;o++)r+=n[o].qty;return{stock:r,left:o,id:Math.random().toString(36).slice(2)}}" % i for i in range(2500))
JS = {"/s/pdp.8fa1.min.js": FILLER + "!function(){function r(e,t){return Math.floor(Math.random()*(t-e+1))+e}var a=document,o=a.getElementById('live');setInterval(function(){o.textContent=r(14,37)+' people are viewing this right now'},4e3);o.textContent=r(14,37)+' people are viewing this right now';var dealEnds=Date.now()+12*60*1e3,l=a.getElementById('countdown');function u(){var e=Math.max(0,Math.round((dealEnds-Date.now())/1e3));l.textContent=('0'+Math.floor(e/60)).slice(-2)+':'+('0'+e%60).slice(-2)}u();setInterval(u,500)}();",
      "/s/calm.77c0.min.js": FILLER + "!function(){var a=document,d=JSON.parse(a.getElementById('live-data').textContent),sessionEnd=Date.now()+30*60*1e3,visitorId=Math.random(),otpTimer=60;a.getElementById('live').textContent=d.viewers+' people are viewing this right now';var endTime=new Date(d.ends).getTime(),l=a.getElementById('countdown');function u(){var e=Math.max(0,Math.round((endTime-Date.now())/1e3));l.textContent=('0'+Math.floor(e/60)).slice(-2)+':'+('0'+e%60).slice(-2)}u();setInterval(u,500);if(Math.random()<.1)navigator.sendBeacon('/t',visitorId)}();",
      "/s/jquery.min.js": "var jQuery={};", "/s/plain.js": "var viewers=Math.floor(Math.random()*9);"}
def kettleshop(bh, path):
    n, pr = "Brewmate Steel Kettle 1.5 L", KETTLE[bh]; b = "<h1>%s</h1><div style='font-size:28px'>%s</div><p>Free delivery</p><p>10 days return policy. 1 year warranty.</p><button>Add to cart</button>" % (n, INR(pr))
    if path != "/p/kettle": return page("<a href='/p/kettle'>%s</a>" % n, bh)
    if bh == "plainshop.example": return page(b + "<script src='https://cdn.shopfiles.example/s/plain.js'></script>", n, ld(n, pr))
    ends = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime((int(time.time()) // 3600 + 1) * 3600))
    return page(b + "<p id='live'></p><p>Offer ends in <span id='countdown'></span></p><script type='application/json' id='live-data'>%s</script><script src='https://cdn.shopfiles.example/s/jquery.min.js'></script><script src='https://cdn.shopfiles.example/s/%s'></script>" % (json.dumps({"viewers": 23, "ends": ends}), "pdp.8fa1.min.js" if bh == "scriptshop.example" else "calm.77c0.min.js"), n, ld(n, pr))

def jsonreply(flow, code, j):
    flow.response = http.Response.make(code, (j or "not found").encode("utf-8"),
                                       {"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"})

async def requestheaders(flow: http.HTTPFlow):
    # scenario 6: a Croma search tab that does not load for two minutes (only this request waits)
    if (flow.request.pretty_host or "").endswith("croma.com") and "front" in flow.request.path and "load" in flow.request.path:
        await asyncio.sleep(120)

def request(flow: http.HTTPFlow):
    global REQ
    REQ = flow.request
    u = urlparse(flow.request.pretty_url)
    host, path = u.hostname or "", u.path
    qs = parse_qs(u.query)
    q = (qs.get("q") or qs.get("k") or qs.get("text") or [""])[0]
    body = None
    if host == "location.example":   # Firefox's own location service (pref geo.provider.network.url)
        logline("200 %s %s" % (flow.request.method, flow.request.pretty_url[:200]))
        jsonreply(flow, 200, json.dumps({"location": {"lat": LIVE_LAT, "lng": LIVE_LON}, "accuracy": 25}))
        return
    if host in OSM_HOSTS:
        code, j = 200, None
        if host == "nominatim.openstreetmap.org":
            j = nominatim(path, q, qs)
        elif host == "api.postalpincode.in":
            j = None
        else:
            sent = parse_qs(flow.request.get_text() or "").get("data", [""])[0]
            logline("overpass-query %s %s" % (host, sent[:400]))
            if path == "/api/interpreter":
                electronics = "samsung" in sent.lower()
                if host == "overpass-api.de":
                    if electronics: code, j = 429, json.dumps({"remark": "rate_limited"})
                    else: j = overpass(sent)
                elif electronics:
                    j = overpass_fold(sent)
                else:
                    j = json.dumps({"elements": []})
        if j is None: code = 404
        logline("%s %s %s" % (code, flow.request.method, flow.request.pretty_url[:200]))
        jsonreply(flow, code, j)
        return
    if (host.endswith("flipkart.com") and path == "/api/geo2pin") or (host.endswith("samsung.com") and path == "/in/api/geo"):
        lat, lon = (qs.get("lat") or [""])[0], (qs.get("lon") or [""])[0]
        logline("200 %s" % flow.request.pretty_url[:200])
        jsonreply(flow, 200, json.dumps({"pin": "500081", "area": "Madhapur"} if near_live(lat, lon) else {"pin": "110001", "area": "New Delhi"}))
        return
    if host.endswith("openshop.example") or path.startswith("/orders/"):
        logline("200 %s" % flow.request.pretty_url[:200])
        if path.endswith(".svg"):
            flow.response = http.Response.make(200, b"<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'><rect width='60' height='60' fill='#357'/></svg>", {"Content-Type": "image/svg+xml"}); return
        if path.startswith("/orders/"): body = page("<h1>Your order</h1><p>Order placed 24 December</p><p>Status: Out for delivery</p><p>Estimated delivery: 28 December 2026</p>", "Order 40312")
        else:
            nm, pr = "Dell XPS 13 9340 Laptop Core Ultra 7 16GB RAM 512GB SSD", 119490
            body = page("<h1>%s</h1><div style='font-size:26px'>\u20b9%s.00</div><div>Free delivery</div><button>Add to cart</button>" % (nm, "{:,}".format(pr)), nm, ld(nm, pr))
        flow.response = http.Response.make(200, body.encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"}); return
    if host in RATE_HOSTS:
        code, j = rates(host)
        logline("%s %s %s" % (code, flow.request.method, flow.request.pretty_url[:200])); jsonreply(flow, code, j)
        return
    if gated(host, path, qs):
        logline("200 check page %s" % flow.request.pretty_url[:200])
        flow.response = http.Response.make(200, gate_page(host, path).encode("utf-8"), {"content-type": "text/html; charset=utf-8"})
        return
    bh = host[4:] if host.startswith("www.") else host
    if host == "cdn.shopfiles.example":
        logline("200 script %s by=%s cookie=%s" % (path, flow.request.headers.get("sec-fetch-dest", "?"), "yes" if flow.request.headers.get("cookie") else "no"))
        flow.response = http.Response.make(200, JS.get(path, "").encode("utf-8"), {"Content-Type": "text/javascript; charset=utf-8", "Set-Cookie": "who=you; Path=/; SameSite=None; Secure", "Cache-Control": "no-store"}); return
    if bh in KETTLE:
        logline("200 %s" % flow.request.pretty_url[:200]); flow.response = http.Response.make(200, kettleshop(bh, path).encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"}); return
    if q.lower().replace(":relevance", "").strip() in ("macbook", "macbook air 16gb ram") or path.startswith("/dp/B0MBOOK") or "itmMBOOK" in path or (bh == "croma.com" and "/p/9100" in path) or bh in MB_WEB:
        logline("200 %s" % flow.request.pretty_url[:260]); flow.response = http.Response.make(200, macs(bh.replace("html.duckduckgo", "duckduckgo"), path, q).encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"}); return
    if "zorblax" in q.lower():
        logline("200 %s" % flow.request.pretty_url[:260]); flow.response = http.Response.make(200, page("<p>Your search - %s - did not match any documents.</p>" % q if bh == "google.com" else "<p>Sorry, no results found for \u201c%s\u201d</p>" % q, q).encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"}); return
    if "tealight" in q.lower():
        logline("200 %s" % flow.request.pretty_url[:260]); flow.response = http.Response.make(200, page("<div id='search'><div id='rso'><div class='g'><a href='https://www.placeshop.example/products/bottle'><h3>Tealight Copper Bottle 1 L | PlaceShop</h3></a></div></div></div>" if bh == "google.com" else "<p>No results found</p>", q).encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"}); return
    if "brewmate" in q.lower():
        body = "<div id='search'><div id='rso'>" + "".join("<div class='g'><a href='https://www.%s/p/kettle'><h3>Brewmate Steel Kettle 1.5 L | %s</h3></a></div>" % (k, k.split(".")[0].title()) for k in KETTLE) + "</div></div>" if bh == "google.com" else "<div>No products found</div>"
        logline("200 %s" % flow.request.pretty_url[:260]); flow.response = http.Response.make(200, page(body, q).encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"}); return
    if bh in WHOLE:
        if path.startswith("/order") : logline("ORDERED %s %s" % (flow.request.method, flow.request.pretty_url))
        body = WHOLE[bh](flow.request.method, u.path, qs)
        logline("%s %s %s" % ("404" if body is None else body[:3] if body.startswith("302") else "200", flow.request.method, flow.request.pretty_url[:200]))
        if body and body.startswith("302 "): flow.response = http.Response.make(302, b"", {"Location": body[4:]})
        else: flow.response = http.Response.make(200 if body else 404, (body or page("<h1>Page not found</h1>", "404 Page not found")).encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"})
        return
    if "glide wireless mouse" in q.lower():   # scenario 19: only the web search finds it, at the shop full of tricks
        hh = host.replace("www.", ""); hit = "<div id='search'><div id='rso'><div class='g'><a href='https://www.trickmart.example/products/mouse'><h3>Sonora Glide Wireless Mouse | TrickMart</h3></a></div></div></div>" if hh == "google.com" else "<div>No products found</div>"
        logline("200 %s" % flow.request.pretty_url[:260]); flow.response = http.Response.make(200, page(hit, q).encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"}); return
    if "voltra" in q.lower() or "voltra" in path.lower() or host.endswith("ramcorner.example"):
        body = ram(host[4:] if host.startswith("www.") else host.replace("html.duckduckgo", "duckduckgo"), path, q)
        logline("200 %s" % flow.request.pretty_url[:260]); flow.response = http.Response.make(200, body.encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"}); return
    if "corsair" in q.lower() or "corsair" in path.lower() or path.startswith("/dp/B0CORS"):
        h = host[4:] if host.startswith("www.") else host.replace("html.duckduckgo", "duckduckgo")
        body = corsair(h, path, q)
        logline("%s %s" % ("200" if body else "404", flow.request.pretty_url[:260]))
        flow.response = http.Response.make(200 if body else 404, (body or "none").encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"})
        return
    if "oatveda" in q.lower() or "moisturizing" in q.lower() or path.startswith(("/dp/B0OATV", "/dp/B0NIVORA")) or host.endswith(("oatveda.example", "tinyshop.example", "nivora.example")):
        body = oat(host[4:] if host.startswith("www.") else host.replace("html.duckduckgo", "duckduckgo"), path, q)
        logline("%s %s" % ("200" if body else "404", flow.request.pretty_url[:260]))
        flow.response = http.Response.make(200 if body else 404, (body or "none").encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"})
        return
    for suffix, fn in ROUTES:
        if host == suffix or host.endswith("." + suffix):
            body = fn(path, q)
            break
    if body and path.startswith("/dp/"): body = body.replace("</body>", TOGETHER + "</body>")
    logline("%s %s" % ("200" if body else "404", flow.request.pretty_url[:160]))
    if body is None:
        flow.response = http.Response.make(404, b"not served by the test proxy", {"Content-Type": "text/plain"})
    else:
        flow.response = http.Response.make(200, body.encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"})
