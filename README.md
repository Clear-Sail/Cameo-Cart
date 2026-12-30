# Cameo Cart 3.8.0

A Firefox extension with three parts:
1. **Research** — type a product, pick shops and search engines, approve a plan once. Tabs
   open behind your page, in the same window, and close when all is read: shop searches plus
   **Google and DuckDuckGo**, then the matching shop pages those searches found, then **price-history** pages for the product. Every product
   page is read for its **genuine price** and checked for deceptive design. One ranked list,
   lowest genuine price first, every finding shown with its evidence.
2. **This page** — on any product or basket page of a supported shop, or any other
   website you let it read, warn about
   deceptive patterns with evidence, **verify the page's price** by researching the same
   product, and keep your own reports.
3. **Financial helper** — offline or online price comparison, deal decoder, unit price, budget,
   currency converter and smart shopping rules, worked out from what you type.

No accounts, no Cameo Cart server, no telemetry, no ads.

## Added conveniences

Financial-Helper includes offline and online price comparison, offer decoding, unit-price and budget tools, an exchange-rate estimate, product-page capture, and order-page status saving. Research includes nearby physical-store lookup and lets you add a shelf-price quote for a store.


## Install (desktop Firefox 128+)

1. `about:debugging#/runtime/this-firefox`
2. Remove any older Cameo Cart.
3. **Load Temporary Add-on…** → pick `manifest.json` in this folder (or the zip).
4. Toolbar icon → sidebar opens on Research.
5. Type a product → **Plan it** → **Approve & open**. Firefox asks once, for access to all
   websites (the shops a web search will find aren't known beforehand). Tabs then open in the same
   window, behind the page you are on; when everything has been read they are closed and the results
   appear. With the reload test on, research takes about 1.5 minutes. Keep the sidebar open while it
   runs; you can go on browsing.

Temporary add-ons are removed when Firefox closes. Permanent installation
requires free signing through Firefox Add-ons (AMO).

## If Plan it seems to do nothing

The Research panel has a permanent status strip and a **Diagnostics** block.
Press **Run checks**. It reports storage read/write, granted sites, task state,
inspection state, and how many tabs answered the content script. Any script error
is shown in the status strip instead of failing silently. **Reset task** clears a
stuck plan.

## What's new in 3.8.0

- **What you type sets how wide the search is.** "Macbook" finds every MacBook; "Macbook Air 16GB RAM" the Airs with 16GB. Results are sorted
  into models (name, chip or processor, memory, storage, screen size), each with its own best deal. Prices of different models are never
  compared. A listing that leaves out its storage or memory is shown with the model it fits, after those that state everything.
- **Up to 40 product pages per search** (10, 20, 40 or 60), spread over shops and models, 8 at a time and at most 2 of one shop. A page is closed
  once it is read. The result says how many listings were found and how many pages were read.
- **The scripts of every opened page are read,** with up to 10 of its script files, whatever the page shows; also for the page you show under *This page*.
- **Your location is set before the basket test,** so delivery costs are the ones for your address. The test is now on in a research, one product per
  shop; the plan says so each time, and it can be switched off.
- **"This exact product isn't available anywhere I checked"** when nobody has what you typed, or what the shown page sells. A shop that answers
  "no results" counts as looked at.
- **Fixed:** "Extra Bank Offer of Rs. 15000" on a results page was read as the price. "Macbook Pro" no longer finds the Neo for its "A18 Pro" chip.
  A shop up to 2% dearer could be called the lowest price; now the gap has to be under 0.5%, and it is said.

## What's new in 3.7.0

- **A research now reads the code of every product page it opens**, also with *Whole websites* switched off. Until now only the
  website check did.
- **Script files are read, too.** When a page shows a countdown, a number of viewers, low stock or "just bought" messages, up to 10 of
  the script files it loads are fetched once more, without cookies, and read as text. Before, only code inside the page was read, and
  most shops keep theirs in files. (Since 3.8.0: the files of every page a research opens.)
- **More is recognised:** numbers that pass through a small helper or are written into the page by an element's id; countdowns that start
  again at zero or end "at midnight" every day; "just bought" messages put together from a list; code that itself speaks of fake visitors.
- **Fewer false alarms:** a random number counts only when the code gives it to such a number, and a countdown only when its length is
  fixed in the code. An end time sent by the shop is never held against it.
- Each listing says how much code was read, and why no more.

## What's new in 3.6.1

- The product search APIs and their keys (Settings) are gone. Keys saved by an earlier version are deleted from this device the first
  time the panel opens, and Firefox's access to those services is given back.

## What's new in 3.6.0

- **Check this whole website** (This page): opens many pages of a website behind yours, up to 5 at once, opens the tabs and
  folded sections inside them, and reads each page, its styles and the code inside it. A research does the same for up to
  8 of the shops it finds (*Whole websites*, on by default, 10 pages each; switch it off or change the number in the options).
- **Basket and checkout test:** adds the product to the shop's basket once, reads the basket, presses *Checkout*, reads the
  page it leads to, and takes the product out again. On by default since 3.8.0.
  It never orders, pays, subscribes, joins, signs in or types. See *The website check* below.
- **New checks:** numbers of viewers or stock made with a random-number command, countdowns that start when you open the page,
  hidden form fields that switch an extra on, costly terms in tiny or invisible print, marketing boxes already ticked,
  things that appear in the basket uninvited, prices and fees that only grow at the basket or checkout, checkouts that ask for an
  account first, and contradictions between a website's own pages.
- **"Not found anywhere else":** when no other shop that was read has the exact product, that is said first, with where was
  looked and how the nearest products differ. This page is then no longer called the "best deal".
- **Memory kits:** one 32GB stick and two 16GB sticks are different products. The number of sticks is read from the title, the
  model number or the page's details. "32GB DDR5" without more is read as one 32GB stick; type 2x16GB to look for a kit.
- **Fixed:** a click on *Verify this price* could get lost while the panel was refreshing. A "Membership" link in a shop's menu no
  longer leads to "Key terms are missing" on an ordinary product.

## What's new in 3.5.0

- One version with everything: all fixes up to 3.4.2 below, together with the product search APIs, page capture,
  order pages, product photos, currency from your live location, and nearby lookup outside India.
- **Two layouts.** The two-colour square in the header switches between blue and cream and green.
- **Fewer false warnings.** A ticked box is called a pre-selected extra only when its label names a paid extra (a
  warranty, insurance, donation, tip, gift wrap…). Products ticked under "Frequently bought together", unlabelled
  boxes, filters, terms boxes and boxes you ticked yourself are left alone.
- An API search that never answers is given up on after 60 seconds, and its results no longer overwrite pages read
  at the same moment. Rupee prices from SerpApi are no longer labelled as dollars.

## What's new in 3.4.2

- New logo in the sidebar and on the toolbar button. The version number is no longer shown beside it; Firefox lists it under Add-ons.
- Findings show their name without a code such as "DP-06". The codes below are used only in this file, the source and exported data.

## What's new in 3.4.1

- **The brand is always in the search.** A brand's own website often leaves its name out of the page title ("Daily Moisturizing
  Body Lotion | Aveeno®"), and the search dropped the part after the "|" as if it were a shop's name. *Verify this price* now
  takes the full name from the page itself and the brand from the page's own data, or from the website's name when it is a
  brand's. The brand is in every search (shops, web, the shorter second one, price history), and a listing of another brand
  never matches. A shop's own name ("| TechDeals") is still left out.
- **Prices of other shops on a brand's page are read.** "Where to buy" boxes such as PriceSpider's (Amazon $9.97, Walmart $9.97,
  Target $9.99) load late and belong to those shops. They are listed with the shop's name, never as the brand website's own
  price, and compared with the best listing found when currency and pack size are the same.
- **Read this page** under *This page* works on any website. Firefox asks once per website; nothing is read before you press it.
- **More ways of writing a price:** small raised cents ($9 with a little 97 was read as $997), "Rs. 1,299.00", "₹1,299/-", "9,99 €",
  "Price: …", "Now …", "MRP ₹499 (incl. of all taxes)", "$9.97 ($0.55/oz)", prices in a page's hidden product data when they are
  written as text or per variant, and prices inside web components. A bare "$" on a Canadian or Australian page is no longer
  taken for US dollars. "From $9.97" is a starting price and is not read as the price.
- **Fluid ounces, ounces and pounds** are pack sizes: 18 fl oz is the same bottle as 532 ml.

## What's new in 3.4.0

- **You don't have to type the exact name.** Typing mistakes ("samsng galaxy s25"), joined or split words ("mac book air",
  "iphone16"), a brand the shop leaves out, extra words ("best … for students") and a price limit ("under 60000") no longer
  reject a product. The limit is not used as a filter. Numbers and models are never guessed.
