// What the server does for the forms, done in the browser for the locked copy (web/static_copy.py): the Index page's
// date box (a weekend or holiday uses the trading day before it), its "find" box and its show buttons; the Firm page's
// ticker box. The list of trading days and tickers is encrypted like the pages (static/lookup.json).
(() => {
  "use strict";
  const KEY = "sp500-vol-key";
  const me = document.currentScript;
  const root = new URL("..", me ? me.src : location.href);       // this script lives in static/
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const savedKey = () => {                                     // as lock.js keeps it: the tab, or the device (30 days)
    try {
      const tab = sessionStorage.getItem(KEY);
      if (tab) return tab;
      const d = JSON.parse(localStorage.getItem(KEY) || "null");
      return d && d.until > Date.now() ? d.k : null;
    } catch (e) { return null; }
  };
  const norm = t => t.toUpperCase().replace(/[^A-Z0-9]/g, "");   // as the site compares tickers (BRK.B = BRK-B)
  let lookup = null;

  async function getLookup() {
    if (lookup) return lookup;
    const raw = savedKey();
    if (!raw) throw new Error("locked");
    const L = await (await fetch(new URL("static/lookup.json", root), { cache: "no-cache" })).json();
    const key = await crypto.subtle.importKey("raw", b64(raw), "AES-GCM", false, ["decrypt"]);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(L.iv) }, key, b64(L.ct));
    const text = await new Response(new Blob([pt]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    return (lookup = JSON.parse(text));
  }
  const LOOKUP_FAILED = " The list of trading days and tickers could not be opened. Reload the page and enter the " +
                        "password again.";

  // ---- Index on a date
  const form = document.querySelector('form[data-copy="index"]');
  if (form) {
    const day = form.dataset.day;
    const msg = form.querySelector(".copy-msg");
    const table = document.querySelector("table.members");
    const cols = table && table.tHead ? [...table.tHead.rows[0].cells].map(th => th.dataset.col) : [];
    const cell = (tr, name) => {
      const i = cols.indexOf(name);
      const t = i < 0 ? "" : ((tr.cells[i] || {}).textContent || "").trim();
      return t === "–" ? "" : t;                                   // the table's mark for a missing value
    };
    const SHOWS = ["all", "left", "stayed"];
    const HEADINGS = { all: d => `Every member on ${d}`, left: d => `The members on ${d} that later left`,
                       stayed: d => `The members on ${d} still in the index` };
    const WHO = { left: "later left the index", stayed: "is still in the index" };
    const pills = [...document.querySelectorAll("#members .pills a")];
    const steps = [...form.querySelectorAll(".steps a")].map(a => [a, a.getAttribute("href").split("#")[0]]);
    const findBox = form.querySelector('input[name="find"]');
    const scroll = document.querySelector("#members .members-scroll");
    let empty = null;

    const state = () => {
      const p = new URLSearchParams(location.hash.slice(1));
      const show = SHOWS.includes(p.get("show")) ? p.get("show") : "all";
      return { show, find: p.get("find") || "", from: p.get("from") || "" };
    };
    const hashFor = (show, find, from) => {
      const p = new URLSearchParams();
      if (show !== "all") p.set("show", show);
      if (find) p.set("find", find);
      if (from) p.set("from", from);
      const h = p.toString();
      return h ? "#" + h : "";
    };
    const weekday = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
    function apply() {
      const { show, find, from } = state();
      if (findBox && document.activeElement !== findBox) findBox.value = find;
      steps.forEach(([a, base]) => a.setAttribute("href", base + hashFor(show, find)));   // the day before/after keep it
      const note = document.getElementById("copy-moved");
      if (from && /^\d{4}-\d{2}-\d{2}$/.test(from) && day && from !== day) {
        const text = `${from} (${weekday(from)}) is not a trading day in the data, so the answer uses the trading ` +
                     `day before it, ${day} (${weekday(day)}).`;
        let el = note;
        if (!el) {
          form.insertAdjacentHTML("afterend", '<div class="alert info" id="copy-moved"></div>');
          el = document.getElementById("copy-moved");
        }
        el.textContent = text;
      } else if (note) note.remove();
      if (!table || !day) return;
      const f = find.trim().toLowerCase();
      let n = 0, nl = 0;
      for (const tr of table.tBodies[0].rows) {
        const left = tr.classList.contains("hi");
        const okShow = show === "left" ? left : show === "stayed" ? cell(tr, "later") === "still in the index" : true;
        const ok = okShow && (!f || cell(tr, "ticker").toLowerCase().includes(f) ||
                              cell(tr, "company").toLowerCase().includes(f));
        tr.hidden = !ok;
        if (ok) { n += 1; if (left) nl += 1; }
      }
      pills.forEach((a, i) => {
        const on = SHOWS[i] === show;
        a.classList.toggle("on", on);
        if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
      });
      const h2 = document.querySelector("#members h2");
      if (h2) h2.textContent = HEADINGS[show](day);
      const cap = document.querySelector("#members p.cap.shown");
      if (cap) {
        cap.textContent = `${n} shown` + (nl ? `, ${nl} of them highlighted (later left the index)` : "") +
          (f ? `, matching “${find.trim()}” in the ticker or the company name` : "") + ".";
      }
      if (scroll) scroll.hidden = n === 0;
      if (n === 0) {                                               // the server's own message for an empty list
        const text = f ? `No member on ${day} has “${find.trim()}” in its ticker or company name` +
                         (WHO[show] ? ` and ${WHO[show]}.` : ".")
                       : (WHO[show] ? `No member on ${day} ${WHO[show]}.` : `The index has no members on ${day}.`);
        if (!empty && scroll) {
          scroll.insertAdjacentHTML("afterend", '<div class="alert info"></div>');
          empty = scroll.nextElementSibling;
        }
        if (empty) { empty.hidden = false; empty.textContent = text; }
      } else if (empty) empty.hidden = true;
    }
    pills.forEach((a, i) => a.addEventListener("click", ev => {
      ev.preventDefault();
      location.hash = hashFor(SHOWS[i], state().find);
    }));
    window.addEventListener("hashchange", apply);
    apply();

    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      if (msg) msg.textContent = "";
      const want = form.elements.date.value;
      const find = findBox ? findBox.value.trim() : "";
      const { show } = state();
      if (want === day) { location.hash = hashFor(show, find); apply(); return; }    // same day: no list needed
      let days, files;
      try { ({ days, dayFiles: files } = await getLookup()); }
      catch (e) { if (msg) msg.textContent = LOOKUP_FAILED; return; }
      if (!want || want < days[0] || want > days[days.length - 1]) {
        if (msg) msg.textContent = ` ${want || "That date"} is outside the data, which run from ${days[0]} to ` +
                                   `${days[days.length - 1]}.`;
        return;
      }
      let pick = days[0];
      for (const d of days) { if (d <= want) pick = d; else break; }
      const from = pick === want ? "" : want;
      if (pick === day) { location.hash = hashFor(show, find, from); apply(); return; }
      location.href = new URL(files[pick] + hashFor(show, find, from), root).href;     // its published name
    });
  }

  // ---- Firm
  const ff = document.querySelector('form[data-copy="firm"]');
  if (ff) {
    ff.addEventListener("submit", async ev => {
      ev.preventDefault();
      const msg = ff.querySelector(".copy-msg");
      const typed = ff.elements.ticker.value;
      try {
        const target = (await getLookup()).tickers[norm(typed)];
        if (target) location.href = new URL(target, root).href;
        else if (msg) msg.textContent = ` No ticker ${typed.trim().toUpperCase()} was in the index during the data.`;
      } catch (e) {
        if (msg) msg.textContent = LOOKUP_FAILED;
      }
    });
  }
})();
