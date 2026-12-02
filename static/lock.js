// The password lock on every page of the locked copy (web/static_copy.py), as the live tracker does it: the page is
// compressed and encrypted (AES-GCM, key from the password by PBKDF2-SHA256), and opens only with the password. The
// key, never the password, is kept for this tab, so the other pages open without asking again; with "Remember" ticked
// it is also kept on this device for 30 days. "#forget" on any page forgets it.
(() => {
  "use strict";
  const KEY = "sp500-vol-key";
  const DAYS = 30;
  const L = JSON.parse(document.getElementById("locked").textContent);
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const say = t => { const m = document.getElementById("msg"); if (m) m.textContent = t; };
  const keepTab = s => { try { sessionStorage.setItem(KEY, s); } catch (e) {} };
  const keepDevice = s => {
    try { localStorage.setItem(KEY, JSON.stringify({ k: s, until: Date.now() + DAYS * 864e5 })); } catch (e) {}
  };
  const forgetDevice = () => { try { localStorage.removeItem(KEY); } catch (e) {} };
  const drop = () => { forgetDevice(); try { sessionStorage.removeItem(KEY); } catch (e) {} };
  const onDevice = () => {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (d && typeof d.k === "string" && d.until > Date.now()) return d.k;
      if (d) forgetDevice();                                     // expired, or an older format
    } catch (e) { forgetDevice(); }
    return null;
  };
  const saved = () => { try { return sessionStorage.getItem(KEY) || onDevice(); } catch (e) { return null; } };

  async function unlock(key) {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(L.iv) }, key, bytes(L.ct));
    const plain = new Blob([pt]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(plain).text();
  }
  function show(html) {         // once per load, after this lock page has finished loading (as the tracker does)
    if (window.__copyShown) return;
    window.__copyShown = true;
    const go = () => setTimeout(() => { document.open(); document.write(html); document.close(); }, 0);
    if (document.readyState === "complete") go(); else window.addEventListener("load", go, { once: true });
  }
  async function keyFromPassword(pw) {
    const raw = new TextEncoder().encode(pw.normalize("NFC"));           // as the build encodes it
    const base = await crypto.subtle.importKey("raw", raw, "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: bytes(L.salt), iterations: L.iter, hash: "SHA-256" }, base,
      { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
  }
  const keyFromRaw = s => crypto.subtle.importKey("raw", bytes(s), "AES-GCM", false, ["decrypt"]);

  (async () => {
    if (!window.crypto || !crypto.subtle || !window.DecompressionStream) {
      say("This browser cannot open the page (it needs a recent browser and HTTPS).");
      return;
    }
    if (location.hash === "#forget") {
      drop();
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
      say("Forgotten on this device.");
      return;
    }
    const s = saved();
    if (!s) return;
    try { show(await unlock(await keyFromRaw(s))); }
    catch (e) { drop(); say(""); }            // a key from an earlier password: ask for the new one
  })();

  document.getElementById("f").addEventListener("submit", async ev => {
    ev.preventDefault();
    say("Opening...");
    try {
      const key = await keyFromPassword(document.getElementById("pw").value);
      const html = await unlock(key);
      const raw = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey("raw", key))));
      keepTab(raw);
      if (document.getElementById("rem").checked) keepDevice(raw); else forgetDevice();
      show(html);
    } catch (e) { say("Wrong password."); }
  });
})();