- **The closest products instead of "No listing matched".** When nothing is what you typed, for example because shops now sell the
  MacBook Air M5 and not the M4, the nearest listings are opened, read and ranked under *Closest match*, and each says what
  differs ("M5, not M4"). They come from the same brand and series; cases, used items and other product lines stay out. When
  something does match, only that is ranked, and the others are listed under *Close, but different*.
- *Verify this price* still compares only the exact product.
- "Instant Discount of Rs. 10000" on a Croma result is no longer read as the price.

## What's new in 3.3.1

Faults found by reading real product and search pages of Flipkart, Croma and Reliance Digital:

- **Only this product's own words count.** Similar products, adverts and other sizes or colours are links to other
  products; their struck prices, "Out of stock" and badges are no longer taken for this product's. (Flipkart: a ₹34,990 → ₹23,499
  headphone was compared with a similar product's ₹24,990, which made its correct "33% off" look wrong.)
- **"Was" price:** also read when it is written without ₹; an MRP named as such goes before a struck "Offer Price".
  "7.69% off" is no longer read as 69%.
- **What a line is about:** "Exchange offer: Not available at this Pincode" and "COD Not Available" say nothing about delivery;
  "10 Years Warranty on Motor" is not the product's warranty; "in a hurry" is not urgency.
- **Fees beside the price** such as "+₹149 Protect Promise Fee" are quoted and added to the genuine price.
- **Search results:** names a shop cut off ("… Top Load W...") are completed from the product's address; "Extra Rs.3000 Bank
  Discount" is not a price of ₹3,000; a 12/7 kg washer dryer is not a 7 kg one; words a name leaves out may stand in its address.
- **No price per kg** for appliances whose name doesn't say what they are ("LG 7 kg Front Load, Direct Drive Motor").
- *This page* says when the page calls the product out of stock, also if it shows a delivery date.
- **Check and error pages are recognised.** When a shop answers with "Click the button below to continue shopping",
  "It's rush hour and traffic is piling up on that page" and the like, that sentence is quoted and nothing is
  concluded about the product. Cameo Cart doesn't press such buttons; do it in the tab and the product is read by itself. The
  results name the shops where no listing could be read, instead of only saying that nothing matched.
- **Fixed on the way:** with the sidebar open in two windows a research could stay unfinished for ever after the second
  approval; a box ticked in the moment a page finished loading could jump back; a change of the options in one open sidebar was not
  seen by another; "delivery not disclosed" was reported on a page where no price could be read; with a very narrow sidebar the
  last tab was cut off.

## What's new in 3.3.0

- **One window, one approval, tabs closed.** Research opens its tabs in the Firefox window you are using,
  behind your page. You press *Approve & open* once: the pages Google and DuckDuckGo find are opened without
  asking again. When everything has been read, the tabs it opened are closed (never yours), the research is
  saved to History and the results are shown. *Stop* and *Finish early* close them, too. Firefox asks for
  access to all websites for this; refuse, or turn *Approve once* off, to allow only the named sites and be
  asked a second time. *Close the tabs I opened* can be turned off as well.
