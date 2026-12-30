/* Cameo Cart — code-reader.js v3.8.0. Reads the code of a page: the scripts inside it and the script files it loads.
   Pure text in, facts out; nothing is run. It looks for a few things that code can prove and a screen can't:
     viewers  the number of people "viewing" or "buying" comes from a random-number command
     stock    the number "left in stock" does
     popup    "someone just bought" messages are put together from a random name or place
     timer    a countdown's end is worked out from the moment the page is opened, with a fixed length
     restart  a countdown is set back to its start when it reaches zero
     daily    a countdown ends at midnight of whatever day you are looking
     place    a random number is written into a place of the page (by its id or class); the page then shows what stands there
     fake     the code itself speaks of fake, simulated or random visitors, stock or sales
   Shop scripts are megabytes long and full of harmless random numbers and timers (ids, tests, animations, log-in time-outs).
   So a random number counts only when it is given to something named after viewers or stock, or stands in one statement with such
   words; a timer only with a fixed length and a countdown's name. What can't be told apart is left alone. */
var CameoCode = (function () {
  "use strict";
  var MAXLEN = 6000000;
  function squeeze(s, n) { s = String(s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; }
  function around(c, i, len, before, after) { return squeeze((i > before ? "…" : "") + c.slice(Math.max(0, i - before), i + len + after), 170); }
  /* the value given to a name: from "=" or ":" to the end of that value, not into the next one */
  function valueAt(c, i, max) { var d = 0, q = null, j = i; for (; j < c.length && j - i < max; j++) { var x = c[j]; if (q) { if (x === "\\") j++; else if (x === q) q = null; continue; }
      if (x === '"' || x === "'" || x === "`") { q = x; continue; } if (x === "(" || x === "[" || x === "{") d++; else if (x === ")" || x === "]" || x === "}") { d--; if (d < 0) break; } else if (d === 0 && (x === ";" || x === ",")) break; }
    return c.slice(i, j); }
  /* the statement around a place in the code */
  function statement(c, i, max) { var a = i, b = i; while (a > 0 && i - a < max && c[a - 1] !== ";" && c[a - 1] !== "{" && c[a - 1] !== "\n") { if (c[a - 1] === "}" && c[a - 2] !== ")") break; a--; }
    while (b < c.length && b - i < max && c[b] !== ";" && c[b] !== "\n") b++; return c.slice(a, b); }
  function each(c, re, fn) { re.lastIndex = 0; var m, n = 0; while ((m = re.exec(c)) && n++ < 4000) { if (fn(m) === false) return; if (m.index === re.lastIndex) re.lastIndex++; } }

  var RAND = /Math\s*\.\s*random\s*\(\s*\)/, WHO = /(?:viewers?|viewing|watchers?|watching|shoppers|visitors?(?:count|now|online|num\w*)?|onlineusers|liveusers|livecount|peoplecount|peopleviewing|viewcount|currentviewers|buyers|soldcount|recentsales)/i,
      LEFT = /(?:stock_?left|left_?in_?stock|items_?left|units_?left|qty_?left|pieces_?left|stock_?count|remaining_?stock|stock_?remaining|low_?stock|stock_?qty|fake_?stock|stock)/i,
      NOT_IT = /(?:id|ids|key|token|hash|uuid|guid|seed|rate|sampl\w*|nonce|slug|url|index|idx|chart|test|variant)$/i,
      SAY_WHO = /\b(?:people|others|shoppers|users|customers|visitors)\b[^"'`]{0,50}\b(?:view|watch|look|bought|buying|in (?:their )?(?:cart|basket|bag))|\b(?:are )?(?:viewing|watching|looking at) (?:this|it)\b/i,
      SAY_LEFT = /\bonly\b[^"'`]{0,30}\bleft\b|\bleft in stock\b|\b(?:items?|units?|pieces?) (?:left|remaining)\b|\bin stock\b/i;

  /* small functions that only hand back a random number: r(12,40) */
  function helpers(c) { var out = {};
    function add(m, name, body) { if (/toString\s*\(\s*(?:16|32|36)|charAt|substr|slice|\[|["'`]/.test(body)) return; (out[name] = out[name] || []).push(m.index); }
    each(c, /function\s+([\w$]+)\s*\([^()]{0,40}\)\s*\{\s*return\s+([^{};]{0,140}?Math\s*\.\s*random\s*\(\s*\)[^{};]{0,140})/g, function (m) { add(m, m[1], m[2]); });
    each(c, /([\w$]+)\s*[=:]\s*function\s*[\w$]*\([^()]{0,40}\)\s*\{\s*return\s+([^{};]{0,140}?Math\s*\.\s*random\s*\(\s*\)[^{};]{0,140})/g, function (m) { add(m, m[1], m[2]); });
    each(c, /([\w$]+)\s*[=:]\s*(?:\([^()]{0,40}\)|[\w$]+)\s*=>\s*([^{};]{0,140}?Math\s*\.\s*random\s*\(\s*\)[^{};]{0,140})/g, function (m) { add(m, m[1], m[2]); });
    return out; }
  /* does this value contain a random number, directly or through such a small function? */
  function random(v, at, H) { if (RAND.test(v)) return !/toString\s*\(\s*(?:16|32|36)|<\s*(?:0?\.\d+|[\w$.]*(?:rate|sampl)\w*)/i.test(v); var ok = false;
    each(v, /([\w$]+)\s*\(/g, function (m) { var h = Object.prototype.hasOwnProperty.call(H, m[1]) && H[m[1]]; if (!h) return; /* minified one-letter names are used again and again: only near where it is defined */
      if (m[1].length > 2 || h.some(function (p) { return Math.abs(p - at) < 4000; })) { ok = true; return false; } }); return ok; }
  function named(c, H, words, kind, out) {
    each(c, new RegExp(words.source + "[\\w$]{0,16}[\"']?\\s*[=:](?!=)", "gi"), function (m) {
      var a = m.index; while (a > 0 && /[\w$]/.test(c[a - 1]) && m.index - a < 24) a--;
      var name = c.slice(a, m.index + m[0].length).replace(/["'\s=:]+$/, ""); if (NOT_IT.test(name) || /^(?:page|re|pre|over|inter)view/i.test(name)) return;
      var v = valueAt(c, m.index + m[0].length, 220); if (!random(v, m.index, H)) return;
      out.push({ kind:kind, at:squeeze(c.slice(a, m.index + m[0].length) + v, 170) }); return false; }); }
  function said(c, H, re, kind, out) {   /* el.textContent = r(8,30) + " people are viewing this" */
    if (out.some(function (f) { return f.kind === kind; })) return;
    each(c, new RegExp(re.source, "gi"), function (m) { var s = statement(c, m.index, 260); if (!random(s, m.index, H)) return; out.push({ kind:kind, at:squeeze(s, 170) }); return false; }); }

  /* a whole number, not the bare 0.37 that decides or draws something */
  function whole(v) { return !RAND.test(v) || /Math\s*\.\s*(?:floor|round|ceil|trunc)|~~|\|\s*0|parseInt|toFixed/.test(v); }
  /* things that hold a random number (var n = …, this.n = …, [n, setN] = useState(…)), and where they end up: beside the words
     "people are viewing", or in an element of the page */
  function holders(c, H) { var out = [];
    each(c, /(?:^|[^\w$])((?:this\.|self\.)?[A-Za-z_$][\w$]*)\s*=(?![=>])/g, function (m) { var at = m.index + m[0].length, v = valueAt(c, at, 160); if (/^\s*(?:function|\(|[\w$]+\s*=>|class|new\b)/.test(v) && /=>|function/.test(v)) return; if (!RAND.test(v) && !/[\w$]\s*\(/.test(v)) return; if (NOT_IT.test(m[1]) || !random(v, at, H) || !whole(v) || /\[/.test(v)) return; out.push({ n:m[1], i:m.index, v:v }); if (out.length > 400) return false; });
    each(c, /\[\s*([A-Za-z_$][\w$]*)\s*,\s*[\w$]+\s*\]\s*=\s*[^;=]{0,30}?useState\)?\s*\(/g, function (m) { var at = m.index + m[0].length, v = valueAt(c, at, 200); if (random(v, at, H) && whole(v)) out.push({ n:m[1], i:m.index, v:v }); });
    return out; }
  function places(c, H, out) {
    var V = holders(c, H), esc = function (n) { return n.replace(/[$.]/g, "\\$&"); }, vars = {}, got = {};
    V.forEach(function (h) { var part = c.slice(h.i, h.i + (h.n.length > 2 ? 5000 : 1800)); [["viewers", SAY_WHO], ["stock", SAY_LEFT]].forEach(function (k) { if (got[k[0]] || out.some(function (f) { return f.kind === k[0]; })) return;
        var m = null; each(part, new RegExp("(?:^|[^\\w$.])" + esc(h.n) + "\\s*[,+})]+\\s*(?:[\"'`]|</?[a-z]+>)?([^\"'`]{0,70})", "g"), function (x) { if (k[1].test((k[0] === "stock" ? "only 1" : "9 ") + x[1])) { m = x; return false; } });
        var before = k[0] === "stock" && part.match(new RegExp("[\"'`]([^\"'`]{0,30}\\bonly\\b[^\"'`]{0,8})[\"'`]?\\s*[,+${]+\\s*" + esc(h.n) + "(?![\\w$])", "i"));
        if (m || before) { got[k[0]] = 1; out.push({ kind:k[0], at:squeeze(h.n + "=" + h.v + " … " + (m || before)[0].replace(/^[^\w$"'`]/, ""), 170) }); } }); });
    each(c, /([A-Za-z_$][\w$]*)\s*=\s*(?:document\s*\.\s*(getElementById|querySelector|getElementsByClassName)|(?:\$|jQuery))\s*\(\s*["'`]([^"'`]{1,80})["'`]\s*\)/g, function (m) { vars[m[1]] = { sel:m[2] === "getElementById" ? "#" + m[3] : m[2] === "getElementsByClassName" ? "." + m[3] : m[3], i:m.index }; });
    var n = 0, held = function (v, at) { return random(v, at, H) && whole(v) || V.some(function (h) { return at > h.i - 200 && at - h.i < (h.n.length > 2 ? 6000 : 1800) && new RegExp("(?:^|[^\\w$.\"'`-])" + esc(h.n) + "(?![\\w$])").test(v); }); };
    each(c, /(?:(?:document\s*\.\s*(getElementById|querySelector|getElementsByClassName)|(?:\$|jQuery))\s*\(\s*["'`]([^"'`]{1,80})["'`]\s*\)(?:\[\d\])?|([A-Za-z_$][\w$]*))\s*\.\s*(?:(?:innerHTML|innerText|textContent)\s*=(?!=)|(?:html|text)\s*\()/g, function (m) {
      var sel = m[2] ? (m[1] === "getElementById" ? "#" + m[2] : m[1] === "getElementsByClassName" ? "." + m[2] : m[2]) : (Object.prototype.hasOwnProperty.call(vars, m[3]) ? vars[m[3]].sel : null); if (!sel) return;
      var at = m.index + m[0].length, v = valueAt(c, at, 200); if (!held(v, at)) return; out.push({ kind:"place", sel:sel, at:squeeze(m[0] + v, 170) }); if (++n >= 12) return false; }); }

  /* names a countdown has; the last ones are used for much else and need a countdown's words close by */
  var CLOCK = /(?:count_?down\w*|deal_?end\w*|offer_?end\w*|sale_?end\w*|end_?time\w*|end_?date\w*|deadline\w*|time_?left\w*|time_?remaining\w*|remaining_?(?:time|seconds|secs|minutes)\w*|seconds_?left\w*|minutes_?left\w*|target_?(?:date|time)\w*)/i, LOOSE = /(?:\bend|\bends|expir\w*|\btimer|\btarget|\bduration|\btotal_?seconds|\bseconds|\bminutes)/i,
      CLOCK_WORDS = /count_?-?down|time_?left|offer[- _]?ends|deal[- _]?ends|sale[- _]?ends|hurry|limited[- _]time|ends in/i, OTHER_CLOCK = /session|token|cookie|cache|\bttl\b|auth|refresh|otp|resend|retry|throttle|debounce|poll|heartbeat|analytics|idle|log-?out|toast|snackbar|carousel|slide/i;
  var NOW = "(?:Date\\s*\\.\\s*now\\s*\\(\\s*\\)|\\+?\\s*new\\s+Date(?:\\s*\\(\\s*\\))?(?:\\s*\\)?\\s*\\.\\s*(?:getTime|valueOf)\\s*\\(\\s*\\))?)", NUM = "\\(?\\s*\\d[\\d.e]*(?:\\s*\\*\\s*\\d[\\d.e]*)*\\s*\\)?";
  function product(s) { var n = 1; String(s).replace(/[()\s]/g, "").split("*").forEach(function (x) { if (x) n *= parseFloat(x); }); return n; }
  /* → the length in ms, true when it is fixed but its length isn't clear, or false */
  function fixed(c, v, at) {   /* now + a fixed length: numbers only, or a name that is itself given a number close by. A length sent by the shop is no evidence */
    var m = v.match(new RegExp(NOW + "\\s*\\+\\s*(" + NUM + ")(?!\\s*[*\\w$.(])")) || v.match(new RegExp("(" + NUM + ")\\s*\\+\\s*" + NOW)); if (m) return product(m[1]) || true;
    m = v.match(new RegExp(NOW + "\\s*\\+\\s*\\(?\\s*(?:\\d[\\d*\\s]*\\*\\s*)?([A-Za-z_$][\\w$]*)\\s*\\*\\s*\\d")); if (m) { var near = c.slice(Math.max(0, at - 2500), at + 2500), n = m[1].replace(/\$/g, "\\$"); return new RegExp("(?:^|[^\\w$.])" + n + "\\s*[=:]\\s*\\d+(?:\\s*\\*\\s*\\d+)*\\s*[;,\\n)}]").test(near); }
    return false; }
  function clocks(c, out) {
    var done = false;
    [CLOCK, LOOSE].forEach(function (re, loose) { if (done) return;
      each(c, new RegExp(re.source + "[\"']?\\s*=(?!=)", "gi"), function (m) {
        var at = m.index, w = c.slice(Math.max(0, at - 500), at + 700), close = c.slice(Math.max(0, at - 90), at + 160); if (OTHER_CLOCK.test(close) || (loose && !CLOCK_WORDS.test(w))) return;
        var v = valueAt(c, at + m[0].length, 160);
        var ms = fixed(c, v, at); if (ms) { if (ms !== true && (ms < 30000 || ms > 172800000)) return; out.push({ kind:"timer", secs:ms === true ? null : Math.round(ms / 1000), at:around(c, at, m[0].length + v.length, 10, 0) }); done = true; return false; }
        /* timeLeft = 900, counted down one by one */
        if (/^\s*\d+(?:\s*\*\s*\d+)*\s*$/.test(v)) { var secs = 1; v.split("*").forEach(function (x) { secs *= parseFloat(x); }); var nm = m[0].replace(/["'\s=]+$/, "").replace(/\$/g, "\\$"), ahead = c.slice(at, at + 1600);
          if (secs >= 30 && secs <= 172800 && /setInterval|setTimeout|requestAnimationFrame/.test(ahead) && new RegExp("(?:--\\s*" + nm + "|" + nm + "\\s*--|" + nm + "\\s*-=\\s*1|" + nm + "\\s*=\\s*" + nm + "\\s*-\\s*1)", "i").test(ahead)) { out.push({ kind:"timer", at:around(c, at, m[0].length + v.length, 10, 60) }); done = true; return false; } } }); });
    each(c, /\.\s*set(?:Minutes|Hours|Seconds)\s*\(\s*[\w$.()\s]{0,40}?get(?:Minutes|Hours|Seconds)\s*\(\s*\)\s*\+\s*\d+/g, function (m) { if (done) return false; var w = c.slice(Math.max(0, m.index - 300), m.index + 500); if (OTHER_CLOCK.test(c.slice(Math.max(0, m.index - 90), m.index + 160)) || !(CLOCK_WORDS.test(w) || CLOCK.test(w))) return; out.push({ kind:"timer", at:around(c, m.index, m[0].length, 40, 20) }); done = true; return false; });
    /* new Date().setHours(23,59,59): the end of today, every day anew */
    each(c, /\.\s*setHours\s*\(\s*(?:23\s*,\s*59|24\s*,\s*0)/g, function (m) { var w = c.slice(Math.max(0, m.index - 600), m.index + 900); if (OTHER_CLOCK.test(c.slice(Math.max(0, m.index - 90), m.index + 160)) || !(CLOCK_WORDS.test(w) || CLOCK.test(w)) || !/setInterval|setTimeout|requestAnimationFrame|getTime|Date\.now/.test(w)) return; if (/date-?picker|calendar|isSameDay|filter/i.test(w)) return; out.push({ kind:"daily", at:around(c, m.index, m[0].length, 60, 20) }); return false; });
    /* the timer everyone copies: if (--timer < 0) { timer = duration; } */
    each(c, /(?:--\s*)?([\w$]+)\s*(?:--)?\s*<=?\s*0\s*\)\s*\{?\s*([\w$]+)\s*=\s*([A-Za-z_$][\w$]*)\s*[;})]/g, function (m) { if (m[1] !== m[2] || m[1] === m[3] || /^(?:null|undefined|false|true|this)$/.test(m[3])) return; var w = c.slice(Math.max(0, m.index - 700), m.index + 300); if (!/--/.test(m[0]) || !/setInterval/.test(w) || !/% ?60/.test(w) || OTHER_CLOCK.test(w)) return; out.push({ kind:"restart", at:around(c, m.index, m[0].length, 10, 10) }); return false; });
    each(c, /([\w$]+)\s*<=?\s*0\s*\)\s*\{?[^{}]{0,90}?\b([\w$]+)\s*=\s*\d+(?:\s*\*\s*\d+)*(?![\w$.])/g, function (m) { if (m[1] !== m[2] || !(CLOCK.test(m[1]) || /^(?:seconds|minutes|timer|time|t|s)$/i.test(m[1]))) return; var v = parseFloat(m[0].slice(m[0].lastIndexOf("=") + 1)); if (!(v > 0)) return;
      var w = c.slice(Math.max(0, m.index - 500), m.index + 500); if (OTHER_CLOCK.test(c.slice(Math.max(0, m.index - 120), m.index + 160)) || !(CLOCK_WORDS.test(w) || CLOCK.test(m[1]))) return; out.push({ kind:"restart", at:around(c, m.index, m[0].length, 10, 10) }); return false; }); }

  function read(text) {
    var c = String(text || "").slice(0, MAXLEN), out = []; if (c.length < 10) return out;
    if (/Math\s*\.\s*random/.test(c)) { var H = helpers(c); named(c, H, WHO, "viewers", out); said(c, H, SAY_WHO, "viewers", out); named(c, H, LEFT, "stock", out); said(c, H, SAY_LEFT, "stock", out); places(c, H, out);
      each(c, /([\w$.]*(?:names?|cit(?:y|ies)|buyers?|customers?|locations?|people|places|states)[\w$]*)\s*\[\s*(?:Math\s*\.\s*(?:floor|round)|~~|parseInt|[\w$]+)\s*\(+[^\]]{0,60}/gi, function (m) { var v = m[0]; if (!random(v.slice(v.indexOf("[") + 1), m.index, H)) return; if (!/\b(?:just |recently )?(?:bought|purchased|ordered)\b|\bsomeone (?:in|from)\b/i.test(c.slice(Math.max(0, m.index - 1500), m.index + 1500))) return;
        out.push({ kind:"popup", at:around(c, m.index, m[0].length, 20, 40) }); return false; }); }
    clocks(c, out);
    [/\b(?:fake|dummy|simulated?|random)[_-]?(?:visitors?|viewers?|views|stock|sales?|orders?|purchases?|buyers?|notifications?|people)(?![a-z])\w{0,20}/gi, /[a-z_$](?:Fake|Dummy|Simulated?|Random)(?:Visitors?|Viewers?|Views|Stock|Sales?|Orders?|Purchases?|Buyers?|Notifications?|People)(?![a-z])/g].some(function (re) { var hit = false;
      each(c, re, function (m) { out.push({ kind:"fake", at:around(c, m.index, m[0].length, 30, 50) }); hit = true; return false; }); return hit; });
    return out; }

  /* the script files of a page worth reading: the shop's own code and message tools first, well-known libraries never */
  var LIB = /(?:jquery|react|angular|vue(?:\.|-)|bootstrap|polyfill|core-?js|lodash|moment|swiper|slick|lazysizes|analytics|gtag|gtm|googletag|google-?analytics|fbevents|facebook|hotjar|clarity|newrelic|\bnr-|sentry|bugsnag|recaptcha|hcaptcha|gstatic|maps\.google|stripe|paypal|razorpay|klarna|adsbygoogle|doubleclick|criteo|optimizely|segment|mixpanel|amplitude|onetrust|cookielaw|cookiebot|webengage|moengage|clevertap|datadog|akamai|mpulse|appdynamics|fullstory|youtube|vimeo|zendesk|intercom|service-?worker)/i,
      TOOL = /(?:hextom|hurrify|beeketing|sales-?pop|provesrc|useproof|usefomo|nudgify|fera\.ai|trustpulse|wiser|cartkit|count-?down|timer|ultimatesalesboost|scarcity|urgency|stock|viewer|visitor|popup|promo|offer|deal)/i, OWN = /(?:product|pdp|theme|main|app|index|custom|shop|store|page|bundle|script|global)/i;
  function pick(urls, host, max) { var seen = {}, root = String(host || "").split(".").slice(-2).join(".");
    return (urls || []).filter(function (u) { var x; try { x = new URL(u); } catch (_) { return false; } if (!/^https?:$/.test(x.protocol) || seen[u] || u.length > 900) return false; seen[u] = 1; return TOOL.test(u) || !LIB.test(u); })
      .map(function (u, i) { var h = new URL(u); return { u:u, s:(TOOL.test(h.hostname + h.pathname) ? 6 : 0) + (h.hostname.split(".").slice(-2).join(".") === root ? 2 : 0) + (OWN.test(h.pathname) ? 2 : 0) - i * 0.01 }; })
      .sort(function (a, b) { return b.s - a.s; }).slice(0, max || 10).map(function (x) { return x.u; }); }
  return { read:read, pick:pick, MAXLEN:MAXLEN };
})();
if (typeof module !== "undefined" && module.exports) module.exports = CameoCode;
