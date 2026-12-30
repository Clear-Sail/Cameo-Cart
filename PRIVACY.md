# Privacy — Cameo Cart

## What we collect
Nothing. No server, no account, no analytics, no crash reporting, no telemetry.
The developers receive no data about you or your browsing.

## What stays on your device
In Firefox's local extension storage: product URL, title and site; prices you
saw with timestamps and whether you appeared signed in, a member, and the
delivery location the page showed (to compare prices across those states);
stock, countdown, review-count and terms readings; findings from each visit;
your research tasks, the product pages they inspected, the Google / DuckDuckGo
results they read, the price-history figures they read, and their results;
products you added to a basket (7 days, to compare with the basket); reports
you type; your settings, including the pincode, product type and currency you chose;
the area a pincode belongs to (30 days, so it isn't looked up again) and the stores
found near it for the current task; what you enter in the *Financial helper* (your
comparison list, budget and the other boxes) and the last currency table it downloaded; the address and sentence of a check or error page a shop shows
("Continue shopping"), a day at most; and, if you pressed *Use my live location*, your
position, its area and pincode (until you press *Stop using it* or delete all data).
Your position is never put in history, and a finished research task keeps no
coordinates. This never leaves your device and is not synced, except the location
lookups described below.

## Features you switch on yourself
- **Capture active page / Auto-save product pages** (Financial-Helper): title, price, photo address, web address and time of
  a product page, on this device only. Auto-save is off until you tick it; it then looks for product data on every
  website you visit.
- **Order pages:** the web address, title, status and delivery date of an order page you save, on this device only.
- **Product photos** in the results load from the shop's own server, which therefore sees a request from you.

## The website check
Runs when you press *Check this whole website*, or as part of a research plan you approved (*Whole websites*; *Basket and checkout
test*, on unless you untick it).
- It opens pages of that website in tabs of its own, with your cookies, as if you had clicked the links. The website can see those visits.
  Pages about your account, orders, addresses and payments, and links that would do something, are not opened.
- It uses the addresses of the tabs you have open on that website to include those pages. It does not read or touch your tabs for this.
- **Your location:** if you gave a pincode or live location, it is set in that shop first, as on product pages, and the shop may remember it.
- **Basket test:** one product is put in that shop's basket and taken out again. If you are signed in, it is your real basket: the
  shop knows it, and may remember it or write to you about it. The checkout page is opened and read, and can show your address or the
  end of a card number. Of that page only the amounts and the findings are kept; e-mail addresses, phone numbers and other long
  numbers are cut out of them. Nothing is typed, and no form is sent apart from *Add to cart*, *Checkout* and *Remove*.
- Kept on this device: the last result for each of 30 websites (pages read, findings, amounts), and a short form in History. *Delete all
  data* removes them.

## What it reads
Only pages on the shop sites listed in the manifest, Google and DuckDuckGo
search pages and price-history pages opened by a research task you approved,
and shop pages from those search results. Firefox requires each grant; it is not
automatic. With *Approve once* (on by default) the approval of a research asks
Firefox for access to **all websites**, because the shops Google and DuckDuckGo will
find are not known yet. That access is used only for the tabs a research opens, and
for the page you ask it to verify; no other page of yours is read. Refuse it, or turn
*Approve once* off, and only the named sites are asked for, then the found shops in a
second prompt. Settings → Site access takes it back. Search-engine, price-history and
other shops' pages are read only in tabs the current research or website check opened, never in your own tabs.
It reads visible page content: titles, prices, struck-through prices,
availability, delivery text, add-on checkboxes, sponsored labels, subscription
prompts, buttons, pop-ups, search-result cards, basket lines, review dates,
trial and renewal text, consent banners, and the on-screen size, colour and
contrast of buttons and terms, and the scripts written into the page. It notes that you clicked or pressed a key, never
what you typed (to tell pop-ups you opened from ones that appeared on their own).
When you press *Verify this price* or *Read this page*, the page you are on is read, like any shop
page; it is not reloaded or typed into. On a website outside the shop list Firefox first asks for access to
that website. Until you leave or reload the page it is read again when its content changes (prices often load late).
What was read is kept on this device like any page of a listed shop.

During research it opens product pages from the results in tabs of the window you
are using, behind your page, and, if the reload test is on, reloads each once. When all
is read it closes the tabs it opened, and no others. It never signs in. On these product
pages the one exception to "never clicks or fills in" is your location (the website check above has its own tabs),
when you set a pincode or live location and the location option is on, and only on
product pages the research task opened (never in your own tabs):
- if the page has its own "Use my current location" / "Detect my location" button, it
  presses it, and when that website then asks Firefox where you are, the answer is your
  live position rounded to about 100 m (given only in that tab, only while that page is open);
- otherwise it types your pincode into the page's own pincode / delivery box (opening the
  page's "Deliver to" or "Change pincode" control first if needed) and presses its Check
  or Apply button.

Then it reads what the page says about delivery or availability. Nothing else is typed.
A website may remember the location set, as it would if you had set it yourself. Turn the
option off in the plan options to stop it. From search-engine pages it reads result
titles, links, snippets and whether a result is marked as an ad; from price-history
pages it reads the page title and the lowest, average, highest and current prices shown.

The `tabs` permission lets the sidebar see the address of the tab you are on,
so it can tell whether it is a supported shop. It is not stored or sent.

## What it sends over the network
Pages load because you approved or opened them. When Google or DuckDuckGo is selected, the search opens in a tab,
so those sites receive your search words exactly as if you had typed them there,
and the same goes for the “price history” search on DuckDuckGo and the shop and
price-history pages that research opens. Turn the engine chips and the price-history
option off to keep a search to the listed shops.

The extension itself makes requests only about your location, script files and currency rates:
- when you press **Use my live location**: Firefox's own location service finds your
  position (as it would for any website you allow), then that position **rounded to
  about 100 m** goes to `nominatim.openstreetmap.org` (OpenStreetMap) to name your area
  and pincode;
- for **nearby stores**, after you approve the plan: your **pincode** goes to
  `nominatim.openstreetmap.org` to find its area — once per pincode in 30 days — and, only
  if OpenStreetMap doesn't know it, to India Post's public pincode directory
  (`api.postalpincode.in`); with live location this step is skipped;
- the area's **coordinates, rounded to about 100 m**, and the radius you chose go to
  `overpass-api.de` to list stores of the chains for your product type; when it is busy, to
  the backup Overpass servers `overpass.private.coffee` and `overpass.kumi.systems`, or as a
  search for each chain's name in that area to `nominatim.openstreetmap.org`;
- for each page in a tab that a research or website check opened, the page you ask to verify, and the page you show while *This page* is
  open: up to 10 of the **script files** that page has loaded are requested once more from the
  same addresses, without cookies and without a referrer, and read as text. Only what was found is kept. In your other tabs this never happens;
- when you open the **currency converter**, or press *Update rates* there: one table with the
  rates of all currencies is downloaded from `open.er-api.com` (ExchangeRate-API) or, if it doesn't
  answer, from `cdn.jsdelivr.net` or `latest.currency-api.pages.dev` (currency-api), or
  `api.frankfurter.dev` (Frankfurter). The request is the same for everyone: your amount and the
  currencies you chose are not in it. It is kept and used again for 12 hours.

No cookies, name, email or search words are sent with them. Store websites that research
opens receive your search words, and (with the location option) your pincode or your
rounded position, as if you had used them yourself. Leave the pincode box empty and live
location off to skip all of this.

## Permissions you can give later
- Site access for the shops, search engines and stores in a plan, or for all websites with *Approve once*, asked at Approve.
- **Location** (`geolocation`, optional): asked only when you press *Use my live location*;
  *Stop using it* or *Delete all data* gives it back.

- Access to one website, asked when you press *Read this page*, *Verify this price* or *Check this whole website*.

## Outbound links
The retailer's own URL, exactly as it appears. No affiliate codes, no tracking
parameters, no redirects added.

## Your controls
Export JSON, merge-only import (import never deletes), Delete all data, per-site
revoke in Settings, Stop on every research task, and uninstall — which clears
the storage.

## Children
No personal data is collected from anyone, including children.

## Contact
Open an issue in the project's GitHub repository.