- **The exact product.** *Verify this price* searches the page's full product name. A listing counts only if it
  has the same model number, or the same brand, series and specifications. For memory that is capacity, speed
  (5200MHz = 5200MT/s), DDR type, kit (1x32GB is not 2x16GB), RGB and laptop / desktop; for other things the chip or
  processor, storage, screen size, colour and model. A 6000MHz module is no longer offered for a 5200MHz one. The
  listing's own product page decides when its title leaves something out. A shop that finds nothing for the
  full name is searched once more with a shorter one. Speeds and models you type yourself are matched, too.
- **Financial helper** (new tab), after the "Smart Shopping" guide: *Price comparison* (offline and online price,
  discount, delivery → final prices, difference, *Go Offline!* / *Go Online!*), *Deal decoder* (real discount,
  "MRP slashing", buy-some-get-some-free, combos), *Unit price*, *Budget*, *Currency* and *Smart shopping rules*.
  The converter downloads a table of about 150 currencies and tries four services in turn; with no connection
  it uses the last table and says from which day it is.

## What's new in 3.2.2

- **Comparison and news sites are not shops.** Gadgets 360, Digit, 91mobiles, news sites and shops' blogs
  show prices but sell and deliver nothing, so they are no longer opened as shops (the approval list says
  why). Comparison pages Cameo Cart doesn't know are recognised on the page, by buy buttons that lead to
  other shops. They get no delivery or price finding, are never ranked, and are listed apart with the shops
  their links lead to (without affiliate tags where the shop's address can be read). A page with a price but no sign that it sells anything
  is not recommended.
- **"Not delivered to your location" is its own answer.** When a page says "This item cannot be shipped to
  your selected delivery location", "Not available for your pincode" and the like, that sentence is quoted
  with the location set there, the listing is not recommended, and delivery is not called "not disclosed".
  "Cash on Delivery not available" or "Express delivery not available" does not count as that. If the page
  does deliver once your pincode is set, the later answer replaces the first.
- **A shop that asks for your pincode first** is described that way (heuristic), not as hiding delivery.
  A shop that says nothing about delivery is still reported.
- **Verify this price** says so when the page is a comparison site or doesn't deliver to you, also when the
  page shows no price. Searches built from Apple titles keep the chip (M4) and drop the year.
- A price-history search with no results no longer holds research up for 35 seconds.

## What's new in 3.2.1

- **No recommendation before the research is finished.** The verdict, best deal, stores and list used to
  be drawn as soon as the shop search tabs were read, and were then redrawn as product pages, web
  results, price history and nearby stores came in. Now they appear once, when all of that is done.
  Until then the sidebar shows progress only. *Finish early* and *Stop* still show what was read, marked
  "Based on partial reading".
- **Search tabs get time to load.** A shop tab with no listings counts as read only after 10 seconds
  (it was under 3), and product pages are chosen only when every search tab has been read. A tab that never
  answers is given up on after 45 seconds, and the sidebar says so.

## What's new in 3.2

Fixes:
- **No unit price for devices and appliances.** A 7 kg washing machine is not "₹2,000/kg", a 253 L
  fridge is not "₹/L", and a phone's "239 g" is its weight. Unit prices are worked out only for things
  sold by quantity (fruit and vegetables, groceries, dairy, household, pharmacy); for phones, laptops,
  TVs, appliances, cookware and luggage the kg / L / g in the title is a capacity or a weight.
- **Accessories no longer pass for the product.** "Samsung Galaxy Z Fold 6 Case, …", "… Back Cover",
  an S Pen, "compatible with / for Galaxy Z Fold 6", and for electronics chargers, cables, stands and
  straps are set aside wherever the word is in the title (a case *included with* the phone still counts).
  Renewed, refurbished, used and open-box listings are set aside as a different condition. When the
  search names a model, a listing priced under a third of the other matches is set aside as probably
  not the product.
- **No price the product page doesn't show.** On Amazon the price is read only from the buy box,
  never from "related products" strips. An Amazon card that says "No featured offers available
  ₹34,999 (2 new offers)" shows other sellers' offers (often used or refurbished), not a price, and is
  never recommended unless its product page shows a price. A product page that shows no price is not
  ranked, and the search-page figure is not used for it. A page that says "Currently unavailable" or
  "Sold out" is not recommended. Listings whose product page was read rank ahead of listings seen only
  on a search page.
- **Opened findings stay open.** The arrows beside listings no longer snap shut a few seconds later:
  the results are only redrawn when something changed, and what you opened stays open through
  updates and re-sorting.
- **Delivery that appears after your location is set.** Many shops show delivery only once a pincode
  is set; that answer now replaces the earlier "delivery not disclosed" finding. Flipkart's
  "Delivery by 25 Dec | Free" counts as free delivery, and "Delivery by 25 Dec | ₹40" as a ₹40 fee.

New:
- **📍 Use my live location** (beside the pincode). Firefox asks once for its location permission.
  Your position stays in this browser. To name your area and pincode it is rounded to about 100 m and
  sent to OpenStreetMap, and your pincode box is filled in. *Stop using it* deletes the position and
  gives the permission back. It is refreshed when older than 10 minutes, when you plan a search.
- **Your location on every website research opens** (option, on by default). On the product pages a
  research task opened (never your own tabs), Cameo Cart sets your location the way you would:
  it clicks the website's own "Use my current location" / "Detect my location" button and answers the
  location request that website then makes with your position rounded to about 100 m (only in that
  tab). Where there is no such button, it types your pincode into the website's pincode box (Amazon's
  "Deliver to" pop-up included; when the page reloads it is read again). Then it quotes what the website
  says about delivery and availability, word for word. That is the website's claim, not verified stock,
  and a website may remember the location set, as it would if you had set it.
- **Nearby stores that are found.** With live location the store search starts from where you are.
  A pincode OpenStreetMap doesn't know is placed with India Post's public pincode directory. When
  overpass-api.de is busy, two backup Overpass servers are tried, then OpenStreetMap's own search,
  chain by chain. "D Mart" written with a space is found, service centres are skipped, and more chains
  are searched: Samsung, Apple, OnePlus and Xiaomi stores (only when your search names that brand),
  Poorvika, Sangeetha, Bajaj Electronics, LOT Mobiles, Big C, Pai International, Girias, More, Vishal
  Mega Mart, SPAR, Lulu, Frank Ross, Lifestyle, Shoppers Stop, HomeTown, Pepperfry and Urban Ladder.
  The *Stores near* card says how the stores were found and what failed.

## What was new in 3.1

- **Product type selector** beside the search button: Anything (default), Fruits & vegetables,
  Groceries & staples, Household & cleaning, Dairy & bakery, Fashion & footwear, Electronics,
  Pharmacy & health, Home & kitchen. Shops that don't sell that type are dimmed and left out, Amazon is
  searched in the matching department, and listings that are clearly another type are set aside.
- **Currency selector**: Anything (default) or any currency. Shops priced in another currency are
  left out, Google / DuckDuckGo are asked for results from that region, and only listings in that
  currency are compared. Amounts are never converted.
- **Unit price** (as in v8.4.3): per kg, per L or per piece, worked out from the pack size in the
  title. When the listings are different pack sizes (5 kg vs 10 kg), they are ranked by unit price;
  a listing whose pack size isn't stated is ranked after them and its unit price is never guessed.
  Results can be filtered (online + offline / online / offline) and sorted (unit price, genuine
  total, rating).
- **Nearby stores by pincode.** Type your 6-digit pincode and a radius (2–20 km). After you approve
  the plan, OpenStreetMap is asked which stores of chains that have a website (D-Mart, Reliance
  Smart / JioMart, Reliance Digital, Croma, Vijay Sales, Spencer's, Ratnadeep, Apollo, MedPlus,
  Westside, Decathlon, IKEA and others, picked by product type) are near that pincode. For the
  nearest chains, the chain's own website is searched for the product (the shop search if it is
  one of the shops, otherwise a DuckDuckGo `site:` search) and the product page is opened.
- **Pincode check** (option, on by default). On those nearby stores' product pages, Cameo Cart
  types your pincode into the page's own pincode / delivery box and presses its Check button,
  then quotes the website's answer word for word. A listing whose website says it is not
  available at your pincode is not recommended. It never claims the store has it in stock.
- **Verify this price** under *This page*: searches the shops, Google / DuckDuckGo and
  price-history sites for the product on the page you are looking at, then says whether this
  page's genuine price is the lowest found, how it compares with the typical price, whether its
  discount holds up and what the price history says. Your own tab is read once; it is not
  reloaded or typed into.
- **Removed:** the opt-out click counter.
- One sidebar drives the research even when Firefox opens the console twice (before, every page
  could open in two tabs).

## What was new in 3.0

- **Web search.** Google and DuckDuckGo are searched alongside the shops. Each result is
  checked: ads, videos, forums, social sites, other search pages and price trackers are not
  opened; results whose title doesn't match your search are not opened. The rest (up to 5, 8
  at most 3 per site, the two engines interleaved by rank) are listed for your approval,
  then opened, read and checked like any shop page. Their listings join the ranking, marked
  “Google #2”, “DuckDuckGo #5”…
- **Price history.** A DuckDuckGo search for “<product> price history” finds pages on
  PriceHistory.app, PriceBefore, BuyHatke, Smartprix, camelcamelcamel or PriceSpy (up to 3,
  one per site, title must match), plus camelcamelcamel for Amazon US/EU listings. Their lowest /
  average / highest prices are read and applied to a listing only when the shop and the product
  title match. Results are tier **third-party**: attributed to the site, never shown as fact.
  - 'Was' price above the highest price on record → *DP-03, third-party*.
  - Discount or deal wording while the price is not below the usual price on record → *DP-03, third-party*.
  - Every match → *PH-01* (informational): lowest / average / highest and how far this price is from the lowest.
- **Your search is respected.** Fix for “Dell XPS 13 16GB RAM” showing Samsung Galaxy Book4,
  Dell 15 and similar: every listing is matched against what you typed before it is ranked or
  inspected. Brand, model words and model numbers must all appear; a spec you typed must not be
  contradicted (32GB vs 16GB); a variant you didn't type (Plus, Pro, Max, Ultra…) or an accessory
  (“sleeve for Dell XPS 13”) is set aside. Set-aside listings are shown, collapsed, with the reason.
  Generic words (laptop, RAM, inch…) are optional; a typed spec missing from a title is noted, not
  rejected. All listings that match are compared together, and specs you didn't type that differ
  between them (512GB vs 1TB) are pointed out.
- **Overstated discounts.** A listing that is cheaper than other shops but claims a much larger
  % off than that is now called out, instead of “discount looks genuine”.

## Research flow

1. **Search.** The plan lists exact URLs, and what happens after, before anything
   opens. Cancel opens nothing. Access for the selected shops, search engines and price-history
   sites (or for all websites, with *Approve once*) is requested in one prompt at Approve. Search tabs
   open in the same window, behind your page.
   Google and DuckDuckGo pages get no permanent content script: they are read only in tabs this
   task opened (the background injects the reader there, and stops when the research ends).
2. **Inspect.** When every search tab is read (or given up on after 45 s, or when you
   press *Inspect product pages now*), Cameo Cart opens the best candidates' **product
   pages** (up to 40, spread over shops and models), reads what
   each page really charges, and runs every detector on it.
3. **Reload test** (optional, on by default). About 65 seconds after a product page is
   first read, it is reloaded once and read again. A countdown that shows more time,
   a stock count that goes up, or a price that moves is reported.
4. **Web results** (if an engine is selected). The shop pages chosen from the results open without asking
   again. With *Approve once* off, they are listed first with the reasons the others were not opened;
   **Approve & open** then asks Firefox for exactly those sites, **Skip** carries on without them.
5. **Price history** (option, on by default): see above. Pages that can't be read say so.
6. **Rank** on genuine price, with every finding shown beside its listing.

7. **Nearby stores** (with a pincode or live location): see above. The store list, the chain
   websites' listings and what they say about your location are shown in a *Stores near* card.
8. **Your location on each website** (with a pincode or live location): see above.

On the product pages of a research, the only thing Cameo Cart clicks or types is your location (the website's own location
button, or its pincode box), never in your own tabs. *Whole websites* and the *Basket and checkout test* use tabs of their own and
start once every product page has been read, while the reload test waits. It never signs in, orders or pays.
When all is read, the tabs it opened are closed and the research is saved to history (last 50,
with inspections); Stop and Finish early do the same with what was read so far. Blocked or unreadable pages are reported plainly, never guessed.
Planning, tab opening and the inspection phases run in the sidebar and are driven by
timestamps, so they resume if the sidebar is closed and reopened.

## Genuine price

**Genuine price = the price on the product page + the delivery and fees that page states.**

- If the search card and the product page disagree, the page price is used and DP-12 is reported.
- Free delivery counts as ₹0 only when unconditional, or when the item alone meets the stated threshold.
- Platform, handling, convenience, packaging and similar fees with an amount are added.
- Anything not stated (delivery, "taxes calculated at checkout", an unreadable page, a page not
  inspected) is listed as **Not disclosed** and the price is shown as "at least". Never 0.
- Offers, coupons and bank discounts are shown, never subtracted.
- Pre-ticked paid extras are shown as "untick before paying", not added.
- Unit price is worked out from the title (kg / g / L / ml / pieces / dozen) when a pack size is
  stated, and shown per kg, per L or per piece — only for things sold by quantity, never for devices,
  appliances, cookware or luggage. A unit price is never guessed.
- A product page that shows no price gives no genuine price: the listing is not ranked.

**Ranking:** lowest genuine price among listings that match your search and pass the review checks
(lowest unit price when the listings are different pack sizes). A listing from a nearby store whose
website says it is not available at your pincode is not recommended; the best listing from a nearby
store is shown as **Best near your pincode**. Within 2%,
prefer fully known costs, then fewer observed/history-backed findings, then an honest
discount, then reviews. Findings never remove a listing. If the best deal has 2+ findings
and a listing with none is within 3%, it is shown as **Cleanest option within 3%**.

Reviews: when the listings are different products, rating is shrunk toward 4.0 for small counts, then
must be within 0.1 of the best-evidenced listing. When they are the same product (same model
across shops, or everything matching your search), only a clearly weaker rating sets a listing aside
(30+ ratings and 0.3★ below), and a listing without reviews is kept. A very high rating on very few
reviews is always rejected. Discounts:
genuine only if the genuine price is also below the listings' median; 60%+ off, or a 'was'
far above other shops' 'was' prices, is flagged inflated; a % off far above the real saving
against other shops is flagged overstated.

## Shops, search engines and price-history sites

Shops: Amazon (7 regions), Flipkart, Reliance Digital, Croma, Vijay Sales — plus any shop that
Google or DuckDuckGo finds, once you approve it. Search engines: Google, DuckDuckGo (HTML version).
Price history: PriceHistory.app, PriceBefore, BuyHatke, Smartprix, camelcamelcamel, PriceSpy. Shops with physical
stores are marked 🏬; you can also add a price from a shop you visited. Non-Amazon selectors
are best-effort and untested against live pages; product pages fall back to schema.org
JSON-LD, `itemprop`, meta tags and the largest price on screen.

## What it checks — five layers

| Layer | What | Where it comes from |
|---|---|---|
| 1 · Text & numbers | costs, offers, urgency, reviews, trials, wording, disguised ads, disclosures | one page read |
| 2 · Computed styles & geometry | button size/fill/contrast, ad-label and terms font size & contrast, toggles drawn off while on, pop-up coverage, looping urgency bars | measured in the page |
| 3 · Approved interaction tests | reload test; pop-ups that reappear or fire on leaving; history padding; your location set on the websites research opens | research tabs |
| 4 · Your own history | countdowns, stock, 'was' prices, endless deals, session-state prices, review jumps, terms drift | your visits only |
| 5 · Your reports | cancellation, refunds, fees at checkout, pressure | typed by you, tier `user-reported` |

## Detectors

| ID | Pattern | Tier |
|---|---|---|
| HR-02 | Delivery not disclosed (shops only; not when the page says it can't deliver to you) / shown only after a pincode / conditional free delivery / costs revealed later / extra fees | observed / heuristic |
| HR-03 | Offer carries conditions (card, first order, max discount) — informational, never counted as deceptive | observed |
| DP-01 | Countdown resets (reload test, or across visits) | observed / history-backed |
| DP-02 | "Only X left" unchanged 7+ days; stock count goes up between loads | history-backed / heuristic |
| DP-03 | % badge doesn't match the two prices; 'was' above every price you saw; unverified large discount | observed / history-backed / heuristic |
| DP-04 | Paid extras pre-ticked; toggle drawn off while on | observed |
| DP-06 | Sponsored placements; hidden, tiny or faint ad labels | observed / heuristic |
| DP-07 | Subscription pre-selected; Prime / membership promoted without a price | observed |
| DP-08 | Confirmshaming decline wording | observed |
| DP-09 | Accept and decline visually unequal (size, fill, contrast) | heuristic |
| DP-10 | Promotional / Prime pop-up over the page, with % of screen covered | observed |
| DP-11 | "Add X more" basket nudge | observed |
| DP-12 | Selected option's price ≠ headline; search card ≠ product page; 'from' headline | observed / heuristic |
| DP-13 | Bundle total above the items' sum; saving claimed that the numbers don't show | observed |
| DP-14 | Pack size with no unit price (Cameo Cart works one out) | observed |
| DP-15 | Urgency / activity wording; endlessly looping urgency bar; "limited time" seen for 14+ days | heuristic / observed / history-backed |
| DP-16 | Incentivised reviews; rating without breakdown; badge without criteria; review gating; date clusters; review-count jumps | observed / heuristic |
| DP-17 | Free trial without the after-price; no renewal terms; "cancel anytime" without how; first charge inside the trial; first-order-only subscription discount | observed / heuristic |
| DP-18 | No reject on first screen; unequal accept/reject; pre-ticked consent; cookie wall; double negatives; buttons that also sign you up | observed / heuristic |
| DP-19 | Close button that navigates; app wall; login wall; price behind login; repeated / exit-intent pop-ups; history padding | observed / heuristic |
| DP-20 | Fake system / virus warnings; download / play buttons inside ads | observed / heuristic |
| DP-21 | Returns, warranty, cancellation, auto-renew terms missing, collapsed, tiny or faint; restocking fee | observed |
| DP-22 | Price differs by sign-in / membership / location; price changes between loads | history-backed / heuristic |
| DP-23 | Cancellation by phone/letter only; your reports | observed / user-reported |
| DP-24 | Basket: extras, fees added at the basket, lines you didn't add from this browser | observed / heuristic |
| DP-25 | Returns, warranty, delivery or fees got worse since your last visit | history-backed |
| DP-03 | 'Was' price above the highest price on record; deal not below the usual price | third-party |
| PH-01 | Price history found (lowest / average / highest) — informational | third-party |
| MATCH | A spec you typed is not stated in the listing's title — informational | heuristic |

Tiers: `observed` = seen on the page. `history-backed` = your own visits contradict the claim.
`heuristic` = matches a known pattern, weaker evidence. `user-reported` = your own account.
`third-party` = a price-history site's own records, named in the finding; never counted as an
observed finding and never used to drop a listing.
Every finding also states **what it does not prove**.

| DP-26 | Page code: a viewer or stock number from `Math.random`; a countdown counted from the moment the page opens; urgency-message tools; hidden fields that switch an extra on | observed / heuristic |
| DP-27 | Costly terms (fees, renewal, no refund) below 9.5px, under 2.6:1 contrast or in the background's colour; the way to refuse or cancel drawn that faint | observed |
| DP-28 | Across a website's pages: countdowns that start over, one stock or viewer number everywhere, everything reduced by the same %, returns and "free delivery" that contradict each other, easy to join with no word on cancelling | observed / heuristic |
| DP-12, DP-19, DP-24 | Basket test: dearer in the basket, something added uninvited, a fee or a higher total only at checkout, an account asked for first | observed |

## The website check

**Which pages.** It starts from the home page, the page you are on and your open tabs of that website, and goes on with the links
it finds, on the same website only. Every kind of page gets its turn (returns, cancellation, offers, delivery, membership,
terms, sign-up, products, categories…) before a kind is repeated. A large shop has millions of pages, so it reads the number you
choose (10 to 300) and says how many it read of those it found.

**What is never opened:** log out, your account, orders, addresses, payments and wish list; links that would do something (add,
remove, delete, apply, redeem, unsubscribe, confirm, vote…); files; other websites. The rules are in `site-core.js`
(`whyNot`) and tested by `test/site-test.js`.

**Buttons.** A button is pressed only when its words are on the short list for the step at hand: *Add to cart*, *Checkout* /
*Proceed to buy*, *Remove*, *No thanks*, and the website's own question whether to remove. Anything with *place order*, *pay*,
*buy now*, *subscribe*, *start trial*, *join*, *sign in* or a payment service in it is never pressed, at any step
(`NEVER_PRESS`). If the only way on is such a button, the test stops there and says so. On the checkout page nothing is
pressed or typed at all. When a shop insists on a size or colour, the first available one is chosen, and named.

**The basket.** It is read before and after, so your own things in it are not reported and not touched. If the product was already
there, nothing is added. The product is taken out again even when you press *Stop*, and also when the panel is closed half-way
(the next open panel does it). If that fails, it says so in red with a button to the basket. If you are signed in at that shop, this
is your real basket, and the shop may remember it or e-mail you about it.

**Reading the code** works as in a research: see *Reading the code* below. A script file used on many pages is read once.

## Reading the code

`code-reader.js` looks for things that code can prove and a screen can't. Nothing it reads is run.

| Found in the code | Counts when | Tier |
|---|---|---|
| Viewers or stock from `Math.random` | the page shows such a number, and the code gives the random number to something named after it, puts it in one sentence with it, or writes it into that very element | observed |
| Countdown set when the page opens | the page shows a countdown, and its length is a fixed number in the code. From a script file: observed only if the countdown on the screen started from that length, else heuristic | observed / heuristic |
| Countdown that starts again at zero | the page shows a countdown | observed / heuristic |
| Countdown to midnight, every day | the countdown on the screen is the time left until midnight | observed |
| "Just bought" messages from a random list | always; observed when one is on the screen | observed / heuristic |
| Names such as `fakeVisitors` | the page shows such numbers and nothing stronger was found | heuristic |

Script files are read in tabs that a research or a website check opened, for the page you ask to verify, and for the page you show while *This
page* is open. In your other tabs they never are. A research reads at most 100 MB of them; the same file is read once for all pages. Well-known libraries, payment and statistics scripts are skipped. Code can be built so
that no reader understands it, so "nothing found" is not proof that a number is real. Tests: `test/code-test.js`.

## This page tab

- Findings for the product or basket page you are on, with its genuine price.
- **Check this whole website:** see above. The last result for each website is kept and shown again when you come back.
- **Verify this price:** searches the page's exact product name, shows you the plan, and after you
  approve runs the research with this page included. The verdict (*Lowest price found*, *Cheaper
  elsewhere*, *Not found anywhere else*…) is shown at the top of the results and under This page,
  with the numbers it is based on and what it does not prove. Also offered on pages of shops
  Cameo Cart doesn't list, once you allow that site.
- **Read this page:** on a website that is not in the shop list. Where the page shows other shops' prices, each is listed with its shop.
- **Your reports:** type what happened (cancellation, refund, checkout fee, pressure). Shown as
  `user-reported`, attributed to you, and attached to that shop's listings in research.

## Verify without a shop

- `test/model-test.js` (plain Node) — sorting a wide search into models.
- `test/cards-test.js` (Node and Playwright) — prices on results pages: the price, never an offer or a monthly rate.
- `test/code-test.js` (plain Node) — which code counts and which doesn't; give it script files to see what is found in them.
- `test/site-test.js` (plain Node) — which links may be opened, which buttons may be pressed, what pages and baskets prove.
- `test/inspect-test.js` (Node and Playwright) — page code, fine print, six kinds of basket, checkout pages; half of it checks for false alarms.
- `test/fixture.html` — a synthetic page with every pattern. It should report
  **26 / 26 detectors fired · 53 / 53 checks** (including a simulated reload test and basket).
- `test/clean.html` — an honest control page. It should report **0 observed / history-backed findings**.

## Test the whole research flow in Firefox

`test/firefox/` runs the extension in real Firefox against stand-in sites (shops, Google,
DuckDuckGo, price-history sites and fictional `.example` shops), served on your computer by
mitmproxy. Nothing goes to the real sites, and a fresh temporary Firefox profile is used.

```
pip install selenium mitmproxy
mitmdump --listen-host 127.0.0.1 -p 8899 --set connection_strategy=lazy -s test/firefox/fake_sites.py
python test/firefox/ff_e2e.py --show        # second terminal; --show opens a visible Firefox window
```

It runs twenty-four scenarios (about thirty researches and eight website checks) and checks 600 things, including (`--only=4` runs one of them):
- In every research, results appear only after every tab, web result, price-history page and store is done.
- *Dell XPS 13 16GB* — only the 3 matching web results are offered (not Galaxy Book4, Dell 15 or
  XPS 13 Plus), the best deal includes delivery and fees, unrelated listings are set aside, the fake
  'was' price is flagged from price history, and there is no click counter.
- *Aashirvaad atta 5kg*, Groceries, INR, pincode 500081 — electronics-only shops are left out,
  Amazon is searched in Grocery, 5 kg and 10 kg packs are ranked by unit price (₹/kg), OpenStreetMap
  gets only the pincode and then coordinates, the stand-in D-Mart and JioMart pages are found by
  `site:` search, their pincode answers are quoted, and the one that says "not deliverable" is not
  recommended.
- *Verify this price* on a stand-in shop page — the page is read once, compared with the others,
  and its overstated 42% discount is called out.
- *Samsung Z Fold 6* with live location (Firefox's location service pointed at a stand-in) — the
  best deal is the phone, not a case; the case, back cover, renewed and Fold5 listings are set aside;
  the "No featured offers ₹34,999" card is never recommended; no unit price on a phone; the websites'
  own "Use my current location" buttons are answered with the position rounded to about 100 m and
  their answers quoted; Amazon's pincode pop-up and reload work; the busy main Overpass server is
  replaced by a backup; the exact position never leaves the browser and history keeps no coordinates;
  an opened listing stays open through redraws and re-sorting.
- *LG 7 kg front load washing machine* — no ₹/kg unit price; *Stop using it* deletes the position.
- *Macbook Air M4 16GB RAM*, without and with a pincode — comparison, news and blog pages are not treated
  as shops; an Amazon page that can't ship to the selected location is quoted and not recommended, and is
  recommended once the pincode it does ship to is set; real shops that mention Amazon stay shops.
- *Verify this price* on a comparison page and on Amazon pages that don't ship to you.
- A brand's own website whose only prices are a late-loading box of other shops, and an unlisted shop with raised paise.
- *CORSAIR Vengeance 32GB RAM (1x32GB) DDR5 5200MHz …C40* — only that module is accepted: the 6000MHz, DDR4,
  2x16GB, white and 5600MHz ones are set aside with the reason, also when only the product page tells them apart.
- In every research: one window, your page stays in view, every research tab is closed after, yours are kept.
  Also refusing the wide access, Stop, Reset, tabs kept open, and a restart in between.
- *Check pages* — Amazon's "Continue shopping" page and a shop's "Pardon Our Interruption" are quoted, not read as products.
- *Real layouts* — pages and results built like Flipkart's, Croma's and Reliance Digital's real ones, with a made-up brand: every fault
  listed under 3.3.1, and pages where a finding must still be made (a wrong % off, a real "Out of stock").
- *Loose typing* — "best mac book air m4 16gb for students" where only the M5 is sold, and "sonra 7kg washng machine under 40000".
- *Whole websites* — a stand-in shop full of tricks (each must be found), an honest one (nothing may be found), one that wants a size,
  asks "Are you sure?" and wants a sign-in, and one with only *Buy now*. The request log proves that log out, orders and "empty
  cart" were never opened, nothing was ordered, no form was sent, and the product left the basket again, also after *Stop*.
- *One 32GB stick* where everyone else sells two 16GB sticks: "Not found anywhere else", and no kit is called the best deal.
- *Code in script files* — a shop whose random viewers and restarting countdown are in a compressed file on another website (found), one with
  real numbers and look-alike code (nothing found), and one without such numbers (its file is never fetched). No cookie is sent with a file.
- *Financial helper* — the guide's sample table gives the guide's answers; the converter works with its first
  service down, says so with all of them down, and never shows a number without a rate.

It prints `ALL CHECKS PASSED` and exits 0. Screenshots go to `cameo-test-output/`. Set `FIREFOX` / `GECKODRIVER` to use a
particular binary.

## Never claims

Intent or fraud; true stock; review authenticity; legality; anything about email, app or
phone flows you did not audit yourself; lawsuits or news as page facts; a guessed number.

## Not built

Bing and other engines, community deal feeds, Keepa, AI, automated CI, converting
research prices to another currency (they stay as the shop shows them), store opening hours, in-store stock. Stock is not taken from
price-history sites (they don't record stock counts); stock claims are checked by the reload test
and across your own visits (DP-02).

## Honesty rules

- Unknown is never shown as `0`. It shows `Not disclosed`.
- History checks need repeated visits; they do not fire on a first visit.
- Your reports are labelled `user-reported` and never shown as observed.
- No affiliate tags. Links are the retailer's own URL, unchanged.

## Network

Pages load because you approved or opened them, or because an approved research task opened or
reloaded them. The only requests Cameo Cart makes itself are about your location, currency rates and script files:
- **Use my live location**: your position, rounded to about 100 m, goes to `nominatim.openstreetmap.org`
  to name your area and pincode.
- **Nearby stores** (after you approve the plan): your pincode goes to `nominatim.openstreetmap.org`
  (and, if it doesn't know it, to India Post's `api.postalpincode.in`) to find its area, cached for
  30 days; with live location nothing is looked up. The area's coordinates (rounded to about 100 m)
  go to `overpass-api.de`, or when it is busy to `overpass.private.coffee` / `overpass.kumi.systems`,
  or to `nominatim.openstreetmap.org` as a search for each chain's name in that area.
- **Currency converter**: when you open it, one table of all rates from `open.er-api.com`
  ([ExchangeRate-API](https://www.exchangerate-api.com)), else [currency-api](https://github.com/fawazahmed0/exchange-api)
  (`cdn.jsdelivr.net`, `latest.currency-api.pages.dev`), else [Frankfurter](https://frankfurter.dev)
  (`api.frankfurter.dev`). Kept for 12 hours. Your amount and currencies are not sent.

No cookies are sent. The chain websites then load in tabs like any other research page. A website
in a research tab gets your rounded position only when Cameo Cart pressed its "Use my current
location" button and the website then asked for it.
Your search words go to Google and DuckDuckGo only because those searches open in tabs,
exactly as if you had typed them there; turn the engine chips off to avoid that.

- **Script files** (up to 10) of each page in a tab a research or website check opened, of the page being verified and of the page shown under *This page*: fetched once more from the address the page itself loaded them from, without cookies and without saying
  which page they are for.

## Storage

`browser.storage.local` only: `cc.items` (1000 items; 90 prices each with session state;
stock, countdown, urgency, review-count and terms history), `cc.task`, `cc.inspect`
(current inspection, web results chosen and skipped), `cc.readings` (readings of inspected,
web-result and price-history tabs), `cc.inject` (tabs of the current task that get the reader
injected; emptied when the research ends, on Cancel and Reset), `cc.history` (50, with web listings and price history),
`cc.reports` (your reports), `cc.nearby` (the store list for the current task), `cc.geo` (pincode →
area, 30 days), `cc.driver` (which open console drives the research), `cc.added` (your
add-to-basket clicks, 7 days), `cc.settings` (including your pincode, type and currency),
`cc.live` (your live position, its area and pincode; until you press *Stop using it* or delete all data;
never in history),
`cc.gate` (tabs showing a check or error page: its sentence and address, a day at most), `cc.helper` (what you entered in the Financial helper), `cc.rates` (the last currency table),
`cc.site`, `cc.siteStop`, `cc.siteBeat`, `cc.siteTabs` (the website check that is running), `cc.siteChecks` (the last result for
each of 30 websites),
`cc.lastTab`, `cc.diag`. `browser.storage.session` holds one random mark, so that tabs are never closed by a number
from before a restart.
Export, merge-only import, and Delete all data are in Settings. Uninstall clears everything.

## Known limits
- The website check needs the panel open. Checkout pages inside another website's frame, and steps after a sign-in or an address, are
  not seen. A shop that shows a check page ("Are you a human?") is left alone after two of them.
- Baskets differ on every website. When no *Add to cart*, *Remove* or *Checkout* button is recognised, the test stops and says where.
- A "Where to buy" box that a brand's page loads as a separate embedded page (an iframe), or shows only after you press a
  button, is not read until its prices stand on the page itself.

Selectors are best-effort. Shops change markup and A/B test layouts. If a detector or
the results list stops working, update the selector lists in `detectors.js` /
`content.js`. Each detector is wrapped so one failure does not break the others.
The reload test needs the sidebar open for about a minute after the product pages load.
Google and DuckDuckGo change their result markup; if no web results are read, update
`extractEngine()` in `content.js`. If Google shows a consent or “unusual traffic” page, complete
it in that tab within 45 seconds, or open Google yourself, complete it and search again. Price-history pages are read from their text and tables; a site
that draws prices only in a chart image can't be read and says so. OpenStreetMap's store data is
contributed by volunteers and can be incomplete or out of date, so a store near you may be missing;
the *Stores near* card links to a map search to check. Location buttons and pincode boxes differ on
every website; setting your location is best-effort and says so when it finds no button, no box or no
answer. A website that asks for your location as soon as it loads (before its button is pressed) gets
Firefox's own prompt in that tab instead, which you can answer there. Live location is as good as
Firefox's location service on your computer (Windows and macOS need location services on for Firefox). Web-result pages are read with
the same generic rules as other shops, so their readings are best-effort. The stand-in Firefox
test passed here; the live Google, DuckDuckGo, shop, price-history, chain-store, Samsung and
OpenStreetMap sites, and a real location service, could not be reached
from the build machine, so the first live run is yours — Diagnostics shows what was read.

## License

MIT.
